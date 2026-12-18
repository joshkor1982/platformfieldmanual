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

## Regenerate the Command Bible

The Command Bible is generated from the curated list in
`src/data/command_bible.json`, where each tool holds a list of topics and each topic its
commands. Edit the list, never the pages. The script writes the page that introduces the
book (`command_bible.md`), one page per volume (`command_bible_volume_<n>.md`), and the
whole book in one file for the PDF and EPUB (`src/editions/command_bible.md`). `VOLUMES`
in the script says which shelves each volume holds. A new volume is a new manual: add its
slug to `src/lib/categories.mjs` and render its covers. The PDF adds `print-assets/command_bible.css`,
which sets the topic headings apart from the command labels; any manual can carry its own
`print-assets/<slug>.css` the same way. The script checks every
command against the manual it came from and exits 1, naming the entry, when a manual no
longer teaches it. CI runs it on every push. Rebuild the pages:

```console
$ python3 scripts/build_command_bible.py
```

Check the list against the manuals without writing the page:

```console
$ python3 scripts/build_command_bible.py --check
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

## Record the CLI Video

The front page and the CLI page show a recording of `pfm`. The script drives the real
program, which fixes a broken app on a small Kubernetes cluster. The script makes that
cluster with kind and deletes it at the end. It needs Docker, kind, kubectl, ffmpeg,
Chrome and `pip install pyte`. Build `pfm` first with
`make -C cli build`, then record again when its screens change:

```console
$ python3 scripts/build_cli_video.py
```

## Build the Site

Confirm the pages render:

```console
$ npm run build
```

## Retired

`sync-field-manuals.py` generated these pages from AsciiDoc sources until the site took
over its own pipeline. It is gone from the tree; the Markdown is the source now. Its
history is in git.
