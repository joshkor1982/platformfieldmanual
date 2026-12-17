// Package ui is the full-screen browser over the library.
package ui

import (
	"fmt"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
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
	resize(width, height int, t theme.Theme)
	key(a *App, key string) tea.Cmd
	view(t theme.Theme) []markdown.Line
}

// typist is a screen that takes typed text, so letters are not shortcuts.
type typist interface {
	typed(text string)
	press(a *App, msg tea.KeyPressMsg) tea.Cmd
}

type hint struct{ key, does string }

// Options are the startup choices.
type Options struct {
	Mode     theme.Mode
	SaveMode func(theme.Mode) error
	Manual   *library.Manual // open this manual first
	Search   string          // or start with this search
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
}

type flash struct {
	text string
	bad  bool
	id   int
}

type flashDone int

// New builds the app on its first screen.
func New(lib *library.Library, opts Options) *App {
	a := &App{lib: lib, opts: opts, mode: opts.Mode, dark: true}
	a.restyle()
	a.stack = []screen{newStart(lib)}
	switch {
	case opts.Manual != nil:
		a.stack = append(a.stack, manualsTable(lib, nil), newReader(opts.Manual, ""))
	case opts.Search != "":
		a.stack = append(a.stack, searchTable(lib, opts.Search))
	}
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
	a.stack = append(a.stack, s)
	a.relayout()
}

func (a *App) back() {
	if len(a.stack) > 1 {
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
	if a.width > 0 && len(a.stack) > 0 {
		a.top().resize(max(a.width-2, 1), max(a.bodyHeight(), 1), a.theme)
	}
}

func (a *App) say(format string, args ...any) tea.Cmd  { return a.notify(false, format, args...) }
func (a *App) warn(format string, args ...any) tea.Cmd { return a.notify(true, format, args...) }

func (a *App) notify(bad bool, format string, args ...any) tea.Cmd {
	a.flash = flash{fmt.Sprintf(format, args...), bad, a.flash.id + 1}
	id := a.flash.id
	return tea.Tick(6*time.Second, func(time.Time) tea.Msg { return flashDone(id) })
}

// Update handles one event.
func (a *App) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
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
		if r, ok := a.top().(typist); ok {
			r.typed(strings.Join(strings.Fields(msg.Content), " "))
			return a, nil
		}
		if a.prompt.active() {
			return a, a.typed(a.prompt.text + strings.Join(strings.Fields(msg.Content), " "))
		}
	case tea.KeyPressMsg:
		a.flash.text = "" // it was about the key before
		if msg.String() == "ctrl+c" {
			return a, tea.Quit
		}
		if a.prompt.active() {
			return a, a.promptKey(msg)
		}
		if r, ok := a.top().(typist); ok {
			return a, r.press(a, msg)
		}
		return a, a.key(msg.String())
	}
	return a, nil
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
		if _, ok := a.top().(*reader); !ok || a.top().crumb() != helpTitle {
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
			return tea.Quit
		}
		a.back()
		return nil
	case "t":
		return a.setMode(a.mode.Next())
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
	var notes []string
	if blanks := placeholders(c.text); len(blanks) > 0 {
		notes = append(notes, "Fill in "+strings.Join(blanks, ", ")+".")
	}
	if c.warn != "" {
		return a.warn("%s", strings.Join(append([]string{"Copied. Caution: " + c.warn}, notes...), " "))
	}
	return a.say("%s", strings.Join(append([]string{"Copied."}, notes...), " "))
}
