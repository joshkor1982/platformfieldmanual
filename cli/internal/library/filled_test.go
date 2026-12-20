// SPDX-License-Identifier: Apache-2.0

package library

import "testing"

// A value typed where a command has a blank does not end the suggestion: the
// rest of the command is offered once a space follows the value.
func TestCompleteAfterAFilledBlank(t *testing.T) {
	lib := load(t)
	for typed, want := range map[string]string{
		"kubectl logs web-1 ":    "kubectl logs web-1 -f --tail=100",
		"helm status web ":       "helm status web -n <namespace>",
		"helm status web -n pr":  "", // still typing a value
		"kubectl logs web-1":     "", // no space yet: the value may not be finished
		"nosuchtool run thing ":  "",
		"helm rollback web 3 -n": "helm rollback web 3 -n <namespace> --wait=watcher --timeout 10m",
	} {
		c, rest := lib.Complete(typed, lib.Manual(firstWordManual(typed)), nil)
		got := ""
		if c != nil {
			got = c.Cmd
			if typed+rest != c.Cmd {
				t.Errorf("%q: typed plus %q is not the command %q", typed, rest, c.Cmd)
			}
			if c.curated() {
				t.Errorf("%q: returned the library's own entry, which must not be changed", typed)
			}
		}
		if got != want {
			t.Errorf("%q: got %q, want %q", typed, got, want)
		}
	}
}

func firstWordManual(typed string) string {
	if len(typed) > 4 && typed[:4] == "helm" {
		return "helm"
	}
	return "kubernetes"
}
