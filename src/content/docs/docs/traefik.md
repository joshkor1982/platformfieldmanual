---
title: "Traefik Field Manual"
description: "Run Traefik Proxy v3: install and routing configuration, the file, Docker and Kubernetes providers, certificates and ACME, mutual TLS, backend TLS, upgrades and the failures you meet most."
sidebar:
  label: "Traefik"
  order: 33
---

Download the [Traefik PDF](/field-manuals/traefik.pdf) for offline use, the [EPUB](/field-manuals/epub/traefik.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#traefik-field-manual).

## About This Manual

This manual covers Traefik Proxy, the open source edition, as an HTTP reverse proxy, from first route to production operation; TCP and UDP routing, plugins and the commercial products are out of scope. You need a Linux host with `curl`, a test HTTP backend, and for the provider sections a working [Docker](/docs/docker/) or [Kubernetes](/docs/kubernetes/) setup.

- New to Traefik: read [Purpose and Scope](#purpose-and-scope) and run the [file-provider lab](#start-with-a-file-provider-lab).
- Installing it: go to [Deploy Traefik](#deploy-traefik).
- A request fails: go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Options, defaults and migration notes were checked on 2026-12-12 against the v3.8 documentation, the Helm chart source and the GitHub releases. The manual is written against **Traefik Proxy v3.8** (3.8.1, released 2026-12-07). [Deploy Traefik](#deploy-traefik) pins the same `traefik:v3.8.1` image in its manifest and Compose examples, and uses the official `traefik/traefik` chart at version 43.2.0, which installs v3.8.1 by default, for the Helm option. The `$` is the shell prompt; do not type it. Example names use `example.internal` and addresses come from the documentation range `192.0.2.0/24`.

## Purpose and Scope

Traefik is a reverse proxy: it accepts requests from clients and forwards each one to the backend server that should answer it. Traefik builds its routes from the systems your services already run on. Instead of editing a proxy file each time a service appears, you attach labels to a container or create a Kubernetes resource, and Traefik reads them through a **provider**, a connector that watches one source of routing information (a directory of files, the Docker API, the Kubernetes API). When the source changes, Traefik updates its routes without a restart.

Every request passes through four kinds of objects:

| Object | Question It Answers |
| --- | --- |
| Entry point | Which address and port accept the connection? |
| Router | Which rule, such as a host name and path, selects this request? |
| Middleware | What changes or checks happen on the way, such as stripping a path prefix or asking an authentication service? |
| Service | Which backend servers receive the request, and how is the load spread? |

Here is what happens when a client requests `https://app.example.internal/api/orders`:

1. The `websecure` entry point accepts the connection on port 443 and completes TLS (Transport Layer Security, the encryption under HTTPS) with the certificate for that name.
2. Traefik compares the request with every router attached to that entry point. The router whose rule is ``Host(`app.example.internal`) && PathPrefix(`/api/`)`` matches.
3. The router's middlewares run in order; here one strips `/api` from the path.
4. The router's service picks a healthy server and forwards the request.
5. The response returns to the client, and Traefik writes an access log record that names the router and service.

The figure shows the same request, and where the routers, middlewares and services it passes through come from.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/traefik-light.svg" alt="One request for https://app.example.internal/api/orders through Traefik. Providers, such as a directory of files, the Docker API or the Kubernetes API, supply the routers, middlewares and services, and Traefik updates them without a restart. 1: the client connects to the websecure entry point on port 443, which completes TLS. 2: Traefik compares the request with the routers on that entry point, and the router with the rule Host app.example.internal and PathPrefix /api/ matches; if no router matches, Traefik answers 404 itself. 3: the router's middlewares run in order, here stripping /api from the path. 4: the router hands the request to its service. 5: the service picks a healthy backend server and forwards the request. The response returns to the client and Traefik writes an access log record that names the router and the service." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/traefik-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The request crosses four objects in a fixed order, but the routes themselves come from providers and change while Traefik runs. A request that matches no router never reaches a backend: Traefik answers 404 itself.</figcaption>
</figure>

Objects carry their provider's name after an `@`: `field-app@file` and `field-app@docker` are different routers. Use the qualified name when one provider refers to an object from another.

## Install and Choose a Version

Before you install, pick a version that still receives fixes. Recent minor versions arrive about every six months, and since v3.6 each minor version is supported for six months from its release. As of this check, v3.8 (released 2026-11-23) has active support, v3.7 receives only security fixes, and v3.6 is out of support. The [releases page](https://doc.traefik.io/traefik/deprecation/releases/) lists the current state. You still find many Traefik v2 examples online. Rule syntax, providers and several options changed in v3, so follow the v2-to-v3 migration guide rather than copying v2 examples.

Traefik ships as one static binary on the [GitHub releases page](https://github.com/traefik/traefik/releases) and as the official container image, pinned by tag (`traefik:v3.8.1`). Pin an exact version so an image pull never upgrades you without warning. The container image needs no install step; the [Deploy Traefik](#deploy-traefik) examples pull it. For the binary, which the lab in the next sections uses, download the archive for your platform. This example is for 64-bit x86 Linux:

```console
$ curl -fLO https://github.com/traefik/traefik/releases/download/v3.8.1/traefik_v3.8.1_linux_amd64.tar.gz
```

Download the checksum file from the same release:

```console
$ curl -fLO https://github.com/traefik/traefik/releases/download/v3.8.1/traefik_v3.8.1_checksums.txt
```

Check the archive against it. The output must end in `OK`:

```console
$ sha256sum --check --ignore-missing traefik_v3.8.1_checksums.txt
```

Extract only the binary from the archive:

```console
$ tar -xzf traefik_v3.8.1_linux_amd64.tar.gz traefik
```

Install it on your `PATH`:

```console
$ sudo install -m 0755 traefik /usr/local/bin/traefik
```

Show the version of an installed binary:

```console
$ traefik version
```

## Separate Install Configuration From Routing Configuration

Traefik reads two kinds of configuration, and confusing them is the most common reason a change does nothing. The documentation calls them **install configuration** and **routing configuration**; older material calls them static and dynamic configuration.

- **Install configuration** is read once at startup: entry points, providers, logging, the API and dashboard, and ACME certificate resolvers (automatic certificate issuance, covered in [Plan ACME as a Stateful Dependency](#plan-acme-as-a-stateful-dependency)). Changing it requires a restart.
- **Routing configuration** comes from providers and changes while Traefik runs: routers, middlewares, services, servers transports, TLS options and certificates.

For example, adding a new entry point on port 8443 is install configuration and needs a restart. Adding a router for a new host name is routing configuration and takes effect as soon as the provider sees it.

Install configuration can come from a file, command-line flags or environment variables. Use only one of these sources: Traefik reads one and ignores the others, so an option set in the wrong place does nothing and logs no error. Without `--configFile`, Traefik looks for `traefik.yml`, `traefik.yaml` or `traefik.toml` in `/etc/traefik/`, `$XDG_CONFIG_HOME/`, `$HOME/.config/` and the working directory, in that order.

## Start With a File-Provider Lab

The file provider reads routing configuration from files you write, which makes it the clearest way to learn the objects before a discovery provider generates them for you. This lab binds Traefik only to loopback and routes to a test backend on `127.0.0.1:9000`.

If you have no test backend, start a small one in its own terminal. This serves the current directory over HTTP with Python's built-in server:

```console
$ python3 -m http.server 9000 --bind 127.0.0.1
```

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

Send a request with the routed host name. The `--resolve` flag points the name at loopback without changing DNS:

```console
$ curl --show-error --resolve app.example.internal:8080:127.0.0.1 http://app.example.internal:8080/
```

The response comes from your backend, and the access log record shows `"RouterName":"field-app@file"`. Request another host name and confirm a 404: no router matches, so Traefik answers itself. Always test with the routed host name, because a request with any other Host header reaches no router and tests nothing. Stop Traefik with Ctrl-C.

## Publish File Updates as Complete Changes

Once the lab works, you change routes by editing the files. The file provider watches its directory (`watch` defaults to true) and applies a change as soon as a file is saved. That makes a half-edited file live too. Write the complete new file outside the watched directory, on the same file system, and move it into the directory in one step.

For example, after you write the new version as `/tmp/traefik-field/app.yaml.new`, move it into place:

```console
$ mv /tmp/traefik-field/app.yaml.new /tmp/traefik-field/dynamic/app.yaml
```

In a container, mount the directory, not a single file. Many editors save by writing a new file and renaming it over the old one, and a single-file bind mount keeps pointing at the old file, so Traefik never sees the change.

After every change, read the Traefik log for provider errors and send a fresh request. Traefik logs an error for a file it cannot parse, and the routes you expected do not appear. To roll back, restore the last known-good file and repeat the same requests.

## Deploy Traefik

The lab ran Traefik from a binary in a terminal. This section runs it as a long-lived service in three ways: with the project's own Helm chart, with plain Kubernetes manifests, or with Docker Compose. Pick the one that matches your platform.

### On Kubernetes With Helm

Choose Helm when Traefik is the Ingress controller or Gateway API implementation for the whole cluster, which is the common case. An Ingress controller is the proxy that carries out the routing rules in Kubernetes Ingress objects; the Gateway API is the newer Kubernetes routing API that [Discover Kubernetes Services Carefully](#discover-kubernetes-services-carefully) describes. The project publishes the official chart, [`traefik/traefik` on Artifact Hub](https://artifacthub.io/packages/helm/traefik/traefik). Chart v43.2.0 installs Traefik Proxy v3.8.1 by default, the version this manual covers. [The Helm manual](/docs/helm/) covers repositories, values and releases.

Add the chart repository:

```console
$ helm repo add traefik https://traefik.github.io/charts
```

Update it:

```console
$ helm repo update traefik
```

Save a `values.yaml` with the settings you change. The dashboard stays off by default, as [Keep the Dashboard Private](#keep-the-dashboard-private) recommends:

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

`kubernetesIngress` reads standard Ingress objects, and `kubernetesCRD` reads Traefik's own custom resources, such as `IngressRoute` and `Middleware`. Install the chart into a named namespace, pinned to the chart version this manual uses:

```console
$ helm install field-traefik traefik/traefik --version 43.2.0 --namespace field-edge --create-namespace -f values.yaml
```

Confirm the pods are running. The chart sets the instance label to the release name followed by the namespace:

```console
$ kubectl -n field-edge get pods -l app.kubernetes.io/instance=field-traefik-field-edge
```

The chart turns on the `/ping` health endpoint on the internal `traefik` entry point, port 8080, and does not publish that port on the Service. Forward it from the Deployment in one terminal:

```console
$ kubectl -n field-edge port-forward deploy/field-traefik 8080:8080
```

In a second terminal, check the endpoint. A healthy instance answers `OK`:

```console
$ curl http://127.0.0.1:8080/ping
```

### On Kubernetes With Manifests

Manifests suit a small, fixed install configuration you want to read as one file. Routing configuration still comes from Kubernetes Ingress objects that Traefik discovers, so Traefik needs permission to read them from the Kubernetes API. Kubernetes grants permissions through RBAC (role-based access control): a ClusterRole lists the allowed actions, and a ClusterRoleBinding gives them to a service account, the identity a pod runs as. The Kubernetes Ingress provider reads Ingress objects, Services, EndpointSlices (the lists of pod addresses behind each Service), Secrets, IngressClasses and Nodes, and it updates the status of Ingress objects. The manifest grants exactly those permissions to its own service account. Save this as `traefik-manifests.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: field-edge
---
apiVersion: v1
kind: ServiceAccount
metadata:
  name: field-traefik
  namespace: field-edge
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: field-traefik
rules:
  - apiGroups: [""]
    resources: ["services", "secrets", "nodes"]
    verbs: ["get", "list", "watch"]
  - apiGroups: ["discovery.k8s.io"]
    resources: ["endpointslices"]
    verbs: ["list", "watch"]
  - apiGroups: ["extensions", "networking.k8s.io"]
    resources: ["ingresses", "ingressclasses"]
    verbs: ["get", "list", "watch"]
  - apiGroups: ["extensions", "networking.k8s.io"]
    resources: ["ingresses/status"]
    verbs: ["update"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: field-traefik
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: ClusterRole
  name: field-traefik
subjects:
  - kind: ServiceAccount
    name: field-traefik
    namespace: field-edge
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
      serviceAccountName: field-traefik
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

The `ping: {}` line turns on the `/ping` health endpoint, which the probes and the `traefik healthcheck` command use. It is off until you add it to install configuration, and it is served on the `traefik` entry point (port 8080) by default. Apply the manifest:

```console
$ kubectl apply -f traefik-manifests.yaml
```

Confirm the pods are running. Each pod shows `1/1` under `READY` once its `/ping` probe passes:

```console
$ kubectl -n field-edge get pods
```

### With Docker Compose

Compose suits a single host fronting containers on the same Docker network, usually with [Docker discovery](#use-docker-discovery-with-explicit-exposure) added once this is running. This example reuses the lab layout: one host directory, `./traefik`, holds the install configuration and a `dynamic` subdirectory for routing files. Mounting the directory, not single files, lets Traefik see every file change.

Create the directories next to your `compose.yaml`:

```console
$ mkdir -p traefik/dynamic
```

Save the install configuration as `traefik/traefik.yaml`. It turns on the `/ping` endpoint for the container health check:

```yaml
entryPoints:
  web:
    address: ":8000"
  traefik:
    address: ":8080"
ping: {}
providers:
  file:
    directory: /etc/traefik/dynamic
    watch: true
log:
  level: INFO
accessLog:
  format: json
```

Save the service as `compose.yaml`:

```yaml
services:
  traefik:
    image: traefik:v3.8.1
    restart: unless-stopped
    ports:
      - "8000:8000"
    volumes:
      - ./traefik:/etc/traefik:ro
    command:
      - --configFile=/etc/traefik/traefik.yaml
    healthcheck:
      test: ["CMD", "traefik", "healthcheck", "--ping"]
      interval: 30s
      timeout: 3s
      retries: 3
```

Start the service:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Send a request to prove Traefik answers:

```console
$ curl --resolve app.example.internal:8000:127.0.0.1 http://app.example.internal:8000/
```

With no routing files yet, Traefik answers 404 itself, which still proves it listens. After you add a route file to `traefik/dynamic`, the same request reaches the backend. Inside the container, `127.0.0.1` is the container itself, so a route file there names the backend by its container name or address, not by loopback.

Each of these is a lab starting point. For production, supply certificates or an ACME resolver as shown in [Plan ACME as a Stateful Dependency](#plan-acme-as-a-stateful-dependency), keep the ACME storage file and any backend credentials off the image as [the Secrets manual](/docs/secrets/) describes, and run more than the single replica the Compose example starts.

## Match Hosts and Paths Deliberately

With Traefik running, the daily work is writing routers. A router rule selects traffic; it does not authorize it. The application, or an authentication middleware in front of it, decides what a caller may do.

This rule selects one host and a path prefix:

```yaml
rule: Host(`app.example.internal`) && PathPrefix(`/api/`)
```

When several rules match, Traefik uses the router with the highest priority, which by default is the length of the rule text, so longer rules win. Set an explicit `priority` when that default picks the wrong router. Since v3.7, ``Host(`*.example.internal`)`` matches any direct subdomain, and since v3.8 ``Host(`**.example.internal`)`` also matches nested subdomains. For example, `*.example.internal` matches `app.example.internal` but not `api.app.example.internal`; `**.example.internal` matches both. Neither matches `example.internal` itself.

Path rewriting is a middleware. Before you strip a prefix, check whether the backend builds redirects, links or cookie paths that assume the public prefix. A strip-prefix middleware goes under `http.middlewares`:

```yaml
field-strip:
  stripPrefix:
    prefixes:
      - /api
```

Attach it to the router with `middlewares: [field-strip]` and confirm the path in the backend's log. Since v3.7.3, StripPrefix rejects with 400 a request whose stripped path contains `.` or `..` segments, so `/api/../admin` cannot reach `/admin`.

## Compose Middleware in an Intentional Order

Most routers need more than one middleware. Middlewares run in the order the router lists them, and each does one job: redirecting, authenticating, rewriting headers, retrying. An HTTPS redirect does not authenticate anyone, a security-header middleware does not validate a session, and a retry can repeat work the backend already did. Give each middleware its own name so changes are easy to review, and test both accepted and refused requests after you change a chain.

### Treat Forward Authentication as a Trust Boundary

The ForwardAuth middleware sends each request's details to an authentication service and forwards the request only if that service answers with a 2xx status. The [oauth2-proxy Field Manual](/docs/oauth2_proxy/) shows a complete setup. Copy only the identity headers the backend needs with `authResponseHeaders`, which replaces any value the client sent under those names, and keep the backend unreachable except through Traefik.

Traefik discards `X-Forwarded-*` headers from clients it does not trust. To accept them from a proxy in front of Traefik, list that proxy in the entry point's `forwardedHeaders.trustedIPs`. Do not set `forwardedHeaders.insecure` to fix a redirect loop; it lets any client choose its own address and scheme.

The ForwardAuth `trustForwardHeader` option is deprecated since v3.6.14 and is removed in the next major version. Until then, configure trust on the entry point as above and set `trustForwardHeader: true` explicitly on the middleware. If you leave it unset, Traefik logs a warning, because it then removes some forwarded headers (such as `X-Forwarded-For`) and passes others (such as `X-Forwarded-Prefix`) unchanged. Traefik also passes the RFC 7239 `Forwarded` header through unchanged, so remove it with a headers middleware if your backend reads it.

## Use Docker Discovery With Explicit Exposure

The file provider needs you to write every route. On a Docker host, the Docker provider builds routes from container labels instead. It reads the labels through the Docker API, by default at `unix:///var/run/docker.sock`; in Compose you mount that socket into the Traefik container. Access to the Docker API gives the same power as root on the host, even when the socket is mounted read-only, because the API can start privileged containers. Restrict that access, for example with a socket proxy: a small container that holds the socket and passes on only read calls. Point the provider's `endpoint` setting at the proxy's address instead of the socket.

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

In Kubernetes, Traefik can read three kinds of resources, each through its own provider: standard Ingress objects, Traefik's own custom resources (`IngressRoute`, `Middleware` and others), and the Gateway API, the newer Kubernetes routing API that replaces Ingress with `Gateway` and `HTTPRoute` objects. Since v3.6.2 a fourth, generally available provider reads Ingress objects written for the retired `ingress-nginx` controller, including its annotations, to ease migration.

Each provider needs its CRDs (custom resource definitions, which teach the API server a new object type) and its RBAC rules at the version your Traefik release expects. Minor releases regularly require updated CRDs; v3.8 requires Gateway API v1.7.0. Missing RBAC rules show as `forbidden` errors in the Traefik log.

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
$ kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service> -o yaml
```

A slice can exist with no usable endpoint, so read each entry under `endpoints`: its `addresses` and its `conditions` (`ready`, `serving`, `terminating`). If no endpoint is ready, compare the Service's selector and `targetPort` with the pods, and check those pods' readiness; certificates and routes are not the problem. Look at Traefik's own health checks only after you confirm ready endpoints exist and that this service has a health check configured.

## Supply Certificates From Files

Routes so far used plain HTTP. To serve HTTPS, Traefik needs certificates, either from files you supply or from ACME, which the next section covers. Certificate fundamentals belong to the [TLS and Certificates Field Manual](/docs/tls_certificates/). Supply files when certificates come from your own CA (certificate authority, the issuer that signs certificates) or when a site cannot reach a public ACME server. Monitor their expiry yourself, because Traefik does not renew them.

Add a TLS entry point to the install configuration. Like `web` on 8000, it listens on a nonprivileged port inside the container, and each layout maps public port 443 to it:

```yaml
entryPoints:
  websecure:
    address: ":8443"
```

Traefik reads install configuration only at startup, so each layout needs a restart after this change, plus a path for the certificate and the port:

- **Docker Compose:** add the entry point to `traefik/traefik.yaml`, put the certificate files in `./certs` next to `compose.yaml`, add `- ./certs:/certs:ro` under `volumes` and `- "443:8443"` under `ports`, then recreate the container with `docker compose up -d --force-recreate`.
- **Kubernetes manifests:** add the entry point to the ConfigMap, add `containerPort: 8443` to the container and a Service port `443` with `targetPort: 8443`, apply the file, then restart the pods with `kubectl -n field-edge rollout restart deploy/field-traefik`.
- **Helm chart:** the chart already defines `websecure` on 8443 and publishes it as 443 on its Service, so skip the entry point.

On Kubernetes, supply the certificate as a TLS Secret that the Ingress names in `spec.tls`, or that an `IngressRoute` names in `tls.secretName`, rather than as files; [cert-manager](/docs/cert_manager/) can create and renew that Secret. The file-based steps below apply to the lab and Compose.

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

The top-level `tls.certificates` list is the certificate store; the router's `tls` field only says this router serves TLS. Traefik picks the certificate whose names match the SNI (Server Name Indication, the host name the client sends at the start of the TLS handshake).

Test a new connection with the expected name and your CA. Under Compose, the published port 443 answers on the host. If DNS does not resolve the name yet, add `--resolve app.example.internal:443:127.0.0.1` as in the lab:

```console
$ curl --fail --show-error --cacert lab-root.pem https://app.example.internal/
```

On Kubernetes, forward the Service's HTTPS port in one terminal (the Helm release names its Service `field-traefik`, as the manifests do):

```console
$ kubectl -n field-edge port-forward svc/field-traefik 8443:443
```

In a second terminal, send the request through the forwarded port:

```console
$ curl --fail --show-error --cacert lab-root.pem --resolve app.example.internal:8443:127.0.0.1 https://app.example.internal:8443/
```

If Traefik presents its self-signed `TRAEFIK DEFAULT CERT`, no loaded certificate matched the name. Check the SNI, the names in the certificate, whether the files are visible inside the container and the provider log.

## Plan ACME as a Stateful Dependency

ACME (Automatic Certificate Management Environment, RFC 8555) is the protocol a CA such as Let's Encrypt uses to issue certificates automatically. An **ACME certificate resolver** makes Traefik request and renew certificates by itself. It is configured in the install configuration and needs the CA reachable plus one challenge path, the proof that you control the name:

- HTTP-01: the CA reaches port 80 on the name.
- TLS-ALPN-01: the CA reaches port 443 on the name.
- DNS-01: Traefik writes a DNS record through an API credential for your DNS provider. It is the only way to get wildcard certificates.

Add a resolver to the install configuration. This one uses the Let's Encrypt staging directory and the HTTP-01 challenge on the entry point named `web`. The CA must reach it on public port 80; the entry point itself can listen on a nonprivileged port such as 8000 when the published port or Service maps 80 to it:

```yaml
certificatesResolvers:
  field-acme:
    acme:
      email: admin@example.com
      storage: /data/acme.json
      caServer: https://acme-staging-v02.api.letsencrypt.org/directory
      httpChallenge:
        entryPoint: web
```

Point a router at the resolver in routing configuration:

```yaml
tls:
  certResolver: field-acme
```

The resolver stores its account key and certificates in a JSON file (`storage`, default `acme.json`). The install configuration mount is read-only, so give `/data` its own writable, persistent storage. Under Compose, add a named volume (`- traefik-acme:/data` under the service's `volumes`, and `traefik-acme: {}` under a top-level `volumes` key), publish `- "80:8000"` for the challenge, and recreate the container. Back the file up; losing it means reissuing every certificate, and a fast reissue can hit the CA's rate limits. Traefik creates the file with mode 600 and refuses to use an existing file that grants any permission to its group or to other users. Traefik Proxy cannot share ACME duties between several instances, because there is no way to make the CA's challenge reach the instance that asked. For several replicas, issue certificates with [cert-manager](/docs/cert_manager/) and let Traefik read them.

Use the staging directory while you set up, then remove the `caServer` line to use the production Let's Encrypt directory, which is the default. Staging certificates are not trusted by browsers. Alert on renewal errors well before expiry. For a private ACME CA, clients must already trust that CA; a certificate it issues is not trusted by browsers, pods or command-line tools until you distribute the root.

## Require Mutual TLS

Server certificates prove the server's identity to the client. Mutual TLS also makes the client prove possession of a private key whose certificate chains to a CA you trust. Choosing that CA, the certificate fields and rotation belongs to the [mTLS and X.509 Field Manual](/docs/mtls_x509/). In Traefik, a **TLS option** in routing configuration requests and verifies the client certificate:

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

TLS options apply during the handshake, before Traefik reads the path, so they attach to a host name, not a router. If two routers on the same entry point serve the same host with different TLS options, Traefik records a conflict and falls back to the `default` TLS options, which silently drops the client certificate requirement. Set `core.strictTLSOptions: true` in the install configuration (available since v3.7.11) so a conflict disables the routers instead, and give every router for a host the same TLS options.

Test a valid client, no certificate, an expired certificate and one from an unrelated CA. Only the first may succeed.

## Verify Backend TLS Separately

TLS between the client and Traefik says nothing about the connection from Traefik to an HTTPS backend. That connection has its own certificate check. A **servers transport** holds the CA bundle and the name to verify.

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

Reference it as `field-backend@file` from another provider. Leave `insecureSkipVerify` off: it makes a broken trust setup look healthy and accepts any backend. Since v3.8.0, `peerCertSANs` checks that the backend certificate carries specific DNS or URI names, such as a SPIFFE ID (a workload identity written as a URI; see [the SPIRE manual](/docs/spire/)), and replaces the deprecated `peerCertURI`. Since v3.8.1, an unreadable `rootCAs` file makes the transport reject every backend instead of being skipped.

## Bound Health Checks and Timeouts

A backend that is down or slow must not hold requests forever. Health checks remove failing servers from a service. Point them at a cheap readiness endpoint, not an end-to-end transaction; the [HAProxy Field Manual](/docs/haproxy/#make-health-checks-answer-the-right-question) explains why.

Add a check under the service's `loadBalancer`:

```yaml
healthCheck:
  path: /healthz
  interval: 10s
  timeout: 3s
```

The defaults are a check every 30 seconds with a 5-second timeout, and any 2xx or 3xx status counts as healthy. `path` must be relative. Use a dedicated readiness URL with an unambiguous response. Redirects are followed by default, so a login redirect to a page that answers 200 can make a broken server look healthy; set `followRedirects: false` and `status` to the expected code where that matters. Set `hostname` when the backend routes by Host header.

Timeouts live in two places. The entry point's `transport.respondingTimeouts` bound the client side: `readTimeout` (default 60 seconds) covers reading the entire request, body included, `writeTimeout` (default none) covers writing the response, and `idleTimeout` (default 180 seconds) closes idle keep-alive connections. A servers transport's `forwardingTimeouts` bound the backend side. Since v3.8.0 a router can override the entry point values with its own `respondingTimeouts`. Size them for your largest legitimate upload and your streams' heartbeat interval, not with arbitrarily large values.

This install configuration allows 10 minutes to read a request on the `websecure` entry point:

```yaml
entryPoints:
  websecure:
    address: ":8443"
    transport:
      respondingTimeouts:
        readTimeout: 600s
```

## Keep the Dashboard Private

The dashboard is a web page that shows what Traefik has loaded. The dashboard and its API show every router, service and middleware, which gives a map of your platform to anyone who can reach them. `api.insecure: true` publishes both on a dedicated `traefik` entry point (port 8080) with no authentication; use it only on a disposable lab. In the file-provider lab, port 8080 already belongs to the `web` entry point, so move `web` to another port first.

For a real deployment, set `api.dashboard: true` in install configuration and route to the internal service `api@internal` through a router whose rule covers both paths, with an authentication middleware and an entry point only the management network reaches. This routing configuration uses an entry point named `mgmt`, which you define in install configuration on an address that only the management network can reach, and a basic-auth user file mounted into the container:

```yaml
http:
  routers:
    dashboard:
      entryPoints:
        - mgmt
      rule: Host(`traefik.example.internal`) && (PathPrefix(`/api`) || PathPrefix(`/dashboard`))
      service: api@internal
      middlewares:
        - dashboard-auth
      tls: {}
  middlewares:
    dashboard-auth:
      basicAuth:
        usersFile: /secrets/dashboard-users
```

Each line of the users file holds a name and a password hash. Create a line with a bcrypt hash using `htpasswd` from the Apache utilities package:

```console
$ htpasswd -nB admin
```

Test that a request from outside the management network is refused, and that a request without credentials gets 401.

A router listed in the dashboard proves Traefik loaded it, not that traffic reaches the backend. Keep an application request in every check.

## Make Logs Useful Without Leaking Credentials

When something fails, the logs tell you which object failed. Access logs record the router, service, status from the backend, status sent to the client and duration of each request. By default the access log drops request headers (`accessLog.fields.headers.defaultMode: drop`); if you keep any, set `Authorization` and `Cookie` to `drop` or `redact`. Debug logging shows far more, so turn it on for a short window only.

Show recent messages for a package-managed service:

```console
$ sudo journalctl -u traefik -n 100 --no-pager
```

Show recent messages for a Compose service named `traefik`:

```console
$ docker compose logs --tail 100 traefik
```

Show recent messages for the Kubernetes Deployment:

```console
$ kubectl -n field-edge logs deploy/field-traefik --tail 100
```

Match one request's access log record with provider errors logged at the same time. Raising log verbosity across a busy fleet can fill disks and cause a second outage.

## Upgrade the Controller and Configuration Together

An upgrade changes the binary, and often the configuration and CRDs it expects. Read the migration notes for every version between yours and the target, patch releases included. The v3 migration guide lists each change by version; for example, v3.6.4 began rejecting encoded characters such as `%2F` in paths by default, v3.6.7 reverted that default to allow them, and v3.8.0 requires new Gateway API CRDs. Rule syntax options from v2 (`core.defaultRuleSyntax` and the router `ruleSyntax` option) are deprecated and disappear in the next major version.

Keep the previous binary or image, install configuration, routing configuration, ACME storage file and CRD versions together as one rollback set. Upgrade one instance first and run normal requests plus refused ones. File-provider changes apply live; install-configuration changes need a restart, so plan the restart and the spare capacity to cover it.

## Failure Modes and Fixes

Decide which object failed from what you observe, then fix that object. The access log record names the router and service, or shows that none matched. If the API is turned on, its `/api/http/routers` endpoint lists every loaded router with its status and any error. With `api.insecure: true`, the API listens on port 8080:

```console
$ curl http://127.0.0.1:8080/api/http/routers
```

### 404 Page Not Found From Traefik

No router matched. Check that the request arrives on the router's entry point, that the Host header and path fit the rule, and that the provider loaded the router without errors in the log. A rejected file, a missing `traefik.enable=true` label or a router referencing a middleware that does not exist all remove the router. Repeat the request with the exact host name and watch which Host header curl sends:

```console
$ curl -v --resolve app.example.internal:8080:127.0.0.1 http://app.example.internal:8080/
```

If the Host header is right, search the log for the router name. An error next to it says why the provider dropped it.

### 502 Bad Gateway

Traefik could not reach the server or the TLS handshake to it failed. Check the service URL and port, whether Traefik and the container share a network, and for HTTPS backends the servers transport's CA and server name. Request the backend from inside the Traefik container; the official image includes BusyBox `wget`:

```console
$ docker compose exec traefik wget -qO- http://<backend>:<port>/
```

A connection error means a network or port problem. A response means the address works, so look at the servers transport and TLS settings.

### 503 Service Unavailable

The service has no healthy servers. Check the health check endpoint, path and host, and in Kubernetes the Service's EndpointSlices with the `kubectl get endpointslices` command from [Discover Kubernetes Services Carefully](#discover-kubernetes-services-carefully). Read the `addresses` and `conditions` of each endpoint, not the number of slices. If no endpoint is ready, fix the selector, `targetPort` or pod readiness. If endpoints are ready and the service has a Traefik health check configured, request the health path on one server directly.

### Browser Shows TRAEFIK DEFAULT CERT

No loaded certificate matches the requested name. Check the SNI the client sends, the names in your certificate, file visibility inside the container and, for ACME, the resolver's errors in the log. Show the certificate Traefik presents for a name:

```console
$ openssl s_client -connect 127.0.0.1:443 -servername app.example.internal </dev/null 2>/dev/null | openssl x509 -noout -subject -ext subjectAltName
```

If the subject is `TRAEFIK DEFAULT CERT`, compare the requested name with the names in your certificate file.

### ACME Certificate Never Arrives

The router keeps serving `TRAEFIK DEFAULT CERT` and the log shows ACME errors. The usual causes, in order: the CA cannot reach the challenge port (80 for HTTP-01, 443 for TLS-ALPN-01), DNS for the name does not point at Traefik, the storage file is unusable, or the CA rate limit was hit. Search the log for the resolver's messages:

```console
$ docker compose logs traefik | grep -i acme
```

A message such as `permissions 644 for /data/acme.json are too open, please use 600` means the file grants access to other users; run `chmod 600` on it and restart Traefik. A timeout or connection error names the challenge that failed; open that port to the CA or switch challenge type. Test with the staging `caServer` until issuance works.

### Client Certificate No Longer Required

Two routers serve the same host with different TLS options, and Traefik fell back to the defaults. The affected router shows the error "router's TLSOptions configuration is conflicting with other routers on the same entrypoint and host" in the log and on the dashboard. Align the routers' options and set `core.strictTLSOptions: true`.

### Redirect Loop After Adding HTTPS

The backend sees plain HTTP and redirects to HTTPS again. Show the redirect without following it:

```console
$ curl -sSI https://app.example.internal/
```

A `Location` header that points back to the same HTTPS URL confirms the loop. Check the `X-Forwarded-Proto` the backend receives, the trusted IPs on the entry point if another proxy sits in front, and the application's configured public URL.

### Large Uploads Fail After 60 Seconds

The entry point's `readTimeout`, 60 seconds by default, covers the whole request body. Raise it on that entry point, as shown in [Bound Health Checks and Timeouts](#bound-health-checks-and-timeouts), or on the upload router with `respondingTimeouts` on v3.8.

### Requests With Encoded Slashes Return 400

The entry point rejects encoded characters in the path, either because you set an option under `entryPoints.<name>.http.encodedCharacters` (such as `allowEncodedSlash`) to false or because you run v3.6.4 to v3.6.6, which rejected them by default. Check which version runs with `traefik version`, then allow only the characters your application needs.

### File Change Has No Effect

Traefik never saw the new file, or rejected it. Check that the directory, not a single file, is mounted, and read the log for a parse error. Changes to install configuration need a restart. List the routing files as the container sees them:

```console
$ docker compose exec traefik ls -l /etc/traefik/dynamic
```

If the new file is missing or old, fix the mount. If it is there, the log names the parse error.

### Kubernetes Routes Never Appear and the Log Shows Forbidden

The service account cannot read the resources the provider watches. The log shows `forbidden` errors that name the resource, such as `endpointslices` or `ingressclasses`. Check one permission directly:

```console
$ kubectl auth can-i list endpointslices.discovery.k8s.io --as=system:serviceaccount:field-edge:field-traefik
```

`no` means the ClusterRole or its binding is missing a rule. Add the rules from [On Kubernetes With Manifests](#on-kubernetes-with-manifests), or upgrade the CRDs and RBAC to the versions your Traefik release expects.

### Dashboard Works but the Application Fails

The dashboard shows loaded configuration, not traffic. Send a request to the application and follow its access log record to the router and service.

### The Healthcheck or Probe Fails on a Fresh Deployment

`docker compose ps` shows the container unhealthy, or the Kubernetes readiness probe never passes, even though `docker compose logs traefik` shows no errors. The `/ping` endpoint is off by default in install configuration; `traefik healthcheck --ping` and an HTTP probe against `/ping` both fail with a connection error until you add it. Confirm it is missing:

```console
$ docker compose exec traefik traefik healthcheck --ping
```

Add `ping: {}` to the install configuration, as [Deploy Traefik](#deploy-traefik) shows, and restart, since install configuration needs a restart to take effect.

## Choosing nginx, HAProxy or Traefik

All three proxies terminate TLS, route by host and path, balance across backends and check backend health, so the choice is rarely about a missing feature. Choose by where your routes come from and what else the proxy must do:

- **nginx** suits a host that also serves static files, caches responses or carries many hand-written virtual hosts. See [the nginx manual](/docs/nginx/).
- **HAProxy** suits a dedicated load balancer: TCP and HTTP balancing with detailed health checks, connection queues, per-client rate limits in stick tables (in-memory tables of counters per client), and a runtime API that adds a server or stops traffic to one without a reload. See [the HAProxy manual](/docs/haproxy/).
- **Traefik** suits platforms where services appear and disappear, because it builds routes from container labels or Kubernetes resources and can get certificates by itself through **ACME** (the protocol that Let's Encrypt and similar certificate authorities use). The cost is that routing lives in labels, custom resources and provider state, not in one file you read top to bottom.

If your team already runs one of them well, keep it unless you need a feature it lacks. Moving to another proxy for one feature usually takes more work than it saves.

## Quick Reference

| Task | Command |
| --- | --- |
| Version | `traefik version` |
| All install options | `traefik --help` |
| Run with a configuration file | `traefik --configFile=<file>` |
| Probe a route | `curl --resolve app.example.internal:8080:127.0.0.1 http://app.example.internal:8080/` |
| Show the served certificate | `openssl s_client -connect 127.0.0.1:443 -servername <name>` |
| List loaded routers (`api.insecure` lab) | `curl http://127.0.0.1:8080/api/http/routers` |
| Shared Docker network | `docker network inspect <network>` |
| Kubernetes resource types | `kubectl api-resources` |
| Ingress classes | `kubectl get ingressclass` |
| Check a service account permission | `kubectl auth can-i list endpointslices.discovery.k8s.io --as=system:serviceaccount:<namespace>:<account>` |
| Service logs | `sudo journalctl -u traefik -n 100 --no-pager` |
| Deploy with the official Helm chart | `helm install field-traefik traefik/traefik --version 43.2.0 -n field-edge --create-namespace -f values.yaml` |
| Reach the Helm install's ping port | `kubectl -n field-edge port-forward deploy/field-traefik 8080:8080` |
| Deploy with plain manifests | `kubectl apply -f traefik-manifests.yaml` |
| Deploy with Compose | `docker compose up -d` |
| Ping health endpoint | `traefik healthcheck --ping` |
| Basic-auth user line | `htpasswd -nB <user>` |

| Setting | Default | Where |
| --- | --- | --- |
| `providers.file.watch` | true | Install |
| `providers.docker.exposedByDefault` | true | Install |
| `ping` | Off; served on the `traefik` entry point (8080) when on | Install |
| `respondingTimeouts.readTimeout` | 60s, whole request | Entry point |
| `respondingTimeouts.idleTimeout` | 180s | Entry point |
| `healthCheck.interval` / `timeout` | 30s / 5s | Service |
| `core.strictTLSOptions` | false | Install |
| ACME `storage` | `acme.json`, mode 600 | Install |
| Router priority | Length of the rule | Router |

## Sources

- [Traefik releases](https://github.com/traefik/traefik/releases) and [release support policy](https://doc.traefik.io/traefik/deprecation/releases/): versions, dates and support windows.
- [`traefik/traefik` Helm chart](https://artifacthub.io/packages/helm/traefik/traefik): the official chart, its default Traefik Proxy version, install configuration values, the `traefik` port 8080 that the Service does not expose, and the instance label.
- [v3 migration notes](https://doc.traefik.io/traefik/v3.8/migrate/v3/): per-version changes, including `strictTLSOptions`, `trustForwardHeader`, StripPrefix, encoded characters, `peerCertSANs` and Kubernetes provider RBAC.
- [Install configuration sources](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/boot-environment/): file, flag and environment sources and the configuration file search path.
- [File provider](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/providers/others/file/) and [Docker provider](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/providers/docker/): `directory`, `watch`, `exposedByDefault` and `network`.
- [Kubernetes Ingress provider](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/providers/kubernetes/kubernetes-ingress/): provider options and the resources it reads.
- [Routers](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/routing/router/) and [rules and priority](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/routing/rules-and-priority/): matchers, wildcard host matching, `tls.certResolver` and default priority.
- [Services](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/load-balancing/service/) and [servers transport](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/load-balancing/serverstransport/): health check fields and defaults, backend TLS.
- [TLS options](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/tls/tls-options/) and [TLS certificates](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/tls/tls-certificates/): client authentication, option conflicts and the certificate store.
- [Entry points](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/entrypoints/): timeouts and forwarded-header trust.
- [ACME resolver](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/tls/certificate-resolvers/acme/): challenges, storage and the multiple-instance limitation.
- [Let's Encrypt staging environment](https://letsencrypt.org/docs/staging-environment/): the staging directory URL and its untrusted certificates.
- [Health check and ping](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/observability/healthcheck/): the `traefik healthcheck` command, `/ping` and its default entry point.
- [API and dashboard](https://doc.traefik.io/traefik/v3.8/reference/install-configuration/api-dashboard/) and [ForwardAuth](https://doc.traefik.io/traefik/v3.8/reference/routing-configuration/http/middlewares/forwardauth/): exposing the dashboard, the API router endpoints and authentication middleware options.
