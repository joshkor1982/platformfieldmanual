package markdown

import (
	"strings"

	"github.com/charmbracelet/x/ansi"
)

const (
	columnGap   = 2
	columnLeast = 9 // narrower than this, words break up and the table is unreadable
)

// tableRows styles each cell of a Markdown table, the heading row in bold.
func (l *layout) tableRows(src []string) [][][]Span {
	var rows [][][]Span
	for i, line := range src {
		if tableBar.MatchString(line) {
			continue
		}
		style := l.theme.Body
		if i == 0 {
			style = l.theme.Strong
		}
		var row [][]Span
		for _, c := range cells(line) {
			row = append(row, Inline(c, style, l.theme))
		}
		rows = append(rows, row)
	}
	return rows
}

// wraps reports whether any cell under the heading needs more than one line.
func (l *layout) wraps(rows [][][]Span, widths []int) bool {
	for _, row := range rows[1:] {
		for c, cell := range row {
			if len(Wrap(cell, widths[c], l.theme.Body)) > 1 {
				return true
			}
		}
	}
	return false
}

func (l *layout) table(src []string) {
	rows := l.tableRows(src)
	if len(rows) == 0 {
		return
	}
	widths, fits := columns(rows, l.width)
	if !fits {
		l.records(rows)
		return
	}
	ruled := l.wraps(rows, widths) // rows that wrap need a rule to tell them apart
	for i, row := range rows {
		l.row(row, widths)
		style := l.theme.Line
		if i == 0 {
			style = l.theme.Rule
		}
		if i == 0 || ruled && i < len(rows)-1 {
			total := columnGap * (len(widths) - 1)
			for _, w := range widths {
				total += w
			}
			l.add(Line{Spans: []Span{{strings.Repeat("─", min(total, l.width)), style}}, Fill: l.theme.Body})
		}
	}
}

// records shows a table that is too wide as one block per row, each value under
// its column's name.
func (l *layout) records(rows [][][]Span) {
	for _, row := range rows[1:] {
		l.blank()
		for c, cell := range row {
			var spans []Span
			if c < len(rows[0]) && len(rows[0][c]) > 0 {
				spans = append(append(spans, rows[0][c]...), Span{": ", l.theme.Strong})
			}
			l.add(Wrap(append(spans, cell...), l.width, l.theme.Body)...)
		}
	}
	l.blank()
}

func (l *layout) row(row [][]Span, widths []int) {
	wrapped := make([][]Line, len(widths))
	height := 1
	for c := range widths {
		if c < len(row) {
			wrapped[c] = Wrap(row[c], widths[c], l.theme.Body)
			height = max(height, len(wrapped[c]))
		}
	}
	for y := range height {
		line := Line{Fill: l.theme.Body}
		for c, w := range widths {
			used := 0
			if y < len(wrapped[c]) {
				line.Spans = append(line.Spans, wrapped[c][y].Spans...)
				used = wrapped[c][y].Width()
			}
			if c < len(widths)-1 {
				line.Spans = append(line.Spans, Span{strings.Repeat(" ", w-used+columnGap), l.theme.Body})
			}
		}
		l.add(line)
	}
}

// cells splits a row at each | that is not escaped.
func cells(line string) []string {
	line = strings.TrimSuffix(strings.TrimPrefix(strings.TrimSpace(line), "|"), "|")
	var out []string
	var cur strings.Builder
	for i := 0; i < len(line); i++ {
		switch {
		case line[i] == '\\' && i+1 < len(line) && line[i+1] == '|':
			cur.WriteByte('|')
			i++
		case line[i] == '|':
			out = append(out, strings.TrimSpace(cur.String()))
			cur.Reset()
		default:
			cur.WriteByte(line[i])
		}
	}
	return append(out, strings.TrimSpace(cur.String()))
}

// columns gives each column its natural width, then takes space back one cell
// at a time from the widest column until the table fits. It reports false when
// the columns would have to be too narrow to read.
func columns(rows [][][]Span, width int) ([]int, bool) {
	var widths []int
	for _, row := range rows {
		for c, cell := range row {
			w := 1
			for _, s := range cell {
				w += ansi.StringWidth(s.Text)
			}
			if c >= len(widths) {
				widths = append(widths, 1)
			}
			widths[c] = max(widths[c], w-1)
		}
	}
	total := columnGap * (len(widths) - 1)
	for _, w := range widths {
		total += w
	}
	for ; total > width; total-- {
		widest := 0
		for c, w := range widths {
			if w > widths[widest] {
				widest = c
			}
		}
		if widths[widest] <= columnLeast {
			return nil, false
		}
		widths[widest]--
	}
	return widths, true
}
