package theme

import "charm.land/lipgloss/v2"

// Logo is the site's logo. Each line has its own color, from Theme.Logo.
// Only full and half blocks, which every terminal font has.
var Logo = [5]string{
	"▄▄▄▄    ▄▄▄▄▄▄▄ ▄▄▄▄▄▄▄ ▄▄▄▄▄▄▄        ",
	" ▀███▄  ███ ███ ███ ███ ██ █ ██        ",
	"   ████ ███▄███ ███▄▄   ██ ▀ ██        ",
	" ▄███▀  ███     ███     ███ ███ ▄▄▄▄▄▄▄",
	"▀▀▀▀    ▀▀▀     ▀▀▀     ▀▀▀ ▀▀▀ ▀▀▀▀▀▀▀",
}

// LogoWidth is how many characters wide the logo is.
const LogoWidth = 39

// logoStyles fade the logo from the ink color to a deep red.
func logoStyles(p palette) (styles [len(Logo)]lipgloss.Style) {
	for i, color := range p.logo {
		styles[i] = lipgloss.NewStyle().Foreground(hex(color)).Background(hex(p.page))
	}
	return styles
}
