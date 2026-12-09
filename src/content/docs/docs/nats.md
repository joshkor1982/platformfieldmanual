---
title: "NATS Field Manual"
description: "Run NATS Server 2.15 with JetStream: core and durable delivery, streams and consumers, restart and backup, sites that keep working while disconnected, and the failures you will meet."
sidebar:
  label: "NATS"
  order: 52
---

Download the [NATS PDF](/field-manuals/nats.pdf) for offline use, the [EPUB](/field-manuals/epub/nats.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#nats-field-manual).

## About This Manual

This manual covers operating NATS from a shell: the difference between Core NATS delivery and durable JetStream acceptance, a single-server lab with a stream and a consumer, restart and backup, designing a site that keeps working while its uplink is down, subject permissions, and the failures you meet most. It is for an engineer who runs NATS servers, not for client library development. The lab needs two terminals, a writable scratch directory and free loopback ports 4222 and 8222; no Kubernetes cluster is required. [The Networking manual](/docs/networking/) and [the TLS Certificates manual](/docs/tls_certificates/) cover the connection paths and trust stores this manual assumes.

The manual was written against **NATS Server 2.15.3**, released 2026-11-11, and **NATS CLI 0.5.2**, released 2026-11-18, and checked against the official NATS documentation on 2026-12-09. The server (`nats-server`) and the command-line tool (`nats`) are separate programs with separate version numbers; pin both.

## What It Is

NATS is a messaging system built around one small server binary. Clients connect to a server and publish messages to **subjects**, dot-separated names such as `site-a.sensor-1.readings`. Other clients subscribe to subjects, with wildcards: `*` matches one token and `>` matches one or more tokens at the end, so `site-a.>` matches everything under site A. The server routes each message to the current subscribers.

That plain routing is **Core NATS**, and it stores nothing. If no subscriber is listening when a message is published, the message is gone. **JetStream** is the persistence layer built into the same server. A **stream** captures messages on chosen subjects and stores them on disk or in memory. A **consumer** is a server-side record of how one reader is progressing through a stream. An **acknowledgement** (ack) is a reply that confirms one specific step happened.

A concrete example: sensors publish readings on `site-a.*.readings`. A live dashboard subscribes with Core NATS and shows whatever arrives; a missed reading is replaced seconds later. An archiver needs every reading, so a stream captures `site-a.*.readings` and the archiver reads through a durable consumer. If the archiver restarts, it resumes where it left off.

NATS fits a platform as the message fabric between services and sites. The same server also offers request and reply, a key-value store and an object store; this manual covers Core NATS and JetStream streams. [The Event-Driven Architecture manual](/docs/event_driven/) compares NATS with Kafka, MQTT and Zenoh.

## Choose a Delivery Contract

Before configuring anything, decide what each kind of message must survive. That decision, not the server configuration, determines whether data is lost.

Core NATS delivers to subscribers that are connected now. **Queue groups**, where several subscribers share one queue name, spread messages across those members; they do not store anything for later. JetStream gives two different confirmations. A **publish acknowledgement** (PubAck) says the stream stored the message. A **consumer acknowledgement** says a reader finished handling a delivery. They answer different questions, and an application usually needs both.

Choose a contract per message type. A rapidly replaced position update may be useless after a few seconds, so Core NATS is enough. A provisioning command may need durable storage, a stable message ID and explicit handling of uncertain outcomes. Do not give every subject the same retention policy because it simplifies the first configuration.

## Install the Server and CLI

Both programs ship as single static binaries on GitHub, with a `SHA256SUMS` file per release. These steps are for Linux on x86-64; other platforms use the matching archive name.

Download the server archive:

```sh
curl -fLO https://github.com/nats-io/nats-server/releases/download/v2.15.3/nats-server-v2.15.3-linux-amd64.tar.gz
```

Download the release's checksum file:

```sh
curl -fLO https://github.com/nats-io/nats-server/releases/download/v2.15.3/SHA256SUMS
```

Check the archive against the checksum file. The output must end in `OK`:

```sh
sha256sum --ignore-missing -c SHA256SUMS
```

Extract the archive and install the binary:

```sh
tar -xzf nats-server-v2.15.3-linux-amd64.tar.gz && sudo install -m 0755 nats-server-v2.15.3-linux-amd64/nats-server /usr/local/bin/
```

The CLI comes from its own repository, `nats-io/natscli`, as `nats-0.5.2-linux-amd64.zip` with its own `SHA256SUMS`. Download, check and install it the same way.

Confirm the server version:

```sh
nats-server --version
```

Confirm the CLI version:

```sh
nats --version
```

For a quick experiment, the official container image runs the server without installing anything: `docker run -p 4222:4222 -p 8222:8222 nats:2.15.3 -js -m 8222`.

## Start a Loopback Lab

This lab runs one server bound to the local machine, with JetStream on, so you can watch delivery, storage and recovery without touching a network. Create a scratch directory, work inside it, and keep using the same directory for every later exercise.

Save this configuration as `server.conf`:

```text
server_name: lab-1
host: 127.0.0.1
port: 4222
http: 127.0.0.1:8222
jetstream {
  store_dir: "./data"
  max_memory_store: 64MB
  max_file_store: 256MB
}
```

`host` and `http` bind the client port and the monitoring port to loopback only. The configuration has no client authentication, which is why it must stay on loopback; never expose the monitoring port publicly. `store_dir` is relative to the directory you start the server from. Without the two size limits, JetStream may use up to 75 percent of memory and up to 1 TB of disk. The limits here suit a lab; size production limits from your own retention arithmetic (see Size Storage and Watch the Right Numbers).

Check the configuration without starting the server:

```sh
nats-server -t -c server.conf
```

A valid file prints `configuration file server.conf is valid`. Start the server in the foreground:

```sh
nats-server -c server.conf
```

In the second terminal, query the health endpoint:

```sh
curl --fail http://127.0.0.1:8222/healthz
```

A healthy server returns `{"status":"ok"}`. With JetStream enabled, this endpoint also checks that JetStream is running and that its streams and consumers are current, so it is more than a process check. It still does not write a message, so it does not prove a stream can accept one. If the server fails to start, read its first error line: a port already in use or an unwritable data directory must be fixed before anything else.

## Demonstrate Core Delivery

This exercise shows what "no storage" means in practice. Leave the server running.

In one terminal, subscribe to a lab subject:

```sh
nats --server nats://127.0.0.1:4222 sub lab.live
```

In another terminal, publish a value:

```sh
nats --server nats://127.0.0.1:4222 pub lab.live sample-001
```

The subscriber prints the message. Now stop the subscriber with Ctrl-C, publish `sample-002`, and start the subscriber again. `sample-002` never appears: nobody was subscribed when it was published. Publish `sample-003` to prove the connection still works. That separates "no history" from "broken connection".

Remember this when you evaluate an edge design. A client library can buffer outgoing messages while it reconnects, but that buffer lives in the client's memory, has its own size limit and is lost if the process dies. It is not a durable stream. Test the specific client library you use.

## Create a Bounded Stream

To keep messages for later readers, create a stream. JetStream must be enabled, as it is in the lab configuration.

Create a file-backed stream that captures `lab.events`, keeps at most 64 MiB or one hour of data, and refuses new messages when full. `--defaults` accepts default values for every setting not given on the command line:

```sh
nats --server nats://127.0.0.1:4222 stream add LAB --subjects lab.events --storage file --replicas 1 --retention limits --discard new --max-bytes 64MiB --max-age 1h --defaults
```

The settings mean:

| Setting | Lab value | Meaning |
| --- | --- | --- |
| `--subjects` | `lab.events` | Subjects the stream captures |
| `--storage` | `file` | Store on disk, not in memory |
| `--replicas` | `1` | One copy; no tolerance for losing this server's disk |
| `--retention` | `limits` | Keep messages until a size or age limit removes them |
| `--discard` | `new` | When full, refuse new messages instead of deleting old ones |
| `--max-bytes`, `--max-age` | `64MiB`, `1h` | The limits; the first one reached applies |

Discard new makes a full stream visible to publishers: their publish fails with `maximum bytes exceeded`. Discard old, the default, deletes the oldest message and reports success, which is right for a rolling window and wrong when you must keep history.

Inspect the stream:

```sh
nats --server nats://127.0.0.1:4222 stream info LAB
```

Publish with `--jetstream`, which waits for the stream's PubAck instead of firing and forgetting:

```sh
nats --server nats://127.0.0.1:4222 pub --jetstream lab.events event-001
```

The CLI prints `Stored in Stream: LAB Sequence: 1`. That reply is the only proof the message was stored. A plain `nats pub` to the same subject prints success even if no stream captures it; with `--jetstream`, a subject that no stream captures fails with `no responders available for request`. Applications should use their client library's JetStream publish call and handle its acknowledgement or error explicitly.

Publish two more events, `event-002` and `event-003`, and keep a list of the IDs the stream accepted. You need it for the restart exercise.

## Consume and Acknowledge

A **durable consumer** keeps its position on the server, so a reader can stop and restart without losing its place. This exercise shows how redelivery works when a reader fails to acknowledge.

Create a pull consumer (the reader asks for messages instead of having them pushed) with explicit acknowledgement, starting from the beginning of the stream, and a 30-second acknowledgement wait:

```sh
nats --server nats://127.0.0.1:4222 consumer add LAB WORKER --pull --ack explicit --deliver all --filter lab.events --wait 30s --defaults
```

`--wait` is the **ack wait**: how long the server waits for an acknowledgement before it delivers the message again. In production, set it from the real processing time, not this lab value.

Fetch one message without acknowledging it. `nats consumer next` acknowledges on receipt by default, so `--no-ack` matters here:

```sh
nats --server nats://127.0.0.1:4222 consumer next LAB WORKER --no-ack
```

Inspect the consumer. One message is now outstanding, waiting for an acknowledgement:

```sh
nats --server nats://127.0.0.1:4222 consumer info LAB WORKER
```

Wait longer than 30 seconds, then fetch again, this time acknowledging:

```sh
nats --server nats://127.0.0.1:4222 consumer next LAB WORKER --ack
```

Compare the `str seq` (stream sequence) and `tries` (delivery count) fields in the two outputs: the same stream sequence comes back with `tries` one higher. Run `consumer info` again and confirm the outstanding count fell. Identify messages by sequence number or ID, not by their position on the screen.

The CLI acknowledges as soon as it receives the message. A real application must acknowledge only after its work is durable, for example after its database transaction commits. A consumer that crashes after writing a database row but before acknowledging receives the same message again, and writes the row twice unless it detects duplicates.

## Make Application Effects Idempotent

Redelivery and publisher retries mean every consumer sees duplicates sooner or later, so the application has to make processing a message twice harmless. That property is **idempotency**.

Give each business event a stable ID before its first publish attempt, and reuse that ID when you retry after an uncertain timeout. A timeout does not mean the message was not stored; it can fire after the stream stored the message and only the PubAck was lost. Send the ID in the `Nats-Msg-Id` header and the stream drops a repeat within its **duplicate window**, two minutes by default:

```sh
nats --server nats://127.0.0.1:4222 pub --jetstream --header Nats-Msg-Id:evt-0001 lab.events event-004
```

Publish the same command again and the PubAck reports a duplicate instead of storing a second copy. The window covers retries; it does not replace long-lived uniqueness in the application or prove an external side effect happened once.

A database consumer can store the event ID and the state change in one transaction. If the ID already exists, it returns the earlier outcome and acknowledges the duplicate. The uniqueness check must match the real database topology: a unique index on each of several independent writable nodes does not stop two nodes accepting the same event.

When a database change must produce a message, use an **outbox**: write the message to a table in the same transaction as the business change, and let a separate process publish from that table until it gets a PubAck. [The Event-Driven Architecture manual](/docs/event_driven/) covers the outbox and idempotent consumer patterns in depth.

Treat ordering as a business requirement. Concurrent workers, retries and multiple producers can finish events in a different order from the one they were published in. Include a version or sequence number when stale updates must be rejected, and decide how to repair gaps rather than skipping them silently.

## Prove Restart and Recovery

A stream is only as good as what survives a restart, so test it. Record the stream and consumer state and your list of accepted IDs first.

Stop the server with Ctrl-C, start it again from the same directory with the same command, and inspect the stream and consumer:

```sh
nats --server nats://127.0.0.1:4222 stream info LAB
```

Accepted messages still within the stream's limits are present, and the consumer resumes from its last acknowledged position. Compare IDs, not only the message count. If you start the server from a different directory, the relative `store_dir` points at a new, empty store, which looks exactly like data loss.

A clean restart does not prove the data survives a power cut. JetStream relies on the operating system to flush writes to disk and forces a sync every two minutes by default (`sync_interval`). A single-replica stream can lose recently acknowledged messages if the machine loses power before they reach the disk. Set `sync_interval: always` in the `jetstream` block where unclean shutdowns are common, at a cost in throughput, or use three replicas across separate servers. Test abrupt failure separately, on disposable machines, and record which acknowledged messages survived.

Back up a stream with `nats backup stream`. Since CLI 0.5, `nats stream backup` and `nats stream restore` are deprecated aliases for the commands below. The backup includes durable consumer state by default:

```sh
nats --server nats://127.0.0.1:4222 backup stream LAB ./backups/lab
```

Check that the backup is complete and restorable:

```sh
nats backup validate ./backups/lab
```

Restore into a separate, isolated server, never over the original, by pointing `--server` at it:

```sh
nats --server nats://127.0.0.1:4223 backup restore stream ./backups/lab
```

Verify the restored payloads, stream configuration and consumer positions before you call the backup usable. [The Backup and Recovery manual](/docs/backup_recovery/) covers schedules, retention and restore testing in general.

## Design a Site That Can Disconnect

A site that must keep working without its uplink needs local durable storage and an explicit plan for catching up. NATS provides the pieces; this section is about putting them together.

A **leaf node** is a NATS server that opens an outbound connection to another NATS system (the hub) and bridges subject interest across it. Because the site dials out, the site needs no inbound firewall rule or public address. Leaf connections use port 7422 by default. A minimal pairing looks like this, on the hub:

```text
leafnodes {
  port: 7422
}
```

And on the site server, with its own JetStream **domain**, a name that keeps the site's JetStream API separate from the hub's:

```text
server_name: site-a-1
jetstream {
  store_dir: "/var/lib/nats"
  domain: site-a
}
leafnodes {
  remotes: [
    { url: "nats-leaf://hub.example.com:7422" }
  ]
}
```

Add TLS and credentials to the remote before it crosses any network you do not control; the leaf node reference lists the `tls` and `credentials` fields.

A leaf connection alone does not store anything that is published while it is down; Core messages for the hub are dropped. For durable local acceptance, run a stream at the site, in the site's domain. Then move retained data upstream with a **mirror** (a read-only copy of one stream) or a **source** (a stream that aggregates messages from other streams) on the hub, or with an application forwarding process. Record which side owns each subject, where each acknowledgement ends, and how you prevent a forwarding loop.

Do not stretch a replicated stream across a link that is expected to partition. A replicated stream needs a majority of its replicas (a **quorum**, two of three) to accept writes, so a site cut off from the majority stops accepting them. Local streams plus explicit asynchronous transfer usually fit better, at the cost of separate retention and conflict decisions on each side.

A reconnect can release a large backlog at once. Limit transfer so recovery traffic does not starve current traffic. Compare the IDs accepted at the site with the IDs accepted upstream, and report expired or discarded events explicitly: a healthy connection after the outage is not proof that everything arrived.

## Test Disconnection and Recovery

Prove the design before you rely on it. Use two isolated lab systems and a reversible way to cut only the link between them, keeping local management access and local storage intact. Define a finite set of events with unique IDs and a retention window longer than the test.

1. Publish a baseline batch and prove it arrives upstream.
2. Cut the link and confirm the cut independently, for example with the hub's `/leafz` monitoring endpoint.
3. Publish a second batch to the site's local stream and record each PubAck.
4. Restart the local application, leaving the site's storage intact.
5. Restore the link and wait for the transfer to finish.
6. Compare the accepted ID sets, duplicate counts and transfer delay.

Every event the contract promises must arrive, or a specific retention, capacity or delivery error must account for it. Run a separate test that fills the stream and prove publishers see the refusal the discard policy promises. Do not ignore error responses in the test harness; that hides exactly the failures the test exists to find.

Save the evidence before cleaning up. Purging or deleting a stream destroys its retained messages, so never use it as a troubleshooting shortcut on a live service.

## Secure Subjects and Operations

Once the server leaves loopback, every client needs an identity and a limited set of subjects. **Authentication** establishes who a client is. **Authorization** decides which subjects it may publish and subscribe to. **Accounts** give groups of users separate subject namespaces, so two teams can both use `orders.>` without seeing each other's messages. TLS protects the connection but does not limit subjects.

A user gets permissions in the `authorization` block. Writing an `allow` list denies everything not on it, and a `deny` entry wins over an `allow`:

```text
authorization {
  users: [
    {
      user: sensor-01
      password: "$2a$11$<bcrypt-hash>"
      permissions: {
        publish: { allow: ["site-a.sensor-01.>"] }
        subscribe: { allow: ["_INBOX.>"] }
      }
    }
  ]
}
```

Store a bcrypt hash, not the plain password; the server logs a warning when it finds plaintext passwords. Generate the hash with the CLI, which prompts for the password:

```sh
nats server passwd
```

A user with no `permissions` block can publish and subscribe to anything. Request and reply needs subscribe permission on the reply inbox, `_INBOX.>` by default, and JetStream clients need access to the JetStream API subjects under `$JS.API.>` for the streams they use. Test an allowed publish, a forbidden publish, an allowed subscription and a forbidden subscription for every new user; a client can connect successfully while every useful operation is rejected. Do not grant broad wildcards to make a health check pass.

Keep application users separate from monitoring and administrative identities, and protect credentials, signing keys and the monitoring port. Plan credential expiry and revocation for sites that run disconnected: an isolated server cannot learn about a revocation until it reconnects, so decide how long stale access may last and what the local emergency procedure is. [The Secrets manual](/docs/secrets/) covers keeping credentials out of configuration files in Git.

## Size Storage and Watch the Right Numbers

Storage for a stream follows from the accepted byte rate, the retention period and the replica count. For example, 200 events per second at 1 KiB each, kept for six hours, is 200 x 1024 x 21,600 bytes, about 4.1 GiB of payload per replica, before metadata. Add headroom and measure the real workload; this arithmetic is a starting estimate, not a benchmark.

Since NATS 2.15, each stream allows at most 1000 consumers by default (`default_max_consumers` in the `jetstream.limits` block, or `max_consumers` per stream). A single message is limited to 1 MB by default (`max_payload`). Plan for both before you hit them.

The numbers that matter in operation are the server's `/healthz` and `/jsz` monitoring endpoints, and for each consumer its pending messages and outstanding acknowledgements from `nats consumer info`. [The Observability manual](/docs/observability/) and [the Prometheus manual](/docs/prometheus/) cover turning them into alerts.

## When It Breaks

Each entry below starts with what you see, then the likely cause, the command that confirms it and the fix.

### JetStream Publish Fails With "No Responders"

Symptom: `nats pub --jetstream`, or a client's JetStream publish call, fails at once with `no responders available for request`.

Causes, most likely first: no stream captures the subject (a typo, or the stream's subject list does not match); JetStream is not enabled on the server; or the client is connected to a different account or domain than the stream.

List the streams and their subjects:

```sh
nats --server nats://127.0.0.1:4222 stream ls
```

Fix the subject or the stream's subject list. If the stream list is empty and the server should have JetStream, check its startup log for JetStream being enabled and for its storage directory.

### Publishes Fail With "Maximum Bytes Exceeded"

Symptom: publishes start failing with `maximum bytes exceeded` or `maximum messages exceeded`.

Cause: the stream uses discard new and has reached a limit. This is the policy working: it refuses new data rather than deleting stored data.

Compare the stream's current size with its limits:

```sh
nats --server nats://127.0.0.1:4222 stream info LAB
```

Find out why consumers or the retention period did not free space. Raise the limit only if the storage arithmetic supports it, or switch to discard old if losing the oldest data is acceptable for this subject.

### The Same Message Is Processed Again and Again

Symptom: a consumer handles the same message repeatedly, and its delivery count keeps rising.

Causes, most likely first: processing takes longer than the ack wait; the application never sends an acknowledgement on some path, such as an error branch; or the application crashes on that message every time.

Read the consumer's ack wait, outstanding acknowledgements and redelivery count:

```sh
nats --server nats://127.0.0.1:4222 consumer info LAB WORKER
```

Set the ack wait longer than the worst real processing time, or have the client send progress signals during long work. Make sure every code path acknowledges or rejects the message. Set a maximum delivery count (`--max-deliver`) so a message that always fails stops being redelivered, and alert on it.

### A Client Connects but Every Operation Is Refused

Symptom: the client connects, then publishes or subscriptions fail with `Permissions Violation for Publish to "<subject>"` or the equivalent for subscribe.

Cause: the user's `allow` list does not include the subject, or a `deny` entry matches it. Request and reply and JetStream calls also need the inbox and `$JS.API.>` subjects.

Reproduce the failing operation with the same credentials using `nats pub` or `nats sub` and read the exact subject in the error. Add the narrowest allow entry that covers it.

### A Subscriber Drops Messages as a Slow Consumer

Symptom: the server log reports a slow consumer, and the subscriber misses messages under load.

Cause: the subscriber's handler drains its pending buffer more slowly than messages arrive. When the buffer fills, messages are dropped, and the client reports it only through its asynchronous error callback.

Check the server's slow consumer counter:

```sh
curl -s http://127.0.0.1:8222/varz | grep slow_consumers
```

Make the handler faster or move work off it, spread the load with a queue group, or move the subject to a JetStream consumer that tracks progress. Always register the client library's error callback so these drops are visible.

### Stream Is Empty After a Restart

Symptom: after a restart, `nats stream ls` shows no streams, or the stream exists but holds nothing.

Causes, most likely first: the server started from a different directory with a relative `store_dir`; the configuration file used at startup is not the one you edited; or the messages expired under `--max-age` while the server was down.

Compare the `store_dir` in the running configuration with the directory that holds the data, and read the server's startup log, which names the storage directory it uses. Use an absolute `store_dir` in every non-lab configuration.

### A Leaf Node Shows Healthy but the Hub Sees Nothing

Symptom: the site server is up and its local clients work, but nothing from the site reaches the hub.

Causes, most likely first: the leaf remote is not connected (DNS, firewall, TLS or credentials); the leaf connection is bound to a different account than the site's publishers; or permissions on the remote deny the subjects.

Ask the site server whether every configured leaf remote is connected. With `leaf-remotes-connected=true`, available since 2.15.3, `/healthz` returns an error until all of them are:

```sh
curl --fail 'http://127.0.0.1:8222/healthz?leaf-remotes-connected=true'
```

Read the site server's log for the leaf connection error, and check the hub's `/leafz` endpoint for the site's connection and its account.

## Quick Reference

| Task | Command |
| --- | --- |
| Test a configuration file | `nats-server -t -c <file>` |
| Health check | `curl --fail http://<host>:8222/healthz` |
| Health including leaf remotes | `curl --fail 'http://<host>:8222/healthz?leaf-remotes-connected=true'` |
| Subscribe | `nats sub <subject>` |
| Core publish | `nats pub <subject> <payload>` |
| JetStream publish with PubAck | `nats pub --jetstream <subject> <payload>` |
| Publish with a dedupe ID | `nats pub --jetstream --header Nats-Msg-Id:<id> <subject> <payload>` |
| Create a stream | `nats stream add <name> --subjects <subjects> --storage file --discard new --max-bytes <size> --max-age <duration> --defaults` |
| List or inspect streams | `nats stream ls`, `nats stream info <name>` |
| Create a pull consumer | `nats consumer add <stream> <name> --pull --ack explicit --deliver all --wait <duration> --defaults` |
| Fetch without acknowledging | `nats consumer next <stream> <consumer> --no-ack` |
| Inspect a consumer | `nats consumer info <stream> <consumer>` |
| Back up a stream | `nats backup stream <stream> <dir>` |
| Validate a backup | `nats backup validate <dir>` |
| Restore a stream | `nats backup restore stream <dir>` |
| Hash a password | `nats server passwd` |

| Setting | Default |
| --- | --- |
| Client port | 4222 |
| Leaf node port | 7422 |
| `max_memory_store` | 75 percent of available memory |
| `max_file_store` | Up to 1 TB if available |
| `sync_interval` | 2 minutes |
| `max_payload` | 1 MB |
| Stream duplicate window | 2 minutes |
| Consumers per stream (`default_max_consumers`) | 1000 |

## Sources

- [NATS Server v2.15.3 release](https://github.com/nats-io/nats-server/releases/tag/v2.15.3): the release, its checksums and the `leaf-remotes-connected` health option.
- [NATS CLI v0.5.2 release](https://github.com/nats-io/natscli/releases/tag/v0.5.2): the CLI release and its checksums.
- [Upgrade to NATS 2.15](https://docs.nats.io/release-notes/upgrade-to-2.15): the 2.15 changes, including the default limit of 1000 consumers per stream.
- [JetStream concepts](https://docs.nats.io/concepts/jetstream): streams, consumers and acknowledgements.
- [Publishing to a stream](https://docs.nats.io/learn/jetstream/publishing): the PubAck contract, `nats pub --jetstream`, "no responders" and `Nats-Msg-Id` deduplication.
- [Shaping the stream](https://docs.nats.io/learn/jetstream/shaping-the-stream): limits, discard policies and their error messages.
- [Delivery and acknowledgment](https://docs.nats.io/learn/jetstream/delivery-and-acknowledgment): ack wait and redelivery.
- [Stream backup and restore](https://docs.nats.io/learn/backup-recovery/stream-backup-restore): `nats backup stream`, validation and restore.
- [Leaf nodes](https://docs.nats.io/learn/topologies/leaf-nodes): outbound leaf connections and the default port.
- [Authorization](https://docs.nats.io/learn/security/authorization): allow and deny lists, inbox permissions and permission violations.
- [Healthz endpoint reference](https://docs.nats.io/reference/system/monitor/healthz) and [`sync_interval` reference](https://docs.nats.io/reference/config/jetstream/sync_interval): health check options and disk sync behavior.
- [Slow consumers](https://docs.nats.io/learn/resilient-clients/slow-consumers): why subscribers drop messages and how clients report it.
- [NATS CLI source at v0.5.2](https://github.com/nats-io/natscli/tree/v0.5.2/cli): flags for `stream add`, `consumer add` and `consumer next`, and the deprecated `nats stream backup` alias.
