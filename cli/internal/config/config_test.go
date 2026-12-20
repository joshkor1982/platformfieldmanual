// SPDX-License-Identifier: Apache-2.0

package config

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

func TestRecoverBrokenSettings(t *testing.T) {
	dir := home(t)
	file, err := path()
	if err != nil {
		t.Fatal(err)
	}
	rel, err := filepath.Rel(dir, file)
	if err != nil || !filepath.IsLocal(rel) {
		t.Fatalf("unexpected config path %q: %v", file, err)
	}
	if err := os.MkdirAll(filepath.Dir(file), 0700); err != nil {
		t.Fatal(err)
	}
	for _, raw := range []string{"{", `{"theme":7}`, `{"theme":"blue"}`, `{"theme":"dark","language":"xx"}`} {
		if err := os.WriteFile(file, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := Load(); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
	for _, mode := range []theme.Mode{theme.Light, theme.Dark, theme.Auto} {
		if err := Save(Config{Theme: mode, Language: "ja"}); err != nil {
			t.Fatal(err)
		}
		if got, err := Load(); err != nil || got.Theme != mode || got.Language != "ja" {
			t.Errorf("got %+v (%v)", got, err)
		}
	}
	entries, err := os.ReadDir(filepath.Dir(file))
	if err != nil || len(entries) != 1 || entries[0].Name() != "config.json" {
		t.Fatalf("left temporary files: %v (%v)", entries, err)
	}
	if info, err := os.Stat(file); err != nil || runtime.GOOS != "windows" && info.Mode().Perm()&0077 != 0 {
		t.Errorf("config file must be private: %v (%v)", info, err)
	}
}

// home points every system's settings directory at an empty one.
func home(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	t.Setenv("XDG_CONFIG_HOME", dir)
	t.Setenv("AppData", dir)
	return dir
}

func settingsFile(t *testing.T) string {
	t.Helper()
	file, err := path()
	if err != nil {
		t.Fatal(err)
	}
	return file
}

func TestNoFileMeansTheDefaults(t *testing.T) {
	home(t)
	if c, err := Load(); err != nil || c.Theme != theme.Auto {
		t.Errorf("got %+v, %v", c, err)
	}
}

func TestSettingsArePrivate(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows does not use these permission bits")
	}
	home(t)
	if err := Save(Config{Theme: theme.Dark}); err != nil {
		t.Fatal(err)
	}
	file := settingsFile(t)
	for _, name := range []string{file, filepath.Dir(file)} {
		info, err := os.Stat(name)
		if err != nil {
			t.Fatal(err)
		}
		if info.Mode().Perm()&0o007 != 0 {
			t.Errorf("%s is open to every user: %v", name, info.Mode().Perm())
		}
	}
}

// Settings another version wrote, with a key this one does not know, still load.
func TestUnknownKeysAreIgnored(t *testing.T) {
	home(t)
	file := settingsFile(t)
	if err := os.MkdirAll(filepath.Dir(file), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(`{"theme": "light", "later": true}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if c, err := Load(); err != nil || c.Theme != theme.Light {
		t.Errorf("got %+v, %v", c, err)
	}
}

func TestSaveSaysWhenItCannot(t *testing.T) {
	dir := home(t)
	// A file where the settings directory should be.
	blocker := filepath.Dir(settingsFile(t))
	if err := os.MkdirAll(filepath.Dir(blocker), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(blocker, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := Save(Config{Theme: theme.Dark}); err == nil {
		t.Errorf("saved under a file in %s", dir)
	}
}

// Suggestions are on unless the file turns them off, and the choice is kept.
func TestSuggestionsSetting(t *testing.T) {
	home(t)
	if c, err := Load(); err != nil || !c.SuggestionsOn() {
		t.Fatalf("suggestions are off by default: %+v (%v)", c, err)
	}
	off := false
	if err := Save(Config{Theme: theme.Dark, Suggestions: &off}); err != nil {
		t.Fatal(err)
	}
	if c, err := Load(); err != nil || c.SuggestionsOn() || c.Theme != theme.Dark {
		t.Fatalf("lost the off switch: %+v (%v)", c, err)
	}
	file, err := path()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(`{"theme":"light","suggestions":true}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if c, err := Load(); err != nil || !c.SuggestionsOn() {
		t.Fatalf("suggestions true reads as off: %+v (%v)", c, err)
	}
	if err := os.WriteFile(file, []byte(`{"theme":"light","suggestions":"no"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(); err == nil {
		t.Fatal("accepted a setting that is not true or false")
	}
}
