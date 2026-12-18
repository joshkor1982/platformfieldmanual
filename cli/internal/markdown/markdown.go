// Package markdown lays the manuals out for a terminal. It covers the Markdown
// the manuals use: headings, paragraphs, lists, tables, code and callouts.
package markdown

import (
	"regexp"
	"strings"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// Doc is a laid out manual.
type Doc struct {
	Lines    []Line
	Headings []Heading
	Commands []Command
}

// Heading is where a section starts.
type Heading struct {
	Title string
	Line  int
}

// Command is a command in the text and the rows it covers.
type Command struct {
	Text       string
	First, End int
}

var (
	bullet   = regexp.MustCompile(`^(\s*)([-*]|\d+\.)\s+(.*)$`)
	tableRow = regexp.MustCompile(`^\s*\|.*\|\s*$`)
	tableBar = regexp.MustCompile(`^\s*\|[\s:|-]+\|\s*$`)
	callout  = regexp.MustCompile(`^:::(\w+)(?:\[(.*)\])?\s*$`)
	heredoc  = regexp.MustCompile(`<<-?\s*['"]?(\w+)['"]?`)
)

type layout struct {
	doc   Doc
	theme theme.Theme
	width int
}

// Render lays out Markdown in a column of the given width.
func Render(md string, width int, t theme.Theme) Doc {
	l := &layout{theme: t, width: max(width, 20)}
	// Bytes that are not text have no width a terminal agrees on, so each
	// becomes the replacement character before anything is measured.
	md = strings.ToValidUTF8(md, "\uFFFD")
	l.blocks(strings.Split(strings.TrimRight(md, "\n"), "\n"))
	for len(l.doc.Lines) > 0 && len(l.doc.Lines[len(l.doc.Lines)-1].Spans) == 0 {
		l.doc.Lines = l.doc.Lines[:len(l.doc.Lines)-1]
	}
	return l.doc
}

func (l *layout) add(lines ...Line) { l.doc.Lines = append(l.doc.Lines, lines...) }

// blank adds one empty row, never two in a row.
func (l *layout) blank() {
	if n := len(l.doc.Lines); n > 0 && len(l.doc.Lines[n-1].Spans) > 0 {
		l.add(Line{Fill: l.theme.Body})
	}
}

func (l *layout) blocks(src []string) {
	for i := 0; i < len(src); {
		line := src[i]
		trimmed := strings.TrimSpace(line)
		switch level, title, isHeading := library.Heading(line); {
		case trimmed == "":
			l.blank()
			i++
		case strings.HasPrefix(trimmed, "```"):
			end := until(src, i+1, func(s string) bool { return strings.HasPrefix(strings.TrimSpace(s), "```") })
			l.code(strings.TrimPrefix(trimmed, "```"), src[i+1:end], indent(line))
			i = end + 1
		case isHeading:
			l.heading(level, title)
			i++
		case callout.MatchString(trimmed):
			end := until(src, i+1, func(s string) bool { return strings.TrimSpace(s) == ":::" })
			l.callout(callout.FindStringSubmatch(trimmed), src[i+1:end])
			i = end + 1
		case tableRow.MatchString(line):
			end := until(src, i, func(s string) bool { return !tableRow.MatchString(s) })
			l.table(src[i:end])
			i = end
		case trimmed == "---":
			l.add(Line{Spans: []Span{{strings.Repeat("─", l.width), l.theme.Line}}, Fill: l.theme.Body})
			i++
		default:
			end := until(src, i+1, starts)
			l.paragraph(src[i:end])
			i = end
		}
	}
}

func until(src []string, from int, stop func(string) bool) int {
	for from < len(src) && !stop(src[from]) {
		from++
	}
	return min(from, len(src))
}

// starts reports whether a line ends the paragraph or list item above it.
func starts(s string) bool {
	trimmed := strings.TrimSpace(s)
	_, _, isHeading := library.Heading(s)
	return trimmed == "" || isHeading || strings.HasPrefix(trimmed, "```") || strings.HasPrefix(trimmed, ":::") ||
		bullet.MatchString(s) || tableRow.MatchString(s)
}

func indent(s string) int { return len(s) - len(strings.TrimLeft(s, " ")) }

// inset is how far to draw text that the source indents by n. Text nested
// deeper than half the page would have no room left, so it stops there.
func (l *layout) inset(n int) int { return min(n, l.width/2) }

func (l *layout) heading(level int, title string) {
	plain := strings.ReplaceAll(title, "`", "")
	if strings.TrimSpace(plain) == "" {
		return // "### " alone draws nothing, so there is no row to point a heading at
	}
	l.blank()
	l.doc.Headings = append(l.doc.Headings, Heading{Title: plain, Line: len(l.doc.Lines)})
	style := l.theme.Title
	mark := Span{"", l.theme.Rule}
	if level <= 2 {
		style, mark = l.theme.Heading, Span{"▌ ", l.theme.Rule}
	}
	lines := Wrap([]Span{{plain, style}}, l.width-ansi.StringWidth(mark.Text), l.theme.Body)
	for i := range lines {
		if mark.Text != "" {
			lines[i].Spans = append([]Span{mark}, lines[i].Spans...)
		}
	}
	l.add(lines...)
}

// paragraph lays out text or one list item, whose later lines hang under it.
func (l *layout) paragraph(src []string) {
	prefix, hang := []Span(nil), 0
	text := strings.TrimSpace(src[0])
	if m := bullet.FindStringSubmatch(src[0]); m != nil {
		mark := m[2] + " "
		if m[2] == "-" || m[2] == "*" {
			mark = "• "
		}
		body := m[3]
		switch {
		case strings.HasPrefix(body, "[ ] "):
			mark, body = "☐ ", body[4:]
		case strings.HasPrefix(strings.ToLower(body), "[x] "):
			mark, body = "☑ ", body[4:]
		}
		pad := strings.Repeat(" ", l.inset(len(m[1])))
		prefix = []Span{{pad, l.theme.Body}, {mark, l.theme.Accent}}
		hang, text = len(pad)+ansi.StringWidth(mark), body
	} else if n := l.inset(indent(src[0])); n > 0 {
		hang, prefix = n, []Span{{strings.Repeat(" ", n), l.theme.Body}}
	}
	if hang > l.width/2 { // a mark wider than half the page is not a list; draw it as text
		prefix, hang, text = nil, 0, strings.TrimSpace(src[0])
	}
	for _, s := range src[1:] {
		text += " " + strings.TrimSpace(s)
	}
	lines := Wrap(Inline(text, l.theme.Body, l.theme), l.width-hang, l.theme.Body)
	for i := range lines {
		lead := prefix
		if i > 0 && hang > 0 {
			lead = []Span{{strings.Repeat(" ", hang), l.theme.Body}}
		}
		lines[i].Spans = append(append([]Span{}, lead...), lines[i].Spans...)
	}
	l.add(lines...)
}

func (l *layout) code(lang string, src []string, margin int) {
	lang = strings.TrimSpace(lang)
	t := l.theme
	pad := Span{"  ", t.CodeBlock}
	shown := min(margin, max(l.width-16, 0)) // leave the code at least 12 cells and its padding
	width := l.width - 4 - shown
	cmd, until := -1, ""
	for _, raw := range src {
		if len(raw) >= margin && strings.TrimSpace(raw[:margin]) == "" {
			raw = raw[margin:]
		}
		raw = strings.ReplaceAll(raw, "\t", "    ")
		spans := []Span{{raw, t.CodeBlock}}
		if lang == "console" {
			spans, cmd = l.console(raw, cmd)
		}
		for i, line := range wrapCode(spans, width, t.CodeBlock) {
			lead := []Span{{strings.Repeat(" ", shown), t.Body}, pad}
			if i > 0 {
				lead = append(lead, Span{"    ", t.CodeBlock})
			}
			line.Spans = append(lead, line.Spans...)
			l.add(line)
		}
		if cmd >= 0 {
			l.doc.Commands[cmd].End = len(l.doc.Lines)
			if m := heredoc.FindStringSubmatch(raw); m != nil && until == "" {
				until = m[1]
			} else if until != "" && strings.TrimSpace(raw) == until {
				until, cmd = "", -1
			}
			if until == "" && !strings.HasSuffix(raw, `\`) {
				cmd = -1
			}
		}
	}
}

// console styles one line of a console block. A line that starts with the
// prompt begins a command, the lines after it belong to that command while it
// lasts, and the rest is what the command printed. cmd is the command being
// read, or -1.
func (l *layout) console(raw string, cmd int) ([]Span, int) {
	t := l.theme
	switch {
	case cmd < 0 && strings.HasPrefix(raw, "$ "):
		l.doc.Commands = append(l.doc.Commands, Command{Text: raw[2:], First: len(l.doc.Lines)})
		return []Span{{"$ ", t.CodePrompt}, {raw[2:], t.Code}}, len(l.doc.Commands) - 1
	case cmd >= 0:
		l.doc.Commands[cmd].Text += "\n" + raw
		return []Span{{raw, t.Code}}, cmd
	}
	return []Span{{raw, t.CodeMuted}}, cmd
}

// wrapCode keeps indentation and spacing, unlike Wrap, and breaks at a space
// when one is near the edge. Later lines are shorter, to leave room to indent.
func wrapCode(spans []Span, width int, fill lipgloss.Style) []Line {
	width = max(width, 12)
	var lines []Line
	cur, used, limit := Line{Fill: fill}, 0, width
	for _, s := range spans {
		text := s.Text
		for used+ansi.StringWidth(text) > limit {
			head := ansi.Truncate(text, limit-used, "")
			if i := strings.LastIndexByte(head, ' '); i > len(head)/2 {
				head = head[:i+1]
			}
			if head == "" {
				break
			}
			cur.Spans = append(cur.Spans, Span{head, s.Style})
			lines = append(lines, cur)
			cur, used, limit = Line{Fill: fill}, 0, width-4
			text = text[len(head):]
		}
		cur.Spans = append(cur.Spans, Span{text, s.Style})
		used += ansi.StringWidth(text)
	}
	return append(lines, cur)
}

var calloutNames = map[string]string{
	"caution": "Caution", "danger": "Danger", "note": "Note", "tip": "Tip", "figure": "Figure, in words",
}

func (l *layout) callout(m []string, src []string) {
	l.blank()
	t := l.theme
	title, style := calloutNames[m[1]], t.Callout
	if m[1] == "caution" || m[1] == "danger" {
		style = t.Caution
	}
	if m[2] != "" {
		title += ": " + m[2]
	}
	bar := Span{"│ ", t.Rule}
	for _, line := range Wrap([]Span{{title, style}}, l.width-2, t.Body) {
		line.Spans = append([]Span{bar}, line.Spans...)
		l.add(line)
	}
	inner := Render(strings.Join(src, "\n"), l.width-2, t)
	base := len(l.doc.Lines)
	for _, line := range inner.Lines {
		line.Spans = append([]Span{bar}, line.Spans...)
		l.add(line)
	}
	for _, c := range inner.Commands {
		c.First, c.End = c.First+base, c.End+base
		l.doc.Commands = append(l.doc.Commands, c)
	}
	l.add(Line{Fill: t.Body})
}
