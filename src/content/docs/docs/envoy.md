---
title: "Envoy Field Manual"
description: "Configure Envoy's listeners, routes and clusters, terminate TLS, read its admin stats, deploy it standalone, and know when Envoy Gateway is the better fit."
sidebar:
  label: "Envoy"
  order: 37
---

Download the [Envoy PDF](/field-manuals/envoy.pdf) for offline use, the [EPUB](/field-manuals/epub/envoy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#envoy-field-manual).

## About This Manual

This manual runs Envoy as a standalone proxy from a static configuration file. It covers deployment, the listener, route and cluster model, TLS, the admin interface, access logs and stats, health checks, circuit breakers and outlier detection, and the failures you meet most. You need a Linux or container host, `curl`, and `openssl` for the TLS example. It leaves out writing your own dynamic configuration (xDS) control plane and Envoy as a service mesh sidecar, which [the Istio Field Manual](/docs/istio/) covers for Istio. [Envoy Gateway Selection Criteria](#envoy-gateway-selection-criteria) introduces Envoy Gateway, the Kubernetes Gateway API implementation built on Envoy, and [Choosing Envoy](#choosing-envoy) compares Envoy with the [nginx](/docs/nginx/), [HAProxy](/docs/haproxy/) and [Traefik](/docs/traefik/) proxies. To get a proxy running, start at [Deploy Envoy](#deploy-envoy); to find out why requests fail, start at [Failure Modes and Fixes](#failure-modes-and-fixes).

Every configuration field, default and command was checked against the official Envoy documentation on 2026-12-12. The manual was written against **Envoy 1.40.2** (released 2026-10-27), the current release in the 1.40 line. On the check date the 1.37, 1.38 and 1.39 lines were also supported. Envoy has been a Cloud Native Computing Foundation (CNCF) **graduated** project since 2018-11-28. Graduated is the highest of the foundation's three maturity levels (sandbox, incubating, graduated). The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

Envoy is a proxy for TCP and HTTP traffic. It sits between clients and your services: clients connect to Envoy, and Envoy forwards each request to a backend. Envoy is built to take its configuration as structured data through an API, not as a line-oriented text file. Lyft built it so that every service talked through one proxy instead of a mix of load balancers and client libraries, and released it as open source. Because its configuration is structured data, other projects can generate it. That is why Envoy runs underneath Istio's sidecar, Envoy Gateway, and other projects that need a proxy they can program.

A concrete example: a request arrives on a **listener** bound to port 10000. The listener runs the connection through a chain of **filters**. For HTTP, the main filter is the HTTP connection manager. It parses the request, matches it against a **route**, and hands it to a **cluster**. A cluster is a named group of upstream addresses, called **endpoints**, and the cluster's load balancer picks one endpoint for each request. ("Upstream" means the backend side; "downstream" means the client side.) The same four objects appear in every Envoy, from a single sidecar to a large edge fleet:

| Object | Purpose and Scope |
| --- | --- |
| Listener | A bound address and port, and the filter chain every connection on it runs through. |
| Filter chain | An ordered list of filters; for HTTP, typically the HTTP connection manager, which parses requests and applies routing. |
| Route | A match (path, headers, authority) inside the HTTP connection manager's route configuration, naming which cluster handles a match. |
| Cluster | A named upstream group: its endpoints, load balancing policy, health checking and, for HTTPS upstreams, its TLS settings. |

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/envoy-light.svg" alt="One HTTP request through Envoy. 1: a client connects to the listener on port 10000. 2: the listener runs the connection through its filter chain, where the HTTP connection manager parses the request. 3: the connection manager matches the request against the route table, top to bottom, and the first match wins. 4: the matching route names a cluster, here backend. 5: the cluster's round robin load balancer picks one healthy endpoint and Envoy forwards the request to it on port 8080. The other endpoint gets a later request. Separately, the admin interface listens on 127.0.0.1 port 9901 and serves stats, the running configuration and readiness, with no authentication." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/envoy-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Every request takes the same red path: listener, filter chain, route, cluster, then one endpoint the cluster picks. The admin interface is a separate port on loopback and never carries client traffic.</figcaption>
</figure>

Configuration reaches Envoy in one of two ways:

- **Static configuration** is a YAML (or JSON) file that Envoy reads once at startup. This manual uses static configuration everywhere.
- **Dynamic configuration** updates resources through subscriptions to a family of discovery services that Envoy calls **xDS**, delivered as watched files, REST polling or gRPC streams. Control planes such as Istio and Envoy Gateway commonly use gRPC. The discovery services include LDS for listeners, RDS for routes, CDS for clusters and EDS for endpoints. With xDS, routes and upstreams change without restarting Envoy. Istio's `istiod` and Envoy Gateway are both xDS control planes, and they drive the same Envoy you configure by hand in this manual.

Learn the model with static configuration. Move to a control plane when your automation can no longer generate, distribute and roll static files safely for the number of instances you run and how often they change.

Envoy also has an **admin interface**. It is a plain HTTP server on its own port (9901 in this manual) that shows Envoy's stats, its running configuration and its health. Envoy runs it only when the configuration file has an `admin` block, as every example in this manual does. The admin interface has no authentication, and it can change live behavior. Keep it on loopback (`127.0.0.1`), as every lab here does. If operations require a separate management interface, restrict access to trusted administrators with network controls and an authenticated access path; a private IP address alone provides no access control.

## Deploy Envoy

Envoy is a single binary with no database and no need for Kubernetes API access, so it runs standalone under Docker Compose or as a plain Kubernetes Deployment. This manual gives no Helm path, because the Envoy project publishes no Helm chart for plain Envoy. Its only official chart, [`envoyproxy/gateway-helm`](https://gateway.envoyproxy.io/docs/install/install-helm/), installs the Envoy Gateway control plane described in [Envoy Gateway Selection Criteria](#envoy-gateway-selection-criteria). That chart does not give you a standalone proxy you configure directly.

Both deploy paths below use the same configuration file. Save this as `envoy.yaml`. It serves a fixed `ok` response on `/healthz` and proxies everything else to an upstream Service on port 8080. The admin interface binds to loopback only:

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

The `/healthz` route uses `direct_response`, so Envoy answers it itself without contacting a backend. That makes it a safe health probe for Envoy: it succeeds whenever Envoy is up, even when the backend is down. [Read and Change the Configuration Model](#read-and-change-the-configuration-model) explains each part of the file.

Validate the file before you deploy it. This catches a schema error, a typo in a filter name or a missing certificate file without starting a proxy:

```console
$ docker run --rm -v "$PWD/envoy.yaml:/etc/envoy/envoy.yaml:ro" envoyproxy/envoy:v1.40.2 --mode validate -c /etc/envoy/envoy.yaml
```

The last line of output reads `configuration '/etc/envoy/envoy.yaml' OK` when the file is valid.

### On Kubernetes With Manifests

On Kubernetes, the configuration file lives in a ConfigMap and Envoy runs as a Deployment behind a Service. [The Kubernetes Field Manual](/docs/kubernetes/) covers these objects. Create the namespace first:

```console
$ kubectl create namespace field-envoy
```

Create the ConfigMap from the `envoy.yaml` file you saved:

```console
$ kubectl -n field-envoy create configmap field-envoy-conf --from-file=envoy.yaml
```

Save the Deployment and Service below as `envoy-manifests.yaml`. It runs the official image, pinned by tag. Both probes target the listener on port 10000, not the admin port. The admin interface listens on the pod's loopback address, and the kubelet sends probes to the pod IP, so a probe against port 9901 never connects and the pod never becomes ready:

```yaml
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
          resources:
            requests:
              cpu: 100m
              memory: 64Mi
          readinessProbe:
            httpGet:
              path: /healthz
              port: 10000
          livenessProbe:
            tcpSocket:
              port: 10000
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

The image starts as root, and its entrypoint switches to the `envoy` user, UID 101, before it runs Envoy. Setting `runAsUser: 101` starts the container as that same user from the beginning, so `runAsNonRoot` passes and Envoy runs as the user it would use anyway. Apply the manifests:

```console
$ kubectl apply -f envoy-manifests.yaml
```

Confirm the pods are running and ready (`READY` shows `1/1`):

```console
$ kubectl -n field-envoy get pods
```

### With Docker Compose

Compose suits a single host in front of one or more local applications; [the Docker Field Manual](/docs/docker/) covers Compose itself. A named volume holds the configuration apart from the image, so you change the configuration without building a new image. Save this as `compose.yaml`:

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
      test: ["CMD", "bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/9901 && printf 'GET /ready HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && grep -q LIVE <&3"]
      interval: 30s
      timeout: 3s
      retries: 3

volumes:
  field_envoy_conf:
```

The health check asks the admin interface's `/ready` endpoint, which answers `LIVE` when Envoy is ready. The official image contains no `curl` or `wget`, so the check sends the request with the `bash` built-in `/dev/tcp` instead. A health check written as `curl ...` fails every time, and Compose reports the container as unhealthy.

Before the first start, change the `backend` cluster's address in `envoy.yaml` to a hostname or address that Compose can resolve on its network. Then create the container and the volume without starting them:

```console
$ docker compose create
```

Compose prefixes the volume name with the project name, which defaults to the name of the directory that holds `compose.yaml`. Find the full volume name:

```console
$ docker volume ls --filter name=field_envoy_conf
```

Copy `envoy.yaml` into the volume, replacing `<volume-name>` with the name from the previous command. This runs `cp` from the Envoy image, so you need no extra image:

```console
$ docker run --rm -v <volume-name>:/conf -v "$PWD/envoy.yaml:/src/envoy.yaml:ro" --entrypoint cp envoyproxy/envoy:v1.40.2 /src/envoy.yaml /conf/envoy.yaml
```

Start the proxy:

```console
$ docker compose up -d
```

Confirm the container reports `healthy` (the first check runs 30 seconds after start):

```console
$ docker compose ps
```

Prove it answers the direct response route, which needs no backend. The response body is `ok`:

```console
$ curl --fail --show-error http://127.0.0.1:10000/healthz
```

Both deploy paths are lab starting points. For production, add TLS as [Terminate TLS](#terminate-tls) describes, keep certificates out of the image as [the Secrets Management Field Manual](/docs/secrets/) describes, keep the admin interface on loopback or behind access controls limited to trusted administrators, and move from static configuration to xDS when your automation can no longer distribute static files safely.

## Read and Change the Configuration Model

The file above has one listener, one virtual host and one cluster. Most real deployments need several of each. This section explains how the parts of the file fit together, so you can find your way around a larger file and extend it.

**Virtual hosts** group routes by the HTTP `Host` header. Each virtual host lists the host names it serves in `domains`. Envoy picks the virtual host whose `domains` entry matches the request's `Host` header, and `"*"` matches any host. If no virtual host matches, Envoy answers `404`.

**Routes** inside a virtual host are matched in order. Envoy uses the first route whose match succeeds, so put specific matches (an exact path, a longer prefix) before general ones. A route that never matches because a broader route above it takes every request is a configuration bug. Read the route list top to bottom, the same way Envoy does. For example, to send `/api/` requests to a second cluster named `api`, add this route above the `prefix: "/"` route:

```yaml
- match: { prefix: "/api/" }
  route: { cluster: api }
```

**Clusters** are entries in the `clusters` list. Add a cluster for each new backend, and point a route's `route.cluster` at its name. Envoy rejects a static configuration whose route names a cluster that does not exist, so validate after every edit. The cluster `type` decides how Envoy finds the endpoint addresses:

- `STRICT_DNS` resolves the hostname continuously and treats every address in the DNS answer as a separate endpoint. If the answer has three addresses, the cluster has three endpoints.
- `STATIC` takes fixed IP addresses and never resolves anything. Use it for an internal address that does not change.

On Kubernetes, a normal Service name resolves to one ClusterIP address, so a `STRICT_DNS` cluster pointed at it has one endpoint. Envoy then cannot balance, health check or eject individual pods; kube-proxy picks the pod instead. To let Envoy see every pod, point the cluster at a headless Service (`clusterIP: None`), whose DNS answer lists every ready pod IP.

**Health checks** under `health_checks` are active checks. Envoy sends a request to each endpoint on a timer and marks an endpoint that fails as unhealthy. In the example, Envoy requests `/healthz` on each backend endpoint every 10 seconds, marks it unhealthy after 3 failures in a row and healthy again after 2 successes. The path must exist on the backend, or every endpoint is marked unhealthy.

Unhealthy does not always mean excluded. The example keeps Envoy's default **panic threshold** of 50 percent: when fewer than half of a cluster's endpoints are healthy, Envoy enters panic mode, disregards health status and balances across all endpoints, unhealthy ones included. That keeps some requests succeeding when health checks fail across the board. If a service must fail closed instead, set `common_lb_config.zone_aware_lb_config.fail_traffic_on_panic: true` on the cluster, or set `common_lb_config.healthy_panic_threshold` to `0` to disable panic mode, and test the result.

## Terminate TLS

Terminating TLS means Envoy holds the certificate, completes the TLS handshake with the client, and forwards the decrypted request to the backend. A listener accepts plaintext until you add a `transport_socket` to its filter chain. Create a lab certificate and key as [the TLS and Certificates Field Manual](/docs/tls_certificates/) describes.

The `transport_socket` goes inside the filter chain entry, at the same level as `filters`, not beside `filter_chains`. This shows where it sits in the listener from the deploy example:

```yaml
      filter_chains:
        - filters:
            - name: envoy.filters.network.http_connection_manager
              # typed_config unchanged
          transport_socket:
            name: envoy.transport_sockets.tls
            typed_config:
              "@type": type.googleapis.com/envoy.extensions.transport_sockets.tls.v3.DownstreamTlsContext
              common_tls_context:
                tls_certificates:
                  - certificate_chain: { filename: "/etc/envoy/tls/tls.crt" }
                    private_key: { filename: "/etc/envoy/tls/tls.key" }
```

Mount the certificate and key the same way you mounted `envoy.yaml`, as a read-only volume, never inside the image. Envoy reads the files at startup, and `--mode validate` fails if they are missing. Once port 10000 serves TLS, a Kubernetes `httpGet` probe on that port needs `scheme: HTTPS`.

To require a client certificate as well (mutual TLS, or mTLS), add `require_client_certificate: true` and a `validation_context` that names the trusted CA bundle. [The mTLS and X.509 Field Manual](/docs/mtls_x509/#requiring-client-certificates-at-a-proxy) covers how to check the client's identity, not only that it presented a valid certificate.

Prove the listener terminates TLS by connecting to it directly. The output shows the certificate chain and the negotiated protocol:

```console
$ openssl s_client -connect 127.0.0.1:10000 -servername <hostname> </dev/null
```

## Observe Through the Admin Interface

When Envoy's behavior does not match its configuration file, look at the admin interface first. It shows what Envoy loaded and what it is doing now, not what the file says it should do.

The commands in this section use `curl` against `127.0.0.1:9901`, which works on the host where Envoy runs. On Kubernetes, forward the admin port from one pod to your workstation first, and leave the command running in its own terminal:

```console
$ kubectl -n field-envoy port-forward deploy/field-envoy 9901:9901
```

Under Compose, the admin port is on the container's own loopback address and the image has no `curl`. Run `curl` from a separate container that shares the Envoy container's network, replacing `<container-name>` with the name `docker compose ps` shows:

```console
$ docker run --rm --network container:<container-name> curlimages/curl:8.11.1 -s http://127.0.0.1:9901/ready
```

Confirm the process is ready to serve traffic. Envoy answers `LIVE` when every configured listener is bound and initialization finished:

```console
$ curl -s http://127.0.0.1:9901/ready
```

Dump the configuration Envoy is running. Use it when a file was edited but Envoy was not restarted, or when a control plane pushed something you did not expect:

```console
$ curl -s http://127.0.0.1:9901/config_dump
```

Show the Envoy version and how long the process has been running. Use it to confirm that a restart or a new image took effect:

```console
$ curl -s http://127.0.0.1:9901/server_info
```

List every cluster's endpoints and their health as Envoy sees them now. Each endpoint has a `health_flags` line, which reads `healthy` or names the reason the endpoint is out of rotation, such as `/failed_active_hc` for a failed active health check:

```console
$ curl -s http://127.0.0.1:9901/clusters
```

Read Envoy's counters and gauges in Prometheus text format. A [Prometheus](/docs/prometheus/) server scrapes the same endpoint. Each metric carries the cluster name as a label, so filter on the label to see one cluster:

```console
$ curl -s http://127.0.0.1:9901/stats/prometheus | grep 'envoy_cluster_name="backend"'
```

Stats and access log lines are keyed by the `stat_prefix`, listener and cluster names you choose in the configuration. Name them for what they serve (`ingress_http`, `orders_api`), not generically, before you have dozens of listeners to tell apart.

### Read Access Logs and Response Flags

Envoy writes no access log until you configure one. An access log line per request is the fastest way to see why a request failed, because each line carries a **response flag**: a short code that names what went wrong inside Envoy. Add this to the HTTP connection manager's `typed_config`, at the same level as `stat_prefix`, to write one line per request to standard output:

```yaml
access_log:
  - name: envoy.access_loggers.stdout
    typed_config:
      "@type": type.googleapis.com/envoy.extensions.access_loggers.stream.v3.StdoutAccessLog
```

With no format set, Envoy uses its default format. A request that found no healthy backend looks like this; the `503` is the status code and `UH` is the response flag:

```text
[2026-12-12T14:48:04.973Z] "GET /x HTTP/1.1" 503 UH 0 19 0 - "-" "curl/8.7.1" "b2d8f3cc-70be-4b70-9822-6e2fef98c051" "app.example.com" "-"
```

A `-` in place of the flag means Envoy saw nothing wrong. These are the flags you meet most:

| Flag | Meaning | Typical Status |
| --- | --- | --- |
| `UH` | No healthy upstream: the cluster has no endpoint to choose, such as when DNS returned none, or every endpoint is unhealthy and panic mode is disabled or set to fail traffic | 503 |
| `UF` | Upstream connection failure: Envoy could not connect to the chosen endpoint | 503 |
| `UO` | Upstream overflow: a circuit breaker limit was reached | 503 |
| `URX` | Upstream retry limit exceeded: every retry failed | The status of the last attempt, such as 502 or 503 |
| `UT` | Upstream request timeout: the route timeout (15 seconds by default) expired | 504 |
| `NR` | No route found: no virtual host or route matched the request | 404 |

Read the log with `kubectl -n field-envoy logs <pod-name>` on Kubernetes or `docker compose logs envoy` under Compose. Envoy buffers access log output and writes it out every 10 seconds by default (the `--file-flush-interval-msec` flag), so a new line can take up to 10 seconds to appear. [Failure Modes and Fixes](#failure-modes-and-fixes) maps each common flag to its cause and fix.

## Split Traffic Between Two Clusters

With the model and the admin interface in place, you can shift traffic between backends safely. A route normally points at one cluster. `weighted_clusters` points it at several, each with an integer weight. This is how you run a canary (a new version that receives a small share of traffic first) or a gradual migration without a control plane. Replace a route's `route: { cluster: backend }` with this to send 90 percent of matching requests to `backend` and 10 percent to `backend-canary`:

```yaml
route:
  weighted_clusters:
    clusters:
      - name: backend
        weight: 90
      - name: backend-canary
        weight: 10
```

Envoy computes each cluster's share from the sum of the weights you list. The weights 90 and 10 give a 90/10 split without stating a total anywhere. Older examples set an explicit `total_weight` field beside the weights. That field is deprecated in current Envoy releases and Envoy sums the weights itself, so leave it out.

Add the `backend-canary` cluster to `clusters`, pointing at the canary's own endpoints, before you add this route; validation fails otherwise. While you shift weight, watch the request counters for both clusters in `/stats/prometheus` and confirm the observed ratio matches the configured one before you move further. This is the same check you make with [Linkerd's golden metrics](/docs/linkerd/#route-and-retry-traffic) or a Gateway API `HTTPRoute` split.

## Set Circuit Breakers and Outlier Detection

A struggling backend needs protection from more load than it can take. Circuit breakers and outlier detection provide it from two sides. A **circuit breaker** caps how much concurrent work Envoy sends to a cluster. Envoy applies default circuit-breaker limits even when a cluster has no explicit `circuit_breakers` block, so your job is to tune those limits to the backend's capacity. **Outlier detection** identifies a single failing endpoint and removes it from rotation.

Set circuit breakers explicitly in a cluster definition:

```yaml
circuit_breakers:
  thresholds:
    - priority: DEFAULT
      max_connections: 1024
      max_pending_requests: 1024
      max_requests: 1024
      max_retries: 3
```

The values shown are Envoy's own defaults: 1024 each for `max_connections`, `max_pending_requests` and `max_requests`, and 3 for `max_retries`. Write them out when you intend to change any of them, so the file states the limit and a future reader does not have to look up a default. A connection, request or retry that would go over its threshold fails at once with the `UO` response flag. Envoy also increments a counter in `/stats/prometheus`: `upstream_cx_overflow`, `upstream_rq_pending_overflow`, `upstream_rq_active_overflow` or `upstream_rq_retry_overflow`. A cluster that fails fast at a circuit breaker looks different from one whose endpoints are unhealthy, and these counters tell the two apart.

Outlier detection works from the other side. Instead of limiting load into a cluster, it watches each endpoint's responses and ejects an endpoint that keeps failing, whether or not any circuit breaker is set. Add this to the same cluster definition. The values shown are the defaults:

```yaml
outlier_detection:
  consecutive_5xx: 5
  interval: 10s
  base_ejection_time: 30s
  max_ejection_percent: 10
```

Five consecutive 5xx responses trigger an ejection decision as soon as the fifth one arrives, subject to the ejection cap. The first ejection lasts the 30-second `base_ejection_time`; each repeated ejection of the same endpoint lasts longer, up to the configured maximum. `interval` (default 10s) sets how often Envoy runs its periodic analysis and returns endpoints whose ejection has expired; it does not control when a consecutive-error threshold is noticed. With active health checking enabled, a successful probe can also return an ejected endpoint early. `max_ejection_percent` (default 10) caps how much of a cluster outlier detection may eject at once. The cap stops a widespread backend failure from ejecting every endpoint and leaving the cluster with none. Above the cap, the remaining failing endpoints stay in rotation and keep failing until the backend recovers or you fix it.

## Reload Configuration Without Dropping New Connections

Envoy reads a static configuration file once at startup, so every change needs a new Envoy process. A plain restart leaves no process listening while the new one starts. Envoy's way to avoid that gap on a standalone host is **hot restart**.

Hot restart works like this. A wrapper script, `hot-restarter.py` (in the `restarter/` directory of the Envoy source repository), runs a start script you write, and the start script runs Envoy as a child process. Envoy keeps a small shared memory region between restarts. When you send the wrapper a `SIGHUP`, it runs the start script again. The new Envoy takes over the listening sockets, and the old one drains: it stops accepting new connections and gives its existing ones time to finish. Hot restart does not move existing connections to the new process; it only avoids a moment when nothing is listening.

The wrapper sets a `RESTART_EPOCH` environment variable each time, and your start script must pass it to Envoy, or the new process does not find the old one. A minimal start script:

```bash
#!/bin/bash
exec envoy -c /etc/envoy/envoy.yaml --restart-epoch "$RESTART_EPOCH"
```

Two flags control how long the handover takes. `--drain-time-s` (default 600 seconds) is how long the old process drains connections. `--parent-shutdown-time-s` (default 900 seconds) is how long the new process waits before it shuts the old one down. Keep the drain time shorter than the parent shutdown time.

Hot restart suits a host or VM that runs Envoy directly, where nothing else prevents a listening gap. On Kubernetes, use the rolling update the Deployment already gives you: a new pod joins the Service's endpoints once its readiness probe passes, before an old pod is removed, so something is always listening. There is no wrapper script or shared memory to operate. Use hot restart only outside Kubernetes, and only when a short listening gap on every change is a real problem.

## Envoy Gateway Selection Criteria

Hand-editing listeners, routes and clusters works for a handful of Envoy instances whose configuration changes rarely. It stops working when routes must come from Kubernetes resources that application teams change throughout the day. The [Kubernetes Gateway API](https://gateway-api.sigs.k8s.io/) and Envoy Gateway solve that problem together.

Envoy Gateway is a sub-project of the Envoy project, not a separate CNCF project. It reads Gateway API resources such as `Gateway` and `HTTPRoute` and turns them into the xDS configuration an Envoy needs, so you manage Kubernetes objects instead of this manual's YAML file. **Envoy Gateway 1.10** (released 2026-11-05) ships with Envoy Proxy 1.40, the line this manual pins, and bundles **Gateway API v1.6.1**.

Install its control plane with its official chart, in its own namespace, when you decide you want it. This is a separate installation from anything plain Envoy needs:

```console
$ helm install eg oci://docker.io/envoyproxy/gateway-helm --version v1.10.1 -n envoy-gateway-system --create-namespace
```

Choose Envoy Gateway over hand-written Envoy configuration when routing decisions belong to application teams through Kubernetes resources, not to whoever edits the proxy's file, and when routes change so often that a restart for every change slows you down. Keep plain Envoy, as this manual teaches it, for a small number of proxies whose configuration changes on your schedule.

## Failure Modes and Fixes

Start with the access log's response flag ([Read Access Logs and Response Flags](#read-access-logs-and-response-flags)) and the admin interface. Most failures below show a distinct flag.

### Envoy Exits Immediately on Startup

Symptom: the container or process exits right after it starts, and no listener ever binds. Likely causes, in order: a YAML or schema error in the configuration file, a certificate file path that does not exist, or a port already in use. Validate the file first; validation catches the first two causes and names the exact field or file:

```console
$ docker run --rm -v "$PWD/envoy.yaml:/etc/envoy/envoy.yaml:ro" envoyproxy/envoy:v1.40.2 --mode validate -c /etc/envoy/envoy.yaml
```

Validation does not bind ports. If the file validates, read the startup log (`kubectl logs` or `docker compose logs envoy`) for a line such as `cannot bind '127.0.0.1:9901': Address already in use`, and stop the other process or change the port.

### Kubernetes Pods Never Become Ready

Symptom: pods stay at `0/1` ready, or restart again and again, and `kubectl describe pod` shows probe failures with `connection refused`. Cause: the readiness or liveness probe targets the admin port (9901), but the admin interface is bound to `127.0.0.1`. The kubelet sends probes to the pod IP, which Envoy's admin interface does not listen on. Read the probe events:

```console
$ kubectl -n field-envoy describe pod <pod-name>
```

Point the probes at the listener port and a `direct_response` route, as the [Deployment manifest](#on-kubernetes-with-manifests) does. Do not fix this by binding the admin interface to `0.0.0.0`.

### Compose Reports the Container as Unhealthy

Symptom: `docker compose ps` shows `unhealthy`, but Envoy answers requests. Cause: the health check calls `curl` or `wget`, and the official Envoy image contains neither, so the check fails every time. Read the health check output:

```console
$ docker inspect --format '{{json .State.Health}}' <container-name>
```

A `curl: not found` or `executable file not found` message in the output confirms the cause. Use the `bash` `/dev/tcp` health check from [With Docker Compose](#with-docker-compose).

### Requests Get a 503 With `no healthy upstream` (Flag `UH`)

Symptom: Envoy answers at once with `503` and the body `no healthy upstream`, and the access log shows `UH`. Cause: the matched cluster has no endpoint Envoy will choose. Either a `STRICT_DNS` cluster's hostname does not resolve, so the cluster has no endpoints at all, or an active health check fails on every endpoint and the cluster's [panic policy](#read-and-change-the-configuration-model) fails traffic instead of routing to unhealthy endpoints. With the default 50 percent panic threshold, failed health checks alone do not produce `UH`: Envoy keeps sending to the unhealthy endpoints, and you see their errors or `UF` instead. Read the cluster's endpoints and their health:

```console
$ curl -s http://127.0.0.1:9901/clusters | grep health_flags
```

If lines show `/failed_active_hc`, the health check fails: confirm the backend serves the health check path and returns `200`. If the command prints no `health_flags` line for the cluster, the cluster has no endpoints because DNS returned no addresses: check the hostname from inside the Envoy container or pod. Fix the backend, the health check path or the DNS record, not the proxy.

### Requests Get a 503 With `upstream connect error` (Flag `UF`)

Symptom: `503` with a body that starts `upstream connect error or disconnect/reset before headers`, and the access log shows `UF`. Cause: Envoy chose an endpoint but could not open a connection to it. The endpoint address or port is wrong, nothing listens there, or a firewall or network policy blocks Envoy. The last field of the default access log line is the endpoint address Envoy tried. Test that address and port from the same network as Envoy, and fix the cluster's `socket_address` or the network path.

### Requests Fail Fast With 503 Under Load (Flag `UO`)

Symptom: under heavy traffic, some requests fail at once with `503` and the access log shows `UO`. Cause: a circuit breaker limit was reached. Read the overflow counters to see which limit:

```console
$ curl -s http://127.0.0.1:9901/stats/prometheus | grep overflow
```

A rising `upstream_rq_pending_overflow` or `upstream_cx_overflow` count names the limit. Raise that threshold in the cluster's `circuit_breakers` if the backend can take more load, or add backend capacity if it cannot. [Set Circuit Breakers and Outlier Detection](#set-circuit-breakers-and-outlier-detection) explains each threshold.

### Requests Get a 504 After 15 Seconds (Flag `UT`)

Symptom: slow requests fail with `504` and the body `upstream request timeout`, and the access log shows `UT`. Cause: every route has a timeout of 15 seconds by default, and the backend took longer to respond in full. If the backend is meant to be slow (a report or an upload), raise the limit on that route only:

```yaml
- match: { prefix: "/reports/" }
  route: { cluster: backend, timeout: 60s }
```

If the backend is not meant to be slow, fix the backend; a longer timeout only hides the problem.

### Requests Get a 404 (Flag `NR`) or Reach the Wrong Backend

Symptom: a request that should match one route gets `404` with the access log flag `NR`, or lands on a different backend. Causes, in order: the request's `Host` header matches no virtual host's `domains`; a broader route above the intended one (a short prefix) takes the request first; or the path does not match because of a missing or extra trailing slash. Dump the route configuration Envoy is running and read it in order, the same order Envoy evaluates it:

```console
$ curl -s http://127.0.0.1:9901/config_dump | grep -A5 route_config
```

Add the missing host name to `domains`, or reorder the routes so the most specific match comes first.

### TLS Handshake Fails or the Wrong Certificate Is Served

Symptom: `openssl s_client` reports a handshake failure, or a client reports a certificate for the wrong name. Likely causes: the certificate and key files do not match; the filter chain's `transport_socket` points at the wrong files; or, on a listener with several TLS filter chains, SNI (Server Name Indication, the host name the client sends in the handshake) selects a chain you did not intend. Envoy selects at most one filter chain, using the most specific matching `server_names` entry, not the order of the chains, and it sees SNI only when the TLS inspector listener filter extracts it. Show the subject and validity dates of the certificate the listener presents:

```console
$ openssl s_client -connect 127.0.0.1:10000 -servername <hostname> </dev/null 2>/dev/null | openssl x509 -noout -subject -dates
```

Compare the presented name with the `server_names` entries and the TLS inspector in the loaded configuration (`/config_dump`). Fix the file paths, or the `filter_chain_match` that selects a filter chain by SNI.

### Admin Interface Is Reachable From Outside the Host

Symptom: a port scan or an access review finds the admin interface (port 9901 in this manual) reachable from outside the host or pod. Cause: `admin.address` is bound to `0.0.0.0` instead of loopback, often copied from an example written for a sidecar's private network namespace. Bind it to `127.0.0.1`. If you need remote access, restrict it to trusted administrators with network controls and an authenticated access path; a private address alone is not access control. Treat any wider exposure as a security finding to close at once, because the admin interface has no authentication and can change live behavior.

### Configuration Edits Have No Effect

Symptom: you changed `envoy.yaml` and the behavior did not change. Cause: Envoy reads static configuration once at startup and does not watch the file. On Kubernetes, update the ConfigMap from the edited file. This pipeline renders the ConfigMap and applies it in one action:

```console
$ kubectl -n field-envoy create configmap field-envoy-conf --from-file=envoy.yaml --dry-run=client -o yaml | kubectl apply -f -
```

Then roll the Deployment so new pods start with the new file:

```console
$ kubectl -n field-envoy rollout restart deployment/field-envoy
```

Under Compose, copy the file into the volume again as [With Docker Compose](#with-docker-compose) shows, then restart the container:

```console
$ docker compose restart envoy
```

On a bare host, restart the process, or use [hot restart](#reload-configuration-without-dropping-new-connections) if you must avoid a listening gap. For most single-instance labs, a plain restart is the better choice.

## Choosing Envoy

Envoy, nginx, HAProxy and Traefik all terminate TLS, route HTTP and proxy to a pool of backends. They differ in how much you program the proxy and how much you configure it by hand.

| Axis | Envoy | nginx / HAProxy / Traefik |
| --- | --- | --- |
| Configuration | A structured API (static YAML or dynamic xDS); no line-oriented directive language | A directive file ([nginx](/docs/nginx/), [HAProxy](/docs/haproxy/)) or labels and dynamic providers ([Traefik](/docs/traefik/)) |
| Primary use | The data plane under a control plane (a mesh, a Gateway API implementation), or a proxy whose configuration your own tooling generates | An edge proxy or load balancer configured and reloaded directly, or driven by its own providers and APIs |
| Observability | Per-cluster and per-listener stats and a live configuration dump built in | Status pages and modules exist, generally with fewer built-in stats than Envoy |
| Operational model | xDS interfaces suit a control plane; static files remain usable when your automation can distribute and roll them safely | Configured by file or provider and reloaded; compare each proxy's APIs, providers and reload behavior against the same requirements |
| Where you meet it | Often already running, inside Istio's sidecar or Envoy Gateway, before you configure it directly | Chosen and run directly, as the neighboring manuals teach |

Choose based on how configuration is generated, distributed and updated. Choose Envoy directly when you build or operate a control plane (a mesh, a custom Gateway API implementation, your own xDS server), or when you need its filters and detailed stats for a proxy you configure from code. Choose nginx, HAProxy or Traefik when you want one configuration file or a small set of labels, reloaded directly, with no control plane in between. Many platforms run Envoy underneath Istio or Envoy Gateway without anyone writing the configuration this manual teaches. Knowing the model still helps you read `config_dump` output when something built on top of Envoy misbehaves.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `envoy --mode validate -c envoy.yaml` | Validate a configuration file without starting the proxy |
| `envoy -c envoy.yaml` | Start Envoy with a static configuration |
| `kubectl -n field-envoy port-forward deploy/field-envoy 9901:9901` | Reach a pod's loopback admin interface from your workstation |
| `kubectl -n field-envoy rollout restart deployment/field-envoy` | Start new pods after a ConfigMap change |
| `curl http://127.0.0.1:9901/ready` | Confirm every listener is bound and initialized (`LIVE`) |
| `curl http://127.0.0.1:9901/config_dump` | Show the running configuration |
| `curl http://127.0.0.1:9901/clusters` | Show every cluster's endpoints and `health_flags` |
| `curl http://127.0.0.1:9901/stats/prometheus` | Stats in Prometheus text format, labeled by `envoy_cluster_name` |
| `curl http://127.0.0.1:9901/server_info` | Build version and uptime |

| Response Flag | Status | Meaning |
| --- | --- | --- |
| `UH` | 503 | No endpoint Envoy will choose (none resolved, or all unhealthy with panic routing off) |
| `UF` | 503 | Could not connect to the endpoint |
| `UO` | 503 | Circuit breaker limit reached |
| `UT` | 504 | Route timeout expired (15s default) |
| `NR` | 404 | No virtual host or route matched |

| Setting | Default | Meaning |
| --- | --- | --- |
| Admin interface address | None; no admin interface unless you set one | Bind to loopback; never `0.0.0.0`. A private address alone is not access control |
| Cluster type `STRICT_DNS` | Resolves DNS continuously | One endpoint per address in the DNS answer; use a headless Service for per-pod endpoints |
| Cluster type `STATIC` | Fixed address, no resolution | For an address that does not change |
| Route matching order | First match wins | Specific matches must precede general ones |
| `common_lb_config.healthy_panic_threshold` | 50 percent | Below it, Envoy routes to all endpoints regardless of health; `0` disables panic mode |
| Route `timeout` | 15s | Time for the backend to send its full response |
| Circuit breaker `max_connections`, `max_pending_requests`, `max_requests` | 1024 each | Per-cluster caps before a request fails fast |
| Circuit breaker `max_retries` | 3 | Outstanding retries across a cluster |
| Outlier detection `consecutive_5xx` | 5 | Consecutive 5xx responses that trigger an ejection decision |
| Outlier detection `interval` | 10s | How often periodic analysis and unejection run |
| Outlier detection `base_ejection_time` | 30s | Base for the ejection duration, which grows with repeated ejections |
| Outlier detection `max_ejection_percent` | 10 | Ceiling on how much of a cluster may be ejected at once |
| `--drain-time-s` | 600 | Seconds the old process drains during a hot restart |
| `--parent-shutdown-time-s` | 900 | Seconds before the old process is shut down during a hot restart |

## Sources

- [Envoy 1.40.2 release](https://www.envoyproxy.io/docs/envoy/v1.40.2/version_history/v1.40/v1.40.2): the version this manual pins and its supported release lines.
- [CNCF announces Envoy graduation](https://www.cncf.io/announcements/2018/11/28/cncf-announces-envoy-graduation/): the 2018-11-28 graduation date and criteria.
- [Envoy architecture overview](https://www.envoyproxy.io/docs/envoy/v1.40.2/intro/arch_overview/arch_overview): the listener, filter chain, route and cluster model, and static versus dynamic (xDS) configuration.
- [Envoy static configuration quick start](https://www.envoyproxy.io/docs/envoy/v1.40.2/start/quick-start/configuration-static): the minimal static configuration structure this manual's examples build on.
- [HTTP connection manager](https://www.envoyproxy.io/docs/envoy/v1.40.2/configuration/http/http_conn_man/http_conn_man): route matching order and virtual host configuration.
- [Service discovery](https://www.envoyproxy.io/docs/envoy/v1.40.2/intro/arch_overview/upstream/service_discovery): `STRICT_DNS` versus `STATIC` clusters, and one endpoint per DNS address.
- [Health checking](https://www.envoyproxy.io/docs/envoy/v1.40.2/intro/arch_overview/upstream/health_checking): active health checks on cluster endpoints.
- [Panic threshold](https://www.envoyproxy.io/docs/envoy/v1.40.2/intro/arch_overview/upstream/load_balancing/panic_threshold) and [Cluster API](https://www.envoyproxy.io/docs/envoy/v1.40.2/api-v3/config/cluster/v3/cluster.proto): the 50 percent default, routing to all hosts in panic, `healthy_panic_threshold` and `fail_traffic_on_panic`.
- [TLS transport socket API](https://www.envoyproxy.io/docs/envoy/v1.40.2/api-v3/extensions/transport_sockets/tls/v3/tls.proto): `DownstreamTlsContext`, terminating TLS and requiring client certificates on a listener.
- [Administration interface](https://www.envoyproxy.io/docs/envoy/v1.40.2/operations/admin): the `/ready`, `/config_dump`, `/clusters`, `/stats/prometheus` and `/server_info` endpoints used in this manual.
- [Access logging](https://www.envoyproxy.io/docs/envoy/v1.40.2/configuration/observability/access_log/usage): the `access_log` setting and the default access log format.
- [Access log format and response flags](https://www.envoyproxy.io/docs/envoy/v1.40.2/configuration/advanced/substitution_formatter): the response flags (`UH`, `UF`, `UO`, `URX`, `UT`, `NR`) and the status code each one goes with.
- [Route components](https://www.envoyproxy.io/docs/envoy/v1.40.2/api-v3/config/route/v3/route_components.proto): `WeightedCluster` for [Split Traffic Between Two Clusters](#split-traffic-between-two-clusters), the deprecation of `total_weight`, and the 15-second default route timeout.
- [Circuit breaking](https://www.envoyproxy.io/docs/envoy/v1.40.2/intro/arch_overview/upstream/circuit_breaking): the `max_connections`, `max_pending_requests`, `max_requests` and `max_retries` thresholds and their overflow counters.
- [Outlier detection](https://www.envoyproxy.io/docs/envoy/v1.40.2/api-v3/config/cluster/v3/outlier_detection.proto): the `consecutive_5xx`, `interval`, `base_ejection_time` and `max_ejection_percent` defaults used in [Set Circuit Breakers and Outlier Detection](#set-circuit-breakers-and-outlier-detection).
- [Hot restart Python wrapper](https://www.envoyproxy.io/docs/envoy/v1.40.2/operations/hot_restarter): `hot-restarter.py`, its signals, and the `RESTART_EPOCH` variable.
- [Command line options](https://www.envoyproxy.io/docs/envoy/v1.40.2/operations/cli): `--mode validate`, `--restart-epoch`, the `--drain-time-s` and `--parent-shutdown-time-s` defaults, and the 10-second `--file-flush-interval-msec` default.
- [Envoy Gateway v1.10 release](https://gateway.envoyproxy.io/news/releases/v1.10/): the release this manual's Envoy Gateway section describes, its Gateway API version and its Envoy Proxy version.
- [Envoy Gateway Helm installation](https://gateway.envoyproxy.io/docs/install/install-helm/): the official `gateway-helm` OCI chart and install command.
