---
title: MQTT Field Guide
description: "MQTT for the field: what it is, a minimal authenticated Mosquitto broker, the things that bite, and when to pick it."
sidebar:
  order: 4
  badge: { text: 'solid', variant: 'success' }
---

MQTT is a small publish/subscribe protocol (OASIS standard, versions 3.1.1 and 5.0) built for
unreliable networks and constrained devices. Every client holds one TCP session to a broker;
the broker matches topics and fans out. It is the lingua franca of industrial and IoT kit, so
the first question is often not "should we use MQTT" but "the vendor box already speaks it,
how do we run it well."

Brokers current as of late 2026: **Mosquitto 2.1** (single node, tiny, the field default),
**EMQX 6.3** (clustered, management plane), **HiveMQ** (commercial, enterprise clustering).

## The model in five lines

- **Topics** are `/`-separated strings, created on first use: `site-a/radar-1/status`.
- **Wildcards** in subscriptions only: `+` matches one level, `#` matches the rest.
- **QoS per hop**: 0 at most once, 1 at least once (duplicates possible), 2 exactly once
  between one client and the broker. End to end is the lower of the two hops.
- **Retained message**: the broker keeps the last retained message per topic and hands it to
  new subscribers. A one-slot key-value store.
- **Sessions**: with a persistent session (clean session false in 3.1.1, session expiry in
  5.0), the broker queues QoS 1 and 2 messages for an offline client.

MQTT 5.0 adds what 3.1.1 lacked: reason codes on acknowledgments (so a denied publish can
say so), message expiry, shared subscriptions (`$share/group/topic`) for load balancing, and
topic aliases for thin links. Prefer 5.0 where every client supports it.

## Minimal working setup (Mosquitto 2.1)

Install the broker and the command-line clients on Debian or Ubuntu:

```sh
sudo apt install mosquitto mosquitto-clients
```

Create a password file with a first user (`-c` creates the file; omit it for later users):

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
topic write site-a/radar-1/#

user consumer-01
topic read site-a/+/tracks
```

Check the configuration before you restart anything (new in 2.1):

```sh
sudo mosquitto --test-config -c /etc/mosquitto/mosquitto.conf
```

Restart the broker:

```sh
sudo systemctl restart mosquitto
```

Subscribe from one terminal:

```sh
mosquitto_sub -h broker-01.example.test -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/tracks' -v
```

Publish from another:

```sh
mosquitto_pub -h broker-01.example.test -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/radar-1/tracks -m 'test' -q 1
```

Then publish to a topic outside the ACL and confirm the subscriber sees nothing. That negative
test is the one that proves the ACL exists.

In 2.1, `password_file` and `acl_file` still work but are deprecated in favor of the
`mosquitto_password_file` and `mosquitto_acl_file` plugins, and are slated for removal in 3.0.
They are used here because every 2.x broker in the field understands them; plan the move to
the plugins (or to the dynamic security plugin) before 3.0. For client-certificate
authentication, set `require_certificate true` and `use_identity_as_username true`, and the
certificate CN becomes the ACL user.

## What bites you

:::danger[The four that cost hours]
- **A 2.x broker with no listener is local only.** Since 2.0, a config with no `listener`
  line binds to loopback and allows anonymous local connections. Remote clients get
  "connection refused," and the broker log looks healthy. Always declare listeners
  explicitly, and set `allow_anonymous false` (or `listener_allow_anonymous` per listener in
  2.1).
- **ACL denials are quiet.** On MQTT 3.1.1, a publish denied by the ACL is acknowledged and
  dropped; a denied subscription returns a failure code that many client libraries ignore.
  MQTT 5.0 returns reason codes, but only if the client checks them. Test every new user with
  a negative publish, and count expected versus actual at the subscriber.
- **Client ID collisions kick each other off.** Two clients with the same client ID take turns
  disconnecting each other, forever. The symptom is two devices flapping at the same rate.
  Derive the client ID from the device identity, never hard-code one in a shared image.
- **Persistent sessions are an unbounded queue in disguise.** An offline QoS 1 subscriber with
  a persistent session accumulates messages until `max_queued_messages` (1000 by default), then
  the broker drops. Set it deliberately, set message expiry on MQTT 5.0, and decide per topic
  whether a returning client should get the backlog (commands) or only the newest value
  (telemetry, which should be QoS 0 or retained).
:::

Also worth knowing: `max_packet_size` defaults to 2,000,000 bytes in 2.1 (it was the 256 MB
protocol maximum in 2.0), so a client sending imagery inline will now be disconnected. Use a
claim check (publish a reference, move the file another way).

## Bridging

Mosquitto bridges forward selected topics to another broker over one outbound connection,
with local queuing while the link is down. That is the simplest store-and-forward hop from a
site to a hub. Bridge only the topics you mean to export, in one direction where you can, and
treat the bridge user as a privileged identity with a narrow ACL on the far side.

## When to pick MQTT

Pick it when devices already speak it, when the shape is hub-and-spoke, when clients are
small and many, and when one broker per site is enough. Mosquitto handles a site on a few MB
of RAM; EMQX or HiveMQ when you need clustering. Pick something else when consumers need
replay beyond a retained value (Kafka, NATS JetStream), when nodes should talk without a
broker (Zenoh, DDS), or when you need queue semantics with dead-lettering (RabbitMQ). See
[Choosing a Transport](/manual/data-engineering/choosing-a-transport/).
