---
title: "Envoy Field Manual"
description: "Configure Envoy's listeners, routes and clusters, terminate TLS, read its admin stats, deploy it standalone, and know when Envoy Gateway is the better fit."
sidebar:
  label: "Envoy"
  order: 26
---

Download the [Envoy PDF](/field-manuals/envoy.pdf) for offline use, the [EPUB](/field-manuals/epub/envoy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#envoy-field-manual).

## About This Manual

This manual covers running Envoy as a standalone proxy from a static configuration file: the listener, filter chain, route and cluster model; routing to more than one backend; terminating TLS; reading the admin interface and stats; health checks; and the failures you meet most. It leaves out authoring a dynamic configuration (xDS) control plane, which is a project of its own, and Envoy as a sidecar under a mesh, which [the Istio Field Manual](/docs/istio/) covers for Istio specifically. [A short note](#a-short-note-on-envoy-gateway) covers Envoy Gateway, the Kubernetes Gateway API implementation built on Envoy, without teaching it in depth. Read [the nginx](/docs/nginx/), [HAProxy](/docs/haproxy/) and [Traefik](/docs/traefik/) manuals if you are deciding among edge proxies rather than committed to Envoy already; [Choosing Envoy](#choosing-envoy) compares them directly. You need a Linux or container host, `curl`, and `openssl` for the TLS example.

It was written against **Envoy 1.40.2** (released 2026-10-27), the current release in the 1.40 line, which was supported alongside the 1.37, 1.38 and 1.39 lines on the check date. Every configuration field, default and command was checked against the official Envoy documentation on 2026-12-12, and the configuration shown here was validated with `envoy --mode validate` against the pinned image. Envoy is a Cloud Native Computing Foundation (CNCF) **graduated** project, the highest of the foundation's three maturity levels (sandbox, incubating, graduated), reached on 2018-11-28 and confirmed current on the CNCF project page on 2026-12-12; it was the third project to graduate, after Kubernetes and Prometheus. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

Envoy is a proxy for TCP and HTTP traffic, built to be configured entirely through an API rather than a line-oriented configuration language. Lyft built it to replace a patchwork of load balancers and client libraries with one proxy that every service talked through, and gave it away; the design choice that followed from that goal (configuration as structured data, not text you template) is why Envoy sits underneath Istio's sidecar, Envoy Gateway, and several other projects that need a programmable proxy rather than a fixed one.

A concrete example: a request arrives on a **listener** bound to a port. The listener runs the connection through a chain of **filters**; for HTTP, the first filter is usually the HTTP connection manager, which matches the request against a **route** and hands it to a **cluster**, the named group of upstream addresses (**endpoints**) that cluster's load balancer picks one of. Four objects, repeated at every scale from a single sidecar to a large edge fleet:

| Object | What It Is |
| --- | --- |
| Listener | A bound address and port, and the filter chain every connection on it runs through. |
| Filter chain | An ordered list of filters; for HTTP, typically the HTTP connection manager, which parses requests and applies routing. |
| Route | A match (path, headers, authority) inside the HTTP connection manager's route configuration, naming which cluster handles a match. |
| Cluster | A named upstream group: its endpoints, load balancing policy, health checking and, for HTTPS upstreams, its TLS settings. |

Configuration reaches Envoy one of two ways. **Static configuration** is a YAML (or JSON) file read once at startup, everything this manual uses. **Dynamic configuration**, xDS (the family of discovery service APIs: LDS for listeners, RDS for routes, CDS for clusters, EDS for endpoints), is served to Envoy over gRPC by a control plane, letting routes and upstreams change without restarting Envoy. Istio's `istiod` and Envoy Gateway are both xDS control planes over the same Envoy data plane you configure by hand in this manual. Start with static configuration to learn the model; reach for a control plane only once you are managing more Envoy instances, or more frequent changes, than hand-edited files and reloads can keep up with.

Every Envoy process also runs an **admin interface**, a plain HTTP server, usually on a separate port, for its own stats, configuration dump and health. Bind it to loopback or a private network only; it has no authentication of its own and can change live configuration.

## Deploy Envoy

Envoy is a single static binary with no database and no required Kubernetes API access, so it runs standalone under Docker Compose or as a plain Kubernetes Deployment. Kubernetes with Helm does not apply: the `envoyproxy` project publishes no Helm chart for plain Envoy. Its only official chart, [`envoyproxy/gateway-helm`](https://gateway.envoyproxy.io/docs/install/install-helm/), installs the Envoy Gateway control plane covered in [A Short Note on Envoy Gateway](#a-short-note-on-envoy-gateway), not a standalone proxy you configure directly; using it for this manual's purpose would install a project you are not using.

### On Kubernetes With Manifests

Save this as `envoy.yaml`, a minimal configuration that serves a liveness response on `/healthz` and proxies everything else to an upstream Service on port 8080. The admin interface binds to loopback only, inside the pod's own network namespace:

```yaml
admin:
  address:
    socket_address: { address: 127.0.0.1, port_value: 9901 }
static_resources:
  listeners:
    - name: listener_http
      address:
        socket_address: { address: 0.0.0.0, port_value: 10000 }
      filter_chains:
        - filters:
            - name: envoy.filters.network.http_connection_manager
              typed_config:
                "@type": type.googleapis.com/envoy.extensions.filters.network.http_connection_manager.v3.HttpConnectionManager
                stat_prefix: ingress_http
                route_config:
                  name: local_route
                  virtual_hosts:
                    - name: backend
                      domains: ["*"]
                      routes:
                        - match: { path: "/healthz" }
                          direct_response:
                            status: 200
                            body: { inline_string: "ok" }
                        - match: { prefix: "/" }
                          route: { cluster: backend }
                http_filters:
                  - name: envoy.filters.http.router
                    typed_config:
                      "@type": type.googleapis.com/envoy.extensions.filters.http.router.v3.Router
  clusters:
    - name: backend
      type: STRICT_DNS
      lb_policy: ROUND_ROBIN
      load_assignment:
        cluster_name: backend
        endpoints:
          - lb_endpoints:
              - endpoint:
                  address:
                    socket_address: { address: backend.default.svc.cluster.local, port_value: 8080 }
      health_checks:
        - timeout: 2s
          interval: 10s
          unhealthy_threshold: 3
          healthy_threshold: 2
          http_health_check:
            path: /healthz
```

Mount it from a ConfigMap and run the official image, pinned by tag, with a readiness probe against Envoy's own admin interface rather than the proxied path, so a backend outage does not also fail Envoy's own readiness:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: field-envoy
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: field-envoy-conf
  namespace: field-envoy
data:
  envoy.yaml: |
    # paste the envoy.yaml content above, indented under this key
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: field-envoy
  namespace: field-envoy
spec:
  replicas: 2
  selector:
    matchLabels:
      app: field-envoy
  template:
    metadata:
      labels:
        app: field-envoy
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 101
      containers:
        - name: envoy
          image: envoyproxy/envoy:v1.40.2
          args: ["-c", "/etc/envoy/envoy.yaml"]
          ports:
            - containerPort: 10000
            - containerPort: 9901
          resources:
            requests:
              cpu: 100m
              memory: 64Mi
          readinessProbe:
            httpGet:
              path: /ready
              port: 9901
          livenessProbe:
            httpGet:
              path: /server_info
              port: 9901
          volumeMounts:
            - name: conf
              mountPath: /etc/envoy
              readOnly: true
      volumes:
        - name: conf
          configMap:
            name: field-envoy-conf
---
apiVersion: v1
kind: Service
metadata:
  name: field-envoy
  namespace: field-envoy
spec:
  selector:
    app: field-envoy
  ports:
    - port: 80
      targetPort: 10000
```

The official image runs as UID 101 by default, which is why `runAsNonRoot` holds without changing the container's user. Apply it:

```console
$ kubectl apply -f envoy-manifests.yaml
```

Confirm the pods are running:

```console
$ kubectl -n field-envoy get pods
```

### With Docker Compose

Compose suits a single host fronting one or more local applications. A named volume holds the configuration separately from the image, so editing it does not mean rebuilding anything:

```yaml
services:
  envoy:
    image: envoyproxy/envoy:v1.40.2
    restart: unless-stopped
    command: ["-c", "/etc/envoy/envoy.yaml"]
    ports:
      - "10000:10000"
    volumes:
      - field_envoy_conf:/etc/envoy:ro
    healthcheck:
      test: ["CMD-SHELL", "curl --fail http://127.0.0.1:9901/ready || exit 1"]
      interval: 30s
      timeout: 3s
      retries: 3

volumes:
  field_envoy_conf:
```

Copy the `envoy.yaml` from the manifests example into the `field_envoy_conf` volume, changing the backend cluster's address to a hostname or address Compose can resolve on its network, then start it:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Prove it answers the direct response route, which needs no backend:

```console
$ curl --fail --show-error http://127.0.0.1:10000/healthz
```

Each of these is a lab starting point. For production, add TLS as [Terminate TLS](#terminate-tls) describes, move certificates out of the image as [the Secrets manual](/docs/secrets/) describes, bind the admin interface to a private address only, and move from static configuration to xDS once you operate enough Envoy instances that hand-editing files no longer scales.

## Read and Change the Configuration Model

The configuration above has one listener and one cluster; most real deployments need several of each, and the vocabulary for finding your way around a larger file is the same.

Validate a configuration file without starting the proxy, which catches a schema error or a typo in a filter name before you touch a running process:

```console
$ docker run --rm -v "$PWD/envoy.yaml:/etc/envoy/envoy.yaml:ro" envoyproxy/envoy:v1.40.2 --mode validate -c /etc/envoy/envoy.yaml
```

Add a second route by adding another entry to `virtual_hosts[].routes`, matched in order: Envoy uses the first route whose match succeeds, so put more specific matches (an exact path, a longer prefix) before more general ones. A route that never matches because a broader one above it already claimed every request is a configuration bug, not a routing decision; read the route list top to bottom the way Envoy does.

Add a second cluster the same way, as another entry in `clusters`, and point a new route's `route.cluster` at its name. `STRICT_DNS` clusters, used above, re-resolve their endpoint's DNS record and keep the result current; `STATIC` clusters take a fixed address and never re-resolve, which suits a hardcoded internal address more than a Kubernetes Service name whose backing pods change.

## Split Traffic Between Two Clusters

A route normally points at one cluster. `weighted_clusters` points it at several, each with an integer weight, which is how you run a canary or a gradual migration without a control plane. Replace a route's `route: { cluster: backend }` with this to send 90 percent of matching requests to `backend` and 10 percent to `backend-canary`:

```yaml
route:
  weighted_clusters:
    clusters:
      - name: backend
        weight: 90
      - name: backend-canary
        weight: 10
```

Envoy computes the percentage each cluster gets from the sum of the weights you list; 90 and 10 above add up to a 90/10 split without naming the total anywhere. Older examples you meet in the wild set an explicit `total_weight` field alongside the weights; it is deprecated in current Envoy releases, and the client sums the weights itself, so leave it out. Add the `backend-canary` cluster alongside `backend` in `clusters`, pointing at the canary's own endpoints, before this route can take effect. Watch `/stats/prometheus` filtered to both cluster names while you shift weight, the same way you would watch [Linkerd's golden metrics](/docs/linkerd/#route-and-retry-traffic) or an `HTTPRoute` split, to confirm the observed traffic ratio matches the configured one before moving further.

## Set Circuit Breakers and Outlier Detection

A cluster with no limits will let Envoy open connections to a struggling backend until the backend, or Envoy itself, runs out of resources. Circuit breakers cap that per cluster. Add this to a cluster definition:

```yaml
circuit_breakers:
  thresholds:
    - priority: DEFAULT
      max_connections: 1024
      max_pending_requests: 1024
      max_requests: 1024
      max_retries: 3
```

The values shown are Envoy's own defaults for `max_connections`, `max_pending_requests` and `max_requests` (1024 each) and for `max_retries` (3); write them explicitly once you intend to change any of them, so the file states the limit rather than relying on a default a future reader has to look up. A connection, request or retry that would exceed its threshold fails immediately and increments an `upstream_cx_overflow`, `upstream_rq_pending_overflow`, `upstream_rq_active_overflow` or `upstream_rq_retry_overflow` counter, visible in `/stats/prometheus`; a cluster failing fast at a circuit breaker looks different from one failing because its endpoints are unhealthy, and the counters are how you tell them apart.

Outlier detection takes the opposite angle: instead of limiting load into a cluster, it watches each endpoint's responses and ejects one that is failing, independent of any circuit breaker. Add this to the same cluster definition to eject an endpoint for 30 seconds after 5 consecutive 5xx responses, the defaults for both fields:

```yaml
outlier_detection:
  consecutive_5xx: 5
  interval: 10s
  base_ejection_time: 30s
  max_ejection_percent: 10
```

`max_ejection_percent` (default 10) caps how much of a cluster outlier detection may eject at once, so a widespread backend failure does not eject every endpoint and leave the cluster with none; past that cap, the remaining failing endpoints stay in rotation and keep failing until the backend recovers or you intervene by hand.

## Terminate TLS

A listener accepts plaintext until you add a `transport_socket` to its filter chain. Generate a lab certificate the way [the TLS and Certificates Field Manual](/docs/tls_certificates/) and [the mTLS and X.509 Field Manual](/docs/mtls_x509/) describe, then add this beside the listener's `filter_chains` entry to terminate TLS on it:

```yaml
transport_socket:
  name: envoy.transport_sockets.tls
  typed_config:
    "@type": type.googleapis.com/envoy.extensions.transport_sockets.tls.v3.DownstreamTlsContext
    common_tls_context:
      tls_certificates:
        - certificate_chain: { filename: "/etc/envoy/tls/tls.crt" }
          private_key: { filename: "/etc/envoy/tls/tls.key" }
```

Mount the certificate and key the same way you mounted `envoy.yaml`, as a read-only volume, never baked into the image. To require a client certificate as well, add `require_client_certificate: true` and a `validation_context` naming the trusted CA bundle; verifying the client's identity after the handshake, rather than only that a certificate exists, is covered in [the mTLS and X.509 Field Manual](/docs/mtls_x509/#requiring-client-certificates-at-a-proxy). Prove the listener actually terminates TLS, rather than trusting the configuration, by connecting to it directly:

```console
$ openssl s_client -connect 127.0.0.1:10000 -servername <hostname> </dev/null
```

## Observe Through the Admin Interface

Envoy's admin interface is the first place to look when behavior does not match configuration, because it shows what Envoy actually loaded and is actually doing, not what the file says it should do.

Confirm the process is ready to serve traffic, which checks that every configured listener is bound and initialization finished:

```console
$ curl -s http://127.0.0.1:9901/ready
```

Dump the effective configuration Envoy is running, useful when a file was edited but not reloaded, or when a control plane pushed something you did not expect:

```console
$ curl -s http://127.0.0.1:9901/config_dump
```

List every cluster's endpoints and their health state as Envoy currently sees them:

```console
$ curl -s http://127.0.0.1:9901/clusters
```

Read the counters and gauges Envoy exposes, filtered to one cluster, in Prometheus text format for scraping by [the Prometheus manual](/docs/prometheus/)'s server:

```console
$ curl -s http://127.0.0.1:9901/stats/prometheus | grep ^envoy_cluster_backend
```

Every access log line and stat is keyed by the `stat_prefix` and cluster names you chose in the configuration, so name them for the thing they measure, not generically, before you have dozens of listeners to tell apart.

## Reload Configuration Without Dropping New Connections

Static configuration loads once at startup, so a plain restart stops accepting connections for however long the new process takes to come up. Envoy's answer, for a standalone deployment, is **hot restart**: a wrapper script, `hot-restarter.py`, starts Envoy as a child process and keeps a small shared memory region between restarts. Sending the wrapper a `SIGHUP` makes it launch a new child, which takes over the listening sockets while the old child drains: it stops accepting new connections and gives its existing ones a configured amount of time to finish before Envoy closes them. Hot restart does not transfer existing connections to the new process; it only avoids a gap where nothing is listening.

Hot restart suits a host or VM running Envoy directly, where there is no other mechanism to avoid a listening gap. On Kubernetes, prefer the rolling update this manual's Deployment manifest already gives you: a new pod with its readiness probe passing joins the Service's endpoints before an old pod is removed, with no gap in who is listening, and no shared memory region or wrapper script to operate. Reach for hot restart only when you are running Envoy outside Kubernetes and a brief listening gap on every change is a real problem.

## A Short Note on Envoy Gateway

Hand-editing listeners, routes and clusters works for a handful of Envoy instances with configuration that changes rarely. It stops working once routes need to come from Kubernetes resources that change throughout the day, which is the problem the [Kubernetes Gateway API](https://gateway-api.sigs.k8s.io/) and Envoy Gateway solve together.

Envoy Gateway is a sub-project of the Envoy project itself (not a separately CNCF-rated project; it inherits Envoy's graduated status), that turns `Gateway` and `HTTPRoute` resources into the xDS configuration an Envoy data plane needs, so you manage Kubernetes objects instead of this manual's YAML file. It was built by merging two earlier Envoy-based gateway efforts, Contour and Emissary-ingress, into one project with one data plane. As of **Envoy Gateway 1.10** (released 2026-11-05), it implements **Gateway API v1.6.1** and defaults to an Envoy proxy from the 1.40 line, matching the version this manual pins.

Install its control plane with its official chart, in its own namespace, when you decide you want it; this is a different installation from anything plain Envoy needs:

```console
$ helm install eg oci://docker.io/envoyproxy/gateway-helm --version v1.10.1 -n envoy-gateway-system --create-namespace
```

Choose Envoy Gateway over hand-written Envoy configuration once routing decisions belong to application teams through Kubernetes resources rather than to whoever edits the proxy's file, and once you have enough routes changing often enough that a restart-per-change workflow is the bottleneck. Keep plain Envoy, as this manual teaches it, for a small number of proxies with configuration that changes on your schedule, not an application team's.

## When It Breaks

### Envoy Exits Immediately on Startup

Symptom: the container or process exits right after starting, with no listener ever binding. Likely causes, in order: a YAML or schema error in the configuration file, a port already in use, or a certificate file path that does not exist. Validate the file before touching the running process:

```console
$ docker run --rm -v "$PWD/envoy.yaml:/etc/envoy/envoy.yaml:ro" envoyproxy/envoy:v1.40.2 --mode validate -c /etc/envoy/envoy.yaml
```

Fix the error it reports, which names the exact field, and retest.

### Requests Get a 503 With `no_healthy_upstream`

Symptom: Envoy answers immediately with `503` and the response or access log names `no_healthy_upstream` or `UH`. Cause: every endpoint in the matched cluster is currently marked unhealthy, by an active health check failing or by Envoy being unable to resolve a `STRICT_DNS` cluster's hostname. Read the cluster's endpoint health directly:

```console
$ curl -s http://127.0.0.1:9901/clusters | grep -A2 health_flags
```

Fix the backend, the health check path, or the DNS record, rather than the proxy.

### Requests Get a 503 With `no_cluster_match` or Reach the Wrong Backend

Symptom: a request that should match one route lands on another, or on no route at all. Cause: routes are matched top to bottom, and a broader match (a short prefix, or a virtual host with `domains: ["*"]` placed too high) claimed the request before a more specific one could. Dump the effective route configuration and read it in order, the same order Envoy evaluates it:

```console
$ curl -s http://127.0.0.1:9901/config_dump | grep -A5 route_config
```

Reorder the routes so the most specific match comes first.

### TLS Handshake Fails or the Wrong Certificate Is Served

Symptom: `openssl s_client` reports a handshake failure, or a client reports a certificate for the wrong name. Likely causes: the certificate and key files do not match, the filter chain's `transport_socket` points at the wrong files, or more than one filter chain on the listener matches the connection by SNI and the wrong one wins. Confirm what the listener is actually presenting:

```console
$ openssl s_client -connect 127.0.0.1:10000 -servername <hostname> </dev/null 2>/dev/null | openssl x509 -noout -subject -dates
```

Fix the file paths or the filter chain's `filter_chain_match` for SNI.

### Admin Interface Is Reachable From Outside the Host

Symptom: a port scan or an access review finds the admin interface (default port 9901) reachable from outside the host or pod. Cause: the `admin.address` was bound to `0.0.0.0` instead of a loopback or private address, often copied from an example that assumed a sidecar's private network namespace. Bind it to `127.0.0.1` or a private interface only, and treat any wider exposure as a finding to close immediately, since the admin interface can change live routing and has no authentication of its own.

### Config Edits Have No Effect

Symptom: you changed `envoy.yaml` and the behavior did not change. Cause: static configuration loads once at startup; Envoy does not watch the file for changes. On Kubernetes, roll the Deployment so new pods start with the updated ConfigMap; on Compose or a bare host, restart the container or process, or use [hot restart](#reload-configuration-without-dropping-new-connections) if you specifically need to avoid a listening gap. For most single-instance labs, a plain restart is simpler and carries no extra risk.

## Choosing Envoy

Envoy, nginx, HAProxy and Traefik all terminate TLS, route HTTP and proxy to a pool of backends; the real difference is how much programmability you need and how much you are willing to configure by hand.

| Axis | Envoy | nginx / HAProxy / Traefik |
| --- | --- | --- |
| Configuration | A structured API (static YAML or dynamic xDS); no line-oriented directive language | A directive file ([nginx](/docs/nginx/), [HAProxy](/docs/haproxy/)) or labels and dynamic providers ([Traefik](/docs/traefik/)) |
| Primary use | The data plane under a control plane (a mesh, a Gateway API implementation) or a fleet large enough to need one | A single edge proxy or load balancer configured and reloaded directly |
| Observability | Deep per-cluster, per-listener stats and a live config dump built in from the start | Status pages and modules exist, generally shallower than Envoy's native instrumentation |
| Operational model | Expects a control plane at scale; hand-written static configuration does not scale past a modest number of instances | Built to be hand-configured and reloaded directly at any scale a single proxy or cluster of proxies reaches |
| Where you actually meet it | Often already running, inside Istio's sidecar or Envoy Gateway, before you configure it directly | Chosen and run directly, as this manual's neighbors teach |

Choose Envoy directly when you are building or operating a control plane (a mesh, a custom Gateway API implementation, your own xDS server), or when you specifically need its filter ecosystem and fine-grained observability for a proxy you will configure programmatically. Choose nginx, HAProxy or Traefik, covered in their own manuals, when you want one configuration file or a small set of labels, reloaded directly, with no control plane in between. Many platforms end up running Envoy anyway, underneath Istio or Envoy Gateway, without anyone hand-writing the configuration this manual teaches; knowing the model still matters for reading `config_dump` output when something built on top of it misbehaves.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `envoy --mode validate -c envoy.yaml` | Validate a configuration file without starting the proxy |
| `envoy -c envoy.yaml` | Start Envoy with a static configuration |
| `curl http://127.0.0.1:9901/ready` | Confirm every listener is bound and initialized |
| `curl http://127.0.0.1:9901/config_dump` | Show the effective running configuration |
| `curl http://127.0.0.1:9901/clusters` | Show every cluster's endpoints and health |
| `curl http://127.0.0.1:9901/stats/prometheus` | Stats in Prometheus text format |
| `curl http://127.0.0.1:9901/server_info` | Build version and uptime |

| Setting | Default | Meaning |
| --- | --- | --- |
| Admin interface port | None; must be set explicitly | Bind to loopback or a private address only, never `0.0.0.0` |
| Cluster type `STRICT_DNS` | Re-resolves DNS continuously | Matches a Kubernetes Service name or any address that may change |
| Cluster type `STATIC` | Fixed address, no re-resolution | Matches a hardcoded address that will not change |
| Route matching order | First match wins | Specific matches must precede general ones |
| Circuit breaker `max_connections`, `max_pending_requests`, `max_requests` | 1024 each | Per-cluster caps before a request fails fast |
| Circuit breaker `max_retries` | 3 | Outstanding retries across a cluster |
| Outlier detection `consecutive_5xx` | 5 | 5xx responses before an endpoint is ejected |
| Outlier detection `base_ejection_time` | 30s | How long an ejected endpoint stays out |
| Outlier detection `max_ejection_percent` | 10 | Ceiling on how much of a cluster may be ejected at once |

## Sources

- [Envoy 1.40.2 release](https://www.envoyproxy.io/docs/envoy/v1.40.2/version_history/v1.40/v1.40.2): the version this manual pins and its supported release lines.
- [CNCF announces Envoy graduation](https://www.cncf.io/announcements/2018/11/28/cncf-announces-envoy-graduation/): the 2018-11-28 graduation date and criteria.
- [Envoy architecture overview](https://www.envoyproxy.io/docs/envoy/v1.40.2/intro/arch_overview/arch_overview): the listener, filter chain, route and cluster model, and static versus dynamic (xDS) configuration.
- [Envoy configuration quick start](https://www.envoyproxy.io/docs/envoy/v1.40.2/start/quick-start/quick-start): the minimal static configuration structure this manual's examples build on.
- [HTTP connection manager](https://www.envoyproxy.io/docs/envoy/v1.40.2/configuration/http/http_conn_man/http_conn_man): route matching order and virtual host configuration.
- [Cluster manager and health checking](https://www.envoyproxy.io/docs/envoy/v1.40.2/configuration/upstream/cluster_manager/cluster_runtime): `STRICT_DNS` versus `STATIC` clusters and active health checks.
- [Downstream TLS context](https://www.envoyproxy.io/docs/envoy/v1.40.2/configuration/listeners/network_filters/downstream_tls_context): terminating TLS and requiring client certificates on a listener.
- [Administration interface](https://www.envoyproxy.io/docs/envoy/v1.40.2/operations/admin): every `/ready`, `/config_dump`, `/clusters` and `/stats` endpoint used in this manual.
- [Envoy Gateway v1.10 release](https://gateway.envoyproxy.io/news/releases/v1.10/): the release this manual's short note describes, its Gateway API version and default Envoy proxy version.
- [Envoy Gateway Helm installation](https://gateway.envoyproxy.io/docs/install/install-helm/): the official `gateway-helm` OCI chart and install command.
- [Route components (WeightedCluster)](https://www.envoyproxy.io/docs/envoy/v1.40.2/api-v3/config/route/v3/route_components.proto): the weighted traffic split used in [Split Traffic Between Two Clusters](#split-traffic-between-two-clusters), and the deprecation of `total_weight`.
- [Circuit breaking](https://www.envoyproxy.io/docs/envoy/v1.40.2/intro/arch_overview/upstream/circuit_breaking): the `max_connections`, `max_pending_requests`, `max_requests` and `max_retries` thresholds and their overflow counters.
- [Outlier detection](https://www.envoyproxy.io/docs/envoy/v1.40.2/api-v3/config/cluster/v3/outlier_detection.proto): the `consecutive_5xx`, `interval`, `base_ejection_time` and `max_ejection_percent` defaults used in [Set Circuit Breakers and Outlier Detection](#set-circuit-breakers-and-outlier-detection).
