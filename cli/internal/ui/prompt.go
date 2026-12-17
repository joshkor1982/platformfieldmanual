package ui

import (
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

const (
	goPrompt     = ":"
	filterPrompt = "/"
	searchPrompt = "search"
	searchName   = "Search"
)

// prompt is the line that opens under the header for ":", "/" and search.
type prompt struct{ kind, text string }

func (p prompt) active() bool { return p.kind != "" }

func (a *App) openPrompt(kind string) {
	a.prompt = prompt{kind: kind}
	if kind == searchPrompt {
		if t, ok := a.top().(*table); !ok || !t.live {
			a.push(searchTable(a.lib, ""))
		}
	}
	if kind != goPrompt {
		a.prompt.text = a.top().query()
	}
	a.relayout()
}

func (a *App) closePrompt() {
	a.prompt = prompt{}
	a.relayout()
}

// typed replaces the text. A filter or a search applies while you type.
func (a *App) typed(text string) tea.Cmd {
	a.prompt.text = text
	if a.prompt.kind != goPrompt {
		a.top().setQuery(text)
	}
	return nil
}

func (a *App) promptKey(msg tea.KeyPressMsg) tea.Cmd {
	text := a.prompt.text
	switch key := msg.String(); key {
	case "esc":
		if a.prompt.kind == filterPrompt {
			a.top().setQuery("")
		}
		leave := a.prompt.kind == searchPrompt
		a.closePrompt()
		if leave {
			a.back()
		}
	case "enter":
		kind := a.prompt.kind
		a.closePrompt()
		if kind == goPrompt {
			return a.run(text)
		}
		if kind == searchPrompt && strings.TrimSpace(text) == "" {
			a.back()
		}
	case "tab", "right":
		if s := a.suggestion(); s != "" {
			return a.typed(s)
		}
	case "up", "down", "pgup", "pgdown":
		if a.prompt.kind != goPrompt {
			return a.top().key(a, key)
		}
	case "backspace", "ctrl+h":
		if text == "" {
			if a.prompt.kind == searchPrompt {
				a.back()
			}
			a.closePrompt()
			return nil
		}
		// Drop one whole character, which may be several bytes.
		return a.typed(ansi.Truncate(text, ansi.StringWidth(text)-1, ""))
	case "ctrl+u":
		return a.typed("")
	case "ctrl+w":
		text = strings.TrimRight(text, " ")
		return a.typed(text[:strings.LastIndexByte(text, ' ')+1])
	default:
		if msg.Text != "" {
			return a.typed(text + msg.Text)
		}
	}
	return nil
}

func (a *App) search(q string) tea.Cmd {
	if q = strings.TrimSpace(q); q == "" {
		return nil
	}
	a.push(searchTable(a.lib, q))
	return nil
}

var verbs = []string{"start", "manuals", "commands", "shelves", "problems", "tools", "all", "search", "theme", "help", "quit"}

// run carries out a ":" command. Anything that is not a command or a manual is
// treated as a search, because that is what was meant.
func (a *App) run(text string) tea.Cmd {
	verb, rest, _ := strings.Cut(strings.TrimSpace(text), " ")
	rest = strings.TrimSpace(rest)
	switch strings.ToLower(verb) {
	case "":
		return nil
	case "q", "q!", "quit", "exit":
		return tea.Quit
	case "help", "h", "?":
		a.push(newHelp())
		return nil
	case "start", "home":
		a.home()
		return nil
	case "manuals", "manual", "m":
		a.home(filtered(manualsTable(a.lib, nil), rest))
		return nil
	case "commands", "cmd", "c":
		a.home(filtered(commandsTable(a.lib, nil, false), rest))
		return nil
	case "all":
		a.home(filtered(commandsTable(a.lib, nil, true), rest))
		return nil
	case "shelves", "shelf":
		a.home(filtered(shelvesTable(a.lib), rest))
		return nil
	case "problems", "problem":
		a.home(filtered(problemsTable(a.lib), rest))
		return nil
	case "tools", "tool", "install":
		a.home(filtered(toolsTable(a.lib), rest))
		return nil
	case "search", "s":
		return a.search(rest)
	case "theme":
		if rest == "" {
			return a.setMode(a.mode.Next())
		}
		m, err := theme.ParseMode(rest)
		if err != nil {
			return a.warn("%v", err)
		}
		return a.setMode(m)
	}
	if m := a.lib.Manual(text); m != nil {
		a.home(manualsTable(a.lib, nil), newReader(m, ""))
		return nil
	}
	if m := a.lib.Manual(verb); m != nil && rest != "" {
		a.home(manualsTable(a.lib, nil), filtered(commandsTable(a.lib, m, true), rest))
		return nil
	}
	if m := a.lib.Tool(text); m != nil {
		a.home(toolsTable(a.lib), newReader(m, ""))
		return nil
	}
	return a.search(text)
}

func filtered(t *table, q string) *table {
	if q != "" {
		t.setQuery(q)
	}
	return t
}

// suggestion completes what is typed after ":".
func (a *App) suggestion() string {
	typed := strings.ToLower(a.prompt.text)
	if a.prompt.kind != goPrompt || typed == "" {
		return ""
	}
	options := slices.Clone(verbs)
	for _, m := range []theme.Mode{theme.Light, theme.Dark, theme.Auto} {
		options = append(options, "theme "+string(m))
	}
	for _, m := range a.lib.Manuals {
		options = append(options, m.Slug)
	}
	for _, m := range a.lib.Tools() {
		options = append(options, strings.ToLower(m.Label))
	}
	for _, o := range options {
		if strings.HasPrefix(o, typed) && o != typed {
			return o
		}
	}
	return ""
}
