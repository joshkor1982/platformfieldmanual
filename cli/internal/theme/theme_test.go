package theme

import (
	"image/color"
	"math"
	"testing"

	"charm.land/lipgloss/v2"
)

// Text needs a contrast of 4.5 to 1, the WCAG AA level, on every background it
// is drawn on.
func TestContrast(t *testing.T) {
	for name, theme := range map[string]Theme{"light": New(false), "dark": New(true)} {
		for what, style := range map[string]lipgloss.Style{
			"body": theme.Body, "muted": theme.Muted, "accent": theme.Accent, "caution": theme.Caution,
			"code": theme.Code, "muted code": theme.CodeMuted, "code prompt": theme.CodePrompt,
			"selected match": theme.SelectedMark, "selected": theme.Selected, "selected detail": theme.SelectedMuted,
			"match": theme.Match, "crumb": theme.CrumbActive, "key": theme.Key, "suggestion": theme.Suggest,
			"suggestion in code": theme.SuggestCode,
		} {
			a, b := luminance(style.GetForeground()), luminance(style.GetBackground())
			if ratio := (max(a, b) + 0.05) / (min(a, b) + 0.05); ratio < 4.5 {
				t.Errorf("%s %s: contrast is %.2f", name, what, ratio)
			}
		}
	}
}

// The cursor and find highlights are drawn as a background. Reverse video
// keeps them visible when NO_COLOR removes every color.
func TestCursorWithoutColor(t *testing.T) {
	for name, theme := range map[string]Theme{"light": New(false), "dark": New(true)} {
		if !theme.Match.GetReverse() {
			t.Errorf("%s: the cursor disappears without color", name)
		}
	}
}

func luminance(c color.Color) float64 {
	r, g, b, _ := c.RGBA()
	part := func(v uint32) float64 {
		x := float64(v) / 0xffff
		if x <= 0.04045 {
			return x / 12.92
		}
		return math.Pow((x+0.055)/1.055, 2.4)
	}
	return 0.2126*part(r) + 0.7152*part(g) + 0.0722*part(b)
}

func TestModes(t *testing.T) {
	for _, name := range []string{"light", "dark", "auto"} {
		if m, err := ParseMode(name); err != nil || string(m) != name {
			t.Errorf("%s: %v, %v", name, m, err)
		}
	}
	for _, name := range []string{"", "Light", "blue", "dark "} {
		if m, err := ParseMode(name); err == nil || m != Auto {
			t.Errorf("%q: %v, %v", name, m, err)
		}
	}
	// t goes round all three and comes back.
	seen := map[Mode]bool{}
	m := Light
	for range 3 {
		seen[m] = true
		m = m.Next()
	}
	if len(seen) != 3 || m != Light {
		t.Errorf("Next visits %v and ends on %s", seen, m)
	}
}

// Every style paints its own background, so nothing of the terminal's own
// color shows through, and light and dark differ.
func TestEveryStyleHasABackground(t *testing.T) {
	light, dark := New(false), New(true)
	if light.Dark || !dark.Dark {
		t.Error("Dark is not set from the scheme")
	}
	for name, th := range map[string]Theme{"light": light, "dark": dark} {
		for what, s := range map[string]interface{ GetBackground() color.Color }{
			"body": th.Body, "strong": th.Strong, "muted": th.Muted, "accent": th.Accent, "rule": th.Rule, "line": th.Line,
			"heading": th.Heading, "code": th.Code, "code block": th.CodeBlock, "key": th.Key, "match": th.Match,
			"selected": th.Selected, "crumb": th.Crumb, "suggest": th.Suggest, "suggest code": th.SuggestCode, "logo": th.Logo[0],
		} {
			if _, _, _, a := s.GetBackground().RGBA(); a == 0 {
				t.Errorf("%s %s has no background", name, what)
			}
		}
	}
	if light.Body.GetBackground() == dark.Body.GetBackground() {
		t.Error("light and dark have the same page color")
	}
	for i, line := range Logo {
		if n := len([]rune(line)); n != LogoWidth {
			t.Errorf("logo line %d is %d wide, not %d", i, n, LogoWidth)
		}
	}
}

// A suggestion is grey: further from the page than nothing, nearer to it than
// what the reader typed, so it never reads as typed text.
func TestSuggestionIsQuieterThanText(t *testing.T) {
	for name, th := range map[string]Theme{"light": New(false), "dark": New(true)} {
		page := luminance(th.Body.GetBackground())
		gap := func(s lipgloss.Style) float64 { return math.Abs(luminance(s.GetForeground()) - page) }
		if gap(th.Suggest) >= gap(th.Body) || gap(th.Suggest) >= gap(th.Muted) {
			t.Errorf("%s: a suggestion stands out as much as text", name)
		}
		if th.Suggest.GetBold() || th.SuggestCode.GetBold() {
			t.Errorf("%s: a suggestion is bold like typed text", name)
		}
	}
}
