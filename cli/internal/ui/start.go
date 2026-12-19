package ui

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// start is the first screen: what you can do here, and how it works. Each
// choice shows the key that does the same thing from any other screen.
type start struct {
	lang          locale.Language
	choices       []choice
	edition       string
	cursor        int
	width, height int
}

type choice struct {
	key, name, about, emoji string
	count                   int
}

func newStart(lib *library.Library) *start {
	return &start{edition: lib.Edition, choices: []choice{
		{"s", "Search", "Try “disk full”", "🔍", -1},
		{"1", "Manuals", "%s manuals", "📖", len(lib.Manuals)},
		{"2", "Commands", "%s everyday", "💻", len(lib.Everyday())},
		{"3", "Shelves", "Browse by topic", "📚", -1},
		{"4", "Problems", "%s fixes", "🔧", len(lib.Problems())},
		{"5", "Tools", "%s tools", "🧰", len(lib.Tools())},
		{"?", "Help", "Keyboard guide", "❓", -1},
	}}
}

func (s *start) setLanguage(lang locale.Language) { s.lang = lang }
func (s *start) crumb() string                    { return s.lang.Text("Start") }
func (s *start) title() (string, string, int) {
	return "Platform Field Manual", "v" + s.edition, -1
}
func (s *start) query() string                  { return "" }
func (s *start) setQuery(string)                {}
func (s *start) resize(w, h int, _ theme.Theme) { s.width, s.height = w, h }
func (s *start) slash() string                  { return searchPrompt } // there is no list to filter
func (s *start) ownLogo() bool                  { return true }
func (s *start) tip() string                    { return "Press a shortcut or choose with ↑↓" }
func (s *start) hints() []hint {
	return []hint{{"↑↓", "Choose"}, {"enter", "Open"}, {"L", "Language"}, {":", "Go To"}, {"t", "Theme"}, {"q", "Quit"}}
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

// A single column keeps the choices in the same place in both themes.
// On small screens, drop the extra space, the logo and finally the guide.
func (s *start) view(t theme.Theme) []markdown.Line {
	tr := s.lang.Text
	// Size the name column to the longest name in this language, so a long
	// translation never runs into its description.
	nameWidth := 11
	for _, c := range s.choices {
		nameWidth = max(nameWidth, ansi.StringWidth(tr(c.name))+2)
	}
	w := min(s.width, 31+nameWidth)
	left := strings.Repeat(" ", (s.width-w)/2)
	var lines []markdown.Line
	gap := func() { lines = append(lines, markdown.Line{Fill: t.Body}) }
	center := func(spans ...markdown.Span) {
		pad := strings.Repeat(" ", max(0, (s.width-width(spans))/2))
		lines = append(lines, markdown.Line{Spans: append([]markdown.Span{span(pad, t.Body)}, spans...), Fill: t.Body})
	}
	extra := s.height - len(s.choices)
	if extra >= 10 && w >= theme.LogoWidth {
		for i, line := range theme.Logo {
			center(span(line, t.Logo[i]))
		}
		gap()
		if extra >= 12 {
			gap()
		}
	}
	for i, c := range s.choices {
		lead, mark, name, about, key, fill := " ", t.Body, t.Strong, t.Muted, t.Key, t.Body
		if i == s.cursor {
			lead, mark, name, about, key, fill = "▌", t.SelectedMark, t.Selected, t.SelectedMuted, t.CrumbActive, t.SelectedCode
		}
		description := tr(c.about)
		if c.count >= 0 {
			description = fmt.Sprintf(description, number(c.count))
		}
		row := markdown.Line{Spans: []markdown.Span{
			span(lead, mark), span(" "+c.emoji+"  ", name), span(" "+c.key+" ", key), span("  "+fit(tr(c.name), nameWidth), name), span(ansi.Truncate(description, max(w-11-nameWidth, 0), "…"), about),
		}, Fill: fill}
		lines = append(lines, markdown.Line{Spans: append([]markdown.Span{span(left, t.Body)}, clip(row, w)...), Fill: t.Body})
	}
	if s.height-len(lines) >= 3 && w >= 42 {
		gap()
		if s.height-len(lines) > 2 {
			gap()
		}
		var keys []markdown.Span
		for i, h := range []hint{{"s", "Find"}, {"enter", "Read"}, {"c", "Copy"}, {"r", "Run"}} {
			if i > 0 {
				keys = append(keys, span("  ", t.Body))
			}
			keys = append(keys, span(" "+h.key+" ", t.Key), span(" "+tr(h.does), t.Strong))
		}
		center(keys...)
		center(span(tr("A command runs only after you check it"), t.Muted))
	}
	pad := max(0, (s.height-len(lines))/2)
	top := make([]markdown.Line, pad)
	for i := range top {
		top[i].Fill = t.Body
	}
	return append(top, lines...)
}
