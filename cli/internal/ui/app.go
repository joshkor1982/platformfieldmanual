// Package ui is the full-screen browser over the library.
package ui

import (
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	tea "charm.land/bubbletea/v2"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// screen is one level of the stack. There are four kinds, one to a file: start,
// table, reader and runner. The app draws the header, frame and footer from
// what a screen says here, and never asks which kind it is.
type screen interface {
	crumb() string                          // its name in the path at the bottom
	title() (name, scope string, count int) // count < 0 shows no count
	hints() []hint                          // the keys to show at the top
	ownLogo() bool                          // it draws the logo, so the header is only a line of keys
	tip() string                            // one line of advice at the bottom, or ""
	query() string
	setQuery(q string)
	slash() string // the prompt that "/" opens here: filterPrompt or searchPrompt
	setLanguage(locale.Language)
	resize(width, height int, t theme.Theme)
	key(a *App, key string) tea.Cmd
	view(t theme.Theme) []markdown.Line
}

// typist is a screen that takes typed text, so letters are not shortcuts.
type typist interface {
	paste(a *App, text string) tea.Cmd
	press(a *App, msg tea.KeyPressMsg) tea.Cmd
}

type hint struct{ key, does string }

// Options are the startup choices.
type Options struct {
	Mode         theme.Mode
	SaveMode     func(theme.Mode) error
	Language     locale.Language
	SaveLanguage func(locale.Language) error
	Manual       *library.Manual // open this manual first
	Search       string          // or start with this search

	// HideSuggestions turns off grey suggestions: completions while typing a
	// command and the next command after one runs.
	HideSuggestions bool
	SaveSuggestions func(on bool) error
	// NoColor means the terminal shows no color, as NO_COLOR asks. Grey text
	// would look typed, so suggestions move to the line at the bottom.
	NoColor bool
}

// App is the Bubble Tea model.
type App struct {
	lib   *library.Library
	opts  Options
	mode  theme.Mode
	dark  bool // the terminal's own background
	theme theme.Theme

	width, height int
	stack         []screen
	prompt        prompt
	flash         flash
	shell         *pane

	suggest    bool
	used       []*library.Command // copied or run this session, newest last
	lastManual *library.Manual
	next       *nextHint
}

type flash struct {
	text string
	bad  bool
	id   int
}

type flashDone int

// New builds the app on its first screen.
func New(lib *library.Library, opts Options) *App {
	a := &App{lib: lib, opts: opts, mode: opts.Mode, dark: true, suggest: !opts.HideSuggestions}
	a.stack = []screen{newStart(lib)}
	switch {
	case opts.Manual != nil:
		a.stack = append(a.stack, manualsTable(lib, nil), newReader(opts.Manual, ""))
	case opts.Search != "":
		if query := promptText(opts.Search); printable(query) {
			a.stack = append(a.stack, searchTable(lib, query))
		} else {
			a.flash = flash{text: opts.Language.Text("Use plain text without control characters."), bad: true}
		}
	}
	a.restyle()
	return a
}

// Init asks the terminal for its background, so auto can follow it.
func (a *App) Init() tea.Cmd {
	return tea.Batch(tea.RequestBackgroundColor, func() tea.Msg {
		a.lib.Warm() // so the first search does not wait for the index
		return nil
	})
}

func (a *App) restyle() {
	a.theme = theme.New(a.mode == theme.Dark || a.mode == theme.Auto && a.dark)
	a.relayout()
}

func (a *App) top() screen { return a.stack[len(a.stack)-1] }

func (a *App) push(s screen) {
	if r, ok := s.(*runner); ok && r.complete == nil {
		r.complete, r.inline = a.complete, !a.opts.NoColor
	}
	a.stack = append(a.stack, s)
	a.relayout()
}

func (a *App) back() {
	if len(a.stack) > 1 {
		a.stack[len(a.stack)-1] = nil // release the page and any entered values
		a.stack = a.stack[:len(a.stack)-1]
		a.relayout()
	}
}

// home replaces everything above the start screen, as a k9s command does.
func (a *App) home(s ...screen) {
	a.stack = append(a.stack[:1:1], s...)
	a.relayout()
}

func (a *App) relayout() {
	// Hidden screens supply the breadcrumbs and may hold a translated search.
	for _, s := range a.stack {
		s.setLanguage(a.opts.Language)
	}
	if a.width > 0 && len(a.stack) > 0 {
		a.top().resize(max(a.width-2, 1), max(a.bodyHeight(), 1), a.theme)
		a.resizePane()
	}
}

func (a *App) say(format string, args ...any) tea.Cmd  { return a.notify(false, format, args...) }
func (a *App) warn(format string, args ...any) tea.Cmd { return a.notify(true, format, args...) }

func (a *App) notify(bad bool, format string, args ...any) tea.Cmd {
	text := fmt.Sprintf(a.opts.Language.Text(format), args...)
	if !printable(text) {
		text = fmt.Sprintf("%q", text)
	}
	a.flash = flash{text, bad, a.flash.id + 1}
	id := a.flash.id
	return tea.Tick(6*time.Second, func(time.Time) tea.Msg { return flashDone(id) })
}

// A terminal must never interpret pasted text as display instructions.
func printable(s string) bool {
	return utf8.ValidString(s) && strings.IndexFunc(s, func(r rune) bool { return !unicode.IsPrint(r) }) < 0
}

// Update handles one event.
func (a *App) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case shellOutput:
		return a, a.receive(msg)
	case tea.WindowSizeMsg:
		a.width, a.height = msg.Width, msg.Height
		a.relayout()
	case tea.BackgroundColorMsg:
		if a.dark != msg.IsDark() {
			a.dark = msg.IsDark()
			a.restyle()
		}
	case tea.FocusMsg: // the system may have switched between light and dark
		return a, tea.RequestBackgroundColor
	case flashDone:
		if int(msg) == a.flash.id {
			a.flash.text = ""
		}
	case copied:
		return a, a.afterCopy(msg)
	case ran:
		return a, a.afterRun(msg)
	case tea.PasteMsg:
		return a, a.paste(msg.Content)
	case tea.KeyPressMsg:
		a.flash = flash{id: a.flash.id}
		return a, a.handleKey(msg)
	}
	return a, nil
}

func (a *App) paste(text string) tea.Cmd {
	if a.shell != nil && a.shell.focused {
		if !printable(text) || len(text) > 4096 {
			return a.warn("Paste one line without control characters.")
		}
		return a.paneInput(text)
	}
	if r, ok := a.top().(typist); ok {
		return r.paste(a, text)
	}
	if a.prompt.active() {
		if a.prompt.kind != goPrompt {
			text = strings.Join(strings.Fields(text), " ")
		} else if !printable(text) {
			return a.warn("Paste one line without control characters.")
		}
		return a.typed(a.prompt.text + text)
	}
	return nil
}

func (a *App) handleKey(msg tea.KeyPressMsg) tea.Cmd {
	key := msg.String()
	if key == "f2" || key == "ctrl+g" {
		if _, review := a.top().(*runner); !review {
			return a.togglePane()
		}
		return nil
	}
	if a.shell != nil && a.shell.focused {
		return a.paneKey(msg)
	}
	if key == "ctrl+c" {
		return a.quit()
	}
	if key == nextKey && a.nextVisible() {
		return a.takeNext()
	}
	if a.prompt.active() {
		return a.promptKey(msg)
	}
	if r, ok := a.top().(typist); ok {
		return r.press(a, msg)
	}
	return a.key(key)
}

func (a *App) key(key string) tea.Cmd {
	switch key {
	case ":":
		a.openPrompt(goPrompt)
		return nil
	case "/":
		a.openPrompt(a.top().slash())
		return nil
	case "s":
		a.openPrompt(searchPrompt)
		return nil
	case "?":
		if r, ok := a.top().(*reader); !ok || r.manual != nil {
			a.push(newHelp())
		}
		return nil
	case "esc":
		if t, ok := a.top().(*table); a.top().query() != "" && (!ok || !t.live) {
			a.top().setQuery("")
			return nil
		}
		a.back()
		return nil
	case "q":
		if len(a.stack) == 1 {
			return a.quit()
		}
		a.back()
		return nil
	case "t":
		return a.setMode(a.mode.Next())
	case "L":
		return a.chooseLanguage()
	}
	return a.navigation(key)
}

func (a *App) navigation(key string) tea.Cmd {
	switch key {
	case "R":
		return a.manualCommand("")
	case "0":
		a.home()
		return nil
	case "1":
		a.home(manualsTable(a.lib, nil))
		return nil
	case "2":
		a.home(commandsTable(a.lib, nil, false))
		return nil
	case "3":
		a.home(shelvesTable(a.lib))
		return nil
	case "5":
		a.home(toolsTable(a.lib))
		return nil
	case "4":
		a.home(problemsTable(a.lib))
		return nil
	}
	return a.top().key(a, key)
}

func (a *App) setLanguage(lang locale.Language) tea.Cmd {
	a.opts.Language = lang
	a.relayout()
	if a.opts.SaveLanguage != nil {
		if err := a.opts.SaveLanguage(lang); err != nil {
			return a.warn("Language changed for this session. Could not save it: %v", err)
		}
	}
	return a.say("Language set to %s.", lang.Name())
}

func (a *App) setMode(m theme.Mode) tea.Cmd {
	a.mode = m
	a.restyle()
	if a.opts.SaveMode != nil {
		if err := a.opts.SaveMode(m); err != nil {
			return a.warn("Theme is %s for now. Could not save it: %v", m, err)
		}
	}
	return a.say("Theme: %s", m)
}

// afterCopy says what is still left to do before the command can run.
func (a *App) afterCopy(c copied) tea.Cmd {
	if c.err != nil {
		return a.warn("Could not copy: %v", c.err)
	}
	tr := a.opts.Language.Text
	var notes []string
	if blanks := placeholders(c.text); len(blanks) > 0 {
		notes = append(notes, fmt.Sprintf(tr("Fill in %s."), strings.Join(blanks, ", ")))
	}
	if c.warn != "" {
		label, text := a.opts.Language.Caution(c.warn)
		return a.warn("%s", strings.Join(append([]string{tr("Copied."), label + text}, notes...), " "))
	}
	return a.say("%s", strings.Join(append([]string{tr("Copied.")}, notes...), " "))
}
