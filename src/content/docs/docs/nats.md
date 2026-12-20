---
title: "NATS Field Manual"
description: "Run NATS Server 2.15 with JetStream: core and durable delivery, streams and consumers, restart and backup, sites that keep working while disconnected, and the failures you will meet."
sidebar:
  label: "NATS"
  order: 93
---

Download the [NATS PDF](/field-manuals/nats.pdf) for offline use, the [EPUB](/field-manuals/epub/nats.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#nats-field-manual).

## About This Manual

This manual is for an engineer who runs NATS servers from a shell, not for client library development. It takes you from Core NATS delivery through durable JetStream storage, acknowledgement and recovery in a single-server lab, then to deployment, subject permissions and a site that keeps working while its uplink is down. [The Networking manual](/docs/networking/) and [the TLS Certificates manual](/docs/tls_certificates/) cover the connection paths and trust stores this manual assumes.

The manual was written against **NATS Server 2.15.3**, released 2026-11-11, and **NATS CLI 0.5.2**, released 2026-11-18, and checked against the official NATS documentation on 2026-12-12. The server (`nats-server`) and the command-line tool (`nats`) are separate programs with separate version numbers; pin both. The Deploy NATS section was checked against NATS Helm chart **2.15.3**, which installs NATS Server 2.15.3 by default, and the `nats:2.15.3-alpine` container image.

- New to NATS? Read [Purpose and Scope](#purpose-and-scope), then work through the lab from [Install the Server and CLI](#install-the-server-and-cli).
- Putting a server into service? Go to [Deploy NATS](#deploy-nats), then [Secure Subjects and Operations](#secure-subjects-and-operations).
- Something failing now? Go to [Failure Modes and Fixes](#failure-modes-and-fixes).

## Purpose and Scope

NATS is a messaging system built around one small server binary. Clients connect to a server and publish messages to **subjects**, dot-separated names such as `site-a.sensor-1.readings`. Each dot-separated part is a **token**, so that subject has three tokens. Other clients subscribe to subjects, with wildcards: `*` matches exactly one token, and `>` matches one or more tokens at the end. For example, `site-a.*.readings` matches `site-a.sensor-1.readings`, and `site-a.>` matches every subject that starts with `site-a.`. The server routes each message to the current subscribers.

That plain routing is **Core NATS**, and it stores nothing. If no subscriber is listening when a message is published, the message is gone. **JetStream** is the persistence layer built into the same server. A **stream** captures messages on chosen subjects and stores them on disk or in memory. A **consumer** is a server-side record of how one reader is progressing through a stream. An **acknowledgement** (ack) is a reply that confirms one specific step happened.

A concrete example: sensors publish readings on `site-a.*.readings`. A live dashboard subscribes with Core NATS and shows whatever arrives; if it misses a reading, a new one replaces it seconds later. An archiver needs every reading, so a stream captures `site-a.*.readings` and the archiver reads through a durable consumer. If the archiver restarts, it resumes where it stopped. The figure follows one reading through both paths in the same server.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/nats-light.svg" alt="One NATS server handling one publish two ways. 1: sensor-1 publishes a reading on the subject site-a.sensor-1.readings. 2: Core NATS routing matches the subject and forwards a copy to the live dashboard, which subscribes to site-a.*.readings. Core NATS stores nothing, so a subscriber that is not connected now misses the message. 3: in the same server, the JetStream stream READINGS captures site-a.*.readings and stores the message on disk. 4: the stream returns a publish acknowledgement, PubAck, to sensor-1 to confirm it is stored. 5: the durable consumer, the server's record of one reader's progress, takes the next stored message. 6: it delivers the message to the archiver, and the archiver acknowledges it. The consumer records that position, so an archiver that restarts resumes where it stopped." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/nats-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Core NATS hands the reading only to subscribers connected right now and keeps nothing. JetStream stores it, confirms storage with a PubAck, and the consumer remembers how far the archiver got.</figcaption>
</figure>

NATS fits a platform as the message layer between services and sites. The same server also offers request and reply, a key-value store and an object store; this manual covers Core NATS and JetStream streams. [The Event-Driven Architecture manual](/docs/event_driven/) compares NATS with [Kafka](/docs/kafka/), [MQTT](/docs/mqtt/) and [Zenoh](/docs/zenoh/).

## Choose a Delivery Contract

Before you configure anything, decide what each kind of message must survive. That decision, not the server configuration, determines whether data is lost.

Core NATS delivers to subscribers that are connected now. **Queue groups**, where several subscribers share one queue name, spread messages across those members; they do not store anything for later. JetStream gives two different confirmations. A **publish acknowledgement** (PubAck) says the stream stored the message. A **consumer acknowledgement** says a reader finished handling a delivery. They answer different questions, and an application usually needs both.

Choose a contract per message type. A position update is replaced by a newer one within seconds, so an old one has no value and Core NATS is enough. A provisioning command may need durable storage, a stable message ID and explicit handling of uncertain outcomes. Do not give every subject the same retention policy only because it makes the first configuration shorter.

## Install the Server and CLI

The lab in the next sections needs both programs on your machine. Both ship as single static binaries on GitHub, with a `SHA256SUMS` checksum file per release. These steps are for Linux on x86-64; other platforms use the matching archive name.

Download the server archive:

```console
$ curl -fLO https://github.com/nats-io/nats-server/releases/download/v2.15.3/nats-server-v2.15.3-linux-amd64.tar.gz
```

Download the server release's checksum file:

```console
$ curl -fLO https://github.com/nats-io/nats-server/releases/download/v2.15.3/SHA256SUMS
```

Check the archive against the checksum file. The output must end in `OK`:

```console
$ sha256sum --ignore-missing -c SHA256SUMS
```

Extract the archive:

```console
$ tar -xzf nats-server-v2.15.3-linux-amd64.tar.gz
```

Install the binary:

```console
$ sudo install -m 0755 nats-server-v2.15.3-linux-amd64/nats-server /usr/local/bin/
```

The CLI comes from its own repository, `nats-io/natscli`, with its own checksum file. Download the CLI archive:

```console
$ curl -fLO https://github.com/nats-io/natscli/releases/download/v0.5.2/nats-0.5.2-linux-amd64.zip
```

Download the CLI checksum file under a different name, so it does not overwrite the server's `SHA256SUMS`:

```console
$ curl -fL -o natscli-SHA256SUMS https://github.com/nats-io/natscli/releases/download/v0.5.2/SHA256SUMS
```

Check the CLI archive. The output must end in `OK`:

```console
$ sha256sum --ignore-missing -c natscli-SHA256SUMS
```

Extract the CLI archive:

```console
$ unzip nats-0.5.2-linux-amd64.zip
```

Install the CLI binary:

```console
$ sudo install -m 0755 nats-0.5.2-linux-amd64/nats /usr/local/bin/
```

Confirm the server version:

```console
$ nats-server --version
```

Confirm the CLI version:

```console
$ nats --version
```

For a quick experiment without installing the server, run the official container image. This starts a throwaway server with JetStream (`-js`) and monitoring on port 8222 (`-m 8222`); its data is gone when the container is removed:

```console
$ docker run -p 4222:4222 -p 8222:8222 nats:2.15.3 -js -m 8222
```

The With Docker Compose part of Deploy NATS runs the same server with a volume, so its data survives a restart.

## Start a Loopback Lab

With both programs installed, you can run one server bound to the local machine, with JetStream on. You watch delivery, storage and recovery without touching a network or a Kubernetes cluster. The lab needs three terminals and free loopback ports 4222, 4223, 8222 and 8223. Create a writable scratch directory, work inside it, and use the same directory for every later exercise.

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

`host` binds the client port, and `http` binds the monitoring port, to loopback only. The configuration has no client authentication, which is why it must stay on loopback; never expose the monitoring port publicly. `store_dir` is relative to the directory you start the server from. Without the two size limits, JetStream may use up to 75 percent of memory and up to 1 TB of disk. The limits here suit a lab; size production limits from your own retention arithmetic (see Size Storage and Watch the Right Numbers).

Check the configuration without starting the server:

```console
$ nats-server -t -c server.conf
```

A valid file prints `configuration file server.conf is valid`. Start the server in the foreground:

```console
$ nats-server -c server.conf
```

In the second terminal, query the health endpoint:

```console
$ curl --fail http://127.0.0.1:8222/healthz
```

A healthy server returns `{"status":"ok"}`. With JetStream enabled, this endpoint also checks that JetStream is running and that its streams and consumers are current, so it is more than a process check. It does not write a message, so it does not prove a stream can accept one. If the server does not start, read its first error line; [The Server Exits at Startup](#the-server-exits-at-startup) covers the common causes.

## Demonstrate Core Delivery

The server is running in the first terminal. This exercise shows what "Core NATS stores nothing" means in practice.

In the second terminal, subscribe to a lab subject:

```console
$ nats --server nats://127.0.0.1:4222 sub lab.live
```

In the third terminal, publish a value:

```console
$ nats --server nats://127.0.0.1:4222 pub lab.live sample-001
```

The subscriber prints the message. Now stop the subscriber with Ctrl-C, publish `sample-002`, and start the subscriber again. `sample-002` never appears: nobody was subscribed when it was published. Publish `sample-003` to prove the connection still works. That separates "no history" from "broken connection".

Remember this when you design for a remote site with an unreliable link. A client library can buffer outgoing messages while it reconnects, but that buffer lives in the client's memory, has its own size limit and is lost if the process stops. It is not a durable stream. Test the specific client library you use.

## Create a Bounded Stream

To keep messages for readers that are not connected yet, create a stream. JetStream must be enabled, as it is in the lab configuration.

Create a file-backed stream that captures `lab.events`, keeps at most 64 MiB or one hour of data, and refuses new messages when full. `--defaults` accepts the default value for every setting not given on the command line:

```console
$ nats --server nats://127.0.0.1:4222 stream add LAB --subjects lab.events --storage file --replicas 1 --retention limits --discard new --max-bytes 64MiB --max-age 1h --defaults
```

The settings mean:

| Setting | Lab value | Meaning |
| --- | --- | --- |
| `--subjects` | `lab.events` | Subjects the stream captures |
| `--storage` | `file` | Store on disk, not in memory |
| `--replicas` | `1` | One copy; no protection if this server's disk is lost |
| `--retention` | `limits` | Keep messages until a size or age limit removes them |
| `--discard` | `new` | When full, refuse new messages instead of deleting old ones |
| `--max-bytes`, `--max-age` | `64MiB`, `1h` | The limits; the first one reached applies |

Discard new makes a full stream visible to publishers: their publish fails with `maximum bytes exceeded`. Discard old, the default, deletes the oldest message and reports success. That is right for a rolling window and wrong when you must keep history.

Inspect the stream:

```console
$ nats --server nats://127.0.0.1:4222 stream info LAB
```

Publish with `--jetstream`, which waits for the stream's PubAck instead of sending and not checking:

```console
$ nats --server nats://127.0.0.1:4222 pub --jetstream lab.events event-001
```

The CLI prints `Stored in Stream: LAB Sequence: 1`. That reply is the only proof the message was stored. A plain `nats pub` to the same subject prints success even if no stream captures it; with `--jetstream`, a subject that no stream captures fails with `no responders available for request`. Applications use their client library's JetStream publish call and handle its acknowledgement or error explicitly.

Publish two more events, `event-002` and `event-003`, and keep a list of the payloads and sequence numbers the stream accepted. You need it for the restart exercise.

## Consume and Acknowledge

The stream now holds three messages. A **durable consumer** reads them and keeps its position on the server, so a reader can stop and restart without losing its place. This exercise shows how redelivery works when a reader does not acknowledge.

Create a pull consumer (the reader asks for messages instead of having them pushed) with explicit acknowledgement, starting from the beginning of the stream, and a 30-second acknowledgement wait:

```console
$ nats --server nats://127.0.0.1:4222 consumer add LAB WORKER --pull --ack explicit --deliver all --filter lab.events --wait 30s --defaults
```

`--wait` is the **ack wait**: how long the server waits for an acknowledgement before it delivers the message again. In production, set it from the real processing time, not this lab value.

Fetch one message without acknowledging it. `nats consumer next` acknowledges on receipt by default, so `--no-ack` matters here:

```console
$ nats --server nats://127.0.0.1:4222 consumer next LAB WORKER --no-ack
```

Inspect the consumer. One message is now outstanding, waiting for an acknowledgement:

```console
$ nats --server nats://127.0.0.1:4222 consumer info LAB WORKER
```

Wait longer than 30 seconds, then fetch again, this time acknowledging:

```console
$ nats --server nats://127.0.0.1:4222 consumer next LAB WORKER --ack
```

Compare the `str seq` (stream sequence) and `tries` (delivery count) fields in the two outputs: the same stream sequence comes back with `tries` one higher. Run `consumer info` again and confirm the outstanding count fell. Identify messages by sequence number or ID, not by their position on the screen.

The CLI acknowledges as soon as it receives the message. A real application must acknowledge only after its work is durable, for example after its database transaction commits. A consumer that stops after writing a database row but before acknowledging receives the same message again, and writes the row twice unless it detects duplicates. The next section covers that.

## Make Application Effects Idempotent

Redelivery and publisher retries mean every consumer eventually sees duplicates, so the application must make processing a message twice harmless. That property is **idempotency**: doing the same thing twice has the same effect as doing it once.

Give each business event a stable ID before its first publish attempt, and reuse that ID when you retry after an uncertain timeout. A timeout does not mean the message was not stored; it can fire after the stream stored the message and only the PubAck was lost. Send the ID in the `Nats-Msg-Id` header, and the stream drops a repeat within its **duplicate window**, two minutes by default:

```console
$ nats --server nats://127.0.0.1:4222 pub --jetstream --header Nats-Msg-Id:evt-0001 lab.events event-004
```

Publish the same command again, and the PubAck reports a duplicate instead of storing a second copy. The window covers retries. It does not replace long-lived uniqueness in the application, and it does not prove that an external side effect happened once.

A database consumer can store the event ID and the state change in one transaction. If the ID already exists, it returns the earlier outcome and acknowledges the duplicate. The uniqueness check must match the real database topology: a unique index on each of several independent writable nodes does not stop two nodes from accepting the same event.

When a database change must produce a message, use an **outbox**: write the message to a table in the same transaction as the business change, and let a separate process publish from that table until it gets a PubAck. [The Event-Driven Architecture manual](/docs/event_driven/) covers the outbox and idempotent consumer patterns in depth.

Treat ordering as a business requirement. Concurrent workers, retries and multiple producers can finish events in a different order from the one they were published in. Include a version or sequence number when stale updates must be rejected, and decide how to repair gaps instead of skipping them without a record.

## Prove Restart and Recovery

A stream is useful only if its data survives a restart, so test that on the lab server before you deploy anything. Record the stream and consumer state, and your list of accepted payloads and sequence numbers, first.

In the first terminal, stop the server with Ctrl-C and start it again from the same directory with the same command. Then inspect the stream:

```console
$ nats --server nats://127.0.0.1:4222 stream info LAB
```

Inspect the consumer:

```console
$ nats --server nats://127.0.0.1:4222 consumer info LAB WORKER
```

Accepted messages still within the stream's limits are present, and the consumer resumes from its last acknowledged position. Compare sequence numbers and payloads, not only the message count. If you start the server from a different directory, the relative `store_dir` points at a new, empty store, which looks exactly like data loss.

A clean restart does not prove the data survives a power cut. JetStream relies on the operating system to flush writes to disk and forces a sync every two minutes by default (`sync_interval`). A single-replica stream can lose recently acknowledged messages if the machine loses power before they reach the disk. Set `sync_interval: always` in the `jetstream` block where unclean shutdowns are common, at a cost in throughput, or use three replicas across separate servers. Test abrupt failure separately, on disposable machines, and record which acknowledged messages survived.

Back up a stream with `nats backup stream`. Since CLI 0.5, `nats stream backup` and `nats stream restore` are deprecated aliases for the commands below. The backup includes durable consumer state by default:

```console
$ nats --server nats://127.0.0.1:4222 backup stream LAB ./backups/lab
```

Check that the backup is complete and restorable. `nats backup validate`, like `nats backup info`, `edit` and `lookup`, supports only backups taken from NATS Server 2.15 or newer:

```console
$ nats backup validate ./backups/lab
```

Restore into a separate, isolated server, never over the original. For the lab, save this second configuration as `restore.conf` in the same scratch directory. It uses its own ports and its own store directory:

```text
server_name: lab-restore
host: 127.0.0.1
port: 4223
http: 127.0.0.1:8223
jetstream {
  store_dir: "./restore-data"
  max_memory_store: 64MB
  max_file_store: 256MB
}
```

Leave the lab server running. In the third terminal, start the restore server, and run the remaining commands in the second terminal:

```console
$ nats-server -c restore.conf
```

Restore the backup into it by pointing `--server` at port 4223:

```console
$ nats --server nats://127.0.0.1:4223 backup restore stream ./backups/lab
```

Inspect the restored stream on the restore server:

```console
$ nats --server nats://127.0.0.1:4223 stream info LAB
```

Inspect the restored consumer:

```console
$ nats --server nats://127.0.0.1:4223 consumer info LAB WORKER
```

Verify the restored payloads, stream configuration and consumer positions against your records before you call the backup usable. [The Backup and Recovery manual](/docs/backup_recovery/) covers schedules, retention and restore testing in general.

## Deploy NATS

Every exercise so far ran against a loopback server: one process bound to `127.0.0.1`, gone the moment you stop it. A platform needs a NATS server that other machines can reach, storage that survives a restart, and something that restarts the process when it stops. This section deploys that server. If you have not worked with Kubernetes before, [the Kubernetes manual](/docs/kubernetes/) covers Pods, Services and persistent volumes before you need them here.

After you deploy, the commands in the rest of this manual work against the deployed server. Replace `nats://127.0.0.1:4222` with its client address, or forward its port 4222 to your workstation and keep the loopback address. To avoid repeating `--server`, set the `NATS_URL` environment variable, which the CLI reads in its place. For example, point every later `nats` command in this shell at a server:

```console
$ export NATS_URL=nats://<host>:4222
```

NATS is a single server binary with no required controller or Kubernetes operator, so all three common deployment methods apply: Kubernetes with Helm, Kubernetes with plain manifests, and Docker Compose. Pick Helm when the cluster already manages other workloads with it and you want its persistent volume claim and health probes set up for you; [the Helm manual](/docs/helm/) covers Helm itself. Pick plain manifests when you want to see and change every field, or the cluster has no Helm. Pick Compose for a single host outside Kubernetes, such as a site gateway or a development machine.

### On Kubernetes With Helm

The NATS project publishes the official chart, [`nats/nats` on Artifact Hub](https://artifacthub.io/packages/helm/nats/nats), from the [`nats-io/k8s` repository](https://github.com/nats-io/k8s). The chart sets up three things you would otherwise write by hand: a PersistentVolumeClaim (a PVC, a request for durable storage that Kubernetes binds to an actual disk); startup, readiness and liveness probes; and a graceful shutdown hook.

Add the chart repository:

```console
$ helm repo add nats https://nats-io.github.io/k8s/helm/charts/
```

Update your local copy of the chart index:

```console
$ helm repo update nats
```

Save the settings you are changing from the chart's defaults as `values.yaml`. This turns on JetStream with file storage, the same persistence the loopback lab's `store_dir` setting gave one server, and requests a 10Gi volume for it:

```yaml
config:
  jetstream:
    # Turn on JetStream, the persistence layer the loopback lab already used.
    enabled: true
    fileStore:
      # Store streams on disk, inside the pod's persistent volume, not only in memory.
      enabled: true
      pvc:
        # Size this from your own retention arithmetic; see Size Storage and Watch the Right Numbers.
        size: 10Gi
        # Leave empty to use the cluster's default storage class, or name one here.
        storageClassName: ""
```

Install the chart into its own namespace, pinned to the chart version this manual checked:

```console
$ helm upgrade --install nats nats/nats --version 2.15.3 --namespace nats --create-namespace -f values.yaml
```

Wait for the server's pod, `nats-0`, to report ready:

```console
$ kubectl get pods --namespace nats
```

The chart's `nats` Service does not publish the monitoring port by default (`service.ports.monitor.enabled` is `false`), so forward the port from the pod itself. In a separate terminal, forward the monitoring port to your workstation:

```console
$ kubectl port-forward --namespace nats pod/nats-0 8222:8222
```

Query the health endpoint the same way the loopback lab did:

```console
$ curl --fail http://127.0.0.1:8222/healthz
```

A healthy server returns `{"status":"ok"}`. The chart's version and the NATS Server version it installs track together: chart **2.15.3** installs NATS Server **2.15.3** by default, in the `nats:2.15.3-alpine` image. Pin the chart version with `--version` on every install and upgrade, the same way you pin the `nats-server` and `nats` binaries.

### On Kubernetes With Manifests

NATS needs no operator or controller for a single server, so plain YAML works as well as the chart. The manifest below uses three Kubernetes objects:

- A **StatefulSet**, the Kubernetes workload for a pod that needs a stable identity and its own persistent storage.
- A **headless Service**, one with no cluster IP, so a client reaches the pod by its own stable name instead of a load-balanced address.
- A **ConfigMap**, an object that stores configuration text and mounts it into a pod as a file.

The official Dockerfile for the `nats:2.15.3-alpine` image has no `USER` instruction, so the container runs as root unless the pod says otherwise. The manifest sets a non-root user explicitly.

Save this as `nats-manifests.yaml`. The ConfigMap reuses the `server.conf` shape from Start a Loopback Lab, with the bind address changed from `127.0.0.1` to `0.0.0.0` for a container and `store_dir` pointing at the mounted volume instead of a relative path:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: nats-lab
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: nats-config
  namespace: nats-lab
data:
  server.conf: |
    server_name: nats-lab-0
    host: 0.0.0.0
    port: 4222
    http: 0.0.0.0:8222
    jetstream {
      store_dir: "/data"
      max_memory_store: 64MB
      max_file_store: 256MB
    }
---
apiVersion: v1
kind: Service
metadata:
  name: nats
  namespace: nats-lab
  labels:
    app: nats
spec:
  clusterIP: None
  selector:
    app: nats
  ports:
    - name: client
      port: 4222
    - name: monitor
      port: 8222
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: nats
  namespace: nats-lab
spec:
  serviceName: nats
  replicas: 1
  selector:
    matchLabels:
      app: nats
  template:
    metadata:
      labels:
        app: nats
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        runAsGroup: 1000
        fsGroup: 1000
      containers:
        - name: nats
          image: nats:2.15.3-alpine
          args: ["--config", "/etc/nats/server.conf"]
          ports:
            - name: client
              containerPort: 4222
            - name: monitor
              containerPort: 8222
          volumeMounts:
            - name: config
              mountPath: /etc/nats
            - name: data
              mountPath: /data
          resources:
            requests:
              cpu: "250m"
              memory: "256Mi"
            limits:
              cpu: "500m"
              memory: "512Mi"
          startupProbe:
            httpGet:
              path: /healthz
              port: 8222
            initialDelaySeconds: 10
            periodSeconds: 10
            failureThreshold: 90
          readinessProbe:
            httpGet:
              path: /healthz?js-server-only=true
              port: 8222
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /healthz?js-enabled-only=true
              port: 8222
            periodSeconds: 30
      volumes:
        - name: config
          configMap:
            name: nats-config
  volumeClaimTemplates:
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 10Gi
```

The three probes ask different questions, the same split the official Helm chart uses. The startup probe calls the full `/healthz`, which also checks that JetStream has recovered its streams and consumers; `failureThreshold: 90` at a 10-second period gives recovery a 15-minute budget, so size it to how long your store takes to recover. Kubernetes runs the other probes only after the startup probe passes. Readiness uses `?js-server-only=true` and liveness uses `?js-enabled-only=true`, narrower checks that do not depend on every stream being current. A storage or replication delay that the server can recover from should not restart the process, because a restart starts recovery over. Watch full stream health separately: have your monitoring poll the full `/healthz` and alert on it, without restarting anything.

The ConfigMap keeps the lab's `max_file_store: 256MB`, so JetStream uses at most 256 MB of the 10Gi volume. Raise `max_file_store` to match the volume once you have sized your streams.

Apply the manifest:

```console
$ kubectl apply -f nats-manifests.yaml
```

Wait for the StatefulSet's pod to report ready:

```console
$ kubectl rollout status statefulset/nats --namespace nats-lab
```

In a separate terminal, forward the monitoring port to your workstation. This Service publishes port 8222, so you can forward through it:

```console
$ kubectl port-forward --namespace nats-lab svc/nats 8222:8222
```

Query the health endpoint:

```console
$ curl --fail http://127.0.0.1:8222/healthz
```

This StatefulSet runs one replica, the same single server this manual teaches throughout. Production JetStream clustering needs three or five nodes with their own clustering and routing configuration, which this manual does not design.

### With Docker Compose

Compose fits a single host outside Kubernetes, such as a site gateway or a development machine. This file turns on JetStream with the `-js` flag and sets the store directory with `-sd`, instead of mounting a `server.conf`, because flags cover what a Compose lab needs. Mount a configuration file instead once you also need authorization or TLS, as Secure Subjects and Operations describes. Save this as `compose.yaml`:

```yaml
services:
  nats:
    image: nats:2.15.3-alpine
    command: ["-js", "-sd", "/data", "-m", "8222"]
    ports:
      - "4222:4222"
      - "8222:8222"
    volumes:
      - nats-data:/data
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:8222/healthz"]
      interval: 10s
      timeout: 3s
      retries: 5
    restart: unless-stopped

volumes:
  nats-data:
```

The healthcheck runs `wget` inside the container, not `curl`. The `alpine` variant's base image includes BusyBox, which provides a small `wget`. The default `scratch` variant used by the `nats:2.15.3` tag has no shell and no tools to run either one.

These `ports` entries publish both ports on every network interface of the host, and this server has no authentication. On a shared host, write them as `"127.0.0.1:4222:4222"` and `"127.0.0.1:8222:8222"` to keep them local until you add authorization.

Start the deployment:

```console
$ docker compose up -d
```

Check its status:

```console
$ docker compose ps
```

The `STATUS` column reports `healthy` once the healthcheck passes. Confirm the server answers from outside the container:

```console
$ curl --fail http://localhost:8222/healthz
```

The `docker run` example in Install the Server and CLI ran the same image with no volume. The `nats-data` volume here is what makes JetStream's stream data survive a container restart.

These three paths are a lab starting point, not a production design. Add TLS to the client port and the monitoring port before any of this leaves a private network; [the TLS Certificates manual](/docs/tls_certificates/) covers issuing and rotating the certificates it needs. Move passwords and credential files out of `values.yaml`, the ConfigMap and `compose.yaml` and into a secret store instead of a file in Git; [the Secrets manual](/docs/secrets/) covers that. Replace the single replica in whichever method you deployed with a three node or five node JetStream cluster, with its own `cluster {}` block and quorum behavior, before you rely on it surviving the loss of one server.

## Secure Subjects and Operations

Once the server leaves loopback, every client needs an identity and a limited set of subjects. **Authentication** establishes who a client is. **Authorization** decides which subjects it may publish and subscribe to. **Accounts** give groups of users separate subject namespaces, so two teams can both use `orders.>` without seeing each other's messages. TLS protects the connection but does not limit subjects.

A user gets permissions in the `authorization` block. An `allow` list denies everything not on it, and a `deny` entry wins over an `allow`. This example lets one sensor publish only under its own subject and receive replies only on its own inbox prefix:

```text
authorization {
  users: [
    {
      user: sensor-01
      password: "$2a$11$<bcrypt-hash>"
      permissions: {
        publish: { allow: ["site-a.sensor-01.>"] }
        subscribe: { allow: ["_INBOX_sensor-01.>"] }
      }
    }
  ]
}
```

Store a bcrypt hash, not the plain password; the server logs a warning when it finds plaintext passwords. Generate the hash with the CLI, which prompts for the password:

```console
$ nats server passwd
```

A user with no `permissions` block can publish and subscribe to anything. Request and reply needs subscribe permission on the reply inbox. Clients use the `_INBOX.` prefix by default, and `_INBOX.>` grants every inbox in the account, so a user holding it can read other users' replies. For per-user isolation, give each user its own prefix and narrow subscribe permission, as the example does, and configure the client to use that prefix (the CLI flag is `--inbox-prefix _INBOX_sensor-01`); or put the users in separate accounts. JetStream clients need access to the JetStream API subjects under `$JS.API.>` for the streams they use. A client can connect successfully while every useful operation is rejected, so test four operations for every new user: an allowed publish, a forbidden publish, an allowed subscription and a forbidden subscription, such as another user's inbox. Do not grant broad wildcards to make a health check pass.

Keep application users separate from monitoring and administrative identities, and protect credentials, signing keys and the monitoring port. Plan credential expiry and revocation for sites that run disconnected: an isolated server cannot learn about a revocation until it reconnects, so decide how long stale access may last and what the local emergency procedure is. [The Secrets manual](/docs/secrets/) covers keeping credentials out of configuration files in Git.

## Design a Site That Can Disconnect

With a deployed and secured server, you can connect sites to a central system. A site that must keep working without its uplink needs local durable storage and an explicit plan for catching up. NATS provides the pieces; this section shows how they fit together.

A **leaf node** is a NATS server that opens an outbound connection to another NATS system (the hub). Across that connection, each side forwards messages on the subjects that the other side has subscribers for. Because the site dials out, the site needs no inbound firewall rule or public address. Leaf connections use port 7422 by default. A minimal pairing looks like this, on the hub:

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

A leaf connection alone does not store anything that is published while it is down; Core messages for the hub are dropped. For durable local acceptance, run a stream at the site, in the site's domain. Then move retained data upstream with a **mirror** (a read-only copy of one stream) or a **source** (a stream that collects messages from other streams) on the hub, or with an application forwarding process. Record which side owns each subject, where each acknowledgement ends, and how you prevent a forwarding loop.

Do not stretch a replicated stream across a link that is expected to partition. A replicated stream needs a majority of its replicas (a **quorum**, two of three) to accept writes, so a site cut off from the majority stops accepting them. Local streams plus explicit asynchronous transfer usually fit better, at the cost of separate retention and conflict decisions on each side.

A reconnect can release a large backlog at once. Limit transfer so recovery traffic does not slow current traffic. Compare the IDs accepted at the site with the IDs accepted upstream, and report expired or discarded events explicitly: a healthy connection after the outage is not proof that everything arrived.

## Test Disconnection and Recovery

The design is only an assumption until you test it. Use two isolated lab systems and a reversible way to cut only the link between them, keeping local management access and local storage intact. Define a finite set of events with unique IDs and a retention window longer than the test.

1. Publish a baseline batch and prove it arrives upstream.
2. Cut the link and confirm the cut independently, for example with the hub's `/leafz` monitoring endpoint, which lists connected leaf nodes.
3. Publish a second batch to the site's local stream and record each PubAck.
4. Restart the local application, leaving the site's storage intact.
5. Restore the link and wait for the transfer to finish.
6. Compare the accepted ID sets, duplicate counts and transfer delay.

Every event the contract promises must arrive, or a specific retention, capacity or delivery error must account for it. Run a separate test that fills the stream, and prove publishers see the refusal the discard policy promises. Do not ignore error responses in the test harness; that hides exactly the failures the test exists to find.

Save the evidence before cleaning up. Purging or deleting a stream destroys its retained messages, so never use it as a troubleshooting shortcut on a live service.

## Size Storage and Watch the Right Numbers

The last step before production is to size storage and decide what to monitor. Storage for a stream follows from the accepted byte rate, the retention period and the replica count. For example, 200 events per second at 1 KiB each, kept for six hours, is 200 x 1024 x 21,600 bytes, about 4.1 GiB of payload per replica, before metadata. Add headroom and measure the real workload; this arithmetic is a starting estimate, not a benchmark.

Two server limits also affect design. Since NATS 2.15, each stream allows at most 1000 consumers by default (`default_max_consumers` in the `jetstream.limits` block, or `max_consumers` per stream). A single message is limited to 1 MB by default (`max_payload`). Plan for both before you reach them.

The numbers that matter in operation are the server's `/healthz` and `/jsz` (JetStream usage) monitoring endpoints, and for each consumer its pending messages and outstanding acknowledgements from `nats consumer info`. [The Observability manual](/docs/observability/) and [the Prometheus manual](/docs/prometheus/) cover turning them into alerts.

## Failure Modes and Fixes

Each entry below starts with what you see, then the likely causes, the command that tells them apart, and the fix. The commands use the lab address `127.0.0.1`; replace it with your server's address or a forwarded port.

### The Server Exits at Startup

Symptom: `nats-server -c server.conf` prints an error and exits, or a pod or container restarts over and over.

Causes, most likely first: a syntax error in the configuration file; another process already holds the client or monitoring port (the error starts with `Error listening on port` and contains `address already in use`); or the server cannot write to `store_dir` (the error starts with `Can't start JetStream`, for example `storage directory is not writable`).

Check the configuration file first:

```console
$ nats-server -t -c server.conf
```

If the file is valid, find the process that holds the client port:

```console
$ sudo ss -ltnp 'sport = :4222'
```

Fix the line the configuration check names, stop the other process or choose another port, or give the server's user write access to the storage directory. In Kubernetes, read the error with `kubectl logs --namespace <namespace> <pod-name> --previous`.

### The CLI Says "No Servers Available for Connection"

Symptom: every `nats` command fails with an error that ends in `no servers available for connection`.

Causes, most likely first: the server is not running or is still starting; the CLI points at the wrong address or port (with no `--server` and no `NATS_URL`, it uses `nats://127.0.0.1:4222`); or the `kubectl port-forward` you relied on has stopped.

Ask the CLI to test the connection to the exact address you mean:

```console
$ nats --server nats://127.0.0.1:4222 server check connection
```

If that fails, check whether the server answers at all on its monitoring port with `curl --fail http://127.0.0.1:8222/healthz`. Start the server, correct the address, or restart the port forward.

### A JetStream Pod Stays Pending After Deploy

Symptom: after a Helm install or `kubectl apply`, the NATS pod stays in `Pending` and never starts.

Causes, most likely first: the PersistentVolumeClaim cannot bind because the named storage class does not exist or the cluster has no default one; the requested size exceeds what any storage class can provision; or no node satisfies the pod's resource requests.

Check the claim's events, which name the reason it will not bind:

```console
$ kubectl describe pvc --namespace <namespace> <claim-name>
```

Compare the name against the storage classes the cluster actually has:

```console
$ kubectl get storageclass
```

Set `config.jetstream.fileStore.pvc.storageClassName` (chart) or the manifest's `volumeClaimTemplates` entry to a storage class that exists, or lower the requested size to what the cluster can provision.

### Stream Is Empty After a Restart

Symptom: after a restart, `nats stream ls` shows no streams, or the stream exists but holds nothing.

Causes, most likely first: the server started from a different directory with a relative `store_dir`; the configuration file used at startup is not the one you edited; or the messages expired under `--max-age` while the server was down.

Ask the running server which storage directory it uses:

```console
$ curl -s http://127.0.0.1:8222/varz | grep store_dir
```

Compare that path with the directory that holds the data, and read the server's startup log, which also names the storage directory. Use an absolute `store_dir` in every non-lab configuration.

### JetStream Publish Fails With "No Responders"

Symptom: `nats pub --jetstream`, or a client's JetStream publish call, fails at once with `no responders available for request`.

Causes, most likely first: no stream captures the subject (a typo, or the stream's subject list does not match); JetStream is not enabled on the server; or the client is connected to a different account or domain than the stream.

List the streams and their subjects:

```console
$ nats --server nats://127.0.0.1:4222 stream ls
```

Fix the subject or the stream's subject list. If the stream list is empty and the server should have JetStream, check its startup log for JetStream being enabled and for its storage directory.

### Publishes Fail With "Maximum Bytes Exceeded"

Symptom: publishes start failing with `maximum bytes exceeded` or `maximum messages exceeded`.

Cause: the stream uses discard new and has reached a limit. This is the policy working: it refuses new data instead of deleting stored data.

Compare the stream's current size with its limits:

```console
$ nats --server nats://127.0.0.1:4222 stream info LAB
```

LAB uses Limits retention, so acknowledgements and faster consumers do not free space: messages leave only when they age out or a limit removes them. Check the age limit and the configured capacity against the incoming rate. Consumer acknowledgements release messages only under Interest or WorkQueue retention, and changing retention changes the stream's data contract, so treat it as a design decision rather than a fix. Raise the limit only if the storage arithmetic supports it, or switch to discard old if losing the oldest data is acceptable for this subject.

### The Same Message Is Processed Again and Again

Symptom: a consumer handles the same message repeatedly, and its delivery count keeps rising.

Causes, most likely first: processing takes longer than the ack wait; the application never sends an acknowledgement on some path, such as an error branch; or the application fails on that message every time.

Read the consumer's ack wait, outstanding acknowledgements and redelivery count:

```console
$ nats --server nats://127.0.0.1:4222 consumer info LAB WORKER
```

Set the ack wait longer than the worst real processing time, or have the client send progress signals during long work. Make sure every code path acknowledges or rejects the message. Set a maximum delivery count (`--max-deliver` on `nats consumer add`) so a message that always fails stops being redelivered, and alert on it.

### A Subscriber Drops Messages as a Slow Consumer

Symptom: the subscriber misses messages under load, the server log reports a slow consumer, or the client is disconnected and reconnects.

Cause: the subscriber handles messages more slowly than they arrive. NATS detects this in one of two places. In the client, the library's pending buffer fills, the library drops messages, and it reports the drops only through its asynchronous error callback. In the server, the outbound buffer to that client fills, and the server disconnects the client to protect the other clients.

Check the server's slow consumer counter, which counts clients the server disconnected for this reason since it started:

```console
$ curl -s http://127.0.0.1:8222/varz | grep slow_consumers
```

A counter of zero with missing messages points at drops inside the client. Make the handler faster or move work off it, spread the load with a queue group, or move the subject to a JetStream consumer that tracks progress. Always register the client library's error callback so client-side drops are visible.

### A Client Connects but Every Operation Is Refused

Symptom: the client connects, then publishes or subscriptions fail with `Permissions Violation for Publish to "<subject>"` or the equivalent for subscribe.

Cause: the user's `allow` list does not include the subject, or a `deny` entry matches it. Request and reply and JetStream calls also need the inbox and `$JS.API.>` subjects.

Reproduce the failing operation with the same credentials and read the exact subject in the error:

```console
$ nats --server nats://127.0.0.1:4222 --user <user> --password <password> pub <subject> test
```

Add the narrowest allow entry that covers the subject in the error, then repeat the four-operation test from Secure Subjects and Operations.

### A Leaf Node Shows Healthy but the Hub Sees Nothing

Symptom: the site server is up and its local clients work, but nothing from the site reaches the hub.

Causes, most likely first: the leaf remote is not connected (DNS, firewall, TLS or credentials); the leaf connection is bound to a different account than the site's publishers; or permissions on the remote deny the subjects.

Ask the site server whether every configured leaf remote is connected. With `leaf-remotes-connected=true`, available since 2.15.3, `/healthz` returns an error until all of them are:

```console
$ curl --fail 'http://127.0.0.1:8222/healthz?leaf-remotes-connected=true'
```

Read the site server's log for the leaf connection error, and check the hub's `/leafz` endpoint for the site's connection and its account.

## Quick Reference

| Task | Command |
| --- | --- |
| Test a configuration file | `nats-server -t -c <file>` |
| Start a server in the foreground | `nats-server -c <file>` |
| Health check | `curl --fail http://<host>:8222/healthz` |
| Health including leaf remotes | `curl --fail 'http://<host>:8222/healthz?leaf-remotes-connected=true'` |
| Test the CLI's connection | `nats --server <url> server check connection` |
| Set the CLI's default server | `export NATS_URL=nats://<host>:4222` |
| Find the process holding the client port | `sudo ss -ltnp 'sport = :4222'` |
| Show the running storage directory | `curl -s http://<host>:8222/varz \| grep store_dir` |
| Check the slow consumer counter | `curl -s http://<host>:8222/varz \| grep slow_consumers` |
| Subscribe | `nats sub <subject>` |
| Core publish | `nats pub <subject> <payload>` |
| JetStream publish with PubAck | `nats pub --jetstream <subject> <payload>` |
| Publish with a deduplication ID | `nats pub --jetstream --header Nats-Msg-Id:<id> <subject> <payload>` |
| Create a stream | `nats stream add <name> --subjects <subjects> --storage file --discard new --max-bytes <size> --max-age <duration> --defaults` |
| List or inspect streams | `nats stream ls`, `nats stream info <name>` |
| Create a pull consumer | `nats consumer add <stream> <name> --pull --ack explicit --deliver all --wait <duration> --defaults` |
| Fetch without acknowledging | `nats consumer next <stream> <consumer> --no-ack` |
| Fetch and acknowledge | `nats consumer next <stream> <consumer> --ack` |
| Inspect a consumer | `nats consumer info <stream> <consumer>` |
| Back up a stream | `nats backup stream <stream> <dir>` |
| Validate a backup | `nats backup validate <dir>` |
| Restore a stream | `nats backup restore stream <dir>` |
| Hash a password | `nats server passwd` |
| Add the NATS Helm repository | `helm repo add nats https://nats-io.github.io/k8s/helm/charts/` |
| Install or upgrade the Helm release | `helm upgrade --install nats nats/nats --version <chart-version> --namespace <namespace> --create-namespace -f values.yaml` |
| Reach the Helm release's monitoring port | `kubectl port-forward --namespace <namespace> pod/nats-0 8222:8222` |
| Apply hand-written Kubernetes manifests | `kubectl apply -f nats-manifests.yaml` |
| Start a Docker Compose deployment | `docker compose up -d` |
| Check a Docker Compose deployment | `docker compose ps` |

| Setting | Default |
| --- | --- |
| Client port | 4222 |
| Monitoring port | Off until set with `http` or `-m`; 8222 by convention |
| Leaf node port | 7422 |
| `max_memory_store` | 75 percent of available memory |
| `max_file_store` | Up to 1 TB if available |
| `sync_interval` | 2 minutes |
| `max_payload` | 1 MB |
| Stream duplicate window | 2 minutes |
| Consumers per stream (`default_max_consumers`) | 1000 |
| CLI server when no `--server` or `NATS_URL` | `nats://127.0.0.1:4222` |

## Sources

- [NATS Server v2.15.3 release](https://github.com/nats-io/nats-server/releases/tag/v2.15.3): the release, its checksums and the `leaf-remotes-connected` health option.
- [NATS CLI v0.5.2 release](https://github.com/nats-io/natscli/releases/tag/v0.5.2): the CLI release, its archive names and its checksums.
- [Upgrade to NATS 2.15](https://docs.nats.io/release-notes/upgrade-to-2.15): the 2.15 changes, including the default limit of 1000 consumers per stream.
- [JetStream concepts](https://docs.nats.io/concepts/jetstream): streams, consumers and acknowledgements.
- [Publishing to a stream](https://docs.nats.io/learn/jetstream/publishing): the PubAck contract, `nats pub --jetstream`, "no responders" and `Nats-Msg-Id` deduplication.
- [Shaping the stream](https://docs.nats.io/learn/jetstream/shaping-the-stream): limits, discard policies and their error messages.
- [Delivery and acknowledgment](https://docs.nats.io/learn/jetstream/delivery-and-acknowledgment): ack wait and redelivery.
- [Stream backup and restore](https://docs.nats.io/learn/backup-recovery/stream-backup-restore): `nats backup stream`, validation and restore.
- [Leaf nodes](https://docs.nats.io/learn/topologies/leaf-nodes): outbound leaf connections and the default port.
- [Authorization](https://docs.nats.io/learn/security/authorization): allow and deny lists, inbox permissions and permission violations.
- [Healthz endpoint reference](https://docs.nats.io/reference/system/monitor/healthz) and [`sync_interval` reference](https://docs.nats.io/reference/config/jetstream/sync_interval): health check options and disk sync behavior.
- [Retention policies](https://docs.nats.io/learn/jetstream/retention-policies): Limits retention keeps acknowledged messages; Interest and WorkQueue retention release them.
- [NATS by Example, Private Inbox](https://natsbyexample.com/examples/auth/private-inbox/cli/): another user with `_INBOX.>` can read replies, and the per-user `--inbox-prefix` fix.
- [NATS Server 2.15.3 health checks](https://github.com/nats-io/nats-server/blob/v2.15.3/server/monitor.go): what the full `/healthz` checks and the `js-enabled-only` and `js-server-only` options; the chart's `values.yaml` above holds its startup, readiness and liveness probe split.
- [Slow consumers](https://docs.nats.io/learn/resilient-clients/slow-consumers): why subscribers drop messages and how clients report it.
- [NATS CLI source at v0.5.2](https://github.com/nats-io/natscli/tree/v0.5.2/cli): flags for `stream add`, `consumer add` and `consumer next`, the `nats backup` commands, `nats server check connection`, the `NATS_URL` variable, and the deprecated `nats stream backup` alias.
- [NATS Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/nats/nats): the official chart's version, app version and install command.
- [`nats-io/k8s` Helm chart source](https://github.com/nats-io/k8s/tree/main/helm/charts/nats): the `values.yaml` keys for JetStream, file storage and the persistent volume claim, the Service ports (monitoring off by default), and the chart's default health probes.
- [Official `nats` Docker image](https://hub.docker.com/_/nats): supported tags, the default configuration file path, and the `-js`, `-sd` and `-m` flags.
