package ui

import _ "embed"

const helpTitle = "Help"

//go:embed help.md
var helpText string

func newHelp() *reader { return &reader{name: helpTitle, body: helpText, pick: -1} }
