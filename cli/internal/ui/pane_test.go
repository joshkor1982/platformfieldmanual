// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"runtime"
	"strings"
	"testing"
	"time"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

func TestManualCommand(t *testing.T) {
	a := begin(t, Options{})
	press(a, "enter", "down")
	reader := a.top()
	press(a, "R", "enter")
	r := a.top().(*runner)
	if !r.manual || r.atYes() || !a.flash.bad || r.running {
		t.Fatal("empty command should stay in the editor")
	}
	a.Update(tea.PasteMsg{Content: "printf ok\rwhoami"})
	if len(r.line) != 0 || !a.flash.bad {
		t.Fatal("accepted multiline command")
	}
	press(a, "esc")
	if a.top() != reader {
		t.Fatal("cancel lost the page")
	}
	press(a, ":run ")
	for _, bad := range []string{"echo a\necho b", "echo a\x1b[b", "echo \u202eb"} {
		a.Update(tea.PasteMsg{Content: bad})
		if !a.flash.bad || a.prompt.text != "run " {
			t.Fatal("unsafe input reached command")
		}
	}
	const line = "printf '<name>  こんにちは'  "
	a.Update(tea.PasteMsg{Content: line})
	press(a, "enter")
	r = a.top().(*runner)
	if string(r.line) != line || r.running || r.atYes() || !strings.Contains(ansi.Strip(a.render()), r.dir) {
		t.Fatalf("missing review for %q", r.line)
	}
	press(a, "enter")
	a.Update(tea.PasteMsg{Content: "yes"})
	if !r.atYes() || r.yes != "" || !a.flash.bad || r.running {
		t.Fatal("accepted pasted confirmation")
	}
	press(a, "yes")
	a.Update(tea.WindowSizeMsg{Width: 30, Height: 8})
	press(a, "enter")
	if r.running {
		t.Fatal("ran while command was hidden")
	}
	a.Update(tea.WindowSizeMsg{Width: 80, Height: 24})
	if press(a, "enter") == nil || !r.running || press(a, "enter") != nil {
		t.Fatal("expected exactly one execution")
	}
	a.Update(ran{})
	if a.top() != reader {
		t.Fatal("return lost the page")
	}
	press(a, "/", "R")
	if a.prompt.text != "R" {
		t.Fatal("R should be text in a filter")
	}
}

func TestPaneFocusAndInput(t *testing.T) {
	a := launch(t, Options{})
	a.Update(tea.WindowSizeMsg{Width: 80, Height: 24})
	p := &pane{focused: true, input: make(chan string, 8)}
	a.shell = p
	a.relayout()
	p.log.write([]byte("$ sleep 1\r\n"))
	f2 := tea.KeyPressMsg{Code: tea.KeyF2}
	ctrlC := tea.KeyPressMsg{Code: 'c', Mod: tea.ModCtrl}
	a.Update(ctrlC)
	press(a, "q", "R", "enter")
	for _, s := range []string{"\x03", "q", "R", "\r"} {
		if len(p.input) == 0 || <-p.input != s {
			t.Fatalf("expected %q", s)
		}
	}
	for _, s := range []string{"x\r", "x\n", "\x1b[2J", strings.Repeat("x", 4097)} {
		a.Update(tea.PasteMsg{Content: s})
		if len(p.input) != 0 || !a.flash.bad {
			t.Fatalf("unsafe paste of %d bytes reached shell", len(s))
		}
	}
	a.Update(tea.PasteMsg{Content: "printf 'a  b'"})
	if len(p.input) != 1 || <-p.input != "printf 'a  b'" {
		t.Fatal("paste should not submit")
	}
	a.Update(f2)
	press(a, "q")
	if !a.flash.bad || p.focused {
		t.Fatal("q would have discarded the open shell")
	}
	press(a, "s", "disk")
	a.Update(shellOutput{source: p, data: []byte("finished")})
	if !a.prompt.active() || a.prompt.text != "disk" || !strings.Contains(ansi.Strip(a.render()), "finished") {
		t.Fatal("search and output should both be visible")
	}
	a.Update(f2)
	a.Update(tea.WindowSizeMsg{Width: 80, Height: 12})
	press(a, "enter")
	if len(p.input) != 0 {
		t.Fatal("sent a key to an invisible shell")
	}
	a.Update(tea.WindowSizeMsg{Width: 40, Height: 15})
	a.Update(tea.KeyPressMsg{Code: 'g', Mod: tea.ModCtrl})
	if p.focused || a.prompt.text != "disk" {
		t.Fatal("lost the active search")
	}
	press(a, "esc", "R")
	if a.paneVisible() {
		t.Fatal("review must get the entire height")
	}
	press(a, "esc")
	for _, size := range [][2]int{{40, 15}, {80, 24}, {100, 30}} {
		a.Update(tea.WindowSizeMsg{Width: size[0], Height: size[1]})
		lines := strings.Split(ansi.Strip(a.render()), "\n")
		if len(lines) != size[1] {
			t.Fatalf("%v: wrong height %d", size, len(lines))
		}
		for _, row := range lines {
			if ansi.StringWidth(row) != size[0] {
				t.Errorf("%v: wrong width %q", size, row)
			}
		}
	}
}

func TestPaneLimits(t *testing.T) {
	a := launch(t, Options{})
	a.Update(tea.WindowSizeMsg{Width: 40, Height: 14})
	a.togglePane()
	if a.shell != nil || !a.flash.bad {
		t.Fatal("shell opened in a small window")
	}
	a.Update(tea.WindowSizeMsg{Width: 80, Height: 24})
	p := &pane{focused: true, input: make(chan string, 1)}
	a.shell = p
	press(a, "ab")
	if !p.overflow || !a.flash.bad {
		t.Fatal("dropped input silently")
	}
	<-p.input
	press(a, "enter")
	if len(p.input) != 0 {
		t.Fatal("sent a partial command")
	}
	a.Update(tea.KeyPressMsg{Code: 'c', Mod: tea.ModCtrl})
	if p.overflow || len(p.input) != 1 || <-p.input != "\x03" {
		t.Fatal("could not interrupt after overflow")
	}
	a.Update(shellOutput{source: &pane{}, ended: true})
	if a.shell != p {
		t.Fatal("stale message closed current shell")
	}
}

func TestShellTranscript(t *testing.T) {
	var b transcript
	// A deliberately split OSC clipboard sequence, ANSI escapes and Unicode.
	data := []byte("a\rb\bc\t1\r\n\x1b]52;c;secret\x07\x1b[2J日本語\x1b[0m\x00")
	for _, c := range data {
		b.write([]byte{c})
	}
	if len(b.lines) != 1 || b.lines[0] != "c       1" || string(b.current) != "日本語" {
		t.Fatalf("%q %q", b.lines, b.current)
	}
	b.write([]byte(strings.Repeat("x", 6000) + strings.Repeat("z\r\n", scrollback+1)))
	if len(b.lines) != scrollback {
		t.Fatal("unbounded output")
	}
	b.scroll(1000)
	b.write([]byte("next\r\n$ "))
	if b.offset != scrollback {
		t.Fatal("scroll exceeded buffer")
	}
	b.scroll(-1000)
	if b.offset != 0 {
		t.Fatal("scroll past end")
	}
	for _, row := range b.view(45, 5, true, theme.New(true)) {
		if row.Width() > 45 {
			t.Fatal("overflowing command")
		}
	}
}

// Test the real controlling terminal, without depending on timing or a
// particular prompt. A computed result cannot be mistaken for keyboard echo.
func TestInteractivePane(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("no Unix PTY")
	}
	a := begin(t, Options{})
	t.Cleanup(a.Close)
	press(a, ":git", "enter", "down")
	reader := a.top()
	cmd := press(a, ":shell", "enter")
	if a.shell == nil || cmd == nil {
		t.Fatalf("opening shell: %s", a.flash.text)
	}
	f2 := tea.KeyPressMsg{Code: tea.KeyF2}
	wait := func(match string) {
		t.Helper()
		deadline := time.After(8 * time.Second)
		for a.shell != nil {
			result := make(chan tea.Msg, 1)
			go func(read tea.Cmd) { result <- read() }(cmd)
			select {
			case msg := <-result:
				_, cmd = a.Update(msg)
				if match != "" && a.shell != nil && strings.Contains(strings.Join(a.shell.log.lines, "\n"), match) {
					return
				}
			case <-deadline:
				t.Fatalf("timed out waiting for %q in %q", match, a.shell.log.lines)
			}
		}
		if match != "" {
			t.Fatalf("unexpected EOF waiting for %q", match)
		}
	}
	press(a, "cd / && export PFM_TEST=774 && echo $((PFM_TEST+1))", "enter")
	a.Update(f2)
	press(a, "s", "deployment")
	wait("775")
	if a.shell.focused || a.prompt.text != "deployment" {
		t.Fatal("output stole focus")
	}
	press(a, "esc")
	if a.top() != reader {
		t.Fatal("search lost manual")
	}
	a.Update(f2)
	a.Update(tea.WindowSizeMsg{Width: 80, Height: 24})
	press(a, "echo $PWD$((PFM_TEST+2))", "enter")
	wait("/776")
	press(a, "exit", "enter")
	wait("")
	if a.top() != reader || a.shell != nil {
		t.Fatal("closing shell lost manual")
	}
}

// While the shell has the keyboard, the manual's keys do not look like keys,
// and the shell's own keys do, with F2 first as the way back.
func TestShellFocusIsVisible(t *testing.T) {
	a := launch(t, Options{})
	press(a, "1", "enter")
	a.Update(tea.WindowSizeMsg{Width: 80, Height: 24})
	a.shell = &pane{focused: true, input: make(chan string, 8)}
	a.relayout()
	key := a.theme.Key.GetBackground()
	isKey := func(s markdown.Span) bool { return s.Style.GetBackground() == key }
	for _, row := range a.header() {
		for _, s := range row.Spans {
			if isKey(s) && strings.TrimSpace(s.Text) != "" {
				t.Errorf("%q still looks like a key while the shell is focused", s.Text)
			}
		}
	}
	var keys []string
	for _, s := range a.paneView()[0].Spans {
		if isKey(s) {
			keys = append(keys, strings.TrimSpace(s.Text))
		}
	}
	if len(keys) < 3 || keys[0] != "F2" {
		t.Errorf("shell banner keys: %q", keys)
	}
	a.shell.focused = false
	if row := a.header()[0]; !isKey(row.Spans[1]) {
		t.Error("the manual's keys stay dim after leaving the shell")
	}
}
