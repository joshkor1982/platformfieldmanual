---
title: "Testing Field Manual"
description: "How to test platform code so a green build means something: the test pyramid, test doubles, table-driven and property tests, coverage and mutation testing, infrastructure tests, CI gating, and flaky test triage."
sidebar:
  label: "Testing"
  order: 102
---

Download the [Testing PDF](/field-manuals/testing.pdf) for offline use, the [EPUB](/field-manuals/epub/testing.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#testing-field-manual).

## About This Manual

This manual covers the discipline of testing for platform engineers: what to test at which level, how to write tests that stay fast and trustworthy, how to test infrastructure code, how to arrange the checks in CI, and how to handle a flaky test. It covers unit, integration and end-to-end tests, test doubles, property-based testing, coverage, mutation testing, Terraform, Ansible and container image tests, and static analysis. It leaves out load testing, security testing and front-end browser testing. It is for an engineer who writes Go, Python, shell or infrastructure code and wants a test suite that catches real defects. You should be comfortable with [Git](/docs/git/) and know what a [CI pipeline](/docs/pipelines/) is.

Versions and commands were checked on 2026-12-09 against each project's official documentation and release pages, for Go 1.27, pytest 9.2, Hypothesis 6.170, rapid 1.3.0, mutmut 3.10, Gremlins 0.8, bats-core 1.14.0, ShellCheck 0.12, hadolint 2.16, yamllint 1.38, Terraform 1.17, OpenTofu 1.13, Molecule 26.12 and container-structure-test 1.22. Go ships a major release every six months, in February and August; Go 1.27.0 shipped on 2026-08-19.

## What Testing Is

A test is a small program that runs your code with a known input and checks the result against what you expect. The check is called an assertion. A test runner (`go test`, `pytest`, `bats`) finds your tests, runs them, and reports which passed and which failed. Your test suite is the full collection of tests for a project, and continuous integration (CI) runs that suite on every change before the change can merge.

For example, suppose you write a function `Parse` that turns the string `"8000-8010"` into a port range with a low end of 8000 and a high end of 8010. A test calls `Parse("8000-8010")` and asserts that the result is `{8000, 8010}`. A second test calls `Parse("9000-8000")` and asserts that it returns an error, because the range runs backward. If someone later breaks `Parse`, one of these tests fails before the change ships.

Tests exist so you can change software without fear. A system with no tests is not untested: its users test it, in production, after the change has shipped. That is the slowest and most expensive feedback loop there is.

### Proof Over Hope

Hope is believing something works because nothing has shown otherwise. Proof is watching it fail under conditions you control and then watching it pass. A green pipeline is evidence only to the degree its checks could have gone red. A test you have never seen fail is an assertion that happens to pass, and a disaster recovery plan you have never run is a document, not a capability.

Proof costs different amounts at different levels. A unit test costs milliseconds and proves a narrow claim. A chaos experiment costs a planned afternoon and proves a broad one. The craft is spending that budget where your real risks live, which the rest of this manual shows you how to do.

## The Test Pyramid, Plainly

The test pyramid is the most common picture of how many tests to write at each level. Before the picture, consider what a defect costs depending on when you find it.

### What a Defect Costs, by Where You Catch It

| Stage Found | What It Costs |
| --- | --- |
| While typing (editor, compiler, linter) | Seconds; you still hold the whole context in your head |
| Unit test run, before commit | A minute; the change is small and you know what you touched |
| CI on the pull request | Minutes to an hour, plus a context switch |
| Integration or staging environment | Hours; several changes are mixed together and someone must bisect |
| Production | Detection time, diagnosis under pressure, rollback or hotfix, customer impact, and possibly data repair no rollback can undo |

The curve is steeper for platforms than for application code, for two reasons. The first is blast radius: a bad base image or admission policy hits every team at once. The second is irreversibility: a dropped column, a replaced stateful resource or a device you can no longer reach cannot be fixed by redeploying the previous version. The often quoted "100 times more expensive in production" figure traces back to studies of waterfall projects in the 1970s and 1980s. Do not quote it as a precise number; the shape of the curve is real, the multiplier is folklore.

### Three Shapes, One Agreement

Three models describe how to spread tests across levels. Each was drawn from a different kind of system.

| Shape | Base | Argues | Drawn From |
| --- | --- | --- | --- |
| Pyramid (Mike Cohn, Martin Fowler) | Many fast unit tests | Lower tests are cheaper, faster, and point at the failure precisely | General-purpose backend systems |
| Trophy (Kent C. Dodds) | Static analysis, then a wide middle of integration tests | In UI code the units are trivial; bugs live in how components interact | JavaScript front ends |
| Honeycomb (Spotify) | Many integration tests through the real API, few spanning multiple services | A microservice's internal logic is small; its risk lives at its boundaries | Microservices |

All three agree on one thing: write few broad, slow, multi-system tests. Nobody argues for the "ice-cream cone", a suite that is mostly manual and end-to-end tests over a thin base of unit tests. The models disagree about the middle, and the disagreement is mostly about what a "unit" is in a given system. The working rule: put each test at the lowest level that can catch the defect you are worried about, and let your suite's shape follow from where your risks live.

### Scope and Size Are Different Axes

Google's testing practice separates test **scope**, how much code a test exercises (a unit, a component with real collaborators, or the whole system), from test **size**, what resources the test may consume. A *small* test runs in one process with no network, sleeps or real file system. A *medium* test may use several processes on one machine. A *large* test may use anything, including remote systems.

The properties you want, speed and determinism, come from size, not scope. A test of a whole HTTP service that runs in-process against an in-memory fake is broad in scope and small in size. A "unit test" that quietly opens a socket to a shared database is narrow in scope and large in size, and it will be flaky.

### Five Properties, Plus the One Underneath

A good test, at any level, has five properties.

| Property | What It Means | How You Lose It |
| --- | --- | --- |
| Fast | Runs on every save | Network, disk, sleeps |
| Deterministic | Same code, same result, every run | Time, randomness, concurrency, ordering, shared state, external systems |
| Isolated | Passes alone, in any order, in parallel | Hidden setup another test left behind |
| Readable | A tired on-call engineer can diagnose the failure from the message | `assertion failed` instead of `Parse("9000-8000") = {9000 8000}, want an error` |
| Fails for one reason | You know what broke without a debugger | One test checking fifteen unrelated things |

Underneath all five: **a test must be able to fail.** Before you trust a new test, break the code it covers (invert a comparison, delete the fix) and watch it go red. A test you have never seen fail may be asserting nothing, testing the wrong file, or not running at all. The [PR Review manual](/docs/pr_review/) applies the same check to someone else's change.

## Unit, Integration, and End-to-End

Each level of the pyramid exercises a different amount of the real system and catches a different class of bug. This section defines the three levels and then shows how to run them in Go, Python and shell.

| Kind | Exercises | Real Dependencies | Catches | Typical Size |
| --- | --- | --- | --- | --- |
| Unit | One behavior through its public interface | None; fakes or stubs for anything slow or nondeterministic | Logic bugs: wrong boundary, wrong branch, wrong calculation | Small |
| Integration | Your component plus at least one real dependency it does not control | Yes, scoped to one or two: a database, a broker, another service's API | Seams: SQL that is wrong for the engine, a serialization mismatch, a mock that lied | Medium |
| End-to-end | The whole system through the real UI or public API | Everything, deployed the way production is | Wiring mistakes, gaps between teams, deployment defects that only exist assembled | Large |

A unit is a piece of behavior small enough to reason about in isolation, tested through its public interface. It is not "a class" or "a function". If you define the unit as a class and mock every collaborator, your tests encode the current decomposition, and the first refactor that moves a responsibility breaks dozens of them even though behavior did not change. Test the narrowest public surface that expresses a behavior, and use real collaborators wherever they are fast and deterministic.

### Go: go test

Go's test runner is built into the `go` command. Tests live in files ending in `_test.go`, and each test is a function named `TestXxx` that takes a `*testing.T`.

The idiomatic Go test is table-driven: a slice of cases, one loop, and `t.Run` giving each case its own named subtest. This test covers the `Parse` function from the opening example:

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

The race detector instruments memory access and reports two goroutines touching the same variable without synchronization. A concurrency bug that passes most runs is exactly the bug that ships. For example, a test that increments a shared counter from two goroutines without a lock passes twenty runs out of twenty without `-race` and fails on the first run with it. Go's documentation puts the race detector's cost at 2 to 20 times the execution time and 5 to 10 times the memory, which a unit suite can afford. Run it for every package that starts goroutines.

Integration tests need a real dependency, so keep them behind a build tag and out of the default `go test ./...`. A file that starts with `//go:build integration` compiles only when you ask for the tag:

```console
$ go test -tags integration ./...
```

### Python: pytest

pytest is the standard Python test runner. It collects functions named `test_*` from files named `test_*.py` and reports any plain `assert` that fails, with the values on both sides.

A fixture supplies a test with something it needs. `tmp_path` gives each test its own directory, and `monkeypatch` changes an environment variable or attribute and undoes it afterward. `@pytest.mark.parametrize` is pytest's table-driven test, with an `id` per case so failures and `-k` selections stay readable:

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

Register your markers and turn on strict mode, so a misspelled marker such as `@pytest.mark.slwo` fails the run instead of silently selecting nothing. pytest 9 reads a native `[tool.pytest]` table in `pyproject.toml`; older projects use `[tool.pytest.ini_options]`, where values are strings:

```toml
[tool.pytest]
strict = true
markers = ["slow: takes more than a second; deselect with -m 'not slow'"]
```

Run the suite quietly:

```console
$ pytest -q
```

Deselect tests marked slow:

```console
$ pytest -m "not slow"
```

Run in parallel, one worker per CPU core (needs the pytest-xdist plugin):

```console
$ pytest -n auto
```

Show the ten slowest tests, so a slow stage gets a name and an owner:

```console
$ pytest --durations=10
```

Add the pytest-randomly plugin early. It shuffles test order and reseeds the random number generators before each test, which flushes out hidden order dependence before it reaches production.

### Shell: ShellCheck and bats

Shell scripts run your deploys, backups and bootstrap paths, so they need tests as much as any other code. ShellCheck is a static analyzer for shell scripts; it reads the script without running it and reports known-dangerous patterns. This cleanup script looks reasonable:

```bash
#!/bin/bash
backup_dir="$1"
cd $backup_dir
rm -rf -- *
```

Check it with ShellCheck:

```console
$ shellcheck cleanup.sh
```

```text
In cleanup.sh line 3:
cd $backup_dir
^------------^ SC2164 (warning): Use 'cd ... || exit' or 'cd ... || return' in case cd fails.
   ^---------^ SC2086 (info): Double quote to prevent globbing and word splitting.

Did you mean:
cd "$backup_dir" || exit
```

SC2164 is the finding that loses data. If the directory does not exist, `cd` prints an error and returns a failure status, but the script keeps running in whatever directory it started in, and `rm -rf -- *` deletes that directory's files instead. The [Shell and Coreutils manual](/docs/shell_coreutils/) covers quoting and `set -euo pipefail` in depth. Run ShellCheck before any bats test; a script that is not ShellCheck-clean is not ready to be tested, it is ready to be fixed.

bats-core (Bash Automated Testing System) runs tests written as Bash functions. Each `@test` block runs a command with `run`, which captures its exit code in `$status` and its output in `$output`. To keep a test away from the real system, put a fake version of an external command first on `PATH`. This test file stubs `date` so the archive name is predictable:

```bash
setup() {
  stub_dir="$BATS_TEST_TMPDIR/bin"
  mkdir -p "$stub_dir"
  printf '#!/bin/sh\necho 20260101T000000\n' > "$stub_dir/date"
  chmod +x "$stub_dir/date"
  PATH="$stub_dir:$PATH"
}

@test "names the archive after the host and time" {
  run bash "$BATS_TEST_DIRNAME/../archive.sh" web01
  [ "$status" -eq 0 ]
  [ "$output" = "web01-20260101T000000.tar.gz" ]
}

@test "missing host exits 2 with usage" {
  run bash "$BATS_TEST_DIRNAME/../archive.sh"
  [ "$status" -eq 2 ]
  [[ "$output" == usage:* ]]
}

@test "rejects a host name with a slash" {
  run bash "$BATS_TEST_DIRNAME/../archive.sh" a/b
  [ "$status" -eq 2 ]
}
```

Run every test file in the `test/` directory:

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

The tests above replaced `date` with a fake. A test double is anything that stands in for a real collaborator in a test. The five names below matter because each answers a different question, not because the vocabulary is impressive.

| Double | What It Does | Reach for It When |
| --- | --- | --- |
| Dummy | Fills a parameter, never used | A constructor demands an argument the behavior under test never touches |
| Stub | Returns canned answers | You need to force a state: a clock at a fixed time, a lookup that returns "not found" |
| Spy | A stub that also records how it was called | The behavior is an outgoing effect (an alert sent) and you assert on what happened afterward |
| Mock | Preprogrammed with expectations; fails the test if calls do not match | The interaction itself is the contract you care about, and you accept the coupling |
| Fake | A working, simplified implementation (in-memory store, fake clock) | You want realistic behavior without the real dependency's cost; the best default for databases, queues and clocks |

### The Failure Mode: Over-Mocking

Over-mocking is what happens when every collaborator in every test is a strict mock. The symptoms are recognizable. Tests restate the implementation line by line ("expect `GetUser` with 42, then expect `Save`"). A refactor that preserves behavior breaks dozens of them. Tests pass while production fails, because the mock encodes what the author believed the dependency does and the author was wrong. Setup dwarfs the assertion.

The remedy is a preference order, not "never mock":

1. Use the real implementation when it is fast and deterministic.
2. Use a fake when the real thing is slow or external; best of all, have the team that owns the dependency publish and maintain the fake.
3. Use a stub or spy to force a state or observe an outgoing effect.
4. Use a strict mock only when the interaction itself is the contract.

Add one structural rule: **only mock types you own.** Wrap a third-party client in a narrow interface of your own, test your code against a double of that interface, and test the wrapper itself against the real thing, or a container running it, in an integration test. The mock then describes your intent, not the vendor's API.

The most valuable test for a collaborator you stub is usually not the happy path. Prove what a watcher does when the pager service is down, not only when it succeeds. An untested failure path tends to become a silent loop or a crash the first time it fires.

## Property-Based Testing, in Brief

Example-based tests check the cases you thought of. A **property** is a statement that must hold for every valid input, not only the one you wrote down. A property testing library generates many inputs, runs the property against each, and when one fails, shrinks it to the smallest input that still breaks the property.

| Pattern | Statement | Platform Example |
| --- | --- | --- |
| Round trip | `decode(encode(x)) == x` | Label sets, config serialization, `Parse(r.String())` |
| Invariant | Some quantity is preserved | A retention calculation keeps exactly `min(n, keep)` items |
| Idempotence | `f(f(x)) == f(x)` | Normalizing a hostname; applying a config twice |
| Oracle | A fast implementation agrees with a slow, obvious one | An optimized CIDR matcher against a loop over the standard library |
| No crash | Any input returns a value or an error, never a panic | Every parser exposed to the network |

In Python, Hypothesis decorates a test with `@given` and a strategy that describes valid inputs. In Go, `pgregory.net/rapid` does the same inside `go test`; the standard library's `testing/quick` is frozen and has no shrinking. A typical catch: a label encoder that round-trips every example anyone wrote by hand fails as soon as the generator produces a value containing the separator character, and the library shrinks the failure to a one-character input.

Property testing pays most on pure logic with clear rules: serialization, parsing, state machines. It pays least on code whose correctness is mostly about external effects or UI, where there is no clean property to state.

Go also ships coverage-guided fuzzing, since Go 1.18. A fuzz test is a `FuzzXxx` function that feeds generated bytes or strings to your code and keeps inputs that reach new code paths. It is the right tool for parsers of untrusted input. Seed it with real examples, and commit any crashing input it finds as a permanent regression test. Fuzz one target for a minute, running no ordinary tests:

```console
$ go test -run '^$' -fuzz FuzzParse -fuzztime 60s ./...
```

## Coverage as a Signal, Not a Goal

Coverage measures which lines of code your tests executed. It answers exactly one question: which code did no test run? It cannot tell you whether the code that ran was checked.

Write a coverage profile for the module:

```console
$ go test -coverprofile=cover.out ./...
```

Print coverage per function from that profile:

```console
$ go tool cover -func=cover.out
```

Covered code can still hide a bug. In the `Parse` example, change the reversed-range check from `high < low` to `high <= low` and the whole suite still passes, even though `"8000-8000"`, a valid one-port range, is now rejected. No test case passes a range with equal endpoints, and the single-port case takes a different branch, so the line is covered and the boundary is unchecked.

Use coverage in two honest ways. Look at uncovered code during review and decide consciously whether each gap matters. Fail a pull request that lowers coverage of its own changed lines, rather than mandating one global percentage. Google's published guidance treats 60 percent as acceptable, 75 percent as commendable and 90 percent as exemplary, and warns against treating the number as a goal. A mandated global target produces tests that execute code without asserting anything.

### Mutation Testing

**Mutation testing** is the check coverage cannot give you. A tool makes a small deliberate change to your code, called a mutant (flip `<` to `<=`, delete a statement), and reruns your tests. If a test fails, the mutant is killed. If every test still passes, the mutant survived, and you have found behavior your suite does not pin down. The `high <= low` change above is exactly the mutant a tool would report as surviving.

For Python, mutmut generates and runs the mutants:

```console
$ mutmut run
```

List the mutants that survived:

```console
$ mutmut results
```

For Go, Gremlins does the same. This run gives each mutant 30 times the normal test time before calling it a timeout, and uses two workers:

```console
$ gremlins unleash --timeout-coefficient 30 --workers 2
```

Target mutation testing at code that matters (parsers, policy logic, money, access control). Run it against what changed rather than the whole tree every time; Gremlins has a `--diff` flag for this. Read the survivors as a review checklist, and never chase the score to 100 percent.

## Testing Infrastructure Code

Everything so far applies to infrastructure code too. Infrastructure code has a larger blast radius than most application code: one bad module change can replace a database or open a firewall for every environment at once. Arrange the checks so most defects die at the cheap levels.

| Level | What It Checks | Tools | Cost per Run |
| --- | --- | --- | --- |
| Static analysis | Syntax, known-bad patterns, schema validity | ShellCheck, hadolint, yamllint, TFLint, `terraform validate` | Seconds |
| Policy tests | Organizational rules over rendered config or plans | OPA with Conftest, Kyverno CLI | Seconds |
| Unit-style IaC tests | Module logic against mocked or plan-only providers | `terraform test` with `command = plan` and mocks | Seconds to a minute |
| Converge tests | Real execution against a disposable target | Molecule, `terraform test` with apply, Terratest | Minutes, plus cloud cost |
| Smoke and acceptance | The real environment works after a change | Smoke scripts, synthetic checks | Minutes |

IaC means infrastructure as code. Policy tests run rules written in a policy language against configuration; Open Policy Agent (OPA) and its CLI Conftest use the Rego language, and the [Kyverno manual](/docs/kyverno/) covers Kyverno's YAML policies. Test infrastructure at the cheapest level that can catch the defect you care about. A missing required tag is a policy test, not a real deploy. Whether a security group blocks a port is a converge or smoke test, because only the cloud can answer that.

### Terraform Plan Checks

`terraform test` runs test files that end in `.tftest.hcl`. It arrived in Terraform 1.6, and OpenTofu's `tofu test` reads the same format. Each file holds `run` blocks. A `run` block applies by default, which creates real infrastructure; set `command = plan` to test the module's own logic, variable validation and computed outputs with no cloud account. The [Terraform manual](/docs/terraform/) covers plan, apply and state.

```hcl
run "rejects_oversized_block" {
  command = plan
  variables {
    cidr = "10.0.0.0/8"
  }
  expect_failures = [var.cidr]
}
```

`expect_failures` is the "prove the negative" test for infrastructure. It passes only if that variable's validation fails, which is exactly what catches someone deleting the validation block later.

Run every test file in the module:

```console
$ terraform test
```

For modules built on real providers, `mock_provider` and `override_resource` (Terraform 1.7 and later) test plan and apply logic with no credentials at all. A mocked provider accepts an instance type that does not exist, so mocks test your module's logic, not the provider's behavior. Keep a small number of real apply tests, in a sandbox account, for what only the provider can tell you.

A `terraform plan` is a prediction computed from state and the provider's schema. Reviewing it catches the change that would replace a database, but it is inspection, not a test. It cannot know the cloud will reject an instance type in that region, it shows every `(known after apply)` attribute as unknown, and a 400-line plan reviewed at the end of a day gets skimmed. Make plans testable, not only readable, by running policy against the plan in JSON form.

Save the plan as JSON:

```console
$ terraform show -json plan.tfplan > plan.json
```

Evaluate your Rego policies against it:

```console
$ conftest test plan.json
```

### Ansible Molecule, in Brief

Molecule tests Ansible roles and playbooks against disposable instances; the [Ansible manual](/docs/ansible/) covers its day-to-day commands. `molecule test` runs a fixed sequence of actions: dependency, cleanup, destroy, syntax, create, prepare, converge, idempotence, side_effect, verify, cleanup, destroy.

Run the full sequence:

```console
$ molecule test
```

Two steps carry most of the value. **Idempotence** runs converge a second time and fails if any task reports `changed`, which catches a role that is not convergent (a shell task without `creates`, a template stamped with a timestamp). **Verify** runs ordinary Ansible assertions against the resulting state. Service state is not part of the default facts, so gather it first:

```yaml
- name: Gather service facts
  ansible.builtin.service_facts:

- name: The service is enabled and running
  ansible.builtin.assert:
    that:
      - ansible_facts.services['chronyd.service'].state == 'running'
```

During development, iterate with `molecule converge` and `molecule verify` alone, without recreating the instance each time.

### Container Structure Tests

A Dockerfile that lints clean can still build an image that lacks a binary, runs as root, or exposes the wrong port. container-structure-test checks the built image itself against a YAML file of expectations. Every file must declare `schemaVersion: 2.0.0`:

```yaml
schemaVersion: 2.0.0

commandTests:
  - name: binary runs and reports its version
    command: /usr/local/bin/app
    args: ["version"]
    expectedOutput: ["1\\.4\\.2"]

metadataTest:
  user: "65532"
  exposedPorts: ["8080"]
```

Run the tests against the image you are about to push:

```console
$ container-structure-test test --image <image-ref> --config image-test.yaml
```

Test the image digest you are about to push, then scan the same digest. Test what ships, not what you think you built. The [Docker manual](/docs/docker/) and [Trivy manual](/docs/trivy/) cover building and scanning.

### The Static Analysis Layer

Linters are the cheapest tests you have. Each of these reads files without running them.

| Tool | Checks | Finds |
| --- | --- | --- |
| `shellcheck script.sh` | Shell scripts | `cd` without `\|\| exit`, unquoted expansions, fragile `for f in $(ls ...)` loops |
| `hadolint Dockerfile` | Dockerfiles | `FROM image:latest` (DL3007), unpinned package installs (DL3008), shell-form `CMD` that does not receive `SIGTERM` (DL3025) |
| `yamllint .` | YAML | Duplicate keys, which most parsers resolve by silently keeping the last one; bad indentation |
| `tflint` | Terraform, with provider plugins | Invalid instance types and other provider-specific mistakes `terraform validate` cannot see |

A linter finding is a test failure. Treat suppressions like any other code change: inline, with a stated reason, reviewed.

## CI Gating Discipline

A CI pipeline is where a test strategy becomes real. The [Pipelines manual](/docs/pipelines/) covers how to build one; this section covers what to put in each stage. Run the checks most likely to fail and cheapest to run first, so nothing slow blocks a developer who could have learned of a mistake in seconds.

| Stage | Contents | Budget | Blocks Merge |
| --- | --- | --- | --- |
| Pre-commit (local) | Format, lint, ShellCheck, secrets scan on changed files | Seconds | Locally |
| PR: fast | Build, static analysis, unit tests with race detector, policy unit tests, dependency scan | Under 5 minutes | Yes |
| PR: medium | Integration tests with containers, contract tests, chart and IaC tests, image build and image tests | Under 15 minutes | Yes |
| Post-merge | Deploy to ephemeral or staging, smoke, API end-to-end, a few browser journeys, short load test with thresholds | Under 30 minutes | Blocks promotion |
| Scheduled | Fuzzing, mutation testing, soak, full dynamic security scans, restore drills, chaos experiments | Hours | Opens issues |
| Every deploy | Smoke test against the deployed version; canary analysis | Minutes | Triggers rollback |

The budgets are judgment, not law. The principle is that the pull-request loop must stay fast enough that people wait for it rather than switching away. When a stage exceeds its budget, treat the slowness itself as a defect with an owner.

Run independent stages as parallel jobs, and run tests in parallel within a job: `go test` runs packages in parallel by default, and `pytest -n auto` distributes tests across workers. Parallelism exposes hidden shared state, which is a feature, not a cost: a test that only fails in parallel was already broken.

This minimal GitHub Actions skeleton pins each action by full commit SHA rather than a mutable tag, as the Pipelines manual recommends for anything security-sensitive:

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

Set `timeout-minutes` on every job. The default is 360 minutes, so a hung test without it burns six hours of runner time before it fails.

## Flaky Test Triage

A flaky test passes and fails on the same code. It is a defect with a measurable cost, not weather. The damage is learned helplessness: once engineers see red builds turn green on retry, they learn that red probably means fine, they start retrying by reflex, and the next real failure gets retried and merged too.

Treat a flaky test in this order:

1. **Detect.** A test that both passed and failed on the same commit is flaky by definition. If your CI does not compute this, rerun failed tests once automatically and record any that pass on rerun as flaky, while still reporting the original failure. Never report green from a run you had to repeat silently.
2. **Quarantine.** Move it to a non-blocking job that still runs and still reports (a marker in pytest, a skip with an issue link in Go). Quarantine is a holding cell for days, not months.
3. **Own.** Every quarantined test gets an issue, an owner and a deadline. Past the deadline, the owner fixes it or deletes it; deletion is a legitimate outcome when the test's value no longer justifies its cost.
4. **Diagnose by category.** Nearly all flakiness traces to one of six causes: time, randomness, concurrency, ordering, shared state, external systems. Reproduce it on purpose, under the race detector, with shuffled order, and under load, because a flake that only shows up under contention is exactly the bug that ships.

Run one Go test 100 times:

```console
$ go test -count=100 -run TestName ./...
```

Run one pytest test 100 times (needs the pytest-repeat plugin):

```console
$ pytest --count=100 -k test_name
```

5. **Fix the cause, not the symptom.** Inject the clock, seed or record the random source, use the race detector and real synchronization instead of sleeps, sort before comparing, give each test its own state, replace a shared environment with a hermetic one. A `sleep(2)` added to make a test pass is a slower flaky test, not a fix, and a retry wrapped around a flaky test is not a fix either.

Track the quarantine count and the flaky rate as team metrics, the same way you track any other defect backlog. A rising count means the process is failing, not that the code got worse.

## When It Breaks

Testing fails in recognizable ways. Each entry below starts from what you see.

### A Test Suite That Passes Hides a Real Bug

Symptom: every test is green and coverage is high, but a boundary bug (equal endpoints, an off-by-one) reaches production.

Coverage proves the line ran, not that anything checked the result. Run mutation testing against the suspect code; the surviving mutant is a precise statement of the missing assertion. Add the test case it points to and confirm the mutant now dies.

### The Same Test Fails, Then Passes, on Identical Code

Symptom: a CI rerun turns a red build green with no code change.

This is flakiness, not noise. Reproduce it with `-count=100` or `--count=100`, then follow [Flaky Test Triage](#flaky-test-triage). Do not let an automatic retry absorb it silently.

### Tests Pass Locally and Fail in CI

Symptom: the suite is green on your laptop and red in the pipeline, with no code difference.

The likely causes, in order: test order or parallelism differs (CI shuffles or runs more workers), the environment differs (time zone, locale, tool versions, a missing environment variable), a real dependency the test quietly reached on your machine is absent in CI, or CI's smaller runner turns a tight timeout into a failure. Rerun locally the way CI runs, with the same order. With `-v`, `go test -shuffle=on` prints the seed it used as `-test.shuffle <seed>`; pass it back with `go test -race -shuffle=<seed> ./...`. pytest-randomly prints `Using --randomly-seed=<seed>` at the top of the run; pass it back with `pytest --randomly-seed=<seed>`. Then make the dependency explicit: inject the clock and time zone, pin tool versions, and move anything that needs the network behind an integration tag.

### A Refactor That Changed Nothing Breaks Dozens of Tests

Symptom: moving a responsibility from one function or class to another, with identical external behavior, fails many unit tests.

The tests were asserting on implementation (which collaborator was called, in what order) rather than on behavior. This is the over-mocking failure mode. Test through the public interface, and reserve mocks for collaborators that are slow, dangerous or not yet written.

### An Integration Suite Became the Slowest Stage of CI

Symptom: a stage meant to run on every pull request now takes fifteen minutes and climbing.

Separate it mechanically (a build tag, a marker, a directory) so the unit suite never waits on it. Share expensive setup, such as one database container per session with isolation per test. Push logic that does not need a real dependency back down into unit tests.

### A "Non-Breaking" Infrastructure Change Broke Production

Symptom: a Terraform or Helm change passed review and the plan looked fine, but the apply replaced a stateful resource or an admission policy stopped enforcing.

A plan review is inspection, not a test. It cannot see runtime cloud rules, `(known after apply)` values, or whether traffic flows afterward. Export the plan as JSON and gate it with policy, and smoke-test the result after apply in a lower environment first.

### An End-to-End Suite Fails Intermittently in a Shared Environment

Symptom: the same browser or API test passes alone and fails when run alongside others.

The cause is test data collision in a shared environment that is not hermetic. Give every test a unique name per run, never depend on execution order, and move toward an ephemeral environment per pull request instead of one shared staging environment where everyone's tests and data collide.

### A Mock Agreed With the Code, and Both Were Wrong

Symptom: unit and integration tests pass; the real dependency behaves differently in production.

The mock encoded a wrong belief about the dependency's behavior, and the test proved internal consistency, not correctness. Contract tests close this gap: Pact records what a consumer expects and replays it against the provider, and a breaking-change check against an OpenAPI or protobuf definition catches a schema change. A mock you wrote cannot catch the day the real provider changes.

## Quick Reference

Come back to this section before you call a suite done or when you need a command.

### Checklist Before Calling a Suite Done

1. Every top risk for this component maps to a test, at a named level, with an owner. A risk with no test is a documented gap.
2. Every test you added can fail: you broke the code on purpose and watched it go red before trusting it green.
3. Unit tests run with the race detector and shuffled order in CI, not only locally.
4. Integration tests are separated mechanically from unit tests and never run by default.
5. Coverage of changed lines is tracked as a floor, not a global target chased for its own sake.
6. Anything stateful (a backup, a migration, a restore) is proven by restoring or applying it, not inferred from a checksum or a green plan. The [Backup and Recovery manual](/docs/backup_recovery/) covers restore drills.
7. A flaky test is quarantined within one working day of detection, with an owner and a deadline, never silently retried.
8. Every infrastructure change that can delete or replace a resource is gated by a policy test against the plan, not caught only by a human skimming a diff.
9. The pipeline's slowest stage has an owner and a stated budget; exceeding the budget is itself a tracked defect.
10. You can name, in one sentence, what this suite deliberately does not test and why.

### Commands

| Task | Command |
| --- | --- |
| Run every Go test | `go test ./...` |
| One subtest, verbose | `go test -run 'TestName/case' -v ./...` |
| Race detector, shuffled order | `go test -race -shuffle=on ./...` |
| Reproduce a flake | `go test -count=100 -run TestName ./...` |
| Coverage profile, then per function | `go test -coverprofile=cover.out ./...` then `go tool cover -func=cover.out` |
| Fuzz one target for a minute | `go test -run '^$' -fuzz FuzzName -fuzztime 60s ./...` |
| Integration tests behind a build tag | `go test -tags integration ./...` |
| Go mutation testing | `gremlins unleash` |
| Run pytest quietly | `pytest -q` |
| Deselect slow tests | `pytest -m "not slow"` |
| Parallel across cores (pytest-xdist) | `pytest -n auto` |
| Slowest tests | `pytest --durations=10` |
| Repeat one test (pytest-repeat) | `pytest --count=100 -k test_name` |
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

- [Go release history](https://go.dev/doc/devel/release): Go 1.27 release date and the release cadence.
- [Go race detector](https://go.dev/doc/articles/race_detector): what `-race` detects and its time and memory cost.
- [Go fuzzing](https://go.dev/doc/security/fuzz/): `FuzzXxx` functions and `go test -fuzz`.
- [testing/quick](https://pkg.go.dev/testing/quick) and [rapid](https://pkg.go.dev/pgregory.net/rapid): the frozen standard library package and the property testing library for Go.
- [pytest documentation](https://docs.pytest.org/) and [changelog](https://docs.pytest.org/en/stable/changelog.html): fixtures, markers, strict mode and the native `[tool.pytest]` table in pytest 9.
- [pytest-xdist](https://pytest-xdist.readthedocs.io/), [pytest-randomly](https://github.com/pytest-dev/pytest-randomly) and [pytest-repeat](https://github.com/pytest-dev/pytest-repeat): parallel runs, shuffled order and repeated runs.
- [Hypothesis documentation](https://hypothesis.readthedocs.io/): property-based testing in Python.
- [mutmut](https://github.com/boxed/mutmut) and [Gremlins](https://gremlins.dev/): mutation testing for Python and Go, including the `unleash` flags.
- [ShellCheck wiki, SC2164](https://www.shellcheck.net/wiki/SC2164) and [ShellCheck repository](https://github.com/koalaman/shellcheck): the `cd` finding and the 0.12.0 changelog.
- [bats-core documentation](https://bats-core.readthedocs.io/): `@test`, `run`, `$status` and `$output`.
- [hadolint](https://github.com/hadolint/hadolint), [yamllint](https://yamllint.readthedocs.io/) and [TFLint](https://github.com/terraform-linters/tflint): the static analysis rules in the linter table.
- [Terraform tests](https://developer.hashicorp.com/terraform/language/tests) and [Terraform test mocking](https://developer.hashicorp.com/terraform/language/tests/mocking): `run` blocks, `command = plan`, `expect_failures`, `mock_provider` and `override_resource`.
- [OpenTofu test command](https://opentofu.org/docs/cli/commands/test/): `tofu test`.
- [Conftest](https://www.conftest.dev/): policy tests against structured files such as plan JSON.
- [Molecule documentation](https://docs.ansible.com/projects/molecule/): the `molecule test` sequence and scenarios.
- [container-structure-test](https://github.com/GoogleContainerTools/container-structure-test): the test file schema and `schemaVersion`.
- [Software Engineering at Google, chapter 11](https://abseil.io/resources/swe-book/html/ch11.html): test size versus test scope.
- [Google Testing Blog, Code Coverage Best Practices](https://testing.googleblog.com/2020/08/code-coverage-best-practices.html): the 60, 75 and 90 percent guidance.
- [Google Testing Blog, Just Say No to More End-to-End Tests](https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html) and [Flaky Tests at Google and How We Mitigate Them](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html): end-to-end test cost and flakiness.
- [Martin Fowler, TestPyramid](https://martinfowler.com/bliki/TestPyramid.html), [Kent C. Dodds, The Testing Trophy](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications) and [Spotify Engineering, Testing of Microservices](https://engineering.atspotify.com/2018/01/testing-of-microservices): the three suite shapes.
- [Gerard Meszaros, Test Double](http://xunitpatterns.com/Test%20Double.html) and [Martin Fowler, Mocks Aren't Stubs](https://martinfowler.com/articles/mocksArentStubs.html): the test double vocabulary.
- [Freeman and Pryce, Growing Object-Oriented Software, Guided by Tests](http://www.growing-object-oriented-software.com/): the "only mock types you own" rule.
