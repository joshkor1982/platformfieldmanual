package ui

import (
	"testing"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// Picking a command on a tool's page must give that command's name and caution.
func TestToolCommandsMatchTheirPage(t *testing.T) {
	a := begin(t, Options{})
	for _, tool := range a.lib.Tools() {
		shown := markdown.Render(tool.Body, 80, theme.New(true)).Commands
		if len(shown) != len(tool.More) {
			t.Errorf("%s: the page has %d commands, the list %d", tool.Label, len(shown), len(tool.More))
			continue
		}
		for i, c := range shown {
			if c.Text != tool.More[i].Cmd {
				t.Errorf("%s: %q is listed as %q", tool.Label, c.Text, tool.More[i].Cmd)
			}
		}
	}
}

// Installing goes through the same check as any other command.
func TestInstallAsksFirst(t *testing.T) {
	a := begin(t, Options{})
	was := thisComputer
	defer func() { thisComputer = was }()
	thisComputer.OS, thisComputer.Has = "linux", func(p string) bool { return p == "apt" }
	press(a, "5", "/", "kubectx", "enter", "r")
	r, ok := a.top().(*runner)
	if !ok || r.filled() != "sudo apt install kubectx" {
		t.Fatalf("r opened %s", a.top().crumb())
	}
	thisComputer.Has = func(string) bool { return false }
	press(a, "esc", "5", "/", "kubectx", "enter", "r")
	if _, ok := a.top().(*runner); ok || !a.flash.bad {
		t.Error("offered an install command that cannot work here")
	}
}
