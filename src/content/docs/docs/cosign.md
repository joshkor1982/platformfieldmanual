---
title: "Cosign and Sigstore Field Manual"
description: "Sign container images, attestations and files with a key or a CI identity, verify them anywhere, and enforce signatures at cluster admission."
sidebar:
  label: "Cosign"
  order: 50
---

Download the [Cosign PDF](/field-manuals/cosign.pdf) for offline use, the [EPUB](/field-manuals/epub/cosign.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cosign-and-sigstore-field-manual).

## About This Manual

This manual covers cosign, the Sigstore command-line tool, for signing container images, attestations and files, and for verifying them on a laptop, in a pipeline and at cluster admission. It also covers signing without the public Sigstore services, for private and disconnected estates. It assumes you know registries and image digests (see the [Docker Field Manual](/docs/docker/)) and can read an X.509 certificate (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)). Admission policy gets one section here; the [Kyverno Field Manual](/docs/kyverno/) owns it in depth. Storing and rotating the signing key itself belongs to the [Secrets Management Field Manual](/docs/secrets/).

It was written against **cosign v3.1.6**, released 2026-11-25, a security release that fixes four verification advisories; run at least this version. The project also supports the last v2 release, **v2.6.6** (2026-12-03). Every command and flag was checked against the generated CLI reference at the v3.1.6 tag and the Sigstore documentation on 2026-12-12, and the key-pair and file-signing commands were run against cosign v3.1.3. Policy-controller, the cluster-side piece this manual deploys, was checked against its chart, version 0.10.8 (app version 0.13.1), on the same date. The `$` is the shell prompt; do not type it.

## What It Is

Cosign signs software artifacts and checks those signatures. After a build you sign the image digest; before a deploy, a cluster, a pipeline or a person verifies the signature. If someone swapped the image in the registry, rebuilt it elsewhere or pushed it from a stolen account, verification fails and the image does not run.

Cosign is the client for Sigstore, an open source project that runs signing infrastructure as a free public service. Four pieces of Sigstore appear throughout this manual:

- **Fulcio** is a certificate authority. It issues a certificate, valid for 10 minutes, that binds a signing key to an identity you prove with an OpenID Connect (OIDC) login, such as a CI workflow token or an email account.
- **Rekor** is a transparency log: an append-only public record of signatures. A log entry proves a signature existed at a given time.
- **TUF** (The Update Framework) distributes the *trust root*, the keys and certificates of Fulcio, Rekor and the timestamp service, so a verifier knows what to trust.
- **A bundle** is one JSON document that carries a signature together with everything needed to verify it: the certificate or key hint, the log proof and any timestamp.

You can sign two ways. With a **key pair** you hold a private key and give verifiers the public key; it works fully offline, and key custody is your problem. With **keyless** signing, cosign creates a throwaway key, Fulcio certifies it for your identity, and verifiers check the identity instead of a key.

For example, a release workflow in GitHub Actions builds `app@sha256:...` and signs it keylessly. The certificate names the workflow file and the branch it ran on. The cluster admits the image only when the signature names that workflow, and nobody stores a private key anywhere.

Cosign v3 changed defaults that v2 users rely on. It writes the bundle format, attaches signatures to images as OCI 1.1 *referrers* (manifests that point at the image and that the registry can list), and fetches service URLs and the trust root from the public TUF repository. The v2 flags that expressed those choices are deprecated: they still work in every v3.x release and the project plans to remove them in v4. This manual shows the v3 form and names the v2 form where you meet it in the field.

## Install and Version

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

Install from source; the module path carries the major version, and v3.1.6 needs Go 1.27 or newer:

```console
$ go install github.com/sigstore/cosign/v3/cmd/cosign@v3.1.6
```

Pull the release container image, which the project signs with cosign itself:

```console
$ docker pull ghcr.io/sigstore/cosign/cosign:v3.1.6
```

Confirm the version you ended up with:

```console
$ cosign version
```

Print the environment variables cosign reads, with descriptions:

```console
$ cosign env
```

Pull the current Sigstore trust root into the local TUF cache at `$HOME/.sigstore/root/`. Cosign does this on demand, but doing it once up front separates network problems from verification problems:

```console
$ cosign initialize
```

## What a Signature Is and Where It Lives

With cosign installed, look at what it produces before you sign anything. A cosign image signature covers a JSON payload in the *simple signing* format: the payload names the image digest it covers (`critical.image.docker-manifest-digest`), the type `cosign container image signature`, and any annotations you added. The signature therefore binds one manifest digest, not a tag. Sign a tag and you have signed whatever the tag pointed at that second; anyone who moves the tag has not broken the signature, but the signature no longer describes what the tag serves.

Cosign stores the signature in the same registry and repository as the image, as its own OCI manifest. How it is attached depends on the version that signed it:

| Format | Where It Is |
| --- | --- |
| Legacy tag (v2 default) | A manifest tagged `sha256-<digest>.sig`, where `<digest>` is the image digest hex. The signature, certificate and chain ride as layer annotations. Attestations use the same scheme with `.att`. |
| Sigstore bundle (v3 default) | A referrer manifest with `artifactType` `application/vnd.dev.sigstore.bundle.v0.3+json` whose `subject` is the image digest. Discovered through the OCI 1.1 referrers API, with the tag fallback the OCI specification defines for registries that lack it. |

Cosign v3 reads both formats and detects which one it is looking at, so verification does not care which release signed. Writing is where the split shows: v3 writes bundles unless you pass the deprecated `--new-bundle-format=false`, and v2.6 writes legacy tags unless you pass `--new-bundle-format=true`. Older verifiers, including some admission controllers, read only the legacy tag; Verifying in the Cluster covers that.

Resolve a tag to the digest you are about to sign:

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

Force the legacy tag discovery path when a registry's referrers API misbehaves (the other value is `oci-1-1`):

```console
$ cosign verify --registry-referrers-mode legacy --key cosign.pub registry.example.test/app@sha256:<digest>
```

Convert legacy `.att` attestations on an image into bundles attached as referrers, so v3-only verifiers find them (added in v3.1.4):

```console
$ cosign bundle create-from-container --key cosign.pub registry.example.test/app@sha256:<digest>
```

:::caution
`cosign clean` deletes signatures, attestations and SBOMs from the registry. Verification of that image fails everywhere the moment it runs, and the only way back is to sign again.
:::

Remove every attached artifact from an image, without the confirmation prompt:

```console
$ cosign clean --type all --force registry.example.test/app@sha256:<digest>
```

Remove only the signatures and leave attestations in place (`--type` also accepts `attestation` and `referrer`):

```console
$ cosign clean --type signature registry.example.test/app@sha256:<digest>
```

## Key-Pair Signing

Key-pair signing is the simplest model: a private key you keep, a public key you hand to verifiers. It needs no identity provider and works fully offline, and it inherits every cost of key custody. Cosign generates ECDSA P-256 keys, encrypts the private key with a passphrase, and writes PEM files; the private key starts with the line `-----BEGIN ENCRYPTED SIGSTORE PRIVATE KEY-----`.

Generate `cosign.key` and `cosign.pub` in the current directory (you are prompted for a passphrase):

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

Add signed annotations a verifier can later demand:

```console
$ cosign sign --key cosign.key -a build=release -a team=platform registry.example.test/app@sha256:<digest>
```

Verify with the public key; exit code 0 means at least one valid signature matched:

```console
$ cosign verify --key cosign.pub registry.example.test/app@sha256:<digest>
```

On success cosign prints the checks it performed to standard error, then the signed payloads as JSON on standard output.

Require the annotations to be present and equal, in addition to the signature:

```console
$ cosign verify --key cosign.pub -a build=release registry.example.test/app@sha256:<digest>
```

Recover the public key from a private key when `cosign.pub` has gone missing:

```console
$ cosign public-key --key cosign.key
```

Import an existing PEM-encoded RSA or EC private key, writing `import-cosign.key` and `import-cosign.pub`:

```console
$ cosign import-key-pair --key openssl.key
```

:::note
Key-based signatures are uploaded to the Rekor transparency log by default, the same as keyless ones. The log entry lets a verifier prove the signature existed at a point in time without trusting your clock. Signing Without a Log covers the alternative.
:::

### Where to Keep the Private Key

A key file on a build agent is the weakest option. Cosign accepts a key reference URI anywhere it accepts a path, so the private key can live in a key management service (KMS) that signs on request and never exports it. The same URI works for `generate-key-pair --kms`, `sign --key`, `verify --key` and `public-key --key`. Running Vault or OpenBao, including the transit engine that backs `hashivault://`, is covered in the [Secrets Management Field Manual](/docs/secrets/).

| Store | Key Reference |
| --- | --- |
| AWS KMS | `awskms://[ENDPOINT]/[ID/ALIAS/ARN]` |
| Google Cloud KMS | `gcpkms://projects/<project>/locations/<location>/keyRings/<ring>/cryptoKeys/<key>/versions/<version>` |
| Azure Key Vault | `azurekms://[VAULT_NAME][VAULT_URI]/[KEY]` |
| HashiCorp Vault transit | `hashivault://<key>` |
| OpenBao transit | `openbao://<key>` |
| Kubernetes Secret | `k8s://<namespace>/<secret>` |
| Environment variable | `env://<VAR>` |
| Hardware token (PIV) | `--sk` with `--slot signature` |

Create a key inside AWS KMS and print the public half (the private key never leaves the service):

```console
$ cosign generate-key-pair --kms awskms:///alias/cosign-release
```

Sign with the KMS key; the build agent needs permission to sign with that key, nothing more:

```console
$ cosign sign --key awskms:///alias/cosign-release registry.example.test/app@sha256:<digest>
```

Export the public key once so verifiers do not need cloud credentials:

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

## Keyless Signing With the Public Instance

Keyless signing replaces the private key you keep with an identity you prove. Cosign generates a throwaway key pair, obtains an OIDC token for you (a browser login, or the ambient token a CI runner already has), and sends the token and public key to Fulcio. Fulcio checks the token and issues a 10-minute certificate that binds the identity to the public key. Cosign signs, records the signature and certificate in Rekor, and discards the private key. Nothing long-lived exists to steal.

The public instance runs these services; cosign learns them from the signing configuration in the TUF trust root, so you never type them:

| Service | URL |
| --- | --- |
| Fulcio (CA) | `https://fulcio.sigstore.dev` |
| OIDC issuer for browser login | `https://oauth2.sigstore.dev/auth` |
| Rekor transparency log | `https://rekor.sigstore.dev` |
| Certificate transparency log | `https://ctfe.sigstore.dev/2022` |
| Timestamp authority | `https://timestamp.sigstore.dev/api/v1/timestamp` |
| TUF repository | `https://tuf-repo-cdn.sigstore.dev` |

Sign interactively; the browser opens for login and the signing identity becomes your email address:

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

Choose the ambient provider explicitly instead of letting cosign try them all (`spiffe`, `google`, `github-actions`, `filesystem`, `buildkite-agent`):

```console
$ cosign sign --oidc-provider github-actions --yes registry.example.test/app@sha256:<digest>
```

Use the device-code flow on a machine without a browser:

```console
$ cosign sign --fulcio-auth-flow device registry.example.test/app@sha256:<digest>
```

### What the Transparency Log Proves

Rekor is a Merkle tree log: each entry's hash feeds a tree whose root the log signs, so removing or changing an entry is detectable. When cosign records a signature, Rekor returns a signed timestamp and an inclusion proof. A verifier checks that the signature was logged while the Fulcio certificate was valid; that is what makes a 10-minute certificate usable years later.

The log proves that a given identity signed a given digest at a given time, publicly. It does not prove that the identity should have signed, that the account was not compromised during the token's lifetime, or that the artifact is safe. Sigstore's threat model says so: compromised OIDC accounts are out of scope, and detecting misuse depends on someone watching the log for their identity. If you sign with a human or workflow identity, run a monitor for it or accept that you will not notice misuse. `sigstore/rekor-monitor` is the reference tool and runs as a scheduled workflow.

Since 2025 the public instance also runs a tile-based Rekor v2 log, `log2025-1.rekor.sigstore.dev`, listed in the trust root beside the original. Signatures recorded there need a current verifier; When It Breaks covers the symptoms an old one shows.

## Verifying With Identity and Issuer

A keyless signature is only as useful as the identity check you run against it. Keyless verification pins an identity and the issuer that vouched for it, not a key, and cosign refuses to guess either one. Verification also checks the certificate against the Fulcio root, the log entry against Rekor's key, and the signed certificate timestamp against the certificate transparency log, all without a network round trip when the bundle carries the proofs.

Verify an image signed by a specific GitHub Actions workflow on a specific branch:

```console
$ cosign verify --certificate-identity "https://github.com/example-org/app/.github/workflows/release.yml@refs/heads/main" --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/app@sha256:<digest>
```

Accept any workflow in one repository that ran on a version tag, using Go RE2 syntax:

```console
$ cosign verify --certificate-identity-regexp '^https://github\.com/example-org/app/\.github/workflows/.*@refs/tags/v.*$' --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/app@sha256:<digest>
```

Verify an image a person signed with a browser login through a Google account; the issuer is the upstream account provider, not the Sigstore login page, and the identity is the email address:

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

The GitLab identity carries a double slash between the project path and the CI configuration path; it is intentional, and leaving one slash out fails the match. The GitHub identity is the `job_workflow_ref` claim, so a reusable workflow shows the reusable workflow's path and ref, not the caller's.

:::note
`--insecure-ignore-tlog` and `--insecure-ignore-sct` switch off the log and certificate transparency checks. They exist for signatures that were never logged, which Air-Gapped and Private Sigstore covers. In every other case a verification that needs them is telling you something.
:::

## Attestations and SBOMs

A signature says "this identity vouches for this digest". An *attestation* says "this identity states these facts about this digest": how it was built, what it contains, which vulnerabilities were checked. Cosign wraps your facts (the *predicate*) in an in-toto Statement whose subject is the image digest, signs the statement in a DSSE (Dead Simple Signing Envelope) envelope, and attaches it to the image like a signature. Verifiers check the signature and then the predicate.

Attach an SLSA v1 provenance document produced by your builder (SLSA is a framework for describing how an artifact was built):

```console
$ cosign attest --predicate provenance.json --type slsaprovenance1 registry.example.test/app@sha256:<digest>
```

Attach an SPDX JSON SBOM (software bill of materials), for example one generated by [Trivy](/docs/trivy/):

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

The `--type` names and the `predicateType` URIs they produce; `--type` also accepts a URI of your own:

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

Verify that a provenance attestation of that type exists and was signed by the expected workflow (`--type` must match, or cosign reports no attestations):

```console
$ cosign verify-attestation --type slsaprovenance1 --certificate-identity "https://github.com/example-org/app/.github/workflows/release.yml@refs/heads/main" --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/app@sha256:<digest>
```

Verify an SBOM attestation signed with a key:

```console
$ cosign verify-attestation --type spdxjson --key cosign.pub registry.example.test/app@sha256:<digest>
```

Evaluate the predicate against a CUE policy as part of verification, so a well-signed attestation with the wrong contents still fails (`--policy` also accepts Rego):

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

Extract the predicate from a verified attestation for your own tooling (the payload is base64 inside the DSSE envelope):

```console
$ cosign verify-attestation --type spdxjson --key cosign.pub registry.example.test/app@sha256:<digest> | jq -r '.payload' | base64 -d | jq '.predicate'
```

:::note
The older `cosign attach sbom`, which pushed an SBOM as a bare `.sbom` tag with no signature, is deprecated, and v3.1.1 deprecated the whole `attach` command family. Attest the SBOM instead, so a verifier can prove who produced it.
:::

## Signing Blobs and Files

Images are not the only thing worth signing: release tarballs, binaries, Helm charts and policy files need the same proof. For a file there is no registry to hold the signature, so cosign writes a bundle file and you ship the bundle beside the artifact. In v3 the bundle is the output form; the v2 `--output-signature` and `--output-certificate` flags, and `verify-blob --signature` and `--certificate`, are deprecated and planned for removal in v4.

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

Verify by key; the last line of output is `Verified OK`:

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

## Signing in CI

A pipeline is the natural keyless signer: the runner already holds an OIDC token that names the repository, workflow and ref, and that token becomes the identity in the certificate. Sign the digest the build produced, not the tag you pushed, and set `--yes` because nobody is there to accept the privacy prompt. The [Pipelines Field Manual](/docs/pipelines/) covers where signing fits in a release pipeline.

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
- `<3>` The build action outputs the pushed digest. Signing it avoids the race between push and sign that signing a tag would reopen.

Verify what that job signed, from anywhere:

```console
$ cosign verify --certificate-identity "https://github.com/example-org/app/.github/workflows/release.yml@refs/tags/v1.4.0" --certificate-oidc-issuer https://token.actions.githubusercontent.com ghcr.io/example-org/app@sha256:<digest>
```

### GitLab CI

GitLab mints the token through `id_tokens`; cosign reads it from `SIGSTORE_ID_TOKEN` when the audience is `sigstore`. The [GitLab Field Manual](/docs/gitlab/) covers the CI file itself.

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
- `<3>` `IMAGE_DIGEST` comes from the build job, as a dotenv artifact or a `docker buildx` output.

Verify an image a GitLab job signed; the identity is the instance URL, the project path, two slashes, the CI file path and the ref:

```console
$ cosign verify --certificate-identity "https://gitlab.example.test/platform/app//.gitlab-ci.yml@refs/heads/main" --certificate-oidc-issuer https://gitlab.example.test registry.example.test/app@sha256:<digest>
```

In either CI system, attach SLSA provenance in the same job with `cosign attest` as shown in Attestations and SBOMs, so consumers can gate on the builder rather than on the signature alone.

## Verifying in the Cluster

A signature nobody checks is decoration. Admission control is where verification becomes policy: the Kubernetes API server asks a webhook whether a pod's images carry acceptable signatures before the pod is scheduled. Two engines read cosign signatures: Sigstore's own policy-controller, deployed below, and Kyverno.

### Kyverno

Kyverno 1.20 verifies images with `ImageValidatingPolicy` (API group `policies.kyverno.io/v1`), a policy type written in CEL, the Common Expression Language. The older `ClusterPolicy` with `verifyImages` rules is deprecated and no longer executes in Kyverno 1.20, so convert any you find; the [Kyverno Field Manual](/docs/kyverno/) covers installing Kyverno, image verification policies, and migration in depth.

A minimal policy accepting one GitHub workflow identity:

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

Kyverno 1.20 reads cosign v3 signatures stored as bundles attached as OCI referrers, so this policy verifies images signed with cosign v3 defaults. Its release notes still show fixes for differences between cosign v2 and v3, so sign a test image with your cosign version and run it through your Kyverno version in `Audit` mode before you enforce. Match the `pods/ephemeralcontainers` subresource as well as `pods`, as this policy does: `kubectl debug` adds a debug container through that subresource, and a policy that matches only `pods` lets an unsigned image from any registry run.

## Deploy Policy-Controller

Policy-controller is a Sigstore project, and the piece of this manual's toolchain that actually runs: a Kubernetes admission webhook, so it runs only on Kubernetes and Docker Compose does not apply. It enforces `ClusterImagePolicy` resources on namespaces you opt in, resolves tags to digests, and rejects or warns per policy.

### On Kubernetes With Helm

Choose Helm; it is the only install path the project documents. The project publishes the official chart, [`sigstore/policy-controller` on Artifact Hub](https://artifacthub.io/packages/helm/sigstore/policy-controller).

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

Install the controller, pinned to the chart version this manual checked:

```console
$ helm install policy-controller -n cosign-system sigstore/policy-controller --version 0.10.8
```

Confirm the webhook deployment is ready:

```console
$ kubectl -n cosign-system get pods
```

Opt a namespace in. From then on, a pod there whose image matches no policy is rejected by default (the `no-match-policy` key in the `config-policy-controller` ConfigMap changes that to `warn` or `allow`), and a pod whose image matches a policy must satisfy it:

```console
$ kubectl label namespace production policy.sigstore.dev/include=true
```

A policy requiring images from your registry to be signed by a release workflow, reading v3 bundles:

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

A key-based authority for images a KMS key signs:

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

Watch what the webhook rejects while a policy is in `warn` mode:

```console
$ kubectl get events -n production --field-selector reason=FailedCreate
```

### On Kubernetes With Manifests

Skip plain manifests. Policy-controller ships no static manifest bundle with its releases; the Helm chart is the only path the project documents, because it also manages the webhook's TLS certificates.

### With Docker Compose

Skip Compose. Policy-controller is a Kubernetes admission webhook: the API server calls it over the cluster network as part of every matching Pod request, so it has no meaning outside a Kubernetes cluster.

This lab enforces one namespace with one authority. Before you rely on it, set `mode: warn` for the first rollout of any new policy, keep the signing key or the CI identity it trusts current as described above, and see the [Secrets manual](/docs/secrets/) for keeping a key-based authority's secret out of a values file in git.

## Air-Gapped and Private Sigstore

The public instance assumes the signer and the verifier can reach Fulcio, Rekor and the TUF CDN. Disconnected estates cannot, and some connected ones must not publish identities to a public log. You have three shapes, in rising order of effort. Moving the images themselves across the gap is covered in the [Zarf Field Manual](/docs/zarf/) and the [Harbor Field Manual](/docs/harbor/).

### Signing Without a Log

Sign with a key and skip Rekor. You keep offline verification and lose the time proof the log gives, so a stolen key can forge signatures that look old.

In v3, signing services come from a *signing configuration*. Create one that lists no services at all, so cosign signs with your key and contacts nothing:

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

Verify a bundle for a file that was never logged; the last line of output is `Verified OK`:

```console
$ cosign verify-blob --bundle release.tar.gz.sigstore.json --key cosign.pub --insecure-ignore-tlog release.tar.gz
```

The v2 form, `--tlog-upload=false`, is deprecated. On its own in v3 it fails with `--tlog-upload=false is not supported with --signing-config or --use-signing-config`; it works only beside the equally deprecated `--use-signing-config=false`.

### Carry the Trust Root and the Images Across

Sign on the connected side with the public instance, carry the images, their signatures and a copy of the trust root across the gap, and verify offline. The bundle already holds the inclusion proof, so verification needs no Rekor call. It does need the trust root to check the certificate and the log's key, and the trust root changes on the project's schedule, so refresh it on every transfer.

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

A private Sigstore is a certificate authority, a transparency log, a certificate transparency log, a timestamp authority, an OIDC issuer you already run (such as [Keycloak](/docs/keycloak/) or a cloud provider), and a TUF repository to distribute the keys of all of them. The `sigstore/scaffolding` project and its `scaffold` Helm chart stand the stack up on Kubernetes. The project describes itself as built for testing, so treat it as a starting point and plan the key ceremony, backups and monitoring yourself.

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

What you lose with a private stack: the public log's third-party monitors, so you must run your own; the ecosystem's default trust root, so every verifier needs yours; and the ability to verify public images and your own with the same configuration unless you merge roots. What you keep: keyless identities from your own issuer, short-lived certificates, and a tamper-evident log of every signature your estate makes.

:::note
The environment variables `SIGSTORE_ROOT_FILE`, `SIGSTORE_REKOR_PUBLIC_KEY` and `SIGSTORE_CT_LOG_PUBLIC_KEY_FILE` override individual keys out of band. The documentation calls them a last resort; prefer the trusted root file, which carries validity windows and survives key rotation.
:::

## Rotating and Revoking Keys

Every signing key eventually needs replacing, on schedule or after a leak. Cosign has no revocation list. Trust is whatever your verifiers are configured to accept, so rotation and revocation are changes to verifier configuration first and signing changes second. Old signatures stay in the registry and stay valid under the old key for as long as a verifier accepts that key.

Rotate a file or KMS key in this order: generate the new key, add its public half to every verifier beside the old one, switch signing to the new key, re-sign the images that must stay deployable, then remove the old public key from verifiers. Policy engines accept several keys per authority; the CLI checks one `--key` per call, so a script that verifies against each key is the laptop equivalent.

Generate the replacement under a distinct name:

```console
$ cosign generate-key-pair --output-key-prefix release-2026
```

Re-sign an image that must remain admissible under the new key; both signatures now coexist on the image:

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

When a key is compromised, the order changes. Remove the compromised public key from every verifier immediately, which blocks anything the attacker signs. Then search the transparency log for entries made with that key to learn what was signed and when, and re-sign the images you still trust. Rekor v1 answers key searches through `rekor-cli`:

```console
$ rekor-cli search --public-key cosign.pub --pki-format x509
```

Keyless identities have nothing to rotate. Revocation means changing the identity your verifiers accept: a renamed workflow file, a new branch or a new repository changes the certificate identity, and the regular expression in your policy decides whether old signatures still pass. For a compromised account, remove the identity from policy, review the log for signatures by that identity, and re-sign from a clean identity. Fulcio certificates expire in 10 minutes regardless, so an attacker who held a token has a short signing window and a permanent public record of using it.

## When It Breaks

### No Matching Signatures

Symptom: `cosign verify` exits non-zero with `no matching signatures` or `no signatures found`, for an image you know was signed.

Check what is attached, in both formats:

```console
$ cosign tree registry.example.test/app@sha256:<digest>
```

If nothing is listed, you are probably looking at a different digest than the one signed: a tag that moved, a platform image instead of the index, or a copy that lost its referrers (see Signature Missing After a Copy). If signatures are listed and the key or identity flags are right, check the client version. The cosign troubleshooting guide names `no signatures found` as the symptom of an old verifier meeting a signature that needs Rekor v2 support; upgrade the verifier.

Confirm the digest you resolved is the one the signer used:

```console
$ crane digest registry.example.test/app:1.4.0
```

For a key-based signature that was never logged, add `--insecure-ignore-tlog`; a missing log entry is reported as a failed verification, not as a missing signature.

### Certificate Identity Mismatch

Symptom: verification fails with `none of the expected identities matched what was in the certificate`.

Read the identity and issuer that are in the certificate rather than guessing:

```console
$ cosign verify --certificate-identity-regexp '.*' --certificate-oidc-issuer-regexp '.*' -o text registry.example.test/app@sha256:<digest>
```

Compare the printed subject and issuer with your flags. The usual culprits: `@refs/heads/main` versus `@refs/tags/v1.4.0`, a reusable workflow whose own path appears instead of the caller's, a renamed workflow file, a GitLab identity missing its double slash, or a browser login checked against `https://oauth2.sigstore.dev/auth` instead of the upstream provider such as `https://accounts.google.com`. Never ship the wildcard regular expression as the fix; it verifies that somebody signed, not who.

### Rekor Unreachable

Symptom: signing hangs or fails with HTTP or TLS errors against `rekor.sigstore.dev`; verification fails with a transparency log error on a signature that has no bundle.

Confirm the signer can reach the log at all:

```console
$ curl -fsS https://rekor.sigstore.dev/api/v1/log
```

If an egress proxy or firewall is the cause, the signer also needs Fulcio, the TUF CDN, the timestamp authority and the OIDC issuer; allow all of them or run the private stack. Signing depends on several services, and the project recommends retrying transient failures. Verification of v3 bundles does not call Rekor. If a verifier is calling the log, the signature is a legacy one without an embedded proof: re-sign with the bundle format, or carry the trust root and verify offline as described in Air-Gapped and Private Sigstore.

### Signature Missing After a Copy

Symptom: the image verifies in the source registry and fails with no signatures in the destination after a mirror or promotion.

Most copy tools move the manifest you name and nothing attached to it. Legacy signatures live under their own tag, bundles live as referrers, and `docker pull` and `docker push` carry neither. Check the destination:

```console
$ cosign tree registry.internal.test/app@sha256:<digest>
```

Copy with a tool that follows referrers; `oras cp` with `--recursive` copies the image and everything that points at it:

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

A copy does not change the digest, so the signature stays valid once it is beside the image again. `cosign copy` still exists in v3.x but is deprecated, so build new automation on `oras` or on `save` and `load`.

### Wrong Digest

Symptom: verification fails, the signature is present, and the payload's `docker-manifest-digest` does not match the digest you are verifying.

Print the digest each signature actually covers, with the claims check switched off so you can read the payload without accepting it:

```console
$ cosign verify --key cosign.pub --check-claims=false registry.example.test/app@sha256:<digest> | jq -r '.[].critical.image["docker-manifest-digest"]'
```

Two causes cover nearly every case. The signer signed a tag, and the tag now points at a rebuilt image: fix the pipeline to sign the digest the build output. Or the signer signed the multi-arch index and the verifier checks one platform's digest, or the reverse: sign with `--recursive` so the index and each platform image carry signatures, and verify the reference you deploy.

### Prompt Hangs in CI

Symptom: a keyless sign step sits forever, or fails with an error about reading from a terminal.

The privacy statement is waiting for a `y`. Pass `--yes` or set `COSIGN_YES=true`. If the step then fails to find a credential, the runner lacks `id-token: write` (GitHub) or the `id_tokens` block with `aud: sigstore` (GitLab).

### Timestamp Threshold Not Met

Symptom: `failed to verify timestamps: threshold not met for verified log entry integrated timestamps: 0 < 1`.

The signature carries an RFC 3161 timestamp (a time proof signed by a timestamp authority) or a Rekor v2 entry, and the verifier is too old to count it. Upgrade the verifier to a current v3 release; on a v2.6 verifier, add `--use-signed-timestamps`.

### Signing Without a Log Fails

Symptom: `--tlog-upload=false is not supported with --signing-config or --use-signing-config`.

A v2 script passed `--tlog-upload=false` to cosign v3. Create a signing configuration with no services and pass it with `--signing-config`, as shown in Signing Without a Log.

### Registry Rejects the Signature Push

Symptom: `cosign sign` fails pushing with a manifest or media type error on an older or minimal registry.

Fall back to Docker media types for the push:

```console
$ COSIGN_DOCKER_MEDIA_TYPES=1 cosign sign --key cosign.key registry.example.test/app@sha256:<digest>
```

If the registry rejects the referrer manifest specifically, write the legacy tag format instead (a deprecated flag, accepted through v3.x):

```console
$ cosign sign --key cosign.key --new-bundle-format=false registry.example.test/app@sha256:<digest>
```

### Stale or Broken Trust Root

Symptom: verification fails with TUF errors, expired metadata, or an unknown Fulcio or Rekor key after months without use.

Refresh the local TUF cache from the public repository:

```console
$ cosign initialize
```

If the cache itself is corrupt, remove it and initialize again; it is only a cache:

```console
$ rm -rf "$HOME/.sigstore/root"
```

On an air-gapped verifier, the fix is a newer `trusted_root.json` carried across, as described in Air-Gapped and Private Sigstore.

## Quick Reference

The commands this manual uses most, in the order a release meets them:

| Command | Purpose |
| --- | --- |
| `cosign version` | Print the CLI version |
| `cosign initialize` | Refresh the TUF trust root cache |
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
| `cosign download signature <image@digest>` | Dump raw signatures |
| `cosign download attestation <image@digest>` | Dump raw attestations |
| `cosign save --dir <dir> <image@digest>` | Save image plus signatures to disk |
| `cosign load --dir <dir> <image:tag>` | Push a saved image plus signatures |
| `cosign clean --type <kind> <image@digest>` | Delete attached artifacts (destructive) |
| `cosign signing-config create ...` | Describe signing services, or none |
| `cosign trusted-root create ...` | Describe private verification material |
| `cosign env` | List environment variables cosign reads |
| `helm install policy-controller -n cosign-system sigstore/policy-controller --version 0.10.8` | Deploy the admission webhook |
| `kubectl label namespace <ns> policy.sigstore.dev/include=true` | Opt a namespace into enforcement |

Environment variables you reach for:

| Variable | Effect |
| --- | --- |
| `COSIGN_YES=true` | Accept the privacy prompt everywhere |
| `COSIGN_PASSWORD` | Passphrase for an encrypted private key |
| `COSIGN_REPOSITORY` | Store signatures in another repository |
| `SIGSTORE_ID_TOKEN` | OIDC token for keyless signing in CI |
| `COSIGN_DOCKER_MEDIA_TYPES=1` | Legacy media types for old registries |

## Sources

- [Sigstore documentation](https://docs.sigstore.dev) (signing, verification and the Sigstore services, read 2026-12-09)
- [cosign CLI reference at v3.1.6](https://github.com/sigstore/cosign/tree/v3.1.6/doc) (generated reference for every subcommand and flag)
- [cosign README at v3.1.6](https://github.com/sigstore/cosign/blob/v3.1.6/README.md) (supported releases, storage layout, registry support, troubleshooting entries)
- [cosign releases](https://github.com/sigstore/cosign/releases) and [CHANGELOG](https://github.com/sigstore/cosign/blob/v3.1.6/CHANGELOG.md) (v3.0.0 defaults; v3.0.5, v3.1.1 and v3.1.2 deprecations; v3.1.4 `create-from-container`; v3.1.6 advisories; v2.6.6)
- [cosign signature specification](https://github.com/sigstore/cosign/blob/v3.1.6/specs/SIGNATURE_SPEC.md) (legacy tag layout and the simple signing payload)
- [Sigstore threat model](https://docs.sigstore.dev/about/threat-model/) (what the transparency log proves and what it does not)
- [Verification cheat sheet](https://docs.sigstore.dev/quickstart/verification-cheat-sheet/) (issuer and identity values per provider)
- [Sigstore root-signing repository](https://github.com/sigstore/root-signing/tree/main/targets) (`trusted_root.json` and `signing_config.v0.2.json`: public instance service URLs and the Rekor v2 log)
- [sigstore/sigstore KMS providers](https://github.com/sigstore/sigstore/tree/main/pkg/signature/kms) (`hashivault://` and `openbao://` key references)
- [cosign-installer](https://github.com/sigstore/cosign-installer) (GitHub Action, v4.1.4)
- [GitLab signing examples](https://docs.gitlab.com/ci/yaml/signing_examples/) (GitLab keyless signing)
- [policy-controller documentation](https://docs.sigstore.dev/policy-controller/overview/) and [API types](https://github.com/sigstore/policy-controller/blob/main/docs/api-types/index.md) (namespace opt-in, `no-match-policy`, `signatureFormat`, `mode`)
- [`sigstore/policy-controller` on Artifact Hub](https://artifacthub.io/packages/helm/sigstore/policy-controller) (the official chart, current and past versions)
- [Kyverno ImageValidatingPolicy](https://kyverno.io/docs/policy-types/image-validating-policy/) (attestor fields, `keyless.trustedRoot`)
- [sigstore/scaffolding](https://github.com/sigstore/scaffolding) (private Sigstore stack)
