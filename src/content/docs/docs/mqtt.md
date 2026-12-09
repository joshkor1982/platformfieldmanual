---
title: "MQTT Field Manual"
description: "Run an authenticated Mosquitto 2.1 broker: TLS, passwords and ACLs, QoS and retained messages, bridging a site to a hub, and the failures that cost the most hours."
sidebar:
  label: "MQTT"
  order: 53
---

Download the [MQTT PDF](/field-manuals/mqtt.pdf) for offline use, the [EPUB](/field-manuals/epub/mqtt.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#mqtt-field-manual).

## About This Manual

This manual covers MQTT from the broker operator's side: installing Mosquitto, a minimal authenticated setup, the few protocol ideas behind almost every design decision, access control, bridging, monitoring, and the failures you meet most. It is for an engineer who runs the broker that devices connect to, not for firmware developers. You need a Debian or Ubuntu host and a CA, server certificate and key for TLS; [the TLS Certificates manual](/docs/tls_certificates/) shows how to make them, and [the Linux and systemd manual](/docs/linux_systemd/) covers managing the service.

**Mosquitto** is the reference broker throughout: a single small binary with no clustering to operate, which makes it the common choice for one broker per site. The manual was written against **Mosquitto 2.1.4**, released 2026-11-17, and checked against the official Mosquitto documentation and the OASIS MQTT specifications on 2026-12-09. Distribution packages often carry an older 2.0 release; where 2.0 behaves differently, the text says so.

## What It Is

MQTT is a small publish/subscribe protocol for unreliable networks and constrained devices, standardized by OASIS as versions 3.1.1 and 5.0. Every **client** holds one long-lived TCP connection, optionally wrapped in TLS, to a **broker**. Clients **publish** messages to named **topics** and **subscribe** to the topics they want; the broker matches each published message against the subscriptions and forwards a copy to every match. Publishers and subscribers never connect to each other.

A concrete example: a temperature sensor publishes `21.5` to `site-a/sensor-1/readings` every ten seconds. A logger subscribed to `site-a/+/readings` receives every sensor's readings at site A, and a dashboard subscribed to `site-a/sensor-1/status` sees only that sensor's online state. Adding a second logger means adding a subscription, not changing the sensor.

MQTT is the common language of industrial and IoT equipment, so the practical question is usually not whether to use it but how to run the broker well once a device already speaks it. Other brokers you will meet are **EMQX**, a clustered broker with a management plane, and **HiveMQ**, a commercial broker with enterprise clustering. Both suit a site that needs more than one broker node.

## The Model in Five Lines

These five ideas explain the configuration and the failures in the rest of this manual.

- **Topics** are `/`-separated strings, created on first use. Example: `site-a/sensor-1/status`.
- **Wildcards** work in subscriptions only, never in a publish: `+` matches exactly one level, and `#` matches everything from that level down.
- **QoS (quality of service) is per hop.** QoS 0 is at most once, QoS 1 is at least once (duplicates possible), and QoS 2 is exactly once between one client and the broker. A message travels two hops, publisher to broker and broker to subscriber, and end to end it is only as strong as the weaker hop.
- **A retained message** is the broker's stored last value for a topic, delivered to each client when it subscribes to that topic. Treat it as a one-slot key-value store, not a log.
- **Sessions** survive a disconnect when the client asks for a persistent session (clean session false in 3.1.1; a non-zero session expiry interval in 5.0). The broker then keeps the client's subscriptions and queues QoS 1 and 2 messages for it while it is offline.

MQTT 5.0 adds what 3.1.1 lacked: reason codes on acknowledgments, so a refused publish can say why; message expiry; **shared subscriptions** (`$share/<group>/<topic>`), which spread one topic's messages across a pool of workers; and topic aliases, which shorten repeated topic names on thin links. Prefer 5.0 when every client on the system supports it.

## Install Mosquitto

The version you install decides several defaults in this manual, so check it before you configure anything. Ubuntu 26.04 LTS ships Mosquitto 2.0.22 and Debian 13 ships 2.0.21. The Mosquitto project publishes current releases through its own Ubuntu PPA (personal package archive) and Debian repository.

On Ubuntu, add the project's PPA to get the current release:

```sh
sudo apt-add-repository ppa:mosquitto-dev/mosquitto-ppa
```

Refresh the package lists:

```sh
sudo apt-get update
```

Install the broker and the command-line clients:

```sh
sudo apt-get install mosquitto mosquitto-clients
```

Print the installed version. The first line of the help output names it:

```sh
mosquitto -h | head -n 1
```

The Debian and Ubuntu packages run the broker as the `mosquitto` user under the `mosquitto` systemd unit. The main file, `/etc/mosquitto/mosquitto.conf`, already sets `persistence true`, `persistence_location /var/lib/mosquitto/` and a log file, and then includes every `.conf` file in `/etc/mosquitto/conf.d/`. Put your settings in that directory and leave the main file alone.

## Quick Start: Authenticated Mosquitto

This section builds a broker that accepts only TLS connections from named users, and limits each user to its own topics. It assumes the CA certificate, broker certificate and broker key are in `/etc/mosquitto/certs/`, readable by the `mosquitto` user.

Create a password file with a first user. `-c` creates the file and overwrites any existing one, so use it only for the first user. The command prompts for the password:

```sh
sudo mosquitto_passwd -c /etc/mosquitto/passwd sensor-01
```

Add the second user without `-c`:

```sh
sudo mosquitto_passwd /etc/mosquitto/passwd consumer-01
```

Write `/etc/mosquitto/conf.d/field.conf`. Do not repeat `persistence_location` here: the main file already sets it, and a second value is a configuration error that stops the broker from starting. The file sets one TLS listener, turns off anonymous access, and points at the password and ACL files:

```ini
listener 8883
cafile /etc/mosquitto/certs/ca.pem
certfile /etc/mosquitto/certs/broker.pem
keyfile /etc/mosquitto/certs/broker.key
require_certificate false

allow_anonymous false
password_file /etc/mosquitto/passwd
acl_file /etc/mosquitto/acl

max_queued_messages 1000
```

Write `/etc/mosquitto/acl`. Each `user` line starts a block of rules for that user; a user can reach only the topics its rules list:

```text
user sensor-01
topic write site-a/sensor-1/#

user consumer-01
topic read site-a/+/readings
topic read site-a/+/status
topic read $SYS/#
```

The broker logs a warning, and future versions will refuse to start, when these files are readable by other users or owned by someone other than the broker's user. Give them to the `mosquitto` user:

```sh
sudo chown mosquitto:mosquitto /etc/mosquitto/passwd /etc/mosquitto/acl
```

Make them readable by that user only:

```sh
sudo chmod 0600 /etc/mosquitto/passwd /etc/mosquitto/acl
```

Mosquitto 2.0 has no `--test-config` option; on 2.0, restart and read the log instead, as shown in When It Breaks. On 2.1 or later, check the configuration before you restart anything:

```sh
sudo mosquitto -c /etc/mosquitto/mosquitto.conf --test-config
```

Restart the broker:

```sh
sudo systemctl restart mosquitto
```

Subscribe from one terminal. `--cafile` is the CA that signed the broker's certificate:

```sh
mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/readings' -v
```

Publish from another:

```sh
mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/readings -m 'test' -q 1
```

Now prove the ACL works. Publish as `sensor-01` to another sensor's topic, which the subscriber's filter matches but `sensor-01` may not write:

```sh
mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-2/readings -m 'should-not-arrive' -q 1
```

The subscriber must show nothing. That negative test is the one that proves the ACL is doing anything.

A password given with `-P` lands in your shell history and is visible in the process list. Outside a lab, put the connection options in the clients' default config files, `~/.config/mosquitto_pub` and `~/.config/mosquitto_sub`, one option per line, with permissions `0600`.

For client-certificate authentication instead of passwords, set `require_certificate true` and `use_identity_as_username true` on the listener. The CN (common name) in the client's certificate becomes the username that ACL rules match, and the password file is not used for that listener. [The mTLS and X.509 manual](/docs/mtls_x509/) covers issuing client certificates.

Mosquitto 2.1 deprecates `password_file` and `acl_file` in favor of the `mosquitto_password_file` and `mosquitto_acl_file` plugins, which run the same code, apply per listener, and remove the need for the deprecated `per_listener_settings` option. The two options still work in 2.1 and are scheduled for removal in 3.0. This manual uses them because every 2.x broker understands them; plan the move to the plugins, or to the dynamic security plugin, before 3.0.

## QoS and Retained Messages in Practice

With the broker running, QoS and the retain flag are the two choices you make per topic. This section shows both on the wire.

Publish a retained status value. Any client that subscribes to the topic later receives it at once:

```sh
mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/status -m 'online' -r -q 1
```

Clear a retained message by publishing an empty payload with the retain flag set:

```sh
mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/status -n -r
```

Subscribe at QoS 1 and print each message's topic, QoS, retain flag and payload, to compare what arrived with what was sent:

```sh
mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/status' -q 1 -F '%t qos=%q retain=%r %p'
```

Decide QoS per topic, not globally. Telemetry that is replaced within seconds is fine at QoS 0. Commands, and anything billed or audited, need QoS 1 or 2 with an idempotent handler on the receiving end, because QoS 1 can deliver twice.

## Bridging

A single site broker often needs to pass some of its data to a central hub. A Mosquitto **bridge** does that: the site broker opens one outbound connection to the hub, acts as a client of it, and forwards the topics you select. While the link is down, the site broker queues QoS 1 and 2 messages for the bridge, up to `max_queued_messages`, and sends them on reconnect.

Add `/etc/mosquitto/conf.d/bridge.conf`:

```ini
connection hub-bridge
address hub.example.com:8883
bridge_cafile /etc/mosquitto/certs/ca.pem
remote_username bridge-site-a
remote_password example-password
topic site-a/+/readings out 1
```

The `topic` line reads: pattern, direction, QoS. `out` forwards local publishes to the hub, `in` brings hub topics down to the site, and `both` does each. Bridge only the topics you mean to export, in one direction where you can. Treat the bridge identity as privileged and give it a narrow ACL on the hub rather than blanket access. The bridge keeps its session on the hub across disconnects by default (`cleansession false`), which is what makes the queued messages useful. Set `bridge_protocol_version mqttv50` when the hub supports MQTT 5.0.

## Monitoring

A broker that is up is not necessarily a broker that is passing messages, so watch its counters. Mosquitto publishes its own health and traffic counters under the `$SYS/` topic tree. A client needs an ACL rule that allows reading `$SYS/#`, as `consumer-01` has above. Quote the topic so your shell does not treat `$SYS` as a variable:

```sh
mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t '$SYS/#' -v
```

The counters worth alerting on:

| Topic | Meaning |
| --- | --- |
| `$SYS/broker/clients/connected` | Clients connected now |
| `$SYS/broker/messages/received` | Messages of any type received since start |
| `$SYS/broker/messages/sent` | Messages of any type sent since start |
| `$SYS/broker/store/messages/count` | Messages held in the store, including retained and queued |
| `$SYS/broker/heap/current` | Heap memory in use; absent on some builds |
| `$SYS/broker/uptime` | Seconds since the broker started |

Updates arrive every `sys_interval` seconds, 10 by default. Set `sys_interval 0` to turn them off. [The Observability manual](/docs/observability/) covers getting these numbers into alerts.

## WebSockets

Browser-based clients cannot open raw TCP connections, so they speak MQTT over WebSockets. Serve it on its own listener:

```ini
listener 9001
protocol websockets
```

Mosquitto 2.1 adds a built-in WebSockets implementation; on 2.0, WebSockets support depends on a compile-time option, so a distribution build may lack it. Run 2.1.3 or later if you expose WebSockets: 2.1.3 fixed a critical memory-safety bug in the built-in WebSockets handling. Add TLS with `certfile` and `keyfile` on the listener, and set `websockets_origin` to the exact origin your web application uses so other web pages cannot connect through a visitor's browser.

## When It Breaks

Each entry below starts with what you see, then the likely cause, the command that confirms it and the fix.

### Broker Will Not Start After a Configuration Change

Symptom: `systemctl restart mosquitto` fails, or the service starts and exits at once.

Causes, most likely first: a value set twice across the main file and `conf.d/` (`Error: Duplicate 'persistence_location' value in configuration.`); a typo in an option name; a certificate, key, password or ACL file the `mosquitto` user cannot read; or a port already in use.

Read the reason from the service log:

```sh
sudo journalctl -u mosquitto -n 50 --no-pager
```

On 2.1 or later, `mosquitto -c /etc/mosquitto/mosquitto.conf --test-config` reports parse errors without touching the running broker. Fix the line it names and restart.

### Remote Clients Get "Connection Refused"

Symptom: local tools reach the broker, but anything off the host is refused, and the broker log looks healthy.

Cause: since Mosquitto 2.0, a configuration with no `listener` line binds to the loopback interface only and allows anonymous local connections. Nothing listens on the network interface.

Confirm what is bound:

```sh
sudo ss -tlnp | grep mosquitto
```

Declare listeners explicitly and set `allow_anonymous false`, or the per-listener `listener_allow_anonymous false` on 2.1, so the local-only default cannot return by accident:

```ini
listener 8883
allow_anonymous false
```

### A Publish Succeeds but Nothing Arrives

Symptom: `mosquitto_pub` returns with no error, but the expected subscriber never sees the message.

Causes, most likely first: an ACL denial; a topic mismatch (case, a leading `/`, a missing level); or the subscriber's own ACL not allowing the topic. An ACL denial on MQTT 3.1.1 is acknowledged to the publisher as if it succeeded, then dropped. On MQTT 5.0, the broker returns a "not authorized" reason code for QoS 1 and 2, but only clients that check it notice.

Mosquitto logs each denial as `Denied PUBLISH from <client-id>`, at debug level, which the default log settings do not record. On a lab broker, stop the service so you can run the broker in the foreground:

```sh
sudo systemctl stop mosquitto
```

Run it with verbose logging, which records every log type, and reproduce the publish:

```sh
sudo mosquitto -c /etc/mosquitto/mosquitto.conf -v
```

Press Ctrl-C and start the service again when you are done. On a production broker, add `log_type debug` in a `conf.d` file for the duration of the test instead. Test every new user with one deliberate negative publish, and count expected against received messages at the subscriber rather than trusting the publisher's exit code.

### Two Devices Disconnect Each Other Over and Over

Symptom: two clients disconnect and reconnect repeatedly, at roughly the same interval, and neither stays connected. MQTT 5.0 clients may report reason code `0x8E`, "session taken over".

Cause: both clients use the same client ID. The broker allows one session per client ID, so each new connection drops the existing one, which reconnects and drops the other.

Check the client ID set in the device image or configuration. If it is a fixed string rather than derived from the device's own identity (serial number, MAC address), that is the bug. Fix the client ID generation, not the broker.

### A Returning Subscriber Misses Messages

Symptom: a client with a persistent session comes back online and gets nothing, or only the newest messages.

Cause: the broker queues at most `max_queued_messages` QoS 1 and 2 messages per offline client, 1000 by default, and drops new messages once the queue is full. QoS 0 messages are not queued at all unless `queue_qos0_messages true` is set.

Check the configured limit:

```sh
grep -r max_queued_messages /etc/mosquitto/
```

Set the limit deliberately, and add `max_queued_bytes` if message sizes vary. Set message expiry on MQTT 5.0 publishers. Decide per topic whether a returning client needs the backlog (commands, which need every message) or only the newest value (telemetry, which suits QoS 0 or a retained message instead of a queue).

### A Client Disconnects on Large Payloads

Symptom: a client sending a large payload (an image, a firmware file) is disconnected mid-publish, with no application-level error.

Cause: since Mosquitto 2.1, `max_packet_size` defaults to 2,000,000 bytes; 2.0 had no limit beyond the protocol's 256 MB maximum. A client that sends a larger packet is disconnected. MQTT 5.0 clients learn the limit when they connect; 3.1.1 clients cannot be told.

Check whether the configuration overrides the limit:

```sh
grep -r max_packet_size /etc/mosquitto/
```

Raise the limit only if large messages are part of the design. Otherwise use a claim check: publish a small message that carries a reference (a URL or an object key), and move the payload over a transport built for it, such as [object storage](/docs/object_storage/).

## Choosing MQTT

Choose MQTT when devices already speak it, the topology is hub and spoke, clients are small and numerous, and one broker per site is enough. Mosquitto handles a site on a few megabytes of RAM; move to EMQX or HiveMQ when you need clustering across broker nodes. Choose something else when consumers need replay beyond a single retained value ([Kafka](/docs/kafka/) or [NATS JetStream](/docs/nats/)), when nodes should talk to each other without a broker in the path ([Zenoh](/docs/zenoh/), which can also take MQTT devices in through its MQTT bridge), or when you need queue semantics with dead-lettering (RabbitMQ). [The Event-Driven Architecture manual](/docs/event_driven/) compares the options side by side.

## Quick Reference

| Task | Command |
| --- | --- |
| Show the installed version | `mosquitto -h \| head -n 1` |
| Create a password file | `mosquitto_passwd -c <file> <user>` |
| Add a user to an existing file | `mosquitto_passwd <file> <user>` |
| Validate the configuration (2.1 or later) | `mosquitto -c <conf> --test-config` |
| Read the broker log | `journalctl -u mosquitto -n 50 --no-pager` |
| Check listeners are bound | `ss -tlnp \| grep mosquitto` |
| Subscribe | `mosquitto_sub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -t '<topic>' -v` |
| Subscribe with QoS and retain flag shown | add `-F '%t qos=%q retain=%r %p'` |
| Publish | `mosquitto_pub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -t <topic> -m '<payload>' -q <0\|1\|2>` |
| Publish retained | add `-r` to the publish |
| Clear a retained message | `mosquitto_pub ... -t <topic> -n -r` |
| Run the broker in the foreground, verbose | `mosquitto -c <conf> -v` |
| Watch broker counters | `mosquitto_sub ... -t '$SYS/#' -v` |

| Setting | Default | Notes |
| --- | --- | --- |
| `allow_anonymous` | `false` | `true`, loopback only, when no listener is defined |
| `max_queued_messages` | 1000 | Per client; QoS 1 and 2 only |
| `max_packet_size` | 2000000 bytes | No limit before 2.1 |
| `sys_interval` | 10 seconds | `0` turns `$SYS` off |
| `max_inflight_messages` | 20 | Outgoing QoS 1 and 2 in flight per client |

## Sources

- [Mosquitto download page](https://mosquitto.org/download/): the current 2.1.4 release and the project's Ubuntu PPA and Debian repository.
- [Mosquitto ChangeLog](https://mosquitto.org/ChangeLog.txt): release dates, the 2.1.0 deprecations and `max_packet_size` default, `--test-config`, and the 2.1.3 security fixes.
- [`mosquitto.conf` reference](https://mosquitto.org/man/mosquitto-conf-5.html): every broker and bridge option and default used in this manual.
- [`mosquitto` broker reference](https://mosquitto.org/man/mosquitto-8.html): command-line options and the `$SYS` topic list.
- [`mosquitto_sub` reference](https://mosquitto.org/man/mosquitto_sub-1.html) and [`mosquitto_pub` reference](https://mosquitto.org/man/mosquitto_pub-1.html): client flags, output formats and default config files.
- [`mosquitto_passwd` reference](https://mosquitto.org/man/mosquitto_passwd-1.html): creating and updating password files.
- [OASIS MQTT 5.0 specification](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html): reason codes, session expiry, shared subscriptions and topic aliases.
- [OASIS MQTT 3.1.1 specification](https://docs.oasis-open.org/mqtt/mqtt/v3.1.1/mqtt-v3.1.1.html): QoS levels, retained messages and clean sessions.
- [Debian mosquitto package](https://tracker.debian.org/pkg/mosquitto) and [Ubuntu mosquitto package](https://launchpad.net/ubuntu/+source/mosquitto): the versions shipped by each distribution release.
