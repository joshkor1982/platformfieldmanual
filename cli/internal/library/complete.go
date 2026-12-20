// SPDX-License-Identifier: Apache-2.0

package library

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// blank is a <placeholder> a reader fills in before a command runs.
var blank = regexp.MustCompile(`<[A-Za-z][\w.-]*>`)

// Blanks lists the <blanks> of a command once each, in order. A name that
// is also closed, as in <config></config>, is a tag and not a blank.
func Blanks(cmd string) []string {
	var out []string
	for _, b := range blank.FindAllString(cmd, -1) {
		if strings.Contains(cmd, "</"+b[1:]) {
			continue
		}
		if !slices.Contains(out, b) {
			out = append(out, b)
		}
	}
	return out
}

// shortest is how much must be typed before a completion appears, so one
// letter of a plain-word search does not fill the line with a command.
const shortest = 2

// Complete finds the curated command that continues what is typed, and the
// text still missing. It looks first in prefer, the manual the reader is in
// or last used, then in the commands used this session, newest first, then
// through the whole library in order. It never offers what is already typed
// in full. It reads only memory, so it is fast enough for every key.
func (l *Library) Complete(typed string, prefer *Manual, used []*Command) (*Command, string) {
	if utf8.RuneCountInString(strings.TrimSpace(typed)) < shortest {
		return nil, ""
	}
	// The order to look in: the preferred manual, what was used this session
	// from newest to oldest, then the whole library.
	var order []*Command
	if prefer != nil {
		order = append(order, prefer.Commands...)
	}
	for i := len(used) - 1; i >= 0; i-- {
		order = append(order, used[i])
	}
	order = append(order, l.everyday...)
	for _, c := range order {
		if rest, ok := cutPrefixFold(c.Cmd, typed); ok && rest != "" && oneLine(c.Cmd) {
			return c, rest
		}
	}
	// Nothing continues the text as written. The reader may have typed a
	// value where a command has a blank, as in "kubectl logs web-1 ".
	for _, c := range order {
		if filled, rest := continueFilled(c, typed); filled != nil {
			return filled, rest
		}
	}
	return nil, ""
}

// continueFilled continues typed with a command whose first blanks the reader
// has already given values, and returns a copy of the command with those
// values in place. A value counts once a space follows it, so nothing is
// offered while a value is still being typed. Later blanks stay as written
// and are asked for in the usual way.
func continueFilled(c *Command, typed string) (*Command, string) {
	first := strings.IndexByte(c.Cmd, '<')
	if first <= 0 {
		return nil, ""
	}
	// A cheap test that rules out most of the library.
	if after, ok := cutPrefixFold(typed, c.Cmd[:first]); !ok || after == "" || !oneLine(c.Cmd) {
		return nil, ""
	}
	whole, ok := fillFrom(c.Cmd, typed)
	if !ok {
		return nil, ""
	}
	rest, ok := cutPrefixFold(whole, typed)
	if !ok || rest == "" {
		return nil, ""
	}
	filled := *c
	filled.Cmd = whole
	return &filled, rest
}

// fillFrom writes template with the values that typed gives its first blanks.
// It fails when typed gives none, or gives one blank two values.
func fillFrom(template, typed string) (string, bool) {
	names := Blanks(template)
	values := map[string]string{}
	var built strings.Builder
	at := 0
	for _, loc := range blank.FindAllStringIndex(template, -1) {
		name := template[loc[0]:loc[1]]
		if !slices.Contains(names, name) { // a tag, which stays literal
			continue
		}
		after, ok := cutPrefixFold(typed, template[at:loc[0]])
		end := strings.IndexByte(after, ' ')
		if !ok || end <= 0 {
			break
		}
		if was, seen := values[name]; seen && was != after[:end] {
			return "", false
		}
		values[name] = after[:end]
		built.WriteString(template[at:loc[0]] + after[:end])
		typed, at = after[end:], loc[1]
	}
	tail := template[at:]
	for name, value := range values {
		tail = strings.ReplaceAll(tail, name, value)
	}
	return built.String() + tail, len(values) > 0
}

// cutPrefixFold is strings.CutPrefix that ignores case. It returns the rest of
// s exactly as written.
func cutPrefixFold(s, prefix string) (string, bool) {
	for prefix != "" {
		if s == "" {
			return "", false
		}
		a, n := utf8.DecodeRuneInString(s)
		b, m := utf8.DecodeRuneInString(prefix)
		if a != b && unicode.ToLower(a) != unicode.ToLower(b) {
			return "", false
		}
		s, prefix = s[n:], prefix[m:]
	}
	return s, true
}

// oneLine is a command that fits a one-line input: no line breaks and nothing
// a terminal would treat as an instruction.
func oneLine(cmd string) bool {
	return strings.IndexFunc(cmd, func(r rune) bool { return !unicode.IsPrint(r) }) < 0
}

// Curated finds the curated command with exactly this text.
func (l *Library) Curated(text string) *Command {
	for _, c := range l.everyday {
		if c.Cmd == text {
			return c
		}
	}
	return nil
}

// curated says whether c is one of its manual's Command Bible entries rather
// than an example from the manual's text.
func (c *Command) curated() bool {
	return c != nil && c.Manual != nil && slices.Contains(c.Manual.Commands, c)
}

// Match finds the curated command a line was made from by filling in its
// blanks, and the value given to each blank. An exact match wins. A line
// typed with extra spaces is tried again with them evened out.
func (l *Library) Match(line string) (*Command, map[string]string) {
	line = strings.TrimSpace(line)
	for _, try := range []string{line, strings.Join(strings.Fields(line), " ")} {
		if c := l.Curated(try); c != nil {
			return c, map[string]string{}
		}
		for _, c := range l.everyday {
			if values, ok := Fill(c.Cmd, try); ok && len(values) > 0 {
				return c, values
			}
		}
	}
	return nil, nil
}

// Fill reads the value of each blank of template from a line that was made
// from it. A value is one word, and a blank used twice must have one value.
func Fill(template, line string) (map[string]string, bool) {
	names := Blanks(template)
	if len(names) == 0 {
		return map[string]string{}, template == line
	}
	// Most of the library differs in its first words, so test them before
	// building an expression.
	first := blank.FindStringIndex(template)
	if !strings.HasPrefix(line, template[:first[0]]) {
		return nil, false
	}
	var pattern strings.Builder
	var order []string
	pattern.WriteString("^")
	at := 0
	for _, loc := range blank.FindAllStringIndex(template, -1) {
		name := template[loc[0]:loc[1]]
		if !slices.Contains(names, name) { // a tag, which stays literal
			continue
		}
		pattern.WriteString(regexp.QuoteMeta(template[at:loc[0]]))
		pattern.WriteString(`(\S+)`)
		order = append(order, name)
		at = loc[1]
	}
	pattern.WriteString(regexp.QuoteMeta(template[at:]) + "$")
	re, err := regexp.Compile(pattern.String())
	if err != nil {
		return nil, false
	}
	found := re.FindStringSubmatch(line)
	if found == nil {
		return nil, false
	}
	values := map[string]string{}
	for i, name := range order {
		if was, ok := values[name]; ok && was != found[i+1] {
			return nil, false
		}
		values[name] = found[i+1]
	}
	return values, true
}
