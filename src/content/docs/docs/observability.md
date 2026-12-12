---
title: "Observability Field Manual"
description: "Choose what to measure, set SLOs and error budgets, and design alerts that page only for real user pain."
sidebar:
  label: "Observability"
  order: 87
---

Download the [Observability PDF](/field-manuals/observability.pdf) for offline use, the [EPUB](/field-manuals/epub/observability.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#observability-field-manual).

## About This Manual

This manual covers the goals of observability rather than one tool: what to measure, how to turn measurements into service level objectives, how to alert on them so that a page means real user pain, how to probe services from outside, how to query logs, and how to know your monitoring still works. It also deploys the pieces no other manual owns: the Loki log store and the blackbox_exporter probe. The tool manuals own the rest: [Prometheus](/docs/prometheus/) for metrics, PromQL (the Prometheus query language), rules and Alertmanager routing; [Grafana](/docs/grafana/) for dashboards; [OpenTelemetry](/docs/opentelemetry/) for instrumentation, traces and the OpenTelemetry Collector. It is for engineers who run services and are on call, or soon will be. If you are on call now, go to [When It Breaks](#when-it-breaks). To add alerting to a service, read [Define SLIs and SLOs](#define-slis-and-slos), then [Alert on Burn Rate](#alert-on-burn-rate). To install Loki or blackbox_exporter, go to [Deploy the Observability Stack](#deploy-the-observability-stack).

The practices come from Google's Site Reliability Engineering (SRE) book and workbook. Examples were checked on 2026-12-09 against the official documentation for **Prometheus 3.16.0**, **Alertmanager 0.35.1**, **Loki 3.7.11**, **node_exporter 1.13.1** and **blackbox_exporter 0.30.0**, the current stable releases that day. The deploy steps pin the [`grafana-community/loki` Helm chart](https://artifacthub.io/packages/helm/grafana-community/loki) version 22.0.1 (app version 3.7.11) and the [`prometheus-community/prometheus-blackbox-exporter` chart](https://artifacthub.io/packages/helm/prometheus-community/prometheus-blackbox-exporter) version 12.1.1 (app version v0.30.0), checked against those charts on 2026-12-12. The rules also run unchanged on the Prometheus 3.13 long-term support line. You need a running Prometheus to try the rules; [the Prometheus manual](/docs/prometheus/) sets one up and helps you choose between the two lines, and [the Grafana manual](/docs/grafana/) deploys Grafana. Example addresses use the documentation range 192.0.2.0/24 and names under `example.org`.

## What Observability Is

Monitoring answers questions you thought of in advance: is the disk above 90 percent, is the service up. **Observability** is the property of a system that lets you answer questions you did not think of in advance, from the telemetry it already emits, without shipping new code. **Telemetry** is the data a system reports about itself. You need both monitoring and observability. Monitoring tells you something is wrong; observability lets you find out why.

Here is an example. The slowest one percent of requests to a checkout service jumped from 300 ms to 4 seconds. A metric tells you how bad it is and since when. A trace of one slow request shows that the time goes to a call to the payment service. A log line from that call shows a TLS (Transport Layer Security) handshake retry. Each signal answers a different question, and the investigation moves between them.

Telemetry comes in four signals:

| Signal | What It Is | Answers | Cost Driver | Tool in This Series |
| --- | --- | --- | --- | --- |
| Metrics | Numbers sampled over time, each series identified by a name and labels | How much, how often, how fast, trending which way | Number of distinct label combinations | [Prometheus](/docs/prometheus/) |
| Logs | Timestamped text or structured records of events | What exactly happened, with what message | Volume of bytes | Loki, in this manual; shipped by [Fluent Bit](/docs/fluent_bit/) |
| Traces | The path of one request across services, as a tree of timed steps called spans | Where the time went, which call failed | Number of traces kept | [OpenTelemetry](/docs/opentelemetry/), stored in [Jaeger](/docs/jaeger/) |
| Profiles | Where code spends CPU and memory | Which function is slow | Sampling rate | Not covered |

Two terms appear throughout this manual. A **label** is a key-value pair attached to a metric series, such as `job="checkout"`. **Cardinality** is the number of distinct label combinations a metric has. Every combination is its own series, stored and queried separately. A label that holds user IDs creates one series per user, so storage grows with your user count. Keep the values of every label to a small, fixed set.

The next section installs the parts of the stack this manual owns. If they already run, skip to [Choose What to Measure](#choose-what-to-measure).

## Deploy the Observability Stack

This section installs two components. **Loki** is a log store from Grafana Labs; [Query Logs With Loki](#query-logs-with-loki) shows how to search it. **blackbox_exporter** probes your endpoints from outside, the way a user reaches them; [Collect Host and Probe Metrics](#collect-host-and-probe-metrics) shows how Prometheus uses it. The tool manuals install everything else. [The Prometheus manual](/docs/prometheus/) deploys Prometheus and Alertmanager with Helm, Kubernetes manifests or Docker Compose, and [the Grafana manual](/docs/grafana/) deploys Grafana the same three ways. The Kubernetes steps assume a working cluster, `kubectl` and `helm`; [the Kubernetes manual](/docs/kubernetes/) covers the cluster and `kubectl`, and [the Helm manual](/docs/helm/) covers `helm`.

node_exporter, which reports host metrics, needs no step here: [the Prometheus manual's `kube-prometheus-stack` chart](/docs/prometheus/#on-kubernetes-with-helm) already installs it as a DaemonSet, a workload that runs one pod on every node.

### On Kubernetes With Helm

Loki's chart moved with the rest of the Grafana charts in 2026. Add the current repository, not the deprecated `grafana/helm-charts` one:

```console
$ helm repo add grafana-community https://grafana-community.github.io/helm-charts
```

Refresh the local index of chart versions:

```console
$ helm repo update
```

By default the chart deploys Loki as several separate components that scale independently. For a lab, run Loki as one process (Loki calls this Monolithic mode) against local disk instead of object storage. Set the replica count of every component that Monolithic mode does not use to zero:

```yaml
# values.yaml
loki:
  commonConfig:
    replication_factor: 1       # only valid with a single replica
  schemaConfig:
    configs:
      - from: "2024-04-01"
        store: tsdb
        object_store: filesystem
        schema: v13
        index:
          prefix: loki_index_
          period: 24h
  storage:
    type: filesystem             # local disk instead of S3, GCS or Azure

deploymentMode: Monolithic
singleBinary:
  replicas: 1

# The chart's defaults assume a scalable deployment; zero every
# component Monolithic mode does not use, or the install fails.
backend: { replicas: 0 }
read: { replicas: 0 }
write: { replicas: 0 }
ingester: { replicas: 0 }
querier: { replicas: 0 }
queryFrontend: { replicas: 0 }
queryScheduler: { replicas: 0 }
distributor: { replicas: 0 }
compactor: { replicas: 0 }
indexGateway: { replicas: 0 }
bloomPlanner: { replicas: 0 }
bloomBuilder: { replicas: 0 }
bloomGateway: { replicas: 0 }
```

Install chart version 22.0.1, which pins Loki 3.7.11, the version this manual is checked against:

```console
$ helm upgrade --install loki grafana-community/loki --version 22.0.1 --namespace loki --create-namespace -f values.yaml
```

List the pods in the `loki` namespace and confirm that the Loki pod reaches `Running`. If it stays `Pending` or keeps restarting, see [Loki Pod Stays Pending or Keeps Restarting After the Helm Install](#loki-pod-stays-pending-or-keeps-restarting-after-the-helm-install).

```console
$ kubectl -n loki get pods
```

blackbox_exporter has its own small chart in the `prometheus-community` repository, the same repository that holds `kube-prometheus-stack`. If you followed the Prometheus manual, the repository is already added. If not, add it:

```console
$ helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
```

Install chart version 12.1.1 into the `monitoring` namespace, where Prometheus runs. Add `--create-namespace` if that namespace does not exist yet:

```console
$ helm install blackbox-exporter prometheus-community/prometheus-blackbox-exporter --version 12.1.1 --namespace monitoring
```

The chart's default configuration defines one module, `http_2xx`, which expects an HTTP 2xx status, prefers IPv4 and gives up after 5 seconds. [Collect Host and Probe Metrics](#collect-host-and-probe-metrics) shows the scrape job that uses it.

### On Kubernetes With Manifests

Loki ships no plain-manifest bundle; the chart above is the project's own packaging. If your pipeline applies plain manifests instead of running `helm install`, render the chart to static YAML:

```console
$ helm template loki grafana-community/loki --version 22.0.1 --namespace loki -f values.yaml > loki-manifests.yaml
```

### With Docker Compose

On a single host, run Loki from its own configuration file instead of the chart's values. This file sets up the same filesystem storage and single process as the Helm values above, in Loki's native configuration format:

```yaml
# loki-config.yaml
auth_enabled: false

server:
  http_listen_port: 3100

common:
  path_prefix: /loki
  storage:
    filesystem:
      chunks_directory: /loki/chunks
      rules_directory: /loki/rules
  replication_factor: 1
  ring:
    kvstore:
      store: inmemory

schema_config:
  configs:
    - from: "2024-04-01"
      store: tsdb
      object_store: filesystem
      schema: v13
      index:
        prefix: loki_index_
        period: 24h
```

The Compose file mounts that configuration over the image's default path and keeps Loki's data in a named volume. It has no `healthcheck` block: the `grafana/loki` image contains only the Loki binary, with no shell, `wget` or `curl` to run a check inside the container. Check readiness from the host instead, as shown after the start command.

```yaml
# compose.yaml
services:
  loki:
    image: grafana/loki:3.7.11
    volumes:
      - ./loki-config.yaml:/etc/loki/local-config.yaml:ro
      - loki-data:/loki
    ports:
      - "3100:3100"
    restart: unless-stopped

volumes:
  loki-data:
```

Start Loki in the background:

```console
$ docker compose up -d
```

Confirm that the `loki` container is running. The `STATUS` column shows `Up`:

```console
$ docker compose ps
```

Confirm that Loki answers. It prints `ready` when it can accept logs and queries. Right after a start it can print a message that begins with `Ingester not ready`; wait a few seconds and run the command again:

```console
$ curl -s http://localhost:3100/ready
```

### Before You Run It in Production

Filesystem storage and a single replica are a lab starting point only. With `replication_factor: 1`, losing the one process loses logs that Loki had not yet written to disk. For production, point `loki.storage` at S3, GCS or Azure object storage as the chart's `object_store` settings describe, run more than one replica, and keep storage credentials out of `values.yaml`; [the Secrets manual](/docs/secrets/) covers where those belong.

## Choose What to Measure

With the stack in place, decide what it should collect. Collecting everything is expensive and hides the signal, so start from a short list. Three methods cover most systems, and each fits a different kind of component.

The **four golden signals**, from Google's SRE book, describe any user-facing service:

| Signal | Definition |
| --- | --- |
| Latency | The time it takes to serve a request. Track failed requests separately; a fast error is not good latency. |
| Traffic | Demand on the system, such as requests per second. |
| Errors | The rate of requests that fail. |
| Saturation | How full the service is: the resource closest to its limit, such as a connection pool or queue. |

The **RED method** (Rate, Errors, Duration) is the golden signals without saturation, for services that handle requests. The **USE method** (Utilization, Saturation, Errors), from Brendan Gregg, is for resources. For every CPU, disk, network link and pool, check how busy it is, how much work is waiting, and how many errors it reports.

Use RED for services and USE for the hosts and resources beneath them. Take a service that counts its requests in `http_requests_total` and records their latency in the histogram `http_request_duration_seconds`. A **histogram** counts each request into buckets by upper bound, such as "under 0.1 seconds" and "under 0.5 seconds"; the bound is the `le` (less than or equal) label. Here are the three RED queries in PromQL.

Request rate per second:

```text
sum by (job) (rate(http_requests_total[5m]))
```

Error ratio, failed requests as a fraction of all requests:

```text
sum by (job) (rate(http_requests_total{code=~"5.."}[5m])) / sum by (job) (rate(http_requests_total[5m]))
```

Duration as the 99th percentile, from the bucket counts of that histogram (Prometheus calls this kind a classic histogram):

```text
histogram_quantile(0.99, sum by (job, le) (rate(http_request_duration_seconds_bucket[5m])))
```

[The Prometheus manual](/docs/prometheus/) explains `rate()`, aggregation, classic and native histograms, and the queries for host USE metrics from node_exporter.

## Collect Host and Probe Metrics

Services report their own RED metrics. Two Prometheus exporters cover what services cannot see about themselves. An **exporter** is a small process that translates a system's state into Prometheus metrics on an HTTP endpoint.

**node_exporter** reports host metrics (CPU, memory, disks, filesystems, network) on port 9100. These metrics feed the USE method. The flags you are most likely to need:

| Flag | Why |
| --- | --- |
| `--web.listen-address=:9100` | Change the port or bind one address. |
| `--collector.textfile.directory=<dir>` | Serve `.prom` files written by cron jobs and scripts; the standard way to export batch job results. |
| `--collector.systemd` | Report systemd unit states; off by default. |
| `--collector.processes` | Report process counts; off by default. |
| `--no-collector.<name>` | Disable a collector that is on by default. |
| `--collector.filesystem.mount-points-exclude=<regex>` | Skip pseudo and container mounts. |

**blackbox_exporter** probes endpoints from outside, over HTTP, TCP, DNS, ICMP (ping) or gRPC, on port 9115. This is **black-box monitoring**: testing the behavior a user sees. **White-box monitoring** is the opposite: reading the metrics a service reports about itself. Black-box probes catch failures that internal metrics miss, such as an expired certificate, a broken load balancer or a DNS failure. Because they measure what the user sees, they make good paging signals.

One blackbox_exporter probes many targets. Prometheus tells it which target to probe through the `target` URL parameter, and a **module** in the exporter's configuration says how to probe it. Prometheus builds that URL with **relabeling**, which rewrites a target's labels before the scrape. This scrape job probes two sites with the `http_2xx` module:

```yaml
scrape_configs:
  - job_name: blackbox-http
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets:
          - https://www.example.org
          - https://api.example.org/healthz
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: 192.0.2.40:9115
```

The relabeling copies each target into the `target` parameter, keeps it as the `instance` label, then points the actual scrape at the exporter. Replace `192.0.2.40:9115` with your exporter's address. On Kubernetes, that is the Service the chart created; `kubectl -n monitoring get svc` lists it. To test one probe by hand, add `debug=true`. The response is a log that names the phase that failed (resolve, connect, TLS, HTTP status):

```console
$ curl -s 'http://192.0.2.40:9115/probe?module=http_2xx&target=https://www.example.org&debug=true'
```

`probe_success` is 1 when the probe passed and 0 when it failed. `probe_ssl_earliest_cert_expiry` gives the certificate expiry as a Unix timestamp. It makes a good ticket alert days before a certificate expires. This expression is true when a certificate expires within 14 days (86,400 seconds is one day):

```text
(probe_ssl_earliest_cert_expiry - time()) < 14 * 86400
```

## Define SLIs and SLOs

You now have metrics; the next step is to decide which ones show user pain. A threshold on a raw metric, such as "error rate above 1 percent", pages for short spikes that users barely notice and misses a small error rate that lasts for days. Service level objectives replace raw thresholds with a target tied to what users experience. Four terms, from the SRE book:

- A **service level indicator (SLI)** is a measured ratio of good events to valid events. For example, the fraction of checkout requests in the last 30 days that returned without a server error.
- A **service level objective (SLO)** is the target for an SLI over a window. For example, 99.9 percent of checkout requests succeed, measured over a rolling 30 days.
- A **service level agreement (SLA)** is a contract with consequences, usually looser than the SLO so you have room to react.
- The **error budget** is the failure the SLO allows: 100 percent minus the target. A 99.9 percent SLO has a 0.1 percent budget, which is 1 failed request in 1,000, or 43.2 minutes of complete outage in 30 days.

The budget turns reliability into a decision rule. While budget remains, ship features. When it runs out, spend effort on reliability until it recovers. Choose an SLO the service can meet today and that users would notice if the service fell below it. 100 percent is never the right target, because it forbids every change.

Pick SLIs that sit as close to the user as you can measure. Load balancer or ingress metrics are better than application metrics, and a black-box probe catches failures that never reach the application. Count only valid events; health checks and requests rejected for bad input are usually excluded.

To alert on an SLO, Prometheus needs the error ratio over several windows. A **recording rule** computes a query on a schedule and stores the result as a new series, so alerts read it cheaply. The rules below compute the error ratio for a `checkout` job over the five windows that the alerts use. The names follow the Prometheus `level:metric:operations` convention: the labels the result keeps (`job`), the metric, and the operations applied (`ratio_rate5m`). Save the recording rules and alerts together as `slo-checkout.yml`:

```yaml
groups:
  - name: slo-checkout-recording
    rules:
      - record: job:slo_errors_per_request:ratio_rate5m
        expr: |
          sum by (job) (rate(http_requests_total{job="checkout", code=~"5.."}[5m]))
          /
          sum by (job) (rate(http_requests_total{job="checkout"}[5m]))
      - record: job:slo_errors_per_request:ratio_rate30m
        expr: |
          sum by (job) (rate(http_requests_total{job="checkout", code=~"5.."}[30m]))
          /
          sum by (job) (rate(http_requests_total{job="checkout"}[30m]))
      - record: job:slo_errors_per_request:ratio_rate1h
        expr: |
          sum by (job) (rate(http_requests_total{job="checkout", code=~"5.."}[1h]))
          /
          sum by (job) (rate(http_requests_total{job="checkout"}[1h]))
      - record: job:slo_errors_per_request:ratio_rate6h
        expr: |
          sum by (job) (rate(http_requests_total{job="checkout", code=~"5.."}[6h]))
          /
          sum by (job) (rate(http_requests_total{job="checkout"}[6h]))
      - record: job:slo_errors_per_request:ratio_rate3d
        expr: |
          sum by (job) (rate(http_requests_total{job="checkout", code=~"5.."}[3d]))
          /
          sum by (job) (rate(http_requests_total{job="checkout"}[3d]))
  - name: slo-checkout-alerts
    rules:
      - alert: CheckoutErrorBudgetFastBurn
        expr: |
          (
            job:slo_errors_per_request:ratio_rate1h{job="checkout"} > (14.4 * 0.001)
            and
            job:slo_errors_per_request:ratio_rate5m{job="checkout"} > (14.4 * 0.001)
          )
          or
          (
            job:slo_errors_per_request:ratio_rate6h{job="checkout"} > (6 * 0.001)
            and
            job:slo_errors_per_request:ratio_rate30m{job="checkout"} > (6 * 0.001)
          )
        labels:
          severity: page
        annotations:
          summary: "Checkout is spending its 30-day error budget too fast"
          runbook_url: "https://runbooks.example.org/checkout/error-budget"
      - alert: CheckoutErrorBudgetSlowBurn
        expr: |
          job:slo_errors_per_request:ratio_rate3d{job="checkout"} > 0.001
          and
          job:slo_errors_per_request:ratio_rate6h{job="checkout"} > 0.001
        labels:
          severity: ticket
        annotations:
          summary: "Checkout will exhaust its error budget before the window ends"
          runbook_url: "https://runbooks.example.org/checkout/error-budget"
```

The next section explains where the alert thresholds come from.

## Alert on Burn Rate

With an SLO in place, alert on how fast you are spending the budget, not on the raw error rate. **Burn rate** is how fast, relative to the SLO, the service consumes its error budget. A burn rate of 1 spends exactly the whole budget by the end of the window. A burn rate of 14.4 on a 30-day window spends 2 percent of the budget in one hour and the whole budget in about two days.

The SRE workbook compares alerting strategies on four properties:

- **Precision**: the share of alerts that were about a significant event.
- **Recall**: the share of significant events that caused an alert.
- **Detection time**: how long a problem runs before the alert fires.
- **Reset time**: how long an alert keeps firing after the problem is fixed.

A plain threshold scores badly on at least one of these. The workbook recommends multiwindow, multi-burn-rate alerting, which scores well on all four. For a 99.9 percent SLO over 30 days:

| Severity | Long Window | Short Window | Burn Rate | Budget Spent When It Fires |
| --- | --- | --- | --- | --- |
| Page | 1 hour | 5 minutes | 14.4 | 2% |
| Page | 6 hours | 30 minutes | 6 | 5% |
| Ticket | 3 days | 6 hours | 1 | 10% |

Each alert fires only when both windows exceed the threshold. The long window proves the problem is significant. The short window, one twelfth of the long one, proves it is still happening, so the alert resets within minutes of recovery instead of hours. Each threshold is the burn rate times the error budget, which is why the rules above compare against `14.4 * 0.001`. For a different SLO, replace `0.001` with your budget.

Prove the rules work before you rely on them. A `promtool` unit test feeds synthetic series to the rules and checks which alerts fire. This test sends 5 percent errors (a burn rate of 50) and expects a page within 10 minutes. It then sends 0.05 percent errors and expects no alert. Save it beside the rule file as `slo-checkout-test.yml`:

```yaml
rule_files:
  - slo-checkout.yml
evaluation_interval: 1m
tests:
  - interval: 1m
    input_series:
      - series: 'http_requests_total{job="checkout", code="200"}'
        values: '0+950x120'
      - series: 'http_requests_total{job="checkout", code="500"}'
        values: '0+50x120'
    alert_rule_test:
      - eval_time: 10m
        alertname: CheckoutErrorBudgetFastBurn
        exp_alerts:
          - exp_labels:
              job: checkout
              severity: page
            exp_annotations:
              summary: "Checkout is spending its 30-day error budget too fast"
              runbook_url: "https://runbooks.example.org/checkout/error-budget"
  - interval: 1m
    input_series:
      - series: 'http_requests_total{job="checkout", code="200"}'
        values: '0+9995x120'
      - series: 'http_requests_total{job="checkout", code="500"}'
        values: '0+5x120'
    alert_rule_test:
      - eval_time: 60m
        alertname: CheckoutErrorBudgetFastBurn
        exp_alerts: []
      - eval_time: 60m
        alertname: CheckoutErrorBudgetSlowBurn
        exp_alerts: []
```

Run the test. It prints `SUCCESS` when every expectation holds:

```console
$ promtool test rules slo-checkout-test.yml
```

Burn-rate alerts need traffic. A service that handles a few requests an hour can burn its whole budget on one failure, so a single error pages. For low-traffic services, add synthetic requests from a black-box probe, combine several small services into one SLO, or lengthen the windows.

## Design Alerts People Can Act On

Burn-rate alerts are one kind of alert; this section applies to all of them. An alert asks a person to stop what they are doing. When too many alerts need no action, people stop responding to them, including the real ones. The SRE book's rule is that every page should be actionable, should require judgment rather than a scripted response, and should be about a new problem. Sort every alert into one of three classes:

| Class | When | Delivery | Examples |
| --- | --- | --- | --- |
| Page | Users are hurt now or will be within the hour, and a human must act | Phone, pager | Fast error budget burn, black-box probe failing from several locations |
| Ticket | Something needs fixing within days | Issue tracker, team channel | Slow burn, disk full within 3 days, certificate expires within 14 days |
| Dashboard only | Useful context, no action required | Nothing sent | CPU at 70 percent, one replica restarted |

Rules that keep pages meaningful:

- **Page on symptoms, ticket on causes.** Users feel errors and latency, not high CPU. A cause that has not yet hurt users is a ticket.
- **Give every alert a `severity` label and a `runbook_url` annotation.** Alertmanager routes on labels, and the runbook tells a tired responder what to check first.
- **Set `for` longer than one scrape interval** on threshold alerts, so one failed scrape does not page. The `for` field makes an alert wait until its condition has held for that long. Burn-rate alerts get the same protection from their short window.
- **Group related alerts** by service or cluster in Alertmanager so one outage sends one notification. Use **inhibition**, a rule that mutes some alerts while another fires, so a cluster-down alert suppresses the hundred service alerts it causes. [The Prometheus manual](/docs/prometheus/#alertmanager-routing) covers routing, grouping, inhibition and silences.
- **Review pages regularly.** Delete or demote any alert that fired without anyone needing to act.

## Query Logs With Loki

When metrics say something is wrong, logs usually say what. Loki indexes only a small set of labels per stream and keeps the log text compressed and unindexed. A **stream** is all the log lines that share one set of labels. This design makes Loki cheap to run, but every query must start by selecting streams with labels. Keep labels to values with few variations (job, namespace, host), never request IDs, and filter on the text after the selector.

Loki stores logs; it does not collect them. An agent on each host or node reads log files and sends them to Loki. [The Fluent Bit manual](/docs/fluent_bit/) covers that agent, and [the OpenTelemetry manual](/docs/opentelemetry/) covers sending logs through the OpenTelemetry Collector. Grafana displays Loki results; `logcli` queries Loki from a terminal.

LogQL is Loki's query language. A LogQL query is a stream selector followed by filters and parsers. Select a stream and keep lines that contain "error":

```text
{job="nginx"} |= "error"
```

Drop lines that contain "healthcheck" with a negative filter:

```text
{job="nginx"} |= "error" != "healthcheck"
```

Parse JSON logs and filter on a field:

```text
{job="app"} | json | status >= 500
```

Parse logfmt logs (`key=value` pairs on one line) and filter on a field:

```text
{job="app"} | logfmt | level="error"
```

Turn matching lines into a per-host rate, which you can graph or alert on like a metric:

```text
sum by (host) (rate({job="nginx"} |= "error" [5m]))
```

Count lines over a window:

```text
count_over_time({job="app"}[1h])
```

`logcli` reads the server address from the `LOKI_ADDR` environment variable. Set it once per shell:

```console
$ export LOKI_ADDR=http://192.0.2.50:3100
```

List all label names:

```console
$ logcli labels
```

List the values of one label:

```console
$ logcli labels job
```

Run a query. By default `logcli` looks back one hour and returns 30 lines; `--since` and `--limit` change both:

```console
$ logcli query '{job="nginx"} |= "error"' --since=1h --limit=100
```

Follow a stream live:

```console
$ logcli query --tail '{job="nginx"}'
```

Print only the raw log lines, without labels or timestamps, to pipe into other tools:

```console
$ logcli query -o raw --since=1h '{job="nginx"}'
```

Evaluate a metric query over logs at one instant:

```console
$ logcli instant-query 'sum by (host) (rate({job="nginx"} |= "error" [5m]))'
```

List the streams a selector matches. This is how you check the cardinality of Loki labels:

```console
$ logcli series '{job="nginx"}'
```

## Monitor the Monitoring

Every monitoring system can fail without raising an alert. A stopped Prometheus sends no alerts, and that looks exactly like a healthy system. These checks tell you when the monitoring itself has stopped working.

**A dead man's switch.** This is an alert that always fires, sent to an external service that pages you when the alert stops arriving. If Prometheus, Alertmanager or the network between them fails, the alert stops and the external service pages you:

```yaml
groups:
  - name: meta
    rules:
      - alert: Watchdog
        expr: vector(1)
        labels:
          severity: heartbeat
        annotations:
          summary: "Always firing; proves the alerting pipeline works end to end"
```

In Alertmanager, route `severity="heartbeat"` to that external service and to no person. The external watcher must not share the failure it detects. A receiver in the same cluster, on the same network, goes down with it. [The Platform Triage manual](/docs/platform_triage/#prove-alert-delivery-separately-from-detection) covers testing detection and delivery as separate failures.

**Absence alerts.** A threshold on a metric that has disappeared never fires. Alert when an expected series vanishes:

```text
absent(up{job="checkout"})
```

**Routing checks.** An alert that reaches the wrong receiver is as silent as one that never fires. Before you change `alertmanager.yml`, check which receiver a set of labels reaches with `amtool`, the Alertmanager command-line tool:

```console
$ amtool config routes test --config.file=alertmanager.yml severity=page job=checkout
```

The command prints the receiver name. [The Prometheus manual](/docs/prometheus/#alertmanager-routing) covers the rest of `amtool`.

**Pipeline health metrics.** Alert on these failure counters. Each one means alerts or data are being lost:

| Metric | Meaning |
| --- | --- |
| `prometheus_rule_evaluation_failures_total` | Rules that failed to evaluate, so their alerts cannot fire |
| `prometheus_rule_group_iterations_missed_total` | Rule groups falling behind their interval |
| `prometheus_notifications_dropped_total` | Alerts Prometheus failed to hand to Alertmanager |
| `alertmanager_notifications_failed_total` | Notifications Alertmanager failed to deliver, by integration |
| `loki_discarded_samples_total` | Log lines Loki refused, by `reason` |
| `otelcol_exporter_send_failed_spans` | Spans the OpenTelemetry Collector failed to export; [the OpenTelemetry manual](/docs/opentelemetry/) lists the rest |

**End-to-end test pages.** A rule that evaluates correctly proves nothing about the pager. On a schedule, send a test alert to Alertmanager and confirm that a person received it. This command creates one alert with the labels you give; it pages the on-call person, so warn them first:

```console
$ amtool alert add alertname=PipelineTest severity=page --annotation=summary='Scheduled test page, no action needed' --alertmanager.url=http://192.0.2.30:9093
```

## When It Breaks

Each entry below starts from what you see. The first three are about alerts, the next three about metrics and probes, then two about Loki and one about traces.

### Pages Nobody Acts On

Symptom: the on-call engineer acknowledges pages and does nothing, or mutes the channel. Likely causes, most likely first:

1. Alerts on causes (CPU, memory, one pod restart) rather than symptoms.
2. Thresholds with no `for` or short window, so they fire and clear repeatedly.
3. Several alerts for one outage.

Rank alerts by how long they fired over the last 30 days. Prometheus stores every firing alert as an `ALERTS` series. The result counts the rule evaluations during which each alert fired, summed across its label sets:

```text
topk(10, sum by (alertname) (count_over_time(ALERTS{alertstate="firing"}[30d])))
```

Compare the list with your paging tool's history and mark which pages led to an action. Demote cause alerts to tickets or dashboards, replace raw thresholds with burn-rate alerts, and group by service in Alertmanager.

### An Outage Happened and Nothing Paged

Symptom: users reported a failure that the alerts never caught. Likely causes:

1. The failure was outside what the SLI measures (DNS, certificate, load balancer), so only a black-box probe would have seen it.
2. The metric disappeared, so a threshold on it could not fire.
3. The alert fired, but routing or delivery failed.

To see whether the alert fired, graph its `ALERTS` series in Prometheus over the outage window. Replace `<alertname>` with the alert's name:

```text
ALERTS{alertname="<alertname>", alertstate="firing"}
```

If it fired, check for delivery failures in the same window:

```text
sum by (integration) (increase(alertmanager_notifications_failed_total[1h]))
```

Add a black-box probe of the user-facing path, an `absent()` alert for the series, and a dead man's switch. If the alert fired and delivery shows no failures, test the route with `amtool config routes test` as [Monitor the Monitoring](#monitor-the-monitoring) shows.

### The SLO Looks Healthy While Users Complain

Symptom: the dashboard shows 99.95 percent success, and users keep reporting failures. Likely causes:

1. The SLI counts the wrong events: health checks inflate the good count, or client-side failures never reach the server.
2. Errors return as HTTP 200 with an error in the body.
3. Latency is the problem, and the SLO measures only availability.

Compare the SLI's raw counts with load balancer logs for the same window. Exclude synthetic traffic from the SLI, measure closer to the user, and add a latency SLI such as "99 percent of requests complete within 500 ms".

### A Black-Box Probe Fails While the Site Works in a Browser

Symptom: `probe_success` is 0 for a target that loads in your browser. Likely causes:

1. The response is not 2xx. The `http_2xx` module accepts only 2xx status codes by default, so a target that redirects to a login page returning 401 or 403 fails, even though your browser, already signed in, shows the page.
2. The certificate is signed by an internal certificate authority that the exporter does not trust.
3. The probe times out. The probe timeout is the Prometheus `scrape_timeout` minus a small margin, capped by the module's `timeout` (5 seconds in the chart's `http_2xx` module).
4. The name resolves to an address family the exporter cannot reach. The exporter makes one connection attempt to one address. The `http_2xx` module in the default configuration prefers IPv4, but a module you write yourself prefers IPv6 unless you set `preferred_ip_protocol: "ip4"`.

Run the probe by hand with `debug=true`. The log names the phase that failed and the status code received:

```console
$ curl -s 'http://192.0.2.40:9115/probe?module=http_2xx&target=https://www.example.org&debug=true'
```

To see how close probes run to their timeout, graph the share of the timeout each probe uses:

```text
probe_duration_seconds / probe_timeout_seconds
```

Set `valid_status_codes` in the module for endpoints that legitimately return other codes, point `tls_config.ca_file` at your internal certificate authority rather than turning off verification, raise `scrape_timeout` or the module `timeout`, and set `preferred_ip_protocol` to the address family your users reach.

### Graphs Spike, Gap or Disagree Between Hosts

Symptom: rates jump or drop for no reason, graphs have gaps, and alerts fire and clear on one host while its service is healthy. A common cause is clock drift: samples stamped by a wrong clock land in the wrong place. Find drifting hosts from node_exporter:

```text
abs(node_timex_offset_seconds) > 0.05
```

Check time sync on the drifting host:

```console
$ chronyc tracking
```

Stepping the clock can disrupt databases, leases, authentication and running jobs, so do it only when your platform's time-recovery procedure allows it, and check the services on the host afterward. If the offset is large, step the clock to the correct time:

```console
$ sudo chronyc makestep
```

Then find out why the host drifted. [Time Sync as a Security Control](/docs/linux_hardening/#time-sync-as-a-security-control) in the Linux Hardening manual covers configuring time sync, and [Clock Skew Breaks TLS](/docs/linux_systemd/#clock-skew-breaks-tls) in the Linux and systemd manual covers fixing a clock that has drifted. If clocks are correct, check that the panels you compare use the same `rate()` window and step.

### Metrics Storage Keeps Growing

Symptom: Prometheus memory and disk use climb, queries slow down, and `prometheus_tsdb_head_series` jumps. A label with unlimited values (user IDs, request paths, UUIDs) is creating new series. Find the biggest metrics by series count:

```text
topk(10, count by (__name__) ({__name__!=""}))
```

Drop the label at scrape time and fix the instrumentation. [The Prometheus manual](/docs/prometheus/) covers the status API of the time series database (TSDB) and `metric_relabel_configs`. If the data arrives through the OpenTelemetry Collector, fix the attribute at the source as [the OpenTelemetry manual](/docs/opentelemetry/) describes.

### Loki Pod Stays Pending or Keeps Restarting After the Helm Install

Symptom: `kubectl -n loki get pods` shows the Loki pod `Pending` or in `CrashLoopBackOff` right after `helm upgrade --install`. Likely causes, in order:

1. `singleBinary.replicas` is set while another component's replica count is also not zero. The chart refuses this mix of topologies.
2. The cluster has no default `StorageClass`, so the chart's `PersistentVolumeClaim` (its request for a disk) is never filled.
3. `loki.schemaConfig` is missing, which fails configuration validation at startup.

Read the pod's events:

```console
$ kubectl -n loki describe pod -l app.kubernetes.io/component=single-binary
```

Read its most recent log lines:

```console
$ kubectl -n loki logs -l app.kubernetes.io/component=single-binary --tail=50
```

Set every component that Monolithic mode does not use to zero replicas, confirm a default storage class exists, and confirm `values.yaml` sets `loki.schemaConfig` as [Deploy the Observability Stack](#deploy-the-observability-stack) shows.

### Recent Logs Are Missing From Loki

Symptom: log agents report HTTP 429 and recent logs are absent. Loki's per-tenant ingestion limit rejected them, and the error text includes `ingestion rate limit exceeded`. A **tenant** is a separate set of data in Loki; with `auth_enabled: false`, all logs belong to one tenant. Read the reason from Loki's own metrics:

```console
$ curl -s http://192.0.2.50:3100/metrics | grep loki_discarded_samples_total
```

A `reason="rate_limited"` count means the tenant limit (default 4 MB/s, burst 6 MB). A `reason="per_stream_rate_limit"` count means one stream exceeded its own limit (default 3 MB/s); splitting the stream with another label fixes that. First, reduce noisy logs at the source. If the volume is legitimate, raise the limits in `limits_config` and restart Loki, or set per-tenant overrides in the runtime configuration file, which Loki rereads every 10 seconds by default:

```yaml
limits_config:
  ingestion_rate_mb: 8
  ingestion_burst_size_mb: 16
```

### Traces or Metrics Vanish Between the App and the Backend

Symptom: the application sends telemetry, and the backend never shows it. The two most common places data is dropped are the Collector's memory limiter, which refuses input under memory pressure, and its exporter queue, which overflows when the backend is slow. Read the Collector's own counters:

```console
$ curl -s http://127.0.0.1:8888/metrics | grep -E 'refused|enqueue_failed|send_failed'
```

[The OpenTelemetry manual](/docs/opentelemetry/) walks through each cause and fix.

## Quick Reference

Error budget for common SLOs over 30 days:

| SLO | Error Budget | Complete Outage Allowed |
| --- | --- | --- |
| 99% | 1 in 100 | 7.2 hours |
| 99.5% | 1 in 200 | 3.6 hours |
| 99.9% | 1 in 1,000 | 43.2 minutes |
| 99.95% | 1 in 2,000 | 21.6 minutes |
| 99.99% | 1 in 10,000 | 4.32 minutes |

Burn-rate alerts for a 30-day SLO (threshold = burn rate x error budget):

| Severity | Long Window | Short Window | Burn Rate |
| --- | --- | --- | --- |
| Page | 1h | 5m | 14.4 |
| Page | 6h | 30m | 6 |
| Ticket | 3d | 6h | 1 |

What to measure:

| Method | For | Measures |
| --- | --- | --- |
| Golden signals | User-facing services | Latency, traffic, errors, saturation |
| RED | Request-driven services | Rate, errors, duration |
| USE | Resources (CPU, disk, pools) | Utilization, saturation, errors |

Deploy commands:

| Task | Command |
| --- | --- |
| Add the Loki chart repository | `helm repo add grafana-community https://grafana-community.github.io/helm-charts` |
| Install Loki with Helm | `helm upgrade --install loki grafana-community/loki --version 22.0.1 -n loki --create-namespace -f values.yaml` |
| Check the Loki pod | `kubectl -n loki get pods` |
| Start Loki with Compose | `docker compose up -d` |
| Check the Loki container | `docker compose ps` |
| Check Loki is ready | `curl -s http://localhost:3100/ready` |
| Add the blackbox_exporter chart repository | `helm repo add prometheus-community https://prometheus-community.github.io/helm-charts` |
| Install blackbox_exporter with Helm | `helm install blackbox-exporter prometheus-community/prometheus-blackbox-exporter --version 12.1.1 -n monitoring` |

Everyday commands:

| Task | Command |
| --- | --- |
| Test one black-box probe | `curl -s 'http://<exporter>:9115/probe?module=http_2xx&target=<url>&debug=true'` |
| Unit test alert rules | `promtool test rules <test-file>.yml` |
| Check where an alert routes | `amtool config routes test --config.file=alertmanager.yml <label>=<value>` |
| Send a test page | `amtool alert add alertname=PipelineTest severity=page --alertmanager.url=http://<alertmanager>:9093` |
| Point `logcli` at Loki | `export LOKI_ADDR=http://<loki>:3100` |
| Query logs | `logcli query '<selector>' --since=1h --limit=100` |
| Follow logs live | `logcli query --tail '<selector>'` |
| Check Loki label cardinality | `logcli series '<selector>'` |

Default ports:

| Component | Port |
| --- | --- |
| Prometheus | 9090 |
| Alertmanager | 9093 |
| node_exporter | 9100 |
| blackbox_exporter | 9115 |
| Loki | 3100 |
| Grafana | 3000 |
| OTLP (OpenTelemetry Protocol) gRPC and HTTP | 4317, 4318 |
| OpenTelemetry Collector internal metrics | 8888 |

Alert checklist:

- It describes a symptom users feel, or it is a ticket.
- It has a `severity` label and a `runbook_url` annotation.
- It has a `for` duration or a short window so one bad scrape cannot fire it.
- It has a `promtool` unit test.
- A dead man's switch and an `absent()` alert protect the data it depends on.
- Someone acted on it the last time it fired.

## Sources

- [Google SRE book, Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/): the four golden signals, white-box and black-box monitoring, symptoms versus causes, and paging rules.
- [Google SRE book, Service Level Objectives](https://sre.google/sre-book/service-level-objectives/): SLI, SLO and SLA definitions.
- [Google SRE workbook, Implementing SLOs](https://sre.google/workbook/implementing-slos/): choosing SLIs and error budget policy.
- [Google SRE workbook, Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/): burn rate, the multiwindow multi-burn-rate table, the 1/12 short window and low-traffic services.
- [The USE Method](https://www.brendangregg.com/usemethod.html): utilization, saturation and errors for resources.
- [Grafana dashboard best practices](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/best-practices/): the RED method and its relation to USE and the golden signals.
- [Prometheus alerting rules](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/), [recording rules](https://prometheus.io/docs/prometheus/latest/configuration/recording_rules/) and [rule unit testing](https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/): rule syntax, naming, the `ALERTS` series and `promtool test rules`.
- [Alertmanager](https://prometheus.io/docs/alerting/latest/alertmanager/) and the [Alertmanager repository](https://github.com/prometheus/alertmanager): grouping, inhibition, silences, `amtool config routes test` and `amtool alert add`.
- [node_exporter](https://github.com/prometheus/node_exporter) and [blackbox_exporter](https://github.com/prometheus/blackbox_exporter), with the [blackbox_exporter configuration reference](https://github.com/prometheus/blackbox_exporter/blob/master/CONFIGURATION.md): collectors, flags, the multi-target scrape pattern, `debug=true`, probe timeouts, `valid_status_codes`, `tls_config` and IP protocol selection.
- [Loki LogQL](https://grafana.com/docs/loki/latest/query/), [logcli](https://grafana.com/docs/loki/latest/query/logcli/) and [Loki configuration](https://grafana.com/docs/loki/latest/configure/): query syntax, logcli defaults, ingestion limits and runtime configuration.
- [`grafana-community/loki` on Artifact Hub](https://artifacthub.io/packages/helm/grafana-community/loki) and [Loki's monolithic Helm install guide](https://grafana.com/docs/loki/latest/setup/install/helm/install-monolithic/): the Helm chart, its deployment modes and the filesystem-storage values used above.
- [`prometheus-community/prometheus-blackbox-exporter` on Artifact Hub](https://artifacthub.io/packages/helm/prometheus-community/prometheus-blackbox-exporter): the Helm chart for blackbox_exporter and its default `http_2xx` module.
- [Loki Docker image](https://hub.docker.com/r/grafana/loki) and [configuration file reference](https://grafana.com/docs/loki/latest/configure/): the official container image and the native configuration format used in the Compose deployment, and the [image's Dockerfile](https://github.com/grafana/loki/blob/main/cmd/loki/Dockerfile), which shows a distroless base with no shell or `wget`.
- [OpenTelemetry signals](https://opentelemetry.io/docs/concepts/signals/) and [Collector internal telemetry](https://opentelemetry.io/docs/collector/internal-telemetry/): signal definitions and Collector failure metrics.
