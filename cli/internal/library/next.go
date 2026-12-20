// SPDX-License-Identifier: Apache-2.0

package library

import (
	"strings"
)

// rule is a NextRule with its targets found in this library.
type rule struct {
	NextRule
	success, failure *Command
}

// rules finds every target of nextRules once. A target that is not in the
// library leaves that outcome to the usual answer.
func (l *Library) rules() []rule {
	l.rulesOnce.Do(func() {
		for _, r := range nextRules {
			l.nextRules = append(l.nextRules, rule{r, l.find(r.Success, r.Manual), l.find(r.Failure, r.Manual)})
		}
	})
	return l.nextRules
}

// MissingNext lists the rule targets this library does not have.
func (l *Library) MissingNext() []string {
	var out []string
	for _, r := range l.rules() {
		if r.Success != "" && r.success == nil {
			out = append(out, r.After+" (success): "+r.Success)
		}
		if r.Failure != "" && r.failure == nil {
			out = append(out, r.After+" (failure): "+r.Failure)
		}
	}
	return out
}

// find is the curated command with this text, or the first that starts with
// it in whole words. It looks in the named manual first.
func (l *Library) find(start, slug string) *Command {
	if start == "" {
		return nil
	}
	var places [][]*Command
	if m := l.slug(slug); m != nil {
		places = append(places, m.Commands)
	}
	places = append(places, l.everyday)
	for _, cmds := range places {
		for _, c := range cmds {
			if c.Cmd == start {
				return c
			}
		}
		for _, c := range cmds {
			if startsWords(c.Cmd, start) && oneLine(c.Cmd) {
				return c
			}
		}
	}
	return nil
}

// startsWords says whether s begins with prefix and the prefix ends a word,
// so "helm upgrade" starts "helm upgrade --install" but not "helm upgrades".
// A prefix that ends in a separator such as "/" or "=" may run on.
func startsWords(s, prefix string) bool {
	if !strings.HasPrefix(s, prefix) {
		return false
	}
	if len(s) == len(prefix) || s[len(prefix)] == ' ' {
		return true
	}
	last := prefix[len(prefix)-1]
	return last == ' ' || last == '/' || last == '=' || last == ':'
}

// Next is the command worth running after a line has finished, and the values
// its blanks can take from that line. ran is the library command the line was
// made from, or nil when the reader typed it. failed means a nonzero exit
// status. It returns nil when there is nothing worth suggesting.
//
// A rule in nextRules wins. Otherwise, after a success, the answer is the
// command that follows in the same topic of the same manual, because topics
// list commands in the order someone uses the tool. After a failure with no
// rule there is no answer: the next step of a workflow is a poor guess at a
// fix.
func (l *Library) Next(ran *Command, line string, failed bool) (*Command, map[string]string) {
	// Blanks are read from the line as typed, quotes and spacing included.
	// Rules compare words, so they see the spacing evened out.
	line = strings.TrimSpace(line)
	var values map[string]string
	if ran.curated() {
		values, _ = Fill(ran.Cmd, line)
	} else {
		ran, values = l.Match(line)
	}
	next := l.ruleFor(strings.Join(strings.Fields(line), " "), failed)
	if next == nil && ran != nil && !failed {
		next = following(ran)
	}
	if next == nil || next.Cmd == line || ran != nil && next.Cmd == ran.Cmd {
		return nil, nil
	}
	if values == nil {
		values = map[string]string{}
	}
	return next, values
}

// ruleFor is the target of the longest rule that fits the line.
func (l *Library) ruleFor(line string, failed bool) *Command {
	var best *rule
	rules := l.rules()
	for i := range rules {
		r := &rules[i]
		if !startsWords(line, r.After) || r.Unless != "" && strings.Contains(line, r.Unless) {
			continue
		}
		if best == nil || len(r.After) > len(best.After) {
			best = r
		}
	}
	switch {
	case best == nil:
		return nil
	case failed:
		return best.failure
	}
	return best.success
}

// following is the next curated command in the same topic, if there is one.
func following(c *Command) *Command {
	cmds := c.Manual.Commands
	for i, x := range cmds {
		if x == c && i+1 < len(cmds) && cmds[i+1].Topic == c.Topic && oneLine(cmds[i+1].Cmd) {
			return cmds[i+1]
		}
	}
	return nil
}
