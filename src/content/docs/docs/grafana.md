---
title: "Grafana Field Manual"
description: "Run Grafana 13: data sources and dashboards provisioned as code, the dashboard JSON model, variables, Grafana alerting, reverse proxy setup and database backup."
sidebar:
  label: "Grafana"
  order: 102
---

Download the [Grafana PDF](/field-manuals/grafana.pdf) for offline use, the [EPUB](/field-manuals/epub/grafana.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#grafana-field-manual).

## About This Manual

This manual covers running Grafana as a platform operator: a first server, deploying it with Helm or Docker Compose, API access with service accounts, data sources and dashboards provisioned as code, the dashboard JSON model, variables, dashboard design, Grafana-managed alerting, running behind a reverse proxy, and backing up Grafana's own database. It owns dashboards, data sources and provisioning for the series. PromQL and Prometheus alerting rules belong to [the Prometheus manual](/docs/prometheus/), and the wider metrics, logs and traces stack belongs to [the Observability manual](/docs/observability/). You need a shell, `curl`, `jq` (see [the jq and yq manual](/docs/jq_yq/)) and a working data source; the Kubernetes path also needs Helm and a cluster.

It was written against **Grafana 13.4.0** (released 2026-12-08), the current stable release; the same day brought patch releases for the 13.3, 13.2, 13.1, 13.0 and 12.4 lines. The Deploy Grafana section pins the [`grafana-community/grafana` Helm chart](https://artifacthub.io/packages/helm/grafana-community/grafana) version 15.0.0, which installs that same 13.4.0 app version. Every setting, endpoint and command was checked against the official Grafana documentation, that chart and GitHub releases on 2026-12-12. Examples use documentation addresses (192.0.2.0/24) and the name `grafana.example.org`; placeholders sit in angle brackets.

## Grafana Purpose and Scope

Grafana is a web application that queries other systems and draws the answers as dashboards. It stores none of your metrics, logs or traces. Instead, each **data source** (a configured connection to Prometheus, Loki, PostgreSQL, CloudWatch and many more) answers queries, and Grafana renders the results as **panels**: a graph, a single number, a table. A **dashboard** is a page of panels saved as one JSON document. Grafana can also evaluate **alert rules** against any data source and send notifications.

A concrete example: a "Node Health" dashboard has a panel whose query is the PromQL (Prometheus query language) expression `1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m]))`. When you open the dashboard, Grafana sends that query to the Prometheus data source for the selected time range and draws one line per host.

Grafana's own state (users, teams, folders, dashboards saved in the UI, service accounts, alert rules and their state, annotations) lives in a small backing database: SQLite by default, or MySQL or PostgreSQL in production. That database is separate from, and unrelated to, the data the dashboards display. Losing it loses your Grafana setup, not your metrics. The figure shows which side opens each connection: your browser talks only to Grafana, and Grafana does all the querying.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/grafana-light.svg" alt="Grafana in three lanes: your browser, the Grafana host, and the data sources. 1: your browser talks only to the Grafana server on port 3000. 2: in proxy mode the Grafana server, not the browser, sends each panel query to the data sources, such as Prometheus on port 9090 and Loki on port 3100. Those systems hold the metrics and logs; Grafana stores none of them. Grafana keeps its own state (users, dashboards saved in the UI, alert rules) in a backing database, SQLite by default or PostgreSQL in production." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/grafana-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Notice that every arrow to a data source starts at the Grafana server, not the browser. The backing database holds only Grafana's own setup; the metrics and logs stay in the data sources.</figcaption>
</figure>

Grafana does not collect data either. Collection is the job of Prometheus, the OpenTelemetry Collector (see [the OpenTelemetry manual](/docs/opentelemetry/)), or Grafana Alloy, the distribution of the OpenTelemetry Collector from Grafana Labs, the company that develops Grafana. Alloy replaces Grafana Agent, which reached end of life on 2025-11-01 and no longer receives fixes. If you still run Agent, migrate to Alloy.

## Run a Minimal Server

A single container is enough to try every example in this manual. Grafana listens on port 3000.

Create a named volume so the database survives when you remove or replace the container:

```console
$ docker volume create grafana-storage
```

Run the open source image, pinned to a version:

```console
$ docker run -d --name grafana -p 3000:3000 -v grafana-storage:/var/lib/grafana grafana/grafana:13.4.0
```

`grafana/grafana` is the open source edition. Grafana Labs also publishes `grafana/grafana-enterprise`, which is free to run and is the edition the Grafana documentation recommends; a paid license turns on its extra features. Open `http://localhost:3000`, sign in as `admin` with password `admin`, and set a new password at the prompt.

Confirm the server is up, its version, and whether it can reach its database:

```console
$ curl -s http://localhost:3000/api/health
```

The answer is a small JSON object. `"database": "ok"` means Grafana can reach its backing database, and `version` shows the running release. Examples after this section use `192.0.2.30` as the address of the Grafana server.

Configuration lives in `grafana.ini` (`/etc/grafana/grafana.ini` for deb and rpm packages), a file split into `[sections]` of `key = value` settings. Every setting can also come from an environment variable named `GF_<SECTION>_<KEY>`, uppercase, with dots and dashes turned into underscores. For example, `root_url` in the `[server]` section becomes `GF_SERVER_ROOT_URL`. Environment variables suit containers and keep secrets out of the file. Package installs run as the `grafana-server` systemd unit (see [the Linux systemd manual](/docs/linux_systemd/)).

## Deploy Grafana

The container above is a test instance: it has no restart policy, no health check and no backup plan. Pick one of these paths for an instance you want to keep.

### On Kubernetes With Helm

Choose Helm when Grafana runs on Kubernetes (see [the Helm manual](/docs/helm/)). The chart moved in 2026: the legacy `grafana/helm-charts` repository is deprecated, and the current chart is published from the community-maintained successor, [`grafana-community/grafana` on Artifact Hub](https://artifacthub.io/packages/helm/grafana-community/grafana). Use it for new installs.

Add the new repository, not the old `grafana.github.io/helm-charts` one:

```console
$ helm repo add grafana-community https://grafana-community.github.io/helm-charts
```

Fetch the current index:

```console
$ helm repo update
```

Save only the settings you change in a values file. This one turns on persistent storage for the database described in [Back Up and Restore the Database](#back-up-and-restore-the-database), and sets the external URL from [Run Behind a Reverse Proxy](#run-behind-a-reverse-proxy):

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

Grafana ships no official plain-manifest bundle. The Helm chart above is the project's own packaging of the Deployment, Service, ConfigMaps and Secret that a hand-written manifest set would otherwise duplicate. If your GitOps pipeline applies plain manifests instead of running `helm install`, render the chart to static YAML:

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

Confirm the container is healthy. The `STATUS` column shows `healthy` after the first successful check:

```console
$ docker compose ps
```

Confirm the server answers:

```console
$ curl -s http://localhost:3000/api/health
```

### Move From a Lab Install to Production

These three paths are a lab starting point. For production:

- Point `persistence` or the Compose volume at storage that you back up.
- Switch the database to PostgreSQL or MySQL, as [Back Up and Restore the Database](#back-up-and-restore-the-database) describes.
- Set `root_url` to the address users reach.
- Keep the admin password and any OAuth or SMTP secrets out of `values.yaml`. [The Secrets manual](/docs/secrets/) covers where those belong.

## Authenticate to the API

Every task after a first look is faster through the HTTP API, so set up access before anything else. Most API calls authenticate with a **service account token**. A service account is a non-human Grafana identity with its own role, such as `Viewer`, `Editor` or `Admin`, and each token belongs to one account, so you can revoke the token without touching anyone's login.

To create one, open **Administration > Users and access > Service accounts**, add a service account with the narrowest role that works, and add a token to it. Copy the token when Grafana shows it; Grafana does not show it again.

Send the token as a bearer token. This call lists dashboards and folders:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/search
```

The admin endpoints under `/api/admin/`, which include the provisioning reload calls in the next section, do not accept service account tokens. They need basic authentication (user name and password) as a user with the Grafana server administrator permission, such as the built-in `admin` user.

API keys no longer exist. Grafana migrated every remaining API key to a service account token, and automation that called `/api/auth/keys` stops working. If an old runbook tells you to create an API key, create a service account token instead.

Grafana 13 deprecates the `/api` paths used in this manual in favor of a new `/apis` family. For dashboards, the new path is `/apis/dashboard.grafana.app/v1/namespaces/default/dashboards/<name>`, where `default` is the namespace for organization 1. The `/api` paths still work in Grafana 13, and removal is planned only for a future major release. New automation should target `/apis`.

## Provision Grafana From Files

Anything you set up by clicking in the UI exists only in the database: it changes without review and is lost with the database. Provisioning makes it reproducible. Grafana reads YAML files from `provisioning/<kind>/` on startup. The `provisioning` key in the `[paths]` section of `grafana.ini` sets the parent directory (`/etc/grafana/provisioning` in packages and the container image). The kinds are `datasources`, `dashboards`, `alerting` and `plugins`.

### Provision Data Sources

A data source file declares each connection Grafana uses to query a backend. This one connects to a Prometheus server:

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

What each setting does:

- `access: proxy` means the browser talks to Grafana and the Grafana server talks to the data source. Use it. The old `direct` mode had the browser call the data source itself, which exposed its URL and credentials to every viewer. Because of proxy mode, the `url` must be reachable from the Grafana server, not from your laptop.
- `uid` is a fixed identifier. Set it so dashboards and alert rules that reference this data source by UID keep working when you provision it again.
- `editable: false` stops an admin from hand-editing a data source that the file overwrites anyway.
- `timeInterval` tells Grafana the Prometheus scrape interval, so Grafana never picks a query step smaller than the data.

Keep credentials out of the file. Provisioning files expand environment variables written as `$VAR` or `${VAR}` (write `$$` for a literal dollar sign). Grafana expands `${VAR}` first and then makes a second `$VAR` pass, so a password that contains a `$` is cut short in the braced form. Use the unbraced form for secrets, so dollar signs in the value survive. Secrets go under `secureJsonData`, which Grafana encrypts in its database:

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
      basicAuthPassword: $PROMETHEUS_PASSWORD
```

Removing an entry from the file does not remove the data source from Grafana. To remove data sources you no longer declare, list them by name under `deleteDatasources`. Grafana runs the deletes before the inserts and updates in the same file:

```yaml
apiVersion: 1

deleteDatasources:
  - name: Old Graphite
    orgId: 1
```

Alternatively, set `prune: true` at the top level of a data source file. Grafana then deletes any provisioned data source that disappears from the file, or whose file you delete.

### Provision Dashboards

A dashboard provider file tells Grafana where to find dashboard JSON on disk. It does not contain the dashboards themselves; each dashboard is a JSON file in the directory it names:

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

What each setting does:

- `updateIntervalSeconds` sets how often Grafana scans the directory for changes.
- `allowUiUpdates: false` blocks saving provisioned dashboards from the UI, so every edit happens in the JSON file and gets reviewed like any other change.
- `foldersFromFilesStructure: true` turns subdirectories under `options.path` into Grafana folders, up to 4 levels deep. It requires leaving `folder` and `folderUid` unset.
- `disableDeletion: true` keeps a dashboard in Grafana even after its file is removed. With `false`, removing the file removes the dashboard.

### Reload Provisioned Files Without a Restart

Grafana reads data source and alerting files only at startup. Dashboard files are also rescanned every `updateIntervalSeconds`. To apply a change at once without a restart, call the reload endpoint for that kind. These are admin endpoints, so they use basic authentication as a server administrator, not a service account token (see [Authenticate to the API](#authenticate-to-the-api)).

Reload provisioned dashboards:

```console
$ curl -s -X POST -u admin:<password> http://192.0.2.30:3000/api/admin/provisioning/dashboards/reload
```

Reload provisioned data sources:

```console
$ curl -s -X POST -u admin:<password> http://192.0.2.30:3000/api/admin/provisioning/datasources/reload
```

Reload provisioned alerting resources:

```console
$ curl -s -X POST -u admin:<password> http://192.0.2.30:3000/api/admin/provisioning/alerting/reload
```

### Choose File Provisioning or Git Sync

File provisioning is one-way: when the file and the UI disagree, the file takes priority. Grafana 13 also offers Git Sync, generally available since 13.0. Git Sync connects a folder to a Git repository and syncs in both directions, so people can edit in the UI and open a pull request from Grafana. Pick one mechanism per folder.

## The Dashboard JSON Model

Whether a dashboard comes from a file, Git Sync or the UI, it is one JSON document. You need to read it to review a change or debug a bad diff. Grafana 13 has two shapes of that document.

The **classic model** is what file provisioning, the `/api/dashboards` endpoints and most dashboard-as-code tools read and write. Two common tools are Grafonnet, a Jsonnet library that generates dashboard JSON, and the Grafana Terraform provider. These are the fields you use day to day:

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

The **v2 schema** came with dynamic dashboards, the newer dashboard layout and editing system, generally available and on by default in Grafana 13. It wraps the dashboard in a Kubernetes-style resource (`apiVersion`, `kind`, `metadata`, `spec`) and separates panels from their placement: panels are defined once in `spec.elements` and placed by `spec.layout`, with `spec.variables` and `spec.timeSettings` beside them. Grafana 13 migrates a classic dashboard to the new structure when you open it. To provision a v2 dashboard from a file, the file must use the Kubernetes resource format. You can export a classic dashboard in either format from the UI.

Export a dashboard's classic JSON for diffing or version control:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/dashboards/uid/<uid> | jq '.dashboard'
```

Import a classic JSON file as a new or updated dashboard. The request body wraps the dashboard, for example `{"dashboard": {...}, "folderUid": "<folder-uid>", "overwrite": true}`:

```console
$ curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d @dashboard.json http://192.0.2.30:3000/api/dashboards/db
```

Commit exported JSON with the numeric `id` set to `null`. Each instance assigns its own `id`, and a stale one can make an import overwrite the wrong dashboard on a different instance.

## Reuse One Dashboard With Variables

A template variable is a dropdown at the top of a dashboard whose selected value goes into every panel query. With variables, one dashboard serves every environment and service, instead of one copy per environment. The common types:

- `query`: values come from a data source query.
- `custom`: a fixed list you type in.
- `interval`: a list of durations such as `1m,5m,1h`, with an optional `auto` option that follows the time range like the built-in `$__interval` (the time between data points that Grafana calculates from the time range and panel width).
- `datasource`: lets the whole dashboard switch to another data source of one type.
- `constant`: a hidden fixed value, used to parameterize a shared dashboard template.
- Filters (`adhoc` in the JSON, renamed from "ad hoc filters" in Grafana 13): free-form label filters applied to every query.

This query variable fills its dropdown with the values of the `env` label:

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

`refresh: 2` means "on time range change," which keeps the option list current as you move back in time. `refresh: 1` ("on dashboard load") is cheaper, but the list can go out of date. `includeAll` adds an "All" choice, and `multi: true` lets the user pick several values.

Reference a variable in a panel query as `$name` or `${name}`. For Prometheus, a multi-value or "All" selection expands to a regular expression of the form `value1|value2`, so match it with `=~`, not `=`. When a query language needs a specific shape, choose a format such as `${name:regex}`, `${name:pipe}` or `${name:csv}`.

To chain variables, reference one inside another's query. Here the `host` options narrow to the selected `env`:

```json
{
  "name": "host",
  "type": "query",
  "datasource": { "type": "prometheus", "uid": "prometheus-main" },
  "query": "label_values(up{env=~\"$env\"}, instance)"
}
```

## Design Dashboards for Incidents

Provisioning makes dashboards reproducible; these rules make them useful when someone opens them during an incident.

- One dashboard answers one question. A dashboard that tries to be the overview, the incident drill-down and the capacity plan does none of those jobs well.
- Put the answer at the top. The first row is status and the headline number. Detail panels follow, in the order you would look at them during an incident.
- Every panel states its unit. Set the unit in the panel options, not the title, so axes and tooltips format it.
- Fix the Y-axis range for ratios and percentages (0 to 1, or 0 to 100). An auto-scaled axis makes a steady 2 percent error rate look like a large spike.
- Name panels for what they show, not for the query. Use "p99 request latency", not `http_request_duration_seconds_bucket`.
- Use template variables instead of copying dashboards per environment or service. Copies diverge the first time someone fixes only one of them.
- Annotate deployments, so you can match a step change on a graph to a release.
- Do not treat a panel's threshold line as an alert. A red line helps someone who is looking at the screen; an alert rule notifies someone who is not. The next section covers alert rules.
- Keep the panel count low enough that the dashboard loads quickly. Every panel runs at least one query, and people stop opening a slow dashboard during an incident.

## Alert With Grafana-Managed Rules

Grafana alerting evaluates rules inside Grafana against data sources that support alerting, then sends notifications through its own contact points and notification policy tree. Check that a data source plugin supports alerting before you design a rule on it. It is the only alerting engine since Grafana 11, which removed legacy dashboard alerting. It can also forward alerts to an external Alertmanager. For what makes an alert worth sending, see [the Observability manual](/docs/observability/).

### Choose Where Alert Rules Live

For alerts on Prometheus data, decide first where the rules live. Prometheus rule files (see [the Prometheus manual](/docs/prometheus/)) keep working when Grafana is down and can be unit tested with `promtool`. Grafana-managed rules suit alerts that combine data sources or query something Prometheus cannot see. Pick one home per alert so nobody is paged twice.

### Provision an Alert Rule

Every Grafana alerting resource can be provisioned from `provisioning/alerting/`. An alert rule has queries (`refId` A, B and so on) and server-side **expressions**, which are calculations Grafana runs on the query results. `condition` names the step that decides whether the rule fires. A step with `datasourceUid: __expr__` is an expression, not a data source query. A threshold needs one number per series, so query A is an instant query (`instant: true`, `range: false`): it returns the current five-minute error ratio, because both `rate` windows are `[5m]`. `relativeTimeRange` (in seconds) sets the time range Grafana passes to the query; it does not change those PromQL windows. Expression C is a threshold on A, and `for: 10m` requires the ratio to stay above it at every evaluation for ten minutes:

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
              instant: true
              range: false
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

`for: 10m` means the condition must stay true for 10 minutes before the rule fires; until then the rule is `pending`. `noDataState` and `execErrState` decide what happens when the query returns nothing or fails. The defaults are `NoData` and `Alerting`.

### Send Notifications to a Contact Point

A contact point is a named destination for notifications. This one posts to a Slack incoming webhook. Pass the URL through an environment variable instead of committing it:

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

The notification policy tree decides which contact point receives which alerts, how alerts are grouped into one notification, and how often a notification repeats. In this example, the root policy sends every alert to `oncall-slack`:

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

The timing settings work like this:

- `group_by` puts alerts with the same `alertname` into one notification.
- `group_wait` is how long Grafana waits to collect alerts for a new group before the first notification.
- `group_interval` is how long Grafana waits before it notifies about new alerts added to a group that already notified.
- `repeat_interval` is how long Grafana waits before it sends the same still-firing alerts again.

The policy tree is one resource. Provisioning it replaces the whole tree, not one branch, so keep the entire tree in one reviewed file and do not edit it in the UI.

### Check Rule State and Firing Alerts

After you provision rules, confirm Grafana loaded them and see what they are doing. List rule definitions as provisioned:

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

## Run Behind a Reverse Proxy

In production Grafana usually sits behind a reverse proxy that terminates TLS (see [the nginx manual](/docs/nginx/) and [the TLS Certificates manual](/docs/tls_certificates/)). Grafana must know the URL users see, or OAuth callbacks, share links and asset paths break. `root_url` is that full external URL, including any sub-path.

You can serve Grafana from a sub-path such as `/grafana/` in two ways, and the proxy and Grafana must agree on which one:

- The proxy passes the `/grafana/` prefix through, and Grafana serves under it (`serve_from_sub_path = true`). The example below uses this setup.
- The proxy strips the prefix before forwarding, and Grafana serves from root (`serve_from_sub_path = false`, the default).

If the two sides disagree, the login page loads with every CSS and JavaScript link broken.

Set the external URL and sub-path in `grafana.ini`:

```ini
# grafana.ini
[server]
domain = grafana.example.org
root_url = https://grafana.example.org/grafana/
serve_from_sub_path = true
```

This nginx configuration keeps the prefix. It also passes the WebSocket upgrade that Grafana Live (real-time dashboard updates) needs on `/api/live/`:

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

`proxy_pass` without a URI path forwards the request path unchanged, prefix included. The example leaves out the `ssl_certificate` lines; add your own.

## Back Up and Restore the Database

Provisioning files rebuild data sources, provisioned dashboards and provisioned alerting. Everything people created in the UI lives only in Grafana's database: users, teams, service accounts and tokens, folders and their permissions, UI-built dashboards and their version history, alert rules and silences made in the UI, and annotations. Back it up on a schedule and before every upgrade. Grafana migrates the database schema forward when a new version starts, so rolling back an upgrade means restoring the backup taken before it. [The Backup and Recovery manual](/docs/backup_recovery/) covers schedules and off-site copies.

### SQLite (the Default)

SQLite is a single file, `grafana.db` in the data directory. The Grafana documentation does not recommend SQLite for production. Use MySQL or PostgreSQL once more than a few people edit dashboards or alerting load grows.

The commands in this section are for a package install, where systemd runs `grafana-server` and the data directory is `/var/lib/grafana`. For the Docker Compose deployment, see [SQLite in a Docker Compose Install](#sqlite-in-a-docker-compose-install).

Create the backup directory, readable only by root:

```console
$ sudo install -d -m 700 /var/backups/grafana
```

Set the backup path once, so the backup and the check use the same file:

```console
$ BACKUP=/var/backups/grafana/grafana-$(date +%F).db
```

Do not copy `grafana.db` with `cp` while Grafana runs, because a copy taken mid-write can be inconsistent. SQLite's `.backup` command takes a consistent snapshot of a live database:

```console
$ sudo sqlite3 /var/lib/grafana/grafana.db ".backup $BACKUP"
```

Check the copy before you rely on it. Open it read-only, so a wrong path fails with `unable to open database` instead of creating an empty database. A good copy prints `ok`:

```console
$ sudo sqlite3 -readonly "$BACKUP" "PRAGMA integrity_check;"
```

To restore, choose the backup on purpose, check it, stop Grafana, replace the file, and start Grafana again.

List the backups and pick the one taken before the change you are undoing:

```console
$ sudo ls -l /var/backups/grafana
```

Set the path to the backup you chose:

```console
$ RESTORE=/var/backups/grafana/grafana-<yyyy-mm-dd>.db
```

Check that backup the same way. Continue only if it prints `ok`:

```console
$ sudo sqlite3 -readonly "$RESTORE" "PRAGMA integrity_check;"
```

Stop the service:

```console
$ sudo systemctl stop grafana-server
```

Warning: the next command overwrites the live database with the backup.

```console
$ sudo cp "$RESTORE" /var/lib/grafana/grafana.db
```

Give the file back to the `grafana` user:

```console
$ sudo chown grafana:grafana /var/lib/grafana/grafana.db
```

Start the service:

```console
$ sudo systemctl start grafana-server
```

### SQLite in a Docker Compose Install

In the Docker Compose deployment, `grafana.db` lives in the `grafana-data` volume. Copy it while the container is stopped, so the copy is consistent, and keep its owner with `cp -p`, so a restored file stays writable by Grafana. Run these commands from the directory that holds `compose.yaml`.

Create the backup directory on the host:

```console
$ sudo install -d -m 700 /var/backups/grafana
```

Stop the container:

```console
$ docker compose stop grafana
```

Copy the database from the volume into the backup directory, using a one-off container from the same service:

```console
$ docker compose run --rm --no-deps --user 0 -v /var/backups/grafana:/backup --entrypoint cp grafana -p /var/lib/grafana/grafana.db /backup/grafana-$(date +%F).db
```

Start the container again:

```console
$ docker compose start grafana
```

Check the copy on the host with `sudo sqlite3 -readonly <file> "PRAGMA integrity_check;"`, as in the package procedure. To restore, stop the container, check the backup you chose, and copy it back the other way.

Warning: the next command overwrites the live database in the volume with the backup.

```console
$ docker compose run --rm --no-deps --user 0 -v /var/backups/grafana:/backup --entrypoint cp grafana -p /backup/grafana-<yyyy-mm-dd>.db /var/lib/grafana/grafana.db
```

Then start the container with `docker compose start grafana`.

### PostgreSQL

Dump with the standard PostgreSQL tools; nothing about it is Grafana-specific (see [the Databases manual](/docs/databases/)):

```console
$ pg_dump -h 192.0.2.40 -U grafana -F c -f grafana-$(date +%F).dump grafana
```

Warning: `--clean` drops existing objects in the target database before restoring. Stop Grafana first.

```console
$ pg_restore -h 192.0.2.40 -U grafana -d grafana --clean grafana-<yyyy-mm-dd>.dump
```

### Back Up the Files and the Secret Key Too

Whichever database you run, also back up `grafana.ini`, the provisioning directory, and the data directory (`/var/lib/grafana` by default), which holds installed plugins and rendered image and report files. Keep the `secret_key` setting from the `[security]` section with the backup. Grafana encrypts data source passwords and other secrets with it, and a restored database without the matching key cannot decrypt them.

## Failure Modes and Fixes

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

The most common cause is a time range saved as an absolute range during testing. Check the saved range against the times when the metric has samples:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/dashboards/uid/<uid> | jq '.dashboard.time'
```

Next, open a panel's query inspector and run the same query directly against the data source. If it returns nothing there, the problem is upstream: see [the Prometheus manual](/docs/prometheus/) for a missing metric. A variable that resolved to an empty value also empties every panel that uses it; see [Variable Dropdown Is Empty](#variable-dropdown-is-empty).

### Panels Show a Connection Error From the Data Source

Symptom: panels show an error such as `connection refused`, `no such host` or `Bad Gateway`, and the data source health check fails.

With `access: proxy`, the Grafana server makes the request, not your browser. Likely causes, in order: the `url` is reachable from your laptop but not from the Grafana server or container; the `url` uses `localhost`, which inside a container means the Grafana container itself; a firewall or network policy blocks the port; the credentials or TLS settings are wrong. Test the same URL from where Grafana runs. For the Docker container, this asks the example Prometheus server whether it is ready:

```console
$ docker exec grafana wget -q -O- http://192.0.2.10:9090/-/ready
```

On Kubernetes, run the same test from the Grafana pod:

```console
$ kubectl -n monitoring exec deploy/grafana -- wget -q -O- http://192.0.2.10:9090/-/ready
```

If the test fails, fix the address or the network path, then reload data sources. If it succeeds, check the credentials under `secureJsonData` and the TLS settings in `jsonData`.

### My Dashboard Edits Revert or Will Not Save

Symptom: saving a dashboard fails with a message that it is provisioned, or an edit disappears later.

The dashboard comes from a file. With `allowUiUpdates: false`, the UI refuses to save it. With `allowUiUpdates: true`, the save works, but Grafana overwrites the database copy with the file the next time it loads that file. Edit the JSON file, or use Git Sync if the team wants to edit in the UI.

### Variable Dropdown Is Empty

Symptom: a `query` variable shows no options.

Inspect the variable query in Grafana, then check the matching metric selector in Prometheus. `label_values()` is Grafana's variable syntax, not a PromQL function, so you cannot send it to Prometheus as written. For `label_values(up{env=~"$env"}, instance)`, replace `$env` with its current value, query the resulting `up{...}` selector in Explore or in Prometheus, and look at the `instance` labels it returns. On a panel that uses the variable, Query Inspector shows the request Grafana actually sent. A selector that returns nothing upstream returns nothing in the dropdown. The cause is usually on the data source side: a wrong metric name, or no samples in the dashboard's time range.

Next, check whether the variable depends on another variable whose value no longer matches anything. The empty result passes down to every dependent variable without an error. A chained query that uses `=` with a multi-value parent also matches nothing; use `=~`.

### Alert Stays in Pending

Symptom: a rule shows `pending` and never reaches `firing`.

The `for` period has not elapsed. A rule with `for: 10m` needs the condition true at every evaluation for 10 minutes, and one false evaluation resets the timer. Watch the rule's state across a few evaluations:

```console
$ curl -s -H "Authorization: Bearer <token>" http://192.0.2.30:3000/api/prometheus/grafana/api/v1/rules | jq '.data.groups[].rules[] | select(.name=="<rule-title>") | {state, health, lastError}'
```

If the value moves above and below the threshold between evaluations, the alert is flapping. Widen the query's time window, or set a threshold that the value stays above while the problem lasts.

### Login Loops Behind the Proxy

Symptom: signing in returns to the login page, or an OAuth sign-in never completes.

`root_url` does not match what the browser requested, so Grafana sets a cookie or issues a redirect for the wrong origin. Confirm that `root_url`, `serve_from_sub_path`, and the proxy's `Host` and `X-Forwarded-Proto` headers agree. A frequent mismatch is `https://` in `root_url` while the proxy forwards plain HTTP without `X-Forwarded-Proto`. See [Run Behind a Reverse Proxy](#run-behind-a-reverse-proxy) for a working pair of settings.

### Locked Out of the Admin Account

Symptom: nobody knows the `admin` password, or it was changed and lost.

Reset it with the Grafana command-line tool on the server. On a package install:

```console
$ sudo grafana cli admin reset-admin-password <new-password>
```

If the command reports that it cannot find config defaults, point it at the install directory:

```console
$ sudo grafana cli --homepath /usr/share/grafana admin reset-admin-password <new-password>
```

In the Docker container from [Run a Minimal Server](#run-a-minimal-server), run the same tool inside the container:

```console
$ docker exec -it grafana grafana cli admin reset-admin-password <new-password>
```

On Kubernetes, run it inside the Grafana pod:

```console
$ kubectl -n monitoring exec deploy/grafana -- grafana cli admin reset-admin-password <new-password>
```

The command resets user ID 1, the first admin; `--user-id` targets another user. To keep the password out of your shell history, use `--password-from-stdin` and read it from a file.

If Grafana uses PostgreSQL or MySQL and the tool cannot read the server's configuration, it resets the password in a default SQLite database instead, and your sign-in still fails. In that case, pass both `--homepath` and `--config` (for example `--config /etc/grafana/grafana.ini`) before `admin`, so the tool reads the real database settings.

### Grafana Will Not Start After a Provisioning Change

Symptom: Grafana exits at startup, or the pod restarts, right after you changed a provisioning file.

A provisioning file that Grafana cannot parse or validate can stop startup, and the log names the file and the error. Common causes are wrong YAML indentation, a missing `apiVersion: 1`, and an environment variable that is not set, which expands to an empty value. Read the last log lines on a package install:

```console
$ sudo journalctl -u grafana-server -n 50 --no-pager
```

In the Docker container:

```console
$ docker logs --tail 50 grafana
```

On Kubernetes:

```console
$ kubectl -n monitoring logs deploy/grafana --tail 50
```

Fix the file the log names, then restart Grafana.

### Pods Stay Pending After the Helm Install

Symptom: `kubectl -n monitoring get pods -l app.kubernetes.io/name=grafana` shows the pod stuck `Pending` after `helm upgrade --install`.

Likely causes, in order: `persistence.enabled: true` but no default `StorageClass` exists for the `PersistentVolumeClaim`, or the pod's resource requests do not fit any node. Check the reason Kubernetes gives in the events at the end of the output:

```console
$ kubectl -n monitoring describe pod -l app.kubernetes.io/name=grafana
```

List the storage classes. The default one is marked `(default)`:

```console
$ kubectl get storageclass
```

If no default exists, set one or name a class in the chart's `persistence.storageClassName`, or set `persistence.enabled: false` for a disposable lab instance. If the requests do not fit, lower the chart's `resources.requests`.

### "Database Is Locked" Errors

Symptom: intermittent `database is locked` errors in the Grafana log or in the UI.

SQLite allows one writer at a time. As more people edit and alerting writes more state, writes wait for each other and some fail with this error. Grafana retries briefly, and the message at startup alone is harmless. If users see errors, migrate to PostgreSQL or MySQL; the documentation does not recommend SQLite for production.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Helm chart | `helm upgrade --install grafana grafana-community/grafana --version 15.0.0 -n monitoring --create-namespace -f values.yaml` |
| Read the generated admin password | `kubectl -n monitoring get secret grafana -o jsonpath='{.data.admin-password}' \| base64 -d` |
| Start the Compose stack | `docker compose up -d` |
| Health and version | `curl -s http://<host>:3000/api/health` |
| Data source health | `curl -s -H "Authorization: Bearer <token>" .../api/datasources/uid/<uid>/health` |
| Reload dashboards | `curl -X POST -u admin:<password> .../api/admin/provisioning/dashboards/reload` |
| Reload data sources | `curl -X POST -u admin:<password> .../api/admin/provisioning/datasources/reload` |
| Reload alerting | `curl -X POST -u admin:<password> .../api/admin/provisioning/alerting/reload` |
| Export a dashboard | `curl ... .../api/dashboards/uid/<uid> \| jq '.dashboard'` |
| Import a dashboard | `curl -X POST -d @dashboard.json ... .../api/dashboards/db` |
| Alert rule states | `curl ... .../api/prometheus/grafana/api/v1/rules` |
| Firing alerts | `curl ... .../api/alertmanager/grafana/api/v2/alerts` |
| Reset the admin password | `grafana cli admin reset-admin-password <new-password>` |
| Read recent logs (package) | `journalctl -u grafana-server -n 50 --no-pager` |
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
| API authentication | Service account token as `Bearer`; `/api/admin/` needs basic auth as a server admin |
| Variable refresh | `1` on dashboard load, `2` on time range change |
| Dashboard `uid` | 8 to 40 characters |
| Alert state defaults | `noDataState: NoData`, `execErrState: Alerting` |

## Sources

- [`grafana-community/grafana` on Artifact Hub](https://artifacthub.io/packages/helm/grafana-community/grafana): the current Helm chart, its values and the `grafana-community/helm-charts` repository it replaced `grafana/helm-charts` with.
- [Helm repository migration announcement](https://community.grafana.com/t/helm-repository-migration-grafana-community-charts/160983): why the chart moved and the new repository URL.
- [Provisioning reference](https://grafana.com/docs/grafana/latest/administration/provisioning/): data sources, dashboard providers, environment variables and the `$VAR` versus `${VAR}` expansion order, `prune` and folder depth.
- [Dashboard JSON model](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/view-dashboard-json-model/): the classic and v2 dashboard shapes.
- [What's new in Grafana 13](https://grafana.com/docs/grafana/latest/whatsnew/whats-new-in-v13/whats-new-in-v13-0/): dynamic dashboards, Git Sync and the `/api` deprecation.
- [HTTP API structure](https://grafana.com/docs/grafana/latest/developer-resources/api-reference/http-api/apis/): `/apis` paths and namespaces.
- [Admin HTTP API](https://grafana.com/docs/grafana/latest/developer-resources/api-reference/http-api/admin/): basic authentication as a server administrator for `/api/admin/` and the provisioning reload endpoints.
- [Alert rule queries and conditions](https://grafana.com/docs/grafana/latest/alerting/fundamentals/alert-rules/queries-conditions/): Grafana-managed rules query only data sources with alerting enabled, and a threshold compares single numbers.
- [Prometheus template variables](https://grafana.com/docs/grafana/latest/datasources/prometheus/template-variables/): `label_values()` as Grafana's classic variable query syntax.
- [SQLite command-line shell](https://www.sqlite.org/cli.html): the `.backup` command and the `-readonly` option.
- [Alerting file provisioning](https://grafana.com/docs/grafana/latest/alerting/set-up/provision-alerting-resources/file-provisioning/): rules, contact points, notification policies and the `noDataState` and `execErrState` defaults.
- [Configure Grafana](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/): server, database and paths settings, and environment variables.
- [Grafana CLI](https://grafana.com/docs/grafana/latest/cli/): `grafana cli admin reset-admin-password`, `--homepath` and `--password-from-stdin`.
- [Run Grafana in Docker](https://grafana.com/docs/grafana/latest/setup-grafana/installation/docker/): images, volumes and the default port.
- [Run Grafana behind a reverse proxy](https://grafana.com/tutorials/run-grafana-behind-a-proxy/): sub-path settings and Grafana Live.
- [API keys migrated to service accounts](https://grafana.com/docs/grafana/latest/administration/service-accounts/migrate-api-keys/): the end of API keys.
- [Migrate from Grafana Agent to Alloy](https://grafana.com/docs/alloy/latest/set-up/migrate/): Agent end of life and the replacement.
- [Grafana releases](https://github.com/grafana/grafana/releases): the 13.4.0 release and its date.
