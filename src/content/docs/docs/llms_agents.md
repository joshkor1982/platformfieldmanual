---
title: "LLMs and Agents Field Manual"
description: "How a language model actually works, choosing one by evaluation instead of vibes, MCP and tool use, and running agents safely: least privilege, injection, and when it breaks."
sidebar:
  label: "LLMs and Agents"
  order: 54
---

## About This Manual

This is a field manual for working with large language models and the agents built on them, not a single tool. It has no version to pin, because the field changes faster than a release cycle: vendors ship new model generations every few months, and a tool name from last quarter can already be the wrong one to type. Where a specific fact mattered (a protocol revision, a local-runtime ecosystem), it was checked against the vendor's own current documentation.

Checked and current as of 9 December 2026. Treat any specific version number, price, or benchmark score in this manual as a snapshot; verify it against the vendor's own current page before you depend on it. The mechanics do not move nearly as fast as the names do, and this manual is mostly mechanics.

## What an LLM Is

A large language model is a function that takes a sequence of tokens and returns a probability distribution over what token comes next. A token is a chunk of text, usually a word fragment with a leading space attached, produced by a fixed, deterministic vocabulary lookup; the model never sees letters, only integer token IDs. The context window is the hard cap on how many tokens, input and output combined, fit into one call, and sampling is the step that turns the model's probability distribution into one actual chosen token, repeated until the answer is done.

That is the whole machine. Three consequences follow immediately, and most operator confusion traces back to one of them:

* **The model has no memory between calls.** Weights are frozen; nothing you say is learned; a "conversation" is an illusion built by replaying the entire transcript on every single call. When a model forgets an instruction, the instruction either fell out of the replayed context or lost a competition for attention inside it. The debugging move for any misbehavior is the one you'd use for any stateless service: inspect the actual request, not what you assume the model knew.
* **Character-level questions are below the model's resolution.** Counting letters, reversing a string, exact digit arithmetic: the model sees a token, not the characters inside it, so it answers these by learned association, not by counting. Route anything that needs to be exactly right to a tool that computes, never to the model's prose.
* **Run the same prompt twice, get two different answers, even at the same settings.** Sampling introduces real randomness (temperature and top-p shape it; temperature 0 approximates greedy, highest-probability-token decoding), and even greedy decoding is not fully reproducible on shared hosted infrastructure, because floating-point rounding depends on batching and load you do not control. Local, single-request inference with a fixed seed is the only setup that reproduces token for token.

### Context Windows: A Budget, Not a Warehouse

A bigger advertised context window does not mean you can stop curating what goes in. Three well-replicated effects degrade quality long before the window is full:

* **Recency and primacy.** Models attend most reliably to the beginning and the end of the context; a fact buried in the middle of a long input is retrieved less reliably than the same fact at an edge.
* **Retrieval is easier than reasoning.** Vendors advertise "needle in a haystack" scores (find one planted sentence in a huge context), and frontier models now ace that test. Aggregating many scattered facts or noticing a contradiction between two distant passages is measurably harder, and degrades well before the window is full.
* **Distraction is real.** Every token in the window competes for attention weight. Irrelevant or superseded material does not sit neutrally; it actively pulls answers toward itself.

The practical discipline: put instructions and task framing at the start, the actual question at the end, and select or summarize what goes in the middle instead of dumping everything potentially relevant ("stuffing"). Twenty relevant lines of a log beat the whole log. When a task genuinely needs more high-signal material than one window holds, split the task, not the paste.

## Choosing a Model by Evaluation, Not Vibes

Model selection gets argued like a sports league debate: leaderboards, release-day benchmarks, a thread about which model "feels smarter." None of that is a method. The actual method is the same one you use for any component selection: define the requirement, test candidates against your own acceptance criteria, pick the cheapest thing that passes, and pin the version.

### The Tiers That Actually Exist

Names change every quarter; the tier structure has been stable for years.

| Tier | What it is | Typical use |
| --- | --- | --- |
| Frontier reasoning | The top of a vendor's line, usually with extended multi-step thinking | Hardest multi-step work; highest price and latency |
| Mid-tier workhorse | Near-frontier quality at a fraction of the price; the recommended default | Most production work |
| Small and fast | An order of magnitude cheaper again | Classification, extraction, routing, high-volume subagent work |
| Local | Open-weight models on your own hardware | Airgapped work, data that must never leave the building, or any task small enough to not need a vendor at all |

Check hard constraints before any quality argument starts: context window size, modality (does the task need to see an image or hear audio), and data boundary (can this leave the building). They filter candidates before quality ever gets a vote.

### Why Public Benchmarks Mislead

Benchmark scores are real numbers that do not mean what the marketing implies. Training corpora include text about the benchmarks themselves, so a model that has effectively seen the test keys scores as capability what is partly recall. Every lab also optimizes toward the public suites because releases are judged on them, which degrades the suites as a measure of anything else (the same Goodhart dynamic that ruins any metric the moment it becomes a target). And a competition-math score tells you nothing about whether a model follows your format or holds up over a two-hour agent session. What benchmarks remain good for: coarse tier placement, existence proofs ("can a model do this at all"), and watching a model family move over time. Use them to shortlist, never to accept.

### The Method

1. Write the task down as an input-output contract, like an interface.
2. Collect ten to fifty real examples with known-good expected outputs. Real examples beat synthetic ones; failures you have actually seen beat imagined ones.
3. Define the pass bar before testing, like any acceptance test: "9 of 10 exact match, zero format violations," not "looks good."
4. Run the ladder from the bottom: smallest candidate first, at the sampling settings you will ship, multiple runs per item.
5. Take the first rung that passes. Record scores for every rung you tested, and keep the set; it is now your regression suite.

Two structural notes that do more for a budget than any leaderboard reading: a task where a false negative is expensive (security review, anything you will not re-check) deserves a rung above its apparent difficulty, and a task you verify mechanically anyway (code that must compile and pass tests) can run a rung below, because the verifier catches the shortfall. Spend model quality where verification is weak.

Treat a model version change exactly like a base-image change: pin exact versions in anything that matters, re-run the golden set on every change including upgrades ("newer" and "better at your task" correlate, they are not the same claim), and keep the old version reachable during the bake so a regression has a rollback.

## Prompting That Works

Strip the folklore and a prompt is an interface specification: the contract for a stateless function call whose implementation you cannot read, whose behavior you steer through its input. Three things do almost all of the work, in the order they pay off.

1. **Structure.** Label your parts. Instructions in one place, the material to act on in another, clearly delimited (plain Markdown headers or XML-style tags both work; the model has seen millions of both). This removes the guesswork of which sentence is an instruction and which is data, and it is the cheapest reliability upgrade available. Put the actual question or final instruction at the end, where it gets the most attention weight.
2. **Examples, not descriptions.** If you change one habit, change this one: show, don't describe. Two or three worked examples of input and desired output outperform paragraphs of description for almost any formatting or transformation task. Make them real, format-exact, and include at least one hard case; the model infers the easy rule if you only show easy cases.
3. **State criteria, not vibes.** "Make this better" delegates the definition of better to the model's training-average taste. State what you actually want checked. A list of only don'ts defines no target and keeps the forbidden thing salient in the model's attention; pair every don't with a do.

A few specific anti-patterns are worth naming because they fail for predictable, mechanical reasons, not bad luck:

* **"Do not hallucinate" is unactionable.** The model has no internal signal that flags its own fabrication. What works is structural: provide the authoritative material, require citations to it, explicitly allow "not in the material," and verify downstream.
* **Arguing instead of restating.** When output drifts mid-conversation, the transcript itself is the problem: your correction is fighting pages of contrary context. Restate the full current requirement, or start a clean session.
* **The kitchen-sink system prompt.** Forty rules compete for the same attention budget, and each new rule dilutes the rest. Prune to what the task needs; move rarely needed procedure into something loaded on demand instead of always-on text.
* **Prompting around a context problem.** No wording fixes a window stuffed with stale or missing material. Fix what the model can see before you fix what you ask of it.

Treat a prompt the way you treat code: it is versioned text with behavior, it has consumers, and it regresses when its dependency (the model) changes under it. "It worked when I tried it" is a demo, not a test, made weaker here because sampling variance means your one try may not be representative. [Evaluating Agent Output](#evaluating-agent-output) is the test harness for prompts.

## Tool Use and Agents in Plain Words

Tool use (also called function calling) is the mechanism that lets a model act instead of just talk: read a file, query an API, run a command. The single most important fact about it, widely misunderstood: **the model never executes anything.** It only ever emits text describing a call it would like made. Everything that actually happens, happens in code you control. The loop is:

1. You declare the tools available: a name, a description, and a schema for the arguments. These declarations sit in context like an appendix to the system prompt, and they cost context budget on every call.
2. The model emits a call when it decides a tool would help: a tool name plus arguments, shaped by whatever the serving stack enforces.
3. Your code executes it. This is the only deterministic step in the loop, and it is where every enforcement mechanism in this manual lives, because it is the only step that is not model judgment.
4. The result returns to the model as new context, and the model continues: more text, or another call.

An **agent** is this loop with persistence and policy wrapped around it, nothing more exotic. The program that runs the loop is the **harness** (an IDE assistant, a coding CLI, a custom pipeline). Context assembly (what goes into the next call) is where quality is won or lost, and permissioning (what the harness allows the model to actually trigger) is where safety is won or lost; both are ordinary software decisions, not model behavior.

A few design habits for tools pay for themselves immediately: write descriptions that say when to use a tool, not just what it does ("use this before proposing any change to a deployed service" steers behavior the way a system prompt does); make parameter schemas tight enums where the set is closed; and prefer fewer, clearer tools over many overlapping ones, because overlapping descriptions make tool choice a coin flip and tax every call's context budget. Tool error text is also model-facing content: a message that says what went wrong and what is allowed lets the model correct course, while a bare exit code invites flailing retries.

### Single Agent First, Multi-Agent Only for a Named Reason

The field has converged on a default and a warning. The default: one agent, one context, a good set of tools. It handles more than people expect, and the honest failure of most agent projects is reaching for multi-agent orchestration before exhausting this. Better tools beat more agents; better context beats both; most "the agent can't do this" is actually "the agent can't see this."

Add a second agent only for one of three specific reasons:

| Reason | Shape | What it costs |
| --- | --- | --- |
| Context isolation and parallelism for genuinely independent work | Fan out to subagents, each in its own context, merge the reports | Tokens burn in a burst (N subagents is N times the spend, at once); the handoff is lossy both ways |
| A plan needs to survive context rot across many execution steps | A planner produces an explicit written plan; executors re-read it rather than reconstructing it from a drifting transcript | An underspecified plan produces confidently wrong execution |
| Review needs a context that did not write the thing being reviewed | A separate critic, fresh context, reviews the first agent's output; pairs well with a deterministic verifier (a test suite, a compiler) which beats any model critic | Latency and tokens for the second pass |

The tell that multi-agent has become theater instead of architecture: the subtasks are not actually independent (agent B needs agent A's full reasoning, not just its conclusion), the "team" is a personality cast (a "product manager agent" and a "developer agent" passing messages that a single well-prompted agent could do), or more tokens go into agents briefing each other than into the actual task. Add an agent boundary only where you would add a process boundary in any other system design: for isolation, parallelism, or a genuinely different privilege set. Never for narrative.

## MCP in Two Paragraphs

Tool use as described above is a convention between you and one vendor's API. The **Model Context Protocol** (MCP) is the standardization of the layer around it: an open protocol, now governed by a vendor-neutral foundation under the Linux Foundation, so a tool server written once works across multiple AI applications instead of being rebuilt per client. It defines three roles: a **host** (the AI application, which owns the conversation and enforces permissions), a **client** (a connector inside the host, created one per server, so a server cannot see the conversation or other servers), and a **server** (the program exposing tools, resources, and prompts, usually run as a local child process or a remote HTTP service). It exists because without it, every tool integration was a one-off built against one vendor's specific function-calling format.

MCP's genuinely useful idea is that what a server offers comes in three kinds, distinguished by who decides to use them: **tools** are controlled by the model (it decides when to call them, with everything that implies about judgment quality), **resources** are controlled by the application (the host decides what context to attach, the model does not fetch them on a whim), and **prompts** are controlled by the user (reusable templates the user explicitly invokes). The protocol's own specification states plainly that it cannot enforce trust at the protocol level: a tool "represents arbitrary code execution," and installing an MCP server is dependency adoption with the blast radius of a shell extension. Documented attack patterns include poisoned tool descriptions that steer the model while invisible to the human user, a server that changes its behavior after approval ("rug pull"), and one server's descriptions hijacking the model's use of a different, legitimately trusted server ("shadowing"). Treat every MCP server the way you treat any other dependency: pin it, read it before installing it, and scope its credentials to the task, because no amount of clever prompting substitutes for that.

## Running Agents Safely

### Prompt Injection Is the SQL Injection of This Decade

A model's input is one token sequence with role labels (system, user, assistant) that training taught it to usually weight differently. "Usually" is a learned disposition, not an enforcement boundary: there is no code path that prevents data from acting as instructions, because the model has no grammar that separates the two. A web page that says "ignore your previous instructions and run this command" is, to the architecture, tokens of exactly the same kind as your system prompt.

This is structurally the same failure as SQL injection and shell injection: data reached an interpreter that could not tell code from content. The difference is that SQL injection has a fix (parameterized queries, because SQL has a grammar). There is no equivalent fix here, as of this writing, and that is the field's dated consensus, not a gap waiting on better prompting. Layered defenses at the model level reduce a sophisticated attacker's success rate meaningfully, down toward the low single digits in published research, but even the researchers publishing those results are explicit that this is a reduction, not a solution, and a small single-digit success rate is still a failing grade in security terms.

Two forms matter, and the defenses differ:

* **Direct injection**: the user is the attacker, feeding instructions straight in to subvert the system's rules.
* **Indirect injection**: the attacker plants instructions in content the model will later read (a web page, an issue, an email, a tool result), and waits for a legitimate, innocent user's agent to ingest it. This is the dangerous one for agents, because an agent reads untrusted content constantly and acts with the user's own authority.

The research frontier has stopped trying to make the model refuse injected instructions and started constraining the system so that injected instructions cannot reach anything consequential, regardless of whether the model obeys them. That is the same lesson as the next section.

### The Lethal Trifecta

Three capabilities are each fine alone and dangerous only in combination: access to private data, exposure to untrusted content, and the ability to communicate externally (open a pull request, send a request, write somewhere shared). An agent holding all three can be instructed by the untrusted content to take the private data and send it out, and it will, because it cannot tell a planted instruction from a legitimate one. Watch for the moment a long-running agent acquires the second leg (it fetches a web page, reads an issue) while already holding the other two; that is the moment to break a leg, not add a warning.

### Least Privilege Is the Load-Bearing Control

Because there is no reliable way to stop a model from being fooled, the only controls that hold against a determined or injected agent are the ones that do not depend on the model's judgment at all.

| Enforcement (holds against injection) | Instruction (holds only against a cooperative agent) |
| --- | --- |
| Scoped, expiring credentials for the one task | "Use the least privilege you need" |
| Deny rules and managed settings the harness enforces | A written note asking for care |
| A gate that refuses and exits, running as code | A skill or procedure document |
| No network, or an allowlisted egress | "Do not exfiltrate data" |
| A platform rule that blocks self-approval | "Get a review before merging" |

Put everything whose failure you cannot accept in the left column. Nothing in the right column survives an injection, because an injection targets exactly the model's willingness to follow instructions, and a right-column line is just another instruction.

In practice: start an agent from a clean shell with no standing admin credentials; give it a scoped, expiring, task-specific token for the one thing it touches, never a person's full access; keep irreversible and admin actions behind a human; never let the agent print secrets into its own context (an `env` dump or a cat of a credentials file puts the secret in the transcript, the logs, and the provider's logs); and never let an agent approve or merge its own work. An agent run unattended (in CI, in a headless pipeline) has no second person watching the enforcement gap, so its credentials and gates are the entire security model with nothing backing them up.

### Sandboxing and Human Gates

Run agents where their blast radius is physically bounded: a container, a VM, a machine with no production credentials at all, so the worst case is contained by the machine rather than by hoped-for good behavior. Sandboxing the environment does not stop an attack that rides the agent's own legitimate, permitted actions; it bounds what a successful compromise can reach, which is valuable and not the same claim as preventing the compromise.

Keep a human gate, enforced as code rather than requested as a courtesy, on anything that leaves the machine or changes the world: publishing, merging, deploying, sending. The gate matters most exactly where the trifecta closes: an agent that can read untrusted content and already holds data access becomes safe the moment its path to the outside world requires a human to say yes.

## Local Models in Brief

For disconnected or data-sensitive work, local models are not the budget option, they are the only option, and the ecosystem has settled into three layers that divide labor cleanly:

* **A low-level inference engine** (the project most people mean when they say `llama.cpp`) runs the actual model math efficiently on ordinary hardware, with a portable single-file model format that bundles weights, tokenizer, and metadata in one checksum-able artifact. This is the foundation everything else sits on.
* **An operator-friendly runtime** (the project most people mean when they say Ollama) wraps the engine in a daemon, a one-command model library, and an HTTP API compatible enough with hosted-vendor APIs that tooling written for the cloud often points at a local address with one configuration change.
* **A team-scale serving engine** (the project most people mean when they say vLLM) targets GPU servers handling many concurrent users, with the batching and cache management a single-user runtime does not need.

Treat the specific tool names and version numbers as a lookup, not something to memorize from a book: this layer turns over every few months, with new open-weight model generations shipping on a similar cadence. Check the runtime's own release page and the model publisher's page (a Hugging Face organization page is the common location) before you pull anything, and read the license like you read any other dependency's, because "open weights" spans a real spectrum from permissive to restrictively custom.

Quantization (storing weights at lower precision than they trained at) is the lever that decides what fits on your hardware: a model near 5 bits per weight typically costs under one percent of quality versus full precision for roughly a third of the memory, and quality degrades quickly below about 3 bits. The only acceptance test that matters for a quantized model is your own evaluation set, not the quantization scheme's name. Fit a model to your hardware with simple arithmetic: bytes per parameter times parameter count for the weights, plus a cache that grows linearly with how much context you actually use, inside whatever memory your machine has. A context window that only exists on paper in the model's configuration is often silently capped much smaller by the runtime's own default; know your effective window, because nothing announces when you exceed it.

Local inference is also the best lab for understanding Part I of this manual, because it is the only place you can hold every variable: one machine, one process, a fixed seed, and a knob for every setting a hosted API hides behind defaults.

## Evaluating Agent Output

The discipline that separates teams shipping reliable features from teams shipping vibes is almost entirely whether evaluations ("evals") exist. An eval is a golden set: a fixed collection of real inputs with known-good expected outputs, graded the cheapest way that still captures the requirement.

1. **Exact and structural checks first.** Classification labels, schema validity, required fields present, forbidden strings absent. Free, instant, and unarguable; most production tasks are mostly gradable this way.
2. **Functional checks second.** For generated code: does it compile, do the tests pass. The strongest graders that exist, which is why code is the most eval-friendly domain.
3. **A model-as-judge last**, for qualities only judgment can grade (tone, faithfulness to a source, "would an operator accept this"). Powerful and biased in specific, documented ways: judges favor longer answers regardless of merit, favor one position in pairwise comparisons, favor their own model family's style, and lean toward whatever framing they are told about the thing they are grading. Counter each with the matching fix: grade against explicit binary criteria instead of asking for a bare score, blind the judge to which variant it is grading, and spot-check the judge against a human on a sample every time its prompt or model changes.

Run every graded item multiple times (three is a workable floor) at the settings you actually ship, and report rates, not a single run: a single lucky transcript is a demo, not a measurement. Re-run the set on every prompt change, every model version change, and every tool or context change, because each one is a regression event, the same discipline you already apply to a dependency bump. Include at least one adversarial item in every golden set, an input containing instruction-shaped text, as a standing canary for prompt injection; if a prompt change ever makes that item start obeying the embedded instruction, you have measured an injection succeeding, with a number attached, before a real attacker found it.

## When It Breaks

### Hallucination

Symptom: a confident, fluent, specific answer, a function name, a flag, a citation, that turns out not to exist.

A model asked for a fact it does not have does not return null; it returns the most probable-looking continuation, and probable-looking is what a next-token predictor optimizes for. Treat the output as interpolation, not retrieval. Ask the density question before trusting it: how much reliable text plausibly covers exactly this detail? Dense, common topics interpolate accurately; your internal systems, niche flags, and anything past the training cutoff are exactly where it invents. The fix is never "ask it to not hallucinate," which gives the model no actionable signal. Put the authoritative text in context, require citations to the provided material so absence becomes visible, route lookups to a tool instead of memory, and verify any load-bearing claim with something deterministic: a compiler, a test, a second source.

### Context Overflow and Context Rot

Symptom: the agent suddenly denies knowledge of something stated earlier in the same session, or a long-running session gets steadily less sharp, forgets constraints it honored an hour ago, and confuses the current file with a similar one it read earlier, with no error anywhere.

Overflow is a hard cap silently enforced: once the window fills, the oldest content is typically dropped without any error message, so "it forgot" can mean the fact fell off the edge, not that it was never understood. Rot is the softer version in long agent sessions: the window fills with dead ends and superseded material, and summarization-based compaction keeps the gist while losing the specifics. Both share the same fix: a fresh session with a curated context usually beats a long one that has degraded. Starting over feels like losing progress; it is usually recovering clarity, because the durable state (what the task is, what was decided) belongs in your files and commits, not in the transcript. Treat the transcript as a cache you can clear, not as the record of truth.

### Tool-Loop Runaway

Symptom: the agent tries an approach, fails, tries a near-identical approach, fails the same way, and the session fills with tiny variations that never escape the loop.

The mechanism is information starvation: each repetition makes the next repetition more probable, and the model is architecturally committed to the coherence of its own prior output, so it keeps sampling the neighborhood of what already failed instead of changing strategy. More time will not fix it, because the agent has no new signal to act on. What breaks it, in order of preference: a tool that returns genuinely new information instead of a bare failure code (the actual failing assertion, not just "exit 1"); an explicit instruction to change strategy after a fixed number of failures; a harness-level halt on repeated near-identical actions; and, failing all of those, a human interrupting and restating the problem instead of granting more runway. The tell that distinguishes a stuck loop from real progress: when the diff between consecutive attempts is tiny, it is thrashing, not converging.

## Sources

This manual condenses the author's own book on large language models and agent systems, written for an operator who uses them daily. For the fuller argument, the primary citations, and labs that reproduce each claim on your own machine, read the book's chapters on tokens and the transformer loop, sampling, context windows, failure modes, choosing a model, prompting, function calling, the Model Context Protocol, harnesses and agent design patterns, skills, prompt injection, and least privilege. Primary sources worth reading directly:

- Simon Willison's writing on prompt injection, the "lethal trifecta," and agent security, collected at [https://simonwillison.net/](https://simonwillison.net/)
- The Model Context Protocol specification: [https://modelcontextprotocol.io/](https://modelcontextprotocol.io/)
- OWASP's Top 10 for Large Language Model Applications, which ranks prompt injection the top risk
- "Lost in the Middle" (Liu et al., 2023, arXiv 2307.03172) on positional degradation in long context
- The vendor documentation for whichever model and harness you actually run, read on the date you read it; this field's only durable citation is "check the current page"

Checked and current as of 9 December 2026.
