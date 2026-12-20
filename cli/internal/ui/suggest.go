// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
)

// Grey suggestions come from the library alone: no network and no model.
// While the reader types a command, the rest of the closest curated command
// shows in grey and tab takes it. After a command runs, one grey line names
// the command to run next and nextKey opens it for review. Taking either only
// fills in text. Running still needs the review and, where it applies, a
// typed yes.

// nextKey opens the suggested next command for review. Tab already picks the
// next command in a manual and moves down on the start screen.
const nextKey = "ctrl+n"

// nextFrom is the smallest window that has a row to spare for the next line.
const nextFrom = 14

// keepUsed is how many used commands rank completions.
const keepUsed = 50

// nextHint is the command suggested after one ran. It belongs to the screen
// the reader returned to and shows only there.
type nextHint struct {
	on     screen
	cmd    *library.Command
	values map[string]string // blanks it can take from the command that ran
}

// remember notes a command the reader copied or ran. Completions prefer it,
// and its manual when the reader is in none.
func (a *App) remember(c *library.Command) {
	if c == nil {
		return
	}
	a.used = slices.DeleteFunc(a.used, func(x *library.Command) bool { return x == c })
	a.used = append(a.used, c)
	if len(a.used) > keepUsed {
		a.used = slices.Delete(a.used, 0, len(a.used)-keepUsed)
	}
	if len(c.Manual.Commands) > 0 {
		a.lastManual = c.Manual
	}
}

// here is the manual the reader is in, or the one they used last. A tool page
// stands for the manual of the same tool.
func (a *App) here() *library.Manual {
	for i := len(a.stack) - 1; i >= 0; i-- {
		var m *library.Manual
		switch s := a.stack[i].(type) {
		case *reader:
			m = s.manual
		case *table:
			m = s.of
		}
		if m != nil && len(m.Commands) == 0 {
			m = a.lib.Manual(m.Slug)
		}
		if m != nil && len(m.Commands) > 0 {
			return m
		}
	}
	return a.lastManual
}

// complete is the curated command that continues typed, and the text it adds.
func (a *App) complete(typed string) (*library.Command, string) {
	if !a.suggest {
		return nil, ""
	}
	return a.lib.Complete(typed, a.here(), a.used)
}

// offered is the whole text tab would give the input being typed in, or "".
func (a *App) offered() string {
	if a.prompt.active() {
		_, whole := a.completion()
		return whole
	}
	if r, ok := a.top().(*runner); ok {
		if c, _ := r.ghost(); c != nil {
			return c.Cmd
		}
	}
	return ""
}

// nextWord is the start of rest up to the end of its first word.
func nextWord(rest string) string {
	start := len(rest) - len(strings.TrimLeft(rest, " "))
	if end := strings.IndexByte(rest[start:], ' '); end >= 0 {
		return rest[:start+end]
	}
	return rest
}

// suggestNext finds what to run after the reviewed command r has finished.
func (a *App) suggestNext(r *runner, failed bool) {
	a.next = nil
	if r == nil || !a.suggest {
		return
	}
	a.remember(r.source)
	next, values := a.lib.Next(r.source, string(r.line), failed)
	if next == nil {
		return
	}
	// Values typed into the blanks count too, if the line no longer shows them.
	for i, b := range r.blanks {
		if _, ok := values[b]; !ok && simpleValue(r.values[i]) {
			values[b] = r.values[i]
		}
	}
	a.next = &nextHint{on: a.top(), cmd: next, values: values}
	a.relayout()
}

// nextVisible says whether the next line is on screen, so its key works.
func (a *App) nextVisible() bool {
	return a.next != nil && a.suggest && a.next.on == a.top() && !a.prompt.active() && a.height >= nextFrom
}

// takeNext opens the suggested command for review, with the blanks it shares
// with the command that ran already filled in. Each still needs enter.
func (a *App) takeNext() tea.Cmd {
	c := a.next.cmd
	r := newRunner(c.Cmd, c.Label, c.Warn)
	r.source = c
	for i, b := range r.blanks {
		if v := a.next.values[b]; simpleValue(v) {
			r.values[i] = v
		}
	}
	a.push(r)
	return nil
}

// filledWith shows a command with the values it will start with.
func filledWith(cmd string, values map[string]string) string {
	for _, b := range placeholders(cmd) {
		if v := values[b]; simpleValue(v) {
			cmd = strings.ReplaceAll(cmd, b, v)
		}
	}
	return cmd
}

// nextLine is the one grey line under the frame: what to run next and the key
// that opens it for review. The key stays whole and the command is cut short.
func (a *App) nextLine() markdown.Line {
	t, tr := a.theme, a.opts.Language.Text
	keyStyle := t.Key
	if a.shell != nil && a.shell.focused {
		keyStyle = t.Muted // the key reaches the shell instead
	}
	chip := []markdown.Span{span(" ", t.Body), span(" "+nextKey+" ", keyStyle), span(" "+tr("Review")+" ", t.Muted)}
	line := markdown.Line{Fill: t.Body, Spans: []markdown.Span{span(" "+tr("Next")+"  ", t.Muted)}}
	if room := a.width - line.Width() - width(chip) - 1; room >= 8 {
		text := filledWith(a.next.cmd.Cmd, a.next.values)
		line.Spans = append(line.Spans, span(ansi.Truncate(text, room, "…"), t.Suggest))
	}
	if pad := a.width - line.Width() - width(chip); pad >= 0 {
		line.Spans = append(line.Spans, span(strings.Repeat(" ", pad), t.Body))
		line.Spans = append(line.Spans, chip...)
	}
	return line
}

// setSuggest turns grey suggestions on or off and saves the choice.
func (a *App) setSuggest(on bool) tea.Cmd {
	a.suggest = on
	if !on {
		a.next = nil
	}
	a.relayout()
	if a.opts.SaveSuggestions != nil {
		if err := a.opts.SaveSuggestions(on); err != nil {
			return a.warn("Suggestions changed for this session. Could not save it: %v", err)
		}
	}
	if on {
		return a.say("Suggestions on.")
	}
	return a.say("Suggestions off.")
}

// suggestCommand carries out :suggest, :suggest on and :suggest off.
func (a *App) suggestCommand(arg string) tea.Cmd {
	switch strings.ToLower(arg) {
	case "":
		return a.setSuggest(!a.suggest)
	case "on":
		return a.setSuggest(true)
	case "off":
		return a.setSuggest(false)
	}
	return a.warn("Use :suggest on or :suggest off.")
}

// pointAt selects the row of a command taken into the search, when the
// results show it, so enter, c and r act on it.
func (a *App) pointAt(cmd string) {
	t, ok := a.top().(*table)
	if !ok {
		return
	}
	for i, r := range t.shown {
		if r.command != nil && strings.EqualFold(r.command.Cmd, cmd) {
			t.cursor = i
			t.scroll()
			return
		}
	}
}
