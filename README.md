<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/header-dark.svg?v=6"/><img src=".github/readme/header-light.svg?v=6" width="100%" alt="Platform Field Manual: built first for platform engineers at the edge"/></picture>

<a href="https://platformfieldmanual.com"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/chip-site-dark.svg?v=6"/><img src=".github/readme/chip-site-light.svg?v=6" alt="Visit the Site"/></picture></a>
<a href="https://platformfieldmanual.com/manuals/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/chip-library-dark.svg?v=6"/><img src=".github/readme/chip-library-light.svg?v=6" alt="Browse All Manuals"/></picture></a>
<a href="https://platformfieldmanual.com/field-manuals/complete-field-manual.pdf"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/chip-pdf-dark.svg?v=6"/><img src=".github/readme/chip-pdf-light.svg?v=6" alt="The Complete Field Manual PDF"/></picture></a>
<a href="https://platformfieldmanual.com/field-manuals/epub/complete.epub"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/chip-epub-dark.svg?v=6"/><img src=".github/readme/chip-epub-light.svg?v=6" alt="The Complete Field Manual EPUB"/></picture></a>

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/library-dark.svg?v=6"/><img src=".github/readme/library-light.svg?v=6" width="100%" alt="119 field manuals in 17 categories, readable online, as PDFs and as EPUBs, every book built in CI"/></picture>

</div>

Source for [platformfieldmanual.com](https://platformfieldmanual.com): one terse,
version-checked field manual per tool, written for platform engineers who work where
the network is slow, hostile, or gone. New here? Start with the
[Platform Engineering manual](https://platformfieldmanual.com/docs/platform_engineering/).

## How It Builds

- The site is [Astro](https://astro.build). `src/lib/categories.mjs` is the single
  source of truth: every category, every manual slug, checked at build time.
- Every push builds every book in CI before the site deploys: one PDF per manual plus
  the complete edition through pandoc and headless Chrome, and the same set of EPUBs
  through pandoc EPUB3, each with its brand cover. No binary ships from a laptop.
- Covers come from one pipeline (`scripts/dark_cover.py`), so the site, the PDFs and
  the EPUBs carry identical art.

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
src/pages/              home, category shelves, the all manuals page
src/content/docs/       the manuals, the complete edition, about
src/lib/categories.mjs  categories and slugs, the single source of truth
src/styles/             design tokens and page styles
scripts/                book pipeline: covers, PDFs, EPUBs, these README panels, brand
public/field-manuals/   cover art; PDFs and EPUBs are CI-built, not tracked
.github/workflows/      build the books, build the site, deploy Pages
```
