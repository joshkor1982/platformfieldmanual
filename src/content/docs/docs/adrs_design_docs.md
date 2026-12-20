---
title: "Architecture Decisions: ADRs and Design Docs Field Manual"
description: "Record a technical decision so the next engineer knows what was decided, why, and when to decide again: write ADRs and design docs, compare options in a weighted table, supersede old decisions, and check the ADR folder in CI."
sidebar:
  label: "ADRs and Design Docs"
  order: 5
---

Download the [ADRs and Design Docs PDF](/field-manuals/adrs_design_docs.pdf) for offline use, the [EPUB](/field-manuals/epub/adrs_design_docs.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#architecture-decisions-adrs-and-design-docs-field-manual).

:::tip
**Write an ADR when** a decision is significant, hard to reverse, affects more than one team, or is likely to be questioned later. Skip it for routine choices that an accepted ADR or a coding standard already governs.

**The five-line minimum.** A title, a status, the context, the decision and its consequences:

```markdown
# 0004. Store every timestamp in UTC
Status: Accepted (2026-12-13)
Context: Services in three time zones write local times, and reports disagree.
Decision: Every service stores and sends timestamps in UTC, in RFC 3339 form.
Consequences: Reports agree. User interfaces convert to local time for display.
```

**Where it lives.** In the same repository as the code, one file per decision, at `docs/adr/NNNN-title-with-dashes.md`, reviewed in a pull request and listed in a generated `docs/adr/README.md`.
:::

## About This Manual

This manual shows you how to record technical decisions in architecture decision records (ADRs) and design docs, compare options, reach a decision as a team, and keep the records true. It ends with a template, a check script and a GitHub Actions job. It leaves out reviewing a pull request against ADRs ([the PR Review manual](/docs/pr_review/#check-the-decision-records)), turning a decision into an enforced check ([the Executable Standards manual](/docs/executable_standards/)), the build, buy or adopt choice ([the Platform Engineering manual](/docs/platform_engineering/#build-buy-or-adopt)), and team practice in general ([the Software Teams manual](/docs/software_teams/)). You need everyday Git ([the Git manual](/docs/git/)). For a template, go to [Write an ADR](#write-an-adr); for the CI check, [Deploy ADRs in a Repository](#deploy-adrs-in-a-repository); if the same argument keeps coming back, [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against Michael Nygard's original ADR format (2011), **MADR 4.0.0** (released 2024-09-17), **adr-tools 3.0.0** (released 2018-07-25), **actionlint 1.7.12** and the GitHub Action **actions/checkout v7.0.1**. The check script needs only Python 3. Formats, licenses, tool status and the guidance cited here were checked against official sources on 2026-12-13.

## ADR Definition and Value

An architecture decision record is a short text file that records one technical decision: the situation, the choice, and what follows from it. It lives in the repository next to the code it explains. A system's ADRs together form its decision log.

Decisions without records cost a team in three ways:

- **People leave.** The engineer who knew why the registry uses SQLite moves to another team, and the reason leaves with them.
- **The same debate repeats.** Every new team member asks "why not Postgres?", and the team spends another meeting on a settled question.
- **Nobody knows whether a constraint still holds.** Code often looks strange because of a constraint, such as "each site must work with no network link". Written down, the constraint can be checked later. Unwritten, it leads people to keep a workaround nobody needs, or remove one that still matters.

For example, a deploy manifest pins an image by its digest (`@sha256:...`) instead of a readable tag. A new engineer opens a pull request to switch to tags. A comment in the manifest points to `ADR-0003`, which explains that production must run exactly the bytes that passed tests, and that tags can be moved. The engineer reads two pages instead of repeating a week of discussion.

## Decide Whether a Decision Needs an ADR

Too few records and the team forgets; too many and nobody reads them. Write an ADR when at least one of these is true:

- **Significant.** It shapes the system's structure, a quality such as security or availability, or a public interface.
- **Hard to reverse.** Undoing it means a migration, a rewrite or a contract change. A database or a message format counts; a variable name does not.
- **Cross-team.** Other teams must build on it. Which tool owns each platform layer is a typical case ([the Choosing Your Automation Layer manual](/docs/automation_layer/#one-owner-per-resource)).
- **Likely to be questioned.** It goes against common practice, a new hire would challenge it, or an auditor will ask why.

Skip a separate ADR when an accepted decision or a coding standard already governs the choice, or no reasonable alternative exists. A formatter setting needs a good commit message, not an ADR. Ease of reverting is not the test on its own: a one-line change to an authentication policy can be undone in one pull request and still deserve a record, because its consequences are significant and reach other teams.

### Record a Deliberate No

A decision not to adopt something is the one most often questioned. Record it the same way, with the trigger that would reopen it. For example: "Do not adopt a cluster scheduler at remote sites, because each site must keep working during a network split. Revisit if a site needs more than one server." [The Do You Need Kubernetes? manual](/docs/need_kubernetes/#write-the-decision-down) shows a full ADR of this kind.

## Write an ADR

An ADR is short because people must read it; Nygard's original post says one or two pages.

### Nygard's Five Parts

Michael Nygard proposed the format in 2011:

| Part | What It Holds |
| --- | --- |
| Title | The ADR number and a short noun phrase |
| Status | Proposed, accepted, deprecated or superseded |
| Context | The forces at play: technical, organizational and project facts, in neutral wording |
| Decision | The response to those forces, in full sentences and active voice |
| Consequences | Everything that follows, good, bad and neutral |

### MADR Adds Options and Drivers

MADR (Markdown Architectural Decision Records) is a richer template from the ADR GitHub organization. Version 4.0.0 adds **Decision Drivers** (the requirements that decide the outcome), **Considered Options**, a **Decision Outcome** that says why each other option lost, **Confirmation** (how you will check that code follows the decision), and **Pros and Cons of the Options**, with metadata in front matter. Use Nygard's format for most decisions, and MADR when several options were close.

### Write in the Document's Voice

Write the context as facts and the decision as a rule, not as the story of a meeting. "Every service image is built once and deployed by digest" can be checked against code; "the team felt digests might be better" cannot. Leave out who said what ([Record Dissent Without Blame](#record-dissent-without-blame) shows how to record an objection).

### Template: Nygard ADR

This house template adds an optional `Revisit When` section to Nygard's five parts. Save it as `docs/adr/templates/template.md`. `NUMBER`, `TITLE` and `DATE` are placeholders, which [adr-tools](#create-adrs-with-adr-tools) fills in for you.

```markdown
# NUMBER. TITLE

Date: DATE

## Status

Proposed

## Context

<The problem and the forces on it: requirements, constraints and facts.
Neutral wording. Two to five short paragraphs.>

## Decision

<The decision in full sentences and active voice, stated as a rule:
"Every service image is built once and deployed by digest.">

## Consequences

<Everything that follows, good and bad: what gets easier, what gets
harder, and what someone must now do.>

## Revisit When

<Measurable triggers that reopen the decision, and a review date.>
```

### Template: MADR-Style ADR

This keeps MADR 4.0.0's section names, shortened. The upstream full, minimal and bare templates are in the MADR repository.

```markdown
---
status: proposed
date: <YYYY-MM-DD>
decision-makers: <roles who decide>
consulted: <roles asked for input>
informed: <teams told of the outcome>
---

# NNNN. <Short title: the problem and the chosen solution>

## Context and Problem Statement

<Two or three sentences. State the problem as a question if you can.>

## Decision Drivers

* <A requirement, constraint or quality that decides the outcome>

## Considered Options

* <Option 1>
* <Option 2>

## Decision Outcome

Chosen option: "<Option 1>", because <reason tied to the drivers>.
Rejected "<Option 2>", because <reason>.

### Consequences

* Good, because <result>
* Bad, because <result, and what reduces it>

### Confirmation

<The check, test or review step that shows the code follows the decision.>

## Pros and Cons of the Options

### <Option 1>

* Good, because <argument>
* Bad, because <argument>

## More Information

<Links to the design doc and evidence. Revisit when: <triggers>.>
```

## Track Status and Supersede, Never Rewrite

A decision changes over time, but the record of it does not. The status line carries the change.

| Status | Meaning |
| --- | --- |
| Proposed | Under review, not yet in force |
| Accepted | In force; code and reviews follow it |
| Rejected | Declined. Keep it with the reason, so the proposal does not return without new facts |
| Deprecated | No longer in force and nothing replaces it, for example because its component was removed |
| Superseded | Replaced by a later ADR, named in the status: `Superseded by ADR-0011` |

Nygard named four statuses; MADR and the AWS guidance add rejected. The figure shows how an ADR moves between them, starting from the design doc that produced it.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/adrs_design_docs-light.svg" alt="How a decision record moves through its statuses. A design doc explores bigger work; when one of its questions is settled, the team records it as an ADR with status Proposed and lists it in the doc's Decisions section. Review ends in one of two statuses: Rejected, kept with the reason so the proposal does not return without new facts, or Accepted, which puts the decision in force so code and reviews follow it. The decision text of an accepted ADR never changes; only its status line does. If it no longer applies and nothing replaces it, it becomes Deprecated. If a later ADR replaces it, it becomes Superseded, and its status line names the newer ADR, here ADR-0011, which is now the one in force." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/adrs_design_docs-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>After Accepted, each change touches only the status line, never the decision text. To find the decision in force, follow Superseded to the ADR it names.</figcaption>
</figure>

### ADR Supersession Rule

Once an ADR is accepted, do not change its context, decision or consequences. Write a new ADR that supersedes it, and change only the old one's status line. In Nygard's words: "It's still relevant to know that it was the decision, but is no longer the decision." AWS calls accepted ADRs immutable; Microsoft calls the log append-only.

The reason is practical: code written last year followed the old decision. Rewrite the old ADR and that code contradicts its own documentation. Typo fixes and the status line are the only edits an accepted ADR takes.

### Follow a Superseding Chain

A decision can change more than once: ADR-0002 is superseded by ADR-0003, later superseded by ADR-0011. Follow the status lines to the accepted one. The generated index shows every status, and the check script fails when a status points at a missing ADR. When a new ADR changes only part of an old one, keep the old one accepted and link both ways with "Amends" and "Amended by" (adr-tools does this with `adr link`).

## Number, Store, Link and Index ADRs

ADRs only help if people find them, so keep them in the repository and review them like code.

### Name and Number the Files

Use one folder and one file per decision, named with a four-digit number and the title in lowercase words joined by hyphens: `docs/adr/0007-use-postgres-for-the-registry.md`. Number in order and never reuse a number. MADR defaults to `docs/decisions/` and adr-tools to `doc/adr/`; any one folder works if the whole team uses it. Decisions that span repositories go in one shared repository.

### Link ADRs From Code and Pull Requests

Put the ADR number where a reader meets the decision:

- **In code and configuration**, a one-line comment above the surprising line: `# Pinned by digest, not tag. See ADR-0003.`
- **In pull requests**, one line that names the ADR. Keep the reasoning in the ADR, where it outlives the pull request.
- **In review**, cite the ADR when a change conflicts with it, and check that it is still accepted ([the PR Review manual](/docs/pr_review/#check-the-decision-records) has the command).

Use one fixed form, such as `ADR-0003`, so one search finds every reference. This command lists each line that cites ADR-0003:

```console
$ git grep -n "ADR-0003"
```

### Keep a Generated Index

Keep `docs/adr/README.md` as an index of every ADR, its title and its status. Generate it from the files and check it in CI, so it cannot drift. The script in [Deploy ADRs in a Repository](#deploy-adrs-in-a-repository) does both.

## Write a Design Doc for Bigger Work

Some work is too large for one ADR: a new service, a migration, a change that touches many teams. A design doc is a written proposal for that work. Reviewers read it to find problems while changes are still cheap.

### Design Doc Structure and Length

Malte Ubl's description of Google's design doc practice lists context and scope, goals and non-goals, the design, alternatives considered, and cross-cutting concerns such as security, privacy and observability. Add open questions and the list of decisions the design produced:

- **Non-goals** are things that could reasonably be goals but are explicitly not. "Non-goal: per-tenant encryption keys" tells a reviewer not to block on it.
- **Alternatives considered** names each rejected option and why it lost. The source calls it one of the most important sections: it shows the author looked past the first idea.

Length follows the work. The same source puts larger projects at about 10 to 20 pages, suggests a one-to-three-page mini design doc for smaller changes, and says to skip the doc when the solution is not in doubt.

### Design Doc and ADR Relationship

A design doc explores; an ADR decides. When a question in the doc is settled, record it as an ADR and list it in the doc's Decisions section. After the work ships, the design doc drifts out of date, while the ADRs stay current, because each change of mind gets a new ADR. Read the ADRs for what holds now, and the design doc for how the team got there.

### Template: Design Doc Skeleton

Save design docs in `docs/design/`, named for the work, such as `docs/design/image-promotion.md`.

```markdown
# Design: <name of the work>

Author: <role>  Reviewers: <roles>  Last updated: <YYYY-MM-DD>
Status: draft | in review | approved | implemented | abandoned

## Context and Scope
<What exists today, what is being built, and why now. Facts only.>

## Goals
- <An outcome the design must achieve, measurable where possible>

## Non-Goals
- <Something a reader could expect that this design does not do>

## Design
<Overview first: one paragraph and one diagram. Then interfaces, data
and flows, enough to review the trade-offs.>

## Alternatives Considered
### <Rejected option>
<What it is, why it is reasonable, and why it lost.>

## Cross-Cutting Concerns
- Security: <threats, secrets, access>
- Privacy and data: <what is stored, where, for how long>
- Operations: <deploy, rollback, monitoring, on-call effect>

## Open Questions
- <Question, owner, date it must be answered by>

## Decisions
- <ADR-NNNN: title, status>
```

## Compare Options in a Trade-Off Table

When two or three options are close, a weighted table makes the reasoning visible, so people argue with one row instead of with the conclusion. [The Platform Engineering manual](/docs/platform_engineering/#score-the-options-in-a-weighted-table) gives a build, buy or adopt scorecard; for large systems, a formal trade study follows the same steps with more rigor ([the Systems Engineering manual](/docs/systems_engineering/)). The method:

1. Agree on criteria and weights before anyone scores. Weights set after scoring tend to favor the option someone already prefers.
2. Score each option from 1 (poor) to 5 (good) on each criterion.
3. Multiply each score by its weight and add each column.
4. Check whether a plausible change in one weight changes the winner.

### Worked Example: How to Move an Image to Production

A team deploys each service to test, staging and production and compares three ways to move a container image between them: rebuild per environment and deploy by tag (A), build once and retag (B), or build once and deploy by digest, the content hash that names one exact image (C).

| Criterion | Weight | A: Rebuild | B: Retag | C: Digest |
| --- | --- | --- | --- | --- |
| Production runs the tested bytes | 5 | 1 | 3 | 5 |
| Trace a running container to its build | 3 | 2 | 3 | 5 |
| Release time | 2 | 2 | 5 | 5 |
| Effort to adopt | 2 | 5 | 4 | 3 |
| Manifests easy to read | 1 | 5 | 5 | 2 |
| **Weighted total (65 possible)** | | **30** | **47** | **58** |

Column C is 5x5 + 3x5 + 2x5 + 2x3 + 1x2 = 58. Now test it: B wins only if "manifests easy to read" weighs 5, as much as running the tested bytes (B 67, C 66). Nobody argued for that, so C holds. Write that test into the ADR; if a plausible weight change flips the winner, say so and name the evidence that would settle it.

## A Worked ADR: Build Once and Promote by Digest

This is the decision from the table in the MADR style. It supersedes an earlier ADR, records an objection, and records a claim that an [adversarial review](#run-a-short-adversarial-review) removed. [The Golden Path manual](/docs/golden_path/#stage-8-promote-the-same-digest-to-staging-and-production) builds the pipeline that follows from it, and [the Open Source Repos manual](/docs/open_source_repos/#pin-by-digest-never-by-a-moving-tag) explains why tags can move.

```markdown
---
status: accepted
date: 2026-12-13
decision-makers: platform team lead
consulted: service owners, security engineer, release engineer
informed: all service teams
---

# 0003. Build each image once and promote it by digest

## Context and Problem Statement

Each service deploys to test, staging and production. The pipeline builds
a new image per environment from the same commit and deploys it by tag
(ADR-0002). Two builds of one commit can differ, because a base image or a
dependency can change between builds, and a tag can be moved. Nobody can
prove that production runs the bytes that passed tests.

How does an image reach production so that production runs exactly what
was tested?

## Decision Drivers

* Production runs the same bytes that passed tests in staging.
* An auditor can trace a running container to its build and test results.
* The current registry and deploy tools keep working.

## Considered Options

* Rebuild per environment, deploy by tag (current)
* Build once, promote by retagging
* Build once, promote by digest

## Decision Outcome

Chosen option: "Build once, promote by digest", because it is the only
option where the deployed reference cannot later point at other bytes. It
scored 58 of 65 in the design doc's weighted table; the runner-up wins only
if manifest readability weighs as much as running tested bytes.

* The pipeline builds each image once per commit.
* Every deploy manifest references `name@sha256:<digest>`.
* Promotion copies the digest from the previous environment. It never
  rebuilds.

Rejected "Promote by retagging", because a tag can be moved after testing.
This ADR supersedes ADR-0002.

### Consequences

* Good, because production runs the bytes that passed staging, and the
  digest proves it. Rollback is a change back to the previous digest.
* Bad, because a digest is hard to read. The pipeline writes the version
  in a comment beside each digest.

### Confirmation

A CI check rejects a deploy manifest whose image has no `@sha256:` digest.

## More Information

* Design doc: docs/design/image-promotion.md
* Adversarial review dropped the claim "the digest proves where the image
  came from". A digest proves which bytes run, not which source built
  them. Build provenance is a separate decision: ADR-0005, proposed.
* Objection recorded: one service compiles environment flags into its
  binary, so per-environment builds suit it. Accepted cost: that service
  moves the flags to runtime configuration before it adopts promotion.
* Revisit when: a service must ship different bytes per environment for a
  legal reason, or the registry cannot keep images for the rollback window.
```

## Deploy ADRs in a Repository

ADRs are files in a repository, not a running service. Add an ADR folder, a template, a generated index and a CI check. The check fails a pull request when an ADR is not numbered, has no status, or is superseded by a missing ADR. You need Git and Python 3; the GitHub Actions example also uses actionlint and a GitHub repository.

### Lay Out the Repository

| Path | Job |
| --- | --- |
| `docs/adr/NNNN-title.md` | One decision per file |
| `docs/adr/templates/template.md` | The template; adr-tools also reads it from this path |
| `docs/adr/README.md` | The generated index |
| `docs/design/` | Design docs |
| `scripts/check_adrs.py` | The check, for people and CI |
| `.github/workflows/adr.yml` | The CI job |

Create a scratch repository and the folders:

```console
$ git init -b main adr-demo && cd adr-demo && mkdir -p docs/adr/templates docs/design scripts .github/workflows
```

Save the [Nygard template](#template-nygard-adr) as `docs/adr/templates/template.md`. The first ADR records the decision to keep ADRs. Save it as `docs/adr/0001-record-architecture-decisions.md`:

```markdown
# 0001. Record architecture decisions

Date: 2026-12-13

## Status

Accepted

## Context

Design decisions live in chat threads and meetings. New team members
cannot find why the system is built the way it is, and settled
questions come back.

## Decision

Significant decisions are recorded as architecture decision records in
docs/adr, one decision per file, from docs/adr/templates/template.md.

## Consequences

Each significant change needs a short record. Reviewers check changes
against accepted records.
```

### Add the Check Script

The script reads every Markdown file directly in `docs/adr/` except `README.md`. It finds the status in MADR front matter, a `## Status` section or a `Status:` line, so every format in this manual passes, and it accepts adr-tools' spelling "Superceded". Save it as `scripts/check_adrs.py`:

```python
#!/usr/bin/env python3
"""Check the ADR folder: numbered names, a known status, live links, a current index."""
import pathlib
import re
import sys

ADR_DIR = pathlib.Path("docs/adr")
SKIP = {"README.md"}
NAME = re.compile(r"^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$")
STATUSES = ("proposed", "accepted", "rejected", "deprecated", "superseded", "superceded")
REF = re.compile(r"ADR[- ]?(\d{4})|\((\d{4})-[^)]*\.md\)")


def status_of(text):
    """Return the status from front matter, a '## Status' section or a 'Status:' line."""
    if text.startswith("---\n"):
        front = text.split("\n---", 1)[0]
        m = re.search(r"^status:\s*\"?([^\"\n]+)", front, re.M)
        if m:
            return m.group(1).strip()
    m = re.search(r"^## Status\s*\n+\s*(\S[^\n]*)", text, re.M)
    if not m:
        m = re.search(r"^Status:\s*(\S[^\n]*)", text, re.M)
    return m.group(1).strip() if m else None


def title_of(text):
    m = re.search(r"^# (.+)$", text, re.M)
    if not m:
        return None
    return re.sub(r"^(ADR[- ]?)?\d+[.:]\s*", "", m.group(1)).strip()


def load():
    adrs, errors = {}, []
    for path in sorted(ADR_DIR.glob("*.md")):
        if path.name in SKIP:
            continue
        m = NAME.match(path.name)
        if not m:
            errors.append(f"{path}: name is not NNNN-lowercase-title.md")
            continue
        num = m.group(1)
        if num in adrs:
            errors.append(f"{path}: number {num} is also used by {adrs[num]['path'].name}")
            continue
        text = path.read_text(encoding="utf-8")
        adrs[num] = {"path": path, "title": title_of(text), "status": status_of(text)}
    for num, adr in adrs.items():
        path, status = adr["path"], adr["status"]
        if not adr["title"]:
            errors.append(f"{path}: missing a '# Title' line")
        if not status:
            errors.append(f"{path}: missing a Status")
        elif status.split()[0].lower().rstrip(".,:") not in STATUSES:
            errors.append(f"{path}: unknown status '{status}'")
        elif status.lower().startswith(("superseded", "superceded")):
            refs = {a or b for a, b in REF.findall(status)} - {num}
            if not refs:
                errors.append(f"{path}: superseded, but names no replacing ADR")
            for ref in sorted(refs - adrs.keys()):
                errors.append(f"{path}: superseded by ADR-{ref}, which does not exist")
    return adrs, errors


def index(adrs):
    lines = [
        "# Architecture Decision Records",
        "",
        "Generated by `python3 scripts/check_adrs.py --print-index`. Do not edit by hand.",
        "",
        "| ADR | Title | Status |",
        "| --- | --- | --- |",
    ]
    for num in sorted(adrs):
        a = adrs[num]
        status = a["status"] or "MISSING"
        status = status[:1].upper() + status[1:]
        lines.append(f"| [{num}]({a['path'].name}) | {a['title']} | {status} |")
    return "\n".join(lines) + "\n"


def main():
    adrs, errors = load()
    if "--print-index" in sys.argv:
        sys.stdout.write(index(adrs))
        return 1 if errors else 0
    readme = ADR_DIR / "README.md"
    if not readme.exists() or readme.read_text(encoding="utf-8") != index(adrs):
        errors.append(f"{readme}: index is out of date; run: "
                      "python3 scripts/check_adrs.py --print-index > docs/adr/README.md")
    for e in errors:
        print(f"error: {e}")
    if errors:
        return 1
    print(f"ok: {len(adrs)} ADR file(s) checked")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

### Run the Check Against Good and Bad Files

Run the check:

```console
$ python3 scripts/check_adrs.py
```

It fails with exit status 1, because the index does not exist yet:

```text
error: docs/adr/README.md: index is out of date; run: python3 scripts/check_adrs.py --print-index > docs/adr/README.md
```

Generate the index:

```console
$ python3 scripts/check_adrs.py --print-index > docs/adr/README.md
```

Run the check again. It prints `ok: 1 ADR file(s) checked` and exits with status 0. Commit the setup, so that the broken files you add next are the only untracked files:

```console
$ git add -A && git commit -m "Record architecture decisions"
```

To see the check fail, save this script as `make_broken_adrs.py`. It writes four broken files: one with no number, one with no status, one that reuses number 0001, and one superseded by an ADR that does not exist:

```python
from pathlib import Path

d = Path("docs/adr")
(d / "use-redis-for-sessions.md").write_text("# Use Redis for sessions\n\nStatus: Proposed\n")
(d / "0002-cache-sessions-in-redis.md").write_text("# 0002. Cache sessions in Redis\n\n## Context\n\nSession lookups are slow.\n")
(d / "0001-store-sessions-in-postgres.md").write_text("# 0001. Store sessions in Postgres\n\nStatus: Proposed\n")
(d / "0003-drop-the-session-cache.md").write_text("# 0003. Drop the session cache\n\nStatus: Superseded by ADR-0009\n")
```

Run it:

```console
$ python3 make_broken_adrs.py
```

Run the check again. It names every problem and exits with status 1:

```text
error: docs/adr/0001-store-sessions-in-postgres.md: number 0001 is also used by 0001-record-architecture-decisions.md
error: docs/adr/use-redis-for-sessions.md: name is not NNNN-lowercase-title.md
error: docs/adr/0002-cache-sessions-in-redis.md: missing a Status
error: docs/adr/0003-drop-the-session-cache.md: superseded by ADR-0009, which does not exist
error: docs/adr/README.md: index is out of date; run: python3 scripts/check_adrs.py --print-index > docs/adr/README.md
```

This command deletes every untracked file under `docs/adr/`, which removes the four broken files:

```console
$ git clean -f docs/adr
```

### Run the Check in CI

The job runs on every pull request, merge queue entry and push to `main`. It pins the checkout action by commit SHA and gives the job read-only access. The `ubuntu-24.04` runner image includes Python 3. Save it as `.github/workflows/adr.yml`:

```yaml
name: adr

on:
  pull_request:
  merge_group:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  adr:
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - name: Check ADR names, statuses and index
        run: python3 scripts/check_adrs.py
```

The workflow has no `paths:` filter on purpose: when a path filter skips a required check, GitHub leaves it pending and blocks the merge.

Lint the workflow. No output and exit status 0 mean no findings:

```console
$ actionlint .github/workflows/adr.yml
```

To make the job block merges and protect the script with code owners, follow [the Executable Standards manual](/docs/executable_standards/#make-the-gate-required-on-github). In a real repository, also add an "ADR:" line to the pull request template.

### Create ADRs With `adr-tools`

adr-tools is a set of shell scripts by Nat Pryce that creates numbered ADRs in Nygard's format and updates status lines when one ADR supersedes another. It is licensed GPL-3.0 and packaged in Homebrew. Its newest release is 3.0.0 from 2018 and its newest commit is from March 2020: the commands below work, but nobody is fixing bugs.

Tell adr-tools which folder to use. `adr init` also writes this file, but it creates its own ADR 0001 as well:

```console
$ echo docs/adr > .adr-dir
```

Create an ADR. adr-tools picks the next number, fills in `docs/adr/templates/template.md`, opens your editor, and prints the new file name, here `docs/adr/0002-use-postgres-for-the-registry.md`:

```console
$ adr new Use Postgres for the registry
```

Create an ADR that supersedes ADR 2. The new file gets a "Supercedes" link and ADR 2 gets a "Superceded by" link:

```console
$ adr new -s 2 Use SQLite for the registry
```

Two behaviors to know: its built-in template marks every new ADR `Accepted` (the house template writes `Proposed`), and `-s` removes only an `Accepted` status from the old ADR ([Failure Modes and Fixes](#an-old-adr-still-says-proposed-after-adr-new--s)).

The MADR project ships templates, not a command-line tool. Copy them from the MADR repository; it is dual-licensed `MIT OR CC0-1.0`, so they fit any repository, and it ships a markdownlint configuration for linting Markdown style in CI.

## Run Decisions as a Team

A template does not make decisions; people do, and the process must be light enough that they use it.

### ADR Author, Reviewer and Decider Roles

- **The author** is the person closest to the problem. They write the ADR as `Proposed` and own it until it is decided. AWS calls this person the ADR owner.
- **Reviewers** are the people the decision affects, plus one person per constraint it touches, such as security. Review happens in the ADR's pull request.
- **The decider** is one named role, written in the ADR: usually the tech lead within a team, or the owner of the shared system across teams. "The team" is not a decider; when everyone decides, no one does.

Fill MADR's `decision-makers`, `consulted` and `informed` fields with roles, not names, so the ADR still reads correctly after people move.

### Set a Timebox

An ADR without a deadline stays `Proposed` for months. State the decision date in the pull request, for example five working days later; if nobody objects by then, the decider accepts it. This is lazy consensus ([the Open Source Repos manual](/docs/open_source_repos/#make-decisions-in-public)). For a contested decision, AWS suggests a meeting that opens with 10 to 15 minutes of silent reading, so comments come from the document.

### Disagree and Commit

"Disagree and commit" is a working rule from Amazon's leadership principles. While a decision is open, anyone who disagrees says so clearly and gives reasons. Once the decider decides, everyone carries out the decision fully, including the people who argued against it. Nobody slows it down or works around it. Reopening it takes new information, and the path is a new ADR, not a hallway conversation.

### Record Dissent Without Blame

Record each objection in the ADR without a name: what it is, what cost the decision accepts, and what evidence would prove it right. An objection with a condition becomes a revisit trigger; a name beside it becomes a scorecard, and people stop objecting in writing. [The Incidents and Postmortems manual](/docs/incidents_postmortems/#keep-the-culture-blameless-and-accountable) applies the same blameless rule to incident reviews.

### Run a Short Adversarial Review

For an important design, ask one to three reviewers to spend an hour trying to break it: "Under what conditions does this fail, and which claim in it is false?" Record in the ADR what changed, including any claim you dropped, so nobody relies on it later, as the worked ADR does.

## Keep ADRs Alive

An accepted ADR that nobody revisits will one day describe a system that no longer exists.

Every ADR's `Revisit When` section names events that reopen it. Good triggers are things someone will notice: a number crosses a line (a second site, more than ten services), a dependency reaches end of life or changes its license, an incident review names the decision as a cause, teams keep asking for exceptions, or a review date arrives. Where a trigger is measurable, turn it into a check ([the Executable Standards manual](/docs/executable_standards/)).

When a trigger fires, the owner rereads the ADR against current facts. There are three outcomes:

- **It still holds.** Add a dated "Reviewed, still holds" line under the status. No decision text changes.
- **Something replaces it.** Write a new ADR that supersedes it.
- **It no longer applies.** Mark it `Deprecated` with one line on why.

Once a year, read the index top to bottom. For each accepted ADR, search for its number and spot-check that the code still follows it. An accepted ADR the code ignores is either wrong or not enforced: supersede it, or enforce it.

## Avoid These Anti-Patterns

- **ADRs written after the fact to justify a choice.** The options are weak on purpose and the context fits the answer. Write the ADR while the decision is open. Recording an existing system's past decisions is still useful, as plain history.
- **A decision made in a hallway and never recorded.** It exists only in the memories of the people who were there. Rule: a decision is not made until its ADR is merged.
- **ADRs that are never superseded.** The log says one thing and the code does another, so people stop reading the log. Supersede in the same pull request as the code change where you can.
- **Documents so long nobody reads them.** An ADR is one or two pages. Microsoft's guidance agrees: the decision must stand alone, with longer material linked.
- **Design docs used as a gate on every change.** Teams stop proposing changes or hide them in other work. Require a design doc only for work that is hard to reverse or crosses teams, and timebox its review.

## Failure Modes and Fixes

Each entry gives the likely cause, how to tell causes apart, and the fix.

### The Same Debate Comes Back Every Few Months

Likely causes, in order: the decision was never recorded; it was recorded where nobody looks, such as a chat thread; or it was recorded without the rejected options, so the debate looks new. Search the ADR folder for the topic:

```console
$ git grep -il '<topic>' -- docs/adr/
```

No result: write the ADR now from what the team remembers, and link it the next time the topic comes up. A result with no rejected options: supersede it with an ADR that names them and why they lost.

### Nobody Knows Whether an Old ADR Still Applies

The ADR has no revisit trigger and nobody has reviewed it. Find when the file last changed:

```console
$ git log -1 --format=%cs -- docs/adr/<file>.md
```

Then search the code for its number. Fix: the owner revisits it as in [Keep ADRs Alive](#keep-adrs-alive), and the result gets a `Revisit When` section.

### Two ADRs Have the Same Number

Two pull requests each took the next free number. Each passed the check alone, and the check on `main` fails after the second merge; a merge queue catches this before the merge. List the duplicated numbers:

```console
$ ls docs/adr | cut -c1-4 | sort | uniq -d
```

Fix: the ADR that merged first keeps the number. Rename the other to the next free number with `git mv`, update its title line and the links to it, and regenerate the index.

### CI Says the Index Is Out of Date

An ADR was added, renamed or changed status, and nobody regenerated `docs/adr/README.md`. Regenerate it and commit the result:

```console
$ python3 scripts/check_adrs.py --print-index > docs/adr/README.md
```

If the error returns with no ADR change, someone edited the index by hand. Change the ADR files instead.

### An Old ADR Still Says Proposed After `adr new -s`

adr-tools removes only the word `Accepted` from the superseded ADR. If that ADR was still `Proposed`, its first status line still says so, and the check and the index read it as proposed. Show the status section:

```console
$ grep -n -A4 '^## Status' docs/adr/<file>.md
```

Fix: delete the `Proposed` line so the `Superceded by` line comes first, then regenerate the index.

### A Merged Change Contradicts an Accepted ADR

Likely causes: the reviewer did not know the ADR existed, the ADR is out of date, or the author skipped the process. If the ADR is out of date, supersede it. If it holds, fix the change and cite the ADR in a comment at that line. If it keeps happening, the decision needs a check ([the Executable Standards manual](/docs/executable_standards/)).

## Quick Reference

| Question | Answer |
| --- | --- |
| Write an ADR when | Significant, hard to reverse, cross-team, or likely to be questioned |
| Minimum content | Title, status, context, decision, consequences; one or two pages at most |
| File name | `docs/adr/NNNN-title-with-dashes.md`; never reuse a number |
| Statuses | Proposed, accepted, rejected, deprecated, superseded |
| Change an accepted ADR | Write a new ADR that supersedes it; edit only the old status line |
| Design doc sections | Context and scope, goals and non-goals, design, alternatives, cross-cutting concerns, open questions, decisions |
| Weighted table | Weights first, score 1 to 5, multiply and add, test whether the winner holds |

| Task | Command |
| --- | --- |
| Check the ADR folder | `python3 scripts/check_adrs.py` |
| Regenerate the index | `python3 scripts/check_adrs.py --print-index > docs/adr/README.md` |
| Find ADRs on a topic | `git grep -il '<topic>' -- docs/adr/` |
| Find code citing an ADR | `git grep -n "ADR-0003"` |
| Find duplicate numbers | `ls docs/adr \| cut -c1-4 \| sort \| uniq -d` |
| Lint the workflow | `actionlint .github/workflows/adr.yml` |
| New ADR, or one that supersedes ADR 2 | `adr new <title>`, `adr new -s 2 <title>` |

## Sources

- [Documenting Architecture Decisions](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions): Michael Nygard's 2011 post; the five parts, statuses, sequential numbers never reused, one or two pages, and keeping superseded records.
- [MADR](https://adr.github.io/madr/): version 4.0.0 and its date, section names, `docs/decisions` and `NNNN-title-with-dashes.md` naming, statuses including rejected, the `MIT OR CC0-1.0` license, markdownlint support.
- [MADR repository](https://github.com/adr/madr): the full, minimal and bare templates and their front matter fields.
- [ADR GitHub organization](https://adr.github.io/): definitions of architectural decision, ADR and decision log; lists of templates and tools.
- [adr-tools](https://github.com/npryce/adr-tools): `adr new`, `-s`, `adr link`, the `.adr-dir` file and `templates/template.md` path, the GPL-3.0 license, release 3.0.0 and the last commit date.
- [Design Docs at Google](https://www.industrialempathy.com/posts/design-docs-at-google/): Malte Ubl's description of Google's design doc sections, length guidance, review styles, and when not to write one.
- [AWS Prescriptive Guidance: ADR process](https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/adr-process.html): ADR owners, the review meeting with silent reading, rejected ADRs, immutability after acceptance, ADRs in code review.
- [Microsoft Azure Well-Architected Framework: Maintain an ADR](https://learn.microsoft.com/en-us/azure/well-architected/architect-role/architecture-decision-record): the append-only log, superseding instead of editing, recording past decisions, short records with longer material linked.
- [Amazon Leadership Principles](https://www.aboutamazon.com/about-us/leadership-principles): "Have Backbone; Disagree and Commit".
- [actionlint](https://github.com/rhysd/actionlint) and [actions/checkout releases](https://github.com/actions/checkout/releases): actionlint 1.7.12 and the v7.0.1 commit SHA pinned in the workflow.
- [GitHub Actions: skipped required checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks): a required check skipped by a path filter stays pending and blocks the merge.
- [Ubuntu 24.04 runner image](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md): Python 3 preinstalled on `ubuntu-24.04` runners.
