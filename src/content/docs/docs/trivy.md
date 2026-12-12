---
title: "Trivy Field Manual"
description: "Scan images, code, configuration, and clusters, then gate the pipeline on what you find."
sidebar:
  label: "Trivy"
  order: 49
---

Download the [Trivy PDF](/field-manuals/trivy.pdf) for offline use, the [EPUB](/field-manuals/epub/trivy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#trivy-field-manual).

## About This Manual

This manual covers Trivy for finding vulnerabilities, misconfigurations, secrets, and license problems in container images, source trees, infrastructure code, and SBOMs, turning those findings into pipeline gates, and running the Trivy Operator inside a cluster. It is for engineers who own a build pipeline or a cluster's security posture. You need a shell and, for image scans, a container engine or registry access; the [Pipelines manual](/docs/pipelines/) covers the CI systems the gate examples plug into.

It was checked against the official documentation on 2026-12-12 and written against **Trivy v0.77.0** (released 2026-12-01), the Trivy Operator 0.37.0 with its Helm chart 0.39.0 (2026-12-07), and `trivy-action` v0.36.0 (2026-04-22). Trivy is pre-1.0 and flags marked experimental change between releases, so recheck them with `trivy <command> --help` after an upgrade.

## What It Is

Trivy is an open source security scanner from Aqua Security. You point it at something you are about to ship, and it reports the known problems inside: an OS package with a published CVE (a Common Vulnerabilities and Exposures entry, the public ID for a known flaw), a Terraform bucket without encryption, an AWS key committed to a repository, or a dependency under a license your company does not allow.

Trivy scans before deploy. In the security chain this library describes, [Kyverno](/docs/kyverno/) admits or denies objects at the Kubernetes API server and [Falco](/docs/falco/) detects what running workloads do. Trivy's findings are only as fresh as its database and only as useful as the gate that acts on them, and it sees nothing about runtime behavior.

Every Trivy job has the same shape:

- Pick a target: an image, a directory, a repository, an SBOM (software bill of materials, an inventory of the packages inside an artifact), or a cluster.
- Pick the scanners: `vuln` (known vulnerabilities), `misconfig` (infrastructure-as-code checks), `secret` (credentials in files), `license`, and the experimental `crypto` scanner (added in v0.75) that inventories certificates and keys in an image.
- Filter the findings down to what you act on.
- Emit a report or an exit code.

The sections below follow that order.

## Install and Verify

Trivy is a single static binary. Install it with a package manager where one exists, or drop the binary from a GitHub release onto the host. The database it needs downloads on first use, so the install itself is quick and the first scan is slow.

Install on macOS or Linux with Homebrew:

```console
$ brew install trivy
```

Add the Debian or Ubuntu repository (one time), then install:

```console
$ wget -qO - https://aquasecurity.github.io/trivy-repo/deb/public.key | gpg --dearmor | sudo tee /usr/share/keyrings/trivy.gpg > /dev/null
```

Register the repository:

```console
$ echo "deb [signed-by=/usr/share/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main" | sudo tee -a /etc/apt/sources.list.d/trivy.list
```

Install the package:

```console
$ sudo apt-get update && sudo apt-get install trivy
```

Install a specific release RPM directly on RHEL-family hosts:

```console
$ sudo rpm -ivh https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.rpm
```

Run Trivy as a container instead of installing it, with the host's Docker socket and a persistent cache mounted in:

```console
$ docker run -v /var/run/docker.sock:/var/run/docker.sock -v $HOME/.cache/trivy:/root/.cache/trivy aquasec/trivy:0.77.0 image <image>
```

Print the CLI version and, once a scan has run, the metadata of the cached vulnerability database:

```console
$ trivy version
```

The official images live at `docker.io/aquasec/trivy`, `ghcr.io/aquasecurity/trivy`, and `public.ecr.aws/aquasecurity/trivy`. Pin the tag at minimum; `latest` moves with every release and your gates move with it. In CI, pin the image by digest after you verify it, as shown below.

The project also publishes an install script (`contrib/install.sh`), but the documented one-liner pipes the copy on the `main` branch straight into `sudo sh`. On any host you care about, download a pinned release and verify it instead.

### Verify the Binary Before You Run It

A scanner runs with access to your source, your registry credentials, and your CI secrets, so a tampered scanner is worth more to an attacker than most tools. Every Trivy release asset since v0.68.1 ships with a Sigstore bundle (`<asset>.sigstore.json`) that ties the file to the project's release workflow. The [Cosign manual](/docs/cosign/) explains keyless signatures; here you only need `cosign` v3 installed.

Download the release archive:

```console
$ curl -sSfLO https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz
```

Download its bundle:

```console
$ curl -sSfLO https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz.sigstore.json
```

Verify that the archive was signed by Trivy's release workflow for exactly this tag:

```console
$ cosign verify-blob trivy_0.77.0_Linux-64bit.tar.gz --bundle trivy_0.77.0_Linux-64bit.tar.gz.sigstore.json --certificate-oidc-issuer=https://token.actions.githubusercontent.com --certificate-identity 'https://github.com/aquasecurity/trivy/.github/workflows/reusable-release.yaml@refs/tags/v0.77.0'
```

A successful verification prints:

```text
Verified OK
```

On cosign v2 (2.4.0 or newer), add `--new-bundle-format` to the command. Only after it passes, extract the binary from the archive:

```console
$ tar -xzf trivy_0.77.0_Linux-64bit.tar.gz trivy
```

Install it on the `PATH`:

```console
$ sudo install -m 0755 trivy /usr/local/bin/trivy
```

The same `verify-blob` command works for the `.deb`, `.rpm`, and `.zip` assets. Verify the container image keylessly against the same project identity:

```console
$ cosign verify aquasec/trivy:0.77.0 --certificate-identity-regexp 'https://github\.com/aquasecurity/trivy/\.github/workflows/.+' --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Add `-o json` to that command and read `critical.image.docker-manifest-digest` from the output; use that digest (`aquasec/trivy@sha256:<digest>`) in pipelines so a re-pushed tag cannot change what runs.

### The March 2026 Release Compromise

Pinning and verification are not theoretical for Trivy. Aqua's security advisory describes a supply-chain attack in March 2026: on 2026-03-19, an attacker with stolen project credentials published a malicious Trivy v0.69.4 through the normal release channels (GitHub release assets, deb and rpm packages, and the GHCR, ECR Public, and Docker Hub images, including the `latest` tag), force-pushed 76 of 77 version tags of `aquasecurity/trivy-action` and all tags of `aquasecurity/setup-trivy` to credential-stealing code, and on 2026-03-22 pushed malicious `0.69.5` and `0.69.6` images to Docker Hub. The malicious artifacts were removed within hours, but every secret reachable from a pipeline that ran them must be treated as stolen.

What the advisory says protected people, and what to do now:

- Images referenced by digest, binaries built from source, and the Homebrew core formula were not affected. Pin by digest, not by tag.
- GitHub Actions referenced by full commit SHA were safe; mutable version tags were not. Pin `trivy-action` and every other third-party action to a full SHA.
- Releases protected by GitHub's immutable releases feature (Trivy v0.69.3 and later legitimate releases, `trivy-action` 0.35.0 and later) could not be rewritten. Verify the Sigstore bundle as shown above, and check that the signing time matches the release date.
- After the incident the old `trivy-action` tags `0.0.1` to `0.34.2` were deleted and re-created with a `v` prefix (`v0.34.0`, not `0.34.0`). Update old workflow references.
- If any pipeline ran Trivy v0.69.4, the `0.69.5` or `0.69.6` images, or `trivy-action` or `setup-trivy` by tag on 2026-03-19 or 2026-03-20, rotate every credential that pipeline could reach, and look for repositories named `tpcp-docs` in your GitHub organization, which the malware used as a fallback exfiltration channel.

Check when a bundle was signed (the Rekor transparency log's integrated time, in Unix seconds):

```console
$ jq -r '.verificationMaterial.tlogEntries[].integratedTime' trivy_0.77.0_Linux-64bit.tar.gz.sigstore.json
```

## The Databases and the Cache

A verified binary is half of Trivy; the other half is its data. The binary knows how to take things apart; the databases tell it what is wrong with the parts. Three of them matter, and all three are OCI artifacts pulled from a container registry, not files from a web server.

| Database | Artifact | Used For |
| --- | --- | --- |
| Vulnerability DB | `trivy-db` (tag `2`, the schema number) | Vulnerability scanning of OS and language packages |
| Java DB | `trivy-java-db` (tag `1`) | Identifying JAR, WAR, PAR, and EAR files by digest |
| Checks bundle | `trivy-checks` (tag `2`) | Misconfiguration checks; a copy is also embedded in the binary |

Trivy pulls each database from `mirror.gcr.io/aquasec` first and falls back to `ghcr.io/aquasecurity` on transient errors (HTTP 429 or 5xx). Everything lands in the cache directory, `$HOME/.cache/trivy` by default, under `db/`, `java-db/`, and the scan cache. The vulnerability DB is rebuilt upstream every 6 hours; its `metadata.json` carries a `NextUpdate` timestamp 24 hours out, and Trivy refreshes when that passes.

Print the cache location the binary will use:

```console
$ trivy -h | grep cache
```

Move the cache somewhere with room, for one run:

```console
$ trivy --cache-dir /var/lib/trivy image <image>
```

Download the vulnerability DB without scanning, which is how you warm a CI cache or a shared host:

```console
$ trivy image --download-db-only
```

Download the Java DB the same way:

```console
$ trivy image --download-java-db-only
```

Scan without touching the network for database updates:

```console
$ trivy image --skip-db-update --skip-java-db-update --skip-check-update <image>
```

Pull the databases from registries you run, in priority order, keeping the public one as a fallback:

```console
$ trivy image --db-repository registry.example.test/trivy-db:2 --db-repository ghcr.io/aquasecurity/trivy-db:2 <image>
```

:::note
Setting `--db-repository`, `--java-db-repository`, or `--checks-bundle-repository` replaces the default list. Include the official locations yourself if you want them kept as fallbacks. The checks bundle flag takes one value and falls back to the embedded checks, not to another registry.
:::

Remove the scan cache but keep the databases:

```console
$ trivy clean --scan-cache
```

Remove everything and start over:

```console
$ trivy clean --all
```

### Mirror the Databases Into an Airgap

Two routes work offline: host the OCI artifacts in an internal registry, or copy the extracted files straight into the cache directory. The registry route is the one that keeps itself fresh; the file route is for a single host behind a wall.

Copy the database artifacts into your registry with any OCI tool (crane, ORAS, regclient), then point every Trivy at them with `--db-repository`, `--java-db-repository`, and `--checks-bundle-repository`, or with the matching `db:` keys in `trivy.yaml`. Note the layer media types are not standard image layers (`application/vnd.aquasec.trivy.db.layer.v1.tar+gzip` and `application/vnd.aquasec.trivy.javadb.layer.v1.tar+gzip`); a registry or proxy that rejects unknown media types rejects these.

For the file route, on the connected side pull the vulnerability DB archive with ORAS:

```console
$ oras pull ghcr.io/aquasecurity/trivy-db:2
```

Extract `db.tar.gz` to reveal `trivy.db` and `metadata.json`:

```console
$ tar -xzf db.tar.gz
```

Or let Trivy itself fetch the two files into the current directory:

```console
$ trivy image --cache-dir . --download-db-only
```

Carry the files across. On the far side, place them under the cache directory:

```console
$ mkdir -p "$HOME/.cache/trivy/db" && cp trivy.db metadata.json "$HOME/.cache/trivy/db/"
```

The Java DB follows the same path with different names: pull `ghcr.io/aquasecurity/trivy-java-db:1`, extract `javadb.tar.gz` to get `trivy-java.db` and `metadata.json`, and place them under `java-db/` in the cache directory. The checks bundle needs no transfer; the binary falls back to the checks compiled in at release time.

Scan offline, telling Trivy not to try any download:

```console
$ trivy image --skip-db-update --skip-java-db-update --skip-check-update --offline-scan <image>
```

`--offline-scan` stops the Java analyzer from calling Maven Central to resolve dependencies; it has nothing to do with the databases. Expect incomplete Java dependency trees offline unless the local `~/.m2` cache is already populated.

Stop the version check and telemetry call home as well (both flags are needed; they share one request to `check.trivy.dev`):

```console
$ trivy image --skip-version-check --disable-telemetry <image>
```

## Scanning Images

Container images are the most common target. `trivy image` looks for the image in the local [Docker](/docs/docker/) Engine, then [containerd](/docs/containerd/), then [Podman](/docs/podman/), then a remote registry, and scans the first copy it finds. Vulnerability and secret scanning are on by default; misconfiguration and license scanning are not.

Scan an image by tag:

```console
$ trivy image registry.example.test/app:1.4.2
```

Scan by digest, which is what you pin in a gate so a moved tag cannot change the verdict:

```console
$ trivy image registry.example.test/app@sha256:<digest>
```

Show only what you would act on:

```console
$ trivy image --severity HIGH,CRITICAL --ignore-unfixed registry.example.test/app:1.4.2
```

`--ignore-unfixed` is shorthand for `--ignore-status affected,will_not_fix,fix_deferred,end_of_life`: it hides every finding the distribution has not shipped a fix for and leaves the ones you can fix today.

Run only the vulnerability scanner, which is the quick way to speed up a slow image scan:

```console
$ trivy image --scanners vuln registry.example.test/app:1.4.2
```

Scan only OS packages, or only language libraries:

```console
$ trivy image --pkg-types os registry.example.test/app:1.4.2
```

Force the source, skipping local engines and going straight to the registry:

```console
$ trivy image --image-src remote registry.example.test/app:1.4.2
```

Scan a different platform of a multi-arch image (the default is `linux/amd64`):

```console
$ trivy image --platform linux/arm64 registry.example.test/app:1.4.2
```

Scan a saved tarball (`docker save`, Podman, Buildah, Kaniko output all work):

```console
$ trivy image --input app.tar
```

Scan an OCI layout directory, optionally by tag or digest inside it:

```console
$ trivy image --input ./oci-layout/app@sha256:<digest>
```

Also audit the image configuration (the equivalent of its Dockerfile history) for misconfigurations and leaked environment variables:

```console
$ trivy image --image-config-scanners misconfig,secret registry.example.test/app:1.4.2
```

Log in to a private registry once; the credential store is the same one Docker uses:

```console
$ trivy registry login registry.example.test --username <user> --password-stdin
```

Refuse to scan an image above a size you trust, so a runaway layer cannot fill the scanner's disk (experimental):

```console
$ trivy image --max-image-size 10GB registry.example.test/app:1.4.2
```

Image scans are cached by image ID and layer ID, so a rescan of an unchanged image, or of a new image sharing base layers, is fast. The cache backend for images is a local BoltDB file, and only one process may hold it open; [Cache Is Locked by Another Process](#cache-is-locked-by-another-process) covers the error that produces.

## Scanning a Filesystem and a Repository

`trivy fs` scans a directory tree you already have; `trivy repo` scans a Git repository, local or remote, and records Git metadata in the report. Both target lock files and manifests (`package-lock.json`, `go.mod`, `Pipfile.lock`, `pom.xml`, and so on), not built artifacts: a JAR sitting in a source tree is not scanned by `fs` or `repo`, only by `image` and `rootfs`.

Scan the current project:

```console
$ trivy fs .
```

Scan a single lock file:

```console
$ trivy fs ./package-lock.json
```

Turn on every scanner for a source tree, which is what a merge gate usually wants:

```console
$ trivy fs --scanners vuln,misconfig,secret,license --severity HIGH,CRITICAL .
```

Show which direct dependency pulls in each vulnerable transitive one (table format only):

```console
$ trivy fs --dependency-tree --severity HIGH,CRITICAL .
```

Scan a remote repository without cloning it yourself:

```console
$ trivy repo https://github.com/<org>/<repo>
```

Scan a specific branch of a remote repository (`--tag <tag>` and `--commit <hash>` select a tag or a commit the same way):

```console
$ trivy repo --branch <branch> https://github.com/<org>/<repo>
```

Private repositories read `GITHUB_TOKEN` or `GITLAB_TOKEN` from the environment. `GITHUB_TOKEN` wins if both are set, so unset it before scanning a private GitLab repository.

Skip directories that are not yours to fix, by glob:

```console
$ trivy fs --skip-dirs "**/node_modules" --skip-dirs "**/.terraform" .
```

Teach Trivy that an oddly named file is a known format (here, a pip requirements file):

```console
$ trivy fs --file-patterns "pip:requirements-.*\.txt" .
```

Scan an unpacked root filesystem (an extracted image, a chroot, or a mounted volume) as if it were a running OS:

```console
$ trivy rootfs /mnt/rootfs
```

`fs` and `sbom` default to an in-memory scan cache, so they never contend for the BoltDB lock. `repo` uses the filesystem cache keyed by commit hash, and skips the cache entirely while the working tree is dirty.

## Misconfiguration Scanning

Vulnerabilities are only half of what ships; the configuration around the code ships too. `trivy config` evaluates infrastructure-as-code files against the checks bundle: Dockerfiles, Kubernetes manifests, Helm charts, Terraform (HCL, plan snapshots, and plan JSON), CloudFormation, Azure ARM, and Ansible. It detects the file type itself; point it at a directory and it finds the mix.

Scan a directory of mixed infrastructure code:

```console
$ trivy config ./deploy
```

Show only failures that matter:

```console
$ trivy config --severity HIGH,CRITICAL ./deploy
```

Include passing checks in the report, to prove a control is evaluated and not just absent:

```console
$ trivy config --include-non-failures ./deploy
```

Limit the scan to the formats you care about:

```console
$ trivy config --misconfig-scanners terraform,dockerfile .
```

Flag Kubernetes manifests that use APIs removed in a target version:

```console
$ trivy config --k8s-version 1.31.0 ./manifests
```

Render a [Helm](/docs/helm/) chart with the values you deploy before checking it; the overrides become part of the scanned artifact:

```console
$ trivy config --helm-values ./values-prod.yaml ./charts/app
```

Set single Helm values inline, exactly as `helm template --set` would:

```console
$ trivy config --helm-set image.tag=1.4.2 --helm-set-string replicas=3 ./charts/app
```

Tell the Helm renderer which Kubernetes version and API versions to assume, mirroring `helm template --kube-version` and `--api-versions`:

```console
$ trivy config --helm-kube-version 1.31.0 --helm-api-versions policy/v1/PodDisruptionBudget ./charts/app
```

Scan [Terraform](/docs/terraform/) with the variable file for one environment:

```console
$ trivy config --tf-vars prod.tfvars ./infrastructure
```

Scan what Terraform intends to do rather than what the source says, from a plan file:

```console
$ terraform show -json tfplan > tfplan.json && trivy config tfplan.json
```

Keep findings from downloaded third-party modules out of the report:

```console
$ trivy config --tf-exclude-downloaded-modules ./infrastructure
```

:::caution
Terraform scanning downloads remote modules and the CLI cannot turn that off. Scanning an untrusted configuration therefore makes network requests to hosts its author chose. Run `terraform init` yourself first so `.terraform/modules` is present, restrict egress from the scanner, and block instance metadata endpoints.
:::

Load your own Rego checks alongside the bundle, under a namespace you name:

```console
$ trivy config --config-check ./policy --check-namespaces user ./deploy
```

Suppress one finding at its source rather than directory-wide, with an inline comment carrying an expiry date. In Terraform, CloudFormation, Helm, and Dockerfile sources, place it immediately before the resource:

```hcl
#trivy:ignore:aws-s3-enable-logging:exp:2027-03-31   # <1>
resource "aws_s3_bucket" "scratch" {
  bucket = "scratch-example"
}
```

- `<1>` The check ID, long ID, or alias, then `:exp:` and a date in `yyyy-mm-dd`. The ignore stops working the day after, and the finding comes back.

Inline ignores only work for checks attached to a resource that exists. A check that fires on an absence (a Dockerfile with no `USER` line, `AVD-DS-0002`) cannot be ignored inline; use an ignore file, described in [Ignoring Findings](#ignoring-findings).

Misconfiguration scanning also runs inside `image`, `fs`, and `repo` when you ask for it with `--scanners misconfig`; `config` is the subcommand that does nothing else.

## Secret Scanning

Secret scanning is on by default in `image`, `fs`, and `repo`. Trivy walks every plaintext file (and compiled Python `.pyc` files) against built-in rules for AWS keys, GCP service accounts, GitHub and GitLab tokens, Slack tokens, private keys, and more, skipping lock files, images, archives, and `.git` by default. It also tries to detect the base image and skip those layers, because that is where most of the files are and almost none of the secrets.

Scan a source tree for secrets only:

```console
$ trivy fs --scanners secret .
```

Secrets baked into an image's `ENV` lines live in the image configuration, not in a file; `--image-config-scanners secret` (shown in [Scanning Images](#scanning-images)) covers them.

Tune the rules with a `trivy-secret.yaml` in the working directory, which Trivy loads automatically, or name one explicitly:

```console
$ trivy fs --secret-config ./ci/trivy-secret.yaml .
```

A configuration that enables only the rules you need runs far faster than the full set, and the file is also where you record known false positives:

```yaml
enable-builtin-rules:                        # <1>
  - aws-access-key-id
  - aws-secret-access-key
  - github-pat
  - private-key
allow-rules:                                 # <2>
  - id: test-fixtures
    description: synthetic keys used by the test suite
    path: ^testdata/
disable-allow-rules:                         # <3>
  - markdown
skip-patterns:                               # <4>
  - "**/.git/**"
  - "**/node_modules/**"
  - "**/vendor/**"
```

- `<1>` Only these built-in rules run. Use `disable-rules` instead when you want everything except a few; if both appear, `disable-rules` wins.
- `<2>` A match on `regex` or `path` is skipped. Allow rules can also sit inside a single rule.
- `<3>` Built-in allow rules can be switched off; Markdown files are skipped by default and this scans them.
- `<4>` This list replaces the default skip list entirely. Copy forward the defaults you still want.

Custom rules go in a `rules:` list with `id`, `category`, `title`, `severity`, and a Go `regex`; add `keywords` so Trivy can pre-filter files before running the regex. Trivy uses Go's `regexp` package: anchors need multi-line mode, `(?m)`, to mean line start and end.

## SBOMs

Trivy writes CycloneDX and SPDX bills of materials from any target, and reads them back as a target of its own. Generating the SBOM at build time and scanning the SBOM later is how you answer "where are we exposed" across a fleet without pulling a single image again.

Generate a CycloneDX SBOM for an image:

```console
$ trivy image --format cyclonedx --output app.cdx.json registry.example.test/app@sha256:<digest>
```

Generate SPDX JSON instead (`--format spdx` writes tag-value):

```console
$ trivy image --format spdx-json --output app.spdx.json registry.example.test/app@sha256:<digest>
```

Generate an SBOM for a source tree:

```console
$ trivy fs --format cyclonedx --output project.cdx.json .
```

:::note
`--format cyclonedx` and the SPDX formats turn security scanning off: the output is an inventory, not findings. Add `--scanners vuln` explicitly to produce a CycloneDX document that carries vulnerabilities as well. CycloneDX XML is not supported.
:::

Scan an SBOM for vulnerabilities; the format is detected automatically:

```console
$ trivy sbom app.cdx.json
```

Scan an SBOM for license problems as well:

```console
$ trivy sbom --scanners vuln,license app.spdx.json
```

Scan an SBOM attestation fetched from a registry with cosign:

```console
$ cosign verify-attestation --key cosign.pub --type cyclonedx registry.example.test/app@sha256:<digest> > app.cdx.intoto.jsonl
```

Then scan the attestation file:

```console
$ trivy sbom ./app.cdx.intoto.jsonl
```

Let an image scan use an SBOM already attached to the image in the registry (OCI referrers), skipping the layer pull:

```console
$ trivy image --sbom-sources oci registry.example.test/app@sha256:<digest>
```

Trivy puts its own properties into the SBOMs it writes (`aquasecurity:trivy:` prefixed) and uses them when scanning. SBOMs from other tools scan, but with less precision: expect some packages to be matched by name alone and some file paths to be missing. Trivy also finds `.spdx`, `.spdx.json`, `.cdx`, and `.cdx.json` files inside images and rootfs targets and scans their components.

## Ignoring Findings

Findings you have reviewed and accepted belong in a file that is versioned and reviewed, with an expiry date, never in a verbal agreement. Trivy reads `.trivyignore` from the working directory by default. Suppression happens after severity and status filtering, and `--show-suppressed` lists what was hidden so a reviewer can see it.

A plain `.trivyignore` holds one ID per line, with optional expiry:

```text
# Accepted: not reachable in our configuration     # <1>
CVE-2024-12345
# Accepted until the upstream fix lands            # <2>
CVE-2025-23456 exp:2027-01-31
# Dockerfile check we cannot satisfy on this image # <3>
AVD-DS-0002
# Secret rule that fires on our test fixtures      # <4>
aws-account-id
```

- `<1>` Vulnerability IDs, misconfiguration check IDs, secret rule IDs, and license names all go in the same file.
- `<2>` `exp:yyyy-mm-dd` makes the ignore lapse. Trivy reports the finding again from that date.
- `<3>` The directory-wide way to ignore an absence check that inline comments cannot reach.
- `<4>` Secret rule IDs are the built-in rule names.

The YAML form, `.trivyignore.yaml`, scopes each ignore to paths or packages and records the reason beside it. It is marked experimental, so you must name it with `--ignorefile`:

```yaml
vulnerabilities:
  - id: CVE-2024-12345
    purls:                                        # <1>
      - "pkg:deb/debian/libssl3"
    expired_at: 2027-01-31                        # <2>
    statement: Not reachable; TLS is terminated upstream   # <3>
misconfigurations:
  - id: AVD-DS-0002
    paths:                                        # <4>
      - "build/Dockerfile.tools"
    statement: Tooling image runs as root by design
secrets:
  - id: aws-access-key-id
    paths:
      - "testdata/aws.secret"
licenses:
  - id: GPL-3.0
```

- `<1>` Ignore only for these packages (vulnerabilities only). Without `purls` the ignore applies to every package.
- `<2>` Same expiry semantics as `exp:` in the plain file.
- `<3>` Free text, shown in the suppressed-findings table, not used for matching.
- `<4>` Ignore only in these files. For a dependency manifest, the path is the lock file.

Scan with the YAML ignore file and list what it suppressed:

```console
$ trivy image --ignorefile ./.trivyignore.yaml --show-suppressed registry.example.test/app:1.4.2
```

Disable ignore files entirely, for an audit run that must see everything:

```console
$ trivy image --ignorefile "" registry.example.test/app:1.4.2
```

Filter with a Rego policy when the rule is about a property rather than an ID (also experimental). The package must be `trivy` and the rule must be `ignore`:

```rego
package trivy

default ignore = false

ignore {
    input.Type == "vulnerability"       # <1>
    input.PkgName == "example-sdk"
    input.Severity != "CRITICAL"
}
```

- `<1>` `Type` is one of `vulnerability`, `misconfiguration`, `secret`, or `license`; the rest of `input` is the finding as it appears in `--format json`.

Apply the policy:

```console
$ trivy image --ignore-policy ./policy/ignore.rego registry.example.test/app:1.4.2
```

Apply a VEX statement from a producer who has already triaged a CVE as not exploitable in their product (OpenVEX, CSAF, or CycloneDX VEX):

```console
$ trivy image --vex ./vendor.openvex.json --show-suppressed registry.example.test/app:1.4.2
```

Use the community VEX Hub repository, which Trivy fetches from GitHub (set `GITHUB_TOKEN` to avoid API rate limits):

```console
$ trivy image --vex repo registry.example.test/app:1.4.2
```

## Report Formats

A scan is only useful once its findings reach a person or a tool that acts on them. Trivy's default table has two parts since the summary table arrived: a per-target summary of counts by scanner, then a detailed table per target. `--format` chooses JSON, SARIF, a GitHub dependency snapshot, an SBOM format, `cosign-vuln` for attestation, or a Go template.

Write JSON, the format every other format can be derived from:

```console
$ trivy image --format json --output report.json registry.example.test/app:1.4.2
```

Write SARIF for GitHub code scanning or SonarQube:

```console
$ trivy image --format sarif --output report.sarif registry.example.test/app:1.4.2
```

Write a GitHub dependency snapshot for the repository's dependency graph:

```console
$ trivy image --format github --output report.gsbom registry.example.test/app:1.4.2
```

Show only the summary table, or only the detailed tables (experimental):

```console
$ trivy image --table-mode summary registry.example.test/app:1.4.2
```

Render with a template shipped in the release (`contrib/` in the source tree, `/usr/local/share/trivy/templates/` from the RPM, `/contrib` in the container image):

```console
$ trivy image --format template --template "@contrib/junit.tpl" --output junit.xml registry.example.test/app:1.4.2
```

Write an HTML report for people who do not read JSON:

```console
$ trivy image --format template --template "@contrib/html.tpl" --output report.html registry.example.test/app:1.4.2
```

Count findings inline with a template of your own (sprig functions are available):

```console
$ trivy image --format template --template '{{- $c := 0 }}{{- range . }}{{- range .Vulnerabilities }}{{- if eq .Severity "CRITICAL" }}{{- $c = add $c 1 }}{{- end }}{{- end }}{{- end }}critical={{ $c }}' registry.example.test/app:1.4.2
```

:::caution
Templates can read environment variables and write them into the report. Only use template files from sources you trust, and use absolute paths when the working directory holds untrusted code.
:::

Scan once, convert many times. Keep the full JSON and derive the rest from it:

```console
$ trivy convert --format sarif --output report.sarif report.json
```

Convert with a filter, and gate on the converted view:

```console
$ trivy convert --format table --severity CRITICAL --exit-code 1 report.json
```

The JSON report lists every package, not just vulnerable ones, because `--list-all-pkgs` defaults to true; `--list-all-pkgs=false` shrinks it. `convert` accepts the same `--ignorefile`, `--ignore-policy`, `--severity`, and `--exit-code` flags as a scan, but not reports from `trivy k8s`.

## The Configuration File

Once the flags for a scan settle, move them into a file the pipeline owns. Anything you pass as a flag can live in `trivy.yaml`, loaded from the working directory or named with `--config`. Every flag also has an environment variable form: prefix `TRIVY_`, uppercase, hyphens to underscores (`TRIVY_SEVERITY`, `TRIVY_EXIT_CODE`, `TRIVY_CACHE_DIR`, `TRIVY_NO_PROGRESS`). Precedence is flags, then environment variables, then the file.

Write the full default configuration to `trivy-default.yaml` to see every key:

```console
$ trivy --generate-default-config
```

A pipeline-owned configuration that sets the gate, the database mirrors, and the ignore file in one place:

```yaml
severity:
  - HIGH
  - CRITICAL
exit-code: 1
ignorefile: /opt/ci/trivyignore.yaml
vulnerability:
  ignore-unfixed: true
scan:
  scanners:
    - vuln
    - secret
  skip-dirs:
    - "**/node_modules"
db:
  repository:
    - registry.example.test/trivy-db:2
    - mirror.gcr.io/aquasec/trivy-db:2
  java-repository:
    - registry.example.test/trivy-java-db:1
    - mirror.gcr.io/aquasec/trivy-java-db:1
misconfiguration:
  checks-bundle-repository: registry.example.test/trivy-checks:2
cache:
  dir: /var/lib/trivy
```

Run with it:

```console
$ trivy image --config /opt/ci/trivy.yaml registry.example.test/app@sha256:<digest>
```

Image mirrors (experimental) also live here, keyed by source host; use `index.docker.io` for Docker Hub even when you write bare image names:

```yaml
registry:
  mirrors:
    index.docker.io:
      - mirror.gcr.io
```

## Exit Codes and Pipeline Gates

Trivy exits 0 whether or not it finds anything, until you say otherwise. `--exit-code` sets the code returned when any finding survives your filters, so the filters are the policy and the exit code is the enforcement.

Fail on anything HIGH or CRITICAL that has a fix:

```console
$ trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed registry.example.test/app@sha256:<digest>
```

Also fail when the base OS has reached end of life, which otherwise shows up as a suspiciously clean report:

```console
$ trivy image --exit-code 1 --exit-on-eol 2 --severity CRITICAL registry.example.test/app@sha256:<digest>
```

Gate infrastructure code the same way:

```console
$ trivy config --exit-code 1 --severity HIGH,CRITICAL ./deploy
```

The usual pipeline shape is two runs: one that writes the full report as an artifact with `--exit-code 0`, and one that gates with `--exit-code 1` on the narrow filter. Keep the filter in a `trivy.yaml` the pipeline owns, not in the repository under review; a checkout can carry its own `trivy.yaml`, `.trivyignore`, and `trivy-secret.yaml`, and Trivy loads them from the working directory.

Point Trivy at a trusted configuration and refuse the checkout's own ignore files:

```console
$ trivy fs --config /opt/ci/trivy.yaml --ignorefile "" --secret-config "" .
```

### GitHub Actions

The official action installs Trivy and runs one scan. Pin it to a full commit SHA, not a tag: in March 2026 an attacker rewrote almost every `trivy-action` tag (see [The March 2026 Release Compromise](#the-march-2026-release-compromise)), and only SHA references were immune. This job builds the image, writes SARIF (Static Analysis Results Interchange Format, the format GitHub's Security tab reads), then gates in a second step:

```yaml
name: scan
on:
  pull_request:
  push:
    branches: [main]
jobs:
  trivy:
    runs-on: ubuntu-24.04
    permissions:
      contents: read
      security-events: write                              # <1>
    steps:
      - uses: actions/checkout@v4
      - name: Build image
        run: docker build -t app:${{ github.sha }} .
      - name: Scan for the Security tab
        uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25  # v0.36.0  <2>
        with:
          version: v0.77.0
          image-ref: app:${{ github.sha }}
          format: sarif
          output: trivy.sarif
          severity: HIGH,CRITICAL
      - uses: github/codeql-action/upload-sarif@v4
        if: always()                                        # <3>
        with:
          sarif_file: trivy.sarif
      - name: Gate
        uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25  # v0.36.0
        with:
          image-ref: app:${{ github.sha }}
          exit-code: "1"                                    # <4>
          severity: HIGH,CRITICAL
          ignore-unfixed: "true"
          skip-setup-trivy: "true"                          # <5>
```

- `<1>` Required to upload SARIF.
- `<2>` The SHA is the commit behind the immutable v0.36.0 release; the comment keeps it readable. Action v0.36.0 installs Trivy v0.70.0 by default, so set `version:` to the release you have tested.
- `<3>` Upload even when a later step fails.
- `<4>` The gate. The first step left `exit-code` unset so the SARIF upload always runs.
- `<5>` The first step already installed Trivy; skip the setup the second time.

Apply the same rule to `actions/checkout` and `github/codeql-action`: in a pipeline that holds secrets, replace each tag with the full SHA of the release you reviewed.

Other useful inputs: `scan-type` (`image`, `fs`, `repo`, `config`, `rootfs`, `sbom`), `scan-ref` for a path, `scanners`, `trivyignores` for one or more ignore files, `trivy-config` for a `trivy.yaml`, and `cache: "false"` to turn the action's database cache off.

### GitLab CI

[GitLab](/docs/gitlab/) ships a Trivy-based container scanning template; include it and the job appears with no further configuration:

```yaml
include:
  - template: Security/Container-Scanning.gitlab-ci.yml
```

For full control, run the official image against something already pushed to the project registry:

```yaml
container_scanning:
  image:
    name: docker.io/aquasec/trivy:0.77.0
    entrypoint: [""]                                      # <1>
  variables:
    GIT_STRATEGY: none
    TRIVY_USERNAME: "$CI_REGISTRY_USER"                   # <2>
    TRIVY_PASSWORD: "$CI_REGISTRY_PASSWORD"
    TRIVY_AUTH_URL: "$CI_REGISTRY"
    TRIVY_NO_PROGRESS: "true"
    TRIVY_CACHE_DIR: ".trivycache/"                       # <3>
    FULL_IMAGE_NAME: $CI_REGISTRY_IMAGE:$CI_COMMIT_REF_SLUG
  script:
    - trivy image --download-db-only
    - trivy image --exit-code 0 --format template --template "@/contrib/gitlab.tpl" --output "$CI_PROJECT_DIR/gl-container-scanning-report.json" "$FULL_IMAGE_NAME"
    - trivy image --exit-code 1 --severity CRITICAL --ignore-unfixed "$FULL_IMAGE_NAME"   # <4>
  cache:
    paths:
      - .trivycache/
  artifacts:
    when: always
    reports:
      container_scanning: gl-container-scanning-report.json
```

- `<1>` The image's entrypoint is `trivy`; clear it so `script:` lines run as commands.
- `<2>` Registry credentials from the job, read by Trivy from the environment.
- `<3>` Cache the database between jobs so each run does not download it again.
- `<4>` The gate, after the report has been written.

The image ships its templates under `/contrib`, so `@/contrib/gitlab.tpl` resolves inside the container. `gitlab-codequality.tpl` produces a Code Quality report for editions without the container scanning widget.

## Deploy Trivy

Scanning in CI covers what you are about to ship; two long-running forms of Trivy cover what else a fleet needs. The Trivy Operator runs inside a cluster and keeps scanning what is already running, including images that were clean months ago and have new CVEs today. A Trivy server holds the vulnerability database for a fleet of clients so each host does not download its own copy. Deploy the Operator on Kubernetes; deploy the server however your hosts run, including with Compose.

### On Kubernetes With Helm

Choose the Trivy Operator, not the CLI, when you need standing security state for workloads already deployed. It watches every [Kubernetes](/docs/kubernetes/) workload, scans the image of every current ReplicaSet (and other controllers) as it appears, audits the workload specification, and stores the results as custom resources next to the workload. You read security state with `kubectl`, and reports disappear with the workload they belong to because the operator sets owner references. The project publishes the official chart, [`aqua/trivy-operator` on Artifact Hub](https://artifacthub.io/packages/helm/trivy-operator/trivy-operator).

Add the chart repository:

```console
$ helm repo add aqua https://aquasecurity.github.io/helm-charts/
```

Refresh the index:

```console
$ helm repo update
```

:::caution
The install creates a namespace, cluster roles, and scan jobs that pull and unpack every image in the namespaces it watches. Check the kubeconfig context first, and start with a namespace selector if the cluster is large.
:::

Save the settings you are likely to change as `values.yaml`:

```yaml
trivy:
  ignoreUnfixed: true          # mirrors --ignore-unfixed on the CLI
  severity: "HIGH,CRITICAL"    # mirrors --severity
operator:
  builtInTrivyServer: false    # true runs a bundled server instead of Standalone mode
```

Install the operator into its own namespace, pinned to the chart version this manual checked:

```console
$ helm install trivy-operator aqua/trivy-operator --namespace trivy-system --create-namespace --version 0.39.0 -f values.yaml
```

The operator documentation also names an OCI location, `oci://ghcr.io/aquasecurity/helm-charts/trivy-operator`, but on 2026-12-09 that repository held chart versions only up to 0.32.1. Install current charts from the chart repository above.

Confirm the deployment is available:

```console
$ kubectl get deployment -n trivy-system
```

Read the operator log if it is not:

```console
$ kubectl logs deployment/trivy-operator -n trivy-system
```

### On Kubernetes With Manifests

Use the static bundle only where Helm is not an option; it has no values file, so every setting above becomes a manifest edit instead. The project builds one from the same source as the chart, tagged to the Operator's own release:

```console
$ kubectl apply -f https://raw.githubusercontent.com/aquasecurity/trivy-operator/v0.37.0/deploy/static/trivy-operator.yaml
```

This installs into `trivy-system` and scans every namespace except `kube-system` and `trivy-system`, the same defaults as the chart. Confirm the deployment the same way as after a Helm install.

### With Docker Compose

Choose a Trivy server for a fleet of hosts or CI runners that should share one vulnerability database instead of each downloading its own, as [The Databases and the Cache](#the-databases-and-the-cache) describes. Generate a token and put it where Compose reads variables from, not in the compose file itself:

```console
$ echo "TRIVY_TOKEN=$(openssl rand -hex 32)" > .env
```

Save this as `compose.yaml`, in the same directory as `.env`:

```yaml
services:
  trivy-server:
    image: aquasec/trivy:0.77.0
    command: ["server", "--listen", "0.0.0.0:4954", "--token", "${TRIVY_TOKEN}"]
    ports:
      - "4954:4954"
    volumes:
      - trivy_cache:/root/.cache/trivy
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:4954/healthz"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

volumes:
  trivy_cache:
```

`docker compose` reads `.env` automatically and substitutes `${TRIVY_TOKEN}` before the container starts, so the token itself never appears in `compose.yaml`. Keep `.env` out of git. Start it:

```console
$ docker compose up -d
```

Confirm the container is running and healthy:

```console
$ docker compose ps
```

Check the server answers:

```console
$ curl -s http://127.0.0.1:4954/healthz
```

Point a client at it from another host, with the same token:

```console
$ trivy image --server http://scan.example.test:4954 --token "$(grep -oP '(?<=TRIVY_TOKEN=).*' .env)" registry.example.test/app:1.4.2
```

What runs where: vulnerability and license matching happen on the server; misconfiguration and secret scanning happen on the client, which sends the server only results (with secrets masked), and the client still needs the checks bundle (or its embedded copy). `trivy config` and `trivy k8s` do not use the server. Run several servers, or a server plus standalone scanners, against one Redis so they share the scan cache, with `--cache-backend redis://cache.example.test:6379 --redis-tls` added to the `command` list.

:::caution
The token gates the scan and cache APIs together; any client that holds it can write and delete shared cache entries that other clients' scans depend on. The server speaks plain HTTP. Put a TLS-terminating proxy in front of it, restrict the network, and run separate servers with separate cache storage for client populations that do not trust each other.
:::

### Read the Reports

The operator writes one `VulnerabilityReport` per container (named `<kind>-<name>-<container>`), one `ConfigAuditReport` per workload (`<kind>-<name>`), and one `ExposedSecretReport` per container, all in the workload's namespace. Cluster-scoped kinds (`ClusterConfigAuditReport`, `ClusterRbacAssessmentReport`, `ClusterComplianceReport`, and others) cover objects without a namespace.

List vulnerability counts by severity for every scanned container in a namespace:

```console
$ kubectl get vulnerabilityreports -n <namespace> -o wide
```

List configuration audit results across the cluster:

```console
$ kubectl get configauditreports -A -o wide
```

List exposed secrets found in images:

```console
$ kubectl get exposedsecretreports -A -o wide
```

Use the short names when typing:

```console
$ kubectl get vuln,configaudit -A
```

Read one report in full:

```console
$ kubectl describe vulnerabilityreport <report> -n <namespace>
```

Pull just the CRITICAL findings out of a report with `jq`:

```console
$ kubectl get vulnerabilityreport <report> -n <namespace> -o json | jq '.report.vulnerabilities[] | select(.severity=="CRITICAL") | {resource, installedVersion, fixedVersion, vulnerabilityID}'
```

Find every report that names one CVE across the cluster:

```console
$ kubectl get vulnerabilityreports -A -o json | jq -r '.items[] | select(.report.vulnerabilities[]?.vulnerabilityID=="CVE-2025-12345") | "\(.metadata.namespace)/\(.metadata.name)"'
```

Reports carry a TTL (`OPERATOR_SCANNER_REPORT_TTL`, 24 hours by default). When a report expires or you delete it, the operator rescans the workload and writes a fresh one, which is how new database content reaches old workloads. Force a rescan:

```console
$ kubectl delete vulnerabilityreport <report> -n <namespace>
```

### Operate It Behind a Wall

In its default `Standalone` mode every scan job downloads the database into an `emptyDir`, which is slow and invites rate limiting. Switch the operator to client-server mode against a server you run, by patching its ConfigMap:

```console
$ kubectl patch cm trivy-operator-trivy-config -n trivy-system --type merge -p '{"data":{"trivy.mode":"ClientServer","trivy.serverURL":"http://trivy-server.trivy-system:4954"}}'
```

Or let the chart run the server for you by setting `operator.builtInTrivyServer=true` at install. For an internal database mirror, set `trivy.dbRepository` and `trivy.javaDbRepository` in the same ConfigMap, and `trivy.repository` and `trivy.tag` to an image your cluster can pull. The operator chart's `trivy.ignoreUnfixed`, `trivy.severity`, `trivy.ignoreFile`, and `trivy.ignorePolicy` values apply the same filters this manual describes for the CLI, cluster-wide.

:::caution
`helm uninstall` leaves the CRDs in place, and deleting a CRD deletes every report of that kind. Export the reports you need before removing `vulnerabilityreports.aquasecurity.github.io` and its siblings.
:::

Both of these are a lab starting point. Run the Operator with more than one replica only where its leader election is configured, run the Compose server behind the TLS proxy named above before it crosses any network you do not control, and see the [Secrets manual](/docs/secrets/) for keeping the server token and any registry credentials out of git.

## When It Breaks

### Database Download Fails

Symptom: `FATAL failed to download vulnerability DB`, or a `DENIED: denied` from `ghcr.io/token`, or an HTTP 429.

Check which registries the binary is trying, and whether the network allows them:

```console
$ trivy image --debug --download-db-only
```

The default hosts are `mirror.gcr.io` (plus `googlecode.l.googleusercontent.com`) and `ghcr.io` (plus `pkg-containers.githubusercontent.com`); a proxy needs `HTTPS_PROXY` set and a private CA needs `--cacert` or `SSL_CERT_FILE`.

A `DENIED` from GHCR usually means a stale token in the local Docker credential store or an expired `GITHUB_TOKEN` in the environment. Clear it:

```console
$ docker logout ghcr.io
```

Then unset the variable and retry:

```console
$ unset GITHUB_TOKEN && trivy image --download-db-only
```

A 429 is rate limiting on the public registries. `GITHUB_TOKEN` does not raise the limit for the database. Point `--db-repository` at a mirror you run, and in CI cache `TRIVY_CACHE_DIR` so each job does not pull a fresh copy. If the failure is a corrupt or half-written database, remove it and pull again:

```console
$ trivy clean --vuln-db --java-db
```

### The Scan Is Slow or Times Out

Symptom: `analyze error: timeout: context deadline exceeded`, or an image scan that takes many minutes.

The default timeout is 5 minutes; Java images and large images need more:

```console
$ trivy image --timeout 15m registry.example.test/app:1.4.2
```

Secret scanning walks every file. Prove it is the cost by dropping it once:

```console
$ trivy image --scanners vuln registry.example.test/app:1.4.2
```

Then keep it but narrow it: `--skip-dirs` for large trees you do not own, and `enable-builtin-rules` in `trivy-secret.yaml` for only the rule families you need. For Java, download the Java DB ahead of time with `--download-java-db-only` and populate `~/.m2` before scanning so Trivy is not resolving POMs from Maven Central mid-scan. If the host is running out of disk during a scan (`no space left on device` under `/tmp`), move `TMPDIR` to a larger volume and lower `--parallel`:

```console
$ TMPDIR=/var/tmp/trivy trivy image --parallel 1 registry.example.test/app:1.4.2
```

### Cache Is Locked by Another Process

Symptom: `cache may be in use by another process`.

The filesystem scan cache is BoltDB, and one process owns the lock. Either run concurrent image scans with an in-memory cache:

```console
$ trivy image --cache-backend memory registry.example.test/app:1.4.2
```

Or give each process its own `--cache-dir`, or move the fleet to a Redis cache. A server that holds the lock also blocks standalone scans on the same host.

### False Positives

Symptom: a finding that does not apply: a package the vendor already patched with a backport, a CVE in code you never call, a check that cannot apply to this image.

Check the status first; many "false positives" are `will_not_fix` or `fix_deferred`, which `--ignore-unfixed` hides:

```console
$ trivy image --format json registry.example.test/app:1.4.2 | jq '.Results[].Vulnerabilities[]? | {VulnerabilityID, PkgName, Status, SeveritySource}'
```

Trivy takes severity from the OS vendor's advisory when it has one (`SeveritySource` tells you which), and skips packages from third-party repositories (EPEL, vendor repos) because official advisories do not cover them. A package misclassified as third-party is a false negative, not a false positive; report it upstream. For the rest, suppress with a reason and an expiry: `.trivyignore.yaml` for your own decisions, `--vex` for the producer's, and `--ignore-policy` for rules about properties. Switch `--detection-priority` only with care: `precise` (the default) minimizes false positives and `comprehensive` trades them for coverage. Run with `--show-suppressed` from time to time, as in [Ignoring Findings](#ignoring-findings), so the ignore file stays honest.

### OS Not Detected

Symptom: `WARN OS is not detected and vulnerabilities in OS packages are not detected`, with a report that lists only language packages.

For `fs` and `repo` this is normal: they scan projects, not operating systems. For an image or rootfs it means Trivy found no release file it recognizes, or found one for a distribution it does not support. Check the OS the image actually carries:

```console
$ trivy image --format json registry.example.test/app:1.4.2 | jq '.Metadata.OS'
```

Compare against the supported list at [https://trivy.dev/docs/latest/guide/coverage/os/](https://trivy.dev/docs/latest/guide/coverage/os/) (Alpine, Debian, Ubuntu, RHEL and its rebuilds, Amazon Linux, SUSE, Azure Linux, Photon, Wolfi, Chainguard, Bottlerocket, and a few more). Distroless and scratch images have no OS layer and report nothing for OS packages by design. For a rebuilt or renamed distribution with compatible advisories, name it explicitly (experimental):

```console
$ trivy image --distro debian/12 registry.example.test/app:1.4.2
```

An OS that is supported but past end of life produces the warning `This OS version is no longer supported by the distribution` and a count that is too low to trust. Make the gate catch it with `--exit-on-eol`.

### Rate Limits From Maven Central or GitHub

Symptom: `remote Maven repository returned 429 Too Many Requests`, or `API rate limit exceeded` when using `--vex repo`.

Maven Central blocks the IP for the time in `Retry-After`, and Trivy fails fast rather than extend the block. Populate the local Maven cache before scanning (`mvn dependency:resolve`, or `mvn install -DskipTests` for multi-module projects), cache `~/.m2` in CI, or configure `scan.maven.mirrors` in `trivy.yaml`. To stop remote lookups entirely, accepting an incomplete tree for anything not already cached:

```console
$ trivy fs --offline-scan .
```

The VEX Hub repository is fetched through the GitHub API, which rate-limits anonymous callers. Authenticate:

```console
$ GITHUB_TOKEN=<token> trivy image --vex repo registry.example.test/app:1.4.2
```

### Air-Gap Database Is Stale

Symptom: scans in the disconnected environment stop finding recent CVEs, or `trivy version` shows a `NextUpdate` far in the past and `--skip-db-update` is in every command so nobody notices.

Read the database metadata on the offline host:

```console
$ cat "$HOME/.cache/trivy/db/metadata.json"
```

`UpdatedAt` is when the database was built; `DownloadedAt` is when this copy arrived. Upstream rebuilds every 6 hours, so a copy more than a day or two old is already behind. Fix the process, not the host: schedule the transfer, and make the far side check `UpdatedAt` against a freshness limit before it trusts a scan. In client-server mode, poll the server's `/version` endpoint and alert when `UpdatedAt` ages past your limit. If a scan ever reports `--skip-update cannot be specified with the old DB schema`, the carried files are from an incompatible schema; pull `trivy-db:2` again with a current binary.

### Image Not Found

Symptom: `unable to initialize an image scanner` followed by four errors, one each for Docker, containerd, Podman, and the remote registry.

Trivy tried every source. Read the remote error last; `MANIFEST_UNKNOWN` is a typo or a missing tag, and an authentication error means `trivy registry login` or `TRIVY_USERNAME` and `TRIVY_PASSWORD`. A Docker socket in a non-default place needs `--docker-host` or `DOCKER_HOST`; containerd needs `CONTAINERD_ADDRESS` and, for images pulled by Kubernetes, `CONTAINERD_NAMESPACE=k8s.io`; Podman needs its socket running. A registry with a private CA fails with `x509: certificate signed by unknown authority`; trust the CA rather than reaching for `--insecure`:

```console
$ trivy image --cacert /etc/ssl/certs/internal-ca.pem registry.example.test/app:1.4.2
```

## Quick Reference

The commands you reach for most, in the order this manual presents them. Replace `<image>` with a tag or, better, a digest reference.

| Command | Does |
| --- | --- |
| `trivy version` | CLI version and cached DB metadata |
| `trivy image --download-db-only` | Fetch or refresh the vulnerability DB, no scan |
| `trivy image --download-java-db-only` | Fetch the Java DB |
| `trivy clean --all` | Wipe caches and databases |
| `trivy image <image>` | Vulnerabilities and secrets in an image |
| `trivy image --severity HIGH,CRITICAL --ignore-unfixed <image>` | Only fixable, serious findings |
| `trivy image --exit-code 1 --severity CRITICAL <image>` | Fail the pipeline on CRITICAL |
| `trivy image --exit-on-eol 1 <image>` | Fail when the OS is end of life |
| `trivy image --input app.tar` | Scan a saved image tarball |
| `trivy image --platform linux/arm64 <image>` | Scan another architecture |
| `trivy image --image-config-scanners misconfig,secret <image>` | Audit the image configuration too |
| `trivy image --scanners vuln <image>` | Skip secret scanning for speed |
| `trivy fs --scanners vuln,misconfig,secret .` | Full source-tree scan |
| `trivy fs --dependency-tree .` | Show which direct dependency pulls in each finding |
| `trivy repo https://github.com/<org>/<repo>` | Scan a remote repository |
| `trivy rootfs /mnt/rootfs` | Scan an unpacked filesystem as an OS |
| `trivy config ./deploy` | Misconfigurations in IaC |
| `trivy config --helm-values values.yaml ./chart` | Render a chart with your values first |
| `trivy config --tf-vars prod.tfvars ./tf` | Terraform with a variable file |
| `trivy config tfplan.json` | Scan a Terraform plan |
| `trivy fs --secret-config trivy-secret.yaml .` | Secret scan with tuned rules |
| `trivy image --format cyclonedx -o app.cdx.json <image>` | Write a CycloneDX SBOM |
| `trivy image --format spdx-json -o app.spdx.json <image>` | Write an SPDX JSON SBOM |
| `trivy sbom app.cdx.json` | Scan an SBOM for vulnerabilities |
| `trivy image --ignorefile .trivyignore.yaml --show-suppressed <image>` | Apply ignores and list what they hid |
| `trivy image --vex vendor.openvex.json <image>` | Apply a VEX statement |
| `trivy image --format json -o r.json <image>` | Full JSON report |
| `trivy image --format sarif -o r.sarif <image>` | SARIF for code scanning |
| `trivy convert --format table --severity CRITICAL r.json` | Re-render a JSON report |
| `trivy server --listen 0.0.0.0:4954 --token <t>` | Run a shared database server |
| `trivy image --server http://<host>:4954 --token <t> <image>` | Scan through the server |
| `trivy image --skip-db-update --offline-scan <image>` | Scan with no network |
| `trivy --generate-default-config` | Dump every config key to `trivy-default.yaml` |
| `helm install trivy-operator aqua/trivy-operator -n trivy-system --create-namespace --version 0.39.0` | Deploy the Operator |
| `kubectl apply -f https://raw.githubusercontent.com/aquasecurity/trivy-operator/v0.37.0/deploy/static/trivy-operator.yaml` | Deploy the Operator without Helm |
| `docker compose up -d` (Trivy server) | Deploy a shared server for a fleet |
| `kubectl get vuln,configaudit -A` | Operator reports across the cluster |

## Sources

- [https://trivy.dev/docs/latest/](https://trivy.dev/docs/latest/) (Trivy documentation, read 2026-11-16)
- [https://trivy.dev/docs/latest/getting-started/installation/](https://trivy.dev/docs/latest/getting-started/installation/) (install methods and official image locations)
- [https://trivy.dev/docs/latest/getting-started/signature-verification/](https://trivy.dev/docs/latest/getting-started/signature-verification/) (cosign verification of releases and images)
- [https://trivy.dev/docs/latest/guide/configuration/db/](https://trivy.dev/docs/latest/guide/configuration/db/) (databases, default locations, repository flags, `trivy clean`)
- [https://trivy.dev/docs/latest/guide/advanced/air-gap/](https://trivy.dev/docs/latest/guide/advanced/air-gap/) and [https://trivy.dev/docs/latest/guide/advanced/self-hosting/](https://trivy.dev/docs/latest/guide/advanced/self-hosting/) (connectivity requirements, mirroring, manual cache population)
- [https://trivy.dev/docs/latest/guide/configuration/filtering/](https://trivy.dev/docs/latest/guide/configuration/filtering/) (severity, status, `.trivyignore`, `.trivyignore.yaml`, Rego, VEX)
- [https://trivy.dev/docs/latest/guide/configuration/reporting/](https://trivy.dev/docs/latest/guide/configuration/reporting/) (formats, templates, `convert`)
- [https://trivy.dev/docs/latest/guide/configuration/others/](https://trivy.dev/docs/latest/guide/configuration/others/) (exit codes, `--exit-on-eol`, mirrors, telemetry)
- [https://trivy.dev/docs/latest/guide/target/container\_image/](https://trivy.dev/docs/latest/guide/target/container_image/) (image sources, tarballs, OCI layout, platform, size limit)
- [https://trivy.dev/docs/latest/guide/scanner/misconfiguration/](https://trivy.dev/docs/latest/guide/scanner/misconfiguration/) and [https://trivy.dev/docs/latest/guide/scanner/misconfiguration/config/config/](https://trivy.dev/docs/latest/guide/scanner/misconfiguration/config/config/) (IaC scanning, inline ignores with expiry)
- [https://trivy.dev/docs/latest/guide/coverage/iac/helm/](https://trivy.dev/docs/latest/guide/coverage/iac/helm/) and [https://trivy.dev/docs/latest/guide/coverage/iac/terraform/](https://trivy.dev/docs/latest/guide/coverage/iac/terraform/) (Helm value flags, Terraform plans and remote modules)
- [https://trivy.dev/docs/latest/guide/scanner/secret/](https://trivy.dev/docs/latest/guide/scanner/secret/) (secret rules and `trivy-secret.yaml`)
- [https://trivy.dev/docs/latest/guide/supply-chain/sbom/](https://trivy.dev/docs/latest/guide/supply-chain/sbom/) and [https://trivy.dev/docs/latest/guide/target/sbom/](https://trivy.dev/docs/latest/guide/target/sbom/) (SBOM generation and scanning)
- [https://trivy.dev/docs/latest/guide/references/modes/client-server/](https://trivy.dev/docs/latest/guide/references/modes/client-server/) (server, client, endpoints, security notes)
- [https://trivy.dev/docs/latest/guide/references/configuration/cli/trivy\_image/](https://trivy.dev/docs/latest/guide/references/configuration/cli/trivy_image/) (CLI flag reference; also `trivy_config`, `trivy_server`, `trivy_convert`)
- [https://trivy.dev/docs/latest/guide/references/configuration/config-file/](https://trivy.dev/docs/latest/guide/references/configuration/config-file/) (`trivy.yaml` keys)
- [https://trivy.dev/docs/latest/guide/references/troubleshooting/](https://trivy.dev/docs/latest/guide/references/troubleshooting/) (errors by symptom)
- [https://trivy.dev/docs/latest/tutorials/integrations/gitlab-ci/](https://trivy.dev/docs/latest/tutorials/integrations/gitlab-ci/) (GitLab CI examples)
- [https://github.com/aquasecurity/trivy-action](https://github.com/aquasecurity/trivy-action) (GitHub Action v0.36.0 inputs and examples)
- [https://github.com/aquasecurity/trivy-db](https://github.com/aquasecurity/trivy-db) (database build interval)
- [https://aquasecurity.github.io/trivy-operator/latest/](https://aquasecurity.github.io/trivy-operator/latest/) (Trivy Operator install, CRDs, vulnerability scanner settings)
- [https://artifacthub.io/packages/helm/trivy-operator/trivy-operator](https://artifacthub.io/packages/helm/trivy-operator/trivy-operator) (the official Operator chart listing)
- [https://aquasecurity.github.io/trivy-operator/latest/getting-started/installation/kubectl/](https://aquasecurity.github.io/trivy-operator/latest/getting-started/installation/kubectl/) (the static manifest install)
- [https://github.com/aquasecurity/trivy/releases/tag/v0.77.0](https://github.com/aquasecurity/trivy/releases/tag/v0.77.0) and [https://github.com/aquasecurity/trivy/blob/v0.77.0/CHANGELOG.md](https://github.com/aquasecurity/trivy/blob/v0.77.0/CHANGELOG.md) (v0.77.0, 2026-12-01; crypto scanner history)
- [https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23) (security advisory for the March 2026 compromise: affected versions, exposure windows, safe references, verification steps)
- [https://www.aquasec.com/blog/trivy-supply-chain-attack-what-you-need-to-know/](https://www.aquasec.com/blog/trivy-supply-chain-attack-what-you-need-to-know/) (Aqua's summary of the same incident)
