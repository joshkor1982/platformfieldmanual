package library

import (
	"math"
	"slices"
	"strings"
)

// index ranks entries the BM25 way: a word counts for more when it is rare in
// the library, when it sits in a short field, and when that field is a name.
type index struct {
	entries []Result
	words   map[string][]posting
	sorted  []string // every word, for completing a half-typed one
}

type posting struct {
	entry  int32
	weight float32
}

// Field weights. A task or section name says what an entry is about; body text
// only mentions things.
const (
	nameWeight  = 3.0
	cmdWeight   = 1.6
	placeWeight = 1.3
	bodyWeight  = 0.6
	saturation  = 1.2 // how soon repeating a word stops helping
)

func buildIndex(l *Library) *index {
	ix := &index{words: map[string][]posting{}}
	entryWords := map[string]float64{}
	add := func(text string, weight, usual float64) {
		n := 0.0
		tokens(text, func(string) { n++ })
		per := weight / (0.35 + 0.65*n/usual)
		tokens(text, func(w string) { entryWords[w] += per })
	}
	finish := func(r Result) {
		id := int32(len(ix.entries)) //nolint:gosec // the library holds thousands of entries, far under the limit
		ix.entries = append(ix.entries, r)
		for w, v := range entryWords {
			ix.words[w] = append(ix.words[w], posting{id, float32(v / (saturation + v))})
		}
		clear(entryWords)
	}
	seen := map[string]bool{}
	for _, c := range l.all {
		id := c.Manual.Slug + "\x00" + c.Cmd
		if seen[id] {
			continue
		}
		seen[id] = true
		add(c.Label, nameWeight, 6)
		add(c.Cmd, cmdWeight, 9)
		add(c.Manual.Label+" "+c.Manual.Slug+" "+c.Topic, placeWeight, 4)
		add(c.Section, placeWeight/2, 5)
		finish(Result{Command: c})
	}
	for _, s := range l.sections {
		if s.Title == "Sources" || s.Title == "About This Manual" {
			continue
		}
		add(s.Title, nameWeight, 5)
		add(s.Manual.Label+" "+s.Manual.Slug, placeWeight, 4)
		add(s.Text, bodyWeight, 120)
		finish(Result{Section: s})
	}
	for _, t := range l.ToolPages { // once each, by what it is for
		add(t.Label, nameWeight, 5)
		add(t.Shelf, placeWeight, 4)
		add(t.Sections[0].Text, bodyWeight, 40)
		finish(Result{Tool: t})
	}
	for w := range ix.words {
		ix.sorted = append(ix.sorted, w)
	}
	slices.Sort(ix.sorted)
	return ix
}

// term is one word of a query and everything it may stand for.
type term struct {
	typed string
	forms map[string]float64
	fixed string // the word used instead when the typed one is a slip
}

var apostrophes = strings.NewReplacer("'", "", "’", "")

func typedWords(query string) []string {
	var typed []string
	query = apostrophes.Replace(query)
	seen := map[string]bool{}
	for _, w := range Words(joined.Replace(strings.ToLower(query))) {
		for _, part := range strings.FieldsFunc(w, func(r rune) bool { return strings.ContainsRune("-_./:=<>|\"`(),?!$", r) }) {
			if !seen[part] {
				seen[part] = true
				typed = append(typed, part)
			}
		}
	}
	return typed
}

func (ix *index) terms(query string) []term {
	typed := typedWords(query)
	useful := slices.DeleteFunc(slices.Clone(typed), func(w string) bool { return filler[w] || portLike(w) })
	if len(useful) == 0 {
		useful = typed
	}
	out := make([]term, 0, len(useful))
	for i, w := range useful {
		out = append(out, ix.term(w, i == len(useful)-1))
	}
	return out
}

// term finds the words in the library that one typed word may stand for.
func (ix *index) term(w string, last bool) term {
	t := term{typed: w, forms: map[string]float64{}}
	s := stem(w)
	if len(ix.words[s]) > 0 {
		t.forms[s] = 1
	}
	for _, other := range alike[s] {
		if len(ix.words[other]) > 0 {
			t.forms[other] = 0.55
		}
	}
	// The last word may still be half typed. Elsewhere, complete a word
	// only when the library does not know it as it stands.
	if len(w) >= 3 && (last || len(t.forms) == 0) {
		ix.complete(w, t.forms)
	}
	if len(t.forms) == 0 && len(w) >= 4 {
		if t.fixed = ix.slip(w, s); t.fixed != "" {
			t.forms[t.fixed] = 0.9
		}
	}
	return t
}

// complete adds every known word that starts with w.
func (ix *index) complete(w string, forms map[string]float64) {
	from, _ := slices.BinarySearch(ix.sorted, w)
	for _, full := range ix.sorted[from:] {
		if !strings.HasPrefix(full, w) {
			break
		}
		if forms[full] == 0 {
			forms[full] = 0.4
		}
	}
}

// slip is the most used known word one typing slip away from w or its stem.
func (ix *index) slip(w, stemmed string) string {
	best, fixed := 0, ""
	for _, known := range ix.sorted {
		if n := len(ix.words[known]); n > best && (near(stemmed, known) || near(w, known)) {
			best, fixed = n, known
		}
	}
	return fixed
}

const mostResults = 200

// core manuals cover the tools people mean when they do not name one. "list
// pods" is a Kubernetes question first, though other manuals list pods too.
var (
	coreFirst = strings.Fields("kubernetes docker helm git linux_systemd networking ssh terraform shell_coreutils")
	core      = set(strings.Join(coreFirst, " "))
)

// failure words show that something went wrong, though most of them carry no
// meaning of their own.
var failure = set(`not wont cant cannot doesnt isnt never stuck keeps broken fail fails failed failing
	failure error errors refused denied hangs crash crashes crashing missing wrong unable`)

func describesFailure(query string) bool {
	return slices.ContainsFunc(Words(strings.ReplaceAll(query, "'", "")), func(w string) bool { return failure[w] })
}

var written = strings.NewReplacer("won't", "will not", "wont", "will not", "can't", "cannot", "cant", "cannot",
	"doesn't", "does not", "doesnt", "does not", "isn't", "is not", "isnt", "is not")

// phrase is a text's words in order and in full, so that "image won't pull" and
// "Image Will Not Pull" are the same.
func phrase(s string) string {
	var b strings.Builder
	tokens(joined.Replace(written.Replace(strings.ToLower(s))), func(w string) { b.WriteString(" " + w) })
	return b.String() + " "
}

// portLike words are four or five digits. They are the asker's own value, so
// an entry does not need to have the same one.
func portLike(w string) bool {
	return (len(w) == 4 || len(w) == 5) && strings.Trim(w, "0123456789") == ""
}

// search returns the best entries, and the words it corrected.
func (ix *index) search(query string, keep func(Result) bool) (hits []Result, fixed []string) {
	terms := ix.terms(query)
	if len(terms) == 0 {
		return nil, nil
	}
	for _, t := range terms {
		if t.fixed != "" {
			fixed = append(fixed, t.fixed)
		}
	}
	scores, found := ix.tally(terms)
	boost := booster{asked: phrase(query), failure: describesFailure(query), many: len(terms) > 1}
	for e, s := range scores {
		r := ix.entries[e]
		if keep != nil && !keep(r) {
			continue
		}
		share := float64(found[e]) / float64(len(terms))
		if share < 0.5 {
			continue
		}
		r.score = boost.raise(s*share, r)
		hits = append(hits, r)
	}
	slices.SortFunc(hits, func(a, b Result) int {
		switch {
		case a.score > b.score:
			return -1
		case a.score < b.score:
			return 1
		}
		return strings.Compare(a.id(), b.id()) // keep the order steady
	})
	for i, h := range hits { // far below the best answer is noise
		if h.score < hits[0].score*0.35 {
			hits = hits[:i]
			break
		}
	}
	return hits, fixed
}

// tally scores every entry that holds a term, and counts the terms it holds.
// A term counts once for an entry, by the form that fits it best.
func (ix *index) tally(terms []term) (scores map[int32]float64, found map[int32]int) {
	scores, found = map[int32]float64{}, map[int32]int{}
	total := float64(len(ix.entries))
	for _, t := range terms {
		best := map[int32]float64{}
		for form, strength := range t.forms {
			list := ix.words[form]
			idf := math.Log(1 + (total-float64(len(list))+0.5)/(float64(len(list))+0.5))
			for _, p := range list {
				best[p.entry] = max(best[p.entry], strength*idf*float64(p.weight))
			}
		}
		for e, s := range best {
			scores[e] += s
			found[e]++
		}
	}
	return scores, found
}

// booster raises the entries a reader most likely wants.
type booster struct {
	asked   string // the query as a phrase
	failure bool   // it describes something going wrong
	many    bool   // it has more than one word
}

func (b booster) raise(by float64, r Result) float64 {
	if r.Command != nil {
		by *= 1.1 // people mostly want the command
		if r.Command.Topic != "" {
			by *= 1.25 // and the everyday one
		}
	}
	if s := r.Section; s != nil && s.Problem != "" {
		if b.failure {
			by *= 1.6 // what to do about it, not how the thing is done
		}
		if b.many && strings.Contains(phrase(s.Title), b.asked) {
			by *= 1.6 // the problem in the reader's own words
		}
	}
	if core[r.manual().Slug] {
		by *= 1.25
	}
	return by
}

func (r Result) manual() *Manual {
	if r.Tool != nil {
		return r.Tool
	}
	if r.Command != nil {
		return r.Command.Manual
	}
	return r.Section.Manual
}

func (r Result) id() string {
	if r.Tool != nil {
		return r.Tool.Slug
	}
	if r.Command != nil {
		return r.Command.Manual.Slug + r.Command.Cmd
	}
	return r.Section.Manual.Slug + r.Section.Title
}
