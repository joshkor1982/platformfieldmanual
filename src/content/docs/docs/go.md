---
title: "Go Field Manual"
description: "Interfaces, error values, goroutines and channels, the runtime and profiler, through a hands-on HTTP service that you build and deploy with Docker and Kubernetes."
sidebar:
  label: "Go"
  order: 111
---

Download the [Go PDF](/field-manuals/go.pdf) for offline use, the [EPUB](/field-manuals/epub/go.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#go-field-manual).

## About This Manual

This manual shows you how to build and operate Go services with explicit error handling, bounded concurrency and predictable shutdown. It assumes you already write basic Go; it is not a first programming course. The lab develops an HTTP service and follows it into deployment with Docker and Kubernetes. [The Docker Field Manual](/docs/docker/) and [the Kubernetes Field Manual](/docs/kubernetes/) cover the tools the deploy section uses, and [the Zarf Field Manual](/docs/zarf/) covers packaging a Go binary for a site with no internet access.

Every version and command here was checked against the official Go release notes and documentation on 2026-12-12. The manual is written against **Go 1.27**, released on 2026-08-19; the current patch is **go1.27.5**, released on 2026-12-08. Each major release is supported until two newer major releases exist, so the 1.26 and 1.27 lines are both supported today. The lab runs on any Go 1.25 or later toolchain, and Step 8 shows the `go` command upgrading itself to 1.27.5.

## Purpose and Scope

Go is a compiled, statically typed programming language with a garbage collector (a part of the runtime that frees memory your program no longer uses) and concurrency built into the language. The compiler turns your code into one executable file that contains your code, the Go runtime, and the garbage collector. Many Go services build as a single static executable for a chosen operating system and CPU, which you copy to a server and run without installing a language runtime beside it. Kubernetes, etcd, Prometheus, and many other projects of the CNCF (Cloud Native Computing Foundation, the foundation that hosts Kubernetes and related open source projects) are written in Go and ship as single binaries.

A service that runs unattended for weeks has to answer three questions. Does it shut down cleanly? Does it fail with an error a person can act on? Does it leak goroutines, file handles, or memory over 30 days of uptime? Go's conventions give you the tools to answer all three. The three ideas below are the base for the rest of this manual.

First, errors are values, not exceptions. A function returns an `error` as its last result. You check it at once, then handle it or return it with added context. No hidden exception jumps out of a function, and an ignored error is visible in the code review as a discarded return value.

Second, concurrency is cheap but not free. A goroutine (a function that runs concurrently with the rest of the program) starts with a stack of a few kilobytes, so you can run thousands of them. Every goroutine still needs an owner that knows how it stops. A goroutine with no way to stop is a leak, and leaks grow until the process runs out of memory. Go's concurrency style exists to make stopping explicit.

Third, the build is predictable. One command produces one binary. Set `CGO_ENABLED=0` to turn off cgo (the mechanism that lets Go call C code), and the binary does not depend on libc (the C standard library) at all. It then runs on Alpine, on a distroless image (a container image with no shell or package manager), and on a small board you flashed yourself, as long as you built it for that board's CPU. An application that needs cgo needs a compatible build and C library strategy instead. Either way, the deployment still has to include any configuration, trust roots (CA certificates), timezone data or other files the program reads at run time. Dependency versions are chosen by a fixed rule, so the same `go.mod` file always selects the same dependency versions.

If you come from a language with inheritance and exceptions, do not look for them in Go. Go gives you composition (one struct embedded in another), small interfaces that types satisfy without declaring it, and errors you pass around like any other value.

## Install Go and Set Up a Module

Before you write code, you need the `go` command and a module to put the code in. This section installs Go, explains how a project is laid out, and shows how Go chooses the versions of your dependencies and of the toolchain itself.

### Install Go and Check the Version

On Linux, the official binary release is a tar archive that you unpack into `/usr/local/go`. On macOS, use the official `.pkg` installer from the download page at `https://go.dev/dl/` instead.

Download the archive for your CPU. This example is for 64-bit Intel or AMD; use `linux-arm64` in the file name for a 64-bit ARM machine:

```console
$ curl -LO https://go.dev/dl/go1.27.5.linux-amd64.tar.gz
```

Print the SHA-256 checksum of the file, and compare it with the checksum listed for that file on `https://go.dev/dl/`. If they differ, the download is damaged or was changed; do not install it:

```console
$ sha256sum go1.27.5.linux-amd64.tar.gz
```

Remove any older installation. This deletes everything under `/usr/local/go`:

```console
$ sudo rm -rf /usr/local/go
```

Unpack the archive into `/usr/local`:

```console
$ sudo tar -C /usr/local -xzf go1.27.5.linux-amd64.tar.gz
```

Add the `go` command to your `PATH`. Put the same line in your shell profile so it survives a new login:

```console
$ export PATH=$PATH:/usr/local/go/bin
```

Confirm the version:

```console
$ go version
```

Expected output:

```text
go version go1.27.5 linux/amd64
```

The `go env` command shows the settings that later sections use. `GOPROXY` is where modules are downloaded from, `GOTOOLCHAIN` controls automatic toolchain downloads, and `GOPATH` is where downloaded modules and installed tools are stored:

```console
$ go env GOPROXY GOTOOLCHAIN GOPATH
```

On a default installation, `GOPROXY` is `https://proxy.golang.org,direct` and `GOTOOLCHAIN` is `auto`.

### Modules, Packages, and Visibility

Go code is organized in two levels: packages inside modules.

- A module is a versioned tree of packages with a `go.mod` file at its root. The module path, for example `example.com/trackd`, is the import prefix for every package inside it.
- A package is one directory with one package name. It is the unit of both compilation and encapsulation.
- An identifier that starts with an uppercase letter is exported (visible to other packages). There is no `public` keyword: the case of the first letter is the access control. `Store` is exported; `store` is not.
- A directory named `internal` can be imported only by code inside the directory that contains it. Put code there when you do not want other modules to depend on it.

You commit two files that describe the module:

- `go.mod` holds the module path, the `go` directive (the minimum Go language version the module needs), an optional `toolchain` directive (the toolchain version you prefer), and the dependency requirements. The `tool` directive (Go 1.24 and later) records developer tools such as `govulncheck`, so every developer runs the same version.
- `go.sum` holds a cryptographic hash of every module version in the build. Commit it. On first download, the `go` command checks each module against the public checksum database at `sum.golang.org`, so a changed or tampered module fails the build.

### Minimal Version Selection for Dependencies

Go uses a rule called Minimal Version Selection (MVS) to choose dependency versions, and it differs from npm or Cargo. For each module, Go takes the highest of the minimum versions that any module in the build asks for. It never takes a newer release on its own. For example, if your code requires `example.com/dep v1.2.0` and another dependency requires `v1.4.0`, the build uses `v1.4.0`, even if `v1.9.0` exists. Builds are reproducible without a separate lock file. MVS selects versions from the module graph rather than automatically taking every new release, but commands such as `go get` and `go mod tidy`, and changes to module and workspace inputs, can change that graph. Review and commit the resulting `go.mod` and `go.sum` changes.

Create a module in the current directory:

```console
$ go mod init example.com/trackd
```

Add missing requirements and remove unused ones. Run this before every commit:

```console
$ go mod tidy
```

Move a dependency to a specific version:

```console
$ go get example.com/dep@v1.4.0
```

### Toolchain Selection With `GOTOOLCHAIN`

The `go` directive in `go.mod` is a requirement, not a comment. When a module needs a newer Go than the one you run, the `GOTOOLCHAIN` setting decides what happens:

- `GOTOOLCHAIN=auto` (the default) downloads the required toolchain through `GOPROXY` and runs it in place of the installed one.
- `GOTOOLCHAIN=local` uses only the installed toolchain and fails with `go.mod requires go >= ...` if it is too old.

Raising the `go` directive also happens as a side effect. If you add a dependency or tool whose own `go.mod` requires a newer Go, `go get` raises your `go` directive to match. Step 8 of the lab shows both behaviors.

### Build Without Internet Access

A site with no internet access cannot reach `proxy.golang.org` or `sum.golang.org`. You have two options.

Copy every dependency into a `vendor/` directory in the module. When the directory exists, `go build` uses it automatically:

```console
$ go mod vendor
```

The other option is a module proxy inside your network, such as Athens (an open source Go module proxy) or an artifact repository that serves Go modules. Point `GOPROXY` at it. Two more settings decide where each module comes from and how it is verified:

- `GOPRIVATE` names your internal module path prefixes. It is the default for `GONOPROXY` (fetch these directly from version control, bypassing every proxy) and `GONOSUMDB` (do not ask the public checksum database about these).
- `GOSUMDB` names the checksum database that verifies public modules, `sum.golang.org` by default. A proxy can mirror the checksum database; when the proxy in `GOPROXY` does, the `go` command does not connect to `sum.golang.org` directly.

If the internal proxy serves public modules and your build machines fetch internal modules directly from your Git server, set `GOPRIVATE` to the internal prefix:

```console
$ go env -w GOPROXY=https://goproxy.example.test GOPRIVATE=git.example.test
```

If instead the internal proxy serves every module, public and private, set only `GONOSUMDB` for the internal prefix, so private modules still go through the proxy. The Go Modules Reference calls this a private proxy serving all modules:

```console
$ go env -w GOPROXY=https://goproxy.example.test GONOSUMDB=git.example.test
```

In both setups the proxy must also mirror the checksum database for public modules, or a first download of a public module missing from `go.sum` cannot be verified.

Toolchain downloads need the same care. The `go` command downloads a toolchain as the `golang.org/toolchain` module and always verifies it against the checksum database: `GOPRIVATE` and `GONOSUMDB` do not apply to toolchains, and a download fails if `GOSUMDB=off`. Either mirror the toolchain module and the checksum data through your proxy, or install the exact Go version yourself and set `GOTOOLCHAIN=local`. Test the setup from an empty module cache on a machine with outbound access blocked before you rely on it.

## Interfaces and Types

Interfaces are how Go code stays testable and loosely coupled. A Go interface is a set of methods. A type satisfies an interface when it has those methods; there is no `implements` keyword, and the type never names the interface.

That one fact drives the main idiom: accept interfaces, return concrete types. Define the interface in the package that uses it, keep it small (`io.Reader` has one method), and let the package that provides the behavior return a struct. For example, an HTTP handler package that only reads tracks declares this:

```go
// trackGetter is the one method this handler needs from a track store.
type trackGetter interface {
    Get(id string) (track.Track, error)
}
```

The `*track.Store` type from the lab satisfies `trackGetter` without any change, and a test fake needs only one method. If the store package returned an interface instead, it would hide its other methods, and callers would need type assertions to reach them.

The empty interface, which every type satisfies, is spelled `any`. You recover the concrete type with a type assertion (`v.(T)`) or a type switch. Generics (type parameters, Go 1.18 and later) replace the old pattern of `interface{}` plus reflection. Use them for containers and algorithms, not to abstract business logic.

## Handle Errors as Values

In Go, every failure path is visible in the source. A function returns `error` last, and you check it at once, then handle it or return it with context:

```go
if err := store.Put(t); err != nil {
    return fmt.Errorf("ingest track %s: %w", t.ID, err)
}
```

The `%w` verb wraps the underlying error, so the original error survives inside the new one. Callers inspect this chain of wrapped errors in two ways:

- `errors.Is(err, target)` reports whether any error in the chain equals a known value, such as `io.EOF`.
- `errors.As(err, &target)` finds the first error in the chain of a given type and stores it in `target`, so you can read its fields. Go 1.26 added `errors.AsType[T]`, a generic, type-safe form of `errors.As`.

`errors.Join` combines several errors into one. `errors.Is` and `errors.As` traverse the error tree that each error exposes through an `Unwrap` method, which covers `%w` wrappers, `errors.Join` and custom wrapper types. Formatting an error with `%v` copies its text but does not keep that link, so the chain stops there.

You use and recognize three shapes of error:

1. A sentinel error: a package-level value such as `var ErrNotFound = errors.New("track not found")`, which callers compare with `errors.Is`.
2. A typed error: a struct that implements the `error` interface and carries fields, which callers read with `errors.As`.
3. A wrapped error: an error with context added by `fmt.Errorf("...: %w", err)` as it travels up the call stack.

A panic (a crash that unwinds the goroutine's stack) is for programmer bugs and states the program cannot recover from. Never use a panic for normal control flow.

:::caution
A typed nil is a common bug. If a function whose result type is `error` returns a nil pointer of a concrete error type (for example `var e *FieldError; return e`), the caller gets a non-nil `error`. The interface value holds a type even though the pointer inside it is nil. Return a literal `nil`.
:::

## Run Work Concurrently Without Leaks

Concurrency brings its own failures: leaked goroutines, races on shared data, and work that never stops. This section names the parts and then gives the rules that prevent those failures.

### Goroutines, Channels, Context, and Select

- A goroutine is a function running concurrently, started with `go f()`. It is cheap, but every goroutine you start needs a way to stop.
- A channel is a typed pipe between goroutines. An unbuffered channel makes the sender wait until a receiver takes the value. A buffered channel accepts values up to its capacity without a waiting receiver. The goroutine that sends closes the channel; the receiver never closes it.
- `select` waits on several channel operations at once and runs one that is ready. If several are ready, it picks one at random. The standard shape is "do the work, or stop when `ctx.Done()` closes."
- `context.Context` carries cancellation, deadlines, and request-scoped values across function and API boundaries. It is always the first parameter, named `ctx`, and you never store it in a struct. It carries cancellation and values such as a trace ID, not configuration or database handles.
- `sync.WaitGroup` waits for a group of goroutines to finish. Go 1.25 added `wg.Go(f)`, which does the `Add`, the `go`, and the `defer Done()` in one call.

### Five Rules for Goroutines

1. Every goroutine has an owner that knows how it ends.
2. Pass `ctx` in, and `select` on `ctx.Done()` in every loop that can block.
3. The goroutine that sends on a channel closes it.
4. Bound concurrency with a semaphore (a buffered channel used as a counter) or a fixed pool of workers. Never start one goroutine per item of unbounded input.
5. Collect errors. The `golang.org/x/sync/errgroup` package gives you a `WaitGroup` that also returns the first error and cancels the other goroutines when one fails.

This function fetches many URLs at once and applies the five rules. It also bounds the work in the two places a goroutine limit does not reach: time and memory.

```go
// maxBody is the most this function keeps from one response.
const maxBody = 1 << 20

// fetchAll fetches every URL with at most eight requests in flight.
// The caller passes a client with a Timeout, or a ctx with a deadline.
func fetchAll(ctx context.Context, client *http.Client, urls []string) ([][]byte, error) {
    g, ctx := errgroup.WithContext(ctx)
    g.SetLimit(8)
    out := make([][]byte, len(urls))
    for i, u := range urls {
        g.Go(func() error {
            req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
            if err != nil {
                return err
            }
            resp, err := client.Do(req)
            if err != nil {
                return fmt.Errorf("get %s: %w", u, err)
            }
            defer resp.Body.Close()
            if resp.StatusCode != http.StatusOK {
                return fmt.Errorf("get %s: unexpected status %s", u, resp.Status)
            }
            body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody+1))
            if err != nil {
                return fmt.Errorf("read %s: %w", u, err)
            }
            if len(body) > maxBody {
                return fmt.Errorf("read %s: body larger than %d bytes", u, maxBody)
            }
            out[i] = body
            return nil
        })
    }
    return out, g.Wait()
}
```

`SetLimit` allows at most eight requests in flight, so a long list of URLs cannot start an unbounded number of goroutines. It bounds active functions only. The client's timeout or the context's deadline stops a request that never answers, because `http.DefaultClient` has none. A non-success status is not an error to `client.Do`, so the function checks it. `io.LimitReader` caps each body at 1 MiB, but the results still add up to as much as 1 MiB for every URL; for a long list, stream each body to a consumer instead of keeping them all. Since Go 1.22, each loop iteration gets its own `i` and `u`, so the closure can use them safely without the old `u := u` copy. `defer resp.Body.Close()` right after the error check closes the body on every path. Without it, file handles and connections in the `CLOSE_WAIT` state (closed by the server but never closed by your program) pile up until the process fails.

## Go Runtime Scheduling and Memory Management

The Go runtime decides how goroutines share CPUs and when memory is freed. Two settings, `GOMAXPROCS` and `GOMEMLIMIT`, matter most when Go runs in a container with CPU and memory limits.

### The Scheduler and GOMAXPROCS

The runtime runs goroutines (G) on operating system threads (M) through logical processors (P). `GOMAXPROCS` sets the number of Ps, which is the maximum number of goroutines that run Go code at the same moment.

Since Go 1.25, the default `GOMAXPROCS` respects the Linux cgroup CPU limit (the limit a container runtime sets on a container's CPU use). This matters in Kubernetes. A pod with a limit of 2 CPUs on a 64-core node now gets `GOMAXPROCS=2` instead of 64. `GOMAXPROCS` is a whole number: the runtime rounds a fractional limit up, and it never sets the default below 2 unless the CPU count or affinity mask is below 2. A limit of `500m` therefore still gives `GOMAXPROCS=2`. With 64, the program uses its CPU quota early in each period, and the CFS (Completely Fair Scheduler, the Linux CPU scheduler) throttles it until the next period, which shows up as latency spikes. The runtime reads the CPU limit, not the CPU request. The new default applies only when the main module's `go` directive is 1.25 or later.

When a goroutine blocks on a channel, a mutex, or a network read, the scheduler parks it and runs another. Network I/O goes through the netpoller (the part of the runtime that waits on many network connections at once), which uses the operating system's event notification (epoll on Linux). As a result, 10,000 idle connections cost 10,000 small goroutine stacks, not 10,000 threads. The figure shows one goroutine leaving its P for the netpoller and coming back.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/go-light.svg" alt="The Go scheduler in a container with a 2 CPU limit, so GOMAXPROCS is 2 and there are two logical processors, P0 and P1. Each P takes ready goroutines from its run queue and runs one at a time on an operating system thread: P0 runs G1 on thread M0 and P1 runs G2 on thread M1. 1: G2 blocks on a network read, so the scheduler parks it in the netpoller, which waits on many connections at once with epoll. 2: P1 takes the next goroutine from its run queue and keeps the thread busy. 3: when data arrives, the netpoller puts G2 back on a run queue. A parked goroutine costs a small stack, not a thread." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/go-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Only two goroutines run Go code at once because GOMAXPROCS is 2. When G2 blocks on a read it waits in the netpoller, not on a thread, so P1 and its thread go straight on to the next goroutine.</figcaption>
</figure>

### Garbage Collection and Memory Limits

The garbage collector runs concurrently with your code and does not move objects in memory. The Green Tea collector became the default in Go 1.26 and lowers collection overhead for programs that allocate many small objects. You tune it with two settings:

- `GOGC` sets how much the heap may grow, as a percentage of the live heap, before the next collection. The default is 100, so the heap can reach about twice the live data.
- `GOMEMLIMIT` sets a soft memory ceiling. As the process approaches it, the collector runs more often.

In a container, set `GOMEMLIMIT` to about 90 percent of the container's memory limit. The collector then works harder before the kernel's OOM (out of memory) killer ends the process. For a 256 MiB limit, that is `GOMEMLIMIT=230MiB`. The deploy section shows the setting in a Kubernetes manifest.

## Test and Profile Go Code

Tests prove the code works, and profiles show where time and memory go. Both tools ship with Go. [The Testing manual](/docs/testing/) covers test strategy across languages; this section covers the Go tools.

`go test` compiles each package with its `_test.go` files and runs the unit tests (`TestXxx`), the runnable examples (`ExampleXxx`) and the seed cases of each fuzz test (`FuzzXxx`). Benchmarks (`BenchmarkXxx`) run only when you pass `-bench`, and a fuzzing campaign that generates new inputs runs only when you pass `-fuzz`. The idiomatic unit test is table driven: a slice of cases, a loop, and `t.Run(tc.name, ...)` for each case. Each case becomes a named subtest you can run alone with `-run 'TestValidate/lat_too_high'`.

A fuzzing campaign works on one package at a time. This command runs one fuzz test for 30 seconds:

```console
$ go test -run '^$' -fuzz '^<FuzzName>$' -fuzztime 30s ./<package-dir>
```

Fuzzing can reveal crashes on inputs nobody wrote by hand. A campaign that passes is evidence about the inputs it tried, not proof that every input is safe.

Run tests with `-race` in CI. The race detector instruments memory access and reports a data race (two goroutines touching the same memory at once, at least one of them writing) when it happens during the test. The `testing/synctest` package (generally available in Go 1.25) runs concurrent code inside an isolated group of goroutines with a fake clock, so a test of a 30-second timeout finishes in microseconds.

pprof is Go's profiler, a tool that shows where a program spends CPU time and memory. The runtime samples CPU use (100 times per second by default), heap allocations, goroutine stacks, mutex contention, and blocking. You collect profiles in three ways:

- `go test -cpuprofile cpu.out` while running benchmarks.
- The `runtime/pprof` package, called from your own code.
- The `net/http/pprof` package, which serves profiles over HTTP from a running server under `/debug/pprof/`.

`go tool pprof` reads all of them. Go 1.27 adds a `goroutineleak` profile, served at `/debug/pprof/goroutineleak`, which uses the garbage collector to find goroutines blocked on a channel or lock that nothing can ever unblock.

:::caution
Never expose `net/http/pprof` on a public listener. Importing it registers handlers on `http.DefaultServeMux`. Serve your API on its own mux and bind pprof to localhost or a debug-only port.
:::

## Everyday Commands for a Go Project

The sections above explain what the tools do. This section is the working set: the commands you run many times a day on a real module, grouped by job, from formatting a change to shipping a binary for another machine. Run them from the module root, the directory that holds `go.mod`. The pattern `./...` means "this directory and every package below it".

### Format and Vet Before Every Commit

Go has one formatting style, and `gofmt` enforces it. Review tools and CI treat unformatted code as a failure, so format before you commit.

List the files whose formatting differs from `gofmt`'s. No output means every file is formatted, which makes this the usual CI check:

```console
$ gofmt -l .
```

Show the change `gofmt` would make to one file as a diff, without writing it:

```console
$ gofmt -d main.go
```

Rewrite every Go file under the current directory in place. Commit or stash first if you want to review the result as a diff:

```console
$ gofmt -w .
```

`go fmt` runs `gofmt -l -w` on whole packages instead of files. Format every package in the module:

```console
$ go fmt ./...
```

Then run `go vet`, which reports code that compiles but is probably wrong, such as a `Printf` format that does not match its arguments or a mutex copied by value. It exits non-zero when it finds something:

```console
$ go vet ./...
```

### Run the Tests You Need

`go test` caches the result of a package whose code and inputs have not changed, and prints `(cached)` instead of running it again. That saves time, but it also hides a flaky test or one that depends on a file or service outside the module.

Run every test in the module:

```console
$ go test ./...
```

Hide the `no test files` lines that packages without tests print, so failures stand out:

```console
$ go test ./... 2>&1 | grep -v 'no test files'
```

Run every test again, ignoring the cache. `-count=1` is the documented way to turn off test caching for one run:

```console
$ go test -count=1 ./...
```

Run the full suite with the race detector and no cache. This is the strongest check before you push, and the one CI should run:

```console
$ go test -race -count=1 ./...
```

Run only the tests whose names match a regular expression, with verbose output so you see each test start and pass. The `|` matches either name:

```console
$ go test -run 'TestParse|TestValidate' -v ./internal/<package>
```

Show what share of each package's statements the tests run:

```console
$ go test -cover ./...
```

Write a coverage profile for the whole module:

```console
$ go test -coverprofile=cover.out ./...
```

Print coverage per function from that profile, with a total on the last line:

```console
$ go tool cover -func=cover.out
```

Profile one slow test instead of a benchmark. `-count=5` repeats it so the profile has enough samples, and `-cpuprofile` works on one package at a time:

```console
$ go test -run '^TestSlowPath$' -count=5 -cpuprofile cpu.out ./internal/<package>
```

Read the profile with `go tool pprof -top cpu.out`, as in [Step 7](#step-7-benchmark-and-profile).

Expire every cached test result, for example after a change outside Go code that the tests read:

```console
$ go clean -testcache
```

### Build and Run

Compile every package in the module without writing any binary. It is the fastest way to confirm that the whole module builds after a change:

```console
$ go build ./...
```

Build the main package in the current directory into a named binary:

```console
$ go build -o bin/<name> .
```

Compile and run the main package in the current directory in one step. Arguments after the package go to your program:

```console
$ go run . --help
```

Run a main package that lives under `cmd/`:

```console
$ go run ./cmd/<name>
```

### Cross-Compile for Other Machines

Go cross-compiles without extra tools: set `GOOS` and `GOARCH` and build. With `CGO_ENABLED=0`, the result has no C library dependency, as [Step 6](#step-6-stamp-a-version-and-cross-compile) shows for one target.

List every operating system and CPU pair the toolchain can target:

```console
$ go tool dist list
```

Build a Windows binary on a Linux or macOS machine. Windows needs the `.exe` suffix:

```console
$ CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -o bin/<name>.exe ./cmd/<name>
```

Build one binary for each target in a list. The loop splits each `os/arch` pair into its two halves and works in Bash and zsh:

```console
$ for target in linux/amd64 linux/arm64 darwin/arm64 windows/amd64; do CGO_ENABLED=0 GOOS=${target%/*} GOARCH=${target#*/} go build -trimpath -o bin/<name>-${target%/*}-${target#*/} ./cmd/<name>; done
```

Vet the code as it builds for Linux, from any machine. Files with a build constraint for one operating system, such as `_linux.go` files, are checked only when `GOOS` selects them, so a mistake in them never shows up on a Mac:

```console
$ GOOS=linux CGO_ENABLED=0 go vet ./...
```

List every package that a target build pulls in, for example to confirm that a Windows build of a command does not link the `net` package:

```console
$ GOOS=windows CGO_ENABLED=0 go list -deps -f '{{.ImportPath}}' ./cmd/<name>
```

### Inspect and Update Dependencies

Minimal Version Selection, described in [Minimal Version Selection for Dependencies](#minimal-version-selection-for-dependencies), never upgrades a dependency on its own. These commands show you what you have, why you have it, and what is newer.

List every module in the build, with the version selected:

```console
$ go list -m all
```

List the same modules with any newer version shown in brackets after the current one:

```console
$ go list -m -u all
```

List every published version of one module, oldest first:

```console
$ go list -m -versions <module>
```

Explain why the build needs a module. The output is the shortest import chain from your code to it, or a note that your code does not need it:

```console
$ go mod why -m <module>
```

Show which modules require a given module. Each line of `go mod graph` is one requirement, the requiring module first:

```console
$ go mod graph | grep <module>
```

Confirm that the modules in your local cache still match the hashes recorded when they were downloaded:

```console
$ go mod verify
```

The next command upgrades every dependency of the module's packages, direct and indirect, to its newest minor or patch release, and rewrites `go.mod` and `go.sum`. Run the tests and review the diff before you commit:

```console
$ go get -u ./...
```

Take only patch releases, the more cautious upgrade:

```console
$ go get -u=patch ./...
```

Read a package's documentation, or one symbol's, in the terminal without a browser or network. This works for the standard library and any module in your build:

```console
$ go doc net/http.Client
```

The next command deletes the whole module download cache. The next build downloads every module again, which fails on a machine with no route to the module proxy:

```console
$ go clean -modcache
```

### Lint and Scan Without Changing `go.mod`

[Step 8](#step-8-pin-tools-and-scan-for-vulnerabilities) records `govulncheck` as a tool in `go.mod`, the right choice for a team. To run it once, for example on a module you are reviewing, run it by version. The `go` command downloads and builds it in its cache and leaves `go.mod` alone:

```console
$ go run golang.org/x/vuln/cmd/govulncheck@latest ./...
```

`govulncheck` can also scan a binary that is already built, using the build information embedded in it. Use it on a binary you ship, or one you received, when the source is not at hand:

```console
$ go tool govulncheck -mode=binary ./bin/<name>
```

`golangci-lint` runs many third-party linters in one pass and reads its settings from a `.golangci.yml` file in the module. Install it from its project's release binaries as its documentation describes, then lint the module:

```console
$ golangci-lint run ./...
```

## Patterns for a Long-Running Service

The earlier sections explain the parts. This section lists how they fit together in a long-running service, and the lab that follows builds each pattern.

- `main` calls `run`. Keep `main` to calling `run` and setting the exit code, and put the real work in a `run([]string) error` function, so a test can call the whole program.
- Use one mux for the API and another for debugging. Serve your API on its own `http.ServeMux` and pprof on a separate localhost listener, so pprof never reaches the public port.
- Set every `http.Server` timeout. `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, and `IdleTimeout` stop a slow client from holding a connection open forever.
- Shut down on SIGTERM (the signal Kubernetes sends to stop a container). `signal.NotifyContext` turns the signal into a cancelled context, and `srv.Shutdown(ctx)` finishes in-flight requests before a deadline. Every server you start, including the debug listener, needs an owner that reports its errors and stops it on every return path.
- Wrap errors with `%w`, and cap request bodies with `http.MaxBytesReader`. The first keeps `errors.Is` and `errors.As` working up the stack. The second stops a faulty or hostile client from using up memory with a huge request, as long as the handler reads to the end of the body and rejects anything after the one value it expects.

## Hands-On Lab: Build a Track Service

In this lab you build `trackd`, a small HTTP service that validates and stores radar tracks (a position report for one moving object). It has table tests, a benchmark, graceful shutdown, a pprof endpoint, a version stamp, and a static `linux/arm64` build. You need Go 1.25 or later and `curl`.

### Step 1: Create the Module

Create the project directory and move into it:

```console
$ mkdir trackd && cd trackd
```

Create the module:

```console
$ go mod init example.com/trackd
```

Expected output:

```text
go: creating new go.mod: module example.com/trackd
```

The command writes a `go` directive that matches your toolchain version. Create the directories for the domain package and the command:

```console
$ mkdir -p internal/track cmd/trackd
```

### Step 2: Write the Domain Package

The domain package holds the data type, its validation, and a store. It has no HTTP code, so you can test it on its own. Create `internal/track/track.go`:

```go
// Package track validates and stores radar tracks.
package track

import (
    "errors"
    "fmt"
    "sync"
)

// ErrNotFound reports that no track has the requested ID.
var ErrNotFound = errors.New("track not found")

// Track is one radar track.
type Track struct {
    ID       string  `json:"id"`
    Lat      float64 `json:"lat"`
    Lon      float64 `json:"lon"`
    AltM     float64 `json:"alt_m"`
    SourceID string  `json:"source_id,omitempty"`
}

// FieldError reports one invalid field.
type FieldError struct {
    Field string
    Value any
}

func (e *FieldError) Error() string {
    return fmt.Sprintf("invalid %s: %v", e.Field, e.Value)
}

// Validate returns a *FieldError for the first invalid field.
func (t Track) Validate() error {
    switch {
    case t.ID == "":
        return &FieldError{Field: "id", Value: t.ID}
    case t.Lat < -90 || t.Lat > 90:
        return &FieldError{Field: "lat", Value: t.Lat}
    case t.Lon < -180 || t.Lon > 180:
        return &FieldError{Field: "lon", Value: t.Lon}
    }
    return nil
}

// Store is a concurrency-safe in-memory track store.
type Store struct {
    mu     sync.RWMutex
    tracks map[string]Track
}

// NewStore returns an empty Store.
func NewStore() *Store { return &Store{tracks: make(map[string]Track)} }

// Put validates and stores t.
func (s *Store) Put(t Track) error {
    if err := t.Validate(); err != nil {
        return fmt.Errorf("put track: %w", err)
    }
    s.mu.Lock()
    defer s.mu.Unlock()
    s.tracks[t.ID] = t
    return nil
}

// Get returns the track with the given ID or ErrNotFound.
func (s *Store) Get(id string) (Track, error) {
    s.mu.RLock()
    defer s.mu.RUnlock()
    t, ok := s.tracks[id]
    if !ok {
        return Track{}, fmt.Errorf("get %q: %w", id, ErrNotFound)
    }
    return t, nil
}
```

The package uses all three error shapes: a sentinel (`ErrNotFound`), a typed error (the `FieldError` struct), and wrapping with `%w` so both survive the trip up the stack. The `sync.RWMutex` lets many readers call `Get` at once while `Put` takes the lock alone.

### Step 3: Write Table Tests and a Benchmark

The tests check each validation rule as one row of a table, and the benchmark measures `Put`. Create `internal/track/track_test.go`:

```go
package track

import (
    "errors"
    "testing"
)

func TestValidate(t *testing.T) {
    tests := []struct {
        name      string
        in        Track
        wantField string // empty means valid
    }{
        {name: "valid", in: Track{ID: "T1", Lat: 1.02, Lon: 2.92}},
        {name: "empty id", in: Track{Lat: 1, Lon: 1}, wantField: "id"},
        {name: "lat too high", in: Track{ID: "T2", Lat: 91}, wantField: "lat"},
        {name: "lon too low", in: Track{ID: "T3", Lon: -181}, wantField: "lon"},
    }
    for _, tc := range tests {
        t.Run(tc.name, func(t *testing.T) {
            err := tc.in.Validate()
            if tc.wantField == "" {
                if err != nil {
                    t.Fatalf("Validate() = %v, want nil", err)
                }
                return
            }
            var fe *FieldError
            if !errors.As(err, &fe) {
                t.Fatalf("Validate() = %v, want *FieldError", err)
            }
            if fe.Field != tc.wantField {
                t.Errorf("Field = %q, want %q", fe.Field, tc.wantField)
            }
        })
    }
}

func TestGetNotFound(t *testing.T) {
    _, err := NewStore().Get("nope")
    if !errors.Is(err, ErrNotFound) {
        t.Fatalf("Get() = %v, want ErrNotFound", err)
    }
}

func BenchmarkPut(b *testing.B) {
    s := NewStore()
    tr := Track{ID: "T1", Lat: 1.02, Lon: 2.92}
    for b.Loop() {
        if err := s.Put(tr); err != nil {
            b.Fatal(err)
        }
    }
}
```

Run the validation tests with the race detector and verbose output:

```console
$ go test -race -v -run TestValidate ./internal/track
```

Expected output, with timings that vary:

```text
=== RUN   TestValidate
=== RUN   TestValidate/valid
=== RUN   TestValidate/empty_id
=== RUN   TestValidate/lat_too_high
=== RUN   TestValidate/lon_too_low
--- PASS: TestValidate (0.00s)
    --- PASS: TestValidate/valid (0.00s)
    --- PASS: TestValidate/empty_id (0.00s)
    --- PASS: TestValidate/lat_too_high (0.00s)
    --- PASS: TestValidate/lon_too_low (0.00s)
PASS
```

Subtest names replace spaces with underscores. The failure messages follow the Go convention `Func(args) = got, want want`, so a failing test tells you what it got and what it expected.

### Step 4: Write the Server and Command

The command wires the store to HTTP, adds a debug listener, and handles shutdown. Create `cmd/trackd/main.go`:

```go
// Command trackd serves radar tracks over HTTP.
package main

import (
    "context"
    "encoding/json"
    "errors"
    "flag"
    "fmt"
    "io"
    "log/slog"
    "net/http"
    _ "net/http/pprof"
    "os"
    "os/signal"
    "syscall"
    "time"

    "example.com/trackd/internal/track"
)

var version = "dev"

func main() {
    if err := run(os.Args[1:]); err != nil {
        fmt.Fprintln(os.Stderr, "trackd:", err)
        os.Exit(1)
    }
}

func run(args []string) error {
    fs := flag.NewFlagSet("trackd", flag.ContinueOnError)
    addr := fs.String("addr", "127.0.0.1:8080", "API listen address")
    debugAddr := fs.String("debug-addr", "127.0.0.1:6060", "pprof listen address")
    showVersion := fs.Bool("version", false, "print version and exit")
    if err := fs.Parse(args); err != nil {
        return err
    }
    if *showVersion {
        fmt.Println(version)
        return nil
    }

    log := slog.New(slog.NewJSONHandler(os.Stderr, nil))
    store := track.NewStore()

    mux := http.NewServeMux()
    mux.HandleFunc("POST /tracks", func(w http.ResponseWriter, r *http.Request) {
        var t track.Track
        if status, err := decodeOne(w, r, &t); err != nil {
            http.Error(w, err.Error(), status)
            return
        }
        if err := store.Put(t); err != nil {
            http.Error(w, err.Error(), http.StatusUnprocessableEntity)
            return
        }
        w.WriteHeader(http.StatusCreated)
    })
    mux.HandleFunc("GET /tracks/{id}", func(w http.ResponseWriter, r *http.Request) {
        t, err := store.Get(r.PathValue("id"))
        if errors.Is(err, track.ErrNotFound) {
            http.Error(w, err.Error(), http.StatusNotFound)
            return
        }
        w.Header().Set("Content-Type", "application/json")
        json.NewEncoder(w).Encode(t)
    })

    srv := &http.Server{
        Addr:              *addr,
        Handler:           mux,
        ReadHeaderTimeout: 5 * time.Second,
        ReadTimeout:       10 * time.Second,
        WriteTimeout:      10 * time.Second,
        IdleTimeout:       60 * time.Second,
    }
    // The debug server serves pprof, which registers on http.DefaultServeMux.
    // WriteTimeout must exceed the longest profile you request (30 seconds by default).
    debug := &http.Server{
        Addr:              *debugAddr,
        Handler:           http.DefaultServeMux,
        ReadHeaderTimeout: 5 * time.Second,
        WriteTimeout:      2 * time.Minute,
        IdleTimeout:       60 * time.Second,
    }

    ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
    defer stop()

    // Both servers report here when they stop; the buffer lets both send without a reader.
    errc := make(chan error, 2)
    go func() { errc <- srv.ListenAndServe() }()
    go func() { errc <- debug.ListenAndServe() }()
    log.Info("listening", "addr", *addr, "debug_addr", *debugAddr, "version", version)

    var err error
    select {
    case err = <-errc: // a listener failed, for example because its port is in use
    case <-ctx.Done():
        log.Info("shutting down")
    }
    shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
    defer cancel()
    return errors.Join(err, srv.Shutdown(shutdownCtx), debug.Close())
}

// decodeOne reads exactly one JSON value from a body of at most 1 MiB into v.
// It returns the HTTP status to send when the body is rejected.
func decodeOne(w http.ResponseWriter, r *http.Request, v any) (int, error) {
    dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
    err := dec.Decode(v)
    if err == nil {
        // A second Decode must reach the end of the body, so trailing values,
        // trailing bytes and oversized padding are all rejected.
        switch extra := dec.Decode(&struct{}{}); {
        case errors.Is(extra, io.EOF):
            return http.StatusOK, nil
        case extra == nil:
            err = errors.New("body must contain a single JSON value")
        default:
            err = extra
        }
    }
    var tooLarge *http.MaxBytesError
    if errors.As(err, &tooLarge) {
        return http.StatusRequestEntityTooLarge, err
    }
    return http.StatusBadRequest, err
}
```

The file applies each pattern from [Patterns for a Long-Running Service](#patterns-for-a-long-running-service):

- `main` only calls `run` and sets the exit code, so a test can call `run`.
- The API uses its own mux, separate from `http.DefaultServeMux`, so pprof stays on the debug listener.
- Every `http.Server` timeout is set.
- `decodeOne` caps the request body at 1 MiB with `MaxBytesReader` and accepts exactly one JSON value. One `Decode` call reads one value, not the whole body, so without the second `Decode` a body with two objects, or a valid object followed by megabytes of padding, would be accepted. An oversized body gets `413`; other malformed input gets `400`.
- SIGTERM, which Kubernetes sends, triggers `Shutdown`, which finishes in-flight requests. The debug server is named, has its own timeouts, reports a failure to bind, and is closed on every return path, so a test that calls `run` leaves no server behind.

### Step 5: Run the Service and Call the API

Now you build the service and call each endpoint, including the failure cases. Run the static checks first:

```console
$ go vet ./...
```

Build the binary:

```console
$ go build -o bin/trackd ./cmd/trackd
```

Start the service in the background on test ports. It prints a JSON log line that says it is listening:

```console
$ ./bin/trackd -addr 127.0.0.1:18080 -debug-addr 127.0.0.1:16060 &
```

Store a valid track. The first line of the response is the status:

```console
$ curl -s -i -X POST localhost:18080/tracks -d '{"id":"T1","lat":1.02,"lon":2.92,"alt_m":1200}' | head -1
```

Expected output:

```text
HTTP/1.1 201 Created
```

Read it back:

```console
$ curl -s localhost:18080/tracks/T1
```

Expected output:

```text
{"id":"T1","lat":1.02,"lon":2.92,"alt_m":1200}
```

Ask for a track that does not exist. The body shows the wrapped sentinel error, and the status is 404:

```console
$ curl -s localhost:18080/tracks/T9
```

Expected output:

```text
get "T9": track not found
```

Send an invalid latitude. The body shows the wrapped typed error, and the status is 422:

```console
$ curl -s -X POST localhost:18080/tracks -d '{"id":"T2","lat":95}'
```

Expected output:

```text
put track: invalid lat: 95
```

Try a method the service does not serve:

```console
$ curl -s -i -X DELETE localhost:18080/tracks/T1 | head -1
```

Expected output:

```text
HTTP/1.1 405 Method Not Allowed
```

The 405 comes from the method-aware `ServeMux` (Go 1.22 and later), which also sets an `Allow` header listing the methods the path supports. Stop the service with an interrupt signal, which runs the same shutdown path as SIGTERM:

```console
$ kill -INT %1
```

The service logs `{"time":"...","level":"INFO","msg":"shutting down"}` and exits.

### Step 6: Stamp a Version and Cross-Compile

A binary should report which version it is, and it should build for the machine it runs on, not only for your workstation. The linker flag `-X` sets a string variable at build time. Build with a version stamp:

```console
$ go build -ldflags "-X main.version=v0.1.0" -o bin/trackd ./cmd/trackd
```

Check it:

```console
$ ./bin/trackd -version
```

Expected output:

```text
v0.1.0
```

Cross-compile a static binary for a 64-bit ARM Linux board. `GOOS` and `GOARCH` choose the target operating system and CPU:

```console
$ CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath \
  -ldflags "-s -w -X main.version=v0.1.0" -o bin/trackd-linux-arm64 ./cmd/trackd
```

Confirm the result is a static ARM binary:

```console
$ file bin/trackd-linux-arm64
```

Expected output:

```text
bin/trackd-linux-arm64: ELF 64-bit LSB executable, ARM aarch64, version 1 (SYSV), statically linked, ... stripped
```

`-trimpath` removes your local file paths from the binary. The `-s -w` linker flags drop the symbol table and the DWARF debug information, which makes the file smaller. To audit what shipped, `go version -m bin/trackd-linux-arm64` prints the build information embedded in the binary, including the Go version, module versions, and `CGO_ENABLED`. `go tool dist list` prints every supported `GOOS/GOARCH` pair.

### Step 7: Benchmark and Profile

A benchmark tells you how fast `Put` is, and a CPU profile tells you where that time goes. Run only the benchmark (`-run '^$'` matches no unit test), with allocation counts and a CPU profile:

```console
$ go test -run '^$' -bench . -benchmem -cpuprofile cpu.out ./internal/track
```

The result line looks like this, with numbers that vary by machine. The columns are the number of runs, the time per call, the bytes allocated per call, and the allocations per call:

```text
BenchmarkPut-16    76545126    15.46 ns/op    0 B/op    0 allocs/op
```

Print the five functions that used the most CPU:

```console
$ go tool pprof -top -nodecount=5 cpu.out
```

After a short header, the output is a table like this one, with numbers that vary by machine:

```text
      flat  flat%   sum%        cum   cum%
     230ms 21.70% 21.70%     1000ms 94.34%  example.com/trackd/internal/track.(*Store).Put
```

The `flat` column is time spent in the function itself; `cum` adds the time in the functions it calls. `0 allocs/op` means `Put` allocates no heap memory per call.

To profile the running service instead, start it as in Step 5 and collect 30 seconds of CPU samples from the debug listener. The command then opens a browser view with a flame graph (a chart where the width of each bar is the share of CPU time):

```console
$ go tool pprof -http=:8081 'http://127.0.0.1:16060/debug/pprof/profile?seconds=30'
```

### Step 8: Pin Tools and Scan for Vulnerabilities

`govulncheck` checks your code and the standard library against the Go vulnerability database, and reports only vulnerabilities in code your program calls. Record it as a tool in `go.mod`, so everyone runs the same version:

```console
$ go get -tool golang.org/x/vuln/cmd/govulncheck@latest
```

The current `govulncheck` release requires Go 1.26.0. If your `go.mod` said an older version, `go get` raises the `go` directive to `1.26.0`. The directive is a minimum, not the toolchain that runs: with `GOTOOLCHAIN=auto` the `go` command switches to a toolchain that satisfies the requirement, which can be a newer patch release than the directive names. Started from Go 1.25.5, the output includes lines like these, with version numbers that change as new releases ship:

```text
go: golang.org/x/vuln@v1.11.0 requires go >= 1.26.0; switching to go1.26.12
go: upgraded go 1.25.5 => 1.26.0
```

`govulncheck` checks the standard library of the toolchain that runs it, so confirm which one that is before you scan:

```console
$ go version
```

Run the scan:

```console
$ go tool govulncheck ./...
```

What the scan reports depends on that toolchain and on the vulnerability database on the day you run it. When your code reaches a standard library vulnerability that a later Go release fixed, each finding names the package, the version found and the version that fixed it, in lines of this form:

```text
Found in: <package>@<go-version>
Fixed in: <package>@<fixed-go-version>
```

When the vulnerabilities are in the standard library, the fix is a newer toolchain, not a code change. Raise the `go` directive to the current patch release:

```console
$ go get go@1.27.5
```

Expected output, after any download lines:

```text
go: updating go.mod requires go >= 1.27.5; switching to go1.27.5
go: upgraded go 1.26.0 => 1.27.5
```

Confirm which toolchain now runs:

```console
$ go version
```

Expected output on a macOS arm64 machine. The last field shows your operating system and CPU, for example `linux/amd64`:

```text
go version go1.27.5 darwin/arm64
```

Scan again:

```console
$ go tool govulncheck ./...
```

Expected output while the database lists no vulnerability that affects Go 1.27.5 or your dependencies:

```text
No vulnerabilities found.
```

With `GOTOOLCHAIN=auto`, the `go` command downloaded and verified the newer toolchain itself. On a disconnected build machine, mirror the toolchain module and its checksum data through your internal proxy, or set `GOTOOLCHAIN=local` and install that Go version yourself, as described in [Build Without Internet Access](#build-without-internet-access).

## Deploy a Go Service

With a tested binary in hand, the next job is to run it somewhere. The lab builds `trackd` with `CGO_ENABLED=0`, so it is a static executable that [Docker](/docs/docker/) Compose and plain [Kubernetes](/docs/kubernetes/) manifests can run directly. There is no language runtime to install beside it; you copy the binary into an image, along with any runtime files it reads. Helm (a package manager for Kubernetes applications) is not covered here, because Helm packages a deployed application, not a language. When your service has enough configuration to need a chart, [the Helm Field Manual](/docs/helm/) covers packaging it.

### Add Health Endpoints to the Lab Service

Kubernetes uses two probes to decide whether a container is alive and whether it should receive traffic, and both need an endpoint to call. Add these two handlers to `run` in `cmd/trackd/main.go`, after the `GET /tracks/{id}` handler:

```go
    mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
        w.Write([]byte("ok"))
    })
    mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
        w.Write([]byte("ready"))
    })
```

Everything else stays as the lab built it: the server timeouts, the body limit, and the shutdown on SIGTERM that Docker and Kubernetes send to stop a container. The debug listener stays on `127.0.0.1` inside the container, so pprof is reachable only from inside it.

The Track store is still the lab's in-memory map. It is temporary, unbounded and lost on restart, and every replica holds its own copy. Treat it as a lab placeholder until you design persistence and retention.

### Containerize It

A multi-stage Dockerfile compiles the static binary in a full Go image, then copies only the binary into a small runtime image. Pin both base images to exact tags; never use `latest`. The service listens on `127.0.0.1:8080` by default, which nothing outside the container can reach, so the entry point passes `-addr :8080`. Save this as `Dockerfile` in the module root, next to `go.mod`:

```dockerfile
FROM golang:1.27.5-alpine3.25 AS builder
WORKDIR /build
COPY go.mod go.sum ./
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=v0.1.0" -o trackd ./cmd/trackd

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --no-create-home --uid 10001 --user-group trackd
COPY --from=builder /build/trackd /usr/local/bin/trackd
USER 10001
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/trackd", "-addr", ":8080"]
```

`CGO_ENABLED=0` in the builder stage makes the binary fully static, the same flag [Step 6](#step-6-stamp-a-version-and-cross-compile) uses. Copy `go.sum` with `go.mod`: after Step 8 the module records `govulncheck` as a tool and has a `go.sum`, and a build that needs a hash missing from it fails with `missing go.sum entry`.

Because the binary is static, the runtime stage could be `scratch` (an empty image) or a distroless image with no shell. This one uses `debian:trixie-slim` and adds `curl`, so the container health check in the next section has a command to run. [The Container Security manual](/docs/container_security/) compares hardened base images. The numeric `USER 10001` line makes the container run as an unprivileged, non-root user.

### With Docker Compose

Docker Compose runs the container on one host. The health check marks the container `healthy` or `unhealthy`, and the `unless-stopped` restart policy starts the container again when its process exits. Docker does not restart a container only because it is `unhealthy`; on Kubernetes, the liveness probe does that job. Save this as `compose.yaml`:

```yaml
services:
  trackd:
    build: .
    image: trackd:0.1.0
    ports:
      - "8080:8080"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://127.0.0.1:8080/healthz"]
      interval: 10s
      timeout: 3s
      retries: 3
    restart: unless-stopped
```

The service keeps its tracks in memory, so there is nothing to put in a named volume, and the tracks are lost whenever the container restarts. Build and start it:

```console
$ docker compose up -d
```

Confirm the container is healthy. The `STATUS` column shows `(healthy)` after the first successful check:

```console
$ docker compose ps
```

Confirm it answers. The response body is `ok`:

```console
$ curl -f http://127.0.0.1:8080/healthz
```

### On Kubernetes With Manifests

On Kubernetes, the cluster pulls the image from a registry, so build and push it first. Build the image with a registry name:

```console
$ docker build -t registry.example.test/trackd:0.1.0 .
```

Push it to the registry:

```console
$ docker push registry.example.test/trackd:0.1.0
```

A compiled Go service needs only a few objects: a Namespace to isolate it, a Deployment with resource requests so the scheduler can place it, a readiness probe that gates traffic, a liveness probe that restarts a stuck process, a non-root security context, and a Service. Save this as `manifests.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: trackd
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: trackd
  namespace: trackd
spec:
  replicas: 2
  selector:
    matchLabels:
      app: trackd
  template:
    metadata:
      labels:
        app: trackd
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
      containers:
        - name: trackd
          image: registry.example.test/trackd:0.1.0
          ports:
            - containerPort: 8080
          resources:
            requests:
              cpu: "100m"
              memory: "32Mi"
          readinessProbe:
            httpGet:
              path: /readyz
              port: 8080
            initialDelaySeconds: 2
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /healthz
              port: 8080
            initialDelaySeconds: 5
            periodSeconds: 10
---
apiVersion: v1
kind: Service
metadata:
  name: trackd
  namespace: trackd
spec:
  selector:
    app: trackd
  ports:
    - port: 8080
      targetPort: 8080
```

The two replicas each keep their own in-memory store, so a track stored through one pod is not visible through the other. That is acceptable for checking probes and rollouts, not for serving real data.

Apply it:

```console
$ kubectl apply -f manifests.yaml
```

Confirm both replicas come up and reach `Running` with `READY` showing `1/1`:

```console
$ kubectl get pods -n trackd
```

Confirm the Deployment reports every replica available:

```console
$ kubectl get deployment -n trackd
```

When you add a memory limit to the container, set `GOMEMLIMIT` to about 90 percent of it, as [Garbage Collection and Memory Limits](#garbage-collection-and-memory-limits) explains. For a 256 MiB limit, replace the container's `resources` block with this one and add the `env` list below it:

```yaml
          resources:
            requests:
              cpu: "100m"
              memory: "32Mi"
            limits:
              memory: "256Mi"
          env:
            - name: GOMEMLIMIT
              value: "230MiB"
```

These manifests are a lab starting point. In production, serve TLS instead of a bare HTTP port, and keep secrets out of the image and the manifest. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover those.

## Apply These Patterns to Platform Work

The patterns in this manual fit the kinds of programs platform teams write. [The Rust Field Manual](/docs/rust/) compares the same patterns in Rust.

- Long-running network daemons: call `signal.NotifyContext` at the top, pass `ctx` to every loop, and call `Shutdown` with a deadline.
- Binary protocol decoders: table tests fit well. Each row is a captured message and its expected decoded value. Add a `FuzzXxx` test and run fuzzing campaigns, so malformed messages that crash the parser with a panic are found before a real one arrives.
- Small edge devices and disconnected sites: `CGO_ENABLED=0 GOOS=linux GOARCH=arm64` produces one static file you copy to the device or pack into a [Zarf](/docs/zarf/) package. Pair it with `go mod vendor` or an internal `GOPROXY` so builds never reach the internet.
- Kubernetes controllers (programs that watch cluster objects and change the cluster to match what the objects ask for): controller-runtime, client-go, and the kubelet all use the same context-first, error-wrapping style, so the upstream code becomes easier to read as you adopt it.
- Reconcile loops: a loop that compares desired and actual state on a timer is `for { select { case <-ctx.Done(): return; case <-ticker.C: converge(ctx) } }`. It is the same idea as a configuration management agent run, inside one process.

## Failure Modes and Fixes

Each entry below starts from what you see. Several checks read the debug listener from the lab (`127.0.0.1:6060` by default); in your own service, use the address where you serve `net/http/pprof`.

### Memory and Goroutine Count Climb for Days

Symptom: memory use and the goroutine count rise steadily over days instead of staying flat.

Likely causes, most likely first:

1. A goroutine is blocked forever on a channel send or receive that no other goroutine will ever serve, often after an early return skipped its cleanup.
2. A loop goroutine has no `ctx.Done()` case, so nothing can stop it.
3. HTTP response bodies are not closed. Each open connection keeps its own goroutines alive.

Print the goroutine profile grouped by stack. The first line shows the total, and each group starts with a count:

```console
$ curl -s 'http://127.0.0.1:6060/debug/pprof/goroutine?debug=1' | head -40
```

Take two snapshots a few minutes apart, and compare the stack groups that grew with request volume and expected worker lifetimes. Growth can come from more load or a temporary backlog. Growth that persists after load subsides is a reason to inspect cancellation and ownership; the top frames of that group show the line where the goroutines wait. On Go 1.27 and later, the `/debug/pprof/goroutineleak` profile reports the permanently blocked goroutines its analysis can establish. An empty leak profile does not rule out every leak. Fix: give every goroutine an exit through `ctx.Done()` or a closed channel, and close every response body.

### `too many open files` Errors or Connections Stuck in `CLOSE_WAIT`

Symptom: the process fails with `too many open files`, or `ss` shows many connections in `CLOSE_WAIT`.

Likely causes, most likely first:

1. An HTTP response body was not closed.
2. Files are opened in a loop with `defer f.Close()` inside the loop. A `defer` runs when the function returns, not at the end of each loop iteration, so every file stays open until the loop finishes.
3. The open-file limit (`ulimit -n`) is lower than the number of connections the service really needs.

On Linux, count the open file descriptors of the process:

```console
$ ls /proc/<pid>/fd | wc -l
```

List connections in `CLOSE_WAIT`. Many of them, all to the same remote service, point to unclosed response bodies:

```console
$ ss -tan state close-wait
```

Fix: add `defer resp.Body.Close()` right after the error check on every call that returns a response. In a loop, move the body of the loop into its own function so each `defer` runs at the end of each iteration. Raise the limit only when the count is legitimately high.

### `fatal error: concurrent map writes`

Symptom: the process crashes with `fatal error: concurrent map writes` (or `concurrent map read and map write`).

Cause: a map is shared between goroutines with no lock. Go maps are not safe for concurrent writes, and the runtime stops the program when it detects one.

Run the tests with the race detector. Its report names both goroutines and the source lines that touched the map:

```console
$ go test -race ./...
```

Fix: guard the map with `sync.Mutex` or `sync.RWMutex`, as the lab's `Store` does, or use `sync.Map`. Keep `-race` in CI so the next race fails a test instead of crashing production.

### `fatal error: all goroutines are asleep - deadlock!`

Symptom: the program stops at once with `fatal error: all goroutines are asleep - deadlock!` and prints the stack of every goroutine.

Likely causes, most likely first:

1. A send on an unbuffered channel has no goroutine to receive it, or a receive has no goroutine that will ever send.
2. `wg.Wait()` waits for a `Done` call that never happens, for example because a goroutine returned early without calling `Done`.
3. A goroutine tries to lock a `sync.Mutex` that it already holds.

You need no extra command. Read the stack printed under the error. Each goroutine header shows what it waits on, such as `goroutine 1 [chan send]:`, `[sync.WaitGroup.Wait]:`, or `[sync.Mutex.Lock]:`, and the frames below it give the file and line. Fix: give every send a receiver (or use a buffered channel with enough room), use `wg.Go(f)` so `Done` always runs, and never lock a mutex twice in the same goroutine. The runtime detects this only when every goroutine is blocked; when some goroutines still run, the same bug shows up as a leak instead, as described in [Memory and Goroutine Count Climb for Days](#memory-and-goroutine-count-climb-for-days).

### Outbound HTTP Call Never Returns

Symptom: a request to another service hangs, and the goroutine that made it never continues.

Cause: `http.DefaultClient` and a zero-value `http.Client` have no timeout, so a server that accepts the connection and never answers blocks the call forever.

Dump all goroutine stacks. A goroutine blocked for longer than a minute shows its wait time in the header, such as `[select, 15 minutes]`, and its stack shows the `net/http` client call:

```console
$ curl -s 'http://127.0.0.1:6060/debug/pprof/goroutine?debug=2'
```

Fix: use an `http.Client{Timeout: 10 * time.Second}` (choose the value for your service), or give each request a context from `context.WithTimeout`. While you are there, apply the other bounds from the `fetchAll` example in [Five Rules for Goroutines](#five-rules-for-goroutines): check the status code and cap how much of each body you read.

### Pod Is Throttled and Latency Spikes Under Load

Symptom: a pod with a CPU limit shows latency spikes under load while it is not near its memory limit.

Cause: the program runs more threads of Go code in parallel than its CPU quota covers, so it uses the quota early in each period and the kernel throttles it. The common case is a `GOMAXPROCS` far above the limit, which happens when the binary was built with a Go version before 1.25, or when the main module's `go` directive is below 1.25, which keeps the old default. Even with the container-aware default, a fractional limit such as `500m` gives `GOMAXPROCS=2`, and throttling can persist whenever runnable work uses up the quota.

Print the build information of the binary:

```console
$ go version -m ./bin/trackd
```

The first line shows the Go version used to build it. If a `DefaultGODEBUG` line contains `containermaxprocs=0`, the module's `go` directive kept the old behavior. To confirm throttling, read the CPU statistics inside the container. This path is for nodes that use cgroup v2. A rising `nr_throttled` count means the kernel is throttling the pod:

```console
$ kubectl exec -n <namespace> <pod> -- cat /sys/fs/cgroup/cpu.stat
```

Fix: build with Go 1.25 or later and set the `go` directive to 1.25 or later. Before you override the default, check the effective parallelism, the CPU quota and the workload. The `GOMAXPROCS` environment variable takes a whole number, so it cannot be `500m` or `0.5`; a manual override should be measured, and setting it also turns off the runtime's automatic updates. If throttling persists, raise the CPU limit or remove it for a latency-sensitive service.

### Container Is OOMKilled While the Heap Is Below the Limit

Symptom: Kubernetes reports `OOMKilled` for the container even though the heap size your metrics show is below the memory limit.

Cause: with the default `GOGC=100`, the heap may grow to about twice the live data before the next collection, and goroutine stacks and memory allocated by C code are not part of the heap figure. The total crosses the limit before the collector runs.

Confirm the reason for the last restart. Look for `Last State: Terminated` with `Reason: OOMKilled`:

```console
$ kubectl describe pod <pod> -n <namespace>
```

To see heap sizes at each collection, run the service with `GODEBUG=gctrace=1`, which prints one line per collection to standard error. Fix: set `GOMEMLIMIT` to about 90 percent of the container's memory limit, as in the deploy section. If the live heap alone is close to the limit, `GOMEMLIMIT` cannot help: the collector runs constantly and the service slows down. Raise the memory limit or reduce the memory the service keeps.

### `err != nil` Is True but the Error Prints as `<nil>`

Symptom: `err != nil` is true, but printing the error shows `<nil>`.

Cause: a function returned a typed nil pointer as its `error` result. The interface value carries a type even though the pointer inside it is nil, so the interface itself is not nil.

Print the dynamic type next to the value. A result such as `*track.FieldError <nil>` confirms a typed nil:

```go
fmt.Printf("%T %v\n", err, err)
```

Fix: return a literal `nil`, never a typed nil variable, from any function whose result is `error`.

### CI Fails With `missing go.sum entry`

Symptom: CI fails with `missing go.sum entry for module ...`.

Cause: `go.mod` was edited, or a new import was added, without running `go mod tidy`, so `go.sum` lacks a hash the build needs. In a Docker build, the cause can also be a Dockerfile that copies `go.mod` but not `go.sum`.

Show what `go mod tidy` would change, without changing any file. The command exits with a non-zero code when changes are needed, so it also works as a CI check:

```console
$ go mod tidy -diff
```

Fix: run `go mod tidy` locally and commit both `go.mod` and `go.sum`.

### Binary Fails on Alpine With `no such file or directory`

Symptom: a binary that runs on your workstation fails on Alpine with `no such file or directory`, although the file is there.

Cause: the binary was built with cgo enabled and is dynamically linked against glibc. The message refers to the missing glibc loader, which Alpine's musl-based image (musl is a different C library) does not include.

Check how the binary is linked. A dynamically linked binary shows `dynamically linked` and an `interpreter` path:

```console
$ file ./bin/trackd
```

Fix: build with `CGO_ENABLED=0` unless your code needs cgo. `go version -m` on the binary shows the `CGO_ENABLED` value it was built with.

### Build Fails With `go.mod requires go >= ...`

Symptom: `go build` fails with a message such as `go: go.mod requires go >= 1.27.5 (running go 1.25.5; GOTOOLCHAIN=local)`, or it fails while downloading a toolchain.

Cause: the module's `go` directive is newer than the installed toolchain, and the `go` command cannot switch. Either `GOTOOLCHAIN` is `local`, or it is `auto` but the machine cannot reach the module proxy to download the toolchain.

Compare the setting with what the module asks for:

```console
$ go env GOTOOLCHAIN GOPROXY
```

The required version is on the `go` line (and the optional `toolchain` line) of `go.mod`. Fix: install that Go version on the build machine, or mirror the `golang.org/toolchain` module and the checksum data that verifies it through your internal proxy, as described in [Build Without Internet Access](#build-without-internet-access).

### Private Module Download Fails With `404 Not Found` or `410 Gone`

Symptom: `go get` or `go mod download` fails for an internal module, with an error from `proxy.golang.org` or `sum.golang.org` such as `404 Not Found`, `410 Gone`, or a failure while verifying the module.

Cause: the `go` command sent the request for your private module to the public proxy and checksum database, which cannot see it.

Show the settings that route module requests:

```console
$ go env GOPROXY GOPRIVATE GONOSUMDB
```

Fix: set `GOPRIVATE` to the path prefix of your internal modules. The `go` command then fetches them directly from version control and skips the public checksum database for them:

```console
$ go env -w GOPRIVATE=git.example.test
```

Direct fetches use `git`, so the build machine also needs credentials for the repository. [The Git Field Manual](/docs/git/) covers authentication.

## Quick Reference

| Command or setting | What it does |
| --- | --- |
| `go version`, `go env GOPROXY GOTOOLCHAIN` | Show the toolchain version and settings |
| `go mod init example.com/x` | Create a module |
| `go mod tidy` | Add missing and drop unused requirements |
| `go mod tidy -diff` | Show needed changes without writing; non-zero exit if any (CI check) |
| `go get pkg@v1.2.3`, `go get go@1.27.5` | Change a dependency version or the `go` directive |
| `go get -tool pkg`, `go tool name` | Record and run a developer tool (Go 1.24 and later) |
| `go tool govulncheck ./...` | Report known vulnerabilities in code your program calls |
| `go mod vendor` | Copy dependencies into `vendor/` for disconnected builds |
| `go env -w GOPRIVATE=git.example.test` | Fetch internal modules directly, skip the public checksum database |
| `GOTOOLCHAIN=auto` or `local` | Download a newer toolchain when needed, or use only the installed one |
| `go vet ./...` | Static checks (printf, copylocks, waitgroup, hostport) |
| `gofmt -l .`, `gofmt -w .` | List unformatted files (CI check), format them in place |
| `go test -race -count=1 ./...` | Every test, race-checked, ignoring the test cache |
| `go test -run 'TestA\|TestB' -v ./<dir>` | Only the tests whose names match, verbose |
| `go test -coverprofile=cover.out ./...`, `go tool cover -func=cover.out` | Coverage profile, coverage per function |
| `go build ./...` | Confirm every package compiles, write no binary |
| `go tool dist list` | Every `GOOS/GOARCH` pair the toolchain supports |
| `go list -m -u all` | Modules in the build, with newer versions in brackets |
| `go mod why -m <module>`, `go mod graph` | Why a module is in the build, who requires it |
| `go get -u=patch ./...` | Take patch releases of every dependency |
| `go run golang.org/x/vuln/cmd/govulncheck@latest ./...` | One-off vulnerability scan without changing `go.mod` |
| `golangci-lint run ./...` | Many linters in one pass, configured by `.golangci.yml` |
| `go test -race -run 'TestX/case' ./...` | Race-checked tests, one subtest |
| `go test -run '^$' -bench . -benchmem -cpuprofile cpu.out` | Benchmarks only, with allocations and a CPU profile |
| `go tool pprof -top cpu.out`, `go tool pprof -http=:8081 <url>` | Read a profile as text or in the browser |
| `/debug/pprof/goroutine?debug=1`, `/debug/pprof/goroutineleak` | Goroutine counts by stack; leaked goroutines (Go 1.27) |
| `CGO_ENABLED=0 GOOS=linux GOARCH=arm64` | Static cross-compile for a 64-bit ARM Linux device |
| `go build -trimpath -ldflags "-s -w -X main.version=v0.1.0"` | Smaller binary without local paths, with a version stamp |
| `go version -m ./bin` | Show the build info embedded in each binary in `./bin` |
| `GOMEMLIMIT`, `GOGC`, `GODEBUG=gctrace=1` | Memory ceiling, collection pacing, a trace line per collection |
| `GOMAXPROCS` | Maximum goroutines running Go code at once, a whole number; defaults to the cgroup CPU limit rounded up, at least 2 (Go 1.25 and a `go 1.25` or later directive) |
| `%w`, `errors.Is`, `errors.As`, `errors.AsType` | Wrap and inspect errors |
| `signal.NotifyContext`, `srv.Shutdown(ctx)` | Graceful shutdown on SIGTERM |
| `docker build -t <image> .`, `docker compose up -d` | Build the image, start the service |
| `kubectl apply -f manifests.yaml` | Apply the Namespace, Deployment, and Service |

## Sources

- [Download and install](https://go.dev/doc/install): the official installation steps for Linux, macOS, and Windows.
- [Effective Go](https://go.dev/doc/effective_go): the canonical guide to idiomatic Go.
- [Go Code Review Comments](https://go.dev/wiki/CodeReviewComments): the checklist of common review feedback.
- [Go Modules Reference](https://go.dev/ref/mod): the rules for go.mod, Minimal Version Selection, proxies, `GOPRIVATE`, checksums, and vendoring.
- [Go Toolchains](https://go.dev/doc/toolchain): the `go` and `toolchain` directives, `GOTOOLCHAIN`, and automatic toolchain downloads.
- [Go, Backwards Compatibility, and GODEBUG](https://go.dev/doc/godebug): how the `go` directive sets default behaviors such as `containermaxprocs`.
- [Go 1.27 Release Notes](https://go.dev/doc/go1.27): the `goroutineleak` profile and other current changes.
- [Go 1.26 Release Notes](https://go.dev/doc/go1.26): the Green Tea garbage collector as default and `errors.AsType`.
- [Go 1.25 Release Notes](https://go.dev/doc/go1.25): container-aware `GOMAXPROCS`, `WaitGroup.Go`, and `testing/synctest`.
- [Go Release History](https://go.dev/doc/devel/release): supported release lines, release dates, and current patch versions.
- [Working with Errors in Go 1.13](https://go.dev/blog/go1.13-errors): the design behind `%w`, `errors.Is`, and `errors.As`.
- [Go Concurrency Patterns: Pipelines and cancellation](https://go.dev/blog/pipelines): fan-out, fan-in, and cancellation patterns.
- [A Guide to the Go Garbage Collector](https://go.dev/doc/gc-guide): `GOGC`, `GOMEMLIMIT`, and how the memory limit behaves near the live heap size.
- [Table-driven tests](https://go.dev/wiki/TableDrivenTests): the table-test idiom with examples.
- [Diagnostics](https://go.dev/doc/diagnostics): profiling, tracing, and debugging tools in one place.
- [Go Vulnerability Management](https://go.dev/doc/security/vuln/): `govulncheck` and the Go vulnerability database.
- [The go command](https://pkg.go.dev/cmd/go): `go test` caching and `-count=1`, `go list -m -u` and `-versions`, `go mod why` and `graph`, `go get -u=patch`, `go clean -testcache` and `-modcache`.
- [gofmt](https://pkg.go.dev/cmd/gofmt): the `-l`, `-d` and `-w` flags.
- [golangci-lint](https://golangci-lint.run/): installation, `golangci-lint run` and the `.golangci.yml` configuration file.
- [Official Go Docker image](https://hub.docker.com/_/golang): base image variants and tags, including the Alpine builder tag used in the deploy section.
- [Compose file services reference](https://docs.docker.com/reference/compose-file/services/): the `healthcheck` and `restart` fields, and when a restart policy applies.
- [Kubernetes liveness, readiness, and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): probe semantics and configuration fields.
