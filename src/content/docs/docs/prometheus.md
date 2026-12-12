---
title: "Prometheus Field Manual"
description: "Run Prometheus 3.x: scrape configuration, PromQL for operators, recording and alerting rules, Alertmanager routing, federation, remote write and cardinality control."
sidebar:
  label: "Prometheus"
  order: 78
---

Download the [Prometheus PDF](/field-manuals/prometheus.pdf) for offline use, the [EPUB](/field-manuals/epub/prometheus.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#prometheus-field-manual).

## About This Manual

This manual covers running Prometheus as a platform operator: what it is, a minimal server, deploying it with Helm, Kubernetes manifests or Docker Compose, scrape configuration, the PromQL you write under pressure, recording and alerting rules, Alertmanager routing, federation and remote write, cardinality control, upgrades, and the failures you meet most. It owns PromQL and alerting rules for the series. Dashboards, data sources and provisioning belong to [the Grafana manual](/docs/grafana/), and the wider metrics, logs and traces stack belongs to [the Observability manual](/docs/observability/). You need a shell, `curl` and `jq` (see [the jq and yq manual](/docs/jq_yq/)); the Kubernetes examples assume [the Kubernetes manual](/docs/kubernetes/).

It was written against **Prometheus 3.16.0** (released 2026-11-05) and the **Prometheus 3.13 long-term support (LTS) line** (3.13.7, released 2026-12-09, supported until 2027-07-31), with **Alertmanager 0.35.1** (released 2026-11-24). Prometheus 3.17.0 became the current stable release on 2026-12-10; the Deploy Prometheus section's Helm chart installs it by default, with a note on pinning back to 3.16.0 to match the rest of this manual. Every version, flag, default and command was checked against the official Prometheus documentation, the [`kube-prometheus-stack` chart](https://artifacthub.io/packages/helm/prometheus-community/kube-prometheus-stack) (version 96.2.1) and GitHub releases on 2026-12-12. Examples use documentation addresses (192.0.2.0/24) and `example.org` names; placeholders sit in angle brackets.

## What Prometheus Is

Prometheus is a monitoring server that collects numeric measurements from your systems, stores them on local disk as time series, and lets you query and alert on them. It is a Cloud Native Computing Foundation (CNCF) graduated project and the default metrics system in most Kubernetes platforms.

It works by pulling. Each application or agent you want to watch exposes a plain-text page, usually at `/metrics` over HTTP, listing its current values. An **exporter** is a small program that produces that page for something that cannot do it natively: `node_exporter` does it for a Linux host's CPU, memory and disks. Prometheus fetches (scrapes) every configured page on a fixed interval, stores what it reads in its own time series database (the TSDB), and evaluates rules against the stored data. When an alerting rule fires, Prometheus sends the alert to **Alertmanager**, a separate program that groups, silences and delivers notifications. Grafana or the built-in web UI draws the graphs.

A concrete example: `node_exporter` on a host at 192.0.2.11 serves a line like `node_filesystem_avail_bytes{mountpoint="/"} 4.2e+10`. Every 15 seconds Prometheus scrapes it, so you can ask "how fast is free space on `/` shrinking?" and page someone before it reaches zero.

Four ideas carry the rest of the manual:

- **Time series.** Each series is a metric name plus a set of key-value **labels**, for example `http_requests_total{job="api", code="500"}`. Every distinct label combination is its own series, with its own list of timestamped samples.
- **Metric types.** A **counter** only goes up and resets to zero when the process restarts (requests served). A **gauge** goes up and down (memory in use). A **histogram** counts observations into buckets so you can estimate percentiles; it comes in a classic form (one series per bucket) and a native form (the whole distribution in one sample). A **summary** computes quantiles in the client. Everything else, including recording rules, derives from these four.
- **PromQL** is the query language. Dashboards, alerts and recording rules are all PromQL expressions.
- **Pull, not push.** Prometheus decides when to scrape. A target that cannot be reached shows up as `up == 0`, which is itself a signal you can alert on.

Prometheus is not long-term or clustered storage. One server keeps data on its own disk, 15 days by default. For longer retention or a global view you federate servers or remote write to a backend, both covered below. To instrument applications with vendor-neutral SDKs and ship metrics through a collector, see [the OpenTelemetry manual](/docs/opentelemetry/); Prometheus 3.x can receive OpenTelemetry Protocol (OTLP) metrics directly when started with `--web.enable-otlp-receiver`.

## Run a Minimal Server

A single server with one scrape job is enough to learn everything in this manual. Prometheus listens on port 9090, Alertmanager on 9093 and `node_exporter` on 9100.

Write a minimal `prometheus.yml` that scrapes Prometheus itself and keeps 30 days of data:

```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

storage:
  tsdb:
    retention:
      time: 30d

scrape_configs:
  - job_name: prometheus
    static_configs:
      - targets: [localhost:9090]
```

`scrape_interval` defaults to 1m and `scrape_timeout` to 10s when you leave them out. Retention moved into the configuration file in the 3.x line; the older `--storage.tsdb.retention.time` and `--storage.tsdb.retention.size` flags still work but are deprecated, and the file setting wins when both are present. Without either, Prometheus keeps 15 days.

Run the server in a container from the directory that holds the file. Arguments after the image name replace the image's defaults, so the command repeats `--config.file` and `--storage.tsdb.path` and adds `--web.enable-lifecycle` to allow reloads over HTTP:

```console
$ docker run -d --name prometheus -p 9090:9090 -v "$PWD/prometheus.yml:/etc/prometheus/prometheus.yml:ro" -v prometheus-data:/prometheus prom/prometheus:v3.16.0 --config.file=/etc/prometheus/prometheus.yml --storage.tsdb.path=/prometheus --web.enable-lifecycle
```

Confirm the server is up and report its version:

```console
$ curl -s http://localhost:9090/api/v1/status/buildinfo | jq '.data.version'
```

For hosts without containers, the release tarballs on GitHub ship the `prometheus` and `promtool` binaries; run them under a systemd unit as described in [the Linux systemd manual](/docs/linux_systemd/). The PromQL and rules below are the same wherever the server runs.

## Deploy Prometheus

The container command above is enough to learn PromQL, but it has no Alertmanager, no Operator-managed scrape discovery, and nothing that survives a host rebuild. For a cluster or a host you keep around, use one of these paths instead.

### On Kubernetes With Helm

Choose Helm when Prometheus runs on Kubernetes and you want scrape targets discovered from `ServiceMonitor` and `PodMonitor` objects instead of a hand-maintained `prometheus.yml`. prometheus-community, the CNCF-recognized home for the project's Helm charts, publishes the de facto standard chart for this: [`prometheus-community/kube-prometheus-stack`](https://artifacthub.io/packages/helm/prometheus-community/kube-prometheus-stack). It installs the Prometheus Operator, a `Prometheus` custom resource, Alertmanager, node_exporter and kube-state-metrics together, and it also bundles Grafana, which you do not need here; [the Grafana manual](/docs/grafana/) covers deploying Grafana on its own. If you want a server with no Operator and no custom resource definitions (CRDs), the lighter [`prometheus-community/prometheus`](https://artifacthub.io/packages/helm/prometheus-community/prometheus) chart installs Prometheus and Alertmanager straight from a `prometheus.yml` you manage by hand, closer to the minimal server above.

Add the chart repository:

```console
$ helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
```

Fetch the current index:

```console
$ helm repo update
```

Save the settings you actually need to change. `grafana.enabled: false` skips the bundled Grafana; `prometheus.prometheusSpec.retention` matches the retention you set by hand earlier:

```yaml
# values.yaml
prometheus:
  prometheusSpec:
    retention: 30d
    resources:
      requests:
        cpu: 200m
        memory: 512Mi
alertmanager:
  alertmanagerSpec:
    resources:
      requests:
        cpu: 50m
        memory: 64Mi
grafana:
  enabled: false
```

Install chart version 96.2.1 into its own namespace. This version pins the Prometheus Operator at v0.95.2 and defaults its managed Prometheus to 3.17.0 and Alertmanager to 0.35.1, the Alertmanager version this manual already targets; to match this manual's 3.16.0 Prometheus baseline instead, add `prometheus.prometheusSpec.image.tag: v3.16.0-distroless` to the values file:

```console
$ helm upgrade --install prometheus prometheus-community/kube-prometheus-stack --version 96.2.1 --namespace monitoring --create-namespace -f values.yaml
```

Confirm every pod is running:

```console
$ kubectl -n monitoring get pods
```

Confirm the Operator reconciled the `Prometheus` custom resource:

```console
$ kubectl -n monitoring get prometheus
```

### On Kubernetes With Manifests

The chart above packages [kube-prometheus](https://github.com/prometheus-operator/kube-prometheus), which also publishes ready-to-apply manifests for the same stack: the Operator, its CRDs, `Prometheus`, Alertmanager, node_exporter and kube-state-metrics. Clone a tagged release rather than `main`, which the project calls experimental, and apply the setup directory first so the CRDs exist before anything that depends on them:

```console
$ git clone --depth 1 --branch release-0.19 https://github.com/prometheus-operator/kube-prometheus.git
```

```console
$ kubectl apply --server-side -f kube-prometheus/manifests/setup
```

Wait for the CRDs to register:

```console
$ kubectl wait --for=condition=Established --all CustomResourceDefinition --namespace=monitoring
```

Apply the rest:

```console
$ kubectl apply -f kube-prometheus/manifests/
```

Confirm every pod is running, the same check as the Helm path:

```console
$ kubectl -n monitoring get pods
```

Writing a bare Deployment for Prometheus by hand loses the Operator's config reload and the generated scrape configuration that `ServiceMonitor` objects depend on; use the generated manifests above or the Helm chart rather than a hand-written copy.

### With Docker Compose

For a single host with no Kubernetes, run the same image from a `compose.yaml` instead of a bare `docker run`, with a named volume for the TSDB and a healthcheck. This reuses the `prometheus.yml` from [Run a Minimal Server](#run-a-minimal-server) above.

```yaml
# compose.yaml
services:
  prometheus:
    image: prom/prometheus:v3.17.0
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - prometheus-data:/prometheus
    command:
      - --config.file=/etc/prometheus/prometheus.yml
      - --storage.tsdb.path=/prometheus
      - --web.enable-lifecycle
    ports:
      - "9090:9090"
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:9090/-/healthy"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

volumes:
  prometheus-data:
```

Start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Confirm the server answers and report its version:

```console
$ curl -s http://localhost:9090/api/v1/status/buildinfo | jq '.data.version'
```

Add Alertmanager to the same file as its own service once you have written an `alertmanager.yml`; [Alertmanager Routing](#alertmanager-routing) below covers that file.

These three paths are a lab starting point. For production, add persistent storage sized from your real retention and query load, run Alertmanager with its own replicas and routing, and keep credentials for remote write and notification receivers out of the values file; [the Secrets manual](/docs/secrets/) covers where those belong.

## Scrape Configuration

With a server running, the next job is telling it what to scrape. A scrape config is a job: a name, an interval, a path, and a way to find targets. Static targets suit a lab; service discovery (Kubernetes, Consul, DNS or a file Prometheus watches) replaces `static_configs` anywhere targets come and go.

A minimal static job for two hosts running `node_exporter`:

```yaml
scrape_configs:
  - job_name: node
    scrape_interval: 15s
    scrape_timeout: 10s
    metrics_path: /metrics
    static_configs:
      - targets:
          - 192.0.2.11:9100
          - 192.0.2.12:9100
        labels:
          env: staging
```

`scrape_timeout` cannot exceed `scrape_interval`; Prometheus rejects the config if it does.

Kubernetes pod discovery, scraping any pod that opts in with an annotation:

```yaml
scrape_configs:
  - job_name: kubernetes-pods
    kubernetes_sd_configs:
      - role: pod
    relabel_configs:
      - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_scrape]
        action: keep
        regex: "true"
      - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_path]
        action: replace
        target_label: __metrics_path__
        regex: (.+)
      - source_labels: [__meta_kubernetes_namespace]
        target_label: namespace
      - source_labels: [__meta_kubernetes_pod_name]
        target_label: pod
```

Relabeling rewrites labels with rules, and it runs at two points. `relabel_configs` run before the scrape, against the discovery metadata (`__meta_*` labels) and the target's own `__address__` and `__scheme__`; they decide what gets scraped and what the target's labels look like. `metric_relabel_configs` run after the scrape, against the samples that came back; that is where you drop high-cardinality labels or whole metrics before they reach storage. Relabeling regular expressions are anchored at both ends.

Drop a noisy label after scraping. The `labeldrop` action matches `regex` against label names and takes no `source_labels`:

```yaml
scrape_configs:
  - job_name: app
    static_configs:
      - targets: [192.0.2.20:8080]
    metric_relabel_configs:
      - regex: request_id
        action: labeldrop
```

Drop whole metrics you do not want stored:

```yaml
scrape_configs:
  - job_name: app
    static_configs:
      - targets: [192.0.2.20:8080]
    metric_relabel_configs:
      - source_labels: [__name__]
        regex: "go_gc_.*"
        action: drop
```

Native histograms are stable since Prometheus 3.8, but scraping them is still opt in. Set `scrape_native_histograms: true` globally or per job; add `always_scrape_classic_histograms: true` during a migration to ingest both forms. The old `--enable-feature=native-histograms` flag does nothing from 3.9 onward.

Validate a config file before you reload or restart on it:

```console
$ promtool check config prometheus.yml
```

Reload a running server without restarting it (requires `--web.enable-lifecycle`):

```console
$ curl -X POST http://192.0.2.10:9090/-/reload
```

Without that flag, send `SIGHUP` to the process instead:

```console
$ sudo kill -HUP <pid>
```

## PromQL for Operators

Once data is flowing, PromQL is how you read it. An **instant vector** is one sample per series at one timestamp. A **range vector** is a window of samples per series, written with a duration in brackets: `up{job="node"}[5m]`. Functions that take a range (`rate`, `increase`, `avg_over_time`) return an instant vector; graphs, alert expressions and recording rules all end as instant vectors.

The rule that matters most: **rate before aggregate**. `sum(rate(x[5m]))` is correct. `rate(sum(x)[5m:])` hides counter resets inside the sum and gives wrong answers. Apply `rate()` or `increase()` first, then `sum`, `avg` or whatever aggregation you need on top.

You can run every expression in this section in the web UI at `http://<host>:9090`, or through the HTTP API as shown in [When It Breaks](#when-it-breaks).

### rate() and increase()

Per-second rate over a window, the default shape for dashboards and alerts on a counter:

```text
rate(http_requests_total[5m])
```

`rate()` adjusts for counter resets (a process restart zeroes the counter) and extrapolates to the window edges. Use a window at least four times your scrape interval so a missed scrape or two does not starve the calculation.

The same thing as a total over the window instead of per second, for a human-readable count:

```text
increase(http_requests_total[1h])
```

`increase()` is `rate()` multiplied by the number of seconds in the window. Use it for display; use `rate()` inside recording rules and further arithmetic.

`irate()` uses only the last two samples in the window. It reacts faster to spikes and is noisier; use it for ad hoc graphs of fast-moving counters, never in an alert, because a single odd sample can trigger or clear it.

```text
irate(http_requests_total[5m])
```

### histogram_quantile()

`histogram_quantile()` estimates a quantile (a number from 0 to 1, so 0.99 is the 99th percentile) from a histogram. The two histogram forms are written differently.

A classic histogram stores one series per bucket, named with a `_bucket` suffix and carrying an `le` (less than or equal) label for the bucket's upper bound. Keep `le` through any aggregation, or the function has nothing to interpolate across:

```text
histogram_quantile(0.99, sum by (le, job) (rate(http_request_duration_seconds_bucket[5m])))
```

A native histogram holds the whole distribution in one sample, so there is no `_bucket` suffix and no `le` label to preserve:

```text
histogram_quantile(0.99, sum by (job) (rate(http_request_duration_seconds[5m])))
```

The function returns `NaN` (not a number) when there were zero observations in the window, which is usually why a latency panel goes blank on an idle service. For classic histograms it also returns `NaN` when there are fewer than two buckets or when the highest bucket's bound is not `+Inf`.

Prometheus 3.0 normalizes `le` and `quantile` label values to floats, so `le="1"` is stored as `le="1.0"`. A rule or dashboard that matches `le="1"` exactly stops matching after an upgrade from 2.x.

### Aggregation

Aggregation operators collapse many series into fewer by grouping on labels. `by` keeps only the labels you name; `without` drops only the labels you name and keeps the rest.

Sum, keeping only `job`:

```text
sum by (job) (rate(http_requests_total[5m]))
```

Sum, dropping `instance` and keeping everything else:

```text
sum without (instance) (rate(http_requests_total[5m]))
```

Other aggregators you reach for: `avg`, `max`, `min`, `count` (number of series, not their values), `topk(n, ...)`, `bottomk(n, ...)`, and `group` (always returns 1, useful to test presence).

### The Ten Queries That Answer Most Questions

1. Are any targets down right now:

```text
up == 0
```

2. Request error ratio over 5 minutes, the standard service level objective (SLO) ratio of bad requests to all requests:

```text
sum(rate(http_requests_total{code=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))
```

3. p99 latency from a classic histogram:

```text
histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))
```

4. Request rate by job, the shape of almost every top panel:

```text
sum by (job) (rate(http_requests_total[5m]))
```

5. CPU busy fraction per instance, from `node_exporter`:

```text
1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m]))
```

6. Memory headroom fraction:

```text
node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes
```

7. Filesystems under 10 percent free:

```text
node_filesystem_avail_bytes / node_filesystem_size_bytes < 0.10
```

8. How many scrape targets exist per job, and how many are healthy:

```text
count by (job) (up)
```

```text
count by (job) (up == 1)
```

9. Disk fill forecast: will this filesystem hit zero in the next 4 hours, projected from the last hour's trend:

```text
predict_linear(node_filesystem_avail_bytes[1h], 4 * 3600) < 0
```

10. The 10 busiest series right now, for "what is driving this number":

```text
topk(10, rate(http_requests_total[5m]))
```

### Other Functions Worth Knowing

`absent()` returns a single sample with value 1 when the selector matches nothing, and nothing when it matches something. It is the standard way to alert on a metric or target that vanished rather than one whose value is bad:

```text
absent(up{job="critical-exporter"})
```

`clamp_min()` and `clamp_max()` bound a value, for example to keep a ratio inside 0 to 1 after floating point noise:

```text
clamp_max(sum(rate(errors_total[5m])) / sum(rate(requests_total[5m])), 1)
```

`label_replace()` derives a new label from an existing one with a regular expression, for joining series that are labeled almost, but not quite, the same:

```text
label_replace(up, "job_short", "$1", "job", "(.*)-prod")
```

## Recording and Alerting Rules

Queries you run by hand become rules when you want them evaluated all the time. A **recording rule** precomputes an expensive or frequently reused query into a new, cheap series. An **alerting rule** evaluates an expression on a schedule and fires when it stays true for the `for` duration. Both live in rule files listed under `rule_files` in `prometheus.yml`, organized into groups that share an evaluation interval.

```yaml
# rules/http.yml
groups:
  - name: http-slo
    interval: 30s
    rules:
      - record: job:http_requests:rate5m
        expr: sum by (job) (rate(http_requests_total[5m]))

      - record: job:http_errors:ratio5m
        expr: >
          sum by (job) (rate(http_requests_total{code=~"5.."}[5m]))
          /
          sum by (job) (rate(http_requests_total[5m]))

      - alert: HighErrorRatio
        expr: job:http_errors:ratio5m > 0.05
        for: 10m
        labels:
          severity: page
        annotations:
          summary: "{{ $labels.job }} error ratio above 5 percent"
          description: "Current ratio: {{ $value | humanizePercentage }}"
```

Point the server at the rule files:

```yaml
rule_files:
  - rules/*.yml
```

Recording rule names follow the convention `level:metric:operations`, for example `job:http_requests:rate5m`: the aggregation level, the base metric, and the operations applied, read left to right. Prometheus does not enforce it, but dashboards built against it stay readable.

`for` separates a blip from an incident. While the expression is true but `for` has not elapsed, the alert is `pending`; after that it is `firing`. A short `for` (or none) pages on a single bad evaluation; a long one delays a real outage. Match it to how long the condition must hold before a human should act, usually 2 to 15 minutes for a service-level alert.

Validate rule files for syntax and for duplicate rules (the default lint check):

```console
$ promtool check rules rules/http.yml
```

Test rules against synthetic input before they reach production. Keep test files outside the `rule_files` glob so the server does not try to load them as rules. This test feeds a steady 9 percent error ratio and expects the alert to be pending, not firing, at 5 minutes and firing at 16 minutes:

```yaml
# tests/http_test.yml
rule_files:
  - ../rules/http.yml
evaluation_interval: 30s
tests:
  - interval: 30s
    input_series:
      - series: 'http_requests_total{job="api",code="500"}'
        values: "0+10x40"
      - series: 'http_requests_total{job="api",code="200"}'
        values: "0+100x40"
    alert_rule_test:
      - eval_time: 5m
        alertname: HighErrorRatio
        exp_alerts: []
      - eval_time: 16m
        alertname: HighErrorRatio
        exp_alerts:
          - exp_labels:
              severity: page
              job: api
            exp_annotations:
              summary: "api error ratio above 5 percent"
              description: "Current ratio: 9.091%"
```

Run the test:

```console
$ promtool test rules tests/http_test.yml
```

List currently firing and pending alerts on a live server:

```console
$ curl -s http://192.0.2.10:9090/api/v1/alerts | jq
```

Grafana can also evaluate alert rules itself, against any of its data sources. Keep rules about Prometheus data in Prometheus rule files, where `promtool` can test them, unless your team has standardized on Grafana alerting; [the Grafana manual](/docs/grafana/) covers that path.

## Alertmanager Routing

Prometheus decides when an alert fires; Alertmanager decides who hears about it. Prometheus sends firing alerts to Alertmanager over HTTP, and Alertmanager groups them, applies silences and inhibitions, and delivers notifications. Point Prometheus at it in `prometheus.yml`:

```yaml
alerting:
  alertmanagers:
    - static_configs:
        - targets: [192.0.2.15:9093]
```

The routing config is one tree. The top-level `route` matches everything, child `routes` narrow by label matchers, and an alert stops at the first matching child unless that child sets `continue: true`.

```yaml
# alertmanager.yml
global:
  slack_api_url: "https://hooks.slack.com/services/<webhook-path>"

route:
  receiver: default-slack
  group_by: ["alertname", "job"]
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h
  routes:
    - matchers:
        - severity = "page"
      receiver: oncall-pager
      group_wait: 10s
      repeat_interval: 1h
    - matchers:
        - team = "payments"
      receiver: payments-slack
      continue: true

receivers:
  - name: default-slack
    slack_configs:
      - channel: "#alerts"
  - name: oncall-pager
    pagerduty_configs:
      - routing_key: "<pagerduty-key>"
  - name: payments-slack
    slack_configs:
      - channel: "#payments-alerts"

inhibit_rules:
  - source_matchers:
      - severity = "critical"
    target_matchers:
      - severity = "warning"
    equal: ["alertname", "job"]
```

Slack receivers need a webhook URL, either per receiver (`api_url`) or once in `global.slack_api_url`; without one, the config fails validation. Keep the real URL and the PagerDuty key out of Git; Alertmanager reads them from files with `slack_api_url_file` and `routing_key_file` (see [the Secrets manual](/docs/secrets/)).

`group_by` batches alerts that share those labels into one notification. `group_wait` holds a new group briefly to catch siblings, `group_interval` paces updates to an existing group, and `repeat_interval` sets how often an unresolved group re-notifies. `matchers` is the current list syntax (`label = "value"` or `label =~ "regex"`); the older `match` and `match_re` maps still load but are deprecated, so write new routes with `matchers`.

An `inhibit_rule` mutes a target alert while a matching source alert fires, so a critical outage does not also page separately for every warning it causes. `equal` names the labels that must match between the two.

Validate the config:

```console
$ amtool check-config alertmanager.yml
```

Trace which receiver an alert with given labels would reach, without sending anything. With the config above, this prints `oncall-pager`, because the `severity` route matches first and does not continue:

```console
$ amtool config routes test --config.file=alertmanager.yml severity=page team=payments
```

List current alerts:

```console
$ amtool alert query --alertmanager.url=http://192.0.2.15:9093
```

List active silences:

```console
$ amtool silence query --alertmanager.url=http://192.0.2.15:9093
```

Silence a known issue for a fixed window instead of letting it page, with a comment that tells the next person why:

```console
$ amtool silence add --alertmanager.url=http://192.0.2.15:9093 --duration=2h --comment="disk replacement scheduled" alertname="DiskFillingUp" instance="192.0.2.12:9100"
```

## Federation and Remote Write

One server eventually runs out of reach or retention. Federation and remote write solve different parts of that. Federation lets one Prometheus scrape a selected slice of another's series, for a higher-level aggregate view. Remote write pushes every ingested sample from a server to a separate long-term or cross-cluster backend.

### Federation

Every server exposes `/federate`; the caller supplies one or more `match[]` selectors naming the series it wants.

```yaml
scrape_configs:
  - job_name: federate
    scrape_interval: 30s
    honor_labels: true
    metrics_path: /federate
    params:
      "match[]":
        - '{job="prometheus"}'
        - '{__name__=~"job:.*"}'
    static_configs:
      - targets:
          - prometheus-a.example.org:9090
          - prometheus-b.example.org:9090
```

`honor_labels: true` keeps the source server's labels instead of letting the federating server's target labels overwrite them; without it you lose the per-region identity you federate to preserve. Federate recording-rule output (the `job:*` names above), not raw high-cardinality series: federation re-scrapes on every interval, so pulling raw series across a wide area link multiplies the cost at both ends for data a recording rule already summarized.

### Remote Write

Remote write streams samples to an external endpoint in parallel with local storage. The `queue_config` values below are the defaults, shown so you know which knobs exist:

```yaml
remote_write:
  - url: https://metrics.example.org/api/v1/write
    queue_config:
      capacity: 10000
      max_shards: 50
      min_shards: 1
      max_samples_per_send: 2000
      batch_send_deadline: 5s
      min_backoff: 30ms
      max_backoff: 5s
    write_relabel_configs:
      - source_labels: [__name__]
        regex: "go_.*|process_.*"
        action: drop
```

`write_relabel_configs` applies only to what leaves over this remote write target. It is the cheapest place to stop shipping noisy internal metrics to a backend that bills per sample, without touching local retention. Watch `prometheus_remote_storage_shards` and `prometheus_remote_storage_samples_pending`: a pending count that keeps climbing while shards sit at `max_shards` means the receiver is the bottleneck.

Remote write sends the Remote Write 1.0 message by default. Set `protobuf_message: io.prometheus.write.v2.Request` for Remote Write 2.0, which also carries metadata and native histograms, only after confirming your backend accepts it. Native histograms over Remote Write 1.0 need `send_native_histograms: true`.

## Cardinality Discipline

Cardinality is the number of unique label combinations a metric name produces. Every combination is its own series with its own memory in the head block (the most recent couple of hours of data, held in RAM). A label with unbounded values (user ID, request ID, raw URL path, a UUID) turns one metric into millions of series and is the most common reason a Prometheus server runs out of memory.

Show the metric names with the most series right now (the endpoint returns the top 10 per list by default; add `?limit=<n>` for more):

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.seriesCountByMetricName'
```

Show the label names with the most distinct values, which points at the label driving the count:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.labelValueCountByLabelName'
```

Analyze the on-disk blocks directly, useful when the API itself is struggling:

```console
$ promtool tsdb analyze /var/lib/prometheus/data
```

Rules of thumb: never put a user ID, session ID, request ID, email address, raw path, or any other unbounded value into a label; keep enum-like labels (status code, method, result) to the handful of values they have; bucket continuous values before they become labels; and use `metric_relabel_configs` with `drop` or `labeldrop` to stop an offending metric or label at scrape time, because once it is in the TSDB the memory is already spent.

## Upgrades and Long-Term Support

Prometheus ships a minor release roughly every six weeks, and the project designates one LTS release a year. An LTS line receives fixes for high-severity issues (CVSS 7.0 or higher) and selected bug fixes for about a year; experimental and unstable features are excluded. Consecutive LTS lines overlap by at least a month.

| Line | Released | Supported until | Status on 2026-12-09 |
| --- | --- | --- | --- |
| 3.5 LTS | 2025-07-14 | 2026-07-31 | End of life |
| 3.13 LTS | 2026-07-01 | 2027-07-31 | Supported |
| 3.16 | 2026-11-05 | Until the next minor | Current stable |

Run the LTS line when you want fewer upgrades; run the latest minor when you need new features. Whichever you pick, read the release notes for every version you skip.

If you still run 2.x, upgrade to 2.55 first. The TSDB format changed in 2.55, and a 3.x data directory can only be read by 2.55 or newer, so 2.55 is the only safe rollback target. The 3.0 changes most likely to break an existing setup:

- **Range selectors are left-open.** A `[5m]` window no longer includes a sample exactly at its start, so some subqueries return one point fewer.
- **`le` and `quantile` values are floats**, as described under histogram_quantile() above.
- **Scrapes fail on a missing or invalid `Content-Type`** instead of assuming text format. Set `fallback_scrape_protocol` on jobs with sloppy exporters.
- **UTF-8 metric and label names are allowed.** Set `metric_name_validation_scheme: legacy` to keep the old character rules.
- **`.` in a regular expression now matches a newline.**
- **Flags moved:** agent mode is `--agent`, the remote write receiver is `--web.enable-remote-write-receiver`, and `holt_winters` is now the experimental `double_exponential_smoothing`.
- **Alertmanager API v1 is gone.** Prometheus 3 needs Alertmanager 0.16 or later on API v2.

Back up the data directory before a major upgrade, using the snapshot API (requires `--web.enable-admin-api`) so you copy a consistent set of blocks; [the Backup and Recovery manual](/docs/backup_recovery/) covers where to keep it.

```console
$ curl -s -X POST http://192.0.2.10:9090/api/v1/admin/tsdb/snapshot
```

## When It Breaks

Start every investigation with three checks, in order, before you change anything.

Confirm the server is up and report its build:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/buildinfo | jq
```

Confirm the target you care about is being scraped:

```console
$ curl -s http://192.0.2.10:9090/api/v1/targets | jq '.data.activeTargets[] | select(.labels.job=="<job>") | {instance: .labels.instance, health: .health, lastError: .lastError}'
```

Confirm the query you are staring at evaluates the way you think. `-G` with `--data-urlencode` encodes the braces and quotes in PromQL for you:

```console
$ curl -s -G http://192.0.2.10:9090/api/v1/query --data-urlencode 'query=up{job="<job>"}' | jq
```

### Pods Stay Pending After the Helm Install

Symptom: `kubectl -n monitoring get pods` shows the Prometheus or Alertmanager pod stuck `Pending` after `helm upgrade --install`.

Likely causes, in order: no node satisfies the chart's default resource requests, no default `StorageClass` exists for the Operator-managed `PersistentVolumeClaim`, or a `PodMonitor` or `ServiceMonitor` CRD from an older install conflicts with the chart's version. Check the reason Kubernetes gives:

```console
$ kubectl -n monitoring describe pod -l app.kubernetes.io/name=prometheus
```

Lower the requests in `values.yaml` to fit the node, confirm `kubectl get storageclass` lists a default, or run `kubectl get crd | grep monitoring.coreos.com` and delete CRDs left by an unrelated, older Operator install before retrying.

### A Target Shows Down

Symptom: `up{job="<job>"} == 0`, and the targets API shows a `lastError`.

Read the exact error Prometheus got:

```console
$ curl -s http://192.0.2.10:9090/api/v1/targets | jq '.data.activeTargets[] | select(.health=="down") | {scrapeUrl, lastError}'
```

Test reachability from the Prometheus host itself:

```console
$ curl -v http://192.0.2.20:9100/metrics
```

Connection refused means the exporter is down or the port is wrong. A timeout means a network path or firewall problem (see [the Networking manual](/docs/networking/)). A 200 from `curl` with a scrape error in Prometheus usually means the response was too large, malformed, or had no valid `Content-Type`. Check the server's own counters for oversized responses, which climb when a target trips `body_size_limit`:

```console
$ curl -s http://192.0.2.10:9090/metrics | grep prometheus_target_scrapes_exceeded
```

### A Metric Is Missing

Symptom: the target is up, but a query for a metric you expect returns nothing. Work through the causes in order.

Confirm the exporter emits the metric, bypassing Prometheus:

```console
$ curl -s http://192.0.2.20:9100/metrics | grep <metric_name>
```

If it is in the raw scrape but not in queries, a relabel rule probably dropped it. Read the configuration the server is running (not the file on disk, which may differ) and look for a `metric_relabel_configs` regex that matches the metric or one of its labels:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/config | jq -r '.data.yaml'
```

Check the time range. An instant query only looks back 5 minutes by default (`--query.lookback-delta`), and Prometheus marks a series stale as soon as it disappears from a scrape, so a metric that stopped moments ago reads as absent. A range query shows whether it existed recently:

```text
<metric_name>[10m]
```

Check the label matcher. `job="Api"` and `job="api"` are different values, and a selector that matches nothing returns an empty result, not an error.

Check whether a recording rule was supposed to produce it, and whether that rule group is loaded:

```console
$ curl -s http://192.0.2.10:9090/api/v1/rules | jq '.data.groups[].rules[] | select(.name=="<rule_name>")'
```

If the panel is a `histogram_quantile`, remember it returns `NaN` on zero observations; that looks like missing data but is a different cause.

### Samples Rejected as Out of Order

Symptom: logs show `out of order sample` or `out of bounds`, and some data never appears.

By default the TSDB only accepts a sample newer than the latest one already stored for that series. The usual causes are two Prometheus servers or a remote-write sender writing the same series, or a target exposing its own timestamps from a skewed clock.

Check the ingestion error counters:

```console
$ curl -s http://192.0.2.10:9090/metrics | grep -E 'prometheus_tsdb_out_of_order_samples_total|prometheus_target_scrapes_sample_out_of_(order|bounds)_total'
```

Fix the duplicate writer or the clock first (time sync with chrony or NTP on both ends). Only when late data is expected, for example from devices that buffer offline and upload later, set a window that accepts it:

```yaml
storage:
  tsdb:
    out_of_order_time_window: 30m
```

### Memory Grows Until the Process Is Killed

Symptom: the Prometheus process grows until the kernel's out-of-memory killer ends it, usually after a deploy that added labels.

Confirm it is series count, not retention:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.headStats'
```

Find and drop the offending metric or label with the cardinality commands above, then restart. Lowering retention helps disk, not memory: the head block lives in RAM and scales with active series, not with how many days you keep.

### Rule Evaluation Falls Behind

Symptom: `prometheus_rule_group_last_duration_seconds` approaches or exceeds the group's `interval`, `prometheus_rule_group_iterations_missed_total` climbs, and alerts fire late.

Find the slow group:

```console
$ curl -s http://192.0.2.10:9090/metrics | grep prometheus_rule_group_last_duration_seconds
```

Rule groups run concurrently with each other, but rules inside one group run in order. Split a slow group into smaller groups, or simplify the expression; a recording rule that re-aggregates a huge raw series on every tick is the usual culprit. The `concurrent-rule-eval` feature flag, bounded by `--rules.max-concurrent-evals`, also lets independent rules inside a group run in parallel.

### Restart Takes Minutes Before Queries Work

Symptom: after a restart, Prometheus logs WAL replay progress for minutes before it serves queries.

The write-ahead log (WAL) must replay to rebuild the head block in memory. A long replay points at too many active series more often than at slow disk. Reduce series count with the cardinality commands above rather than tuning around the symptom.

### Alertmanager Does Not Notify

Symptom: alerts show `firing` in Prometheus but nothing arrives in Slack, PagerDuty or email.

Confirm Alertmanager received the alert:

```console
$ curl -s http://192.0.2.15:9093/api/v2/alerts | jq
```

Trace the route it should take:

```console
$ amtool config routes test --config.file=alertmanager.yml <label>=<value>
```

If the route is right and nothing arrived, check for an active silence or inhibition first (a silence that matches more than intended is the most common self-inflicted cause), then the receiver's credentials and the Alertmanager logs for a delivery error.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Helm chart | `helm upgrade --install prometheus prometheus-community/kube-prometheus-stack --version 96.2.1 -n monitoring --create-namespace -f values.yaml` |
| Check Helm-installed pods | `kubectl -n monitoring get pods` |
| Start the Compose stack | `docker compose up -d` |
| Validate config | `promtool check config prometheus.yml` |
| Validate rules | `promtool check rules rules/*.yml` |
| Unit test rules | `promtool test rules tests/http_test.yml` |
| Reload without restart | `curl -X POST http://<host>:9090/-/reload` |
| Show running config | `curl -s http://<host>:9090/api/v1/status/config` |
| Instant query | `curl -s -G http://<host>:9090/api/v1/query --data-urlencode 'query=<expr>'` |
| List targets | `curl -s http://<host>:9090/api/v1/targets` |
| List firing alerts | `curl -s http://<host>:9090/api/v1/alerts` |
| Cardinality breakdown | `curl -s http://<host>:9090/api/v1/status/tsdb` |
| Analyze on-disk blocks | `promtool tsdb analyze <data-dir>` |
| Validate Alertmanager config | `amtool check-config alertmanager.yml` |
| Trace a route | `amtool config routes test --config.file=<file> <label>=<value>` |
| Silence an alert | `amtool silence add --duration=<dur> --comment="<why>" <matcher>` |

| Setting | Default | Where |
| --- | --- | --- |
| `scrape_interval` | 1m | `global` or per job |
| `scrape_timeout` | 10s | `global` or per job |
| `evaluation_interval` | 1m | `global` |
| `storage.tsdb.retention.time` | 15d | config file (3.x); flag deprecated |
| `scrape_native_histograms` | false | `global` or per job |
| `--query.lookback-delta` | 5m | flag |
| `--web.enable-lifecycle` | off | flag; enables `/-/reload` |
| Ports | 9090 Prometheus, 9093 Alertmanager, 9100 `node_exporter` | |

## Sources

- [`kube-prometheus-stack` on Artifact Hub](https://artifacthub.io/packages/helm/prometheus-community/kube-prometheus-stack): the Helm chart that installs the Prometheus Operator, Prometheus, Alertmanager and node_exporter together.
- [kube-prometheus](https://github.com/prometheus-operator/kube-prometheus): the pre-built Kubernetes manifests the Deploy Prometheus section applies directly.
- [Prometheus Docker image](https://hub.docker.com/r/prom/prometheus): the official container image used in the minimal server and the Compose deployment.
- Prometheus overview and concepts: [https://prometheus.io/docs/introduction/overview/](https://prometheus.io/docs/introduction/overview/)
- Configuration reference, including scrape, relabel, remote write and TSDB retention settings and their defaults: [https://prometheus.io/docs/prometheus/latest/configuration/configuration/](https://prometheus.io/docs/prometheus/latest/configuration/configuration/)
- PromQL functions, including `histogram_quantile` special cases: [https://prometheus.io/docs/prometheus/latest/querying/functions/](https://prometheus.io/docs/prometheus/latest/querying/functions/)
- HTTP API, including the TSDB stats, config and snapshot endpoints: [https://prometheus.io/docs/prometheus/latest/querying/api/](https://prometheus.io/docs/prometheus/latest/querying/api/)
- Native histograms specification, stability in 3.8 and `scrape_native_histograms`: [https://prometheus.io/docs/specs/native_histograms/](https://prometheus.io/docs/specs/native_histograms/)
- Migrating from 2.x to 3.0: [https://prometheus.io/docs/prometheus/latest/migration/](https://prometheus.io/docs/prometheus/latest/migration/)
- Release cycle and LTS dates: [https://prometheus.io/docs/introduction/release-cycle/](https://prometheus.io/docs/introduction/release-cycle/)
- promtool reference: [https://prometheus.io/docs/prometheus/latest/command-line/promtool/](https://prometheus.io/docs/prometheus/latest/command-line/promtool/)
- Federation: [https://prometheus.io/docs/prometheus/latest/federation/](https://prometheus.io/docs/prometheus/latest/federation/)
- Alertmanager configuration reference: [https://prometheus.io/docs/alerting/latest/configuration/](https://prometheus.io/docs/alerting/latest/configuration/)
- Alertmanager repository and `amtool` usage: [https://github.com/prometheus/alertmanager](https://github.com/prometheus/alertmanager)
- Prometheus releases and changelog: [https://github.com/prometheus/prometheus/releases](https://github.com/prometheus/prometheus/releases)
