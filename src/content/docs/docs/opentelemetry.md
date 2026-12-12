---
title: "OpenTelemetry Field Manual"
description: "Instrument services, run the Collector, and prove what happens to telemetry when the backend is unreachable."
sidebar:
  label: "OpenTelemetry"
  order: 77
---

Download the [OpenTelemetry PDF](/field-manuals/opentelemetry.pdf) for offline use, the [EPUB](/field-manuals/epub/opentelemetry.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#opentelemetry-field-manual).

## About This Manual

This manual covers OpenTelemetry from the service outward: instrumenting an application, installing and configuring the OpenTelemetry Collector, deploying it with Helm, the Operator or Docker Compose, sending a test span through it, exporting to a backend, keeping data through a backend outage, sampling traces, and watching the Collector itself. It leaves out backend products (trace stores, log stores, vendor platforms) and language-specific SDK tutorials. It is for engineers who run telemetry pipelines and need to know where data goes missing. Read [the Observability manual](/docs/observability/) first for what to measure and how to alert on it; [the Prometheus manual](/docs/prometheus/) covers the metrics backend most Collector setups feed.

Collector examples target **OpenTelemetry Collector Contrib 0.166.0** (released 2026-11-24), the newest distribution release on the date this manual was checked against the official OpenTelemetry documentation, specification and release pages: 2026-12-09. The Collector core repository tagged v0.167.0 the same day; its changes that matter to operators are called out where they apply. The Deploy the Collector section pins the [`open-telemetry/opentelemetry-collector` chart](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-collector) version 0.184.3 (the same Contrib 0.166.0 image) and the [`open-telemetry/opentelemetry-operator` chart](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-operator) version 0.131.0 (Operator app version 0.165.0), checked against those charts on 2026-12-12. You need `curl`, Python 3 and an `otelcol-contrib` binary of the same version for the lab sections.

## What OpenTelemetry Is

OpenTelemetry (often shortened to OTel) is a vendor-neutral, open source project from the Cloud Native Computing Foundation that standardizes how software produces and ships telemetry. Telemetry is the data a running system emits about itself so you can see what it is doing. OpenTelemetry does not store or display that data; it gets it out of your code and delivers it to whatever backend you choose, so you can switch backends without re-instrumenting every service.

OpenTelemetry handles three stable signals, the kinds of telemetry it carries:

- **Traces** record the path of one request through your system. A trace is a tree of **spans**; each span is one timed operation, such as an HTTP handler or a database query, with a name, start and end time, status and attributes.
- **Metrics** are numeric measurements aggregated over time, such as request counts or queue depth.
- **Logs** are timestamped records of discrete events.

A fourth signal, **profiles** (where a program spends CPU and memory), is still in development in the specification and is not covered here.

The project has five parts you meet in practice:

| Part | What It Does |
| --- | --- |
| API | The interfaces your code calls to create spans and record measurements. Safe to call even when no SDK is configured. |
| SDK | The per-language implementation that samples, batches and exports what the API records. |
| OTLP | The OpenTelemetry Protocol, the wire format for sending telemetry. It runs over gRPC (default port 4317) or HTTP (default port 4318). |
| Collector | A standalone process that receives, processes and exports telemetry. |
| Semantic conventions | Agreed attribute names, such as `service.name` and `http.response.status_code`, so every service describes the same thing the same way. |

Two kinds of attributes recur through this manual. **Resource attributes** describe what emitted the data, for example `service.name="checkout"`. **Span attributes** describe one operation, for example the HTTP route it served. Consistent names across signals let you jump from a slow trace to the matching metrics and logs.

## How Telemetry Moves

Before you configure anything, it helps to see the path data takes, because every hop has its own buffer, limits and failure behavior. A typical path looks like this:

1. The application SDK records a span, holds it in a memory buffer and exports it in batches over OTLP.
2. A Collector **receiver** accepts the data.
3. Collector **processors** transform, filter, sample or protect it, in the order listed in the pipeline.
4. A Collector **exporter** queues the data and sends it to the backend, retrying on temporary failures.
5. The backend stores and indexes it, and a query interface such as [Grafana](/docs/grafana/) reads it.

Each step can report success while a later step fails. An HTTP 200 from the receiver does not mean the backend has indexed the span, and a healthy Collector process does not mean its exporter can reach the destination. When you test a pipeline, check acceptance, forwarding and queryability as three separate facts.

## Instrument Your Service

Telemetry quality is set in the application, so start there before you add infrastructure. Pick a stable `service.name` and instrument one user-visible operation end to end.

Instrumentation comes in two forms. **Zero-code instrumentation** (an agent or library hooks) captures common frameworks, HTTP clients and database drivers without code changes. **Code-based instrumentation** uses the API to add spans and attributes for the operations that matter to your business: order accepted, payment committed, retry, refusal. Automatic instrumentation cannot know that a request returned 200 while silently dropping a queued job; only a span or event you add can show that.

Most SDKs read the same environment variables, so you can configure a service without touching code. These are the ones to set first:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OTEL_SERVICE_NAME` | `unknown_service` | Sets `service.name`. Always set it. |
| `OTEL_RESOURCE_ATTRIBUTES` | empty | Extra resource attributes as `key=value,key=value`. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `http://localhost:4317` (gRPC) or `http://localhost:4318` (HTTP) | Base URL of the Collector. For HTTP the SDK appends `/v1/traces`, `/v1/metrics` and `/v1/logs`. |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | SDK-dependent | `grpc`, `http/protobuf` or `http/json`. Set it explicitly, because SDKs differ. |
| `OTEL_TRACES_SAMPLER` | `parentbased_always_on` | Head sampling policy; see the sampling section. |
| `OTEL_PROPAGATORS` | `tracecontext,baggage` | Header formats used to carry trace context between services. |

**Context propagation** is what turns separate spans into one trace. The calling service writes the trace ID into a request header (the W3C `traceparent` header by default) and the receiving service reads it. If two services use different propagators, both emit spans but the trace appears broken into pieces. Test a request across two services and confirm the parent and child spans share a trace ID; seeing spans from each service is not enough.

Decide what happens when telemetry fails. An SDK exporter that cannot reach the Collector must never block a user request indefinitely. Audit records, billing events and command acceptance need a durable application pipeline, such as a message log in [Kafka](/docs/kafka/) or [NATS](/docs/nats/) JetStream; OpenTelemetry is an operational telemetry system, not a compliance archive.

## Install the Collector

The Collector is where you add buffering, sampling, credentials and routing without redeploying every service. The project publishes several distributions, each a prebuilt binary with a different set of components:

| Distribution | Binary | Use It For |
| --- | --- | --- |
| Core | `otelcol` | Small set of core components. It has no persistent queue storage. |
| Contrib | `otelcol-contrib` | Wide set of community components, including `file_storage`, `tail_sampling` and `load_balancing`. Used throughout this manual. |
| Kubernetes | `otelcol-k8s` | Components for running in [Kubernetes](/docs/kubernetes/). |
| OTLP | `otelcol-otlp` | OTLP in, OTLP out, nothing else. |
| eBPF profiler | `otelcol-ebpf-profiler` | Profiling. |

A component present in Contrib may be absent from a smaller distribution, and a configuration that names it fails validation there. For production, the project's builder tool (`ocb`) builds a distribution containing only the components you use, which shrinks the binary and its attack surface.

Releases ship as tarballs, `.deb` and `.rpm` packages and container images on the [collector releases page](https://github.com/open-telemetry/opentelemetry-collector-releases/releases). Download the Debian package for amd64:

```console
$ curl -fLO https://github.com/open-telemetry/opentelemetry-collector-releases/releases/download/v0.166.0/otelcol-contrib_0.166.0_linux_amd64.deb
```

Each release asset has a matching `.sha256` file. Download it:

```console
$ curl -fLO https://github.com/open-telemetry/opentelemetry-collector-releases/releases/download/v0.166.0/otelcol-contrib_0.166.0_linux_amd64.deb.sha256
```

The `.sha256` file holds only the digest. Check the package against it; the command prints `OK` on a match:

```console
$ echo "$(cat otelcol-contrib_0.166.0_linux_amd64.deb.sha256)  otelcol-contrib_0.166.0_linux_amd64.deb" | sha256sum -c
```

Install the package:

```console
$ sudo dpkg -i otelcol-contrib_0.166.0_linux_amd64.deb
```

The package creates a systemd unit named `otelcol-contrib` that runs as the `otelcol-contrib` user, reads its configuration from `/etc/otelcol-contrib/config.yaml` and its environment from `/etc/otelcol-contrib/otelcol-contrib.conf`. Use `rpm -ivh` with the `.rpm` asset on RPM-based systems. Container users pull `otel/opentelemetry-collector-contrib:0.166.0`; pin that tag or its digest, never `latest`. [The systemd manual](/docs/linux_systemd/) covers managing the unit.

Confirm the installed version:

```console
$ otelcol-contrib --version
```

List every component compiled into the binary. A component missing here needs a different distribution, not more configuration:

```console
$ otelcol-contrib components
```

## Deploy the Collector

The package install above suits one host running under systemd. On Kubernetes, or on a single host you would rather run as a container, use one of these paths.

### On Kubernetes With Helm

The project publishes two official charts for the Collector. Choose [`open-telemetry/opentelemetry-collector`](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-collector) when you know the pipeline up front and want to manage it as one Helm release, as a `Deployment` for central collection or a `DaemonSet` for per-node collection. Choose [`open-telemetry/opentelemetry-operator`](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-operator) when you want collectors and SDK sidecar injection managed as Kubernetes custom resources (`OpenTelemetryCollector`, `Instrumentation`) instead of Helm releases.

Add the chart repository:

```console
$ helm repo add open-telemetry https://open-telemetry.github.io/opentelemetry-helm-charts
```

Fetch the current index:

```console
$ helm repo update
```

The chart has no usable default: `mode` and `image.repository` are both empty, and installing without them fails validation. Point it at the Contrib distribution this manual uses, as a `Deployment`:

```yaml
# values.yaml
mode: deployment            # or daemonset for one collector per node

image:
  repository: otel/opentelemetry-collector-contrib
  tag: "0.166.0"

config:
  extensions:
    health_check: {}
  service:
    extensions: [health_check]
```

Install chart version 0.184.3, which pins Collector Contrib 0.166.0, the version this manual is checked against:

```console
$ helm upgrade --install otel-collector open-telemetry/opentelemetry-collector --version 0.184.3 --namespace observability --create-namespace -f values.yaml
```

Confirm the pod is running:

```console
$ kubectl -n observability get pods
```

For CRD-managed collectors instead, install the Operator chart. It self-signs its own webhook certificate by default, so it needs no separate [cert-manager](/docs/cert_manager/) install for a lab:

```console
$ helm upgrade --install otel-operator open-telemetry/opentelemetry-operator --version 0.131.0 --namespace opentelemetry-operator-system --create-namespace
```

Confirm the Operator is running, then create an `OpenTelemetryCollector` resource to have it manage a collector for you; the [Collector distributions](https://opentelemetry.io/docs/collector/distributions/) page covers that resource's fields:

```console
$ kubectl -n opentelemetry-operator-system get pods
```

### On Kubernetes With Manifests

The project ships no plain-manifest bundle for the Collector; the Helm chart and the Operator above are the only supported Kubernetes installation paths. Render the chart to static YAML if your pipeline applies plain manifests instead of running `helm install` directly:

```console
$ helm template otel-collector open-telemetry/opentelemetry-collector --version 0.184.3 --namespace observability -f values.yaml > otel-collector-manifests.yaml
```

### With Docker Compose

For a single host, run the Contrib image from a `compose.yaml` instead of the package install, with the `health_check` extension so Compose can see whether the process is actually accepting data, and a named volume for the persistent sending queue described in [Bound Exporter Outages](#bound-exporter-outages):

```yaml
# compose.yaml
services:
  otel-collector:
    image: otel/opentelemetry-collector-contrib:0.166.0
    volumes:
      - ./collector.yaml:/etc/otelcol-contrib/config.yaml:ro
      - otel-queue:/var/lib/otelcol/file_storage
    ports:
      - "4317:4317"
      - "4318:4318"
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:13133/"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

volumes:
  otel-queue:
```

Add `health_check` and `file_storage` to the `collector.yaml` from [Run a Local Receiver](#run-a-local-receiver) below so the healthcheck and the volume above have something to check and mount:

```yaml
extensions:
  health_check: {}
  file_storage:
    directory: /var/lib/otelcol/file_storage
service:
  extensions: [health_check, file_storage]
```

Start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Confirm the health extension answers:

```console
$ curl -s http://localhost:13133/
```

These three paths are a lab starting point. For production, size the persistent queue from the outage arithmetic in [Size the Queue for a Long Outage](#size-the-queue-for-a-long-outage), run more than one collector replica behind the `load_balancing` exporter for tail sampling, and keep exporter tokens out of `values.yaml` and `collector.yaml`; [the Secrets manual](/docs/secrets/) covers where those belong.

## Run a Local Receiver

With the binary in place, build the smallest pipeline that proves data flows: receive OTLP over HTTP on loopback and print what arrives. Work in a disposable directory, confirm nothing else listens on port 4318, and save this as `collector.yaml`:

```yaml
receivers:
  otlp:
    protocols:
      http:
        endpoint: 127.0.0.1:4318
processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 128
    spike_limit_mib: 32
exporters:
  debug:
    verbosity: detailed
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [debug]
```

Every Collector configuration has the same shape. Components are declared in the `receivers`, `processors`, `exporters` and `extensions` blocks, but a component does nothing until the `service` block names it in a pipeline or in the extension list. A correctly indented exporter that no pipeline references is silently unused.

The `memory_limiter` processor refuses new data when the process nears its memory limit, which pushes back on senders instead of letting the Collector run out of memory. Put it first in every pipeline so it can refuse data before other processors spend memory on it. Its soft limit is `limit_mib` minus `spike_limit_mib`; the project suggests a spike limit of about 20 percent of the hard limit. The values here suit a laptop lab, not a production memory budget.

The `debug` exporter prints telemetry to the Collector's own log. Its default verbosity is `basic` (one summary line per batch); `detailed` prints every field. It replaced the `logging` exporter, which was removed in Collector v0.111.0; configurations that still name `logging` fail to start. Never send credentials, personal data or production payloads through it.

Validate the file before starting:

```console
$ otelcol-contrib validate --config=collector.yaml
```

Start the Collector in the foreground and leave the terminal open:

```console
$ otelcol-contrib --config=collector.yaml
```

The Collector logs that it is ready and the OTLP HTTP receiver listens on `127.0.0.1:4318`. If validation reports an unknown component type, check the distribution and version against the component name; do not delete a protective processor to silence the error.

## Send One Identifiable Span

A test span with a unique ID lets you follow one piece of data through every hop. In a second terminal, in the same directory, save this program as `make_span.py`. It writes an OTLP JSON payload with one 1 ms span and a random trace ID, and prints the trace ID so you can search for it:

```python
import json
import os
import time
from pathlib import Path

end = time.time_ns()
payload = {
    "resourceSpans": [{
        "resource": {
            "attributes": [{
                "key": "service.name",
                "value": {"stringValue": "lab-checkout"},
            }],
        },
        "scopeSpans": [{
            "scope": {"name": "field-manual-lab"},
            "spans": [{
                "traceId": os.urandom(16).hex(),
                "spanId": os.urandom(8).hex(),
                "name": "lab.accept",
                "kind": 1,
                "startTimeUnixNano": str(end - 1_000_000),
                "endTimeUnixNano": str(end),
                "attributes": [{
                    "key": "lab.event_id",
                    "value": {"stringValue": "event-001"},
                }],
            }],
        }],
    }],
}
Path("span.json").write_text(json.dumps(payload))
print(payload["resourceSpans"][0]["scopeSpans"][0]["spans"][0]["traceId"])
```

OTLP JSON has two rules that trip people up: trace and span IDs are hex strings, not base64, and enum fields such as `kind` are integers (`1` is an internal span).

Generate the payload and note the trace ID it prints:

```console
$ python3 make_span.py
```

Post it to the receiver's traces path:

```console
$ curl --fail-with-body -H 'Content-Type: application/json' --data-binary @span.json http://127.0.0.1:4318/v1/traces
```

Check two things. First, read the response body, not only the status code: OTLP can accept part of a request and report the rest in a `partialSuccess` object with a `rejectedSpans` count, so a 200 alone does not prove full acceptance. Second, find the printed trace ID, `lab-checkout` and `lab.accept` in the Collector's debug output. That proves the span crossed this pipeline; it says nothing about storage in a remote backend. Stop the Collector with Ctrl-C when you finish.

## Add an Exporter Without Losing Visibility

Once the local pipeline works, point it at a real backend. Keep the working `collector.yaml` as a known-good copy, then add an exporter that matches the backend's protocol.

The two OTLP exporters were renamed in Collector v0.144.0 to follow the project's snake_case naming rule: `otlp` became `otlp_grpc` and `otlphttp` became `otlp_http`. The old names still work as deprecated aliases, so you will meet both in the wild; use the new names in new configuration. Pick the exporter that matches the backend: OTLP over gRPC and OTLP over HTTP are different protocols on different default ports, and a reachable TCP port does not prove the protocol matches. For `otlp_http`, the `endpoint` is a base URL and the exporter appends `/v1/traces` itself.

Keep tokens out of the YAML and out of command lines, where they leak into version control, shell history and process listings. The Collector expands `${env:NAME}` in configuration, so the packaged service can read a token from its environment file, which only root should be able to read. [The Secrets manual](/docs/secrets/) covers better stores than a file. An exporter with a bearer token and a private CA looks like this:

```yaml
exporters:
  otlp_http/upstream:
    endpoint: https://otel.example.org:4318
    headers:
      Authorization: "Bearer ${env:OTLP_TOKEN}"
    tls:
      ca_file: /etc/otelcol-contrib/ca.pem
```

Certificate trust, hostname and authentication are the usual first failures; [the TLS Certificates manual](/docs/tls_certificates/) covers reading them, and [the cert-manager manual](/docs/cert_manager/) covers renewing them. Send one synthetic span, find it through the backend's query interface and record how long it took to appear. If it does not appear, walk the path in order: the payload, receiver counters, processor refusals or filters, exporter errors, backend acceptance, then the query's time window and filters. Check clock skew before you conclude data was lost; a span stamped in the future or far past falls outside the window you are looking at.

Telemetry reveals service names, routes and topology even without request bodies, so restrict who can read the Collector's configuration, logs and debug output.

## Batch at the Exporter, Not in a Processor

Batching groups many small sends into fewer large ones, which cuts network and backend overhead. For years the standard advice was to add the `batch` processor to every pipeline. That advice is changing: Collector v0.167.0 deprecates the `batch` processor, and the project's published timeline enables exporter-level batching by default in most exporters from v0.171.0 and removes the `batch` processor in v0.177.0. Existing pipelines keep working and log a migration warning at startup.

The replacement is batching inside the exporter's sending queue. Batching there happens after data enters the queue, so a persistent queue holds the data before it is batched, and the queue can apply back-pressure and report errors that the old processor could not. Turn on batching with its defaults (flush every 200 ms or at 8,192 items) by adding an empty `batch` block to the exporter's `sending_queue`:

```yaml
exporters:
  otlp_http/upstream:
    endpoint: https://otel.example.org:4318
    sending_queue:
      batch: {}
```

If a pipeline genuinely needs batching before export, for example before a processor that aggregates, the `queue_batch` processor replaces `batch`. Do not enable both a `batch` processor and exporter batching in the same pipeline; the Collector warns at startup when it sees that combination.

## Bound Exporter Outages

When the backend goes away, the exporter's **sending queue** holds data until it returns. The queue is finite, and where it lives decides what survives. The default queue is in memory and disappears when the process stops. A **persistent queue** writes to disk through a storage extension and survives a Collector restart, as long as its directory survives. Neither covers data still inside the SDK's buffer or an earlier processor when the process dies.

The queue settings that matter, with their defaults in 0.166.0:

| Setting | Default | Meaning |
| --- | --- | --- |
| `sending_queue.enabled` | `true` | Queue exists unless you turn it off. |
| `sending_queue.sizer` | `requests` | Unit for `queue_size`: `requests` (incoming export requests, fastest), `items` (spans, data points or log records) or `bytes` (serialized size, slowest). |
| `sending_queue.queue_size` | `1000` | Capacity, in `sizer` units. |
| `sending_queue.block_on_overflow` | `false` | When full, reject new data immediately instead of waiting for space. |
| `sending_queue.storage` | none | Storage extension ID; setting it makes the queue persistent and replaces the in-memory queue. |
| `retry_on_failure.max_elapsed_time` | `300s` | How long to retry one batch. `0` never gives up. |

Data rejected before it enters the queue never reaches the retry logic; the Collector counts it in `otelcol_exporter_enqueue_failed_*` and drops it.

The persistent queue uses the `file_storage` extension, which is in Contrib, not Core. Its directory must exist before the Collector starts unless you set `create_directory: true`. For the packaged service, create it owned by the service user so nothing else can read the queued telemetry:

```console
$ sudo install -d -o otelcol-contrib -g otelcol-contrib -m 0750 /var/lib/otelcol/file_storage
```

This is a complete configuration for the outage exercise that follows. Replace the endpoint and CA path with your backend's, and keep `OTLP_TOKEN` in the environment file:

```yaml
extensions:
  file_storage:
    directory: /var/lib/otelcol/file_storage
receivers:
  otlp:
    protocols:
      http:
        endpoint: 127.0.0.1:4318
processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 128
    spike_limit_mib: 32
exporters:
  otlp_http/upstream:
    endpoint: https://otel.example.org:4318
    headers:
      Authorization: "Bearer ${env:OTLP_TOKEN}"
    tls:
      ca_file: /etc/otelcol-contrib/ca.pem
    sending_queue:
      enabled: true
      storage: file_storage
      sizer: requests
      queue_size: 1000
      batch: {}
    retry_on_failure:
      enabled: true
      initial_interval: 1s
      max_interval: 30s
      max_elapsed_time: 0s
service:
  extensions: [file_storage]
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [otlp_http/upstream]
```

`max_elapsed_time: 0s` retries temporary failures (such as HTTP 429, 502, 503 and 504) forever, which suits a link that drops for hours. It does not make permanent errors, such as a rejected token, retryable, and it does not make disk infinite. Use an absolute `directory`: a relative path resolves against the process's working directory, and a Collector started from a different directory finds an empty queue and appears to have lost its backlog. Context set by authentication extensions is not carried through a persistent queue; headers set in the exporter configuration, as here, are unaffected.

## Prove Recovery and Refusal

A queue in the configuration is a claim; a test is evidence. Use a disposable backend, a finite list of uniquely identified spans, and a record of what you sent kept outside the Collector. Then run these steps:

1. Send a baseline batch and find every event in the backend.
2. Make only the backend unreachable, for example with a firewall rule on the Collector host.
3. Send a second batch. Record the receiver responses and the exporter errors in the Collector log.
4. Watch `otelcol_exporter_queue_size` rise to confirm the data is queued.
5. Restart the Collector with the same storage directory and configuration.
6. Restore the backend, wait for the queue to drain, and compare the event IDs in the backend with your record.

Record missing IDs, duplicates, refusals, peak queue size and drain time. Then repeat with a permanent error, such as a revoked token, and confirm that an operator can tell a rejection (data dropped, will not retry) from an outage (data queued, will retry). An empty queue does not prove delivery; entries leave the queue on success and on permanent failure alike.

In a separate test, fill the queue or its filesystem on purpose. Watch what the receiver returns to the sender and whether the sender's SDK retries. Put the queue on its own filesystem so this test cannot fill the host's root filesystem and take down unrelated services. Free the space and confirm recovery with fresh data.

## Size the Queue for a Long Outage

Sites with intermittent links need a queue large enough to ride out the longest outage you plan for. Measure bytes per second at the stage that queues, the exporter, because serialized batches differ in size from what the application sent.

The arithmetic is rate times duration. At 50 KiB/s, a two-hour outage is 50 x 7,200 = 360,000 KiB, about 352 MiB of payload. That is a floor, not a disk size: add storage overhead, the `file_storage` extension's compaction space and a free-space reserve, then confirm with the outage test above. If the link drains no faster than new telemetry arrives, the backlog never catches up, so check upload bandwidth as well as disk.

Because `queue_size` counts requests by default, translate it into bytes for the plan: multiply by the typical request size you measured, or switch `sizer` to `items` so the limit tracks spans. Decide which signals are worth delivering late. A delayed trace still helps an investigation; a delayed alert may mislead. Keep local dashboards and alerting working during isolation for anything that needs action before the link returns.

## Sample With an Explicit Loss Budget

Traces are the most expensive signal to store, so most systems keep only a sample. Sampling is a deliberate loss, so decide and document what you are willing to lose.

**Head sampling** decides when the trace starts, in the SDK, before anyone knows whether the request will fail. It is cheap. With the default parent-based sampler, a service follows the decision of its caller, which keeps traces whole. Keep 10 percent of new traces by setting these variables in the service's environment:

```text
OTEL_TRACES_SAMPLER=parentbased_traceidratio
OTEL_TRACES_SAMPLER_ARG=0.1
```

**Tail sampling** decides after the trace completes, in the Collector, so it can keep every trace with an error or high latency. It costs memory, because the Collector holds spans until it decides. The `tail_sampling` processor waits `decision_wait` (default 30s) and holds up to `num_traces` (default 50,000) traces. A policy set that keeps errors and slow requests and samples the rest:

```yaml
processors:
  tail_sampling:
    decision_wait: 30s
    num_traces: 50000
    policies:
      - name: keep-errors
        type: status_code
        status_code:
          status_codes: [ERROR]
      - name: keep-slow
        type: latency
        latency:
          threshold_ms: 2000
      - name: sample-the-rest
        type: probabilistic
        probabilistic:
          sampling_percentage: 10
```

Every span of a trace must reach the same Collector instance, or the processor decides on fragments. With more than one Collector, put a first tier running the `load_balancing` exporter in front; its default routing key for traces is the trace ID, so each trace lands on one second-tier instance. This exporter was renamed from `loadbalancing` in Contrib v0.153.0; the old name is a deprecated alias. In Kubernetes, point its DNS resolver at a headless Service for the sampling tier:

```yaml
exporters:
  load_balancing:
    routing_key: traceID
    protocol:
      otlp:
        timeout: 1s
    resolver:
      dns:
        hostname: otel-sampler-headless.observability.svc.cluster.local
```

Spans that arrive after `decision_wait` miss the decision, so test long and slow traces on the real topology. Sampling also changes what the data can answer: a missing trace may have been sampled out, dropped, delayed or queried in the wrong window. Keep request-rate and error-rate metrics, which are not sampled, beside sampled traces so a sparse trace view is never mistaken for low traffic.

## Control Cardinality and Sensitive Data

What you attach to telemetry costs money and can leak data, so decide it at the source. **Cardinality** is the number of distinct label or attribute combinations. On metrics, every new combination becomes a new time series in the backend; a user ID, request ID or full URL as a metric attribute creates one series per request. Prefer bounded values such as service, route template (`/orders/{id}`, not `/orders/12345`), status class and region. [The Prometheus manual](/docs/prometheus/) shows how to find and cut cardinality once it reaches the backend.

Treat attributes as data that leaves the process. Removing a field in the Collector does not remove it from the SDK's buffer, a packet capture or a debug log written earlier. For sensitive systems, keep an allowlist of attributes and test it with synthetic values that must never leave the process. Keep secrets out of resource attributes, span names, exception messages and **baggage**. Baggage is key-value context that propagates to every downstream service, including third parties you call, so it is not a private place to store request data.

## Observe the Collector Itself

A Collector that is running but delivering nothing looks healthy from the outside, so monitor its data flow, not only its process. The Collector exposes its own metrics in Prometheus format on `http://127.0.0.1:8888/metrics` by default. Since v0.123.0 the old `service::telemetry::metrics::address` setting is ignored; to expose the endpoint to a remote Prometheus, configure a reader:

```yaml
service:
  telemetry:
    metrics:
      readers:
        - pull:
            exporter:
              prometheus:
                host: 0.0.0.0
                port: 8888
```

Read the counters that show refusals, failures and queue state:

```console
$ curl -s http://127.0.0.1:8888/metrics | grep -E 'refused|send_failed|enqueue_failed|queue_(size|capacity)'
```

These are the metrics to alert on. By default the Collector publishes counter names without the Prometheus `_total` suffix:

| Metric | Healthy | Investigate When |
| --- | --- | --- |
| `otelcol_receiver_accepted_spans` | Tracks expected traffic | Drops to zero while senders run |
| `otelcol_receiver_refused_spans` | Zero | Sustained rate: senders are being refused, often by `memory_limiter` |
| `otelcol_exporter_sent_spans` | Follows accepted spans | Flat while accepted spans rise |
| `otelcol_exporter_send_failed_spans` | Zero or brief spikes | Sustained rate: backend unreachable or rejecting |
| `otelcol_exporter_queue_size` versus `otelcol_exporter_queue_capacity` | Far below capacity | Approaches capacity: data will soon be dropped |
| `otelcol_exporter_enqueue_failed_spans` | Zero | Any increase: data was dropped |

The same names exist with `metric_points` and `log_records` in place of `spans`. Collector v0.148.0 changed the service labels on this endpoint from `service.name` style to `service_name` style, so dashboards built on older versions may need their label names updated.

Two extensions help during an incident. The `health_check` extension answers on `localhost:13133` and reports whether the Collector is up, which suits liveness probes; it does not prove export works. The `zpages` extension serves live pages on `localhost:55679`, such as `/debug/pipelinez` (the pipeline layout) and `/debug/tracez` (recent internal spans). Add them to a configuration:

```yaml
extensions:
  health_check: {}
  zpages: {}
service:
  extensions: [health_check, zpages]
```

Check health:

```console
$ curl -s http://127.0.0.1:13133/
```

Alert on sustained refusals, export failures, queue saturation and loss of expected incoming traffic, and send a synthetic span on a schedule whose arrival is checked outside the Collector. Route the alert for a broken Collector through a path that does not depend on that Collector. [The Observability manual](/docs/observability/) covers alert design and monitoring the monitoring.

## Upgrade the Collector

Collector releases arrive about every two weeks and still carry a 0.x version, so breaking changes and component renames land regularly. Read the changelogs for both the core and Contrib repositories for every version you skip, not only the target version.

Before upgrading, record the binary version or image digest, the configuration, the component list from `otelcol-contrib components`, and the state of any persistent queue. Run `otelcol-contrib validate` with the new binary against your configuration; renamed components fail here first. Then replay a set of synthetic spans through the old and new versions and compare accepted counts, attributes, queryability and resource use.

Changes to watch for in the current release line:

- **Component renames.** Many components moved to snake_case names (`otlphttp` to `otlp_http`, `loadbalancing` to `load_balancing`) with deprecated aliases. Some renames have no alias: in Contrib v0.160.0, `dynamic_sampling` became `adaptive_tail_sampling` and the old name stopped working.
- **Batch processor deprecation.** From v0.167.0, pipelines using `batch` log a warning; move to exporter batching before the processor is removed.
- **Persistent queue format.** v0.167.0 removed migration of the persistent queue format used before v0.130.0. A queue last written by a version older than v0.130.0 starts empty after the upgrade. Drain old queues before upgrading across that gap.
- **Server TLS validation.** v0.167.0 rejects a receiver TLS configuration that sets `ca_file` without `client_ca_file`, behind a beta feature gate. Servers never used `ca_file`; move the CA to `client_ca_file` if you meant to verify client certificates.

Not every service needs a large Collector topology. A small system can send OTLP straight to its backend, or through one Collector per host. Add a tier only when it solves a specific problem: buffering, sampling, credential isolation or routing.

## When It Breaks

### A Trace Shows Up in Pieces

Symptom: each service's spans appear, but as separate traces, or child spans have no parent. Likely causes, most likely first: the services use different propagators; a proxy or message queue in between strips the `traceparent` header; a hand-written client does not inject context. Compare `OTEL_PROPAGATORS` on both sides, then capture the outgoing request headers and look for `traceparent`. Fix the propagator setting, configure the proxy to forward the header, or inject context in the client code.

### The Helm Install Fails Validation

Symptom: `helm upgrade --install` fails before anything is created, with an error naming `mode` or `image.repository`.

Cause: the chart ships no default for either; it refuses to guess whether you want a `Deployment` or a `DaemonSet`, or which distribution to run. Confirm both are set in `values.yaml` as the Deploy the Collector section shows, then retry.

### The Collector Will Not Start: Unknown Type

Symptom: `validate` or startup reports an unknown type for a receiver, processor, exporter or extension. Likely causes: the distribution does not include the component (Core has no `file_storage`); the component was removed (`logging`) or renamed without an alias; the binary is older than the configuration. Run `otelcol-contrib components` and `otelcol-contrib --version`, then search the changelog for the component name. Switch distribution, rename the component, or build a custom distribution with `ocb`.

### Spans Never Reach the Backend

Symptom: the receiver accepts data but the backend shows nothing. Likely causes: the exporter speaks the wrong protocol for the port (gRPC to 4318 or HTTP to 4317); TLS trust or hostname failure; a rejected token; a query time window that misses the data because of clock skew. Read the Collector log for exporter errors and check `otelcol_exporter_send_failed_spans` on the internal metrics endpoint. A rising failure count with HTTP 401 or 403 is credentials; connection or handshake errors are protocol, TLS or network. Fix the exporter type, CA file or token, then resend one synthetic span.

### Senders Get Refused Under Load

Symptom: SDKs log export failures, `otelcol_receiver_refused_spans` climbs, and the Collector log shows `data refused due to high memory usage`. The `memory_limiter` is doing its job: the process is near its limit. Check whether the exporter is backed up (queue size near capacity) before raising memory; a slow backend makes everything upstream hold more data. Raise `limit_mib` only if the host has the memory, add Collector replicas, or fix the backend.

### The Log Says the Sending Queue Is Full

Symptom: log lines containing `sending queue is full` and a rising `otelcol_exporter_enqueue_failed_spans`. The backend is down or slower than the inflow, and the queue reached `queue_size`. Data arriving now is dropped. Compare `otelcol_exporter_queue_size` with `otelcol_exporter_queue_capacity` and check exporter errors for the backend's state. Fix the backend first; then size the queue from the outage arithmetic above, or set `block_on_overflow: true` if you prefer to push back on senders rather than drop.

### Queued Data Disappears After a Restart

Symptom: the backlog is gone after the Collector restarts. Likely causes: the queue is in memory because `sending_queue.storage` is not set; the `file_storage` directory is relative and the process started elsewhere; the directory sits on ephemeral container or pod storage; the queue was written by a version older than v0.130.0 and the new version starts it empty. Check the configuration for `storage`, check the absolute path, and in Kubernetes put the directory on a persistent volume.

### The Internal Metrics Endpoint Is Unreachable or Empty

Symptom: Prometheus cannot scrape port 8888, or expected metric names are missing. Likely causes: the endpoint listens on `127.0.0.1` only; the configuration still uses the ignored `address` setting; queries use `_total` names the Collector does not publish by default. Fetch the endpoint locally with `curl`, then configure a `readers` block with the host you need and match names without the suffix.

### Tail Sampling Keeps Partial Traces

Symptom: sampled traces are missing spans, or error traces are dropped. Likely causes: spans of one trace are spread across several Collector instances; spans arrive after `decision_wait`; `num_traces` is too small and old traces are evicted before their decision. Check how traffic reaches the sampling tier and look for late spans in a slow test trace. Route by trace ID with the `load_balancing` exporter, raise `decision_wait` to cover your slowest traces, and size `num_traces` for traces per second times the wait.

## Quick Reference

Default ports and paths:

| Item | Default |
| --- | --- |
| OTLP gRPC receiver | `localhost:4317` |
| OTLP HTTP receiver | `localhost:4318`, paths `/v1/traces`, `/v1/metrics`, `/v1/logs` |
| Internal metrics | `http://127.0.0.1:8888/metrics` |
| `health_check` extension | `localhost:13133`, path `/` |
| `zpages` extension | `localhost:55679`, `/debug/pipelinez`, `/debug/tracez` |
| `file_storage` directory | `/var/lib/otelcol/file_storage` |
| Packaged Contrib config | `/etc/otelcol-contrib/config.yaml` |

Commands:

| Task | Command |
| --- | --- |
| Install the Collector chart | `helm upgrade --install otel-collector open-telemetry/opentelemetry-collector --version 0.184.3 -n observability --create-namespace -f values.yaml` |
| Install the Operator chart | `helm upgrade --install otel-operator open-telemetry/opentelemetry-operator --version 0.131.0 -n opentelemetry-operator-system --create-namespace` |
| Start the Compose stack | `docker compose up -d` |
| Show version | `otelcol-contrib --version` |
| List compiled components | `otelcol-contrib components` |
| Validate a configuration | `otelcol-contrib validate --config=<file>` |
| Run in the foreground | `otelcol-contrib --config=<file>` |
| Read service logs | `sudo journalctl -u otelcol-contrib` |
| Read internal metrics | `curl -s http://127.0.0.1:8888/metrics` |
| Post a JSON span | `curl -H 'Content-Type: application/json' --data-binary @span.json http://127.0.0.1:4318/v1/traces` |

Current names for renamed components:

| Old Name | Current Name | Alias Kept |
| --- | --- | --- |
| `logging` exporter | `debug` exporter | No, removed in v0.111.0 |
| `otlp` exporter | `otlp_grpc` | Yes |
| `otlphttp` exporter | `otlp_http` | Yes |
| `loadbalancing` exporter | `load_balancing` | Yes |
| `dynamic_sampling` processor | `adaptive_tail_sampling` | No |
| `batch` processor | `sending_queue.batch` or `queue_batch` | Deprecated from v0.167.0 |

Pipeline checklist:

- `memory_limiter` is the first processor in every pipeline.
- Every declared component is named in `service`.
- Exporter protocol matches the backend port.
- Tokens come from `${env:NAME}`, never literal YAML.
- Persistent queues use an absolute directory on durable storage.
- Alerts watch refusals, send failures, queue saturation and missing traffic.

## Sources

- [`opentelemetry-collector` on Artifact Hub](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-collector) and [`opentelemetry-operator` on Artifact Hub](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-operator): the official Helm charts, their required `mode` and `image` settings, and the Operator's self-signed webhook certificate default.
- [OpenTelemetry concepts: signals](https://opentelemetry.io/docs/concepts/signals/): traces, metrics, logs and their roles.
- [Specification status summary](https://opentelemetry.io/docs/specs/status/): stability of each signal, including profiles in development.
- [OTLP specification](https://opentelemetry.io/docs/specs/otlp/): ports 4317 and 4318, URL paths, JSON encoding, partial success and retryable status codes.
- [SDK environment variables](https://opentelemetry.io/docs/languages/sdk-configuration/general/) and [OTLP exporter variables](https://opentelemetry.io/docs/languages/sdk-configuration/otlp-exporter/): variable names, defaults, sampler and propagator values.
- [Context propagation](https://opentelemetry.io/docs/concepts/context-propagation/) and [W3C Trace Context](https://www.w3.org/TR/trace-context/): the `traceparent` header.
- [Collector distributions](https://opentelemetry.io/docs/collector/distributions/) and [Linux installation](https://opentelemetry.io/docs/collector/install/binary/linux/): distribution names, packages and service layout.
- [Collector releases](https://github.com/open-telemetry/opentelemetry-collector-releases/releases/tag/v0.166.0): version 0.166.0, assets, checksums and the Contrib package's systemd unit.
- [Collector configuration](https://opentelemetry.io/docs/collector/configuration/): pipeline structure, `${env:NAME}` expansion, `validate` and localhost defaults.
- [Exporter helper README](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.166.0/exporter/exporterhelper/README.md): sending queue, sizer, persistent queue, batching and retry defaults.
- [Collector batching migration](https://opentelemetry.io/blog/2026/collector-batching-migration/): `batch` processor deprecation timeline and replacements.
- [Collector core changelog](https://github.com/open-telemetry/opentelemetry-collector/blob/main/CHANGELOG.md) and [Contrib changelog](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/CHANGELOG.md): renames, `logging` removal, persistent queue format and TLS changes.
- [Memory limiter processor](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.166.0/processor/memorylimiterprocessor/README.md): placement first and spike limit guidance.
- [File storage extension](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.166.0/extension/storage/filestorage/README.md): directory default, `create_directory` and compaction.
- [Tail sampling processor](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.166.0/processor/tailsamplingprocessor/README.md) and [load balancing exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.166.0/exporter/loadbalancingexporter/README.md): defaults, policies and trace ID routing.
- [Collector internal telemetry](https://opentelemetry.io/docs/collector/internal-telemetry/): port 8888, `readers` configuration, metric names and suffix behavior.
- [Health check extension](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.166.0/extension/healthcheckextension/README.md) and [zPages extension](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.166.0/extension/zpagesextension/README.md): default endpoints and pages.
- [Handling sensitive data](https://opentelemetry.io/docs/security/handling-sensitive-data/): attribute and baggage hygiene.
