// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"errors"
	"os"
	"os/exec"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"
	"github.com/creack/pty"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
)

// A pane owns one interactive session. Only the UI goroutine edits the
// transcript. The reader and writer never compete with pfm for stdin.
type pane struct {
	tty         *os.File
	cmd         *exec.Cmd
	input       chan string
	done        chan struct{}
	width, rows int
	focused     bool
	overflow    bool
	log         transcript
}

type shellOutput struct {
	source *pane
	data   []byte
	ended  bool
}

func paneSize(width, rows int) *pty.Winsize {
	return &pty.Winsize{Cols: uint16(min(max(1, width-2), 65535)), Rows: uint16(min(max(1, rows-1), 65535))}
}

func openPane(width, rows int) (*pane, error) {
	// Keep shell startup independent of user prompt plugins and history files.
	cmd := exec.Command("bash", "--noprofile", "--norc", "-i")
	if errors.Is(cmd.Err, exec.ErrNotFound) {
		cmd = exec.Command("/bin/sh", "-i")
	}
	cmd.Env = append(os.Environ(), "TERM=dumb", "HISTFILE=/dev/null", "INPUTRC=/dev/null", "PS1=$ ", "PS2=> ", "PROMPT_COMMAND=", "ENV=", "BASH_SILENCE_DEPRECATION_WARNING=1")
	tty, err := pty.StartWithSize(cmd, paneSize(width, rows))
	if err != nil {
		return nil, err
	}
	p := &pane{tty: tty, cmd: cmd, focused: true, input: make(chan string, 512), done: make(chan struct{})}
	go func() {
		_ = cmd.Wait()
		close(p.done)
		_ = tty.Close()
	}()
	go p.writeInput()
	return p, nil
}

func (p *pane) writeInput() {
	for {
		select {
		case <-p.done:
			return
		case s := <-p.input:
			if _, err := p.tty.WriteString(s); err != nil {
				return
			}
		}
	}
}

func (p *pane) read() tea.Msg {
	buf := make([]byte, 8192)
	n, err := p.tty.Read(buf)
	return shellOutput{source: p, data: buf[:n], ended: err != nil}
}

// Close releases the controlling PTY even when pfm exits on a signal or error.
func (a *App) Close() {
	if p := a.shell; p != nil {
		a.shell = nil
		_ = p.tty.Close()
		select {
		case <-p.done:
		case <-time.After(300 * time.Millisecond):
			_ = p.cmd.Process.Kill()
			<-p.done
		}
	}
}

func (a *App) receive(out shellOutput) tea.Cmd {
	if out.source != a.shell {
		return nil
	}
	if out.ended {
		a.Close()
		clear(programs)
		a.relayout()
		return a.say("Shell closed.")
	}
	a.shell.log.write(out.data)
	return a.shell.read
}

func (a *App) resizePane() {
	p := a.shell
	if a.paneVisible() && p.tty != nil && (p.width != a.width || p.rows != a.paneHeight()) {
		p.width, p.rows = a.width, a.paneHeight()
		_ = pty.Setsize(p.tty, paneSize(p.width, p.rows))
	}
}

func (a *App) paneHeight() int {
	// Leave at least a minimum-sized manual above the split. A review
	// temporarily gets all rows so no part of a command can be hidden.
	if _, review := a.top().(*runner); review || a.shell == nil {
		return 0
	}
	return max(0, min(a.height/3, a.height-minHeight))
}

func (a *App) paneVisible() bool {
	return a.width >= minWidth && a.paneHeight() >= 4
}

func (a *App) quit() tea.Cmd {
	if a.shell != nil {
		return a.warn("Close the shell with exit or use :q! to quit both.")
	}
	return tea.Quit
}

func (a *App) togglePane() tea.Cmd {
	if a.shell != nil && a.shell.focused {
		a.shell.focused = false
		return nil
	}
	if a.width < minWidth || a.height < minHeight+4 {
		return a.warn("Enlarge the window before continuing.")
	}
	if a.shell != nil {
		a.shell.focused = true
		a.shell.log.offset = 0
		return nil
	}
	p, err := openPane(a.width, a.height/3)
	if err != nil {
		return a.warn("Cannot open a shell. Use R for a single command. %v", err)
	}
	a.shell = p
	a.relayout()
	return p.read
}

func (a *App) paneInput(text string) tea.Cmd {
	if !a.paneVisible() {
		return a.warn("Enlarge the window before continuing.")
	}
	if text == "" {
		return nil
	}
	a.shell.log.offset = 0
	// Never execute a partial line after a burst exceeds the input queue.
	if a.shell.overflow && text != "\x03" {
		return a.warn("Input paused. Press Ctrl+C to cancel the line.")
	}
	select {
	case a.shell.input <- text:
		a.shell.overflow = false
		return nil
	default:
		a.shell.overflow = true
		return a.warn("Input paused. Press Ctrl+C to cancel the line.")
	}
}

var terminalKeys = map[string]string{
	"enter": "\r", "backspace": "\x7f", "tab": "\t", "esc": "\x1b", "space": " ",
	"up": "\x1b[A", "down": "\x1b[B", "right": "\x1b[C", "left": "\x1b[D",
	"home": "\x01", "end": "\x05", "delete": "\x1b[3~",
	"alt+b": "\x1bb", "alt+f": "\x1bf", "alt+backspace": "\x1b\x7f",
}

func (a *App) paneKey(msg tea.KeyPressMsg) tea.Cmd {
	key := msg.String()
	switch key {
	case "pgup", "pgdown":
		step := max(1, a.paneHeight()-2)
		if key == "pgdown" {
			step = -step
		}
		a.shell.log.scroll(step)
		return nil
	}
	if seq, ok := terminalKeys[key]; ok {
		return a.paneInput(seq)
	}
	if ch, ok := strings.CutPrefix(key, "ctrl+"); ok && len(ch) == 1 && ch[0] >= 'a' && ch[0] <= 'z' {
		return a.paneInput(string(rune(ch[0] - 'a' + 1)))
	}
	if printable(msg.Text) {
		return a.paneInput(msg.Text)
	}
	return nil
}

func (a *App) paneView() []markdown.Line {
	t, tr, p := a.theme, a.opts.Language.Text, a.shell
	label, style, keys := tr("Shell"), t.Key, []hint{{"F2", "Focus"}}
	if p.focused {
		style, keys = t.CrumbActive, []hint{{"F2", "PFM"}, {"ctrl+c", "Interrupt"}, {"exit", "Close"}, {"pgup/pgdn", "↑↓"}}
		label = "● " + label
	}
	// The keys look like the keys in the header, and the first one is the way
	// back to the manual. Keys that do not fit are left out whole.
	banner := markdown.Line{Fill: t.Body, Spans: []markdown.Span{span(" "+label+" ", style), span(" ", t.Body)}}
	for _, h := range keys {
		chip := []markdown.Span{span(" ", t.Body), span(" "+h.key+" ", t.Key), span(" "+tr(h.does)+" ", t.Muted)}
		if banner.Width()+width(chip) > a.width {
			break
		}
		banner.Spans = append(banner.Spans, chip...)
	}
	lines := []markdown.Line{banner}
	for _, line := range p.log.view(a.width-2, a.paneHeight()-1, p.focused, t) {
		line.Spans = append([]markdown.Span{span(" ", t.Code)}, line.Spans...)
		lines = append(lines, line)
	}
	return lines
}
