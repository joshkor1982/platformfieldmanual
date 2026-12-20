package ui

import (
	"embed"
	"fmt"
	"strings"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
)

const helpTitle = "Help"

//go:embed help*.md
var guides embed.FS

func helpFor(lang locale.Language) string {
	if lang.Core() {
		t := lang.Text
		var b strings.Builder
		fmt.Fprintf(&b, "## %s\n\n%s\n\n", t("Help"), t("Press L to save a language. Manuals are in English."))
		for _, item := range []hint{{"s", "Search"}, {"/", "Filter"}, {"1", "Manuals"}, {"2", "Commands"}, {"3", "Shelves"}, {"4", "Problems"}, {"5", "Tools"}, {"enter", "Open"}, {"c", "Copy"}, {"r", "Run"}, {"R / :run", "Manual command"}, {"tab", "Complete"}, {"ctrl+n", "Next"}, {"F2 / ctrl+g", "Shell"}, {"exit", "Close"}, {"L", "Language"}, {"esc", "Back"}, {"q", "Quit"}} {
			fmt.Fprintf(&b, "- `%s` %s\n", item.key, t(item.does))
		}
		fmt.Fprintf(&b, "\n%s\n\n## %s\n\n", t("A command runs only after you check it"), t("Try it"))
		for _, phrase := range lang.Examples() {
			fmt.Fprintf(&b, "- `pfm --lang %s search %q`\n", lang, phrase)
		}
		return b.String()
	}
	if lang != "" && lang != locale.English {
		if data, err := guides.ReadFile("help." + string(lang) + ".md"); err == nil {
			return string(data)
		}
	}
	data, _ := guides.ReadFile("help.md")
	return string(data)
}

func newHelp() *reader { return &reader{name: helpTitle, body: helpFor(locale.English), pick: -1} }
