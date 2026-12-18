// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"fmt"
	"strings"

	tea "charm.land/bubbletea/v2"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
)

// Reuse the normal list controls, including / to filter by name or code.
// Nothing is saved until a row is chosen.
func (a *App) chooseLanguage() tea.Cmd {
	const title = "Language"
	if t, ok := a.top().(*table); ok && t.name == title {
		a.back()
		return nil
	}
	languages := locale.Languages()
	t := &table{
		name:    title,
		columns: []column{{name: "Choose a language", weight: 1}},
		advice:  "↑↓ move   enter open",
	}
	t.rows = func(q string) []row {
		var choices []row
		for _, code := range languages {
			mark := "  "
			if code == a.opts.Language {
				mark = "✓ "
			}
			cell := fmt.Sprintf("%s%-4s %s", mark, code, code.Name())
			if !strings.Contains(strings.ToLower(cell), strings.ToLower(strings.TrimSpace(q))) {
				continue
			}
			choices = append(choices, row{
				cells: []string{cell},
				open: func(a *App) tea.Cmd {
					a.back()
					return a.setLanguage(code)
				},
			})
		}
		return choices
	}
	t.init()
	for i, lang := range languages {
		if lang == a.opts.Language {
			t.cursor = i
		}
	}
	a.push(t)
	return nil
}
