---
title: What Offline-Ready Needs to Prove
description: What an offline-ready package has to prove, applied to a small disconnected-delivery exercise.
---

**Start here if:** your service works with internet access and you want to understand what
must travel with it when the connection disappears. Read the concepts before choosing tools.

**Source review:** 14 November 2026. This is an educational synthesis of public documentation
and proposed exercises, not a report of any one vendor's deployment or a benchmark.

## 1. Installation is only one test

Mature air-gap packaging standards call for testing installation, startup, and core
user workflows without internet access. That is a stronger requirement than having an image
cached on the machine. The same guidance includes shipping configuration and dependency
documentation with the package.
[Source: Zarf documentation on package creation and air-gap testing](https://docs.zarf.dev/).

**Our takeaway:** draw the dependencies of one useful user action. Include identity, DNS,
trust material, storage, and the actual data source. Mark which ones must be local and which
operations should refuse when a dependency is unavailable.

## 2. Name the release you intend to install

Bundle formats built on Zarf combine packages with environment configuration in a declarative artifact.
The documented package order matters. The bundle guidance also recommends keeping bundles
scoped to related functionality rather than putting an entire environment into one artifact.
[Source: Zarf documentation](https://docs.zarf.dev/).

**Our takeaway:** be able to identify both the software and its configuration. Decide what
changes together and what should be independently recoverable. A single large package is
not automatically a simpler release.

## 3. Keep packaging and convergence separate

Packaging answers what artifacts and configuration arrive. Convergence answers how a node
moves toward an approved state, and what it reports afterward. Neither word by itself tells
you what happens during a partition, an expired signature, or a failed data migration.

This is an architectural distinction, not a claim about a particular fleet product. A
package can be carried by removable media, delivered from a local registry, or used by an
existing deployment mechanism. Identify the authority to activate it separately.

## A small exercise

Use a disposable lab with a recovery path. Do not cut the only access path to a remote host.

| Stage | Record | Success means |
|---|---|---|
| Prepare | Artifact versions, configuration, dependencies, expected useful operation | Another reader can identify what you intend to run |
| Install disconnected | Which network paths are unavailable and which remain local | The install needs no undeclared external dependency |
| Restart | Service startup and the useful operation after restart | Cached process state was not hiding a missing dependency |
| Use | One real workflow, including identity and data access where applicable | A user can accomplish the intended task |
| Recover | The supported restore or rollback procedure, including data compatibility | Recovery is observed, not assumed from a successful deploy |

These are proposed checks. Passing them is evidence for this workload and environment,
not a universal certification of offline operation.

## Keep the result useful

Write down the expected outcome, actual outcome, environment, versions, and evidence. If an
AI assistant helps interpret failures, give it that record and ask for alternative causes.
Keep secrets out of prompts and verify any proposed change in the lab.

Next: [Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/), or return to
[Your first platform](/learn/first-platform/). The linked tutorial has its own prerequisites;
this page does not replace them.
