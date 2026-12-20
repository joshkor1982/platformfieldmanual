---
title: "Rust Field Manual"
description: "Ownership, borrowing, traits, and async with Tokio, through hands-on labs and a Zenoh codebase tour, to writing Rust a reviewer approves and deploying it."
sidebar:
  label: "Rust"
  order: 112
---

Download the [Rust PDF](/field-manuals/rust.pdf) for offline use, the [EPUB](/field-manuals/epub/rust.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#rust-field-manual).

## About This Manual

This manual is for an engineer who already ships code in another language, Go most of all, and wants to read Rust fluently and write it to a reviewer's standard; it is not a first programming course. It explains ownership, types, traits and async with Tokio, then has you build `trackrelay`, a small async TCP service, on one laptop, tour a production Rust codebase ([Zenoh](/docs/zenoh/), a pub/sub protocol and runtime), and deploy and build it offline. You need a shell and an internet connection for the first install. [The Go Field Manual](/docs/go/) covers the language this manual compares against most, and [the Docker Field Manual](/docs/docker/) and [the Kubernetes Field Manual](/docs/kubernetes/) cover the tools the deploy section builds on. To set up a machine, go to [The Toolchain](#the-toolchain). To fix a compiler error, go to [Failure Modes and Fixes](#failure-modes-and-fixes). To ship a service, go to [Deploy a Rust Service](#deploy-a-rust-service).

It was written against **Rust 1.100.1** (released 2026-11-27), the current stable release, and the **Rust 2024** edition, stabilized in Rust 1.85.0 and still the newest edition. The async examples use **Tokio 1.54.2**, the Zenoh tour and lab use **Zenoh 1.10.2**, and the deploy section uses **Axum 0.8.9**. The labs were run with Rust 1.96.0 on macOS arm64; Rust's compatibility guarantee means edition 2024 code written and tested there also builds unchanged on the current stable release. Every version here was checked against the official Rust release notes, crates.io, and the Zenoh project on 2026-12-12.

## Purpose and Scope

Rust is a compiled language for programs that must be fast and must not crash or corrupt memory: network services, command-line tools, embedded and edge software. Its compiler checks rules about memory and threads that other languages check at run time or not at all. A new Rust programmer spends a lot of time reading compiler errors. Each error is a bug that the compiler stopped before it reached production. Three ideas carry most of the language.

First, every value has one owner, and the compiler knows where that owner's scope ends. At that point the value is dropped: its destructor (cleanup code) runs, and its memory, file handles, and locks are released. There is no garbage collector (a run-time component that finds and frees unused memory), so there is no collection pause, and the release point is visible in the code.

Second, you either own a value or you borrow it, never both. A borrow is a reference with a lifetime that the compiler tracks. The rule "many readers or one writer, never both at once" is checked at build time. That rule is where Rust's freedom from data races comes from. A data race is two threads touching the same memory at once with at least one of them writing.

Third, the type system carries the states your program can be in. An enum models a closed set of variants, `Option` replaces null, and `Result` replaces Go's `(value, error)` pair. A `match` over them must handle every variant, so a new state breaks every place that forgot to handle it. You find out at compile time, not in production.

If you think in Go, compare it this way. Go's race detector and your code review catch some bugs at run time or at review time. Rust moves those checks into the compiler. The cost is a longer build and stricter rules before your code compiles.

## The Toolchain

Every Rust task starts with two tools. `rustup` installs and updates Rust and manages cross-compilation targets. `cargo` is the build tool, package manager, and test runner in one. You spend almost all of your time in `cargo`.

### Install Rust With Rustup

The official installer downloads `rustup`, which then installs the current stable `rustc` compiler, `cargo`, the standard library, and the `rustfmt` formatter and `clippy` linter. Run the installer from the official site and accept the default options:

```console
$ curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

The tools land in `~/.cargo/bin`. Open a new shell so that directory is on your `PATH`, then confirm the compiler answers:

```console
$ rustc --version
```

Confirm Cargo answers too:

```console
$ cargo --version
```

Rust uses the system C linker to produce the final binary. On macOS, install the Xcode command-line tools if you do not have them:

```console
$ xcode-select --install
```

On Debian or Ubuntu, install the C compiler and linker package:

```console
$ sudo apt-get install build-essential
```

Update every installed toolchain to the newest release:

```console
$ rustup update
```

A target triple names the CPU, vendor, operating system, and C library a binary is built for, for example `aarch64-unknown-linux-gnu` for 64-bit ARM Linux. Add the standard library for another target before you cross-compile to it:

```console
$ rustup target add aarch64-unknown-linux-gnu
```

Cross-compiling to another target also needs a linker for that target. For containers, building inside a matching image, as [Containerize It](#containerize-it) does, avoids that setup.

### Crates, Packages, and Dependencies

A crate is one compilation unit, either a library (`lib.rs`) or a binary (`main.rs`). A package is a `Cargo.toml` manifest with one or more crates. A workspace is several packages that share one `Cargo.lock` and one `target/` directory; large Rust projects such as Zenoh are a single workspace. A module (`mod track;`) organizes items inside a crate. Items are private until you mark them `pub`, or `pub(crate)` for items visible only inside the crate.

Create a package with a binary crate. Lab 1 runs these steps for a real project:

```console
$ cargo new <project>
```

From inside the package directory, add a dependency from crates.io, the public crate registry, and turn on one of its features:

```console
$ cargo add <crate> --features <feature>
```

Dependencies follow SemVer (Semantic Versioning, `MAJOR.MINOR.PATCH`). From 1.0 on, a major bump marks an incompatible API change. Before 1.0, Cargo's default requirement keeps the leftmost nonzero component fixed: `0.8.9` allows later 0.8 releases but not 0.9, and `0.0.3` allows nothing newer. Compatibility is a convention package authors follow, not a proof that behavior is unchanged, so test every dependency update. Cargo's resolver picks the newest compatible version and records the exact choice in `Cargo.lock`. That is the opposite of Go's Minimal Version Selection, which picks the oldest version that satisfies the graph. Commit `Cargo.lock` for binaries so a rebuild is reproducible.

A feature is a named compile-time switch, declared under `[features]`, that turns on optional code and dependencies. Features must be additive, because Cargo unifies them across the whole dependency graph: if two crates ask for different features of the same dependency, both are enabled. A feature that removed or changed behavior would break the other crate without warning. To see which features pulled in which crates, print the graph:

```console
$ cargo tree -e features
```

An edition (2015, 2018, 2021, 2024) is an opt-in language revision, set per crate in `Cargo.toml`. Crates of different editions link together freely.

### The Inner Loop

Rust compiles slower than Go for two reasons. It monomorphizes generics, which means it writes a separate copy of each generic function for every concrete type that uses it. Then it hands all of that code to LLVM, the compiler back end that optimizes and generates machine code. While you write code, use the fast checks below and build a binary only when you need one.

Check that the code compiles without building a binary:

```console
$ cargo check
```

`cargo check` runs the full type and borrow check and stops before code generation, so it is the fastest way to answer "does this compile." Use `cargo build`, or `cargo build --release` for an optimized binary, only when you need to run the result.

Format the code with `rustfmt`:

```console
$ cargo fmt
```

`clippy` is the Rust linter: it flags code that compiles but is likely wrong or unidiomatic. Run it on all targets, including tests and examples, with warnings promoted to errors. CI (continuous integration, the automated checks that run on every pull request) usually runs exactly this:

```console
$ cargo clippy --all-targets -- -D warnings
```

Run the unit tests, integration tests, and documentation examples:

```console
$ cargo test
```

Run only the code examples inside documentation comments:

```console
$ cargo test --doc
```

:::note
A shared `target/` directory and `cargo check` save the most build time. On a small edge board, a cold `cargo build --release` of a networking stack can take minutes. Plan for it.
:::

### Pin the Toolchain a Project Uses

A project that must build the same way on every machine pins its Rust version. The usual way is a `rust-toolchain.toml` file in the repository root; `rustup` reads it and installs and uses that version whenever you run `cargo` inside the project. This file pins one release and the two components CI needs:

```toml
[toolchain]
channel = "1.100.1"
components = ["clippy", "rustfmt"]
```

Show which toolchain is active in the current directory, and why: the output names the override file or the default it came from:

```console
$ rustup show
```

Install one exact release alongside the others, for example to reproduce what CI runs:

```console
$ rustup toolchain install 1.100.1
```

Run any `cargo` command with a specific installed toolchain for that one command. The `+<toolchain>` must come right after `cargo`:

```console
$ cargo +1.100.1 build --locked
```

Add the linter and formatter to a toolchain that was installed without them, such as one installed with the `minimal` profile:

```console
$ rustup component add clippy rustfmt
```

List the cross-compilation targets installed for the active toolchain:

```console
$ rustup target list --installed
```

Build a release binary for a target you added with `rustup target add`. The result lands in `target/<triple>/release/`, not `target/release/`:

```console
$ cargo build --release --target aarch64-unknown-linux-gnu
```

### Run the Same Checks CI Runs

A change that passes your quick local loop can still fail CI, because CI checks the whole workspace and refuses to touch `Cargo.lock`. Run the same commands before you push. `--locked` makes Cargo fail instead of quietly updating `Cargo.lock` when the lock file does not match `Cargo.toml`, which is what a CI build would see.

Check formatting for every package in the workspace without changing any file. It exits non-zero and prints the differences when something is unformatted:

```console
$ cargo fmt --all -- --check
```

Lint every package and target in the workspace, with warnings as errors:

```console
$ cargo clippy --workspace --all-targets --locked -- -D warnings
```

Build every package in the workspace:

```console
$ cargo build --workspace --locked
```

Run every package's tests:

```console
$ cargo test --workspace --locked
```

Print a report of how long each crate took to compile, as an HTML file under `target/cargo-timings/`. Use it when a build is slow and you want to know which crate to blame:

```console
$ cargo build --release --timings
```

### Run Only the Tests You Need

A full workspace test run can take minutes. While you work on one piece, narrow the run. Arguments before `--` go to Cargo and choose what to build; arguments after `--` go to the test binary and choose what to run.

Run the tests of one package in the workspace:

```console
$ cargo test --locked -p <package>
```

Run only the tests whose names contain a string. The filter matches anywhere in the full test path, such as `parser::tests::rejects_empty_line`:

```console
$ cargo test --locked -p <package> rejects_empty
```

Run one integration test file, `tests/<name>.rs`:

```console
$ cargo test --locked -p <package> --test <name>
```

Run only the unit tests inside the package's library:

```console
$ cargo test --locked -p <package> --lib
```

Skip a test that needs something your machine lacks, such as a network service, and run the rest:

```console
$ cargo test --locked -- --skip <test-name>
```

Show what the tests print. By default the test harness captures standard output and shows it only for failing tests:

```console
$ cargo test --locked -p <package> <test-name> -- --nocapture
```

Print one character per test instead of one line, so a large suite fits on the screen and failures stand out:

```console
$ cargo test --locked -q
```

Build into a separate target directory, so a test run does not invalidate the build cache of another checkout or an editor that is compiling the same project:

```console
$ CARGO_TARGET_DIR=/tmp/<project>-target cargo test --locked
```

### Find Why a Crate Is in the Build

A security advisory, a license question or a slow build often comes down to one crate you never added yourself. `cargo tree` shows the dependency graph, and `-i` (invert) turns it around so you see every path that leads to one crate.

Show every crate that depends on a given crate, directly or through others:

```console
$ cargo tree -i <crate>
```

Show only the first level, the crates that depend on it directly:

```console
$ cargo tree -i <crate> --depth 1
```

By default `cargo tree` shows only dependencies for the machine you are on. Include every platform, so a crate that only a Linux or Windows build pulls in still shows up:

```console
$ cargo tree --locked --target all -i <crate>
```

Show which features of a crate are turned on, and which dependency turned each one on:

```console
$ cargo tree --locked --target all -e features -i <crate>
```

List crates that appear in more than one version. Each duplicate adds compile time and binary size:

```console
$ cargo tree -d
```

## Ownership, Borrowing, and Lifetimes

Ownership is the idea from [Purpose and Scope](#purpose-and-scope) that the rest of the language builds on. This section shows the three rules in code and the compiler error each one produces when you break it.

### Moves and Copies

Assigning or passing a value that is not `Copy` moves it: the old name becomes unusable, which is how Rust guarantees one owner.

```rust
fn consume(v: Vec<String>) -> usize { v.len() }

let ids = vec![String::from("T1")];
let n = consume(ids);
println!("{}", ids.len());
```

`ids` is moved into `consume`, so ownership transfers with it. The next line, `println!("{}", ids.len())`, fails to compile with `error[E0382]: borrow of moved value: ids`.

Small plain values (`i32`, `f64`, `bool`, `char`, and structs you mark `#[derive(Copy, Clone)]`) are `Copy`, so assignment duplicates them instead of moving them. Everything else moves unless you call `.clone()` on purpose. A clone makes type-specific duplication explicit, but its cost depends on the type: cloning an `Arc` only increments a counter, while cloning a large `Vec` allocates and copies. `Copy` values, including large arrays, are duplicated implicitly, and a move can also copy bytes unless the compiler optimizes it away. Review ownership, and profile real copy and allocation costs.

### Borrowing

Instead of moving a value, you lend a reference to it. A shared borrow `&T` is read-only, and any number can exist at once. An exclusive borrow `&mut T` allows writes, and while it exists no other reference to that value may exist. That is `sync.RWMutex` semantics, checked by the compiler at no run-time cost.

```rust
let mut tracks = vec![1, 2, 3];
let first = &tracks[0];
tracks.push(4);
println!("{first}");
```

`first` is a shared borrow of the first element. The call `tracks.push(4)` fails with `error[E0502]: cannot borrow tracks as mutable`, because `push` may reallocate the vector and leave `first` pointing at freed memory.

Go handles the same situation differently. A Go pointer into a slice stays valid after `append` allocates a new backing array, but it points at the old array, so later writes through the new slice do not reach it. That aliasing compiles without error and can produce silently diverging data. Rust rejects holding the reference across a push that may reallocate, with a `help:` line that points at the fix.

### Lifetimes

A lifetime is the region of code over which a reference stays valid. The compiler infers nearly all of them. You write one by hand only when a function returns a reference and the compiler cannot tell which input it borrowed from:

```rust
fn longest<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.len() > b.len() { a } else { b }
}
```

Without the `'a` annotation, the compiler reports `error[E0106]: missing lifetime specifier` and explains that the return type contains a borrowed value with no stated source. The special lifetime `'static` means "valid for the whole program." It applies to string literals and to owned data with no borrowed parts. A `tokio::spawn` task must be `'static`, which is why you `move` owned data into it instead of borrowing a local variable.

:::tip
When you get many lifetime errors, return an owned value instead (`String` instead of `&str`, a clone instead of a reference). Get the code correct first, then remove clones where a profile shows they cost something.
:::

## Types: Enums, Option, Result, and Matching

Enums are how Rust code models data that can take one of several shapes, such as the message types of a wire protocol. A Rust enum is a tagged union: each variant can carry its own data, and a `match` over the enum must cover every variant.

```rust
enum Frame {
    Plot { range_m: f64, azimuth_deg: f64 },
    Track { id: u32, lat: f64, lon: f64 },
    Status(String),
    Heartbeat,
}

fn describe(f: &Frame) -> String {
    match f {
        Frame::Plot { range_m, .. } if *range_m > 50_000.0 => "far plot".into(),
        Frame::Plot { .. } => "plot".into(),
        Frame::Track { id, .. } => format!("track {id}"),
        Frame::Status(s) => format!("status: {s}"),
        Frame::Heartbeat => "hb".into(),
    }
}
```

Add a variant to `Frame`, and every `match` that does not handle it fails to compile. For wire formats, this is the most useful property of the type system: when the protocol gains a message type, the compiler lists each decode site you must update.

Two enums from the standard library replace Go's `nil` and `(T, error)`:

- `Option<T>` is `Some(T)` or `None`. There is no null pointer in safe Rust.
- `Result<T, E>` is `Ok(T)` or `Err(E)`.

Three short forms extract a value without a full `match`:

- `if let Some(x) = opt { ... }` handles one case.
- `let Some(x) = opt else { return; };` (the let-else form) exits early when the value is missing.
- `while let Some(msg) = rx.recv().await { ... }` loops until a channel closes.

## Errors

Rust has no exceptions. A function that can fail returns `Result<T, E>`, and the caller must deal with the `Err` case. The `?` operator returns early with the error, converting it through the `From` trait on the way out. It is Go's `if err != nil { return err }` in one character, with the type conversion done for you.

Library code and application code usually handle errors differently. Both styles use a third-party crate:

- Library code defines a precise error enum, usually with the `thiserror` crate's `#[derive(Error)]`, so callers can `match` on variants. That is the equivalent of a typed error you reach with `errors.As`. Lab 2 builds one.
- Application code often uses the `anyhow` crate's `anyhow::Result` and attaches context to build a chain of readable messages, the equivalent of `fmt.Errorf("...: %w", err)`.

This application function adds the file path to any read error before passing it up:

```rust
use anyhow::Context;

fn load_config(path: &str) -> anyhow::Result<String> {
    std::fs::read_to_string(path).with_context(|| format!("reading config {path}"))
}
```

If the file is missing, the printed error chain now starts with `reading config <path>` and ends with the operating system's cause, such as `No such file or directory (os error 2)`. Without the context, the reader sees only the cause and no file name.

`panic!`, `.unwrap()`, and `.expect("why")` stop the current thread. Use them only for real bugs and in tests. A reviewer flags `.unwrap()` on a fallible I/O or parse path in production code, because it turns a recoverable error into a crash.

## Traits and Generics

Traits are how Rust code shares behavior between types. A trait is a set of methods a type can implement, like a Go interface, with three differences:

- You implement it explicitly (`impl Display for Track`).
- A trait can carry default methods, associated types, and constants.
- The compiler checks that you implemented every required method.

Generics use traits as bounds. This function accepts a slice of any type that implements `Display`:

```rust
fn log_all<T: std::fmt::Display>(items: &[T]) {
    for i in items { println!("{i}"); }
}
```

Generic code is monomorphized, as [The Inner Loop](#the-inner-loop) describes, so a generic call has no dispatch cost and inlines like hand-written code. When you want Go-style run-time polymorphism, where one collection holds mixed types, use a trait object: `Box<dyn Trait>` or `&dyn Trait`. A trait object calls methods through a vtable, a table of function pointers looked up at run time, which costs one extra indirection per call.

You meet these traits constantly: `Debug`, `Display`, `Clone`, `Copy`, `PartialEq`, `Default`, `From` and `Into`, `FromStr`, `Iterator`, and `Drop`. Two more mark thread safety: `Send` (ownership can move to another thread) and `Sync` (a shared reference can be used from several threads at once).

## Smart Pointers and Shared State

Ownership gives each value one owner, so sharing data between tasks or threads needs a type built for it. A smart pointer is a type that owns heap data and adds behavior, such as counting how many owners share it. For shared mutable state, the standard recipe is a lock inside a reference-counted pointer. The table maps the common types to their Go analog.

| Type | Go analogy | When you reach for it |
| --- | --- | --- |
| `Box<T>` | A pointer to a heap value | One owner, heap allocation, recursive types, trait objects |
| `Rc<T>` | None | Shared ownership on a single thread |
| `Arc<T>` | A pointer shared by goroutines | Shared ownership across threads, atomic reference count |
| `Mutex<T>`, `RwLock<T>` | `sync.Mutex`, `sync.RWMutex` | The lock owns the data; you cannot touch it without locking |
| `mpsc`, `broadcast`, `watch` channels | `chan T` | Message passing between tasks |

`Arc<Mutex<T>>` is the standard shared-state pattern. The difference from Go is that forgetting to lock is a compile error, not a data race. The data lives inside the lock, and the only way to reach it is through the guard that `lock()` returns. The guard releases the lock when it is dropped at the end of its scope.

## Async With Tokio

Network services spend most of their time waiting on sockets. Async code lets one thread serve thousands of waiting connections. Rust's standard library defines the async building blocks, but it does not include a runtime to execute them. Tokio is the runtime most services use, and the one this manual uses.

### The Model

An `async fn` compiles into a state machine that implements the `Future` trait. A future is a value that represents work that finishes later. Futures are lazy: nothing runs until something awaits or spawns them. The Tokio runtime polls futures on a pool of worker threads. A future that cannot make progress returns `Pending`, and Tokio sets it aside until its socket is ready or its timer fires. Tokio learns that a socket is ready from the operating system (through epoll on Linux, kqueue on the BSDs and macOS).

One rule separates working async Rust from a stalled service. Tokio schedules tasks cooperatively: a task gives up its worker thread only when it yields, normally by returning `Pending` from a poll. An `.await` on a future that is already ready completes at once without yielding, so a loop full of awaits can still hold the thread. Tokio adds cooperative yield points, a per-task budget, to its own participating operations such as socket reads and channel receives. A tight CPU loop or a blocking call (`std::thread::sleep`, synchronous file or DNS I/O, a heavy parse) keeps the worker thread busy, and every task queued on that thread waits. Goroutines, by contrast, are preemptively scheduled on growable stacks, so Go tolerates blocking that Tokio does not. Move unavoidable blocking or CPU-heavy work to `tokio::task::spawn_blocking` or a dedicated thread, and add an explicit `tokio::task::yield_now().await` to a long loop whose awaits may all complete immediately.

### The Pieces You Use Daily

- `tokio::spawn` runs a future as an independent task. It requires `Future + Send + 'static`: owned data, and nothing that is not `Send` held across an `.await`.
- `tokio::select!` waits on several futures, runs the branch of the first one to finish, and drops the others. It is Go's `select` for futures.
- Channels mirror Go's: `mpsc` (many senders, one receiver, bounded for back-pressure), `oneshot` (a single reply), `broadcast` (fan-out), and `watch` (latest value only). Back-pressure means a full channel makes senders wait, which slows producers to the speed of the consumer.
- Graceful shutdown uses `tokio::signal::ctrl_c()`, a `tokio_util::sync::CancellationToken` cloned into every task (the equivalent of `context.Context` cancellation), and a `JoinSet` or `TaskTracker` to wait for tasks to finish.
- `tokio::sync::Mutex` is for a lock held across an `.await`. When the lock is not held across an await, `std::sync::Mutex` is faster.

:::caution
`tokio::select!` cancels the losing branches by dropping their futures. If a losing branch was partway through a multi-step operation, that work is lost. Use only cancellation-safe operations inside `select!`, or move the work into a spawned task that `select!` only signals. The Tokio API reference marks each method's cancellation safety.
:::

## Common Patterns

The pieces above combine into a few patterns that reviewers expect to see. Each one avoids a class of bug the earlier sections describe.

- **One owner, many senders.** Give exactly one task ownership of a map or file, and feed it over a bounded `mpsc` channel from every producer. No lock is needed because only one task touches the data. The channel closes when every sender clone is dropped, which is how the owner learns to stop, the same as closing a Go channel. Lab 3 uses this pattern.
- **Typed errors at the library edge, context at the application edge.** Define a `thiserror` enum for a parser or a client, and let the binary that drives it collect those errors with `anyhow` and `.context()`.
- **Make illegal states unrepresentable.** Reach for an enum before a struct full of `Option` fields and booleans. If a combination cannot occur, do not give the type a way to express it.
- **Borrow for the call, own for the store.** Accept `&str` and `&[T]` in function signatures so callers do not need to allocate, and store owned `String` and `Vec<T>` in your structs so the data outlives the call.
- **Scope a guard before an await.** Hold a `std::sync::MutexGuard` only inside a block that ends before the next `.await`. Otherwise the future stops being `Send` and `tokio::spawn` rejects it.

## Hands-On Labs

The labs turn the sections above into a working program. You build `trackrelay`: a Tokio TCP server that accepts line-based `id,lat,lon` tracks from many clients, parses them with a typed error enum, sends them through an `mpsc` channel to one store task, and shuts down cleanly on Ctrl-C. Then you publish and subscribe tracks with the Zenoh crate. You need the toolchain from [Install Rust With Rustup](#install-rust-with-rustup), network access to crates.io, and `nc` (netcat) for Lab 5.

The labs were run with Rust 1.96.0, Tokio 1.54.2, tokio-util 0.7.20, thiserror 2.0.21, and zenoh 1.10.2. `cargo add` resolves the newest compatible version of each at the time you run it, so your versions may be newer.

### Lab 1: Create the Project

Create the package:

```console
$ cargo new trackrelay
```

Move into it:

```console
$ cd trackrelay
```

Add Tokio with all of its features:

```console
$ cargo add tokio --features full
```

Add `tokio-util` for the cancellation token and `thiserror` for the error enum:

```console
$ cargo add tokio-util thiserror
```

Read the manifest:

```console
$ cat Cargo.toml
```

The manifest ends with:

```toml
edition = "2024"

[dependencies]
thiserror = "2.0.21"
tokio = { version = "1.54.2", features = ["full"] }
tokio-util = "0.7.20"
```

### Lab 2: A Parser With a Typed Error

The parser turns one text line into a `Track` or a `ParseError` that says exactly what was wrong. Create `src/track.rs`:

```rust
use std::fmt;
use std::str::FromStr;

#[derive(Debug, Clone, PartialEq)]
pub struct Track {
    pub id: String,
    pub lat: f64,
    pub lon: f64,
}

#[derive(Debug, thiserror::Error, PartialEq)]
pub enum ParseError {
    #[error("expected 3 fields, got {0}")]
    FieldCount(usize),
    #[error("field {field}: {source}")]
    BadNumber {
        field: &'static str,
        #[source]
        source: std::num::ParseFloatError,
    },
    #[error("{field} out of range: {value}")]
    OutOfRange { field: &'static str, value: f64 },
}

impl FromStr for Track {
    type Err = ParseError;

    fn from_str(line: &str) -> Result<Self, Self::Err> {
        let parts: Vec<&str> = line.trim().split(',').collect();
        let [id, lat, lon] = parts.as_slice() else {
            return Err(ParseError::FieldCount(parts.len()));
        };
        let lat: f64 = lat.parse().map_err(|source| ParseError::BadNumber {
            field: "lat",
            source,
        })?;
        let lon: f64 = lon.parse().map_err(|source| ParseError::BadNumber {
            field: "lon",
            source,
        })?;
        if !(-90.0..=90.0).contains(&lat) {
            return Err(ParseError::OutOfRange {
                field: "lat",
                value: lat,
            });
        }
        if !(-180.0..=180.0).contains(&lon) {
            return Err(ParseError::OutOfRange {
                field: "lon",
                value: lon,
            });
        }
        Ok(Track {
            id: id.to_string(),
            lat,
            lon,
        })
    }
}

impl fmt::Display for Track {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} @ {:.4},{:.4}", self.id, self.lat, self.lon)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_good_line() {
        let t: Track = "T1,1.02,2.92".parse().unwrap();
        assert_eq!(t.id, "T1");
    }

    #[test]
    fn rejects_bad_lines() {
        let cases = [
            ("T1,1.02", "expected 3 fields, got 2"),
            ("T1,abc,2.92", "field lat: invalid float literal"),
            ("T1,95,2.92", "lat out of range: 95"),
        ];
        for (input, want) in cases {
            let err = input.parse::<Track>().unwrap_err();
            assert_eq!(err.to_string(), want, "input {input:?}");
        }
    }
}
```

The slice pattern `[id, lat, lon]` checks the length and destructures in one line; the let-else arm runs when the line does not hold exactly three fields. Each `?` after a `.parse()` call returns early on a parse failure. The closure passed to `.map_err` first converts the standard library's float-parsing error into a `ParseError` variant.

Read it with Go eyes: `ParseError` is a typed error with three variants you can match on, `?` is the early return, and the test loop is a table test. The `.unwrap()` calls are in tests only, where a panic is the correct way to fail.

### Lab 3: The Async Server

The server accepts connections, parses each line with the Lab 2 parser, and sends good tracks to one store task. Replace `src/main.rs`:

```rust
mod track;

use std::collections::HashMap;

use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use track::Track;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let addr = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "127.0.0.1:7070".into());
    let listener = TcpListener::bind(&addr).await?;
    println!("listening on {addr}");

    let token = CancellationToken::new();
    let (tx, rx) = mpsc::channel::<Track>(1024);
    let store = tokio::spawn(store_task(rx));

    loop {
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {
                println!("shutting down");
                token.cancel();
                break;
            }
            accepted = listener.accept() => {
                let (stream, peer) = accepted?;
                let tx = tx.clone();
                let token = token.child_token();
                tokio::spawn(async move {
                    if let Err(e) = handle(stream, tx, token).await {
                        eprintln!("{peer}: {e}");
                    }
                });
            }
        }
    }

    drop(tx);
    let tracks = store.await?;
    println!("final track count: {}", tracks.len());
    Ok(())
}

async fn handle(
    stream: TcpStream,
    tx: mpsc::Sender<Track>,
    token: CancellationToken,
) -> std::io::Result<()> {
    let mut lines = BufReader::new(stream).lines();
    loop {
        tokio::select! {
            _ = token.cancelled() => return Ok(()),
            line = lines.next_line() => {
                let Some(line) = line? else { return Ok(()) };
                match line.parse::<Track>() {
                    Ok(t) => {
                        if tx.send(t).await.is_err() {
                            return Ok(());
                        }
                    }
                    Err(e) => eprintln!("rejected {line:?}: {e}"),
                }
            }
        }
    }
}

async fn store_task(mut rx: mpsc::Receiver<Track>) -> HashMap<String, Track> {
    let mut tracks = HashMap::new();
    while let Some(t) = rx.recv().await {
        println!("track {t}");
        tracks.insert(t.id.clone(), t);
    }
    tracks
}
```

The bounded channel of 1024 is the back-pressure boundary: when it fills, connection tasks wait on `send().await` instead of queueing more tracks. That bounds the queue only. The lab still spawns a task for every connection, reads lines of any length, and keeps every distinct track ID in the map, so process memory is not bounded. A service that faces untrusted clients also needs a connection limit (for example a `tokio::sync::Semaphore`), a maximum line length (for example `tokio_util::codec::LinesCodec::new_with_max_length`, behind tokio-util's `codec` feature), and a cap or eviction policy for retained tracks. The accept loop selects between a shutdown signal and a new connection, and Ctrl-C cancels the token and breaks the loop. Dropping the last original sender, `drop(tx)`, lets `store_task` finish once every connection has drained, because its receive loop ends only when every sender clone is gone. Because one task owns the map, no lock is needed.

The design follows the Go pattern on purpose: one owner of the map, many producers over a bounded channel, and a cancellation token in place of `ctx`. The figure shows how a track moves from a client to the store task, and how Ctrl-C winds the server down.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/rust-light.svg" alt="The Lab 3 Tokio server. 1: clients connect over TCP to port 7070. 2: the accept loop in the main task spawns one handle task per connection, each holding its own clone of the channel sender. 3: each handle task parses lines and sends good tracks into one bounded mpsc channel of 1024; a bad line is printed to stderr and never sent. 4: the store task is the only owner of the HashMap and receives tracks from the channel, so the map needs no lock. When the channel is full, senders wait instead of growing memory. Ctrl-C cancels a CancellationToken that stops every handle task; once every sender clone is dropped, the store task's receive loop ends and it returns the map." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/rust-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Every connection task holds its own sender, but only store_task touches the map, so no lock is needed. The bounded channel is where back-pressure happens, and the store finishes only after the last sender is dropped.</figcaption>
</figure>

### Lab 4: Check, Lint, and Test

Run the same three gates CI runs. Format the code first:

```console
$ cargo fmt
```

Lint with warnings as errors. No output means no findings:

```console
$ cargo clippy --all-targets -- -D warnings
```

Run the tests:

```console
$ cargo test
```

The unit test section of the output includes:

```text
test track::tests::parses_good_line ... ok
test track::tests::rejects_bad_lines ... ok
test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
```

### Lab 5: Run It

Now send real traffic to the server, including bad lines, and watch it reject them and shut down cleanly. In one terminal, start the server on a spare port:

```console
$ cargo run -- 127.0.0.1:17070
```

In another terminal, send four lines, two of them invalid:

```console
$ printf 'T1,1.02,2.92\nT2,95,2.90\nT3,1.10,3.01\ngarbage\n' | nc -w 1 127.0.0.1 17070
```

Press Ctrl-C in the first terminal. Expected server output, with stderr and stdout interleaved:

```text
listening on 127.0.0.1:17070
rejected "T2,95,2.90": lat out of range: 95
rejected "garbage": expected 3 fields, got 1
track T1 @ 1.0200,2.9200
track T3 @ 1.1000,3.0100
shutting down
final track count: 2
```

### Lab 6: Meet the Borrow Checker on Purpose

Each snippet below breaks one ownership rule. Paste each one into the `main` function of a scratch project created with `cargo new`, build it, and read the full error. The compiler's `help:` lines usually name the fix.

This snippet borrows `v` in a thread that may outlive it:

```rust
let mut v = vec![1];
std::thread::spawn(|| v.push(2)).join().unwrap();
```

This reports `error[E0373]`: the closure may outlive the function because it borrows `v`, and the `help:` line suggests the `move` keyword.

The next snippet holds a standard mutex guard across an `.await` inside a spawned task. It needs the Tokio dependency and an `async fn main` marked `#[tokio::main]`:

```rust
let count = std::sync::Arc::new(std::sync::Mutex::new(0u32));
let c = count.clone();
tokio::spawn(async move {
    let mut g = c.lock().unwrap();
    tokio::time::sleep(std::time::Duration::from_millis(1)).await;
    *g += 1;
});
```

This reports `error: future cannot be sent between threads safely`, because a `MutexGuard` is held across the await and so is not `Send`. The fix is to scope the guard in a block that ends before the `.await`, or to use `tokio::sync::Mutex`.

### Lab 7: Publish and Subscribe With Zenoh

This lab uses the Zenoh crate to publish three tracks and receive them in the same program. Zenoh's key expressions are slash-separated names such as `radar/tracks/T1`, and subscribers match them with wildcards. Create a new package next to `trackrelay`, not inside it:

```console
$ cargo new zpub
```

Move into it:

```console
$ cd zpub
```

Add the Zenoh crate:

```console
$ cargo add zenoh
```

Add Tokio:

```console
$ cargo add tokio --features full
```

Replace `src/main.rs`:

```rust
use std::time::Duration;

#[tokio::main]
async fn main() -> zenoh::Result<()> {
    let session = zenoh::open(zenoh::Config::default()).await?;
    let subscriber = session.declare_subscriber("radar/tracks/**").await?;
    let publisher = session.declare_publisher("radar/tracks/T1").await?;

    tokio::spawn(async move {
        for i in 0..3 {
            let _ = publisher.put(format!("T1,1.0{i},2.92")).await;
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    });

    for _ in 0..3 {
        let sample = subscriber.recv_async().await?;
        let payload = sample.payload().try_to_string()?;
        println!("{} => {}", sample.key_expr(), payload);
    }
    session.close().await?;
    Ok(())
}
```

`declare_subscriber` and `declare_publisher` return builders that you resolve by awaiting them. The key `radar/tracks/**` matches any number of trailing chunks. The `?` on `try_to_string()` converts its error into `zenoh::Error` through `From`, the same mechanism as the parser's `?`.

Build and run it quietly:

```console
$ cargo run -q
```

The first build compiles the whole Zenoh stack and takes a minute or more. Expected output:

```text
radar/tracks/T1 => T1,1.00,2.92
radar/tracks/T1 => T1,1.01,2.92
radar/tracks/T1 => T1,1.02,2.92
```

The default configuration runs in peer mode. In peer mode, a second copy of the program on the same LAN finds the first through multicast scouting: each node announces itself on a multicast address and connects to the nodes that answer. [The Zenoh Field Manual](/docs/zenoh/) covers modes, routers, and configuration.

## Reading the Zenoh Codebase

After the labs, the next step is reading Rust you did not write. The Rust implementation of [Zenoh](/docs/zenoh/), a pub/sub and query protocol, is a large, actively developed open-source codebase, which makes it a good place to practice. The `eclipse-zenoh/zenoh` repository is one Cargo workspace: workspace version 1.10.2, edition 2021, minimum supported Rust 1.75.0, with `rust-toolchain.toml` pinning the toolchain CI uses. When a router misbehaves or a release changes behavior, this map tells you which crate to open.

| Path | What lives there |
| --- | --- |
| `zenoh/` | The public crate: `Session`, publishers, subscribers, queryables, key expressions, `ZBytes` |
| `zenoh-ext/` | Extras: serialization helpers, advanced publisher and subscriber |
| `zenohd/` | The router daemon binary |
| `commons/zenoh-protocol`, `zenoh-codec`, `zenoh-buffers` | Wire messages, their encoding, and zero-copy buffers |
| `commons/zenoh-keyexpr` | Key expression parsing and matching (`*` one chunk, `**` any number) |
| `commons/zenoh-config` | The JSON5 configuration model (JSON5 is JSON that also allows comments and trailing commas) |
| `commons/zenoh-result` | `ZError`, `ZResult`, and the `zerror!` and `bail!` macros |
| `commons/zenoh-runtime` | The named Tokio runtimes (`ZRuntime`: app, acc, tx, rx, and others) |
| `io/zenoh-transport` | Sessions between nodes: handshake, authentication, multilink, QoS (quality of service, the priority and reliability of each message) |
| `io/zenoh-links/*` | One crate per link type: tcp, udp, tls, quic, ws, serial, unixsock, vsock |
| `plugins/` | REST plugin, storage manager, and the plugin traits |
| `examples/` | `z_put`, `z_sub`, `z_get`, `z_queryable`, and other small programs |

These patterns appear throughout the code:

- Builders are resolved by `.await` in async code, or by `.wait()` through the `zenoh::Wait` trait in synchronous code.
- Errors use a boxed type: `zenoh::Result<T>` wraps `Box<dyn Error + Send + Sync>`. Code builds errors with `zerror!` and returns early with `bail!`.
- Feature flags turn on link types, shared memory, and unstable APIs, so one change often needs checking under several feature combinations.
- Subscribers deliver samples through a FIFO (first in, first out) channel handler that you read with `recv_async()`, or through a callback you supply.

Zenoh's CI, defined in `ci.yml`, judges a patch with these checks:

- Nightly `rustfmt` with the import grouping rules `imports_granularity=Crate` and `group_imports=StdExternalCrate`. Nightly is the daily development build of Rust, which has unstable options that stable `rustfmt` lacks.
- `cargo clippy` with `--deny warnings` across many feature sets.
- Tests under `cargo nextest`, plus doc tests.
- License checks with `cargo deny`, unused-dependency checks with `cargo machete`, and API-compatibility checks with `cargo semver-checks`.
- A build against Rust 1.75.0 to guard the minimum supported version.

Contributors who are not committers need an Eclipse Contributor Agreement on file and a `Signed-off-by` line in each commit (`git commit -s`).

To build and explore from source, clone the repository:

```console
$ git clone https://github.com/eclipse-zenoh/zenoh.git
```

Move into it:

```console
$ cd zenoh
```

Read the toolchain version that CI pins. Inside this directory, `rustup` uses that version instead of your default toolchain:

```console
$ cat rust-toolchain.toml
```

Build the router daemon:

```console
$ cargo build --release -p zenohd
```

Run the subscriber example against a key expression:

```console
$ cargo run --release --example z_sub -- -k 'radar/**'
```

Read the code in this order: `examples/examples/z_sub.rs`, the crate docs in `zenoh/src/lib.rs`, `commons/zenoh-keyexpr`, and one link crate such as `io/zenoh-links/zenoh-link-tcp`.

## Deploy a Rust Service

A compiled Rust binary is one executable with no language runtime to install beside it. On Linux it loads the system C library, glibc (the GNU C library), at run time, so the runtime image must provide a compatible glibc. Both [Docker](/docs/docker/) Compose and plain [Kubernetes](/docs/kubernetes/) manifests apply directly: you build an image and run it. Helm does not apply here, because Helm packages a Kubernetes application for repeated, parameterized installs, and a programming language is not an application. Once you have a real service with configuration worth templating, [the Helm Field Manual](/docs/helm/) covers packaging it.

### A Minimal Rust Service

[Axum](https://docs.rs/axum/latest/axum/) is a widely used minimal HTTP framework in the Tokio ecosystem: a thin router on top of the `hyper` HTTP library, with no code generation and no required middleware. Create the package. Its name, `trackhealth`, becomes the binary name the Dockerfile copies:

```console
$ cargo new trackhealth
```

Move into it:

```console
$ cd trackhealth
```

Add Axum:

```console
$ cargo add axum
```

Add Tokio:

```console
$ cargo add tokio --features full
```

The dependency block, with versions verified against crates.io:

```toml
[dependencies]
axum = "0.8.9"
tokio = { version = "1.54.2", features = ["full"] }
```

This service answers a liveness check and a readiness check, the two probes Kubernetes uses to decide whether a pod is alive and whether it should receive traffic. It also stops cleanly on SIGTERM, the signal `docker stop` and Kubernetes send first. Replace `src/main.rs`:

```rust
use axum::{Router, routing::get};
use tokio::signal::unix::{SignalKind, signal};

async fn healthz() -> &'static str {
    "ok"
}

async fn readyz() -> &'static str {
    "ready"
}

async fn shutdown_signal() {
    let mut term = signal(SignalKind::terminate()).expect("install SIGTERM handler");
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = term.recv() => {}
    }
}

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let app = Router::new()
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz));

    let listener = tokio::net::TcpListener::bind("0.0.0.0:8080").await?;
    println!("listening on {}", listener.local_addr()?);
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
}
```

Three details matter in production:

- The service binds `0.0.0.0`, every interface. A service bound to `127.0.0.1` inside a container accepts connections only from inside that container, so port publishing and probes fail.
- Bind and serve errors return through `?` instead of `.unwrap()`, so a busy port prints an error and exits with a non-zero code.
- The program is process ID 1 (PID 1) inside the container. Linux does not apply the default "terminate" action to PID 1, so a PID 1 that installs no SIGTERM handler ignores the signal and is killed only when the stop timeout expires. `with_graceful_shutdown` finishes in-flight requests and exits as soon as SIGTERM arrives. The signal module is Unix-only, which suits a Linux container.

Run it locally and check it answers before you containerize it:

```console
$ cargo run
```

From another terminal, call the liveness endpoint. It prints `ok`:

```console
$ curl -f http://127.0.0.1:8080/healthz
```

### Containerize It

A multi-stage Dockerfile compiles in a full Rust image and ships only the resulting binary in a small runtime image, so the final image carries no compiler or source code. Pin both base images; never use `latest`. Copy `Cargo.lock` and build with `--locked`, so the image uses the exact dependency versions you tested and the build fails instead of silently resolving new ones.

```dockerfile
FROM rust:1.100.1-trixie AS builder
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo build --release --locked

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --no-create-home --uid 10001 --user-group trackhealth
COPY --from=builder /build/target/release/trackhealth /usr/local/bin/trackhealth
USER 10001
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/trackhealth"]
```

`debian:trixie-slim` matches the builder's Debian release, so the runtime image has the same glibc version as the builder. The `curl` package is there only so the container's own health check can call the service from inside. Remove it if your orchestrator probes the port from outside the container instead. The numeric `USER 10001` line makes the container run as a non-root, unprivileged user.

### With Docker Compose

Compose builds the image and runs it with a health check, which suits a single host. Save this as `compose.yaml` next to the Dockerfile:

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

Confirm the container shows `healthy` in the status column:

```console
$ docker compose ps
```

Prove it answers from the host:

```console
$ curl -f http://127.0.0.1:8080/healthz
```

### On Kubernetes With Manifests

A Kubernetes cluster pulls images from a registry, so build and push the image first. Build it with the registry name as the tag:

```console
$ docker build -t registry.example.test/trackhealth:0.1.0 .
```

Push it to the registry the cluster can reach:

```console
$ docker push registry.example.test/trackhealth:0.1.0
```

A compiled Rust service needs few objects: a Namespace to isolate it, a Deployment with resource requests so the scheduler can place it, a readiness probe that gates traffic, a liveness probe that restarts a stuck process, a non-root security context, and a Service. Save this as `manifests.yaml`:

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

Confirm both replicas come up and show `1/1` ready:

```console
$ kubectl get pods -n trackhealth
```

Confirm the Deployment reports every replica available:

```console
$ kubectl get deployment -n trackhealth
```

These steps are a lab starting point. Production needs real TLS instead of a bare HTTP port, secrets kept out of the image and the manifest, and more than a minimal replica count behind a real readiness gate during a rollout. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover those.

## Audit Dependencies for Advisories and Licenses

A Rust service pulls in dozens to hundreds of crates, and any of them can receive a security advisory after you ship. The RustSec Advisory Database records advisories against crates on crates.io, each with an ID of the form `RUSTSEC-<year>-<number>`. Two community tools read it: `cargo-audit`, which checks `Cargo.lock` against the database, and `cargo-deny`, which adds license, duplicate-crate and source-registry policy on top. Both are Cargo subcommands that you install once per machine.

Install `cargo-audit`. `--locked` builds it with the exact dependency versions its authors tested:

```console
$ cargo install cargo-audit --locked
```

Check the project's `Cargo.lock` against the advisory database. The command downloads the current database first and exits non-zero when it finds a vulnerability:

```console
$ cargo audit
```

Check a lock file somewhere else, such as one in a subdirectory of a larger repository:

```console
$ cargo audit -f <path>/Cargo.lock
```

Print the result as JSON for a CI job or a report:

```console
$ cargo audit --json
```

When you have read an advisory and decided it does not affect you, for example because your code never calls the affected function, accept it for one run by ID. To accept it on every run, list the ID under `[advisories]` `ignore` in the project's `.cargo/audit.toml` file with a comment that says why, so the next reader knows the reasoning:

```console
$ cargo audit --ignore <advisory-id>
```

Find which of your dependencies pulled in the affected crate, as [Find Why a Crate Is in the Build](#find-why-a-crate-is-in-the-build) shows, then move the crate to a fixed version. The next command changes `Cargo.lock` for that crate only, to the newest version the requirements in `Cargo.toml` allow:

```console
$ cargo update <crate>
```

Pin it to one exact version instead, for example the first release that fixed the advisory:

```console
$ cargo update <crate> --precise <version>
```

`cargo-deny` checks more than advisories. Install it:

```console
$ cargo install cargo-deny --locked
```

Write a starting `deny.toml` configuration in the project root from a commented template:

```console
$ cargo deny init
```

Run all four checks: advisories, licenses against the list `deny.toml` allows, banned or duplicate crates, and crates from sources other than the registries you allow:

```console
$ cargo deny check
```

Run only one or two of the checks, for example licenses and advisories:

```console
$ cargo deny check licenses advisories
```

Both tools need the advisory database, which they download from GitHub. On a disconnected build host, carry a copy of the database across with the code, or run the audit on a connected machine against the same `Cargo.lock`.

## Build Without Network Access

Cargo downloads crates from crates.io on the first build. A disconnected build host, or a build that must not change, needs every crate source available locally. `cargo vendor` copies the source of every dependency in `Cargo.lock` into a `vendor/` directory that you commit or carry across with the code. Run it from the package root on a connected machine:

```console
$ cargo vendor
```

The command prints a configuration snippet. Save it as `.cargo/config.toml` in the package root, so Cargo reads crates from `vendor/` instead of crates.io:

```toml
[source.crates-io]
replace-with = "vendored-sources"

[source.vendored-sources]
directory = "vendor"
```

On the disconnected host, build without touching the network. `--frozen` combines `--offline` (no network) and `--locked` (no change to `Cargo.lock`), so a missing crate fails the build instead of triggering a download:

```console
$ cargo build --release --frozen
```

Rerun `cargo vendor` on the connected machine every time `Cargo.lock` changes, and carry the new `vendor/` directory across with the code. The toolchain itself also has to reach the disconnected host. Install it there from the standalone installers that the rustup book lists, or carry a container image such as `rust:1.100.1-trixie` across with [the Docker manual's save and load steps](/docs/docker/#save-and-load-for-disconnected-hosts).

## Failure Modes and Fixes

Rust failures fall into three groups: the compiler rejects the code, the program misbehaves at run time, or the build and deploy steps fail. Each entry below is named by what you see.

### `error[E0382] Borrow of Moved Value`

Symptom: the compiler reports `error[E0382]: borrow of moved value`. Cause: a value was moved into a function, closure, or collection, and you used the old name afterward. The error's `value moved here` note points at the move. Fix: pass `&value` instead of the value itself, restructure ownership so only one place needs it, or call `.clone()` on purpose when you need two copies.

### Borrow Conflict: `error[E0502]` or `error[E0499]`

Symptom: the compiler reports `error[E0502]` (a mutable borrow while a shared borrow is alive) or `error[E0499]` (two mutable borrows at once). Cause: a reference is held while the same data is changed. The error's notes mark where the first borrow starts and where it is used later. Fix: shorten the borrow with a block so it ends before the change, copy the needed field out first, or index into the collection instead of holding a reference across the change.

### `error[E0106] Missing Lifetime Specifier`

Symptom: the compiler reports `error[E0106]: missing lifetime specifier`. Cause: a function returns a reference and the compiler cannot tell which input argument it borrowed from. Fix: add a named lifetime that ties the return value to its source, as in [Lifetimes](#lifetimes), or return an owned value such as `String` instead of a borrowed `&str`.

### `future cannot be sent between threads safely`

Symptom: `tokio::spawn` fails to compile with `error: future cannot be sent between threads safely`. Cause: a value that is not `Send`, almost always a `std::sync::MutexGuard`, is held across an `.await` inside the spawned future. The error's note names the value and the `.await` it is held across. Fix: drop the guard before the await by scoping it in a block, or switch to `tokio::sync::Mutex`, which is designed to be held across an await.

### Build Fails With `linker cc not found`

Symptom: `cargo build` fails with ``error: linker `cc` not found``. Cause: Rust needs the system C linker to produce the final binary, and none is installed. This happens on fresh Linux hosts and minimal container images. Check whether a linker exists with `command -v cc`. Fix: install `build-essential` on Debian or Ubuntu, or the Xcode command-line tools on macOS, as [Install Rust With Rustup](#install-rust-with-rustup) shows.

### `Address already in use` When the Server Starts

Symptom: the server exits at once with an error such as `Error: Os { code: 98, kind: AddrInUse, message: "Address already in use" }` (code 48 on macOS). Cause: another process, often an earlier copy of the same server, already listens on that port. Find it with `lsof -i :<port>`. Fix: stop the other process, or start the server on a different port, such as `cargo run -- 127.0.0.1:17071` for the Lab 3 server.

### All Tasks Stall and Latency Spikes

Symptom: every task on a Tokio runtime stalls at once, and latency rises across the whole service. Cause: a blocking call or a long-running poll is holding a runtime worker thread, and Tokio's cooperative scheduler cannot take the thread back until the task yields. A loop that contains `.await` can still do this when every awaited future is already ready. Search async code for `std::thread::sleep`, `std::fs`, and `std::net` calls and for long loops, with or without `.await`. Fix: move the work to `tokio::task::spawn_blocking` or a dedicated thread, use `tokio::time::sleep` instead of `std::thread::sleep` inside async code, and add `tokio::task::yield_now().await` to a long loop that may never yield.

### Memory Grows Under Load

Symptom: process memory climbs steadily under load and does not come back down. Likely causes: an unbounded channel accepts more messages than the consumer can drain; the service spawns a task for every connection with no limit; a reader buffers lines with no maximum length; or a map keeps every distinct key it has seen. Check the connection count, channel depth, buffered bytes per connection and the size of long-lived maps, and search for `unbounded_channel` in the code. Fix: use a bounded `mpsc::channel(n)` sized to a real limit and let `send().await` make producers wait, cap connections with a `Semaphore`, cap line length, and evict or persist old map entries.

### Production Panics With `called Result::unwrap() on an Err value`

Symptom: a production process panics with `called Result::unwrap() on an Err value`. Cause: `.unwrap()` was used on a fallible I/O or parsing path instead of passing the error up. The panic message includes the file and line of the `.unwrap()`. Fix: return the error with `?` and handle it at the edge of the program. Reserve `.expect("why")` and `.unwrap()` for conditions that are true invariants, never for I/O or parsing.

### Container Exits With a `GLIBC` Version Not Found Error

Symptom: the container exits at start with a message such as ``version `GLIBC_2.39' not found``. Cause: the runtime image has an older C library than the builder image the binary was linked in, usually because the two `FROM` lines name different Debian releases. Compare the two `FROM` lines in the Dockerfile. Fix: use the same Debian release in both stages, such as `rust:1.100.1-trixie` with `debian:trixie-slim`.

### Container or Pod Takes Seconds to Stop

Symptom: `docker stop` takes about 10 seconds, or a pod stays `Terminating` for about 30 seconds, and the process is then killed. Cause: the binary runs as PID 1 and installs no SIGTERM handler, so it ignores the signal until the stop timeout expires and the runtime sends SIGKILL. The defaults are 10 seconds for `docker stop` and 30 seconds for a Kubernetes pod's termination grace period. Fix: handle SIGTERM and shut down gracefully, as the service in [A Minimal Rust Service](#a-minimal-rust-service) does.

### Connection Refused From Outside the Container

Symptom: the service answers inside the container, but `curl` from the host fails with a refused or reset connection, and Kubernetes probes fail. Cause: the service binds `127.0.0.1`, which accepts only connections from inside the container. Check the startup line the service prints, or run `docker compose logs`. Fix: bind `0.0.0.0` in the container, as the minimal service does.

### Offline Build Cannot Find a Crate

Symptom: `cargo build --frozen` or `--offline` fails with an error that a package cannot be found, and the message reminds you that you are in offline mode. Cause: `Cargo.lock` changed after the last `cargo vendor`, or `.cargo/config.toml` is missing, so Cargo looks for crates.io. Check that `.cargo/config.toml` exists and that `vendor/` holds the crate named in the error. Fix: rerun `cargo vendor` on a connected machine and carry the new `vendor/` directory across, as [Build Without Network Access](#build-without-network-access) describes.

### A CI Failure Does Not Reproduce Locally

Symptom: a patch that passes on your machine fails Zenoh's (or another project's) CI. Cause: CI checks a feature combination your local run did not enable, or a nightly `rustfmt` import-grouping rule that your stable toolchain does not enforce. Read the failing job's command in the workflow file. Fix: run that exact command locally, including every feature flag it passes, instead of a partial local check.

## Quick Reference

| Command or term | What it does |
| --- | --- |
| `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \| sh` | Install `rustup`, `cargo`, and the stable toolchain |
| `rustup update`, `rustup target add <triple>` | Update toolchains, add a cross-compile target |
| `cargo new <project>`, `cargo add <crate> --features <feature>` | New package, add a dependency |
| `cargo check` | Type and borrow check without code generation; the fast inner loop |
| `cargo build --release`, `cargo run` | Optimized build, run the binary |
| `cargo test`, `cargo test --doc` | Unit and integration tests, documentation examples |
| `cargo fmt` | Format the code |
| `cargo clippy --all-targets -- -D warnings` | Lint everything, with warnings as errors |
| `cargo tree -e features` | Show which features pulled in which crates |
| `cargo vendor`, `cargo build --release --frozen` | Copy crate sources for offline builds, build with no network and no lock changes |
| `rustup show`, `rustup toolchain install <version>` | Show the active toolchain and why, install an exact release |
| `cargo +<version> <command>` | Run one command with a specific installed toolchain |
| `cargo build --release --target <triple>` | Cross-compile; output in `target/<triple>/release/` |
| `cargo fmt --all -- --check` | Fail on unformatted code anywhere in the workspace, change nothing |
| `cargo clippy --workspace --all-targets --locked -- -D warnings` | The CI lint, across the workspace |
| `cargo test --workspace --locked` | Every package's tests, refusing lock file changes |
| `cargo test -p <package> <filter> -- --nocapture` | One package, matching tests, with their output |
| `cargo test -- --skip <name>` | Run everything except matching tests |
| `cargo tree -i <crate> --target all` | Every path that pulls a crate in, on any platform |
| `cargo tree -d` | Crates present in more than one version |
| `cargo audit`, `cargo audit --ignore <advisory-id>` | Check `Cargo.lock` against RustSec, accept one advisory |
| `cargo update <crate> --precise <version>` | Move one crate to an exact version in `Cargo.lock` |
| `cargo deny check` | Advisories, licenses, bans and sources in one run |
| `&T`, `&mut T`, `move` | Shared borrow, exclusive borrow, take ownership into a closure |
| `Option<T>`, `Result<T, E>`, `?` | No nulls, errors as values, early return |
| `impl Trait for Type`, `T: Trait`, `dyn Trait` | Implement, bound a generic, dynamic dispatch |
| `Arc<Mutex<T>>`, `mpsc::channel(n)` | Shared state, bounded message passing |
| `tokio::spawn`, `select!`, `spawn_blocking` | Task, wait on several futures, move blocking work off the runtime |
| `CancellationToken`, `JoinSet` | Cancellation, wait for tasks (tokio-util and tokio) |
| `zenoh::open`, `declare_publisher`, `declare_subscriber` | Core Zenoh session API |
| `docker build -t <image> .`, `docker push <image>` | Build and push the image |
| `docker compose up -d` | Build and start the service on one host |
| `kubectl apply -f manifests.yaml` | Apply the Namespace, Deployment, and Service |

## Sources

- [Install Rust](https://www.rust-lang.org/tools/install): the official `rustup` installer command.
- [The Rust Programming Language](https://doc.rust-lang.org/book/): chapter 1 covers installation and the C linker requirement; chapters 4, 9, 10, and 16 cover ownership, errors, generics, and concurrency.
- [The rustup book](https://rust-lang.github.io/rustup/): toolchains, profiles and components, cross-compilation targets, and standalone installers.
- [Rust release notes](https://doc.rust-lang.org/stable/releases.html) and [releases.rs](https://www.releases.rs/): per-release dates, including the current 1.100.1 stable release.
- [The Cargo Book](https://doc.rust-lang.org/cargo/): manifests, workspaces, features, the resolver, `--locked` and `--frozen`.
- [The rustup book: overrides](https://rust-lang.github.io/rustup/overrides.html): `rust-toolchain.toml` and the `+<toolchain>` shorthand.
- [cargo test](https://doc.rust-lang.org/cargo/commands/cargo-test.html) and [cargo tree](https://doc.rust-lang.org/cargo/commands/cargo-tree.html): test selection, `--` arguments to the test binary, `-i`, `--target all`, `-e features` and `-d`.
- [RustSec Advisory Database](https://rustsec.org/) and [cargo-audit](https://github.com/rustsec/rustsec/tree/main/cargo-audit): advisory IDs, `cargo audit` and its `audit.toml` ignore list.
- [cargo-deny](https://embarkstudios.github.io/cargo-deny/): `cargo deny init`, `cargo deny check` and its four checks.
- [cargo vendor](https://doc.rust-lang.org/cargo/commands/cargo-vendor.html) and [source replacement](https://doc.rust-lang.org/cargo/reference/source-replacement.html): vendoring crates and the `.cargo/config.toml` that points Cargo at them.
- [Tokio tutorial](https://tokio.rs/tokio/tutorial): spawning, shared state, channels, I/O, and select.
- [Tokio shutdown guide](https://tokio.rs/tokio/topics/shutdown): the `ctrl_c`, `CancellationToken`, and `TaskTracker` pattern.
- [Tokio API reference](https://docs.rs/tokio/latest/tokio/): including cancellation-safety notes for `select!` and Unix signal handling.
- [Tokio cooperative scheduling, 1.54.2](https://github.com/tokio-rs/tokio/blob/tokio-1.54.2/tokio/src/task/coop/mod.rs): why an always-ready future can starve the executor, and Tokio's per-task budget.
- [tokio-util `LinesCodec`, 0.7.20](https://github.com/tokio-rs/tokio/blob/tokio-util-0.7.20/tokio-util/src/codec/lines_codec.rs): `new_with_max_length` and why untrusted input needs a line-length limit.
- [Specifying dependencies](https://doc.rust-lang.org/cargo/reference/specifying-dependencies.html#version-requirement-syntax): default requirements and the pre-1.0 compatibility rule.
- [Zenoh Rust API](https://docs.rs/zenoh/latest/zenoh/): sessions, builders, handlers, and key expressions.
- [Zenoh project](https://github.com/eclipse-zenoh/zenoh): the source, examples, CI workflow, and contribution rules.
- [thiserror](https://docs.rs/thiserror/latest/thiserror/): deriving typed error enums for library code.
- [anyhow](https://docs.rs/anyhow/latest/anyhow/): application error type and the `Context` trait.
- [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/): the conventions reviewers apply to public Rust APIs.
- [Axum](https://docs.rs/axum/latest/axum/): the router, handler, and `serve` API with graceful shutdown that the deploy section uses.
- [Official Rust Docker image](https://hub.docker.com/_/rust): base image variants and tags, including the Debian codenames used in the deploy section.
- [docker container stop](https://docs.docker.com/reference/cli/docker/container/stop/): SIGTERM, then SIGKILL after the 10-second default timeout.
- [Kubernetes pod termination](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination): the termination grace period and its 30-second default.
- [Kubernetes liveness, readiness, and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): probe semantics and configuration fields.
- [Compose file reference](https://docs.docker.com/reference/compose-file/): the `healthcheck` and `restart` keys used in the deploy section.
