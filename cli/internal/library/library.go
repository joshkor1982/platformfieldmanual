// Package library holds the Platform Field Manual: every manual, every command,
// and the search over them. The content is packed into the binary at build time,
// so nothing here touches the network.
package library

import (
	"bytes"
	"compress/gzip"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"regexp"
	"slices"
	"strings"
	"sync"
	"unicode"
)

//go:embed all:data
var data embed.FS

const dataFile = "data/library.json.gz"

// ErrNoData means the binary was built without running the data generator.
var ErrNoData = errors.New("this build has no library inside: run `make build` in the cli directory")

// Licenses returns the terms of this program, the manuals and every library
// built into it.
func Licenses() (string, error) {
	text, err := data.ReadFile("data/licenses.txt")
	if err != nil {
		return "", ErrNoData
	}
	return string(text), nil
}

// Library is the whole collection, in the site's shelf order.
type Library struct {
	Edition string    `json:"edition"`
	Commit  string    `json:"commit"`
	Shelves []Shelf   `json:"shelves"`
	Manuals []*Manual `json:"manuals"`

	ToolPages []*Manual `json:"tools"`

	everyday []*Command
	all      []*Command
	sections []*Section
	problems []*Section

	indexOnce   sync.Once
	searchIndex *index

	rulesOnce sync.Once
	nextRules []rule
}

// Shelf is one category of manuals.
type Shelf struct {
	Key   string `json:"key"`
	Title string `json:"title"`
	Blurb string `json:"blurb"`
}

// Manual is one field manual. Commands are the curated Command Bible entries;
// More is every command that appears in the manual's text.
type Manual struct {
	Slug     string     `json:"slug"`
	Shelf    string     `json:"shelf"`
	Title    string     `json:"title"`
	Label    string     `json:"label"`
	About    string     `json:"about"`
	Body     string     `json:"body"`
	Commands []*Command `json:"commands"`
	More     []*Command `json:"more"`

	ShelfTitle string     `json:"-"`
	Sections   []*Section `json:"-"`
}

// Command is one command line and what it is for.
type Command struct {
	Label   string `json:"label"`
	Cmd     string `json:"cmd"`
	Topic   string `json:"topic"`
	Section string `json:"section"`
	Warn    string `json:"warn"`
	// From is the command in the manual's text that a curated entry comes from.
	From string `json:"from"`

	Manual *Manual `json:"-"`
	fields fields
}

// Section is one heading of a manual and the text under it.
type Section struct {
	Title  string
	Level  int
	Text   string
	Manual *Manual

	// Problem is what you see when this goes wrong. Only the entries of a
	// manual's "Failure Modes and Fixes" section have one.
	Problem string
	fields  fields
}

// Load unpacks the embedded library and builds its indexes.
func Load() (*Library, error) {
	raw, err := data.ReadFile(dataFile)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, ErrNoData
	}
	if err != nil {
		return nil, err
	}
	zr, err := gzip.NewReader(bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("unpack library: %w", err)
	}
	var lib Library
	if err := json.NewDecoder(zr).Decode(&lib); err != nil {
		return nil, fmt.Errorf("read library: %w", err)
	}
	lib.index()
	return &lib, nil
}

func (l *Library) index() {
	titles := map[string]string{}
	for _, s := range l.Shelves {
		titles[s.Key] = s.Title
	}
	for _, m := range l.Manuals {
		m.ShelfTitle = titles[m.Shelf]
		m.Sections = split(m)
		l.sections = append(l.sections, m.Sections...)
		l.problems = append(l.problems, problems(m)...)
		for _, c := range m.Commands {
			c.prepare(m)
			l.everyday = append(l.everyday, c)
		}
		for _, c := range m.More {
			c.prepare(m)
		}
		l.all = append(l.all, m.Commands...)
		l.all = append(l.all, m.More...)
	}
	for _, t := range l.ToolPages {
		t.ShelfTitle = t.Shelf
		t.Sections = split(t)
		for _, c := range t.More {
			c.prepare(t)
		}
	}
	slices.SortStableFunc(l.problems, func(a, b *Section) int { return coreRank(a.Manual) - coreRank(b.Manual) })
}

// coreRank puts the manuals most people need first, and the rest level.
func coreRank(m *Manual) int {
	if i := slices.Index(coreFirst, m.Slug); i >= 0 {
		return i
	}
	return len(coreFirst)
}

func (c *Command) prepare(m *Manual) {
	c.Manual = m
	c.fields = newFields(c.Label, c.Cmd, m.Label+" "+m.Slug+" "+c.Topic+" "+c.Section)
}

// symptom is how most entries begin. The list already says these are symptoms.
var symptom = regexp.MustCompile(`^Symptoms?(?: \([^)]*\))?:`)

// problems are the entries directly under a manual's "Failure Modes and Fixes" heading.
func problems(m *Manual) []*Section {
	var out []*Section
	inside := false
	for _, s := range m.Sections {
		if s.Level == 2 {
			inside = s.Title == "Failure Modes and Fixes"
		}
		if !inside || s.Level != 3 {
			continue
		}
		s.Problem = strings.TrimSpace(symptom.ReplaceAllString(s.snippet(nil), ""))
		if s.Problem == "" {
			s.Problem = s.Title
		}
		s.Problem = strings.ToUpper(s.Problem[:1]) + s.Problem[1:]
		s.fields = newFields(s.Title, s.Problem, m.Label+" "+m.Slug)
		out = append(out, s)
	}
	return out
}

// split cuts a manual into its headed sections, ignoring # lines inside code.
func split(m *Manual) []*Section {
	var out []*Section
	var text strings.Builder
	flush := func() {
		if len(out) == 0 {
			return
		}
		s := out[len(out)-1]
		s.Text = strings.TrimSpace(text.String())
		text.Reset()
	}
	inCode := false
	for line := range strings.Lines(m.Body) {
		if strings.HasPrefix(strings.TrimSpace(line), "```") {
			inCode = !inCode
		}
		if level, title, ok := Heading(line); ok && !inCode {
			flush()
			title = strings.ReplaceAll(title, "`", "")
			out = append(out, &Section{Title: title, Level: level, Manual: m})
			continue
		}
		text.WriteString(line)
	}
	flush()
	return out
}

// Find returns the sections whose names hold every word, each with the
// subsections under it. An exact name wins over partial matches.
func (m *Manual) Find(name string) []*Section {
	words := Words(name)
	if len(words) == 0 {
		return nil
	}
	pick := func(match func(title string) bool) []*Section {
		var out []*Section
		under := 0 // level of the matched section we are inside, or 0
		for _, s := range m.Sections {
			if under > 0 && s.Level <= under {
				under = 0
			}
			if under == 0 && match(strings.ToLower(s.Title)) {
				under = s.Level
			}
			if under > 0 {
				out = append(out, s)
			}
		}
		return out
	}
	if exact := pick(func(t string) bool { return t == strings.Join(words, " ") }); exact != nil {
		return exact
	}
	return pick(func(t string) bool {
		for _, w := range words {
			if !strings.Contains(t, w) {
				return false
			}
		}
		return true
	})
}

// Heading reads a Markdown heading line.
func Heading(line string) (level int, title string, ok bool) {
	for level < len(line) && line[level] == '#' {
		level++
	}
	if level == 0 || level > 6 || level >= len(line) || line[level] != ' ' {
		return 0, "", false
	}
	return level, strings.TrimSpace(line[level:]), true
}

// Everyday returns the curated commands of the Command Bible.
func (l *Library) Everyday() []*Command { return l.everyday }

// All returns the curated commands and every command in the manuals' text.
func (l *Library) All() []*Command { return l.all }

// Problems returns every troubleshooting entry of every manual.
func (l *Library) Problems() []*Section { return l.problems }

// Manual finds a manual by slug, label, or an unambiguous start of either.
func (l *Library) Manual(name string) *Manual {
	want := key(name)
	if want == "" {
		return nil
	}
	if full, ok := aliases[want]; ok {
		want = full
	}
	for _, m := range l.Manuals {
		if key(m.Slug) == want || key(m.Label) == want {
			return m
		}
	}
	var hit *Manual
	for _, m := range l.Manuals {
		if strings.HasPrefix(key(m.Slug), want) || strings.HasPrefix(key(m.Label), want) {
			if hit != nil {
				return nil
			}
			hit = m
		}
	}
	return hit
}

// Short names people type for a tool whose manual is filed under another name.
var aliases = map[string]string{
	"k8s": "kubernetes", "kubectl": "kubernetes", "tf": "terraform",
	"gcloud": "gcloudcli", "az": "azurecli",
	"argo": "argocd",
}

func key(s string) string {
	return strings.Map(func(r rune) rune {
		if r == '_' || r == '-' || r == ' ' || r == '.' {
			return -1
		}
		return r
	}, strings.ToLower(strings.TrimSpace(s)))
}

// Link is a place a manual points to.
type Link struct {
	Manual  *Manual
	Section string
}

var docLink = regexp.MustCompile(`\]\(/docs/(\w+)/(?:#([^)\s]+))?\)`)

// Links lists the other manuals a manual points to, in order, once each.
func (l *Library) Links(m *Manual) []Link {
	var out []Link
	for _, found := range docLink.FindAllStringSubmatch(m.Body, -1) {
		to := l.slug(found[1])
		if to == nil || to == m {
			continue
		}
		link := Link{Manual: to}
		for _, s := range to.Sections {
			if found[2] != "" && anchor(s.Title) == found[2] {
				link.Section = s.Title
			}
		}
		if !slices.Contains(out, link) {
			out = append(out, link)
		}
	}
	return out
}

func (l *Library) slug(name string) *Manual {
	for _, m := range l.Manuals {
		if m.Slug == name {
			return m
		}
	}
	return nil
}

// anchor is the id a heading gets in a link.
func anchor(title string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r == ' ':
			return '-'
		case r == '-' || r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r):
			return r
		}
		return -1
	}, strings.ToLower(title))
}
