package ui

import (
	"bytes"
	"os/exec"
	"slices"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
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
		if e, ok := err.(*exec.ExitError); ok {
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
