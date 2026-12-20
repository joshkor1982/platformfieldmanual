package library

import (
	"slices"
	"strings"
	"unicode"
)

// filler words carry no meaning in a search such as "how do i restart a pod".
var filler = set(`a an and are at be by can cannot cant did do does doesnt dont for from get got has have
	how i im in into is isnt it its me my not of on or our so some that the their them then there this to
	was we were what whats when where which who why will with wont would you your please want need should
	way make via`)

// alike are words people swap for each other. Each is tried, a little weaker
// than the word that was typed.
var alike = groups(
	"delete remove rm uninstall", "certificate cert tls x509", "expire expiry expiration expiring notafter",
	"namespace ns", "kubernetes k8s kubectl", "directory folder dir", "list show ls", "log logs journal",
	"undo revert rollback", "cleanup clean prune reclaim", "switch change select apart", "broken fail failing failure",
	"resolve lookup", "password credential secret", "repository repo", "configuration config",
	"authentication auth login signin", "connect connection", "copy cp upload", "create add new",
	"running status", "squash autosquash fixup", "old unused untagged dangling stale", "restart reload", "find search", "big large larger largest", "tunnel forward", "systemd systemctl", "service unit", "account profile subscription",
	"start run boot", "slow latency", "full space", "postgres postgresql", "image images", "lock locked", "crash crashloop crashloopbackoff",
)

// joined are phrases people type as several words and manuals write as one.
var joined = strings.NewReplacer("clean up", "cleanup", "set up", "setup", "log in", "login", "sign in", "login",
	"back up", "backup", "roll back", "rollback", "start up", "start", "shut down", "shutdown", "not ready", "notready", "crash loop", "crashloop",
	"who am i", "identity") // the question people type; manuals file it under identity

func set(s string) map[string]bool {
	out := map[string]bool{}
	for _, w := range strings.Fields(s) {
		out[w] = true
	}
	return out
}

func groups(list ...string) map[string][]string {
	out := map[string][]string{}
	for _, g := range list {
		words := strings.Fields(g)
		for _, w := range words {
			for _, other := range words {
				if a, b := stem(w), stem(other); a != b && !slices.Contains(out[a], b) {
					out[a] = append(out[a], b)
				}
			}
		}
	}
	return out
}

// tokens splits text into stemmed words: letters and digits, nothing else.
func tokens(s string, each func(string)) {
	start := -1
	lower := strings.ToLower(s)
	for i, r := range lower {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			if start < 0 {
				start = i
			}
		} else if start >= 0 {
			each(stem(lower[start:i]))
			start = -1
		}
	}
	if start >= 0 {
		each(stem(lower[start:]))
	}
}

// stem folds the common English endings, so resolve, resolves, resolved and
// resolving are one word. It need not be right, only the same on both sides.
func stem(w string) string {
	if len(w) < 4 || w[len(w)-1] < 'a' || w[len(w)-1] > 'z' {
		return w
	}
	if strings.HasSuffix(w, "ies") && len(w) > 4 {
		return w[:len(w)-3] + "y"
	}
	w = unverb(singular(w))
	if len(w) > 4 {
		w = strings.TrimSuffix(w, "e")
	}
	return w
}

// singular drops a plural ending: boxes is box, pods is pod, and status stays.
func singular(w string) string {
	for _, end := range []string{"sses", "shes", "ches", "xes"} {
		if strings.HasSuffix(w, end) {
			return w[:len(w)-2]
		}
	}
	for _, end := range []string{"ss", "us", "is"} {
		if strings.HasSuffix(w, end) {
			return w
		}
	}
	return strings.TrimSuffix(w, "s")
}

// unverb drops -ing or -ed, and the letter doubled before it: running is run.
func unverb(w string) string {
	for _, end := range []string{"ing", "ed"} {
		base, ok := strings.CutSuffix(w, end)
		if !ok || len(base) < 3 || !strings.ContainsAny(base, "aeiouy") {
			continue
		}
		if n := len(base); n > 3 && base[n-1] == base[n-2] && !strings.ContainsRune("lsz", rune(base[n-1])) {
			return base[:n-1] // running, stopped
		}
		return base
	}
	return w
}

// near reports whether two words differ by one typing slip: a letter missing,
// added, changed, or swapped with its neighbor.
func near(a, b string) bool {
	if len(a) > len(b) {
		a, b = b, a
	}
	if len(b)-len(a) > 1 || a == b {
		return false
	}
	i := 0
	for i < len(a) && a[i] == b[i] {
		i++
	}
	if len(a) < len(b) {
		return a[i:] == b[i+1:]
	}
	if a[i+1:] == b[i+1:] {
		return true
	}
	return i+1 < len(a) && a[i] == b[i+1] && a[i+1] == b[i] && a[i+2:] == b[i+2:]
}
