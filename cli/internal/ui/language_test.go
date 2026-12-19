// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"errors"
	"slices"
	"strings"
	"testing"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

func TestSwitchLanguages(t *testing.T) {
	var saved []locale.Language
	a := launch(t, Options{SaveLanguage: func(lang locale.Language) error {
		saved = append(saved, lang)
		return nil
	}})
	press(a, ":", "k8s", "enter", "tab")
	manual := a.top().(*reader)
	first, pick := manual.first, manual.pick
	press(a, ":", "lang j", "tab", "enter")
	if !strings.Contains(ansi.Strip(a.render()), "Kubernetes（英語）") || a.top() != manual || manual.first != first || manual.pick != pick {
		t.Error("switching languages lost the reader position or its English label")
	}
	press(a, "?", "?")
	if len(a.stack) != 4 || !strings.Contains(ansi.Strip(a.render()), "検索と移動") {
		t.Fatal("missing Japanese help or repeated ? opened it twice")
	}
	press(a, "L", "home", "enter")
	if !strings.Contains(ansi.Strip(a.render()), "Find Things") || crumbs(a) != "Start > Manuals > Kubernetes > Help" {
		t.Error("language switch did not update open help and breadcrumbs")
	}
	press(a, ":lang bad", "enter")
	if !a.flash.bad || !slices.Equal(saved, []locale.Language{locale.Japanese, locale.English}) {
		t.Errorf("wrong language choice persisted: %v", saved)
	}
	a.opts.SaveLanguage = func(locale.Language) error { return errors.New("read only") }
	press(a, ":lang ja", "enter")
	if a.opts.Language != locale.Japanese || !a.flash.bad || !strings.Contains(a.flash.text, "read only") {
		t.Fatal("could not use the requested language after a save failure")
	}
}

func TestJapaneseSearch(t *testing.T) {
	for _, c := range []struct{ key, query, english string }{
		{"s", "ディスク容量不足", "disk full"},
		{"2/", "デプロイを再起動", "restart a deployment"},
		{"4/", "イメージを取得できない", "image will not pull"},
	} {
		a := launch(t, Options{Language: locale.Japanese})
		english := launch(t, Options{})
		press(a, c.key, c.query)
		press(english, c.key, c.english)
		got, want := a.top().(*table), english.top().(*table)
		if got.q != c.query || len(got.shown) == 0 || len(got.shown) != len(want.shown) || !slices.Equal(got.shown[0].cells, want.shown[0].cells) {
			t.Errorf("%s matched %d entries, expected %d and the same first result", got.q, len(got.shown), len(want.shown))
		}
	}
	a := launch(t, Options{Language: locale.Japanese, Search: "Pod　のログ"})
	if a.top().query() != "Pod のログ" || len(a.top().(*table).shown) == 0 {
		t.Fatal("missing matches for an ideographic space on startup")
	}
	press(a, "/", "backspace", "グ", "enter")
	if a.top().query() != "Pod のログ" || len(a.top().(*table).shown) == 0 {
		t.Fatal("editing a double-width query changed it")
	}
}

func TestJapaneseLayout(t *testing.T) {
	for _, mode := range []theme.Mode{theme.Light, theme.Dark} {
		a := launch(t, Options{Language: locale.Japanese, Mode: mode})
		for _, keys := range [][]string{{"0"}, {"1"}, {"2", "a"}, {"3"}, {"4"}, {"5"}, {"1", "enter"}, {"/", "platform", "enter"}, {"?"}, {"0", "s", "ディスク容量不足", "enter"}, {"0", "s", "日本語"}} {
			press(a, keys...)
			for _, size := range [][2]int{{40, 11}, {80, 24}} {
				a.Update(tea.WindowSizeMsg{Width: size[0], Height: size[1]})
				lines := strings.Split(ansi.Strip(a.render()), "\n")
				if len(lines) != size[1] {
					t.Fatalf("%v at %v has %d lines", keys, size, len(lines))
				}
				for _, line := range lines {
					if ansi.StringWidth(line) != size[0] {
						t.Errorf("%v at %v: broken row %q", keys, size, line)
					}
				}
				if size[0] >= 80 && !a.prompt.active() {
					header := strings.Join(lines[:a.headerHeight()], "\n")
					for _, h := range a.top().hints() {
						if !strings.Contains(header, locale.Japanese.Text(h.does)) {
							t.Errorf("%s hiding %s in %q", crumbs(a), h.does, header)
						}
					}
				}
			}
		}
	}
}

func TestJapaneseReview(t *testing.T) {
	a := launch(t, Options{Language: locale.Japanese})
	r := newRunner("echo <name>", "Example", "This runs a downloaded script. Check its source and contents before running it.")
	r.dir = "/" + strings.Repeat("data/", 12)
	a.push(r)
	press(a, "日本語", "enter")
	body := ansi.Strip(a.render())
	for _, want := range []string{"echo 日本語", "作業ディレクトリ", "ダウンロードしたスクリプト", "注意"} {
		if !strings.Contains(body, want) {
			t.Fatalf("review missing %q", want)
		}
	}
	press(a, "enter", "はい", "enter")
	if !r.atYes() || r.running || !a.flash.bad || !strings.Contains(a.flash.text, "yes") {
		t.Fatal("confirmation must still require literal yes")
	}
	press(a, "backspace", "backspace")
	a.Update(tea.PasteMsg{Content: "yes"})
	if r.yes != "" || !a.flash.bad || !strings.Contains(a.flash.text, "手入力") {
		t.Fatal("accepted a pasted confirmation")
	}
	press(a, "yes")
	a.Update(tea.WindowSizeMsg{Width: 40, Height: 11})
	press(a, "enter")
	if r.running || !a.flash.bad {
		t.Fatal("ran without room to review the translated warning")
	}
	a.Update(tea.WindowSizeMsg{Width: 100, Height: 30})
	press(a, "enter")
	if !r.running || string(r.line) != "echo 日本語" {
		t.Fatal("lost the reviewed command")
	}
}

func TestLanguagePicker(t *testing.T) {
	var saved []locale.Language
	a := launch(t, Options{Language: locale.English, SaveLanguage: func(lang locale.Language) error { saved = append(saved, lang); return nil }})
	press(a, "L", "down", "esc")
	if len(saved) != 0 || len(a.stack) != 1 {
		t.Fatal("cancelling the picker changed settings")
	}
	press(a, "L", "/", "Español", "enter", "enter")
	if a.opts.Language != "es" || len(saved) != 1 || len(a.stack) != 1 {
		t.Fatalf("language picker failed: %v", saved)
	}
	press(a, ":lang", "enter", "/", "हिन्दी", "enter", "enter")
	if a.opts.Language != "hi" {
		t.Fatalf("Hindi missing in picker, saved %v", saved)
	}
}

func TestCatalogLayouts(t *testing.T) {
	if testing.Short() {
		t.Skip("full rendering pass")
	}
	for _, lang := range locale.Languages() {
		a := launch(t, Options{Language: lang})
		for _, keys := range [][]string{{"0"}, {"L"}, {"esc", "?"}, {"1", "enter", "/", "platform", "enter"}, {"2"}, {"4"}, {"5"}} {
			press(a, keys...)
			for _, size := range [][2]int{{40, 11}, {80, 24}} {
				a.Update(tea.WindowSizeMsg{Width: size[0], Height: size[1]})
				lines := strings.Split(ansi.Strip(a.render()), "\n")
				if len(lines) != size[1] {
					t.Fatalf("%s %v height %d", lang, keys, len(lines))
				}
				for _, line := range lines {
					if ansi.StringWidth(line) != size[0] {
						t.Errorf("%s %v width %d: %q", lang, keys, size[0], line)
					}
				}
				if size[0] == 80 {
					header := strings.Join(lines[:a.headerHeight()], "\n")
					for _, h := range a.top().hints() {
						if !strings.Contains(header, lang.Text(h.does)) {
							t.Errorf("%s %v missing %q in %q", lang, keys, h.does, header)
						}
					}
				}
			}
		}
	}
}

// A long translated name, such as "Ferramentas", keeps a gap before its
// description on the start screen.
func TestStartNamesKeepTheirGap(t *testing.T) {
	for _, lang := range locale.Languages() {
		a := launch(t, Options{Language: lang})
		for _, size := range [][2]int{{80, 24}, {140, 40}} {
			a.Update(tea.WindowSizeMsg{Width: size[0], Height: size[1]})
			text := ansi.Strip(a.render())
			for _, c := range a.stack[0].(*start).choices {
				if name := lang.Text(c.name); !strings.Contains(text, " "+c.key+"   "+name+"  ") {
					t.Errorf("%s %dx%d: %q runs into its description", lang, size[0], size[1], name)
				}
			}
		}
	}
}
