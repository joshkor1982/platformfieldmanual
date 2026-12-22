# Security Policy

## Report a Vulnerability

Do not open a public issue. [Report it privately](https://github.com/joshkor1982/platformfieldmanual/security/advisories/new), or choose **Report a vulnerability** on this repository's **Security** tab. You need a GitHub account. Only the maintainer can read the report.

Say what the problem is and what it allows, how to reproduce it, and which edition you used.

This is a one-person project. Expect a reply within a week. A confirmed problem is fixed in a new edition, and an advisory is published with it.

## What Is Covered

- `pfm`, the terminal program in `cli/`.
- The site, and the workflows that build and publish it.
- A command in a manual that is unsafe as written, or that lacks a caution it needs.

Report a flaw in a tool that a manual describes to that tool's own maintainers.

## Supported Editions

Only the latest edition gets fixes. `pfm --version` prints yours.

## Check a Download

Each file of `pfm` carries signed proof of the workflow and commit that built it:

```console
$ gh attestation verify pfm-linux-amd64.tar.gz --repo joshkor1982/platformfieldmanual
```

Every PDF and EPUB is attached to a release and carries the same proof. Check any book, for example the complete edition:

```console
$ gh attestation verify platform-field-manual-complete-2.0.0.pdf --repo joshkor1982/platformfieldmanual
```

From the edition after 2.0.0, each release also carries that proof as one file, `platform-field-manual-<edition>.intoto.jsonl`. Download it beside the book to run the same check without asking GitHub for the proof:

```console
$ gh attestation verify helm.pdf --repo joshkor1982/platformfieldmanual --bundle platform-field-manual-<edition>.intoto.jsonl
```

A file that fails this check did not come from this repository. Do not open it.

## Official Addresses

The Platform Field Manual is published at two addresses only:

- The site: `https://platformfieldmanual.com`
- The source and the releases: `https://github.com/joshkor1982/platformfieldmanual`

The project has no other domain, no mirror and no mailing list, and it never sends files by email. The site asks for no account, no password and no payment. A page or a message that says otherwise is not from this project.

A PDF or EPUB from the site is a plain document. It runs no script, opens no link by itself and carries no attachment. If a file that claims to be a field manual asks to run something, to enable content or to sign in, close it and [report it](https://github.com/joshkor1982/platformfieldmanual/security/advisories/new).

