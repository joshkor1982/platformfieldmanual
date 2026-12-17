package ui

import (
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// runner fills in a command's blanks, lets the reader edit the result, and runs
// it only when they say so. The steps are each blank, then the whole line, then
// a typed yes when the command has a caution.
type runner struct {
	cmd, label, warn string
	blanks           []string // <pod>, <namespace>
	values           []string
	at               int    // the current step
	line             []rune // the finished command, once the blanks are filled
	cursor           int    // where typing goes in line
	yes              string
	width, height    int
}

func newRunner(cmd, label, warn string) *runner {
	b := placeholders(cmd)
	r := &runner{cmd: cmd, label: label, warn: warn, blanks: b, values: make([]string, len(b))}
	r.step(0)
	return r
}

func (r *runner) crumb() string                           { return "Run" }
func (r *runner) title() (string, string, int)            { return "Run", "", -1 }
func (r *runner) query() string                           { return "" }
func (r *runner) setQuery(string)                         {}
func (r *runner) key(*App, string) tea.Cmd                { return nil }
func (r *runner) resize(width, height int, _ theme.Theme) { r.width, r.height = width, height }

func (r *runner) hints() []hint {
	next := "Next"
	if r.atLine() && r.warn == "" || r.atYes() {
		next = "Run"
	}
	return []hint{{"enter", next}, {"up", "Go Back a Step"}, {"esc", "Leave Without Running"}}
}

func (r *runner) ownLogo() bool { return false }

func (r *runner) tip() string   { return "" }
func (r *runner) slash() string { return filterPrompt } // never asked: it takes typed text

func (r *runner) atLine() bool { return r.at == len(r.blanks) }
func (r *runner) atYes() bool  { return r.at > len(r.blanks) }

// step moves to a step. Reaching the line from a blank writes it afresh.
func (r *runner) step(to int) {
	from := r.at
	r.at, r.yes = max(to, 0), ""
	if r.atLine() && from <= r.at {
		r.line = []rune(r.filled())
		r.cursor = len(r.line)
	}
}

// filled is the command with every value typed so far in place.
func (r *runner) filled() string {
	out := r.cmd
	for i, b := range r.blanks {
		if r.values[i] != "" {
			out = strings.ReplaceAll(out, b, r.values[i])
		}
	}
	return out
}

func (r *runner) typed(text string) {
	switch {
	case r.atLine():
		r.line = slices.Insert(r.line, r.cursor, []rune(text)...)
		r.cursor += len([]rune(text))
	case r.atYes():
		r.yes += text
	default:
		r.values[r.at] += text
	}
}

func (r *runner) erase(all bool) {
	field := &r.yes
	switch {
	case r.atLine() && all:
		r.line, r.cursor = r.line[r.cursor:], 0
		return
	case r.atLine():
		if r.cursor > 0 {
			r.cursor--
			r.line = slices.Delete(r.line, r.cursor, r.cursor+1)
		}
		return
	case !r.atYes():
		field = &r.values[r.at]
	}
	if all {
		*field = ""
	} else if *field != "" {
		*field = ansi.Truncate(*field, ansi.StringWidth(*field)-1, "")
	}
}

// move shifts the cursor in the line, by one character or one word.
func (r *runner) move(dir int, word bool) {
	if !r.atLine() {
		return
	}
	inside := func(i int) bool { return i >= 0 && i < len(r.line) }
	look := func() int { // the character the cursor is about to pass
		if dir < 0 {
			return r.cursor - 1
		}
		return r.cursor
	}
	for passed := false; inside(look()); {
		space := r.line[look()] == ' '
		if word && passed && space {
			return
		}
		passed = passed || !space
		r.cursor += dir
		if !word {
			return
		}
	}
}

func (r *runner) press(a *App, msg tea.KeyPressMsg) tea.Cmd {
	switch msg.String() {
	case "esc":
		a.back()
		return a.say("Not run.")
	case "up", "shift+tab":
		r.step(r.at - 1)
	case "left":
		r.move(-1, false)
	case "right":
		r.move(1, false)
	case "alt+left", "ctrl+left", "alt+b":
		r.move(-1, true)
	case "alt+right", "ctrl+right", "alt+f":
		r.move(1, true)
	case "home", "ctrl+a":
		r.cursor = 0
	case "end", "ctrl+e":
		r.cursor = len(r.line)
	case "backspace", "ctrl+h":
		r.erase(false)
	case "ctrl+u":
		r.erase(true)
	case "enter":
		return r.enter(a)
	default:
		r.typed(msg.Text)
	}
	return nil
}

func (r *runner) enter(a *App) tea.Cmd {
	line := string(r.line)
	switch {
	case r.at < len(r.blanks):
		if strings.TrimSpace(r.values[r.at]) == "" {
			return a.warn("Type a value for %s first.", r.blanks[r.at])
		}
		r.step(r.at + 1)
		return nil
	case strings.TrimSpace(line) == "":
		return a.warn("The line is empty. Press esc to leave.")
	case r.atLine() && r.warn != "":
		r.step(r.at + 1)
		return nil
	case r.atYes() && !strings.EqualFold(strings.TrimSpace(r.yes), "yes"):
		return a.warn("Type yes to run it, or press esc to leave.")
	}
	return tea.Exec(&session{line: line}, func(err error) tea.Msg { return ran{line, err} })
}

type ran struct {
	line string
	err  error
}

func (a *App) afterRun(m ran) tea.Cmd {
	clear(programs) // it may have installed one
	if _, ok := a.top().(*runner); ok {
		a.back()
	}
	var exit *exec.ExitError
	switch {
	case m.err == nil:
		return a.say("Finished.")
	case errors.As(m.err, &exit):
		return a.warn("It ended with exit status %d.", exit.ExitCode())
	}
	return a.warn("Could not run it: %v", m.err)
}

func (r *runner) view(t theme.Theme) []markdown.Line {
	var lines []markdown.Line
	add := func(indent int, spans ...markdown.Span) {
		for _, l := range markdown.Wrap(spans, r.width-4-indent, t.Body) {
			l.Spans = append([]markdown.Span{span(strings.Repeat(" ", 2+indent), t.Body)}, l.Spans...)
			lines = append(lines, l)
		}
	}
	gap := func() { lines = append(lines, markdown.Line{Fill: t.Body}) }
	gap()
	if r.label != "" {
		add(0, span(r.label, t.Heading))
		gap()
	}
	r.commandLines(t, add)
	gap()
	if r.warn != "" {
		add(0, span("Caution: ", t.Caution), span(r.warn, t.Body))
		gap()
	}
	for i, b := range r.blanks {
		value := span(r.values[i], t.Strong)
		if i == r.at {
			add(0, span("▌ ", t.Rule), span(strings.Trim(b, "<>")+": ", t.Heading), value, span("\u00a0", t.Match))
			continue
		}
		add(2, span(strings.Trim(b, "<>")+": ", t.Muted), value)
	}
	if len(r.blanks) > 0 && r.at >= len(r.blanks) {
		gap()
	}
	switch {
	case r.atYes():
		add(0, span("▌ ", t.Rule), span("Type yes and press enter to run it: ", t.Heading), span(r.yes, t.Strong), span("\u00a0", t.Match))
	case r.atLine():
		add(0, span("▌ ", t.Rule), span("Check the line above. Change any example names or addresses in it, then press enter.", t.Heading))
	}
	if dir, err := os.Getwd(); err == nil && r.at >= len(r.blanks) {
		gap()
		add(0, span("It runs on this computer, in "+dir, t.Muted))
	}
	if lost := shellOnly(r.cmd); lost != "" {
		gap()
		add(0, span(lost+" changes only the shell it runs in, so it will not last. Press esc and copy it instead.", t.Muted))
	}
	if over := len(lines) - r.height; over > 0 { // keep the question on screen
		lines = lines[over:]
	}
	return lines
}

// commandLines shows the command, with a cursor while it can be edited.
func (r *runner) commandLines(t theme.Theme, add func(int, ...markdown.Span)) {
	text, cursor := r.filled(), -1
	if r.at >= len(r.blanks) {
		text = string(r.line)
	}
	if r.atLine() {
		cursor = r.cursor
	}
	for i, part := range strings.Split(text, "\n") {
		prompt := "$ "
		if i > 0 {
			prompt = "  "
		}
		spans := []markdown.Span{span(prompt, t.Accent)}
		runes := []rune(part)
		if cursor >= 0 && cursor <= len(runes) {
			// A space under the cursor would vanish where the line wraps, so
			// it is drawn as a character that cannot.
			under, rest := "\u00a0", ""
			if cursor < len(runes) {
				if runes[cursor] != ' ' {
					under = string(runes[cursor])
				}
				rest = string(runes[cursor+1:])
			}
			spans = append(spans, span(string(runes[:cursor]), t.Strong), span(under, t.Match), span(rest, t.Strong))
		} else {
			spans = append(spans, span(part, t.Strong))
		}
		cursor -= len(runes) + 1
		add(0, spans...)
	}
}

// shellOnly names a command that is pointless in a shell that then exits.
func shellOnly(cmd string) string {
	if strings.ContainsAny(cmd, "\n;&|") {
		return ""
	}
	first, _, _ := strings.Cut(strings.TrimSpace(cmd), " ")
	switch first {
	case "cd", "export", "source", "unset", "alias":
		return first
	}
	return ""
}

// session runs one command with the terminal to itself, then waits, so its
// output can be read before the manual covers it.
type session struct {
	line     string
	in       io.Reader
	out, err io.Writer
}

func (s *session) SetStdin(r io.Reader)  { s.in = r }
func (s *session) SetStdout(w io.Writer) { s.out = w }
func (s *session) SetStderr(w io.Writer) { s.err = w }

func (s *session) Run() error {
	fmt.Fprintf(s.out, "\n$ %s\n\n", s.line) //nolint:errcheck // the terminal
	sh := shell(os.Getenv, installed)
	cmd := exec.Command(sh[0], append(sh[1:], s.line)...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = s.in, s.out, s.err
	err := cmd.Run()
	end := "Finished."
	if err != nil {
		end = "Ended: " + err.Error() + "."
	}
	fmt.Fprintf(s.out, "\n%s Press enter to go back to the manual.", end) //nolint:errcheck // the terminal
	one := make([]byte, 1)
	for {
		if n, readErr := s.in.Read(one); readErr != nil || n == 1 && (one[0] == '\n' || one[0] == '\r') {
			return err
		}
	}
}

// shell prefers Bash, which the manuals are written for.
func shell(env func(string) string, has func(string) bool) []string {
	switch {
	case has("bash"):
		return []string{"bash", "-c"}
	case env("SHELL") != "":
		return []string{env("SHELL"), "-c"}
	case has("sh"):
		return []string{"sh", "-c"}
	}
	return []string{"cmd", "/C"}
}
