---
title: The Manual
description: How the Platform Field Manual is organized and how to read it in the field.
---

Five domains, written to the same standard: dense, scannable, and biased toward what you
actually do when deployed forward.

## The five sections

| Section | What it covers |
|---|---|
| [Platform Engineering](/manual/platform-engineering/) | Internal platforms, Kubernetes, IaC, GitOps, observability, secrets/PKI, **edge & air-gapped delivery**, SRE, supply chain |
| [Systems Engineering](/manual/systems-engineering/) | Lifecycle, requirements, architecture, MBSE, interfaces/ICDs, V&V, trade studies, risk, acquisition |
| [Data Engineering](/manual/data-engineering/) | Modeling, storage internals, batch & stream, pipelines, formats, warehouses/lakehouses, CDC, edge/real-time |
| [Software Engineering](/manual/software-engineering/) | Design & architecture, algorithms, Rust & Go, concurrency, distributed systems, testing, systems programming |
| [Tactical Data Links](/manual/tactical-data-links/) | Link 16/11/22, JREAP, VMF, CoT, ASTERIX, TAK, Protobuf, IFF, track fusion, crypto/TRANSEC |

## How to read a page

Each manual page is built the same way so you can move fast:

1. **What it is** — one or two lines. No preamble.
2. **The essentials** — the condensed core: the terms, the decisions, the numbers.
3. **Field notes** — the gotchas, failure modes, and hard-won lessons. Read these first when
   something is on fire.
4. **See also** — links across sections (the value compounds where domains connect).

## DDIL is the default assumption

Denied, Degraded, Intermittent, Limited-bandwidth. If a technique needs the cloud, a package
registry, or a CA to be reachable, that dependency is called out explicitly and an offline
path is given wherever one exists.

:::note[Living document]
The manual is filled in continuously and marked for maturity — 🟢 solid, 🟡 in progress,
🔴 outline. Sections without a marker are being written.
:::
