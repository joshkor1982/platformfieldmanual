package ui

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

const (
	headerRows = 5
	promptRows = 3
	minWidth   = 40
	minHeight  = 11

	wordmark = ">PFM_" // the big logo is on the start screen
)

// sharedHints are the keys lists and manuals have in common. The rest are on
// the start screen and in help, to keep the header short.
var sharedHints = []hint{{"s", "Search"}, {":", "Go To"}, {"?", "Help"}, {"esc", "Back"}}

func (a *App) headerHeight() int {
	if a.height < 22 || a.top().ownLogo() {
		return 1
	}
	return headerRows
}

// bodyHeight is the rows inside the frame.
func (a *App) bodyHeight() int {
	h := a.height - a.headerHeight() - 3 // frame top, frame bottom, crumbs
	if a.prompt.active() {
		h -= promptRows
	}
	return h
}

// View draws the whole screen.
func (a *App) View() tea.View {
	v := tea.NewView(a.render())
	v.AltScreen = true
	v.ReportFocus = true
	v.WindowTitle = "Platform Field Manual"
	return v
}

func (a *App) render() string {
	if a.width == 0 {
		return ""
	}
	t := a.theme
	if a.width < minWidth || a.height < minHeight {
		lines := make([]string, a.height)
		for i := range lines {
			lines[i] = markdown.Line{Fill: t.Body}.Render(a.width)
		}
		lines[0] = markdown.Line{Spans: []markdown.Span{{Text: "Make this window bigger.", Style: t.Body}}, Fill: t.Body}.Render(a.width)
		return strings.Join(lines, "\n")
	}
	rows := a.header()
	if a.prompt.active() {
		rows = append(rows, a.promptBox()...)
	}
	rows = append(rows, a.frame(a.top().view(t))...)
	rows = append(rows, a.footer())
	out := make([]string, len(rows))
	for i, r := range rows {
		out[i] = r.Render(a.width)
	}
	return strings.Join(out, "\n")
}

func span(text string, s lipgloss.Style) markdown.Span { return markdown.Span{Text: text, Style: s} }

func (a *App) header() []markdown.Line {
	t := a.theme
	hints := a.top().hints()
	if a.headerHeight() == 1 {
		line := markdown.Line{Spans: []markdown.Span{span(" ", t.Body)}, Fill: t.Body}
		if !a.top().ownLogo() {
			line.Spans = []markdown.Span{span(" "+wordmark+" ", t.Strong)}
		}
		for _, h := range hints {
			next := keycap(h, t, 0)
			if line.Width()+width(next) > a.width {
				break
			}
			line.Spans = append(line.Spans, next...)
		}
		return []markdown.Line{line}
	}
	mode := string(a.mode)
	if a.mode == theme.Auto {
		mode = "auto, dark"
		if !t.Dark {
			mode = "auto, light"
		}
	}
	info := [][2]string{
		{"Manuals", number(len(a.lib.Manuals))},
		{"Commands", number(len(a.lib.Everyday())) + " everyday"},
		{"Edition", a.lib.Edition},
		{"Theme", mode},
	}
	// The keys matter most, then the logo, then the facts about this copy.
	infoWidth, logoWidth := 28, len(wordmark)+3
	if a.width < 120 {
		infoWidth = 1
	}
	if a.width < 100 {
		logoWidth = 0
	}
	rows := make([]markdown.Line, headerRows)
	for y := range rows {
		rows[y].Fill = t.Body
		rows[y].Spans = []markdown.Span{span(" ", t.Body)}
		if infoWidth == 1 {
			continue
		}
		if y < len(info) {
			rows[y].Spans = append(rows[y].Spans, span(fit(info[y][0]+":", 11), t.Accent), span(fit(info[y][1], infoWidth-12), t.Strong))
		} else {
			rows[y].Spans = append(rows[y].Spans, span(strings.Repeat(" ", infoWidth-1), t.Body))
		}
	}
	// Keys fill columns top to bottom, as many columns as fit. The last row
	// stays empty to set the header apart from the frame.
	perColumn, at := headerRows-1, infoWidth
	for from := 0; from < len(hints); from += perColumn {
		group := hints[from:min(from+perColumn, len(hints))]
		keys, names := 0, 0
		for _, h := range group {
			keys, names = max(keys, len(h.key)), max(names, len(h.does))
		}
		w := keys + names + 5
		if at+w > a.width-logoWidth {
			break
		}
		for y := range perColumn {
			if y < len(group) {
				cap := keycap(group[y], t, keys)
				rows[y].Spans = append(rows[y].Spans, cap...)
				rows[y].Spans = append(rows[y].Spans, span(strings.Repeat(" ", max(w-width(cap), 0)), t.Body))
			} else {
				rows[y].Spans = append(rows[y].Spans, span(strings.Repeat(" ", w), t.Body))
			}
		}
		at += w
	}
	if logoWidth > 0 {
		rows[0].Spans = append(rows[0].Spans, span(strings.Repeat(" ", a.width-at-logoWidth+1), t.Body), span(wordmark, t.Strong))
	}
	return rows
}

// keycap draws a key as a small cap with its action beside it.
func keycap(h hint, t theme.Theme, pad int) []markdown.Span {
	return []markdown.Span{span(" "+h.key+" ", t.Key), span(strings.Repeat(" ", max(pad-len(h.key), 0))+" "+h.does+" ", t.Muted)}
}

func width(spans []markdown.Span) int { return markdown.Line{Spans: spans}.Width() }

func (a *App) promptBox() []markdown.Line {
	t, w := a.theme, a.width
	lead := map[string]string{goPrompt: " go to > ", filterPrompt: " filter / ", searchPrompt: " search > "}[a.prompt.kind]
	text := a.prompt.text
	if room := w - ansi.StringWidth(lead) - 4; ansi.StringWidth(text) > room {
		text = ansi.TruncateLeft(text, ansi.StringWidth(text)-room, "")
	}
	spans := []markdown.Span{span("│", t.Rule), span(lead, t.Heading), span(text, t.Strong)}
	ghost := a.ghost()
	cursor := " "
	if ghost != "" {
		cursor, ghost = ghost[:1], ghost[1:]
	}
	spans = append(spans, span(cursor, t.Match), span(ansi.Truncate(ghost, max(w-width(spans)-3, 0), ""), t.Suggest))
	spans = append(spans, span(strings.Repeat(" ", max(w-width(spans)-1, 0)), t.Body), span("│", t.Rule))
	edge := strings.Repeat("─", w-2)
	return []markdown.Line{
		{Spans: []markdown.Span{span("┌"+edge+"┐", t.Rule)}, Fill: t.Body},
		{Spans: spans, Fill: t.Body},
		{Spans: []markdown.Span{span("└"+edge+"┘", t.Rule)}, Fill: t.Body},
	}
}

// ghost is the faint text after the cursor: a completion, or what to type.
func (a *App) ghost() string {
	if a.prompt.text != "" {
		if s := a.suggestion(); s != "" {
			return s[len(a.prompt.text):] + "  (tab)"
		}
		return ""
	}
	switch a.prompt.kind {
	case goPrompt:
		return "a manual such as kubernetes, or commands, shelves, theme light, quit"
	case searchPrompt:
		return "what do you need? such as restart a deployment"
	default:
		return "type to narrow this list"
	}
}

func (a *App) frame(body []markdown.Line) []markdown.Line {
	t, inner := a.theme, a.width-2
	name, scope, count := a.top().title()
	title := []markdown.Span{span(" "+name, t.Heading)}
	if scope != "" {
		room := max(inner-ansi.StringWidth(name)-24, 8)
		title = append(title, span("(", t.Muted), span(ansi.Truncate(scope, room, "…"), t.Strong), span(")", t.Muted))
	}
	if count >= 0 {
		title = append(title, span("["+number(count)+"]", t.Accent))
	}
	if q := a.top().query(); q != "" {
		title = append(title, span(" </"+ansi.Truncate(q, 16, "…")+">", t.Caution))
	}
	title = append(title, span(" ", t.Body))
	side := max(inner-width(title), 0)
	top := append([]markdown.Span{span("┌"+strings.Repeat("─", side/2), t.Line)}, title...)
	top = append(top, span(strings.Repeat("─", side-side/2)+"┐", t.Line))

	rows := []markdown.Line{{Spans: top, Fill: t.Body}}
	for y := range a.bodyHeight() {
		line := markdown.Line{Fill: t.Body}
		if y < len(body) {
			line = body[y]
		}
		spans := append([]markdown.Span{span("│", t.Line)}, clip(line, inner)...)
		rows = append(rows, markdown.Line{Spans: append(spans, span("│", t.Line)), Fill: t.Body})
	}
	return append(rows, markdown.Line{Spans: []markdown.Span{span("└"+strings.Repeat("─", inner)+"┘", t.Line)}, Fill: t.Body})
}

// clip makes a line exactly w cells wide.
func clip(l markdown.Line, w int) []markdown.Span {
	var out []markdown.Span
	used := 0
	for _, s := range l.Spans {
		sw := ansi.StringWidth(s.Text)
		if used+sw > w {
			s.Text = ansi.Truncate(s.Text, w-used, "")
			sw = ansi.StringWidth(s.Text)
		}
		out = append(out, s)
		used += sw
	}
	return append(out, span(strings.Repeat(" ", w-used), l.Fill))
}

// footer is the path through the app on the left and messages on the right.
func (a *App) footer() markdown.Line {
	t := a.theme
	line := markdown.Line{Fill: t.Body}
	if a.flash.text != "" {
		style := t.Strong
		if a.flash.bad {
			style = t.Caution
		}
		line.Spans = append(line.Spans, span(" "+ansi.Truncate(a.flash.text, a.width-2, "…"), style))
		return line
	}
	for i, s := range a.stack {
		style := t.Crumb
		if i == len(a.stack)-1 {
			style = t.CrumbActive
		}
		line.Spans = append(line.Spans, span(fmt.Sprintf(" %s ", strings.ToLower(s.crumb())), style), span(" ", t.Body))
	}
	tip := a.top().tip()
	switch a.prompt.kind {
	case goPrompt:
		tip = ""
	case filterPrompt, searchPrompt:
		tip = "up and down to choose, enter when done typing"
	}
	if room := a.width - line.Width() - len(tip) - 1; tip != "" && room > 0 {
		line.Spans = append(line.Spans, span(strings.Repeat(" ", room)+tip+" ", t.Muted))
	}
	return line
}
