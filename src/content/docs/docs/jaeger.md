---
title: "Jaeger Field Manual"
description: "Run Jaeger 2.x, the OpenTelemetry Collector based tracing backend, to store, search and read distributed traces, from a one container lab to a Helm deployment backed by Elasticsearch."
sidebar:
  label: "Jaeger"
  order: 87
---

Download the [Jaeger PDF](/field-manuals/jaeger.pdf) for offline use, the [EPUB](/field-manuals/epub/jaeger.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#jaeger-field-manual).

## About This Manual

This manual covers Jaeger as a tracing backend: the version 2 architecture built on the OpenTelemetry Collector, running a lab instance, deploying it with Helm or Docker Compose, choosing a storage backend, understanding who owns sampling decisions today, and reading traces in the Jaeger UI. It covers operations you will actually do: upgrades, retention and backup for stateful storage, securing the deployment, and running it at a disconnected site. It leaves out instrumenting your own applications and the general configuration model of the OpenTelemetry Collector (receivers, processors, exporters and pipelines); the [OpenTelemetry Field Manual](/docs/opentelemetry/) owns both, and Jaeger v2 is itself one configuration of that Collector. It also leaves out building dashboards and alerts on top of trace data; the [Observability Field Manual](/docs/observability/) owns the general practice of what to measure, and the [Grafana Field Manual](/docs/grafana/) owns dashboards and data sources. Read the OpenTelemetry manual first if you have not instrumented a service yet; this manual assumes spans are already arriving over OTLP (OpenTelemetry Protocol, the wire format OpenTelemetry SDKs and Collectors use to send telemetry).

Every command, port, default and chart value in this manual was checked against the official Jaeger documentation, the `jaegertracing/jaeger` GitHub repository, the `jaegertracing/helm-charts` repository and Artifact Hub on 2026-12-09. It was written against **Jaeger 2.23.0**, released on 2026-11-05 according to its GitHub release page, and the official Helm chart **`jaegertracing/jaeger` version 4.21.0** (which pins Jaeger app version 2.23.0 as its default). Jaeger has held **Graduated** status in the Cloud Native Computing Foundation (CNCF, the foundation that hosts Kubernetes, Prometheus and this project) since October 31, 2019, confirmed against the CNCF's own project page. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders with your own values.

## What It Is

A **trace** is the record of one request as it crosses every service that handled it. A **span** is one unit of work inside that trace: one HTTP call, one database query, one function that matters. Each span carries a start time, a duration, the service and operation name, and a set of key and value tags. Spans link to each other by ID, so a trace is really a tree of spans with one root.

Say a checkout request hits a web frontend, which calls an inventory service, which calls a pricing service, which calls a database. Your logs tell you the frontend logged a 2 second response and the database logged a query that took 40 milliseconds. Nothing in any single service's log tells you where the other 1.96 seconds went, because no one service saw the whole request. Grepping four log files by request ID and lining up timestamps by hand works for one request, once. A trace view shows the same request as a single waterfall: frontend 2000ms, inventory 1950ms, pricing 1900ms, and inside pricing, one span for a currency-conversion call sitting at 1850ms while everything else is single-digit milliseconds. The slow span is the one thing you could not have found by reading logs in order; it is only visible because every span from every service is stored together, keyed by the same trace.

That storage and retrieval is Jaeger's job. Getting the spans out of your services in the first place, deciding what to tag them with, and keeping the exporter from falling over during a backend outage are instrumentation concerns, and they belong to the OpenTelemetry SDKs and Collector that the [OpenTelemetry Field Manual](/docs/opentelemetry/) covers. Jaeger receives spans, writes them to a storage backend, and serves the search and query API and UI that read them back. The split matters when something breaks: a missing span is usually an instrumentation or Collector pipeline problem, while a span that arrived but will not search or display is a Jaeger problem.

### What Changed Since Jaeger 1

If you learned Jaeger before 2024, update your mental model before you touch a current installation. Jaeger version 1 shipped as several independent programs: a `jaeger-agent` sidecar on each host that forwarded spans from the application to a central `jaeger-collector`, a separate `jaeger-query` service that served the UI and API, and an optional `jaeger-ingester` that read from Kafka. Each spoke a Jaeger-specific protocol and needed its own configuration format.

Jaeger version 2 is a single binary, confusingly also just called `jaeger`, built directly on top of the OpenTelemetry Collector framework (the same Go program model that the OpenTelemetry Collector itself uses, of **receivers** that accept data, **processors** that transform it in flight, **exporters** that send it onward, and **extensions** that add capabilities like health checks or storage access, wired together into named **pipelines**). Jaeger's own pieces plug into that framework as a `jaeger_storage` extension (a hub for storage backend drivers), a `jaeger_storage_exporter` (the pipeline exporter that writes spans to whichever backend the extension configured), and a `jaeger_query` extension (the query API and the Jaeger UI, served from the same process). Because it is an OpenTelemetry Collector distribution, the binary accepts OTLP natively on its receivers; there is no translation step from an OpenTelemetry wire format into a Jaeger-specific one, because Jaeger spans and OpenTelemetry spans are now the same data model.

The one binary runs in different **roles** depending on its configuration: `collector` (receive and write to storage), `query` (serve the API and UI), `ingester` (read from Kafka and write to storage), and `all-in-one` (collector and query together in one process, the shape most lab and demo deployments use). The `agent` role still exists for compatibility, but the project's own documentation recommends using a standard OpenTelemetry Collector in front of Jaeger instead, since you will likely need it anyway to handle metrics and logs alongside traces. Collector and query roles are stateless, so you run as many of each as you need behind a load balancer; only the storage backend behind them holds state.

Jaeger v1 is no longer the project's maintained line. The CNCF's own retrospective on the project states that v1 had its last release in December 2025 and was fully deprecated the following month. If you inherit a running v1 deployment (separate `jaeger-agent`, `jaeger-collector` and `jaeger-query` processes with `--span-storage.type` flags), treat it as a decommission candidate rather than a baseline to extend; everything in this manual describes the current v2 binary and its YAML configuration.

## Run a Minimal Lab Instance

Before deploying anything, run the all-in-one container once to see Jaeger work end to end. This uses the project's own official image and needs nothing but Docker.

Start the all-in-one container, publishing the UI port and the receiver ports it listens on:

```console
$ docker run --rm --name jaeger -p 16686:16686 -p 4317:4317 -p 4318:4318 -p 5778:5778 -p 9411:9411 cr.jaegertracing.io/jaegertracing/jaeger:2.23.0
```

Open `http://localhost:16686` in a browser. The Jaeger UI loads with an empty search page, because nothing has sent it a span yet; a running UI with no data is a working Jaeger, not a broken one.

If you have an application instrumented with an OpenTelemetry SDK, point its OTLP exporter at `localhost:4317` (gRPC) or `localhost:4318` (HTTP) and send a request through it; its trace appears in the search page within a few seconds. Without an instrumented application handy, the [OpenTelemetry Field Manual](/docs/opentelemetry/) covers instrumenting one.

This all-in-one process stores spans in memory only. Stop the container and every trace is gone; that is correct for a five-minute check and wrong for anything you want to keep. Stop it before moving on:

```console
$ docker stop jaeger
```

## Deploy Jaeger

Jaeger runs equally well as a container on a single host or as a workload in Kubernetes, so both Helm and Docker Compose apply. Plain Kubernetes manifests do not apply on their own merits: the project ships an official Helm chart and no separate manifest bundle, so hand-writing Deployment and Service YAML would only duplicate what the chart already generates, worse.

Treat the chart as genuinely current but not yet settled. The Jaeger project's helm-charts repository now ships a chart that deploys the v2 architecture by default, a real improvement over the period right after the v2 release when the chart still only knew how to install v1. Its own README calls it out directly: it is experimental, under active development, with no stability guarantees, and breaking changes may land in a minor version bump. Pin the chart version, read the diff before every upgrade, and do not assume this quarter's values file still applies next quarter.

### On Kubernetes With Helm

Choose Helm when Jaeger runs in a cluster you already manage with Helm, and especially when you are pointing it at a real storage backend like Elasticsearch or OpenSearch rather than the in-memory default. The project publishes the official chart, [`jaegertracing/jaeger` on Artifact Hub](https://artifacthub.io/packages/helm/jaegertracing/jaeger).

Add the chart repository:

```console
$ helm repo add jaegertracing https://jaegertracing.github.io/helm-charts
```

Fetch the current index:

```console
$ helm repo update
```

Save the settings you actually change: a pinned image tag independent of the chart's own default, and the storage backend configured directly in OpenTelemetry Collector style under `userconfig`, the way Jaeger v2 expects it (see [Configure Storage](#configure-storage) for what each key means):

```yaml
# values.yaml
jaeger:
  image:
    tag: "2.23.0"           # pin the app version; do not trust the chart default to stay in step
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

Port-forward the query UI to check it reaches storage, instead of exposing it before you have decided on ingress and authentication:

```console
$ kubectl -n observability port-forward svc/jaeger 16686:16686
```

### On Kubernetes With Manifests

The chart above is the project's own packaging of the Deployment, Service, ServiceAccount and ConfigMap a hand-written manifest set would otherwise duplicate, and Jaeger ships no separate manifest bundle to point you at instead. If your delivery pipeline applies plain YAML rather than running `helm install` directly, render the chart to static manifests and commit or apply that output:

```console
$ helm template jaeger jaegertracing/jaeger --version 4.21.0 --namespace observability -f values.yaml > jaeger-manifests.yaml
```

### With Docker Compose

For a single host, run the same official all-in-one image from a `compose.yaml` instead of a bare `docker run`, with a healthcheck and a restart policy:

```yaml
# compose.yaml
services:
  jaeger:
    image: cr.jaegertracing.io/jaegertracing/jaeger:2.23.0
    ports:
      - "16686:16686"
      - "4317:4317"
      - "4318:4318"
      - "5778:5778"
      - "9411:9411"
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:16686/"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped
```

There is no named volume here, because the all-in-one's default storage lives in memory and a volume would not make it durable; use this path only for a lab, a demo, or a short-lived environment, and point to the Helm path above once traces need to survive a restart. Start it:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Confirm the UI answers:

```console
$ curl --fail http://localhost:16686/
```

These three paths are a lab starting point. For anything you depend on, replace the in-memory default with a real backend as [Configure Storage](#configure-storage) describes, run more than one replica of the collector and query roles behind their Service, put TLS in front of the OTLP receivers and the UI as [the TLS Certificates manual](/docs/tls_certificates/) covers, and keep the Elasticsearch or OpenSearch credentials in the `userconfig` block out of plain values files; [the Secrets manual](/docs/secrets/) covers where those belong.

## Configure Storage

Jaeger writes every span somewhere, and which backend you pick decides how much data you can keep, how fast search returns, and what you operate. The all-in-one default is **memory**: nothing is written to disk, every span is gone on restart, and there is no practical size limit enforcement beyond the process running out of RAM. It is correct for the lab in this manual and wrong for anything else.

**Badger** is an embedded key-value store that writes to the local disk of the single process running it. It survives a restart of that process and needs no separate service, which makes it the right choice for a single-node edge deployment that must keep recent traces without operating a database, at the cost of not scaling past one node and not being searchable across a fleet.

For anything with more than one Jaeger instance or more data than one disk holds, Jaeger's documentation treats **Elasticsearch**, **OpenSearch** and **Cassandra** as the primary distributed backends, and currently recommends OpenSearch over Cassandra for new large-scale deployments. **Kafka** is not a storage backend on its own; it sits between the collector and an ingester role as a durable buffer, so a storage outage queues spans instead of dropping them, at the cost of running and operating a Kafka cluster. **ClickHouse** support exists and is explicitly marked experimental in the current documentation; test it like any experimental dependency before relying on it.

Every backend is configured the same way in v2: as a named backend inside the `jaeger_storage` extension's `backends` map, referenced by name from the `jaeger_storage_exporter` that writes to it and the `jaeger_query` extension that reads from it. The `values.yaml` in [Deploy Jaeger](#deploy-jaeger) shows this for Elasticsearch; switching backends means changing the contents of one backend entry, not the pipeline around it. Jaeger also defines a separate **archive storage** role, a second backend reserved for traces you want to keep far longer (even indefinitely) than your primary retention window; archived traces are reachable only by trace ID, not by search, which keeps your main index small.

If none of the built-in drivers fit, Jaeger exposes a gRPC-based Remote Storage API that lets a backend run as its own gRPC server outside the Jaeger process; a community-maintained PostgreSQL backend uses exactly this interface. Treat a remote storage plugin as its own dependency to operate and upgrade, separate from Jaeger's own release cycle.

## Configure Sampling

Not every span needs to be stored forever; **sampling** is the decision of which traces to keep. Jaeger v2 splits that decision between two owners, and knowing which one applies to a given trace tells you where to look when sampling behaves unexpectedly.

**Head-based sampling** decides at the start of a trace, usually inside the OpenTelemetry SDK in the application itself, before most of the trace even exists. This is standard OpenTelemetry SDK behavior, not a Jaeger-specific feature; the [OpenTelemetry Field Manual](/docs/opentelemetry/) covers configuring it. Jaeger still offers one head-based mechanism of its own: the `remote_sampling` extension serves sampling strategies to SDKs that speak Jaeger's remote sampling protocol, so a fleet of services can pull a shared, centrally updated sampling rate instead of each one hardcoding its own. It generates strategies two ways: a static file that reloads automatically when it changes, or an **adaptive** mode that recalculates each service's sampling probability from observed traffic to hit a target rate of samples per second, which itself needs a `sampling_store` backend to record what it has seen. Under the hood it offers two sampler types: probabilistic (a fixed percentage, decided at random per trace) and rate limiting (a constant cap on traces per second regardless of volume).

**Tail-based sampling** decides after a trace finishes, which is the only way to reliably keep the traces that matter most: the slow ones and the ones that errored, which you cannot identify until you have seen the whole trace. Jaeger does not implement this itself; it relies on the OpenTelemetry Collector's own tail sampling processor, run either inside Jaeger's own Collector based binary or in a standalone OpenTelemetry Collector placed in front of it. Because that processor has to hold every span of a trace in memory until the trace completes or times out, it needs every span of one trace to land on the same Collector instance, which the [OpenTelemetry Field Manual](/docs/opentelemetry/) covers under load balancing exporters and processor sizing; do not add a tail sampling processor to a fleet of Jaeger collectors without routing traces consistently first.

In short: if a decision happens before the trace is complete and lives in the SDK or in Jaeger's own `remote_sampling` extension, it is Jaeger's surface to configure. If it happens after the trace completes, it is the OpenTelemetry Collector's tail sampling processor, wherever you run it.

## Search and Read Traces in the UI

The Jaeger UI is not a separate install; it is the `jaeger_query` extension running inside the same binary as the collector, reachable at `16686` by default. It gives you three views you will use in order when diagnosing a problem.

The **search page** filters by service name, operation name, tags, and a duration range, scoped to a lookback window; a search with no results is as informative as one with results, because it tells you either nothing matching was sampled and stored, or your filter does not match what you expect the data to look like. The **trace page** renders one trace as a waterfall: every span as a horizontal bar sized to its duration, nested under its parent, so the slowest branch of the tree is visually the longest bar. It also highlights the **critical path**, the chain of spans that together account for the trace's total duration, which is the fastest way to find the one span actually responsible for a slow request rather than every span that happened to run during it. The **dependencies view** renders a directed graph of which services called which, with a configurable cap on how many services it will draw before disabling the view entirely.

That dependencies graph is not computed by the UI from the traces you can search. Current Jaeger documentation says production deployments need an external process that aggregates stored traces and computes the service-to-service links the graph displays, with the project's own `spark-dependencies` Spark job as the reference implementation. If the dependencies view is empty while the search page returns traces normally, that is expected until you run the aggregation job against your storage backend, not a sign that search and storage are broken.

If your organization already standardizes on Grafana for dashboards, you do not have to choose between the Jaeger UI and Grafana: Grafana ships with a Jaeger data source built in, which lets you search and view Jaeger traces inside a Grafana panel and link a log line to the trace it came from. The [Grafana Field Manual](/docs/grafana/) covers configuring data sources in general; point it at the same query endpoint the standalone UI uses.

## Upgrade Jaeger

Jaeger's collector and query roles are stateless, so an upgrade is mostly a question of rolling out a new image without losing in-flight spans, not a question of migrating data. The project's own deployment guidance gives a safe order when you run separate roles: upgrade `query` first, then `ingester` if you use Kafka, then `collector` last, so that older collectors never have to talk to a query version that cannot understand what they wrote. Read the release notes for every version you cross; v2 is still shipping breaking changes in minor releases, including changes to configuration keys and storage behavior, so a diff against your current `userconfig` is part of every upgrade, not an occasional extra step.

On Kubernetes, bump the chart version deliberately rather than letting `helm upgrade` pick up a newer default; `--version 4.21.0` in the install command above is doing exactly that. Diff the rendered manifests before applying a chart version bump:

```console
$ helm template jaeger jaegertracing/jaeger --version <new-chart-version> --namespace observability -f values.yaml > jaeger-manifests-new.yaml
```

Compare that output against the previous render and confirm nothing besides the intended change moved. Roll the collector role out first if you run separate roles, confirm it still serves OTLP correctly, then the query role.

## Back Up and Retain Trace Data

Jaeger itself holds no state to back up; whatever state exists lives in your storage backend, and that backend's own backup story applies unchanged. For Elasticsearch or OpenSearch, that means snapshots of the indices Jaeger writes to; for Cassandra, that means the keyspace backup and restore process for your Cassandra cluster. Jaeger adds index lifecycle jobs on top of Elasticsearch and OpenSearch (an index cleaner that deletes indices past your retention window, and a rollover job that creates the next time-based index), which the Helm chart can deploy as scheduled jobs. Set the retention window those jobs enforce to match what you actually need to investigate an incident, and confirm the job is actually running on schedule, not just that it is configured; a retention job that silently stops leaves you believing you have a longer window than you do.

For a single-node Badger deployment, back up the data directory the same way you would back up any other application's local disk state, and test a restore onto a fresh instance before you need it for real; a backup you have not restored is a hope, not a backup. [The Backup and Recovery manual's](/docs/backup_recovery/) general discipline of scheduled backups, retention and restore testing applies to whichever backend holds your spans; this manual does not repeat it.

## Secure Jaeger

Jaeger's own binary does not add authentication in front of the OTLP receivers or the query API; both accept any client that can reach them unless you put something in front. Put the OTLP ports behind the same network boundary your other internal telemetry traffic uses, and terminate TLS at a reverse proxy or service mesh sidecar in front of the UI and the query API rather than exposing either directly; [the TLS Certificates manual](/docs/tls_certificates/) covers issuing and rotating the certificates that requires.

Treat the credentials inside the `jaeger_storage` extension's backend configuration (the Elasticsearch or OpenSearch username and password in the example `values.yaml` above) as secrets, not configuration: do not commit them into a values file in version control, and use your cluster's secret mechanism to inject them, as [the Secrets manual](/docs/secrets/) describes. Spans themselves can carry sensitive data in tags: a span tag with a customer email address, an API key, or a full request body is stored and searchable exactly like any other tag. Controlling what goes into a span tag in the first place is an instrumentation decision the [OpenTelemetry Field Manual](/docs/opentelemetry/) covers; Jaeger stores whatever it receives.

## Run Disconnected

A site that loses its uplink to a shared Jaeger backend does not need to lose tracing while it is cut off, if you plan for it. Run a local Jaeger all-in-one or a local collector and query pair with its own storage backend at the site, so instrumentation keeps exporting over OTLP to a server that is actually reachable rather than queueing against a dead connection. A Badger-backed local instance suits this well: it is one process, writes to local disk, and needs no database to operate at a site with no one to run one.

Decide in advance whether a disconnected site's traces need to reach a central Jaeger instance at all, or whether local-only tracing for local troubleshooting is the actual requirement; Jaeger has no built-in federation or cross-site merge of two independently stored sets of traces. If central visibility matters, the OpenTelemetry Collector running at the site is the right place to buffer and forward spans once the link returns, the same way it buffers any other telemetry; the [OpenTelemetry Field Manual's](/docs/opentelemetry/) coverage of bounding exporter outages and sizing queues for a long outage applies directly, because the export path from the site's Collector to the central Jaeger collector is an ordinary OTLP export with the same failure modes as any other backend.

## When It Breaks

### No Traces Appear in the UI

Symptom: the search page loads, but a service you know is handling traffic never shows up, and the search returns nothing for any time range.

Likely causes, in order: the application is not actually exporting (wrong OTLP endpoint, exporter disabled, or the SDK never initialized); the spans are arriving at a Collector that is not the one you are querying; or the storage backend has nothing to return because the exporter failed silently. Confirm the receiver is seeing traffic at all by checking Jaeger's own internal metrics endpoint:

```console
$ curl -s http://localhost:8888/metrics | grep otelcol_receiver_accepted_spans
```

A zero or missing counter means spans never reached this instance; fix the application's OTLP endpoint and credentials before touching Jaeger. A nonzero, growing counter with no search results means the exporter to storage is failing; check the process logs for the storage backend's connection errors.

### The Collector Rejects Spans

Symptom: the application's OTLP exporter logs errors, and Jaeger's own logs show spans being refused rather than silently dropped.

Likely causes, in order: a receiver protocol mismatch (the application is sending OTLP/HTTP to the gRPC port or the reverse); the span payload is larger than the receiver's configured limit; or a `remote_sampling` or admission configuration is rejecting traffic from this service. Confirm which protocol and port the application is actually using against the receiver configuration under `receivers.otlp.protocols` in your running configuration, and test the correct port directly:

```console
$ grpcurl -plaintext localhost:4317 list
```

Match the application's exporter protocol and endpoint to the receiver it is supposed to reach.

### Traces Show Gaps or Missing Services

Symptom: a trace renders in the UI, but one service you expected to see is absent from the waterfall entirely, as if it was never called.

Likely causes, in order: that service's instrumentation is not propagating trace context (the incoming request's trace and span IDs) to its outgoing calls, breaking the parent-child link; that service is sampled out independently of the rest of the trace; or that service's spans land in a different storage backend or Jaeger instance than the rest of the trace. Compare the trace ID in the UI's URL against what the missing service's own logs or local instrumentation report for the same request; a missing or different trace ID on that service's side points to broken context propagation, which is an instrumentation fix the [OpenTelemetry Field Manual](/docs/opentelemetry/) covers, not a Jaeger storage problem.

### The Dependency Graph Is Empty

Symptom: trace search and the trace waterfall both work, but the dependencies view shows no graph at all.

Cause: the dependencies view reads from aggregated service-link data that nothing is currently computing; Jaeger does not calculate it from raw stored traces on demand. Confirm whether a dependency aggregation job (`spark-dependencies` or an equivalent your deployment runs) is scheduled and has actually run successfully against your storage backend. Schedule it, or accept that the dependencies view stays empty if you have decided it is not worth operating a Spark job for.

### Pods Stay Pending After the Helm Install

Symptom: `helm upgrade --install` succeeds, but `kubectl get pods -n observability -l app.kubernetes.io/name=jaeger` shows the pod stuck in `Pending`.

Likely causes, in order: the cluster has no node matching the pod's resource requests; the `userconfig` section has a YAML syntax error that keeps the ConfigMap from rendering correctly, which the chart's templating can still produce successfully while the container fails to start on it; or an image pull failure for the pinned tag. Check the pod's scheduling and startup events:

```console
$ kubectl -n observability describe pod -l app.kubernetes.io/name=jaeger
```

Fix the resource request, correct the `userconfig` YAML, or confirm the pinned image tag actually exists in the registry.

## Choosing Jaeger

Jaeger and Grafana Tempo solve the same core problem and are both built to ingest OTLP natively, so the choice is less about capability and more about what you already operate. Tempo is designed to pair tightly with the rest of the Grafana stack (Mimir for metrics, Loki for logs) and typically runs against object storage directly. Jaeger's storage options center on Elasticsearch, OpenSearch and Cassandra, databases many platform teams already run for other purposes, and it ships its own UI rather than assuming Grafana is the front end. If your team already standardizes on Elasticsearch or OpenSearch and wants trace search as one more thing that database does, Jaeger fits with less new infrastructure. If your team already standardizes on Grafana and object storage, Tempo fits the same way.

A vendor-hosted tracing backend removes the storage and upgrade operations this manual covers entirely, at the cost of sending span data, which can include request content in tags, to a third party, and a per-span or per-host pricing model that scales with your traffic. Self-hosting Jaeger trades that operational cost for data staying inside your own infrastructure and a cost model tied to the storage and compute you already size for other services. Neither choice is universally correct; it depends on what your organization already operates and what it is willing to send off its own network.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `docker run ... cr.jaegertracing.io/jaegertracing/jaeger:2.23.0` | Run the all-in-one lab instance |
| `helm repo add jaegertracing https://jaegertracing.github.io/helm-charts` | Add the official chart repository |
| `helm upgrade --install jaeger jaegertracing/jaeger --version 4.21.0 -n <ns> -f values.yaml` | Install or upgrade the chart |
| `helm template jaeger jaegertracing/jaeger --version 4.21.0 -n <ns> -f values.yaml` | Render manifests without installing |
| `kubectl -n <ns> get pods -l app.kubernetes.io/name=jaeger` | Check pod status |
| `docker compose up -d` | Start the Compose lab instance |
| `curl --fail http://localhost:16686/` | Confirm the UI answers |
| `curl -s http://localhost:8888/metrics \| grep otelcol_receiver_accepted_spans` | Confirm spans are reaching the receiver |

| Port | Purpose |
| --- | --- |
| 16686 | Query UI and API |
| 4317 | OTLP gRPC receiver |
| 4318 | OTLP HTTP receiver |
| 5778 | Remote sampling HTTP API |
| 9411 | Zipkin-compatible receiver |
| 8888 | Internal Prometheus-style metrics |
| 13133 | Health check (`healthcheckv2` extension) |

| Storage Backend | Fits |
| --- | --- |
| Memory | Lab or demo only; gone on restart |
| Badger | Single node, local disk, no extra service to run |
| Elasticsearch / OpenSearch | Primary recommended distributed backend; OpenSearch preferred for new large deployments |
| Cassandra | Supported distributed backend; more operational overhead than OpenSearch for most teams |
| ClickHouse | Experimental; test before relying on it |
| Kafka | Not storage itself; a durable buffer in front of an ingester role |

## Sources

- [Jaeger architecture](https://www.jaegertracing.io/docs/latest/architecture/): the v2 single-binary design, roles, and how `jaeger_storage`, `jaeger_storage_exporter` and `jaeger_query` plug into the OpenTelemetry Collector framework.
- [Jaeger getting started](https://www.jaegertracing.io/docs/latest/getting-started/): the all-in-one image name, tag and ports, and the `docker run` command this manual verified.
- [Jaeger storage](https://www.jaegertracing.io/docs/latest/storage/): the current list of storage backends and which are primary, experimental or community-maintained.
- [Jaeger sampling](https://www.jaegertracing.io/docs/latest/sampling/): head-based and tail-based sampling, the `remote_sampling` extension, and the tail sampling processor.
- [Jaeger deployment](https://www.jaegertracing.io/docs/latest/deployment/): deployment roles, ports, the safe upgrade order, and the dependency graph's external aggregation requirement.
- [Jaeger frontend UI](https://www.jaegertracing.io/docs/latest/frontend-ui/): the search page, trace page, critical path highlighting and the dependencies view.
- [Jaeger APIs](https://www.jaegertracing.io/docs/latest/apis/): what each receiver port serves.
- [Jaeger on Kubernetes](https://www.jaegertracing.io/docs/latest/kubernetes/): the pointer to the current Helm chart and the OpenTelemetry Operator as the two supported Kubernetes paths.
- [`jaegertracing/jaeger` Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/jaegertracing/jaeger): the current chart and app version this manual pins.
- [`jaegertracing/helm-charts` repository](https://github.com/jaegertracing/helm-charts/tree/main/charts/jaeger): the chart's source, its README's experimental status warning, and `values.yaml`.
- [Jaeger GitHub releases](https://github.com/jaegertracing/jaeger/releases): the v2.23.0 release this manual was written against.
- [CNCF Jaeger project page](https://www.cncf.io/projects/jaeger/): the Graduated maturity level and its October 31, 2019 date.
- [CNCF, "Jaeger at 10"](https://www.cncf.io/blog/2025/09/01/jaeger-at-10-forged-in-community-reborn-in-opentelemetry/): the v1 deprecation timeline, last release in December 2025 and full deprecation the following month.
- [Grafana Jaeger data source](https://grafana.com/docs/grafana/latest/datasources/jaeger/): confirmation that Grafana ships a built-in Jaeger data source.
