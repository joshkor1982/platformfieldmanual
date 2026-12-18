// SPDX-License-Identifier: Apache-2.0

package main

import (
	"slices"
	"strings"
	"testing"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
)

func FuzzParse(f *testing.F) {
	for _, seed := range []string{
		"", "search pod", "--theme", "--theme=dark kubernetes", "--theme light",
		"--section", "--section=a b", "--section=--force", "-- --json",
		"--json --all show helm", "-h", "-v", "--nope", "show --nope", "=", "--=",
		"--lang", "--lang=ja ディスク容量不足", "--help --lang pt-BR", "--lang hi खोज",
		"search pod pod --all", "--theme=\xff", "--section --json",
	} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, line string) {
		args := strings.Fields(line)
		o, err := parse(args, locale.English)
		if err == nil && !slices.Equal(o.words, []string{"help"}) && !slices.Equal(o.words, []string{"version"}) {
			// Parsed words are a subsequence of argv, even with repeated words.
			rest := args
			for _, word := range o.words {
				i := slices.Index(rest, word)
				if i < 0 {
					t.Fatalf("parse(%q) introduced or reordered a word: %q", args, o.words)
				}
				rest = rest[i+1:]
			}
		}

		// After --, every argument must survive verbatim, including flags.
		literal := append([]string{"--lang=ja", "--json", "--"}, args...)
		o, err = parse(literal, locale.English)
		if err != nil || !slices.Equal(o.words, args) || o.lang != locale.Japanese ||
			!o.json || o.all || o.mode != nil || o.section != "" {
			t.Fatalf("literal arguments %q became %+v (%v)", args, o, err)
		}
	})
}
