---
title: NATS Field Guide
description: "NATS for the field: core pub/sub, JetStream persistence, leaf nodes for disconnected sites, a minimal setup, the things that bite, and when to pick it."
sidebar:
  order: 6
  badge: { text: 'solid', variant: 'success' }
---

NATS is a single Go binary (about 20 MB) that does fire-and-forget pub/sub, request/reply,
and, with **JetStream** enabled, durable streams, key-value buckets, and an object store. Its
**leaf nodes** let a site run a full local server that keeps working while cut off and bridges
to a hub when the link returns. For a hub with many intermittently connected sites, it is the
strongest general-purpose answer in the field.

Current as of late 2026: **nats-server 2.15**, **natscli 0.5**.

## The model in five lines

- **Subjects** are `.`-separated: `site-a.radar-1.tracks`. Wildcards: `*` one token, `>` the
  rest.
- **Core NATS** is at most once. No subscriber connected, no delivery, no error.
- **Request/reply** is built in: publish with a reply subject, get one answer, with a timeout.
- **JetStream** captures subjects into **streams** (persisted to file or memory) and serves them
  through **consumers** (push or pull, with acknowledgment, redelivery, and replay by sequence
  or time). KV and object store are built on streams.
- **Leaf nodes** extend a hub's subject space to a remote server over one outbound connection.
  The leaf serves local clients on its own and forwards interest across when connected.

## Minimal working setup

Start a server with JetStream from the official image (for a quick test):

```sh
docker run -d --name nats -p 4222:4222 nats:2.15.2 -js
```

Install the CLI (`nats`) from the natscli releases, then add a stream that captures every
track subject at site A:

```sh
nats stream add TRACKS --subjects "site-a.*.tracks" --storage file --max-age 24h --defaults
```

Publish a record into it:

```sh
nats pub site-a.radar-1.tracks '{"id":"t-001"}' --jetstream
```

Add a durable pull consumer with explicit acknowledgment:

```sh
nats consumer add TRACKS archive --pull --ack explicit --defaults
```

Fetch the next message as that consumer:

```sh
nats consumer next TRACKS archive
```

Inspect the stream (message count, bytes, first and last sequence):

```sh
nats stream info TRACKS
```

### A site leaf node

On the hub, `/etc/nats/hub.conf` opens a leaf node listener (7422 is the default leaf port):

```text
server_name: hub-01
jetstream { store_dir: "/var/lib/nats" }

leafnodes {
  port: 7422
  tls {
    cert_file: "/etc/nats/tls/hub.pem"
    key_file: "/etc/nats/tls/hub.key"
    ca_file: "/etc/nats/tls/ca.pem"
    verify: true
  }
}
```

On the site, `/etc/nats/leaf.conf` dials out, so the site needs no inbound port:

```text
server_name: site-a-leaf
jetstream {
  store_dir: "/var/lib/nats"
  max_file_store: 20G
  domain: site-a
}

leafnodes {
  remotes = [
    {
      url: "tls://hub-01.example.test:7422"
      tls {
        cert_file: "/etc/nats/tls/site-a.pem"
        key_file: "/etc/nats/tls/site-a.key"
        ca_file: "/etc/nats/tls/ca.pem"
      }
    }
  ]
}
```

With `verify: true`, the hub accepts only leaf connections presenting a certificate signed by
your CA. When you adopt NATS decentralized (JWT) authentication, add a `credentials` file to
the remote so the leaf also binds to a specific account.

Run each with `nats-server -c <file>` under systemd. The JetStream `domain` keeps the site's
streams separate from the hub's, so a stream at the site and a stream at the hub do not try
to form one RAFT group across a link that drops. To move data from site to hub, create a hub
stream that **sources** from the site stream; JetStream replicates the backlog when the leaf
reconnects. That is store-and-forward without writing any code.

## What bites you

:::danger[The four that cost hours]
- **Core NATS drops silently.** A publish with no matching subscriber succeeds and vanishes.
  If the data matters, it goes into a JetStream stream and the publisher uses
  `--jetstream` (or the JetStream publish API) so it gets an acknowledgment with a stream
  sequence. A plain publish is never proof of anything.
- **Slow consumers get disconnected.** The server protects itself: a core subscriber whose
  pending buffer overflows is cut off, and the server logs "slow consumer." The client often
  reconnects and repeats. Use JetStream pull consumers for anything that cannot keep up at
  peak, and watch the slow consumer counter in `/varz` on the monitoring port.
- **Clustered JetStream needs a quorum.** An R3 stream on a three-node cluster survives one
  node loss and stops accepting writes at two. On a two-node site, you cannot have a quorum,
  so either run one node with R1 and good backups or three nodes. Do not stretch a JetStream
  cluster across a WAN; use leaf nodes and domains instead.
- **Subjects can belong to only one stream.** Two streams with overlapping subject filters
  are refused at creation. Plan the subject hierarchy so each stream owns a clean subtree, or
  you will be renaming subjects in production.
:::

Also worth knowing:

- `max_payload` defaults to 1 MB. Raise it modestly or use the object store; do not push
  imagery through subjects.
- Accounts are the isolation boundary. Put each tenant or trust domain in its own account and
  export or import only the subjects that cross, instead of relying on subject naming.
- Enable the monitoring port (`-m 8222` or `http_port: 8222`), bind it to a management
  interface, and scrape it. `/varz`, `/connz`, `/jsz`, and `/leafz` answer most incident
  questions.

## When to pick NATS

Pick it when you want one small binary for pub/sub, request/reply, and durable streams; when
sites disconnect for long periods and must catch up automatically (leaf nodes plus JetStream
sourcing); and when the team wants low operational weight. Pick Kafka instead when the hub
needs a large, long-retention log with heavy stream processing and the Kafka ecosystem
(Connect, Debezium). Pick Zenoh when nodes on a LAN should talk peer-to-peer without any
server. See [Choosing a Transport](/manual/data-engineering/choosing-a-transport/).
