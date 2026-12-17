package main

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/config"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

func TestPrinting(t *testing.T) {
	for _, c := range []struct {
		args []string
		want string
	}{
		{[]string{"--help"}, "pfm search <words>"},
		{[]string{"version"}, "manuals"},
		{[]string{"list"}, "kubernetes "},
		{[]string{"licenses"}, "charm.land/bubbletea/v2"},
		{[]string{"search", "force", "delete", "pod"}, "Caution:"},
		{[]string{"commands", "helm", "rollback"}, "$ helm rollback"},
		{[]string{"show", "AWS", "CLI"}, "AWS CLI Field Manual"},
		{[]string{"contents", "helm"}, "When It Breaks"},
		{[]string{"show", "k8s", "--section", "pod stuck terminating"}, "--grace-period=0 --force"},
		{[]string{"problems", "image", "will", "not", "pull"}, "Image Will Not Pull"},
		{[]string{"tools", "kubectx"}, "$ brew install kubectx"},
		{[]string{"show", "kubectx"}, "First Commands"},
		{[]string{"search", "pod"}, "Add --all to print them"},
	} {
		var out strings.Builder
		if err := run(c.args, &out); err != nil || !strings.Contains(out.String(), c.want) {
			t.Errorf("pfm %v: %v, no %q in %d bytes", c.args, err, c.want, out.Len())
		}
		if strings.Contains(out.String(), "\x1b") {
			t.Errorf("pfm %v printed terminal codes", c.args)
		}
	}
}

func TestMistakesAreExplained(t *testing.T) {
	for _, args := range [][]string{{"--nope"}, {"--theme"}, {"--theme", "blue"}, {"search"}, {"show"}, {"show", "nonsense"}, {"show", "helm", "--section", "nonsense"}, {"contents"}, {}} {
		if err := run(args, &strings.Builder{}); err == nil {
			t.Errorf("pfm %v succeeded", args)
		}
	}
	if err := run([]string{"search", "zzzqqq"}, &strings.Builder{}); !errors.Is(err, errNoMatch) {
		t.Errorf("no match gave %v", err)
	}
}

func TestJSON(t *testing.T) {
	for _, args := range [][]string{{"list"}, {"contents", "helm"}, {"search", "pod"}, {"commands", "force", "delete", "pod"}, {"show", "helm"}} {
		var out strings.Builder
		if err := run(append(args, "--json"), &out); err != nil || !json.Valid([]byte(out.String())) {
			t.Errorf("pfm %v --json: %v, valid JSON: %v", args, err, json.Valid([]byte(out.String())))
		}
	}
	var out strings.Builder
	if err := run([]string{"commands", "force", "delete", "pod", "--json"}, &out); err != nil {
		t.Fatal(err)
	}
	var hits []hitJSON
	if err := json.Unmarshal([]byte(out.String()), &hits); err != nil {
		t.Fatal(err)
	}
	if h := hits[0]; h.Manual != "kubernetes" || h.Caution == "" || !strings.Contains(h.Command, "<pod>") {
		t.Errorf("first hit lost its manual, caution or command: %+v", h)
	}
}

func TestASectionIsOnlyThatSection(t *testing.T) {
	var out strings.Builder
	if err := run([]string{"show", "kubernetes", "--section", "Pod Stuck Terminating"}, &out); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(out.String(), "Rollout Never Finishes") || out.Len() > 6000 {
		t.Errorf("printed more than the section: %d bytes", out.Len())
	}
}

func TestThemeIsRemembered(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	t.Setenv("XDG_CONFIG_HOME", dir)
	t.Setenv("AppData", dir)
	if c, err := config.Load(); err != nil || c.Theme != theme.Auto {
		t.Errorf("first run: %v, %v", c, err)
	}
	if err := config.Save(config.Config{Theme: theme.Light}); err != nil {
		t.Fatal(err)
	}
	if c, err := config.Load(); err != nil || c.Theme != theme.Light {
		t.Errorf("after saving: %v, %v", c, err)
	}
}
