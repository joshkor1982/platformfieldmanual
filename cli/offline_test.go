package main

import (
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// pfm must never reach out itself. Without these packages it has no way to open
// a connection. Clipboard tools and user-initiated shells run separately.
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
}

// Missing grep on a target system must not silently skip this check.
func TestNoBrowserLaunchers(t *testing.T) {
	err := filepath.WalkDir(".", func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		src, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		for _, opener := range []string{`"open"`, "xdg-open", "rundll32"} {
			if strings.Contains(string(src), opener) {
				t.Errorf("%s is used in %s", opener, path)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
