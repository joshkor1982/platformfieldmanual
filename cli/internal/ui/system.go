package ui

import (
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"slices"
	"strings"

	tea "charm.land/bubbletea/v2"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
)

type copied struct {
	text, warn string
	err        error
}

var blank = regexp.MustCompile(`<[A-Za-z][\w.-]*>`)

// placeholders lists the <blanks> a command still needs filled in.
func placeholders(cmd string) []string {
	var out []string
	for _, b := range blank.FindAllString(cmd, -1) {
		if strings.Contains(cmd, "</"+b[1:]) {
			continue // an XML or HTML tag, not a blank
		}
		if !slices.Contains(out, b) {
			out = append(out, b)
		}
	}
	return out
}

// clipboardTool names the program that sets this machine's clipboard. Over SSH
// there is none: the clipboard that matters is on the other end.
func clipboardTool(goos string, env func(string) string, has func(string) bool) []string {
	if env("SSH_TTY") != "" || env("SSH_CONNECTION") != "" {
		return nil
	}
	switch {
	case goos == "darwin":
		return []string{"pbcopy"}
	case goos == "windows":
		return []string{"clip.exe"}
	case env("WAYLAND_DISPLAY") != "" && has("wl-copy"):
		return []string{"wl-copy"}
	case env("DISPLAY") != "" && has("xclip"):
		return []string{"xclip", "-selection", "clipboard"}
	case env("DISPLAY") != "" && has("xsel"):
		return []string{"xsel", "--clipboard", "--input"}
	}
	return nil
}

func installed(name string) bool {
	_, err := exec.LookPath(name)
	return err == nil
}

// programs remembers what is installed, as the tools list asks on every key.
var programs = map[string]bool{}

// thisComputer is what the tools list picks install commands for.
var thisComputer = library.Machine{OS: runtime.GOOS, Arch: runtime.GOARCH, Has: func(name string) bool {
	has, known := programs[name]
	if !known {
		has = installed(name)
		programs[name] = has
	}
	return has
}}

// copyText uses the system clipboard, or asks the terminal to set it.
func copyText(text, warn string) tea.Cmd {
	tool := clipboardTool(runtime.GOOS, os.Getenv, installed)
	if tool == nil {
		return tea.Batch(tea.SetClipboard(text), func() tea.Msg { return copied{text: text, warn: warn} })
	}
	return func() tea.Msg {
		cmd := exec.Command(tool[0], tool[1:]...) //nolint:gosec // Only a fixed platform clipboard tool and fixed arguments.
		cmd.Stdin = strings.NewReader(text)
		return copied{text, warn, cmd.Run()}
	}
}
