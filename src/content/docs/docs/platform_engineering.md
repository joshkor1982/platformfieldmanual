---
title: "Platform Engineering Field Manual"
description: "What an internal platform is, how to run it as a product, golden paths, layering, declarative convergence, day-2 operations, build versus buy, and how to tell whether the platform is working."
sidebar:
  label: "Platform Engineering"
  order: 2
---

Download the [Platform Engineering PDF](/field-manuals/platform_engineering.pdf) for offline use, the [EPUB](/field-manuals/epub/platform_engineering.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#platform-engineering-field-manual).

## About This Manual

This manual covers platform engineering as a discipline: what an internal platform is, how to run it as a product (support, documentation, new policy gates, coaching), how to scope the platform team, how to layer it so you can upgrade and repair it, how declarative convergence and day-2 operations keep it healthy, how to decide whether to build, buy or adopt a capability, and how to measure the result. It does not teach a single tool. The tool manuals do that, starting with [the Kubernetes manual](/docs/kubernetes/). [The CNCF Landscape manual](/docs/cncf_landscape/) maps the open source projects of the CNCF (Cloud Native Computing Foundation) that you choose between. [The Software Teams manual](/docs/software_teams/) owns team structure, agile practice and the DORA delivery metrics that this manual uses (DORA, DevOps Research and Assessment, is a research program that studies how software teams deliver).

It is for engineers who build or run a shared platform for other teams, or who are about to. There is no version to pin, so the manual uses mostly checklists and decision tables: run them against your own platform and read the result the way you read command output. The research figures and foundation documents cited here (the CNCF Platforms White Paper v1.0, the CNCF Platform Engineering Maturity Model v1.0 and the 2025 DORA report) were checked against their published sources on 2026-12-09. Where to start: to plan a platform, read [Platform Definition and Core Attributes](#platform-definition-and-core-attributes) and [Platform as a Product](#platform-as-a-product). To roll out a new security or compliance check, go to [Add a New Gate Without Breaking Teams](#add-a-new-gate-without-breaking-teams). To choose between a tool, a vendor and your own code, go to [Build, Buy, or Adopt](#build-buy-or-adopt). When the platform is in trouble, go to [Failure Modes and Fixes](#failure-modes-and-fixes). Before a launch, run the checklist in [Quick Reference](#quick-reference).

## Platform Definition and Core Attributes

A platform is a set of capabilities, offered through stable interfaces, that lets other engineers build and run software without understanding the substrate (the machines, networks and services underneath). The CNCF Platforms White Paper defines it in one line: "an integrated collection of capabilities defined and presented according to the needs of the platform's users." Three ideas in that definition matter most.

**Capabilities**, not components. "You can get a database with backups and point-in-time recovery" is a capability. "We run PostgreSQL" is a component. Users want the first; platform teams tend to describe the second.

**Stable interfaces** means the platform makes promises: an API, a schema, a pipeline template, a command-line tool, a naming convention. With enough users, every observable behavior becomes something someone depends on, whether you promised it or not. This observation is called Hyrum's law. For example, if your API always returns a list in creation order, some caller will depend on that order even though you never documented it. Decide on purpose what you promise, and version that promise.

**Without understanding the substrate** means the platform takes complexity off the user. A platform that requires every user to understand admission control, certificate rotation and storage classes has not removed any complexity; it has moved the complexity into a different repository.

The white paper lists seven attributes of a good platform: it is run as a product, it has a good user experience, it is documented with a real onboarding path, it is self-service, it reduces users' cognitive load (the amount of the system a person must hold in their head to get work done), its parts are optional and composable, and it is secure by default. The rest of this manual shows how to reach those attributes. The figure shows a small delivery platform where one change follows the golden path from request to running service.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/platform_engineering-light.svg" alt="A platform in four layers. At the top are its two kinds of users: an application team that wants speed and an auditor who wants evidence. 1: the application team asks the golden path, the platform's one self-service interface of templates, an API and a command-line tool, and never calls the tools behind it. 2: the golden path configures the shared pipeline. 3: the pipeline builds and signs the artifact and pushes it to the registry. 4: the pipeline deploys it to the cluster, which runs on cloud or bare metal. 5: the cluster sends its logs to observability, which also keeps a record of each deploy, and the auditor reads that evidence there without asking the team. A dashed card marks the team's own tooling: an unsupported exit that stays open and tells the platform team where the golden path falls short." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/platform_engineering-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The application team only ever calls the golden path, the platform's supported, ready-made route; the pipeline, registry and cluster behind it can change without changing anything the team wrote. The same path that gives the team speed leaves the evidence the auditor needs, and the exit to the team's own tooling stays open.</figcaption>
</figure>

### Patterns Mistaken for a Platform

Some setups look like a platform but do not work like one. Use this table to recognize them in your own organization.

| Looks like a platform | Is actually |
| --- | --- |
| Capabilities delivered by filing a ticket and waiting for a human | An operations team with a catalog |
| A route users are forbidden to bypass | A mandate, which stops getting honest feedback as soon as it starts |
| Twelve well-run tools with no shared identity model, pipeline, or way to get logs out | Twelve products |
| A platform built and judged by the platform team's own preferences | A platform for the platform team |

### Start With the Thinnest Viable Platform

The thinnest viable platform, a term from the book *Team Topologies*, is the smallest set of capabilities that measurably speeds up its users. Build that first, then grow it by problem, not by feature. Sometimes it is a wiki page and a shared pipeline template. The common failure is building the large version, with a portal and a service catalog, before anyone has confirmed that a team needs it.

### Platforms Are Layered

Every platform sits on another platform. The cloud or bare metal is a platform for your infrastructure layer, the infrastructure is a platform for the cluster, the cluster is a platform for the golden paths, and the golden paths are a platform for the applications. A golden path is the supported, ready-made route for a common job, such as creating a new service; [Golden Paths, Not Mandates](#golden-paths-not-mandates) covers it. "The platform" is relative: it is whatever layer you own and offer to the layer above. [Layer the Platform](#layer-the-platform) covers layering in depth.

## Platform Engineering Role Lineage

Platform engineering is the newest name for an old job. Each generation of the job kept what came before and added one idea. The history tells you what a platform team is for, and helps you tell a real platform from an operations department with a new name.

| Role | Unit of work | What it added | Typical failure |
| --- | --- | --- | --- |
| System administrator | The host | Custody: a named owner for each machine's health | The snowflake server: a unique, hand-built host nobody can rebuild |
| Systems engineer | The designed system | Intent: requirements, interfaces, verification | The diagram that no longer matches the real system |
| Site reliability engineer (SRE) | The service and its SLO (service level objective) | Measurement and automation: error budgets, a cap on toil | An on-call rotation renamed SRE with neither |
| Platform engineer | The capability offered to other teams | The product stance: self-service, with users who have a choice | The mandated platform everyone works around |

The SRE terms in the table are defined where this manual uses them: SLO and error budget in [Start From an SLO Target](#start-from-an-slo-target), and toil in [Toil and the Operations Ceiling](#toil-and-the-operations-ceiling).

Each role is still underneath the next. A good platform engineer is still a good system administrator who knows how a host boots, how permissions work and how to restore from backup.

The platform model is now common. In the 2025 DORA report, 90 percent of surveyed organizations used an internal developer platform and 76 percent had a dedicated platform team. The question is no longer whether to build a platform; it is how good the platform is. The same report describes AI tooling as an amplifier: it speeds up teams with solid platforms and practices, and exposes weaknesses in teams without them.

### Six Habits Every Platform Engineer Needs

In every generation of the role, the same few habits separate engineers whose systems stay up from engineers whose systems surprise them. Later sections apply each habit; this list states each one once.

* **Prove function, not process.** Merged is not deployed, deployed is not working, and a green pipeline is a claim about the pipeline. Only behavior you observe at the receiving end counts. Keep the three claims separate in every status update, because many incidents start when one claim is true and the next is not.
* **Make silent failure loud or impossible.** The dangerous failures are the quiet ones: a publish call that returns success into a dead connection, a container that is up and doing nothing, a denied request that is logged by neither side. List them, then remove each one or add an alarm for it.
* **Prefer declared state to performed steps.** Describe what should be true and let a loop make it true. Do not write a sequence of actions that assumes a starting point.
* **Keep one fact in one place.** Every version pin, address and policy has one authoritative home. Copies drift apart.
* **Never lose access.** Every change to a remote system keeps a recovery path open that does not depend on the thing being changed.
* **Write for the operator at 3 a.m.** Every error message, runbook and alert assumes a tired reader with no context who cannot ask you.

## Platform as a Product

Treating the platform as a product means applying product management to an internal offering. The platform has users, the users have a choice, and the team's job is to give them good reasons to choose it.

An internal platform earns no revenue, so it can seem strange to call it a product. Its value is the cost it removes from other teams: the hours they do not spend building pipelines, waiting for a security review or learning a cluster. To deliver that value, run the platform the way a good product team runs a product, with empathy for its users: understand their problems before you choose a solution, and judge your work by what changes for them. It also sets the budget rule: every capability must remove more cost from other teams than it adds to the platform's running cost.

| Habit | What it means in practice | The mistake it prevents |
| --- | --- | --- |
| Know your users and their journeys | Map concrete journeys: create a service, deploy a change, add a secret, find out why a request failed, roll back. Time them | A journey that takes three days and four chat threads is a platform defect even if every component is healthy |
| Measure adoption, not existence | A capability nobody uses is a cost with no return | Counting what you built instead of what people chose |
| Build the roadmap from user pain | DORA's platform research found "clear feedback on the outcome of my tasks" was the platform characteristic most tied to a positive user experience | Treating error messages as polish instead of the top investment |
| Offer, do not impose | Make the supported route the one teams choose; [Golden Paths, Not Mandates](#golden-paths-not-mandates) shows how | Teams that work around the platform instead of telling you what is wrong |
| Retire things on purpose | Give every capability a review-by date; if no team will take over a capability, plan to retire it | A platform that only ever grows |

### Two Users, Not One

A platform has two kinds of users who want different things. Application engineers want speed and low cognitive load. Operators, security reviewers and auditors want control, evidence and predictable behavior. A good platform satisfies both with the same mechanism. For example, when the golden path enforces policy, signs artifacts, records each deploy and sets up observability by default, the engineer gets speed and the auditor gets evidence, and neither has to ask the other for anything. Look for the mechanism that makes the compliant path the fast path. Most of platform design is finding that mechanism.

### Two Ways to Get It Wrong

Most organizations that struggle with delivery tooling sit at one of two extremes. Neither improves delivery.

**Every team builds and runs its own delivery tooling.** "You build it, you run it" is sometimes read to mean that a team must also build and operate the tools that deliver its application. Each team then carries a pipeline, a registry and a scanner on top of its product, and the tools fragment, so onboarding and moving between teams are slow. Worst, the organization cannot apply a control everywhere: automating one security check in thirty separate pipelines is so much work that it often does not happen.

**The platform as a service ticket.** A central team owns the shared tools and every configuration in them. To add a test stage or change a quality gate, an application team files a request and waits. The wait discourages small improvements, and the central team must grow with every team that adopts the platform, because every change passes through one of its people.

The platform you want sits between the two: the platform team owns the shared capabilities and the controls built into them, and each application team configures its own delivery flow through self-service.

| | Every team builds its own | Platform as a service ticket | Self-service platform |
| --- | --- | --- | --- |
| Who configures a team's pipeline | The team, from nothing | The central team, on request | The team, through platform templates |
| Where security controls run | Wherever each team remembered to add them | In the central configuration | In the templates, for every team by default |
| What grows as more teams adopt it | The number of separate toolchains | The central team's staff | The platform's capabilities |

### A Platform Built for Its Operators

A third trap is quieter. Many platform teams grow out of infrastructure teams and optimize what they know best: the experience of the people who run the platform. The platform is easy to upgrade but hard to use, and its documentation explains how it works instead of how to get a job done. To check, take the last few design decisions and ask whose time each one saved. If the answer is usually "ours," the platform serves the wrong users.

### Support and Documentation Are Product Features

Support cost grows with adoption unless you design it down, and for a platform funded by the money it saves other teams, a large support staff consumes the savings. Treat documentation and the support channel as features.

* **Documentation is the first place users get help.** Each team inside the platform writes the pages for the capability it owns. A small group, often one or two people, curates them: it reviews changes for accuracy and style, keeps pages easy to find, and records training on common jobs.
* **Questions go to a public chat channel, not a ticket queue.** A ticket hides the answer from everyone except the person who asked. A public answer helps every reader, and experienced users soon answer each other.

A single question moves through these steps:

1. A user asks in the public channel.
2. If the platform's training covers the question and the user has not taken it, point them to the training.
3. Otherwise, answer with a link to the page that covers the question. If that answers it, the conversation ends.
4. If not, the platform team that owns the capability joins. If the cause is a defect, open an issue and work it with the user. If not, answer the question and then fix the page.

Each answer tests a page, so the documentation improves with every question. A question that comes back every week means a page is missing or hard to find.

### Name the Product and Run It in the Open

Users judge the platform by how its team behaves as well as by what it ships. Three practices build the trust that adoption depends on.

* **Name each platform product.** A capability called "the CI server" (CI is continuous integration, the automatic build and test of every change) tells users nobody is invested in it. A name, a one-sentence mission and a page of its own make the product easy to find and discuss, and give its team an identity.
* **Report incidents openly.** Announce an outage in the public channel and post updates until it is resolved. Then publish a blameless postmortem (a review of what happened and what will change, without blaming people) and announce it as widely as the outage.
* **Use the platform to build the platform.** Deliver platform changes through the platform's own pipeline, so the team meets its own defects first. Keep a bootstrap path that does not need the platform; [The Dependency Direction Rule](#the-dependency-direction-rule) explains why.

## Golden Paths, Not Mandates

A golden path (also called a paved road) is the supported route through the platform for a common job, such as "create a new HTTP service and get it to production." It is the alternative to a mandate, a route that teams are forbidden to bypass. The table compares the two.

| | Golden path | Mandate |
| --- | --- | --- |
| How users reach it | They choose it because it is easiest | They are forbidden to bypass it |
| What an exit tells you | A real gap in the golden path, worth investigating | Nothing; exits are prohibited, so you cannot tell who struggles |
| How it fails | A path built for a job nobody asked about, so nobody takes it | A path everyone works around in secret |

Build the golden path end to end before you build it wide. A thin vertical slice through every layer (scaffold, build, sign, deploy, observe) for one common case teaches more than a design that handles every case on paper and ships nothing. [The CI/CD Pipelines manual](/docs/pipelines/) covers the build and deploy stages of that slice, and [the Backstage manual](/docs/backstage/) covers templates that scaffold a new service.

### Make the Right Thing the Easy Thing

A golden path works when the practice you want is also the one that takes the least effort. The path carries opinions, defaults chosen because they lead to better delivery:

* **Trunk-based development**: everyone integrates small changes into one main branch (the trunk) at least daily.
* **Continuous delivery**: every change that passes the pipeline is ready for production.
* **Ephemeral workloads**: instances are replaced, not repaired in place.
* **Loose coupling**: a team deploys its service without coordinating a release with other teams.
* **Zero trust**: every request is authenticated and authorized, whatever network it comes from.

Conflicting practices get no special support. A team that wants long-lived release branches can still use them, but it does more work. Do not forbid them outright, or teams that are not ready yet cannot adopt the platform at all. Aim for adoption by pull (teams come because the path is better), not by push (a policy sends them). Even if the organization plans to require the platform later, build as if it never will: the goodwill from voluntary adoption keeps teams with you through the platform's early failures.

**Build the organization's non-negotiables into the path.** Work with security, compliance and audit to turn their requirements into automated checks in the templates: dependency checks, security scans, a compliance gate and a record of each deploy. A team on the path meets those requirements with no extra work. A team off the path must build and prove each control itself. That difference in effort, not a mandate, brings teams to the path.

**Give templates two levels of control.** The enforced parts (data collection, scans, compliance checks and business rules such as blocking unapproved changes during a declared change freeze) run whatever the team chooses.

| Level | What the team does | Example |
| --- | --- | --- |
| Declarative options | Sets a few named options in a small configuration file | Turn on test coverage reporting; choose the deploy target |
| Escape hatch (a documented way past the options) | Adds its own scripts for needs the options do not cover | An older application that needs a custom build step |

The escape hatch trades simplicity for flexibility. It never skips a control.

**Accept contributions from users.** When a team needs support for a common technology the path does not cover yet, let it contribute that support to the platform's repository. This is inner source: open source practices used inside one organization. Accept contributions that fit the platform's mission; once merged, the owning platform team maintains them.

### Add a New Gate Without Breaking Teams

A gate is a pipeline check that stops a change that fails it, such as a new security scan or a stricter compliance rule. Many existing applications were built under manual review and will fail a new gate. Switch it on as blocking and most pipelines fail on the same day, so teams look for a way around the platform. Never block, and the gate means nothing. Roll the gate out in stages instead:

1. **Announce.** Tell every team, in every channel they read, what the gate checks, why, and the date it starts to block.
2. **Warn.** Turn the gate on in warning mode. Failing changes still pass, with a warning that names the check, links to the fix and states the blocking date.
3. **Block.** On the announced date, the gate stops changes that fail it.
4. **Grant exceptions with an end date.** For older systems that cannot comply in time, record an exception with an owner and an expiry date, and help the team comply before it expires.

The table shows one possible timeline for a new dependency scan. Fit the durations to your teams' release cycles; the order of the stages matters more than the number of weeks.

| Week | Stage | What teams see |
| --- | --- | --- |
| 0 | Announce | A channel post and an email: the scan, why it matters, and the blocking date in week 8 |
| 4 | Warn | Failing pipelines still pass, with a warning that the check blocks from `<date>` and a link to the fix |
| 6 | Review | The platform team contacts every team that still warns and records exception requests |
| 8 | Block | Failing pipelines stop; teams with an approved exception pass until its end date |
| 8 to 20 | Close exceptions | Each exception ends on its date; the platform team helps those teams fix the findings |

The number of teams still warning in week 6 tells you whether the blocking date is realistic before you reach it.

## Decide What the Platform Team Owns

A platform team must know exactly what it owns, because outages often start in parts nobody owns. Write down the answer for each row. If the team cannot answer a row from a document, without asking a person, it does not own that dimension yet.

| Dimension | The question | Write down |
| --- | --- | --- |
| Layers | Which layers of the stack does the team build and run? | The list: host operating system, network and mesh, cluster or runtime, delivery pipeline, identity and secrets, observability. One owning team per layer, even when many contribute |
| Interfaces | What does the team promise to the layer above? | APIs, schemas, templates, SLOs. The platform team owns the interface even when application teams own what runs through it |
| Lifecycle | Who carries a capability from design through deletion? | One owner across design, build, operate, upgrade, deprecate and delete ([Day-2 Operations](#day-2-operations)) |
| Failure | What happens when this layer fails, and what do its users see? | Decided in design, not discovered during the incident |

### The Shared Responsibility Boundary

State what the platform guarantees (the node is patched, the certificate renews, the pipeline signs the artifact) and what the user still owns (the application's correctness, its data schema, its dependency choices). If the boundary is not written down, each side assumes the other side handles the work in between.

### Boundaries of Platform Ownership

An application's business logic, its data model and its user-facing SLO target belong to the team that owns the service. The platform provides the means to define and measure an SLO (a service level objective, the target for a measured indicator such as "99.9 percent of requests succeed"); it does not set the target. A platform that takes over application decisions becomes a bottleneck that every product change waits on.

### Write a Mission and Refuse Most Ideas

The ownership table says what the team owns today. A mission and a vision decide what it takes on next. The mission says what the platform exists to do, for example "help every team deliver to production safely, at least daily." The vision says what using it should feel like, for example "a delivery path teams would choose even if they had another option."

A centrally funded platform is under steady pressure to add features because they would be interesting to build. Test each proposal against the mission and its reach: does it lower the cost of delivery for most teams, or solve a problem only a few teams have, or none has reported? A drag-and-drop service designer looks good in a demonstration, but if most teams create a service twice a year, it is a permanent cost with little return. Enough features like that and the platform costs more than it saves. Say no, or point the few teams to the escape hatch.

Also write down what sits next to the scope but outside it. For example, a delivery platform might own everything from version control to deployment, and connect to, but not own, production observability and work tracking.

### Organize Platform Teams Around Capabilities

With the scope fixed, split it into capability domains and give each domain to one small team. For a delivery platform the domains might be version control, continuous integration, security scanning, artifact storage and delivery metrics. Each team has a product owner who aligns its roadmap with the platform's mission, and the team is accountable for its capability's reliability and user experience. This is the one-owner rule from the table above, applied inside the platform.

Put an abstraction layer between users and each domain's tools. Users call the platform's interface (a template option, a command, an API), not the tool behind it, so the team can replace the tool without changing anything users wrote. Without that layer, your first tool choices stay with you for years. [Recognize a Leaking Abstraction](#recognize-a-leaking-abstraction) shows how to tell when such a layer stops working.

### Consolidate Existing Tools by Expand and Contract

Most platforms start in an organization that already has several version control systems and many build and deploy tools. You do not get to one platform by announcing it. Use expand and contract:

1. **Expand.** Take over the operation, and the cost, of the teams' existing tools.
2. **Build.** Add the capabilities the platform still lacks for those teams.
3. **Migrate.** Move teams to the platform one at a time, and help each one move.
4. **Contract.** Retire each old tool once nobody uses it.

The first step matters most: once the platform team pays for the old tools, it has a direct reason to finish, and no team is asked to move before the platform can carry its work. If a few teams still decline after most have moved, return the old tool's running cost to their part of the organization, so the people who decide can see what staying costs. This is the strangler fig pattern from [Start Simple and Grow by Adding](#start-simple-and-grow-by-adding), applied to tools instead of traffic.

## Layer the Platform

Once you know what you own, the next question is how to arrange it so each part can change, fail and be repaired on its own. Every component can fail, and every component costs attention to understand, upgrade and debug. Simplicity is a reliability property and a staffing decision, not a matter of taste.

### Start Simple and Grow by Adding

John Gall observed that a complex system that works is invariably found to have evolved from a simple system that worked (Gall's law). A complex system designed from scratch and delivered as one release tends to arrive late, fit nobody's workflow and get abandoned.

* Ship the smallest working version that handles the common case end to end.
* When the simple system needs a new capability, add it to the working system. A careful refactor is better than a rewrite; a rewrite throws away every bug fix that is now invisible in the old code.
* Avoid the big-bang migration, where everything moves at once. Move traffic to the new system one route at a time until nothing calls the old one, then retire the old one. This is the strangler fig pattern, named after a plant that grows around a tree until it replaces it. Finish the migration: if the old system never retires, you run two systems.

### Essential Versus Accidental Complexity

Essential complexity belongs to the problem (a fleet that must work offline, data that must be retained for years). Accidental complexity belongs to the solution (three configuration formats, a deploy script that only works from one laptop). You cannot remove essential complexity, only place it sensibly. You can and should remove accidental complexity. For each component, ask three questions:

* What requirement does this serve? If nobody can name one, it is accidental.
* If this were removed tomorrow, what breaks, and for whom?
* Is this here because the problem needs it, or because the last tool needed it?

Set complexity as a numeric budget, not a wish: "a new service reaches production through at most one documented path," or "the platform supports at most two container runtimes." A number turns "should we add this?" from a debate about preference into a question about what you remove to make room for it.

### The Layer Table

Most platforms divide into the layers below. Each layer changes for its own reasons and on its own schedule.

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

An interface is the contract one layer offers the layer above it. A clean interface hides how the layer below does its job, and has four properties:

* **Narrow**: it exposes only the few operations the layer above needs, which makes it cheaper to keep stable.
* **Versioned**: it states which contract version it implements, in a form callers can read cheaply.
* **Documented by tests**: the provider runs tests that pin the behavior that matters, ideally consumer-driven contract tests, where each consumer writes down what it expects ([the Testing manual](/docs/testing/) covers them).
* **Honest about what is observable**: decide what you promise, document it, and retire undocumented behavior through a deprecation window rather than silently.

Prefer a narrow waist, one shared interface that everything connects through (one API, one schema, one event stream), over many point-to-point integrations. N components integrated pairwise create up to N x (N - 1) / 2 contracts. For example, ten components connected to each other need up to 45 contracts; connected through one shared interface, they need ten. The coupling hides in those extra paths.

Every layer and every interface has exactly one owning team. Shared ownership is no ownership: when two teams both own a layer, each assumes the other is watching it. Data needs the same clarity: give each piece of state and each schema one clear authority, so that two controllers never fight over the same value. Several producers can share a topic or a store when the ownership boundaries, concurrency rules and event contract between them are written down. When they are not, components that write the same table, file or topic are tightly coupled, and an import graph does not show that coupling.

### The Dependency Direction Rule

Dependencies point down the stack, never up. The host layer never needs the orchestration layer healthy to boot; the connectivity layer never needs the observability pipeline to establish a tunnel. The rule matters most during recovery: if the layer you need to fix depends on a layer above it, you have a circular dependency that only appears when both are down.

Common cycles to look for:

* The secret store runs on the cluster, and the cluster needs secrets from the store to start.
* The DNS for the management network is served by a container on the cluster you are trying to repair.
* The VPN that gives you access to the hosts is configured by the configuration server that runs behind that VPN.
* The deploy pipeline pulls its runner image from the registry it is about to upgrade.

Draw your recovery path's dependency graph and mark every cycle. Each cycle needs a break: a static fallback, a second path, or a bootstrap procedure that does not need the cycle intact. The Amazon Builders' Library calls the goal **static stability**: a layer keeps working, on its last known good state, when the layer that configures it is unavailable.

### Separate Mechanism From Policy

Mechanism is how something is done; policy is what should be done. An admission controller (a component that checks each request to an API before the request takes effect) is mechanism; the rules loaded into it are policy. A configuration management engine is mechanism; the inventory and variables that describe each site are policy. When you separate them, policy changes without a code change, you test the mechanism once and reuse it for many policies, and reviewers read a policy change as a diff of data instead of a diff of code.

Watch for policy inside mechanism: a hard-coded retention period, a default timeout every caller overrides, a site name embedded in a role. A default that every environment overrides is a bug in the default; fix the default instead of maintaining the overrides.

When one grant needs several linked artifacts (a certificate, an access entry, an audit sink, a connection bundle), generate all of them from one declaration. If you can only keep things consistent by remembering to, eventually you will forget.

### Prefer Boring Technology

Dan McKinley's essay "Choose Boring Technology" gives each organization a few innovation tokens, a fixed allowance to spend on new, unproven technology; everything else should be boring. Boring does not mean old; it means a technology whose failure modes are well known. Use the boring option unless the new one solves a problem the boring one cannot, and you can name that problem. Spend tokens on the problem that makes your platform different, never on basic infrastructure, and count the full operating cost: who gets paged, how it upgrades, how it backs up, how someone debugs it at 3 a.m.

### Recognize a Leaking Abstraction

An abstraction is a layer that hides the details of the layer below, such as a deploy template that hides Kubernetes objects. Every abstraction leaks some detail through. Your job is to notice when the leak costs more than the abstraction saves.

| Sign | What it means |
| --- | --- |
| Users must understand the layer below to use the layer above | The abstraction is not hiding anything |
| The escape hatch (the documented way to bypass the abstraction) becomes the common path | The model does not match what users need |
| Errors come from the wrong layer | A low-level error with no translation into the abstraction's terms |
| An operation that looks cheap is expensive underneath | A "list all" that sends a request to a thousand backends |
| The documentation must explain the internals for users to succeed | The implementation has become part of the interface |

There are three honest fixes: make the abstraction model what users need, narrow its promise and document the boundary, or remove it, because a thin wrapper that leaks everywhere costs more than direct use of the layer below. Treat an administrative interface (a status endpoint, a debug API) as load on the system: allow only its one legitimate consumer to reach it, and treat an unauthenticated admin endpoint as an outage risk as well as a security hole.

## Declarative Convergence

Layers and interfaces describe the shape of a platform; declarative convergence is how most modern platforms keep that shape true over time. You declare what should be true, and a loop keeps making it true. For example, "run three copies of this service" is a declaration. "Start a copy, then another, then another" is a sequence of steps. If one copy dies, the declaration still says three, so the loop starts a new copy; the sequence has already finished and does nothing. Kubernetes controllers, Ansible plays, GitOps agents and Terraform plans all work this way.

### The Reconcile Loop

A reconcile loop repeatedly observes actual state, compares it with the declared desired state and acts to close the difference. Every implementation makes five design decisions.

| Decision | What to get right |
| --- | --- |
| Where the declaration lives | Exactly one place: a Git repository, an API server's database, a file on the machine |
| How actual state is observed | By querying the real system, never by trusting the loop's memory of what it did last time |
| What actions are allowed | Create, update, delete, each with its own risk |
| How status is recorded | Somewhere humans and other loops can tell converged from stuck |
| When the loop runs | On a timer, on an event, or both; events make it fast, and a periodic full check (resync) makes it correct even if an event is lost |

The common tools make these decisions differently.

| Tool | Declaration lives in | Observes by |
| --- | --- | --- |
| Kubernetes controllers | Objects in the API server (`spec`) | Watches plus periodic resync against real resources |
| [Ansible](/docs/ansible/) | Playbooks, roles, inventory | Each module checks the target before acting |
| GitOps agents ([Flux](/docs/flux/), [Argo CD](/docs/argocd/)) | Manifests in Git or an OCI artifact (a package in the Open Container Initiative format, stored in a container registry) | Comparing rendered manifests with the cluster |
| [Terraform and OpenTofu](/docs/terraform/) | Configuration plus recorded state | Provider refresh during `plan` |

Ansible and Terraform converge once per run. To make them reconcile continuously, you add the loop yourself (a systemd timer, a scheduled job in your continuous integration system, a pull agent). GitOps formalizes the continuous version. The OpenGitOps principles require that desired state is declarative, versioned and immutable, pulled automatically by an agent, and continuously reconciled; a setup missing any of the four is not GitOps.

### Idempotence

An operation is idempotent if doing it twice has the same effect as doing it once. Idempotence makes a reconcile loop safe to run forever, and makes a retry safe after a crash: you do not need to know where the run stopped, you run it again from the top.

A task that always reports "changed" hides real changes. If no task can ever report a clean no-op, a reviewer cannot tell "nothing drifted" from "something drifted." Fix such tasks so they report "changed" only when they changed something.

Creating from a declaration is the easy half. If removing an entry from the declaration does not remove what it created, the system collects orphans (leftover resources nothing declares). For example, you remove a team's access grant from the declaration, but the service that was created for that grant keeps running with the old credential. Every run reports success, yet the access still works. That is a security bug that looks like convergence. Three checks catch it:

* Test the remover against the creator with one test that reads both and asserts they agree on names and paths.
* Treat "if the file exists, delete it" as a weak guard: a wrong path never exists, so the remover reports a clean removal that did nothing.
* Revoke where the credential is checked, not where it is stored. A credential placed by convergence exists everywhere convergence put it, and deleting files does not touch a copy someone already took. Remove the grant or invalidate the credential at every service that verifies it, then prove that an old copy is rejected. Clean up the distributed copies as a separate task.

### Convergence Versus One-Shot Scripts

A one-shot script runs a fixed list of steps once. A convergent declaration describes an end state and can run any number of times. The table shows why the difference matters.

| Property | One-shot script | Convergent declaration |
| --- | --- | --- |
| Starting point | Assumed | Observed |
| Rerun after partial failure | Unsafe or undefined | The recovery procedure |
| Second run on a healthy system | Often harmful | A no-op |
| Drift visibility | None | Each run reports the difference |

A short bootstrap script that gets a machine to the point where a convergence tool can run is fine. Describe everything after it as state. When you must write a script, make it convergent by hand: check before each action, act only on a difference, and exit with a status that distinguishes changed, already correct and failed.

### Drift: Detect, Then Decide Who Acts

Drift is any difference between desired and actual state that convergence did not cause: someone edited a file during an incident, a console click changed a setting, a package updated itself. Every convergence tool has a dry-run mode, which reports what it would change without changing anything. A dry run on a schedule is a drift detector. Track drift as a number: the count of drifted resources per environment, and the days since each environment was last rebuilt from scratch.

Each tool has its own dry-run command, and each gives a result a scheduled job can alert on.

To check Terraform or OpenTofu, run a plan with detailed exit codes. Exit code 0 means no changes, 1 means an error, and 2 means changes are present. With OpenTofu, replace `terraform` with `tofu`.

```console
$ terraform plan -detailed-exitcode
```

To check Ansible, run the playbook in check mode with diffs and read the `changed` count in the play recap. Review the playbook before you trust the result. A task marked `check_mode: false` runs normally and can change the target even with `--check`. A module that does not support check mode is skipped, and a task that depends on a skipped task's result may not evaluate correctly, so a count of zero can mean the check did not cover everything. Record the skipped tasks alongside the `changed` count, and use dedicated read-only checks for roles that do not support check mode.

```console
$ ansible-playbook <playbook>.yml --check --diff
```

To check plain Kubernetes manifests against the cluster, use `kubectl diff`. Exit code 0 means no differences, 1 means differences were found, and higher values mean an error.

```console
$ kubectl diff -f <manifest-directory>/
```

To check an Argo CD application, use `argocd app diff`. Exit code 0 means no diff, 1 means a diff was found, and 2 means an error.

```console
$ argocd app diff <app-name>
```

To check a Flux Kustomization against local manifests, use `flux diff kustomization`. Exit code 0 means no differences, 1 means differences were found, and higher values mean an error.

```console
$ flux diff kustomization <kustomization-name> --path <manifest-directory>
```

Split differences into two kinds, because only one kind should be corrected automatically.

| Difference | Meaning | Who acts |
| --- | --- | --- |
| Runtime fault | Actual state degraded while desired state is unchanged (a crashed process, a deleted pod) | The loop, automatically, immediately |
| Declaration drift | The desired state itself moved (someone edited the declaration, or a new version was committed) | A human reviews and approves the change before it reaches the source the loop applies from |

A watchdog that restarts a dead container is correct. A loop that applies a configuration change nobody reviewed, because someone edited a file, can cause an outage when nobody is watching. Review a declaration change, diff included, before it enters the source the controller watches. In GitOps that review is the merge request: once approved, the controller may apply the change automatically under the rollout policy and keep repairing runtime faults. Add a separate approval for the apply step only for changes whose risk warrants it. If a templated secret's diff shows a value changing to blank, a variable the template reads is almost always unset, and a real apply would wipe a live credential. Never apply until the diff is clean.

### The Limits of Convergence

Convergence describes a shape. It does not describe a sequence or a one-time transformation, and it does not make side effects safe by itself.

* **Ordering.** Sometimes a dependency must exist first (a database before the app that connects to it, a certificate authority before the certificates it signs). Convergence handles ordering in one of three ways: eventual retry (tolerates failure, but produces noisy errors), explicit dependency graphs (clear, but couples the parts), or ordered phases (simple, but an early failure leaves the rest untouched). Pick one on purpose.
* **Data migrations.** "The schema should have a column called `region`" is declarable. "Populate it from the old field, converting three legacy formats" is a one-time transformation with an order and a point of no return. Treat migrations as forward-compatible, resumable steps, and back up before running them.
* **Imperative side effects.** Sending a notification, charging a card, rotating a key at a certificate authority: none of these is naturally idempotent, and a loop that triggers one on every run repeats the side effect. Guard each one with a durable record of what has already been done. Make the guard check the real condition, not a stand-in for it. For example, a keypair is two files, so a guard that checks only one of them breaks a recovery path.
* **Things that must never be converged.** A machine's private keys and locally generated secrets: convergence may create them once, but must never overwrite them, because the declaration does not hold the values. Make "create if absent, never replace" explicit, and test it by running convergence twice and checking that the key is unchanged.

## Day-2 Operations

Convergence keeps a capability in its declared shape. Day-2 operations is everything else that happens to the capability after it first ships: running it, upgrading it, watching it degrade and retiring it. The name comes from a common split: day 0 is design, day 1 is the first install, and day 2 is everything after. A platform team that ships day-1 features and leaves day 2 to whoever is on call has built something that looks good in a demo and costs more every month after.

### The Full Lifecycle, One Owner

One team owns each capability through every stage below.

| Stage | What owning it means |
| --- | --- |
| Design | A documented reason for the capability and its interface |
| Build | Code plus tests, reviewed before it merges |
| Operate | On-call, runbooks and dashboards that answer "is it healthy" without reading source |
| Upgrade | A tested path from the current version to the next, on the upstream's own schedule |
| Deprecate | A stated notice period, an announced date, a migration note |
| Delete | The capability is gone, not merely undocumented |

"You build it, you run it" applies to platform teams as much as to application teams. A team that builds a capability and hands it to someone else to operate loses the incentive to keep it simple, because someone else feels the cost.

### Toil and the Operations Ceiling

Google's SRE book defines toil as manual, repetitive, automatable, tactical work with no enduring value, and caps it at 50 percent of an SRE's time; above that, the team is operating, not engineering. If a human performs the same recovery every week, the recovery belongs in code, not in a runbook that says "do this by hand again."

### Runbooks That Work Under Pressure

A runbook is a written procedure for one operational task. Someone tired, interrupted and unfamiliar with the system reads it, so write for that reader. [The Platform Triage manual](/docs/platform_triage/) covers the triage side; these rules cover what the platform itself must do.

* Every error message names the next command to run, not only what failed.
* Show faults where someone already looks. With no metrics system, a failed unit in the service manager's own status output is the signal that is always there.
* Steady state needs no human: logs rotate, caches limit their own size and old data is purged without anyone logging in. Any resource that only grows will eventually cause an outage.
* Document what is deliberately not automated, and why, and review the note periodically; a step that "cannot be automated" sometimes can now.

### Change and Release Discipline

Most outages trace back to a change, so day-2 operations is largely the discipline of shipping change safely. A canary is a small share of hosts or traffic that gets a change first, so you can watch it before everyone gets it.

| Practice | What it gives you |
| --- | --- |
| Staged rollout (one host, one cell, one region, then the rest; a cell is a complete, independent copy of the service, described in [Failure Domains](#failure-domains)) | A bad change reaches a small, known set of users before it reaches everyone |
| Canaries with an automatic rollback trigger | The system catches a regression before a human notices |
| Feature flags (settings that turn a feature on or off while the software runs), separate from the deploy | You can turn behavior off without a redeploy, and deploy code with the feature turned off before you turn it on |
| A named rollback path, tested before you need it | "We can always roll back" is only a claim until someone has run it |
| A change freeze for a stated reason, with a stated end | Freezes that never end teach people to go around them |

## Reliability Basics

Change discipline limits how often you break things; reliability engineering decides what happens when they break anyway. Disks, links, processes, dependencies, clocks and people all fail. The job is to decide in advance what happens when each one fails, so the failure stays small, visible and recoverable.

### Start From an SLO Target

100 percent availability is the wrong target for nearly everything: it leaves no room for any change, and your users' own networks are less reliable than that anyway. Choose a service level indicator (SLI), a measurement of what users feel, such as the share of requests that succeed. Set a service level objective (SLO) below 100 percent for it. The gap between the SLO and 100 percent is the error budget, and the team spends it on change. For example, with an SLO of 99.9 percent successful requests, the error budget is the other 0.1 percent. [The Observability manual](/docs/observability/) covers how to measure SLIs and alert on them.

Then write down what you are protecting. For a ledger, losing an acknowledged write is unacceptable and a few seconds of downtime is fine. For a live feed, dropping stale data is fine and the process dying is not.

### Failure Domains

A failure domain is a set of components that fail together because they share something. Redundancy only helps when the copies sit in different domains.

| Domain | Shared thing | Typical mitigation |
| --- | --- | --- |
| Physical | Power, cooling, rack, switch, disk shelf | Spread replicas across racks or zones |
| Host | Kernel, container runtime, local disk | Anti-affinity (a scheduling rule that keeps replicas on different hosts), N+1 hosts (one more host than the load needs) |
| Network | A link, a router, a relay, DNS | A second path, a static fallback |
| Software version | A release deployed everywhere at once | Staged rollout, canaries |
| Configuration | A shared file or policy pushed everywhere | Staged configuration rollout, validation |
| Trust | A certificate authority, a signing key, an identity provider | Expiry monitoring, rotation drills, a break-glass path |
| Human | One person who knows how it works | Paired ownership, runbooks tested by someone else |

A break-glass path is an emergency access method, kept locked away and audited, for when normal sign-in fails. The non-physical domains cause many of the largest outages. A bad configuration pushed to every region at once defeats any amount of physical redundancy. Two controls that fail together are one control.

At larger scale, two patterns limit how many users one fault affects. Cell-based architecture splits a service into complete, independent copies (cells), each with its own data, and routes each tenant to one cell, so a fault in one cell affects only its tenants. Shuffle sharding assigns each tenant to a random combination of workers, so a bad tenant that takes down its own small set of workers affects only the other tenants who share that exact combination. A small platform needs neither pattern, but both teach the principle: you choose how far a fault can spread when you design the system.

### Set Timeouts and Retries on Purpose

A timeout limits how long a caller waits for an answer. A retry sends a failed request again. Both need explicit values, because the defaults are rarely right.

| Rule | Why |
| --- | --- |
| Every cross-process call has a timeout | A hung call holds a thread and memory while it looks healthy; enough of them exhaust the caller |
| Base the timeout on the dependency's measured high percentile (for example, its 99th percentile latency), not a round number | A round number is a guess, not a measurement |
| Pass the remaining deadline downstream | A caller with two seconds left should not give a downstream call five |
| Retry only idempotent operations, or ones made idempotent with a deduplicated request ID | A retry on a non-idempotent operation can repeat the effect |
| Back off exponentially, with jitter (a random extra delay) | Clients that failed together must not retry together and send the same burst of load again |
| Budget retries per request and per client | With three retries and no budget, a struggling dependency gets up to four times its normal load at the moment it can least handle it |
| Retry at exactly one layer | If the client, the mesh and the application each make four attempts, one request becomes 64 attempts at the bottom |

A circuit breaker opens after a failure threshold and stops sending requests that will fail to a dependency that is down. A bulkhead gives each dependency its own pool of workers, so one slow dependency cannot use up every worker thread in the service. When the service is overloaded, reject extra requests at the entry point instead of queuing them without limit. Every queue needs an age limit, a count limit and a byte limit, and every dropped item increments a named counter instead of disappearing.

### Health Checks That Tell the Truth

A health check is a claim the rest of the platform acts on. A health check that lies is worse than none, because it causes confident wrong action. Kubernetes names three probes, and the same three questions apply to any supervisor.

| Probe | Question | Action on failure | Must not check |
| --- | --- | --- | --- |
| Startup | Has the process finished starting? | Keep checking until the failure threshold, then restart the container; liveness and readiness probes do not run until startup passes | Anything slow only at runtime |
| Liveness | Is the process stuck beyond self-recovery? | Restart the process | A dependency; a database outage would restart every replica at once |
| Readiness | Should this instance receive traffic right now? | Remove from load balancing, do not restart | Anything that would make every replica unready at once without reason |

A TCP connect probe only proves that something accepts connections. A process whose worker threads are all deadlocked can pass it forever, because the kernel completes the TCP handshake on the process's behalf. A health check must use the same locks and worker pool as real work, with a short timeout. Grade health with named states (healthy, degraded, unknown, stale, absent) rather than averaging it into a percentage: "95 percent of nodes healthy" is meaningless if the 5 percent are the ones that matter.

### Stateful Services Need an Availability Mechanism

Stateless components are easy to make reliable: run several, put a load balancer in front, replace any that fail. State is harder, because a copy cannot replace the original until it is proven identical and current.

Many real platforms contain single-instance stateful services with no availability mechanism, so restarting, upgrading or recreating one is downtime, however short. Say so, rather than calling a single-instance recreation a zero-downtime rollout. If the goal is no downtime and no data loss, build the mechanism before you replace anything: spare capacity to run old and new side by side, compatible schemas during the transition, a traffic switch with connection draining, one clear writer at a time, and readiness gating so traffic moves only after the new instance proves it serves.

When state must be replicated with strong consistency, you need consensus (Raft or a Paxos variant), a protocol that lets a group of members agree on each write. A consensus group tolerates the failure of a minority: three members tolerate one failure, five tolerate two. It does not tolerate losing a majority, and two members are worse than one, because losing either one loses quorum (the majority needed to accept writes). Run odd numbers, spread members across failure domains, and monitor quorum health directly rather than inferring it from the application above it. [The etcd manual](/docs/etcd/) works through this for the store under Kubernetes.

A backup is a claim that you can recover; a restore is the proof. A checksum that verifies proves the bytes are intact, not that the backup is consistent, bootable or current. Use the database's own consistent backup mechanism (never `cp` a live database's files), back up the whole recovery unit including trust material and credentials, restore into an isolated instance and use it, and record the measured recovery time and data loss instead of assuming them. [The Backup and Recovery manual](/docs/backup_recovery/) owns the procedure.

### Restart Policy and Startup Grace

Restarting a process into the conditions that broke it can break it again. A stateful service that takes minutes to reopen its storage can get stuck again during startup if peers and health checks send it constant requests. Give stateful services a startup grace period. Act on sustained unhealthiness rather than one failed check (debounce: act on the second consecutive bad check, not the first). Know which supervisor applies your restart policy after a reboot, not only while it is already running. Once a restart is safe, prefer it to repair: rebuilding a component from a known state is better than debugging it in an unknown one, provided the work it serves can tolerate the restart.

## Build, Buy, or Adopt

Every capability in the sections above has to come from somewhere, and platform teams face the sourcing decision repeatedly. The choice decides where the team's limited attention goes for years, because most of the cost arrives after the decision.

| Option | What you get | What you carry |
| --- | --- | --- |
| Build | Exactly what you need | Every bug and all maintenance, for as long as the code exists |
| Buy | The vendor's roadmap and support | Dependence on the vendor's survival and pricing, and their abstractions |
| Adopt (self-hosted open source) | No license fee, full operational control | The project's complexity, upgrade cadence, patches and governance risk. Adopting is buying with engineer-hours instead of money |

### The Differentiation Test

The first question is not "which is cheapest" but "does this capability make us different from other organizations?" Build what differentiates you; buy or adopt everything else. Ask: could ten other organizations use exactly this component unchanged? If yes, it is a product or a commodity, and building it is a choice you must justify. A commodity capability can still be the right thing to build when a specific constraint makes it different in your context. Name the constraint, because "our needs are special" is the most common bad reason to build.

### Operating Cost Over License Cost

License and subscription prices are visible, so they get more attention than they deserve. Before you decide, fill in a three-year total cost of ownership for every option: license or subscription, infrastructure, initial engineering, ongoing operation and upgrades, on-call and incidents, and estimated exit cost. The option with the zero license fee is often not the cheapest once you count engineering time.

### Exit Cost and the Maintenance Tail

Every choice ties you to something: your own team's code and its authors (build), a vendor's API and pricing (buy), or a project's architecture and community direction (adopt). Estimate the exit cost concretely. Can you export your data in a documented format, and have you tried? How many systems call the dependency's API directly? Which of its quirks do you depend on? What do the contract terms say about notice and deletion?

Most of the cost of building is not the building. It is the years of maintenance after: bug fixes, security patches, dependency upgrades, documentation and onboarding. From the start, have at least two people who can maintain anything you build. Otherwise nobody understands the tool once its one author leaves.

### Judging an Open Source Project Before You Depend on It

For CNCF projects, the sandbox, incubating and graduated levels are a first signal about governance; [the CNCF Landscape manual](/docs/cncf_landscape/) explains what each level does and does not promise. For any project, check these signals yourself.

| Signal | What to look for |
| --- | --- |
| Governance | Foundation-hosted or controlled by a single vendor; a documented decision process |
| Maintainers | More than a few, from more than one organization. Ask how many people could leave before nobody understands the project (its bus factor) |
| Activity | Steady releases and commits; issues triaged and pull requests reviewed in reasonable time |
| Security practice | A security policy, a disclosure process, signed releases, published advisories |
| Compatibility | Semantic versioning, a deprecation policy, and a record of following both |
| Users | Public adopters at your scale, ideally in your kind of environment |
| License | An OSI-approved license (approved by the Open Source Initiative), its history of changes, and who holds the copyright |

No single signal decides. A project with one maintainer can be excellent, and a foundation project can be inactive; the goal is to make the risk visible before you depend on it. [The Open Source Repositories manual](/docs/open_source_repos/) covers the same signals from the publisher's side.

### Managed Services, Wrappers and Forks

Three mixed options sit between build, buy and adopt. Each has a cost that is easy to miss.

A managed version of an open source project gives you someone else's operations while keeping the interface portable, as long as you use only the upstream interface. Every vendor extension you adopt raises your exit cost back toward that of a proprietary product.

A thin layer you build on top of a bought or adopted product is the normal shape of a platform. Keep it thin: when it starts to reimplement the product's own features, you are building after all, without having decided to.

A fork is the most expensive form of adoption. Fork only with a written plan to upstream the change or retire the fork by a date, and treat an unplanned fork as a problem to fix. Contributing upstream is the cheapest way to make an adopted project fit you: the community maintains a patch that upstream accepts, and you alone maintain the same patch carried privately. Budget time for upstream work explicitly, because otherwise feature work always takes that time.

### Score the Options in a Weighted Table

A scorecard makes the reasoning visible. Decide differentiation first, with [the differentiation test](#the-differentiation-test), as a gate rather than a score: building stays on the table only if owning the capability makes you distinct. Then agree on the criteria and weights before anyone scores, and score every remaining option from 1 to 5 on the same criteria, so people can argue with a row instead of with the conclusion.

| Criterion | Weight | Build | Buy | Adopt |
| --- | --- | --- | --- | --- |
| Fit to your constraints (scale, compliance, connectivity) | 3 | score | score | score |
| Three-year total cost of ownership (5 is cheapest) | 3 | score | score | score |
| Exit cost (5 is cheapest to leave) | 2 | score | score | score |
| Operating burden on your team (5 is lightest) | 2 | score | score | score |
| Maturity and security posture | 2 | score | score | score |

Multiply each score by its weight and add up each column; for example, a score of 4 on a criterion with weight 3 adds 12. Every column has the same maximum, 60, so the totals compare directly. Then write two sentences on what would have to be true for the losing option to have won. If those conditions are plausible within a year, record them as "revisit when" in the decision.

:::note
**Worked example: declining a popular platform at small scale.** A team of three operates thirty edge nodes, each running five containers, reachable only over a mesh VPN, with nobody on site. A new hire proposes running a full cluster orchestrator on every node, citing industry practice and future flexibility.

Apply the test. Differentiation: the orchestrator does not make the team different; reliable delivery to remote sites does. Fit: a cluster per site adds a control plane, a datastore, certificate rotation and a network overlay to every node, each a new way to fail with nobody there to fix it. Operating burden: three people would now run thirty clusters, each upgrading on the orchestrator's own release cadence. What the team needs: start containers at boot, restart them when they die, update them atomically with rollback, and report health off the box. The host's own service manager running declared container units does all four, and the team already knows how to operate it ([the Podman manual](/docs/podman/) and [the Linux and systemd manual](/docs/linux_systemd/) show how).

The decision: do not adopt the orchestrator on edge nodes; use the host service manager with declared units, container images pinned by digest (the content hash of one exact image), and upgrades that install the new version beside the old one and then switch to it. Revisit when a node needs to run more than about fifteen workloads, when workloads must move between nodes, or when the team grows past six. That last line makes the decision honest: not "the orchestrator is bad," but "it solves problems we do not have yet, at a cost we would pay every day."
:::

## Platform Effectiveness Metrics

With the platform built and sourced, the last question is whether it is working. Measure what happens to the platform's users first, then the team's own health. Every measure below misleads when you read it alone; pair it with the measure that catches the error.

| Measure | What it tells you | How it misleads alone |
| --- | --- | --- |
| Adoption of golden paths | Whether users find the platform worth choosing | A mandate makes adoption meaningless |
| Time to first deploy for a new service | How much cognitive load the platform removes | Fast scaffolding can hide a slow path to production |
| Delivery performance (DORA metrics) | Whether the platform speeds safe change | Throughput without a stability pairing rewards fast breakage |
| Platform SLO attainment | Whether the platform is a reliable dependency | An SLO nobody's users feel measures the wrong thing |
| Toil percentage | Whether the team is engineering or only operating | Self-reported toil tends to be reported lower under pressure |
| Developer satisfaction surveys | What users experience that metrics miss | People tire of surveys, and some give the answer they think you want |

The CNCF Platforms White Paper groups these the same way: user satisfaction and productivity, organizational efficiency (time from request to fulfillment, time to first code change) and delivery (where it points to DORA). For user satisfaction and productivity it points to the SPACE framework, which measures developer productivity across five dimensions: satisfaction and well-being, performance, activity, communication and collaboration, and efficiency and flow.

### Delivery Metrics, Briefly

DORA's research program now defines five software delivery metrics. Change lead time, deployment frequency and failed deployment recovery time measure throughput; change fail rate and deployment rework rate measure instability. [The Software Teams manual](/docs/software_teams/#the-dora-metrics) owns their definitions, history and pitfalls. For a platform team the rule that matters is pairing: report every throughput number beside its stability number. For example, deployment frequency can double because config-only redeploys started to count, or because one change was split into several with no reduction in risk. In both cases the number misleads.

Delivery metrics are lagging: they tell you what already happened. Pair them with leading signals that predict trouble before the lagging numbers move: the number of open exceptions to the golden path, the age of the oldest unpatched base image, the count of services with no owner in the catalog, and the share of deploys that bypassed the pipeline.

### Delivery Scores Teams Can Act On

Metrics that only the platform team reads change nothing. Put delivery data in front of the teams that do the work, in two views, and build both early.

1. **Pipeline health first.** One view shows each team whether its pipelines pass. A broken pipeline gives no feedback on quality, so fixing it is a team's top priority.
2. **Behavior scores second.** Score how each team works against a practice you want, with a stated threshold. For example, a team whose developers integrate to trunk at least once a day, on average, gets the top score for source management.

Scores change behavior, including in ways you did not intend:

* **Show a balanced set**, so a team that games one score still moves toward the goal. For example, show integration frequency beside change fail rate: committing tiny, meaningless changes to raise the first gains nothing if the second rises.
* **Watch for perverse incentives** (rewards for the wrong behavior), and change the display when a score pushes the wrong way.
* **Never let scores rank or blame teams.** When managers compare teams by score, teams optimize the score instead of the work. Explain this to managers, and remove cross-team comparison views if it continues.
* **Keep the target.** A team may ask for a good score for monthly delivery because its users "do not want more changes." If the organization's goal is frequent delivery, keep the scale and offer help to reach it.

### From Scores to Coaching

Scores raise a question the platform cannot answer by itself: "how do we improve our score?" Many platform programs answer it with a small coaching team, often called a dojo (a Japanese word for a training hall). The coaches are senior engineers who have used the practices themselves, and they work with one team on its own real work for a fixed period, such as six weeks.

A handful of coaches reaches a few teams a year, and a large organization has hundreds. Multiply their reach:

* Turn each problem the coaches see repeatedly into a playbook, a short guide to one problem such as splitting work into small changes or test patterns, published with the platform documentation.
* Use the delivery metrics to suggest playbooks: a team with a low integration score sees the playbook on small changes.
* Train leads in other parts of the organization to coach.
* Ask every team what slows it down, and feed the answers into the platform roadmap, including problems that have nothing to do with the tools.

Give the coaching team the goal of making itself unnecessary.

### The Platform Engineering Maturity Model

The CNCF Platform Engineering Maturity Model (v1.0, from the Platforms working group of the CNCF TAG App Delivery, a technical advisory group) gives you a shared vocabulary for where a platform program stands. It rates five aspects (investment, adoption, interfaces, operations and measurement) at four levels: provisional, operational, scalable and optimizing. Use it to find the aspect that lags the others, not to chase a score. For example, a platform with optimizing interfaces and provisional measurement does not know whether its polished portal helps anyone.

### The One Measure to Start With

If you can measure only one thing, measure the time it takes an engineer who has never touched the platform to take a new service from an empty repository to a verified production deploy, following only the documentation, with nobody helping. That single journey tests scaffolding, pipeline, identity, secrets, observability, documentation and your error messages at once. Run it quarterly with someone new, and write down every place they stopped. That list is your roadmap.

## Failure Modes and Fixes

A platform often fails as a practice before it fails as software. Each entry names the symptom the way you would notice it, then gives the cause, the check that confirms it, and the fix.

### Teams Build Their Own Version of a Capability You Already Offer

**Cause.** Most common first: the golden path is slower than going around it; teams do not trust it; it was mandated instead of offered; teams never heard of it.

**Check.** Ask two of the teams to walk you through their workaround, then time the same job on the golden path. If the teams never heard of the capability, the fault is discovery and documentation, not the capability.

**Fix.** Where the golden path loses, fix that step first. Where discovery failed, fix the documentation and onboarding before you change the capability.

### A Capability Has Near-Zero Adoption Months After Launch

**Cause.** It was built for a problem the platform team assumed rather than one a team reported, or teams cannot get through it.

**Check.** Find out whether any team asked for it before you built it.

**Fix.** If no team asked, go find the users and their real journey; do not keep changing a guess. If teams did ask, run the new-engineer journey from [The One Measure to Start With](#the-one-measure-to-start-with) through the capability and fix the places where they stop.

### Teams Route Around a New Security Gate

**Cause.** Most common first: the gate went straight to blocking with no warning stage; the warning did not say how to fix the failure or when blocking starts; older applications had no exception path.

**Check.** Find out whether there was an announcement and a warning stage with a stated date. Then look for the routes around the gate: pipelines that skip the stage, deploys from outside the pipeline, and teams that left the platform after the gate went live.

**Fix.** If the security risk allows it, return the gate to warning mode with a new announced date, link the fix from the warning, and grant exceptions with end dates. Then follow [Add a New Gate Without Breaking Teams](#add-a-new-gate-without-breaking-teams).

### Every Change Needs a Ticket to the Platform Team

**Cause.** The platform team owns every configuration, so teams cannot change their own delivery flow: the platform as a service ticket from [Two Ways to Get It Wrong](#two-ways-to-get-it-wrong).

**Check.** Sort last quarter's requests by type. If most ask for a change a team could safely make itself, the templates lack those options.

**Fix.** Add declarative options for the most common requests and an escape hatch for the rest, keep the controls in the base template, and give each team ownership of its pipeline configuration. See [Make the Right Thing the Easy Thing](#make-the-right-thing-the-easy-thing).

### The Same Question Comes Up in the Support Channel Every Week

**Cause.** The documentation does not answer the question, or users cannot find the page that does.

**Check.** Search the channel history. If earlier answers were links, the page exists but is hard to find. If they were written out by hand, the page is missing.

**Fix.** Write or fix the page, link it where users look first (error messages, template comments, the channel's pinned message), and answer the next occurrence with the link.

### The Same Manual Recovery Happens Every Week

**Cause.** The recovery lives in a runbook instead of in code, so a person repeats it by hand. Each repeat is toil, which should stay below 50 percent of the team's time.

**Check.** Count the recurrences and the hours spent over the last quarter, and compare the team's total toil with the 50 percent cap.

**Fix.** Automate the recovery, or accept the ongoing cost and name it in the roadmap so the decision is visible.

### Incident Reviews Keep Ending With "We Restarted It and It Came Back"

**Cause.** A mitigation (what stopped the damage) was recorded as a root cause (why the failure happened).

**Check.** Read the last few incident notes and check whether any of them says why the component got stuck.

**Fix.** Separate mitigation from fix in the incident template, and keep the root-cause question open until someone can explain the failure.

### Two Components Write the Same Table, File or Topic

**Cause.** Hidden coupling that no import graph shows.

**Check.** For each store, list the writers, not the readers. Database grants, audit logs and producer client IDs show who writes.

**Fix.** First find out whether the writes conflict. Producers that append to an agreed event contract, each within a written ownership boundary, can share a topic. If two components fight over the same values or schema, give that state one authority: make one component the single writer, or merge the two components, because they are one service with a network between its halves.

### One Dependency Outage Restarts Every Replica

**Cause.** The liveness probe checks a dependency instead of the process itself, so a short database outage makes every replica fail liveness at once.

**Check.** Compare the restart times with the dependency's outage window. In Kubernetes, list recent probe failures in the namespace; liveness failures show the message `Liveness probe failed`.

```console
$ kubectl get events -n <namespace> --field-selector reason=Unhealthy
```

**Fix.** Move the dependency check to the readiness probe, and keep the liveness probe about the process only.

### A Slow Dependency Turns Into a Full Outage

**Cause.** Retries multiply the load on the dependency while it is struggling. Most common first: more than one layer retries, retries have no budget, or clients retry with no jitter and so retry at the same moment.

**Check.** Compare the request rate the dependency received during the incident with its normal rate. If its request rate rose several times while user traffic stayed flat, retries caused the outage. Then list every layer that retries: the client library, the service mesh and the application code.

**Fix.** Retry at one layer only, add a per-client retry budget, back off exponentially with jitter, and add a circuit breaker. [Set Timeouts and Retries on Purpose](#set-timeouts-and-retries-on-purpose) gives the rules.

### A Non-Breaking Change Broke a Consumer Nobody Reviewed

**Cause.** The interface's observable behavior was never documented, so nobody could check the change against it.

**Check.** Find which consumers read the changed field or depend on the changed behavior.

**Fix.** Document what the interface promises. Before the next change, check every consumer against both the old and the new behavior.

### A Configuration Push Takes Down Every Region at Once

**Cause.** Configuration was treated as a safe change and rolled out everywhere together.

**Check.** Find out whether the change went through the same staged rollout as a software release.

**Fix.** Stage configuration rollouts exactly as you stage software, with validation and an automatic stop.

### The Same Drift Comes Back After Every Run

**Cause.** Most common first: a second writer (another tool, a controller, a scheduled job) changes the same resource; people edit by hand during incidents; the declaration leaves out a field that the live system fills with a default, so the tool changes it back on every run.

**Check.** After a clean apply, run the dry run twice, a few minutes apart. If drift returns without anyone acting, another writer exists. Find it in the resource's change history: the cloud audit log, or in Kubernetes the field managers recorded on the object.

```console
$ kubectl get <kind> <name> -n <namespace> -o yaml --show-managed-fields
```

**Fix.** Give each field one writer. When another controller legitimately owns a field (for example, an autoscaler that sets the replica count), remove that field from your declaration or tell your tool to ignore it.

### An Upgrade Erased a Site's Configuration

**Cause.** The platform layer and the instance layer are not separated, so the upgrade replaced files that hold the site's identity or the operator's declarations.

**Check.** List the files the upgrade writes and compare them with the files that hold site identity, keys and declarations. Any overlap is the cause.

**Fix.** Restore the instance files from backup. Move instance state to a location the upgrade never writes, and add a test that upgrades a configured machine and confirms nothing the operator set has changed. See [The Layer Table](#the-layer-table).

### Access Still Works After You Revoked It

**Cause.** The reconcile loop creates from the declaration but does not fully remove. The remover uses a different name or path than the creator, or a copy of the credential survives on a consumer.

**Check.** Search every host and store that convergence writes to for the credential or its listener, not only the issuing authority. Compare the remover's names and paths with the creator's.

**Fix.** Remove the grant or invalidate the credential at every service that verifies it, then prove an old copy is rejected. Where credentials are verified independently, such as signed tokens or a trust policy, push the revocation to every verifier and allow for caches and sessions that are already open. If a shared secret may have been taken, rotate it. Then make the remover use the same names and paths as the creator, add a test that asserts they agree, and clean up the copies it missed. See [Idempotence](#idempotence).

### The Repair Needs the System You Are Repairing

**Cause.** A dependency cycle on the recovery path. For example, the VPN that reaches the hosts is configured by a server behind that VPN.

**Check.** Draw the dependencies of your recovery path and look for an arrow that points up the stack.

**Fix.** Now: reach the system by a path outside the cycle, such as the server's out-of-band management console ([the Servers and Out-of-Band Management manual](/docs/servers_oob/) covers it). Afterward: add a static fallback or a bootstrap procedure that breaks the cycle. See [The Dependency Direction Rule](#the-dependency-direction-rule).

### A Backup Exists but the Restore Fails

**Cause.** The backup was never restored before. Most common first: files of a live database were copied without the database's consistent backup mechanism; the backup left out keys, certificates or credentials needed to start the service; the restore takes far longer than anyone assumed.

**Check.** Restore the latest backup into an isolated instance, start the service and use it. Time the restore.

**Fix.** Use the database's own consistent backup mechanism, back up the whole recovery unit, and schedule restore tests that record the measured recovery time. [The Backup and Recovery manual](/docs/backup_recovery/) gives the procedure.

### A Zero-Downtime Deploy of a Stateful Service Caused an Outage

**Cause.** No availability mechanism existed before the change: a single instance was recreated in place.

**Check.** Find out whether the old and new instances ever ran side by side behind a traffic switch.

**Fix.** Build spare capacity, a traffic switch and readiness gating first, or schedule the change in a maintenance window and say so. See [Stateful Services Need an Availability Mechanism](#stateful-services-need-an-availability-mechanism).

## Quick Reference

This section collects the checklist, rules and commands that the body explains.

### Platform Launch and Health Checklist

Run this before you call a capability done, and again on a schedule once it is live.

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
11. Confirm the capability has documentation owned by its product team, and a public channel for questions.

### Rules of Thumb

| Topic | Rule |
| --- | --- |
| Value | A platform's value is the cost it removes from other teams' delivery |
| Scope | Thinnest viable platform first; grow by problem, not by feature |
| Adoption | Offer the golden path; never mandate it. Build required controls into the path |
| Templates | Declarative options, an escape hatch, controls enforced in both |
| New gates | Announce, warn with the blocking date, block, then grant exceptions with end dates |
| Support | Public channel; answer with a documentation link; open an issue only for a defect |
| Tool consolidation | Expand and contract: take over, build, migrate, retire |
| Ownership | One owning team per layer; one clear authority for each piece of state and each schema |
| Dependencies | Point down the stack; break every cycle on the recovery path |
| Convergence | The loop fixes runtime faults; a human reviews each declaration change and its diff before it reaches the loop's source |
| Toil | Below 50 percent of team time |
| Change | Stage configuration exactly like software: one host, one cell, one region, then the rest |
| Timeouts | On every cross-process call, based on the dependency's measured high percentile |
| Retries | Idempotent only, exponential backoff with jitter, budgeted, at one layer |
| Queues | Limit age, count and bytes; count every drop |
| Health probes | Liveness checks only the process; dependencies belong in readiness |
| Stateful services | Build the availability mechanism before you replace a single-instance service |
| Consensus | Odd member counts; three tolerate one failure, five tolerate two |
| Backups | A restore you ran and timed, not a backup that completed |
| Build, buy, adopt | Build only what differentiates you; record "revisit when" |
| Measurement | Pair every throughput number with a stability number |
| Delivery scores | Pipeline health first; balanced behavior scores; never used to rank teams |

### Dry-Run Commands for Drift

| Tool | Command | Result when drift is found |
| --- | --- | --- |
| Terraform or OpenTofu | `terraform plan -detailed-exitcode` | Exit code 2 |
| Ansible | `ansible-playbook <playbook>.yml --check --diff` | `changed` above 0 in the play recap; zero is complete only if no task was skipped or ran with `check_mode: false` |
| Kubernetes manifests | `kubectl diff -f <manifest-directory>/` | Exit code 1 |
| Argo CD | `argocd app diff <app-name>` | Exit code 1 |
| Flux | `flux diff kustomization <kustomization-name> --path <manifest-directory>` | Exit code 1 |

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
- [Kubernetes documentation, liveness, readiness and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): what each probe does, that a failed startup probe restarts the container, and that liveness and readiness wait for startup.
- [Kubernetes documentation, `kubectl diff`](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_diff/): the command and its exit statuses.
- [Terraform documentation, `terraform plan`](https://developer.hashicorp.com/terraform/cli/commands/plan): the `-detailed-exitcode` option and its exit codes.
- [Ansible documentation, check mode and diff mode](https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_checkmode.html): `--check` and `--diff`.
- [Argo CD documentation, `argocd app diff`](https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd_app_diff/): the command and its exit codes.
- [Flux documentation, `flux diff kustomization`](https://fluxcd.io/flux/cmd/flux_diff_kustomization/): the command, the `--path` flag and its exit codes.
- [Hyrum's law](https://www.hyrumslaw.com/): observable behavior becomes a dependency.
- [Dan McKinley, "Choose Boring Technology"](https://mcfunley.com/choose-boring-technology): innovation tokens.
- [Bryan Finster and Justin Thomsen, "Platform as a Product," *The DevOps Enterprise Journal*, Spring 2023, IT Revolution](https://reader.itrevolution.com/library/platform-as-a-product): a platform's value as cost removed from other teams, the two failure modes of delivery tooling, opinionated templates with an escape hatch, staged rollout of new gates, delivery scores, documentation-first support, coaching teams and expand-and-contract migration.
- [Team Topologies key concepts](https://teamtopologies.com/key-concepts): the thinnest viable platform and platform teams.
