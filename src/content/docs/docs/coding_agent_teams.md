---
title: "Coding Agent Teams Field Manual"
description: "Run a coding agent as a gated delivery pipeline, not a clever prompt: staged artifacts with human approval, uncheatable review gates, effort-based model routing, honest evals, and the guardrails that keep an agent team under the same discipline it enforces on people."
sidebar:
  label: "Coding Agent Teams"
  order: 130
---

Download the [Coding Agent Teams PDF](/field-manuals/coding_agent_teams.pdf) for offline use, the [EPUB](/field-manuals/epub/coding_agent_teams.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#coding-agent-teams-field-manual).

## About This Manual

This manual is for a platform or DevSecOps team that wants a coding agent to ship real changes without shipping real damage. It is not about picking a model or writing a clever prompt. It is about the structure around the agent: the stages a change moves through, the gates that stop a bad change, and the measurements that tell you whether any of it works. It assumes you already run continuous integration and know what a pull request gate is (see the [CI/CD Pipelines Field Manual](/docs/pipelines/)), and that you know the basics of agents and harnesses (the [LLMs and Agents](/docs/llms_agents/) and [Harnesses, Graphs, and Loops](/docs/agent_harnesses/) field manuals). Admission-style enforcement in a cluster is covered by the [Kyverno Field Manual](/docs/kyverno/); signing the artifacts an agent produces is the [Cosign and Sigstore Field Manual](/docs/cosign/).

The one idea to carry out of here: agent quality is a property of the gates around the agent, not of the words inside it. Everything below builds a gate.

## What It Is

A coding agent left to its own judgment produces work you cannot check. "The agent was careful" is not a claim you can test. A coding agent team turns that unverifiable care into artifacts and gates that anyone, human or tool, can inspect. The pattern comes from open designs that wrap a general coding agent in a staged pipeline; the version here keeps their spine and hardens the parts that fail under real use.

The shape is a pipeline of stages, each producing an artifact the next consumes, with a human decision between the early stages and automated gates throughout. The agent says what it intends before it writes code, a reviewer blocks the commit until the work is proven, and an evaluation harness tells you whether the reviewer itself is any good. If that sounds like continuous delivery applied to the agent, it is. The agent team earns the same trust a pipeline does, and in the same way: by refusing to let an unproven change through.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/coding_agent_teams-light.svg" alt="Two lanes. The top lane is the pipeline, four stages in order: Specify writes intent and acceptance criteria, Plan cuts the work into slices with tests first, Build works test-first, and Ship opens a pull request with the evidence. The bottom lane is the gates. A human approves the specification before any code is written. A review gate below Build blocks the commit until a review passes for the exact diff. An evaluation harness below Ship scores the reviewer against seeded defects. Each stage hands the next a concrete artifact." width="800" height="266" loading="lazy" />
  <img class="fig-d" src="/diagrams/coding_agent_teams-dark.svg" alt="" aria-hidden="true" width="800" height="266" loading="lazy" />
  <figcaption>The four stages run left to right; each gate sits under the stage it guards. A human approves the spec before code, the review gate lets a commit through only when it passes for that exact diff, and the eval harness scores the reviewer itself.</figcaption>
</figure>

## The Four Stages

Give the work four stages, and make each one hand the next a concrete artifact.

- **Specify.** Capture intent and acceptance criteria in writing. A human approves this before any code exists. Approval here is the cheapest place to catch a wrong direction, and the most expensive place to skip.
- **Plan.** Decompose the work into vertical slices, each with executable scenarios and a test-first order. The plan is reviewable on its own, before a line of code commits you to it.
- **Build.** Work slice by slice, test first: a failing test, the code that passes it, then a cleanup, with review checkpoints inline rather than saved for the end.
- **Ship.** Run the quality gates and open a pull request with the evidence attached.

An orchestrator routes each stage to a specialist rather than letting one agent do everything, so the engineer is not grading its own work. The value is not the four names. It is that every transition leaves an artifact a human can read, so a wrong turn shows up at the stage that is cheapest to fix.

## Make the Gates Real

The stages are theater without gates that actually block. Three gates matter, and each has a way to cheat that you must close.

**A review gate that cannot go stale.** A commit should not land until a review has passed for exactly the code being committed. The naive version records a pass against a list of file names, which goes stale the moment someone restages. Key the gate to the content hash of the exact diff instead, so a passed review covers those bytes and no others. And make the bypass loud: when someone overrides the gate, record who did it, when, and why, so skipping review is a logged exception a lead can find, not a silent door.

**An approval that is a decision, not a click.** Human approval on the specification is the backbone of the whole pipeline, and the first thing that rots into a rubber stamp as volume rises. Make the approval artifact force a decision: the reviewer writes what is explicitly out of scope and which risks are accepted. A gate that captures judgment survives a busy week; a gate that captures a yes does not.

**A propose-dispose split between the model and the tools.** Decide every question you can with a deterministic tool, and ask the model only for the judgment a tool cannot make. Never ask the model to decide what a test, a schema, or a type can decide, and never accept a model judgment that no deterministic oracle can later recheck. The model proposes; a tool disposes. A judgment with no checkable oracle is an opinion wearing a gate's clothes.

## Route by Effort, Not Model Name

When a pipeline has several agents, the obvious move is to write a model name into each one: this agent on the cheap model, that one on the strong model. It works until the vendor renames its lineup, adds a rung, or you move to an endpoint with a different set of models, and now every agent file is wrong and you edit all of them. The name you hard-coded was never what the agent needed. What it needed was an amount of reasoning effort, a property of the task that has nothing to do with the vendor's catalogue.

Declare the effort, not the model. Give each agent a band, low, medium, or high, and keep one small table per environment that maps each band to whatever models that environment has. Change endpoints and you edit one table, not thirty agents. When the model a band asks for is unavailable, fall back to the model you are already running this session, not a fixed cascade and not a probe of the provider's catalogue that only works on one vendor's shape. And set the bands from your own evaluation: run the task at each band, find where the cheapest one stops passing, and pin it there. A band is a claim about difficulty, and a claim needs an instrument.

## Name the Eval Tier, and Bound the Filter

An agent team that cannot measure its own reviewer is flying blind. Two eval failures are common enough to name.

The first is the word "pass" meaning different things reported as one number. "Did the reviewer flag the right line in this fixture" is not the same test as "did the plan produce code whose project tests pass," which is not "did the agents hand off through the right phases." Grade them together and a green run tells you almost nothing, because you cannot say which question it answered. Name the tiers and keep them apart: unit, one component's output in isolation; integration, a whole plan turned into code that builds and passes its tests; and acceptance, the choreography of the hand-offs. State which tier a suite exercises, and never let a green on a lower tier stand in for a question only a higher tier answers.

The second is a filter that removes review findings to cut noise, and quietly removes real ones. A reviewer with too many false positives invites a second step that tries to refute each finding and drop the ones it disproves. That step is useful and dangerous in equal measure, because a wrong refutation hides a real defect behind a green gate, and the refuter is another fallible model reading the same code. If you build one, bound it. A refutation counts only when it quotes a real line of code near the finding, not a comment it could have invented, so fabrication cannot clear a finding. A finding that flags text in the change trying to steer the reviewer is never eligible for automatic refutation, because the refuter reads the same steering text. A refutation that cannot meet the bar leaves the finding in place, marked unverified, not dropped. And you measure the filter against labeled true findings and keep it only while the share it wrongly refutes stays under a threshold you set in advance. An unmeasured false-positive filter is not a cleanup. It is a second, unaudited reviewer with the power to overrule the first.

## Kill Persona Theater

It is tempting to add reviewer personas until the plan passes a design critic, a UX critic, a security critic and three more. Five critics that always agree are cost, not safety. Give each critic one falsifiable question and the duty to block with evidence or stay silent, and measure whether each persona ever changes an outcome. Retire the ones that never do, because an approval from a reviewer that cannot disapprove means nothing. The same test applies to the whole apparatus: a gate that has never blocked a change is not protecting you, it is decorating your pipeline.

## Hold the Team to Its Own Rules

The last gate is cultural. An agent team enforces discipline on the humans around it: the pipeline is the only path, a red gate stops new work, batches stay small, commits are signed and reviewed. The team must obey the same rules it imposes. An agent that bypasses its own review gate to "just fix one thing," or deploys outside the pipeline because the automation was slow, is the first place the discipline rots, and it rots fastest because it looks productive. If a human may not do it, the agent may not do it, and the gate should refuse both the same way.

## When It Breaks

**Every change passes review, and defects still ship.** The reviewer is not catching the failure class you care about. Seed your own past escaped defects into the eval harness and measure the catch rate. A reviewer that scores well on a public dataset but misses your bugs is tuned for the wrong corpus.

**Reviewers cry wolf and humans click through.** Track the reviewer's false-positive rate, not only its catch rate. A noisy reviewer trains people to ignore it, so its real findings die in the noise. Tighten or split the checks until the false-positive rate is low enough that a finding means something.

**The commit gate is bypassed constantly.** If overrides are frequent, the gate is either wrong or too slow. Read the logged bypass reasons (you are logging them). Either the check is catching the wrong thing, or the build is slow enough that people route around it; fix the cause, do not remove the gate.

**The agent edited the wrong files or committed a secret.** Scope the agent's tools and run its automation from a dedicated working directory with an ignore file that blocks keys, bundles and caches, so a mistake cannot stage a credential. Least privilege for an agent is the same discipline as least privilege for a service account.

**Model upgrade silently changes behavior.** A new model is a regression event. Re-run the eval suite on the new model before you route production work to it, and compare against the recorded baseline. Treat a model swap like any other dependency bump: gated, measured, reversible.

## Quick Reference

| You want | Do this |
|---|---|
| Stop unprovable "the agent was careful" | Four staged artifacts with a human approval before any code |
| A review gate that cannot go stale | Key the pass to the diff's content hash; log every bypass |
| Approval that means something | Force a written out-of-scope and accepted-risks decision |
| Model and tool in their lanes | Tool decides what a tool can; model only for irreducible judgment |
| Routing that survives model churn | Effort bands per agent, one model table per environment |
| A fallback that works anywhere | Fall back to the current session model, not a fixed cascade |
| An honest green run | Name the eval tier; never let a low tier answer a high-tier question |
| A safe false-positive filter | Quote-backed refutations, measured wrong-refute rate, unmet leaves the finding |
| Critics that earn their cost | One falsifiable question each; retire personas that never change an outcome |
| An agent that does not rot the pipeline | Same rules as humans: only path, red stops work, signed and reviewed |

## Sources

- [Bryan Finster's agentic-dev-team plugins](https://github.com/bdfinst/agentic-dev-team) (MIT), which demonstrate the staged pipeline, the pre-commit review gate, the deterministic-detection and model-judgment split, and the eval harness that scores a reviewer against seeded defects. The hardening above (hash-keyed gates, approval-as-decision, measured false-positive filters, persona pruning) extends that work rather than reproducing it.
- [MinimumCD](https://minimumcd.org/) for the delivery baseline the "only path, red stops work, small batches" discipline comes from, applied here to the agent itself.
- The [Cosign and Sigstore Field Manual](/docs/cosign/) for signing the artifacts an agent produces, and the [DORA research](https://dora.dev/) for why change-failure rate and time-to-restore both belong in the measures.
