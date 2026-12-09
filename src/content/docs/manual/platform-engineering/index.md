---
title: Platform Engineering
description: Internal platforms, Kubernetes, IaC, GitOps, observability, edge & air-gapped delivery, SRE.
maturity: in-progress
sidebar:
  order: 0
---

Building and running the substrate other engineers deploy onto, with a hard bias toward the
**sovereign, disconnected, tactical edge**: no cloud, no public registries, intermittent WAN,
constrained hardware, real accreditation.

## In this section

- **[Edge & air-gapped platforms](/manual/platform-engineering/edge-airgapped/)**: the home
  turf: DDIL constraints, k3s, offline mirrors, portable bundles, disconnected GitOps 🟢
- **[Building a mesh](/manual/platform-engineering/building-a-mesh/)**: overlay networking
  for fleets: NAT traversal, MTU, a hand-built WireGuard mesh, control planes compared,
  centralized vs decentralized, and the lockout lesson 🟢
- Fundamentals: platform-as-a-product, the platform team's job _(in progress)_
- Kubernetes: control plane, scheduling, controllers, operators _(in progress)_
- Containers & OCI: namespaces/cgroups, image/runtime specs _(in progress)_
- CI/CD: pipelines, runners, artifact promotion _(in progress)_
- Infrastructure as Code: Terraform/OpenTofu, state, drift _(in progress)_
- GitOps: Argo/Flux, reconciliation, air-gap sync _(in progress)_
- Networking & service mesh: CNI, Cilium/eBPF, mTLS _(in progress)_
- Observability: metrics/logs/traces, OpenTelemetry _(in progress)_
- Secrets & PKI: Vault, cert-manager, SPIFFE/SPIRE _(in progress)_
- Supply-chain security: SLSA, SBOM, cosign, offline verification _(in progress)_
- SRE: SLO/SLI, error budgets, incident response _(in progress)_

:::note
Pages are distilled from a larger private set of working notes and marked for maturity
(🟢 solid · 🟡 in progress · 🔴 outline).
:::
