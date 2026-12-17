package ui

import (
	"strings"

	tea "charm.land/bubbletea/v2"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// start is the first screen: what you can do here, and how it works. Each
// choice shows the key that does the same thing from any other screen.
type start struct {
	choices       []choice
	edition       string
	cursor        int
	width, height int
}

type choice struct{ key, name, about, emoji string }

// steps explain the program in the order a reader meets them.
var steps = []struct{ name, key, does string }{
	{"Find", "s", "then type what you need, such as: disk full"},
	{"Read", "enter", "opens the manual at the right place"},
	{"Copy", "c", "copies the command"},
	{"Run", "r", "runs it on this computer, after you check it"},
}

func newStart(lib *library.Library) *start {
	return &start{edition: lib.Edition, choices: []choice{
		{"s", "Search", "Say what you need in plain words", "🔍"},
		{"1", "Manuals", "Read any of the " + number(len(lib.Manuals)) + " manuals", "📖"},
		{"2", "Commands", "Look through " + number(len(lib.Everyday())) + " everyday commands", "💻"},
		{"3", "Shelves", "Browse the manuals by topic", "📚"},
		{"4", "Problems", "Fix one of " + number(len(lib.Problems())) + " things that go wrong", "🔧"},
		{"5", "Tools", "Install one of " + number(len(lib.Tools())) + " handy tools", "🧰"},
		{"?", "Help", "See every key", "❓"},
	}}
}

func (s *start) crumb() string { return "Start" }
func (s *start) title() (string, string, int) {
	return "Platform Field Manual", "edition " + s.edition, -1
}
func (s *start) query() string                  { return "" }
func (s *start) setQuery(string)                {}
func (s *start) resize(w, h int, _ theme.Theme) { s.width, s.height = w, h }
func (s *start) slash() string                  { return searchPrompt } // there is no list to filter
func (s *start) ownLogo() bool                  { return true }
func (s *start) tip() string                    { return "up and down choose, enter opens, or press the key shown" }
func (s *start) hints() []hint {
	return []hint{{"enter", "Open"}, {":", "Go To"}, {"t", "Theme"}, {"q", "Quit"}}
}

func (s *start) key(a *App, key string) tea.Cmd {
	last := len(s.choices) - 1
	switch key {
	case "up", "k", "shift+tab":
		s.cursor = max(s.cursor-1, 0)
	case "down", "j", "tab":
		s.cursor = min(s.cursor+1, last)
	case "home", "g":
		s.cursor = 0
	case "end", "G":
		s.cursor = last
	case "enter":
		return a.key(s.choices[s.cursor].key)
	}
	return nil
}

// startWidth is the widest line, the last step.
const startWidth = 63

// view drops the blank lines, the logo, then the steps as the window shrinks.
// The choices always show.
func (s *start) view(t theme.Theme) []markdown.Line {
	var lines []markdown.Line
	for _, l := range []look{{true, true, true}, {true, true, false}, {false, true, true}, {false, true, false}, {}} {
		if l.logo && s.width < startWidth {
			continue
		}
		if lines = s.draw(t, l); len(lines) <= s.height {
			break
		}
	}
	for range min(2, (s.height-len(lines))/2) {
		lines = append([]markdown.Line{{Fill: t.Body}}, lines...)
	}
	// Center the block.
	w := min(startWidth, s.width)
	for i, l := range lines {
		spans := append([]markdown.Span{span(strings.Repeat(" ", (s.width-w)/2), t.Body)}, clip(l, w)...)
		lines[i] = markdown.Line{Spans: spans, Fill: t.Body}
	}
	return lines
}

// look is what there is room for.
type look struct{ logo, steps, gaps bool }

func (s *start) draw(t theme.Theme, l look) []markdown.Line {
	var lines []markdown.Line
	add := func(spans ...markdown.Span) { lines = append(lines, markdown.Line{Spans: spans, Fill: t.Body}) }
	gap := func() {
		if l.gaps {
			add()
		}
	}
	if l.logo {
		left := strings.Repeat(" ", (startWidth-theme.LogoWidth)/2)
		for i, line := range theme.Logo {
			add(span(left+line, t.Logo[i]))
		}
		add()
		gap()
	}
	for i, c := range s.choices {
		lead, mark, name, about, key, fill := " ", t.Body, t.Strong, t.Muted, t.Key, t.Body
		if i == s.cursor {
			lead, mark, name, about, key, fill = "▌", t.SelectedMark, t.Selected, t.SelectedMuted, t.CrumbActive, t.SelectedCode
		}
		lines = append(lines, markdown.Line{Spans: []markdown.Span{
			span(lead, mark), span(c.emoji+"  ", name), span(" "+c.key+" ", key), span("  "+fit(c.name, 11), name), span(c.about, about),
		}, Fill: fill})
	}
	if l.steps {
		add()
		gap()
		for _, step := range steps {
			add(span(" "+fit(step.name, 6), t.Strong), span(" "+step.key+" ", t.Key), span(" "+step.does, t.Muted))
		}
	}
	return lines
}
