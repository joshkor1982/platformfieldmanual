<div align="center">

<a href="https://platformfieldmanual.com"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/header-dark.svg"/><img src=".github/readme/header-light.svg" width="100%" alt="Platform Field Manual. Built first for platform engineers at the edge."/></picture></a>

<a href="https://platformfieldmanual.com/library/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/button-library-dark.svg"/><img src=".github/readme/button-library-light.svg" alt="Open the Library"/></picture></a>
&nbsp;
<a href="https://platformfieldmanual.com/docs/complete/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/button-complete-dark.svg"/><img src=".github/readme/button-complete-light.svg" alt="Read the Complete Edition"/></picture></a>
&nbsp;
<a href="https://platformfieldmanual.com/cli/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/button-cli-dark.svg"/><img src=".github/readme/button-cli-light.svg" alt="Download the CLI"/></picture></a>

<a href="https://platformfieldmanual.com/cli/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/pfm-dark.gif"/><img src=".github/readme/pfm-light.gif" width="820" alt="pfm, the library in a terminal: a stuck Kubernetes rollout is looked up, diagnosed and rolled back"/></picture></a>

</div>

One short, checked field manual per tool, for platform engineers who work where the
network is slow, closed or gone. Read them at
[platformfieldmanual.com](https://platformfieldmanual.com), carry them as PDFs and EPUBs,
or take the whole library offline as one terminal program, `pfm`. New here? Start with the
[Platform Engineering manual](https://platformfieldmanual.com/docs/platform_engineering/).

This repository holds the manuals, the site and [the source of `pfm`](cli/). To report a
vulnerability, see [the security policy](SECURITY.md).

## How It Builds

- The site is [Astro](https://astro.build). `src/lib/categories.mjs` is the single
  source of truth: every category, every manual slug, checked at build time.
- Every push builds every book in CI before the site deploys: one PDF per manual plus
  the complete edition through pandoc and headless Chrome, and the same set of EPUBs
  through pandoc EPUB3, each with its brand cover. No binary ships from a laptop.
- Covers come from one pipeline (`scripts/dark_cover.py`), so the site, the PDFs and
  the EPUBs carry identical art.

## Editions and Releases

The library is versioned as a whole, with semantic versioning. The version in
`package.json` is the edition. The site footer, every PDF and every EPUB carry
it, so a reader can tell whether a downloaded copy is current.

- **Major** (2.0.0): a manual renamed, merged or removed, or its address changed.
- **Minor** (1.1.0): new manuals or new sections.
- **Patch** (1.0.1): corrections, version updates inside a manual, figure fixes.

To release an edition:

1. Set the new version in `package.json`.
2. Add a `## [x.y.z] - YYYY-MM-DD` entry at the top of `CHANGELOG.md`. The site's
   Changelog page and its RSS feed (`/changelog.xml`) read this file.
3. Commit and push to `main`. The deploy fails if the version has no changelog entry.
4. Tag the commit and push the tag. The release workflow builds every PDF and EPUB
   and publishes a GitHub Release with that edition's notes and the books attached.

Check an edition before you tag it:

```sh
python3 scripts/check_release.py
```

Tag the edition and push the tag:

```sh
git tag -s v1.1.0 -m "Edition 1.1.0" && git push origin v1.1.0
```

The pictures above are drawn by scripts. After you change the site's look or `pfm`'s
screens, draw them again with `npm run render:readme` and
`python3 scripts/build_cli_video.py`.

## License

The code is under the [Apache License 2.0](LICENSE). The manuals are under [Creative Commons
Attribution 4.0](LICENSE-MANUALS): share and adapt them for any purpose, with credit.
Quoted passages, project names and logos belong to their owners. [NOTICE](NOTICE) has the
details.

## Run It Locally

Install the dependencies:

```sh
npm install
```

Serve the site with live reload:

```sh
npm run dev
```

Build one manual's PDF (needs pandoc, Chrome and pypdf):

```sh
python3 scripts/build_pdfs.py kubernetes
```

## Layout

```
src/pages/              front page, library, CLI page, category shelves
src/content/docs/       the manuals, about
src/editions/           the complete edition, source of its PDF and EPUB
src/lib/categories.mjs  categories and slugs, the single source of truth
src/styles/             design tokens and page styles
scripts/                book pipeline: covers, PDFs, EPUBs, the pfm demo, this README's pictures
cli/                    pfm, the library as a terminal program
public/field-manuals/   cover art; PDFs and EPUBs are CI-built, not tracked
.github/workflows/      build the books, build the site, deploy Pages
```
