---
title: "Testing Field Manual"
description: "How to test platform code so a green build means something: the test pyramid, test doubles, table-driven and property tests, coverage and mutation testing, infrastructure tests, CI gating, and flaky test triage."
sidebar:
  label: "Testing"
  order: 122
---

Download the [Testing PDF](/field-manuals/testing.pdf) for offline use, the [EPUB](/field-manuals/epub/testing.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#testing-field-manual).

## About This Manual

This manual covers testing for platform engineers who write Go, Python, shell or infrastructure code: unit, integration and end-to-end tests, test doubles, property-based and mutation testing, coverage, infrastructure and container image tests, static analysis, ordering checks in CI, and flaky tests. It leaves out load testing, security testing and front-end browser testing. You should be comfortable with [Git](/docs/git/) and know what a [CI pipeline](/docs/pipelines/) is. To plan a new suite, start at [Properties of a Good Test](#properties-of-a-good-test). If a test fails and then passes on a rerun, go to [Flaky Test Triage](#flaky-test-triage). To prove a change that has no suite in front of it, such as a new service release, a configuration edit or a migration, go to [Prove a Change by Hand Before You Trust It](#prove-a-change-by-hand-before-you-trust-it).

Versions and commands were checked on 2026-12-09 against each project's official documentation and release pages, for Go 1.27, pytest 9.2, Hypothesis 6.170, rapid 1.3.0, mutmut 3.10, Gremlins 0.8, bats-core 1.14.0, ShellCheck 0.12, hadolint 2.16, yamllint 1.38, Terraform 1.17, OpenTofu 1.13, Molecule 26.12 and container-structure-test 1.22. Go ships a major release every six months, in February and August; Go 1.27.0 shipped on 2026-08-19.

## Test Definitions and Terminology

A test is a small program that runs your code with a known input and checks the result against what you expect. The check is called an assertion. A test runner (`go test`, `pytest`, `bats`) finds your tests, runs them, and reports which passed and which failed. Your test suite is the full collection of tests for a project. Continuous integration (CI) runs that suite on every change before the change can merge.

For example, suppose you write a function `Parse` that turns the string `"8000-8010"` into a port range with a low end of 8000 and a high end of 8010. A test calls `Parse("8000-8010")` and asserts that the result is `{8000, 8010}`. A second test calls `Parse("9000-8000")` and asserts that it returns an error, because the range runs backward. If someone later breaks `Parse`, one of these tests fails before the change ships.

Tests let you change software and learn within minutes whether you broke something. A system with no tests is still tested: its users test it, in production, after the change has shipped. That is the slowest and most expensive way to find a defect.

### A Green Build Proves Only What Could Have Failed

A passing build is evidence only if its checks could have failed. A test you have never seen fail may assert nothing, test the wrong file, or not run at all; [Properties of a Good Test](#properties-of-a-good-test) shows how to check. The same holds outside code: a disaster recovery plan you have never run is a document, not a working recovery.

Proof costs different amounts at different levels. A unit test costs milliseconds and proves a narrow claim. A chaos experiment (a planned test that breaks part of a running system on purpose) costs an afternoon and proves a broad one. The rest of this manual shows you how to spend that effort where your real risks are.

## Test Count Distribution by Level

The test pyramid is the most common picture of how many tests to write at each level: many fast tests at the bottom, few slow ones at the top. Before the picture, look at what a defect costs depending on when you find it, because that cost is the reason for the shape.

### Defect Cost by Detection Stage

| Stage Found | What It Costs |
| --- | --- |
| While typing (editor, compiler, linter) | Seconds; you still hold the whole context in your head |
| Unit test run, before commit | A minute; the change is small and you know what you touched |
| CI on the pull request | Minutes to an hour, plus a switch away from your current task |
| Integration or staging environment | Hours; several changes are mixed together and someone must find which one caused the failure |
| Production | Detection time, diagnosis under pressure, rollback or hotfix, customer impact, and possibly data repair that no rollback can undo |

The cost rises faster for platforms than for application code, for two reasons. The first is blast radius, the amount of the system one bad change affects: a bad base image or admission policy hits every team at once. The second is irreversibility: a dropped column, a replaced stateful resource or a device you can no longer reach cannot be fixed by redeploying the previous version. The often quoted "100 times more expensive in production" figure comes from studies of waterfall projects in the 1970s and 1980s. Do not quote it as a precise number. The direction is real; the multiplier is not a measured constant.

### Pyramid, Trophy and Honeycomb: Three Suite Shapes

Three models describe how to spread tests across levels. Each came from a different kind of system.

| Shape | Base | Argues | Drawn From |
| --- | --- | --- | --- |
| Pyramid (Mike Cohn, Martin Fowler) | Many fast unit tests | Lower tests are cheaper, faster, and point at the failure precisely | General-purpose backend systems |
| Trophy (Kent C. Dodds) | Static analysis, then a wide middle of integration tests | In UI code the units are trivial; bugs live in how components interact | JavaScript front ends |
| Honeycomb (Spotify) | Many integration tests through the real API, few spanning multiple services | A microservice's internal logic is small; its risk lives at its boundaries | Microservices |

All three agree on one point: write few broad, slow, multi-system tests. None of them recommends the "ice-cream cone", a suite that is mostly manual and end-to-end tests over a thin base of unit tests. The models disagree about the middle, and the disagreement is mostly about what a "unit" is in a given system. The working rule: put each test at the lowest level that can catch the defect you are worried about, and let the shape of your suite follow from where your risks are.

### Test Scope and Test Size Are Different

Google's testing practice separates two properties of a test. **Scope** is how much code a test exercises: a unit, a component with real collaborators, or the whole system. **Size** is what resources the test may use. A *small* test runs in one process with no network, sleeps or real file system. A *medium* test may use several processes on one machine. A *large* test may use anything, including remote systems.

Speed and determinism come from size, not scope. A test of a whole HTTP service that runs in one process against an in-memory fake is broad in scope and small in size. A "unit test" that opens a socket to a shared database is narrow in scope and large in size, and it will be flaky (it will pass and fail on the same code).

### Properties of a Good Test

A good test, at any level, has five properties.

| Property | What It Means | How You Lose It |
| --- | --- | --- |
| Fast | Runs on every save | Network, disk, sleeps |
| Deterministic | Same code, same result, every run | Time, randomness, concurrency, ordering, shared state, external systems |
| Isolated | Passes alone, in any order, in parallel | Hidden setup another test left behind |
| Readable | A tired on-call engineer can diagnose the failure from the message | `assertion failed` instead of `Parse("9000-8000") = {9000 8000}, want an error` |
| Fails for one reason | You know what broke without a debugger | One test checking fifteen unrelated things |

Under all five is one more rule: **a test must be able to fail.** Before you trust a new test, break the code it covers and watch the test fail. For example, change the reversed-range check in `Parse` from `high < low` to `high > low` and confirm the `"9000-8000"` test now fails; deleting the fix a test was written for works the same way. Then restore the code and watch it pass. The [PR Review manual](/docs/pr_review/) applies the same check to someone else's change.

## Unit, Integration, and End-to-End Tests

Each level of the pyramid exercises a different amount of the real system and catches a different kind of bug. This section defines the three levels and then shows how to write and run tests in Go, Python and shell.

| Kind | Exercises | Real Dependencies | Catches | Typical Size |
| --- | --- | --- | --- | --- |
| Unit | One behavior through its public interface | None; fakes or stubs for anything slow or nondeterministic | Logic bugs: wrong boundary, wrong branch, wrong calculation | Small |
| Integration | Your component plus at least one real dependency it does not control | Yes, one or two: a database, a message broker, another service's API | Bugs at the boundary: SQL that is wrong for the database engine, a serialization mismatch, a mock that behaved differently from the real dependency | Medium |
| End-to-end | The whole system through the real UI or public API | Everything, deployed the way production is | Wiring mistakes, gaps between teams, deployment defects that only exist when everything is assembled | Large |

A unit is a piece of behavior small enough to reason about alone, tested through its public interface. It is not "a class" or "a function". If you define the unit as a class and mock every collaborator, your tests encode how the code is split up today. The first refactor that moves a responsibility then breaks dozens of tests even though behavior did not change. Test the narrowest public interface that expresses a behavior, and use real collaborators wherever they are fast and deterministic.

### Go With `go test`

Go's test runner is built into the `go` command. Tests live in files ending in `_test.go`, and each test is a function named `TestXxx` that takes a `*testing.T`. The letter after `Test` must not be lowercase: `go test` runs `go vet` first, and vet stops the build with `malformed name` for a function such as `Testparse`.

The usual Go test is table-driven: a slice of cases, one loop, and `t.Run` giving each case its own named subtest. This test covers the `Parse` function from the opening example:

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

Run one subtest, verbosely. The `-run` pattern is the test name, a slash, and the subtest name. `go test` turns a space in a subtest name into an underscore, so the `single port` case is `TestParse/single_port`:

```console
$ go test -run 'TestParse/reversed' -v ./...
```

Run with the race detector and shuffled test order, both of which belong in every CI job:

```console
$ go test -race -shuffle=on ./...
```

The race detector watches memory access at run time and reports a data race: two goroutines (Go's lightweight threads) access the same variable without synchronization, and at least one of the accesses is a write. Concurrent reads alone are not a data race. The detector finds only races that the run actually executes, so a passing run does not prove the code is race-free; exercise the concurrent paths with realistic tests. A concurrency bug that passes most runs is the kind that reaches production. For example, a test that increments a shared counter from two goroutines without a lock can pass run after run without `-race`, and the detector usually reports the race on the first run with it. Go's documentation puts the race detector's cost at 2 to 20 times the execution time and 5 to 10 times the memory, which a unit suite can afford. Run it for every package that starts goroutines.

Integration tests need a real dependency, so keep them behind a build tag and out of the default `go test ./...`. A file that starts with the line `//go:build integration` compiles only when you ask for the tag:

```console
$ go test -tags integration ./...
```

### Python With `pytest`

pytest is the standard Python test runner. It collects functions named `test_*` from files named `test_*.py` or `*_test.py`, and reports any plain `assert` that fails, with the values on both sides.

A fixture supplies a test with something it needs. The built-in `tmp_path` fixture gives each test its own directory, and `monkeypatch` changes an environment variable or attribute and undoes the change afterward. `@pytest.mark.parametrize` is pytest's table-driven test. Give each case an `id` so failures and `-k` selections stay readable. In this example, `expired(names, keep)` returns the backups to delete: every name except the newest `keep`, oldest first.

```python
import pytest

from retention import expired


@pytest.mark.parametrize(
    ("names", "keep", "want"),
    [
        pytest.param([], 3, [], id="no-backups"),
        pytest.param(["c", "a", "b"], 2, ["a"], id="unsorted-input"),
    ],
)
def test_expired(names, keep, want):
    assert expired(names, keep) == want
```

Register your markers and turn on strict mode, so a misspelled marker such as `@pytest.mark.slwo` fails the run instead of silently selecting nothing. pytest 9 reads a native `[tool.pytest]` table in `pyproject.toml`. Older projects use `[tool.pytest.ini_options]`, where values are strings.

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

Add the pytest-randomly plugin early. It shuffles test order and reseeds the random number generators before each test. This exposes tests that pass only when they run in a certain order.

### Shell Scripts With ShellCheck and `bats`

Shell scripts run your deploys, backups and bootstrap steps, so they need tests as much as any other code. ShellCheck is a static analyzer for shell scripts: it reads the script without running it and reports known-dangerous patterns. This cleanup script looks reasonable:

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

SC2164 is the finding that loses data. If the directory does not exist, `cd` prints an error and returns a failure status, but the script keeps running in the directory it started in, and `rm -rf -- *` deletes that directory's files instead. The [Shell and Coreutils manual](/docs/shell_coreutils/) covers quoting and `set -euo pipefail` in depth. Fix every ShellCheck finding in a script before you write tests for it.

bats-core (Bash Automated Testing System) runs tests written as Bash functions; the [Bash manual](/docs/bash/) covers its version changes. Each `@test` block runs a command with `run`, which stores the exit code in `$status` and the output in `$output`. To keep a test away from the real system, put a fake version of an external command first on `PATH`. The script under test, `archive.sh`, takes a host name and prints the name of the archive it creates. This test file replaces `date` with a fake so the archive name is predictable:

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

When the output is not a terminal, as in CI, bats prints TAP (Test Anything Protocol) lines like these. In a terminal it prints the same results in a formatted list.

```text
1..3
ok 1 names the archive after the host and time
ok 2 missing host exits 2 with usage
ok 3 rejects a host name with a slash
```

A shell script is testable for the same reasons a Go function is: all logic lives in functions, functions exit through `return`, and every destructive action goes through something you can replace in a test.

## Test Doubles: Stubs, Fakes and Mocks

The bats tests above replaced `date` with a fake. A test double is anything that stands in for a real collaborator in a test. The five names below are useful because each one answers a different question.

| Double | What It Does | Use It When |
| --- | --- | --- |
| Dummy | Fills a parameter, never used | A constructor demands an argument the behavior under test never touches |
| Stub | Returns fixed answers | You need to force a state: a clock at a fixed time, a lookup that returns "not found" |
| Spy | A stub that also records how it was called | The behavior is an outgoing effect (an alert sent) and you assert on what happened afterward |
| Mock | Programmed with expected calls; fails the test if the calls do not match | The interaction itself is the contract you care about, and you accept that the test is tied to it |
| Fake | A working, simplified implementation (in-memory store, fake clock) | You want realistic behavior without the cost of the real dependency; the best default for databases, queues and clocks |

### Too Many Mocks Make Tests Break on Every Refactor

Over-mocking means every collaborator in every test is a strict mock. You can recognize it by these signs:

- Tests restate the implementation line by line ("expect `GetUser` with 42, then expect `Save`").
- A refactor that keeps behavior the same breaks dozens of tests.
- Tests pass while production fails, because the mock encodes what the author believed the dependency does, and the belief was wrong.
- The setup code is many times longer than the assertion.

The fix is an order of preference, not a ban on mocks:

1. Use the real implementation when it is fast and deterministic.
2. Use a fake when the real thing is slow or external. The best fake is one that the team owning the dependency publishes and maintains.
3. Use a stub or spy to force a state or observe an outgoing effect.
4. Use a strict mock only when the interaction itself is the contract.

Add one structural rule: **only mock types you own.** Wrap a third-party client in a small interface of your own, and test your code against a double of that interface. Then test the wrapper itself against the real service, or a container running it, in an integration test. The mock then describes what your code needs, not the vendor's whole API.

For a collaborator you replace with a stub, the most valuable test is usually not the success case. Test what a watcher does when the paging service is down, not only when it succeeds. A failure path that no test covers often turns into a silent retry loop or a crash the first time it runs.

### Contract Tests Check That Your Mocks Match the Real Service

A mock of another team's service can agree with your code while both are wrong. A contract test closes that gap. The consumer (the service that makes the calls) records the requests it sends and the responses it expects in a contract file. The provider (the service that answers) runs that file against its real code in its own CI, so a change that breaks the consumer fails on the provider's side before it ships. This style is called consumer-driven contract testing, and Pact is a common tool for it.

When the interface is defined in a schema, a breaking-change check is a lighter option. Compare the new OpenAPI or protobuf definition against the last released one in CI, and fail the build when a field is removed or changes type.

## Property-Based Testing and Fuzzing

Example-based tests check the cases you thought of. A **property** is a statement that must hold for every valid input, not only the ones you wrote down. A property testing library generates many inputs, runs the property against each, and when one fails, shrinks it to the smallest input that still breaks the property.

| Pattern | Statement | Platform Example |
| --- | --- | --- |
| Round trip | `decode(encode(x)) == x` | Label sets, config serialization, `Parse(r.String())` |
| Invariant | Some quantity is preserved | A retention calculation keeps exactly `min(n, keep)` items |
| Idempotence | `f(f(x)) == f(x)` | Normalizing a hostname; applying a config twice |
| Oracle | A fast implementation agrees with a slow, obvious one | An optimized CIDR matcher against a loop over the standard library |
| No crash | Any input returns a value or an error, never a panic | Every parser exposed to the network |

In Python, Hypothesis marks a test with `@given` and one strategy per argument that describes valid inputs. This test states the retention invariant for the `expired` function from the pytest section: whatever the list of names and the keep count, the function deletes exactly the surplus.

```python
from hypothesis import given, strategies as st

from retention import expired


@given(st.lists(st.text(min_size=1), unique=True), st.integers(min_value=0, max_value=50))
def test_expired_deletes_only_the_surplus(names, keep):
    assert len(expired(names, keep)) == max(0, len(names) - keep)
```

In Go, `pgregory.net/rapid` does the same inside `go test`. The standard library's `testing/quick` is frozen and does not shrink failing inputs. A typical catch: a label encoder that round-trips every example anyone wrote by hand fails as soon as the generator produces a value containing the separator character, and the library shrinks the failure to a one-character input.

Property testing pays most on pure logic with clear rules: serialization, parsing, state machines. It pays least on code whose correctness is mostly about external effects or UI, where there is no clean property to state.

Go also includes coverage-guided fuzzing, since Go 1.18. A fuzz test is a `FuzzXxx` function that feeds generated bytes or strings to your code and keeps inputs that reach new code paths. Use it for parsers of untrusted input. Seed it with real examples, and commit any input that makes it crash as a permanent regression test. The `-fuzz` flag works on exactly one package, so name the package instead of `./...`. With `./...` across several packages, `go test` stops with `cannot use -fuzz flag with multiple packages`. Fuzz one target for a minute, running no ordinary tests:

```console
$ go test -run '^$' -fuzz FuzzParse -fuzztime 60s ./<package>
```

## Code Coverage Shows What Ran, Not What Was Checked

Coverage measures which lines of code your tests executed. It answers one question: which code did no test run? It cannot tell you whether any test checked the result of the code that ran.

Write a coverage profile for the module:

```console
$ go test -coverprofile=cover.out ./...
```

Print coverage per function from that profile:

```console
$ go tool cover -func=cover.out
```

Covered code can still hide a bug. In the `Parse` example, change the reversed-range check from `high < low` to `high <= low` and the whole suite still passes, even though `"8000-8000"`, a valid one-port range, is now rejected. No test case passes a range with equal endpoints, and the single-port case takes a different branch. The line is covered and the boundary is unchecked.

Use coverage in two ways. Look at uncovered code during review and decide on purpose whether each gap matters. Fail a pull request that lowers coverage of its own changed lines, rather than requiring one global percentage. Google's published guidance treats 60 percent as acceptable, 75 percent as commendable and 90 percent as exemplary, and warns against treating the number as a goal. A required global target produces tests that execute code without asserting anything.

### Mutation Testing Finds Assertions You Are Missing

**Mutation testing** answers the question coverage cannot: would your tests notice if the code changed? A tool makes a small deliberate change to your code, called a mutant (flip `<` to `<=`, delete a statement), and reruns your tests. If a test fails, the mutant is killed. If every test still passes, the mutant survived, and you have found a change your suite does not notice. The `high <= low` change above is the kind of mutant a tool reports as surviving.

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

Mutation testing is slow, because it reruns your tests once per mutant. Point it at code where a wrong answer is expensive: parsers, policy logic, money, access control. Run it against what changed rather than the whole tree every time; Gremlins takes `--diff <git-ref>` and tests only mutants in lines changed since that reference. Triage each surviving mutant before you add a test. A survivor can change observable behavior your suite should catch (add an assertion), behave exactly like the original code (document it, or suppress it with the tool's marker), change an implementation detail no test should pin down (leave it), or reveal a test selection or setup problem (fix the run). Do not chase the score to 100 percent.

## Testing Infrastructure Code

Everything so far applies to infrastructure code too. Infrastructure code often has a larger blast radius than application code: one bad module change can replace a database or open a firewall in every environment at once. Arrange the checks so most defects are caught at the cheap levels.

| Level | What It Checks | Tools | Cost per Run |
| --- | --- | --- | --- |
| Static analysis | Syntax, known-bad patterns, schema validity | ShellCheck, hadolint, yamllint, TFLint, `terraform validate` | Seconds |
| Policy tests | Organizational rules over rendered config or plans | OPA with Conftest, Kyverno CLI | Seconds |
| Unit-style IaC tests | Module logic against mocked or plan-only providers | `terraform test` with `command = plan` and mocks | Seconds to a minute |
| Converge tests | Real execution against a disposable target | Molecule, `terraform test` with apply, Terratest | Minutes, plus cloud cost |
| Smoke and acceptance | The real environment works after a change | Smoke scripts, synthetic checks | Minutes |

A few terms in this table:

- **IaC** means infrastructure as code: servers, networks and cloud resources described in files and created by a tool.
- **Policy tests** run rules written in a policy language against configuration. Open Policy Agent (OPA) and its command-line tool Conftest use the Rego language. The [Kyverno manual](/docs/kyverno/) covers Kyverno's YAML policies.
- A **converge test** applies your code to a real, disposable machine or account and checks the result.
- A **smoke test** is a short check, after a deploy, that the system starts and answers basic requests. A **synthetic check** runs that kind of request on a schedule against the live system.

Test infrastructure at the cheapest level that can catch the defect you care about. A missing required tag is a policy test, not a real deploy. Whether a security group blocks a port is a converge or smoke test, because only the cloud can answer that.

### Static Analysis: Linters for Scripts, Dockerfiles, YAML and Terraform

Linters are the cheapest tests you have. Each of these reads files without running them, in seconds.

| Tool | Checks | Finds |
| --- | --- | --- |
| `shellcheck script.sh` | Shell scripts | `cd` without `\|\| exit`, unquoted expansions, fragile `for f in $(ls ...)` loops |
| `hadolint Dockerfile` | Dockerfiles | `FROM image:latest` (DL3007), unpinned package installs (DL3008), shell-form `CMD` that does not receive `SIGTERM` (DL3025) |
| `yamllint .` | YAML | Duplicate keys, which most parsers resolve by silently keeping the last one; bad indentation |
| `tflint` | Terraform, with provider plugins | Invalid instance types and other provider-specific mistakes `terraform validate` cannot see |

Terraform has two built-in checks of its own. Check that every file is formatted, without changing any file:

```console
$ terraform fmt -check -recursive
```

Check the configuration for syntax errors, wrong argument names and type mismatches. It needs an initialized working directory (`terraform init`) but no cloud credentials:

```console
$ terraform validate
```

Treat a linter finding as a test failure. Treat a suppression like any other code change: inline, with a stated reason, reviewed.

### Terraform Plan Checks

`terraform test` runs test files that end in `.tftest.hcl`. It arrived in Terraform 1.6, and OpenTofu's `tofu test` reads the same format. Each file holds `run` blocks. A `run` block applies by default, which creates real infrastructure. Set `command = plan` to test the module's own logic, variable validation and computed outputs without applying resource changes. A plan still configures the real providers and reads data sources, which can need credentials and network access. For an offline logic test, add a `mock_provider` block for each provider the module uses, such as `mock_provider "aws" {}` at the top of the test file (Terraform 1.7 and later), so no real provider runs. Use real providers with limited credentials for integration tests. The [Terraform manual](/docs/terraform/) covers plan, apply and state.

This test assumes the module's `cidr` variable has a `validation` block that rejects networks larger than a `/16`:

```hcl
run "rejects_oversized_block" {
  command = plan
  variables {
    cidr = "10.0.0.0/8"
  }
  expect_failures = [var.cidr]
}
```

`expect_failures` tests the negative case. The run passes only if that variable's validation fails, so it catches someone deleting the validation block later.

Run every test file in the module:

```console
$ terraform test
```

For modules built on real providers, `mock_provider` and `override_resource` (Terraform 1.7 and later) test plan and apply logic with no credentials at all. A mocked provider accepts an instance type that does not exist, so mocks test your module's logic, not the provider's behavior. Keep a small number of real apply tests, in a sandbox account, for what only the provider can tell you.

A `terraform plan` is a prediction computed from state and the provider's schema. Reviewing it catches the change that would replace a database, but reading is not testing. The plan cannot know that the cloud will reject an instance type in that region. It shows every `(known after apply)` attribute as unknown. And a 400-line plan read at the end of a day gets skimmed. Make plans testable, not only readable, by running policy against the plan in JSON form.

Save a plan to a file:

```console
$ terraform plan -out=plan.tfplan
```

Convert the saved plan to JSON:

```console
$ terraform show -json plan.tfplan > plan.json
```

In plan JSON, each entry in `resource_changes` has a `change.actions` list. A replacement shows as `["delete", "create"]` or `["create", "delete"]`. This Conftest policy, saved as `policy/plan.rego`, denies any plan that deletes or replaces a resource. Conftest reads policies from the `policy/` directory and looks for `deny` rules in the `main` package by default.

```rego
package main

deny contains msg if {
  some rc in input.resource_changes
  "delete" in rc.change.actions
  msg := sprintf("%s would be deleted or replaced", [rc.address])
}
```

Evaluate your Rego policies against the plan. Conftest prints each denial and exits with a nonzero status, which fails the CI job:

```console
$ conftest test plan.json
```

A policy is code, so test it too. `opa test` runs every rule whose name starts with `test_`. By convention, tests live in a file ending in `_test.rego`, in a package ending in `_test`. This file, `policy/plan_test.rego`, proves the policy denies a replacement and allows an in-place update:

```rego
package main_test

import data.main

test_replacement_is_denied if {
  count(main.deny) == 1 with input as {"resource_changes": [{"address": "aws_db_instance.main", "change": {"actions": ["delete", "create"]}}]}
}

test_update_is_allowed if {
  count(main.deny) == 0 with input as {"resource_changes": [{"address": "aws_s3_bucket.logs", "change": {"actions": ["update"]}}]}
}
```

Run the policy unit tests:

```console
$ opa test policy/ -v
```

### Ansible Molecule, in Brief

Molecule tests Ansible roles and playbooks against disposable instances; the [Ansible manual](/docs/ansible/) covers its day-to-day commands. `molecule test` runs a fixed sequence of actions: dependency, cleanup, destroy, syntax, create, prepare, converge, idempotence, side_effect, verify, cleanup, destroy.

Run the full sequence:

```console
$ molecule test
```

Two steps carry most of the value. **Idempotence** runs converge a second time and fails if any task reports `changed`. It catches a role that does not settle into a fixed state, such as a shell task without `creates` or a template stamped with a timestamp. **Verify** runs ordinary Ansible assertions against the resulting state. Service state is not part of the default facts, so gather it first:

```yaml
- name: Gather service facts
  ansible.builtin.service_facts:

- name: The service is enabled and running
  ansible.builtin.assert:
    that:
      - "'chronyd.service' in ansible_facts.services"
      - ansible_facts.services['chronyd.service'].state == 'running'
      - ansible_facts.services['chronyd.service'].status == 'enabled'
```

`state` says whether the service runs now, and `status` says whether systemd starts it at boot. A static unit, one that has no install section and starts only when another unit pulls it in, reports `static`, so change the expected `status` for a service managed that way.

During development, run `molecule converge` and `molecule verify` alone, without recreating the instance each time.

### Container Structure Tests

A Dockerfile that passes the linter can still build an image that lacks a binary, runs as root, or exposes the wrong port. container-structure-test checks the built image itself against a YAML file of expectations. Every file must declare `schemaVersion: 2.0.0`:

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

Test the image digest you are about to push, then scan the same digest, so the image you checked is the image that ships. The [Docker manual](/docs/docker/) and [Trivy manual](/docs/trivy/) cover building and scanning.

## Order Tests in CI by Cost and Speed

The CI pipeline is where you decide which tests run on every change and which can wait. The [Pipelines manual](/docs/pipelines/) covers how to build one; this section covers what to put in each stage. Run the checks that are cheapest and most likely to fail first, so a developer learns about a typo in seconds instead of after a slow stage. The figure shows the path one change takes through these stages.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/testing-light.svg" alt="The order a change meets its tests, cheapest and fastest first. 1: before the push, pre-commit hooks run format and lint checks in seconds. 2: on the pull request, the fast stage builds, runs static analysis and unit tests in under 5 minutes. 3: the medium stage runs integration, contract and image tests in under 15 minutes. Both pull request stages block the merge. 4: after merge, the change deploys to a staging or ephemeral environment for smoke and end-to-end tests in under 30 minutes, which blocks promotion. 5: every deploy runs a smoke test and canary analysis, and a failure there triggers a rollback to the previous version. Separately, scheduled jobs run fuzzing, mutation testing, soak tests and chaos experiments for hours, and open an issue with an owner instead of blocking a merge." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/testing-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Each stage costs more time than the one before it, so a cheap failure stops the change early. Scheduled jobs run outside this path and open issues instead of blocking a merge.</figcaption>
</figure>

| Stage | Contents | Budget | Blocks Merge |
| --- | --- | --- | --- |
| Pre-commit (local) | Format, lint, ShellCheck, secrets scan on changed files | Seconds | Locally |
| PR: fast | Build, static analysis, unit tests with race detector, policy unit tests, dependency scan | Under 5 minutes | Yes |
| PR: medium | Integration tests with containers, contract tests, chart and IaC tests, image build and image tests | Under 15 minutes | Yes |
| Post-merge | Deploy to ephemeral or staging, smoke, API end-to-end, a few browser journeys, short load test with thresholds | Under 30 minutes | Blocks promotion |
| Scheduled | Fuzzing, mutation testing, soak, full dynamic security scans, restore drills, chaos experiments | Hours | Opens issues |
| Every deploy | Smoke test against the deployed version; canary analysis | Minutes | Triggers rollback |

Terms in the table that earlier sections did not define:

- A **secrets scan** looks for passwords, tokens and keys committed by mistake.
- An **ephemeral environment** is a short-lived copy of the system, created for one pull request or one test run and then deleted.
- A **soak test** runs the system under steady load for hours to find slow problems such as memory leaks.
- **Canary analysis** sends a small share of real traffic to the new version and compares its error rate and latency with the old version before sending the rest.

The budgets are judgment, not fixed rules. The principle is that the pull request stages must stay fast enough that people wait for them instead of switching to other work. When a stage exceeds its budget, treat the slowness as a defect with an owner.

Run independent stages as parallel jobs, and run tests in parallel within a job: `go test` runs packages in parallel by default, and `pytest -n auto` spreads tests across workers. Parallel runs expose hidden shared state. That is useful: a test that fails only in parallel was already broken.

This minimal GitHub Actions workflow, saved as `.github/workflows/test.yml`, runs on every pull request: the fast stage, then the integration stage. It installs the Go version that `go.mod` names instead of relying on whatever the runner image carries. It pins each action by full commit SHA rather than a tag that can move, as the Pipelines manual recommends for anything security-sensitive; replace each `<full-commit-sha>` with the commit of the action release you choose:

```yaml
# .github/workflows/test.yml
name: test
on:
  pull_request:
permissions:
  contents: read
jobs:
  fast:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@<full-commit-sha>
      - uses: actions/setup-go@<full-commit-sha>
        with:
          go-version-file: go.mod
      - run: go vet ./...
      - run: go test -race -shuffle=on ./...
  integration:
    needs: fast
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@<full-commit-sha>
      - uses: actions/setup-go@<full-commit-sha>
        with:
          go-version-file: go.mod
      - run: go test -tags integration ./...
```

The integration job passes only when the dependencies its tests need, such as a database, are available on the runner: declare them as `services:` on the job, or have the tests start them.

Set `timeout-minutes` on every job. The default is 360 minutes, so without it a hung test holds a runner for six hours before the job fails.

## Flaky Test Triage

A flaky test passes and fails on the same code. Treat it as a defect with a cost, not as random noise. The main cost is trust. Once engineers see red builds turn green on retry, they learn that red probably means nothing, they start retrying without reading the failure, and the next real failure gets retried and merged too.

Handle a flaky test in this order:

1. **Detect.** A test that both passed and failed on the same commit is flaky by definition. If your CI does not compute this, rerun failed tests once automatically and record any that pass on rerun as flaky, while still reporting the original failure. Never report a green build from a run you had to repeat without saying so.
2. **Quarantine.** Exclude the test from the required job and run it in a scheduled or non-blocking job that still reports, with the same explicit selector in both commands. In pytest, mark the test and run `-m "not quarantine"` in the required job and `-m quarantine` in the quarantine job. In Go, put the test behind a build tag that only the quarantine job passes, or have it call `t.Skip` with its issue link unless an environment variable that only the quarantine job sets is present. Check the quarantine job's report to confirm the test ran, not only that it was skipped. Keep a test in quarantine for days, not months.
3. **Own.** Every quarantined test gets an issue, an owner and a deadline. Past the deadline, the owner fixes it or deletes it. Deleting is a valid outcome when the test is no longer worth its cost.
4. **Diagnose by category.** Most flaky tests trace to one of six causes: time, randomness, concurrency, ordering, shared state and external systems. Reproduce the failure on purpose, under the race detector, with shuffled order, and under load, because some failures appear only when the machine is busy. The commands are in [Reproduce a Flaky Test](#reproduce-a-flaky-test).
5. **Fix the cause, not the symptom.** Inject the clock, seed or record the random source, use the race detector and real synchronization instead of sleeps, sort before comparing, give each test its own state, and replace a shared environment with a hermetic one (an environment the test creates for itself and that nothing else touches). A `sleep(2)` added to make a test pass is a slower flaky test, not a fix. A retry wrapped around a flaky test is not a fix either.

Track the quarantine count and the flaky rate as team metrics, the same way you track any other defect backlog. A rising count means the triage process is not working, not that the code got worse.

### Reproduce a Flaky Test

A flaky test fails only sometimes, so run it many times in a row to make the failure appear. Run one Go test 100 times:

```console
$ go test -count=100 -run TestName ./...
```

Run it 100 times under the race detector, in shuffled order:

```console
$ go test -race -shuffle=on -count=100 -run TestName ./...
```

Run one pytest test 100 times (needs the pytest-repeat plugin):

```console
$ pytest --count=100 -k test_name
```

## Prove a Change by Hand Before You Trust It

A test suite proves what it covers. Much platform work has no suite in front of it: a new release of a service, an edited configuration file, a data migration, a script you wrote this morning, a binary you downloaded. You still need proof before you trust the change, and you need to be able to produce it on your own. This section gives the working habits that produce that proof: try the change somewhere disposable, start what you need and stop it cleanly, ask the system instead of assuming, wait with a limit, compare before and after, read output with a tool, make the check fail on purpose, and leave nothing running.

Each technique follows the rule from [A Green Build Proves Only What Could Have Failed](#a-green-build-proves-only-what-could-have-failed): a check counts only if it could have failed. For each one, the text says what a pass proves and what it does not.

### Try It in a Throwaway Directory First

You want to run a script, an installer or a migration for the first time, and you do not yet know what it writes or deletes. Run it first in a directory that exists only for this test. A pass proves the tool works from a clean start and shows you every file it creates. It does not prove the tool behaves the same against your real data, which may be larger or older.

Create a private temporary directory and keep its path in a variable. `mktemp -d` makes a new, empty directory with a random name that only your user can open, so two test runs never collide:

```console
$ work=$(mktemp -d)
```

Run `echo "$work"` to see the path, so you can find the files later.

Copy the data you want to test against into the directory. Test on a copy, never on the original. `cp -a` keeps permissions, timestamps and symbolic links, so the copy behaves like the source:

```console
$ cp -a <data-dir> "$work/"
```

Do not copy a database file while the database is running. A plain copy of a live SQLite file can catch a half-written page, and the test then fails for a reason your change did not cause. Ask SQLite for a consistent copy instead:

```console
$ sqlite3 <app>.db ".backup '$work/<app>.db'"
```

In a script, remove the directory on every exit, including a failure halfway through. `trap ... EXIT` runs the cleanup when the script ends for any reason:

```bash
#!/bin/bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
```

A pass: the tool finishes, and the directory holds only the files you expected. A cheap failure: the tool writes outside the directory, or expects a settings file that does not exist yet. The next technique stops it from touching your real settings while you find out.

### Keep a Tool Away From Your Real Settings With a Fake HOME

The tool under test reads or writes settings in your home directory, such as `~/.gitconfig`, `~/.kube/config` or `~/.config/<tool>/`. A test run that edits those files changes how every later command behaves, and you may not notice for days. Most command-line tools find their settings through the `HOME` environment variable, so pointing `HOME` at an empty directory gives the tool a clean, separate home. A pass proves the tool works on a first run with no settings. It does not protect files the tool finds through an absolute path or through another variable, such as `KUBECONFIG`; set those too.

Record checksums of your real settings files first, so you can prove later that the test did not change them. On Linux, `sha256sum` takes the same file arguments without `-a 256`:

```console
$ shasum -a 256 ~/.gitconfig ~/.kube/config > "$work/real-config.sha256"
```

Create the fake home:

```console
$ mkdir -p "$work/home"
```

Run the tool with `HOME` set for that one command. This example writes a global Git setting, which lands in `$work/home/.gitconfig` instead of your own file:

```console
$ HOME="$work/home" git config --global user.name "Test User"
```

To go further, start the tool with an empty environment. `env -i` clears every variable, so no token, profile or proxy setting from your shell reaches the tool, and you pass back only what it needs. Give the tool's full path if it is not in `/usr/bin` or `/bin`:

```console
$ env -i HOME="$work/home" PATH=/usr/bin:/bin <tool> --version
```

When you finish, check the real files against the checksums you recorded:

```console
$ shasum -a 256 -c "$work/real-config.sha256"
```

A pass prints `OK` after each file. `FAILED` means the test changed a real file: find out what changed before you run anything else.

### Run It in a Disposable Container

You want to try a tool, a package install or a build on a clean operating system, or on one your laptop does not run. A container started with `--rm` is deleted when it exits, so each run starts from the same image and leaves nothing behind. Mount your work read-only, so a mistake inside the container cannot change your files. A pass proves the work runs on that image with only what you gave it. It does not prove it runs on a real host, where the kernel, systemd and hardware differ. The [Docker manual](/docs/docker/) covers images and mounts.

Open an interactive shell in a fresh container, with the current directory mounted read-only at `/src`:

```console
$ docker run --rm -it -v "$PWD":/src:ro -w /src <image> sh
```

Run one command with no network at all. `--network none` proves the work needs nothing from the internet, which is the check that matters before you carry it to a disconnected site:

```console
$ docker run --rm --network none -v "$PWD":/src:ro -w /src <image> <command>
```

Read the help of a tool from its published image without installing it on your machine. `--entrypoint` replaces the program the image runs by default:

```console
$ docker run --rm --entrypoint <binary> <image> --help
```

Label anything you start in the background, so you can find and remove it later without touching other containers. `-d` runs the container detached:

```console
$ docker run -d --label purpose=test --name <test-name> <image>
```

List every container that carries the label, running or stopped:

```console
$ docker ps -a --filter label=purpose=test
```

A pass: the command exits 0 and the read-only mount was enough. A `Read-only file system` error is useful too: it shows you exactly where the work tries to write, so you can give it a writable scratch mount such as `-v "$work":/out`.

### Test Against a Disposable Local Cluster

You want to try a manifest, a Helm chart, an operator or an admission policy before it reaches a shared cluster. k3d (k3s, a small Kubernetes distribution, running in Docker containers) and kind (Kubernetes in Docker) each build a throwaway cluster on your machine. Create one, test, and delete it. A pass proves the manifests apply and the workload starts on that Kubernetes version. It does not prove the same on your real cluster, which has its own storage classes, network policies, admission webhooks and node sizes. The [Kubernetes manual](/docs/kubernetes/) covers the objects you test.

Keep the test cluster's credentials out of your real kubeconfig, so a later command cannot reach the wrong cluster by accident. Create a k3d cluster without changing the default kubeconfig:

```console
$ k3d cluster create <test-name> --kubeconfig-update-default=false
```

Write its kubeconfig into your work directory:

```console
$ k3d kubeconfig get <test-name> > "$work/kubeconfig"
```

Point `kubectl` at that file for the rest of this shell session:

```console
$ export KUBECONFIG="$work/kubeconfig"
```

Confirm the cluster answers and its node is `Ready`:

```console
$ kubectl get nodes
```

With kind, give the kubeconfig path when you create the cluster. `--wait` holds until the control plane is ready, up to the time you give:

```console
$ kind create cluster --name <test-name> --kubeconfig "$work/kubeconfig" --wait 120s
```

Load an image you built locally into the kind nodes, so you can test it without pushing it to a registry:

```console
$ kind load docker-image <image>:<tag> --name <test-name>
```

k3d does the same with its own import command:

```console
$ k3d image import <image>:<tag> -c <test-name>
```

When you finish, delete the clusters. Deleting a cluster destroys every workload and volume in it. Delete the k3d cluster:

```console
$ k3d cluster delete <test-name>
```

Delete the kind cluster:

```console
$ kind delete cluster --name <test-name> --kubeconfig "$work/kubeconfig"
```

Confirm no k3d cluster with that name is left:

```console
$ k3d cluster list
```

Confirm the same for kind. With no clusters left, it prints `No kind clusters found.`:

```console
$ kind get clusters
```

### Start a Service in the Background and Stop Exactly That Process

You need a running server to test against: a new build of your own service, a stand-in for a dependency, or a preview of a site. Starting it in the background frees your terminal. The risk is in the cleanup: `pkill <name>`, or killing whatever holds a port, can stop a real instance that happens to match. Capture the process ID (PID) of the process you started, and stop that PID and nothing else.

Pick a port nothing uses. No output means no process listens on port 18080:

```console
$ lsof -nP -iTCP:18080 -sTCP:LISTEN
```

Start the server in the background on that port, with its output in a log file. The trailing `&` returns your prompt at once:

```console
$ ./<server> --port 18080 > "$work/server.log" 2>&1 &
```

Save its PID straight away. `$!` holds the PID of the most recent background command, and the next background command replaces it:

```console
$ pid=$!
```

Wait until the server answers, for 30 seconds at most. The loop retries quietly; `timeout` stops it and exits with status 124 if the server never answers. `timeout` is part of GNU coreutils: Linux distributions include it, and on macOS the Homebrew coreutils package installs it as `gtimeout`.

```console
$ timeout 30 sh -c 'until curl -fs -o /dev/null http://127.0.0.1:18080/healthz; do sleep 1; done'
```

If the wait fails, read the end of the log before you try anything else. The reason is usually there:

```console
$ tail -n 50 "$work/server.log"
```

Check that the process you started is still running. `kill -0` sends no signal; it only reports, through its exit status, whether the PID exists and you may signal it:

```console
$ kill -0 "$pid"
```

Run your tests. Then stop the server by its PID:

```console
$ kill "$pid"
```

Wait for it to exit. `wait` works only in the shell that started the process. Exit status 143 is normal here: it means the process ended on the `SIGTERM` signal that `kill` sent (128 plus signal number 15).

```console
$ wait "$pid"
```

Confirm the port is free again. No output is a pass:

```console
$ lsof -nP -iTCP:18080 -sTCP:LISTEN
```

To keep a server running after you close the terminal, start it with `nohup`. It makes the process ignore the hangup signal the terminal sends when it closes:

```console
$ nohup ./<server> --port 18080 > "$work/server.log" 2>&1 &
```

A new shell does not know `$!`, so write the PID to a file as soon as the server starts:

```console
$ echo "$!" > "$work/server.pid"
```

Stop it later, from any shell, by the PID in that file:

```console
$ kill "$(cat "$work/server.pid")"
```

In a script, put the whole pattern together, with a `trap` that stops the server and removes the work directory on every exit:

```bash
#!/bin/bash
set -euo pipefail
work=$(mktemp -d)
./server --port 18080 > "$work/server.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null; rm -rf -- "$work"' EXIT
if ! timeout 30 sh -c 'until curl -fs -o /dev/null http://127.0.0.1:18080/healthz; do sleep 1; done'; then
  tail -n 50 "$work/server.log"
  exit 1
fi
curl -fsS http://127.0.0.1:18080/healthz
```

### Ask the Service With curl Instead of Assuming

A deploy reported success, a container shows `Up`, a port is open. None of those proves the service answers correctly. Send it the request a user sends and read the answer. curl is the command-line HTTP client on nearly every system. The [Platform Triage manual](/docs/platform_triage/#find-which-proxy-returned-the-error) uses the same tool to find which proxy returned an error.

Before each request, write down the answer you expect. A `200` you did not predict is not evidence.

Print only the HTTP status code. `-o /dev/null` throws the body away, and `-w` prints the variables you name once the transfer ends. A `000` means curl got no HTTP response at all, because the connection failed first:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18080/
```

Make an HTTP error fail the command. Without `--fail` (`-f`), curl exits 0 on a 404 or a 500, so a script carries on as if all is well. With it, curl exits 22 on any status of 400 or above. `-sS` hides the progress meter but still prints errors:

```console
$ curl -fsS http://127.0.0.1:18080/healthz
```

Follow redirects and print where you ended up. A moved path or a login page often answers `301` or `302`, and the status of the final page is the one that matters:

```console
$ curl -sSL -o /dev/null -w '%{http_code} %{url_effective}\n' http://example.com/
```

Show the response headers and discard the body. `-D -` writes the headers to standard output. Prefer it to `-I`, which sends a `HEAD` request that some servers handle differently from the `GET` your users send:

```console
$ curl -sS -D - -o /dev/null https://example.com/
```

Send the headers a browser sends, to reproduce a refusal that only browsers see. Protection against cross-site form posts, for example, often depends on the `Origin` header:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://example.org' http://127.0.0.1:18080/<form-path>
```

Send JSON to an API, the way a client does:

```console
$ curl -fsS -X POST -H 'Content-Type: application/json' -d '{"name": "test-item"}' http://127.0.0.1:18080/api/items
```

Time each phase of a request, to see whether slowness is in the name lookup, the connection, the TLS handshake or the server. Each value is seconds since the request started:

```console
$ curl -s -o /dev/null -w 'dns %{time_namelookup} connect %{time_connect} tls %{time_appconnect} first-byte %{time_starttransfer} total %{time_total}\n' https://example.com/
```

Test a new server under its real name before you change DNS. `--resolve` sends this one request to the address you give, while the request still carries the real host name for TLS and routing:

```console
$ curl -sS -o /dev/null -w '%{http_code}\n' --resolve app.example.com:443:192.0.2.20 https://app.example.com/healthz
```

Add `--max-time 10` to any request a script makes, so a silent server cannot hang the script; [Make the Check Fail on Purpose](#make-the-check-fail-on-purpose) uses it.

### Wait With a Limit Instead of Sleeping Blindly

You started something that takes time to become ready: a container, a database, a rollout. `sleep 30` is wrong both ways. When the thing is ready in five seconds you wait 25 for nothing, and when it needs 40 your next command fails for a reason unrelated to your change. That is how a flaky check is born (see [Flaky Test Triage](#flaky-test-triage)). Instead, poll for the ready state and give up after a stated limit. A pass proves the condition became true within the limit. A timeout proves only that it did not, so read the logs to learn why.

Poll until a condition is true, then report how the wait ended. Exit status 0 means the condition came true; 124 means `timeout` stopped the wait:

```console
$ timeout 60 sh -c 'until curl -fs -o /dev/null http://127.0.0.1:18080/healthz; do sleep 2; done'; echo "exit status: $?"
```

Wait for the log line a service writes when it is ready:

```console
$ timeout 60 sh -c 'until grep -q "listening on" <log-file>; do sleep 1; done'
```

Wait for a process you did not start in this shell, such as a long copy, to finish. `kill -0` succeeds for as long as the process exists:

```console
$ timeout 600 sh -c 'while kill -0 <pid> 2>/dev/null; do sleep 5; done'
```

Wait for a PostgreSQL container to accept connections. `pg_isready` is PostgreSQL's own readiness check:

```console
$ timeout 60 sh -c 'until docker exec <container> pg_isready -q; do sleep 1; done'
```

When an image defines a health check, read the state Docker computed. It prints `starting`, `healthy` or `unhealthy`:

```console
$ docker inspect -f '{{.State.Health.Status}}' <container>
```

In Kubernetes, use the waits built into `kubectl` instead of a loop. Each one exits nonzero with a `timed out waiting for the condition` error when the limit passes. Wait for a Deployment's rollout to finish, or fail after two minutes:

```console
$ kubectl -n <namespace> rollout status deployment/<deployment> --timeout=120s
```

Wait until every pod with a label is Ready:

```console
$ kubectl -n <namespace> wait --for=condition=Ready pod -l app=<app> --timeout=120s
```

Wait for a Job to complete:

```console
$ kubectl -n <namespace> wait --for=condition=Complete job/<job> --timeout=300s
```

Wait until a field reaches a value, for an object that has no Ready condition. This waits for a custom resource's phase:

```console
$ kubectl -n <namespace> wait --for=jsonpath='{.status.phase}'=Ready <kind>/<name> --timeout=120s
```

Wait until an object is gone, before you create it again:

```console
$ kubectl -n <namespace> wait --for=delete pod/<pod> --timeout=60s
```

### Compare Before and After

You are about to change a configuration, migrate data or copy files, and afterward you will need to say what changed. Memory is not evidence. Save the state before, make the change, look at the state after, and let a tool show the difference. A clean comparison proves the files match; it says nothing about whether a running process has loaded the new file.

Save a copy of the file you are about to edit. `cp -p` keeps its timestamp and permissions:

```console
$ cp -p /etc/<app>/config.yaml "$work/config.yaml.before"
```

After the edit, show exactly what changed, in unified format with context lines:

```console
$ diff -u "$work/config.yaml.before" /etc/<app>/config.yaml
```

Compare two directory trees and list only the files that differ or exist on one side. `-r` recurses, and `-q` names the files instead of printing their differences:

```console
$ diff -rq <dir-a> <dir-b>
```

Compare two JSON documents by content, not by layout. `jq -S` sorts the keys, so two files that differ only in key order compare equal:

```console
$ diff <(jq -S . before.json) <(jq -S . after.json)
```

Prove two files are byte for byte identical. `cmp -s` prints nothing and sets only its exit status, which suits a script:

```console
$ cmp -s <file-a> <file-b> && echo identical || echo different
```

For a copy of many files, write a checksum manifest of the source, with paths relative to its top and sorted so the manifest itself is stable:

```console
$ (cd <source-dir> && find . -type f -exec shasum -a 256 {} + | sort -k 2) > "$work/manifest.sha256"
```

Check the copy against the manifest. Every line must end in `OK`; one `FAILED`, or a file that cannot be read, means the copy is not complete:

```console
$ (cd <copy-dir> && shasum -a 256 -c "$work/manifest.sha256")
```

Count rows before and after a database migration, and compare the two numbers. Equal counts do not prove the data is right, but unequal counts prove it is wrong, cheaply. This uses a `psql` connection service entry, as the [Platform Triage manual](/docs/platform_triage/#inspect-the-database-without-changing-state) describes; `-At` prints the bare number:

```console
$ psql 'service=<service-name>' -At -c 'SELECT count(*) FROM <table>'
```

Count the files in a tree, before and after a copy or a cleanup:

```console
$ find <dir> -type f | wc -l
```

### Back Up and Prove the Restore Before You Change Anything

The change can lose data: a migration, an upgrade, a cleanup. A backup file that exists proves nothing until you have read it back. Make the backup, list it, restore it to a scratch location, and compare. Only then make the change. A matching restore proves the archive is complete and readable today. It does not prove the application can start from it. For a database, use the database's own backup tool and a restore drill, as the [Backup and Recovery manual](/docs/backup_recovery/) describes.

Archive the application's configuration directory. `-C /etc` makes the paths inside the archive relative to `/etc`:

```console
$ sudo tar -czf "$work/<app>-config.tar.gz" -C /etc <app>
```

List the archive, to prove it is readable and holds what you expect:

```console
$ tar -tzf "$work/<app>-config.tar.gz"
```

Restore it into a scratch directory:

```console
$ mkdir "$work/restore" && tar -xzf "$work/<app>-config.tar.gz" -C "$work/restore"
```

Compare the restored copy with the original. No output is a pass:

```console
$ sudo diff -r /etc/<app> "$work/restore/<app>"
```

Record the archive's checksum beside it, so you can prove later that the archive has not changed:

```console
$ shasum -a 256 "$work/<app>-config.tar.gz" > "$work/<app>-config.tar.gz.sha256"
```

The work directory is temporary, so copy the archive and its checksum file somewhere durable before you make the change.

### Read Structured Output With a Tool, Not Your Eyes

A command prints a page of JSON, a table or a log, and you need one fact from it. Reading by eye misses the one failed item in fifty. Extract the fact with a tool, and the check becomes repeatable and scriptable. The [jq and yq manual](/docs/jq_yq/) and the [Shell and Coreutils manual](/docs/shell_coreutils/) cover these tools in depth.

Print the names of pods that are not running:

```console
$ kubectl -n <namespace> get pods -o json | jq -r '.items[] | select(.status.phase != "Running") | .metadata.name'
```

Turn a JSON answer into a pass or a fail. `jq -e` sets its exit status from the result: 0 for true, 1 for false or null:

```console
$ curl -fsS http://127.0.0.1:18080/healthz | jq -e '.status == "ok"'
```

When `jq` is not installed, Python usually is. Count the items in a JSON array:

```console
$ curl -fsS http://127.0.0.1:18080/api/items | python3 -c 'import json, sys; print(len(json.load(sys.stdin)))'
```

For a check longer than one line, give Python a short script as a here-document. The quoted `'EOF'` stops the shell from expanding anything inside it. This script reads a test report, prints the failed entries, and exits 1 if there are any:

```console
$ python3 - <<'EOF'
import json
with open("report.json") as f:
    data = json.load(f)
failed = [r["name"] for r in data["results"] if r["status"] != "pass"]
print(f"{len(failed)} failed: {failed}")
raise SystemExit(1 if failed else 0)
EOF
```

Print the mount points of filesystems more than 80 percent full. `df -P` prints one line per filesystem in a fixed format, and `$5+0` turns `85%` into the number 85:

```console
$ df -P | awk 'NR > 1 && $5+0 > 80 {print $6, $5}'
```

Print one time window from a log. `sed -n '/start/,/end/p'` prints from the first line that matches the start pattern through the next line that matches the end pattern, or to the end of the file if nothing matches it:

```console
$ sed -n '/2026-12-01T10:00/,/2026-12-01T10:05/p' <app>.log
```

Print a range of lines by number, such as the lines around an error that a tool reported at line 140:

```console
$ sed -n '130,150p' <file>
```

Count how often each value occurs. In the common web server access log format, field 9 is the HTTP status, so this counts responses by status, most frequent first:

```console
$ awk '{print $9}' access.log | sort | uniq -c | sort -rn
```

Count matching lines, a number you can compare before and after a change:

```console
$ grep -c 'ERROR' <app>.log
```

### Make the Check Fail on Purpose

Your check passes, and you need to know it would have failed if the change were wrong. The rule from [Properties of a Good Test](#properties-of-a-good-test) applies to every check you run by hand: break the thing on purpose, confirm the check fails with the error you expect, then restore it.

Read the exit status of a command right after it runs. Zero means success and anything else is a failure. The `archive.sh` script from the [bats example](#shell-scripts-with-shellcheck-and-bats) must exit 2 when you give it no host name:

```console
$ bash archive.sh; echo "exit status: $?"
```

Check that the failure prints the message you expect, not some other error that also exits nonzero. `grep -F` matches the text literally:

```console
$ bash archive.sh 2>&1 | grep -F 'usage:'
```

Prove that a permission refuses what it should. Send a write as an identity that must not be allowed to write, and expect `403`. `--netrc-file` reads the user name and password from a file, so they stay out of your shell history. A `200` here is a failed test, even though the request succeeded:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' -X PUT --data test --netrc-file "$work/read-only.netrc" https://api.example.test/items/<id>
```

Break a dependency and watch how your service handles it. Stop the dependency's container:

```console
$ docker stop <dependency-container>
```

Repeat the request. Expect a quick error status that your service documents for a missing dependency, such as `503`. A `000` after ten seconds means the service hung instead of failing:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' --max-time 10 http://127.0.0.1:18080/api/items
```

Start the dependency again and confirm the service recovers on its own:

```console
$ docker start <dependency-container>
```

### Test on Every Target and Run It Twice

The work must run on more than one kind of system, or more than once. A script that passes on your laptop's CPU architecture can fail on an ARM board, and an install that works on a clean machine can fail when it runs a second time on the same one. Test each target you ship to, and rerun to prove the result repeats.

Run the same command on each CPU architecture you ship to. Docker runs an image built for another architecture under QEMU emulation, which Docker Desktop includes and a Linux host needs installed. `uname -m` proves which architecture ran; a pass prints `x86_64` and then `aarch64`:

```console
$ for p in linux/amd64 linux/arm64; do docker run --rm --platform "$p" <image> uname -m; done
```

Emulation is slow and is not real hardware, so finish with one run on a real device of each kind.

Apply a manifest twice. The first run reports `created` or `configured`; the second must report `unchanged` for every object. Anything else means something in the manifest, such as a generated name or a timestamp, changes on every apply:

```console
$ kubectl apply -f <manifest>.yaml
```

Run the Go tests again without the test cache. `go test` reuses earlier results for unchanged packages and prints `(cached)`, which proves nothing about this run; `-count=1` forces a real run:

```console
$ go test -count=1 ./...
```

Run an Ansible playbook twice against a test host. The second run's recap must show `changed=0`. [Ansible Molecule, in Brief](#ansible-molecule-in-brief) automates this as its idempotence step:

```console
$ ansible-playbook -i <inventory> site.yml
```

### Clean Up and Prove Nothing Is Left Running

You have finished testing. Leftover servers hold ports and confuse the next test, leftover clusters and containers use memory and disk, and credentials left in temporary files are a leak. Remove what you created, by name, label or PID, and then check.

Look for processes you started, by a distinctive part of their command line. `pgrep -f` matches the full command line and prints PIDs. No output means none are left:

```console
$ pgrep -f '<server> --port 18080'
```

List the labeled test containers. The list should be empty:

```console
$ docker ps -a --filter label=purpose=test
```

If any remain, remove them. This stops and deletes every container that carries the label, so read the list above first:

```console
$ docker rm -f $(docker ps -aq --filter label=purpose=test)
```

Confirm that no test cluster remains with `k3d cluster list` or `kind get clusters`, as in [Test Against a Disposable Local Cluster](#test-against-a-disposable-local-cluster), and that the test port is free with `lsof`. Then prove your real settings are unchanged, using the checksum file from [Keep a Tool Away From Your Real Settings With a Fake HOME](#keep-a-tool-away-from-your-real-settings-with-a-fake-home):

```console
$ shasum -a 256 -c "$work/real-config.sha256"
```

Print the work directory's path, so you know exactly what you are about to remove:

```console
$ echo "$work"
```

Remove the work directory. This deletes everything in it, including the data copies and any backup you have not moved somewhere durable:

```console
$ rm -rf -- "$work"
```

## Failure Modes and Fixes

Each entry below starts from what you see, gives the likely causes, the command that tells them apart, and the fix.

### A Test Fails, Then Passes on Rerun With No Code Change

Symptom: a CI rerun turns a red build green with no code change.

This is a flaky test, not noise. Reproduce it with `go test -count=100` or `pytest --count=100` as shown in [Reproduce a Flaky Test](#reproduce-a-flaky-test), then follow [Flaky Test Triage](#flaky-test-triage). Do not let an automatic retry hide it.

### Tests Pass Locally and Fail in CI

Symptom: the suite passes on your laptop and fails in the pipeline, with no code difference.

The likely causes, in order:

1. Test order or parallelism differs: CI shuffles, or runs more workers.
2. The environment differs: time zone, locale, tool versions, or a missing environment variable.
3. The test reached a real dependency on your machine (a local database, the internet) that CI does not have.
4. The CI runner is smaller, and a tight timeout in the test fails there.

Rerun locally the way CI runs, with the same order. With `-v`, `go test -shuffle=on` prints the seed it used on its first line as `-test.shuffle <seed>`. Pass the seed back to repeat the same order:

```console
$ go test -race -shuffle=<seed> ./...
```

pytest-randomly prints `Using --randomly-seed=<seed>` at the top of the run. Pass it back the same way:

```console
$ pytest --randomly-seed=<seed>
```

If the failure repeats with the CI seed, it is an ordering problem: find the test that leaves state behind. If it does not, compare environments. Then make the dependency explicit: inject the clock and time zone, pin tool versions, and move anything that needs the network behind an integration tag.

### A New Test Never Runs

Symptom: you added a test, the suite still passes, and the test you expected to see is not in the output.

The likely causes: the file or function name does not match what the runner collects, a `-run` or `-k` filter excludes it, or an integration build tag hides the file. In pytest, files must be named `test_*.py` or `*_test.py` and functions `test_*`. When pytest collects nothing at all, it exits with status 5. In Go, a `-run` pattern that matches nothing still passes: the package line ends in `[no tests to run]`, and with `-v` the run also prints `testing: warning: no tests to run`.

List the tests Go finds in a package:

```console
$ go test -list . ./<package>
```

List the tests pytest collects, without running them:

```console
$ pytest --collect-only -q
```

Rename the file or function, or fix the filter. Then confirm the test can fail, as [Properties of a Good Test](#properties-of-a-good-test) describes.

### A Go Test Hangs, Then Panics With a Timeout

Symptom: a Go test run stops making progress and, after 10 minutes, panics with `test timed out` and a long list of goroutine stack traces.

`go test` gives each test binary 10 minutes by default (`-timeout 10m`), then panics and prints every goroutine's stack. The usual causes are a deadlock (two goroutines each waiting for the other), a channel that nobody sends to, or a network call to a dependency that never answers. Run the one test with a short timeout, so you get the stack traces in seconds:

```console
$ go test -run TestName -timeout 30s -v ./<package>
```

In the trace, look for the goroutine blocked in your code on a channel operation, a lock or a network read. Fix the wait: give the network call a timeout or a `context` deadline, close the channel, or release the lock on every path. In CI, also set `timeout-minutes` on the job, so a hang in any tool cannot hold a runner for six hours.

### Tests Pass but a Boundary Bug Reaches Production

Symptom: every test passes and coverage is high, but a boundary bug (equal endpoints, an off-by-one error) reaches production.

Coverage proves the line ran, not that any test checked the result. Run mutation testing against the code you suspect:

```console
$ mutmut run
```

For Go, run Gremlins on the code changed since the main branch:

```console
$ gremlins unleash --diff origin/main
```

Triage each surviving mutant as [Mutation Testing Finds Assertions You Are Missing](#mutation-testing-finds-assertions-you-are-missing) describes. When a survivor changes observable behavior, add the test case it points to, and confirm that the mutant is now killed.

### A Refactor That Changed No Behavior Breaks Dozens of Tests

Symptom: you moved a responsibility from one function or class to another, with identical external behavior, and many unit tests fail.

The tests were asserting on implementation (which collaborator was called, in what order) rather than on behavior. Read the failure messages: if most say a call was missing or unexpected rather than that a result was wrong, the cause is over-mocking, described in [Too Many Mocks Make Tests Break on Every Refactor](#too-many-mocks-make-tests-break-on-every-refactor). Rewrite those tests to go through the public interface and check results. Keep mocks for collaborators that are slow, dangerous or not yet written.

### The Integration Stage Is the Slowest Part of CI

Symptom: a stage meant to run on every pull request now takes fifteen minutes or more, and the time keeps growing.

Find the slowest tests first. In Python:

```console
$ pytest --durations=10
```

In Go, `go test -v` prints each test's time, such as `--- PASS: TestName (12.34s)`. Then fix the stage in three ways. Separate integration tests mechanically (a build tag, a marker, a directory) so the unit suite never waits on them. Share expensive setup, such as one database container per session with a separate schema or transaction per test. Move logic that does not need a real dependency down into unit tests.

### A Mock Agreed With the Code, and Both Were Wrong

Symptom: unit and integration tests pass, but the real dependency behaves differently in production.

The mock encoded a wrong belief about the dependency's behavior, so the tests proved only that your code agrees with the mock. Run the same test against the real dependency to confirm:

```console
$ go test -tags integration -run TestName ./<package>
```

If that test fails, fix the mock or fake to match the real behavior, and add a contract test as described in [Contract Tests Check That Your Mocks Match the Real Service](#contract-tests-check-that-your-mocks-match-the-real-service). A mock you wrote cannot detect the day the real provider changes; a contract test can.

### An End-to-End Suite Fails Intermittently in a Shared Environment

Symptom: the same browser or API test passes alone and fails when run alongside other tests.

The cause is a test data collision: two tests, or two pipelines, create or change the same records in one shared environment. Run the test alone and then with the full suite; if only the full run fails, look for fixed names such as `test-user` or `demo-bucket`. Give every test a unique name per run, never depend on the order tests run in, and move toward an ephemeral environment per pull request instead of one shared staging environment.

### A Reviewed Infrastructure Change Replaced or Broke a Resource

Symptom: a Terraform or Helm change passed review and the plan looked fine, but the apply replaced a stateful resource or an admission policy stopped enforcing.

Reading a plan is not testing it. A plan cannot see runtime cloud rules, `(known after apply)` values, or whether traffic flows afterward. List every resource the saved plan deletes or replaces:

```console
$ jq -r '.resource_changes[] | select(.change.actions | index("delete")) | .address' plan.json
```

Gate every plan with the deny policy in [Terraform Plan Checks](#terraform-plan-checks), so a replacement fails CI instead of relying on a reviewer to notice it. After apply, run a smoke test in a lower environment before you promote the change.

### Address Already in Use When You Start a Test Server

Symptom: a test server exits at once with an error such as `bind: address already in use`.

The likely causes, in order: an earlier test run left its server running; a real service uses that port; another user's process holds it. Find the process that listens on the port:

```console
$ lsof -nP -iTCP:18080 -sTCP:LISTEN
```

Read that process's full command line and start time, to tell a leftover test server from a real service:

```console
$ ps -o pid,lstart,args -p <pid>
```

If it is your own leftover, stop it by that PID, and add the cleanup from [Start a Service in the Background and Stop Exactly That Process](#start-a-service-in-the-background-and-stop-exactly-that-process) to your script so it cannot happen again. If it is a real service, leave it alone and choose another port.

### A Check Passed, but It Tested the Old Version

Symptom: you shipped a fix, your check passed, and users still see the bug.

The check reached something other than the new version. The likely causes: the process never restarted and still runs the old binary, the container still runs the old image, `go test` printed `(cached)` and reran nothing, or the name you tested resolves to an old server. Rerun Go tests with `-count=1` as shown in [Test on Every Target and Run It Twice](#test-on-every-target-and-run-it-twice). For a running service, compare the start time and image of what is running with what you deployed, using the checks in [Identify the Process Listening on Each Port](/docs/platform_triage/#identify-the-process-listening-on-each-port) in the Platform Triage manual. Then test the exact address with `curl --resolve`, as in [Ask the Service With curl Instead of Assuming](#ask-the-service-with-curl-instead-of-assuming).

## Quick Reference

Use this section before you call a suite done, or when you need a command.

### Checklist Before Calling a Suite Done

1. Every top risk for this component maps to a test, at a named level, with an owner. A risk with no test is a documented gap.
2. You have seen every test you added fail against deliberately broken code.
3. Unit tests run with the race detector and shuffled order in CI, not only locally.
4. Integration tests are separated mechanically from unit tests and never run by default.
5. Coverage of changed lines is tracked as a floor, not a global target.
6. Anything stateful (a backup, a migration, a restore) is proven by restoring or applying it, not inferred from a checksum or a clean plan. The [Backup and Recovery manual](/docs/backup_recovery/) covers restore drills.
7. A flaky test is quarantined within one working day of detection, with an owner and a deadline, and never retried without a record.
8. Every infrastructure change that can delete or replace a resource is gated by a policy test against the plan, not caught only by a human reading a diff.
9. The slowest pipeline stage has an owner and a stated budget; exceeding the budget is a tracked defect.
10. You can name, in one sentence, what this suite does not test and why.

### Commands

| Task | Command |
| --- | --- |
| Run every Go test | `go test ./...` |
| One subtest, verbose | `go test -run 'TestName/case' -v ./...` |
| List the tests in a package | `go test -list . ./<package>` |
| Race detector, shuffled order | `go test -race -shuffle=on ./...` |
| Repeat a shuffled order | `go test -race -shuffle=<seed> ./...` |
| Reproduce a flaky test | `go test -count=100 -run TestName ./...` |
| Short timeout to get stack traces from a hang | `go test -run TestName -timeout 30s -v ./<package>` |
| Coverage profile, then per function | `go test -coverprofile=cover.out ./...` then `go tool cover -func=cover.out` |
| Fuzz one target for a minute (one package only) | `go test -run '^$' -fuzz FuzzName -fuzztime 60s ./<package>` |
| Integration tests behind a build tag | `go test -tags integration ./...` |
| Go mutation testing | `gremlins unleash` |
| Go mutation testing on lines changed since a Git reference | `gremlins unleash --diff origin/main` |
| Run pytest quietly | `pytest -q` |
| List collected tests without running them | `pytest --collect-only -q` |
| Deselect slow tests | `pytest -m "not slow"` |
| Parallel across cores (pytest-xdist) | `pytest -n auto` |
| Slowest tests | `pytest --durations=10` |
| Repeat one test (pytest-repeat) | `pytest --count=100 -k test_name` |
| Repeat a shuffled order (pytest-randomly) | `pytest --randomly-seed=<seed>` |
| Python mutation testing | `mutmut run` then `mutmut results` |
| Lint a shell script | `shellcheck script.sh` |
| Run a bats suite | `bats test/` |
| Lint a Dockerfile | `hadolint Dockerfile` |
| Lint YAML | `yamllint .` |
| Terraform format and validate | `terraform fmt -check -recursive` then `terraform validate` |
| Run Terraform's native tests | `terraform test` |
| Save a plan, then export it for policy tests | `terraform plan -out=plan.tfplan` then `terraform show -json plan.tfplan > plan.json` |
| List resources a plan deletes or replaces | `jq -r '.resource_changes[] \| select(.change.actions \| index("delete")) \| .address' plan.json` |
| Evaluate policy against a plan | `conftest test plan.json` |
| Rego unit tests | `opa test policy/ -v` |
| Full Ansible role test sequence | `molecule test` |
| Test a built container image | `container-structure-test test --image <image-ref> --config image-test.yaml` |
| Private temporary directory | `work=$(mktemp -d)` |
| Run a tool with a fake home directory | `HOME="$work/home" <tool> <command>` |
| Disposable container, work mounted read-only | `docker run --rm -it -v "$PWD":/src:ro -w /src <image> sh` |
| Disposable kind cluster, then delete it | `kind create cluster --name <test-name> --kubeconfig "$work/kubeconfig" --wait 120s` then `kind delete cluster --name <test-name> --kubeconfig "$work/kubeconfig"` |
| Is anything listening on a port | `lsof -nP -iTCP:<port> -sTCP:LISTEN` |
| Stop exactly the background process you started | `pid=$!` after starting it, then `kill "$pid"` |
| HTTP status code only | `curl -s -o /dev/null -w '%{http_code}\n' <url>` |
| Fail on HTTP errors | `curl -fsS <url>` |
| Wait for a condition, with a limit | `timeout 60 sh -c 'until <check>; do sleep 2; done'` |
| Wait for a rollout | `kubectl -n <namespace> rollout status deployment/<deployment> --timeout=120s` |
| Show what changed in a file | `diff -u <before> <after>` |
| Prove two files are identical | `cmp -s <file-a> <file-b>` |
| Check a copy against a checksum manifest | `shasum -a 256 -c <manifest>` |
| Run Go tests without the cache | `go test -count=1 ./...` |

## Sources

- [Go release history](https://go.dev/doc/devel/release): Go 1.27 release date and the release cadence.
- [curl man page](https://curl.se/docs/manpage.html): `--fail`, `--resolve`, `--max-time`, `--netrc-file`, `-D` and the `--write-out` variables.
- [GNU coreutils, timeout invocation](https://www.gnu.org/software/coreutils/manual/html_node/timeout-invocation.html): exit status 124 when the time limit passes.
- [GNU coreutils, mktemp invocation](https://www.gnu.org/software/coreutils/manual/html_node/mktemp-invocation.html): private temporary directories with `-d`.
- [Bash reference manual, special parameters](https://www.gnu.org/software/bash/manual/html_node/Special-Parameters.html) and [Bourne shell builtins](https://www.gnu.org/software/bash/manual/html_node/Bourne-Shell-Builtins.html): `$!`, `trap` and `wait`.
- [Docker run reference](https://docs.docker.com/reference/cli/docker/container/run/): `--rm`, read-only mounts, `--network none`, `--entrypoint`, `--label` and `--platform`.
- [k3d documentation](https://k3d.io/) and [kind quick start](https://kind.sigs.k8s.io/docs/user/quick-start/): creating, loading images into and deleting local clusters.
- [kubectl wait](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_wait/) and [kubectl rollout status](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/): conditions, JSONPath and deletion waits with a timeout.
- [jq manual](https://jqlang.org/manual/): `-r`, `-S` and the `-e` exit status.
- [SQLite command line shell](https://sqlite.org/cli.html): the `.backup` command for a consistent copy of a database.
- [Go race detector](https://go.dev/doc/articles/race_detector): what `-race` detects and its time and memory cost.
- [Go fuzzing](https://go.dev/doc/security/fuzz/): `FuzzXxx` functions and `go test -fuzz`.
- [Go testing flags](https://pkg.go.dev/cmd/go#hdr-Testing_flags): `-run`, `-list`, `-shuffle`, `-count`, `-timeout` and its 10-minute default, and the one-package rule for `-fuzz`.
- [testing/quick](https://pkg.go.dev/testing/quick) and [rapid](https://pkg.go.dev/pgregory.net/rapid): the frozen standard library package and the property testing library for Go.
- [pytest documentation](https://docs.pytest.org/) and [changelog](https://docs.pytest.org/en/stable/changelog.html): fixtures, markers, strict mode, test discovery, exit codes and the native `[tool.pytest]` table in pytest 9.
- [pytest-xdist](https://pytest-xdist.readthedocs.io/), [pytest-randomly](https://github.com/pytest-dev/pytest-randomly) and [pytest-repeat](https://github.com/pytest-dev/pytest-repeat): parallel runs, shuffled order and repeated runs.
- [Hypothesis documentation](https://hypothesis.readthedocs.io/): property-based testing in Python, `@given` and strategies.
- [mutmut](https://github.com/boxed/mutmut) and [Gremlins](https://gremlins.dev/): mutation testing for Python and Go, including the `unleash` flags.
- [ShellCheck wiki, SC2164](https://www.shellcheck.net/wiki/SC2164) and [ShellCheck repository](https://github.com/koalaman/shellcheck): the `cd` finding and the 0.12.0 changelog.
- [bats-core documentation](https://bats-core.readthedocs.io/): `@test`, `run`, `$status`, `$output` and the output formatters.
- [hadolint](https://github.com/hadolint/hadolint), [yamllint](https://yamllint.readthedocs.io/) and [TFLint](https://github.com/terraform-linters/tflint): the static analysis rules in the linter table.
- [Terraform tests](https://developer.hashicorp.com/terraform/language/tests) and [Terraform test mocking](https://developer.hashicorp.com/terraform/language/tests/mocking): `run` blocks, `command = plan`, `expect_failures`, `mock_provider` and `override_resource`.
- [Terraform JSON output format](https://developer.hashicorp.com/terraform/internals/json-format): `resource_changes` and the `change.actions` list in plan JSON.
- [OpenTofu test command](https://opentofu.org/docs/cli/commands/test/): `tofu test`.
- [Conftest](https://www.conftest.dev/): policy tests against structured files such as plan JSON, the default `policy` directory and `main` namespace.
- [OPA policy testing](https://www.openpolicyagent.org/docs/policy-testing): `opa test`, `test_` rules and `with input as`.
- [Pact documentation](https://docs.pact.io/): consumer-driven contract testing.
- [Molecule documentation](https://docs.ansible.com/projects/molecule/): the `molecule test` sequence and scenarios.
- [container-structure-test](https://github.com/GoogleContainerTools/container-structure-test): the test file schema and `schemaVersion`.
- [GitHub Actions workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax): `jobs.<job_id>.timeout-minutes` and its 360-minute default.
- [Software Engineering at Google, chapter 11](https://abseil.io/resources/swe-book/html/ch11.html): test size versus test scope.
- [Google Testing Blog, Code Coverage Best Practices](https://testing.googleblog.com/2020/08/code-coverage-best-practices.html): the 60, 75 and 90 percent guidance.
- [Google Testing Blog, Just Say No to More End-to-End Tests](https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html) and [Flaky Tests at Google and How We Mitigate Them](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html): end-to-end test cost and flakiness.
- [Martin Fowler, TestPyramid](https://martinfowler.com/bliki/TestPyramid.html), [Kent C. Dodds, The Testing Trophy](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications) and [Spotify Engineering, Testing of Microservices](https://engineering.atspotify.com/2018/01/testing-of-microservices): the three suite shapes.
- [Gerard Meszaros, Test Double](http://xunitpatterns.com/Test%20Double.html) and [Martin Fowler, Mocks Aren't Stubs](https://martinfowler.com/articles/mocksArentStubs.html): the test double vocabulary.
- [Freeman and Pryce, Growing Object-Oriented Software, Guided by Tests](http://www.growing-object-oriented-software.com/): the "only mock types you own" rule.
