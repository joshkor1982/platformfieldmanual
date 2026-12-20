// SPDX-License-Identifier: Apache-2.0

package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

func printUsage(out io.Writer, lang locale.Language) error {
	var b strings.Builder
	t := lang.Text
	heading := func(title string) { fmt.Fprintf(&b, "\n%s\n", t(title)) }
	column := max(27, ansi.StringWidth(t("pfm disk full"))+2)
	line := func(syntax, description string) {
		command := t(syntax)
		gap := strings.Repeat(" ", max(2, column-ansi.StringWidth(command)))
		fmt.Fprintf(&b, "  %s%s%s\n", command, gap, t(description))
	}

	fmt.Fprintln(&b, "pfm  ·  Platform Field Manual")
	heading("Browse offline")
	line("pfm", "Start with the library")
	line("pfm kubernetes", "Open a manual by name")
	line("pfm disk full", "Search as you type")

	heading("Print results")
	line("pfm search <words>", "Find commands, pages and tools")
	line("pfm commands <words>", "Find commands")
	line("pfm problems <words>", "Find symptoms and fixes")
	line("pfm tools [words]", "List tools and installation steps")
	line("pfm list", "List manuals")
	line("pfm contents <manual>", "List sections")
	line("pfm show <manual>", "Read a manual")
	line("pfm languages", "Language")
	line("pfm licenses", "Read licenses and notices")

	heading("Options")
	line("--section <words>", "Select sections with show")
	line("--all", "Show matches beyond the first 20")
	line("--json", "Print structured results")
	line("--theme light|dark|auto", "Set colors for this session")
	line("--lang <code>", "Set the language for this session")
	line("-h, --help", "Show this guide")
	line("-v, --version", "Show the edition")

	heading("Try it")
	fmt.Fprintln(&b, "  "+t("pfm commands restart deployment --json"))
	fmt.Fprintln(&b, "  pfm show helm --section \"Failure Modes and Fixes\"")
	fmt.Fprintln(&b)
	fmt.Fprintln(&b, t("Inside pfm, press / to search or filter, ? for help and esc to go back."))
	fmt.Fprintln(&b, t("Press L to save a language. Manuals are in English."))
	_, err := io.WriteString(out, b.String())
	return err
}

func printLanguages(out io.Writer) error {
	for _, code := range locale.Languages() {
		if _, err := fmt.Fprintf(out, "%-5s %s\n", code, code.Name()); err != nil {
			return err
		}
	}
	return nil
}

func printList(out io.Writer, lib *library.Library, o options) error {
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
}

func printContents(out io.Writer, lib *library.Library, name string, o options) error {
	m, err := find(lib, name, o.lang)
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

// printTools lists every tool that matches, with each way to install it.
func printTools(out io.Writer, tools []*library.Manual, o options) error {
	if len(tools) == 0 {
		return errNoMatch
	}
	if o.json {
		list := make([]toolJSON, len(tools))
		for i, t := range tools {
			list[i] = toolJSON{Tool: t.Label, About: t.About, Area: t.ShelfTitle}
			for _, c := range t.More {
				if c.Section == "Install" {
					list[i].Install = append(list[i].Install, installJSON{c.Label, c.Cmd, c.Warn})
				}
			}
		}
		return writeJSON(out, list)
	}
	var b strings.Builder
	for _, t := range tools {
		fmt.Fprintf(&b, "%s  [%s]\n  %s\n", t.Label, t.ShelfTitle, t.About)
		for _, c := range t.More {
			if c.Section == "Install" {
				fmt.Fprintf(&b, "  %s:\n", c.Label)
				printCommand(&b, c, "    ", o.lang)
			}
		}
		b.WriteString("\n")
	}
	_, err := io.WriteString(out, b.String())
	return err
}

// Keep the caution beside the command in both search and installation output.
func printCommand(b *strings.Builder, c *library.Command, indent string, lang locale.Language) {
	if c.Warn != "" {
		label, warning := lang.Caution(c.Warn)
		fmt.Fprintf(b, "%s%s%s\n", indent, label, warning)
	}
	fmt.Fprintf(b, "%s$ %s\n", indent, strings.ReplaceAll(c.Cmd, "\n", "\n"+indent))
}

func printHits(out io.Writer, lib *library.Library, query, verb string, o options) error {
	var keep func(library.Result) bool
	switch verb {
	case "commands":
		keep = func(r library.Result) bool { return r.Command != nil }
	case "problems":
		keep = func(r library.Result) bool { return r.Section != nil && r.Section.Problem != "" }
	}
	limit := 20
	if o.all {
		limit = 0
	}
	shown, fixed, total := lib.Lookup(query, keep, limit)
	if len(fixed) > 0 {
		fmt.Fprintln(os.Stderr, "pfm:", o.lang.Text("also searched for"), strings.Join(fixed, ", "))
	}
	if total == 0 {
		return errNoMatch
	}
	if o.json {
		list := make([]hitJSON, len(shown))
		for i, r := range shown {
			list[i] = hitAsJSON(r)
		}
		return writeJSON(out, list)
	}
	var b strings.Builder
	for _, r := range shown {
		printHit(&b, r, o.lang)
	}
	if len(shown) < total {
		fmt.Fprintf(&b, o.lang.Text("%d more. Add --all to print them.\n"), total-len(shown))
	}
	_, err := io.WriteString(out, b.String())
	return err
}

func printHit(b *strings.Builder, r library.Result, lang locale.Language) {
	switch {
	case r.Tool != nil:
		fmt.Fprintf(b, lang.Text("%s  [tool]\n  %s\n\n"), r.Tool.Label, r.Snippet)
	case r.Command != nil:
		c := r.Command
		fmt.Fprintf(b, "%s  [%s: %s]\n", c.Label, c.Manual.Slug, c.Section)
		printCommand(b, c, "  ", lang)
		b.WriteString("\n")
	default:
		fmt.Fprintf(b, "%s  [%s]\n  %s\n\n", r.Section.Title, r.Section.Manual.Slug, r.Snippet)
	}
}

func hitAsJSON(r library.Result) hitJSON {
	switch {
	case r.Tool != nil:
		return hitJSON{Tool: r.Tool.Label, Text: r.Snippet}
	case r.Command != nil:
		c := r.Command
		return hitJSON{Manual: c.Manual.Slug, Section: c.Section, Task: c.Label, Command: c.Cmd, Caution: c.Warn}
	default:
		return hitJSON{Manual: r.Section.Manual.Slug, Section: r.Section.Title, Text: r.Snippet}
	}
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

func find(lib *library.Library, name string, lang locale.Language) (*library.Manual, error) {
	if name == "" {
		return nil, errors.New(lang.Text("name a manual, such as: pfm show helm. Run pfm list to see them"))
	}
	m := lib.Manual(name)
	if m == nil {
		m = lib.Tool(name)
	}
	if m == nil {
		return nil, fmt.Errorf(lang.Text("no manual called %q. Run pfm list to see them"), name)
	}
	return m, nil
}

func show(out io.Writer, lib *library.Library, name string, o options) error {
	m, err := find(lib, name, o.lang)
	if err != nil {
		return err
	}
	body := m.Body
	if o.section != "" {
		found := m.Find(o.section)
		if len(found) == 0 {
			return fmt.Errorf(o.lang.Text("%s has no section named like %q. Run pfm contents %s to see them"), m.Label, o.section, m.Slug)
		}
		var sections strings.Builder
		for _, s := range found {
			fmt.Fprintf(&sections, "%s %s\n\n%s\n\n", strings.Repeat("#", s.Level), s.Title, s.Text)
		}
		body = sections.String()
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
