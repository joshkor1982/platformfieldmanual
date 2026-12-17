package theme

import (
	"image/color"
	"math"
	"testing"
)

// Text needs a contrast of 4.5 to 1, the WCAG AA level, on every background it
// is drawn on.
func TestContrast(t *testing.T) {
	for name, p := range map[string]palette{"light": light, "dark": dark} {
		for _, c := range []struct{ what, fg, bg string }{
			{"body", p.body, p.page}, {"muted", p.muted, p.page}, {"accent", p.accent, p.page}, {"caution", p.lit, p.page},
			{"code", p.body, p.raised}, {"muted code", p.muted, p.raised}, {"code prompt", p.accent, p.raised},
			{"selected", p.strong, p.selected}, {"selected detail", p.body, p.selected},
			{"match", p.page, p.rule}, {"crumb", "#ffffff", "#b8453f"},
		} {
			a, b := luminance(hex(c.fg)), luminance(hex(c.bg))
			if ratio := (max(a, b) + 0.05) / (min(a, b) + 0.05); ratio < 4.5 {
				t.Errorf("%s %s: contrast is %.2f", name, c.what, ratio)
			}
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
