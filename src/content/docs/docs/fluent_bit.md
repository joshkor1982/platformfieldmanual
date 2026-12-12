---
title: "Fluent Bit Field Manual"
description: "Deploy Fluent Bit as a Kubernetes DaemonSet or a standalone host agent, build an input-parser-filter-output pipeline that enriches logs with Kubernetes metadata, and keep it delivering when a backend goes down."
sidebar:
  label: "Fluent Bit"
  order: 88
---

Download the [Fluent Bit PDF](/field-manuals/fluent_bit.pdf) for offline use, the [EPUB](/field-manuals/epub/fluent_bit.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#fluent-bit-field-manual).

## About This Manual

This manual covers Fluent Bit as a log and telemetry processing agent: deploying it as a Kubernetes DaemonSet (a workload that runs one pod on every node) or as a standalone host agent, building a pipeline from an input through parsers and filters to an output, enriching records with Kubernetes metadata, and keeping delivery going when a backend is slow or unreachable. It leaves out writing a custom Fluent Bit plugin in C or Go, operating the backends it ships to, and the full settings of every input and output plugin; it covers the ones you meet most. Read [the Observability manual](/docs/observability/) first for why you ship logs at all and for querying them once they land in Loki. If you plan to send logs onward as OTLP (OpenTelemetry Protocol), [the OpenTelemetry manual](/docs/opentelemetry/) owns the Collector's own pipeline model, which this manual compares against. If you choose Kafka as a backend, [the Kafka manual](/docs/kafka/) owns operating the broker itself. You need a disposable Kubernetes cluster or a Linux host with Docker, and a container runtime whose log files you can read.

It was written against **Fluent Bit 5.2.1** (released 2026-11-24) and the official **fluent-bit-collector** Helm chart **1.2.0** (app version 5.2.1). Every command, flag, configuration key and default was checked against the official Fluent Bit documentation, its GitHub releases and its Helm chart source on 2026-12-12. Fluent Bit's own documentation describes it as "a CNCF graduated project under the umbrella of Fluentd": the Cloud Native Computing Foundation graduated Fluentd itself in 2019, and Fluent Bit carries that graduated status as a project within the Fluentd ecosystem rather than holding a separate maturity rating of its own.

## What It Is

Every running system produces logs: lines of text that a process writes when something happens. Left on disk, those lines are useless the moment a container restarts or a node gets replaced, and no application should have to know where its logs end up. Fluent Bit solves that problem by sitting between the place logs are written and the place they need to go. It is a single, compiled binary (written in C, so it starts fast and uses little memory) that reads log data from somewhere, works on it, and sends it somewhere else.

On Kubernetes, that usually means Fluent Bit runs as a DaemonSet: one pod per node, each reading the container log files the node's container runtime already writes to disk. On a plain Linux host or a virtual machine, the same binary runs as a standalone agent, tailing application log files or receiving logs forwarded from another process. Either way, Fluent Bit collects what is already being written; no application has to change.

Internally, every Fluent Bit configuration is a pipeline with four kinds of stage, and the rest of this manual is organized around them:

| Stage | What it does |
| --- | --- |
| Input | Reads data in: a log file, a network socket, a system metric |
| Parser | Turns unstructured text into structured fields (a timestamp, a message, a status code) |
| Filter | Modifies or enriches a record already in the pipeline, such as adding metadata |
| Output | Ships the finished record to a backend: a database, a queue, an HTTP endpoint |

A concrete example ties these together. A container writes one plain text line to its log file:

```text
2026-12-12T09:14:02.511Z stderr F error: connection refused to db-primary:5432
```

The `tail` input (covered in [Read Container Logs With the Tail Input](#read-container-logs-with-the-tail-input)) reads that line from the file Kubernetes created for the container. A parser recognizes the container runtime's own line format and splits it into a timestamp and a message. The `kubernetes` filter (covered in [Filter and Enrich Records in Flight](#filter-and-enrich-records-in-flight)) looks at the file path, works out which pod and namespace wrote it, and adds that metadata. The record that leaves the pipeline is structured JSON (JavaScript Object Notation, a text format for structured data) carrying the original message plus `kubernetes.pod_name`, `kubernetes.namespace_name` and the pod's labels:

```json
{"time": "2026-12-12T09:14:02.511Z", "log": "error: connection refused to db-primary:5432", "kubernetes": {"pod_name": "checkout-7f9d8-abcde", "namespace_name": "shop", "labels": {"app": "checkout"}}}
```

An output then sends that record to a backend such as Loki or Elasticsearch, where you can search it by namespace or pod without ever having grepped a file on the node.

Fluentd is the older, Ruby based sibling project in the same CNCF project: it has a larger plugin ecosystem and a heavier runtime, and either agent can forward logs to the other. Fluent Bit is the newer, C based agent built for the DaemonSet and edge role this manual covers, and the rest of this manual does not teach Fluentd itself.

## Deploy Fluent Bit

Fluent Bit runs as a Kubernetes DaemonSet through its official Helm chart, or as a single container on a host outside any cluster. Both are real, supported deployments; which one you need depends on where the logs live.

### On Kubernetes With Helm

Choose this when Fluent Bit collects container logs from every node of a Kubernetes cluster, which is the common case this manual is built around.

The project used to publish one chart named `fluent-bit` for every use case. As of March 2026 it split that chart in two: `fluent-bit-collector` for the per-node DaemonSet role this manual covers, and `fluent-bit-aggregator` (a StatefulSet that receives logs from collectors and forwards them onward) for a centralizing tier. The original `fluent-bit` chart still installs, but its own README now says it is superseded by those two charts and that it will be deprecated when Fluent Bit 5.3.0 ships. Use the current chart: [`fluent/fluent-bit-collector` on Artifact Hub](https://artifacthub.io/packages/helm/fluent/fluent-bit-collector).

Add the chart repository:

```console
$ helm repo add fluent https://fluent.github.io/helm-charts/
```

Refresh the repository's index so Helm sees the current chart version:

```console
$ helm repo update fluent
```

The chart's default pipeline already does useful work: a `tail` input reads `/var/log/containers/*.log` with the `cri` multiline parser (covered in [Join Multi-Line Records With a Multiline Parser](#join-multi-line-records-with-a-multiline-parser)), a `kubernetes` processor attached directly to that input adds pod metadata, and the only default output is `stdout`, which writes JSON to the container's own log stream, useful for a first look but not a real destination. Write a `values.yaml` that points it at a backend and sets resource limits, which the chart otherwise leaves empty:

```yaml
resources:
  requests:
    cpu: 100m
    memory: 128Mi
  limits:
    memory: 256Mi

config:
  pipeline:
    outputs:
      - name: loki
        alias: out
        match: "*"
        host: loki.observability.svc
        port: 3100
        labels: job=fluent-bit, cluster=lab
        line_format: json
```

Install the chart into its own namespace, pinned to the version you verified:

```console
$ helm upgrade --install fluent-bit-collector fluent/fluent-bit-collector --version 1.2.0 -n logging --create-namespace -f values.yaml
```

Confirm every node has a running pod:

```console
$ kubectl get daemonset -n logging fluent-bit-collector
```

Read one pod's own log to confirm it is shipping, not erroring:

```console
$ kubectl logs -n logging daemonset/fluent-bit-collector --tail=20
```

### On Kubernetes With Manifests

Skip this. The chart already templates the DaemonSet, the ConfigMap holding the pipeline, and the ServiceAccount, ClusterRole and ClusterRoleBinding the `kubernetes` filter needs to read pod and namespace metadata. Hand-writing those five resources reproduces RBAC (role-based access control, the Kubernetes permission system) that the chart already gets right, with no benefit over using it. If you need a specific field the chart does not expose, open an issue against [the chart repository](https://github.com/fluent/helm-charts) rather than maintaining a parallel copy.

### With Docker Compose

Choose this for a host agent lab: a single VM or workstation where Fluent Bit tails local log files, or receives logs forwarded over the network from another process, with no Kubernetes involved. This is a lab starting point, not a Kubernetes deployment pattern.

Save the pipeline Fluent Bit will load as `fluent-bit.yaml`. It listens for forwarded logs (the `forward` input, the protocol Fluentd and Fluent Bit both speak) and writes them to standard output, which Compose captures:

```yaml
service:
  flush: 1
  log_level: info
  http_server: on
  http_listen: 0.0.0.0
  http_port: 2020

pipeline:
  inputs:
    - name: forward
      listen: 0.0.0.0
      port: 24224

  outputs:
    - name: stdout
      match: "*"
```

Save the Compose file as `compose.yaml` beside it. The named volume keeps the filesystem buffer (covered in [Buffer Data and Handle a Slow Backend](#buffer-data-and-handle-a-slow-backend)) across restarts, and the healthcheck calls the HTTP server the configuration just enabled:

```yaml
services:
  fluent-bit:
    image: fluent/fluent-bit:5.2.1
    restart: unless-stopped
    ports:
      - "24224:24224"
      - "2020:2020"
    volumes:
      - ./fluent-bit.yaml:/fluent-bit/etc/fluent-bit.yaml:ro
      - fluent-bit-buffer:/var/lib/fluent-bit
    command: ["-c", "/fluent-bit/etc/fluent-bit.yaml"]
    healthcheck:
      test: ["CMD", "curl", "-f", "http://127.0.0.1:2020/api/v1/health"]
      interval: 10s
      timeout: 3s
      retries: 3

volumes:
  fluent-bit-buffer:
```

Start it in the background:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Send a test record with the `nc` command, mimicking a forwarded log line, and confirm it appears in Fluent Bit's own output:

```console
$ docker compose logs -f fluent-bit
```

These steps are a lab starting point. Before relying on either deployment, pin every image by digest, give the agent credentials with only the subjects or indices it needs, and put TLS in front of any port that leaves the host, as [the TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover. Add replicas, persistent storage sizing and a real retention policy on the backend side, not inside Fluent Bit itself.

## Read Container Logs With the Tail Input

With Fluent Bit deployed, the first pipeline stage is getting data in. The `tail` input is the primary case for this manual: it reads lines appended to one or more files, the same way the `tail -f` command does, and it is what the DaemonSet uses to read container log files.

The settings that matter most in practice:

| Setting | Default | Meaning |
| --- | --- | --- |
| `path` | none | File glob to monitor; Kubernetes DaemonSets use `/var/log/containers/*.log` |
| `tag` | none | The tag attached to records from this input, used later to route them in filters and outputs |
| `db` | none | Path to a SQLite database that tracks each file's inode and read offset |
| `buffer_chunk_size` | `32k` | Initial read buffer per file |
| `buffer_max_size` | `32k` | Upper limit the buffer may grow to for one file |
| `mem_buf_limit` | none | Memory ceiling for data this input has read but not yet flushed; the input pauses when it is reached |
| `refresh_interval` | `60` | Seconds between rescans for new or renamed files matching `path` |
| `skip_long_lines` | `false` | Skip a line longer than the buffer instead of stopping that file |

The `db` option is what lets Fluent Bit survive a restart without re-reading, or losing, log history. It keeps a small SQLite database mapping each file's inode number to the byte offset Fluent Bit last read. On a clean restart, the input reopens that database and resumes from the stored offset instead of the start of the file. On an unexpected crash, the stored offset can trail slightly behind what was actually sent, which Fluent Bit accepts as the cost of its at-least-once delivery guarantee: a few duplicate lines are possible, lost lines are not. Give every `tail` input its own `db` file; sharing one between inputs corrupts the offset tracking for both.

A minimal `tail` input for container logs, in the YAML format this manual uses throughout (see [Write Configuration in YAML](#write-configuration-in-yaml)):

```yaml
pipeline:
  inputs:
    - name: tail
      path: /var/log/containers/*.log
      tag: kube.*
      db: /var/lib/fluent-bit/tail.db
      multiline.parser: cri
      skip_long_lines: true
```

The `multiline.parser: cri` line matters for container logs specifically: the container runtime interface (CRI) splits any log line longer than about 16 KiB across several file lines, each tagged as partial. Without a multiline parser that understands that format, a single long log line arrives at the output as several broken records.

## Turn Text Into Structured Records With Parsers

A parser turns the unstructured text a `tail` or `forward` input reads into named fields a filter or output can act on. Fluent Bit ships several parser formats; two cover most logs you meet, plus a mechanism for the stack traces that span several lines.

### The Regex Parser

The regex parser builds a parser from a regular expression with named capture groups; each group name becomes a field in the record. It is the parser you reach for when a log line has no structure of its own, such as a web server's access log line:

```text
192.0.2.20 - - [12/Dec/2026:09:14:02 +0000] "GET /healthz HTTP/1.1" 200 12
```

Define the parser in a `parsers.yaml` file, with a named capture for each field you want:

```yaml
parsers:
  - name: access_log
    format: regex
    regex: '^(?<host>[^ ]*) [^ ]* [^ ]* \[(?<time>[^\]]*)\] "(?<method>\S+) (?<path>\S+) \S+" (?<code>[0-9]+) (?<size>[0-9]+)$'
    time_key: time
    time_format: "%d/%b/%Y:%H:%M:%S %z"
    types: code:integer size:integer
```

`time_key` names which captured field holds the timestamp, `time_format` is a strftime style pattern describing it, and `types` casts named fields away from the default string type. Applied to the line above, the parser produces `host`, `method`, `path`, `code` (an integer) and `size` (an integer) as separate fields, which lets a backend filter or aggregate on `code` without parsing text again.

### The JSON Parser

Many modern applications already write one JSON object per log line. The `json` parser decodes that object directly into the record instead of running a regular expression over it:

```yaml
parsers:
  - name: docker
    format: json
    time_key: time
    time_format: "%Y-%m-%dT%H:%M:%S %z"
```

Given `{"time": "2026-12-12T09:14:02 +0000", "level": "error", "msg": "connection refused"}`, this parser produces a record with `level` and `msg` as top-level fields and the time converted to the pipeline's internal timestamp. Prefer the JSON parser whenever the application already emits structured logs; it is cheaper to run than a regular expression and cannot be defeated by a log message that happens to contain a character your regex did not expect.

### Join Multi-Line Records With a Multiline Parser

A stack trace, or any log entry an application writes across several lines, arrives at the input as several separate records unless something tells Fluent Bit they belong together. The fix is a multiline parser: a small state machine that recognizes a line that starts a new record and a pattern that recognizes a continuation line.

For files read by `tail`, attach the multiline parser directly to the input, which is more efficient than reassembling records later in a filter:

```yaml
pipeline:
  inputs:
    - name: tail
      path: /var/log/app/*.log
      multiline.parser: java
```

Fluent Bit ships built-in multiline parsers for several common stack trace formats, including `java`, `go` and `python`, plus `docker` and `cri` for the runtime-level splitting described in [Read Container Logs With the Tail Input](#read-container-logs-with-the-tail-input). You can list more than one parser; Fluent Bit tries each in order.

For a format none of the built-in parsers cover, define your own with named states. The first state is always `start_state`, and each rule's regex decides whether a line starts a new record or continues the previous one:

```yaml
multiline_parsers:
  - name: app_trace
    type: regex
    flush_timeout: 1000
    rules:
      - state: start_state
        regex: '^(\w+ \d+ \d+:\d+:\d+)(.*)'
        next_state: continuation
      - state: continuation
        regex: '^\s+at .*'
        next_state: continuation
```

`flush_timeout` (in milliseconds) is how long Fluent Bit waits for a continuation line before deciding the record is complete; set it comfortably above the slowest gap you expect between lines of the same trace.

## Filter and Enrich Records in Flight

A filter changes a record already in the pipeline: adding a field, dropping a record that matches a pattern, or renaming a key. Filters run in the order you list them, against every input whose tag matches the filter's `match` setting, so put a filter that must see the raw record before one that depends on its output.

The filter you meet on nearly every Kubernetes deployment is `kubernetes`, which attaches the metadata that makes a log line useful once it leaves the node: which pod, which namespace, which labels.

### The Kubernetes Filter, In Depth

The filter correlates a log line to Kubernetes metadata using only information already in the record's tag, specifically the log file's path, which the `kube_tag_prefix` setting (default `kube.var.log.containers.`) strips to recover the pod name, namespace and container name that Kubernetes encoded into the filename. It then looks up the rest of that pod's metadata, pod UID, labels, annotations and owner references, from one of two sources:

- By default, it queries the Kubernetes API server at `Kube_URL` (default `https://kubernetes.default.svc:443`), the same endpoint `kubectl` talks to.
- With `Use_Kubelet On`, it instead queries the local node's kubelet (the per-node Kubernetes agent) on `Kubelet_Port` (default `10250`), which moves the load off the central API server and is the setting large clusters turn on to avoid the API server becoming a bottleneck as pod count grows. Namespace metadata still comes from the API server even with `Use_Kubelet On`, because the kubelet has no namespace endpoint of its own.

The filter caches what it looks up, keyed by namespace and pod name, so it does not re-query for every log line from a long-lived pod. By default that cache never expires on a timer (`kube_meta_cache_ttl` is `0`), trading freshness for fewer requests; a pod whose labels change without being recreated will not see the new labels until the entry is evicted. Set `kube_meta_cache_ttl` to a value like `60` (seconds) if that staleness matters for your workloads.

Common settings:

| Setting | Default | Meaning |
| --- | --- | --- |
| `Kube_URL` | `https://kubernetes.default.svc:443` | API server endpoint when not using the kubelet |
| `Use_Kubelet` | `Off` | Query the local kubelet for pod metadata instead of the API server |
| `Kubelet_Port` | `10250` | Kubelet HTTPS port, used only when `Use_Kubelet` is `On` |
| `Merge_Log` | `Off` | Parse the record's `log` field as JSON and merge its fields into the record |
| `Labels` | `On` | Include the pod's labels in the attached metadata |
| `Annotations` | `On` | Include the pod's annotations in the attached metadata |
| `K8S-Logging.Exclude` | `On` | Honor a pod's `fluentbit.io/exclude` annotation to drop its logs |

Whichever metadata source you use, the agent's Kubernetes service account needs RBAC permission to read it. At minimum, `get`, `list` and `watch` on `namespaces` and `pods`; add `get` on `nodes/proxy` only if you turn on `Use_Kubelet`, since that is what lets the agent reach the kubelet's API through the API server's proxy path. [Operate Fluent Bit](#operate-fluent-bit) covers keeping that role as narrow as the deployment actually needs.

```yaml
pipeline:
  filters:
    - name: kubernetes
      match: kube.*
      kube_tag_prefix: kube.var.log.containers.
      merge_log: on
      labels: on
      annotations: off
```

Fluent Bit 3.2 and later also lets you attach a filter directly to one input as a processor instead of listing it separately in a `filters` section matched by tag; the official `fluent-bit-collector` chart's default configuration does exactly this, running the `kubernetes` filter as a processor on the `tail` input rather than as a separate pipeline stage. The two forms configure the same underlying filter; the processor form ties it to one specific input without a tag match to get wrong.

## Ship Records to a Backend

The output is where a record leaves Fluent Bit. Every output has a `match` setting, a tag pattern deciding which records it sends; `match: "*"` sends everything that reaches that point in the pipeline. Two backends cover most real deployments.

### Loki

[Loki](https://docs.fluentbit.io/manual/pipeline/outputs/loki) is a log store built around labels rather than full-text indexing, and `loki` is the output plugin name. Key settings:

| Setting | Default | Meaning |
| --- | --- | --- |
| `host` | `127.0.0.1` | Loki's hostname or address, no path |
| `port` | `3100` | Loki's HTTP port |
| `labels` | `job=fluent-bit` | Comma-separated `key=value` labels attached to every record in the stream |
| `tenant_id` | none | Tenant header for a multi-tenant Loki; omit it for single-tenant |
| `line_format` | `json` | Whether the shipped line body is `json` or `key_value` |

```yaml
pipeline:
  outputs:
    - name: loki
      match: "*"
      host: loki.observability.svc
      port: 3100
      labels: job=fluent-bit, cluster=lab
```

Keep the label set small and stable (namespace, cluster, job); Loki indexes on labels, so a label with many distinct values, such as a pod name, defeats the index instead of helping it. [The Observability manual](/docs/observability/) covers querying what lands here with LogQL.

### Kafka

Shipping to [Kafka](/docs/kafka/) decouples Fluent Bit from the speed of whatever reads the logs next; the `kafka` output plugin uses the librdkafka client library and the plugin name is `kafka`:

| Setting | Default | Meaning |
| --- | --- | --- |
| `brokers` | none | One or more `host:port` broker addresses |
| `topics` | `fluent-bit` | Topic to publish to |
| `format` | `json` | Record encoding on the wire |
| `rdkafka.{property}` | none | Any librdkafka client property, for TLS, SASL or acknowledgement tuning |

```yaml
pipeline:
  outputs:
    - name: kafka
      match: "*"
      brokers: kafka-0.kafka-headless.logging.svc:9092
      topics: app-logs
      rdkafka.request.required.acks: "1"
```

`rdkafka.request.required.acks` controls how many broker replicas must acknowledge a write before Kafka tells Fluent Bit it is accepted; raise it when losing a record on a broker failure is not acceptable, at a cost in throughput. [The Kafka manual](/docs/kafka/) covers operating the brokers this output depends on.

### A Third Option: OTLP

The `opentelemetry` output plugin sends logs over OTLP (the OpenTelemetry Protocol) to a Collector or any OTLP-compatible backend, on `host`/`port` (default `127.0.0.1:80`) and `logs_uri` (default `/v1/logs`). Reach for it when logs need to converge with traces and metrics behind one Collector rather than a dedicated log store. [The OpenTelemetry manual](/docs/opentelemetry/) owns the Collector's own receiver, processor and exporter pipeline; a Collector processor is not the same thing as a Fluent Bit filter, but the shape, data in, work done, data out, is the same idea in both tools.

## Buffer Data and Handle a Slow Backend

Every record Fluent Bit reads is held in a chunk, an internal, immutable unit of buffered data roughly 2 MiB in size, before it is handed to an output. How chunks are held, and what happens when an output cannot keep up, is controlled per input with `storage.type`.

| `storage.type` | Behavior | Trade-off |
| --- | --- | --- |
| `memory` (default) | Chunks exist only in memory until flushed | Fast, but a crash loses whatever has not been flushed |
| `filesystem` | Chunks are written to disk and mirrored in memory where space allows | Survives a crash or restart, at the cost of disk I/O |
| `memrb` | A fixed-size in-memory ring buffer that drops the oldest chunk when full | Keeps ingesting under sustained pressure instead of pausing, at the cost of losing old data silently |

With `storage.type: memory`, `mem_buf_limit` (default: no limit) is the ceiling on how much unflushed data one input may hold. Reaching it pauses that input until an output drains enough memory, which is backpressure: the slow part of the pipeline forces the fast part to wait, rather than one or the other failing. With `storage.type: filesystem`, the global `storage.path` setting gives chunks somewhere to live on disk, and `storage.max_chunks_up` bounds how many stay loaded in memory at once; `storage.pause_on_chunks_overlimit` decides whether reaching that limit still lets new data reach the filesystem (`off`, the default) or pauses entirely (`on`).

The setting that matters most when a backend goes down for a while is `storage.total_limit_size`, set per output, which bounds the filesystem queue that output may accumulate. Once that queue is full, Fluent Bit discards the oldest chunk in it to make room for new data, so recent logs survive an outage and the oldest ones are the first to go, rather than the input stalling outright:

```yaml
pipeline:
  inputs:
    - name: tail
      path: /var/log/containers/*.log
      storage.type: filesystem

  outputs:
    - name: loki
      match: "*"
      host: loki.observability.svc
      storage.total_limit_size: 1G
```

Set `storage.total_limit_size` from how long a realistic outage lasts and how much log volume your nodes produce in that time; an unset limit means an output that is down indefinitely can fill the disk `storage.path` lives on. Watch `storage.backlog.mem_limit` too: it bounds memory used while Fluent Bit reloads filesystem chunks back into memory on startup, separate from `mem_buf_limit`, which governs new data.

## Write Configuration in YAML

Fluent Bit historically used a custom `.conf` format, usually called classic mode: `[SECTION]` blocks of `Key Value` lines, which you will still see in older examples and in some vendor documentation. As of Fluent Bit 3.2, the project's own documentation calls YAML "the standard configuration format," and states plainly that classic configuration files will be deprecated at the end of 2026, a few weeks from this manual's check date. Every example in this manual uses YAML; write new configuration in it, and plan to migrate any classic `.conf` file you still run.

A YAML configuration file has a small set of top-level sections, most of which this manual has already used piece by piece:

| Section | Holds |
| --- | --- |
| `service` | Global settings: flush interval, log level, the HTTP monitoring server |
| `pipeline` | The `inputs`, `filters` and `outputs` lists that make up the data path |
| `parsers` | Named parser definitions, referenced from inputs or filters by name |
| `multiline_parsers` | Named multiline parser definitions |
| `env` | Environment variables available to the rest of the file via `${VAR}` substitution |
| `includes` | Other YAML files to load as part of this one |

A complete minimal file, combining a `tail` input, the regex parser from [Turn Text Into Structured Records With Parsers](#turn-text-into-structured-records-with-parsers), the `kubernetes` filter and a `stdout` output:

```yaml
service:
  flush: 1
  log_level: info
  http_server: on
  http_port: 2020

parsers:
  - name: access_log
    format: regex
    regex: '^(?<host>[^ ]*) [^ ]* [^ ]* \[(?<time>[^\]]*)\] "(?<method>\S+) (?<path>\S+) \S+" (?<code>[0-9]+) (?<size>[0-9]+)$'
    time_key: time
    time_format: "%d/%b/%Y:%H:%M:%S %z"

pipeline:
  inputs:
    - name: tail
      path: /var/log/containers/*.log
      tag: kube.*
      db: /var/lib/fluent-bit/tail.db

  filters:
    - name: kubernetes
      match: kube.*

  outputs:
    - name: stdout
      match: "*"
```

Check a configuration file before trusting it in a deployment. `--dry-run` loads it and exits, printing any error without starting the pipeline:

```console
$ fluent-bit --dry-run -c fluent-bit.yaml
```

If you only have a command-line invocation (the `-i`, `-p` and `-o` flags) and want it as a reusable file, the `-G` flag turns it into YAML on its way out, which is a quick way to see Fluent Bit's own expected shape for a plugin you have not configured as YAML before:

```console
$ fluent-bit -i cpu -o stdout -G generated.yaml
```

## Operate Fluent Bit

Deploying the pipeline is the start; running it over time means upgrading it safely, knowing what it can and cannot do without a network, and keeping its access to the Kubernetes API no wider than it needs.

**Upgrades.** A Helm upgrade replaces the DaemonSet's pods one node at a time by default, so a rolling upgrade does not stop log collection cluster-wide, though a node briefly loses its own agent while the replacement starts. Read the release notes for every version you cross; a parser or filter option can be renamed or removed between major versions. Keep your rendered manifests and `values.yaml` from the last known-good install so a rollback is `helm rollback`, not a reconstruction from memory.

**Running disconnected.** A node whose Fluent Bit uses `storage.type: filesystem` keeps writing chunks to local disk while its output is unreachable, and resumes sending once the link returns, bounded by whatever `storage.total_limit_size` you set, as covered in [Buffer Data and Handle a Slow Backend](#buffer-data-and-handle-a-slow-backend). What it cannot do while the Kubernetes API, or the kubelet with `Use_Kubelet` on, is unreachable is enrich logs from a pod it has no cached metadata for; a newly scheduled pod's logs may ship without `kubernetes.*` fields until connectivity returns. Test that gap deliberately before you rely on the design: cut the node's access to the API server, start a new pod, and read what its logs look like at the backend.

**Least privilege for the Kubernetes filter.** The service account the `kubernetes` filter runs as needs read access to `namespaces` and `pods` across the cluster, which is already broad; it does not need write access to anything, and it does not need `nodes/proxy` unless you have turned on `Use_Kubelet`. Confirm the role the chart created matches that:

```console
$ kubectl get clusterrole fluent-bit-collector -o yaml
```

Do not reuse that service account or its ClusterRole for anything else running in the same pod; a filter that only needs to read metadata has no reason to share credentials with a process that needs more.

## When It Breaks

### Logs Stop Arriving at the Backend

Symptom: the backend shows no new records, but the Fluent Bit pods are running. Likely causes, in order: the output's endpoint is unreachable or rejecting connections, the filesystem buffer has filled and `storage.total_limit_size` is discarding chunks faster than they are produced, or the output's `match` pattern no longer matches the tags flowing through the pipeline. Check the HTTP metrics endpoint for error counts per output:

```console
$ curl -s http://127.0.0.1:2020/api/v1/metrics | python3 -m json.tool
```

Fix the endpoint, networking or credentials the output needs, confirm `match` against the tags the input is actually producing, or raise `storage.total_limit_size` if the backlog is the real bottleneck.

### Kubernetes Metadata Is Missing From Records

Symptom: records reach the backend, but `kubernetes.pod_name`, `namespace_name` or labels are absent or empty. Likely causes, in order: the `kubernetes` filter's `match` does not cover the input's tag, the service account lacks RBAC to read pods or namespaces, or `Use_Kubelet` is on without the `nodes/proxy` permission it needs. Read the filter's own error output in the pod's log:

```console
$ kubectl logs -n logging daemonset/fluent-bit-collector | grep -i kube
```

Align the filter's `match` with the input's `tag`, and grant the missing RBAC verb or resource.

### A Container's Long Log Lines Arrive Broken Across Several Records

Symptom: one application log line, especially a stack trace, shows up at the backend as several unrelated short records. Cause: the `tail` input has no multiline parser, so the container runtime's own line splitting (CRI splits anything over roughly 16 KiB) and the application's own multi-line output both pass through unjoined. Confirm the input's configuration:

```console
$ kubectl get configmap -n logging fluent-bit-collector -o yaml
```

Add `multiline.parser: cri` for runtime-level splitting, and a language-specific parser such as `java` or a custom regex multiline parser, as shown in [Join Multi-Line Records With a Multiline Parser](#join-multi-line-records-with-a-multiline-parser), for application-level splitting.

### An Input Stops Reading After a Restart or Looks Like It Lost History

Symptom: after a pod restart, recent log history that should still be on disk never reaches the backend, or the opposite, the same lines arrive twice. Likely causes, in order: the `db` file lives on a volume that was not actually persistent and was recreated empty, two `tail` inputs point at the same `db` file, or you are seeing the small amount of at-least-once duplication the design accepts. Compare the `db` file's modification time with the pod's actual uptime:

```console
$ kubectl exec -n logging daemonset/fluent-bit-collector -- ls -la /var/lib/fluent-bit/tail.db
```

Mount `db` on a volume that survives pod recreation if persistence across restarts matters, and give every `tail` input its own `db` path.

### The Node Runs Out of Memory or Disk Because of Fluent Bit's Buffer

Symptom: the Fluent Bit pod is evicted or OOMKilled, or the node's disk fills, during a backend outage. Cause: `mem_buf_limit` or `storage.total_limit_size` was never set, so the buffer grew without bound while the output could not drain it. Check the current buffer size against what you expect:

```console
$ curl -s http://127.0.0.1:2020/api/v1/storage | python3 -m json.tool
```

Set `mem_buf_limit` on memory-buffered inputs and `storage.total_limit_size` on every output, sized from a real estimate of outage duration times log volume, as covered in [Buffer Data and Handle a Slow Backend](#buffer-data-and-handle-a-slow-backend).

## Choosing Fluent Bit

Fluent Bit's case is footprint and the DaemonSet role: a small, fast binary comfortable running once per node across a large fleet, with Kubernetes metadata enrichment built in. Fluentd, its older sibling under the same CNCF project, has a larger plugin catalog and a more flexible Ruby runtime at the cost of a heavier process; a team already depending on a Fluentd-only plugin, or running a central aggregation tier rather than a per-node agent, may be better served by it, and the two can forward to each other during a gradual migration. An OpenTelemetry Collector covers the same input-process-output shape for logs plus traces and metrics in one process, and is the better choice when a team wants one agent and one configuration format across all three signal types; Fluent Bit stays the lighter, purpose-built choice when container log collection at the node level is the job.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm repo add fluent https://fluent.github.io/helm-charts/` | Add the official chart repository |
| `helm upgrade --install fluent-bit-collector fluent/fluent-bit-collector --version 1.2.0 -n logging --create-namespace -f values.yaml` | Install or update the DaemonSet |
| `kubectl get daemonset -n logging fluent-bit-collector` | Confirm a pod is scheduled on every node |
| `docker compose up -d` | Start the standalone host agent lab |
| `fluent-bit --dry-run -c fluent-bit.yaml` | Validate a configuration file without starting the pipeline |
| `fluent-bit -i cpu -o stdout -G generated.yaml` | Generate a YAML file from command-line flags |
| `curl -s http://127.0.0.1:2020/api/v1/health` | Health check (string response) |
| `curl -s http://127.0.0.1:2020/api/v1/metrics` | Per-plugin metrics, including output errors |
| `curl -s http://127.0.0.1:2020/api/v1/storage` | Buffered chunk and storage metrics |
| `kubectl logs -n logging daemonset/fluent-bit-collector --tail=20` | Read one node's agent log |

| Setting | Default | Meaning |
| --- | --- | --- |
| `tail.db` | none | SQLite file tracking read offsets across restarts |
| `kubernetes.Use_Kubelet` | `Off` | Query the kubelet instead of the API server for pod metadata |
| `kubernetes.kube_meta_cache_ttl` | `0` (no expiry) | How long cached pod metadata is trusted before re-fetching |
| `storage.type` | `memory` | Buffer in memory only, or also on the filesystem |
| `mem_buf_limit` | none | Memory ceiling per input before it pauses (backpressure) |
| `storage.total_limit_size` | none | Filesystem queue ceiling per output; oldest chunk is dropped past it |
| `service.flush` | `1` | Seconds between flushes to outputs |
| `service.http_port` | `2020` | HTTP monitoring server port |

## Sources

- [Fluent Bit announcements](https://fluentbit.io/announcements/): the current stable release and its date.
- [Fluent Bit GitHub releases](https://github.com/fluent/fluent-bit/releases): release history and tags.
- [What is Fluent Bit](https://docs.fluentbit.io/manual/about/what-is-fluent-bit): the project's own statement of its CNCF status under Fluentd.
- [CNCF Fluentd project page](https://www.cncf.io/projects/fluentd/): the graduated maturity level the Fluentd project, and Fluent Bit within it, carries.
- [`fluent-bit-collector` on Artifact Hub](https://artifacthub.io/packages/helm/fluent/fluent-bit-collector): the official DaemonSet chart, its version and app version.
- [Fluent Helm charts repository](https://github.com/fluent/helm-charts): chart source, including the superseded `fluent-bit` chart's deprecation notice.
- [New Fluent Bit Helm charts](https://fluentbit.io/blog/2026/03/23/new-fluent-bit-helm-charts/): why the collector and aggregator charts replaced the single `fluent-bit` chart.
- [Configuring Fluent Bit](https://docs.fluentbit.io/manual/administration/configuring-fluent-bit): YAML's standard-format status and the classic format's 2026 deprecation date.
- [Tail input plugin](https://docs.fluentbit.io/manual/pipeline/inputs/tail): path, buffering and the `db` offset-tracking option.
- [Kubernetes filter plugin](https://docs.fluentbit.io/manual/pipeline/filters/kubernetes): metadata correlation, `Use_Kubelet`, caching and RBAC needs.
- [Multiline parsing](https://docs.fluentbit.io/manual/pipeline/filters/multiline-stacktrace): built-in and custom multiline parsers for stack traces.
- [Buffering and storage](https://docs.fluentbit.io/manual/administration/buffering-and-storage): chunks, `storage.type`, backpressure and `storage.total_limit_size`.
- [Loki output plugin](https://docs.fluentbit.io/manual/pipeline/outputs/loki), [Kafka output plugin](https://docs.fluentbit.io/manual/pipeline/outputs/kafka) and [OpenTelemetry output plugin](https://docs.fluentbit.io/manual/pipeline/outputs/opentelemetry): backend-specific settings and defaults.
