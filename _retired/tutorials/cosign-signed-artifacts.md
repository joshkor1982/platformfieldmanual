---
title: Signed Artifacts with Cosign
description: A signing chain from first key to verified deploy, covering images, files, and the fully offline case.
sidebar:
  order: 6
  badge: { text: 'solid', variant: 'success' }
---

A checksum beside a file catches a truncated download. It does not catch a hostile one,
because whoever replaced the file can replace the checksum. Integrity is not authenticity.
Cosign gives you authenticity: a signature over the artifact that only your key can produce
and anyone with your public key can verify, including on a network that reaches nothing.

This build signs a container image and a plain file, verifies both, and then does it the way
a disconnected estate must: no transparency log, no online services, trust carried by a key
you distributed out-of-band. Flags verified against the cosign CLI reference.

## Prerequisites

- The `cosign` binary installed (releases on the sigstore project; macOS has a brew formula).
- A container registry you can push to, and an image in it. The examples use
  `registry.example.test/app:1.4.2`; substitute your own.
- `crane` or `skopeo` for digest resolution (cosign can also print digests, but you want one
  of these in your kit anyway).

A note on the two modes before we start. Cosign's default, keyless mode binds signatures to
an OIDC identity using online services (an identity issuer, a transparency log). It is the
right answer for connected CI, because there is no private key to steal. This tutorial
teaches the key-based mode instead, because a disconnected estate cannot reach those
services, and a key you can escrow and distribute offline is the mode that works there.

## Step 1: Generate the keypair

Generate a password-protected keypair:

```sh
cosign generate-key-pair
```

You get `cosign.key` (private, encrypted) and `cosign.pub` (public). Two rules, both learned
the expensive way somewhere: the private key is the highest-privilege credential in a
delivery system, because it installs software on every machine that trusts it, so store it
like CA material. And distribute `cosign.pub` out-of-band from the artifacts it verifies,
never from the same server, or an attacker who owns the server signs their own malware.

## Step 2: Resolve the digest, because you sign digests

Resolve what the tag currently points at:

```sh
crane digest registry.example.test/app:1.4.2
```

Tags are mutable pointers; the digest is the artifact. Signing a tag means signing whatever
the tag happens to reference during the signing call, which is a race, and the cosign
documentation itself tells you to sign the digest so you sign what you think you are signing.

## Step 3: Sign the image

Sign by digest with your key:

```sh
cosign sign --key cosign.key registry.example.test/app@sha256:<digest>
```

The signature is stored in the registry alongside the image. For a signature that must never
depend on public infrastructure, skip the transparency log upload explicitly:

```sh
cosign sign --key cosign.key --tlog-upload=false registry.example.test/app@sha256:<digest>
```

## Step 4: Verify, the way a consumer verifies

Verify with the public key:

```sh
cosign verify --key cosign.pub registry.example.test/app@sha256:<digest>
```

If you signed with `--tlog-upload=false`, tell verification not to expect a log entry:

```sh
cosign verify --key cosign.pub --insecure-ignore-tlog=true registry.example.test/app@sha256:<digest>
```

The flag's name is honest: you are opting out of the public transparency log's protection
because your trust model is a private key you control plus a public key you distributed
out-of-band. On a disconnected estate that is not a downgrade; it is the design. Read the
output: it states what was verified (the signature, against your key) so you know exactly
what claim you are standing on.

Now prove the negative, because a verifier you have never seen fail is not a verifier. Ask
for verification against a key that did not sign it, or a digest you did not sign, and watch
it refuse. A gate that cannot say no is decoration.

## Step 5: Sign files, not just images

Estates ship more than images: bundles, configs, installers. Sign a file into a portable
bundle that carries everything verification needs:

```sh
cosign sign-blob --key cosign.key --bundle app-config.tar.gz.bundle app-config.tar.gz
```

Verify it from just the file, the bundle, and the public key, which works on a machine with
no network at all:

```sh
cosign verify-blob --key cosign.pub --bundle app-config.tar.gz.bundle app-config.tar.gz
```

For a multi-file release, sign a manifest instead of each artifact: one signature over a
checksum list covers the whole release, and a plain hash check then establishes any file in
it. Fewer signatures, same guarantee.

## Step 6: Wire it into the deploy

A signature nobody checks at install time is theater. Put the verify command in the deploy
path itself, before anything is loaded or applied, and make its failure stop the deploy. The
discipline that matters: refuse rather than degrade. If the verification tool is missing on
the target, the install must stop and say so, not silently fall back to a checksum; give the
operator an explicit, logged override instead, so the decision to proceed unverified is in
someone's command history. Zarf packages carry exactly this chain built in; see
[Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/).

## What you now have

A keypair with a custody story, images signed by digest, files signed with portable bundles,
verification that works with zero network, a rehearsed failure case, and a deploy path that
refuses unsigned software out loud. When your pipeline lives in connected CI, revisit keyless
signing: the same commands, no key to guard, and the signature binds to the workflow identity
instead. The verification habit you built here transfers unchanged.
