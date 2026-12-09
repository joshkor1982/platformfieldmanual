---
title: Guides
description: The evergreen guidance for platform engineers at the tactical edge, from the five disciplines to tutorials, the toolkit, field notes, and the long reads.
sidebar:
  order: 0
  label: Overview
---

The [Blog](/blog/) argues individual choices. Guides are the evergreen material underneath
them: reference pages you return to, builds you can run on hardware you own, and the terse
records of what breaks in the field. Everything here assumes the DDIL case (denied, degraded,
intermittent, or limited networks) and constrained hardware, with or without Kubernetes.

## What is in Guides

| Section | Use it to |
|---|---|
| [The Five Disciplines](/manual/) | Understand a subject: platform, systems, data, and software engineering, plus tactical data links |
| [Tutorials](/tutorials/) | Build something start to finish, with verification at every stage |
| [Toolkit](/toolkit/) | Decide whether a tool earns its place, with a one-line verdict per tool |
| [Field Notes](/field-notes/) | Match a symptom in the middle of an incident: symptom, cause, and fix |
| [The Edge Platform Guide](/guides/edge-platform-guide/) | Read the whole platform in one sitting, from substrate to promotion |

## Good starting points

- **Deciding on the substrate:** [Platform Engineering](/manual/platform-engineering/) and
  [Edge and Air-Gapped Platforms](/manual/platform-engineering/edge-airgapped/), then the
  builds in [Containers as Systemd Services](/tutorials/podman-quadlet-services/) and
  [Three-Node k3s with MetalLB](/tutorials/k3s-cluster-metallb/).
- **Moving data:** [Choosing a Transport](/manual/data-engineering/choosing-a-transport/) and
  the field guides for Zenoh, MQTT, NATS, and Kafka under
  [Data Engineering](/manual/data-engineering/).
- **Connecting sites:** [Building a Mesh](/manual/platform-engineering/building-a-mesh/) and
  [A WireGuard Mesh for a Small Fleet](/tutorials/wireguard-mesh/).
- **Crossing an airgap:** [Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/)
  and [Signed Artifacts with Cosign](/tutorials/cosign-signed-artifacts/).

## The long reads

Long reads assemble the reference pages and tutorials into one coherent argument, written to
be shared whole. Each opens with a terms table, because a guide that assumes its own jargon
has already lost the reader it was written for.

| Guide | What it assembles |
|---|---|
| [The Edge Platform Guide](/guides/edge-platform-guide/) | The whole platform: substrate, delivery, convergence, mesh, observability, and promotion, for an estate the internet cannot reach |
