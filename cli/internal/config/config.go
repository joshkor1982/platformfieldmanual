// Package config keeps the few choices pfm remembers between runs.
package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// Config is the saved settings.
type Config struct {
	Theme    theme.Mode      `json:"theme"`
	Language locale.Language `json:"language,omitempty"`
	// Suggestions turns off grey suggestions when false. They are on when
	// the setting is missing, so older files keep the default.
	Suggestions *bool `json:"suggestions,omitempty"`
}

// SuggestionsOn reports whether grey suggestions are shown.
func (c Config) SuggestionsOn() bool { return c.Suggestions == nil || *c.Suggestions }

func path() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "pfm", "config.json"), nil
}

// Load reads the settings. A missing file means the defaults.
func Load() (Config, error) {
	c := Config{Theme: theme.Auto}
	file, err := path()
	if err != nil {
		return c, err
	}
	raw, err := os.ReadFile(filepath.Clean(file))
	if errors.Is(err, fs.ErrNotExist) {
		return c, nil
	}
	if err != nil {
		return c, err
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return c, fmt.Errorf("%s: %w", file, err)
	}
	c.Theme, err = theme.ParseMode(string(c.Theme))
	if err == nil && c.Language != "" {
		c.Language, err = locale.Parse(string(c.Language))
	}
	return c, err
}

// Save writes the settings through a temporary file, so a crash cannot leave
// half of one.
func Save(c Config) error {
	file, err := path()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(file), "config-*.json")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name()) //nolint:errcheck // gone already after the rename
	if _, err := tmp.Write(append(raw, '\n')); err != nil {
		return errors.Join(err, tmp.Close())
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), file)
}
