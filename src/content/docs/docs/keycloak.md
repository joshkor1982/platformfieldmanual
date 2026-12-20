---
title: "Keycloak Field Manual"
description: "OAuth 2.0 and OpenID Connect from zero, then running Keycloak: realms, clients, users, tokens, kcadm.sh administration and the failures you meet in production."
sidebar:
  label: "Keycloak"
  order: 53
---

Download the [Keycloak PDF](/field-manuals/keycloak.pdf) for offline use, the [EPUB](/field-manuals/epub/keycloak.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#keycloak-field-manual).

## About This Manual

This manual introduces OAuth 2.0 and OpenID Connect, then shows how to deploy and administer Keycloak. You create realms, clients and users, configure access and tokens, and diagnose login failures. It leaves out SAML, user federation with LDAP and custom extensions, and covers only as much of the Keycloak Operator as it takes to get a server running. You need a Linux host, `curl`, `jq`, a reverse proxy such as [nginx](/docs/nginx/) or [Traefik](/docs/traefik/) for production, and a PostgreSQL database (see the [Databases Field Manual](/docs/databases/)).

Every command, option and endpoint was checked against the official Keycloak documentation and the OAuth and OIDC specifications on 2026-12-12, for **Keycloak 26.8.2** (released 2026-11-05), the Quarkus-based distribution driven by `kc.sh`. The Keycloak Operator and its official Helm chart ship on the same release schedule and version number as the server. Where a Helm chart for the application itself is used instead of the Operator, this manual names **codecentric/keycloakx 7.4.0** (app version 26.8.2), the actively maintained community chart. The community project publishes no long-term support line: patch releases go to the current minor version, so plan to follow minor releases. Examples use a server at `https://auth.example.org`, a realm named `demo` and an application at `https://app.example.org`. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders; `<client-uuid>` and `<user-id>` are internal ids, not human names.

## Purpose and Scope

Keycloak is an open source identity provider (IdP): a server that signs people and machines in and hands applications signed proof of who they are. Instead of every application storing passwords and building its own login page, each one sends the user to Keycloak, and Keycloak sends the user back with tokens the application can check. Keycloak is an incubating project of the Cloud Native Computing Foundation (CNCF).

For example, an internal dashboard at `https://app.example.org` sends an unauthenticated visitor to Keycloak. Keycloak shows the login page, checks the password and a one-time code, and redirects the browser back to the dashboard with a short code. The dashboard trades that code for tokens and now knows the visitor is `alice`, a member of the `operators` group.

Keycloak organizes everything into a few objects:

| Object | Purpose and Scope |
| --- | --- |
| Realm | An isolated tenant with its own users, clients, roles, login settings and signing keys. The `master` realm administers the server; put applications in their own realms. |
| Client | An application or service registered with a realm, identified by a client ID. |
| User | A person, or the service account behind a machine client. |
| Group | A set of users that shares roles and attributes. |
| Role | A named permission, either realm-wide (realm role) or owned by one client (client role). |
| Client scope | A named bundle of claims and settings that a client can request, such as `email` or `profile`. |
| Protocol mapper | A rule that copies data, such as group membership, into a token claim. |

The next section explains the login standards these objects implement. The rest of the manual then creates each object in the order you need them: a realm, then clients, then users, groups and roles.

## OAuth 2.0 and OIDC Core Concepts

Keycloak implements two related standards, and every manual in this series that deals with login, such as the [Ory Field Manual](/docs/ory/) and the [oauth2-proxy Field Manual](/docs/oauth2_proxy/), uses the terms defined here. OAuth 2.0 ([RFC 6749](https://www.rfc-editor.org/rfc/rfc6749)) lets an application get limited access to an API on a user's behalf without seeing the user's password. OpenID Connect (OIDC) adds a standard way to learn who the user is on top of OAuth 2.0.

### The Parties

| Term | Meaning | In This Manual |
| --- | --- | --- |
| Issuer | The URL that names the identity provider. It appears in every token's `iss` claim and must match exactly, character for character. OAuth calls this party the authorization server; OIDC calls it the OpenID provider. | `https://auth.example.org/realms/demo` |
| Client | An application registered with the issuer. It has a client ID, and a confidential client also has a client secret. | `webapp` |
| Confidential client | A client that runs on a server and can keep a secret. | A web backend |
| Public client | A client that cannot keep a secret, such as a single-page app or a command-line tool. | A browser app |
| Resource server | The API that accepts access tokens. | `https://api.example.org` |
| Redirect URI | The URL on the client that the issuer sends the browser back to after login. It must be registered in advance. | `https://app.example.org/callback` |

### Scopes and Tokens

A scope is a name the client puts in its request to say what it wants. The `openid` scope turns an OAuth request into an OIDC request; `email` and `profile` ask for those claims; `offline_access` asks for a long-lived refresh token. A claim is one field inside a token, such as `sub` (the stable user id) or `email`.

The issuer returns up to three tokens:

| Token | Who Reads It | Purpose and Scope For |
| --- | --- | --- |
| Access token | The resource server | Proof that the bearer may call the API. Short-lived, typically minutes. Keycloak issues it as a signed JWT (JSON Web Token). |
| ID token | The client only | Proof of who signed in, with `aud` (audience) set to the client ID. Never send it to an API as an access token. |
| Refresh token | The issuer only | Trades for a fresh access token without another login. Keep it secret. |

A client validates a token by checking its signature against the issuer's public keys, then `iss`, `aud`, `exp` (expiry) and `iat` (issued at). The public keys live at the JWKS (JSON Web Key Set) URL, and the issuer advertises every endpoint in a discovery document at `<issuer>/.well-known/openid-configuration`. Point client libraries at the discovery URL and let them resolve the rest.

### The Flows

A flow (OAuth calls it a grant) is the sequence a client follows to get tokens. The OAuth 2.0 Security Best Current Practice, [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700), published in January 2025, narrows the choice:

| Flow | Use It For | Status Under RFC 9700 |
| --- | --- | --- |
| Authorization code with PKCE | Any user login: web apps, single-page apps, native and CLI apps | Use it. PKCE (Proof Key for Code Exchange, [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636)) is required for public clients and recommended for confidential ones. |
| Client credentials | A machine calling an API as itself, with no user | Use it, with a confidential client. |
| Refresh token | Renewing access without a new login | Use it. Public clients must use rotation or sender-constrained tokens. |
| Implicit | Old single-page apps | Do not use. |
| Resource owner password credentials | Apps that collect the user's password themselves | Must not be used. Keycloak calls it "direct access grants"; keep it off except for test clients. |

In the authorization code flow, the client redirects the browser to the issuer with its client ID, redirect URI, scopes, a random `state` value and a PKCE challenge. After login, the issuer redirects back with a one-time code. The client sends the code, its PKCE verifier and, if confidential, its secret to the token endpoint and receives tokens. RFC 9700 also requires the issuer to compare redirect URIs by exact string match, which is why most redirect failures are a single character. The figure follows one login against Keycloak, from the first redirect to the API call.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/keycloak-light.svg" alt="The authorization code flow with PKCE against Keycloak. 1: the webapp creates a random state value and a PKCE challenge and redirects the browser to the Keycloak login page at the realm's auth endpoint. 2: after the password and one-time code, Keycloak redirects the browser back to the webapp's registered redirect URI with a one-time code and the state. 3: the webapp sends the code and its PKCE verifier, plus its secret if it is a confidential client, straight to the Keycloak token endpoint. 4: Keycloak returns an access token, an ID token and a refresh token; the ID token stays with the webapp. 5: the webapp calls the API with the access token. 6: the API checks the token's signature against the public keys it fetches and caches from the realm's JWKS URL, then checks iss, aud and exp." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/keycloak-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>The browser carries only redirects and the one-time code; the tokens come back on a direct call from the webapp to Keycloak. The API never sees the login, it only needs the realm's public keys to check a token.</figcaption>
</figure>

## Install and Run the Server

Start with a single server on one host to learn the tool, then move to [Deploy Keycloak](#deploy-keycloak) for a cluster or a lab with a real database. You need either a container runtime or a Java runtime. The distribution supports OpenJDK 21 and, since 26.6.0, OpenJDK 25; the official container image runs on OpenJDK 21. Download `keycloak-26.8.2.zip` from the project's GitHub releases, unpack it, and work from its directory, or use the image `quay.io/keycloak/keycloak:26.8.2`.

Start a temporary test server on the container image (HTTP on port 8080, an embedded development database, and a first admin account):

```console
$ docker run --rm -p 127.0.0.1:8080:8080 -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD='<password>' quay.io/keycloak/keycloak:26.8.2 start-dev
```

From the unpacked distribution, start the same development server:

```console
$ bin/kc.sh start-dev
```

Keycloak has no default admin. Set `KC_BOOTSTRAP_ADMIN_USERNAME` and `KC_BOOTSTRAP_ADMIN_PASSWORD` before the first start, or open `http://localhost:8080/` from the same host and fill in the form. The variables act only when the `master` realm is created; later starts ignore them. The account they create is marked temporary: sign in, create a permanent admin, and delete the temporary one.

:::caution
`start-dev` disables production safeguards, uses a database that is not meant to keep data and serves plain HTTP. Never expose it beyond localhost.
:::

### Run in Production

Production mode splits options into two kinds. Build options, such as the database vendor, are written into the server once by `kc.sh build`. Runtime options, such as the hostname and database password, are read at every start. Write the database vendor, health checks and metrics into the server:

```console
$ bin/kc.sh build --db=postgres --health-enabled=true --metrics-enabled=true
```

Start with the runtime options that matter behind a reverse proxy that terminates TLS:

```console
$ bin/kc.sh start --optimized --hostname https://auth.example.org \
    --proxy-headers xforwarded --http-enabled=true \
    --db-url=jdbc:postgresql://db.example.org/keycloak \
    --db-username=keycloak --db-password='<password>'
```

`--optimized` skips the build step and uses the options stored by the last `kc.sh build`; if you change a build option, the server fails to start until you rebuild. `--hostname` pins the public URL, which becomes the issuer prefix. `--proxy-headers xforwarded` trusts `X-Forwarded-*` headers from your proxy (use `forwarded` for the standard `Forwarded` header); accept them only from the proxy, never directly from clients. `--http-enabled=true` allows plain HTTP between the proxy and Keycloak. `--hostname-strict` defaults to `true`, so Keycloak never derives its URL from request headers.

Every option also exists as an environment variable: `--db-url` is `KC_DB_URL`. Keycloak evaluates expressions in `KC_` values, so a `$` in a password can change without any warning. Since 26.6.0, a `KCRAW_` prefix (for example, `KCRAW_DB_PASSWORD`) passes the value through exactly as written.

### Check Health and Configuration

Before you put traffic on a server, confirm it is healthy and running with the options you expect. Health checks and metrics live on the management interface, port 9000 by default, not on the public port. Check readiness (the server can take requests):

```console
$ curl -s http://127.0.0.1:9000/health/ready
```

Check liveness (the process is running and responsive):

```console
$ curl -s http://127.0.0.1:9000/health/live
```

Read the Prometheus metrics (see the [Prometheus Field Manual](/docs/prometheus/) to scrape them):

```console
$ curl -s http://127.0.0.1:9000/metrics
```

Print the configuration the server would run with, and where each value came from:

```console
$ bin/kc.sh show-config
```

Raise the log level for one category while you debug. The first entry is the root level, and each `category:level` pair follows:

```console
$ bin/kc.sh start-dev --log-level="info,org.keycloak.events:debug"
```

## Deploy Keycloak

The commands above run Keycloak directly on a host or in a single container. That suits a quick test but not a cluster. On Kubernetes, the Keycloak project recommends the **Keycloak Operator**. An operator is a controller that runs in the cluster. The Keycloak Operator watches a `Keycloak` custom resource (CR), a YAML object that describes the server you want, and creates and repairs the Keycloak pods to match it. Install the Operator with Helm or with its official manifests, then apply the CR either way. If you want to deploy Keycloak the application directly through Helm values instead of the Operator, only community charts exist. Docker Compose suits a lab that needs a real PostgreSQL database behind Keycloak without a Kubernetes cluster. The [Kubernetes Field Manual](/docs/kubernetes/) and the [Helm Field Manual](/docs/helm/) cover the tools these paths use.

### On Kubernetes With Helm

Choose Helm when you already manage cluster add-ons with Helm and want its install and upgrade lifecycle for the Operator itself. The Keycloak project publishes an official chart, but it installs the Operator, not Keycloak directly: [`keycloak-operator-helm` at quay.io](https://quay.io/repository/keycloak/keycloak-operator-helm), described in the [Operator installation guide](https://www.keycloak.org/operator/installation). The Keycloak project marks this chart as experimental. It installs the Operator cluster-wide, a mode the project calls a preview, so the Operator watches every namespace. Its values set the Operator image, its CPU and memory, and whether the chart also installs the custom resource definitions (CRDs, the cluster objects that teach Kubernetes the `Keycloak` kind; `crds.enabled`, default `true`).

The chart is published as an OCI artifact, which means it is stored in a container registry instead of a classic Helm repository, so there is no `helm repo add` step. Install the Operator from the OCI chart, pinned to the release that matches the Keycloak version in this manual:

```console
$ helm install keycloak-operator oci://quay.io/keycloak/keycloak-operator-helm --version 26.8.2 --namespace keycloak-operator --create-namespace
```

Confirm the Operator pod is running:

```console
$ kubectl get pods -n keycloak-operator
```

If you want to deploy Keycloak itself through a Helm chart with application values instead of a CR, the Keycloak project does not publish one. [`codecentric/keycloakx`](https://artifacthub.io/packages/helm/codecentric/keycloakx), maintained by the consultancy codecentric and not by the Keycloak project, is the actively maintained community chart for the Quarkus distribution; its older Wildfly-based chart is end of life. Avoid `bitnami/keycloak`: since late 2025 most Bitnami chart and image content requires a paid Broadcom subscription, and the free fallback (`bitnamilegacy/keycloak`) is a frozen, unpatched image that is already older than the current Keycloak release.

With the Operator running, create a namespace and a Secret holding the database credentials:

```console
$ kubectl create namespace keycloak
```

Create the database Secret:

```console
$ kubectl create secret generic keycloak-db-secret -n keycloak --from-literal=username=keycloak --from-literal=password='<password>'
```

Save the `Keycloak` CR as `keycloak.yaml`, pointing at a PostgreSQL host you already run (see the [Databases Field Manual](/docs/databases/)) and a TLS Secret for the public hostname (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)):

```yaml
apiVersion: k8s.keycloak.org/v2beta1
kind: Keycloak
metadata:
  name: keycloak
  namespace: keycloak
spec:
  instances: 1
  db:
    vendor: postgres
    host: postgres.keycloak.svc
    usernameSecret:
      name: keycloak-db-secret
      key: username
    passwordSecret:
      name: keycloak-db-secret
      key: password
  http:
    tlsSecret: keycloak-tls-secret
  hostname:
    hostname: auth.example.org
  proxy:
    headers: xforwarded
```

Apply it:

```console
$ kubectl apply -f keycloak.yaml
```

Watch the Operator bring the instance up:

```console
$ kubectl get keycloak keycloak -n keycloak -w
```

### On Kubernetes With Manifests

Choose the Operator's own manifests over Helm when you manage cluster add-ons with `kubectl apply` or kustomize and want to avoid adding Helm as a dependency for this one component. These manifests install the Operator into the `keycloak` namespace, so create it first:

```console
$ kubectl create namespace keycloak
```

Apply the Operator and its CRDs, pinned to the same release:

```console
$ kubectl apply -k 'github.com/keycloak/keycloak-k8s-resources/kubernetes?ref=26.8.2'
```

This Operator watches only the namespace it is installed in. To watch every namespace instead, apply the overlay under `kubernetes/cluster-wide` at the same ref. Then create the database Secret and apply the same `keycloak.yaml` CR shown above, skipping the namespace step. The Operator manages the server the same way however you installed it.

### With Docker Compose

Keycloak ships no official Compose file; the getting-started guide shows only a single `docker run` for the embedded development database. Save this file as `compose.yaml`. It adds the PostgreSQL database the production guidance above expects, for a lab that needs persistence without a cluster:

```yaml
services:
  postgres:
    image: postgres:19.0
    environment:
      POSTGRES_DB: keycloak
      POSTGRES_USER: keycloak
      POSTGRES_PASSWORD: "<password>"
    volumes:
      - keycloak-db:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U keycloak"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  keycloak:
    image: quay.io/keycloak/keycloak:26.8.2
    command: start-dev
    environment:
      KC_DB: postgres
      KC_DB_URL_HOST: postgres
      KC_DB_URL_DATABASE: keycloak
      KC_DB_USERNAME: keycloak
      KC_DB_PASSWORD: "<password>"
      KC_BOOTSTRAP_ADMIN_USERNAME: admin
      KC_BOOTSTRAP_ADMIN_PASSWORD: "<password>"
      KC_HEALTH_ENABLED: "true"
    ports:
      - "127.0.0.1:8080:8080"
    depends_on:
      postgres:
        condition: service_healthy
    healthcheck:
      test: ["CMD-SHELL", "{ printf 'HEAD /health/ready HTTP/1.0\\r\\n\\r\\n' >&3; grep -q 'HTTP/1.0 200' <&3; } 3<>/dev/tcp/127.0.0.1/9000"]
      interval: 15s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  keycloak-db:
```

The image has shipped no `curl` or `wget` since Keycloak 21, so the healthcheck opens the management port as a raw TCP socket from Bash and reads the response itself; the [Check Health and Configuration](#check-health-and-configuration) section above uses `curl` the same way, but from outside the container, where it is available. `start-dev` still skips the production safeguards `bin/kc.sh build` and `start --optimized` apply; it is here only so the lab starts without a build step. Bring the stack up:

```console
$ docker compose up -d
```

Confirm both containers are healthy:

```console
$ docker compose ps
```

Confirm Keycloak answers on the published port, from the host:

```console
$ curl -sf -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/realms/master/.well-known/openid-configuration
```

These three paths are a starting point for a lab. Before production, size `instances` for the load you expect, put the database password and client secrets in a secret store rather than a CR or environment file (see the [Secrets Field Manual](/docs/secrets/)), and terminate real TLS at the hostname Keycloak serves (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)).

## Administer From the Command Line With `kcadm.sh`

With a server running, you configure it. The admin console, the web interface at `/admin/`, covers everything, but scripts and recovery work go through `kcadm.sh`, which wraps the Admin REST API. `create` sends POST, `get` sends GET, `update` sends PUT and `delete` sends DELETE, against paths relative to `/admin/realms/<realm>`. Any endpoint without a dedicated subcommand works through this pattern, so the REST API reference is also the `kcadm.sh` reference. The examples below assume the distribution's `bin/` directory is on your `PATH`. In the container image, the tool is at `/opt/keycloak/bin/kcadm.sh`; run it there with `docker exec` or `kubectl exec`.

Start an authenticated session as an admin of the `master` realm (it prompts for the password and caches tokens in `~/.keycloak/kcadm.config`):

```console
$ kcadm.sh config credentials --server https://auth.example.org --realm master --user admin
```

If the server uses a private CA, point `kcadm.sh` at a truststore that holds it (the [TLS and Certificates Field Manual](/docs/tls_certificates/) covers private CAs):

```console
$ kcadm.sh config truststore --trustpass '<password>' ~/.keycloak/truststore.jks
```

The flags you use constantly:

| Flag | Meaning |
| --- | --- |
| `-r <realm>` | Target realm for the operation (not the realm you logged in to). |
| `-s key=value` | Set a field on create or update. JSON values go in single quotes. |
| `-q key=value` | Add a query parameter to a get. |
| `-i` | Print only the created object's id. |
| `-o` | Print the created object. |
| `--fields a,b` | Limit output to the named fields. |
| `--offset`, `--limit` | Page through long lists. |
| `-n` | Send the body as given, without first fetching and merging the current object. |

Most commands below need an internal id, such as `<user-id>` or `<client-uuid>`. Each section shows how to look it up. Fetch an object to learn its field names before you update it:

```console
$ kcadm.sh get realms/demo
```

## Create and Configure Realms

A realm is the first thing you create for an application, because clients and users live inside it. List the realms this server holds:

```console
$ kcadm.sh get realms --fields realm,enabled
```

Create a realm:

```console
$ kcadm.sh create realms -s realm=demo -s enabled=true
```

Change a realm setting:

```console
$ kcadm.sh update realms/demo -s registrationAllowed=false
```

### Export and Import Realms

Export and import move a realm's configuration and users between servers, or seed a new one. Full export and import run offline: stop every Keycloak node first, because the commands open the database directly. Export one realm with users in separate files (the default `--users different_files`, 50 users per file):

```console
$ bin/kc.sh export --dir /tmp/export --realm demo
```

Export one realm into a single file, users included:

```console
$ bin/kc.sh export --file /tmp/demo.json --realm demo --users same_file
```

Import from a directory. Realm files must be named `<realm>-realm.json` and user files `<realm>-users-<n>.json`, or users are skipped:

```console
$ bin/kc.sh import --dir /tmp/export
```

:::caution
Import replaces an existing realm of the same name by default (`--override true`). Pass `--override false` to keep existing realms untouched.
:::

Import without replacing existing realms:

```console
$ bin/kc.sh import --file /tmp/demo.json --override false
```

To seed a new server, place realm files in `data/import` and start with `--import-realm`; realms that already exist are skipped. The admin console's partial export (Realm settings, Action, Partial export) runs online but never includes users and hides secrets, so it is not a backup. Back up the database itself, as the [Backup and Recovery Field Manual](/docs/backup_recovery/) describes.

## Register Clients

A client is how an application identifies itself to the issuer, so each application gets its own. Create a confidential OIDC client and keep its internal id in `CID` (later commands in this manual use it):

```console
$ CID=$(kcadm.sh create clients -r demo -s clientId=webapp -s publicClient=false \
    -s 'redirectUris=["https://app.example.org/callback"]' \
    -s 'webOrigins=["https://app.example.org"]' -i)
```

Create a public client for a browser or CLI app, with PKCE required:

```console
$ kcadm.sh create clients -r demo -s clientId=spa -s publicClient=true \
    -s 'redirectUris=["https://app.example.org/spa/callback"]' \
    -s 'attributes={"pkce.code.challenge.method":"S256"}' -i
```

Keycloak matches redirect URIs exactly, or by a single trailing `*` wildcard. Register exact URIs in production; a wildcard lets an attacker choose where the authorization code goes. `webOrigins` lists the browser origins (scheme, host and port) allowed to call Keycloak from JavaScript, which matters for single-page apps.

Find an existing client's internal id from its client ID:

```console
$ kcadm.sh get clients -r demo -q clientId=webapp --fields id,clientId
```

Read the client secret:

```console
$ kcadm.sh get clients/$CID/client-secret -r demo
```

Generate a new secret. Without a client policy that keeps the previous secret during rotation, the old value stops working at once, so check the client's rotation policy and plan the cutover before you run it:

```console
$ kcadm.sh create clients/$CID/client-secret -r demo
```

Create a machine-to-machine client that uses the client credentials flow:

```console
$ kcadm.sh create clients -r demo -s clientId=ci-bot -s publicClient=false \
    -s serviceAccountsEnabled=true -s standardFlowEnabled=false -i
```

A service account is a dedicated user, named `service-account-<client-id>`, that Keycloak creates for the client, so the machine can hold roles like a person. Show the service account user behind it; you grant the machine's roles to this user:

```console
$ kcadm.sh get clients/<client-uuid>/service-account-user -r demo
```

## Create and Manage Users

Users are the people who sign in to a realm. Create one:

```console
$ kcadm.sh create users -r demo -s username=alice -s enabled=true \
    -s email=alice@example.org -s firstName=Alice -s lastName=Example
```

Find a user by username. The `id` field in the output is the `<user-id>` that later commands take:

```console
$ kcadm.sh get users -r demo -q username=alice
```

Set a password the user must change at next login:

```console
$ kcadm.sh set-password -r demo --username alice --new-password '<password>' --temporary
```

Queue required actions, tasks the user must finish at the next login (`UPDATE_PASSWORD`, `VERIFY_EMAIL`, `CONFIGURE_TOTP` and `UPDATE_PROFILE` are the common ones; TOTP is a time-based one-time code from an authenticator app):

```console
$ kcadm.sh update users/<user-id> -r demo -s 'requiredActions=["UPDATE_PASSWORD","CONFIGURE_TOTP"]'
```

Search users by email (this is a substring match, so `example.org` matches every address in that domain):

```console
$ kcadm.sh get users -r demo -q q=email:example.org
```

Count the realm's users:

```console
$ kcadm.sh get users/count -r demo
```

Disable an account without deleting it:

```console
$ kcadm.sh update users/<user-id> -r demo -s enabled=false
```

Delete a user by id. This removes the account and its credentials permanently:

```console
$ kcadm.sh delete users/<user-id> -r demo
```

## Grant Access With Groups and Roles

Roles carry permissions and groups carry people, so you usually grant roles to groups and put users in groups. For example, grant the `operator` role to the `operators` group once, and every user you add to the group gets it. Create a group:

```console
$ kcadm.sh create groups -r demo -s name=operators
```

List the realm's groups with their ids:

```console
$ kcadm.sh get groups -r demo
```

Add a user to a group (both ids appear in the path and the body):

```console
$ kcadm.sh update users/<user-id>/groups/<group-id> -r demo \
    -s realm=demo -s userId=<user-id> -s groupId=<group-id> -n
```

Create a realm role:

```console
$ kcadm.sh create roles -r demo -s name=operator
```

Create a client role:

```console
$ kcadm.sh create clients/<client-uuid>/roles -r demo -s name=auditor
```

Grant a realm role to a user:

```console
$ kcadm.sh add-roles -r demo --uusername alice --rolename operator
```

Grant client roles to a user (here, two built-in `realm-management` roles):

```console
$ kcadm.sh add-roles -r demo --uusername alice --cclientid realm-management \
    --rolename view-users --rolename view-events
```

List what a user holds:

```console
$ kcadm.sh get users/<user-id>/role-mappings -r demo
```

### Put Groups in the Token

Keycloak does not put group membership in tokens by default, and applications that allow or deny access by group, such as [oauth2-proxy](/docs/oauth2_proxy/), need it. Create a client scope named `groups`, then give it a Group Membership mapper. Keycloak rejects a login request that asks for a scope the client does not have (`Invalid scopes`), so the name matters to clients that request `groups`.

Create the client scope and capture its id:

```console
$ SID=$(kcadm.sh create client-scopes -r demo -s name=groups -s protocol=openid-connect -i)
```

Add a mapper that writes group names into a `groups` claim. `full.path` defaults to `true`, which writes `/operators` instead of `operators`:

```console
$ kcadm.sh create client-scopes/$SID/protocol-mappers/models -r demo \
    -s name=groups -s protocol=openid-connect -s protocolMapper=oidc-group-membership-mapper \
    -s 'config={"claim.name":"groups","full.path":"false","id.token.claim":"true","access.token.claim":"true","userinfo.token.claim":"true"}'
```

Attach the scope to the client as a default scope, so every token for that client carries the claim. `$CID` is the client's internal id that you captured in [Register Clients](#register-clients):

```console
$ kcadm.sh update clients/$CID/default-client-scopes/$SID -r demo
```

## Get and Inspect Tokens

With a realm, a client and a user in place, you can test every flow from the shell. The OIDC endpoints all sit under `/realms/<realm>`:

| Endpoint | Path |
| --- | --- |
| Discovery | `/.well-known/openid-configuration` |
| Authorization | `/protocol/openid-connect/auth` |
| Token | `/protocol/openid-connect/token` |
| Introspection | `/protocol/openid-connect/token/introspect` |
| Userinfo | `/protocol/openid-connect/userinfo` |
| Logout (end session) | `/protocol/openid-connect/logout` |
| Revocation | `/protocol/openid-connect/revoke` |
| JWKS | `/protocol/openid-connect/certs` |

Read the issuer from the discovery document. Keycloak's issuer has no trailing slash, and every client must use this exact string:

```console
$ curl -s https://auth.example.org/realms/demo/.well-known/openid-configuration | jq -r .issuer
```

List the grant types the realm offers:

```console
$ curl -s https://auth.example.org/realms/demo/.well-known/openid-configuration | jq .grant_types_supported
```

The token endpoint takes form-encoded fields, so a value passes through two layers. Single quotes protect it from the shell, but `curl -d` sends it unencoded, and the server then reads `+` as a space and `&` as the start of a new field. Send secrets, passwords, tokens and other variable values with `--data-urlencode`, and keep `-d` for fixed values such as `grant_type=client_credentials`.

Get a token as a service account with the client credentials flow, and keep the access token in a variable:

```console
$ ACCESS_TOKEN=$(curl -s -d grant_type=client_credentials -d client_id=ci-bot --data-urlencode 'client_secret=<secret>' \
    https://auth.example.org/realms/demo/protocol/openid-connect/token | jq -r .access_token)
```

Decode the token's claims to see what an API will see. This reads the middle part of the JWT, the payload; it does not verify the signature, so use it to inspect, never to trust:

```console
$ echo "$ACCESS_TOKEN" | jq -R 'split(".") | .[1] | gsub("-";"+") | gsub("_";"/") | @base64d | fromjson'
```

For a quick user token on a test client, the password grant works when direct access grants are enabled on that client. RFC 9700 forbids it for real applications, so turn it off afterward:

```console
$ curl -s -d grant_type=password -d client_id=webapp --data-urlencode 'client_secret=<secret>' \
    --data-urlencode 'username=alice' --data-urlencode 'password=<password>' -d scope=openid \
    https://auth.example.org/realms/demo/protocol/openid-connect/token
```

Trade a refresh token for a fresh pair:

```console
$ curl -s -d grant_type=refresh_token -d client_id=webapp --data-urlencode 'client_secret=<secret>' \
    --data-urlencode 'refresh_token=<refresh-token>' \
    https://auth.example.org/realms/demo/protocol/openid-connect/token
```

Call userinfo with an access token from a user login:

```console
$ curl -s -H "Authorization: Bearer <access-token>" \
    https://auth.example.org/realms/demo/protocol/openid-connect/userinfo
```

Ask the server whether a token is still active (introspection needs a confidential client's credentials):

```console
$ curl -s -u webapp:'<secret>' -d token='<access-token>' \
    https://auth.example.org/realms/demo/protocol/openid-connect/token/introspect
```

## Control Sessions, Token Lifetimes and Logout

Every login creates a single sign-on (SSO) session on the server. While it lasts, the user reaches other clients in the realm without signing in again. Token lifetimes limit how long a stolen token stays useful. An offline session is the long-lived session behind a refresh token issued for the `offline_access` scope; it survives the end of the SSO session. Lifespans live on the realm (Realm settings, Sessions and Tokens tabs in the console), in seconds:

| Field | Controls |
| --- | --- |
| `accessTokenLifespan` | How long an access token is valid. |
| `ssoSessionIdleTimeout` | SSO session expiry after inactivity. |
| `ssoSessionMaxLifespan` | SSO session absolute cap. |
| `offlineSessionIdleTimeout` | Offline token expiry after inactivity. |
| `clientSessionIdleTimeout` | Per-client session idle expiry (0 inherits the SSO value). |

Read the current values:

```console
$ kcadm.sh get realms/demo --fields accessTokenLifespan,ssoSessionIdleTimeout,ssoSessionMaxLifespan
```

Shorten access tokens to five minutes:

```console
$ kcadm.sh update realms/demo -s accessTokenLifespan=300
```

Count live sessions per client, a quick view of who is using the realm:

```console
$ kcadm.sh get client-session-stats -r demo
```

List a user's live sessions:

```console
$ kcadm.sh get users/<user-id>/sessions -r demo
```

Log out one user everywhere (this ends their sessions and makes their refresh tokens invalid):

```console
$ kcadm.sh create users/<user-id>/logout -r demo
```

:::caution
Realm-wide logout ends every active session in the realm at once; every user signs in again.
:::

Log out every session in the realm:

```console
$ kcadm.sh create logout-all -r demo
```

Revoke a single refresh token from the client side:

```console
$ curl -s -d client_id=webapp --data-urlencode 'client_secret=<secret>' --data-urlencode 'token=<refresh-token>' \
    https://auth.example.org/realms/demo/protocol/openid-connect/revoke
```

Access tokens that are already issued stay valid until they expire, because APIs validate them locally against the JWKS. Short access token lifetimes are what make logout and revocation take effect quickly.

## Record and Read Audit Events

Events are Keycloak's audit trail. Login events answer "who failed to sign in, from where, against which client." Admin events answer "who changed this client and when." Keycloak stores neither kind by default. Store login events for two days (`eventsExpiration` is in seconds) and keep the `jboss-logging` listener on, which sends events to the server log:

```console
$ kcadm.sh update events/config -r demo -s eventsEnabled=true -s eventsExpiration=172800 \
    -s 'eventsListeners=["jboss-logging"]'
```

Record admin changes too, with full representations:

```console
$ kcadm.sh update events/config -r demo -s adminEventsEnabled=true -s adminEventsDetailsEnabled=true
```

Read the latest 100 events, newest first:

```console
$ kcadm.sh get events -r demo --offset 0 --limit 100
```

Filter to failed logins:

```console
$ kcadm.sh get events -r demo -q type=LOGIN_ERROR
```

Read the admin change log:

```console
$ kcadm.sh get admin-events -r demo
```

Stored events expire on `eventsExpiration`; ship the `jboss-logging` output to your log pipeline (see the [Observability Field Manual](/docs/observability/)) if you need them longer. By default that listener logs successful events at DEBUG and failures at WARN, so a server at INFO drops successful logins and admin changes. Raise the `org.keycloak.events` category to `debug`, as [Check Health and Configuration](#check-health-and-configuration) shows, or set the listener's `success-level` option, before you rely on the pipeline. The listener also leaves out admin representations unless you set its `include-representation` option; confirm with a sample event that the log carries what you need.

:::caution
Deleting events erases the realm's audit trail; export first if you need it.
:::

Clear the event store:

```console
$ kcadm.sh delete events -r demo
```

## Set the Login Theme and Email

Users see Keycloak's pages during login, and password recovery and email verification depend on email, so set both before launch. Set a realm's login theme (custom themes go under `themes/` in the distribution or in a JAR in `providers/`):

```console
$ kcadm.sh update realms/demo -s loginTheme=mytheme
```

Point the realm at an SMTP relay, then use Realm settings, Email, Test connection in the console to prove it:

```console
$ kcadm.sh update realms/demo -s 'smtpServer={"host":"mail.example.org","port":"587","from":"sso@example.org","starttls":"true"}'
```

## Upgrade Keycloak and Recover Admin Access

Keycloak migrates its database schema automatically the first time a new version starts, and it cannot roll those changes back: the way back is the old installation plus a database backup. Before a minor upgrade, back up the database, read the upgrading guide for every version you cross, and upgrade a staging copy first. Since 26.6.0, patch releases within the same minor version (for example, 26.8.1 to 26.8.2) support rolling updates without downtime.

If nobody can reach the admin console, because the only admin was deleted, disabled or its password lost, create a temporary recovery admin. Stop every Keycloak node first, and pass the same options you start the server with (at least the `--db` options), so the command reaches the real database:

```console
$ bin/kc.sh bootstrap-admin user --db-url=jdbc:postgresql://db.example.org/keycloak --db-username=keycloak --db-password='<password>'
```

The command prompts for a password; `--username <name>` and `--password:env <VARIABLE>` make it scriptable, and the username defaults to `temp-admin`. `bootstrap-admin service` creates a temporary service account instead, for API-only recovery. Start the server, sign in, repair the real admin, and delete the temporary account. Until you delete it, anyone who learns its password has full admin access.

## Failure Modes and Fixes

Each entry starts from what you see, names the likely causes, gives the command that tells them apart, and gives the fix. For a failed login, read the event log first: `kcadm.sh get events -r demo -q type=LOGIN_ERROR` shows the error reason Keycloak recorded. The log holds only events stored after you turned storage on, as [Record and Read Audit Events](#record-and-read-audit-events) shows.

### Login Page Says Invalid Redirect URI

The login page shows "Invalid parameter: redirect_uri" and the event log records `LOGIN_ERROR`. The application sends a URI the client does not allow. Read what the client allows:

```console
$ kcadm.sh get clients/<client-uuid> -r demo --fields clientId,redirectUris
```

Compare it with the `redirect_uri` parameter in the browser's address bar on the failed request, then register the exact URI the app sends:

```console
$ kcadm.sh update clients/<client-uuid> -r demo -s 'redirectUris=["https://app.example.org/callback"]'
```

Scheme, host, port and path must all agree; `http` versus `https` behind a proxy is the most common difference.

### Browser Shows HTTPS Required

The login page or admin console shows "HTTPS required" instead of a form. The realm's `sslRequired` setting is `external` by default, which allows plain HTTP only from localhost and private addresses. You reached Keycloak over HTTP from a public address, or a proxy terminated TLS but did not pass the original scheme in the `X-Forwarded-Proto` (or `Forwarded`) header, so Keycloak sees plain HTTP. Read the realm's setting:

```console
$ kcadm.sh get realms/demo --fields sslRequired
```

The real fix is HTTPS: serve the public URL over TLS and start Keycloak with `--hostname https://...` and `--proxy-headers`, as [Run in Production](#run-in-production) shows. Only in a lab, turn the check off for the realm that shows the error. This example uses `master`, the realm that serves the admin console. Run `kcadm.sh config credentials` with `--server http://localhost:8080` on the Keycloak host itself first, because localhost is always allowed, then:

```console
$ kcadm.sh update realms/master -s sslRequired=NONE
```

### Browser App Fails With a CORS Error

A single-page app reaches the login page, but its call to the token endpoint fails, and the browser console reports a CORS (Cross-Origin Resource Sharing) error. The browser blocks JavaScript calls to another origin unless that server allows it, and Keycloak allows only the origins listed in the client's `webOrigins`. Read what the client allows:

```console
$ kcadm.sh get clients/<client-uuid> -r demo --fields clientId,webOrigins
```

Add the app's exact origin (scheme, host and port, with no path):

```console
$ kcadm.sh update clients/<client-uuid> -r demo -s 'webOrigins=["https://app.example.org"]'
```

### Apps Reject Tokens With an Issuer Mismatch

Apps reject tokens with issuer errors, or links in emails point at an internal address. The `iss` claim must match the issuer the app expects exactly. Keycloak does not know its public URL, usually because `--hostname` or `--proxy-headers` is missing. See what Keycloak resolves:

```console
$ curl -s https://auth.example.org/realms/demo/.well-known/openid-configuration | jq -r .issuer
```

Fix the hostname and proxy options and restart:

```console
$ bin/kc.sh start --optimized --hostname https://auth.example.org --proxy-headers xforwarded --http-enabled=true
```

To see which headers and options resolved to which URLs, start once with `--hostname-debug=true` and open `/realms/master/hostname-debug`. Do not turn `--hostname-strict` off in production to make the error go away.

### Token Calls Fail Because the Client Is Rejected

Token calls fail with `invalid_client` or `unauthorized_client`. The secret is wrong or stale, or the flow is disabled on the client. Read the secret Keycloak holds and compare it with the one the app sends:

```console
$ kcadm.sh get clients/<client-uuid>/client-secret -r demo
```

Check that the flow the app uses is enabled on the client:

```console
$ kcadm.sh get clients/<client-uuid> -r demo --fields standardFlowEnabled,serviceAccountsEnabled,directAccessGrantsEnabled,publicClient
```

If the secret leaked or is unknown, generate a new one and redeploy the app with it:

```console
$ kcadm.sh create clients/<client-uuid>/client-secret -r demo
```

If a secret rotation policy keeps the previous secret for a grace period, a leaked secret still works until you remove it. Invalidate the retained rotated secret:

```console
$ kcadm.sh delete clients/<client-uuid>/client-secret/rotated -r demo
```

### Login Fails With Invalid Scopes

The login fails before the login page appears, and the event log records a `LOGIN_ERROR` whose reason reads `Invalid scopes: ...`. The client requested a scope, such as `groups`, that is not a client scope assigned to that client. List the scopes the client has:

```console
$ kcadm.sh get clients/<client-uuid>/default-client-scopes -r demo
```

Create and assign the missing scope, as [Put Groups in the Token](#put-groups-in-the-token) shows, or stop the application from requesting it.

### User Locked Out by Brute Force Protection

The user sees "Invalid username or password" with the right password, while the admin console shows the account temporarily locked. Brute force protection, when the realm enables it, locks an account after repeated failed logins and keeps reporting a wrong password while the lock lasts. Read the lock state:

```console
$ kcadm.sh get attack-detection/brute-force/users/<user-id> -r demo
```

Clear the failures and release the lock:

```console
$ kcadm.sh delete attack-detection/brute-force/users/<user-id> -r demo
```

Tuning lives on the realm: `bruteForceProtected`, `failureFactor`, `waitIncrementSeconds` and `maxFailureWaitSeconds`.

### Realm Import Skipped or Replaced a Realm

`kc.sh import` replaced a realm you meant to keep, or `--import-realm` logged that a realm was skipped. A skipped realm at startup is expected: startup import always skips existing realms.

An overwrite cannot be undone by importing again, because `kc.sh import` defaults to `--override true` and the replacement is now in the database. Stop further changes to that realm and restore the original from a verified database backup, as the [Backup and Recovery Field Manual](/docs/backup_recovery/) describes. For future offline imports that must keep existing realms, pass `--override false`:

```console
$ bin/kc.sh import --dir /tmp/export --override false
```

Check the file names too: `<realm>-realm.json`, with user files beside it. Partial exports contain no users, so importing one never restores accounts.

### Fresh Tokens Rejected as Not Yet Valid or Expired

Apps report "Token is not active" or reject tokens that were issued seconds ago. The clocks on the app host and the Keycloak host disagree. Compare them on each host:

```console
$ date -u
```

Fix time sync (chrony or ntpd) on whichever host has the wrong time. Tokens carry `iat` and `exp` in seconds, and one minute of drift breaks short-lived tokens.

### Logins Hang Under Load

Logins hang and the log shows acquisition timeouts such as "Unable to acquire JDBC Connection". The database connection pool (100 connections by default) is exhausted, or the database is slow. Check the readiness probe, which includes the database check when metrics are enabled at build time:

```console
$ curl -s http://127.0.0.1:9000/health/ready
```

Raise the cap and restart:

```console
$ bin/kc.sh start --optimized --db-pool-max-size=200
```

If the pool refills and drains again, the database itself is slow; look at the database before raising the cap further.

### Keycloak Pod Never Becomes Ready After the Operator Deploys It

The Operator created the StatefulSet (the Kubernetes object that runs the Keycloak pods), but `kubectl get keycloak` keeps reporting the instance is not ready. Likely causes, in order: the database Secret's keys do not match what the CR names, the database host is unreachable from the cluster, or the TLS Secret named in `spec.http.tlsSecret` does not exist. Read the CR's own status conditions first; the Operator writes the reason there instead of only in pod logs:

```console
$ kubectl get keycloak keycloak -n keycloak -o jsonpath='{.status.conditions}'
```

Then read the pod's log for the database or certificate error it names:

```console
$ kubectl logs -n keycloak -l app.kubernetes.io/managed-by=keycloak-operator --tail=100
```

Fix the Secret, the database network path, or the TLS Secret. The Operator then tries again without further action from you.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Operator (Helm) | `helm install keycloak-operator oci://quay.io/keycloak/keycloak-operator-helm --version 26.8.2 -n keycloak-operator --create-namespace` |
| Install the Operator (manifests; create namespace `keycloak` first) | `kubectl apply -k 'github.com/keycloak/keycloak-k8s-resources/kubernetes?ref=26.8.2'` |
| Apply the server CR | `kubectl apply -f keycloak.yaml` |
| Watch the Operator bring the instance up | `kubectl get keycloak keycloak -n keycloak -w` |
| Start the Compose lab | `docker compose up -d` |
| Development server | `bin/kc.sh start-dev` |
| Write build options into the server | `bin/kc.sh build --db=postgres --health-enabled=true --metrics-enabled=true` |
| Production start | `bin/kc.sh start --optimized --hostname https://auth.example.org --proxy-headers xforwarded` |
| Effective configuration | `bin/kc.sh show-config` |
| Readiness | `curl -s http://127.0.0.1:9000/health/ready` |
| Log in with kcadm.sh | `kcadm.sh config credentials --server <url> --realm master --user admin` |
| Export a realm (server stopped) | `bin/kc.sh export --dir <dir> --realm demo` |
| Import without overwrite | `bin/kc.sh import --dir <dir> --override false` |
| Find a client's id | `kcadm.sh get clients -r demo -q clientId=<client-id> --fields id` |
| Read a client secret | `kcadm.sh get clients/<client-uuid>/client-secret -r demo` |
| Temporary password | `kcadm.sh set-password -r demo --username <user> --new-password '<password>' --temporary` |
| Grant a realm role | `kcadm.sh add-roles -r demo --uusername <user> --rolename <role>` |
| Find a user's id | `kcadm.sh get users -r demo -q username=<user>` |
| Log a user out everywhere | `kcadm.sh create users/<user-id>/logout -r demo` |
| Release a brute force lock | `kcadm.sh delete attack-detection/brute-force/users/<user-id> -r demo` |
| Failed logins | `kcadm.sh get events -r demo -q type=LOGIN_ERROR` |
| Issuer string | `curl -s <issuer>/.well-known/openid-configuration \| jq -r .issuer` |
| Allow a browser origin | `kcadm.sh update clients/<client-uuid> -r demo -s 'webOrigins=["<origin>"]'` |
| Recovery admin (nodes stopped) | `bin/kc.sh bootstrap-admin user` plus the server's `--db` options |
| CR status | `kubectl get keycloak <name> -n <namespace> -o jsonpath='{.status.conditions}'` |

| Term | One-Line Meaning |
| --- | --- |
| Issuer | The IdP's URL; the exact `iss` value every client checks. |
| Client | An application registered with the issuer, with a client ID and, if confidential, a secret. |
| Scope | A name the client requests, such as `openid`, `email` or `groups`. |
| Access token | Sent to APIs; short-lived. |
| ID token | Read by the client only; says who signed in. |
| Refresh token | Sent back to the issuer only; renews access. |
| SSO session | The server-side login that lets one sign-in reach every client in the realm. |

## Sources

- [Keycloak Operator installation](https://www.keycloak.org/operator/installation): the kustomize manifests, the cluster-wide overlay, and the official OCI Helm chart for the Operator.
- [`keycloak-operator-helm` on Quay](https://quay.io/repository/keycloak/keycloak-operator-helm): the official Operator chart's tags and digests.
- [Basic Keycloak deployment](https://www.keycloak.org/operator/basic-deployment): the `Keycloak` custom resource fields this manual's `keycloak.yaml` uses.
- [`codecentric/keycloakx` on Artifact Hub](https://artifacthub.io/packages/helm/codecentric/keycloakx): the community chart for deploying the Keycloak application directly, without the Operator.
- [Running Keycloak in a container](https://www.keycloak.org/server/containers): the image's dropped `curl` and `wget`, and the Bash TCP socket healthcheck pattern this manual's Compose file uses.
- [Keycloak server configuration](https://www.keycloak.org/server/configuration) and [all configuration options](https://www.keycloak.org/server/all-config): build and runtime options, `KC_` variables, defaults for `db-pool-max-size`, `hostname-strict` and the management port.
- [Configuring the hostname](https://www.keycloak.org/server/hostname): `--hostname`, `--proxy-headers`, `--hostname-strict` and the hostname debug page.
- [Health checks](https://www.keycloak.org/observability/health): `/health/ready`, `/health/live`, port 9000 and the database check's dependency on metrics.
- [Importing and exporting realms](https://www.keycloak.org/server/importExport): offline export and import, `--users`, `--override`, file naming and `--import-realm`.
- [Admin bootstrap and recovery](https://www.keycloak.org/server/bootstrap-admin-recovery): bootstrap variables, `bootstrap-admin user` and `service`, and the stopped-nodes requirement.
- [Server administration guide](https://www.keycloak.org/docs/latest/server_admin/): the Admin CLI chapter, events, sessions, brute force detection, the realm SSL modes and client Web Origins.
- [Admin REST API](https://www.keycloak.org/docs-api/latest/rest-api/): every endpoint `kcadm.sh` calls.
- [Keycloak release notes](https://www.keycloak.org/docs/latest/release_notes/index.html) and [GitHub releases](https://github.com/keycloak/keycloak/releases): 26.8.2, OpenJDK 25 support, `KCRAW_` and zero-downtime patch updates in 26.6.0.
- [Running Keycloak in a container](https://www.keycloak.org/getting-started/getting-started-docker): the official `docker run` quick start this manual's Compose file builds on.
- [Keycloak OIDC endpoints](https://www.keycloak.org/securing-apps/oidc-layers): endpoint paths under `/realms/<realm>/protocol/openid-connect`.
- [RFC 6749](https://www.rfc-editor.org/rfc/rfc6749), [RFC 7636](https://www.rfc-editor.org/rfc/rfc7636) and [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700): OAuth 2.0 roles and grants, PKCE, and the current security rules for flows and redirect matching.
- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html) and [Discovery 1.0](https://openid.net/specs/openid-connect-discovery-1_0.html): ID token claims, validation rules and the discovery document.
