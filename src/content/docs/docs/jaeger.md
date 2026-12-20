---
title: "Jaeger Field Manual"
description: "Run Jaeger 2.x, the OpenTelemetry Collector based tracing backend, to store, search and read distributed traces, from a one container lab to a Helm deployment backed by Elasticsearch."
sidebar:
  label: "Jaeger"
  order: 106
---

Download the [Jaeger PDF](/field-manuals/jaeger.pdf) for offline use, the [EPUB](/field-manuals/epub/jaeger.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#jaeger-field-manual).

## About This Manual

This manual covers Jaeger as a tracing backend: the version 2 design built on the OpenTelemetry Collector, a lab instance, deployment with Helm or Docker Compose, storage backends, sampling, reading traces in the UI, and the operations work of upgrades, retention, security and disconnected sites. It does not cover instrumenting applications or the general Collector configuration model; [the OpenTelemetry Field Manual](/docs/opentelemetry/) owns both. [The Observability Field Manual](/docs/observability/) owns what to measure, and [the Grafana Field Manual](/docs/grafana/) owns dashboards. This manual assumes your services already send spans over OTLP (OpenTelemetry Protocol, the wire format OpenTelemetry SDKs and Collectors use to send telemetry).

The commands, ports, defaults and chart values were checked against the official Jaeger documentation, the `jaegertracing/jaeger` and `jaegertracing/helm-charts` repositories and Artifact Hub on 2026-12-09, for **Jaeger 2.23.0** (released 2026-11-05) and Helm chart **`jaegertracing/jaeger` 4.21.0**, which installs Jaeger 2.23.0 by default. Where to go first: to see Jaeger work in five minutes, read [Run a Minimal Lab Instance](#run-a-minimal-lab-instance); to install it in a cluster, read [Deploy Jaeger](#deploy-jaeger) and [Configure Storage](#configure-storage); if traces are missing, go to [Failure Modes and Fixes](#failure-modes-and-fixes). The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders with your own values.

## Purpose and Scope

A **trace** is the record of one request as it crosses every service that handled it. A **span** is one unit of work inside that trace: one HTTP call, one database query, or one function that matters. Each span carries a start time, a duration, the service and operation name, and a set of key and value tags. Spans link to each other by ID, so a trace is a tree of spans with one root. Every span in a trace carries the same **trace ID**, a 32-character hexadecimal value such as `4bf92f3577b34da6a3ce929d0e0e4736`.

Here is an example. A checkout request goes to a web frontend. The frontend calls an inventory service, which calls a pricing service, which calls a database. The frontend logs a 2 second response. The database logs a query that took 40 milliseconds. No single service log tells you where the other 1.96 seconds went, because no one service saw the whole request. A trace view shows the same request as one waterfall: frontend 2000 ms, inventory 1950 ms, pricing 1900 ms. Inside pricing, one span for a currency-conversion call takes 1850 ms, and every other span takes a few milliseconds. You find that slow span because every span from every service is stored together under the same trace ID.

Jaeger stores and retrieves those spans. It receives spans, writes them to a storage backend, and serves a query API and a web UI that read them back. Getting spans out of your services is a separate job: the OpenTelemetry SDKs and Collector do it, and [the OpenTelemetry Field Manual](/docs/opentelemetry/) covers them. This split tells you where to look when something breaks. A span that never arrives is usually an instrumentation or Collector problem. A span that arrived but does not appear in search is a Jaeger or storage problem.

Jaeger is a Graduated project of the Cloud Native Computing Foundation (CNCF, the foundation that hosts Kubernetes and Prometheus). It reached Graduated status on October 31, 2019, according to the CNCF project page.

### Jaeger 2 Architecture and the Move From Jaeger 1

If you learned Jaeger before 2024, read this section before you change a current installation. Jaeger version 1 shipped as several separate programs. A `jaeger-agent` sidecar on each host forwarded spans from the application to a central `jaeger-collector`. A separate `jaeger-query` service served the UI and API. An optional `jaeger-ingester` read spans from Kafka. Each program had its own flags and its own Jaeger-specific protocol.

Jaeger version 2 is one binary, also named `jaeger`, built on the OpenTelemetry Collector framework. That framework connects four kinds of components into named **pipelines**:

- **Receivers** accept data, for example OTLP over gRPC.
- **Processors** change data in flight, for example to batch or sample it.
- **Exporters** send data onward, for example to storage.
- **Extensions** add capabilities outside the data path, such as health checks or the query UI.

Jaeger adds three components to that framework. The `jaeger_storage` extension holds the storage backend drivers. The `jaeger_storage_exporter` writes spans from the pipeline to a backend that `jaeger_storage` defines. The `jaeger_query` extension serves the query API and the Jaeger UI from the same process. Because Jaeger v2 is a Collector distribution, it accepts OTLP directly. Jaeger spans and OpenTelemetry spans use the same data model, so there is no translation step. The figure shows how these parts connect inside one process.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/jaeger-light.svg" alt="How spans move through Jaeger 2. 1: an application instrumented with an OpenTelemetry SDK sends spans over OTLP, usually to an OpenTelemetry Collector in front of Jaeger. 2: the Collector forwards them to the otlp receiver in the jaeger process, on port 4317 for gRPC or 4318 for HTTP. 3: the traces pipeline hands the spans to the jaeger_storage_exporter. 4: the exporter writes them to the storage backend named primary_store, which the jaeger_storage extension defines. 5: you open the Jaeger UI in a browser on port 16686, served by the jaeger_query extension in the same process. 6: jaeger_query reads traces from the same primary_store backend. Only the storage backend keeps state." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/jaeger-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Spans enter through the otlp receiver and leave through the storage exporter, while the UI reads from the same named backend. Every red box runs in the one jaeger binary, and only the storage backend keeps state.</figcaption>
</figure>

The binary runs in different **roles**, chosen by its configuration:

- `collector`: receive spans and write them to storage.
- `query`: serve the API and UI.
- `ingester`: read spans from Kafka and write them to storage.
- `all-in-one`: collector and query in one process. Most labs and demos use this role.

The `agent` role still exists for compatibility, but the Jaeger documentation recommends a standard OpenTelemetry Collector in front of Jaeger instead, because you usually need one for metrics and logs anyway. The collector and query roles keep no state, so you can run several copies of each behind a load balancer. Only the storage backend holds state.

Jaeger v1 is no longer maintained. According to the CNCF article on the project's tenth year, v1 had its last release in December 2025 and was fully deprecated the following month. If you inherit a v1 deployment (separate `jaeger-agent`, `jaeger-collector` and `jaeger-query` processes configured with flags such as `--span-storage.type`), plan to replace it rather than extend it. Everything in this manual describes the v2 binary and its YAML configuration.

## Run a Minimal Lab Instance

Before you deploy anything, run the all-in-one container once to see Jaeger work end to end. You need only Docker.

Start the all-in-one container, publishing the UI port and the receiver ports. None of these ports require authentication, so each mapping binds to the host's loopback address; without a host address, Docker publishes on every host interface:

```console
$ docker run --rm --name jaeger -p 127.0.0.1:16686:16686 -p 127.0.0.1:4317:4317 -p 127.0.0.1:4318:4318 -p 127.0.0.1:5778:5778 -p 127.0.0.1:9411:9411 cr.jaegertracing.io/jaegertracing/jaeger:2.23.0
```

The ports are the UI and query API (16686), OTLP over gRPC (4317), OTLP over HTTP (4318), the remote sampling API (5778) and a Zipkin-compatible receiver (9411). The container also listens on 8888 for its own metrics and 13133 for its health check. This command does not publish those two; add `-p 127.0.0.1:8888:8888 -p 127.0.0.1:13133:13133` if you want to reach them from the host, as some checks in [Failure Modes and Fixes](#failure-modes-and-fixes) do.

With port 13133 published, this command asks the health check for its status:

```console
$ curl -s http://localhost:13133/status
```

A healthy instance returns a JSON object that contains `"healthy":true` and `"status":"StatusOK"`.

Open `http://localhost:16686` in a browser. The search page is empty because nothing has sent a span yet. An empty UI is a working Jaeger.

### Send a Test Span Without an Application

You can prove the whole path (receive, store, search) with one hand-written span. Save this OTLP span in JSON as `span.json`. The `NOW` markers stand for the current time, which the next command fills in, because the UI searches recent traces by default:

```json
{
  "resourceSpans": [{
    "resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "smoke-test"}}]},
    "scopeSpans": [{
      "spans": [{
        "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
        "spanId": "00f067aa0ba902b7",
        "name": "smoke-span",
        "kind": 1,
        "startTimeUnixNano": "NOW000000000",
        "endTimeUnixNano": "NOW250000000"
      }]
    }]
  }]
}
```

In a second terminal, replace `NOW` with the current time in seconds and send the span to the OTLP HTTP receiver:

```console
$ sed "s/NOW/$(date +%s)/g" span.json | curl -s -X POST http://localhost:4318/v1/traces -H 'Content-Type: application/json' --data @-
```

The receiver replies with this line when it accepts every span:

```text
{"partialSuccess":{}}
```

Open `http://localhost:16686/trace/4bf92f3577b34da6a3ce929d0e0e4736` to see the trace, or pick `smoke-test` in the **Service** list on the search page and select **Find Traces**.

For a real application, point its OpenTelemetry SDK exporter at `localhost:4317` (gRPC) or `localhost:4318` (HTTP) and send a request through it. Its trace appears on the search page within a few seconds. [The OpenTelemetry Field Manual](/docs/opentelemetry/) covers instrumenting an application.

This all-in-one process keeps spans in memory only. When the container stops, every trace is gone. That is fine for a five-minute check and wrong for anything you want to keep. Stop the container before you continue:

```console
$ docker stop jaeger
```

## Deploy Jaeger

The lab instance proves Jaeger works; this section installs it so it keeps running. Jaeger runs as a container on a single host or as a workload in Kubernetes, so both Helm and Docker Compose apply. The project ships an official Helm chart and no separate manifest bundle, so for plain manifests you render the chart instead of writing your own.

The chart deploys the v2 design by default, but its README marks it as experimental: it is under active development, has no stability guarantees, and can make breaking changes in a minor version. Pin the chart version, read the changes before every upgrade, and check that your values file still applies after each one.

### On Kubernetes With Helm

Choose Helm when Jaeger runs in a cluster you already manage with Helm, and especially when Jaeger writes to a real storage backend such as Elasticsearch or OpenSearch instead of memory. The official chart is [`jaegertracing/jaeger` on Artifact Hub](https://artifacthub.io/packages/helm/jaegertracing/jaeger). [The Helm Field Manual](/docs/helm/) covers Helm itself.

Add the chart repository:

```console
$ helm repo add jaegertracing https://jaegertracing.github.io/helm-charts
```

Fetch the current index:

```console
$ helm repo update
```

Save the settings you change in `values.yaml`. This file pins the image tag separately from the chart default and sets the full Jaeger configuration under `userconfig`, in the Collector format that Jaeger v2 reads. [Configure Storage](#configure-storage) explains the storage keys.

```yaml
# values.yaml
jaeger:
  image:
    tag: "2.23.0"           # pin the app version; do not rely on the chart default
  replicas: 1

userconfig:
  service:
    extensions: [jaeger_storage, jaeger_query, healthcheckv2]
    pipelines:
      traces:
        receivers: [otlp]
        exporters: [jaeger_storage_exporter]
  extensions:
    healthcheckv2:
      use_v2: true
      http:
        endpoint: 0.0.0.0:13133
    jaeger_query:
      storage:
        traces: primary_store
    jaeger_storage:
      backends:
        primary_store:
          elasticsearch:
            server_urls: ["http://elasticsearch.<namespace>.svc:9200"]
  receivers:
    otlp:
      protocols:
        grpc:
          endpoint: 0.0.0.0:4317
        http:
          endpoint: 0.0.0.0:4318
  exporters:
    jaeger_storage_exporter:
      trace_storage: primary_store
```

Install chart version 4.21.0 into a dedicated namespace:

```console
$ helm upgrade --install jaeger jaegertracing/jaeger --version 4.21.0 --namespace observability --create-namespace -f values.yaml
```

Confirm the pod is running:

```console
$ kubectl -n observability get pods -l app.kubernetes.io/name=jaeger
```

The pod shows `Running` with all containers ready. If it does not, see [The Jaeger Pod Is Not Running After the Helm Install](#the-jaeger-pod-is-not-running-after-the-helm-install).

Forward the UI port to your workstation to check that the UI loads and reaches storage. This avoids exposing the UI before you decide on ingress and authentication:

```console
$ kubectl -n observability port-forward svc/jaeger 16686:16686
```

### On Kubernetes With Manifests

The chart already generates the Deployment, Service, ServiceAccount and ConfigMap that hand-written manifests would contain. If your delivery pipeline applies plain YAML instead of running Helm, render the chart to a static file and commit or apply that file:

```console
$ helm template jaeger jaegertracing/jaeger --version 4.21.0 --namespace observability -f values.yaml > jaeger-manifests.yaml
```

### With Docker Compose

On a single host, run the same all-in-one image from a `compose.yaml` file. Compose adds a health check and a restart policy that a bare `docker run` lacks:

```yaml
# compose.yaml
services:
  jaeger:
    image: cr.jaegertracing.io/jaegertracing/jaeger:2.23.0
    ports:
      - "127.0.0.1:16686:16686"
      - "127.0.0.1:4317:4317"
      - "127.0.0.1:4318:4318"
      - "127.0.0.1:5778:5778"
      - "127.0.0.1:9411:9411"
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:16686/"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped
```

Every port binds to loopback, so only processes on this host can reach Jaeger. To accept spans from other hosts, publish the OTLP ports on a specific interface address inside your telemetry network boundary, and keep the UI behind a proxy that adds TLS and authentication, as [Secure Jaeger](#secure-jaeger) describes.

This file has no volume. The all-in-one default storage is memory, so a volume would not keep traces across a restart. Use this file for a lab, a demo or a short-lived environment. When traces must survive a restart, configure a real backend as [Configure Storage](#configure-storage) describes.

Start the service in the background:

```console
$ docker compose up -d
```

Confirm the container reports `healthy` in the status column:

```console
$ docker compose ps
```

Confirm the UI answers:

```console
$ curl --fail http://localhost:16686/
```

All three paths are a lab starting point. For a deployment you depend on, do four more things:

- Replace the in-memory default with a real backend, as [Configure Storage](#configure-storage) describes.
- Run more than one replica of the collector and query roles behind their Service.
- Put TLS in front of the OTLP receivers and the UI, as [the TLS Certificates Field Manual](/docs/tls_certificates/) covers.
- Keep storage credentials out of plain values files, as [Secure Jaeger](#secure-jaeger) describes.

## Configure Storage

Jaeger writes every span to a storage backend. Your choice decides how much data you can keep, how fast search returns, and what you must operate.

- **Memory** is the all-in-one default. Nothing is written to disk, and every span is gone on restart. The all-in-one configuration caps it at 100,000 traces with the `max_traces` setting. Use it for a lab only.
- **Badger** is an embedded key-value store that writes to the local disk of the one process that runs it. Traces survive a restart, and you run no separate database. It fits a single-node edge site that must keep recent traces. It does not scale past one node.
- **Elasticsearch**, **OpenSearch** and **Cassandra** are the primary distributed backends in the Jaeger documentation. Use one of them when you run more than one Jaeger instance or keep more data than one disk holds. For new large deployments, the documentation recommends OpenSearch over Cassandra.
- **ClickHouse** support is marked experimental. Test it as you would any experimental dependency before you rely on it.
- **Kafka** is not storage. It sits between the collector role and the ingester role as a durable buffer. When storage is down, spans wait in Kafka instead of being dropped. The cost is running a Kafka cluster; [the Kafka Field Manual](/docs/kafka/) covers that.

Every backend is configured the same way in v2. You define it as a named entry in the `backends` map of the `jaeger_storage` extension. The `jaeger_storage_exporter` writes to it by name, and the `jaeger_query` extension reads from it by name. The `values.yaml` in [Deploy Jaeger](#deploy-jaeger) does this for Elasticsearch with the name `primary_store`. To switch backends, you change the contents of that one entry; the pipeline stays the same.

Jaeger also supports **archive storage**: a second backend with a much longer retention, even unlimited. Jaeger never archives a trace automatically. You save a trace to the archive from the trace page in the UI, and you find it again by its trace ID, not by search. To turn this on, define a second entry in `backends`, name it under `jaeger_query.storage.traces_archive`, and set `archiveEnabled` to `true` in the UI configuration so the archive button appears. The archive backend can be a different type from the primary one.

If no built-in driver fits, Jaeger offers a gRPC-based Remote Storage API. A backend runs as its own gRPC server outside the Jaeger process, and Jaeger connects to it with the `grpc` storage type. A community-maintained PostgreSQL backend uses this interface. Treat a remote storage server as its own dependency, with its own upgrades separate from Jaeger releases.

## Configure Sampling

Storage costs grow with every span you keep, so most deployments keep only some traces. **Sampling** is the decision about which traces to keep. Two different components can make that decision, and knowing which one did tells you where to look when sampling behaves in a way you do not expect.

**Head-based sampling** decides when a trace starts, usually inside the OpenTelemetry SDK in the application, before most of the trace exists. This is standard SDK behavior, and [the OpenTelemetry Field Manual](/docs/opentelemetry/) covers it. Jaeger adds one head-based feature of its own: the `remote_sampling` extension serves sampling strategies on port 5778 to SDKs that support the Jaeger remote sampling protocol. With it, every service fetches one central sampling setting instead of hardcoding its own. The extension builds strategies in one of two ways:

- From a **static file** that Jaeger reloads when the file changes.
- In **adaptive** mode, which recalculates each service's sampling probability from observed traffic to reach a target number of traces per second. Adaptive mode needs a `sampling_store` backend to record what it has seen.

A strategy uses one of two sampler types. A **probabilistic** sampler keeps a fixed percentage of traces, chosen at random. A **rate limiting** sampler keeps at most a fixed number of traces per second, whatever the traffic.

**Tail-based sampling** evaluates the spans collected by a decision deadline, so its policies can act on observed errors or latency, which a head decision cannot know. Jaeger does not implement tail sampling itself. It uses the OpenTelemetry Collector tail sampling processor, which you add to Jaeger's own pipeline or run in a separate Collector in front of Jaeger. That processor buffers spans in memory and decides when its decision timer expires, so every span of one trace must reach the same Collector instance. Size the buffer, and choose the decision wait for your expected trace duration and delivery delay. Tail sampling cannot recover spans already dropped upstream, and late spans or memory eviction mean it cannot guarantee that every slow or failed trace is kept. [The OpenTelemetry Field Manual](/docs/opentelemetry/) covers that routing and the memory sizing. Do not add a tail sampling processor to several Jaeger collectors until traces are routed consistently.

To find which component made a decision, ask when it happened. A decision at the start of the trace came from the SDK, possibly using a strategy from Jaeger's `remote_sampling` extension. A decision made later, from buffered spans, came from a tail sampling processor, wherever you run it.

## Search and Read Traces in the UI

After Jaeger stores the sampled spans, you read them in the Jaeger UI. The UI is not a separate install. The `jaeger_query` extension serves it from the same binary on port 16686, and serves the query API over gRPC on port 16685. You use three views, usually in this order.

The **search page** finds traces. Pick a **Service**, and optionally an **Operation**. The **Tags** field takes `key=value` pairs separated by spaces, for example `error=true http.response.status_code=500`. **Min Duration** and **Max Duration** take values such as `100ms` or `1.5s`. **Lookback** sets the time window and defaults to the last hour, so older traces need a longer window. If you already have a trace ID, for example from a log line, paste it into the trace ID lookup box at the top of the page and skip the search. An empty result also tells you something: either no matching trace was sampled and stored, or your filter does not match the stored data.

The **trace page** shows one trace as a waterfall. Each span is a horizontal bar sized to its duration and nested under its parent, so the slowest branch has the longest bars. The page also highlights the **critical path**: the chain of spans that together make up the total duration of the trace. Follow the critical path to find the span that made the request slow, rather than every span that happened to run at the same time.

The **dependencies view** draws a graph of which services call which. It stops drawing when the number of services exceeds a configurable limit, which defaults to 200 (`dependencies.dagMaxNumServices` in the UI configuration).

Where the graph data comes from depends on the storage backend. The memory and Badger backends compute the links from stored traces when you open the view. Elasticsearch, OpenSearch and Cassandra need a separate job that reads stored traces and writes the service-to-service links the graph displays; the Jaeger project's `spark-dependencies` job is the reference implementation. In every case the graph needs traces whose spans cross services with intact parent links, inside the time window you select.

If your team already uses Grafana, you can use both. Grafana includes a Jaeger data source that searches and shows Jaeger traces in Grafana and links a log line to its trace. Point the data source at the same port 16686 endpoint the Jaeger UI uses. [The Grafana Field Manual](/docs/grafana/) covers data sources.

## Upgrade Jaeger

With Jaeger running and in use, upgrades are the most frequent operations task. The collector and query roles keep no state, so an upgrade rolls out a new image; it does not migrate data. Read the release notes for every version you cross. Jaeger v2 still makes breaking changes in minor releases, including changes to configuration keys and storage behavior, so compare the notes against your `userconfig` on every upgrade.

When you run separate roles, the Jaeger deployment guide gives this order for breaking changes: upgrade `query` first, then `ingester` if you use Kafka, then `collector` last. The order starts at the end of the pipeline, so each component that receives data already runs the newer version and understands any protocol change. Confirm each role works before you start the next.

On Kubernetes, change the chart version on purpose. The `--version 4.21.0` flag in the install command stops `helm upgrade` from picking up a newer chart by itself. Before you apply a new chart version, render it to a file:

```console
$ helm template jaeger jaegertracing/jaeger --version <new-chart-version> --namespace observability -f values.yaml > jaeger-manifests-new.yaml
```

Compare the new file with the file from the current version:

```console
$ diff jaeger-manifests.yaml jaeger-manifests-new.yaml
```

Confirm that only the changes you expect appear, then run `helm upgrade --install` with the new `--version`.

## Back Up and Retain Trace Data

Jaeger itself holds no state to back up. All state lives in the storage backend, and that backend's own backup procedure applies. For Elasticsearch or OpenSearch, take snapshots of the indices Jaeger writes. For Cassandra, use your cluster's keyspace backup and restore procedure.

For Elasticsearch and OpenSearch, Jaeger adds two index jobs that the Helm chart can run on a schedule. The index cleaner deletes indices older than your retention window. The rollover job creates the next time-based index. Set the retention window to how far back you need to investigate an incident. Then confirm the jobs run on schedule, not only that they are configured. A cleaner that stops running fills the disk, and one that runs with the wrong window deletes traces you expected to keep.

For a single-node Badger deployment, back up its data directory as you would any application's local disk state. Restore it onto a new instance before you need it, to prove the backup works. [The Backup and Recovery Field Manual](/docs/backup_recovery/) covers scheduling, retention and restore testing for any backend.

## Secure Jaeger

The `jaeger` binary does not add authentication to the OTLP receivers or the query API. Any client that reaches those ports can send spans or read every trace. Place the OTLP ports inside the same network boundary as your other internal telemetry traffic. Put a reverse proxy or a service mesh in front of the UI and query API to add TLS and authentication, and do not expose either port directly. [The TLS Certificates Field Manual](/docs/tls_certificates/) covers issuing and rotating the certificates.

Storage credentials are secrets, not configuration. If your backend entry in `jaeger_storage` needs a username and password, for example for Elasticsearch or OpenSearch, do not commit them in a values file. Inject them with your cluster's secret mechanism, as [the Secrets Field Manual](/docs/secrets/) describes.

Spans can also carry sensitive data. A span tag that holds a customer email address, an API key or a full request body is stored and searchable like any other tag. Jaeger stores whatever it receives. What goes into a span tag is an instrumentation decision, and [the OpenTelemetry Field Manual](/docs/opentelemetry/) covers how to control it.

## Run Disconnected

Some sites lose their network link to a central Jaeger backend for hours or days. If you plan for this, the site keeps tracing while it is cut off. Run a local Jaeger at the site, either all-in-one or a collector and query pair, with its own storage. Instrumentation then exports over OTLP to a server it can reach, instead of queueing against a link that is down. A Badger-backed local instance fits this case: it is one process, writes to local disk, and needs no database.

Decide in advance whether the site's traces must reach a central Jaeger at all, or whether local troubleshooting at the site is the real requirement. Jaeger cannot merge two separately stored sets of traces. If you need central visibility, run an OpenTelemetry Collector at the site to buffer spans and forward them when the link returns. The export from the site Collector to the central Jaeger is an ordinary OTLP export, so [the OpenTelemetry Field Manual](/docs/opentelemetry/) guidance on exporter outages and queue sizing applies directly.

## Failure Modes and Fixes

Each entry below starts from what you see, lists the likely causes from most to least common, gives a command that tells the causes apart, and gives the fix. For general Kubernetes triage, see [the Platform Triage Field Manual](/docs/platform_triage/).

### No Traces Appear in the UI

Symptom: the search page loads, but a service you know is handling traffic does not appear in the **Service** list, or every search returns nothing.

Likely causes, in order:

1. The application is not exporting: wrong OTLP endpoint, exporter disabled, or the SDK never started.
2. The spans reach a different Jaeger or Collector instance from the one you query.
3. The spans arrive, but are sampled out, filtered, stuck in the exporter queue, or fail to write to storage.

Check whether this instance receives spans by reading its internal metrics on port 8888. In the lab, start the container with `-p 127.0.0.1:8888:8888`; on Kubernetes, forward port 8888 from the pod first.

```console
$ curl -s http://localhost:8888/metrics | grep otelcol_receiver_accepted_spans
```

The counter appears only after the first span arrives. A missing or zero counter for the `otlp` receiver means no spans reached this instance; fix the application's OTLP endpoint before you change Jaeger. A missing counter can also mean metrics are not configured as you expect, or you are reading a different instance or receiver. A counter that grows confirms only that this receiver accepted spans, not that storage kept them. Send a span with a known trace ID, then follow it through the processors and the storage exporter's counters: `otelcol_exporter_sent_spans`, `otelcol_exporter_send_failed_spans` and `otelcol_exporter_queue_size`. Check that the UI queries the same backend and that the time window and filters match. When the exporter reports failures, read the Jaeger log for storage errors, as [Jaeger Exits or Restarts at Startup](#jaeger-exits-or-restarts-at-startup) shows. To prove the receiver path without the application, send the test span from [Send a Test Span Without an Application](#send-a-test-span-without-an-application).

### Traces Disappear After a Restart

Symptom: traces were in the UI, and after Jaeger restarted, they are gone.

Cause: Jaeger uses the in-memory default store. The all-in-one image without a `--config` flag always uses memory, and so does any configuration whose backend entry is `memory`. Check the start of the log:

```console
$ docker logs jaeger 2>&1 | head -5
```

The line `No '--config' flags detected, using default All-in-One configuration with memory storage.` confirms it. Fix it by configuring Badger or a distributed backend, as [Configure Storage](#configure-storage) describes. Traces lost from memory cannot be recovered.

### Jaeger Exits or Restarts at Startup

Symptom: the container exits right after it starts, or the pod shows `CrashLoopBackOff`.

Likely causes, in order:

1. A configuration error: a misspelled key, a wrong indent, or a component listed in `service.pipelines` but not defined.
2. A key that a newer Jaeger version renamed or removed, after an upgrade.
3. A storage backend that rejects the connection, for example because of wrong credentials or TLS settings.

Read the log of the last failed start on Kubernetes:

```console
$ kubectl -n observability logs -l app.kubernetes.io/name=jaeger --previous --tail=50
```

A configuration error names the key it cannot read, for example `'elasticsearch' has invalid keys: serverurls`. Correct that key in `userconfig`, using the release notes if the key changed in an upgrade.

When the storage backend is unreachable, Jaeger does not exit at once. The log stops at `Initializing storage 'primary_store'`, the UI does not answer, and the process looks `Running` until the connection attempt fails, which can take minutes. Then Jaeger exits with an error such as `failed to initialize storage 'primary_store': failed to create Elasticsearch data client`, followed by the network error. Check the backend address, credentials and TLS settings in the backend entry, and check that the Jaeger pod can reach the backend over the network.

### The Application's Exporter Reports Errors

Symptom: the application's OTLP exporter logs send errors or timeouts, and its spans never appear.

Likely causes, in order:

1. Protocol mismatch: the application sends OTLP over HTTP to the gRPC port 4317, or gRPC to the HTTP port 4318.
2. TLS mismatch: the application uses TLS and the receiver does not, or the other way around.
3. A payload larger than the receiver's configured limit.

Compare the application's exporter protocol and endpoint with `receivers.otlp.protocols` in your Jaeger configuration. Then test each port. This command posts an empty OTLP payload to the HTTP port:

```console
$ curl -s -X POST http://localhost:4318/v1/traces -H 'Content-Type: application/json' -d '{}'
```

A reply of `{"partialSuccess":{}}` means an OTLP HTTP receiver answers on 4318 without TLS. This command checks the gRPC port with `grpcurl`:

```console
$ grpcurl -plaintext localhost:4317 list
```

The expected result is an error:

```text
Failed to list services: server does not support the reflection API
```

That error means a gRPC server answered on 4317 without TLS. The server does not offer the optional service listing, which is why the command reports an error. A connection timeout or refusal instead means nothing listens there, or it expects TLS. Match the application's exporter protocol, port and TLS setting to the receiver.

### A Service Is Missing From a Trace

Symptom: a trace appears in the UI, but one service you expected is not in the waterfall, as if it was never called.

Likely causes, in order:

1. The service does not pass trace context (the incoming trace ID and span ID) to its outgoing calls, so its spans start a new trace.
2. The service samples its own spans out, separately from the rest of the trace.
3. The service sends its spans to a different Jaeger instance or storage backend.

Compare the trace ID in the UI address with the trace ID that the missing service logs for the same request. A missing or different trace ID on that service means context propagation is broken. That is an instrumentation fix, covered in [the OpenTelemetry Field Manual](/docs/opentelemetry/), not a Jaeger storage problem. If the trace IDs match, search for the trace ID on the other Jaeger instances the service might send to.

### Old Traces Are Missing From Search

Symptom: recent traces appear, but traces from yesterday or last week do not.

Likely causes, in order:

1. The search **Lookback** is still at its default of the last hour.
2. The index cleaner deleted those indices because they are older than the retention window.
3. The trace was never stored, because it was sampled out.

Set **Lookback** to a longer window and search again, or open the trace directly by its trace ID. If it is still missing, check the retention window the index cleaner job uses, as [Back Up and Retain Trace Data](#back-up-and-retain-trace-data) describes. Deleted indices come back only from a storage snapshot. For traces you must keep longer than the retention window, save them to [archive storage](#configure-storage).

### The Dependency Graph Is Empty

Symptom: search and the trace waterfall work, but the dependencies view shows no graph.

Likely causes, in order:

1. The selected time window holds no cross-service trace. Widen the window, then open one trace you expect to span two services and confirm its child spans carry the parent from the other service.
2. On Elasticsearch, OpenSearch or Cassandra, the dependency job is not running or has not written output for that window. Check whether `spark-dependencies` or an equivalent is scheduled and has finished successfully against your storage backend, then schedule it, or accept an empty view if you decide not to run it. The memory and Badger backends compute the links on request and need no job.
3. The dependency query itself fails. Read the Jaeger log for errors when you open the view.

An empty graph alone does not show that storage is healthy or unhealthy.

### The Jaeger Pod Is Not Running After the Helm Install

Symptom: `helm upgrade --install` succeeds, but `kubectl -n observability get pods -l app.kubernetes.io/name=jaeger` does not show the pod as `Running` and ready.

The `STATUS` column tells the causes apart:

- `Pending`: no node has enough free CPU or memory for the pod's resource requests, or a volume claim is not bound.
- `ErrImagePull` or `ImagePullBackOff`: the pinned image tag does not exist, or the node cannot reach the registry.
- `CrashLoopBackOff`: the container starts and exits, usually because of an error in `userconfig`. Helm renders the ConfigMap even when the Jaeger configuration inside it is wrong. See [Jaeger Exits or Restarts at Startup](#jaeger-exits-or-restarts-at-startup).

Read the pod's scheduling and startup events:

```console
$ kubectl -n observability describe pod -l app.kubernetes.io/name=jaeger
```

The `Events` section at the end names the reason. Lower the resource requests or add capacity, fix the image tag or registry access, or correct the `userconfig` YAML. [The Platform Triage Field Manual](/docs/platform_triage/#tell-pending-pods-from-crashing-pods) explains these pod states in more depth.

## Choosing Jaeger

Jaeger and Grafana Tempo solve the same problem, and both accept OTLP directly, so the choice depends mostly on what you already operate. Tempo is designed to work with the rest of the Grafana stack (Mimir for metrics, Loki for logs) and usually stores traces in object storage. Jaeger stores traces mainly in Elasticsearch, OpenSearch or Cassandra, and ships its own UI instead of relying on Grafana. If your team already runs Elasticsearch or OpenSearch, Jaeger adds trace search with little new infrastructure. If your team already runs Grafana and object storage, Tempo fits the same way.

A vendor-hosted tracing service removes the storage and upgrade work this manual covers. In exchange, you send span data, which can include request content in tags, to a third party, and you pay per span or per host, so cost grows with traffic. Self-hosting Jaeger keeps the data inside your own infrastructure, and its cost follows the storage and compute you size yourself. Decide based on what you already operate and what data you may send outside your network.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `docker run ... cr.jaegertracing.io/jaegertracing/jaeger:2.23.0` | Run the all-in-one lab instance |
| `sed "s/NOW/$(date +%s)/g" span.json \| curl -s -X POST http://localhost:4318/v1/traces -H 'Content-Type: application/json' --data @-` | Send the test span over OTLP HTTP |
| `helm repo add jaegertracing https://jaegertracing.github.io/helm-charts` | Add the official chart repository |
| `helm upgrade --install jaeger jaegertracing/jaeger --version 4.21.0 --namespace <namespace> -f values.yaml` | Install or upgrade the chart |
| `helm template jaeger jaegertracing/jaeger --version 4.21.0 --namespace <namespace> -f values.yaml` | Render manifests without installing |
| `kubectl -n <namespace> get pods -l app.kubernetes.io/name=jaeger` | Check pod status |
| `kubectl -n <namespace> logs -l app.kubernetes.io/name=jaeger --previous --tail=50` | Read the log of the last failed start |
| `docker compose up -d` | Start the Compose lab instance |
| `curl --fail http://localhost:16686/` | Confirm the UI answers |
| `curl -s http://localhost:13133/status` | Confirm the health check reports healthy |
| `curl -s http://localhost:8888/metrics \| grep otelcol_receiver_accepted_spans` | Confirm the receiver accepted spans |

| Port | Purpose |
| --- | --- |
| 16686 | Query UI and HTTP API |
| 16685 | Query gRPC API |
| 4317 | OTLP gRPC receiver |
| 4318 | OTLP HTTP receiver |
| 5778 | Remote sampling HTTP API |
| 9411 | Zipkin-compatible receiver |
| 8888 | Internal Prometheus-format metrics |
| 13133 | Health check (`healthcheckv2` extension) |

| Storage Backend | Fits |
| --- | --- |
| Memory | Lab or demo only; gone on restart |
| Badger | Single node, local disk, no extra service to run |
| Elasticsearch or OpenSearch | Primary distributed backend; OpenSearch recommended over Cassandra for new large deployments |
| Cassandra | Primary distributed backend; more to operate than OpenSearch for most teams |
| ClickHouse | Experimental; test before relying on it |
| Kafka | Not storage; a durable buffer between the collector and ingester roles |

## Sources

- [Jaeger architecture](https://www.jaegertracing.io/docs/latest/architecture/): the v2 single-binary design, roles, and how `jaeger_storage`, `jaeger_storage_exporter` and `jaeger_query` plug into the OpenTelemetry Collector framework.
- [Jaeger getting started](https://www.jaegertracing.io/docs/latest/getting-started/): the all-in-one image name, tag and ports, and the `docker run` command this manual uses.
- [Jaeger storage](https://www.jaegertracing.io/docs/latest/storage/): the current list of storage backends, which are primary or experimental, archive storage, and the Remote Storage API.
- [Jaeger sampling](https://www.jaegertracing.io/docs/latest/sampling/): head-based and tail-based sampling, the `remote_sampling` extension, and the tail sampling processor.
- [Jaeger deployment](https://www.jaegertracing.io/docs/latest/deployment/): deployment roles, ports, the upgrade order for breaking changes, and the dependency graph's external aggregation requirement.
- [Jaeger frontend UI](https://www.jaegertracing.io/docs/latest/frontend-ui/): the search page, trace page, critical path highlighting and the dependencies view limit.
- [Jaeger APIs](https://www.jaegertracing.io/docs/latest/apis/): what each receiver port serves.
- [Jaeger on Kubernetes](https://www.jaegertracing.io/docs/latest/kubernetes/): the pointer to the current Helm chart and the OpenTelemetry Operator as the two supported Kubernetes paths.
- [`jaegertracing/jaeger` Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/jaegertracing/jaeger): the current chart and app version this manual pins.
- [`jaegertracing/helm-charts` repository](https://github.com/jaegertracing/helm-charts/tree/main/charts/jaeger): the chart's source, its README's experimental status warning, and `values.yaml`.
- [Jaeger GitHub releases](https://github.com/jaegertracing/jaeger/releases): the v2.23.0 release this manual was written against.
- [CNCF Jaeger project page](https://www.cncf.io/projects/jaeger/): the Graduated maturity level and its October 31, 2019 date.
- [CNCF, "Jaeger at 10"](https://www.cncf.io/blog/2025/09/01/jaeger-at-10-forged-in-community-reborn-in-opentelemetry/): the v1 deprecation timeline, last release in December 2025 and full deprecation the following month.
- [Grafana Jaeger data source](https://grafana.com/docs/grafana/latest/datasources/jaeger/): confirmation that Grafana ships a built-in Jaeger data source.
