---
title: "HAProxy Field Manual"
description: "Run HAProxy as a TCP and HTTP load balancer: backend pools, health checks, TLS, client addresses, rate limits, draining servers through the runtime API, and the failures you meet most."
sidebar:
  label: "HAProxy"
  order: 23
---

Download the [HAProxy PDF](/field-manuals/haproxy.pdf) for offline use, the [EPUB](/field-manuals/epub/haproxy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#haproxy-field-manual).

## About This Manual

This manual covers open source HAProxy on Linux as a load balancer and reverse proxy: the configuration model, backend pools and health checks, routing, TLS termination and passthrough, client addresses, timeouts, rate limits, the runtime API, draining servers, observability, reloads and the failures you meet most. It leaves out certificate fundamentals (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)), client certificate design (see the [mTLS and X.509 Field Manual](/docs/mtls_x509/)), the HAProxy Kubernetes ingress controller and the commercial HAProxy Enterprise product. You need a Linux host where you can use `sudo`, `curl` and `socat`, two test backends, and a basic grasp of [networking](/docs/networking/) and [systemd](/docs/linux_systemd/).

It was written against the **HAProxy 3.4 LTS** branch (3.4.9, released 2026-11-26). Everything shown also works on 3.2 LTS, except where a note says otherwise. Keywords, defaults and runtime commands were checked against the HAProxy 3.4 configuration manual and management guide on 2026-12-12, and the configurations were syntax-checked and the lab run on an HAProxy 3.0 container. [Deploy HAProxy](#deploy-haproxy) pins the same `haproxy:3.4.9` image in its manifest and Compose examples, and uses the official `haproxytech/haproxy` chart at version 1.32.0 for the Helm option. The `$` is the shell prompt; do not type it. Example names use `example.internal` and addresses come from the documentation range `192.0.2.0/24`.

## What It Is

HAProxy is a load balancer: a process that accepts client connections and spreads them across a pool of backend servers, removing servers that fail health checks and adding them back when they recover. It is built for that one job, so it exposes detailed control over queues, timeouts, health checks and connection state, and it can change server state while running without a reload.

It works at two layers. In **HTTP mode** it parses each request, so it can route by host or path, add or remove headers, and log status codes. In **TCP mode** it relays bytes without reading them, which suits databases, message brokers or TLS that must reach the backend unopened.

The configuration names its parts after the path a connection takes. A **frontend** listens on an address and decides where traffic goes. A **backend** is a pool of servers with a balancing algorithm and health checks. Here is a request to `http://app.example.internal/api/orders` through the configuration you build in this manual:

1. The `field_web` frontend accepts the connection on port 8080.
2. Its rules see the host `app.example.internal` and the path prefix `/api/`, and select the `field_api_pool` backend.
3. The backend picks a server that passed its last health checks, using the balancing algorithm.
4. HAProxy forwards the request, waits for the response within its timeouts and relays it to the client.
5. It writes one log line with the timings of each phase and a code that says how the request ended.

## Install and Choose a Branch

HAProxy publishes two branches a year. Even-numbered branches (3.0, 3.2, 3.4) are **long-term support (LTS)** releases maintained for five years; odd-numbered branches (3.3, 3.5) are **stable** releases maintained for about fifteen months that carry newer features sooner. As of this check, 3.4 is the newest LTS (end of life 2031-Q2), 3.2 and 3.0 are still maintained LTS branches, and 3.5.0 was released on 2026-12-02. The [haproxy.org](https://www.haproxy.org/) home page lists every branch with its latest version and end of life. Run an LTS branch unless you need a feature that only a stable branch has.

Distribution packages often carry an older LTS. The HAProxy project links current packages for Debian and Ubuntu and publishes container images tagged by branch, such as `haproxy:3.4`.

Install the distribution package on Debian or Ubuntu:

```console
$ sudo apt install haproxy
```

Install it on RHEL, Fedora or a rebuild:

```console
$ sudo dnf install haproxy
```

Show the version, build options and features:

```console
$ haproxy -vv
```

Check this output before you copy a configuration from elsewhere. Features such as the Prometheus exporter or QUIC exist only when the binary was built with them.

## Read the Configuration Sections

An HAProxy configuration is a list of sections, each starting with a keyword at the left margin. Each section has one job:

| Section | Purpose |
| --- | --- |
| `global` | Process-wide settings: logging, the runtime socket, limits, TLS defaults |
| `defaults` | Settings inherited by every following proxy section |
| `frontend` | Listening addresses and the rules that pick a backend |
| `backend` | A server pool, its balancing algorithm and its health checks |
| `listen` | A frontend and backend combined in one section |
| `resolvers` | DNS servers used to resolve server names at run time |
| `peers` | Other HAProxy instances that share stick-table data |

Read the `defaults` section before you interpret a backend. A `mode`, timeout or log option set there applies to every section below it and often explains behavior that is not visible next to the server line.

## Validate a Local HTTP Configuration

A small configuration that answers by itself lets you prove HAProxy runs before any backend is involved. This one listens only on loopback port 8080, answers `/healthz` and returns 404 for everything else.

Save it as `/tmp/haproxy-field.cfg`:

```haproxy
global
    log stdout format raw local0

defaults
    mode http
    log global
    option httplog
    timeout connect 3s
    timeout client 30s
    timeout server 30s

frontend field_lab
    bind 127.0.0.1:8080
    http-request return status 200 content-type text/plain string ready if { path /healthz }
    http-request return status 404
```

Check the file. A valid file prints nothing and exits with status 0:

```console
$ haproxy -c -f /tmp/haproxy-field.cfg
```

The next command starts HAProxy in the foreground; it fails if something already listens on port 8080.

Run the lab in its own terminal:

```console
$ haproxy -db -f /tmp/haproxy-field.cfg
```

From a second terminal, request the health endpoint:

```console
$ curl --fail --show-error http://127.0.0.1:8080/healthz
```

The body is `ready`, and the first terminal shows the log line. Request another path and confirm a 404. Stop the lab with Ctrl-C.

## Deploy HAProxy

The rest of this manual builds one `haproxy.cfg` by hand. This section covers delivering that
file: with the project's own Helm chart, with plain manifests, or with Docker Compose. All
three apply, since HAProxy is one binary that reads one configuration file wherever it runs.

### On Kubernetes With Helm

Choose Helm when you run HAProxy as a standalone load balancer inside the cluster, separate
from the HAProxy Kubernetes Ingress Controller this manual does not cover. HAProxy
Technologies, the company behind HAProxy, publishes the official chart,
[`haproxytech/haproxy` on Artifact Hub](https://artifacthub.io/packages/helm/haproxytech/haproxy).
A second chart in the same repository, `haproxytech/kubernetes-ingress`, deploys the Ingress
controller instead; do not confuse the two when you add the repository.

Add the chart repository:

```console
$ helm repo add haproxytech https://haproxytech.github.io/helm-charts
```

Update it:

```console
$ helm repo update haproxytech
```

Save a `values.yaml` with the settings you change. The chart's own appVersion tracks the
newest stable release (3.5.0 at this check); pin `image.tag` to the LTS branch this manual
covers, and supply `config` with the `haproxy.cfg` body from [Add a Backend
Pool](#add-a-backend-pool):

```yaml
# values.yaml
replicaCount: 2
image:
  tag: "3.4.9"               # chart 1.32.0 defaults to appVersion 3.5.0, the newest stable branch
service:
  type: ClusterIP
config: |
  global
      log stdout format raw local0

  defaults
      mode http
      log global
      option httplog
      timeout connect 3s
      timeout client 30s
      timeout server 30s

  frontend fe_main
      bind *:8404
      default_backend be_main

  backend be_main
      balance roundrobin
      server app1 127.0.0.1:9000 check
```

Install it, pinned to the chart version you rendered, into a named namespace:

```console
$ helm install field-haproxy haproxytech/haproxy --version 1.32.0 --namespace field-lb --create-namespace -f values.yaml
```

Confirm the pods are running:

```console
$ kubectl -n field-lb get pods -l app.kubernetes.io/instance=field-haproxy
```

Check the frontend through a port-forward:

```console
$ kubectl -n field-lb port-forward svc/field-haproxy 8404:8404
```

### On Kubernetes With Manifests

Manifests suit a small, fixed configuration you want to read as one file. Save this as
`haproxy-manifests.yaml`, with a readiness check at the TCP layer, since
[Make Health Checks Answer the Right Question](#make-health-checks-answer-the-right-question)
covers choosing an HTTP check once you add one to `haproxy.cfg`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: field-lb
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: field-haproxy-cfg
  namespace: field-lb
data:
  haproxy.cfg: |
    global
        log stdout format raw local0

    defaults
        mode http
        log global
        option httplog
        timeout connect 3s
        timeout client 30s
        timeout server 30s

    frontend fe_main
        bind *:8080
        default_backend be_main

    backend be_main
        balance roundrobin
        option httpchk
        http-check send meth GET uri /healthz
        http-check expect status 200
        server app1 field-app.field-web.svc.cluster.local:8080 check inter 3s fall 3 rise 2
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: field-haproxy
  namespace: field-lb
spec:
  replicas: 2
  selector:
    matchLabels:
      app: field-haproxy
  template:
    metadata:
      labels:
        app: field-haproxy
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 99
        runAsGroup: 99
      containers:
        - name: haproxy
          image: haproxy:3.4.9
          ports:
            - containerPort: 8080
          resources:
            requests:
              cpu: 100m
              memory: 64Mi
          readinessProbe:
            tcpSocket:
              port: 8080
          livenessProbe:
            tcpSocket:
              port: 8080
          volumeMounts:
            - name: conf
              mountPath: /usr/local/etc/haproxy
              readOnly: true
      volumes:
        - name: conf
          configMap:
            name: field-haproxy-cfg
---
apiVersion: v1
kind: Service
metadata:
  name: field-haproxy
  namespace: field-lb
spec:
  selector:
    app: field-haproxy
  ports:
    - port: 80
      targetPort: 8080
```

The official image runs as UID 99 when it does not need to bind a port below 1024, which is
why the frontend listens on 8080 rather than 80. Apply it:

```console
$ kubectl apply -f haproxy-manifests.yaml
```

Confirm the pods are running:

```console
$ kubectl -n field-lb get pods
```

### With Docker Compose

Compose suits a single host fronting a small pool of backends. The configuration lives in a
named volume, so an operator can update `haproxy.cfg` and recreate the container without
touching the image:

```yaml
services:
  haproxy:
    image: haproxy:3.4.9
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - field_haproxy_cfg:/usr/local/etc/haproxy:ro
    healthcheck:
      test: ["CMD", "bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8080"]
      interval: 30s
      timeout: 3s
      retries: 3

volumes:
  field_haproxy_cfg:
```

The image carries no `curl` or `wget`, so the healthcheck opens a TCP connection to the
frontend with `bash`'s `/dev/tcp` instead; it proves the port accepts connections, not that a
backend answers behind it. Copy a `haproxy.cfg` with a `/healthz` route, like the one in
[Validate a Local HTTP
Configuration](#validate-a-local-http-configuration), into the `field_haproxy_cfg` volume,
then start the service:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Prove it answers:

```console
$ curl --fail --show-error http://127.0.0.1:8080/healthz
```

Each of these is a lab starting point. For production, add TLS as shown in [Terminate TLS at
HAProxy](#terminate-tls-at-haproxy), keep certificates and the runtime socket's credentials out
of the image as [the Secrets manual](/docs/secrets/) describes, and run more than the single
replica these examples start.

## Add a Backend Pool

With the process proven, give it real servers. Replace the lab frontend with a frontend that sends traffic to a pool of two servers. This fragment assumes both servers answer `/healthz` on port 8080:

```haproxy
frontend field_web
    bind 127.0.0.1:8080
    default_backend field_apps

backend field_apps
    balance roundrobin
    option httpchk
    http-check send meth GET uri /healthz ver HTTP/1.1 hdr Host app.example.internal
    http-check expect status 200
    server app1 192.0.2.11:8080 check inter 3s fall 3 rise 2
    server app2 192.0.2.12:8080 check inter 3s fall 3 rise 2
```

`check` turns on health checks. Without `option httpchk` a check only opens a TCP connection; with it, HAProxy sends the request that `http-check send` describes. The defaults are a check every 2 seconds (`inter`), 3 failures to mark a server down (`fall`) and 2 successes to bring it back (`rise`). Tune them from how long the application takes to start and to fail; very short intervals make servers flap.

Test the health endpoint directly from the HAProxy host:

```console
$ curl --fail --show-error -H 'Host: app.example.internal' http://192.0.2.11:8080/healthz
```

Then test through HAProxy. A direct success does not prove the check uses the same host, path and protocol.

### Pick an Algorithm for the Workload

`roundrobin`, the default, suits short, similar requests. `leastconn` sends each new connection to the server with the fewest active ones, which suits long sessions such as database or WebSocket connections. Hash-based methods (`source`, `uri`, `hdr(<name>)`) send the same key to the same server, which helps caches but depends on a stable key. Balanced connection counts do not mean balanced CPU or database load, so measure before you change algorithms, and change one thing at a time.

### Understand What Stickiness Costs

Cookie or stick-table persistence keeps a client on one server. It can hide session state that belongs in a shared store, and it concentrates load when servers leave the pool. Test both normal requests and failover: a user who loses the session when moved to another server has an application-state problem, not a load-balancer defect.

## Route by Host and Path

Once one pool works, you can split traffic between pools. An **ACL** (access control list) names a condition, and `use_backend` sends matching traffic to a pool. Rules are evaluated in order and the first match wins, so put specific routes before the fallback.

Inside an HTTP frontend, send API requests for one host to a separate pool:

```haproxy
acl field_host hdr(host) -i app.example.internal
acl field_api path_beg /api/
use_backend field_api_pool if field_host field_api
default_backend field_apps
```

Define `field_api_pool` as its own backend before you validate this. `hdr(host)` compares the whole header, so a client that sends `app.example.internal:8080` does not match; test the host with an explicit port, a nested API path and an unrelated host, and decide whether to strip the port with `hdr(host),field(1,:)`.

Send a request that should reach the API pool:

```console
$ curl --show-error -H 'Host: app.example.internal' http://127.0.0.1:8080/api/healthz
```

Confirm which pool answered from the backend logs or the HAProxy log line, which names the backend and server.

## Make Health Checks Answer the Right Question

A health check decides whether real users reach a server, so it must ask the right question. A TCP check proves the port accepts connections. An HTTP check proves the application answers one request. Neither proves every dependency works.

Point checks at a **readiness** endpoint: a cheap request that returns success when this instance can serve traffic. A deep check that calls the database and every downstream service on each interval multiplies load during an outage and can mark every server down at once because one shared dependency is slow. Monitor dependencies separately.

**Agent checks** (`agent-check`) let the server report its own state, such as a weight or a request to drain. Keep the agent port on a trusted network, because anyone who can answer it controls traffic to that server.

For each check, write down:

- The destination, protocol, host name, path and expected response.
- The interval and the `fall` and `rise` thresholds.
- How long a failed server may keep receiving traffic.
- What a recovering server must prove before it returns.
- Which dependencies are checked here and which are monitored elsewhere.

HAProxy 3.4 adds named `healthcheck` sections, so servers in several backends can share one check definition.

## Terminate TLS at HAProxy

When HAProxy terminates TLS, it holds the certificate and decrypts traffic, so HTTP rules work on HTTPS traffic. Certificate files and private CAs are covered in the [TLS and Certificates Field Manual](/docs/tls_certificates/); here you need one PEM file that contains the certificate, its intermediates and the private key, readable only by root and the HAProxy user.

This frontend terminates client TLS and sends requests to the pool from the previous section:

```haproxy
frontend field_tls
    bind :443 ssl crt /etc/haproxy/tls/server.pem
    mode http
    http-request set-header X-Forwarded-Proto https
    default_backend field_apps
```

Without an `alpn` setting, an HTTPS `bind` offers HTTP/2 and HTTP/1.1. Keep the package's default ciphers and protocol versions unless a written policy requires something else; a cipher string copied from an old configuration can disable newer protections.

To encrypt the backend connection and verify the backend certificate, replace the server line with:

```haproxy
server app1 192.0.2.11:8443 ssl verify required ca-file /etc/haproxy/tls/backend-ca.pem verifyhost app.example.internal check check-sni app.example.internal
```

`verify required` is already the default for servers (`ssl-server-verify required`), but writing it keeps the intent visible. Since 3.3, HAProxy sends the request's `Host` header as SNI and checks the backend certificate against that name; on 3.2 and earlier, add `sni req.hdr(host)` to get the same behavior. `verifyhost` gives the name to check when no SNI is sent, and `check-sni` sets the SNI for health checks, which have no request to copy it from. A certificate from a trusted CA with the wrong name must fail.

## Require a Client Certificate

Mutual TLS makes the client prove possession of a private key whose certificate chains to a CA you trust. Choosing that CA, the certificate fields and rotation belongs to the [mTLS and X.509 Field Manual](/docs/mtls_x509/). In HAProxy, add the client CA and mandatory verification to the `bind` line:

```haproxy
bind :443 ssl crt /etc/haproxy/tls/server.pem ca-file /etc/haproxy/tls/client-ca.pem verify required
```

Send a request with a lab client identity:

```console
$ curl --fail --show-error --cacert lab-root.pem --cert client-chain.pem --key client.key https://app.example.internal/
```

Also test with no certificate and with one from an unrelated CA; both must fail. The application still decides what each accepted identity may do. If you pass the identity to the backend in a header, use `http-request set-header` so any client-sent value is replaced, and block direct access to the backend.

## Pass TLS Through Instead

Sometimes the backend must terminate TLS itself, for example when it requires the client certificate or when HAProxy must never see the plaintext. In TCP mode HAProxy can still route by the **SNI** (Server Name Indication), the host name the client sends unencrypted at the start of the TLS handshake, without decrypting anything.

A passthrough frontend and pool:

```haproxy
frontend field_passthrough
    bind :8443
    mode tcp
    option tcplog
    timeout client 1m
    tcp-request inspect-delay 5s
    tcp-request content accept if { req.ssl_hello_type 1 }
    use_backend field_tls_pool if { req.ssl_sni -i app.example.internal }
    default_backend field_tls_pool

backend field_tls_pool
    mode tcp
    timeout server 1m
    server app1 192.0.2.11:443 check
```

`option tcplog` replaces the `option httplog` inherited from `defaults`, which HAProxy warns about in TCP mode. The inspect delay gives the client time to send its first handshake message before the SNI rule runs. Here a missing or unknown SNI falls through to the same pool; in production, decide explicitly what happens to it. Clients using Encrypted ClientHello do not expose a usable name, so they need another design.

Do not add `ssl` to these server lines. That would wrap the client's TLS stream inside a second TLS session instead of passing it through. SNI routing is a traffic decision, not authentication.

## Preserve Client Addresses Intentionally

Behind a proxy, a backend sees the proxy's address as the client. Two mechanisms carry the real address forward, and each is a trust decision.

For HTTP, the `X-Forwarded-For` header carries it. `option forwardfor` makes HAProxy add the client address it sees. Any proxy behind HAProxy must trust that header only on connections from HAProxy.

For any TCP protocol, the **PROXY protocol** sends a short preamble with the original addresses before the application data. Both ends must agree to use it: a receiver that does not expect the preamble sees garbage, and a receiver that expects it rejects ordinary clients. This server option sends version 2 of the preamble:

```haproxy
server app1 192.0.2.11:443 send-proxy-v2 check
```

Enable it only when the receiver is configured to accept it. In the other direction, a HAProxy `bind ... accept-proxy` listener must be reachable only from trusted senders, or any client can claim any source address. If a policy keys on the client address, a change in address handling is also a policy change; test it with a forged header from an untrusted host.

## Set Timeouts by Failure Phase

Each timeout bounds one kind of wait. Raising all of them together turns fast failures into long queues without fixing anything, so change the one that matches the phase that failed.

| Timeout | What It Bounds |
| --- | --- |
| `connect` | Opening a connection to a server |
| `client` | Inactivity on the client side |
| `server` | Inactivity on the server side, including waiting for response headers |
| `http-request` | Receiving the complete request headers, however slowly they trickle in; expiry returns 408 |
| `http-keep-alive` | Waiting for the next request on an idle connection |
| `queue` | Waiting for a free connection slot on a busy server |
| `tunnel` | Inactivity after a connection becomes a tunnel, such as a WebSocket |

Set `timeout http-request` to a few seconds; without it, a client that sends one byte at a time can hold a connection open as long as `timeout client` allows. Align proxy deadlines with the application and its callers. When a caller gives up first, the application may still finish a write, and a retry from the caller can repeat it unless the application is idempotent. For streams, test an idle period as well as continuous data.

## Use Stick Tables for Bounded Rate State

A **stick table** is an in-memory table of keys, such as client addresses, with counters attached. It lets HAProxy limit request rates without any external store. Pick a key that matches the actor you mean to limit; a source address can stand for many users behind one gateway.

This HTTP frontend fragment tracks the request rate per source address over 10 seconds and rejects clients above 100 requests in that window:

```haproxy
stick-table type ip size 100k expire 30s store http_req_rate(10s)
http-request track-sc0 src
http-request deny deny_status 429 if { sc_http_req_rate(0) gt 100 }
```

A new limit can reject legitimate traffic. Measure normal request patterns first, and treat these numbers as an example, not a recommendation.

Each HAProxy instance keeps its own table, so two instances allow twice the rate. A `peers` section replicates tables between instances, but replication is asynchronous; test restarts and network partitions before you rely on it for a strict quota.

## Protect and Use the Runtime Socket

The **runtime API** lets you read statistics and change server state in the running process without a reload. It listens on a socket that you configure in `global`. A socket at `level admin` can take servers out of service, so keep it local and readable only by root.

```haproxy
stats socket /run/haproxy/admin.sock mode 600 level admin
```

Most packages create `/run/haproxy` for you. Do not loosen the socket's mode so a monitoring agent can connect; give the agent its own socket at `level user` or use the metrics endpoint described later.

Show process information:

```console
$ echo 'show info' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Show per-server statistics as CSV:

```console
$ echo 'show stat' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Runtime changes live only in the running process. A reload or restart reverts them to the configuration file, so record every runtime change and decide whether it belongs in the file.

## Drain a Server Before Maintenance

Draining stops sending new work to a server while its current sessions finish. In `drain` state the server leaves load balancing but still receives health checks and new connections from clients already persisted to it. `maint` state stops all traffic and checks.

Before you start, confirm the remaining servers can carry the load and note the target's current sessions. Never drain the last healthy server.

The next command changes traffic distribution. Put the server in drain state:

```console
$ echo 'set server field_apps/app1 state drain' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Watch `show stat` until the server's current sessions reach zero, rather than waiting a fixed time.

After maintenance, check the server directly, then return it to service:

```console
$ echo 'set server field_apps/app1 state ready' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Confirm the health check passes and run a real transaction. An empty response from the socket means the command was accepted, not that the application works.

## Observe the Service

Logs, server state and queue depth together tell you where a request spent its time. With `option httplog`, each request produces a line like this one from the lab:

```text
127.0.0.1:39262 [09/Dec/2026:21:28:11.893] field_lab field_lab/<NOSRV> 0/-1/-1/-1/0 404 56 - - LR-- 1/1/0/0/0 0/0 "GET /x HTTP/1.1"
```

The five timers `0/-1/-1/-1/0` are, in milliseconds, `TR` (receiving the request), `Tw` (waiting in queues), `Tc` (connecting to the server), `Tr` (waiting for the server's response headers) and `Ta` (the whole request); `-1` means the phase never happened. The four-character **termination state** (`LR--`) says how the session ended: the first character is who or what ended it, the second is the phase it was in. Common codes:

| Code | Meaning |
| --- | --- |
| `----` | Normal completion |
| `LR--` | HAProxy answered locally, as the lab does |
| `SC--` | The server refused the connection or was unreachable |
| `sC--` | `timeout connect` expired |
| `sH--` | `timeout server` expired before response headers arrived |
| `cD--` | `timeout client` expired during data transfer |
| `CD--` | The client closed the connection during data transfer |

A termination code points at a phase, not a root cause; collect the backend and network evidence before you restart anything.

If `haproxy -vv` shows `Built with the Prometheus exporter as a service`, expose metrics on a local listener:

```haproxy
frontend field_metrics
    bind 127.0.0.1:8405
    mode http
    http-request use-service prometheus-exporter if { path /metrics }
    http-request deny
```

Read the endpoint:

```console
$ curl --fail --show-error http://127.0.0.1:8405/metrics
```

Metrics and the stats page reveal topology and server state, so keep them on a management network. The [Prometheus Field Manual](/docs/prometheus/) covers scraping them.

## Reload Without Dropping Connections

A reload applies a new configuration without closing the listening sockets. Packaged services run HAProxy in **master-worker mode** (`-Ws`): on reload, the master starts new workers with the new configuration and hands them the listening sockets, while old workers finish their existing connections and exit. Long-lived connections can keep old workers alive for a long time; `hard-stop-after` in `global` sets an upper bound.

Read the service definition to see how your package reloads:

```console
$ systemctl cat haproxy
```

Check the new configuration:

```console
$ sudo haproxy -c -f /etc/haproxy/haproxy.cfg
```

A reload applies the change to all new connections. On a redundant pair, change one instance first, and keep the previous configuration.

Reload the service:

```console
$ sudo systemctl reload haproxy
```

Then check new connections, existing sessions, the process list and the logs. To roll back, restore the previous file, check it and reload again. A proxy rollback does not undo a database or backend change made at the same time.

## Kubernetes and Disconnected Sites

In [Kubernetes](/docs/kubernetes/), HAProxy usually runs as an ingress controller that turns Kubernetes resources into HAProxy configuration. The resources and annotations it accepts belong to the controller's version, not to the HAProxy binary, so debug generated configuration with the controller's documentation.

On a site without internet access, carry the exact package or image, its dependencies, certificates, trust bundles, the configuration and the rollback set, with checksums. Record every DNS name HAProxy resolves at startup; an unresolvable server name stops it from starting unless the server uses `init-addr` options that allow it. Test a cold start while disconnected, and keep expiry and backend-failure alerts inside the site.

## When It Breaks

Find the phase and component that failed, using the log line's timers and termination state, before you change any policy.

### 503 Service Unavailable

No server in the backend could take the request: all are down, in maintenance or at their connection limit. Run `show stat` and check each server's status and last check result. Fix the failing check or the server; do not force servers up to silence the error.

### 504 Gateway Timeout

The server did not send response headers within `timeout server`; the log shows `sH--`. Compare `Tr` with the application's own timings and its database waits before you raise the timeout. Check `Tw` too: long queue times mean the pool is short of capacity.

### 502 Bad Gateway

The server closed the connection or sent an invalid response. Look for `SH--` or `PH--` in the log, then check the backend's logs and whether it speaks the protocol HAProxy expects, for example TLS when the server line lacks `ssl`.

### TLS Handshake Fails

Test with `openssl s_client` against the frontend and check the name, chain, key and, for mutual TLS, the client certificate, as shown in the [TLS and Certificates Field Manual](/docs/tls_certificates/). For backend TLS, check that the certificate matches the SNI or `verifyhost` name. Do not set `verify none` as a fix.

### The Helm Install Runs a Different HAProxy Version Than Expected

Symptom: `kubectl -n <namespace> exec <pod> -- haproxy -vv` on a chart-managed pod reports a
newer version than the one you tested with on the command line. Cause: the chart's own
`appVersion` tracks the newest stable branch, not the LTS branch the rest of this manual
pins. Check the image the chart actually requested:

```console
$ kubectl -n <namespace> get pod <pod> -o jsonpath='{.spec.containers[0].image}'
```

Set `image.tag` explicitly in `values.yaml` to the LTS release you want, as [On Kubernetes
With Helm](#on-kubernetes-with-helm) shows, and reinstall or upgrade the release.

### Servers Flap Between Up and Down

The check is too strict, too fast or testing the wrong thing. Compare the exact check request with what the application expects, including the Host header, and widen `inter` or `fall` only after you know the cause. A TCP-only check that passes while the application fails is the opposite problem.

### CLOSE_WAIT Connections Grow

A socket in CLOSE_WAIT means the other side closed the connection and the local process has not. Find which process owns the sockets with `sudo ss -tanp state close-wait` before you blame HAProxy; it is often the application.

### Backends See the Wrong Client Address

Either the forwarding header is missing or untrusted, or the PROXY protocol setting differs between sender and receiver. Check what the backend receives and fix the trust configuration on both ends.

### Old Processes Remain After a Reload

Old workers stay until their connections close. Check for long-lived sessions such as WebSockets with `show sess` on the runtime socket, and set `hard-stop-after` rather than killing processes by hand.

## Choosing nginx, HAProxy or Traefik

All three proxies terminate TLS, route by host and path, balance across backends and check backend health, so the choice is rarely about a missing feature. Choose by where your routes come from and what else the proxy must do. nginx suits a host that also serves static files, caches responses or carries many hand-written virtual hosts; see the [nginx Field Manual](/docs/nginx/). HAProxy suits a dedicated load balancer: TCP and HTTP balancing with detailed health checks, connection queues, stick-table rate limits and a runtime API that drains or adds servers without a reload. Traefik suits platforms where services appear and disappear, because it builds routes from container labels or Kubernetes resources and can obtain ACME certificates itself; the price is that routing lives in labels, custom resources and provider state rather than in one file you read top to bottom; see the [Traefik Field Manual](/docs/traefik/). If your team already runs one of them well, staying with it usually beats switching for a single feature.

## Quick Reference

| Task | Command |
| --- | --- |
| Version, build options and features | `haproxy -vv` |
| Check a configuration | `haproxy -c -f /etc/haproxy/haproxy.cfg` |
| Run in the foreground | `haproxy -db -f <file>` |
| Service definition | `systemctl cat haproxy` |
| Reload after a check | `sudo systemctl reload haproxy` |
| Send a runtime command | `echo '<command>' \| sudo socat stdio unix-connect:/run/haproxy/admin.sock` |
| Deploy with the official Helm chart | `helm install field-haproxy haproxytech/haproxy --version 1.32.0 -n field-lb --create-namespace -f values.yaml` |
| Deploy with plain manifests | `kubectl apply -f haproxy-manifests.yaml` |
| Deploy with Compose | `docker compose up -d` |

| Runtime Command | Effect |
| --- | --- |
| `show info` | Process version, uptime and limits |
| `show stat` | Per-frontend, backend and server statistics as CSV |
| `show servers state <backend>` | Server addresses and states |
| `show sess` | Current sessions |
| `set server <backend>/<server> state drain` | Stop new load-balanced traffic |
| `set server <backend>/<server> state maint` | Stop all traffic and checks |
| `set server <backend>/<server> state ready` | Return to service |

| Setting | Default |
| --- | --- |
| `inter` / `fall` / `rise` | 2s / 3 / 2 |
| `option httpchk` request | `OPTIONS /` over HTTP/1.0 |
| `balance` | `roundrobin` |
| `ssl-server-verify` | `required` |
| HTTPS `bind` ALPN | `h2,http/1.1` |

## Sources

- [HAProxy home page](https://www.haproxy.org/): branches, LTS status, latest versions, release and end-of-life dates.
- [HAProxy 3.4 configuration manual](https://docs.haproxy.org/3.4/configuration.html): every keyword, default and log field used above, including `sni-auto`, `verifyhost`, `check-sni`, timeouts, stick tables and termination states.
- [HAProxy 3.4 management guide](https://docs.haproxy.org/3.4/management.html): command-line flags, master-worker reloads and the runtime API commands.
- [HAProxy 3.2 configuration manual](https://docs.haproxy.org/3.2/configuration.html): behavior on the previous LTS branch.
- [HAProxy documentation index](https://docs.haproxy.org/): configuration manuals and management guides for every branch.
- [`haproxytech/haproxy` Helm chart](https://artifacthub.io/packages/helm/haproxytech/haproxy): the official chart from HAProxy Technologies, its `config` value and default appVersion.
- [Prometheus exporter README](https://github.com/haproxy/haproxy/blob/master/addons/promex/README): build option and exported metrics.
- [The PROXY protocol specification](https://www.haproxy.org/download/3.4/doc/proxy-protocol.txt): versions 1 and 2 of the preamble.
