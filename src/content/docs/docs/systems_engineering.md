---
title: "Systems Engineering for Platform Engineers Field Manual"
description: "Write requirements you can test, define interfaces between teams, choose between options with a weighted trade study, find failures early with FMEA, and verify, baseline and review a platform without drowning in documents."
sidebar:
  label: "Systems Engineering"
  order: 6
---

Download the [Systems Engineering for Platform Engineers PDF](/field-manuals/systems_engineering.pdf) for offline use, the [EPUB](/field-manuals/epub/systems_engineering.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#systems-engineering-for-platform-engineers-field-manual).

:::tip[Fast answers]
- **Requirement**: one unambiguous statement of what the system must do or how well, with "shall", a defined pass or fail criterion (a number and unit when the property is quantitative), and a named way to check it. See [Write a Testable Requirement](#write-a-testable-requirement).
- **Quality attribute**: a "how well" requirement, such as availability, performance, security, operability or maintainability. Also called a non-functional requirement.
- **Interface**: any place where two components or two teams exchange something: an API (application programming interface), a message, a file, a network port, shared storage. See [Define Interfaces and Contracts](#define-interfaces-and-contracts).
- **Trade study**: a recorded comparison of options against weighted criteria taken from the requirements. See [Choose Between Options With a Trade Study](#choose-between-options-with-a-trade-study).
- **FMEA** (failure mode and effects analysis): a table of how each part can fail, what happens then, and how likely and how visible each failure is. See [Find Failures Early With FMEA](#find-failures-early-with-fmea).
- **Verification**: proof that you built it right: the system meets each requirement.
- **Validation**: proof that you built the right thing: the system does the job its users need.
- **Baseline**: an approved, versioned snapshot of requirements, design or the built product that changes only through a recorded decision. See [Control Configuration With Baselines](#control-configuration-with-baselines).
- **Design review**: a scheduled check, by people outside the design team, that the design meets the requirements before work moves on. See [Run Design Reviews](#run-design-reviews).
- **Start with one practice**: write each requirement so a test can prove it, and keep a file that maps every requirement to its test. The [traceability check](#run-the-traceability-check) does this in 75 lines of Python.
:::

## About This Manual

This manual teaches the systems engineering practices that pay off on a platform: requirements, interfaces, trade studies, failure analysis, verification and validation, baselines, design reviews and risk tracking, and where each one turns into documents nobody reads. It links the manuals that own neighboring topics: [Platform Engineering](/docs/platform_engineering/) for layering and failure domains, [Testing](/docs/testing/) for test design, [Compliance](/docs/compliance/) for security controls and the Risk Management Framework, [Site Reliability Engineering](/docs/sre/) for reliability targets, and [ADRs and Design Docs](/docs/adrs_design_docs/) for decision records. It is for platform engineers who never studied systems engineering, including those on defense and government programs that use this vocabulary. If a requirement cannot be tested, start at [Write Requirements You Can Test](#write-requirements-you-can-test). To pick between options this week, start at [Choose Between Options With a Trade Study](#choose-between-options-with-a-trade-study). To set up the files and checks, go to [Deploy the Systems Engineering Kit in a Repository](#deploy-the-systems-engineering-kit-in-a-repository).

Systems engineering is a practice, not one tool. Terms and processes follow the **INCOSE Systems Engineering Handbook, 5th edition** (2023) from the International Council on Systems Engineering, **ISO/IEC/IEEE 15288:2023**, the **NASA Systems Engineering Handbook** (NASA/SP-2016-6105 Rev2), the Systems Engineering Body of Knowledge (**SEBoK v2.15**), the US Department of Defense **Systems Engineering Guidebook** (2022) and **IEC 60812:2018** for FMEA, all checked on 2026-12-13. The scripts use only the Python standard library and were run with **Python 3.14.7**; every number in a worked example comes from running them.

## Systems Engineering Purpose and Scope

Systems engineering is the discipline of making a whole system work, across its whole life, when many parts and many people build it. A component engineer asks "does my service work?" A systems engineer asks "do all the services, teams, networks and procedures together do the job, and will they still do it in three years?"

An example: a platform runs a message store at three sites and a central hub. Each team tests its own part and every test passes. On the first day of integration, the site store cannot reach the hub: the hub team expected the hub to connect to the sites, and the site firewalls allow only outbound connections. No component was wrong. The system was wrong, because nobody wrote down who connects to whom. Systems engineering is the set of habits that finds that problem in a design document in week one instead of in the lab in month six.

### The Life of a System

Every system passes through the same activities, whether a team names them or not: **concept** (what problem, what kinds of solution), **requirements** (what it must do and how well), **design** (components, connections, and which component meets which requirement), **build**, **integrate** (join the components and make the interfaces work), **verify** (prove each requirement is met), **validate** (prove it does the job for real users), **operate** (run, upgrade and change it) and **retire** (move users and data off and shut it down). ISO/IEC/IEEE 15288, the international standard for system life cycle processes, groups these into stages (concept, development, production, utilization, support and retirement), lets the processes repeat and overlap, and does not require one model or method.

### The V-Model

The V-model draws the same activities as a V. You go down the left side defining the system and splitting it into smaller parts. You go up the right side building, joining and checking them. Each level on the left defines how the level across from it on the right is checked.

Read it across: system requirements are checked by system verification, and interfaces are checked by integration tests. The rule the V teaches: write the check when you write the definition, not after the build.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/systems_engineering-light.svg" alt="The V-model in five levels. Down the left side the team defines the system, from stakeholder needs to system requirements, then architecture and interfaces, then component design. At the bottom the team builds the code, configuration and images. Up the right side the team checks the result, from component tests to integration tests, then system verification, then validation. Each level on the left defines the check across from it on the right: component design defines the component tests, architecture and interfaces define the integration tests, system requirements define system verification, and stakeholder needs define validation, which real users perform in the real setting." width="760" height="495" loading="lazy" />
  <img class="fig-d" src="/diagrams/systems_engineering-dark.svg" alt="" aria-hidden="true" width="760" height="495" loading="lazy" />
  <figcaption>Each red arrow pairs a definition with the check that proves it, written at the same time. Validation answers to stakeholder needs, not to the requirements.</figcaption>
</figure>

### Small V's in Iterative Delivery

The V does not mean one long pass with testing at the end. Iterative and agile teams run a small V for every change. A user story with acceptance criteria is a requirement with its verification attached, and the pipeline that builds, tests and deploys the change climbs the right side of the V in minutes. The large V remains for what changes slowly: interfaces between teams, quality attributes such as availability, and decisions that are expensive to reverse.

### Systems Engineering for Platform Teams

A platform is the kind of system this discipline was made for. Many teams build on it, so it has many interfaces. It lives for years, so the reasons for its design must survive the people who made them. It carries other teams' availability and security, so a failure in one part spreads. A team building one service can skip most of this manual. A platform team serving twenty teams across several sites cannot.

## Write Requirements You Can Test

Requirements come first because every later practice depends on them: a trade study scores options against them, a test verifies them, and a design review checks the design against them. When requirements are vague, every later step argues about opinions instead of facts.

### Functional Requirements and Quality Attributes

A **functional requirement** says what the system does: "The site store shall deliver messages between clients at the same site." A **quality attribute** says how well, under what conditions. Quality attributes usually drive the architecture more than functions do, because many designs can perform a function but few can meet a hard availability or recovery target.

| Quality Attribute | What It Asks | Example Requirement |
| --- | --- | --- |
| Availability | Does it keep working when parts fail? | The site store shall accept writes with any one of its three nodes stopped. |
| Performance | How fast, at what load? | The site store shall deliver 95 percent of messages within 500 ms at 2000 messages per second. |
| Security | What is allowed and what is refused? | The site cluster shall refuse to start an image with no valid signature from the release key. |
| Operability | Can operators run and repair it? | The node replacement procedure shall restore full redundancy within 60 minutes. |
| Maintainability | Can it be changed safely? | A minor version upgrade shall complete with no message loss and no manual steps. |

### Write a Testable Requirement

A testable requirement uses **"shall"**, so readers can tell it from goals and comments. It is **verifiable**: it has a defined pass or fail method and the operating conditions under which it applies. When the property is quantitative, that means a number and a unit; when it is qualitative, it means explicit permitted or prohibited behavior, or inspection criteria, such as REQ-005's refusal of unsigned images or REQ-007's required runbook procedure in [Write the Requirements File](#write-the-requirements-file). It holds **one idea**, so it passes or fails as a unit. It states what is needed, not how to build it, and it carries a short rationale. The NASA handbook uses "shall" for a requirement, "will" for a statement of fact and "should" for a goal. ISO/IEC/IEEE 29148, the requirements engineering standard, lists similar characteristics, including necessary, unambiguous, singular, feasible and verifiable.

| Bad Requirement | Problem | Testable Version |
| --- | --- | --- |
| The platform should be highly available. | A goal with no number | The API gateway shall answer 99.9 percent of valid requests successfully in each 30-day window. |
| The system shall be fast and secure. | Two ideas, no measure | Split into a latency requirement with a percentile and a load, and a separate security requirement. |
| Logs shall be retained as needed. | "As needed" cannot fail | Audit logs shall be retained for 400 days. |
| The system shall use Kafka. | States a solution, not a need | The site store shall keep messages for 7 days and replay them in order to a consumer that reconnects. |
| The operator shall check backups daily. | An activity, not a system property | The backup job shall raise an alert when the newest restorable backup is older than 26 hours. |

When you do not know a number yet, do not leave a blank "to be determined". The NASA handbook recommends a best estimate marked TBR (to be resolved), with who resolves it and by when.

### Turn Stakeholder Needs Into Requirements

A **stakeholder** is anyone who uses, pays for, runs, secures or depends on the system. A **need** is what a stakeholder wants, in their words: "my team must keep working when the link to the hub is down." Ask each stakeholder group what they do with the system, what happens to them when it fails, and what would make them stop using it. Give each need an ID (`NEED-1`) and a source. One need often produces several requirements: the need above produces local delivery during an outage, how long an outage the site survives, and how fast the backlog drains afterward.

### Let a Quality Attribute Shape the Design

Some quality attributes decide the architecture before anyone compares products. Take the need "each site keeps working during a long network split," for a store that must keep one consistent copy of each message. Many databases and message clusters use majority consensus: they need a **quorum**, a majority of their members, to accept writes. Stretched across sites, such a store splits badly: the sites on the minority side lose quorum and stop accepting writes. For the majority-consensus store considered here, the requirement rules out a stretched cluster, and the design becomes one independent cluster per site, each with its own local write authority, that replicates to the hub. Not every store works this way: some replicate with several writers and tunable consistency, and keep accepting writes on both sides of a split at the cost of conflicts to resolve afterward. Compare the data loss, conflict resolution and consistency trade-offs of each design before you generalize the choice.

Record that decision with its reason and a **reopen trigger**, the condition that makes the team look at it again: "reopen if sites get two independent links with an agreed outage limit under 5 minutes."

### Trace Needs to Tests

**Traceability** is the chain from each need to its requirements, to the design element that meets each requirement, to the test or other evidence that proves it. Trace up to answer "why does this component exist?" Trace down to answer "what breaks if this requirement changes?"

| Need | Requirement | Design Element | Verification |
| --- | --- | --- | --- |
| NEED-1: sites work during a link outage | REQ-001: local delivery while the hub link is down | Independent store cluster per site | `test_local_delivery_during_partition` |
| NEED-1 | REQ-004: forward the queued backlog within 2 hours after a 24-hour outage | Store-and-forward queue to the hub | `test_backlog_drain_after_outage` |
| NEED-2: operators repair without the vendor | REQ-008: full redundancy within 60 minutes | Node replacement runbook | Demonstration record |
| NEED-3: only approved software runs | REQ-005: refuse unsigned images | Admission policy | `test_unsigned_image_rejected` |

Keep this table as a file in the repository and check it with a script in continuous integration (CI), the automated build and test run on every change. The [deploy section](#deploy-the-systems-engineering-kit-in-a-repository) builds both.

### Manage Changes to Requirements

Requirements change, and that is normal; the danger is a change nobody traces. Change a requirement in a pull request that also updates the tests it traces to. The traceability check fails if a requirement points to a test that no longer exists. When the change alters a quality attribute or an interface another team depends on, record the decision and tell those teams before you merge.

## Define Interfaces and Contracts

Most integration failures happen at interfaces, because each side tests only its own half. This section shows how to find every interface, write it down, and keep it compatible. [Platform Engineering](/docs/platform_engineering/#clean-interfaces) covers what makes an interface clean.

### Find Every Interface

An interface is anything two components or two teams must agree on:

| Kind | Examples | What Both Sides Must Agree On |
| --- | --- | --- |
| API | REST, gRPC, a command-line tool another tool calls | Operations, fields, errors, authentication, version |
| Message format | Events on a topic, a queue payload | Schema, encoding, ordering, delivery guarantee |
| File | A config file one team writes and another reads | Path, format, who writes, when it is complete |
| Network | A port and protocol between hosts or sites | Who connects to whom, port, direction, encryption |
| Shared storage | A bucket, a database table, a volume | Who writes, who reads, layout, retention |

Interfaces between teams matter most, because a team can fix a mismatch inside its own code in an afternoon.

### List Connections as Who Dials Whom

For network interfaces, write one row per connection: which side opens it, the protocol and port, and the direction across each firewall. That list is the start of the interface control document and the source of the firewall rules, so both come from one record.

| From (Opens the Connection) | To | Protocol and Port | Crosses | Purpose |
| --- | --- | --- | --- | --- |
| Site store | Hub store | TLS (Transport Layer Security) over TCP 443 | Site firewall, outbound | Forward messages |
| Site agent | Hub metrics endpoint | HTTPS 443 | Site firewall, outbound | Push health and metrics |
| Hub deploy service | Site cluster API | None | Not allowed | Sites pull configuration instead |
| Site cluster | Site registry mirror | HTTPS 443 | Inside the site | Pull images |

Writing "not allowed" makes a design rule visible: sites accept no inbound connections, so every exchange starts at the site.

### Write an Interface Control Document

An **interface control document** (ICD) is the written agreement for one interface, owned by one team and approved by the teams on both sides. On a platform it can be a short Markdown file in the provider's repository:

```markdown
# ICD-003: Site store to hub store

Owner: hub team. Consumers: every site team.
Status: approved, version 2.1, tag icd-003-v2.1

## Purpose
Sites forward messages to the hub for central consumers.

## Connection
Site store opens TLS over TCP 443 to hub.example.test. Mutual TLS;
the site certificate is issued by the platform CA.

## Data
Message schema: schemas/message.v2.json. Encoding: JSON, UTF-8.
Ordering: per site, per topic. Delivery: at least once; the hub
removes duplicates by message ID for 24 hours.

## Behavior Under Failure
The site queues up to 24 hours of messages when the hub is unreachable.
The hub answers 429 when full; the site retries with backoff.

## Versioning
Minor versions add optional fields only. A major version runs beside
the old one for at least 90 days.

## Verification
Contract tests: tests/contract/test_site_hub.py (run in both pipelines).
```

The verification line ties the ICD to the V: the interface on the left is checked by contract tests on the right. [Testing](/docs/testing/#contract-tests-check-that-your-mocks-match-the-real-service) shows how to write them.

### Version Interfaces and Keep Them Compatible

Agree on the compatibility rules before anyone proposes a change:

- **Additive changes** (a new optional field or operation) raise the minor version and must not break existing consumers.
- **Breaking changes** (removing or renaming a field, changing a meaning or a default) raise the major version, and the old version keeps running beside the new one for a stated period.
- **Consumers ignore fields they do not know**, so the provider can add fields safely.
- **The provider runs every consumer's contract tests** before it releases.

### Split a System Along Its Interfaces

Many platforms start as one engineer's system, held together by one person's knowledge of the whole design. More engineers cannot work on it in parallel until the parts are separated. List the components, list every interface between them with the tables above, write an ICD for each interface that will cross a team boundary, and only then split ownership along those interfaces. Splitting first produces teams that change each other's behavior without knowing it.

## Choose Between Options With a Trade Study

A trade study records why you chose one option, so the reasoning survives the meeting. It turns requirements into weighted criteria, scores each option, and checks whether the winner holds when the weights change. [Platform Engineering](/docs/platform_engineering/#score-the-options-in-a-weighted-table) shows the weighted table for build, buy or adopt decisions; this section adds screening, criteria from requirements, and the sensitivity check.

### Screen Options Against Hard Requirements First

Some requirements are pass or fail. An option that fails one is out, however well it scores elsewhere, so screen first and score only what passes. In the message store example, five options were proposed: a cluster stretched across all sites, a hosted service in a central region, and three ways to run an independent store at each site. The network split requirement removes the stretched majority-consensus cluster (its minority sites lose quorum) and the central service (sites cannot reach it during a split). Three options remain: A, a three-node cluster per site; B, one node plus a warm standby (a second node kept up to date that takes over when the first fails); and C, two nodes plus a witness (a small third member that only votes, so the pair keeps quorum when one node stops).

### Define and Weight the Criteria

Take criteria from the quality attributes and constraints. Agree on the weights, and commit them, before anyone scores, so nobody can adjust weights to favor an option. Weights in points that sum to 100 are easy to read.

| Criterion | Weight | Comes From |
| --- | --- | --- |
| Availability | 30 | REQ-002: writes continue with one node stopped |
| Operating effort | 25 | A team of four supports all sites |
| Hardware cost | 20 | Fixed hardware budget per site |
| Recovery time | 15 | REQ-008: full redundancy within 60 minutes |
| Upgrade effort | 10 | Upgrades with no manual steps |

### Score the Options: A Worked Example

Score each option from 1 (poor) to 5 (best) on each criterion, with one sentence of evidence per score. The scores below are teaching assumptions for hypothetical designs, not measurements; their basis follows the table. Formula: `total = sum(weight x score)` and `normalized = total / sum(weights)`, which keeps the result on the 1 to 5 scale.

| Criterion (Weight) | A: Three-Node Cluster | B: One Node and a Warm Standby | C: Two Nodes and a Witness |
| --- | --- | --- | --- |
| Screening: hard requirements (network split, REQ-002) | Pass | Pass | Pass |
| Availability (30) | 5 | 3 | 4 |
| Operating effort (25) | 3 | 4 | 3 |
| Hardware cost (20) | 2 | 4 | 3 |
| Recovery time (15) | 5 | 2 | 4 |
| Upgrade effort (10) | 4 | 3 | 3 |
| **Total** | **380** | **330** | **345** |
| **Normalized** | **3.80** | **3.30** | **3.45** |

- A: 30 x 5 + 25 x 3 + 20 x 2 + 15 x 5 + 10 x 4 = 150 + 75 + 40 + 75 + 40 = 380
- B: 30 x 3 + 25 x 4 + 20 x 4 + 15 x 2 + 10 x 3 = 90 + 100 + 80 + 30 + 30 = 330
- C: 30 x 4 + 25 x 3 + 20 x 3 + 15 x 4 + 10 x 3 = 120 + 75 + 60 + 60 + 30 = 345

Option A wins with 380. The basis for each assumed score:

- **Availability**: A keeps writing with any one node stopped (5); C keeps quorum through the witness but stops after a second loss (4); B pauses writes while the standby takes over (3).
- **Operating effort**: B has one active node to run (4); A and C both run quorum members (3).
- **Hardware cost**: B and C need two full nodes, and C adds a small witness (4 and 3); A needs three full nodes (2).
- **Recovery time**: A and C rebuild a lost member while still serving (5 and 4, C with less spare capacity); B must rebuild its standby with a full copy (2).
- **Upgrade effort**: A upgrades one node at a time with no failover (4); B and C need a failover or a degraded window (3).

### Check Whether the Winner Holds When Weights Change

A **sensitivity check** asks how far a weight must move before another option ties or wins. If a small change flips the result, the decision is close: say so and collect better evidence. Change one weight at a time and keep the others fixed. For hardware cost, A scores 2 and B scores 4, so each extra point of weight x adds 2 to A and 4 to B. B ties when 380 + 2x = 330 + 4x, which gives x = 50 / 2 = 25: at a weight of 45, both totals are 430. The [trade study calculator](#run-the-trade-study-calculator) runs the same check for every criterion. B ties or wins only if availability falls from 30 to 5, operating effort rises from 25 to 75, or hardware cost rises from 20 to 45. No weight for recovery time or upgrade effort from 0 to 100 changes the winner. Every flip needs a change of 25 points or more, so the ranking is not sensitive to any single weight. That check holds the scores fixed and changes one weight at a time. It does not test uncertain scores, several weights changing together, or whether A suits the sites in operation, so record those limits with the decision.

### Record the Result as a Decision

Write an architecture decision record (ADR) with the decision, the options screened out and why, the weighted table, the sensitivity result and the reopen trigger: "Reopen if hardware cost per site becomes the main constraint, or if sites get links that make a stretched cluster safe." Keep the trade study input file next to the ADR so anyone can rerun it. [ADRs and Design Docs](/docs/adrs_design_docs/) covers the record format.

## Find Failures Early With FMEA

Failure mode and effects analysis (FMEA) asks, for each part of a design, "how can this fail, what happens then, and would anyone notice?" A postmortem explains one failure after it happened; an FMEA lists many possible failures before any of them happen. IEC 60812 is the international standard for the method.

### The Worksheet Columns

Each row is one failure mode of one item:

| Column | Meaning |
| --- | --- |
| Item | The component or step analyzed |
| Failure mode | How it fails: does not run, gives wrong output, runs too slowly |
| Effect | What users or the system experience |
| Cause | Why it would happen |
| Detection | What would tell you today: an alert, a check, a person |
| Severity (S) | How bad the effect is: 1 (none) to 10 (data loss or harm to people) |
| Occurrence (O) | How likely the cause is: 1 (almost never) to 10 (expected often) |
| Detection rating (D) | How likely the failure goes unnoticed: 1 (caught at once) to 10 (no way to notice) |
| Risk priority number (RPN) | S x O x D, from 1 to 1000 |

A high detection rating is bad, because it means nobody would notice. Write a short scale for each rating before the session, so two people rate the same failure the same way.

### A Worked FMEA for a Backup Job

The item is a nightly job that dumps a platform database, encrypts the archive and uploads it to object storage. [Backup and Recovery](/docs/backup_recovery/) covers backup design; the FMEA asks how this one job fails. The full worksheet with effects and detection is in the [deploy section](#compute-fmea-risk-priority-numbers); the ratings are:

| ID | Failure Mode | Cause | S | O | D | RPN |
| --- | --- | --- | --- | --- | --- | --- |
| F-1 | Job does not run | Schedule not restored after a host rebuild; no alert on backup age | 8 | 4 | 7 | 224 |
| F-2 | Archive empty or cut short | Staging volume full; archive never read back | 9 | 3 | 8 | 216 |
| F-5 | Backup key lost with the host | Key stored only on the backed-up host | 10 | 2 | 9 | 180 |
| F-4 | Restore slower than the recovery time objective | Archive grew; restore never timed | 7 | 4 | 6 | 168 |
| F-3 | Upload fails | Storage credentials expired (job fails loudly) | 8 | 5 | 3 | 120 |
| F-7 | Old backups pruned too early | Retention set lower than policy | 6 | 3 | 4 | 72 |
| F-8 | Dump slows the database at peak | Job runs in business hours | 4 | 6 | 3 | 72 |
| F-6 | Bucket emptied by a wrong lifecycle rule | Rule change not reviewed | 10 | 1 | 5 | 50 |

Each RPN is S x O x D. For F-1: 8 x 4 x 7 = 224. For F-6: 10 x 1 x 5 = 50.

Act on the top rows, then rate them again. An alert on the age of the newest backup lowers F-1's detection rating from 7 to 2: 8 x 4 x 2 = 64. Reading every archive back plus a weekly test restore lowers F-2's from 8 to 2: 9 x 3 x 2 = 54. A copy of the key in a separate secret store lowers F-5's occurrence from 2 to 1: 10 x 1 x 9 = 90. Each new rating is a claim, so prove it: the alert fires in a test, and the test restore has a record.

### The Limits of the Risk Priority Number

The RPN is convenient and flawed. Bowles (2003) showed that the three ratings are ranks, not measurements, so their product has no real meaning; that most numbers from 1 to 1000 cannot occur; and that very different failures share one RPN. IEC 60812:2018 added alternative RPN calculations and a criticality matrix method. The AIAG and VDA FMEA Handbook (2019), published jointly by the Automotive Industry Action Group (AIAG) and the German Association of the Automotive Industry (VDA), replaced the RPN with an **action priority** table that ranks severity first, then occurrence, then detection. The worked example shows each problem:

- Only 120 of the values from 1 to 1000 can occur as an RPN, and 24 different combinations give 72 (computed by the [FMEA script](#compute-fmea-risk-priority-numbers)).
- F-7 and F-8 both score 72, but F-7 loses backups (severity 6) and F-8 slows responses (severity 4).
- F-6 deletes every backup (severity 10) and ranks last.

Use RPN to sort the list, never to decide what to ignore. Every row with severity 9 or 10 needs an action or a written acceptance, whatever its RPN.

### FMEA and Fault Trees

FMEA works bottom up: start with a part and ask what its failure causes. A **fault tree** works top down: start with one bad outcome, such as "backups unrecoverable," and ask which combinations of failures produce it. Use FMEA during design to find failure modes nobody listed, and a fault tree for one outcome you must prevent. [Incidents and Postmortems](/docs/incidents_postmortems/#draw-a-fault-tree-to-test-what-had-to-be-true) shows how to draw one.

## Verify and Validate the System

Verification and validation are the right side of the V. They ask different questions, and a system can pass one and fail the other.

### Verification: Did You Build It Right

**Verification** proves the system meets each stated requirement. The NASA and Department of Defense handbooks name four methods:

| Method | Purpose and Scope | Platform Example |
| --- | --- | --- |
| Test | Run the system under set conditions and measure the result | A test stops a node and checks that writes continue (REQ-002) |
| Analysis | Prove it by calculation, model or simulation | Disk sizing for 7 days of messages (REQ-006); see [Capacity Math](/docs/capacity_math/) |
| Inspection | Examine the product, its code or its documents | A reviewer confirms the runbook has the node replacement procedure (REQ-007) |
| Demonstration | Operate the system and show it works, with less measurement than a test | An operator replaces a node from the runbook while the team times it (REQ-008) |

Choose the method when you write the requirement. Prefer test, because a test runs again on every change. Use analysis when a test is too expensive or risky, inspection for what only a person can judge, and demonstration for procedures people perform.

### Validation: Did You Build the Right Thing

**Validation** proves the system meets the stakeholders' needs in the real setting. It goes back to the needs at the top left of the V, not to the requirements. A platform can pass every requirement and fail validation: every test passes, but site teams cannot find the logs they need, because no requirement said who reads logs. Validate with real users doing real tasks, such as a site team running its workload for a week, or an operator who did not build the system recovering it from the runbook alone.

### Let Pipelines Carry Verification

Map each requirement verified by test to an automated test that runs in CI on every change. Verification then runs all the time instead of once before release, and a change that breaks a requirement fails its pull request. [Testing](/docs/testing/) covers the tests, [the Golden Path to Production](/docs/golden_path/) the pipeline stages that run them, and [Executable Standards](/docs/executable_standards/) how to make the gate required.

### Use an Acceptance Table as the Verification Baseline

For a platform deployed in several places, keep a fixed **acceptance table**: numbered checks that every environment must pass, each traced to a requirement. A new site, a rebuilt site and an alternative deployment of the same platform all pass the same rows. When an environment cannot meet a row (a one-node lab cannot pass the three-node availability row), do not edit the row. Record the difference in a **deviations file** with the row ID, the reason, who approved it and when it expires.

## Control Configuration With Baselines

Configuration management records which requirements, which design and which exact versions are approved, and how they change. A **baseline** is one approved snapshot. It differs from a control baseline in [Compliance](/docs/compliance/#controls-baselines-and-inheritance), which is a standard set of security controls.

### Functional, Allocated and Product Baselines

| Baseline | What It Holds | Set At (Defense Practice) | Platform Equivalent |
| --- | --- | --- | --- |
| Functional | System requirements and how each is verified | System functional review | `requirements.csv` and the acceptance table at a Git tag |
| Allocated | Requirements and interfaces assigned to each component | Preliminary design review | ADRs, ICDs and component requirements at a tag |
| Product | The built system, down to exact versions | Initial at critical design review | A signed release: image digests, chart versions, lock files and an SBOM (software bill of materials) |

NASA adds an as-deployed baseline, what is actually running. On a platform, that is the GitOps repository (the Git repository a controller applies to the running system) and its drift detection.

### Implement Baselines With Git Tags, Signed Releases and Pinned Versions

A **signed Git tag** marks an approved version of the requirements, ICDs and decision records ([Git](/docs/git/#tag-releases) shows how). A **signed release** with images pinned by digest (the content hash of one exact image) is the product baseline; [Cosign](/docs/cosign/) signs and verifies images. A **reproducible build**, where the same source always produces the same output, lets anyone confirm the release matches its source. Pinned versions in lock files, Helm values and GitOps manifests keep the running system equal to the approved one.

### Prove an Alternative Deployment Conforms by Pinning

When a second team deploys the same platform another way (other hardware, another installer, a disconnected copy), it pins the reference system's exact image digests, taken at a recorded commit, in a lock file. A CI job compares that file with the reference and fails on any difference, so the copy cannot drift unnoticed. The copy then passes the same acceptance table, with its differences in its deviations file.

### Change Control Without Bureaucracy

Change control means every change to a baseline is proposed, reviewed, approved and recorded. Large programs use a change control board. A pull request with required reviewers does the same job: the description is the proposal, code owners for requirements, ICDs and lock files do the review ([Executable Standards](/docs/executable_standards/#protect-the-rules-with-codeowners) shows how), the merge is the approval, and the Git history and the next signed tag are the record. Hold meetings only for changes that cross team boundaries.

## Run Design Reviews

A design review is a scheduled check, by people outside the design team, that the design meets the requirements before work moves on. A mismatch found in a review costs far less than one found in integration.

### The Classic Review Gates

The US Department of Defense Systems Engineering Guidebook calls these reviews event-driven: each happens when its entry criteria are met, not on a calendar date.

| Review | Question It Answers | Output |
| --- | --- | --- |
| System requirements review (SRR) | Do the developers understand the requirements and are they ready to start the design? | Agreed requirements; the functional baseline follows at the system functional review |
| Preliminary design review (PDR) | Is the architecture complete, are the trade studies sound, and are risks known and planned for? | The allocated baseline |
| Critical design review (CDR) | Is the detailed design complete and ready to build? | The initial product baseline |
| Test readiness review (TRR) | Are the test article, facility, people and procedures ready for formal testing? | Approval to run the verification tests |

### Entry and Exit Criteria

**Entry criteria** say what must exist before a review starts; without them, reviewers read the design for the first time in the meeting. **Exit criteria** say what must be true to pass; without them, the meeting ends with opinions and no decision.

| Review | Entry Criteria | Exit Criteria |
| --- | --- | --- |
| Requirements | Each requirement has an ID, "shall", a pass or fail criterion (with a number and unit when quantitative) and a method; the traceability check passes | No open "cannot test" items; stakeholders agree their needs are covered |
| Design | ADRs for key decisions, ICDs for cross-team interfaces, FMEA for stateful parts, risk register | Every requirement assigned to a component; top risks have owners |
| Test readiness | Acceptance table final; test environment matches the product baseline | Approval to start, with known deviations listed |

### A One-Hour Design Review

Most platform work needs one review before building anything that crosses team boundaries, adds state, or is expensive to reverse:

1. **Two working days before**: the author shares a short design doc with the requirements, interfaces, any trade study, and FMEA rows for stateful parts.
2. **Minutes 0 to 5**: the author states the problem and the decision asked for.
3. **Minutes 5 to 40**: reviewers work through the checklist and raise issues.
4. **Minutes 40 to 55**: sort each issue: fix before build, fix during build, or accepted risk.
5. **Minutes 55 to 60**: approve, approve with conditions, or review again. Name an owner for each condition.

The checklist: Does each requirement in scope have a verification method? Is every cross-team interface written down, versioned and owned? What happens when each dependency is slow or down? Where is the state, and has a restore been tested? How is it upgraded and rolled back? What does the operator see when it fails?

### Invite Reviewers Who Try to Break the Design

Agreement alone does not show how hard a review looked. Give one or two reviewers the explicit job of breaking the design: one looks for failures (this node, link or certificate is gone; now what?), another for security and operations problems. Record each issue and what changed in the design because of it, or why the team decided no change was needed. That record shows what the review covered and tells the next engineer why the design looks the way it does. [PR Review](/docs/pr_review/) applies the same habit to code.

## Track Risks in a Short Register

A **risk** is something that has not happened yet and would hurt the project or the system if it did. FMEA covers how the system fails; a risk register also covers schedule, staffing, suppliers and dependencies. Write each risk as "if this happens, then this results," rate likelihood (L) and impact (I) from 1 to 5, and multiply.

| ID | Risk | L | I | Score | Mitigation | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| R-2 | If only one engineer knows the upgrade procedure, upgrades stop when that person is away | 4 | 4 | 16 | Pair on two upgrades; the second engineer runs the third | Platform lead |
| R-4 | If the hub link is slower than planned, the backlog does not drain within 2 hours (REQ-004) | 3 | 5 | 15 | Measure the link; test the drain at the measured rate | Network owner |
| R-1 | If hardware for the third site arrives late, its acceptance slips | 3 | 4 | 12 | Accept on lab hardware with a recorded deviation | Project lead |
| R-3 | If the store's project ends support for the pinned release, security fixes stop | 2 | 3 | 6 | Track support dates; plan the upgrade a quarter ahead | Store owner |

Scores are L x I: 4 x 4 = 16, 3 x 5 = 15, 3 x 4 = 12, 2 x 3 = 6. Keep ten risks or fewer, review them every planning cycle, and close the ones that no longer apply. A register that only grows is not in use.

## Practice Value Versus Overuse Risk

Every practice here costs time. Use this table to decide what to adopt, and to notice when a practice has turned into documents nobody uses.

| Practice | Earns Its Cost When | Warning Sign of Overuse |
| --- | --- | --- |
| Testable requirements | Several teams or a customer must agree on "done" | Hundreds of rows for a small service; rows nobody will test |
| Traceability | Requirements change, or an assessor asks for evidence | A matrix kept by hand and updated only before audits |
| Interface control documents | An interface crosses a team or organization boundary | An ICD for a function call inside one team's code |
| Trade studies | The decision is expensive to reverse | A weighted table for a library you can swap next week |
| FMEA | A stateful or critical component, before it is built | A 200-row worksheet nobody reads after the session |
| Baselines and change control | Many sites must run the same approved system | Approval meetings for changes a pull request covers |
| Formal design reviews | Contract milestones or large shared designs | Reviews of every small change, or reviews held on a date when nothing is ready |
| Risk register | Schedule, staffing or suppliers can stop delivery | Fifty risks with no owners and no changes |

### Tailor It for a Small Team

A team of three to eight people keeps most of the value with a few files and habits: one requirements file for quality attributes and cross-team functions, checked in CI; an ICD only for interfaces other teams depend on, plus the who-dials-whom table; a trade study and ADR only for decisions that are expensive to reverse; a one-hour FMEA for each new stateful component; signed tags and pinned versions as baselines, with pull requests as change control; a one-hour design review before cross-team work; and a risk register of ten rows or fewer.

## Deploy the Systems Engineering Kit in a Repository

Systems engineering is a practice, not software, so Helm, Kubernetes manifests and Docker Compose do not apply. What you deploy is a set of files and three scripts in the repository where the platform code lives, so a change to a requirement is reviewed like a change to code. You need Git and Python 3; the scripts use only the standard library.

### Lay Out the Files

| Path | Job |
| --- | --- |
| `systems/requirements.csv` | Requirements with need, method and evidence: the functional baseline |
| `systems/test_inventory.txt` | The tests that exist, collected from the test runner |
| `systems/trade_site_store.json` | Criteria, weights and scores for one trade study |
| `systems/fmea_backup.csv` | The FMEA worksheet for the backup job |
| `scripts/check_trace.py` | Structural traceability check: fails on missing fields, vague wording or missing evidence |
| `scripts/trade_study.py` | Weighted totals and the sensitivity check |
| `scripts/fmea.py` | Sorted RPNs with high-severity rows flagged |

Create the directories from the repository root:

```console
$ mkdir -p systems scripts
```

### Write the Requirements File

Each row is one requirement. `method` holds one of the four verification methods. `evidence` holds full pytest node IDs for the test method, or a repository-relative document path for the other three; separate several entries with semicolons, and quote a field that contains a comma. A node ID without a `[parameter]` suffix covers every parametrized case of that test. Save this as `systems/requirements.csv`:

```text
id,need,text,method,evidence
REQ-001,NEED-1,The site store shall deliver messages between clients at the same site while the link to the hub is down.,test,tests/test_partition.py::test_local_delivery_during_partition
REQ-002,NEED-1,The site store shall accept writes with any one of its three nodes stopped.,test,tests/test_availability.py::test_writes_with_one_node_down
REQ-003,NEED-1,The site store shall deliver 95 percent of messages to a site client within 500 ms at 2000 messages per second.,test,tests/test_performance.py::test_delivery_latency_p95
REQ-004,NEED-1,The site store shall forward all messages queued during a link outage of up to 24 hours within 2 hours after the link returns.,test,tests/test_partition.py::test_backlog_drain_after_outage
REQ-005,NEED-3,The site cluster shall refuse to start a container image that has no valid signature from the release key.,test,tests/test_admission.py::test_unsigned_image_rejected
REQ-006,NEED-2,The site store disks shall hold 7 days of messages at the planned peak write rate with 25 percent of capacity free.,analysis,docs/analysis/disk_sizing.md
REQ-007,NEED-2,The operations runbook shall contain a procedure to replace a failed store node.,inspection,docs/reviews/runbook_inspection.md
REQ-008,NEED-2,The node replacement procedure shall restore a three-node site store to full redundancy within 60 minutes.,demonstration,docs/evidence/node_replacement_demo.md
```

The check requires the three evidence documents the non-test rows name. Create them with real content; for the example, create the directories:

```console
$ mkdir -p docs/analysis docs/reviews docs/evidence
```

Then create empty placeholder files so the example runs:

```console
$ touch docs/analysis/disk_sizing.md docs/reviews/runbook_inspection.md docs/evidence/node_replacement_demo.md
```

The test inventory lists the tests that exist, as full node IDs; with pytest, `pytest --collect-only -q` prints one node ID per line. [Run the Checks in CI](#run-the-checks-in-ci) generates it in the pipeline. Save this example as `systems/test_inventory.txt`:

```text
tests/test_partition.py::test_local_delivery_during_partition
tests/test_partition.py::test_backlog_drain_after_outage
tests/test_availability.py::test_writes_with_one_node_down
tests/test_performance.py::test_delivery_latency_p95
tests/test_admission.py::test_unsigned_image_rejected
```

### Write the Traceability Check

The check is structural. It fails on wrong columns, an empty file, an empty or duplicate ID, a need that is not a need ID, a missing "shall", a vague word, an unknown method, a test node ID that is not in the inventory, and an evidence file that does not exist. It warns about tests that trace to no requirement. It compares full node IDs, so two tests with the same name in different files or classes stay separate. Passing proves only that the structure is complete. It does not prove that a requirement is testable in practice, that the evidence shows it is met, or that any test passed: a person reviews the acceptance criteria and the evidence content, and the verification results come from the test runs themselves. Run it from the repository root. Save this as `scripts/check_trace.py`:

```python
#!/usr/bin/env python3
"""Check the structure of requirement traceability.

Usage: check_trace.py REQUIREMENTS_CSV TEST_INVENTORY

Run it from the repository root. REQUIREMENTS_CSV columns: id, need,
text, method, evidence. TEST_INVENTORY holds one collected pytest node ID
per line, for example the output of `pytest --collect-only -q`.
A test evidence entry is a full node ID; an entry without a [parameter]
suffix covers every parametrized case of that test. Evidence for the
other methods is a repository-relative file path that must exist.
Passing proves structure only, not that any requirement is met.
Exit status 1 means errors.
"""
import csv
import os
import re
import sys

COLUMNS = ["id", "need", "text", "method", "evidence"]
METHODS = {"test", "analysis", "inspection", "demonstration"}
NEED_ID = re.compile(r"^NEED-\d+$")
VAGUE = re.compile(
    r"\b(fast|quick|quickly|easy|user-friendly|adequate|appropriate"
    r"|as needed|flexible|etc|and/or)\b",
    re.IGNORECASE,
)


def load_inventory(path):
    """Return the full node IDs, such as 'tests/x.py::TestY::test_a[1]'."""
    with open(path, encoding="utf-8") as handle:
        lines = [line.strip() for line in handle]
    return {line for line in lines
            if line and not line.startswith("#") and "::" in line}


def matching_tests(entry, tests):
    """Return the node IDs an evidence entry covers."""
    return {t for t in tests if t == entry or t.split("[")[0] == entry}


def check_rows(rows, tests):
    errors, traced, seen = [], set(), set()
    if not rows:
        errors.append("the requirements file has no rows")
    for number, raw in enumerate(rows, start=2):
        row = {c: (raw.get(c) or "") for c in COLUMNS}
        rid = row["id"].strip()
        if not rid:
            errors.append(f"line {number}: empty requirement ID")
            rid = f"line {number}"
        text = row["text"].strip()
        method = row["method"].strip().lower()
        evidence = [e.strip() for e in row["evidence"].split(";")
                    if e.strip()]
        if rid in seen:
            errors.append(f"{rid}: duplicate requirement ID")
        seen.add(rid)
        if not NEED_ID.match(row["need"].strip()):
            errors.append(f"{rid}: need '{row['need'].strip()}' is not a "
                          "need ID such as NEED-1")
        if " shall " not in f" {text} ":
            errors.append(f"{rid}: no 'shall' in the requirement text")
        for word in sorted({m.lower() for m in VAGUE.findall(text)}):
            errors.append(f"{rid}: vague word '{word}' cannot be tested")
        if method not in METHODS:
            errors.append(f"{rid}: method '{method}' is not one of "
                          + ", ".join(sorted(METHODS)))
        if not evidence:
            errors.append(f"{rid}: no verification evidence")
        for entry in evidence:
            if method == "test":
                found = matching_tests(entry, tests)
                if found:
                    traced |= found
                else:
                    errors.append(f"{rid}: test '{entry}' is not in "
                                  "the test inventory")
            elif method in METHODS and not os.path.isfile(entry):
                errors.append(f"{rid}: evidence file '{entry}' does "
                              "not exist")
    return errors, traced


def main(req_path, inv_path):
    tests = load_inventory(inv_path)
    with open(req_path, newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != COLUMNS:
            print(f"ERROR   columns are {reader.fieldnames}, "
                  f"expected {COLUMNS}")
            return 1
        rows = list(reader)
    errors, traced = check_rows(rows, tests)
    orphans = sorted(tests - traced)
    for err in errors:
        print(f"ERROR   {err}")
    for name in orphans:
        print(f"WARNING test '{name}' traces to no requirement")
    print(f"{len(rows)} requirements, {len(tests)} tests, "
          f"{len(errors)} errors, {len(orphans)} warnings")
    return 1 if errors else 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1], sys.argv[2]))
```

### Run the Traceability Check

Run the check against the good example from the repository root. It exits 0:

```console
$ python3 scripts/check_trace.py systems/requirements.csv systems/test_inventory.txt
8 requirements, 5 tests, 0 errors, 0 warnings
```

To see what it catches, copy both files to a `bad/` directory and make five common mistakes: rewrite REQ-003 as "The site store shall be fast under load.", point REQ-005 at a renamed test, `tests/test_admission.py::test_unsigned_image_blocked`, point REQ-006 at a misspelled path, `docs/analysis/disk_size.md`, set REQ-007's method to `review`, and empty REQ-008's evidence. Add two untraced tests to the inventory: `tests/test_metrics.py::test_dashboard_loads`, and `tests/test_legacy.py::test_local_delivery_during_partition`, which has the same name as a traced test in another file. Run the check on the copy:

```console
$ python3 scripts/check_trace.py bad/requirements.csv bad/test_inventory.txt
ERROR   REQ-003: vague word 'fast' cannot be tested
ERROR   REQ-005: test 'tests/test_admission.py::test_unsigned_image_blocked' is not in the test inventory
ERROR   REQ-006: evidence file 'docs/analysis/disk_size.md' does not exist
ERROR   REQ-007: method 'review' is not one of analysis, demonstration, inspection, test
ERROR   REQ-008: no verification evidence
WARNING test 'tests/test_admission.py::test_unsigned_image_rejected' traces to no requirement
WARNING test 'tests/test_legacy.py::test_local_delivery_during_partition' traces to no requirement
WARNING test 'tests/test_metrics.py::test_dashboard_loads' traces to no requirement
8 requirements, 7 tests, 5 errors, 3 warnings
```

It exits 1, so a CI job that runs it fails. The first warning shows a common pattern: when a requirement points to a renamed test, the real test also shows up as untraced. The second shows why the check keeps full node IDs: compared by name alone, the legacy test would collapse into the traced one and hide.

### Run the Trade Study Calculator

The calculator prints weighted and normalized totals, then moves one weight at a time from 0 to 100 to find where another option ties or wins. Save this as `scripts/trade_study.py`:

```python
#!/usr/bin/env python3
"""Score a trade study and check how sensitive the winner is to weights.

Usage: trade_study.py TRADE_JSON

TRADE_JSON holds "criteria" (name: weight in points) and "options"
(name: {criterion: score from 1 to 5}). The weighted total of an option
is the sum of weight x score. The normalized score divides that total
by the sum of the weights, so it stays on the 1 to 5 scale.
"""
import json
import sys


def label(name):
    """Return the short label before the colon, such as 'A'."""
    return name.split(":")[0]


def totals(weights, options):
    return {name: sum(weights[c] * s[c] for c in weights)
            for name, s in options.items()}


def winner(weights, options):
    scores = totals(weights, options)
    return max(scores, key=scores.get)


def challenger(weights, options, best):
    """Return an option that ties or beats best, or None."""
    scores = totals(weights, options)
    rivals = [n for n in scores if n != best and scores[n] >= scores[best]]
    return max(rivals, key=scores.get) if rivals else None


def main(path):
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    weights, options = data["criteria"], data["options"]
    for name, scores in options.items():
        if set(scores) != set(weights):
            sys.exit(f"{name}: scores do not match the criteria")
        if any(not 1 <= s <= 5 for s in scores.values()):
            sys.exit(f"{name}: every score must be from 1 to 5")
    weight_sum = sum(weights.values())
    scores = totals(weights, options)
    best = winner(weights, options)
    print(f"Weights sum to {weight_sum} points.")
    for name in sorted(scores, key=scores.get, reverse=True):
        print(f"{scores[name]:5d}  {scores[name] / weight_sum:.2f}  {name}")
    print(f"Winner: {best}")
    print("Sensitivity: one weight changes, the others stay fixed.")
    for crit in weights:
        flips = {}
        for new in range(0, 101):
            trial = dict(weights, **{crit: new})
            rival = challenger(trial, options, best)
            if rival:
                flips[new] = rival
        now = weights[crit]
        if not flips:
            print(f"  {crit} (now {now}): {label(best)} stays ahead from 0 to 100")
            continue
        lower = [w for w in flips if w < now]
        upper = [w for w in flips if w > now]
        if lower:
            w = max(lower)
            print(f"  {crit} (now {now}): {label(flips[w])} ties or wins at {w} or below")
        if upper:
            w = min(upper)
            print(f"  {crit} (now {now}): {label(flips[w])} ties or wins at {w} or above")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
```

Save the worked example as `systems/trade_site_store.json`:

```json
{
  "decision": "How to run the message store at each site",
  "criteria": {
    "availability": 30,
    "operating_effort": 25,
    "hardware_cost": 20,
    "recovery_time": 15,
    "upgrade_effort": 10
  },
  "options": {
    "A: three-node cluster per site": {
      "availability": 5, "operating_effort": 3, "hardware_cost": 2,
      "recovery_time": 5, "upgrade_effort": 4
    },
    "B: one node and a warm standby per site": {
      "availability": 3, "operating_effort": 4, "hardware_cost": 4,
      "recovery_time": 2, "upgrade_effort": 3
    },
    "C: two nodes and a witness per site": {
      "availability": 4, "operating_effort": 3, "hardware_cost": 3,
      "recovery_time": 4, "upgrade_effort": 3
    }
  }
}
```

Run the calculator:

```console
$ python3 scripts/trade_study.py systems/trade_site_store.json
Weights sum to 100 points.
  380  3.80  A: three-node cluster per site
  345  3.45  C: two nodes and a witness per site
  330  3.30  B: one node and a warm standby per site
Winner: A: three-node cluster per site
Sensitivity: one weight changes, the others stay fixed.
  availability (now 30): B ties or wins at 5 or below
  operating_effort (now 25): B ties or wins at 75 or above
  hardware_cost (now 20): B ties or wins at 45 or above
  recovery_time (now 15): A stays ahead from 0 to 100
  upgrade_effort (now 10): A stays ahead from 0 to 100
```

The columns are the weighted total, the normalized score and the option. The sensitivity lines match the results in [Check Whether the Winner Holds When Weights Change](#check-whether-the-winner-holds-when-weights-change).

### Compute FMEA Risk Priority Numbers

The script computes S x O x D for each row, sorts by RPN, flags severity 9 or 10, reports rows that share an RPN with different severities, and counts the RPN values that can occur. Save this as `scripts/fmea.py`:

```python
#!/usr/bin/env python3
"""Compute risk priority numbers for an FMEA worksheet.

Usage: fmea.py FMEA_CSV

FMEA_CSV columns: id, item, failure_mode, effect, cause, detection,
severity, occurrence, detection_rating. Ratings run from 1 to 10.
RPN = severity x occurrence x detection_rating. Rows are listed by RPN,
and every row with severity 9 or 10 is flagged whatever its RPN.
"""
import csv
import sys
from collections import defaultdict

HIGH_SEVERITY = 9


def main(path):
    with open(path, newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    for row in rows:
        for key in ("severity", "occurrence", "detection_rating"):
            value = int(row[key])
            if not 1 <= value <= 10:
                sys.exit(f"{row['id']}: {key} must be from 1 to 10")
            row[key] = value
        row["rpn"] = row["severity"] * row["occurrence"] * row["detection_rating"]
    rows.sort(key=lambda r: r["rpn"], reverse=True)
    print(" ID     S  O  D  RPN  FAILURE MODE")
    for row in rows:
        flag = "  <- severity" if row["severity"] >= HIGH_SEVERITY else ""
        print(f" {row['id']:<5} {row['severity']:2d} {row['occurrence']:2d}"
              f" {row['detection_rating']:2d} {row['rpn']:4d}  "
              f"{row['failure_mode']}{flag}")
    by_rpn = defaultdict(list)
    for row in rows:
        by_rpn[row["rpn"]].append(row)
    for rpn, same in sorted(by_rpn.items(), reverse=True):
        if len({r["severity"] for r in same}) > 1:
            ids = ", ".join(f"{r['id']} (S={r['severity']})" for r in same)
            print(f"Same RPN {rpn}, different severity: {ids}")
    possible = {s * o * d for s in range(1, 11) for o in range(1, 11)
                for d in range(1, 11)}
    print(f"Distinct RPN values possible on 1 to 10 scales: {len(possible)} of 1000")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
```

Save the full worksheet as `systems/fmea_backup.csv`:

```text
id,item,failure_mode,effect,cause,detection,severity,occurrence,detection_rating
F-1,backup job,Job does not run,No new backup; data loss window grows,Schedule not restored after a host rebuild,None; no alert on backup age,8,4,7
F-2,backup job,Archive written but empty or cut short,Restore fails when needed,Staging volume full during the dump,Exit code only; archive not read back,9,3,8
F-3,upload,Upload to object storage fails,No off-host copy,Storage credentials expired,Job fails and alert fires,8,5,3
F-4,restore,Restore takes longer than the recovery time objective,Outage lasts longer than agreed,Archive grew; restore never timed,Annual restore exercise,7,4,6
F-5,encryption,Backup key lost with the host,Every backup unreadable,Key stored only on the backed-up host,None,10,2,9
F-6,object storage,Bucket emptied by a wrong lifecycle rule,All backups deleted,Rule change not reviewed,Daily object count check,10,1,5
F-7,retention,Old backups pruned too early,Cannot restore to an older point,Retention count set lower than policy,Monthly retention audit,6,3,4
F-8,backup job,Dump slows the database at peak,Slow responses for users,Job scheduled in business hours,Latency alert,4,6,3
```

Run the script:

```console
$ python3 scripts/fmea.py systems/fmea_backup.csv
 ID     S  O  D  RPN  FAILURE MODE
 F-1    8  4  7  224  Job does not run
 F-2    9  3  8  216  Archive written but empty or cut short  <- severity
 F-5   10  2  9  180  Backup key lost with the host  <- severity
 F-4    7  4  6  168  Restore takes longer than the recovery time objective
 F-3    8  5  3  120  Upload to object storage fails
 F-7    6  3  4   72  Old backups pruned too early
 F-8    4  6  3   72  Dump slows the database at peak
 F-6   10  1  5   50  Bucket emptied by a wrong lifecycle rule  <- severity
Same RPN 72, different severity: F-7 (S=6), F-8 (S=4)
Distinct RPN values possible on 1 to 10 scales: 120 of 1000
```

F-6 ranks last by RPN and is flagged by severity, which is why the flag exists.

### Run the Checks in CI

Run the traceability check in the pipeline that runs your tests. First write the inventory in the job. Let the job stop if this command fails: pytest exits non-zero on a collection error, and a test that fails to collect is missing from the inventory:

```console
$ pytest --collect-only -q > systems/test_inventory.txt
```

Then run the check, which exits 1 on any error:

```console
$ python3 scripts/check_trace.py systems/requirements.csv systems/test_inventory.txt
```

pytest ends the inventory with a summary line; the check ignores every line without `::`. [Executable Standards](/docs/executable_standards/#run-the-same-checks-as-a-required-ci-gate) shows how to make the check a required gate. Rerun the trade study and FMEA scripts when their inputs change, and commit the output with the ADR or design doc that uses it. As the platform grows, add a column for the component each requirement is assigned to.

## Failure Modes and Fixes

Each entry names the symptom, the likely causes, how to tell them apart, and the fix.

### Nobody Can Say How to Test a Requirement

**Cause**: the requirement has no pass or fail criterion (or no number for a quantitative property), holds two ideas, or describes an activity or a solution. Less often, only analysis or demonstration can verify it and nobody chose a method.

**Tell them apart**: run the traceability check. A vague word or a missing "shall" points to the wording; a missing or unknown method points to the method.

```console
$ python3 scripts/check_trace.py systems/requirements.csv systems/test_inventory.txt
```

**Fix**: rewrite it with a pass or fail criterion and a condition, one idea per row, adding a number and unit when the property is quantitative ([Write a Testable Requirement](#write-a-testable-requirement)). If no test is practical, choose analysis, inspection or demonstration and name the evidence. If nobody can say what counts as passing, take it back to the stakeholder as a need.

### Integration Fails at the End Because Interfaces Were Never Written Down

**Cause**: each team built its side of an interface on its own assumptions: a connection in the wrong direction, a field with a different meaning, different retry behavior. Each side's tests pass because each tests only its half.

**Tell them apart**: write every connection as who dials whom and compare it with the firewall rules and both sides' configuration. A mismatch in direction or port is a network problem. If the connection works but the data is wrong, compare the schema each side uses.

**Fix**: write the who-dials-whom table and an ICD for each cross-team interface, with a version and contract tests in both teams' pipelines. Start this with the next piece of work, not only for the broken interface.

### The Trade Study Confirmed a Choice Made Before It Started

**Cause**: weights were set or changed after someone saw the scores, criteria were written to describe one option, or strong options were never included.

**Tell them apart**: read the history of the input file. Weights that changed after the scores were added need an explanation: new evidence can justify a change, and an unexplained change is a sign the result was tuned.

```console
$ git log --follow -p -- systems/trade_site_store.json
```

**Fix**: commit criteria and weights in a reviewed change before scoring, derive each criterion from a named requirement, include at least one option the team does not prefer, and run the sensitivity check. If a few points flip the result, say the decision is close and what evidence would settle it.

### The FMEA Was Done Once and Filed Away

**Cause**: the FMEA was produced for a review instead of used as a list of actions, and the design changed after the session.

**Tell them apart**: compare the last change to the worksheet with the last change to the component it covers.

```console
$ git log -1 --format='%cs %s' -- systems/fmea_backup.csv
```

**Fix**: give every top row an action and an owner, rerate a row when its action is done and proven, and update the worksheet in the same pull request as any design change to that component. After each incident, check whether the failure was a row; if not, add it, and if so, ask why the rating was wrong.

### Design Reviews Approve Everything or Block Everything

**Cause**: with no entry criteria, reviewers meet the design in the meeting and either approve to save time or block because they cannot judge it. With no exit criteria, every opinion becomes a condition.

**Tell them apart**: read the last few review records and check what each covered. Records that list no issues, no rationale and no design change are a prompt to look at review coverage; a sound design can pass, so look for the recorded reasoning rather than for changes. If most ended with "review again" and no conditions, they block without deciding.

**Fix**: send the design two working days ahead, use the checklist in [A One-Hour Design Review](#a-one-hour-design-review), sort issues into fix before build, fix during build or accepted risk, assign reviewers whose job is to break the design, and record what changed or why nothing needed to.

### The Documents No Longer Match the System

**Cause**: requirements, ICDs and design documents live in a wiki or shared drive, so code changes never touch them.

**Tell them apart**: compare recent changes to the code with recent changes to the documents that describe it. Many commits under `src/` and none under `docs/icd/` are a prompt to check, not proof of drift, because implementation-only changes can leave an interface as it was. Compare the interface's actual behavior with what the document says.

```console
$ git log --since="90 days ago" --oneline -- src/ docs/icd/
```

**Fix**: move the documents into the repository next to the code, in plain text, add them to the code owners file, and require a document change in the same pull request as any change to an interface or requirement. Make the traceability check a required CI gate so at least the requirements cannot drift from the tests.

## Quick Reference

| Quantity | Formula | Example From This Manual |
| --- | --- | --- |
| Weighted total | sum(weight x score) | Option A: 380 |
| Normalized score | total / sum(weights) | 380 / 100 = 3.80 |
| Flip point for one weight | Solve total_A + a x d = total_B + b x d for the weight change d, where a and b are the two options' scores on that criterion | Hardware cost: 380 + 2d = 330 + 4d, d = 25, so B ties at 45 |
| Risk priority number | S x O x D, each rated 1 to 10 | F-1: 8 x 4 x 7 = 224 |
| Risk score | likelihood x impact, each rated 1 to 5 | R-2: 4 x 4 = 16 |

| Item | Remember |
| --- | --- |
| Requirement wording | "shall" = requirement, "will" = fact, "should" = goal; one idea, a pass or fail criterion (a number and unit when quantitative), a condition |
| Verification methods | Test, analysis, inspection, demonstration |
| Baselines | Functional (requirements), allocated (per component), product (exact built versions) |
| Review gates | SRR, PDR, CDR, TRR, each with entry and exit criteria |
| RPN rule | Sort by RPN; act on every severity 9 or 10 whatever its RPN |

Check the structure of requirement traceability:

```console
$ python3 scripts/check_trace.py systems/requirements.csv systems/test_inventory.txt
```

Write the test inventory from pytest:

```console
$ pytest --collect-only -q > systems/test_inventory.txt
```

Score a trade study and check its sensitivity:

```console
$ python3 scripts/trade_study.py systems/trade_site_store.json
```

Compute and sort FMEA risk priority numbers:

```console
$ python3 scripts/fmea.py systems/fmea_backup.csv
```

## Sources

- [INCOSE Systems Engineering Handbook, 5th edition (Wiley)](https://www.wiley.com/en-us/INCOSE+Systems+Engineering+Handbook%2C+5th+Edition-p-9781119814290): published July 2023, aligned with ISO/IEC/IEEE 15288:2023; life cycle processes and practices.
- [NASA Systems Engineering Handbook, NASA/SP-2016-6105 Rev2 (PDF)](https://www.nasa.gov/wp-content/uploads/2018/09/nasa_systems_engineering_handbook_0.pdf): verification versus validation, the four verification methods, the functional, allocated, product and as-deployed baselines, the test readiness review, and Appendix C on writing a good requirement ("shall", "will", "should", TBR).
- [Guide to the Systems Engineering Body of Knowledge (SEBoK)](https://sebokwiki.org/): version 2.15 of 30 November 2026, stewarded by INCOSE, the IEEE Systems Council and Stevens Institute of Technology; life cycle models including the V-model.
- [US Department of Defense Systems Engineering Guidebook (PDF)](https://www.cto.mil/wp-content/uploads/2023/06/SE-Guidebook-2022.pdf): event-driven technical reviews, the purpose of the SRR, PDR and CDR, and where each baseline is set.
- [Defense Acquisition University: Adaptive Acquisition Framework technical reviews](https://aaf.dau.edu/aaf/mca/tech-reviews/): the DAU summary of system-level technical reviews; the address now redirects to waru.edu, the site of the Warfighting Acquisition University, the university's new name.
- [ISO/IEC/IEEE 15288:2023, System life cycle processes](https://www.iso.org/standard/81702.html): life cycle stages and processes; the standard prescribes no life cycle model or method.
- [ISO/IEC/IEEE 29148:2018, Requirements engineering (IEC webstore)](https://webstore.iec.ch/en/publication/64315): requirements engineering and the characteristics of individual requirements.
- [IEC 60812:2018, Failure modes and effects analysis (FMEA and FMECA)](https://webstore.iec.ch/en/publication/26359): edition 3.0 of the FMEA standard, which added alternative RPN calculations and a criticality matrix method.
- [Bowles, An Assessment of RPN Prioritization in a Failure Modes Effects and Criticality Analysis (RAMS 2003)](https://doi.org/10.1109/RAMS.2003.1182019): ordinal ratings, values that cannot occur, and duplicate RPNs for different failures.
- [VDA QMC white paper on the AIAG and VDA FMEA Handbook (PDF)](https://vda-qmc.de/wp-content/uploads/2023/06/VDA-QMC-White-Paper-FMEA-Englisch.pdf): the joint automotive FMEA handbook, in which action priority replaces the RPN.
