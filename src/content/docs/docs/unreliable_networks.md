---
title: "Sharing Data Across Unreliable Networks Field Manual"
description: "Recognize the failures that appear when sites share data over slow, narrow or intermittent links, apply the fix for each, and prove it in a Docker lab that impairs a real link with tc netem."
sidebar:
  label: "Unreliable Networks"
  order: 26
---

Download the [Sharing Data Across Unreliable Networks PDF](/field-manuals/unreliable_networks.pdf) for offline use, the [EPUB](/field-manuals/epub/unreliable_networks.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#sharing-data-across-unreliable-networks-field-manual).

:::tip[Fast answers]
- **Retry after a failure**: exponential backoff with full jitter and a cap. Never a fixed interval.
- **Queue during an outage**: cap it by bytes and by age, drop the oldest loss-tolerant data first, reserve room for must-deliver data, and count every drop.
- **Duplicates after reconnect**: give every message a unique ID and make consumers ignore IDs they have seen.
- **Ping works, large messages hang**: the path carries smaller packets than the sender uses. Clamp the TCP maximum segment size on the tunnel or router.
- **Timeouts**: measure the round trip under your worst link profile and size timeouts from that, never from a LAN.
- **Order events across sites**: per-source sequence numbers, not wall-clock timestamps.
- **One cluster across sites**: do not. Run one per site and replicate above it.
- **Test**: on a Linux router between two sites, run `tc qdisc add dev eth0 root netem delay 300ms loss 0.5%`.
:::

## About This Manual

This manual catalogs the failures that appear when sites share data over bad links. Each card gives the symptom, cause, fix and a test, and links the manual that teaches the fix, such as [the NATS manual](/docs/nats/) or [the WireGuard manual](/docs/wireguard/). A Docker lab reproduces four failures and their fixes. If something is failing now, scan the [Index of Every Card](#index-of-every-card). For a design review, start at the [Design-Review Checklist](#design-review-checklist).

It is for engineers who run systems at poorly connected sites and assumes [the Networking manual](/docs/networking/) basics. The lab was run on 2026-12-14 with **NATS Server 2.15.3**, **nats-py 2.17.0**, **Python 3.14.11**, **iproute2 6.15.0** (the `tc` tool) and **iptables 1.8.11** on Docker 27.4. Every default and limit here was checked against its primary source on 2026-12-14.

## Network Failures Testing Misses

Most software is tested where the network is fast and always on, then goes to a ship at sea, a mine, a clinic or a wind farm and fails in ways testing never showed. The fixes are known but scattered. This catalog puts them in one shape, so you can match a symptom to a fix in minutes.

## Types of Network Unreliability

An unreliable network is any link where you cannot count on the far side being reachable, fast and wide when you need it. You may meet the acronym DDIL (denied, disrupted, intermittent and limited) for these conditions. This manual says intermittent, limited and disconnected networks, or unreliable links.

The trouble comes in four kinds, and a real link often shows more than one:

| Kind | What you see | Civilian examples |
| --- | --- | --- |
| Fully down | No path for minutes to weeks | A remote research station between satellite passes, a disaster area without cell towers |
| Flapping | The link drops and returns every few minutes | A train passing through tunnels, a wind farm radio link in heavy rain |
| Slow, high latency | Everything works, but each round trip is long | A geostationary satellite link to an offshore platform or a rural clinic |
| Narrow | Little bandwidth, shared by everything | A retail store on a cheap line, a field crew on a low-rate radio |

Physics sets a floor on satellite latency. A geostationary satellite orbits 35,786 km up, and a request and its reply each go up and down, so a round trip covers at least 4 x 35,786 = 143,144 km: about 480 ms at light speed, before ground networks and dish angle add more. Cellular and radio links have no fixed numbers, because loss, jitter (variation in delay) and rate change with signal and load; measure yours or start from the [lab profiles](#lab-break-a-link-and-watch-each-gotcha).

Tools tuned for a data center fail here because their timeouts, retry intervals, buffers and cluster heartbeats assume sub-millisecond round trips, almost no loss and an always-reachable peer.

The figure shows the shape the cards below build toward: a site that keeps working alone and sends to the hub through a bounded spool, with a fix at each point where the link fails.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/unreliable_networks-light.svg" alt="A site that keeps working alone, joined to a central hub by an unreliable link. 1: local producers publish to a local broker, which keeps serving local users such as screens and alarms whether or not the link is up. 2: every message also goes into a bounded spool on the site, capped by bytes and by age. When the spool reaches its cap, the oldest low-priority messages are dropped first and every drop is counted. 3: a drain process sends the spool across the link, oldest first, retrying with exponential backoff and full jitter, and deletes a message only after the hub acknowledges it. The link fails in four ways: it goes down, its round trip is long (about 600 ms on a satellite), it is narrow, and its path carries smaller packets than the site sends. The fixes are jittered reconnects, timeouts sized from the measured round trip, and a TCP MSS clamp on the site router. 4: the hub broker ignores any message ID it has already stored, so a message resent after a lost acknowledgement is stored once, and hands the data to hub consumers." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/unreliable_networks-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The site keeps serving its own users while the link is down, and its spool is capped so an outage drops the oldest low-priority data instead of filling the disk. Message IDs let the hub store a resent message once.</figcaption>
</figure>

In industry, "data mesh" usually means an organizational model in which domain teams own and publish their data as products. That model is not this manual's subject; moving data between sites is.

## Index of Every Card

Every card has five parts: **Symptom you will notice**, **Why it happens**, **The fix**, **How to test for it** and **Learn more**. Each card is named for the symptom, so scan the names below.

| Area | Cards |
| --- | --- |
| Links and Transport | [Reconnect Storms After an Outage](#reconnect-storms-after-an-outage), [Large Messages Stall While Ping Works](#large-messages-stall-while-ping-works), [Timeouts and Keepalives Tuned for a LAN](#timeouts-and-keepalives-tuned-for-a-lan), [Bulk Transfers Starve Important Traffic](#bulk-transfers-starve-important-traffic) |
| Queues and Delivery | [Outage Queues That Fill the Disk](#outage-queues-that-fill-the-disk), [Duplicates After Reconnect](#duplicates-after-reconnect), [The Offline Path Runs Only During Outages](#the-offline-path-runs-only-during-outages) |
| Data Semantics | [Every Value Sent When Only the Latest Matters](#every-value-sent-when-only-the-latest-matters), [Messages Lose Their Context on the Way](#messages-lose-their-context-on-the-way), [Large Files Pushed Through the Message Path](#large-files-pushed-through-the-message-path) |
| Time | [Ordering Events by Wall Clock Across Sites](#ordering-events-by-wall-clock-across-sites), [A Device Boots With the Wrong Date](#a-device-boots-with-the-wrong-date) |
| Naming, Trust and Dependencies | [Startup Depends on the Central Site](#startup-depends-on-the-central-site), [Egress Rules That Block Their Own Prerequisites](#egress-rules-that-block-their-own-prerequisites) |
| Topology and Autonomy | [One Cluster Stretched Across Sites](#one-cluster-stretched-across-sites), [Every Decision Waits for the Central Site](#every-decision-waits-for-the-central-site), [Multicast Discovery That Cannot Cross the Link](#multicast-discovery-that-cannot-cross-the-link), [Connections That Dial the Wrong Way](#connections-that-dial-the-wrong-way) |
| Updates and Operations | [Updates and Images That Assume Internet Access](#updates-and-images-that-assume-internet-access), [A Site That Cannot Be Rebuilt Without the Central Site](#a-site-that-cannot-be-rebuilt-without-the-central-site), [No Plan for Running Short](#no-plan-for-running-short) |
| Observability | [Telemetry Competes With Data](#telemetry-competes-with-data), [Drops and Denials Nobody Sees](#drops-and-denials-nobody-sees) |
| Testing | [Never Testing Under Impairment](#never-testing-under-impairment) |

## Links and Transport

These cards cover the connection: reconnecting, packet size, waiting and sharing.

### Reconnect Storms After an Outage

**Symptom you will notice.** A central server restarts, and client retries saturate the link even after it is back.

**Why it happens.** Every client disconnected at the same moment and retries on the same fixed interval, so attempts arrive in waves that never thin out.

**The fix.** Use exponential backoff with full jitter: wait a random time between zero and a cap that doubles after each failure, and reset after success. gRPC's connection backoff is a different, bounded form of jitter: it starts at 1 second, multiplies by 1.6 after each failure, randomizes each wait by plus or minus 20 percent and caps at 120 seconds, so it never retries at once. The two have different shortest waits and retry rates, so check which algorithm your client library implements before you set its parameters. Server rate limits only contain a storm; a fast rejection can make clients retry faster.

**How to test for it.** [Demonstration 1](#demonstration-1-a-reconnect-storm-then-jittered-backoff).

**Learn more.** [Test Disconnection and Recovery](/docs/nats/#test-disconnection-and-recovery).

### Large Messages Stall While Ping Works

**Symptom you will notice.** Ping and small messages work; large messages hang with no error. Jumbo frames, a 9216-byte MTU (the largest packet an interface sends) facing a 1500-byte path, cause exactly this.

**Why it happens.** Tunnels and modems often carry smaller packets than the local interface. A router that cannot forward a "do not fragment" packet replies with an ICMP (Internet Control Message Protocol) "fragmentation needed" message; if a firewall drops that reply, large packets vanish. RFC 2923 calls this a path MTU black hole.

**The fix.** Keep the standard 1500-byte MTU unless every hop is proven larger, set tunnel MTUs below the real path, and let ICMP "fragmentation needed" through. Clamp the TCP MSS (the largest payload a TCP peer sends) on the tunnel endpoint with the `iptables` `TCPMSS` rule in the [Quick Reference](#quick-reference). Linux `net.ipv4.tcp_mtu_probing=1` adds RFC 4821 probing after a black hole is detected.

**How to test for it.** Send real payload sizes, as in [Demonstration 4](#demonstration-4-a-large-message-stall-through-a-narrow-path).

**Learn more.** [MTU](/docs/wireguard/#mtu).

### Timeouts and Keepalives Tuned for a LAN

**Symptom you will notice.** Requests time out over a working satellite link, and idle connections behind NAT (network address translation) die.

**Why it happens.** A 500 ms timeout always fails on a 600 ms round trip. Linux TCP keepalive first probes after 2 hours, but a NAT may forget an idle UDP flow after 2 minutes, the RFC 4787 minimum. Loss-based congestion control such as CUBIC (RFC 9438) reads radio loss as congestion.

**The fix.** Set timeouts to several measured round trips plus the time to send the largest payload at the narrowest rate. Detect dead peers with application heartbeats whose interval and deadline come from how fast you must notice a failure and from the measured link. Keeping NAT state alive is a separate job: for UDP keepalives that refresh a middlebox, RFC 8085 recommends sending no more often than every 15 seconds and less often where possible. Add jitter so clients do not send in step, and compare the NAT timeout for the transport you actually use, because TCP mappings usually last far longer than UDP ones. Compare congestion control algorithms under your real loss.

**How to test for it.** [Demonstration 2](#demonstration-2-a-lan-timeout-over-a-satellite-link).

**Learn more.** [PersistentKeepalive and NAT](/docs/wireguard/#persistentkeepalive-and-nat).

### Bulk Transfers Starve Important Traffic

**Symptom you will notice.** A sync or image pull starts, and alarms and remote shells stall until it ends.

**Why it happens.** All flows share one queue, usually inside the modem, and a bulk flow fills it.

**The fix.** Shape traffic on your own host a little below the measured line rate, so the queue forms where you can prioritize: control, then data, then bulk. The `cake` queue discipline offers a `bandwidth` limit and `diffserv4` priority tins. Rate-limit bulk tools, for example `rsync --bwlimit`.

**How to test for it.** Under the narrow profile, time a small request during a bulk copy.

**Learn more.** [Limit Bandwidth So Other Traffic Still Flows](/docs/moving_data/#limit-bandwidth-so-other-traffic-still-flows).

## Queues and Delivery

When the link is down, data waits somewhere, and some of it arrives twice.

### Outage Queues That Fill the Disk

**Symptom you will notice.** After a long outage, writes fail with "No space left on device".

**Why it happens.** The queue has no limit, and many defaults are unlimited: a NATS JetStream stream sets no byte or age limit, and the Mosquitto MQTT broker's `max_queued_bytes` defaults to 0, no maximum.

**The fix.** Bound every queue by bytes and age (write rate x message size x longest planned outage), on its own volume. Decide in advance what happens at the cap, by class of data. Evict loss-tolerant data, such as telemetry, oldest first. Never evict must-deliver data, such as transactions, alarms and audit records, silently: reserve capacity for it, and when the reserve fills, apply backpressure, refuse new work, or enter a degraded mode you agreed on in advance. No bounded queue survives an outage of any length, so size the reserve for the longest outage you plan for. Count every drop and record the missing time range.

**How to test for it.** [Demonstration 3](#demonstration-3-an-outage-queue-fills-the-disk).

**Learn more.** [Create a Bounded Stream](/docs/nats/#create-a-bounded-stream) and [Time Until Full](/docs/capacity_math/#time-until-full).

### Duplicates After Reconnect

**Symptom you will notice.** After an outage, some records appear twice.

**Why it happens.** Reliable delivery over a bad link is at-least-once: a sender that loses the link before the acknowledgement arrives sends again.

**The fix.** Give each message an ID that stays the same on resend. Let the broker drop repeats (JetStream ignores a repeated `Nats-Msg-Id` for 2 minutes by default), make consumers idempotent (applying a message twice has the effect of once), and delete from the outbound queue only after the acknowledgement.

**How to test for it.** Kill the sender between "acknowledged" and "deleted", restart it, and count stored records.

**Learn more.** [Idempotent Consumers](/docs/event_driven/#idempotent-consumers) and [Delivery Guarantees and Unreliable Links](/docs/kafka/#delivery-guarantees-and-unreliable-links).

### The Offline Path Runs Only During Outages

**Symptom you will notice.** Store-and-forward code fails in the first real outage.

**Why it happens.** The direct path runs daily; the spool path runs only on the worst day.

**The fix.** Use one path always: write every message to a local spool, and let a drain process deliver it whether or not the link is up. Deliver oldest first, stop at the first failure, skip what the far end already holds, back off between passes, and delete locally only after a confirmed checksum.

**How to test for it.** Cut the link on a normal day; the spool must grow, then drain in order.

**Learn more.** [Ride Out a Link Outage on Disk](/docs/tracing_edge/#ride-out-a-link-outage-on-disk).

## Data Semantics

Consumers need different things from the same data.

### Every Value Sent When Only the Latest Matters

**Symptom you will notice.** After an outage, consumers replay an hour of old readings before showing the current one.

**Why it happens.** Every topic was treated as every-value, although for status only the latest value matters.

**The fix.** Classify each topic. **Every-value** topics (transactions, alarms, audit) are delivered in full, within the reserved capacity that [Outage Queues That Fill the Disk](#outage-queues-that-fill-the-disk) describes. **Latest-value** topics (position, status) keep one value per key, such as an MQTT retained message or a NATS key-value bucket, so a new subscriber gets the current value at once. A retained message does not clear what a broker already queued for a disconnected subscriber with a persistent session. For those subscribers, give queued messages an expiry (MQTT 5 has one), or have the consumer start a clean session, read the latest values, then subscribe for changes. A NATS key-value watch works that way: it delivers the latest value for each key first, then updates. **Live-only** topics, such as high-rate telemetry, are routed but never stored.

**How to test for it.** Cut the link for 10 minutes, restore it, and time how long current state takes to appear.

**Learn more.** [Choose QoS and Retain for Each Topic](/docs/mqtt/#choose-qos-and-retain-for-each-topic).

### Messages Lose Their Context on the Way

**Symptom you will notice.** Nobody can say which site sent a message, whether some were lost, or whether it came from a simulator.

**Why it happens.** Only what is inside a message survives queueing and replay.

**The fix.** Carry an envelope in each message or its headers: source and site IDs, a per-source sequence number (gaps reveal loss), a schema version, the source timestamp and a test-data flag. Keep these out of topic names.

**How to test for it.** Under the cellular profile, confirm a consumer reports gaps from sequence numbers alone.

**Learn more.** [Event Contracts](/docs/event_driven/#event-contracts).

### Large Files Pushed Through the Message Path

**Symptom you will notice.** A large file blocks every other topic, or restarts from zero after each drop.

**Why it happens.** A message bus is built for small messages, and one huge message has no resume point.

**The fix.** Split files into chunks with a manifest (count, size, SHA-256) and let the receiver request missing chunks. For larger files, send a pointer (a claim check) and move the file with a resumable tool.

**How to test for it.** Cut the link mid-transfer and confirm it resumes with a matching checksum.

**Learn more.** [Moving Data Over Bad Links](/docs/moving_data/#moving-data-over-bad-links).

## Time

A timestamp is only as good as the clock that wrote it.

### Ordering Events by Wall Clock Across Sites

**Symptom you will notice.** Events from two sites merge in the wrong order, or last-writer-wins replication keeps the older update.

**Why it happens.** Cut-off sites drift differently, and some receivers silently reject or restamp timestamps from a clock that runs ahead.

**The fix.** Order each source's events by sequence number and report time quality beside timestamps. Sites often need to agree with each other more than with UTC (Coordinated Universal Time); the `local` directive of the chrony time daemon serves time on an isolated network. Put a site ID in replicated primary keys.

**How to test for it.** Set one lab clock 20 seconds ahead and merge its events with another site's.

**Learn more.** [Ordering and Freshness](/docs/event_driven/#ordering-and-freshness).

### A Device Boots With the Wrong Date

**Symptom you will notice.** A device boots offline and every TLS connection fails with "certificate is not yet valid".

**Why it happens.** Many single-board computers have no battery-backed clock and boot at a default date, often 1970. Authenticated time (NTS, RFC 8915) needs TLS, which needs a correct clock.

**The fix.** Restore a saved clock before the network: `systemd-timesyncd` advances the clock to the modification time of `/var/lib/systemd/timesync/clock`. Retry the first sync from a timer until it succeeds, allow a large first step with chrony's `makestep`, and prefer a local source such as the site router.

**How to test for it.** Boot the device with the uplink down and run `timedatectl`.

**Learn more.** [Clock Skew Breaks TLS](/docs/linux_systemd/#clock-skew-breaks-tls) and [Certificate Is Not Yet Valid on One Host](/docs/tls_certificates/#certificate-is-not-yet-valid-on-one-host).

## Naming, Trust and Dependencies

A site that works alone must start without the central site.

### Startup Depends on the Central Site

**Symptom you will notice.** During an outage, healthy site machines fail to start services or reject clients.

**Why it happens.** The startup path calls home: central-only DNS, a certificate revocation check against a central server, a license server or a cloud metadata lookup.

**The fix.** Make each dependency local: DNS at the site with its own zone copy, a signed name snapshot clients can fall back to, certificates renewed while the link is up, a decided outcome for failed revocation checks, and offline license files.

**How to test for it.** Block the central site at the router and reboot every site machine.

**Learn more.** [A Closed Network With No Upstream](/docs/coredns/#a-closed-network-with-no-upstream).

### Egress Rules That Block Their Own Prerequisites

**Symptom you will notice.** After a reboot, the outbound proxy will not start and time never syncs.

**Why it happens.** A default-deny egress policy (outbound traffic only to approved destinations) blocks what the controls need first: the proxy validates TLS, TLS needs correct time, and the time source sits behind the proxy.

**The fix.** Enforce a startup order with service dependencies: DNS rules, the firewall with a short reviewed bypass list (time servers, mesh coordinator, revocation endpoints), time sync, the proxy, then everything else.

**How to test for it.** Cold-boot the gateway with the uplink down, restore it, and confirm everything recovers unaided.

**Learn more.** [Restrict Outbound Traffic Without Losing the Tunnel](/docs/wireguard/#restrict-outbound-traffic-without-losing-the-tunnel).

## Topology and Autonomy

These cards cover what a site can do alone, and who connects to whom.

### One Cluster Stretched Across Sites

**Symptom you will notice.** The link drops, and a healthy site cannot deploy, elect a leader or accept writes.

**Why it happens.** A quorum (majority vote) cluster split by a link leaves the smaller side without a majority.

**The fix.** Run one cluster, broker or database per site, and replicate between sites above that layer.

**How to test for it.** Apply the outage profile and try a write and a deploy on each side.

**Learn more.** [Sites, Network Splits and Quorum](/docs/need_kubernetes/#sites-network-splits-and-quorum).

### Every Decision Waits for the Central Site

**Symptom you will notice.** During an outage, a site cannot add a user, enroll a device or change a policy.

**Why it happens.** Approvals and policy lookups call the central site, and disconnection is a rare, untested emergency mode.

**The fix.** Treat isolation as normal: every daily decision works on local data, and cross-site exchange pauses and catches up. A site that should not hold a signing key can receive pre-issued credentials while connected.

**How to test for it.** Cut the link for a working day and run the site's normal tasks.

**Learn more.** [Sites That Keep Working Alone](/docs/platform_patterns/#sites-that-keep-working-alone).

### Multicast Discovery That Cannot Cross the Link

**Symptom you will notice.** Peers find each other in the lab but not at the site, or lose each other when the central router fails.

**Why it happens.** Multicast reaches one network segment, and routed VPNs rarely carry it. Zenoh, for example, enables multicast scouting on `224.0.0.224:7446` by default. Peers that met through a router forget each other when it goes.

**The fix.** Configure explicit connect endpoints for every peer that crosses a link, and cache known peers locally.

**How to test for it.** Put two peers on subnets joined only by a router.

**Learn more.** [Choose a Mode: Router, Peer or Client](/docs/zenoh/#choose-a-mode-router-peer-or-client).

### Connections That Dial the Wrong Way

**Symptom you will notice.** The central site cannot reach a device at the site, or traffic crawls through a relay.

**Why it happens.** Sites on cellular or satellite usually sit behind carrier-grade NAT (translation shared by many customers) and accept no inbound connections.

**The fix.** First list every connection: which side opens it, port, protocol and each firewall crossed. Let the site dial out and send data back on that connection. Expect some peer pairs to need a relay, and measure which.

**How to test for it.** Put the lab site behind NAT with no inbound rule.

**Learn more.** [Design From Who Dials Whom](/docs/platform_patterns/#design-from-who-dials-whom) and [Tell Direct From Relayed Connections](/docs/netbird/#tell-direct-from-relayed-connections).

## Updates and Operations

These cards cover changing, rebuilding and running short.

### Updates and Images That Assume Internet Access

**Symptom you will notice.** An install or upgrade stalls on a package mirror, registry or download.

**Why it happens.** Install scripts download during the run.

**The fix.** Build a bundle before the visit: images pinned by digest, packages, binaries and a signed checksum manifest. Verify and install it offline, keep a local registry, and make every update reversible.

**How to test for it.** Install a fresh site from the bundle with the uplink blocked.

**Learn more.** [Carry the Init Package Into an Air Gap](/docs/zarf/#carry-the-init-package-into-an-air-gap) and [A/B Updates and Automatic Rollback](/docs/edge_hardware/#ab-updates-and-automatic-rollback).

### A Site That Cannot Be Rebuilt Without the Central Site

**Symptom you will notice.** Hardware fails, and recovery waits for files or credentials held centrally or in one person's memory.

**Why it happens.** The site grew by hand, and each fix added state no file records.

**The fix.** Make a site reproducible from a short list: a configuration repository, the offline bundle, identity keys held offline and local backups. Rebuild a test site from nothing on a schedule, and treat each manual step as a defect.

**How to test for it.** Wipe a lab site and rebuild it with the uplink blocked.

**Learn more.** [Signed Packages for Disconnected Sites](/docs/platform_patterns/#signed-packages-for-disconnected-sites).

### No Plan for Running Short

**Symptom you will notice.** Under resource pressure, people stop services at random, sometimes the monitoring they need.

**Why it happens.** Nobody decided in advance which services matter most.

**The fix.** Write a shedding order by blast radius (how much else breaks): demos first, dashboards next, alerting last, never the data path or audit, whose own capacity rules are in [Outage Queues That Fill the Disk](#outage-queues-that-fill-the-disk). Stop containers rather than remove them, so a restart needs no registry.

**How to test for it.** Shed and restore every tier on a lab site with the uplink blocked.

**Learn more.** [Growth and Headroom](/docs/capacity_math/#growth-and-headroom).

## Observability

Seeing costs bandwidth, and some failures make no sound.

### Telemetry Competes With Data

**Symptom you will notice.** Metrics, logs and traces use much of the link, and their backlog delays real data after an outage.

**Why it happens.** Collectors are tuned for a data center. Counting bytes at two layers, such as a tunnel and its contents, also doubles apparent usage.

**The fix.** Keep raw telemetry at the site, send samples and summaries in a traffic class below data with a bounded queue, and count each byte at one layer.

**How to test for it.** Measure link use with and without telemetry under the narrow profile.

**Learn more.** [Budget Bandwidth and Overhead](/docs/tracing_edge/#budget-bandwidth-and-overhead).

### Drops and Denials Nobody Sees

**Symptom you will notice.** A producer reports success, its data never arrives, and no log says why.

**Why it happens.** Fire-and-forget publishes get no acknowledgement. Mosquitto drops silently once `max_queued_bytes` is reached, and an access rule can refuse a write the sender never hears about.

**The fix.** Monitor expected against actual: alert when a listed source goes silent or an unknown one appears, and on any rise in drop counters. When you enroll a producer, confirm its test message lands.

**How to test for it.** Remove a producer's access in the lab and confirm an alert fires.

**Learn more.** [Monitor the Broker's Counters](/docs/mqtt/#monitor-the-brokers-counters).

## Testing

Every card above has a test; this card covers why teams skip them.

### Never Testing Under Impairment

**Symptom you will notice.** Each failure in this manual is found first at a site, or a lab passes for weeks and the code still fails in the field.

**Why it happens.** Development networks are fast and always up, and lab machines with public addresses connect directly, so the relay or signaling path production needs never runs.

**The fix.** Keep named link profiles in the repository and run important tests under each, on a router between sites (the netem manual page says realistic TCP results need netem on the receiving side). Give the lab the field's NAT, tunnel, MTU and DNS.

**How to test for it.** Start from the [lab](#lab-break-a-link-and-watch-each-gotcha), and check whether each connection ran direct or relayed.

**Learn more.** [Test Disconnection and Recovery](/docs/nats/#test-disconnection-and-recovery) and [Detecting Carrier-Grade NAT](/docs/networking/#detecting-carrier-grade-nat).


## Lab: Break a Link and Watch Each Gotcha

This lab joins two Docker networks through a Linux router, impairs the link with `tc netem`, and reproduces four gotchas and their fixes in about 10 minutes. It touches nothing outside its own containers. Treat it as a test bench, not a production design.

### Lab Network Topology and Setup

The **site** network, `10.77.1.0/24`, holds `unrel-site`, which runs the test clients. The **hub** network, `10.77.2.0/24`, holds a NATS broker, `unrel-broker`, and a request-reply service, `unrel-svc`. The only path between them is `unrel-router`, which translates addresses between `eth0` (site side) and `eth1` (hub side) and impairs both directions.

Save every file in this section, including the four Python files below, in one empty folder before you build. The image holds Python, the NATS client and network tools:

```dockerfile
FROM python:3.14.11-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends iproute2 iptables iputils-ping \
 && rm -rf /var/lib/apt/lists/* \
 && pip install --no-cache-dir nats-py==2.17.0
COPY netem-profile /usr/local/bin/netem-profile
COPY *.py /lab/
WORKDIR /lab
CMD ["sleep", "infinity"]
```

The profile script works on any Linux router once `DEVS` names its interfaces. Save it as `netem-profile` and run `chmod +x netem-profile`:

```sh title="netem-profile"
#!/bin/sh
# Usage: netem-profile <lan|satellite|cellular|narrow|outage> [seconds]
# Impairs every device in DEVS, so a round trip sees each value twice.
set -eu
profile=${1:?profile}
secs=${2:-0}
devs=${DEVS:-eth0 eth1}
case "$profile" in
  lan)       args="" ;;
  satellite) args="delay 300ms loss 0.5%" ;;
  cellular)  args="delay 40ms 15ms distribution normal loss 1%" ;;
  narrow)    args="delay 20ms rate 256kbit" ;;
  outage)    args="loss 100%" ;;
  *) echo "unknown profile: $profile" >&2; exit 2 ;;
esac
for dev in $devs; do
  tc qdisc del dev "$dev" root 2>/dev/null || true
  # shellcheck disable=SC2086
  [ -z "$args" ] || tc qdisc add dev "$dev" root netem $args
done
echo "$(date +%T) $devs: $profile (${args:-no impairment})"
if [ "$profile" = outage ] && [ "$secs" -gt 0 ]; then
  sleep "$secs"
  for dev in $devs; do tc qdisc del dev "$dev" root; done
  echo "$(date +%T) $devs: lan (outage ended after ${secs}s)"
fi
```

Applied in both directions, `satellite` gives a round trip of about 600 ms with about 1 percent loss, `cellular` about 80 ms with varying delay and about 2 percent loss, and `narrow` 256 kbit/s. Large jitter also reorders packets, a useful test in itself. The setup script builds the lab:

```sh title="lab-up.sh"
#!/bin/sh
# lab-up.sh: two networks joined only through a router. Run in the lab folder.
set -eu
docker build -t unrel-lab:1 .
docker network create --subnet 10.77.1.0/24 unrel-site
docker network create --subnet 10.77.2.0/24 unrel-hub
docker run -d --name unrel-router --cap-add NET_ADMIN \
  --sysctl net.ipv4.ip_forward=1 --network unrel-site --ip 10.77.1.254 unrel-lab:1
docker network connect --ip 10.77.2.254 unrel-hub unrel-router  # eth1
docker exec unrel-router iptables -t nat -A POSTROUTING -o eth1 -j MASQUERADE
# The container sleeps, so the server can stop while the address stays.
docker run -d --name unrel-broker --network unrel-hub --ip 10.77.2.10 \
  --entrypoint sleep nats:2.15.3-alpine 1000000
docker exec -d unrel-broker nats-server -js -sd /data
docker run -d --name unrel-svc --network unrel-hub unrel-lab:1 python rpc.py serve
docker run -d --name unrel-site --cap-add NET_ADMIN --network unrel-site \
  --ip 10.77.1.20 --tmpfs /spool:size=8m unrel-lab:1
docker exec unrel-site ip route add 10.77.2.0/24 via 10.77.1.254
```

Run it:

```console
$ sh lab-up.sh
```

### Apply a Link Profile

Each profile is one command on the router. Apply the satellite profile:

```console
$ docker exec unrel-router netem-profile satellite
```

Measure the round trip from the site to the broker:

```console
$ docker exec unrel-site ping -c 4 10.77.2.10
```

```text
4 packets transmitted, 4 received, 0% packet loss, time 3008ms
rtt min/avg/max/mdev = 602.038/604.975/611.021/3.537 ms
```

A scheduled outage cuts the link and restores it after the given seconds:

```console
$ docker exec unrel-router netem-profile outage 15
```

Return to an unimpaired link before each demonstration unless it says otherwise:

```console
$ docker exec unrel-router netem-profile lan
```

### Demonstration 1: A Reconnect Storm, Then Jittered Backoff

This shows the [reconnect storm](#reconnect-storms-after-an-outage). Fifty clients connect and the broker stops for 15 seconds. In `fixed` mode each client retries every second; in `jitter` mode each waits a random time up to a cap that doubles after each failure.

```python title="storm.py"
# storm.py MODE CLIENTS SECONDS: count reconnect attempts per second.
# MODE fixed: retry every second. MODE jitter: exponential backoff, full jitter.
import asyncio, collections, os, random, sys, time
import nats

URL = os.environ.get("NATS_URL", "nats://10.77.2.10:4222")
mode, clients, run_for = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
attempts, connects = collections.Counter(), collections.Counter()
t0 = time.monotonic()

def wait(failures):
    if mode == "fixed":
        return 1.0
    return random.uniform(0, min(30.0, 1.0 * 2 ** failures))  # full jitter

async def client():
    failures = 0
    while True:
        attempts[int(time.monotonic() - t0)] += 1
        try:
            lost = asyncio.Event()
            async def on_lost(*_):
                lost.set()
            async def quiet(_):
                pass
            await nats.connect(URL, allow_reconnect=False, connect_timeout=1,
                               max_reconnect_attempts=1, reconnect_time_wait=0,
                               error_cb=quiet, closed_cb=on_lost,
                               disconnected_cb=on_lost)
            connects[int(time.monotonic() - t0)] += 1
            failures = 0
            await lost.wait()
        except Exception:
            failures += 1
        await asyncio.sleep(wait(failures))

async def main():
    tasks = [asyncio.create_task(client()) for _ in range(clients)]
    await asyncio.sleep(run_for)
    for t in tasks:
        t.cancel()
    print("second attempts connects")
    for s in range(int(run_for)):
        print(f"{s:6d} {attempts[s]:8d} {connects[s]:8d}")

asyncio.run(main())
```

Start 50 clients for 30 seconds:

```console
$ docker exec unrel-site python storm.py fixed 50 30
```

About 5 seconds later, in a second terminal, stop the broker:

```console
$ docker exec unrel-broker pkill nats-server
```

About 15 seconds after that, start it again:

```console
$ docker exec -d unrel-broker nats-server -js -sd /data
```

Repeat with `jitter` in place of `fixed`. The results, trimmed, with fixed on the left:

```text
second attempts connects    second attempts connects
     0       50       50         0       50       50
     5       50        0         5       64        0
     7       50        0         7       26        0
    15       50        0        15       12        0
    19       50        0        19        4        0
    20       50       50        20        3        3
    21        0        0        21        6        6
    22        0        0        22       10       10
    29        0        0        29        3        3
```

Fixed mode sends 50 attempts every second, about 750 in all, and every client reconnects in the same second. Jitter cuts attempts to about 230 and spreads reconnections out. The cost: 30 seconds in, only 31 of 50 clients are back, because the cap sets the worst-case wait. Choose the cap from how long a site can tolerate being disconnected.

### Demonstration 2: A LAN Timeout Over a Satellite Link

This shows [timeouts tuned for a LAN](#timeouts-and-keepalives-tuned-for-a-lan). `rpc.py` is both the hub service and the site caller:

```python title="rpc.py"
# rpc.py serve | ask COUNT TIMEOUT: a request-reply service and a caller.
import asyncio, os, statistics, sys, time
import nats

async def main():
    nc = await nats.connect(os.environ.get("NATS_URL", "nats://10.77.2.10:4222"))
    if sys.argv[1] == "serve":
        async def reply(msg):
            await msg.respond(b"ok")
        await nc.subscribe("status.get", cb=reply)
        await asyncio.Event().wait()
    count, timeout = int(sys.argv[2]), float(sys.argv[3])
    ok, times = 0, []
    for _ in range(count):
        start = time.monotonic()
        try:
            await nc.request("status.get", b"", timeout=timeout)
            ok += 1
            times.append(time.monotonic() - start)
        except Exception:
            pass
    shown = f" median={statistics.median(times):.2f}s max={max(times):.2f}s" if times else ""
    print(f"timeout={timeout}s ok={ok}/{count}{shown}")
    await nc.close()

asyncio.run(main())
```

With the satellite profile applied, send 20 requests with a 0.5-second timeout:

```console
$ docker exec unrel-site python rpc.py ask 20 0.5
```

```text
timeout=0.5s ok=0/20
```

Every request fails, although the service and link are healthy. Size the timeout from the measured round trip:

```console
$ docker exec unrel-site python rpc.py ask 20 5
```

```text
timeout=5.0s ok=20/20 median=0.61s max=0.61s
```

On a narrow link, add the time to send the payload: 500,000 bytes take 500,000 x 8 / 256,000 = 15.6 seconds at 256 kbit/s, so a 10-second timeout fails every time.

### Demonstration 3: An Outage Queue Fills the Disk

This shows the [unbounded outage queue](#outage-queues-that-fill-the-disk). The site's `/spool` is an 8 MiB volume, and `spool.py` queues 4 KB records as if the link were down; every tenth record is an alarm:

```python title="spool.py"
# spool.py COUNT [MAX_BYTES]: queue records on disk while the link is down.
# At MAX_BYTES, drop the oldest telemetry first, then the oldest alarm.
import json, os, sys

SPOOL = "/spool"
count = int(sys.argv[1])
cap = int(sys.argv[2]) if len(sys.argv) > 2 else None
dropped = {"alarm": 0, "telemetry": 0}

def used():
    return sum(os.path.getsize(os.path.join(SPOOL, f)) for f in os.listdir(SPOOL))

def drop_one():
    files = sorted(os.listdir(SPOOL))  # names sort oldest first
    victim = next((f for f in files if f.endswith("telemetry.json")), files[0])
    os.remove(os.path.join(SPOOL, victim))
    dropped["alarm" if victim.endswith("alarm.json") else "telemetry"] += 1

for seq in range(count):
    kind = "alarm" if seq % 10 == 0 else "telemetry"
    body = json.dumps({"id": f"site-a-{seq}", "kind": kind, "data": "x" * 4000})
    if cap:
        while used() + len(body) > cap:
            drop_one()
    with open(f"{SPOOL}/{seq:08d}-{kind}.json", "w") as fh:
        fh.write(body)

files = os.listdir(SPOOL)
print(f"queued={len(files)} bytes={used()} "
      f"alarms_kept={sum(f.endswith('alarm.json') for f in files)} dropped={dropped}")
```

Queue 5,000 records with no cap:

```console
$ docker exec unrel-site python spool.py 5000
```

```text
OSError: [Errno 28] No space left on device
```

The volume is full, so every other writer on it fails too:

```console
$ docker exec unrel-site df -h /spool
```

```text
tmpfs           8.0M  8.0M     0 100% /spool
```

Empty the spool:

```console
$ docker exec unrel-site sh -c 'rm -f /spool/*'
```

Run again with a 6,000,000-byte cap:

```console
$ docker exec unrel-site python spool.py 5000 6000000
```

```text
queued=1480 bytes=5997809 alarms_kept=500 dropped={'alarm': 0, 'telemetry': 3520}
```

The spool stops at the cap, keeps every alarm and reports what it dropped. Its policy is a lab policy: if alarms alone filled the cap, the script would start dropping the oldest alarm. For must-deliver data in production, stop accepting new records and alert at the reserve limit instead, as [Outage Queues That Fill the Disk](#outage-queues-that-fill-the-disk) describes. Also record the missing time range and alert on every drop.

### Demonstration 4: A Large-Message Stall Through a Narrow Path

This shows [large messages stalling while ping works](#large-messages-stall-while-ping-works). `probe.py` stores one message in a JetStream stream and waits for the acknowledgement, which arrives only after the server has every byte:

```python title="probe.py"
# probe.py SIZE [TIMEOUT]: store one message; the ack means every byte arrived.
import asyncio, os, sys, time
import nats

size = int(sys.argv[1])
timeout = float(sys.argv[2]) if len(sys.argv) > 2 else 5

async def main():
    nc = await nats.connect(os.environ.get("NATS_URL", "nats://10.77.2.10:4222"))
    js = nc.jetstream()
    await js.add_stream(name="PROBE", subjects=["probe"], max_msgs=10)
    start = time.monotonic()
    try:
        await js.publish("probe", b"x" * size, timeout=timeout)
        print(f"{size:>6} bytes: stored in {time.monotonic() - start:.2f}s", flush=True)
    except Exception as exc:
        print(f"{size:>6} bytes: no ack after {timeout:.0f}s ({type(exc).__name__})", flush=True)
    os._exit(0)  # do not wait on bytes stuck in the send buffer

asyncio.run(main())
```

Lower the router's hub-side MTU to 1400, as a tunnel would:

```console
$ docker exec unrel-router ip link set eth1 mtu 1400
```

Drop the ICMP "fragmentation needed" messages that would warn the sender:

```console
$ docker exec unrel-router iptables -A OUTPUT -p icmp --icmp-type fragmentation-needed -j DROP
```

Ordinary ping still works, but a full-size packet that must not be fragmented does not:

```console
$ docker exec unrel-site ping -c 2 -W 2 -M do -s 1472 10.77.2.10
```

```text
2 packets transmitted, 0 received, 100% packet loss, time 1017ms
```

A 1,200-byte message fits in one packet and is stored. A larger one never arrives:

```console
$ docker exec unrel-site python probe.py 65536
```

```text
 65536 bytes: no ack after 5s (TimeoutError)
```

Clamp the MSS of new forwarded TCP connections to 1360 bytes, the 1400-byte MTU minus 40 bytes of IPv4 and TCP headers:

```console
$ docker exec unrel-router iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1360
```

The same message now arrives:

```console
$ docker exec unrel-site python probe.py 65536
```

```text
 65536 bytes: stored in 0.00s
```

The lab narrows one interface, so the rule sets the value. On a tunnel endpoint, where both directions cross the narrow interface, `--clamp-mss-to-pmtu` computes it from the MTU.

### Remove the Lab

The teardown script deletes every container, network and image the lab created:

```sh title="lab-down.sh"
#!/bin/sh
# lab-down.sh: remove every container, network and image the lab created.
docker rm -f unrel-site unrel-svc unrel-broker unrel-router
docker network rm unrel-site unrel-hub
docker image rm unrel-lab:1
```

Run it:

```console
$ sh lab-down.sh
```


## Design-Review Checklist

Ask these questions of any system before it ships to a site with an unreliable link. A "no" or "we do not know" sends you to the matching card in the [index](#index-of-every-card).

1. What does each site do when the link is down for an hour, a day and a week?
2. Does any cluster, lock or vote span sites?
3. Which side opens each connection, and does it cross NAT?
4. Do clients retry with jitter and a cap?
5. Is every queue bounded by bytes and age, with counted drops?
6. Is each topic every-value, latest-value or live-only?
7. Does every message carry an ID, source, sequence number and schema version?
8. Has the largest payload crossed the real path?
9. Were timeouts set from measured round trips?
10. Do time, DNS, certificates and licenses work without the central site, including at boot?
11. Can a site be installed and rebuilt with no internet?
12. Will anyone notice a silent source or a dropping queue?

## Failure Modes and Fixes

Each entry gives a command that separates the likely causes and points to the card with the fix.

### Small Messages Work, Large Ones Hang

Send a full-size packet that must not be fragmented:

```console
$ ping -M do -s 1472 <peer>
```

Loss here, with normal ping working, means [Large Messages Stall While Ping Works](#large-messages-stall-while-ping-works). If it passes, compare payload bytes x 8 / link rate with the timeout.

### The Link Is Back but Nothing Recovers

On the server, list established connections to the service port:

```console
$ ss -tn state established '( sport = :4222 )'
```

A count that swings every second points to [Reconnect Storms After an Outage](#reconnect-storms-after-an-outage). Steady connections with stale data point to [Every Value Sent When Only the Latest Matters](#every-value-sent-when-only-the-latest-matters). Missing clients may have hit a reconnect limit; nats.go gives up after 60 attempts by default.

### A Site Stops Writing After a Long Outage

Check free space:

```console
$ df -h
```

A full volume points to [Outage Queues That Fill the Disk](#outage-queues-that-fill-the-disk); free space with rejected writes, to a queue limit that refuses new data.

### TLS Fails Only at the Site

Check the clock first:

```console
$ timedatectl
```

A date far in the past points to [A Device Boots With the Wrong Date](#a-device-boots-with-the-wrong-date); a correct date to [Startup Depends on the Central Site](#startup-depends-on-the-central-site).

## Quick Reference

The commands and defaults you come back for.

| Task | Command |
| --- | --- |
| Add delay and loss | `tc qdisc add dev eth0 root netem delay 300ms loss 0.5%` |
| Remove impairment | `tc qdisc del dev eth0 root` |
| Test a full 1500-byte path | `ping -M do -s 1472 <peer>` |
| Clamp TCP MSS | `iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu` |

| Default or limit | Value |
| --- | --- |
| Geostationary round trip floor | about 480 ms |
| Linux TCP keepalive | first probe after 2 hours |
| NAT idle UDP mapping (RFC 4787) | at least 2 minutes |
| UDP middlebox keepalive (RFC 8085) | no more often than every 15 s, longer where possible |
| gRPC connection backoff | 1 s, x1.6, plus or minus 20 percent jitter, 120 s maximum |
| nats.go reconnect limit | 60 attempts |
| JetStream duplicate window | 2 minutes |
| Mosquitto `max_queued_bytes` | 0, no maximum; drops silently at a set limit |
| Zenoh multicast scouting | enabled on `224.0.0.224:7446` |

## Sources

- [tc-netem(8)](https://man7.org/linux/man-pages/man8/tc-netem.8.html): delay, jitter, loss and rate options; reordering with jitter; netem placement for realistic TCP results.
- [tc-cake(8)](https://man7.org/linux/man-pages/man8/tc-cake.8.html): the `bandwidth` limit and `diffserv4` tins.
- [iptables-extensions(8)](https://man7.org/linux/man-pages/man8/iptables-extensions.8.html): the `TCPMSS` target, `--clamp-mss-to-pmtu` and `--set-mss`.
- [RFC 2923](https://www.rfc-editor.org/rfc/rfc2923): TCP problems with path MTU discovery, including black holes.
- [RFC 4821](https://www.rfc-editor.org/rfc/rfc4821): packetization layer path MTU discovery.
- [RFC 8085](https://www.rfc-editor.org/rfc/rfc8085): UDP usage guidelines and the 15-second floor for UDP keepalives that refresh middlebox state.
- [RFC 4787](https://www.rfc-editor.org/rfc/rfc4787): the 2-minute minimum NAT UDP mapping timer.
- [RFC 9438](https://www.rfc-editor.org/rfc/rfc9438): CUBIC as loss-based congestion control.
- [RFC 8915](https://www.rfc-editor.org/rfc/rfc8915): Network Time Security key establishment over TLS.
- [Linux kernel IP sysctl documentation](https://docs.kernel.org/networking/ip-sysctl.html): keepalive defaults, `tcp_mtu_probing`, `tcp_congestion_control`.
- [chrony.conf(5), chrony 4.9](https://chrony-project.org/doc/4.9/chrony.conf.html): `makestep`, `local` and `nts`.
- [systemd-timesyncd.service(8)](https://www.freedesktop.org/software/systemd/man/latest/systemd-timesyncd.service.html): advancing the clock at boot from a saved timestamp.
- [gRPC connection backoff](https://github.com/grpc/grpc/blob/master/doc/connection-backoff.md): backoff parameters.
- [nats.go v1.56.0 source](https://github.com/nats-io/nats.go/blob/v1.56.0/nats.go): the reconnect attempt limit.
- [NATS documentation, Streams](https://docs.nats.io/nats-concepts/jetstream/streams): default stream limits and the 2-minute duplicate window.
- [MQTT 5.0 specification, section 3.3.2.3.3](https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html): the Message Expiry Interval that removes undelivered queued copies.
- [NATS Server v2.15.3](https://github.com/nats-io/nats-server/releases/tag/v2.15.3) and [nats-py 2.17.0](https://pypi.org/project/nats-py/2.17.0/): the versions the lab ran.
- [mosquitto.conf(5)](https://mosquitto.org/man/mosquitto-conf-5.html): `max_queued_messages`, `max_queued_bytes` and silent drops.
- [Zenoh 1.10.2 default configuration](https://github.com/eclipse-zenoh/zenoh/blob/1.10.2/DEFAULT_CONFIG.json5): multicast scouting defaults.
- [ESA, Types of orbits](https://www.esa.int/Enabling_Support/Space_Transportation/Types_of_orbits): the 35,786 km geostationary altitude.
