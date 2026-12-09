---
title: "MQTT Field Manual"
description: "A minimal authenticated Mosquitto broker, QoS and retained messages, ACLs, bridging, and the failures that cost the most hours."
sidebar:
  label: "MQTT"
  order: 51
---

## About This Manual

This manual covers MQTT from the broker operator's side: a minimal authenticated setup, the small set of concepts that cover almost every design decision, ACLs, bridging, and the failures you meet most. **Mosquitto** is the reference broker throughout; it is the field default because it is a single small binary with no clustering to operate. This manual was written against **Mosquitto 2.1.4** (current stable). Every command and configuration directive was checked against the official Mosquitto documentation on 2026-12-09.

## What It Is

MQTT is a small publish/subscribe protocol, standardized by OASIS as versions 3.1.1 and 5.0, built for unreliable networks and constrained devices. Every client holds one TCP (or TLS) session to a broker; the broker matches topics and fans out. It is the lingua franca of industrial and IoT equipment, so the practical question is usually not whether to use MQTT but how to run the broker well once a device already speaks it.

Other brokers worth knowing: **EMQX** (clustered, current stable 6.3, with a management plane) for a site that needs more than one broker node, and **HiveMQ** (commercial, enterprise clustering). This manual sticks to Mosquitto because it is what you will meet most often at a single site.

## The Model in Five Lines

- **Topics** are `/`-separated strings, created on first use. Example: `site-a/sensor-1/status`.
- **Wildcards** exist in subscriptions only, never in a publish: `+` matches exactly one level, `#` matches the rest from that point on.
- **QoS is per hop.** 0 is at most once, 1 is at least once (duplicates possible), 2 is exactly once between one client and the broker. End to end, delivery is only as strong as the weaker of the two hops.
- **A retained message** is the broker's last value for a topic, handed to every new subscriber on connect. Treat it as a one-slot key-value store, not a log.
- **Sessions** persist across reconnects when the client asks for one (clean session false in 3.1.1, session expiry interval in 5.0). A persistent session makes the broker queue QoS 1 and 2 messages while the client is offline.

MQTT 5.0 adds what 3.1.1 lacked: reason codes on acknowledgments (so a denied publish can say why), message expiry, shared subscriptions (`$share/<group>/<topic>`) for load balancing across a worker pool, and topic aliases for thin links. Prefer 5.0 when every client on the fabric supports it.

## Quick Start: Authenticated Mosquitto

Install the broker and the command-line clients on Debian or Ubuntu:

```sh
sudo apt install mosquitto mosquitto-clients
```

Create a password file with a first user (`-c` creates the file; drop it for later users or the file is wiped):

```sh
sudo mosquitto_passwd -c /etc/mosquitto/passwd sensor-01
```

Write `/etc/mosquitto/conf.d/field.conf`:

```ini
listener 8883
cafile /etc/mosquitto/certs/ca.pem
certfile /etc/mosquitto/certs/broker.pem
keyfile /etc/mosquitto/certs/broker.key
require_certificate false

allow_anonymous false
password_file /etc/mosquitto/passwd
acl_file /etc/mosquitto/acl

persistence true
persistence_location /var/lib/mosquitto/
max_queued_messages 1000
```

Write `/etc/mosquitto/acl`:

```text
user sensor-01
topic write site-a/sensor-1/#

user consumer-01
topic read site-a/+/readings
```

Check the configuration before you restart anything:

```sh
sudo mosquitto -c /etc/mosquitto/mosquitto.conf --test-config
```

Restart the broker:

```sh
sudo systemctl restart mosquitto
```

Subscribe from one terminal:

```sh
mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/readings' -v
```

Publish from another:

```sh
mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/readings -m 'test' -q 1
```

Then publish to a topic outside the ACL and confirm the subscriber sees nothing arrive. That negative test is the one that actually proves the ACL is doing anything.

For client-certificate authentication instead of a password, set `require_certificate true` and `use_identity_as_username true` on the listener; the certificate's CN becomes the ACL username, and the password file is not consulted for that listener.

`password_file` and `acl_file` still work in 2.1.4 but the documentation marks both as superseded by the `mosquitto_password_file` and `mosquitto_acl_file` plugins, which apply per listener without the deprecated `per_listener_settings` option. They are used here because every Mosquitto 2.x broker in the field already understands them; plan a move to the plugins, or to the dynamic security plugin, on your own schedule.

## QoS and Retained Messages in Practice

Publish a retained status value; any client that subscribes later gets it immediately on connect:

```sh
mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/status -m 'online' -r -q 1
```

Clear a retained message by publishing an empty payload with the retain flag set:

```sh
mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/status -n -r
```

Subscribe and print the QoS and retain flag of every message received, to confirm what actually arrived versus what was sent:

```sh
mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/status' -v --qos 1
```

Decide QoS per topic, not globally: telemetry that is superseded within seconds is fine at QoS 0; commands and anything billed or audited need QoS 1 or 2 with an idempotent handler on the receiving end.

## Bridging

A Mosquitto bridge forwards selected topics to another broker over one outbound connection, queuing locally while the link is down. It is the simplest store-and-forward hop from a site broker to a hub broker.

Add to `/etc/mosquitto/conf.d/bridge.conf`:

```ini
connection hub-bridge
address hub.example.com:8883
bridge_cafile /etc/mosquitto/certs/ca.pem
remote_username bridge-site-a
remote_password example-password
topic site-a/+/readings out 1
```

`out` forwards local publishes to the remote broker; use `in` for the reverse direction, and `both` only when you have a reason to loop messages in both directions. Bridge only the topics you mean to export, in one direction where you can, and treat the bridge identity as privileged, with its own narrow ACL on the hub side rather than blanket access.

## Monitoring

Mosquitto publishes its own health and traffic counters on the `$SYS` hierarchy. Quote the topic so your shell does not treat `$SYS` as a variable:

```sh
mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t '$SYS/#' -v
```

The ones worth alarming on: `$SYS/broker/clients/connected` (current connection count), `$SYS/broker/messages/received` and `$SYS/broker/messages/sent` (traffic volume), `$SYS/broker/heap/current` (memory use), and `$SYS/broker/uptime`. Updates arrive every `sys_interval` seconds (25 by default); set `sys_interval 0` to disable them if you do not use them.

## WebSockets

Serve MQTT over WebSockets for browser-based clients, on its own listener:

```ini
listener 9001
protocol websockets
```

Websocket support is compiled in on most distribution packages but is not guaranteed on every build; confirm with `mosquitto -h` or the package's build flags if the listener refuses to start. A listener configured for `protocol websockets` alone, with no plain MQTT listener anywhere in the config, has been known to fail to start with "Unable to start any listening sockets"; keep at least one native MQTT listener defined alongside it.

## When It Breaks

### Remote Clients Get "Connection Refused"

Symptom: local tools reach the broker fine, but anything off the host is refused, and the broker log looks healthy.

Cause: since Mosquitto 2.0, a configuration with no `listener` line at all binds to loopback only and allows anonymous local connections. Nothing is actually listening on the network interface.

Confirm what is bound:

```sh
sudo ss -tlnp | grep mosquitto
```

Fix it by declaring listeners explicitly and setting `allow_anonymous false` (or the per-listener `listener_allow_anonymous` directive) so the default local-only exception cannot reappear by accident:

```ini
listener 8883
allow_anonymous false
```

### A Publish Succeeds but Nothing Arrives

Symptom: `mosquitto_pub` returns with no error, but the expected subscriber never sees the message.

Cause: an ACL denial on MQTT 3.1.1 is acknowledged to the publisher as if it succeeded, then silently dropped. On MQTT 5.0 the broker returns a reason code, but only clients that check it will notice.

Confirm the ACL is the cause by watching the broker log at a higher level while you reproduce it:

```sh
mosquitto -c /etc/mosquitto/mosquitto.conf -v
```

Test every new user with one negative publish on purpose, and count expected versus actual messages at the subscriber rather than trusting the publisher's exit code.

### Two Devices Flap at the Same Rate

Symptom: two clients disconnect and reconnect over and over, at roughly the same interval, and neither stays connected.

Cause: both clients are using the same MQTT client ID. The broker enforces one session per client ID, so the second connection kicks the first, which reconnects and kicks the second, indefinitely.

Confirm by checking the client ID baked into the device image or configuration; if it is a literal string rather than derived from the device's own identity (serial number, MAC address), that is the bug. Fix the client ID generation, not the symptom.

### A Subscriber Stops Getting Anything After Going Offline

Symptom: an offline subscriber with a persistent session comes back online and gets nothing, or the broker log shows the queue for that client was dropped.

Cause: `max_queued_messages` defaults to 1000. A persistent-session subscriber that stays offline past that count has messages dropped once the queue fills.

Check the configured limit:

```sh
grep max_queued_messages /etc/mosquitto/mosquitto.conf /etc/mosquitto/conf.d/*.conf
```

Set it deliberately rather than leaving the default, set message expiry on MQTT 5.0 clients, and decide per topic whether a returning client should get the backlog (commands, which need every message) or only the newest value (telemetry, which should be QoS 0 or retained instead of queued).

### A Client Disconnects on Large Payloads

Symptom: a client sending larger payloads (an image, a firmware blob) gets disconnected mid-publish, with no application-level error.

Cause: `max_packet_size` defaults to 2,000,000 bytes since Mosquitto 2.1 (earlier 2.x releases allowed up to the 256 MB protocol maximum). A payload over the configured limit disconnects the client instead of being rejected cleanly.

Confirm the limit in effect:

```sh
grep max_packet_size /etc/mosquitto/mosquitto.conf /etc/mosquitto/conf.d/*.conf
```

Do not raise the limit to work around it. Use a claim check instead: publish a small message containing a reference (a URL, an object key), and move the large payload over a transport built for it.

## Cheat Sheet

| Task | Command |
| --- | --- |
| Create password file | `mosquitto_passwd -c <file> <user>` |
| Add a user to an existing file | `mosquitto_passwd <file> <user>` |
| Validate config | `mosquitto -c <conf> --test-config` |
| Subscribe | `mosquitto_sub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -t '<topic>' -v` |
| Publish | `mosquitto_pub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -t <topic> -m '<payload>' -q <0\|1\|2>` |
| Publish retained | add `-r` to the publish above |
| Clear a retained message | `mosquitto_pub ... -t <topic> -n -r` |
| Run broker in foreground, verbose | `mosquitto -c <conf> -v` |
| Check listener is bound | `ss -tlnp \| grep mosquitto` |
| Watch broker health counters | `mosquitto_sub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -t '$SYS/#' -v` |

## Choosing MQTT

Pick MQTT when devices already speak it, the topology is hub-and-spoke, clients are small and numerous, and one broker per site is enough. Mosquitto handles a whole site on a few megabytes of RAM; move to EMQX or HiveMQ when you need clustering across broker nodes. Pick something else when consumers need replay beyond a single retained value (Kafka, NATS JetStream), when nodes should talk to each other without a broker in the path (Zenoh, DDS), or when you need queue semantics with dead-lettering (RabbitMQ).

## Sources

- Mosquitto downloads and current release: [https://mosquitto.org/download/](https://mosquitto.org/download/)
- `mosquitto.conf` reference: [https://mosquitto.org/man/mosquitto-conf-5.html](https://mosquitto.org/man/mosquitto-conf-5.html)
- `mosquitto_pub` and `mosquitto_sub` reference: [https://mosquitto.org/man/mosquitto_pub-1.html](https://mosquitto.org/man/mosquitto_pub-1.html) and [https://mosquitto.org/man/mosquitto_sub-1.html](https://mosquitto.org/man/mosquitto_sub-1.html)
- `mosquitto_passwd` reference: [https://mosquitto.org/man/mosquitto_passwd-1.html](https://mosquitto.org/man/mosquitto_passwd-1.html)
- Bridging documentation: [https://mosquitto.org/documentation/](https://mosquitto.org/documentation/)
