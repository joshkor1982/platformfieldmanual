package ui

import (
	"slices"
	"strconv"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// column has a fixed width, or shares what is left by weight. Columns marked
// wide disappear on a narrow terminal.
type column struct {
	name   string
	width  int
	weight int
	wide   bool
	muted  bool
}

type row struct {
	cells   []string
	open    func(a *App) tea.Cmd
	command *library.Command
	manual  *library.Manual
	section string
	tool    bool // command installs it
}

// table is every list in the app.
type table struct {
	name, scope string
	columns     []column
	rows        func(q string) []row
	extra       []hint
	advice      string // the tip at the bottom, when the usual one is not enough
	onKey       func(a *App, t *table, key string) (tea.Cmd, bool)
	live        bool     // the query is a search, not a filter
	also        []string // words the search corrected

	q             string
	shown         []row
	cursor, first int
	width, height int
}

const wideFrom = 100

func (t *table) init() *table {
	t.shown = t.rows("")
	return t
}

func (t *table) crumb() string { return t.name }
func (t *table) query() string { return t.q }
func (t *table) selected() *row {
	if t.cursor < len(t.shown) {
		return &t.shown[t.cursor]
	}
	return nil
}

func (t *table) title() (string, string, int) {
	if t.live && len(t.also) > 0 {
		return t.name, "also " + strings.Join(t.also, ", "), len(t.shown)
	}
	if t.live && strings.TrimSpace(t.q) == "" {
		return t.name, "", -1
	}
	return t.name, t.scope, len(t.shown)
}

func (t *table) setQuery(q string) {
	t.q = q
	t.shown = t.rows(q)
	t.cursor, t.first = 0, 0
}

func (t *table) resize(w, h int, _ theme.Theme) {
	t.width, t.height = w, h
	t.scroll()
}

func (t *table) hints() []hint {
	own := []hint{{"enter", "Open"}}
	if !t.live {
		own = append(own, hint{"/", "Filter"})
	}
	return slices.Concat(own, t.extra, sharedHints)
}

func (t *table) ownLogo() bool { return false }

func (t *table) tip() string {
	if t.live {
		return ""
	}
	if t.advice != "" {
		return t.advice
	}
	return "press s and say what you need, or ? for help"
}

func (t *table) slash() string {
	if t.live { // the list is the search, so there is nothing else to filter
		return searchPrompt
	}
	return filterPrompt
}

// listHeight is the rows left for the list, under its heading and over the
// preview.
func (t *table) listHeight() int { return max(t.height-1-t.previewHeight(), 1) }

func (t *table) previewHeight() int {
	switch {
	case t.height < 14 || len(t.shown) == 0:
		return 0
	case t.live || t.shown[0].command != nil || t.shown[0].tool:
		return 7
	case t.columns[0].name == "MANUAL" || t.columns[0].name == "SHELF" || t.columns[0].name == "PROBLEM":
		return 4
	}
	return 0
}

func (t *table) scroll() {
	h := t.listHeight()
	t.cursor = max(0, min(t.cursor, len(t.shown)-1))
	t.first = max(0, min(t.first, len(t.shown)-h))
	t.first = min(t.first, t.cursor)
	t.first = max(t.first, t.cursor-h+1)
}

func (t *table) key(a *App, key string) tea.Cmd {
	if t.onKey != nil {
		if cmd, ok := t.onKey(a, t, key); ok {
			return cmd
		}
	}
	page := t.listHeight()
	switch key {
	case "up", "k":
		t.cursor--
	case "down", "j":
		t.cursor++
	case "pgup", "ctrl+b":
		t.cursor -= page
	case "pgdown", "ctrl+f", "space":
		t.cursor += page
	case "ctrl+u":
		t.cursor -= page / 2
	case "ctrl+d":
		t.cursor += page / 2
	case "home", "g":
		t.cursor = 0
	case "end", "G":
		t.cursor = len(t.shown) - 1
	default:
		if r := t.selected(); r != nil {
			return r.key(a, key)
		}
		return nil
	}
	t.scroll()
	return nil
}

const noInstall = "No install command here fits this computer. Press enter to read about it."

func (r *row) key(a *App, key string) tea.Cmd {
	switch key {
	case "enter", "right":
		return r.open(a)
	case "c", "y":
		if r.tool && r.command == nil {
			return a.warn("%s", noInstall)
		}
		if r.command == nil {
			return a.warn("Select a command to copy it. Press 2 for all commands.")
		}
		return copyText(r.command.Cmd, r.command.Warn)
	case "r":
		if r.tool && r.command == nil {
			return a.warn("%s", noInstall)
		}
		if r.command == nil {
			return a.warn("Select a command to run it. Press 2 for all commands.")
		}
		label := r.command.Label
		if r.tool {
			label = "Install " + r.manual.Label + ": " + label
		}
		a.push(newRunner(r.command.Cmd, label, r.command.Warn))
	case "x":
		if r.manual != nil {
			a.push(commandsTable(a.lib, r.manual, true))
		}
	}
	return nil
}

// layout picks the columns that fit and their widths.
func (t *table) layout() (cols []int, widths []int) {
	left, weight := t.width-3, 0
	for i, c := range t.columns {
		if c.wide && t.width < wideFrom {
			continue
		}
		cols = append(cols, i)
		left -= c.width + 2
		weight += c.weight
	}
	for _, i := range cols {
		w := t.columns[i].width
		if t.columns[i].weight > 0 {
			w += max(left, 0) * t.columns[i].weight / weight
		}
		widths = append(widths, max(w, 1))
	}
	return cols, widths
}

func (t *table) view(th theme.Theme) []markdown.Line {
	cols, widths := t.layout()
	head := markdown.Line{Spans: []markdown.Span{{Text: "   ", Style: th.Body}}, Fill: th.Body}
	for n, i := range cols {
		head.Spans = append(head.Spans, markdown.Span{Text: fit(t.columns[i].name, widths[n]) + "  ", Style: th.Heading})
	}
	lines := []markdown.Line{head}
	h := t.listHeight()
	if len(t.shown) == 0 {
		text := "Nothing here matches. Press esc to clear the filter, or s to search everything."
		if t.live {
			text = "Nothing matches. Try fewer words, or the name of the tool."
			if strings.TrimSpace(t.q) == "" {
				text = "Type what you need in plain words, such as: restart a deployment, disk full, undo last commit."
			}
		}
		lines = append(lines, markdown.Line{Fill: th.Body})
		for _, l := range markdown.Wrap([]markdown.Span{{Text: text, Style: th.Muted}}, t.width-6, th.Body) {
			l.Spans = append([]markdown.Span{{Text: "   ", Style: th.Body}}, l.Spans...)
			lines = append(lines, l)
		}
	}
	for y := t.first; y < min(t.first+h, len(t.shown)); y++ {
		lines = append(lines, t.line(th, t.shown[y], cols, widths, y == t.cursor))
	}
	for len(lines) < h+1 {
		lines = append(lines, markdown.Line{Fill: th.Body})
	}
	if t.previewHeight() > 0 {
		lines = append(lines, t.preview(th)...)
	}
	return lines
}

func (t *table) line(th theme.Theme, r row, cols, widths []int, selected bool) markdown.Line {
	first, rest, mark, hit, fill := th.Strong, th.Body, th.Body, th.Caution, th.Body
	muted, lead := th.Muted, "   "
	if selected {
		first, rest, muted = th.Selected, th.SelectedCode, th.SelectedMuted
		mark, hit, fill, lead = th.SelectedMark, th.SelectedMark, th.SelectedCode, "▌  "
	}
	if r.command != nil && r.command.Warn != "" {
		lead = strings.Replace(lead, "  ", "! ", 1)
		if !selected {
			lead = " ! "
		}
		if !selected {
			mark = th.Caution
		}
	}
	body := markdown.Line{Fill: fill}
	for n, i := range cols {
		style := rest
		if n == 0 {
			style = first
		} else if t.columns[i].muted {
			style = muted
		}
		body.Spans = append(body.Spans, markdown.Span{Text: fit(r.cells[i], widths[n]) + "  ", Style: style})
	}
	if words := append(library.Words(t.q), t.also...); len(words) > 0 {
		if t.live || t.scope == closest {
			body = body.HighlightStarts(library.Useful(words), hit)
		} else {
			body = body.Highlight(words, hit)
		}
	}
	body.Spans = append([]markdown.Span{{Text: lead, Style: mark}}, body.Spans...)
	return body
}

// preview shows the selected entry in full, since the list cuts it short.
func (t *table) preview(th theme.Theme) []markdown.Line {
	h, w := t.previewHeight(), t.width-4
	lines := []markdown.Line{{Spans: []markdown.Span{{Text: strings.Repeat("─", t.width), Style: th.Line}}, Fill: th.Body}}
	r := t.selected()
	add := func(text string, spans ...markdown.Span) {
		if text != "" {
			spans = append(spans, markdown.Span{Text: text, Style: th.Body})
		}
		for _, l := range markdown.Wrap(spans, w, th.Body) {
			l.Spans = append([]markdown.Span{{Text: "  ", Style: th.Body}}, l.Spans...)
			lines = append(lines, l)
		}
	}
	if r.tool {
		add("", markdown.Span{Text: r.manual.Label, Style: th.Heading}, markdown.Span{Text: "  " + r.manual.ShelfTitle, Style: th.Muted})
		add(r.manual.About)
		if r.command != nil {
			lines = lines[:min(len(lines), h-2)]
			add("", markdown.Span{Text: "Install: ", Style: th.Muted}, markdown.Span{Text: "$ ", Style: th.Accent}, markdown.Span{Text: r.command.Cmd, Style: th.Strong})
		}
		return fill(lines, h, th)
	}
	if !t.live && r.command == nil { // a manual, shelf or problem: its description in full
		add(r.cells[1])
		return fill(lines, h, th)
	}
	place := r.manual.Label
	if r.section != "" {
		place += " › " + r.section
	}
	switch {
	case r.command != nil:
		add("", markdown.Span{Text: r.command.Label, Style: th.Heading}, markdown.Span{Text: "  " + place, Style: th.Muted})
		for i, part := range strings.Split(r.command.Cmd, "\n") {
			prompt := "$ "
			if i > 0 {
				prompt = "  "
			}
			add("", markdown.Span{Text: prompt, Style: th.Accent}, markdown.Span{Text: strings.TrimSpace(part), Style: th.Strong})
		}
		if r.command.Warn != "" {
			lines = lines[:min(len(lines), h-2)]
			add(r.command.Warn, markdown.Span{Text: "Caution: ", Style: th.Caution})
		}
	default:
		add("", markdown.Span{Text: place, Style: th.Heading})
		add(r.cells[len(r.cells)-1])
	}
	return fill(lines, h, th)
}

func fill(lines []markdown.Line, h int, th theme.Theme) []markdown.Line {
	for len(lines) < h {
		lines = append(lines, markdown.Line{Fill: th.Body})
	}
	return lines[:h]
}

// fit cuts or pads text to an exact width.
func fit(s string, w int) string {
	s = strings.ReplaceAll(s, "\n", " ")
	if ansi.StringWidth(s) > w {
		s = ansi.Truncate(s, w, "…")
	}
	return s + strings.Repeat(" ", max(w-ansi.StringWidth(s), 0))
}

func number(n int) string {
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}
