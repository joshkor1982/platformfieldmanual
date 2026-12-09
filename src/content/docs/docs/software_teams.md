---
title: "Software Teams Field Manual"
description: "Agile and XP stripped of ceremony: what each practice buys, Scrum versus Kanban, trunk versus branches, the DORA four, and the anti-patterns that eat a team alive."
sidebar:
  label: "Software Teams"
  order: 53
---

## About This Manual

This is a field manual for working on a software team, not a tool. It has no version to pin and no flag to check, so it leans on checklists and comparison tables instead of commands: use them the way you would use a command, as something you run against your own team and read the result from.

It condenses the author's own book on agile methods and software team culture. Where this manual gives you a one-line rule, the book gives you the history, the primary source, and the argument against the obvious counterexample. Two source practices carry most of the weight here and are named plainly throughout: **XP** (Extreme Programming, Kent Beck's 1996 method, the technical core almost every working team runs under some other name) and **DORA** (DevOps Research and Assessment, the Google-run research program that has published annual delivery-performance research since 2014, collected in the 2018 book *Accelerate*).

Checked and current as of 9 December 2026.

## What Agile Actually Claimed

Seventeen practitioners met at a ski resort in February 2001 and wrote the Manifesto for Agile Software Development. It is under a page, still published unchanged at agilemanifesto.org, and almost nobody arguing about agile today has reread it. Read the actual values before you accept anyone's paraphrase, including this one.

The Manifesto states that its authors value:

* individuals and interactions over processes and tools
* working software over comprehensive documentation
* customer collaboration over contract negotiation
* responding to change over following a plan

Then the sentence everyone drops: "That is, while there is value in the items on the right, we value the items on the left more." These are comparatives, not absolutes. "Working software over comprehensive documentation" does not abolish documentation; it ranks proof above paperwork when the two compete. Nearly every bad-faith reading of the Manifesto, in either direction, works by deleting that sentence.

Behind the values sit twelve principles. Five of them do most of the work in practice:

* Deliver working software frequently, weeks not months, and treat working software as the primary measure of progress.
* Welcome changing requirements, even late, because driving down the cost of change beats fencing change out.
* Business people and developers work together daily.
* Sustainable pace: everyone involved should be able to maintain the pace indefinitely.
* At regular intervals, the team reflects and adjusts.

Notice what the Manifesto does not contain: sprints, standups, story points, velocity, certifications, or scaling frameworks. Everything on that list was added later by a particular method or by the market. Knowing the difference lets you argue from the text instead of from the brand.

### What Survived Contact With Reality

Strip away two decades of branding, and a hard core survived everywhere software is done well:

* **Small batches.** Short feedback cycles beat long ones in requirements, integration, deployment, and learning. DORA's research backs this with data now, not just argument.
* **Feedback loops over prediction.** Working software in real users' hands is the only evidence that fully settles an argument. Tests, CI, monitoring, demos, and retrospectives are the same idea at different radii.
* **Trust and autonomy with alignment.** Teams that own outcomes outperform teams that execute tickets.
* **Technical excellence as a precondition.** The ninth principle, continuous attention to technical excellence, turned out to be the whole game. Teams that adopted the meetings without the engineering got faster at accumulating debt. That is why the next section is the longest in this manual.

What calcified into theater, just as plainly: ceremony without feedback, metrics without meaning, roles without craft, and "we did our agile transformation" as a sentence that refutes itself by naming an end state. The [Anti-Patterns](#anti-patterns) section names the specific forms.

## XP's Practices

XP (Extreme Programming) is the only one of the original lightweight methods that took a position on how code is actually written. Its thesis: take the practices that demonstrably help and turn each dial to maximum. If review helps, review continuously: pair. If testing helps, test first. If integration helps, integrate many times a day. XP lost the brand war to Scrum by the late 2000s, but Scrum governs no engineering practice at all, so every Scrum team that actually works imported its engineering from somewhere, and that somewhere is XP. DORA's research later validated the underlying claims with data: continuous integration, trunk-based development, test automation, and small batches predict delivery performance.

| Practice | What it is | What it buys |
| --- | --- | --- |
| Pair programming | Two programmers, one workstation, one problem: a driver at the keyboard, a navigator thinking one level up, rotating frequently | Continuous review, continuous design discussion, and knowledge spread, for roughly 15 percent more programmer time and measurably fewer defects |
| Test-driven development (TDD) | Write a failing test, make it pass with the simplest code, refactor, repeat | A regression harness as a by-product, design pressure toward small testable interfaces, and a ratchet that makes refactoring safe |
| Small releases | Release the smallest useful increment, early and often | An unreleased feature is inventory earning nothing; small releases turn work into evidence sooner |
| Collective code ownership | Anyone may change any code, because tests protect everyone and pairing spreads the knowledge | No queues waiting on one owner, no bus-factor outage when that owner leaves; the price is a shared standard of care |
| Continuous integration | Integrate to the shared mainline at least daily, with every integration built and tested | Merge pain stays small because divergence stays small; a red mainline becomes everyone's top priority, not a surprise at release time |
| Refactoring | Continuous, small, behavior-preserving restructuring, under tests | The ability to build only for today because you can reshape for tomorrow; the funding source for simple design |
| Simple design | The simplest design that passes the tests, reveals intention, and has no duplication | No speculative generality paid for today against a requirement that may never arrive |
| Sustainable pace | A fixed, bounded work week; one crunch week is sometimes honest, a second one is a management failure | Tired programmers write tomorrow's defects; the practice protects the defect rate, not just morale |
| Whole team (formerly on-site customer) | Every skill the team needs, embedded, full time: engineering, product, design | Distance to a decision-maker is cycle time, and cycle time is the thing every other practice is trying to reduce |
| Coding standards | One style, decided once, applied everywhere | Diffs carry no formatting noise, freeing review for design and correctness |
| The planning game | Short cycles of the business side choosing value and the technical side pricing cost, capacity set by what actually finished last cycle ("yesterday's weather") | Commitments grounded in measured reality instead of optimism |

TDD and pairing remain the two genuinely contested practices in 2026, reopened by AI-assisted coding from a new angle: when a model drafts the implementation, the tests you wrote first become the specification and the leash on what it produced. Treat a generated test with more suspicion than generated code; a wrong test institutionalizes a wrong behavior.

### Pairing Mechanics That Keep It Sustainable

Pairing rots into "one types, one scrolls their phone" without active roles and rotation. A few mechanics separate sustainable pairing from burnout theater:

* **Driver and navigator.** The driver owns the keyboard and the next line; the navigator owns the design, the test list, and the trap two steps ahead. Rotate on a timer (25 to 30 minutes) or with **ping-pong pairing**: one partner writes a failing test, the other makes it pass and writes the next failing test, then they swap.
* **Strong-style pairing.** For an idea to go from your head into the computer, it must go through someone else's hands. It forces the senior partner to articulate instead of grab the keyboard, and it is one of the fastest onboarding techniques known.
* **Session length.** Ninety to 120 minutes with a real break. A full day of pairing is an advanced skill, not a day-one expectation.
* **Not everything needs a pair.** Teams commonly pair by default on production code and solo on spikes, toil, and reading. Say so explicitly in team norms.
* **Mob (ensemble) programming** puts the whole team on one problem at one screen, driver rotating every few minutes. Use it for gnarly design decisions and onboarding, sized to the problem, not worn as an identity.

## Scrum and Kanban Compared

Both frameworks answer "how does a team organize its work," and most real teams blend them. Know the difference before you default to either one.

| | Scrum | Kanban |
| --- | --- | --- |
| Unit of planning | The Sprint: a fixed-length box, two weeks by default | Continuous flow; no box, work pulled as capacity allows |
| What limits work | Capacity committed at Sprint Planning | An explicit WIP (work in progress) limit per board column |
| Core measurement | Velocity (story points per Sprint), now in retreat | Cycle time, throughput, and work item age |
| Forecasting | Capacity times velocity | Service level expectations read off historical cycle time, or Monte Carlo simulation over throughput history |
| Fits best | Teams that control their own intake and benefit from a shared discovery cadence | Teams whose arrival is continuous and interruption is legitimate: operations, SRE, and platform teams |
| Named events | Sprint, Sprint Planning, Daily Scrum, Sprint Review, Sprint Retrospective | None prescribed; visualize, limit WIP, manage flow, make policies explicit, implement feedback loops, improve experimentally |
| Failure smell | "Carryover" is a permanent word, every sprint invaded by urgent work | A board nobody updates, or WIP limits that never bind |

The practical default for a team that must coexist with an organization speaking Scrum is **Scrumban**: keep Scrum's events and accountabilities, run the work itself as flow. A board with WIP limits and explicit policies; planning becomes a short goal-setting and replenishment session instead of capacity Tetris; the Daily Scrum walks the board right to left, oldest and blocked items first; velocity retires in favor of throughput and cycle time; estimation shrinks to right-sizing ("does this fit inside our service level expectation? if not, split it").

The arithmetic behind WIP limits is Little's law: `average cycle time = average WIP / average throughput`. A team with 12 items in progress finishing 3 per week has a 4-week average cycle time. Cap WIP at 6 with the same throughput, and average cycle time halves to 2 weeks, with nobody working harder. Halving WIP halves cycle time by pure arithmetic, because items stop queuing behind each other.

Not all work carries the same cost of delay, and pretending otherwise lets urgent work ambush the whole system. A **class of service** is an explicit policy bundle per work type:

| Class | Policy | Example |
| --- | --- | --- |
| Expedite | Breaks WIP limits, swarmed immediately; strictly capped (one at a time is the classic rule), reviewed after the fact | Production incident, security patch under active exploit |
| Fixed date | Scheduled backward from the date with buffer | Compliance deadline, contract gate |
| Standard | Default class, first in first out within priority, forecast by service level expectation | Features, planned platform changes |
| Intangible | Important, not urgent; protected by an explicit capacity allocation or it never runs | Debt paydown, toil automation, documentation |

The two moves that matter: cap the expedite lane (an expedite lane everyone can invoke is just a second push system), and protect the intangible class with an explicit allocation, because improvement work loses every head-to-head priority fight while silently deciding next quarter's throughput.

## Trunk-Based Development Versus Long-Lived Branches

Trunk-based development (TBD) means integrating all work into a single shared mainline at least daily, through direct small commits or branches that live hours, not weeks. The opposite pole is long-lived feature branches, with GitFlow (develop branches, release branches, feature branches living for weeks) as the elaborate extreme.

The argument is settled. Merge pain is proportional to divergence, and divergence is time multiplied by change rate, so short-lived integration is the only move that keeps merges trivial. Big-bang merges hide integration risk until the worst possible moment, the same lesson that applies to big-bang releases. DORA's research has repeatedly associated trunk-based practice (fewer than three active branches, branches merged within a day) with higher delivery performance, and GitFlow's own author added a note to the original post in 2020 telling continuous-delivery teams to use something simpler.

| | Trunk-based development | Long-lived branches (GitFlow) |
| --- | --- | --- |
| Integration frequency | At least daily | Days to weeks |
| Merge conflict size | Small, because divergence stays small | Large, discovered late |
| What gates a release | A feature flag, decided at runtime | The branch merge itself |
| Fits | Continuous delivery, one active release line | Genuinely versioned, multi-release-line software (a library shipping several supported major versions at once) |

What makes trunk-based development safe in practice is **feature flags**: a runtime switch that selects a code path, letting incomplete work merge to trunk and ship dark, with the release happening later by configuration rather than by deploy. The categories matter because their lifecycles differ: release flags (days to weeks, deleted after full rollout), experiment flags (live for the experiment, deleted with the decision recorded), ops flags (kill switches and load-shedding levers, long-lived on purpose), and permission flags (entitlement by customer tier, long-lived product configuration). Every release and experiment flag needs an owner and a removal condition at creation; a stale flag is a landmine with a well-known body count, and flag cleanup is routine work, not a someday wish.

## Code Review as Teaching

Two review regimes dominate, and most teams run a blend. Pairing is continuous review by construction: the code has had a second set of eyes on it the entire time it was written, catching design errors while they are still cheap, at the cost of a thinner written trail. Asynchronous pull-request review scales across time zones and leaves an archaeology-grade record, but reviews the crime scene after the fact, and its failure modes are queueing (a review that waits a day has already cost more flow than most defects would have) and theater (the "LGTM" skim once a diff passes a few hundred lines).

The craft, distilled from the best-documented public standard for async review:

* Keep changes small. A few hundred lines is already large.
* Review promptly. Treat review latency as a team-level objective measured in hours, not days.
* Automate everything a machine can say, so humans discuss design, correctness, and operability instead of formatting.
* The standard is "this definitely improves code health," not "this matches how I would have written it."
* Prefix preferences with `nit:` and say plainly what actually blocks approval.
* Author courtesy: a readable description, a self-review pass before requesting review, and a reviewable size.

A useful synthesis for deciding which regime a change deserves is **ship, show, or ask**: label every change as ship (merge directly, trivial or already pair-reviewed), show (merge, then share for comment and learning), or ask (block on review before merging), with the mix an explicit team norm rather than one gate applied to everything.

Review is the real teaching moment on a team, not a gate that happens to teach incidentally. A review that only says "approved" teaches nothing; a review that explains why a pattern helps, with a link to where the codebase already does it well, raises the floor of the next five changes that reviewer never sees. As AI-generated code moves effort from writing to reviewing, hold generated code to the exact standard of typed code, with the human author owning every line, and never let a model's volume push a diff past reviewable size.

### Definition of Done, Including Operability

A change is never "done" at merged and green. A Definition of Done that stops at "merged, tests pass" declares inventory to be value; a production-grade one reads like a preflight card, and is the natural place for review to check more than correctness:

* Tests written and green at every level the change touches, with no quarantined test left behind.
* Deployed to production, dark behind a flag if that is how the team ships. A staging branch does not count.
* Observable: metrics, logs, and traces sufficient to answer "is it working?" without a shell on a box, with alerts wired to a human who agreed to receive them.
* Operable: a runbook entry for the failure modes this change introduces, and a believed rollback path.
* Flags registered with an owner and a removal condition; migrations reversible or explicitly staged.

"You build it, you run it" is the cultural version of that card: the team that ships a change holds the pager for it, which closes the feedback loop that makes every bullet above self-enforcing instead of aspirational.

## The DORA Four

DORA (DevOps Research and Assessment) is the research program, now run inside Google, that put numbers behind "fast teams are safer." Its original four keys, still the vocabulary most teams reach for first:

| Metric | What it measures | What it tells you |
| --- | --- | --- |
| Deployment frequency | How often the organization deploys code to production | Batch size, inverted: smaller batches deploy more often |
| Lead time for changes | Time from code committed to code successfully running in production | How much of your pipeline and process is friction versus work |
| Change failure rate | Percentage of deployments causing a production failure that needs remediation | Whether speed is coming at the cost of safety |
| Time to restore service | How long to recover when a deployment causes a failure | How fast the team detects and reverses its own mistakes |

The headline finding, replicated across years and tens of thousands of respondents: throughput and stability correlate positively. Fast teams are safer, not despite moving fast but because of the practices (small batches, strong automated tests, trunk-based development) that let them move fast at all. The speed-versus-safety trade-off, at the level of delivery practice, is mostly false.

Two corrections worth carrying, because quoting the four without them dates you: DORA renamed "time to restore service" to **failed deployment recovery time** in 2023, to make clear it measures deployment-caused failures specifically, not general incident response. And current guidance adds a fifth dimension, **reliability** (whether the service meets its own availability, latency, and correctness targets), paired with the original four. Use "the DORA four" to talk about throughput and stability together; know the fifth exists before someone asks.

### Using the Metrics Without Weaponizing Them

* Measure systems and trends, never individuals. There is no legitimate per-engineer deployment frequency.
* Compare a team against its own history, not against other teams, whose risk profiles and definitions of "deployment" differ enough to make ranking noise.
* Instrument from the pipeline, not from self-report, and publish the queries behind the number.
* Pair throughput with stability always. Optimizing either alone produces fast outages or stable stagnation.
* The moment a metric becomes a target in a performance review, it has stopped measuring (Goodhart's law): people optimize what is scored, and every proxy has slack between itself and the thing it proxies.

### DORA Is Not the Whole Picture

Pair the four with two companion frameworks instead of trying to make four numbers answer every question. **SPACE** (Satisfaction and well-being, Performance, Activity, Communication and collaboration, Efficiency and flow) exists to kill the single-metric fantasy: pick a small set of metrics spanning at least three of the five dimensions, mix system data with survey data, and never promote an Activity count (commits, PRs, lines, hours) to a verdict, because activity is the dimension most visible and least meaningful. **Flow metrics** (cycle time, throughput, WIP, work item age, from [Scrum and Kanban Compared](#scrum-and-kanban-compared)) cover the span DORA's lead time deliberately does not: from work accepted to work delivered, not just from commit to production. A team that watches only one family develops that family's characteristic blindness.

## Balanced Teams and Platform as Product

A **balanced team** embeds engineers, a product manager, and a designer together, full time, on one product. It is XP's whole-team practice wearing a modern label: distance to a decision-maker is cycle time, and a balanced team puts every decision-maker in the room. The alternative, a team that executes tickets handed down from product and design groups elsewhere, reintroduces the handoff delay the practice exists to remove.

**Platform as product** applies the same discipline to internal infrastructure: treat the platform team's internal engineers as customers, with discovery, documentation, and error messages as the product's user interface. The habits that separate a platform from a renamed operations department:

* Know your users' concrete journeys (create a service, deploy a change, find out why a request failed) and time them.
* Measure adoption, not existence. A capability nobody uses is inventory with a cost.
* Offer the paved road; do not mandate it. A mandate kills the feedback that tells you the road is bad.
* Say no with a roadmap, not a shrug: classes of service and service level expectations for intake, an outcome-based roadmap for prioritization.
* Ship the thinnest viable platform first: one golden path serving one real tenant team end to end, in production, before generalizing.

The organizational shape behind both ideas is Team Topologies' four team types: stream-aligned (owns a slice end to end, delivers directly to users), platform (reduces other teams' cognitive load, measured by their velocity), enabling (embeds temporarily to grow a capability, then leaves), and complicated-subsystem (owns a component needing rare, deep specialty). A team that cannot say which of the four it is, and whose actual work ledger disagrees with the answer it gives, has found its own retro pain already.

This team shape is not an aesthetic choice. **Conway's law** (1968): organizations design systems that mirror their own communication structures. Four teams building a compiler produce a four-pass compiler, whether anyone intends it or not. The **inverse Conway maneuver** turns the law into a tool: decide the architecture you want, then shape the teams and their communication paths to match, instead of discovering your architecture by looking at your org chart after the fact.

Teams interact in exactly three modes, and naming the mode out loud is half of most organizational-friction conversations:

| Mode | What it is | Fits |
| --- | --- | --- |
| Collaboration | Two teams work jointly on a shared problem for a bounded period | Discovery, new interfaces; expensive, and explicitly temporary |
| X-as-a-Service | One team consumes what another provides through a defined interface, minimal ongoing communication | Anything stable; the platform's target mode |
| Facilitating | One team helps another acquire a capability | An enabling team's native mode, ending when the capability has transferred |

When a tenant team wants a daily call about an API you provide as a service, they are asking for collaboration pricing on an as-a-service product. Healthy evolution is collaborate, harden, then serve, with the expensive mode always scheduled to end.

## Anti-Patterns

Named bluntly, because naming them is most of the fix.

| Anti-pattern | What it looks like | What it actually is |
| --- | --- | --- |
| Velocity theater | Velocity tracked across teams or quarters, used to compare teams or set targets | Story points are a planning aid local to one team; the instant velocity gets a target attached, points inflate to meet it. Velocity measures estimation culture, not output |
| Sprint cargo cult (capacity Tetris) | The team fills the Sprint to match last Sprint's velocity number, then invents a goal afterward to decorate the load | Planning is a commitment device, not a bin-packing exercise; a Sprint with no real goal makes every other event into administration |
| The standup that became a status meeting | Round-robin recitations delivered to the Scrum Master or the manager, eye contact fixed on authority | The Daily Scrum exists for the team to replan itself, not to report upward. The tell: who people are talking to |
| Demo theater | Rehearsed slideware, screenshots of software that allegedly exists, success claimed on an environment nothing ships from | The review exists to put the real increment in front of real stakeholders and adapt the backlog; a rehearsed performance proves nothing and teaches nothing back |
| The complaint circle / amnesia loop | Retrospectives that vent with no experiment at the end, or that generate actions nobody ever reviews again | The retrospective is the improvement engine for every other practice in this list; without it, every other anti-pattern here has no mechanism to get fixed |
| Flaccid Scrum | The Scrum shell (events, accountabilities, artifacts) with no technical core underneath: no CI, no TDD, no refactoring, no small releases | Scrum is silent, deliberately, about how software is engineered. Without XP's engineering practices feeding it, each Sprint adds debt and the events become the administration of slowness |
| Carryover amnesia | Unfinished work from last Sprint gets replanned as if it were new, and nobody asks why it did not finish | A symptom treated as a new ticket instead of a question about the system that produced it |
| Negotiation theater | A stakeholder bids the team up past its own evidence in planning, and everyone pretends the number moved because of new information | Capacity is physics, not a negotiating position; a team that caves here teaches stakeholders to always push harder |
| Ivory-tower platform | A platform built to the platform team's own aesthetics, without discovery, then adopted by mandate | Platform as product inverted: no users were consulted, so adoption has to be forced instead of earned, and resentment follows at leisure |

### Reading a Team Fast

The events are the most observable surface a team has. A fortnight of watching them tells you more than any onboarding document:

* If standup talks to the board and ends with pairs forming, daily steering is alive.
* If the review contains surprises and the backlog visibly moves during it, the team is honest with its stakeholders.
* If retro actions from two sprints ago actually shipped, the improvement engine runs.
* If planning is short and calm, refinement happened somewhere else first, and it was real.

Three or more misses against this list, and you have found where a new team member's quiet contribution should start: not by critiquing the events on day one, but by being the best participant in the room until you have standing to help fix them.

## Starting-Point Checklist for a New Team

Run this in a team's first month, and again whenever it feels stuck.

1. State the team's type (stream-aligned, platform, enabling, or complicated-subsystem) and check the actual work ledger against it.
2. Write a Sprint Goal, or a service level expectation if the team runs flow instead of Sprints, in one sentence a stakeholder could repeat back.
3. Confirm the technical core is actually running: continuous integration answering in roughly ten minutes or less, tests that run on every integration, and a named fix-or-revert decision for a red mainline.
4. Confirm trunk-based development: branches merged within a day, fewer than three active at once, feature flags separating deploy from release.
5. Pick one review regime per kind of change (ship, show, or ask) and write it down as a team norm, not a tribal assumption.
6. Instrument the DORA four from the pipeline, not from memory, and review them as a team trend, never as an individual score.
7. Run one retrospective with the five-stage structure (set the stage, gather data, generate insights, decide, close) and ship at least one experiment from it before the next one.
8. Write the Definition of Done past "merged, tests pass": observable, operable, with a rollback path stated and believed.
9. If the team is a platform team, name its one real tenant and its thinnest viable golden path before building anything wider.
10. Ask, out loud, in the next retro: which of these ten items is theater here, and which is real. Write down the honest answer.

## Sources

This manual condenses the author's own book on agile methods and software team culture. For the full argument and the primary citations, read the book's chapters on the lineage, Extreme Programming, Scrum, Kanban and flow, technical practices, teams and topologies, and measuring what matters. Its own primary canon, each worth reading in the original:

- Manifesto for Agile Software Development, 2001: [https://agilemanifesto.org/](https://agilemanifesto.org/) and its twelve principles at [https://agilemanifesto.org/principles.html](https://agilemanifesto.org/principles.html)
- Ken Schwaber and Jeff Sutherland, *The Scrum Guide*, November 2020 edition: [https://scrumguides.org/scrum-guide.html](https://scrumguides.org/scrum-guide.html)
- Kent Beck and Cynthia Andres, *Extreme Programming Explained: Embrace Change*, second edition, 2004
- David J. Anderson, *Kanban: Successful Evolutionary Change for Your Technology Business*, 2010, and the Kanban Guide at [https://kanbanguides.org/](https://kanbanguides.org/)
- Nicole Forsgren, Jez Humble, and Gene Kim, *Accelerate: The Science of Lean Software and DevOps*, 2018
- DORA, annual State of DevOps research: [https://dora.dev/](https://dora.dev/), including the four keys guide at [https://dora.dev/guides/dora-metrics-four-keys/](https://dora.dev/guides/dora-metrics-four-keys/)
- Matthew Skelton and Manuel Pais, *Team Topologies*, second edition, 2025

Checked and current as of 9 December 2026.
