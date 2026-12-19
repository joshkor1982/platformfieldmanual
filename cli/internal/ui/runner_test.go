package ui

import (
	"bytes"
	"errors"
	"os/exec"
	"slices"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

func runnerFor(t *testing.T, cmd, warn string) (*App, *runner) {
	t.Helper()
	a := begin(t, Options{})
	r := newRunner(cmd, "Test", warn)
	a.push(r)
	return a, r
}

func TestBlanksMustBeFilledBeforeRunning(t *testing.T) {
	a, r := runnerFor(t, "kubectl logs <pod> -n <ns> --previous <pod>", "")
	press(a, "enter", "enter")
	if r.at != 0 || !a.flash.bad {
		t.Errorf("an empty blank was accepted: at %d", r.at)
	}
	press(a, "web-1", "enter", "qa", "backspace", "enter") // q and ? are text here, not shortcuts
	if got := r.filled(); got != "kubectl logs web-1 -n q --previous web-1" {
		t.Errorf("got %q", got)
	}
	if !r.atLine() || string(r.line) != r.filled() {
		t.Errorf("not at the finished line: step %d, %q", r.at, string(r.line))
	}
	press(a, "up", "backspace", "b", "enter")
	if got := string(r.line); got != "kubectl logs web-1 -n b --previous web-1" {
		t.Errorf("after changing a value: %q", got)
	}
}

func TestCautionNeedsYes(t *testing.T) {
	a, r := runnerFor(t, "rm -rf <dir>", "Deletes it.")
	press(a, "x", "enter", "enter", "enter") // the blank, the line, then nothing typed
	if !a.flash.bad {
		t.Error("ran without yes")
	}
	press(a, "no", "enter")
	if a.top() != screen(r) || !a.flash.bad {
		t.Error("ran on no")
	}
	press(a, "esc")
	if _, still := a.top().(*runner); still {
		t.Error("esc did not leave")
	}
}

// The caution you see in a list must also guard running from inside a manual.
func TestRunFromTheReaderKeepsTheCaution(t *testing.T) {
	a := begin(t, Options{})
	press(a, ":", "kubernetes", "enter")
	rd := a.top().(*reader)
	rd.pick = slices.IndexFunc(rd.manual.More, func(c *library.Command) bool { return strings.Contains(c.Cmd, "--grace-period=0 --force") })
	if rd.pick < 0 {
		t.Fatal("missing example")
	}
	rd.first = rd.doc.Commands[rd.pick].First
	press(a, "r")
	r, ok := a.top().(*runner)
	if !ok || r.warn == "" || !strings.Contains(r.cmd, "--force") {
		t.Fatalf("got %+v", a.top())
	}
}

func TestEditTheLine(t *testing.T) {
	a, r := runnerFor(t, "ping -c 4 10.0.0.1", "")
	press(a, "backspace", "9")
	for range len("10.0.0.9") + 2 {
		a.Update(tea.KeyPressMsg{Code: tea.KeyLeft})
	}
	press(a, "backspace", "2")
	a.Update(tea.KeyPressMsg{Code: tea.KeyHome})
	press(a, "sudo ")
	if got := string(r.line); got != "sudo ping -c24 10.0.0.9" && got != "sudo ping -c 2 10.0.0.9" {
		t.Errorf("got %q", got)
	}
	r.move(1, true)
	if got := string(r.line[:r.cursor]); got != "sudo ping" {
		t.Errorf("a word right is %q", got)
	}
	for _, size := range [][2]int{{140, 40}, {44, 12}} {
		a.Update(tea.WindowSizeMsg{Width: size[0], Height: size[1]})
		for i, l := range strings.Split(a.render(), "\n") {
			if w := ansi.StringWidth(l); w != size[0] {
				t.Errorf("%v: row %d is %d wide", size, i, w)
			}
		}
	}
	press(a, "k")
	a.Update(tea.KeyPressMsg{Code: tea.KeyEnd})
	a.Update(tea.KeyPressMsg{Code: 'u', Mod: tea.ModCtrl})
	if len(r.line) != 0 {
		t.Errorf("ctrl+u left %q", string(r.line))
	}
	press(a, "enter")
	if !a.flash.bad {
		t.Error("an empty line was accepted")
	}
}

func TestSessionRunsAndReportsFailure(t *testing.T) {
	if !installed("bash") {
		t.Skip("needs bash")
	}
	for line, want := range map[string]struct {
		out  string
		code int
	}{"echo a | tr a b": {"b\n", 0}, "echo no >&2; exit 3": {"no\n", 3}} {
		var out bytes.Buffer
		s := &session{line: line, in: strings.NewReader("\n"), out: &out, err: &out}
		err := s.Run()
		code := 0
		var e *exec.ExitError
		if errors.As(err, &e) {
			code = e.ExitCode()
		}
		if code != want.code || !strings.Contains(out.String(), want.out) {
			t.Errorf("%q: status %d, output %q", line, code, out.String())
		}
	}
}

func TestPlaceholders(t *testing.T) {
	got := placeholders("x <pod> <a-b.c> <pod> <<EOF\n<config><name></name></config>")
	if strings.Join(got, " ") != "<pod> <a-b.c>" {
		t.Errorf("got %v", got)
	}
}

func TestReviewMustFitBeforeRunning(t *testing.T) {
	a, r := runnerFor(t, "printf 'two  spaces'\nprintf 'done'", strings.Repeat("Check the target. ", 24))
	a.Update(tea.WindowSizeMsg{Width: 40, Height: 11})
	press(a, "enter")
	if r.atYes() || !a.flash.bad {
		t.Fatal("advanced without room to see the command and caution")
	}
	a.Update(tea.WindowSizeMsg{Width: 100, Height: 35})
	for _, want := range []string{"two  spaces", "printf 'done'", "Check the target.", "Directory"} {
		if !strings.Contains(ansi.Strip(a.render()), want) {
			t.Errorf("review lost %q", want)
		}
	}
	press(a, "enter", "yes")
	a.Update(tea.WindowSizeMsg{Width: 36, Height: 8})
	press(a, "enter")
	if !a.flash.bad || !r.atYes() {
		t.Fatal("resizing allowed hidden confirmation")
	}
	a.Update(tea.WindowSizeMsg{Width: 100, Height: 35})
	if cmd := press(a, "enter"); cmd == nil || a.flash.bad {
		t.Fatal("visible, confirmed command should be ready")
	}
}

func TestRunnerInputBoundaries(t *testing.T) {
	a, r := runnerFor(t, "echo <name>", "")
	for _, input := range []string{"a;b", "a | b", "$(date)", "<name>", "foo bar", "foo'bar", "a&b"} {
		press(a, input, "enter")
		if r.at != 0 || !a.flash.bad {
			t.Fatalf("treated %q as a simple value", input)
		}
		r.erase(true)
	}
	press(a, "repo/web:v1.2-rc1", "enter", "up", "enter")
	if !r.atLine() || string(r.line) != "echo repo/web:v1.2-rc1" {
		t.Fatal("ordinary image name did not reach review")
	}
	for _, s := range []string{"one\ntwo", "bad\rtext", "\x1b[2J", "one\u202etwo", "one\x00two"} {
		a.Update(tea.PasteMsg{Content: s})
		if !a.flash.bad || string(r.line) != "echo repo/web:v1.2-rc1" {
			t.Fatalf("accepted unsafe paste %q", s)
		}
	}
}

func TestConfirmByTypingAndKeepEdits(t *testing.T) {
	a, r := runnerFor(t, "echo hello", "Read first.")
	press(a, "!", "up")
	if string(r.line) != "echo hello!" {
		t.Fatal("up discarded edits when there was no previous step")
	}
	press(a, "enter")
	a.Update(tea.PasteMsg{Content: "yes"})
	if !r.atYes() || r.yes != "" || !a.flash.bad {
		t.Fatal("pasted a confirmation")
	}
	press(a, "ye", "up", "enter")
	if r.yes != "" || string(r.line) != "echo hello!" {
		t.Fatal("confirmation survived going back or edits were lost")
	}
}

func TestEditNeedsReview(t *testing.T) {
	a, r := runnerFor(t, "echo hello", "")
	a.Update(tea.PasteMsg{Content: "  world"})
	press(a, "enter")
	if !r.atYes() || string(r.line) != "echo hello  world" {
		t.Fatal("edited shell text must be reviewed as entered")
	}
}

func TestRunOnlyOnce(t *testing.T) {
	a, r := runnerFor(t, "echo hello", "")
	if cmd := press(a, "enter"); cmd == nil || !r.running {
		t.Fatal("did not start a reviewed command")
	}
	if cmd := press(a, "enter"); cmd != nil {
		t.Fatal("a repeated enter could start a second shell")
	}
	a.Update(ran{})
	if a.top() == r || a.flash.text != "Finished." {
		t.Fatal("did not return to the manual")
	}
}

func TestRefuseUnreviewableInput(t *testing.T) {
	for _, cmd := range []string{"echo a\rhidden", "echo a\x1b[2J", "echo a\u202eb"} {
		a, r := runnerFor(t, cmd, "")
		press(a, "enter")
		if r.running || !a.flash.bad || strings.Contains(a.render(), cmd) {
			t.Fatalf("accepted unsafe command %q", cmd)
		}
	}
	a, r := runnerFor(t, "echo ok", "")
	r.dir = ""
	press(a, "enter")
	if r.running || !a.flash.bad {
		t.Fatal("ran without a directory")
	}
}

func TestLibraryCanBeReviewed(t *testing.T) {
	a := launch(t, Options{})
	for _, manual := range slices.Concat(a.lib.Manuals, a.lib.Tools()) {
		for _, c := range slices.Concat(manual.Commands, manual.More) {
			if !printable(strings.ReplaceAll(c.Cmd, "\n", "")) || !printable(c.Warn) || !printable(c.Label) {
				t.Errorf("%s has a command, caution or label with control characters: %q", manual.Slug, c.Label)
			}
		}
	}
}

// The directory is as easy to read as the command: the path is in strong
// text and wraps under its own start, not under the label.
func TestDirectoryIsPlain(t *testing.T) {
	th := theme.New(true)
	dir := "/" + strings.Repeat("abcdefghij/", 6)
	lines := directoryLines(th, "Directory  ", dir, 30)
	var path strings.Builder
	for i, l := range lines {
		lead, part := l.Spans[0], l.Spans[1]
		if i == 0 && lead.Text != "Directory  " || i > 0 && lead.Text != strings.Repeat(" ", len("Directory  ")) {
			t.Errorf("line %d starts with %q", i, lead.Text)
		}
		if !part.Style.GetBold() {
			t.Errorf("line %d: the path is not strong", i)
		}
		path.WriteString(part.Text)
	}
	if path.String() != dir || len(lines) < 2 {
		t.Errorf("wrapped path %q in %d lines", path.String(), len(lines))
	}
	// A label wider than half the room gets its own line.
	lines = directoryLines(th, strings.Repeat("x", 20), "/tmp", 30)
	if len(lines) != 2 || ansi.Strip(lines[1].Spans[1].Text) != "/tmp" {
		t.Errorf("long label: %d lines", len(lines))
	}
}
