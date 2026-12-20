---
title: "OpenTelemetry Field Manual"
description: "Instrument services, run the Collector, and prove what happens to telemetry when the backend is unreachable."
sidebar:
  label: "OpenTelemetry"
  order: 100
---

Download the [OpenTelemetry PDF](/field-manuals/opentelemetry.pdf) for offline use, the [EPUB](/field-manuals/epub/opentelemetry.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#opentelemetry-field-manual).

## About This Manual

This manual covers OpenTelemetry from the service outward: instrumenting an application, installing and configuring the OpenTelemetry Collector, deploying it with Helm, the Operator or Docker Compose, sending a test span through it, exporting to a backend, keeping data through a backend outage, sampling traces, and watching the Collector itself. It leaves out backend products (trace stores, log stores, vendor platforms) and language-specific SDK tutorials; [the Jaeger manual](/docs/jaeger/) covers one trace backend. It is for engineers who run telemetry pipelines and need to know where data goes missing. Read [the Observability manual](/docs/observability/) first for what to measure and how to alert on it; [the Prometheus manual](/docs/prometheus/) covers the metrics backend most Collector setups feed. To get a first pipeline working, go to [Install the Collector](#install-the-collector) and then [Run a Local Receiver](#run-a-local-receiver). If data is missing right now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Collector examples target **OpenTelemetry Collector Contrib 0.166.0** (released 2026-11-24), the newest distribution release on the date this manual was checked against the official OpenTelemetry documentation, specification and release pages: 2026-12-09. The Collector core repository released v0.167.0 on that same date, before a matching distribution release. The v0.167.0 changes that matter to operators are called out where they apply. The Deploy the Collector section pins the [`open-telemetry/opentelemetry-collector` chart](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-collector) version 0.184.3 (the same Contrib 0.166.0 image) and the [`open-telemetry/opentelemetry-operator` chart](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-operator) version 0.131.0 (Operator app version 0.165.0), checked against those charts on 2026-12-12. You need `curl`, Python 3 and an `otelcol-contrib` binary of the same version for the lab sections.

## OpenTelemetry Signals and Core Components

OpenTelemetry (often shortened to OTel) is a vendor-neutral, open source project from the Cloud Native Computing Foundation (CNCF) that standardizes how software produces and ships telemetry. Telemetry is the data a running system emits about itself so you can see what it is doing. OpenTelemetry does not store or display that data. It gets the data out of your code and delivers it to the backend you choose, so you can switch backends without re-instrumenting every service.

OpenTelemetry handles three stable signals, the kinds of telemetry it carries:

- **Traces** record the path of one request through your system. A trace is a tree of **spans**. Each span is one timed operation, such as an HTTP handler or a database query, with a name, start and end time, status and attributes.
- **Metrics** are numeric measurements aggregated over time, such as request counts or queue depth.
- **Logs** are timestamped records of discrete events.

A fourth signal, **profiles** (where a program spends CPU and memory), is still in development in the specification and is not covered here.

The project has five parts you meet in practice:

| Part | What It Does |
| --- | --- |
| API | The interfaces your code calls to create spans and record measurements. Safe to call even when no SDK is configured. |
| SDK | The per-language implementation that samples, batches and exports what the API records. |
| OTLP | The OpenTelemetry Protocol, the wire format for sending telemetry. It runs over gRPC (default port 4317) or HTTP (default port 4318). [The gRPC manual](/docs/grpc/) explains gRPC itself. |
| Collector | A standalone process that receives, processes and exports telemetry. |
| Semantic conventions | Agreed attribute names, such as `service.name` and `http.response.status_code`, so every service describes the same thing the same way. |

Two kinds of attributes recur through this manual. **Resource attributes** describe what emitted the data, for example `service.name="checkout"`. **Span attributes** describe one operation, for example the HTTP route it served. Consistent names across signals let you go from a slow trace to the matching metrics and logs.

## Telemetry Data Path From SDK to Backend

Before you configure anything, look at the path data takes. Every hop has its own buffer, limits and failure behavior. A typical path looks like this:

1. The application SDK records a span, holds it in a memory buffer and exports it in batches over OTLP.
2. A Collector **receiver** accepts the data.
3. Collector **processors** transform, filter, sample or protect it, in the order listed in the pipeline.
4. A Collector **exporter** queues the data and sends it to the backend, retrying on temporary failures.
5. The backend stores and indexes it, and a query interface such as [Grafana](/docs/grafana/) reads it.

The figure shows the same five steps and marks the one place data can wait on disk.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/opentelemetry-light.svg" alt="One span's path through an OpenTelemetry pipeline. 1: the application's SDK holds the span in a memory buffer and exports it in batches over OTLP, on port 4317 for gRPC or 4318 for HTTP. 2: the Collector's otlp receiver accepts it and passes it to the processors, such as memory_limiter, sampling and filtering, in pipeline order. 3: the processors hand it to the exporter. 4: the exporter's sending queue holds it and sends it to the backend, retrying on temporary failures. 5: a query interface such as Grafana reads it from the backend. The sending queue lives in memory by default; with the file_storage extension it lives on disk and survives a Collector restart. Data still in the SDK buffer or a processor is lost if its process dies." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/opentelemetry-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Follow the red path from the SDK to the backend. Only the exporter's persistent queue, when you configure file_storage, keeps data through a restart; every other hop before the backend holds it only in memory.</figcaption>
</figure>

Each step can report success while a later step fails. An HTTP 200 from the receiver does not mean the backend has indexed the span, and a healthy Collector process does not mean its exporter can reach the destination. When you test a pipeline, check three separate facts: the receiver accepted the data, the exporter forwarded it, and the backend can return it in a query.

Not every service needs a large Collector topology. A small system can send OTLP straight to its backend, or through one Collector per host. Add a Collector tier only when it solves a specific problem: buffering, sampling, credential isolation or routing.

## Instrument Your Service

The application decides what telemetry exists, so start there before you add infrastructure. Pick a stable `service.name` and instrument one user-visible operation end to end.

Instrumentation comes in two forms. **Zero-code instrumentation** uses a language agent or library hooks to capture common frameworks, HTTP clients and database drivers without code changes. **Code-based instrumentation** uses the API to add spans and attributes for the operations that matter to your business: order accepted, payment committed, retry, refusal. Zero-code instrumentation cannot know that a request returned 200 while it dropped a queued job without an error. Only a span or event you add can show that.

Most SDKs read the same environment variables, so you can configure a service without changing code. Set these first:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OTEL_SERVICE_NAME` | `unknown_service` | Sets `service.name`. Always set it. |
| `OTEL_RESOURCE_ATTRIBUTES` | empty | Extra resource attributes as `key=value,key=value`. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `http://localhost:4317` (gRPC) or `http://localhost:4318` (HTTP) | Base URL of the Collector. For HTTP the SDK appends `/v1/traces`, `/v1/metrics` and `/v1/logs`. |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | SDK-dependent | `grpc`, `http/protobuf` or `http/json`. Set it explicitly, because SDKs differ. |
| `OTEL_TRACES_SAMPLER` | `parentbased_always_on` | Head sampling policy; see [Sample With an Explicit Loss Budget](#sample-with-an-explicit-loss-budget). |
| `OTEL_PROPAGATORS` | `tracecontext,baggage` | Header formats used to carry trace context between services. |

**Context propagation** is what joins separate spans into one trace. The calling service writes the trace ID into a request header and the receiving service reads it. The default header is `traceparent`, defined by the W3C (World Wide Web Consortium) Trace Context standard. If two services use different propagators, both emit spans but the trace appears as several unconnected pieces. Send a request across two services and confirm the parent and child spans share a trace ID. Seeing spans from each service is not enough.

Decide what happens when telemetry fails. An SDK exporter that cannot reach the Collector must never block a user request indefinitely. Audit records, billing events and records that a command was accepted need a durable application pipeline, such as a message log in [Kafka](/docs/kafka/) or [NATS](/docs/nats/) JetStream. OpenTelemetry is an operational telemetry system, not a compliance archive.

## Install the Collector

The Collector is where you add buffering, sampling, credentials and routing without redeploying every service. The project publishes several distributions. Each distribution is a prebuilt binary with a different set of components:

| Distribution | Binary | Use It For |
| --- | --- | --- |
| Core | `otelcol` | Small set of core components. It has no persistent queue storage. |
| Contrib | `otelcol-contrib` | Wide set of community components, including `file_storage`, `tail_sampling` and `load_balancing`. Used throughout this manual. |
| Kubernetes | `otelcol-k8s` | Components for running in [Kubernetes](/docs/kubernetes/). |
| OTLP | `otelcol-otlp` | OTLP in, OTLP out, nothing else. |
| eBPF profiler | `otelcol-ebpf-profiler` | Profiling with eBPF (extended Berkeley Packet Filter, a way to run small programs inside the Linux kernel). |

A component present in Contrib may be absent from a smaller distribution, and a configuration that names it fails validation there. For production, the project's builder tool (`ocb`, the OpenTelemetry Collector Builder) builds a distribution that contains only the components you use. A smaller binary has less code that an attacker can exploit.

Releases ship as tarballs, `.deb` and `.rpm` packages and container images on the [collector releases page](https://github.com/open-telemetry/opentelemetry-collector-releases/releases). Download the Debian package for amd64:

```console
$ curl -fLO https://github.com/open-telemetry/opentelemetry-collector-releases/releases/download/v0.166.0/otelcol-contrib_0.166.0_linux_amd64.deb
```

Each release asset has a matching `.sha256` file. Download it:

```console
$ curl -fLO https://github.com/open-telemetry/opentelemetry-collector-releases/releases/download/v0.166.0/otelcol-contrib_0.166.0_linux_amd64.deb.sha256
```

The `.sha256` file holds only the digest. Check the package against it. The command prints `OK` on a match:

```console
$ echo "$(cat otelcol-contrib_0.166.0_linux_amd64.deb.sha256)  otelcol-contrib_0.166.0_linux_amd64.deb" | sha256sum -c
```

Install the package:

```console
$ sudo dpkg -i otelcol-contrib_0.166.0_linux_amd64.deb
```

The package creates a systemd unit named `otelcol-contrib` that runs as the `otelcol-contrib` user. The unit reads its configuration from `/etc/otelcol-contrib/config.yaml` and its environment from `/etc/otelcol-contrib/otelcol-contrib.conf`. Use `rpm -ivh` with the `.rpm` asset on RPM-based systems. Container users pull `otel/opentelemetry-collector-contrib:0.166.0`; pin that tag or its digest, never `latest`. [The systemd manual](/docs/linux_systemd/) covers managing the unit.

Confirm the installed version:

```console
$ otelcol-contrib --version
```

List every component compiled into the binary. A component missing here needs a different distribution, not more configuration:

```console
$ otelcol-contrib components
```

## Deploy the Collector

The package install above suits one host running under systemd. On Kubernetes, or on a single host where you prefer a container, use one of these paths.

### On Kubernetes With Helm

The project publishes two official charts for the Collector:

- Choose [`open-telemetry/opentelemetry-collector`](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-collector) when you know the pipeline in advance and want to manage it as one Helm release. It runs the Collector as a `Deployment` (a set of identical pods for central collection) or as a `DaemonSet` (one pod on every node, for per-node collection).
- Choose [`open-telemetry/opentelemetry-operator`](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-operator) when you want collectors and SDK injection managed as Kubernetes custom resources (`OpenTelemetryCollector`, `Instrumentation`) instead of Helm releases. A custom resource is an object type that a CRD (CustomResourceDefinition) adds to the Kubernetes API.

Both charts require Kubernetes 1.24 or later and Helm 4.0 or later. [The Helm manual](/docs/helm/) covers Helm itself. Add the chart repository:

```console
$ helm repo add open-telemetry https://open-telemetry.github.io/opentelemetry-helm-charts
```

Fetch the current index:

```console
$ helm repo update
```

The Collector chart has no usable default: `mode` and `image.repository` are both empty, and installing without them fails validation. Point it at the Contrib distribution this manual uses, as a `Deployment`:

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

The chart merges your `config` with its own default configuration. That default binds the OTLP receivers to the pod's IP address (`${env:MY_POD_IP}:4317` and `${env:MY_POD_IP}:4318`), so other pods can reach them.

Install chart version 0.184.3, which pins Collector Contrib 0.166.0, the version this manual is checked against:

```console
$ helm upgrade --install otel-collector open-telemetry/opentelemetry-collector --version 0.184.3 --namespace observability --create-namespace -f values.yaml
```

Confirm the pod is running:

```console
$ kubectl -n observability get pods
```

List the Services the chart created. Point each application's `OTEL_EXPORTER_OTLP_ENDPOINT` at the Collector Service shown here, for example `http://<service-name>.observability.svc.cluster.local:4318` for OTLP over HTTP:

```console
$ kubectl -n observability get svc
```

To manage collectors as custom resources instead, install the Operator chart. Its admission webhook needs a TLS certificate that the Kubernetes API server trusts. By default the chart asks [cert-manager](/docs/cert_manager/) to issue it (`admissionWebhooks.certManager.enabled: true`), so the install fails on a cluster without cert-manager. For a lab without cert-manager, turn that off. Helm then generates a self-signed certificate (`admissionWebhooks.autoGenerateCert.enabled` is `true` by default):

```console
$ helm upgrade --install otel-operator open-telemetry/opentelemetry-operator --version 0.131.0 --namespace opentelemetry-operator-system --create-namespace --set admissionWebhooks.certManager.enabled=false
```

Helm generates a new certificate every time it renders the chart. Tools that render with `helm template`, such as [Argo CD](/docs/argocd/), then produce a certificate that does not match the running Operator. With those tools, install cert-manager and keep the default.

Confirm the Operator is running:

```console
$ kubectl -n opentelemetry-operator-system get pods
```

Then create an `OpenTelemetryCollector` resource to have the Operator run a collector for you. The [Operator documentation](https://opentelemetry.io/docs/platforms/kubernetes/operator/) covers that resource's fields.

### On Kubernetes With Manifests

The project ships no plain-manifest bundle for the Collector. The Helm chart and the Operator above are the only supported Kubernetes installation paths. If your pipeline applies plain manifests instead of running `helm install`, render the chart to static YAML:

```console
$ helm template otel-collector open-telemetry/opentelemetry-collector --version 0.184.3 --namespace observability -f values.yaml > otel-collector-manifests.yaml
```

### With Docker Compose

For a single host, you can run the Contrib image under Docker Compose instead of the package install. Three facts about the image affect this setup:

- The image is built `FROM scratch`. It contains the Collector binary and CA certificates, and no shell, `wget` or `curl`. A Compose `healthcheck` command cannot run inside it, so check health from the host.
- The process runs as user and group ID `10001`, so the queue directory must be writable by that ID.
- Listening components default to `localhost`. Inside a container, `localhost` is the container itself, so published ports reach nothing until the receivers listen on `0.0.0.0`.

Save this Collector configuration as `collector-compose.yaml`. [Run a Local Receiver](#run-a-local-receiver) explains each block:

```yaml
# collector-compose.yaml
extensions:
  health_check:
    endpoint: 0.0.0.0:13133
  file_storage:
    directory: /var/lib/otelcol/file_storage
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318
processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 128
    spike_limit_mib: 32
exporters:
  debug:
    verbosity: basic
service:
  extensions: [health_check, file_storage]
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [debug]
```

The `file_storage` extension holds the persistent sending queue that [Keep Data Through a Backend Outage](#keep-data-through-a-backend-outage) adds to an exporter. Save this as `compose.yaml` in the same directory. It publishes the health port on loopback only:

```yaml
# compose.yaml
services:
  otel-collector:
    image: otel/opentelemetry-collector-contrib:0.166.0
    volumes:
      - ./collector-compose.yaml:/etc/otelcol-contrib/config.yaml:ro
      - ./otel-queue:/var/lib/otelcol/file_storage
    ports:
      - "4317:4317"
      - "4318:4318"
      - "127.0.0.1:13133:13133"
    restart: unless-stopped
```

Create the queue directory, owned by the image's user so the Collector can write to it:

```console
$ sudo install -d -o 10001 -g 10001 -m 0750 otel-queue
```

Start it:

```console
$ docker compose up -d
```

Confirm the container is running and not restarting:

```console
$ docker compose ps
```

Confirm the health extension answers:

```console
$ curl -s http://localhost:13133/
```

Read the Collector's log, which also holds the `debug` exporter's output:

```console
$ docker compose logs otel-collector
```

These three deployment paths are a lab starting point. For production, size the persistent queue from the arithmetic in [Size the Queue for a Long Outage](#size-the-queue-for-a-long-outage), run more than one Collector replica behind the `load_balancing` exporter for tail sampling, and keep exporter tokens out of `values.yaml` and `collector.yaml`. [The Secrets manual](/docs/secrets/) covers where tokens belong.

## Run a Local Receiver

With the binary in place, build the smallest pipeline that proves data flows: receive OTLP over HTTP on loopback and print what arrives. Work in a disposable directory and confirm nothing else listens on port 4318. Save this as `collector.yaml`:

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

Every Collector configuration has the same shape. You declare components in the `receivers`, `processors`, `exporters` and `extensions` blocks. A component does nothing until the `service` block names it in a pipeline or in the extension list. An exporter that no pipeline references is unused, and the Collector does not warn you.

The `memory_limiter` processor refuses new data when the process nears its memory limit. This creates back-pressure: senders get an error and retry or slow down, instead of the Collector running out of memory. Put it first in every pipeline so it can refuse data before other processors spend memory on it. Its soft limit is `limit_mib` minus `spike_limit_mib`. The project suggests a spike limit of about 20 percent of the hard limit. The values here suit a laptop lab, not a production memory budget.

The `debug` exporter prints telemetry to the Collector's own log. Its default verbosity is `basic` (one summary line per batch); `detailed` prints every field. It replaced the `logging` exporter, which was removed in Collector v0.111.0. Configurations that still name `logging` fail to start. Never send credentials, personal data or production payloads through it.

Validate the file before starting:

```console
$ otelcol-contrib validate --config=collector.yaml
```

Start the Collector in the foreground and leave the terminal open:

```console
$ otelcol-contrib --config=collector.yaml
```

The Collector logs that it is ready, and the OTLP HTTP receiver listens on `127.0.0.1:4318`. If validation reports an unknown component type, check the distribution and version against the component name. Do not delete a protective processor to stop the error.

## Send One Identifiable Span

A test span with a unique ID lets you follow one piece of data through every hop. Open a second terminal in the same directory and save this program as `make_span.py`. It writes an OTLP JSON payload with one 1 ms span and a random trace ID, and prints the trace ID so you can search for it:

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

OTLP JSON has two rules that cause most hand-written payloads to fail. Trace and span IDs are hex strings, not base64. Enum fields such as `kind` are integers (`1` is an internal span).

Generate the payload and note the trace ID it prints:

```console
$ python3 make_span.py
```

Post it to the receiver's traces path:

```console
$ curl --fail-with-body -H 'Content-Type: application/json' --data-binary @span.json http://127.0.0.1:4318/v1/traces
```

Check two things:

1. Read the response body, not only the status code. OTLP can accept part of a request and report the rest in a `partialSuccess` object with a `rejectedSpans` count, so a 200 alone does not prove full acceptance.
2. Find the printed trace ID, `lab-checkout` and `lab.accept` in the Collector's debug output. That proves the span crossed this pipeline. It says nothing about storage in a remote backend.

Stop the Collector with Ctrl-C when you finish.

## Add an Exporter Without Losing Visibility

Once the local pipeline works, point it at a real backend. Keep the working `collector.yaml` as a known-good copy, then add an exporter that matches the backend's protocol.

The two OTLP exporters were renamed in Collector v0.144.0 to follow the project's snake_case naming rule: `otlp` became `otlp_grpc` and `otlphttp` became `otlp_http`. The old names still work as deprecated aliases, so older configurations and examples still use them. Use the new names in new configuration.

Pick the exporter that matches the backend. OTLP over gRPC and OTLP over HTTP are different protocols on different default ports, and an open TCP port does not prove the protocol matches. For `otlp_http`, the `endpoint` is a base URL and the exporter appends `/v1/traces` itself.

Keep tokens out of the YAML and out of command lines, where they leak into version control, shell history and process listings. The Collector expands `${env:NAME}` in configuration, so the packaged service can read a token from its environment file. Only root should be able to read that file. [The Secrets manual](/docs/secrets/) covers better stores than a file. This exporter sends a bearer token and trusts a private certificate authority (CA):

```yaml
exporters:
  otlp_http/upstream:
    endpoint: https://otel.example.org:4318
    headers:
      Authorization: "Bearer ${env:OTLP_TOKEN}"
    tls:
      ca_file: /etc/otelcol-contrib/ca.pem
```

Declaring the exporter is not enough: a component does nothing until a pipeline names it. Add it to the traces pipeline beside `debug`, so you still see local output while you test the backend:

```yaml
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [debug, otlp_http/upstream]
```

Validate the file again with `otelcol-contrib validate --config=collector.yaml`, then stop the running Collector and start it with the new file.

Certificate trust, hostname and authentication are the most common first failures. [The TLS Certificates manual](/docs/tls_certificates/) covers reading TLS (Transport Layer Security) errors, and [the cert-manager manual](/docs/cert_manager/) covers renewing certificates.

Send one synthetic span, find it through the backend's query interface and record how long it took to appear. If it does not appear, check each hop in order:

1. The payload.
2. The receiver counters.
3. Processor refusals or filters.
4. Exporter errors.
5. Backend acceptance.
6. The query's time window and filters.

Check clock skew before you conclude data was lost. A span stamped in the future or far in the past falls outside the time window you are looking at.

Once the span arrives in the backend, remove `debug` from the pipeline's exporters if you no longer need the local copy.

Telemetry reveals service names, routes and topology even without request bodies, so restrict who can read the Collector's configuration, logs and debug output.

## Batch at the Exporter, Not in a Processor

Batching groups many small sends into fewer large ones, which cuts network and backend overhead. For years the standard advice was to add the `batch` processor to every pipeline. That advice is changing. Collector v0.167.0 deprecates the `batch` processor. The project's published timeline enables exporter-level batching by default in most exporters from v0.171.0 and removes the `batch` processor in v0.177.0. Existing pipelines keep working and log a migration warning at startup.

The replacement is batching inside the exporter's sending queue. Batching happens after data enters the queue, so a persistent queue holds the data before it is batched. The queue can also apply back-pressure and report errors that the old processor could not. To turn on batching with its defaults (flush every 200 ms or at 8,192 items), add an empty `batch` block to the exporter's `sending_queue`:

```yaml
exporters:
  otlp_http/upstream:
    endpoint: https://otel.example.org:4318
    sending_queue:
      batch: {}
```

If a pipeline needs batching before export, for example before a processor that aggregates, the `queue_batch` processor replaces `batch`. Do not enable both a `batch` processor and exporter batching in the same pipeline. The Collector warns at startup when it sees that combination.

## Keep Data Through a Backend Outage

When the backend is unreachable, the exporter's **sending queue** holds data until the backend returns. The queue is finite, and where it lives decides what survives:

- The default queue is in memory and disappears when the process stops.
- A **persistent queue** writes to disk through a storage extension. It survives a Collector restart, as long as its directory survives.

Neither covers data still inside the SDK's buffer or an earlier processor when the process dies.

The queue settings that matter, with their defaults in 0.166.0:

| Setting | Default | Meaning |
| --- | --- | --- |
| `sending_queue.enabled` | `true` | Queue exists unless you turn it off. |
| `sending_queue.sizer` | `requests` | Unit for `queue_size`: `requests` (incoming export requests, fastest), `items` (spans, data points or log records) or `bytes` (serialized size, slowest). |
| `sending_queue.queue_size` | `1000` | Capacity, in `sizer` units. |
| `sending_queue.block_on_overflow` | `false` | When full, reject new data immediately instead of waiting for space. |
| `sending_queue.storage` | none | Storage extension ID. Setting it makes the queue persistent and replaces the in-memory queue. |
| `retry_on_failure.max_elapsed_time` | `300s` | How long to retry one batch. `0` never gives up. |

Data rejected before it enters the queue never reaches the exporter's retry logic. The Collector counts it in `otelcol_exporter_enqueue_failed_*` and returns the error upstream. Whether that data is lost depends on what is upstream: the OTLP receiver passes a retryable error back to the sender, which can retry, while an asynchronous processor or a sender whose own buffer is full drops it.

The persistent queue uses the `file_storage` extension, which is in Contrib, not Core. Its directory must exist before the Collector starts unless you set `create_directory: true`. For the packaged service, create the directory owned by the service user so nothing else can read the queued telemetry:

```console
$ sudo install -d -o otelcol-contrib -g otelcol-contrib -m 0750 /var/lib/otelcol/file_storage
```

This is a complete configuration for the outage exercise in the next section. Replace the endpoint and CA path with your backend's, and keep `OTLP_TOKEN` in the environment file:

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

Three details in this configuration decide whether data survives:

- `max_elapsed_time: 0s` retries temporary failures (such as HTTP 429, 502, 503 and 504) forever, which suits a link that drops for hours. It does not make permanent errors, such as a rejected token, retryable, and it does not make disk infinite.
- The `directory` is absolute. A relative path resolves against the process's working directory. A Collector started from a different directory finds an empty queue and appears to have lost its backlog.
- The token comes from the exporter's `headers`. Context set by authentication extensions is not carried through a persistent queue; headers set in the exporter configuration, as here, are unaffected.

## Test Outage Recovery

A queue in the configuration does not prove that data survives an outage. Only a test does. Use a disposable backend, a finite list of uniquely identified spans, and a record of what you sent kept outside the Collector.

To make only the backend unreachable from the Collector host, add a firewall rule that rejects traffic to it. This example uses `203.0.113.10` port `4318` as the backend's address. Replace it with the address your exporter's `endpoint` host resolves to:

```console
$ sudo iptables -I OUTPUT -p tcp -d 203.0.113.10 --dport 4318 -j REJECT
```

Remove the same rule to restore the backend:

```console
$ sudo iptables -D OUTPUT -p tcp -d 203.0.113.10 --dport 4318 -j REJECT
```

Watch the queue fill and drain on the Collector's internal metrics endpoint, which [Observe the Collector Itself](#observe-the-collector-itself) explains:

```console
$ curl -s http://127.0.0.1:8888/metrics | grep -E 'otelcol_exporter_queue_(size|capacity)'
```

Then run the test:

1. Send a baseline batch and find every event in the backend.
2. Block the backend with the firewall rule.
3. Send a second batch. Record the receiver responses and the exporter errors in the Collector log.
4. Watch `otelcol_exporter_queue_size` rise to confirm the data is queued.
5. Restart the Collector with the same storage directory and configuration.
6. Remove the firewall rule, wait for the queue to drain, and compare the event IDs in the backend with your record.

Record missing IDs, duplicates, refusals, peak queue size and drain time. Then repeat with a permanent error, such as a revoked token. Confirm that an operator can tell a rejection (data dropped, will not retry) from an outage (data queued, will retry). An empty queue does not prove delivery, because entries leave the queue on success and on permanent failure alike.

In a separate test, fill the queue or its filesystem on purpose. Watch what the receiver returns to the sender and whether the sender's SDK retries. Put the queue on its own filesystem so this test cannot fill the host's root filesystem and stop unrelated services. Free the space and confirm recovery with fresh data.

## Size the Queue for a Long Outage

Sites with intermittent links need a queue large enough to hold data through the longest outage you plan for. Measure bytes per second at the exporter, the stage that queues, because serialized batches differ in size from what the application sent.

The arithmetic is rate times duration. At 50 KiB/s, a two-hour outage is 50 x 7,200 = 360,000 KiB, about 352 MiB of payload. That is a minimum, not a disk size. Add storage overhead, the `file_storage` extension's compaction space and a free-space reserve, then confirm with the outage test above. If the link sends data no faster than new telemetry arrives, the backlog never shrinks, so check upload bandwidth as well as disk.

Because `queue_size` counts requests by default, translate it into bytes for the plan: multiply by the typical request size you measured, or switch `sizer` to `items` so the limit tracks spans. Decide which signals are worth delivering late. A delayed trace still helps an investigation; a delayed alert may mislead. Keep local dashboards and alerting working during isolation for anything that needs action before the link returns.

## Sample With an Explicit Loss Budget

Traces are the most expensive signal to store, so most systems keep only a sample. Sampling is a deliberate loss, so decide and document what you are willing to lose.

**Head sampling** decides when the trace starts, in the SDK, before anyone knows whether the request will fail. It is cheap. With the default parent-based sampler, a service follows the decision of its caller, which keeps traces whole. To keep 10 percent of new traces, set these variables in the service's environment:

```text
OTEL_TRACES_SAMPLER=parentbased_traceidratio
OTEL_TRACES_SAMPLER_ARG=0.1
```

**Tail sampling** decides later, in the Collector. It waits for a decision window and evaluates the spans received so far, so it can keep traces whose error or high latency is visible before that decision, within the Collector's capacity and routing limits. It cannot recover traces the SDK never sent: with the 10 percent head sampling above, most traces never reach the Collector. To keep all error traces, send every candidate trace to the tail-sampling tier. Tail sampling costs memory, because the Collector holds spans until it decides. The `tail_sampling` processor waits `decision_wait` (default 30s) and holds up to `num_traces` (default 50,000) traces. This policy set keeps errors and slow requests and samples the rest:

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

Every span of a trace must reach the same Collector instance, or the processor decides on fragments. With more than one Collector, put a first tier running the `load_balancing` exporter in front of the sampling tier. Its default routing key for traces is the trace ID, so all spans of one trace go to the same second-tier instance. This exporter was renamed from `loadbalancing` in Contrib v0.153.0; the old name is a deprecated alias.

In Kubernetes, point the exporter's DNS resolver at a headless Service for the sampling tier. A headless Service has no cluster IP address, so its DNS name returns the IP address of every pod behind it, and the exporter can route to each pod:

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

Spans that arrive after `decision_wait` miss the decision, so test long and slow traces on the real topology. Sampling also changes what the data can answer. A missing trace may have been sampled out, dropped, delayed or queried in the wrong time window. Keep request-rate and error-rate metrics, which are not sampled, beside sampled traces so a sparse trace view is never mistaken for low traffic.

## Control Cardinality and Sensitive Data

What you attach to telemetry costs money and can leak data, so decide it at the source. **Cardinality** is the number of distinct label or attribute combinations. On metrics, every new combination becomes a new time series in the backend. A user ID, request ID or full URL as a metric attribute creates one series per request. Prefer bounded values such as service, route template (`/orders/{id}`, not `/orders/12345`), status class and region. [The Prometheus manual](/docs/prometheus/) shows how to find and cut cardinality once it reaches the backend.

Treat attributes as data that leaves the process. Removing a field in the Collector does not remove it from the SDK's buffer, a packet capture or a debug log written earlier. For sensitive systems, keep an allowlist of attributes and test it with synthetic values that must never leave the process. Keep secrets out of resource attributes, span names, exception messages and **baggage**. Baggage is key-value context that propagates to every downstream service, including third parties you call, so it is not a private place to store request data.

## Observe the Collector Itself

A Collector that runs but delivers nothing looks healthy from the outside, so monitor its data flow, not only its process. The Collector exposes its own metrics in Prometheus format on `http://127.0.0.1:8888/metrics` by default. Since v0.123.0 the Collector ignores the old `service::telemetry::metrics::address` setting. To expose the endpoint to a remote Prometheus, configure a reader. Restrict who can reach port 8888 when you listen on `0.0.0.0`:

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

Alert on these metrics. By default the Collector publishes counter names without the Prometheus `_total` suffix:

| Metric | Healthy | Investigate When |
| --- | --- | --- |
| `otelcol_receiver_accepted_spans` | Tracks expected traffic | Drops to zero while senders run |
| `otelcol_receiver_refused_spans` | Zero | Sustained rate: senders are being refused, often by `memory_limiter` |
| `otelcol_exporter_sent_spans` | Follows accepted spans | Flat while accepted spans rise |
| `otelcol_exporter_send_failed_spans` | Zero or brief spikes | Sustained rate: backend unreachable or rejecting |
| `otelcol_exporter_queue_size` versus `otelcol_exporter_queue_capacity` | Far below capacity | Approaches capacity: data will soon be dropped |
| `otelcol_exporter_enqueue_failed_spans` | Zero | Any increase: requests were refused by the exporter queue; check whether senders retried successfully |

The same names exist with `metric_points` and `log_records` in place of `spans`. Collector v0.148.0 changed the service labels on this endpoint from `service.name` style to `service_name` style, so dashboards built on older versions may need their label names updated.

Two extensions help during an incident:

- The `health_check` extension answers on `localhost:13133` and reports whether the Collector is up, which suits liveness probes. It does not prove export works.
- The `zpages` extension serves live pages on `localhost:55679`, such as `/debug/pipelinez` (the pipeline layout) and `/debug/tracez` (recent internal spans).

Add them to a configuration:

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

Alert on sustained refusals, export failures, queue saturation and loss of expected incoming traffic. Send a synthetic span on a schedule, and check its arrival from outside the Collector. Route the alert for a broken Collector through a path that does not depend on that Collector. [The Observability manual](/docs/observability/) covers alert design and monitoring the monitoring.

## Upgrade the Collector

Collector releases arrive about every two weeks and still carry a 0.x version, so breaking changes and component renames arrive regularly. Read the changelogs for both the core and Contrib repositories for every version you skip, not only the target version.

Before upgrading, record the binary version or image digest, the configuration, the component list from `otelcol-contrib components`, and the state of any persistent queue. Run `otelcol-contrib validate` with the new binary against your configuration; renamed components fail here first. Then replay a set of synthetic spans through the old and new versions and compare accepted counts, attributes, queryability and resource use.

Watch for these changes in the current release line:

- **Component renames.** Many components moved to snake_case names (`otlphttp` to `otlp_http`, `loadbalancing` to `load_balancing`) with deprecated aliases. Some renames have no alias: in Contrib v0.160.0, `dynamic_sampling` became `adaptive_tail_sampling` and the old name stopped working.
- **Batch processor deprecation.** From v0.167.0, pipelines using `batch` log a warning. Move to exporter batching before the processor is removed.
- **Persistent queue format.** v0.167.0 removed migration of the persistent queue format used before v0.130.0. A queue last written by a version older than v0.130.0 starts empty after the upgrade. Drain old queues before upgrading across that gap.
- **Server TLS validation.** v0.167.0 rejects a receiver TLS configuration that sets `ca_file` without `client_ca_file`, behind a beta feature gate. Servers never used `ca_file`. Move the CA to `client_ca_file` if you meant to verify client certificates.

## Failure Modes and Fixes

Each entry starts from what you see, lists the likely causes with the most likely first, gives the check that tells them apart, and then the fix.

### Services Cannot Connect to the Collector

**Symptom:** SDKs log `connection refused` or timeouts, and the Collector shows no incoming data.

**Likely causes:** the receiver listens on `localhost`, the Collector default, so only the same host or container can reach it; the SDK uses gRPC against port 4318 or HTTP against port 4317; the Collector is not running or failed validation.

**Check:** list what listens on the OTLP ports on the Collector host. An address of `127.0.0.1` means only local clients can connect:

```console
$ sudo ss -ltnp | grep -E ':4317|:4318'
```

**Fix:** set the receiver `endpoint` to the address senders use (in Kubernetes, `${env:MY_POD_IP}:4318`; in a container, `0.0.0.0:4318`), and set `OTEL_EXPORTER_OTLP_PROTOCOL` to match the port.

### A Trace Shows Up in Pieces

**Symptom:** each service's spans appear, but as separate traces, or child spans have no parent.

**Likely causes:** the services use different propagators; a proxy or message queue in between strips the `traceparent` header; a hand-written client does not inject context.

**Check:** compare `OTEL_PROPAGATORS` on both sides, then capture the outgoing request headers and look for `traceparent`.

**Fix:** align the propagator setting, configure the proxy to forward the header, or inject context in the client code.

### The Helm Install Fails

**Symptom:** `helm upgrade --install` fails before anything is created.

**Likely causes:** for the Collector chart, an error that names `mode` or `image.repository` means `values.yaml` does not set them; the chart has no default for either. For the Operator chart, an error that names `cert-manager.io/v1`, `Issuer` or `Certificate` means cert-manager is not installed and the chart still expects it.

**Check:** read the error text. For the Collector chart, confirm your values file sets `mode` and `image.repository` as shown in [On Kubernetes With Helm](#on-kubernetes-with-helm). For the Operator chart, check whether the cert-manager CRDs exist; a `NotFound` error means cert-manager is not installed:

```console
$ kubectl get crd certificates.cert-manager.io
```

**Fix:** set both Collector values and retry. For the Operator, install cert-manager first, or add `--set admissionWebhooks.certManager.enabled=false` for a lab.

### The Collector Will Not Start: Unknown Type

**Symptom:** `validate` or startup reports an unknown type for a receiver, processor, exporter or extension.

**Likely causes:** the distribution does not include the component (Core has no `file_storage`); the component was removed (`logging`) or renamed without an alias; the binary is older than the configuration.

**Check:** run `otelcol-contrib components` and `otelcol-contrib --version`, then search the changelog for the component name.

**Fix:** switch distribution, rename the component, or build a custom distribution with `ocb`.

### The Collector Container Exits With Permission Denied

**Symptom:** under Docker Compose, the container restarts in a loop, and its log reports `permission denied` on `/var/lib/otelcol/file_storage`.

**Likely causes:** the queue directory on the host is owned by root, and the image runs as user ID `10001`; a named volume was mounted at a path that does not exist in the image, so Docker created it owned by root.

**Check:** read the container log:

```console
$ docker compose logs otel-collector
```

**Fix:** create the host directory with `sudo install -d -o 10001 -g 10001 -m 0750 otel-queue` and bind-mount it, as [With Docker Compose](#with-docker-compose) shows.

### Spans Never Reach the Backend

**Symptom:** the receiver accepts data but the backend shows nothing.

**Likely causes:** the exporter speaks the wrong protocol for the port (gRPC to 4318 or HTTP to 4317); a TLS trust or hostname failure; a rejected token; a query time window that misses the data because of clock skew.

**Check:** read the Collector log for exporter errors, then read the failure counter:

```console
$ curl -s http://127.0.0.1:8888/metrics | grep otelcol_exporter_send_failed_spans
```

A rising failure count with HTTP 401 or 403 in the log is credentials. Connection or handshake errors are protocol, TLS or network.

**Fix:** correct the exporter type, CA file or token, then resend one synthetic span.

### Senders Get Refused Under Load

**Symptom:** SDKs log export failures, `otelcol_receiver_refused_spans` climbs, and the Collector log shows `data refused due to high memory usage`.

**Likely causes:** the `memory_limiter` is refusing data because the process is near its limit. The usual reason is a slow or unreachable backend, which makes everything upstream hold more data. Less often, the limit is too low for normal traffic.

**Check:** compare `otelcol_exporter_queue_size` with `otelcol_exporter_queue_capacity`. A queue near capacity means the exporter is backed up.

**Fix:** fix the backend first. Raise `limit_mib` only if the host has the memory, or add Collector replicas.

### The Log Says the Sending Queue Is Full

**Symptom:** log lines containing `sending queue is full`, and a rising `otelcol_exporter_enqueue_failed_spans`.

**Likely causes:** the backend is down or slower than the inflow, and the queue reached `queue_size`. Data arriving now is refused at the queue; it is lost unless the sender retries it successfully.

**Check:** compare `otelcol_exporter_queue_size` with `otelcol_exporter_queue_capacity`, and read the exporter errors for the backend's state. The enqueue-failure counter does not count permanently missing telemetry; measure final loss with identifiable test events, as [Test Outage Recovery](#test-outage-recovery) does.

**Fix:** fix the backend first. Then size the queue from [Size the Queue for a Long Outage](#size-the-queue-for-a-long-outage), or set `block_on_overflow: true` if you prefer to push back on senders instead of dropping data.

### Queued Data Disappears After a Restart

**Symptom:** the backlog is gone after the Collector restarts.

**Likely causes:** the queue is in memory because `sending_queue.storage` is not set; the `file_storage` directory is relative and the process started in a different directory; the directory sits on ephemeral container or pod storage; the queue was written by a version older than v0.130.0 and the new version starts it empty.

**Check:** look for `storage` under the exporter's `sending_queue`, and confirm the `file_storage` `directory` is an absolute path on durable storage.

**Fix:** set `storage`, use an absolute path, and in Kubernetes put the directory on a persistent volume.

### The Internal Metrics Endpoint Is Unreachable or Empty

**Symptom:** Prometheus cannot scrape port 8888, or expected metric names are missing.

**Likely causes:** the endpoint listens on `127.0.0.1` only; the configuration still uses the ignored `address` setting; queries use `_total` names the Collector does not publish by default.

**Check:** fetch the endpoint on the Collector host:

```console
$ curl -s http://127.0.0.1:8888/metrics
```

**Fix:** configure a `readers` block with the host you need, and match names without the `_total` suffix.

### Tail Sampling Keeps Partial Traces

**Symptom:** sampled traces are missing spans, or error traces are dropped.

**Likely causes:** spans of one trace are spread across several Collector instances; spans arrive after `decision_wait`; `num_traces` is too small and old traces are evicted before their decision.

**Check:** confirm how traffic reaches the sampling tier, and look for late spans in a slow test trace.

**Fix:** route by trace ID with the `load_balancing` exporter, raise `decision_wait` to cover your slowest traces, and size `num_traces` for traces per second times the wait.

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
| Contrib container user | user and group ID `10001` |

Commands:

| Task | Command |
| --- | --- |
| Install the Collector chart | `helm upgrade --install otel-collector open-telemetry/opentelemetry-collector --version 0.184.3 -n observability --create-namespace -f values.yaml` |
| Install the Operator chart without cert-manager | `helm upgrade --install otel-operator open-telemetry/opentelemetry-operator --version 0.131.0 -n opentelemetry-operator-system --create-namespace --set admissionWebhooks.certManager.enabled=false` |
| Start the Compose stack | `docker compose up -d` |
| Read Compose logs | `docker compose logs otel-collector` |
| Show version | `otelcol-contrib --version` |
| List compiled components | `otelcol-contrib components` |
| Validate a configuration | `otelcol-contrib validate --config=<file>` |
| Run in the foreground | `otelcol-contrib --config=<file>` |
| Read service logs | `sudo journalctl -u otelcol-contrib` |
| Show listening OTLP ports | `sudo ss -ltnp \| grep -E ':4317\|:4318'` |
| Read internal metrics | `curl -s http://127.0.0.1:8888/metrics` |
| Post a JSON span | `curl --fail-with-body -H 'Content-Type: application/json' --data-binary @span.json http://127.0.0.1:4318/v1/traces` |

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
- Receivers that remote senders use listen on a reachable address, not the `localhost` default.
- Exporter protocol matches the backend port.
- Tokens come from `${env:NAME}`, never literal YAML.
- Persistent queues use an absolute directory on durable storage.
- Alerts watch refusals, send failures, queue saturation and missing traffic.

## Sources

- [`opentelemetry-collector` on Artifact Hub](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-collector) and [`opentelemetry-operator` on Artifact Hub](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-operator): the official Helm charts, their required `mode` and `image` settings, and the pod IP receiver endpoints.
- [Operator chart README](https://github.com/open-telemetry/opentelemetry-helm-charts/blob/main/charts/opentelemetry-operator/README.md): webhook TLS certificate options, the cert-manager default and `autoGenerateCert`.
- [OpenTelemetry Operator for Kubernetes](https://opentelemetry.io/docs/platforms/kubernetes/operator/): the `OpenTelemetryCollector` and `Instrumentation` resources.
- [OpenTelemetry concepts: signals](https://opentelemetry.io/docs/concepts/signals/): traces, metrics, logs and their roles.
- [Specification status summary](https://opentelemetry.io/docs/specs/status/): stability of each signal, including profiles in development.
- [OTLP specification](https://opentelemetry.io/docs/specs/otlp/): ports 4317 and 4318, URL paths, JSON encoding, partial success and retryable status codes.
- [SDK environment variables](https://opentelemetry.io/docs/languages/sdk-configuration/general/) and [OTLP exporter variables](https://opentelemetry.io/docs/languages/sdk-configuration/otlp-exporter/): variable names, defaults, sampler and propagator values.
- [Context propagation](https://opentelemetry.io/docs/concepts/context-propagation/) and [W3C Trace Context](https://www.w3.org/TR/trace-context/): the `traceparent` header.
- [Collector distributions](https://opentelemetry.io/docs/collector/distributions/) and [Linux installation](https://opentelemetry.io/docs/collector/install/binary/linux/): distribution names, packages and service layout.
- [Collector releases](https://github.com/open-telemetry/opentelemetry-collector-releases/releases/tag/v0.166.0): version 0.166.0, assets, checksums and the Contrib package's systemd unit.
- [Contrib image Dockerfile](https://github.com/open-telemetry/opentelemetry-collector-releases/blob/v0.166.0/distributions/otelcol-contrib/Dockerfile): the `scratch` base image and user ID `10001`.
- [Collector configuration](https://opentelemetry.io/docs/collector/configuration/): pipeline structure, `${env:NAME}` expansion, `validate` and localhost defaults.
- [Collector security best practices](https://opentelemetry.io/docs/security/config-best-practices/): `localhost` default endpoints and binding to a pod IP address.
- [Exporter helper README](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.166.0/exporter/exporterhelper/README.md): sending queue, sizer, persistent queue, batching and retry defaults.
- [Collector batching migration](https://opentelemetry.io/blog/2026/collector-batching-migration/): `batch` processor deprecation timeline and replacements.
- [Collector core changelog](https://github.com/open-telemetry/opentelemetry-collector/blob/main/CHANGELOG.md) and [Contrib changelog](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/CHANGELOG.md): renames, `logging` removal, persistent queue format and TLS changes.
- [Memory limiter processor](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.166.0/processor/memorylimiterprocessor/README.md): placement first and spike limit guidance.
- [File storage extension](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.166.0/extension/storage/filestorage/README.md): directory default, `create_directory` and compaction.
- [Tail sampling processor](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.166.0/processor/tailsamplingprocessor/README.md) and [load balancing exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.166.0/exporter/loadbalancingexporter/README.md): defaults, policies and trace ID routing.
- [Collector internal telemetry](https://opentelemetry.io/docs/collector/internal-telemetry/): port 8888, `readers` configuration, metric names and suffix behavior.
- [Health check extension](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.166.0/extension/healthcheckextension/README.md) and [zPages extension](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.166.0/extension/zpagesextension/README.md): default endpoints and pages.
- [Handling sensitive data](https://opentelemetry.io/docs/security/handling-sensitive-data/): attribute and baggage hygiene.
