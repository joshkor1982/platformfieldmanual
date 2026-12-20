---
title: "nginx Field Manual"
description: "Run nginx as a web server and reverse proxy: request routing, upstreams, TLS, streaming, caching, rate limits, safe reloads and the failures you meet most."
sidebar:
  label: "nginx"
  order: 31
---

Download the [nginx PDF](/field-manuals/nginx.pdf) for offline use, the [EPUB](/field-manuals/epub/nginx.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#nginx-field-manual).

## About This Manual

This manual covers open source nginx on Linux as a web server and reverse proxy: how a request finds its configuration, serving files, proxying to applications, TLS toward clients and backends, streaming, caching, rate limits, trusted client addresses, logs, safe reloads, running it in containers and the failures you meet most. It leaves out certificate basics (see [the TLS and Certificates manual](/docs/tls_certificates/)), client certificate design (see [the mTLS and X.509 manual](/docs/mtls_x509/)), login in front of an application (see [the oauth2-proxy manual](/docs/oauth2_proxy/)) and the commercial NGINX Plus product. You need a Linux host where you can use `sudo`, `curl` and `openssl`, and a basic grasp of [networking](/docs/networking/) and [systemd](/docs/linux_systemd/).

Directives, defaults and commands were checked against the nginx.org documentation and change logs on 2026-12-12. The manual is written against the **nginx 1.30 stable** series (1.30.9, released 2026-12-09), with notes where the **1.31 mainline** series (1.31.11, released the same day) or older builds behave differently. If nginx is new to you, read [Purpose and Scope](#purpose-and-scope) and build the [local lab](#run-a-local-lab) first. If a site is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes). To run nginx in a container or on Kubernetes, go to [Deploy nginx](#deploy-nginx). The `$` is the shell prompt; do not type it. Example names use `example.internal` and addresses come from the documentation range `192.0.2.0/24`.

## Purpose and Scope

nginx (pronounced "engine x") is a web server that is most often used as a **reverse proxy**: a server that accepts client connections and forwards each request to one of your applications, called **upstreams** or backends. Clients only ever talk to nginx. That position lets it terminate TLS (Transport Layer Security, the encryption behind HTTPS), pick a backend, add or remove headers, cache responses, limit request rates and serve static files without the application seeing any of it.

One nginx installation runs a **master process**, which reads the configuration and manages the others, and several **worker processes**, which handle connections. A reload makes the master start new workers with the new configuration while the old workers finish their requests, so a valid change takes effect without dropping traffic.

Here is what happens when a browser requests `https://app.example.internal/api/orders`:

1. A worker accepts the TCP connection on port 443. The connection starts in the default `server` block (a virtual host, one site among several on the same nginx) for that listening address.
2. During the TLS handshake, the client sends the name it wants through SNI (Server Name Indication, a TLS extension). nginx can use it to select the `server` block, and that block's certificate is the one the client sees. After TLS, nginx reads the request line and the `Host` header and uses them to select the `server` block that handles the request.
3. Inside that server, it picks a `location` block by matching the URI (the path part of the address, here `/api/orders`).
4. The location says `proxy_pass http://field_app`, so nginx opens or reuses a connection to a server in the `field_app` upstream group and forwards the request.
5. The response flows back through nginx, which logs the request with its status and timings.

The figure shows those five steps and the two choices, server then location, that nginx makes inside the worker. It shows server selection as one step; in practice SNI can choose the server and certificate during TLS, and the `Host` header confirms the server for the request afterward.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/nginx-light.svg" alt="One request for https://app.example.internal/api/orders through nginx. 1: the browser connects to an nginx worker on port 443, which completes TLS; the name the browser sends through SNI can select the server block and its certificate. 2: after TLS, nginx picks the server block for the request by listening address, then by the request line and Host header. 3: inside that server it picks a location block by matching the URI /api/orders. 4: the proxy_pass in that location forwards the request to a server in the field_app upstream group, here 127.0.0.1:9000. 5: the response returns through nginx to the browser, and nginx logs it with its status and timings. Most failures come from nginx picking a different server or location than expected." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/nginx-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>SNI can pick the server and certificate during TLS; the Host header then selects the server for the request, and nginx picks a location block, before any backend sees the request. The response returns through nginx, which logs it on the way out.</figcaption>
</figure>

Every section below configures one of those steps. Most failures come from nginx picking a different server or location than you expected.

## Install and Choose a Release Line

Before you install, decide which release line you want. nginx ships two. **Mainline** (odd minor version, 1.31 now) receives new features and all fixes. **Stable** (even minor version, 1.30 now) is branched from mainline once a year, in April, and afterwards receives only security and critical fixes. nginx publishes security releases for both lines on the same day. Both lines are fit for production. Pick stable when you want fewer changes, and mainline when you want new directives sooner.

Your distribution's `nginx` package is usually an older series. The distribution copies (backports) security fixes into it without changing the version series. The nginx.org package repositories carry the current stable and mainline builds; their setup steps are on the [Linux packages page](https://nginx.org/en/linux_packages.html). Official container images are tagged by series, such as `nginx:1.30`, and by exact version, such as `nginx:1.30.9`.

Install the distribution package on Debian or Ubuntu:

```console
$ sudo apt install nginx
```

Install it on RHEL, Fedora or a rebuild:

```console
$ sudo dnf install nginx
```

Debian and Ubuntu start the service at install time; RHEL and Fedora do not. Start nginx now and at every boot:

```console
$ sudo systemctl enable --now nginx
```

Confirm it answers on port 80. Expect a `200 OK` status line from the default page:

```console
$ curl --head http://127.0.0.1/
```

Show the version, build options and compiled-in modules:

```console
$ nginx -V
```

Check this output whenever nginx reports `unknown directive`: the directive may belong to a module that your build does not include. For example, the real-IP module used later in this manual is optional when you build from source, although the nginx.org and most distribution packages include it.

## Follow a Request Through the Configuration

With nginx installed, learn to read its configuration the way nginx does before you change anything. The configuration is a tree of **contexts**, which are blocks that hold directives. A **directive** is one setting, such as `listen 8080;`, and it is valid only in the contexts its documentation lists.

| Context | What It Holds |
| --- | --- |
| main (top level) | Processes, the error log, the PID file and module loading |
| `events` | Connection processing settings |
| `http` | Shared HTTP settings, `upstream` groups, caches, rate-limit zones and maps |
| `server` | One virtual host: its listeners, names and TLS settings |
| `location` | Handling for a set of request URIs |
| `stream` | TCP and UDP proxying, when that module is built in |

Packages split the configuration across files. The main file, usually `/etc/nginx/nginx.conf`, includes `conf.d/*.conf` or `sites-enabled/*` inside the `http` block. A file you drop there must therefore contain `server` blocks, not another `http` block.

nginx chooses a `server` block in steps:

1. It keeps the servers whose `listen` matches the address and port the connection arrived on, and starts in the default one among them.
2. On a TLS listener, it can select a server by the SNI name during the handshake, which decides the certificate the client sees.
3. After TLS, it matches the `Host` header against `server_name`: exact names first, then names with a leading wildcard (`*.example.internal`), then names with a trailing wildcard (`app.example.*`), then regular expressions in file order.

If nothing matches, the server marked `default_server` on that listener answers, or the first one defined. For example, if one server lists `app.example.internal` and another lists `*.example.internal`, a request for `app.example.internal` reaches the first, and a request for `typo.example.internal` reaches the second. A request for `unknown.test` reaches the default server. That fallback is why an unknown host name often reaches the wrong site.

Within the server, nginx chooses a `location` for the URI:

1. An exact match (`location = /healthz`) wins immediately.
2. Otherwise nginx remembers the longest matching prefix (`location /api/`). If that prefix carries `^~`, it wins.
3. Otherwise regular-expression locations (`~` case-sensitive, `~*` case-insensitive) are tried in file order, and the first match wins.
4. If no regular expression matches, the remembered longest prefix wins.

Print the configuration currently on disk, with every include expanded. This shows what a successful reload would load, not necessarily what the running workers use:

```console
$ sudo nginx -T
```

Read this output instead of guessing from file names. It can contain credentials and internal addresses, so remove them before you share it.

## Run a Local Lab

A disposable configuration lets you try every example in this manual without touching a real site. This one binds only to loopback port 8080, keeps its PID file and logs under `/tmp`, and answers without any backend.

Save it as `/tmp/nginx-field.conf`:

```nginx
worker_processes 1;
pid /tmp/nginx-field.pid;
error_log /tmp/nginx-field-error.log notice;

events {
    worker_connections 128;
}

http {
    access_log /tmp/nginx-field-access.log;
    server {
        listen 127.0.0.1:8080;
        server_name localhost;
        location = /healthz {
            default_type text/plain;
            return 200 "ready\n";
        }
        location / {
            return 404;
        }
    }
}
```

Packaged builds keep temporary files under a root-owned directory, so run the lab with `sudo`. Check the file:

```console
$ sudo nginx -t -c /tmp/nginx-field.conf
```

Start the lab instance. It runs beside any system nginx, and it fails with `Address already in use` if something already listens on port 8080:

```console
$ sudo nginx -c /tmp/nginx-field.conf
```

Request the health endpoint:

```console
$ curl --fail --show-error http://127.0.0.1:8080/healthz
ready
```

Request any other path and confirm you get a 404 rather than `ready`. A health endpoint that answers every URI hides routing mistakes.

Stop the lab instance gracefully when you finish:

```console
$ sudo nginx -s quit -c /tmp/nginx-field.conf
```

The `-c` flag makes `nginx -s` read this configuration's PID file, so the signal reaches the lab and not the system service.

## Deploy nginx

The lab runs nginx from a package. This section runs the same nginx as a container, with Kubernetes manifests or Docker Compose supplying the configuration. The `server` blocks you write in the later sections go into the same configuration file in either case. [Install and Choose a Release Line](#install-and-choose-a-release-line) covers the distribution package and explains the image tags. Both examples pin the official `nginx:1.30.9` image.

### On Kubernetes With Helm

No Helm chart from the nginx project deploys plain nginx as a web server or reverse proxy, so this manual deploys it with manifests instead. Other Kubernetes products carry the nginx name, and none of them is the plain nginx this manual teaches:

- The community `ingress-nginx` chart deploys an Ingress controller (the component that turns Kubernetes Ingress objects into proxy routes). That project was retired in March 2026; see [Choosing nginx, HAProxy or Traefik](#choosing-nginx-haproxy-or-traefik).
- NGINX Ingress Controller and NGINX Gateway Fabric come from the nginx project itself. They are separate, maintained products with their own charts.

The long-standing community chart for plain nginx is Bitnami's. In 2025 Bitnami moved most of its free container images to a legacy repository that no longer receives updates, so you cannot keep the chart's default images patched without a paid subscription. Use the manifests below instead. If your team packages its own charts, wrap those manifests in one as [the Helm manual](/docs/helm/) describes.

### On Kubernetes With Manifests

Manifests mount your own `nginx` configuration from a ConfigMap (a Kubernetes object that holds configuration files), so you keep the hand-written virtual hosts this manual builds. Save this as `nginx-manifests.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: field-web
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: field-nginx-conf
  namespace: field-web
data:
  default.conf: |
    server {
        listen 8080;
        location /healthz {
            default_type text/plain;
            return 200 "ready\n";
        }
        location / {
            root /usr/share/nginx/html;
        }
    }
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: field-nginx
  namespace: field-web
spec:
  replicas: 2
  selector:
    matchLabels:
      app: field-nginx
  template:
    metadata:
      labels:
        app: field-nginx
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 101
        runAsGroup: 101
      containers:
        - name: nginx
          image: nginx:1.30.9
          ports:
            - containerPort: 8080
          resources:
            requests:
              cpu: 100m
              memory: 64Mi
          readinessProbe:
            httpGet:
              path: /healthz
              port: 8080
          livenessProbe:
            httpGet:
              path: /healthz
              port: 8080
          volumeMounts:
            - name: conf
              mountPath: /etc/nginx/conf.d
              readOnly: true
            - name: cache
              mountPath: /var/cache/nginx
            - name: run
              mountPath: /run
      volumes:
        - name: conf
          configMap:
            name: field-nginx-conf
        - name: cache
          emptyDir: {}
        - name: run
          emptyDir: {}
---
apiVersion: v1
kind: Service
metadata:
  name: field-nginx
  namespace: field-web
spec:
  selector:
    app: field-nginx
  ports:
    - port: 80
      targetPort: 8080
```

The pod runs nginx as UID 101, the `nginx` user built into the official image, instead of root. Three details make that work:

- The server listens on 8080. Many Kubernetes clusters do not let a non-root process bind a port below 1024 (a privileged port), and 8080 works everywhere.
- The image's `/var/cache/nginx` (temporary files) and `/run` (the PID file) belong to root. The two `emptyDir` volumes (empty, writable directories that live as long as the pod) give UID 101 somewhere to write. Without them the pod crash loops with `mkdir() "/var/cache/nginx/client_temp" failed (13: Permission denied)`.
- nginx logs a warning that the `user` directive is ignored. That warning is expected when the master process does not run as root.

Apply the manifests:

```console
$ kubectl apply -f nginx-manifests.yaml
```

Confirm both pods are running and ready:

```console
$ kubectl -n field-web get pods
```

nginx does not watch its configuration files. After you change the ConfigMap, restart the pods so they read the new version:

```console
$ kubectl -n field-web rollout restart deployment/field-nginx
```

### With Docker Compose

Compose suits a single host serving static files or proxying to backends on the same machine. Bind mounts (host directories mounted into the container) hold the configuration and content outside the image, so you can change either without rebuilding the image. Do not use named volumes here: Docker fills a new named volume from the image, so it would start with the image's own `default.conf` on port 80 instead of yours.

In an empty project directory, create `conf.d/` and `html/`. Save the `server` block under `default.conf: |` in the manifests example as `conf.d/default.conf` (without the YAML indentation), put your content in `html/`, and save this as `compose.yaml`:

```yaml
services:
  nginx:
    image: nginx:1.30.9
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - ./conf.d:/etc/nginx/conf.d:ro
      - ./html:/usr/share/nginx/html:ro
    healthcheck:
      test: ["CMD", "curl", "--fail", "http://127.0.0.1:8080/healthz"]
      interval: 30s
      timeout: 3s
      retries: 3
```

Start the service:

```console
$ docker compose up -d
```

Confirm the container reports `healthy`. The first health check runs 30 seconds after start:

```console
$ docker compose ps
```

Prove it answers from the host:

```console
$ curl --fail --show-error http://127.0.0.1:8080/healthz
```

Both examples are lab starting points. For production, add TLS as shown in [Terminate TLS and Verify the Upstream](#terminate-tls-and-verify-the-upstream). Keep certificates and any upstream credentials out of the image, as [the Secrets Management manual](/docs/secrets/) describes. Run more than one instance behind a load balancer or Kubernetes Service, so one failed instance does not take the site down.

## Serve Files Without Exposing the Host

Serving static files is the most basic job nginx does, and the mistakes are about filesystem access. The **document root** is the directory nginx serves files from. The worker needs read permission on the files and execute (traverse) permission on every directory above them. Keep secrets and source repositories outside the document root, and never make the tree world-writable to fix a 403.

This server belongs inside `http`:

```nginx
server {
    listen 127.0.0.1:8081;
    server_name docs.example.internal;
    root /srv/field-docs;
    location / {
        try_files $uri $uri/ =404;
    }
}
```

`try_files` checks for a file at the URI, then a directory, and returns 404 if neither exists. `root` appends the full request URI to the path, so `/guide/a.html` maps to `/srv/field-docs/guide/a.html`. `alias`, used inside a location, replaces the matched location prefix instead. Test a nested path and a trailing slash whenever you switch between them.

Show the permissions on a file and every directory above it:

```console
$ namei -l /srv/field-docs/index.html
```

A 403 can also come from SELinux or AppArmor (Linux security modules that restrict what a process may read), or from a directory request when listing is off. The error log names the cause, so read it before you change permissions.

## Proxy to an Application

Static files are the exception; most nginx deployments forward requests to an application. Name the backend in an `upstream` block so the route and the backend address change independently. These blocks belong inside `http`, and the backend must already answer HTTP on loopback port 9000.

Every proxying location in this manual sends the same three headers to the backend. Put them in one file so each location can include them. Save it as `/etc/nginx/proxy_headers.conf`; in a container, mount it at that path as you mount `conf.d/`:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Forwarded-For $remote_addr;
```

Then define the upstream and the server:

```nginx
upstream field_app {
    server 127.0.0.1:9000;
    keepalive 16;
}

server {
    listen 127.0.0.1:8082;
    server_name app.example.internal;
    location / {
        proxy_pass http://field_app;
        proxy_http_version 1.1;
        include /etc/nginx/proxy_headers.conf;
        proxy_set_header Connection "";
        proxy_connect_timeout 3s;
        proxy_read_timeout 30s;
    }
}
```

Since 1.29.7, and therefore in all of 1.30, nginx speaks HTTP/1.1 to upstreams and keeps upstream connections open for reuse by default (32 idle connections per worker). The `proxy_http_version` and `Connection` lines are then redundant but harmless. Older builds, including many distribution packages, still need them for upstream keepalive. Without `proxy_set_header Host`, nginx sends the upstream group's name (`field_app`) as the `Host` header, which many applications reject.

Locations do not inherit settings from sibling locations: a `location /api/` beside `location /` gets none of the headers set inside `location /`. A location inherits `proxy_set_header` directives from its parent `server` or `http` block only when it defines none of its own. Include `proxy_headers.conf` in every proxying location, including one that adds its own `proxy_set_header` lines, as the later examples do.

This configuration sets `X-Forwarded-For` to the address nginx sees and discards any value the client sent. That is correct when nginx is the first proxy. When other proxies sit in front, set up trust as described in [Trust Forwarded Addresses Explicitly](#trust-forwarded-addresses-explicitly).

Test the virtual host without changing DNS. `--resolve` makes `curl` send the name to the address you give:

```console
$ curl --fail --show-error --resolve app.example.internal:8082:127.0.0.1 http://app.example.internal:8082/
```

### Preserve or Replace a URI Prefix

Whether `proxy_pass` carries a URI part changes the path the backend receives, and a trailing slash counts as a URI part. With a URI, nginx replaces the matched location prefix with it. Without one, it forwards the original path.

This location removes `/api/`, so `/api/orders` reaches the backend as `/orders`:

```nginx
location /api/ {
    proxy_pass http://field_app/;
    include /etc/nginx/proxy_headers.conf;
}
```

This location forwards `/api/orders` unchanged:

```nginx
location /api/ {
    proxy_pass http://field_app;
    include /etc/nginx/proxy_headers.conf;
}
```

Variables in `proxy_pass` and regular-expression locations follow different rules, described in the proxy module documentation. Confirm the path in the backend's request log. Test redirects and encoded characters as well as the normal case.

### Keep Retries Visible

When an upstream fails, nginx can retry the request on the next server (`proxy_next_upstream`). By default it does not retry a non-idempotent request, one that is not safe to repeat, such as a POST, once it was sent. Do not widen retries to hide 502 errors: a retried payment or enrollment runs twice unless the application detects the duplicate. Log `$upstream_addr` and `$upstream_status`, which list every server one request tried, as shown in [Read Logs as Evidence](#read-logs-as-evidence).

## Terminate TLS and Verify the Upstream

Once plain HTTP works, add TLS. nginx usually terminates client TLS and may open a second, separate TLS connection to the backend. Verifying the client-facing certificate says nothing about the backend connection, and nginx does not verify backend certificates unless you ask it to. Certificate files, chains and private CAs (certificate authorities you run yourself) are covered in [the TLS and Certificates manual](/docs/tls_certificates/); this section shows only the nginx side.

This server terminates TLS and verifies the backend by name against a private CA bundle:

```nginx
server {
    listen 443 ssl;
    server_name app.example.internal;
    ssl_certificate /etc/nginx/tls/server-chain.pem;
    ssl_certificate_key /etc/nginx/tls/server.key;

    location / {
        proxy_pass https://192.0.2.20:8443;
        proxy_ssl_server_name on;
        proxy_ssl_name backend.example.internal;
        proxy_ssl_trusted_certificate /etc/nginx/tls/backend-ca.pem;
        proxy_ssl_verify on;
        proxy_ssl_verify_depth 3;
        proxy_set_header Host backend.example.internal;
    }
}
```

What each setting does, and which default it changes:

- `ssl_certificate` holds the leaf certificate (the one issued for this server name) followed by its intermediates.
- Since 1.27.3 the default `ssl_protocols` is TLS 1.2 and 1.3, so you rarely need to set it.
- `proxy_ssl_verify` is off by default, so nginx accepts any backend certificate until you turn it on.
- `proxy_ssl_server_name` is off by default, so nginx sends no SNI (Server Name Indication, the name a client sends during the handshake so the server can pick a certificate).
- `proxy_ssl_verify_depth` defaults to 1, which allows one intermediate certificate between the backend certificate and your CA. Raise it when the chain has more, as the `3` here allows.
- `proxy_ssl_name` sets the name nginx sends as SNI and checks in the backend certificate. The `Host` header selects the application's virtual host. The two often match but belong to different layers.

Inspect the certificate chain nginx presents, with name checking and an abort on any error:

```console
$ openssl s_client -connect app.example.internal:443 -servername app.example.internal -verify_hostname app.example.internal -verify_return_error -CAfile lab-root.pem </dev/null
```

When verification fails, fix the name, the clock, the chain or the trust bundle. Do not switch to `curl --insecure` or turn verification off. After you rotate a certificate, test a new connection: existing TLS sessions keep working while new handshakes can fail.

## Require Client Certificates

Server TLS proves the server's identity to the client. Mutual TLS (mTLS) also makes the client prove it holds a private key whose certificate chains to a CA you trust. Choosing that CA, the certificate fields and rotation belongs to [the mTLS and X.509 manual](/docs/mtls_x509/). In nginx, add these lines to the TLS server:

```nginx
ssl_client_certificate /etc/nginx/tls/client-ca.pem;
ssl_verify_client on;
ssl_verify_depth 3;
```

`ssl_client_certificate` also sends the CA names to clients during the handshake. Use `ssl_trusted_certificate` instead when you do not want that list disclosed. The result is in `$ssl_client_verify` and the client's subject in `$ssl_client_s_dn`. `ssl_verify_depth` defaults to 1, which allows one intermediate certificate between the client certificate and your CA.

Send a request with a lab client identity:

```console
$ curl --fail --show-error --cacert lab-root.pem --cert client-chain.pem --key client.key https://app.example.internal/
```

Also test with no certificate and with one from an unrelated CA; both must fail. A verified certificate proves who the client is, not what it may do, so the application still decides what each identity may do. If you pass the identity to the backend in a header, set that header in nginx on every request and block direct access to the backend, or any client can send the header itself.

## Proxy Server-Sent Events and WebSockets

Some routes send data continuously instead of one complete response. nginx buffers upstream responses by default. Buffering suits ordinary pages but delays streams, where each event must arrive as soon as it is sent. Turn buffering off only for the streaming route.

Server-sent events (SSE) are a one-way stream of text events from server to browser over one long HTTP response. A location for them:

```nginx
location /events {
    proxy_pass http://field_app;
    include /etc/nginx/proxy_headers.conf;
    proxy_buffering off;
    proxy_read_timeout 75s;
}
```

`proxy_read_timeout` (default 60 seconds) bounds the gap between two reads from the backend, not the whole response. Set it above the application's heartbeat interval, and test a stream with no events for several minutes as well as a busy one.

WebSocket is a two-way connection that starts as an HTTP request and then switches protocol. It needs the `Upgrade` and `Connection` headers passed explicitly, because they are hop-by-hop headers: they apply to one connection, so a proxy never forwards them on its own. Define this map in `http`:

```nginx
map $http_upgrade $field_connection {
    default upgrade;
    '' close;
}
```

Use it in the WebSocket location:

```nginx
location /socket {
    proxy_pass http://field_app;
    proxy_http_version 1.1;
    include /etc/nginx/proxy_headers.conf;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $field_connection;
    proxy_read_timeout 75s;
}
```

A plain GET does not test a WebSocket endpoint. Use a WebSocket client to prove the `101 Switching Protocols` response and a message in each direction.

## Cache Only Responses That Can Be Shared

A proxy cache stores backend responses and returns them to later clients without asking the backend. That changes who receives a stored response and for how long. Start with one route of public assets that do not change, and keep sessions, personal data and authenticated APIs out of it.

Define the cache in `http`. nginx creates the last directory of the path but not its parents:

```nginx
proxy_cache_path /var/cache/nginx/field
    levels=1:2 keys_zone=field_assets:10m
    max_size=256m inactive=1h;
```

`levels` sets the subdirectory layout on disk. `keys_zone` names a shared memory zone for cache keys; one megabyte holds about 8,000 keys. `max_size` is the cache manager's eviction threshold, not a hard filesystem quota: the manager removes entries after the cache exceeds it. Leave headroom for temporary and newly written files, monitor free space, and use a filesystem limit when exceeding a disk budget must be impossible. `inactive` removes entries nobody requested for an hour.

Apply it to the chosen route only:

```nginx
location /public-assets/ {
    proxy_pass http://field_app;
    include /etc/nginx/proxy_headers.conf;
    proxy_cache field_assets;
    proxy_cache_valid 200 5m;
    proxy_cache_bypass $http_authorization $http_cookie;
    proxy_no_cache $http_authorization $http_cookie;
    add_header X-Cache-Status $upstream_cache_status always;
}
```

The bypass and no-cache lines skip the cache for any request that carries credentials or cookies. Request the same asset twice and read `X-Cache-Status`. Expect `MISS` on the first request and `HIT` on the second. A `MISS` every time means the backend forbids caching, for example with `Set-Cookie` or `Cache-Control: private`:

```console
$ curl --silent --output /dev/null --dump-header - --resolve app.example.internal:8082:127.0.0.1 http://app.example.internal:8082/public-assets/app.css
```

Before you enable a cache for real traffic, check the backend's `Cache-Control` and `Set-Cookie` headers, how responses vary by request, how you will remove a bad entry and how much disk it may use.

## Limit Request Rates per Client

A request-rate limit protects a route, such as a login page, from too many requests. It counts requests per key, usually the client address. Confirm nginx sees the real client first: behind NAT (network address translation) or another proxy, one address can stand for many users.

Define a zone in `http` that allows 5 requests per second per address:

```nginx
limit_req_zone $binary_remote_addr zone=field_login:10m rate=5r/s;
```

Apply it to the login route, first in dry-run mode, which logs what would be rejected without rejecting it:

```nginx
location /login {
    limit_req zone=field_login burst=10 nodelay;
    limit_req_status 429;
    limit_req_dry_run on;
    proxy_pass http://field_app;
    include /etc/nginx/proxy_headers.conf;
}
```

`burst=10` lets up to 10 extra requests through in a short spike. `nodelay` serves those extra requests at once instead of spacing them out. `limit_req_status` changes the rejection from the default 503 to 429 (Too Many Requests). During normal traffic, watch the error log for lines that contain `limiting requests`. Remove `limit_req_dry_run` once the numbers fit. A request limit does not replace connection limits, `client_max_body_size` or authentication; each bounds different work.

## Trust Forwarded Addresses Explicitly

Rate limits and logs both depend on the client address. When nginx sits behind a load balancer or CDN (content delivery network), `$remote_addr` is that proxy, not the client. The real-IP module replaces it with an address from a header, but only for connections from addresses you list. If you trust every source, any client can choose the address your logs and limits see.

For one known upstream proxy:

```nginx
set_real_ip_from 192.0.2.5;
real_ip_header X-Forwarded-For;
real_ip_recursive on;
```

With `real_ip_recursive on`, nginx reads the header from right to left and takes the first address that is not trusted. Send a forged `X-Forwarded-For` from an untrusted host and confirm it does not become the client address.

The PROXY protocol is an alternative. It carries the client address in a short header before the TCP stream, so it also works for non-HTTP traffic. Both ends must agree: enable it with `listen ... proxy_protocol` and `real_ip_header proxy_protocol`, and only on a listener that ordinary clients cannot reach. [The HAProxy manual](/docs/haproxy/#preserve-client-addresses-intentionally) explains the sending side.

## Read Logs as Evidence

When a request fails, logs tell you which hop failed, provided they record upstream detail. Keep cookies, authorization headers and query strings out of routine logs, because they can hold credentials.

This format belongs in `http` and logs the path without the query string:

```nginx
log_format field '$remote_addr $request_method $uri '
                 'status=$status bytes=$body_bytes_sent '
                 'time=$request_time upstream=$upstream_addr '
                 'upstream_status=$upstream_status '
                 'upstream_time=$upstream_response_time';
access_log /var/log/nginx/field-access.log field;
```

`$request_time` is the whole request as nginx saw it; `$upstream_response_time` is the backend's share. A large gap between them points at the client or at nginx. A large upstream time points at the application.

Show recent service messages:

```console
$ sudo journalctl -u nginx -n 100 --no-pager
```

Most packages write access and error logs to files under `/var/log/nginx`, so an empty journal does not mean no errors. Check the `access_log` and `error_log` directives in the output of `nginx -T`.

Follow the error log while you reproduce a failure:

```console
$ sudo tail -f /var/log/nginx/error.log
```

## Reload and Prove the Result

Every change in this manual ends with a test and a reload. A configuration test catches syntax errors and missing files. It does not prove that DNS, the backend, certificate trust or authorization work, so finish every change with real requests.

Test the service configuration:

```console
$ sudo nginx -t
```

A reload applies the change to all new requests. If the new configuration is invalid, the master logs the error and keeps running the old configuration, so a reload that reports success can still leave the old configuration in place. On a redundant service, change one instance first. Keep a copy of the previous configuration and certificates.

Reload the service:

```console
$ sudo systemctl reload nginx
```

Then make a fresh TLS connection, a normal request and a request that must be refused. To roll back, restore the previous configuration as a complete set, test it and reload again. Always restore a certificate together with its matching key. Long-lived connections such as WebSockets stay on old workers until they close, so watch them after a change and after a rollback.

## Run It Disconnected

On a site without internet access, everything nginx needs at startup must already be there. Carry the exact package or image, its dependencies, the configuration, certificates, trust bundles and the rollback set, with their checksums.

Remove dependencies on public DNS. nginx resolves ordinary upstream host names when it loads the configuration, and a name that does not resolve stops it from starting. A `resolver` directive alone does not change this. Dynamic upstream DNS needs a shared-memory `zone` in the `upstream` block, the `resolve` parameter on its `server` lines, and a reachable `resolver`; a `proxy_pass` with variables resolves names through a different path. Test the exact mode your disconnected deployment uses. Certificates need a local renewal path, such as an internal CA, and expiry monitoring that alerts inside the site. Test a cold start (a full stop and start, not a reload) while disconnected. An instance that is already running can hide a startup dependency.

## Failure Modes and Fixes

Start with the error log and with which `server` and `location` handled the request. An HTTP status tells you the symptom, not always which component produced it: a proxy or load balancer in front of nginx can return the same codes.

### Startup Fails With Address Already in Use

The error log shows `bind() to 0.0.0.0:80 failed (98: Address already in use)`. Another process, often a second nginx or another web server, already listens on that port. Show which process owns it:

```console
$ sudo ss -ltnp 'sport = :80'
```

Stop or move the other process, or change the `listen` port. If the owner is an old nginx master, stop it with `sudo nginx -s quit` before you start the service.

### A Changed Configuration Has No Effect

The reload reported success but nginx still behaves the old way. Either the file you edited is not included, or the new configuration failed its check and nginx kept the old one. Search the configuration on disk for your change; `nginx -T` reads the files, not the configuration the running workers use:

```console
$ sudo nginx -T
```

If your change is missing, fix the `include` path or move the file. If it is present, run `sudo nginx -t`, read the error log to confirm the reload succeeded, and then verify the request behavior. On Kubernetes, restart the pods after you change the ConfigMap, as shown in [On Kubernetes With Manifests](#on-kubernetes-with-manifests).

### Requests Reach the Wrong Site

The `Host` header matched no `server_name` on that listener, so the default server answered. Send the exact name and compare the response with what you expect:

```console
$ curl --verbose --resolve app.example.internal:443:127.0.0.1 https://app.example.internal/
```

Compare that name with the `server_name` values in `nginx -T`, and check which server has `default_server`. Make the default server return 444 (nginx closes the connection without a response) or 404 for unknown names, so mistakes show up at once.

### 403 Forbidden for a File That Exists

The error log tells the causes apart. `(13: Permission denied)` means the worker cannot read the file or traverse a directory above it; run `namei -l` on the file. The same error with correct permissions points at SELinux or AppArmor; check the audit log. `directory index of ... is forbidden` means a directory was requested, it has no index file and listing is off.

### 404 Only Behind the Proxy

The path the backend receives differs from the one you expect. Check the trailing slash on `proxy_pass`, as described in [Preserve or Replace a URI Prefix](#preserve-or-replace-a-uri-prefix), and compare the backend's request log with the client's URL.

### 502 Bad Gateway

nginx could not get a valid response from the backend. The error log names the reason:

- `connect() failed (111: Connection refused)` means nothing listens on that address.
- `upstream prematurely closed connection` means the backend crashed or closed early.
- An SSL error means a protocol or trust mismatch.

Test the backend from the nginx host with the same name and CA. If the backend speaks only TLS while `proxy_pass` uses `http://`, fix the scheme, not the timeouts.

### 504 Gateway Timeout

The backend did not answer within `proxy_read_timeout` (60 seconds by default). First find which component produced the 504; a proxy in front of nginx may have a shorter deadline. Then compare `$upstream_response_time` in the access log with the application's own timings before you raise any timeout.

### 413 Request Entity Too Large on Uploads

The request body exceeded `client_max_body_size`, which defaults to 1 MB. Raise it in the `server` or `location` that accepts uploads, not globally.

### Server-Sent Events Arrive in Bursts

Response buffering or compression is holding events. Set `proxy_buffering off` on the streaming location, or have the backend send `X-Accel-Buffering: no`. If `gzip` is on for that route, turn it off there.

### WebSocket Disconnects After About a Minute

The connection was idle longer than `proxy_read_timeout`. Raise it on the WebSocket location or have the application send ping frames more often.

### Login Redirect Loop

The application sees the wrong scheme or host and redirects back to itself. Check `X-Forwarded-Proto` and `Host` as the backend receives them, and the callback URL registered with the identity provider. [The oauth2-proxy manual](/docs/oauth2_proxy/#endless-redirect-between-the-app-and-the-idp) covers this loop in detail.

### Reload Succeeded but New TLS Connections Fail

The new certificate and key do not match, the chain is incomplete, or the name is missing from the certificate. Test with the `openssl s_client` command in [Terminate TLS and Verify the Upstream](#terminate-tls-and-verify-the-upstream), and compare the key and certificate as shown in [the TLS and Certificates manual](/docs/tls_certificates/#private-key-does-not-match-the-certificate).

### The Pod Crash Loops With Permission Denied

The container runs as a non-root user, and nginx cannot write its temporary files or PID file. The pod log shows `mkdir() "/var/cache/nginx/client_temp" failed (13: Permission denied)` or an `open()` failure on the PID file:

```console
$ kubectl -n field-web logs deployment/field-nginx
```

Mount writable `emptyDir` volumes at `/var/cache/nginx` and `/run`, as in [On Kubernetes With Manifests](#on-kubernetes-with-manifests), and listen on port 1024 or higher, such as 8080.

### Configuration Test Reports an Unknown Directive

The directive comes from a module your build lacks, or from a newer release. Check `nginx -V` for the module and the directive's documentation for the version that added it.

## Choosing nginx, HAProxy or Traefik

All three proxies terminate TLS, route by host and path, balance across backends and check backend health, so the choice is rarely about a missing feature. Choose by where your routes come from and what else the proxy must do:

- **nginx** suits a host that also serves static files, caches responses or carries many hand-written virtual hosts.
- **HAProxy** suits a dedicated load balancer: TCP and HTTP balancing with detailed health checks, connection queues, per-client rate limits in stick tables (in-memory tables of counters per client), and a runtime API that adds a server or stops traffic to one without a reload. See [the HAProxy manual](/docs/haproxy/).
- **Traefik** suits platforms where services appear and disappear, because it builds routes from container labels or Kubernetes resources and can get certificates by itself through **ACME** (the protocol that Let's Encrypt and similar certificate authorities use). The cost is that routing lives in labels, custom resources and provider state, not in one file you read top to bottom. See [the Traefik manual](/docs/traefik/).

If your team already runs one of them well, keep it unless you need a feature it lacks. Moving to another proxy for one feature usually takes more work than it saves.

In [Kubernetes](/docs/kubernetes/), the community `ingress-nginx` controller was retired in March 2026 and its repository made read-only, so it receives no further fixes. The NGINX Ingress Controller and NGINX Gateway Fabric from the nginx project are separate, maintained products. Traefik can read `ingress-nginx` annotations, which helps a migration away from it.

## Quick Reference

| Task | Command |
| --- | --- |
| Start now and at boot | `sudo systemctl enable --now nginx` |
| Version, build options and modules | `nginx -V` |
| Test the configuration | `sudo nginx -t` |
| Print the configuration on disk, includes expanded | `sudo nginx -T` |
| Reload gracefully | `sudo systemctl reload nginx` |
| Service state | `systemctl status nginx --no-pager` |
| Recent service messages | `sudo journalctl -u nginx -n 100 --no-pager` |
| Follow the error log | `sudo tail -f /var/log/nginx/error.log` |
| Listening sockets and their processes | `sudo ss -ltnp` |
| File and parent permissions | `namei -l <path>` |
| Test a virtual host without DNS | `curl --resolve <name>:<port>:127.0.0.1 http://<name>:<port>/` |
| Probe a TLS endpoint | `openssl s_client -connect <host>:443 -servername <host> -verify_return_error` |
| Lab instance: test, start, stop | `sudo nginx -t -c <file>`, `sudo nginx -c <file>`, `sudo nginx -s quit -c <file>` |
| Deploy with plain manifests | `kubectl apply -f nginx-manifests.yaml` |
| Apply a changed ConfigMap | `kubectl -n <namespace> rollout restart deployment/<name>` |
| Deploy with Compose | `docker compose up -d` |

| Directive | Default | Why It Matters |
| --- | --- | --- |
| `proxy_read_timeout` | 60s | Idle gap allowed between backend reads |
| `proxy_connect_timeout` | 60s | Time to open a backend connection |
| `client_max_body_size` | 1m | Larger request bodies get 413 |
| `proxy_http_version` | 1.1 (since 1.29.7; 1.0 before) | Upstream keepalive needs 1.1 |
| `keepalive` (upstream) | 32 per worker (since 1.29.7) | Idle backend connections kept open |
| `proxy_buffering` | on | Turn off for streaming routes |
| `proxy_ssl_verify` | off | Backend certificates are not checked unless enabled |
| `proxy_ssl_server_name` | off | No SNI is sent to the backend unless enabled |
| `ssl_verify_depth`, `proxy_ssl_verify_depth` | 1 | Allows one intermediate; raise for longer chains |
| `ssl_protocols` | TLSv1.2 TLSv1.3 (since 1.27.3) | Older protocols are off |
| `limit_req_status` | 503 | Set 429 for rate limits |

## Sources

- [nginx downloads](https://nginx.org/en/download.html) and [CHANGES](https://nginx.org/en/CHANGES), [CHANGES-1.30](https://nginx.org/en/CHANGES-1.30): current mainline and stable versions, release dates and the 1.27.3 and 1.29.7 default changes.
- [Linux packages](https://nginx.org/en/linux_packages.html): official package repositories for stable and mainline.
- [Beginner's guide](https://nginx.org/en/docs/beginners_guide.html) and [controlling nginx](https://nginx.org/en/docs/control.html): contexts, master and worker processes, signals and reload behavior, including keeping the old configuration when a new one fails.
- [How nginx processes a request](https://nginx.org/en/docs/http/request_processing.html), [server names](https://nginx.org/en/docs/http/server_names.html) and [`ngx_http_core_module`](https://nginx.org/en/docs/http/ngx_http_core_module.html): server and location selection, `root`, `alias`, `try_files`, `client_max_body_size`.
- [`ngx_http_proxy_module`](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) and [`ngx_http_upstream_module`](https://nginx.org/en/docs/http/ngx_http_upstream_module.html): `proxy_pass` URI rules, timeouts, buffering, caching and cache key sizing, upstream TLS and keepalive defaults.
- [`ngx_http_ssl_module`](https://nginx.org/en/docs/http/ngx_http_ssl_module.html): server certificates, protocols and client certificate verification.
- [`ngx_http_realip_module`](https://nginx.org/en/docs/http/ngx_http_realip_module.html) and [`ngx_http_limit_req_module`](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html): trusted client addresses, rate limiting and dry-run mode.
- [WebSocket proxying](https://nginx.org/en/docs/http/websocket.html): the `Upgrade` and `Connection` headers and the idle timeout.
- [Official nginx container image](https://hub.docker.com/_/nginx): image tags, the built-in `nginx` user and running as a non-root user.
- [Kubernetes volumes](https://kubernetes.io/docs/concepts/storage/volumes/) and [Docker volumes](https://docs.docker.com/engine/storage/volumes/): `emptyDir` and ConfigMap volumes, and how Docker fills a new named volume from the image.
- [Ingress NGINX retirement](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/): the March 2026 end of the community controller and its read-only repositories.
