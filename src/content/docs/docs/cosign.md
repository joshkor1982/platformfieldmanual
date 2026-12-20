---
title: "Cosign and Sigstore Field Manual"
description: "Sign container images, attestations and files with a key or a CI identity, verify them anywhere, and enforce signatures at cluster admission."
sidebar:
  label: "Cosign"
  order: 65
---

Download the [Cosign PDF](/field-manuals/cosign.pdf) for offline use, the [EPUB](/field-manuals/epub/cosign.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cosign-and-sigstore-field-manual).

## About This Manual

This manual covers cosign, the Sigstore command-line tool, for signing container images, attestations and files, and for verifying them on a laptop, in a pipeline and at cluster admission. It also covers signing without the public Sigstore services, for private and disconnected networks. It assumes you know registries and image digests (see the [Docker Field Manual](/docs/docker/)) and can read an X.509 certificate (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)). Admission policy gets one section here; the [Kyverno Field Manual](/docs/kyverno/) owns it in depth. Storing and rotating the signing key itself belongs to the [Secrets Management Field Manual](/docs/secrets/). To sign your first image, read [Purpose and Scope](#purpose-and-scope), then [Sign With a Key Pair](#sign-with-a-key-pair) or [Sign in CI](#sign-in-ci). To run the whole keyless flow by hand, from an empty folder to a verified identity, work through [Lab: Keyless Sign and Verify in CI](#lab-keyless-sign-and-verify-in-ci). If a verification fails now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against **cosign v3.1.6**, released 2026-11-25, a security release that fixes four verification advisories; run at least this version. The project also supports the last v2 release, **v2.6.6** (2026-12-03). Commands and flags were checked against the generated CLI reference at the v3.1.6 tag and the Sigstore documentation on 2026-12-12. Policy-controller, the cluster-side piece this manual deploys, was checked against its chart, version 0.10.8 (app version 0.13.1), on the same date. The `$` is the shell prompt; do not type it.

## Purpose and Scope

Cosign signs software artifacts and checks those signatures. After a build you sign the image *digest* (the `sha256:...` hash that names one exact image manifest). Before a deploy, a cluster, a pipeline or a person verifies the signature. Verification rejects an image whose digest or signature does not satisfy the trust policy you configured, so an image swapped in the registry or rebuilt by an identity the policy does not accept does not run. A compromised identity that the policy still accepts can create a valid signature, so protect signing access and watch for unauthorized use.

Cosign is the client for Sigstore, an open source project that runs signing infrastructure as a free public service. Four pieces of Sigstore appear throughout this manual:

- **Fulcio** is a certificate authority. It issues a certificate, valid for 10 minutes, that binds a signing key to an identity you prove with an OpenID Connect (OIDC) login. OIDC is the standard login protocol that lets a provider, such as GitHub, GitLab or Google, issue a signed token that says who you are. The identity can be a CI workflow or an email account.
- **Rekor** is a transparency log: an append-only public record of signatures. A log entry proves a signature existed at a given time.
- **TUF** (The Update Framework) distributes the *trust root*, the keys and certificates of Fulcio, Rekor and the timestamp authority (a service that signs a proof of the current time), so a verifier knows what to trust.
- **A bundle** is one JSON document that carries a signature together with everything needed to verify it: the certificate or key hint, the log proof and any timestamp.

You can sign in two ways. With a **key pair** you hold a private key and give verifiers the public key. It works fully offline, and you must protect the private key yourself. With **keyless** signing, cosign creates a temporary key, Fulcio certifies it for your identity, and verifiers check the identity instead of a key.

For example, a release workflow in GitHub Actions builds `app@sha256:...` and signs it keylessly. The certificate names the workflow file and the branch it ran on. The cluster admits the image only when the signature names that workflow, and nobody stores a private key anywhere. The figure shows each call in that path.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cosign-light.svg" alt="Keyless signing and verification in five lanes: the CI provider, the CI job, the registry, the cluster and Sigstore. In the CI job, cosign sign makes a temporary key pair. 1: it gets an OIDC token from the CI provider. 2: it sends the token and public key to Fulcio, which returns a 10-minute certificate. 3: it records the signature and certificate in the Rekor transparency log. 4: it pushes a bundle, attached to the image digest, to the registry, and discards the private key. In the cluster, a verifier such as policy-controller pulls the bundle from the registry and checks it against the trust root it gets from the Sigstore TUF repository and against the identity it expects. The bundle carries the proofs, so verification needs no call to Fulcio or Rekor." width="760" height="566" loading="lazy" />
  <img class="fig-d" src="/diagrams/cosign-dark.svg" alt="" aria-hidden="true" width="760" height="566" loading="lazy" />
  <figcaption>Every red arrow starts at cosign sign: it fetches a token, gets a short-lived certificate, logs the signature and pushes the bundle next to the image. The verifier talks only to the registry and the TUF repository, because the bundle already carries the certificate and the log proof.</figcaption>
</figure>

Cosign v3 changed defaults that v2 users rely on. It writes the bundle format, attaches signatures to images as OCI 1.1 *referrers*, and fetches service URLs and the trust root from the public TUF repository. OCI (Open Container Initiative) publishes the image and registry specifications; a referrer is a manifest that points at an image and that the registry can list for that image. The v2 flags that expressed those choices are deprecated: they still work in every v3.x release, and the project plans to remove them in v4. This manual shows the v3 form and names the v2 form where you meet it in older scripts and pipelines.

## Install Cosign

Cosign is a single static binary. Install it from a package manager, a release download or the GitHub Action in CI, and pin the version in anything that runs unattended.

Install with Homebrew on macOS or Linux:

```console
$ brew install cosign
```

Download the Linux amd64 release binary (other platforms follow the same name pattern):

```console
$ curl -O -L "https://github.com/sigstore/cosign/releases/download/v3.1.6/cosign-linux-amd64"
```

Install the downloaded binary:

```console
$ sudo install -m 0755 cosign-linux-amd64 /usr/local/bin/cosign
```

Install from source instead. The module path carries the major version, and v3.1.6 needs Go 1.27 or newer:

```console
$ go install github.com/sigstore/cosign/v3/cmd/cosign@v3.1.6
```

Pull the release container image, which the project signs with cosign itself:

```console
$ docker pull ghcr.io/sigstore/cosign/cosign:v3.1.6
```

Confirm the version you installed. The output ends with a block of build details, and the `GitVersion:` line names the release, for example `v3.1.6`:

```console
$ cosign version
```

Print the environment variables cosign reads, with descriptions:

```console
$ cosign env
```

Pull the current Sigstore trust root into the local TUF cache at `$HOME/.sigstore/root/`. Cosign does this when it needs to, but running it once first separates network problems from verification problems:

```console
$ cosign initialize
```

## Signature Binding and Storage Location

With cosign installed, look at what it produces before you sign anything. Cosign v3.1.6 normally signs an in-toto statement (a small JSON document that names the artifact it describes) whose subject identifies the image digest, and stores it in a Sigstore bundle. The legacy *simple signing* payload instead names the digest in `critical.image.docker-manifest-digest`, with the type `cosign container image signature` and any annotations you added. Both bind one manifest digest, not a tag. If you sign a tag, you sign whatever the tag pointed at when you ran the command. If someone later moves the tag, the signature is still valid, but it no longer describes the image the tag serves.

Cosign stores the signature in the same registry and repository as the image, as its own OCI manifest. How it is attached depends on the version that signed it:

| Format | Where It Is |
| --- | --- |
| Legacy tag (v2 default) | A manifest tagged `sha256-<digest>.sig`, where `<digest>` is the image digest hex. The signature, certificate and chain are stored as layer annotations. Attestations use the same scheme with `.att`. |
| Sigstore bundle (v3 default) | A referrer manifest with `artifactType` `application/vnd.dev.sigstore.bundle.v0.3+json` whose `subject` is the image digest. Discovered through the OCI 1.1 referrers API, with the tag fallback the OCI specification defines for registries that lack it. |

Cosign v3 reads both formats and detects which one it is looking at, so verification works no matter which release signed. Writing is different: v3 writes bundles unless you pass the deprecated `--new-bundle-format=false`, and v2.6 writes legacy tags unless you pass `--new-bundle-format=true`. Older verifiers, including some admission controllers, read only the legacy tag; [Enforce Signatures in the Cluster](#enforce-signatures-in-the-cluster) covers that.

### Find the Digest and See What Is Attached

Always sign and verify a digest, not a tag. `crane` is a small registry client from the go-containerregistry project that cosign is built on; install it the same way as cosign. Resolve a tag to the digest you are about to sign:

```console
$ crane digest registry.example.test/app:1.4.0
```

List every signature, attestation and SBOM attached to an image, in either format:

```console
$ cosign tree registry.example.test/app@sha256:<digest>
```

Download the raw signature objects for inspection with other tools (`cosign download attestation` does the same for attestations):

```console
$ cosign download signature registry.example.test/app@sha256:<digest>
```

Store signatures in a different repository than the image, for registries where you cannot write beside the image:

```console
$ export COSIGN_REPOSITORY=registry.example.test/signatures/app
```

List attached artifacts through the legacy tag path when a registry's referrers API returns errors or incomplete lists. The other value is `oci-1-1`, and `cosign sign` accepts the same flag; `cosign verify` does not:

```console
$ cosign tree --registry-referrers-mode legacy registry.example.test/app@sha256:<digest>
```

Convert legacy `.att` attestations on an image into bundles attached as referrers, so v3-only verifiers find them (added in v3.1.4):

```console
$ cosign bundle create-from-container --key cosign.pub registry.example.test/app@sha256:<digest>
```

### Remove Signatures From an Image

`cosign clean` removes what is attached to an image. You need it rarely: to clear test signatures, or to remove an attestation that was attached in error.

:::caution
`cosign clean` deletes signatures, attestations and SBOMs from the registry. Verification of that image fails everywhere as soon as it runs, and the only way back is to sign again.
:::

Remove every attached artifact from an image, without the confirmation prompt:

```console
$ cosign clean --type all --force registry.example.test/app@sha256:<digest>
```

Remove only the signatures and leave attestations in place (`--type` also accepts `attestation` and `referrer`):

```console
$ cosign clean --type signature registry.example.test/app@sha256:<digest>
```

## Sign With a Key Pair

Key-pair signing is the model with the fewest moving parts: a private key you keep and a public key you give to verifiers. It needs no identity provider and works fully offline, but you carry every cost of protecting and rotating the key. Cosign generates ECDSA P-256 keys (an elliptic curve signature algorithm that is widely supported), encrypts the private key with a passphrase, and writes PEM files (Base64 text between `BEGIN` and `END` lines). The private key starts with the line `-----BEGIN ENCRYPTED SIGSTORE PRIVATE KEY-----`.

Signing pushes a new object into the image's repository, so the account that signs needs push access to that repository. Cosign uses the registry credentials that `docker login` stores. If Docker is not installed, log in with cosign itself. The command reads the password from standard input, so pipe it in from your secret store:

```console
$ cosign login registry.example.test -u <username> --password-stdin
```

Generate `cosign.key` and `cosign.pub` in the current directory. Cosign prompts you for a passphrase:

```console
$ cosign generate-key-pair
```

Generate the pair under a different name, producing `release.key` and `release.pub`:

```console
$ cosign generate-key-pair --output-key-prefix release
```

Supply the passphrase from the environment in CI instead of the prompt:

```console
$ export COSIGN_PASSWORD="<passphrase>"
```

Sign an image by digest:

```console
$ cosign sign --key cosign.key registry.example.test/app@sha256:<digest>
```

Sign a multi-arch image and each platform image it indexes, so that a client pulling one platform still finds a signature:

```console
$ cosign sign --key cosign.key --recursive registry.example.test/app@sha256:<digest>
```

Add signed annotations (key and value pairs inside the signed payload) that a verifier can later require:

```console
$ cosign sign --key cosign.key -a build=release -a team=platform registry.example.test/app@sha256:<digest>
```

Verify with the public key. Exit code 0 means at least one valid signature matched:

```console
$ cosign verify --key cosign.pub registry.example.test/app@sha256:<digest>
```

On success cosign prints the checks it performed to standard error, then the signed payloads as JSON on standard output.

Require the annotations to be present and equal, in addition to the signature:

```console
$ cosign verify --key cosign.pub -a build=release registry.example.test/app@sha256:<digest>
```

Recover the public key from a private key when `cosign.pub` is lost:

```console
$ cosign public-key --key cosign.key
```

Import an existing PEM-encoded RSA or EC private key, writing `import-cosign.key` and `import-cosign.pub`:

```console
$ cosign import-key-pair --key openssl.key
```

:::note
Cosign uploads key-based signatures to the Rekor transparency log by default, the same as keyless ones. The log entry lets a verifier prove the signature existed at a point in time without trusting your clock. [Sign Without a Transparency Log](#sign-without-a-transparency-log) covers the alternative.
:::

### Private Key Storage Options

A key file on a build agent is the weakest option, because anyone who can read the agent's disk can sign. Cosign accepts a key reference URI anywhere it accepts a path, so the private key can live in a key management service (KMS) that signs on request and never exports the key. The same URI works for `generate-key-pair --kms`, `sign --key`, `verify --key` and `public-key --key`. Running Vault or OpenBao, including the transit engine that backs `hashivault://`, is covered in the [Secrets Management Field Manual](/docs/secrets/).

| Store | Key Reference |
| --- | --- |
| AWS KMS | `awskms://[ENDPOINT]/[ID/ALIAS/ARN]` |
| Google Cloud KMS | `gcpkms://projects/<project>/locations/<location>/keyRings/<ring>/cryptoKeys/<key>/versions/<version>` |
| Azure Key Vault | `azurekms://[VAULT_NAME][VAULT_URI]/[KEY]` |
| HashiCorp Vault transit | `hashivault://<key>` |
| OpenBao transit | `openbao://<key>` |
| Kubernetes Secret | `k8s://<namespace>/<secret>` |
| Environment variable | `env://<VAR>` |
| Hardware token (PIV smart card or security key) | `--sk` with `--slot signature` |

Create a key inside AWS KMS and print the public half (the private key never leaves the service):

```console
$ cosign generate-key-pair --kms awskms:///alias/cosign-release
```

Sign with the KMS key. The build agent needs permission to sign with that key, and nothing more:

```console
$ cosign sign --key awskms:///alias/cosign-release registry.example.test/app@sha256:<digest>
```

Export the public key once, so verifiers do not need cloud credentials:

```console
$ cosign public-key --key awskms:///alias/cosign-release > cosign.pub
```

Create a key pair as a Kubernetes Secret in the current kubectl context, with `cosign.key`, `cosign.pub` and `cosign.password` as its data keys:

```console
$ cosign generate-key-pair k8s://signing/release-key
```

Sign from a pod or a runner that holds a kubeconfig for that cluster:

```console
$ cosign sign --key k8s://signing/release-key registry.example.test/app@sha256:<digest>
```

Verify against the public key stored in the same Secret:

```console
$ cosign verify --key k8s://signing/release-key registry.example.test/app@sha256:<digest>
```

## Sign Keylessly With the Public Sigstore Instance

Keyless signing replaces the private key you keep with an identity you prove. Cosign generates a temporary key pair and obtains an OIDC token for you: a browser login, or the *ambient* token that a CI runner already has for its job. It sends the token and public key to Fulcio. Fulcio checks the token and issues a 10-minute certificate that binds the identity to the public key. Cosign signs, records the signature and certificate in Rekor, and discards the private key. No long-lived key exists for an attacker to steal.

The public instance runs these services. Cosign learns them from the signing configuration in the TUF trust root, so you never type them:

| Service | URL |
| --- | --- |
| Fulcio (CA) | `https://fulcio.sigstore.dev` |
| OIDC issuer for browser login | `https://oauth2.sigstore.dev/auth` |
| Rekor transparency log | `https://rekor.sigstore.dev` |
| Certificate transparency log | `https://ctfe.sigstore.dev/2022` |
| Timestamp authority | `https://timestamp.sigstore.dev/api/v1/timestamp` |
| TUF repository | `https://tuf-repo-cdn.sigstore.dev` |

Sign interactively. The browser opens for login, and the signing identity becomes your email address:

```console
$ cosign sign registry.example.test/app@sha256:<digest>
```

Before uploading, cosign shows a privacy statement and asks for confirmation, because the identity in the certificate (an email address for a human login) is published in Rekor permanently. Skip the prompt where no human is present (`COSIGN_YES=true` does the same for every command in a session):

```console
$ cosign sign --yes registry.example.test/app@sha256:<digest>
```

Sign with a token you obtained yourself, from a file or inline, when no ambient provider fits:

```console
$ cosign sign --identity-token /run/secrets/oidc-token registry.example.test/app@sha256:<digest>
```

Choose the ambient provider explicitly instead of letting cosign try each one (`spiffe`, `google`, `github-actions`, `filesystem`, `buildkite-agent`):

```console
$ cosign sign --oidc-provider github-actions --yes registry.example.test/app@sha256:<digest>
```

Use the device-code flow on a machine without a browser. Cosign prints a URL and a code that you enter on another device:

```console
$ cosign sign --fulcio-auth-flow device registry.example.test/app@sha256:<digest>
```

### Rekor Transparency Log Guarantees and Limits

Rekor is a Merkle tree log: each entry's hash feeds a tree of hashes whose root the log signs, so removing or changing any entry changes the root and is detectable. When cosign records a signature, Rekor returns a signed timestamp and an *inclusion proof* (the hashes that show the entry is in the tree). A verifier checks that the signature was logged while the Fulcio certificate was valid. That check is why a 10-minute certificate still verifies years later.

The log proves that a given identity signed a given digest at a given time, publicly. It does not prove that the identity should have signed, that the account was not compromised during the token's lifetime, or that the artifact is safe. Sigstore's threat model says so: compromised OIDC accounts are out of scope, and detecting misuse depends on someone watching the log for their identity. If you sign with a human or workflow identity, run a monitor for it, or accept that you will not notice misuse. `sigstore/rekor-monitor` is the reference tool and runs as a scheduled workflow.

Since 2025 the public instance also runs a tile-based Rekor v2 log, `log2025-1.rekor.sigstore.dev`, listed in the trust root beside the original. Signatures recorded there need a current verifier; [Failure Modes and Fixes](#failure-modes-and-fixes) covers the symptoms an old one shows.

## Verify a Keyless Signature by Identity

A keyless signature is only as useful as the identity check you run against it. Keyless verification pins an identity and the issuer that vouched for it, not a key, and cosign refuses to guess either one. Verification also checks the certificate against the Fulcio root, the log entry against Rekor's key, and the signed certificate timestamp (SCT, a receipt from the certificate transparency log that records every Fulcio certificate). When the bundle carries these proofs, none of the checks needs a network call.

Verify an image signed by a specific GitHub Actions workflow on a specific branch:

```console
$ cosign verify --certificate-identity "https://github.com/example-org/app/.github/workflows/release.yml@refs/heads/main" --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/app@sha256:<digest>
```

Accept any workflow in one repository that ran on a version tag. The pattern uses Go RE2 regular expression syntax:

```console
$ cosign verify --certificate-identity-regexp '^https://github\.com/example-org/app/\.github/workflows/.*@refs/tags/v.*$' --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/app@sha256:<digest>
```

Verify an image a person signed with a browser login through a Google account. The issuer is the upstream account provider, not the Sigstore login page, and the identity is the email address:

```console
$ cosign verify --certificate-identity maintainer@example.test --certificate-oidc-issuer https://accounts.google.com registry.example.test/app@sha256:<digest>
```

Pin GitHub-specific claims as well, when the repository and trigger matter:

```console
$ cosign verify --certificate-identity-regexp '^https://github\.com/example-org/app/' --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-github-workflow-repository example-org/app --certificate-github-workflow-trigger push registry.example.test/app@sha256:<digest>
```

Add `-o text` to any of these to print the certificate subject, issuer and payload as text instead of JSON.

The issuer and identity each provider puts in the certificate:

| Signer | Issuer | Identity |
| --- | --- | --- |
| GitHub Actions | `https://token.actions.githubusercontent.com` | `https://github.com/<org>/<repo>/.github/workflows/<file>@refs/heads/<branch>` |
| GitLab CI | `https://gitlab.com` (or your instance URL) | `https://gitlab.com/<group>/<project>//<path/to/.gitlab-ci.yml>@refs/heads/<branch>` |
| Buildkite | `https://agent.buildkite.com` | `https://buildkite.com/<org>/<pipeline>` |
| Browser login, Google account | `https://accounts.google.com` | Email address |
| Browser login, GitHub account | `https://github.com/login/oauth` | Email address |
| Browser login, Microsoft account | `https://login.microsoftonline.com` | Email address |

The GitLab identity has a double slash between the project path and the CI configuration path. This is intentional, and an identity with one slash fails the match. The GitHub identity is the `job_workflow_ref` claim, so a reusable workflow shows the reusable workflow's path and ref, not the caller's.

:::note
`--insecure-ignore-tlog` and `--insecure-ignore-sct` switch off the log and certificate transparency checks. They exist for signatures that were never logged, which [Air-Gapped and Private Sigstore](#air-gapped-and-private-sigstore) covers. In every other case, a verification that passes only with these flags means a proof is missing: find out why before you accept the image.
:::

## Attach and Verify Attestations and SBOMs

A signature says "this identity vouches for this digest". An *attestation* says "this identity states these facts about this digest": how it was built, what it contains, which vulnerabilities were checked. Cosign wraps your facts (the *predicate*) in an in-toto Statement, a standard JSON envelope whose subject is the image digest. It signs the statement in a DSSE (Dead Simple Signing Envelope) and attaches it to the image like a signature. Verifiers check the signature and then the predicate.

Two predicate kinds are common. SLSA (Supply-chain Levels for Software Artifacts) *provenance* records how an artifact was built: the builder, the source and the build steps. An SBOM (software bill of materials) lists the packages inside the artifact.

Attach an SLSA v1 provenance document produced by your builder:

```console
$ cosign attest --predicate provenance.json --type slsaprovenance1 registry.example.test/app@sha256:<digest>
```

Attach an SPDX JSON SBOM, for example one generated by [Trivy](/docs/trivy/):

```console
$ cosign attest --predicate app.spdx.json --type spdxjson registry.example.test/app@sha256:<digest>
```

Attach a CycloneDX SBOM with a key instead of an identity:

```console
$ cosign attest --key cosign.key --predicate app.cdx.json --type cyclonedx registry.example.test/app@sha256:<digest>
```

Attach a complete in-toto Statement you built yourself, instead of a bare predicate:

```console
$ cosign attest --statement statement.json registry.example.test/app@sha256:<digest>
```

Print the signed attestation to standard output without uploading it:

```console
$ cosign attest --no-upload --predicate provenance.json --type slsaprovenance1 registry.example.test/app@sha256:<digest>
```

The `--type` names and the `predicateType` URIs they produce. `--type` also accepts a URI of your own:

| Type | Predicate Type URI |
| --- | --- |
| `slsaprovenance` or `slsaprovenance02` | `https://slsa.dev/provenance/v0.2` |
| `slsaprovenance1` | `https://slsa.dev/provenance/v1` |
| `spdxjson` | `https://spdx.dev/Document` |
| `cyclonedx` | `https://cyclonedx.org/bom` |
| `openvex` | `https://openvex.dev/ns` |
| `vuln` | `https://cosign.sigstore.dev/attestation/vuln/v1` |
| `link` | `https://in-toto.io/Link/v1` |
| `custom` (default) | `https://cosign.sigstore.dev/attestation/v1` |

Verify that a provenance attestation of that type exists and was signed by the expected workflow. `--type` must match the type you attached, or cosign reports no attestations:

```console
$ cosign verify-attestation --type slsaprovenance1 --certificate-identity "https://github.com/example-org/app/.github/workflows/release.yml@refs/heads/main" --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/app@sha256:<digest>
```

Verify an SBOM attestation signed with a key:

```console
$ cosign verify-attestation --type spdxjson --key cosign.pub registry.example.test/app@sha256:<digest>
```

A valid signature on an attestation does not mean its contents are acceptable. Cosign can also evaluate the predicate against a policy written in CUE (a configuration language that validates JSON against constraints) or Rego (the policy language of Open Policy Agent). Evaluate a CUE policy as part of verification, so a correctly signed attestation with the wrong contents still fails:

```console
$ cosign verify-attestation --type slsaprovenance1 --policy provenance.cue --certificate-identity <identity> --certificate-oidc-issuer <issuer> registry.example.test/app@sha256:<digest>
```

A CUE policy that requires the SLSA v1 builder to be a GitHub-hosted runner:

```cue
predicateType: "https://slsa.dev/provenance/v1"           // <1>
predicate: {
    runDetails: {
        builder: {
            id: =~"^https://github.com/actions/runner/"   // <2>
        }
    }
}
```

- `<1>` The policy is evaluated against the whole statement, so pin the predicate type too.
- `<2>` A CUE regular expression constraint; anything else in `runDetails` is unconstrained.

Extract the predicate from a verified attestation for your own tooling (the payload is Base64 inside the DSSE envelope):

```console
$ cosign verify-attestation --type spdxjson --key cosign.pub registry.example.test/app@sha256:<digest> | jq -r '.payload' | base64 -d | jq '.predicate'
```

:::note
The older `cosign attach sbom`, which pushed an SBOM as a bare `.sbom` tag with no signature, is deprecated, and v3.1.1 deprecated the whole `attach` command family. Attest the SBOM instead, so a verifier can prove who produced it.
:::

## Lab: Keyless Sign and Verify in CI

This lab signs a real image with a CI identity and verifies it, end to end, with nothing but a GitHub account and cosign on your workstation. You build a throwaway image in GitHub Actions, sign it keylessly, attach provenance, and then verify both from your laptop against the workflow identity. It is the shortest path to seeing a Fulcio certificate, a Rekor entry and an identity check all work together. It was run on 2026-12-12 with cosign v3.1.6.

Two warnings before you start. Keyless signing writes a permanent, public entry to the Rekor transparency log, tied to the workflow identity, which includes your account name. That is fine for a throwaway demo, but do not sign anything sensitive or named after a private system. And you commit only the three files below, never a key or a bundle, so the lab includes a `.gitignore` that keeps them out of a routine `git add`.

### Create the Repository Files

Make a new empty folder and move into it. Everything in the lab happens here.

```console
$ mkdir keyless-lab && cd keyless-lab
```

Write a tiny image definition. It does nothing; it exists only to be signed.

```console
$ printf 'FROM alpine:3.20\nLABEL org.opencontainers.image.title="keyless-lab"\n' > Dockerfile
```

Write a `.gitignore` so a routine `git add` skips private keys and bundles. It reduces mistakes but is not a guard: `git add -f` still adds an ignored file, and a file that is already tracked stays tracked, so check `git status` before you commit.

```console
$ printf '*.key\n*.pem\ncosign.*\n*.tar.zst\n*.sigstore.json\n*.sig\n' > .gitignore
```

Create the workflow folder.

```console
$ mkdir -p .github/workflows
```

Write the workflow. It builds and pushes the image, signs the pushed digest with the job's own identity, then attaches SLSA provenance that records the source repository and commit:

```yaml
# .github/workflows/sign.yml
name: build-sign-attest
on:
  push:
    branches: [main]
permissions:
  contents: read
  packages: write
  id-token: write                                          # <1>
jobs:
  release:
    runs-on: ubuntu-latest
    env:
      IMAGE: ghcr.io/${{ github.repository }}
    steps:
      - uses: actions/checkout@v7
      - uses: sigstore/cosign-installer@v4.1.4
        with:
          cosign-release: "v3.1.6"
      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: build
        uses: docker/build-push-action@v7
        with:
          push: true
          tags: ${{ env.IMAGE }}:latest
      - name: Sign the digest
        env:
          DIGEST: ${{ steps.build.outputs.digest }}
        run: cosign sign --yes "${IMAGE}@${DIGEST}"        # <2>
      - name: Write a provenance predicate
        run: |
          cat > predicate.json <<JSON
          {
            "buildType": "https://slsa.dev/container-based-build/v0.1",
            "builder": { "id": "${{ github.server_url }}/${{ github.repository }}/.github/workflows/sign.yml@${{ github.ref }}" },
            "invocation": { "configSource": {
              "uri": "git+${{ github.server_url }}/${{ github.repository }}@${{ github.ref }}",
              "digest": { "sha1": "${{ github.sha }}" }
            } }
          }
          JSON
      - name: Attest the provenance
        env:
          DIGEST: ${{ steps.build.outputs.digest }}
        run: cosign attest --yes --type slsaprovenance --predicate predicate.json "${IMAGE}@${DIGEST}"   # <3>
```

- `<1>` `id-token: write` is the one permission people forget. Without it the job has no OIDC token to exchange at Fulcio, and the sign step fails with no ambient credential.
- `<2>` Signing `${IMAGE}@${DIGEST}`, the digest the build step pushed, ties the signature to those exact bytes, not to the mutable `latest` tag.
- `<3>` The same identity signs the attestation, so a verifier can check both that the image is signed and that it was built from the expected source.

### Push the Repository

Make the folder a git repository and commit. Run this from inside `keyless-lab`, not a parent folder, so only the three files are staged.

```console
$ git init -b main && git add -A && git commit -m "keyless signing lab"
```

Confirm no key or bundle slipped in. This prints nothing when the commit is clean.

```console
$ git ls-files | grep -E '\.key$|\.tar\.zst$|cosign\.'
```

Create the repository on your account and push. The push to `main` starts the workflow.

```console
$ gh repo create keyless-lab --public --source=. --remote=origin --push
```

### Watch the Workflow Run

Watch the run that the push started. It should finish green in under a minute.

```console
$ gh run watch --repo "$(gh api user --jq .login)/keyless-lab"
```

The workflow requests `packages: write` itself, and a read-only repository default does not block that explicit grant. If the push still fails with `denied`, look for the specific restriction: the job's effective permissions in the `GITHUB_TOKEN Permissions` group of the run log's setup step, an organization policy that limits workflow permissions, or, when a `keyless-lab` package already exists, whether this repository has write access to it in the package settings. Correct that restriction rather than raising the default for every workflow, then re-run the failed job:

```console
$ gh run rerun --repo "$(gh api user --jq .login)/keyless-lab" --failed
```

### Make the Package Readable

GitHub creates a new container package as private, even when the repository is public; the repository's visibility does not make the package public. For this public, throwaway lab, open the `keyless-lab` package's settings on GitHub and change its visibility to public, so cosign can verify it without a registry login. For a private package, log cosign in to `ghcr.io` with a token that can read packages instead.

The `gh api` package lookup in the next step needs a token with the `read:packages` scope. Add the scope to your `gh` login if the lookup fails with a permission error:

```console
$ gh auth refresh -s read:packages
```

### Find the Signed Digest

The registry lists the image, its signature and its attestation as separate versions. The image is the version tagged `latest`. With this lab's cosign v3.1.6 defaults, the signature and attestation are Sigstore bundles attached through OCI referrers, so do not expect legacy `.sig` and `.att` tags. Read the image digest from the `latest` tag.

```console
$ gh api user/packages/container/keyless-lab/versions --jq '.[] | select(.metadata.container.tags | index("latest")) | .name'
```

The command prints `sha256:` followed by a hexadecimal hash. Keep the hexadecimal part after `sha256:` as `<digest>`; the commands below already include the `sha256:` prefix. Replace `<owner>` with your account name.

### Verify the Signature by Identity

This is the check a consumer runs. It passes only when the image was signed by this repository's workflow, on `main`, through GitHub's OIDC issuer.

```console
$ cosign verify --certificate-identity "https://github.com/<owner>/keyless-lab/.github/workflows/sign.yml@refs/heads/main" --certificate-oidc-issuer https://token.actions.githubusercontent.com ghcr.io/<owner>/keyless-lab@sha256:<digest>
```

It prints a verification block and exits 0. The certificate subject in the output is the workflow identity, and cosign checked it against Fulcio's root and the Rekor log, with no key anywhere.

### Verify the Provenance

Check the attestation the same way, then read what it claims about the build.

```console
$ cosign verify-attestation --type slsaprovenance --certificate-identity "https://github.com/<owner>/keyless-lab/.github/workflows/sign.yml@refs/heads/main" --certificate-oidc-issuer https://token.actions.githubusercontent.com ghcr.io/<owner>/keyless-lab@sha256:<digest> | tail -1 | python3 -c 'import sys,json,base64; p=json.loads(base64.b64decode(json.load(sys.stdin)["payload"])); c=p["predicate"]["invocation"]["configSource"]; print("source:", c["uri"]); print("commit:", c["digest"]["sha1"])'
```

The output shows the repository and commit that the verified workflow's signed statement claims. This command displays those fields; it does not enforce expected values. A consumer policy must compare them with the approved source and revision, and decide whether to trust this workflow as the builder, before the provenance protects anything.

### Prove the Identity Check Bites

Run the same verify with an identity the image was not signed with. It must fail.

```console
$ cosign verify --certificate-identity "https://github.com/someone-else/evil/.github/workflows/x.yml@refs/heads/main" --certificate-oidc-issuer https://token.actions.githubusercontent.com ghcr.io/<owner>/keyless-lab@sha256:<digest>
```

Cosign exits non-zero with `none of the expected identities matched what was in the certificate`, and it prints the identity that actually signed. This is the whole point of keyless verification: the trust anchor is the identity, and cosign refuses anything signed by a different one. If this command had passed, your verification would be worthless.

### Clean Up

Remove the lab when you are done, so the throwaway image does not linger. The repository command does not delete the container package. First delete the `keyless-lab` container package from its package settings on GitHub, checking the owner and package name before you confirm.

:::caution
This command permanently deletes the repository named in it. Check the owner and name before you run it.
:::

Then delete the repository:

```console
$ gh repo delete "$(gh api user --jq .login)/keyless-lab" --yes
```

The Rekor entries stay; a transparency log is append-only by design, and you cannot remove them. That permanence is why the opening warning said to sign only throwaway artifacts. The lab also only worked because your workstation and the CI runner could reach Fulcio and Rekor. Inside a disconnected network neither is reachable, which is why [Air-Gapped and Private Sigstore](#air-gapped-and-private-sigstore) exists: there you run your own Fulcio and Rekor, or you sign with a key and carry the public half across.

## Sign and Verify Files

Images are not the only artifacts to sign: release tarballs, binaries, Helm charts and policy files need the same proof. A file has no registry to hold its signature, so cosign writes a bundle file, and you ship the bundle beside the artifact. A *blob* is cosign's word for any file that is not an image. In v3 the bundle is the output form. The v2 `--output-signature` and `--output-certificate` flags, and `verify-blob --signature` and `--certificate`, are deprecated and planned for removal in v4.

Sign a file with a browser or CI identity, writing everything a verifier needs to one bundle:

```console
$ cosign sign-blob --yes --bundle release.tar.gz.sigstore.json release.tar.gz
```

Sign a file with a key:

```console
$ cosign sign-blob --yes --key cosign.key --bundle release.tar.gz.sigstore.json release.tar.gz
```

Verify by identity:

```console
$ cosign verify-blob --bundle release.tar.gz.sigstore.json --certificate-identity "https://github.com/example-org/app/.github/workflows/release.yml@refs/tags/v1.4.0" --certificate-oidc-issuer https://token.actions.githubusercontent.com release.tar.gz
```

Verify by key. The last line of output is `Verified OK`:

```console
$ cosign verify-blob --bundle release.tar.gz.sigstore.json --key cosign.pub release.tar.gz
```

Attest a blob with a predicate, for a build report or SBOM that belongs to a file rather than an image:

```console
$ cosign attest-blob --yes --predicate app.spdx.json --type spdxjson --bundle release.tar.gz.att.sigstore.json release.tar.gz
```

Verify a blob attestation:

```console
$ cosign verify-blob-attestation --bundle release.tar.gz.att.sigstore.json --type spdxjson --certificate-identity <identity> --certificate-oidc-issuer <issuer> release.tar.gz
```

Verify a blob attestation when you have only the digest, not the file:

```console
$ cosign verify-blob-attestation --bundle release.tar.gz.att.sigstore.json --type spdxjson --key cosign.pub --digest <sha256-hex> --digestAlg sha256
```

Inspect a bundle without verifying it, to see which key or identity, log entry and timestamp it carries:

```console
$ cosign bundle inspect release.tar.gz.sigstore.json
```

Convert v2-era detached material (a signature file plus a certificate) into a bundle:

```console
$ cosign bundle create --artifact release.tar.gz --signature release.tar.gz.sig --certificate release.tar.gz.pem --out release.tar.gz.sigstore.json
```

## Sign in CI

A CI pipeline is the usual place to sign keylessly. The runner already holds an OIDC token that names the repository, workflow and ref, and that token becomes the identity in the certificate. Sign the digest the build produced, not the tag you pushed, and set `--yes` because nobody is present to accept the privacy prompt. The [Pipelines Field Manual](/docs/pipelines/) covers where signing fits in a release pipeline.

### GitHub Actions

A job that builds, pushes and signs an image with the workflow's own identity:

```yaml
permissions:
  contents: read
  packages: write
  id-token: write                                          # <1>

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: sigstore/cosign-installer@v4.1.4             # <2>
        with:
          cosign-release: "v3.1.6"
      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: build
        uses: docker/build-push-action@v7
        with:
          push: true
          tags: ghcr.io/${{ github.repository }}:${{ github.ref_name }}
      - name: Sign the image
        env:
          DIGEST: ${{ steps.build.outputs.digest }}        # <3>
        run: cosign sign --yes "ghcr.io/${{ github.repository }}@${DIGEST}"
```

- `<1>` `id-token: write` lets the job request the OIDC token cosign exchanges at Fulcio. Without it the sign step finds no ambient credential.
- `<2>` Pin the installer and the cosign release; the installer's default cosign version changes when the action is upgraded (v4.1.4 defaults to v3.1.5).
- `<3>` The build action outputs the pushed digest. Signing the digest means the signature covers exactly what this job pushed, even if another job moves the tag between push and sign.

Verify what that job signed, from anywhere:

```console
$ cosign verify --certificate-identity "https://github.com/example-org/app/.github/workflows/release.yml@refs/tags/v1.4.0" --certificate-oidc-issuer https://token.actions.githubusercontent.com ghcr.io/example-org/app@sha256:<digest>
```

### GitLab CI

GitLab creates the job's OIDC token through the `id_tokens` keyword. Cosign reads it from `SIGSTORE_ID_TOKEN` when the token's audience is `sigstore`. The [GitLab Field Manual](/docs/gitlab/) covers the CI file itself.

This example uses GitLab.com and the public Sigstore instance. The public Fulcio accepts tokens only from issuers it trusts, so a self-managed GitLab instance needs a private Sigstore deployment that trusts the instance's issuer, with the signing configuration and trust root that [Air-Gapped and Private Sigstore](#air-gapped-and-private-sigstore) describes.

```yaml
sign_image:
  stage: release
  image: alpine:latest
  variables:
    COSIGN_YES: "true"                                     # <1>
  id_tokens:
    SIGSTORE_ID_TOKEN:                                     # <2>
      aud: sigstore
  before_script:
    - apk add --update cosign
  script:
    - cosign sign "$CI_REGISTRY_IMAGE@$IMAGE_DIGEST"       # <3>
```

- `<1>` Equivalent to `--yes` on every command.
- `<2>` The variable name is fixed; cosign looks for exactly `SIGSTORE_ID_TOKEN`.
- `<3>` `IMAGE_DIGEST` comes from the build job, as a dotenv artifact (a `KEY=value` file that GitLab turns into variables for later jobs) or a `docker buildx` output.

Verify an image a GitLab.com job signed. The identity is the instance URL, the project path, two slashes, the CI file path and the ref; replace `<group>` with your GitLab group:

```console
$ cosign verify --certificate-identity "https://gitlab.com/<group>/app//.gitlab-ci.yml@refs/heads/main" --certificate-oidc-issuer https://gitlab.com registry.gitlab.com/<group>/app@sha256:<digest>
```

In either CI system, attach SLSA provenance in the same job with `cosign attest`, as shown in [Attach and Verify Attestations and SBOMs](#attach-and-verify-attestations-and-sboms). Consumers can then require a trusted builder, not only a valid signature.

## Enforce Signatures in the Cluster

A signature protects nothing until something checks it before the image runs. In Kubernetes that check is *admission control*: before the API server stores a new pod, it sends the pod to an admission webhook, which accepts or rejects it based on the pod's images and their signatures. Two engines read cosign signatures: Sigstore's own policy-controller, deployed in the next section, and Kyverno.

### Kyverno

Kyverno 1.20 verifies images with `ImageValidatingPolicy` (API group `policies.kyverno.io/v1`), a policy type written in CEL, the Common Expression Language. The older `ClusterPolicy` with `verifyImages` rules is deprecated and no longer executes in Kyverno 1.20, so convert any you find. The [Kyverno Field Manual](/docs/kyverno/) covers installing Kyverno, image verification policies, and migration in depth.

A minimal policy that accepts one GitHub workflow identity:

```yaml
apiVersion: policies.kyverno.io/v1
kind: ImageValidatingPolicy
metadata:
  name: verify-release-signature
spec:
  validationActions: [Deny]
  matchConstraints:
    resourceRules:
      - apiGroups: [""]
        apiVersions: ["v1"]
        operations: ["CREATE", "UPDATE"]
        resources: ["pods", "pods/ephemeralcontainers"]
  matchImageReferences:
    - glob: "registry.example.test/*"
  attestors:
    - name: release
      cosign:
        keyless:
          identities:
            - subject: "https://github.com/example-org/app/.github/workflows/release.yml@refs/heads/main"
              issuer: "https://token.actions.githubusercontent.com"
        ctlog:
          url: https://rekor.sigstore.dev
  validations:
    - expression: >-
        (images.containers + images.initContainers + images.ephemeralContainers).map(image, verifyImageSignatures(image, [attestors.release])).all(e, e > 0)
      message: image must be signed by the release workflow
```

Kyverno 1.20 reads cosign v3 signatures stored as bundles attached as OCI referrers, so this policy verifies images signed with cosign v3 defaults. Its release notes still list fixes for differences between cosign v2 and v3. Sign a test image with your cosign version and run it through your Kyverno version in `Audit` mode before you enforce. Match the `pods/ephemeralcontainers` subresource as well as `pods`, as this policy does. `kubectl debug` adds a debug container through that subresource, and a policy that matches only `pods` lets an unsigned image from any registry run.

## Deploy Policy-Controller

Policy-controller is Sigstore's admission webhook for Kubernetes. It is the one component in this manual that runs as a service, and it runs only on Kubernetes. It enforces `ClusterImagePolicy` resources on namespaces you opt in, resolves tags to digests, and rejects or warns according to each policy.

### On Kubernetes With Helm

Use Helm; it is the only install path the project documents, and the chart also manages the webhook's TLS certificates. Policy-controller ships no static manifest bundle, and as an admission webhook it has no use outside a Kubernetes cluster. The project publishes the official chart, [`sigstore/policy-controller` on Artifact Hub](https://artifacthub.io/packages/helm/sigstore/policy-controller). The [Helm Field Manual](/docs/helm/) covers Helm itself.

Add the Sigstore chart repository:

```console
$ helm repo add sigstore https://sigstore.github.io/helm-charts
```

Refresh the index:

```console
$ helm repo update
```

Create the namespace the chart expects:

```console
$ kubectl create namespace cosign-system
```

Install the controller, pinned to the chart version this manual was checked against:

```console
$ helm install policy-controller -n cosign-system sigstore/policy-controller --version 0.10.8
```

The chart runs one webhook replica (`webhook.replicaCount: 1`) with `webhook.failurePolicy: Fail`. Fail means that when the webhook is down, the API server rejects every pod in an opted-in namespace. With one replica, the chart's PodDisruptionBudget (`minAvailable: 1`) also blocks `kubectl drain` on the node that runs it. For anything beyond a lab, add `--set webhook.replicaCount=2` (or more) to the install command.

Confirm the webhook deployment is ready:

```console
$ kubectl -n cosign-system get pods
```

Next, write a policy. A `ClusterImagePolicy` names the images it covers (`images`) and the signers it accepts (`authorities`). This policy requires images from your registry to be signed by a release workflow, reading v3 bundles:

```yaml
apiVersion: policy.sigstore.dev/v1beta1
kind: ClusterImagePolicy
metadata:
  name: signed-by-release-workflow
spec:
  mode: enforce                                            # <1>
  images:
    - glob: "registry.example.test/**"
  authorities:
    - name: release-workflow
      signatureFormat: bundle                              # <2>
      keyless:
        url: https://fulcio.sigstore.dev
        identities:
          - issuer: https://token.actions.githubusercontent.com
            subjectRegExp: "^https://github.com/example-org/.*/\\.github/workflows/release\\.yml@refs/tags/v.*$"
      ctlog:
        url: https://rekor.sigstore.dev
      attestations:                                        # <3>
        - name: provenance
          predicateType: https://slsa.dev/provenance/v1
```

- `<1>` `enforce` is the default. `warn` admits the pod and attaches a warning; use it for the first rollout, then switch.
- `<2>` The default `legacy` reads the `.sig` tag that cosign v2 wrote. Set `bundle` for images signed by cosign v3 with its default output.
- `<3>` Without a `policy` block the controller only requires that an attestation of this type exists and is signed by the same authority.

For images that a key signs, use a key-based authority instead of `keyless`:

```yaml
  authorities:
    - name: release-key
      key:
        data: |
          -----BEGIN PUBLIC KEY-----
          <public-key-pem>
          -----END PUBLIC KEY-----
      ctlog:
        url: https://rekor.sigstore.dev
```

Save the policy as `cluster-image-policy.yaml` and apply it:

```console
$ kubectl apply -f cluster-image-policy.yaml
```

Policy-controller pulls signatures with the credentials in the pod's `imagePullSecrets`. When the signatures are in a private registry or a separate signature repository, either give the pod those credentials, or add a `source` entry to the authority that names the repository (`oci`) and a `signaturePullSecrets` Secret of type `dockerconfigjson` in the pod's namespace.

With the policy in place, opt a namespace in. From then on, a pod in the namespace whose image matches no policy is rejected by default (the `no-match-policy` key in the `config-policy-controller` ConfigMap changes that to `warn` or `allow`), and a pod whose image matches a policy must satisfy it:

```console
$ kubectl label namespace production policy.sigstore.dev/include=true
```

When a policy in `enforce` mode rejects a pod that a Deployment or other controller creates, the controller records a `FailedCreate` event with the webhook's message. List those events:

```console
$ kubectl get events -n production --field-selector reason=FailedCreate
```

In `warn` mode nothing is rejected. The webhook admits the pod and returns the warning to the client that made the request, so `kubectl` prints it when you apply a pod yourself.

This setup enforces one namespace with one authority, and it is a lab starting point. Before you rely on it in production, run more than one webhook replica, set `mode: warn` for the first rollout of any new policy, and keep the signing key or the CI identity that the policy trusts current, as described in [Rotate and Revoke Signing Keys](#rotate-and-revoke-signing-keys). See the [Secrets Management Field Manual](/docs/secrets/) for keeping a key-based authority's secret out of a values file in git.

## Air-Gapped and Private Sigstore

The public instance assumes the signer and the verifier can reach Fulcio, Rekor and the TUF content delivery network. Disconnected (air-gapped) networks cannot reach them, and some connected organizations must not publish identities to a public log. You have three options, from least to most effort. Moving the images themselves across the gap is covered in the [Zarf Field Manual](/docs/zarf/) and the [Harbor Field Manual](/docs/harbor/).

### Sign Without a Transparency Log

Sign with a key and skip Rekor. You keep offline verification and lose the time proof the log gives, so an attacker with a stolen key can create signatures that look old.

In v3, signing services come from a *signing configuration*. Create one that lists no signing services, so cosign signs with your local key without contacting Fulcio, Rekor or a timestamp service. Signing an image still needs access to its registry, because cosign pushes the signature there; signing a local file does not:

```console
$ cosign signing-config create --out no-services.json
```

Sign an image against that configuration:

```console
$ cosign sign --key cosign.key --signing-config no-services.json registry.example.test/app@sha256:<digest>
```

Sign a file the same way:

```console
$ cosign sign-blob --yes --key cosign.key --signing-config no-services.json --bundle release.tar.gz.sigstore.json release.tar.gz
```

Verify a signature that was never logged:

```console
$ cosign verify --key cosign.pub --insecure-ignore-tlog registry.example.test/app@sha256:<digest>
```

Verify a bundle for a file that was never logged. Cosign prints a warning that skipping the log check is insecure, and the last line of output is `Verified OK`:

```console
$ cosign verify-blob --bundle release.tar.gz.sigstore.json --key cosign.pub --insecure-ignore-tlog release.tar.gz
```

The v2 form, `--tlog-upload=false`, is deprecated. On its own in v3 it fails with `--tlog-upload=false is not supported with --signing-config or --use-signing-config`; it works only together with the equally deprecated `--use-signing-config=false`.

### Carry the Trust Root and the Images Across

Sign on the connected side with the public instance, carry the images, their signatures and a copy of the trust root across the gap, and verify offline. The bundle already holds the inclusion proof, so verification needs no Rekor call. It does need the trust root to check the certificate and the log's key. The trust root changes on the project's schedule, so refresh it on every transfer.

On the connected side, refresh the TUF cache:

```console
$ cosign initialize
```

Copy the trusted root file out of the cache:

```console
$ cp "$HOME/.sigstore/root/tuf-repo-cdn.sigstore.dev/targets/trusted_root.json" ./trusted_root.json
```

Save an image with its signatures and attestations to a directory you can carry:

```console
$ cosign save --dir ./app-1.4.0 registry.example.test/app@sha256:<digest>
```

On the disconnected side, verify the saved image against the carried root:

```console
$ cosign verify --local-image --trusted-root ./trusted_root.json --certificate-identity <identity> --certificate-oidc-issuer <issuer> ./app-1.4.0
```

Load the saved image, signatures included, into the disconnected registry:

```console
$ cosign load --dir ./app-1.4.0 registry.internal.test/app:1.4.0
```

Point a disconnected cosign at a TUF mirror you host, so later verifications refresh from it:

```console
$ cosign initialize --mirror https://tuf.internal.test --root ./root.json
```

### Run Your Own Fulcio and Rekor

A private Sigstore has six parts: a certificate authority, a transparency log, a certificate transparency log, a timestamp authority, an OIDC issuer you already run (such as [Keycloak](/docs/keycloak/) or a cloud provider), and a TUF repository to distribute the keys of all of them. The `sigstore/scaffolding` project and its `scaffold` Helm chart deploy the stack on Kubernetes. The project describes itself as built for testing, so treat it as a starting point and plan the key ceremony (the controlled, witnessed creation of the root keys), backups and monitoring yourself.

Cosign v3 talks to a private stack through two files. The signing configuration lists service URLs for signing; the *trusted root* lists the keys and certificates for verification.

Create a signing configuration for your services (each service takes `url`, `api-version`, `start-time` and `operator`):

```console
$ cosign signing-config create --fulcio "url=https://fulcio.internal.test,api-version=1,start-time=2026-01-01T00:00:00Z,operator=platform" --rekor "url=https://rekor.internal.test,api-version=1,start-time=2026-01-01T00:00:00Z,operator=platform" --rekor-config ANY --oidc-provider "url=https://sso.internal.test/realms/ci,api-version=1,start-time=2026-01-01T00:00:00Z,operator=platform" --tsa "url=https://tsa.internal.test/api/v1/timestamp,api-version=1,start-time=2026-01-01T00:00:00Z,operator=platform" --tsa-config ANY --out signing_config.json
```

Create a trusted root from the stack's public material:

```console
$ cosign trusted-root create --fulcio "url=https://fulcio.internal.test,certificate-chain=fulcio-chain.pem" --rekor "url=https://rekor.internal.test,public-key=rekor.pub,start-time=2026-01-01T00:00:00Z" --ctfe "url=https://ctlog.internal.test,public-key=ctlog.pub,start-time=2026-01-01T00:00:00Z" --tsa "url=https://tsa.internal.test/api/v1/timestamp,certificate-chain=tsa-chain.pem" --out trusted_root.json
```

Sign against the private stack, with the client ID your OIDC issuer assigned to cosign:

```console
$ cosign sign --signing-config signing_config.json --oidc-client-id cosign --yes registry.internal.test/app@sha256:<digest>
```

Verify against the private trusted root (the identity and issuer are whatever your OIDC provider put in the token):

```console
$ cosign verify --trusted-root trusted_root.json --certificate-identity ci-release@internal.test --certificate-oidc-issuer https://sso.internal.test/realms/ci registry.internal.test/app@sha256:<digest>
```

Distribute `trusted_root.json` to every verifier. Admission controllers accept it too: policy-controller through a `TrustRoot` resource, Kyverno through `keyless.trustedRoot` on the attestor. Rotate it through your own TUF repository or configuration management when any service key changes.

A private stack costs you three things. You lose the public log's third-party monitors, so you must run your own. You lose the default trust root, so every verifier needs yours. You also cannot verify public images and your own with the same configuration unless you merge the roots. You keep keyless identities from your own issuer, short-lived certificates, and a tamper-evident log of every signature your organization makes.

:::note
The environment variables `SIGSTORE_ROOT_FILE`, `SIGSTORE_REKOR_PUBLIC_KEY` and `SIGSTORE_CT_LOG_PUBLIC_KEY_FILE` override individual keys directly. The documentation calls them a last resort. Prefer the trusted root file, which carries validity windows and keeps working across key rotation.
:::

## Rotate and Revoke Signing Keys

Every signing key needs replacing at some point, on a schedule or after a leak. Cosign has no revocation list. Trust is whatever your verifiers are configured to accept, so rotation and revocation are changes to verifier configuration first and signing changes second. Old signatures stay in the registry and stay valid under the old key for as long as a verifier accepts that key.

Rotate a file or KMS key in this order:

1. Generate the new key.
2. Add its public half to every verifier, beside the old one.
3. Switch signing to the new key.
4. Re-sign the images that must stay deployable.
5. Remove the old public key from verifiers.

In policy-controller, add the new key as a second authority in the same `ClusterImagePolicy`; an image passes a policy when any one of its authorities passes. The CLI checks one `--key` per call, so on a workstation, run one `cosign verify` per key.

Generate the replacement under a distinct name:

```console
$ cosign generate-key-pair --output-key-prefix release-2026
```

Re-sign an image that must remain admissible under the new key. Both signatures now exist on the image:

```console
$ cosign sign --key release-2026.key registry.example.test/app@sha256:<digest>
```

Confirm both signatures are attached before you withdraw the old key:

```console
$ cosign tree registry.example.test/app@sha256:<digest>
```

:::caution
Removing old signatures with `cosign clean --type signature` deletes the new ones too; the command does not select by key. Leave old signatures in place and withdraw trust in the verifier instead.
:::

When a key is compromised, the order changes. Remove the compromised public key from every verifier immediately, which blocks anything the attacker signs. Then search the transparency log for entries made with that key to learn what was signed and when, and re-sign the images you still trust. Rekor v1 answers key searches through `rekor-cli`, the Rekor project's command-line client:

```console
$ rekor-cli search --public-key cosign.pub --pki-format x509
```

Keyless identities have no key to rotate. To revoke, you change the identity your verifiers accept. A renamed workflow file, a new branch or a new repository changes the certificate identity, and the regular expression in your policy decides whether old signatures still pass. For a compromised account, remove the identity from policy, review the log for signatures by that identity, and re-sign from a clean identity. Each Fulcio certificate is short-lived, but an attacker who keeps access to the identity provider can obtain new certificates, so certificate expiry alone does not end the compromise. Revoke that access and update verifier policy. Every signature the attacker made through the public instance leaves a permanent record in the log.

## Failure Modes and Fixes

Each entry starts with what you see. Run the command in the entry to find which cause applies, then apply the fix for that cause.

### Verify Finds No Signatures

Symptom: `cosign verify` exits non-zero with `no matching signatures` or `no signatures found`, for an image you know was signed.

Check what is attached, in both formats:

```console
$ cosign tree registry.example.test/app@sha256:<digest>
```

If `cosign tree` lists nothing, you are probably looking at a different digest than the one that was signed. Common reasons are a tag that moved, a platform image instead of the multi-arch index, or a copy that lost its referrers (see [Signature Disappears After Copying the Image](#signature-disappears-after-copying-the-image)). Confirm the digest you resolved is the one the signer used:

```console
$ crane digest registry.example.test/app:1.4.0
```

If `cosign tree` lists signatures and the key or identity flags are right, check the cosign version. The cosign troubleshooting guide names `no signatures found` as the symptom of an old verifier meeting a signature that needs Rekor v2 support. Upgrade the verifier.

For a key-based signature that was never logged, add `--insecure-ignore-tlog`. Cosign reports a missing log entry as a failed verification, not as a missing signature.

### None of the Expected Identities Matched

Symptom: verification fails with `none of the expected identities matched what was in the certificate`.

Read the identity and issuer that are in the certificate instead of guessing:

```console
$ cosign verify --certificate-identity-regexp '.*' --certificate-oidc-issuer-regexp '.*' -o text registry.example.test/app@sha256:<digest>
```

Compare the printed subject and issuer with your flags. The common causes are:

- `@refs/heads/main` where the signature has `@refs/tags/v1.4.0`, or the reverse.
- A reusable workflow, whose own path appears instead of the caller's.
- A renamed workflow file.
- A GitLab identity without its double slash.
- A browser login checked against `https://oauth2.sigstore.dev/auth` instead of the upstream provider, such as `https://accounts.google.com`.

Never ship the match-anything regular expression as the fix. It proves that somebody signed, not who signed.

### Signing Hangs or Fails Reaching Rekor

Symptom: signing hangs or fails with HTTP or TLS errors against `rekor.sigstore.dev`, or verification fails with a transparency log error on a signature that has no bundle.

Confirm the signer can reach the log:

```console
$ curl -fsS https://rekor.sigstore.dev/api/v1/log
```

If an egress proxy or firewall blocks the request, the signer also needs Fulcio, the TUF repository, the timestamp authority and the OIDC issuer. Allow all of them, or run a private stack. Signing depends on several services, and the project recommends retrying transient failures.

Verification of v3 bundles does not call Rekor. If a verifier calls the log, the signature is a legacy one without an embedded proof. Re-sign with the bundle format, or carry the trust root and verify offline as described in [Air-Gapped and Private Sigstore](#air-gapped-and-private-sigstore).

### Signing Fails With UNAUTHORIZED or DENIED

Symptom: `cosign sign` or `cosign attest` fails while pushing, and the registry error contains `UNAUTHORIZED` or `DENIED`.

Signing writes a new manifest into the registry, so it needs push access, not only pull access. Causes, most likely first: cosign has no credentials for that registry; the credentials can pull but not push; or `COSIGN_REPOSITORY` points at a repository the account cannot write to.

Check which repository cosign is writing to:

```console
$ echo "$COSIGN_REPOSITORY"
```

If it prints nothing, cosign writes beside the image. Log in with an account that can push to that repository (cosign reads the same credentials as `docker login`):

```console
$ cosign login registry.example.test -u <username> --password-stdin
```

In GitHub Actions, the job needs `packages: write` to push signatures to `ghcr.io`, as in [Sign in CI](#sign-in-ci).

### Signing Fails With Decryption Failed

Symptom: `cosign sign` or `cosign sign-blob` with `--key` fails with `reading key: decrypt: encrypted: decryption failed`.

Cosign could not decrypt the private key with the passphrase it was given. Causes, most likely first: `COSIGN_PASSWORD` holds the wrong passphrase, or is set to an empty value in CI; or the key file is not the one you think it is.

Test the passphrase without signing anything. This command fails with the same error when the passphrase is wrong, and prints the public key when it is right:

```console
$ cosign public-key --key cosign.key
```

If it prints a key, compare it with the `cosign.pub` your verifiers use. Set `COSIGN_PASSWORD` to the passphrase you chose when you generated the pair. If nobody knows the passphrase, the key cannot be recovered: generate a new pair and follow [Rotate and Revoke Signing Keys](#rotate-and-revoke-signing-keys).

### Registry Rejects the Signature Manifest

Symptom: `cosign sign` fails while pushing, with a manifest or media type error, on an older or minimal registry.

Push with Docker media types instead of OCI media types:

```console
$ COSIGN_DOCKER_MEDIA_TYPES=1 cosign sign --key cosign.key registry.example.test/app@sha256:<digest>
```

If the registry rejects the referrer manifest specifically, write the legacy tag format instead (a deprecated flag, accepted through v3.x):

```console
$ cosign sign --key cosign.key --new-bundle-format=false registry.example.test/app@sha256:<digest>
```

### Signature Disappears After Copying the Image

Symptom: the image verifies in the source registry, and fails with no signatures in the destination after a mirror or promotion.

Most copy tools move the manifest you name and nothing attached to it. Legacy signatures live under their own tag, bundles live as referrers, and `docker pull` and `docker push` carry neither. Check the destination:

```console
$ cosign tree registry.internal.test/app@sha256:<digest>
```

Copy with a tool that follows referrers. `oras` is the OCI Registry As Storage client, and `oras cp` with `--recursive` copies the image and everything that points at it:

```console
$ oras cp --recursive registry.example.test/app@sha256:<digest> registry.internal.test/app:1.4.0
```

Or move the image through a directory with cosign, which carries signatures and attestations in both formats:

```console
$ cosign save --dir ./app registry.example.test/app@sha256:<digest>
```

For a legacy signature, copy its tag explicitly when the tool cannot follow referrers:

```console
$ crane copy registry.example.test/app:sha256-<digest>.sig registry.internal.test/app:sha256-<digest>.sig
```

A copy does not change the digest, so the signature is valid again once it is beside the image. `cosign copy` still exists in v3.x but is deprecated, so build new automation on `oras`, or on `cosign save` and `cosign load`.

### Signature Covers a Different Digest

Symptom: verification fails, the signature is present, and the payload's `docker-manifest-digest` does not match the digest you are verifying.

Print the digest each signature actually covers. The claims check is switched off so you can read the payload without accepting it:

```console
$ cosign verify --key cosign.pub --check-claims=false registry.example.test/app@sha256:<digest> | jq -r '.[].critical.image["docker-manifest-digest"]'
```

Two causes cover nearly every case:

- The signer signed a tag, and the tag now points at a rebuilt image. Fix the pipeline to sign the digest from the build output.
- The signer signed the multi-arch index and the verifier checks one platform's digest, or the reverse. Sign with `--recursive` so the index and each platform image carry signatures, and verify the reference you deploy.

### Keyless Signing Hangs or Finds No Token in CI

Symptom: a keyless sign step waits until the job times out, or fails with an error about reading from a terminal, or reports that it found no OIDC token.

A step that waits is the privacy prompt waiting for a `y`. Pass `--yes` or set `COSIGN_YES=true`.

A step that finds no token is missing the CI setting that issues one: `permissions: id-token: write` in GitHub Actions, or the `id_tokens` block with `aud: sigstore` in GitLab CI. See [Sign in CI](#sign-in-ci) for both.

### Verify Fails With Threshold Not Met

Symptom: `failed to verify timestamps: threshold not met for verified log entry integrated timestamps: 0 < 1`.

The signature carries an RFC 3161 timestamp (a time proof signed by a timestamp authority) or a Rekor v2 entry, and the verifier is too old to count it. Upgrade the verifier to a current v3 release. On a v2.6 verifier, add `--use-signed-timestamps`.

### Signing Rejects `--tlog-upload=false`

Symptom: `--tlog-upload=false is not supported with --signing-config or --use-signing-config`.

A v2 script passed `--tlog-upload=false` to cosign v3. Create a signing configuration with no services and pass it with `--signing-config`, as shown in [Sign Without a Transparency Log](#sign-without-a-transparency-log).

### Verify Fails With TUF or Expired Metadata Errors

Symptom: verification fails with TUF errors, expired metadata, or an unknown Fulcio or Rekor key, usually on a machine that has not run cosign for months.

Refresh the local TUF cache from the public repository:

```console
$ cosign initialize
```

If the cache itself is corrupt, delete it and initialize again. It holds only downloaded copies, so nothing is lost:

```console
$ rm -rf "$HOME/.sigstore/root"
```

On an air-gapped verifier, the fix is a newer `trusted_root.json` carried across, as described in [Carry the Trust Root and the Images Across](#carry-the-trust-root-and-the-images-across).

### Cluster Rejects an Image That Verifies From Your Workstation

Symptom: `cosign verify` passes on your workstation, but policy-controller rejects the pod in an opted-in namespace.

Read the rejection message the webhook returned:

```console
$ kubectl get events -n <namespace> --field-selector reason=FailedCreate
```

Then check the causes, most likely first:

- **Format mismatch.** The image was signed by cosign v3 (a bundle), and the authority uses the default `signatureFormat: legacy`, which reads only `.sig` tags. Set `signatureFormat: bundle`. Run `cosign tree` to see which format the image carries.
- **No policy matches.** The image matches no `ClusterImagePolicy` glob, and `no-match-policy` defaults to rejecting it. Fix the glob, or add a policy for that registry.
- **No access to the signatures.** Policy-controller pulls signatures with the pod's `imagePullSecrets`. A private registry, or a separate signature repository set with `COSIGN_REPOSITORY`, needs those credentials on the pod, or a `source` entry with `signaturePullSecrets` on the authority, as shown in [Deploy Policy-Controller](#deploy-policy-controller).
- **Different trust.** Your workstation verified with a key or identity that the policy does not list, or against a private trusted root the cluster does not have.

For Kyverno, the [Kyverno Field Manual](/docs/kyverno/) covers the same failure from its side.

### No Pod Can Start in an Opted-In Namespace

Symptom: every new pod in a namespace labeled `policy.sigstore.dev/include=true` fails, and the error says the API server `failed calling webhook`.

The chart sets `failurePolicy: Fail`, so when no webhook pod answers, the API server rejects the request. Check the webhook pods:

```console
$ kubectl -n cosign-system get pods
```

Fix the webhook pods first (look at their events and logs for the reason they are not ready), and run at least two replicas afterward, as described in [Deploy Policy-Controller](#deploy-policy-controller).

:::caution
Removing the label turns off signature enforcement for that namespace until you add it back. Use it only to restore service, and record that you did.
:::

To restore service while you repair the webhook, take the namespace out of enforcement:

```console
$ kubectl label namespace <namespace> policy.sigstore.dev/include-
```

## Quick Reference

The commands this manual uses most, in the order a release uses them:

| Command | Purpose |
| --- | --- |
| `cosign version` | Print the CLI version |
| `cosign initialize` | Refresh the TUF trust root cache |
| `cosign login <registry> -u <user> --password-stdin` | Store registry credentials for signing |
| `cosign generate-key-pair` | Create `cosign.key` and `cosign.pub` |
| `cosign generate-key-pair --kms <uri>` | Create a key inside a KMS |
| `cosign generate-key-pair k8s://<ns>/<name>` | Create a key pair as a Kubernetes Secret |
| `cosign public-key --key <ref>` | Print the public key for a private key or KMS key |
| `cosign sign <image@digest>` | Keyless sign with an OIDC identity |
| `cosign sign --key <ref> <image@digest>` | Sign with a key |
| `cosign sign --recursive ...` | Also sign each platform image of an index |
| `cosign sign -a k=v ...` | Add signed annotations |
| `cosign verify --key cosign.pub <image@digest>` | Verify by key |
| `cosign verify --certificate-identity <id> --certificate-oidc-issuer <iss> <image@digest>` | Verify by identity |
| `cosign verify --certificate-identity-regexp <re> ...` | Verify by identity pattern |
| `cosign verify --trusted-root <file> ...` | Verify against a carried or private trust root |
| `cosign verify --local-image <dir>` | Verify an image saved to disk |
| `cosign attest --predicate <file> --type <type> <image@digest>` | Attach a signed attestation |
| `cosign verify-attestation --type <type> ...` | Verify an attestation of one predicate type |
| `cosign verify-attestation --policy <cue-or-rego> ...` | Verify and evaluate the predicate |
| `cosign sign-blob --bundle <file> <blob>` | Sign a file, writing a bundle |
| `cosign verify-blob --bundle <file> ... <blob>` | Verify a file against its bundle |
| `cosign attest-blob --predicate <file> --type <type> --bundle <file> <blob>` | Attest a file |
| `cosign verify-blob-attestation --bundle <file> --type <type> ... <blob>` | Verify a file attestation |
| `cosign bundle inspect <file>` | Show what a bundle contains |
| `cosign bundle create ...` | Build a bundle from detached v2 material |
| `cosign bundle create-from-container <image@digest>` | Convert legacy attestations to referrer bundles |
| `cosign tree <image@digest>` | List attached signatures, attestations and SBOMs |
| `cosign download signature <image@digest>` | Download raw signatures |
| `cosign download attestation <image@digest>` | Download raw attestations |
| `cosign save --dir <dir> <image@digest>` | Save image plus signatures to disk |
| `cosign load --dir <dir> <image:tag>` | Push a saved image plus signatures |
| `cosign clean --type <kind> <image@digest>` | Delete attached artifacts (destructive) |
| `cosign signing-config create ...` | Describe signing services, or none |
| `cosign trusted-root create ...` | Describe private verification material |
| `cosign env` | List environment variables cosign reads |
| `helm install policy-controller -n cosign-system sigstore/policy-controller --version 0.10.8` | Deploy the admission webhook |
| `kubectl label namespace <ns> policy.sigstore.dev/include=true` | Opt a namespace into enforcement |
| `kubectl label namespace <ns> policy.sigstore.dev/include-` | Take a namespace out of enforcement |

Environment variables you use most:

| Variable | Effect |
| --- | --- |
| `COSIGN_YES=true` | Accept the privacy prompt everywhere |
| `COSIGN_PASSWORD` | Passphrase for an encrypted private key |
| `COSIGN_REPOSITORY` | Store signatures in another repository |
| `SIGSTORE_ID_TOKEN` | OIDC token for keyless signing in CI |
| `COSIGN_DOCKER_MEDIA_TYPES=1` | Docker media types for old registries |

Policy-controller settings and their defaults:

| Setting | Default | Meaning |
| --- | --- | --- |
| `webhook.replicaCount` (chart value) | `1` | Webhook pods; run two or more in production |
| `webhook.failurePolicy` (chart value) | `Fail` | Reject pods in opted-in namespaces when the webhook is down |
| `mode` (on a policy) | `enforce` | `warn` admits the pod and returns a warning |
| `signatureFormat` (on an authority) | `legacy` | Set `bundle` for cosign v3 signatures |
| `no-match-policy` (ConfigMap `config-policy-controller`) | deny | `warn` or `allow` admit images no policy matches |

## Sources

- [Sigstore documentation](https://docs.sigstore.dev) (signing, verification and the Sigstore services, read 2026-12-09)
- [cosign CLI reference at v3.1.6](https://github.com/sigstore/cosign/tree/v3.1.6/doc) (generated reference for every subcommand and flag, including `cosign login`)
- [cosign README at v3.1.6](https://github.com/sigstore/cosign/blob/v3.1.6/README.md) (supported releases, storage layout, registry support, troubleshooting entries)
- [cosign releases](https://github.com/sigstore/cosign/releases) and [CHANGELOG](https://github.com/sigstore/cosign/blob/v3.1.6/CHANGELOG.md) (v3.0.0 defaults; v3.0.5, v3.1.1 and v3.1.2 deprecations; v3.1.4 `create-from-container`; v3.1.6 advisories; v2.6.6)
- [cosign signature specification](https://github.com/sigstore/cosign/blob/v3.1.6/specs/SIGNATURE_SPEC.md) (legacy tag layout and the simple signing payload)
- [Sigstore threat model](https://docs.sigstore.dev/about/threat-model/) (what the transparency log proves and what it does not)
- [Verification cheat sheet](https://docs.sigstore.dev/quickstart/verification-cheat-sheet/) (issuer and identity values per provider)
- [Sigstore root-signing repository](https://github.com/sigstore/root-signing/tree/main/targets) (`trusted_root.json` and `signing_config.v0.2.json`: public instance service URLs and the Rekor v2 log)
- [sigstore/sigstore KMS providers](https://github.com/sigstore/sigstore/tree/main/pkg/signature/kms) (`hashivault://` and `openbao://` key references)
- [cosign-installer](https://github.com/sigstore/cosign-installer) (GitHub Action, v4.1.4)
- [GitLab signing examples](https://docs.gitlab.com/ci/yaml/signing_examples/) (GitLab keyless signing)
- [policy-controller documentation](https://docs.sigstore.dev/policy-controller/overview/) and [API types](https://github.com/sigstore/policy-controller/blob/main/docs/api-types/index.md) (namespace opt-in, `no-match-policy`, `imagePullSecrets` and `signaturePullSecrets`, `signatureFormat`, `mode`)
- [`sigstore/policy-controller` on Artifact Hub](https://artifacthub.io/packages/helm/sigstore/policy-controller) (the official chart, current and past versions)
- [policy-controller chart values](https://github.com/sigstore/helm-charts/blob/main/charts/policy-controller/values.yaml) (`webhook.replicaCount`, `webhook.failurePolicy`, PodDisruptionBudget, namespace selector)
- [Kyverno ImageValidatingPolicy](https://kyverno.io/docs/policy-types/image-validating-policy/) (attestor fields, `keyless.trustedRoot`)
- [sigstore/scaffolding](https://github.com/sigstore/scaffolding) (private Sigstore stack)
