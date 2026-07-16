---
title: Edge & Air-Gapped Platforms
description: Running Kubernetes platforms with no cloud, no public registries, intermittent WAN, and real accreditation.
sidebar:
  order: 1
  badge: { text: 'solid', variant: 'success' }
---

Running a real platform where there is **no cloud, no public registry, no ACME, and the WAN
comes and goes.** Everything else in platform engineering gets re-derived under these
constraints. Get this right and the platform is deployable to the field; get it wrong and it
only works at a desk.

## What it is

**DDIL** — Denied, Degraded, Intermittent, Limited-bandwidth. The edge spectrum runs from a
near-edge site with a fat pipe to a tactical node on Starlink that drops for minutes at a
time. The design rule: **assume the link is down and make the steady state work anyway.**
Connectivity is a bonus, never a dependency.

## The essentials

### Lightweight Kubernetes
- **k3s** — single binary, `kine`-backed (SQLite) or embedded etcd, tiny footprint. The default
  choice for a single site. RKE2 if you need the hardened/FIPS posture.
- **Single-node vs 3-node HA.** On constrained hardware, a well-backed-up single node often
  beats a fragile 3-node quorum that browns out on power loss. Decide by *what actually fails
  at this site* — power, not the control plane, is usually the enemy.
- **Immutable OS** (Talos, Flatcar) removes a whole class of drift. Talos has no shell — good
  for accreditation, a change of reflex for operators.

### The air-gap problem is a mirroring problem
Everything that normally comes from the internet must be pre-staged inside the enclave:
- **Images** → a private registry (Harbor, Zot) or the k3s embedded mirror + **Spegel** for
  in-cluster P2P image sharing. Copy with `skopeo` / `crane` / `oras`. **Pin by digest, never
  by tag** — tags are mutable and you cannot re-pull to check.
- **OS packages, language deps, Helm charts, Terraform providers, Ansible collections** — each
  is its own offline mirror. The one you forget is the one that stops the deploy.
- **Portable delivery bundles** — package images + charts + manifests + config into one signed
  artifact, move it across the boundary, deploy it in one shot. `oras` for OCI-artifact
  packaging; `docker save`/`load` for raw images. Create-on-connected-side → move → deploy.

### Offline GitOps
- Argo CD / Flux reconcile from a **local Git or OCI mirror** inside the enclave, not from
  GitHub. Flux `OCIRepository` pulling from the site registry works well.
- The payoff: **last-known-good desired state persists through a WAN outage** and the cluster
  self-heals with no console access. On reconnect it catches up.

### Crossing the boundary
- Moving bundles up a classification level: one-way transfer (data diode), sneakernet, or a
  cross-domain solution (CDS). **Verify signatures at the boundary before ingest** — cosign
  with a *mirrored* key (key-based, not keyless: Fulcio/Rekor need the internet).

### Security & accreditation
- Hardening: DISA STIGs, CIS Benchmarks, FIPS-validated crypto modules.
- **RMF → ATO**, and **cATO** (continuous ATO) if you can get the pipeline evidence flowing.
  SBOM + provenance are accreditation artifacts, not just hygiene.
- At rest: LUKS full-disk, `dropbear` in initramfs for remote unlock over the mesh, measured
  boot / TPM where the hardware supports it.

## Field notes

:::danger[The gotchas that cost hours]
- **Jumbo frames will silently eat you.** MTU 9000/9216 on some NICs (seen on Dell 25G) kills
  large TCP payloads between nodes while small packets sail through — so ping works, `kubectl`
  works, and image pulls hang forever. When "big transfers hang but the link looks up," **drop
  to MTU 1500** before you debug anything at L2 or the CNI.
- **iDRAC/Redfish virtual media drops on reboot.** Mounting an ISO over Redfish to provision a
  Dell will detach mid-install on the first reboot. **Use PXE + netboot GRUB instead** — it
  survives the reboot cycle. Don't burn an afternoon on the virtual-media path.
- **A NIC that negotiates 10 Mbps is a cable, not a config.** A Cadence GEM / Pi `macb` link
  that comes up at 10 Mbps with a pile of `rx_resource_errors` is almost always a bad cable.
  **Swap the cable before** you touch the bridge, VLAN, or driver.
- **The mesh outage looks like an app crash.** When a multicast/pub-sub stream goes quiet,
  the consumer reports "the sensor crashed" / "the radar died." Check the transport (mesh,
  multicast group, relay) *before* you believe the application-level symptom.
- **`latest` in an air-gap is a trap.** If you mirrored `:latest` you have no idea what you
  actually have and cannot reproduce it. Digest-pin everything at mirror time.
:::

:::tip[Doctrine]
The test of an air-gap platform is simple: **pull the WAN and see what breaks.** If enrollment,
deploys, DNS, cert renewal, or observability stop, you have a hidden internet dependency to
kill. The only acceptable casualty of a full disconnect is public-CA cert *renewal* — and even
that buys you ~90 days.
:::

## See also

- [Secrets & PKI](/manual/platform-engineering/) — offline CA, cert-manager without ACME
- [Supply-chain security](/manual/platform-engineering/) — SBOM, cosign, offline verification
- [Systems Engineering · Interfaces & ICDs](/manual/systems-engineering/) — the seams that
  break under partition
- [Data Engineering](/manual/data-engineering/) — pub/sub and store-and-forward at the edge
