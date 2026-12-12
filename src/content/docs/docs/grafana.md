---
title: "Grafana Field Manual"
description: "Run Grafana 13: data sources and dashboards provisioned as code, the dashboard JSON model, variables, Grafana alerting, reverse proxy setup and database backup."
sidebar:
  label: "Grafana"
  order: 79
---

Download the [Grafana PDF](/field-manuals/grafana.pdf) for offline use, the [EPUB](/field-manuals/epub/grafana.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#grafana-field-manual).

## About This Manual

This manual covers running Grafana as a platform operator: what it is, a minimal server, deploying it with Helm or Docker Compose, API access with service accounts, provisioning data sources and dashboards as code, the dashboard JSON model, variables, Grafana-managed alerting, dashboard design rules worth enforcing, running behind a reverse proxy, and backing up the database that holds everything provisioning does not. It owns dashboards, data sources and provisioning for the series. PromQL and Prometheus alerting rules belong to [the Prometheus manual](/docs/prometheus/), and the wider metrics, logs and traces stack belongs to [the Observability manual](/docs/observability/). You need a shell, `curl` and `jq` (see [the jq and yq manual](/docs/jq_yq/)).

It was written against **Grafana 13.4.0** (released 2026-12-08), the current stable release; the same day brought patch releases for the 13.3, 13.2, 13.1, 13.0 and 12.4 lines. The Deploy Grafana section pins the [`grafana-community/grafana` Helm chart](https://artifacthub.io/packages/helm/grafana-community/grafana) version 15.0.0, which installs that same 13.4.0 app version; the chart moved out of the legacy `grafana/helm-charts` repository earlier in 2026, so use `grafana-community` for new installs. Every setting, endpoint and command was checked against the official Grafana documentation, that chart and GitHub releases on 2026-12-12. Examples use documentation addresses (192.0.2.0/24) and the name `grafana.example.org`; placeholders sit in angle brackets.

## What Grafana Is

Grafana is a web application that queries other systems and draws the answers as dashboards. It stores none of your metrics, logs or traces. Instead, each **data source** (a configured connection to Prometheus, Loki, PostgreSQL, CloudWatch and many more) answers queries, and Grafana renders the results as **panels**: a graph, a single number, a table. A **dashboard** is a page of panels saved as one JSON document. Grafana can also evaluate **alert rules** against any data source and send notifications.

A concrete example: a "Node Health" dashboard has a panel whose query is the PromQL expression `1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m]))`. When you open the dashboard, Grafana sends that query to the Prometheus data source for the selected time range and draws one line per host.

Grafana's own state (users, teams, folders, dashboards saved in the UI, service accounts, alert rules and their state, annotations) lives in a small backing database: SQLite by default, or MySQL or PostgreSQL in production. That database is separate from, and unrelated to, the data the dashboards display. Losing it loses your Grafana setup, not your metrics.

Grafana does not collect data either. Collection is the job of Prometheus, the OpenTelemetry Collector (see [the OpenTelemetry manual](/docs/opentelemetry/)), or Grafana Alloy, Grafana Labs' distribution of the OpenTelemetry Collector. Alloy replaces Grafana Agent, which reached end of life on 2025-11-01 and no longer receives fixes; if you still run Agent, migrate to Alloy.

## Run a Minimal Server

A single container is enough to try every example here. Grafana listens on port 3000.

Create a named volume and run the open source image, pinned to a version:

```console
$ docker volume create grafana-storage
```

```console
$ docker run -d --name grafana -p 3000:3000 -v grafana-storage:/var/lib/grafana grafana/grafana:13.4.0
```

`grafana/grafana` is the open source edition; Grafana Labs also publishes `grafana/grafana-enterprise`, which is free to run and recommended by the Grafana documentation, with paid features unlocked by a license. Open `http://localhost:3000`, sign in as `admin` with password `admin`, and set a new password at the prompt.

Configuration lives in `grafana.ini` (`/etc/grafana/grafana.ini` for deb and rpm packages). Every setting can also come from an environment variable named `GF_<SECTION>_<KEY>`, uppercase, with dots and dashes turned into underscores; `[server] root_url` becomes `GF_SERVER_ROOT_URL`. Environment variables suit containers and keep secrets out of the file. Package installs run as the `grafana-server` systemd unit (see [the Linux systemd manual](/docs/linux_systemd/)).

Confirm the server is up, its version, and whether it can reach its database:

```console
$ curl -s http://192.0.2.30:3000/api/health
```

## Deploy Grafana

The container command above proves Grafana runs; it keeps nothing if the container is removed. Pick one of these paths for anything you want to keep.

### On Kubernetes With Helm

Choose Helm when Grafana runs on Kubernetes. The chart moved in 2026: the legacy `grafana/helm-charts` repository is deprecated, and the current chart is published from the community-maintained successor, [`grafana-community/grafana` on Artifact Hub](https://artifacthub.io/packages/helm/grafana-community/grafana). Add that repository, not the old `grafana.github.io/helm-charts` one:

```console
$ helm repo add grafana-community https://grafana-community.github.io/helm-charts
```

Fetch the current index:

```console
$ helm repo update
```

Save the settings you actually change: persistent storage for the database described in [Back Up and Restore the Database](#back-up-and-restore-the-database), and the external URL from [Running Behind a Reverse Proxy](#running-behind-a-reverse-proxy):

```yaml
# values.yaml
persistence:
  enabled: true              # without this, grafana.db lives only in the pod
  size: 10Gi

"grafana.ini":
  server:
    root_url: "https://grafana.example.org/"
```

Install chart version 15.0.0, which pins app version 13.4.0, the release this manual is written against:

```console
$ helm upgrade --install grafana grafana-community/grafana --version 15.0.0 --namespace monitoring --create-namespace -f values.yaml
```

Confirm the pod is running:

```console
$ kubectl -n monitoring get pods -l app.kubernetes.io/name=grafana
```

The chart generates a random admin password in a Secret named after the release. Read it back:

```console
$ kubectl -n monitoring get secret grafana -o jsonpath='{.data.admin-password}' | base64 -d
```

### On Kubernetes With Manifests

Grafana ships no official plain-manifest bundle; the Helm chart above is the project's own packaging of the Deployment, Service, ConfigMaps and Secret a hand-written manifest set would otherwise duplicate. Use the Helm path, or render the chart to static YAML for a GitOps pipeline that applies plain manifests instead of running `helm install` directly:

```console
$ helm template grafana grafana-community/grafana --version 15.0.0 --namespace monitoring -f values.yaml > grafana-manifests.yaml
```

### With Docker Compose

For a single host, run the same image from a `compose.yaml` instead of a bare `docker run`, with a named volume and a healthcheck:

```yaml
# compose.yaml
services:
  grafana:
    image: grafana/grafana:13.4.0
    volumes:
      - grafana-data:/var/lib/grafana
    ports:
      - "3000:3000"
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:3000/api/health"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

volumes:
  grafana-data:
```

Start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Confirm the server answers:

```console
$ curl -s http://localhost:3000/api/health
```

These three paths are a lab starting point. For production, point `persistence` or the bind-mounted volume at real backed-up storage, switch the database to PostgreSQL or MySQL as [Back Up and Restore the Database](#back-up-and-restore-the-database) describes, set `root_url` to the address users actually reach, and keep the admin password and any OAuth or SMTP secrets out of `values.yaml`; [the Secrets manual](/docs/secrets/) covers where those belong.

## Authenticate to the API

Every task after a first look is easier through the HTTP API, so set up access before anything else. API calls authenticate with a **service account token**: a service account is a non-human Grafana identity with its own role, and each token belongs to one account, so you can revoke it without touching anyone's login. Create one under **Administration > Users and access > Service accounts**, give it the narrowest role that works, and add a token.

API keys no longer exist. Grafana migrated every remaining API key to a service account token, and automation that called `/api/auth/keys` stops working. If an old runbook tells you to create an API key, create a service account token instead.

Send the token as a bearer token:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/search
```

Grafana 13 deprecates the `/api` paths used in this manual in favor of a new `/apis` family (for dashboards, `/apis/dashboard.grafana.app/v1/namespaces/default/dashboards/<name>`, where `default` is the namespace for organization 1). The `/api` paths still work in Grafana 13, and removal is planned only for a future major release. New automation should target `/apis`.

## Provisioning as Code

Anything you set up by clicking in the UI drifts and disappears with the database; provisioning makes it reproducible. Grafana reads YAML files from `provisioning/<kind>/` on startup, pointed at by `[paths] provisioning` in `grafana.ini` (`/etc/grafana/provisioning` in packages and the container image). The kinds are `datasources`, `dashboards`, `alerting` and `plugins`.

### Data Sources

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

`access: proxy` means the browser talks to Grafana and Grafana talks to the data source, which is the right choice almost always; the old `direct` mode had the browser call the data source itself and exposed its URL and credentials to every viewer. Set a fixed `uid` so dashboards and alert rules that reference this data source by UID keep working across reprovisions. `editable: false` stops an admin from hand-editing a data source that the file will overwrite anyway. `timeInterval` tells Grafana the Prometheus scrape interval so it never picks a query step smaller than the data.

Keep credentials out of the file. Provisioning files expand environment variables written as `$VAR` or `${VAR}` (write `$$` for a literal dollar sign), and secrets go under `secureJsonData`, which Grafana encrypts in its database:

```yaml
apiVersion: 1

datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    uid: prometheus-main
    url: https://prometheus.example.org
    basicAuth: true
    basicAuthUser: grafana
    secureJsonData:
      basicAuthPassword: ${PROMETHEUS_PASSWORD}
```

Remove data sources that are no longer declared. `deleteDatasources` lists them by name and runs before the inserts and updates in the same file:

```yaml
apiVersion: 1

deleteDatasources:
  - name: Old Graphite
    orgId: 1
```

Alternatively, set `prune: true` at the top level of a data source file. Grafana then deletes any provisioned data source that disappears from the file, or whose file you delete.

### Dashboards

A dashboard provider file tells Grafana where to find dashboard JSON on disk; it does not contain the dashboards themselves.

```yaml
# provisioning/dashboards/default.yaml
apiVersion: 1

providers:
  - name: default
    orgId: 1
    type: file
    disableDeletion: false
    updateIntervalSeconds: 30
    allowUiUpdates: false
    options:
      path: /var/lib/grafana/dashboards/platform
      foldersFromFilesStructure: true
```

`updateIntervalSeconds` sets how often Grafana scans the directory for changes. `allowUiUpdates: false` blocks saving provisioned dashboards from the UI, so every edit happens in the JSON file and gets reviewed like any other change. `foldersFromFilesStructure: true` turns subdirectories under `options.path` into Grafana folders, up to 4 levels deep; it requires leaving `folder` and `folderUid` unset. `disableDeletion: true` keeps a dashboard in Grafana even after its file is removed.

Reload provisioned dashboards without restarting:

```console
$ curl -s -X POST -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/admin/provisioning/dashboards/reload
```

Reload provisioned data sources:

```console
$ curl -s -X POST -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/admin/provisioning/datasources/reload
```

Reload provisioned alerting resources:

```console
$ curl -s -X POST -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/admin/provisioning/alerting/reload
```

File provisioning is one-way: the files win. Grafana 13 also offers Git Sync, generally available since 13.0, which connects a folder to a Git repository and syncs both ways, so people can edit in the UI and open a pull request from Grafana. Pick one mechanism per folder.

## The Dashboard JSON Model

Whether a dashboard comes from a file, Git Sync or the UI, it is one JSON document, and you need to read it to debug a bad diff. Grafana 13 has two shapes of that document.

The **classic model** is what file provisioning, the `/api/dashboards` endpoints and most dashboard-as-code tools (Grafonnet, the Grafana Terraform provider) read and write. Its fields that matter day to day:

| Field | Holds |
| --- | --- |
| `title` | The display name. |
| `uid` | A stable identifier of 8 to 40 characters. Links, provisioning and alert rules should reference this, not the numeric `id`, which differs per instance. |
| `schemaVersion` | The JSON shape version; Grafana migrates older versions forward on load. |
| `panels` | The panel objects. Each has a `type` (`timeseries`, `stat`, `table` and so on), a `gridPos` (x, y, width and height on a 24-column grid), and a `targets` array of data source queries. |
| `templating.list` | The dashboard's variables, in definition order. |
| `time` | The default time range, for example `{"from": "now-6h", "to": "now"}`. |
| `refresh` | The auto-refresh interval, for example `"30s"`, or `""` for off. |
| `annotations.list` | Event sources (deployments, incidents) drawn as vertical markers on time series panels. |

The **v2 schema** came with dynamic dashboards, generally available and on by default in Grafana 13. It wraps the dashboard in a Kubernetes-style resource (`apiVersion`, `kind`, `metadata`, `spec`) and splits panels from their placement: panels are defined once in `spec.elements` and placed by `spec.layout`, with `spec.variables` and `spec.timeSettings` beside them. Grafana 13 migrates a classic dashboard to the new structure when you open it. To provision a v2 dashboard from a file, the file must use the Kubernetes resource format, and you can export a classic dashboard in either format from the UI.

Export a dashboard's classic JSON for diffing or version control:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/dashboards/uid/<uid> | jq '.dashboard'
```

Import a classic JSON file as a new or updated dashboard. The body wraps the dashboard, for example `{"dashboard": {...}, "folderUid": "<folder-uid>", "overwrite": true}`:

```console
$ curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d @dashboard.json http://192.0.2.30:3000/api/dashboards/db
```

Commit exported JSON with the numeric `id` set to `null`. The `id` is assigned per instance, and a stale one can make an import overwrite the wrong dashboard on a different instance.

## Variables and Templating

Variables let one dashboard serve every environment and service, instead of a copy per environment. A template variable turns one dashboard into many views of the same panels, chosen from a dropdown. The common types:

- `query`: values come from a data source query.
- `custom`: a fixed list you type in.
- `interval`: a list of durations such as `1m,5m,1h`, with an optional `auto` option that follows the time range like the built-in `$__interval`.
- `datasource`: lets the whole dashboard switch to another data source of one type.
- `constant`: a hidden fixed value, used to parameterize a shared dashboard template.
- Filters (`adhoc` in the JSON, renamed from "ad hoc filters" in Grafana 13): free-form label filters applied to every query.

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

`refresh: 2` means "on time range change," which keeps the option list current as you move through history; `refresh: 1` ("on dashboard load") is cheaper but can go stale. `includeAll` adds an "All" choice, and `multi: true` lets the user pick several values.

Reference a variable in a panel query as `$name` or `${name}`. A multi-value or "All" selection expands to a regular expression alternation for Prometheus, so match it with `=~`, not `=`. When a query language needs a specific shape, choose a format such as `${name:regex}`, `${name:pipe}` or `${name:csv}`.

Chain variables by referencing one inside another's query, so the `host` options narrow to the selected `env`:

```json
{
  "name": "host",
  "type": "query",
  "datasource": { "type": "prometheus", "uid": "prometheus-main" },
  "query": "label_values(up{env=~\"$env\"}, instance)"
}
```

## Alerting

Grafana alerting evaluates rules inside Grafana against any data source, then routes notifications through its own contact points and notification policy tree. It is the only alerting engine since Grafana 11, which removed legacy dashboard alerting. It can also forward to an external Alertmanager.

For alerts on Prometheus data, decide where rules live. Prometheus rule files (see [the Prometheus manual](/docs/prometheus/)) keep working when Grafana is down and can be unit tested with `promtool`. Grafana-managed rules suit alerts that combine data sources or query something Prometheus cannot see. Pick one home per alert so nobody gets paged twice.

Every Grafana alerting resource can be provisioned from `provisioning/alerting/`. An alert rule has queries (`refId` A, B and so on) and server-side **expressions** that operate on them; `condition` names the step that decides firing. Here query A computes the error ratio over the last 10 minutes (`relativeTimeRange` is in seconds), and expression C is a threshold on A:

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
            relativeTimeRange:
              from: 600
              to: 0
            datasourceUid: prometheus-main
            model:
              expr: sum(rate(http_requests_total{code=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))
              refId: A
          - refId: C
            datasourceUid: __expr__
            model:
              type: threshold
              expression: A
              refId: C
              conditions:
                - evaluator:
                    type: gt
                    params: [0.05]
        noDataState: NoData
        execErrState: Error
        labels:
          severity: page
        annotations:
          summary: Error ratio above 5 percent
```

`noDataState` and `execErrState` decide what happens when the query returns nothing or fails; the defaults are `NoData` and `Alerting`.

A contact point is a named destination. This one posts to a Slack incoming webhook; pass the URL through an environment variable rather than committing it:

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
          url: ${SLACK_WEBHOOK_URL}
```

The notification policy tree decides which contact point receives which alerts:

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

The policy tree is one resource. Provisioning it replaces the whole tree, not a branch, so keep the entire tree in one reviewed file and do not edit it in the UI.

List rule definitions as provisioned:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/v1/provisioning/alert-rules | jq '.[] | {uid, title}'
```

Show each rule's current state (`inactive`, `pending` or `firing`) and health through the Prometheus-compatible endpoint:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/prometheus/grafana/api/v1/rules | jq '.data.groups[].rules[] | {name, state, health}'
```

List the alerts currently firing, through the Alertmanager-compatible endpoint:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/alertmanager/grafana/api/v2/alerts | jq '.[] | {labels, status}'
```

## Dashboard Design Rules

Provisioning makes dashboards reproducible; these rules make them useful during an incident.

- One dashboard answers one question. A dashboard that tries to be the overview, the incident drill-down and the capacity plan serves none of them well.
- Put the answer at the top. The first row is status and the headline number; detail panels follow, in the order you would look at them during an incident.
- Every panel states its unit. Set the unit in the panel options, not the title, so axes and tooltips format it.
- Fix the Y-axis range for ratios and percentages (0 to 1, or 0 to 100). An auto-scaled axis makes a flat 2 percent error rate look like a crisis.
- Name panels for what they show, not for the query. "p99 request latency" beats `http_request_duration_seconds_bucket`.
- Use template variables instead of cloning dashboards per environment or service. Clones drift the first time someone fixes only one copy.
- Annotate deployments, so a step change on a graph can be matched to a release at a glance.
- Do not treat a panel's threshold line as an alert. A red line helps someone looking at the screen; an alert rule pages someone who is not.
- Keep the panel count low enough that the dashboard loads quickly. Every panel is at least one query, and a slow dashboard gets skipped in an incident, when it matters most.

## Running Behind a Reverse Proxy

In production Grafana usually sits behind a reverse proxy that terminates TLS (see [the nginx manual](/docs/nginx/) and [the TLS Certificates manual](/docs/tls_certificates/)). Grafana must know the URL users see, or OAuth callbacks, share links and asset paths break. `root_url` is that full external URL, including any sub-path.

Serving from a sub-path such as `/grafana/` works two ways, and the proxy and Grafana must agree on which:

- The proxy passes the `/grafana/` prefix through, and Grafana serves under it (`serve_from_sub_path = true`). This is the setup below.
- The proxy strips the prefix before forwarding, and Grafana serves from root (`serve_from_sub_path = false`, the default).

Mixing the two gives a login page with every CSS and JavaScript link broken.

```ini
# grafana.ini
[server]
domain = grafana.example.org
root_url = https://grafana.example.org/grafana/
serve_from_sub_path = true
```

An nginx configuration that keeps the prefix, including the WebSocket upgrade that Grafana Live (real-time dashboard updates) needs on `/api/live/`:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name grafana.example.org;

    location /grafana/ {
        proxy_pass http://192.0.2.30:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /grafana/api/live/ {
        proxy_pass http://192.0.2.30:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
    }
}
```

`proxy_pass` without a URI path forwards the request path unchanged, prefix included. The `ssl_certificate` lines are omitted for brevity.

## Back Up and Restore the Database

Provisioning files rebuild data sources, provisioned dashboards and provisioned alerting, but everything people created in the UI lives only in Grafana's database: users, teams, service accounts and tokens, folders and their permissions, UI-built dashboards and their version history, alert rules and silences made in the UI, and annotations. Back it up on a schedule and before every upgrade; Grafana migrates the database schema forward when a new version starts, so rolling back means restoring the backup taken before the upgrade. [The Backup and Recovery manual](/docs/backup_recovery/) covers schedules and off-site copies.

### SQLite (the Default)

SQLite is a single file, `grafana.db` in the data directory. The Grafana documentation does not recommend SQLite for production; use MySQL or PostgreSQL once more than a few people edit dashboards or alerting load grows.

Do not copy `grafana.db` with `cp` while Grafana runs; a copy taken mid-write can be inconsistent. SQLite's `.backup` command takes a consistent snapshot of a live database:

```console
$ sudo sqlite3 /var/lib/grafana/grafana.db ".backup /var/backups/grafana/grafana-$(date +%F).db"
```

Check the copy before you rely on it:

```console
$ sudo sqlite3 /var/backups/grafana/grafana-2026-12-09.db "PRAGMA integrity_check;"
```

Restore by stopping Grafana, replacing the file, and starting it again.

Stop the service:

```console
$ sudo systemctl stop grafana-server
```

Warning: the next command overwrites the live database with the backup.

```console
$ sudo cp /var/backups/grafana/grafana-2026-12-09.db /var/lib/grafana/grafana.db
```

Give the file back to the `grafana` user:

```console
$ sudo chown grafana:grafana /var/lib/grafana/grafana.db
```

Start the service:

```console
$ sudo systemctl start grafana-server
```

### PostgreSQL

Dump with the standard tools; nothing about it is Grafana-specific (see [the Databases manual](/docs/databases/)):

```console
$ pg_dump -h 192.0.2.40 -U grafana -F c -f grafana-$(date +%F).dump grafana
```

Warning: `--clean` drops existing objects in the target database before restoring. Stop Grafana first.

```console
$ pg_restore -h 192.0.2.40 -U grafana -d grafana --clean grafana-2026-12-09.dump
```

Whichever backend you run, also back up `grafana.ini`, the provisioning directory, and the data directory (`/var/lib/grafana` by default), which holds installed plugins and rendered image and report files. Keep the `[security] secret_key` with the backup: Grafana encrypts data source passwords and other secrets with it, and a restored database without the matching key cannot decrypt them.

## When It Breaks

Start with three checks, in order, before you change anything.

Confirm the server is up and its database answers:

```console
$ curl -s http://192.0.2.30:3000/api/health
```

Confirm the data source behind the dashboard answers:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/datasources/uid/<uid>/health
```

Confirm the dashboard's stored time range and variables are what you expect:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/dashboards/uid/<uid> | jq '.dashboard | {time, templating: .templating.list}'
```

### Every Panel Shows "No Data"

Symptom: every panel on a dashboard that used to work shows no data, but the data source health check passes.

The most common cause is a time range saved as an absolute range during testing. Check the saved range against when the metric has samples:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/dashboards/uid/<uid> | jq '.dashboard.time'
```

Next, open a panel's query inspector and run the same query directly against the data source. If it returns nothing there, the problem is upstream: see [the Prometheus manual](/docs/prometheus/) for a missing metric. A variable that resolved to an empty value also empties every panel that uses it.

### My Dashboard Edits Revert or Will Not Save

Symptom: saving a dashboard fails with a message that it is provisioned, or an edit disappears later.

The dashboard comes from a file. With `allowUiUpdates: false`, the UI refuses to save it. With `allowUiUpdates: true`, the save works, but Grafana always overwrites the database copy with the file the next time it loads that file. Edit the JSON file, or use Git Sync if the team wants to edit in the UI.

### Variable Dropdown Is Empty

Symptom: a `query` variable shows no options.

Run the variable's query directly against the data source. A `label_values()` call that returns nothing upstream returns nothing in the dropdown; the cause is almost always the data source side (wrong metric name, or no samples in the dashboard's time range).

Check whether the variable depends on another variable whose value no longer matches anything; the empty result cascades without an error. A chained query that uses `=` with a multi-value parent also matches nothing; use `=~`.

### Alert Stays in Pending

Symptom: a rule shows `pending` and never reaches `firing`.

`for` has not elapsed. A rule with `for: 10m` needs the condition true at every evaluation for 10 minutes; one false evaluation resets the clock. Watch the rule's state across a few evaluations:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/prometheus/grafana/api/v1/rules | jq '.data.groups[].rules[] | select(.name=="<rule-title>") | {state, health, lastError}'
```

If the value hovers around the threshold, the alert is flapping; widen the query's window or set a threshold the condition crosses decisively.

### Login Loops Behind the Proxy

Symptom: signing in returns to the login page, or an OAuth sign-in never completes.

`root_url` does not match what the browser requested, so Grafana sets a cookie or issues a redirect for the wrong origin. Confirm `root_url`, `serve_from_sub_path`, and the proxy's `Host` and `X-Forwarded-Proto` headers agree. A frequent mismatch is `https://` in `root_url` while the proxy forwards plain HTTP without `X-Forwarded-Proto`.

### Pods Stay Pending After the Helm Install

Symptom: `kubectl -n monitoring get pods -l app.kubernetes.io/name=grafana` shows the pod stuck `Pending` after `helm upgrade --install`.

Likely causes, in order: `persistence.enabled: true` but no default `StorageClass` exists for the `PersistentVolumeClaim`, or the pod's resource requests do not fit any node. Check the reason Kubernetes gives:

```console
$ kubectl -n monitoring describe pod -l app.kubernetes.io/name=grafana
```

Confirm a default storage class exists, or set `persistence.enabled: false` for a disposable lab instance; lower the chart's `resources.requests` to fit the node otherwise.

### "Database Is Locked" Errors

Symptom: intermittent `database is locked` errors in the Grafana log or in the UI.

SQLite allows one writer at a time, so contention appears as concurrent editors and alerting state writes grow. Grafana retries briefly, and the message at startup alone is harmless. If users see errors, migrate to PostgreSQL or MySQL; the documentation does not recommend SQLite for production.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Helm chart | `helm upgrade --install grafana grafana-community/grafana --version 15.0.0 -n monitoring --create-namespace -f values.yaml` |
| Read the generated admin password | `kubectl -n monitoring get secret grafana -o jsonpath='{.data.admin-password}' \| base64 -d` |
| Start the Compose stack | `docker compose up -d` |
| Health and version | `curl -s http://<host>:3000/api/health` |
| Data source health | `curl -s -H "Authorization: Bearer <token>" .../api/datasources/uid/<uid>/health` |
| Reload dashboards | `curl -X POST ... .../api/admin/provisioning/dashboards/reload` |
| Reload data sources | `curl -X POST ... .../api/admin/provisioning/datasources/reload` |
| Reload alerting | `curl -X POST ... .../api/admin/provisioning/alerting/reload` |
| Export a dashboard | `curl ... .../api/dashboards/uid/<uid> \| jq '.dashboard'` |
| Import a dashboard | `curl -X POST -d @dashboard.json ... .../api/dashboards/db` |
| Alert rule states | `curl ... .../api/prometheus/grafana/api/v1/rules` |
| Firing alerts | `curl ... .../api/alertmanager/grafana/api/v2/alerts` |
| Back up SQLite | `sqlite3 grafana.db ".backup backup.db"` |
| Dump PostgreSQL | `pg_dump -F c -f backup.dump grafana` |

| Item | Value |
| --- | --- |
| Port | 3000 |
| Config file (packages) | `/etc/grafana/grafana.ini` |
| Environment override | `GF_<SECTION>_<KEY>` |
| Provisioning directory | `/etc/grafana/provisioning/{datasources,dashboards,alerting,plugins}` |
| Data directory | `/var/lib/grafana` (holds `grafana.db` and plugins) |
| First sign-in | `admin` / `admin`, then change it |
| Variable refresh | `1` on dashboard load, `2` on time range change |
| Dashboard `uid` | 8 to 40 characters |

## Sources

- [`grafana-community/grafana` on Artifact Hub](https://artifacthub.io/packages/helm/grafana-community/grafana): the current Helm chart, its values and the `grafana-community/helm-charts` repository it replaced `grafana/helm-charts` with.
- [Helm repository migration announcement](https://community.grafana.com/t/helm-repository-migration-grafana-community-charts/160983): why the chart moved and the new repository URL.
- Provisioning reference (data sources, dashboard providers, environment variables, `prune`, folder depth): [https://grafana.com/docs/grafana/latest/administration/provisioning/](https://grafana.com/docs/grafana/latest/administration/provisioning/)
- Dashboard JSON model, classic and v2: [https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/view-dashboard-json-model/](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/view-dashboard-json-model/)
- What's new in Grafana 13 (dynamic dashboards, Git Sync, `/api` deprecation): [https://grafana.com/docs/grafana/latest/whatsnew/whats-new-in-v13/whats-new-in-v13-0/](https://grafana.com/docs/grafana/latest/whatsnew/whats-new-in-v13/whats-new-in-v13-0/)
- HTTP API structure, `/apis` paths and namespaces: [https://grafana.com/docs/grafana/latest/developer-resources/api-reference/http-api/apis/](https://grafana.com/docs/grafana/latest/developer-resources/api-reference/http-api/apis/)
- Alerting file provisioning: [https://grafana.com/docs/grafana/latest/alerting/set-up/provision-alerting-resources/file-provisioning/](https://grafana.com/docs/grafana/latest/alerting/set-up/provision-alerting-resources/file-provisioning/)
- Configure Grafana (server, database and paths settings, environment variables): [https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/)
- Run Grafana in Docker: [https://grafana.com/docs/grafana/latest/setup-grafana/installation/docker/](https://grafana.com/docs/grafana/latest/setup-grafana/installation/docker/)
- Run Grafana behind a reverse proxy (sub-path and Grafana Live): [https://grafana.com/tutorials/run-grafana-behind-a-proxy/](https://grafana.com/tutorials/run-grafana-behind-a-proxy/)
- API keys migrated to service accounts: [https://grafana.com/docs/grafana/latest/administration/service-accounts/migrate-api-keys/](https://grafana.com/docs/grafana/latest/administration/service-accounts/migrate-api-keys/)
- Migrate from Grafana Agent to Alloy: [https://grafana.com/docs/alloy/latest/set-up/migrate/](https://grafana.com/docs/alloy/latest/set-up/migrate/)
- Grafana releases: [https://github.com/grafana/grafana/releases](https://github.com/grafana/grafana/releases)
