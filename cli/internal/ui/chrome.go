package ui

import (
	"runtime"
	"strings"
	"unicode/utf8"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
)

const (
	headerRows = 2
	promptRows = 1
	minWidth   = 40
	minHeight  = 11

	wordmark = ">PFM_" // the big logo is on the start screen
)

// sharedHints are the keys lists and manuals have in common. The rest are on
// the start screen and in help, to keep the header short.
var sharedHints = []hint{{"s", "Search"}, {":", "Go To"}, {"?", "Help"}, {"esc", "Back"}}

func (a *App) headerHeight() int {
	if a.height < 16 || a.prompt.active() || len(a.top().hints()) <= 4 || a.top().ownLogo() {
		return 1
	}
	return headerRows
}

// bodyHeight is the rows inside the frame.
func (a *App) bodyHeight() int {
	h := a.height - a.headerHeight() - 3 // frame top, frame bottom, crumbs
	if a.paneVisible() {
		h -= a.paneHeight()
	}
	if a.prompt.active() {
		h -= promptRows
	}
	if a.nextVisible() {
		h--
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
	if a.width <= 0 || a.height <= 0 {
		return ""
	}
	t := a.theme
	if a.width < minWidth || a.height < minHeight || a.shell != nil && a.shell.focused && !a.paneVisible() {
		lines := make([]string, a.height)
		for i := range lines {
			lines[i] = markdown.Line{Fill: t.Body}.Render(a.width)
		}
		lines[0] = markdown.Line{Spans: []markdown.Span{{Text: a.opts.Language.Text("Make this window bigger."), Style: t.Body}}, Fill: t.Body}.Render(a.width)
		return strings.Join(lines, "\n")
	}
	rows := a.header()
	if a.prompt.active() {
		rows = append(rows, a.promptBox()...)
	}
	rows = append(rows, a.frame(a.top().view(t))...)
	if a.nextVisible() {
		rows = append(rows, a.nextLine())
	}
	rows = append(rows, a.footer())
	if a.paneVisible() {
		rows = append(rows, a.paneView()...)
	}
	out := make([]string, len(rows))
	for i, r := range rows {
		out[i] = r.Render(a.width)
	}
	return strings.Join(out, "\n")
}

func span(text string, s lipgloss.Style) markdown.Span { return markdown.Span{Text: text, Style: s} }

// Keep the shortcuts close to the content. While typing, display only the
// keys the prompt accepts. A short terminal gets the first row.
func (a *App) header() []markdown.Line {
	t := a.theme
	hints := a.top().hints()
	if a.prompt.active() {
		hints = a.promptHints()
	}
	rows := make([]markdown.Line, a.headerHeight())
	perRow := (len(hints) + len(rows) - 1) / len(rows)
	group := func(i int) []hint { return hints[min(i*perRow, len(hints)):min((i+1)*perRow, len(hints))] }
	// Every row drops the padding around its keys if one row has to, so the
	// rows keep the same rhythm.
	pad := " "
	for i := range rows {
		needed := 1
		for _, h := range group(i) {
			needed += ansi.StringWidth(h.key) + ansi.StringWidth(a.opts.Language.Text(h.does)) + 4
		}
		if needed > a.width {
			pad = ""
		}
	}
	// While the shell has the keyboard, these keys reach the shell instead,
	// so they are drawn as plain text rather than as keys.
	keyStyle := t.Key
	if a.shell != nil && a.shell.focused {
		keyStyle = t.Muted
	}
	for i := range rows {
		line := markdown.Line{Spans: []markdown.Span{span(" ", t.Body)}, Fill: t.Body}
		for _, h := range group(i) {
			key := []markdown.Span{span(pad+h.key+pad, keyStyle), span(" "+a.opts.Language.Text(h.does)+" ", t.Muted)}
			if line.Width()+width(key) > a.width {
				break
			}
			line.Spans = append(line.Spans, key...)
		}
		if pad := a.width - line.Width() - len(wordmark) - 1; i == 0 && !a.top().ownLogo() && pad >= 2 {
			line.Spans = append(line.Spans, span(strings.Repeat(" ", pad), t.Body), span(wordmark, t.Heading))
		}
		rows[i] = line
	}
	return rows
}

// promptHints are the keys the prompt accepts. Tab shows in a search only
// while there is a suggestion to take.
func (a *App) promptHints() []hint {
	if a.prompt.kind == goPrompt {
		return []hint{{"enter", "Go"}, {"esc", "Cancel"}, {"tab", "Complete"}, {"ctrl+u", "Clear"}}
	}
	hints := []hint{{"enter", "Apply"}, {"esc", "Cancel"}, {"↑↓", "Select"}, {"ctrl+u", "Clear"}}
	if a.prompt.kind == searchPrompt && a.offered() != "" {
		hints = append(hints, hint{"tab", "Complete"})
	}
	return hints
}

func width(spans []markdown.Span) int { return markdown.Line{Spans: spans}.Width() }

func (a *App) promptBox() []markdown.Line {
	t := a.theme
	lead := map[string]string{goPrompt: "Go to", filterPrompt: "Filter", searchPrompt: "Search"}[a.prompt.kind]
	spans := []markdown.Span{span(" ▌ ", t.Rule), span(a.opts.Language.Text(lead)+"  ", t.Heading)}
	text := a.prompt.text
	room := a.width - width(spans) - 3
	if n := ansi.StringWidth(text); n > room {
		text = ansi.TruncateLeft(text, n-room+1, "…")
	}
	spans = append(spans, span(text, t.Strong))
	ghost, cursor := a.ghost(), " "
	if ghost != "" {
		_, n := utf8.DecodeRuneInString(ghost)
		cursor, ghost = ghost[:n], ghost[n:]
	}
	spans = append(spans, span(cursor, t.Match), span(ansi.Truncate(ghost, max(a.width-width(spans)-3, 0), "…"), t.Suggest))
	return []markdown.Line{{Spans: spans, Fill: t.Body}}
}

// ghost is the faint text after the cursor: a completion, or what to type.
// Without color a completion would look typed, so the footer shows it.
func (a *App) ghost() string {
	if a.prompt.text != "" {
		rest, _ := a.completion()
		switch {
		case rest == "" || a.opts.NoColor:
			return ""
		case a.prompt.kind == goPrompt && a.suggestion() != "":
			return rest + "  (tab)"
		}
		return rest
	}
	switch a.prompt.kind {
	case goPrompt:
		return a.opts.Language.Text("kubernetes, commands, theme light…")
	case searchPrompt:
		return a.opts.Language.Text("Try “restart a deployment”")
	default:
		return a.opts.Language.Text("Type to narrow the results")
	}
}

func (a *App) frame(body []markdown.Line) []markdown.Line {
	t, inner := a.theme, a.width-2
	name, scope, count := a.top().title()
	title := []markdown.Span{span(" "+ansi.Truncate(name, inner-2, "…"), t.Heading)}
	detail := func(text string, style lipgloss.Style) {
		if room := inner - width(title) - 4; text != "" && room >= 4 {
			title = append(title, span(" · ", t.Muted), span(ansi.Truncate(text, room, "…"), style))
		}
	}
	if count >= 0 {
		detail(number(count), t.Accent)
	}
	detail(scope, t.Muted)
	if !a.prompt.active() {
		detail(a.top().query(), t.Strong)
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
	// Keep the current screen in view when the path no longer fits.
	first, used := len(a.stack), 0
	for first > 0 {
		used += ansi.StringWidth(a.stack[first-1].crumb()) + 3
		if used > a.width && first < len(a.stack) {
			break
		}
		first--
	}
	for i := first; i < len(a.stack); i++ {
		s := a.stack[i]
		style := t.Crumb
		if i == len(a.stack)-1 {
			style = t.CrumbActive
		}
		line.Spans = append(line.Spans, span(" "+strings.ToLower(s.crumb())+" ", style), span(" ", t.Body))
	}
	free := a.width - line.Width() - 1
	if offer := a.offered(); offer != "" && a.opts.NoColor && free > 8 {
		// Without color, the suggestion is here rather than after the cursor.
		lead := span(" tab ", t.Key)
		offer = ansi.Truncate(offer, free-width([]markdown.Span{lead})-2, "…")
		pad := free - width([]markdown.Span{lead}) - ansi.StringWidth(offer) - 1
		line.Spans = append(line.Spans, span(strings.Repeat(" ", max(pad, 0)), t.Body), lead, span(" "+offer+" ", t.Suggest))
		return line
	}
	tip := a.footerTip(free)
	if room := a.width - line.Width() - ansi.StringWidth(tip) - 1; tip != "" && room > 0 {
		line.Spans = append(line.Spans, span(strings.Repeat(" ", room)+tip+" ", t.Muted))
	}
	return line
}

func (a *App) footerTip(room int) string {
	tr := a.opts.Language.Text
	switch a.prompt.kind {
	case goPrompt:
		return ""
	case filterPrompt, searchPrompt:
		return tr("Results update as you type")
	}
	tip := tr(a.top().tip())
	if _, review := a.top().(*runner); review {
		return tip
	}
	if a.shell != nil {
		if a.shell.focused {
			return tr("Runs with your permissions.")
		}
		return tip
	}
	shortcuts := "R " + tr("Manual command")
	if runtime.GOOS != "windows" {
		shortcuts = "F2 " + tr("Shell") + "   " + shortcuts
	}
	if ansi.StringWidth(tip+shortcuts)+3 <= room {
		return strings.TrimSpace(tip + "   " + shortcuts)
	}
	if runtime.GOOS != "windows" && ansi.StringWidth(shortcuts) > room {
		return "F2 " + tr("Shell")
	}
	return shortcuts
}
