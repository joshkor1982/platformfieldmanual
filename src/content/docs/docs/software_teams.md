---
title: "Software Teams Field Manual"
description: "Agile and XP without the ceremony: what each practice buys, Scrum versus Kanban, trunk-based development, review as teaching, the five DORA metrics, team topologies, and how team practice fails."
sidebar:
  label: "Software Teams"
  order: 103
---

Download the [Software Teams PDF](/field-manuals/software_teams.pdf) for offline use, the [EPUB](/field-manuals/epub/software_teams.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#software-teams-field-manual).

## About This Manual

This manual covers how a software team works day to day: what the Agile Manifesto claimed, the Extreme Programming practices that carry most of the engineering, Scrum and Kanban, trunk-based development, code review, the DORA delivery metrics, and how teams are shaped and interact. It does not teach tools. [The Git manual](/docs/git/) covers branching mechanics, [the PR Review manual](/docs/pr_review/) covers the mechanics of reviewing a pull request, [the Testing manual](/docs/testing/) covers test design, and [the Platform Engineering manual](/docs/platform_engineering/) covers running a platform as a product for other teams.

It is for engineers joining or leading a team who want to know which practices matter and why. There is no version to pin, so the manual uses checklists and comparison tables: run them against your own team and read the result. Two names recur. **XP** (Extreme Programming) is the method Kent Beck developed from 1996, and the technical core most working teams run under some other name. **DORA** is a research program run by Google Cloud whose annual reports on software delivery go back to 2014; the name began as an acronym for DevOps Research and Assessment and is now used on its own. Foundation texts and research figures were checked against their published sources on 2026-12-09: the Agile Manifesto, the November 2020 Scrum Guide, the May 2025 Kanban Guide (v2025.5), DORA's current metrics guide and 2025 report, and the second edition of *Team Topologies* (September 2025).

## What Agile Claimed

Before choosing practices, know what the movement behind them said. Seventeen practitioners met in February 2001 and wrote the Manifesto for Agile Software Development. It is under a page, still published unchanged at agilemanifesto.org, and few people arguing about agile today have reread it. Read the values before you accept anyone's paraphrase, including this one.

The Manifesto states that its authors value:

* individuals and interactions over processes and tools
* working software over comprehensive documentation
* customer collaboration over contract negotiation
* responding to change over following a plan

Then comes the sentence everyone drops: "That is, while there is value in the items on the right, we value the items on the left more." These are comparisons, not absolutes. "Working software over comprehensive documentation" does not abolish documentation; it ranks proof above paperwork when the two compete. Nearly every bad-faith reading of the Manifesto, in either direction, works by deleting that sentence.

Behind the values sit twelve principles. Five of them do most of the work in practice:

* Deliver working software frequently, from a couple of weeks to a couple of months, with a preference for the shorter timescale; working software is the primary measure of progress.
* Welcome changing requirements, even late in development, because driving down the cost of change beats fencing change out.
* Business people and developers work together daily throughout the project.
* Promote sustainable development: everyone involved should be able to maintain a constant pace indefinitely.
* At regular intervals, the team reflects on how to become more effective, then tunes and adjusts its behavior.

Notice what the Manifesto does not contain: sprints, standups, story points, velocity, certifications or scaling frameworks. Everything on that list was added later by a particular method or by the market. Knowing the difference lets you argue from the text instead of from the brand.

### What Survived Contact With Reality

Strip away two decades of branding, and a hard core survives wherever software is done well:

* **Small batches.** Short feedback cycles beat long ones in requirements, integration, deployment and learning. DORA's research now backs this with data.
* **Feedback loops over prediction.** Working software in real users' hands is the only evidence that fully settles an argument. Tests, CI, monitoring, demos and retrospectives are the same idea at different distances.
* **Trust and autonomy with alignment.** Teams that own outcomes outperform teams that execute tickets.
* **Technical excellence as a precondition.** The ninth principle, "continuous attention to technical excellence and good design enhances agility," turned out to be the whole game. Teams that adopted the meetings without the engineering got faster at accumulating debt. That is why the next section is the longest in this manual.

What calcified into theater is equally plain: ceremony without feedback, metrics without meaning, roles without craft, and "we finished our agile transformation" as a sentence that refutes itself by naming an end state. [When It Breaks](#when-it-breaks) names the specific forms.

## XP's Practices

XP is the one original lightweight method that took a position on how code is written. Its thesis: take the practices that demonstrably help and turn each dial to maximum. If review helps, review continuously: pair. If testing helps, test first. If integration helps, integrate many times a day. XP lost the brand war to Scrum, but Scrum deliberately governs no engineering practice at all, so every Scrum team that works imported its engineering from somewhere, and that somewhere is usually XP. DORA's research later backed the underlying claims: continuous integration, trunk-based development, test automation and small batches predict delivery performance.

| Practice | What it is | What it buys |
| --- | --- | --- |
| Pair programming | Two programmers, one workstation, one problem: a driver at the keyboard and a navigator thinking one level up, rotating frequently | Continuous review, continuous design discussion and knowledge spread, for extra programmer time that the studies measuring it found partly repaid in fewer defects |
| Test-driven development (TDD) | Write a failing test, make it pass with the simplest code, refactor, repeat | A regression harness as a by-product, design pressure toward small testable interfaces, and a ratchet that makes refactoring safe |
| Small releases | Release the smallest useful increment, early and often | An unreleased feature is inventory earning nothing; small releases turn work into evidence sooner |
| Collective code ownership | Anyone may change any code, because tests protect everyone and pairing spreads the knowledge | No queues waiting on one owner, no outage of knowledge when that owner leaves; the price is a shared standard of care |
| Continuous integration | Integrate to the shared mainline at least daily, with every integration built and tested | Merge pain stays small because divergence stays small; a red mainline becomes everyone's top priority, not a surprise at release time |
| Refactoring | Continuous, small, behavior-preserving restructuring, under tests | The ability to build only for today because you can reshape for tomorrow; the funding source for simple design |
| Simple design | The simplest design that passes the tests, reveals intention and has no duplication | No speculative generality paid for today against a requirement that may never arrive |
| Sustainable pace | A fixed, bounded work week; one crunch week is sometimes honest, a second one is a management failure | Tired programmers write tomorrow's defects; the practice protects the defect rate, not only morale |
| Whole team (formerly on-site customer) | Every skill the team needs, embedded, full time: engineering, product, design | Distance to a decision-maker is cycle time, and cycle time is what every other practice is trying to reduce |
| Coding standards | One style, decided once, applied everywhere, ideally by a formatter | Diffs carry no formatting noise, freeing review for design and correctness |
| The planning game | Short cycles of the business side choosing value and the technical side pricing cost, with capacity set by what finished last cycle ("yesterday's weather") | Commitments grounded in measured reality instead of optimism |

TDD and pairing remain the two most contested practices, and AI-assisted coding has reopened both from a new angle. When a model drafts the implementation, the tests you wrote first become the specification and the check on what it produced. Treat a generated test with more suspicion than generated code: a wrong test locks a wrong behavior in place.

### Pairing Mechanics That Keep It Sustainable

Pairing decays into "one types, one scrolls their phone" without active roles and rotation. A few mechanics separate sustainable pairing from an exhausting performance:

* **Driver and navigator.** The driver owns the keyboard and the next line; the navigator owns the design, the test list, and the trap two steps ahead. Rotate on a timer (25 to 30 minutes is common) or with **ping-pong pairing**: one partner writes a failing test, the other makes it pass and writes the next failing test, then they swap.
* **Strong-style pairing.** Llewellyn Falco's rule: for an idea to go from your head into the computer, it must go through someone else's hands. It forces the senior partner to explain instead of grabbing the keyboard, which makes it one of the fastest ways to onboard someone.
* **Session length.** Pair in blocks of an hour or two with a real break between them. A full day of pairing is an advanced skill, not a day-one expectation.
* **Not everything needs a pair.** Teams commonly pair by default on production code and work solo on spikes, toil and reading. Say so explicitly in team norms.
* **Mob (ensemble) programming** puts the whole team on one problem at one screen, with the driver rotating every few minutes. Use it for hard design decisions and onboarding, sized to the problem.

## Scrum and Kanban Compared

XP says how to write the code; Scrum and Kanban say how a team organizes the flow of work around it. Most real teams blend them, so know the difference before you default to either one.

**Scrum**, defined by the Scrum Guide (November 2020 edition), organizes work into Sprints: fixed-length events of one month or less. It has three accountabilities (Product Owner, Scrum Master, Developers), five events (the Sprint, Sprint Planning, the Daily Scrum, the Sprint Review and the Sprint Retrospective) and three artifacts, each with a commitment: the Product Backlog with its Product Goal, the Sprint Backlog with its Sprint Goal, and the Increment with its Definition of Done.

**Kanban**, defined for software teams by the Kanban Guide (May 2025 edition), has no fixed timebox. It has three practices (defining and visualizing a workflow, actively managing items in it, and improving it) and four required flow measures: WIP (work in progress, items started but not finished), throughput (items finished per unit of time), work item age (time since an unfinished item started) and cycle time (time from start to finish). David Anderson's Kanban Method, the older and broader formulation, lists six general practices: visualize, limit WIP, manage flow, make policies explicit, implement feedback loops, and improve collaboratively and experimentally.

| | Scrum | Kanban |
| --- | --- | --- |
| Unit of planning | The Sprint, one month or less; two weeks is the most common choice | Continuous flow; work is pulled as capacity allows |
| What limits work | What the team selects at Sprint Planning | Explicit WIP control on the workflow |
| Core measurement | None prescribed; velocity (story points per Sprint) is common practice but is not in the Scrum Guide | WIP, throughput, work item age and cycle time |
| Forecasting | Usually historical velocity | A service level expectation read off historical cycle time ("85 percent of items finish in eight days or less"), or Monte Carlo simulation over throughput history |
| Fits best | Teams that control their own intake and benefit from a shared discovery cadence | Teams whose work arrives continuously and where interruption is legitimate: operations, SRE and platform teams |
| Failure smell | "Carryover" is a permanent word, and every Sprint is invaded by urgent work | A board nobody updates, or WIP limits that never bind |

The practical default for a team that must coexist with an organization speaking Scrum is **Scrumban**: keep Scrum's events and accountabilities and run the work itself as flow. Use a board with WIP limits and explicit policies. Planning becomes a short goal-setting and replenishment session instead of filling the Sprint to a number. The Daily Scrum walks the board right to left, oldest and blocked items first. Velocity retires in favor of throughput and cycle time, and estimation shrinks to right-sizing: "does this fit inside our service level expectation? If not, split it."

The arithmetic behind WIP limits is Little's law: `average cycle time = average WIP / average throughput`. A team with 12 items in progress finishing 3 per week has a 4-week average cycle time. Cap WIP at 6 with the same throughput, and average cycle time halves to 2 weeks, with nobody working harder. Items stop queuing behind each other.

Not all work carries the same cost of delay, and pretending otherwise lets urgent work ambush the whole system. A **class of service** is an explicit policy bundle per work type:

| Class | Policy | Example |
| --- | --- | --- |
| Expedite | Breaks WIP limits and is swarmed immediately; strictly capped (one at a time is the classic rule) and reviewed afterward | Production incident, security patch under active exploit |
| Fixed date | Scheduled backward from the date, with buffer | Compliance deadline, contract gate |
| Standard | The default class, first in first out within priority, forecast by service level expectation | Features, planned platform changes |
| Intangible | Important, not urgent; protected by an explicit capacity allocation or it never runs | Debt paydown, toil automation, documentation |

Two moves matter. Cap the expedite lane, because an expedite lane everyone can invoke is a second push system. Protect the intangible class with an explicit allocation, because improvement work loses every head-to-head priority fight while quietly deciding next quarter's throughput.

## Trunk-Based Development Versus Long-Lived Branches

How work flows on the board and how code flows into the mainline are the same question at two levels. Trunk-based development means integrating all work into a single shared mainline (the trunk) at least daily, through direct small commits or branches that live hours, not weeks. The opposite pole is long-lived feature branches, with GitFlow (develop, release and feature branches living for weeks) as the elaborate extreme.

The argument is settled. Merge pain grows with divergence, and divergence is time multiplied by change rate, so short-lived integration is the only move that keeps merges trivial. Big-bang merges hide integration risk until the worst possible moment, the same lesson that applies to big-bang releases. DORA's trunk-based development guidance names the practices it associates with higher delivery performance: three or fewer active branches, branches merged to trunk at least once a day, and no code freezes or integration phases. GitFlow's own author added a note to the original post in March 2020 telling teams doing continuous delivery to adopt a simpler workflow.

| | Trunk-based development | Long-lived branches (GitFlow) |
| --- | --- | --- |
| Integration frequency | At least daily | Days to weeks |
| Merge conflict size | Small, because divergence stays small | Large, discovered late |
| What gates a release | A feature flag, decided at runtime | The branch merge itself |
| Fits | Continuous delivery, one active release line | Versioned software with several supported release lines (a library shipping several major versions at once) |

What makes trunk-based development safe is **feature flags**: a runtime switch that selects a code path, letting incomplete work merge to trunk and ship dark, with the release happening later by configuration rather than by deploy. Pete Hodgson's taxonomy names four categories, and they matter because their lifecycles differ: release flags (days to weeks, deleted after full rollout), experiment flags (live for the experiment, deleted with the decision recorded), ops flags (kill switches and load-shedding levers, long-lived on purpose) and permission flags (entitlement by customer tier, long-lived product configuration). Give every release and experiment flag an owner and a removal condition when you create it. A stale flag is a trap for the next person who reads the code, and flag cleanup is routine work.

## Code Review as Teaching

Code reaches trunk through review, and how a team reviews shapes how it learns. Two regimes dominate, and most teams run a blend. Pairing is continuous review by construction: the code has had a second set of eyes on it the entire time it was written, catching design errors while they are still cheap, at the cost of a thinner written trail. Asynchronous pull-request review scales across time zones and leaves a durable record, but it reviews the work after the fact. Its failure modes are queueing (a review that waits a day has already cost more flow than most defects would) and rubber-stamping (the "LGTM" skim once a diff passes a few hundred lines).

Google's public engineering practices are the best-documented standard for asynchronous review. Their core rules:

* Keep changes small. A few hundred lines is already large.
* Review promptly. Treat review latency as a team objective measured in hours, not days.
* Automate everything a machine can say, so humans discuss design, correctness and operability instead of formatting.
* Approve once the change definitely improves the overall code health, even if it is not how you would have written it.
* Prefix preferences with `nit:` and say plainly what blocks approval.
* As an author, write a readable description, review your own diff before requesting review, and keep the change a reviewable size.

A useful way to decide which regime a change deserves is **ship, show, ask**, from Rouan Wilsenach: label every change as ship (merge directly; trivial or already pair-reviewed), show (merge, then share for comment and learning) or ask (block on review before merging), with the mix an explicit team norm rather than one gate applied to everything.

Review is the main teaching moment on a team. A review that only says "approved" teaches nothing; a review that explains why a pattern helps, with a link to where the codebase already does it well, raises the floor of the next five changes that reviewer never sees. As AI-generated code moves effort from writing to reviewing, hold generated code to the same standard as typed code, with the human author owning every line, and never let a model's volume push a diff past reviewable size. [The PR Review manual](/docs/pr_review/) gives the step-by-step mechanics.

### Definition of Done, Including Operability

A change is not done at merged and green. A Definition of Done that stops at "merged, tests pass" counts inventory as value. A production-grade one reads like a preflight card, and it is the natural place for review to check more than correctness:

* Tests written and green at every level the change touches, with no quarantined test left behind.
* Deployed to production, dark behind a flag if that is how the team ships. A staging branch does not count.
* Observable: metrics, logs and traces sufficient to answer "is it working?" without a shell on a box, with alerts routed to a human who agreed to receive them.
* Operable: a runbook entry for the failure modes this change introduces, and a rollback path someone has run.
* Flags registered with an owner and a removal condition; migrations reversible or explicitly staged.

"You build it, you run it" is the cultural version of that card: the team that ships a change holds the pager for it, which closes the feedback loop that makes every bullet above self-enforcing.

## The DORA Metrics

Review and Definition of Done govern single changes; DORA's metrics tell you how the whole delivery system performs. DORA put numbers behind the claim that fast teams are safer. Its current guide defines five software delivery metrics in two groups.

| Group | Metric | What it measures |
| --- | --- | --- |
| Throughput | Change lead time | Time from a change being committed to version control until it is deployed in production |
| Throughput | Deployment frequency | The number of deployments in a period, or the time between deployments |
| Throughput | Failed deployment recovery time | Time to recover from a deployment that fails and needs immediate intervention |
| Instability | Change fail rate | The share of deployments that need immediate intervention, such as a rollback or hotfix |
| Instability | Deployment rework rate | The share of deployments that are unplanned and made to address a production incident |

The headline finding, repeated across a decade of reports: throughput and stability move together. Fast teams are safer, not despite moving fast but because the practices that let them move fast (small batches, strong automated tests, trunk-based development) also make each change less risky. At the level of delivery practice, the speed-versus-safety trade-off is mostly false.

Older material uses older names, so know the history when you meet it:

* The original **four keys** were deployment frequency, lead time for changes, change failure rate and time to restore service.
* In 2021, DORA expanded its operational measure from availability to **reliability**. Some material called it a "fifth metric"; DORA's own history now says that label was inaccurate.
* In 2023, **time to restore service** (often quoted as MTTR) was renamed and redefined as **failed deployment recovery time**, to make clear it measures recovery from deployment-caused failures, not general incident response.
* In 2024, **deployment rework rate** was added as the fifth delivery metric.
* In 2025, the annual report was renamed from *Accelerate State of DevOps* to *State of AI-assisted Software Development*, and it described seven team profiles (archetypes) from a cluster analysis of performance, stability and well-being, rather than the familiar elite, high, medium and low tiers.

### Using the Metrics Without Weaponizing Them

* Measure systems and trends, never individuals. There is no legitimate per-engineer deployment frequency.
* Compare a team against its own history, not against other teams; DORA's guide warns that comparisons across very different applications mislead.
* Instrument from the pipeline, not from self-report, and publish the queries behind the number.
* Pair throughput with stability, always. Optimizing either alone produces fast outages or stable stagnation.
* Once a metric becomes a target in a performance review, it stops measuring (Goodhart's law): people optimize what is scored, and every proxy has slack between itself and the thing it stands for.

### DORA Is Not the Whole Picture

Pair the five with two companion views instead of asking five numbers to answer every question. **SPACE** (Satisfaction and well-being, Performance, Activity, Communication and collaboration, Efficiency and flow; Forsgren and colleagues, 2021) exists to kill the single-metric fantasy. Pick a small set of metrics spanning at least three of the five dimensions, mix system data with survey data, and never promote an Activity count (commits, pull requests, lines, hours) to a verdict, because activity is the most visible and least meaningful dimension. **Flow metrics** (WIP, throughput, work item age and cycle time, from [Scrum and Kanban Compared](#scrum-and-kanban-compared)) cover the span DORA's lead time leaves out: from work accepted to work delivered, not only from commit to production. A team that watches only one family develops that family's blind spots.

## Team Shape and Interaction

The metrics show how a team performs; its shape and its boundaries with other teams decide much of what it can achieve. A **balanced team** embeds engineers, a product manager and a designer together, full time, on one product. It is XP's whole-team practice under a modern label: distance to a decision-maker is cycle time, and a balanced team puts every decision-maker in the room. A team that executes tickets handed down from product and design groups elsewhere reintroduces the handoff delay the practice exists to remove.

### The Four Team Types

*Team Topologies* (Matthew Skelton and Manuel Pais; second edition, September 2025) gives the organizational shape behind this. It names four team types:

| Team type | What it does |
| --- | --- |
| Stream-aligned | Owns a slice of the business end to end and delivers directly to users; most teams should be this type |
| Platform | Provides internal services that reduce stream-aligned teams' cognitive load; judged by how much faster and more independently those teams deliver |
| Enabling | Joins another team temporarily to grow a capability, then leaves |
| Complicated-subsystem | Owns a component that needs rare, deep specialist knowledge |

A team that cannot say which of the four it is, or whose actual work disagrees with the answer it gives, has found its next retrospective topic. A platform team applies product discipline to internal users; [the Platform Engineering manual](/docs/platform_engineering/#platform-as-a-product) owns that subject.

### Conway's Law

This team shape is not an aesthetic choice. **Conway's law**, from Melvin Conway's 1968 paper "How Do Committees Invent?", says organizations design systems that mirror their own communication structures. A popular restatement makes it concrete: four groups building a compiler produce a four-pass compiler. The **inverse Conway maneuver** turns the law into a tool: decide the architecture you want, then shape the teams and their communication paths to match, instead of discovering your architecture by looking at your org chart afterward.

### The Three Interaction Modes

Teams interact in three modes, and naming the mode out loud settles half of most organizational-friction conversations:

| Mode | What it is | Fits |
| --- | --- | --- |
| Collaboration | Two teams work jointly on a shared problem for a bounded period | Discovery and new interfaces; expensive, and explicitly temporary |
| X-as-a-Service | One team consumes what another provides through a defined interface, with minimal ongoing communication | Anything stable; the platform team's target mode |
| Facilitating | One team helps another acquire a capability | An enabling team's native mode, ending when the capability has transferred |

When a consuming team wants a daily call about an API you provide as a service, they are asking for collaboration-level attention on an as-a-service product. Healthy evolution is collaborate, harden, then serve, with the expensive mode always scheduled to end.

## Reading a Team in Two Weeks

When you join a team, its events are the most observable surface it has. Two weeks of watching them tells you more than any onboarding document:

* If standup talks to the board and ends with pairs forming, daily steering is alive.
* If the review contains surprises and the backlog visibly moves during it, the team is honest with its stakeholders.
* If retrospective actions from two Sprints ago shipped, the improvement engine runs.
* If planning is short and calm, refinement happened somewhere else first, and it was real.

Three or more misses against this list show where a new team member's quiet contribution should start: not by critiquing the events on day one, but by being the best participant in the room until you have standing to help fix them. The next section names what you are likely to find.

## When It Breaks

Team practices fail in recognizable ways. Each entry names the symptom the way you would notice it, the cause, how to confirm it, and the fix.

### Velocity Keeps Rising but Nothing Ships Faster

Velocity has become a target, usually compared across teams or quarters, and story points have inflated to meet it. Confirm by plotting velocity against throughput (items finished) or cycle time over the same period: if velocity climbs while those stay flat, the points moved, not the work. Stop comparing velocity across teams, stop setting velocity targets, and forecast from throughput and cycle time instead.

### The Sprint Is Filled to a Number and the Goal Is Written Afterward

The team fills the Sprint to match last Sprint's velocity, then invents a goal to decorate the load. Ask the team to state the Sprint Goal without reading it; if nobody can, planning has become bin-packing. Write the goal first, select only the work that serves it, and leave capacity for the work that will arrive anyway.

### Standup Has Become a Status Report

People recite yesterday's work to the Scrum Master or the manager. Watch who people look at while they talk: the tell is eye contact fixed on authority. The Daily Scrum exists for the Developers to inspect progress toward the Sprint Goal and replan. Walk the board right to left instead of going round the room, and end with who is pairing on what.

### The Sprint Review Is a Rehearsed Demo

Slides, screenshots of software that allegedly exists, success claimed on an environment nothing ships from. Check whether the backlog changed as a result of the last review; if it never does, the review is a performance. Show the real increment, on the environment users touch, to stakeholders who can change the backlog in the room.

### Retrospectives Produce Complaints and Nothing Changes

Retrospectives vent with no experiment at the end, or they generate actions nobody reviews again. Read the action list from the last three retrospectives and count how many shipped. Use the five-stage structure from Esther Derby and Diana Larsen (set the stage, gather data, generate insights, decide what to do, close), leave with one experiment that has an owner, and open the next retrospective by checking it.

### Every Sprint Adds Debt Despite Following Scrum

The team runs the Scrum shell (events, accountabilities, artifacts) with no technical core underneath: no CI, no TDD, no refactoring, no small releases. Martin Fowler called this flaccid Scrum. Check how often the mainline is integrated and how long a full test run takes. Scrum is deliberately silent about engineering, so adopt the XP practices that feed it, starting with continuous integration and tests on every integration.

### Unfinished Work Gets Replanned Like New Work

Carryover from the last Sprint gets a fresh estimate and nobody asks why it did not finish. Track work item age for anything that crosses a Sprint boundary. Treat carryover as a question about the system that produced it (too much WIP, items too large, hidden dependencies) rather than as a new ticket.

### Stakeholders Bid the Team Past Its Own Evidence

In planning, a stakeholder pushes for more than the team's history supports, and everyone pretends the number moved because of new information. Compare the commitment with the last three cycles' throughput. Hold the forecast to the evidence and offer scope choices instead; a team that caves here teaches stakeholders to push harder every time.

### Pull Requests Wait Days for Review

Review latency is not treated as a team objective, or changes are too large to review in one sitting. Measure the time from a pull request being opened to its first review, and the median diff size. Set a review-latency target in hours, keep changes small, and use ship, show, ask so trivial changes stop waiting in the same queue as risky ones.

### The Mainline Is Red Most of the Time

Nobody owns a broken build, so integrating becomes risky and people stop integrating. Count the hours per week the mainline is red. Make "fix or revert within minutes" the team norm, with the person who broke it doing the revert, and keep the CI run near ten minutes so the feedback arrives while the change is fresh.

## Quick Reference

### Starting-Point Checklist for a Team

Run this in a team's first month, and again whenever it feels stuck.

1. State the team's type (stream-aligned, platform, enabling or complicated-subsystem) and check its actual work against it.
2. Write a Sprint Goal, or a service level expectation if the team runs flow instead of Sprints, in one sentence a stakeholder could repeat back.
3. Confirm the technical core is running: continuous integration answering in roughly ten minutes or less, tests that run on every integration, and a named fix-or-revert rule for a red mainline.
4. Confirm trunk-based development: branches merged at least daily, three or fewer active at once, feature flags separating deploy from release.
5. Pick a review regime per kind of change (ship, show or ask) and write it down as a team norm.
6. Instrument the five DORA metrics from the pipeline, not from memory, and review them as a team trend, never as an individual score.
7. Run one retrospective with the five-stage structure and ship at least one experiment from it before the next one.
8. Write the Definition of Done past "merged, tests pass": observable, operable, with a rollback path someone has run.
9. If the team is a platform team, name its first real consuming team and its thinnest viable golden path before building anything wider.
10. Ask, out loud, in the next retrospective: which of these ten items is theater here, and which is real. Write down the answer.

### Numbers and Definitions

| Item | Value or definition | Source |
| --- | --- | --- |
| Sprint length | One month or less | Scrum Guide 2020 |
| Daily Scrum | 15 minutes, for the Developers, to inspect progress toward the Sprint Goal | Scrum Guide 2020 |
| Kanban flow measures | WIP, throughput, work item age, cycle time | Kanban Guide 2025 |
| Little's law | Average cycle time = average WIP / average throughput | Queueing theory |
| Trunk-based development | Three or fewer active branches; merge to trunk at least daily; no code freezes | DORA |
| DORA throughput | Change lead time, deployment frequency, failed deployment recovery time | DORA |
| DORA instability | Change fail rate, deployment rework rate | DORA |
| Team types | Stream-aligned, platform, enabling, complicated-subsystem | *Team Topologies* |
| Interaction modes | Collaboration, X-as-a-Service, facilitating | *Team Topologies* |
| SPACE | Use metrics from at least three of the five dimensions | Forsgren and colleagues, 2021 |

## Sources

- [Manifesto for Agile Software Development](https://agilemanifesto.org/) and [its twelve principles](https://agilemanifesto.org/principles.html): the values and principles quoted in this manual.
- [The Scrum Guide, November 2020](https://scrumguides.org/scrum-guide.html): Sprint length, accountabilities, events, artifacts and commitments.
- [The Kanban Guide, May 2025](https://kanbanguides.org/the-kanban-guide/): the three practices, the four flow measures and service level expectations.
- [DORA: software delivery performance metrics](https://dora.dev/guides/dora-metrics/): the five current metrics and their definitions.
- [DORA: a history of the metrics](https://dora.dev/insights/dora-metrics-history/): the four keys, reliability, the 2023 rename and the 2024 addition of deployment rework rate.
- [DORA: trunk-based development](https://dora.dev/capabilities/trunk-based-development/): the branch count, merge frequency and no-freeze practices.
- [DORA 2025 report](https://dora.dev/research/2025/dora-report/): the renamed report and the seven team profiles.
- [Team Topologies key concepts](https://teamtopologies.com/key-concepts): the four team types and three interaction modes.
- [Melvin Conway, "How Do Committees Invent?" (1968)](https://www.melconway.com/Home/Committees_Paper.html): Conway's law.
- [Google engineering practices: the standard of code review](https://google.github.io/eng-practices/review/reviewer/standard.html): approving changes that improve overall code health.
- [Rouan Wilsenach, "Ship / Show / Ask"](https://martinfowler.com/articles/ship-show-ask.html): the three review categories.
- [Pete Hodgson, "Feature Toggles (aka Feature Flags)"](https://martinfowler.com/articles/feature-toggles.html): the four flag categories.
- [Vincent Driessen, "A successful Git branching model"](https://nvie.com/posts/a-successful-git-branching-model/): GitFlow and its 2020 note of reflection.
- [Martin Fowler, "Flaccid Scrum"](https://martinfowler.com/bliki/FlaccidScrum.html): Scrum without technical practices.
- Kent Beck and Cynthia Andres, *Extreme Programming Explained: Embrace Change*, second edition (Addison-Wesley, 2004): the XP practices.
- Nicole Forsgren, Margaret-Anne Storey and colleagues, "The SPACE of Developer Productivity," *ACM Queue*, 2021: the SPACE framework.
