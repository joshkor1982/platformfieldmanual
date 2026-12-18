package ui

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"slices"
	"strings"
	"unicode"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// runner fills in a command's blanks, lets the reader edit the result, and runs
// it only when they say so. The steps are each blank, then the whole line, then
// a typed yes for edits or a caution.
type runner struct {
	lang                  locale.Language
	cmd, label, warn, dir string
	blanks                []string // <pod>, <namespace>
	values                []string
	at                    int    // the current step
	line                  []rune // the finished command, once the blanks are filled
	cursor                int    // where typing goes in line
	yes                   string
	manual                bool
	running               bool // ignore repeated keys until the shell returns
	width, height         int
}

func (a *App) manualCommand(line string) tea.Cmd {
	if !printable(line) {
		return a.warn("Use plain text without control characters.")
	}
	r := newRunner("", a.opts.Language.Text("Manual command"), "")
	r.manual = true
	r.typed(line)
	a.push(r)
	return nil
}

func newRunner(cmd, label, warn string) *runner {
	b := placeholders(cmd)
	r := &runner{cmd: cmd, label: label, warn: warn, blanks: b, values: make([]string, len(b))}
	r.dir, _ = os.Getwd() // no directory means review cannot finish
	r.step(0)
	return r
}

func (r *runner) setLanguage(lang locale.Language) { r.lang = lang }
func (r *runner) crumb() string                    { return r.lang.Text("Run") }
func (r *runner) title() (string, string, int) {
	switch {
	case r.atYes():
		return r.crumb(), r.lang.Text("Confirm"), -1
	case r.atLine():
		return r.crumb(), r.lang.Text("Review"), -1
	default:
		return r.crumb(), fmt.Sprintf(r.lang.Text("Value %d of %d"), r.at+1, len(r.blanks)), -1
	}
}
func (r *runner) query() string                           { return "" }
func (r *runner) setQuery(string)                         {}
func (r *runner) key(*App, string) tea.Cmd                { return nil }
func (r *runner) resize(width, height int, _ theme.Theme) { r.width, r.height = width, height }

func (r *runner) hints() []hint {
	next := "Next"
	if r.atLine() && !r.needsYes() || r.atYes() {
		next = "Run"
	}
	keys := []hint{{"enter", next}, {"esc", "Cancel"}}
	if r.at > 0 {
		keys = append(keys, hint{"up", "Previous"})
	}
	return keys
}

func (r *runner) ownLogo() bool { return false }

func (r *runner) tip() string {
	if r.atLine() {
		return "← → edit   ctrl+u clear to start"
	}
	return ""
}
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

// An edit can change the meaning of even an unremarkable example.
func (r *runner) needsYes() bool {
	return r.manual || r.warn != "" || string(r.line) != r.filled()
}

// Blanks are simple tokens embedded in shell code, sometimes inside quotes.
// Keep shell syntax in the full editor, where it gets a separate confirmation.
func simpleValue(s string) bool {
	for _, c := range s {
		if !unicode.IsLetter(c) && !unicode.IsDigit(c) && !strings.ContainsRune("._@/:,+-=", c) {
			return false
		}
	}
	return s != ""
}

func (r *runner) paste(a *App, text string) tea.Cmd {
	if r.running {
		return nil
	}
	if r.atYes() {
		return a.warn("Type yes yourself to confirm.")
	}
	if !printable(text) {
		return a.warn("Paste one line without control characters.")
	}
	r.typed(text)
	return nil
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
	if r.running {
		return nil
	}
	switch msg.String() {
	case "esc":
		a.back()
		return a.say("Not run.")
	case "up", "shift+tab":
		if r.at > 0 {
			r.step(r.at - 1)
		}
	case "enter":
		return r.enter(a)
	default:
		r.edit(msg)
	}
	return nil
}

func (r *runner) edit(msg tea.KeyPressMsg) {
	switch msg.String() {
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
	default:
		if printable(msg.Text) {
			r.typed(msg.Text)
		}
	}
}

func (r *runner) enter(a *App) tea.Cmd {
	line := string(r.line)
	if a.width < minWidth || a.height < minHeight {
		return a.warn("Enlarge the window before continuing.")
	}
	if _, problem := r.review(a.theme); problem != "" {
		return a.warn("%s", problem)
	}
	switch {
	case r.at < len(r.blanks):
		if strings.TrimSpace(r.values[r.at]) == "" {
			return a.warn("Type a value for %s first.", r.blanks[r.at])
		}
		if !simpleValue(r.values[r.at]) {
			return a.warn("Use one value. Add spaces or shell syntax during review.")
		}
		r.step(r.at + 1)
		return nil
	case strings.TrimSpace(line) == "":
		return a.warn("The line is empty. Press esc to leave.")
	case !r.manual && len(placeholders(line)) != 0:
		return a.warn("Replace the remaining blanks before running.")
	case r.atLine() && r.needsYes():
		r.step(r.at + 1)
		return nil
	case r.atYes() && !strings.EqualFold(strings.TrimSpace(r.yes), "yes"):
		return a.warn("Type yes to run it, or press esc to leave.")
	}
	r.running = true
	return tea.Exec(&session{line: line, dir: r.dir, lang: r.lang}, func(err error) tea.Msg { return ran{err} })
}

type ran struct {
	err error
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
