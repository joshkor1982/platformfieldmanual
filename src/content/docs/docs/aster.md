---
title: "Aster Field Manual"
description: "Evaluate Aster, an offline-first data mesh, in a lab: build it from source, run two nodes that publish while disconnected and catch up on contact, understand its identity and protection model, and read the failures you will meet."
sidebar:
  label: "Aster"
  order: 81
---

Download the [Aster PDF](/field-manuals/aster.pdf) for offline use, the [EPUB](/field-manuals/epub/aster.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#aster-field-manual).

## About This Manual

**Aster is an evaluation-stage reference implementation, not a production product.** Its README says so in a banner at the top, and as of 2026-12-12 the project has no tagged release, no published container images in a public registry, and no supported production provisioning workflow. This manual therefore teaches you how to evaluate Aster and run it in a lab: what problem it addresses, its data model and guarantees as documented, how nodes authenticate each other, how data is protected at the source and stored, how exchange happens on contact, and how to build and run a two-node lab that publishes while disconnected and catches up later. It leaves out application programming against the Rust, C, Go and Python interfaces, the Bluetooth Low Energy evaluation adapters, and the wire format. Read [the Event-Driven Architecture manual](/docs/event_driven/) first for delivery guarantees and idempotent consumers; this manual assumes those ideas. You need a Linux or macOS workstation with Git, a Rust toolchain installed through `rustup`, Python 3 and OpenSSL, and Docker only if you want to render the Compose model.

It was written against the `main` branch of [`defenseunicorns/aster`](https://github.com/defenseunicorns/aster) at commit `4e5be6c` (2026-12-11), workspace version **0.1.0-alpha.1**, licensed under **Apache-2.0**. The repository pins Rust **1.97.1** (minimum supported Rust 1.91), Iroh **1.6.0** and redb **5.0.1**. Defense Unicorns publishes the repository. Every command, flag, default and status statement was checked against the project's README, documentation, changelog and source on 2026-12-12. Anything the project lists as open or planned is marked that way here. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

Some networks cannot be trusted to stay up: a vehicle drives out of radio range, a satellite link drops for hours, a laptop sleeps between check-ins. Engineers call these **DIL** networks: disconnected, intermittent and limited. Most data systems assume a reachable server, so on a DIL network the application stops working exactly when the network does.

Aster is an open-source **offline-first data mesh** for those conditions. An application writes data to a **node** running beside it on the same machine. The node commits the write to its own disk and returns success without asking anyone else. Later, whenever two nodes manage to reach each other (directly, through a relay, or across several hops over hours or days) they authenticate, work out which items the other is missing, and transfer only those. Central servers and relays can help delivery, but none is required for the data to stay correct.

A concrete example. Two laptops, A and B, each run an Aster node. While they are apart, the operator on A writes a note; A's node stores it and says "committed locally". An hour later the laptops share a network. The nodes prove their identities, compare what they hold, and A sends the note. Neither side needed a server or lost the note. The lab later in this manual runs this exact story.

The rest of the manual depends on a few terms, all from the project's [core concepts](https://github.com/defenseunicorns/aster/blob/main/docs/concepts.md):

| Term | Meaning |
| --- | --- |
| Node | A durable local participant with its own store and identity, embedded in an application or running beside it. |
| Item | One piece of application data: a payload of bytes plus authenticated metadata. |
| Topic | What kind of data an item is, such as `chat.events`. Subscribers ask for topics. |
| Scope | Where an item may propagate, such as `mission/team/alpha`. It is an authorization boundary, not a label. |
| Data class | How copies of an item converge: State, Event, Record or Blob. |
| Contact | One authenticated synchronization session between two nodes. |
| Carrier | The link that moves opaque bytes for a contact. Today that is Iroh over UDP. |
| Mission | The administrative domain a set of nodes belongs to. An authority issues each node a provisioning bundle that names its identity and what it may route and read. |

Its README says Aster is not a message broker, database, VPN, radio manager or media transport, and that if every client can reliably reach one service, a conventional database or broker is simpler. [NATS](/docs/nats/), [MQTT](/docs/mqtt/) and [Zenoh](/docs/zenoh/) solve neighboring problems; [Choosing Aster](#choosing-aster) compares them.

## The Data Model and Its Guarantees

Before running anything, understand what a successful write means, because Aster's answer differs from a broker's. These guarantees come from the project's concepts and architecture documents.

**Publish is a local durable commit.** A successful publish means the item and its causal metadata are on the local node's disk. It does not mean any other node received it. The same call works online, through relays, or with no network at all.

**Every item has a data class**, and the class decides how disconnected updates converge:

| Class | Use It For | What Happens When Writers Disagree |
| --- | --- | --- |
| State | Current position, device health, active setting | Sequential values replace each other. Concurrent values converge to one deterministic current value; the losing versions stay recoverable. |
| Event | Messages, observations, audit entries | Append-only. Each publisher's entries keep their order, and a receiver can detect gaps in a publisher's sequence. There is no global order across publishers. |
| Record | Plans, forms, documents edited by disconnected writers | Concurrent versions are all kept until the application resolves them against the exact current set; a stale resolution fails. Aster never runs merge code for you. |
| Blob | Imagery, maps, attachments, large files | Immutable content split into chunks. Transfers resume after interruption; incomplete content stays hidden. |

**Causality, not clocks.** Aster records which update a writer had seen when it wrote. Wall-clock timestamps never decide whether one update replaces another, so a node with a wrong clock cannot overwrite newer data.

**Query and subscription are different.** A query returns what the local node already holds and never contacts peers. A subscription is a durable cursor with **at-least-once** delivery: the node may deliver an item more than once, so your application processes each delivery idempotently and acknowledges only after committing its own result. [The Event-Driven Architecture manual](/docs/event_driven/#idempotent-consumers) covers that pattern.

**Priority and time to live answer different questions.** Priority (Routine, Priority, Immediate or Flash) tells a constrained node what to send and keep first. Time to live (TTL) says when an item stops being useful; expired items are not forwarded. Finite TTL is implemented for Event and for Blob on Linux. State and Record are durable-only today.

**Deletion is a replicated tombstone** for State and Record, so a deletion travels like any other update.

**Emission policy restricts what a node sends.** `Normal` is the default. `AtLeast(priority)` holds back Events below a threshold. `ReceiveOnly` initiates no contacts and discloses no inventory while still accepting inbound synchronization. The project is explicit that `ReceiveOnly` is not a guarantee of radio silence.

**Storage is bounded.** Configured limits cap items, bytes, Blob depot size, subscriptions and in-flight work; a capacity error is a resource signal, not a network failure to retry.

The classes are not equally complete. Event has a live Rust API, the local agent API (Connect, gRPC and gRPC-Web) and the `asterctl` command line. State and Record have live Rust APIs and network reconciliation, but the agent does not serve them yet. Blob has Rust, agent and `asterctl` publish and read on Linux. The README's "Current implementation boundary" table is the authority on what is done and what is open.

## Identity and Authentication Between Nodes

A node never trusts a peer because it can reach it. Aster separates identities, and each proves something different.

The **carrier identity** is the endpoint ID of [Iroh](https://www.iroh.computer/docs), an open-source peer-to-peer QUIC library. It proves only "this is the endpoint I dialed".

The **mission identity** is a separate node ID issued in the provisioning bundle. After the carrier connects, the two nodes run Aster's own mission handshake, a four-flight exchange that combines classical and post-quantum algorithms (the project calls this hybrid-PQ). Only after both sides prove the expected mission ID does either side disclose what data it holds. A peer is configured with both identities together:

```text
CARRIER_ID@IP:PORT=MISSION_NODE_ID_HEX64
```

If the carrier ID is not in the configured list, the carrier refuses the connection. If the carrier matches but the mission ID does not, the node refuses the contact with a `mission identity mismatch` error.

Authorization sits above identity. A mission **authority** signs node credentials and an ordered chain of **controls**: grants, revocations and rekeys. A **route grant** lets a node store and forward protected items in a scope; a **content grant** lets it decrypt items for a topic. A relay holding only a route grant forwards data it cannot read. Revoking a node and rekeying a scope creates a new key epoch that excludes it from future data, though exclusion does not destroy keys already on a captured device.

A fourth credential protects the local application interface. The **application token** is a bearer token that lets a local program call the agent. It does not grant mission membership, and the mission bundle does not grant local API access.

Provisioning is the largest open item: production authority-side issuance is not provided yet. The bundles you create in a lab with `aster playground-init` are **unprotected reference** bundles, plaintext key material protected only by owner-only file permissions, for evaluation only.

## Protection at the Source

Many systems encrypt the link and store plaintext at each hop. Aster protects each item when it is created, and that protection stays with the item across every store and hop.

For the stock security profile (suite `0x0001`), the publishing node encrypts the payload with AES-GCM and signs the item with both an ECDSA P-256 signature and an ML-DSA post-quantum signature; a receiver requires both to verify. The signature covers the protected metadata (class, topic, scope, priority, TTL and publisher), not only the payload. A scope routing wrapper goes around that, and each contact adds a protected session on top. A receiving node verifies an item before it stores it or shows it to an application.

As a result, a relay with only a route grant forwards bytes it cannot decrypt, the final receiver knows who published an item even after three hops, and anyone on the path sees opaque fragments. The project's security document is equally clear about the limits: encryption does not hide endpoints, timing, packet sizes, radio energy or the fact that Aster is running; nothing implies FIPS 140-3 validation; and a captured device can read what it already had keys for.

A second profile, `0x0002` (classical P-256 over the QUIC transport's protection), is evaluation-only, limited to Event and control objects, and not selected by the stock commands.

## Durable Storage

Offline-first works only if the local store survives crashes, so each node keeps everything in its state directory.

| File or Store | What It Holds |
| --- | --- |
| `mesh.redb` | The node's transactional store: accepted items, ordered control effects, active policy, subscription cursors, route-only cached bytes and delivery state. [redb](https://github.com/cberner/redb) is an embedded key-value database written in Rust. |
| Blob depot | Encrypted Blob chunks beside the database, with redb recording which files are committed. |
| `identity.key` | The carrier identity key. |
| Mission bundle | The provisioning bundle, unprotected in a lab. |

Application payload plaintext is not written to the protocol store. On the client side, an `asterctl` **publication journal** records each numbered publish intent so a crash between "send" and "committed" can be recovered without publishing twice. The journal holds plaintext intents, so protect it like the data itself.

One rule about restores matters more than any other. Publisher counters must never roll backward, and the concepts document states that a node that loses its complete store must be reprovisioned with a new identity. Restoring an older copy of `mesh.redb` under the same identity risks exactly that rollback. [Back Up and Recover](#back-up-and-recover) explains what the project supports today.

## How Exchange Happens on Contact

Everything so far happens locally. When two nodes meet, they work in this order, from the [architecture document](https://github.com/defenseunicorns/aster/blob/main/docs/architecture.md):

1. **Authenticate the carrier.** Iroh connects to the exact configured endpoint over a direct path or a pinned relay.
2. **Authenticate the mission.** The hybrid handshake proves each side's mission ID. No inventory is disclosed before this succeeds.
3. **Reconcile controls.** The nodes exchange missing grants, revocations and rekeys, and commit a gap-free prefix of the control chain before any data moves. A revocation therefore takes effect before the revoked node can fetch anything new.
4. **Exchange receive interests.** Each side states which topics and scopes it wants, inside the protected session. An empty interest means receive nothing, not everything.
5. **Find the difference.** The nodes compare inventories with Negentropy, a range-based set reconciliation protocol that finds the items one side lacks without either side listing everything it holds. The comparison does not use timestamps, so clocks do not matter.
6. **Transfer and admit.** Missing items move in bounded pages. With a content grant, the receiver verifies the source signature and admits the item for applications. With a route grant only, it keeps the exact protected bytes for forwarding.

A contact can end at any point, and durable progress resumes on the next one; Blob transfers resume from receiver checkpoints. A contact between nodes that already hold the same items moves nothing.

Two consequences for operators. On the receiving node, a subscription for the topic and scope creates the receive interest; without it, contacts succeed and transfer nothing. And "last contact complete" in status describes the most recent negotiation, not convergence or current reachability.

## Relays, Direct Connections and Discovery

A contact needs a path. Aster offers several, each with a stated boundary from the [carriers and contacts guide](https://github.com/defenseunicorns/aster/blob/main/docs/transports.md):

| Path | How It Works | Boundary |
| --- | --- | --- |
| Direct | You configure each peer's carrier ID, address and mission ID. Iroh connects over UDP and QUIC. | No address lookup, no port mapping, no automatic failover between carriers. |
| Controlled Iroh relay | One HTTPS relay you name, with explicit trust: the built-in WebPKI roots or one to eight DER CA roots you supply. `--controlled-relay-only` disables direct IP. | No public or default relay, no insecure mode. The relay is transport infrastructure; it holds no Aster store or grant. |
| Payload-blind Event relay | A mission node with a route grant and no content grant, in the middle of a line of nodes. | Stores and forwards Event bytes it cannot read. Route-only Blob relaying is not implemented. |
| Nearby discovery | In discovery-enabled builds only, Iroh mDNS lookup runs for a window of 1 to 30 seconds (10 by default for `--discover-lan`). | Default off. Trusted LAN only; the project states it is not hostile-LAN or production discovery. |

Do not confuse the two relays. The controlled Iroh relay is a connection helper for when no direct path exists. The payload-blind Event relay is a full Aster node that holds data for later delivery, which is what makes multi-hop store-and-forward work.

Discovery advertises only the carrier identity and address hints, never mission IDs, topics or scopes, and it never grants admission. Bluetooth Low Energy has a Linux evaluation adapter for Event only; LoRa, serial and file carriers have no adapters.

## Run a Two-Node Lab

The fastest way to understand Aster is to watch it hold data while a peer is down and deliver it when the peer returns. This lab builds from source and runs on loopback, with no root and no second machine.

Clone the repository:

```console
$ git clone https://github.com/defenseunicorns/aster.git
```

Change into it:

```console
$ cd aster
```

The repository's `rust-toolchain.toml` pins Rust 1.97.1, so `rustup` installs that toolchain on the first build. Build the `aster` node command:

```console
$ cargo build --locked -p aster-node --bin aster
```

Build the local agent, which needs two feature flags:

```console
$ cargo build --locked -p aster-agent --bin aster-agent --features server,systemd-provider
```

Build the command-line client:

```console
$ cargo build --locked -p asterctl
```

### Run the Capability Tour

The project's scripted tour starts two real processes with separate stores. Node 0 publishes a Ping with no peers, a later contact carries it to node 1, node 1 answers with a Pong while offline, the Pong travels back, and a restart proves nothing is left to sync. If you use [mise](https://mise.jdx.dev/), run `mise install` and then `mise run tour`. Without mise, run the script directly; it builds `aster` itself:

```console
$ ASTER_TOUR_VIEW=plain sh tools/aster-tour.sh quick
```

A pass ends with a summary like this, with every phase marked complete:

```text
Final durable state
  Node  Role       App events  Relay cache  Controls applied/total  Control head
  ----  ---------  ----------  -----------  ----------------------  ------------
  n0    Origin     2           0            0/0                     0
  n1    Responder  2           0            0/0                     0
```

`sh tools/aster-tour.sh relay` adds a payload-blind middle node, and `sh tools/aster-tour.sh control` adds revocation and rekey. Run one tour at a time; they pick loopback ports automatically.

### Run Two Agents by Hand

Running two agents yourself shows what an operator touches. Lab key material must be owner-only, so set a strict file creation mask first:

```console
$ umask 077
```

Create a disposable two-node mission. This writes `node-0` and `node-1` directories, each with an identity key and an unprotected reference bundle that authorizes topic `mesh.messages` in scope `demo/playground`:

```console
$ ./target/debug/aster playground-init --nodes 2 --root ~/aster-lab/mission
```

Copy the four 64-character hex identities from the output; the next commands use them as placeholders:

```text
PLAYGROUND_NODE index=0 carrier_id=<node-0-carrier-id> mission_id=<node-0-mission-id>
PLAYGROUND_NODE index=1 carrier_id=<node-1-carrier-id> mission_id=<node-1-mission-id>
```

Create an application token for node 0:

```console
$ openssl rand -hex 32 > ~/aster-lab/mission/node-0/client.token
```

Create one for node 1:

```console
$ openssl rand -hex 32 > ~/aster-lab/mission/node-1/client.token
```

Start node 0 in its own terminal. It listens for mesh traffic on UDP 18183, serves the application API on loopback TCP 18181, and names node 1 as its peer:

```console
$ ./target/debug/aster-agent --state ~/aster-lab/mission/node-0 \
    --mesh-bind 127.0.0.1:18183 --listen 127.0.0.1:18181 \
    --mission-bundle-unprotected-reference ~/aster-lab/mission/node-0/mission.unprotected-reference.bundle \
    --client-token-file ~/aster-lab/mission/node-0/client.token \
    --peer '<node-1-carrier-id>@127.0.0.1:28183=<node-1-mission-id>' \
    --sync-ms 500
```

The agent prints a `READY` line with `mission_auth=hybrid-pq` and `provisioning=unprotected-reference`, then an `AGENT status=ready` line. Node 1 is not running yet, so node 0 is alone. In a second terminal, from the repository directory, check its status:

```console
$ ./target/debug/asterctl --token-file ~/aster-lab/mission/node-0/client.token --port 18181 status
```

Status shows `Sync: Awaiting authenticated contact` and zero contacts. Numbered publishing needs a client journal, created once and kept:

```console
$ ./target/debug/asterctl publication-init --journal ~/aster-lab/a-events.redb --client-id lab-a-events
```

Publish a note while node 1 does not exist:

```console
$ ./target/debug/asterctl --token-file ~/aster-lab/mission/node-0/client.token --port 18181 \
    publish --journal ~/aster-lab/a-events.redb --client-id lab-a-events \
    --topic mesh.messages --scope demo/playground --priority routine \
    "written while node 1 is offline"
```

The reply says `Committed locally`: durable here, delivered later. Now start node 1 in a third terminal, naming node 0 as its peer:

```console
$ ./target/debug/aster-agent --state ~/aster-lab/mission/node-1 \
    --mesh-bind 127.0.0.1:28183 --listen 127.0.0.1:28181 \
    --mission-bundle-unprotected-reference ~/aster-lab/mission/node-1/mission.unprotected-reference.bundle \
    --client-token-file ~/aster-lab/mission/node-1/client.token \
    --peer '<node-0-carrier-id>@127.0.0.1:18183=<node-0-mission-id>' \
    --sync-ms 500
```

Node 1 logs `CONTACT` lines as the nodes authenticate, but receives no Events, because it has no receive interest. Create a journal for node 1's reader:

```console
$ ./target/debug/asterctl publication-init --journal ~/aster-lab/b-reader.redb --client-id lab-b-reader
```

Subscribe node 1 to the topic and scope:

```console
$ ./target/debug/asterctl --token-file ~/aster-lab/mission/node-1/client.token --port 28181 \
    subscribe --scope demo/playground \
    --journal ~/aster-lab/b-reader.redb --client-id lab-b-reader \
    --operation-key lab-b-reader-001 mesh.messages
```

Within a few seconds, query node 1:

```console
$ ./target/debug/asterctl --token-file ~/aster-lab/mission/node-1/client.token --port 28181 \
    query --topic mesh.messages --scope demo/playground
```

The Event appears with node 0's identity as `Publisher`. A query on the receiver is the proof of delivery; a contact counter is not.

Now prove store-and-forward across a gap. Stop node 1 by sending it SIGTERM (`kill <pid>`) and wait for its `STOP lifecycle=complete` line. Publish a second note on node 0 with `--priority flash` and new text, using the same publish command. Restart node 1 with the same start command. A query on node 1 now returns both notes. Stop and restart node 0 the same way and query it: both notes are still there, read back from `mesh.redb`.

On macOS, the agent's `AGENT` line reports `blob_live=false`. The agent and `asterctl` Blob commands are implemented on Linux, so run the Blob part of an evaluation on a Linux host. When you finish, stop both agents and delete `~/aster-lab`.

## Deploy Aster

Three paths exist today: a source build (the lab above), an Ubuntu 24.04 Debian package, and a Docker Compose model; the project calls both packaged paths evaluation profiles, not production releases. Kubernetes does not apply: the repository has no Helm chart, no manifests and no operator, and the README lists Kubernetes deployment packaging as open work, with the local agent as the intended application boundary.

### From Source

Choose this for development and for labs on macOS or other Linux distributions. The `cargo build` commands in [Run a Two-Node Lab](#run-a-two-node-lab) produce all three binaries under `target/debug/`. The agent's individual flags use the development-only unprotected loader.

### With the Debian Package

The project builds an `aster` package (`0.1.0~alpha.1-1`) for Ubuntu 24.04 on `amd64` and `arm64` as a GitHub Actions workflow artifact; there is no apt repository. Install a reviewed package file after checking its checksum:

```console
$ sudo apt install ./aster_<version>_<arch>.deb curl openssl
```

The service `aster-agent.service` installs stopped and disabled. Configuration lives in `/etc/aster/agent.json`, with the API on `127.0.0.1:8181`, an unauthenticated health listener on `127.0.0.1:8182`, and the mesh on UDP 8183. Validate it before starting; silent exit status 0 is a pass:

```console
$ sudo -u aster /usr/bin/aster-agent --check-config /etc/aster/agent.json
```

After starting the service, check readiness:

```console
$ curl --fail --silent --output /dev/null http://127.0.0.1:8182/readyz
```

`readyz` proves local readiness, not peer connectivity. The [operator guide](https://github.com/defenseunicorns/aster/blob/main/docs/operator-guide.md) owns the full sequence of token, credential, peer and data checks.

### With Docker Compose

Choose this when a site already runs Docker Engine on Linux and can manage immutable, file-backed credential generations. The project ships its own model, [`docker/compose-agent/compose.yaml`](https://github.com/defenseunicorns/aster/blob/main/docker/compose-agent/compose.yaml), with a canonical [Compose operator procedure](https://github.com/defenseunicorns/aster/blob/main/docs/release/docker-compose.md); use those rather than a hand-written file, because the credential checks are the point. The model defines four services:

| Service | Role |
| --- | --- |
| `preflight` | Checks the configuration and credentials with no network and no state mount, then exits. |
| `aster-agent` | The node. Runs from a `scratch` image as the invoking user's numeric UID and GID, read-only root filesystem, all capabilities dropped, `restart: on-failure:3`, a built-in healthcheck, and state bind-mounted at `/var/lib/aster`. |
| `verify` | Makes an authenticated status call and compares the live credential generation with the selected one. |
| `asterctl` | A one-shot CLI container sharing the agent's network namespace. |

Images are not pulled from a registry. The `Build: Compose images` workflow produces per-architecture archives with `SHA256SUMS` and a `release-manifest.json`; you load them with `docker image load`, check each image ID against the manifest, and set `ASTER_AGENT_IMAGE_DIGEST` and `ASTER_ADMIN_IMAGE_DIGEST` to those IDs. Every service sets `pull_policy: never`, and mutable tags are never valid. The model also requires `ASTER_UID`, `ASTER_GID`, `ASTER_STATE_DIR`, `ASTER_TRANSFER_DIR`, `ASTER_AGENT_CONFIG_FILE`, `ASTER_AGENT_CONFIG_SHA256`, `ASTER_CREDENTIAL_GENERATION_DIR`, `ASTER_CREDENTIAL_POLICY_FILE`, `ASTER_TOKEN_INPUT` and a unique `COMPOSE_PROJECT_NAME`. With those set, render the model to confirm the inputs resolve:

```console
$ docker compose -f compose.yaml config --quiet
```

A missing input fails with a message such as `required variable ASTER_STATE_DIR is missing a value`. After the procedure's generation and policy steps, activate. Preflight runs first, and the agent starts only if it passes:

```console
$ docker compose -f compose.yaml up -d --force-recreate preflight aster-agent
```

Prove the live generation; a pass prints `VERIFY status=pass`:

```console
$ docker compose -f compose.yaml run --rm verify
```

Check the containers:

```console
$ docker compose -f compose.yaml ps
```

Ask the node for its status through the CLI service:

```console
$ docker compose -f compose.yaml run --rm asterctl --json status
```

One project deploys exactly one agent; never use `--scale` or share a state directory. The default model publishes no host port; to accept mesh traffic, add the shipped `compose.remote-mesh.yaml` override and set `ASTER_MESH_BIND_ADDRESS` to one host IPv4 address. No Docker host profile is qualified, including rootless Docker and Docker Desktop.

Treat all three paths as lab starting points. Beyond a lab you need protected provisioning (not yet delivered), credential custody from [the Secrets manual](/docs/secrets/), host hardening from [the Linux Hardening manual](/docs/linux_hardening/), and a UDP 8183 firewall plan from [the Networking manual](/docs/networking/).

## Operate Aster in a Lab

A lab that runs for weeks raises four questions: what changes between builds, what you can back up, which boundaries you tested, and how Aster behaves with no internet.

### Upgrade Between Builds

With no tagged releases, every upgrade is a move between source revisions, and the changelog's Unreleased section records the breaks: a Blob transfer change that requires both nodes to update, older custody store schemas that require recreating the store, and an unreleased Blob pack format with no migration promise. Nodes negotiate the highest protocol version both support on each contact, so Event keeps working across versions while Blob needs both ends upgraded. Read the changelog first, upgrade a lab mission's nodes together, and keep the old binaries until the new ones pass the tour.

### Back Up and Recover

The project does not yet supply a tested method to back up and restore a node's application state, and its Compose procedure says not to claim copied state recovery until one exists. It documents only backup of a Compose credential generation: stop the agent, copy, checksum and encrypt the generation directory, and test the restore. Never copy `mesh.redb` while the agent runs. Restoring an old store under the same identity can roll back publisher counters (see [Durable Storage](#durable-storage)), so a node that loses its store is reprovisioned. In practice the other nodes are your copy: anything a peer holds returns on the next contact. [The Backup and Recovery manual](/docs/backup_recovery/) covers restore testing in general.

### Check the Security Boundaries

The security document lists the production gates not yet met, including protected provisioning, a key custody backend, hostile-LAN discovery and physical-network acceptance; state which ones your evaluation did not cover. Keep the application listener on loopback (`asterctl` refuses other hosts because the local API is plaintext), and keep the bundle, identity key, token and journals owner-only. `aster zeroize` overwrites and truncates the mission bundle and carrier key and locks the store; the project calls it bounded software erasure, not proof that backups, swap or media are clean.

### Run Disconnected

The runtime needs no outside service: the default Iroh endpoint installs no address lookup, public DNS lookup is disabled, there is no public relay fallback, and the agent's Protobuf schema is checked in. Building needs the network once, for Cargo dependencies. For an air-gapped site, follow the Compose procedure's disconnected path: download the image archives on a connected staging system, move the whole directory under site policy, and run `sha256sum --check SHA256SUMS` before loading anything. A checksum is not a signature.

## When It Breaks

### The Receiving Node Never Shows the Event

Symptom: the publisher says `Committed locally` and contacts succeed, but the receiver's query is empty. Likely causes, in order: no subscription on the receiver, so its receive interest is empty; peer lines that are not reciprocal or carry a wrong address; or no content grant for the topic. List the receiver's subscriptions:

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> subscriptions
```

Create the missing subscription with `asterctl subscribe`; matching Events move on the next contact. Then confirm each node's `--peer` names the other's carrier ID, reachable address and mission ID.

### Publish Is Refused as Permission Denied

Symptom: `Numbered publication failed: permission_denied`. Cause: the mission bundle does not authorize that topic and scope for this node. A playground bundle authorizes only `mesh.messages` in `demo/playground`. Use an authorized topic, or have the authority issue a bundle that grants the one you need. Then clear the failed sequence, as the next entry explains.

### Every New Publish Fails Because the Journal Has Pending Work

Symptom: after a failed publish, `asterctl publish` refuses with `journal contains pending work; use publication-recover, then publication-retry or publication-abandon`. Cause: the journal keeps the earlier intent so it is never silently lost or duplicated; it holds at most eight unacknowledged entries. Inspect it:

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> publication-recover --journal <journal> --client-id <client-id>
```

Retry an intent that should succeed with `publication-retry --sequence <n>`. Permanently drop one that can never succeed, such as a denied topic:

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> publication-abandon --sequence <n> --journal <journal> --client-id <client-id>
```

Do not delete or reinitialize the journal to get past this; that loses the record of what was sent.

### Contacts Fail With a Mission Identity Mismatch

Symptom: the agent logs `CONTACT ... status=error error=mission identity mismatch: expected <id>, authenticated <id>` and failed contacts rise. Cause: the `--peer` line pairs the right carrier ID with the wrong mission ID, often one from an older mission. The log shows both values; correct the peer line and restart the agent.

### The Agent Exits Because the Bundle Is Readable by Others

Symptom: the agent prints `ERROR unprotected reference mission bundle is accessible beyond its owner` and exits. Cause: the bundle file is readable by group or others, often from a default `umask` of `022` or `002`. Fix the mode:

```console
$ chmod 600 <bundle-file>
```

Set `umask 077` before creating lab material so this does not recur.

### The Agent Will Not Start Because the Store Has an Owner

Symptom: a start right after a stop fails with `ERROR store already has a writable owner`. Likely causes: the previous process is still shutting down, or a second process points at the same state directory. Check for a running agent:

```console
$ pgrep -fl aster-agent
```

Wait for the old process's `STOP lifecycle=complete` line before restarting. Give every node its own state directory; two processes never share one.

### Inspect Fails After a Crash

Symptom: `aster inspect --state <dir>` prints `redb storage error: Database repair aborted` after a node was killed abruptly, for example when its output pipe closes or the host loses power. Cause: the store was not closed cleanly, and inspection opens it without performing a repair. Start the node normally; the writable open repairs the store, and the data written before the crash is still there. Stop it cleanly and inspect again.

### The CLI Cannot Reach or Authenticate to the Agent

Symptom: `GetStatus failed: unavailable` or `unauthenticated`. `unavailable` means nothing answers: the agent is stopped, or `--port` does not match its `--listen` (default 8181). `unauthenticated` means the token file differs from the agent's `--client-token-file`. Tokens under 32 characters and non-loopback `--host` values are rejected before any call.

### Status Reports a Complete Contact While the Peer Is Down

Symptom: you stopped a peer, yet status still reads `Sync: Last contact complete`. This is expected: the field describes the last successful negotiation. Watch `Failed contacts`, which rises while the peer is unreachable, and prove delivery with a query on the receiver.

### Blob Commands Fail on a Mac or After an Upgrade

Symptom: Blob publish or read fails, or Blob transfers stop between nodes. Causes, in order: the agent is not on Linux (its `AGENT` line reports `blob_live=false`); `storage.blob_depot` limits are smaller than the object (the 64 MiB example cannot admit an 800 MiB file); or only one node was upgraded across a Blob change. Use Linux, size the depot, and upgrade both ends together.

### Compose Preflight Fails Before the Agent Starts

Symptom: `docker compose up` stops at `preflight`, or Compose refuses to render. Likely causes: an unset required variable, an `ASTER_AGENT_CONFIG_SHA256` that no longer matches an edited `agent.json`, a credential file with the wrong owner or a mode other than `0400` or `0600`, or an image not loaded locally. Render the model to catch the first case:

```console
$ docker compose -f compose.yaml config --quiet
```

Recompute the hash after every edit, fix ownership and modes, and load the images. Do not use `docker compose restart` for credential changes; it does not apply new configuration.

## Choosing Aster

The choice is real only when disconnection is normal rather than an outage. If clients can usually reach a broker, start with [NATS](/docs/nats/): leaf nodes with local JetStream streams keep a site accepting writes while its uplink is down, though you design the catch-up yourself. [MQTT](/docs/mqtt/) fits devices that already speak it, one broker per site. [Zenoh](/docs/zenoh/) fits live, high-rate data between peers and routers. Libraries built on CRDTs (conflict-free replicated data types) merge concurrent edits automatically; Aster's Record class keeps every concurrent version for the application to resolve, which suits data where a wrong automatic merge is worse than a visible conflict. The Bundle Protocol of delay-tolerant networking ([RFC 9171](https://www.rfc-editor.org/rfc/rfc9171)) is the standards-track approach to store-and-forward across intermittent links; Aster does not implement it. Consider Aster when you need source-authenticated, end-to-end protected items that cross several intermittent hops, relays that forward without reading, and convergence that never trusts a clock, and when you can accept an evaluation-stage project with open provisioning work.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `cargo build --locked -p aster-node --bin aster` | Build the node command |
| `cargo build --locked -p aster-agent --bin aster-agent --features server,systemd-provider` | Build the local agent |
| `cargo build --locked -p asterctl` | Build the CLI |
| `sh tools/aster-tour.sh quick` (or `mise run tour`) | Two-node offline Ping and Pong tour |
| `aster playground-init --nodes 2 --root <dir>` | Disposable evaluation mission and bundles |
| `aster inspect --state <dir>` | Read a stopped node's store counts |
| `asterctl --token-file <f> --port <p> status` | Node, peer, storage and delivery status |
| `asterctl ... publish --journal <j> --client-id <id> --topic <t> --scope <s> --priority routine "<text>"` | Publish an Event |
| `asterctl ... query --topic <t> --scope <s>` | Query local Events |
| `asterctl ... subscribe --scope <s> --journal <j> --client-id <id> --operation-key <k> <topic>` | Create the receive interest |
| `asterctl ... publication-recover` / `publication-retry` / `publication-abandon` | Resolve pending journal entries |
| `docker compose -f compose.yaml config --quiet` | Render the Compose model |
| `docker compose -f compose.yaml run --rm verify` | Prove the live credential generation |

| Setting | Lab or Example Value | Meaning |
| --- | --- | --- |
| `--peer` | `CARRIER_ID@IP:PORT=MISSION_NODE_ID_HEX64` | One configured peer with both identities |
| `application.listen` | `127.0.0.1:8181` | Local API, loopback only |
| `health.listen` | `127.0.0.1:8182` | `/livez` and `/readyz`, unauthenticated |
| `mesh.bind` | `0.0.0.0:8183` | UDP mesh listener |
| `mesh.sync_interval_ms` | `500` | Synchronization interval, 1 to 60000 ms |
| `mesh.emission_policy` | `normal` | `normal` or `receive_only` in the agent configuration; restart to change |
| Priorities | Routine, Priority, Immediate, Flash | Scheduling and storage-pressure intent |

## Sources

- [Aster repository and README](https://github.com/defenseunicorns/aster): evaluation-stage status, data classes, the current implementation boundary, integration surfaces and the Apache-2.0 license.
- [Core concepts](https://github.com/defenseunicorns/aster/blob/main/docs/concepts.md): items, topics and scopes, publish semantics, query versus subscription, causality, TTL, priority, emission policy and the rollback rule.
- [Architecture](https://github.com/defenseunicorns/aster/blob/main/docs/architecture.md): the runtime trust path, the contact sequence, Negentropy reconciliation and the identity and authorization layers.
- [Security architecture and threat model](https://github.com/defenseunicorns/aster/blob/main/docs/security.md): source protection, security profiles, provisioning custody, relay roles and open production gates.
- [Carriers and contacts](https://github.com/defenseunicorns/aster/blob/main/docs/transports.md): direct Iroh, the controlled relay, nearby discovery bounds and carrier status.
- [Capability tour](https://github.com/defenseunicorns/aster/blob/main/docs/quickstart/capability-tour.md): the two-node, relay and control tours and their expected output.
- [Operator guide](https://github.com/defenseunicorns/aster/blob/main/docs/operator-guide.md): the Debian package and Compose runbooks, peers, subscriptions, journals and Blob checks.
- [Docker Compose container delivery](https://github.com/defenseunicorns/aster/blob/main/docs/release/docker-compose.md): image import and verification, credential generations, activation, backup scope and disconnected transfer.
- [asterctl README](https://github.com/defenseunicorns/aster/blob/main/crates/asterctl/README.md): CLI commands, options and defaults.
- [Changelog](https://github.com/defenseunicorns/aster/blob/main/CHANGELOG.md): unreleased breaking changes and security fixes.
- [Iroh documentation](https://www.iroh.computer/docs): the QUIC peer-to-peer carrier and its endpoint identity.
- [Negentropy](https://github.com/hoytech/negentropy): the range-based set reconciliation protocol.
- [redb](https://github.com/cberner/redb): the embedded database behind each node's store.
- [RFC 9171, Bundle Protocol Version 7](https://www.rfc-editor.org/rfc/rfc9171): the delay-tolerant networking standard used for comparison.
