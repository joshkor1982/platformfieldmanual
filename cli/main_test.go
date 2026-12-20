package main

import (
	"encoding/json"
	"errors"
	"io"
	"slices"
	"strings"
	"testing"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/config"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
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
		{[]string{"contents", "helm"}, "Failure Modes and Fixes"},
		{[]string{"show", "k8s", "--section", "pod stuck terminating"}, "--grace-period=0 --force"},
		{[]string{"problems", "image", "will", "not", "pull"}, "Image Will Not Pull"},
		{[]string{"tools", "kubectx"}, "$ brew install kubectx"},
		{[]string{"show", "kubectx"}, "First Commands"},
		{[]string{"search", "pod"}, "Add --all to print them"},
	} {
		var out strings.Builder
		if err := run(append([]string{"--lang=en"}, c.args...), &out); err != nil || !strings.Contains(out.String(), c.want) {
			t.Errorf("pfm %v: %v, no %q in %d bytes", c.args, err, c.want, out.Len())
		}
		if strings.Contains(out.String(), "\x1b") {
			t.Errorf("pfm %v printed terminal codes", c.args)
		}
	}
}

// A script reading a truncated result must not see a successful exit.
func TestClosedOutput(t *testing.T) {
	lib, err := library.Load()
	if err != nil {
		t.Fatal(err)
	}
	r, w := io.Pipe()
	if err := r.Close(); err != nil {
		t.Fatal(err)
	}
	for output, err := range map[string]error{
		"languages": printLanguages(w),
		"list":      printList(w, lib, options{}),
		"contents":  printContents(w, lib, "helm", options{}),
		"search":    printHits(w, lib, "pod", "search", options{}),
		"json":      printHits(w, lib, "pod", "commands", options{json: true}),
	} {
		if !errors.Is(err, io.ErrClosedPipe) {
			t.Errorf("%s returned %v after the reader closed", output, err)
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

func isolatedSettings(t *testing.T) {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	t.Setenv("XDG_CONFIG_HOME", dir)
	t.Setenv("AppData", dir)
}

func TestThemeIsRemembered(t *testing.T) {
	isolatedSettings(t)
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

func TestOptionScope(t *testing.T) {
	for _, args := range [][]string{
		{"show", "helm", "--section"}, {"show", "helm", "--section", "  "},
		{"show", "helm", "--section="}, {"show", "helm", "--section", "--json"},
		{"search", " "}, {"list", "unwanted"}, {"list", "--all"},
		{"commands", "pod", "--section", "logs"}, {"--json", "kubernetes"}, {"--json", "licenses"},
		{"--bad\x1b[2J"}, {"--lang"}, {"--lang="}, {"--lang", "--json"}, {"--lang", "xx"},
	} {
		var out strings.Builder
		err := run(args, &out)
		if err == nil || errors.Is(err, errNoMatch) || strings.Contains(err.Error(), "\x1b") || out.Len() > 0 {
			t.Errorf("pfm %q should report a usage error without printing data, got %q", args, err)
		}
	}
	o, err := parse([]string{"--theme=light", "commands", "--json", "--", "--help", "--all", "--lang=ja"}, locale.English)
	if err != nil || o.mode == nil || *o.mode != theme.Light || !o.json || o.all || o.lang != locale.English || strings.Join(o.words, " ") != "commands --help --all --lang=ja" {
		t.Errorf("option terminator changed the search: %+v (%v)", o, err)
	}
}

func TestInterleavedOptions(t *testing.T) {
	tests := []struct {
		args, words []string
		section     string
	}{
		{[]string{"show", "--section=--force", "helm"}, []string{"show", "helm"}, "--force"},
		{[]string{"show", "helm", "--section", "Failure Modes and Fixes"}, []string{"show", "helm"}, "Failure Modes and Fixes"},
		{[]string{"commands", "get", "--watch", "--all=false"}, []string{"commands", "get", "--watch", "--all=false"}, ""},
		{[]string{"--help", "--lang=en", "--version"}, []string{"version"}, ""},
		{[]string{"--version", "--help"}, []string{"help"}, ""},
	}
	for _, tt := range tests {
		args := slices.Concat(tt.args, []string{"--theme", "dark", "--lang=ja"})
		o, err := parse(args, locale.English)
		if err != nil || !slices.Equal(o.words, tt.words) || o.section != tt.section ||
			o.mode == nil || *o.mode != theme.Dark || o.lang != locale.Japanese {
			t.Errorf("parse(%q) = %+v, %v", args, o, err)
		}
	}
}

func TestToolOutputKeepsInstallWarnings(t *testing.T) {
	var jsonOut, plain strings.Builder
	if err := run([]string{"tools", "--json"}, &jsonOut); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"tools", "--lang=en"}, &plain); err != nil {
		t.Fatal(err)
	}
	var tools []toolJSON
	if err := json.Unmarshal([]byte(jsonOut.String()), &tools); err != nil {
		t.Fatal(err)
	}
	warned := 0
	for _, tool := range tools {
		for _, install := range tool.Install {
			if install.Caution == "" {
				continue
			}
			warned++
			if !strings.Contains(plain.String(), "Caution: "+install.Caution+"\n    $ "+strings.ReplaceAll(install.Command, "\n", "\n    ")) {
				t.Errorf("%s: text output lost the warning for %s", tool.Tool, install.For)
			}
		}
	}
	if warned == 0 {
		t.Fatal("no cautions found in tool JSON")
	}
}

func TestLanguageSelection(t *testing.T) {
	isolatedSettings(t)
	t.Setenv("LC_ALL", "ja_JP.UTF-8")
	check := func(want string, args ...string) {
		t.Helper()
		var out strings.Builder
		if err := run(args, &out); err != nil || !strings.Contains(out.String(), want) || strings.Contains(out.String(), "%!") {
			t.Errorf("pfm %v: want %q, got %q (%v)", args, want, out.String(), err)
		}
	}
	check("オフラインで閲覧", "--help")
	if err := config.Save(config.Config{Theme: theme.Dark, Language: locale.English}); err != nil {
		t.Fatal(err)
	}
	check("Browse offline", "--help")
	check("オフラインで閲覧", "--help", "--lang=ja")
	check("マニュアル", "--lang", "ja", "--version")
	check("Browse offline", "--help")
	if err := run([]string{"--lang", "ja", "search"}, &strings.Builder{}); err == nil || !strings.Contains(err.Error(), "検索語") {
		t.Errorf("missing localized error: %v", err)
	}
}

func TestSessionFlagsAreNotSaved(t *testing.T) {
	isolatedSettings(t)
	light := theme.Light
	saved := config.Config{Theme: theme.Dark, Language: locale.English}
	session := options{mode: &light, lang: locale.Japanese}
	opts := preferences(session, saved)
	if opts.Mode != light || opts.Language != locale.Japanese {
		t.Fatal("session overrides missing")
	}
	if err := opts.SaveMode(theme.Auto); err != nil {
		t.Fatal(err)
	}
	if got, err := config.Load(); err != nil || got.Theme != theme.Auto || got.Language != saved.Language {
		t.Errorf("theme change saved --lang: %+v (%v)", got, err)
	}
	if err := opts.SaveLanguage(locale.Japanese); err != nil {
		t.Fatal(err)
	}
	if got, err := config.Load(); err != nil || got.Theme != theme.Auto || got.Language != locale.Japanese {
		t.Errorf("language change lost theme: %+v (%v)", got, err)
	}
	opts = preferences(session, saved)
	if err := opts.SaveLanguage(locale.Japanese); err != nil {
		t.Fatal(err)
	}
	if got, err := config.Load(); err != nil || got.Theme != saved.Theme || got.Language != locale.Japanese {
		t.Errorf("language change saved --theme: %+v (%v)", got, err)
	}
}

func TestJapaneseSearchAndWarnings(t *testing.T) {
	var en, ja, plain strings.Builder
	if err := run([]string{"--lang=en", "commands", "restart", "a", "deployment", "--json"}, &en); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"commands", "デプロイを再起動", "--lang=ja", "--json"}, &ja); err != nil {
		t.Fatal(err)
	}
	if en.String() != ja.String() || !strings.Contains(ja.String(), "kubectl rollout restart") {
		t.Fatal("localized search changed JSON or lost the restart command")
	}
	if err := run([]string{"--lang=ja", "tools"}, &plain); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(plain.String(), "注意 ダウンロードしたスクリプトを実行します") {
		t.Fatal("missing translated installer warning")
	}
}

func TestUntranslatedWarningKeepsItsCommand(t *testing.T) {
	var b strings.Builder
	cmd := &library.Command{Cmd: "echo '<test>'", Warn: "Example source warning."}
	printCommand(&b, cmd, "  ", locale.Japanese)
	if got, want := b.String(), "  注意（英語） Example source warning.\n  $ echo '<test>'\n"; got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}

func TestLanguageListAndExamples(t *testing.T) {
	var list strings.Builder
	if err := run([]string{"languages"}, &list); err != nil {
		t.Fatal(err)
	}
	for _, code := range locale.Languages() {
		if !strings.Contains(list.String(), code.Name()+"\n") {
			t.Errorf("%s missing from pfm languages", code)
		}
		var b strings.Builder
		if err := run([]string{"--lang", string(code), "--help"}, &b); err != nil || !strings.Contains(b.String(), code.Text("Browse offline")) || strings.Contains(b.String(), "%!") {
			t.Errorf("%s has invalid help: %v", code, err)
		}
	}
	for _, tc := range []struct{ code, query string }{
		{"de", "Festplatte voll"}, {"fr", "disque plein"}, {"es-AR", "disco lleno"}, {"pt-BR", "disco cheio"}, {"hi-IN", "डिस्क भर गई"}, {"it", "disco pieno"},
	} {
		lang, err := locale.Parse(tc.code)
		if err != nil || lang.Query(tc.query) != "disk full" {
			t.Errorf("%s: wrong mapping for %q", tc.code, tc.query)
		}
	}
}

// The suggestions switch is saved with the other settings, and NO_COLOR
// moves suggestions out of the line being typed.
func TestSuggestionsPreference(t *testing.T) {
	isolatedSettings(t)
	t.Setenv("NO_COLOR", "")
	opts := preferences(options{lang: locale.English}, config.Config{Theme: theme.Dark})
	if opts.HideSuggestions || opts.NoColor {
		t.Fatalf("suggestions start hidden or without color: %+v", opts)
	}
	if err := opts.SaveSuggestions(false); err != nil {
		t.Fatal(err)
	}
	got, err := config.Load()
	if err != nil || got.SuggestionsOn() || got.Theme != theme.Dark {
		t.Fatalf("off switch not saved with the theme: %+v (%v)", got, err)
	}
	t.Setenv("NO_COLOR", "1")
	if opts = preferences(options{lang: locale.English}, got); !opts.HideSuggestions || !opts.NoColor {
		t.Fatalf("saved switch or NO_COLOR ignored: %+v", opts)
	}
}
