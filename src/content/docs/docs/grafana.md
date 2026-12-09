---
title: "Grafana Field Manual"
description: "Provisioning as code, the dashboard JSON model, variables, alerting, reverse proxy, and backing-store backup."
sidebar:
  label: "Grafana"
  order: 51
---

## About This Manual

This manual covers running Grafana as a platform operator: provisioning datasources and dashboards as code, the dashboard JSON model, variables and templating, alerting, dashboard design rules worth enforcing, running behind a reverse proxy, and backing up the database that holds everything provisioning does not. It was written against **Grafana 13.4.0**, the current stable release (2026-12-08); the prior stable patch line is 13.3.x.

Every setting and command was checked against the official Grafana documentation on 2026-12-09. Grafana's unified alerting (the only alerting engine since Grafana 11) is assumed throughout; legacy alerting is gone.

Example endpoints use documentation addresses (192.0.2.0/24) and the name `grafana.example.org`.

## What Grafana Is, in Two Sentences

Grafana is a query frontend and dashboard renderer: it has no storage of its own for your metrics, logs, or traces, and instead sends queries to datasources (Prometheus, Loki, Postgres, CloudWatch, and dozens more) and renders the results as panels. Everything about Grafana itself (users, dashboards you built in the UI, API keys, alert state, organizations) lives in its own small backing database, separate from and unrelated to the data it displays.

## Triage Order

When a dashboard or alert looks wrong and you have not touched anything yet, run these three in order.

Confirm the server is up and which version it is running:

```console
$ curl -s http://192.0.2.30:3000/api/health
```

Confirm the datasource behind the dashboard actually answers:

```console
$ curl -s -H "Authorization: Bearer <api-token>" http://192.0.2.30:3000/api/datasources/uid/<uid>/health
```

Confirm the dashboard's own JSON looks the way you expect, including its time range and variable values:

```console
$ curl -s -H "Authorization: Bearer <api-token>" http://192.0.2.30:3000/api/dashboards/uid/<uid> | jq '.dashboard | {time, templating: .templating.list}'
```

The API calls in this manual authenticate with a bearer token from a service account, the current replacement for the deprecated org-wide API key. Create one from **Administration > Service accounts** in the UI, or script it; a token scoped to one service account is easier to revoke than a shared API key with no owner.

## Provisioning as Code

Anything you can set up by hand in the UI, you should set up with files Grafana reads on startup and on a watch interval. Provisioning files live under `provisioning/<kind>/*.yaml`, pointed at by `[paths] provisioning` in `grafana.ini` (default `/etc/grafana/provisioning` on Linux packages).

### Datasources

```yaml
# provisioning/datasources/prometheus.yaml
apiVersion: 1

datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    uid: prometheus-main
    url: http://192.0.2.10:9090
    isDefault: true
    jsonData:
      timeInterval: 30s
    editable: false
```

`access: proxy` means the browser talks to Grafana and Grafana talks to the datasource, which is the right choice almost always; `access: direct` has the browser call the datasource straight, and exposes its URL and any embedded credentials to every viewer. Set a fixed `uid` so dashboards that reference this datasource by UID keep working across reprovisions. `editable: false` stops a well-meaning admin from hand-editing a datasource that config management will silently revert on the next sync.

Delete a datasource no longer declared, instead of leaving it orphaned:

```yaml
apiVersion: 1

deleteDatasources:
  - name: Old Graphite
    orgId: 1

datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://192.0.2.10:9090
```

Set `prune: true` at the top level instead of listing `deleteDatasources` by hand if you want Grafana to remove any provisioned datasource that simply disappears from the file.

### Dashboards

The dashboard provisioning file tells Grafana where to find dashboard JSON on disk; it does not contain the dashboards themselves.

```yaml
# provisioning/dashboards/default.yaml
apiVersion: 1

providers:
  - name: default
    orgId: 1
    folder: "Platform"
    type: file
    disableDeletion: false
    updateIntervalSeconds: 30
    allowUiUpdates: false
    options:
      path: /var/lib/grafana/dashboards/platform
      foldersFromFilesStructure: true
```

`allowUiUpdates: false` makes provisioned dashboards read-only in the UI, so a dashboard edit happens in the JSON file and gets reviewed like any other change, not clicked away in production and lost on the next deploy. `foldersFromFilesStructure: true` mirrors subdirectories under `options.path` into Grafana folders, up to 4 levels deep; unset `folder` when you use it.

Reload provisioning without restarting the process:

```console
$ curl -X POST -H "Authorization: Bearer <api-token>" http://192.0.2.30:3000/api/admin/provisioning/dashboards/reload
```

```console
$ curl -X POST -H "Authorization: Bearer <api-token>" http://192.0.2.30:3000/api/admin/provisioning/datasources/reload
```

## The Dashboard JSON Model, in Brief

A dashboard is one JSON document. You rarely hand-write it whole, but every exported dashboard and every dashboard-as-code tool (Grafonnet, grafanalib, Terraform) produces this shape, and you need to read it to debug a bad diff.

The fields that matter day to day:

| Field | Holds |
| --- | --- |
| `title` | The display name. |
| `uid` | A stable 8 to 40 character identifier; this is what dashboard links and provisioning should reference, not the numeric `id`, which is per-instance and not portable. |
| `schemaVersion` | An integer Grafana bumps on every release that changes the JSON shape; Grafana migrates older schema versions forward automatically on load. |
| `panels` | The array of panel objects: each one has a `type` (`timeseries`, `stat`, `table`, and so on), a `gridPos` (x, y, width, height on a 24-column grid), and a `targets` array of datasource queries. |
| `templating.list` | The dashboard's variables, in definition order. |
| `time` | The default time range, for example `{"from": "now-6h", "to": "now"}`. |
| `refresh` | The auto-refresh interval, for example `"30s"`, or `""` for off. |
| `annotations.list` | Overlay event sources (deployments, incidents) drawn as vertical markers on time series panels. |

Export the current JSON of a dashboard for diffing or version control:

```console
$ curl -s -H "Authorization: Bearer <api-token>" http://192.0.2.30:3000/api/dashboards/uid/<uid> | jq '.dashboard'
```

Import a JSON file as a new or updated dashboard:

```console
$ curl -s -X POST -H "Authorization: Bearer <api-token>" -H "Content-Type: application/json" -d @dashboard.json http://192.0.2.30:3000/api/dashboards/db
```

Commit exported JSON to version control with the numeric `id` stripped (set it to `null`); the `id` is assigned per Grafana instance and a stale one causes an import to silently overwrite the wrong dashboard on a different instance.

## Variables and Templating

A template variable turns one dashboard into many views of the same panels, swapped by a dropdown. The common types: `query` (values come from a datasource query), `custom` (a fixed list you type in), `interval` (a set of durations like `5m,1h,1d`, often wired to `$__interval` in a query), `datasource` (lets the whole dashboard point at a different datasource), and `constant` (a hidden fixed value, usually used to parameterize a dashboard JSON template without a visible dropdown).

A query variable pulling environment names from label values:

```json
{
  "name": "env",
  "type": "query",
  "datasource": { "type": "prometheus", "uid": "prometheus-main" },
  "query": "label_values(up, env)",
  "includeAll": true,
  "multi": true,
  "refresh": 2
}
```

`refresh: 2` means "on time range change," which keeps the variable's option list honest as you page through history; `refresh: 1` ("on dashboard load") is cheaper but can go stale. `includeAll` adds an "All" choice; combine it with `multi: true` so a panel query can receive several selected values at once.

Reference a variable in a panel query with `$name` or `${name}`; reference it inside a regex or when you need every selected value joined, with a format like `${name:regex}` or `${name:pipe}` depending on what the datasource's query language expects for a multi-value list.

Chain variables by referencing one inside another's query, so a `host` variable's options narrow based on the selected `env`:

```json
{
  "name": "host",
  "type": "query",
  "query": "label_values(up{env=\"$env\"}, instance)"
}
```

## Alerting

Grafana's unified alerting evaluates rules itself (it does not require Prometheus's Alertmanager, though it can forward to one); it has its own rule store, contact points, and notification policy tree, all provisionable as code the same way datasources and dashboards are.

```yaml
# provisioning/alerting/rules.yaml
apiVersion: 1

groups:
  - orgId: 1
    name: http-errors
    folder: Platform
    interval: 1m
    rules:
      - uid: http-error-ratio
        title: HTTP error ratio high
        condition: C
        for: 10m
        data:
          - refId: A
            datasourceUid: prometheus-main
            model:
              expr: sum(rate(http_requests_total{code=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))
              refId: A
          - refId: C
            datasourceUid: "__expr__"
            model:
              type: threshold
              expr: "$A"
              conditions:
                - evaluator:
                    type: gt
                    params: [0.05]
        labels:
          severity: page
        annotations:
          summary: "Error ratio above 5 percent"
```

```yaml
# provisioning/alerting/contactpoints.yaml
apiVersion: 1

contactPoints:
  - orgId: 1
    name: oncall-slack
    receivers:
      - uid: oncall-slack-receiver
        type: slack
        settings:
          url: https://hooks.slack.com/services/<redacted>
```

```yaml
# provisioning/alerting/policies.yaml
apiVersion: 1

policies:
  - orgId: 1
    receiver: oncall-slack
    group_by: ["alertname"]
    group_wait: 30s
    group_interval: 5m
    repeat_interval: 4h
```

Provisioning the `policies` file replaces the entire notification policy tree on load; it is not a merge. Keep the whole tree in one reviewed file rather than editing pieces of it in the UI, or the next provisioning sync will discard UI changes without warning.

List currently firing alerts:

```console
$ curl -s -H "Authorization: Bearer <api-token>" http://192.0.2.30:3000/api/v1/provisioning/alert-rules | jq
```

## Sane Dashboard Design Rules

- One dashboard answers one question. A dashboard trying to be the overview, the per-incident detail view, and the capacity-planning view ends up useless for all three.
- Put the answer at the top. The first row is status and the headline number; detail panels go below, in the order you would actually look at them during an incident.
- Every panel states its units. A graph of bytes with no unit forces the reader to guess; set the unit in the panel, not the title.
- Fixed Y-axis minimums for ratios and percentages (0 to 1, or 0 to 100). An auto-scaled axis makes a flat 2 percent error rate look like a crisis.
- Name panels for what they show, not for the query. "p99 request latency" beats "http_request_duration_seconds_bucket."
- Use template variables instead of cloning dashboards per environment or per service. A cloned dashboard drifts from its original the first time someone fixes a bug in only one copy.
- Annotate deployments. A step change with no marker on it costs someone twenty minutes of guessing whether it was a release or an incident.
- Do not alert from a dashboard panel's threshold line alone. A red line is a visual cue for a human looking at it right now; an alert rule is what pages someone who is not looking at it.
- Keep a dashboard's panel count low enough that it loads in a couple of seconds. A 40-panel dashboard that takes 15 seconds to render gets ignored during an incident, which is exactly when it is needed.

## Running Behind a Reverse Proxy

Grafana needs to know the externally visible URL even when something else terminates TLS and rewrites the path, or OAuth callbacks, share links, and asset paths break.

```ini
# grafana.ini
[server]
domain = grafana.example.org
root_url = https://grafana.example.org/grafana/
serve_from_sub_path = true
```

Set `root_url` to the full external URL including any sub-path the proxy adds. `serve_from_sub_path = true` tells Grafana itself to serve from that sub-path (and redirect bare requests to it); without it, a reverse proxy stripping a `/grafana` prefix and Grafana expecting root-relative assets disagree, and you get a page that loads with every CSS and JS link broken.

A minimal nginx config fronting Grafana at a sub-path, matching the settings above:

```nginx
location /grafana/ {
    proxy_pass http://192.0.2.30:3000/grafana/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

If users land on the right dashboard but WebSocket-dependent features (live dashboard updates, Grafana Live) silently stop working, the proxy is not forwarding the `Upgrade` and `Connection` headers; add them for that location block.

## Backup of the Backing Store

Grafana's own database holds users, organizations, API keys, service accounts, alert state, dashboard JSON (including provisioned dashboards' current snapshot), folders, and annotations. Losing it without a backup means rebuilding all of that by hand even if every datasource and provisioning file survives, because the running database, not the provisioning files alone, is Grafana's source of truth for anything created or edited through the UI.

### SQLite (the default)

Never copy `grafana.db` with `cp` while Grafana is running; SQLite's own backup API takes a consistent snapshot without needing downtime, and a raw file copy mid-write can capture a half-committed page.

```console
$ sqlite3 /var/lib/grafana/grafana.db ".backup /var/backups/grafana/grafana-$(date +%F).db"
```

Restore by stopping Grafana, replacing the file, and restarting:

```console
$ systemctl stop grafana-server
```

```console
$ cp /var/backups/grafana/grafana-2026-12-09.db /var/lib/grafana/grafana.db
```

```console
$ systemctl start grafana-server
```

### PostgreSQL

Dump with the standard tool, same as any other Postgres-backed application; there is nothing Grafana-specific about it.

```console
$ pg_dump -h 192.0.2.40 -U grafana -F c -f grafana-$(date +%F).dump grafana
```

Restore into a fresh database:

```console
$ pg_restore -h 192.0.2.40 -U grafana -d grafana --clean grafana-2026-12-09.dump
```

Whichever backend you run, back up `[paths] data` too (`/var/lib/grafana` by default): it holds the plugin directory and, for some configurations, the alerting rule store and PNG rendering cache, separate from the SQL database itself.

## When It Breaks

### Dashboard Shows "No Data" on Every Panel

Symptom: every panel on a dashboard that used to work now shows no data, but the datasource test passes.

Check the dashboard's time range against when the underlying metric actually has samples; a dashboard pinned to an absolute range from testing, left in place, is the most common cause.

```console
$ curl -s -H "Authorization: Bearer <api-token>" http://192.0.2.30:3000/api/dashboards/uid/<uid> | jq '.dashboard.time'
```

Run one panel's query directly against the datasource outside Grafana to rule out a Grafana-side issue entirely, using the same query shown in the panel's inspector.

### Provisioned Dashboard Keeps Reverting My Edits

Symptom: an edit made in the UI disappears the next time you look.

This is `allowUiUpdates: false` or `disableDeletion: false` doing exactly what it is configured to do: the file on disk is the source of truth, and the next `updateIntervalSeconds` tick overwrites the UI state with it. Edit the JSON file, not the running dashboard, or set `allowUiUpdates: true` if the team has decided the UI is allowed to be authoritative for that folder.

### Variable Dropdown Is Empty

Symptom: a `query` type variable shows no options.

Run the variable's own query directly against the datasource; a `label_values()` or equivalent call that returns nothing upstream returns nothing in the dropdown, and this is almost always a datasource-side problem (wrong metric name, wrong time range for the query) rather than a Grafana bug.

Check whether the variable depends on another variable whose value no longer matches anything, which cascades to an empty list silently.

### Alert Stuck in Pending

Symptom: an alert rule shows `Pending` indefinitely and never transitions to `Firing`.

`for` has not elapsed yet; a rule with `for: 10m` needs the condition true across 10 continuous minutes of evaluations, not one. Confirm the condition is actually staying true the whole time, not flapping across the evaluation boundary:

```console
$ curl -s -H "Authorization: Bearer <api-token>" http://192.0.2.30:3000/api/v1/provisioning/alert-rules | jq '.[] | select(.uid=="<uid>")'
```

### Login Redirect Loop Behind the Proxy

Symptom: logging in bounces back to the login page repeatedly, or OAuth never completes.

`root_url` does not match what the browser actually requested, so Grafana issues a cookie or redirect for the wrong origin. Confirm `root_url`, `serve_from_sub_path`, and the proxy's `Host` and `X-Forwarded-Proto` headers all agree, and that any load balancer in front terminates TLS consistently with what `root_url` claims (`https://` in the setting while the proxy actually serves plain HTTP internally is a frequent mismatch).

### Database Locked (SQLite)

Symptom: intermittent `database is locked` errors under any real concurrent load.

SQLite serializes writes; this is expected once you have more than a handful of concurrent editors or a busy alerting workload writing state. Migrate to PostgreSQL or MySQL rather than tuning around it; SQLite is documented as unfit for production for exactly this reason.

## Command Reference

| Task | Command |
| --- | --- |
| Reload provisioned dashboards | `curl -X POST .../api/admin/provisioning/dashboards/reload` |
| Reload provisioned datasources | `curl -X POST .../api/admin/provisioning/datasources/reload` |
| Export a dashboard's JSON | `curl .../api/dashboards/uid/<uid>` |
| Import a dashboard | `curl -X POST -d @dashboard.json .../api/dashboards/db` |
| List alert rules | `curl .../api/v1/provisioning/alert-rules` |
| Backup SQLite | `sqlite3 grafana.db ".backup backup.db"` |
| Dump PostgreSQL | `pg_dump -F c -f backup.dump grafana` |
| Restore PostgreSQL | `pg_restore -d grafana --clean backup.dump` |

## Sources

- Provisioning reference: [https://grafana.com/docs/grafana/latest/administration/provisioning/](https://grafana.com/docs/grafana/latest/administration/provisioning/)
- Dashboard JSON model: [https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/view-dashboard-json-model/](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/view-dashboard-json-model/)
- Alerting file provisioning: [https://grafana.com/docs/grafana/latest/alerting/set-up/provision-alerting-resources/file-provisioning/](https://grafana.com/docs/grafana/latest/alerting/set-up/provision-alerting-resources/file-provisioning/)
- Configure Grafana (server and database sections): [https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/)
- Grafana releases: [https://github.com/grafana/grafana/releases](https://github.com/grafana/grafana/releases)
