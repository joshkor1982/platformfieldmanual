package ui

import (
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

const (
	readWidth    = 96 // longer lines are hard to read
	contentsWide = 36
	margin       = 2
)

// reader shows one manual, or the help page when manual is nil.
type reader struct {
	lang   locale.Language
	manual *library.Manual
	name   string
	body   string

	doc           markdown.Doc
	lower         []string // the text of each row, for finding words
	laidOut       layoutKey
	q             string
	terms         []string // what the query looks for in this manual
	matches       []int
	first, pick   int // top row, and the picked command or -1
	width, height int
	want, wantCmd string // section, and command in it, to show once laid out
}

// layoutKey is what the layout depends on. Only a change here redoes it.
type layoutKey struct {
	width int
	dark  bool
}

func newReader(m *library.Manual, section string) *reader {
	return &reader{manual: m, name: m.Label, body: m.Body, pick: -1, want: section}
}

func (r *reader) setLanguage(lang locale.Language) {
	if r.lang != lang && r.manual == nil {
		*r = reader{name: helpTitle, body: helpFor(lang), pick: -1}
	}
	r.lang = lang
}

func (r *reader) crumb() string {
	if r.manual == nil {
		return r.lang.Text(helpTitle)
	}
	return r.name
}

func (r *reader) title() (string, string, int) {
	name := r.crumb()
	if r.manual != nil && r.lang != "" && r.lang != locale.English {
		name += r.lang.Text(" (English)")
	}
	return name, r.section(), -1
}
func (r *reader) query() string { return r.q }

func (r *reader) hints() []hint {
	if r.manual == nil {
		return sharedHints
	}
	own := []hint{{"tab", "Next Command"}, {"c", "Copy"}, {"r", "Run"}, {"/", "Find"}}
	if r.query() != "" {
		own = append(own, hint{"n/N", "Next Match"})
	}
	own = append(own, hint{"i", "Contents"}, hint{"l", "Links"}, hint{"x", "Commands"})
	return append(own, sharedHints...)
}

func (r *reader) slash() string { return filterPrompt }

func (r *reader) ownLogo() bool { return false }

func (r *reader) tip() string {
	if r.manual == nil || len(r.doc.Commands) == 0 {
		return ""
	}
	return "tab picks a command, then r runs it and c copies it"
}

func (r *reader) textWidth() int {
	return max(20, min(readWidth, r.width-2*margin-r.contentsWidth()))
}

// contentsWidth is the side list of sections, when there is room for one.
func (r *reader) contentsWidth() int {
	if r.manual == nil || r.width < 72+contentsWide {
		return 0
	}
	return contentsWide
}

// resize lays the text out again and keeps the same section on screen.
func (r *reader) resize(w, h int, t theme.Theme) {
	section, offset := "", 0
	if r.want == "" && len(r.doc.Lines) > 0 {
		if i := r.heading(); i >= 0 {
			section, offset = r.doc.Headings[i].Title, r.first-r.doc.Headings[i].Line
		}
	}
	oldWidth := r.textWidth()
	r.width, r.height = w, h
	if key := (layoutKey{r.textWidth(), t.Dark}); key != r.laidOut {
		r.laidOut = key
		r.doc = markdown.Render(r.body, key.width, t)
		r.lower = make([]string, len(r.doc.Lines))
		for i, l := range r.doc.Lines {
			r.lower[i] = strings.ToLower(l.Plain())
		}
	}
	r.find()
	switch {
	case r.want != "":
		r.jump(r.want)
		r.pickText(r.wantCmd)
		r.want, r.wantCmd = "", ""
	case section != "":
		top, pick := r.first, r.pick
		r.jump(section)
		r.pick = pick
		r.first += offset
		if oldWidth == r.textWidth() { // only the height or the colors changed
			r.first = top
		}
	}
	r.clamp()
}

func (r *reader) clamp() { r.first = max(0, min(r.first, len(r.doc.Lines)-r.height)) }

func (r *reader) jump(section string) {
	for _, h := range r.doc.Headings {
		if h.Title == section {
			r.first, r.pick = h.Line, -1
			r.clamp()
			return
		}
	}
}

// pickText picks the command with this text and brings it on screen, with the
// words that introduce it above.
func (r *reader) pickText(text string) {
	if text == "" {
		return
	}
	squeeze := func(s string) string { return strings.Join(strings.Fields(s), " ") }
	for i, c := range r.doc.Commands {
		if c.First >= r.first && squeeze(c.Text) == squeeze(text) {
			r.pick = i
			if c.End > r.first+r.height*2/3 {
				r.first = c.First - r.height/3
			}
			return
		}
	}
}

// heading is the index of the section at the top of the screen, or -1.
func (r *reader) heading() int {
	at := -1
	for i, h := range r.doc.Headings {
		if h.Line > r.first {
			break
		}
		at = i
	}
	return at
}

func (r *reader) section() string {
	if i := r.heading(); i >= 0 {
		return r.doc.Headings[i].Title
	}
	return ""
}

func (r *reader) setQuery(q string) {
	r.q = q
	r.find()
	r.match(r.first, 1)
}

// find lists the rows that hold the whole phrase or, when no row does, any of
// its words.
func (r *reader) find() {
	r.terms, r.matches = nil, nil
	q := strings.ToLower(strings.TrimSpace(r.q))
	if q == "" {
		return
	}
	r.terms = []string{q}
	if r.matches = r.rowsWith(r.terms); r.matches == nil {
		r.terms = library.Words(q)
		r.matches = r.rowsWith(r.terms)
	}
}

func (r *reader) rowsWith(words []string) []int {
	var rows []int
	for i, text := range r.lower {
		if slices.ContainsFunc(words, func(w string) bool { return strings.Contains(text, w) }) {
			rows = append(rows, i)
		}
	}
	return rows
}

// match scrolls to the nearest match from a row, going forward or back.
func (r *reader) match(from, dir int) bool {
	if len(r.matches) == 0 {
		return false
	}
	to := r.matches[0]
	if dir > 0 {
		for _, m := range r.matches {
			if m >= from {
				to = m
				break
			}
		}
	} else {
		to = r.matches[len(r.matches)-1]
		for i := len(r.matches) - 1; i >= 0; i-- {
			if r.matches[i] <= from {
				to = r.matches[i]
				break
			}
		}
	}
	r.first = to
	r.clamp()
	return true
}

func (r *reader) pickedOnScreen() bool {
	if r.pick < 0 || r.pick >= len(r.doc.Commands) {
		return false
	}
	c := r.doc.Commands[r.pick]
	return c.First < r.first+r.height && c.End > r.first
}

// choose moves to the next or previous command and keeps it on screen.
func (r *reader) choose(dir int) {
	cmds := r.doc.Commands
	if len(cmds) == 0 {
		return
	}
	switch {
	case r.pickedOnScreen():
		r.pick = max(0, min(r.pick+dir, len(cmds)-1))
	case dir > 0:
		r.pick = len(cmds) - 1
		for i, c := range cmds {
			if c.First >= r.first {
				r.pick = i
				break
			}
		}
	default:
		r.pick = 0
		for i, c := range cmds {
			if c.First < r.first {
				r.pick = i
			}
		}
	}
	if c := cmds[r.pick]; c.First < r.first || c.End > r.first+r.height {
		r.first = c.First - r.height/3
		r.clamp()
	}
}

// move handles navigation shared by manuals and the help page.
func (r *reader) move(key string) {
	page := max(r.height-2, 1)
	switch key {
	case "up", "k":
		r.first--
	case "down", "j", "enter":
		r.first++
	case "pgup", "ctrl+b":
		r.first -= page
	case "pgdown", "ctrl+f", "space":
		r.first += page
	case "ctrl+u":
		r.first -= page / 2
	case "ctrl+d":
		r.first += page / 2
	case "home", "g":
		r.first = 0
	case "end", "G":
		r.first = len(r.doc.Lines)
	case "tab":
		r.choose(1)
	case "shift+tab":
		r.choose(-1)
	case "]", "[":
		r.step(key == "]")
	}
	r.clamp()
}

func (r *reader) key(a *App, key string) tea.Cmd {
	switch key {
	case "n", "N":
		dir := 1
		if key == "N" {
			dir = -1
		}
		if !r.match(r.first+dir, dir) {
			return a.warn("No matches. Press / and type what to find.")
		}
	default:
		r.move(key)
	}
	if r.manual == nil {
		return nil
	}
	switch key {
	case "c", "y", "r":
		return r.useCommand(a, key == "r")
	case "l":
		if len(a.lib.Links(r.manual)) == 0 {
			return a.warn("This manual links to no others.")
		}
		a.push(linksTable(a.lib, r.manual))
	case "i":
		a.push(sectionsTable(r.manual))
	case "x":
		a.push(commandsTable(a.lib, r.manual, true))
	}
	return nil
}

// Never act on a previous selection after it has scrolled out of view.
func (r *reader) useCommand(a *App, run bool) tea.Cmd {
	if !r.pickedOnScreen() {
		r.choose(1)
	}
	if r.pick < 0 {
		return a.warn("This manual has no commands.")
	}
	label, warning := r.about(r.pick)
	text := r.doc.Commands[r.pick].Text
	var source *library.Command
	if r.pick < len(r.manual.More) {
		source = r.manual.More[r.pick]
	}
	a.remember(source)
	if run {
		run := newRunner(text, label, warning)
		run.source = source
		a.push(run)
		return nil
	}
	return copyText(text, warning)
}

// about is what the picked command is for and its caution. The reader and the
// library list a manual's commands in the same order; a test holds them to it.
func (r *reader) about(pick int) (label, warning string) {
	if pick < len(r.manual.More) {
		c := r.manual.More[pick]
		return c.Label, c.Warn
	}
	return "", ""
}

func (r *reader) step(forward bool) {
	i := r.heading()
	if forward && i+1 < len(r.doc.Headings) {
		r.first = r.doc.Headings[i+1].Line
	} else if !forward && i >= 0 {
		if r.first == r.doc.Headings[i].Line && i > 0 {
			i--
		}
		r.first = r.doc.Headings[i].Line
	}
}

func (r *reader) view(t theme.Theme) []markdown.Line {
	side := r.contents(t)
	lines := make([]markdown.Line, 0, r.height)
	left := markdown.Span{Text: strings.Repeat(" ", margin), Style: t.Body}
	for y := range r.height {
		line := markdown.Line{Fill: t.Body}
		if at := r.first + y; at < len(r.doc.Lines) {
			line = r.doc.Lines[at]
			if len(r.terms) > 0 {
				line = line.Highlight(r.terms, t.Match)
			}
		}
		lead := left
		if r.pick >= 0 && r.pick < len(r.doc.Commands) {
			if c := r.doc.Commands[r.pick]; r.first+y >= c.First && r.first+y < c.End {
				lead = markdown.Span{Text: "▌ ", Style: t.SelectedMark}
				line = restyle(line, t)
			}
		}
		spans := append([]markdown.Span{lead}, line.Spans...)
		if side != nil || line.Width() < r.textWidth() {
			spans = append(spans, markdown.Span{Text: strings.Repeat(" ", max(r.textWidth()-line.Width(), 0)), Style: line.Fill})
		}
		if side != nil {
			gap := r.width - margin - r.textWidth() - contentsWide
			spans = append(spans, markdown.Span{Text: strings.Repeat(" ", max(gap, 0)), Style: t.Body})
			spans = append(spans, side[y].Spans...)
		}
		lines = append(lines, markdown.Line{Spans: spans, Fill: t.Body})
	}
	return lines
}

func restyle(l markdown.Line, t theme.Theme) markdown.Line {
	out := markdown.Line{Fill: t.SelectedCode}
	for _, s := range l.Spans {
		style := t.Selected
		if s.Text == "$ " {
			style = t.SelectedMark
		}
		out.Spans = append(out.Spans, markdown.Span{Text: s.Text, Style: style})
	}
	return out
}

// contents is the site's "On This Page" list, following the text.
func (r *reader) contents(t theme.Theme) []markdown.Line {
	if r.contentsWidth() == 0 {
		return nil
	}
	now := r.heading()
	rows := r.height - 1
	from := max(0, min(now-rows/3, len(r.doc.Headings)-rows))
	bar := markdown.Span{Text: "│ ", Style: t.Line}
	out := []markdown.Line{{Spans: []markdown.Span{bar, {Text: r.lang.Text("On This Page"), Style: t.Strong}}}}
	for i := from; i < min(from+rows, len(r.doc.Headings)); i++ {
		style, mark := t.Muted, bar
		if i == now {
			style, mark = t.Heading, markdown.Span{Text: "▌ ", Style: t.Rule}
		}
		pad := ""
		if r.level(i) > 2 {
			pad = "  "
		}
		out = append(out, markdown.Line{Spans: []markdown.Span{mark, {Text: fit(pad+r.doc.Headings[i].Title, contentsWide-3), Style: style}}})
	}
	for len(out) < r.height {
		out = append(out, markdown.Line{Spans: []markdown.Span{bar}})
	}
	return out
}

func (r *reader) level(i int) int {
	if i < len(r.manual.Sections) {
		return r.manual.Sections[i].Level
	}
	return 2
}
