---
title: "Observability Field Manual"
description: "Choose what to measure, set SLOs and error budgets, and design alerts that page only for real user pain."
sidebar:
  label: "Observability"
  order: 82
---

Download the [Observability PDF](/field-manuals/observability.pdf) for offline use, the [EPUB](/field-manuals/epub/observability.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#observability-field-manual).

## About This Manual

This manual covers the goals of observability rather than any one tool: what to measure, how to turn measurements into service level objectives, how to alert on them so a page means real user pain, how to probe services from outside, how to query logs, and how to know your monitoring still works. It summarizes and links the tool manuals instead of repeating them: [Prometheus](/docs/prometheus/) for metrics, PromQL, rules and Alertmanager routing; [Grafana](/docs/grafana/) for dashboards; [OpenTelemetry](/docs/opentelemetry/) for instrumentation, traces and the Collector. This manual also covers logs with Loki, deploying Loki and the blackbox exporter, the node exporter, and SLO alerting rules. It is for engineers who run services and carry the pager, or are about to.

The practices come from Google's Site Reliability Engineering book and workbook. Examples were checked on 2026-12-09 against the official documentation for **Prometheus 3.16.0**, **Alertmanager 0.35.1**, **Loki 3.7.11**, **node_exporter 1.13.1** and **blackbox_exporter 0.30.0**, the current stable releases that day. The Deploy the Observability Stack section pins the [`grafana-community/loki` Helm chart](https://artifacthub.io/packages/helm/grafana-community/loki) version 22.0.1 (app version 3.7.11, matching the line above) and the [`prometheus-community/prometheus-blackbox-exporter` chart](https://artifacthub.io/packages/helm/prometheus-community/prometheus-blackbox-exporter) version 12.1.1 (app version v0.30.0), checked against those charts on 2026-12-12. The rules here also run unchanged on the Prometheus 3.13 LTS line; [the Prometheus manual](/docs/prometheus/) covers choosing between the two, deploying Prometheus, and [the Grafana manual](/docs/grafana/) covers the Grafana release and deploying Grafana. You need a running Prometheus to try the rules; the Prometheus manual sets one up. Example addresses use the documentation range 192.0.2.0/24 and names under `example.org`.

## What Observability Is

Monitoring answers questions you thought of in advance: is the disk above 90 percent, is the service up. **Observability** is the property of a system that lets you answer questions you did not think of in advance, from the telemetry it already emits, without shipping new code. You need both. Monitoring tells you something is wrong; observability lets you find out why.

Picture a checkout service whose slowest one percent of requests jumped from 300 ms to 4 seconds. A metric tells you how bad and since when. A trace of one slow request shows that the time goes to a call to the payment service. A log line from that call shows a TLS handshake retry. Each signal answers a different question, and the investigation moves between them.

Telemetry comes in four signals:

| Signal | What It Is | Answers | Cost Driver | Tool in This Series |
| --- | --- | --- | --- | --- |
| Metrics | Numbers sampled over time, each series identified by a name and labels | How much, how often, how fast, trending which way | Number of distinct label combinations | [Prometheus](/docs/prometheus/) |
| Logs | Timestamped text or structured records of events | What exactly happened, with what message | Volume of bytes | Loki, below |
| Traces | The path of one request across services, as a tree of timed spans | Where the time went, which call failed | Number of traces kept | [OpenTelemetry](/docs/opentelemetry/) |
| Profiles | Where code spends CPU and memory | Which function is slow | Sampling rate | Still maturing; not covered |

Two terms recur. A **label** is a key-value pair attached to a metric series, such as `job="checkout"`. **Cardinality** is the number of distinct label combinations a metric has; every combination is its own series, stored and queried separately, so a label holding user IDs can multiply storage a millionfold. Keep labels bounded.

## Choose What to Measure

Collecting everything is expensive and hides the signal, so start from a short list. Three methods cover most systems, and each fits a different kind of component.

The **four golden signals**, from Google's SRE book, describe any user-facing service:

| Signal | Definition |
| --- | --- |
| Latency | The time it takes to serve a request. Track failed requests separately; a fast error is not good latency. |
| Traffic | Demand on the system, such as requests per second. |
| Errors | The rate of requests that fail. |
| Saturation | How full the service is: the resource closest to its limit, such as a connection pool or queue. |

The **RED method** (Rate, Errors, Duration) is the golden signals minus saturation, for request-driven services. The **USE method** (Utilization, Saturation, Errors), from Brendan Gregg, is for resources: for every CPU, disk, network link and pool, check how busy it is, how much work is waiting, and how many errors it reports.

Use RED for services and USE for the hosts and resources beneath them. For a service instrumented with a request counter and a latency histogram, RED looks like this in PromQL. Request rate per second:

```text
sum by (job) (rate(http_requests_total[5m]))
```

Error ratio, failed requests as a fraction of all requests:

```text
sum by (job) (rate(http_requests_total{code=~"5.."}[5m])) / sum by (job) (rate(http_requests_total[5m]))
```

Duration as the 99th percentile from a classic histogram:

```text
histogram_quantile(0.99, sum by (job, le) (rate(http_request_duration_seconds_bucket[5m])))
```

[The Prometheus manual](/docs/prometheus/) explains `rate()`, aggregation, classic and native histograms, and the queries for host USE metrics from node_exporter.

## Collect Host and Probe Metrics

Services report their own RED metrics; two Prometheus exporters cover what services cannot see about themselves. An **exporter** is a small process that translates a system's state into Prometheus metrics on an HTTP endpoint.

**node_exporter** reports host metrics (CPU, memory, disks, filesystems, network) on port 9100, which feed the USE method. The flags worth knowing:

| Flag | Why |
| --- | --- |
| `--web.listen-address=:9100` | Change the port or bind one address. |
| `--collector.textfile.directory=<dir>` | Serve `.prom` files written by cron jobs and scripts; the standard way to export batch job results. |
| `--collector.systemd` | Report systemd unit states; off by default. |
| `--collector.processes` | Report process counts; off by default. |
| `--no-collector.<name>` | Disable a collector that is on by default. |
| `--collector.filesystem.mount-points-exclude=<regex>` | Skip pseudo and container mounts. |

**blackbox_exporter** probes endpoints from outside, over HTTP, TCP, DNS, ICMP or gRPC, on port 9115. This is **black-box monitoring**: testing behavior the user sees, as opposed to **white-box monitoring** of internal metrics. Black-box probes catch what internal metrics miss, such as an expired certificate, a broken load balancer or a DNS failure, and they are symptom-oriented by nature, which makes them good paging signals. The blackbox exporter is a multi-target exporter: Prometheus tells it what to probe through the `target` URL parameter. This scrape job probes two sites with the `http_2xx` module from the exporter's default configuration:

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

The relabeling copies each target into the `target` parameter, keeps it as the `instance` label, then points the actual scrape at the exporter. Run one probe by hand with a debug log that names the failing phase (resolve, connect, TLS, HTTP status):

```console
$ curl -s 'http://192.0.2.40:9115/probe?module=http_2xx&target=https://www.example.org&debug=true'
```

`probe_success` is 1 when the probe passed. `probe_ssl_earliest_cert_expiry` gives the certificate expiry as a Unix timestamp, which makes a good ticket alert days before a certificate lapses.

## Define SLIs and SLOs

Thresholds on raw metrics ("error rate above 1 percent") page on noise and miss slow damage. Service level objectives replace them with a target tied to what users experience. Four terms, from the SRE book:

- A **service level indicator (SLI)** is a measured ratio of good events to valid events. For example, the fraction of checkout requests in the last 30 days that returned without a server error.
- A **service level objective (SLO)** is the target for an SLI over a window. For example, 99.9 percent of checkout requests succeed, measured over a rolling 30 days.
- A **service level agreement (SLA)** is a contract with consequences, usually looser than the SLO so you have room to react.
- The **error budget** is the failure the SLO allows: 100 percent minus the target. A 99.9 percent SLO has a 0.1 percent budget, which is 1 failed request in 1,000, or 43.2 minutes of complete outage in 30 days.

The budget turns reliability into a decision rule. While budget remains, ship features. When it runs out, spend effort on reliability until it recovers. Choose an SLO the service can meet today and users would notice falling below; 100 percent is never the right target, because it forbids every change.

Pick SLIs that sit as close to the user as you can measure: load balancer or ingress metrics beat application metrics, and a black-box probe catches failures that never reach the application. Count only valid events; health checks and requests rejected for bad input are usually excluded.

To alert on an SLO, Prometheus needs the error ratio over several windows. These recording rules precompute it for a `checkout` job over five windows that the alerts below use. The naming follows the Prometheus `level:metric:operations` convention. Save the recording rules and alerts together as `slo-checkout.yml`:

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

The next section explains the alert thresholds.

## Alert on Burn Rate

With an SLO in place, alert on how fast you are spending the budget rather than on the raw error rate. **Burn rate** is how fast, relative to the SLO, the service consumes its error budget. A burn rate of 1 spends exactly the whole budget by the end of the window; a burn rate of 14.4 on a 30-day window spends 2 percent of the budget in one hour and the whole budget in about two days.

The SRE workbook compares alerting strategies on four properties: **precision** (the share of alerts that were significant), **recall** (the share of significant events that alerted), **detection time** and **reset time** (how long an alert keeps firing after recovery). A plain threshold scores badly on at least one. Its recommendation, multiwindow multi-burn-rate alerting, scores well on all four. For a 99.9 percent SLO over 30 days:

| Severity | Long Window | Short Window | Burn Rate | Budget Spent When It Fires |
| --- | --- | --- | --- | --- |
| Page | 1 hour | 5 minutes | 14.4 | 2% |
| Page | 6 hours | 30 minutes | 6 | 5% |
| Ticket | 3 days | 6 hours | 1 | 10% |

Each alert fires only when both windows exceed the threshold. The long window proves the problem is significant; the short window, one twelfth of the long one, proves it is still happening, so the alert resets within minutes of recovery instead of hours. Each threshold is the burn rate times the error budget, which is why the rules above compare against `14.4 * 0.001`. For a different SLO, replace `0.001` with your budget.

Prove the rules behave before you trust them. A `promtool` unit test feeds synthetic series and checks which alerts fire. This test sends 5 percent errors (a burn rate of 50) and expects a page within 10 minutes, then sends 0.05 percent errors and expects silence. Save it beside the rule file as `slo-checkout-test.yml`:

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

Run the test; it prints `SUCCESS` when every expectation holds:

```console
$ promtool test rules slo-checkout-test.yml
```

Burn-rate alerts need traffic. A service that handles a few requests an hour can burn its whole budget on one failure, so a single error pages. For low-traffic services, add synthetic requests from a black-box probe, combine several small services into one SLO, or lengthen the windows.

## Design Alerts People Can Act On

An alert is a request for a human's attention, and attention runs out. The SRE book's rule is that every page should be actionable, should require judgment rather than a scripted response, and should be about a new problem. Sort every alert into one of three classes:

| Class | When | Delivery | Examples |
| --- | --- | --- | --- |
| Page | Users are hurt now or will be within the hour, and a human must act | Phone, pager | Fast error budget burn, black-box probe failing from several locations |
| Ticket | Something needs fixing within days | Issue tracker, team channel | Slow burn, disk full within 3 days, certificate expires within 14 days |
| Dashboard only | Useful context, no action required | Nothing sent | CPU at 70 percent, one replica restarted |

Rules that keep paging honest:

- **Page on symptoms, ticket on causes.** Users feel errors and latency, not high CPU. A cause that has not yet hurt users is a ticket.
- **Give every alert a `severity` label and a `runbook_url` annotation.** Alertmanager routes on labels; the runbook tells a tired responder what to check first.
- **Set `for` longer than one scrape interval** on threshold alerts, so one failed scrape does not page. Burn-rate alerts get the same protection from their short window.
- **Group related alerts** by service or cluster in Alertmanager so one outage sends one notification, and use inhibition so a cluster-down alert suppresses the hundred service alerts it causes. [The Prometheus manual](/docs/prometheus/) covers routing, grouping, inhibition and silences.
- **Review pages regularly.** Delete or demote any alert that fired without anyone needing to act.

## Deploy the Observability Stack

This manual teaches what to measure and how to alert on it; the tool manuals own installing each piece. [The Prometheus manual](/docs/prometheus/) covers deploying Prometheus and Alertmanager with Helm, Kubernetes manifests or Docker Compose, and [the Grafana manual](/docs/grafana/) covers deploying Grafana the same three ways. This section covers what this manual owns instead: Loki, the log store the next section queries, and the node_exporter and blackbox_exporter collectors introduced above.

node_exporter does not need its own deployment step here: [the Prometheus manual's kube-prometheus-stack chart](/docs/prometheus/#on-kubernetes-with-helm) already installs it as a DaemonSet on every node. blackbox_exporter has its own small chart for sites that add outside probing; [`prometheus-community/prometheus-blackbox-exporter`](https://artifacthub.io/packages/helm/prometheus-community/prometheus-blackbox-exporter) (chart 12.1.1, app version v0.30.0) installs it the same way `kube-prometheus-stack` installs everything else:

```console
$ helm install blackbox-exporter prometheus-community/prometheus-blackbox-exporter --version 12.1.1 --namespace monitoring
```

### On Kubernetes With Helm

Loki's chart moved with the rest of the Grafana charts in 2026; add the current repository, not the deprecated `grafana/helm-charts` one:

```console
$ helm repo add grafana-community https://grafana-community.github.io/helm-charts
```

```console
$ helm repo update
```

The chart defaults to a scalable topology split across several components. For a lab, run it as one process (Loki calls this Monolithic mode) against local disk instead of object storage, and zero out the replica counts of the components Monolithic mode does not use:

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

Confirm the pod is running:

```console
$ kubectl -n loki get pods
```

### On Kubernetes With Manifests

Loki ships no plain-manifest bundle; the chart above is the project's own packaging. Render it to static YAML if your pipeline applies plain manifests instead of running `helm install` directly:

```console
$ helm template loki grafana-community/loki --version 22.0.1 --namespace loki -f values.yaml > loki-manifests.yaml
```

### With Docker Compose

For a single host, run Loki from its own configuration file instead of the chart's. This is the same filesystem storage and single-process topology as the Helm values above, written as Loki's native configuration format:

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
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:3100/ready"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

volumes:
  loki-data:
```

Start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Confirm Loki answers:

```console
$ curl -s http://localhost:3100/ready
```

Filesystem storage and a single replica are a lab starting point only; `replication_factor: 1` means losing the one process loses unflushed logs. For production, point `loki.storage` at S3, GCS or Azure object storage as the chart's `object_store` settings describe, run more than one replica, and keep storage credentials out of `values.yaml`; [the Secrets manual](/docs/secrets/) covers where those belong.

## Query Logs With Loki

When metrics say something is wrong, logs usually say what. Loki is the log store from Grafana Labs. It indexes only a small set of labels per stream and keeps the log text compressed and unindexed, which makes it cheap to run but means every query must start by narrowing to a stream with a label selector. Keep labels low-cardinality (job, namespace, host), never request IDs; filter on content after the selector. Grafana displays Loki results; `logcli` queries it from a terminal.

A LogQL query is a stream selector followed by filters and parsers. Select a stream and keep lines that contain "error":

```text
{job="nginx"} |= "error"
```

Drop noise with a negative filter:

```text
{job="nginx"} |= "error" != "healthcheck"
```

Parse JSON logs and filter on a field:

```text
{job="app"} | json | status >= 500
```

Parse logfmt logs and filter on a field:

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

`logcli` reads the server address from `LOKI_ADDR`. Set it once per shell:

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

Print only the raw log lines, without labels or timestamps, for piping into other tools:

```console
$ logcli query -o raw --since=1h '{job="nginx"}'
```

Evaluate a metric query over logs at one instant:

```console
$ logcli instant-query 'sum by (host) (rate({job="nginx"} |= "error" [5m]))'
```

List the streams a selector matches, which is the cardinality check for Loki labels:

```console
$ logcli series '{job="nginx"}'
```

## Monitor the Monitoring

Every monitoring system fails silently from the inside: a stopped Prometheus raises no alerts, and that looks exactly like a healthy system. Watch the watchers with these checks.

**A dead man's switch.** Add an alert that always fires and route it to an external service that pages when the alert stops arriving. If Prometheus, Alertmanager or the network between them dies, the heartbeat stops and the outside service raises the alarm:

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

The external watcher must not share the failure it detects. A heartbeat receiver in the same cluster, on the same network, goes down with it. [The Platform Triage manual](/docs/platform_triage/) covers testing detection and delivery as separate failures.

**Absence alerts.** A threshold on a metric that has disappeared never fires. Alert when an expected series vanishes:

```text
absent(up{job="checkout"})
```

**Pipeline health metrics.** Alert on these failure counters, each of which means alerts or data are being lost:

| Metric | Meaning |
| --- | --- |
| `prometheus_rule_evaluation_failures_total` | Rules that failed to evaluate, so their alerts cannot fire |
| `prometheus_rule_group_iterations_missed_total` | Rule groups falling behind their interval |
| `prometheus_notifications_dropped_total` | Alerts Prometheus failed to hand to Alertmanager |
| `alertmanager_notifications_failed_total` | Notifications Alertmanager failed to deliver, by integration |
| `loki_discarded_samples_total` | Log lines Loki refused, by `reason` |
| `otelcol_exporter_send_failed_spans` | Spans the OpenTelemetry Collector failed to export; [the OpenTelemetry manual](/docs/opentelemetry/) lists the rest |

Finally, send a test alert through the full chain on a schedule and confirm a person received it. A rule that evaluates correctly proves nothing about the pager.

## When It Breaks

### Pages Nobody Acts On

Symptom: the on-call engineer acknowledges and ignores pages, or mutes a channel. Likely causes, most likely first: alerts on causes (CPU, memory, one pod restart) rather than symptoms; thresholds with no `for` or short window, so they flap; duplicate alerts for one outage. Count last month's pages by `alertname` and mark which ones led to an action. Demote cause alerts to tickets or dashboards, replace raw thresholds with burn-rate alerts, and group by service in Alertmanager.

### An Outage Happened and Nothing Paged

Symptom: users reported a failure the alerts never caught. Likely causes: the failure was outside what the SLI measures (DNS, certificate, load balancer), so only a black-box probe would have seen it; the metric disappeared and a threshold on it could not fire; the alert fired but routing or delivery failed. Check Prometheus's alert history for the window, then `alertmanager_notifications_failed_total`. Add a black-box probe of the user-facing path, an `absent()` alert for the series, and a dead man's switch.

### The SLO Looks Healthy While Users Complain

Symptom: the dashboard shows 99.95 percent success and support tickets pile up. Likely causes: the SLI counts the wrong events (health checks inflating the good count, or client-side failures that never reach the server); errors return as HTTP 200 with an error body; latency is the problem and the SLO measures only availability. Compare the SLI's raw counts with load balancer logs for the same window. Exclude synthetic traffic from the SLI, measure closer to the user, and add a latency SLI such as "99 percent of requests complete within 500 ms".

### Graphs Spike, Gap or Disagree Between Hosts

Symptom: rates jump or go negative-looking, graphs have gaps, and alerts flap on one host while its service is healthy. A common cause is clock drift: samples stamped by a wrong clock land in the wrong place. Find drifting hosts from node_exporter:

```text
abs(node_timex_offset_seconds) > 0.05
```

Check time sync on the offending host:

```console
$ chronyc tracking
```

If the offset is large, step the clock immediately:

```console
$ sudo chronyc makestep
```

Then find out why the host drifted. [The Platform Triage manual](/docs/platform_triage/) covers time sync failures. If clocks are fine, check that panels compared side by side use the same `rate()` window and step.

### Loki Pod Stays Pending or CrashLoops After the Helm Install

Symptom: `kubectl -n loki get pods` shows the Loki pod `Pending` or restarting right after `helm upgrade --install`.

Likely causes, in order: `singleBinary.replicas` is still at its default while another component's replica count is also nonzero, which the chart refuses as a mixed topology; no default `StorageClass` for the chart's `PersistentVolumeClaim`; or `loki.schemaConfig` is missing, which fails config validation at startup. Read the pod's events and its first log lines:

```console
$ kubectl -n loki describe pod -l app.kubernetes.io/component=single-binary
```

```console
$ kubectl -n loki logs -l app.kubernetes.io/component=single-binary --tail=50
```

Zero every component Monolithic mode does not use, confirm a default storage class exists, and confirm `values.yaml` sets `loki.schemaConfig` as the Deploy the Observability Stack section shows.

### Recent Logs Are Missing From Loki

Symptom: log agents report HTTP 429 and recent logs are absent. Loki's per-tenant ingestion limit rejected them; the error text includes `ingestion rate limit exceeded`. Confirm and see the reason from Loki's own metrics:

```console
$ curl -s http://192.0.2.50:3100/metrics | grep loki_discarded_samples_total
```

A `reason="rate_limited"` count means the tenant limit (default 4 MB/s, burst 6 MB); `reason="per_stream_rate_limit"` means one stream exceeded its own limit (default 3 MB/s), which splitting the stream with another label fixes. First cut noisy logs at the source. If the volume is legitimate, raise the limits in `limits_config` and restart Loki, or set per-tenant overrides in the runtime configuration file, which Loki rereads every 10 seconds by default:

```yaml
limits_config:
  ingestion_rate_mb: 8
  ingestion_burst_size_mb: 16
```

### Metrics Storage Keeps Growing

Symptom: Prometheus memory and disk climb, queries slow down, and `prometheus_tsdb_head_series` jumps. A label with unbounded values (user IDs, request paths, UUIDs) is creating new series. Find the biggest metrics by series count:

```text
topk(10, count by (__name__) ({__name__!=""}))
```

Drop the label at scrape time and fix the instrumentation; [the Prometheus manual](/docs/prometheus/) covers the TSDB status API and `metric_relabel_configs`. If the data arrives through the OpenTelemetry Collector, fix the attribute at the source as [the OpenTelemetry manual](/docs/opentelemetry/) describes.

### Traces or Metrics Vanish Between the App and the Backend

Symptom: the application sends telemetry and the backend never shows it. The usual chokepoints are the Collector's memory limiter refusing input and its exporter queue overflowing. Read the Collector's own counters:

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
| Install Loki with Helm | `helm upgrade --install loki grafana-community/loki --version 22.0.1 -n loki --create-namespace -f values.yaml` |
| Check the Loki pod | `kubectl -n loki get pods` |
| Start Loki with Compose | `docker compose up -d` |
| Install blackbox_exporter with Helm | `helm install blackbox-exporter prometheus-community/prometheus-blackbox-exporter --version 12.1.1 -n monitoring` |

Default ports:

| Component | Port |
| --- | --- |
| Prometheus | 9090 |
| Alertmanager | 9093 |
| node_exporter | 9100 |
| blackbox_exporter | 9115 |
| Loki | 3100 |
| Grafana | 3000 |
| OTLP gRPC and HTTP | 4317, 4318 |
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
- [Prometheus alerting rules](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/), [recording rules](https://prometheus.io/docs/prometheus/latest/configuration/recording_rules/) and [rule unit testing](https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/): rule syntax, naming and `promtool test rules`.
- [Alertmanager](https://prometheus.io/docs/alerting/latest/alertmanager/): grouping, inhibition and silences.
- [node_exporter](https://github.com/prometheus/node_exporter) and [blackbox_exporter](https://github.com/prometheus/blackbox_exporter): collectors, flags, the multi-target scrape pattern and `debug=true`.
- [Loki LogQL](https://grafana.com/docs/loki/latest/query/), [logcli](https://grafana.com/docs/loki/latest/query/logcli/) and [Loki configuration](https://grafana.com/docs/loki/latest/configure/): query syntax, logcli defaults, ingestion limits and runtime configuration.
- [`grafana-community/loki` on Artifact Hub](https://artifacthub.io/packages/helm/grafana-community/loki) and [Loki's monolithic Helm install guide](https://grafana.com/docs/loki/latest/setup/install/helm/install-monolithic/): the Helm chart, its deployment modes and the filesystem-storage values used above.
- [`prometheus-community/prometheus-blackbox-exporter` on Artifact Hub](https://artifacthub.io/packages/helm/prometheus-community/prometheus-blackbox-exporter): the Helm chart for the blackbox exporter.
- [Loki Docker image](https://hub.docker.com/r/grafana/loki) and [configuration file reference](https://grafana.com/docs/loki/latest/configure/): the official container image and the native configuration format used in the Compose deployment.
- [OpenTelemetry signals](https://opentelemetry.io/docs/concepts/signals/) and [Collector internal telemetry](https://opentelemetry.io/docs/collector/internal-telemetry/): signal definitions and Collector failure metrics.
