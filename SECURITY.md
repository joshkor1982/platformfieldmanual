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
