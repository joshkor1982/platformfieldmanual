---
title: "nginx Field Manual"
description: "Run nginx as a web server and reverse proxy: request routing, upstreams, TLS, streaming, caching, rate limits, safe reloads and the failures you meet most."
sidebar:
  label: "nginx"
  order: 22
---

Download the [nginx PDF](/field-manuals/nginx.pdf) for offline use, the [EPUB](/field-manuals/epub/nginx.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#nginx-field-manual).

## About This Manual

This manual covers open source nginx on Linux as a web server and reverse proxy: how a request finds its configuration, serving files, proxying to applications, TLS toward clients and backends, streaming, caching, rate limits, trusted client addresses, logs, safe reloads and the failures you meet most. It leaves out certificate fundamentals (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)), client certificate design (see the [mTLS and X.509 Field Manual](/docs/mtls_x509/)), login in front of an application (see the [oauth2-proxy Field Manual](/docs/oauth2_proxy/)) and the commercial NGINX Plus product. You need a Linux host where you can use `sudo`, `curl` and `openssl`, and a basic grasp of [networking](/docs/networking/) and [systemd](/docs/linux_systemd/).

It was written against the **nginx 1.30 stable** series (1.30.9, released 2026-12-09), with notes where the **1.31 mainline** series (1.31.11, released the same day) or older builds behave differently. Directives, defaults and commands were checked against the nginx.org documentation and change logs on 2026-12-12, and the configurations were syntax-checked and the lab run on an nginx 1.27 container. [Deploy nginx](#deploy-nginx) pins the same `nginx:1.30.9` image in its manifest and Compose examples, and explains why it uses no Helm chart. The `$` is the shell prompt; do not type it. Example names use `example.internal` and addresses come from the documentation range `192.0.2.0/24`.

## What It Is

nginx (pronounced "engine x") is a web server that is most often used as a **reverse proxy**: a server that accepts client connections and forwards each request to one of your applications, called **upstreams** or backends. Clients only ever talk to nginx. That position lets it terminate TLS, pick a backend, add or strip headers, cache responses, limit request rates and serve static files without the application seeing any of it.

One nginx installation runs a **master process**, which reads the configuration and manages the others, and several **worker processes**, which handle connections. A reload makes the master start new workers with the new configuration while the old workers finish their requests, so a valid change takes effect without dropping traffic.

Here is what happens when a browser requests `https://app.example.internal/api/orders`:

1. A worker accepts the TCP connection on port 443 and completes the TLS handshake with the certificate configured for that name.
2. nginx picks a `server` block (a virtual host) by listening address, then by the `Host` header.
3. Inside that server, it picks a `location` block by matching the URI `/api/orders`.
4. The location says `proxy_pass http://field_app`, so nginx opens or reuses a connection to a server in the `field_app` upstream group and forwards the request.
5. The response flows back through nginx, which logs the request with its status and timings.

Every section below configures one of those steps, and most failures come from nginx picking a different server or location than you expected.

## Install and Choose a Release Line

nginx ships two release lines. **Mainline** (odd minor version, 1.31 now) receives new features and all fixes. **Stable** (even minor version, 1.30 now) is branched from mainline once a year, in April, and afterwards receives only security and critical fixes. Security releases land on both lines on the same day. Either line is fit for production; pick stable when you value fewer changes and mainline when you want new directives sooner.

Your distribution's `nginx` package is usually an older series with fixes backported by the distribution. The nginx.org package repositories carry the current stable and mainline builds; their setup steps are on the [Linux packages page](https://nginx.org/en/linux_packages.html). Official container images are tagged by series, such as `nginx:1.30`.

Install the distribution package on Debian or Ubuntu:

```console
$ sudo apt install nginx
```

Install it on RHEL, Fedora or a rebuild:

```console
$ sudo dnf install nginx
```

Show the version, build options and compiled-in modules:

```console
$ nginx -V
```

Check this output whenever nginx reports `unknown directive`: the directive may belong to a module that your build does not include. For example, the real-IP module used later in this manual is optional when you build from source, although the nginx.org and most distribution packages include it.

## Follow a Request Through the Configuration

Before you change anything, learn to read the configuration the way nginx does. It is a tree of **contexts**, blocks that hold directives, and a directive is valid only in the contexts its documentation lists.

| Context | What It Holds |
| --- | --- |
| main (top level) | Processes, the error log, the PID file and module loading |
| `events` | Connection processing settings |
| `http` | Shared HTTP settings, `upstream` groups, caches, rate-limit zones and maps |
| `server` | One virtual host: its listeners, names and TLS settings |
| `location` | Handling for a set of request URIs |
| `stream` | TCP and UDP proxying, when that module is built in |

Packages split the configuration across files. The main file usually includes `conf.d/*.conf` or `sites-enabled/*` inside the `http` block, so a file dropped there must contain `server` blocks, not another `http` block.

nginx chooses a `server` block in two steps. It first keeps the servers whose `listen` matches the address and port the connection arrived on. Among those, it matches the `Host` header against `server_name`: exact names first, then names with a leading wildcard (`*.example.internal`), then a trailing wildcard, then regular expressions in file order. If nothing matches, the server marked `default_server` on that listener answers, or the first one defined. That fallback is why an unknown host name often reaches the wrong site.

Within the server, nginx chooses a `location` for the URI:

1. An exact match (`location = /healthz`) wins immediately.
2. Otherwise nginx remembers the longest matching prefix (`location /api/`). If that prefix carries `^~`, it wins.
3. Otherwise regular-expression locations (`~` case-sensitive, `~*` case-insensitive) are tried in file order, and the first match wins.
4. If no regular expression matches, the remembered longest prefix wins.

Print the complete effective configuration, with every include expanded:

```console
$ sudo nginx -T
```

Read this output instead of guessing from file names. It can contain credentials and internal addresses, so redact it before you share it.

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

The next command starts a second nginx instance beside any system one; it fails with `Address already in use` if something already listens on port 8080.

Start the lab instance:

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

[Install and Choose a Release Line](#install-and-choose-a-release-line) covers the distribution
package and the official container images. This section covers running nginx as a container,
with Kubernetes manifests or Docker Compose supplying the configuration from the sections
above. Kubernetes with Helm applies only indirectly: nginx the project publishes no Helm chart
for running plain nginx as a web server or reverse proxy, which is what this manual covers.

### On Kubernetes With Helm

Two different Kubernetes products carry an nginx name, and neither is the plain web server and
reverse proxy this manual teaches. The community `ingress-nginx` chart deploys an Ingress
controller; [Choosing nginx, HAProxy or
Traefik](#choosing-nginx-haproxy-or-traefik) already covers its retirement in March 2026 and
archived repository. NGINX Ingress Controller and NGINX Gateway Fabric, from the nginx project
itself, are separate, maintained products with their own chart, not plain nginx.

For plain nginx as a workload there is no chart from the nginx project. The long-standing
community chart is Bitnami's, but in 2025 Bitnami moved most of its free container images to a
legacy repository that no longer receives updates, so the chart's default images cannot be kept
patched without a paid subscription. This manual does not recommend it. Deploy plain nginx with
the manifests below, which pin the official `nginx` image, and if your team packages its own
charts, wrap those manifests in one as [the Helm manual](/docs/helm/) describes.

### On Kubernetes With Manifests

Manifests give you the same `nginx.conf` you build throughout this manual, mounted from a
ConfigMap, which suits a hand-written virtual host more than a chart's generated one. Save
this as `nginx-manifests.yaml`:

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
      volumes:
        - name: conf
          configMap:
            name: field-nginx-conf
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

The stock image runs as UID 101 (`nginx`) when it does not need to bind a privileged port, so
listening on 8080 instead of 80 lets `runAsNonRoot` hold. Apply it:

```console
$ kubectl apply -f nginx-manifests.yaml
```

Confirm the pods are running:

```console
$ kubectl -n field-web get pods
```

### With Docker Compose

Compose suits a single host serving static files or proxying to backends on the same machine.
Named volumes hold the configuration and content separately from the image, so updating either
does not mean rebuilding it:

```yaml
services:
  nginx:
    image: nginx:1.30.9
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - field_nginx_conf:/etc/nginx/conf.d:ro
      - field_nginx_html:/usr/share/nginx/html:ro
    healthcheck:
      test: ["CMD", "curl", "--fail", "http://127.0.0.1:8080/healthz"]
      interval: 30s
      timeout: 3s
      retries: 3

volumes:
  field_nginx_conf:
  field_nginx_html:
```

Copy the `default.conf` from the manifests example into the `field_nginx_conf` volume, then
start the service:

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

Each of these is a lab starting point. For production, add TLS termination as shown in
[Terminate TLS and Verify the Upstream](#terminate-tls-and-verify-the-upstream), move
certificates and any upstream credentials out of the image as
[the Secrets manual](/docs/secrets/) describes, and run more than one replica behind a load
balancer or Kubernetes Service rather than the single instance these examples start.

## Serve Files Without Exposing the Host

Serving static files is the simplest job nginx does, and the mistakes are about filesystem access. The worker needs read permission on the files and execute (traverse) permission on every parent directory. Keep secrets and source repositories outside the document root, and never make the tree world-writable to fix a 403.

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

`root` appends the full request URI to the path, so `/guide/a.html` maps to `/srv/field-docs/guide/a.html`. `alias`, used inside a location, replaces the matched location prefix instead. Test a nested path and a trailing slash whenever you switch between them.

Show the permissions on a file and every directory above it:

```console
$ namei -l /srv/field-docs/index.html
```

A 403 can also come from SELinux or AppArmor, or from a directory request when listing is off. The error log names the cause, so read it before you change permissions.

## Proxy to an Application

Most nginx deployments forward requests to an application. Name the backend in an `upstream` block so the route and the backend address change independently. These blocks belong inside `http`, and the backend must already answer HTTP on loopback port 9000.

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
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_connect_timeout 3s;
        proxy_read_timeout 30s;
    }
}
```

Since 1.29.7, and therefore in all of 1.30, nginx speaks HTTP/1.1 to upstreams and keeps upstream connections open by default (32 idle connections per worker). The `proxy_http_version` and `Connection` lines are then redundant but harmless, and older builds, including many distribution packages, still need them for upstream keepalive. Without `proxy_set_header Host`, nginx sends the upstream group's name (`field_app`) as the Host header, which many applications reject.

This configuration sets `X-Forwarded-For` to the address nginx sees, discarding any value the client sent. That is correct when nginx is the first proxy. When other proxies sit in front, set up trust as described in [Trust Forwarded Addresses Explicitly](#trust-forwarded-addresses-explicitly).

Test the virtual host without changing DNS:

```console
$ curl --fail --show-error --resolve app.example.internal:8082:127.0.0.1 http://app.example.internal:8082/
```

### Preserve or Replace a URI Prefix

Whether `proxy_pass` carries a URI part changes the path the backend receives, and the trailing slash is that URI part. With a URI, nginx replaces the matched location prefix with it; without one, it forwards the original path.

This location strips `/api/`, so `/api/orders` reaches the backend as `/orders`:

```nginx
location /api/ {
    proxy_pass http://field_app/;
}
```

This location forwards `/api/orders` unchanged:

```nginx
location /api/ {
    proxy_pass http://field_app;
}
```

Variables in `proxy_pass` and regular-expression locations follow different rules, described in the proxy module documentation. Confirm the path in the backend's request log, and test redirects and encoded characters as well as the happy path.

### Keep Retries Visible

When an upstream fails, nginx can retry the request on the next server (`proxy_next_upstream`). By default it does not retry non-idempotent requests such as POST once they were sent. Do not widen retries to hide 502 errors; a retried payment or enrollment runs twice unless the application deduplicates it. Log `$upstream_addr` and `$upstream_status`, which list every server one request tried, as shown in [Read Logs as Evidence](#read-logs-as-evidence).

## Terminate TLS and Verify the Upstream

nginx usually terminates client TLS and may open a second, separate TLS connection to the backend. Verifying the client-facing certificate says nothing about the backend connection, and nginx does not verify backend certificates unless you ask it to. Certificate files, chains and private CAs are covered in the [TLS and Certificates Field Manual](/docs/tls_certificates/); this section shows only the nginx side.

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

`ssl_certificate` holds the leaf certificate followed by its intermediates. Since 1.27.3 the default `ssl_protocols` is TLS 1.2 and 1.3, so you rarely need to set it. `proxy_ssl_verify` is off by default, `proxy_ssl_server_name` is off by default (no SNI is sent), and `proxy_ssl_verify_depth` defaults to 1, which rejects a backend chain with an intermediate. `proxy_ssl_name` sets the name nginx sends as SNI and checks in the backend certificate; the `Host` header selects the application's virtual host. They often match but belong to different layers.

Inspect the certificate chain nginx presents, with name checking and an abort on any error:

```console
$ openssl s_client -connect app.example.internal:443 -servername app.example.internal -verify_hostname app.example.internal -verify_return_error -CAfile lab-root.pem </dev/null
```

When verification fails, fix the name, the clock, the chain or the trust bundle. Do not switch to `curl --insecure` or turn verification off. After rotating a certificate, test a new connection: existing TLS sessions keep working while new handshakes can fail.

## Require Client Certificates

Mutual TLS (mTLS) makes the client prove possession of a private key whose certificate chains to a CA you trust. Choosing that CA, the certificate fields and rotation belongs to the [mTLS and X.509 Field Manual](/docs/mtls_x509/). In nginx, add these lines to the TLS server:

```nginx
ssl_client_certificate /etc/nginx/tls/client-ca.pem;
ssl_verify_client on;
ssl_verify_depth 3;
```

`ssl_client_certificate` also sends the CA names to clients during the handshake; use `ssl_trusted_certificate` instead when you do not want that list disclosed. The result is in `$ssl_client_verify` and the client's subject in `$ssl_client_s_dn`. `ssl_verify_depth` defaults to 1.

Send a request with a lab client identity:

```console
$ curl --fail --show-error --cacert lab-root.pem --cert client-chain.pem --key client.key https://app.example.internal/
```

Also test with no certificate and with one from an unrelated CA; both must fail. Authentication is not authorization, so the application still decides what each identity may do. If you pass the identity to the backend in a header, set that header in nginx on every request and block direct access to the backend, or any client can send the header itself.

## Support Streaming Deliberately

nginx buffers upstream responses by default, which suits ordinary pages and delays streams whose value lies in each event arriving at once. Turn buffering off only for the streaming route.

A server-sent events location:

```nginx
location /events {
    proxy_pass http://field_app;
    proxy_buffering off;
    proxy_read_timeout 75s;
}
```

`proxy_read_timeout` (default 60 seconds) bounds the gap between two reads from the backend, not the whole response. Set it above the application's heartbeat interval, and test a quiet stream as well as a busy one.

WebSocket needs the `Upgrade` and `Connection` headers passed explicitly, because they are hop-by-hop headers that a proxy never forwards on its own. Define this map in `http`:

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
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $field_connection;
    proxy_read_timeout 75s;
}
```

A plain GET does not test a WebSocket endpoint. Use a WebSocket client to prove the 101 upgrade and a message in each direction.

## Cache Only Responses That Can Be Shared

A proxy cache changes who receives a stored response and for how long. Start with one route of public, immutable assets and keep sessions, personal data and authenticated APIs out of it.

Define the cache in `http`. nginx creates the last directory of the path but not its parents:

```nginx
proxy_cache_path /var/cache/nginx/field
    levels=1:2 keys_zone=field_assets:10m
    max_size=256m inactive=1h;
```

Apply it to the chosen route only:

```nginx
location /public-assets/ {
    proxy_pass http://field_app;
    proxy_cache field_assets;
    proxy_cache_valid 200 5m;
    proxy_cache_bypass $http_authorization $http_cookie;
    proxy_no_cache $http_authorization $http_cookie;
    add_header X-Cache-Status $upstream_cache_status always;
}
```

The bypass lines skip the cache for any request that carries credentials or cookies. Before you enable a cache for real traffic, check the backend's `Cache-Control` and `Set-Cookie` headers, how responses vary by request, how you will purge a bad entry and how much disk it may use.

## Rate-Limit at the Correct Boundary

A request-rate limit counts requests per key, usually the client address. Confirm nginx sees the real client: behind NAT or another proxy, one address can stand for many users.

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
}
```

`burst` lets short spikes through, and `limit_req_status` changes the rejection from the default 503 to 429 (Too Many Requests). Watch the error log for limiting messages during normal traffic, then remove `limit_req_dry_run` once the numbers fit. A request limit does not replace connection limits, `client_max_body_size` or authentication; each bounds different work.

## Trust Forwarded Addresses Explicitly

When nginx sits behind a load balancer or CDN, `$remote_addr` is that proxy, not the client. The real-IP module replaces it with an address from a header, but only for connections from addresses you list. Trusting every source lets any client choose the address your logs and limits see.

For one known upstream proxy:

```nginx
set_real_ip_from 192.0.2.5;
real_ip_header X-Forwarded-For;
real_ip_recursive on;
```

With `real_ip_recursive on`, nginx walks the header from the right and takes the first address that is not trusted. Send a forged `X-Forwarded-For` from an untrusted host and confirm it does not become the client address.

The PROXY protocol is an alternative that carries the client address in a short preamble before the TCP stream, so it also works for non-HTTP traffic. Both ends must agree: enable it with `listen ... proxy_protocol` and `real_ip_header proxy_protocol`, and only on a listener that ordinary clients cannot reach. The [HAProxy Field Manual](/docs/haproxy/#preserve-client-addresses-intentionally) explains the sending side.

## Read Logs as Evidence

Logs tell you which hop failed, provided they record upstream detail. Keep cookies, authorization headers and query strings out of routine logs.

This format belongs in `http` and logs the path without the query string:

```nginx
log_format field '$remote_addr $request_method $uri '
                 'status=$status bytes=$body_bytes_sent '
                 'time=$request_time upstream=$upstream_addr '
                 'upstream_status=$upstream_status '
                 'upstream_time=$upstream_response_time';
access_log /var/log/nginx/field-access.log field;
```

`$request_time` is the whole request as nginx saw it; `$upstream_response_time` is the backend's share. A large gap between them points at the client or at nginx, and a large upstream time points at the application.

Show recent service messages:

```console
$ sudo journalctl -u nginx -n 100 --no-pager
```

Most packages write access and error logs to files under `/var/log/nginx`, so an empty journal does not mean no errors. Check the effective `access_log` and `error_log` directives in `nginx -T`.

## Reload and Prove the Result

A configuration test catches syntax errors and missing files. It does not prove that DNS, the backend, certificate trust or authorization work, so finish every change with real requests.

Test the service configuration:

```console
$ sudo nginx -t
```

A reload applies the change to all new requests. On a redundant service, change one instance first, and keep a copy of the previous configuration and certificates.

Reload the service:

```console
$ sudo systemctl reload nginx
```

Then make a fresh TLS connection, a normal request and a request that must be refused. To roll back, restore the previous configuration as a complete set, test it and reload again. Never pair yesterday's certificate with today's key. Long-lived connections such as WebSockets stay on old workers until they close, so watch them in both directions of the change.

## Run It Disconnected

On a site without internet access, everything nginx needs at startup must already be there. Carry the exact package or image, its dependencies, the configuration, certificates, trust bundles and the rollback set, with their checksums.

Remove dependencies on public DNS: nginx resolves upstream host names once at startup unless you configure a `resolver`, and a name that does not resolve stops it from starting. Certificates need a local renewal path, such as an internal CA, and expiry monitoring that alerts inside the site. Test a cold start while disconnected; an instance that is already running can hide a startup dependency.

## When It Breaks

Start with the error log and with which `server` and `location` handled the request. An HTTP status tells you the symptom, not always which component produced it.

### Requests Reach the Wrong Site

The `Host` header matched no `server_name` on that listener, so the default server answered. Compare the name the client sends with `server_name` values in `nginx -T`, and check which server has `default_server`. Make the default server return 444 or 404 for unknown names so mistakes surface quickly.

### 403 Forbidden for a File That Exists

Most often a parent directory lacks execute permission for the worker user; run `namei -l` on the file. Next, SELinux or AppArmor may deny access; check the audit log. A directory request without an index file also returns 403 when listing is off.

### 404 Only Behind the Proxy

The path the backend receives differs from the one you expect. Check the trailing slash on `proxy_pass` and compare the backend's request log with the client's URL.

### 502 Bad Gateway

nginx could not get a valid response from the backend. The error log names the reason: `connect() failed (111: Connection refused)` means nothing listens on that address; `upstream prematurely closed connection` means the backend crashed or closed early; an SSL error means a protocol or trust mismatch. Test the backend from the nginx host with the same name and CA. If the backend speaks only TLS while `proxy_pass` uses `http://`, fix the scheme rather than the timeouts.

### 504 Gateway Timeout

The backend did not answer within `proxy_read_timeout` (60 seconds by default). First find which component produced the 504; a proxy in front of nginx may have a shorter deadline. Then compare `$upstream_response_time` with the application's own timings before raising any timeout.

### 413 Request Entity Too Large on Uploads

The request body exceeded `client_max_body_size`, which defaults to 1 MB. Raise it in the `server` or `location` that accepts uploads, not globally.

### Server-Sent Events Arrive in Bursts

Response buffering or compression is holding events. Set `proxy_buffering off` on the streaming location, or have the backend send `X-Accel-Buffering: no`.

### WebSocket Disconnects After About a Minute

The connection was idle longer than `proxy_read_timeout`. Raise it on the WebSocket location or have the application send ping frames more often.

### Login Redirect Loop

The application sees the wrong scheme or host and redirects back to itself. Check `X-Forwarded-Proto` and `Host` as the backend receives them and the callback URL registered with the identity provider. The [oauth2-proxy Field Manual](/docs/oauth2_proxy/) covers this loop in detail.

### Reload Succeeded but New TLS Connections Fail

The new certificate and key do not match, the chain is incomplete, or the name is missing from the certificate. Test with the `openssl s_client` command above and compare the key and certificate as shown in the [TLS and Certificates Field Manual](/docs/tls_certificates/).

### nginx Reports an Unknown Directive

The directive comes from a module your build lacks, or from a newer release. Check `nginx -V` for the module and the directive's documentation for the version that added it.

## Choosing nginx, HAProxy or Traefik

All three proxies terminate TLS, route by host and path, balance across backends and check backend health, so the choice is rarely about a missing feature. Choose by where your routes come from and what else the proxy must do. nginx suits a host that also serves static files, caches responses or carries many hand-written virtual hosts. HAProxy suits a dedicated load balancer: TCP and HTTP balancing with detailed health checks, connection queues, stick-table rate limits and a runtime API that drains or adds servers without a reload; see the [HAProxy Field Manual](/docs/haproxy/). Traefik suits platforms where services appear and disappear, because it builds routes from container labels or Kubernetes resources and can obtain ACME certificates itself; the price is that routing lives in labels, custom resources and provider state rather than in one file you read top to bottom; see the [Traefik Field Manual](/docs/traefik/). If your team already runs one of them well, staying with it usually beats switching for a single feature.

In [Kubernetes](/docs/kubernetes/), note that the community `ingress-nginx` controller was retired in March 2026 and its repository archived, so it receives no further fixes. The NGINX Ingress Controller and NGINX Gateway Fabric from the nginx project are separate, maintained products, and Traefik can read `ingress-nginx` annotations to ease a migration away from it.

## Quick Reference

| Task | Command |
| --- | --- |
| Version, build options and modules | `nginx -V` |
| Test the configuration | `sudo nginx -t` |
| Print the effective configuration | `sudo nginx -T` |
| Reload gracefully | `sudo systemctl reload nginx` |
| Service state | `systemctl status nginx --no-pager` |
| Recent service messages | `sudo journalctl -u nginx -n 100 --no-pager` |
| Listening sockets | `sudo ss -ltnp` |
| File and parent permissions | `namei -l <path>` |
| Probe a TLS endpoint | `openssl s_client -connect <host>:443 -servername <host> -verify_return_error` |
| Deploy with plain manifests | `kubectl apply -f nginx-manifests.yaml` |
| Deploy with Compose | `docker compose up -d` |

| Directive | Default | Why It Matters |
| --- | --- | --- |
| `proxy_read_timeout` | 60s | Idle gap allowed between backend reads |
| `proxy_connect_timeout` | 60s | Time to open a backend connection |
| `client_max_body_size` | 1m | Larger request bodies get 413 |
| `proxy_http_version` | 1.1 (since 1.29.7; 1.0 before) | Upstream keepalive needs 1.1 |
| `keepalive` (upstream) | 32 per worker (since 1.29.7) | Idle backend connections kept open |
| `proxy_ssl_verify` | off | Backend certificates are not checked unless enabled |
| `ssl_verify_depth`, `proxy_ssl_verify_depth` | 1 | Raise for chains with intermediates |
| `ssl_protocols` | TLSv1.2 TLSv1.3 (since 1.27.3) | Older protocols are off |
| `limit_req_status` | 503 | Set 429 for rate limits |

## Sources

- [nginx downloads](https://nginx.org/en/download.html) and [CHANGES](https://nginx.org/en/CHANGES), [CHANGES-1.30](https://nginx.org/en/CHANGES-1.30): current mainline and stable versions, release dates and the 1.27.3 and 1.29.7 default changes.
- [Linux packages](https://nginx.org/en/linux_packages.html): official package repositories for stable and mainline.
- [Beginner's guide](https://nginx.org/en/docs/beginners_guide.html) and [controlling nginx](https://nginx.org/en/docs/control.html): contexts, master and worker processes, signals and reload behavior.
- [How nginx processes a request](https://nginx.org/en/docs/http/request_processing.html), [server names](https://nginx.org/en/docs/http/server_names.html) and [`ngx_http_core_module`](https://nginx.org/en/docs/http/ngx_http_core_module.html): server and location selection, `root`, `alias`, `client_max_body_size`.
- [`ngx_http_proxy_module`](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) and [`ngx_http_upstream_module`](https://nginx.org/en/docs/http/ngx_http_upstream_module.html): `proxy_pass` URI rules, timeouts, buffering, caching, upstream TLS and keepalive defaults.
- [`ngx_http_ssl_module`](https://nginx.org/en/docs/http/ngx_http_ssl_module.html): server certificates, protocols and client certificate verification.
- [`ngx_http_realip_module`](https://nginx.org/en/docs/http/ngx_http_realip_module.html) and [`ngx_http_limit_req_module`](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html): trusted client addresses, rate limiting and dry-run mode.
- [WebSocket proxying](https://nginx.org/en/docs/http/websocket.html): the `Upgrade` and `Connection` headers and the idle timeout.
- [Ingress NGINX retirement](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/): the March 2026 end of the community controller.
