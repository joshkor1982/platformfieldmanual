package markdown

import (
	"strings"
	"testing"

	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// Every manual must fit at every width a terminal may have, and the commands
// you can pick while reading must be the ones the lists show.
func TestEveryManualFits(t *testing.T) {
	lib, err := library.Load()
	if err != nil {
		t.Fatal(err)
	}
	th := theme.New(true)
	for _, m := range lib.Manuals {
		for _, width := range []int{36, 60, 96} {
			doc := Render(m.Body, width, th)
			for i, l := range doc.Lines {
				if w := l.Width(); w > width {
					t.Errorf("%s at %d: line %d is %d wide: %q", m.Slug, width, i, w, l.Plain())
				}
			}
			if len(doc.Headings) != len(m.Sections) {
				t.Errorf("%s: %d headings on screen, %d sections in the library", m.Slug, len(doc.Headings), len(m.Sections))
			}
			if len(doc.Commands) != len(m.More) {
				t.Errorf("%s: %d commands on screen, %d in the library", m.Slug, len(doc.Commands), len(m.More))
				continue
			}
			for i, c := range doc.Commands {
				if strings.Join(strings.Fields(c.Text), " ") != strings.Join(strings.Fields(m.More[i].Cmd), " ") {
					t.Errorf("%s: command %d differs:\n%q\n%q", m.Slug, i, c.Text, m.More[i].Cmd)
				}
				if c.End <= c.First || c.End > len(doc.Lines) {
					t.Errorf("%s: command %d covers rows %d to %d of %d", m.Slug, i, c.First, c.End, len(doc.Lines))
				}
			}
		}
	}
}

func plain(md string, width int) string {
	var out []string
	for _, l := range Render(md, width, theme.New(false)).Lines {
		out = append(out, strings.TrimRight(l.Plain(), " "))
	}
	return strings.Join(out, "\n")
}

func TestLayout(t *testing.T) {
	for name, c := range map[string]struct{ in, want string }{
		"inline marks":      {"Run `a b` and **see *it* [now](/x/)**.", "Run a b and see it now."},
		"names keep _":      {"Set MY_VAR_NAME and 2 * 3 * 4.", "Set MY_VAR_NAME and 2 * 3 * 4."},
		"escapes":           {`a \* b &amp; <pod>`, "a * b & <pod>"},
		"code keeps escape": {"`a \\* &amp;`", `a \* &amp;`},
		"list hangs":        {"- one two three four five six\n  seven", "• one two three four five six\n  seven"},
		"table":             {"| A | B |\n| --- | --- |\n| `x \\| y` | z |", "A      B\n────────\nx | y  z"},
		"hash in code":      {"```text\n# not a heading\n```", "  # not a heading"},
	} {
		if got := plain(c.in, 32); got != c.want {
			t.Errorf("%s:\n got %q\nwant %q", name, got, c.want)
		}
	}
}

func TestCommandsKeepTheirLines(t *testing.T) {
	doc := Render("```console\n$ cat <<EOF \\\n  | tee x\nhello\nEOF\n$ second\noutput\n```", 80, theme.New(true))
	if len(doc.Commands) != 2 || doc.Commands[0].Text != "cat <<EOF \\\n  | tee x\nhello\nEOF" || doc.Commands[1].Text != "second" {
		t.Errorf("got %+v", doc.Commands)
	}
}

func TestRenderIsExactlyAsWideAsAsked(t *testing.T) {
	th := theme.New(true)
	line := Line{Spans: []Span{{"日本語 text", th.Body}}, Fill: th.Body}
	for w := 1; w < 20; w++ {
		if got := ansi.StringWidth(line.Render(w)); got != w {
			t.Errorf("width %d came out %d", w, got)
		}
	}
}

func TestHighlight(t *testing.T) {
	th := theme.New(true)
	l := Line{Spans: []Span{{"Delete the Pod", th.Body}}}.Highlight([]string{"pod", "del"}, th.Match)
	if l.Plain() != "Delete the Pod" || len(l.Spans) != 3 {
		t.Errorf("got %d spans, %q", len(l.Spans), l.Plain())
	}
}
