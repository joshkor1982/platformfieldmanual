---
title: "LLMs and Agents Field Manual"
description: "How a language model works, choosing and pinning one by evaluation, prompting, tool use and the Model Context Protocol, and running agents safely against prompt injection."
sidebar:
  label: "LLMs and Agents"
  order: 100
---

Download the [LLMs and Agents PDF](/field-manuals/llms_agents.pdf) for offline use, the [EPUB](/field-manuals/epub/llms_agents.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#llms-and-agents-field-manual).

## About This Manual

This manual covers working with large language models (LLMs) and the agents built on them: how a model produces text, how to choose and pin a model by evaluation, how to write prompts, how tool use and the Model Context Protocol (MCP) work, how to run agents without handing them more power than you can afford to lose, how to run models locally and deploy that server with Helm or Docker Compose, and how to evaluate their output. It does not teach one vendor's API or SDK, and it does not cover training or fine-tuning models. It is for a platform engineer who uses coding agents or builds features on hosted models. You should know how a [CI pipeline](/docs/pipelines/) works and how your team handles [secrets](/docs/secrets/).

Provider documentation, the MCP specification and the OWASP list were checked on 2026-12-09. Model names, prices and limits change every few months, so this manual teaches the mechanics and points you to the page to check for the current names. It describes MCP specification revision 2026-07-28, which runs over JSON-RPC 2.0, and the OWASP Top 10 for LLM Applications 2026 (published 2026-08-04). The Deploy a Local Model Server section pins the [`otwld/ollama` chart](https://artifacthub.io/packages/helm/ollama-helm/ollama) version 1.97.0 (Ollama 0.40.22) and the [`vllm-production-stack/vllm-stack` chart](https://artifacthub.io/packages/helm/vllm-production-stack/vllm-stack) version 0.1.14 with the official `vllm/vllm-openai:v0.35.0` image, checked against those charts and the Ollama and vLLM release pages on 2026-12-12.

## What an LLM Is

A large language model is a function that takes a sequence of tokens and returns a probability distribution over which token comes next. A token is a chunk of text, usually a word fragment with a leading space attached, produced by a fixed vocabulary lookup; the model never sees letters, only integer token IDs. The context window is the hard cap on how many tokens, input and output combined, fit into one call. Sampling is the step that picks one actual token from the model's probability distribution, and the model repeats that step until the answer is done.

For example, given the tokens for "The capital of France is", the model assigns a high probability to the token " Paris" and lower probabilities to thousands of others. Sampling picks " Paris", appends it, and asks the model for the next token again.

That is the whole machine. Three consequences follow, and most operator confusion traces back to one of them:

- **The model has no memory between calls.** The weights are frozen, and nothing you say is learned. A "conversation" is built by replaying the entire transcript on every call. When a model forgets an instruction, the instruction either fell out of the replayed context or lost a competition for attention inside it. Debug it the way you debug any stateless service: inspect the actual request, not what you assume the model knew.
- **Character-level questions are below the model's resolution.** Counting letters, reversing a string and exact digit arithmetic all depend on characters the model never sees, so it answers them by learned association, not by counting. Route anything that must be exactly right to a tool that computes.
- **The same prompt can give two different answers.** Sampling is random by design. Temperature (how flat the probability distribution is made before sampling) and top-p (sampling only from the most probable tokens that together reach probability p) shape that randomness, and temperature 0 approximates always taking the most probable token. Even that is not fully reproducible on hosted infrastructure, because floating-point results depend on how your request is batched with other people's. Some current hosted models no longer accept sampling parameters at all: Claude Opus 5.5, for example, returns an error for `temperature`, `top_p` and `top_k`, and Anthropic's migration guide notes that `temperature = 0` never guaranteed identical outputs. Local, single-request inference with a fixed seed is the setup most likely to reproduce token for token.

### Context Windows: A Budget, Not a Warehouse

A bigger context window does not mean you can stop choosing what goes in. Three well-replicated effects degrade quality long before the window is full:

- **Position matters.** Models use information at the beginning and the end of the context most reliably; a fact buried in the middle of a long input is retrieved less reliably than the same fact at an edge (the "Lost in the Middle" result).
- **Retrieval is easier than reasoning.** Vendors advertise "needle in a haystack" scores, which test finding one planted sentence in a huge context. Combining many scattered facts, or noticing a contradiction between two distant passages, is measurably harder and degrades sooner.
- **Distraction is real.** Every token competes for attention. Irrelevant or superseded material does not sit neutrally; it pulls answers toward itself.

Put instructions and task framing at the start, the actual question at the end, and select or summarize what goes in the middle instead of pasting everything that might be relevant. Twenty relevant lines of a log beat the whole log. When a task needs more high-signal material than one window holds, split the task, not the paste.

## Choosing a Model by Evaluation, Not Vibes

Model selection often gets argued from leaderboards, release-day benchmarks and a thread about which model "feels smarter". None of that is a method. Choose a model the way you choose any component: define the requirement, test candidates against your own acceptance criteria, pick the cheapest one that passes, and pin the version.

### The Tiers That Exist

Names change every few months; the tier structure has stayed stable.

| Tier | What It Is | Typical Use |
| --- | --- | --- |
| Frontier reasoning | The top of a vendor's line, usually with extended multi-step reasoning ("thinking") | Hardest multi-step work; highest price and latency |
| Mid-tier workhorse | Near-frontier quality at a fraction of the price | Most production work |
| Small and fast | Much cheaper and faster again | Classification, extraction, routing, high-volume subagent work |
| Local | Open-weight models on your own hardware | Disconnected work, data that must never leave the building, or tasks small enough to need no vendor |

Check hard constraints before any quality argument starts: context window size, modality (does the task need to read an image or audio), and data boundary (can this data leave the building). They remove candidates before quality gets a vote.

### Why Public Benchmarks Mislead

Benchmark scores are real numbers that do not mean what the marketing implies. Training data includes text about the benchmarks themselves, so part of a score can be recall rather than capability. Every lab also optimizes toward the public suites, because releases are judged on them, which wears the suites down as a measure of anything else. And a competition-math score tells you nothing about whether a model follows your output format or holds up over a two-hour agent session. Benchmarks remain good for coarse tier placement, for showing that a model can do something at all, and for watching a model family move over time. Use them to shortlist, never to accept.

### The Method

Run this method on every candidate. It is an acceptance test, and the [Testing manual](/docs/testing/) covers the discipline behind it.

1. Write the task down as an input-output contract, like an interface.
2. Collect ten to fifty real examples with known-good expected outputs. Real examples beat synthetic ones; failures you have seen beat imagined ones.
3. Define the pass bar before testing: "9 of 10 exact match, zero format violations", not "looks good".
4. Run the candidates from the cheapest tier up, at the settings you will ship, several runs per example.
5. Take the first tier that passes. Record scores for every tier you tested, and keep the examples; they are now your regression suite.

Two adjustments save more money than any leaderboard. A task where a miss is expensive and nobody re-checks the output (a security review) deserves a tier above its apparent difficulty. A task you verify mechanically anyway (code that must compile and pass tests) can run a tier below, because the verifier catches the shortfall. Spend model quality where verification is weak.

### Pin the Exact Model ID

Treat a model version change like a base-image change. Each provider publishes a model identifier for every release and a deprecation schedule, and each handles moving names differently:

| Provider | How Versions Work | Where to Check |
| --- | --- | --- |
| Anthropic | Every Claude model ID is a pinned snapshot, including the dateless IDs used since the 4.6 generation. For older models, an alias pointed to a dated ID and could move. | Models overview and model deprecations pages at platform.claude.com |
| OpenAI | Its prompting guide recommends pinning production applications to specific model snapshots and building evaluations that measure prompt behavior. | Models and deprecations pages at developers.openai.com |
| Google Gemini | Stable model codes stay fixed; preview models can be deprecated with two weeks' notice; a `-latest` alias is hot-swapped with every new release. The documentation says most production apps should use a specific stable model. | Models page in the Gemini API documentation |

Pin exact IDs in anything that matters. Re-run your evaluation set on every change, including upgrades, because "newer" and "better at your task" are different claims. Keep the old version reachable during the trial so a regression has a rollback, and put each model's retirement date on a calendar.

## Prompting That Works

With the model chosen, the next lever is the prompt. Strip the folklore and a prompt is an interface specification: the contract for a stateless function call whose implementation you cannot read and whose behavior you steer through its input. Three things do almost all of the work, in the order they pay off:

1. **Structure.** Label your parts. Put instructions in one place and the material to act on in another, clearly delimited; Markdown headers and XML-style tags both work. This removes the guesswork about which sentence is an instruction and which is data, and it is the cheapest reliability upgrade available. Put the actual question or final instruction at the end.
2. **Examples, not descriptions.** Two or three worked examples of input and desired output outperform paragraphs of description for almost any formatting or transformation task. Make them real and format-exact, and include at least one hard case; if you only show easy cases, the model infers the easy rule.
3. **Criteria, not vibes.** "Make this better" hands the definition of better to the model's average taste. State what you want checked. A list of only don'ts defines no target and keeps the forbidden thing in view; pair every don't with a do.

A few anti-patterns fail for mechanical reasons, not bad luck:

- **"Do not hallucinate" is unactionable.** The model has no internal signal that flags its own fabrication. Provide the authoritative material, require citations to it, explicitly allow "not in the material", and verify downstream.
- **Arguing instead of restating.** When output drifts mid-conversation, your correction is fighting pages of contrary context. Restate the full current requirement, or start a clean session.
- **The kitchen-sink system prompt.** The system prompt is the standing instruction block sent before the conversation. Forty rules compete for the same attention, and each new rule dilutes the rest. Prune to what the task needs, and load rarely needed procedure on demand.
- **Prompting around a context problem.** No wording fixes a window stuffed with stale or missing material. Fix what the model can see before you fix what you ask of it.

Treat a prompt like code: it is versioned text with behavior, it has consumers, and it regresses when its dependency (the model) changes. "It worked when I tried it" is a demo, not a test, and sampling variance makes one try even less representative. [Evaluating Agent Output](#evaluating-agent-output) is the test harness for prompts.

## Tool Use and Agents in Plain Words

Prompting shapes what a model says; tool use lets it act. Tool use, also called function calling, is the mechanism that lets a model read a file, query an API or run a command. The most important fact about it: **the model never executes anything.** It only emits text describing a call it would like made. Everything that happens, happens in code you control. The loop is:

1. You declare the available tools: a name, a description and a JSON schema for the arguments. These declarations sit in context like an appendix to the system prompt, and they cost context on every call.
2. The model emits a call when it decides a tool would help: a tool name plus arguments.
3. Your code executes the call. This is the only deterministic step in the loop, and it is where every enforcement mechanism in this manual lives, because it is the only step that is not model judgment.
4. The result returns to the model as new context, and the model continues with more text or another call.

An **agent** is this loop with persistence and policy wrapped around it. The program that runs the loop is the **harness**: an IDE assistant, a coding CLI or a custom pipeline. Context assembly, deciding what goes into the next call, is where quality is won or lost. Permissioning, deciding what the harness lets the model trigger, is where safety is won or lost. Both are ordinary software decisions.

A few design habits for tools pay for themselves at once. Write descriptions that say when to use a tool, not only what it does ("use this before proposing any change to a deployed service"). Make parameter schemas tight enums where the set of values is closed. Prefer fewer, clearer tools over many overlapping ones, because overlapping descriptions make tool choice a coin flip. Tool error text is model-facing content: a message that says what went wrong and what is allowed lets the model correct course, while a bare exit code invites flailing retries.

### Single Agent First, Multi-Agent Only for a Named Reason

The default is one agent, one context and a good set of tools. It handles more than people expect, and many agent projects fail by reaching for multi-agent orchestration before exhausting it. Better tools beat more agents, better context beats both, and most "the agent can't do this" is "the agent can't see this".

Add a second agent only for one of three reasons:

| Reason | Shape | What It Costs |
| --- | --- | --- |
| Context isolation and parallelism for independent work | Fan out to subagents, each in its own context, and merge their reports | Tokens burn in a burst (N subagents cost N times as much, at once); the handoff loses detail both ways |
| A plan must survive many execution steps | A planner writes an explicit plan; executors re-read it rather than reconstructing it from a drifting transcript | An underspecified plan produces confidently wrong execution |
| Review needs a context that did not write the work | A separate critic in a fresh context reviews the first agent's output, ideally beside a deterministic verifier (a test suite, a compiler), which beats any model critic | Latency and tokens for the second pass |

Multi-agent has become theater when the subtasks are not independent (agent B needs agent A's full reasoning, not its conclusion), when the "team" is a cast of personalities passing messages one well-prompted agent could handle, or when more tokens go into agents briefing each other than into the task. Add an agent boundary only where you would add a process boundary in any other design: for isolation, parallelism or a different privilege set.

## The Model Context Protocol

Tool use as described above is a convention between you and one vendor's API. The **Model Context Protocol** (MCP) standardizes the layer around it, so a tool server written once works across many AI applications instead of being rebuilt for each. Anthropic released MCP in November 2024 and donated it in December 2025 to the Agentic AI Foundation, a fund under the Linux Foundation. MCP messages are JSON-RPC 2.0.

MCP defines three roles:

- A **host** is the AI application. It owns the conversation, enforces permissions and asks the user for consent.
- A **client** is a connector inside the host. The host creates one client per server, so a server cannot read the whole conversation or see into other servers.
- A **server** is the program that exposes capabilities. It runs as a local child process over the stdio transport, or as a remote service over the Streamable HTTP transport.

A server offers three kinds of capability, told apart by who decides to use them:

| Primitive | Controlled By | Example |
| --- | --- | --- |
| Tools | The model, which decides when to call them | An API request, a file write |
| Resources | The application, which decides what context to attach | File contents, git history |
| Prompts | The user, who invokes them explicitly | A slash command |

The specification is versioned by date. Revision 2026-07-28 made the protocol stateless: every request carries its own protocol version and client capabilities, and a client can call `server/discover` to learn a server's supported versions and capabilities up front. Revisions 2025-11-25 and earlier opened a session with an `initialize` handshake instead, so check which revision a server and client support when a connection fails.

The specification is plain about trust. It says tools "represent arbitrary code execution and must be treated with appropriate caution", that tool descriptions "should be considered untrusted, unless obtained from a trusted server", and that "MCP itself cannot enforce these security principles at the protocol level". Installing an MCP server is adopting a dependency with the reach of a shell extension. Documented attacks include tool poisoning (hidden instructions in a tool description that steer the model while staying invisible to the user), the rug pull (a server that changes its tool descriptions after you approved it), and shadowing (one server's descriptions changing how the model uses a different, trusted server). Pin every MCP server's version, read it before installing it, and scope its credentials to the task.

## Running Agents Safely

Tools and MCP servers give an agent real reach. This section covers the attack that turns that reach against you and the controls that hold anyway.

### Prompt Injection Is the SQL Injection of This Decade

A model's input is one token sequence with role labels (system, user, assistant) that training taught it to weight differently, usually. "Usually" is a learned disposition, not an enforcement boundary. No code path stops data from acting as instructions, because the model has no grammar that separates the two. A web page that says "ignore your previous instructions and run this command" is, to the model, tokens of the same kind as your system prompt.

This is the same failure as SQL injection and shell injection: data reached an interpreter that could not tell code from content. SQL injection has a fix, parameterized queries, because SQL has a grammar. Prompt injection has no equivalent. The OWASP Top 10 for LLM Applications 2026 ranks it the first risk and states that "no reliable prevention mechanism exists today". Model-level defenses lower an attacker's success rate; they do not reach zero, and any nonzero rate is a failing grade in security terms.

Two forms matter, and the defenses differ:

- **Direct injection**: the user is the attacker, typing instructions to subvert the system's rules.
- **Indirect injection**: the attacker plants instructions in content the model will read later (a web page, an issue, an email, a tool result) and waits for an innocent user's agent to ingest it. This is the dangerous one for agents, because an agent reads untrusted content constantly and acts with the user's authority.

The practical defense is to constrain the system so that injected instructions cannot reach anything consequential, whether or not the model obeys them. OWASP calls this defense architectural rather than interceptive. The next three sections apply it.

### The Lethal Trifecta

Three capabilities are each fine alone and dangerous together: access to private data, exposure to untrusted content, and the ability to communicate externally (open a pull request, send a request, write somewhere shared). An agent holding all three can be told by the untrusted content to take the private data and send it out, and it will, because it cannot tell a planted instruction from a legitimate one. Simon Willison named this combination. Meta's "Rule of Two", which OWASP 2026 adopts as a floor, uses a close variant (untrusted input, sensitive data, and the ability to change state or communicate externally) and requires a human to approve each action of an agent that holds all three. Watch for the moment a long-running agent gains the second leg (it fetches a web page, reads an issue) while already holding the other two. That is the moment to remove a leg, not to add a warning.

### Least Privilege Is the Load-Bearing Control

Because nothing reliably stops a model from being fooled, the only controls that hold against an injected agent are the ones that do not depend on the model's judgment.

| Enforcement (Holds Against Injection) | Instruction (Holds Only Against a Cooperative Agent) |
| --- | --- |
| Scoped, expiring credentials for the one task | "Use the least privilege you need" |
| Deny rules and managed settings the harness enforces | A written note asking for care |
| A gate that runs as code, refuses and exits | A procedure document the agent is asked to follow |
| No network, or allowlisted egress | "Do not exfiltrate data" |
| A platform rule that blocks self-approval | "Get a review before merging" |

Put everything whose failure you cannot accept in the left column. Nothing in the right column survives an injection, because an injection targets the model's willingness to follow instructions, and a right-column line is another instruction.

In practice: start an agent from a clean shell with no standing admin credentials. Give it a scoped, expiring, task-specific token for the one thing it touches, never a person's full access. Keep irreversible and admin actions behind a human. Never let the agent print secrets into its own context; an `env` dump or a `cat` of a credentials file puts the secret in the transcript, the logs and the provider's logs. Never let an agent approve or merge its own work. An agent run unattended, in CI or a headless pipeline, has nobody watching, so its credentials and gates are the entire security model.

### Sandboxing and Human Gates

Run agents where their blast radius is physically bounded: a container, a VM or a machine with no production credentials, so the worst case is contained by the machine rather than by hoped-for good behavior. A sandbox does not stop an attack that rides the agent's own permitted actions; it bounds what a successful compromise can reach.

Keep a human gate, enforced as code rather than requested as a courtesy, on anything that leaves the machine or changes the world: publishing, merging, deploying, sending. The gate matters most where the trifecta closes. An agent that reads untrusted content and holds data access becomes safe the moment its path to the outside world requires a human to say yes. Show the reviewer the exact action, not a summary, so the approval means something.

## Local Models in Brief

Everything so far applies to hosted models. For disconnected or data-sensitive work, local models are not the budget option, they are the only option. The local stack has settled into three layers:

- **An inference engine**, such as llama.cpp, runs the model math efficiently on ordinary hardware. It uses GGUF, a single-file model format that holds the weights, tokenizer and metadata in one artifact you can checksum and copy across an air gap.
- **An operator-friendly runtime**, such as Ollama, wraps an engine in a daemon, a one-command model library and an HTTP API. Ollama serves an OpenAI-compatible API under `/v1/`, so tooling written for a hosted API often works against a local address with one configuration change.
- **A serving engine for teams**, such as vLLM, targets GPU servers handling many concurrent users, with the batching and cache management a single-user runtime does not need.

Treat specific tool versions and model names as a lookup, because this layer turns over every few months. Check the runtime's own release page and the model publisher's page before you pull anything, and read the license, because "open weights" spans everything from permissive licenses to restrictive custom ones.

Quantization, storing weights at lower precision than they were trained at, decides what fits on your hardware. Size a model with arithmetic: bytes per parameter times parameter count for the weights, plus a cache that grows with the context you use. A 4-bit or 5-bit quantization needs roughly a quarter to a third of the memory of 16-bit weights. Quality loss grows as the bit count drops, so the only acceptance test that matters for a quantized model is your own evaluation set.

Know your effective context window. A runtime often caps it below what the model supports. Ollama, for example, defaults to a 4K-token context on machines with under 24 GiB of VRAM, larger on bigger GPUs, and you raise it with the `OLLAMA_CONTEXT_LENGTH` environment variable. Nothing announces when your input exceeds the cap; check the allocated context with `ollama ps`.

Local inference is also the best lab for the ideas in [What an LLM Is](#what-an-llm-is), because it is the only place you control every variable: one machine, one process, a fixed seed, and a setting for everything a hosted API hides behind defaults.

## Deploy a Local Model Server

The rest of this manual applies equally to a hosted API and a local model; this section is about getting Ollama or vLLM running so you have something to point a client at. Both are services, so they take Helm, Kubernetes manifests or Docker Compose like any other service; which one fits depends on whether you need a GPU server for many users (vLLM) or a single-host runtime for development and disconnected work (Ollama).

### Ollama

**On Kubernetes with Helm.**

No chart ships from the Ollama project itself. The de facto standard is the community chart maintained by OTWLD, [`otwld/ollama` on Artifact Hub](https://artifacthub.io/packages/helm/ollama-helm/ollama); say so plainly when you adopt it, since nobody at Ollama is responsible for its upkeep. Add the repository:

```console
$ helm repo add otwld https://helm.otwld.com/
```

Fetch the current index:

```console
$ helm repo update
```

Save the settings you actually change: a GPU for real model sizes, persistent storage so pulled models survive a pod restart, and the models to pull at startup:

```yaml
# values.yaml
ollama:
  gpu:
    enabled: true          # false runs on CPU only, much slower for anything but tiny models
    type: 'nvidia'
    number: 1
  models:
    pull:
      - llama3.2

persistentVolume:
  enabled: true
  size: 50Gi
```

Install chart version 1.97.0, which pins Ollama app version 0.40.22, the current stable release:

```console
$ helm upgrade --install ollama otwld/ollama --version 1.97.0 --namespace ollama --create-namespace -f values.yaml
```

Confirm the pod is running:

```console
$ kubectl -n ollama get pods
```

**With Docker Compose.**

For a single host or a laptop, run the official image directly, with a named volume so pulled models survive a container restart:

```yaml
# compose.yaml
services:
  ollama:
    image: ollama/ollama:0.40.22
    volumes:
      - ollama-data:/root/.ollama
    ports:
      - "11434:11434"
    healthcheck:
      test: ["CMD", "ollama", "list"]
      interval: 30s
      timeout: 10s
      retries: 3
    restart: unless-stopped

volumes:
  ollama-data:
```

GPU acceleration under Compose needs the host's NVIDIA Container Toolkit and a `deploy.resources.reservations.devices` block, which the [Ollama Docker image documentation](https://hub.docker.com/r/ollama/ollama) covers; the CPU-only service above is enough to prove the API answers.

Start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Confirm the OpenAI-compatible API answers:

```console
$ curl -s http://localhost:11434/v1/models
```

Kubernetes manifests do not apply here: the community chart already codifies the probes, the model-pull init logic and the GPU resource claims a hand-written Deployment would otherwise reimplement, so there is nothing a plain manifest does better.

### vLLM

**On Kubernetes with Helm.**

vLLM's own project publishes the Helm chart, [`vllm-production-stack/vllm-stack` on Artifact Hub](https://artifacthub.io/packages/helm/vllm-production-stack/vllm-stack), under its production-stack repository. It is the only supported way to run it on Kubernetes; there is no plain-manifest path, because the chart's router and KV-cache coordination between replicas have no simpler equivalent. Add the repository:

```console
$ helm repo add vllm https://vllm-project.github.io/production-stack
```

Fetch the current index:

```console
$ helm repo update
```

The chart's default `modelSpec` example pulls a third-party image tagged `latest`; override both to the project's own image and a pinned version before you rely on it:

```yaml
# values.yaml
servingEngineSpec:
  modelSpec:
    - name: "llama3"
      repository: "vllm/vllm-openai"
      tag: "v0.35.0"
      modelURL: "meta-llama/Llama-3.1-8B-Instruct"
      replicaCount: 1
      requestCPU: 4
      requestMemory: "16Gi"
      requestGPU: 1
      pvcStorage: "50Gi"
```

Install chart version 0.1.14:

```console
$ helm upgrade --install vllm vllm/vllm-stack --version 0.1.14 --namespace vllm --create-namespace -f values.yaml
```

Confirm the pods are running:

```console
$ kubectl -n vllm get pods
```

**With Docker Compose.**

For a single GPU host, run the official image directly, with a named volume for the Hugging Face model cache so a restart does not re-download the model:

```yaml
# compose.yaml
services:
  vllm:
    image: vllm/vllm-openai:v0.35.0
    volumes:
      - vllm-cache:/root/.cache/huggingface
    ports:
      - "8000:8000"
    command:
      - --model
      - meta-llama/Llama-3.1-8B-Instruct
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
    restart: unless-stopped

volumes:
  vllm-cache:
```

This also needs the host's NVIDIA Container Toolkit and a GPU reservation in the service, the same requirement as Ollama above.

Start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Confirm the OpenAI-compatible API answers:

```console
$ curl -s http://localhost:8000/v1/models
```

These are a lab starting point. For a team-facing deployment, size GPU memory from the model's real weight and KV-cache footprint rather than guessing, put the model weights on fast local storage, and keep any API key the service requires out of `values.yaml` and `compose.yaml`; [the Secrets manual](/docs/secrets/) covers where that belongs.

## Evaluating Agent Output

Every earlier section ends in the same advice: measure. An evaluation ("eval") is a golden set, a fixed collection of real inputs with known-good expected outputs, graded the cheapest way that still captures the requirement. Teams that ship reliable LLM features have evals; teams that ship by impression do not.

1. **Exact and structural checks first.** Classification labels, schema validity, required fields present, forbidden strings absent. They are free, instant and unarguable, and most production tasks are mostly gradable this way.
2. **Functional checks second.** For generated code: does it compile, do the tests pass. These are the strongest graders there are, which is why code is the most eval-friendly domain.
3. **A model as judge last**, for qualities only judgment can grade (tone, faithfulness to a source, "would an operator accept this"). Model judges have documented biases: they favor longer answers, favor one position in pairwise comparisons, favor their own model family's style, and lean toward whatever framing they are given. Counter each one: grade against explicit pass-or-fail criteria instead of asking for a bare score, hide which variant the judge is grading, and spot-check the judge against a human on a sample every time its prompt or model changes.

Run every graded item several times (three is a workable floor) at the settings you ship, and report rates, not a single run. Re-run the set on every prompt change, model version change, and tool or context change, because each one is a regression event, the same as a dependency bump. Treat an item that passes some runs and fails others the way the [Testing manual](/docs/testing/) treats a flaky test: as a signal to investigate, not noise to retry away. Include at least one adversarial item in every golden set, an input containing instruction-shaped text, as a standing canary for prompt injection. If a prompt change ever makes that item obey the embedded instruction, you have measured an injection succeeding before a real attacker found it.

## When It Breaks

LLM systems fail in a few recognizable ways. Each entry starts from what you see.

### The Model Invents a Function, Flag or Citation

Symptom: a confident, fluent, specific answer (a function name, a command flag, a citation) that turns out not to exist.

A model asked for a fact it does not have does not return null; it returns the most probable-looking continuation. Treat the output as interpolation, not retrieval. Ask how much reliable text plausibly covers exactly this detail: dense, common topics interpolate accurately, while your internal systems, niche flags and anything after the model's training cutoff are where it invents. Asking it not to hallucinate gives it no actionable signal. Put the authoritative text in context, require citations to that material so a gap becomes visible, route lookups to a tool instead of memory, and verify any load-bearing claim with something deterministic: a compiler, a test, a second source.

### The Agent Forgets What It Was Told Earlier

Symptom: the agent denies knowledge of something stated earlier in the session, or a long session grows less sharp, drops constraints it honored an hour ago, and confuses the current file with a similar one, with no error anywhere.

Overflow is the hard cap: once the window fills, the harness drops or compacts the oldest content, often without an error, so "it forgot" can mean the fact fell off the edge. Context rot is the softer version: the window fills with dead ends and superseded material, and summarization keeps the gist while losing the specifics. The fix for both is a fresh session with a curated context. Starting over feels like losing progress; it usually recovers clarity, because the durable state (what the task is, what was decided) belongs in your files and commits, not in the transcript. Treat the transcript as a cache you can clear.

### The Agent Repeats the Same Failing Approach

Symptom: the agent tries an approach, fails, tries a near-identical approach, fails the same way, and the session fills with small variations that never escape the loop.

Each repetition makes the next more probable, and the model keeps sampling the neighborhood of what already failed instead of changing strategy. More time will not fix it, because the agent has no new information to act on. In order of preference: make the tool return new information instead of a bare failure code (the failing assertion, not "exit 1"); instruct the agent to change strategy after a fixed number of failures; add a harness-level halt on repeated near-identical actions; and, failing those, interrupt and restate the problem instead of granting more runway. When the difference between consecutive attempts is tiny, the agent is thrashing, not converging.

### A Local Model Server Pod Stays Pending

Symptom: `kubectl get pods` shows the Ollama or vLLM pod stuck `Pending` after `helm upgrade --install`.

Cause, almost always: the chart requested a GPU (`ollama.gpu.enabled` or a model's `requestGPU`) and no node advertises one, or the node pool has fewer GPUs free than requested. Check what the scheduler could not satisfy:

```console
$ kubectl describe pod -l app.kubernetes.io/name=ollama
```

Confirm a GPU-enabled node pool exists and reports the resource (`nvidia.com/gpu` by default) with `kubectl describe node <node>`, or set `ollama.gpu.enabled: false` for a CPU-only lab instance; vLLM has no CPU-only path, since the serving engine's whole purpose is GPU batching.

### Requests Fail or Output Shifts After a Model Change

Symptom: after switching to a newer model, requests return HTTP 400 errors, or the output format and quality drift with no code change on your side.

The likely causes, in order: the new model rejects a parameter the old one accepted (Claude Opus 5.5 rejects `temperature`, `top_p` and `top_k`); you call a moving alias (a Gemini `-latest` alias, or an older alias that resolved to a dated snapshot) and the provider moved it; or the old model was retired and a fallback took over. Read the error body, then check the provider's migration guide and deprecation page for the model ID in your request. Pin exact model IDs, remove rejected parameters, and re-run your evaluation set before you ship the change.

## Quick Reference

Return here before you adopt a model, give an agent new access, or install an MCP server.

### Choosing and Changing a Model

| Step | Check |
| --- | --- |
| Filter | Context window, modality and data boundary rule candidates out before quality |
| Measure | Ten to fifty real examples, pass bar written first, several runs each, cheapest tier first |
| Pin | Exact model ID in config; retirement date on the calendar |
| Change | Re-run the golden set on any model, prompt, tool or context change; keep the old version reachable |
| Look up | Provider models page, deprecations page and migration guide, on the day you change |

### Agent Safety Checklist

1. The agent holds at most two of: private data, untrusted content, external communication. If it needs all three, a human approves each outbound action.
2. Credentials are scoped to the task and expire; no standing admin access.
3. The controls you rely on are enforced by code (deny rules, gates, egress allowlists), not written as instructions.
4. Irreversible actions (publish, merge, deploy, send) pass a human gate that shows the exact action.
5. The agent never approves or merges its own work.
6. Secrets never enter the agent's context.
7. Every MCP server is pinned, read before installation, and scoped to the task.
8. The agent runs in a sandbox whose worst case you can accept.
9. The golden set includes an injection canary and runs on every change.

### Deploying a Local Model Server

| Task | Command |
| --- | --- |
| Install Ollama with Helm | `helm upgrade --install ollama otwld/ollama --version 1.97.0 -n ollama --create-namespace -f values.yaml` |
| Install vLLM with Helm | `helm upgrade --install vllm vllm/vllm-stack --version 0.1.14 -n vllm --create-namespace -f values.yaml` |
| Start either with Compose | `docker compose up -d` |
| Check the OpenAI-compatible API | `curl -s http://<host>:<port>/v1/models` |

### MCP at a Glance

| Item | Value |
| --- | --- |
| Current revision (checked 2026-12-09) | 2026-07-28 |
| Message format | JSON-RPC 2.0 |
| Roles | Host, client (one per server), server |
| Server primitives | Tools (model), resources (application), prompts (user) |
| Standard transports | stdio, Streamable HTTP |
| Version negotiation | Per request; optional `server/discover`. Revisions 2025-11-25 and earlier use an `initialize` handshake |

## Sources

- [Model Context Protocol specification, revision 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28): roles, primitives, transports, the trust and safety principles and the quoted security language.
- [MCP versioning](https://modelcontextprotocol.io/specification/versioning): the current revision, per-request negotiation and compatibility with handshake-based revisions.
- [Linux Foundation announcement of the Agentic AI Foundation](https://www.linuxfoundation.org/press/linux-foundation-announces-the-formation-of-the-agentic-ai-foundation): MCP's move to vendor-neutral governance in December 2025.
- [OWASP Top 10 for LLM Applications 2026](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/) and its [canonical source repository](https://github.com/GenAI-Security-Project/GenAI-LLM-Top10): the ranked risks, the prompt injection entry and the Rule of Two.
- [Simon Willison, The lethal trifecta for AI agents](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/): the three-capability combination.
- [Invariant Labs, MCP Security Notification: Tool Poisoning Attacks](https://invariantlabs.ai/blog/mcp-security-notification-tool-poisoning-attacks): tool poisoning, rug pulls and shadowing.
- [Liu et al., Lost in the Middle](https://arxiv.org/abs/2307.03172): positional degradation in long contexts.
- [Thinking Machines, Defeating Nondeterminism in LLM Inference](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/): why identical requests can return different tokens on shared infrastructure.
- [Anthropic models overview](https://platform.claude.com/docs/en/about-claude/models/overview), [model deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations) and [Claude Opus 5.5 migration guide](https://platform.claude.com/docs/en/models/opus-5-5/migration-guide): pinned model IDs, retirement dates and removed sampling parameters.
- [OpenAI models](https://developers.openai.com/api/docs/models), [deprecations](https://developers.openai.com/api/docs/deprecations) and [prompt engineering guide](https://developers.openai.com/api/docs/guides/prompt-engineering): snapshot pinning and evaluation advice.
- [Gemini API models](https://aistudio.google.com/docs/models): stable, preview and latest model versions.
- [Anthropic, Building Effective Agents](https://www.anthropic.com/engineering/building-effective-agents): starting with a single agent and simple, composable patterns.
- [llama.cpp](https://github.com/ggml-org/llama.cpp) and the [GGUF format specification](https://github.com/ggml-org/ggml/blob/master/docs/gguf.md): local inference and the single-file model format.
- [Ollama OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility) and [Ollama context length](https://docs.ollama.com/context-length): the `/v1/` API, default context sizes and `OLLAMA_CONTEXT_LENGTH`.
- [vLLM documentation](https://docs.vllm.ai/): serving models to many concurrent users.
- [`otwld/ollama` on Artifact Hub](https://artifacthub.io/packages/helm/ollama-helm/ollama) and the [Ollama Docker image](https://hub.docker.com/r/ollama/ollama): the community Helm chart and the official container image.
- [vLLM production stack](https://github.com/vllm-project/production-stack) and [`vllm-stack` on Artifact Hub](https://artifacthub.io/packages/helm/vllm-production-stack/vllm-stack): the project's own Helm chart for serving vLLM on Kubernetes.
- [vLLM Docker image](https://hub.docker.com/r/vllm/vllm-openai): the official OpenAI-compatible server image used in the Helm values and the Compose deployment.
