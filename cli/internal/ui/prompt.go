package ui

import (
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

const (
	goPrompt     = ":"
	filterPrompt = "/"
	searchPrompt = "search"
	searchName   = "Search"
)

// prompt is the line that opens under the header for ":", "/" and search.
type prompt struct {
	kind, text   string
	previous     string
	openedSearch bool
}

func (p prompt) active() bool { return p.kind != "" }

func (a *App) openPrompt(kind string) {
	a.prompt = prompt{kind: kind}
	if kind == searchPrompt {
		if t, ok := a.top().(*table); !ok || !t.live {
			a.prompt.openedSearch = true
			a.push(searchTable(a.lib, ""))
		}
	}
	if kind != goPrompt {
		a.prompt.previous = a.top().query()
		a.prompt.text = a.prompt.previous
	}
	a.relayout()
}

func (a *App) closePrompt() {
	a.prompt = prompt{}
	a.relayout()
}

// Japanese input methods can use the ideographic space between words.
// Normalize it in search and navigation only. Never rewrite shell input.
func promptText(text string) string {
	text = strings.ReplaceAll(text, "\u3000", " ")
	return strings.ReplaceAll(text, "\u200c", "")
}

// typed replaces the text. A filter or a search applies while you type.
func (a *App) typed(text string) tea.Cmd {
	if a.prompt.kind != goPrompt || !strings.HasPrefix(strings.ToLower(strings.TrimLeft(text, " ")), "run ") {
		text = promptText(text)
	}
	if !printable(text) {
		return a.warn("Use plain text without control characters.")
	}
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
		leave := a.prompt.openedSearch
		if !leave && a.prompt.kind != goPrompt && a.top().query() != a.prompt.previous {
			a.top().setQuery(a.prompt.previous)
		}
		a.closePrompt()
		if leave {
			a.back()
		}
	case "enter":
		return a.submitPrompt(text)
	default:
		return a.editPrompt(msg, text)
	}
	return nil
}

func (a *App) submitPrompt(text string) tea.Cmd {
	kind := a.prompt.kind
	a.closePrompt()
	if kind == goPrompt {
		return a.run(text)
	}
	if kind == searchPrompt && strings.TrimSpace(text) == "" {
		a.back()
	}
	return nil
}

func (a *App) editPrompt(msg tea.KeyPressMsg, text string) tea.Cmd {
	switch msg.String() {
	case "tab", "right", "end", "ctrl+e":
		if _, whole := a.completion(); whole != "" {
			cmd := a.typed(whole)
			a.pointAt(whole)
			return cmd
		}
	case "ctrl+right", "alt+right", "alt+f":
		if rest, _ := a.completion(); rest != "" {
			return a.typed(text + nextWord(rest))
		}
	case "up", "down", "pgup", "pgdown":
		if a.prompt.kind != goPrompt {
			return a.top().key(a, msg.String())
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

var verbs = []string{"start", "manuals", "commands", "shelves", "problems", "tools", "all", "search", "theme", "lang", "help", "run", "shell", "suggest", "quit"}

// run carries out a ":" command. Anything that is not a command or a manual is
// treated as a search, because that is what was meant.
func (a *App) run(text string) tea.Cmd {
	verb, rest, _ := strings.Cut(strings.TrimLeft(text, " "), " ")
	if strings.EqualFold(verb, "run") {
		return a.manualCommand(rest)
	}
	rest = strings.TrimSpace(rest)
	switch strings.ToLower(verb) {
	case "q!":
		return tea.Quit
	case "q", "quit", "exit":
		return a.quit()
	case "help", "h", "?":
		a.push(newHelp())
		return nil
	case "shell":
		return a.togglePane()
	case "start", "home":
		a.home()
		return nil
	case "search", "s":
		return a.search(rest)
	case "lang", "theme", "suggest", "suggestions":
		return a.setting(strings.ToLower(verb), rest)
	}
	if list := a.listNamed(strings.ToLower(verb)); list != nil {
		a.home(filtered(list, rest))
		return nil
	}
	return a.findPage(strings.TrimSpace(text), verb, rest)
}

// setting carries out :lang, :theme and :suggest. Without a value, :lang
// opens the picker and the others move to the next choice.
func (a *App) setting(verb, value string) tea.Cmd {
	switch verb {
	case "lang":
		if value == "" {
			return a.chooseLanguage()
		}
		lang, err := locale.Parse(value)
		if err != nil {
			return a.warn("Use :lang with one of %s.", locale.Codes())
		}
		return a.setLanguage(lang)
	case "theme":
		if value == "" {
			return a.setMode(a.mode.Next())
		}
		m, err := theme.ParseMode(value)
		if err != nil {
			return a.warn("unknown theme %q: use light, dark or auto", value)
		}
		return a.setMode(m)
	}
	return a.suggestCommand(value)
}

func (a *App) listNamed(verb string) *table {
	switch verb {
	case "manuals", "manual", "m":
		return manualsTable(a.lib, nil)
	case "commands", "cmd", "c":
		return commandsTable(a.lib, nil, false)
	case "all":
		return commandsTable(a.lib, nil, true)
	case "shelves", "shelf":
		return shelvesTable(a.lib)
	case "problems", "problem":
		return problemsTable(a.lib)
	case "tools", "tool", "install":
		return toolsTable(a.lib)
	}
	return nil
}

func (a *App) findPage(text, verb, rest string) tea.Cmd {
	if text == "" {
		return nil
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

// completion is the text tab adds to the prompt, and the whole prompt after
// it. A search and the line after ":run" complete to a curated command. The
// rest of ":" completes to a place or a setting.
func (a *App) completion() (rest, whole string) {
	text := a.prompt.text
	switch a.prompt.kind {
	case searchPrompt:
		if c, rest := a.complete(text); c != nil {
			return rest, text + rest
		}
	case goPrompt:
		if verb, line, ok := strings.Cut(text, " "); ok && strings.EqualFold(verb, "run") {
			if c, rest := a.complete(strings.TrimLeft(line, " ")); c != nil {
				return rest, text + rest
			}
			return "", ""
		}
		if s := a.suggestion(); s != "" {
			return s[len(strings.ToLower(text)):], s
		}
	}
	return "", ""
}

// suggestion completes the name of a place or a setting after ":".
func (a *App) suggestion() string {
	typed := strings.ToLower(a.prompt.text)
	if a.prompt.kind != goPrompt || typed == "" {
		return ""
	}
	options := slices.Clone(verbs)
	options = append(options, "suggest on", "suggest off")
	for _, code := range locale.Languages() {
		options = append(options, "lang "+string(code))
	}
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
