---
title: "Platform Engineering Field Manual"
description: "What an internal platform is, how to run it as a product, golden paths, layering, declarative convergence, day-2 operations, build versus buy, and how to tell whether the platform is working."
sidebar:
  label: "Platform Engineering"
  order: 100
---

Download the [Platform Engineering PDF](/field-manuals/platform_engineering.pdf) for offline use, the [EPUB](/field-manuals/epub/platform_engineering.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#platform-engineering-field-manual).

## About This Manual

This manual covers platform engineering as a discipline: what an internal platform is, how to run it as a product, how to layer it so it can be upgraded and repaired, how declarative convergence and day-2 operations keep it healthy, how to decide whether to build, buy or adopt a capability, and how to measure the result. It does not teach a single tool. The tool manuals do that, starting with [the Kubernetes manual](/docs/kubernetes/); [the CNCF Landscape manual](/docs/cncf_landscape/) maps the open source projects you will choose between; and [the Software Teams manual](/docs/software_teams/) owns team structure, agile practice and the DORA delivery metrics this manual leans on.

It is written for engineers who build or run a shared platform for other teams, or who are about to. There is no version to pin, so the manual uses checklists and decision tables instead of commands: run them against your own platform and read the result the way you would read command output. The research figures and foundation documents cited here (the CNCF Platforms White Paper v1.0, the CNCF Platform Engineering Maturity Model v1.0 and the 2025 DORA report) were checked against their published sources on 2026-12-09.

## What a Platform Is

A platform is a set of capabilities, offered through stable interfaces, that lets other engineers build and run software without understanding the substrate underneath. The CNCF Platforms White Paper puts it in one line: "an integrated collection of capabilities defined and presented according to the needs of the platform's users." Three ideas carry the weight.

**Capabilities**, not components. "You can get a database with backups and point-in-time recovery" is a capability. "We run PostgreSQL" is a component. Users want the first; platform teams tend to describe the second.

**Stable interfaces** means the platform makes promises: an API, a schema, a pipeline template, a CLI, a naming convention. With enough users, every observable behavior becomes something someone depends on, whether you promised it or not. That observation is called Hyrum's law. Decide deliberately what you promise, and version that promise.

**Without understanding the substrate** means the platform absorbs complexity on the user's behalf. A platform that requires every user to understand admission control, certificate rotation and storage classes has not absorbed anything; it has moved the complexity into a different repository.

The white paper lists seven attributes a good platform has: it is run as a product, it has a good user experience, it is documented with a real onboarding path, it is self-service, it reduces users' cognitive load (the amount of the system a person must hold in their head to get work done), its parts are optional and composable, and it is secure by default. The rest of this manual is about earning those attributes.

### What a Platform Is Not

| Looks like a platform | Is actually |
| --- | --- |
| Capabilities delivered by filing a ticket and waiting for a human | An operations team with a catalog |
| A route users are forbidden to bypass | A mandate, which stops receiving honest feedback the day it lands |
| Twelve well-run tools with no shared identity model, pipeline, or way to get logs out | Twelve products |
| A platform built and judged by the platform team's own taste | A platform for the platform team |

### The Thinnest Viable Platform

The thinnest viable platform, a term from *Team Topologies*, is the smallest set of capabilities that measurably speeds up its users. Build that first, then grow it by problem, not by feature. Sometimes it is a wiki page and a shared pipeline template. The common failure is building the large version, with a portal and a service catalog, before anyone has confirmed that a team needs it.

### Platforms Are Layered

Every platform sits on another platform. The cloud or bare metal is a platform for your infrastructure layer, the infrastructure is a platform for the cluster, the cluster is a platform for the golden paths, and the golden paths are a platform for the applications. "The platform" is relative: it is whatever layer you own and offer to the layer above. [Layering](#layering) treats this in depth.

## Where the Job Came From

Platform engineering is the newest name for an old job, and each generation kept what came before and added one idea. Knowing the lineage tells you what a platform team is for, and lets you tell a real platform from a renamed operations department.

| Role | Unit of work | What it added | Characteristic failure |
| --- | --- | --- | --- |
| System administrator | The host | Custody: a named owner for each machine's health | The snowflake server nobody can rebuild |
| Systems engineer | The designed system | Intent: requirements, interfaces, verification | The diagram that diverges from reality |
| Site reliability engineer | The service and its SLO | Measurement and automation: error budgets, a cap on toil | The on-call rotation renamed SRE with neither |
| Platform engineer | The capability offered to other teams | The product stance: self-service, with users who have a choice | The mandated platform everyone routes around |

Each layer is still underneath the next. A good platform engineer is still a good system administrator who knows how a host boots, how permissions work and how to restore from backup.

The shape is now mainstream. In the 2025 DORA report, 90 percent of surveyed organizations used an internal developer platform and 76 percent had a dedicated platform team, so the open question has moved from whether to build a platform to how good it is. The same report describes AI tooling as an amplifier: it speeds up teams with solid platforms and practices, and exposes weaknesses in teams without them.

### The Habits Under the Job

Across every generation of the role, the same few habits separate engineers whose systems stay up from engineers whose systems surprise them. Later sections apply each one; they are stated once here.

* **Prove function, not process.** Merged is not deployed, deployed is not working, and a green pipeline is a claim about the pipeline. Only observed behavior at the receiving end counts. Keep the three claims separate in every status update, because the gap between them is where incidents hide.
* **Make silent failure loud or impossible.** The dangerous failures are the quiet ones: a publish call that returns success into a dead connection, a container that is up and doing nothing, a denial that logs at neither end. List them, then attack the list.
* **Prefer declared state to performed steps.** Describe what should be true and let a loop make it true, rather than writing a sequence of actions that assumes a starting point.
* **Keep one fact in one place.** Every version pin, address and policy has one authoritative home. Copies drift.
* **Never lose access.** Every change to a remote system keeps a recovery path open that does not depend on the thing being changed.
* **Write for the operator at 3 a.m.** Every error message, runbook and alert assumes a tired reader with no context who cannot ask you.

## Platform as a Product

Treating the platform as a product means applying product management to an internal offering: it has users, the users have a choice, and the team's job is to earn that choice.

| Habit | What it means in practice | The trap it avoids |
| --- | --- | --- |
| Know your users and their journeys | Map concrete journeys: create a service, deploy a change, add a secret, find out why a request failed, roll back. Time them | A journey that takes three days and four chat threads is a platform defect even if every component is healthy |
| Measure adoption, not existence | A capability nobody uses is a cost with no return | Counting what you built instead of what people chose |
| Build the roadmap from user pain | DORA's platform research found "clear feedback on the outcome of my tasks" was the platform characteristic most tied to a positive user experience | Treating error messages as polish instead of the top investment |
| Offer, do not impose | Make the paved road so good that teams choose it; keep an unsupported exit open for real reasons to leave | A mandate, which kills the feedback that tells you the road is bad |
| Retire things on purpose | Give every capability a review-by date; treat a capability nobody will re-own as a sunset by default | A platform that only ever accretes |

### Two Users, Not One

A platform has two kinds of users who want different things. Application engineers want speed and low cognitive load. Operators, security reviewers and auditors want control, evidence and predictability. A good platform satisfies both with the same mechanism. When the paved road enforces policy, signs artifacts, emits deploy records and wires up observability by default, the engineer gets speed and the auditor gets evidence without either one asking the other for anything. Look for the mechanism that makes the compliant path the fast path; that is most of the craft.

## Golden Paths, Not Mandates

A golden path (also called a paved road) is the supported route through the platform for a common job, such as "create a new HTTP service and get it to production." It is the easiest route, the exits stay open, and the platform team learns from every team that takes an exit anyway. It is the alternative to a mandate.

| | Golden path | Mandate |
| --- | --- | --- |
| How users reach it | They choose it because it is easiest | They are forbidden to bypass it |
| What an exit tells you | A real gap in the paved road, worth investigating | Nothing; exits are prohibited, so you cannot tell who struggles |
| Failure mode | A road nobody built because nobody asked | A road everyone routes around |

Build the paved road end to end before you build it wide. A thin vertical slice through every layer (scaffold, build, sign, deploy, observe) for one common case teaches more than a design that handles every case on paper and ships nothing. [The Pipelines manual](/docs/pipelines/) covers the build and deploy stages of that slice.

## The Scope of Ownership

A platform team must know exactly what it owns, because unowned territory is where outages hide. Write the answer to each row down. A team that cannot answer one of these from a document, without asking a person, does not own that dimension yet.

| Dimension | The question | Write down |
| --- | --- | --- |
| Layers | Which layers of the stack does the team build and run? | The list: host OS, network and mesh, cluster or runtime, delivery pipeline, identity and secrets, observability. One owning team per layer, even when many contribute |
| Interfaces | What does the team promise to the layer above? | APIs, schemas, templates, SLOs. The platform team owns the interface even when application teams own what runs through it |
| Lifecycle | Who carries a capability from design through deletion? | One owner across design, build, operate, upgrade, deprecate and delete ([Day-2 Operations](#day-2-operations)) |
| Failure | What happens when this layer fails, and what do its users see? | Decided in design, not discovered during the incident |

### The Shared Responsibility Boundary

State explicitly what the platform guarantees (the node is patched, the certificate renews, the pipeline signs the artifact) and what the user still owns (the application's correctness, its data schema, its dependency choices). A boundary that is not written down is one both sides assume the other is holding.

### What the Platform Must Never Own

An application's business logic, its data model and its user-facing SLO target belong to the team that owns the service. The platform provides the means to define and measure an SLO (a service level objective, the target for a measured indicator such as "99.9 percent of requests succeed"); it does not set the target. A platform that absorbs application decisions becomes a bottleneck every product change waits on.

## Layering

Once you know what you own, the next question is how to arrange it so each part can change, fail and be repaired on its own. Every component can fail, and every component costs attention to understand, upgrade and debug. Simplicity is a reliability property and a staffing decision, not an aesthetic preference.

### Start Simple and Grow by Adding

John Gall observed that a complex system that works is invariably found to have evolved from a simple system that worked (Gall's law). A complex system designed from scratch and delivered as one release tends to arrive late, fit nobody's workflow and get abandoned.

* Ship the smallest working version that handles the common case end to end.
* When the simple system needs a new capability, add it to the working system. A careful refactor beats a rewrite; a rewrite discards every bug fix you can no longer see.
* Distrust the big-bang migration. Grow the new system around the old one route by route (the strangler fig pattern) until nothing calls the old one, and finish: a strangler that never retires the old system leaves you running two.

### Essential Versus Accidental Complexity

Essential complexity belongs to the problem (a fleet that must work offline, data that must be retained for years). Accidental complexity belongs to the solution (three configuration formats, a deploy script that only works from one laptop). You cannot remove essential complexity, only place it sensibly. You can and should remove accidental complexity. For each component, ask three questions:

* What requirement does this serve? If nobody can name one, it is accidental.
* If this were removed tomorrow, what breaks, and for whom?
* Is this here because the problem needs it, or because the last tool needed it?

Treat complexity as a numeric budget, not an aspiration: "a new service reaches production through at most one documented path," or "the platform supports at most two container runtimes." A number turns "should we add this?" from a taste debate into a question about what you remove to pay for it.

### The Layer Table

| Layer | Contains | Changes when |
| --- | --- | --- |
| Hardware or cloud substrate | Machines, disks, networks, accounts | Capacity or vendor changes |
| Host | Operating system, kernel, container runtime | Patching cycles, OS image releases |
| Connectivity | Network, mesh, DNS, certificates, machine identity | Topology or trust changes |
| Orchestration | Cluster or service manager, scheduling, storage classes | Platform upgrades |
| Platform services | Pipelines, registries, secrets, observability, policy | Platform releases |
| Golden paths | Templates, conventions, scaffolding, documentation | User needs change |
| Applications | The software users care about | Every day |

The rows are not universal; an edge appliance might have no orchestration layer at all. What matters is that each layer is named, has one owner and changes on its own schedule.

A second split cuts across every row: the **platform layer** (software, templates and playbooks, identical everywhere) versus the **instance layer** (one site's identity, its declarations, its secrets, its operator's choices). An upgrade replaces the platform layer and must be unable to touch the instance layer. Test it directly: can you replace the entire platform layer on a running machine and lose nothing an operator configured? If not, the split is not real. Nothing that names a deployment belongs in the shared layer, and an upgrade never touches identity (certificates, keys, enrollment state).

### Clean Interfaces

A clean interface between layers hides how the layer below does its job, and has four properties:

* **Narrow**: it exposes only the few operations the layer above needs, which is cheaper to keep stable.
* **Versioned**: it states which contract version it implements, in a form callers can read cheaply.
* **Documented by tests**: behavior that matters is pinned by tests the provider runs, ideally consumer-driven contract tests ([the Testing manual](/docs/testing/) covers them).
* **Honest about what is observable**: decide what you promise, document it, and retire undocumented behavior through a deprecation window rather than silently.

Prefer a narrow waist (one API, one schema, one event stream) over many point-to-point integrations. N components integrated pairwise create roughly N-squared contracts, and the coupling hides in those paths.

Every layer and every interface resolves to exactly one owning team. Shared ownership is no ownership: when two teams both own a layer, each assumes the other is watching it. The same rule applies to data: every store has exactly one writer. Two components writing the same table, file or topic is the strongest coupling there is, and it is invisible in an import graph.

### The Dependency Direction Rule

Dependencies point down the stack, never up. The host layer never needs the orchestration layer healthy to boot; the connectivity layer never needs the observability pipeline to establish a tunnel. The rule matters most during recovery: if the layer you need to fix depends on a layer above it, you have a circular dependency that only shows up when both are down.

Common cycles to look for:

* The secret store runs on the cluster, and the cluster needs secrets from the store to start.
* The DNS for the management network is served by a container on the cluster you are trying to repair.
* The VPN that gives you access to the hosts is configured by the configuration server that runs behind that VPN.
* The deploy pipeline pulls its runner image from the registry it is about to upgrade.

Draw your recovery path's dependency graph and mark every cycle. Each one needs a break: a static fallback, a second path, or a bootstrap procedure that does not need the cycle intact. The Amazon Builders' Library calls the goal **static stability**: a layer keeps working, on its last known good state, when the layer that configures it is unavailable.

### Mechanism Versus Policy

Mechanism is how something is done; policy is what should be done. An admission controller engine is mechanism; the rules loaded into it are policy. A configuration management engine is mechanism; the inventory and variables describing each site are policy. Separating them means policy changes without a code change, mechanism gets tested once and reused for many policies, and policy becomes reviewable as a diff of data instead of a diff of code.

Watch for policy leaking into mechanism: a hard-coded retention period, a default timeout every caller overrides, a site name embedded in a role. A default that every environment overrides is a bug in the default; fix the default instead of maintaining the overrides.

When one grant needs several coupled artifacts (a certificate, an access entry, an audit sink, a connection bundle), generate all of them from one declaration. Anything you can only keep consistent by remembering to, you will eventually fail to keep consistent.

### Boring Technology

Dan McKinley's "Choose Boring Technology" gives each organization a handful of innovation tokens to spend on new, unproven technology; everything else should be boring. Boring does not mean old; it means a technology whose failure modes are well known. Use the boring option unless the new one solves a problem the boring one cannot, and you can name that problem. Spend tokens on the platform's differentiating problem, never on plumbing, and count the full operational cost: who gets paged, how it upgrades, how it backs up, how it gets debugged at 3 a.m.

### Recognizing a Leaking Abstraction

All non-trivial abstractions leak; the skill is noticing when the leak costs more than the abstraction saves.

| Sign | What it means |
| --- | --- |
| Users must understand the layer below to use the layer above | The abstraction is not abstracting |
| The escape hatch becomes the common path | The model does not match what users need |
| Errors come from the wrong layer | A low-level error with no translation into the abstraction's terms |
| An operation that looks cheap is expensive underneath | A "list all" that fans out to a thousand backends |
| The documentation must explain the internals to work | The implementation has become part of the interface |

There are three honest fixes: make the abstraction model what users need, narrow its promise and document the boundary, or remove it, because a thin wrapper that leaks everywhere costs more than direct use of the layer below. Treat an administrative interface (a status endpoint, a debug API) as load on the system: bind it to its one legitimate consumer, and treat an unauthenticated admin endpoint as an outage risk as well as a security hole.

## Declarative Convergence

Layers and interfaces describe the shape of a platform; declarative convergence is how most modern platforms keep that shape true over time. You declare what should be true, and a loop keeps making it true. Kubernetes controllers, Ansible plays, GitOps agents and Terraform plans are all instances of it.

### The Reconcile Loop

A reconcile loop repeatedly observes actual state, compares it with declared desired state and acts to close the gap. Five design decisions sit inside every implementation.

| Decision | What to get right |
| --- | --- |
| Where the declaration lives | Exactly one place: a Git repository, an API server's database, a file on the machine |
| How actual state is observed | By querying the real system, never by trusting the loop's memory of what it did last time |
| What actions are allowed | Create, update, delete, each with its own risk |
| How status is recorded | Somewhere humans and other loops can tell converged from stuck |
| When the loop runs | On a timer, on an event, or both; events make it fast, periodic resync makes it correct even if an event is lost |

| Tool | Declaration lives in | Observes by |
| --- | --- | --- |
| Kubernetes controllers | Objects in the API server (`spec`) | Watches plus periodic resync against real resources |
| [Ansible](/docs/ansible/) | Playbooks, roles, inventory | Each module checks the target before acting |
| GitOps agents ([Flux](/docs/flux/), [Argo CD](/docs/argocd/)) | Manifests in Git or an OCI artifact | Comparing rendered manifests with the cluster |
| [Terraform and OpenTofu](/docs/terraform/) | Configuration plus recorded state | Provider refresh during `plan` |

Ansible and Terraform converge once per run; turning them into continuous reconcilers (a systemd timer, a CI schedule, a pull agent) is your job. GitOps formalizes the continuous version. The OpenGitOps principles require that desired state is declarative, versioned and immutable, pulled automatically by an agent, and continuously reconciled; a setup missing any of the four is not GitOps.

### Idempotence

An operation is idempotent if doing it twice has the same effect as doing it once. Idempotence is what makes a reconcile loop safe to run forever, and what makes retry safe after a crash: you do not need to know where the run stopped, you run it again from the top.

A task that always reports "changed" destroys the run's signal. If nothing can ever report a clean no-op, a reviewer cannot tell "nothing drifted" from "something drifted." Mark such tasks so they report honestly.

Creating from a declaration is the easy half. If removing an entry from the declaration does not remove what it created, the system accumulates orphans, and a revoked grant whose listener keeps running on the old credential is a security bug that looks like convergence. Three checks catch it:

* Test the remover against the creator with one test that reads both and asserts they agree on names and paths.
* Treat "if the file exists, delete it" as a weak guard: a wrong path never exists, and the remover reports a clean removal that did nothing.
* Count the copies. A credential placed by convergence exists everywhere convergence put it; deleting the authority's copy while a consumer's copy survives revokes nothing.

### Convergence Versus One-Shot Scripts

| Property | One-shot script | Convergent declaration |
| --- | --- | --- |
| Starting point | Assumed | Observed |
| Rerun after partial failure | Unsafe or undefined | The recovery procedure |
| Second run on a healthy system | Often harmful | A no-op |
| Drift visibility | None | Each run reports the difference |

A short bootstrap script that gets a machine to the point a convergence tool can run is fine. Everything after it should be described state. When you must write a script, make it convergent by hand: check before each action, act only on a difference, and exit with a status that distinguishes changed, already correct and failed.

### Drift: Detect, Then Decide Who Acts

Drift is any difference between desired and actual state that convergence did not cause: someone edited a file during an incident, a console click changed a setting, a package auto-updated. Every convergence tool has a dry-run mode, and a scheduled dry run is a drift detector. Watch drift as a number: the count of drifted resources per environment, and the days since each environment was last rebuilt from scratch.

Split differences into two kinds, because only one of them should be corrected automatically.

| Difference | Meaning | Who acts |
| --- | --- | --- |
| Runtime fault | Actual state degraded while desired state is unchanged (a crashed process, a deleted pod) | The loop, automatically, immediately |
| Declaration drift | The desired state itself moved (someone edited the declaration, or a new version was committed) | A human, deliberately |

A watchdog that restarts a dead container is correct. A watchdog that applies a configuration change because someone edited a file is an outage waiting to happen at 3 a.m. For a declaration change, show the diff and let a human read it before applying it. A templated secret whose diff shows a value going blank almost always means a variable the template reads is unset, and a real apply would wipe a live credential; never apply until the diff is clean.

### The Limits of Convergence

Convergence describes a shape, not a sequence or a one-time transformation, and it does not make side effects safe by itself.

* **Ordering.** Sometimes a dependency must exist first (a database before the app that connects to it, a certificate authority before the certificates it signs). Convergence handles ordering by eventual retry (tolerant of failure, but noisy), explicit dependency graphs (clear, but coupling), or ordered phases (simple, but an early failure leaves the rest untouched). Pick deliberately.
* **Data migrations.** "The schema should have a column called `region`" is declarable. "Populate it from the old field, converting three legacy formats" is a one-time transformation with an order and a point of no return. Treat migrations as forward-compatible, resumable steps, backed up before running.
* **Imperative side effects.** Sending a notification, charging a card, rotating a key at a certificate authority: none of these is naturally idempotent, and a loop that triggers one on every run repeats the side effect. Guard with a durable record of what has already been done, and make the guard express the real invariant (a keypair is two files; guarding on one half alone breaks a recovery path) rather than a proxy for it (a file exists).
* **Things that must never be converged.** A machine's private keys and locally generated secrets: convergence may create them once, but must never overwrite them, because the declaration does not hold the values. Make "create if absent, never replace" explicit, and test it by running convergence twice and checking the key is unchanged.

## Day-2 Operations

Convergence keeps a capability in its declared shape; day-2 operations is everything else that happens to it after it first ships: running it, upgrading it, watching it degrade and retiring it. A platform team that ships day-1 features and leaves day-2 to whoever is on call has built a liability with a demo.

### The Full Lifecycle, One Owner

| Stage | What owning it means |
| --- | --- |
| Design | A documented reason for the capability and its interface |
| Build | Code plus tests, reviewed before it merges |
| Operate | On-call, runbooks and dashboards that answer "is it healthy" without reading source |
| Upgrade | A tested path from the current version to the next, on the upstream's own schedule |
| Deprecate | A stated notice period, an announced date, a migration note |
| Delete | The capability is gone, not merely undocumented |

"You build it, you run it" applies to platform teams as much as to application teams. A team that builds a capability and hands it to someone else to operate has split the incentive that keeps systems simple.

### Toil and the Operations Ceiling

Google's SRE book defines toil as manual, repetitive, automatable, tactical work with no enduring value, and caps it at 50 percent of an SRE's time; above that, the team is operating, not engineering. If a human performs the same recovery every week, the recovery belongs in code, not in a runbook that says "do this by hand again."

### Runbooks That Work Under Pressure

A runbook is read by someone tired, interrupted and unfamiliar with the system, so write for that reader. [The Platform Triage manual](/docs/platform_triage/) covers the triage side; these rules cover what the platform itself must do.

* Every error message names the next command to run, not only what failed.
* Surface faults where someone already looks. With no metrics system, a failed unit in the service manager's own status output is the signal that is always there.
* Steady state needs no human: logs rotate, caches bound themselves and old data purges without anyone logging in. Any resource that only grows is a scheduled outage.
* Document what is deliberately not automated, and why, and revisit the note periodically; a step that "cannot be automated" sometimes can now.

### Change and Release Discipline

Most outages trace back to a change, so day-2 operations is largely the discipline of shipping change safely.

| Practice | What it buys you |
| --- | --- |
| Staged rollout (one host, one cell, one region, then the rest) | A bad change hits a bounded blast radius before it hits everyone |
| Canaries with an automatic rollback trigger | The system catches a regression before a human notices |
| Feature flags separate from the deploy | You can turn behavior off without a redeploy, and roll a deploy out dark before turning it on |
| A named rollback path, tested before you need it | "We can always roll back" is a claim until someone has run it |
| A change freeze for a stated reason, with a stated end | Freezes that never end train people to route around them |

## Reliability Basics

Change discipline limits how often you break things; reliability engineering decides what happens when they break anyway. Disks, links, processes, dependencies, clocks and people all fail. The job is to decide in advance what happens when each one fails, so the failure stays small, visible and recoverable.

### Start From the Target

100 percent availability is the wrong target for nearly everything: it prices out all change, and your users' own networks are less reliable than that anyway. Choose a service level indicator (SLI) that measures what users feel, set an objective below 100 percent, and treat the gap as an error budget the team spends on change. [The Observability manual](/docs/observability/) covers how to measure SLIs. Then write down what you are protecting: for a ledger, losing an acknowledged write is unacceptable and a few seconds of downtime is fine; for a live feed, dropping stale data is fine and the process dying is not.

### Failure Domains

A failure domain is a set of components that fail together because they share something. Redundancy only helps when the copies sit in different domains.

| Domain | Shared thing | Typical mitigation |
| --- | --- | --- |
| Physical | Power, cooling, rack, switch, disk shelf | Spread replicas across racks or zones |
| Host | Kernel, container runtime, local disk | Anti-affinity, N+1 hosts |
| Network | A link, a router, a relay, DNS | A second path, a static fallback |
| Software version | A release deployed everywhere at once | Staged rollout, canaries |
| Configuration | A shared file or policy pushed everywhere | Staged configuration rollout, validation |
| Trust | A certificate authority, a signing key, an identity provider | Expiry monitoring, rotation drills, a break-glass path |
| Human | One person who knows how it works | Paired ownership, runbooks tested by someone else |

The non-physical domains cause many of the largest outages. A bad configuration pushed to every region at once defeats any amount of physical redundancy. Two controls that fail together are one control.

At larger scale, cell-based architecture partitions a service into complete, independent copies, each with its own data, and routes each tenant to one cell, so a fault in one cell affects only its tenants. Shuffle sharding assigns each tenant to a random combination of workers, so a bad tenant that takes down its own small set of workers affects only the other tenants who share that exact combination. A small platform needs neither pattern, but both teach the principle: blast radius is a design parameter you choose, not an accident you discover afterward.

### Timeouts and Retries, as Decisions

| Rule | Why |
| --- | --- |
| Every cross-process call has a timeout | A hung call holds a thread and memory while looking healthy; enough of them exhaust the caller |
| Base the timeout on the dependency's measured high percentile, not a round number | A round number is a guess dressed as a decision |
| Propagate the remaining deadline downstream | A caller with two seconds left should not give a downstream call five |
| Retry only idempotent operations, or ones made idempotent with a deduplicated request ID | A retry on a non-idempotent operation can duplicate the effect |
| Back off exponentially, with jitter | Clients that failed together must not retry together and refire the same spike |
| Budget retries per request and per client | With three retries and no budget, a struggling dependency gets up to four times its normal load at the moment it can least handle it |
| Retry at exactly one layer | If the client, the mesh and the application each make four attempts, one request becomes 64 attempts at the bottom |

A circuit breaker opens after a failure threshold and stops sending doomed requests to a dependency that is down. A bulkhead gives each dependency its own pool, so one slow dependency cannot exhaust every worker thread in the service. When overloaded, shed load at the front door rather than buffering without bound: every queue needs an age bound, a count bound and a byte bound, and every drop increments a named counter instead of disappearing.

### Health Checks That Tell the Truth

A health check is a claim the rest of the platform acts on. A health check that lies is worse than none, because it causes confident wrong action. Kubernetes names three probes, and the same three questions apply to any supervisor.

| Probe | Question | Action on failure | Must not check |
| --- | --- | --- | --- |
| Startup | Has the process finished starting? | Keep waiting; the other probes do not run until it passes | Anything slow only at runtime |
| Liveness | Is the process wedged beyond self-recovery? | Restart the process | A dependency; a database outage would restart every replica at once |
| Readiness | Should this instance receive traffic right now? | Remove from load balancing, do not restart | Anything that would make every replica unready at once without reason |

A TCP connect probe only proves something accepts connections. A process whose worker threads are all deadlocked can pass it forever, because the kernel completes the handshake on the process's behalf. A health check must exercise the same locks and worker pool as real work, with a short timeout. Grade health with enumerated states (healthy, degraded, unknown, stale, absent) rather than averaging it into a percentage: "95 percent of nodes healthy" is meaningless if the 5 percent are the ones that matter.

### State Is the Hard Part

Stateless components are easy to make reliable: run several, put a balancer in front, replace any that fail. State is where it gets hard, because a copy is not interchangeable with the original until it is proven identical and current.

Many real platforms contain single-instance stateful services with no availability mechanism, so restarting, upgrading or recreating one is downtime, however short. Say so, rather than calling a single-instance recreation a zero-downtime rollout. If the goal is no downtime and no data loss, build the mechanism before you replace anything: spare capacity to run old and new side by side, compatible schemas during the transition, a traffic switch with connection draining, one clear writer at a time, and readiness gating so traffic moves only after the new instance proves it serves.

When state must be replicated with strong consistency, you need consensus (Raft or a Paxos variant). A consensus group tolerates the failure of a minority: three members tolerate one failure, five tolerate two. It does not tolerate losing a majority, and two members are worse than one, because losing either one loses quorum. Run odd numbers, spread members across failure domains, and monitor quorum health directly rather than inferring it from the application above it. [The etcd manual](/docs/etcd/) works through this for the store under Kubernetes.

A backup is a claim that you can recover; a restore is the proof. A checksum that verifies proves the bytes are intact, not that the backup is consistent, bootable or current. Use the database's own consistent backup mechanism (never `cp` a live database's files), back up the whole recovery unit including trust material and credentials, restore into an isolated instance and exercise it, and record the measured recovery time and data loss instead of assuming them. [The Backup and Recovery manual](/docs/backup_recovery/) owns the procedure.

### Restart Policy and Startup Grace

Restarting a process into the conditions that broke it can re-break it. A stateful service that takes minutes to reopen its storage, restarted while peers and health checks hammer it, can wedge again mid-startup. Give stateful services a startup grace period, and act on sustained unhealthiness rather than one failed check (debounce: act on the second consecutive bad check, not the first). Know which supervisor honors your restart policy across a reboot, not only while it is already running. Once restart is survivable, prefer it to repair: rebuilding a component from a known state beats debugging it in an unknown one, provided the work it serves can tolerate the restart.

## Build, Buy, or Adopt

Every capability in the sections above has to come from somewhere, and platform teams face the sourcing decision repeatedly. The choice is about where the team's limited attention goes for years, because most of the cost arrives after the decision.

| Option | What you get | What you carry |
| --- | --- | --- |
| Build | Exactly what you need | Every bug, forever, and the maintenance never ends |
| Buy | The vendor's roadmap and support | Dependence on the vendor's survival and pricing, and their abstractions |
| Adopt (self-hosted open source) | No license fee, full operational control | The project's complexity, upgrade cadence, patches and governance risk. Adopting is buying with engineer-hours instead of money |

### The Differentiation Test

The first question is not "which is cheapest" but "does this capability make us distinct?" Build what differentiates you; buy or adopt everything else. Ask: could ten other organizations use exactly this component unchanged? If yes, it is a product or a commodity, and building it is a choice you must justify. A commodity capability can still be the right thing to build when a specific constraint makes it different in your context; name the constraint, because "our needs are special" is the most common bad reason to build.

### Operating Cost Over License Cost

License and subscription prices are visible, so they dominate discussions they should not dominate. Fill in a three-year total cost of ownership for every option before deciding: license or subscription, infrastructure, initial engineering, ongoing operation and upgrades, on-call and incidents, and estimated exit cost. The option with the zero license fee is routinely not the cheapest once engineering time is counted.

### Exit Cost and the Maintenance Tail

Every choice locks you into something: your own team's code and its authors (build), a vendor's API and pricing (buy), or a project's architecture and community direction (adopt). Estimate the exit cost concretely. Can you export your data in a documented format, and have you tried? How many systems call the dependency's API directly? Which of its quirks do you depend on? What do the contract terms say about notice and deletion?

The cost of building is mostly not the building; it is the maintenance tail of bug fixes, security patches, dependency upgrades, documentation and onboarding, for years. Budget at least two people who can maintain anything you build, from the start, or the tool becomes a black box the moment its one author leaves.

### Judging an Open Source Project Before You Depend on It

For CNCF projects, the sandbox, incubating and graduated levels are a first governance signal; [the CNCF Landscape manual](/docs/cncf_landscape/) explains what each level does and does not promise. For any project, check these signals yourself.

| Signal | What to look for |
| --- | --- |
| Governance | Foundation-hosted or single-vendor controlled; a documented decision process |
| Maintainers | More than a handful, from more than one organization; the project's own bus factor |
| Activity | Steady releases and commits; issues triaged and pull requests reviewed in reasonable time |
| Security practice | A security policy, a disclosure process, signed releases, published advisories |
| Compatibility | Semantic versioning, a deprecation policy, and a record of honoring both |
| Users | Public adopters at your scale, ideally in your kind of environment |
| License | An OSI-approved license, its history of changes, and who holds the copyright |

No single signal decides. A project with one maintainer can be excellent, and a foundation project can be stagnant; the goal is to make the risk visible before you depend on it. [The Open Source Repositories manual](/docs/open_source_repos/) covers the same signals from the publisher's side.

### Hybrids Have Traps Too

A managed version of an open source project buys operations while keeping the interface portable, as long as you use only the upstream interface; every vendor extension you adopt raises your exit cost back toward a proprietary product.

A thin layer you build on top of a bought or adopted product is the normal shape of a platform. Keep it thin: when it starts reimplementing the product's own features, you are building after all, without having decided to.

A fork is the most expensive form of adoption. Fork only with a written plan to upstream the change or retire the fork by a date, and treat an unplanned fork as a finding. Contributing upstream is the cheapest way to make an adopted project fit you, because a patch accepted upstream is maintained by the community and the same patch carried privately is maintained by you alone. Budget time for it explicitly, because it always loses to feature work otherwise.

### A Scorecard, to Make the Reasoning Visible

Score each option 1 to 5 against weighted criteria agreed before anyone scores, so people can argue with a row instead of with the conclusion.

| Criterion | Weight | Build | Buy | Adopt |
| --- | --- | --- | --- | --- |
| Differentiation (does owning it make you distinct?) | 3 | score | - | - |
| Fit to your constraints (scale, compliance, connectivity) | 3 | score | score | score |
| Three-year total cost of ownership (5 is cheapest) | 3 | score | score | score |
| Exit cost (5 is cheapest to leave) | 2 | score | score | score |
| Operating burden on your team (5 is lightest) | 2 | score | score | score |
| Maturity and security posture | 2 | score | score | score |

Multiply and sum, then write two sentences on what would have to be true for the losing option to have won. If those conditions are plausible within a year, record them as "revisit when" in the decision.

:::note
**Worked example: declining a popular platform at small scale.** A team of three operates thirty edge nodes, each running five containers, reachable only over a mesh VPN, with nobody on site. A new hire proposes running a full cluster orchestrator on every node, citing industry practice and future flexibility.

Work it through the test. Differentiation: the orchestrator does not differentiate the team; reliable delivery from hard places does. Fit: a cluster per site adds a control plane, a datastore, certificate rotation and a network overlay to every node, each a new way to fail with nobody there to fix it. Operating burden: three people would now run thirty clusters, each upgrading on the orchestrator's own release cadence. What the team needs: start containers at boot, restart them when they die, update them atomically with rollback, and report health off the box. The host's own service manager running declared container units does all four, and the team already knows how to operate it ([the Podman manual](/docs/podman/) and [the systemd manual](/docs/linux_systemd/) show how).

The decision: do not adopt the orchestrator on edge nodes; use the host service manager with declared units, images pinned by digest, and an install-beside-then-switch upgrade. Revisit when a node needs to run more than about fifteen workloads, when workloads must move between nodes, or when the team grows past six. That last line is what makes the decision honest: not "the orchestrator is bad," but "it solves problems we do not have yet, at a cost we would pay every day."
:::

## How to Measure a Platform

With the platform built and sourced, the last question is whether it is working. Measure what happens to the platform's users first, then the team's own health. Every measure below misleads when you read it alone; pair it with the measure that catches the error.

| Measure | What it tells you | How it misleads alone |
| --- | --- | --- |
| Adoption of paved roads | Whether users find the platform worth choosing | A mandate makes adoption meaningless |
| Time to first deploy for a new service | How much cognitive load the platform absorbs | Fast scaffolding can hide a slow path to production |
| Delivery performance (DORA metrics) | Whether the platform speeds safe change | Throughput without a stability pairing rewards fast breakage |
| Platform SLO attainment | Whether the platform is a reliable dependency | An SLO nobody's users feel measures the wrong thing |
| Toil percentage | Whether the team is engineering or only operating | Self-reported toil drifts downward under pressure |
| Developer satisfaction surveys | What users experience that metrics miss | Survey fatigue and social-desirability bias |

The CNCF Platforms White Paper groups these the same way: user satisfaction and productivity (where it points to the SPACE framework), organizational efficiency (time from request to fulfillment, time to first code change) and delivery (where it points to DORA).

### Delivery Metrics, Briefly

DORA's research program now defines five software delivery metrics: change lead time, deployment frequency and failed deployment recovery time measure throughput; change fail rate and deployment rework rate measure instability. [The Software Teams manual](/docs/software_teams/#the-dora-metrics) owns their definitions, history and pitfalls. For a platform team the rule that matters is pairing: report every throughput number beside its stability number. A deployment frequency that doubles because config-only redeploys started counting, or because one change was split into several with no risk reduced, is a number that misled.

Delivery metrics are lagging: they tell you what already happened. Pair them with leading signals that predict trouble before the lagging numbers move: the number of open exceptions to the paved road, the age of the oldest unpatched base image, the count of services with no owner in the catalog, and the share of deploys that bypassed the pipeline.

### The Platform Engineering Maturity Model

The CNCF Platform Engineering Maturity Model (v1.0, from the TAG App Delivery Platforms working group) gives you a shared vocabulary for where a platform program stands. It rates five aspects (investment, adoption, interfaces, operations and measurement) at four levels: provisional, operational, scalable and optimizing. Use it to find the aspect that lags the others, not to chase a score. A platform with optimizing interfaces and provisional measurement does not know whether its polished portal helps anyone.

### The One Measure to Start With

If you can measure only one thing, measure the time it takes an engineer who has never touched the platform to take a new service from an empty repository to a verified production deploy, following only the documentation, with nobody helping. That single journey exercises scaffolding, pipeline, identity, secrets, observability, documentation and your error messages at once. Run it quarterly with someone new, and write down every place they stopped. That list is your roadmap.

## When It Breaks

A platform fails as a practice before it fails as software. Each entry names the symptom the way you would notice it, the usual causes in order, how to tell them apart, and the fix.

### Teams Build Their Own Version of a Capability You Already Offer

The paved road is slower or less trusted than going around it, or it was mandated instead of offered. Ask two of the teams to walk you through their workaround and time the same job on the paved road. Where the road loses, fix that step first; if the teams never heard of the capability, the fault is discovery and documentation, not the capability.

### A Capability Has Near-Zero Adoption Months After Launch

It was built for a problem the platform team assumed rather than one a team reported. Check whether any team asked for it before you built it. If none did, go find the users and their real journey; do not iterate on a guess. If teams did ask, run the new-engineer journey through it and find where they stop.

### The Same Manual Recovery Happens Every Week

Toil is above the cap, and the fix has been living in a runbook instead of in code. Count the recurrences and the hours over the last quarter. Automate the recovery, or accept and name the ongoing cost in the roadmap so the decision is visible.

### Incident Reviews Keep Ending With "We Restarted It and It Came Back"

A mitigation was recorded as a root cause. Read the last few incident notes and check whether any of them names why the component wedged. Separate mitigation from fix in the incident template, and keep the root-cause question open until someone can explain the failure.

### Two Components Write the Same Table, File or Topic

This is hidden coupling that no import graph shows. Find it by listing the writers for each store, not the readers. Make one of them the single writer, or merge them: they are one service with a network between its halves.

### One Dependency Outage Restarts Every Replica

The liveness probe checks a dependency instead of the process itself, so a database blip makes every replica fail liveness at once. Compare the restart timestamps with the dependency's outage window. Move the dependency check to readiness, and keep liveness about the process.

### A Non-Breaking Change Broke a Consumer Nobody Reviewed

The interface's observable behavior was never documented, so nobody could check the change against it. Find which consumers read the changed field or behavior. Document what the interface promises, then check every consumer against both the old and new behavior before the next change.

### A Configuration Push Takes Down Every Region at Once

Configuration was treated as a safe, non-physical change and rolled out everywhere together. Check whether the change went through the same staged rollout as a software release. Stage configuration rollouts exactly as you stage software, with validation and an automatic stop.

### A Zero-Downtime Deploy of a Stateful Service Caused an Outage

No availability mechanism existed before the change: a single instance was recreated in place. Check whether old and new instances ever ran side by side with a traffic switch. Build spare capacity, a traffic switch and readiness gating first, or schedule the change as a maintenance window and say so.

## Quick Reference

### Platform Launch and Health Checklist

Run this before calling a capability done, and again on a schedule once it is live.

1. Name the capability's users and write down one concrete journey they take through it.
2. State the interface's promise in writing: what is stable, what is not, and the deprecation window for anything you remove.
3. Name the one owning team for the layer, and write the shared-responsibility boundary: what the platform guarantees and what the user still owns.
4. Confirm the platform layer and the instance layer are separable: an upgrade must not be able to touch identity, keys or an operator's declarations.
5. Confirm the reconcile loop handles both directions: creating from the declaration and removing when the declaration removes it.
6. Confirm every cross-process call has a timeout, every retry is bounded and jittered, and retries happen at exactly one layer.
7. Confirm the three health probes ask three different questions, and that liveness never depends on anything outside the process.
8. For anything stateful, confirm there is a tested, measured restore, not only a backup that completes.
9. Decide, before launch, what a successful adoption number looks like and when you will check it.
10. Give the capability a review-by date.

### Rules of Thumb

| Topic | Rule |
| --- | --- |
| Scope | Thinnest viable platform first; grow by problem, not by feature |
| Adoption | Offer the paved road; never mandate it |
| Ownership | One owning team per layer, one writer per data store |
| Dependencies | Point down the stack; break every cycle on the recovery path |
| Convergence | Runtime faults are fixed by the loop; declaration drift is applied by a human after reading the diff |
| Toil | Below 50 percent of team time |
| Retries | Idempotent only, exponential backoff with jitter, budgeted, at one layer |
| Consensus | Odd member counts; three tolerate one failure, five tolerate two |
| Backups | A restore you ran and timed, not a backup that completed |
| Build, buy, adopt | Build only what differentiates you; record "revisit when" |
| Measurement | Pair every throughput number with a stability number |

## Sources

- [CNCF Platforms White Paper](https://tag-app-delivery.cncf.io/whitepapers/platforms/): the definition of a platform, its capabilities, the seven desired attributes, and how to measure success.
- [CNCF Platform Engineering Maturity Model](https://tag-app-delivery.cncf.io/whitepapers/platform-eng-maturity-model/): the five aspects and four maturity levels.
- [DORA: platform engineering capability](https://dora.dev/capabilities/platform-engineering/): the 2025 adoption figures (90 percent of organizations, 76 percent with dedicated platform teams) and the finding on clear task feedback.
- [DORA: software delivery performance metrics](https://dora.dev/guides/dora-metrics/): the current five delivery metrics and their throughput and instability grouping.
- [DORA 2025 report](https://dora.dev/research/2025/dora-report/): AI as an amplifier of existing platforms and practices.
- [Google SRE book, "Eliminating Toil"](https://sre.google/sre-book/eliminating-toil/): the definition of toil and the 50 percent cap.
- [Amazon Builders' Library, "Static stability using Availability Zones"](https://aws.amazon.com/builders-library/static-stability-using-availability-zones/): static stability.
- [Amazon Builders' Library, "Timeouts, retries, and backoff with jitter"](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/): retry amplification, backoff and jitter.
- [OpenGitOps principles](https://opengitops.dev/): the four GitOps principles.
- [Kubernetes documentation, liveness, readiness and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): what each probe does and when it runs.
- [Hyrum's law](https://www.hyrumslaw.com/): observable behavior becomes a dependency.
- [Dan McKinley, "Choose Boring Technology"](https://mcfunley.com/choose-boring-technology): innovation tokens.
- [Team Topologies key concepts](https://teamtopologies.com/key-concepts): the thinnest viable platform and platform teams.
