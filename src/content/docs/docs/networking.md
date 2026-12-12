---
title: "Networking Field Manual"
description: "How a packet leaves a Linux host and why it fails: addressing, subnets, routing, DNS, the connectivity ladder, sockets, packet capture, firewalls and NAT."
sidebar:
  label: "Networking"
  order: 17
---

Download the [Networking PDF](/field-manuals/networking.pdf) for offline use, the [EPUB](/field-manuals/epub/networking.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#networking-field-manual).

## About This Manual

This is the foundation manual of the networking shelf. It starts from zero: what an address, a subnet, a route, a port and a name are, then the Linux commands that show and change each one, then how to find the broken layer when a connection fails. It covers IPv4 and IPv6 addressing, interfaces, routing, client-side DNS, reachability tests, sockets, packet capture, firewalls and NAT on a Linux host. It hands off to the manuals that go deeper: [CoreDNS](/docs/coredns/) for running a DNS server, [WireGuard](/docs/wireguard/) and [NetBird](/docs/netbird/) for VPNs and mesh overlays, [nginx](/docs/nginx/), [HAProxy](/docs/haproxy/) and [Traefik](/docs/traefik/) for proxies and load balancers, [Cilium](/docs/cilium/) for Kubernetes networking, [SSH](/docs/ssh/) for remote access, and [Linux Hardening](/docs/linux_hardening/) for designing a host firewall.

The commands were checked against the man7.org manual pages, the nftables wiki, the tcpdump manual and the cited RFCs on 2026-12-09. The current upstream releases on that date were **iproute2 7.3.0** (2026-10-21), **nftables 1.1.7** (2026-09-01) and **tcpdump 4.99.7** (2026-09-21); distributions ship older builds, and every command here works on the versions in current Debian, Ubuntu and RHEL releases. macOS and the BSDs use a different userland; where a command differs, the manual says so. Examples use private address ranges and `example.org` names.

## What a Network Does

A network moves a packet from one program to another. Every step of that trip has a name, a Linux command that shows it, and a way to fail. This section introduces the pieces in the order a packet meets them; the rest of the manual takes them one at a time.

Follow one request. You run `curl https://portal.example.org/` on a laptop:

1. **Name resolution.** `curl` asks the resolver for the address of `portal.example.org`. DNS (the Domain Name System) answers `10.20.30.40`.
2. **Route lookup.** The kernel checks its routing table. `10.20.30.40` is not on the laptop's own subnet, so the packet goes to the **default gateway**, the router at `10.0.0.1`.
3. **Neighbor lookup.** To put a frame on the wire, the kernel needs the gateway's hardware (MAC) address. ARP (Address Resolution Protocol) on IPv4, or Neighbor Discovery on IPv6, asks "who has 10.0.0.1?" and caches the answer.
4. **Transport.** TCP (Transmission Control Protocol) opens a connection to **port** 443 on `10.20.30.40` with a three-step handshake: SYN, SYN-ACK, ACK. The port number picks which program on the server receives the data.
5. **Filtering and translation.** Firewalls along the path accept or drop the packet. A NAT (Network Address Translation) device may rewrite the laptop's private source address to a public one and remember the mapping so replies find their way back.
6. **Application.** TLS (Transport Layer Security) encrypts the session, and HTTP carries the request. See [the TLS Certificates manual](/docs/tls_certificates/) for the certificate side.

Each step maps to a layer, and troubleshooting means finding the first layer that fails:

| Layer | What It Carries | Identifier | Linux Command That Shows It |
| --- | --- | --- | --- |
| Link | Frames between neighbors on one segment | MAC address, interface | `ip link`, `ip neigh` |
| Network | Packets between any two hosts | IP address, prefix | `ip addr`, `ip route` |
| Transport | Byte streams (TCP) or datagrams (UDP) between programs | Port | `ss` |
| Application | Requests and responses | Name, URL | `dig`, `curl` |

A few terms recur everywhere:

- **Prefix and CIDR notation.** `10.0.0.5/24` means "address 10.0.0.5, and the first 24 bits name the network." CIDR (Classless Inter-Domain Routing) is the name for this slash notation. The network part is the **subnet**; hosts in the same subnet reach each other directly, without a router.
- **MTU (Maximum Transmission Unit).** The largest packet a link carries without splitting it, usually 1500 bytes on Ethernet. Tunnels add headers, so their MTU is smaller.
- **UDP (User Datagram Protocol).** Connectionless transport: no handshake, no delivery guarantee. DNS, WireGuard and most streaming protocols use it.
- **ICMP (Internet Control Message Protocol).** The network's error and diagnostic channel: `ping`, "destination unreachable" and "fragmentation needed" are all ICMP.

Proxies, load balancers and service meshes sit at the application layer, in front of the programs. This manual stops where they begin; the manuals listed in About This Manual take over.

## Install the Tools

Most minimal and container images leave out the diagnostic tools. Install them before you need them, because a broken network cannot download them.

On Debian and Ubuntu, install the toolkit this manual uses:

```console
$ sudo apt install iproute2 iputils-ping traceroute mtr-tiny dnsutils tcpdump netcat-openbsd conntrack lsof
```

On RHEL, Rocky, Alma and Fedora, install the same toolkit:

```console
$ sudo dnf install iproute iputils traceroute mtr bind-utils tcpdump nmap-ncat conntrack-tools lsof
```

`tshark`, the command-line half of Wireshark, comes from the `tshark` package on Debian and Ubuntu and from `wireshark-cli` on the RHEL family.

## Addresses and Subnets

Every address question, from "are these two hosts on the same subnet?" to "what is the broadcast address?", reduces to subnet arithmetic. An IPv4 address is 32 bits written as four 8-bit numbers (octets). The prefix length says how many of those bits are the network.

### Subnetting Without a Calculator

All subnet math is powers of two. Find the octet where the mask ends, count how many mask bits fall inside that octet, and read the block size from this table:

| Mask Bits Inside the Octet | Prefixes | Block Size | Boundaries |
| --- | --- | --- | --- |
| 1 | /25, /17, /9 | 128 | .0, .128 |
| 2 | /26, /18, /10 | 64 | .0, .64, .128, .192 |
| 3 | /27, /19, /11 | 32 | .0, .32, .64, ... |
| 4 | /28, /20, /12 | 16 | .0, .16, .32, ... |
| 5 | /29, /21, /13 | 8 | .0, .8, .16, ... |
| 6 | /30, /22, /14 | 4 | .0, .4, .8, ... |
| 7 | /31, /23, /15 | 2 | .0, .2, .4, ... |
| 8 | /32, /24, /16 | 1 | every value |

The network address is the nearest boundary at or below the host. The broadcast address is one less than the next boundary.

**Worked /26.** Given `192.168.10.77/26`: the mask ends in the fourth octet with 2 bits inside it, so the block size is 64 and the boundaries are .0, .64, .128 and .192. The address .77 falls in the .64 block. Network `192.168.10.64`, broadcast `192.168.10.127`, usable hosts `.65` to `.126`.

**Worked /22.** Given `10.20.5.37/22`: the mask ends in the third octet with 6 bits inside it, so the block size is 4 in the third octet and the boundaries are 10.20.0.0, 10.20.4.0, 10.20.8.0 and so on. The third octet, 5, falls in the 4 block. Network `10.20.4.0/22`, range `10.20.4.0` to `10.20.7.255`, broadcast `10.20.7.255`, 1022 usable hosts.

Usable hosts per prefix is 2 to the power (32 minus prefix), minus 2 for the network and broadcast addresses:

| Prefix | Addresses | Usable Hosts |
| --- | --- | --- |
| /32 | 1 | 1 (a single-host route) |
| /31 | 2 | 2 (point-to-point links, RFC 3021) |
| /30 | 4 | 2 |
| /29 | 8 | 6 |
| /28 | 16 | 14 |
| /27 | 32 | 30 |
| /26 | 64 | 62 |
| /25 | 128 | 126 |
| /24 | 256 | 254 |
| /23 | 512 | 510 |
| /22 | 1024 | 1022 |
| /21 | 2048 | 2046 |
| /20 | 4096 | 4094 |
| /16 | 65536 | 65534 |

### Ranges to Recognize on Sight

Some ranges are reserved for special purposes. Recognizing them tells you at a glance whether an address is private, a fallback or a typo:

| Range | Defined In | Meaning |
| --- | --- | --- |
| 10.0.0.0/8 | RFC 1918 | Private |
| 172.16.0.0/12 | RFC 1918 | Private (172.16.0.0 to 172.31.255.255) |
| 192.168.0.0/16 | RFC 1918 | Private |
| 100.64.0.0/10 | RFC 6598 | Shared address space for carrier-grade NAT (100.64.0.0 to 100.127.255.255); mesh VPNs often use it for overlay addresses |
| 169.254.0.0/16 | RFC 3927 | Link-local; a host gave itself one of these because DHCP failed |
| 127.0.0.0/8 | RFC 1122 | Loopback |
| 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24 | RFC 5737 | Documentation only; never routed |

RFC 6598 reserves 100.64.0.0/10 for service providers running carrier-grade NAT (CGNAT), not as general private space. Overlay networks use it because it rarely collides with a site LAN, but a host whose internet provider also uses CGNAT can see the same range on both sides. Check for that overlap before you pick an overlay range.

### IPv6 in One Page

IPv6 addresses are 128 bits, written as eight groups of four hex digits, with one run of zero groups shortened to `::`. `2001:db8:0:0:0:0:0:1` and `2001:db8::1` are the same address. The arithmetic above still applies, but the habits differ:

- **A LAN is a /64.** RFC 4291 fixes the interface identifier at 64 bits for normal unicast addresses, so subnets are /64 and you do not count hosts. Hosts usually configure their own addresses from router advertisements (SLAAC, stateless address autoconfiguration) or get them from DHCPv6.
- **Every interface has a link-local address** in `fe80::/10`. It works only on that link, so commands that use it need the interface name as a zone, as in `fe80::1%eth0`.
- **Unique local addresses** (ULA, `fc00::/7`, in practice `fd00::/8`, RFC 4193) are the private-range equivalent.
- **`::1` is loopback**, and `2001:db8::/32` is the documentation range (RFC 3849).
- **There is no broadcast and no ARP.** Neighbor Discovery, carried in ICMPv6, finds neighbors and routers. Blocking all ICMPv6 breaks neighbor discovery and path MTU discovery, so allow it.
- **Routers never fragment IPv6 packets.** The sender learns the path MTU from ICMPv6 "Packet Too Big" messages; the minimum link MTU is 1280 bytes.

Every `ip` command in this manual takes `-6` to show the IPv6 side. List IPv6 addresses:

```console
$ ip -6 addr
```

List the IPv6 routing table:

```console
$ ip -6 route
```

Ping a link-local address, naming the interface it lives on:

```console
$ ping -6 -c 3 fe80::1%eth0
```

On macOS, use `ping6` for IPv6.

## Interfaces and Addresses

The interface is where a host meets the network. Read its state first: a link that is down or an address that is missing explains every failure above it.

`ip` changes take effect immediately and do not persist. A reboot restores whatever netplan, NetworkManager or systemd-networkd renders from their configuration, so make the same change there before you leave. See [the Linux and systemd manual](/docs/linux_systemd/) for the service side.

Print every interface, its state and its addresses, one line each:

```console
$ ip -br addr
```

Print link states only, with MAC addresses:

```console
$ ip -br link
```

Print full detail for one interface:

```console
$ ip addr show dev eth0
```

Print packet and error counters for one interface:

```console
$ ip -s link show eth0
```

Print the neighbor (ARP and Neighbor Discovery) cache, which shows whether the host has found the gateway's MAC address:

```console
$ ip neigh
```

A neighbor in state `FAILED` or `INCOMPLETE` means nothing answered on the link: a cabling, VLAN or switch problem, not a routing one.

Add an address to an interface:

```console
$ sudo ip addr add 10.0.0.5/24 dev eth0
```

Remove an address:

```console
$ sudo ip addr del 10.0.0.5/24 dev eth0
```

Bring an interface up:

```console
$ sudo ip link set eth0 up
```

:::caution
Taking down the interface you are connected through drops your session and every connection the host carries on it. Confirm you are on a console or a second path first.
:::

Take an interface down:

```console
$ sudo ip link set eth0 down
```

Change the MTU on an interface:

```console
$ sudo ip link set eth0 mtu 1400
```

Find out which tool owns the persistent configuration. On a NetworkManager host, list devices and their connections:

```console
$ nmcli device status
```

On a systemd-networkd host, list the links it manages:

```console
$ networkctl list
```

On Ubuntu, netplan writes the configuration for one of those two; its files live in `/etc/netplan/`.

On macOS and the BSDs there is no `ip`; read interfaces with `ifconfig`:

```console
$ ifconfig en0
```

## Routing

Once a host has an address, the routing table decides where each packet goes. The kernel picks the most specific matching route (the longest prefix); the default route, `0.0.0.0/0`, matches anything nothing else does.

Print the main routing table:

```console
$ ip route show
```

Print only the default route:

```console
$ ip route show default
```

Ask the kernel which route a destination takes, and from which source address. This is the most useful routing command, because it answers the question instead of making you read the table:

```console
$ ip route get 10.20.30.40
```

Ask the same question as if the packet arrived on another interface, which tests a forwarding decision on a router (forwarding must be enabled for the answer to mean anything):

```console
$ ip route get 10.20.30.40 from 10.0.0.5 iif eth1
```

Add a static route:

```console
$ sudo ip route add 10.20.0.0/16 via 10.0.0.1 dev eth0
```

Add a default route:

```console
$ sudo ip route add default via 10.0.0.1
```

Replace the default route in one step, without a moment where none exists:

```console
$ sudo ip route replace default via 10.0.0.2
```

Delete a route:

```console
$ sudo ip route del 10.20.0.0/16
```

### Policy Routing

A host with two uplinks sometimes needs different routes for different sources. Policy routing does that: **rules** pick a routing **table**, and each table holds its own routes. List the rules:

```console
$ ip rule show
```

Print one numbered table:

```console
$ ip route show table 100
```

Send traffic from one source network through its own table:

```console
$ sudo ip rule add from 10.0.2.0/24 lookup 100
```

Give that table its own default route:

```console
$ sudo ip route add default via 10.0.2.1 table 100
```

On macOS, print the routing table:

```console
$ netstat -rn
```

On macOS, ask which route a destination takes:

```console
$ route -n get 10.20.30.40
```

## Name Resolution

Most failures that users report as "the network is down" are name resolution. Work from the host's own resolver outward: what the local stub resolver thinks, then what a specific DNS server answers, then what applications get. This section covers the client side; [the CoreDNS manual](/docs/coredns/) covers running a DNS server.

On most systemd distributions, `/etc/resolv.conf` points programs at systemd-resolved, a local **stub resolver** on `127.0.0.53` that caches answers and forwards queries to the real servers for each interface. Print the resolver configuration per interface:

```console
$ resolvectl status
```

Resolve a name the way systemd-resolved does:

```console
$ resolvectl query portal.example.org
```

Flush the systemd-resolved cache:

```console
$ sudo resolvectl flush-caches
```

Ask a specific server directly. `dig` skips the local stub, its cache and the search domains, so this shows what that server answers:

```console
$ dig @10.0.0.53 portal.example.org
```

Print only the answer data:

```console
$ dig +short @10.0.0.53 portal.example.org
```

Follow the delegation from the root servers down, which shows where a public name breaks:

```console
$ dig +trace portal.example.org
```

Look up the PTR (reverse) record for an address:

```console
$ dig +short @10.0.0.53 -x 10.0.0.5
```

Resolve a name the way applications do, through the name service switch:

```console
$ getent hosts portal.example.org
```

The `hosts` line in `/etc/nsswitch.conf` sets the order applications try sources in. Read yours:

```console
$ grep '^hosts' /etc/nsswitch.conf
```

The `nss-resolve(8)` manual page gives this order for a systemd-resolved host; distributions vary:

```text
hosts: mymachines resolve [!UNAVAIL=return] files myhostname dns
```

`getent` follows that order, including `/etc/hosts`. `dig` and `host` ignore both and query a DNS server directly. When `dig` works and the application fails, suspect `/etc/hosts`, the nsswitch order or the stub resolver, not the DNS server.

:::note
The search and ndots trap: with `search corp.example.org` and `options ndots:5` in `/etc/resolv.conf`, a name with fewer than five dots is tried with each search suffix appended **first**. That multiplies lookups, sends internal names to upstream servers, and makes short names resolve to something unexpected. Kubernetes pods get `ndots:5` by default. A trailing dot (`portal.example.org.`) marks a name as complete and skips the search list.
:::

## The Connectivity Ladder

With addressing, routing and names understood, you can test a connection one layer at a time. Climb in order: ICMP to the gateway, ICMP to the target, the path, the port, then the protocol. The first rung that fails names the broken layer.

Ping the gateway with a fixed count:

```console
$ ping -c 4 10.0.0.1
```

Ping with a larger payload (1472 bytes of payload plus 28 bytes of IPv4 and ICMP headers fills a 1500-byte MTU):

```console
$ ping -c 4 -s 1472 10.0.0.1
```

Ping with the don't-fragment bit set, which probes the path MTU (on macOS, use `-D` instead of `-M do`):

```console
$ ping -c 3 -M do -s 1472 10.0.0.1
```

Trace the path, with loss per hop, in report mode over 100 cycles:

```console
$ mtr -rwbc 100 10.0.0.1
```

Trace the path once, numerically:

```console
$ traceroute -n 10.20.30.40
```

Many firewalls drop the UDP probes `traceroute` sends by default. Trace with TCP SYNs to a port the firewalls allow instead (on macOS, use `-P tcp` instead of `-T`):

```console
$ sudo traceroute -T -p 443 -n 10.20.30.40
```

Trace with ICMP echo instead of UDP:

```console
$ sudo traceroute -I -n 10.20.30.40
```

Test one TCP port:

```console
$ nc -zv 10.0.0.5 443
```

Test one UDP port. Only an ICMP "port unreachable" reply is conclusive; silence proves nothing, because UDP has no handshake. Services that never answer unauthenticated packets, such as WireGuard, stay silent even when reachable; for those, capture on the receiving side instead (see [Packet Capture](#packet-capture)):

```console
$ nc -zuv 10.0.0.5 53
```

:::note
`-z` (connect, send nothing, report) is an OpenBSD netcat option, and Debian, Ubuntu and macOS ship that netcat. The RHEL family ships Nmap's `ncat` as `nc`; current `ncat` accepts `-z`, but older builds do not. There, use `nc -v <host> <port> < /dev/null`.
:::

Listen on a scratch port to test reachability end to end (traditional netcat needs `nc -l -p 9000`):

```console
$ nc -l 9000
```

From the far side, connect to it:

```console
$ nc -zv 10.0.0.5 9000
```

Use `curl` as a protocol probe. `-v` prints the name resolution, the TCP connect, the TLS handshake and the headers as separate steps, so the first missing step names the broken layer:

```console
$ curl -v --connect-timeout 3 -o /dev/null https://portal.example.org/
```

Probe a service by IP while presenting the right name for TLS and virtual hosting:

```console
$ curl -v --resolve portal.example.org:443:10.0.0.5 https://portal.example.org/
```

Probe a plain HTTP health endpoint:

```console
$ curl -sv http://10.0.0.5:8080/healthz
```

## Sockets and Listeners

A **socket** is one end of a connection, identified by an address and a port. A service that accepts connections holds a **listening** socket. When a port test fails, the next question is whether anything listens there, and on which address.

List TCP listeners, numerically:

```console
$ ss -ltn
```

List TCP listeners with the owning process. Without `sudo`, `ss` shows only your own processes:

```console
$ sudo ss -ltnp
```

List UDP listeners:

```console
$ ss -lun
```

List connections to one host:

```console
$ ss -tn dst 10.0.0.5
```

List established connections on one port, in either direction:

```console
$ ss -tn state established '( dport = :443 or sport = :443 )'
```

Print socket totals by state, a one-line health check:

```console
$ ss -s
```

Find what holds a port with `lsof`, which is also the tool on macOS, where there is no `ss`:

```console
$ sudo lsof -nP -i :443
```

List every TCP listener with `lsof`:

```console
$ sudo lsof -nP -iTCP -sTCP:LISTEN
```

## Packet Capture

When the commands above disagree with what the application reports, look at the packets. A capture shows what crossed the interface, which settles arguments about which side is at fault.

Capturing needs root. Captures contain payloads, including credentials on unencrypted protocols; treat the files as sensitive and delete them when you are done.

List the interfaces `tcpdump` can capture on:

```console
$ sudo tcpdump -D
```

Capture traffic to or from one host (`-n` skips name lookups, `-i` picks the interface):

```console
$ sudo tcpdump -ni eth0 host 10.0.0.5
```

Capture one port:

```console
$ sudo tcpdump -ni eth0 port 53
```

Capture on every interface at once, with a compound filter:

```console
$ sudo tcpdump -ni any 'tcp port 443 and host 10.0.0.5'
```

Capture only connection attempts and resets, the fastest way to see refused traffic:

```console
$ sudo tcpdump -ni eth0 'tcp[tcpflags] & (tcp-syn|tcp-rst) != 0'
```

Write a bounded capture of 1000 packets to a file:

```console
$ sudo tcpdump -ni eth0 -c 1000 -w capture.pcap 'port 443'
```

Write to a file and print to the screen at the same time (tcpdump 4.99 and later):

```console
$ sudo tcpdump -ni eth0 -w capture.pcap --print port 443
```

Read a capture file back. Reading a file needs no special privileges:

```console
$ tcpdump -nr capture.pcap
```

Read with ASCII payloads, for plain-text protocols:

```console
$ tcpdump -nAr capture.pcap 'port 80'
```

Keep only the first 128 bytes of each packet when you need headers only (the default snapshot length, 262144 bytes, keeps whole packets):

```console
$ sudo tcpdump -ni eth0 -s 128 -w headers.pcap
```

The filter primitives worth memorizing:

| Filter | Matches |
| --- | --- |
| `host 10.0.0.5` | Either direction, to or from the host |
| `src 10.0.0.5`, `dst 10.0.0.5` | One direction |
| `net 10.0.0.0/24` | A whole prefix |
| `port 443`, `portrange 8000-8100` | A TCP or UDP port |
| `tcp`, `udp`, `icmp`, `icmp6`, `arp` | One protocol |
| `vlan` | 802.1Q tagged frames |
| `not port 22` | Everything except SSH, so the capture leaves out your own session |
| `and`, `or`, parentheses | Combine (quote the whole filter) |

`tshark` reads the same files and decodes protocols field by field. Extract every DNS question from a capture:

```console
$ tshark -r capture.pcap -Y 'dns.flags.response == 0' -T fields -e ip.src -e dns.qry.name
```

Summarize the TCP conversations in a capture:

```console
$ tshark -r capture.pcap -q -z conv,tcp
```

Capture live with `tshark`, using a capture filter and a packet limit:

```console
$ sudo tshark -i eth0 -f "udp port 53" -c 20
```

## Tunnels and Overlays

A tunnel wraps each packet inside another packet, so two hosts can share a private network across one they do not control. To the rest of this manual a tunnel is one more interface: it has addresses, routes point into it, and every command above works on it. Two facts matter at this level:

- **Tunnels shrink the MTU.** The outer headers take room. WireGuard adds 60 bytes over IPv4 and 80 over IPv6, so `wg-quick` subtracts 80 from the underlying route's MTU and gives a 1420-byte tunnel on a 1500-byte link. A tunnel MTU set too high produces the hangs in [Large Transfers Hang, Small Ones Work](#large-transfers-hang-small-ones-work).
- **A tunnel can be up with nothing passing.** The interface exists before the peers have agreed keys. Check the tunnel's own status before you blame the network under it.

Show every WireGuard interface, peer, last handshake and transfer counter:

```console
$ sudo wg show
```

[The WireGuard manual](/docs/wireguard/) owns key generation, configuration, `AllowedIPs` and its own failure modes. [The NetBird manual](/docs/netbird/) covers a managed mesh built on WireGuard.

## Firewalls

A firewall decides which packets the host accepts, forwards or sends. On Linux the kernel's packet filter is **netfilter**, and **nftables** (the `nft` command) is its current rule language. Three frontends write those rules: nftables directly, firewalld (the RHEL family default), and ufw (the Ubuntu default). Find out which one owns the host before you add rules, because a rule added behind a frontend's back disappears at its next reload.

firewalld uses nftables as its backend. ufw drives `iptables`, which on current Debian and Ubuntu is the `iptables-nft` variant that also writes nftables rules. `sudo iptables -V` prints `(nf_tables)` or `(legacy)`; on a legacy host, read `sudo iptables-save` as well. With that caveat, `nft list ruleset` shows the rules the kernel enforces on any of them.

This section covers reading and adjusting rules during triage. [The Linux Hardening manual](/docs/linux_hardening/) owns designing a default-deny host firewall.

Print the entire active ruleset:

```console
$ sudo nft list ruleset
```

Print one table:

```console
$ sudo nft list table inet filter
```

Append an accept rule for a TCP port (take the table and chain names from the ruleset listing):

```console
$ sudo nft add rule inet filter input tcp dport 443 accept
```

List a chain with rule handles, which you need to delete a rule:

```console
$ sudo nft -a list chain inet filter input
```

Delete one rule by its handle:

```console
$ sudo nft delete rule inet filter input handle 42
```

On Debian and Ubuntu, `nftables.service` loads `/etc/nftables.conf` at boot (on the RHEL family, `/etc/sysconfig/nftables.conf`). Save the running ruleset as the boot configuration on Debian or Ubuntu:

```console
$ sudo sh -c 'nft list ruleset > /etc/nftables.conf'
```

Then put `flush ruleset` as the first line of that file, so loading it replaces the running rules instead of adding a duplicate set.

:::caution
`nft flush ruleset` deletes every rule in every table. On a host whose input policy lives in those rules, it either opens the host completely or, if a drop-policy chain is loaded again before your allow rule, cuts off your own session.
:::

### firewalld

firewalld groups rules into zones and assigns interfaces to zones. Each change applies to the running configuration only, until you persist it. Check that it is running:

```console
$ sudo firewall-cmd --state
```

Show which zones are active on which interfaces:

```console
$ sudo firewall-cmd --get-active-zones
```

Show everything the default zone allows:

```console
$ sudo firewall-cmd --list-all
```

Allow a named service in the running configuration:

```console
$ sudo firewall-cmd --add-service=https
```

Allow a bare port in the running configuration:

```console
$ sudo firewall-cmd --add-port=51820/udp
```

Persist the running configuration:

```console
$ sudo firewall-cmd --runtime-to-permanent
```

Reload from the permanent configuration, which discards runtime-only changes:

```console
$ sudo firewall-cmd --reload
```

### ufw

ufw keeps a short list of allow and deny rules and renders them into the kernel. Show its state and rules:

```console
$ sudo ufw status verbose
```

Allow a port:

```console
$ sudo ufw allow 443/tcp
```

Allow a port from one source network only:

```console
$ sudo ufw allow from 10.0.0.0/24 to any port 22 proto tcp
```

Delete a rule by repeating it after `delete`:

```console
$ sudo ufw delete allow 443/tcp
```

:::caution
`ufw enable` applies the default inbound deny immediately. Add your SSH allow rule first, or you lock yourself out.
:::

Enable ufw:

```console
$ sudo ufw enable
```

## NAT and Conntrack

Firewalls that track state, and every NAT, depend on **connection tracking** (conntrack): a kernel table with one entry per flow, which records the original and translated addresses so replies match the right connection. When that table is wrong or full, traffic fails in ways no interface counter shows. The `conntrack` command comes from the conntrack-tools package.

List tracked connections for one service:

```console
$ sudo conntrack -L -p tcp --dport 443
```

Print conntrack statistics, including drops and insert failures:

```console
$ sudo conntrack -S
```

Compare the table's fill level to its limit:

```console
$ sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
```

Find the NAT rules in the ruleset (`masquerade` rewrites the source to the outgoing interface's address):

```console
$ sudo nft list ruleset | grep -B 2 -A 6 masquerade
```

### Detecting Carrier-Grade NAT

Inbound connections to a host fail when the internet provider puts it behind its own NAT, because the router's outside address is not the address the internet sees. If the address on your router's WAN interface differs from the address a remote echo service reports, a carrier NAT sits between them. On a trace, a hop beyond your gateway inside 100.64.0.0/10 gives it away.

Trace outward and read the early hops:

```console
$ traceroute -n <external-host>
```

Ask a remote echo service which address it sees:

```console
$ curl -s https://<address-echo-service>/
```

## When It Breaks

Each entry starts from the symptom. For a structured approach to incidents that span many services, see [the Platform Triage manual](/docs/platform_triage/).

### Link Up but No Connectivity

Climb the ladder in order; the first failing rung names the layer.

Check the link state:

```console
$ ip -br link
```

Check that an address is present. A 169.254.x.x address means DHCP failed:

```console
$ ip -br addr
```

Check which route the kernel chooses for the target:

```console
$ ip route get 10.20.30.40
```

Check that the gateway answers:

```console
$ ping -c 3 10.0.0.1
```

If the gateway does not answer, read `ip neigh`: a `FAILED` entry for the gateway points to the link, VLAN or switch. If the gateway answers and the target does not, the problem is beyond the gateway; trace it. If the target answers by address, test the name next; see [Works by IP, Fails by Name](#works-by-ip-fails-by-name).

### Works by IP, Fails by Name

Symptom: `curl http://10.0.0.5/` works and `curl http://portal.example.org/` fails with a resolve error.

Compare what the stub resolver returns:

```console
$ resolvectl query portal.example.org
```

With what the configured server returns:

```console
$ dig +short @10.0.0.53 portal.example.org
```

If the direct query works and the stub fails, the fault is local: check where the `/etc/resolv.conf` symlink points, the search and ndots settings, and the nsswitch `hosts` order, then flush:

```console
$ sudo resolvectl flush-caches
```

If the direct query fails too, the fault is the DNS server or its upstream; continue in [the CoreDNS manual](/docs/coredns/).

### Port Open Locally but Unreachable Remotely

Symptom: the service answers on the host itself and times out from everywhere else.

Read the listen address:

```console
$ ss -ltn
```

A listener on `127.0.0.1:<port>` serves only the host itself; rebind the service to `0.0.0.0` or the service address. If it listens on `0.0.0.0` and remote tests time out, a firewall is dropping the traffic. Look for drop rules:

```console
$ sudo nft list ruleset | grep -B 4 drop
```

Then add an accept rule for the port, as shown in [Firewalls](#firewalls). A remote test that gets "connection refused" instead of a timeout means the packet reached the host and nothing listens on that address and port.

### Large Transfers Hang, Small Ones Work

Symptom: ping works, the SSH banner appears and small requests succeed, but bulk transfers or TLS handshakes hang. A link in the path has a smaller MTU, and a firewall filters the ICMP "fragmentation needed" messages that would tell the sender. This is an MTU black hole.

Sweep downward with don't-fragment pings until one passes (1472, then 1452, 1392, 1252):

```console
$ ping -c 3 -M do -s 1472 10.20.30.40
```

The largest passing payload plus 28 is the path MTU over IPv4. On a plain interface, set the MTU to that value. A tunnel's MTU must leave room for its own headers, so subtract the tunnel's overhead from the underlying path MTU. For example, if 1432 is the largest passing payload, the path MTU is 1460; WireGuard's worst-case overhead is 80 bytes, so the tunnel MTU is 1380. [The WireGuard manual](/docs/wireguard/#mtu) gives the WireGuard specifics. Set the tunnel MTU:

```console
$ sudo ip link set dev wg0 mtu 1380
```

Or, on a host that forwards traffic, clamp the TCP maximum segment size to the route MTU, so connections through it never send oversized packets:

```console
$ sudo nft add rule inet filter forward tcp flags syn tcp option maxseg size set rt mtu
```

### Replies Leave by the Wrong Interface

Symptom: on a host with two or more interfaces, pings may work while TCP connections stall or reset, and captures show requests arriving on one interface and replies leaving another. This is asymmetric routing, and the kernel's reverse path filter (`rp_filter`) silently drops the half that arrives on the "wrong" interface.

See which interface the replies use:

```console
$ sudo tcpdump -ni any host 10.0.0.5
```

Check the reverse path filter mode (1 is strict, 2 is loose):

```console
$ sysctl net.ipv4.conf.all.rp_filter
```

Switch to loose mode while you fix the routes. The kernel uses the higher of the `all` and per-interface values, so this loosens every interface. The lasting fix is symmetric routes or [policy routing](#policy-routing):

```console
$ sudo sysctl -w net.ipv4.conf.all.rp_filter=2
```

### Tunnel Up, Nothing Passes

Symptom: the tunnel interface exists and has an address, and traffic into it goes nowhere.

Check the handshake age for each peer:

```console
$ sudo wg show wg0 latest-handshakes
```

No handshake, or one older than about three minutes while you send traffic, points at keys, the endpoint or blocked UDP. A fresh handshake with no traffic points at `AllowedIPs` or a missing route. [The WireGuard manual's When It Breaks section](/docs/wireguard/#when-it-breaks) tells these apart.

### New Connections Fail Under Load

Symptom: new connections fail intermittently under load, established ones keep working, and the kernel logs `nf_conntrack: table full, dropping packet`.

Confirm from the kernel log:

```console
$ sudo dmesg | grep conntrack
```

Compare the count to the limit:

```console
$ sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
```

Raise the limit, then persist the setting in a file under `/etc/sysctl.d/`:

```console
$ sudo sysctl -w net.netfilter.nf_conntrack_max=262144
```

## Quick Reference

The commands you come back for, grouped by the question they answer.

| Question | Command |
| --- | --- |
| Which interfaces are up, with which addresses? | `ip -br addr` |
| Did the host find the gateway's MAC address? | `ip neigh` |
| Which route and source address does a destination use? | `ip route get <address>` |
| What is the default route? | `ip route show default` |
| What does the stub resolver return? | `resolvectl query <name>` |
| What does one DNS server return? | `dig +short @<server> <name>` |
| What do applications get? | `getent hosts <name>` |
| Does the target answer? | `ping -c 4 <address>` |
| What is the path MTU? | `ping -c 3 -M do -s 1472 <address>` (macOS: `-D`) |
| Where along the path is loss? | `mtr -rwbc 100 <address>` |
| Is a TCP port open? | `nc -zv <address> <port>` |
| Which layer does an HTTPS request fail at? | `curl -v --connect-timeout 3 -o /dev/null <url>` |
| What listens, and which process owns it? | `sudo ss -ltnp` |
| What crosses the wire? | `sudo tcpdump -ni <interface> host <address>` |
| What does the firewall enforce? | `sudo nft list ruleset` |
| Is the conntrack table full? | `sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max` |
| Is the WireGuard peer alive? | `sudo wg show <interface> latest-handshakes` |

Subnet sizes to remember:

| Prefix | Usable Hosts | Typical Use |
| --- | --- | --- |
| /32 | 1 | One host, a route to a single address |
| /31 | 2 | Point-to-point link |
| /30 | 2 | Point-to-point link on older gear |
| /24 | 254 | A LAN or VLAN |
| /22 | 1022 | A large LAN or a Kubernetes node range |
| /16 | 65534 | A site or a cluster pod range |
| IPv6 /64 | Not counted | Every IPv6 LAN |

## Sources

- [ip(8)](https://man7.org/linux/man-pages/man8/ip.8.html) and the linked ip-address, ip-link, ip-route, ip-rule and ip-neighbour pages: every `ip` command and option.
- [ss(8)](https://man7.org/linux/man-pages/man8/ss.8.html): `ss` options and the state and port filter syntax.
- [iproute2 release archive](https://mirrors.edge.kernel.org/pub/linux/utils/net/iproute2/): iproute2 7.3.0 release date.
- [tcpdump(1)](https://www.tcpdump.org/manpages/tcpdump.1.html) and [pcap-filter(7)](https://www.tcpdump.org/manpages/pcap-filter.7.html): capture options, `--print`, the default snapshot length and filter primitives; the [tcpdump home page](https://www.tcpdump.org/) lists the current release.
- [tshark(1)](https://www.wireshark.org/docs/man-pages/tshark.html): read filters, field extraction and conversation statistics.
- [nftables wiki](https://wiki.nftables.org/) and the [nftables downloads page](https://www.netfilter.org/projects/nftables/downloads.html): rule syntax, MSS clamping and the 1.1.7 release.
- [conntrack-tools](https://conntrack-tools.netfilter.org/): the `conntrack` command.
- [firewalld documentation](https://firewalld.org/documentation/) and [ufw(8)](https://manpages.ubuntu.com/manpages/noble/en/man8/ufw.8.html): frontend commands.
- [resolvectl(1)](https://www.freedesktop.org/software/systemd/man/latest/resolvectl.html) and [nss-resolve(8)](https://www.freedesktop.org/software/systemd/man/latest/nss-resolve.html): the stub resolver and the nsswitch order.
- [dig (BIND 9 manual pages)](https://bind9.readthedocs.io/en/latest/manpages.html): `dig` options.
- [traceroute(8)](https://man7.org/linux/man-pages/man8/traceroute.8.html) and [mtr](https://github.com/traviscross/mtr): path tracing options.
- [wg(8) and the WireGuard quick start](https://www.wireguard.com/quickstart/): `wg show`.
- [RFC 1918](https://www.rfc-editor.org/rfc/rfc1918.html): private IPv4 ranges.
- [RFC 6598](https://www.rfc-editor.org/rfc/rfc6598.html): shared address space for carrier-grade NAT and its intended use.
- [RFC 5737](https://www.rfc-editor.org/rfc/rfc5737.html) and [RFC 3849](https://www.rfc-editor.org/rfc/rfc3849.html): IPv4 and IPv6 documentation ranges.
- [RFC 4291](https://www.rfc-editor.org/rfc/rfc4291.html): IPv6 addressing architecture, link-local addresses and 64-bit interface identifiers.
- [RFC 4193](https://www.rfc-editor.org/rfc/rfc4193.html): IPv6 unique local addresses.
- [RFC 8200](https://www.rfc-editor.org/rfc/rfc8200.html): IPv6 minimum MTU and no fragmentation by routers.
- [RFC 3021](https://www.rfc-editor.org/rfc/rfc3021.html) and [RFC 3927](https://www.rfc-editor.org/rfc/rfc3927.html): /31 point-to-point links and IPv4 link-local addresses.
