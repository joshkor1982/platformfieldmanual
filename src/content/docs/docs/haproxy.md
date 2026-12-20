---
title: "HAProxy Field Manual"
description: "Run HAProxy as a TCP and HTTP load balancer: backend pools, health checks, TLS, client addresses, rate limits, draining servers through the runtime API, and the failures you meet most."
sidebar:
  label: "HAProxy"
  order: 32
---

Download the [HAProxy PDF](/field-manuals/haproxy.pdf) for offline use, the [EPUB](/field-manuals/epub/haproxy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#haproxy-field-manual).

## About This Manual

This manual covers open source HAProxy on Linux as a load balancer and reverse proxy: the configuration model, backend pools and health checks, routing, TLS termination and passthrough, client addresses, timeouts, rate limits, the runtime API, draining servers, observability, reloads and the failures you meet most. It leaves out certificate basics (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)), client certificate design (see the [mTLS and X.509 Field Manual](/docs/mtls_x509/)), the HAProxy Kubernetes Ingress Controller and the commercial HAProxy Enterprise product. You need a Linux host where you can use `sudo`, `curl` and `socat`, two test backends, and a basic grasp of [networking](/docs/networking/) and [systemd](/docs/linux_systemd/).

The facts here were checked on 2026-12-12 against the HAProxy 3.4 configuration manual and management guide, for the **HAProxy 3.4 LTS** branch (3.4.9, released 2026-11-26). Everything shown also works on 3.2 LTS, except where a note says otherwise. The deploy examples pin the 3.4.9 image and version 1.32.0 of the official Helm chart. Where to start: if something is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes); to take a server out for maintenance, go to [Drain a Server Before Maintenance](#drain-a-server-before-maintenance); to build a load balancer from nothing, read from [Purpose and Scope](#purpose-and-scope) through [Add a Backend Pool](#add-a-backend-pool). The `$` is the shell prompt; do not type it. Example names use `example.internal`, and example addresses come from the documentation range `192.0.2.0/24`.

## Purpose and Scope

HAProxy is a load balancer: a process that accepts client connections and spreads them across a pool of backend servers. It removes servers that fail health checks and adds them back when they recover. It is also a **reverse proxy**, a server that accepts requests on behalf of other servers, so clients only ever talk to HAProxy. HAProxy is built for this one job. It gives detailed control over queues, timeouts, health checks and connection state, and it can change server state while it runs, without a reload.

It works at two layers. In **HTTP mode** it reads each request, so it can route by host name or path, add or remove headers, and log status codes. In **TCP mode** it relays bytes without reading them. TCP mode suits databases, message brokers, and TLS traffic that must reach the backend still encrypted.

The configuration names its parts after the path a connection takes. A **frontend** listens on an address and decides where traffic goes. A **backend** is a pool of **servers** with a balancing algorithm and health checks. Here is a request to `http://app.example.internal/api/orders` through the configuration you build in this manual:

1. The `field_web` frontend accepts the connection on port 8080.
2. Its rules see the host `app.example.internal` and the path prefix `/api/`, and select the `field_api_pool` backend.
3. The backend uses its balancing algorithm to pick a server that passed its recent health checks.
4. HAProxy forwards the request, waits for the response within its timeouts and sends the response to the client.
5. It writes one log line with the time spent in each phase and a code that says how the request ended.

The figure shows the same five steps, and the runtime socket that changes server state in the running process.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/haproxy-light.svg" alt="One request for app.example.internal/api/orders through HAProxy. 1: a client connects to the field_web frontend on port 8080. 2: the frontend's rules match the host app.example.internal and the path prefix /api/, and select the field_api_pool backend; any other request falls through to the default backend, field_apps. 3: the backend's balancing algorithm picks a server that passes its health checks, here api1 at 192.0.2.21 port 8080. 4: HAProxy forwards the request and returns the response within its timeouts. 5: it writes one log line with the time spent in each phase and a termination code. Separately, the admin runtime socket changes server state in the running process, for example draining app1 in field_apps, without a reload." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/haproxy-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The frontend only decides which backend gets the request; the backend picks the server. Requests that match no rule go to the default backend, and the runtime socket can drain a server there without a reload.</figcaption>
</figure>

## Install and Choose a Branch

Before you install, choose which release branch to run. HAProxy publishes two branches a year. Even-numbered branches (3.0, 3.2, 3.4) are **long-term support (LTS)** releases, maintained for five years. Odd-numbered branches (3.3, 3.5) are **stable** releases, maintained for about fifteen months, that get newer features sooner. On 2026-12-12, 3.4 is the newest LTS branch (end of life 2031-Q2), 3.2 and 3.0 are still maintained LTS branches, and 3.5.0 was released on 2026-12-02. The [haproxy.org](https://www.haproxy.org/) home page lists every branch with its latest version and end of life. Run an LTS branch unless you need a feature that only a stable branch has.

Distribution packages often carry an older LTS branch. The HAProxy project links current packages for Debian and Ubuntu, and the official container image is tagged by branch, such as `haproxy:3.4`.

Install the distribution package on Debian or Ubuntu:

```console
$ sudo apt install haproxy
```

Install it on RHEL, Fedora or a RHEL-compatible distribution such as AlmaLinux or Rocky Linux:

```console
$ sudo dnf install haproxy
```

Show the version, build options and features:

```console
$ haproxy -vv
```

The first line names the version. Read the rest before you copy a configuration from elsewhere: features such as the Prometheus exporter or **QUIC** (the UDP-based transport under HTTP/3) exist only when the binary was built with them, and `-vv` lists them.

## Read the Configuration Sections

Every task in this manual edits one file, so learn its shape first. An HAProxy configuration (`/etc/haproxy/haproxy.cfg` in the packages) is a list of sections. Each section starts with a keyword at the left margin and has one job:

| Section | Purpose |
| --- | --- |
| `global` | Process-wide settings: logging, the runtime socket, limits, TLS defaults |
| `defaults` | Settings inherited by every proxy section that follows it |
| `frontend` | Listening addresses and the rules that pick a backend |
| `backend` | A server pool, its balancing algorithm and its health checks |
| `listen` | A frontend and backend combined in one section |
| `resolvers` | DNS servers used to resolve server names at run time |
| `peers` | Other HAProxy instances that share stick-table data |

Read the `defaults` section before you interpret a backend. A `mode`, timeout or log option set there applies to every section below it. It often explains behavior that you cannot see next to the server line.

## Validate a Local HTTP Configuration

A small configuration that answers by itself proves HAProxy runs before any backend is involved. This one listens only on loopback port 8080, answers `/healthz` with `ready`, and returns 404 for everything else.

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

The next command starts HAProxy in the foreground, with logs printed to the terminal. It fails if something already listens on port 8080.

Run the lab in its own terminal:

```console
$ haproxy -db -f /tmp/haproxy-field.cfg
```

From a second terminal, request the health endpoint. The body is `ready`, and the first terminal shows one log line:

```console
$ curl --fail --show-error http://127.0.0.1:8080/healthz
```

Request any other path and print only the status code, which is `404`:

```console
$ curl --silent --output /dev/null --write-out '%{http_code}\n' http://127.0.0.1:8080/other
```

Stop the lab with Ctrl-C in the first terminal.

## Deploy HAProxy

The rest of this manual builds one `haproxy.cfg` by hand. This section shows three ways to deliver that file to a running HAProxy: the official Helm chart, plain Kubernetes manifests, or Docker Compose. All three work the same way underneath, because HAProxy is one binary that reads one configuration file wherever it runs.

### On Kubernetes With Helm

Choose Helm when you run HAProxy as a standalone load balancer inside a cluster. This is separate from the HAProxy Kubernetes Ingress Controller, which this manual does not cover. HAProxy Technologies, the company behind HAProxy, publishes the official chart, [`haproxytech/haproxy` on Artifact Hub](https://artifacthub.io/packages/helm/haproxytech/haproxy). A second chart in the same repository, `haproxytech/kubernetes-ingress`, deploys the Ingress Controller instead; do not confuse the two. The [Helm Field Manual](/docs/helm/) covers repositories, values and releases in general.

Add the chart repository:

```console
$ helm repo add haproxytech https://haproxytech.github.io/helm-charts
```

Update it:

```console
$ helm repo update haproxytech
```

Save a `values.yaml` with the settings you change. Three settings matter here:

- `image.tag`: the chart pulls `haproxytech/haproxy-alpine`, and without a tag it uses the chart's appVersion, which tracks the newest stable branch (3.5.0 in chart 1.32.0). Pin the LTS release this manual covers.
- `containerPorts`: the chart builds the container ports and the Service ports from this map (`http: 80`, `https: 443` and `stat: 1024` by default). Set `http` to the port your `bind` line uses, or the Service has no port that reaches HAProxy.
- `config`: the whole `haproxy.cfg`. This example answers `/healthz` by itself so you can test it. Its backend holds a placeholder server, `127.0.0.1:9000`, that does not exist, so its health check fails and every other path returns 503 (Service Unavailable). Replace the backend with your pool from [Add a Backend Pool](#add-a-backend-pool).

```yaml
# values.yaml
replicaCount: 2
image:
  tag: "3.4.9"               # chart 1.32.0 defaults to appVersion 3.5.0, the newest stable branch
containerPorts:
  http: 8404                 # must match the bind port in config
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
      http-request return status 200 content-type text/plain string ready if { path /healthz }
      default_backend be_main

  backend be_main
      balance roundrobin
      server app1 127.0.0.1:9000 check
```

Install the release into its own namespace, pinned to the chart version:

```console
$ helm install field-haproxy haproxytech/haproxy --version 1.32.0 --namespace field-lb --create-namespace -f values.yaml
```

Confirm the pods are running:

```console
$ kubectl -n field-lb get pods -l app.kubernetes.io/instance=field-haproxy
```

Forward a local port to the Service. Leave this running in its own terminal:

```console
$ kubectl -n field-lb port-forward svc/field-haproxy 8404:8404
```

From a second terminal, request the health endpoint. The body is `ready`:

```console
$ curl --fail --show-error http://127.0.0.1:8404/healthz
```

### On Kubernetes With Manifests

Manifests suit a small, fixed configuration that you want to read as one file. This example probes the pod at the TCP layer, which proves that HAProxy accepts connections. [Make Health Checks Answer the Right Question](#make-health-checks-answer-the-right-question) explains how to choose the HTTP check that HAProxy runs against its own backends. Save this as `haproxy-manifests.yaml`:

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

The official image runs as the unprivileged user `haproxy` (UID 99). That user can bind a port below 1024 only where the container runtime allows unprivileged low ports, so the frontend listens on 8080 to work on any cluster. The server name `field-app.field-web.svc.cluster.local` must resolve when HAProxy starts, or the pod exits; [HAProxy Will Not Start: Could Not Resolve Address](#haproxy-will-not-start-could-not-resolve-address) shows the fix.

Apply the manifests:

```console
$ kubectl apply -f haproxy-manifests.yaml
```

Confirm the pods are running:

```console
$ kubectl -n field-lb get pods
```

### With Docker Compose

Compose suits a single host in front of a small pool of backends. The [Docker Field Manual](/docs/docker/) covers Compose itself. In this example the configuration lives in a named volume, so you can change `haproxy.cfg` and restart the container without building a new image. Save this as `compose.yaml`:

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

The image has no `curl` or `wget`, so the healthcheck opens a TCP connection to the frontend with the `/dev/tcp` feature of `bash`. It proves the port accepts connections, not that a backend answers behind it.

Put a `haproxy.cfg` next to `compose.yaml`. The configuration from [Validate a Local HTTP Configuration](#validate-a-local-http-configuration) works if you change its `bind` line to `bind :8080`. A container that listens only on its own loopback address cannot receive traffic from the published port.

Create the container and the volume without starting them:

```console
$ docker compose up --no-start
```

Compose names the volume `<project>_field_haproxy_cfg`, where `<project>` is the directory name by default; `docker volume ls` shows the exact name. Copy the file into the volume with a short-lived container from the same image, running as root so it can write there:

```console
$ docker run --rm --user 0 -v "$PWD/haproxy.cfg":/src/haproxy.cfg:ro -v <project>_field_haproxy_cfg:/cfg haproxy:3.4.9 cp /src/haproxy.cfg /cfg/haproxy.cfg
```

Start the service:

```console
$ docker compose up -d
```

Confirm the container reports `healthy`:

```console
$ docker compose ps
```

Confirm it answers. The body is `ready`:

```console
$ curl --fail --show-error http://127.0.0.1:8080/healthz
```

To change the configuration later, copy the new file into the volume the same way, then restart the container with `docker compose restart haproxy`.

All three examples are lab starting points. For production, add TLS as shown in [Terminate TLS at HAProxy](#terminate-tls-at-haproxy), keep certificates and private keys out of the image as [the Secrets manual](/docs/secrets/) describes, keep the runtime socket local as [Protect and Use the Runtime Socket](#protect-and-use-the-runtime-socket) shows, and run more than one instance so that one failure does not stop all traffic.

## Add a Backend Pool

With the process proven, give it real servers. Keep the `global` and `defaults` sections from the lab, and replace the lab frontend with one that sends traffic to a pool of two servers. This fragment assumes both servers answer `/healthz` on port 8080:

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

The `check` keyword turns on health checks. Without `option httpchk`, a check only opens a TCP connection. With it, HAProxy sends the request that `http-check send` describes and compares the reply with `http-check expect`. Three settings control the timing:

- `inter`: the time between checks. The default is 2 seconds.
- `fall`: the number of failed checks in a row that mark a server down. The default is 3.
- `rise`: the number of passed checks in a row that bring it back. The default is 2.

Set them from how long the application takes to start and how fast you need to stop sending it traffic when it fails. Very short intervals make servers **flap**: they switch between up and down again and again.

Test the health endpoint directly from the HAProxy host:

```console
$ curl --fail --show-error -H 'Host: app.example.internal' http://192.0.2.11:8080/healthz
```

Then test through HAProxy. A direct success does not prove that the check uses the same host name, path and protocol:

```console
$ curl --fail --show-error -H 'Host: app.example.internal' http://127.0.0.1:8080/healthz
```

### Pick an Algorithm for the Workload

The `balance` line chooses how HAProxy picks a server for each new connection or request:

- `roundrobin`, the default, takes servers in turn. It suits short, similar requests.
- `leastconn` picks the server with the fewest active connections. It suits long sessions such as database or WebSocket connections (a WebSocket is a long-lived, two-way connection that starts as an HTTP request).
- Hash-based methods (`source`, `uri`, `hdr(<name>)`) send the same key to the same server. They help caches, but only work well when the key is stable.

Balanced connection counts do not mean balanced CPU or database load. Measure before you change algorithms, and change one thing at a time.

### Understand What Stickiness Costs

**Persistence**, also called stickiness, keeps a client on one server. HAProxy does this with a cookie or with an entry in a stick table, which [Limit Request Rates With Stick Tables](#limit-request-rates-with-stick-tables) explains. Persistence can hide session state that belongs in a shared store, and it concentrates load when servers leave the pool. Test both normal requests and failover. If a user loses the session when moved to another server, the application keeps state in the wrong place; the load balancer works as designed.

## Route by Host and Path

Once one pool works, you can split traffic between pools. An **ACL** (access control list) in HAProxy is a named condition, such as "the path starts with `/api/`". The `use_backend` rule sends matching traffic to a pool. Rules run in order and the first match wins, so put specific routes before the fallback.

Inside the HTTP frontend, send API requests for one host to a separate pool:

```haproxy
acl field_host hdr(host) -i app.example.internal
acl field_api path_beg /api/
use_backend field_api_pool if field_host field_api
default_backend field_apps
```

Define `field_api_pool` as its own backend before you check the file, or the check fails with an unknown backend:

```haproxy
backend field_api_pool
    balance roundrobin
    server api1 192.0.2.21:8080 check
```

`hdr(host)` compares the whole `Host` header. A client that sends `app.example.internal:8080` does not match. To ignore the port, use `hdr(host),field(1,:)` instead. Test the host with an explicit port, a nested API path and an unrelated host.

Send a request that should reach the API pool:

```console
$ curl --show-error -H 'Host: app.example.internal' http://127.0.0.1:8080/api/healthz
```

Confirm which pool answered from the HAProxy log line, which names the backend and server, or from the backend's own logs.

## Make Health Checks Answer the Right Question

A health check decides whether real users reach a server, so it must ask the right question. A TCP check proves the port accepts connections. An HTTP check proves the application answers one request. Neither proves that every dependency works.

Point checks at a **readiness** endpoint: a cheap request that returns success when this instance can serve traffic. A deep check that calls the database and every downstream service on each interval adds load during an outage. It can also mark every server down at once when one shared dependency is slow, and then no user gets through. Monitor dependencies separately.

**Agent checks** (`agent-check`) let the server report its own state, such as a weight or a request to drain. Keep the agent port on a trusted network, because anyone who can answer on it controls traffic to that server.

For each check, write down:

- The destination, protocol, host name, path and expected response.
- The interval and the `fall` and `rise` thresholds.
- How long a failed server may keep receiving traffic.
- What a recovering server must prove before it returns.
- Which dependencies are checked here and which are monitored elsewhere.

HAProxy 3.4 adds named `healthcheck` sections. Servers in several backends can share one check definition by naming it with the `healthcheck <name>` server keyword.

## Terminate TLS at HAProxy

**TLS termination** means HAProxy holds the certificate and decrypts the traffic, so HTTP rules also work on HTTPS traffic. The [TLS and Certificates Field Manual](/docs/tls_certificates/) covers certificate files and private certificate authorities (CAs). Here you need one **PEM** file (the Base64 text format for certificates and keys) that contains the server certificate, its intermediate certificates and the private key, in that order. The file holds the private key, so only root and the HAProxy group may read it.

Create the directory for TLS files, owned by root and the `haproxy` group that distribution packages create, with no access for other users:

```console
$ sudo install -d -m 0750 -o root -g haproxy /etc/haproxy/tls
```

Build the PEM file from separate files, in that order. The `umask 077` makes a new file private from the moment it exists:

```console
$ sudo sh -c 'umask 077; cat server.crt intermediate.crt server.key > /etc/haproxy/tls/server.pem'
```

The umask does not change the mode of a file that already existed. Set the owner and mode explicitly:

```console
$ sudo chown root:haproxy /etc/haproxy/tls/server.pem
```

```console
$ sudo chmod 0640 /etc/haproxy/tls/server.pem
```

Confirm the owner, group and mode (`-rw-r-----`) before HAProxy loads the file:

```console
$ sudo ls -l /etc/haproxy/tls/server.pem
```

In a container, use the UID and group the container runs as instead of the package's `haproxy` group.

This frontend terminates client TLS and sends requests to the pool from [Add a Backend Pool](#add-a-backend-pool):

```haproxy
frontend field_tls
    bind :443 ssl crt /etc/haproxy/tls/server.pem
    mode http
    http-request set-header X-Forwarded-Proto https
    default_backend field_apps
```

Without an `alpn` setting, an HTTPS `bind` offers HTTP/2 and HTTP/1.1. Keep the package's default ciphers and protocol versions unless a written policy requires something else. A cipher string copied from an old configuration can turn off newer protections.

To encrypt the connection to the backend as well, and verify the backend's certificate, replace the server line with:

```haproxy
server app1 192.0.2.11:8443 ssl verify required ca-file /etc/haproxy/tls/backend-ca.pem verifyhost app.example.internal check check-sni app.example.internal
```

Each keyword has one job:

- `ssl` encrypts the connection to this server.
- `verify required` rejects a backend certificate that does not chain to `ca-file`. It is already the default for servers (`ssl-server-verify required`), but writing it keeps the intent visible.
- **SNI** (Server Name Indication) is the host name a client sends unencrypted at the start of the TLS handshake. Since 3.3, HAProxy sends the request's `Host` header, without the port, as SNI and checks the backend certificate against that name. On 3.2 and earlier, add `sni req.hdr(host),field(1,:)` to get the same behavior.
- `verifyhost` gives the name to check when no SNI is sent.
- `check-sni` sets the SNI for health checks. Since 3.3, HAProxy takes it from the `Host` header of an `http-check send` request when there is one. On 3.2 and earlier, a health check sends no SNI unless you set `check-sni`.

Test that a certificate from a trusted CA with the wrong name fails. If it passes, HAProxy is not checking the name.

## Require a Client Certificate

**Mutual TLS** (mTLS) makes the client prove that it holds a private key whose certificate chains to a CA you trust. Choosing that CA, the certificate fields and rotation belongs to the [mTLS and X.509 Field Manual](/docs/mtls_x509/). In HAProxy, add the client CA and mandatory verification to the `bind` line:

```haproxy
bind :443 ssl crt /etc/haproxy/tls/server.pem ca-file /etc/haproxy/tls/client-ca.pem verify required
```

Send a request with a lab client identity:

```console
$ curl --fail --show-error --cacert lab-root.pem --cert client-chain.pem --key client.key https://app.example.internal/
```

Also test with no certificate and with one from an unrelated CA; both must fail. The application still decides what each accepted identity may do. If you pass the identity to the backend in a header, set it with `http-request set-header` so that HAProxy replaces any value the client sent, and block direct access to the backend.

## Pass TLS Through Instead

Sometimes the backend must terminate TLS itself, for example when the backend checks the client certificate or when HAProxy must never see the plaintext. In TCP mode HAProxy can still route by the SNI name without decrypting anything.

This passthrough frontend sends connections for `app.example.internal` to a pool of TLS servers:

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

The lines that matter:

- `option tcplog` replaces the `option httplog` inherited from `defaults`, which HAProxy warns about in TCP mode.
- `tcp-request inspect-delay` gives the client up to 5 seconds to send its first handshake message (the ClientHello) before the SNI rule runs.
- `default_backend` here sends a missing or unknown SNI name to the same pool. In production, decide on purpose what happens to it.

Clients that use Encrypted ClientHello (ECH) hide the real name, so SNI routing cannot see it, and they need another design.

Do not add `ssl` to these server lines. It wraps the client's TLS stream inside a second TLS session instead of passing it through. SNI routing decides where traffic goes; it does not prove who the client is.

## Preserve Client Addresses Intentionally

Behind a proxy, a backend sees the proxy's address as the client address. Two mechanisms carry the real address to the backend. Each one is a trust decision: the backend believes whatever address it receives.

For HTTP, the `X-Forwarded-For` header carries it. `option forwardfor` in a frontend or backend makes HAProxy add the client address it sees:

```haproxy
option forwardfor
```

HAProxy appends its value after any `X-Forwarded-For` header the client already sent, and any client can send one. A connection from HAProxy alone does not make those earlier values trustworthy. When clients connect to HAProxy directly, configure the backend to use only the last `X-Forwarded-For` value, which HAProxy added. Alternatively, replace whatever the client sent with the address HAProxy sees:

```haproxy
http-request set-header X-Forwarded-For %[src]
```

In both cases, restrict backend access so that only HAProxy can connect.

For any TCP protocol, the **PROXY protocol** sends a short preamble with the original addresses before the application data. Both ends must agree to use it. A receiver that does not expect the preamble reads it as broken data, and a receiver that expects it rejects ordinary clients. This server option sends version 2 of the preamble:

```haproxy
server app1 192.0.2.11:443 send-proxy-v2 check
```

Enable it only when the receiver is configured to accept it. In the other direction, an HAProxy listener with `bind ... accept-proxy` must be reachable only from trusted senders, or any client can claim any source address. If a policy, such as an allow list or a rate limit, uses the client address, a change in address handling is also a policy change. Test it with a forged header sent from an untrusted host.

## Set Timeouts by Failure Phase

A timeout limits how long HAProxy waits at one point in a connection. Each timeout covers one kind of wait. Raising all of them together turns fast failures into long queues and fixes nothing, so change only the one for the phase that failed. The log line in [Observe the Service](#observe-the-service) tells you which phase that was.

| Timeout | What It Limits |
| --- | --- |
| `connect` | Opening a connection to a server |
| `client` | Inactivity on the client side |
| `server` | Inactivity on the server side, including the wait for response headers |
| `http-request` | Receiving the complete request headers, however slowly they arrive; expiry returns 408 |
| `http-keep-alive` | Waiting for the next request on an idle connection |
| `queue` | Waiting for a free connection slot on a busy server |
| `tunnel` | Inactivity after a connection becomes a tunnel, such as a WebSocket |

Set `timeout http-request` to a few seconds. Without it, a client that sends one byte at a time can hold a connection open as long as `timeout client` allows. Set this line in `defaults`:

```haproxy
timeout http-request 5s
```

Align proxy deadlines with the application and its callers. When a caller gives up first, the application may still finish a write. A retry from the caller can then repeat that write, unless the operation is **idempotent** (running it twice has the same effect as running it once). For streams, test an idle period as well as continuous data.

## Limit Request Rates With Stick Tables

A **stick table** is an in-memory table of keys, such as client addresses, with counters attached. It lets HAProxy limit request rates without an external store. Pick a key that matches the actor you mean to limit. One source address can stand for many users behind one gateway.

This HTTP frontend fragment tracks the request rate per source address over 10 seconds, and rejects a client with status 429 (Too Many Requests) when it sends more than 100 requests in that window:

```haproxy
stick-table type ip size 100k expire 30s store http_req_rate(10s)
http-request track-sc0 src
http-request deny deny_status 429 if { sc_http_req_rate(0) gt 100 }
```

A new limit can reject legitimate traffic. Measure normal request patterns first, and treat these numbers as an example, not a recommendation. To see the table's current entries, run `show table field_web` on the runtime socket described in the next section.

Each HAProxy instance keeps its own table, so two instances allow twice the rate. A `peers` section copies tables between instances, but the copy is asynchronous. Test restarts and network partitions before you rely on it for a strict quota.

## Protect and Use the Runtime Socket

The **runtime API** lets you read statistics and change server state in the running process without a reload. It listens on a Unix socket that you configure in `global`. A socket at `level admin` can take servers out of service, so keep it local and readable only by root:

```haproxy
stats socket /run/haproxy/admin.sock mode 600 level admin
```

Most packages create `/run/haproxy` for you. Do not loosen the socket's mode so that a monitoring agent can connect. Give the agent its own socket at `level user`, or use the metrics endpoint in [Observe the Service](#observe-the-service).

You send one command per connection with `socat`. Show process information, such as the version, uptime and limits:

```console
$ echo 'show info' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Show statistics for every frontend, backend and server as CSV (comma-separated values):

```console
$ echo 'show stat' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

The full CSV is wide. Show only the proxy name, server name, current sessions, status and last check result:

```console
$ echo 'show stat' | sudo socat stdio unix-connect:/run/haproxy/admin.sock | cut -d, -f1,2,5,18,37
```

Runtime changes live only in the running process. A reload or restart returns servers to the state in the configuration file. Record every runtime change, and decide whether it belongs in the file.

## Drain a Server Before Maintenance

Draining takes a server out of ordinary load balancing while its current sessions finish. A server has three administrative states:

- `ready`: normal service.
- `drain`: the server leaves load balancing, but still gets health checks and new connections from clients already persisted to it.
- `maint`: the server gets no traffic and no health checks.

Before you start, confirm that the remaining servers can carry the load, and note the target's current sessions. Never drain the last healthy server.

The next command changes how traffic is distributed. Put the server in drain state:

```console
$ echo 'set server field_apps/app1 state drain' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Watch the server's current sessions (the third column of the filtered `show stat` command in [Protect and Use the Runtime Socket](#protect-and-use-the-runtime-socket)) fall, rather than waiting a fixed time. In `drain`, clients persisted to the server can still open new connections, so the count can rise again after it touches zero.

Before you start maintenance, put the server in `maint` so it admits no new connections at all:

```console
$ echo 'set server field_apps/app1 state maint' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Neither state closes established sessions. Confirm the current sessions reach zero and stay there before you stop the application. To cut off sessions that will not finish, `shutdown sessions server field_apps/app1` terminates them, and their clients see the connection drop.

After maintenance, test the server directly, then return it to service:

```console
$ echo 'set server field_apps/app1 state ready' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Confirm the health check passes and run a real transaction. An empty response from the socket means HAProxy accepted the command, not that the application works.

## Observe the Service

Logs, server state and queue depth together tell you where a request spent its time. With `option httplog`, each request produces a line like this one from the lab:

```text
127.0.0.1:39262 [09/Dec/2026:21:28:11.893] field_lab field_lab/<NOSRV> 0/-1/-1/-1/0 404 56 - - LR-- 1/1/0/0/0 0/0 "GET /x HTTP/1.1"
```

After the client address and date come the frontend, then the backend and server (`<NOSRV>` means no server was used). The five timers `0/-1/-1/-1/0` are in milliseconds:

- `TR`: receiving the request.
- `Tw`: waiting in queues.
- `Tc`: connecting to the server.
- `Tr`: waiting for the server's response headers.
- `Ta`: the whole request.

A value of `-1` means the phase never happened. The four-character **termination state** (`LR--`) says how the session ended. The first character says who or what ended it, and the second says which phase it was in. Common codes:

| Code | Meaning |
| --- | --- |
| `----` | Normal completion |
| `LR--` | HAProxy answered locally, as the lab does |
| `SC--` | The server refused the connection or was unreachable |
| `sC--` | `timeout connect` expired |
| `sH--` | `timeout server` expired before response headers arrived |
| `cD--` | `timeout client` expired during data transfer |
| `CD--` | The client closed the connection during data transfer |

A termination code points at a phase, not a root cause. Collect the backend and network evidence before you restart anything.

HAProxy can also export metrics for Prometheus. If `haproxy -vv` shows `Built with the Prometheus exporter as a service`, expose them on a local listener:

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

Metrics and the stats page show your topology and server state, so keep them on a management network. The [Prometheus Field Manual](/docs/prometheus/) covers scraping them.

## Reload Without Dropping Connections

A reload applies a new configuration without closing the listening sockets, so clients see no gap. Packaged services run HAProxy in **master-worker mode** (`-Ws`): one master process manages the worker processes that carry traffic. On reload, the master starts new workers with the new configuration and hands them the listening sockets. The old workers finish their existing connections and exit. Long-lived connections can keep old workers alive for a long time; `hard-stop-after` in `global` sets an upper limit.

Read the service definition to see how your package reloads:

```console
$ systemctl cat haproxy
```

Check the new configuration:

```console
$ sudo haproxy -c -f /etc/haproxy/haproxy.cfg
```

A reload applies the change to all new connections at once. On a redundant pair, change one instance first, and keep a copy of the previous configuration.

Reload the service:

```console
$ sudo systemctl reload haproxy
```

Then check new connections, existing sessions, the process list and the logs. To roll back, restore the previous file, check it and reload again. A proxy rollback does not undo a database or backend change made at the same time.

## Run HAProxy in Kubernetes and at Disconnected Sites

Two environments change how you operate HAProxy. In [Kubernetes](/docs/kubernetes/), HAProxy often runs as an **ingress controller**: a program that watches Kubernetes resources and generates the HAProxy configuration from them. The resources and annotations it accepts belong to the controller's version, not to the HAProxy binary, so debug the generated configuration with the controller's documentation.

On a site without internet access, carry the exact package or image, its dependencies, certificates, trust bundles, the configuration and the rollback set, with checksums. The [Docker Field Manual](/docs/docker/#save-and-load-for-disconnected-hosts) shows how to move images as files. Record every DNS name that HAProxy resolves at startup. A server name that does not resolve stops HAProxy from starting, unless the server uses `init-addr` options that allow it, as [HAProxy Will Not Start: Could Not Resolve Address](#haproxy-will-not-start-could-not-resolve-address) shows. Test a cold start while disconnected, and keep certificate expiry and backend-failure alerts inside the site.

## Failure Modes and Fixes

Find the phase and component that failed before you change any policy. For a failed request, the log line's timers and termination state tell you the phase, as [Observe the Service](#observe-the-service) explains. Each entry below gives what you see, the likely causes in order, the command that tells them apart and the fix.

### HAProxy Will Not Start: Cannot Bind Socket

The process exits at startup with `cannot bind socket` and a reason in parentheses.

- `(Address already in use)`: another process, often an old HAProxy or nginx, already listens on that address and port.
- `(Permission denied)`: HAProxy runs as an unprivileged user and the port is below 1024, which is common in containers.

Show which process owns the port:

```console
$ sudo ss -ltnp 'sport = :443'
```

Stop the other process or move one of them to a free port. For a permission error, use a port of 1024 or higher, as the deploy examples do, or start HAProxy as root so it can drop privileges after binding.

### HAProxy Will Not Start: Could Not Resolve Address

The configuration check or startup fails with `could not resolve address '<name>'` for a server line. By default HAProxy must resolve every server name when it starts. The cause is a typo in the name, a DNS server that HAProxy's host cannot reach, or a service that does not exist yet.

Test the name from the HAProxy host:

```console
$ getent hosts <server-name>
```

Fix the name or the DNS path first. If the server may legitimately be missing at startup, let HAProxy start with that server marked down. Add this line to `defaults` or to the backend:

```haproxy
default-server init-addr last,libc,none
```

This permits startup, but it does not make HAProxy retry DNS. Without more configuration, the server stays down until you reload HAProxy after DNS is repaired. For automatic recovery, add a `resolvers` section and reference it on the server line. This example reads the name servers from `/etc/resolv.conf`:

```haproxy
resolvers sysdns
    parse-resolv-conf

backend field_apps
    server app1 app.example.internal:8080 check resolvers sysdns init-addr last,libc,none
```

HAProxy then resolves the name at run time and brings the server up once the name resolves and its health check passes.

### The Configuration Check Fails After an Upgrade or a Copy

`haproxy -c` reports a parsing error such as `expects ... but got '<word>'` or an unknown keyword. The likely causes are a typo, a keyword from a newer branch than the binary you run, or a feature the binary was not built with. Show the version and build features:

```console
$ haproxy -vv
```

Compare the keyword with the configuration manual for that exact branch, linked in [Sources](#sources). Fix the keyword or install a branch that has it.

### 503 Service Unavailable

No server in the backend could take the request: all are down, in maintenance or at their connection limit. The log line shows `<NOSRV>` as the server. Show each server's status and last check result:

```console
$ echo 'show stat' | sudo socat stdio unix-connect:/run/haproxy/admin.sock | cut -d, -f1,2,5,18,37
```

A `DOWN` status with a failed check result points at the server or the check; a `MAINT` status means someone put the server in maintenance. Fix the failing check or the server. Do not force servers up to hide the error.

### 504 Gateway Timeout

The server did not send response headers within `timeout server`, and the log line shows `sH--`. Compare `Tr` with the application's own timings and its database waits before you raise the timeout. Check `Tw` too: long queue times mean the pool does not have enough capacity.

If the HAProxy logs reach the systemd journal, for example because `global` sets `log stdout` as the examples here do, count the timeouts in the last 15 minutes:

```console
$ sudo journalctl -u haproxy --since '15min ago' | grep -c 'sH--'
```

### 502 Bad Gateway

The server closed the connection or sent a response HAProxy could not parse. The log line shows a termination state such as `SH--` or `PH--`. Check the backend's logs, and check that the backend speaks the protocol HAProxy expects. A common case is a backend that serves TLS while the server line has no `ssl`. Test the backend directly from the HAProxy host:

```console
$ curl --show-error --verbose http://192.0.2.11:8080/healthz
```

### TLS Handshake Fails

Clients report a certificate error or a failed handshake. The usual causes are a wrong name, a missing intermediate certificate, a key that does not match the certificate, or, for mutual TLS, a client certificate from a CA that the `bind` line does not trust. Show what the frontend serves:

```console
$ openssl s_client -connect 127.0.0.1:443 -servername app.example.internal -showcerts </dev/null
```

Check the name, the chain and, for mutual TLS, the client certificate, as the [TLS and Certificates Field Manual](/docs/tls_certificates/) explains. For backend TLS, check that the backend certificate matches the SNI or `verifyhost` name and chains to `ca-file`. Do not set `verify none` as a fix.

### Servers Flap Between Up and Down

Servers change between up and down again and again. The check is too strict, too fast, or tests the wrong thing. Compare the exact check request with what the application expects, including the `Host` header, by running the same request with `curl` as shown in [Add a Backend Pool](#add-a-backend-pool). Widen `inter` or `fall` only after you know the cause. A TCP-only check that passes while the application fails is the opposite problem.

### Clients Get 429 Too Many Requests

A stick-table limit rejects the client. Either the limit is too low for normal traffic, or many users share one source address behind a gateway. Show the table's entries and their request rates:

```console
$ echo 'show table field_web' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Raise the limit from measured traffic, or change the key from the source address to something that identifies one user.

### Backends See the Wrong Client Address

Either the forwarding header is missing or untrusted, or the PROXY protocol setting differs between sender and receiver. Check what the backend receives in its own logs, then fix the trust configuration on both ends, as [Preserve Client Addresses Intentionally](#preserve-client-addresses-intentionally) describes.

### Old Processes Remain After a Reload

Old workers stay until their connections close. Look for long-lived sessions such as WebSockets:

```console
$ echo 'show sess' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

Set `hard-stop-after` in `global` rather than killing processes by hand.

### CLOSE_WAIT Connections Grow

A socket in the CLOSE_WAIT state means the other side closed the connection and the local process has not. Find which process owns those sockets before you blame HAProxy; it is often the application:

```console
$ sudo ss -tanp state close-wait
```

### The Helm Install Runs a Different HAProxy Version Than Expected

`haproxy -vv` in a chart-managed pod reports a newer version than the one you tested. The chart's appVersion tracks the newest stable branch, not the LTS branch this manual pins. Show the image the pod runs:

```console
$ kubectl -n <namespace> get pod <pod> -o jsonpath='{.spec.containers[0].image}'
```

Set `image.tag` in `values.yaml` to the LTS release you want, as [On Kubernetes With Helm](#on-kubernetes-with-helm) shows, and upgrade the release.

## Choosing nginx, HAProxy or Traefik

All three proxies terminate TLS, route by host and path, balance across backends and check backend health, so the choice is rarely about a missing feature. Choose by where your routes come from and what else the proxy must do:

- **nginx** suits a host that also serves static files, caches responses or carries many hand-written virtual hosts. See [the nginx manual](/docs/nginx/).
- **HAProxy** suits a dedicated load balancer: TCP and HTTP balancing with detailed health checks, connection queues, per-client rate limits in stick tables (in-memory tables of counters per client), and a runtime API that adds a server or stops traffic to one without a reload.
- **Traefik** suits platforms where services appear and disappear, because it builds routes from container labels or Kubernetes resources and can get certificates by itself through **ACME** (the protocol that Let's Encrypt and similar certificate authorities use). The cost is that routing lives in labels, custom resources and provider state, not in one file you read top to bottom. See [the Traefik manual](/docs/traefik/).

If your team already runs one of them well, keep it unless you need a feature it lacks. Moving to another proxy for one feature usually takes more work than it saves.

## Quick Reference

The commands and settings below are explained in the sections above.

| Task | Command |
| --- | --- |
| Version, build options and features | `haproxy -vv` |
| Check a configuration | `sudo haproxy -c -f /etc/haproxy/haproxy.cfg` |
| Run in the foreground | `haproxy -db -f <file>` |
| Service definition | `systemctl cat haproxy` |
| Reload after a check | `sudo systemctl reload haproxy` |
| Send a runtime command | `echo '<command>' \| sudo socat stdio unix-connect:/run/haproxy/admin.sock` |
| Server sessions, status and last check | `echo 'show stat' \| sudo socat stdio unix-connect:/run/haproxy/admin.sock \| cut -d, -f1,2,5,18,37` |
| Deploy with the official Helm chart | `helm install field-haproxy haproxytech/haproxy --version 1.32.0 --namespace field-lb --create-namespace -f values.yaml` |
| Deploy with plain manifests | `kubectl apply -f haproxy-manifests.yaml` |
| Deploy with Compose | `docker compose up -d` |

| Runtime Command | Effect |
| --- | --- |
| `show info` | Process version, uptime and limits |
| `show stat` | Per-frontend, backend and server statistics as CSV |
| `show servers state <backend>` | Server addresses and states |
| `show sess` | Current sessions |
| `show table <name>` | Stick-table entries and counters |
| `set server <backend>/<server> state drain` | Stop new load-balanced traffic |
| `set server <backend>/<server> state maint` | Stop all new connections and checks; established sessions continue |
| `set server <backend>/<server> state ready` | Return to service |

| Setting | Default |
| --- | --- |
| `inter` / `fall` / `rise` | 2s / 3 / 2 |
| `option httpchk` request | `OPTIONS /` over HTTP/1.0 |
| `balance` | `roundrobin` |
| `ssl-server-verify` | `required` |
| HTTPS `bind` ALPN | `h2,http/1.1` |
| `init-addr` | `last,libc` (startup fails if a name does not resolve) |

## Sources

- [HAProxy home page](https://www.haproxy.org/): branches, LTS status, latest versions, release and end-of-life dates.
- [HAProxy 3.4 configuration manual](https://docs.haproxy.org/3.4/configuration.html): every keyword, default and log field used above, including `sni-auto`, `verifyhost`, `check-sni`, `init-addr`, `healthcheck` sections, timeouts, stick tables and termination states.
- [HAProxy 3.4 management guide](https://docs.haproxy.org/3.4/management.html): command-line flags, master-worker reloads, the runtime API commands and the `show stat` CSV fields.
- [HAProxy 3.2 configuration manual](https://docs.haproxy.org/3.2/configuration.html): behavior on the previous LTS branch.
- [HAProxy documentation index](https://docs.haproxy.org/): configuration manuals and management guides for every branch.
- [`haproxytech/haproxy` Helm chart](https://artifacthub.io/packages/helm/haproxytech/haproxy): the official chart from HAProxy Technologies, its `config` value and default appVersion.
- [`haproxytech/haproxy` chart values](https://github.com/haproxytech/helm-charts/blob/main/haproxy/values.yaml): the default image repository, `containerPorts` and Service settings.
- [Official HAProxy container image](https://hub.docker.com/_/haproxy): image tags, the `haproxy` user and the configuration path `/usr/local/etc/haproxy`.
- [Prometheus exporter README](https://github.com/haproxy/haproxy/blob/master/addons/promex/README): build option and exported metrics.
- [The PROXY protocol specification](https://www.haproxy.org/download/3.4/doc/proxy-protocol.txt): versions 1 and 2 of the preamble.
