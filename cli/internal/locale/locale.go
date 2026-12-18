// Package locale selects the language for the terminal and command-line UI.
// The manuals and machine-readable data retain their source text.
package locale

import (
	"embed"
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strings"
)

// Language is the code for one embedded interface catalog.
type Language string

// English and Japanese are the original interface languages.
const (
	English  Language = "en"
	Japanese Language = "ja"
)

type catalog struct {
	Name                        string
	Messages, Queries, Cautions map[string]string
	core                        bool
}

//go:embed data
var files embed.FS

var catalogs = loadCatalogs()

func loadCatalogs() map[Language]catalog {
	result := map[Language]catalog{English: {Name: "English"}}
	for _, dir := range []string{"data", "data/core"} {
		entries, err := files.ReadDir(dir)
		if err != nil {
			panic(err)
		}
		for _, file := range entries {
			if file.IsDir() || !strings.HasSuffix(file.Name(), ".json") {
				continue
			}
			code := Language(strings.TrimSuffix(file.Name(), ".json"))
			raw, err := files.ReadFile(dir + "/" + file.Name())
			if err != nil {
				panic(err)
			}
			var c catalog
			if err := json.Unmarshal(raw, &c); err != nil {
				panic(fmt.Errorf("invalid %s catalog: %w", code, err))
			}
			if _, duplicate := result[code]; duplicate || c.Name == "" {
				panic("duplicate or unnamed language " + code)
			}
			c.normalizeQueries()
			c.core = dir == "data/core"
			if c.core {
				c.addShortcuts(code)
			}
			result[code] = c
		}
	}
	return result
}

// The shared navigation translations also supply the short command examples
// shown in the CLI. Keep syntax literal and source-language warnings intact.
func (c catalog) addShortcuts(code Language) {
	m := c.Messages
	m["Manual command"] = "$ " + m["Run"]
	m["Shell"] = "Shell"
	m["Close"] = m["Quit"]
	m["Focus"] = m["Open"]
	m["Interrupt"] = m["Cancel"]
	m["Caution (English): "] = m["Caution: "] + "(EN) "
	m["Choose a language"] = m["Language"]
	m["Language set to %s."] = m["Language"] + " · %s"
	m["Find"] = m["Search"]
	m["Go to"] = m["Go To"]
	m["Next Command"] = m["Commands"] + " ↓"
	m["Next Match"] = m["Next"]
	m["Contents"] = "☰"
	m["No matches. Try fewer words or a tool name."] = m["nothing matches. Try fewer words."]
	m["Search manuals, commands and tools. Try “disk full” or “undo last commit”."] = m["Search"] + " · " + m["Manuals"] + " / " + m["Commands"] + " / " + m["Tools"]
	m["↑↓ move   enter open"] = "↑↓ " + m["Choose"] + "   enter " + m["Open"]
	m[" (English)"] = " (EN)"
	m["Select"] = m["Choose"]
	m["Browse by topic"] = m["Choose a Category"]
	m["Keyboard guide"] = "?"
	m["%s manuals"], m["%s fixes"], m["%s everyday"], m["%s tools"] = "%s (EN)", "%s", "%s", "%s"
	m["Press a shortcut or choose with ↑↓"] = "↑↓ " + m["Choose"]
	m["Check the command and directory before running."] = m["A command runs only after you check it"]
	for phrase, terms := range c.Queries {
		switch terms {
		case "disk full":
			m["Try “disk full”"] = "“" + phrase + "”"
			m["pfm disk full"] = fmt.Sprintf("pfm --lang %s %q", code, phrase)
		case "restart a deployment":
			m["Try “restart a deployment”"] = "“" + phrase + "”"
			m["pfm commands restart deployment --json"] = fmt.Sprintf("pfm --lang %s commands %q --json", code, phrase)
		}
	}
}

// Name returns the language name as written by its speakers.
func (l Language) Name() string {
	if name := catalogs[l].Name; name != "" {
		return name
	}
	return catalogs[English].Name
}

// Core reports whether the catalog covers only core navigation and actions.
func (l Language) Core() bool { return catalogs[l].core }

// Languages returns a fresh slice so filtering a list cannot change the registry.
func Languages() []Language {
	list := []Language{English}
	for code := range catalogs {
		if code != English {
			list = append(list, code)
		}
	}
	slices.Sort(list[1:])
	return list
}

// Codes lists language codes for usage messages.
func Codes() string {
	codes := make([]string, 0, len(catalogs))
	for _, code := range Languages() {
		codes = append(codes, string(code))
	}
	return strings.Join(codes, ", ")
}

// Parse accepts a language code, with an optional two-letter region.
func Parse(s string) (Language, error) {
	code := strings.ToLower(s)
	if i := strings.IndexAny(code, "-_"); i >= 0 {
		region := code[i+1:]
		if len(region) == 2 && region[0] >= 'a' && region[0] <= 'z' && region[1] >= 'a' && region[1] <= 'z' {
			code = code[:i]
		}
	}
	if code == "no" {
		code = "nb"
	}
	if _, ok := catalogs[Language(code)]; ok {
		return Language(code), nil
	}
	return "", fmt.Errorf("unknown language %q", s)
}

// Resolve keeps one-off overrides independent of the saved preference.
func Resolve(flag, saved Language) Language {
	for _, choice := range []Language{flag, saved} {
		if _, ok := catalogs[choice]; ok {
			return choice
		}
	}
	for _, name := range []string{"LC_ALL", "LC_MESSAGES", "LANG"} {
		value := os.Getenv(name)
		if value == "" {
			continue
		}
		if end := strings.IndexAny(value, "-_.@"); end >= 0 {
			value = value[:end]
		}
		if lang, err := Parse(value); err == nil {
			return lang
		}
		// C, POSIX and unsupported locales override lower-priority settings.
		break
	}
	return English
}

// Text returns the original English for missing messages and the zero value.
func (l Language) Text(message string) string {
	if s := catalogs[l].Messages[message]; s != "" {
		return s
	}
	return message
}

// Query maps whole phrases to the English index. Never rewrite a substring
// of a shell command, identifier or unrelated query.
func (l Language) Query(query string) string {
	queries := catalogs[l].Queries
	if len(queries) != 0 {
		sep := " "
		if l == Japanese {
			sep = ""
		}
		key := strings.ToLower(strings.Join(strings.Fields(strings.ReplaceAll(query, "\u200c", "")), sep))
		if terms := queries[key]; terms != "" {
			return terms
		}
	}
	return query
}

// Examples lists searchable local phrases in a deterministic order.
func (l Language) Examples() []string {
	var examples []string
	for phrase := range catalogs[l].Queries {
		examples = append(examples, phrase)
	}
	slices.Sort(examples)
	return examples
}

// Caution keeps the original warning whenever its exact wording has changed.
func (l Language) Caution(source string) (label, text string) {
	if translated := catalogs[l].Cautions[source]; translated != "" {
		return l.Text("Caution: "), translated
	}
	if l != "" && l != English {
		return l.Text("Caution (English): "), source
	}
	return "Caution: ", source
}

// Accept Indic keyboard input with or without a non-joiner.
func (c catalog) normalizeQueries() {
	for phrase, terms := range c.Queries {
		if plain := strings.ReplaceAll(phrase, "\u200c", ""); plain != phrase {
			c.Queries[plain] = terms
			delete(c.Queries, phrase)
		}
	}
}
