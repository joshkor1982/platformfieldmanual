---
title: "Ory Field Manual"
description: "Run the open source Ory stack (Kratos, Hydra, Keto and Oathkeeper) as separate services: identities, OAuth 2.0 and OIDC, permissions, migrations, backup and recovery."
sidebar:
  label: "Ory"
  order: 54
---

Download the [Ory PDF](/field-manuals/ory.pdf) for offline use, the [EPUB](/field-manuals/epub/ory.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#ory-field-manual).

## About This Manual

This manual shows you how to operate the self-hosted, open source Ory services for identity, token issuance, permissions and request enforcement. It covers deployment, diagnosis, migrations and recovery, and leaves out the hosted Ory Network and building a custom login UI. You need the OAuth 2.0 and OpenID Connect (OIDC) terms that the [Keycloak Field Manual](/docs/keycloak/#oauth-20-and-oidc-core-concepts) defines, and working knowledge of HTTP, TLS, reverse proxies ([the nginx Field Manual](/docs/nginx/)) and database backups ([the Backup and Recovery Field Manual](/docs/backup_recovery/)).

To stand up a lab, go to [Deploy the Ory Stack](#deploy-the-ory-stack). To fix a failing login, token or permission check, go to [Failure Modes and Fixes](#failure-modes-and-fixes). Before an upgrade, read [Run Database Migrations](#run-database-migrations).

Every command, port and API path was checked on 2026-12-12 against the official Ory documentation and the source of the **v26.2.0** release of Kratos, Hydra, Keto and Oathkeeper (all four released 2026-03-20, still the current release on the check date). [Deploy the Ory Stack](#deploy-the-ory-stack) also pins the official Helm charts at `k8s.ory.sh/helm/charts`, chart version **0.65.0** with `appVersion` v26.2.0, matching the release this manual is written against. Examples use `https://identity.example.org` for Kratos and `https://login.example.org` as the Hydra issuer, with administrative ports on loopback. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders, and keep secret-bearing files and API responses private.

## Purpose and Scope

Ory is a family of open source identity services written in Go. A single product such as [Keycloak](/docs/keycloak/) does login, OAuth, permissions and administration in one server. Ory splits those jobs into separate services that you deploy and combine as needed. Each one is a single binary with its own configuration and two listeners: a public API for browsers and applications, and an administrative API that must never face the internet. Kratos, Hydra and Keto store their state in a database with a component-specific schema. Oathkeeper has no database: it loads its configuration and access rules from files.

For example, a document-sharing product might use Kratos for sign-up, login and password recovery. It might use Hydra so that a partner's mobile app can get OAuth tokens to call the product's API, and Keto to answer "may alice edit document 42?" on every request. A web app that only needs its own users to log in can run Kratos alone.

| Component | Responsibility | Public Port | Admin Port |
| --- | --- | --- | --- |
| Kratos | Identities, credentials, self-service flows (registration, login, recovery, verification) and sessions | 4433 | 4434 |
| Hydra | OAuth 2.0 authorization server and OpenID provider: the issuer that hands out tokens | 4444 | 4445 |
| Keto | Relationship-based permission checks | 4466 (read) | 4467 (write) |
| Oathkeeper | Identity and access proxy: authenticates and authorizes requests before they reach a backend | 4455 (proxy) | 4456 (API) |
| Login and consent app | Your application: shows login and consent screens and connects Hydra to Kratos or another user store | You choose | None |

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/ory-light.svg" alt="The Ory stack in three lanes: clients, the Ory services, and your apps. Each Ory service has a public port and an admin port: Kratos on 4433 and 4434, Oathkeeper on 4455 and 4456, Keto on 4466 and 4467, and Hydra on 4444 and 4445. 1: the browser sends an app request to Oathkeeper. 2: Oathkeeper checks the session with Kratos. 3: it asks Keto whether the request is allowed. 4: only then does it forward the request to your backend. Your login and consent app is the only caller of an admin port: a dashed arrow shows it accepting the login on Hydra admin port 4445." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/ory-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The browser reaches only a public port, and every request to the backend first passes Oathkeeper, which checks the session with Kratos and the permission with Keto. The one dashed admin call comes from your own server-side login and consent app.</figcaption>
</figure>

Hydra has no user database and no login screen of its own. When a client asks Hydra for tokens, Hydra redirects the browser to your login and consent app. That app authenticates the user (often through Kratos) and tells Hydra's admin API whom to issue tokens for. The figure shows this path: the login and consent app is the caller of Hydra admin port 4445. Ory also sells a hosted service, Ory Network, and enterprise builds. Their documentation shares a site with the open source projects, so check the deployment-model banner on a page before you copy an example.

## Keep Admin APIs Off the Public Network

Before you deploy anything, decide who talks to which listener. Exposing an admin port is the most damaging Ory mistake, because the administrative APIs create identities, issue tokens on a user's behalf and grant permissions, and they have no built-in authentication. Anyone who reaches an admin port controls your users.

For each component, record the public URL, the admin listener, the database, the secrets, the callers and the person who owns its backups. Mark which paths browsers, application servers, automation and operators use. Keep admin APIs on loopback or a private network, and put any remote admin access behind authentication you control, such as client certificates (see the [mTLS and X.509 Field Manual](/docs/mtls_x509/)). A reverse proxy must not publish every port of a container.

List the listening sockets and the process that owns each one on the service host:

```console
$ sudo ss -ltnp
```

Each admin port (4434, 4445, 4467, 4456) must show a loopback or private address, not `0.0.0.0` on a public interface. Then test each admin port from a machine outside the management network. For example, try the Kratos admin port:

```console
$ curl --max-time 5 http://<service-host>:4434/health/ready
```

The request must fail with a refused connection or a timeout. Repeat for 4445, 4467 and 4456. A firewall rule that you wrote down is not proof; a failed connection is.

## Deploy the Ory Stack

Each component is a stateless Go binary, backed by its own database for Kratos, Hydra and Keto and by configuration files alone for Oathkeeper, so the same binary runs the same way on Kubernetes or in a container. Kubernetes gets an official Helm chart per component. Docker Compose has no single official file for the whole stack, but each component's image is official, so a lab can combine them directly.

Two terms appear in every deploy path:

- The **DSN** (data source name) is the database connection string, for example `postgres://kratos:<password>@db.example.test:5432/kratos`. Kratos, Hydra and Keto read it from the `DSN` environment variable or the `dsn` configuration key. It contains a password, so treat it as a secret.
- The **identity schema** is a JSON Schema file that lists the fields Kratos stores for each user. Kratos refuses to start without one. [Define User Fields in the Identity Schema](#define-user-fields-in-the-identity-schema) explains how to design it.

Save a minimal identity schema with a single `email` field as the login identifier. Both the Helm and the Compose paths below use this file as `identity.schema.json`:

```json
{
  "$id": "https://schemas.ory.sh/presets/kratos/identity.email.schema.json",
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "Person",
  "type": "object",
  "properties": {
    "traits": {
      "type": "object",
      "properties": {
        "email": {
          "type": "string",
          "format": "email",
          "title": "E-Mail",
          "ory.sh/kratos": {
            "credentials": {
              "password": {
                "identifier": true
              }
            }
          }
        }
      },
      "required": ["email"],
      "additionalProperties": false
    }
  }
}
```

### On Kubernetes With Helm

Use Helm on Kubernetes; it is the only Kubernetes install path Ory documents (see the [Helm Field Manual](/docs/helm/) for Helm itself). The project publishes one official chart repository, [`k8s.ory.sh/helm/charts`](https://k8s.ory.sh/helm/charts), with a chart for each component: [`ory/kratos`](https://artifacthub.io/packages/helm/ory/kratos), [`ory/hydra`](https://artifacthub.io/packages/helm/ory/hydra), [`ory/keto`](https://artifacthub.io/packages/helm/ory/keto) and [`ory/oathkeeper`](https://artifacthub.io/packages/helm/ory/oathkeeper), all at chart version 0.65.0 with `appVersion` v26.2.0, matching this manual.

Add the chart repository:

```console
$ helm repo add ory https://k8s.ory.sh/helm/charts
```

Download the current chart index for that repository:

```console
$ helm repo update ory
```

Save the Kratos settings a lab changes. The DSN points at a PostgreSQL instance you already run (see the [Databases Field Manual](/docs/databases/)). `automigration.enabled` runs the database migration that [Run Database Migrations](#run-database-migrations) describes as a Kubernetes Job before each install and each upgrade, so Kratos never starts against an old schema. The `identity` block points Kratos at the schema file, which the chart mounts under `/etc/config/`, and `selfservice.default_browser_return_url` is required: it is where Kratos sends the browser after a flow that names no other destination.

```yaml
# kratos-values.yaml
kratos:
  automigration:
    enabled: true
  config:
    dsn: postgres://kratos:<password>@postgres.ory.svc:5432/kratos?sslmode=disable
    identity:
      default_schema_id: default
      schemas:
        - id: default
          url: file:///etc/config/identity.default.schema.json
    selfservice:
      default_browser_return_url: https://identity.example.org/
    serve:
      public:
        base_url: https://identity.example.org/
      admin:
        base_url: http://kratos-admin.ory.svc:4434/
    courier:
      smtp:
        connection_uri: smtps://user:<password>@mail.example.org:465
ingress:
  public:
    enabled: false   # Front it with your own Ingress and TLS instead; see the TLS Certificates manual.
  admin:
    enabled: false   # Never expose the admin API through an Ingress.
```

The chart stores the DSN and the SMTP address in a Kubernetes Secret. If you do not set `kratos.config.secrets`, the chart generates random cookie and encryption secrets. Set them yourself and keep them with your backups, because new secrets sign every user out and make encrypted data unreadable.

Install Kratos, pinned, into its own namespace. The `--set-file` flag loads `identity.schema.json` into the chart's `identitySchemas` value under the name the `url` above expects; the backslashes stop Helm from reading the dots in the file name as nested keys:

```console
$ helm install kratos ory/kratos --version 0.65.0 --namespace ory --create-namespace -f kratos-values.yaml --set-file 'kratos.identitySchemas.identity\.default\.schema\.json=identity.schema.json'
```

Confirm the pod is running:

```console
$ kubectl get pods -n ory -l app.kubernetes.io/name=kratos
```

The output shows the pod with `STATUS` `Running` and `READY` `1/1`. If the pod restarts, read its log with `kubectl logs`; a missing identity schema or a wrong DSN is the usual cause.

Hydra, Keto and Oathkeeper install the same way, each with its own `helm install <release> ory/<chart> --version 0.65.0 -n ory -f <chart>-values.yaml` and its own `config` block in that chart's values. Hydra needs `urls.self.issuer` and a DSN. Keto needs its namespace configuration. Oathkeeper needs its access rules repository. Keep every admin service as type `ClusterIP`, which is reachable only inside the cluster, as [Keep Admin APIs Off the Public Network](#keep-admin-apis-off-the-public-network) requires. None of these charts puts an admin port behind an Ingress by default; do not change that.

### On Kubernetes With Manifests

Ory ships no plain Kubernetes manifests for any of the four components. The Helm charts above are the only path the project documents and tests. Hand-written Deployments and Services would reproduce what the chart templates already generate, without the chart's version pinning or upgrade testing. If your platform cannot run Helm at install time, render the chart to YAML with `helm template` and apply that output.

### With Docker Compose

Ory's own quickstart files cover one component at a time and use an embedded SQLite database, which does not show the production path. The `compose.yaml` below runs all four components against PostgreSQL, with the official images pinned to v26.2.0. Each service that needs a database gets a one-shot migration container first, matching the `migrate sql up` step in [Run Database Migrations](#run-database-migrations). Compose starts the long-running service only after its migration exits `0`.

Know before you start which checks these containers support on their own. Health checks, the admin APIs, OAuth client registration, client-credentials tokens, introspection, Keto permission checks and Oathkeeper rules all work with this file alone. A browser login does not, because the file includes no login UI. Kratos browser flows redirect to the URL in `selfservice.flows.login.ui_url`, and Hydra redirects to `urls.login` and `urls.consent`, which this file sets to `http://127.0.0.1:3000/login` and `http://127.0.0.1:3000/consent`. For those exercises, run a login UI at those URLs, such as Ory's reference apps [`kratos-selfservice-ui-node`](https://github.com/ory/kratos-selfservice-ui-node) for Kratos and [`hydra-login-consent-node`](https://github.com/ory/hydra-login-consent-node) for Hydra, pinned to their `v26.2.0` tags.

Save the database init script that creates one database for each database-backed component on a single PostgreSQL instance:

```sql
-- init-multi-db.sql
CREATE DATABASE kratos;
CREATE DATABASE hydra;
CREATE DATABASE keto;
```

Keto reads its database connection from the `DSN` environment variable or the `dsn` configuration key, like Kratos and Hydra; this lab passes `DSN` to both Keto containers, so the password stays out of the config file. Keto's namespaces and listener settings go in `keto.yml`, as the project's own Docker Compose example shows. A Keto namespace is a named type of object or subject, such as `User` or `Document`. Save the config with the namespaces that the examples in [Check Permissions With Keto](#check-permissions-with-keto) use:

```yaml
# keto.yml
version: v0.8.0-alpha.2

namespaces:
  - id: 0
    name: User
  - id: 1
    name: Document

serve:
  read:
    host: 0.0.0.0
    port: 4466
  write:
    host: 0.0.0.0
    port: 4467
```

Save the Oathkeeper access rule as `access-rules.json`. It sends every `GET` request on the proxy port to one backend, so the proxy has something to serve. In `match.url`, text inside `<` and `>` is a regular expression and everything else must match exactly, including the host and port the client uses. [Protect Backends With Oathkeeper](#protect-backends-with-oathkeeper) explains rules:

```json
[
  {
    "id": "demo-rule",
    "upstream": { "url": "http://backend.example.test:8080" },
    "match": { "url": "http://127.0.0.1:4455/<.*>", "methods": ["GET"] },
    "authenticators": [{ "handler": "noop" }],
    "authorizer": { "handler": "allow" },
    "mutators": [{ "handler": "noop" }]
  }
]
```

Every authenticator, authorizer and mutator that a rule names is disabled by default. A rule that names a disabled one fails every request it matches with a `500`, and Oathkeeper reports no configuration error at startup. The compose file below enables the three that this demo rule uses (`noop`, `allow` and `noop` again) as environment variables.

Save the compose file:

```yaml
# compose.yaml
services:
  postgres:
    image: postgres:19.0
    environment:
      POSTGRES_USER: ory
      POSTGRES_PASSWORD: "<password>"
      POSTGRES_DB: postgres
    volumes:
      - ory-db:/var/lib/postgresql
      - ./init-multi-db.sql:/docker-entrypoint-initdb.d/init-multi-db.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ory"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  kratos-migrate:
    image: oryd/kratos:v26.2.0
    environment:
      DSN: postgres://ory:<password>@postgres:5432/kratos?sslmode=disable
    command: ["migrate", "sql", "up", "-e", "--yes"]
    depends_on:
      postgres:
        condition: service_healthy

  kratos:
    image: oryd/kratos:v26.2.0
    environment:
      DSN: postgres://ory:<password>@postgres:5432/kratos?sslmode=disable
      SERVE_PUBLIC_BASE_URL: http://127.0.0.1:4433/
      SERVE_ADMIN_BASE_URL: http://127.0.0.1:4434/
      SELFSERVICE_DEFAULT_BROWSER_RETURN_URL: http://127.0.0.1:4433/
      IDENTITY_DEFAULT_SCHEMA_ID: default
      IDENTITY_SCHEMAS: '[{"id":"default","url":"file:///etc/config/identity.schema.json"}]'
    volumes:
      - ./identity.schema.json:/etc/config/identity.schema.json:ro
    command: ["serve", "--watch-courier"]
    ports:
      - "127.0.0.1:4433:4433"
      - "127.0.0.1:4434:4434"
    depends_on:
      kratos-migrate:
        condition: service_completed_successfully
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:4434/health/ready"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  hydra-migrate:
    image: oryd/hydra:v26.2.0
    environment:
      DSN: postgres://ory:<password>@postgres:5432/hydra?sslmode=disable
    command: ["migrate", "sql", "up", "-e", "--yes"]
    depends_on:
      postgres:
        condition: service_healthy

  hydra:
    image: oryd/hydra:v26.2.0
    environment:
      DSN: postgres://ory:<password>@postgres:5432/hydra?sslmode=disable
      URLS_SELF_ISSUER: http://127.0.0.1:4444/
      URLS_LOGIN: http://127.0.0.1:3000/login
      URLS_CONSENT: http://127.0.0.1:3000/consent
      SECRETS_SYSTEM: "<32-byte-random-secret>"
    command: ["serve", "all", "--dev"]
    ports:
      - "127.0.0.1:4444:4444"
      - "127.0.0.1:4445:4445"
    depends_on:
      hydra-migrate:
        condition: service_completed_successfully
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:4445/health/ready"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  keto-migrate:
    image: oryd/keto:v26.2.0
    environment:
      DSN: postgres://ory:<password>@postgres:5432/keto?sslmode=disable
    volumes:
      - ./keto.yml:/home/ory/keto.yml:ro
    command: ["migrate", "up", "--yes"]
    depends_on:
      postgres:
        condition: service_healthy

  keto:
    image: oryd/keto:v26.2.0
    environment:
      DSN: postgres://ory:<password>@postgres:5432/keto?sslmode=disable
    volumes:
      - ./keto.yml:/home/ory/keto.yml:ro
    command: ["serve"]
    ports:
      - "127.0.0.1:4466:4466"
      - "127.0.0.1:4467:4467"
    depends_on:
      keto-migrate:
        condition: service_completed_successfully
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:4467/health/ready"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  oathkeeper:
    image: oryd/oathkeeper:v26.2.0
    environment:
      ACCESS_RULES_REPOSITORIES: file:///etc/config/access-rules.json
      # Every authenticator, authorizer and mutator a rule names must be
      # enabled explicitly; a disabled one fails every request matching it.
      AUTHENTICATORS_NOOP_ENABLED: "true"
      AUTHORIZERS_ALLOW_ENABLED: "true"
      MUTATORS_NOOP_ENABLED: "true"
    volumes:
      - ./access-rules.json:/etc/config/access-rules.json:ro
    command: ["serve"]
    ports:
      - "127.0.0.1:4455:4455"
      - "127.0.0.1:4456:4456"
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:4456/health/ready"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  ory-db:
```

Three details in this file matter later. Every port binds to `127.0.0.1`, so nothing is reachable from another host. `serve --watch-courier` runs the courier, the part of Kratos that sends email, inside the Kratos process. Hydra's login and consent URLs point at `127.0.0.1:3000`, so an OAuth login redirects to a closed port until you start the login and consent app described before the file.

Bring the stack up:

```console
$ docker compose up -d
```

Confirm every long-running service shows `healthy`. The three `-migrate` containers show `Exited (0)`, which is their success state:

```console
$ docker compose ps
```

Confirm Kratos answers on its own admin port:

```console
$ curl -s http://127.0.0.1:4434/health/ready
```

A ready service answers `{"status":"ok"}`.

These deploy paths are a lab starting point. Before production, move every secret (`SECRETS_SYSTEM`, database passwords, SMTP credentials) out of the compose file and into a secret store (see the [Secrets Management Field Manual](/docs/secrets/)). Put real TLS in front of every public listener (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)). Remove Hydra's `--dev` flag, which disables Hydra's own TLS and cookie security checks.

### Keep a Disposable Lab for Testing Flows

Most of the checks in the rest of this manual need a test environment that you can break and rebuild. Use a separate database and a separate Compose project or Kubernetes namespace. Create test users with synthetic addresses and no real credentials. Run a local mail sink (a test SMTP server that stores messages instead of delivering them) if you test recovery or verification. Set stable public URLs and TLS trust before you open a login screen. If you change host names midway, cookies, redirects and issuer comparisons change too, and test results stop being comparable.

Validate the Compose file without printing substituted secrets:

```console
$ docker compose config --quiet
```

No output means the file is valid.

## Define User Fields in the Identity Schema

With the stack running, the first design decision is what Kratos stores about each user. Kratos stores each user as an identity. The identity's fields, called traits, follow the identity schema you saved in [Deploy the Ory Stack](#deploy-the-ory-stack). The schema also marks which traits act as login identifiers and which traits receive recovery and verification messages. Users can edit their own traits through the settings flow, so treat traits as user-supplied data, not as a source of authorization.

Never make a self-service trait the source of an administrative role. For example, if the schema has a `department` trait and your app grants admin rights to `department: it`, any user can make themselves an admin. Keep grants in Keto, or in Kratos metadata that only the admin API can write.

Treat every schema change as a data migration. Keep test cases for:

- A new identity with only the required traits.
- An existing identity created under the previous schema.
- An invalid identifier and an unexpected property.
- A user attempting to change an administratively owned property.
- A recovery flow after the change.

Test on the real database topology too. Create the same email address from two requests at once, and confirm that exactly one succeeds and that login and recovery still work for it.

## Inspect Login Flows and Sessions

When a login fails, you need to see what Kratos sent the browser. Kratos runs each self-service action (login, registration, recovery, settings) as a flow: a server-side object with an id, an expiry time and a set of form fields for the UI to render. There are two flow types:

- **Browser flows** use cookies and anti-CSRF tokens. CSRF (cross-site request forgery) is an attack where another site makes the user's browser submit a form; the anti-CSRF token proves the form came from your UI.
- **API flows**, for native mobile and desktop apps, return a session token instead of a cookie.

Use the flow type designed for the client. Never put a native session token into a browser app to avoid cookie handling.

The command below works without a login UI: it shows where Kratos would send the browser. Following a complete flow in a browser needs the login UI described in [With Docker Compose](#with-docker-compose). Inspect the start of a browser login flow without following redirects:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://identity.example.org/self-service/login/browser
```

The output is the response headers. Check the `Location` header (where Kratos sends the browser, which is your login UI with a `flow` id) and the `Set-Cookie` headers (the anti-CSRF cookie and its attributes). Do not paste cookies or flow URLs into a public issue. Use a browser's developer tools to follow a complete flow with a disposable identity and a clean cookie jar.

The UI must render the action, method and form fields that the flow provides, not a copy of an earlier response. Handle an expired flow by starting a new one, never by disabling CSRF protection.

### Check Who a Session Belongs To

A session is the Kratos record that an identity has authenticated. For a lab session stored in a protected curl cookie jar, ask Kratos who the session represents:

```console
$ curl --fail --silent --show-error --cookie /run/lab-session.cookies https://identity.example.org/sessions/whoami
```

A valid session returns JSON with the session and its identity; a missing or expired session returns `401`. Treat the response as personal data. Check the stable identity id and the authentication level your application needs, not only a display name, and confirm that an expired or missing session is refused. Logging out of one application does not revoke every session and token for that identity. Decide the scope of logout and of emergency revocation explicitly.

## Send Recovery and Verification Email

Users who forget a password depend on recovery email, so recovery needs the same care as login. Account recovery and email verification depend on the Kratos courier, the component that sends email and SMS, and on a working delivery path. A running courier process does not prove that a user receives a message or that its link works through the public proxy.

Test with a disposable identity and a local mail sink. Check the destination, the expiry, that the link works only once, and the public URL inside the message. Never log the full recovery code or link as routine evidence.

Show the courier options for the installed release:

```console
$ kratos courier watch --help
```

List messages the courier gave up on, through the Kratos admin API:

```console
$ curl --fail --silent --show-error "http://127.0.0.1:4434/admin/courier/messages?status=abandoned"
```

The `status` filter also accepts `queued`, `processing` and `sent`. Unless Kratos runs with `--dev`, the API replaces each message's subject and body with `<redacted-unless-dev-mode>`, so you see the recipient and status but not the link.

Monitor queue age and failed delivery separately from login success. Many users can sign in every day while recovery stays broken, and nobody notices until users start to reset passwords. If a site has no mail path while disconnected, document an approved manual recovery procedure instead of promising self-service recovery.

## Connect Hydra to Login and Consent

Kratos answers "who is this user?"; Hydra turns that answer into OAuth tokens for other applications. Hydra implements the OAuth 2.0 and OIDC protocols but delegates every human decision to your login and consent app. Each authorization request carries a login challenge, then a consent challenge: an opaque id that the app uses to ask Hydra about the request. The app fetches each challenge from Hydra's admin API (`/admin/oauth2/auth/requests/login` and `/admin/oauth2/auth/requests/consent`), checks the user's real session, and accepts or rejects it. The app must never accept an identity because the browser supplied an identifier.

Use a stable subject, the user id that Hydra puts in the `sub` claim of each token. If the subject changes, every OAuth client sees the existing user as a new account.

Inspect discovery, the JSON document that tells clients where Hydra's endpoints are, through the public issuer URL:

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/openid-configuration
```

Check the `issuer` and the authorization, token and `jwks_uri` endpoints. The issuer must match what clients validate, including scheme, host and any path. Internal container names must never appear in browser-facing redirects.

### Register OAuth Clients With Exact Redirect URIs

Every application that asks Hydra for tokens is registered as a client. Each client has a type, redirect URIs, grant types, scopes and a token endpoint authentication method. A confidential client, such as a server-side web app, can keep a secret. A public client, such as a single-page or native app, cannot keep a secret. It uses the authorization code flow with PKCE (Proof Key for Code Exchange, a one-time value that stops a stolen authorization code from being used) and no secret.

Register a confidential web client against the admin API:

```console
$ hydra create oauth2-client --endpoint http://127.0.0.1:4445 --name webapp --grant-type authorization_code,refresh_token --response-type code --scope openid,offline_access --redirect-uri https://app.example.org/callback
```

The output shows the new client ID and the generated client secret. Store the secret in your secret store now; Hydra does not show it again.

Register a public client for a browser app (no secret; your app must send PKCE):

```console
$ hydra create oauth2-client --endpoint http://127.0.0.1:4445 --name spa --grant-type authorization_code,refresh_token --response-type code --scope openid --redirect-uri https://app.example.org/spa/callback --token-endpoint-auth-method none
```

Register exact redirect URIs and reject unexpected return targets. Do not use broad wildcards to make preview environments convenient. Test an unregistered redirect URI and a mismatched `state` value as negative cases, because a successful login does not prove the protocol is safe.

## Check Access Tokens Hydra Issues

Once a client has a token, every API it calls must check that token. The [Keycloak Field Manual](/docs/keycloak/#oauth-20-and-oidc-core-concepts) explains access, ID and refresh tokens and how to validate them, and those rules apply here too. What differs is the Hydra default: access tokens are opaque random strings, not JWTs (JSON Web Tokens, signed tokens that an API can check by itself). The setting `strategies.access_token` defaults to `opaque`.

- **Opaque tokens:** an API checks each token by calling introspection on the Hydra admin API. Revocation takes effect immediately, but every API call depends on Hydra being up.
- **JWT tokens:** set `strategies.access_token` to `jwt`, and APIs validate tokens locally against the JWKS (JSON Web Key Set, the public signing keys Hydra publishes). APIs keep working when Hydra is down, but a revoked token stays valid until it expires.

Introspect a token through the admin API. A token on the command line lands in process listings and shell history, so put it in a file only you can read first. This reads the token without echoing it and writes it with no trailing newline:

```console
$ umask 077; read -rs TOKEN; printf '%s' "$TOKEN" > token.txt; unset TOKEN
```

Post the file's contents as the `token` form field; curl reads and URL-encodes it:

```console
$ curl --fail --silent --show-error --data-urlencode token@token.txt http://127.0.0.1:4445/admin/oauth2/introspect
```

The output shows whether the token is active, its client, subject, scopes and expiry. An inactive token means expired, revoked or unknown. Delete the token file when you finish:

```console
$ rm token.txt
```

Inspect the published signing keys without handling any user's token:

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/jwks.json
```

Use the `jwks_uri` from discovery if it differs in your deployment. APIs that cache keys need a rule for when to refresh them and what to do when a fetch fails. Fetch new keys only from the issuer's own HTTPS endpoint; a key accepted from anywhere else defeats signature verification.

### Authenticate Services With Client Credentials

A service that calls an API with no user present uses the client credentials flow. This flow authenticates a client, not a person. Give each machine client a narrow scope and a named owner, and never reuse a person's session in an unattended job.

Register a machine client:

```console
$ hydra create oauth2-client --endpoint http://127.0.0.1:4445 --name report-job --grant-type client_credentials --scope reports.read
```

To test it, export the client ID and secret as `OAUTH2_CLIENT_ID` and `OAUTH2_CLIENT_SECRET` from your secret store, so the secret stays out of the command line. Then request a token from the public endpoint:

```console
$ hydra perform client-credentials --endpoint http://127.0.0.1:4444 --scope reports.read
```

The output shows the access token and its expiry. Treat it as a secret.

Rotate a client secret with overlap where the registration allows it: prove the new secret works, remove the old one, then prove the old one fails. Keep tokens and secrets out of process arguments and shell history; see the [Secrets Management Field Manual](/docs/secrets/) for delivery patterns.

## Check Permissions With Keto

A successful login says who someone is, not what they may do; Keto answers the second question. Keto stores relationships as tuples. A tuple has an object, a relation and a subject, for example "user alice can view document readme", written `Document:readme#view@User:alice`. Keto evaluates permission questions against these tuples. A namespace groups objects of one type, such as `Document`. In production you describe how relations combine (for example, every editor is also a viewer) in the Ory Permission Language, a small TypeScript-like file that Keto loads.

Grant alice the `view` relation on the document through the write API:

```console
$ keto relation-tuple create User:alice view Document:readme --write-remote 127.0.0.1:4467 --insecure-disable-transport-security
```

Ask Keto whether a subject holds a relation on an object, through the read API:

```console
$ keto check User:alice view Document:readme --read-remote 127.0.0.1:4466 --insecure-disable-transport-security
```

Keto answers `Allowed` or `Denied`. The `--insecure-disable-transport-security` flag is for a loopback lab only; use TLS for both APIs anywhere else. Keep the permission model small enough to explain with concrete cases. For a document, distinguish reader, editor, owner and administrator, and test direct membership, inherited membership, removal and unrelated subjects.

Treat writes to the relationship graph as administrative operations on the write API. A public client must never create the relationship that authorizes its own request. Record the actor and the resource whenever you grant or revoke access.

### Test Revoked Access and Keto Outages

Removing a tuple only helps if every layer stops allowing the request. Measure what happens after a grant is removed, including caches in the application, the proxy and the client. A correct permission service cannot stop an application that keeps reusing an old allow decision. Decide which operations fail closed (refuse the request) when Keto is unreachable, and never turn a permission-service outage into an allow. For replicated storage, test the documented consistency model instead of assuming every node sees a change at once.

## Protect Backends With Oathkeeper

Kratos, Hydra and Keto answer questions; Oathkeeper enforces the answers in front of a backend. Oathkeeper is a reverse proxy that runs each request through access rules. Each rule matches a method and URL and runs a pipeline of three stages:

- **Authenticators** answer "who is this?", for example by checking a Kratos session cookie.
- **An authorizer** answers "may they do this?", for example by asking Keto.
- **Mutators** rewrite the identity into headers or a token for the backend.

A successful authenticator says nothing about authorization, so an `allow` authorizer is a decision, not a default.

Keep rules narrow by method and URL, and review every permissive fallback. Make sure clients cannot reach the backend directly and forge the identity headers that Oathkeeper would set. Another proxy can call the Oathkeeper decision API instead of routing traffic through Oathkeeper. In that mode, check what that proxy sends and which response headers it copies, because a setup that works in proxy mode can fail in decision mode.

Test these requests before you expose a backend:

1. An authenticated request with the required permission.
2. An authenticated request without the permission.
3. A request with no credentials.
4. A request carrying forged identity headers.
5. A request for a path outside the rule set.
6. A request while the authorization dependency is unavailable.

## Match Public URLs, Cookies and Proxy Headers

Most login loops come from disagreement between three things: the public URL, the URL the application thinks it has, and the cookie's scope. Fix that agreement instead of weakening cookie security or trusting every forwarded header.

Record the external origin (scheme, host and port) of each browser-facing component. Confirm that TLS termination preserves the scheme, and that each service accepts forwarded headers only from the proxy in front of it. Inspect response headers for the expected URL and cookie attributes:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://identity.example.org/
```

Check the cookie's `Domain`, `Path`, `Secure`, `HttpOnly` and `SameSite` attributes against the application's real browser flow. Kratos sets `Secure` on its cookies unless it runs with `--dev`, or you set `cookies.secure` and `session.cookie.secure` to `false`. A browser drops a `Secure` cookie on a plain HTTP page, except on `localhost`. Cross-origin and same-site are different tests; do not judge them from how host names look. Use browser traces for cookie decisions, because `curl` can reach an endpoint while a browser correctly refuses to attach a cookie.

## Record What You Deployed

The remaining sections change or restore a running stack, and you can only recover or upgrade what you can reproduce. Record image digests, component versions, configuration hashes, database versions, schema migration state and the identity schema revision. Include the login UI and the reverse proxy, which can break a flow without any change to Kratos or Hydra.

Print the Kratos version:

```console
$ kratos version
```

Print the Hydra version:

```console
$ hydra version
```

Keep the matching configuration reference and CLI with an offline copy of each release. Pin exact versions in the recovery plan, never `latest`. A different binary started against a restored database can run an unintended migration in the middle of an outage.

## Run Database Migrations

Kratos, Hydra and Keto each create and upgrade their own database schema with a migrate command, and most upgrades need one. Kratos and Hydra use `migrate sql`; Keto uses `migrate up`. Oathkeeper has no database and no migrations; preserve its configuration, access rules and any signing material with each deployment instead. Keep the DSN in a protected file or secret store and pass it through the `DSN` environment variable with `-e`, so the password never lands in shell history.

Show which Kratos migrations are applied and pending:

```console
$ kratos migrate sql status -e
```

Show the same for Hydra:

```console
$ hydra migrate sql status -e
```

:::caution
Migrations change persistent identity state. Before you run one, restore a recent backup into an isolated database, run the migration there, and keep that backup as your way back. Restarting an older image does not reverse a migration.
:::

Apply pending Kratos migrations (repeat with `hydra` for Hydra):

```console
$ kratos migrate sql up -e --yes
```

Older guides show the form `migrate sql <dsn>`, which is deprecated in favor of `migrate sql up`. Run migrations once, from the release process. Do not let every replica start its own migration at the same time.

After the migration, verify existing login, new registration, recovery, session checks, token issuance and permission checks. A migration exit code does not prove that users kept access. Count identities before the migration, count them again after it, and compare the two numbers:

```console
$ sudo -u postgres psql -d kratos -c "select count(*) from identities;"
```

## Back Up and Restore the Whole Stack

A database dump alone does not restore a working identity system. Recovery needs the database plus everything that gives it meaning: identity schemas, configuration, signing and encryption secrets, client registrations, permission models and the login and consent app. Keep compatible versions of each together. The [Backup and Recovery Field Manual](/docs/backup_recovery/) gives the PostgreSQL dump and restore commands.

Protect backups as credential-bearing assets: anyone with the backup and its keys holds every password hash and signing secret. Keep the recovery material reachable when the identity service itself is down. Restore into isolation with synthetic or protected identities, and block mail delivery, callbacks and replication from the restored copy.

Write down what restoring an older point can bring back: old sessions, removed clients, revoked permissions or earlier trait values. Reconcile changes made after the recovery point before you reopen access.

## Run a Site Without Its Network Link

Some sites lose their network link to the central identity services. When that happens, tokens already issued keep working only as long as the checks on them are local. Local JWT signature validation does not make registration, recovery, refresh, introspection or permission changes work without the services.

For each site, record which components stay local: identity, database, authorization, key distribution, DNS, time and message delivery. Test a cold start as well as a running system with warm caches. Choose token and session lifetimes from your risk and recovery needs. If you stretch every credential to outlast a long outage, you also stretch the life of a stolen one. Rehearse by cutting one dependency at a time. Record what was accepted, refused and cached, and how the system recovered when the link returned.

## Failure Modes and Fixes

Capture one failing flow with a disposable identity before you change anything. Avoid collecting unbounded logs that contain real sessions and personal data.

### A Component Never Starts After `docker compose up`

`kratos`, `hydra` or `keto` is not running in `docker compose ps`, and its `-migrate` container shows a non-zero exit code. The long-running service waits (through `depends_on` with `condition: service_completed_successfully`) for its migration container to exit `0`. A failed migration therefore stops the service from starting at all, with no restart loop to notice.

Read the migration container's own log, not the log of the service it blocks:

```console
$ docker compose logs kratos-migrate
```

Fix the DSN, the database's reachability, or a schema conflict that the log names, then bring the stack up again. Compose reruns a migration container that failed before, and `migrate sql up` and `migrate up` are both safe to repeat against a schema that is already current.

### Login Loops Back to the Login Page

The user submits the form and lands on the login page again. The browser did not store the session cookie, or the cookie is scoped to a different host than the app. Read the cookie attributes and redirect target:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://identity.example.org/self-service/login/browser
```

Make the public URLs in the Kratos configuration match the browser's address bar, serve HTTPS end to end, and set the cookie domain to cover both the UI and Kratos. Confirm the fix in browser developer tools, not only with `curl`. [Match Public URLs, Cookies and Proxy Headers](#match-public-urls-cookies-and-proxy-headers) lists the attributes to check.

### Login Fails With a CSRF Error

Submitting a login or registration form returns an error with the id `security_csrf_violation`. Kratos did not receive the anti-CSRF cookie that matches the token in the form. In order of likelihood: the UI and Kratos are on different domains, so the browser does not send the cookie; the cookie has `Secure` and the page is plain HTTP on a host other than `localhost`; the flow started in one browser and was submitted from another; or a non-browser client used a browser flow. Start a flow and read the `Set-Cookie` headers:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://identity.example.org/self-service/login/browser
```

Serve the UI and Kratos under the same parent domain over HTTPS, and set the cookie domain to that parent domain. Native apps and scripts use API flows, not browser flows. Do not disable CSRF protection to make the error go away.

### Recovery or Verification Email Never Arrives

The flow says a message was sent and nothing arrives. The message was never queued, the courier is not running, or delivery failed. List abandoned messages:

```console
$ curl --fail --silent --show-error "http://127.0.0.1:4434/admin/courier/messages?status=abandoned"
```

An empty list with no queued message points at the flow or the schema (no trait marked for recovery). Abandoned messages point at the SMTP (mail server) settings or the relay. If messages stay in `queued` (check with `?status=queued`), nothing is sending them: run `kratos courier watch` as its own process, or start Kratos with `kratos serve --watch-courier` on a single-instance setup.

### OAuth Client Gets a Redirect URI Error

Hydra refuses the authorization request with a redirect URI mismatch. The URI the client sends is not registered character for character, or the request names the wrong client. Read the client's registration:

```console
$ hydra get oauth2-client <client-id> --endpoint http://127.0.0.1:4445
```

Register the exact URI the client sends; do not add a wildcard.

### Clients Reject Tokens With an Invalid Issuer

Clients report an issuer mismatch, or redirects point at an internal container name. The Hydra public URL setting does not match the URL clients use. Read the issuer Hydra advertises:

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/openid-configuration
```

Set the Hydra issuer and public URLs (`urls.self.issuer` and `urls.self.public`) to the public HTTPS origin and restart Hydra.

### Login Works but Access Is Denied

Authentication succeeds and the resource refuses the request. The identity is fine; the relationship is missing, or the application asks Keto a different question. Ask Keto the same question the application asks:

```console
$ keto check User:alice view Document:readme --read-remote 127.0.0.1:4466 --insecure-disable-transport-security
```

If Keto answers `Denied`, compare the subject, object, relation and current tuples with the approved access policy. Add or repair a tuple with `keto relation-tuple create` through the write API, as an audited admin change, only when the intended grant is confirmed and the change is authorized. Otherwise the denial is correct; fix the caller's expectation or the resource it requests. If it answers `Allowed`, the application, a cache or the Oathkeeper authorizer is making a different decision.

### Oathkeeper Returns 404 or 500

Requests through the Oathkeeper proxy port fail before they reach the backend. A `404` with the message `Requested url does not match any rules` means no rule matches the method and URL. A `500` means more than one rule matches, or the matching rule names an authenticator, authorizer or mutator that is not enabled. Read the Oathkeeper log for the error and its reason, which names a disabled handler when that is the cause:

```console
$ docker compose logs oathkeeper
```

For a `404`, fix the rule's `match.url` or `match.methods`. For a `500`, make the rules match exclusively, or enable the named handler in the Oathkeeper configuration.

### Every Flow Is Slow

Logins, token calls and permission checks all slow down together. The shared factor is the database: slow queries or an exhausted connection pool. Count database connections by state on PostgreSQL (see the [Databases Field Manual](/docs/databases/)):

```console
$ sudo -u postgres psql -c "select state, count(*) from pg_stat_activity group by state;"
```

Many `idle in transaction` connections, or a total at the server's connection limit, points at the pool. Few connections with slow responses points at queries or the disk.

### One Node Behaves Differently

One replica accepts what the others refuse. Its configuration, image or schema state differs. Compare versions and migration state on each node:

```console
$ kratos migrate sql status -e
```

Redeploy the odd node from the same pinned image and configuration hash as the rest.

### Users Missing or Changed After a Restore

Users cannot sign in, or OAuth clients see them as new accounts, after a restore or migration. The restore point predates their changes, or the subject identifiers changed. Compare the identity count with the count you recorded before the change:

```console
$ sudo -u postgres psql -d kratos -c "select count(*) from identities;"
```

Do not repair login by deleting and recreating identities: a new identity gets a new id, which every client treats as a different user. Preserve the records, reproduce the failure in an isolated copy, and use supported admin APIs or migrations, with an audit trail, instead of editing credential tables by hand.

## Quick Reference

| Task | Command or Endpoint |
| --- | --- |
| Add the Helm repo | `helm repo add ory https://k8s.ory.sh/helm/charts` |
| Install one component | `helm install <release> ory/<chart> --version 0.65.0 -n ory --create-namespace -f <chart>-values.yaml` |
| Load the Kratos identity schema | `--set-file 'kratos.identitySchemas.identity\.default\.schema\.json=identity.schema.json'` |
| Start the Compose lab | `docker compose up -d` |
| Component health | `curl -s http://127.0.0.1:<admin-port>/health/ready` |
| Host listeners | `sudo ss -ltnp` |
| Kratos version | `kratos version` |
| Hydra version | `hydra version` |
| Migration state | `kratos migrate sql status -e`, `hydra migrate sql status -e` |
| Apply migrations | `kratos migrate sql up -e --yes`, `hydra migrate sql up -e --yes` |
| Count identities | `sudo -u postgres psql -d kratos -c "select count(*) from identities;"` |
| Courier options | `kratos courier watch --help` |
| Courier messages by status | `GET http://127.0.0.1:4434/admin/courier/messages?status=<queued\|processing\|sent\|abandoned>` |
| Session identity | `GET <kratos-public>/sessions/whoami` |
| Start a browser login | `GET <kratos-public>/self-service/login/browser` |
| OpenID discovery | `GET <issuer>/.well-known/openid-configuration` |
| Signing keys | The discovery document's `jwks_uri` (default `/.well-known/jwks.json`) |
| Register a client | `hydra create oauth2-client --endpoint http://127.0.0.1:4445 ...` |
| Read a client | `hydra get oauth2-client <client-id> --endpoint http://127.0.0.1:4445` |
| Get a machine token | `hydra perform client-credentials --endpoint http://127.0.0.1:4444 --scope <scope>` |
| Introspect a token | `curl --data-urlencode token@<file> http://127.0.0.1:4445/admin/oauth2/introspect` |
| Grant a relation | `keto relation-tuple create <ns>:<subject> <relation> <ns>:<object> --write-remote 127.0.0.1:4467` |
| Permission check | `keto check <ns>:<subject> <relation> <ns>:<object> --read-remote 127.0.0.1:4466` |

| Component | Public | Admin |
| --- | --- | --- |
| Kratos | 4433 | 4434 |
| Hydra | 4444 | 4445 |
| Keto | 4466 (read) | 4467 (write) |
| Oathkeeper | 4455 (proxy) | 4456 (API) |

## Sources

- [Kratos](https://github.com/ory/kratos/releases), [Hydra](https://github.com/ory/hydra/releases), [Keto](https://github.com/ory/keto/releases) and [Oathkeeper](https://github.com/ory/oathkeeper/releases) releases: v26.2.0 release dates and notes; the configuration schemas at that tag give the default ports, `strategies.access_token`, the required `identity.schemas` and `selfservice.default_browser_return_url` keys, and the default `Secure` cookie setting.
- [Ory Helm charts](https://k8s.ory.sh/helm/charts) and their Artifact Hub pages ([`kratos`](https://artifacthub.io/packages/helm/ory/kratos), [`hydra`](https://artifacthub.io/packages/helm/ory/hydra), [`keto`](https://artifacthub.io/packages/helm/ory/keto), [`oathkeeper`](https://artifacthub.io/packages/helm/ory/oathkeeper)): chart version 0.65.0 and its matching `appVersion`.
- [Kratos chart values](https://github.com/ory/k8s/blob/master/helm/charts/kratos/values.yaml): `identitySchemas` loaded with `--set-file`, the `/etc/config` mount and the generated secrets.
- [Running Ory with Docker](https://www.ory.com/docs/integrates-with/containerization/docker): the official `oryd/*` image names this manual's Compose file pins.
- [`ory/x` healthx package source](https://github.com/ory/x/blob/master/healthx/handler.go): the `/health/alive` and `/health/ready` paths every component exposes.
- [Keto CLI `migrate up`](https://github.com/ory/keto/blob/v26.2.0/cmd/migrate/up.go): the `--yes` flag this manual's migration container uses.
- [Kratos configuration reference](https://www.ory.com/docs/kratos/reference/configuration): public and admin URLs, cookies and courier settings.
- [Identity schemas](https://www.ory.com/docs/kratos/manage-identities/identity-schema) and [self-service flows](https://www.ory.com/docs/kratos/self-service): traits, identifiers, browser and API flows.
- [Session management](https://www.ory.com/docs/kratos/session-management/overview): `/sessions/whoami` and session lifetimes.
- [Mail courier for self-hosted Kratos](https://www.ory.com/docs/kratos/self-hosted/mail-courier-selfhosted) and [`kratos courier watch`](https://www.ory.com/docs/kratos/cli/kratos-courier-watch): message delivery and the courier process.
- [`kratos migrate sql`](https://www.ory.com/docs/kratos/cli/kratos-migrate-sql) and [`hydra migrate sql`](https://www.ory.com/docs/hydra/cli/hydra-migrate-sql): `-e`, `--yes`, subcommands and the backup warning.
- [Hydra production preparation](https://www.ory.com/docs/hydra/self-hosted/production) and [custom login and consent flow](https://www.ory.com/docs/oauth2-oidc/custom-login-consent/flow): admin API exposure and the challenge flow.
- [`hydra create oauth2-client`](https://www.ory.com/docs/hydra/cli/hydra-create-oauth2-client), [`hydra perform client-credentials`](https://www.ory.com/docs/hydra/cli/hydra-perform-client-credentials) and [`hydra introspect token`](https://www.ory.com/docs/hydra/cli/hydra-introspect-token): client registration, machine tokens and introspection flags.
- [Keto relation tuples](https://www.ory.com/docs/keto/concepts/relation-tuples), [`keto relation-tuple create`](https://www.ory.com/docs/keto/cli/keto-relation-tuple-create) and [`keto check`](https://www.ory.com/docs/keto/cli/keto-check): the relationship model and the create and check commands.
- [Oathkeeper access rules](https://www.ory.com/docs/oathkeeper/api-access-rules) and [rule pipeline](https://www.ory.com/docs/oathkeeper/pipeline): authenticators, authorizers and mutators.
- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html) and [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700): token validation and current OAuth 2.0 security practice.
