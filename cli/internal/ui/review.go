// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"fmt"
	"strings"
	"unicode/utf8"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// review is used both to draw the screen and to decide whether Enter can
// proceed. Only decoration may disappear when the window shrinks.
func (r *runner) review(t theme.Theme) ([]markdown.Line, string) {
	tr := r.lang.Text
	text, cursor := r.filled(), -1
	if r.atLine() || r.atYes() {
		text = string(r.line)
		if r.dir == "" || !printable(r.dir) {
			return nil, tr("Cannot display the working directory. Press esc to leave.")
		}
	}
	if !printable(strings.ReplaceAll(text, "\n", "")) {
		return nil, tr("Cannot display this command safely. Press esc to leave.")
	}
	if r.atLine() {
		cursor = r.cursor
	}
	w := max(1, r.width-4)
	ghost := ""
	if _, rest := r.ghost(); r.inline {
		ghost = rest
	}
	lines := commandLines(t, text, cursor, w, ghost)
	lines = r.details(t, text, w, lines)
	if len(lines) > r.height {
		return lines, tr("Enlarge the window to review the full command, or press esc to cancel.")
	}
	return lines, ""
}

func (r *runner) view(t theme.Theme) []markdown.Line {
	lines, problem := r.review(t)
	gap := markdown.Line{Fill: t.Body}
	if problem != "" {
		note := markdown.Wrap([]markdown.Span{span(problem, t.Caution)}, max(1, r.width-4), t.Body)
		lines = append(note, lines[:min(len(lines), max(0, r.height-len(note)))]...)
	} else {
		// Keep the command close to its question, even in a tall window.
		if len(lines)+1 <= r.height {
			lines = append(lines[:len(lines)-1], gap, lines[len(lines)-1])
		}
		if r.label != "" && len(lines)+2 <= r.height {
			label := markdown.Line{Spans: []markdown.Span{span(ansi.Truncate(r.label, max(1, r.width-4), "…"), t.Heading)}, Fill: t.Body}
			lines = append([]markdown.Line{label, gap}, lines...)
		}
		if len(lines) < r.height {
			lines = append([]markdown.Line{gap}, lines...)
		}
	}
	for i := range lines {
		lines[i].Spans = append([]markdown.Span{span("  ", t.Body)}, lines[i].Spans...)
	}
	return lines
}

// Hard wrapping keeps indentation, consecutive spaces and quoted values
// intact. A new shell line gets its own marker, a soft wrap does not.
// A ghost is suggested text after a cursor at the very end. It fills only the
// room left on the cursor's row, so it never adds a row.
func commandLines(t theme.Theme, text string, cursor, width int, ghost string) []markdown.Line {
	var lines []markdown.Line
	for i, line := range strings.Split(text, "\n") {
		marker := "$ "
		if i > 0 {
			marker = "› "
		}
		// The command is in bold, so it is what the eye lands on.
		for _, part := range wrappedCode(t, t.Code.Bold(true), line, cursor, max(1, width-2), ghost) {
			part.Spans = append([]markdown.Span{span(marker, t.CodePrompt)}, part.Spans...)
			lines = append(lines, part)
			marker = "  "
		}
		cursor -= utf8.RuneCountInString(line) + 1
	}
	return lines
}

func wrappedCode(t theme.Theme, code lipgloss.Style, line string, cursor, width int, ghost string) []markdown.Line {
	var lines []markdown.Line
	atEnd := cursor == utf8.RuneCountInString(line)
	if atEnd {
		line += " "
	} else {
		ghost = ""
	}
	for _, part := range strings.Split(ansi.Hardwrap(line, width, true), "\n") {
		var spans []markdown.Span
		runes := []rune(part)
		if cursor >= 0 && cursor < len(runes) {
			before := string(runes[:cursor])
			under, after := ghostCell(t, ghost, width-ansi.StringWidth(before))
			if under == "" {
				under, after = string(runes[cursor]), span(string(runes[cursor+1:]), code)
			}
			spans = append(spans, span(before, code), span(under, t.Match), after)
		} else {
			spans = append(spans, span(part, code))
		}
		lines = append(lines, markdown.Line{Spans: spans, Fill: t.Code})
		cursor -= len(runes)

	}
	return lines
}

func (r *runner) details(t theme.Theme, text string, w int, lines []markdown.Line) []markdown.Line {
	tr := r.lang.Text
	add := func(spans ...markdown.Span) {
		lines = append(lines, markdown.Wrap(spans, w, t.Body)...)
	}
	if r.atLine() || r.atYes() {
		lines = append(lines, directoryLines(t, tr("Directory  "), r.dir, w)...)
	}
	if r.manual {
		add(span(tr("Runs with your permissions."), t.Caution))
	}
	// A command taken from the library keeps its caution even when typed.
	switch {
	case r.warn != "":
		label, warning := r.lang.Caution(r.warn)
		add(span(label, t.Caution), span(warning, t.Body))
	case !r.manual && (r.atLine() || r.atYes()) && r.needsYes():
		add(span(tr("Edited command"), t.Caution), span(tr("  Check the changes before running."), t.Body))
	}
	if lost := shellOnly(text); lost != "" {
		add(span(fmt.Sprintf(tr("%s affects only this shell. Copy it to keep the change."), lost), t.Muted))
	}
	switch {
	case r.atYes():
		add(span(tr("Type yes to run  "), t.Heading), span(r.yes, t.Strong), span("\u00a0", t.Match))
	case r.atLine():
		add(span(tr("Check the command and directory before running."), t.Strong))
	default:
		add(span(strings.Trim(r.blanks[r.at], "<>")+"  ", t.Heading), span(r.values[r.at], t.Strong), span("\u00a0", t.Match))
	}
	return lines
}

// directoryLines shows where the command runs as plainly as the command
// itself: a quiet label, then the path in strong text, wrapped under its
// own start.
func directoryLines(t theme.Theme, label, dir string, w int) []markdown.Line {
	var lines []markdown.Line
	indent := ansi.StringWidth(label)
	if indent > w/2 { // a long translated label goes on its own line
		lines = append(lines, markdown.Line{Spans: []markdown.Span{span(ansi.Truncate(label, w, "…"), t.Muted)}, Fill: t.Body})
		label, indent = "", 0
	}
	for i, part := range strings.Split(ansi.Hardwrap(dir, max(1, w-indent), true), "\n") {
		lead := span(label, t.Muted)
		if i > 0 || label == "" {
			lead = span(strings.Repeat(" ", indent), t.Body)
		}
		lines = append(lines, markdown.Line{Spans: []markdown.Span{lead, span(part, t.Strong)}, Fill: t.Body})
	}
	return lines
}

// ghostCell splits a suggestion into the character under the cursor and the
// grey rest, cut to the room left on the row. It gives "" when none fits.
func ghostCell(t theme.Theme, ghost string, room int) (string, markdown.Span) {
	first, n := utf8.DecodeRuneInString(ghost)
	under := string(first)
	if ghost == "" || ansi.StringWidth(under) > room || !printable(ghost) {
		return "", markdown.Span{}
	}
	return under, span(ansi.Truncate(ghost[n:], room-ansi.StringWidth(under), "…"), t.SuggestCode)
}
