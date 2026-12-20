package ui

import (
	"testing"
	"time"
)

// Typing must feel instant everywhere, above all when the words are not there.
// A key takes a few milliseconds; the limit leaves room for a busy machine.
func TestTypingIsFast(t *testing.T) {
	if testing.Short() {
		t.Skip("the race detector makes everything slow")
	}
	const limit = 150 * time.Millisecond
	longest := ""
	a := begin(t, Options{})
	a.lib.Warm()
	for size, m := 0, 0; m < len(a.lib.Manuals); m++ {
		if n := len(a.lib.Manuals[m].Body); n > size {
			size, longest = n, a.lib.Manuals[m].Slug
		}
	}
	for name, setup := range map[string][]string{
		"start": {"0"}, "manuals": {}, "commands": {"2"}, "all commands": {"2", "a"}, "shelves": {"3"}, "problems": {"4"}, "tools": {"5"},
		"longest manual": {":", longest, "enter"}, "search results": {"s", "pod", "enter"},
	} {
		for _, query := range []string{"delete the pod", "zz qq nothing like this", "e"} {
			a := begin(t, Options{})
			a.lib.Warm() // as Init does in the background
			press(a, setup...)
			keys := []string{"/"}
			for _, r := range query {
				keys = append(keys, string(r))
			}
			slowest, key := time.Duration(0), ""
			for _, k := range append(keys, "backspace", "enter", "n", "esc") {
				began := time.Now()
				press(a, k)
				a.render()
				if took := time.Since(began); took > slowest {
					slowest, key = took, k
				}
			}
			t.Logf("%-15s %-25q slowest key %q %v", name, query, key, slowest.Round(100*time.Microsecond))
			if slowest > limit {
				t.Errorf("%s, %q: key %q took %v", name, query, key, slowest)
			}
		}
	}
}

// Grey suggestions are looked up on every key and drawn with every frame, in
// the search box and in the command box, so they must not slow typing.
func TestSuggestionsAreFast(t *testing.T) {
	if testing.Short() {
		t.Skip("the race detector makes everything slow")
	}
	const limit = 150 * time.Millisecond
	for name, open := range map[string][]string{"search": {"s"}, "command box": {"R"}, "go to": {":", "run "}} {
		for _, line := range []string{"helm upgrade --install web", "kubectl rollout status deployment/web", "zz qq nothing like this"} {
			a := begin(t, Options{})
			a.lib.Warm()
			press(a, open...)
			slowest, total, at := time.Duration(0), time.Duration(0), ""
			for _, r := range line {
				began := time.Now()
				press(a, string(r))
				a.render()
				took := time.Since(began)
				total += took
				if took > slowest {
					slowest, at = took, string(r)
				}
			}
			t.Logf("%-11s %-40q slowest key %q %v, mean %v", name, line, at, slowest.Round(10*time.Microsecond), (total / time.Duration(len(line))).Round(10*time.Microsecond))
			if slowest > limit {
				t.Errorf("%s, %q: key %q took %v", name, line, at, slowest)
			}
		}
	}
}
