---
title: "Delivery Discipline Field Manual"
description: "The baseline below which you are not doing continuous delivery: trunk-based development, one pipeline as the only path to production, immutable artifacts, rollback on demand, and shipping each change with the test that would catch its failure. Plus how to keep the rules honest on regulated and disconnected systems."
sidebar:
  label: "Delivery Discipline"
  order: 78
---

Download the [Delivery Discipline PDF](/field-manuals/delivery_discipline.pdf) for offline use, the [EPUB](/field-manuals/epub/delivery_discipline.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#delivery-discipline-field-manual).

## About This Manual

This manual is about the discipline of continuous delivery, not the tools that run it. The [CI/CD Pipelines Field Manual](/docs/pipelines/) shows you how to write a pipeline in GitHub Actions or Tekton; this one tells you what that pipeline has to do before you can honestly say you deliver continuously. It is short on purpose. The whole point of a baseline is that you can check it: a practice is either in place or it is not.

Read it when a team claims to "do CD" and you want to know whether that is true, when you are setting up delivery for a new platform, or when a delivery rule you inherited does not fit a regulated or disconnected system and you need to know which part of it is load-bearing.

## What It Is

Two terms get blurred, so separate them first. **Continuous integration** is about getting work together safely and often. **Continuous delivery** is about getting that work to production safely and in one standard way. A team can do the first and not the second. Neither is a tool you install; both are a set of habits a pipeline enforces.

This manual adopts [MinimumCD](https://minimumcd.org/) as its working baseline. Use its checklist to make gaps visible: instead of debating whether a team "really" does CD, check each item, and treat each unchecked item as work to do. Where this manual adapts an item for slow validation or disconnected operation, record the reason for the adaptation.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/delivery_discipline-light.svg" alt="A change moving left to right through one path. A commit on the trunk carries its own test. A continuous-integration gate runs that test and a review; if it is red, all feature work stops until it is green. The one pipeline is the only route to every environment, and it decides releasability. It promotes a single immutable artifact, with configuration travelling beside it, into production. A rollback switch sits under production, available on demand, as long as the data contract allows the old version to read what the new one wrote." width="800" height="266" loading="lazy" />
  <img class="fig-d" src="/diagrams/delivery_discipline-dark.svg" alt="" aria-hidden="true" width="800" height="266" loading="lazy" />
  <figcaption>One path, left to right. The test travels in the commit, the CI gate stops the line when it is red, the pipeline is the only way to production, and rollback is a switch, not a rebuild. Nothing reaches an environment except through the pipeline.</figcaption>
</figure>

## The Baseline

Two short lists. If you cannot tick every line, name the gap and close it.

**Continuous integration.** You practice trunk-based development. Work integrates to the trunk at least daily. Automated tests run on a change before it merges, and again against the rest of the work on merge. A red main build stops all feature work until it is green. New work does not break work already delivered.

**Continuous delivery, on top of that.** The pipeline is the only way to deploy to any environment. The pipeline's verdict on releasability is final. Every artifact it produces meets your own definition of deployable. The artifact is immutable after commit, with no human edits downstream. Configuration deploys with the artifact rather than being applied by hand later. There is a production-like environment to test in. You can roll back on demand.

Trunk-based development is the branching rule that makes the integration list possible. Every change lands on the trunk, and any branch you cut comes from the trunk, returns to it within a day or two, and is deleted on merge. The long-lived branch is the exact thing the rule exists to prevent, because it hides divergence until the merge, when it is most expensive to fix.

## The Change Ships With Its Proof

One habit holds the baseline together: the test that would catch a change's failure ships in the same commit as the change, and is reviewed with it. Split them, and a later commit sails through a suite that no longer matches what the code is supposed to do, so a green run tells you only that nothing changed its mind, not that the behavior is correct. "We will add tests later" is usually "we will never add tests." Decide what proof a change needs before you write it, not after it breaks in production.

Read this narrowly. It means the checks needed to detect *this* change's failure modes, not every test in one commit. Run slow load or end-to-end suites separately when their run time requires it, and keep fast, relevant contract and integration checks in the change gate. State which failures the slower cadence can discover only after merge.

## Translate the Rules, Do Not Just Recite Them

The baseline is written for a connected, fast-moving team. On regulated and disconnected systems you keep the intent and adjust the letter. Three places need translation.

**Daily integration versus slow required validation.** Where a change must clear a review board, a long qualification, or hardware in the loop, you cannot always merge daily. Keep small batches integrated as often as your slowest mandatory check allows, behind flags, instead of a branch that lives for a quarter. The rule is against hidden divergence, not magic about the number one.

**One pipeline, with a break-glass.** "The pipeline is the only way to deploy" is right as a default and reckless as an absolute. A disconnected site will one day have no route back to the pipeline, and someone has to act. The rule you actually want is sharper: no undocumented, unlogged human deploys, ever, and the manual path for the bad day is itself written down, rehearsed, and audited. "A human can never touch it" and "a human can touch it only through a logged, rehearsed procedure" are different rules, and only the second survives contact with an island.

**Rollback on demand is a data contract, not a checkbox.** You can roll back code in seconds only if the old version can still read what the new one wrote. A green "rollback on demand" next to an irreversible migration is a lie you will discover at the worst time. Expand the schema in one release and contract it in a later one, so a rollback never lands on data the running code cannot read.

## What Limits the Baseline

The baseline keeps many bad changes from reaching production, but no pipeline detects every failure. Some appear only under real load, with real data, or through interactions between services. Pair prevention with canaries, alerts tied to user symptoms, and a rollback you can trigger in one step.

Measure both change-failure rate and time to restore service. Reducing one does not remove the need to improve the other.

State what your test environment represents and what it omits. For a fleet of edge sites, a canary slice of production can exercise conditions that staging cannot reproduce.

## When It Breaks

These symptoms show that part of the baseline has slipped.

### People Merge on a Red Main

The "red stops work" rule is the first one dropped under a deadline, and the cheapest to audit. Look at this month's merges and find the unrelated feature merges made while main was red. Exclude fixes and reverts intended to restore it. Unrelated feature work that continued through the failure shows that the stop rule is not being enforced, whatever the wiki says.

### The Same Version Behaves Differently Across Environments

Compare the deployed image digests first. If they differ, investigate a moved tag or a rebuild per environment: build once, pin the digest, and promote that one immutable artifact. If they match, compare configuration, secrets, the platform manifest selected from a multi-platform image, the runtime and external dependencies. A matching digest identifies the artifact, not the whole running environment. See the [Cosign and Sigstore Field Manual](/docs/cosign/) for signing those promotions.

### A Rollback Made Things Worse

The new version wrote data the old version cannot read. Separate code rollback from data recovery, and never ship an irreversible migration in the same release as the code that depends on it.

### Configuration Drifts Between Environments

Configuration is being applied by hand after deploy. Version environment-specific configuration and deploy it through the same reviewed pipeline as the immutable artifact. Record both the artifact digest and the configuration revision for each deployment.

## Quick Reference

| Claim | How to check it is true |
|---|---|
| We do CI | Trunk-based, daily integration, tests before and on merge, red stops work |
| We do CD | One pipeline is the only path, immutable artifact, config ships with it, rollback on demand |
| Our tests mean something | The catching test ships in the change's own commit, reviewed with it |
| We can roll back | The old version can read what the new one wrote (expand then contract) |
| Our pipeline is the only path | No unlogged human deploys; the break-glass path is written and rehearsed |
| Our test environment is realistic | You can state what it does and does not represent; a canary covers the rest |

## Sources

- [MinimumCD](https://minimumcd.org/) for the baseline definition of continuous integration and continuous delivery.
- The [DORA research program](https://dora.dev/) for why change-failure rate and time-to-restore are measured together, not one without the other.
- The [CI/CD Pipelines Field Manual](/docs/pipelines/) for building the pipeline, the [Testing Field Manual](/docs/testing/) for the proof that ships with each change, and the [Cosign and Sigstore Field Manual](/docs/cosign/) for signing promoted artifacts.
