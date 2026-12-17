// Command pfm is the Platform Field Manual in a terminal: search every manual
// and command, read, copy and run, with no network.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/term"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/config"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/ui"
)

const usage = `pfm is the Platform Field Manual in your terminal. It works offline.

Usage:
  pfm                       browse everything
  pfm <manual>              open a manual, such as pfm kubernetes
  pfm <words>               open with a search, such as pfm rotate certificates

Print and exit:
  pfm search <words>        commands and pages that match every word
  pfm commands <words>      only commands
  pfm problems <words>      only what goes wrong, and how to fix it
  pfm tools <words>         handy tools and how to install them
  pfm contents <manual>     its section names
  pfm show <manual>         a whole manual as plain text
  pfm show <manual> --section <words>
                            only the sections whose names match
  pfm list                  every manual
  pfm licenses              the terms for pfm, the manuals and the libraries inside

Options:
  --theme light|dark|auto   colors for this run; press t inside to save a choice
  --all                     print every match, not the first 20
  --json                    print JSON, for scripts and agents
  --version
  --help

Press ? inside for the keys.
`

var errNoMatch = errors.New("no matches")

func main() {
	err := run(os.Args[1:], os.Stdout)
	switch {
	case errors.Is(err, errNoMatch): // like grep: say nothing found with the exit status
		fmt.Fprintln(os.Stderr, "pfm: nothing matches. Try fewer words.")
		os.Exit(1)
	case err != nil:
		fmt.Fprintln(os.Stderr, "pfm:", err)
		os.Exit(2)
	}
}

type options struct {
	mode    *theme.Mode
	all     bool
	json    bool
	section string
	words   []string
}

func parse(args []string) (options, error) {
	var o options
	for i := 0; i < len(args); i++ {
		name, value, joined := strings.Cut(args[i], "=")
		switch {
		case args[i] == "--":
			o.words = append(o.words, args[i+1:]...)
			return o, nil
		case name == "--theme":
			if !joined {
				if i++; i >= len(args) {
					return o, errors.New("--theme needs light, dark or auto")
				}
				value = args[i]
			}
			m, err := theme.ParseMode(value)
			if err != nil {
				return o, err
			}
			o.mode = &m
		case name == "--section":
			if !joined {
				if i++; i >= len(args) {
					return o, errors.New("--section needs words from a section's name")
				}
				value = args[i]
			}
			o.section = value
		case args[i] == "--json":
			o.json = true
		case args[i] == "--all":
			o.all = true
		case args[i] == "-h", args[i] == "--help":
			o.words = []string{"help"}
			return o, nil
		case args[i] == "-v", args[i] == "--version":
			o.words = []string{"version"}
			return o, nil
		case strings.HasPrefix(args[i], "-") && len(o.words) == 0:
			return o, fmt.Errorf("unknown option %s. Run pfm --help", args[i])
		default:
			o.words = append(o.words, args[i])
		}
	}
	return o, nil
}

func run(args []string, out io.Writer) error {
	o, err := parse(args)
	if err != nil {
		return err
	}
	verb, rest := "", []string(nil)
	if len(o.words) > 0 {
		verb, rest = o.words[0], o.words[1:]
	}
	if verb == "help" {
		_, err := io.WriteString(out, usage)
		return err
	}
	if verb == "licenses" {
		text, err := library.Licenses()
		if err != nil {
			return err
		}
		_, err = io.WriteString(out, text)
		return err
	}
	lib, err := library.Load()
	if err != nil {
		return err
	}
	query := strings.Join(rest, " ")
	switch verb {
	case "version":
		_, err := fmt.Fprintf(out, "pfm, Platform Field Manual edition %s (%s), %d manuals\n", lib.Edition, lib.Commit, len(lib.Manuals))
		return err
	case "list":
		if o.json {
			list := make([]manualJSON, len(lib.Manuals))
			for i, m := range lib.Manuals {
				list[i] = manualJSON{m.Slug, m.Label, m.ShelfTitle, m.About}
			}
			return writeJSON(out, list)
		}
		for _, m := range lib.Manuals {
			if _, err := fmt.Fprintf(out, "%-26s %-28s %s\n", m.Slug, m.Label, m.ShelfTitle); err != nil {
				return err
			}
		}
		return nil
	case "search", "commands", "problems":
		if query == "" {
			return fmt.Errorf("say what to look for, such as: pfm %s restart pod", verb)
		}
		return printHits(out, lib, query, verb, o)
	case "tools":
		return printTools(out, library.FilterTools(lib.Tools(), query), o)
	case "show":
		return show(out, lib, query, o)
	case "contents":
		m, err := find(lib, query)
		if err != nil {
			return err
		}
		if o.json {
			names := make([]string, len(m.Sections))
			for i, s := range m.Sections {
				names[i] = s.Title
			}
			return writeJSON(out, names)
		}
		for _, s := range m.Sections {
			if _, err := fmt.Fprintf(out, "%s%s\n", strings.Repeat("  ", max(s.Level-2, 0)), s.Title); err != nil {
				return err
			}
		}
		return nil
	}
	return browse(lib, o)
}

// printTools lists every tool that matches, with each way to install it.
func printTools(out io.Writer, tools []*library.Manual, o options) error {
	if len(tools) == 0 {
		return errNoMatch
	}
	var b strings.Builder
	list := make([]toolJSON, len(tools))
	for i, t := range tools {
		list[i] = toolJSON{Tool: t.Label, About: t.About, Area: t.ShelfTitle}
		fmt.Fprintf(&b, "%s  [%s]\n  %s\n", t.Label, t.ShelfTitle, t.About)
		for _, c := range t.More {
			if c.Section == "Install" {
				list[i].Install = append(list[i].Install, installJSON{c.Label, c.Cmd, c.Warn})
				fmt.Fprintf(&b, "  %s:\n    $ %s\n", c.Label, c.Cmd)
			}
		}
		b.WriteString("\n")
	}
	if o.json {
		return writeJSON(out, list)
	}
	_, err := io.WriteString(out, b.String())
	return err
}

func printHits(out io.Writer, lib *library.Library, query, verb string, o options) error {
	var hits []library.Result
	results, fixed := lib.Search(query)
	if len(fixed) > 0 {
		fmt.Fprintln(os.Stderr, "pfm: also searched for", strings.Join(fixed, ", "))
	}
	for _, r := range results {
		if verb == "search" || verb == "commands" && r.Command != nil || verb == "problems" && r.Section != nil && r.Section.Problem != "" {
			hits = append(hits, r)
		}
	}
	if len(hits) == 0 {
		return errNoMatch
	}
	shown := hits
	if !o.all && len(hits) > 20 {
		shown = hits[:20]
	}
	if o.json {
		list := make([]hitJSON, len(shown))
		for i, r := range shown {
			if t := r.Tool; t != nil {
				list[i] = hitJSON{Tool: t.Label, Text: r.Snippet}
			} else if c := r.Command; c != nil {
				list[i] = hitJSON{Manual: c.Manual.Slug, Section: c.Section, Task: c.Label, Command: c.Cmd, Caution: c.Warn}
			} else {
				list[i] = hitJSON{Manual: r.Section.Manual.Slug, Section: r.Section.Title, Text: r.Snippet}
			}
		}
		return writeJSON(out, list)
	}
	var b strings.Builder
	for _, r := range shown {
		if t := r.Tool; t != nil {
			fmt.Fprintf(&b, "%s  [tool]\n  %s\n\n", t.Label, r.Snippet)
			continue
		}
		if c := r.Command; c != nil {
			fmt.Fprintf(&b, "%s  [%s: %s]\n", c.Label, c.Manual.Slug, c.Section)
			if c.Warn != "" {
				fmt.Fprintf(&b, "  Caution: %s\n", c.Warn)
			}
			fmt.Fprintf(&b, "  $ %s\n\n", strings.ReplaceAll(c.Cmd, "\n", "\n  "))
			continue
		}
		fmt.Fprintf(&b, "%s  [%s]\n  %s\n\n", r.Section.Title, r.Section.Manual.Slug, r.Snippet)
	}
	if len(shown) < len(hits) {
		fmt.Fprintf(&b, "%d more. Add --all to print them.\n", len(hits)-len(shown))
	}
	_, err := io.WriteString(out, b.String())
	return err
}

// The JSON shapes are for scripts and agents, so keep their field names stable.
type (
	manualJSON struct {
		Manual string `json:"manual"`
		Title  string `json:"title"`
		Shelf  string `json:"shelf"`
		About  string `json:"about"`
	}
	hitJSON struct {
		Manual  string `json:"manual,omitempty"`
		Section string `json:"section,omitempty"`
		Tool    string `json:"tool,omitempty"`
		Task    string `json:"task,omitempty"`
		Command string `json:"command,omitempty"`
		Caution string `json:"caution,omitempty"`
		Text    string `json:"text,omitempty"`
	}
	toolJSON struct {
		Tool    string        `json:"tool"`
		About   string        `json:"about"`
		Area    string        `json:"area"`
		Install []installJSON `json:"install"`
	}
	installJSON struct {
		For     string `json:"for"`
		Command string `json:"command"`
		Caution string `json:"caution,omitempty"`
	}
	pageJSON struct {
		Manual   string `json:"manual"`
		Markdown string `json:"markdown"`
	}
)

func writeJSON(out io.Writer, v any) error {
	enc := json.NewEncoder(out)
	enc.SetEscapeHTML(false) // keep <placeholders> readable
	enc.SetIndent("", "  ")
	return enc.Encode(v)
}

func find(lib *library.Library, name string) (*library.Manual, error) {
	if name == "" {
		return nil, errors.New("name a manual, such as: pfm show helm. Run pfm list to see them")
	}
	m := lib.Manual(name)
	if m == nil {
		m = lib.Tool(name)
	}
	if m == nil {
		return nil, fmt.Errorf("no manual called %q. Run pfm list to see them", name)
	}
	return m, nil
}

func show(out io.Writer, lib *library.Library, name string, o options) error {
	m, err := find(lib, name)
	if err != nil {
		return err
	}
	body := m.Body
	if o.section != "" {
		found := m.Find(o.section)
		if len(found) == 0 {
			return fmt.Errorf("%s has no section named like %q. Run pfm contents %s to see them", m.Label, o.section, m.Slug)
		}
		body = ""
		for _, s := range found {
			body += strings.Repeat("#", s.Level) + " " + s.Title + "\n\n" + s.Text + "\n\n"
		}
	}
	if o.json {
		return writeJSON(out, pageJSON{m.Slug, strings.TrimSpace(body) + "\n"})
	}
	var b strings.Builder
	b.WriteString(m.Title + "\n\n")
	for _, l := range markdown.Render(body, 96, theme.New(true)).Lines {
		b.WriteString(strings.TrimRight(l.Plain(), " ") + "\n")
	}
	_, err = io.WriteString(out, b.String())
	return err
}

func browse(lib *library.Library, o options) error {
	if !term.IsTerminal(os.Stdout.Fd()) || !term.IsTerminal(os.Stdin.Fd()) {
		return errors.New("browsing needs a terminal. To print instead, use pfm search, pfm commands or pfm show")
	}
	// Broken settings should not keep anyone out of the manuals.
	cfg, err := config.Load()
	if err != nil {
		cfg = config.Config{Theme: theme.Auto}
	}
	opts := ui.Options{Mode: cfg.Theme, SaveMode: func(m theme.Mode) error { return config.Save(config.Config{Theme: m}) }}
	if o.mode != nil {
		opts.Mode = *o.mode
	}
	if words := strings.Join(o.words, " "); words != "" {
		if opts.Manual = lib.Manual(words); opts.Manual == nil {
			opts.Search = words
		}
	}
	_, err = tea.NewProgram(ui.New(lib, opts)).Run()
	return err
}
