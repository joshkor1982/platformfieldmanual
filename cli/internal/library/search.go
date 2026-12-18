package library

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// fields are the lowercase parts of an entry a query is matched against: what
// it does, the command itself, and where it comes from.
type fields struct{ name, cmd, place string }

func newFields(name, cmd, place string) fields {
	return fields{strings.ToLower(name), strings.ToLower(cmd), strings.ToLower(place)}
}

// score rates an entry against the words of a query. Every word must appear
// somewhere; zero means no match.
func (f fields) score(words []string) int {
	total := 0
	for _, w := range words {
		best := max(rate(f.name, w, 10), rate(f.cmd, w, 6), rate(f.place, w, 5))
		if best == 0 {
			return 0
		}
		total += best
	}
	return total
}

// rate gives full weight to a word match and less to a match inside a word.
func rate(text, word string, weight int) int {
	if text == "" {
		return 0
	}
	best := 0
	for from := 0; ; {
		i := strings.Index(text[from:], word)
		if i < 0 {
			return best
		}
		start, end := from+i, from+i+len(word)
		left := start == 0 || !wordByte(text[start-1])
		right := end == len(text) || !wordByte(text[end])
		switch {
		case left && right:
			return weight * 2
		case left:
			best = max(best, weight+weight/2)
		default:
			best = max(best, weight/2)
		}
		from = start + 1
	}
}

func wordByte(b byte) bool {
	return b >= 'a' && b <= 'z' || b >= '0' && b <= '9' || b >= 0x80
}

// Words splits a query into lowercase words.
func Words(q string) []string {
	return strings.FieldsFunc(strings.ToLower(q), unicode.IsSpace)
}

func ranked[T any](items []T, score func(T) int) []T {
	type hit struct {
		item  T
		score int
	}
	var hits []hit
	for _, it := range items {
		if s := score(it); s > 0 {
			hits = append(hits, hit{it, s})
		}
	}
	slices.SortStableFunc(hits, func(a, b hit) int { return b.score - a.score })
	out := make([]T, len(hits))
	for i, h := range hits {
		out[i] = h.item
	}
	return out
}

// FilterCommands keeps the commands that match every word, best first. An empty
// query keeps them all in order.
func FilterCommands(cmds []*Command, q string) []*Command {
	words := Words(q)
	if len(words) == 0 {
		return cmds
	}
	return ranked(cmds, func(c *Command) int {
		s := c.fields.score(words)
		if s > 0 && c.Topic != "" {
			s += 4 // a curated entry beats the same command found in prose
		}
		return s
	})
}

// FilterProblems keeps the problems that match every word, best first. An empty
// query keeps them all in order.
func FilterProblems(list []*Section, q string) []*Section {
	words := Words(q)
	if len(words) == 0 {
		return list
	}
	return ranked(list, func(s *Section) int { return s.fields.score(words) })
}

// Result is one full-text hit: a command, a section or a tool.
type Result struct {
	Tool    *Manual
	Command *Command
	Section *Section
	Snippet string
	score   float64
}

// Search looks through every command and every page, best first. It forgives
// filler words, word endings, common synonyms and typing slips. fixed lists the
// words it corrected.
func (l *Library) Search(q string) (hits []Result, fixed []string) {
	hits, fixed, _ = l.Lookup(q, nil, mostResults)
	return hits, fixed
}

// Lookup ranks matches within the requested set before applying the result
// limit. A zero limit returns the full set. Only displayed hits need snippets.
func (l *Library) Lookup(q string, keep func(Result) bool, limit int) (hits []Result, fixed []string, total int) {
	hits, fixed = l.searchable().search(q, keep)
	total = len(hits)
	if limit > 0 && len(hits) > limit {
		hits = hits[:limit]
	}
	words := append(Useful(Words(q)), fixed...)
	for i := range hits {
		if c := hits[i].Command; c != nil {
			hits[i].Snippet = FirstLine(c.Cmd)
		} else if t := hits[i].Tool; t != nil {
			hits[i].Snippet = t.About
		} else {
			hits[i].Snippet = hits[i].Section.snippet(words)
		}
	}
	return hits, fixed, total
}

// Useful drops the filler words of a query.
func Useful(words []string) []string {
	return slices.DeleteFunc(slices.Clone(words), func(w string) bool { return filler[w] })
}

// SearchCommands is Search over one manual's commands, or all when m is nil.
func (l *Library) SearchCommands(q string, m *Manual) []*Command {
	hits, _ := l.searchable().search(q, func(r Result) bool {
		return r.Command != nil && (m == nil || r.Command.Manual == m)
	})
	hits = hits[:min(len(hits), mostResults)]
	out := make([]*Command, len(hits))
	for i, h := range hits {
		out[i] = h.Command
	}
	return out
}

// SearchProblems is Search over the troubleshooting entries.
func (l *Library) SearchProblems(q string) []*Section {
	hits, _ := l.searchable().search(q, func(r Result) bool { return r.Section != nil && r.Section.Problem != "" })
	hits = hits[:min(len(hits), mostResults)]
	out := make([]*Section, len(hits))
	for i, h := range hits {
		out[i] = h.Section
	}
	return out
}

// searchable builds the index the first time it is needed.
func (l *Library) searchable() *index {
	l.indexOnce.Do(func() { l.searchIndex = buildIndex(l) })
	return l.searchIndex
}

// Warm builds the search index ahead of the first search.
func (l *Library) Warm() { l.searchable() }

// snippet returns the line that holds the most query words.
func (s *Section) snippet(words []string) string {
	best, most := "", 0
	for line := range strings.Lines(s.Text) {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "```") || strings.HasPrefix(trimmed, ":::") {
			continue
		}
		if best == "" {
			best = trimmed
		}
		low, n := strings.ToLower(trimmed), 0
		for _, w := range words {
			if strings.Contains(low, w) {
				n++
			}
		}
		if n > most {
			best, most = trimmed, n
		}
	}
	return clean(best)
}

var (
	mdLink = regexp.MustCompile(`\[([^\]]*)\]\([^)]*\)`)
	mdLead = regexp.MustCompile(`^(?:[-*]|\d+\.)\s+`)
	mdMark = strings.NewReplacer("**", "", "`", "")
	mdCell = strings.NewReplacer(`\|`, "|", " | ", "  ")
)

// clean drops the Markdown marks from a line shown on its own.
func clean(s string) string {
	s = mdLink.ReplaceAllString(mdLead.ReplaceAllString(s, ""), "$1")
	if strings.HasPrefix(s, "|") {
		s = mdCell.Replace(strings.Trim(s, "| "))
	}
	return strings.TrimSpace(mdMark.Replace(s))
}

// FirstLine returns the first line of a command, marked when more follow.
func FirstLine(s string) string {
	first, _, more := strings.Cut(s, "\n")
	if more {
		return strings.TrimRight(first, " \\") + " ..."
	}
	return first
}
