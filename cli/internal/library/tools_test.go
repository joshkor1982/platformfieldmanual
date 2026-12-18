package library

import (
	"path"
	"slices"
	"strings"
	"testing"
)

func TestToolPages(t *testing.T) {
	lib := load(t)
	for _, tool := range lib.Tools() {
		if tool.About == "" || len(tool.Sections) < 3 || len(tool.More) == 0 {
			t.Errorf("%s: missing a description, sections or commands", tool.Label)
		}
		if m := lib.Manual(tool.Label); m != nil && m.Slug == tool.Slug {
			t.Logf("%s is also a manual, which :%s opens", tool.Label, tool.Slug)
		}
	}
}

func TestInstallSuitsTheMachine(t *testing.T) {
	lib := load(t)
	machine := func(os, arch, programs string) Machine {
		return Machine{os, arch, func(p string) bool { return slices.Contains(strings.Fields(programs), p) }}
	}
	for _, c := range []struct {
		tool string
		on   Machine
		want string // "" means nothing fits
	}{
		{"kubectx", machine("darwin", "arm64", "brew kubectl"), "brew install kubectx"},
		{"kubectx", machine("linux", "amd64", "apt kubectl"), "sudo apt install kubectx"},
		{"kubectx", machine("linux", "arm64", "pacman"), "sudo pacman -S kubectx"},
		{"kubectx", machine("linux", "amd64", ""), ""},
		{"kubectx", machine("linux", "amd64", "kubectl"), ""},
		{"kubectx", machine("linux", "amd64", "kubectl kubectl-krew"), "kubectl krew install ctx"},
		{"kubectx", machine("plan9", "amd64", "brew"), ""},
	} {
		got := ""
		if i := lib.Tool(c.tool).Install(c.on); i != nil {
			got = i.Cmd
		}
		if got != c.want {
			t.Errorf("%s on %s: %q, want %q", c.tool, c.on.OS, got, c.want)
		}
	}
	// No machine may be offered a command meant for another.
	everything := func(string) bool { return true }
	for os, foreign := range map[string]string{"darwin": "apt |pacman|dnf|choco|winget|scoop|linux_|linux-", "linux": "choco|winget|scoop|cask|darwin", "windows": "apt |brew|pacman|dnf"} {
		for _, tool := range lib.Tools() {
			i := tool.Install(Machine{os, "arm64", everything})
			if i == nil {
				continue
			}
			for _, bad := range strings.Split(foreign, "|") {
				if strings.Contains(strings.ToLower(i.Cmd), bad) {
					t.Errorf("%s on %s: %q", tool.Label, os, i.Cmd)
				}
			}
		}
	}
}

// Downloaded scripts can come from the tool list, search or a manual.
// Check the packed commands independently of the Python recipe matcher.
func TestScriptInstallersCarryCautions(t *testing.T) {
	lib := load(t)
	for _, m := range slices.Concat(lib.Tools(), lib.Manuals) {
		for _, c := range slices.Concat(m.Commands, m.More) {
			if c.Warn == "" && pipesToShell(c.Cmd) {
				t.Errorf("%s: missing caution on %q", m.Slug, c.Cmd)
			}
		}
	}
}

func pipesToShell(cmd string) bool {
	for _, part := range strings.Split(strings.ToLower(cmd), "|")[1:] {
		for _, word := range strings.Fields(part) {
			if word == "sudo" || word == "env" || strings.HasPrefix(word, "-") || strings.Contains(word, "=") {
				continue
			}
			switch path.Base(word) {
			case "sh", "bash", "zsh", "iex", "invoke-expression":
				return true
			}
			break
		}
	}
	return false
}
