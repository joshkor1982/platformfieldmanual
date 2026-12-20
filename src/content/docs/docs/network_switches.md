---
title: "Network Switches Field Manual"
description: "Configure and operate the Ethernet switches under your clusters: VLANs, trunks, LACP and MLAG, spanning tree, MTU, LLDP and access-port protection, with NetBox and Ansible as the source of truth."
sidebar:
  label: "Network Switches"
  order: 41
---

Download the [Network Switches PDF](/field-manuals/network_switches.pdf) for offline use, the [EPUB](/field-manuals/epub/network_switches.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#network-switches-field-manual).

## About This Manual

Use this manual to bring up and run the Ethernet switches under your own hardware: reach a new switch, carve VLANs, bundle links, stop loops, set MTU, protect access ports and build a top-of-rack pair for a small Kubernetes cluster. An optional part shows how to keep switch configuration in NetBox and push it with Ansible. You need console or management access to a lab switch you are allowed to break, and the [Networking Field Manual](/docs/networking/), which owns addressing, routing, BGP and DNS; read it first. Wireless, campus design and EVPN-VXLAN fabrics are out of scope. If something is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Everything here was checked against the IEEE standards pages, vendor documentation and project releases on 2026-12-12. The behavior described follows **IEEE 802.1Q-2022** (bridges and VLANs, which also carries RSTP and MSTP), **IEEE 802.1AX-2020** (link aggregation and LACP) and **IEEE 802.1AB-2026** (LLDP). Vendor examples use Arista EOS syntax, checked against Arista Validated Designs (AVD 6.5.0, Arista's own configuration generator) and Arista's ANTA test framework, and community SONiC syntax from the **SONiC 202605** release and its command reference. The deploy section pins **NetBox 4.7.7** (released 2026-12-08), the **`netbox/netbox` Helm chart 8.4.7**, **netbox-docker 5.1.2** with the image `netboxcommunity/netbox:v4.7.7-5.1.2`, and the Ansible collections **netbox.netbox 3.24.0**, **ansible.netcommon 8.8.0**, **arista.eos 12.3.0** and **dellemc.enterprise_sonic 4.1.0**. NAPALM is **5.2.0**. None of these is a CNCF project: SONiC is hosted by the Linux Foundation, and NetBox is maintained by its community and NetBox Labs. The `$` is the shell prompt; do not type it.

## Switch Forwarding and Control Planes

A switch connects the machines in a rack to each other and to the rest of the network. Every server, storage box and baseboard management controller (BMC, the small out-of-band computer that powers and consoles a server) plugs into one. When a switch is wrong, everything above it looks broken.

At **layer 2** (the link layer), a switch forwards Ethernet frames by MAC address (the hardware address burned into each network interface). It learns: a frame from MAC `aa:aa` on port 3 records "aa:aa lives on port 3" in the MAC address table (the forwarding database, FDB). A frame for an unknown MAC or the broadcast address is **flooded** out every other port in the VLAN (a virtual LAN, explained in [VLANs, Access Ports and Trunks](#vlans-access-ports-and-trunks)). Those ports form one **broadcast domain**. Two protocols depend on it: ARP (Address Resolution Protocol), which finds the MAC address for an IP address, and DHCP (Dynamic Host Configuration Protocol), which hands out IP addresses.

At **layer 3** (the network layer), a switch can also route between subnets. A **layer 3 switch** gives each VLAN a routed interface, the SVI (switched virtual interface), whose address hosts use as their default gateway. Routing runs in the same forwarding chip as switching, at line rate (the full speed of the port).

For example, node `k8s-01` at `198.51.100.11` sends to a storage server at `198.51.100.50` in the same subnet. The node ARPs for the server's MAC, the switch floods the request within the VLAN, the server answers, and the switch learns both MACs; later frames go port to port. To reach `192.0.2.20` in another subnet, the node sends the frame to its gateway's MAC, the SVI, and the switch routes it.

Inside, a switch has three planes:

| Part | What It Does |
| --- | --- |
| Data plane | The switching chip (ASIC, application-specific integrated circuit) forwards in hardware from tables the control plane programs. |
| Control plane | A CPU running the switch OS: protocols (LACP, spanning tree, LLDP and routing, each explained later in this manual), the CLI (command-line interface) and APIs. |
| Management plane | How you reach the control plane: serial console, management port, SSH and APIs. |

The planes fail separately. A hung control plane leaves the chip forwarding with its last tables, so traffic flows until a MAC moves or a link changes, and then it breaks. Watch CPU and protocol state, not only link lights.

### The Standards Behind the Behavior

IEEE 802 standards define switch behavior. Vendor features implement or extend them, and that decides whether two vendors' switches work together.

| Standard | What It Defines | Status on 2026-12-12 |
| --- | --- | --- |
| IEEE 802.1Q-2022 | VLAN bridges, the VLAN tag, RSTP, and MSTP from the 802.1s amendment | Active |
| IEEE 802.1D-2004 | MAC bridges, original STP, and RSTP from the 802.1w amendment | Superseded by 802.1Q-2014 |
| IEEE 802.1AX-2020 | Link aggregation and LACP | Active; LACP moved here from 802.3ad |
| IEEE 802.1AB-2026 | LLDP | Active; supersedes 802.1AB-2016 |

Multi-chassis link aggregation (MLAG) has no common vendor standard in practice. 802.1AX defines DRNI (Distributed Resilient Network Interconnect) for the same goal, but vendors ship their own peer protocols, so both switches of a pair must come from the same vendor and OS.

## Switch Operating Systems

Every command in this manual depends on the network operating system (NOS) on the switch, so know which one you are typing into. This manual shows two side by side.

A **vendor NOS** ships with and is supported for the vendor's hardware, with a mode-based CLI. Arista EOS, Cisco NX-OS, Juniper Junos and Dell OS10 are examples; one contract covers hardware and software.

An **open NOS** runs on bare-metal switches from several manufacturers. The main example is **SONiC** (Software for Open Networking in the Cloud), a Linux-based NOS that moved to the Linux Foundation in 2022 and is now governed by the SONiC Foundation. SONiC runs each function in its own container: routing with FRR (the FRRouting suite), LACP with teamd, and LLDP with lldpd. It stores configuration in a Redis database, and talks to the switching chip through SAI (Switch Abstraction Interface), a common API that chip vendors implement. Bare-metal switches usually ship with ONIE (Open Network Install Environment), a small boot environment that installs the NOS image you choose.

What matters when you pick SONiC:

- Releases are named by year and month. The most recent community release with published release notes is **202605**, built on Debian 13 with FRR 10.5.4; a 202611 branch exists.
- Configuration lives in `/etc/sonic/config_db.json`. CLI commands change the running database; `sudo config save -y` writes the file, and unsaved changes are lost on reboot.
- SONiC was built for routed data centers, so its layer 3 features are mature. Spanning tree (PVST and MSTP, explained in [Stop Loops With Spanning Tree](#stop-loops-with-spanning-tree)) arrived as **Alpha** quality in 202505; test it on your exact build before depending on it.
- Vendors sell supported "enterprise SONiC" distributions whose CLIs and Ansible collections can differ from the community build.

Labeled blocks show **Arista EOS** syntax for a vendor OS and **community SONiC** syntax for an open NOS. Other OSes use different keywords for the same ideas. If you are still buying switches, [Choosing a Switch Operating System](#choosing-a-switch-operating-system) weighs the two kinds.

## Reach the Switch

A new switch has no network configuration, so your first connection is the serial console. Keep that path working: it is how you recover a switch whose network configuration is broken.

**The console.** The console port is an RJ-45 jack (with a rollover cable, which reverses the pin order from one end to the other, to a USB-to-serial adapter), a USB port, or both. Most switches default to **9600 baud, 8 data bits, no parity, 1 stop bit, no flow control** (9600 8N1); some use 115200, as the model's hardware guide states. A wrong baud rate shows garbage or nothing.

On Linux, find the adapter's device name after you plug it in:

```console
$ ls /dev/ttyUSB* /dev/ttyACM*
```

Open the console with `screen` at the switch's baud rate (on macOS the device is `/dev/tty.usbserial-<suffix>`):

```console
$ sudo screen /dev/ttyUSB0 9600
```

Press Enter to get a prompt. Leave `screen` with `Ctrl-a` then `k`.

**The out-of-band management port.** Most switches have a dedicated management port (`Management1` on EOS, `eth0` on SONiC) outside the switching chip. Cable it to a separate management network so you can reach the switch when the data plane is misconfigured, and put it in its own VRF (virtual routing and forwarding instance, a separate routing table) so management traffic cannot leak into production.

Give the management port an address. Arista EOS configuration:

```text
! Arista EOS
vrf instance MGMT
interface Management1
   description oob-mgmt
   vrf MGMT
   ip address 192.0.2.11/24
ip route vrf MGMT 0.0.0.0/0 192.0.2.1
```

On community SONiC, the management VRF is a separate setting. Run this from the serial console, not over SSH: enabling it moves `eth0` into a VRF named `mgmt` and restarts the switch's networking service, which drops any session on the management port:

```console
$ sudo config vrf add mgmt
```

Give `eth0` its address and gateway in one command:

```console
$ sudo config interface ip add eth0 192.0.2.12/24 192.0.2.1
```

Confirm the management VRF is enabled and holds `eth0`, then check its routing table with `show mgmt-vrf routes`:

```console
$ show mgmt-vrf
```

**SSH.** Log in over SSH with the account the vendor documents for first boot, set a password or key, and save. The [SSH Field Manual](/docs/ssh/) covers keys; [Lock Down the Management Plane](#lock-down-the-management-plane) restricts who can connect.

Save the running configuration so a reboot keeps it: `write memory` on EOS, and on SONiC:

```console
$ sudo config save -y
```

## VLANs, Access Ports and Trunks

With management access in place, build the VLAN layout first: aggregation, spanning tree and gateways all attach to VLANs.

A **VLAN** (virtual LAN) splits one switch into separate broadcast domains. Traffic between VLANs must be routed. An 802.1Q **tag** is 4 bytes in the Ethernet header; 12 bits carry the VLAN ID, so IDs run from 1 to 4094 (0 and 4095 are reserved). VLAN 1 is the default everywhere.

Ports come in two kinds:

- An **access port** belongs to one VLAN and carries frames **untagged**; the host never sees VLANs. Use it for single-purpose devices such as a BMC.
- A **trunk port** carries several VLANs, each frame tagged with its ID. Use it between switches and to hosts with several VLANs on one link (a hypervisor, a Kubernetes node with a storage VLAN).

A trunk also has one **native VLAN**: frames in that VLAN cross the trunk untagged, and untagged frames that arrive on the trunk land in it. The native VLAN is where most VLAN mistakes happen:

- **Mismatched native VLANs.** If one end treats untagged frames as VLAN 1 and the other as VLAN 10, the two VLANs are silently bridged across the link, and DHCP answers come from the wrong server.
- **VLAN hopping.** If a host's access VLAN equals a trunk's native VLAN, a frame with two tags can lose its outer tag at the first switch and land in the inner tag's VLAN at the next. Never use a VLAN that carries hosts as a native VLAN.
- **Tag mismatch with the host.** A server configured for tagged VLAN 20 drops untagged frames, so a port left in access mode reaches nothing.

The safe pattern: set every trunk's native VLAN to an unused ID with no hosts and no SVI (999 here), and list exactly the VLANs each trunk allows.

This layout is used through the rest of the manual:

| VLAN | Name | Subnet | Use |
| --- | --- | --- | --- |
| 10 | bmc | `192.0.2.0/24` | BMCs, on the out-of-band network, access ports |
| 20 | k8s-nodes | `198.51.100.0/24` | Kubernetes node traffic, tagged to nodes |
| 30 | storage | `203.0.113.0/24` | Storage replication, tagged to nodes |
| 999 | native-unused | none | Native VLAN on every trunk, carries nothing |

Create the VLANs, an access port for a BMC, and a trunk to a node. Arista EOS configuration:

```text
! Arista EOS
vlan 10
   name bmc
vlan 20
   name k8s-nodes
vlan 30
   name storage
vlan 999
   name native-unused
!
interface Ethernet1
   description k8s-01-bmc
   switchport mode access
   switchport access vlan 10
!
interface Ethernet2
   description k8s-01-data
   switchport mode trunk
   switchport trunk native vlan 999
   switchport trunk allowed vlan 20,30
```

On community SONiC, a port is a tagged or untagged (`-u`) VLAN member; the untagged membership is the access VLAN, or the native VLAN on a trunk. Create the VLANs:

```console
$ sudo config vlan add -m 10,20,30,999
```

Make `Ethernet0` an untagged (access) member of VLAN 10:

```console
$ sudo config vlan member add -u 10 Ethernet0
```

Add `Ethernet4` as a tagged member of VLANs 20 and 30, which makes it a trunk:

```console
$ sudo config vlan member add -m 20,30 Ethernet4
```

Add VLAN 999 untagged on the same port so its native VLAN is the unused one:

```console
$ sudo config vlan member add -u 999 Ethernet4
```

Check the result. On EOS, `show vlan` and `show interfaces trunk` list VLANs, ports, and each trunk's allowed and native VLANs. On SONiC, show each VLAN's ports and tagging mode:

```console
$ show vlan brief
```

To route between VLANs, give a VLAN an SVI with the gateway address: on EOS, `interface Vlan20` with `ip address 198.51.100.1/24` and `ip routing` enabled. On SONiC:

```console
$ sudo config interface ip add Vlan20 198.51.100.1/24
```

## Bundle Links With LACP and MLAG

One cable is one failure. Link aggregation bundles several links into one logical link that spreads traffic and survives a single cable, optic or port failing.

A **LAG** (link aggregation group: a port-channel on EOS, a PortChannel on SONiC, a bond on Linux) makes several links between two devices act as one. **LACP** (Link Aggregation Control Protocol, IEEE 802.1AX) lets both ends agree which links belong; a link joins only when both agree, so a miscabled link stays out. Always use LACP in `active` mode. A static bundle (no LACP) forwards on a miscabled link and causes loops or silently dropped traffic.

A LAG does not make one flow faster: a hash of addresses and ports picks one member per flow, so many flows spread across members but one TCP connection uses one link.

**MLAG** (multi-chassis link aggregation) lands the links of one bundle on two switches that present themselves to the host as one LACP partner. The host sees an ordinary bond, and the pair survives losing a whole switch. The switches synchronize MAC and LACP state over a **peer link** and watch each other over a keepalive. Vendors name the same idea differently: MLAG on Arista EOS, vPC (virtual Port Channel) on Cisco NX-OS, VLT (Virtual Link Trunking) on Dell OS10, and MCLAG on SONiC.

Bundle two ports into port-channel 10 and run LACP. Arista EOS configuration:

```text
! Arista EOS
interface Ethernet2
   channel-group 10 mode active
interface Ethernet3
   channel-group 10 mode active
!
interface Port-Channel10
   description k8s-01-bond
   switchport mode trunk
   switchport trunk native vlan 999
   switchport trunk allowed vlan 20,30
```

On community SONiC, create the PortChannel (named `PortChannel` plus up to four digits), then add each member:

```console
$ sudo config portchannel add PortChannel0010
```

Add the first member port:

```console
$ sudo config portchannel member add PortChannel0010 Ethernet4
```

Repeat for the second member. Then put the VLANs on the PortChannel, not on its member ports. This makes the PortChannel a tagged member of VLANs 20 and 30:

```console
$ sudo config vlan member add -m 20,30 PortChannel0010
```

For an EOS MLAG pair, both switches carry a peer VLAN (4094 here, used only for the traffic between the two switches) over the peer-link port-channel, and an `mlag configuration` block names the domain, local interface, peer address and peer link. The peer link here is two ports, `Ethernet49` and `Ethernet50`, cabled straight to the same ports on the other switch. The `peer-address heartbeat` line sends a second keepalive to the peer's management address in the `MGMT` VRF from [Reach the Switch](#reach-the-switch), and `dual-primary detection` shuts the secondary's ports if the peer link fails while that heartbeat still answers. Each host-facing port-channel gets the same `mlag` ID on both switches:

```text
! Arista EOS, switch tor-a (tor-b mirrors it with the addresses swapped)
interface Ethernet49
   channel-group 1000 mode active
interface Ethernet50
   channel-group 1000 mode active
!
vlan 4094
   name mlag-peer
   trunk group MLAG
no spanning-tree vlan-id 4094
!
interface Port-Channel1000
   description mlag-peer-link
   switchport mode trunk
   switchport trunk group MLAG
!
interface Vlan4094
   ip address 10.255.255.0/31
!
mlag configuration
   domain-id tor-pair
   local-interface Vlan4094
   peer-address 10.255.255.1
   peer-link Port-Channel1000
   peer-address heartbeat 192.0.2.12 vrf MGMT
   dual-primary detection delay 10 action errdisable all-interfaces
!
interface Port-Channel10
   mlag 10
```

Community SONiC runs MCLAG in the `iccpd` container, which is disabled by default. Enable it on both switches:

```console
$ sudo config feature state iccpd enabled
```

The MCLAG domain needs a peer link that already exists: create `PortChannel1000` and add its member ports on both switches the same way as `PortChannel0010` above, and give each switch its local address (10.255.255.0 and 10.255.255.1 here) on a link both can reach. The MCLAG keepalive runs between those two addresses, so route them over a path other than the peer link if you want the keepalive to survive a peer-link failure; check your build's MCLAG documentation for the options it supports. An MCLAG domain takes an ID, the local and peer addresses and the peer link:

```console
$ sudo config mclag add 1 10.255.255.0 10.255.255.1 PortChannel1000
```

Add the host-facing PortChannel to the MCLAG domain:

```console
$ sudo config mclag member add 1 PortChannel0010
```

Verify on EOS with `show mlag` (pair state), `show mlag config-sanity` (settings that differ between the two switches) and `show port-channel summary` (bundles and members). On SONiC, read the MCLAG state; `The MCLAG's keepalive is: OK` means the peers see each other:

```console
$ mclagdctl -i 1 dump state
```

List the PortChannels on SONiC. Each member shows `(S)` when LACP selected it and `(D)` when it did not:

```console
$ show interfaces portchannel
```

On the host, both bond links must report the same LACP partner system MAC, the pair's shared identity:

```console
$ cat /proc/net/bonding/bond0
```

Two rules keep a pair healthy. First, the peer link carries traffic when a host loses a link, so bundle at least two ports and size it like an uplink. Second, send the keepalive over a separate path, usually the management network. If the peer link fails while the keepalive still works, each switch knows the other is alive and they do not both act as primary (a failure called split brain). Before you attach any host bundle, confirm the peer link is up with all its members and that each switch reaches the other's keepalive address over the separate path; on EOS, `show mlag detail` reports the heartbeat state.

### Let a Bonded Node Boot From the Network

A new node often installs its operating system with PXE (Preboot Execution Environment), the network boot built into server firmware. Firmware cannot run LACP, so a port that belongs to an LACP bundle stays down while the firmware waits for an address, and the PXE boot times out. **LACP fallback** fixes this: when no LACP partner answers before a timeout, the switch brings a member port up without LACP. When the installed operating system starts its bond and sends LACP, the port returns to the bundle.

On Arista EOS, set fallback on the port-channel. In `individual` mode each member comes up as an ordinary port with its own interface configuration, so the member port must carry the provisioning network untagged. The timeout is in seconds:

```text
! Arista EOS
interface Port-Channel10
   port-channel lacp fallback individual
   port-channel lacp fallback timeout 30
```

On community SONiC, fallback is an option of the command that creates the PortChannel, so use this command in place of the plain `config portchannel add` shown earlier. The command fails if the PortChannel already exists. In fallback mode SONiC makes one member port active:

```console
$ sudo config portchannel add PortChannel0010 --fallback true
```

The [Servers and Out-of-Band Management Field Manual](/docs/servers_oob/) covers the PXE side of the boot.

## Stop Loops With Spanning Tree

Redundant cables between switches are good for availability, but they create loops. Ethernet frames have no time-to-live field, so a frame in a layer 2 loop circles forever. Every broadcast copies itself again at each switch until links and CPUs saturate, and the VLAN stops working within seconds. Spanning tree prevents this by turning off the redundant paths until they are needed.

In **Spanning Tree Protocol** (STP), switches exchange BPDUs (bridge protocol data units) and elect a **root bridge**, the lowest bridge ID: a priority (default 32768, in steps of 4096) followed by the MAC address. Every other switch keeps its best path to the root and blocks redundant ports, leaving a loop-free tree. When a link fails, a blocked port opens.

The versions you meet:

| Protocol | Behavior |
| --- | --- |
| STP | The original; tens of seconds to converge (agree on a new tree) after a change. |
| RSTP (Rapid STP) | Converges in seconds or less on point-to-point links; compatible with STP. |
| MSTP (Multiple STP) | RSTP with several trees, each serving a group of VLANs; instance 0 is the common tree. |
| Rapid PVST+ | One RSTP tree per VLAN; a Cisco protocol that EOS and SONiC also implement. |

Use RSTP or MSTP. Three features make spanning tree safe at the edge:

- **Edge ports** (`portfast` on EOS). A host port goes straight to forwarding instead of waiting, so PXE boots and DHCP do not time out.
- **BPDU guard.** An edge port that receives a BPDU is shut down (error-disabled). Hosts never send BPDUs, so one means a switch or a loop; BPDU guard turns a potential outage into one dead port.
- **Root guard.** A port that receives a BPDU claiming a better root is blocked. Use it on ports facing switches you do not control, so they cannot take over as root.

Set the root deliberately: with every priority at 32768, the lowest MAC wins, perhaps an old edge switch. Give your top-of-rack pair priority 4096, the same on both members.

Arista EOS configuration: MSTP, a low root priority, BPDU guard on all edge ports, a host port as an edge port, and root guard toward a downstream switch:

```text
! Arista EOS
spanning-tree mode mstp
spanning-tree mst 0 priority 4096
spanning-tree edge-port bpduguard default
!
interface Ethernet1
   spanning-tree portfast
!
interface Ethernet48
   description downstream-switch
   spanning-tree guard root
```

On community SONiC, enable MSTP globally:

```console
$ sudo config spanning-tree enable mst
```

Mark a host-facing port as an edge port:

```console
$ sudo config spanning-tree interface edge_port enable Ethernet0
```

Turn on BPDU guard for the same port; `--shutdown` disables the port when a BPDU arrives:

```console
$ sudo config spanning-tree interface bpdu-guard enable --shutdown Ethernet0
```

Enable root guard on a port facing a downstream switch:

```console
$ sudo config spanning-tree interface root_guard enable Ethernet48
```

`show spanning-tree` on either OS shows the root bridge ID and each port's role and state. On EOS, `errdisable recovery cause bpduguard` re-enables guarded ports after an interval; leave it off until you have found the loop, or the port goes up and down repeatedly. [A Port Shut Itself Down](#a-port-shut-itself-down) covers recovery.

## Set MTU End to End

The MTU (maximum transmission unit) is the largest packet a link carries unfragmented. The [Networking Field Manual](/docs/networking/) explains it on the host; here, the switches in the middle must agree with the hosts on every hop.

Standard Ethernet carries a 1500-byte payload. A **jumbo frame** carries more, usually 9000 bytes, which cuts per-packet overhead for storage and bulk transfers and leaves room for overlay headers. Jumbo frames are not in IEEE 802.3, so vendor maximums differ (9100, 9214 and 9216 are common). Vendors also differ in whether the number includes the Ethernet header, so equal numbers on a host and a switch do not prove that they match. The ping test at the end of this section does.

The rule is absolute: **every device on the path must accept the largest frame any sender uses.** Switches drop oversized frames silently. They send no ICMP (Internet Control Message Protocol) "fragmentation needed" message, so small packets work and large ones vanish. Hosts at 9000 with one switch left at 1500 fail for every large packet.

Practical settings:

- **Hosts:** 9000, or 1500 if any hop cannot carry jumbo frames.
- **Switch ports and port-channels:** the platform maximum (SONiC platforms commonly report 9100). Higher than the hosts costs nothing.
- **Routed interfaces and SVIs:** 9000, like the hosts, because routing compares packet size against this value.
- **Anything you do not control** (a provider link, a firewall, a VPN): assume 1500.

If you cannot prove every hop, stay at 1500 everywhere. A network at 1500 everywhere works. A network where only some hops carry jumbo frames fails in ways that are hard to diagnose.

Set the MTU on a port. Arista EOS configuration:

```text
! Arista EOS
interface Port-Channel10
   mtu 9214
interface Vlan20
   mtu 9000
```

On community SONiC:

```console
$ sudo config interface mtu Ethernet4 9100
```

Some platforms pass jumbo frames on switched ports by default and apply `mtu` only to routed interfaces, so read the MTU each port reports (`show interfaces` on EOS, `show interfaces status` on SONiC). Then prove the path with a don't-fragment ping (`-M do` forbids any router from splitting the packet); a 9000-byte IPv4 packet holds 8972 bytes of ICMP payload (minus 20 for IP and 8 for ICMP):

```console
$ ping -c 3 -M do -s 8972 198.51.100.12
```

If it fails while `-s 1472` succeeds, the larger packet does not cross this path. That does not prove the limit is exactly 1500: read the error ping prints, check interface MTUs and error counters along the path, and narrow the size between the two probes to find the real threshold.

## Find What Is Plugged Where With LLDP

Most switch problems start with one question: which device is on the other end of this cable? LLDP answers it without a trip to the rack. **LLDP** (Link Layer Discovery Protocol, IEEE 802.1AB) has every device announce its system name, port, management address and capabilities out each port, every 30 seconds by default. LLDP frames never cross more than one link, so each neighbor entry describes exactly one cable.

On EOS, `show lldp neighbors` lists them. On community SONiC, list neighbors one line per port:

```console
$ show lldp table
```

Run LLDP on your Linux hosts too, with the `lldpd` package, so switches learn host names. Ask what each host interface sees:

```console
$ sudo lldpcli show neighbors
```

The output names the switch and port for each NIC (network interface card). It shows at once when both links of a bond land on the same switch. LLDP announces names to anyone on the link, so turn it off on ports facing networks you do not trust.

## Protect Access Ports

Access ports are where untrusted things plug in. These features limit what one port can do to everything else; their syntax varies most by platform, so this section stays vendor neutral.

**Port security** caps the MAC addresses a port may learn and acts on the excess: drop new MACs, drop and log, or disable the port. A server port shows one MAC per NIC; fifty means a switch or bridge behind it. Hypervisor and Kubernetes node ports can carry a MAC per VM or pod, so size the limit to the host or leave it off.

**Access control lists** (ACLs) are ordered permit and deny rules on addresses, protocols and ports, applied to an interface in one direction. Switch ACLs run in hardware at line rate but are stateless: permitting a connection out does not permit its replies back. Typical uses: permit only the management subnet into the BMC VLAN, only administrators into the management plane, and only the node subnet into the storage VLAN. Switch ACLs are a second layer of defense, not the only one; the [Kubernetes Security Field Manual](/docs/kubernetes_security/) covers policy in the cluster.

**DHCP snooping** stops rogue DHCP servers. Ports toward real DHCP servers (usually uplinks) are **trusted**; DHCP offers and acknowledgments arriving on any other port are dropped. The switch also records which IP it saw leased to which MAC, port and VLAN, and two features use that table: dynamic ARP inspection drops ARP replies that do not match, and IP source guard drops packets with unmatched source addresses. Some OSes implement only DHCP option 82 insertion, where the switch adds the port and VLAN to each DHCP request but drops nothing. Confirm your OS implements the full feature before relying on it.

**Storm control** caps broadcast, multicast or unknown-unicast traffic per port, limiting a loop's damage while spanning tree reacts.

Shut down and describe every unused port and park it in an unused VLAN, so a stray laptop reaches nothing.

## Deploy NetBox as the Network Source of Truth

This section and [Manage Switch Configuration as Code](#manage-switch-configuration-as-code) are optional: if you configure a few switches by hand, skip to [Design a Top-of-Rack Pair for a Small Kubernetes Cluster](#design-a-top-of-rack-pair-for-a-small-kubernetes-cluster). So far you have typed configuration into each switch by hand. With more than a few switches, the hand-typed copies drift apart, and nobody can say which one is correct. A **source of truth** fixes this: one system records what the network should look like, and automation makes the switches match it.

Switches are configured over SSH or an API, not installed with Helm or Compose, so this section deploys that source of truth: **NetBox**, an open source application for documenting and modeling networks. NetBox records racks, devices, interfaces, cables, VLANs and IP addresses, and serves them over REST and GraphQL APIs. For example, a VLAN exists because someone added it to NetBox; a playbook makes the switches match.

NetBox is a Django (Python web framework) application with a PostgreSQL database, a Redis-compatible store (Valkey here) for its cache and task queue, and a worker for background jobs. Pick Kubernetes if you run a cluster that does not depend on the switches NetBox documents, and Compose for a single management host.

### On Kubernetes With Helm

Choose Helm for an existing cluster. The NetBox community publishes the official chart, [`netbox/netbox` on Artifact Hub](https://artifacthub.io/packages/helm/netbox/netbox), from the [netbox-community/netbox-chart](https://github.com/netbox-community/netbox-chart) repository. Chart 8.4.7 installs NetBox 4.7.7 and, by default, bundled PostgreSQL and Valkey from Bitnami subcharts.

Add the chart repository:

```console
$ helm repo add netbox https://charts.netbox.oss.netboxlabs.com/
```

Update it:

```console
$ helm repo update netbox
```

The same chart is published at `oci://ghcr.io/netbox-community/netbox-chart/netbox` for registry-based installs.

Save a `values.yaml` with the settings you change:

```yaml
# values.yaml
superuser:
  name: admin                       # first administrator account
  email: admin@example.com
  # password is left empty: the chart generates one into the netbox-superuser Secret
allowedHosts:
  - netbox.example.test             # names NetBox answers on; "*" is the chart default
loginRequired: true                 # no anonymous read access to your network data
persistence:
  enabled: false                    # media uploads only; use the chart's S3 storage for production
resources:
  requests:
    cpu: 250m
    memory: 512Mi
postgresql:
  enabled: true                     # bundled database for a lab; use an external one in production
valkey:
  enabled: true                     # bundled cache and task queue
  architecture: standalone          # one Valkey pod instead of a primary and replicas
worker:
  enabled: true                     # background jobs: webhooks, scripts, reports
```

Install the pinned chart into its own namespace:

```console
$ helm upgrade --install netbox netbox/netbox --version 8.4.7 --namespace netbox --create-namespace -f values.yaml
```

The first start runs database migrations for a few minutes. Wait for the web Deployment to roll out, then check that the worker, PostgreSQL and Valkey pods are ready with `kubectl -n netbox get pods`:

```console
$ kubectl -n netbox rollout status deployment/netbox --timeout=10m
```

Read the generated administrator password from its Secret:

```console
$ kubectl -n netbox get secret netbox-superuser -o jsonpath='{.data.password}' | base64 -d
```

Forward the Service to your workstation:

```console
$ kubectl -n netbox port-forward svc/netbox 8080:80
```

In a second terminal, request the login page, which the readiness probe also checks. NetBox answers `400` for names outside `allowedHosts`, so send the configured name; `200` means it is serving:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: netbox.example.test' http://127.0.0.1:8080/login/
```

### On Kubernetes With Manifests

The project ships no hand-written manifests; the chart is its Kubernetes path. If your GitOps tooling applies plain YAML, render the chart and commit the output, so the reviewed file is what runs. With the lab `values.yaml` above, the render contains credentials: the chart writes the generated session key, API token pepper, administrator password and API token into Secret manifests as base64, which anyone who can read the repository can decode, and a later render generates new random values. Before you render for Git, create those Secrets outside Git and point the chart at them with `existingSecret` (keys `secret_key` and `api_token_peppers`) and `superuser.existingSecret`. Use an external database and Valkey with `externalDatabase.existingSecretName`, `tasksDatabase.existingSecretName` and `cachingDatabase.existingSecretName`, or the bundled subcharts' own existing-Secret settings. If Secrets must live in Git, encrypt them with your GitOps tooling's approved mechanism (the [Secrets Field Manual](/docs/secrets/) compares the options). Rotate credentials as a separate, deliberate change, not as a side effect of re-rendering.

Render the chart:

```console
$ helm template netbox netbox/netbox --version 8.4.7 --namespace netbox -f values.yaml > netbox-rendered.yaml
```

Create the namespace the rendered objects belong in:

```console
$ kubectl create namespace netbox
```

Check the rendered file against the API server without changing anything:

```console
$ kubectl apply --dry-run=server -n netbox -f netbox-rendered.yaml
```

Apply it to the namespace when the dry run is clean:

```console
$ kubectl apply -n netbox -f netbox-rendered.yaml
```

Before you commit, search the rendered file for `kind: Secret` and confirm no credential data remains. Re-render and review the diff after every values or chart change; the [Argo CD Field Manual](/docs/argocd/) covers GitOps delivery.

### With Docker Compose

Choose Compose for a single management host on the out-of-band network. The project-maintained setup is [netbox-docker](https://github.com/netbox-community/netbox-docker), whose quick start clones its `release` branch. The file below follows the netbox-docker 5.1.2 layout in one self-contained `compose.yaml`: NetBox, its worker, PostgreSQL, and Valkey for the task queue and the cache.

Create a `.env` file beside it with your own secrets, kept out of version control. `SECRET_KEY` and `API_TOKEN_PEPPER` need at least 50 random characters each (`openssl rand -base64 48` makes one).

```ini
# .env
DB_PASSWORD=<database-password>
VALKEY_PASSWORD=<queue-password>
VALKEY_CACHE_PASSWORD=<cache-password>
SECRET_KEY=<50-or-more-random-characters>
API_TOKEN_PEPPER=<50-or-more-random-characters>
SUPERUSER_PASSWORD=<admin-password>
```

Save the Compose file:

```yaml
# compose.yaml
x-netbox: &netbox
  image: docker.io/netboxcommunity/netbox:v4.7.7-5.1.2
  user: "netbox:root"
  restart: unless-stopped
  environment: &netbox-env
    DB_HOST: postgres
    DB_NAME: netbox
    DB_USER: netbox
    DB_PASSWORD: ${DB_PASSWORD:?set DB_PASSWORD in .env}
    REDIS_HOST: valkey
    REDIS_PASSWORD: ${VALKEY_PASSWORD:?set VALKEY_PASSWORD in .env}
    REDIS_CACHE_HOST: valkey-cache
    REDIS_CACHE_PASSWORD: ${VALKEY_CACHE_PASSWORD:?set VALKEY_CACHE_PASSWORD in .env}
    SECRET_KEY: ${SECRET_KEY:?set SECRET_KEY in .env}
    API_TOKEN_PEPPER_1: ${API_TOKEN_PEPPER:?set API_TOKEN_PEPPER in .env}
    ALLOWED_HOSTS: "netbox.example.test localhost"
    LOGIN_REQUIRED: "true"
  volumes:
    - netbox-media:/opt/netbox/netbox/media

services:
  netbox:
    <<: *netbox
    environment:
      <<: *netbox-env
      SKIP_SUPERUSER: "false"
      SUPERUSER_NAME: admin
      SUPERUSER_EMAIL: admin@example.com
      SUPERUSER_PASSWORD: ${SUPERUSER_PASSWORD:?set SUPERUSER_PASSWORD in .env}
    ports:
      - "127.0.0.1:8000:8080"
    depends_on:
      postgres:
        condition: service_healthy
      valkey:
        condition: service_healthy
      valkey-cache:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "/opt/netbox/health.sh"]
      start_period: 120s
      interval: 15s
      timeout: 3s

  netbox-worker:
    <<: *netbox
    command: ["/opt/netbox/venv/bin/python", "/opt/netbox/netbox/manage.py", "rqworker"]
    depends_on:
      netbox:
        condition: service_healthy
    healthcheck:
      test: ["CMD-SHELL", "ps -aux | grep -v grep | grep -q rqworker || exit 1"]
      start_period: 20s
      interval: 15s
      timeout: 3s

  postgres:
    image: docker.io/library/postgres:18.7-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: netbox
      POSTGRES_USER: netbox
      POSTGRES_PASSWORD: ${DB_PASSWORD:?set DB_PASSWORD in .env}
    volumes:
      - netbox-postgres:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -q -d netbox -U netbox"]
      start_period: 20s
      interval: 10s
      timeout: 5s
      retries: 5

  valkey:
    image: docker.io/valkey/valkey:9.1.5-alpine
    restart: unless-stopped
    command: ["sh", "-c", "valkey-server --appendonly yes --requirepass \"$$VALKEY_PASSWORD\""]
    environment:
      VALKEY_PASSWORD: ${VALKEY_PASSWORD:?set VALKEY_PASSWORD in .env}
    volumes:
      - netbox-valkey:/data
    healthcheck:
      test: ["CMD-SHELL", "valkey-cli -a \"$$VALKEY_PASSWORD\" --no-auth-warning ping | grep -q PONG"]
      interval: 5s
      timeout: 3s
      retries: 5

  valkey-cache:
    image: docker.io/valkey/valkey:9.1.5-alpine
    restart: unless-stopped
    command: ["sh", "-c", "valkey-server --requirepass \"$$VALKEY_PASSWORD\""]
    environment:
      VALKEY_PASSWORD: ${VALKEY_CACHE_PASSWORD:?set VALKEY_CACHE_PASSWORD in .env}
    volumes:
      - netbox-valkey-cache:/data
    healthcheck:
      test: ["CMD-SHELL", "valkey-cli -a \"$$VALKEY_PASSWORD\" --no-auth-warning ping | grep -q PONG"]
      interval: 5s
      timeout: 3s
      retries: 5

volumes:
  netbox-media:
  netbox-postgres:
  netbox-valkey:
  netbox-valkey-cache:
```

Validate the file and the `.env` values before starting anything:

```console
$ docker compose config --quiet
```

Start the stack and wait until every health check passes. The first start runs migrations and creates the `admin` account:

```console
$ docker compose up -d --wait
```

List the services and their health:

```console
$ docker compose ps
```

Prove NetBox answers on the loopback port. The netbox-docker configuration always allows the name `localhost`:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8000/login/
```

A `200` means NetBox is serving. Automation needs an API token. Ask NetBox to issue one for the `admin` account:

```console
$ curl -s -X POST http://localhost:8000/api/users/tokens/provision/ -H 'Content-Type: application/json' -H 'Accept: application/json' -d '{"username":"admin","password":"<admin-password>"}'
```

The response holds a `key` and a `token`; clients send `Authorization: Bearer nbt_<key>.<token>` (the v2 token format of NetBox 4.5 and later). Give routine automation its own, less privileged user.

### Push a VLAN From NetBox With Ansible

With NetBox running, add the rack's VLANs to a NetBox VLAN group (slug `tor-lab` here) and let a playbook make the switches match. The [Ansible Field Manual](/docs/ansible/) covers Ansible itself. Network modules run on the control node and reach the device over SSH (`ansible.netcommon.network_cli`), with the platform chosen by `ansible_network_os`. Pin the collections:

```yaml
# requirements.yml
collections:
  - name: netbox.netbox
    version: "3.24.0"
  - name: ansible.netcommon
    version: "8.8.0"
  - name: arista.eos
    version: "12.3.0"
  - name: dellemc.enterprise_sonic
    version: "4.1.0"
```

Install them:

```console
$ ansible-galaxy collection install -r requirements.yml
```

The NetBox lookup needs the `pynetbox` library in Ansible's Python environment:

```console
$ python3 -m pip install pynetbox==7.9.0
```

The inventory has an EOS pair and one switch running an enterprise SONiC distribution, which the `dellemc.enterprise_sonic` collection manages:

```yaml
# inventory.yml
tor:
  children:
    tor_eos:
      hosts:
        tor-a.example.test:
        tor-b.example.test:
      vars:
        ansible_network_os: arista.eos.eos
        ansible_become: true
        ansible_become_method: enable
    tor_sonic:
      hosts:
        tor-c.example.test:
      vars:
        ansible_network_os: dellemc.enterprise_sonic.sonic
  vars:
    ansible_connection: ansible.netcommon.network_cli
    ansible_user: netops
```

The playbook reads the group's active VLANs from NetBox once, then merges them on each switch with the platform's VLAN module. `state: merged` adds and updates but never deletes; `state: overridden` also removes VLANs NetBox does not list, which is right only once NetBox is complete.

```yaml
# push_vlans.yml
- name: Read the intended VLANs from NetBox
  hosts: localhost
  gather_facts: false
  vars:
    vlan_group: tor-lab   # NetBox VLAN group slug for this rack
  tasks:
    - name: Query active VLANs in the group
      ansible.builtin.set_fact:
        netbox_vlans: >-
          {{ query('netbox.netbox.nb_lookup', 'vlans',
                   api_filter='group=' ~ vlan_group ~ ' status=active') }}

    - name: Build the VLAN list the switch modules expect
      ansible.builtin.set_fact:
        intended_vlans: "{{ intended_vlans | default([]) + [{'vlan_id': item.value.vid, 'name': item.value.name}] }}"
        intended_vlans_sonic: "{{ intended_vlans_sonic | default([]) + [{'vlan_id': item.value.vid, 'description': item.value.name}] }}"
      loop: "{{ netbox_vlans }}"
      loop_control:
        label: "{{ item.value.vid }} {{ item.value.name }}"

- name: Push the VLANs to the top-of-rack switches
  hosts: tor
  gather_facts: false
  vars:
    intended_vlans: "{{ hostvars['localhost']['intended_vlans'] | default([]) }}"
    intended_vlans_sonic: "{{ hostvars['localhost']['intended_vlans_sonic'] | default([]) }}"
  tasks:
    - name: Merge VLANs on Arista EOS
      arista.eos.eos_vlans:
        config: "{{ intended_vlans }}"
        state: merged
      register: eos_vlan_result
      when: ansible_network_os == 'arista.eos.eos'

    - name: Merge VLANs on Enterprise SONiC
      dellemc.enterprise_sonic.sonic_vlans:
        config: "{{ intended_vlans_sonic }}"
        state: merged
      register: sonic_vlan_result
      when: ansible_network_os == 'dellemc.enterprise_sonic.sonic'

    - name: Save the running configuration on Arista EOS
      arista.eos.eos_config:
        save_when: always
      when:
        - ansible_network_os == 'arista.eos.eos'
        - eos_vlan_result is changed

    - name: Save the running configuration on Enterprise SONiC
      dellemc.enterprise_sonic.sonic_config:
        save: true
      when:
        - ansible_network_os == 'dellemc.enterprise_sonic.sonic'
        - sonic_vlan_result is changed
```

The last two tasks copy the running configuration to the startup configuration, so the VLANs survive a reboot. They run only when the merge changed something, so an unchanged run stays unchanged. A save also keeps any other unsaved change someone made on that switch, so review the `--diff` output first. Reload a lab switch once and confirm the VLANs come back before you trust the save on a platform.

The lookup reads the NetBox URL and token from the environment. Set the URL:

```console
$ export NETBOX_API=https://netbox.example.test
```

Set the token from a file rather than typing it into shell history:

```console
$ export NETBOX_TOKEN="$(cat ~/.config/netbox/token)"
```

Preview the change without applying it; `--check` asks each module what it would change and `--diff` prints it:

```console
$ ansible-playbook -i inventory.yml push_vlans.yml --check --diff
```

Run it for real:

```console
$ ansible-playbook -i inventory.yml push_vlans.yml
```

A second run reports `changed=0` on every switch. That confirms every VLAN in the NetBox group exists on the switches with the right name. It does not prove the switches hold no extra VLANs, because `state: merged` never removes any, or that the rest of their configuration matches NetBox.

These steps are a lab starting point. For production, run PostgreSQL outside the stack with backups you have restored (the [Databases Field Manual](/docs/databases/) and [Backup and Recovery Field Manual](/docs/backup_recovery/)), put TLS in front (the [TLS Certificates Field Manual](/docs/tls_certificates/)), keep passwords, keys and tokens in a secret store (the [Secrets Field Manual](/docs/secrets/)), and run two or more web replicas on Kubernetes.

## Manage Switch Configuration as Code

NetBox and one playbook prove the idea; this section makes it a practice, so a change is a reviewed commit rather than a remembered CLI session.

NetBox holds intent and is the one place people edit. Git holds playbooks, templates and configuration backups under review (the [Git Field Manual](/docs/git/) covers the workflow). Ansible collections push changes per platform, and NAPALM, a Python library and CLI, gives one API across vendors for reading state and previewing diffs.

**Start with resource modules.** A resource module manages one part of the configuration (VLANs, LAG membership) and cannot remove settings it does not know about. Generating and replacing whole configurations from templates is more complete but needs every setting modeled; Arista AVD does this for EOS.

**Back up and diff.** `ansible.netcommon.cli_backup` saves a device's running configuration to a file. A nightly job that commits every switch's backup to Git detects drift (differences between the switch and the reviewed configuration): any diff that did not come through review was made by hand. Oxidized (0.38.1), an open source configuration backup tool, does the same on a schedule for many vendors.

**Preview with NAPALM.** NAPALM's core drivers are `eos`, `junos`, `iosxr_netconf`, `iosxr`, `nxos`, `nxos_ssh` and `ios`; SONiC relies on community drivers. Its `napalm` command shows the diff a configuration file would make without applying it:

```console
$ napalm --user netops --vendor eos tor-a.example.test configure --strategy merge --dry-run vlans.cfg
```

Read LLDP neighbors in the same structured form on every vendor:

```console
$ napalm --user netops --vendor eos tor-a.example.test call get_lldp_neighbors
```

Compare that output with NetBox's cable records, and you have an automated cabling audit.

**Change safely.** Change one switch of a pair, verify, then the other, with a console or out-of-band session open. Where supported, use a confirmed commit (EOS configuration sessions with `commit timer`, Junos `commit confirmed`). The switch rolls the change back unless you confirm it in time, so a change that cuts off your access undoes itself.

## Design a Top-of-Rack Pair for a Small Kubernetes Cluster

Here the parts come together: a rack of Kubernetes nodes that survives losing any one cable, port or switch.

The layout:

| Element | Design |
| --- | --- |
| Switches | Two top-of-rack (ToR) switches, `tor-a` and `tor-b`, as an MLAG pair; keepalive over the management network. |
| Nodes | Two data NICs, one to each ToR, in an LACP bond (Linux mode `802.3ad`) on an MLAG port-channel. |
| BMCs | One access port per node in VLAN 10. |
| VLANs | 20 (nodes and Kubernetes API) and 30 (storage) tagged on the bonds; native VLAN 999. |
| Gateway | A VLAN 20 SVI on both switches sharing one virtual address (`ip virtual-router address` on EOS; VRRP, the Virtual Router Redundancy Protocol, is the standard alternative). |
| Uplinks | A routed link from each ToR to the core, or an MLAG port-channel to an upstream pair. |
| MTU and STP | As in the earlier sections: jumbo end to end or 1500 everywhere; the pair as root with BPDU guard on edge ports. |

The figure shows how the pieces connect: every node bonds to both switches, and the switches back each other up over the peer link.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/network_switches-light.svg" alt="A top-of-rack pair for a small Kubernetes cluster in three lanes: upstream, the ToR pair, and the nodes. Two switches, tor-a and tor-b, form an MLAG pair: they share MAC and LACP state over a peer link and check each other with a keepalive over the management network, not over the peer link. Each switch has its own uplink to the core. The node k8s-01 has two data links, one to each switch, bundled into one LACP bond, bond0, that carries VLAN 20 for nodes and the Kubernetes API and VLAN 30 for storage. Every other node is wired the same way, so the rack survives losing any one cable, port or switch." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/network_switches-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Each node's bond has one leg on each switch, so losing a cable, a port or a whole switch leaves the other leg carrying traffic. The keepalive runs over the management network, not the peer link, so each switch can tell a dead peer from a dead peer link.</figcaption>
</figure>

On each node, a netplan file builds the bond, its tagged VLANs and jumbo frames:

```yaml
# /etc/netplan/60-bond.yaml
network:
  version: 2
  ethernets:
    enp1s0f0: {}
    enp1s0f1: {}
  bonds:
    bond0:
      interfaces: [enp1s0f0, enp1s0f1]
      mtu: 9000
      parameters:
        mode: 802.3ad
        lacp-rate: fast
        mii-monitor-interval: 100
        transmit-hash-policy: layer3+4
  vlans:
    bond0.20:
      id: 20
      link: bond0
      mtu: 9000
      addresses: [198.51.100.11/24]
      routes:
        - to: default
          via: 198.51.100.1
    bond0.30:
      id: 30
      link: bond0
      mtu: 9000
      addresses: [203.0.113.11/24]
```

`transmit-hash-policy: layer3+4` spreads flows across both links. After applying it, `/proc/net/bonding/bond0` must show both links up with the same partner MAC.

**Where BGP fits.** A LoadBalancer Service needs an address the network routes to a healthy node. BGP (Border Gateway Protocol) is the routing protocol that carries such advertisements. With Cilium's BGP control plane (chart value `bgpControlPlane.enabled`, resources `CiliumBGPClusterConfig`, `CiliumBGPPeerConfig` and `CiliumBGPAdvertisement`), each node peers with both ToR switches over VLAN 20 and advertises the Service addresses it serves. On the switches, enable BGP, accept the node subnet as neighbors, and accept only the LoadBalancer address pool. The [Networking Field Manual](/docs/networking/) explains routing, and [Advertise Service Addresses With BGP](/docs/cilium/#advertise-service-addresses-with-bgp) in the Cilium Field Manual covers the cluster side.

**When to drop layer 2.** A VLAN stretched across a pair suits a rack or two. Larger clusters route to the host: each node runs BGP on two routed links, one per switch, with no MLAG and no spanning tree, at the cost of routing on every node.

## Lock Down the Management Plane

Anyone who logs in to a switch can move any VLAN, shut any port or copy traffic. Its management plane is a privileged path into the network, so harden it like a server (the [Linux Hardening Field Manual](/docs/linux_hardening/) covers hosts).

- **Turn off cleartext services.** Disable Telnet, HTTP management and SNMP (Simple Network Management Protocol, used for monitoring) versions 1 and 2c, which send passwords unencrypted. Use SSH, HTTPS APIs and SNMPv3. On EOS, `management api http-commands` takes `protocol https` and `no protocol http`. Recheck after upgrades, because defaults change.
- **Restrict who can connect.** Permit SSH and API access only from the administrators' subnet and the automation host: on EOS, `ip access-group <acl> in` under `management ssh`; on SONiC, a control-plane ACL (type `CTRLPLANE`, service `SSH`).
- **Use central AAA.** AAA (authentication, authorization and accounting) decides who logs in, what they may run, and records it. Point switches at a TACACS+ or RADIUS server (the two common AAA protocols) and keep one local emergency account for when that server is unreachable. On EOS, `aaa authentication login default group <group> local` falls back to local accounts; SONiC uses `config aaa` and `config tacacs`.
- **Send logs and time somewhere.** Configure NTP and central syslog; a rebooted switch loses its local log buffer.
- **Separate management from data.** Keep management in a management VRF on the out-of-band network.

## Upgrade and Run Disconnected

Switch firmware gets security fixes, and an upgrade reboots the switch. With an MLAG pair and dual-homed nodes, upgrade one switch at a time and nothing goes down.

The sequence for a pair:

1. Back up both configurations to Git, copy the new image to both switches, and verify its checksum.
2. Confirm the pair is healthy (`show mlag` on EOS, `mclagdctl -i 1 dump state` on SONiC) and every node bond has both links up.
3. Upgrade and reboot the secondary (the standby on SONiC); nodes forward through the primary.
4. Wait for the secondary to rejoin and every bond to show both links. After boot, MLAG holds host ports down for a reload delay (`reload-delay mlag` in the EOS `mlag configuration` block), so the switch learns its tables before it carries traffic.
5. Repeat on the primary (the active on SONiC).

Read the release notes for changed defaults and supported upgrade paths, and upgrade a lab pair first.

For a disconnected site, keep everything offline: OS images with checksums, the Ansible collections (`ansible-galaxy collection download` makes tarballs), the NetBox images in a local registry, and configuration backups. Keep the exact SONiC image for your hardware platform. The [Zarf Field Manual](/docs/zarf/) covers the Kubernetes side.

## Failure Modes and Fixes

Switch problems usually show up as host problems: a pod cannot pull an image, a node drops out of the cluster. Each entry below is named by what you see, lists the likely causes in order, and gives the switch counter or state that tells them apart.

### Large Transfers Stall but Small Ones Work

Symptom: ping, SSH and small requests work, but copies, image pulls, replication or TLS handshakes hang. Likely causes, in order: one hop has a smaller MTU than the hosts (a switch port, SVI or uplink left at 1500 while hosts use 9000), or an overlay did not reduce its MTU. Switches drop oversized frames silently.

Test with don't-fragment pings. If `-s 1472` passes and this fails, a hop is below 9000:

```console
$ ping -c 3 -M do -s 8972 198.51.100.12
```

Read the MTU on every port, port-channel and SVI on the path. Set jumbo frames on every hop, or return the hosts to 1500 if any hop cannot carry them. The [Networking Field Manual](/docs/networking/#large-transfers-hang-small-ones-work) covers the host side.

### Hosts in One VLAN Cannot Reach the Gateway

Symptom: hosts in one VLAN cannot ping their gateway while other VLANs work, and `ip neigh` shows the gateway `FAILED` or `INCOMPLETE`. Likely causes, in order: a trunk on the path does not allow the VLAN, the VLAN is missing on one switch, the native VLAN differs between a trunk's two ends, the host's tagging does not match the port mode, or the SVI is down because no port in the VLAN is up.

Check the VLAN and its ports on each switch on the path (`show vlan` and `show interfaces trunk` on EOS). On SONiC:

```console
$ show vlan brief
```

Compare allowed and native VLANs on both ends of every trunk, using LLDP to confirm you are reading the right port. Add the VLAN where it is missing, set the same unused native VLAN on both ends, and match host tagging to the port mode. If NetBox is the source of truth, fix it there and rerun the playbook.

### A Bond Runs on One Link or Not at All

Symptom: a node's bond shows one link down or idle, throughput is half of what you expect, or the bond has no connectivity at all. Likely causes, in order: one end is not running LACP (the switch port is not in the port-channel, or the host bond is in another mode), a cable lands on the wrong switch port, the two switches of an MLAG pair are not acting as one, or the links run at different speeds.

Read the bond from the host:

```console
$ cat /proc/net/bonding/bond0
```

Read the partner details for each link. A partner MAC of `00:00:00:00:00:00` means no LACP partner answered on that link. Two different partner MACs mean the links landed in two separate bundles, usually because the MLAG pair is not formed or the host-facing port-channels have different `mlag` IDs. On the switch, `show port-channel summary` on EOS and `show interfaces portchannel` on SONiC show which members LACP selected; a member marked `(D)` on SONiC was not selected. Check cabling with LLDP, put the port in the right port-channel, set the host bond to `802.3ad`, and match speed on both links.

### A Port Shut Itself Down

Symptom: a host port that worked is now down, and the switch reports it as error-disabled. Likely causes, in order: BPDU guard saw a BPDU (someone connected a switch, or a host is bridging two ports), port security saw too many MAC addresses, or a link-flap detection limit tripped.

List error-disabled ports and the reason on EOS with `show interfaces status errdisabled`. On SONiC, list the ports BPDU guard has shut:

```console
$ show spanning-tree bpdu_guard
```

Find and remove the cause first, or the port shuts down again. Then bring the port back. On EOS, run `shutdown` and then `no shutdown` on the interface. On SONiC, shut the port:

```console
$ sudo config interface shutdown Ethernet0
```

Bring it back up:

```console
$ sudo config interface startup Ethernet0
```

### Link Comes Up at 10 Mbps or Flaps

Symptom: a port links at 10 or 100 Mbps instead of gigabit or faster, or goes up and down while the host logs carrier changes. Likely causes, in order: a damaged cable (a broken pair often falls back to 10 or 100 Mbps), a dirty or incompatible optic, a speed or autonegotiation mismatch (one end fixed, the other auto), or mismatched forward error correction (FEC) on high-speed links.

Read the port's error counters; rising CRC (cyclic redundancy check) or input errors point to the physical layer. The command is the same on EOS and SONiC:

```console
$ show interfaces counters errors
```

Read what the host negotiated and its own error counters:

```console
$ sudo ethtool enp1s0f0
```

Read optic receive power (`show interfaces transceiver` on EOS, `show interfaces transceiver eeprom --dom <port>` on SONiC); a level far below its peers means a dirty or failing optic. Fix in order: replace the cable, clean or replace the optic, then match speed, autonegotiation and FEC on both ends.

### A New Switch Takes Down the Network

Symptom: someone plugs in a switch, a bridged host, or a cable between two wall ports, and a VLAN or the site stops. CPUs spike and logs show MAC addresses flapping (moving back and forth) between ports. Likely causes: a layer 2 loop through a port without spanning tree protection, or the new switch winning the root election and moving the tree's root to a slow link.

`show spanning-tree` on your ToR switches shows the root bridge ID; if it is not yours, the new device took over. MAC flapping messages name the ports involved. Disconnect the device first, then set your root priority to 4096, make host ports edge ports with BPDU guard, add root guard toward switches you do not control, and enable storm control on access ports.

### The MLAG Pair Is Inactive or Both Switches Act as Primary

Symptom: `show mlag` on EOS reports the pair inactive or the peer down, hosts lose connectivity when one switch fails, or both switches claim the primary role. Likely causes, in order: the peer link is down, the keepalive path is down or uses the wrong addresses, or the two switches disagree on a setting (VLANs, port-channel modes, MTU).

On EOS, list the settings that differ between the two switches:

```console
$ show mlag config-sanity
```

On SONiC, read the domain state; the keepalive line must read `OK`:

```console
$ mclagdctl -i 1 dump state
```

Bring the peer-link members up first, then check that each switch reaches the other's keepalive address. Make the settings that `config-sanity` lists identical on both switches.

### You Lost SSH to the Switch After a Change

Symptom: a change applied, and then the SSH session froze or new logins time out. Likely causes, in order: the change touched the management interface, its VRF, its route or the management ACL, or AAA now rejects your account.

If you committed the change in an EOS configuration session with `commit timer`, wait for the timer: the switch rolls the change back on its own. Otherwise connect to the console (see [Reach the Switch](#reach-the-switch)) and fix the setting there. On SONiC, if the change is not yet saved, reloading the saved configuration undoes it.

This command discards every unsaved change and restarts the switch services, which interrupts traffic through the switch. Run it from the console:

```console
$ sudo config reload -y
```

### The Console Shows Nothing or Unreadable Characters

Symptom: the serial session opens but stays blank or prints random characters. Likely causes, in order: the wrong baud rate, the wrong cable (a straight cable where the switch needs a rollover cable), or the wrong device name on your workstation.

Try 9600, then 115200, as the hardware guide states. Unplug and replug the adapter and list the devices again to find the one that appears:

```console
$ ls /dev/ttyUSB* /dev/ttyACM*
```

Press Enter a few times after connecting; many switches print nothing until they receive a character.

## Choosing a Switch Operating System

If you are buying switches, the operating system decides your support contract and which features you can rely on. The same switching chips run both kinds, so the choice is about support and features, not speed. Choose a **vendor OS** for one supplier of hardware and software, mature layer 2 features (MLAG, spanning tree, port security, DHCP snooping), or sites you cannot reach quickly. Choose **SONiC** for a mostly routed design on several manufacturers' hardware, with a team that tests each release; an enterprise distribution adds vendor support. Keep both switches of a pair on the same OS and version, and model the network in NetBox so the choice can change later.

## Quick Reference

The commands and values below are the ones explained in the body, gathered for quick lookup. Port names follow the examples in this manual.

| Task | Arista EOS | Community SONiC |
| --- | --- | --- |
| Create a VLAN | `vlan 20` | `sudo config vlan add 20` |
| Access port | `switchport mode access` and `switchport access vlan 10` | `sudo config vlan member add -u 10 Ethernet0` |
| Trunk port | `switchport mode trunk` and `switchport trunk allowed vlan 20,30` | `sudo config vlan member add -m 20,30 Ethernet4` |
| Native VLAN | `switchport trunk native vlan 999` | Untagged member: `sudo config vlan member add -u 999 Ethernet4` |
| LACP bundle | `channel-group 10 mode active` | `sudo config portchannel member add PortChannel0010 Ethernet4` |
| LACP fallback for PXE | `port-channel lacp fallback individual` | `sudo config portchannel add PortChannel0010 --fallback true` |
| MLAG member | `mlag 10` on the port-channel | `sudo config mclag member add 1 PortChannel0010` |
| STP mode | `spanning-tree mode mstp` | `sudo config spanning-tree enable mst` |
| Edge port | `spanning-tree portfast` | `sudo config spanning-tree interface edge_port enable Ethernet0` |
| BPDU guard | `spanning-tree edge-port bpduguard default` | `sudo config spanning-tree interface bpdu-guard enable --shutdown Ethernet0` |
| Root guard | `spanning-tree guard root` | `sudo config spanning-tree interface root_guard enable Ethernet48` |
| MTU | `mtu 9214` | `sudo config interface mtu Ethernet4 9100` |
| Bring back an error-disabled port | `shutdown`, then `no shutdown` | `sudo config interface shutdown Ethernet0`, then `sudo config interface startup Ethernet0` |
| Save | `write memory` | `sudo config save -y` |

| Question | Arista EOS | Community SONiC |
| --- | --- | --- |
| What is cabled where? | `show lldp neighbors` | `show lldp table` |
| Which VLANs on which ports? | `show interfaces trunk` | `show vlan brief` |
| Is the bundle up? | `show port-channel summary` | `show interfaces portchannel` |
| Is the MLAG pair healthy? | `show mlag` and `show mlag config-sanity` | `mclagdctl -i 1 dump state` |
| Who is the spanning tree root? | `show spanning-tree` | `show spanning-tree` |
| Which ports are error-disabled? | `show interfaces status errdisabled` | BPDU guard only: `show spanning-tree bpdu_guard` |
| Physical errors? | `show interfaces counters errors` | `show interfaces counters errors` |

| Host Check | Command |
| --- | --- |
| Bond members and LACP partner | `cat /proc/net/bonding/bond0` |
| Which switch port each NIC reaches | `sudo lldpcli show neighbors` |
| Path carries 9000-byte packets | `ping -c 3 -M do -s 8972 <address>` |
| Negotiated speed and NIC errors | `sudo ethtool <interface>` |

| Value | Setting |
| --- | --- |
| Console default | 9600 baud, 8N1, no flow control (some models 115200) |
| Usable VLAN IDs | 1 to 4094 |
| STP root priority for the ToR pair | 4096 (default 32768) |
| Host jumbo MTU and ping payload | 9000 and 8972 |
| LLDP announcement interval | 30 seconds |

| NetBox and Automation | Purpose |
| --- | --- |
| `helm upgrade --install netbox netbox/netbox --version 8.4.7 -n netbox --create-namespace -f values.yaml` | Deploy NetBox with the official chart |
| `kubectl -n netbox rollout status deployment/netbox` | Wait for the NetBox web pods |
| `docker compose up -d --wait` | Start the Compose stack and wait for health checks |
| `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8000/login/` | Prove the Compose NetBox answers (expect `200`) |
| `ansible-playbook -i inventory.yml push_vlans.yml --check --diff` | Preview VLAN changes from NetBox |
| `napalm --user <user> --vendor eos <switch> configure --strategy merge --dry-run <file>` | Show a configuration diff without applying it |

## Sources

- [IEEE 802.1Q-2022](https://standards.ieee.org/ieee/802.1Q/10323/): VLAN bridges, the 802.1Q tag, RSTP and MSTP; active standard.
- [IEEE 802.1D-2004](https://standards.ieee.org/ieee/802.1D/3387/): original bridging and spanning tree, superseded by 802.1Q-2014.
- [IEEE 802.1AX-2020](https://standards.ieee.org/ieee/802.1AX/6768/): link aggregation, LACP and DRNI.
- [IEEE 802.1AB](https://standards.ieee.org/ieee/802.1AB/6047/): LLDP; the page records the 2016 edition and its 2026 successor.
- [SONiC command reference](https://github.com/sonic-net/sonic-utilities/blob/master/doc/Command-Reference.md): VLAN, PortChannel, MTU, LLDP, interface and save commands.
- [SONiC spanning tree CLI](https://github.com/sonic-net/sonic-utilities/blob/202605/config/stp.py) and [MCLAG CLI](https://github.com/sonic-net/sonic-utilities/blob/202605/config/mclag.py) in the 202605 branch: command syntax.
- [SONiC MCLAG design](https://github.com/sonic-net/SONiC/blob/master/doc/mclag/Sonic-mclag-hld.md): the `mclagdctl` state commands; [the 202605 default feature list](https://github.com/sonic-net/sonic-buildimage/blob/202605/files/build_templates/init_cfg.json.j2): the `iccpd` feature is disabled by default.
- [SONiC show spanning tree CLI](https://github.com/sonic-net/sonic-utilities/blob/202605/show/stp.py) and [its tests](https://github.com/sonic-net/sonic-utilities/blob/202605/tests/stp_test.py): the `spanning-tree` command name and `bpdu_guard` view.
- [ANTA interface and MLAG tests](https://github.com/aristanetworks/anta/tree/main/anta/tests): the EOS show commands for error-disabled ports, port-channels and MLAG config sanity.
- [SONiC release notes](https://github.com/sonic-net/SONiC/tree/master/doc/release-notes): the 202605 release and its dependencies, and the Alpha status of PVST and MSTP in 202505.
- [SONiC moves to the Linux Foundation](https://www.linuxfoundation.org/press/press-release/software-for-open-networking-in-the-cloud-sonic-moves-to-the-linux-foundation): project governance.
- [Arista AVD](https://github.com/aristanetworks/avd): Arista's configuration generator and its EOS templates, the reference for the EOS syntax shown.
- [`netbox/netbox` Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/netbox/netbox) and [netbox-chart repository](https://github.com/netbox-community/netbox-chart): chart 8.4.7, repository URL, values and production guidance.
- [netbox-docker](https://github.com/netbox-community/netbox-docker): the project-maintained Compose setup, image tag scheme and environment variables.
- [NetBox releases](https://github.com/netbox-community/netbox/releases) and [NetBox documentation](https://netboxlabs.com/docs/netbox/): version 4.7.7, API tokens and filters.
- [netbox.netbox collection](https://github.com/netbox-community/ansible_modules): the `nb_lookup` plugin.
- [Arista EOS multi-chassis link aggregation](https://www.arista.com/en/um-eos/eos-multi-chassis-link-aggregation): MLAG peer link, heartbeat and dual-primary detection.
- [SONiC 202605 management VRF commands](https://github.com/sonic-net/sonic-utilities/blob/202605/doc/Command-Reference.md#management-vrf-config-commands): `config vrf add mgmt`, the networking restart it causes, and `show mgmt-vrf`.
- [NetBox chart 8.4.7 Secret template](https://github.com/netbox-community/netbox-chart/blob/netbox-8.4.7/charts/netbox/templates/secret.yaml) and [values](https://github.com/netbox-community/netbox-chart/blob/netbox-8.4.7/charts/netbox/values.yaml): generated credentials and the `existingSecret` settings.
- [Arista configuration sessions](https://www.arista.com/en/um-eos/eos-configuration-sessions-overview): `configure session` and `commit timer`.
- [arista.eos](https://galaxy.ansible.com/ui/repo/published/arista/eos/), [dellemc.enterprise_sonic](https://galaxy.ansible.com/ui/repo/published/dellemc/enterprise_sonic/) and [ansible.netcommon](https://galaxy.ansible.com/ui/repo/published/ansible/netcommon/) collections: `eos_vlans`, `sonic_vlans`, `network_cli` and `cli_backup`.
- [NAPALM support matrix](https://napalm.readthedocs.io/en/latest/support/index.html): core drivers and configuration operations.
- [Cilium BGP control plane](https://docs.cilium.io/en/stable/network/bgp-control-plane/bgp-control-plane-configuration/): the BGP resources the cluster side uses.
- [Netplan reference](https://netplan.readthedocs.io/en/stable/netplan-yaml/): bond, VLAN and MTU keys for the node configuration.
