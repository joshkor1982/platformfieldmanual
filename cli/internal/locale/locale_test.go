package locale

import (
	"reflect"
	"regexp"
	"testing"
)

func TestLanguagePrecedence(t *testing.T) {
	for _, test := range []struct {
		all, messages, lang string
		flag, saved, want   Language
	}{
		{"", "", "", "", "", English},
		{"", "", "ja_JP.UTF-8", "", "", Japanese},
		{"", "en_US", "ja-JP", "", "", English},
		{"JA-jp", "en", "", "", "", Japanese},
		{"C.UTF-8", "ja", "ja", "", "", English},
		{"fr_FR", "", "ja", "", "", "fr"},
		{"pt_BR.UTF-8", "", "", "", "", "pt"},
		{"hi_IN", "", "", "", "", "hi"},
		{"xx", "", "ja", "", "", English},
		{"en", "", "", "", Japanese, Japanese},
		{"ja", "", "", English, Japanese, English},
		{"en", "", "", Japanese, English, Japanese},
	} {
		t.Setenv("LC_ALL", test.all)
		t.Setenv("LC_MESSAGES", test.messages)
		t.Setenv("LANG", test.lang)
		if got := Resolve(test.flag, test.saved); got != test.want {
			t.Errorf("%+v: got %q", test, got)
		}
	}
}

func TestExplicitLanguage(t *testing.T) {
	for _, invalid := range []string{"", "ja-JPP", "--json", "xx", "ja\n", "en-", "en-12"} {
		if _, err := Parse(invalid); err == nil {
			t.Errorf("accepted %q", invalid)
		}
	}
	if lang, err := Parse("JA"); err != nil || lang != Japanese {
		t.Fatalf("got %q, %v", lang, err)
	}
}

func TestMessageFormats(t *testing.T) {
	// Missing or changed substitutions can hide a warning or a path.
	directive := regexp.MustCompile(`%[-+0-9.]*[a-zA-Z%]`)
	for lang, catalog := range catalogs {
		for key, message := range catalog.Messages {
			if message == "" || lang.Text(key) != message || English.Text(key) != key {
				t.Errorf("missing or conflicting translation for %q", key)
			}
			if !reflect.DeepEqual(directive.FindAllString(key, -1), directive.FindAllString(message, -1)) {
				t.Errorf("different format specifiers: %q, %q", key, message)
			}
		}
	}
	if Japanese.Text("outside the catalog") != "outside the catalog" {
		t.Fatal("missing English fallback")
	}
}

func TestSearchPhrases(t *testing.T) {
	if Japanese.Query(" Pod　のログ ") != "pod logs" {
		t.Fatal("unexpected mapping for Japanese text with spaces")
	}
	for original, translated := range catalogs[Japanese].Queries {
		if Japanese.Query(original) != translated || English.Query(original) != original {
			t.Errorf("unexpected mapping for %q", original)
		}
	}
	for _, query := range []string{"echo ディスク容量不足", "kubectl get pods", "日本語のメモ", "  x y  "} {
		if Japanese.Query(query) != query {
			t.Errorf("changed an unrecognized phrase %q", query)
		}
	}
}

func TestCautionsKeepTheirSource(t *testing.T) {
	for source, translation := range catalogs[Japanese].Cautions {
		if label, text := English.Caution(source); label != "Caution: " || text != source {
			t.Errorf("changed original warning %q", source)
		}
		if label, text := Japanese.Caution(source); label != "注意 " || text == "" || text != translation {
			t.Errorf("lost translation for %q", source)
		}
		revised := source + " Revised."
		if label, text := Japanese.Caution(revised); label != "注意（英語） " || text != revised {
			t.Errorf("reused a stale translation for %q", source)
		}
	}
}

func TestCatalogs(t *testing.T) {
	for _, code := range []string{"ru", "fa", "zh", "ru_RU", "fa-IR", "zh-CN", "ku", "tg"} {
		if _, err := Parse(code); err == nil {
			t.Errorf("unexpected locale %q", code)
		}
	}
	for _, lang := range Languages() {
		if lang == English {
			continue
		}
		c := catalogs[lang]
		ref := catalogs[Japanese]
		if lang.Core() {
			ref = catalogs["it"]
		}
		if len(ref.Messages) == 0 || len(c.Messages) != len(ref.Messages) || len(c.Cautions) != len(ref.Cautions) {
			t.Errorf("incomplete %s catalog", lang)
		}
		for key := range ref.Messages {
			if c.Messages[key] == "" {
				t.Errorf("%s missing %q", lang, key)
			}
		}
		for warning := range ref.Cautions {
			if _, text := lang.Caution(warning); text == warning || text == "" {
				t.Errorf("%s missing warning %q", lang, warning)
			}
		}
		if len(lang.Examples()) < 5 {
			t.Errorf("%s needs more local search phrases", lang)
		}
		for phrase, want := range c.Queries {
			if got := lang.Query(phrase); got != want {
				t.Errorf("%s %q = %q, want %q", lang, phrase, got, want)
			}
		}
		if lang.Query("echo test") != "echo test" {
			t.Errorf("%s rewrote a shell command", lang)
		}
	}
}
