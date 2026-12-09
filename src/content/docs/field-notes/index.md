---
title: Field Notes
description: Distilled lessons from the field, one page per domain, each lesson as symptom, cause, and fix.
sidebar:
  order: 0
---

Every note on these pages cost somebody hours, usually at night, usually with a mission
waiting on the fix. They are recorded here so they cost you minutes instead.

The format is fixed, because the format is the point:

- **Symptom.** What you actually see at the terminal, not what is wrong.
- **Cause.** The mechanism underneath, in one or two sentences.
- **Fix.** What to do, including the command where one exists.

Read the symptom lines first. When something is on fire, you are pattern-matching against
symptoms, not browsing causes.

## The pages

| Page | Covers |
|---|---|
| [Platform](/field-notes/platform/) | Services on the box: SQLite and write-ahead logs, health checks, container lifecycle, stateful restarts |
| [Networking](/field-notes/networking/) | Links, routes, firewalls, meshes, and the lies they tell |
| [Delivery](/field-notes/delivery/) | Provisioning, deploys, secrets, CI gates, and flags that ship |
| [Debugging](/field-notes/debugging/) | The discipline of finding out what is actually happening |
| [Mesh](/field-notes/mesh/) | Overlay meshes, coordinators, relays, and keeping a way back in |

## Provenance, and what was changed

These lessons come from real incidents on real systems: edge appliances, sensor estates at
disconnected ranges, fleets of nodes behind WireGuard meshes, and single-board computers in
places with bad power. Identifying details are removed or replaced with neutral composites.
Addresses are sampled from RFC 1918 or 100.64.0.0/10, and hosts look like
`node-01.example.test`. The mechanisms are untouched, because the mechanism is what
transfers.

Some of the best lessons are also written up at full length on the [Blog](/blog/), with the
mechanism, the diagnosis, and the design change that prevents a repeat. A terse note tells you
what to do. A post shows you why the wrong theory is so tempting.
