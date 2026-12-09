---
title: "Testing Field Manual"
description: "The pyramid, test doubles, table-driven tests, coverage as a signal, infrastructure testing, CI gating, and flaky test triage."
sidebar:
  label: "Testing"
  order: 51
---

## About This Manual

This is a field manual for the discipline of testing, not for one tool, so it leans on decision tables and checklists the way a tool manual leans on commands. Where a real command exists and is worth memorizing (`go test`, `pytest`, `shellcheck`, `terraform test`, `molecule`), it is shown exactly as you would type it.

Commands shown were run or checked against: Go 1.27 (current stable; Go follows a February and August release cadence, so 1.28 is due February 2027), pytest 9.2, Hypothesis 6.170, rapid 1.3.0, mutmut 3.8, bats-core 1.14.0, ShellCheck 0.11, hadolint 2.15.1, yamllint 1.38.0, Terraform 1.17 and OpenTofu 1.13, Molecule 26.10, and container-structure-test 1.22. Checked and current as of 2026-12-09.

Every property this manual claims for a test (fast, deterministic, that it can fail) is something you can verify in thirty seconds, not something to take on faith. Verify it.

## Proof Over Hope

Hope is believing something works because nothing has shown otherwise. Proof is having watched it fail under conditions you control and then watched it pass. A green pipeline is evidence only to the degree its checks could have gone red. A test you have never seen fail is an assertion that happens to pass, and a disaster recovery plan you have never executed is a document, not a capability.

Proof has a price that varies by layer: a unit test costs milliseconds and proves a narrow claim, a chaos experiment costs a planned afternoon and proves a broad one. The craft is spending that budget where your actual risks live, which is what [CI Gating Discipline](#ci-gating-discipline) and the closing checklist are for.

## The Test Pyramid, Plainly

Tests exist to let you change software without fear. A system with no tests is not untested; it is tested by its users, in production, after the change has shipped, which is the slowest and most expensive feedback loop there is.

### What a Defect Costs, by Where You Catch It

| Stage Found | What It Costs |
| --- | --- |
| While typing (editor, compiler, linter) | Seconds; you still hold the whole context in your head |
| Unit test run, before commit | A minute; the change is small and you know what you touched |
| CI on the pull request | Minutes to an hour, plus a context switch |
| Integration or staging environment | Hours; several changes are mixed together and someone must bisect |
| Production | Detection time, diagnosis under pressure, rollback or hotfix, customer impact, and possibly data repair no rollback can undo |

The curve is steeper for platforms than for application code, for two reasons: blast radius (a bad base image or admission policy hits every team at once) and irreversibility (a dropped column, a replaced stateful resource, a bricked unreachable device cannot be fixed by redeploying the previous version). The famous "100x more expensive in production" multiplier traces back to 1970s and 1980s waterfall studies and should not be quoted as a precise number; the shape of the curve is real, the multiplier is folklore.

### Three Shapes, One Agreement

| Shape | Base | Argues | Drawn From |
| --- | --- | --- | --- |
| Pyramid (Cohn, Fowler) | Many fast unit tests | Lower tests are cheaper, faster, and localize failures precisely | General-purpose backend systems |
| Trophy (Kent C. Dodds) | Static analysis, then a fat middle of integration tests | In UI code the units are trivial; bugs live in how components interact | JavaScript front ends |
| Honeycomb (Spotify) | Many integration tests through the real API, few spanning multiple services | A microservice's internal logic is small; its risk lives at its boundaries | Microservices |

All three agree on one thing: few broad, slow, multi-system tests. Nobody argues for an ice-cream cone of manual and end-to-end tests over a thin base. They disagree about the middle, and the disagreement is mostly about what a "unit" is in a given system. The working rule: put each test at the lowest level that can catch the defect you are worried about, and let your suite's shape follow from where your risks actually live.

### Scope and Size Are Different Axes

Google's testing practice distinguishes test **scope** (how much code a test exercises: a unit, a component with real collaborators, or the whole system) from test **size** (what resources the test may consume: *small* runs in one process with no network, sleeps, or real file system; *medium* may use multiple local processes; *large* may use anything, including remote systems). The properties you actually want, speed and determinism, come from size, not scope. A test of a whole HTTP service that runs in-process against an in-memory fake is broad in scope and small in size. A "unit test" that quietly opens a socket to a shared database is narrow in scope and large in size, and it will be flaky.

### Five Properties, Plus the One Underneath

| Property | What it means | How you lose it |
| --- | --- | --- |
| Fast | Runs on every save | Network, disk, sleeps |
| Deterministic | Same code, same result, every run | Time, randomness, concurrency, ordering, shared state, external systems |
| Isolated | Passes alone, in any order, in parallel | Hidden setup another test left behind |
| Readable | A tired on-call engineer can diagnose the failure without a debugger | `assertion failed` instead of `Parse("9000-8000") = {9000 8000}, want an error` |
| Fails for one reason | You know what broke without a debugger | One test checking fifteen unrelated things |

Underneath all five: **a test must be able to fail.** Before you trust a new test, break the code it covers (invert a comparison, delete the fix) and watch it go red. A test you have never seen fail may be asserting nothing, testing the wrong file, or not running at all.

## Unit, Integration, and End-to-End

| Kind | Exercises | Real dependencies | Catches | Typical size |
| --- | --- | --- | --- | --- |
| Unit | One behavior through its public interface | None; fakes or stubs for anything slow or nondeterministic | Logic bugs: wrong boundary, wrong branch, wrong calculation | Small |
| Integration | Your component plus at least one real dependency it does not control | Yes, scoped to one or two: a database, a broker, another service's API | Seams: SQL that is wrong for the engine, a serialization mismatch, a mock that lied | Medium |
| End-to-end | The whole system through the real UI or public API | Everything, deployed the way production is | Wiring mistakes, integration gaps between teams, deployment defects that only exist assembled | Large |

### Go: go test

A unit is a piece of behavior small enough to reason about in isolation, tested through its public interface. It is not "a class" or "a function": if you define the unit as a class and mock every collaborator, your tests encode the current decomposition, and the first refactor that moves a responsibility breaks dozens of them even though behavior did not change. Test the narrowest public surface that expresses a behavior, and use real collaborators wherever they are fast and deterministic.

The idiomatic Go test is table-driven: a slice of cases, one loop, `t.Run` giving each case its own named subtest.

```go
func TestParse(t *testing.T) {
	tests := []struct {
		name    string
		in      string
		want    Range
		wantErr bool
	}{
		{name: "single port", in: "443", want: Range{443, 443}},
		{name: "span", in: "8000-8010", want: Range{8000, 8010}},
		{name: "reversed", in: "9000-8000", wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := Parse(tc.in)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("Parse(%q) = %v, want an error", tc.in, got)
				}
				return
			}
			if err != nil || got != tc.want {
				t.Errorf("Parse(%q) = %v, %v, want %v", tc.in, got, err, tc.want)
			}
		})
	}
}
```

Run every test in the module:

```console
$ go test ./...
```

Run one subtest, verbosely:

```console
$ go test -run 'TestParse/reversed' -v ./...
```

Run with the race detector and shuffled test order, both of which belong in every CI job:

```console
$ go test -race -shuffle=on ./...
```

A concurrency bug that passes most runs is exactly the bug that ships. In the source lab, an unsynchronized counter passed twenty runs out of twenty without `-race` and failed on the first run with it. Run `-race` for every package with goroutines; it costs 2 to 20 times the runtime, which is affordable for a unit suite.

Integration tests need a real dependency, so keep them behind a build tag and out of the default `go test ./...`:

```console
$ go test -tags integration ./...
```

### Python: pytest

A fixture supplies a test with something it needs. `tmp_path` gives each test its own directory; `monkeypatch` changes an environment variable or attribute and undoes it afterward; `@pytest.mark.parametrize` is pytest's table-driven test, with an `id` per case so failures and `-k` selections stay readable.

```python
@pytest.mark.parametrize(
    ("names", "keep", "want"),
    [
        pytest.param([], 3, [], id="no-backups"),
        pytest.param(["a", "b", "c"], 2, ["a"], id="unsorted-input"),
    ],
)
def test_expired(names, keep, want):
    assert expired(names, keep) == want
```

Run the suite quietly:

```console
$ pytest -q
```

Deselect tests tagged slow:

```console
$ pytest -m "not slow"
```

Run in parallel across all cores (needs pytest-xdist):

```console
$ pytest -n auto
```

Show the ten slowest tests, so a slow stage gets a name and an owner:

```console
$ pytest --durations=10
```

Add pytest-randomly early; it shuffles test order and reseeds random generators on every run, which flushes out hidden order dependence before it reaches production.

### Shell: ShellCheck and bats

Shell scripts run your deploys, backups, and bootstrap paths, and a cleanup script that looks reasonable can still delete the wrong directory:

```console
$ shellcheck cleanup.sh
```

```text
In cleanup.sh line 3:
cd $backup_dir
^------------^ SC2164 (warning): Use 'cd ... || exit' or 'cd ... || return' in case cd fails.
```

SC2164 is the one that loses data: if the directory does not exist, `cd` fails silently, the script keeps running in whatever directory it started in, and deletes that directory's files instead. Run ShellCheck before any bats test; a script that is not ShellCheck-clean is not ready to be tested, it is ready to be fixed.

bats-core tests shell scripts in Bash, stubbing external commands by putting a fake first on `PATH`:

```console
$ bats test/
```

```text
1..3
ok 1 names the archive after the host and time
ok 2 missing host exits 2 with usage
ok 3 rejects a host name with a slash
```

The structure that makes a script testable is the same structure that makes a Go function testable: all logic in functions, exit through `return`, and every destructive action going through something you can replace in a test.

## Test Doubles, Without Jargon Worship

A test double is anything that stands in for a real collaborator. The five names matter because each answers a different question, not because the vocabulary is impressive.

| Double | What it does | Reach for it when |
| --- | --- | --- |
| Dummy | Fills a parameter, never used | A constructor demands an argument the behavior under test never touches |
| Stub | Returns canned answers | You need to force a state: a clock at a fixed time, a lookup that returns "not found" |
| Spy | A stub that also records how it was called | The behavior is an outgoing effect (an alert sent) and you assert on what happened afterward |
| Mock | Preprogrammed with expectations; fails the test if calls do not match | The interaction itself is the contract you care about, and you accept the coupling |
| Fake | A working, simplified implementation (in-memory store, fake clock) | You want realistic behavior without the real dependency's cost; the best default for databases, queues, and clocks |

### The Failure Mode: Over-Mocking

Over-mocking is what happens when every collaborator in every test is a strict mock. The symptoms are recognizable: tests restate the implementation line by line ("expect `GetUser` with 42, then expect `Save`"); a refactor that preserves behavior breaks dozens of them; tests pass while production fails, because the mock encodes what the author believed the dependency does and the author was wrong; setup dwarfs the assertion.

The remedy is a preference order, not "never mock":

1. Use the real implementation when it is fast and deterministic.
2. Use a fake when the real thing is slow or external; best of all, have the team that owns the dependency publish and maintain the fake.
3. Use a stub or spy to force a state or observe an outgoing effect.
4. Use a strict mock only when the interaction itself is the contract.

And one structural rule: **only mock types you own.** Wrap a third-party client in a narrow interface of your own, test your code against a double of that interface, and test the wrapper itself against the real thing or a container in an integration test. The mock then describes your intent, not the vendor's API.

The most valuable test for a collaborator you stub is usually not the happy path. Prove what the watcher does when the pager is down, not just when it succeeds; a failure path untested tends to become a silent loop or a crash the first time it actually fires.

## Property-Based Testing, in Brief

Example-based tests check the cases you thought of. A **property** is a statement that must hold for every valid input, not just the one you wrote down, and a property testing library generates inputs, runs the property, and shrinks any failure to the smallest input that still breaks it.

| Pattern | Statement | Platform example |
| --- | --- | --- |
| Round trip | `decode(encode(x)) == x` | Label sets, config serialization, `Parse(r.String())` |
| Invariant | Some quantity is preserved | A retention calculation keeps exactly `min(n, keep)` items |
| Idempotence | `f(f(x)) == f(x)` | Normalizing a hostname; applying a config twice |
| Oracle | A fast implementation agrees with a slow, obvious one | An optimized CIDR matcher against a loop over the standard library |
| No crash | Any input returns a value or an error, never a panic | Every parser exposed to the network |

In Python, Hypothesis decorates a test with `@given` and a strategy describing valid inputs; in Go, `pgregory.net/rapid` does the same inside `go test` (the standard library's `testing/quick` is frozen with no shrinking, and the older gopter library is inactive). Both found the same class of bug in the source lab: a label encoder that round-tripped cleanly in every example anyone wrote by hand, until the property generator produced a value containing a comma and shrank the failure to a one-character case.

Property testing pays most on pure logic with clear rules: serialization, parsing, state machines. It pays least on code whose correctness is mostly about external effects or UI, where there is no clean property to state. Go also ships coverage-guided fuzzing natively since 1.18 (`FuzzXxx` functions, `go test -fuzz`), which is the right tool specifically for parsers of untrusted bytes; seed it with real examples and commit any crash it finds as a permanent regression test.

## Coverage as a Signal, Not a Goal

```console
$ go test -coverprofile=cover.out ./...
```

```console
$ go tool cover -func=cover.out
```

Coverage answers exactly one question: which code did no test execute? It cannot answer whether the executed code was checked. A function can show 100 percent coverage while a one-line bug (`high < low` changed to `high <= low`) passes the whole suite, because no test case covers the boundary where the two endpoints are equal.

Use coverage two ways, both honest: look at uncovered code during review and decide consciously whether each gap matters, and fail a pull request that lowers coverage of its own changed lines, rather than mandating one global percentage. Google's published guidance treats 60 percent as acceptable, 75 percent as commendable, and 90 percent as exemplary, and warns explicitly against treating the number as a goal. A mandated global target produces tests that execute code without asserting anything.

**Mutation testing** is the honest check coverage cannot give you. A tool makes a small deliberate change to your code (a mutant: flip `<` to `<=`, delete a statement) and reruns your tests. If a test fails, the mutant is killed. If every test still passes, the mutant survived, and you have found behavior your suite does not actually pin down.

```console
$ mutmut run
```

```console
$ mutmut results
```

```console
$ gremlins unleash --timeout-coefficient 30 --workers 2
```

In the source lab, the surviving mutant for a port-range parser was exactly the equal-endpoints case coverage had already shown as 100 percent covered: nothing tests the boundary, so the boundary can move without anyone noticing. Target mutation testing at code that matters (parsers, policy logic, money, access control), run it incrementally against what changed rather than the whole tree every time, and read survivors as a review checklist, never chase the score to 100 percent.

## Testing Infrastructure Code

Infrastructure code is code, with a larger blast radius than most application code: one bad module change can replace a database or open a firewall for every environment at once. Arrange checks so most defects die at the cheap levels.

| Level | What it checks | Tools | Cost per run |
| --- | --- | --- | --- |
| Static analysis | Syntax, known-bad patterns, schema validity | ShellCheck, hadolint, yamllint, tflint, `terraform validate` | Seconds |
| Policy tests | Organizational rules over rendered config or plans | OPA with Conftest, Kyverno CLI | Seconds |
| Unit-style IaC tests | Module logic against mocked or plan-only providers | `terraform test` with `command = plan` and mocks | Seconds to a minute |
| Converge tests | Real execution against a disposable target | Molecule, `terraform test` with apply, Terratest | Minutes, plus cloud cost |
| Smoke and acceptance | The real environment works after a change | Smoke scripts, synthetic checks | Minutes |

Test infrastructure at the cheapest level that can catch the defect you care about. A missing required tag is a policy test, not a real deploy; whether a security group actually blocks a port is a converge or smoke test, because only the cloud can answer that.

### Terraform Plan Checks

`terraform test` (Terraform 1.6 and later; OpenTofu's `tofu test` matches it) runs `.tftest.hcl` files with `run` blocks. The cheapest tests use `command = plan` and check the module's own logic, variable validation, and computed outputs, with no cloud account:

```hcl
run "rejects_oversized_block" {
  command = plan
  variables {
    cidr = "10.0.0.0/8"
  }
  expect_failures = [var.cidr]
}
```

`expect_failures` is the "prove the negative" test for infrastructure: it passes only if that validation actually fails, which is exactly what would catch someone deleting the validation block later.

```console
$ terraform test
```

For modules built on real providers, `mock_provider` and `override_resource` test plan and apply logic with no credentials at all; a mocked provider will accept an instance type that does not exist, so mocks test your module's logic, not the provider's behavior. Keep a small number of real apply tests, in a sandbox account, for what only the provider can tell you.

Export a plan and gate it with policy, which is the step that turns a plan review from inspection into a test:

```console
$ terraform show -json plan.tfplan > plan.json
```

```console
$ conftest test plan.json
```

A `terraform plan` is a prediction computed from state and the provider's schema. Reviewing it is valuable and catches the change that would replace a database, but it is inspection, not a test: it cannot know the cloud will reject an instance type in that region, it skips every `(known after apply)` attribute entirely, and a 400-line plan reviewed at the end of a day gets skimmed. Make plans testable, not merely readable, by running policy against the exported JSON.

### Ansible Molecule, in Brief

Molecule tests roles and playbooks against disposable instances with a fixed sequence: dependency, cleanup, destroy, syntax, create, prepare, converge, idempotence, side_effect, verify, cleanup, destroy.

```console
$ molecule test
```

Two steps carry most of the value. **Idempotence** reruns converge a second time and fails if any task reports `changed`, which catches a role that is not actually convergent (a shell task without `creates`, a template stamped with a timestamp). **Verify** runs ordinary Ansible assertions against the resulting state:

```yaml
- name: The service is enabled and running
  ansible.builtin.assert:
    that:
      - ansible_facts.services['chronyd.service'].state == 'running'
```

During development, iterate with `molecule converge` and `molecule verify` alone, without recreating the instance each time.

### Container Structure Tests

A Dockerfile that lints clean can still build an image that lacks a binary, runs as root, or exposes the wrong port. Test the image that will actually ship, not the file that built it:

```console
$ container-structure-test test --image <image-ref> --config image-test.yaml
```

```yaml
commandTests:
  - name: binary runs and reports its version
    command: /usr/local/bin/app
    args: ["version"]
    expectedOutput: ["1\\.4\\.2"]

metadataTest:
  user: "65532"
  exposedPorts: ["8080"]
```

Run the test against the image digest you are about to push, then scan the same digest; test what ships, not what you think you built.

### The Static Analysis Layer

| Tool | Checks | Finds |
| --- | --- | --- |
| `shellcheck script.sh` | Shell scripts | `cd` without `\|\| exit`, unquoted expansions, fragile `for f in $(ls ...)` loops |
| `hadolint Dockerfile` | Dockerfiles | `FROM image:latest`, unpinned package installs, shell-form `CMD` that swallows `SIGTERM` |
| `yamllint .` | YAML | Duplicate keys most parsers silently keep the last of, bad indentation |
| `tflint` | Terraform, with provider plugins | Invalid instance types and other provider-specific mistakes `terraform validate` cannot see |

A linter finding is a test failure. Treat suppressions like any other code change: inline, with a stated reason, reviewed.

## CI Gating Discipline

A CI pipeline is where a test strategy becomes real. Design it so the checks most likely to fail and cheapest to run go first, and nothing slow blocks a developer who could have learned of a mistake in seconds.

| Stage | Contents | Budget | Blocks merge |
| --- | --- | --- | --- |
| Pre-commit (local) | Format, lint, ShellCheck, secrets scan on changed files | Seconds | Locally |
| PR: fast | Build, static analysis, unit tests with race detector, policy unit tests, dependency scan | Under 5 minutes | Yes |
| PR: medium | Integration tests with containers, contract tests, chart and IaC tests, image build and image tests | Under 15 minutes | Yes |
| Post-merge | Deploy to ephemeral or staging, smoke, API end-to-end, a few browser journeys, short load test with thresholds | Under 30 minutes | Blocks promotion |
| Scheduled | Fuzzing, mutation testing, soak, full DAST, restore drills, chaos experiments | Hours | Opens issues |
| Every deploy | Smoke test against the deployed version; canary analysis | Minutes | Triggers rollback |

The budgets are judgment, not law. The principle is that the pull-request loop must stay fast enough that people wait for it rather than context-switching away; when a stage exceeds its budget, treat the slowness itself as a defect with an owner.

Run independent stages in parallel jobs, and run tests in parallel within a job: `go test` parallelizes across packages by default, and `pytest -n auto` distributes across workers. Parallelism exposes hidden shared state, which is a feature, not a cost: a test that only fails in parallel was already broken.

A minimal pipeline skeleton, with actions pinned by commit SHA rather than a mutable tag:

```yaml
jobs:
  fast:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@<full-commit-sha>
      - run: go vet ./...
      - run: go test -race -shuffle=on ./...
  integration:
    needs: fast
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@<full-commit-sha>
      - run: go test -tags integration ./...
```

Set `timeout-minutes` on every job explicitly, so a hung test fails the job in minutes instead of burning hours of runner time.

## Flaky Test Triage

A flaky test passes and fails on the same code, and it is a defect with a measurable cost, not weather. The mechanism is learned helplessness: once engineers see red builds turn green on retry, they learn that red probably means fine, they start retrying by reflex, and the next real failure gets retried and merged too.

The treatment protocol, in order:

1. **Detect.** A test that both passed and failed on the same commit is flaky by definition. If your CI does not compute this, rerun failed tests once automatically and record any that pass on rerun as flaky, while still reporting the original failure; never report green from a run you had to repeat silently.
2. **Quarantine.** Move it to a non-blocking job that still runs and still reports (a marker in pytest, a skip with an issue link in Go). Quarantine is a holding cell, days, not months.
3. **Own.** Every quarantined test gets an issue, an owner, and a deadline. Past the deadline, the owner fixes it or deletes it; deletion is a legitimate outcome when the test's value no longer justifies its cost.
4. **Diagnose by category.** Nearly all flakiness traces to one of: time, randomness, concurrency, ordering, shared state, external systems. Reproduce it on purpose:

```console
$ go test -count=100 -run TestName ./...
```

```console
$ pytest --count=100 -k test_name
```

Run the reproduction with `-race`, with shuffled order, and under load, because a flake that only shows up under contention is exactly the bug that ships to production.

5. **Fix the cause, not the symptom.** Inject the clock, seed or record the random source, use the race detector and real synchronization instead of sleeps, sort before comparing, give each test its own state, replace a shared environment with a hermetic one. A `sleep(2)` added to make a test pass is a slower flaky test, not a fix, and a retry wrapped around a flaky test is not a fix either.

Track the quarantine count and the flaky rate as team metrics, the same way you track any other defect backlog. A rising count means the protocol is failing, not that the code got worse.

## When It Breaks

### A Test Suite That Passes Hides a Real Bug

Symptom: 100 percent line coverage, every test green, a boundary bug (equal endpoints, an off-by-one) reaches production anyway.

Coverage proves the line ran, not that anything checked the result. Run mutation testing against the suspect code; the surviving mutant is a precise statement of the missing assertion.

### The Same Test Fails, Then Passes, on Identical Code

Symptom: a CI rerun turns a red build green with no code change.

This is flakiness, not noise. Follow the triage protocol above; do not let an automatic retry absorb it silently.

### A Refactor That Changed Nothing Breaks Dozens of Tests

Symptom: moving a responsibility from one function or class to another, with identical external behavior, fails many unit tests.

The tests were asserting on implementation (which collaborator was called, in what order) rather than on behavior. This is the over-mocking failure mode; test through the public interface and reserve mocks for collaborators that are slow, dangerous, or not yet written.

### An Integration Suite Became the Slowest Stage of CI

Symptom: a stage meant to run on every pull request now takes fifteen minutes and climbing.

Separate it mechanically (a build tag, a marker, a directory) so the unit suite never waits on it; share expensive setup (one container per session, isolation per test); and push logic that does not need a real dependency back down into unit tests.

### A "Non-Breaking" Infrastructure Change Broke Production

Symptom: a Terraform or Helm change passed review and the plan looked fine, but the apply replaced a stateful resource or an admission policy stopped enforcing.

A plan review is inspection, not a test: it cannot see runtime cloud rules, `(known after apply)` values, or whether traffic actually flows afterward. Export the plan as JSON and gate it with policy; smoke-test the result after apply in a lower environment first.

### An End-to-End Suite Fails Intermittently in a Shared Environment

Symptom: the same browser or API test passes alone and fails when run alongside others.

Test data collision in a shared, non-hermetic environment. Give every test a unique name per run, never depend on execution order, and move toward an ephemeral per-pull-request environment instead of one shared staging environment everyone's tests and data collide in.

### A Mock Agreed With the Code, and Both Were Wrong

Symptom: unit and integration tests pass; the real dependency behaves differently in production.

The mock encoded a wrong belief about the dependency's behavior, and the test proved internal consistency, not correctness. This is exactly what contract tests (Pact, or schema breaking-change checks against an OpenAPI or protobuf definition) exist to close; a mock you wrote cannot catch the day the real provider changes.

## Checklist Before Calling a Suite Done

1. Every top risk for this component maps to a test, at a named layer, with an owner; a risk with no test is a gap, not an oversight you get to skip documenting.
2. Every test you added can fail: you broke the code on purpose and watched it go red before trusting it green.
3. Unit tests run with the race detector and shuffled order in CI, not just locally.
4. Integration tests are separated mechanically from unit tests and never run by default.
5. Coverage of changed lines is tracked as a floor, not a global target chased for its own sake.
6. Anything stateful (a backup, a migration, a restore) has been proven by actually restoring or applying it, not inferred from a checksum or a green plan.
7. A flaky test is quarantined within one working day of detection, with an owner and a deadline, never silently retried.
8. Every infrastructure change that can delete or replace a resource is gated by a policy test against the plan, not caught only by a human skimming a diff.
9. The pipeline's slowest stage has an owner and a stated budget; exceeding the budget is itself a tracked defect.
10. You can name, in one sentence, what this suite deliberately does not test and why.

## Command Quick Reference

| Task | Command |
| --- | --- |
| Run every Go test | `go test ./...` |
| One subtest, verbose | `go test -run 'TestName/case' -v ./...` |
| Race detector, shuffled order | `go test -race -shuffle=on ./...` |
| Reproduce a flake | `go test -count=100 -run TestName ./...` |
| Coverage profile, then per-function | `go test -coverprofile=cover.out ./...` then `go tool cover -func=cover.out` |
| Fuzz one target for a minute | `go test -run '^$' -fuzz FuzzName -fuzztime 60s ./...` |
| Integration tests behind a build tag | `go test -tags integration ./...` |
| Run pytest quietly | `pytest -q` |
| Deselect slow tests | `pytest -m "not slow"` |
| Parallel across cores | `pytest -n auto` |
| Slowest tests | `pytest --durations=10` |
| Python mutation testing | `mutmut run` then `mutmut results` |
| Lint a shell script | `shellcheck script.sh` |
| Run a bats suite | `bats test/` |
| Lint a Dockerfile | `hadolint Dockerfile` |
| Lint YAML | `yamllint .` |
| Terraform format and validate | `terraform fmt -check -recursive` then `terraform validate` |
| Run Terraform's native tests | `terraform test` |
| Export a plan for policy tests | `terraform show -json plan.tfplan > plan.json` |
| Evaluate policy against a plan | `conftest test plan.json` |
| Rego unit tests | `opa test policy/ -v` |
| Full Ansible role test sequence | `molecule test` |
| Test a built container image | `container-structure-test test --image <ref> --config image-test.yaml` |

## Sources

- Kent Beck, *Test-Driven Development: By Example*.
- Winters, Manshreck, and Wright, *Software Engineering at Google* (Winters et al., 2020), including the Beyonce Rule and published coverage guidance.
- Martin Fowler, "TestPyramid" and "UnitTest," martinfowler.com.
- Kent C. Dodds, the Testing Trophy; André Schaffer and Rickard Dybeck, "Testing of Microservices," Spotify Engineering blog, 2018.
- Google Testing Blog, "Just Say No to More End-to-End Tests" (2015) and "Flaky Tests at Google and How We Mitigate Them" (2016).
- Gerard Meszaros, *xUnit Test Patterns*, for the test double vocabulary.
- Freeman and Pryce, *Growing Object-Oriented Software, Guided by Tests*.
- [https://go.dev/doc/](https://go.dev/doc/) (Go testing, fuzzing, and the race detector)
- [https://docs.pytest.org/](https://docs.pytest.org/) (pytest 9)
- [https://www.shellcheck.net/](https://www.shellcheck.net/) and [https://github.com/koalaman/shellcheck](https://github.com/koalaman/shellcheck)
- [https://developer.hashicorp.com/terraform/language/tests](https://developer.hashicorp.com/terraform/language/tests) (`terraform test`)
- [https://ansible.readthedocs.io/projects/molecule/](https://ansible.readthedocs.io/projects/molecule/)
