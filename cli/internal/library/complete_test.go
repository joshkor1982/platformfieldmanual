// SPDX-License-Identifier: Apache-2.0

package library

import (
	"maps"
	"strings"
	"testing"
	"time"
)

// small is a library of two manuals, so ranking and the next command can be
// checked without depending on the size or order of the real one.
func small(t testing.TB) *Library {
	t.Helper()
	cmd := func(topic, text string) *Command { return &Command{Label: text, Cmd: text, Topic: topic} }
	lib := &Library{Shelves: []Shelf{{Key: "s", Title: "Shelf"}}, Manuals: []*Manual{
		{Slug: "helm", Label: "Helm", Shelf: "s", Commands: []*Command{
			cmd("Install", "helm upgrade --install <release> <repo>/<chart>"),
			cmd("Install", "helm upgrade --install <release> <repo>/<chart> --dry-run"),
			cmd("Releases", "helm status <release> -n <namespace>"),
			cmd("Releases", "helm history <release> -n <namespace>"),
			cmd("Releases", "helm rollback <release> <revision>"),
		}},
		{Slug: "other", Label: "Other", Shelf: "s", Commands: []*Command{
			cmd("Charts", "helm upgrade web ./chart"),
			cmd("Echo", "echo one"),
			cmd("Echo", "echo one\necho two"),
			cmd("Echo", "echo <word>  twice"),
			cmd("Echo", "echo <word> <word>"),
		}},
	}}
	lib.index()
	return lib
}

func TestCompleteRanking(t *testing.T) {
	lib := small(t)
	helm, other := lib.Manuals[0], lib.Manuals[1]
	dry := helm.Commands[1]
	for name, c := range map[string]struct {
		typed  string
		prefer *Manual
		used   []*Command
		want   string // the whole command, or "" for none
	}{
		"library order":               {"helm up", nil, nil, "helm upgrade --install <release> <repo>/<chart>"},
		"the manual the reader is in": {"helm up", other, nil, "helm upgrade web ./chart"},
		"used this session":           {"helm up", nil, []*Command{dry}, dry.Cmd},
		"the manual before the used":  {"helm up", other, []*Command{dry}, "helm upgrade web ./chart"},
		"newest use first":            {"helm up", nil, []*Command{dry, helm.Commands[0]}, helm.Commands[0].Cmd},
		"any case":                    {"HELM ST", nil, nil, "helm status <release> -n <namespace>"},
		"never what is typed":         {"helm upgrade web ./chart", other, nil, ""},
		"one letter is not enough":    {"h", nil, nil, ""},
		"spaces are not letters":      {" h ", nil, nil, ""},
		"one line only":               {"echo one", nil, nil, ""},
		"no match":                    {"kubectl", nil, nil, ""},
		"blanks are text":             {"helm status <rel", nil, nil, "helm status <release> -n <namespace>"},
	} {
		got, rest := lib.Complete(c.typed, c.prefer, c.used)
		switch {
		case c.want == "" && got != nil:
			t.Errorf("%s: suggested %q", name, got.Cmd)
		case c.want == "":
		case got == nil || got.Cmd != c.want:
			t.Errorf("%s: got %v, want %q", name, got, c.want)
		case !strings.EqualFold(c.typed+rest, got.Cmd) || rest == "":
			t.Errorf("%s: %q and %q do not make %q", name, c.typed, rest, got.Cmd)
		}
	}
	// The rest keeps the command's own spelling.
	if _, rest := lib.Complete("HELM ST", nil, nil); rest != "atus <release> -n <namespace>" {
		t.Errorf("rest is %q", rest)
	}
}

func TestFill(t *testing.T) {
	for _, c := range []struct {
		template, line string
		want           map[string]string
	}{
		{"helm status <release> -n <namespace>", "helm status web -n prod", map[string]string{"<release>": "web", "<namespace>": "prod"}},
		{"kubectl rollout status deployment/<name>", "kubectl rollout status deployment/api", map[string]string{"<name>": "api"}},
		{"echo <word> <word>", "echo a a", map[string]string{"<word>": "a"}},
		{"echo <word> <word>", "echo a b", nil},                 // one blank, two values
		{"helm status <release>", "helm status web extra", nil}, // more than was made
		{"helm status <release>", "helm history web", nil},
		{"echo <a.b> (x)", "echo v (x)", map[string]string{"<a.b>": "v"}}, // literal text is not a pattern
		{"echo <config></config>", "echo <config></config>", map[string]string{}},
		{"ls -la", "ls -la", map[string]string{}},
		{"ls -la", "ls", nil},
	} {
		got, ok := Fill(c.template, c.line)
		if ok != (c.want != nil) || ok && !maps.Equal(got, c.want) {
			t.Errorf("Fill(%q, %q) = %v, %v", c.template, c.line, got, ok)
		}
	}
	if got := Blanks("x <pod> <a-b.c> <pod> <<EOF\n<config><name></name></config>"); strings.Join(got, " ") != "<pod> <a-b.c>" {
		t.Errorf("Blanks: %v", got)
	}
}

func TestMatch(t *testing.T) {
	lib := small(t)
	if c, v := lib.Match("  helm status web -n prod "); c == nil || c.Cmd != "helm status <release> -n <namespace>" || v["<release>"] != "web" {
		t.Errorf("got %v %v", c, v)
	}
	if c, _ := lib.Match("helm upgrade web ./chart"); c == nil || c.Manual.Slug != "other" {
		t.Errorf("an exact line should match itself: %v", c)
	}
	if c, _ := lib.Match("rm -rf /"); c != nil {
		t.Errorf("matched %q", c.Cmd)
	}
}

func TestNext(t *testing.T) {
	lib := small(t)
	helm := lib.Manuals[0].Commands
	for name, c := range map[string]struct {
		ran    *Command
		line   string
		failed bool
		want   string
		values map[string]string
	}{
		"the next in its topic":                         {helm[2], "helm status web -n prod", false, helm[3].Cmd, map[string]string{"<release>": "web", "<namespace>": "prod"}},
		"after an upgrade":                              {helm[0], "helm upgrade --install web repo/app", false, helm[2].Cmd, map[string]string{"<release>": "web", "<repo>": "repo", "<chart>": "app"}},
		"after a failed one":                            {helm[0], "helm upgrade --install web repo/app", true, helm[3].Cmd, nil},
		"then a rollback":                               {helm[3], "helm history web -n prod", false, helm[4].Cmd, nil},
		"after a rollback":                              {helm[4], "helm rollback web 3", false, helm[2].Cmd, map[string]string{"<release>": "web", "<revision>": "3"}},
		"a rollback that fails":                         {helm[4], "helm rollback web 3", true, helm[3].Cmd, nil},
		"a dry run changes nothing, and ends its topic": {helm[1], "helm upgrade --install web repo/app --dry-run", false, "", nil},
		"typed by hand, found in the library":           {nil, "helm   status web -n prod", false, helm[3].Cmd, map[string]string{"<release>": "web"}},
		"typed by hand, only the rule fits":             {nil, "helm upgrade web ./other", false, helm[2].Cmd, map[string]string{}},
		"a word that only starts the same":              {nil, "helm upgraded web", false, "", nil},
		"nothing known":                                 {nil, "ls -la", false, "", nil},
		"the last of a topic":                           {lib.Manuals[1].Commands[0], "helm upgrade web ./chart", false, helm[2].Cmd, nil},
		"the next would be multiline":                   {lib.Manuals[1].Commands[1], "echo one", false, "", nil},
	} {
		got, values := lib.Next(c.ran, c.line, c.failed)
		switch {
		case c.want == "" && got != nil:
			t.Errorf("%s: suggested %q", name, got.Cmd)
		case c.want == "":
		case got == nil || got.Cmd != c.want:
			t.Errorf("%s: got %v, want %q", name, got, c.want)
		}
		for k, v := range c.values {
			if values[k] != v {
				t.Errorf("%s: %s is %q, want %q", name, k, values[k], v)
			}
		}
	}
}

// A rule whose target is not in the library is left out, and the usual
// answer stands. The longest rule that fits wins.
func TestNextRulesAreData(t *testing.T) {
	saved := nextRules
	t.Cleanup(func() { nextRules = saved })
	nextRules = []NextRule{
		{After: "helm status", Success: "helm nothing-like-this", Failure: "helm history"},
		{After: "helm", Success: "helm rollback"},
	}
	lib := small(t)
	helm := lib.Manuals[0].Commands
	if missing := lib.MissingNext(); len(missing) != 1 || !strings.Contains(missing[0], "nothing-like-this") {
		t.Errorf("missing: %v", missing)
	}
	if got, _ := lib.Next(helm[2], "helm status web -n prod", false); got != helm[3] {
		t.Errorf("a missing target should leave the next in the topic, got %v", got)
	}
	if got, _ := lib.Next(helm[2], "helm status web -n prod", true); got != helm[3] {
		t.Errorf("failure rule: got %v", got)
	}
	if got, _ := lib.Next(nil, "helm version", false); got != helm[4] {
		t.Errorf("a shorter rule should still fit: %v", got)
	}
}

// Every seed should point at a command the library has. Missing seeds are
// skipped at run time; this lists them so the table can be fixed.
func TestNextRulesExist(t *testing.T) {
	lib := load(t)
	missing := lib.MissingNext()
	for _, m := range missing {
		t.Logf("the library has no command for the rule %s", m)
	}
	if len(missing) == 2*len(nextRules) {
		t.Fatal("no rule found any of its commands")
	}
	for _, r := range lib.rules() {
		for _, c := range []*Command{r.success, r.failure} {
			if c != nil && (!c.curated() || !oneLine(c.Cmd)) {
				t.Errorf("rule %q leads to %q, which is not a one-line curated command", r.After, c.Cmd)
			}
		}
	}
}

// Completion runs on every key, over the whole library.
func TestCompleteIsFast(t *testing.T) {
	if testing.Short() {
		t.Skip("the race detector makes everything slow")
	}
	lib := load(t)
	const limit = 5 * time.Millisecond
	for _, line := range []string{"kubectl rollout status deployment/web", "zz qq nothing like this at all", "helm upgrade --install web"} {
		for i := range len(line) {
			// The best of three: one pause on a shared machine is not slow code.
			best := time.Hour
			for range 3 {
				began := time.Now()
				lib.Complete(line[:i+1], lib.Manual("kubernetes"), lib.Everyday()[:10])
				best = min(best, time.Since(began))
			}
			if best > limit {
				t.Errorf("%q took %v", line[:i+1], best)
			}
		}
	}
}

func BenchmarkComplete(b *testing.B) {
	lib, err := Load()
	if err != nil {
		b.Fatal(err)
	}
	for _, typed := range []string{"helm up", "kubectl rollout status deployment/", "zz qq nothing"} {
		b.Run(typed, func(b *testing.B) {
			for b.Loop() {
				lib.Complete(typed, lib.Manual("helm"), nil)
			}
		})
	}
}
