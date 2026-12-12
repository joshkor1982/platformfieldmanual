---
title: "Zenoh Field Manual"
description: "Install a Zenoh router, design key expressions, lock it down with mTLS and access control, add storage where replay matters, and diagnose the failures that report success."
sidebar:
  label: "Zenoh"
  order: 73
---

Download the [Zenoh PDF](/field-manuals/zenoh.pdf) for offline use, the [EPUB](/field-manuals/epub/zenoh.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#zenoh-field-manual).

## About This Manual

This manual covers Zenoh from the operator's side: the data model, router, peer and client topology, key expression design, installing the `zenohd` router, a minimal router with mutual TLS and access control, storage and replay, bridging MQTT devices in, and the failures you meet most. It is for an engineer who runs the routers that applications connect to. It does not cover application programming with the Zenoh client libraries, `zenoh-pico` firmware, or the ROS 2 middleware. You need a Debian or Ubuntu host, OpenSSL and a working idea of certificates; [the TLS Certificates manual](/docs/tls_certificates/) and [the mTLS and X.509 manual](/docs/mtls_x509/) cover the certificate side, and [the Linux and systemd manual](/docs/linux_systemd/) covers managing the service.

The manual was written against **Zenoh 1.10.2**, released 28 October 2026, and checked against the official Zenoh documentation, the 1.10.2 reference configuration file, the `zenohd` source and the `eclipse/zenoh:1.10.2` container image on 2026-12-12. Zenoh 1.0 changed both the wire protocol and the configuration format, so 0.x nodes do not interoperate with 1.x nodes; if you inherit a 0.x configuration, rewrite it against the 1.x reference file rather than patch it.

## What It Is

Zenoh is a protocol and a set of libraries for moving data between programs. It is an Eclipse Foundation project with a Rust core, plus `zenoh-pico`, a C implementation small enough for microcontrollers. One protocol covers three jobs: **publish/subscribe** (send data to whoever is listening), **query** (ask a question and collect answers) and **storage** (keep values so a query can return them later).

A concrete example: a temperature sensor publishes readings on the key `site-a/sensor-1/readings`. A dashboard subscribes to `site-a/*/readings` and receives every sensor's readings at site A as they happen. A storage on the site's router keeps the latest reading per key, so a dashboard that starts later can ask for the current values instead of waiting for the next publish.

Unlike an MQTT broker or a NATS server, Zenoh does not need a central server. Programs on one LAN can talk to each other directly as **peers**, while **routers** carry traffic between sites and enforce policy. That makes it a good fit for live data over unreliable links, and it also makes the router a stateful service with its own failure modes. [The Event-Driven Architecture manual](/docs/event_driven/) covers the messaging patterns that sit above any transport, and compares Zenoh with [MQTT](/docs/mqtt/), [NATS](/docs/nats/) and [Kafka](/docs/kafka/).

## The Model

Every piece of data in Zenoh travels on a **key**, a `/`-separated path such as `site-a/sensor-1/readings`. A **key expression** is a pattern that matches a set of keys, used by subscribers, queries and access control rules. Four primitives cover nearly everything you build on that key space:

- **Put and subscribe.** A publisher puts a value on a key, and every subscriber whose key expression matches receives it. Nothing is stored by default: a subscriber that is not connected when the put happens misses it.
- **Get and queryable.** A client sends a query on a key expression, and every node that declared a matching **queryable** (a handler that answers queries) replies. This is how you ask "what is the current value" without keeping a log.
- **Storage.** A plugin in the router that subscribes to a key expression, keeps the latest value for each key, and answers queries for those keys. Storage is covered in [Storage and Replay](#storage-and-replay).
- **Liveliness tokens.** A node declares a token on a key, and other nodes see the token appear and disappear with that node's session. Use a token for "is this node alive" instead of a hand-rolled heartbeat topic.

## Routers, Peers, and Clients

Every Zenoh process runs in one of three modes, set by `mode` in its configuration. The mode decides who it connects to and whether it routes traffic for others.

| Mode | Behavior | Use it for |
| --- | --- | --- |
| `router` | Routes between sessions, holds the routing table, runs plugins. `zenohd` is the router program. | The site hub, the WAN junction, the core |
| `peer` | Talks directly to other peers and to routers; finds them by scouting or explicit endpoints | Processes on one LAN segment that want direct, low-latency paths |
| `client` | Holds one session to one router or peer and does no routing | Small devices, anything behind NAT, anything you want to account for individually |

The topology that holds up in the field is one router per site, peers or clients on the site LAN, and routers connected to each other across the WAN over TLS. Clients are the easiest mode to reason about: each has one session, visible at the router and subject to its access control.

**Scouting** is how Zenoh nodes discover each other without configured addresses. Multicast scouting sends discovery messages to `224.0.0.224:7446` with a time-to-live of 1, so it stays on the local segment and does not cross routers, VPNs or most overlay networks. On a shared segment it also finds nodes you did not intend to talk to. Disable multicast scouting on routers and on anything attached to a shared network, and list the addresses to dial in `connect.endpoints` instead.

## Key Expressions

Key design decides how easy the fabric is to secure and to debug, so settle it before the first deployment. Keys are `/`-separated chunks; a key may not start or end with `/`, contain `//`, or contain the characters `*`, `$`, `?` or `#`. Design keys the way you would design a filesystem you will need to search under pressure:

```text
site-a/sensor-1/readings
site-a/sensor-1/status
site-a/gateway/health
```

Three wildcards are available in key expressions:

- `*` matches exactly one chunk: `site-a/*/readings` matches every sensor's readings at site A, but not `site-a/readings`.
- `**` matches zero or more chunks: `site-a/**` matches everything under site A.
- `$*` matches part of a chunk: `site-a/sensor-$*/readings`. It is slower than `*`; prefer keys such as `sensor/1` over `sensor1` so you never need it.

Three rules pay off later:

1. Put the trust boundary first in the key (site, then source, then data type), so one access control rule can scope a whole site.
2. Keep data and status on separate keys, so a dashboard that only needs status never pulls the full data stream.
3. Never put a timestamp or sequence number in the key. A storage keeps the latest value per key, so a key per event turns it into an unbounded table, and a wildcard query returns every event ever stored. Put time in the payload; `zenohd` already adds a timestamp to each sample it routes.

## Install the Router

The Eclipse Foundation publishes Debian packages for `zenohd` and its plugins. The `zenoh` package pulls in the router, the REST plugin (an HTTP interface to the fabric) and the storage manager plugin, all at the same version.

Add the repository signing key:

```console
$ curl -L https://download.eclipse.org/zenoh/debian-repo/zenoh-public-key | sudo gpg --dearmor --yes --output /etc/apt/keyrings/zenoh-public-key.gpg
```

Add the repository:

```console
$ echo "deb [signed-by=/etc/apt/keyrings/zenoh-public-key.gpg] https://download.eclipse.org/zenoh/debian-repo/ /" | sudo tee -a /etc/apt/sources.list > /dev/null
```

Refresh the package index:

```console
$ sudo apt update
```

Install a pinned version of the router and its plugins:

```console
$ sudo apt install zenoh=1.10.2
```

Hold the packages so a routine upgrade cannot move one node to a different release from the rest of the fabric:

```console
$ sudo apt-mark hold zenoh zenohd zenoh-plugin-rest zenoh-plugin-storage-manager
```

Confirm the installed version:

```console
$ zenohd --version
```

The `zenohd` package creates a `zenohd` system user, installs its configuration at `/etc/zenohd/zenohd.json5` and installs a `zenohd.service` systemd unit that runs `zenohd -c /etc/zenohd/zenohd.json5`. The unit is installed disabled, so nothing listens until you configure and enable it. For other platforms, or an air-gapped site, mirror the `.deb` files or the container image `eclipse/zenoh:1.10.2` ahead of time and pin the same version everywhere; [With Docker Compose](#with-docker-compose) in the next section runs that same image directly.

## Deploy Zenoh

The Debian package above installs `zenohd` directly on a host and runs it under systemd. A container or a Kubernetes Deployment runs the identical binary with the identical `-c <file>` flag, so this section is about delivery, not a different router. No current Helm chart covers Zenoh, so that method is skipped below; plain Kubernetes manifests and Docker Compose both apply, because the router has no official operator and nothing here needs a chart's templating.

### On Kubernetes With Helm

The Eclipse Zenoh project does not publish a Helm chart. Artifact Hub lists no `zenoh` chart, the `eclipse-zenoh` GitHub organization has no `helm-charts` repository, and the Eclipse Foundation's own shared chart repository, Eclipse IoT Packages, carries charts for Ditto, Hawkbit and Cloud2Edge but not Zenoh. No community chart found elsewhere was current enough to recommend. This fits how the rest of this manual treats `zenohd`: a per-site service you configure directly, not a workload with its own operator. Skip Helm and use the manifests or Compose option below.

### On Kubernetes With Manifests

Use plain manifests when a site already runs its workloads on Kubernetes and wants the router managed the same way, with its configuration and certificates delivered as cluster objects instead of files on a host. A Zenoh router keeps no routing state between restarts, so the Deployment below needs no PersistentVolumeClaim; only a storage with a persistent backend, covered in [Storage and Replay](#storage-and-replay), needs its own volume, sized and backed up for the backend you pick.

The ConfigMap below holds the same `zenohd.json5` shape that [A Minimal Router With mTLS and Access Control](#a-minimal-router-with-mtls-and-access-control) builds next: a TLS listener that requires a client certificate. Generate the certificate authority, router certificate and key the way that section's [Certificates](#certificates) shows, then base64 encode them into the Secret instead of copying them to `/etc/zenohd/tls` on a host. Save this as `zenoh-router.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: zenoh-router-config
  namespace: zenoh
data:
  zenohd.json5: |
    {
      mode: "router",
      listen: { endpoints: ["tls/0.0.0.0:7447"] },
      scouting: { multicast: { enabled: false } },
      transport: {
        link: {
          protocols: ["tls"],
          tls: {
            root_ca_certificate: "/etc/zenohd/tls/ca.pem",
            listen_private_key: "/etc/zenohd/tls/router.key",
            listen_certificate: "/etc/zenohd/tls/router.pem",
            enable_mtls: true,
            close_link_on_expiration: true,
          },
        },
      },
      adminspace: {
        enabled: true,
        permissions: { read: true, write: false },
      },
    }
---
apiVersion: v1
kind: Secret
metadata:
  name: zenoh-router-tls
  namespace: zenoh
type: Opaque
data:
  ca.pem: <base64-encoded-ca.pem>
  router.pem: <base64-encoded-router.pem>
  router.key: <base64-encoded-router.key>
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: zenoh-router
  namespace: zenoh
spec:
  replicas: 1
  selector:
    matchLabels:
      app: zenoh-router
  template:
    metadata:
      labels:
        app: zenoh-router
    spec:
      securityContext:
        runAsUser: 65534
        runAsGroup: 65534
        runAsNonRoot: true
      containers:
        - name: zenohd
          image: eclipse/zenoh:1.10.2
          args: ["-c", "/etc/zenohd/zenohd.json5"]
          ports:
            - name: tls
              containerPort: 7447
            - name: rest
              containerPort: 8000
          resources:
            requests:
              cpu: 100m
              memory: 64Mi
            limits:
              memory: 256Mi
          readinessProbe:
            tcpSocket:
              port: 7447
            initialDelaySeconds: 2
            periodSeconds: 10
          livenessProbe:
            tcpSocket:
              port: 7447
            initialDelaySeconds: 5
            periodSeconds: 20
          volumeMounts:
            - name: config
              mountPath: /etc/zenohd/zenohd.json5
              subPath: zenohd.json5
              readOnly: true
            - name: tls
              mountPath: /etc/zenohd/tls
              readOnly: true
      volumes:
        - name: config
          configMap:
            name: zenoh-router-config
        - name: tls
          secret:
            secretName: zenoh-router-tls
---
apiVersion: v1
kind: Service
metadata:
  name: zenoh-router
  namespace: zenoh
spec:
  selector:
    app: zenoh-router
  ports:
    - name: tls
      port: 7447
      targetPort: 7447
    - name: rest
      port: 8000
      targetPort: 8000
  type: ClusterIP
```

The image's own Dockerfile sets no `USER`, so by default the container runs as root; but the `zenohd` binary and its plugin libraries inside the image are world-executable, so `runAsUser: 65534` (the `nobody` account already in the image's `/etc/passwd`) runs the router as a non-root user, as the manifest above sets. There is no documented HTTP health endpoint for the router itself, only the optional REST plugin's admin space, so both probes use a TCP socket check on port 7447 instead of inventing a path. That check only proves the listener accepts a connection, not that mTLS is enforced; see [A Pod or Container Is Ready, but mTLS Is Not Enforced](#a-pod-or-container-is-ready-but-mtls-is-not-enforced) in When It Breaks. The Service exposes 7447, the TLS listener, and 8000, the REST plugin; keep the REST port `ClusterIP` only and never expose it publicly, the same loopback-only rule the configuration itself gives the plugin on a host.

Scale this past one router only by connecting the extra routers to each other in the configuration, not by raising `replicas`: Kubernetes load balances across replicas as if they were interchangeable, but two Zenoh routers that do not know about each other do not share subscriptions or routes.

Confirm the objects render before applying them:

```console
$ kubectl apply --dry-run=client -f zenoh-router.yaml
```

Apply them for real, then confirm the pod reaches `Ready`:

```console
$ kubectl get pods -n zenoh -l app=zenoh-router
```

### With Docker Compose

Use Compose for a single host or a lab where Kubernetes is not involved. This reuses the same configuration and certificates as the manifests above instead of a second set. Save this as `compose.yaml` beside a `zenohd.json5` and a `tls/` directory holding `ca.pem`, `router.pem` and `router.key`:

```yaml
services:
  zenohd:
    image: eclipse/zenoh:1.10.2
    command: ["-c", "/etc/zenohd/zenohd.json5"]
    user: "65534:65534"
    ports:
      - "7447:7447"
    volumes:
      - ./zenohd.json5:/etc/zenohd/zenohd.json5:ro
      - ./tls:/etc/zenohd/tls:ro
    healthcheck:
      test: ["CMD-SHELL", "nc -z 127.0.0.1 7447 || exit 1"]
      interval: 10s
      timeout: 3s
      retries: 3
      start_period: 5s
    restart: unless-stopped
```

The image ships BusyBox, which provides `nc` but no `curl`, so the healthcheck uses `nc -z` as its TCP check. That check opens and closes the connection without completing a TLS handshake, so the router logs a harmless `tls handshake eof` warning each time the healthcheck runs.

Bring the router up:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Prove the TLS listener answers with the router's certificate:

```console
$ openssl s_client -connect localhost:7447 -CAfile tls/ca.pem -brief </dev/null
```

The output shows `CONNECTION ESTABLISHED` and `Verification: OK`, the same proof [Run and Verify](#run-and-verify) uses for a packaged install.

These manifests and this Compose file are a lab starting point. For production, size and back up any storage you add behind its own volume, as [the Backup and Recovery manual](/docs/backup_recovery/) covers, and manage the certificate and key material with [the Secrets manual](/docs/secrets/) and [the TLS Certificates manual](/docs/tls_certificates/) rather than checking it into a repository. The mTLS and access control configuration in the next section applies the same way regardless of how you started the router: mount the same `zenohd.json5` and certificate files, whether that mount is `/etc/zenohd` on a host, a ConfigMap and Secret in a pod, or a bind mount in Compose.

## A Minimal Router With mTLS and Access Control

The default configuration, whether installed from the package above or run as shown in [Deploy Zenoh](#deploy-zenoh), listens on plain TCP and accepts anyone. This section replaces it with a router that accepts only TLS, requires every client to present a certificate (**mutual TLS**, or mTLS), and allows each client only the keys it needs.

### Certificates

Zenoh uses rustls, a Rust TLS library that accepts only X.509 v3 certificates and checks the server name against the **subject alternative name** (SAN), not the common name. Every certificate here therefore carries a SAN. These commands use process substitution (`<(...)`), which works in bash and zsh.

Create a certificate authority (CA) for the fabric:

```console
$ openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout ca.key -out ca.pem -days 3650 -subj "/CN=fabric-ca"
```

Create the router's key and certificate signing request:

```console
$ openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout router.key -out router.csr -subj "/CN=router-01.example.com"
```

Sign it with a SAN that matches the name clients will dial:

```console
$ openssl x509 -req -in router.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 365 -out router.pem -extfile <(printf "subjectAltName=DNS:router-01.example.com")
```

Create a key and signing request for the first client:

```console
$ openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout sensor-01.key -out sensor-01.csr -subj "/CN=sensor-01.example.com"
```

Sign the client certificate:

```console
$ openssl x509 -req -in sensor-01.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 365 -out sensor-01.pem -extfile <(printf "subjectAltName=DNS:sensor-01.example.com")
```

Repeat the last two steps for every client (`consumer-01.example.com` and so on). The common name (CN) is the identity that access control rules match against, so make it meaningful and unique per client, and never share one client certificate across devices.

Create a directory the `zenohd` user can read:

```console
$ sudo install -d -o root -g zenohd -m 0750 /etc/zenohd/tls
```

Copy the CA certificate and the router's certificate and key into it:

```console
$ sudo install -o root -g zenohd -m 0640 ca.pem router.pem router.key /etc/zenohd/tls/
```

Keep `ca.key` off the router; it signs new identities.

### Router Configuration

Replace `/etc/zenohd/zenohd.json5` with this configuration. It lets `sensor-01` publish anything under `site-a/`, and lets `consumer-01` subscribe to readings only.

```json5
{
  mode: "router",
  listen: { endpoints: ["tls/0.0.0.0:7447"] },
  scouting: {
    multicast: { enabled: false },
  },
  transport: {
    unicast: { max_sessions: 1000 },
    link: {
      protocols: ["tls"],
      tls: {
        root_ca_certificate: "/etc/zenohd/tls/ca.pem",
        listen_private_key: "/etc/zenohd/tls/router.key",
        listen_certificate: "/etc/zenohd/tls/router.pem",
        enable_mtls: true,
        close_link_on_expiration: true,
      },
    },
  },
  access_control: {
    enabled: true,
    default_permission: "deny",
    rules: [
      {
        id: "sensor-publish",
        messages: ["put", "delete"],
        flows: ["ingress"],
        permission: "allow",
        key_exprs: ["site-a/**"],
      },
      {
        id: "sensor-interest",
        messages: ["declare_subscriber"],
        flows: ["egress"],
        permission: "allow",
        key_exprs: ["site-a/**"],
      },
      {
        id: "consumer-subscribe",
        messages: ["declare_subscriber"],
        flows: ["ingress"],
        permission: "allow",
        key_exprs: ["site-a/*/readings"],
      },
      {
        id: "consumer-deliver",
        messages: ["put", "delete"],
        flows: ["egress"],
        permission: "allow",
        key_exprs: ["site-a/*/readings"],
      },
    ],
    subjects: [
      { id: "sensors", cert_common_names: ["sensor-01.example.com"] },
      { id: "consumers", cert_common_names: ["consumer-01.example.com"] },
    ],
    policies: [
      { rules: ["sensor-publish", "sensor-interest"], subjects: ["sensors"] },
      { rules: ["consumer-subscribe", "consumer-deliver"], subjects: ["consumers"] },
    ],
  },
  adminspace: {
    enabled: true,
    permissions: { read: true, write: false },
  },
  plugins: {
    rest: { http_port: "127.0.0.1:8000" },
  },
}
```

What each block buys you:

- `scouting.multicast.enabled: false` stops the router answering discovery messages, so membership is a configuration change, not a broadcast.
- `protocols: ["tls"]` refuses every other transport, even if someone later adds a `tcp/` endpoint.
- `enable_mtls: true` makes the router demand a client certificate signed by `ca.pem`. Without it, clients present no certificate and the `cert_common_names` subjects have nothing to match.
- `close_link_on_expiration: true` drops a session when the remote certificate expires, instead of letting an expired identity keep an old session open for weeks. On a listener it needs mTLS to see the client's certificate.
- `max_sessions` is the cap on simultaneous sessions; 1000 is the default, shown here so you know where to raise it.
- `default_permission: "deny"` drops every message type you did not allow. When rules conflict, an explicit deny wins over an explicit allow, which wins over this default.
- Rules apply per message type and per direction. **Ingress** is traffic arriving at the router from that subject; **egress** is traffic the router sends to it. A router checks both on every message it routes. A subscriber therefore needs `declare_subscriber` on ingress **and** `put` on egress, or it subscribes successfully and then receives nothing. The `sensor-interest` rule lets the router tell the publisher which keys have subscribers.
- `adminspace` exposes the router's own status under keys that start with `@/`. `zenohd` always enables it; read-only permissions stop a query from rewriting the running configuration.
- `plugins.rest` turns on the REST plugin, which maps HTTP `GET` to a Zenoh query and `PUT` to a put. It has no authentication of its own and a bare port number binds every interface, so bind it to the loopback address as shown.

:::caution
Router-to-router links are sessions too. A router that dials another router needs `connect_certificate` and `connect_private_key` in its own `transport.link.tls` block, and the receiving router needs a subject and policy for that router's CN. Without both, the inter-site link comes up looking healthy and carries nothing.
:::

Access control changes need a router restart; `zenohd` does not apply them at runtime.

### Client Configuration

A client presents its own certificate on the connecting side of the TLS settings. Give each client a file like this one, with its own certificate and key:

```json5
{
  mode: "client",
  connect: { endpoints: ["tls/router-01.example.com:7447"] },
  scouting: {
    multicast: { enabled: false },
  },
  transport: {
    link: {
      tls: {
        root_ca_certificate: "/etc/zenoh/tls/ca.pem",
        enable_mtls: true,
        connect_certificate: "/etc/zenoh/tls/sensor-01.pem",
        connect_private_key: "/etc/zenoh/tls/sensor-01.key",
      },
    },
  },
}
```

The client checks the router's certificate against the name in the endpoint (`verify_name_on_connect` is `true` by default), so the endpoint must use the name in the router's SAN, not a bare IP address.

### Run and Verify

With the configuration and certificates in place, start the router and prove each control works rather than trusting the file.

Enable and start the router:

```console
$ sudo systemctl enable --now zenohd
```

Read the startup log for configuration errors:

```console
$ sudo journalctl -u zenohd -n 50 --no-pager
```

Confirm the TLS listener is bound:

```console
$ sudo ss -tlnp 'sport = :7447'
```

Connect with a valid client certificate:

```console
$ openssl s_client -connect router-01.example.com:7447 -CAfile ca.pem -cert sensor-01.pem -key sensor-01.key -brief </dev/null
```

The output shows `CONNECTION ESTABLISHED` and `Verification: OK`. Now connect without a client certificate:

```console
$ openssl s_client -connect router-01.example.com:7447 -CAfile ca.pem -brief </dev/null
```

With TLS 1.3 this second command can also print `CONNECTION ESTABLISHED`, because the server checks the client's certificate after the client finishes its side of the handshake. The rejection arrives next as an alert, such as `tlsv13 alert certificate required`. A router that is not enforcing mTLS prints no alert, whatever the configuration file says.

The packaged unit restarts `zenohd` on failure, which includes a crash or `SIGKILL`. Test that path with a kill rather than `systemctl restart`, since a clean restart does not exercise it:

```console
$ sudo systemctl kill --signal=KILL zenohd
```

Confirm the router came back:

```console
$ systemctl status zenohd --no-pager
```

## Storage and Replay

Zenoh keeps no history by default, so decide per key what a reconnecting consumer should see. If it only needs the newest value, a subscription is enough. If it needs the current value on startup, add a storage. If it needs the gap it missed, you need one of the history options below.

A storage is configured under the storage manager plugin. This one keeps the latest reading for every sensor at site A in the router's memory:

```json5
{
  plugins: {
    storage_manager: {
      storages: {
        readings: {
          key_expr: "site-a/*/readings",
          volume: "memory",
        },
      },
    },
  },
}
```

Merge the `storage_manager` block into the router's existing `plugins` section, then restart the router. Read the stored values back through the REST plugin:

```console
$ curl -s 'http://127.0.0.1:8000/site-a/*/readings'
```

The `memory` volume is built in and is lost when `zenohd` restarts. For persistence, install a backend package (`zenoh-backend-rocksdb`, `zenoh-backend-filesystem`, `zenoh-backend-s3`, `zenoh-backend-influxdb-v1` or `zenoh-backend-influxdb-v2`) and define a volume that uses it. With access control on, a consumer that queries a storage also needs `query` on ingress and `reply` on egress at the router.

Every backend answers a query with the latest value per key. Two options give history:

- **The InfluxDB backends** keep every value as a time series and accept a time range in the query, such as `site-a/**?_time=[now(-1h)..]`.
- **The advanced publisher and subscriber** in the `zenoh-ext` library keep a cache of recent samples at the publisher and let a subscriber detect and recover missed samples. They sit behind the library's `unstable` feature flag, so pin the library version if you build on them.

Do not deploy storage everywhere "to be safe". Every storage is a database you now operate, with its own disk, memory and backup needs; [the Backup and Recovery manual](/docs/backup_recovery/) covers the last of those.

## Bridging MQTT Into Zenoh

Many sites already have devices that speak MQTT. `zenoh-bridge-mqtt` lets them join a Zenoh fabric without new firmware: it acts as an MQTT broker toward MQTT version 3 and 5 clients and republishes their messages into Zenoh, and the reverse. [The MQTT manual](/docs/mqtt/) covers MQTT itself.

Install the standalone bridge from the same repository as the router:

```console
$ sudo apt install zenoh-bridge-mqtt=1.10.2
```

Or run the published container image, pinned to the release that matches your routers:

```console
$ docker run --init -p 1883:1883 -v /etc/zenoh:/etc/zenoh:ro eclipse/zenoh-bridge-mqtt:1.10.2 -c /etc/zenoh/bridge.json5
```

The bridge listens for MQTT on `0.0.0.0:1883` by default. On the Zenoh side it runs as a peer with multicast scouting on, so set `mode: "client"`, disable multicast scouting and point `connect.endpoints` at your router in its `-c` configuration file, exactly as for any other client. Give the bridge its own certificate and CN so it is a distinct subject in your access control policy. The same code also ships as `zenoh-plugin-mqtt`, which loads into `zenohd` itself; it releases in step with the router, so install the version that matches `zenohd`.

## When It Breaks

### A Publish Succeeds but Nothing Arrives

Symptom: a `put` returns success to the publisher, and the subscriber that should have received it sees nothing.

Likely causes, in order: an access control denial, a key expression that does not match (a missing chunk, or `*` where `**` was needed), or a subscriber connected to a different router with no route between them. A denied put is dropped at the router; the publisher's call has already returned, so it never learns.

Trace the access control decisions while you reproduce the publish. This takes the router out of service while you trace, so do it in a maintenance window or on a test router with the same configuration. Stop the service so the foreground copy can bind the port:

```console
$ sudo systemctl stop zenohd
```

Run the router in the foreground as its service user, with access control tracing on:

```console
$ sudo -u zenohd env RUST_LOG=zenoh::net::routing::interceptor::access_control=trace zenohd -c /etc/zenohd/zenohd.json5
```

Look for lines containing `unauthorized`; each names the remote node, the message type and the key. Stop the foreground copy with Ctrl+C, fix the rule, start the service again, and keep a per-key expected-versus-actual counter at the consumer permanently. A denial introduced by a later change looks identical to this one.

### Clients Fail the TLS Handshake

Symptom: clients log a certificate or handshake error and never open a session.

Likely causes, in order: the client dials an address that is not in the router certificate's SAN, a certificate has no SAN at all, the client config lacks `connect_certificate` and `connect_private_key` while the router requires mTLS, or a certificate has expired. Read what the router presents:

```console
$ openssl s_client -connect router-01.example.com:7447 -CAfile ca.pem -brief </dev/null
```

Then read the SAN and expiry of the certificate on disk:

```console
$ openssl x509 -in router.pem -noout -ext subjectAltName -enddate
```

Reissue the certificate with the right SAN, or change the client endpoint to the name in the SAN. Do not turn off `verify_name_on_connect` to make the error go away.

### The Router Refuses New Clients While Old Sessions Work

Symptom: existing sessions keep working, every new client fails to connect, and the router process stays up.

Likely causes: the router has reached `max_sessions` (1000 by default), or clients that crash and reconnect leave old sessions open until their lease expires (10 seconds by default). Read the router's own status, which lists its current sessions:

```console
$ curl -s http://127.0.0.1:8000/@/local/router | jq '.sessions | length'
```

Raise `transport.unicast.max_sessions` if the client population is genuinely that large, fix the crash-looping client otherwise, and alert on session count rather than only on the process being alive.

### A Wide Admin Query Slows the Fabric

Symptom: routing latency climbs while a dashboard or monitoring tool runs, with no change in data volume.

Cause: a query on `@/**` asks every reachable node with a readable admin space to describe every subscriber, publisher, queryable, token and link it knows. On a large fabric the replies are large and the work competes with routing.

Query a specific key (`@/local/router`, or `@/<zid>/router` for one remote router by its Zenoh ID) instead of the wildcard root, rate-limit any dashboard that polls the admin space, and keep admin space write permission off.

### The Fabric Looks Up but Delivers Nothing

Symptom: a TCP connect to port 7447 succeeds, but no application data moves.

Cause: a listening socket proves the process is up, not that routing between sessions works. An access control change, a broken router-to-router link or a wedged process all pass a port probe.

Build a real health check: publish a canary key from one node, subscribe to it from another, and alert when the canary stops arriving within its expected interval. Grant the canary its own rules, so it exercises the same access control path as real data.

### An Unexpected Peer Shows Up on the Fabric

Symptom: a node you did not configure appears in the router's sessions, or starts receiving data it should not see.

Cause: multicast scouting is enabled somewhere on a shared segment, and a peer found the fabric on its own.

Disable multicast scouting on routers and on anything attached to a shared or untrusted network, use explicit `connect.endpoints`, and require mTLS on every listener so a discovered node still cannot open a session.

### Nodes on the Same Fabric Cannot Talk

Symptom: two nodes that should see each other's data see nothing, with no error on either side.

Cause: version skew. 0.x and 1.x nodes do not interoperate at all, and mixed 1.x releases are not something to rely on. Check the version on every router:

```console
$ zenohd --version
```

Pin one release across the fabric, including bridges and client libraries, and upgrade the fleet together.

### A Pod or Container Is Ready, but mTLS Is Not Enforced

Symptom: a Kubernetes readiness or liveness probe reports the pod healthy, `docker compose ps` shows the container `healthy`, and a client's TLS handshake succeeds, but a client that presents no certificate also connects.

Cause: the probes in [Deploy Zenoh](#deploy-zenoh) use a TCP check on port 7447, which only proves the listener accepts a connection. It cannot see whether the `zenohd.json5` the router actually loaded still has `enable_mtls: true`, or whether that one key was dropped from a copy of the ConfigMap or the bind-mounted file. A router missing only that key still starts, still serves TLS, and still passes every probe you have.

Read the configuration `zenohd` reports at startup, not the file you intended to ship. On Kubernetes:

```console
$ kubectl logs -n zenoh -l app=zenoh-router | grep -o '"enable_mtls":[a-z]*'
```

On a Compose host:

```console
$ docker compose logs zenohd | grep -o '"enable_mtls":[a-z]*'
```

Then repeat the no-certificate connection test from [Run and Verify](#run-and-verify) against the pod or container, and confirm the router answers with `tlsv13 alert certificate required` instead of accepting the session.

## Choosing Zenoh

Pick Zenoh when the data is live and high-rate, the links are unreliable, nodes on a LAN should talk directly instead of through a broker, and you want one protocol from a microcontroller (`zenoh-pico`) to the core. Pick something else when you need a durable log with consumer groups ([Kafka](/docs/kafka/) or [NATS JetStream](/docs/nats/)), when your devices already speak MQTT and one broker per site is enough ([MQTT](/docs/mqtt/)), or when one producer feeds exactly one consumer and a plain TCP connection would do.

## Quick Reference

| Task | Command or setting |
| --- | --- |
| Install a pinned router | `sudo apt install zenoh=1.10.2` |
| Check the version | `zenohd --version` |
| Start the router | `sudo systemctl enable --now zenohd` |
| Run in the foreground with a config | `zenohd -c <config.json5>` |
| Confirm the listener | `sudo ss -tlnp 'sport = :7447'` |
| Trace access control | `RUST_LOG=zenoh::net::routing::interceptor::access_control=trace zenohd -c <config>` |
| Prove mTLS | `openssl s_client -connect <host>:7447 -CAfile ca.pem -cert <client>.pem -key <client>.key -brief` |
| Read router status | `curl -s http://127.0.0.1:8000/@/local/router \| jq` |
| Query a storage | `curl -s 'http://127.0.0.1:8000/<key-expr>'` |
| Bridge MQTT clients | `zenoh-bridge-mqtt -c <config.json5>` |
| Run the router in a container | `docker run -v <config.json5>:/etc/zenohd/zenohd.json5:ro eclipse/zenoh:1.10.2 -c /etc/zenohd/zenohd.json5` |
| Validate a Compose file | `docker compose -f compose.yaml config` |
| Apply the Kubernetes manifests | `kubectl apply -f zenoh-router.yaml` |

| Setting | Default | Notes |
| --- | --- | --- |
| `mode` | `peer` (`router` for `zenohd`) | `router`, `peer` or `client` |
| `scouting.multicast.address` | `224.0.0.224:7446` | Time-to-live 1; disable on shared networks |
| `transport.unicast.max_sessions` | `1000` | Simultaneous sessions |
| `transport.link.tx.lease` | `10000` ms | How long a silent session lives |
| `transport.link.tls.enable_mtls` | `false` | Set `true` to require client certificates |
| `transport.link.tls.verify_name_on_connect` | `true` | Client checks the router SAN |
| `access_control.default_permission` | `deny` | Explicit deny, then explicit allow, then default |
| `adminspace.permissions` | read only | Keep write off |

## Sources

- [Zenoh releases on GitHub](https://github.com/eclipse-zenoh/zenoh/releases): the 1.10.2 version and release date.
- [Zenoh installation guide](https://zenoh.io/docs/getting-started/installation/): the Debian repository, signing key and `zenoh` package.
- [Zenoh 1.10.2 reference configuration](https://github.com/eclipse-zenoh/zenoh/blob/1.10.2/DEFAULT_CONFIG.json5): every configuration key and default in the tables above.
- [`zenohd` 1.10.2 source](https://github.com/eclipse-zenoh/zenoh/blob/1.10.2/zenohd/src/main.rs): command-line flags, router mode, and the REST plugin being off unless configured.
- [Zenoh access control](https://zenoh.io/docs/manual/access-control/): rules, subjects, policies, flows, precedence and the restart requirement.
- [Zenoh TLS authentication](https://zenoh.io/docs/manual/tls/): mTLS listener and client settings, and closing links on certificate expiry.
- [Zenoh abstractions](https://zenoh.io/docs/manual/abstractions/): keys, key expression wildcards, key-space design advice and the admin space.
- [Zenoh storage manager plugin](https://zenoh.io/docs/manual/plugin-storage-manager/): volumes, storages, the built-in memory volume and the backend list.
- [Zenoh REST plugin](https://github.com/eclipse-zenoh/zenoh/tree/1.10.2/plugins/zenoh-plugin-rest): the `http_port` setting and HTTP to Zenoh mapping.
- [InfluxDB backend](https://github.com/eclipse-zenoh/zenoh-backend-influxdb): time-series storage and `_time` range queries.
- [MQTT plugin and `zenoh-bridge-mqtt`](https://github.com/eclipse-zenoh/zenoh-plugin-mqtt): bridge defaults, packages and container image.
- [Zenoh quick test with Docker](https://zenoh.io/docs/getting-started/quick-test/): the official `eclipse/zenoh` image, its ports and the plugins volume mount.
- [`eclipse/zenoh` image tags on Docker Hub](https://hub.docker.com/r/eclipse/zenoh/tags): the published tags, including `1.10.2`.
- No official or current community Helm chart exists for Zenoh as of 2026-12-12: Artifact Hub lists none, the `eclipse-zenoh` GitHub organization has no chart repository, and the [Eclipse IoT Packages chart index](https://eclipse.dev/packages/charts/index.yaml) does not include it.
