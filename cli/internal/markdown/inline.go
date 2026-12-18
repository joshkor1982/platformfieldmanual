package markdown

import (
	"html"
	"regexp"
	"strings"

	"charm.land/lipgloss/v2"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

var inlineLink = regexp.MustCompile(`^!?\[((?:[^\[\]]|\[[^\]]*\])*)\]\(([^)\s]*)\)`)

// Inline styles the Markdown inside one paragraph, cell or heading.
func Inline(text string, base lipgloss.Style, t theme.Theme) []Span {
	var out []Span
	var plain strings.Builder
	flush := func() {
		if plain.Len() > 0 {
			out = append(out, Span{html.UnescapeString(plain.String()), base})
			plain.Reset()
		}
	}
	for i := 0; i < len(text); {
		if spans, used := mark(text, i, base, t); used > 0 {
			flush()
			out = append(out, spans...)
			i += used
			continue
		}
		plain.WriteByte(text[i])
		i++
	}
	flush()
	return out
}

// mark reads the Markdown that starts at text[i]: an escaped character, code,
// bold, emphasis, or a link. It returns the styled text and how much of the
// source it used, or 0 when text[i] is an ordinary character.
func mark(text string, i int, base lipgloss.Style, t theme.Theme) ([]Span, int) {
	rest := text[i:]
	switch {
	case rest[0] == '\\' && len(rest) > 1 && strings.IndexByte("\\`*_{}[]()#+-.!|<>~$", rest[1]) >= 0:
		return []Span{{rest[1:2], base}}, 2
	case rest[0] == '`':
		if code, used := codeSpan(rest); used > 0 {
			return []Span{{code, t.Code.Inherit(base)}}, used
		}
	case strings.HasPrefix(rest, "**"):
		if end := strings.Index(rest[2:], "**"); end > 0 {
			return Inline(rest[2:2+end], base.Bold(true), t), end + 4
		}
	case (rest[0] == '*' || rest[0] == '_') && opens(text, i):
		if end := closes(rest); end > 0 {
			return Inline(rest[1:end], base.Italic(true), t), end + 1
		}
	case rest[0] == '[' || strings.HasPrefix(rest, "!["):
		if m := inlineLink.FindStringSubmatch(rest); m != nil {
			return Inline(m[1], t.Link.Inherit(base), t), len(m[0])
		}
	}
	return nil, 0
}

// codeSpan reads the code that starts rest, between two runs of the same
// number of backticks, and how much of rest it used: 0 when the run never
// closes.
func codeSpan(rest string) (code string, used int) {
	ticks := len(rest) - len(strings.TrimLeft(rest, "`"))
	end := strings.Index(rest[ticks:], rest[:ticks])
	if end < 0 {
		return "", 0
	}
	code = rest[ticks : ticks+end]
	if ticks > 1 {
		code = strings.TrimSpace(code)
	}
	return code, 2*ticks + end
}

// opens reports whether the emphasis mark at i starts a word.
func opens(text string, i int) bool {
	if i > 0 && strings.IndexByte(" (\"'*:/", text[i-1]) < 0 {
		return false
	}
	return i+1 < len(text) && text[i+1] != ' ' && text[i+1] != text[i]
}

// closes finds the mark that ends the emphasis starting at rest[0].
func closes(rest string) int {
	for j := 2; j < len(rest); j++ {
		if rest[j] != rest[0] || rest[j-1] == ' ' || rest[j-1] == '\\' {
			continue
		}
		if j+1 == len(rest) || strings.IndexByte(" .,;:!?)\"'*", rest[j+1]) >= 0 {
			return j
		}
	}
	return -1
}
