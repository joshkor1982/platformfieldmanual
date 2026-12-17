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
		rest := text[i:]
		switch {
		case rest[0] == '\\' && len(rest) > 1 && strings.IndexByte("\\`*_{}[]()#+-.!|<>~$", rest[1]) >= 0:
			flush()
			out = append(out, Span{rest[1:2], base})
			i += 2
			continue
		case rest[0] == '`':
			ticks := len(rest) - len(strings.TrimLeft(rest, "`"))
			fence := rest[:ticks]
			if end := strings.Index(rest[ticks:], fence); end >= 0 {
				flush()
				code := rest[ticks : ticks+end]
				if ticks > 1 {
					code = strings.TrimSpace(code)
				}
				out = append(out, Span{code, t.Code.Inherit(base)})
				i += 2*ticks + end
				continue
			}
		case strings.HasPrefix(rest, "**"):
			if end := strings.Index(rest[2:], "**"); end > 0 {
				flush()
				out = append(out, Inline(rest[2:2+end], base.Bold(true), t)...)
				i += end + 4
				continue
			}
		case (rest[0] == '*' || rest[0] == '_') && opens(text, i):
			if end := closes(rest); end > 0 {
				flush()
				out = append(out, Inline(rest[1:end], base.Italic(true), t)...)
				i += end + 1
				continue
			}
		case rest[0] == '[' || strings.HasPrefix(rest, "!["):
			if m := inlineLink.FindStringSubmatch(rest); m != nil {
				flush()
				out = append(out, Inline(m[1], t.Link.Inherit(base), t)...)
				i += len(m[0])
				continue
			}
		}
		plain.WriteByte(rest[0])
		i++
	}
	flush()
	return out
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
