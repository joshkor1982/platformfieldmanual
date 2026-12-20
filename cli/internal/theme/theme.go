// Package theme carries the Platform Field Manual site's two color schemes into
// the terminal. The values are the tokens in src/styles/pro.css.
package theme

import (
	"fmt"
	"image/color"

	"charm.land/lipgloss/v2"
)

// Mode is which scheme to show. Auto follows the terminal's background.
type Mode string

// The three modes, the same three the site's switch offers.
const (
	Auto  Mode = "auto"
	Light Mode = "light"
	Dark  Mode = "dark"
)

// ParseMode reads a mode name.
func ParseMode(s string) (Mode, error) {
	switch m := Mode(s); m {
	case Auto, Light, Dark:
		return m, nil
	}
	return Auto, fmt.Errorf("unknown theme %q: use light, dark or auto", s)
}

// Next cycles light, dark, auto.
func (m Mode) Next() Mode {
	switch m {
	case Light:
		return Dark
	case Dark:
		return Auto
	default:
		return Light
	}
}

type palette struct {
	page, raised, selected, line, body, strong, muted, accent, rule, lit string

	ghost string // suggested text: quieter than muted, still 4.5 to 1 on page and code

	logo [len(Logo)]string // from top to bottom
}

var (
	light = palette{
		page: "#ffffff", raised: "#f3f0eb", selected: "#e9e4dd", line: "#dcd5cc",
		body: "#14181d", strong: "#0a1017", muted: "#4d4a46",
		accent: "#9b1c1c", rule: "#b8453f", lit: "#c62a20", ghost: "#6b6966",
		logo: [...]string{"#0a1017", "#0a1017", "#c62a20", "#9b1c1c", "#6e1414"},
	}
	dark = palette{
		page: "#101827", raised: "#182235", selected: "#2a3750", line: "#42506a",
		body: "#d9d2c7", strong: "#e6dfd3", muted: "#b9b2a8",
		accent: "#ec5a48", rule: "#ec5a48", lit: "#ff7b6b", ghost: "#9c9a96",
		logo: [...]string{"#e6dfd3", "#e6dfd3", "#ec5a48", "#c62a20", "#9b1c1c"},
	}
)

// Theme is a ready set of styles. Every style sets its own background, so the
// page color covers the terminal's whatever that is.
type Theme struct {
	Logo [len(Logo)]lipgloss.Style // one for each line

	Dark bool

	Body, Strong, Muted, Accent, Rule, Line   lipgloss.Style
	Heading, Title, Italic, Link              lipgloss.Style
	Code, CodeBlock, CodeMuted, CodePrompt    lipgloss.Style
	Callout, Caution, Key, Match              lipgloss.Style
	Selected, SelectedMuted, SelectedMark     lipgloss.Style
	SelectedCode, Crumb, CrumbActive, Suggest lipgloss.Style

	// SuggestCode is suggested text inside a command, on the code background.
	SuggestCode lipgloss.Style
}

// New builds the styles for one scheme.
func New(isDark bool) Theme {
	p := light
	if isDark {
		p = dark
	}
	on := func(fg, bg string) lipgloss.Style {
		return lipgloss.NewStyle().Foreground(hex(fg)).Background(hex(bg))
	}
	selectedAccent := p.accent
	if isDark {
		selectedAccent = p.lit
	}
	return Theme{
		Dark:          isDark,
		Logo:          logoStyles(p),
		Body:          on(p.body, p.page),
		Strong:        on(p.strong, p.page).Bold(true),
		Muted:         on(p.muted, p.page),
		Accent:        on(p.accent, p.page),
		Rule:          on(p.rule, p.page),
		Line:          on(p.line, p.page),
		Heading:       on(p.accent, p.page).Bold(true),
		Title:         on(p.strong, p.page).Bold(true),
		Italic:        on(p.body, p.page).Italic(true),
		Link:          on(p.accent, p.page).Underline(true),
		Code:          on(p.strong, p.raised),
		CodeBlock:     on(p.body, p.raised),
		CodeMuted:     on(p.muted, p.raised),
		CodePrompt:    on(p.accent, p.raised).Bold(true),
		Callout:       on(p.accent, p.page).Bold(true),
		Caution:       on(p.lit, p.page).Bold(true),
		Key:           on(p.strong, p.selected).Bold(true),
		Match:         on(p.rule, p.page).Bold(true).Reverse(true), // reverse video keeps the cursor visible with NO_COLOR
		Selected:      on(p.strong, p.selected).Bold(true),
		SelectedMuted: on(p.body, p.selected),
		SelectedMark:  on(selectedAccent, p.selected).Bold(true),
		SelectedCode:  on(p.strong, p.selected),
		Crumb:         on(p.muted, p.raised),
		CrumbActive:   on("#ffffff", "#b8453f").Bold(true),
		Suggest:       on(p.ghost, p.page),
		SuggestCode:   on(p.ghost, p.raised),
	}
}

func hex(s string) color.Color { return lipgloss.Color(s) }
