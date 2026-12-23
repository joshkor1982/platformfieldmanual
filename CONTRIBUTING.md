# Contributing to Platform Field Manual

Platform Field Manual is a library of manuals for platform engineers, a website that
serves them, and `pfm`, a terminal program that reads them offline. One person
maintains it. Corrections and improvements are welcome, and this page explains how
to send one and what it must meet before it merges.

## Report an Error or Suggest a Change

[Open an issue](https://github.com/joshkor1982/platformfieldmanual/issues/new) and
say which manual, game, card or command is wrong, what it says, and what it should
say. A link to the tool's own documentation helps most. Expect a reply within a week.

Do not report a security problem in an issue. [SECURITY.md](SECURITY.md) explains how
to report it privately.

## Send a Change

1. Fork the repository and make a branch from `main`.
2. Make the change. Keep one subject to a pull request.
3. Run the checks below.
4. Open a pull request against `main`. Say what was wrong, what you changed, and the
   commands you ran to check it.

Every pull request runs the tests, the security checks and code scanning. A change
merges after they pass and the maintainer has read it.

## What a Change Must Meet

**Manuals.** The Markdown in `src/content/docs/docs/` is the single source for the
site, the PDFs and the EPUBs. [EDITORIAL_STANDARD.md](EDITORIAL_STANDARD.md) sets the
bar: a command in a manual was run, and the manual names the version it was run on.
Never edit a generated file such as `complete.md` by hand.

**Games, flash cards and one-pagers.** The data lives in `src/data/`. Each answer
must be stated in the manual it belongs to.

**Code.** A change to behavior comes with a test. New code in `src/lib/` keeps the
coverage thresholds in `package.json`. Go code in `cli/` is formatted with `gofmt` and
passes the pinned `golangci-lint`, both of which `make -C cli check` runs.

**Translations.** People translate the manuals. Do not send machine translation.

## Run the Checks

The site and its content:

```console
npm ci
npm run build
npm test
python3 scripts/check_links.py
npm run check:locales
```

The `pfm` program:

```console
make -C cli check
```

[tests/README.md](tests/README.md) describes each test suite.

## Licenses

By sending a change, you agree to license it under the license of the part you
changed: [Apache License 2.0](LICENSE) for code and
[Creative Commons Attribution 4.0](LICENSE-MANUALS) for manuals. [NOTICE](NOTICE)
reserves the project's name and logo.
