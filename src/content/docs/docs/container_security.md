---
title: "Container Security Field Manual"
description: "Choose a hardened base image, build a non-root service on it, produce an SBOM, scan and triage it, sign it, and admit only signed images from your own registry, in connected and disconnected sites."
sidebar:
  label: "Container Security"
  order: 73
---

Download the [Container Security PDF](/field-manuals/container_security.pdf) for offline use, the [EPUB](/field-manuals/epub/container_security.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#container-security-field-manual).

## About This Manual

This manual takes a service from source to a signed container image and a deployment that enforces image policy. It covers base-image selection (Iron Bank, Chainguard and Wolfi, Docker Hardened Images, distroless and Red Hat UBI), SBOMs, vulnerability triage, signing, runtime restrictions, admission policy, disconnected delivery and FIPS images. Tools with their own manuals are linked where they come up, not re-taught: [Trivy](/docs/trivy/), [Cosign](/docs/cosign/), [Kubernetes Security](/docs/kubernetes_security/), [Kyverno](/docs/kyverno/), [OPA](/docs/opa/), [Harbor](/docs/harbor/), [Zarf](/docs/zarf/), [Compliance](/docs/compliance/) and [Linux Hardening](/docs/linux_hardening/). You need Docker with Compose; the Kubernetes steps also need a disposable cluster with Kyverno installed. Read the [Docker Field Manual](/docs/docker/) first if images, tags and digests are unfamiliar.

- To pick a base image, go to [Choosing a Base Image](#choosing-a-base-image).
- To take one service from source to a signed, admitted deployment, follow [Deploy a Hardened Image](#deploy-a-hardened-image).
- Before a security review, work through [The Hardening Checklist](#the-hardening-checklist).
- If a pod is denied or a scan fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Vendor access and licensing terms, image tags, flags and policy fields were checked against official sources on 2026-12-12. It was written against **Syft 1.57.2** (released 2026-11-16), **Grype 0.122.1** (2026-11-18), **Trivy 0.77.0** (2026-12-01), **cosign 3.1.6** (2026-11-25), **Kyverno 1.20.0** with Helm chart 3.10.0 (2026-11-12), **Kubernetes 1.37**, **Go 1.27.5** and the distroless `static-debian13` image. Image access terms changed in 2025 and 2026 and keep changing, so recheck a vendor's terms before you build a program on them. The `$` is the shell prompt; do not type it. The example registry is `registry.example.test`.

## Purpose and Scope

A container image is a stack of filesystem layers plus a small configuration document: the user to run as, the entrypoint, environment variables and labels. When you build a service, most of those layers are not yours. A typical image carries four things:

| Layer | Example | Who Patches It |
| --- | --- | --- |
| Base userland | Debian `libc6`, `openssl`, `bash`, `apt` | The base image publisher, when you rebuild |
| Language runtime | Python, a JVM, Node.js, Go's standard library | The runtime project, through the base or your build |
| Application dependencies | npm, PyPI, Maven or Go modules | You, through your lockfile |
| Your code | The binary or scripts you wrote | You |

A vulnerability scanner reads the package inventory of every layer and matches each package and version against advisories, the published records of a CVE (Common Vulnerabilities and Exposures, a numbered public vulnerability). It reports every match, whether or not your service ever loads that package. That is why the base image decides most of the result: a full Debian or Ubuntu base brings hundreds of packages you never call, each one a future finding, while a minimal base brings a handful.

For example, the Go web server built later in this manual, on the distroless `static-debian13` image, has an SBOM (software bill of materials, the list of packages inside) of nine entries: six small Debian packages such as `ca-certificates` and `tzdata`, the Go standard library, the service and the image itself. The same binary on a full Debian image inherits the whole distribution, its shell, its package manager and every advisory filed against them.

### The Threat Model

A threat model is the short list of things you defend against. Without one, you cannot say why a control is there or which control matters most. Four threat classes cover nearly everything that goes wrong with containers, and each control in this manual answers one or more of them. [Harden the Runtime](#harden-the-runtime) explains the runtime controls named here.

| Threat | What Goes Wrong | Main Controls |
| --- | --- | --- |
| The shared kernel | Every container on a host makes system calls into one kernel. A kernel bug reachable from a container is a host compromise. | Seccomp, dropped capabilities, no-new-privileges, kernel patching, a sandboxed runtime or a VM for hostile code |
| Escapes through runtime or configuration | Runtime bugs, and far more often settings that give the container host access: `--privileged`, host mounts, host namespaces, the engine socket. | Current runtimes, review of risky flags, rootless operation, Pod Security |
| The image supply chain | You run what you pull: a compromised base, a vulnerable dependency, a tag that now points at different content. | Hardened bases, digest pins, SBOMs, scanning, signing, admission policy |
| The control plane | The Docker or Podman socket and any remote API create containers, and creating containers with chosen flags is host control. | No socket in containers, authenticated remote access only |

Rank them for your own environment. On a single-tenant host that runs only your own code, the supply chain and misconfiguration are far more likely than a kernel zero-day (a bug exploited before a fix exists). On a host that runs other people's code, the kernel and runtime threats come first.

Runtime escapes are real and happen again and again. `runc`, the low-level runtime under Docker, containerd and CRI-O, has had several: CVE-2019-5736 (a container overwriting the host `runc` binary), CVE-2024-21626 (a leaked file descriptor that let `WORKDIR` reach the host filesystem), and three disclosed on 2025-11-05 (CVE-2025-31133, CVE-2025-52565 and CVE-2025-52881) that bypass `runc`'s protections on `/proc` writes, fixed in runc 1.2.8, 1.3.3 and 1.4.0-rc.3. Track the runtime version on every host and patch it on a schedule, the same way you patch images.

## Choose a Hardened Base Image

The base image is the one decision that changes your scan results more than any other, so make it first. If you only need the decision, the table in [Choosing a Base Image](#choosing-a-base-image) maps common situations to a source; this section explains each source and its access terms.

A *hardened image* is one built to a documented standard, rebuilt continuously, scanned by more than one tool, and shipped with the evidence: an SBOM, a signature, and often provenance (a signed record of how and from what source the image was built) and VEX statements (signed notes that say a reported vulnerability does not affect the image). [Sign and Prove Provenance](#sign-and-prove-provenance) and [Record Non-Exploitable Findings With VEX](#record-non-exploitable-findings-with-vex) cover both. The Iron Bank methodology is a good working definition, and its rules are good practice anywhere:

- Rebase onto an approved hardened base.
- Build without internet access, from inputs declared and checksummed in advance.
- Track the latest release of the application and its dependencies.
- Run as a non-root user unless a written justification says why not.
- Accept continuous rescanning, and justify every new finding within a time limit.

Two points cause the most confusion in assessments. First, a hardened image is evidence, not an authorization: no image carries an Authority to Operate (ATO, the formal approval to run a system, covered in [the Compliance manual](/docs/compliance/)); your program reuses the image's evidence inside its own authorization. Second, hardened is a process, not a state. An image that was clean three months ago accumulates findings as its packages age, which is why the rebuild loop in [Set a Patch Cadence](#set-a-patch-cadence) is the real control. The five sources below are the ones a platform engineer meets most.

### Iron Bank

Iron Bank is the US Department of Defense (DoD) repository of hardened container images, run by Platform One, the DoD's DevSecOps program (DevSecOps: development, security and operations in one delivery pipeline). Its documentation describes more than 1,000 hardened vendor and open source images, and its services have distinct names you will see everywhere:

| Service | Purpose and Scope |
| --- | --- |
| Iron Bank (`ironbank.dso.mil`) | The catalog site listing images and their scan reports |
| Repo1 (`repo1.dso.mil`) | The public GitLab that holds every hardening repository and the build pipeline |
| Registry1 (`registry1.dso.mil`) | The OCI registry (a registry that follows the Open Container Initiative image standard; here a Harbor instance) you pull images from |
| VAT (`vat.dso.mil`) | The Vulnerability Assessment Tracker: findings and justifications per image |

**Who can use it and what it costs.** Iron Bank states there is no cost to users or contributors; the DoD funds it. It is public at Impact Level 2 (IL2) and open to anyone to consume or contribute, with DoD organizations and vendors as the main audience; access for non-US organizations is assessed case by case. **Registry1 does not allow anonymous pulls.** You need a free Platform One SSO (single sign-on) account, which you register yourself with a name, email address and password. Your pull password is the *CLI secret* in your Registry1 user profile; for automated mirroring, request a robot account from the Iron Bank help desk.

**How images get in.** There are no direct uploads. A contributor supplies a `Dockerfile` and a `hardening_manifest.yaml` that lists every external download with its checksum; the pipeline builds offline, generates SBOMs with Syft, scans with several tools including OpenSCAP checks against the STIG (Security Technical Implementation Guide, the DoD configuration standard), publishes findings to VAT, and signs the result. Images are rebuilt every 24 hours and rescanned every 12.

**The justification model.** Each image is judged against the Acceptance Baseline Criteria (ABC), which set a clock per severity, and given an Overall Risk Assessment (ORA) score:

| Severity | Justify Within | Remediate Within |
| --- | --- | --- |
| Critical | 5 days | 15 days |
| High | 10 days | 35 days |
| Medium | 30 days | 180 days |
| Low | 60 days | 360 days |

**Tags and signatures.** Images keep version tags, for example `registry1.dso.mil/ironbank/redhat/ubi/ubi9:9.6`. Images and their attestations (Syft SBOMs in SPDX and CycloneDX, the VAT findings, and the hardening manifest) are signed with cosign using a key under the Platform One certificate authority, not the public Sigstore log, so you verify with the published key and skip the log check. The signing key was rotated on 2025-09-04; fetch the current `ironbank-signing-pubkey.pem` from the Iron Bank signing documentation, not from an old runbook. Verify an image with it:

```console
$ cosign verify --key ironbank-signing-pubkey.pem --insecure-ignore-tlog=true registry1.dso.mil/ironbank/redhat/ubi/ubi9:9.6
```

### Chainguard Images and Wolfi

Wolfi is an open source, glibc-based Linux distribution built for containers and packaged with `apk`; its build recipes are Apache 2.0. Chainguard Images (now called Chainguard Containers) are minimal images built from source on Wolfi and served from `cgr.dev`, each with an SBOM, a signature and SLSA provenance (a build record graded by the SLSA framework, explained in [Sign and Prove Provenance](#sign-and-prove-provenance)).

**What is free.** The public catalog under `cgr.dev/chainguard/` is free to use and needs no account, but it serves only the newest build of each image, tagged `latest` and `latest-dev` (`-dev` variants add a shell and `apk`). A version tag such as `cgr.dev/chainguard/go:1.25` returns `MANIFEST_UNKNOWN` without a plan. The open Wolfi packages and the `wolfi-base` image stay free.

**What requires a plan.** In November 2026 Chainguard launched self-serve plans:

| Plan | Price | Images | Limits and Notes |
| --- | --- | --- | --- |
| Starter | $0, no card, no end date | 5 images you choose, with all supported versions | Up to 5 members from your email domain; 100 GiB of image downloads a month; no FIPS images; picks cannot be swapped |
| Team | $500 a month by card | 5 picks with all versions, plus the latest build of every other image | Unlimited members; 1 TiB downloads a month |
| Enterprise | Contract | Unlimited | FIPS images (a separate catalog of 1,300+), developer-tool and commercial images |

The plan limits begin refusing requests on 2027-01-01.

**Tag policy.** Because the free tier serves only `latest`, pin by digest and let a bot move the digest. The content behind `latest` can change without warning: on 2026-12-07 the default `static` tags dropped time zone data, which moved to `static:latest-tzdata`. A digest pin does not change under you.

Verify a Chainguard image against its release workflow identity:

```console
$ cosign verify --certificate-oidc-issuer=https://token.actions.githubusercontent.com --certificate-identity=https://github.com/chainguard-images/images/.github/workflows/release.yaml@refs/heads/main cgr.dev/chainguard/static:latest
```

### Docker Hardened Images

Docker Hardened Images (DHI) are minimal, non-root images built on Debian and Alpine, with glibc (the GNU C library) and musl (a smaller C library) variants and separate dev and runtime images. Each ships with an SBOM, SLSA Build Level 3 provenance and VEX statements, all signed.

**What is free.** Since December 2025 the whole DHI catalog is free under Apache 2.0 in the Community tier. Pulls are not anonymous: you sign in to `dhi.io` with a free Docker account, then pull, for example `dhi.io/python:3.13`. Images keep version tags.

**What requires a subscription:**

| Tier | Price | Adds |
| --- | --- | --- |
| Community | Free | Hardened images, SBOMs, SLSA Build L3 provenance, full CVE visibility, Apache 2.0 |
| Select | From $5,000 per repository | FIPS and STIG variants, critical CVE fixes within 7 days under an SLA (service level agreement), up to 5 customizations |
| Enterprise | Contract | Unlimited customizations including system packages, the hardened system packages repository, and the Extended Lifecycle Support add-on (up to 5 more years of updates after upstream end of life) |

Read the attestations Docker attached to an image, including its VEX:

```console
$ docker scout attest list dhi.io/python:3.13
```

### Distroless

Distroless images, published by Google, contain an application's runtime dependencies and nothing else: no shell, no package manager. They are free, Apache 2.0, and pulled anonymously from `gcr.io/distroless/`. The current set is built on Debian 13, named with a `-debian13` suffix: `static` (for static binaries, about 2 MiB), `base` (glibc), `base-nossl`, `cc` (adds libgcc), and runtime images for Java 17, 21 and 25, Node.js 22, 24 and 26, and Python 3.

**Tag policy.** Distroless publishes only four tags per image: `latest`, `nonroot`, `debug` and `debug-nonroot`. There are no version tags, and the project states that any other tag is deprecated and no longer updated, which includes the older `-debian12` names. Use the `nonroot` tag (user 65532) and pin it by digest. The `debug` tags add a BusyBox shell for troubleshooting and never belong in production.

Verify a distroless image with its keyless identity:

```console
$ cosign verify gcr.io/distroless/static-debian13:nonroot --certificate-oidc-issuer https://accounts.google.com --certificate-identity keyless@distroless.iam.gserviceaccount.com
```

### Red Hat Universal Base Image

The Universal Base Image (UBI) is a free subset of Red Hat Enterprise Linux (RHEL) under the UBI End User License Agreement: anyone can use and redistribute it, on any platform, without a subscription. Red Hat supports it only on RHEL or OpenShift; elsewhere you get updates without support. Adding non-UBI RHEL packages needs a subscription and makes the result non-redistributable.

UBI comes in four variants: `ubi` (full `dnf`), `ubi-minimal` (`microdnf`), `ubi-micro` (no package manager) and `ubi-init` (runs systemd). Images live at `registry.access.redhat.com/ubi10/` and `registry.access.redhat.com/ubi9/`, with version tags; the `ubi10/ubi-micro` image was at UBI 10.3 on the check date. Choose it when your hosts run RHEL, when you need Red Hat support, or when your FIPS evidence comes from RHEL; it is larger than the options above.

### Scratch and Alpine

Two more bases appear in reviews. `scratch` is the empty image: the smallest possible base for a static binary, but you copy in CA certificates and time zone data yourself. Alpine is small but uses musl instead of glibc, so choose it only when your stack is tested on musl. Software built and tested only against glibc can behave differently on musl.

### Base Image Access and Licensing Summary

| Source | Cost to Pull | Account | Version Tags | FIPS Images |
| --- | --- | --- | --- | --- |
| Iron Bank | Free | Platform One SSO account required | Yes | FIPS-friendly bases (UBI, Debian, Ubuntu, Alpine, SUSE) |
| Chainguard public | Free | None | `latest` and `latest-dev` only | No |
| Chainguard Starter | Free | Chainguard account | 5 images, all versions | No |
| Chainguard Enterprise | Contract | Chainguard account | All | Yes |
| Docker Hardened Images Community | Free | Docker account | Yes | No |
| Docker Hardened Images Select or Enterprise | Paid | Docker subscription | Yes | Yes |
| Distroless | Free | None | No (four rolling tags) | No |
| Red Hat UBI | Free | None | Yes | Inherits host FIPS mode on RHEL |

## Build on a Hardened Base

A hardened base protects you only if your own build keeps it that way. Most failed reviews come from the build: a compiler left in the runtime image, a root user, a secret in a layer, or a base tag that now points at different content and nobody noticed. The [Docker Field Manual](/docs/docker/) covers Dockerfile syntax; these are the rules a reviewer checks:

- **Multi-stage builds.** Compile in a build stage, then copy only the artifact into a minimal runtime stage, so compilers and package caches never ship.
- **Smallest runtime that works.** `scratch` or distroless `static` for a static binary; distroless `base` or `cc`, a Chainguard or DHI runtime image, or `ubi-micro` for a dynamic one.
- **A numeric non-root user.** Set `USER 65532:65532`, not `USER nonroot`: Kubernetes `runAsNonRoot` cannot prove a user name is not root, so the kubelet refuses to start the container ([Failure Modes and Fixes](#container-will-not-start-image-has-a-non-numeric-user)).
- **No shell or package manager at runtime.** An attacker finds no `sh`, `curl` or `apt` to build on. The cost is debugging, covered in [Failure Modes and Fixes](#exec-fails-because-the-image-has-no-shell).
- **Pin by digest.** A tag is a movable pointer; a digest (`sha256:...`, the hash of the image manifest) names exact content. Write both, `FROM golang:1.27.5-trixie@sha256:<digest>`, and pair every pin with a bot (Renovate or Dependabot) that opens a reviewed change when the tag moves. A pin that nobody updates keeps the old packages and collects findings as they age.
- **Base as a build argument.** Pass the base as an `ARG`, as Iron Bank requires, so a pipeline can swap in a mirror without editing the Dockerfile.
- **No `ADD`, and a `.dockerignore`.** `ADD` fetches URLs and unpacks archives; use `COPY`, and exclude `.git`, keys and build output from the context.
- **Secrets only through secret mounts.** A value passed with `ARG`, `ENV` or `COPY` survives in the image history; use `RUN --mount=type=secret` ([the Secrets manual](/docs/secrets/)).
- **Reproducibility.** Aim for the same inputs to produce the same digest, so a second party can confirm the image came from your source. Strip paths and build IDs (`go build -trimpath -ldflags="-buildid="`), pin every input, and pin timestamps with the `SOURCE_DATE_EPOCH` build argument (usually `git log -1 --pretty=%ct`) plus the image exporter option `rewrite-timestamp=true` (BuildKit, Docker's build engine, version 0.13 and later).

## Deploy a Hardened Image

This section puts the rules above into practice on one service. You build a small Go service on a hardened base, generate an SBOM, scan it, sign it, and deploy it to Kubernetes. It runs non-root on a read-only filesystem, behind admission policies (rules the Kubernetes API server checks before it accepts a pod) that refuse unsigned images and images from any other registry.

The work runs in three steps. Docker Compose drives the local build-and-scan loop, and comes first because the image must exist before Kubernetes can run it. Next you push and sign the image. Plain manifests then deploy it. Helm does not apply here: the workload is one Deployment and one Service with nothing to template, and a chart adds a layer to review without removing any. The admission engine itself installs from its own chart, as [the Kyverno manual](/docs/kyverno/#deploy-kyverno) shows.

The figure shows the whole path: the image and its evidence meet in your registry, and admission reads them back before any pod runs.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/container_security-light.svg" alt="One service image from source to a running pod, in three lanes. In the build lane, a multi-stage build on a hardened base pinned by digest produces a non-root image with no shell. 1: Syft writes its SBOM and Trivy or Grype scans it, failing only on fixable findings. 2: the image is pushed to your own registry, and cosign signs its digest with the release key and attaches the SBOM as a signed attestation. 3: the registry stores the image, signature and SBOM together under that digest. A patch cadence rebuilds the image on a new base, on a schedule or on a new CVE. In the cluster lane, 4: a Deployment that names the image by digest goes to the API server. 5: Kyverno admission reads the signature from the registry and denies any image from another registry or not signed with the release key, and Pod Security rejects risky settings. 6: only an admitted pod runs, as a non-root user on a read-only root filesystem." width="760" height="387" loading="lazy" />
  <img class="fig-d" src="/diagrams/container_security-dark.svg" alt="" aria-hidden="true" width="760" height="387" loading="lazy" />
  <figcaption>The registry is the meeting point: CI writes the image, its signature and its SBOM there by digest, and admission verifies them there before a pod can run. A rebuild loop keeps the base current, so the scan stays clean as packages age.</figcaption>
</figure>

### With Docker Compose

Start with the service. It answers `GET /` and `GET /healthz`, and it can probe its own health endpoint, because the runtime image has no shell or `curl` for a health check to call. Save it as `main.go`:

```go
package main

import (
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	addr := flag.String("addr", ":8080", "listen address")
	probe := flag.String("healthcheck", "", "GET this URL, exit 0 on HTTP 200, else 1")
	flag.Parse()

	// Distroless images have no shell or curl, so the binary probes itself.
	if *probe != "" {
		client := http.Client{Timeout: 2 * time.Second}
		resp, err := client.Get(*probe)
		if err != nil || resp.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		os.Exit(0)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintln(w, "ok")
	})
	mux.HandleFunc("GET /", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintf(w, "hello from uid %d\n", os.Getuid())
	})

	srv := &http.Server{Addr: *addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	log.Printf("listening on %s", *addr)
	log.Fatal(srv.ListenAndServe())
}
```

Save the module file as `go.mod`:

```text
module example.test/hello

go 1.27
```

Save the `Dockerfile`. Both bases are pinned by digest and passed as build arguments, so you can point them at a mirror or swap in a Chainguard, DHI or Iron Bank base without editing the file. Replace each digest with the one you resolve and verify for your platform:

```dockerfile
# Build stage: full toolchain, never shipped.
ARG BUILD_IMAGE=golang:1.27.5-trixie@sha256:0927a69e8e51ee2a7c8a9eebd81faf0dc9b363f3192a7e84f8c9b41635565f3c
# Runtime stage: no shell, no package manager, nonroot user 65532.
ARG RUNTIME_IMAGE=gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5

FROM ${BUILD_IMAGE} AS build
WORKDIR /src
COPY go.mod main.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -buildid=" -o /out/hello .

FROM ${RUNTIME_IMAGE}
COPY --from=build /out/hello /hello
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/hello"]
```

Save a `.dockerignore` so keys and scan output never enter the build context:

```text
.git
out/
*.key
*.tar
```

Save `compose.yaml`. The `app` service runs with the restrictions the Kubernetes manifests apply later. The scanner services sit in a `scan` profile, so `docker compose up` ignores them, and each reads a saved image file from `./out` instead of the Docker socket, which keeps the socket out of every container and works the same on a disconnected host:

```yaml
name: hello-lab

services:
  app:
    build:
      context: .
    image: hello:1.0.0
    user: "65532:65532"
    read_only: true                    # immutable root filesystem
    cap_drop: [ALL]                    # the service needs no capabilities
    security_opt:
      - no-new-privileges:true         # setuid binaries cannot raise privileges
    ports:
      - "127.0.0.1:8080:8080"
    mem_limit: 64m
    pids_limit: 64
    healthcheck:                       # exec form: the image has no shell
      test: ["CMD", "/hello", "-healthcheck", "http://127.0.0.1:8080/healthz"]
      interval: 10s
      timeout: 3s
      retries: 3
      start_period: 5s
    restart: unless-stopped

  sbom:                                # docker compose run --rm sbom
    image: anchore/syft:v1.57.2@sha256:e97e20b6e6d1699c60296b66ab337941724f9bd06ac279d893eda89601fc4b2a
    profiles: [scan]
    volumes:
      - ./out:/out
    command: ["scan", "docker-archive:/out/hello.tar",
              "-o", "spdx-json=/out/hello.spdx.json",
              "-o", "cyclonedx-json=/out/hello.cdx.json"]

  scan:                                # docker compose run --rm scan
    image: aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36
    profiles: [scan]
    volumes:
      - ./out:/out:ro
      - trivy-cache:/root/.cache/trivy
    command: ["image", "--input", "/out/hello.tar",
              "--severity", "HIGH,CRITICAL", "--ignore-unfixed", "--exit-code", "1"]

  rescan:                              # docker compose run --rm rescan
    image: anchore/grype:v0.122.1@sha256:661583704a253c0448ed63998b5ea2cd9d5a76ee71eedc4aed439b8ce3e93a1c
    profiles: [scan]
    environment:
      GRYPE_DB_CACHE_DIR: /grype-db
    volumes:
      - ./out:/out:ro
      - grype-db:/grype-db
    command: ["sbom:/out/hello.spdx.json", "--only-fixed", "--fail-on", "high"]

volumes:
  trivy-cache:
  grype-db:
```

The named volumes `trivy-cache` and `grype-db` hold the scanners' vulnerability databases between runs, so each scan downloads only updates.

Check the file before you use it:

```console
$ docker compose config --quiet
```

Build the image:

```console
$ docker compose build
```

Start the service:

```console
$ docker compose up -d
```

Wait about ten seconds, then confirm the health check passed:

```console
$ docker compose ps
NAME              IMAGE         COMMAND    SERVICE   CREATED          STATUS                    PORTS
hello-lab-app-1   hello:1.0.0   "/hello"   app       13 seconds ago   Up 12 seconds (healthy)   127.0.0.1:8080->8080/tcp
```

Prove it answers, and that it runs as the non-root user:

```console
$ curl http://127.0.0.1:8080/
hello from uid 65532
```

Prove there is no shell to land in:

```console
$ docker compose exec app sh
OCI runtime exec failed: exec failed: unable to start container process: exec: "sh": executable file not found in $PATH: unknown
```

Save the image to a file the scanners can read without the Docker socket:

```console
$ mkdir -p out && docker save -o out/hello.tar hello:1.0.0
```

Generate the SBOM in SPDX and CycloneDX:

```console
$ docker compose run --rm sbom
```

Scan the image, failing on any high or critical finding that has a fix. Exit code 1 means the gate failed:

```console
$ docker compose run --rm scan
```

Rescan from the SBOM alone, the way a nightly job rescans images it no longer has to pull. Grype returns exit code 2 when it finds a fixable high or critical vulnerability:

```console
$ docker compose run --rm rescan
```

On a current base, both scanners normally report zero vulnerabilities for this service. If they report findings, [Scan and Triage Findings](#scan-and-triage-findings) explains what to do with them. Grype also warns that Go matching falls back to module granularity because the SBOM carries no function symbols; that means possible false positives, not a failed scan.

### Push and Sign the Image

Kubernetes pulls from a registry, and admission policy checks signatures stored in that registry, so push the image to your approved registry next. The [Harbor manual](/docs/harbor/) covers running one. Tag the image for the registry:

```console
$ docker tag hello:1.0.0 registry.example.test/apps/hello:1.0.0
```

Push it:

```console
$ docker push registry.example.test/apps/hello:1.0.0
```

Print the reference by digest. Everything from here on uses this value, never the tag:

```console
$ docker image inspect registry.example.test/apps/hello:1.0.0 --format '{{index .RepoDigests 0}}'
```

Create a signing key pair; cosign prompts for a passphrase and writes `cosign.key` (the private key, which you keep secret) and `cosign.pub` (the public key, which verifiers use). For anything beyond a lab, keep the private key in a KMS (key management service) instead of a file, as [the Cosign manual](/docs/cosign/#private-key-storage-options) explains:

```console
$ cosign generate-key-pair
```

A transparency log is a public, append-only record of signatures that anyone can audit; Sigstore's log is called Rekor. This lab signs without it, the path a disconnected site takes. Create a signing configuration that lists no services:

```console
$ cosign signing-config create --out no-services.json
```

Sign the image by digest:

```console
$ cosign sign --key cosign.key --signing-config no-services.json registry.example.test/apps/hello@sha256:<digest>
```

Attach the SBOM as a signed attestation, so a verifier can prove who produced it and which digest it describes:

```console
$ cosign attest --key cosign.key --signing-config no-services.json --type spdxjson --predicate out/hello.spdx.json registry.example.test/apps/hello@sha256:<digest>
```

Verify the signature. `--insecure-ignore-tlog` is required because nothing was logged; on a connected site that signs with the public log, drop it:

```console
$ cosign verify --key cosign.pub --insecure-ignore-tlog registry.example.test/apps/hello@sha256:<digest>
```

List what now hangs off the digest:

```console
$ cosign tree registry.example.test/apps/hello@sha256:<digest>
```

### On Kubernetes With Manifests

The manifests run the service under the `restricted` profile of Pod Security Admission, the check built into Kubernetes that rejects pods with risky settings. They apply the same restrictions Compose applied: a numeric non-root user, a read-only root filesystem, every capability dropped, privilege escalation off, the runtime's default seccomp profile, and no service account token. The namespace label `images.example.test/policy: enforce` opts it into the admission policies. Save this as `hello.yaml` with your digest substituted:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: hello
  labels:
    pod-security.kubernetes.io/enforce: restricted   # reject pods that fail the restricted profile
    pod-security.kubernetes.io/enforce-version: latest
    images.example.test/policy: enforce              # opt in to the image policies below
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hello
  namespace: hello
  labels:
    app: hello
spec:
  replicas: 2
  selector:
    matchLabels:
      app: hello
  template:
    metadata:
      labels:
        app: hello
    spec:
      automountServiceAccountToken: false            # the service never calls the API server
      securityContext:
        runAsNonRoot: true
        runAsUser: 65532
        runAsGroup: 65532
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: hello
          image: registry.example.test/apps/hello@sha256:<digest>   # always by digest
          ports:
            - name: http
              containerPort: 8080
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          resources:
            requests:
              cpu: 10m
              memory: 16Mi
            limits:
              memory: 64Mi
          readinessProbe:
            httpGet:
              path: /healthz
              port: http
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /healthz
              port: http
            periodSeconds: 10
---
apiVersion: v1
kind: Service
metadata:
  name: hello
  namespace: hello
spec:
  selector:
    app: hello
  ports:
    - name: http
      port: 80
      targetPort: http
```

The service writes nothing to disk, so it needs no writable volume. A service that needs scratch space gets an `emptyDir` mounted at that path, as [Pod Fails With Read-Only Filesystem Errors](#pod-fails-with-read-only-filesystem-errors) shows.

Two Kyverno 1.20 policies do the admission work. Kyverno is a policy engine that the API server calls on every pod create or update. A `ValidatingPolicy` refuses any image outside `registry.example.test/apps/`, and an `ImageValidatingPolicy` refuses any image there that the release key did not sign. Both match the `pods/ephemeralcontainers` subresource as well as `pods`. An ephemeral container is a temporary container that `kubectl debug` adds to a running pod, and it is added through that subresource, not through a pod create. Without that match, anyone allowed to debug can attach an unsigned container from any registry.

Kyverno generates matching rules for Deployments and other pod controllers automatically, and rewrites an admitted tag to its digest, so a pod created with `registry.example.test/apps/hello:1.0.0` runs as `registry.example.test/apps/hello:1.0.0@sha256:<digest>`. Save this as `admission.yaml`, pasting the base64 body of `cosign.pub` between the PEM lines:

```yaml
apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: approved-registry-only
spec:
  validationActions: [Deny]
  matchConstraints:
    namespaceSelector:
      matchLabels:
        images.example.test/policy: enforce
    resourceRules:
      - apiGroups: [""]
        apiVersions: ["v1"]
        operations: ["CREATE", "UPDATE"]
        resources: ["pods", "pods/ephemeralcontainers"]
  variables:
    - name: allImages
      expression: >-
        object.spec.containers.map(c, c.image) +
        object.spec.?initContainers.orValue([]).map(c, c.image) +
        object.spec.?ephemeralContainers.orValue([]).map(c, c.image)
  validations:
    - expression: "variables.allImages.all(i, i.startsWith('registry.example.test/apps/'))"
      message: "Images must come from registry.example.test/apps/."
---
apiVersion: policies.kyverno.io/v1
kind: ImageValidatingPolicy
metadata:
  name: signed-by-release-key
spec:
  validationActions: [Deny]
  failurePolicy: Fail
  webhookConfiguration:
    timeoutSeconds: 15
  evaluation:
    background:
      enabled: false
  matchConstraints:
    namespaceSelector:
      matchLabels:
        images.example.test/policy: enforce
    resourceRules:
      - apiGroups: [""]
        apiVersions: ["v1"]
        operations: ["CREATE", "UPDATE"]
        resources: ["pods", "pods/ephemeralcontainers"]
  matchImageReferences:
    - glob: "registry.example.test/apps/*"
  attestors:
    - name: release
      cosign:
        key:
          data: |
            -----BEGIN PUBLIC KEY-----
            <contents of cosign.pub>
            -----END PUBLIC KEY-----
        ctlog:
          insecureIgnoreTlog: true      # signed without a transparency log; remove if you sign with Rekor
  validations:
    - expression: >-
        (images.containers + images.initContainers + images.ephemeralContainers)
          .map(image, verifyImageSignatures(image, [attestors.release])).all(n, n > 0)
      message: "Images must be signed with the release key."
```

Kyverno must be installed first, as [the Kyverno manual](/docs/kyverno/#deploy-kyverno) shows, and its admission controller must reach the registry and trust its TLS certificate (a private CA goes in the chart's `global.caCertificates.data` value). Apply the policies:

```console
$ kubectl apply -f admission.yaml
```

Confirm both report ready before you rely on them:

```console
$ kubectl get validatingpolicy,imagevalidatingpolicy
```

Deploy the service:

```console
$ kubectl apply -f hello.yaml
```

Wait for the rollout:

```console
$ kubectl -n hello rollout status deployment/hello --timeout=120s
```

Forward the Service to your workstation in a second terminal; the command stays in the foreground:

```console
$ kubectl -n hello port-forward svc/hello 8080:80
```

Request it:

```console
$ curl http://127.0.0.1:8080/
hello from uid 65532
```

Now prove the policies refuse what they should. Until you have seen a policy deny a request, you do not know that it works. An image from another registry is denied with `Images must come from registry.example.test/apps/.`; an unsigned image pushed to the approved registry is denied with `Images must be signed with the release key.` and the detail `no signatures found`. Try the first with a server-side dry run, which runs admission without creating anything:

```console
$ kubectl -n hello run outside --image=docker.io/library/alpine:3.23 --dry-run=server --overrides='{"spec":{"securityContext":{"runAsNonRoot":true,"runAsUser":65532,"seccompProfile":{"type":"RuntimeDefault"}},"containers":[{"name":"outside","image":"docker.io/library/alpine:3.23","securityContext":{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]}}}]}}'
```

The override's security context lets Pod Security admit the pod, so the image policy is what refuses it; without it Pod Security rejects the pod first and the image policy goes untested. The command fails with the registry message, which is the expected result.

These steps are a lab starting point. For production, sign in CI (continuous integration, the pipeline that builds each change) with a KMS key or a keyless workflow identity ([the Cosign manual](/docs/cosign/)), roll each policy out in `Audit` mode before `Deny` ([the Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely)), run Kyverno with replicas, serve the registry over TLS from a trusted CA ([the TLS Certificates manual](/docs/tls_certificates/)), and give the cluster its registry credentials through a Secret, not a values file ([the Secrets manual](/docs/secrets/)).

## SBOMs: Know What Is Inside

The deploy section generated an SBOM; this section explains what it holds. An SBOM is the machine-readable inventory of an image: every package, its version, its license, the file that proved it exists, and the identifiers scanners match on. Two standard formats exist, and Syft writes both:

| Format | Steward | Syft Output Name | Version Syft 1.57 Writes |
| --- | --- | --- | --- |
| SPDX | Linux Foundation, ISO/IEC 5962 | `spdx-json`, `spdx-tag-value` | SPDX 2.3 (the SPDX 3.0.1 specification also exists) |
| CycloneDX | OWASP, ECMA-424 | `cyclonedx-json`, `cyclonedx-xml` | CycloneDX 1.7 |

Provide whichever format your consumer requests; many programs want both. Each package entry carries a `purl` (package URL, such as `pkg:deb/debian/tzdata@2026f-0+deb13u1`), the key scanners match on, and the document records the image digest it describes, which binds the SBOM to one artifact.

An SBOM has three main uses: rescanning stored SBOMs nightly without pulling images, answering "do we ship this package?" in minutes when a widely exploited CVE is published, and license review. Store each SBOM beside its image as a signed attestation keyed by digest, as the deploy section did; an unsigned SBOM file in a bucket proves nothing about who produced it. BuildKit can also generate the SBOM during the build with `docker buildx build --sbom=true`, given a builder that stores attestations (the `docker-container` driver, or the containerd image store).

## Scan and Triage Findings

With an SBOM in hand, the next job is to find out which of its packages have known vulnerabilities and decide what to do about each one. A scanner does the first part. Trivy and Grype are the two common open source scanners; pick one as your gate and configure it carefully, rather than running both without tuning either ([the Trivy manual](/docs/trivy/) covers Trivy in depth).

A gate that fails only on fixable high and critical findings is one manageable starting policy. `--ignore-unfixed` (Trivy) and `--only-fixed` (Grype) hide findings with no released fix from the gate. Keep the complete scan report as well, and assess serious findings without a released fix separately: removing the component, disabling the exposed feature, isolating the service or holding the deployment may still be necessary. Record the owner, decision and expiry for every accepted exception. Scan in CI, in the registry on a schedule ([Harbor runs Trivy natively](/docs/harbor/#vulnerability-scanning-with-trivy)), and against what is running. New advisories are published every day, so an image that scanned clean yesterday can have findings today.

Triage each remaining finding with four questions, in order:

1. **Is it in the base or in my code?** A `deb`, `apk` or `rpm` finding belongs to the base; rebuild on a newer base digest first.
2. **Is there a fixed version?** If yes, take it.
3. **Is it reachable?** For Go, `govulncheck` (the Go project's vulnerability checker) reports whether your code calls the vulnerable function. A finding in code your service never calls is a candidate for a VEX statement.
4. **What is the deadline?** If you cannot fix it now, record a justification and an expiry date, for example in `.trivyignore.yaml` as [Ignoring Findings](/docs/trivy/#ignoring-findings) shows; never an open-ended ignore.

### Record Non-Exploitable Findings With VEX

Some findings are real package matches that cannot hurt your service, for example a vulnerable function your code never calls. VEX (Vulnerability Exploitability eXchange) is a machine-readable statement that a product is or is not affected by a specific vulnerability. An ignore file is your private note; a VEX document is a signed claim you publish with the image, and scanners apply it automatically. OpenVEX is the simplest format; CycloneDX and CSAF (Common Security Advisory Framework) carry VEX too.

An OpenVEX v0.2.0 statement has a vulnerability, one or more products, and a status: `not_affected`, `affected`, `fixed` or `under_investigation`. A `not_affected` status must carry either an impact statement or one of five justifications: `component_not_present`, `vulnerable_code_not_present`, `vulnerable_code_not_in_execute_path`, `vulnerable_code_cannot_be_controlled_by_adversary` or `inline_mitigations_already_exist`.

Generate one with `vexctl`, the OpenVEX command-line tool. The example marks a BusyBox finding as not affected; substitute your own package URL and CVE. The product is the image by digest as a package URL (the colon in the digest is encoded as `%3A`), and the subcomponent is the affected package:

```console
$ docker run --rm ghcr.io/openvex/vexctl:v0.4.4 create --author "Platform Team <platform@example.test>" --product "pkg:oci/hello@sha256%3A<digest>" --subcomponents "pkg:apk/alpine/busybox@1.36.0-r9" --vuln CVE-2022-48174 --status not_affected --justification vulnerable_code_not_in_execute_path --impact-statement "The service never invokes the busybox shell." > vex.json
```

Apply it in Trivy and show what it suppressed:

```console
$ trivy image --vex vex.json --show-suppressed registry.example.test/apps/hello@sha256:<digest>
```

Grype takes the same file with `--vex vex.json`. Attach it to the image as a signed attestation so consumers receive it with the image:

```console
$ cosign attest --key cosign.key --type openvex --predicate vex.json registry.example.test/apps/hello@sha256:<digest>
```

Vendors publish VEX for their own bases: Docker Hardened Images attach an OpenVEX attestation to every image, and Iron Bank attaches its VAT justifications. Read those before you write your own for a base-layer finding.

### Set a Patch Cadence

Triage handles the findings you have today. A patch cadence keeps new ones from piling up. Your image is a snapshot of its base, and new advisories against those base packages appear after you build. Three triggers keep it current, all running the same build, scan, sign and deploy pipeline:

- **Base change.** The digest bot opens a change when the base tag moves; review and merge.
- **Schedule.** Rebuild weekly even when nothing changed. Update reviewed base and dependency pins, then invalidate the build cache so your own `RUN` steps install current packages: for a complete Compose rebuild, run `docker compose build --pull --no-cache`. `--pull` alone checks for a newer base but reuses cached `RUN` output, and no rebuild updates a dependency whose version stays pinned.
- **CVE signal.** The nightly SBOM rescan or the registry scan flags a fixable finding in a running digest.

Write down a deadline per severity. If no other standard applies, the [Iron Bank](#iron-bank) ABC table is a reasonable starting point: remediate critical findings within 15 days and high within 35.

## Sign and Prove Provenance

Scanning tells you what is inside an image. Signing tells a verifier who approved it. A digest proves integrity: these exact bytes. A signature proves origin: a key or identity you trust approved this digest. An attestation goes further and states a specific fact about a digest, signed: "this digest has this SBOM", "this digest was built by this workflow from this commit". [The Cosign manual](/docs/cosign/) owns the commands; this section explains what to produce and check.

**in-toto attestations.** Cosign and BuildKit both produce in-toto statements: a Statement whose `subject` is the image digest and whose `predicate` carries the facts, identified by a `predicateType` URI such as `https://spdx.dev/Document` or `https://slsa.dev/provenance/v1`. Cosign signs the Statement in a DSSE (Dead Simple Signing Envelope) envelope. BuildKit's provenance and SBOM output is not signed because it was generated; add and verify the signing step your delivery policy requires.

**SLSA provenance.** SLSA (Supply-chain Levels for Software Artifacts) defines what a provenance attestation must say about a build and grades build platforms on a Build track. The current specification is SLSA v1.2:

| Level | Requirement | Protects Against |
| --- | --- | --- |
| Build L0 | None | Nothing |
| Build L1 | Provenance shows how the package was built | Mistakes; provenance is easy to forge |
| Build L2 | Signed provenance, generated by a hosted build platform | Tampering after the build |
| Build L3 | A hardened build platform | Tampering during the build |

You can meet Build L2 with tools you already have: build on hosted CI from version control, generate provenance at build time, and sign keyless with the workflow identity. BuildKit adds a minimal provenance attestation by default and a detailed one with `--provenance=mode=max`, in SLSA provenance v1 format. Aim for L3 when a customer or your threat model requires it.

**Verify before deploy.** Pin who signed, not merely that something did: the certificate identity and issuer for keyless signatures, the public key otherwise. Then check the attestation's content, because a correctly signed provenance document can still describe the wrong builder. Admission policy does this at the cluster; a CI step does it before promotion:

```console
$ cosign verify-attestation --type slsaprovenance1 --certificate-identity "https://github.com/example-org/hello/.github/workflows/release.yml@refs/heads/main" --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/apps/hello@sha256:<digest>
```

**Verify on hosts without Kubernetes.** Podman, CRI-O and Skopeo read `/etc/containers/policy.json`, where a `sigstoreSigned` requirement with a default of `reject` refuses any unsigned image at pull time. Docker Engine has no equivalent, so Docker hosts enforce in CI.

**Docker Content Trust has shut down.** Docker Content Trust was Docker's older signing system, turned on with `DOCKER_CONTENT_TRUST=1` and backed by a Notary v1 service. That service shut down on 2026-12-08, so the variable left in a CI file now breaks pulls. Remove it and verify with cosign or Notation (the Notary Project's current signing tool).

## Harden the Runtime

A clean, signed image can still run with more privilege than it needs. These controls limit what an attacker who takes over the process can do, and each maps a Docker or Podman flag to a Kubernetes field. [The Kubernetes Security manual](/docs/kubernetes_security/#security-context-fields) owns the field reference, and [the Linux Hardening manual](/docs/linux_hardening/#container-host-specifics) owns the host.

| Control | Docker or Podman | Kubernetes |
| --- | --- | --- |
| Non-root user | `--user 65532:65532` | `runAsNonRoot: true`, `runAsUser: 65532` |
| Read-only root filesystem | `--read-only` plus `--tmpfs /tmp` | `readOnlyRootFilesystem: true` plus an `emptyDir` |
| Drop capabilities | `--cap-drop ALL` | `capabilities.drop: ["ALL"]` |
| No privilege escalation | `--security-opt no-new-privileges` | `allowPrivilegeEscalation: false` |
| Default seccomp | On by default | `seccompProfile.type: RuntimeDefault` |
| User namespace | Rootless engine, or `--userns=auto` on Podman | `hostUsers: false` |
| CPU and memory limits | `--cpus`, `--memory` | `resources.limits.cpu`, `resources.limits.memory` |
| PID limit | `--pids-limit` | No Pod field: the node administrator sets kubelet `podPidsLimit` for Pods on that node |

**Rootless and user namespaces.** This control costs little: make root in the container an unprivileged user on the host. A user namespace maps container UIDs to a different range of host UIDs, which reduces the privileges a process has outside the namespace. That can prevent or limit some escapes. Podman is rootless by default and Docker has a rootless mode ([the Docker manual](/docs/docker/#rootless-mode), [the Podman manual](/docs/podman/#rootless-essentials)); a rootful Podman can still give each container its own range with `--userns=auto`. In Kubernetes, user namespaces are stable since v1.36: set `hostUsers: false`. Nodes need Linux 6.3 or later, filesystems with idmap mount support, and containerd 2.0 or later or CRI-O 1.25 or later. The service's UID 65532 then appears on the node as a high, per-pod UID:

```yaml
spec:
  hostUsers: false   # Kubernetes 1.36+, Linux 6.3+ nodes, containerd 2.0+ or CRI-O 1.25+
```

User namespaces do not remove vulnerabilities in the shared kernel or the runtime. Keep both patched, and use namespaces together with the controls below, not instead of them.

**Capabilities.** Linux splits root's power into about forty capabilities. Docker grants 14 by default, Podman 11 (it leaves out `NET_RAW`, `MKNOD` and `AUDIT_WRITE`). A web server binding port 8080 as UID 65532 needs none. Drop all, then add back by name only what the workload proves it needs, with the reason recorded. A request for `CAP_SYS_ADMIN`, which is close to full root, needs a design review before you grant it.

**Seccomp.** Seccomp filters which system calls a process may make. Docker's default profile blocks around 44 of 300 or more, at almost no cost. Set `seccompProfile.type: RuntimeDefault` explicitly, as this manual's lab does. A kubelet configured with `seccompDefault: true` also applies the runtime default to workloads without an explicit profile, but that does not populate the Pod field that the restricted Pod Security profile checks. Restricted accepts either `RuntimeDefault` or an explicit `Localhost` profile. Treat `seccomp=unconfined` like `--privileged`.

**AppArmor and SELinux.** These mandatory access control systems limit which files and resources a process can touch, even after an attacker gets past the other controls. Leave them enforcing and read denials instead of disabling them ([the Linux Hardening manual](/docs/linux_hardening/#mandatory-access-control)). The 2025 `runc` escapes bypassed both, one more reason to patch the runtime.

**Read-only root filesystem.** A service that cannot write its own filesystem cannot be modified in place. Turn it on, read the `Read-only file system` errors, and give each legitimate write path a size-bounded `tmpfs` (an in-memory filesystem) or `emptyDir` (a scratch volume that lives as long as the pod).

**no-new-privileges.** This kernel flag stops any child process gaining privileges its parent lacks, so setuid binaries left in a base image cannot raise privileges.

**Resource limits.** A memory limit turns a leak into one container's restart instead of a host out-of-memory event; a PID limit stops a process that creates processes without end (a fork bomb) from exhausting the host.

**Secrets at runtime.** Environment variables leak through `docker inspect`, `/proc/<pid>/environ` and crash dumps. Mount secrets as files readable only by the service user ([the Secrets manual](/docs/secrets/)).

**The engine socket.** A container holding `/var/run/docker.sock` can start a privileged container with the host root mounted, which is root on the host, and a `:ro` mount does not help because it restricts the socket file, not the API. Build without a daemon (for example with Buildah or rootless BuildKit) or on a dedicated BuildKit builder instead of mounting the host engine into CI jobs, and never expose the Docker API on TCP without mutual TLS.

### The Hardening Checklist

Apply this to every service before it ships:

| Control | Covered In |
| --- | --- |
| Hardened base, pinned by digest, bot opens bumps | [Choose a Hardened Base Image](#choose-a-hardened-base-image), [Build on a Hardened Base](#build-on-a-hardened-base) |
| Multi-stage build; no compiler, shell or package manager at runtime | [Build on a Hardened Base](#build-on-a-hardened-base) |
| Numeric non-root `USER`; `runAsNonRoot: true` | This section |
| All capabilities dropped; any add-back named and justified | This section |
| Default seccomp everywhere; `unconfined` nowhere | This section |
| SELinux or AppArmor enforcing | [Linux Hardening](/docs/linux_hardening/) |
| Read-only root filesystem; writable paths are sized tmpfs or volumes | This section |
| `no-new-privileges` or `allowPrivilegeEscalation: false` | This section |
| Memory and PID limits on every container | This section |
| Secrets mounted as files, never in env vars or layers | This section, [Secrets](/docs/secrets/) |
| No engine socket in any container; no unauthenticated TCP API | This section |
| SBOM attested; scanned in CI, in the registry and while running | [SBOMs](#sboms-know-what-is-inside), [Scan and Triage Findings](#scan-and-triage-findings) |
| Signed; provenance attested; verified at admission | [Sign and Prove Provenance](#sign-and-prove-provenance), [Enforce at Admission](#enforce-at-admission) |
| Runtime (`runc` or `crun`) and kernel patched on a cadence | [The Threat Model](#the-threat-model) |

## Enforce at Admission

Signing protects nothing if the cluster runs unsigned images anyway. Admission control is where verification becomes policy: the API server asks a webhook (an HTTP service the API server calls) to approve each pod before it is stored. Pod Security Admission, built into Kubernetes, enforces the runtime settings through the `restricted` profile ([the Kubernetes Security manual](/docs/kubernetes_security/#pod-security-standards-and-admission)); an image policy checks where images come from and who signed them. The deploy section used Kyverno; pick one tool for image verification:

| Tool | How It Verifies | Where It Is Covered |
| --- | --- | --- |
| Kyverno `ImageValidatingPolicy` | CEL (Common Expression Language) policy with cosign key, keyless or certificate attestors; reads cosign v3 bundles | [Kyverno](/docs/kyverno/#verify-images) |
| Sigstore policy-controller | `ClusterImagePolicy` per image glob; namespaces opt in, and unmatched images are rejected by default | [Cosign](/docs/cosign/#deploy-policy-controller) |
| OPA Gatekeeper | Constraints for registry allowlists; signature checks need an external data provider | [OPA](/docs/opa/) |

Whichever you choose, enforce on digests (let the policy rewrite tags to digests), cover init and ephemeral containers including the `pods/ephemeralcontainers` subresource, and roll out in `Audit` or `warn` mode before `Deny`. Decide the failure mode on purpose: `failurePolicy: Fail` blocks every matching pod when the webhook or registry is unreachable, so run the admission controller with replicas and scope policies to the namespaces that need them.

## Run Disconnected

Many regulated sites and remote edge sites have no route to the internet, and everything above assumes registries, scanner databases and trust roots you can reach. In an air gap (a network with no connection to the internet), you carry each of them across on media and keep each current on a schedule.

**Mirror hardened images with their evidence.** Copy by digest with every signature, SBOM and attestation: `skopeo copy --all` or `crane copy` (both copy images between registries) for a multi-architecture index, `cosign save` and `cosign load` for an image with its signatures as a directory ([the Cosign manual](/docs/cosign/#carry-the-trust-root-and-the-images-across)). Verify before the media leaves and after it lands. Mirror Iron Bank with a robot account, because personal CLI secrets are revoked periodically.

**Run a registry on the far side.** [Harbor](/docs/harbor/#replication-and-proxy-cache) replicates or caches, scans with Trivy, and can refuse unsigned artifacts. [Zarf](/docs/zarf/) packages images, charts and their SBOMs into one archive and pushes them into the far-side registry.

**Keep scanner databases current offline.** A scanner with a stale database can report no findings for an image that has them. Trivy reads its databases from OCI artifacts you mirror and point at with `--db-repository` ([the Trivy manual](/docs/trivy/#mirror-the-databases-into-an-airgap)). For Grype, show the newest database archive on the connected side:

```console
$ grype db list
```

The output includes a `DB URL` line, the archive to download, and a `Checksum` line in the form `sha256:<hash>`. Download the archive:

```console
$ curl -fLo vulnerability-db_<version>.tar.zst '<db-url>'
```

Print the file's SHA-256 hash and compare it with the `Checksum` value before the media leaves:

```console
$ sha256sum vulnerability-db_<version>.tar.zst
```

Import the carried archive on the far side:

```console
$ grype db import vulnerability-db_<version>.tar.zst
```

Stop Grype from trying to download updates:

```console
$ export GRYPE_DB_AUTO_UPDATE=false
```

Grype refuses a database built more than 120 hours (five days) ago by default (`GRYPE_DB_MAX_ALLOWED_BUILT_AGE`). Carry a new database across at least every five days instead of switching the check off; if a site truly cannot meet it, raise the limit and record the accepted risk.

**Carry the trust material, and deploy only by digest.** A key-signed image needs only the public key on the far side; keyless verification needs a fresh Sigstore `trusted_root.json` (the file of certificates and log keys that keyless verification checks against) with each transfer, which is why strict air gaps usually sign with keys. Deploy by digest only and keep admission default-deny, so an unsigned image that crossed on the same media cannot run.

## FIPS Images

FIPS 140 is the US federal standard for cryptographic modules, and it matters wherever a contract or authorization requires validated cryptography, which is most US federal and DoD work. Validation comes from the CMVP (Cryptographic Module Validation Program, run by NIST and the Canadian Centre for Cyber Security). Check the exact module, its validation status, approved mode and operating conditions against your system's requirements, and distinguish Active, Historical and Revoked status; [the Compliance manual](/docs/compliance/#fips-140-validated-cryptography) owns the standard and the evidence. A container shares the host kernel, so FIPS has two halves, the host and the libraries inside the image, and the image sources differ:

| Source | FIPS Offering |
| --- | --- |
| Red Hat UBI | Uses RHEL's validated modules; a UBI container enters FIPS mode when the RHEL host runs in FIPS mode |
| Iron Bank | Lists UBI, Debian, Ubuntu, Alpine and SUSE bases as FIPS friendly |
| Chainguard | A separate FIPS catalog, Enterprise plan only |
| Docker Hardened Images | FIPS variants in the Select and Enterprise tiers |
| Distroless, public Chainguard, DHI Community | No FIPS images |

A static Go binary never calls the image's OpenSSL; it carries its own cryptography. Build it against Go's FIPS 140 module with `GOFIPS140` and record the build's module selection with `go version -m`, as the Compliance manual shows. Build metadata alone does not prove that the deployed service uses approved cryptography, so also verify the running process's FIPS mode, module version and operating conditions. A FIPS base image does not change a static Go binary's cryptography. Run FIPS images only where the requirement exists: they restrict algorithms, and a handshake that worked in testing can fail when a peer offers only non-approved ciphers.

## Choosing a Base Image

This table brings the earlier sections together. Find the row that matches your situation, checking workload first, then ecosystem, then compliance obligations:

| Situation | Choose | Why |
| --- | --- | --- |
| Static binary (Go with `CGO_ENABLED=0`, Rust with musl) | Distroless `static-debian13:nonroot`, Chainguard `static`, or `scratch` | Almost nothing to scan; free; pin by digest |
| Dynamic service, no compliance program | Distroless `base` or a language image, DHI Community, or public Chainguard | Free, minimal, signed; DHI keeps version tags |
| You need version tags and a patch SLA | DHI Select or Enterprise, or a Chainguard plan | Vendor fixes critical CVEs within a stated window |
| DoD program or a platform that expects Registry1 | Iron Bank | Accreditation evidence, VAT justifications and ABC status come with the image |
| Red Hat hosts, OpenShift, or a support contract | UBI (`ubi-micro` or `ubi-minimal`) | Supported on RHEL and OpenShift; FIPS through the host |
| Validated cryptography is required | UBI, Iron Bank FIPS-friendly bases, Chainguard FIPS or DHI FIPS | Match the module to your CMVP evidence |
| Disconnected site | Any of the above, mirrored by digest with signatures and SBOMs | Choose the source whose evidence your reviewer accepts |

## Failure Modes and Fixes

### Exec Fails Because the Image Has No Shell

Symptom: `kubectl exec` or `docker exec` fails with `exec: "sh": executable file not found in $PATH`. This is the image working as designed: distroless and similar runtime images ship no shell. Attach an ephemeral debug container that shares the target's process namespace instead. The debug image brings the shell and tools, and `--target` lets it see the service's processes:

```console
$ kubectl -n hello debug <pod> --image=registry.example.test/apps/debug@sha256:<digest> --target=hello --profile=restricted -- sh
```

If admission denies the debug container, the policy is working as intended. Publish the debug image under the approved `apps/` prefix and sign its digest with the release key. If you deliberately use another prefix, extend both the allowlist and the signature policy first. For local work, build against distroless `debug-nonroot`, which adds a BusyBox shell, and never ship it.

### Scanner Reports Hundreds of CVEs in a Base Image

Symptom: a first scan of an existing image lists hundreds of findings, mostly `deb` or `rpm` packages you have never heard of. Likely causes, in order: a full OS base (Debian, Ubuntu, a full UBI), a build toolchain left in the runtime stage, or an old base digest. Count findings by package type to see where they come from. A large `debian` or `redhat` count points at the base; a large `gobinary`, `node-pkg` or `python-pkg` count points at your dependencies:

```console
$ trivy image --format json registry.example.test/apps/hello@sha256:<digest> | jq -r '.Results[] | "\(.Type) \(.Vulnerabilities | length)"'
```

Move to a multi-stage build on a minimal base, rebuild on the current base digest, and gate on fixable high and critical findings; justify the rest with an expiry or a VEX statement.

### Pod Fails With Read-Only Filesystem Errors

Symptom: the container crashes or logs `Read-only file system` (`EROFS`) after you set `readOnlyRootFilesystem: true`. The application writes to a path inside the image, usually `/tmp`, a cache or a PID file. Find the path in the logs:

```console
$ kubectl -n hello logs <pod> --previous
```

Mount a size-bounded `emptyDir` at exactly that path, and leave the rest of the filesystem read-only:

```yaml
      containers:
        - name: hello
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir:
            sizeLimit: 64Mi
```

An `emptyDir` survives a container restart within the same pod, but its contents are deleted when the pod is removed or replaced. Data that must survive that needs persistent storage, usually a PersistentVolume.

### Pod Is Denied: "Images Must Be Signed"

Symptom: admission denies the pod with `Images must be signed with the release key.` and `no signatures found`. Likely causes, in order: the image was signed by tag and then rebuilt, so the deployed digest carries no signature; the image was copied without its signatures; the policy holds a different public key; or the admission controller cannot reach the registry or does not trust its certificate. Check the signature from your workstation against the exact digest in the pod spec:

```console
$ cosign verify --key cosign.pub --insecure-ignore-tlog registry.example.test/apps/hello@sha256:<digest>
```

Then read the admission controller's log, which names the registry call that failed:

```console
$ kubectl -n kyverno logs deployment/kyverno-admission-controller --tail=100
```

Sign the deployed digest, recopy with signatures, fix the key in the policy, or give Kyverno the registry's CA certificate.

### Cosign Verify Fails With "Not Enough Verified Log Entries"

Symptom: `cosign verify --key cosign.pub` fails with `failed to verify log inclusion: not enough verified log entries from transparency log: 0 < 1`. The image was signed without the transparency log (a no-services signing configuration, or Iron Bank's private signing), and cosign v3 requires a log entry by default. Add `--insecure-ignore-tlog` for signatures you deliberately signed without a log, and set `ctlog.insecureIgnoreTlog: true` in the matching admission policy. If you expected the signature to be logged, the signing step did not upload it; fix the signing configuration instead.

### Pull From Registry1 Returns Unauthorized

Symptom: `docker pull registry1.dso.mil/ironbank/...` fails with `unauthorized`. Registry1 allows no anonymous pulls. Sign in to the Registry1 web interface with your Platform One account, copy the CLI secret from your user profile, and log in with your Registry1 username and that secret:

```console
$ docker login registry1.dso.mil -u <username>
```

If a secret that worked before now fails, it was revoked or rotated; copy a fresh one, and use a robot account for mirrors and CI.

### A Chainguard Version Tag Does Not Pull

Symptom: `cgr.dev/chainguard/go:1.25` fails with `MANIFEST_UNKNOWN` or `401`, while `cgr.dev/chainguard/go:latest` works. The free public catalog serves only `latest` and `latest-dev`. Pin `latest` by digest and let a bot move it, or put the image on a Chainguard plan that includes its versions.

### Grype Fails in an Air Gap

Symptom: an offline Grype scan fails before it reports any findings. Likely causes, in order: the imported database was built more than five days ago, Grype is trying to download an update it cannot reach, or no database was ever imported on this host. Show the installed database and its build time:

```console
$ grype db status
```

If the build time is older than five days, carry and import a fresh archive. If Grype is trying to download, set `GRYPE_DB_AUTO_UPDATE=false`. If no database is present, import one. [Run Disconnected](#run-disconnected) shows each step.

### A VEX Statement Does Not Suppress the Finding

Symptom: Trivy or Grype still reports a CVE your VEX document marks `not_affected`. Likely causes, in order: the product identifier does not match the scanned image, the subcomponent package URL does not match the reported package, or the vulnerability ID differs (a GHSA alias instead of the CVE). For a container image the product is matched by the image's registry digest, so a scan of a `docker save` tarball, which carries no registry digest, never matches. Scan the image from the registry by digest, and compare the package URL in the scanner's JSON with your statement:

```console
$ trivy image --format json registry.example.test/apps/hello@sha256:<digest> | jq -r '.Results[].Vulnerabilities[]? | "\(.VulnerabilityID) \(.PkgIdentifier.PURL)"'
```

### Container Will Not Start: Image Has a Non-Numeric User

Symptom: the pod shows `CreateContainerConfigError`, and its events say `container has runAsNonRoot and image has non-numeric user (nonroot), cannot verify user is non-root`. The Dockerfile sets `USER nonroot` (a name), and the kubelet cannot map a name to a UID, so it refuses to start the container. A similar message, `image will run as root`, means the image sets no `USER` at all. Read the exact message in the pod's events:

```console
$ kubectl -n hello describe pod <pod>
```

Print the user the image declares (the image must be present locally, so pull it first):

```console
$ docker image inspect --format '{{.Config.User}}' registry.example.test/apps/hello@sha256:<digest>
```

Set a numeric user in the Dockerfile (`USER 65532:65532`) and rebuild, or set `runAsUser: 65532` in the pod's `securityContext` as `hello.yaml` does. [The Kubernetes Security manual](/docs/kubernetes_security/#container-will-not-start-because-the-image-runs-as-root) covers the root case in more detail.

### Pod Is Rejected by Pod Security

Symptom: `violates PodSecurity "restricted:latest"`, listing fields such as `runAsNonRoot != true`. Add the listed fields as the deploy manifest does, and set a numeric `USER` in the Dockerfile; [the Kubernetes Security manual](/docs/kubernetes_security/#pod-rejected-by-pod-security) covers the full list.

## Quick Reference

These are the commands the body uses, grouped by task. Replace `<image@digest>` with the image reference by digest.

| Command | Purpose |
| --- | --- |
| `docker compose config --quiet` | Validate the Compose file |
| `docker compose build && docker compose up -d` | Build and start the hardened service |
| `docker save -o out/hello.tar hello:1.0.0` | Save the image for socket-free scanning |
| `docker compose run --rm sbom` | SPDX and CycloneDX SBOMs with Syft |
| `docker compose run --rm scan` | Trivy gate on fixable high and critical |
| `docker compose run --rm rescan` | Grype rescan from the SBOM |
| `docker image inspect <ref> --format '{{index .RepoDigests 0}}'` | Image reference by digest after a push |
| `cosign sign --key cosign.key <image@digest>` | Sign by digest (add `--signing-config no-services.json` to sign without a log) |
| `cosign attest --key cosign.key --type spdxjson --predicate <sbom> <image@digest>` | Attach a signed SBOM |
| `cosign verify --key cosign.pub <image@digest>` | Verify a signature (add `--insecure-ignore-tlog` if unlogged) |
| `cosign tree <image@digest>` | List signatures, SBOMs and attestations |
| `cosign verify-attestation --type slsaprovenance1 --certificate-identity <id> --certificate-oidc-issuer <issuer> <image@digest>` | Check build provenance before promotion |
| `trivy image --vex vex.json --show-suppressed <image@digest>` | Apply a VEX document |
| `grype db list` / `grype db import <archive>` | Carry Grype's database into an air gap |
| `grype db status` | Show the installed Grype database and its build time |
| `kubectl apply -f admission.yaml` | Install the registry and signature policies |
| `kubectl -n hello rollout status deployment/hello` | Wait for the hardened deployment |
| `kubectl -n hello debug <pod> --image=<debug-image> --target=hello --profile=restricted -- sh` | Debug a container that has no shell |
| `docker image inspect --format '{{.Config.User}}' <image@digest>` | Show the user an image runs as |

| Base Image Source | Pull Reference Pattern | Verify With |
| --- | --- | --- |
| Iron Bank | `registry1.dso.mil/ironbank/<path>:<version>` | `cosign verify --key ironbank-signing-pubkey.pem --insecure-ignore-tlog=true` |
| Chainguard public | `cgr.dev/chainguard/<name>:latest` | Keyless, `chainguard-images/images` release workflow identity |
| Docker Hardened Images | `dhi.io/<name>:<version>` after `docker login dhi.io` | `docker scout attest list` |
| Distroless | `gcr.io/distroless/<name>-debian13:nonroot` | Keyless, `keyless@distroless.iam.gserviceaccount.com` |
| Red Hat UBI | `registry.access.redhat.com/ubi10/ubi-micro:<version>` | Red Hat's published signatures |

The hardened Kubernetes fields are in the table at the top of [Harden the Runtime](#harden-the-runtime).

## Sources

- [Iron Bank documentation](https://docs-ironbank.dso.mil/) and its [source on Repo1](https://repo1.dso.mil/ironbank-tools/documentation/ironbank-docs): cost, accounts, pulls, robot accounts, ABC timelines, cadence, base images and signing key rotation.
- [Chainguard container categories](https://www.chainguard.dev/docs/chainguard/containers/concepts/container-categories): free images limited to `latest` and `latest-dev` without authentication.
- [Chainguard plans](https://www.chainguard.dev/docs/get-started/self-serve/plans) and [pricing](https://www.chainguard.dev/pricing): plan terms, limits and FIPS availability.
- [Chainguard static image tzdata change](https://support.chainguard.dev/hc/en-us/articles/56684076051099--ACTION-REQUIRED-Chainguard-static-Image-tzdata-Moves-to-tzdata-Tags-on-December-7-2026): the 2026-12-07 change to the default `static` tags.
- [Wolfi package repository](https://github.com/wolfi-dev/os): Wolfi build recipes and license.
- [Docker Hardened Images documentation](https://docs.docker.com/dhi/) and [subscription comparison](https://www.docker.com/products/hardened-images/): tiers, licensing, `dhi.io` access, FIPS, SLA and lifecycle support.
- [Distroless README](https://github.com/GoogleContainerTools/distroless): Debian 13 image set, supported tags, debug images and the keyless verification identity.
- [Red Hat UBI FAQ](https://developers.redhat.com/articles/ubi-faq): UBI EULA, redistribution, subscription and support terms, and variants.
- [RHEL 9: Enabling FIPS mode in a container](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/security_hardening/switching-rhel-to-fips-mode_security-hardening): container FIPS mode depends on the host.
- [Syft](https://github.com/anchore/syft) and [Grype](https://github.com/anchore/grype): SBOM formats, scan flags and database commands.
- [Grype CLI reference](https://oss.anchore.com/docs/reference/grype/cli/): `grype db list`, `grype db import` with checksum verification, and `grype db status`.
- [Trivy documentation](https://trivy.dev/docs/latest/): image scanning, VEX and offline databases.
- [cosign documentation](https://docs.sigstore.dev/) and [releases](https://github.com/sigstore/cosign/releases): signing, attestations, signing configurations and verification.
- [Kyverno ImageValidatingPolicy](https://kyverno.io/docs/policy-types/image-validating-policy/) and [the Kyverno chart](https://artifacthub.io/packages/helm/kyverno/kyverno): attestor fields and chart 3.10.0.
- [OpenVEX specification](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md) and [vexctl](https://github.com/openvex/vexctl): statuses, justifications and document generation.
- [SLSA v1.2 Build track](https://slsa.dev/spec/v1.2/build-track-basics): Build levels L0 to L3.
- [in-toto attestation framework](https://github.com/in-toto/attestation): Statement, subject and predicate structure.
- [BuildKit SLSA provenance](https://github.com/moby/buildkit/blob/master/docs/attestations/slsa-provenance.md) and [build reproducibility](https://github.com/moby/buildkit/blob/master/docs/build-repro.md): provenance v1, `SOURCE_DATE_EPOCH` and `rewrite-timestamp`.
- [Docker build attestations](https://docs.docker.com/build/metadata/attestations/): `--sbom`, `--provenance` and driver requirements.
- [Docker Content Trust retirement and migration](https://www.docker.com/blog/docker-content-trust-retirement-and-migration-guidance/): the 2026-12-08 shutdown.
- [Kubernetes user namespaces](https://kubernetes.io/docs/concepts/workloads/pods/user-namespaces/): `hostUsers: false`, stable since v1.36, and its node requirements.
- [Docker seccomp profile](https://docs.docker.com/engine/security/seccomp/): the default profile's blocked system calls.
- [containers-policy.json(5)](https://github.com/containers/image/blob/main/docs/containers-policy.json.5.md): `sigstoreSigned` pull-time policy for Podman, CRI-O and Skopeo.
- [runc container breakout advisories, November 2025](https://www.cncf.io/blog/2025/11/28/runc-container-breakout-vulnerabilities-a-technical-overview/): CVE-2025-31133, CVE-2025-52565 and CVE-2025-52881 and fixed versions.
