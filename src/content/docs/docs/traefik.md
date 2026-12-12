---
title: "Traefik Field Manual"
description: "Run Traefik Proxy v3: install and routing configuration, the file, Docker and Kubernetes providers, certificates and ACME, mutual TLS, backend TLS, upgrades and the failures you meet most."
sidebar:
  label: "Traefik"
  order: 24
---

Download the [Traefik PDF](/field-manuals/traefik.pdf) for offline use, the [EPUB](/field-manuals/epub/traefik.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#traefik-field-manual).

## About This Manual

This manual covers Traefik Proxy, the open source edition, as a reverse proxy: how its configuration is split, routing with the file provider, route discovery from Docker and Kubernetes, certificates and ACME, mutual TLS, backend TLS, health checks and timeouts, the dashboard, logs, upgrades and the failures you meet most. It leaves out certificate fundamentals (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)), client certificate design (see the [mTLS and X.509 Field Manual](/docs/mtls_x509/)), login in front of an application (see the [oauth2-proxy Field Manual](/docs/oauth2_proxy/)), TCP and UDP routing, plugins, and the commercial Traefik Hub and Enterprise products. You need a Linux host with `curl`, a test HTTP backend, and for the provider sections a working [Docker](/docs/docker/) or [Kubernetes](/docs/kubernetes/) setup.

It was written against **Traefik Proxy v3.8** (3.8.1, released 2026-12-07). Options, defaults and migration notes were checked against the v3.8 documentation and the GitHub releases on 2026-12-12, and the file-provider configuration was run on a Traefik v3.2 container. [Deploy Traefik](#deploy-traefik) pins the same `traefik:v3.8.1` image in its manifest and Compose examples, and uses the official `traefik/traefik` chart at version 43.2.0, which installs v3.8.1 by default, for the Helm option. The `$` is the shell prompt; do not type it. Example names use `example.internal` and addresses come from the documentation range `192.0.2.0/24`.

## What It Is

Traefik is a reverse proxy that builds its routes from the systems your services already run on. Instead of editing a proxy file each time a service appears, you attach labels to a container or create a Kubernetes resource, and Traefik reads them through a **provider**, a connector that watches one source of routing information (a directory of files, the Docker API, the Kubernetes API). When the source changes, Traefik updates its routes without a restart.

Every request passes through four kinds of objects:

| Object | Question It Answers |
| --- | --- |
| Entry point | Which address and port accept the connection? |
| Router | Which rule, such as a host name and path, selects this request? |
| Middleware | What changes or checks happen on the way, such as stripping a path prefix or asking an authentication service? |
| Service | Which backend servers receive the request, and how is the load spread? |

Here is what happens when a client requests `https://app.example.internal/api/orders`:

1. The `websecure` entry point accepts the connection on port 443 and completes TLS with the certificate for that name.
2. Traefik compares the request with every router attached to that entry point. The router whose rule is ``Host(`app.example.internal`) && PathPrefix(`/api/`)`` matches.
3. The router's middlewares run in order; here one strips `/api` from the path.
4. The router's service picks a healthy server and forwards the request.
5. The response returns to the client, and Traefik writes an access log record that names the router and service.

Objects carry their provider's name after an `@`: `field-app@file` and `field-app@docker` are different routers. Use the qualified name when one provider refers to an object from another.

## Install and Choose a Version

Recent minor versions arrive about every six months, and since v3.6 each minor version is supported for six months from its release. As of this check, v3.8 (released 2026-11-23) has active support, v3.7 receives only security fixes, and v3.6 is out of support. The [releases page](https://doc.traefik.io/traefik/deprecation/releases/) lists the current state. Traefik v2 configurations still circulate; rule syntax, providers and several options changed in v3, so follow the v2-to-v3 migration guide rather than copying v2 examples.

Traefik ships as one static binary on the [GitHub releases page](https://github.com/traefik/traefik/releases) and as the official container image, pinned by tag (`traefik:v3.8.1`). Pin an exact version so an image pull never upgrades you by surprise.

Show the version of an installed binary:

```console
$ traefik version
```

## Separate Install Configuration From Routing Configuration

Traefik reads two kinds of configuration, and confusing them is the most common source of "my change did nothing". The documentation calls them **install configuration** and **routing configuration**; older material calls them static and dynamic configuration.

- **Install configuration** is read once at startup: entry points, providers, logging, the API and dashboard, and ACME certificate resolvers. Changing it requires a restart.
- **Routing configuration** comes from providers and changes while Traefik runs: routers, middlewares, services, servers transports, TLS options and certificates.

Install configuration can come from a file, command-line flags or environment variables. These sources are mutually exclusive: Traefik reads the first one it finds and ignores the others, so an option set in the wrong place silently does nothing.

## Start With a File-Provider Lab

The file provider reads routing configuration from files you write, which makes it the clearest way to learn the objects before a discovery provider generates them for you. This lab binds Traefik only to loopback and routes to a test backend that you start separately on `127.0.0.1:9000`.

Create the lab directories:

```console
$ mkdir -p /tmp/traefik-field/dynamic
```

Save the install configuration as `/tmp/traefik-field/traefik.yaml`:

```yaml
entryPoints:
  web:
    address: "127.0.0.1:8080"
providers:
  file:
    directory: /tmp/traefik-field/dynamic
    watch: true
log:
  level: INFO
accessLog:
  format: json
```

Save the routing configuration as `/tmp/traefik-field/dynamic/app.yaml`:

```yaml
http:
  routers:
    field-app:
      entryPoints:
        - web
      rule: Host(`app.example.internal`)
      service: field-app
  services:
    field-app:
      loadBalancer:
        servers:
          - url: http://127.0.0.1:9000
```

The next command fails if port 8080 is already in use. Run Traefik in its own terminal:

```console
$ traefik --configFile=/tmp/traefik-field/traefik.yaml
```

Send a request with the routed host name, without changing DNS:

```console
$ curl --show-error --resolve app.example.internal:8080:127.0.0.1 http://app.example.internal:8080/
```

The response comes from your backend, and the access log record shows `"RouterName":"field-app@file"`. Request another host name and confirm a 404: no router matches, so Traefik answers itself. A test with the wrong Host header tests no router at all. Stop Traefik with Ctrl-C.

## Publish File Updates as Complete Changes

The file provider watches its directory (`watch` defaults to true) and applies a change as soon as a file is saved. That makes a half-edited file live too. Write the complete new file elsewhere and move it into the directory in one step.

In a container, mount the directory, not a single file. Many editors save by writing a new file and renaming it over the old one, and a single-file bind mount keeps pointing at the old file, so Traefik never sees the change.

After every change, read the Traefik log for provider errors and send a fresh request. Traefik logs an error for a file it cannot parse, and the routes you expected do not appear. To roll back, restore the last known-good file and repeat the same requests.

## Deploy Traefik

The lab above ran Traefik from a binary with `--configFile`. This section covers running it as
the long-lived process it is in practice: with the project's own Helm chart, with plain
manifests, or with Docker Compose. All three apply.

### On Kubernetes With Helm

Choose Helm when Traefik is your Ingress controller or Gateway API implementation for the
whole cluster, which is the common case. The project publishes the official chart,
[`traefik/traefik` on Artifact Hub](https://artifacthub.io/packages/helm/traefik/traefik).
Chart v43.2.0 installs Traefik Proxy v3.8.1 by default, the version this manual covers.

Add the chart repository:

```console
$ helm repo add traefik https://traefik.github.io/charts
```

Update it:

```console
$ helm repo update traefik
```

Save a `values.yaml` with the settings you change. The dashboard stays off by default, as
[Keep the Dashboard Private](#keep-the-dashboard-private) recommends:

```yaml
# values.yaml
image:
  tag: "v3.8.1"             # pins the version this manual covers; the chart's own default tracks it
deployment:
  replicas: 2
ingressRoute:
  dashboard:
    enabled: false
providers:
  kubernetesIngress:
    enabled: true
  kubernetesCRD:
    enabled: true
```

Install it, pinned to the chart version you rendered, into a named namespace:

```console
$ helm install field-traefik traefik/traefik --version 43.2.0 --namespace field-edge --create-namespace -f values.yaml
```

Confirm the pods are running:

```console
$ kubectl -n field-edge get pods -l app.kubernetes.io/instance=field-traefik
```

Check the built-in health endpoint through a port-forward:

```console
$ kubectl -n field-edge port-forward svc/field-traefik 9000:9000
```

### On Kubernetes With Manifests

Manifests suit a small, fixed install configuration you want to read as one file, with routing
configuration still coming from Kubernetes Ingress or CRD resources that Traefik discovers.
Save this as `traefik-manifests.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: field-edge
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: field-traefik-install
  namespace: field-edge
data:
  traefik.yaml: |
    entryPoints:
      web:
        address: ":8000"
      traefik:
        address: ":8080"
    ping: {}
    providers:
      kubernetesIngress: {}
    log:
      level: INFO
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: field-traefik
  namespace: field-edge
spec:
  replicas: 2
  selector:
    matchLabels:
      app: field-traefik
  template:
    metadata:
      labels:
        app: field-traefik
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 65532
        runAsGroup: 65532
      containers:
        - name: traefik
          image: traefik:v3.8.1
          args:
            - --configFile=/etc/traefik/traefik.yaml
          ports:
            - containerPort: 8000
            - containerPort: 8080
          resources:
            requests:
              cpu: 100m
              memory: 64Mi
          readinessProbe:
            httpGet:
              path: /ping
              port: 8080
          livenessProbe:
            httpGet:
              path: /ping
              port: 8080
          volumeMounts:
            - name: install-config
              mountPath: /etc/traefik
              readOnly: true
      volumes:
        - name: install-config
          configMap:
            name: field-traefik-install
---
apiVersion: v1
kind: Service
metadata:
  name: field-traefik
  namespace: field-edge
spec:
  selector:
    app: field-traefik
  ports:
    - port: 80
      targetPort: 8000
```

The `ping` entry point is what the probes and the `traefik healthcheck` command use; it is off
until you add it to install configuration. Apply the manifest:

```console
$ kubectl apply -f traefik-manifests.yaml
```

Confirm the pods are running:

```console
$ kubectl -n field-edge get pods
```

### With Docker Compose

Compose suits a single host fronting containers on the same Docker network, usually with
[Docker discovery](#use-docker-discovery-with-explicit-exposure) added once this is running.
Install configuration and routing configuration live in separate named volumes:

```yaml
services:
  traefik:
    image: traefik:v3.8.1
    restart: unless-stopped
    ports:
      - "8000:8000"
    volumes:
      - field_traefik_install:/etc/traefik:ro
      - field_traefik_dynamic:/etc/traefik/dynamic:ro
    command:
      - --configFile=/etc/traefik/traefik.yaml
    healthcheck:
      test: ["CMD", "traefik", "healthcheck", "--ping"]
      interval: 30s
      timeout: 3s
      retries: 3

volumes:
  field_traefik_install:
  field_traefik_dynamic:
```

Copy a `traefik.yaml` with the `ping` entry point enabled, like the one in the manifests
example, into the `field_traefik_install` volume, then start the service:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Prove it answers:

```console
$ curl --resolve app.example.internal:8000:127.0.0.1 http://app.example.internal:8000/
```

Each of these is a lab starting point. For production, supply certificates or an ACME resolver
as shown in [Plan ACME as a Stateful Dependency](#plan-acme-as-a-stateful-dependency), keep the
ACME storage file and any backend credentials off the image as [the Secrets
manual](/docs/secrets/) describes, and run more than the single replica the Compose example
starts.

## Match Hosts and Paths Deliberately

A router rule selects traffic; it does not authorize it. The application, or an authentication middleware in front of it, decides what a caller may do.

This rule selects one host and a path prefix:

```yaml
rule: Host(`app.example.internal`) && PathPrefix(`/api/`)
```

When several rules match, Traefik uses the router with the highest priority, which by default is the length of the rule text, so longer rules win. Set an explicit `priority` when that heuristic picks the wrong router. Since v3.7, ``Host(`*.example.internal`)`` matches any direct subdomain, and since v3.8 ``Host(`**.example.internal`)`` also matches nested subdomains.

Path rewriting is a middleware. Before you strip a prefix, check whether the backend builds redirects, links or cookie paths that assume the public prefix. A strip-prefix middleware goes under `http.middlewares`:

```yaml
field-strip:
  stripPrefix:
    prefixes:
      - /api
```

Attach it to the router with `middlewares: [field-strip]` and confirm the path in the backend's log. Since v3.7.3, StripPrefix rejects with 400 a request whose stripped path contains `.` or `..` segments, so `/api/../admin` cannot reach `/admin`.

## Compose Middleware in an Intentional Order

Middlewares run in the order the router lists them, and each does one job: redirecting, authenticating, rewriting headers, retrying. An HTTPS redirect does not authenticate anyone, a security-header middleware does not validate a session, and a retry can repeat work the backend already did. Give each middleware its own name so changes are easy to review, and test both accepted and refused requests after you change a chain.

### Treat Forward Authentication as a Trust Boundary

The ForwardAuth middleware sends each request's details to an authentication service and forwards the request only if that service answers with a 2xx status. The [oauth2-proxy Field Manual](/docs/oauth2_proxy/) shows a complete setup. Copy only the identity headers the backend needs with `authResponseHeaders`, which replaces any value the client sent under those names, and keep the backend unreachable except through Traefik.

Traefik discards `X-Forwarded-*` headers from clients it does not trust. To accept them from a proxy in front of Traefik, list that proxy in the entry point's `forwardedHeaders.trustedIPs`. Do not set `forwardedHeaders.insecure` to fix a redirect loop; it lets any client choose its own address and scheme. The ForwardAuth `trustForwardHeader` option is deprecated since v3.6.14; configure trust on the entry point and set `trustForwardHeader: true` on the middleware. Traefik passes the RFC 7239 `Forwarded` header through unchanged, so remove it with a headers middleware if your backend reads it.

## Use Docker Discovery With Explicit Exposure

The Docker provider reads container labels and builds routes for them. It needs the Docker API, and access to the Docker API is root-equivalent on the host even when the socket is mounted read-only, because the API can start privileged containers. Restrict that access, for example with a socket proxy that allows only read calls.

Turn off automatic exposure in the install configuration, so only labeled containers get routes:

```yaml
providers:
  docker:
    exposedByDefault: false
    network: field-proxy
```

Merge this into your existing `providers` block; a second `providers` key replaces the first. The `field-proxy` network must exist and include both Traefik and the application.

Label the application container:

```yaml
labels:
  - traefik.enable=true
  - traefik.http.routers.field-app.rule=Host(`app.example.internal`)
  - traefik.http.routers.field-app.entrypoints=web
  - traefik.http.services.field-app.loadbalancer.server.port=9000
  - traefik.docker.network=field-proxy
```

Port 9000 is the port the process listens on inside the container, not a published host port. A process bound to the container's own loopback is unreachable from Traefik; it must listen on the container's network interface.

Show which containers share the proxy network:

```console
$ docker network inspect field-proxy
```

Never put secrets in labels. Anyone who can inspect the container, read the Traefik API or see a backup can read them.

## Discover Kubernetes Services Carefully

In Kubernetes, Traefik can read three kinds of resources, each through its own provider: standard Ingress objects, Traefik's own custom resources (`IngressRoute`, `Middleware` and others), and the Gateway API. Since v3.6.2 a fourth, generally available provider reads Ingress objects written for the retired `ingress-nginx` controller, including its annotations, to ease migration. Each provider needs its CRDs and RBAC rules at the version your Traefik release expects, and minor releases regularly require updated CRDs; v3.8 requires Gateway API v1.7.0.

List the resource types the cluster serves before you write a route:

```console
$ kubectl api-resources
```

List the ingress classes:

```console
$ kubectl get ingressclass
```

Validate a new object against the API server without creating it:

```console
$ kubectl apply --dry-run=server -f <route.yaml>
```

When a route exists but returns a gateway error, check the backend Service's endpoints before you touch the entry point:

```console
$ kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service>
```

An empty list means no ready pods match the Service selector; certificates and routes are not the problem.

## Supply Certificates From Files

When certificates come from your own CA, or a site cannot reach a public ACME server, you hand Traefik the files. Issuing and checking those files is covered in the [TLS and Certificates Field Manual](/docs/tls_certificates/); monitor their expiry yourself, because Traefik will not renew them.

Add a TLS entry point to the install configuration:

```yaml
entryPoints:
  websecure:
    address: ":443"
```

List the certificate in routing configuration, at the top level of a file-provider file:

```yaml
tls:
  certificates:
    - certFile: /certs/app-chain.pem
      keyFile: /certs/app.key
```

On the router, select the entry point and turn on TLS:

```yaml
entryPoints:
  - websecure
tls: {}
```

The top-level `tls.certificates` list is the certificate store; the router's `tls` field only says this router serves TLS. Traefik picks the certificate whose names match the SNI the client sends.

Test a new connection with the expected name and your CA:

```console
$ curl --fail --show-error --cacert lab-root.pem https://app.example.internal/
```

If Traefik presents its self-signed `TRAEFIK DEFAULT CERT`, no loaded certificate matched the name. Check the SNI, the names in the certificate, whether the files are visible inside the container and the provider log.

## Plan ACME as a Stateful Dependency

An **ACME certificate resolver** makes Traefik request and renew certificates from an ACME CA such as Let's Encrypt by itself. It is configured in the install configuration and needs the CA reachable plus one challenge path: HTTP-01 (port 80 reachable from the CA), TLS-ALPN-01 (port 443 reachable) or DNS-01 (an API credential for your DNS provider, and the only way to get wildcard certificates).

The resolver stores its account key and certificates in a JSON file (`storage`). Keep it on persistent storage with mode 600 and back it up; losing it means reissuing every certificate, and a fast reissue can hit the CA's rate limits. Traefik Proxy cannot share ACME duties between several instances, because there is no way to make the CA's challenge reach the instance that asked. For several replicas, issue certificates with [cert-manager](/docs/cert_manager/) and let Traefik read them.

Use the CA's staging directory (`caServer`) while you set up, and alert on renewal errors well before expiry. For a private ACME CA, clients must already trust that CA; a certificate it issues is not trusted by browsers, pods or command-line tools until you distribute the root.

## Require Mutual TLS

Mutual TLS makes the client prove possession of a private key whose certificate chains to a CA you trust. Choosing that CA, the certificate fields and rotation belongs to the [mTLS and X.509 Field Manual](/docs/mtls_x509/). In Traefik, a **TLS option** in routing configuration requests and verifies the client certificate:

```yaml
tls:
  options:
    field-client-auth:
      minVersion: VersionTLS12
      clientAuth:
        caFiles:
          - /certs/client-ca.pem
        clientAuthType: RequireAndVerifyClientCert
```

Reference it from the router:

```yaml
tls:
  options: field-client-auth@file
```

TLS options apply during the handshake, before Traefik reads the path, so they attach to a host name, not a router. If two routers on the same entry point serve the same host with different TLS options, Traefik logs a conflict and falls back to the `default` TLS options, which silently drops the client certificate requirement. Set `core.strictTLSOptions: true` in the install configuration (available since v3.7.11) so a conflict disables the routers instead, and give every router for a host the same TLS options.

Test a valid client, no certificate, an expired certificate and one from an unrelated CA. Only the first may succeed.

## Verify Backend TLS Separately

The connection from Traefik to an HTTPS backend has its own certificate check. A **servers transport** holds the CA bundle and the name to verify.

Define it under `http` in routing configuration:

```yaml
serversTransports:
  field-backend:
    serverName: backend.example.internal
    rootCAs:
      - /certs/backend-ca.pem
```

Select it from the service:

```yaml
loadBalancer:
  serversTransport: field-backend
  servers:
    - url: https://192.0.2.20:8443
```

Reference it as `field-backend@file` from another provider. Leave `insecureSkipVerify` off: it makes a broken trust setup look healthy and accepts any backend. Since v3.8.0, `peerCertSANs` checks that the backend certificate carries specific DNS or URI names, such as a SPIFFE ID, and replaces the deprecated `peerCertURI`. Since v3.8.1, an unreadable `rootCAs` file makes the transport reject every backend instead of being skipped.

## Bound Health Checks and Timeouts

Health checks remove failing servers from a service. Point them at a cheap readiness endpoint, not an end-to-end transaction; the [HAProxy Field Manual](/docs/haproxy/#make-health-checks-answer-the-right-question) explains why.

Add a check under the service's `loadBalancer`:

```yaml
healthCheck:
  path: /healthz
  interval: 10s
  timeout: 3s
```

The defaults are a check every 30 seconds with a 5-second timeout, and any 2xx or 3xx status counts as healthy. `path` must be relative. If the endpoint requires a login or a specific Host header, every server fails the check and the service has no servers.

Timeouts live in two places. The entry point's `transport.respondingTimeouts` bound the client side: `readTimeout` (default 60 seconds) covers reading the entire request, body included, `writeTimeout` (default none) covers writing the response, and `idleTimeout` (default 180 seconds) closes idle keep-alive connections. A servers transport's `forwardingTimeouts` bound the backend side. Since v3.8.0 a router can override the entry point values with its own `respondingTimeouts`. Size them for your largest legitimate upload and your streams' heartbeat interval, not with arbitrarily large values.

## Keep the Dashboard Private

The dashboard and its API show every router, service and middleware, which maps your platform for anyone who can reach them. `api.insecure: true` publishes both on a dedicated `traefik` entry point (port 8080) with no authentication; use it only on a disposable lab.

For a real deployment, set `api.dashboard: true` in install configuration and route to the internal service `api@internal` through a router whose rule covers both paths, such as ``Host(`traefik.example.internal`) && (PathPrefix(`/api`) || PathPrefix(`/dashboard`))``, with an authentication middleware and an entry point only the management network reaches. Test that a request from outside that network is refused.

A router listed in the dashboard proves Traefik loaded it, not that traffic reaches the backend. Keep an application request in every check.

## Make Logs Useful Without Leaking Credentials

Access logs record the router, service, status from the backend, status sent to the client and duration of each request. By default the access log drops request headers (`accessLog.fields.headers.defaultMode: drop`); if you keep any, set `Authorization` and `Cookie` to `drop` or `redact`. Debug logging shows far more, so turn it on for a short window only.

Show recent messages for a package-managed service:

```console
$ sudo journalctl -u traefik -n 100 --no-pager
```

Show recent messages for a Compose service named `traefik`:

```console
$ docker compose logs --tail 100 traefik
```

Match one request's access log record with provider errors logged at the same time. Raising log verbosity across a busy fleet can fill disks and start a second incident.

## Upgrade the Controller and Configuration Together

Read the migration notes for every version between yours and the target, patch releases included. The v3 migration guide lists each change by version; for example, v3.6.4 began rejecting encoded characters such as `%2F` in paths by default, v3.6.7 reverted that default to allow them, and v3.8.0 requires new Gateway API CRDs. Rule syntax options from v2 (`core.defaultRuleSyntax` and the router `ruleSyntax` option) are deprecated and disappear in the next major version.

Keep the previous binary or image, install configuration, routing configuration, ACME storage file and CRD versions together as one rollback set. Upgrade one instance first and run normal requests plus refused ones. File-provider changes apply live; install-configuration changes need a restart, so plan the restart and the spare capacity to cover it.

## When It Breaks

Decide which object failed from what you observe, then fix that object. The access log record names the router and service, or shows that none matched.

### 404 Page Not Found From Traefik

No router matched. Check that the request arrives on the router's entry point, that the Host header and path fit the rule, and that the provider loaded the router without errors in the log. A rejected file, a missing `traefik.enable=true` label or a router referencing a middleware that does not exist all remove the router.

### 502 Bad Gateway

Traefik could not reach the server or the TLS handshake to it failed. Check the service URL and port, whether Traefik and the container share a network, and for HTTPS backends the servers transport's CA and server name.

### 503 Service Unavailable

The service has no healthy servers. Check the health check endpoint, path and host, and in Kubernetes the Service's EndpointSlices.

### Browser Shows TRAEFIK DEFAULT CERT

No loaded certificate matches the requested name. Check the SNI the client sends, the names in your certificate, file visibility inside the container and, for ACME, the resolver's errors in the log.

### Client Certificate No Longer Required

Two routers serve the same host with different TLS options, and Traefik fell back to the defaults. Search the log for the TLS options conflict, align the routers' options and set `core.strictTLSOptions: true`.

### Redirect Loop After Adding HTTPS

The backend sees plain HTTP and redirects to HTTPS again. Check the `X-Forwarded-Proto` the backend receives, the trusted IPs on the entry point if another proxy sits in front, and the application's configured public URL.

### Large Uploads Fail After 60 Seconds

The entry point's `readTimeout`, 60 seconds by default, covers the whole request body. Raise it on that entry point, or on the upload router with `respondingTimeouts` on v3.8.

### Requests With Encoded Slashes Return 400

The entry point rejects encoded characters in the path, either because you set an `encodedCharacters` option to false or because you run v3.6.4 to v3.6.6, which rejected them by default. Allow only the characters your application needs.

### File Change Has No Effect

Traefik never saw the new file, or rejected it. Check that the directory, not a single file, is mounted, and read the log for a parse error. Changes to install configuration need a restart.

### Dashboard Works but the Application Fails

The dashboard shows loaded configuration, not traffic. Send a request to the application and follow its access log record to the router and service.

### The Healthcheck or Probe Fails on a Fresh Deployment

Symptom: `docker compose ps` shows the container unhealthy, or the Kubernetes readiness probe
never passes, even though `docker compose logs traefik` shows no errors. Cause: the `ping`
entry point is off by default in install configuration; `traefik healthcheck --ping` and an
HTTP probe against `/ping` both fail with a connection error until you add it. Confirm it is
missing:

```console
$ docker compose exec traefik traefik healthcheck --ping
```

Add `ping: {}` to the install configuration, as [Deploy Traefik](#deploy-traefik) shows, and
restart, since install configuration needs a restart to take effect.

## Choosing nginx, HAProxy or Traefik

All three proxies terminate TLS, route by host and path, balance across backends and check backend health, so the choice is rarely about a missing feature. Choose by where your routes come from and what else the proxy must do. nginx suits a host that also serves static files, caches responses or carries many hand-written virtual hosts; see the [nginx Field Manual](/docs/nginx/). HAProxy suits a dedicated load balancer: TCP and HTTP balancing with detailed health checks, connection queues, stick-table rate limits and a runtime API that drains or adds servers without a reload; see the [HAProxy Field Manual](/docs/haproxy/). Traefik suits platforms where services appear and disappear, because it builds routes from container labels or Kubernetes resources and can obtain ACME certificates itself; the price is that routing lives in labels, custom resources and provider state rather than in one file you read top to bottom. If your team already runs one of them well, staying with it usually beats switching for a single feature.

## Quick Reference

| Task | Command |
| --- | --- |
| Version | `traefik version` |
| All install options | `traefik --help` |
| Run with a configuration file | `traefik --configFile=<file>` |
| Probe a route | `curl --resolve app.example.internal:8080:127.0.0.1 http://app.example.internal:8080/` |
| Shared Docker network | `docker network inspect <network>` |
| Kubernetes resource types | `kubectl api-resources` |
| Ingress classes | `kubectl get ingressclass` |
| Service logs | `sudo journalctl -u traefik -n 100 --no-pager` |
| Deploy with the official Helm chart | `helm install field-traefik traefik/traefik --version 43.2.0 -n field-edge --create-namespace -f values.yaml` |
| Deploy with plain manifests | `kubectl apply -f traefik-manifests.yaml` |
| Deploy with Compose | `docker compose up -d` |
| Ping health endpoint | `traefik healthcheck --ping` |

| Setting | Default | Where |
| --- | --- | --- |
| `providers.file.watch` | true | Install |
| `providers.docker.exposedByDefault` | true | Install |
| `respondingTimeouts.readTimeout` | 60s, whole request | Entry point |
| `respondingTimeouts.idleTimeout` | 180s | Entry point |
| `healthCheck.interval` / `timeout` | 30s / 5s | Service |
| `core.strictTLSOptions` | false | Install |
| Router priority | Length of the rule | Router |

## Sources

- [Traefik releases](https://github.com/traefik/traefik/releases) and [release support policy](https://doc.traefik.io/traefik/deprecation/releases/): versions, dates and support windows.
- [`traefik/traefik` Helm chart](https://artifacthub.io/packages/helm/traefik/traefik): the official chart, its default Traefik Proxy version and install configuration values.
- [v3 migration notes](https://doc.traefik.io/traefik/v3.8/migrate/v3/): per-version changes, including `strictTLSOptions`, `trustForwardHeader`, StripPrefix, encoded characters and `peerCertSANs`.
- [File provider](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/providers/others/file/) and [Docker provider](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/providers/docker/): `directory`, `watch`, `exposedByDefault` and `network`.
- [Routers](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/routing/router/) and [rules and priority](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/routing/rules-and-priority/): matchers and default priority.
- [Services](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/load-balancing/service/) and [servers transport](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/load-balancing/serverstransport/): health check fields and defaults, backend TLS.
- [TLS options](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/tls/tls-options/) and [TLS certificates](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/tls/tls-certificates/): client authentication, option conflicts and the certificate store.
- [Entry points](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/entrypoints/): timeouts and forwarded-header trust.
- [ACME resolver](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/tls/certificate-resolvers/acme/): challenges, storage and the multiple-instance limitation.
- [API and dashboard](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/api-dashboard/) and [ForwardAuth](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/middlewares/forwardauth/): exposing the dashboard and authentication middleware options.
