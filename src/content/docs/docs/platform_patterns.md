---
title: "Platform Patterns and Anti-Patterns Field Manual"
description: "Recognize the common platform anti-patterns by their symptoms, pick the pattern that replaces each one, and find the manual section that teaches it in depth."
sidebar:
  label: "Patterns and Anti-Patterns"
  order: 4
---

Download the [Platform Patterns and Anti-Patterns PDF](/field-manuals/platform_patterns.pdf) for offline use, the [EPUB](/field-manuals/epub/platform_patterns.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#platform-patterns-and-anti-patterns-field-manual).

## About This Manual

This manual is a quick-reference catalog. Each card names one platform pattern (a practice that works) or one anti-pattern (a common practice that causes harm), says how to recognize it, and links to the manual section that teaches it in depth. It does not re-teach those ideas: [the Platform Engineering manual](/docs/platform_engineering/) owns the principles, and each card links to its implementation manual.

It is for engineers who design, review or repair a shared platform. If you are reviewing a design, go to [Use This Catalog in a Design Review](#use-this-catalog-in-a-design-review). The cards cite the CNCF Platforms White Paper v1.0 and the CNCF Platform Engineering Maturity Model v1.0 (CNCF is the Cloud Native Computing Foundation), OpenGitOps v1.0.0, and SLSA v1.2 (Supply-chain Levels for Software Artifacts). Every source was checked against its published page on 2026-12-13.

## Background and Motivation

Most platform failures are not new. The same mistakes appear in many organizations, and each one starts with a good intention: a team wants control, speed, safety or a modern tool. The principles that prevent them are spread across many manuals in this library. This catalog puts them in one place, in one shape, so you can match what you see today to a known name and a known fix in a few minutes.

## Pattern and Anti-Pattern Definitions

A pattern is a proven answer to a problem that keeps coming back. An anti-pattern is an answer that looks reasonable and makes the problem worse. For example, "promote the same image digest from test to production" is a pattern; "rebuild the image for each environment" is the anti-pattern it replaces.

Every pattern card has five parts: **Problem**, **Pattern** (what to do), **Why it works**, **When not to use it**, and **Learn more**. Every anti-pattern card has four: **Symptoms you will notice**, **Why it happens**, **The fix**, and **The pattern to use instead**. Cards are grouped into eight categories: Product and Team, Delivery, Architecture and Layering, Configuration, Operations and Reliability, Security, Data and State, and Choosing Technology.

The figure follows one symptom through both kinds of card, from the anti-pattern it reveals to the pattern that replaces it.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/platform_patterns-light.svg" alt="How to use the catalog, with one worked example. You notice a symptom: staging and production show different image digests for the same commit. 1: the symptom matches the anti-pattern card Rebuilding per Environment, which explains why it happens. 2: the card gives the fix: build once, record the digest and promote it. 3: the card names the pattern that replaces it, Build Once, Promote the Same Digest. 4: you check that pattern card's When not to use it line against your own situation. 5: its Learn more link takes you to the manual section that teaches you to build it." width="760" height="272" loading="lazy" />
  <img class="fig-d" src="/diagrams/platform_patterns-dark.svg" alt="" aria-hidden="true" width="760" height="272" loading="lazy" />
  <figcaption>You enter the catalog through a symptom, not a card name. Before you adopt the pattern, read its When not to use it line.</figcaption>
</figure>

## Index of Every Card

If something hurts now, scan the anti-pattern cards for the symptom you see, then follow the link to the pattern. Otherwise, find a card by name or category. Each name links to its card.

**Patterns**

| Card | In one line | Category |
| --- | --- | --- |
| [Thinnest Viable Platform](#thinnest-viable-platform) | Start small; grow by reported problems | Product and Team |
| [Platform as a Product](#platform-as-a-product) | Users have a choice; earn it | Product and Team |
| [Shared Responsibility Boundary](#shared-responsibility-boundary) | Write down who owns what | Product and Team |
| [Two People Can Maintain Every Part](#two-people-can-maintain-every-part) | No part depends on one expert | Product and Team |
| [Ask Senior Engineers to Break the Design](#ask-senior-engineers-to-break-the-design) | Attack the design before you build | Product and Team |
| [Golden Path With an Escape Hatch](#golden-path-with-an-escape-hatch) | Easiest route, documented way out | Delivery |
| [Build Once, Promote the Same Digest](#build-once-promote-the-same-digest) | Ship exactly what you tested | Delivery |
| [GitOps Pull With No Cluster Credentials in CI](#gitops-pull-with-no-cluster-credentials-in-ci) | The cluster pulls; CI holds no keys | Delivery |
| [Disposable Environment Before Production](#disposable-environment-before-production) | One command builds a test copy | Delivery |
| [Signed Packages for Disconnected Sites](#signed-packages-for-disconnected-sites) | Local Git and registry; signed updates | Delivery |
| [Expand and Contract](#expand-and-contract) | Add new, move users, remove old | Architecture and Layering |
| [Mechanism Separate From Policy](#mechanism-separate-from-policy) | Code says how; data says what | Architecture and Layering |
| [Operators Only Where Needed](#operators-only-where-needed) | Controllers only for operations charts cannot express | Architecture and Layering |
| [Design From Who Dials Whom](#design-from-who-dials-whom) | Map real connections first | Architecture and Layering |
| [Sites That Keep Working Alone](#sites-that-keep-working-alone) | A link failure degrades, not stops | Architecture and Layering |
| [Compatibility Contract Between Client and Service](#compatibility-contract-between-client-and-service) | State which versions work together | Architecture and Layering |
| [Small, Versioned Values](#small-versioned-values) | Few, validated settings per environment | Configuration |
| [Config in Git, Delivered at Deploy Time](#config-in-git-delivered-at-deploy-time) | Config apart from code, reviewed | Configuration |
| [One Owner per Resource](#one-owner-per-resource) | One tool writes each resource | Configuration |
| [Declarative Convergence](#declarative-convergence) | Declare the end state; a loop keeps it | Configuration |
| [Guided Setup With a Doctor Command](#guided-setup-with-a-doctor-command) | Choose from a list; check yourself | Configuration |
| [Generated Files Checked in CI](#generated-files-checked-in-ci) | Hand edits to output fail the build | Configuration |
| [Cattle, Not Pets: Immutable Nodes](#cattle-not-pets-immutable-nodes) | Replace machines; never hand-repair | Operations and Reliability |
| [Error Budgets Set Priorities](#error-budgets-set-priorities) | The budget decides features or reliability | Operations and Reliability |
| [SLOs From User Journeys](#slos-from-user-journeys) | Measure what users try to do | Operations and Reliability |
| [Least Privilege and Short-Lived Credentials](#least-privilege-and-short-lived-credentials) | Narrow access that expires | Security |
| [One Identity Source Decides Access](#one-identity-source-decides-access) | One authoritative user store | Security |
| [Two-Person Rule for Security Releases](#two-person-rule-for-security-releases) | Authors cannot approve alone | Security |
| [One Writer per Data Store](#one-writer-per-data-store) | One writer per table, file or topic | Data and State |
| [Tested Restores](#tested-restores) | Proof is a timed restore | Data and State |
| [Choose by Evidence and Write It Down](#choose-by-evidence-and-write-it-down) | Name the problem; record the choice | Choosing Technology |
| [Boring Technology](#boring-technology) | Prefer known failure modes | Choosing Technology |

**Anti-patterns**

| Card | In one line | Category |
| --- | --- | --- |
| [The Platform Nobody Asked For](#the-platform-nobody-asked-for) | Built before anyone needed it | Product and Team |
| [Built for Its Operators](#built-for-its-operators) | Easy to run, hard to use | Product and Team |
| [The Platform Team Owns Everyone's Application](#the-platform-team-owns-everyones-application) | Platform takes over app decisions | Product and Team |
| [The System Only One Engineer Understands](#the-system-only-one-engineer-understands) | One departure stops the system | Product and Team |
| [The Golden Cage](#the-golden-cage) | A golden path nobody may leave | Delivery |
| [Platform as a Service Ticket](#platform-as-a-service-ticket) | Every change waits in a queue | Delivery |
| [Rebuilding per Environment](#rebuilding-per-environment) | Production runs an untested build | Delivery |
| [Mutable Tags Like `latest`](#mutable-tags-like-latest) | One name, different images | Delivery |
| [CI With Cluster-Admin](#ci-with-cluster-admin) | The pipeline can change anything | Delivery |
| [Only a Production Environment](#only-a-production-environment) | Every test touches real users | Delivery |
| [The Big-Bang Migration](#the-big-bang-migration) | Everything moves on one date | Architecture and Layering |
| [Moving Logic Before the Callers Move](#moving-logic-before-the-callers-move) | Old clients call a retired path | Architecture and Layering |
| [An Operator for Everything](#an-operator-for-everything) | Controllers where a manifest works | Architecture and Layering |
| [Version Skew With No Contract](#version-skew-with-no-contract) | Client and service drift apart | Architecture and Layering |
| [One Cluster Stretched Across Sites](#one-cluster-stretched-across-sites) | A link drop stops healthy sites | Architecture and Layering |
| [Helm Values Sprawl](#helm-values-sprawl) | Values files nobody can review | Configuration |
| [Two Tools Fighting Over a Resource](#two-tools-fighting-over-a-resource) | A setting flips on every run | Configuration |
| [One-Shot Scripts](#one-shot-scripts) | Steps that cannot be rerun | Configuration |
| [Config Edited by Hand in Production](#config-edited-by-hand-in-production) | Live config matches no file | Configuration |
| [Snowflake Servers and Clusters](#snowflake-servers-and-clusters) | Hand-built, impossible to rebuild | Operations and Reliability |
| [Alerts With No Action](#alerts-with-no-action) | Pages people learn to ignore | Operations and Reliability |
| [Measuring What Is Easy](#measuring-what-is-easy) | Green dashboards, angry users | Operations and Reliability |
| [Long-Lived Shared Secrets](#long-lived-shared-secrets) | One password, many systems, years | Security |
| [Several Identity Stores With No Sync](#several-identity-stores-with-no-sync) | Nobody knows which store decides | Security |
| [Two Writers to One Store](#two-writers-to-one-store) | Hidden coupling through shared data | Data and State |
| [Backups Nobody Has Restored](#backups-nobody-has-restored) | Backup succeeds, restore fails | Data and State |
| [Resume-Driven Development](#resume-driven-development) | A tool chosen because it is new | Choosing Technology |
| [Kubernetes Everywhere](#kubernetes-everywhere) | One answer for every size | Choosing Technology |
| [A New Tool per Team](#a-new-tool-per-team) | Five tools for one job | Choosing Technology |

## Patterns: Product and Team

These patterns decide what the platform is for and whom it serves. Get them wrong and good engineering elsewhere still produces a platform nobody uses.

### Thinnest Viable Platform

**Problem.** Teams need help to deliver, and nobody knows yet which help matters most.

**Pattern.** Build the smallest set of capabilities that measurably speeds up users, sometimes only a wiki page and a pipeline template. Grow by reported problems, not planned features.

**Why it works.** Every capability costs attention to run and upgrade. A small platform costs little and shows what users need.

**When not to use it.** When a regulation requires a capability from day one, build it even if no team asked.

**Learn more.** [Start With the Thinnest Viable Platform](/docs/platform_engineering/#start-with-the-thinnest-viable-platform).

### Platform as a Product

**Problem.** The platform team ships capabilities, and nobody can tell whether they help.

**Pattern.** Treat users as customers with a choice. Map and time their journeys, measure adoption, and fix the slowest step first.

**Why it works.** A platform's value is the cost it removes from other teams. Product habits measure that value instead of assuming it.

**When not to use it.** When the platform team and its users are the same few people.

**Learn more.** [Platform as a Product](/docs/platform_engineering/#platform-as-a-product).

### Shared Responsibility Boundary

**Problem.** Each side assumes the other handles the work in between, and outages start there.

**Pattern.** Write down what the platform guarantees (patched nodes, renewed certificates, signed artifacts) and what application teams own (correctness, data schema, dependencies, and their SLO target, the service level objective users feel).

**Why it works.** "I thought you did that" becomes a document you can check before the incident.

**When not to use it.** Never leave it unwritten. Keep it short.

**Learn more.** [The Shared Responsibility Boundary](/docs/platform_engineering/#the-shared-responsibility-boundary).

### Two People Can Maintain Every Part

**Problem.** Part of the system exists only in one engineer's head.

**Pattern.** Split the system into modules along clear interfaces. Pair on each module until a second person can change, deploy and restore it, and have someone other than the author test each runbook.

**Why it works.** A narrow interface limits what a new maintainer must learn. Pairing transfers what no document holds.

**When not to use it.** A throwaway prototype with a written end date.

**Learn more.** [Exit Cost and the Maintenance Tail](/docs/platform_engineering/#exit-cost-and-the-maintenance-tail) and [Daily Pair Programming Practices](/docs/software_teams/#daily-pair-programming-practices).

### Ask Senior Engineers to Break the Design

**Problem.** A design looks complete to its authors, and its gaps appear in production.

**Pattern.** Before you build, ask experienced engineers to break the written design: a link drops, a disk fills, a key leaks, load doubles. Record each attack and its answer in the design.

**Why it works.** Authors test the cases they thought of. Attackers find the rest while a fix is still an edit.

**When not to use it.** Small changes that are easy to reverse.

**Learn more.** [Write the Decision Down](/docs/need_kubernetes/#write-the-decision-down).

## Patterns: Delivery

These patterns cover how a change travels from a commit to running software, at connected and disconnected sites.

### Golden Path With an Escape Hatch

**Problem.** Every team builds its own pipeline, or every team waits for the platform team.

**Pattern.** Offer a supported route (the golden path) for common jobs, with security checks built in. Give templates a few declarative options and an escape hatch: a documented way to add custom steps that never skips a required check.

**Why it works.** Teams choose the fastest route, and each exit shows you a gap.

**When not to use it.** With one or two delivering teams, a shared template is enough.

**Learn more.** [Golden Paths, Not Mandates](/docs/platform_engineering/#golden-paths-not-mandates) and [the Golden Path manual](/docs/golden_path/).

### Build Once, Promote the Same Digest

**Problem.** The software in production is not the software that was tested.

**Pattern.** Build each commit once, deploy by image digest (the content hash, `sha256:...`), and promote that digest through every environment. Keep environment differences in configuration.

**Why it works.** The content behind a digest cannot change. Build provenance, a record of how the artifact was built, identifies it by digest, and signatures attach to that digest. Signed, verified provenance adds evidence about who produced the artifact; the digest alone does not establish that trust.

**When not to use it.** Do not skip it for any deployable artifact.

**Learn more.** [Stage 2: Build Once](/docs/golden_path/#stage-2-build-once) and [Stage 8: Promote the Same Digest to Staging and Production](/docs/golden_path/#stage-8-promote-the-same-digest-to-staging-and-production).

### GitOps Pull With No Cluster Credentials in CI

**Problem.** The pipeline holds a credential that can change anything in the cluster.

**Pattern.** CI (continuous integration, the system that builds and tests each change) builds and publishes, then commits the new digest to an environment repository. An agent in the cluster, such as Argo CD or Flux, pulls and applies it.

**Why it works.** The credential never leaves the cluster, Git records every change, and the agent repairs drift. This meets the four OpenGitOps principles: declarative, versioned and immutable, pulled automatically, continuously reconciled.

**When not to use it.** A single host with no cluster.

**Learn more.** [Stage 7: Deploy to Dev Through GitOps](/docs/golden_path/#stage-7-deploy-to-dev-through-gitops).

### Disposable Environment Before Production

**Problem.** There is nowhere safe to try a change.

**Pattern.** Build a development environment from the same declarations as production, with synthetic data, that one command creates and another destroys.

**Why it works.** A broken disposable environment costs a rebuild, and frequent rebuilds prove the declarations are complete.

**When not to use it.** Never skip it. If full scale costs too much, make it smaller, not different.

**Learn more.** [Keep Environments From Drifting](/docs/golden_path/#keep-environments-from-drifting).

### Signed Packages for Disconnected Sites

**Problem.** A site with no reliable link cannot pull updates when it needs them.

**Pattern.** Run a Git server and registry at each site, so the site can deploy with no outside link (island mode). Carry updates in as signed packages and verify them at the site against a trust root (the keys you trust) delivered in advance. Push local changes upstream when the link returns.

**Why it works.** The site never waits for the network, and the signature proves origin offline.

**When not to use it.** Sites with a reliable link; use a local cache instead.

**Learn more.** [Carry the Path Across an Air Gap](/docs/golden_path/#carry-the-path-across-an-air-gap) and [Sign and Verify Packages](/docs/zarf/#sign-and-verify-packages).

## Patterns: Architecture and Layering

These patterns decide how parts depend on each other, and so how far a fault or a change can spread.

### Expand and Contract

**Problem.** You must replace a system, interface or schema that others depend on.

**Pattern.** Expand: add the new path beside the old. Migrate: move users one at a time and count who still uses the old path. Contract: remove it at zero. For whole systems this is the strangler fig pattern, named after a plant that grows around a tree until it replaces it.

**Why it works.** Every step is small and reversible.

**When not to use it.** When old and new cannot run together, plan a cutover with a tested rollback.

**Learn more.** [Consolidate Existing Tools by Expand and Contract](/docs/platform_engineering/#consolidate-existing-tools-by-expand-and-contract) and [Start Simple and Grow by Adding](/docs/platform_engineering/#start-simple-and-grow-by-adding).

### Mechanism Separate From Policy

**Problem.** Every rule change needs a code change.

**Pattern.** Keep mechanism (how: an admission controller, a deploy role) apart from policy (what: the rules, inventory, per-site values). Review policy as data.

**Why it works.** You test the mechanism once and reuse it for many policies.

**When not to use it.** A one-off task with one fixed rule.

**Learn more.** [Separate Mechanism From Policy](/docs/platform_engineering/#separate-mechanism-from-policy).

### Operators Only Where Needed

**Problem.** A stateful system needs backups, failover and upgrades that manifests cannot express.

**Pattern.** Prefer standard workloads and charts when they express the lifecycle you need. Adopt an operator (a controller plus a custom resource that encodes how to run one application), preferably one the project maintains, for specific recurring operations such as a stateful system's backups and failover, when that automation is worth the operator's maintenance and permissions.

**Why it works.** The operator runs the steps a skilled human would, the same way every time.

**When not to use it.** When a Deployment, chart or manifest already covers every recurring operation, which is common for stateless services. Some stateless systems still need rollout, certificate or topology coordination that an operator automates.

**Learn more.** [An Operator Made Day 1 Easy and Day 2 Hard](/docs/cncf_landscape/#an-operator-made-day-1-easy-and-day-2-hard).

### Design From Who Dials Whom

**Problem.** A design assumes connections the network does not allow.

**Pattern.** Before designing an integration, list every real connection: which side opens it, the port, the protocol, and each firewall it crosses. Prefer connections that a protected site opens outbound, and send data out the same way it comes in.

**Why it works.** Firewalls and NAT (network address translation) decide who can start a connection. A design built on the real list needs no inbound opening at a site you cannot reach.

**When not to use it.** Never skip it; on a flat lab network it takes minutes.

**Learn more.** [Sockets and Listeners](/docs/networking/#sockets-and-listeners) and [Firewalls](/docs/networking/#firewalls).

### Sites That Keep Working Alone

**Problem.** A link failure between sites stops work at healthy sites.

**Pattern.** Give each site a self-contained stack that needs no quorum (majority vote) across sites. Cross-site features pause during a split and catch up afterward.

**Why it works.** The wide-area link is a failure domain. A site that does not depend on it runs on its last known good state.

**When not to use it.** Data that must be strongly consistent across sites at every moment. Keep that data small.

**Learn more.** [Sites, Network Splits and Quorum](/docs/need_kubernetes/#sites-network-splits-and-quorum) and [The Dependency Direction Rule](/docs/platform_engineering/#the-dependency-direction-rule).

### Compatibility Contract Between Client and Service

**Problem.** A client tool and its service upgrade on different days.

**Pattern.** Publish a skew policy: which client versions work with which service versions. The client checks the service version at start and stops with a clear message outside the policy. For example, `kubectl` is supported within one minor version of the Kubernetes API server.

**Why it works.** A mismatch shows up as one clear error, not as wrong results.

**When not to use it.** Client and service that always ship as one artifact.

**Learn more.** [Clean Interfaces](/docs/platform_engineering/#clean-interfaces) and [Contract Tests Check That Your Mocks Match the Real Service](/docs/testing/#contract-tests-check-that-your-mocks-match-the-real-service).

## Patterns: Configuration

These patterns keep configuration readable, reviewed and owned, so the running system matches the files.

### Small, Versioned Values

**Problem.** Per-environment settings grow until nobody can review them.

**Pattern.** Keep per-environment values to what really differs: replicas, resources, hostnames, the digest. Put the rest in chart defaults, validate with a schema, and version chart and values together.

**Why it works.** A short diff is reviewable, and a schema can reject a misspelled key when it disallows unexpected properties: set `additionalProperties: false` at the object levels you mean to close, mark required fields, and test with a misspelled-key fixture.

**When not to use it.** None. A chart that needs many settings per environment needs splitting.

**Learn more.** [Validate Values With a JSON Schema](/docs/helm/#validate-values-with-a-json-schema).

### Config in Git, Delivered at Deploy Time

**Problem.** One build must run in several environments, and config changes need review.

**Pattern.** Keep configuration apart from code, as the Twelve-Factor App describes. Store non-secret config in Git and deliver it at deploy time as environment variables or mounted files. Keep secrets in a secret store, delivered as mounted files where possible.

**Why it works.** One build serves every environment, and Git records every change.

**When not to use it.** Values a system generates for itself, such as a node's own keys.

**Learn more.** [Choose a Delivery Pattern](/docs/secrets/#choose-a-delivery-pattern).

### One Owner per Resource

**Problem.** Several tools touch the same infrastructure.

**Pattern.** Give each resource exactly one owning tool; others only read it. Hand-offs pass data, never ownership. When a controller owns one field, such as replicas set by an autoscaler, drop that field from your declaration.

**Why it works.** One writer means no fight, and Kubernetes server-side apply reports a conflict instead of a silent revert.

**When not to use it.** None.

**Learn more.** [One Owner per Resource](/docs/automation_layer/#one-owner-per-resource).

### Declarative Convergence

**Problem.** Systems drift, and the scripts that changed them cannot be rerun safely.

**Pattern.** Declare the end state in one place and let a reconcile loop observe, compare and act. Make each action idempotent (twice equals once). The loop repairs runtime faults; a human approves declaration changes after reading the diff.

**Why it works.** A rerun is the recovery, and a scheduled dry run detects drift.

**When not to use it.** One-time data migrations and side effects; write those as resumable, recorded steps.

**Learn more.** [Declarative Convergence](/docs/platform_engineering/#declarative-convergence) and [Drift: Detect, Then Decide Who Acts](/docs/platform_engineering/#drift-detect-then-decide-who-acts).

### Guided Setup With a Doctor Command

**Problem.** Operators at a site must edit config files they do not understand.

**Pattern.** Ship a setup command that discovers what is on the network, offers choices from a list with safe defaults, and writes the config an expert would. Ship a doctor command that checks the result and names the next command for each problem.

**Why it works.** People choose from what exists instead of typing from memory.

**When not to use it.** Engineers who manage many sites from Git; give them the declarations.

**Learn more.** [Six Habits Every Platform Engineer Needs](/docs/platform_engineering/#six-habits-every-platform-engineer-needs).

### Generated Files Checked in CI

**Problem.** Generated files drift when someone edits the output by hand.

**Pattern.** Give the generator a check mode that regenerates in memory and fails on any difference from the committed files. Make it a required CI check.

**Why it works.** "Regenerate after you change the source" enforces itself.

**When not to use it.** Output you never commit.

**Learn more.** [Step 1: Make the Wrong Thing Impossible](/docs/executable_standards/#step-1-make-the-wrong-thing-impossible).

## Patterns: Operations and Reliability

These patterns decide how the platform runs day to day and how the team chooses between new work and reliability. [The SRE (site reliability engineering) manual](/docs/sre/) owns the reliability vocabulary and math.

### Cattle, Not Pets: Immutable Nodes

**Problem.** Machines change by hand until nobody can rebuild them.

**Pattern.** Treat machines as cattle, not pets: interchangeable units you replace, not individual machines you repair one by one. Build every node from a versioned image, change it by replacing it, and keep data on storage that outlives the node.

**Why it works.** Every node matches its source, so a bad node is a replacement, not an investigation.

**When not to use it.** A single stateful host with no spare capacity; add capacity first.

**Learn more.** [Stateful Services Need an Availability Mechanism](/docs/platform_engineering/#stateful-services-need-an-availability-mechanism) and [Leave Room to Recover From a Node Failure](/docs/capacity_math/#leave-room-to-recover-from-a-node-failure).

### Error Budgets Set Priorities

**Problem.** Feature work and reliability work compete, and the person who argues hardest decides.

**Pattern.** Set an SLO (service level objective, such as 99.9 percent of requests succeed). The gap to 100 percent is the error budget. While budget remains, ship; when it is spent, shift to reliability. Write this policy before you need it.

**Why it works.** A number agreed in advance makes the decision.

**When not to use it.** Services with too little traffic for the number to mean anything.

**Learn more.** [Start From an SLO Target](/docs/platform_engineering/#start-from-an-slo-target).

### SLOs From User Journeys

**Problem.** The team measures what the system exposes, not what users experience.

**Pattern.** List user journeys, such as "sign in" or "upload a file," and measure their success and speed as close to the user as you can.

**Why it works.** The measure turns red when users are hurt, and only then.

**When not to use it.** A first SLO may start from existing metrics; move it closer to the user later.

**Learn more.** [Define SLIs and SLOs](/docs/observability/#define-slis-and-slos).

## Patterns: Security

These patterns limit what one stolen credential, one forgotten account or one rushed release can do.

### Least Privilege and Short-Lived Credentials

**Problem.** A leaked credential can do everything, for years.

**Pattern.** Give each workload and person its own identity with only the permissions it needs. Prefer credentials that expire in minutes or hours, such as workload tokens and OIDC (OpenID Connect) logins from CI. Rotate the rest, and at once on suspected compromise.

**Why it works.** A short lifetime limits how long a stolen credential can be used, and narrow permissions limit what it can do in that window. Misuse inside the window still needs detection and containment.

**When not to use it.** Break-glass access (the locked, audited emergency path); store it offline and audit each use.

**Learn more.** [Give Each Workload a Minimal Service Account](/docs/kubernetes_security/#give-each-workload-a-minimal-service-account) and [Rotate a Credential Without an Outage](/docs/secrets/#rotate-a-credential-without-an-outage).

### One Identity Source Decides Access

**Problem.** Users live in several stores, and removal in one leaves access in another.

**Pattern.** Choose one authoritative identity provider. Other systems trust it through federation (OIDC, or SAML, the Security Assertion Markup Language) or a one-way copy. Grant access to groups, not individuals.

**Why it works.** One source makes removal consistent. Each integration must still propagate the removal and revoke or expire its own sessions and tokens, so test deprovisioning across every relying service and record the longest time access remains.

**When not to use it.** Break-glass accounts that must work when the provider is down; keep them few and audited.

**Learn more.** [Log In Through an Identity Provider With OIDC](/docs/kubernetes_security/#log-in-through-an-identity-provider-with-oidc).

### Two-Person Rule for Security Releases

**Problem.** One person can change and release security-sensitive code alone.

**Pattern.** Require a second trusted person to approve changes to security-sensitive paths and every security release. Enforce it in the repository host with required code owner review. SLSA asks for the same two-party review at its highest source level.

**Why it works.** A mistake or a stolen account must get past two people.

**When not to use it.** A team of one; use a delay and a public notice instead.

**Learn more.** [Protect the Rules With CODEOWNERS](/docs/executable_standards/#protect-the-rules-with-codeowners).

## Patterns: Data and State

These patterns protect the part of the platform you cannot rebuild from Git: the data.

### One Writer per Data Store

**Problem.** Two components write the same table, file or topic, and a change in one breaks the other.

**Pattern.** Give every store exactly one writer. Others read, or ask the writer through its interface.

**Why it works.** The writer owns the schema and can change it by expand and contract.

**When not to use it.** Event streams with many producers still need one schema owner.

**Learn more.** [Clean Interfaces](/docs/platform_engineering/#clean-interfaces).

### Tested Restores

**Problem.** You have backups and no proof they restore.

**Pattern.** Restore on a schedule into an isolated instance, start the service, use it, and record the time and data loss. Back up the whole recovery unit, including keys.

**Why it works.** A completed backup proves only that bytes were written.

**When not to use it.** None.

**Learn more.** [A Backup Counts Only After a Restore](/docs/backup_recovery/#a-backup-counts-only-after-a-restore).

## Patterns: Choosing Technology

These patterns decide what enters the platform at all. Every tool you add, you upgrade, secure and debug for years.

### Choose by Evidence and Write It Down

**Problem.** Technology choices are argued from preference, again and again.

**Pattern.** Name the problem in one sentence. Score build, buy and adopt on the same criteria, including operating and exit cost. Record the decision in an architecture decision record (ADR, a short file in the repository) with a "revisit when" condition.

**Why it works.** Evidence ends the argument; the condition says when to reopen it.

**When not to use it.** Choices that are cheap to reverse.

**Learn more.** [Build, Buy, or Adopt](/docs/platform_engineering/#build-buy-or-adopt) and [Write the Decision Down](/docs/need_kubernetes/#write-the-decision-down).

### Boring Technology

**Problem.** Each new tool brings failures nobody on the team has seen.

**Pattern.** Prefer technology whose failure modes are well known. Spend your few "innovation tokens" (Dan McKinley's term for the new technologies an organization can absorb) only on what makes your platform different.

**Why it works.** Known failures have known fixes.

**When not to use it.** When the boring option cannot solve a problem you can name.

**Learn more.** [Prefer Boring Technology](/docs/platform_engineering/#prefer-boring-technology).

## Anti-Patterns: Product and Team

Each anti-pattern began as a reasonable decision. The cards describe that decision fairly, so you can recognize it without blame.

### The Platform Nobody Asked For

**Symptoms you will notice.** A portal, catalog and custom API exist, and adoption is near zero months after launch.

**Why it happens.** The team wanted to build the complete version once.

**The fix.** Time one real user journey. Keep the parts on it; retire the rest.

**The pattern to use instead.** [Thinnest Viable Platform](#thinnest-viable-platform).

### Built for Its Operators

**Symptoms you will notice.** The platform is easy to upgrade and hard to use. Its documentation explains internals, not jobs.

**Why it happens.** Platform teams often grow from infrastructure teams and improve their own work first.

**The fix.** For recent design decisions, ask whose time each one saved. Rebuild the roadmap from user journeys.

**The pattern to use instead.** [Platform as a Product](#platform-as-a-product).

### The Platform Team Owns Everyone's Application

**Symptoms you will notice.** Application teams wait on the platform team for schema changes or SLO targets. The platform team is paged for application bugs.

**Why it happens.** The platform team wanted to help and accepted every task.

**The fix.** Write the boundary and hand application decisions back with a date.

**The pattern to use instead.** [Shared Responsibility Boundary](#shared-responsibility-boundary).

### The System Only One Engineer Understands

**Symptoms you will notice.** Changes wait for one person's return. That person is on call every week.

**Why it happens.** The builder was fast and reliable, so all the work went to them.

**The fix.** Split along clear interfaces, then pair on one module at a time.

**The pattern to use instead.** [Two People Can Maintain Every Part](#two-people-can-maintain-every-part).

## Anti-Patterns: Delivery

These anti-patterns make the path from commit to production slow, unsafe or impossible to trace.

### The Golden Cage

**Symptoms you will notice.** Teams may not leave the golden path. Exits happen in secret, and the platform team hears no complaints.

**Why it happens.** Leaders wanted consistency, and a mandate looked faster than earning adoption.

**The fix.** Offer the path instead of requiring it, add an escape hatch that keeps required checks, and treat exits as feedback.

**The pattern to use instead.** [Golden Path With an Escape Hatch](#golden-path-with-an-escape-hatch).

### Platform as a Service Ticket

**Symptoms you will notice.** Adding a test stage needs a ticket. The platform team grows with every adopting team.

**Why it happens.** The central team kept every configuration to protect quality.

**The fix.** Sort last quarter's tickets and turn the common ones into template options teams set themselves.

**The pattern to use instead.** [Golden Path With an Escape Hatch](#golden-path-with-an-escape-hatch).

### Rebuilding per Environment

**Symptoms you will notice.** Staging and production show different digests for the same commit.

**Why it happens.** Each environment had its own pipeline, and a rebuild looked harmless.

**The fix.** Build once, record the digest and promote it.

**The pattern to use instead.** [Build Once, Promote the Same Digest](#build-once-promote-the-same-digest).

### Mutable Tags Like `latest`

**Symptoms you will notice.** Nodes run different code under one tag, and nobody can say which build is running.

**Why it happens.** A tag meaning "newest" was convenient in development.

**The fix.** Tag by commit, deploy by digest, and reject `latest` with an admission policy (a check the cluster runs before it accepts an object).

**The pattern to use instead.** [Build Once, Promote the Same Digest](#build-once-promote-the-same-digest).

### CI With Cluster-Admin

**Symptoms you will notice.** A pipeline secret holds a kubeconfig (a cluster credential file) and runs `kubectl apply` or `helm upgrade`. Anyone who can edit a workflow can change production.

**Why it happens.** Pushing from CI was the quickest way to the first deploy.

**The fix.** Move deploys to an agent in the cluster, then delete the credential from CI. [The Deploy Job Needs Cluster Admin Credentials](/docs/golden_path/#the-deploy-job-needs-cluster-admin-credentials) shows how to find it.

**The pattern to use instead.** [GitOps Pull With No Cluster Credentials in CI](#gitops-pull-with-no-cluster-credentials-in-ci).

### Only a Production Environment

**Symptoms you will notice.** Every test touches real users, and people are afraid to upgrade.

**Why it happens.** A second environment looked like a cost to add later.

**The fix.** Build a disposable environment from the same declarations before the next feature.

**The pattern to use instead.** [Disposable Environment Before Production](#disposable-environment-before-production).

## Anti-Patterns: Architecture and Layering

These anti-patterns let a change or a fault spread further than it should.

### The Big-Bang Migration

**Symptoms you will notice.** One cutover date for everything, a rollback plan that says "restore from backup," and a date that keeps moving.

**Why it happens.** Running two systems side by side looked expensive.

**The fix.** Run old and new together, move one route or team at a time, and retire the old system at zero use.

**The pattern to use instead.** [Expand and Contract](#expand-and-contract).

### Moving Logic Before the Callers Move

**Symptoms you will notice.** A responsibility, such as enrolling new users, moved to a new component while old clients still call the old one. Results depend on the client version.

**Why it happens.** The new design was better, and the team wanted to delete the old code.

**The fix.** Make the old entry point work again, for example by forwarding to the new one. Remove it when its call count stays at zero.

**The pattern to use instead.** [Expand and Contract](#expand-and-contract).

### An Operator for Everything

**Symptoms you will notice.** Custom controllers manage stateless services, each with its own upgrade cycle and bugs.

**Why it happens.** Writing an operator feels like the native Kubernetes approach.

**The fix.** For each operator, list the recurring operations it automates. Where a chart or manifest covers all of them, replace the operator with the chart or manifest.

**The pattern to use instead.** [Operators Only Where Needed](#operators-only-where-needed).

### Version Skew With No Contract

**Symptoms you will notice.** A client works for one person and fails for another. Support asks "which version?" first.

**Why it happens.** Client and service began as one project, and a version check never seemed necessary.

**The fix.** Publish a skew policy and make the client stop with a clear message outside it.

**The pattern to use instead.** [Compatibility Contract Between Client and Service](#compatibility-contract-between-client-and-service).

### One Cluster Stretched Across Sites

**Symptoms you will notice.** A wide-area link drops, and a site with healthy machines cannot deploy anything.

**Why it happens.** One cluster looked easier to manage than several.

**The fix.** Give each site its own setup and replicate between sites above that layer. See [A Network Split Took Down Every Site](/docs/need_kubernetes/#a-network-split-took-down-every-site).

**The pattern to use instead.** [Sites That Keep Working Alone](#sites-that-keep-working-alone).

## Anti-Patterns: Configuration

These anti-patterns leave the running system different from what the files say.

### Helm Values Sprawl

**Symptoms you will notice.** Values files run to hundreds of lines per environment, mostly copies of defaults. A typo deploys without error.

**Why it happens.** Copying the whole file was quicker than finding the one setting.

**The fix.** Delete values that equal the defaults, move shared settings into the chart, and add a schema.

**The pattern to use instead.** [Small, Versioned Values](#small-versioned-values).

### Two Tools Fighting Over a Resource

**Symptoms you will notice.** A setting flips back and forth on every run, and both tools report success.

**Why it happens.** A second tool was added for one gap, and nobody removed the resource from the first.

**The fix.** Find the second writer, choose one owner, and drop the resource from the other. [Two Tools Keep Changing the Same Setting Back and Forth](/docs/automation_layer/#two-tools-keep-changing-the-same-setting-back-and-forth) shows the commands.

**The pattern to use instead.** [One Owner per Resource](#one-owner-per-resource).

### One-Shot Scripts

**Symptoms you will notice.** A script fails halfway, and nobody knows whether a rerun is safe.

**Why it happens.** A script was the fastest way to do the task once, and then it was reused.

**The fix.** Move the work to a convergence tool, or make the script check before each action.

**The pattern to use instead.** [Declarative Convergence](#declarative-convergence).

### Config Edited by Hand in Production

**Symptoms you will notice.** A fix disappears after the next run, or a rebuilt node behaves differently.

**Why it happens.** An incident needed a fast change.

**The fix.** Commit the change, let the loop apply it, and schedule a drift check. Give site operators guided setup instead of files to edit, and check generated files in CI.

**The pattern to use instead.** [Config in Git, Delivered at Deploy Time](#config-in-git-delivered-at-deploy-time), with [Guided Setup With a Doctor Command](#guided-setup-with-a-doctor-command) and [Generated Files Checked in CI](#generated-files-checked-in-ci).

## Anti-Patterns: Operations and Reliability

These anti-patterns keep the team busy without making the platform more reliable.

### Snowflake Servers and Clusters

**Symptoms you will notice.** A machine nobody can rebuild, with upgrades postponed for years.

**Why it happens.** Each hand fix solved a real problem and was never written back into a declaration.

**The fix.** Capture its state in code, build a replacement, move the work, retire the original.

**The pattern to use instead.** [Cattle, Not Pets: Immutable Nodes](#cattle-not-pets-immutable-nodes).

### Alerts With No Action

**Symptoms you will notice.** Pages fire nightly and people acknowledge them without acting. A real outage is missed.

**Why it happens.** Each alert was added after an incident so the problem would never be missed again.

**The fix.** Page only when a human must act, and page on error budget burn. Make the rest tickets or dashboards. See [Design Alerts People Can Act On](/docs/observability/#design-alerts-people-can-act-on).

**The pattern to use instead.** [Error Budgets Set Priorities](#error-budgets-set-priorities).

### Measuring What Is Easy

**Symptoms you will notice.** CPU, memory and uptime are green while users report failures.

**Why it happens.** Those metrics came free and filled the first dashboard.

**The fix.** Measure the top user journeys from the outside. See [The SLO Looks Healthy While Users Complain](/docs/observability/#the-slo-looks-healthy-while-users-complain).

**The pattern to use instead.** [SLOs From User Journeys](#slos-from-user-journeys).

## Anti-Patterns: Security

These anti-patterns let one leaked credential or one forgotten account reach too far.

### Long-Lived Shared Secrets

**Symptoms you will notice.** One token serves several services for years, and rotation is avoided because something might break.

**Why it happens.** Sharing one credential connected the first two systems fastest.

**The fix.** Give each consumer its own credential, move to short-lived ones, then retire the shared one.

**The pattern to use instead.** [Least Privilege and Short-Lived Credentials](#least-privilege-and-short-lived-credentials).

### Several Identity Stores With No Sync

**Symptoms you will notice.** A person who left still has access somewhere. Access reviews need several exports that disagree.

**Why it happens.** Each tool arrived with its own user database.

**The fix.** Pick the authoritative store, federate the others to it, and remove local accounts except break-glass.

**The pattern to use instead.** [One Identity Source Decides Access](#one-identity-source-decides-access).

## Anti-Patterns: Data and State

These anti-patterns hide risk to data until a restore or a schema change exposes it.

### Two Writers to One Store

**Symptoms you will notice.** A schema change in one service breaks another.

**Why it happens.** Writing to the shared table was faster than asking for an interface.

**The fix.** List writers from database grants or producer IDs, keep one, and move the others behind its interface.

**The pattern to use instead.** [One Writer per Data Store](#one-writer-per-data-store).

### Backups Nobody Has Restored

**Symptoms you will notice.** Backup jobs succeed, nobody knows the restore time, and the keys are not in the backup.

**Why it happens.** A green job looks like proof.

**The fix.** Restore the latest backup into an isolated instance this week, time it, and schedule it.

**The pattern to use instead.** [Tested Restores](#tested-restores).

## Anti-Patterns: Choosing Technology

These anti-patterns add tools faster than the team can run them.

### Resume-Driven Development

**Symptoms you will notice.** A new tool appears in the design before the problem does.

**Why it happens.** Engineers want to learn and grow, a fair goal, and a project looks like the place to do it.

**The fix.** Ask for the problem in one sentence and a scored comparison. Give learning its own time in a lab.

**The pattern to use instead.** [Choose by Evidence and Write It Down](#choose-by-evidence-and-write-it-down).

### Kubernetes Everywhere

**Symptoms you will notice.** A small team spends more time on the cluster than the product.

**Why it happens.** Kubernetes is the industry default, and one platform everywhere looks consistent.

**The fix.** Score each workload against the alternatives in [the Do You Need Kubernetes? manual](/docs/need_kubernetes/), and record when to choose again.

**The pattern to use instead.** [Choose by Evidence and Write It Down](#choose-by-evidence-and-write-it-down).

### A New Tool per Team

**Symptoms you will notice.** Several tools do one job, each with one expert.

**Why it happens.** Each team chose freely, and each choice was reasonable alone.

**The fix.** Pick one default per job, support it well, and move the others by expand and contract.

**The pattern to use instead.** [Boring Technology](#boring-technology).

## Failure Modes and Fixes

Applying a catalog can fail too. Each entry gives the cause, the check and the fix.

### A Pattern Made Things Worse

**Cause.** It was used where its "When not to use it" line says not to.

**Check.** Read that line against your situation.

**Fix.** Roll back, build the prerequisite the card names, then try again.

### Everyone Agrees on the Anti-Pattern and Nothing Changes

**Cause.** The fix has no owner or date.

**Check.** Look for the fix in a backlog with an owner and a date.

**Fix.** Write it as an action item someone can finish. See [Prefer Fixes That Remove a Class of Failure](/docs/incidents_postmortems/#prefer-fixes-that-remove-a-class-of-failure).

### Reviews Turn Into Arguments About Card Names

**Cause.** The review checks labels, not evidence.

**Check.** Ask which symptom on the card you can show.

**Fix.** Discuss only symptoms you can show. A card name is a link, not a verdict.

## Use This Catalog in a Design Review

Ask these questions of a design before anyone builds it. Each points to the card that answers it.

1. Which team asked for it, and which journey does it speed up? ([Thinnest Viable Platform](#thinnest-viable-platform))
2. Is the platform and application boundary written down? ([Shared Responsibility Boundary](#shared-responsibility-boundary))
3. Can two people maintain every part? ([Two People Can Maintain Every Part](#two-people-can-maintain-every-part))
4. Can a team leave the golden path without skipping a required check? ([Golden Path With an Escape Hatch](#golden-path-with-an-escape-hatch))
5. Is one digest tested and shipped, with no cluster credential in CI? ([Build Once, Promote the Same Digest](#build-once-promote-the-same-digest), [GitOps Pull With No Cluster Credentials in CI](#gitops-pull-with-no-cluster-credentials-in-ci))
6. Is there a disposable environment? ([Disposable Environment Before Production](#disposable-environment-before-production))
7. Is there a list of who dials whom, and does each site work alone? ([Design From Who Dials Whom](#design-from-who-dials-whom), [Sites That Keep Working Alone](#sites-that-keep-working-alone))
8. Does every resource and data store have one owner? ([One Owner per Resource](#one-owner-per-resource), [One Writer per Data Store](#one-writer-per-data-store))
9. Does each migration run old and new together, counting old callers? ([Expand and Contract](#expand-and-contract))
10. Is there a skew policy between clients and services? ([Compatibility Contract Between Client and Service](#compatibility-contract-between-client-and-service))
11. Which user journey does each SLO measure, and does every page need a human? ([SLOs From User Journeys](#slos-from-user-journeys), [Error Budgets Set Priorities](#error-budgets-set-priorities))
12. Which credentials are long-lived, and which store decides access? ([Least Privilege and Short-Lived Credentials](#least-privilege-and-short-lived-credentials), [One Identity Source Decides Access](#one-identity-source-decides-access))
13. When was a restore last run and timed? ([Tested Restores](#tested-restores))
14. What does each new tool solve that a current one cannot, and where is that recorded? ([Choose by Evidence and Write It Down](#choose-by-evidence-and-write-it-down))
15. Have senior engineers tried to break it? ([Ask Senior Engineers to Break the Design](#ask-senior-engineers-to-break-the-design))

## Quick Reference

Each pattern and the anti-patterns it replaces.

| Pattern | Replaces |
| --- | --- |
| [Thinnest Viable Platform](#thinnest-viable-platform) | [The Platform Nobody Asked For](#the-platform-nobody-asked-for) |
| [Platform as a Product](#platform-as-a-product) | [Built for Its Operators](#built-for-its-operators) |
| [Shared Responsibility Boundary](#shared-responsibility-boundary) | [The Platform Team Owns Everyone's Application](#the-platform-team-owns-everyones-application) |
| [Two People Can Maintain Every Part](#two-people-can-maintain-every-part) | [The System Only One Engineer Understands](#the-system-only-one-engineer-understands) |
| [Golden Path With an Escape Hatch](#golden-path-with-an-escape-hatch) | [The Golden Cage](#the-golden-cage), [Platform as a Service Ticket](#platform-as-a-service-ticket) |
| [Build Once, Promote the Same Digest](#build-once-promote-the-same-digest) | [Rebuilding per Environment](#rebuilding-per-environment), [Mutable Tags Like `latest`](#mutable-tags-like-latest) |
| [GitOps Pull With No Cluster Credentials in CI](#gitops-pull-with-no-cluster-credentials-in-ci) | [CI With Cluster-Admin](#ci-with-cluster-admin) |
| [Disposable Environment Before Production](#disposable-environment-before-production) | [Only a Production Environment](#only-a-production-environment) |
| [Expand and Contract](#expand-and-contract) | [The Big-Bang Migration](#the-big-bang-migration), [Moving Logic Before the Callers Move](#moving-logic-before-the-callers-move) |
| [Operators Only Where Needed](#operators-only-where-needed) | [An Operator for Everything](#an-operator-for-everything) |
| [Sites That Keep Working Alone](#sites-that-keep-working-alone) | [One Cluster Stretched Across Sites](#one-cluster-stretched-across-sites) |
| [Compatibility Contract Between Client and Service](#compatibility-contract-between-client-and-service) | [Version Skew With No Contract](#version-skew-with-no-contract) |
| [Small, Versioned Values](#small-versioned-values) | [Helm Values Sprawl](#helm-values-sprawl) |
| [One Owner per Resource](#one-owner-per-resource) | [Two Tools Fighting Over a Resource](#two-tools-fighting-over-a-resource) |
| [Declarative Convergence](#declarative-convergence) | [One-Shot Scripts](#one-shot-scripts) |
| [Config in Git, Delivered at Deploy Time](#config-in-git-delivered-at-deploy-time) | [Config Edited by Hand in Production](#config-edited-by-hand-in-production) |
| [Cattle, Not Pets: Immutable Nodes](#cattle-not-pets-immutable-nodes) | [Snowflake Servers and Clusters](#snowflake-servers-and-clusters) |
| [Error Budgets Set Priorities](#error-budgets-set-priorities) | [Alerts With No Action](#alerts-with-no-action) |
| [SLOs From User Journeys](#slos-from-user-journeys) | [Measuring What Is Easy](#measuring-what-is-easy) |
| [Least Privilege and Short-Lived Credentials](#least-privilege-and-short-lived-credentials) | [Long-Lived Shared Secrets](#long-lived-shared-secrets) |
| [One Identity Source Decides Access](#one-identity-source-decides-access) | [Several Identity Stores With No Sync](#several-identity-stores-with-no-sync) |
| [One Writer per Data Store](#one-writer-per-data-store) | [Two Writers to One Store](#two-writers-to-one-store) |
| [Tested Restores](#tested-restores) | [Backups Nobody Has Restored](#backups-nobody-has-restored) |
| [Choose by Evidence and Write It Down](#choose-by-evidence-and-write-it-down) | [Resume-Driven Development](#resume-driven-development), [Kubernetes Everywhere](#kubernetes-everywhere) |
| [Boring Technology](#boring-technology) | [A New Tool per Team](#a-new-tool-per-team) |

The other patterns prevent problems that have no single named anti-pattern: [Ask Senior Engineers to Break the Design](#ask-senior-engineers-to-break-the-design), [Signed Packages for Disconnected Sites](#signed-packages-for-disconnected-sites), [Mechanism Separate From Policy](#mechanism-separate-from-policy), [Design From Who Dials Whom](#design-from-who-dials-whom), [Guided Setup With a Doctor Command](#guided-setup-with-a-doctor-command), [Generated Files Checked in CI](#generated-files-checked-in-ci) and [Two-Person Rule for Security Releases](#two-person-rule-for-security-releases).

## Sources

- [CNCF Platforms White Paper](https://tag-app-delivery.cncf.io/whitepapers/platforms/): the definition of a platform, its desired attributes, golden path templates and the thinnest viable platform layer.
- [CNCF Platform Engineering Maturity Model](https://tag-app-delivery.cncf.io/whitepapers/platform-eng-maturity-model/): five aspects, four levels, investment "as product" and feature removal.
- [Team Topologies key concepts](https://teamtopologies.com/key-concepts): the thinnest viable platform, platform teams and cognitive load.
- [Google SRE book, "Embracing Risk"](https://sre.google/sre-book/embracing-risk/): error budgets as the control between release speed and reliability.
- [Google SRE book, "Monitoring Distributed Systems"](https://sre.google/sre-book/monitoring-distributed-systems/): every page should be actionable; symptoms versus causes.
- [Google SRE workbook, "Implementing SLOs"](https://sre.google/workbook/implementing-slos/): critical user journeys as the basis for SLIs.
- [Martin Fowler, "Strangler Fig"](https://martinfowler.com/bliki/StranglerFigApplication.html): gradual replacement of a legacy system.
- [Danilo Sato, "Parallel Change"](https://martinfowler.com/bliki/ParallelChange.html): expand, migrate and contract for interface changes.
- [Martin Fowler, "Snowflake Server"](https://martinfowler.com/bliki/SnowflakeServer.html): hand-configured servers and the cattle-not-pets comparison.
- [Kief Morris, "Immutable Server"](https://martinfowler.com/bliki/ImmutableServer.html): replacing servers from a tested image.
- [The Twelve-Factor App, "III. Config"](https://12factor.net/config): strict separation of configuration from code.
- [The Twelve-Factor App, "V. Build, release, run"](https://12factor.net/build-release-run): separate build and release stages; immutable releases.
- [Dan McKinley, "Choose Boring Technology"](https://mcfunley.com/choose-boring-technology): innovation tokens and the cost of each added technology.
- [OpenGitOps principles](https://opengitops.dev/): the four GitOps principles.
- [SLSA v1.2, build provenance](https://slsa.dev/spec/v1.2/build-provenance): provenance identifies an artifact by digest and records how it was built.
- [SLSA v1.2, source track requirements](https://slsa.dev/spec/v1.2/source-requirements): two-party review at Source Level 4.
- [Kubernetes documentation, operator pattern](https://kubernetes.io/docs/concepts/extend-kubernetes/operator/): what an operator is and what it suits.
- [Kubernetes documentation, Server-Side Apply](https://kubernetes.io/docs/reference/using-api/server-side-apply/): field managers and conflicts.
- [Kubernetes version skew policy](https://kubernetes.io/releases/version-skew-policy/): `kubectl` within one minor version of the API server.
- [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html): least privilege, short-lived secrets and rotation on compromise.
