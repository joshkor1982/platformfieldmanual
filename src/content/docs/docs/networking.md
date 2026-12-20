---
title: "Networking Field Manual"
description: "How a packet leaves a Linux host and why it fails: addressing, subnets, routing, DNS, the connectivity ladder, sockets, packet capture, firewalls and NAT."
sidebar:
  label: "Networking"
  order: 24
---

Download the [Networking PDF](/field-manuals/networking.pdf) for offline use, the [EPUB](/field-manuals/epub/networking.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#networking-field-manual).

## About This Manual

This is the first manual of the networking shelf. It starts from zero: what an address, a subnet, a route, a port and a name are, the Linux commands that show and change each one, and how to find the broken layer when a connection fails. It covers IPv4 and IPv6 addressing, interfaces, routing, client-side DNS, reachability tests, sockets, packet capture, firewalls and NAT on one Linux host. You need a Linux shell and `sudo`; [the Shell and Coreutils manual](/docs/shell_coreutils/) covers the shell. Other manuals go deeper: [CoreDNS](/docs/coredns/) for running a DNS server, [WireGuard](/docs/wireguard/) and [NetBird](/docs/netbird/) for VPNs and mesh networks, [nginx](/docs/nginx/), [HAProxy](/docs/haproxy/) and [Traefik](/docs/traefik/) for proxies, [Cilium](/docs/cilium/) for Kubernetes networking, [Network Switches](/docs/network_switches/) for VLANs and switch ports, [SSH](/docs/ssh/) for remote access, and [Linux Hardening](/docs/linux_hardening/) for designing a host firewall.

If a connection fails right now, start at [Failure Modes and Fixes](#failure-modes-and-fixes), or run the tests in [Test a Connection Layer by Layer](#test-a-connection-layer-by-layer). For subnet math, go to [Subnetting Without a Calculator](#subnetting-without-a-calculator). The commands were checked against the man7.org manual pages, the nftables wiki, the tcpdump manual and the cited RFCs on 2026-12-09. The upstream releases on that date were **iproute2 7.3.0** (2026-10-21), **nftables 1.1.7** (2026-09-01) and **tcpdump 4.99.7** (2026-09-21). Distributions ship older builds, and every command here works on the versions in current Debian, Ubuntu and RHEL releases. Where macOS or the BSDs differ, the manual says so. Examples use private address ranges and `example.org` names.

## Path of a Request Through the Network Stack

A network moves a packet from one program to another. Each step of that trip has a name, a Linux command that shows it, and a way to fail. This section introduces the steps in the order a packet meets them. The rest of the manual takes them one at a time.

Follow one request. A laptop has the address `10.0.0.5` on the subnet `10.0.0.0/24`. You run `curl https://portal.example.org/` on it:

1. **Name resolution.** `curl` asks the resolver for the address of `portal.example.org`. DNS (the Domain Name System) answers `10.20.30.40`.
2. **Route lookup.** The kernel checks its routing table. `10.20.30.40` is not on the laptop's own subnet, so the packet goes to the **default gateway**, the router at `10.0.0.1`.
3. **Neighbor lookup.** To send a **frame** (one packet wrapped for the local link) to the gateway, the kernel needs the gateway's hardware address, the MAC (Media Access Control) address. ARP (Address Resolution Protocol) on IPv4, or Neighbor Discovery on IPv6, asks "who has 10.0.0.1?" and caches the answer.
4. **Transport.** TCP (Transmission Control Protocol) opens a connection to **port** 443 on `10.20.30.40` with a three-step handshake: SYN, SYN-ACK, ACK. The port number picks which program on the server receives the data.
5. **Filtering and translation.** Firewalls along the path accept or drop the packet. A NAT (Network Address Translation) device may rewrite the laptop's private source address to a public one, and remember the mapping so replies return to the laptop.
6. **Application.** TLS (Transport Layer Security) encrypts the session, and HTTP carries the request. See [the TLS Certificates manual](/docs/tls_certificates/) for the certificate side.

The figure shows the same trip, with each numbered step at the place where it happens.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/networking-light.svg" alt="One request, curl https://portal.example.org/, in three lanes. The LAN 10.0.0.0/24 holds the laptop at 10.0.0.5, a DNS resolver the laptop learned from DHCP, and the default gateway at 10.0.0.1. The subnet edge holds a firewall and NAT. The remote network holds the server portal.example.org at 10.20.30.40. 1: the laptop asks the DNS resolver on port 53 for the name and gets 10.20.30.40. 2: the kernel's route lookup finds that address is not on the local subnet, so the packet goes to the gateway. 3: ARP finds the gateway's MAC address, and the laptop sends it the packet in a frame. 4: TCP opens a connection to port 443 on the server through the gateway. 5: where the packet leaves the subnet, a firewall accepts or drops it and NAT may rewrite the private source address, remembering the mapping so replies return to the laptop. 6: TLS, then HTTP, run inside the TCP connection." width="760" height="387" loading="lazy" />
  <img class="fig-d" src="/diagrams/networking-dark.svg" alt="" aria-hidden="true" width="760" height="387" loading="lazy" />
  <figcaption>The DNS question goes to a resolver on the LAN, but the request itself leaves the subnet only through the gateway. Every step that can fail sits at one place on this path, which is why troubleshooting walks it in order.</figcaption>
</figure>

Each step belongs to a layer. To troubleshoot, you find the first layer that fails:

| Layer | What It Carries | Identifier | Linux Command That Shows It |
| --- | --- | --- | --- |
| Link | Frames between neighbors on one segment | MAC address, interface | `ip link`, `ip neigh` |
| Network | Packets between any two hosts | IP address, prefix | `ip addr`, `ip route` |
| Transport | Byte streams (TCP) or datagrams (UDP) between programs | Port | `ss` |
| Application | Requests and responses | Name, URL | `dig`, `curl` |

These terms appear in every section:

- **Prefix and CIDR notation.** `10.0.0.5/24` means "address 10.0.0.5, and the first 24 bits name the network." CIDR (Classless Inter-Domain Routing) is the name for this slash notation. The network part is the **subnet**. Hosts in the same subnet reach each other directly, without a router.
- **DHCP (Dynamic Host Configuration Protocol).** The service that gives a host its address, gateway and DNS servers when it joins a network.
- **VLAN (virtual LAN).** A separate network carried on shared switches. Two ports in different VLANs cannot reach each other without a router. [The Network Switches manual](/docs/network_switches/) covers VLANs.
- **MTU (Maximum Transmission Unit).** The largest packet a link carries without splitting it, usually 1500 bytes on Ethernet. Tunnels add headers, so their MTU is smaller.
- **UDP (User Datagram Protocol).** Transport without a connection: no handshake and no delivery guarantee. DNS, WireGuard and most streaming protocols use it.
- **ICMP (Internet Control Message Protocol).** The network's error and diagnostic messages. `ping`, "destination unreachable" and "fragmentation needed" are all ICMP.

Proxies, load balancers and service meshes sit in front of the programs. Some relay transport connections, such as a TCP proxy; others read the application protocol, such as an HTTP load balancer. This manual covers the host and network checks underneath them, and the manuals listed in About This Manual continue from there.

## Install the Tools

Most minimal and container images leave out the diagnostic tools. Install them before you need them, because a host with a broken network cannot download them.

On Debian and Ubuntu, install the tools this manual uses:

```console
$ sudo apt install iproute2 iputils-ping traceroute mtr-tiny dnsutils tcpdump netcat-openbsd conntrack lsof
```

On RHEL, Rocky, Alma and Fedora, install the same tools:

```console
$ sudo dnf install iproute iputils traceroute mtr bind-utils tcpdump nmap-ncat conntrack-tools lsof
```

`tshark`, the command-line version of Wireshark, comes from the `tshark` package on Debian and Ubuntu and from `wireshark-cli` on the RHEL family. The `wg` command for WireGuard comes from the `wireguard-tools` package.

## Addresses and Subnets

Before you can read a route or a firewall rule, you need to know which addresses belong together. Every address question, from "are these two hosts on the same subnet?" to "what is the broadcast address?", is subnet arithmetic. An IPv4 address is 32 bits, written as four 8-bit numbers called octets. The prefix length says how many of those bits are the network.

### Subnetting Without a Calculator

All subnet math uses powers of two. Find the octet where the mask ends, count how many mask bits fall inside that octet, and read the block size from this table. For example, a /26 is 24 bits for the first three octets plus 2 bits inside the fourth octet.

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

The number of usable hosts is 2 to the power (32 minus prefix), minus 2 for the network and broadcast addresses:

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

### Reserved Ranges to Recognize

Some ranges are reserved for special purposes. When you know them, you can tell quickly whether an address is private, a fallback or a typo:

| Range | Defined In | Meaning |
| --- | --- | --- |
| 10.0.0.0/8 | RFC 1918 | Private |
| 172.16.0.0/12 | RFC 1918 | Private (172.16.0.0 to 172.31.255.255) |
| 192.168.0.0/16 | RFC 1918 | Private |
| 100.64.0.0/10 | RFC 6598 | Shared address space for carrier-grade NAT (100.64.0.0 to 100.127.255.255); mesh VPNs often use it for overlay addresses |
| 169.254.0.0/16 | RFC 3927 | Link-local; a host gave itself one of these because DHCP failed |
| 127.0.0.0/8 | RFC 1122 | Loopback |
| 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24 | RFC 5737 | Documentation only; never routed |

RFC 6598 reserves 100.64.0.0/10 for internet providers that run carrier-grade NAT (CGNAT), a NAT inside the provider's network. It is not general private space. Overlay networks (private networks built on top of another network, such as a mesh VPN) use it because it rarely collides with a site LAN. A host whose internet provider also uses CGNAT can see the same range on both sides, so check for that overlap before you pick an overlay range.

### IPv6 in One Page

IPv6 addresses are 128 bits, written as eight groups of four hexadecimal digits. One run of zero groups can be shortened to `::`, so `2001:db8:0:0:0:0:0:1` and `2001:db8::1` are the same address. The subnet arithmetic above still applies, but these points differ:

- **A LAN is a /64.** RFC 4291 fixes the interface identifier at 64 bits for normal unicast addresses, so subnets are /64 and you do not count hosts. Hosts usually configure their own addresses from router advertisements (SLAAC, stateless address autoconfiguration) or get them from DHCPv6.
- **Every interface has a link-local address** in `fe80::/10`. It works only on that link, so commands that use it need the interface name as a zone, as in `fe80::1%eth0`.
- **Unique local addresses** (ULA, `fc00::/7`, in practice `fd00::/8`, RFC 4193) are the IPv6 equivalent of the private ranges.
- **`::1` is loopback**, and `2001:db8::/32` is the documentation range (RFC 3849).
- **There is no broadcast and no ARP.** Neighbor Discovery, carried in ICMPv6, finds neighbors and routers. If you block all ICMPv6, neighbor discovery and path MTU discovery stop working, so allow it.
- **Routers never fragment IPv6 packets.** The sender learns the path MTU from ICMPv6 "Packet Too Big" messages. The minimum link MTU is 1280 bytes.

Every `ip` command in this manual takes `-6` to show the IPv6 side. List IPv6 addresses:

```console
$ ip -6 addr
```

List the IPv6 routing table:

```console
$ ip -6 route
```

Ping a link-local address, and name the interface it is on:

```console
$ ping -6 -c 3 fe80::1%eth0
```

On macOS, use `ping6` for IPv6.

## Interfaces and Addresses

With the addressing rules in place, look at where the host meets the network: the interface. Read its state first. A link that is down or an address that is missing explains every failure above it.

Print every interface, its state and its addresses, one line each:

```console
$ ip -br addr
```

The output has three columns: the interface name, its state and its addresses. A typical host looks like this:

```text
lo               UNKNOWN        127.0.0.1/8 ::1/128
eth0             UP             10.0.0.5/24 fe80::5054:ff:fe12:3456/64
eth1             DOWN
```

`UP` means the interface is enabled and has a link. `DOWN` means it is disabled, or it has no cable or switch port behind it. `UNKNOWN` is normal for loopback and for many tunnel interfaces, which do not report a state.

Print link states only, with MAC addresses:

```console
$ ip -br link
```

Print full detail for one interface. `NO-CARRIER` in the flags means the cable, the switch port or the far end is the problem:

```console
$ ip addr show dev eth0
```

Print packet and error counters for one interface:

```console
$ ip -s link show eth0
```

Print the counters with a second `-s` to split errors into their kinds, such as CRC (checksum) errors, frame errors and missed packets. Errors that keep rising point at the cable, the port or the network card:

```console
$ ip -s -s link show eth0
```

Print only the IPv4 addresses, one line per interface. On a host with containers, the IPv6 and virtual interface lines can hide the one you want:

```console
$ ip -br -4 addr
```

Watch link and address changes as they happen, for example while you plug in a cable or restart a network service. Press Ctrl+C to stop:

```console
$ ip monitor link address
```

Print the neighbor cache, the ARP and Neighbor Discovery answers. It shows whether the host found the gateway's MAC address:

```console
$ ip neigh
```

`REACHABLE` means the neighbor answered recently. `STALE` means it answered earlier, and the kernel checks it again the next time it sends to it. `FAILED` or `INCOMPLETE` means nothing answered on the link. That is a cabling, VLAN or switch problem, not a routing problem.

Print the neighbor cache for one interface only:

```console
$ ip neigh show dev eth0
```

When you replace a device and give the new one the old address, the cache can hold the old MAC address for a short time. Delete one entry, and the kernel asks again on the next packet:

```console
$ sudo ip neigh del 10.0.0.50 dev eth0
```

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

On macOS and the BSDs there is no `ip`. Read interfaces with `ifconfig`:

```console
$ ifconfig en0
```

### Check the Physical Link With `ethtool`

`ip` reports whether a link is up, but not how well it works. `ethtool` asks the network card's driver what it negotiated with the switch: the speed, the duplex mode, and whether it detects a link at all. It comes from the `ethtool` package. Print the link settings:

```console
$ ethtool eth0
```

Read `Speed`, `Duplex` and `Link detected`. A gigabit port that reports `100Mb/s` or `10Mb/s` usually has a damaged cable, a cable with a broken pair, or a bad port, because the card falls back to a slower speed that needs fewer wire pairs. Replace the cable before you look further.

Print the card's own counters. The names depend on the driver, so look for counters with `err`, `drop`, `crc` or `miss` in their names that keep rising:

```console
$ sudo ethtool -S eth0
```

Print the driver name and firmware version, which you need for a bug report or a driver search:

```console
$ ethtool -i eth0
```

Read the kernel's messages about the interface, such as link up and down events and driver errors:

```console
$ sudo dmesg | grep -i eth0
```

### Check a Wi-Fi Link

A Wi-Fi interface can be up with an address and still drop packets, because of a weak signal or power saving. `iw` shows the radio side, and it comes from the `iw` package. List the wireless interfaces:

```console
$ iw dev
```

Show the network the interface is connected to, the signal strength and the bit rate. The signal is in dBm, a negative number, and values closer to 0 are stronger. Compare it with a spot where the link works. `Not connected.` means the interface has not joined a network:

```console
$ iw dev wlan0 link
```

List the networks in range with their signal strengths. A scan needs root:

```console
$ sudo iw dev wlan0 scan | grep -E 'SSID|signal'
```

Small boards often turn on Wi-Fi power saving by default, which adds delay and can make an SSH session or a stream stall. Check the setting:

```console
$ iw dev wlan0 get power_save
```

Turn power saving off until the next reboot. To keep it off, set it in the network manager's configuration or in a small systemd unit that runs this command at boot:

```console
$ sudo iw dev wlan0 set power_save off
```

A radio can be switched off in software. `rfkill` lists every radio and whether a soft block (set by software) or a hard block (a switch) holds it. Some distributions keep Wi-Fi soft blocked until you set the country, because the country decides which channels are legal:

```console
$ rfkill list
```

Remove a soft block from Wi-Fi:

```console
$ sudo rfkill unblock wifi
```

Print the regulatory country the radio uses:

```console
$ iw reg get
```

On a NetworkManager host, list the networks in range:

```console
$ nmcli device wifi list
```

Join a network with NetworkManager. `--ask` prompts for the password, so it stays out of your shell history:

```console
$ sudo nmcli device wifi connect '<ssid>' --ask
```

### Read and Set Addresses on macOS

macOS names interfaces `en0`, `en1` and so on, and a USB network adapter gets a new number such as `en7`. The settings app and `networksetup` use service names such as `Wi-Fi` or `USB 10/100/1000 LAN` instead. List every interface name:

```console
$ ifconfig -l
```

Map each hardware port (the service name) to its device name:

```console
$ networksetup -listallhardwareports
```

Print the link status, addresses and negotiated speed of one interface:

```console
$ ifconfig en7 | grep -E 'status|inet|media'
```

Print the IPv4 address of one interface:

```console
$ ipconfig getifaddr en0
```

Print the router that DHCP gave the interface:

```console
$ ipconfig getoption en0 router
```

Print the DHCP lease details, including the server, the router and the lease time:

```console
$ ipconfig getsummary en0
```

Print a service's address, subnet mask and router as the settings app sees them:

```console
$ networksetup -getinfo "Wi-Fi"
```

Give an adapter a fixed address, for example on a direct cable to a device that has a fixed address of its own. The arguments are the service name, the address, the subnet mask and the router. The setting survives a reboot:

```console
$ sudo networksetup -setmanual "USB 10/100/1000 LAN" 198.51.100.10 255.255.255.0 198.51.100.1
```

Return the adapter to DHCP:

```console
$ sudo networksetup -setdhcp "USB 10/100/1000 LAN"
```

Set an address for the current session only, without touching the saved settings:

```console
$ sudo ipconfig set en7 MANUAL 198.51.100.10 255.255.255.0
```

Ask for a new DHCP lease on one interface:

```console
$ sudo ipconfig set en7 DHCP
```

### Make a Change Survive a Reboot

`ip` changes take effect immediately and are lost at reboot. At boot, the host's network manager rebuilds the interfaces from its own configuration: netplan, NetworkManager or systemd-networkd. After a test with `ip` works, make the same change in that configuration. See [the Linux and systemd manual](/docs/linux_systemd/) for the service side.

First find out which tool owns the configuration. On a NetworkManager host, list devices and their connections:

```console
$ nmcli device status
```

On a systemd-networkd host, list the links it manages:

```console
$ networkctl list
```

On Ubuntu, netplan writes the configuration for one of those two. Its files are in `/etc/netplan/`.

A netplan mistake on a remote machine can cut off the session you would use to fix it. Check the files for errors first, without applying anything to the interfaces:

```console
$ sudo netplan generate
```

Apply the change on trial. `netplan try` applies it and waits for you to press Enter; if you do not, because the change cut you off, it rolls back to the previous configuration after 120 seconds:

```console
$ sudo netplan try
```

Apply the change for good, once you know it works:

```console
$ sudo netplan apply
```

On a NetworkManager host, list the saved connections and the device each one uses:

```console
$ nmcli connection show
```

Give a saved connection a fixed address, gateway and DNS server. The change is saved, and takes effect when the connection is next activated:

```console
$ sudo nmcli connection modify <connection-name> ipv4.method manual ipv4.addresses 10.0.0.5/24 ipv4.gateway 10.0.0.1 ipv4.dns 10.0.0.53
```

Activate the connection again to apply the change:

```console
$ sudo nmcli connection up <connection-name>
```

## Routing

Once a host has an address, the routing table decides where each packet goes. The kernel picks the most specific matching route, the one with the longest prefix. For example, with a route for `10.20.0.0/16` via one router and a route for `10.20.30.0/24` via another, a packet to `10.20.30.40` uses the /24. The default route, `0.0.0.0/0`, matches every destination that no other route matches.

Print the main routing table:

```console
$ ip route show
```

Print only the default route:

```console
$ ip route show default
```

Ask the kernel which route a destination takes, and from which source address. Use this command first, because it gives the answer instead of making you read the table:

```console
$ ip route get 10.20.30.40
```

The answer names the next router (`via`), the outgoing interface (`dev`) and the source address (`src`):

```text
10.20.30.40 via 10.0.0.1 dev eth0 src 10.0.0.5 uid 1000
    cache
```

Ask the same question for a packet that arrives on another interface. This tests a forwarding decision on a router, and the answer means something only when forwarding is enabled:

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

Replace the default route in one step, so there is no moment without one:

```console
$ sudo ip route replace default via 10.0.0.2
```

Delete a route:

```console
$ sudo ip route del 10.20.0.0/16
```

Send a subnet straight out of an interface, with no router. Use this on a direct cable or an isolated switch, where the far hosts are neighbors on the link:

```console
$ sudo ip route add 198.51.100.0/24 dev eth1
```

Print the routes of every table, including the `local` table that holds the host's own addresses and the tables that policy routing uses:

```console
$ ip route show table all
```

Routes added with `ip` are lost at reboot, like addresses. Put them in the network manager's configuration as described in [Make a Change Survive a Reboot](#make-a-change-survive-a-reboot).

On macOS, print the routing table:

```console
$ netstat -rn
```

On macOS, ask which route a destination takes:

```console
$ route -n get 10.20.30.40
```

On macOS, print the default route, with the gateway and the interface it uses:

```console
$ route -n get default
```

On macOS, print only the IPv4 routing table:

```console
$ netstat -rn -f inet
```

On macOS, add a route for a subnet through a gateway. Like `ip` routes on Linux, it is lost at reboot:

```console
$ sudo route -n add -net 198.51.100.0/24 10.0.0.1
```

On macOS, send a subnet straight out of one interface, such as a USB adapter on a direct cable:

```console
$ sudo route -n add -net 198.51.100.0/24 -interface en7
```

On macOS, delete the route:

```console
$ sudo route -n delete -net 198.51.100.0/24
```

### Policy Routing

A host with two uplinks sometimes needs different routes for different source addresses. Policy routing does that: **rules** pick a routing **table**, and each table holds its own routes. The table number, such as 100, is any unused number you choose, except the reserved numbers 0, 253 (`default`), 254 (`main`) and 255 (`local`). List the rules:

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

Test the rule. Ask for the route of a packet that leaves from an address in that source network, which must be one of the host's own addresses. The answer names `table 100` when the rule matches:

```console
$ ip route get 192.0.2.10 from 10.0.2.5
```

Delete the rule by repeating it after `del`:

```console
$ sudo ip rule del from 10.0.2.0/24 lookup 100
```

### Forward Packets Between Interfaces

A Linux host can act as a router, for example a small board that connects an isolated device network to an uplink. By default the kernel drops packets that arrive for other hosts. Check whether forwarding is on (1) or off (0):

```console
$ sysctl net.ipv4.ip_forward
```

Turn forwarding on until the next reboot. To keep it, put `net.ipv4.ip_forward = 1` in a file under `/etc/sysctl.d/`:

```console
$ sudo sysctl -w net.ipv4.ip_forward=1
```

Forwarding alone works when the upstream network has a route back to the device network. When it does not, the router also needs NAT; see [NAT and Conntrack](#nat-and-conntrack).

## Name Resolution

Routes need addresses, but people and programs use names. Many failures that users report as "the network is down" are name resolution failures. Work from the host's own resolver outward: what the local resolver returns, then what a specific DNS server answers, then what applications get. This section covers the client side. [The CoreDNS manual](/docs/coredns/) covers running a DNS server.

A DNS answer is a set of **records**. The ones you meet most are `A` (an IPv4 address), `AAAA` (an IPv6 address), `CNAME` (an alias for another name) and `PTR` (the name for an address, also called a reverse record).

On most systemd distributions, `/etc/resolv.conf` points programs at systemd-resolved. It is a **stub resolver**: a small local service on `127.0.0.53` that caches answers and forwards queries to the real DNS servers for each interface. Check where `/etc/resolv.conf` points. On a systemd-resolved host it is a link to `../run/systemd/resolve/stub-resolv.conf`:

```console
$ ls -l /etc/resolv.conf
```

Print the resolver configuration for each interface:

```console
$ resolvectl status
```

Resolve a name the way systemd-resolved does:

```console
$ resolvectl query portal.example.org
```

Clear the systemd-resolved cache:

```console
$ sudo resolvectl flush-caches
```

Ask a specific server directly. `dig` skips the local stub resolver, its cache and the search domains, so this shows what that server answers:

```console
$ dig @10.0.0.53 portal.example.org
```

The `status` field in the header of the `dig` output tells you what kind of answer you got. Print only that line:

```console
$ dig @10.0.0.53 portal.example.org | grep status
```

| Status or Message | Meaning |
| --- | --- |
| `NOERROR` with an answer section | The name resolves |
| `NOERROR` with no answer section | The name exists, but has no record of the type you asked for |
| `NXDOMAIN` | The name does not exist |
| `SERVFAIL` | The server could not get an answer, for example because its upstream server is down |
| `no servers could be reached` | No reply: the server is down, or a firewall blocks port 53. Newer `dig` versions first print `communications error ... timed out` lines |

Print only the answer data:

```console
$ dig +short @10.0.0.53 portal.example.org
```

Follow the delegation from the root servers down. This shows where resolution of a public name breaks:

```console
$ dig +trace portal.example.org
```

Look up the PTR record for an address:

```console
$ dig +short @10.0.0.53 -x 10.0.0.5
```

Resolve a name the way applications do, through the name service switch (the system library that decides where name lookups go):

```console
$ getent hosts portal.example.org
```

The `hosts` line in `/etc/nsswitch.conf` sets the order in which applications try each source. Read yours:

```console
$ grep '^hosts' /etc/nsswitch.conf
```

The `nss-resolve(8)` manual page gives this order for a systemd-resolved host. Distributions vary:

```text
hosts: mymachines resolve [!UNAVAIL=return] files myhostname dns
```

`getent` follows that order, including `/etc/hosts`. `dig` and `host` ignore both and query a DNS server directly. When `dig` works and the application fails, suspect `/etc/hosts`, the nsswitch order or the stub resolver, not the DNS server.

:::note
Search domains and `ndots` cause unexpected lookups. With `search corp.example.org` and `options ndots:5` in `/etc/resolv.conf`, a name with fewer than five dots is tried with each search suffix appended **first**. That multiplies lookups, sends internal names to upstream servers, and can make short names resolve to an unexpected address. Kubernetes pods get `ndots:5` by default. A trailing dot (`portal.example.org.`) marks a name as complete and skips the search list.
:::

Print the DNS servers that systemd-resolved uses for one interface, as DHCP or the network manager set them:

```console
$ resolvectl dns eth0
```

Ask a server on a port other than 53, such as a test server or a local forwarder. `+time=3` gives up after 3 seconds instead of the default 5:

```console
$ dig -p 5353 @10.0.0.53 portal.example.org +short +time=3
```

On a host with several addresses, send the query from one source address. This tests a DNS server that answers only some source networks:

```console
$ dig -b 10.0.0.5 @10.0.0.53 portal.example.org +short
```

### Check Name Resolution on macOS

macOS does not read `/etc/resolv.conf` for most programs. Its resolver can send different domains to different servers, for example a VPN domain to the VPN's server. Print every resolver and the domains each one serves:

```console
$ scutil --dns
```

Resolve a name the way macOS applications do, through the system resolver and its cache:

```console
$ dscacheutil -q host -a name portal.example.org
```

Clear the macOS DNS cache. The first command empties the directory service cache, and the second tells `mDNSResponder`, the service that resolves names, to drop its cache:

```console
$ sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder
```

## Test a Connection Layer by Layer

With addressing, routing and names in place, you can test a connection one layer at a time. This manual calls the order the **connectivity ladder**:

1. Ping the gateway.
2. Ping the target.
3. Trace the path.
4. Test the port.
5. Test the protocol.

Run the tests in that order, and use the first test that fails to choose the next check.

Many hosts and cloud networks drop ICMP. A failed ping does not prove that a host is down or that the later layers are broken. If the gateway answers but the target does not, continue to the port test before you decide.

### Read Common Error Messages

The error a client prints often names the layer before you run any test:

| Message | What It Means | Look At |
| --- | --- | --- |
| `Could not resolve host`, `Name or service not known` | Name resolution failed | [Name Resolution](#name-resolution) |
| `Network is unreachable` | The host has no route to that destination | `ip route get <address>` |
| `No route to host` | The host or a router could not reach the target, or a firewall rejected the packet with an ICMP message | `ip neigh`, firewall rules |
| `Connection refused` | The packet reached the target and nothing listens on that address and port, or a firewall rule rejected it | `ss -ltn` on the target |
| `Connection timed out` | No reply came back: a firewall dropped the packet, a route is wrong, or the host is down | The path, then firewall rules |

### Ping and Trace the Path

Ping the gateway with a fixed count:

```console
$ ping -c 4 10.0.0.1
```

Ping with a larger payload. 1472 bytes of payload plus 28 bytes of IPv4 and ICMP headers fills a 1500-byte MTU:

```console
$ ping -c 4 -s 1472 10.0.0.1
```

Ping with the don't-fragment bit set, which tests the path MTU (on macOS, use `-D` instead of `-M do`):

```console
$ ping -c 3 -M do -s 1472 10.0.0.1
```

The same test on macOS:

```console
$ ping -c 3 -D -s 1472 10.0.0.1
```

Test the path MTU over IPv6. IPv6 and ICMPv6 headers take 48 bytes, so a 1452-byte payload fills a 1500-byte MTU:

```console
$ ping -6 -c 3 -M do -s 1452 2001:db8::1
```

`tracepath`, from the iputils package, finds the path MTU for you. It prints each hop and a `pmtu` value that drops at the hop with the smaller MTU:

```console
$ tracepath -n 10.20.30.40
```

In a script, wait at most one second for a single reply, so a dead host does not stall the loop. On Linux, `-W` is the wait in seconds:

```console
$ ping -c 1 -W 1 10.0.0.1
```

On macOS, `-W` counts milliseconds, so use `-t`, which ends `ping` after a number of seconds:

```console
$ ping -c 1 -t 1 10.0.0.1
```

Trace the path with loss per hop. `-r` prints a report, `-w` keeps full host names, `-b` shows both names and addresses, and `-c 100` sends 100 probes:

```console
$ mtr -rwbc 100 10.0.0.1
```

In the `mtr` report, loss at one middle hop that does not continue to the later hops is usually that router limiting its ICMP replies. Loss that starts at one hop and continues to the target is real.

Trace the path once, with numeric addresses:

```console
$ traceroute -n 10.20.30.40
```

Many firewalls drop the UDP probes that `traceroute` sends by default. Trace with TCP SYN packets to a port the firewalls allow instead (on macOS, use `-P tcp` instead of `-T`):

```console
$ sudo traceroute -T -p 443 -n 10.20.30.40
```

Trace with ICMP echo instead of UDP:

```console
$ sudo traceroute -I -n 10.20.30.40
```

### Test a Port

Test one TCP port:

```console
$ nc -zv 10.0.0.5 443
```

A success message means the TCP handshake completed. "Connection refused" means the host answered and nothing listens there. A timeout means something dropped the packet on the way.

Test one UDP port. Only an ICMP "port unreachable" reply gives a clear result. Silence proves nothing, because UDP has no handshake. Services that never answer unauthenticated packets, such as WireGuard, stay silent even when they are reachable. For those, capture on the receiving side instead (see [Packet Capture](#packet-capture)):

```console
$ nc -zuv 10.0.0.5 53
```

:::note
`-z` (connect, send nothing, report) is an OpenBSD netcat option, and Debian, Ubuntu and macOS ship that netcat. The RHEL family ships Nmap's `ncat` as `nc`. Current `ncat` accepts `-z`, but older builds do not. On those, use `nc -v <host> <port> < /dev/null`.
:::

To test reachability end to end, listen on a test port on one host (traditional netcat needs `nc -l -p 9000`):

```console
$ nc -l 9000
```

From the other host, connect to it:

```console
$ nc -zv 10.0.0.5 9000
```

Give up on a port after 3 seconds instead of the system's much longer connect timeout. On Linux, `-w` sets the timeout:

```console
$ nc -zv -w 3 10.0.0.5 22
```

On macOS, `-G` sets the connect timeout in seconds:

```console
$ nc -zv -G 3 10.0.0.5 22
```

Test a port on an IPv6 link-local address, with the interface as the zone:

```console
$ nc -6 -zv -w 3 fe80::5054:ff:fe12:3456%eth0 22
```

Test a range of ports on one host:

```console
$ nc -zv -w 2 10.0.0.5 8000-8010
```

Test a list of ports that are not in one range:

```console
$ for p in 22 80 443; do nc -zv -w 2 10.0.0.5 "$p"; done
```

### Test the Protocol With `curl`

Use `curl` to test the protocol. `-v` prints the name resolution, the TCP connection, the TLS handshake and the headers as separate steps, so the first missing step names the broken layer:

```console
$ curl -v --connect-timeout 3 -o /dev/null https://portal.example.org/
```

Connect to a service by IP address while you send the right name for TLS and virtual hosting:

```console
$ curl -v --resolve portal.example.org:443:10.0.0.5 https://portal.example.org/
```

Test a plain HTTP health endpoint:

```console
$ curl -sv http://10.0.0.5:8080/healthz
```

## Find a New Machine on the Network

A freshly installed server or single-board computer boots with no screen attached, takes an address from DHCP, or gets none, and waits for you to log in. Before you can use [SSH](/docs/ssh/), you need that address. The quickest source is the DHCP server's lease list, on the router or firewall that hands out addresses. When you cannot read it, find the machine from the network side. Each method below works from a host on the same link.

:::caution
Scan only networks you own or have permission to test. Many organizations treat an unannounced scan as an attack.
:::

Start with your own address and prefix, which tell you which subnet to search:

```console
$ ip -br -4 addr show eth0
```

### Sweep the Subnet

`nmap -sn` (no port scan) only finds which hosts are up. Run as root on the local subnet, it asks each address with ARP, which hosts cannot ignore the way they can ignore ping, and it prints each host's MAC address and the card's maker:

```console
$ sudo nmap -sn 203.0.113.0/24
```

List only the hosts that accept SSH, which narrows a busy network to the machines you can log in to. `--open` hides the hosts where the port is closed or filtered:

```console
$ sudo nmap -p 22 --open 203.0.113.0/24
```

Without `nmap`, ping every address once in parallel on Linux, then read the neighbor table, which now holds every host that answered ARP, even the ones that ignored the ping:

```console
$ for i in $(seq 1 254); do ping -c 1 -W 1 192.168.1.$i > /dev/null & done; wait
```

Read the result for the interface you swept:

```console
$ ip neigh show dev eth0
```

On macOS, read the same table with `arp`. `-n` skips name lookups, and `-i` limits the list to one interface:

```console
$ arp -an -i en0
```

The first three bytes of a MAC address name the card's maker (the OUI, Organizationally Unique Identifier). When you know the maker of the new machine, filter the table for its prefix. For example, Raspberry Pi boards use prefixes such as `b8:27:eb` and `dc:a6:32`:

```console
$ ip neigh | grep -i 'dc:a6:32'
```

### Find a Machine Over IPv6 Link-Local

On a direct cable between your laptop and the new machine, there is often no DHCP server and so no IPv4 address at all. IPv6 still works: every interface gives itself a link-local address, and every IPv6 host answers a ping to `ff02::1`, the all-nodes multicast address of the link. Ping it on the interface that faces the machine. Each reply comes from one host's link-local address:

```console
$ ping -6 -c 3 ff02::1%eth0
```

Read the IPv6 neighbor table for that interface:

```console
$ ip -6 neigh show dev eth0
```

On macOS, ping the all-nodes address with `ping6`, and name the interface with `-I`:

```console
$ ping6 -c 3 -I en7 ff02::1
```

On macOS, read the IPv6 neighbor table with `ndp`:

```console
$ ndp -an
```

Your own address answers too, so ignore the reply that matches your interface's `fe80::` address. Connect to the other one, with the interface as the zone, as shown in [the SSH manual](/docs/ssh/#connect-over-a-direct-cable-with-ipv6-link-local).

### Find a Machine by Its Name

Many Linux distributions run Avahi, a multicast DNS (mDNS) responder that answers for the machine's host name under `.local` on the local link. macOS has mDNS built in. If the new machine runs a responder and you know its host name, reach it by name without knowing the address:

```console
$ ping -c 3 <hostname>.local
```

### Watch the Machine Arrive

When nothing answers, watch the wire while the machine boots. A booting machine sends ARP, DHCP and often mDNS packets, and `-e` prints the MAC address of each sender:

```console
$ sudo tcpdump -ni eth0 -e 'arp or port 67 or port 68 or port 5353'
```

DHCP requests with no reply mean the machine wants an address and no server answers. ARP packets from the new MAC address with no DHCP request before them usually mean the machine has a fixed address. Its ARP packets carry that address in the `tell` field.

## Sockets and Listeners

When a port test fails, the next question is on the target host: does anything listen there? A **socket** is one end of a connection, identified by an address and a port. A service that accepts connections holds a **listening** socket.

List TCP listeners, with numeric addresses and ports:

```console
$ ss -ltn
```

The local address column tells you who can connect. `0.0.0.0:443`, `[::]:443` or `*:443` accepts connections on every address of the host. `127.0.0.1:443` or `[::1]:443` accepts connections only from the host itself.

List TCP listeners with the process that owns each one. Without `sudo`, `ss` shows only your own processes:

```console
$ sudo ss -ltnp
```

List UDP listeners:

```console
$ ss -lun
```

List UDP listeners with the process that owns each one:

```console
$ sudo ss -lunp
```

List established TCP connections with their processes, to see which program talks to which peer:

```console
$ sudo ss -tnp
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

Find what holds a port with `lsof`. macOS has no `ss`, so use `lsof` there too:

```console
$ sudo lsof -nP -i :443
```

List every TCP listener with `lsof`:

```console
$ sudo lsof -nP -iTCP -sTCP:LISTEN
```

List every open UDP socket with `lsof`, the macOS way to see UDP listeners:

```console
$ sudo lsof -nP -iUDP
```

## Packet Capture

When the tests above disagree with what the application reports, look at the packets. A capture shows what crossed the interface, so it shows which side sent what and which side did not answer.

Capturing needs root. Captures contain payloads, including passwords on unencrypted protocols. Treat capture files as sensitive and delete them when you are done.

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

Capture only connection attempts and resets. This is the fastest way to see refused traffic:

```console
$ sudo tcpdump -ni eth0 'tcp[tcpflags] & (tcp-syn|tcp-rst) != 0'
```

Write a capture of 1000 packets to a file:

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

Keep only the first 128 bytes of each packet to make a capture smaller. The default snapshot length, 262144 bytes, keeps whole packets. A short snapshot is not a redaction control: Ethernet, IPv4 and TCP headers can take as little as 54 bytes, so a 128-byte snapshot can still hold application data, and it can cut off longer headers. Treat the file as sensitive:

```console
$ sudo tcpdump -ni eth0 -s 128 -w headers.pcap
```

### Capture Recipes for Field Work

The commands above answer one question at a time. These recipes cover the captures that come up when you bring up or debug a machine you reach over SSH.

Capture everything except your own SSH session, so the capture does not fill with the packets that carry its own output:

```console
$ sudo tcpdump -ni eth0 not port 22
```

Print the MAC addresses of each packet with `-e`. Use it on a link where you need to know which device sent what:

```console
$ sudo tcpdump -ni eth0 -e arp
```

Capture multicast traffic, which many sensors and discovery protocols use:

```console
$ sudo tcpdump -ni eth0 'ip multicast'
```

Stop a capture after a fixed time with `timeout`, so a capture started from a script or a remote session cannot run forever:

```console
$ sudo timeout 60 tcpdump -ni eth0 -w capture.pcap 'udp port 5000'
```

Capture for a long period in hourly files. `-G 3600` starts a new file every 3600 seconds, the `%` codes in the file name add the date and time, and `-W 12` stops after 12 files, so this runs for 12 hours:

```console
$ sudo tcpdump -ni eth0 -G 3600 -W 12 -w 'capture-%Y%m%d-%H%M%S.pcap' 'udp port 5000'
```

Keep a ring buffer of the most recent traffic on a small disk. `-C 100` starts a new file after about 100 MB, and `-W 10` keeps 10 files and then overwrites the oldest:

```console
$ sudo tcpdump -ni eth0 -C 100 -W 10 -w ring.pcap
```

Count which pairs of addresses and ports talk the most in a capture file. The third and fifth fields of each line are the source and destination:

```console
$ tcpdump -nn -r capture.pcap | awk '{print $3, $5}' | sort | uniq -c | sort -rn | head -20
```

Capture on a remote host and watch it live in Wireshark on your machine. `-U` writes each packet as it arrives, `-w -` writes to standard output, `not port 22` leaves out the SSH session that carries the capture, and `wireshark -k -i -` starts capturing from standard input:

```console
$ ssh <user>@<host> 'sudo -n tcpdump -U -ni eth0 -w - not port 22' | wireshark -k -i -
```

Copy a finished capture back with `scp` or as shown in [the SSH manual](/docs/ssh/#stream-files-through-tar-and-standard-output).

These filter primitives cover most captures:

| Filter | Matches |
| --- | --- |
| `host 10.0.0.5` | Either direction, to or from the host |
| `src 10.0.0.5`, `dst 10.0.0.5` | One direction |
| `net 10.0.0.0/24` | A whole prefix |
| `port 443`, `portrange 8000-8100` | A TCP or UDP port |
| `tcp`, `udp`, `icmp`, `icmp6`, `arp` | One protocol |
| `vlan` | VLAN-tagged frames (802.1Q) |
| `not port 22` | Everything except SSH, so the capture leaves out your own session |
| `and`, `or`, parentheses | Combine (quote the whole filter) |

`tshark` reads the same files and decodes each protocol field by field. It takes two kinds of filter. A capture filter (`-f`) uses the same syntax as `tcpdump` and decides what to record. A display filter (`-Y`) uses Wireshark field names and decides what to show. Extract every DNS question from a capture:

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

A tunnel wraps each packet inside another packet, so two hosts can share a private network across a network they do not control. To the rest of this manual a tunnel is one more interface: it has addresses, routes point into it, and every command above works on it. Two facts matter at this level:

- **Tunnels reduce the MTU.** The outer headers take space. WireGuard adds 60 bytes over IPv4 and 80 over IPv6, so `wg-quick` subtracts 80 from the underlying route's MTU and gives a 1420-byte tunnel on a 1500-byte link. A tunnel MTU set too high causes the hangs in [Large Transfers Hang, Small Ones Work](#large-transfers-hang-small-ones-work).
- **A tunnel can be up with no traffic passing.** The interface exists before the peers have agreed on keys. Check the tunnel's own status before you blame the network under it.

Show every WireGuard interface, peer, last handshake and transfer counter:

```console
$ sudo wg show
```

[The WireGuard manual](/docs/wireguard/) covers key generation, configuration, `AllowedIPs` and its own failures. [The NetBird manual](/docs/netbird/) covers a managed mesh built on WireGuard.

## Firewalls

A firewall decides which packets the host accepts, forwards or sends. On Linux the kernel's packet filter is **netfilter**, and **nftables** (the `nft` command) is its current rule language. Three frontends write those rules: nftables directly, firewalld (the RHEL family default), and ufw (the Ubuntu default). Find out which one manages the host before you add rules. A rule you add with `nft` on a host that firewalld or ufw manages disappears at the frontend's next reload.

Check which firewall services are running. The command prints `active` or `inactive` for each one, in order:

```console
$ systemctl is-active firewalld ufw nftables
```

firewalld uses nftables as its backend. ufw drives `iptables`, which on current Debian and Ubuntu is the `iptables-nft` variant that also writes nftables rules. `sudo iptables -V` prints `(nf_tables)` or `(legacy)`. On a legacy host, read `sudo iptables-save` as well. Apart from that case, `nft list ruleset` shows the rules the kernel enforces with any of the three.

This section covers reading and changing rules while you troubleshoot. [The Linux Hardening manual](/docs/linux_hardening/) covers designing a host firewall that denies by default.

Print the entire active ruleset:

```console
$ sudo nft list ruleset
```

Print one table:

```console
$ sudo nft list table inet filter
```

The `inet filter` table in these examples is the one Debian's default `/etc/nftables.conf` creates. On other hosts the names differ: firewalld uses the table `inet firewalld`, and `iptables-nft` writes `ip filter` and `ip6 filter`. Take the table and chain names from your own ruleset listing.

Append an accept rule for a TCP port:

```console
$ sudo nft add rule inet filter input tcp dport 443 accept
```

List a chain with rule handles. You need the handle to delete a rule:

```console
$ sudo nft -a list chain inet filter input
```

Delete one rule by its handle:

```console
$ sudo nft delete rule inet filter input handle 42
```

On Debian and Ubuntu, `nftables.service` loads `/etc/nftables.conf` at boot. On the RHEL family it loads `/etc/sysconfig/nftables.conf`. Save the running ruleset as the boot configuration on Debian or Ubuntu:

```console
$ sudo sh -c 'nft list ruleset > /etc/nftables.conf'
```

Then put `flush ruleset` as the first line of that file, so loading it replaces the running rules instead of adding a second copy of them.

:::caution
`nft flush ruleset` deletes every rule in every table. On a host whose input policy is in those rules, it either opens the host completely or, if a chain with a drop policy loads again before your allow rule, cuts off your own session.
:::

### Change Rules on a `firewalld` Host

firewalld groups rules into zones and assigns interfaces to zones. Each change applies to the running configuration only, until you make it permanent. Check that firewalld is running:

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

Allow a port in the running configuration:

```console
$ sudo firewall-cmd --add-port=51820/udp
```

Make the running configuration permanent:

```console
$ sudo firewall-cmd --runtime-to-permanent
```

Reload from the permanent configuration. This discards changes made only to the running configuration:

```console
$ sudo firewall-cmd --reload
```

### Change Rules on a `ufw` Host

ufw keeps a short list of allow and deny rules and writes them into the kernel. Show its state and rules:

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
`ufw enable` applies the default inbound deny immediately. Add your SSH allow rule first, or you lock yourself out of the host.
:::

Enable ufw:

```console
$ sudo ufw enable
```

## NAT and Conntrack

Firewalls that track state, and every NAT, depend on **connection tracking** (conntrack). Conntrack is a kernel table with one entry per flow. Each entry records the original and translated addresses, so replies match the right connection. When that table is wrong or full, traffic fails and no interface counter shows why. The `conntrack` command comes from the `conntrack` package on Debian and Ubuntu and `conntrack-tools` on the RHEL family.

List tracked connections for one service:

```console
$ sudo conntrack -L -p tcp --dport 443
```

Print conntrack statistics, including drops and insert failures:

```console
$ sudo conntrack -S
```

Compare the number of entries in the table to its limit:

```console
$ sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
```

Find the NAT rules in the ruleset. `masquerade` rewrites the source address to the address of the outgoing interface:

```console
$ sudo nft list ruleset | grep -B 2 -A 6 masquerade
```

### Share an Uplink With Masquerade

A small router, such as a board that connects an isolated device network to an uplink, needs forwarding (see [Forward Packets Between Interfaces](#forward-packets-between-interfaces)) and one NAT rule. These commands build a lab setup by hand on a host that no firewall frontend manages; on a firewalld or ufw host, use the frontend's own masquerade setting. Create a table for NAT rules:

```console
$ sudo nft add table ip nat
```

Add a chain that runs after the routing decision, where source NAT happens:

```console
$ sudo nft add chain ip nat postrouting '{ type nat hook postrouting priority srcnat; }'
```

Rewrite the source address of every packet that leaves through the uplink `eth0` to the uplink's own address:

```console
$ sudo nft add rule ip nat postrouting oifname "eth0" masquerade
```

Rules added this way are lost at reboot. Save them as shown in [Firewalls](#firewalls).

:::caution
Deleting a table removes every rule in it at once, and traffic that depends on those rules stops.
:::

Remove the NAT table when you are done:

```console
$ sudo nft delete table ip nat
```

### Detecting Carrier-Grade NAT

Inbound connections to a host fail when the internet provider puts it behind the provider's own NAT. The address on your router's WAN interface (the interface that faces the provider) is then not the address the internet sees. If that WAN address differs from the address a remote echo service reports, a carrier NAT sits between them. A hop after your gateway with an address inside 100.64.0.0/10 is another sign.

Trace outward and read the first hops:

```console
$ traceroute -n <external-host>
```

Ask a remote echo service which address it sees:

```console
$ curl -s https://<address-echo-service>/
```

A host behind carrier-grade NAT cannot accept inbound connections from the internet. Use an outbound connection instead, such as a VPN or mesh that the host starts itself; see [the WireGuard manual](/docs/wireguard/).

## Failure Modes and Fixes

Each entry starts from the symptom you see, then gives the likely causes, the command that tells them apart and the fix. For incidents that span many services, see [the Platform Triage manual](/docs/platform_triage/).

### Link Up but No Connectivity

Symptom: the interface shows `UP` and nothing on the network answers. Likely causes, most likely first: no address or a failed DHCP lease, a wrong or missing default route, a link-layer problem (VLAN, switch port, cable), or a fault beyond the gateway. Run the [connectivity ladder](#test-a-connection-layer-by-layer) in order, and use the first test that fails to choose the next check.

Check the link state:

```console
$ ip -br link
```

Check that an address is present. No IPv4 address, or a 169.254.x.x address, means DHCP failed; see [Host Has No Address or a 169.254 Address](#host-has-no-address-or-a-169254-address):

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

If the gateway does not answer, read `ip neigh`. A `FAILED` entry for the gateway points to the link, the VLAN or the switch. If the gateway answers and the target does not, the problem is beyond the gateway, so trace the path. If the target answers by address, test the name next; see [Works by IP, Fails by Name](#works-by-ip-fails-by-name).

### Host Has No Address or a 169.254 Address

Symptom: `ip -br addr` shows no IPv4 address on the interface, or only an address in 169.254.0.0/16. The host asked for a DHCP lease and got no answer. Some hosts then assign themselves a link-local address in 169.254.0.0/16. Many Linux servers leave the interface with no IPv4 address instead. Likely causes: the DHCP server is down, the port is in the wrong VLAN, or a firewall or switch blocks DHCP.

Watch for DHCP traffic on the interface while the host asks for a lease. Requests with no replies mean the server never answers:

```console
$ sudo tcpdump -ni eth0 port 67 or port 68
```

After you fix the server or the VLAN, ask for a new lease. On a systemd-networkd host:

```console
$ sudo networkctl renew eth0
```

On a NetworkManager host, activate the connection again (`nmcli device status` shows the connection name):

```console
$ sudo nmcli connection up <connection-name>
```

### Wired Link Is Slow or Drops Packets

Symptom: a wired host answers, but transfers run far below the link's rated speed, or the interface error counters rise.

Check what the card negotiated:

```console
$ ethtool eth0 | grep -E 'Speed|Duplex|Link detected'
```

A gigabit or faster port that reports `10Mb/s` or `100Mb/s`, or `Duplex: Half`, has almost always negotiated down because of a bad cable, a cable with a broken pair or a bad port. Swap the cable first, then try another switch port. If the speed is right, read the error counters with `ip -s -s link show eth0` and `sudo ethtool -S eth0`, as in [Check the Physical Link With `ethtool`](#check-the-physical-link-with-ethtool).

### Wi-Fi Host Stalls, Then Catches Up

Symptom: a host on Wi-Fi answers ping with long and uneven delays, and SSH sessions freeze for seconds at a time.

Check the signal and the power saving setting:

```console
$ iw dev wlan0 link
```

A weak signal needs a better antenna position or an access point closer to the host. If the signal is good, check `iw dev wlan0 get power_save`. With power saving on, the radio sleeps between beacons and delays packets. Turn it off as shown in [Check a Wi-Fi Link](#check-a-wi-fi-link), and make the change permanent.

### Cannot Find a New Machine's Address

Symptom: a new machine is powered on and cabled, and you do not know its address.

Work through [Find a New Machine on the Network](#find-a-new-machine-on-the-network): the DHCP lease list first, then a subnet sweep, then IPv6 link-local, then a capture while the machine boots. If the capture shows nothing from the machine at all, check the link lights and `ip -br link` on your own side before you suspect the machine.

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

If the direct query works and the stub resolver fails, the fault is on the host. Check where the `/etc/resolv.conf` link points, the search and ndots settings, and the nsswitch `hosts` order. Then clear the cache:

```console
$ sudo resolvectl flush-caches
```

If the direct query fails too, read the `dig` status as shown in [Name Resolution](#name-resolution). `NXDOMAIN` means the record is missing; `SERVFAIL` or a timeout means the DNS server or its upstream is at fault. Continue in [the CoreDNS manual](/docs/coredns/).

### Connection Refused

Symptom: a client fails at once with "Connection refused". The packet reached the host and was turned away. Likely causes: the service is not running, it listens on a different port, it listens only on another address, or a firewall rule rejects the packet.

On the target host, check whether anything listens on the port:

```console
$ sudo ss -ltnp 'sport = :443'
```

No line means nothing listens: start the service or fix its port. A line with `127.0.0.1` means the service accepts only local connections; see the next entry. If the service listens on the right address and port, look for a `reject` rule in the firewall as shown in [Firewalls](#firewalls).

### Service Answers Locally, Times Out Remotely

Symptom: the service answers on the host itself and times out from everywhere else.

Read the listen address:

```console
$ ss -ltn
```

A listener on `127.0.0.1:<port>` serves only the host itself. Configure the service to listen on `0.0.0.0` or on the service address. If it listens on `0.0.0.0` and remote tests still time out, find where the requests or the replies stop: a firewall that drops them is the most common cause, but a wrong route on either side gives the same symptom. Capture on both ends with `tcpdump`, as in [Packet Capture](#packet-capture), and check the route back to the client with `ip route get <client-address>`. Look for drop rules:

```console
$ sudo nft list ruleset | grep -B 4 drop
```

Then add an accept rule for the port, as shown in [Firewalls](#firewalls). If a remote test gets "connection refused" instead of a timeout, see [Connection Refused](#connection-refused).

### Large Transfers Hang, Small Ones Work

Symptom: ping works, the SSH banner appears and small requests succeed, but large transfers or TLS handshakes hang. A link in the path has a smaller MTU, and a firewall blocks the ICMP "fragmentation needed" messages that would tell the sender. This is called an MTU black hole.

First check which interface the probe will use:

```console
$ ip route get 10.20.30.40
```

If the route leaves through a physical interface (`dev eth0`), the probe measures the underlay path. If it leaves through a tunnel (`dev wg0`), it measures the inner packet size the tunnel already carries. To size a tunnel, probe the peer's outer endpoint (the address in its `Endpoint` setting) over the physical route instead.

Test downward with don't-fragment pings until one passes (1472, then 1452, 1392, 1252):

```console
$ ping -c 3 -M do -s 1472 10.20.30.40
```

The largest passing payload plus 28 is the path MTU over IPv4 for the route the probe took. On a plain interface, set the MTU to that value. A tunnel's MTU must leave space for its own headers, so subtract the tunnel's overhead from the underlay path MTU you measured to the peer's outer endpoint. If the probe ran through `wg0`, the payload plus 28 is already the inner packet size the tunnel supports; do not subtract the overhead again. For example, if 1432 is the largest passing payload, the path MTU is 1460. WireGuard's largest overhead is 80 bytes, so the tunnel MTU is 1380. [The WireGuard manual](/docs/wireguard/#mtu) gives the WireGuard details. Set the tunnel MTU:

```console
$ sudo ip link set dev wg0 mtu 1380
```

Or, on a host that forwards traffic, limit (clamp) the TCP maximum segment size (MSS, the largest data payload in one TCP packet) to the route MTU. Connections through the host then never send packets that are too large:

```console
$ sudo nft add rule inet filter forward tcp flags syn tcp option maxseg size set rt mtu
```

### Replies Leave by the Wrong Interface

Symptom: on a host with two or more interfaces, pings may work while TCP connections stall or reset. Captures show requests that arrive on one interface and replies that leave by another. This is asymmetric routing. The kernel's reverse path filter (`rp_filter`), which checks that a packet arrived on the interface the host would use to reply, drops the packets that arrive on the other interface. By default it logs nothing about them.

See which interface the replies use:

```console
$ sudo tcpdump -ni any host 10.0.0.5
```

Check the reverse path filter mode (0 is off, 1 is strict, 2 is loose):

```console
$ sysctl net.ipv4.conf.all.rp_filter
```

Switch to loose mode while you fix the routes. The kernel uses the higher of the `all` value and each interface's value, so this loosens every interface. The lasting fix is symmetric routes or [policy routing](#policy-routing):

```console
$ sudo sysctl -w net.ipv4.conf.all.rp_filter=2
```

### Tunnel Up, Nothing Passes

Symptom: the tunnel interface exists and has an address, and traffic sent into it does not arrive.

Check the handshake age for each peer:

```console
$ sudo wg show wg0 latest-handshakes
```

No handshake, or one older than about three minutes while you send traffic, points at keys, the endpoint or blocked UDP. A recent handshake with no traffic points at `AllowedIPs` or a missing route. [The WireGuard manual's Failure Modes and Fixes section](/docs/wireguard/#failure-modes-and-fixes) tells these apart.

### New Connections Fail Under Load

Symptom: new connections fail now and then under load, established ones keep working, and the kernel logs `nf_conntrack: table full, dropping packet`.

Confirm from the kernel log:

```console
$ sudo dmesg | grep conntrack
```

Compare the count to the limit:

```console
$ sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
```

Raise the limit. Each entry uses kernel memory, so choose a value that fits the load, such as double the current limit. This example sets 262144:

```console
$ sudo sysctl -w net.netfilter.nf_conntrack_max=262144
```

The change is lost at reboot. Make it permanent in a file under `/etc/sysctl.d/`, such as `/etc/sysctl.d/90-conntrack.conf`:

```ini
net.netfilter.nf_conntrack_max = 262144
```

## Quick Reference

The commands you come back for, grouped by the question they answer.

| Question | Command |
| --- | --- |
| Which interfaces are up, with which addresses? | `ip -br addr` |
| Did the host find the gateway's MAC address? | `ip neigh` |
| What speed and duplex did the link negotiate? | `ethtool <interface>` |
| How strong is the Wi-Fi signal? | `iw dev <interface> link` |
| Which hosts are up on this subnet? | `sudo nmap -sn <subnet>` |
| Which hosts accept SSH? | `sudo nmap -p 22 --open <subnet>` |
| Which IPv6 hosts share this link? | `ping -6 -c 3 ff02::1%<interface>` (macOS: `ping6 -I <interface> ff02::1`) |
| Which device name is this macOS adapter? | `networksetup -listallhardwareports` |
| Which address does a macOS interface have? | `ipconfig getifaddr <interface>` |
| Will a netplan change cut me off? | `sudo netplan try` |
| Which route and source address does a destination use? | `ip route get <address>` |
| What is the default route? | `ip route show default` |
| What does the stub resolver return? | `resolvectl query <name>` |
| What does one DNS server return? | `dig +short @<server> <name>` |
| Does the name exist (`NXDOMAIN`) or did the server fail (`SERVFAIL`)? | `dig @<server> <name> \| grep status` |
| What do applications get? | `getent hosts <name>` |
| Does the target answer? | `ping -c 4 <address>` |
| What is the path MTU? | `ping -c 3 -M do -s 1472 <address>` (macOS: `-D`) |
| Where along the path is loss? | `mtr -rwbc 100 <address>` |
| Is a TCP port open? | `nc -zv <address> <port>` |
| Which layer does an HTTPS request fail at? | `curl -v --connect-timeout 3 -o /dev/null <url>` |
| What listens, and which process owns it? | `sudo ss -ltnp` |
| Does the DHCP server answer? | `sudo tcpdump -ni <interface> port 67 or port 68` |
| What crosses the wire? | `sudo tcpdump -ni <interface> host <address>` |
| What does a booting device send? | `sudo tcpdump -ni <interface> -e 'arp or port 67 or port 68 or port 5353'` |
| What is the path MTU, hop by hop? | `tracepath -n <address>` |
| Which resolvers does macOS use? | `scutil --dns` |
| Which firewall manages the host? | `systemctl is-active firewalld ufw nftables` |
| What does the firewall enforce? | `sudo nft list ruleset` |
| Is the conntrack table full? | `sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max` |
| Is the WireGuard peer alive? | `sudo wg show <interface> latest-handshakes` |

What a client error message points to:

| Message | Layer to Check |
| --- | --- |
| `Could not resolve host`, `Name or service not known` | Name resolution |
| `Network is unreachable` | Routing on the client |
| `No route to host` | Link, neighbor cache, or a rejecting firewall |
| `Connection refused` | Listener on the target, or a rejecting firewall |
| `Connection timed out` | Firewall drop, path or host down |

Subnet sizes to remember:

| Prefix | Usable Hosts | Typical Use |
| --- | --- | --- |
| /32 | 1 | One host, a route to a single address |
| /31 | 2 | Point-to-point link |
| /30 | 2 | Point-to-point link on older equipment |
| /24 | 254 | A LAN or VLAN |
| /22 | 1022 | A large LAN or a Kubernetes node range |
| /16 | 65534 | A site or a cluster pod range |
| IPv6 /64 | Not counted | Every IPv6 LAN |

## Sources

- [ip(8)](https://man7.org/linux/man-pages/man8/ip.8.html) and the linked ip-address, ip-link, ip-route, ip-rule and ip-neighbour pages: every `ip` command and option, and the brief output format.
- [ss(8)](https://man7.org/linux/man-pages/man8/ss.8.html): `ss` options and the state and port filter syntax.
- [iproute2 release archive](https://mirrors.edge.kernel.org/pub/linux/utils/net/iproute2/): iproute2 7.3.0 release date.
- [networkctl(1)](https://www.freedesktop.org/software/systemd/man/latest/networkctl.html) and [nmcli(1)](https://networkmanager.dev/docs/api/latest/nmcli.html): listing managed links and renewing a DHCP lease.
- [tcpdump(1)](https://www.tcpdump.org/manpages/tcpdump.1.html) and [pcap-filter(7)](https://www.tcpdump.org/manpages/pcap-filter.7.html): capture options, `--print`, the default snapshot length and filter primitives; the [tcpdump home page](https://www.tcpdump.org/) lists the current release.
- [HAProxy TCP mode](https://www.haproxy.com/documentation/haproxy-configuration-tutorials/protocol-support/tcp/): a load balancer relaying TCP streams without reading the application protocol.
- [tshark(1)](https://www.wireshark.org/docs/man-pages/tshark.html): capture and display filters, field extraction and conversation statistics.
- [nftables wiki](https://wiki.nftables.org/) and the [nftables downloads page](https://www.netfilter.org/projects/nftables/downloads.html): rule syntax, MSS clamping and the 1.1.7 release.
- [conntrack-tools](https://conntrack-tools.netfilter.org/): the `conntrack` command.
- [firewalld documentation](https://firewalld.org/documentation/) and [ufw(8)](https://manpages.ubuntu.com/manpages/noble/en/man8/ufw.8.html): frontend commands.
- [resolvectl(1)](https://www.freedesktop.org/software/systemd/man/latest/resolvectl.html) and [nss-resolve(8)](https://www.freedesktop.org/software/systemd/man/latest/nss-resolve.html): the stub resolver and the nsswitch order.
- [dig (BIND 9 manual pages)](https://bind9.readthedocs.io/en/latest/manpages.html): `dig` options.
- [RFC 1035](https://www.rfc-editor.org/rfc/rfc1035.html): DNS record types and the response codes behind `NXDOMAIN` (name error) and `SERVFAIL` (server failure).
- [traceroute(8)](https://man7.org/linux/man-pages/man8/traceroute.8.html) and [mtr](https://github.com/traviscross/mtr): path tracing options.
- [ping(8) and tracepath(8) from iputils](https://github.com/iputils/iputils): `-M do`, `-W` and path MTU discovery with `tracepath`.
- [ethtool(8)](https://man7.org/linux/man-pages/man8/ethtool.8.html): link settings, driver information and NIC statistics.
- [iw documentation](https://wireless.docs.kernel.org/en/latest/en/users/documentation/iw.html) and [rfkill(8)](https://man7.org/linux/man-pages/man8/rfkill.8.html): Wi-Fi link status, scans, power saving and radio blocks.
- [Nmap host discovery](https://nmap.org/book/man-host-discovery.html): `-sn` and ARP discovery on a local network.
- [netplan try](https://netplan.readthedocs.io/en/stable/netplan-try/): applying a configuration with automatic rollback.
- [RFC 4291 section 2.7.1](https://www.rfc-editor.org/rfc/rfc4291.html#section-2.7.1): the `ff02::1` all-nodes multicast address.
- [wg(8) and the WireGuard quick start](https://www.wireguard.com/quickstart/): `wg show`.
- [Linux kernel IP sysctl documentation](https://docs.kernel.org/networking/ip-sysctl.html): `rp_filter` modes and how the `all` and per-interface values combine.
- [RFC 1918](https://www.rfc-editor.org/rfc/rfc1918.html): private IPv4 ranges.
- [RFC 6598](https://www.rfc-editor.org/rfc/rfc6598.html): shared address space for carrier-grade NAT and its intended use.
- [RFC 5737](https://www.rfc-editor.org/rfc/rfc5737.html) and [RFC 3849](https://www.rfc-editor.org/rfc/rfc3849.html): IPv4 and IPv6 documentation ranges.
- [RFC 4291](https://www.rfc-editor.org/rfc/rfc4291.html): IPv6 addressing architecture, link-local addresses and 64-bit interface identifiers.
- [RFC 4193](https://www.rfc-editor.org/rfc/rfc4193.html): IPv6 unique local addresses.
- [RFC 8200](https://www.rfc-editor.org/rfc/rfc8200.html): IPv6 minimum MTU and no fragmentation by routers.
- [RFC 3021](https://www.rfc-editor.org/rfc/rfc3021.html) and [RFC 3927](https://www.rfc-editor.org/rfc/rfc3927.html): /31 point-to-point links and IPv4 link-local addresses.
