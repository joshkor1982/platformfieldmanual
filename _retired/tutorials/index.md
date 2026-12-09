---
title: Tutorials
description: Start-to-finish builds with prerequisites, numbered steps, verification at each stage, and a clear statement of what you end up with.
sidebar:
  order: 0
---

Each tutorial is a complete build you can run on hardware you own, written the way a runbook
should be: prerequisites stated up front, one command per step with its own lead-in,
verification at every stage so a failure is caught where it happened, and a closing section
that says exactly what you now have.

Commands use documented flags only, checked against the official documentation of each tool.
Addresses are samples from private ranges; substitute your own. Where a tutorial has an
airgap variant, it is called out inline, because the disconnected case is this site's home
ground.

## The builds

| Tutorial | What you build |
|---|---|
| [Three-Node k3s with MetalLB](/tutorials/k3s-cluster-metallb/) | An HA Kubernetes cluster on your own metal, with real load-balanced services |
| [Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/) | One signed tarball that deploys a whole application with the Wi-Fi off |
| [Containers as Systemd Services](/tutorials/podman-quadlet-services/) | Podman containers under systemd with Quadlet: boot-ordered, logged, restartable |
| [A WireGuard Mesh for a Small Fleet](/tutorials/wireguard-mesh/) | A flat, encrypted overlay connecting a handful of nodes across networks |
| [GitOps from Zero with Flux](/tutorials/flux-gitops/) | A cluster that deploys from Git and erases manual drift on a timer |
| [Signed Artifacts with Cosign](/tutorials/cosign-signed-artifacts/) | A signing chain from first key to verified deploy, with the offline case covered |

## The order that compounds

The tutorials stand alone, but they are sequenced: containers under systemd teach the
single-node posture, the WireGuard mesh connects the fleet, k3s gives you the multi-node
substrate, Flux makes deployment declarative, and Zarf plus cosign carry all of it across a
gap with proof. Read [The Edge Platform Guide](/guides/edge-platform-guide/) for how the
pieces assemble into one platform.
