---
title: "Prometheus Field Manual"
description: "Scrape config, PromQL for operators, rules, Alertmanager routing, federation, remote write, and cardinality discipline."
sidebar:
  label: "Prometheus"
  order: 50
---

## About This Manual

This manual covers Prometheus the way you actually touch it: the data model, scrape configuration, the PromQL you write under pressure, recording and alerting rules, Alertmanager routing, federation and remote write, cardinality control, and how to find a metric that should exist and does not. It was written against **Prometheus 3.16.0**, the current stable release line; **Prometheus 3.13 LTS** (fixes through 2027-07-31) is the version to run if you want fewer upgrades and the same PromQL. Alertmanager examples target **Alertmanager 0.35.1**.

Every command and query was checked against the official Prometheus and Alertmanager documentation on 2026-12-09. Native histograms stabilized in the 3.x line; where classic and native histograms behave differently, both are shown.

Example endpoints use documentation addresses (192.0.2.0/24) and the name `metrics.example.org`. Placeholders sit in angle brackets.

## The Data Model, in Two Sentences

Prometheus stores everything as a time series identified by a metric name plus a set of key-value labels, with each series a list of timestamped float samples (plus, for histograms and summaries, native histogram samples that bundle a whole distribution into one data point). There are four metric types: counter (only goes up, reset on restart), gauge (goes up or down), histogram (bucketed observations, classic or native), and summary (client-side quantiles); everything else, including recording rules, is derived from those four.

## Triage Order

When a dashboard looks wrong and you have not touched anything yet, run these three in order.

Confirm the server is up and tell you its build:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/buildinfo | jq
```

Confirm the target you care about is actually being scraped:

```console
$ curl -s 'http://192.0.2.10:9090/api/v1/targets' | jq '.data.activeTargets[] | select(.labels.job=="<job>") | {instance: .labels.instance, health: .health, lastError: .lastError}'
```

Confirm the rule or query you are staring at evaluates the way you think:

```console
$ curl -s 'http://192.0.2.10:9090/api/v1/query?query=<expr>' | jq
```

If the target is `down`, go to [When It Breaks, target down](#target-stuck-down). If the target is `up` and the metric is still missing, go to [Debugging a Missing Metric](#debugging-a-missing-metric).

## Scrape Configuration

A scrape config is a job: a name, an interval, a path, and a way to find targets. Static targets are the simplest case; service discovery (Kubernetes, Consul, file-based) replaces `static_configs` in anything bigger than a lab.

Minimal static job:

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

`scrape_timeout` can never exceed `scrape_interval`; Prometheus rejects the config if it does.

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

`relabel_configs` run before the scrape, against the discovery metadata (`__meta_*` labels) and the target's own `__address__` and `__scheme__`. They decide what gets scraped and what the target's labels look like. `metric_relabel_configs` run after the scrape, against the samples that came back, and that is where you drop high-cardinality labels or whole metrics before they ever touch local storage.

Drop a noisy label after scraping, before it hits the TSDB:

```yaml
scrape_configs:
  - job_name: app
    static_configs:
      - targets: [192.0.2.20:8080]
    metric_relabel_configs:
      - source_labels: [request_id]
        regex: (.*)
        action: labeldrop
```

Drop whole metrics you do not want stored at all:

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

Validate a config file before you reload or restart on it:

```console
$ promtool check config prometheus.yml
```

Reload a running server without restarting it (requires `--web.enable-lifecycle`):

```console
$ curl -X POST http://192.0.2.10:9090/-/reload
```

Or send `SIGHUP` to the process directly, which always works regardless of that flag:

```console
$ kill -HUP <pid>
```

## PromQL for Operators

An **instant vector** is one sample per series at one timestamp. A **range vector** is a window of samples per series, written with a duration in brackets: `up{job="node"}[5m]`. Functions that take a range (`rate`, `increase`, `avg_over_time`) return an instant vector; graphs, alert expressions, and recording rules all end as instant vectors.

The one rule that matters more than any other: **rate before aggregate**. `sum(rate(x[5m]))` is correct. `rate(sum(x)[5m:])` hides counter resets inside the sum and lies to you. Always `rate()` or `increase()` first, then `sum`, `avg`, or whatever aggregation you need, on top.

### rate() and increase()

Per-second rate over a window, the default shape for dashboards and alerts on a counter:

```text
rate(http_requests_total[5m])
```

`rate()` adjusts for counter resets automatically (a process restart zeroes the counter) and extrapolates slightly past the window edges to cover missed scrapes. Use a window at least four times your scrape interval so a missed scrape or two does not starve the calculation.

The same thing in absolute units instead of per-second, for a human-readable total over a period:

```text
increase(http_requests_total[1h])
```

`increase()` is `rate()` multiplied by the number of seconds in the window; it is for display, not for further math. Use `rate()` inside recording rules and other expressions.

`irate()` uses only the last two samples in the window instead of a regression over all of them. It reacts faster to spikes and is noisier; use it for ad hoc dashboards on fast-moving counters, never in an alert, because a single bad sample can trigger or clear it.

```text
irate(http_requests_total[5m])
```

### histogram_quantile()

Computes the phi-quantile (0 to 1) from a histogram. The two histogram types behave differently inside the same function.

Classic histogram: the series carries an `le` (less-than-or-equal) label per bucket, and `le` must survive any aggregation on the way in, or the function has nothing to interpolate across:

```text
histogram_quantile(0.99, sum by (le, job) (rate(http_request_duration_seconds_bucket[5m])))
```

Native histogram: one sample per series already holds the whole distribution, so there is no `le` label to preserve:

```text
histogram_quantile(0.99, sum by (job) (rate(http_request_duration_seconds[5m])))
```

Mixing classic and native series under the same metric name works as long as the names do not collide. If the top bucket of a classic histogram is not `+Inf`, or fewer than two buckets exist, the function returns `NaN`. Zero observations also return `NaN`; that is usually the real symptom when a dashboard panel goes blank, not a broken query.

### Aggregation

Aggregation operators collapse a vector down to fewer series by grouping on labels. `by` keeps only the labels you name; `without` drops only the labels you name and keeps the rest.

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

2. Request error ratio over 5 minutes, the standard SLO numerator over denominator:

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

5. CPU busy fraction per instance, from node_exporter:

```text
1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m]))
```

6. Memory headroom fraction:

```text
node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes
```

7. Filesystems under 10 percent free, a classic page-me query:

```text
node_filesystem_avail_bytes / node_filesystem_size_bytes < 0.10
```

8. How many scrape targets exist versus how many are healthy, side by side:

```text
count(up) by (job)
```

```text
count(up == 1) by (job)
```

9. Disk fill forecast: will this filesystem hit zero in the next 4 hours, projected from the last hour's trend:

```text
predict_linear(node_filesystem_avail_bytes[1h], 4 * 3600) < 0
```

10. The heaviest 10 series by a metric's value right now, for "what is actually driving this number":

```text
topk(10, rate(http_requests_total[5m]))
```

### Other Functions Worth Knowing

`absent()` returns a single sample with value 1 if the given selector matches nothing, and nothing at all if it matches something. It is the standard way to alert on a metric or target that vanished rather than one whose value is bad:

```text
absent(up{job="critical-exporter"})
```

`clamp_min()` and `clamp_max()` bound a value, useful for keeping a ratio inside 0 to 1 after floating point noise:

```text
clamp_max(sum(rate(errors_total[5m])) / sum(rate(requests_total[5m])), 1)
```

`label_replace()` derives a new label from an existing one with a regex, handy for joining series that are almost, but not quite, labeled the same:

```text
label_replace(up, "job_short", "$1", "job", "(.*)-prod")
```

## Recording and Alerting Rules

A recording rule precomputes an expensive or frequently reused query into a new, cheap metric. An alerting rule evaluates an expression on a schedule and fires when it stays true past `for`. Both live in rule files loaded by `rule_files` in `prometheus.yml`, grouped for shared evaluation intervals.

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

Recording rule names follow the convention `level:metric:operations`, for example `job:http_requests:rate5m`: the aggregation level, the base metric, and the operations applied, read left to right. It is a convention, not enforced, but every dashboard built against it stays readable years later.

`for` is the difference between a blip and an incident. A short `for` (or none) pages on a single bad scrape; a `for` that is too long delays a real outage. Match it to how long the condition has to hold before a human should care, usually 2 to 15 minutes for a service-level alert.

Validate rule files for syntax and for the lint checks (duplicate rules, by default):

```console
$ promtool check rules rules/http.yml
```

Test rules against synthetic input before they ever reach production, with a unit test file:

```yaml
# rules/http_test.yml
rule_files:
  - http.yml
evaluation_interval: 30s
tests:
  - interval: 30s
    input_series:
      - series: 'http_requests_total{job="api",code="500"}'
        values: "0+10x10"
      - series: 'http_requests_total{job="api",code="200"}'
        values: "0+100x10"
    alert_rule_test:
      - eval_time: 5m
        alertname: HighErrorRatio
        exp_alerts: []
```

```console
$ promtool test rules rules/http_test.yml
```

List currently firing and pending alerts on a live server:

```console
$ curl -s http://192.0.2.10:9090/api/v1/alerts | jq
```

## Alertmanager Routing, in Brief

Alertmanager does not evaluate anything; Prometheus sends it firing alerts over HTTP, and Alertmanager decides who gets notified, how grouped, and how often. The routing config is one tree: the top-level `route` matches everything, and child `routes` narrow by label matchers, with `continue: true` letting an alert keep matching further siblings instead of stopping at the first hit.

```yaml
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

`group_by` batches alerts that share those labels into one notification instead of one message per alert; `group_wait` holds a new group briefly to catch siblings, `group_interval` paces updates to an existing group, and `repeat_interval` is how often an unresolved group re-notifies. `matchers` is the current list syntax (`label = "value"` or `label =~ "regex"`); the old `match` and `match_re` maps still work but are deprecated, so write new routes with `matchers`.

An `inhibit_rule` mutes a target alert while a matching source alert is firing, so a critical outage does not also page you separately for every warning it causes, as long as `equal` names the labels tying the two together.

Validate the config and trace exactly which route and receiver an alert would hit, without sending anything:

```console
$ amtool check-config alertmanager.yml
```

```console
$ amtool config routes test --config.file=alertmanager.yml severity=page team=payments
```

List current alerts and active silences:

```console
$ amtool alert --alertmanager.url=http://192.0.2.15:9093
```

```console
$ amtool silence query --alertmanager.url=http://192.0.2.15:9093
```

Silence a known issue for a fixed window instead of letting it page:

```console
$ amtool silence add --alertmanager.url=http://192.0.2.15:9093 --duration=2h alertname="DiskFillingUp" instance="192.0.2.12:9100"
```

## Federation and Remote Write

Federation and remote write solve different problems. Federation pulls a slice of one server's series into another server, over the same scrape mechanism, for building a higher-level aggregate view. Remote write pushes samples out of a server into a separate long-term or cross-cluster backend as they are ingested.

### Federation

Any server exposes `/federate`; the caller supplies one or more `match[]` selectors naming the series it wants.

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
          - region-a-prometheus:9090
          - region-b-prometheus:9090
```

`honor_labels: true` keeps the source server's labels instead of letting the federating server's own target labels overwrite them; without it you lose the per-region identity you are federating to preserve. Federate recording-rule output (the `job:*` style names above), not raw high-cardinality series: federation re-scrapes on every interval, so pulling raw per-request metrics across a WAN link multiplies your cardinality cost at both ends for data a recording rule already summarized for free.

### Remote Write

Remote write streams every sample matching the config to an external endpoint, in parallel with normal local storage.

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

`write_relabel_configs` runs only against what is about to leave over this remote write target; it is the cheapest place to stop shipping noisy internal metrics to a bill-by-the-sample backend without touching local retention. Watch `prometheus_remote_storage_shards` and `prometheus_remote_storage_samples_pending` to see whether the queue is keeping up; a pending count that keeps climbing means the shards are maxed out and the receiver is the bottleneck, not the sender.

## Cardinality Discipline

Cardinality is the number of unique label combinations a metric name produces. Every unique combination is its own time series, each with its own memory footprint in the head block. A label with an unbounded or high-variety value (user ID, request ID, raw URL path, a UUID) turns one metric into millions of series and is the single most common cause of a Prometheus server running out of memory.

See which metric names have the most series right now:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.seriesCountByMetricName[:10]'
```

See which individual label values are driving that count:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.labelValueCountByLabelName[:10]'
```

Analyze an on-disk block directly for the same breakdown, useful when the API is the thing that is struggling:

```console
$ promtool tsdb analyze /var/lib/prometheus/data
```

Rules of thumb that keep cardinality sane: never put a user ID, session ID, request ID, email address, raw path, or anything else with effectively unbounded values into a label; cap enum-like labels (status code, HTTP method, result) at the handful of values they actually have; bucket continuous values before they become labels (round sizes, truncate timestamps) instead of exposing raw ones; and use `metric_relabel_configs` with `action: drop` or `labeldrop` to kill an offending metric or label at scrape time, because by the time it is in the TSDB the cost is already paid.

## Debugging a Missing Metric

A metric that should be there and is not has a short list of real causes. Work through them in order.

Confirm the target is up at all:

```console
$ curl -s 'http://192.0.2.10:9090/api/v1/targets' | jq '.data.activeTargets[] | select(.labels.job=="<job>") | .health'
```

Confirm the exporter actually emits the metric, bypassing Prometheus entirely:

```console
$ curl -s http://192.0.2.20:9100/metrics | grep <metric_name>
```

If it is in the raw scrape but not in a query, check whether a relabel rule dropped it: dump the effective scrape config and look for a `metric_relabel_configs` entry whose regex matches the metric or one of its labels.

```console
$ promtool check config --syntax-only prometheus.yml
```

Check the time range. A metric with no fresh samples in the last 5 minutes shows as absent in an instant query even though it existed moments ago; Prometheus marks a series stale after it stops being scraped, and most dashboards and alert expressions only look back a few minutes.

```text
<metric_name>[10m]
```

Check for a typo in the label matcher. `job="Api"` and `job="api"` are different label values; a selector that returns nothing silently rather than erroring is the normal failure mode in PromQL.

Check whether a recording rule, not a scrape, was supposed to produce it, and whether that rule group is even loaded:

```console
$ curl -s http://192.0.2.10:9090/api/v1/rules | jq '.data.groups[].rules[] | select(.name=="<rule_name>")'
```

If the metric is a histogram and the query is `histogram_quantile`, remember it returns `NaN` on zero observations and on a classic histogram missing its `+Inf` bucket; that reads as "missing" on a graph but is a different root cause than an absent series.

## When It Breaks

### Target Stuck down

Symptom: `up{job="..."} == 0`, and `/api/v1/targets` shows a `lastError`.

Read the exact error Prometheus got trying to scrape it:

```console
$ curl -s 'http://192.0.2.10:9090/api/v1/targets' | jq '.data.activeTargets[] | select(.health=="down")'
```

Prove or disprove reachability directly from the Prometheus host:

```console
$ curl -v http://192.0.2.20:9100/metrics
```

A connection refused means the exporter is down or the port is wrong; a timeout means network or firewall; a 200 with a scrape error in Prometheus's own logs usually means the response was too large or malformed. Check `--web.enable-lifecycle` and the server's own `/metrics` for `prometheus_target_scrapes_exceeded_body_size_total`, which climbs when a target's response trips `body_size_limit`.

### Out-of-Order Samples

Symptom: logs show `out-of-order sample` or `out-of-bound sample`, and some scrapes silently fail to ingest.

Prometheus's TSDB only accepts samples newer than the latest one already stored for a series. The usual cause is two Prometheus instances (or a Prometheus and something pushing via remote write) writing the same series with clocks or scrape timing that disagree, or a target's own clock skewed from the Prometheus server's.

Check the server's own ingestion error counters:

```console
$ curl -s http://192.0.2.10:9090/metrics | grep prometheus_tsdb_out_of_order
```

Fix clock skew first with NTP or chrony on both ends; out-of-order errors are a symptom of disagreement, not a Prometheus bug to work around.

### High Memory Use / OOM

Symptom: the Prometheus process grows until the kernel kills it, usually after a cardinality change.

Confirm it is cardinality and not retention by checking total series and churn:

```console
$ curl -s http://192.0.2.10:9090/api/v1/status/tsdb | jq '.data.headStats'
```

Find and kill the offending metric at the source using the cardinality queries above, then restart. Lowering `--storage.tsdb.retention.time` helps disk, not memory; the head block (the last couple of hours of uncompacted data) is what lives in RAM, and that scales with active series count, not retention.

### Rule Evaluation Falling Behind

Symptom: `prometheus_rule_group_last_duration_seconds` approaches or exceeds the group's `interval`, and alerts fire later than they should.

Check which group is slow:

```console
$ curl -s http://192.0.2.10:9090/metrics | grep prometheus_rule_group_last_duration_seconds
```

Split a slow group into smaller groups that evaluate in parallel (groups within one file evaluate sequentially, but separate groups run concurrently up to `--rules.evaluation-concurrency` style limits), or simplify the expression; a recording rule that re-aggregates a huge raw series on every tick is the usual culprit.

### WAL Replay Takes Forever on Restart

Symptom: Prometheus logs `Replaying WAL` for minutes after a restart before it starts serving queries.

This is expected after an unclean shutdown; the write-ahead log has to replay to rebuild the head block. A long replay points at a head block that grew too large (too many active series, or too long between compactions) more often than disk speed. Check series count with the cardinality queries above and address that, rather than tuning around the symptom.

### Alertmanager Not Notifying

Symptom: alerts show `state: firing` in Prometheus but nothing arrives in Slack, PagerDuty, or email.

Confirm Alertmanager actually received the alert:

```console
$ curl -s http://192.0.2.15:9093/api/v2/alerts | jq
```

Trace the route it should have taken:

```console
$ amtool config routes test --config.file=alertmanager.yml <label>=<value>
```

If the route is right but nothing arrived, check an active silence or inhibition first (a silence matching broader than intended is the most common self-inflicted cause), then the receiver's own credentials and the Alertmanager logs for a delivery error.

## Command Reference

| Task | Command |
| --- | --- |
| Validate config | `promtool check config prometheus.yml` |
| Validate rules | `promtool check rules rules/*.yml` |
| Unit test rules | `promtool test rules rules_test.yml` |
| Reload without restart | `curl -X POST http://<host>:9090/-/reload` |
| Instant query via API | `curl -s 'http://<host>:9090/api/v1/query?query=<expr>'` |
| List targets | `curl -s http://<host>:9090/api/v1/targets` |
| List active alerts | `curl -s http://<host>:9090/api/v1/alerts` |
| Cardinality breakdown | `curl -s http://<host>:9090/api/v1/status/tsdb` |
| Analyze on-disk block | `promtool tsdb analyze <data-dir>` |
| Validate Alertmanager config | `amtool check-config alertmanager.yml` |
| Trace a route | `amtool config routes test --config.file=<file> <label>=<value>` |
| Silence an alert | `amtool silence add --duration=<dur> <matcher>` |

## Sources

- Prometheus querying functions reference: [https://prometheus.io/docs/prometheus/latest/querying/functions/](https://prometheus.io/docs/prometheus/latest/querying/functions/)
- Prometheus configuration reference: [https://prometheus.io/docs/prometheus/latest/configuration/configuration/](https://prometheus.io/docs/prometheus/latest/configuration/configuration/)
- Federation: [https://prometheus.io/docs/prometheus/latest/federation/](https://prometheus.io/docs/prometheus/latest/federation/)
- promtool reference: [https://prometheus.io/docs/prometheus/latest/command-line/promtool/](https://prometheus.io/docs/prometheus/latest/command-line/promtool/)
- Alertmanager configuration reference: [https://prometheus.io/docs/alerting/latest/configuration/](https://prometheus.io/docs/alerting/latest/configuration/)
- Prometheus releases: [https://github.com/prometheus/prometheus/releases](https://github.com/prometheus/prometheus/releases)
- Alertmanager releases: [https://github.com/prometheus/alertmanager/releases](https://github.com/prometheus/alertmanager/releases)
