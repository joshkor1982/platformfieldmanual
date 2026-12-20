---
title: "Software Teams Field Manual"
description: "Agile and XP without the ceremony: what each practice buys, Scrum versus Kanban, trunk-based development, review as teaching, the five DORA metrics, team topologies, and how team practice fails."
sidebar:
  label: "Software Teams"
  order: 123
---

Download the [Software Teams PDF](/field-manuals/software_teams.pdf) for offline use, the [EPUB](/field-manuals/epub/software_teams.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#software-teams-field-manual).

## About This Manual

This manual covers how a software team works day to day: what the Agile Manifesto says, the Extreme Programming engineering practices, Scrum and Kanban, trunk-based development, code review, the DORA delivery metrics, and how teams are shaped and work with each other. It is for engineers who join or lead a team and want to know which practices matter and why. It does not teach tools: [the Git manual](/docs/git/) covers branching commands, [the PR Review manual](/docs/pr_review/) covers how to review a pull request, [the Testing manual](/docs/testing/) covers test design, and [the Platform Engineering manual](/docs/platform_engineering/) covers running a platform as a product for other teams.

If you are new to a team, start with [Read a New Team in Its First Two Weeks](#read-a-new-team-in-its-first-two-weeks). There is no software version to pin. The foundation texts and research figures were checked against their published sources on 2026-12-09: the Agile Manifesto, the November 2020 Scrum Guide, the May 2025 Kanban Guide (v2025.5), DORA's current metrics guide and 2025 report, and the second edition of *Team Topologies* (September 2025).

## Agile Manifesto Origins and Core Values

Agile is a family of ways to build software in short cycles, with frequent feedback from working software. Most team practices you meet today (Sprints, standups, boards, retrospectives) claim to come from it. Before you choose practices, know what the original text says, so you can tell the text apart from later additions.

In February 2001, seventeen practitioners met and wrote the Manifesto for Agile Software Development. It is less than one page long, and it is still published unchanged at agilemanifesto.org. Read it before you accept anyone's summary of it, including this one.

The Manifesto's four values, quoted exactly:

```text
Individuals and interactions over processes and tools
Working software over comprehensive documentation
Customer collaboration over contract negotiation
Responding to change over following a plan
```

The next sentence in the Manifesto is the one most people leave out: "That is, while there is value in the items on the right, we value the items on the left more." Each value is a comparison, not an absolute rule. For example, the second value does not remove documentation. It says that when working software and documents compete for time, working software wins. Most misreadings of the Manifesto, in both directions, come from ignoring that sentence.

Two names appear throughout this manual:

* **XP** (Extreme Programming) is a method Kent Beck developed from 1996. It makes engineering practices central to its method. This manual uses its treatment of pairing, testing, continuous integration and refactoring to complement the work-management practices in Scrum and Kanban.
* **DORA** is a research program, now run by Google Cloud, that publishes reports on software delivery going back to 2014. The name began as an acronym for DevOps Research and Assessment and is now used on its own.

### The Five Principles That Matter Most

The Manifesto has twelve principles behind the four values. Five of them shape daily work more than the rest:

* Deliver working software frequently, from a couple of weeks to a couple of months, with a preference for the shorter timescale. Working software is the primary measure of progress.
* Welcome changing requirements, even late in development. Lower the cost of change instead of refusing change.
* Business people and developers work together daily throughout the project.
* Promote sustainable development: everyone involved should be able to keep a constant pace indefinitely.
* At regular intervals, the team reflects on how to become more effective, then adjusts its behavior.

The Manifesto does not prescribe Sprints, standups, story points, velocity, certifications or scaling frameworks. These belong to particular methods or to later commercial practice, and some methods, such as Scrum, predate the Manifesto. When a debate turns on "agile says", check whether the text says it.

### The Practices That Still Work

After more than twenty years, four ideas from that period still hold wherever teams deliver software well:

* **Small batches.** Short cycles beat long ones in requirements, integration, deployment and learning. DORA's research supports this with data.
* **Feedback over prediction.** Working software in the hands of real users is the strongest evidence you can get. Tests, continuous integration, monitoring, demos and retrospectives are all feedback, at different distances from the user.
* **Trust and autonomy, with clear shared goals.** Teams that own an outcome do better than teams that only complete assigned tickets.
* **Technical excellence first.** The ninth principle says "continuous attention to technical excellence and good design enhances agility." Teams that adopted the meetings without the engineering practices built up technical debt faster (technical debt is the cost of shortcuts in the code, paid later as slower and riskier changes). That is why the XP practices come next.

What fails is equally clear: meetings that produce no feedback, metrics that measure nothing useful, roles held by people without the skills behind them, and the claim "we finished our agile transformation", which contradicts itself because it names an end point for a practice of continuous improvement. [Failure Modes and Fixes](#failure-modes-and-fixes) lists the specific forms and their fixes.

## XP Practices and What Each One Buys

XP is an early agile method that puts engineering practice at its center: it says how to write code. Its idea is to take each practice that helps and do it as much as possible. If review helps, review all the time: pair. If testing helps, write the test first. If integration helps, integrate many times a day.

Scrum deliberately says nothing about engineering practice, so a Scrum team needs its engineering practices from somewhere else. XP is one well-documented source. DORA's research links several of the same practices, continuous integration, trunk-based development, test automation and small batches, to better delivery performance.

The table lists each XP practice, what it is, and what you get for the cost.

| Practice | What it is | What it buys |
| --- | --- | --- |
| Pair programming | Two programmers, one workstation, one problem: a driver at the keyboard and a navigator thinking one level above the current line, switching roles often | Continuous review, continuous design discussion and shared knowledge. It costs extra programmer time, which studies that measured it found partly repaid in fewer defects |
| Test-driven development (TDD) | Write a failing test, make it pass with the simplest code, refactor, repeat | A set of regression tests as a by-product, pressure toward small testable interfaces, and tests that make refactoring safe |
| Small releases | Release the smallest useful increment, early and often | An unreleased feature delivers no value; small releases turn finished work into user feedback sooner |
| Collective code ownership | Anyone may change any code, because tests protect everyone and pairing spreads the knowledge | No queue waiting on one owner, and no lost knowledge when that owner leaves. The cost is a shared standard of care |
| Continuous integration (CI) | Integrate into the shared mainline (the main branch everyone builds from) at least daily, and build and test every integration | Merge conflicts stay small because branches never drift far apart. A failing mainline becomes the whole team's top priority instead of a surprise at release time |
| Ten-minute build | The full build and test run finishes in about ten minutes | Feedback arrives while the change is still fresh in your mind, so people keep integrating often |
| Refactoring | Continuous, small changes to structure that keep behavior the same, protected by tests | You can build only for today's needs, because you can reshape the code safely tomorrow. This is what makes simple design affordable |
| Simple design | The simplest design that passes the tests, shows its intent and has no duplication | You do not pay today for flexibility that a future requirement may never need |
| Sustainable pace | A fixed, limited work week. One week of overtime is sometimes reasonable; a second one in a row is a management failure | Tired programmers write more defects. The practice protects the defect rate, not only morale |
| Whole team (formerly "on-site customer") | Every skill the team needs works inside the team, full time: engineering, product and design | Waiting for a decision adds directly to cycle time (the time from starting work to finishing it), which every other practice tries to reduce |
| Coding standards | One style, decided once, applied everywhere, ideally by an automatic formatter | Diffs contain no formatting changes, so review time goes to design and correctness |
| The planning game | In short cycles, the business side chooses what has value and the technical side estimates the cost. The team plans as much work as it finished last cycle ("yesterday's weather") | Commitments based on measured output instead of hope |

TDD and pairing are still the two most debated practices, and AI coding assistants change the debate. When a model writes the implementation, the tests you wrote first become the specification and the check on what the model produced. Review a generated test more carefully than generated code: a wrong test makes a wrong behavior permanent.

### Daily Pair Programming Practices

Pairing works only with clear roles and regular switching. Without them, one person types and the other stops paying attention. These habits keep pairing productive over a full week:

* **Driver and navigator.** The driver owns the keyboard and the next line of code. The navigator owns the design, the list of tests still to write, and the problems coming in the next few steps. Switch roles on a timer (25 to 30 minutes is common), or use **ping-pong pairing**: one partner writes a failing test, the other makes it pass and writes the next failing test, then you switch.
* **Strong-style pairing.** Llewellyn Falco's rule: for an idea to go from your head into the computer, it must go through someone else's hands. The experienced partner must explain instead of taking the keyboard, which makes it one of the fastest ways to teach a new team member the codebase.
* **Session length.** Pair in blocks of one to two hours with a real break between them. Pairing for a full day takes practice; do not expect it from a new pair.
* **Not every task needs a pair.** Many teams pair by default on production code and work alone on spikes (short, time-limited investigations), toil (repetitive manual operational work) and reading. Write this choice down in your team norms.
* **Mob (ensemble) programming** puts the whole team on one problem at one screen, with the driver changing every few minutes. Use it for hard design decisions and for onboarding, and only when the problem needs the whole team.

## Scrum and Kanban Compared

XP says how to write the code. Scrum and Kanban say how a team organizes the flow of work around the code. Most real teams mix the two, so learn the difference before you pick either one by default.

**Scrum**, defined by the Scrum Guide (November 2020 edition), divides work into Sprints: fixed-length cycles of one month or less. Many teams choose two weeks. Scrum has three accountabilities:

* The **Product Owner** orders the Product Backlog and is accountable for the value of the product.
* The **Scrum Master** helps the team and the organization use Scrum well.
* The **Developers** do the work of building each Increment.

Scrum has five events. The Sprint contains the other four:

* **Sprint Planning** starts the Sprint: the team sets the Sprint Goal and selects the work for it.
* The **Daily Scrum** is a 15-minute event for the Developers to check progress toward the Sprint Goal and adjust their plan. Many teams call it the standup.
* The **Sprint Review** shows the result of the Sprint to stakeholders (the people outside the team who depend on its work), and the group decides what to change next.
* The **Sprint Retrospective** ends the Sprint: the team looks at how it worked and chooses improvements.

Scrum also has three artifacts, each with a commitment that gives it a target:

* The Product Backlog (the ordered list of everything the product might need), with its Product Goal.
* The Sprint Backlog (the work selected for this Sprint), with its Sprint Goal.
* The Increment (the usable result of the work so far), with its Definition of Done.

**Kanban**, defined for software teams by the Kanban Guide (May 2025 edition), has no fixed cycle. It has three practices: define and visualize a workflow, actively manage the items in it, and improve it. It requires four flow measures:

* **WIP** (work in progress): items started but not finished.
* **Throughput**: items finished per unit of time.
* **Work item age**: time since an unfinished item started.
* **Cycle time**: time from an item's start to its finish.

The Kanban Guide also defines a **service level expectation** (SLE): a forecast of how long an item should take from start to finish, stated as a time and a probability. For example, "85 percent of items finish in eight days or less." David Anderson's Kanban Method, an older and broader version of Kanban, lists six general practices: visualize, limit WIP, manage flow, make policies explicit, implement feedback loops, and improve collaboratively and experimentally.

The table compares the two side by side. Story points are relative size estimates a team gives its items, and velocity is the number of story points a team finishes per Sprint.

| | Scrum | Kanban |
| --- | --- | --- |
| Unit of planning | The Sprint, one month or less | Continuous flow; the team pulls work when it has capacity |
| What limits work | What the team selects at Sprint Planning | Explicit controls on work in progress across the defined workflow, such as per-column limits, combined limits or other written pull policies |
| Core measurement | None required. Velocity is common practice but is not in the Scrum Guide | WIP, throughput, work item age and cycle time |
| Forecasting | Usually from past velocity | A service level expectation from past cycle times, or a Monte Carlo simulation (thousands of random trials over past throughput, which give a range of likely finish dates) |
| Fits best | Teams that control what work comes in and benefit from a regular shared planning and review rhythm | Teams whose work arrives continuously and where interruptions are part of the job: operations, site reliability engineering (SRE) and platform teams |
| Warning sign | Unfinished work rolls into every next Sprint, and urgent work interrupts every Sprint | Nobody updates the board, or the WIP controls never stop anyone from starting work |

### Scrumban: Scrum Events With Kanban Flow

If your team must fit into an organization that uses Scrum terms, a practical default is **Scrumban**: keep Scrum's events and accountabilities, and run the work itself as continuous flow.

* Use a board with WIP limits and written policies for each column.
* Make Sprint Planning a short session that sets a goal and refills the "ready" column, instead of filling the Sprint up to a number.
* In the Daily Scrum, walk the board from right to left, with the oldest and blocked items first.
* Replace velocity with throughput and cycle time.
* Reduce estimation to one question: "Does this item fit inside our service level expectation? If not, split it."

### Effect of WIP Limits on Cycle Time

WIP limits work because of Little's law, a result from queueing theory: `average cycle time = average WIP / average throughput`. It relates long-run averages, so measure all three over a representative period and with the same start and finish points on the workflow.

For example, a team with 12 items in progress that finishes 3 items per week has an average cycle time of 4 weeks. Cap WIP at 6, and if throughput holds at 3 items per week, average cycle time drops to 2 weeks. Nobody works harder; fewer items wait in line behind each other. The law does not say how much of the cycle time is waiting and how much is active work. Measure those intervals separately to find the queues, and treat a new limit as an experiment: watch throughput and blocked work as well as cycle time.

### Classes of Service for Urgent and Important Work

Some work costs more the longer it waits. This is its cost of delay. If you treat all work the same, urgent work interrupts everything without rules. A **class of service** is a written policy for one type of work:

| Class | Policy | Example |
| --- | --- | --- |
| Expedite | Ignores WIP limits and starts at once, with as many people as it needs. Strictly capped (the classic rule is one at a time) and reviewed afterward | Production incident, security patch for a vulnerability under active attack |
| Fixed date | Scheduled backward from the date, with a time buffer | Compliance deadline, contract date |
| Standard | The default class. First in, first out within each priority, forecast by the service level expectation | Features, planned platform changes |
| Intangible | Important but not urgent. Protected by a fixed share of capacity, or it never gets done | Paying down technical debt, automating toil, documentation |

Two rules matter most:

* **Cap the expedite class.** If anyone can mark work as expedite, the team is back to having work pushed onto it regardless of capacity.
* **Give the intangible class a fixed share of capacity.** Improvement work loses every one-to-one priority comparison with feature work, yet it decides how fast the team can deliver next quarter.

## Trunk-Based Development Versus Long-Lived Branches

The board controls how work flows through the team; the branching model controls how code flows into the mainline. Both decide how big each batch of change is. The figure follows one change from the board to users.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/software_teams-light.svg" alt="The path of one small change. 1: a developer pulls an item from the Ready column into In progress, where a WIP limit caps how many items are open. 2: the work becomes a small commit on a branch that lives for hours, not weeks. 3: it goes to review as ship, show or ask. 4: it merges into trunk, the one shared mainline, and the ten-minute CI build runs. If the build fails, the team fixes or reverts within minutes. 5: a green build deploys to production with the feature flag off. 6: switching the flag on releases the feature without deploying again. Change lead time runs from commit to deploy; cycle time runs from pull to release." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/software_teams-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Notice that the change stays small at every step, and that deploying and releasing are separate: the code reaches production with its flag off, and switching the flag on releases it.</figcaption>
</figure>

**Trunk-based development** means everyone integrates their work into one shared mainline (the trunk) at least daily. They commit small changes directly, or use branches that live for hours, not weeks. The opposite approach is long-lived feature branches. GitFlow is the most elaborate form: separate develop, release and feature branches that live for weeks. [The Git manual](/docs/git/#branching-and-merging) covers the branch commands.

The evidence favors trunk-based development. Merge conflicts grow with how far branches drift apart, and drift grows with time and with the rate of change. Integrating often is the only way to keep merges small. A large merge hides integration problems until late, for the same reason a large release does.

DORA's trunk-based development guidance lists the practices it links to higher delivery performance:

* Three or fewer active branches in the repository.
* Branches merged to trunk at least once a day.
* No code freezes and no separate integration phases.

GitFlow's own author added a note to the original GitFlow post in March 2020. It tells teams that practice continuous delivery to adopt a simpler workflow.

| | Trunk-based development | Long-lived branches (GitFlow) |
| --- | --- | --- |
| Integration frequency | At least daily | Days to weeks |
| Merge conflict size | Small, because branches stay close to trunk | Large, found late |
| What controls a release | A runtime switch such as a feature flag, or a change that is compatible and complete on its own | Merging the branch |
| Fits | Continuous delivery with one active release line | Versioned software with several supported release lines, such as a library that maintains several major versions at once |

### Feature Flags Separate Deploy From Release

A **feature flag** is a runtime switch that selects a code path. With flags, unfinished work can merge to trunk and deploy to production switched off. You release the feature later by changing configuration, not by deploying again. This separates deploying code from releasing a feature. Flags are one way to do this while integrating often; small, backward-compatible changes are another, and not every change needs a flag. A flag does not make a change safe on its own. Test the change with the flag on and with it off, and check what runs regardless of the flag, such as database migrations and startup code.

Pete Hodgson's classification names four kinds of flag. They matter because each kind lives for a different length of time:

| Flag kind | Purpose | Lifetime |
| --- | --- | --- |
| Release | Hide unfinished or untested work | Days to weeks; delete after full rollout |
| Experiment | Compare variants, such as A/B tests | Until the experiment ends; delete it and record the decision |
| Ops | Kill switches, and switches that turn off costly features during overload | Long-lived on purpose |
| Permission | Turn features on for some users or customer tiers | Long-lived product configuration |

When you create a release or experiment flag, give it an owner and a removal condition. An old flag that nobody removes makes the code harder to read and test. Treat flag removal as routine work.

## Code Review as Teaching

Code reaches trunk through review, and how a team reviews decides how it learns. Review is the main place a team teaches its members. A review that only says "approved" teaches nothing. A review that explains why a pattern helps, and links to a place in the codebase that already does it well, improves the next several changes from that author, including the ones this reviewer never sees. There are two main ways to review, and most teams use a mix:

* **Pairing** is continuous review: a second person sees the code the whole time it is written, and catches design errors while they are cheap to fix. The cost is a thinner written record.
* **Asynchronous pull-request review** works across time zones and leaves a lasting record, but it reviews the work after it is written. It fails in two ways. Reviews wait in a queue (a review that waits a day often costs more delivery time than the defects it catches). Or reviewers approve large diffs without reading them, often with a one-word "LGTM" ("looks good to me") once a diff passes a few hundred lines.

Google's public engineering practices are the best-documented standard for asynchronous review. Their core rules:

* Keep changes small. A few hundred lines is already large.
* Respond quickly. One business day is the maximum time to respond to a review request. Track review latency as a team goal.
* Automate every check a machine can do, so people discuss design, correctness and operability instead of formatting.
* Approve once the change definitely improves the overall health of the code, even if it is not how you would have written it.
* Prefix optional comments with `nit:` and state clearly what blocks approval.
* As an author, write a readable description, review your own diff before you ask for review, and keep the change small enough to review.

### Choose a Review Mode With Ship, Show, Ask

Not every change needs the same review. **Ship, show, ask**, from Rouan Wilsenach, gives each change one of three labels:

* **Ship:** merge directly. Use for trivial changes or changes already reviewed while pairing.
* **Show:** merge, then share the change for comment and learning.
* **Ask:** wait for review before merging.

Agree on the mix as an explicit team norm, instead of one review gate applied to every change.

### Review Generated Code Like Any Other Code

AI coding assistants move effort from writing code to reviewing it. Hold generated code to the same standard as hand-written code. The human author owns every line, and a model's output must never push a diff past a size a person can review. [The PR Review manual](/docs/pr_review/) gives the step-by-step review procedure.

### Write a Definition of Done That Includes Operability

The Definition of Done is the team's shared list of what "done" means for a change. A list that stops at "merged, tests pass" counts unreleased code as finished. For a continuously deployed service, consider a list that works like a pre-release checklist, which is also the natural place for review to check more than correctness. For a product with a separate release decision, state the release-ready quality criteria in the Definition of Done instead, and track release completion separately. A list for a continuously deployed service:

* Tests are written and pass at every level the change touches, and no test is left disabled.
* The change is deployed to production, switched off behind a flag if that is how the team ships. A staging branch does not count.
* The change is observable: it has enough metrics, logs and traces to answer "is it working?" without logging in to a server, and its alerts go to a person who agreed to receive them. [The Observability manual](/docs/observability/) covers alert design.
* The change is operable: a runbook entry covers the failures this change can cause, and someone has tested the rollback.
* Every flag is registered with an owner and a removal condition. Database migrations are reversible or explicitly staged.

"You build it, you run it" is the team-culture form of the same list: the team that ships a change is also on call for it (reachable to respond when its alerts fire). When the authors get the alerts, they have a direct reason to meet every item above.

## The DORA Metrics

Review and the Definition of Done govern single changes; DORA's metrics show how the whole delivery system performs. Its current guide defines five software delivery metrics in two groups:

| Group | Metric | What it measures |
| --- | --- | --- |
| Throughput | Change lead time | Time from a change being committed to version control until it is deployed in production |
| Throughput | Deployment frequency | The number of deployments in a period, or the time between deployments |
| Throughput | Failed deployment recovery time | Time to recover from a deployment that fails and needs immediate intervention |
| Instability | Change fail rate | The share of deployments that need immediate intervention, such as a rollback or hotfix (an urgent fix deployed outside the normal schedule) |
| Instability | Deployment rework rate | The share of deployments that are unplanned and made to address a production incident |

A finding repeated across a decade of reports: for most teams, high throughput and high stability occur together. Small batches, strong automated tests and frequent integration are the practices to investigate when you want to improve both. Track the result for your own service: shipping faster without those supporting practices does not make changes safer.

### Older Names for the Same Metrics

Older articles and dashboards use older names. This history helps you map them to the current five:

* The original **four keys** were deployment frequency, lead time for changes, change failure rate and time to restore service.
* In 2021, DORA expanded its operational measure from availability to **reliability**. Some material called reliability a "fifth metric"; DORA's own history now says that label was inaccurate.
* In 2023, **time to restore service** (often quoted as MTTR, mean time to restore) was renamed and redefined as **failed deployment recovery time**. The new name makes clear it measures recovery from failures caused by deployments, not all incident response.
* In 2024, **deployment rework rate** was added as the fifth delivery metric.
* In 2025, the annual report was renamed from *Accelerate State of DevOps* to *State of AI-assisted Software Development*. It described seven team profiles, found by grouping teams with similar performance, stability and well-being, instead of the familiar elite, high, medium and low tiers.

### Use the Metrics Without Turning Them Into Targets

The metrics help a team only while nobody is rewarded or punished by them. Follow these rules:

* Measure systems and trends, never individuals. A per-engineer deployment frequency has no valid meaning.
* Compare a team with its own history, not with other teams. DORA's guide warns that comparing very different applications is misleading.
* Start with an agreed definition of each metric and a small sample. Take deployment timestamps from the pipeline where you can, and connect them to incident and recovery records, with someone reviewing which deployment caused which incident. Publish the queries and the known gaps, and improve the data over time; you do not need a complete pipeline integration before the team can learn from the numbers.
* Always report throughput beside stability. Optimizing either one alone produces fast outages or stable systems that never change.
* Keep the metrics out of performance reviews. Goodhart's law says that once a measure becomes a target, it stops being a good measure: people improve the number, and the number drifts away from the thing it was meant to show.

### Pair DORA With SPACE and Flow Metrics

Five numbers cannot answer every question about a team. Use two other views beside DORA:

* **SPACE** (Forsgren and colleagues, 2021) names five dimensions of developer productivity: Satisfaction and well-being, Performance, Activity, Communication and collaboration, and Efficiency and flow. It exists to stop teams from relying on a single metric. Pick a small set of metrics from at least three of the five dimensions, and mix system data with survey data. Never treat an Activity count (commits, pull requests, lines, hours) as a judgment on its own: activity is the easiest dimension to see and the least meaningful.
* **Flow metrics** (WIP, throughput, work item age and cycle time, from [Scrum and Kanban Compared](#scrum-and-kanban-compared)) cover the time DORA's lead time leaves out: from the moment the team accepts work to the moment it delivers it, not only from commit to production.

A team that watches only one family of metrics misses what the other families show.

## Team Shape and Interaction

The metrics show how a team performs. Its shape, and its boundaries with other teams, decide much of what it can achieve.

A **balanced team** puts engineers, a product manager and a designer together, full time, on one product. It is XP's whole-team practice under a newer name: waiting for a decision adds to cycle time, and a balanced team has every decision-maker inside the team. A team that only completes tickets handed to it by separate product and design groups brings back the handoff delay the practice removes.

### The Four Team Types

*Team Topologies* (Matthew Skelton and Manuel Pais; second edition, September 2025) describes how to shape teams across an organization. It names four team types:

| Team type | What it does |
| --- | --- |
| Stream-aligned | Owns one area of the business from end to end and delivers directly to users. Most teams should be this type |
| Platform | Provides internal services that reduce the cognitive load (the amount each team must know and keep in mind) on stream-aligned teams. Judged by how much faster and more independently those teams deliver |
| Enabling | Joins another team for a limited time to build a capability in it, then leaves |
| Complicated-subsystem | Owns a component that needs rare, deep specialist knowledge |

If a team cannot say which type it is, or its actual work does not match its answer, discuss that at the next retrospective. A platform team serves internal users the way a product team serves customers; [the Platform Engineering manual](/docs/platform_engineering/#platform-as-a-product) covers that subject.

### Conway's Law: Systems Mirror Team Communication

Team shape affects the software, not only the organization chart. **Conway's law**, from Melvin Conway's 1968 paper "How Do Committees Invent?", says that organizations design systems that copy their own communication structures. A common example: four groups that build a compiler produce a compiler with four passes.

The **inverse Conway maneuver** uses the law on purpose. Decide the architecture you want first, then shape the teams and their communication paths to match it. Otherwise your organization chart decides your architecture for you.

### The Three Interaction Modes

*Team Topologies* also names three ways teams work with each other. When teams disagree about how much help to expect, naming the mode often settles the question:

| Mode | What it is | Fits |
| --- | --- | --- |
| Collaboration | Two teams work closely together on a shared problem for a limited period | Discovery and new interfaces. Costly, so always temporary |
| X-as-a-Service | One team uses what another team provides through a defined interface, with little ongoing communication | Anything stable. The target mode for a platform team |
| Facilitating | One team helps another team learn a capability | The normal mode for an enabling team. Ends when the other team has the capability |

For example, if a team that uses your API as a service asks for a daily call about it, they are asking for collaboration-level attention on an X-as-a-Service product. The healthy order is to collaborate, then make the interface stable, then offer it as a service, and to agree from the start when the collaboration ends.

## Read a New Team in Its First Two Weeks

The sections so far describe practices as they should work. When you join a team, you see how they actually work through its meetings, because the meetings are the easiest part of a team to observe. Two weeks of watching them tells you more than an onboarding document:

* Does the standup discuss the board and end with people agreeing who pairs on what? Then the team likely plans its day together.
* What did the last Sprint Review decide? Ask what stakeholders learned, whether they could change the plan, and whether the backlog changed or the current plan was confirmed on purpose.
* Are the actions from the retrospective two Sprints ago done?
* Is Sprint Planning short and calm? That usually means backlog refinement (clarifying and splitting items before planning) happened earlier and did its job.

Look at several recent meetings, and talk with the team about what you see, before you decide what to fix. One meeting can mislead. Do not criticize the meetings in your first week. Be the most useful participant in the room until the team trusts your judgment, then help fix them. The next section lists the problems you are most likely to find.

## Failure Modes and Fixes

Team practices fail in recognizable ways. Each entry names the symptom the way you would notice it, then gives the likely cause, how to check it, and the fix.

### Velocity Keeps Rising but Nothing Ships Faster

**Cause:** velocity has become a target, usually compared across teams or quarters, and story points have grown to meet it.

**Check:** plot velocity against throughput (items finished) or cycle time over the same period. If velocity rises while throughput and cycle time stay flat, ask whether the mix of work changed. If it did not, the points likely changed, not the amount of work.

**Fix:** stop comparing velocity across teams, stop setting velocity targets, and forecast from throughput and cycle time instead.

### Everyone Is Busy but Little Gets Finished

**Cause:** too much work in progress. Each person has several items open, so every item waits while people switch between them.

**Check:** average the items in progress and the items finished per week over the last several weeks, then apply Little's law from [Effect of WIP Limits on Cycle Time](#effect-of-wip-limits-on-cycle-time) to estimate average cycle time. To see how much of it is waiting, compare the time items spend in wait states (queued for review, blocked) with the time someone works on them.

**Fix:** as a starting experiment, set a WIP limit per board column, below the current WIP. Finish or drop items before starting new ones. When someone is blocked, have them help finish another item instead of starting a new one. After a few weeks, review the effect on throughput and cycle time and adjust the limits.

### The Sprint Is Filled to a Number and the Goal Is Written Afterward

**Cause:** the team fills the Sprint to match last Sprint's velocity, then writes a goal that describes the selected work.

**Check:** ask team members to state the Sprint Goal without reading it. If nobody can, planning has become a fitting exercise, not a goal-setting one.

**Fix:** write the goal first, select only the work that serves it, and leave capacity for the work that will arrive during the Sprint anyway.

### Urgent Work Breaks Into Every Sprint

**Cause:** the team has no written rule for urgent work, so anyone can interrupt the Sprint, or the team's work is mostly reactive and does not fit fixed Sprints.

**Check:** count the items added after Sprint Planning in the last three Sprints, and who requested each one. If unplanned items are a large share of the work every Sprint, the interruptions are normal work, not exceptions.

**Fix:** define [classes of service](#classes-of-service-for-urgent-and-important-work) with a capped expedite class. Reserve a fixed share of capacity for unplanned work. If most work arrives unplanned, switch to Kanban or Scrumban flow.

### Standup Has Become a Status Report

**Cause:** people report yesterday's work to the Scrum Master or the manager instead of planning the day with each other.

**Check:** watch who people address while they talk, and ask whether the meeting changes anyone's plan for the day. If people speak mostly to the manager and nothing changes, the meeting is likely working as a report.

**Fix:** return the [Daily Scrum](#scrum-and-kanban-compared) to its purpose, planning the day among the Developers. Walk the board from right to left instead of going around the room, and end with who pairs on what.

### The Sprint Review Is a Rehearsed Demo

**Cause:** the review shows slides, screenshots and results from an environment that never ships to users, so it produces no real feedback.

**Check:** ask what the last few reviews decided and what stakeholders learned. A review that confirms the current plan is still a decision. If nobody can name a decision and the backlog never changes, the review is likely a presentation, not an inspection.

**Fix:** show the real increment, in the environment users actually use, to stakeholders who can change the backlog in the meeting.

### Retrospectives Produce Complaints and Nothing Changes

**Cause:** retrospectives end without an experiment, or they produce actions that nobody checks again.

**Check:** read the action lists from the last three retrospectives and count how many actions were completed.

**Fix:** use the five-stage structure from Esther Derby and Diana Larsen: set the stage, gather data, generate insights, decide what to do, close. Leave with one experiment that has an owner, and start the next retrospective by checking it.

### Every Sprint Adds Technical Debt Despite Following Scrum

**Cause:** the team runs Scrum's events, accountabilities and artifacts with no engineering practices underneath: no CI, no TDD, no refactoring, no small releases. Martin Fowler calls this "flaccid Scrum".

**Check:** check how often each person integrates into the mainline, and how long a full test run takes.

**Fix:** adopt the [XP practices](#xp-practices-and-what-each-one-buys) alongside Scrum. Start with continuous integration and tests on every integration.

### Unfinished Work Gets Replanned Like New Work

**Cause:** work that did not finish in the last Sprint gets a new estimate, and nobody asks why it did not finish.

**Check:** track work item age for every item that crosses a Sprint boundary.

**Fix:** treat unfinished work as a question about the system that produced it (too much WIP, items too large, hidden dependencies), not as a new ticket.

### Stakeholders Push for More Than the Team's History Supports

**Cause:** in planning, a stakeholder asks for more than the team has ever delivered, and the team agrees as if new information had changed the forecast.

**Check:** compare the commitment with the team's throughput over the last three cycles.

**Fix:** keep the forecast at what the evidence supports, and offer choices about scope instead. A team that agrees to an unsupported number teaches stakeholders to push harder next time.

### Pull Requests Wait Days for Review

**Cause:** the team does not treat review latency as a goal, or changes are too large to review in one sitting.

**Check:** measure the time from a pull request opening to its first review, and the median diff size.

**Fix:** set a review-latency target in hours, within Google's one-business-day maximum. Keep changes small, and use [ship, show, ask](#choose-a-review-mode-with-ship-show-ask) so trivial changes do not wait in the same queue as risky ones.

### The Mainline Build Fails Most of the Time

**Cause:** nobody owns a broken build, so integrating becomes risky and people stop integrating.

**Check:** count the hours per week that the mainline build fails.

**Fix:** make "fix or revert within minutes" the team rule, with the person whose change broke the build doing the revert. Keep the CI run near ten minutes (XP's ten-minute build) so feedback arrives while the change is fresh.

### Only One Person Can Change Part of the System

**Cause:** one person wrote and maintains a component alone, so all changes to it wait for that person, and the team loses the knowledge if that person leaves.

**Check:** list who committed to that part of the code in the last year. Run this in the repository, with the directory of the component in place of `<path>`:

```console
$ git shortlog -sn --since="12 months ago" HEAD -- <path>
```

The output lists each author with a commit count. A history concentrated on one name is a reason to check continuity, not proof that only one person knows the code: pairing, review and squash merges all spread knowledge without spreading author counts. Add co-author trailers and review records where you have them, then ask another team member to explain, change and recover the component using the existing documentation.

**Fix:** rotate pairs so that someone else works on the component with its owner, run an ensemble session on the next change to it, and adopt collective code ownership as a team rule.

### Old Feature Flags Make the Code Hard to Follow

**Cause:** release and experiment flags were created without an owner or a removal condition, so they stay in the code after the rollout or experiment ends.

**Check:** list every flag in your flag system or configuration with its creation date and owner. Count the release and experiment flags older than a few months.

**Fix:** give each flag an owner and a removal condition, delete the flags that are fully rolled out, and create a removal task each time you create a release or experiment flag.

## Quick Reference

The checklist and table below collect the practices and numbers from the body of this manual.

### Starting Checklist for a Team

Run this checklist in a team's first month, and again whenever the team feels stuck.

1. State the team's type (stream-aligned, platform, enabling or complicated-subsystem) and check its actual work against it.
2. Write a Sprint Goal, or a service level expectation if the team runs flow instead of Sprints, in one sentence a stakeholder could repeat.
3. Confirm the engineering basics: continuous integration that answers in about ten minutes or less, tests that run on every integration, and a written fix-or-revert rule for a failing mainline.
4. Confirm trunk-based development: branches merged at least daily, three or fewer active at once, and a way to separate deploy from release, such as feature flags.
5. Choose a review mode per kind of change (ship, show or ask) and write it down as a team norm.
6. Agree on definitions for the five DORA metrics, collect them from pipeline and incident records where you can, and review them as a team trend, never as an individual score.
7. Run one retrospective with the five-stage structure, and complete at least one experiment from it before the next one.
8. Extend the Definition of Done past "merged, tests pass": observable, operable, with a rollback path someone has tested.
9. If the team is a platform team, name its first real consuming team and the thinnest [golden path](/docs/platform_engineering/#golden-paths-not-mandates) (a supported route through the platform for one common job) that serves it, before building anything wider.
10. At the next retrospective, ask which of these ten items the team does only on paper and which it does for real. Write down the answer.

### Numbers and Definitions

| Item | Value or definition | Source |
| --- | --- | --- |
| Sprint length | One month or less | Scrum Guide 2020 |
| Daily Scrum | 15 minutes, for the Developers, to check progress toward the Sprint Goal | Scrum Guide 2020 |
| Kanban flow measures | WIP, throughput, work item age, cycle time | Kanban Guide 2025 |
| Service level expectation | How long an item should take from start to finish, as a time and a probability | Kanban Guide 2025 |
| Little's law | Average cycle time = average WIP / average throughput | Queueing theory |
| Trunk-based development | Three or fewer active branches; merge to trunk at least daily; no code freezes | DORA |
| Review response time | One business day at most | Google engineering practices |
| DORA throughput | Change lead time, deployment frequency, failed deployment recovery time | DORA |
| DORA instability | Change fail rate, deployment rework rate | DORA |
| Team types | Stream-aligned, platform, enabling, complicated-subsystem | *Team Topologies* |
| Interaction modes | Collaboration, X-as-a-Service, facilitating | *Team Topologies* |
| SPACE | Use metrics from at least three of the five dimensions | Forsgren and colleagues, 2021 |

## Sources

- [Manifesto for Agile Software Development](https://agilemanifesto.org/) and [its twelve principles](https://agilemanifesto.org/principles.html): the values and principles quoted in this manual.
- [The Scrum Guide, November 2020](https://scrumguides.org/scrum-guide.html): Sprint length, accountabilities, events, artifacts and commitments.
- [The Kanban Guide, May 2025](https://kanbanguides.org/the-kanban-guide/): the three practices, the four flow measures and service level expectations.
- [DORA: software delivery performance metrics](https://dora.dev/guides/dora-metrics/): the five current metrics, their definitions, and the warning against comparing different applications.
- [DORA: a history of the metrics](https://dora.dev/insights/dora-metrics-history/): the four keys, reliability, the 2023 rename and the 2024 addition of deployment rework rate.
- [DORA: trunk-based development](https://dora.dev/capabilities/trunk-based-development/): the branch count, merge frequency and no-freeze practices.
- [DORA 2025 report](https://dora.dev/research/2025/dora-report/): the renamed report and the seven team profiles.
- [Team Topologies key concepts](https://teamtopologies.com/key-concepts): the four team types and three interaction modes.
- [Melvin Conway, "How Do Committees Invent?" (1968)](https://www.melconway.com/Home/Committees_Paper.html): Conway's law.
- [Google engineering practices: the standard of code review](https://google.github.io/eng-practices/review/reviewer/standard.html): approving changes that improve overall code health.
- [Google engineering practices: speed of code reviews](https://google.github.io/eng-practices/review/reviewer/speed.html): one business day as the maximum time to respond to a review request.
- [Rouan Wilsenach, "Ship / Show / Ask"](https://martinfowler.com/articles/ship-show-ask.html): the three review categories.
- [Pete Hodgson, "Feature Toggles (aka Feature Flags)"](https://martinfowler.com/articles/feature-toggles.html): the four flag categories.
- [Vincent Driessen, "A successful Git branching model"](https://nvie.com/posts/a-successful-git-branching-model/): GitFlow and its 2020 note of reflection.
- [Martin Fowler, "Flaccid Scrum"](https://martinfowler.com/bliki/FlaccidScrum.html): Scrum without technical practices.
- [Git documentation: git-shortlog](https://git-scm.com/docs/git-shortlog): summarizing commits by author.
- Kent Beck and Cynthia Andres, *Extreme Programming Explained: Embrace Change*, second edition (Addison-Wesley, 2004): the XP practices, including the ten-minute build.
- Nicole Forsgren, Margaret-Anne Storey and colleagues, "The SPACE of Developer Productivity," *ACM Queue*, 2021: the SPACE framework.
