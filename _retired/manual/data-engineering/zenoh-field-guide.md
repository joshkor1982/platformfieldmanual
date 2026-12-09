---
title: Zenoh Field Guide
description: "Zenoh for the field: the data model, routers, peers, and clients, key expressions, a minimal router with mTLS and access control, and the operational lessons."
sidebar:
  order: 3
  badge: { text: 'solid', variant: 'success' }
---

Zenoh (Eclipse Foundation, Rust core) is a pub/sub, query, and storage protocol built for
the continuum from a microcontroller to a datacenter. It runs peer-to-peer on a LAN, through
routers across a WAN, and keeps working locally while partitioned. That makes it one of the
best fits for live sensor data over bad links, and also a stateful service with its own
failure modes. This page targets **Zenoh 1.10.x** (1.10.2 current as of late 2026); the 1.x
configuration format is not compatible with 0.x.

## The model

Three primitives cover everything:

- **Put / subscribe.** Publish a value on a key; every matching subscriber gets it. No broker
  storage by default: a subscriber that is not connected misses it.
- **Get / queryable.** Ask a question on a key expression; any node that declared a matching
  queryable answers. This is how you ask "what is the latest value" without a broker log.
- **Storage.** A plugin (memory, RocksDB, InfluxDB, filesystem) that subscribes to a key
  expression and answers queries for it. Storage is where replay comes from, and only where
  you put one.

Liveliness tokens add presence: a node declares a token, and others see it appear and
disappear with the session. Useful for "is the sensor gateway alive" without a heartbeat
topic.

## Routers, peers, and clients

| Mode | Behavior | Use it for |
|---|---|---|
| **router** | Routes between sessions, holds the routing table, runs plugins (`zenohd`) | The site hub, the WAN junction, the core |
| **peer** | Talks directly to other peers (discovered by multicast scouting or gossip) and to routers | Processes on the same LAN segment that want direct, low-latency paths |
| **client** | One session to one router (or peer); no routing role | Constrained devices, anything behind NAT, anything you want to account for by name |

The field topology that holds up: **one router per site**, peers or clients on the site LAN,
and routers connected to each other across the WAN or mesh over TLS. Clients are the easiest
to reason about: one session each, visible at the router, subject to its ACL.

Scouting: multicast scouting (`224.0.0.224:7446` by default) finds peers on a LAN. It does not
cross routers, VPNs, or most overlays, and on a shared segment it will find nodes you did not
mean to talk to. **Disable multicast scouting on routers and on anything attached to a mesh**,
and configure `connect.endpoints` explicitly.

## Key expressions

Keys are `/`-separated paths. Design them like a filesystem you will grep in a crisis:

```text
site-a/radar-1/tracks
site-a/radar-1/status
site-a/gateway/health
```

Wildcards in subscriptions, queries, and ACLs:

- `*` matches exactly one chunk: `site-a/*/tracks` matches every sensor's tracks at site A.
- `**` matches zero or more chunks: `site-a/**` matches everything at site A.
- `$*` matches within a chunk: `site-a/radar-$*/tracks`.

Rules that pay off later:

1. Put the **trust boundary first** in the key (site, then source, then data type), so one
   ACL rule can scope a site.
2. Keep data and status on different keys, so a dashboard subscription never pulls the track
   firehose.
3. Never put timestamps or sequence numbers in the key. Each distinct key costs routing state.

## A minimal router with mTLS and access control

### Install

On Debian or Ubuntu, add the Eclipse repository key:

```sh
curl -L https://download.eclipse.org/zenoh/debian-repo/zenoh-public-key | sudo gpg --dearmor --yes --output /etc/apt/keyrings/zenoh-public-key.gpg
```

Add the repository:

```sh
echo "deb [signed-by=/etc/apt/keyrings/zenoh-public-key.gpg] https://download.eclipse.org/zenoh/debian-repo/ /" | sudo tee -a /etc/apt/sources.list > /dev/null
```

Install the router and its plugins:

```sh
sudo apt update && sudo apt install zenoh
```

For an air-gapped site, mirror the `.deb` files or the container image `eclipse/zenoh:1.10.2`
and pin the version. Every node on a fabric should run the same minor version.

### Certificates

Zenoh uses rustls, which wants X.509 v3 certificates with a subject alternative name. Create a
field CA:

```sh
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout ca.key -out ca.pem -days 3650 -subj "/CN=field-ca"
```

Create the router's key and signing request:

```sh
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout router.key -out router.csr -subj "/CN=router-01.example.test"
```

Sign it with a SAN that matches the name clients dial:

```sh
openssl x509 -req -in router.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 365 -out router.pem -extfile <(printf "subjectAltName=DNS:router-01.example.test")
```

Repeat the last two steps for each client, using a CN that names the client
(`sensor-01.example.test`, `consumer-01.example.test`). **The CN is the identity the ACL
matches**, so make it meaningful and unique.

### Config

`/etc/zenoh/router.json5`:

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
        root_ca_certificate: "/etc/zenoh/tls/ca.pem",
        listen_private_key: "/etc/zenoh/tls/router.key",
        listen_certificate: "/etc/zenoh/tls/router.pem",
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
        key_exprs: ["site-a/*/tracks"],
      },
      {
        id: "consumer-deliver",
        messages: ["put", "delete"],
        flows: ["egress"],
        permission: "allow",
        key_exprs: ["site-a/*/tracks"],
      },
    ],
    subjects: [
      { id: "sensors", cert_common_names: ["sensor-01.example.test"] },
      { id: "consumers", cert_common_names: ["consumer-01.example.test"] },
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
}
```

What each block buys you:

- `protocols: ["tls"]` refuses plain TCP even if someone adds a `tcp/` endpoint later.
- `enable_mtls: true` makes the router demand a client certificate signed by `ca.pem`. Without
  it, `cert_common_names` subjects have nothing to match.
- `close_link_on_expiration` drops sessions when a certificate expires, instead of letting an
  expired identity ride an old session for weeks.
- `default_permission: "deny"` means every message type you did not allow is dropped. Rule
  precedence is explicit deny, then explicit allow, then the default.
- ACL rules apply per **message type and direction**. Ingress is traffic arriving at the
  router from that subject; egress is traffic the router sends to it. A subscriber needs
  `declare_subscriber` ingress **and** `put` egress, or it subscribes successfully and
  receives nothing.
- `adminspace` read-only gives you the `@/` introspection keys without letting a query
  rewrite the config.

Router-to-router links are sessions too. If you connect routers, give each router its own
certificate and a subject and policy for the router CNs, or the inter-site link comes up and
carries nothing.

ACL changes require a restart; they are not applied at runtime.

### Run and verify

Start the router with the config:

```sh
sudo zenohd -c /etc/zenoh/router.json5
```

Confirm the listener is up:

```sh
ss -tlnp | grep 7447
```

Prove that mTLS is enforced from a client host, presenting a client certificate:

```sh
openssl s_client -connect router-01.example.test:7447 -CAfile ca.pem -cert sensor-01.pem -key sensor-01.key -brief </dev/null
```

Then run the same command without `-cert` and `-key`; the handshake must fail. A router that
accepts both is not doing mTLS. Run it under systemd (or a Quadlet container) with
`Restart=always`, and test the restart with `kill -9`, not with `systemctl restart`.

## Operational lessons

:::danger[What the fabric will not tell you]
- **ACL denials are silent at the application.** A denied `put` returns success to the
  publisher and arrives nowhere. The router logs each decision only at trace level, so while
  bringing a policy up, run it with
  `RUST_LOG=zenoh::net::routing::interceptor::access_control=trace` and read the
  "unauthorized" lines. Keep per-key expected versus actual counters at the consumer forever.
- **Sessions leak, and the cap is a hard wall.** `max_sessions` defaults to 1000. Clients that
  reconnect without closing, or crash-loop with fresh identities, fill it with dead sessions,
  and then the router refuses every new client while existing ones look healthy. Alert on
  session count, not just on the process being up, and shorten the lease if your clients churn.
- **Admin queries can hurt the data plane.** A wide query on the admin space (`@/**`) on a busy
  router walks large internal structures. Query specific keys, rate-limit dashboards, and keep
  write access off.
- **A green process is not a green fabric.** A TCP connect probe to 7447 succeeds while routing
  is wedged. Health is a round trip: publish a canary key, subscribe to it from another node,
  and alarm when it stops arriving.
- **Multicast scouting finds strangers.** On a shared segment, an unconfigured peer can join
  your fabric. Disable it on routers and use explicit `connect.endpoints`.
- **Version skew breaks quietly.** Mixed 0.x and 1.x nodes do not interoperate; mixed 1.x
  minors usually do but are not a tested matrix. Pin and upgrade the fleet together.
- **Replay is your job.** No storage, no history. Decide per key whether a reconnecting
  consumer should get the gap (archive) or only the newest value (live picture), and deploy
  storage only for the former.
:::

## When to pick Zenoh

Pick it when the data is live and high-rate, the links are unreliable, nodes on a LAN should
talk directly, and you want one protocol from small devices (zenoh-pico) to the core,
including a ROS 2 middleware path. Pick something else when you need a durable log with
consumer groups (Kafka, NATS JetStream), when your devices already speak MQTT and a single
broker is enough, or when one producer feeds one consumer and a TCP socket would do. See
[Choosing a Transport](/manual/data-engineering/choosing-a-transport/) for the side-by-side.
