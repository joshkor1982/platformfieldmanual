package library

import (
	"strings"
	"testing"
)

// Whatever is typed, a search must not crash, must give the same answer
// twice, and must keep its results in order of score.
func FuzzSearch(f *testing.F) {
	for _, seed := range []string{
		"", " ", "restart a deployment", "kubectl rolout restart", "image won't pull", "port 8080", "a", "--", "<pod>", "$(rm -rf /)",
		"日本語", "'", "’’’", "k8s", "helm up", "HELM UPGRADE --install", "kubectl rollout status deployment/web", "echo <word>", strings.Repeat("pod ", 50), "disk\tfull\n", "\x00", "CRASHLOOPBACKOFF", "can't cannot wont",
	} {
		f.Add(seed)
	}
	lib, err := Load()
	if err != nil {
		f.Fatal(err)
	}
	f.Fuzz(func(t *testing.T, query string) {
		if len(query) > 300 {
			t.Skip()
		}
		hits, fixed := lib.Search(query)
		again, _ := lib.Search(query)
		if len(hits) != len(again) {
			t.Fatalf("%q found %d, then %d", query, len(hits), len(again))
		}
		if len(hits) > mostResults {
			t.Fatalf("%q found %d, more than %d", query, len(hits), mostResults)
		}
		for i, h := range hits {
			if h.id() != again[i].id() {
				t.Fatalf("%q: result %d changed between two searches", query, i)
			}
			if i > 0 && h.score > hits[i-1].score {
				t.Fatalf("%q: result %d scores above the one before it", query, i)
			}
			if h.Tool == nil && h.Command == nil && h.Section == nil {
				t.Fatalf("%q: result %d is nothing", query, i)
			}
		}
		for _, w := range fixed {
			if w == "" {
				t.Fatalf("%q was corrected to an empty word", query)
			}
		}
		// The same text typed into a command box: a suggestion continues it,
		// adds something, and fits on one line.
		if c, rest := lib.Complete(query, lib.Manual("helm"), lib.Everyday()[:3]); c != nil {
			if rest == "" || !strings.HasSuffix(c.Cmd, rest) || !strings.EqualFold(query+rest, c.Cmd) || strings.ContainsAny(c.Cmd, "\n\r") {
				t.Fatalf("%q completed to %q with %q", query, c.Cmd, rest)
			}
		}
		// And as a line that ran: the next command is never the same line.
		for _, failed := range []bool{false, true} {
			if next, _ := lib.Next(nil, query, failed); next != nil && next.Cmd == strings.TrimSpace(query) {
				t.Fatalf("%q suggests itself", query)
			}
		}
	})
}

// Stemming and the typing-slip check take any word without crashing, and a
// stem is never longer than its word.
func FuzzWords(f *testing.F) {
	for _, seed := range []string{"", "a", "pods", "running", "stopped", "classes", "status", "ies", "sses", "éé", "ing", "ed", "xes"} {
		f.Add(seed, "pod")
	}
	f.Fuzz(func(t *testing.T, a, b string) {
		if len(a) > 64 || len(b) > 64 {
			t.Skip()
		}
		if s := stem(a); len(s) > len(a) {
			t.Fatalf("stem(%q) is the longer %q", a, s)
		}
		if near(a, b) != near(b, a) {
			t.Fatalf("near(%q, %q) depends on the order", a, b)
		}
		if near(a, a) {
			t.Fatalf("%q is a slip of itself", a)
		}
		Words(a)
		phrase(a)
	})
}
