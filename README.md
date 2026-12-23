<div align="center">

<a href="https://platformfieldmanual.com"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/header-dark.svg"/><img src=".github/readme/header-light.svg" width="100%" alt="Platform Field Manual. Built first for platform engineers at the edge."/></picture></a>

<a href="https://platformfieldmanual.com/category/start/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/button-start-dark.svg"/><img src=".github/readme/button-start-light.svg" alt="Start Here"/></picture></a>
&nbsp;
<a href="https://platformfieldmanual.com/library/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/button-library-dark.svg"/><img src=".github/readme/button-library-light.svg" alt="Open the Library"/></picture></a>
&nbsp;
<a href="https://platformfieldmanual.com/cli/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/button-cli-dark.svg"/><img src=".github/readme/button-cli-light.svg" alt="Download the CLI"/></picture></a>

<a href="https://platformfieldmanual.com/cli/"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/pfm-dark.gif"/><img src=".github/readme/pfm-light.gif" width="820" alt="pfm finds the cause of a stuck Kubernetes rollout and shows how to roll it back."/></picture></a>

<p>
  <a href="https://platformfieldmanual.com/manuals/">All Manuals</a> ·
  <a href="https://platformfieldmanual.com/resources/">Cool Resources</a> ·
  <a href="https://platformfieldmanual.com/about/">About</a> ·
  <a href="https://platformfieldmanual.com/changelog/">Changelog</a>
</p>

<p>
  <a href="https://github.com/joshkor1982/platformfieldmanual/actions/workflows/test.yml?query=branch%3Amain"><img src="https://github.com/joshkor1982/platformfieldmanual/actions/workflows/test.yml/badge.svg?branch=main" alt="Test status on main"/></a>
  <a href="https://github.com/joshkor1982/platformfieldmanual/actions/workflows/security.yml?query=branch%3Amain"><img src="https://github.com/joshkor1982/platformfieldmanual/actions/workflows/security.yml/badge.svg?branch=main" alt="Security checks status on main"/></a>
  <a href="https://github.com/joshkor1982/platformfieldmanual/actions/workflows/deploy.yml?query=branch%3Amain"><img src="https://github.com/joshkor1982/platformfieldmanual/actions/workflows/deploy.yml/badge.svg?branch=main" alt="Site deploy status on main"/></a>
  <a href="https://github.com/joshkor1982/platformfieldmanual/actions/workflows/cli.yml?query=branch%3Amain"><img src="https://github.com/joshkor1982/platformfieldmanual/actions/workflows/cli.yml/badge.svg?branch=main" alt="pfm CLI build status on main"/></a>
</p>

<p>
  <a href="https://scorecard.dev/viewer/?uri=github.com/joshkor1982/platformfieldmanual"><img src="https://api.scorecard.dev/projects/github.com/joshkor1982/platformfieldmanual/badge" alt="OpenSSF Scorecard"/></a>
  <a href="https://www.bestpractices.dev/projects/18593"><img src="https://www.bestpractices.dev/projects/18593/badge" alt="OpenSSF Best Practices"/></a>
  <a href="https://github.com/joshkor1982/platformfieldmanual/releases/latest"><img src="https://img.shields.io/github/v/release/joshkor1982/platformfieldmanual?label=edition" alt="Latest edition"/></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/joshkor1982/platformfieldmanual" alt="License"/></a>
</p>

</div>

[Platform Field Manual](https://platformfieldmanual.com/) is a free library for platform
engineers working with a slow connection, a closed network or no network at all.
Each manual explains when to use a tool, how to get started and what to check when
it breaks. The opening section names the version and the date it was checked.

## Find a manual

- **New to platform engineering?** Start with [Platform Engineering](https://platformfieldmanual.com/docs/platform_engineering/)
  or browse the [Start Here shelf](https://platformfieldmanual.com/category/start/).
- **Looking for a tool?** Browse the [Library](https://platformfieldmanual.com/library/)
  by category or jump to a letter in [All Manuals](https://platformfieldmanual.com/manuals/).
  Each manual is available online, as a PDF and as an EPUB.
- **Need the exact command?** [The Command Bible](https://platformfieldmanual.com/docs/command_bible/)
  groups everyday commands by tool and topic. The five online volumes fit in one
  [PDF](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/command_bible.pdf) or
  [EPUB](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/command_bible.epub).
- **Taking the library offline?** [The Complete Field Manual](https://platformfieldmanual.com/docs/complete/)
  puts every manual in reading order with a single index. Download the PDF or
  the EPUB from [the latest release](https://github.com/joshkor1982/platformfieldmanual/releases/latest).
- **Looking for tools or training?** [Cool Resources](https://platformfieldmanual.com/resources/)
  lists terminal tools, dashboards, hands-on labs and communities.

## The library in your terminal

`pfm` packs the manuals and commands into one offline program.
[Download it for macOS, Linux or Windows](https://platformfieldmanual.com/cli/#download)
or get the [release files and checksums](https://github.com/joshkor1982/platformfieldmanual/releases/latest).
After installation, try a search or open a manual directly.

```sh
pfm search restart a deployment
pfm kubernetes
```

Inside `pfm`, press `s` and type a question in plain words. Press `Enter` to finish
typing, then `Enter` again to open the result in its manual. Press `c` to copy a
command or `r` to fill in its blanks and review it before running. Press `4` for
troubleshooting or `5` for tools and installation steps. Installing tools needs
a connection.

### Work beside the manual

The split shell, custom command editor and language picker require `pfm` 1.12.0
or later. Check your copy with `pfm --version`. To [build from source](cli/README.md#build-it-yourself),
use Go 1.26 or later, Python 3 and Make.

```sh
make -C cli build
./cli/bin/pfm git
```

- **Keep a shell open.** On macOS and Linux, press `F2` or `Ctrl+G` to open a shell
  below the manual. Try `git status`. Pressing `Enter` runs commands immediately with your
  permissions. Use the same shortcut to read or search while a command runs.
  The shell keeps its directory, variables and output. Type `exit` to close it.
- **Review one command.** On any platform, press uppercase `R` or enter
  `:run echo hello`. Check the command and directory, press `Enter`, then type
  `yes` and press `Enter` to run. Press `Esc` to cancel.

The [PFM CLI Field Manual](https://platformfieldmanual.com/docs/pfm_cli/) covers
installation, keyboard shortcuts, scripts and coding agents. The [CLI README](cli/README.md)
documents this checkout.

## Choose a language

The site and CLI offer **65 languages**. Use the language menu
on the site or press `L` in `pfm`. Type `/` to filter by name or code, then press
`Enter` to save. To try Japanese for one session, run `./cli/bin/pfm --lang ja`.
Run `./cli/bin/pfm languages` to list the codes.

[English](src/content/docs/docs/pfm_cli.md), [German](src/content/docs/de/docs/pfm_cli.md),
[Spanish](src/content/docs/es/docs/pfm_cli.md), [French](src/content/docs/fr/docs/pfm_cli.md),
[Hindi](src/content/docs/hi/docs/pfm_cli.md), [Japanese](src/content/docs/ja/docs/pfm_cli.md)
and [Portuguese](src/content/docs/pt/docs/pfm_cli.md) have full interfaces, CLI guides
and separate site search indexes. The other 58 languages cover navigation, common
actions, quick help and sample searches. Most manuals, downloads and some warnings
remain in English. Shell commands and JSON retain their original text.

## Run it locally

Use Node.js 22.23.4 or later and npm. From the repository root, install the
locked dependencies and start the site with live reload.

```sh
npm ci
npm run dev
```

Build the site and check language switches, internal links and search indexes.

```sh
npm run build
npm run check:locales
python3 scripts/check_links.py
```

Run the CLI tests, coverage check and race detector with a C compiler installed.
The [CLI build guide](cli/README.md#build-it-yourself) also covers linting,
fuzzing and the live vulnerability scan.

```sh
make -C cli check-local
```

<details>
<summary>How the site, books and CLI fit together</summary>

The Astro site, books and offline CLI share the Markdown in
[`src/content/docs/`](src/content/docs/). [The category list](src/lib/categories.mjs)
sets the shelf order and manual addresses. The CLI shows the Command Bible in its
Commands view. The Tools list comes from [Cool Resources](src/data/resources.json).

On pushes to `main`, CI checks the site and publishes it to GitHub Pages. On a
release tag, CI builds the PDFs and EPUBs with Pandoc, signs each one and attaches
it to the release; the site links to the books there. The covers come from
[`scripts/dark_cover.py`](scripts/dark_cover.py). To build one PDF locally,
install Pandoc, Chrome and pypdf, then run `python3 scripts/build_pdfs.py kubernetes`.

To refresh the header and buttons, run `npm run render:readme`. The
[demo recorder](scripts/build_cli_video.py) produces the website videos and
the light and dark GIFs above.

</details>

<details>
<summary>How to extend a translation</summary>

Start with a shared catalog such as [Italian](cli/internal/locale/data/core/it.json).
The site keeps the selected language on shared English articles, for example
`/docs/helm/?lang=it`. English keeps its original URLs.

For a full interface, move the catalog to `cli/internal/locale/data/`, translate
the detailed messages and cautions, and add `cli/internal/ui/help.<code>.md`.
Add the matching site catalog in `src/i18n/`, an English fallback notice under
`src/content/i18n/` and the CLI guide under `src/content/docs/<code>/docs/`.
Keep commands, download paths and manual slugs unchanged.

</details>

<details>
<summary>How to release an edition</summary>

The version in [`package.json`](package.json) applies to the whole library.
Use a major version for changed addresses or removed or merged manuals, a minor
version for new manuals or sections, and a patch for corrections and figure fixes.

1. Update the version and add a `## [x.y.z] - YYYY-MM-DD` entry to
   [`CHANGELOG.md`](CHANGELOG.md). The site and [RSS feed](https://platformfieldmanual.com/changelog.xml)
   read the same file.
2. Run `python3 scripts/build_command_bible.py` and then `python3 scripts/build_complete.py`.
   Commit the regenerated files with the version, lockfile and changelog.
3. Run `python3 scripts/check_release.py`. Once the reviewed changes are on
   `main`, verify the site deployment and CLI checks for that commit.
4. Create and push a signed tag matching the edition. The release workflow
   publishes the release notes, books, tested CLI downloads and checksums.

```sh
version=$(node -p "require('./package.json').version")
python3 scripts/check_release.py --tag "v$version"
git tag -s "v$version" -m "Edition $version" && git push origin "v$version"
```

</details>

## Sources, security and licenses

See the [sources policy](https://platformfieldmanual.com/about/#sources-policy)
for how the manuals are checked. [Report an error](https://github.com/joshkor1982/platformfieldmanual/issues/new),
read [how to contribute](CONTRIBUTING.md),
or follow the [security policy](SECURITY.md) to report a vulnerability privately.

The code uses the [Apache License 2.0](LICENSE). The manuals use
[Creative Commons Attribution 4.0](LICENSE-MANUALS). You can share, translate and
adapt them with credit. [NOTICE](NOTICE) covers third-party material.
