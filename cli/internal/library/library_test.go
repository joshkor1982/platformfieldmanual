package library

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

func load(t *testing.T) *Library {
	t.Helper()
	lib, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	return lib
}

func TestLibraryIsComplete(t *testing.T) {
	lib := load(t)
	shelves := map[string]bool{}
	for _, s := range lib.Shelves {
		shelves[s.Key] = true
	}
	for _, m := range lib.Manuals {
		if m.Title == "" || m.Label == "" || m.About == "" || len(m.Sections) < 3 || !shelves[m.Shelf] {
			t.Errorf("%s: missing a title, label, description, sections or shelf", m.Slug)
		}
		if strings.Contains(m.Body, "<figure") || strings.Contains(m.Body, "/field-manuals/") {
			t.Errorf("%s: website-only markup left in the text", m.Slug)
		}
	}
	for _, c := range lib.All() {
		if c.Label == "" || strings.TrimSpace(c.Cmd) == "" {
			t.Errorf("%s: command without a label or text: %+v", c.Manual.Slug, c)
		}
		if !slices.ContainsFunc(c.Manual.Sections, func(s *Section) bool { return s.Title == c.Section }) {
			t.Errorf("%s: %q points at a section that does not exist: %q", c.Manual.Slug, c.Label, c.Section)
		}
	}
}

func TestManualByName(t *testing.T) {
	lib := load(t)
	for name, want := range map[string]string{
		"kubernetes": "kubernetes", "K8s": "kubernetes", "aws-cli": "aws_cli", "AWS CLI": "aws_cli",
		"gcloud": "gcloud_cli", "argo": "argocd", "terraf": "terraform",
	} {
		if m := lib.Manual(name); m == nil || m.Slug != want {
			t.Errorf("Manual(%q) = %v, want %s", name, m, want)
		}
	}
	for _, name := range []string{"", " ", "kube", "nonsense"} { // kube starts several manuals
		if m := lib.Manual(name); m != nil {
			t.Errorf("Manual(%q) = %s, want none", name, m.Slug)
		}
	}
	for short := range aliases {
		if lib.Manual(short) == nil {
			t.Errorf("alias %q leads to no manual", short)
		}
	}
}

// Each question is worded the way someone would type it. One of the wanted
// answers must be near the top, in a command or a section name.
func TestSearchAnswersRealQuestions(t *testing.T) {
	lib := load(t)
	for q, want := range map[string]string{
		"how do i restart a deployment": "kubectl rollout restart deployment/<name>",
		"restart deployment":            "kubectl rollout restart deployment/<name>",
		"pod wont start":                "Pod",
		"pod won't start":               "Pod",
		"force delete pod":              "kubectl delete pod <pod> -n <namespace> --grace-period=0 --force",
		"what is using port 8080":       "lsof|ss -",
		"undo last commit":              "git reset",
		"list pods":                     "kubectl get pods -A",
		"pod logs":                      "kubectl logs",
		"kubctl logs":                   "kubectl logs",
		"docker logs":                   "docker logs",
		"ssh tunnel":                    "ssh -L|-L 5432",
		"terraform state locked":        "Lock",
		"copy file to s3":               "aws s3 cp",
		"switch aws account":            "Accounts Apart|--profile|AWS_PROFILE",
		"git squash":                    "Rebase|autosquash",
		"clean up old images":           "image prune|system prune",
		"docker cleanup":                "docker system prune",
		"find large files":              "find . -type f -size",
		"check certificate expiry":      "openssl",
		"cert expired":                  "Expire|expire|-checkend|-dates",
		"dns not resolving":             "Resolve|Name|DNS",
		"helm list releases":            "helm list",
		"helm rollback":                 "helm rollback",
		"create namespace":              "kubectl create namespace",
		"permission denied":             "Permission Denied",
		"scale deployment":              "kubectl scale deployment/<name>",
		"crashloop":                     "CrashLoopBackOff",
		"oom killed":                    "Memory|OOM",
		"aws sso login":                 "aws sso login",
		"who am i aws":                  "aws sts get-caller-identity",
		"azure switch subscription":     "az account set",
		"gcloud set project":            "gcloud config set project",
		"drain node":                    "kubectl drain",
		"argocd sync":                   "argocd app sync",
		"renew kubeadm certs":           "kubeadm certs renew",
		"disk full":                     "df -h|Disk|Space",
		"exec into container":           "exec -it|exec --stdin|docker exec|kubectl exec",
		"port forward service":          "kubectl port-forward",
		"tcpdump port":                  "tcpdump",
		"restart systemd service":       "systemctl restart",
		"image will not pull":           "Image Will Not Pull",
		"pod keeps restarting":          "Pod Keeps Restarting",
		"node not ready":                "Node NotReady",
		"pods keep crashing":            "CrashLoopBackOff",
		"service unreachable":           "Service Unreachable",
	} {
		hits, _ := lib.Search(q)
		top := hits[:min(len(hits), 5)]
		ok := slices.ContainsFunc(top, func(r Result) bool {
			for _, w := range strings.Split(want, "|") {
				if r.Command != nil && strings.Contains(r.Command.Cmd, w) || r.Section != nil && strings.Contains(r.Section.Title, w) {
					return true
				}
			}
			return false
		})
		if !ok {
			t.Errorf("%q: no %q in the first 5 of %d", q, want, len(hits))
			for _, h := range top {
				if h.Command != nil {
					t.Logf("    %.1f %s: %s | %s", h.score, h.Command.Manual.Slug, h.Command.Label, h.Snippet)
				} else {
					t.Logf("    %.1f %s: # %s", h.score, h.Section.Manual.Slug, h.Section.Title)
				}
			}
		}
	}
	if hits, _ := lib.Search("zzqq xxvv"); len(hits) != 0 {
		t.Errorf("nonsense matched %d entries", len(hits))
	}
	if _, fixed := lib.Search("kubctl logs"); !slices.Equal(fixed, []string{"kubectl"}) {
		t.Errorf("corrected %v", fixed)
	}
}

// The answer to a failure is how to fix it, so that entry comes first.
func TestProblems(t *testing.T) {
	lib := load(t)
	for _, s := range lib.Problems() {
		if s.Problem == "" || strings.HasPrefix(s.Problem, "Symptom:") {
			t.Errorf("%s: %q does not say what you see: %q", s.Manual.Slug, s.Title, s.Problem)
		}
	}
	has := map[string]bool{}
	for _, s := range lib.Problems() {
		has[s.Manual.Slug] = true
	}
	for _, m := range lib.Manuals {
		if !has[m.Slug] {
			t.Logf("%s lists no problems", m.Slug)
		}
	}
	for _, q := range []string{"image will not pull", "Image won't pull"} {
		if hits, _ := lib.Search(q); hits[0].Section == nil || hits[0].Section.Title != "Image Will Not Pull (ImagePullBackOff)" {
			t.Errorf("%q does not lead with its entry", q)
		}
	}
	if hits := FilterProblems(lib.Problems(), "node notready"); len(hits) == 0 || hits[0].Title != "Node NotReady" {
		t.Error("the filter does not find Node NotReady first")
	}
}

func TestStemAndNear(t *testing.T) {
	for _, g := range []string{"resolve resolves resolved resolving", "policy policies", "stop stops stopped stopping", "certificate certificates", "patch patches patching"} {
		words := strings.Fields(g)
		for _, w := range words[1:] {
			if stem(w) != stem(words[0]) {
				t.Errorf("%s is %s, %s is %s", w, stem(w), words[0], stem(words[0]))
			}
		}
	}
	for _, c := range []struct {
		a, b string
		want bool
	}{{"kubctl", "kubectl", true}, {"kuebctl", "kubectl", true}, {"dokcer", "docker", true}, {"helm", "helm", false}, {"pod", "node", false}} {
		if near(c.a, c.b) != c.want || near(c.b, c.a) != c.want {
			t.Errorf("near(%s, %s) is not %v", c.a, c.b, c.want)
		}
	}
}

// A destructive command must not lose the caution printed above it.
func TestWarningsTravelWithCommands(t *testing.T) {
	for _, m := range load(t).Manuals {
		for _, c := range m.Commands {
			first := slices.IndexFunc(m.More, func(o *Command) bool { return o.Cmd == c.From })
			if first >= 0 && m.More[first].Warn != "" && c.Warn == "" {
				t.Errorf("%s: %q lost its caution", m.Slug, c.Cmd)
			}
		}
	}
	for _, c := range load(t).All() {
		if strings.Contains(c.Cmd, "--grace-period=0 --force") && c.Manual.Slug == "kubernetes" {
			if c.Warn == "" {
				t.Errorf("no caution on %q", c.Cmd)
			}
			return
		}
	}
	t.Error("the sample command is gone; choose another")
}

func TestRate(t *testing.T) {
	whole, start, inside := rate("get pod now", "pod", 10), rate("get pods", "pod", 10), rate("tripod", "pod", 10)
	if whole <= start || start <= inside || inside <= 0 {
		t.Errorf("want whole > start > inside > 0, got %d %d %d", whole, start, inside)
	}
	if rate("get", "pod", 10) != 0 || rate("", "pod", 10) != 0 {
		t.Error("a missing word must score zero")
	}
}

// A strong match from a different category must not hide a matching fix.
// Use a synthetic corpus so changes to the manuals cannot weaken this test.
func TestSearchLimitAndCategory(t *testing.T) {
	m := &Manual{Slug: "sample", Label: "Sample"}
	for i := range mostResults + 10 {
		m.Commands = append(m.Commands, &Command{Label: "Logs", Cmd: fmt.Sprintf("logs %d", i), Manual: m})
	}
	section := &Section{Title: "Missing output", Text: "Read the logs.", Problem: "Missing output", Manual: m}
	l := &Library{all: m.Commands, sections: []*Section{section}}
	if hits, _ := l.Search("logs"); len(hits) != mostResults {
		t.Fatalf("interactive search returned %d results", len(hits))
	}
	shown, _, total := l.Lookup("logs", nil, 20)
	all, _, n := l.Lookup("logs", nil, 0)
	if len(shown) != 20 || total != n || len(all) != n || n < mostResults+10 || !slices.Equal(shown, all[:20]) {
		t.Fatalf("limit changed the matches: %d of %d, all %d of %d", len(shown), total, len(all), n)
	}
	fixes, _, count := l.Lookup("logs", func(r Result) bool { return r.Section != nil && r.Section.Problem != "" }, 20)
	if count != 1 || len(fixes) != 1 || fixes[0].Section != section || fixes[0].Snippet != "Read the logs." {
		t.Errorf("expected a matching fix, got %+v", fixes)
	}
}
