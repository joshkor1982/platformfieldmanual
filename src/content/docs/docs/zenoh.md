---
title: "Zenoh Field Manual"
description: "The put/get/storage model, key expressions, a minimal router with mTLS and access control, and the failures the fabric will not tell you about."
sidebar:
  label: "Zenoh"
  order: 52
---

## About This Manual

This manual covers Zenoh from the operator's side: the data model, router and peer topology, key expression design, a minimal router with mTLS and access control, and the failures you meet most. It was written against **Zenoh 1.10.2** (current stable, released 28 October 2026). The 1.x configuration format is not compatible with 0.x; if you inherit an 0.x config, rewrite it rather than patch it.

Every command and configuration field was checked against the official Zenoh documentation on 2026-12-09.

## What It Is

Zenoh (an Eclipse Foundation project, Rust core) is a publish/subscribe, query, and storage protocol built to work the same way from a microcontroller to a datacenter. It runs peer-to-peer on a LAN, routes across a WAN through routers, and keeps working locally while partitioned from the rest of the fabric. That makes it a strong fit for live data over unreliable links, and also a stateful service with its own failure modes to operate.

## The Model

Three primitives cover nearly everything you will build:

- **Put / subscribe.** A publisher puts a value on a key; every matching subscriber receives it. There is no broker-side storage by default: a subscriber that is not connected when the put happens simply misses it.
- **Get / queryable.** A client asks a question on a key expression; any node that has declared a matching queryable answers. This is how you ask "what is the current value" without maintaining a log.
- **Storage.** A plugin (memory, RocksDB, InfluxDB, or filesystem) that subscribes to a key expression and answers queries for it. Storage is the only source of replay in Zenoh; without one, history does not exist.

Liveliness tokens add presence detection: a node declares a token, and other nodes see it appear and disappear with the session, which replaces a hand-rolled heartbeat topic for "is this node alive."

## Routers, Peers, and Clients

| Mode | Behavior | Use it for |
| --- | --- | --- |
| `router` | Routes between sessions, holds the routing table, runs plugins (`zenohd`) | The site hub, the WAN junction, the core |
| `peer` | Talks directly to other peers, discovered by multicast scouting or gossip, and to routers | Processes on the same LAN segment that want direct, low-latency paths |
| `client` | One session to one router or peer, no routing role | Constrained devices, anything behind NAT, anything you want to account for individually |

The topology that holds up in the field: one router per site, peers or clients on the site LAN, and routers connected to each other across the WAN over TLS. Clients are the easiest mode to reason about: one session each, visible at the router, subject to its access control.

Multicast scouting (`224.0.0.224:7446` by default) finds peers on a LAN automatically. It does not cross routers, VPNs, or most overlay networks, and on a shared segment it will discover nodes you did not intend to talk to. Disable multicast scouting on routers and on anything attached to a shared network, and configure `connect.endpoints` explicitly instead.

## Key Expressions

Keys are `/`-separated paths. Design them the way you would design a filesystem you will need to grep under pressure:

```text
site-a/sensor-1/readings
site-a/sensor-1/status
site-a/gateway/health
```

Wildcards apply in subscriptions, queries, and access control rules:

- `*` matches exactly one chunk: `site-a/*/readings` matches every sensor's readings at site A.
- `**` matches zero or more chunks: `site-a/**` matches everything under site A.
- `$*` matches within a chunk: `site-a/sensor-$*/readings`.

Three rules pay off later:

1. Put the trust boundary first in the key (site, then source, then data type), so one access control rule can scope a whole site.
2. Keep data and status on separate keys, so a dashboard subscription never pulls the full data stream.
3. Never put a timestamp or sequence number inside the key itself. Each distinct key costs routing state, and a key per event turns into an unbounded routing table.

## Quick Start: Install the Router

On Debian or Ubuntu, add the Eclipse repository signing key:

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

For an air-gapped site, mirror the `.deb` packages or the container image `eclipse/zenoh:1.10.2` ahead of time and pin the version. Every node on one fabric should run the same minor version; see Version Skew below.

## A Minimal Router With mTLS and Access Control

### Certificates

Zenoh uses rustls, which requires X.509 v3 certificates carrying a subject alternative name. Create a field CA:

```sh
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout ca.key -out ca.pem -days 3650 -subj "/CN=field-ca"
```

Create the router's key and certificate signing request:

```sh
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout router.key -out router.csr -subj "/CN=router-01.example.com"
```

Sign it with a SAN matching the name clients will dial:

```sh
openssl x509 -req -in router.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 365 -out router.pem -extfile <(printf "subjectAltName=DNS:router-01.example.com")
```

Repeat the last two steps for every client, using a CN that names the client (`sensor-01.example.com`, `consumer-01.example.com`). The CN is the identity that access control rules match against, so make it meaningful and unique per client; do not share one client certificate across devices.

### Configuration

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
}
```

What each block buys you:

- `protocols: ["tls"]` refuses plain TCP even if someone adds a `tcp/` endpoint to the config later.
- `enable_mtls: true` makes the router demand a client certificate signed by `ca.pem`. Without it, the `cert_common_names` subjects below have nothing to match against.
- `close_link_on_expiration` drops a session when its certificate expires, instead of letting an expired identity keep riding an old session for weeks.
- `default_permission: "deny"` means every message type you did not explicitly allow is dropped. Rule precedence is explicit deny, then explicit allow, then this default.
- Access control rules apply per message type and direction. Ingress is traffic arriving at the router from that subject; egress is traffic the router sends to it. A subscriber needs `declare_subscriber` ingress **and** `put` egress, or it subscribes successfully and then receives nothing.
- `adminspace` set to read-only gives you the `@/` introspection keys without letting a query rewrite the running configuration.

:::caution
Router-to-router links are sessions too. If you connect routers to each other, give each router its own certificate plus a subject and policy for the router CNs, or the inter-site link comes up looking healthy and carries nothing.
:::

Access control changes require a router restart; they are not applied at runtime.

### Run and Verify

Start the router with the config:

```sh
sudo zenohd -c /etc/zenoh/router.json5
```

Confirm the listener is bound:

```sh
ss -tlnp | grep 7447
```

Prove mTLS is enforced, presenting a valid client certificate:

```sh
openssl s_client -connect router-01.example.com:7447 -CAfile ca.pem -cert sensor-01.pem -key sensor-01.key -brief </dev/null
```

Then run the identical command without `-cert` and `-key`. The handshake must fail. A router that accepts both is not actually doing mTLS, regardless of what the config file says.

Run the router under systemd (or a Podman Quadlet) with `Restart=always`, and test the restart path with `kill -9`, not with `systemctl restart`, since a restart command exits cleanly in ways a crash does not.

## Bridging MQTT Into Zenoh

`zenoh-bridge-mqtt` runs as a standalone process: it behaves as an MQTT broker to MQTT clients and republishes everything into the Zenoh fabric as a peer. It is the practical way to bring an existing fleet of MQTT devices onto a Zenoh fabric without replacing the firmware.

Install it from the same repository as the router:

```sh
sudo apt install zenoh-bridge-mqtt
```

Or run the published container image, pinning the tag to the plugin release that matches your `zenohd` version rather than `latest`:

```sh
docker run --init -p 1883:1883 eclipse/zenoh-bridge-mqtt:<version>
```

The bridge takes the same `-c <config.json5>` option as `zenohd` for its Zenoh-side connection settings (TLS, access control subject, `connect.endpoints`); point it at the router the same way you would a native Zenoh client, and give it its own certificate and CN so it is a distinct, auditable subject in your access control policy rather than a shared identity. The MQTT plugin versions in lockstep with the core `zenoh` release; check the Eclipse Debian repository or the `eclipse-zenoh/zenoh-plugin-mqtt` releases page for the version matching your router before pinning it.

## When It Breaks

### A Publish Succeeds but Nothing Arrives

Symptom: a `put` returns success to the publisher, and the subscriber that should have received it sees nothing.

Cause: an access control denial is silent at the application layer. A denied `put` is acknowledged as if it worked and then dropped at the router.

Confirm it by raising logging on the access control interceptor and reading the decisions directly:

```sh
RUST_LOG=zenoh::net::routing::interceptor::access_control=trace zenohd -c /etc/zenoh/router.json5
```

Look for the unauthorized lines while reproducing the publish. Keep a per-key expected-versus-actual counter at the consumer permanently, not just while standing up a new policy; a denial introduced by a later config change looks identical to this one.

### Router Refuses New Clients While Looking Healthy

Symptom: existing sessions keep working, but every new client fails to connect, and the router process shows no errors.

Cause: `max_sessions` defaults to 1000. Clients that reconnect without cleanly closing the old session, or that crash-loop with a fresh identity each time, fill the session table with dead sessions until the cap is hit.

Query the router's own adminspace entry over the REST plugin (on by default, port 8000) for its session and transport state:

```sh
curl -s http://localhost:8000/@/local/router | jq
```

Alert on session count directly, not only on the process being alive, and shorten the session lease if your client population churns heavily.

### A Wide Admin Query Slows the Data Plane

Symptom: routing latency climbs while a dashboard or monitoring tool is running, with no change in actual data volume.

Cause: a query against a broad admin key (`@/**`) on a busy router walks large internal structures on the same thread pool as routing.

Query specific admin keys instead of the wildcard root, rate-limit any dashboard that polls adminspace, and keep write access off (as in the config above) so a query cannot also mutate state.

### The Fabric Looks Up but Delivers Nothing

Symptom: a TCP connect probe to port 7447 succeeds, but no application data is actually moving.

Cause: a healthy listening socket proves the process is up, not that routing between sessions is working.

Build a real health check: publish a canary key from one node, subscribe to it from another, and alert when the canary stops arriving within its expected interval. A port probe alone cannot catch a wedged router.

### An Unexpected Peer Shows Up on the Fabric

Symptom: a node you did not configure appears in the routing table or starts receiving data it should not see.

Cause: multicast scouting is enabled on a shared network segment, and an unconfigured peer discovered the fabric on its own.

Disable multicast scouting on routers and on anything attached to a shared or untrusted network (see Routers, Peers, and Clients above), and use explicit `connect.endpoints` so membership is a config change, not a broadcast.

### Nodes on the Same Fabric Cannot Talk

Symptom: two nodes that should see each other's data see nothing, with no error on either side.

Cause: version skew. Mixed 0.x and 1.x nodes do not interoperate at all. Mixed 1.x minor versions usually work but are not a tested compatibility matrix.

Check the version on both ends:

```sh
zenohd --version
```

Pin and upgrade the fleet together rather than letting nodes drift to different minors independently.

## Replay Is Your Job

Zenoh ships no storage and no history by default. Decide per key whether a reconnecting consumer should receive the gap it missed (deploy a storage plugin on that key) or only the newest value (a plain subscription is enough). Deploying storage everywhere "to be safe" turns every key into a database you now have to operate.

## Cheat Sheet

| Task | Command |
| --- | --- |
| Start a router | `zenohd -c <config.json5>` |
| Check version | `zenohd --version` |
| Confirm listener bound | `ss -tlnp \| grep <port>` |
| Trace access control decisions | `RUST_LOG=zenoh::net::routing::interceptor::access_control=trace zenohd -c <config>` |
| Prove mTLS is enforced | `openssl s_client -connect <host>:<port> -CAfile ca.pem -cert <client>.pem -key <client>.key -brief` |
| Read adminspace (read-only) | `curl -s http://localhost:8000/@/local/router \| jq` |
| Bridge MQTT clients into the fabric | `zenoh-bridge-mqtt -c <config.json5>` |

## Choosing Zenoh

Pick Zenoh when the data is live and high-rate, the links are unreliable, nodes on a LAN should talk directly instead of through a broker, and you want one protocol spanning small devices (zenoh-pico) up to the core, including a ROS 2 middleware path. Pick something else when you need a durable log with consumer groups (Kafka, NATS JetStream), when your devices already speak MQTT and a single broker is enough for the site, or when one producer feeds exactly one consumer and a plain TCP socket would do the job.

## Sources

- Zenoh releases: [https://github.com/eclipse-zenoh/zenoh/releases](https://github.com/eclipse-zenoh/zenoh/releases)
- Zenoh documentation: [https://zenoh.io/docs/](https://zenoh.io/docs/)
- Access control configuration: [https://zenoh.io/docs/manual/access-control/](https://zenoh.io/docs/manual/access-control/)
- Key expressions: [https://zenoh.io/docs/manual/abstractions/#key-expression](https://zenoh.io/docs/manual/abstractions/#key-expression)
