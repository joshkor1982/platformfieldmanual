// Command pfm is the Platform Field Manual in a terminal: search every manual
// and command, read, copy and run, with no network.
package main

import (
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/x/term"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/config"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/library"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/locale"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/ui"
)

var errNoMatch = errors.New("no matches")

func main() {
	err := run(os.Args[1:], os.Stdout)
	switch {
	case errors.Is(err, errNoMatch): // like grep: say nothing found with the exit status
		os.Exit(1)
	case err != nil:
		fmt.Fprintln(os.Stderr, "pfm:", err)
		os.Exit(2)
	}
}

type options struct {
	lang    locale.Language
	mode    *theme.Mode
	all     bool
	json    bool
	section string
	words   []string
}

func parse(args []string, saved locale.Language) (options, error) {
	o := options{lang: locale.Resolve("", saved)}
	var action string
	for len(args) > 0 {
		arg := args[0]
		args = args[1:]
		switch arg {
		case "--":
			o.words = append(o.words, args...)
			args = nil
		case "--json":
			o.json = true
		case "--all":
			o.all = true
		case "-h", "--help":
			action = "help"
		case "-v", "--version":
			action = "version"
		default:
			var err error
			args, err = o.consume(arg, args)
			if err != nil {
				return o, err
			}
		}
	}
	// Resolve language flags on either side of --help and --version.
	if action != "" {
		o.words = []string{action}
	}
	return o, nil
}

// consume keeps a positional word or takes a flag and its value. Unknown
// flags after the first word can be literal parts of a command search.
func (o *options) consume(arg string, rest []string) ([]string, error) {
	name, value, joined := strings.Cut(arg, "=")
	switch name {
	case "--lang", "--theme", "--section":
		if !joined {
			if len(rest) == 0 {
				return nil, o.missingValue(name)
			}
			value, rest = rest[0], rest[1:]
		}
		return rest, o.setFlag(name, value, joined)
	default:
		if strings.HasPrefix(arg, "-") && len(o.words) == 0 {
			return nil, fmt.Errorf(o.lang.Text("unknown option %q. Run pfm --help"), arg)
		}
		o.words = append(o.words, arg)
		return rest, nil
	}
}

func (o options) missingValue(name string) error {
	switch name {
	case "--lang":
		return fmt.Errorf(o.lang.Text("--lang needs one of %s"), locale.Codes())
	case "--theme":
		return errors.New(o.lang.Text("--theme needs light, dark or auto"))
	default:
		return errors.New(o.lang.Text("--section needs words from a section's name"))
	}
}

// A section starting with "--" must use --section=value so the next
// flag cannot accidentally be treated as a section title.
func (o *options) setFlag(name, value string, joined bool) error {
	switch name {
	case "--lang":
		lang, err := locale.Parse(value)
		if err != nil {
			return o.missingValue(name)
		}
		o.lang = lang
	case "--theme":
		m, err := theme.ParseMode(value)
		if err != nil {
			return fmt.Errorf(o.lang.Text("unknown theme %q: use light, dark or auto"), value)
		}
		o.mode = &m
	case "--section":
		if !joined && strings.HasPrefix(value, "--") {
			return errors.New(o.lang.Text("--section needs a section name before the next option"))
		}
		if strings.TrimSpace(value) == "" {
			return o.missingValue(name)
		}
		o.section = value
	}
	return nil
}

func run(args []string, out io.Writer) error {
	// Broken settings should not keep anyone out of the manuals.
	cfg, err := config.Load()
	if err != nil {
		cfg = config.Config{Theme: theme.Auto}
	}
	o, err := parse(args, cfg.Language)
	if err != nil {
		return err
	}
	err = execute(o, cfg, out)
	if errors.Is(err, errNoMatch) {
		fmt.Fprintln(os.Stderr, "pfm:", o.lang.Text("nothing matches. Try fewer words."))
	}
	return err
}

func (o options) validate(verb string, rest []string) error {
	if o.section != "" && verb != "show" {
		return errors.New(o.lang.Text("use --section with pfm show <manual>"))
	}
	if o.all && verb != "search" && verb != "commands" && verb != "problems" {
		return errors.New(o.lang.Text("use --all with search, commands or problems"))
	}
	if len(rest) > 0 && (verb == "list" || verb == "languages" || verb == "version" || verb == "licenses") {
		return fmt.Errorf(o.lang.Text("pfm %s takes no arguments"), verb)
	}
	if o.json {
		switch verb {
		case "search", "commands", "problems", "tools", "contents", "show", "list":
		default:
			return errors.New(o.lang.Text("use --json with search, commands, problems, tools, contents, show or list"))
		}
	}
	return nil
}

func execute(o options, cfg config.Config, out io.Writer) error {
	verb, rest := "", []string(nil)
	if len(o.words) > 0 {
		verb, rest = o.words[0], o.words[1:]
	}
	if verb == "help" {
		return printUsage(out, o.lang)
	}
	if err := o.validate(verb, rest); err != nil {
		return err
	}
	if verb == "languages" {
		return printLanguages(out)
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
	query := strings.TrimSpace(strings.Join(rest, " "))
	switch verb {
	case "version":
		_, err := fmt.Fprintf(out, o.lang.Text("pfm, Platform Field Manual edition %s (%s), %d manuals\n"), lib.Edition, lib.Commit, len(lib.Manuals))
		return err
	case "list":
		return printList(out, lib, o)
	case "search", "commands", "problems":
		if query == "" {
			return fmt.Errorf(o.lang.Text("enter a search term. Try pfm %s restart pod"), verb)
		}
		return printHits(out, lib, o.lang.Query(query), verb, o)
	case "tools":
		return printTools(out, library.FilterTools(lib.Tools(), query), o)
	case "show":
		return show(out, lib, query, o)
	case "contents":
		return printContents(out, lib, query, o)
	}
	return browse(lib, o, cfg)
}

func browse(lib *library.Library, o options, cfg config.Config) error {
	if !term.IsTerminal(os.Stdout.Fd()) || !term.IsTerminal(os.Stdin.Fd()) {
		return errors.New(o.lang.Text("browsing needs a terminal. To print instead, use pfm search, pfm commands or pfm show"))
	}
	opts := preferences(o, cfg)
	if words := strings.Join(o.words, " "); words != "" {
		if opts.Manual = lib.Manual(words); opts.Manual == nil {
			opts.Search = words
		}
	}
	app := ui.New(lib, opts)
	defer app.Close()
	_, err := tea.NewProgram(app).Run()
	return err
}

// Keep the saved choices separate from temporary --theme and --lang overrides.
func preferences(o options, cfg config.Config) ui.Options {
	opts := ui.Options{
		Mode:     cfg.Theme,
		Language: o.lang,
		SaveMode: func(m theme.Mode) error {
			cfg.Theme = m
			return config.Save(cfg)
		},
		SaveLanguage: func(l locale.Language) error {
			cfg.Language = l
			return config.Save(cfg)
		},
		HideSuggestions: !cfg.SuggestionsOn(),
		SaveSuggestions: func(on bool) error {
			cfg.Suggestions = &on
			return config.Save(cfg)
		},
		// https://no-color.org: present and not empty.
		NoColor: os.Getenv("NO_COLOR") != "",
	}
	if o.mode != nil {
		opts.Mode = *o.mode
	}
	return opts
}
