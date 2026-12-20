---
title: "Prometheus Field Manual"
description: "Run Prometheus 3.x: scrape configuration, PromQL for operators, recording and alerting rules, Alertmanager routing, federation, remote write and cardinality control."
sidebar:
  label: "Prometheus"
  order: 101
---

Download the [Prometheus PDF](/field-manuals/prometheus.pdf) for offline use, the [EPUB](/field-manuals/epub/prometheus.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#prometheus-field-manual).

## About This Manual

Use this manual to deploy Prometheus, query its metrics, configure recording and alerting rules and route alerts, and to keep the server healthy through cardinality control, remote write and upgrades. Other manuals in this library point here for PromQL and alerting rules. You need a shell, `curl` and `jq` ([the jq and yq manual](/docs/jq_yq/)); the Kubernetes examples assume a working cluster and `kubectl` ([the Kubernetes manual](/docs/kubernetes/)). Start with [Run a Minimal Server](#run-a-minimal-server), or jump to [Failure Modes and Fixes](#failure-modes-and-fixes) during an incident.

It was written against **Prometheus 3.16.0** (released 2026-11-05) and the **Prometheus 3.13 long-term support (LTS) line** (3.13.7, released 2026-12-09, supported until 2027-07-31), with **Alertmanager 0.35.1** (released 2026-11-24). Prometheus 3.17.0 became the current stable release on 2026-12-10. The Helm chart and the Compose example in Deploy Prometheus install 3.17.0; the Helm section shows how to pin 3.16.0 instead. Every version, flag, default and command was checked against the official Prometheus documentation, the [`kube-prometheus-stack` chart](https://artifacthub.io/packages/helm/prometheus-community/kube-prometheus-stack) (version 96.2.1) and GitHub releases on 2026-12-12. Examples use documentation addresses (192.0.2.0/24) and `example.org` names; placeholders sit in angle brackets.

## Prometheus Architecture and Core Concepts

Prometheus is a monitoring server. It collects numeric measurements from your systems, stores them on local disk as time series, and lets you query them and alert on them. It is a Cloud Native Computing Foundation (CNCF) graduated project and the default metrics system in most Kubernetes platforms.

Prometheus pulls data. Each application or agent that you want to watch serves a plain-text page, usually at `/metrics` over HTTP, that lists its current values. An **exporter** is a small program that serves that page for a system that cannot do it natively. For example, `node_exporter` serves the CPU, memory and disk values of a Linux host. Prometheus fetches (**scrapes**) every configured page on a fixed interval. It stores the values in its own time series database (the **TSDB**) and evaluates rules against the stored data. When an alerting rule fires, Prometheus sends the alert to **Alertmanager**, a separate program that groups, silences and delivers notifications. Grafana or the built-in web UI draws the graphs; [the Grafana manual](/docs/grafana/) covers dashboards, and [the Observability manual](/docs/observability/) covers the wider metrics, logs and traces stack. The figure shows who connects to whom.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/prometheus-light.svg" alt="Prometheus in three lanes: the targets, the monitoring server, and the consumers. In the targets lane, node_exporter serves host values on port 9100 and an application serves its own values on /metrics at port 8080. Prometheus, on port 9090, pulls: it connects out to each target and scrapes it on a fixed interval, every 15 seconds in this manual, and writes the samples to its TSDB on local disk, kept 15 days by default. It evaluates its rules and sends firing alerts to Alertmanager on port 9093, which delivers notifications to a receiver such as Slack or email. Grafana or the web UI sends PromQL queries to Prometheus." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/prometheus-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Every scrape arrow starts at Prometheus: a target only serves a page and never sends data on its own. The samples stay in the TSDB on the server's local disk.</figcaption>
</figure>

Here is a concrete example. `node_exporter` on a host at 192.0.2.11 serves a line like `node_filesystem_avail_bytes{mountpoint="/"} 4.2e+10` (42 GB free). Prometheus scrapes it every 15 seconds. You can then ask "how fast is free space on `/` going down?" and page someone before it reaches zero.

The rest of the manual depends on four ideas:

- **Time series.** Each series is a metric name plus a set of key-value **labels**, for example `http_requests_total{job="api", code="500"}`. Every distinct label combination is its own series, with its own list of timestamped samples.
- **Metric types.** A **counter** only goes up, and resets to zero when the process restarts (for example, requests served). A **gauge** goes up and down (for example, memory in use). A **histogram** counts observations into buckets so that you can estimate percentiles. It comes in a classic form (one series per bucket) and a native form (the whole distribution in one sample). A **summary** computes quantiles in the client. Everything else, including recording rules, derives from these four types.
- **PromQL** is the query language. Dashboards, alerts and recording rules are all PromQL expressions.
- **Pull, not push.** Prometheus decides when to scrape. A target that Prometheus cannot reach shows up as `up == 0`, and you can alert on that value.

Prometheus is not long-term or clustered storage. One server keeps data on its own disk, 15 days by default. For longer retention or a view across many servers, you federate servers or remote write to a backend; [Federation and Remote Write](#federation-and-remote-write) covers both. To instrument applications with vendor-neutral SDKs and send metrics through a collector, see [the OpenTelemetry manual](/docs/opentelemetry/). Prometheus 3.x can also receive OpenTelemetry Protocol (OTLP) metrics directly when you start it with `--web.enable-otlp-receiver`.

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

If you leave them out, `scrape_interval` defaults to 1m and `scrape_timeout` defaults to 10s. In the 3.x line, retention moved into the configuration file. The older `--storage.tsdb.retention.time` and `--storage.tsdb.retention.size` flags still work but are deprecated, and the file setting wins when both are present. Without either, Prometheus keeps 15 days.

Run the server in a container from the directory that holds the file ([the Docker manual](/docs/docker/) covers containers). Arguments after the image name replace the image's default arguments. For that reason the command repeats `--config.file` and `--storage.tsdb.path`, and it adds `--web.enable-lifecycle`. That flag turns on two HTTP endpoints: `/-/reload` reloads the configuration, and `/-/quit` shuts the server down. Anyone who can reach the port can call either, so the lab publishes the port on the loopback address only:

```console
$ docker run -d --name prometheus -p 127.0.0.1:9090:9090 -v "$PWD/prometheus.yml:/etc/prometheus/prometheus.yml:ro" -v prometheus-data:/prometheus prom/prometheus:v3.16.0 --config.file=/etc/prometheus/prometheus.yml --storage.tsdb.path=/prometheus --web.enable-lifecycle
```

Confirm that the server is up and report its version. The command prints `"3.16.0"`:

```console
$ curl -s http://localhost:9090/api/v1/status/buildinfo | jq '.data.version'
```

The web UI is at `http://localhost:9090`. You can type every PromQL expression in this manual into its query box.

For hosts without containers, the release tarballs on GitHub contain the `prometheus` and `promtool` binaries. Run them under a systemd unit as described in [the Linux systemd manual](/docs/linux_systemd/). The PromQL and the rules in this manual are the same wherever the server runs.

## Deploy Prometheus

The container command above is enough to learn PromQL. It has no Alertmanager, no automatic discovery of Kubernetes targets, and nothing that survives a host rebuild. For a cluster or a host that you keep, use one of the three paths below.

### On Kubernetes With Helm

Choose [Helm](/docs/helm/) when Prometheus runs on Kubernetes and you want it to find scrape targets from Kubernetes objects instead of a `prometheus.yml` that you edit by hand. The chart for this is [`prometheus-community/kube-prometheus-stack`](https://artifacthub.io/packages/helm/prometheus-community/kube-prometheus-stack), published by prometheus-community, the project's home for Helm charts. It installs these parts together:

- The **Prometheus Operator**, a Kubernetes controller that creates and configures Prometheus and Alertmanager from custom resources. A **custom resource definition (CRD)** adds a new object type to the Kubernetes API.
- A `Prometheus` custom resource, which the Operator turns into a running Prometheus server.
- Alertmanager, `node_exporter` on every node, and kube-state-metrics, which turns the state of Kubernetes objects (Deployments, Pods, Nodes) into metrics.
- Grafana, which you do not need here. [The Grafana manual](/docs/grafana/) covers deploying Grafana on its own.

With the Operator, you add a scrape target by creating a **`ServiceMonitor`** or **`PodMonitor`** object. These are custom resources that tell the Operator which Services or Pods to scrape. [Scrape a Kubernetes Service With a ServiceMonitor](#scrape-a-kubernetes-service-with-a-servicemonitor) shows one.

If you want a server with no Operator and no CRDs, the smaller [`prometheus-community/prometheus`](https://artifacthub.io/packages/helm/prometheus-community/prometheus) chart installs Prometheus and Alertmanager from a `prometheus.yml` that you manage by hand, closer to the minimal server above.

Add the chart repository:

```console
$ helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
```

Fetch the current index:

```console
$ helm repo update
```

Save only the settings you need to change in a values file. `grafana.enabled: false` skips the bundled Grafana. `prometheus.prometheusSpec.retention` sets 30 days, the same as the minimal server; the chart's own default is 10 days:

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

Without a `storageSpec`, the Operator stores the TSDB in an `emptyDir` volume, which Kubernetes deletes with the pod. A pod is deleted on every upgrade and every move to another node, so the data is lost each time. To keep data, add a `PersistentVolumeClaim` template under `prometheus.prometheusSpec` in the same file. Size it from your retention and series count:

```yaml
prometheus:
  prometheusSpec:
    storageSpec:
      volumeClaimTemplate:
        spec:
          accessModes: ["ReadWriteOnce"]
          resources:
            requests:
              storage: 50Gi
```

Chart version 96.2.1 pins the Prometheus Operator at v0.95.2. It installs Prometheus 3.17.0 and Alertmanager 0.35.1 by default. To match this manual's 3.16.0 baseline instead, add `prometheus.prometheusSpec.image.tag: v3.16.0-distroless` to the values file.

Install the chart into its own namespace:

```console
$ helm upgrade --install prometheus prometheus-community/kube-prometheus-stack --version 96.2.1 --namespace monitoring --create-namespace -f values.yaml
```

Confirm that every pod is running:

```console
$ kubectl -n monitoring get pods
```

Confirm that the Operator reconciled the `Prometheus` custom resource:

```console
$ kubectl -n monitoring get prometheus
```

The chart names the Prometheus Service after the release. With the release name `prometheus`, the Service is `prometheus-kube-prometheus-prometheus`. Forward it to your workstation so that the web UI and every `curl` command in this manual work at `http://localhost:9090`:

```console
$ kubectl -n monitoring port-forward svc/prometheus-kube-prometheus-prometheus 9090:9090
```

### On Kubernetes With Manifests

The chart above packages [kube-prometheus](https://github.com/prometheus-operator/kube-prometheus). That project also publishes ready-to-apply manifests for the same stack: the Operator, its CRDs, `Prometheus`, Alertmanager, `node_exporter` and kube-state-metrics. Clone a release branch, not `main`, which the project calls experimental. Pick the branch that supports your Kubernetes version from the compatibility table in the project README. `release-0.19` supports Kubernetes 1.35 to 1.37 and installs Prometheus 3.14.0.

Clone the release branch:

```console
$ git clone --depth 1 --branch release-0.19 https://github.com/prometheus-operator/kube-prometheus.git
```

Apply the `setup` directory first, so that the CRDs exist before the objects that use them:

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

Confirm that every pod is running, the same check as the Helm path:

```console
$ kubectl -n monitoring get pods
```

The Prometheus Service in these manifests is `prometheus-k8s`. Forward it to your workstation:

```console
$ kubectl -n monitoring port-forward svc/prometheus-k8s 9090:9090
```

Do not write a bare Deployment for Prometheus by hand. A hand-written copy loses the Operator's configuration reload and the generated scrape configuration that `ServiceMonitor` objects depend on. Use the manifests above or the Helm chart.

### With Docker Compose

For a single host with no Kubernetes, run the same image from a `compose.yaml` file instead of a bare `docker run`. The file adds a named volume for the TSDB and a health check. It reuses the `prometheus.yml` from [Run a Minimal Server](#run-a-minimal-server). The health check uses `wget`, which the default image includes; the `-distroless` image variants do not include it.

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
      - "127.0.0.1:9090:9090"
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

Confirm that the container is healthy:

```console
$ docker compose ps
```

Confirm that the server answers and report its version. The command prints `"3.17.0"`:

```console
$ curl -s http://localhost:9090/api/v1/status/buildinfo | jq '.data.version'
```

After you write an `alertmanager.yml`, add Alertmanager to the same file as its own service. [Alertmanager Routing](#alertmanager-routing) covers that file.

These three paths are a lab starting point. For production, add persistent storage sized from your real retention and query load, run Alertmanager with its own replicas and routing, and keep credentials for remote write and notification receivers out of the values file. [The Secrets manual](/docs/secrets/) covers where credentials belong.

## Tell Prometheus What to Scrape

With a server running, the next step is to tell it what to scrape. Each entry under `scrape_configs` is a **job**: a name, an interval, a path, and a way to find targets. Static targets suit a lab. Service discovery (Kubernetes, Consul, DNS, or a file that Prometheus watches) replaces `static_configs` anywhere targets come and go.

### Scrape Fixed Hosts

This job scrapes two hosts that run `node_exporter` and adds an `env` label to every series from them:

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

`scrape_timeout` cannot be longer than `scrape_interval`. Prometheus rejects the configuration if it is.

### Discover Kubernetes Pods

This job uses Kubernetes pod discovery to scrape any pod that opts in with the annotation `prometheus.io/scrape: "true"`. Use it when you run Prometheus from a plain `prometheus.yml`; with the Operator, use a `ServiceMonitor` (next section) instead.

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

The `relabel_configs` rules in this job are explained in [Keep or Drop Targets, Labels and Metrics](#keep-or-drop-targets-labels-and-metrics).

### Scrape a Kubernetes Service With a ServiceMonitor

With the Prometheus Operator (both Kubernetes paths in Deploy Prometheus), you do not edit `prometheus.yml`. You create a `ServiceMonitor`, and the Operator writes the scrape configuration for you. A `ServiceMonitor` selects Services by label and scrapes the endpoints behind a named Service port.

This example scrapes every Service labeled `app: api` on its port named `http-metrics`. The `release: prometheus` label matters for the Helm chart: by default, the chart's Prometheus only selects `ServiceMonitor` objects that carry the label `release: <helm-release-name>`.

```yaml
# servicemonitor.yaml
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: api
  namespace: <app-namespace>
  labels:
    release: prometheus
spec:
  selector:
    matchLabels:
      app: api
  endpoints:
    - port: http-metrics
      path: /metrics
      interval: 30s
```

Apply it:

```console
$ kubectl apply -f servicemonitor.yaml
```

Within a minute or two, the target appears in the targets list. With the port-forward from Deploy Prometheus running, check the list:

```console
$ curl -s http://localhost:9090/api/v1/targets | jq '.data.activeTargets[] | select(.labels.service=="<service-name>") | {scrapeUrl, health, lastError}'
```

If nothing appears, see [A ServiceMonitor Target Never Appears](#a-servicemonitor-target-never-appears).

### Keep or Drop Targets, Labels and Metrics

**Relabeling** rewrites labels with rules. It runs at two points:

- `relabel_configs` run before the scrape. They see the discovery metadata (labels that start with `__meta_`) and the target's own `__address__` and `__scheme__`. They decide what gets scraped and which labels the target gets.
- `metric_relabel_configs` run after the scrape, on the samples that came back. Use them to drop high-cardinality labels or whole metrics before they reach storage.

Relabeling regular expressions are anchored at both ends: `regex: api` matches `api` but not `api-v2`.

Prefer fixing the instrumentation, or dropping the offending metric as shown below. Dropping a label is safe only when the labels that remain still tell every series apart. Relabeling does not add colliding series together: if two series differ only in the dropped label, they collapse into one label set, and Prometheus keeps one and rejects the other's samples. Before you drop a label, check for collisions. This query lists the label sets of `app_requests_total` that would hold more than one series once `request_id` is gone; an empty result means the drop is safe for that metric:

```text
count without (request_id) (app_requests_total{request_id!=""}) > 1
```

To drop a noisy label after scraping, use the `labeldrop` action. It matches `regex` against label names and takes no `source_labels`:

```yaml
scrape_configs:
  - job_name: app
    static_configs:
      - targets: [192.0.2.20:8080]
    metric_relabel_configs:
      - regex: request_id
        action: labeldrop
```

To drop whole metrics that you do not want stored, match on the metric name, which Prometheus holds in the `__name__` label:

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

### Scrape Native Histograms

Native histograms are stable since Prometheus 3.8, but scraping them is still opt in. Set `scrape_native_histograms: true` globally or per job. During a migration, add `always_scrape_classic_histograms: true` to store both forms. The old `--enable-feature=native-histograms` flag does nothing from 3.9 onward.

### Validate and Reload the Configuration

Validate a configuration file before you reload or restart the server with it:

```console
$ promtool check config prometheus.yml
```

Reload a running server without a restart. This needs the `--web.enable-lifecycle` flag, which also enables the `/-/quit` shutdown endpoint, so allow only operators to reach the port on a server you keep:

```console
$ curl -X POST http://192.0.2.10:9090/-/reload
```

Without that flag, send the `SIGHUP` signal to the process instead:

```console
$ sudo kill -HUP <pid>
```

## PromQL for Operators

Once data is flowing, PromQL is how you read it. Two kinds of result matter:

- An **instant vector** is one sample per series at one timestamp. `up{job="node"}` returns one.
- A **range vector** is a window of samples per series, written with a duration in brackets: `up{job="node"}[5m]`.

Functions that take a range (`rate`, `increase`, `avg_over_time`) return an instant vector. Graphs, alert expressions and recording rules all end as instant vectors.

The rule that matters most is **rate before aggregate**. `sum(rate(x[5m]))` is correct. `rate(sum(x)[5m:])`, a **subquery** that sums first and then takes the rate, hides counter resets inside the sum and gives wrong answers. Apply `rate()` or `increase()` first, then `sum`, `avg` or another aggregation on top.

You can run every expression in this section in the web UI at `http://<host>:9090`, or through the HTTP API as shown in [Failure Modes and Fixes](#failure-modes-and-fixes).

### Rates From Counters With `rate()` and `increase()`

A raw counter value, such as 1,204,331 requests since the process started, tells you little. You almost always want how fast it is growing. `rate()` gives the per-second rate over a window, the default shape for dashboards and alerts on a counter:

```text
rate(http_requests_total[5m])
```

`rate()` adjusts for counter resets (a process restart sets the counter to zero) and extrapolates to the edges of the window. Use a window at least four times your scrape interval, so that the window still holds at least two samples when one or two scrapes fail. With a 15s scrape interval, `[1m]` is the minimum and `[5m]` is a common choice.

`increase()` gives the total over the window instead of a per-second value, which is easier for a person to read:

```text
increase(http_requests_total[1h])
```

`increase()` is `rate()` multiplied by the number of seconds in the window. Use it for display. Use `rate()` inside recording rules and in further arithmetic.

`irate()` uses only the last two samples in the window. It reacts faster to spikes and is noisier. Use it for ad hoc graphs of fast-moving counters. Never use it in an alert, because a single odd sample can trigger or clear the alert.

```text
irate(http_requests_total[5m])
```

### Percentiles With `histogram_quantile()`

`histogram_quantile()` estimates a quantile from a histogram. A quantile is a number from 0 to 1, so 0.99 is the 99th percentile (p99): 99 percent of requests were faster than this value. The two histogram forms are written differently.

A classic histogram stores one series per bucket. The series name has a `_bucket` suffix and an `le` (less than or equal) label that holds the bucket's upper bound. Keep `le` through any aggregation, or the function has no buckets to interpolate between:

```text
histogram_quantile(0.99, sum by (le, job) (rate(http_request_duration_seconds_bucket[5m])))
```

A native histogram holds the whole distribution in one sample. It has no `_bucket` suffix and no `le` label to keep:

```text
histogram_quantile(0.99, sum by (job) (rate(http_request_duration_seconds[5m])))
```

The function returns `NaN` (not a number) when the window had zero observations. That is the usual reason a latency panel goes blank on an idle service. For classic histograms, it also returns `NaN` when there are fewer than two buckets or when the highest bucket's bound is not `+Inf`.

Prometheus 3.0 normalizes `le` and `quantile` label values to floating-point numbers, so `le="1"` is stored as `le="1.0"`. A rule or dashboard that matches `le="1"` exactly stops matching after an upgrade from 2.x.

### Aggregate Series With `by` and `without`

Aggregation operators combine many series into fewer by grouping on labels. `by` keeps only the labels you name. `without` removes only the labels you name and keeps the rest.

Sum, keeping only `job`:

```text
sum by (job) (rate(http_requests_total[5m]))
```

Sum, removing `instance` and keeping every other label:

```text
sum without (instance) (rate(http_requests_total[5m]))
```

Other aggregators you use often: `avg`, `max`, `min`, `count` (the number of series, not their values), `topk(n, ...)`, `bottomk(n, ...)`, and `group` (always returns 1, useful to test whether a series exists).

### The Ten Queries That Answer Most Questions

These queries answer the questions asked most often during an incident. The `node_` metrics come from `node_exporter`; the `http_` metrics are typical application metrics, so replace the names with the ones your services expose.

1. Are any targets down right now:

```text
up == 0
```

2. Request error ratio over 5 minutes. This is the standard service level objective (SLO) ratio, bad requests divided by all requests:

```text
(sum(rate(http_requests_total{code=~"5.."}[5m])) or vector(0)) / sum(rate(http_requests_total[5m]))
```

The `or vector(0)` turns "no 5xx series" into a ratio of 0 instead of an empty result. With no traffic at all, the denominator is empty and so is the result; handle that case separately, for example with `absent()`.

3. 99th percentile (p99) latency from a classic histogram:

```text
histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))
```

4. Request rate by job, the shape of most top-level dashboard panels:

```text
sum by (job) (rate(http_requests_total[5m]))
```

5. Fraction of CPU time busy per instance:

```text
1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m]))
```

6. Fraction of memory still available:

```text
node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes
```

7. Filesystems with less than 10 percent free:

```text
node_filesystem_avail_bytes / node_filesystem_size_bytes < 0.10
```

8. How many scrape targets exist per job, and how many are healthy:

```text
count by (job) (up)
```

```text
sum by (job) (up)
```

Use `sum`, not `count by (job) (up == 1)`: the comparison filters out unhealthy targets, so a job whose targets are all down disappears from the result instead of showing 0.

9. Disk fill forecast: will this filesystem reach zero in the next 4 hours, based on the trend of the last hour:

```text
predict_linear(node_filesystem_avail_bytes[1h], 4 * 3600) < 0
```

10. The 10 series with the highest request rate right now, to see what is causing a high total:

```text
topk(10, rate(http_requests_total[5m]))
```

### Other Functions: `absent()`, `clamp_max()` and `label_replace()`

`absent()` returns a single sample with value 1 when the selector matches nothing, and returns nothing when the selector matches something. It is the standard way to alert on a metric or target that disappeared, as opposed to one whose value is bad:

```text
absent(up{job="critical-exporter"})
```

`clamp_min()` and `clamp_max()` limit a value. For example, keep a ratio inside 0 to 1 when floating-point rounding pushes it slightly over:

```text
clamp_max(sum(rate(errors_total[5m])) / sum(rate(requests_total[5m])), 1)
```

`label_replace()` creates a new label from an existing one with a regular expression. Use it to join series whose labels are similar but not identical. This example copies `api` from `job="api-prod"` into a new `job_short` label:

```text
label_replace(up, "job_short", "$1", "job", "(.*)-prod")
```

## Recording and Alerting Rules

A query that you run by hand becomes a rule when you want Prometheus to evaluate it all the time. There are two kinds:

- A **recording rule** precomputes an expensive or often-used query and stores the result as a new series that is cheap to query.
- An **alerting rule** evaluates an expression on a schedule and fires when the expression stays true for the `for` duration.

Both kinds live in rule files. The `rule_files` setting in `prometheus.yml` lists those files. Inside a file, rules sit in **groups**; all rules in a group share an evaluation interval.

### Write a Rule File

This file records a request rate and an error ratio per job, then alerts when the error ratio stays above 5 percent for 10 minutes:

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
          (
            sum by (job) (rate(http_requests_total{code=~"5.."}[5m]))
            or on (job)
            0 * sum by (job) (rate(http_requests_total[5m]))
          )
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

The error ratio adds `or on (job) 0 * ...` so that a job with traffic but no 5xx series records 0 instead of nothing. A job with no traffic at all still records nothing.

Point the server at the rule files in `prometheus.yml`. The path is the one inside the container in the lab below:

```yaml
rule_files:
  - /etc/prometheus/rules/*.yml
```

The container from [Run a Minimal Server](#run-a-minimal-server) mounts only `prometheus.yml`, so it cannot see `rules/http.yml`. Mounts are fixed when a container is created, so remove the container; the data stays in the `prometheus-data` volume:

```console
$ docker rm -f prometheus
```

Create it again with the `rules` directory mounted read-only:

```console
$ docker run -d --name prometheus -p 127.0.0.1:9090:9090 -v "$PWD/prometheus.yml:/etc/prometheus/prometheus.yml:ro" -v "$PWD/rules:/etc/prometheus/rules:ro" -v prometheus-data:/prometheus prom/prometheus:v3.16.0 --config.file=/etc/prometheus/prometheus.yml --storage.tsdb.path=/prometheus --web.enable-lifecycle
```

With Docker Compose, add `- ./rules:/etc/prometheus/rules:ro` under `volumes` and run `docker compose up -d` again. Check the rule file with the `promtool` from the same image, so the versions match:

```console
$ docker run --rm --entrypoint promtool -v "$PWD:/work" -w /work prom/prometheus:v3.16.0 check rules rules/http.yml
```

Confirm that the server loaded the group. The command prints `"http-slo"`:

```console
$ curl -s http://localhost:9090/api/v1/rules | jq '.data.groups[].name'
```

After later edits to the rule file, reload with `curl -X POST http://localhost:9090/-/reload` instead of recreating the container.

Recording rule names follow the convention `level:metric:operations`, for example `job:http_requests:rate5m`. Read left to right, the parts are the aggregation level (`job`), the base metric (`http_requests`) and the operations applied (`rate5m`). Prometheus does not enforce the convention, but dashboards built on it stay readable.

With the Prometheus Operator, rules go in a `PrometheusRule` custom resource instead of a file. The `spec.groups` field takes the same groups as a rule file. The Helm chart selects `PrometheusRule` objects with the same `release: <helm-release-name>` label that it uses for `ServiceMonitor` objects. This example holds the error ratio recording rule and the alerting rule from the file above:

```yaml
# prometheusrule.yaml
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: http-slo
  namespace: monitoring
  labels:
    release: prometheus
spec:
  groups:
    - name: http-slo
      interval: 30s
      rules:
        - record: job:http_errors:ratio5m
          expr: >
            (
              sum by (job) (rate(http_requests_total{code=~"5.."}[5m]))
              or on (job)
              0 * sum by (job) (rate(http_requests_total[5m]))
            )
            /
            sum by (job) (rate(http_requests_total[5m]))
        - alert: HighErrorRatio
          expr: job:http_errors:ratio5m > 0.05
          for: 10m
          labels:
            severity: page
```

Apply it:

```console
$ kubectl apply -f prometheusrule.yaml
```

### Choose the `for` Duration

`for` separates a short spike from a real incident. While the expression is true but the `for` time has not passed, the alert is `pending`. After that, it is `firing`. A short `for` (or none) pages on a single bad evaluation. A long `for` delays the page for a real outage. Set it to how long the condition must hold before a person should act, usually 2 to 15 minutes for a service-level alert. For alerts based on how fast a service uses its error budget, see [Alert on Burn Rate in the Observability manual](/docs/observability/#alert-on-burn-rate).

### Test Rules With `promtool`

Check rule files for syntax errors and duplicate rules (the default lint check):

```console
$ promtool check rules rules/http.yml
```

Test rules against synthetic input before they reach production. Keep test files outside the `rule_files` pattern, so that the server does not try to load them as rules. This test feeds job `api` a steady error ratio of about 9 percent (10 errors for every 110 requests). It expects the alert to be pending, not firing, at 5 minutes, and firing at 16 minutes. It also feeds job `web` traffic with no errors and expects its recorded ratio to be 0, not missing:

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
      - series: 'http_requests_total{job="web",code="200"}'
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
    promql_expr_test:
      - expr: job:http_errors:ratio5m{job="web"}
        eval_time: 16m
        exp_samples:
          - labels: 'job:http_errors:ratio5m{job="web"}'
            value: 0
```

In `values`, `0+10x40` means "start at 0 and add 10 on each of 40 steps", one step per `interval`.

Run the test:

```console
$ promtool test rules tests/http_test.yml
```

List the alerts that are firing or pending on a live server:

```console
$ curl -s http://192.0.2.10:9090/api/v1/alerts | jq
```

Grafana can also evaluate alert rules itself, against any of its data sources. Keep rules about Prometheus data in Prometheus rule files, where `promtool` can test them, unless your team uses Grafana alerting as its standard. [The Grafana manual](/docs/grafana/) covers that path.

## Alertmanager Routing

Prometheus decides when an alert fires. Alertmanager decides who receives it. Prometheus sends firing alerts to Alertmanager over HTTP. Alertmanager groups them, applies silences and inhibitions (both explained below), and delivers notifications to **receivers**, the destinations such as Slack, PagerDuty or email.

### Connect Prometheus to Alertmanager

Point Prometheus at Alertmanager in `prometheus.yml`:

```yaml
alerting:
  alertmanagers:
    - static_configs:
        - targets: [192.0.2.15:9093]
```

The Helm chart and the kube-prometheus manifests make this connection for you.

### Write the Routing Tree

The routing configuration is one tree. The top-level `route` matches every alert. Child `routes` narrow the match with label matchers. An alert stops at the first child that matches, unless that child sets `continue: true`.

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

Slack receivers need a webhook URL, either per receiver (`api_url`) or once in `global.slack_api_url`. Without one, the configuration fails validation. Keep the real URL and the PagerDuty key out of Git. Alertmanager can read them from files with `slack_api_url_file` and `routing_key_file` (see [the Secrets manual](/docs/secrets/)).

The four timing settings control how often people are notified:

- `group_by` puts alerts that share these labels into one notification.
- `group_wait` holds a new group for a short time to collect related alerts before the first notification.
- `group_interval` sets how often Alertmanager sends updates for a group that already notified.
- `repeat_interval` sets how often an unresolved group notifies again.

`matchers` is the current syntax for label matching (`label = "value"` or `label =~ "regex"`). The older `match` and `match_re` maps still load but are deprecated, so write new routes with `matchers`.

An **inhibit rule** mutes a target alert while a matching source alert fires. In the example, a `critical` alert mutes the `warning` alerts with the same `alertname` and `job`, so one outage does not also send a separate notification for every warning it causes. `equal` names the labels that must match between the two alerts.

### Test Routes and Manage Silences

Validate the configuration:

```console
$ amtool check-config alertmanager.yml
```

Show which receiver an alert with given labels would reach, without sending anything. With the configuration above, this prints `oncall-pager`, because the `severity` route matches first and does not set `continue`:

```console
$ amtool config routes test --config.file=alertmanager.yml severity=page team=payments
```

List current alerts:

```console
$ amtool alert query --alertmanager.url=http://192.0.2.15:9093
```

A **silence** mutes notifications for alerts that match its labels until it expires. List active silences:

```console
$ amtool silence query --alertmanager.url=http://192.0.2.15:9093
```

Silence a known issue for a fixed time instead of letting it page. Add a comment that tells the next person why:

```console
$ amtool silence add --alertmanager.url=http://192.0.2.15:9093 --duration=2h --comment="disk replacement scheduled" alertname="DiskFillingUp" instance="192.0.2.12:9100"
```

## Federation and Remote Write

One server eventually needs data from other servers, or needs to keep data longer than its disk allows. Federation and remote write solve different parts of that problem:

- **Federation** lets one Prometheus scrape a selected set of another Prometheus's series. Use it for a summary view across several servers.
- **Remote write** sends every ingested sample from a server to a separate backend for long-term or cross-cluster storage.

### Federation

Every Prometheus server serves a `/federate` endpoint. The server that scrapes it passes one or more `match[]` selectors that name the series it wants:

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

`honor_labels: true` keeps the labels from the source server. Without it, the federating server's own target labels overwrite them, and you lose the labels that tell you which source server a series came from.

Federate recording rule output (the `job:*` names above), not raw high-cardinality series. Federation transfers every matched series on every interval. Pulling raw series over a slow link between sites multiplies the cost at both ends, for data that a recording rule already summarized.

### Remote Write

Remote write sends samples to an external endpoint while Prometheus also stores them locally. Prometheus sends in parallel through **shards**, which are separate sending queues. The `queue_config` values below are the defaults, shown so that you know which settings exist:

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

`write_relabel_configs` applies only to what leaves through this remote write target. It is the cheapest place to stop sending noisy internal metrics to a backend that charges per sample, and it does not change local retention.

Watch two metrics. `prometheus_remote_storage_shards` shows how many shards are running. `prometheus_remote_storage_samples_pending` shows how many samples wait to be sent. If the pending count keeps rising while shards stay at `max_shards`, this sending path cannot keep up. Before you change concurrency or blame the backend, compare send latency, retries and response codes with the sender's CPU and network saturation and with the receiver's capacity.

Remote write sends the Remote Write 1.0 message format by default. Set `protobuf_message: io.prometheus.write.v2.Request` for Remote Write 2.0, which also carries metadata and native histograms. Do this only after you confirm that your backend accepts 2.0. To send native histograms over Remote Write 1.0, set `send_native_histograms: true`.

## Control Cardinality

**Cardinality** is the number of unique label combinations that a metric name produces. Every combination is its own series and uses its own memory in the **head block**, which holds the most recent two hours or so of data in RAM. A label with unlimited values (a user ID, a request ID, a raw URL path, a UUID) turns one metric into millions of series. This is the most common reason a Prometheus server runs out of memory.

For example, `http_requests_total` with labels `method` (4 values) and `code` (5 values) produces up to 20 series. Add a `user_id` label with 100,000 users and it can produce 2,000,000.

Show the metric names with the most series right now. The endpoint returns the top 10 per list by default; add `?limit=<n>` for more:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.seriesCountByMetricName'
```

Show the label names with the most distinct values. This points at the label that drives the count:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.labelValueCountByLabelName'
```

Analyze the blocks on disk directly. This works even when the API is slow or the server is overloaded. Replace the path with your data directory (`/prometheus` in the official container image):

```console
$ promtool tsdb analyze /var/lib/prometheus/data
```

Follow these guidelines:

- Never put a user ID, session ID, request ID, email address, raw path, or any other unlimited value into a label.
- Keep labels that hold a fixed set of values (status code, method, result) to the few values they have.
- Group continuous values into ranges before they become labels.
- Fix the instrumentation first. Otherwise use `metric_relabel_configs` with `drop` to stop a bad metric at scrape time, or `labeldrop` only after the collision check in [Keep or Drop Targets, Labels and Metrics](#keep-or-drop-targets-labels-and-metrics). Once a series is in the TSDB, the memory is already used.

## Upgrades and Long-Term Support

Prometheus ships a minor release about every six weeks, and the project names one release each year as long-term support (LTS). An LTS line receives fixes for high-severity security issues (a Common Vulnerability Scoring System, CVSS, score of 7.0 or higher) and selected bug fixes for about a year. Experimental and unstable features are excluded. Consecutive LTS lines overlap by at least a month.

### Choose a Release Line

| Line | Released | Supported until | Status on 2026-12-12 |
| --- | --- | --- | --- |
| 3.5 LTS | 2025-07-14 | 2026-07-31 | End of life |
| 3.13 LTS | 2026-07-01 | 2027-07-31 | Supported |
| 3.16 | 2026-11-05 | Until the next minor | Replaced by 3.17 |
| 3.17 | 2026-12-10 | Until the next minor | Current stable |

Run the LTS line when you want fewer upgrades. Run the latest minor when you need new features. In both cases, read the release notes for every version you skip.

### Upgrade From Prometheus 2 to Prometheus 3

If you still run 2.x, upgrade to 2.55 first. The TSDB format changed in 2.55, and only 2.55 or newer can read a 3.x data directory, so 2.55 is the only safe rollback target. These 3.0 changes are the most likely to break an existing setup:

- **Range selectors exclude their start.** A `[5m]` window no longer includes a sample exactly at its start, so some subqueries return one point fewer.
- **`le` and `quantile` values are floating-point numbers**, as described in [Percentiles With `histogram_quantile()`](#percentiles-with-histogram_quantile).
- **Scrapes fail on a missing or invalid `Content-Type` header** instead of assuming the text format. Set `fallback_scrape_protocol` on jobs whose exporters send a wrong or missing header.
- **UTF-8 metric and label names are allowed.** Set `metric_name_validation_scheme: legacy` to keep the old character rules.
- **`.` in a regular expression now matches a newline.**
- **Flags moved.** Agent mode is `--agent`, the remote write receiver is `--web.enable-remote-write-receiver`, and the `holt_winters` function is now the experimental `double_exponential_smoothing`.
- **Alertmanager API v1 is gone.** Prometheus 3 needs Alertmanager 0.16 or later, on API v2.

### Back Up Before an Upgrade

Back up the data directory before a major upgrade. Use the snapshot API, so that you copy a consistent set of blocks. The API needs the `--web.enable-admin-api` flag, which is off by default; the admin API can also delete data, so enable it only where the API is not reachable by untrusted clients. [The Backup and Recovery manual](/docs/backup_recovery/) covers where to keep the copy.

Take a snapshot. The response names a new directory under `<data-dir>/snapshots/`; copy that directory off the host:

```console
$ curl -s -X POST http://192.0.2.10:9090/api/v1/admin/tsdb/snapshot
```

## Failure Modes and Fixes

Start every investigation with three checks, in this order, before you change anything. On Kubernetes, start the port-forward from [Deploy Prometheus](#deploy-prometheus) and replace `192.0.2.10` with `localhost`.

Confirm that the server is up and report its build:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/buildinfo | jq
```

Confirm that the target you care about is being scraped:

```console
$ curl -s http://192.0.2.10:9090/api/v1/targets | jq '.data.activeTargets[] | select(.labels.job=="<job>") | {instance: .labels.instance, health: .health, lastError: .lastError}'
```

Confirm that the query you are looking at evaluates the way you expect. `-G` with `--data-urlencode` encodes the braces and quotes in PromQL for you:

```console
$ curl -s -G http://192.0.2.10:9090/api/v1/query --data-urlencode 'query=up{job="<job>"}' | jq
```

### Pods Stay Pending After the Helm Install

Symptom: `kubectl -n monitoring get pods` shows the Prometheus or Alertmanager pod stuck in `Pending` after `helm upgrade --install`.

`Pending` covers two different states: the scheduler has not placed the pod on a node yet, or the pod is on a node but its images, volumes or init containers are not ready. Tell them apart first. Show the node, the pod conditions, the init and container states, and the events at the bottom:

```console
$ kubectl -n monitoring describe pod -l app.kubernetes.io/name=prometheus
```

If `Node:` shows a node name, the pod is scheduled. Read the container states and events for image pulls, volume mounts and init containers, and fix that instead of changing placement.

If `Node:` is empty and `PodScheduled` is `False`, the scheduler cannot place the pod. The events name the reason (`Insufficient cpu`, `Insufficient memory`, `unbound immediate PersistentVolumeClaims`, or `untolerated taint`). The likely causes, in order:

1. No node has enough free CPU or memory for the pod's resource requests.
2. You added a `storageSpec`, and its `PersistentVolumeClaim` cannot bind because the cluster has no default `StorageClass`.
3. A node taint or node selector keeps the pod off every node.

For resources, lower the requests in `values.yaml` only if the measured needs of the workload still fit; otherwise add node capacity. For storage, check that a default exists:

```console
$ kubectl get storageclass
```

If none is marked `(default)`, set `storageClassName` in the `volumeClaimTemplate`. For a taint, add a matching toleration under `prometheus.prometheusSpec.tolerations` only if you intend Prometheus to run on that node pool.

If `helm upgrade --install` itself fails with a CRD error, read the exact error first. Helm does not update CRDs that already exist, so the cluster may hold CRDs from an older Prometheus Operator version or from another install. List them:

```console
$ kubectl get crd | grep monitoring.coreos.com
```

Show which Helm release, if any, owns one of them. The `meta.helm.sh/release-name` annotation names it:

```console
$ kubectl get crd prometheuses.monitoring.coreos.com -o jsonpath='{.metadata.annotations}'
```

List the objects that depend on these CRDs:

```console
$ kubectl get prometheuses,alertmanagers,servicemonitors,podmonitors,prometheusrules -A
```

Then follow the chart's own CRD upgrade procedure: its README and `UPGRADE.md` give the CRDs to apply, with server-side apply, for the Operator version that matches the chart's `appVersion`. Applying the newer CRDs in place keeps the existing objects. Do not delete CRDs to clear an install error: deleting a CRD deletes every object of that type in the cluster. Reserve deletion for deliberate decommissioning, after an inventory and a backup of those objects.

### A Target Shows Down

Symptom: `up{job="<job>"} == 0`, and the targets API shows a `lastError`.

Read the exact error that Prometheus got:

```console
$ curl -s http://192.0.2.10:9090/api/v1/targets | jq '.data.activeTargets[] | select(.health=="down") | {scrapeUrl, lastError}'
```

Test reachability from the Prometheus host itself:

```console
$ curl -v http://192.0.2.20:9100/metrics
```

Read the result:

- **Connection refused:** the exporter is down or the port is wrong.
- **Timeout:** a network path or firewall problem (see [the Networking manual](/docs/networking/)).
- **HTTP 200 from `curl`, but a scrape error in Prometheus:** the response was too large, malformed, or had no valid `Content-Type` header.

Check the server's own counters for oversized responses. They increase when a target exceeds `body_size_limit`:

```console
$ curl -s http://192.0.2.10:9090/metrics | grep prometheus_target_scrapes_exceeded
```

### A ServiceMonitor Target Never Appears

Symptom: you applied a `ServiceMonitor`, but the target never shows in the targets list, not even as down.

The likely causes, in order:

1. The `ServiceMonitor` lacks the label that the `Prometheus` resource selects. With the Helm chart, that is `release: <helm-release-name>`.
2. `spec.selector` does not match the Service's labels, or `endpoints[].port` does not match the name of a Service port. The port name must match; a port number does not work there.
3. Prometheus has no permission to read the namespace. The kube-prometheus manifests only grant access to the `default`, `kube-system` and `monitoring` namespaces.

Show which labels the `Prometheus` resource selects on:

```console
$ kubectl -n monitoring get prometheus -o jsonpath='{.items[0].spec.serviceMonitorSelector}'
```

Compare that with the labels on your `ServiceMonitor`:

```console
$ kubectl -n <app-namespace> get servicemonitor <name> --show-labels
```

Compare the selector and port name with the Service:

```console
$ kubectl -n <app-namespace> get service -l app=api -o yaml
```

Fix the label or the port name. For a permission problem, the Prometheus pod logs show `forbidden` errors for the namespace; add a Role and RoleBinding for that namespace, as the manifests do for `default`.

### A Metric Is Missing

Symptom: the target is up, but a query for a metric you expect returns nothing. Work through the causes in order.

Confirm that the exporter emits the metric, bypassing Prometheus:

```console
$ curl -s http://192.0.2.20:9100/metrics | grep <metric_name>
```

If the metric is in the raw scrape but not in queries, a relabel rule probably dropped it. Read the configuration the server is running (not the file on disk, which may differ). Look for a `metric_relabel_configs` regex that matches the metric or one of its labels:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/config | jq -r '.data.yaml'
```

Check the time range. By default, an instant query looks back only 5 minutes (`--query.lookback-delta`). Prometheus also marks a series stale as soon as it disappears from a scrape, so a metric that stopped a moment ago reads as absent. A range query shows whether the metric existed recently:

```text
<metric_name>[10m]
```

Check the label matcher. `job="Api"` and `job="api"` are different values, and a selector that matches nothing returns an empty result, not an error.

Check whether a recording rule should produce the metric, and whether that rule's group is loaded:

```console
$ curl -s http://192.0.2.10:9090/api/v1/rules | jq '.data.groups[].rules[] | select(.name=="<rule_name>")'
```

If the panel uses `histogram_quantile`, remember that it returns `NaN` when there were zero observations. That looks like missing data, but the cause is different.

### Samples Rejected as Out of Order

Symptom: logs show `out of order sample` or `out of bounds`, and some data never appears.

By default, the TSDB only accepts a sample that is newer than the latest sample already stored for that series. The usual causes are:

1. Two Prometheus servers, or a remote write sender, write the same series.
2. A target sends its own timestamps from a clock that is wrong.

Check the ingestion error counters:

```console
$ curl -s http://192.0.2.10:9090/metrics | grep -E 'prometheus_tsdb_out_of_order_samples_total|prometheus_target_scrapes_sample_out_of_(order|bounds)_total'
```

Fix the duplicate writer or the clock first: run time sync with chrony or another Network Time Protocol (NTP) client on both ends. Only when late data is expected, for example from devices that buffer data offline and upload it later, set a window that accepts it:

```yaml
storage:
  tsdb:
    out_of_order_time_window: 30m
```

### Memory Grows Until the Process Is Killed

Symptom: the Prometheus process grows until the kernel's out-of-memory (OOM) killer ends it, often after a deploy that added labels. On Kubernetes, `kubectl -n monitoring describe pod <pod>` shows `Last State: Terminated` with `Reason: OOMKilled`.

Confirm that the cause is the number of series, not retention. Compare `numSeries` with what the server normally holds:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.headStats'
```

Find the metric or label that causes the growth with the commands in [Control Cardinality](#control-cardinality). Fix the instrumentation or drop the metric; drop only the label after the collision check in [Keep or Drop Targets, Labels and Metrics](#keep-or-drop-targets-labels-and-metrics) shows the remaining labels still tell series apart. Then restart. Lower retention helps disk, not memory: the head block lives in RAM and grows with active series, not with how many days you keep.

### The Disk Fills Up

Symptom: the volume that holds the data directory reaches 100 percent, and the logs show `no space left on device`.

The likely causes, in order:

1. Only time-based retention is set, and the series count or scrape rate grew, so the same number of days now needs more space.
2. Retention is set larger than the volume can hold.

Prometheus needs roughly 1 to 2 bytes per sample, so the space needed is about `retention_seconds * samples_per_second * 2 bytes`. For example, 10,000 samples per second kept for 30 days (2,592,000 seconds) needs about 10,000 * 2,592,000 * 2 = 51,840,000,000 bytes, or about 52 GB. Check the rate at which the server stores samples:

```text
rate(prometheus_tsdb_head_samples_appended_total[5m])
```

Add a size limit next to the time limit. When both are set, whichever limit Prometheus reaches first removes old data. Set the size to at most 80 to 85 percent of the volume, because compaction (merging small blocks into larger ones) needs temporary extra space:

```yaml
storage:
  tsdb:
    retention:
      time: 30d
      size: 40GB
```

With the Helm chart, set `prometheus.prometheusSpec.retentionSize` (for example `40GiB`) instead. Prometheus removes expired blocks in the background, which can take up to two hours. Also reduce the series count with [Control Cardinality](#control-cardinality), because fewer series is the most effective way to use less disk.

### Restart Takes Minutes Before Queries Work

Symptom: after a restart, Prometheus logs WAL replay progress for minutes before it answers queries.

The **write-ahead log (WAL)** records every new sample on disk before it goes into the head block. After a restart, Prometheus replays the WAL to rebuild the head block in memory. A long replay points at too many active series more often than at a slow disk. Reduce the series count with [Control Cardinality](#control-cardinality) instead of tuning around the symptom.

### Alerts Fire Late Because Rules Fall Behind

Symptom: alerts fire later than expected. `prometheus_rule_group_last_duration_seconds` approaches or exceeds the group's `interval`, and `prometheus_rule_group_iterations_missed_total` increases.

Find the slow group:

```console
$ curl -s http://192.0.2.10:9090/metrics | grep prometheus_rule_group_last_duration_seconds
```

Rule groups run at the same time as each other, but the rules inside one group run in order. Split a slow group into smaller groups, or simplify the expression. The usual cause is a recording rule that aggregates a very large raw metric on every evaluation. The `--enable-feature=concurrent-rule-eval` flag also lets rules inside a group run in parallel when they do not depend on each other; `--rules.max-concurrent-evals` (default 4) limits how many run at once.

### Alerts Fire but No Notification Arrives

Symptom: alerts show `firing` in Prometheus, but nothing arrives in Slack, PagerDuty or email.

Confirm that Alertmanager received the alert:

```console
$ curl -s http://192.0.2.15:9093/api/v2/alerts | jq
```

If the list is empty, Prometheus cannot reach Alertmanager. Check the `alerting` section of the running configuration and the network path. If the alert is there, show the route it should take:

```console
$ amtool config routes test --config.file=alertmanager.yml <label>=<value>
```

If the route is correct and nothing arrived, check for an active silence or inhibition first. A silence that matches more alerts than intended is the most common cause. Then check the receiver's credentials and look for a delivery error in the Alertmanager logs. To detect a monitoring path that fails without any alert, see [Monitor the Monitoring in the Observability manual](/docs/observability/#monitor-the-monitoring).

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Helm chart | `helm upgrade --install prometheus prometheus-community/kube-prometheus-stack --version 96.2.1 -n monitoring --create-namespace -f values.yaml` |
| Check Helm-installed pods | `kubectl -n monitoring get pods` |
| Open the UI from Kubernetes (Helm) | `kubectl -n monitoring port-forward svc/prometheus-kube-prometheus-prometheus 9090:9090` |
| Open the UI from Kubernetes (manifests) | `kubectl -n monitoring port-forward svc/prometheus-k8s 9090:9090` |
| Start the Compose stack | `docker compose up -d` |
| Show the server version | `curl -s http://<host>:9090/api/v1/status/buildinfo` |
| Validate config | `promtool check config prometheus.yml` |
| Validate rules | `promtool check rules rules/*.yml` |
| Unit test rules | `promtool test rules tests/http_test.yml` |
| Reload without restart | `curl -X POST http://<host>:9090/-/reload` |
| Show running config | `curl -s http://<host>:9090/api/v1/status/config` |
| Instant query | `curl -s -G http://<host>:9090/api/v1/query --data-urlencode 'query=<expr>'` |
| List targets | `curl -s http://<host>:9090/api/v1/targets` |
| List firing and pending alerts | `curl -s http://<host>:9090/api/v1/alerts` |
| Cardinality breakdown | `curl -s http://<host>:9090/api/v1/status/tsdb` |
| Analyze on-disk blocks | `promtool tsdb analyze <data-dir>` |
| Take a TSDB snapshot | `curl -s -X POST http://<host>:9090/api/v1/admin/tsdb/snapshot` |
| Validate Alertmanager config | `amtool check-config alertmanager.yml` |
| Trace a route | `amtool config routes test --config.file=<file> <label>=<value>` |
| Silence an alert | `amtool silence add --alertmanager.url=http://<host>:9093 --duration=<dur> --comment="<why>" <matcher>` |

| Setting | Default | Where |
| --- | --- | --- |
| `scrape_interval` | 1m | `global` or per job |
| `scrape_timeout` | 10s | `global` or per job |
| `evaluation_interval` | 1m | `global` |
| `storage.tsdb.retention.time` | 15d | config file (3.x); flag deprecated |
| `storage.tsdb.retention.size` | 0 (no size limit) | config file (3.x); flag deprecated |
| `storage.tsdb.out_of_order_time_window` | 0s (reject late samples) | config file |
| `scrape_native_histograms` | false | `global` or per job |
| `--query.lookback-delta` | 5m | flag |
| `--web.enable-lifecycle` | off | flag; enables `/-/reload` |
| `--web.enable-admin-api` | off | flag; enables the snapshot API |
| `prometheus.prometheusSpec.retention` | 10d | `kube-prometheus-stack` values |
| `prometheus.prometheusSpec.retentionSize` | empty (no size limit) | `kube-prometheus-stack` values |
| `prometheus.prometheusSpec.storageSpec` | empty (`emptyDir`, data lost with the pod) | `kube-prometheus-stack` values |
| Ports | 9090 Prometheus, 9093 Alertmanager, 9100 `node_exporter` | |

## Sources

- [`kube-prometheus-stack` on Artifact Hub](https://artifacthub.io/packages/helm/prometheus-community/kube-prometheus-stack): the Helm chart that installs the Prometheus Operator, Prometheus, Alertmanager and node_exporter together.
- [`kube-prometheus-stack` values file](https://github.com/prometheus-community/helm-charts/blob/main/charts/kube-prometheus-stack/values.yaml): the chart defaults for retention, `storageSpec` and the `ServiceMonitor` selector.
- [kube-prometheus](https://github.com/prometheus-operator/kube-prometheus): the pre-built Kubernetes manifests the Deploy Prometheus section applies directly, and the Kubernetes compatibility table.
- [Prometheus Operator `ServiceMonitor` API reference](https://prometheus-operator.dev/docs/api-reference/api/): the fields of `ServiceMonitor`, `PodMonitor` and `PrometheusRule`.
- [Prometheus Docker image](https://hub.docker.com/r/prom/prometheus): the official container image used in the minimal server and the Compose deployment.
- Prometheus overview and concepts: [https://prometheus.io/docs/introduction/overview/](https://prometheus.io/docs/introduction/overview/)
- Configuration reference, including scrape, relabel, remote write and TSDB retention settings and their defaults: [https://prometheus.io/docs/prometheus/latest/configuration/configuration/](https://prometheus.io/docs/prometheus/latest/configuration/configuration/)
- Storage, including disk sizing, retention behavior and the 80 to 85 percent size guidance: [https://prometheus.io/docs/prometheus/latest/storage/](https://prometheus.io/docs/prometheus/latest/storage/)
- PromQL functions, including `histogram_quantile` special cases: [https://prometheus.io/docs/prometheus/latest/querying/functions/](https://prometheus.io/docs/prometheus/latest/querying/functions/)
- HTTP API, including the TSDB stats, config and snapshot endpoints: [https://prometheus.io/docs/prometheus/latest/querying/api/](https://prometheus.io/docs/prometheus/latest/querying/api/)
- Feature flags, including `concurrent-rule-eval`: [https://prometheus.io/docs/prometheus/latest/feature_flags/](https://prometheus.io/docs/prometheus/latest/feature_flags/)
- Native histograms specification, stability in 3.8 and `scrape_native_histograms`: [https://prometheus.io/docs/specs/native_histograms/](https://prometheus.io/docs/specs/native_histograms/)
- Migrating from 2.x to 3.0: [https://prometheus.io/docs/prometheus/latest/migration/](https://prometheus.io/docs/prometheus/latest/migration/)
- Release cycle and LTS dates: [https://prometheus.io/docs/introduction/release-cycle/](https://prometheus.io/docs/introduction/release-cycle/)
- promtool reference: [https://prometheus.io/docs/prometheus/latest/command-line/promtool/](https://prometheus.io/docs/prometheus/latest/command-line/promtool/)
- Federation: [https://prometheus.io/docs/prometheus/latest/federation/](https://prometheus.io/docs/prometheus/latest/federation/)
- Alertmanager configuration reference: [https://prometheus.io/docs/alerting/latest/configuration/](https://prometheus.io/docs/alerting/latest/configuration/)
- Alertmanager repository and `amtool` usage: [https://github.com/prometheus/alertmanager](https://github.com/prometheus/alertmanager)
- Prometheus releases and changelog: [https://github.com/prometheus/prometheus/releases](https://github.com/prometheus/prometheus/releases)
