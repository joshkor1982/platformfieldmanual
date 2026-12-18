package markdown

import (
	"strings"
	"testing"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// Whatever the Markdown, rendering must not crash, and no line may be wider
// than asked. Run the saved cases with go test and generate more with -fuzz.
func FuzzRender(f *testing.F) {
	for _, seed := range []string{
		"", "# Title\n\nText with `code`, **bold**, *emphasis* and [a link](/docs/x/).",
		"```console\n$ kubectl get pods \\\n  -A\nNAME READY\n```", "```console\n$ cat <<EOF\nhello\nEOF\n```",
		"| A | B |\n| --- | --- |\n| 1 | a very long cell that has to wrap somewhere |",
		"- one\n  - two\n1. three\n\n> quote\n\n:::caution\nCareful.\n:::", "`unclosed **bold [link](", "\\* \\_ &amp; <pod>",
		"```\n\t\ttabs\n```", "| only | a | header |", "####### too deep", strings.Repeat("word ", 400), "日本語 and émoji 🚀 in `コード`",
	} {
		f.Add(seed, 60)
	}
	pad := strings.Repeat(" ", 80)
	f.Add(pad+"```console\n"+pad+"$ echo 日本語\n"+pad+"```", 24)
	th := theme.New(true)
	f.Fuzz(func(t *testing.T, src string, width int) {
		if width < 20 || width > 300 || len(src) > 1<<14 {
			t.Skip()
		}
		doc := Render(src, width, th)
		for i, l := range doc.Lines {
			if w := l.Width(); w > width {
				t.Fatalf("line %d is %d wide at %d: %q", i, w, width, l.Plain())
			}
		}
		for i, c := range doc.Commands {
			if c.First < 0 || c.End > len(doc.Lines) || c.End < c.First {
				t.Fatalf("command %d covers rows %d to %d of %d", i, c.First, c.End, len(doc.Lines))
			}
		}
		for _, h := range doc.Headings {
			if h.Line < 0 || h.Line >= len(doc.Lines) {
				t.Fatalf("heading on row %d of %d", h.Line, len(doc.Lines))
			}
		}
	})
}

func FuzzInline(f *testing.F) {
	for _, seed := range []string{"", "plain", "`a` **b** *c* _d_ [e](/f/)", "``` ` ```", "**", "*", "[", "![", "\\", "a\\", "[x](", "**a*b**c*", "&lt;&amp;"} {
		f.Add(seed)
	}
	th := theme.New(false)
	f.Fuzz(func(t *testing.T, text string) {
		if len(text) > 1<<12 {
			t.Skip()
		}
		var out strings.Builder
		for _, s := range Inline(text, th.Body, th) {
			out.WriteString(s.Text)
		}
		// Marks are removed, so the result is never longer than the source
		// once its escapes such as &amp; are counted as written.
		if out.Len() > len(text) {
			t.Fatalf("%q became the longer %q", text, out.String())
		}
	})
}
