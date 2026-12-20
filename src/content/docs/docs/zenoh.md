---
title: "Zenoh Field Manual"
description: "Install a Zenoh router, design key expressions, lock it down with mTLS and access control, add storage where replay matters, and diagnose the failures that report success."
sidebar:
  label: "Zenoh"
  order: 95
---

Download the [Zenoh PDF](/field-manuals/zenoh.pdf) for offline use, the [EPUB](/field-manuals/epub/zenoh.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#zenoh-field-manual).

## About This Manual

This manual covers Zenoh from the operator's side: the data model, the router, peer and client modes, key design, installing and deploying the `zenohd` router, securing it with mutual TLS and access control, storage, bridging MQTT devices in, and the failures you meet most. It is for an engineer who runs the routers that applications connect to. It does not cover application programming with the Zenoh client libraries, `zenoh-pico` firmware, or the ROS 2 middleware. To stand up a secure router, read [Install the Router](#install-the-router) and then [Secure the Router With mTLS and Access Control](#secure-the-router-with-mtls-and-access-control). When data stops arriving, go straight to [Failure Modes and Fixes](#failure-modes-and-fixes).

You need a Debian or Ubuntu host, OpenSSL and a working idea of certificates. [The TLS Certificates manual](/docs/tls_certificates/) and [the mTLS and X.509 manual](/docs/mtls_x509/) cover the certificate side, and [the Linux and systemd manual](/docs/linux_systemd/) covers managing the service. The manual was written against **Zenoh 1.10.2**, released 28 October 2026, and checked against the official Zenoh documentation, the 1.10.2 reference configuration file, the `zenohd` source and packaging, and the `eclipse/zenoh:1.10.2` container image on 2026-12-12. Zenoh 1.0 changed both the wire protocol and the configuration format, so 0.x nodes do not work with 1.x nodes. If you inherit a 0.x configuration, rewrite it against the 1.x reference file instead of patching it.

## Purpose and Scope

Zenoh is a protocol and a set of libraries for moving data between programs. It is an Eclipse Foundation project with a Rust core, plus `zenoh-pico`, a C implementation small enough for microcontrollers. One protocol covers three jobs: **publish/subscribe** (send data to whoever is listening), **query** (ask a question and collect answers) and **storage** (keep values so a query can return them later).

A concrete example: a temperature sensor publishes readings on the key `site-a/sensor-1/readings`. A dashboard subscribes to `site-a/*/readings` and receives the readings of every sensor at site A as they happen. A storage on the site's router keeps the latest reading per key, so a dashboard that starts later can ask for the current values instead of waiting for the next publish.

Unlike an MQTT broker or a NATS server, Zenoh does not need a central server. Programs on one LAN can talk to each other directly as **peers**, while **routers** carry traffic between sites and enforce policy. This manual calls the whole set of connected routers, peers and clients the **fabric**. Zenoh suits live data over unreliable links. In exchange, each router is a service you operate, with its own failure modes. [The Event-Driven Architecture manual](/docs/event_driven/) covers the messaging patterns that sit above any transport, and compares Zenoh with [MQTT](/docs/mqtt/), [NATS](/docs/nats/) and [Kafka](/docs/kafka/).

## Zenoh Key Space and Core Operations

Every piece of data in Zenoh travels on a **key**, a `/`-separated path such as `site-a/sensor-1/readings`. A **key expression** is a pattern that matches a set of keys. Subscribers, queries and access control rules all use key expressions. Four operations cover nearly everything you build on that key space:

- **Put and subscribe.** A publisher puts a value on a key, and every subscriber whose key expression matches receives it. Nothing is stored by default: a subscriber that is not connected when the put happens misses it.
- **Get and queryable.** A client sends a query on a key expression, and nodes that declared a matching **queryable** (a handler that answers queries) can reply. The query's target policy decides which queryables receive it: the default, `BestMatching`, lets Zenoh pick the ones that give the fastest, most complete answer, and `All` sends it to every matching queryable. A matching declaration does not by itself guarantee a reply. This is how you ask "what is the current value" without keeping a log.
- **Storage.** A plugin in the router that subscribes to a key expression, keeps the latest value for each key, and answers queries for those keys. [Storage and Replay](#storage-and-replay) covers it.
- **Liveliness tokens.** A node declares a token on a key, and other nodes see the token appear and disappear with that node's session. Use a token for "is this node alive" instead of a heartbeat topic you build yourself.

## Choose a Mode: Router, Peer or Client

Every Zenoh process runs in one of three modes, set by `mode` in its configuration. The mode decides who the process connects to and whether it routes traffic for others. A **session** is one process's connection to the fabric; the router sees each connected process as one session.

| Mode | Behavior | Use it for |
| --- | --- | --- |
| `router` | Routes between sessions, holds the routing table, runs plugins. `zenohd` is the router program. | The site hub, the WAN junction, the core |
| `peer` | Talks directly to other peers and to routers; finds them by scouting or explicit endpoints | Processes on one LAN segment that want direct, low-latency paths |
| `client` | Holds one session to one router or peer and does no routing | Small devices, anything behind NAT, anything you want to account for individually |

The common topology is one router per site, peers or clients on the site LAN, and routers connected to each other across the WAN over TLS. Clients are the simplest mode to operate: each has one session, visible at the router and subject to its access control. The figure shows that topology across two sites.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/zenoh-light.svg" alt="A Zenoh fabric across two sites, in three lanes: site A, the WAN, and site B. At site A, the client sensor-1 holds one mTLS session to router-01 on port 7447 and puts readings on site-a/sensor-1/readings. Two peers on the same LAN talk to each other directly and also connect to router-01. The storage plugin in router-01 keeps the latest value for each key under site-a/*/readings, so a late consumer can query the current values. Across the WAN, router-02 at site B dials router-01 over TLS on port 7447. At site B, a dashboard client holds one session to router-02 and subscribes to site-a/*/readings. Arrows point from the side that opens the connection, which is not always the way data moves: readings travel from sensor-1 through router-01 and router-02 to the dashboard." width="760" height="416" loading="lazy" />
  <img class="fig-d" src="/diagrams/zenoh-dark.svg" alt="" aria-hidden="true" width="760" height="416" loading="lazy" />
  <figcaption>Each client holds one session to its site router, the two peers talk directly, and the routers carry readings across the WAN. Arrows show who opens each connection, so the dashboard receives readings from sensor-1 even though both of them dial out.</figcaption>
</figure>

**Scouting** is how Zenoh nodes discover each other without configured addresses. Multicast scouting sends discovery messages to `224.0.0.224:7446` with a time-to-live of 1, so it stays on the local segment and does not cross routers, VPNs or most overlay networks. On a shared segment it also finds nodes you did not intend to talk to. Disable multicast scouting on routers and on anything attached to a shared network, and list the addresses to dial in `connect.endpoints` instead.

## Design the Key Space

Key design decides how easy the fabric is to secure and to debug, so settle it before the first deployment. A key is made of **chunks**, the parts between the slashes. A key may not start or end with `/`, contain `//`, or contain the characters `*`, `$`, `?` or `#`. Order the chunks from general to specific, the same way you order directories in a file path:

```text
site-a/sensor-1/readings
site-a/sensor-1/status
site-a/gateway/health
```

Key expressions use three wildcards:

- `*` matches exactly one chunk: `site-a/*/readings` matches the readings of every sensor at site A, but not `site-a/readings`.
- `**` matches zero or more chunks: `site-a/**` matches everything under site A.
- `$*` matches part of a chunk: `site-a/sensor-$*/readings`. It is slower than `*`; prefer keys such as `sensor/1` over `sensor1` so you never need it.

Follow three rules:

1. Put the trust boundary first in the key (site, then source, then data type), so one access control rule can scope a whole site.
2. Keep data and status on separate keys, so a dashboard that only needs status never pulls the full data stream.
3. Never put a timestamp or sequence number in the key. A storage keeps the latest value per key, so a key per event turns it into a table that grows without limit, and a wildcard query returns every event ever stored. Put time in the payload; `zenohd` already adds a timestamp to each sample it routes.

## Install the Router

With the key space planned, install the router. The Eclipse Foundation publishes Debian packages for `zenohd` and its plugins. The `zenoh` package pulls in the router, the REST plugin (an HTTP interface to the fabric) and the storage manager plugin, all at the same version.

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

The `zenohd` package does four things:

- It creates a `zenohd` system user and a working directory, `/var/zenohd`, owned by that user.
- It installs the configuration at `/etc/zenohd/zenohd.json5`. This default file listens on plain TCP port 7447 on every interface.
- It installs a `zenohd.service` systemd unit that runs `zenohd -c /etc/zenohd/zenohd.json5` as the `zenohd` user, with `ZENOH_HOME=/var/zenohd`, and restarts it on failure.
- It leaves the unit disabled, so nothing listens until you configure and enable it.

For other platforms, or for a site with no internet access, mirror the `.deb` files or the container image `eclipse/zenoh:1.10.2` ahead of time and pin the same version everywhere. [With Docker Compose](#with-docker-compose) in the next section runs that same image directly.

## Deploy Zenoh

The Debian package above installs `zenohd` directly on a host and runs it under systemd. A container or a Kubernetes Deployment runs the same binary with the same `-c <file>` flag. This section is about how you deliver the router, not about a different router. Kubernetes manifests and Docker Compose both work; Helm does not apply, as the next subsection explains.

### On Kubernetes With Helm

The Eclipse Zenoh project does not publish a Helm chart. Artifact Hub lists no `zenoh` chart, the `eclipse-zenoh` GitHub organization has no `helm-charts` repository, and Eclipse IoT Packages, the Eclipse Foundation's shared chart repository, carries charts for Ditto, Hawkbit and Cloud2Edge but not Zenoh. No current community chart exists either. The router has no operator and nothing here needs chart templating, so use the manifests or Compose option below.

### On Kubernetes With Manifests

Use plain manifests when a site already runs its workloads on Kubernetes and wants the router managed the same way, with its configuration and certificates delivered as cluster objects instead of files on a host. [The Kubernetes manual](/docs/kubernetes/) covers `kubectl` and the objects used here. A Zenoh router keeps no routing state between restarts, so the Deployment below needs no PersistentVolumeClaim. Only a storage with a persistent backend, covered in [Storage and Replay](#storage-and-replay), needs its own volume, sized and backed up for the backend you pick.

The ConfigMap below holds the same `zenohd.json5` shape that [Secure the Router With mTLS and Access Control](#secure-the-router-with-mtls-and-access-control) builds next: a TLS listener that requires a client certificate. Generate the certificate authority, router certificate and key the way that section's [Certificates](#certificates) step shows, then base64 encode them into the Secret instead of copying them to `/etc/zenohd/tls` on a host. Save this as `zenoh-router.yaml`:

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

Four details in this manifest matter:

- **Non-root user.** The image's Dockerfile sets no `USER`, so by default the container runs as root. The `zenohd` binary and its plugin libraries in the image are executable by every user, so `runAsUser: 65534` (the `nobody` account already in the image's `/etc/passwd`) runs the router as a non-root user.
- **Probes.** The router has no documented HTTP health endpoint, so both probes use a TCP socket check on port 7447. That check only proves the listener accepts a connection, not that mTLS is enforced. [A Pod or Container Is Ready, but mTLS Is Not Enforced](#a-pod-or-container-is-ready-but-mtls-is-not-enforced) shows how to check that.
- **REST port.** The Service exposes 7447, the TLS listener, and 8000 for the REST plugin. This ConfigMap does not turn the REST plugin on, so nothing answers on 8000 until you add a `plugins.rest` block. With the loopback `http_port` from [Router Configuration](#router-configuration), the Service cannot reach it either; use `kubectl port-forward` as [Keep the Latest Value in Memory](#keep-the-latest-value-in-memory) shows. The REST plugin has no authentication, so keep the Service `ClusterIP` and never expose port 8000 outside the cluster.
- **One replica.** Scale past one router only by connecting the extra routers to each other in their configuration, not by raising `replicas`. Kubernetes load balances across replicas as if they were interchangeable, but two Zenoh routers that do not know about each other do not share subscriptions or routes.

The Secret in the file needs base64 values. To skip the encoding step, delete the Secret from `zenoh-router.yaml` and create it from the certificate files instead, after you create the namespace below.

Create the namespace the manifests use:

```console
$ kubectl create namespace zenoh
```

Optionally, create the Secret from the files in the current directory:

```console
$ kubectl create secret generic zenoh-router-tls -n zenoh --from-file=ca.pem --from-file=router.pem --from-file=router.key
```

Confirm the objects render before applying them:

```console
$ kubectl apply --dry-run=client -f zenoh-router.yaml
```

Apply them:

```console
$ kubectl apply -f zenoh-router.yaml
```

Confirm the pod reaches `Ready`:

```console
$ kubectl get pods -n zenoh -l app=zenoh-router
```

`zenohd` reads its configuration only at startup, and a ConfigMap mounted with `subPath` never updates inside a running pod. After you change the ConfigMap or the Secret, restart the Deployment so the router reads the new files:

```console
$ kubectl rollout restart deployment/zenoh-router -n zenoh
```

### With Docker Compose

Use Compose for a single host or a lab where Kubernetes is not involved. [The Docker manual](/docs/docker/) covers the container commands. This setup reuses the same configuration and certificates as the manifests above instead of a second set. Save this as `compose.yaml` beside a `zenohd.json5` and a `tls/` directory holding `ca.pem`, `router.pem` and `router.key`:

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

The container runs as UID and GID 65534, and OpenSSL creates `router.key` readable only by your own account, so the router cannot read the bind-mounted key as generated. With ordinary rootful Docker on Linux, give group 65534 read access while keeping other users out. Hand the directory and its files to root and group 65534:

```console
$ sudo chown -R root:65534 tls
```

Let the group enter the directory:

```console
$ sudo chmod 0750 tls
```

Let the group read the key:

```console
$ sudo chmod 0640 tls/router.key
```

Rootless Docker and user-namespace remapping map container IDs to different host IDs; grant access to the mapped ID instead. Confirm the configured container user can read the key before you start the router:

```console
$ docker compose run --rm --no-deps --entrypoint cat zenohd /etc/zenohd/tls/router.key > /dev/null
```

Check that Compose can read the file:

```console
$ docker compose -f compose.yaml config
```

Start the router:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Prove the TLS listener answers with the router's certificate and accepts a valid client, using the `sensor-01` client certificate from the [Certificates](#certificates) step. `-servername` and `-verify_hostname` check the router's name even though you dial `localhost`, and `-verify_return_error` makes a verification failure stop the connection:

```console
$ openssl s_client -connect localhost:7447 -servername router-01.example.com -verify_hostname router-01.example.com -verify_return_error -CAfile tls/ca.pem -cert sensor-01.pem -key sensor-01.key -brief </dev/null
```

The output shows `CONNECTION ESTABLISHED` and `Verification: OK`. Then run the no-certificate test from [Run and Verify](#run-and-verify) against `localhost` with the same `-servername`, and read the rejection in `docker compose logs zenohd`.

These manifests and this Compose file are a lab starting point. For production, put any storage you add on its own volume, size it and back it up as [the Backup and Recovery manual](/docs/backup_recovery/) describes. Manage the certificate and key material with [the Secrets manual](/docs/secrets/) and [the TLS Certificates manual](/docs/tls_certificates/) instead of checking it into a repository. The configuration in the next section applies the same way whichever way you started the router: mount the same `zenohd.json5` and certificate files at `/etc/zenohd` on a host, as a ConfigMap and Secret in a pod, or as a bind mount in Compose.

## Secure the Router With mTLS and Access Control

The packaged default configuration listens on plain TCP and accepts anyone. The deployment examples above already require TLS with client certificates (**mutual TLS**, or mTLS) but do not yet restrict which keys each identity may use. This section builds the complete configuration: a router that accepts only TLS, requires every client to present a certificate, and allows each client only the keys it needs. You create the certificates, write the router and client configuration, then prove each control works.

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

Keep `ca.key` off the router; anyone who holds it can sign new identities.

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

The access control part has three lists. A **rule** says which message types are allowed in which direction on which keys. A **subject** names a set of clients, here by certificate CN. A **policy** joins rules to subjects. What each setting does:

- `scouting.multicast.enabled: false` stops the router answering discovery messages, so membership is a configuration change, not a broadcast.
- `protocols: ["tls"]` refuses every other transport, even if someone later adds a `tcp/` endpoint.
- `enable_mtls: true` makes the router demand a client certificate signed by `ca.pem`. Without it, clients present no certificate and the `cert_common_names` subjects have nothing to match.
- `close_link_on_expiration: true` drops a session when the remote certificate expires, instead of letting an expired identity keep an old session open for weeks. On a listener it needs mTLS to see the client's certificate.
- `max_sessions` is the limit on simultaneous sessions; 1000 is the default, shown here so you know where to raise it.
- `default_permission: "deny"` drops every message type you did not allow. When rules conflict, an explicit deny wins over an explicit allow, which wins over this default.
- Rules apply per message type and per direction. **Ingress** is traffic arriving at the router from that subject; **egress** is traffic the router sends to it. A router checks both on every message it routes. A subscriber therefore needs `declare_subscriber` on ingress **and** `put` on egress, or it subscribes successfully and then receives nothing. The `sensor-interest` rule lets the router tell the publisher which keys have subscribers.
- `adminspace` exposes the router's own status under keys that start with `@/`. `zenohd` always enables it; read-only permissions stop a query from rewriting the running configuration.
- `plugins.rest` turns on the REST plugin, which maps HTTP `GET` to a Zenoh query and `PUT` to a put. It has no authentication of its own and a bare port number binds every interface, so bind it to the loopback address as shown.

:::caution
Router-to-router links are sessions too. A router that dials another router needs `connect_certificate` and `connect_private_key` in its own `transport.link.tls` block, and the receiving router needs a subject and policy for that router's CN. Without both, the link between sites comes up looking healthy and carries nothing.
:::

Access control changes need a router restart; `zenohd` does not apply them at runtime.

### Client Configuration

Each client needs its own configuration that names the router and presents the client's certificate. Applications built on the Zenoh libraries load a file like this when they open a session, and the MQTT bridge in [Bridge MQTT Devices Into Zenoh](#bridge-mqtt-devices-into-zenoh) takes one with `-c`. Give each client a file like this one, with its own certificate and key:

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

With the configuration and certificates in place, start the router and prove each control works instead of trusting the file.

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

The output shows one `LISTEN` line for `0.0.0.0:7447` owned by `zenohd`. Next, connect with a valid client certificate:

```console
$ openssl s_client -connect router-01.example.com:7447 -verify_hostname router-01.example.com -verify_return_error -CAfile ca.pem -cert sensor-01.pem -key sensor-01.key -brief </dev/null
```

The output shows `CONNECTION ESTABLISHED` and `Verification: OK`. Now connect without a client certificate. `-ign_eof` keeps the connection open after the empty input so the server's answer can arrive, and `timeout` bounds the wait:

```console
$ timeout 10 openssl s_client -connect router-01.example.com:7447 -CAfile ca.pem -brief -ign_eof </dev/null
```

With TLS 1.3 this second command can also print `CONNECTION ESTABLISHED`, because the server checks the client's certificate after the client finishes its side of the handshake. The rejection arrives next as an alert, such as `tlsv13 alert certificate required`, and the command exits. If no alert arrives and `timeout` ends the command instead, the router accepted a client without a certificate. Confirm either result in the router log (`sudo journalctl -u zenohd -n 20`) rather than reading `CONNECTION ESTABLISHED` alone.

The packaged unit restarts `zenohd` on failure, which includes a crash or `SIGKILL`. Test that path with a kill instead of `systemctl restart`, because a clean restart does not exercise it:

```console
$ sudo systemctl kill --signal=KILL zenohd
```

Confirm the router came back:

```console
$ systemctl status zenohd --no-pager
```

## Storage and Replay

A secured router now delivers live data, but Zenoh keeps no history by default. Decide per key what a consumer that reconnects should see:

- If it only needs the newest value as it arrives, a subscription is enough.
- If it needs the current value at startup, add a storage.
- If it needs the values it missed while it was away, use one of the history options at the end of this section.

### Keep the Latest Value in Memory

A storage is configured under the storage manager plugin. A **volume** is where a storage keeps its data. This storage keeps the latest reading for every sensor at site A in the router's memory:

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

The REST listener binds to `127.0.0.1:8000` inside the router's network namespace, so this `curl`, and the others in this manual, run as shown on a packaged host. On Kubernetes, forward the port from the pod in one terminal, then run the same `curl` on your workstation:

```console
$ kubectl port-forward -n zenoh deploy/zenoh-router 8000:8000
```

Under Compose the port is not published, so send the request from inside the router container with its BusyBox `wget`:

```console
$ docker compose exec zenohd wget -qO- 'http://127.0.0.1:8000/site-a/*/readings'
```

Keep the listener on loopback in every layout; these paths reach it without exposing it.

The reply is a JSON array with one object per key, each holding `key`, `value`, `encoding` and `timestamp`. With access control on, a consumer that queries a storage also needs `query` on ingress and `reply` on egress at the router.

### Keep Values Across Restarts

The `memory` volume is built in and is lost when `zenohd` restarts. For persistence, install a backend package (`zenoh-backend-rocksdb`, `zenoh-backend-filesystem`, `zenoh-backend-s3`, `zenoh-backend-influxdb-v1` or `zenoh-backend-influxdb-v2`) and define a volume that uses it. The RocksDB backend stores each storage in a local database on disk.

Install the RocksDB backend at the router's version:

```console
$ sudo apt install zenoh-backend-rocksdb=1.10.2
```

Hold it with the router packages, so it stays on the same release:

```console
$ sudo apt-mark hold zenoh-backend-rocksdb
```

The backend keeps its databases in the directory that `ZENOH_BACKEND_ROCKSDB_ROOT` names. When that variable is unset, it uses `zenoh_backend_rocksdb` inside the Zenoh home directory, `ZENOH_HOME`. The packaged unit sets `ZENOH_HOME=/var/zenohd`, so on a packaged install the databases go to `/var/zenohd/zenoh_backend_rocksdb`, under a directory the `zenohd` user already owns. You need to set `ZENOH_BACKEND_ROCKSDB_ROOT` only to keep the databases somewhere else, such as a separate disk.

To use a separate location, create a directory there that the service owns:

```console
$ sudo install -d -o zenohd -g zenohd -m 0750 /srv/zenoh-rocksdb
```

Open a drop-in override for the unit:

```console
$ sudo systemctl edit zenohd
```

Add these lines in the editor, then save:

```ini
[Service]
Environment="ZENOH_BACKEND_ROCKSDB_ROOT=/srv/zenoh-rocksdb"
```

Next, declare the volume and point the storage at it. The `dir` value is the database directory under the RocksDB root, and `create_db: true` creates the database on first start:

```json5
{
  plugins: {
    storage_manager: {
      volumes: {
        rocksdb: {},
      },
      storages: {
        readings: {
          key_expr: "site-a/*/readings",
          volume: {
            id: "rocksdb",
            dir: "readings",
            create_db: true,
          },
        },
      },
    },
  },
}
```

Restart the router. The RocksDB root directory (`/var/zenohd/zenoh_backend_rocksdb` unless you moved it) now holds state you must back up.

### Recover Values a Consumer Missed

Every backend answers a query with the latest value per key. Two options give history:

- **The InfluxDB backends** keep every value as a time series and accept a time range in the query, such as `site-a/**?_time=[now(-1h)..]`.
- **The advanced publisher and subscriber** in the `zenoh-ext` library keep a cache of recent samples at the publisher and let a subscriber detect and recover missed samples. They sit behind the library's `unstable` feature flag, so pin the library version if you build on them.

Add storage only where a consumer needs it. Every storage is a database you now operate, with its own disk, memory and backup needs; [the Backup and Recovery manual](/docs/backup_recovery/) covers backups.

## Bridge MQTT Devices Into Zenoh

Many sites already have devices that speak MQTT. `zenoh-bridge-mqtt` lets them join a Zenoh fabric without new firmware: it acts as an MQTT broker toward MQTT version 3 and 5 clients and republishes their messages into Zenoh, and the reverse. [The MQTT manual](/docs/mqtt/) covers MQTT itself.

On the Zenoh side the bridge is one more client of your router. Install the standalone bridge from the same repository as the router:

```console
$ sudo apt install zenoh-bridge-mqtt=1.10.2
```

The package creates a `zenoh-bridge-mqtt` system user and installs a `zenoh-bridge-mqtt.service` unit that runs `zenoh-bridge-mqtt -c /etc/zenoh-bridge-mqtt/conf.json5` as that user. Like the router unit, it is installed disabled.

Give the bridge its own certificate and CN (here `mqtt-bridge-01.example.com`), signed by the fabric CA the same way as a client in [Certificates](#certificates). A separate CN makes the bridge a distinct subject in your access control policy. Create a directory the bridge user can read:

```console
$ sudo install -d -o root -g zenoh-bridge-mqtt -m 0750 /etc/zenoh-bridge-mqtt/tls
```

Copy the CA certificate and the bridge's certificate and key into it:

```console
$ sudo install -o root -g zenoh-bridge-mqtt -m 0640 ca.pem mqtt-bridge-01.pem mqtt-bridge-01.key /etc/zenoh-bridge-mqtt/tls/
```

By default the bridge runs as a peer with multicast scouting on. Its configuration must set `mode: "client"`, turn scouting off and name the router, the same as any other client. This configuration also sets `scope`, a prefix the bridge adds to every MQTT topic. For example, an MQTT device that publishes on `sensor-2/readings` appears in Zenoh as `site-a/sensor-2/readings`. Replace `/etc/zenoh-bridge-mqtt/conf.json5` with this configuration:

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
        root_ca_certificate: "/etc/zenoh-bridge-mqtt/tls/ca.pem",
        enable_mtls: true,
        connect_certificate: "/etc/zenoh-bridge-mqtt/tls/mqtt-bridge-01.pem",
        connect_private_key: "/etc/zenoh-bridge-mqtt/tls/mqtt-bridge-01.key",
      },
    },
  },
  plugins: {
    mqtt: {
      port: "0.0.0.0:1883",
      scope: "site-a",
    },
  },
}
```

The router must also allow the bridge's puts. A bridge that only carries device data into Zenoh needs the same rules as a sensor, so add its CN to the `sensors` subject in the router configuration and restart the router:

```json5
{ id: "sensors", cert_common_names: ["sensor-01.example.com", "mqtt-bridge-01.example.com"] },
```

The MQTT listener has no client authentication unless you configure it. Anyone who can reach port 1883 can publish into the fabric under the bridge's identity. Bind `port` to the interface that faces the devices, or firewall it. When the device network is shared, also use the plugin's `tls` settings and its `auth` setting (a file of usernames and passwords).

Enable and start the bridge:

```console
$ sudo systemctl enable --now zenoh-bridge-mqtt
```

To run the bridge in a container instead of from the package, place the same `conf.json5` and `tls/` files under `/etc/zenoh-bridge-mqtt` on the host. The image sets no `USER`, so it runs as root and can read files owned by root. Run the published image, pinned to the release that matches your routers, with that directory mounted:

```console
$ docker run --init -p 1883:1883 -v /etc/zenoh-bridge-mqtt:/etc/zenoh-bridge-mqtt:ro eclipse/zenoh-bridge-mqtt:1.10.2 -c /etc/zenoh-bridge-mqtt/conf.json5
```

The same code also ships as `zenoh-plugin-mqtt`, which loads into `zenohd` itself. The plugin releases in step with the router, so install the version that matches `zenohd`.

## Failure Modes and Fixes

Many Zenoh failures do not raise an error: a put returns success, a probe passes, and data still does not arrive. Each entry below is named by what you see, and gives the likely causes, the command that tells them apart, and the fix.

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

Look for lines containing `unauthorized`; each names the remote node, the message type and the key. If no line appears for your key, the cause is a key that does not match or a missing route, not access control. Stop the foreground copy with Ctrl+C, fix the rule or the key, and start the service again. Then keep a counter of expected and received messages per key at the consumer, permanently, because a denial introduced by a later change looks the same as this one.

### Clients Fail the TLS Handshake

Symptom: clients log a certificate or handshake error and never open a session.

Likely causes, in order: the client dials an address that is not in the router certificate's SAN, a certificate has no SAN at all, the client configuration lacks `connect_certificate` and `connect_private_key` while the router requires mTLS, or a certificate has expired. Read what the router presents, with hostname verification on so a SAN mismatch shows as an error:

```console
$ openssl s_client -connect router-01.example.com:7447 -verify_hostname router-01.example.com -verify_return_error -CAfile ca.pem -brief </dev/null
```

Then read the SAN and expiry of the certificate on disk:

```console
$ openssl x509 -in router.pem -noout -ext subjectAltName -enddate
```

Reissue the certificate with the right SAN, or change the client endpoint to the name in the SAN. Do not turn off `verify_name_on_connect` to make the error go away.

### The Router Will Not Start

Symptom: `systemctl status zenohd` shows the unit failed or restarting, and nothing listens on port 7447.

Likely causes, in order: a JSON5 syntax error or a setting in the wrong block after an edit, the `zenohd` user cannot read a certificate or key file, or another process already holds port 7447. The last log lines name the file or setting that failed:

```console
$ sudo journalctl -u zenohd -n 30 --no-pager
```

To test whether the service user can read the router key, read it as that user:

```console
$ sudo -u zenohd cat /etc/zenohd/tls/router.key > /dev/null
```

A `Permission denied` here means the file or directory modes are wrong; repeat the `install` commands in [Certificates](#certificates). For a syntax error, fix the line the log names and start the service again.

### A Configuration Change Has No Effect

Symptom: you edited `zenohd.json5`, for example to add an access control rule, and the router still behaves as before.

Cause: `zenohd` reads its configuration only at startup and does not reload it. Compare when the router started with when the file last changed. Read the start time:

```console
$ systemctl show zenohd -p ActiveEnterTimestamp
```

Read the file's modification time:

```console
$ stat -c %y /etc/zenohd/zenohd.json5
```

If the file is newer than the start time, restart the router with `sudo systemctl restart zenohd`. On Kubernetes, restart the Deployment as shown in [On Kubernetes With Manifests](#on-kubernetes-with-manifests).

### The Router Refuses New Clients While Old Sessions Work

Symptom: existing sessions keep working, every new client fails to connect, and the router process stays up.

Likely causes: the router has reached `max_sessions` (1000 by default), or clients that crash and reconnect leave old sessions open until their **lease** expires (10 seconds by default; the lease is how long a silent session stays open). Read the router's own status through the REST plugin, which returns a JSON array of replies, and count the sessions in the first one. On Kubernetes or Compose, reach the REST listener as [Keep the Latest Value in Memory](#keep-the-latest-value-in-memory) shows:

```console
$ curl -s http://127.0.0.1:8000/@/local/router | jq '.[0].value.sessions | length'
```

Raise `transport.unicast.max_sessions` if the client population is that large, fix the client that keeps reconnecting otherwise, and alert on session count, not only on the process being alive.

### The Fabric Looks Up but Delivers Nothing

Symptom: a TCP connect to port 7447 succeeds, but no application data moves.

Cause: a listening socket proves the process is up, not that routing between sessions works. An access control change, a broken router-to-router link or a router process that has stopped making progress all pass a port probe. List the sessions the router holds and the mode of each one:

```console
$ curl -s http://127.0.0.1:8000/@/local/router | jq '.[0].value.sessions[] | {peer, whatami}'
```

Each object in the output shows a connected node's Zenoh ID (`peer`) and its mode (`whatami`). If this router should link to a router at another site and no entry shows `"whatami": "router"`, that link is down. If all expected sessions are present, trace access control as in [A Publish Succeeds but Nothing Arrives](#a-publish-succeeds-but-nothing-arrives).

Build a real health check: publish a canary key from one node, subscribe to it from another, and alert when the canary stops arriving within its expected interval. Grant the canary its own rules, so it passes through the same access control checks as real data.

### Nodes on the Same Fabric Cannot Talk

Symptom: two nodes that should see each other's data see nothing, with no error on either side.

Cause: version skew. 0.x and 1.x nodes do not work together at all, and you should not rely on mixed 1.x releases working together either. Check the version on every router:

```console
$ zenohd --version
```

Pin one release across the fabric, including bridges and client libraries, and upgrade the fleet together.

### An Unexpected Peer Shows Up on the Fabric

Symptom: a node you did not configure appears in the router's sessions, or starts receiving data it should not see.

Cause: multicast scouting is enabled somewhere on a shared segment, and a peer found the fabric on its own. The session list in [The Fabric Looks Up but Delivers Nothing](#the-fabric-looks-up-but-delivers-nothing) shows the Zenoh ID and mode of every connected node, so you can find the one you did not configure.

Disable multicast scouting on routers and on anything attached to a shared or untrusted network, use explicit `connect.endpoints`, and require mTLS on every listener so a discovered node still cannot open a session.

### A Wide Admin Query Slows the Fabric

Symptom: routing latency climbs while a dashboard or monitoring tool runs, with no change in data volume.

Cause: a query on `@/**` asks every reachable node with a readable admin space to describe every subscriber, publisher, queryable, token and link it knows. On a large fabric the replies are large and the work competes with routing. To confirm, stop the dashboard and watch whether latency returns to normal. To see the cost of one narrow query, measure its reply size:

```console
$ curl -s http://127.0.0.1:8000/@/local/router | wc -c
```

Query a specific key (`@/local/router`, or `@/<zid>/router` for one remote router by its Zenoh ID) instead of the wildcard root, limit how often any dashboard polls the admin space, and keep admin space write permission off.

### A Pod or Container Is Ready, but mTLS Is Not Enforced

Symptom: a Kubernetes readiness or liveness probe reports the pod healthy, `docker compose ps` shows the container `healthy`, and a client's TLS handshake succeeds, but a client that presents no certificate also connects.

Cause: the probes in [Deploy Zenoh](#deploy-zenoh) use a TCP check on port 7447, which only proves the listener accepts a connection. The probe cannot see whether the `zenohd.json5` the router loaded still has `enable_mtls: true`, or whether that one key was dropped from a copy of the ConfigMap or the bind-mounted file. A router missing only that key still starts, still serves TLS, and still passes every probe you have.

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

Pick Zenoh when the data is live and high-rate, the links are unreliable, nodes on a LAN should talk directly instead of through a broker, and you want one protocol from a microcontroller (`zenoh-pico`) to the core. Pick something else when you need a durable log with consumer groups ([Kafka](/docs/kafka/) or [NATS JetStream](/docs/nats/)), when your devices already speak MQTT and one broker per site is enough ([MQTT](/docs/mqtt/)), or when one producer feeds exactly one consumer and a plain TCP connection is enough.

## Quick Reference

| Task | Command or setting |
| --- | --- |
| Install a pinned router | `sudo apt install zenoh=1.10.2` |
| Check the version | `zenohd --version` |
| Start the router | `sudo systemctl enable --now zenohd` |
| Run in the foreground with a config | `zenohd -c <config.json5>` |
| Confirm the listener | `sudo ss -tlnp 'sport = :7447'` |
| Trace access control | `RUST_LOG=zenoh::net::routing::interceptor::access_control=trace zenohd -c <config>` |
| Prove mTLS | `openssl s_client -connect <host>:7447 -verify_hostname <host> -verify_return_error -CAfile ca.pem -cert <client>.pem -key <client>.key -brief`, then the no-certificate test with `-ign_eof` |
| Read router status (packaged host; port-forward or `docker compose exec` elsewhere) | `curl -s http://127.0.0.1:8000/@/local/router \| jq` |
| Count router sessions | `curl -s http://127.0.0.1:8000/@/local/router \| jq '.[0].value.sessions \| length'` |
| Query a storage | `curl -s 'http://127.0.0.1:8000/<key-expr>'` |
| Start the MQTT bridge | `sudo systemctl enable --now zenoh-bridge-mqtt` |
| Run the MQTT bridge by hand | `zenoh-bridge-mqtt -c <config.json5>` |
| Validate a Compose file | `docker compose -f compose.yaml config` |
| Start the router with Compose | `docker compose up -d` |
| Apply the Kubernetes manifests | `kubectl apply -f zenoh-router.yaml` |
| Reload configuration on Kubernetes | `kubectl rollout restart deployment/zenoh-router -n zenoh` |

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
| `ZENOH_BACKEND_ROCKSDB_ROOT` | `$ZENOH_HOME/zenoh_backend_rocksdb` | `/var/zenohd/zenoh_backend_rocksdb` under the packaged unit; back it up |
| `plugins.mqtt.port` | `0.0.0.0:1883` | MQTT listener of the bridge or plugin |

## Sources

- [Zenoh releases on GitHub](https://github.com/eclipse-zenoh/zenoh/releases): the 1.10.2 version and release date.
- [Zenoh installation guide](https://zenoh.io/docs/getting-started/installation/): the Debian repository, signing key and `zenoh` package.
- [Zenoh 1.10.2 reference configuration](https://github.com/eclipse-zenoh/zenoh/blob/1.10.2/DEFAULT_CONFIG.json5): every configuration key and default in the tables above.
- [`zenohd` 1.10.2 source](https://github.com/eclipse-zenoh/zenoh/blob/1.10.2/zenohd/src/main.rs): command-line flags, router mode, and the REST plugin being off unless configured.
- [`zenohd` 1.10.2 Debian packaging](https://github.com/eclipse-zenoh/zenoh/tree/1.10.2/zenohd/.service): the packaged systemd unit, `ZENOH_HOME`, the default listener and the service user.
- [Zenoh 1.10.2 admin space source](https://github.com/eclipse-zenoh/zenoh/blob/1.10.2/zenoh/src/net/runtime/adminspace.rs): the `@/<zid>/router` key and the `sessions`, `peer` and `whatami` fields.
- [Zenoh access control](https://zenoh.io/docs/manual/access-control/): rules, subjects, policies, flows, precedence and the restart requirement.
- [Zenoh TLS authentication](https://zenoh.io/docs/manual/tls/): mTLS listener and client settings, and closing links on certificate expiry.
- [Zenoh abstractions](https://zenoh.io/docs/manual/abstractions/): keys, key expression wildcards, key-space design advice and the admin space.
- [Zenoh storage manager plugin](https://zenoh.io/docs/manual/plugin-storage-manager/): volumes, storages, the built-in memory volume and the backend list.
- [RocksDB backend](https://github.com/eclipse-zenoh/zenoh-backend-rocksdb): the `rocksdb` volume, `dir` and `create_db` settings, and `ZENOH_BACKEND_ROCKSDB_ROOT`.
- [Zenoh REST plugin](https://github.com/eclipse-zenoh/zenoh/tree/1.10.2/plugins/zenoh-plugin-rest): the `http_port` setting, HTTP to Zenoh mapping, the `@/local` prefix and the JSON reply format.
- [InfluxDB backend](https://github.com/eclipse-zenoh/zenoh-backend-influxdb): time-series storage and `_time` range queries.
- [MQTT plugin and `zenoh-bridge-mqtt`](https://github.com/eclipse-zenoh/zenoh-plugin-mqtt): bridge defaults, `scope`, TLS and authentication settings, packages, the packaged unit and the container image.
- [Zenoh quick test with Docker](https://zenoh.io/docs/getting-started/quick-test/): the official `eclipse/zenoh` image, its ports and the plugins volume mount.
- [`eclipse/zenoh` image tags on Docker Hub](https://hub.docker.com/r/eclipse/zenoh/tags): the published tags, including `1.10.2`.
- No official or current community Helm chart exists for Zenoh as of 2026-12-12: Artifact Hub lists none, the `eclipse-zenoh` GitHub organization has no chart repository, and the [Eclipse IoT Packages chart index](https://eclipse.dev/packages/charts/index.yaml) does not include it.
