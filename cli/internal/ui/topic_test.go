// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"
)

// "rollouts" occurs only in the topic of this command. A match in the task,
// shell text, manual or section would make the filter test inconclusive.
func TestCommandTopicFilter(t *testing.T) {
	const topic = "Deployments and Rollouts"
	for _, keys := range [][]string{
		{"2", "/", "kubernetes rollouts", "enter"},
		{":", "kubernetes rollouts", "enter"},
	} {
		a := launch(t, Options{})
		press(a, keys...)
		list := a.top().(*table)
		entry := list.selected()
		if entry == nil || entry.command.Topic != topic || list.scope == closest {
			t.Fatalf("%v: expected a direct topic match", keys)
		}
		c := entry.command
		other := strings.Join([]string{c.Cmd, c.Label, c.Section, c.Manual.Label, c.Manual.Slug}, " ")
		if strings.Contains(strings.ToLower(other), "rollouts") {
			t.Fatalf("test needs a topic-only match, got %q", other)
		}
		wide := list.view(a.theme)
		if !strings.Contains(wide[0].Plain(), "TOPIC") || !strings.Contains(wide[1].Plain(), topic) {
			t.Errorf("missing topic column or value: %q, %q", wide[0].Plain(), wide[1].Plain())
		}
		a.Update(tea.WindowSizeMsg{Width: 80, Height: 24})
		if strings.Contains(list.view(a.theme)[0].Plain(), "TOPIC") || !strings.Contains(ansi.Strip(a.render()), topic) {
			t.Errorf("%v: compact preview lost the topic", keys)
		}
		press(a, "enter")
		page := a.top().(*reader)
		if page.manual != c.Manual || !page.pickedOnScreen() || page.doc.Commands[page.pick].Text != c.From {
			t.Errorf("%v: opening a topic match lost the source command", keys)
		}
	}
}

func TestCommandTopicOnSmallScreen(t *testing.T) {
	a := launch(t, Options{})
	a.Update(tea.WindowSizeMsg{Width: 50, Height: 11})
	press(a, "2")
	list := a.top().(*table)
	topic := list.selected().command.Topic
	line := strings.Split(ansi.Strip(a.render()), "\n")[a.headerHeight()]
	if topic == "" || list.previewHeight() != 0 || !strings.Contains(line, strings.Fields(topic)[0]) {
		t.Errorf("no topic with a hidden preview and column: %q", topic)
	}
}

func TestNarrowTitleKeepsManualName(t *testing.T) {
	a := launch(t, Options{})
	m := a.lib.Manual("platform_engineering")
	a.push(newReader(m, "Drift: Detect, Then Decide Who Acts"))
	a.top().setQuery(strings.Repeat("long filter ", 5))
	for _, keys := range [][]string{nil, {"x"}} {
		press(a, keys...)
		for _, w := range []int{40, 50} {
			a.Update(tea.WindowSizeMsg{Width: w, Height: 24})
			line := strings.Split(ansi.Strip(a.render()), "\n")[a.headerHeight()]
			name, _, _ := a.top().title()
			if !strings.Contains(name, "Platform Engineering") || !strings.Contains(line, name) || ansi.StringWidth(line) != w {
				t.Errorf("width %d clipped %q in %q", w, name, line)
			}
		}
	}
}
