package markdown

import (
	"strings"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
)

// Span is text in one style.
type Span struct {
	Text  string
	Style lipgloss.Style
}

// Line is one row of the terminal. Fill styles the space after the text.
type Line struct {
	Spans []Span
	Fill  lipgloss.Style
}

// Width is the number of cells the text takes.
func (l Line) Width() int {
	w := 0
	for _, s := range l.Spans {
		w += ansi.StringWidth(s.Text)
	}
	return w
}

// Plain is the text without styles.
func (l Line) Plain() string {
	var b strings.Builder
	for _, s := range l.Spans {
		b.WriteString(s.Text)
	}
	return b.String()
}

// Render draws the line exactly width cells wide.
func (l Line) Render(width int) string {
	var b strings.Builder
	used := 0
	for _, s := range l.Spans {
		text, w := s.Text, ansi.StringWidth(s.Text)
		if used+w > width {
			text = ansi.Truncate(text, width-used, "")
			w = ansi.StringWidth(text)
		}
		if text != "" {
			b.WriteString(s.Style.Render(text))
		}
		used += w
	}
	if used < width {
		b.WriteString(l.Fill.Render(strings.Repeat(" ", width-used)))
	}
	return b.String()
}

// Highlight restyles every occurrence of the words, ignoring case.
func (l Line) Highlight(words []string, style lipgloss.Style) Line {
	return l.highlight(words, style, false)
}

// HighlightStarts restyles the words only where they begin a word, so "old"
// does not light up inside "golden".
func (l Line) HighlightStarts(words []string, style lipgloss.Style) Line {
	return l.highlight(words, style, true)
}

// find is the first place a word occurs in text from at on, or -1.
func find(text, word string, at int, starts bool) int {
	for from := at; word != ""; {
		i := strings.Index(text[from:], word)
		if i < 0 {
			break
		}
		i += from
		if !starts || i == 0 || !letter(text[i-1]) {
			return i
		}
		from = i + 1
	}
	return -1
}

func letter(b byte) bool { return b >= 'a' && b <= 'z' || b >= '0' && b <= '9' }

func (l Line) highlight(words []string, style lipgloss.Style, starts bool) Line {
	out := Line{Fill: l.Fill}
	for _, s := range l.Spans {
		low := strings.ToLower(s.Text)
		if len(low) != len(s.Text) { // lowering changed byte offsets
			out.Spans = append(out.Spans, s)
			continue
		}
		for at := 0; at < len(low); {
			next, size := -1, 0
			for _, w := range words {
				if i := find(low, w, at, starts); i >= 0 && (next < 0 || i-at < next || i-at == next && len(w) > size) {
					next, size = i-at, len(w)
				}
			}
			if next < 0 {
				out.Spans = append(out.Spans, Span{s.Text[at:], s.Style})
				break
			}
			if next > 0 {
				out.Spans = append(out.Spans, Span{s.Text[at : at+next], s.Style})
			}
			out.Spans = append(out.Spans, Span{s.Text[at+next : at+next+size], style})
			at += next + size
		}
	}
	return out
}

// word is a run of spans with no break inside. gap styles the space before it.
type word struct {
	spans []Span
	width int
	space bool
	gap   lipgloss.Style
}

func words(spans []Span) []word {
	var out []word
	var cur word
	flush := func() {
		if len(cur.spans) > 0 {
			out = append(out, cur)
		}
		cur = word{}
	}
	for _, s := range spans {
		for i, part := range strings.Split(s.Text, " ") {
			if i > 0 {
				flush()
				cur.space, cur.gap = true, s.Style
			}
			if part != "" {
				cur.spans = append(cur.spans, Span{part, s.Style})
				cur.width += ansi.StringWidth(part)
			}
		}
	}
	flush()
	return out
}

// Wrap breaks spans into lines no wider than width, at spaces where it can.
func Wrap(spans []Span, width int, fill lipgloss.Style) []Line {
	width = max(width, 1)
	var lines []Line
	cur, used := Line{Fill: fill}, 0
	flush := func() {
		lines = append(lines, cur)
		cur, used = Line{Fill: fill}, 0
	}
	for _, w := range words(spans) {
		gap := 0
		if w.space && used > 0 {
			gap = 1
		}
		if used > 0 && used+gap+w.width > width {
			flush()
			gap = 0
		}
		if gap == 1 {
			cur.Spans = append(cur.Spans, Span{" ", w.gap})
			used++
		}
		for _, s := range w.spans {
			text := s.Text
			for used+ansi.StringWidth(text) > width { // longer than a whole line
				head := ansi.Truncate(text, width-used, "")
				if head == "" && used == 0 {
					break // one wide character in a one-cell column
				}
				cur.Spans = append(cur.Spans, Span{head, s.Style})
				text = text[len(head):]
				flush()
			}
			cur.Spans = append(cur.Spans, Span{text, s.Style})
			used += ansi.StringWidth(text)
		}
	}
	if used > 0 || len(lines) == 0 {
		flush()
	}
	return lines
}
