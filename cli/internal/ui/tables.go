package ui

import (
	"cmp"
	"strings"

	tea "charm.land/bubbletea/v2"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
)

// closest is the scope shown when only a looser search finds anything.
const closest = "closest"

func manualsTable(lib *library.Library, shelf *library.Shelf) *table {
	t := &table{
		name:    "Manuals",
		columns: []column{{name: "MANUAL", width: 26}, {name: "ABOUT", weight: 1}, {name: "COMMANDS", width: 8, muted: true, wide: true}, {name: "SHELF", width: 28, muted: true, wide: true}},
		extra:   []hint{{"x", "Commands"}},
	}
	if shelf != nil {
		t.scope = shelf.Title
	}
	t.rows = func(q string) []row {
		words := library.Words(q)
		var named, rest []row
		for _, m := range lib.Manuals {
			if shelf != nil && m.Shelf != shelf.Key {
				continue
			}
			name := strings.ToLower(m.Label + " " + m.Slug)
			if !contains(name+" "+strings.ToLower(m.About+" "+m.ShelfTitle), words) {
				continue
			}
			r := row{
				cells:  []string{m.Label, m.About, number(len(m.More)), m.ShelfTitle},
				open:   func(a *App) tea.Cmd { a.push(newReader(m, "")); return nil },
				manual: m,
			}
			if len(words) > 0 && contains(name, words) {
				named = append(named, r)
			} else {
				rest = append(rest, r)
			}
		}
		return append(named, rest...)
	}
	return t.init()
}

func shelvesTable(lib *library.Library) *table {
	t := &table{
		name:    "Shelves",
		columns: []column{{name: "SHELF", width: 32}, {name: "ABOUT", weight: 1}, {name: "MANUALS", width: 8, muted: true}},
	}
	t.rows = func(q string) []row {
		words := library.Words(q)
		var out []row
		for i := range lib.Shelves {
			s := &lib.Shelves[i]
			count, names := 0, ""
			for _, m := range lib.Manuals {
				if m.Shelf == s.Key {
					count++
					names += " " + m.Label
				}
			}
			if !contains(strings.ToLower(s.Title+" "+s.Blurb+names), words) {
				continue
			}
			out = append(out, row{
				cells: []string{emoji[s.Key] + "  " + s.Title, s.Blurb, number(count)},
				open:  func(a *App) tea.Cmd { a.push(manualsTable(lib, s)); return nil },
			})
		}
		return out
	}
	return t.init()
}

// commandsTable lists commands from the whole library or one manual. The "a"
// key switches between the everyday set and every command in the manuals.
func commandsTable(lib *library.Library, m *library.Manual, all bool) *table {
	t := &table{name: "Commands"}
	t.columns = []column{
		{name: "TASK", weight: 4},
		{name: "COMMAND", weight: 6},
		{name: "TOPIC", width: 10, weight: 2, muted: true, wide: true},
	}
	if m == nil {
		t.columns = append(t.columns, column{name: "MANUAL", width: 20, muted: true, wide: true})
	} else {
		t.subject, t.of = m.Label, m
	}
	everyday, every := lib.Everyday(), lib.All()
	if m != nil {
		everyday, every = m.Commands, append(append([]*library.Command{}, m.Commands...), m.More...)
	}
	source := func() []*library.Command {
		if all {
			return every
		}
		return everyday
	}
	setScope := func(all bool) {
		t.scope = "everyday"
		t.extra = []hint{{"c", "Copy"}, {"r", "Run"}, {"a", "Show All"}}
		if all {
			t.scope = "all"
			t.extra[2].does = "Everyday Only"
		}
	}
	t.rows = func(q string) []row {
		cmds := library.FilterCommands(source(), q)
		setScope(all)
		if len(cmds) == 0 { // look further, then more loosely
			setScope(true)
			if cmds = library.FilterCommands(every, q); len(cmds) == 0 {
				t.scope = closest
				cmds = lib.SearchCommands(q, m)
			}
		}
		out := make([]row, len(cmds))
		for i, c := range cmds {
			out[i] = commandRow(c)
		}
		return out
	}
	t.onKey = func(_ *App, t *table, key string) (tea.Cmd, bool) {
		if key != "a" {
			return nil, false
		}
		all = !all
		t.setQuery(t.q)
		t.scroll()
		return nil, true
	}
	return t.init()
}

func commandRow(c *library.Command) row {
	// Only the curated commands have a topic. For examples from the
	// manual, show the section instead. The filter already searches both.
	topic := cmp.Or(c.Topic, c.Section)
	return row{
		cells: []string{c.Label, library.FirstLine(c.Cmd), topic, c.Manual.Label},
		open: func(a *App) tea.Cmd {
			r := newReader(c.Manual, c.Section)
			if r.wantCmd = c.From; r.wantCmd == "" {
				r.wantCmd = c.Cmd
			}
			a.push(r)
			return nil
		},
		command: c, manual: c.Manual, section: c.Section,
	}
}

// problemsTable lists what goes wrong, from every manual's "Failure Modes and Fixes".
func problemsTable(lib *library.Library) *table {
	t := &table{
		name:    "Problems",
		columns: []column{{name: "PROBLEM", weight: 5}, {name: "DETAILS", weight: 6, wide: true}, {name: "MANUAL", width: 20, muted: true}},
	}
	t.rows = func(q string) []row {
		t.scope = ""
		found := library.FilterProblems(lib.Problems(), q)
		if len(found) == 0 {
			t.scope = closest
			found = lib.SearchProblems(q)
		}
		out := make([]row, len(found))
		for i, s := range found {
			out[i] = row{
				cells:  []string{s.Title, s.Problem, s.Manual.Label},
				open:   func(a *App) tea.Cmd { a.push(newReader(s.Manual, s.Title)); return nil },
				manual: s.Manual, section: s.Title,
			}
		}
		return out
	}
	return t.init()
}

// toolsTable lists the Cool Resources a terminal can use. The install command
// for this computer is the one that c copies and r runs.
func toolsTable(lib *library.Library) *table {
	t := &table{
		name:    "Tools",
		advice:  "r installs the selected tool, after you check the command",
		columns: []column{{name: "TOOL", width: 26}, {name: "WHAT IT DOES", weight: 1}, {name: "AREA", width: 26, muted: true, wide: true}},
		extra:   []hint{{"c", "Copy"}, {"r", "Run"}},
	}
	t.rows = func(q string) []row {
		found := library.FilterTools(lib.Tools(), q)
		out := make([]row, len(found))
		for i, m := range found {
			out[i] = toolRow(m)
		}
		return out
	}
	return t.init()
}

func toolRow(m *library.Manual) row {
	return row{
		cells:   []string{m.Label, m.About, m.ShelfTitle},
		open:    func(a *App) tea.Cmd { a.push(newReader(m, "")); return nil },
		command: m.Install(thisComputer), manual: m, tool: true,
	}
}

func sectionsTable(m *library.Manual) *table {
	t := &table{
		subject: m.Label, name: "Contents",
		columns: []column{{name: "SECTION", weight: 1}},
	}
	t.rows = func(q string) []row {
		words := library.Words(q)
		var out []row
		for _, s := range m.Sections {
			if !contains(strings.ToLower(s.Title), words) {
				continue
			}
			out = append(out, row{
				cells: []string{strings.Repeat("  ", max(s.Level-2, 0)) + s.Title},
				open: func(a *App) tea.Cmd { // back to the reader this list came from
					a.back()
					if r, ok := a.top().(*reader); ok {
						r.jump(s.Title)
					}
					return nil
				},
				manual: m, section: s.Title,
			})
		}
		return out
	}
	return t.init()
}

// searchTable is the search screen. Its query is the search itself, so typing
// changes the results as you go.
func searchTable(lib *library.Library, q string) *table {
	t := &table{
		name: searchName, live: true,
		columns: []column{{name: "FOUND", weight: 4}, {name: "KIND", width: 8, muted: true, wide: true}, {name: "MANUAL", width: 20, muted: true}, {name: "TEXT", weight: 6, wide: true}},
		extra:   []hint{{"c", "Copy"}, {"r", "Run"}},
	}
	t.rows = func(q string) []row {
		hits, fixed := lib.Search(q)
		t.also = fixed
		out := make([]row, len(hits))
		for i, h := range hits {
			if m := h.Tool; m != nil {
				out[i] = toolRow(m)
				out[i].cells = []string{m.Label, "tool", "Tools", h.Snippet}
				continue
			}
			if c := h.Command; c != nil {
				out[i] = commandRow(c)
				out[i].cells = []string{c.Label, "command", c.Manual.Label, h.Snippet}
				continue
			}
			s := h.Section
			out[i] = row{
				cells: []string{s.Title, "page", s.Manual.Label, h.Snippet},
				open: func(a *App) tea.Cmd {
					a.push(newReader(s.Manual, s.Title))
					return nil
				},
				manual: s.Manual, section: s.Title,
			}
		}
		return out
	}
	t.setQuery(q)
	return t
}

// linksTable lists where a manual points: other manuals, and its own sections.
func linksTable(lib *library.Library, m *library.Manual) *table {
	t := &table{
		subject: m.Label, name: "Links", scope: "to other manuals",
		columns: []column{{name: "LEADS TO", width: 28}, {name: "ABOUT", weight: 1}},
	}
	links := lib.Links(m)
	t.rows = func(q string) []row {
		words := library.Words(q)
		var out []row
		for _, l := range links {
			about := l.Manual.About
			if l.Section != "" {
				about = "Section: " + l.Section
			}
			if contains(strings.ToLower(l.Manual.Label+" "+about), words) {
				out = append(out, row{
					cells:  []string{l.Manual.Label, about},
					open:   func(a *App) tea.Cmd { a.push(newReader(l.Manual, l.Section)); return nil },
					manual: l.Manual, section: l.Section,
				})
			}
		}
		return out
	}
	return t.init()
}

func contains(text string, words []string) bool {
	for _, w := range words {
		if !strings.Contains(text, w) {
			return false
		}
	}
	return true
}
