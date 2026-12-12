---
title: "Rust Field Manual"
description: "Ownership, borrowing, traits, and async with Tokio, through hands-on labs and a Zenoh codebase tour, to writing Rust a reviewer approves and deploying it."
sidebar:
  label: "Rust"
  order: 92
---

Download the [Rust PDF](/field-manuals/rust.pdf) for offline use, the [EPUB](/field-manuals/epub/rust.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#rust-field-manual).

## About This Manual

This manual covers Rust as a systems language: the ownership model that replaces a garbage collector, the type system that makes illegal states fail to compile, traits and generics, async with Tokio, and enough of the ecosystem to read and write production Rust. It moves from the mental model to the toolchain, then through ownership, types, errors, traits, and async, into hands-on labs you run on one laptop, a tour of a real production Rust codebase ([Zenoh](/docs/zenoh/), a pub/sub protocol and runtime), and a deployment walkthrough, and it ends with a troubleshooting table and a one-page cheat sheet. This manual is for an engineer who already ships code in another language, Go most of all, and wants to read Rust fluently and write it to a reviewer's standard; it is not a first programming course. You need a shell and the `cargo` toolchain. [The Go Field Manual](/docs/go/) covers the language this manual compares against most, and [the Docker Field Manual](/docs/docker/) and [the Kubernetes Field Manual](/docs/kubernetes/) cover the tools the deploy section builds on.

It was written against **Rust 1.100.1** (released 2026-11-27), the current stable release, and the **Rust 2024** edition, stabilized in Rust 1.85.0 and still the newest edition. The async examples use **Tokio 1.54.2**, the Zenoh tour and lab use **Zenoh 1.10.2**, and the deploy section uses **Axum 0.8.9**. The labs were run with Rust 1.96.0 on macOS arm64; Rust's compatibility guarantee means edition 2024 code written and tested there also builds unchanged on the current stable release. Every version here was checked against the official Rust release notes, crates.io, and the Zenoh project on 2026-12-12.

## What It Is

Come to Rust expecting it to feel like a borrow checker arguing with you, then realize the argument is the feature. Three ideas carry most of the language.

First, every value has one owner, and the compiler knows statically where that owner's scope ends. At that point the value is dropped, its destructor runs, and its memory and file handles and locks are released. There is no collector and no pause, and the release point is visible in the code.

Second, you either own a value or you borrow it, never ambiguously both. A borrow is a reference with a compiler-tracked lifetime. The rule "many readers or one writer, never both at once" is checked at build time, which is where Rust's data-race freedom comes from.

Third, the type system carries the states your program can be in. An enum models a closed set of variants, `Option` replaces null, and `Result` replaces the `(value, error)` pair. A `match` over them must be exhaustive, so a new state breaks every site that forgot to handle it, at compile time rather than in the field.

If you think in Go, the closest analogy is this: Rust moves the checks that Go's race detector and your code review catch at run time or review time to the compiler, and pays for it with a longer build and a stricter front door.

## The Toolchain

### Rustup, Cargo, and the Crate Graph

`rustup` manages toolchains and cross-compilation targets. `cargo` is the build tool, package manager, and test runner in one. You spend almost all of your time in `cargo`.

A crate is one compilation unit, either a library (`lib.rs`) or a binary (`main.rs`). A package is a `Cargo.toml` manifest with one or more crates. A workspace is several packages that share one `Cargo.lock` and one `target/` directory; large Rust projects such as Zenoh are a single workspace. A module (`mod track;`) organizes items inside a crate, and items are private until you mark them `pub`, or `pub(crate)` for crate-internal exports.

Create a project and add dependencies:

```console
$ cargo new trackrelay && cd trackrelay
```

Add a dependency with its features:

```console
$ cargo add tokio --features full
```

Add two more dependencies, then read the manifest:

```console
$ cargo add tokio-util thiserror
$ cat Cargo.toml
```

Dependencies follow SemVer, and Cargo's resolver picks the newest compatible version, then records the exact choice in `Cargo.lock`. That is the opposite of Go's Minimal Version Selection, which picks the oldest version that satisfies the graph. Commit `Cargo.lock` for binaries so a rebuild is reproducible.

A feature is a named, additive compile-time switch declared under `[features]` that turns on optional code and dependencies. Features must be additive, because Cargo unifies them across the whole graph: if two crates ask for different features of the same dependency, both are enabled. A feature that removed or changed behavior would silently break the other crate. An edition (2015, 2018, 2021, 2024) is an opt-in language revision per crate, and crates of different editions link together freely.

### The Inner Loop

Compilation is slower than Go because Rust monomorphizes generics and then hands everything to LLVM. Keep the fast checks close:

```console
$ cargo check
```

`cargo check` runs the full type and borrow check and stops before code generation, so it is the fastest way to answer "does this compile." Reserve `cargo build` and `cargo build --release` for when you need to run the artifact.

Format the code:

```console
$ cargo fmt
```

Lint with warnings promoted to errors, which is what CI does:

```console
$ cargo clippy --all-targets -- -D warnings
```

Run the tests:

```console
$ cargo test
```

`clippy` is the linter. `cargo test` runs unit tests, integration tests, and documentation examples.

:::note
A shared `target/` directory and `cargo check` are the two biggest levers on build time. On a small edge board, a cold `cargo build --release` of a networking stack can take minutes; budget for it.
:::

## Ownership, Borrowing, and Lifetimes

### Moves and Copies

Assigning or passing a non-`Copy` value moves it: the old name becomes unusable, which is how Rust guarantees one owner.

```rust
fn consume(v: Vec<String>) -> usize { v.len() }

let ids = vec![String::from("T1")];
let n = consume(ids);
println!("{}", ids.len());
```

`ids` is moved into `consume`, so ownership transfers with it. The next line, `println!("{}", ids.len())`, fails to compile with `error[E0382]: borrow of moved value: ids`.

Small plain values (`i32`, `f64`, `bool`, `char`, and structs you mark `#[derive(Copy, Clone)]`) are `Copy`, so assignment duplicates them instead of moving. Everything else moves unless you call `.clone()` on purpose. That explicit clone is a feature: every expensive copy is visible in the source and in review.

### Borrowing

Instead of moving, you lend a reference. A shared borrow `&T` is read-only and any number can exist at once. An exclusive borrow `&mut T` allows writes, and while it exists no other reference to that value may exist. That is `sync.RWMutex` semantics checked by the compiler at zero run-time cost.

```rust
let mut tracks = vec![1, 2, 3];
let first = &tracks[0];
tracks.push(4);
println!("{first}");
```

`first` is a shared borrow of the first element. The call `tracks.push(4)` fails with `error[E0502]: cannot borrow tracks as mutable`, because `push` may reallocate the vector and leave `first` dangling.

In Go the equivalent slice-aliasing bug compiles and silently reads stale memory. In Rust it is a compile error with a `help:` line that points at the fix.

### Lifetimes

A lifetime is the region of code over which a reference stays valid. The compiler infers nearly all of them. You write one by hand only when a function returns a reference and the compiler cannot tell which input it borrowed from:

```rust
fn longest<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.len() > b.len() { a } else { b }
}
```

Without the `'a` annotation the compiler reports `error[E0106]: missing lifetime specifier` and explains that the return type contains a borrowed value with no stated source. The special lifetime `'static` means "valid for the whole program," which is true of string literals and of owned data with no borrowed parts. A `tokio::spawn` task must be `'static`, which is why you `move` owned data into it rather than borrowing a local.

:::tip
When lifetimes get loud, the quickest escape is to return an owned value (`String` instead of `&str`, a clone instead of a reference). Correctness first, then tighten.
:::

## Types: Enums, Option, Result, and Matching

Rust enums are tagged unions: each variant can carry its own data, and `match` over them must be exhaustive.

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

Add a variant to `Frame` and every `match` that forgot it fails to compile. That is the single most useful property of the type system for modeling wire formats: the compiler walks you through each decode site when the protocol grows a case.

Two enums from the standard library replace Go's `nil` and `(T, error)`:

- `Option<T>` is `Some(T)` or `None`. There is no null pointer in safe Rust.
- `Result<T, E>` is `Ok(T)` or `Err(E)`.

Handy extraction forms: `if let Some(x) = opt { ... }` for one case, the let-else form `let Some(x) = opt else { return; };` for an early exit, and `while let Some(msg) = rx.recv().await { ... }` for a receive loop.

## Errors

A function that can fail returns `Result<T, E>`. The `?` operator returns early with the error, converting it through the `From` trait on the way out. It is Go's `if err != nil { return err }` compressed to one character, with the type conversion done for you.

The house split between library and application error handling:

- Library code defines a precise error enum, usually with the `thiserror` crate's `#[derive(Error)]`, so callers can `match` on variants. That is the equivalent of a typed error you reach with `errors.As`.
- Application code often uses `anyhow::Result` and attaches `.context("reading config")` to build a chain of human-readable messages, the equivalent of `fmt.Errorf("...: %w", err)`.

`panic!`, `.unwrap()`, and `.expect("why")` abort the current thread. Use them only for genuine bugs and in tests. A reviewer flags `.unwrap()` on a fallible I/O or parse path in production code, because it turns a recoverable error into a crash.

## Traits and Generics

A trait is a set of methods a type can implement, like a Go interface, with three differences: you implement it explicitly (`impl Display for Track`), a trait can carry default methods and associated types and constants, and the compiler checks that you satisfied it. Generics use traits as bounds:

```rust
fn log_all<T: std::fmt::Display>(items: &[T]) {
    for i in items { println!("{i}"); }
}
```

Generic code is monomorphized: the compiler emits one specialized copy per concrete type, so a generic call has no dispatch cost and inlines like hand-written code. When you want Go-style runtime polymorphism, where one collection holds mixed types, use a trait object: `Box<dyn Trait>` or `&dyn Trait`, which dispatches through a vtable at a small indirection cost.

The traits you meet constantly are `Debug`, `Display`, `Clone`, `Copy`, `PartialEq`, `Default`, `From` and `Into`, `FromStr`, `Iterator`, `Drop`, and the two thread-safety markers: `Send` (ownership can move to another thread) and `Sync` (a shared reference can be used from several threads at once).

## Smart Pointers and Shared State

The recipe for "shared mutable state" is a lock wrapped in a reference-counted pointer. The table maps the common types to their Go analog.

| Type | Go analogy | When you reach for it |
| --- | --- | --- |
| `Box<T>` | A pointer to a heap value | One owner, heap allocation, recursive types, trait objects |
| `Rc<T>` | None | Shared ownership on a single thread |
| `Arc<T>` | A pointer shared by goroutines | Shared ownership across threads, atomic refcount |
| `Mutex<T>`, `RwLock<T>` | `sync.Mutex`, `sync.RWMutex` | The lock owns the data; you cannot touch it without locking |
| `mpsc`, `broadcast`, `watch` channels | `chan T` | Message passing between tasks |

`Arc<Mutex<T>>` is the standard shared-state pattern. The difference from Go is that forgetting to lock is a compile error, not a data race, because the data lives inside the lock and the only way to reach it is through the guard. The guard releases the lock when it is dropped at the end of its scope.

## Async With Tokio

### The Model

An `async fn` compiles into a state machine that implements the `Future` trait. Futures are lazy: nothing runs until something awaits or spawns them. A runtime, Tokio, polls futures on a pool of worker threads and parks them when they return `Pending`, waking them through the operating system's event mechanism (epoll on Linux, kqueue on the BSDs and macOS).

The one rule that separates working async Rust from a stalled service: Tokio schedules tasks cooperatively, and a task yields only at an `.await`. A tight CPU loop or a blocking call (`std::thread::sleep`, synchronous file or DNS I/O, a heavy parse) holds its worker thread hostage and stalls every task queued on it. Goroutines, by contrast, are preemptively scheduled on growable stacks, so Go forgives blocking that Tokio does not. Move unavoidable blocking or CPU-heavy work to `tokio::task::spawn_blocking` or a dedicated thread.

### The Pieces You Use Daily

- `tokio::spawn` runs a future as an independent task. It requires `Future + Send + 'static`: owned data, and nothing non-`Send` held across an `.await`.
- `tokio::select!` waits on several futures and runs the branch of the first to finish, dropping the others. It is Go's `select` for futures.
- Channels mirror Go's: `mpsc` (many senders, one receiver, bounded for back-pressure), `oneshot` (a single reply), `broadcast` (fan-out), and `watch` (latest value only).
- Graceful shutdown uses `tokio::signal::ctrl_c()`, a `tokio_util::sync::CancellationToken` cloned into every task (the equivalent of `context.Context` cancellation), and a `JoinSet` or `TaskTracker` to wait for tasks to finish.
- `tokio::sync::Mutex` is for a lock held across an `.await`. When the lock is not held across an await, `std::sync::Mutex` is faster.

:::caution
`tokio::select!` cancels the losing branches by dropping their futures. If a losing branch was partway through a multi-step operation, that work is lost. Use only cancellation-safe operations inside `select!`, or move the work into a spawned task that `select!` only signals.
:::

## Common Patterns

- One owner, many senders. Give exactly one task ownership of a map or file, and feed it over a bounded `mpsc` channel from every producer. No lock is needed because only one task touches the data. The channel closes when every sender clone is dropped, which is how the owner learns to stop, the same as closing a Go channel.
- Typed errors at the library edge, context at the application edge. Define a `thiserror` enum for a parser or a client, and let the binary that drives it collect those with `anyhow` and `.context()`.
- Make illegal states unrepresentable. Reach for an enum before a struct full of `Option` fields and booleans. If a combination cannot occur, do not give the type a way to express it.
- Borrow for the call, own for the store. Accept `&str` and `&[T]` in function signatures so callers need not allocate, and store owned `String` and `Vec<T>` in your structs so they outlive the call.
- Scope a guard before an await. Hold a `std::sync::MutexGuard` only inside a block that ends before the next `.await`, or the future stops being `Send` and `tokio::spawn` rejects it.

## Hands-On Labs

You build `trackrelay`: a Tokio TCP server that accepts line-based `id,lat,lon` tracks from many clients, parses them with a typed error enum, funnels them through an `mpsc` channel to one store task, and shuts down cleanly on Ctrl-C. Then you publish and subscribe tracks with the Zenoh crate. The labs were run with Rust 1.96.0, Tokio 1.54.2, tokio-util 0.7.20, thiserror 2.0.21, and zenoh 1.10.2; `cargo add` resolves the newest compatible version of each at the time you run it, so your versions may be newer.

### Lab 1: Create the Project

```console
$ cargo new trackrelay && cd trackrelay
$ cargo add tokio --features full
$ cargo add tokio-util thiserror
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

Create `src/track.rs`:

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
        let lat: f64 = lat
            .parse()
            .map_err(|source| ParseError::BadNumber { field: "lat", source })?;
        let lon: f64 = lon
            .parse()
            .map_err(|source| ParseError::BadNumber { field: "lon", source })?;
        if !(-90.0..=90.0).contains(&lat) {
            return Err(ParseError::OutOfRange { field: "lat", value: lat });
        }
        if !(-180.0..=180.0).contains(&lon) {
            return Err(ParseError::OutOfRange { field: "lon", value: lon });
        }
        Ok(Track { id: id.to_string(), lat, lon })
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

The slice pattern `[id, lat, lon]` is a length check and a destructure in one line; the let-else arm runs when the line does not hold exactly three fields. Each `?` after a `.parse()` call returns early on a parse failure, mapping the standard library's float-parsing error into a `ParseError` variant through the closure passed to `.map_err`.

Read it with Go eyes: `ParseError` is a typed error with three variants you can match on, `?` is the early return, and the test loop is a table test.

### Lab 3: The Async Server

Replace `src/main.rs`:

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
    let addr = std::env::args().nth(1).unwrap_or_else(|| "127.0.0.1:7070".into());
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

The bounded channel of 1024 is the back-pressure boundary: a flood of clients blocks on `send().await` rather than growing memory without limit. The accept loop selects between a shutdown signal and a new connection, and Ctrl-C cancels the token and breaks the loop. Dropping the last original sender, `drop(tx)`, lets `store_task` finish once every connection has drained, because the loop only ends when every sender clone is gone. Since one task owns the map, no lock is needed.

The design is Go-shaped on purpose: one owner of the map, many producers over a bounded channel, and a cancellation token in place of `ctx`.

### Lab 4: Check, Lint, and Test

```console
$ cargo fmt
$ cargo clippy --all-targets -- -D warnings
$ cargo test
```

Expected test output:

```text
test track::tests::parses_good_line ... ok
test track::tests::rejects_bad_lines ... ok
test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
```

### Lab 5: Run It

In one terminal:

```console
$ cargo run -- 127.0.0.1:17070
```

In another, send four lines, two of them invalid:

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

Drop each snippet into a scratch project and read the full error; the compiler's `help:` lines are the fastest Rust teacher you have.

```rust
let mut v = vec![1];
std::thread::spawn(|| v.push(2)).join().unwrap();
```

This reports `error[E0373]`: the closure may outlive the function because it borrows `v`, and the `help:` line suggests the `move` keyword. Now hold a standard mutex guard across an `.await` inside a spawned task:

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

```console
$ cargo new zpub && cd zpub
$ cargo add zenoh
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

`declare_subscriber` and `declare_publisher` return builders that you resolve by awaiting them; the key `radar/tracks/**` matches any number of trailing chunks. The `?` on `try_to_string()` converts its error into `zenoh::Error` through `From`, the same mechanism as the parser's `?`.

```console
$ cargo run -q
```

The first build compiles the whole Zenoh stack and takes a minute or more. Expected output:

```text
radar/tracks/T1 => T1,1.00,2.92
radar/tracks/T1 => T1,1.01,2.92
radar/tracks/T1 => T1,1.02,2.92
```

The default configuration runs in peer mode, so a second copy of the program on the same LAN discovers the first through multicast scouting.

## Reading the Zenoh Codebase

[Zenoh](/docs/zenoh/) is a pub/sub and query protocol with a Rust implementation that is also a genuinely large, actively developed open-source codebase, which makes it a useful place to practice reading Rust you did not write. The `eclipse-zenoh/zenoh` repository is one Cargo workspace (workspace version 1.10.2, edition 2021, minimum supported Rust 1.75.0, with `rust-toolchain.toml` pinning the toolchain CI uses). When a router misbehaves or a release changes behavior, this map tells you which crate to open.

| Path | What lives there |
| --- | --- |
| `zenoh/` | The public crate: `Session`, publishers, subscribers, queryables, key expressions, `ZBytes` |
| `zenoh-ext/` | Extras: serialization helpers, advanced publisher and subscriber |
| `zenohd/` | The router daemon binary |
| `commons/zenoh-protocol`, `zenoh-codec`, `zenoh-buffers` | Wire messages, their encoding, and zero-copy buffers |
| `commons/zenoh-keyexpr` | Key expression parsing and matching (`*` one chunk, `**` any number) |
| `commons/zenoh-config` | The JSON5 configuration model |
| `commons/zenoh-result` | `ZError`, `ZResult`, and the `zerror!` and `bail!` macros |
| `commons/zenoh-runtime` | The named Tokio runtimes (`ZRuntime`: app, acc, tx, rx, and others) |
| `io/zenoh-transport` | Sessions between nodes: handshake, authentication, multilink, QoS |
| `io/zenoh-links/*` | One crate per link type: tcp, udp, tls, quic, ws, serial, unixsock, vsock |
| `plugins/` | REST plugin, storage manager, and the plugin traits |
| `examples/` | `z_put`, `z_sub`, `z_get`, `z_queryable`, and friends |

Patterns you see everywhere: builders resolved by `.await` in async code or by `.wait()` via the `zenoh::Wait` trait in synchronous code; a boxed error type where `zenoh::Result<T>` wraps `Box<dyn Error + Send + Sync>`, built with `zerror!` and returned early with `bail!`; feature flags for link types, shared memory, and unstable APIs, so one change often needs checking under several feature combinations; and subscribers that deliver samples through a FIFO channel handler (`recv_async()`) or a callback you supply.

Zenoh's CI, from `ci.yml`, judges a patch with nightly `rustfmt` (import grouping `imports_granularity=Crate`, `group_imports=StdExternalCrate`), `cargo clippy` with `--deny warnings` across many feature sets, tests under `cargo nextest`, doc tests, license checks with `cargo deny`, unused-dependency checks with `cargo machete`, API-compatibility checks with `cargo semver-checks`, and a build against Rust 1.75.0 to guard the minimum version. Non-committers need an Eclipse Contributor Agreement on file and a `Signed-off-by` line in each commit (`git commit -s`).

Build and explore from source:

```console
$ git clone https://github.com/eclipse-zenoh/zenoh.git && cd zenoh
$ cat rust-toolchain.toml
$ cargo build --release -p zenohd
$ cargo run --release --example z_sub -- -k 'radar/**'
```

Read in order: `examples/examples/z_sub.rs`, the crate docs in `zenoh/src/lib.rs`, `commons/zenoh-keyexpr`, and one link crate such as `io/zenoh-links/zenoh-link-tcp`.

## Deploy a Rust Service

A compiled Rust binary is a single static-ish executable with no language runtime to install alongside it, so both [Docker](/docs/docker/) Compose and plain [Kubernetes](/docs/kubernetes/) manifests apply directly: you build an image and run it. Helm does not apply here, because Helm packages a Kubernetes application for repeated, parameterized installs, and a programming language is not an application; once you have a real service with its own chart-worthy configuration, [the Helm Field Manual](/docs/helm/) covers packaging it.

### A Minimal Rust Service

[Axum](https://docs.rs/axum/latest/axum/) is the most common minimal HTTP framework in the Tokio ecosystem: a thin router on top of `hyper` with no code generation and no required middleware. This service answers a liveness check and a readiness check, the two probes Kubernetes uses to decide whether a pod is alive and whether it should receive traffic:

```rust
use axum::{routing::get, Router};

async fn healthz() -> &'static str {
    "ok"
}

async fn readyz() -> &'static str {
    "ready"
}

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz));

    let listener = tokio::net::TcpListener::bind("0.0.0.0:8080").await.unwrap();
    println!("listening on {}", listener.local_addr().unwrap());
    axum::serve(listener, app).await.unwrap();
}
```

The dependency block, with versions verified against crates.io:

```toml
[dependencies]
axum = "0.8.9"
tokio = { version = "1.54.2", features = ["full"] }
```

### Containerize It

A multi-stage Dockerfile compiles in a full Rust image and ships only the resulting binary in a small runtime image, so the final image carries no compiler or source code. Pin both base images; never use `latest`.

```dockerfile
FROM rust:1.100.1-trixie AS builder
WORKDIR /build
COPY Cargo.toml .
COPY src ./src
RUN cargo build --release

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --no-create-home --uid 10001 --user-group trackhealth
COPY --from=builder /build/target/release/trackhealth /usr/local/bin/trackhealth
USER 10001
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/trackhealth"]
```

`debian:trixie-slim` matches the builder's Debian release, so the glibc the binary linked against is present in the runtime image. The `curl` package is there only so the container's own health check can call the service from inside; drop it if your orchestrator probes the port from outside the container instead. The numeric `USER 10001` line is what makes the container run as a non-root, unprivileged user.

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

A compiled Rust service needs nothing beyond a Deployment and a Service: a Namespace to isolate it, resource requests so the scheduler can place it, a readiness probe that gates traffic, a liveness probe that restarts a stuck process, and a non-root security context.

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

These steps are a lab starting point. Production needs real TLS instead of a bare HTTP port, secrets kept out of the image and the manifest, and more than a toy replica count behind a real readiness gate during a rollout. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover those.

## When It Breaks

### `error[E0382] Borrow of Moved Value`

Symptom: the compiler reports `error[E0382]: borrow of moved value`. Cause: a value was moved into a function, closure, or collection, and you tried to use the old name afterward. Fix: pass `&value` instead of the value itself, restructure ownership so only one place needs it, or call `.clone()` deliberately when you genuinely need two copies.

### `error[E0502]` or `error[E0499]` Borrow Conflict

Symptom: the compiler reports a borrow conflict, `error[E0502]` or `error[E0499]`. Cause: a reference is held while the same data is mutated. Fix: shorten the borrow with a block so it ends before the mutation, copy the needed field out first, or index instead of holding a reference across the change.

### `error[E0106] Missing Lifetime Specifier`

Symptom: the compiler reports `error[E0106]: missing lifetime specifier`. Cause: a function returns a reference and the compiler cannot tell which input argument it borrowed from. Fix: add a named lifetime that ties the return value to its source, or return an owned value such as `String` instead of a borrowed `&str`.

### `future cannot be sent between threads safely`

Symptom: `tokio::spawn` fails to compile with `error: future cannot be sent between threads safely`. Cause: a non-`Send` value, almost always a `std::sync::MutexGuard`, is held across an `.await` inside the spawned future. Fix: drop the guard before the await by scoping it in a block, or switch to `tokio::sync::Mutex`, which is designed to be held across an await.

### All Tasks Stall and Latency Spikes

Symptom: every task on a Tokio runtime stalls at once and latency spikes across the whole service. Cause: a blocking call or a tight CPU loop is running on a runtime worker thread, which Tokio's cooperative scheduler cannot preempt. Fix: move the work to `tokio::task::spawn_blocking` or a dedicated thread, and prefer `tokio::time::sleep` over `std::thread::sleep` inside async code.

### Memory Grows Under Load

Symptom: process memory climbs steadily under load with no corresponding drop. Cause: an unbounded channel is accepting more messages than the consumer can drain, with no back-pressure to slow the producers. Fix: use a bounded `mpsc::channel(n)` sized to a real limit, and let `send().await` push back on producers once it fills.

### `called Result::unwrap() on an Err value` in Production

Symptom: a production process panics with `called Result::unwrap() on an Err value`. Cause: `.unwrap()` was used on a fallible I/O or parsing path instead of being propagated. Fix: propagate the error with `?` and handle it at the edge of the program; reserve `.expect("why")` and `.unwrap()` for conditions that are true invariants, never for I/O or parsing.

### A CI Failure Does Not Reproduce Locally

Symptom: a patch that looks clean on your machine fails Zenoh's (or another project's) CI. Cause: CI checks a feature combination your local run did not enable, or a nightly `rustfmt` import-grouping rule your stable toolchain does not enforce. Fix: reproduce the exact command the workflow file runs, including every feature flag it passes, rather than guessing from a partial local check.

## Bridge From Your Experience

- Go `(T, error)` and `%w` map to `Result<T, E>`, the `?` operator, `thiserror` enums for typed errors you match on, and `anyhow` context for wrapped messages.
- Go interfaces map to traits, except you write `impl Trait for Type` explicitly. `Box<dyn Trait>` is the dynamic version; generics are the zero-cost version.
- Goroutines, channels, select, and context map to `tokio::spawn`, `tokio::sync::mpsc`, `tokio::select!`, and `CancellationToken`. The one difference that bites is cooperative scheduling: never block inside a task.
- A `sync.Mutex` guarding a map becomes `Arc<Mutex<HashMap<..>>>`, where the lock owns the map, or better, one owning task fed by a channel as in Lab 3.
- Airgapped delivery: `cargo vendor` copies all crate sources into the repository for offline builds, the counterpart of `go mod vendor`.

## Quick Reference

| Command or term | What it does |
| --- | --- |
| `cargo new name`, `cargo add crate --features f` | New package, add a dependency |
| `cargo check` | Type and borrow check without codegen; the fast inner loop |
| `cargo build --release`, `cargo run` | Optimized build, run the binary |
| `cargo test`, `cargo test --doc` | Unit and integration tests, documentation examples |
| `cargo fmt`, `cargo clippy --all-targets` | Format, lint with warnings as errors |
| `cargo tree -e features` | Show which features pulled in which crates |
| `cargo vendor` | Copy crate sources for offline builds |
| `rustup update`, `rustup target add <triple>` | Update toolchains, add a cross-compile target |
| `&T`, `&mut T`, `move` | Shared borrow, exclusive borrow, take ownership into a closure |
| `Option<T>`, `Result<T, E>`, `?` | No nulls, errors as values, early return |
| `impl Trait for Type`, `T: Trait`, `dyn Trait` | Implement, bound a generic, dynamic dispatch |
| `Arc<Mutex<T>>`, `mpsc::channel(n)` | Shared state, bounded message passing |
| `tokio::spawn`, `select!`, `spawn_blocking` | Task, multiplex futures, offload blocking work |
| `CancellationToken`, `JoinSet` | Cancellation, wait for tasks (tokio-util and tokio) |
| `zenoh::open`, `declare_publisher`, `declare_subscriber` | Core Zenoh session API |
| `docker build -t <image> .`, `docker compose up -d` | Build the image, start the service |
| `kubectl apply -f manifests.yaml` | Apply the Deployment and Service |

## Sources

- [The Rust Programming Language](https://doc.rust-lang.org/book/): chapters 4, 9, 10, and 16 cover ownership, errors, generics, and concurrency.
- [Rust release notes](https://doc.rust-lang.org/stable/releases.html) and [releases.rs](https://www.releases.rs/): per-release dates, including the current 1.100.1 stable release.
- [The Cargo Book](https://doc.rust-lang.org/cargo/): manifests, workspaces, features, and the resolver.
- [Tokio tutorial](https://tokio.rs/tokio/tutorial): spawning, shared state, channels, I/O, and select.
- [Tokio shutdown guide](https://tokio.rs/tokio/topics/shutdown): the `ctrl_c`, `CancellationToken`, and `TaskTracker` pattern.
- [Tokio API reference](https://docs.rs/tokio/latest/tokio/): including cancellation-safety notes for `select!`.
- [Zenoh Rust API](https://docs.rs/zenoh/latest/zenoh/): sessions, builders, handlers, and key expressions.
- [Zenoh project](https://github.com/eclipse-zenoh/zenoh): the source, examples, CI workflow, and contribution rules.
- [thiserror](https://docs.rs/thiserror/latest/thiserror/): deriving typed error enums for library code.
- [Rust API Guidelines](https://rust-lang.github.io/api-guidelines/): the conventions reviewers apply to public Rust APIs.
- [Axum](https://docs.rs/axum/latest/axum/): the router and handler API the deploy section uses, and its current version.
- [Official Rust Docker image](https://hub.docker.com/_/rust): base image variants and tags, including the Debian codenames used in the deploy section.
- [Kubernetes liveness, readiness, and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): probe semantics and configuration fields.
- [Compose file reference](https://docs.docker.com/reference/compose-file/): the `healthcheck` and `restart` keys used in the deploy section.
