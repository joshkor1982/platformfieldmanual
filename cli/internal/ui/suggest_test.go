// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"errors"
	"os/exec"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

func key(code rune, mod tea.KeyMod) tea.KeyPressMsg { return tea.KeyPressMsg{Code: code, Mod: mod} }

// screenText is the screen without styles, one string per row.
func screenText(a *App) []string { return strings.Split(ansi.Strip(a.render()), "\n") }

func TestGhostWhileSearching(t *testing.T) {
	a := launch(t, Options{})
	press(a, "s", "helm up")
	rest, whole := a.completion()
	if !strings.HasPrefix(whole, "helm upgrade") || whole != "helm up"+rest || a.ghost() != rest {
		t.Fatalf("no suggestion for helm up: %q %q", rest, whole)
	}
	box := screenText(a)[1]
	if !strings.Contains(box, "helm upgrade") || !strings.Contains(strings.Join(screenText(a)[:1], ""), "Complete") {
		t.Errorf("suggestion or its key not drawn: %q", box)
	}
	press(a, "x")
	if a.prompt.text != "helm upx" {
		t.Fatalf("typing changed: %q", a.prompt.text)
	}
	press(a, "backspace", "tab")
	if a.prompt.text != whole || a.top().query() != whole {
		t.Fatalf("tab gave %q", a.prompt.text)
	}
	if r := a.top().(*table).selected(); r == nil || r.command == nil || r.command.Cmd != whole {
		t.Error("the accepted command is not the selected result")
	}
	if rest, now := a.completion(); rest != "" && now == whole {
		t.Error("suggested what is already typed")
	}
	press(a, "esc")
	if a.prompt.active() || crumbs(a) != "Start" {
		t.Errorf("esc changed its meaning: %s", crumbs(a))
	}
}

func TestAcceptOneWord(t *testing.T) {
	a := launch(t, Options{})
	press(a, "s", "helm up")
	_, whole := a.completion()
	for _, k := range []tea.KeyPressMsg{key(tea.KeyRight, tea.ModCtrl), {Code: 'f', Mod: tea.ModAlt}} {
		a.Update(k)
	}
	if want := strings.Join(strings.Fields(whole)[:3], " "); a.prompt.text != want {
		t.Errorf("two words on: %q, want %q", a.prompt.text, want)
	}
	a.Update(key(tea.KeyRight, 0))
	if a.prompt.text != whole {
		t.Errorf("right at the end did not take the rest: %q", a.prompt.text)
	}
}

// Suggestions prefer the manual the reader is in, then what they used.
func TestGhostFollowsTheManual(t *testing.T) {
	a := launch(t, Options{})
	press(a, ":", "kubernetes", "enter")
	m := a.here()
	if m == nil || m.Slug != "kubernetes" {
		t.Fatalf("not in the manual: %v", m)
	}
	press(a, "s", "kubectl ")
	if _, whole := a.completion(); !containsCmd(m.Commands, whole) {
		t.Errorf("%q is not from the manual being read", whole)
	}
	b := launch(t, Options{})
	used := b.lib.Manual("helm").Commands[2]
	b.remember(used)
	press(b, "s", used.Cmd[:len(used.Cmd)-1])
	if _, whole := b.completion(); whole != used.Cmd {
		t.Errorf("did not prefer the command used before: %q", whole)
	}
}

func containsCmd(cmds []*library.Command, text string) bool {
	for _, c := range cmds {
		if c.Cmd == text {
			return true
		}
	}
	return false
}

func TestGhostInRunAndCommandBox(t *testing.T) {
	a := begin(t, Options{})
	press(a, ":run helm up")
	rest, whole := a.completion()
	if rest == "" || !strings.HasPrefix(whole, "run helm upgrade") || a.ghost() != rest {
		t.Fatalf(":run did not complete: %q", whole)
	}
	press(a, "tab", "enter")
	r := a.top().(*runner)
	if !r.manual || r.at != 0 || len(r.blanks) == 0 || r.label == "Manual command" {
		t.Fatalf("a library command should ask for its blanks: %+v", r)
	}
	press(a, "esc", "R", "helm up")
	r = a.top().(*runner)
	c, rest := r.ghost()
	if c == nil || !strings.HasPrefix(c.Cmd, "helm up") {
		t.Fatal("no suggestion in the command box")
	}
	if !strings.Contains(strings.Join(screenText(a), "\n"), "helm up"+rest[:5]) {
		t.Error("suggestion not drawn after the line")
	}
	press(a, "tab")
	if r.at != 0 || r.cmd != c.Cmd || !r.accepted || r.atLine() {
		t.Fatalf("tab did not take %q", c.Cmd)
	}
	for range r.blanks {
		press(a, "x", "enter")
	}
	if !r.atLine() || !r.needsYes() {
		t.Fatal("an accepted suggestion must be confirmed with yes")
	}
	press(a, "enter")
	if !r.atYes() || r.running || strings.Contains(strings.Join(screenText(a), ""), "tab takes") {
		t.Fatal("confirmation must show the line without suggestions")
	}
}

// A library command typed by hand brings its caution into review.
func TestAcceptedCommandKeepsItsCaution(t *testing.T) {
	a := launch(t, Options{})
	var c *library.Command
	for _, x := range a.lib.Everyday() {
		if x.Warn != "" && !strings.Contains(x.Cmd, "\n") {
			c = x
			break
		}
	}
	if c == nil {
		t.Skip("the library has no caution")
	}
	press(a, "R")
	a.Update(tea.PasteMsg{Content: c.Cmd[:len(c.Cmd)-1]})
	press(a, "tab")
	// Another command may share the start and rank first. Whichever came, its
	// caution came too.
	r := a.top().(*runner)
	if r.source == nil || r.source.Warn != "" && r.warn != r.source.Warn || r.source == c && r.warn != c.Warn {
		t.Fatalf("lost the caution of %q", c.Cmd)
	}
}

// The review of a list command runs on enter, so no grey text may appear in
// it until the line is edited and needs a typed yes.
func TestNoGhostOnAnUnchangedLine(t *testing.T) {
	a, r := runnerFor(t, "helm status", "")
	if c, _ := r.ghost(); c != nil {
		t.Fatalf("suggested %q on a line that runs on enter", c.Cmd)
	}
	press(a, " ")
	if c, _ := r.ghost(); c == nil {
		t.Skip("the library has no longer helm status command")
	}
	a.Update(key(tea.KeyLeft, 0))
	if c, _ := r.ghost(); c != nil {
		t.Error("suggested with the cursor inside the line")
	}
}

// The ghost fills only the room left on its row, whatever the width.
func TestGhostIsCutAtTheEdge(t *testing.T) {
	for _, size := range [][2]int{{40, 11}, {44, 12}, {80, 24}, {140, 40}} {
		for _, keys := range [][]string{{"s", "helm up"}, {"R", "helm up"}, {"s", "界界 helm"}, {":run kubectl ro"}} {
			a := launch(t, Options{})
			press(a, keys...)
			a.Update(tea.WindowSizeMsg{Width: size[0], Height: size[1]})
			lines := strings.Split(a.render(), "\n")
			if len(lines) != size[1] {
				t.Errorf("%v at %v: %d rows", keys, size, len(lines))
			}
			for i, l := range lines {
				if w := ansi.StringWidth(l); w != size[0] {
					t.Errorf("%v at %v: row %d is %d wide", keys, size, i, w)
				}
			}
		}
	}
	th := theme.New(true)
	for _, c := range []struct {
		ghost string
		room  int
		under string
		rest  string
	}{
		{"grade --install", 6, "g", "rade…"},
		{"grade", 1, "g", ""},
		{"界面", 1, "", ""},
		{"界面", 3, "界", "…"},
		{"界面", 4, "界", "面"},
		{"", 5, "", ""},
		{"a\x1b[2J", 9, "", ""},
	} {
		under, rest := ghostCell(th, c.ghost, c.room)
		if under != c.under || rest.Text != c.rest {
			t.Errorf("ghostCell(%q, %d) = %q %q", c.ghost, c.room, under, rest.Text)
		}
	}
}

func exitStatus(t *testing.T, code string) error {
	t.Helper()
	if !installed("sh") {
		t.Skip("needs sh")
	}
	err := exec.Command("sh", "-c", "exit "+code).Run()
	var exit *exec.ExitError
	if !errors.As(err, &exit) {
		t.Fatalf("no exit status: %v", err)
	}
	return err
}

// runHelm reviews and runs a Helm upgrade with its blanks filled in, and
// reports how it ended.
func runHelm(t *testing.T, a *App, err error) {
	t.Helper()
	var c *library.Command
	for _, x := range a.lib.Manual("helm").Commands {
		if strings.HasPrefix(x.Cmd, "helm upgrade --install <release>") && strings.Contains(x.Cmd, "<namespace>") && !strings.Contains(x.Cmd, "--dry-run") {
			c = x
			break
		}
	}
	if c == nil {
		t.Skip("the library has no helm upgrade with a namespace")
	}
	r := newRunner(c.Cmd, c.Label, c.Warn)
	r.source = c
	a.push(r)
	for _, b := range r.blanks {
		press(a, map[string]string{"<release>": "web", "<namespace>": "prod"}[b]+"v", "enter")
	}
	a.Update(ran{err})
}

func TestNextAfterRunning(t *testing.T) {
	a := begin(t, Options{})
	page := a.top()
	runHelm(t, a, nil)
	if a.top() != page || !a.nextVisible() || !strings.HasPrefix(a.next.cmd.Cmd, "helm status") {
		t.Fatalf("no next command after an upgrade: %+v", a.next)
	}
	text := strings.Join(screenText(a), "\n")
	if !strings.Contains(text, "Next  helm status webv") || !strings.Contains(text, "ctrl+n") {
		t.Errorf("next line missing or values not carried:\n%s", text)
	}
	press(a, "down") // the line stays while the reader looks around
	a.Update(key('n', tea.ModCtrl))
	r, ok := a.top().(*runner)
	if !ok || r.source != a.next.cmd || r.values[0] != "webv" || r.at != 0 || r.running {
		t.Fatalf("ctrl+n should open review with the release filled in: %+v", a.top())
	}
	press(a, "esc")
	if a.top() != page || !a.nextVisible() {
		t.Error("cancelling the review lost the suggestion")
	}
	press(a, "/")
	if a.nextVisible() || strings.Contains(strings.Join(screenText(a), ""), "ctrl+n") {
		t.Error("the next line stays while typing")
	}
	press(a, "esc", "enter")
	if a.nextVisible() {
		t.Error("the next line followed to another screen")
	}
}

func TestNextAfterFailure(t *testing.T) {
	a := begin(t, Options{})
	runHelm(t, a, exitStatus(t, "3"))
	if a.next == nil || !strings.HasPrefix(a.next.cmd.Cmd, "helm history") || a.next.values["<release>"] != "webv" {
		t.Fatalf("after a failed upgrade, want helm history: %+v", a.next)
	}
	if !a.flash.bad || !strings.Contains(a.flash.text, "3") {
		t.Error("the failure is no longer reported")
	}
	a.Update(ran{errors.New("no shell")})
	if a.next != nil {
		t.Error("suggested a next command when nothing ran")
	}
}

func TestSuggestionsCanBeTurnedOff(t *testing.T) {
	var saved []bool
	a := begin(t, Options{SaveSuggestions: func(on bool) error { saved = append(saved, on); return nil }})
	runHelm(t, a, nil)
	press(a, ":suggest off", "enter")
	if a.suggest || a.nextVisible() || len(saved) != 1 || saved[0] {
		t.Fatalf("off did not hide the next line or save: %v", saved)
	}
	press(a, "s", "helm up")
	if rest, _ := a.completion(); rest != "" || a.ghost() != "" {
		t.Error("completion while off")
	}
	press(a, "esc", "R", "helm up")
	if c, _ := a.top().(*runner).ghost(); c != nil {
		t.Error("command box completes while off")
	}
	press(a, "esc", ":suggest", "enter")
	if !a.suggest || len(saved) != 2 || !saved[1] {
		t.Errorf(":suggest should toggle back on: %v", saved)
	}
	press(a, ":suggest maybe", "enter")
	if !a.flash.bad {
		t.Error("accepted a bad value")
	}
	a.opts.SaveSuggestions = func(bool) error { return errors.New("read only") }
	press(a, ":suggest off", "enter")
	if a.suggest || !a.flash.bad || !strings.Contains(a.flash.text, "read only") {
		t.Error("a save failure should still change this session")
	}
	b := begin(t, Options{HideSuggestions: true})
	runHelm(t, b, nil)
	if b.next != nil {
		t.Error("the saved setting was ignored")
	}
	press(b, ":", "kubern", "tab")
	if b.prompt.text != "kubernetes" {
		t.Error("going somewhere by name still completes when suggestions are off")
	}
}

// Without color, grey text would look typed, so it moves to the footer.
func TestSuggestionWithoutColor(t *testing.T) {
	a := launch(t, Options{NoColor: true})
	press(a, "s", "helm up")
	_, whole := a.completion()
	lines := screenText(a)
	if a.ghost() != "" || strings.Contains(lines[1], "helm upgrade") {
		t.Errorf("suggestion drawn inline without color: %q", lines[1])
	}
	if footer := lines[len(lines)-1]; !strings.Contains(footer, "tab") || !strings.Contains(footer, whole[:20]) {
		t.Errorf("footer does not offer the suggestion: %q", footer)
	}
	press(a, "tab")
	if a.prompt.text != whole {
		t.Error("tab does not take it without color")
	}
	press(a, "esc", "esc", "R", "helm up")
	r := a.top().(*runner)
	lines = screenText(a)
	if r.inline || strings.Contains(strings.Join(lines[:len(lines)-1], ""), "helm upg") || !strings.Contains(lines[len(lines)-1], "helm upg") {
		t.Errorf("command box suggestion should be at the bottom only:\n%s", strings.Join(lines, "\n"))
	}
	a.Update(tea.WindowSizeMsg{Width: 40, Height: 11})
	for i, l := range strings.Split(a.render(), "\n") {
		if w := ansi.StringWidth(l); w != 40 {
			t.Errorf("row %d is %d wide", i, w)
		}
	}
}
