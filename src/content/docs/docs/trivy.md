---
title: "Trivy Field Manual"
description: "Scan images, code, configuration, and clusters, then gate the pipeline on what you find."
sidebar:
  label: "Trivy"
  order: 64
---

Download the [Trivy PDF](/field-manuals/trivy.pdf) for offline use, the [EPUB](/field-manuals/epub/trivy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#trivy-field-manual).

## About This Manual

This manual covers Trivy, a scanner that finds vulnerabilities, misconfigurations, secrets and license problems in container images, source trees, infrastructure code, SBOMs and running clusters, and how to turn its findings into pipeline gates. It is for engineers who own a build pipeline or the security of a cluster. You need a shell and, for image scans, a container engine or registry access; [the Pipelines manual](/docs/pipelines/) covers the CI systems the gate examples plug into. Start at [Install and Verify](#install-and-verify), or go to [Failure Modes and Fixes](#failure-modes-and-fixes) when a scan fails.

It was checked against the official documentation on 2026-12-12 and written against **Trivy v0.77.0** (released 2026-12-01), the Trivy Operator 0.37.0 with its Helm chart 0.39.0 (2026-12-07), and `trivy-action` v0.36.0 (2026-04-22). Trivy is pre-1.0 and flags marked experimental change between releases, so recheck them with `trivy <command> --help` after an upgrade.

## Purpose and Scope

Trivy is an open source security scanner from Aqua Security, a security software company. You point it at something you are about to ship, and it reports the known problems inside. For example, it finds an OS package with a published CVE (a Common Vulnerabilities and Exposures entry, the public ID for a known flaw), a Terraform bucket without encryption, an AWS key committed to a repository, or a dependency under a license your company does not allow.

Trivy works mainly before deploy: it checks an artifact before the artifact runs. In the security chain this library describes, [Kyverno](/docs/kyverno/) admits or denies objects at the [Kubernetes](/docs/kubernetes/) API server, and [Falco](/docs/falco/) detects what running workloads do. Trivy matches what it finds against databases that it downloads, so its findings are only as current as its databases. A finding also does nothing until a pipeline gate acts on it. Trivy sees nothing about runtime behavior. For how scanning fits with base images, signing, and patching across the whole life of an image, see [the Container Security manual](/docs/container_security/).

Every Trivy job has the same shape:

- Pick a target: an image, a directory, a repository, an SBOM (software bill of materials, an inventory of the packages inside an artifact), or a cluster.
- Pick the scanners: `vuln` (known vulnerabilities), `misconfig` (checks on infrastructure as code, the files that describe servers, clusters, and cloud resources), `secret` (credentials in files), `license`, and the experimental `crypto` scanner (added in v0.75) that lists the certificates and keys in an image.
- Filter the findings down to what you act on.
- Write a report or return an exit code.

The figure shows that shape for one scan job, with the databases Trivy reads along the way.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/trivy-light.svg" alt="One Trivy scan job. Trivy pulls its databases from a registry, mirror.gcr.io first and ghcr.io as a fallback, into the local cache whenever the cached copy is stale. 1: Trivy takes the target, such as an image, a directory, an SBOM, or a cluster, and lists the packages and files inside. 2: the scanners, such as vuln, misconfig, secret, and license, check that list against the cached databases and checks. 3: filters such as --severity and .trivyignore cut the findings down to what you act on. 4: Trivy writes a report. 5: Trivy returns an exit code, which is 0 unless you set --exit-code, and that code is what fails the pipeline." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/trivy-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>The databases arrive from a registry before the scan, so findings are only as fresh as the cache. The report and the exit code come out of the same filter, but only the exit code can stop a pipeline.</figcaption>
</figure>

The sections below follow that order: install, the databases, each target and scanner, filtering, reports, and gates. The long-running forms of Trivy (the Operator and a shared server) come after that.

## Install and Verify

Trivy is a single static binary. Install it with a package manager where one exists, or copy the binary from a GitHub release onto the host. Trivy downloads its databases on first use, so the install itself is quick and the first scan is slow.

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

Run Trivy as a [Docker](/docs/docker/) container instead of installing it, with the host's Docker socket and a persistent cache mounted in:

```console
$ docker run -v /var/run/docker.sock:/var/run/docker.sock -v $HOME/.cache/trivy:/root/.cache/trivy aquasec/trivy:0.77.0 image <image>
```

Print the CLI version and, once a scan has run, the metadata of the cached vulnerability database:

```console
$ trivy version
```

The official images live at `docker.io/aquasec/trivy`, `ghcr.io/aquasecurity/trivy`, and `public.ecr.aws/aquasecurity/trivy`. Always pin a version tag. The `latest` tag changes with every release, and your gate results change with it. In CI, pin the image by digest after you verify it, as shown below.

The project also publishes an install script (`contrib/install.sh`), but the documented one-liner pipes the copy on the `main` branch directly into `sudo sh`. On a production or CI host, download a pinned release and verify it instead.

### Verify the Binary Before You Run It

A scanner runs with access to your source, your registry credentials, and your CI secrets. A tampered scanner can steal all of them, so check the binary before its first run. Every Trivy release asset since v0.68.1 ships with a Sigstore bundle (`<asset>.sigstore.json`), a JSON file that holds the signature, the signing certificate, and the public log entry for the file. The bundle proves that the project's own release workflow built the file. The [Cosign manual](/docs/cosign/) explains keyless signatures; here you only need `cosign` v3 installed.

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

Trivy's own release history shows why pinning and verification matter. Aqua's security advisory describes a supply-chain attack (an attack on the software you install rather than on your own systems) in March 2026:

- On 2026-03-19, an attacker with stolen project credentials published a malicious Trivy v0.69.4 through the normal release channels: GitHub release assets, deb and rpm packages, and the GHCR (GitHub Container Registry), ECR Public, and Docker Hub images, including the `latest` tag.
- The attacker force-pushed 76 of 77 version tags of `aquasecurity/trivy-action` and all tags of `aquasecurity/setup-trivy` to point at credential-stealing code.
- On 2026-03-22, the attacker pushed malicious `0.69.5` and `0.69.6` images to Docker Hub.

The project removed the malicious artifacts within hours. Even so, treat every secret that a pipeline could reach while it ran them as stolen.

What the advisory says protected users, and what to do now:

- Images referenced by digest, binaries built from source, and the Homebrew core formula were not affected. Pin by digest, not by tag.
- GitHub Actions referenced by full commit SHA were safe; mutable version tags were not. Pin `trivy-action` and every other third-party action to a full SHA.
- Releases protected by GitHub's immutable releases feature (Trivy v0.69.3 and later legitimate releases, `trivy-action` 0.35.0 and later) could not be rewritten. Verify the Sigstore bundle as shown above, and check that the signing time matches the release date.
- After the incident the old `trivy-action` tags `0.0.1` to `0.34.2` were deleted and re-created with a `v` prefix (`v0.34.0`, not `0.34.0`). Update old workflow references.
- If any pipeline ran Trivy v0.69.4, the `0.69.5` or `0.69.6` images, or `trivy-action` or `setup-trivy` by tag on 2026-03-19 or 2026-03-20, rotate every credential that pipeline could reach, and look for repositories named `tpcp-docs` in your GitHub organization, which the malware used as a fallback exfiltration channel.

Check when a bundle was signed. The time comes from Rekor, the public transparency log that Sigstore writes every signature to, and is in Unix seconds:

```console
$ jq -r '.verificationMaterial.tlogEntries[].integratedTime' trivy_0.77.0_Linux-64bit.tar.gz.sigstore.json
```

Convert the number to a date with `date -u -d @<seconds>` on Linux (`date -u -r <seconds>` on macOS) and compare it with the date on the GitHub release page. If the signing time is days or weeks after the release date, treat the asset as replaced and do not run it.

## The Databases and the Cache

Trivy needs two things to scan: the binary and its databases. The binary takes an artifact apart and lists the packages and files inside. The databases tell it which of those packages have known problems. Three databases matter. All three are OCI artifacts: files stored in a container registry in the Open Container Initiative format, the same format container images use. Trivy pulls them from a registry, not from a web server.

| Database | Artifact | Used For |
| --- | --- | --- |
| Vulnerability DB | `trivy-db` (tag `2`, the schema number) | Vulnerability scanning of OS and language packages |
| Java DB | `trivy-java-db` (tag `1`) | Identifying JAR, WAR, PAR, and EAR files by digest |
| Checks bundle | `trivy-checks` (tag `2`) | Misconfiguration checks, written in Rego (the policy language of Open Policy Agent); a copy is also embedded in the binary |

Trivy pulls each database from `mirror.gcr.io/aquasec` first and falls back to `ghcr.io/aquasecurity` on temporary errors (HTTP 429 or 5xx). Everything lands in the cache directory, `$HOME/.cache/trivy` by default: the databases under `db/` and `java-db/`, and the scan cache, which stores the analysis of each image layer so a rescan can skip work. The vulnerability DB is rebuilt upstream every 6 hours. Its `metadata.json` file carries a `NextUpdate` timestamp 24 hours after the build, and Trivy downloads a new copy once that time passes.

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

An air-gapped network has no path to the internet, so Trivy cannot download its databases there. Two routes work offline: host the OCI artifacts in an internal registry, or copy the extracted files directly into the cache directory. Use the registry route when many hosts or clusters scan: you update one registry, and every scanner reads the new copy. Use the file route for a single offline host.

Copy the database artifacts into your registry with any OCI tool (crane, ORAS, regclient). Then point every Trivy at them with `--db-repository`, `--java-db-repository`, and `--checks-bundle-repository`, or with the matching keys in `trivy.yaml` ([The Configuration File](#the-configuration-file) shows them). The layers are not standard image layers. Their media types are `application/vnd.aquasec.trivy.db.layer.v1.tar+gzip` and `application/vnd.aquasec.trivy.javadb.layer.v1.tar+gzip`, and a registry or proxy that rejects unknown media types rejects these.

For the file route, on the connected side pull the vulnerability DB archive with ORAS (OCI Registry As Storage, a CLI that pushes and pulls files other than images to and from a registry):

```console
$ oras pull ghcr.io/aquasecurity/trivy-db:2
```

Extract `db.tar.gz` into a `db` directory, which then holds `trivy.db` and `metadata.json`:

```console
$ mkdir -p db && tar -xzf db.tar.gz -C db
```

Or let Trivy itself fetch the two files. With `--cache-dir .`, Trivy writes them under `./db/`, the same place the extraction above puts them:

```console
$ trivy image --cache-dir . --download-db-only
```

Move `db/trivy.db` and `db/metadata.json` to the offline host with your approved transfer method. On that host, place them in the `db` directory of the cache:

```console
$ mkdir -p "$HOME/.cache/trivy/db" && cp db/trivy.db db/metadata.json "$HOME/.cache/trivy/db/"
```

The Java DB follows the same path with different names: pull `ghcr.io/aquasecurity/trivy-java-db:1`, extract `javadb.tar.gz` to get `trivy-java.db` and `metadata.json`, and place them under `java-db/` in the cache directory. The checks bundle needs no transfer; the binary falls back to the checks compiled in at release time.

Trivy makes several independent network calls, and each one needs its own flag. An image reference can also send Trivy to a registry, so scan an image archive you carried in (for example, one written with `docker save -o app.tar <image>` on the connected side). This command scans with no network at all:

```console
$ trivy image --input app.tar --skip-db-update --skip-java-db-update --skip-check-update --skip-vex-repo-update --offline-scan --skip-version-check --disable-telemetry
```

What each flag stops:

- `--skip-db-update`, `--skip-java-db-update` and `--skip-check-update` stop the database and checks downloads.
- `--skip-vex-repo-update` stops the VEX Hub repository update.
- `--offline-scan` stops the Java analyzer from calling Maven Central to resolve dependencies; it has nothing to do with the databases. Expect incomplete Java dependency trees offline unless the local `~/.m2` cache is already populated.
- `--skip-version-check` and `--disable-telemetry` stop the version check and the telemetry call to `check.trivy.dev`; both are needed, because they share one request.

Any other remote input you configure must also be local or turned off: a `--vex repo` or OCI VEX source, a remote `--db-repository`, or remote Terraform modules in a `trivy config` scan.

## Scanning Images

Container images are the most common target. `trivy image` looks for the image in the local Docker Engine, then [containerd](/docs/containerd/), then [Podman](/docs/podman/), then a remote registry, and scans the first copy it finds. Vulnerability and secret scanning are on by default; misconfiguration and license scanning are not.

Scan an image by tag:

```console
$ trivy image registry.example.test/app:1.4.2
```

The report starts with a summary table of finding counts per target, then one detailed table per target. A target is one place Trivy looked: the OS packages of the image, or one language manifest inside it such as a `package-lock.json`. Each vulnerability row has these columns:

| Column | Meaning |
| --- | --- |
| Library | The package that carries the flaw |
| Vulnerability | The CVE or advisory ID |
| Severity | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, or `UNKNOWN` |
| Status | Whether a fix exists: `fixed`, `affected` (no fix released yet), `will_not_fix`, `fix_deferred`, or `end_of_life` |
| Installed Version | The version inside the image |
| Fixed Version | The first version without the flaw; empty when no fix exists |
| Title | A one-line description of the flaw |

A `fixed` status with a Fixed Version is the row you can act on today: update the package or the base image to that version and rebuild.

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

Scan only OS packages (use `--pkg-types library` for only language libraries):

```console
$ trivy image --pkg-types os registry.example.test/app:1.4.2
```

Force the source, skipping local engines and pulling from the registry:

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

Refuse to scan an image above a size limit, so a very large image cannot fill the scanner's disk (experimental):

```console
$ trivy image --max-image-size 10GB registry.example.test/app:1.4.2
```

Image scans are cached by image ID and layer ID, so a rescan of an unchanged image, or of a new image that shares base layers, is fast. The cache backend for images is a local BoltDB file (BoltDB is an embedded key-value database stored in one file), and only one process may hold it open; [Cache Is Locked by Another Process](#cache-is-locked-by-another-process) covers the error that produces.

## Scanning a Filesystem and a Repository

Scan source code before it becomes an image, so a merge request fails early instead of at image build. `trivy fs` scans a directory tree you already have. `trivy repo` scans a Git repository, local or remote, and records Git metadata in the report. Both read lock files and manifests (`package-lock.json`, `go.mod`, `Pipfile.lock`, `pom.xml`, and so on), not built artifacts: a JAR sitting in a source tree is not scanned by `fs` or `repo`, only by `image` and `rootfs`.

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

For private repositories, Trivy reads `GITHUB_TOKEN` or `GITLAB_TOKEN` from the environment. If both are set, Trivy uses `GITHUB_TOKEN`, so unset it before you scan a private GitLab repository.

Skip directories that are not yours to fix, by glob:

```console
$ trivy fs --skip-dirs "**/node_modules" --skip-dirs "**/.terraform" .
```

Tell Trivy that a file with a non-standard name is a known format (here, a pip requirements file):

```console
$ trivy fs --file-patterns "pip:requirements-.*\.txt" .
```

Scan an unpacked root filesystem (an extracted image, a chroot, or a mounted volume) as if it were a running OS:

```console
$ trivy rootfs /mnt/rootfs
```

`fs` and `sbom` default to an in-memory scan cache, so they never contend for the BoltDB lock. `repo` uses the filesystem cache keyed by commit hash, and skips the cache entirely while the working tree is dirty.

## Misconfiguration Scanning

A vulnerability scan checks the packages you ship. Misconfiguration scanning checks the configuration you deploy them with, for example a container that runs as root or a storage bucket open to the internet. `trivy config` evaluates infrastructure-as-code files against the checks bundle: Dockerfiles, Kubernetes manifests, Helm charts, Terraform (HCL, plan snapshots, and plan JSON), CloudFormation, Azure ARM, and Ansible. It detects the file type itself; point it at a directory and it finds the mix.

Scan a directory of mixed infrastructure code:

```console
$ trivy config ./deploy
```

Show only HIGH and CRITICAL failures:

```console
$ trivy config --severity HIGH,CRITICAL ./deploy
```

Include passing checks in the report, to prove a control is evaluated and not missing:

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

Load your own Rego checks alongside the bundle, under a namespace you name. [The OPA manual](/docs/opa/) teaches the Rego language:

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

A secret is a credential such as a password, an API key, or a private key. Once it is in a repository or an image, anyone who can read that artifact can use it. Secret scanning is on by default in `image`, `fs`, and `repo`. Trivy reads every plaintext file (and compiled Python `.pyc` files) against built-in rules for AWS keys, GCP service accounts, GitHub and GitLab tokens, Slack tokens, private keys, and more, skipping lock files, images, archives, and `.git` by default. It also tries to detect the base image and skip those layers, because that is where most of the files are and almost none of the secrets.

Scan a source tree for secrets only:

```console
$ trivy fs --scanners secret .
```

When Trivy finds a real secret, rotate it first: revoke it and issue a new one. Deleting the file is not enough, because the secret stays in Git history and in earlier image layers. [The Secrets manual](/docs/secrets/) covers how to keep credentials out of repositories.

Secrets baked into an image's `ENV` lines live in the image configuration, not in a file; `--image-config-scanners secret` (shown in [Scanning Images](#scanning-images)) covers them.

Tune the rules with a `trivy-secret.yaml` in the working directory, which Trivy loads automatically, or name one explicitly:

```console
$ trivy fs --secret-config ./ci/trivy-secret.yaml .
```

A configuration that enables only the rules you need runs faster than the full set. The same file is where you record known false positives:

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

## License Scanning

Every package you ship comes under a license, and some licenses put conditions on your own code. For example, AGPLv3 requires that a modified covered program which users interact with over a network offer those users its source. The obligation depends on the licensed work and how you use it, so a license finding marks something to review, not a compliance verdict. License scanning reports the license of each package and flags the ones your organization does not allow. It is off by default; turn it on with `--scanners license`.

Trivy sorts each license into a class from the Google License Classification and gives the class a severity:

| Class | Severity | What It Usually Means for You |
| --- | --- | --- |
| Forbidden | CRITICAL | Not allowed in your product |
| Restricted | HIGH | Allowed only under conditions, such as publishing your changes |
| Reciprocal | MEDIUM | Changes to the licensed files must be shared |
| Notice | LOW | Keep the copyright notice |
| Permissive | LOW | Few conditions |
| Unencumbered | LOW | Public domain or equivalent |
| Unknown | UNKNOWN | Trivy could not classify the license |

Scan an image for licenses and show only the Forbidden and Restricted classes:

```console
$ trivy image --scanners license --severity HIGH,CRITICAL registry.example.test/app:1.4.2
```

By default Trivy reads the license that each package declares. Read license text in source files, Markdown documents, and `LICENSE` files as well (slower):

```console
$ trivy fs --scanners license --license-full .
```

Change the classes to match your organization's policy in `trivy.yaml`. Start from the default lists that `trivy --generate-default-config` writes, then move each license to the class your policy gives it. This example puts only AGPL-3.0 in the Forbidden class:

```yaml
license:
  forbidden:
    - AGPL-3.0
```

Drop licenses you have reviewed from the results with `--ignored-licenses MPL-2.0,MIT`. Because license findings carry a severity, the same `--severity` and `--exit-code` flags that gate vulnerabilities also gate licenses ([Exit Codes and Pipeline Gates](#exit-codes-and-pipeline-gates)).

## Scanning a Running Cluster

The scans so far check artifacts before deploy. `trivy k8s` checks what a cluster runs now: the images of running workloads, the workload specifications, RBAC (role-based access control, the rules for who may do what in the cluster), and node settings. It runs once from your workstation or a CI job, prints a report, and exits. It stores nothing in the cluster. For reports that stay current inside the cluster, use the Trivy Operator in [Deploy Trivy](#deploy-trivy).

:::caution
`trivy k8s` uses the current context of your kubeconfig, reads every namespace your credentials allow, and by default starts a node-collector job on the cluster's nodes. Check the context with `kubectl config current-context` before you scan.
:::

Scan the cluster in the current context and print counts per workload (`summary` is the default report):

```console
$ trivy k8s --report summary
```

Scan one namespace and print every finding:

```console
$ trivy k8s --include-namespaces <namespace> --report all
```

Scan without starting the node-collector job, for example when your account cannot create jobs. Node misconfiguration findings are then missing from the report:

```console
$ trivy k8s --disable-node-collector --report summary
```

Scan a cluster other than the current one by naming its kubeconfig context:

```console
$ trivy k8s --report summary <context>
```

`--include-namespaces` and `--exclude-namespaces` cannot be used together. `trivy k8s` does not use a Trivy server, and `trivy convert` does not accept its reports.

## SBOMs

An SBOM records the packages that the selected analyzers detected inside an artifact, under the scan's configuration. Trivy writes SBOMs in the two standard formats, CycloneDX (from OWASP) and SPDX (from the Linux Foundation), from any target, and it reads them back as a target of its own. Generate the SBOM at build time and scan the SBOM later. When a new CVE is published, rescanning those inventories finds the affected images without pulling any image again. A rescan cannot recover components the original inventory missed, so keep the detection warnings and the scanner version and configuration with each SBOM.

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

An attestation is a signed statement attached to an image in the registry; an SBOM attestation carries the image's SBOM. Fetch one and check its signature with cosign:

```console
$ cosign verify-attestation --key cosign.pub --type cyclonedx registry.example.test/app@sha256:<digest> > app.cdx.intoto.jsonl
```

Then scan the attestation file:

```console
$ trivy sbom ./app.cdx.intoto.jsonl
```

Let an image scan use an SBOM already attached to the image in the registry, skipping the layer pull. Trivy finds it through OCI referrers, the registry feature that links an artifact such as an SBOM to the image it describes:

```console
$ trivy image --sbom-sources oci registry.example.test/app@sha256:<digest>
```

Trivy puts its own properties into the SBOMs it writes (`aquasecurity:trivy:` prefixed) and uses them when scanning. SBOMs from other tools scan, but with less precision: expect some packages to be matched by name alone and some file paths to be missing. Trivy also finds `.spdx`, `.spdx.json`, `.cdx`, and `.cdx.json` files inside images and rootfs targets and scans their components.

## Ignoring Findings

Some findings do not need a fix: the code is never called, or the risk is accepted until a vendor ships a patch. Record each accepted finding in a file that is in version control and reviewed like code, with a reason and an expiry date. Trivy reads `.trivyignore` from the working directory by default. Suppression happens after severity and status filtering, and `--show-suppressed` lists what was hidden so a reviewer can see it.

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

- `<1>` Ignore only for these packages (vulnerabilities only). A purl (package URL) is a standard string that names one package, such as `pkg:deb/debian/libssl3`. Without `purls` the ignore applies to every package.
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

VEX (Vulnerability Exploitability eXchange) is a document in which a software producer states whether a CVE affects their product. Apply a VEX document from a producer who has already found a CVE not exploitable in their product (Trivy reads the OpenVEX, CSAF, and CycloneDX VEX formats):

```console
$ trivy image --vex ./vendor.openvex.json --show-suppressed registry.example.test/app:1.4.2
```

Use the community VEX Hub repository, which Trivy fetches from GitHub (set `GITHUB_TOKEN` to avoid API rate limits):

```console
$ trivy image --vex repo registry.example.test/app:1.4.2
```

## Report Formats

A scan is only useful once its findings reach a person or a tool that acts on them. The default table, described in [Scanning Images](#scanning-images), is for people at a terminal. For tools, `--format` chooses JSON, SARIF (Static Analysis Results Interchange Format, a standard that code scanning dashboards such as GitHub's Security tab read), a GitHub dependency snapshot, an SBOM format, `cosign-vuln` for attestation, or a Go template.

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

Count findings inline with a template of your own. Templates can call Sprig functions, a library of template helpers such as `add`:

```console
$ trivy image --format template --template '{{- $c := 0 }}{{- range . }}{{- range .Vulnerabilities }}{{- if eq .Severity "CRITICAL" }}{{- $c = add $c 1 }}{{- end }}{{- end }}{{- end }}critical={{ $c }}' registry.example.test/app:1.4.2
```

:::caution
Templates can read environment variables and write them into the report. Only use template files from sources you trust, and use absolute paths when the working directory holds untrusted code.
:::

Keep the full JSON report and derive the other formats from it with `trivy convert`, so you do not scan again for each format:

```console
$ trivy convert --format sarif --output report.sarif report.json
```

Convert with a filter, and gate on the converted view:

```console
$ trivy convert --format table --severity CRITICAL --exit-code 1 report.json
```

The JSON report lists all detected packages, not only vulnerable ones, because `--list-all-pkgs` defaults to true; `--list-all-pkgs=false` shrinks it. `convert` accepts the same `--ignorefile`, `--ignore-policy`, `--severity`, and `--exit-code` flags as a scan, but not reports from `trivy k8s`.

## The Configuration File

When you pass the same flags on every scan, move them into a file the pipeline owns. Anything you pass as a flag can live in `trivy.yaml`, loaded from the working directory or named with `--config`. Every flag also has an environment variable form: prefix `TRIVY_`, uppercase, hyphens to underscores (`TRIVY_SEVERITY`, `TRIVY_EXIT_CODE`, `TRIVY_CACHE_DIR`, `TRIVY_NO_PROGRESS`). Precedence is flags, then environment variables, then the file.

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

Also fail when the base OS has reached end of life. An end-of-life OS gets no new advisories, so its report looks clean even when it is not. `--exit-on-eol` takes its own exit code:

```console
$ trivy image --exit-code 1 --exit-on-eol 2 --severity CRITICAL registry.example.test/app@sha256:<digest>
```

Gate infrastructure code the same way:

```console
$ trivy config --exit-code 1 --severity HIGH,CRITICAL ./deploy
```

The default pipeline shape is one scan and two views of it. Scan the immutable artifact once, by digest, to a full JSON report with `--exit-code 0`, and keep the report as a build artifact:

```console
$ trivy image --format json --output report.json registry.example.test/app@sha256:<digest>
```

Derive the report people and tools read from it, as [Report Formats](#report-formats) shows:

```console
$ trivy convert --format sarif --output report.sarif report.json
```

Gate on the same report. `trivy convert` has no `--ignore-unfixed`, so express that filter as an ignore policy. Save this as `ignore-unfixed.rego`:

```rego
package trivy

default ignore = false

ignore {
    input.Type == "vulnerability"
    input.Status != "fixed"
}
```

Fail on HIGH or CRITICAL findings that have a fix. This gives the same verdict as a scan with `--ignore-unfixed`:

```console
$ trivy convert --format table --severity HIGH,CRITICAL --ignore-policy ignore-unfixed.rego --exit-code 1 report.json
```

The report and the verdict then come from one scan and one database. The alternative is a second, fresh scan for the gate. It works, but if the database updates between the two scans, the gate can judge findings that the stored report does not show; add `--skip-db-update` to the second scan so that it reuses the database the first one downloaded.

Keep the filters and ignore files in configuration the pipeline owns, not in the repository under review. A checkout can carry its own `trivy.yaml`, `.trivyignore` and `trivy-secret.yaml`, and Trivy loads them from the working directory; `trivy convert` loads `trivy.yaml` and `.trivyignore` the same way. Point Trivy at a trusted configuration and refuse the checkout's own ignore and secret files:

```console
$ trivy fs --config /opt/ci/trivy.yaml --ignorefile "" --secret-config "" .
```

A path alone is not enough: the trusted files must come from a source the change under review cannot modify, such as a protected repository or the runner's own image.

### GitHub Actions

The official action installs Trivy and runs one scan per step, so a job that reports and gates with it uses the two-scan alternative described above. Pin the action to a full commit SHA, not a tag: in March 2026 an attacker rewrote almost every `trivy-action` tag (see [The March 2026 Release Compromise](#the-march-2026-release-compromise)), and only references by full commit SHA were safe. Pinning the action does not make policy files in the checkout trusted, so this job also fetches the reviewed scan policy from a separate, protected repository at a reviewed commit. That repository holds a `trivy.yaml` that points Trivy at its own ignore and secret files, with paths relative to the job's working directory:

```yaml
# trivy.yaml in the protected policy repository
ignorefile: .scan-policy/trivyignore
secret:
  config: .scan-policy/trivy-secret.yaml
```

`trivyignore` holds your reviewed ignores and may be empty. `trivy-secret.yaml` must be valid YAML, such as `disable-rules: []`; Trivy refuses an empty secret configuration file. The job builds the image, writes SARIF for GitHub's Security tab, then gates in a second step:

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
      - name: Fetch the reviewed scan policy
        uses: actions/checkout@v4
        with:
          repository: example-org/scan-policy                 # <2>
          ref: <reviewed-commit-sha>
          path: .scan-policy
      - name: Build image
        run: docker build -t app:${{ github.sha }} .
      - name: Scan for the Security tab
        uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25  # v0.36.0  <3>
        with:
          version: v0.77.0
          image-ref: app:${{ github.sha }}
          format: sarif
          output: trivy.sarif
          severity: HIGH,CRITICAL
          trivy-config: .scan-policy/trivy.yaml               # <4>
      - uses: github/codeql-action/upload-sarif@v4
        if: always()                                        # <5>
        with:
          sarif_file: trivy.sarif
      - name: Gate
        uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25  # v0.36.0
        env:
          TRIVY_SKIP_DB_UPDATE: "true"                      # <6>
        with:
          image-ref: app:${{ github.sha }}
          exit-code: "1"                                    # <7>
          severity: HIGH,CRITICAL
          ignore-unfixed: "true"
          trivy-config: .scan-policy/trivy.yaml
          skip-setup-trivy: "true"                          # <8>
```

- `<1>` Required to upload SARIF.
- `<2>` A repository whose changes your security owners review. The second checkout runs after the first, so its files replace anything the pull request put at `.scan-policy`.
- `<3>` The SHA is the commit behind the immutable v0.36.0 release; the comment keeps it readable. Action v0.36.0 installs Trivy v0.70.0 by default, so set `version:` to the release you have tested.
- `<4>` The action sets `TRIVY_CONFIG` only when this input is given; without it, Trivy reads `trivy.yaml` and `.trivyignore` from the checkout.
- `<5>` Upload even when a later step fails.
- `<6>` The gate reuses the database the first scan downloaded, so both scans judge against the same data.
- `<7>` The gate. The first step left `exit-code` unset so the SARIF upload always runs.
- `<8>` The first step already installed Trivy; skip the setup the second time.

A pull request can also edit this workflow file. When the gate must hold against the authors of the repository, run it from a workflow that an organization ruleset requires, which lives in a repository the pull request cannot change.

Apply the same rule to `actions/checkout` and `github/codeql-action`: in a pipeline that holds secrets, replace each tag with the full SHA of the release you reviewed.

Other useful inputs: `scan-type` (`image`, `fs`, `repo`, `config`, `rootfs`, `sbom`), `scan-ref` for a path, `scanners`, `trivyignores` for one or more ignore files, `trivy-config` for a `trivy.yaml`, and `cache: "false"` to turn the action's database cache off.

### GitLab CI

[GitLab](/docs/gitlab/) ships a container scanning template that runs Trivy. Include it, and the job appears with no further configuration:

```yaml
include:
  - template: Security/Container-Scanning.gitlab-ci.yml
```

For full control, scan the exact image the pipeline built. A branch tag such as `$CI_COMMIT_REF_SLUG` is shared by every run on that branch, and a later push can move it between the scan and the deployment. Have the build job record the digest reference it pushed, as a dotenv report (a file of `NAME=value` lines that GitLab turns into variables for later jobs):

```yaml
build:
  stage: build
  image: docker:27
  services:
    - docker:27-dind
  variables:
    DOCKER_TLS_CERTDIR: "/certs"
  script:
    - echo "$CI_REGISTRY_PASSWORD" | docker login -u "$CI_REGISTRY_USER" --password-stdin "$CI_REGISTRY"
    - docker build -t "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA" .
    - docker push "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA"
    - echo "IMAGE_REF=$(docker inspect --format '{{index .RepoDigests 0}}' "$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA")" > build.env   # <1>
  artifacts:
    reports:
      dotenv: build.env
```

Then run the official image against that digest:

```yaml
container_scanning:
  image:
    name: docker.io/aquasec/trivy:0.77.0
    entrypoint: [""]                                      # <2>
  needs: [build]                                          # <3>
  variables:
    GIT_STRATEGY: none
    TRIVY_USERNAME: "$CI_REGISTRY_USER"                   # <4>
    TRIVY_PASSWORD: "$CI_REGISTRY_PASSWORD"
    TRIVY_AUTH_URL: "$CI_REGISTRY"
    TRIVY_NO_PROGRESS: "true"
    TRIVY_CACHE_DIR: ".trivycache/"                       # <5>
  script:
    - trivy image --download-db-only
    - trivy image --exit-code 0 --format template --template "@/contrib/gitlab.tpl" --output "$CI_PROJECT_DIR/gl-container-scanning-report.json" "$IMAGE_REF"
    - trivy image --skip-db-update --exit-code 1 --severity CRITICAL --ignore-unfixed "$IMAGE_REF"   # <6>
  cache:
    paths:
      - .trivycache/
  artifacts:
    when: always
    reports:
      container_scanning: gl-container-scanning-report.json
```

- `<1>` After the push, `RepoDigests` holds the `<registry>/<image>@sha256:<digest>` reference the registry stored.
- `<2>` The image's entrypoint is `trivy`; clear it so `script:` lines run as commands.
- `<3>` `needs` makes the job wait for `build` and receive `IMAGE_REF` from its dotenv report. Promote the same `IMAGE_REF` in later deploy jobs.
- `<4>` Registry credentials from the job, read by Trivy from the environment.
- `<5>` Cache the database between jobs so each run does not download it again.
- `<6>` The gate, after the report has been written. It uses the two-scan alternative because this job checks out no files to hold an ignore policy for `trivy convert`; `--skip-db-update` keeps it on the database the report used.

The image ships its templates under `/contrib`, so `@/contrib/gitlab.tpl` resolves inside the container. `gitlab-codequality.tpl` produces a Code Quality report for editions without the container scanning widget.

## Deploy Trivy

Scanning in CI covers what you are about to ship. Two long-running forms of Trivy cover what else a fleet needs:

- The Trivy Operator runs inside a cluster and keeps scanning what is already running, including images that were clean months ago and have new CVEs today. Install it with Helm or with a static manifest, then read its reports with `kubectl`.
- A Trivy server holds the vulnerability database for a fleet of clients, so each host does not download its own copy. Run it however your hosts run services; the example below uses Docker Compose.

The last subsection connects the two: it points the Operator at a server and at internal mirrors for a cluster without internet access.

### On Kubernetes With Helm

Choose the Trivy Operator, not the CLI, when you need security reports that stay current for workloads already deployed. It watches every Kubernetes workload, scans the image of every current ReplicaSet (and other controllers) as it appears, audits the workload specification, and stores the results as custom resources next to the workload. A custom resource is a Kubernetes object of a type that an add-on defines with a CRD (custom resource definition). You read the reports with `kubectl`, and a report is deleted with the workload it belongs to, because the operator sets owner references (the Kubernetes link that deletes a child object with its parent). The project publishes the official chart, [`aqua/trivy-operator` on Artifact Hub](https://artifacthub.io/packages/helm/trivy-operator/trivy-operator).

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
  builtInTrivyServer: false    # false: each scan job downloads its own database (Standalone mode)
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

### Read the Operator's Reports

Once the Operator runs, it writes its findings as Kubernetes objects, so you read them with `kubectl` like any other resource. The operator writes one `VulnerabilityReport` per container (named `<kind>-<name>-<container>`), one `ConfigAuditReport` per workload (`<kind>-<name>`), and one `ExposedSecretReport` per container, all in the workload's namespace. Cluster-scoped kinds (`ClusterConfigAuditReport`, `ClusterRbacAssessmentReport`, `ClusterComplianceReport`, and others) cover objects without a namespace.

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

Pull only the CRITICAL findings out of a report with `jq`:

```console
$ kubectl get vulnerabilityreport <report> -n <namespace> -o json | jq '.report.vulnerabilities[] | select(.severity=="CRITICAL") | {resource, installedVersion, fixedVersion, vulnerabilityID}'
```

Find every report that names one CVE across the cluster:

```console
$ kubectl get vulnerabilityreports -A -o json | jq -r '.items[] | select(.report.vulnerabilities[]?.vulnerabilityID=="CVE-2025-12345") | "\(.metadata.namespace)/\(.metadata.name)"'
```

Reports carry a TTL (time to live) set by `OPERATOR_SCANNER_REPORT_TTL`, 24 hours by default. When a report expires or you delete it, the operator rescans the workload and writes a new one. This is how new database content reaches old workloads. Force a rescan by deleting the report:

```console
$ kubectl delete vulnerabilityreport <report> -n <namespace>
```

### Run a Shared Trivy Server With Docker Compose

Choose a Trivy server for a fleet of hosts or CI runners that should share one vulnerability database instead of each downloading its own, as [The Databases and the Cache](#the-databases-and-the-cache) describes. Clients send the server the list of packages they found, and the server returns the matching vulnerabilities. Generate a token and put it where Compose reads variables from, not in the compose file itself:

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

Vulnerability and license matching happen on the server. Misconfiguration and secret scanning happen on the client, which sends the server only results (with secrets masked). The client still needs the checks bundle (or its embedded copy). `trivy config` and `trivy k8s` do not use the server. To run several servers, or a server plus standalone scanners, with one shared scan cache, point them all at one Redis instance: add `--cache-backend redis://cache.example.test:6379 --redis-tls` to the `command` list.

:::caution
The token gates the scan and cache APIs together; any client that holds it can write and delete shared cache entries that other clients' scans depend on. The server speaks plain HTTP. Put a TLS-terminating proxy in front of it, restrict the network, and run separate servers with separate cache storage for client populations that do not trust each other.
:::

### Run the Operator Without Internet Access

In its default `Standalone` mode every scan job downloads the database into an `emptyDir` (a temporary volume deleted with the pod). That is slow, it triggers rate limits on the public registries, and it fails in a cluster without internet access. Switch the operator to client-server mode against a server you run, by patching its ConfigMap:

```console
$ kubectl patch cm trivy-operator-trivy-config -n trivy-system --type merge -p '{"data":{"trivy.mode":"ClientServer","trivy.serverURL":"http://trivy-server.trivy-system:4954"}}'
```

Or let the chart run the server for you by setting `operator.builtInTrivyServer=true` at install. For an internal database mirror, set `trivy.dbRepository` and `trivy.javaDbRepository` in the same ConfigMap, and `trivy.repository` and `trivy.tag` to an image your cluster can pull. The operator chart's `trivy.ignoreUnfixed`, `trivy.severity`, `trivy.ignoreFile`, and `trivy.ignorePolicy` values apply the same filters this manual describes for the CLI, cluster-wide.

:::caution
`helm uninstall` leaves the CRDs in place, and deleting a CRD deletes every report of that kind. Export the reports you need before removing `vulnerabilityreports.aquasecurity.github.io` and its siblings.
:::

The Operator and server setups in this section are a starting point for a lab. Run the Operator with more than one replica only where its leader election is configured, run the Compose server behind the TLS proxy named above before it crosses any network you do not control, and see the [Secrets manual](/docs/secrets/) for keeping the server token and any registry credentials out of git.

## Failure Modes and Fixes

Each entry is named for what you see. It lists the likely causes, the command that tells them apart, and the fix. The entries run from the failures readers hit most often to the rarer ones.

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

### Image Not Found

Symptom: `unable to initialize an image scanner` followed by four errors, one each for Docker, containerd, Podman, and the remote registry.

Trivy tried every source and found the image in none of them. The last error, from the remote registry, usually explains the failure:

- `MANIFEST_UNKNOWN` means a typo in the name or a tag that does not exist.
- An authentication error means Trivy has no credentials: run `trivy registry login`, or set `TRIVY_USERNAME` and `TRIVY_PASSWORD`.
- A local engine was expected but not found: a Docker socket in a non-default place needs `--docker-host` or `DOCKER_HOST`; containerd needs `CONTAINERD_ADDRESS` and, for images pulled by Kubernetes, `CONTAINERD_NAMESPACE=k8s.io`; Podman needs its socket running.
- `x509: certificate signed by unknown authority` means the registry uses a private CA (certificate authority).

Trust the private CA rather than turning off verification with `--insecure`:

```console
$ trivy image --cacert /etc/ssl/certs/internal-ca.pem registry.example.test/app:1.4.2
```

### The Scan Is Slow or Times Out

Symptom: `analyze error: timeout: context deadline exceeded`, or an image scan that takes many minutes.

The default timeout is 5 minutes; Java images and large images need more:

```console
$ trivy image --timeout 15m registry.example.test/app:1.4.2
```

Secret scanning reads every file. Check whether it causes the delay by turning it off for one run:

```console
$ trivy image --scanners vuln registry.example.test/app:1.4.2
```

If that run is fast, keep secret scanning but narrow it: `--skip-dirs` for large trees you do not own, and `enable-builtin-rules` in `trivy-secret.yaml` for only the rule families you need. For Java, download the Java DB ahead of time with `--download-java-db-only` and populate `~/.m2` before scanning so Trivy is not resolving POMs from Maven Central mid-scan. If the host is running out of disk during a scan (`no space left on device` under `/tmp`), move `TMPDIR` to a larger volume and lower `--parallel`:

```console
$ TMPDIR=/var/tmp/trivy trivy image --parallel 1 registry.example.test/app:1.4.2
```

### Cache Is Locked by Another Process

Symptom: `cache may be in use by another process`.

The filesystem scan cache is a BoltDB file, and one process owns the lock. Two scans that share a `--cache-dir` on one host, such as parallel CI jobs, collide here. Run concurrent image scans with an in-memory cache:

```console
$ trivy image --cache-backend memory registry.example.test/app:1.4.2
```

Or give each process its own `--cache-dir`, or move the fleet to a Redis cache. A server that holds the lock also blocks standalone scans on the same host.

### The Pipeline Passes Although the Report Shows Findings

Symptom: the job is green, but the report or the Security tab lists HIGH or CRITICAL findings.

The likely causes, in order:

- `--exit-code` is not set, so Trivy returns 0 whatever it finds.
- The gate filters (`--severity`, `--ignore-unfixed`) drop the findings that the report shows.
- An ignore file in the checkout suppresses them.
- In GitHub Actions, only the report step ran and the gate step is missing.

Run the gate command by hand:

```console
$ trivy image --exit-code 1 --severity HIGH,CRITICAL --show-suppressed registry.example.test/app@sha256:<digest>
```

Print its exit code right after it finishes:

```console
$ echo $?
```

An exit code of 0 with findings in the table means the filters or the exit code are wrong. A suppressed-findings table means an ignore file or VEX document hid them; check where it came from. A finding with status `affected` disappears under `--ignore-unfixed` by design, because no fix exists yet. Keep the gate settings in a `trivy.yaml` the pipeline owns, as [Exit Codes and Pipeline Gates](#exit-codes-and-pipeline-gates) shows.

### False Positives

Symptom: a finding that does not apply: a package the vendor already patched with a backport, a CVE in code you never call, a check that cannot apply to this image.

Check the status first. `will_not_fix` and `fix_deferred` mean the package is affected and no fix is coming soon; they are not evidence that the finding is false. Treat them as remediation or risk-acceptance decisions (`--ignore-unfixed` hides them). Reserve "false positive" for a real mismatch, such as an advisory that does not apply to the detected package or version:

```console
$ trivy image --format json registry.example.test/app:1.4.2 | jq '.Results[].Vulnerabilities[]? | {VulnerabilityID, PkgName, Status, SeveritySource}'
```

Trivy takes severity from the OS vendor's advisory when it has one (`SeveritySource` tells you which). It skips packages from third-party repositories (EPEL, vendor repositories) because official advisories do not cover them. A package wrongly treated as third-party is a missed finding (a false negative), not a false positive; report it upstream.

Before you suppress a finding as not applicable or not reachable, record the evidence for that claim. Then suppress it, and every accepted risk, with an owner, a reason and an expiry: `.trivyignore.yaml` for your own decisions, `--vex` for the producer's, and `--ignore-policy` for rules about properties. Run with `--show-suppressed` from time to time, as in [Ignoring Findings](#ignoring-findings), to check that every ignore is still justified.

Also check whether your pipeline sets `--detection-priority`. The default, `precise`, keeps false positives low. The other value, shown here, reports more possible matches and more false positives with them, so use it only when you plan to review the extra findings:

```console
$ trivy image --detection-priority comprehensive registry.example.test/app:1.4.2
```

### OS Not Detected

Symptom: `WARN OS is not detected and vulnerabilities in OS packages are not detected`, with a report that lists only language packages.

For `fs` and `repo` this is normal: they scan projects, not operating systems. For an image or rootfs it means Trivy found no release file it recognizes, or found one for a distribution it does not support. Check the OS the image actually carries:

```console
$ trivy image --format json registry.example.test/app:1.4.2 | jq '.Metadata.OS'
```

Compare against the supported list at [https://trivy.dev/docs/latest/guide/coverage/os/](https://trivy.dev/docs/latest/guide/coverage/os/) (Alpine, Debian, Ubuntu, RHEL and its rebuilds, Amazon Linux, SUSE, Azure Linux, Photon, Wolfi, Chainguard, Bottlerocket, and a few more). A scratch-based image may contain no OS package database at all, so an empty OS result is expected there. Google Distroless images are different: they can carry Debian-derived OS packages that Trivy supports. If a distroless scan reports no OS packages, inspect the image's contents and the detected OS before you treat the empty report as expected. For a rebuilt or renamed distribution with compatible advisories, name it explicitly (experimental):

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

Symptom: scans in the air-gapped network stop finding recent CVEs, or `trivy version` shows a `NextUpdate` far in the past and `--skip-db-update` is in every command so nobody notices.

Read the database metadata on the offline host:

```console
$ cat "$HOME/.cache/trivy/db/metadata.json"
```

`UpdatedAt` is when the database was built; `DownloadedAt` is when this copy arrived. Upstream rebuilds every 6 hours, so a copy more than a day or two old is already behind. Fixing one host does not stop it from happening again. Run the transfer on a schedule, and make the offline host check `UpdatedAt` against a freshness limit before it trusts a scan. In client-server mode, poll the server's `/version` endpoint and alert when `UpdatedAt` ages past your limit. If a scan ever reports `--skip-update cannot be specified with the old DB schema`, the carried files are from an incompatible schema; pull `trivy-db:2` again with a current binary.

### The Operator Writes No Reports

Symptom: the Operator is running, but `kubectl get vulnerabilityreports -n <namespace>` prints `No resources found`.

First check the name you look for. Reports are named after the controller that owns the pods, so a Deployment's report is named `replicaset-<name>-<hash>-<container>`, not after the Deployment. Then look at the scan jobs, which run as pods in `trivy-system` with names that start with `scan-vulnerabilityreport-`:

```console
$ kubectl get pods -n trivy-system
```

Describe a failed scan pod to see why it stopped:

```console
$ kubectl describe pod <scan-pod> -n trivy-system
```

The likely causes, in order:

- **The namespace is not watched.** The chart's `targetNamespaces` and `excludeNamespaces` values decide which namespaces the Operator scans. No scan pods at all, and nothing about your namespace in the operator log, point here.
- **The scan job cannot download the database.** In Standalone mode each scan pod pulls the database over port 443. The operator log shows the scan job failing with a download error. Open egress to the registries, or follow [Run the Operator Without Internet Access](#run-the-operator-without-internet-access).
- **The scan job times out.** Large images take longer than the default `operator.scanJobTimeout` of 5 minutes. Raise it, keeping your other values:

```console
$ helm upgrade trivy-operator aqua/trivy-operator --namespace trivy-system --version 0.39.0 --reuse-values --set operator.scanJobTimeout=15m
```

- **The scan pod cannot pull the image.** `ImagePullBackOff` or `ErrImagePull` on a scan pod means the Trivy image is not reachable, or the workload's image is in a private registry the scan job has no credentials for. The Operator documentation on private registries lists the ways to pass credentials.

Read the operator log for the reconciler errors behind any of these:

```console
$ kubectl logs deployment/trivy-operator -n trivy-system
```

## Quick Reference

The commands you reach for most, in the order this manual presents them. Replace `<image>` with a tag or, preferably, a digest reference.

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
| `trivy config ./deploy` | Misconfigurations in infrastructure as code |
| `trivy config --helm-values values.yaml ./chart` | Render a chart with your values first |
| `trivy config --tf-vars prod.tfvars ./tf` | Terraform with a variable file |
| `trivy config tfplan.json` | Scan a Terraform plan |
| `trivy fs --secret-config trivy-secret.yaml .` | Secret scan with tuned rules |
| `trivy image --scanners license <image>` | License scan |
| `trivy k8s --report summary` | One-time scan of the cluster in the current context |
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
| `trivy image --input app.tar --skip-db-update --skip-java-db-update --skip-check-update --skip-vex-repo-update --offline-scan --skip-version-check --disable-telemetry` | Scan with no network ([Mirror the Databases Into an Airgap](#mirror-the-databases-into-an-airgap)) |
| `trivy --generate-default-config` | Dump every config key to `trivy-default.yaml` |
| `helm install trivy-operator aqua/trivy-operator -n trivy-system --create-namespace --version 0.39.0` | Deploy the Operator |
| `kubectl apply -f https://raw.githubusercontent.com/aquasecurity/trivy-operator/v0.37.0/deploy/static/trivy-operator.yaml` | Deploy the Operator without Helm |
| `docker compose up -d` (Trivy server) | Deploy a shared server for a fleet |
| `kubectl get vuln,configaudit -A` | Operator reports across the cluster |
| `kubectl get pods -n trivy-system` | Operator scan jobs and their state |

## Sources

- [https://trivy.dev/docs/latest/](https://trivy.dev/docs/latest/) (Trivy documentation home)
- [https://trivy.dev/docs/latest/getting-started/installation/](https://trivy.dev/docs/latest/getting-started/installation/) (install methods and official image locations)
- [https://trivy.dev/docs/latest/getting-started/signature-verification/](https://trivy.dev/docs/latest/getting-started/signature-verification/) (cosign verification of releases and images)
- [https://trivy.dev/docs/latest/guide/configuration/db/](https://trivy.dev/docs/latest/guide/configuration/db/) (databases, default locations, repository flags, `trivy clean`)
- [https://trivy.dev/docs/latest/guide/advanced/air-gap/](https://trivy.dev/docs/latest/guide/advanced/air-gap/) and [https://trivy.dev/docs/latest/guide/advanced/self-hosting/](https://trivy.dev/docs/latest/guide/advanced/self-hosting/) (connectivity requirements for the databases, VEX Hub, Maven Central and remote Terraform modules; mirroring; manual cache population)
- [https://trivy.dev/docs/latest/guide/configuration/filtering/](https://trivy.dev/docs/latest/guide/configuration/filtering/) (severity, status, `.trivyignore`, `.trivyignore.yaml`, Rego, VEX)
- [https://trivy.dev/docs/latest/guide/configuration/reporting/](https://trivy.dev/docs/latest/guide/configuration/reporting/) (formats, templates, `convert`)
- [https://trivy.dev/docs/latest/guide/configuration/others/](https://trivy.dev/docs/latest/guide/configuration/others/) (exit codes, `--exit-on-eol`, mirrors, telemetry)
- [https://trivy.dev/docs/latest/guide/target/container\_image/](https://trivy.dev/docs/latest/guide/target/container_image/) (image sources, tarballs, OCI layout, platform, size limit)
- [https://trivy.dev/docs/latest/guide/scanner/misconfiguration/](https://trivy.dev/docs/latest/guide/scanner/misconfiguration/) and [https://trivy.dev/docs/latest/guide/scanner/misconfiguration/config/config/](https://trivy.dev/docs/latest/guide/scanner/misconfiguration/config/config/) (IaC scanning, inline ignores with expiry)
- [https://trivy.dev/docs/latest/guide/coverage/iac/helm/](https://trivy.dev/docs/latest/guide/coverage/iac/helm/) and [https://trivy.dev/docs/latest/guide/coverage/iac/terraform/](https://trivy.dev/docs/latest/guide/coverage/iac/terraform/) (Helm value flags, Terraform plans and remote modules)
- [https://trivy.dev/docs/latest/guide/scanner/secret/](https://trivy.dev/docs/latest/guide/scanner/secret/) (secret rules and `trivy-secret.yaml`)
- [https://trivy.dev/docs/latest/guide/scanner/license/](https://trivy.dev/docs/latest/guide/scanner/license/) (license scanning, classes and severities, `--license-full`, `--ignored-licenses`)
- [https://trivy.dev/docs/latest/guide/target/kubernetes/](https://trivy.dev/docs/latest/guide/target/kubernetes/) (`trivy k8s`, namespace flags, report modes, node-collector)
- [https://trivy.dev/docs/latest/guide/supply-chain/sbom/](https://trivy.dev/docs/latest/guide/supply-chain/sbom/) and [https://trivy.dev/docs/latest/guide/target/sbom/](https://trivy.dev/docs/latest/guide/target/sbom/) (SBOM generation and scanning)
- [https://trivy.dev/docs/latest/guide/references/modes/client-server/](https://trivy.dev/docs/latest/guide/references/modes/client-server/) (server, client, endpoints, security notes)
- [https://trivy.dev/docs/latest/guide/references/configuration/cli/trivy\_image/](https://trivy.dev/docs/latest/guide/references/configuration/cli/trivy_image/) (CLI flag reference; also `trivy_config`, `trivy_server`, `trivy_convert`)
- [https://trivy.dev/docs/latest/guide/references/configuration/config-file/](https://trivy.dev/docs/latest/guide/references/configuration/config-file/) (`trivy.yaml` keys)
- [https://trivy.dev/docs/latest/guide/references/troubleshooting/](https://trivy.dev/docs/latest/guide/references/troubleshooting/) (errors by symptom)
- [https://trivy.dev/docs/latest/tutorials/integrations/gitlab-ci/](https://trivy.dev/docs/latest/tutorials/integrations/gitlab-ci/) (GitLab CI examples)
- [https://github.com/aquasecurity/trivy-action](https://github.com/aquasecurity/trivy-action) (GitHub Action v0.36.0 inputs and examples)
- [trivy-action `action.yaml` at the pinned commit](https://github.com/aquasecurity/trivy-action/blob/ed142fd0673e97e23eac54620cfb913e5ce36c25/action.yaml) (the `trivy-config` input sets `TRIVY_CONFIG` only when given)
- [https://trivy.dev/docs/latest/guide/coverage/os/google-distroless/](https://trivy.dev/docs/latest/guide/coverage/os/google-distroless/) (OS package detection in Google Distroless images)
- [GNU Affero General Public License v3, section 13](https://www.gnu.org/licenses/agpl-3.0.html#section13) (the remote network interaction condition)
- [https://github.com/aquasecurity/trivy/blob/v0.77.0/pkg/db/db.go](https://github.com/aquasecurity/trivy/blob/v0.77.0/pkg/db/db.go) (the vulnerability DB lives in the `db` subdirectory of the cache directory)
- [https://github.com/aquasecurity/trivy-db](https://github.com/aquasecurity/trivy-db) (database build interval)
- [https://aquasecurity.github.io/trivy-operator/latest/](https://aquasecurity.github.io/trivy-operator/latest/) (Trivy Operator install, CRDs, vulnerability scanner settings)
- [https://artifacthub.io/packages/helm/trivy-operator/trivy-operator](https://artifacthub.io/packages/helm/trivy-operator/trivy-operator) (the official Operator chart listing)
- [https://aquasecurity.github.io/trivy-operator/latest/getting-started/installation/kubectl/](https://aquasecurity.github.io/trivy-operator/latest/getting-started/installation/kubectl/) (the static manifest install)
- [https://aquasecurity.github.io/trivy-operator/latest/getting-started/installation/configuration/](https://aquasecurity.github.io/trivy-operator/latest/getting-started/installation/configuration/) (operator settings: scan job timeout, concurrency, report TTL, namespaces)
- [https://aquasecurity.github.io/trivy-operator/latest/getting-started/installation/troubleshooting/](https://aquasecurity.github.io/trivy-operator/latest/getting-started/installation/troubleshooting/) (missing reports, failed scan jobs)
- [https://github.com/aquasecurity/trivy-operator/blob/v0.37.0/deploy/helm/values.yaml](https://github.com/aquasecurity/trivy-operator/blob/v0.37.0/deploy/helm/values.yaml) (chart values: `targetNamespaces`, `operator.scanJobTimeout`, `operator.builtInTrivyServer`)
- [https://github.com/aquasecurity/trivy/releases/tag/v0.77.0](https://github.com/aquasecurity/trivy/releases/tag/v0.77.0) and [https://github.com/aquasecurity/trivy/blob/v0.77.0/CHANGELOG.md](https://github.com/aquasecurity/trivy/blob/v0.77.0/CHANGELOG.md) (v0.77.0, 2026-12-01; crypto scanner history)
- [https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23) (security advisory for the March 2026 compromise: affected versions, exposure windows, safe references, verification steps)
- [https://www.aquasec.com/blog/trivy-supply-chain-attack-what-you-need-to-know/](https://www.aquasec.com/blog/trivy-supply-chain-attack-what-you-need-to-know/) (Aqua's summary of the same incident)
