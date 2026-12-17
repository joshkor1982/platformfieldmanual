package main

import (
	"os/exec"
	"strings"
	"testing"
)

// pfm must never reach out itself. Without these packages it has no way to open
// a connection. The only programs it starts are the clipboard tools and the
// commands the reader chooses to run.
func TestNoNetworkCode(t *testing.T) {
	for _, goos := range []string{"darwin", "linux", "windows"} {
		cmd := exec.Command("go", "list", "-deps", ".")
		cmd.Env = append(cmd.Environ(), "GOOS="+goos, "CGO_ENABLED=0")
		deps, err := cmd.Output()
		if err != nil {
			t.Fatal(err)
		}
		for _, d := range strings.Fields(string(deps)) {
			// Go's Windows bindings import net for its address types. Nothing
			// here calls it, and the packages that speak HTTP or TLS stay out.
			if d == "net" && goos == "windows" {
				continue
			}
			if d == "net" || d == "net/http" || d == "crypto/tls" {
				t.Errorf("the %s build includes %s", goos, d)
			}
		}
	}
	for _, opener := range []string{`"open"`, "xdg-open", "rundll32"} {
		if out, err := exec.Command("grep", "-rlF", "--include=*.go", "--exclude=*_test.go", opener, ".").Output(); err == nil {
			t.Errorf("%s is used in %s", opener, out)
		}
	}
}
