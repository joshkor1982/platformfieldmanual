package ui

import (
	"errors"
	"strings"
	"sync"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// begin opens the app on the list of manuals.
func begin(t *testing.T, opts Options) *App {
	t.Helper()
	a := launch(t, opts)
	press(a, "1")
	return a
}

// Only the embedded data and its read-only index are shared. Each test
// starts with a fresh app, screens and settings.
var testLibrary = sync.OnceValues(library.Load)

func launch(t *testing.T, opts Options) *App {
	t.Helper()
	lib, err := testLibrary()
	if err != nil {
		t.Fatal(err)
	}
	if opts.Mode == "" {
		opts.Mode = theme.Auto
	}
	a := New(lib, opts)
	a.Update(tea.WindowSizeMsg{Width: 140, Height: 40})
	return a
}

var special = map[string]rune{
	"enter": tea.KeyEnter, "esc": tea.KeyEscape, "tab": tea.KeyTab, "down": tea.KeyDown, "up": tea.KeyUp,
	"backspace": tea.KeyBackspace, "pgdown": tea.KeyPgDown, "end": tea.KeyEnd, "home": tea.KeyHome,
}

func press(a *App, keys ...string) tea.Cmd {
	var cmd tea.Cmd
	for _, k := range keys {
		if code, ok := special[k]; ok {
			_, cmd = a.Update(tea.KeyPressMsg{Code: code})
			continue
		}
		for _, r := range k {
			_, cmd = a.Update(tea.KeyPressMsg{Code: r, Text: string(r)})
		}
	}
	return cmd
}

func crumbs(a *App) string {
	var names []string
	for _, s := range a.stack {
		names = append(names, s.crumb())
	}
	return strings.Join(names, " > ")
}

func TestGettingAround(t *testing.T) {
	for name, c := range map[string]struct {
		keys []string
		want string
	}{
		"the list":            {nil, "Start > Manuals"},
		"open the first":      {[]string{"enter"}, "Start > Manuals > Platform Engineering"},
		"and back":            {[]string{"enter", "esc"}, "Start > Manuals"},
		"filter then open":    {[]string{"/", "argo", "enter", "enter"}, "Start > Manuals > Argo CD"},
		"go to a manual":      {[]string{":", "k8s", "enter"}, "Start > Manuals > Kubernetes"},
		"complete a name":     {[]string{":", "terraf", "tab", "enter"}, "Start > Manuals > Terraform"},
		"a manual's commands": {[]string{":", "helm rollback", "enter"}, "Start > Manuals > Helm Commands"},
		"unknown is a search": {[]string{":", "crashloopbackoff pod", "enter"}, "Start > Manuals > Search"},
		"command to manual":   {[]string{"2", "enter"}, "Start > Commands > Platform Engineering"},
		"problem to its fix":  {[]string{"4", "/", "imagepullbackoff", "enter", "enter"}, "Start > Problems > Kubernetes"},
		"tool":                {[]string{"5", "/", "kubectx", "enter", "enter"}, "Start > Tools > kubectx"},
		"shelf to manual":     {[]string{"3", "enter", "enter"}, "Start > Shelves > Manuals > Platform Engineering"},
		"contents and back":   {[]string{"enter", "i", "down", "down", "enter"}, "Start > Manuals > Platform Engineering"},
		"help":                {[]string{"?", "?"}, "Start > Manuals > Help"},
		"q goes back":         {[]string{"?", "q"}, "Start > Manuals"},
		"back to the start":   {[]string{"esc"}, "Start"},
		"straight there":      {[]string{"enter", "0"}, "Start"},
		"by name":             {[]string{":", "start", "enter"}, "Start"},
	} {
		a := begin(t, Options{})
		press(a, c.keys...)
		if got := crumbs(a); got != c.want {
			t.Errorf("%s: at %q, want %q", name, got, c.want)
		}
	}
}

func TestEscClearsTheFilterBeforeLeaving(t *testing.T) {
	a := begin(t, Options{})
	press(a, "3", "enter", "/", "kube", "enter")
	if a.top().query() != "kube" {
		t.Fatalf("filter is %q", a.top().query())
	}
	press(a, "esc")
	if a.top().query() != "" || len(a.stack) != 3 {
		t.Errorf("after one esc: filter %q, %d screens", a.top().query(), len(a.stack))
	}
	press(a, "esc")
	if len(a.stack) != 2 {
		t.Errorf("after two: %d screens", len(a.stack))
	}
}

func TestQuit(t *testing.T) {
	for _, keys := range [][]string{{"q", "q"}, {":", "quit", "enter"}, {":", "q", "enter"}} {
		a := begin(t, Options{})
		cmd := press(a, keys...)
		if cmd == nil {
			t.Errorf("%v did not quit", keys)
			continue
		}
		if _, ok := cmd().(tea.QuitMsg); !ok {
			t.Errorf("%v did not quit", keys)
		}
	}
}

func TestEmptyEverydayFilterWidens(t *testing.T) {
	a := begin(t, Options{})
	// A phrase the manuals teach but the everyday list does not carry.
	press(a, "2", "/", "gremlins unleash")
	if _, scope, n := a.top().title(); scope != "all" || n == 0 {
		t.Errorf("scope %s with %d rows", scope, n)
	}
	press(a, "esc")
	if _, scope, _ := a.top().title(); scope != "everyday" {
		t.Errorf("scope stayed %s after clearing", scope)
	}
}

// Each screen must be exactly the size of the terminal, whatever that is.
func TestEveryScreenFillsTheTerminal(t *testing.T) {
	if testing.Short() {
		t.Skip("the race detector learns nothing from repeating this, and it is slow there")
	}
	screens := [][]string{
		{}, {"0"}, {"0", ":"}, {"2"}, {"2", "a"}, {"3"}, {"4"}, {"4", "/", "pull"}, {"5"}, {"5", "enter"}, {"5", "r"}, {"enter"}, {"enter", "tab"}, {"enter", "/", "platform"}, {"enter", "i"}, {"?"},
		{":", "kub"}, {"/", "zzzz"}, {"s", "oom", "enter"}, {"2", "end"}, {":kubernetes"}, {"s"},
	}
	for _, size := range [][2]int{{200, 60}, {140, 40}, {100, 30}, {80, 24}, {60, 18}, {40, 11}, {40, 10}, {30, 5}, {1, 1}} {
		for _, keys := range screens {
			a := begin(t, Options{})
			press(a, keys...)
			a.Update(tea.WindowSizeMsg{Width: size[0], Height: size[1]})
			lines := strings.Split(a.render(), "\n")
			if len(lines) != size[1] {
				t.Errorf("%v at %v: %d rows", keys, size, len(lines))
			}
			for i, l := range lines {
				if w := ansi.StringWidth(l); w != size[0] {
					t.Errorf("%v at %v: row %d is %d wide", keys, size, i, w)
					break
				}
			}
		}
	}
}

func TestResizeKeepsYourPlace(t *testing.T) {
	a := begin(t, Options{})
	press(a, ":", "kubernetes", "enter")
	r := a.top().(*reader)
	r.jump("Debug a Pod")
	a.Update(tea.WindowSizeMsg{Width: 70, Height: 30})
	if got := r.section(); got != "Debug a Pod" {
		t.Errorf("moved to %q", got)
	}
	press(a, "tab")
	first, pick := r.first, r.pick
	press(a, "t", "t", "t")
	press(a, "r", "esc")
	if r.first != first || r.pick != pick {
		t.Errorf("a new theme and a visit to the run screen moved from row %d, command %d to %d, %d", first, pick, r.first, r.pick)
	}
}

func TestThemeFollowsTheTerminalOnlyInAuto(t *testing.T) {
	var saved []theme.Mode
	a := begin(t, Options{SaveMode: func(m theme.Mode) error { saved = append(saved, m); return nil }})
	white, black := tea.BackgroundColorMsg{Color: ansi.BrightWhite}, tea.BackgroundColorMsg{Color: ansi.Black}
	a.Update(white)
	if a.theme.Dark {
		t.Error("auto ignored a white terminal")
	}
	press(a, ":", "theme light", "enter")
	a.Update(black)
	if a.theme.Dark {
		t.Error("a chosen theme must not follow the terminal")
	}
	press(a, ":", "theme auto", "enter")
	if !a.theme.Dark {
		t.Error("auto did not pick up the terminal's color")
	}
	if len(saved) != 2 || saved[0] != theme.Light || saved[1] != theme.Auto {
		t.Errorf("saved %v", saved)
	}
}

func TestCopyMessages(t *testing.T) {
	a := begin(t, Options{})
	a.Update(copied{text: "kubectl logs <pod> -n <ns> <pod>"})
	if a.flash.text != "Copied. Fill in <pod>, <ns>." {
		t.Errorf("got %q", a.flash.text)
	}
	a.Update(copied{text: "rm x", warn: "Deletes x."})
	if !a.flash.bad || a.flash.text != "Copied. Caution: Deletes x." {
		t.Errorf("got %q", a.flash.text)
	}
	a.Update(copied{err: errors.New("no display")})
	if !a.flash.bad || !strings.Contains(a.flash.text, "no display") {
		t.Errorf("a failed copy said %q", a.flash.text)
	}
}

func TestClipboardTool(t *testing.T) {
	has := func(names ...string) func(string) bool {
		return func(n string) bool { return strings.Contains(strings.Join(names, " "), n) }
	}
	for _, c := range []struct {
		os   string
		env  map[string]string
		has  func(string) bool
		want string
	}{
		{"darwin", nil, has(), "pbcopy"},
		{"darwin", map[string]string{"SSH_TTY": "/dev/ttys1"}, has(), ""},
		{"linux", map[string]string{"WAYLAND_DISPLAY": "w"}, has("wl-copy"), "wl-copy"},
		{"linux", map[string]string{"DISPLAY": ":0"}, has("xclip", "xsel"), "xclip"},
		{"linux", nil, has("xclip"), ""},
	} {
		got := clipboardTool(c.os, func(k string) string { return c.env[k] }, c.has)
		if name := strings.Join(append(got, "")[:1], ""); name != c.want {
			t.Errorf("%s %v: got %q, want %q", c.os, c.env, name, c.want)
		}
	}
}

func TestPickedCommandStaysOnScreen(t *testing.T) {
	a := begin(t, Options{})
	press(a, ":", "kubernetes", "enter")
	r := a.top().(*reader)
	for range len(r.doc.Commands) + 3 {
		press(a, "tab")
		c := r.doc.Commands[r.pick]
		if c.First < r.first || c.End > r.first+r.height {
			t.Fatalf("command %d at rows %d to %d, screen starts at %d", r.pick, c.First, c.End, r.first)
		}
	}
	if r.pick != len(r.doc.Commands)-1 {
		t.Errorf("stopped at command %d of %d", r.pick, len(r.doc.Commands))
	}
}

// Opening a command from any list must land on that command, ready to copy.
func TestOpeningACommandShowsIt(t *testing.T) {
	a := begin(t, Options{})
	for _, c := range a.lib.Everyday() {
		if c.Manual.Slug != "kubernetes" && c.Manual.Slug != "docker" && c.Manual.Slug != "aws_cli" {
			continue
		}
		commandRow(c).open(a)
		r := a.top().(*reader)
		if r.pick < 0 {
			t.Errorf("%s: %q is not picked", c.Manual.Slug, c.Cmd)
		} else if at := r.doc.Commands[r.pick]; at.First < r.first || at.End > r.first+r.height {
			t.Errorf("%s: %q is off screen", c.Manual.Slug, c.Cmd)
		}
		a.back()
	}
}

func TestSearchAsYouType(t *testing.T) {
	a := begin(t, Options{})
	press(a, "s")
	if crumbs(a) != "Start > Manuals > Search" {
		t.Fatal(crumbs(a))
	}
	press(a, "helm roll")
	if n := len(a.top().(*table).shown); n == 0 {
		t.Error("no results while typing")
	}
	press(a, "enter", "enter")
	if len(a.stack) != 4 {
		t.Errorf("enter did not open a result: %s", crumbs(a))
	}
	press(a, "esc")
	if a.top().query() != "helm roll" {
		t.Error("going back lost the search")
	}
	press(a, "esc")
	if crumbs(a) != "Start > Manuals" {
		t.Errorf("one esc should leave the search: %s", crumbs(a))
	}
	press(a, "s", "esc")
	if crumbs(a) != "Start > Manuals" || a.prompt.active() {
		t.Errorf("esc from an empty search: %s", crumbs(a))
	}
}

func TestLinksLeadSomewhere(t *testing.T) {
	a := begin(t, Options{})
	press(a, ":", "kubernetes", "enter", "l", "enter")
	if len(a.stack) != 5 {
		t.Errorf("at %s", crumbs(a))
	}
}

func TestStartScreen(t *testing.T) {
	for _, c := range []struct {
		keys []string
		want string
	}{
		{nil, "Start"},
		{[]string{"enter"}, "Start > Search"},
		{[]string{"enter", "esc"}, "Start"},
		{[]string{"/"}, "Start > Search"},
		{[]string{"down", "enter"}, "Start > Manuals"},
		{[]string{"down", "down", "enter"}, "Start > Commands"},
		{[]string{"down", "down", "down", "enter"}, "Start > Shelves"},
		{[]string{"G", "enter"}, "Start > Help"},
		{[]string{"up", "esc"}, "Start"},
	} {
		a := launch(t, Options{})
		press(a, c.keys...)
		if got := crumbs(a); got != c.want {
			t.Errorf("%v: at %q, want %q", c.keys, got, c.want)
		}
	}
	// The choices and the explanation fit an ordinary window, also while typing
	// after ":", and the choices fit the smallest one.
	for _, c := range []struct {
		width, height int
		keys          []string
		how           bool
	}{{140, 40, nil, true}, {80, 24, nil, true}, {80, 24, []string{":"}, true}, {minWidth, minHeight, nil, false}} {
		a := launch(t, Options{})
		press(a, c.keys...)
		a.Update(tea.WindowSizeMsg{Width: c.width, Height: c.height})
		text := ansi.Strip(a.render())
		for _, choice := range a.stack[0].(*start).choices {
			if !strings.Contains(text, " "+choice.key+"   "+choice.name) {
				t.Errorf("%dx%d does not show %s", c.width, c.height, choice.name)
			}
		}
		if c.how != strings.Contains(text, "after you check it") {
			t.Errorf("%dx%d: explanation shown is not %v", c.width, c.height, c.how)
		}
	}
}

// A key keeps its meaning on every screen, and the header has room to show all
// of a screen's keys from 80 columns up.
func TestKeysMeanTheSameEverywhere(t *testing.T) {
	if testing.Short() {
		t.Skip("the race detector learns nothing from repeating this, and it is slow there")
	}
	meaning := map[string]string{}
	for _, keys := range [][]string{
		{"0"}, {}, {"3"}, {"4"}, {"5"}, {"2"}, {"2", "a"}, {"s", "pod", "enter"}, {"?"},
		{"enter"}, {"enter", "/", "platform", "enter"}, {"enter", "i"}, {"enter", "l"}, {"2", "r"},
	} {
		a := begin(t, Options{})
		press(a, keys...)
		for _, width := range []int{80, 100, 120, 160} {
			a.Update(tea.WindowSizeMsg{Width: width, Height: 24})
			header := ansi.Strip(strings.Join(strings.Split(a.render(), "\n")[:headerRows], "\n"))
			for _, h := range a.top().hints() {
				if !strings.Contains(header, h.does) {
					t.Errorf("%s at %d wide: no room for %s %s", crumbs(a), width, h.key, h.does)
				}
			}
		}
		for _, h := range a.top().hints() {
			switch h.key {
			case "enter", "/", "a": // forward, look in this screen, and a switch
				continue
			case "esc": // always the way out; running says that nothing ran
				continue
			}
			if was, ok := meaning[h.key]; ok && was != h.does {
				t.Errorf("%s is both %q and %q", h.key, was, h.does)
			}
			meaning[h.key] = h.does
		}
	}
}

// Emoji that terminals measure differently would push the columns apart.
func TestEmoji(t *testing.T) {
	a := launch(t, Options{})
	all := map[string]string{}
	for _, s := range a.lib.Shelves {
		all[s.Title] = emoji[s.Key]
	}
	for _, c := range a.stack[0].(*start).choices {
		all[c.name] = c.emoji
	}
	for name, e := range all {
		if ansi.StringWidth(e) != 2 || len([]rune(e)) != 1 {
			t.Errorf("%s: %q is not one character, two wide", name, e)
		}
	}
}

func TestPromptCancelRestoresResults(t *testing.T) {
	a := launch(t, Options{})
	press(a, "s", "helm", "enter", "/", " rollback", "esc")
	if a.top().query() != "helm" || a.prompt.active() || crumbs(a) != "Start > Search" {
		t.Fatalf("lost search on cancel: %s %q", crumbs(a), a.top().query())
	}
	press(a, "1", "/", "kube", "enter", "/", "rn", "esc")
	if a.top().query() != "kube" || a.prompt.active() {
		t.Fatalf("lost filter: %q", a.top().query())
	}
	press(a, "esc")
	if a.top().query() != "" {
		t.Fatal("esc outside the prompt should clear the filter")
	}
}

func TestPromptHandlesUnicodeAndResizing(t *testing.T) {
	a := launch(t, Options{})
	for _, size := range [][2]int{{0, 24}, {80, 0}, {0, 0}} {
		a.Update(tea.WindowSizeMsg{Width: size[0], Height: size[1]})
		if a.render() != "" {
			t.Error("empty terminal should have no output")
		}
	}
	a.Update(tea.WindowSizeMsg{Width: 40, Height: 11})
	press(a, ":", "K")
	if !strings.HasPrefix(a.ghost(), "u") {
		t.Errorf("completion skipped characters: %q", a.ghost())
	}
	a.Update(tea.PasteMsg{Content: "\x1b[2J"})
	if a.prompt.text != "K" || !a.flash.bad {
		t.Fatalf("accepted control characters: %q", a.prompt.text)
	}
	press(a, "esc", "1", "/", strings.Repeat("界", 24), "enter")
	for _, line := range strings.Split(ansi.Strip(a.render()), "\n") {
		if ansi.StringWidth(line) != 40 || strings.HasPrefix(line, "┌") && !strings.HasSuffix(line, "┐") {
			t.Errorf("broken narrow frame: %q", line)
		}
	}
}

func TestReaderRunFollowsVisibleCommand(t *testing.T) {
	a := launch(t, Options{})
	press(a, ":", "kubernetes", "enter", "tab")
	r := a.top().(*reader)
	before := r.pick
	press(a, "pgdown", "pgdown", "pgdown")
	if r.pickedOnScreen() {
		t.Fatal("fixture did not scroll away")
	}
	press(a, "r")
	cmd, ok := a.top().(*runner)
	if !ok || !r.pickedOnScreen() || r.pick == before || cmd.cmd != r.doc.Commands[r.pick].Text {
		t.Fatal("run used an off-screen selection")
	}
}
