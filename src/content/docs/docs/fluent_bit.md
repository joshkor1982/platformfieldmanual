---
title: "Fluent Bit Field Manual"
description: "Deploy Fluent Bit as a Kubernetes DaemonSet or a standalone host agent, build an input-parser-filter-output pipeline that enriches logs with Kubernetes metadata, and keep it delivering when a backend goes down."
sidebar:
  label: "Fluent Bit"
  order: 108
---

Download the [Fluent Bit PDF](/field-manuals/fluent_bit.pdf) for offline use, the [EPUB](/field-manuals/epub/fluent_bit.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#fluent-bit-field-manual).

## About This Manual

This manual covers Fluent Bit, an agent that collects, processes and forwards logs. It shows you how to deploy Fluent Bit as a Kubernetes DaemonSet (a workload that runs one pod on every node) or as a standalone host agent, build a pipeline that reads, parses, enriches and ships logs, and keep delivery going when a backend is slow or down. It does not cover writing custom plugins in C or Go, running the backends that receive the logs, or every setting of every plugin. Read [the Observability manual](/docs/observability/) first for why you ship logs and how to query them in Loki. [The OpenTelemetry manual](/docs/opentelemetry/) covers the OpenTelemetry Collector, and [the Kafka manual](/docs/kafka/) covers running Kafka brokers. You need a disposable Kubernetes cluster with [Helm](/docs/helm/), or a Linux host with Docker.

Commands, configuration keys and defaults were checked on 2026-12-12 against the official Fluent Bit documentation, its GitHub releases and the Helm chart source. The manual was written against **Fluent Bit 5.2.1** (released 2026-11-24) and the official **fluent-bit-collector** Helm chart **1.2.0** (app version 5.2.1). To install on Kubernetes, start at [On Kubernetes With Helm](#on-kubernetes-with-helm). If logs stop arriving or arrive wrong, go to [Failure Modes and Fixes](#failure-modes-and-fixes). For commands and defaults, go to [Quick Reference](#quick-reference).

## Purpose and Scope

Every running program writes logs: lines of text that record what happened. On a server, those lines sit in files. Local log files have limited retention: they disappear when files rotate, pods are evicted or nodes are replaced. Kubernetes normally keeps the logs of one previous container instance, but that is not a durable, searchable archive, and you do not want to log in to each node to read them. Fluent Bit solves this problem. It reads log data where programs write it, processes it, and sends it to a central store where you can search it. Fluent Bit is one compiled program written in C, so it starts fast and uses little memory.

On Kubernetes, Fluent Bit usually runs as a DaemonSet. Each Fluent Bit pod reads the container log files that the node's container runtime already writes to disk. On a plain Linux host or a virtual machine, the same program runs as a standalone agent. It reads application log files, or it receives logs that another process forwards to it over the network. In both cases, the applications do not change. Fluent Bit collects what they already write.

Every Fluent Bit configuration is a pipeline with four kinds of stage. The rest of this manual follows these stages in order:

| Stage | What it does |
| --- | --- |
| Input | Reads data in: a log file, a network socket, a system metric |
| Parser | Turns unstructured text into named fields (a timestamp, a message, a status code) |
| Filter | Changes or enriches a record already in the pipeline, such as adding metadata |
| Output | Sends the finished record to a backend: a database, a queue, an HTTP endpoint |

Each record also carries a tag: a short dotted name, such as `app.test` or `kube.var.log.containers.checkout.log`, that the input sets. Filters and outputs each have a `match` pattern, and they act only on records whose tag fits that pattern. A `*` in the pattern matches any characters. For example, `match: kube.*` selects every record whose tag starts with `kube.`, and `match: "*"` selects every record. Tags are how you send different logs through different filters and outputs. A record whose tag matches no output never reaches a backend.

A concrete example ties these ideas together. A container writes one line of plain text, and the container runtime stores it in the container's log file with a timestamp and stream name in front:

```text
2026-12-12T09:14:02.511Z stderr F error: connection refused to db-primary:5432
```

The `tail` input (covered in [Read Container Logs With the Tail Input](#read-container-logs-with-the-tail-input)) reads that line from the file Kubernetes created for the container. A parser recognizes the runtime's line format and splits it into a timestamp, a stream and a message. The `kubernetes` filter (covered in [Filter and Enrich Records in Flight](#filter-and-enrich-records-in-flight)) uses the file name to find which pod and namespace wrote the line, and adds that metadata. The record that leaves the pipeline is JSON (JavaScript Object Notation, a text format for structured data). It holds the original message plus the pod name, the namespace and the pod's labels:

```json
{"time": "2026-12-12T09:14:02.511Z", "log": "error: connection refused to db-primary:5432", "kubernetes": {"pod_name": "checkout-7f9d8-abcde", "namespace_name": "shop", "labels": {"app": "checkout"}}}
```

An output then sends that record to a backend, the system that stores and indexes logs, such as Loki or Elasticsearch. There you can search by namespace or pod without opening a file on the node.

The figure shows that path inside one Fluent Bit pod, and the two pieces of state it can keep on the node disk so it can restart without losing its place.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/fluent_bit-light.svg" alt="One Fluent Bit pod on a Kubernetes node, in three bands. 1: the tail input reads new lines from the container log files under /var/log/containers and saves each file's inode and byte offset in its position database, tail.db, on the node disk. 2: records tagged kube.* pass to the kubernetes filter. 3: the filter asks the API server on port 443 for the pod's metadata and caches it. 4: records whose tag matches the output's pattern pass to the loki output. Chunks the output has not delivered yet wait in storage.path on the node disk. 5: the output pushes records to Loki on port 3100 and retries from the buffer while Loki is down." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/fluent_bit-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Follow the red path from the tail input to Loki. The position database and the buffer chunks are what let a restarted pod resume reading and resend what Loki has not yet accepted.</figcaption>
</figure>

Fluentd is an older, Ruby based project from the same community. It has more plugins and uses more memory, and Fluentd and Fluent Bit can forward logs to each other. This manual does not teach Fluentd. Fluent Bit's documentation describes it as "a CNCF graduated project under the umbrella of Fluentd". The Cloud Native Computing Foundation (CNCF) graduated Fluentd in 2019, and Fluent Bit carries that status as part of the Fluentd project, not as a separate project with its own rating.

## Deploy Fluent Bit

Now that you know what Fluent Bit does, install it. Fluent Bit runs as a Kubernetes DaemonSet through its official Helm chart, or as a single container on a host outside any cluster. Pick the method that matches where your logs are written.

### On Kubernetes With Helm

Choose this method when Fluent Bit collects container logs from every node of a Kubernetes cluster. This is the main case in this manual.

The project used to publish one chart, `fluent-bit`, for every use. In March 2026 it split that chart in two. `fluent-bit-collector` runs a DaemonSet that collects logs on every node, the role this manual covers. `fluent-bit-aggregator` runs a StatefulSet (a workload whose pods keep stable names and storage) that receives logs from collectors and forwards them to backends. The old `fluent-bit` chart still installs, but its README says the two new charts replace it and that it will be deprecated when Fluent Bit 5.3.0 is released. Use the current chart: [`fluent/fluent-bit-collector` on Artifact Hub](https://artifacthub.io/packages/helm/fluent/fluent-bit-collector).

Add the chart repository:

```console
$ helm repo add fluent https://fluent.github.io/helm-charts/
```

Refresh the repository's index so Helm sees the current chart version:

```console
$ helm repo update fluent
```

Before you write your settings, know what the chart already does. Its default pipeline has a `tail` input that reads `/var/log/containers/*.log` with the `cri` multiline parser (covered in [Join Multi-Line Records With a Multiline Parser](#join-multi-line-records-with-a-multiline-parser)). A `kubernetes` processor (a filter attached to that one input, covered in [Attach a Filter to One Input as a Processor](#attach-a-filter-to-one-input-as-a-processor)) adds pod metadata. The only output is `stdout`, which prints records to the pod's own log. `stdout` is useful for a first look, but it is not a backend. The chart also leaves CPU and memory limits empty, and it keeps buffered data and file read positions only in memory unless you turn on storage.

Write a `values.yaml` that sets resource limits, turns on storage and sends records to a backend:

```yaml
resources:
  requests:
    cpu: 100m
    memory: 128Mi
  limits:
    memory: 256Mi

storage:
  enabled: true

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

Each part of this file does one job:

- `storage.enabled: true` mounts the node directory `/var/fluent-bit/data` into the pod. The chart then buffers data on that disk. It also keeps the `tail` input's position database there, so a new pod resumes where the old one stopped. Without this setting, the chart removes the position database. The chart's input also sets `read_from_head: true`, so every new pod then reads each container log file from the start and sends duplicate records.
- `config.pipeline.outputs` replaces the chart's whole default output list, so `stdout` is no longer used.
- `alias` gives the output a readable name in Fluent Bit's own log and metrics.

Disk storage preserves queued data across pod restarts; it does not change the output's retry limit. This output keeps the default `retry_limit` of `1`, so it discards a chunk after one failed retry. To ride out a backend outage, also set `retry_limit: no_limits` and an explicit `storage.total_limit_size` on the output, as [Buffer Data and Handle a Slow Backend](#buffer-data-and-handle-a-slow-backend) and [Control How Long Fluent Bit Retries](#control-how-long-fluent-bit-retries) explain.

Install the chart into its own namespace, pinned to the version you verified:

```console
$ helm upgrade --install fluent-bit-collector fluent/fluent-bit-collector --version 1.2.0 -n logging --create-namespace -f values.yaml
```

Confirm that every node has a running pod. The `DESIRED` and `READY` columns show the same number when every pod is up:

```console
$ kubectl get daemonset -n logging fluent-bit-collector
```

Read the log of one Fluent Bit pod to confirm it is sending, not failing. Look for `[error]` or `[warn]` lines that name the output:

```console
$ kubectl logs -n logging daemonset/fluent-bit-collector --tail=20
```

This command reads one pod that the DaemonSet selects. To read the pod on a specific node, see the start of [Failure Modes and Fixes](#failure-modes-and-fixes).

### On Kubernetes With Manifests

This manual uses the official Helm chart. If your deployment process consumes plain manifests, render that chart with `helm template` and review the generated RBAC (role-based access control, the Kubernetes permission system) and volume mounts before you apply them.

### With Docker Compose

Choose this method for a host agent lab: one virtual machine or workstation where Fluent Bit receives logs over the network or reads local log files, with no Kubernetes. This setup is a lab starting point, not a production design.

Save the pipeline that Fluent Bit loads as `fluent-bit.yaml`:

```yaml
service:
  flush: 1
  log_level: info
  http_server: on
  http_listen: 0.0.0.0
  http_port: 2020
  health_check: on
  storage.path: /var/lib/fluent-bit/storage
  storage.metrics: on

pipeline:
  inputs:
    - name: forward
      listen: 0.0.0.0
      port: 24224
      storage.type: filesystem

    - name: http
      listen: 0.0.0.0
      port: 9880
      storage.type: filesystem

  outputs:
    - name: stdout
      match: "*"
```

This file sets up the following:

- The `forward` input listens on port 24224 for the forward protocol, which Fluentd and other Fluent Bit agents use to send logs.
- The `http` input accepts JSON records over HTTP on port 9880. It gives you a way to send a test record with `curl`.
- `http_server: on` starts the monitoring server on port 2020, and `health_check: on` adds its health endpoint.
- `storage.path` and `storage.type: filesystem` keep buffered records on disk, as [Buffer Data and Handle a Slow Backend](#buffer-data-and-handle-a-slow-backend) explains. `storage.metrics: on` adds the storage endpoint that the troubleshooting steps use.
- The `stdout` output prints every record to the container's log, which Compose captures.

Save the Compose file as `compose.yaml` in the same directory:

```yaml
services:
  fluent-bit:
    image: fluent/fluent-bit:5.2.1
    restart: unless-stopped
    ports:
      - "24224:24224"
      - "9880:9880"
      - "2020:2020"
    volumes:
      - ./fluent-bit.yaml:/fluent-bit/etc/fluent-bit.yaml:ro
      - fluent-bit-buffer:/var/lib/fluent-bit
    command: ["-c", "/fluent-bit/etc/fluent-bit.yaml"]

volumes:
  fluent-bit-buffer:
```

The named volume keeps the buffer across container restarts. The file has no Compose `healthcheck`, because the official image is distroless: it holds Fluent Bit and its libraries, with no shell, `curl` or `ls`. A check that runs a command inside the container fails. Check health from the host instead, as shown below.

These port mappings listen on every network interface of the host, and the `forward` and `http` inputs accept data with no authentication. On a shared network, write each mapping as `127.0.0.1:2020:2020` or block the ports with a firewall.

Start the container in the background:

```console
$ docker compose up -d
```

Confirm that Fluent Bit reports healthy. The response is `ok`:

```console
$ curl -s http://127.0.0.1:2020/api/v1/health
```

Send a test record to the `http` input. The last part of the URL, `app.test`, becomes the record's tag:

```console
$ curl -s -X POST -H 'Content-Type: application/json' -d '{"level":"info","msg":"hello from the lab"}' http://127.0.0.1:9880/app.test
```

Follow Fluent Bit's output and confirm a line that starts with `[0] app.test:` and holds `"level"=>"info"` and `"msg"=>"hello from the lab"`. Press Ctrl+C to stop following:

```console
$ docker compose logs -f fluent-bit
```

Before you rely on either deployment, pin every image by digest (the `sha256:` hash of the image content), give the agent backend credentials that can write only to the topics or indices it needs, and put TLS in front of any port that leaves the host. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover these steps. Size storage and retention on the backend, not inside Fluent Bit.

## Read and Check a YAML Configuration File

Both deployments run from a configuration file. Before you build a pipeline stage by stage, learn how the file is laid out and how to check it.

Older Fluent Bit setups use a custom `.conf` format, called classic mode: `[SECTION]` blocks of `Key Value` lines. You still see it in older examples and in some vendor documentation. Since Fluent Bit 3.2, the documentation names YAML "the standard configuration format", and it states that classic configuration files will be deprecated at the end of 2026. Every example in this manual uses YAML. Write new configuration in YAML, and plan to convert any `.conf` file you still run.

A YAML configuration file has these top-level sections:

| Section | Holds |
| --- | --- |
| `service` | Global settings: flush interval, log level, the HTTP monitoring server, buffer storage |
| `pipeline` | The `inputs`, `filters` and `outputs` lists that make up the data path |
| `parsers` | Named parser definitions, used by inputs or filters by name |
| `multiline_parsers` | Named multiline parser definitions |
| `env` | Variables that the rest of the file reads with `${VAR}` substitution |
| `includes` | Other YAML files to load as part of this one |

Three rules about keys and values prevent common mistakes:

- The documentation writes key names in lowercase, such as `use_kubelet`. Older examples write the same keys in mixed case, such as `Use_Kubelet`. Fluent Bit accepts both.
- `match` patterns are case-sensitive. `match: Kube.*` does not select a record tagged `kube.app`.
- Quote a `match` value that is only `*`, as in `match: "*"`, because a bare `*` has a special meaning in YAML.

Check a file before you deploy it. The `--dry-run` flag loads the file, validates every section and property, prints `configuration test is successful`, and exits without starting the pipeline. Since Fluent Bit 4.2, it also rejects misspelled property names. On failure, it prints the errors and exits with a non-zero code:

```console
$ fluent-bit --dry-run -c fluent-bit.yaml
```

If Fluent Bit is not installed on your workstation, run the same check in the official image from the directory that holds the file:

```console
$ docker run --rm -v "$PWD/fluent-bit.yaml:/fluent-bit/etc/fluent-bit.yaml:ro" fluent/fluent-bit:5.2.1 --dry-run -c /fluent-bit/etc/fluent-bit.yaml
```

Fluent Bit 5.2 and later can also write YAML for you. If you have a pipeline defined with command-line flags (`-i` for an input, `-o` for an output, `-m` for a match pattern, `-p` for a property), the `-G` flag (long form `--generate-config`) prints the same pipeline as YAML and exits without starting it. Redirect the output to a file. The redirect replaces any existing file with that name:

```console
$ fluent-bit -i cpu -o stdout -m '*' -G > generated.yaml
```

The generated file shows the YAML shape Fluent Bit expects for those plugins:

```yaml
pipeline:
  inputs:
    - "name": "cpu"
  outputs:
    - "name": "stdout"
      "match": "*"
```

## Read Container Logs With the Tail Input

With the file layout known, start with the first pipeline stage: getting data in. The `tail` input reads lines that programs append to files, the same way the `tail -f` command does. It is the input the DaemonSet uses to read container log files.

These settings matter most in practice:

| Setting | Default | Meaning |
| --- | --- | --- |
| `path` | none | File pattern to read; Kubernetes DaemonSets use `/var/log/containers/*.log` |
| `tag` | none | Tag for records from this input; a `*` is replaced with the file path |
| `db` | none | Path to a SQLite database that stores each file's read position |
| `read_from_head` | `false` | For a file with no stored position at startup, read from the start instead of the end |
| `buffer_chunk_size` | `32k` | Starting read buffer per file |
| `buffer_max_size` | `32k` | Largest size the read buffer can grow to for one file |
| `mem_buf_limit` | none | Memory limit for data this input has read but not yet sent; the input pauses when it reaches the limit |
| `refresh_interval` | `60` | Seconds between scans for new files that match `path` |
| `skip_long_lines` | `false` | Skip a line longer than `buffer_max_size` instead of stopping reading that file |

The `db` setting lets Fluent Bit restart without reading lines twice or skipping them. It stores two values per file in a small SQLite database: the file's inode (the number the filesystem uses to identify a file, which stays the same when the file is renamed) and the byte offset Fluent Bit last read. After a restart, the input resumes from the stored offset. After a crash, the stored offset can be slightly behind what Fluent Bit already sent, so a few lines can arrive twice. The database records only how far the input has read; it avoids starting every file over after a restart, but it does not prove delivery to the backend. Reliable delivery also depends on persistent chunks, retry behavior, storage capacity and the output's acknowledgements, and a crash can cause duplicates or loss. Test the whole pipeline's failure behavior before you promise a delivery guarantee. Give every `tail` input its own `db` file, as the documentation recommends.

Without `db`, Fluent Bit keeps read positions only in memory, and a restart loses them. With the default `read_from_head: false`, the restarted agent starts at the end of each file and skips lines written while it was down. With `read_from_head: true`, as the Helm chart sets, it reads each file from the start and sends duplicates. In a DaemonSet, put `db` on a hostPath volume (a node directory mounted into the pod) so it outlives the pod. The chart does this when you set `storage.enabled: true`.

A minimal `tail` input for container logs looks like this:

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

The `multiline.parser: cri` line matters for container logs. Container runtimes such as containerd and CRI-O write log files in the CRI format (CRI is the container runtime interface, the standard way Kubernetes talks to runtimes). They split any log line longer than about 16 KiB across several file lines and mark each piece as partial. Without a multiline parser that understands that format, one long log line arrives at the output as several broken records.

## Turn Text Into Structured Records With Parsers

The `tail` input gives you each line as one text field, usually named `log`. A parser turns that text into named fields that a filter or a backend can act on. Fluent Bit ships several parser formats. Two of them cover most logs, and a third mechanism handles entries that span several lines, such as stack traces.

### Parse Unstructured Lines With a Regex Parser

A regex parser uses a regular expression (a pattern language for matching text) with named capture groups. Each group name becomes a field in the record. Use it when a log line has no structure of its own, such as a web server's access log line:

```text
192.0.2.20 - - [12/Dec/2026:09:14:02 +0000] "GET /healthz HTTP/1.1" 200 12
```

Define the parser with one named capture group for each field you want:

```yaml
parsers:
  - name: access_log
    format: regex
    regex: '^(?<host>[^ ]*) [^ ]* [^ ]* \[(?<time>[^\]]*)\] "(?<method>\S+) (?<path>\S+) \S+" (?<code>[0-9]+) (?<size>[0-9]+)$'
    time_key: time
    time_format: "%d/%b/%Y:%H:%M:%S %z"
    types: code:integer size:integer
```

`time_key` names the captured field that holds the timestamp. `time_format` describes that timestamp with strftime codes (the `%d`, `%b`, `%Y` codes from the C time library). `types` converts named fields from the default string type. Applied to the line above, the parser produces `host`, `method`, `path`, `code` (an integer) and `size` (an integer) as separate fields. A backend can then filter or count by `code` without parsing text again.

### Decode JSON Log Lines With the JSON Parser

Many applications already write one JSON object per log line. The `json` parser decodes that object into fields directly, with no regular expression:

```yaml
parsers:
  - name: app_json
    format: json
    time_key: time
    time_format: "%Y-%m-%dT%H:%M:%S %z"
```

Given `{"time": "2026-12-12T09:14:02 +0000", "level": "error", "msg": "connection refused"}`, this parser produces a record with `level` and `msg` as top-level fields, and it uses `time` as the record's timestamp. Prefer the JSON parser whenever the application already writes JSON. It costs less to run than a regular expression, and an unexpected character inside a message does not break it.

### Apply a Parser to Records

A parser definition does nothing until something uses it by name. Two places can use one. The `parser` key on a `tail` input parses each line as the input reads it. The `parser` filter parses one field of records that are already in the pipeline. On Kubernetes, use the filter: the `cri` multiline parser on the input already handles the runtime's line format, and the application's own text is left in the `log` field.

This filter parses the `log` field of every record tagged `kube.*` with the `access_log` parser:

```yaml
pipeline:
  filters:
    - name: parser
      match: kube.*
      key_name: log
      parser: access_log
      reserve_data: on
```

`key_name` names the field to parse. `reserve_data: on` keeps the record's other fields, such as Kubernetes metadata. Its default, `off`, drops every field except the parsed ones. `preserve_key: on` also keeps the original `log` text.

You can define parsers in the main file's `parsers` section, or in a separate file that the `service` section loads with `parsers_file`:

```yaml
service:
  parsers_file: /fluent-bit/etc/parsers.yaml
```

With the Helm chart, put parser definitions under `config.parsers` in `values.yaml`, because the chart sets `parsers_file` itself. Setting `config.parsers` replaces the chart's default list, and that list holds a parser named `kubernetes-tag` that the chart's `kubernetes` processor needs. Copy that entry into your list from the chart's default `values.yaml`, or the processor cannot read pod names from tags.

### Join Multi-Line Records With a Multiline Parser

A stack trace, or any log entry an application writes across several lines, arrives as several separate records unless Fluent Bit knows they belong together. A multiline parser solves this. It uses one pattern that recognizes the first line of an entry and another that recognizes a continuation line.

For files read by `tail`, attach the multiline parser to the input. This costs less than joining records later in a filter:

```yaml
pipeline:
  inputs:
    - name: tail
      path: /var/log/app/*.log
      multiline.parser: java
```

Fluent Bit ships built-in multiline parsers for common stack trace formats, including `java`, `go` and `python`. It also ships `docker` and `cri` for the runtime-level splitting described in [Read Container Logs With the Tail Input](#read-container-logs-with-the-tail-input). You can list more than one parser, separated by commas, such as `multiline.parser: docker, cri`. Fluent Bit uses the first parser that matches the log; it does not run the parsers one after another, so a list cannot rebuild both runtime fragments and an application stack trace.

For container logs that contain application stack traces, rebuild the runtime fragments at the input with `cri`, then join the trace lines with one buffered `multiline` filter on the `log` field. Put that filter before any other filter: it sends each assembled record back to the start of the pipeline, so filters ahead of it would run twice:

```yaml
pipeline:
  inputs:
    - name: tail
      path: /var/log/containers/*.log
      multiline.parser: cri

  filters:
    - name: multiline
      match: "*"
      multiline.key_content: log
      multiline.parser: java
      buffer: on
```

For a format no built-in parser covers, define your own with named states. Each rule has a `state`, a `regex` and a `next_state`. The first rule's state is always `start_state`, and its regex matches the first line of an entry. Later rules match continuation lines:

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

With this parser, a line such as `Dec 12 09:14:02 request failed` starts an entry, and each following line that begins with spaces and `at` joins it. `flush_timeout` (in milliseconds) is how long Fluent Bit waits for another continuation line before it sends the entry. Set it higher than the longest gap you expect between lines of one trace. Use the parser by name on the input, as in `multiline.parser: app_trace`.

## Filter and Enrich Records in Flight

With records parsed, the next stage changes them. A filter changes a record that is already in the pipeline: it adds a field, drops a record that matches a pattern, or renames a key. Filters run in the order you list them, on every record whose tag fits the filter's `match` pattern. Put a filter that needs the raw record before a filter that changes it.

The filter you meet on nearly every Kubernetes deployment is `kubernetes`. It attaches the metadata that makes a log line useful once it leaves the node: which pod, which namespace, which labels.

### Pod Metadata Lookup in the Kubernetes Filter

The filter first works out which pod wrote the record, using only the record's tag. With `tag: kube.*` on the `tail` input, Fluent Bit replaces the `*` with the file's full path and changes each `/` to `.`. Kubernetes names each container log file `<pod>_<namespace>_<container>-<container-id>.log`. A line from `/var/log/containers/checkout-7f9d8-abcde_shop_app-<container-id>.log` therefore gets this tag:

```text
kube.var.log.containers.checkout-7f9d8-abcde_shop_app-<container-id>.log
```

The `kube_tag_prefix` setting (default `kube.var.log.containers.`) is the part the filter removes before it reads the pod, namespace and container names. If you change the input's tag, change `kube_tag_prefix` to match. The Helm chart uses a different scheme. Its `tail` input builds a shorter tag, `kube.<namespace_name>.<pod_name>.<container_name>`, and its processor sets `kube_tag_prefix: kube.` with the matching `kubernetes-tag` parser. Do not mix the two schemes in one pipeline.

The filter then looks up the rest of the pod's metadata (pod UID, labels, annotations and owner references) from one of two sources:

- By default, it queries the Kubernetes API server at `kube_url` (default `https://kubernetes.default.svc:443`), the same endpoint `kubectl` uses.
- With `use_kubelet: on`, it queries the kubelet (the Kubernetes agent on each node) on the same node at `kubelet_port` (default `10250`). This moves the load off the API server. That matters in large clusters, where the agent on every node sends queries. The documentation's example runs the pod with `hostNetwork: true` and `dnsPolicy: ClusterFirstWithHostNet` so it can reach the local kubelet. The chart instead points the filter at the node's IP address when you set its `kubeletEndpoint.enabled` value, which the chart marks as experimental. If you turn on namespace metadata (`namespace_labels` or `namespace_annotations`), Fluent Bit still reads that from the API server.

The filter caches what it looks up, so it does not query again for every line from a long-running pod. By default, cache entries have no time limit (`kube_meta_cache_ttl` is `0`) and leave the cache only when it fills. This means fewer requests but older data: if a pod's labels change while the pod keeps running, records can keep the old labels. Set `kube_meta_cache_ttl` to a value such as `60` (seconds) if that delay matters for your workloads.

The settings you change most often:

| Setting | Default | Meaning |
| --- | --- | --- |
| `kube_url` | `https://kubernetes.default.svc:443` | API server endpoint when not using the kubelet |
| `use_kubelet` | `off` | Query the local kubelet for pod metadata instead of the API server |
| `kubelet_port` | `10250` | Kubelet HTTPS port, used only when `use_kubelet` is `on` |
| `kube_tag_prefix` | `kube.var.log.containers.` | Part of the tag removed before the filter reads pod names |
| `kube_meta_cache_ttl` | `0` | Seconds before cached pod metadata is fetched again; `0` means no time limit |
| `merge_log` | `off` | Parse the record's `log` field as JSON and merge its fields into the record |
| `labels` | `on` | Include the pod's labels in the metadata |
| `annotations` | `on` | Include the pod's annotations in the metadata |
| `k8s-logging.exclude` | `off` | Let a pod drop its own logs with the `fluentbit.io/exclude` annotation; the chart sets it to `true` |

Whichever metadata source you use, the agent's Kubernetes service account needs RBAC permission to read it. At minimum, it needs `get`, `list` and `watch` on `namespaces` and `pods`. Add read access to `nodes/proxy` only if you turn on `use_kubelet`, because the kubelet checks that permission before it answers requests for pod data. [Keep the Agent's Kubernetes Access Narrow](#keep-the-agents-kubernetes-access-narrow) covers checking the role.

This filter adds metadata to every record tagged `kube.*`, merges JSON log lines into fields, and leaves out annotations:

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

### Attach a Filter to One Input as a Processor

In YAML configuration, you can attach a filter directly to one input as a processor, instead of listing it under `filters` with a `match` pattern. The Helm chart's default configuration does this: it runs the `kubernetes` filter as a processor on the `tail` input. Both forms run the same filter. The processor form applies only to that one input, so there is no `match` pattern to get wrong. Classic `.conf` files do not support processors.

This `tail` input runs the `kubernetes` filter as a processor on its own records:

```yaml
pipeline:
  inputs:
    - name: tail
      path: /var/log/containers/*.log
      tag: kube.*
      multiline.parser: cri
      processors:
        logs:
          - name: kubernetes
            merge_log: on
```

## Ship Records to a Backend

The output is the last stage, where a record leaves Fluent Bit. Every output has a `match` pattern that selects which records it sends; `match: "*"` sends every record. Two backends cover most deployments, and a third joins logs with other telemetry.

### Send Logs to Loki

[Loki](https://docs.fluentbit.io/manual/data-pipeline/outputs/loki) is a log store that indexes labels (key-value pairs such as `namespace=shop`) instead of the full text of each line. The output plugin name is `loki`. Its main settings:

| Setting | Default | Meaning |
| --- | --- | --- |
| `host` | `127.0.0.1` | Loki's hostname or address, with no path |
| `port` | `3100` | Loki's HTTP port |
| `labels` | `job=fluent-bit` | Comma-separated `key=value` labels attached to every record |
| `tenant_id` | none | Tenant header for a multi-tenant Loki; leave it out for a single-tenant Loki |
| `line_format` | `json` | Whether the line body is `json` or `key_value` |

This output sends every record to a Loki service in the `observability` namespace:

```yaml
pipeline:
  outputs:
    - name: loki
      match: "*"
      host: loki.observability.svc
      port: 3100
      labels: job=fluent-bit, cluster=lab
```

Keep the label set small and stable, such as namespace, cluster and job. Loki indexes labels, so a label with many distinct values, such as a pod name, makes the index large and slow. [The Observability manual](/docs/observability/) covers querying these logs with LogQL, Loki's query language.

### Send Logs to Kafka

[Kafka](/docs/kafka/) retains records in topics according to each topic's retention and cleanup policy, whether or not a consumer has read them. A slow consumer does not slow Fluent Bit, but it must catch up before the records it needs expire. The output plugin name is `kafka`, and it uses the librdkafka client library:

| Setting | Default | Meaning |
| --- | --- | --- |
| `brokers` | none | One or more `host:port` broker addresses |
| `topics` | `fluent-bit` | Topic to publish to |
| `format` | `json` | Record encoding on the wire |
| `rdkafka.{property}` | none | Any librdkafka client property, for TLS, SASL (Simple Authentication and Security Layer, the login method Kafka brokers use) or acknowledgement settings |

This output publishes every record to the `app-logs` topic:

```yaml
pipeline:
  outputs:
    - name: kafka
      match: "*"
      brokers: kafka-0.kafka-headless.logging.svc:9092
      topics: app-logs
      rdkafka.request.required.acks: "1"
```

`rdkafka.request.required.acks` sets how many broker replicas must confirm a write before Kafka tells Fluent Bit it is accepted. The value `1`, which the Fluent Bit documentation recommends, waits only for the partition leader. The value `-1` (or `all`) waits for every in-sync replica, and each write then takes longer. When you cannot accept losing a record if a broker fails, use `-1` together with a topic replication factor and a minimum in-sync replica count (`min.insync.replicas`, default `1`) chosen for the failures you must tolerate: for example, replication factor 3 with `min.insync.replicas` 2. This broker setting alone is not an end-to-end no-loss guarantee; the output's buffering and retry settings in [Buffer Data and Handle a Slow Backend](#buffer-data-and-handle-a-slow-backend) also decide what survives an outage. [The Kafka manual](/docs/kafka/) covers operating the brokers this output depends on.

### Send Logs to an OpenTelemetry Collector

The `opentelemetry` output plugin sends logs over OTLP (the OpenTelemetry Protocol) to an OpenTelemetry Collector or to any backend that accepts OTLP. It uses `host` and `port` (default `127.0.0.1` and `80`) and `logs_uri` (default `/v1/logs`). Use it when logs must go to the same place as traces and metrics, behind one Collector, instead of to a dedicated log store. [The OpenTelemetry manual](/docs/opentelemetry/) covers the Collector's own pipeline of receivers, processors and exporters. A Collector processor is a different component from a Fluent Bit processor, even though both change data in flight.

## Buffer Data and Handle a Slow Backend

Backends go down and networks fail. This section shows where Fluent Bit holds records while it waits, how to limit that space, and how long Fluent Bit keeps trying to deliver.

Fluent Bit holds every record it reads in a chunk before an output sends it. A chunk is an internal group of records, about 2 MB on average. Each input's `storage.type` setting decides where its chunks live:

| `storage.type` | Behavior | Trade-off |
| --- | --- | --- |
| `memory` (default) | Chunks exist only in memory until sent | Fast, but a crash loses whatever was not sent |
| `filesystem` | Chunks are written to disk and kept in memory where space allows | Survives a crash or restart, at the cost of disk I/O |
| `memrb` | A fixed-size ring buffer in memory that drops the oldest chunk when full | Keeps reading under constant pressure instead of pausing, but loses old data without stopping |

With `storage.type: memory`, the input's `mem_buf_limit` (default: no limit) caps how much unsent data that input can hold. When it reaches the limit, the input pauses until an output sends enough data. This is backpressure: the slow part of the pipeline makes the fast part wait, instead of one of them failing.

With `storage.type: filesystem`, you must also set `storage.path` in the `service` section; without it, inputs cannot buffer on disk. The global `storage.max_chunks_up` (default `128`) limits how many chunks stay loaded in memory at once. The input setting `storage.pause_on_chunks_overlimit` decides what happens at that limit: `off` (the default) keeps writing new data to disk, and `on` pauses the input.

The most important setting for a long backend outage is `storage.total_limit_size`, set on each output. It limits the disk space that chunks waiting for that output can use. When the limit is reached, Fluent Bit discards the oldest chunk for that output to make room for new data. Recent logs survive the outage, the oldest ones go first, and the input does not stop:

```yaml
service:
  storage.path: /var/lib/fluent-bit/storage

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

With the Helm chart, `storage.enabled: true` sets `storage.path` and filesystem buffering for you; add `storage.total_limit_size` to the output in `values.yaml`.

Size `storage.total_limit_size` from how long a realistic outage lasts and how many logs a node writes in that time. For example, a node that writes 2 MB of logs per minute and must survive a 4-hour outage needs about 2 MB x 240 minutes = 480 MB, so `storage.total_limit_size: 512M` covers it. With no limit, an output that stays down can fill the disk that `storage.path` is on. A separate setting, `storage.backlog.mem_limit` in the `service` section, limits the memory Fluent Bit uses to load chunks left on disk from a previous run back into memory at startup. It does not affect `mem_buf_limit`, which applies to new data.

### Control How Long Fluent Bit Retries

Buffer space only helps if Fluent Bit keeps trying to deliver. When an output fails to send a chunk, the scheduler tries again later, waiting longer after each failure. The output's `retry_limit` sets how many times it tries. The default is `1`: after one failed retry, Fluent Bit discards the chunk.

For a backend that can be down for minutes or hours, set `retry_limit: no_limits` (or `false`). Chunks then wait in the buffer until delivery works or `storage.total_limit_size` removes the oldest. You can also set a number high enough to cover the outage you expect:

```yaml
pipeline:
  outputs:
    - name: loki
      match: "*"
      host: loki.observability.svc
      retry_limit: no_limits
      storage.total_limit_size: 1G
```

Two `service` settings shape the wait between attempts: `scheduler.base` (default `5`) is the base of the growing wait, and `scheduler.cap` (default `2000`) is the longest wait in seconds. To keep chunks that Fluent Bit gives up on for later analysis, set `storage.keep.rejected: on` in the `service` section. Fluent Bit then stores them in a dead letter queue (a directory under `storage.path` that holds chunks it could not deliver) instead of discarding them.

## Put the Whole Pipeline Together

Each section above showed one stage. This file joins them into one pipeline for a node agent that you configure yourself instead of through the chart: a `tail` input with a position database and disk buffering, the `kubernetes` filter, and a Loki output that retries without limit and caps its disk use:

```yaml
service:
  flush: 1
  log_level: info
  http_server: on
  http_port: 2020
  health_check: on
  storage.path: /var/lib/fluent-bit/storage
  storage.metrics: on

pipeline:
  inputs:
    - name: tail
      path: /var/log/containers/*.log
      tag: kube.*
      db: /var/lib/fluent-bit/tail.db
      multiline.parser: cri
      skip_long_lines: true
      storage.type: filesystem

  filters:
    - name: kubernetes
      match: kube.*
      merge_log: on

  outputs:
    - name: loki
      match: "*"
      host: loki.observability.svc
      port: 3100
      labels: job=fluent-bit, cluster=lab
      retry_limit: no_limits
      storage.total_limit_size: 1G
```

Save it as `fluent-bit.yaml` and check it with `--dry-run`, as shown in [Read and Check a YAML Configuration File](#read-and-check-a-yaml-configuration-file). To parse an application's own lines, add a `parser` filter after the `kubernetes` filter, as shown in [Apply a Parser to Records](#apply-a-parser-to-records).

## Operate Fluent Bit

A working pipeline still needs care over time. You upgrade it safely, you know what it does without a network, and you keep its access to the Kubernetes API no wider than it needs.

### Upgrade Without Losing Logs

A Helm upgrade replaces the DaemonSet's pods one node at a time by default. Log collection does not stop across the cluster, but each node is without its agent for a short time while the new pod starts. With `storage.enabled: true`, the new pod resumes from the stored read positions. Read the release notes for every version you cross, because a parser or filter option can be renamed or removed.

Save the values of the current release before you upgrade, so a rollback does not depend on memory:

```console
$ helm get values fluent-bit-collector -n logging -o yaml > values-known-good.yaml
```

If the new version fails, roll back to the previous release:

```console
$ helm rollback fluent-bit-collector -n logging
```

### Run Without a Network Connection

A node whose Fluent Bit uses `storage.type: filesystem` keeps writing chunks to local disk while its output is unreachable, and sends them when the link returns. The amount it keeps is limited by `storage.total_limit_size` and how long it keeps trying is set by `retry_limit`, as [Buffer Data and Handle a Slow Backend](#buffer-data-and-handle-a-slow-backend) explains.

What Fluent Bit cannot do without the Kubernetes API, or without the kubelet when `use_kubelet` is on, is add metadata for a pod it has not cached. A pod scheduled during the outage can send logs with no `kubernetes` fields until the connection returns. Test this gap before you depend on the design: block the node's access to the API server, start a new pod, and read its logs at the backend.

### Keep the Agent's Kubernetes Access Narrow

The service account that the `kubernetes` filter runs as needs read access to `namespaces` and `pods` across the cluster, which is already broad. It needs no write access, and it does not need `nodes/proxy` unless you turn on `use_kubelet`. The chart follows this rule: it adds `nodes`, `nodes/metrics` and `nodes/proxy` to the role only when you set `kubeletEndpoint.enabled: true`. Confirm that the role the chart created matches:

```console
$ kubectl get clusterrole fluent-bit-collector -o yaml
```

Do not bind other workloads to this service account or its ClusterRole. A workload that needs different permissions gets its own service account.

## Failure Modes and Fixes

Start each diagnosis on the node where the problem shows. List the Fluent Bit pods with the node each one runs on:

```console
$ kubectl get pods -n logging -o wide
```

Several checks below read Fluent Bit's HTTP monitoring server on port 2020. On Kubernetes, forward that port from the pod on the affected node to your workstation, and leave the command running in its own terminal:

```console
$ kubectl port-forward -n logging pod/<pod-name> 2020:2020
```

In the Compose lab, port 2020 is already published on the host. The storage endpoint, `/api/v1/storage`, answers only when `storage.metrics: on` is set in the `service` section. With the chart, set it under `config.service` in `values.yaml`.

### Logs Stop Arriving at the Backend

Symptom: the backend shows no new records, but the Fluent Bit pods are running. Likely causes, in order:

1. The output's endpoint is unreachable or rejects the connection, because of networking, DNS or credentials.
2. Retries ran out: with the default `retry_limit` of `1`, Fluent Bit discards a chunk after one failed retry.
3. The output's `match` pattern does not match the tags the input produces.
4. The disk buffer is full and `storage.total_limit_size` discards chunks as fast as new ones arrive.

Read the per-plugin metrics:

```console
$ curl -s http://127.0.0.1:2020/api/v1/metrics | python3 -m json.tool
```

Under `output`, find your output. A rising `errors` or `retries` count points to the endpoint (cause 1), and a rising `retries_failed` or `dropped_records` count means chunks are being discarded (cause 2 or 4). If `proc_records` for the output stays at `0` while the input's `records` count grows, the `match` pattern selects nothing (cause 3). The pod log names each failure with a line such as `[warn] [engine] failed to flush chunk`.

Fix the endpoint, network or credentials the output needs. Set `retry_limit` as shown in [Control How Long Fluent Bit Retries](#control-how-long-fluent-bit-retries). Compare `match` with the tags the input produces. Raise `storage.total_limit_size` if the backlog is the limit.

### The Fluent Bit Pod Restarts Over and Over

Symptom: the pod status shows `CrashLoopBackOff` or a growing restart count, often right after a configuration change or an upgrade. Likely causes, in order: the configuration has an error (a misspelled or removed property, bad YAML, or a parser name that does not exist), or the container passed its memory limit and the kernel stopped it.

Read why the last container stopped. `OOMKilled` means it ran out of memory, and `Error` means Fluent Bit exited:

```console
$ kubectl get pod -n logging <pod-name> -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'
```

Read the log of the container that stopped. A configuration error appears near the end as an `[error]` line. A misspelled property or bad YAML shows as `[error] [config]`, and a parser name that does not exist shows as `parser '<name>' is not registered`:

```console
$ kubectl logs -n logging <pod-name> --previous
```

For a configuration error, fix the value that the error line names in `values.yaml` and upgrade again, or roll back with `helm rollback` first if you need logs flowing now. To catch the next error before you deploy, test the part of the pipeline you changed with `--dry-run`, as shown in [Read and Check a YAML Configuration File](#read-and-check-a-yaml-configuration-file). For `OOMKilled`, follow [The Node Runs Out of Memory or Disk Because of Fluent Bit's Buffer](#the-node-runs-out-of-memory-or-disk-because-of-fluent-bits-buffer).

### Kubernetes Metadata Is Missing From Records

Symptom: records reach the backend, but `kubernetes.pod_name`, `kubernetes.namespace_name` or the labels are missing or empty. Likely causes, in order:

1. The `kubernetes` filter's `match` does not cover the input's tag, or `kube_tag_prefix` does not match the tag scheme.
2. The service account lacks RBAC permission to read pods or namespaces.
3. `use_kubelet` is on without permission on `nodes/proxy`.
4. The pod started while the API server was unreachable, so its metadata was never cached.

Read the filter's own messages in the pod's log:

```console
$ kubectl logs -n logging <pod-name> | grep -i kube
```

Check whether the service account may list pods. The answer is `yes` or `no`:

```console
$ kubectl auth can-i list pods --as=system:serviceaccount:logging:fluent-bit-collector
```

Align the filter's `match` and `kube_tag_prefix` with the input's `tag`, and grant the missing RBAC verb or resource. For cause 4, restore the connection; new records from that pod get metadata once the filter can look it up.

### A Container's Long Log Lines Arrive Broken Across Several Records

Symptom: one application log entry, often a stack trace, appears at the backend as several unrelated short records. Cause: the `tail` input has no multiline parser that matches how the entry was split. The container runtime splits lines over about 16 KiB, and applications write stack traces across several lines. Without a matching parser, the pieces pass through as separate records. Read the input's `multiline.parser` setting in the chart's ConfigMap:

```console
$ kubectl get configmap -n logging fluent-bit-collector-config -o yaml
```

Add `multiline.parser: cri` on the input for runtime-level splitting. For application-level splitting, add a separate `multiline` filter with a language parser such as `java`, or a custom multiline parser, as shown in [Join Multi-Line Records With a Multiline Parser](#join-multi-line-records-with-a-multiline-parser); listing both parsers on the input does not work, because the input uses only the first that matches.

### Logs Are Duplicated or Missing After a Restart

Symptom: after a pod restart, the backend receives old lines a second time, or lines written while the pod was down never arrive. Likely causes, in order:

1. The `tail` input has no `db` file, so read positions were lost. With the chart, this happens when `storage.enabled` is not `true`; the chart's `read_from_head: true` then sends every file again.
2. The `db` file is on a volume that does not outlive the pod, such as the container's own filesystem.
3. You are seeing the small number of duplicates a crash causes when the stored read offset lags behind what Fluent Bit already sent.

Check whether the release turns on storage. The command prints only the values you set, so if `storage` is absent, storage is off:

```console
$ helm get values fluent-bit-collector -n logging
```

Set `storage.enabled: true` in `values.yaml` so the chart keeps `db` on the node at `/var/fluent-bit/data`. Outside the chart, mount `db` on a hostPath volume, and give every `tail` input its own `db` path.

### Logs Arrive Late and the Agent Log Says Paused

Symptom: logs from busy pods arrive minutes late or in bursts, and the Fluent Bit log shows lines such as `[input] tail.0 paused (mem buf overlimit ...` or `paused (storage buf overlimit ...`. An input with an `alias` shows the alias instead of `tail.0`; the chart's input shows `k8s-logs`. Cause: an input reached its buffer limit because the output sends more slowly than the input reads. A paused `tail` input stops reading; if the runtime rotates and deletes a log file before the input resumes, lines in that file are lost.

Count how often inputs pause:

```console
$ kubectl logs -n logging <pod-name> | grep -c paused
```

Find out why the output is slow with the metrics check in [Logs Stop Arriving at the Backend](#logs-stop-arriving-at-the-backend). Then switch the input to `storage.type: filesystem` so data waits on disk instead of pausing the input, or raise `mem_buf_limit` within the pod's memory limit.

### The Node Runs Out of Memory or Disk Because of Fluent Bit's Buffer

Symptom: the Fluent Bit pod is evicted or stopped with `OOMKilled` (the kernel stopped it for passing its memory limit), or the node's disk fills during a backend outage. Cause: `mem_buf_limit` or `storage.total_limit_size` was never set, so the buffer grew without limit while the output could not send. Check the current buffer size:

```console
$ curl -s http://127.0.0.1:2020/api/v1/storage | python3 -m json.tool
```

Set `mem_buf_limit` on memory-buffered inputs, well below the container's memory limit, and set `storage.total_limit_size` on every output. Size them from the outage length and log volume, as shown in [Buffer Data and Handle a Slow Backend](#buffer-data-and-handle-a-slow-backend).

## Choosing Fluent Bit

Fluent Bit fits when you need a small agent on every node of a large fleet, with Kubernetes metadata built in. Fluentd, from the same CNCF project, has a larger plugin catalog and a more flexible Ruby runtime, but it uses more memory. A team that depends on a plugin only Fluentd has, or that runs a central aggregation tier instead of a per-node agent, may prefer Fluentd, and the two can forward to each other during a gradual move. An OpenTelemetry Collector follows the same input, process, output pattern for logs, traces and metrics in one process. Choose it when a team wants one agent and one configuration format for all three kinds of data. Before you choose, compare Fluent Bit's plugins, processing needs and measured resource use with the Collector or Fluentd on a representative log stream.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm repo add fluent https://fluent.github.io/helm-charts/` | Add the official chart repository |
| `helm upgrade --install fluent-bit-collector fluent/fluent-bit-collector --version 1.2.0 -n logging --create-namespace -f values.yaml` | Install or update the DaemonSet |
| `kubectl get daemonset -n logging fluent-bit-collector` | Confirm a pod runs on every node |
| `kubectl get pods -n logging -o wide` | Find the Fluent Bit pod on a given node |
| `kubectl logs -n logging <pod-name> --tail=20` | Read one node's agent log |
| `kubectl port-forward -n logging pod/<pod-name> 2020:2020` | Reach a pod's monitoring server from your workstation |
| `helm get values fluent-bit-collector -n logging -o yaml > values-known-good.yaml` | Save the current release's values before an upgrade |
| `helm rollback fluent-bit-collector -n logging` | Return to the previous release |
| `kubectl get configmap -n logging fluent-bit-collector-config -o yaml` | Read the pipeline the chart rendered |
| `kubectl auth can-i list pods --as=system:serviceaccount:logging:fluent-bit-collector` | Check that the agent may read pod metadata |
| `docker compose up -d` | Start the standalone host agent lab |
| `fluent-bit --dry-run -c fluent-bit.yaml` | Validate a configuration file without starting the pipeline |
| `fluent-bit -i cpu -o stdout -m '*' -G > generated.yaml` | Write YAML from command-line flags (5.2 and later) |
| `curl -s http://127.0.0.1:2020/api/v1/health` | Health check, `ok` when healthy (needs `health_check: on`) |
| `curl -s http://127.0.0.1:2020/api/v1/metrics` | Per-plugin metrics, including output errors and retries |
| `curl -s http://127.0.0.1:2020/api/v1/storage` | Buffered chunk metrics (needs `storage.metrics: on`) |

| Setting | Where | Default | Meaning |
| --- | --- | --- | --- |
| `storage.enabled` | Chart `values.yaml` | `false` | Buffer on node disk and keep `tail` positions at `/var/fluent-bit/data` |
| `db` | `tail` input | none | SQLite file that stores read positions across restarts |
| `read_from_head` | `tail` input | `false` | Read a file with no stored position from the start |
| `mem_buf_limit` | Input | none | Memory limit per input before it pauses (backpressure) |
| `storage.type` | Input | `memory` | Buffer in `memory`, on the `filesystem`, or in a `memrb` ring buffer |
| `storage.path` | `service` | none | Directory for filesystem buffering; required for `filesystem` |
| `storage.total_limit_size` | Output | none | Disk limit per output; the oldest chunk is dropped past it |
| `retry_limit` | Output | `1` | Delivery retries before a chunk is discarded; `no_limits` never gives up |
| `use_kubelet` | `kubernetes` filter | `off` | Query the kubelet instead of the API server for pod metadata |
| `kube_meta_cache_ttl` | `kubernetes` filter | `0` (no time limit) | Seconds before cached pod metadata is fetched again |
| `flush` | `service` | `1` | Seconds between flushes to outputs |
| `http_port` | `service` | `2020` | HTTP monitoring server port |
| `health_check` | `service` | `off` | Turn on the health endpoint |
| `storage.metrics` | `service` | `off` | Turn on the `/api/v1/storage` endpoint |

## Sources

- [Fluent Bit announcements](https://fluentbit.io/announcements/): the current stable release and its date.
- [Fluent Bit GitHub releases](https://github.com/fluent/fluent-bit/releases): release history and tags.
- [What is Fluent Bit](https://docs.fluentbit.io/manual/about/what-is-fluent-bit): the project's own statement of its CNCF status under Fluentd.
- [CNCF Fluentd project page](https://www.cncf.io/projects/fluentd/): the graduated maturity level of the Fluentd project, which includes Fluent Bit.
- [`fluent-bit-collector` on Artifact Hub](https://artifacthub.io/packages/helm/fluent/fluent-bit-collector): the official DaemonSet chart, its version and app version.
- [Fluent Helm charts repository](https://github.com/fluent/helm-charts): chart source, default values, the `storage` and `kubeletEndpoint` options, and the old `fluent-bit` chart's deprecation notice.
- [New Fluent Bit Helm charts](https://fluentbit.io/blog/2026/03/23/new-fluent-bit-helm-charts/): why the collector and aggregator charts replaced the single `fluent-bit` chart.
- [Configuring Fluent Bit](https://docs.fluentbit.io/manual/administration/configuring-fluent-bit): YAML as the standard format, the classic format's deprecation date, `--dry-run` and `--generate-config`.
- [Service section](https://docs.fluentbit.io/manual/administration/configuring-fluent-bit/yaml/service-section): `storage.*`, `health_check`, `parsers_file` and scheduler settings with their defaults.
- [Docker images](https://docs.fluentbit.io/manual/installation/downloads/docker): image tags, debug images and the distroless base.
- [Tail input plugin](https://docs.fluentbit.io/manual/data-pipeline/inputs/tail): `path`, tag expansion, buffering, `read_from_head` and the `db` position database.
- [HTTP input plugin](https://docs.fluentbit.io/manual/data-pipeline/inputs/http): the default port and setting the tag from the URL.
- [Parser filter](https://docs.fluentbit.io/manual/data-pipeline/filters/parser): `key_name`, `reserve_data` and `preserve_key`.
- [Multiline parsing](https://docs.fluentbit.io/manual/data-pipeline/parsers/multiline-parsing): built-in and custom multiline parsers.
- [Kubernetes filter plugin](https://docs.fluentbit.io/manual/data-pipeline/filters/kubernetes): tag-based pod lookup, `use_kubelet`, caching, defaults and RBAC needs.
- [Filters as processors](https://docs.fluentbit.io/manual/data-pipeline/processors/filters): attaching a filter to one input in YAML.
- [Buffering](https://docs.fluentbit.io/manual/data-pipeline/buffering): chunks, `storage.type`, backpressure and `storage.total_limit_size`.
- [Scheduling and retries](https://docs.fluentbit.io/manual/administration/scheduling-and-retries): `retry_limit` values and the dead letter queue.
- [Monitoring](https://docs.fluentbit.io/manual/administration/monitoring): the HTTP endpoints for health, metrics and storage.
- [Loki output plugin](https://docs.fluentbit.io/manual/data-pipeline/outputs/loki), [Kafka output plugin](https://docs.fluentbit.io/manual/data-pipeline/outputs/kafka) and [OpenTelemetry output plugin](https://docs.fluentbit.io/manual/data-pipeline/outputs/opentelemetry): backend settings and defaults.
