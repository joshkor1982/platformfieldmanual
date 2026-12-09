# Scripts

## sync-field-manuals.py

Regenerates the online field manual docs and the complete edition from the AsciiDoc source in
`00-books/personal/field_manuals/`, so the website never drifts from the PDFs. It writes:

- `src/content/docs/docs/<slug>.md`: one page per manual.
- `src/content/docs/docs/index.md`: the Docs landing page.
- `src/content/docs/docs/complete.md`: The Complete Field Manual, all 18 manuals on one page.
- `src/content/docs/field-manuals.md`: the Field Manuals hub.
- `public/field-manuals/<slug>.pdf`: copied from `00-books/built/personal/field_manuals/`.
- `public/field-manuals/complete-field-manual.pdf`: the 18 PDFs merged, with a bookmark per manual.

The route is asciidoctor (HTML5, embedded) to Markdown through BeautifulSoup. The script
needs `asciidoctor` on your `PATH`; it runs itself under the house venv
(`00-books/house_style/.venv`) for BeautifulSoup and pypdf. Each run checks that every source
code block appears byte for byte in the generated pages and that the pages are plain ASCII,
and fails if not. Files are written only when their content changes, so a second run with
unchanged sources writes nothing. Do not edit the generated files by hand; edit the AsciiDoc
and rerun.

Rebuild the PDFs first when the AsciiDoc changed. From `00-books/personal/field_manuals/<slug>/`:

```console
$ ../../house_style/.venv/bin/python ../../house_style/tools/housebook.py book.toml
```

Regenerate the docs, from the site root:

```console
$ python3 -I scripts/sync-field-manuals.py
```

Check for drift without writing anything; the exit status is 1 when a page is out of date:

```console
$ python3 -I scripts/sync-field-manuals.py --check
```

Build the site to confirm the pages render:

```console
$ npm run build
```

Set `PFM_BOOKS_DIR` when `00-books` is not three levels above the site root, and `PFM_PYTHON`
to use an interpreter other than the house venv.
