// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"fmt"
	"io"
	"os"
	"os/exec"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
)

// session runs one command with the terminal to itself, then waits, so its
// output can be read before the manual covers it.
type session struct {
	lang      locale.Language
	line, dir string
	in        io.Reader
	out, err  io.Writer
}

func (s *session) SetStdin(r io.Reader)  { s.in = r }
func (s *session) SetStdout(w io.Writer) { s.out = w }
func (s *session) SetStderr(w io.Writer) { s.err = w }

func (s *session) Run() error {
	fmt.Fprintf(s.out, "\n$ %s\n\n", s.line) //nolint:errcheck // the terminal
	sh := shell(os.Getenv, installed)
	cmd := exec.Command(sh[0], append(sh[1:], s.line)...) //nolint:gosec // Run only the line explicitly approved in review.
	cmd.Dir = s.dir
	cmd.Stdin, cmd.Stdout, cmd.Stderr = s.in, s.out, s.err
	err := cmd.Run()
	end := s.lang.Text("Finished.")
	if err != nil {
		end = fmt.Sprintf(s.lang.Text("Ended: %v."), err)
	}
	fmt.Fprintf(s.out, "\n%s %s", end, s.lang.Text("Press enter to go back to the manual.")) //nolint:errcheck // the terminal
	one := make([]byte, 1)
	for {
		if n, readErr := s.in.Read(one); readErr != nil || n == 1 && (one[0] == '\n' || one[0] == '\r') {
			return err
		}
	}
}

// shell prefers Bash, which the manuals are written for.
func shell(env func(string) string, has func(string) bool) []string {
	switch {
	case has("bash"):
		return []string{"bash", "-c"}
	case env("SHELL") != "":
		return []string{env("SHELL"), "-c"}
	case has("sh"):
		return []string{"sh", "-c"}
	}
	return []string{"cmd", "/C"}
}
