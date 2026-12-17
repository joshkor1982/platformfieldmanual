package library

import (
	"regexp"
	"slices"
	"strings"
)

// Tools are the site's Cool Resources that a terminal can use. Each is a short
// page, held as a manual so that it reads, copies and runs like one.
func (l *Library) Tools() []*Manual { return l.ToolPages }

// Tool finds a tool by name.
func (l *Library) Tool(name string) *Manual {
	for _, t := range l.ToolPages {
		if key(t.Label) == key(name) {
			return t
		}
	}
	return nil
}

// FilterTools keeps the tools that match every word, best first. An empty
// query keeps them all in order.
func FilterTools(list []*Manual, q string) []*Manual {
	words := Words(q)
	if len(words) == 0 {
		return list
	}
	return ranked(list, func(t *Manual) int { return newFields(t.Label, t.About, t.ShelfTitle).score(words) })
}

// Machine is what decides which install command suits a computer.
type Machine struct {
	OS, Arch string // as Go names them
	Has      func(program string) bool
}

// Install picks a tool's install command for a machine, or nil when none fits.
// Package managers come first, then scripts, then containers and clusters.
func (m *Manual) Install(on Machine) *Command {
	var best *Command
	least := 3
	for _, c := range m.More {
		if c.Section != "Install" || !on.suits(c) {
			continue
		}
		rank := 0
		switch label := strings.ToLower(c.Label); {
		case strings.Contains(label, "container"), strings.Contains(label, "kubernetes"):
			rank = 2
		case c.Warn != "", strings.Contains(label, "source"):
			rank = 1
		}
		if rank < least {
			best, least = c, rank
		}
	}
	return best
}

var (
	systems = map[string]*regexp.Regexp{
		"darwin":  regexp.MustCompile(`macos|darwin|apple`),
		"linux":   regexp.MustCompile(`linux|debian|ubuntu|fedora|rpm|\.deb\b|all platforms`),
		"windows": regexp.MustCompile(`windows|\.exe\b|\birm\b`),
	}
	chips = map[string]*regexp.Regexp{
		"amd64": regexp.MustCompile(`amd64|x86_64|x64`),
		"arm64": regexp.MustCompile(`arm64|aarch64`),
	}
	between = regexp.MustCompile(`&&|\|\||[|;]`)
)

// suits reports whether a command is meant for this machine and the programs
// it starts are here.
func (on Machine) suits(c *Command) bool {
	label, cmd := strings.ToLower(c.Label), strings.ToLower(c.Cmd)
	if !allows(systems, on.OS, label) || !anyOf(systems, label) && !allows(systems, on.OS, cmd) || !allows(chips, on.Arch, cmd) {
		return false
	}
	if strings.Contains(cmd, "kubectl krew") && !on.Has("kubectl-krew") {
		return false // krew is a plugin, so kubectl alone is not enough
	}
	for i, part := range between.Split(c.Cmd, -1) {
		words := slices.DeleteFunc(strings.Fields(part), func(w string) bool { return w == "sudo" || strings.Contains(w, "=") })
		if len(words) == 0 {
			continue
		}
		if program := words[0]; (i == 0 || managers[program]) && !on.Has(program) {
			return false
		}
	}
	return true
}

var managers = set("brew apt apt-get dnf yum pacman snap flatpak nix-shell cargo go npm npx pip pip3 pipx uv uvx helm kubectl docker choco scoop winget make cmake")

// allows reports whether text names this kind of machine, or names none.
func allows(kinds map[string]*regexp.Regexp, kind, text string) bool {
	re := kinds[kind]
	return re != nil && re.MatchString(text) || !anyOf(kinds, text)
}

func anyOf(kinds map[string]*regexp.Regexp, text string) bool {
	for _, re := range kinds {
		if re.MatchString(text) {
			return true
		}
	}
	return false
}
