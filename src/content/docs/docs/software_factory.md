---
title: "Software Factory Field Manual"
description: "What a software factory is, the stations every one needs, and the technology that staffs each function: source, CI, scan and SBOM, signing, registry, GitOps delivery, packaging, runtime, observability, policy and identity. Build it one station at a time, and know which field manual covers each."
sidebar:
  label: "Software Factory"
  order: 6
---

Download the [Software Factory PDF](/field-manuals/software_factory.pdf) for offline use, the [EPUB](/field-manuals/epub/software_factory.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#software-factory-field-manual).

## About This Manual

A software factory is the standardized, automated system that turns a code change into a running, trusted workload, the same way every time. This manual is the map: what the factory is made of, which function each part performs, and the technology that staffs it. It does not re-teach each tool; it shows how they fit, and points you to the field manual for each.

Read it when you design delivery for an organization, check an existing toolchain for gaps, or explain to a leader how the parts connect.

## What a Software Factory Is

Two ideas get confused, so separate them. A **golden path** takes one change from commit to signed artifact, deployment and verification; the [Golden Path to Production Field Manual](/docs/golden_path/) follows that sequence. A **software factory** supplies the shared tools, policies and operating practices that make the path repeatable across teams: the stations, the technology at each, and the rules that run across all of them.

A factory has two planes. The **build plane** makes a trustworthy artifact: it takes source, builds it, scans it, signs it, and stores it. The **run plane** delivers that exact artifact and watches it: it pulls the signed artifact, packages it for the target, runs it, and observes it. Between them is one hand-off that defines the whole factory: the run plane deploys the artifact the build plane signed, by its digest, and nothing else. Across both planes run two shared services, policy and identity, that every station obeys.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/software_factory-light.svg" alt="A software factory as a line that snakes through two planes. The build plane runs left to right across the top: Source with Git, CI build with Tekton, Scan and SBOM with Trivy, Sign with Cosign, and Registry with Harbor. The line drops down at the right, promoting the signed artifact by its digest. The run plane runs right to left across the bottom: Deliver with Argo CD, Package with Zarf, Runtime with Kubernetes, and Observe with Prometheus. A shared band runs beneath both: Policy with Kyverno and Identity with Keycloak." width="860" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/software_factory-dark.svg" alt="" aria-hidden="true" width="860" height="376" loading="lazy" />
  <figcaption>The line snakes through two planes. The build plane makes a signed artifact, the run plane delivers and watches it, and the only hand-off is a promotion by digest. Policy and identity run across every station. Each box names one technology; the table below lists the alternatives.</figcaption>
</figure>

## The Stations, and What Staffs Each

Every factory needs these functions. The technology column gives common, open choices; the right column is the field manual that covers it. You do not need all of them on day one; see [Build It One Station at a Time](#build-it-one-station-at-a-time).

| Function | What it does | Technology | Field manual |
|---|---|---|---|
| Source | Version control on a trunk, pull requests, reviews | Git, Gitea, GitLab | [git](/docs/git/), [gitlab](/docs/gitlab/) |
| CI build | Build once, run tests, produce one artifact | GitHub Actions, Tekton, GitLab CI | [pipelines](/docs/pipelines/) |
| Scan and SBOM | Find known vulnerabilities, list what is inside | Trivy, Grype, Syft | [trivy](/docs/trivy/) |
| Sign and attest | Authenticate the signer and bind the artifact digest; attach build claims for verification | Cosign, Sigstore | [cosign](/docs/cosign/) |
| Registry | Store immutable artifacts, addressable by digest | Harbor, GHCR, Zot | [harbor](/docs/harbor/) |
| Deliver | Reconcile the cluster to Git, by digest | Argo CD, Flux | [argocd](/docs/argocd/), [flux](/docs/flux/) |
| Package | Carry the artifact to a target, including air gaps | Zarf, UDS | [zarf](/docs/zarf/), [uds](/docs/uds/) |
| Runtime | Schedule and run the workloads | Kubernetes, RKE2, k3s | [kubernetes](/docs/kubernetes/) |
| Observe | Metrics, logs and traces, and alerts on them | Prometheus, Grafana, OpenTelemetry | [prometheus](/docs/prometheus/), [opentelemetry](/docs/opentelemetry/) |
| Policy | Admit only what meets the rules, at the cluster | Kyverno, OPA Gatekeeper | [kyverno](/docs/kyverno/), [opa](/docs/opa/) |
| Identity | Who and what is allowed, for people and workloads | Keycloak, SPIRE | [keycloak](/docs/keycloak/), [spire](/docs/spire/) |
| Compliance | State controls as code and prove them | Lula, OSCAL | [lula](/docs/lula/), [compliance](/docs/compliance/) |

## The Build Plane Makes a Trustworthy Artifact

The build plane's job is to turn source into one artifact you can trust, and to attach the evidence that proves it. In order: a change lands on the trunk through a pull request; CI builds it once and runs the tests; a scanner checks it for known vulnerabilities and a tool writes a software bill of materials, the list of everything inside; the artifact is signed and the scan and build facts are attached as attestations; and the signed artifact lands in the registry, named by its content digest, not a mutable tag.

The output is not just a container. It is a container plus a signature plus a bill of materials plus a provenance statement, all addressable by one digest. That bundle is what the run plane is allowed to deploy, and nothing that lacks it gets through.

## The Run Plane Delivers and Watches It

The run plane never builds. It pulls the exact signed artifact the build plane produced and gets it running. A GitOps controller reconciles the cluster to what Git says should be deployed, by digest. A packaging step carries the artifact and its dependencies to the target, which matters most when the target is disconnected and nothing can be pulled live. The runtime schedules the workload. Observability then watches it: metrics, logs and traces, with alerts tied to real user symptoms, so you learn a bad deploy from production and not from a dashboard nobody reads.

The hand-off between the planes is the whole security story in one sentence: the run plane deploys the artifact the build plane signed, verified by digest at admission, or it deploys nothing.

## Policy and Identity Run Across Every Station

Two services are not stations on the line; they run underneath all of it. **Policy** is the admission control that enforces the rules the factory promises: no unsigned image runs, no container runs as root, every workload has limits. It is the gate that makes the signature mean something, because a signature nobody checks is decoration. **Identity** answers who and what is allowed, for the humans pushing code and the workloads talking to each other, so that access is granted to a proven identity and not a shared secret. A factory without these two has stations that produce evidence nobody enforces.

## The People and the Culture

A software factory is not a pile of tools; it is a product with a team that runs it and teams that use it, and the culture decides whether it works. The best toolchain fails if nobody adopts it, and a modest one succeeds if the organization is built to run it.

Think of three kinds of team. A **platform team** builds and runs the factory as a product, with a roadmap, support, and users it treats as customers. **Stream-aligned teams** build the actual software and use the factory to ship it. **Enabling teams** help a stream-aligned team adopt the factory, then step away. The factory is the paved road the platform team offers; the stream-aligned teams are the traffic. The [Software Teams Field Manual](/docs/software_teams/) covers these shapes, and the [Platform Engineering Field Manual](/docs/platform_engineering/) covers running the platform as a product.

Four cultural commitments make the factory real.

- **Make the paved road the path teams choose.** Make the standard path easy enough that teams pick it when they could route around it. Measure adoption and investigate every workaround, because each one shows where the path costs more than it gives. Where the organization mandates a control or a delivery path, state that requirement separately, and give teams a supported exception process.
- **Security is built in, not bolted on.** The scan, the signature and the policy gate live inside the line, not in a review board at the end. Security is a property every station carries, and a shared responsibility, not a team that says no after the work is done. A gate that only ever appears at the finish is theater, and people learn to route around it.
- **Shared ownership, small batches, and trust.** Trunk-based development, daily integration and deploy-on-green only work when teams trust each other not to break the main line, and own what they ship into production. That trust is a cultural asset you build with blameless postmortems and small, reversible changes, not a tool you install.
- **Guardrails buy autonomy.** Policy and compliance as code are not there to slow teams down; they are what lets you give a team freedom within a frame. When the rules are enforced automatically, a team can move fast without asking permission, because the factory already refuses the dangerous move. Autonomy and control stop being opposites.

One law to keep in view: an organization ships software shaped like its own communication. If three disconnected groups own source, security and operations, the factory will have three disconnected planes and a hand-off problem at every seam. Design the teams on purpose, or the org chart will design the factory for you.

## Build It One Station at a Time

You do not stand up eleven tools in a quarter, and you should not try. Build the factory in the order that each station protects the next.

1. **Source and CI build.** Trunk-based development and a pipeline that builds once and tests. Without this, nothing else has anything trustworthy to act on.
2. **Registry and GitOps delivery.** Store the artifact by digest and deploy it by reconciling Git. Now you have a repeatable path to production.
3. **Scan, SBOM, sign and attest.** Attach the evidence. Now the artifact carries proof, not just bytes.
4. **Policy.** Enforce the evidence at admission. Now the proof is required, not optional. Without admission enforcement, signatures alone do not prevent an unsigned artifact from being deployed.
5. **Observability.** See what the factory ships once it is running.
6. **Packaging, identity and compliance** as your targets, your users and your auditors demand them.

Each step is usable on its own, and each makes the next one worth more. A factory that stops after step 2 still delivers; it just delivers without proof.

## When It Breaks

### The Factory Signs Artifacts Nobody Verifies

You have a build plane producing signatures and no policy enforcing them at admission. Add the admission gate ([kyverno](/docs/kyverno/)); until a cluster refuses an unsigned or unknown-identity image, the signing station is decoration.

### Every Team Built a Different Factory

The point of a factory is one standard path, not one per team. Offer it as a paved road teams want to use, not eleven tools they each wire up differently; the [Platform Engineering Field Manual](/docs/platform_engineering/) covers running it as a product.

### It Works in the Data Center and Falls Apart at the Edge

The run plane assumed it could pull live from the internet. Add the packaging station ([zarf](/docs/zarf/), [uds](/docs/uds/)) so the artifact and its dependencies travel as one unit into a disconnected target.

### Compliance Is a Document, Not a Control

The factory enforces nothing the auditor asked for. State the controls as code and let the policy station prove them ([lula](/docs/lula/), [compliance](/docs/compliance/)), so an audit reads the factory instead of a spreadsheet.

### The Platform Team Became a Ticket Queue

A factory run as a gatekeeper, where teams file requests and wait, is slower than the manual process it replaced and nobody chooses it. Run it as a product with self-service and support, not a service desk; a factory people route around is not a factory. See [The People and the Culture](#the-people-and-the-culture).

## Quick Reference

| You need to | Station | Start with |
|---|---|---|
| Get changes integrated safely | Source + CI build | [pipelines](/docs/pipelines/) |
| Make the artifact trustworthy | Scan, SBOM, sign | [trivy](/docs/trivy/), [cosign](/docs/cosign/) |
| Store it so it cannot change | Registry | [harbor](/docs/harbor/) |
| Deploy the same bytes everywhere | Deliver (GitOps) | [argocd](/docs/argocd/) |
| Carry it into an air gap | Package | [zarf](/docs/zarf/), [uds](/docs/uds/) |
| Run and watch it | Runtime + Observe | [kubernetes](/docs/kubernetes/), [prometheus](/docs/prometheus/) |
| Make the proof mandatory | Policy | [kyverno](/docs/kyverno/) |
| Control who and what is allowed | Identity | [keycloak](/docs/keycloak/), [spire](/docs/spire/) |
| Run the whole thing as a product | The factory | [platform_engineering](/docs/platform_engineering/) |

## Sources

- The [Golden Path to Production Field Manual](/docs/golden_path/) for the single pipeline that runs one change through this factory, and the [Platform Engineering Field Manual](/docs/platform_engineering/) for running the factory as a product.
- The [DORA research program](https://dora.dev/) for the delivery and reliability outcomes a factory is built to improve.
- The [SLSA framework](https://slsa.dev/) for the supply-chain evidence the build plane attaches, and [Sigstore](https://www.sigstore.dev/) for the signing underneath it.
- [SLSA: verifying artifacts](https://slsa.dev/spec/v1.2/verifying-artifacts) for why a signature identifies the signer while provenance checks the builder and its inputs.
- Each station's own field manual, linked in the table above, for the technology that staffs it.
