---
title: "Go Field Manual"
description: "Interfaces, error values, goroutines and channels, the runtime and profiler, through a hands-on HTTP service, to writing Go a reviewer approves and deploying it."
sidebar:
  label: "Go"
  order: 85
---

Download the [Go PDF](/field-manuals/go.pdf) for offline use, the [EPUB](/field-manuals/epub/go.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#go-field-manual).

## About This Manual

This manual covers production-grade Go: the mental model, the module and build toolchain, interfaces, error values, the concurrency model, the runtime and its garbage collector, testing and profiling, then a hands-on HTTP service you build end to end, a deployment walkthrough, a troubleshooting table, a bridge from other languages, and a one-page cheat sheet. Go compiles to a single static binary with its runtime and garbage collector linked in, which is why it is the language behind Kubernetes, most CNCF tooling, and most long-running network services. This manual is for an engineer who already writes some Go and wants to ship Go that a senior reviewer approves on the first pass; it is not a first programming course. [The Docker Field Manual](/docs/docker/) and [the Kubernetes Field Manual](/docs/kubernetes/) cover the tools the deploy section builds on, and [the Zarf Field Manual](/docs/zarf/) covers packaging a Go binary for a disconnected site.

Every version and command here was checked against the official Go release notes and documentation on 2026-12-12. It was written against **Go 1.27**, which shipped on 2026-08-19; the current patch is **go1.27.5**, released 2026-12-08. Each major release is supported until two newer majors exist, so the 1.26 and 1.27 lines are both currently supported. The lab was run with Go 1.25.5 upgrading to 1.27.5 on macOS arm64, through the toolchain's own automatic upgrade mechanism, which the lab exercises directly.

## What It Is

Reviewers of unattended code care less about clever abstractions and more about three questions: does it shut down cleanly, does it fail with an error a human can act on, and does it leak goroutines, file handles, or memory over a 30-day uptime. Go's design answers all three if you follow its grain.

First, errors are values, not exceptions. A function returns `error` as its last result, you check it on the spot, and you either handle it or return it with context. There is no stack unwinding to reason about, and an ignored error is visible in the diff as a discarded return.

Second, concurrency is cheap but never free. A goroutine costs a few kilobytes, so you can start thousands. Every one of them, though, needs an owner that knows how it stops, or it leaks and the process slowly dies. The whole concurrency style is built to make stopping explicit.

Third, the build is boring and that is the point. One command produces one static binary with the runtime, the garbage collector, and your code linked in. Set `CGO_ENABLED=0` and it has no libc dependency at all, so it runs on Alpine, on distroless, and on a board you flashed yourself. Dependency versions are chosen deterministically without a lockfile solver.

If you come from a language with inheritance and exceptions, the adjustment is to stop reaching for them. Go gives you composition over embedding, small interfaces satisfied implicitly, and errors you pass around like any other value.

## The Toolchain

### Modules, Packages, and Visibility

A module is a versioned tree of packages with a `go.mod` at its root; the module path (for example `example.com/trackd`) is the import prefix for everything inside. A package is one directory with one package name, and it is the unit of both compilation and encapsulation. An exported identifier is any name that starts with an uppercase letter; there is no `public` keyword, because case is the access modifier. A directory named `internal` can be imported only by code rooted at its parent, so put everything you do not want to support as a public API there.

The manifest files you commit:

- `go.mod` holds the module path, the `go` directive (the minimum language version), an optional `toolchain` directive (the preferred toolchain), and the dependency requirements. The `tool` directive (Go 1.24 and later) pins developer tools such as `govulncheck`, replacing the old blank-import trick.
- `go.sum` holds cryptographic hashes of every module version in the build graph. Commit it; the checksum database verifies it on first download.

### Minimal Version Selection

The one idea that separates Go's module system from npm or Cargo is Minimal Version Selection. For each module, Go picks the highest of the minimum versions that anyone in the graph requires, and it never silently takes a newer release. Builds are reproducible without a lockfile solver, and an upgrade happens only when you run `go get`. Run `go mod tidy` before every commit to add missing requirements and drop unused ones.

```console
$ go mod init example.com/trackd
$ go mod tidy
$ go get example.com/dep@v1.4.0
```

For a disconnected site, `go mod vendor` copies dependencies into a `vendor/` directory and the build uses them automatically when the directory is present. The alternative is to point `GOPROXY` at an internal proxy such as Athens or Artifactory and set `GOPRIVATE` for internal module paths so the public checksum database is not consulted for them.

## Interfaces and Types

A Go interface is a method set, satisfied implicitly: there is no `implements` keyword. That one fact drives the core idiom, accept interfaces, return concrete types. Define the interface in the package that consumes it, keep it small (`io.Reader` has one method), and let the producer return a struct. Small consumer-side interfaces make testing trivial, because a fake only needs the one or two methods you actually call. Returning an interface instead hides useful methods and forces every caller to type-assert.

The empty interface is spelled `any`. You recover a concrete type with a type assertion (`v.(T)`) or a type switch. Generics (type parameters, Go 1.18 and later) cover what you used to do with `interface{}` plus reflection; reach for them for containers and algorithms, not to abstract business logic.

## Errors Are Values

A function returns `error` last, and you check it immediately, then handle it or return it with context:

```go
if err := store.Put(t); err != nil {
    return fmt.Errorf("ingest track %s: %w", t.ID, err)
}
```

The `%w` verb wraps the underlying error so the chain survives. Callers inspect the chain two ways: `errors.Is` compares against a sentinel such as `io.EOF`, and `errors.As` extracts the first error of a given type so you can read its fields. Go 1.26 added `errors.AsType[T]`, a generic, type-safe version of `errors.As`, and `errors.Join` combines several errors into one. Both `Is` and `As` only reach through layers that wrapped with `%w`, so the wrap discipline is what makes them work.

There are three error shapes you use and recognize in review: a sentinel (a package-level `var ErrNotFound = errors.New(...)` you compare with `errors.Is`), a typed error (a struct implementing the `error` interface, carrying fields you read with `errors.As`), and wrapping with `%w` to add context as the error travels up the stack. Panics are for programmer bugs and truly unrecoverable states, never for control flow.

:::caution
A typed nil is the classic trap. Returning a nil pointer of a concrete error type (for example `var e *FieldError; return e`) from a function whose result is `error` produces a non-nil `error`, because the interface value holds a type even though the pointer is nil. Return a literal `nil`.
:::

## The Concurrency Model

### Goroutines, Channels, Context, and Select

- A goroutine is a function running concurrently, started with `go f()`. It is cheap, but every goroutine you start needs a way to stop.
- A channel is a typed conduit. An unbuffered channel synchronizes sender and receiver; a buffered channel decouples them up to its capacity. The goroutine that writes closes the channel; the receiver never does.
- `select` waits on several channel operations at once. The standard shape is "do the work, or stop when `ctx.Done()` closes."
- `context.Context` carries cancellation, deadlines, and request-scoped values across API boundaries. It is always the first parameter, named `ctx`, and it is never stored in a struct. It carries cancellation and a trace ID, not configuration or database handles.
- `sync.WaitGroup` waits for a group of goroutines. Go 1.25 added `wg.Go(f)`, which does the `Add`, the `go`, and the `defer Done()` for you.

### The Rules Reviewers Expect

1. Every goroutine has an owner that knows how it ends.
2. Pass `ctx` in, and `select` on `ctx.Done()` in every loop that can block.
3. The goroutine that writes to a channel closes it.
4. Bound concurrency with a semaphore (a buffered channel) or a worker pool, never one goroutine per item over unbounded input.
5. Collect errors: `golang.org/x/sync/errgroup` gives you a `WaitGroup` plus first-error cancellation.

```go
func fetchAll(ctx context.Context, urls []string) ([][]byte, error) {
    g, ctx := errgroup.WithContext(ctx)
    g.SetLimit(8)
    out := make([][]byte, len(urls))
    for i, u := range urls {
        g.Go(func() error {
            req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
            if err != nil {
                return err
            }
            resp, err := http.DefaultClient.Do(req)
            if err != nil {
                return fmt.Errorf("get %s: %w", u, err)
            }
            defer resp.Body.Close()
            out[i], err = io.ReadAll(resp.Body)
            return err
        })
    }
    return out, g.Wait()
}
```

`SetLimit` bounds concurrency to eight in-flight requests, so unbounded input cannot start unbounded goroutines. Since Go 1.22 each loop iteration gets its own `i` and `u`, so capturing them in the closure above is safe without the old `u := u` copy. Closing the response body on every path, with `defer resp.Body.Close()` right after the error check, is what stops file handles and `CLOSE_WAIT` connections from piling up.

## The Runtime

### The Scheduler

Go multiplexes goroutines (G) onto operating-system threads (M) through logical processors (P), and `GOMAXPROCS` sets the number of Ps. Since Go 1.25 the default respects the Linux cgroup CPU limit, which matters in Kubernetes: a pod with a 2-CPU limit on a 64-core node now gets `GOMAXPROCS=2` instead of 64, which removes a classic source of CFS throttling. The runtime looks at the CPU limit, not the request. When a goroutine blocks on a channel, a mutex, or a network read, the scheduler parks it and runs another; network I/O goes through the netpoller (epoll on Linux), so 10,000 idle connections cost 10,000 small stacks, not 10,000 threads.

### Garbage Collection

The collector is concurrent and non-moving. The Green Tea collector became the default in Go 1.26 and cuts overhead for allocation-heavy programs. You tune with two knobs: `GOGC` (the heap-growth percentage before the next cycle, default 100) and `GOMEMLIMIT` (a soft memory ceiling). In a container, set `GOMEMLIMIT` to roughly 90 percent of the memory limit so the collector works harder before the kernel OOM-kills the process.

## Testing and Profiling

`go test` compiles each package with its `_test.go` files and runs functions named `TestXxx`, `BenchmarkXxx`, `FuzzXxx`, and `ExampleXxx`. The idiomatic unit test is table-driven: a slice of cases, a loop, and `t.Run(tc.name, ...)` so each case is a named subtest you can run alone with `-run 'TestValidate/lat_too_high'`. Run tests with `-race` in CI; it instruments memory access and catches data races at run time. `testing/synctest` (generally available in Go 1.25) runs concurrent code inside a bubble with a fake clock, so timeouts and retries test in microseconds.

For profiling, the runtime samples the CPU (100 Hz by default), heap allocations, goroutine stacks, mutex contention, and blocking. You collect profiles three ways: `go test -cpuprofile` for benchmarks, `runtime/pprof` in code, or the `net/http/pprof` endpoints on a live server. `go tool pprof` reads them all. Go 1.27 adds a `goroutineleak` profile that uses the collector to find goroutines blocked on primitives nothing can ever unblock.

:::caution
Never expose `net/http/pprof` on a public listener. Importing it registers handlers on `http.DefaultServeMux`; serve your API on its own mux and bind pprof to localhost or a debug-only port.
:::

## Common Patterns

- `main` calls `run`. Keep `main` to parsing arguments and setting the exit code, and put the real work in a `run([]string) error`, so the whole program is testable.
- One mux for the API, another for debug. Keep `net/http/pprof` off the public port by serving your API on its own `http.ServeMux` and pprof on a separate localhost listener.
- Set every `http.Server` timeout. `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, and `IdleTimeout` are your defense against a slow client holding a connection open forever.
- Shut down on SIGTERM. `signal.NotifyContext` turns the signal Kubernetes sends into a cancelled context, and `srv.Shutdown(ctx)` drains in-flight requests under a deadline.
- Wrap errors with `%w`, cap request bodies with `MaxBytesReader`. The first keeps `errors.Is` and `errors.As` working up the stack; the second keeps a malicious or buggy client from exhausting memory.

## Hands-On Lab

You build `trackd`: a small HTTP service that validates and stores radar tracks, with table tests, a benchmark, graceful shutdown, a pprof endpoint, a version stamp, and a static `linux/arm64` build. The lab was run with Go 1.25.5 upgrading to 1.27.5 on macOS arm64.

### Step 1: Create the Module

```console
$ mkdir trackd && cd trackd
$ go mod init example.com/trackd
$ mkdir -p internal/track cmd/trackd
```

`go mod init` prints `go: creating new go.mod: module example.com/trackd` and writes a `go` directive matching your toolchain.

### Step 2: The Domain Package

Create `internal/track/track.go`:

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

// Track is one fused radar track.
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

The package shows all three error shapes at once: a sentinel (`ErrNotFound`), a typed error (the `FieldError` struct), and wrapping with `%w` so both survive the trip up the stack.

### Step 3: Table Tests and a Benchmark

Create `internal/track/track_test.go`:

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

Run the tests with the race detector:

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

Subtest names replace spaces with underscores. The failure messages follow the Go convention `Func(args) = got, want want`.

### Step 4: The Server and CLI

Create `cmd/trackd/main.go`:

```go
// Command trackd serves radar tracks over HTTP.
package main

import (
    "context"
    "encoding/json"
    "errors"
    "flag"
    "fmt"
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
        if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&t); err != nil {
            http.Error(w, err.Error(), http.StatusBadRequest)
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
    go func() { _ = http.ListenAndServe(*debugAddr, nil) }()

    ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
    defer stop()

    errc := make(chan error, 1)
    go func() {
        log.Info("listening", "addr", *addr, "version", version)
        errc <- srv.ListenAndServe()
    }()

    select {
    case err := <-errc:
        return err
    case <-ctx.Done():
        log.Info("shutting down")
    }
    shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
    defer cancel()
    return srv.Shutdown(shutdownCtx)
}
```

What a reviewer checks here: `main` only calls `run` and sets the exit code, so `run` is testable; the API mux is separate from `http.DefaultServeMux`, which keeps pprof off the public port; every `http.Server` timeout is set; the request body is capped with `MaxBytesReader`; and SIGTERM, which is what Kubernetes sends, triggers `Shutdown`, which drains in-flight requests.

### Step 5: Run It and Exercise the API

```console
$ go vet ./... && go build -o bin/trackd ./cmd/trackd
$ ./bin/trackd -addr 127.0.0.1:18080 -debug-addr 127.0.0.1:16060 &
$ curl -s -i -X POST localhost:18080/tracks -d '{"id":"T1","lat":1.02,"lon":2.92,"alt_m":1200}' | head -1
$ curl -s localhost:18080/tracks/T1
$ curl -s localhost:18080/tracks/T9
$ curl -s -X POST localhost:18080/tracks -d '{"id":"T2","lat":95}'
$ curl -s -i -X DELETE localhost:18080/tracks/T1 | head -1
$ kill -INT %1
```

Expected output:

```text
HTTP/1.1 201 Created
{"id":"T1","lat":1.02,"lon":2.92,"alt_m":1200}
get "T9": track not found
put track: invalid lat: 95
HTTP/1.1 405 Method Not Allowed
{"time":"...","level":"INFO","msg":"shutting down"}
```

The 405 comes from the method-aware `ServeMux`, which also sets an `Allow` header. The error text shows the wrap chain you built in step 2.

### Step 6: Stamp a Version and Cross-Compile

```console
$ go build -ldflags "-X main.version=v0.1.0" -o bin/trackd ./cmd/trackd
$ ./bin/trackd -version
$ CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath \
  -ldflags "-s -w -X main.version=v0.1.0" -o bin/trackd-linux-arm64 ./cmd/trackd
$ file bin/trackd-linux-arm64
```

Expected output:

```text
v0.1.0
bin/trackd-linux-arm64: ELF 64-bit LSB executable, ARM aarch64, version 1 (SYSV), statically linked, ... stripped
```

`-trimpath` removes your home directory from the binary, the `-s -w` linker flags drop the symbol table and DWARF, and `go version -m bin/trackd-linux-arm64` reads the embedded build info, which is how you audit what shipped. `go tool dist list` prints every supported `GOOS/GOARCH` pair.

### Step 7: Benchmark and Profile

```console
$ go test -run '^$' -bench . -benchmem -cpuprofile cpu.out ./internal/track
$ go tool pprof -top -nodecount=5 cpu.out
```

Expected output, with numbers that vary by machine:

```text
BenchmarkPut-16    76545126    15.46 ns/op    0 B/op    0 allocs/op
      flat  flat%   sum%        cum   cum%
     230ms 21.70% 21.70%     1000ms 94.34%  example.com/trackd/internal/track.(*Store).Put
```

`-run '^$'` skips the unit tests. The `flat` column is time in the function itself; `cum` includes its callees. For a live server, run `go tool pprof -http=:8081 http://127.0.0.1:16060/debug/pprof/profile?seconds=30` and read the flame graph.

### Step 8: Pin Tools and Scan for Vulnerabilities

```console
$ go get -tool golang.org/x/vuln/cmd/govulncheck@latest
$ go tool govulncheck ./...
```

Running this on Go 1.25.5 against the standard library current as of this check finds real, fixed vulnerabilities, for example:

```text
Found in: crypto/x509@go1.26
Fixed in: crypto/x509@go1.26.1
Your code is affected by 26 vulnerabilities from the Go standard library.
```

When a scan reports vulnerabilities from the standard library, the fix is often a toolchain bump, not a code change:

```console
$ go get go@1.27.5
$ go version
$ go tool govulncheck ./...
```

Expected output:

```text
go: upgraded go 1.26.0 => 1.27.5
go version go1.27.5 darwin/arm64
No vulnerabilities found.
```

With `GOTOOLCHAIN=auto` the `go` command downloads the newer toolchain itself, as it just did. In a disconnected build, mirror the toolchain module through your internal proxy or set `GOTOOLCHAIN=local` and install Go explicitly.

## Deploy a Go Service

A Go binary is a single static executable, so both [Docker](/docs/docker/) Compose and plain [Kubernetes](/docs/kubernetes/) manifests apply directly: there is no runtime to install alongside it, only the binary to copy into an image. Helm does not apply here, because Helm packages a Kubernetes application for repeated, parameterized installs, and a programming language is not an application; once you have a real service with its own chart-worthy configuration, [the Helm Field Manual](/docs/helm/) covers packaging it.

### A Minimal Go Service

The standard library's `net/http` is already the common choice for a minimal Go HTTP service; no framework is needed. This one answers a liveness check and a readiness check, the two probes Kubernetes uses to decide whether a pod is alive and whether it should receive traffic:

```go
// Command trackhealth serves liveness and readiness checks over HTTP.
package main

import (
    "log"
    "net/http"
)

func main() {
    mux := http.NewServeMux()
    mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
        w.Write([]byte("ok"))
    })
    mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
        w.Write([]byte("ready"))
    })
    log.Println("listening on :8080")
    log.Fatal(http.ListenAndServe(":8080", mux))
}
```

### Containerize It

A multi-stage Dockerfile compiles the static binary in a full Go image and ships only the binary in a small runtime image. Pin both base images; never use `latest`.

```dockerfile
FROM golang:1.27.5-alpine3.25 AS builder
WORKDIR /build
COPY go.mod .
COPY cmd ./cmd
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o trackhealth ./cmd/trackhealth

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --no-create-home --uid 10001 --user-group trackhealth
COPY --from=builder /build/trackhealth /usr/local/bin/trackhealth
USER 10001
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/trackhealth"]
```

`CGO_ENABLED=0` in the builder stage is what makes the binary fully static, the same flag [Step 6](#step-6-stamp-a-version-and-cross-compile) uses. Because of that, the runtime stage could be `scratch` or a distroless image with no shell at all; this one uses `debian:trixie-slim` with `curl` added so the container's own health check has something to call. The numeric `USER 10001` line is what makes the container run as a non-root, unprivileged user.

### With Docker Compose

```yaml
services:
  trackhealth:
    build: .
    image: trackhealth:0.1.0
    ports:
      - "8080:8080"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://127.0.0.1:8080/healthz"]
      interval: 10s
      timeout: 3s
      retries: 3
    restart: unless-stopped
```

The service holds no state, so no named volume is needed. Build and start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Prove it answers:

```console
$ curl -f http://127.0.0.1:8080/healthz
```

### On Kubernetes With Manifests

A compiled Go service needs nothing beyond a Deployment and a Service: a Namespace to isolate it, resource requests so the scheduler can place it, a readiness probe that gates traffic, a liveness probe that restarts a stuck process, and a non-root security context.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: trackhealth
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: trackhealth
  namespace: trackhealth
spec:
  replicas: 2
  selector:
    matchLabels:
      app: trackhealth
  template:
    metadata:
      labels:
        app: trackhealth
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
      containers:
        - name: trackhealth
          image: registry.example.test/trackhealth:0.1.0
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
  name: trackhealth
  namespace: trackhealth
spec:
  selector:
    app: trackhealth
  ports:
    - port: 8080
      targetPort: 8080
```

Apply it:

```console
$ kubectl apply -f manifests.yaml
```

Confirm both replicas come up:

```console
$ kubectl get pods -n trackhealth
```

Confirm the Deployment reports every replica available:

```console
$ kubectl get deployment -n trackhealth
```

These steps are a lab starting point. Production needs real TLS instead of a bare HTTP port, secrets kept out of the image and the manifest, and `GOMEMLIMIT` set from the pod's real memory limit. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover those.

## When It Breaks

### Memory and Goroutine Count Climb for Days

Symptom: memory and the goroutine count climb steadily over days rather than staying flat. Cause: a goroutine is blocked on a channel nobody reads, often after an early return skipped its cleanup. Check `/debug/pprof/goroutine?debug=2` or, on Go 1.27 and later, the `goroutineleak` profile, and make sure every goroutine has a `ctx.Done()` exit.

### `too many open files`, Connections Stuck in `CLOSE_WAIT`

Symptom: the process hits `too many open files`, or `netstat` shows connections stuck in `CLOSE_WAIT`. Cause: an HTTP response body was not closed or not fully drained. Fix: `defer resp.Body.Close()` right after the error check on every call that returns a response.

### `fatal error: concurrent map writes`

Symptom: the process crashes with `fatal error: concurrent map writes`. Cause: a map is shared across goroutines with no lock. Fix: guard it with `sync.Mutex` or `sync.RWMutex`, or use `sync.Map`, and run your tests with `-race` so this surfaces before production does.

### HTTP Client Hangs Forever

Symptom: an outbound HTTP call never returns. Cause: `http.DefaultClient` has no timeout. Fix: use `http.Client{Timeout: ...}` or a per-request `context.WithTimeout`.

### Pod Throttled, Latency Spikes Under Load

Symptom: a pod with a CPU limit shows latency spikes under load even though it is not near its memory limit. Cause: `GOMAXPROCS` is set above the container's CPU limit on a binary built before Go 1.25, which did not read the cgroup limit by default. Fix: rebuild with Go 1.25 or later, or set `GOMAXPROCS` explicitly to the CPU limit.

### OOMKilled With a Heap Below the Limit

Symptom: the kernel OOM-kills the container even though the reported heap size is below the memory limit. Cause: the garbage collector's target overshoots the container's memory limit before it decides to run another cycle. Fix: set `GOMEMLIMIT` to roughly 90 percent of the pod's memory limit.

### `err != nil` Is True but the Error Prints as Nil

Symptom: `err != nil` is true, but printing the error shows `<nil>`. Cause: a typed nil pointer was returned as the `error` interface. The interface value carries a type even though the pointer inside it is nil, so the interface itself is not nil. Fix: return a literal `nil`, never a typed nil variable, from any function returning `error`.

### `missing go.sum entry` in CI

Symptom: CI fails with `missing go.sum entry for module ...`. Cause: `go.mod` was edited, or a dependency was added, without running `go mod tidy`. Fix: run `go mod tidy` locally and commit both `go.mod` and `go.sum`.

### Binary Fails on Alpine With `no such file or directory`

Symptom: a binary that runs fine on your workstation fails on Alpine with `no such file or directory`, even though the file is clearly present. Cause: the binary was built with cgo enabled and linked against glibc, which Alpine's musl-based image does not provide. Fix: build with `CGO_ENABLED=0` unless you have a specific reason to need cgo.

## Bridge From Your Experience

- Long-running network daemons are exactly the long-lived shape this manual builds toward: `signal.NotifyContext` at the top, `ctx` threaded to every loop, and `Shutdown` with a deadline.
- Binary protocol decoding is where table tests shine. Each row is a captured frame and its expected decoded value; add a `FuzzXxx` target so a malformed frame cannot panic the parser.
- Small edge devices and disconnected sites: `CGO_ENABLED=0 GOOS=linux GOARCH=arm64` produces one static file you copy to the device or pack into a [Zarf](/docs/zarf/) package. Pair it with `go mod vendor` or an internal `GOPROXY` so builds never reach the internet.
- Kubernetes on bare metal: controller-runtime, client-go, and the kubelet all follow the same context-first, error-wrapping style, so reading upstream code gets easier as you adopt it.
- Declarative convergence: a reconcile loop is `for { select { case <-ctx.Done(): return; case <-ticker.C: converge(ctx) } }`, the same idea as a configuration-management agent run, but in-process.

## Quick Reference

| Command or term | What it does |
| --- | --- |
| `go mod init example.com/x` | Create a module |
| `go mod tidy` | Add missing and drop unused requirements |
| `go get pkg@v1.2.3`, `go get go@1.27.5` | Change a dependency or the language version |
| `go get -tool pkg`, `go tool name` | Pin and run a developer tool (1.24+) |
| `go mod vendor` | Copy dependencies into `vendor/` for disconnected builds |
| `go vet ./...` | Static checks (printf, copylocks, waitgroup, hostport) |
| `go test -race -run 'TestX/case' ./...` | Race-checked tests, one subtest |
| `go test -bench . -benchmem -cpuprofile cpu.out` | Benchmark with allocations and a profile |
| `go tool pprof -top cpu.out`, `go tool pprof -http=:8081` | Read a profile as text or in the browser |
| `CGO_ENABLED=0 GOOS=linux GOARCH=arm64` | Static cross-compile for a small edge device |
| `go build -trimpath -ldflags "-s -w"` | Reproducible, smaller, version-stamped binary |
| `go version -m ./bin` | Show module and build info embedded in a binary |
| `GOMEMLIMIT`, `GOGC`, `GODEBUG=gctrace=1` | Memory ceiling, GC pacing, GC trace |
| `%w`, `errors.Is`, `errors.As`, `errors.AsType` | Wrap and inspect errors |
| `signal.NotifyContext`, `srv.Shutdown(ctx)` | Graceful shutdown on SIGTERM |
| `docker build -t <image> .`, `docker compose up -d` | Build the image, start the service |
| `kubectl apply -f manifests.yaml` | Apply the Deployment and Service |

## Sources

- [Effective Go](https://go.dev/doc/effective_go): the canonical guide to idiomatic Go.
- [Go Code Review Comments](https://go.dev/wiki/CodeReviewComments): the checklist of common review feedback.
- [Go Modules Reference](https://go.dev/ref/mod): the authoritative rules for go.mod, Minimal Version Selection, proxies, checksums, and vendoring.
- [Go 1.27 Release Notes](https://go.dev/doc/go1.27): the goroutine-leak profile and other current changes; current patch and release date.
- [Go 1.25 Release Notes](https://go.dev/doc/go1.25): container-aware `GOMAXPROCS`, `WaitGroup.Go`, and `testing/synctest`.
- [Error handling and Go](https://go.dev/blog/go1.13-errors): the design behind `%w`, `errors.Is`, and `errors.As`.
- [Go Concurrency Patterns: Pipelines and cancellation](https://go.dev/blog/pipelines): the fan-out, fan-in, and cancellation patterns.
- [Table-driven tests](https://go.dev/wiki/TableDrivenTests): the table-test idiom with examples.
- [Diagnostics](https://go.dev/doc/diagnostics): profiling, tracing, and debugging tools in one place.
- [Go Vulnerability Management](https://go.dev/doc/security/vuln/): `govulncheck` and the Go vulnerability database.
- [Go Release History](https://go.dev/doc/devel/release): supported release lines and current patch versions for each.
- [Official Go Docker image](https://hub.docker.com/_/golang): base image variants and tags, including the Alpine builder tag used in the deploy section.
- [Kubernetes liveness, readiness, and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): probe semantics and configuration fields.
