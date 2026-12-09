# Scripts

The Markdown pages in `src/content/docs/docs/<slug>.md` are the single source for every
manual. Edit them directly. Everything else (the complete edition, the overview page, the
PDFs and the EPUBs) is generated from them. Read `EDITORIAL_STANDARD.md` in the repo root
before writing or editing a manual.

## Check a Manual

Audit structure and style across the library (missing sections, dashes, filler words,
bundled commands, check dates). The second argument is where the JSON report goes:

```console
$ python3 scripts/audit_manuals.py src/content/docs/docs /dev/null
```

Check that every internal link and in-page anchor resolves; the exit status is 1 when one
does not:

```console
$ python3 scripts/check_links.py
```

## Regenerate the Shared Pages

Rebuild the overview page (`index.md`) from `src/lib/categories.mjs` and each manual's
frontmatter:

```console
$ python3 scripts/build_overview.py
```

Rebuild the complete edition (`complete.md`), every manual in category order:

```console
$ python3 scripts/build_complete.py
```

## Build the Books

CI builds the PDFs and EPUBs on every push, before the site deploys. To build one
locally, you need pandoc, Chrome and pypdf.

Build one manual's PDF:

```console
$ python3 scripts/build_pdfs.py kubernetes
```

Build one manual's EPUB:

```console
$ python3 scripts/build_epubs.py kubernetes
```

The book builders strip each page's "Download the ... PDF" line, so it never prints
inside a book. Keep that line's wording when you edit a manual's opening.

## Build the Site

Confirm the pages render:

```console
$ npm run build
```

## Retired

`sync-field-manuals.py` generated these pages from AsciiDoc sources until the site took
over its own pipeline. It is gone from the tree; the Markdown is the source now. Its
history is in git.
