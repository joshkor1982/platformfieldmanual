---
title: "Harnesses, Graphs, and Loops Field Manual"
description: "Build an agent loop from zero, decide when a harness SDK, a graph framework or a durable workflow engine earns its place, and run agents in production with budgets, checkpoints, evals and traces."
sidebar:
  label: "Harnesses, Graphs, and Loops"
  order: 129
---

Download the [Harnesses, Graphs, and Loops PDF](/field-manuals/agent_harnesses.pdf) for offline use, the [EPUB](/field-manuals/epub/agent_harnesses.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#harnesses-graphs-and-loops-field-manual).

## About This Manual

This manual covers the code that runs an agent: the loop that calls a model and its tools until a stop condition fires, the harness around that loop, graph orchestration, the common multi-step patterns and what they cost, durable execution for long runs, evaluation and tracing, and deploying an agent as a container service with a kill switch. How a model works, prompting, prompt injection and choosing a model belong to [the LLMs and Agents manual](/docs/llms_agents/); read it first. The Model Context Protocol (MCP) and tool security belong to [the MCP Agents manual](/docs/mcp_agents/). This manual is for platform engineers who must decide which of these tools fits a job and then operate it. You need to read Python and run containers with [Docker](/docs/docker/); the Kubernetes parts assume [the Kubernetes manual](/docs/kubernetes/) and [the Helm manual](/docs/helm/). If an agent is spending too much or will not stop, use [Stop Every Run Now](#stop-every-run-now) and then [Failure Modes and Fixes](#failure-modes-and-fixes). To ship an agent, start at [Deploy an Agent Service](#deploy-an-agent-service). To pick a tool, read [Choosing a Loop, a Harness, a Graph, or a Durable Workflow](#choosing-a-loop-a-harness-a-graph-or-a-durable-workflow).

Every version, default and command here was checked against the projects' official documentation, repositories and release pages on 2026-12-12. The examples pin LangGraph 1.3.3 with `langgraph-checkpoint-sqlite` 3.2.0, the Temporal Python SDK 1.38.0, Temporal Server 1.32.3 through the official [`temporalio/temporal` chart](https://artifacthub.io/packages/helm/temporalio/temporal) version 1.9.0, the Temporal CLI 1.10.2 image for a development server, the `python:3.14.11-slim` base image, and the OpenTelemetry Python SDK 1.46.1. The harness software development kits (SDKs) named for orientation are the OpenAI Agents SDK 0.27.0, the Claude Agent SDK 0.2.193 for Python, Google's Agent Development Kit (ADK) 2.16.1 for Python and Microsoft Agent Framework 1.27.0 for Python. These projects release often, so check the release page before you pin. The `$` is the shell prompt; do not type it.

## Purpose and Scope

A model call, one request to a large language model (LLM), is stateless: text goes in, text comes out, and nothing happens in the world. To act, the model emits a structured request naming a tool and its arguments, and your code decides whether to run it. A **tool** is a function your code offers to the model, such as `get_pod_logs`. The **transcript** is the list of every message so far in a run: instructions, the task, the model's replies and tool results. Four terms describe the code that sits around those calls. Vendors use them loosely, so this manual fixes their meaning:

- **Agent loop**: code that calls the model, runs any tools the model requests, appends the results to the transcript, and calls the model again, until a **stop condition** (a rule that ends the run, such as "no more than eight model calls") fires. The ReAct paper (Yao and others, 2022) named this pattern of alternating reasoning with actions; every agent product runs some version of it.
- **Harness**: everything around the loop that makes it usable: the tool registry, context management (what goes into each call), permissions, retries, state between sessions, and logging. A coding assistant in your terminal is a harness. So is an agent SDK, a library you build your own harness on.
- **Graph orchestration**: the control flow is a graph you draw in code. Nodes are steps (a model call, a tool call, a human approval), edges say what runs next, and a shared state object travels between them. A state machine is the same idea with the states named explicitly.
- **Durable execution**: a workflow engine records the result of every step in a persisted history, so a run that crashes resumes from its last completed step on another machine instead of starting over.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/agent_harnesses-light.svg" alt="The agent loop. The harness, your code, keeps the transcript of every message so far. 1: it sends the whole transcript to the model, which keeps nothing between calls. 2: the model replies. The harness checks the reply: if it asks for tools and no budget has run out, 3: the harness runs each requested tool, and 4: appends each result to the transcript, then sends it all again. 5: the run stops when a reply asks for no tools, or when a cap fires: the step cap, the token budget, the time budget, the repeat detector or the external kill switch." width="760" height="390" loading="lazy" />
  <img class="fig-d" src="/diagrams/agent_harnesses-dark.svg" alt="" aria-hidden="true" width="760" height="390" loading="lazy" />
  <figcaption>Every pass sends the whole transcript to the model, because the model keeps nothing between calls. Only your code decides to run a tool or to stop, so the caps live in the harness, not in the model.</figcaption>
</figure>

A concrete example makes the difference visible. Take the task "find out why last night's backup job failed and open a ticket". As a **loop**, the model decides to call `get_job_status`, reads the result, decides to call `get_pod_logs`, reads that, and writes a summary; you did not choose the order. As a **graph**, you wire four fixed nodes: fetch status, fetch logs, summarize with the model, and wait for a human before opening the ticket; the model only fills in one node. As a **durable workflow**, either shape runs inside an engine that remembers the logs were already fetched, so a pod eviction during the summary does not fetch them again. The engine does not by itself prevent a second ticket: if the ticket call succeeds but its completion is not recorded, the engine runs it again, so the ticket tool needs an idempotency key.

In a platform, an agent is an ordinary workload: it calls a model endpoint, calls tools, and keeps state in memory, a checkpoint database or a workflow engine's history. Resource limits, probes, secrets, egress control and traces all apply.

Some of this is settled and some is not. These are established practice: the loop mechanism, hard budgets, idempotent side effects (side effects that are safe to repeat), durable execution, and regression evaluations (a fixed set of tasks you rerun on every change). These are unsettled and change month to month: the vocabulary ("harness" means different things in different vendors' documents), the best shape for multi-agent systems, the OpenTelemetry conventions for agent telemetry (still in Development status) and the framework APIs. Base your design on the settled parts, and expect the unsettled parts to change.

## Build the Loop From Zero

Frameworks hide the loop, so build one first without any. The program below uses only the Python standard library, so you need nothing but Python 3 (the container image later in this manual uses Python 3.14). It talks to any server that speaks the OpenAI-compatible Chat Completions API (Ollama and vLLM both do, as [the LLMs and Agents manual](/docs/llms_agents/) shows), and it includes a scripted stand-in model, the stub, so every example runs with no API key and no network. Any task containing "forever" makes the stub repeat the same tool call, so you can watch the stop conditions fire.

Save this as `agent_loop.py`:

```python
"""A minimal agent loop: no framework, Python standard library only."""
import json
import os
import sys
import time
import urllib.request

MODEL_URL = os.environ.get("MODEL_URL", "stub")       # "stub" or an OpenAI-compatible base URL
MODEL_NAME = os.environ.get("MODEL_NAME", "stub")
MAX_STEPS = int(os.environ.get("AGENT_MAX_STEPS", "8"))           # model calls per run
MAX_TOKENS = int(os.environ.get("AGENT_MAX_TOKENS", "20000"))     # tokens per run
MAX_SECONDS = float(os.environ.get("AGENT_MAX_SECONDS", "120"))   # wall clock per run
MAX_REPEATS = 3                                                    # identical calls before halting

# The tools: plain functions the harness runs on the model's behalf.
def add(a, b):
    return a + b

def utc_time():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

TOOLS = {"add": add, "utc_time": utc_time}
TOOL_SPECS = [
    {"type": "function", "function": {
        "name": "add", "description": "Add two numbers. Use for any arithmetic.",
        "parameters": {"type": "object", "required": ["a", "b"],
                       "properties": {"a": {"type": "number"}, "b": {"type": "number"}}}}},
    {"type": "function", "function": {
        "name": "utc_time", "description": "Return the current UTC time.",
        "parameters": {"type": "object", "properties": {}}}},
]

def stub_model(messages):
    """A scripted stand-in for a model, so the loop runs with no API key."""
    task = messages[1]["content"]
    last = messages[-1]
    if "forever" in task:  # misbehaves on purpose: repeats the same call
        call = {"id": f"call_{len(messages)}", "type": "function",
                "function": {"name": "utc_time", "arguments": "{}"}}
        return {"role": "assistant", "content": None, "tool_calls": [call]}
    if last["role"] == "tool":
        return {"role": "assistant", "content": f"The answer is {last['content']}."}
    call = {"id": "call_1", "type": "function",
            "function": {"name": "add", "arguments": json.dumps({"a": 2, "b": 3})}}
    return {"role": "assistant", "content": None, "tool_calls": [call]}

def read_api_key():
    path = os.environ.get("MODEL_API_KEY_FILE", "")
    return open(path).read().strip() if path else ""

def call_model(messages):
    """Send the whole transcript to the model; return (message, tokens used)."""
    if MODEL_URL == "stub":
        return stub_model(messages), len(json.dumps(messages)) // 4
    body = json.dumps({"model": MODEL_NAME, "messages": messages,
                       "tools": TOOL_SPECS}).encode()
    request = urllib.request.Request(
        MODEL_URL.rstrip("/") + "/chat/completions", data=body,
        headers={"Content-Type": "application/json",
                 "Authorization": "Bearer " + read_api_key()})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = json.load(response)
    used = (data.get("usage") or {}).get("total_tokens") or len(body) // 4  # estimate if unreported
    return data["choices"][0]["message"], used

def run_tool(name, arguments):
    """Run one tool call. Errors go back to the model as text, not exceptions."""
    if name not in TOOLS:
        return f"error: unknown tool {name!r}; available: {sorted(TOOLS)}"
    try:
        return json.dumps(TOOLS[name](**json.loads(arguments or "{}")))
    except Exception as exc:  # the model reads this and can correct itself
        return f"error: {type(exc).__name__}: {exc}"

def run_agent(task, should_stop=lambda: False):
    messages = [
        {"role": "system", "content": "Use the tools. Answer in one sentence."},
        {"role": "user", "content": task},
    ]
    tokens, started, seen = 0, time.monotonic(), {}
    for step in range(1, MAX_STEPS + 1):
        if should_stop():
            return {"status": "stopped", "steps": step - 1, "tokens": tokens}
        message, used = call_model(messages)
        tokens += used
        messages.append(message)
        if tokens > MAX_TOKENS:  # budgets first, so a final reply cannot skip them
            return {"status": "token_budget", "steps": step, "tokens": tokens}
        if time.monotonic() - started > MAX_SECONDS:
            return {"status": "time_budget", "steps": step, "tokens": tokens}
        calls = message.get("tool_calls") or []
        if not calls:  # no tool requested: the model says it is done
            return {"status": "done", "answer": message.get("content"),
                    "steps": step, "tokens": tokens}
        for call in calls:
            if should_stop():
                return {"status": "stopped", "steps": step, "tokens": tokens}
            if time.monotonic() - started > MAX_SECONDS:
                return {"status": "time_budget", "steps": step, "tokens": tokens}
            name, args = call["function"]["name"], call["function"]["arguments"]
            seen[(name, args)] = seen.get((name, args), 0) + 1
            if seen[(name, args)] >= MAX_REPEATS:
                return {"status": "repeating", "tool": name, "steps": step, "tokens": tokens}
            messages.append({"role": "tool", "tool_call_id": call["id"],
                             "content": run_tool(name, args)})
    return {"status": "max_steps", "steps": MAX_STEPS, "tokens": tokens}

if __name__ == "__main__":
    print(json.dumps(run_agent(" ".join(sys.argv[1:]) or "What is 2 plus 3?")))
```

Read `run_agent` first; it is the whole mechanism. Each pass sends the entire transcript to the model, because the model keeps nothing between calls. If the reply contains tool calls, the harness runs each one and appends a `tool` message with the result and the model's `tool_call_id`, so the model can match results to requests. A reply with no tool calls means the model considers itself finished.

Run a task that finishes normally:

```console
$ python3 agent_loop.py "What is 2 plus 3?"
{"status": "done", "answer": "The answer is 5.", "steps": 2, "tokens": 115}
```

Two model calls happened: one requested `add`, and one read the result and answered. A **token** is the unit a model reads, limits and bills by, a few characters of text. The stub's token figure is an estimate (characters divided by four); a real server reports usage.

Run a task that makes the stub repeat itself:

```console
$ python3 agent_loop.py "Check the time forever"
{"status": "repeating", "tool": "utc_time", "steps": 3, "tokens": 268}
```

Lower the step cap to watch a different stop condition fire first:

```console
$ AGENT_MAX_STEPS=2 python3 agent_loop.py "Check the time forever"
{"status": "max_steps", "steps": 2, "tokens": 121}
```

Lower the token budget instead:

```console
$ AGENT_MAX_TOKENS=100 python3 agent_loop.py "Check the time forever"
{"status": "token_budget", "steps": 2, "tokens": 121}
```

To point the same program at a real model, set `MODEL_URL` to the server's OpenAI-compatible base URL (for a local Ollama, `http://localhost:11434/v1`), set `MODEL_NAME`, and put any API key in a file named by `MODEL_API_KEY_FILE`. The key is read from a file rather than an environment variable for the reasons [the Secrets manual](/docs/secrets/) gives.

### Stop Conditions and Budgets

A loop needs more than one way to stop, because the model's own "I am done" is the one you control least. The program above has six, and production loops need at least these:

| Stop Condition | What It Catches | Where It Lives Here |
| --- | --- | --- |
| No tool calls in the reply | Normal completion | `if not calls` |
| Step cap | A model that keeps finding one more thing to try | `MAX_STEPS` |
| Token budget | Long transcripts and expensive retries | `MAX_TOKENS` |
| Wall-clock budget | Slow tools, slow models, hung connections | `MAX_SECONDS` |
| Repeat detector | The same call with the same arguments, again | `MAX_REPEATS` |
| External kill switch | An operator who needs everything to stop now | `should_stop` |

The loop checks the token and time budgets before it accepts a final answer, so a run that overspent on its last call reports the overrun instead of `done`. It also checks the kill switch and the clock before each tool call. These checks detect an overrun after a call returns. Enforcing a hard deadline or spending ceiling also requires bounded model requests (a maximum output length), timeouts and tool calls you can cancel.

Choose every limit from evidence. Run your evaluation set (a fixed list of tasks with known good results, built in [Regression Tests for Prompts and Tools](#regression-tests-for-prompts-and-tools)), and set each cap a margin above the most expensive successful run. A cap that fires on good runs is a bug. A cap ten times higher than every good run protects nothing.

### Runaway Loop Causes and Controls

A **runaway loop** keeps calling the model and tools long after it should stop, and spends tokens the whole time. Loops run away for mechanical reasons, and each reason has a matching control:

- **The model never says it is done.** Nothing forces a model to stop requesting tools, and some tasks have no natural end ("keep checking"). The step cap is the control.
- **The model repeats a failing call.** A bare failure gives the model no new information, so its next attempt resembles its last. The repeat detector is the blunt control; the better one is error text that says what went wrong and what is allowed, which is why `run_tool` returns the exception message instead of raising.
- **Costs grow faster than steps.** Each call resends the whole transcript, so step ten's input includes steps one through nine. In the "forever" runs above, two steps cost 121 tokens and three cost 268. The token budget is the control, and it must sum every call's tokens.
- **Retries multiply.** A retry of a model call that timed out after doing the work is billed twice. Keep retries in one capped layer, as [Cap Retries and Make Tools Safe to Repeat](#cap-retries-and-make-tools-safe-to-repeat) shows.
- **Usage goes unreported.** If a server omits token usage and the loop counts zero, the token budget never fires. `call_model` falls back to an estimate for that reason.

## Harness Responsibilities Beyond the Loop

The loop above is about a hundred lines and runs. A harness is everything else a team needs before it trusts that loop with real tools. The table lists the responsibilities; your loop already has crude versions of the first two.

| Responsibility | What It Means | Minimal Version Above |
| --- | --- | --- |
| Loop control | Stop conditions, budgets, cancellation | Four caps and `should_stop` |
| Tool registry and execution | Declaring tools, validating arguments, running them, returning errors as text | `TOOLS`, `TOOL_SPECS`, `run_tool` |
| Context management | Choosing what goes into each call: instructions, tool definitions, history, retrieved data | None: it resends everything |
| Permissions | Which tools run without asking, which need a human, which are denied | None |
| Retries and timeouts | Retrying transient model and tool failures without paying twice | A single HTTP timeout |
| Sessions and state | Resuming a conversation or a run later | None |
| Logging and tracing | A record of every model call, tool call, token count and decision | The returned status |

Permissions matter most for safety, and they only hold when the harness enforces them in code; [the LLMs and Agents manual](/docs/llms_agents/) explains why an instruction to the model is not a control, and [the MCP Agents manual](/docs/mcp_agents/) covers scoping tool access.

### Ready-Made Harnesses and Agent SDKs

You meet harnesses in two forms: finished products, such as coding assistants in a terminal or editor, and agent SDKs, libraries you build on. The SDKs below come from several vendors and open source projects. All are open source libraries, and most can call more than one provider's models, but each works best with its own vendor's features.

| SDK | Version Checked | License | What It Gives You |
| --- | --- | --- | --- |
| OpenAI Agents SDK (`openai-agents`) | 0.27.0 (1.0 alphas in progress) | MIT | A runner that loops until final output, handoffs between agents, guardrails, sessions and tracing. `max_turns` defaults to 10 and raises `MaxTurnsExceeded` |
| Claude Agent SDK (`claude-agent-sdk`) | 0.2.193 (Python) | MIT package; use is governed by Anthropic's Commercial Terms of Service | The Claude Code harness as a library: built-in file, shell and web tools, hooks, subagents, permissions and sessions |
| Google Agent Development Kit (`google-adk`) | 2.16.1 (Python) | Apache 2.0 | Model-driven `LlmAgent` plus graph-based workflows; the older sequential, parallel and loop "template" workflow agents are marked deprecated |
| Microsoft Agent Framework (`agent-framework`) | 1.27.0 (Python) | MIT | Agents, an opinionated "harness agent" with planning and context compaction, and graph-based workflows. Microsoft calls it the direct successor to Semantic Kernel and AutoGen |
| Pydantic AI (`pydantic-ai`) | 2.81.0 | MIT | An agent framework from the team behind the Pydantic validation library |
| LangChain `create_agent` and Deep Agents (`langchain`, `deepagents`) | 1.6.0 and 0.7.49 | MIT | An agent loop and a higher-level harness, both built on LangGraph |

The table lists options; it does not recommend one. Before you adopt an SDK, run your evaluation set through your own minimal loop and through the SDK, and compare pass rate, tokens and latency. An SDK is worth adopting when it removes code you would otherwise maintain (permissions, sessions, tracing). It is not worth adopting when it only gives the loop a new name.

### Keep the Context Window Small

The **context window** is everything the model reads on one call, up to a fixed maximum size measured in tokens. **Context engineering** is choosing what goes into that window on each call. Anthropic's engineering guidance states the goal as finding "the smallest set of high-signal tokens that maximize the likelihood of your desired outcome." Everything in the window competes for the model's attention, as [the LLMs and Agents manual](/docs/llms_agents/) explains, so a harness that resends everything (like the loop above) gets worse as runs get longer. The window holds the system prompt, the tool definitions (every declared tool costs tokens on every call), the transcript, tool results and retrieved documents. Harnesses keep it small with five techniques:

- **Tool result clearing.** Once the model has acted on a large tool result, replace it in the transcript with a short stub. This is the cheapest technique, and it loses little.
- **Compaction.** Near a threshold, summarize the transcript and continue from the summary. What the summary drops is gone.
- **Structured notes.** The agent writes progress (a task list, decisions made) outside the window and reads it back when needed. Notes survive compaction and restarts.
- **Just-in-time retrieval.** Keep references (paths, queries, links) in the window and fetch content only when a step needs it.
- **Subagents.** Hand a focused subtask to a second loop with a clean window and take back only its short report. The main window stays small; the total token bill grows.

Use compaction for long back-and-forth, notes for work with milestones, and subagents for independent research. Each changes what the model sees, so re-run your evaluation set when you add or tune one.

## Define the Steps With a Graph

The loop lets the model choose the next step. A graph takes that choice back for the steps you already know, and leaves the model in charge only where judgment is needed. This section uses LangGraph, an MIT-licensed library that describes itself as a "low-level orchestration framework and runtime for long-running, stateful agents". Microsoft Agent Framework workflows and ADK's graph-based workflows apply the same ideas with different APIs. The rest of this section uses five concepts:

- **State** is a typed dictionary (a Python `TypedDict`, whose keys and value types are declared) that every node reads. A node returns a partial update. By default an update overwrites the key; a **reducer** attached to the key merges instead, such as appending to a list.
- **Nodes** are functions: a model call, a tool call, an approval.
- **Edges** say what runs next. A normal edge always goes from one node to another. A conditional edge calls a routing function that returns the next node's name or `END`.
- **Checkpoints** are snapshots of the state saved by a checkpointer at each super-step, one "tick" of the graph in which every scheduled node runs. Checkpoints are grouped into **threads** named by a `thread_id`, so one graph serves many independent runs.
- **Interrupts** pause a run inside a node, save a checkpoint, and return to the caller. A later call with `Command(resume=...)` continues the same thread, and the resume value becomes the return value of `interrupt()`.

### Build the Loop as a Graph

The graph below is the same agent, reusing `agent_loop.py`'s model and tools, with one addition a plain loop makes awkward: a human approves every tool call, and the run waits on disk, not in memory.

Install LangGraph and its SQLite checkpointer, pinned:

```console
$ python3 -m pip install langgraph==1.3.3 langgraph-checkpoint-sqlite==3.2.0
```

Save this as `graph_agent.py` beside `agent_loop.py`:

```python
"""The agent loop as a LangGraph state graph, with a checkpoint and an approval gate."""
import operator
import sys
from typing import Annotated

from typing_extensions import TypedDict
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

import agent_loop

class State(TypedDict):
    messages: Annotated[list, operator.add]   # each node's messages are appended
    tokens: Annotated[int, operator.add]      # each node's tokens are summed

def model(state: State):
    message, used = agent_loop.call_model(state["messages"])
    return {"messages": [message], "tokens": used}

def approve(state: State):
    calls = state["messages"][-1]["tool_calls"]
    answer = interrupt({"approve": [c["function"]["name"] for c in calls]})
    if answer != "yes":
        return Command(goto=END, update={"messages": [
            {"role": "assistant", "content": "Stopped: a human declined the tool call."}]})
    return Command(goto="tools")

def tools(state: State):
    results = [{"role": "tool", "tool_call_id": c["id"],
                "content": agent_loop.run_tool(c["function"]["name"], c["function"]["arguments"])}
               for c in state["messages"][-1]["tool_calls"]]
    return {"messages": results}

def route(state: State):
    if not state["messages"][-1].get("tool_calls"):
        return END
    return "approve"

builder = StateGraph(State)
builder.add_node("model", model)
builder.add_node("approve", approve)
builder.add_node("tools", tools)
builder.add_edge(START, "model")
builder.add_conditional_edges("model", route, ["approve", END])
builder.add_edge("tools", "model")

if __name__ == "__main__":
    thread = {"configurable": {"thread_id": sys.argv[1]}, "recursion_limit": 20}
    with SqliteSaver.from_conn_string("checkpoints.db") as saver:
        graph = builder.compile(checkpointer=saver)
        if len(sys.argv) > 3 and sys.argv[2] == "resume":
            result = graph.invoke(Command(resume=sys.argv[3]), thread)
        else:
            result = graph.invoke({"messages": [
                {"role": "system", "content": "Use the tools. Answer in one sentence."},
                {"role": "user", "content": " ".join(sys.argv[2:])}], "tokens": 0}, thread)
        if "__interrupt__" in result:
            print("paused for approval:", result["__interrupt__"][0].value)
        else:
            print(result["messages"][-1]["content"], "| tokens:", result["tokens"])
```

Start a run on thread `t1`. It stops at the approval node and the process exits:

```console
$ python3 graph_agent.py t1 "What is 2 plus 3?"
paused for approval: {'approve': ['add']}
```

Approve it from a new process. The checkpoint in `checkpoints.db` carries the state across the gap, which could be seconds or days:

```console
$ python3 graph_agent.py t1 resume yes
The answer is 5. | tokens: 115
```

Decline on a second thread to watch the graph take the other branch:

```console
$ python3 graph_agent.py t2 "What is 2 plus 3?"
paused for approval: {'approve': ['add']}
```

Decline the tool call:

```console
$ python3 graph_agent.py t2 resume no
Stopped: a human declined the tool call. | tokens: 30
```

Three rules from the LangGraph documentation decide whether this works in production:

1. **Interrupts need a checkpointer and a thread ID.** Without both, there is nothing to resume.
2. **A resumed node runs again from its first line,** not from the `interrupt()` call, so any side effect before the interrupt runs twice. Put side effects after the interrupt or in their own node, and make any that must come first idempotent (safe to repeat, such as an upsert instead of an insert).
3. **In-memory checkpointers lose everything on restart.** `InMemorySaver` is for tests and `SqliteSaver` for one machine; production uses `PostgresSaver` from `langgraph-checkpoint-postgres` (3.3.0), backed up as [the Backup and Recovery manual](/docs/backup_recovery/) describes.

The `durability` argument to `invoke` or `stream` sets when checkpoints are written: `"sync"` before the next step starts, `"async"` (the default) while it runs, `"exit"` only when the graph exits. Choose `"sync"` when a crash must never lose a step.

### Set the Recursion Limit Yourself

LangGraph raises `GraphRecursionError` when one invocation exceeds its recursion limit, a cap on super-steps. Since version 1.1.4 the default is 10,007, too high to act as a budget, so the example sets `"recursion_limit": 20`. The limit counts per invocation, so a graph that pauses for approval on every tool call never reaches it. In that graph, the human who approves each call is what limits the run. Without the approval node, a task that never ends fails like this:

```text
GraphRecursionError Recursion limit of 20 reached without hitting a stop condition.
```

Set the limit from your evaluation data, and add a token count to the state (as `tokens` above) so a routing function can send an expensive run to `END`.

### LangGraph Open Source and Commercial Licensing

LangChain, the company behind LangGraph, sells hosting for LangGraph applications. The product was named LangGraph Platform, was later renamed LangSmith Deployment, and the current documentation calls the server "LangSmith Agent Server". Self-hosting it requires a LangSmith license key (the `LANGGRAPH_CLOUD_LICENSE_KEY` variable), PostgreSQL, Redis, and egress to LangChain's license endpoint unless you run its air-gapped mode. The LangGraph library and its checkpointers are MIT-licensed open source; Agent Server is a commercial product. Everything in this manual runs on the open source library alone.

### Graph and Loop Selection Criteria

OpenTelemetry's agent conventions draw the same line this section does: they label a run `invoke_agent` "when an LLM drives the control flow through tool calls" and `invoke_workflow` "when the application defines the control flow". Choose by who should own the control flow: the model or your code.

| Use a Fixed Graph When | Use a Free-Running Loop When |
| --- | --- |
| You can write the steps down before the run starts | The steps depend on what each tool returns |
| A step must always happen (an approval, an audit record) | The task is exploration: debugging, research, open questions |
| Compliance needs a reviewable, testable path | A new tool should be usable without redrawing edges |
| Each node can be tested alone with fixed inputs | The number of steps varies widely between runs |
| The cost per run must be predictable | Occasional long runs are acceptable within a cap |

The common production shape is a hybrid: fixed nodes for intake, approval and output, and one node that runs a bounded loop for the open-ended part.

## Agent Patterns and What Each Costs

Now that you have built a loop and a graph, you can see that the named agent patterns are arrangements of the same parts. Anthropic's "Building Effective Agents" separates **workflows**, "systems where LLMs and tools are orchestrated through predefined code paths", from **agents**, "systems where LLMs dynamically direct their own processes and tool usage". Every pattern adds model calls, and every call adds latency, tokens and a chance to be wrong.

| Pattern | Shape | Use When | What It Costs |
| --- | --- | --- | --- |
| ReAct tool loop | One model alternates reasoning and tool calls until done | The path depends on what tools return | Unbounded without caps; transcript grows every step |
| Plan and execute | One call writes a plan; steps execute it, sometimes with a cheaper model; replan on failure | Long tasks whose plan must survive many steps | A wrong plan is executed confidently; replanning adds calls |
| Router | One cheap call classifies the input and sends it to a specialized path | Distinct input categories with different handling | A misroute sends the request down the wrong path with no error |
| Orchestrator and workers | A lead model splits work at run time and merges worker reports | Subtasks you cannot predict in advance, and that are independent | Tokens multiply by worker count; detail is lost in each handoff |
| Evaluator and optimizer | One call produces, another critiques against criteria, repeat | Clear criteria where iteration measurably helps | Every round costs two calls; needs its own round cap |
| Parallelization | Independent sections or repeated attempts run at once, then merge or vote | Speed on independent parts, or confidence by voting | Cost scales with branches; latency is the slowest branch |
| Multi-agent | Several agents with separate contexts and roles exchange messages | Heavy parallel research that overflows one window | The highest token cost and the hardest failures to trace |

### Three Costs to Weigh Before You Add a Pattern

Three costs decide whether a pattern is worth what it adds:

- **Latency.** Model calls in sequence add up. A plan step, five execution steps and an evaluation step is seven round trips before the user sees anything. Parallel branches help only when the parts of the work do not depend on each other.
- **Tokens.** Anthropic reported that in its own research system, agents used about 4 times the tokens of a chat interaction and multi-agent systems about 15 times. Your ratio will differ; measure it with the cost tracking in [Evaluate, Trace, and Measure Cost](#evaluate-trace-and-measure-cost).
- **Error compounding.** Steps that each succeed most of the time chain into runs that fail often. As plain arithmetic, if every step independently succeeds 95 percent of the time, ten steps in series all succeed about 60 percent of the time (0.95 to the tenth power). Real steps are not independent, but the direction holds: every added hop needs a reason, and verifiers (tests, schema checks, a compiler) between hops matter more than better prompts.

### Use One Agent Before Several

A single well-built loop with good tools and curated context beats a multi-agent design for most tasks. Anthropic's write-up notes that domains needing shared context or many dependencies between agents fit poorly, and that most coding tasks have fewer independent parallel parts than research. Add a second agent only for the reasons [the LLMs and Agents manual](/docs/llms_agents/) lists: isolating context for independent parallel work, keeping a plan stable across many steps, or reviewing work from a context that did not write it. If agent B needs agent A's full reasoning rather than its conclusion, they should be one agent.

## Durable Execution for Long Runs

So far the run's progress lives in one process's memory or, for the graph, in a checkpoint you resume yourself. A run that takes forty minutes, waits a day for an approval, or changes real systems needs more: if the process dies, the run continues elsewhere from its recorded progress. A durable execution engine provides that. An activity whose completion was not recorded may run again, so side-effecting tools must still enforce idempotency themselves. This section uses Temporal, an MIT-licensed open source workflow engine, which splits your code in two:

- **Workflow code** decides what happens next. It must be deterministic: the same inputs and history always produce the same decisions, so no direct clock reads, random numbers or network calls inside it. The engine records every decision in an **event history**.
- **Activities** do the work that touches the world: a model call, a tool call. Each activity's result is recorded in the history.
- A **worker** is your process that polls a **task queue** (a named list of pending work on the server) and runs workflow and activity code. The Temporal server holds the history; workers hold no state that matters.
- A **replay** is how a new worker picks up a run: it runs the workflow code again from the start, and each completed activity returns its recorded result from the history instead of running again. Replay reaches the same point only because the workflow code is deterministic.

A model's output is not deterministic, which seems to break the rule. It does not, because the model call is an activity: its result is recorded when it completes, and every replay reads the recorded result instead of calling the model again.

### Run the Loop Durably

Start a temporary Temporal development server for the lab. Port 7233 is the frontend that workers and clients dial, and port 8233 is the web UI. The server keeps its data in the container, so this command loses everything when the container stops; the Compose file in [With Docker Compose](#with-docker-compose) adds a volume:

```console
$ docker run --rm -p 127.0.0.1:7233:7233 -p 127.0.0.1:8233:8233 temporalio/temporal:1.10.2 server start-dev --ip 0.0.0.0
```

In a second terminal, install the Temporal Python SDK, pinned:

```console
$ python3 -m pip install temporalio==1.38.0
```

Save this as `durable_agent.py` beside `agent_loop.py`. The workflow is the same loop; each model call and each tool call is now an activity:

```python
"""The same agent loop as a Temporal workflow: every model and tool call is a durable step."""
import asyncio
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.common import RetryPolicy
from temporalio.worker import Worker

with workflow.unsafe.imports_passed_through():
    import agent_loop

QUEUE = "agent-loop"

@activity.defn
def call_model(messages: list) -> dict:
    message, used = agent_loop.call_model(messages)
    return {"message": message, "tokens": used}

@activity.defn
def run_tool(name: str, arguments: str) -> str:
    # A tool with side effects should pass an idempotency key to the system it
    # changes; workflow run ID plus activity ID stays the same across retries.
    info = activity.info()
    _key = f"{info.workflow_run_id}-{info.activity_id}"
    return agent_loop.run_tool(name, arguments)

@workflow.defn
class AgentWorkflow:
    @workflow.run
    async def run(self, task: str) -> dict:
        messages = [
            {"role": "system", "content": "Use the tools. Answer in one sentence."},
            {"role": "user", "content": task},
        ]
        tokens = 0
        retry = RetryPolicy(maximum_attempts=5)  # the default retries forever
        for step in range(1, agent_loop.MAX_STEPS + 1):
            reply = await workflow.execute_activity(
                call_model, messages,
                start_to_close_timeout=timedelta(seconds=90), retry_policy=retry)
            tokens += reply["tokens"]
            message = reply["message"]
            messages.append(message)
            calls = message.get("tool_calls") or []
            if not calls:
                return {"status": "done", "answer": message.get("content"),
                        "steps": step, "tokens": tokens}
            if tokens > agent_loop.MAX_TOKENS:
                return {"status": "token_budget", "steps": step, "tokens": tokens}
            for call in calls:
                result = await workflow.execute_activity(
                    run_tool, args=[call["function"]["name"], call["function"]["arguments"]],
                    start_to_close_timeout=timedelta(seconds=30), retry_policy=retry)
                messages.append({"role": "tool", "tool_call_id": call["id"], "content": result})
        return {"status": "max_steps", "steps": agent_loop.MAX_STEPS, "tokens": tokens}

async def main(mode, args):
    client = await Client.connect("localhost:7233")
    if mode == "worker":
        with ThreadPoolExecutor(max_workers=8) as pool:
            worker = Worker(client, task_queue=QUEUE, workflows=[AgentWorkflow],
                            activities=[call_model, run_tool], activity_executor=pool)
            await worker.run()
    else:
        run_id, task = args[0], " ".join(args[1:])  # the caller names the run
        result = await client.execute_workflow(
            AgentWorkflow.run, task, id=run_id, task_queue=QUEUE)
        print(result)

if __name__ == "__main__":
    asyncio.run(main(sys.argv[1], sys.argv[2:]))
```

Start a worker in the second terminal and leave it running:

```console
$ python3 durable_agent.py worker
```

In a third terminal, start a run with an ID you choose:

```console
$ python3 durable_agent.py start run-001 "What is 2 plus 3?"
{'answer': 'The answer is 5.', 'status': 'done', 'steps': 2, 'tokens': 115}
```

To see the run's event history, open `http://localhost:8233` in a browser and select the workflow `run-001`. Each model call and tool call appears as a scheduled, started and completed activity.

The difference from the plain loop appears when a worker dies. Suppose the model server takes four seconds per call and you kill the worker with `kill -9` during the second model call, then start a new worker. The history (in the web UI, or from `temporal workflow show -w <workflow-id>` with the Temporal CLI installed on your workstation) shows this: the first model call and the tool call ran once and are never repeated; the model call that was running is retried on the new worker as attempt 2, after the recorded failure "activity StartToClose timeout"; the run finishes with the correct answer. The retry waits about 90 seconds, because the server only knows an activity is lost when its `start_to_close_timeout` expires. Set that timeout close to the longest real model call. For long activities, also set a heartbeat timeout: the activity reports progress at intervals (a heartbeat), and when heartbeats stop for longer than the timeout, the server retries the activity on another worker without waiting for the full `start_to_close_timeout`.

### Cap Retries and Make Tools Safe to Repeat

Temporal's default activity retry policy starts at a 1 second interval, doubles it each time (backoff coefficient 2.0), caps the interval at 100 times the initial interval, and retries without limit; workflows do not retry by default. Unlimited retries suit a database write, not a model call that bills on every attempt, so the example caps attempts at five. Mark errors that can never succeed (an invalid request, a rejected API key) as non-retryable so they fail at once: raise `ApplicationError(..., non_retryable=True)` from `temporalio.exceptions` inside the activity, and Temporal does not retry it whatever the retry policy says.

An activity may run more than once even when it is recorded as completing once: a worker can finish the work and crash before reporting it. Temporal's documentation therefore asks for idempotent activities and suggests the workflow run ID plus the activity ID as an idempotency key, because both stay the same across retries. The system you call must enforce the key, as a request ID, a deduplication header or a unique constraint. A ticket tool without a key will eventually open two tickets.

The workflow ID protects you at the level of the whole run. While a run with a given ID is open, a second start with the same ID fails with `WorkflowAlreadyStartedError`, so a client that retries its own request does not start two agents. After the run closes, the default policy lets a new run reuse the ID. Choose IDs that mean something (`ticket-4711-triage`) rather than random ones.

Workflow code has one more rule that matters in production: do not change it in a way that alters its decisions while runs are still open. A worker with new code replays an old run's history, makes a different decision, and fails the run's workflow task with a nondeterminism error. Wrap the change in `if workflow.patched("<change-id>"):` so old runs take the old branch and new runs take the new one, or wait until no old runs remain.

### Other Durable Execution Engines

Temporal is one option among several. Its Python SDK 1.38.0 ships integration modules under `temporalio.contrib` for, among others, the OpenAI Agents SDK, LangGraph and Google ADK; check each module's status before relying on it.

| Option | License | Shape |
| --- | --- | --- |
| Temporal | MIT (server and SDKs); Temporal Cloud is a commercial service | Separate server cluster plus a database; workers anywhere |
| LangGraph checkpointers | MIT | Step-level resume inside one graph; your code decides when to resume |
| DBOS Transact (`dbos` 3.7.0) | MIT | A library that records steps in your own PostgreSQL; no separate server |
| Restate (1.8.1) | Business Source License 1.1, source-available, with a use restriction on offering it as a public service | A separate server with SDKs |

Choose the lightest option that survives the failures you expect. A thirty-second run with no side effects needs none of them. A checkpointer covers pause and resume within one graph. A workflow engine is worth its operating cost when runs are long and side effects are real.

## Deploy an Agent Service

So far everything ran in a terminal. This section turns the loop into a service and deploys the Temporal server for teams that adopted durable execution. The agent is your own code, so no chart exists for it: you build an image and run it with Docker Compose or plain Kubernetes manifests. Temporal publishes an official Helm chart, the supported way to run its server on Kubernetes. This manual does not give hand-written manifests for Temporal, because the chart's schema job and its separate Deployment for each Temporal service have no simpler equivalent. LangSmith Agent Server is left out because it requires a commercial license. The graph example needs no deployment of its own: it is a library inside your service, plus a checkpoint database.

### Wrap the Loop in a Service

A service runs while nobody watches it, so it needs a health endpoint, a readiness endpoint that reports whether it accepts work, a cap on concurrent runs, a token budget, and a **kill switch**: one setting an operator changes to stop every run at once, including runs in progress. Save this as `serve.py` beside `agent_loop.py`:

```python
"""Serve the agent loop over HTTP with a kill switch and a token budget."""
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from agent_loop import run_agent

SWITCH_FILE = os.environ.get("AGENT_SWITCH_FILE", "/etc/agent/enabled")
BUDGET = int(os.environ.get("AGENT_PROCESS_TOKEN_BUDGET", "500000"))
SLOTS = threading.BoundedSemaphore(int(os.environ.get("AGENT_MAX_CONCURRENT", "4")))
spent = 0
lock = threading.Lock()

def enabled():
    """The kill switch: a mounted file that must say 'true'."""
    try:
        return open(SWITCH_FILE).read().strip() == "true"
    except OSError:
        return False  # fail closed: no switch file, no runs

def accepting():
    return enabled() and spent < BUDGET

class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/healthz":    # liveness: the process answers
            self.reply(200, {"ok": True})
        elif self.path == "/readyz":   # readiness: the process accepts work
            self.reply(200 if accepting() else 503,
                       {"enabled": enabled(), "spent": spent, "budget": BUDGET})
        else:
            self.reply(404, {"error": "not found"})

    def do_POST(self):
        global spent
        if self.path != "/run":
            return self.reply(404, {"error": "not found"})
        if not accepting():
            return self.reply(503, {"error": "disabled or over budget"})
        if not SLOTS.acquire(blocking=False):
            return self.reply(429, {"error": "too many concurrent runs"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            task = json.loads(self.rfile.read(length) or b"{}").get("task", "")
            result = run_agent(task, should_stop=lambda: not accepting())
            with lock:
                spent += result["tokens"]
            print(json.dumps({k: result.get(k) for k in ("status", "steps", "tokens")}), flush=True)
            self.reply(200, result)
        finally:
            SLOTS.release()

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
```

Each finished run logs one line with its status, steps and tokens, never the task text, which may hold sensitive data:

```text
{"status": "done", "steps": 2, "tokens": 115}
```

The kill switch is a file: when it does not say `true`, `/readyz` returns 503, new runs are refused, and runs in progress stop at their next step through `should_stop`. It fails closed, so a missing file means no runs. The token budget counts per process and resets on restart, so it limits how much one process can spend; it does not track your total spend. The cap that protects the bill is a spending limit on the API key at your model provider, which no bug in your service can exceed; set one there too.

Save this as `Dockerfile`. It runs as an unprivileged user and pins the base image:

```dockerfile
FROM python:3.14.11-slim
RUN useradd --uid 10001 --no-create-home agent
WORKDIR /app
COPY agent_loop.py serve.py ./
USER 10001
EXPOSE 8080
CMD ["python3", "serve.py"]
```

Build and tag the image. Push it to your own registry before deploying to Kubernetes:

```console
$ docker build -t registry.example.test/agent-loop:1.0.0 .
```

### On Kubernetes With Helm

This subsection installs the Temporal server, not the agent; the agent itself is deployed in [On Kubernetes With Manifests](#on-kubernetes-with-manifests). Use it when you adopted durable execution and run Kubernetes; skip it otherwise. The Temporal project publishes the official chart, [`temporalio/temporal` on Artifact Hub](https://artifacthub.io/packages/helm/temporalio/temporal), from the [`temporalio/helm-charts` repository](https://github.com/temporalio/helm-charts). Chart 1.9.0 installs Temporal Server 1.32.3, the admin tools and the web UI 2.59.0. It does not install a database: you provide PostgreSQL, MySQL or Cassandra yourself, as [the Databases manual](/docs/databases/) covers.

Add the chart repository:

```console
$ helm repo add temporal https://go.temporal.io/helm-charts
```

Fetch the current index:

```console
$ helm repo update temporal
```

Create the namespace and the database password Secret before the install, because the chart's schema job reads the Secret at once. Create the namespace:

```console
$ kubectl create namespace temporal
```

Create the Secret. It reads the password from a file so the password never appears in shell history:

```console
$ kubectl -n temporal create secret generic temporal-db-secret --from-file=password=./db-password.txt
```

Save the settings you change as `values.yaml`. This points both of Temporal's stores (the default store for workflow histories and the visibility store for search) at an existing PostgreSQL server and creates the `default` Temporal namespace:

```yaml
# values.yaml for the temporal/temporal chart
server:
  replicaCount: 1                 # one pod per Temporal service; raise for production
  config:
    persistence:
      numHistoryShards: 512       # fixed forever after the first install
      datastores:
        default:
          sql:
            pluginName: postgres12
            driverName: postgres12
            databaseName: temporal
            connectAddr: "postgres.temporal-db.svc.cluster.local:5432"
            connectProtocol: tcp
            user: temporal
            existingSecret: temporal-db-secret   # create this Secret before installing
            secretKey: password
        visibility:
          sql:
            pluginName: postgres12
            driverName: postgres12
            databaseName: temporal_visibility
            connectAddr: "postgres.temporal-db.svc.cluster.local:5432"
            connectProtocol: tcp
            user: temporal
            existingSecret: temporal-db-secret
            secretKey: password
    namespaces:
      create: true                # create the Temporal namespace listed below
      namespace:
        - name: default
          retention: 3d           # how long closed workflow histories are kept
web:
  enabled: true                   # the Temporal web UI, on port 8080
```

The chart's own values file warns that `numHistoryShards` cannot be changed after the first deployment; it sets how far the cluster can scale, so decide it before the first install. Install the chart, pinned. By default the chart runs its schema job as a Helm pre-install hook, before it creates the server pods, so the command waits while the job creates the database tables. If the command does not return, read [Temporal Pods Crash Loop After the Helm Install](#temporal-pods-crash-loop-after-the-helm-install):

```console
$ helm upgrade --install temporal temporal/temporal --version 1.9.0 --namespace temporal -f values.yaml --timeout 900s
```

Watch the frontend, history, matching, worker, web and admin tools pods reach `Running`:

```console
$ kubectl -n temporal get pods
```

Run the chart's built-in cluster health test:

```console
$ helm test temporal --namespace temporal
```

Workers are your own Deployment: the `durable_agent.py worker` process in an image, with its address changed from `localhost:7233` to the `temporal-frontend` Service on port 7233. They need no Service of their own, because they dial out to Temporal.

### On Kubernetes With Manifests

The agent service is a stateless Deployment, so plain manifests fit it well. Create the namespace and the API key Secret first. Create the namespace:

```console
$ kubectl create namespace agents
```

Create the Secret from a file, so the key never appears in shell history:

```console
$ kubectl -n agents create secret generic model-api-key --from-file=api-key=./model_api_key.txt
```

Save this as `agent-manifests.yaml`. The kill switch is a ConfigMap mounted as a directory; the API key is a Secret mounted as a file; the container runs as non-root with a read-only root filesystem and no Kubernetes API token:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: agents
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: agent-switch
  namespace: agents
data:
  enabled: "true"            # the kill switch: set to "false" to stop every run
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: agent-loop
  namespace: agents
spec:
  replicas: 2
  selector:
    matchLabels:
      app: agent-loop
  template:
    metadata:
      labels:
        app: agent-loop
    spec:
      automountServiceAccountToken: false   # the agent needs no Kubernetes API access
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        runAsGroup: 10001
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: agent
          image: registry.example.test/agent-loop:1.0.0
          ports:
            - name: http
              containerPort: 8080
          env:
            - name: MODEL_URL
              value: "stub"              # an OpenAI-compatible base URL in real use
            - name: MODEL_NAME
              value: "stub"
            - name: MODEL_API_KEY_FILE
              value: /run/secrets/model/api-key
            - name: AGENT_MAX_STEPS
              value: "8"
            - name: AGENT_MAX_TOKENS
              value: "20000"
            - name: AGENT_PROCESS_TOKEN_BUDGET
              value: "500000"            # per pod; multiply by replicas for the total
            - name: AGENT_SWITCH_FILE
              value: /etc/agent/enabled
          volumeMounts:
            - name: api-key
              mountPath: /run/secrets/model
              readOnly: true
            - name: switch
              mountPath: /etc/agent      # a whole-directory mount, so updates reach the pod
              readOnly: true
          resources:
            requests:
              cpu: "100m"
              memory: "128Mi"
            limits:
              cpu: "500m"
              memory: "256Mi"
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          readinessProbe:
            httpGet:
              path: /readyz
              port: http
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /healthz
              port: http
            initialDelaySeconds: 5
            periodSeconds: 20
      volumes:
        - name: api-key
          secret:
            secretName: model-api-key
        - name: switch
          configMap:
            name: agent-switch
---
apiVersion: v1
kind: Service
metadata:
  name: agent-loop
  namespace: agents
spec:
  selector:
    app: agent-loop
  ports:
    - name: http
      port: 8080
      targetPort: http
```

Apply it:

```console
$ kubectl apply -f agent-manifests.yaml
```

Wait for the rollout:

```console
$ kubectl -n agents rollout status deployment/agent-loop
```

In a separate terminal, forward the Service to your workstation:

```console
$ kubectl -n agents port-forward svc/agent-loop 8080:8080
```

Send a task:

```console
$ curl -s -X POST http://127.0.0.1:8080/run -d '{"task": "What is 2 plus 3?"}'
{"status": "done", "answer": "The answer is 5.", "steps": 2, "tokens": 115}
```

To stop every run, set the kill switch to `false`. Every pod's readiness check fails, the Service stops routing to the pods, and runs in progress stop at their next step:

```console
$ kubectl -n agents patch configmap agent-switch --type merge -p '{"data":{"enabled":"false"}}'
```

The change is not instant. Kubernetes updates a mounted ConfigMap on the kubelet's periodic sync, so the delay can be as long as the kubelet sync period plus its cache propagation delay; a `subPath` mount never sees the update at all, which is why the manifest mounts the whole directory. To stop without waiting for that propagation, scale to zero:

```console
$ kubectl -n agents scale deployment/agent-loop --replicas=0
```

Scaling to zero requests termination of every agent pod; it is not instantaneous. Each pod gets its termination grace period (30 seconds by default), and a model or tool request that a remote service already accepted may still complete. Confirm the pods are gone with `kubectl -n agents get pods`. When an emergency stop must prevent any new external work, also revoke the agent's credentials or stop the work at the receiving service.

In production, add a NetworkPolicy that allows egress only to the model endpoint and the agent's tools, as [the Kubernetes Security manual](/docs/kubernetes_security/) describes.

### With Docker Compose

Compose fits a single host: a lab, a site gateway, or a developer machine. The agent keeps no state, so its service has no volume; the Temporal development server below does, so its history survives a restart. Create the kill switch directory and file:

```console
$ mkdir -p switch && echo true > switch/enabled
```

Put the model API key in `model_api_key.txt` (any placeholder text works with the stub), then save this as `compose.yaml` beside the `Dockerfile`:

```yaml
services:
  agent:
    build: .
    image: registry.example.test/agent-loop:1.0.0
    ports:
      - "127.0.0.1:8080:8080"           # loopback only: /run has no authentication
    environment:
      MODEL_URL: "stub"                 # set to an OpenAI-compatible base URL, for example http://ollama:11434/v1
      MODEL_NAME: "stub"
      MODEL_API_KEY_FILE: /run/secrets/model_api_key
      AGENT_MAX_STEPS: "8"
      AGENT_MAX_TOKENS: "20000"
      AGENT_PROCESS_TOKEN_BUDGET: "500000"
      AGENT_SWITCH_FILE: /etc/agent/enabled
    secrets:
      - model_api_key
    volumes:
      - ./switch:/etc/agent:ro          # holds the file "enabled"; write "false" to stop all runs
    read_only: true
    healthcheck:
      test: ["CMD", "python3", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8080/healthz')"]
      interval: 15s
      timeout: 3s
      retries: 3
    deploy:
      resources:
        limits:
          cpus: "0.5"
          memory: 256M
    restart: unless-stopped

secrets:
  model_api_key:
    file: ./model_api_key.txt
```

Start it:

```console
$ docker compose up -d
```

Check that the container reports `healthy`:

```console
$ docker compose ps
```

Send a task:

```console
$ curl -s -X POST http://localhost:8080/run -d '{"task": "What is 2 plus 3?"}'
{"status": "done", "answer": "The answer is 5.", "steps": 2, "tokens": 115}
```

To stop every run, write `false` to the switch file. Because the directory is bind-mounted, the change takes effect on the next request:

```console
$ echo false > switch/enabled
```

Confirm the service now refuses work:

```console
$ curl -s -w ' %{http_code}\n' http://localhost:8080/readyz
{"enabled": false, "spent": 115, "budget": 500000} 503
```

For durable execution on one host, run the Temporal development server with a named volume for its SQLite history. Save this as `compose.yaml` in a separate directory:

```yaml
services:
  temporal:
    image: temporalio/temporal:1.10.2
    command: ["server", "start-dev", "--ip", "0.0.0.0", "--db-filename", "/home/temporal/temporal.db"]
    ports:
      - "127.0.0.1:7233:7233"   # gRPC frontend that workers and clients dial; no authentication
      - "127.0.0.1:8233:8233"   # web UI
    volumes:
      - temporal-data:/home/temporal
    healthcheck:
      test: ["CMD", "temporal", "operator", "cluster", "health", "--address", "127.0.0.1:7233"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  temporal-data:
```

Start it from that directory:

```console
$ docker compose up -d
```

Confirm it reports `healthy`:

```console
$ docker compose ps
```

The development server is a single process on SQLite; Temporal documents it for development, not production. Run the Helm chart against a managed database when runs matter.

These are lab starting points. The Compose files publish their ports on the loopback address only, because `/run` and the development Temporal server accept any caller; Docker's default `"8080:8080"` form publishes on every host interface. Before you expose either beyond the host, add caller authentication and authorization, so only permitted callers can spend the model credentials or invoke the tools. TLS by itself does not decide who may call. For production, also put TLS in front of the agent's HTTP port and on Temporal's frontend ([the TLS Certificates manual](/docs/tls_certificates/)), deliver the API key and database password from a secret store ([the Secrets manual](/docs/secrets/)), back up the Temporal or checkpoint database ([the Backup and Recovery manual](/docs/backup_recovery/)), and run more than one replica of every Temporal service.

## Evaluate, Trace, and Measure Cost

A deployed agent changes behavior whenever its model, prompt, tools or context strategy changes, often with no code diff to review. Measurement protects you: offline evaluations before a change ships, traces after, and cost per task in both. [The LLMs and Agents manual](/docs/llms_agents/) covers building and grading an evaluation set (also called a golden set); this section runs one against an agent.

### Regression Tests for Prompts and Tools

An agent evaluation checks the status (did the loop finish or hit a cap), the path (how many steps), and the cost, not only the answer. Save this as `eval_agent.py` beside `agent_loop.py`:

```python
"""Run an evaluation set through the agent several times; fail on any regression."""
import os
import sys

from agent_loop import run_agent

CASES = [
    {"task": "What is 2 plus 3?", "status": "done", "answer_has": "5", "max_steps": 3},
    {"task": "Check the time forever", "status": "repeating"},   # the halt must still fire
]
RUNS = 3
USD_PER_MTOK = float(os.environ.get("USD_PER_MTOK", "0"))  # your blended price per million tokens

failures, tokens = 0, 0
for case in CASES:
    for run in range(RUNS):
        result = run_agent(case["task"])
        tokens += result["tokens"]
        ok = (result["status"] == case["status"]
              and case.get("answer_has", "") in (result.get("answer") or "")
              and result["steps"] <= case.get("max_steps", 99))
        failures += not ok
        print(f"{'PASS' if ok else 'FAIL'} run {run + 1}: {case['task']!r} -> {result['status']}")
print(f"{failures} failures, {tokens} tokens, ${tokens * USD_PER_MTOK / 1e6:.4f}")
sys.exit(1 if failures else 0)
```

Run it with an example price of 3 dollars per million tokens; use your provider's real price for your model:

```console
$ USD_PER_MTOK=3 python3 eval_agent.py
PASS run 1: 'What is 2 plus 3?' -> done
PASS run 2: 'What is 2 plus 3?' -> done
PASS run 3: 'What is 2 plus 3?' -> done
PASS run 1: 'Check the time forever' -> repeating
PASS run 2: 'Check the time forever' -> repeating
PASS run 3: 'Check the time forever' -> repeating
0 failures, 1149 tokens, $0.0034
```

The second case tests the harness itself: if a change breaks the repeat detector, the evaluation fails before production does. Each case runs three times because a real model's output varies from run to run. The script exits nonzero on any failure, so it works as a continuous integration (CI) gate, a pipeline step that blocks the change ([the Pipelines manual](/docs/pipelines/)); run it on every change to a prompt, tool description, model ID, framework version or stop condition. Treat a case that flips between pass and fail the way [the Testing manual](/docs/testing/) treats a flaky test.

### Trace Every Model Call and Tool Call

Logs tell you a run failed; a trace tells you which step, after how long, and with what input. A **trace** is the record of one run, made of **spans**: each span is one timed operation (a model call, a tool call) with a name, a start time, a duration and attributes. OpenTelemetry, which [the OpenTelemetry manual](/docs/opentelemetry/) covers end to end, defines GenAI (generative AI) semantic conventions: standard span names and attributes for model calls, tool calls and agent runs, so any backend can read them. Two facts shape how you adopt them. Their status is **Development**, meaning names can still change. And they have moved out of the main semantic conventions repository into their own, `open-telemetry/semantic-conventions-genai`, which tagged its first release, v0.1.0, on 2026-11-21; the GenAI pages on opentelemetry.io now point there.

The conventions name spans by operation:

| Operation | `gen_ai.operation.name` | Span Name |
| --- | --- | --- |
| A model call | `chat` (or another inference operation) | `chat {gen_ai.request.model}` |
| A tool call | `execute_tool` | `execute_tool {gen_ai.tool.name}` |
| An agent run, model-driven | `invoke_agent` | `invoke_agent {gen_ai.agent.name}` |
| A workflow run, application-driven | `invoke_workflow` | per the framework's conventions |

Token usage goes in `gen_ai.usage.input_tokens` and `gen_ai.usage.output_tokens` (with cache and reasoning variants), and tool arguments and results go in `gen_ai.tool.call.arguments` and `gen_ai.tool.call.result`, which are opt-in because they can carry sensitive data. Many frameworks already emit these spans; for the plain loop, you wrap the two functions yourself.

Install the OpenTelemetry SDK, pinned:

```console
$ python3 -m pip install opentelemetry-sdk==1.46.1
```

Save this as `traced_loop.py` beside `agent_loop.py`. It prints spans to the console. In production, replace the console exporter with an OpenTelemetry Protocol (OTLP) exporter that sends spans to an OpenTelemetry Collector, as the OpenTelemetry manual shows:

```python
"""Wrap each model call and tool call in a span named by the GenAI conventions."""
import os

from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import ConsoleSpanExporter, SimpleSpanProcessor

import agent_loop

provider = TracerProvider()
provider.add_span_processor(SimpleSpanProcessor(ConsoleSpanExporter()))
trace.set_tracer_provider(provider)
tracer = trace.get_tracer("agent-loop")

plain_call_model, plain_run_tool = agent_loop.call_model, agent_loop.run_tool

def call_model(messages):
    with tracer.start_as_current_span(f"chat {agent_loop.MODEL_NAME}") as span:
        span.set_attribute("gen_ai.operation.name", "chat")
        span.set_attribute("gen_ai.provider.name", os.environ.get("MODEL_PROVIDER", "stub"))
        span.set_attribute("gen_ai.request.model", agent_loop.MODEL_NAME)
        message, used = plain_call_model(messages)
        span.set_attribute("agent.tokens.total", used)  # see the note on usage attributes
        return message, used

def run_tool(name, arguments):
    with tracer.start_as_current_span(f"execute_tool {name}") as span:
        span.set_attribute("gen_ai.operation.name", "execute_tool")
        span.set_attribute("gen_ai.tool.name", name)
        return plain_run_tool(name, arguments)

agent_loop.call_model, agent_loop.run_tool = call_model, run_tool

with tracer.start_as_current_span("invoke_agent agent-loop") as span:
    span.set_attribute("gen_ai.operation.name", "invoke_agent")
    span.set_attribute("gen_ai.agent.name", "agent-loop")
    print(agent_loop.run_agent("What is 2 plus 3?"))
```

Run it:

```console
$ python3 traced_loop.py
```

The console shows one `invoke_agent agent-loop` span with no parent, and under it `chat stub`, `execute_tool add` and a second `chat stub`. The minimal loop knows only a total token count, so the example records it under a custom name; when your server reports input and output tokens separately, record them as `gen_ai.usage.input_tokens` and `gen_ai.usage.output_tokens`, which backends aggregate. Set `gen_ai.provider.name` to the convention's well-known value for your provider when one exists.

### Measure Cost Per Task, Not Per Call

Cost is tokens times price, summed over every call in a run, including retries and subagents. Three numbers tell you whether an agent is affordable:

- **Cost per run**: total tokens per run times your price, from the trace or the loop's own count. Look at the distribution, not only the average: a few very long runs can cost more than all the short runs together.
- **Cost per successful task**: total spend divided by tasks that passed. A cheaper model that needs twice the steps, or fails half the time, is not cheaper.
- **Spend per hour against a limit**: an alert on the rate of spend catches a runaway loop or a burst of retries within minutes instead of at month end.

## Run Agents in Production

With the service deployed and measured, five practices keep it running:

- **Pin everything that changes behavior**: the model ID, framework versions, the chart version and the base image. Run the evaluation set before you change any of them.
- **Enforce permissions in the harness, not the prompt.** Allowlists, approval gates and scoped credentials live in code; [the MCP Agents manual](/docs/mcp_agents/) covers scoping tools.
- **Keep budgets in three places**: a per-run cap in the loop, a per-process budget in the service, and a hard spending limit at the provider.
- **Back up state that resumes runs.** The Temporal database and any PostgreSQL checkpointer hold runs in progress.
- **Plan for disconnection.** Point `MODEL_URL` at a local Ollama or vLLM server from [the LLMs and Agents manual](/docs/llms_agents/) and mirror images and packages locally; LangGraph, Temporal and the minimal loop then need no outside service.

## Failure Modes and Fixes

Agent failures look like ordinary service failures from the outside. Each entry starts from what you see, gives the likely causes with the most likely first, the check that tells them apart, and the fix. If spend is climbing while you diagnose, stop every run first with [Stop Every Run Now](#stop-every-run-now).

### The Agent Loops Forever

Symptom: a run never returns, or returns only when a cap fires, and the trace shows the same tool called again and again.

Likely causes, most likely first: no step cap (or a default so high it never fires, as with LangGraph's 10,007 super-steps); a tool that returns a bare failure, so the model retries the same call; a task with no natural end ("keep checking").

Check which cap ended the recent runs. The per-run log lines from `serve.py` carry each run's status. This reads the last hour from every replica (`--tail=-1` is needed because a label selector otherwise shows only 10 lines per pod):

```console
$ kubectl -n agents logs -l app=agent-loop --since=1h --tail=-1 --prefix
```

A status of `repeating` means identical calls with identical arguments: look at the tool's error text. A status of `max_steps` or `token_budget` with varied calls in the trace means the run never converged: look at the task or the prompt. Fix it by setting a step cap from your evaluation data, making tool errors say what went wrong and what is allowed, adding a repeat detector, and giving open-ended tasks an explicit finish condition.

### Costs Spike Overnight

Symptom: the provider's usage page shows a jump in spend, often with no rise in requests.

Likely causes: a runaway loop without a token budget; retries stacked on retries (an SDK's built-in retries inside a Temporal activity with unlimited attempts); compaction that stopped, so every call carries the full transcript; a job that starts more subagents than intended.

Find the expensive runs by sorting traces by tokens, or read the service's per-run log lines from every replica, which carry each run's status, steps and tokens:

```console
$ kubectl -n agents logs -l app=agent-loop --since=12h --tail=-1 --prefix
```

Then check the top runs' step counts and statuses, and the retry attempts in their traces or workflow histories. Fix it by capping attempts on model-call activities, keeping retries in one layer only, adding per-run token budgets, and setting a spending limit and a spend-rate alert at the provider.

### Runs Fail at the First Model Call

Symptom: a request to `/run` gets no response at all (without `-s`, `curl` prints `curl: (52) Empty reply from server`), and the service log shows a Python traceback ending in `urllib.error.HTTPError` or `urllib.error.URLError`.

Likely causes: `MODEL_URL` is wrong (a missing `/v1` on an Ollama or vLLM base URL gives HTTP 404); the API key file holds the wrong key (HTTP 401), or the file named by `MODEL_API_KEY_FILE` does not exist (the traceback ends in `FileNotFoundError` instead); the model named in `MODEL_NAME` is not served; the server is unreachable from the pod (a NetworkPolicy, DNS, or a stopped server). The minimal loop does not catch these errors, so the request handler fails and the connection closes with no reply.

Ask the model server which models it serves, from a machine or pod that can reach it. This example uses a local Ollama; replace the URL with your `MODEL_URL`:

```console
$ curl -s http://localhost:11434/v1/models
```

A JSON list of models means the address works: compare the names with `MODEL_NAME`, then check the key file. A connection error means the address or the network is wrong. Fix `MODEL_URL`, `MODEL_NAME` or the Secret, then restart the pods so they read the new values.

### A Crash Loses the Run

Symptom: a pod restart, eviction or deploy ends a long run, and the client gets an error or nothing; restarting the run repeats work already done.

Cause: the run's progress lives in process memory, as in the minimal loop and an uncheckpointed graph. Check whether the run's state exists outside the process: for a graph, a checkpoint for the thread; for a durable workflow, a workflow history:

```console
$ temporal workflow show -w <workflow-id>
```

Fix it by adding a persistent checkpointer (`PostgresSaver`) to a graph and resuming by thread ID, or by moving the loop into a durable workflow so a new worker continues from the last completed activity. For runs that keep no state outside the process, handle SIGTERM (stop accepting new runs, finish the current ones) and set `terminationGracePeriodSeconds` (30 seconds by default) above the length of your longest such run, so a deploy lets them finish.

### A Workflow Starts but Never Makes Progress

Symptom: `durable_agent.py start` waits with no output, and the web UI shows the workflow as Running with no new activities.

Likely causes: no worker polls the task queue (the worker is stopped, it uses a different queue name, or it connects to a different server address or Temporal namespace); a worker with changed workflow code fails every workflow task with a nondeterminism error.

List the workers that recently polled the queue:

```console
$ temporal task-queue describe --task-queue agent-loop
```

An empty list, or a last access time several minutes old, means no worker is polling that queue: start one with the same queue name and server address. If workers are listed, read the history with `temporal workflow show -w <workflow-id>`. A `WorkflowTaskFailed` event with a nondeterminism error means the workflow code changed while runs were still open. Roll the workers back to the old code, or add the change behind `workflow.patched()` as [Cap Retries and Make Tools Safe to Repeat](#cap-retries-and-make-tools-safe-to-repeat) describes.

### A Resumed Run Repeats a Side Effect

Symptom: after a retry, a resume or a crash, a ticket is opened twice, a message is sent twice, or a record is duplicated.

Causes: a LangGraph node with a side effect before `interrupt()` runs again from its first line on resume; a Temporal activity that finished but crashed before reporting is retried; a client retry started a second run. Two `execute_tool` spans in one run point to a retry or a resume; two separate runs point to the client. Move side effects after the interrupt or into their own node, give every side-effecting tool an idempotency key, and start runs with a meaningful workflow ID so duplicates are rejected.

### The Graph Stops With GraphRecursionError

Symptom: a LangGraph run fails with `Recursion limit of <n> reached without hitting a stop condition`.

Cause: the run took more super-steps than `recursion_limit` allows, because the task needs more steps than you budgeted or a conditional edge keeps routing back into a cycle. Read the thread's checkpoint history (`graph.get_state_history(config)`) to see which nodes repeated. A cycle that never converges is [The Agent Loops Forever](#the-agent-loops-forever); if successful runs need more steps, raise the limit to the measured need plus a margin.

### Temporal Pods Crash Loop After the Helm Install

Symptom: `helm upgrade --install` does not return before its timeout and the schema job's pod keeps restarting, or `kubectl -n temporal get pods` shows the frontend, history or matching pods in `CrashLoopBackOff`.

Likely causes: the `temporal-db-secret` Secret was missing when the chart ran; the `connectAddr` database address does not resolve or refuses connections; the database user cannot create the databases or schema. Read the schema job's log first, because the server pods are not created, or fail, until it succeeds:

```console
$ kubectl -n temporal logs job/temporal-schema --all-containers
```

Fix the Secret or the connection details in `values.yaml`, then rerun `helm upgrade --install` with the same pinned version.

### Every Request Returns 503

Symptom: `POST /run` and `/readyz` both return 503, and the Kubernetes Service has no ready endpoints.

Causes: the kill switch is set to `false`, the switch file is missing (the service fails closed), or the process spent its token budget. The readiness body says which. The Service does not route to pods that are not ready, so connect to one pod directly. In a separate terminal, forward a port to the Deployment:

```console
$ kubectl -n agents port-forward deployment/agent-loop 8080:8080
```

Read the readiness body:

```console
$ curl -s http://127.0.0.1:8080/readyz
```

If `enabled` is false, check the ConfigMap and allow for the kubelet sync delay. If `spent` reached the budget, find out why before you raise it. A restart resets the counter, so restarting hides the cause instead of fixing it.

### Answers Get Worse as Runs Get Longer

Symptom: short runs succeed, long runs drift: the agent forgets an early instruction, repeats work, or confuses similar files, with no error.

Cause: the context window filled with old tool results and dead ends, or compaction dropped a detail that mattered. A steady climb in tokens per call with no compaction is the sign. Apply the techniques in [Keep the Context Window Small](#keep-the-context-window-small) and re-run the evaluation set after each change.

## Choosing a Loop, a Harness, a Graph, or a Durable Workflow

These four are layers, not rivals: a durable workflow can run a graph, a graph can contain a loop, and a harness SDK wraps a loop. Choose the smallest stack that meets the requirement, and add a layer only when a named failure demands it.

| You Need | Choose | Because | Skip It When |
| --- | --- | --- | --- |
| A short task, a few tools, one process | A plain loop | A hundred lines you can read, test and budget | You are about to rebuild permissions, sessions and tracing yourself |
| Permissions, sessions, subagents, tracing, built-in tools | A harness SDK | It removes code you would otherwise maintain | It hides the prompts and loop you need to debug, or ties you to one vendor's features |
| Fixed steps, mandatory approvals, a reviewable path, pause and resume | A graph framework with a persistent checkpointer | Control flow is explicit, testable per node, and resumable by thread ID | The path depends on tool results and you would be drawing a loop as a graph |
| Long runs, real side effects, survival across crashes and deploys | A durable workflow engine | Recorded steps are not repeated, retries are policy, runs resume on any worker; side-effecting tools still need idempotency keys | Runs take seconds and have no side effects; the engine is a cluster and a database to operate |

Most teams end up with one of two shapes: a plain loop or harness SDK for interactive work measured in seconds, and a durable workflow (sometimes running a graph) for anything long, scheduled or side-effecting. Revisit the choice with data from your traces, not with the latest release announcement.

## Quick Reference

The commands and settings from this manual that you come back for.

### Stop Every Run Now

The kill switch in [Wrap the Loop in a Service](#wrap-the-loop-in-a-service) refuses new runs and stops runs in progress at their next step. Scaling to zero requests termination of every agent pod without waiting for the kubelet to update the mounted ConfigMap. Termination takes up to the grace period, and remote operations already accepted may continue, so confirm the pods have stopped and revoke the API key at the provider when new external work must stop.

| Where | Stop Every Run | Allow Runs Again |
| --- | --- | --- |
| Kubernetes, kill switch | `kubectl -n agents patch configmap agent-switch --type merge -p '{"data":{"enabled":"false"}}'` | The same command with `"true"` |
| Kubernetes, terminate pods | `kubectl -n agents scale deployment/agent-loop --replicas=0` | Scale back to the previous replica count |
| Docker Compose | `echo false > switch/enabled` | `echo true > switch/enabled` |
| Every deployment | Set or lower the spending limit on the API key at your model provider | Raise the limit after you find the cause |

### Stop Conditions

| Control | Setting Here | Framework Equivalent |
| --- | --- | --- |
| Step cap | `AGENT_MAX_STEPS` (8) | OpenAI Agents SDK `max_turns` (default 10); LangGraph `recursion_limit` (default 10,007) |
| Token budget per run | `AGENT_MAX_TOKENS` (20000) | A token field in graph state checked by a routing function |
| Wall clock per run | `AGENT_MAX_SECONDS` (120) | Temporal `start_to_close_timeout` per activity |
| Repeat detector | `MAX_REPEATS` (3 identical calls) | None built in; add it to the harness |
| Token budget per process | `AGENT_PROCESS_TOKEN_BUDGET` (500000) | A spending limit at the model provider |
| Retries | `RetryPolicy(maximum_attempts=5)` | Temporal default: 1 s initial, backoff 2.0, max 100x initial, unlimited attempts |
| Kill switch | ConfigMap `agent-switch`, key `enabled` | `kubectl scale --replicas=0` to terminate the pods |

### Commands

| Task | Command |
| --- | --- |
| Run the minimal loop | `python3 agent_loop.py "What is 2 plus 3?"` |
| Resume a paused graph run | `python3 graph_agent.py <thread-id> resume yes` |
| Start a lab Temporal server | `docker run --rm -p 127.0.0.1:7233:7233 -p 127.0.0.1:8233:8233 temporalio/temporal:1.10.2 server start-dev --ip 0.0.0.0` |
| Start a Temporal worker | `python3 durable_agent.py worker` |
| Start a durable run | `python3 durable_agent.py start <workflow-id> "<task>"` |
| Show a workflow's history | `temporal workflow show -w <workflow-id>` |
| List workers polling a task queue | `temporal task-queue describe --task-queue agent-loop` |
| Install Temporal on Kubernetes | `helm upgrade --install temporal temporal/temporal --version 1.9.0 --namespace temporal -f values.yaml --timeout 900s` |
| Test the Temporal install | `helm test temporal --namespace temporal` |
| Deploy the agent | `kubectl apply -f agent-manifests.yaml` |
| Read per-run log lines from every replica | `kubectl -n agents logs -l app=agent-loop --since=1h --tail=-1 --prefix` |
| Check why the service refuses work | `curl -s http://127.0.0.1:8080/readyz` |
| Run the agent with Compose | `docker compose up -d`, then `docker compose ps` |
| Run the evaluation gate | `USD_PER_MTOK=<price> python3 eval_agent.py` |

## Sources

- [Yao and others, ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629): the reason-and-act tool loop pattern.
- [Anthropic, Building Effective Agents](https://www.anthropic.com/engineering/building-effective-agents): the workflow and agent definitions, the five workflow patterns, starting simple, and iteration caps as stopping conditions.
- [Anthropic, How We Built Our Multi-Agent Research System](https://www.anthropic.com/engineering/multi-agent-research-system): the 4 times and 15 times token figures, error compounding, and where multi-agent designs fit poorly.
- [Anthropic, Effective Context Engineering for AI Agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents): the context engineering definition, compaction, tool result clearing, structured notes and subagents.
- [LangGraph repository](https://github.com/langchain-ai/langgraph) and [overview](https://docs.langchain.com/oss/python/langgraph/overview): the MIT license, the 1.3.3 release, and the framework's description of itself.
- [LangGraph Graph API](https://docs.langchain.com/oss/python/langgraph/graph-api), [checkpointers](https://docs.langchain.com/oss/python/langgraph/checkpointers) and [interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts): state, edges, reducers, the 10,007 default recursion limit, super-steps, production checkpointers, `Command(resume=...)` and node re-execution on resume.
- [LangSmith standalone Agent Server](https://docs.langchain.com/langsmith/deploy-standalone-server): the license key, PostgreSQL and Redis requirements, and license-check egress for the hosted offering.
- [OpenAI Agents SDK, running agents](https://openai.github.io/openai-agents-python/running_agents/): the runner loop, `max_turns` and `MaxTurnsExceeded`.
- [Claude Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview): the Claude Code harness as a library, its capabilities, and its license terms.
- [Microsoft Agent Framework overview](https://learn.microsoft.com/en-us/agent-framework/overview/): agents versus workflows, the harness agent, and succession from Semantic Kernel and AutoGen.
- [Google ADK workflow agents](https://adk.dev/agents/workflow-agents/): deterministic workflow agents and their deprecation in favor of graph-based workflows.
- [Temporal retry policies](https://docs.temporal.io/encyclopedia/retry-policies): default activity retry values and the fact that workflows do not retry by default.
- [Temporal Activity definition](https://docs.temporal.io/activity-definition) and [Workflow definition](https://docs.temporal.io/workflow-definition): idempotent activities, idempotency keys from run ID and activity ID, and deterministic workflow code.
- [Temporal CLI server commands](https://docs.temporal.io/cli/server): the `temporal server start-dev` development server.
- [Temporal CLI task-queue commands](https://docs.temporal.io/cli/task-queue): `temporal task-queue describe` and the pollers it lists.
- [Temporal Python failure detection](https://docs.temporal.io/develop/python/failure-detection) and [Python versioning](https://docs.temporal.io/develop/python/versioning): non-retryable `ApplicationError`, nondeterminism errors, and `workflow.patched()`.
- [`temporalio/temporal` on Artifact Hub](https://artifacthub.io/packages/helm/temporalio/temporal) and the [`temporalio/helm-charts` repository](https://github.com/temporalio/helm-charts): the official chart, version 1.9.0 with Temporal Server 1.32.3, persistence settings and existing-Secret handling.
- [DBOS Transact for Python](https://github.com/dbos-inc/dbos-transact-py) and the [Restate license](https://github.com/restatedev/restate/blob/main/LICENSE): alternative durable execution engines and their licenses.
- [OpenTelemetry GenAI semantic conventions repository](https://github.com/open-telemetry/semantic-conventions-genai): Development status, span names for `chat`, `execute_tool`, `invoke_agent` and `invoke_workflow`, and usage and tool attributes.
- [Kubernetes ConfigMaps](https://kubernetes.io/docs/concepts/configuration/configmap/): how mounted ConfigMap updates propagate, and why `subPath` mounts do not update.
- [kubectl logs reference](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/): the `--selector`, `--tail` (10 lines per pod by default with a selector), `--since` and `--prefix` flags.
- [Ollama OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility): the `/v1/chat/completions` endpoint with tool support used by the minimal loop.
