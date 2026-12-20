---
title: "Servers and Out-of-Band Management Field Manual"
description: "Run rack servers end to end through their BMCs: power, console, virtual media and sensors over IPMI and Redfish, the firmware, storage and NIC settings that matter, bare-metal provisioning, fleet firmware updates, and hardware monitoring in Prometheus."
sidebar:
  label: "Servers and Out-of-Band"
  order: 40
---

Download the [Servers and Out-of-Band Management PDF](/field-manuals/servers_oob.pdf) for offline use, the [EPUB](/field-manuals/epub/servers_oob.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#servers-and-out-of-band-management-field-manual).

## About This Manual

This manual is for platform engineers who own rack servers end to end. It covers the physical server under a platform, from its baseboard management controller (BMC) through provisioning, firmware and hardware monitoring, and leaves out operating system hardening ([Linux Hardening](/docs/linux_hardening/) and [Node and VM Hardening](/docs/node_hardening/)), switch configuration ([Network Switches](/docs/network_switches/)) and remote edge devices ([Edge Hardware](/docs/edge_hardware/)). Read the [Networking Field Manual](/docs/networking/) first, and the [Prometheus Field Manual](/docs/prometheus/) before the monitoring section. Where to start:

- To reach or restart a hung host: [Talk to a BMC With IPMI and Redfish](#talk-to-a-bmc-with-ipmi-and-redfish).
- To install a new server: [Provision Bare Metal](#provision-bare-metal).
- To get alerts on hardware faults: [Deploy Hardware Monitoring](#deploy-hardware-monitoring).
- When something has already failed: [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against the DMTF Redfish schema bundle **2026.2** (DSP8010), ipmitool **1.8.19**, smartmontools **7.5**, nvme-cli **3.3**, iPXE **2.0.0**, MAAS **3.8**, Tinkerbell **0.26.0**, Metal3 Bare Metal Operator **0.14.3**, and the Prometheus IPMI exporter **1.10.1** with its community Helm chart **0.8.2**, and checked against the DMTF schemas and each project's documentation and release pages on 2026-12-12. Metal3 is a CNCF incubating project and Tinkerbell a CNCF sandbox project, as listed on cncf.io that day. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

A rack server is two computers in one chassis. The host is the one you bought: CPUs, memory, disks and network cards that run your operating system. The BMC (baseboard management controller) is a small, separate computer on the motherboard with its own processor, firmware and network port. It runs whenever the chassis has power, even when the host is off, crashed, or has no operating system. Out-of-band management means reaching the server through the BMC instead of through the host.

When a host hangs, SSH is gone, but the BMC still answers. Through it you can:

| Capability | What It Does | Example |
| --- | --- | --- |
| Power control | Turn the host on, off, or reset it, gracefully or by force. | Hard-reset a hung host without a trip to the data center. |
| Console | Show the host's screen over the network (KVM, keyboard-video-mouse), or its serial console as text (Serial over LAN, SOL). | Watch the boot stop at a firmware prompt. |
| Virtual media | Present an ISO image from a network server to the host as a USB or DVD drive. | Boot an installer without a USB stick. |
| Sensors and event log | Read temperatures, fans, voltages and power draw, and keep a System Event Log (SEL) of hardware faults. | See that a memory module logged correctable errors all week. |
| Firmware | Update the BMC, the system firmware that starts the host (UEFI, Unified Extensible Firmware Interface), and often disk, NIC and controller firmware. | Patch a BMC vulnerability across 200 servers. |
| Inventory | Report model, serial number, components and their firmware versions. | Find every server still on an old NIC firmware. |

The BMC usually has a dedicated management port. Some servers can also share a host NIC port with it (often called shared LOM, LAN on motherboard). A dedicated port on a separate management network is the safer default, because whoever reaches the BMC controls the server below the operating system; [Secure the BMC](#secure-the-bmc) explains why.

Two protocols talk to a BMC. IPMI (Intelligent Platform Management Interface) is the older one: a binary protocol over UDP port 623 that nearly every server BMC still speaks. Redfish, published by the DMTF (Distributed Management Task Force), is the modern one: a REST API returning JSON over HTTPS on port 443. The companies that wrote IPMI have stated that no further updates to its specification are planned, and Intel's IPMI page points to Redfish. You will meet both for years.

The figure shows one server and everything that reaches it: the host on the production network, the BMC on its own management network, and the paths you and your monitoring use to get to the BMC.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/servers_oob-light.svg" alt="One rack server and everything that reaches it, in four lanes: you, the management network, the rack server, and the production network. The server holds two computers: the host, which runs your operating system, and the BMC, which runs on standby power even when the host is off or hung. Clients on the production network reach the host over SSH and application traffic. The out-of-band path: 1, you connect to a jump host on the management network over SSH or a management VPN; 2, the jump host calls the BMC's Redfish API over HTTPS on port 443; 3, the BMC drives the host's power and console. An IPMI exporter on the management network reads each BMC over IPMI on UDP port 623. There is no route between the management and production networks." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/servers_oob-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The host and the BMC share a chassis but not a network. When the host hangs and SSH from the production side stops, the red path through the jump host to the BMC still works, because the BMC is a separate computer that keeps running on standby power.</figcaption>
</figure>

A concrete case: a new server arrives. You change its BMC password, and through Redfish set UEFI boot mode, Secure Boot and a one-time PXE boot (a boot from the network), then reset it. It installs over the network. From then on, an exporter reads its sensors through the BMC, and an alert fires when a fan fails.

## Talk to a BMC With IPMI and Redfish

Every later task uses one of these protocols, so learn both on a lab server. The examples use a BMC named `bmc01.example.test` at `192.0.2.10` and an account named `operator`. Power and boot commands act at once; do not practice on production.

### Use `ipmitool`

ipmitool is the common IPMI client. Install the `ipmitool` package from your distribution. Its upstream project moved from GitHub to Codeberg, and distributions package release 1.8.19.

Remote BMCs use the `lanplus` interface: IPMI 2.0 over RMCP+ (Remote Management Control Protocol, the IPMI 2.0 session protocol), which authenticates and encrypts the session. A cipher suite is a numbered set of algorithms for login, integrity and encryption. Since 1.8.19 the default cipher suite is 17 (HMAC-SHA256, AES-CBC-128); earlier versions defaulted to the weaker suite 3. Some older BMCs do not offer suite 17; [ipmitool Cannot Establish an RMCP+ Session](#ipmitool-cannot-establish-an-rmcp-session) covers that case.

The `-E` option reads the password from the `IPMI_PASSWORD` environment variable, which keeps it out of the process list. Read it without echoing:

```console
$ read -rs IPMI_PASSWORD
```

Export it for ipmitool:

```console
$ export IPMI_PASSWORD
```

Ask for the host's power state:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis power status
```

The next command hard-resets the host, the same as pressing its reset button. Anything the host had not written to disk is lost. Use it on a host that is hung:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis power reset
```

The other power commands are `on`, `off` (cut power at once), `cycle` (power off, then on) and `soft` (ask the operating system to shut down cleanly through ACPI, the firmware power interface). Use `soft` first when the host still responds.

List every sensor with its reading and status:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sdr elist
```

Read the System Event Log:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sel elist
```

List only one kind of sensor, such as temperatures or fans, when the full list is long:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sdr type Temperature
```

Print the field replaceable unit (FRU) data: the board, chassis and product model and serial numbers, which a vendor support case asks for:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E fru print
```

Print the BMC's own firmware revision and the IPMI version it supports:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E mc info
```

Print the chassis state in one view: power, the power restore policy, the last power event and fault flags such as a cooling or drive fault:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis status
```

Light the server's locate LED for 60 seconds, so the person at the rack pulls the right machine:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis identify 60
```

List the BMC accounts on LAN channel 1 with their privilege levels, to audit who can log in:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E user list 1
```

Set the next boot, and only the next boot, to PXE in UEFI mode:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootdev pxe options=efiboot
```

Set the next boot to the CD or DVD drive instead, which includes an ISO image attached as virtual media:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootdev cdrom options=efiboot
```

Read the boot flags back to confirm the BMC stored the override; parameter 5 holds the boot device and whether the setting is for one boot or every boot:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootparam get 5
```

`bootdev` also takes `disk` to boot the local disk and `bios` to stop in the firmware setup screen on the next boot.

Attach to the serial console. Type `~.` at the start of a line to leave. If you run ipmitool inside an SSH session, type `~~.` instead, because SSH takes a single `~.` for itself and closes your SSH connection:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sol activate
```

SOL shows output only when firmware and kernel send their console to serial (for example `console=ttyS0,115200`); otherwise use the graphical KVM. A BMC allows one SOL session at a time. If ipmitool reports that the SOL payload is already active on another session, someone else holds it, or an old session did not close. Free it, then activate again:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sol deactivate
```

### Run `ipmitool` on the Host Itself

When the host still runs but its BMC does not answer on the network, ipmitool on the host can talk to the BMC through the kernel IPMI driver. This is called in-band access. It needs root, but no network and no BMC password. Load the device interface module, which creates `/dev/ipmi0` (most servers load the `ipmi_si` driver under it automatically; if `/dev/ipmi0` is still missing, load `ipmi_si` the same way):

```console
$ sudo modprobe ipmi_devintf
```

Print the BMC's network settings: its address, how it got the address (static or DHCP), its MAC address and its VLAN tag. The LAN channel is usually 1, but some vendors use another number:

```console
$ sudo ipmitool lan print 1
```

[The BMC Does Not Answer on the Network](#the-bmc-does-not-answer-on-the-network) uses this output.

### Use Redfish

A Redfish service is a tree of JSON resources under `/redfish/v1`. The service root and the discovery and metadata documents (`/redfish`, `/redfish/v1/odata` and `/redfish/v1/$metadata`) are readable without credentials. Reading the managed hardware and changing settings require an authorized account. Three collections matter most: `Systems` (the host: power, boot, BIOS, Secure Boot), `Chassis` (the enclosure: sensors, fans, power supplies) and `Managers` (the BMC itself: network settings, certificates, logs). A collection lists its members as links, and each link's `@odata.id` is the URI of one member. Member IDs differ by vendor (for example `1`, `System.Embedded.1` or `system`), so read each collection instead of guessing.

Redfish accepts HTTP Basic authentication or a session token. For a session, a client posts a user name and password to `/redfish/v1/SessionService/Sessions` and sends the returned `X-Auth-Token` header on later requests. Basic suits the command line. The examples trust `bmc-ca.pem`, the certificate authority that signed the BMC certificates, and `-u operator` makes curl prompt for the password.

A new BMC presents a factory self-signed certificate, so curl stops with exit code 60 and prints `SSL certificate problem`. For that first contact only, on the isolated management network, `-k` (`--insecure`) skips the check. Use it to install a certificate from your own authority, as [Keep Firmware Current and Replace the Certificate](#keep-firmware-current-and-replace-the-certificate) describes, then stop using it.

List the systems this BMC manages and note the ID in each URI:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems | jq -r '.Members[]."@odata.id"'
```

Read the power state, firmware version and boot settings of one system:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id> | jq '{PowerState, BiosVersion, Boot}'
```

Actions are `POST` requests under `Actions`. `ComputerSystem.Reset` takes a `ResetType`; standard values include `On`, `ForceOff`, `GracefulShutdown`, `GracefulRestart`, `ForceRestart` and `PowerCycle`, and each BMC lists its subset in `ResetType@Redfish.AllowableValues`. Restart the host gracefully:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X POST -H 'Content-Type: application/json' \
    -d '{"ResetType": "GracefulRestart"}' \
    https://bmc01.example.test/redfish/v1/Systems/<system-id>/Actions/ComputerSystem.Reset
```

Settings are `PATCH` requests. Set a one-time PXE boot in UEFI mode:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X PATCH -H 'Content-Type: application/json' \
    -d '{"Boot": {"BootSourceOverrideTarget": "Pxe", "BootSourceOverrideEnabled": "Once", "BootSourceOverrideMode": "UEFI"}}' \
    https://bmc01.example.test/redfish/v1/Systems/<system-id>
```

`BootSourceOverrideEnabled` takes `Disabled`, `Once` or `Continuous`; `BootSourceOverrideTarget` takes values such as `Pxe`, `Cd`, `Hdd`, `Usb`, `BiosSetup` and `UefiHttp`. Some BMCs answer a `PATCH` with HTTP 428 (Precondition Required) unless an `If-Match` header carries the resource's current `@odata.etag`; read it and send it back.

Power on a host that is off. `ForceRestart` resets a running host at once, the same as `chassis power reset`:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X POST -H 'Content-Type: application/json' \
    -d '{"ResetType": "On"}' \
    https://bmc01.example.test/redfish/v1/Systems/<system-id>/Actions/ComputerSystem.Reset
```

A `Continuous` override boots the same target on every boot until you clear it, so a host left on `Cd` or `Pxe` reinstalls itself at its next reboot. Clear any override and return to the normal boot order:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X PATCH -H 'Content-Type: application/json' \
    -d '{"Boot": {"BootSourceOverrideEnabled": "Disabled"}}' \
    https://bmc01.example.test/redfish/v1/Systems/<system-id>
```

Set the host to power on whenever power returns after an outage:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X PATCH -H 'Content-Type: application/json' \
    -d '{"PowerRestorePolicy": "AlwaysOn"}' \
    https://bmc01.example.test/redfish/v1/Systems/<system-id>
```

List the host's network interfaces, to find the MAC address of the port cabled to the provisioning network for a DHCP reservation:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/EthernetInterfaces | jq -r '.Members[]."@odata.id"'
```

Read one interface's MAC address and link state:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/EthernetInterfaces/<interface-id> | jq '{Id, MACAddress, LinkStatus}'
```

Light the locate LED from Redfish. Current schemas use the `LocationIndicatorActive` property on the chassis; older BMCs offer only the deprecated `IndicatorLED`:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X PATCH -H 'Content-Type: application/json' \
    -d '{"LocationIndicatorActive": true}' \
    https://bmc01.example.test/redfish/v1/Chassis/<chassis-id>
```

Sensors live under the chassis. Chassis schema 1.15 deprecated `Thermal` and `Power` in favor of `ThermalSubsystem` and `PowerSubsystem`, but many BMCs in service offer only the older pair, so check which links yours returns. Long operations such as firmware updates answer `202 Accepted` and return a task resource; read the task until its `TaskState` reads `Completed`, as [Roll Out in Stages: Lab, Canary, Then Waves](#roll-out-in-stages-lab-canary-then-waves) shows.

### Find the BMCs on a New Management Network

A new rack arrives with BMCs that took addresses from DHCP, and you need to know which address is which server before you change anything. Start from the DHCP server's lease list when you run it. Otherwise, sweep the management subnet for hosts that answer on HTTPS; `-oG -` prints one greppable line per host, and `awk` keeps the addresses with port 443 open:

```console
$ nmap -p 443 --open -oG - 192.0.2.0/24 | awk '/443\/open/{print $2}'
```

Ask each address for its Redfish service root, which needs no credentials. `Vendor` and `Product` identify the maker and model where the BMC reports them. `-k` skips the certificate check, which is acceptable only for this first contact on the isolated management network, as [Use Redfish](#use-redfish) explains:

```console
$ curl -sk https://192.0.2.10/redfish/v1/ | jq '{Vendor, Product, RedfishVersion}'
```

Record each BMC's certificate fingerprint at first contact, so you notice later if a different machine answers at that address:

```console
$ openssl s_client -connect 192.0.2.10:443 </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256
```

Match addresses to servers by the service tag or serial number from `fru print` or the Redfish `Systems` resource, or by lighting each server's locate LED. Then change the default credentials and replace the certificate as [Secure the BMC](#secure-the-bmc) describes before anything else.

### Vendor Names for the Same Concepts

Each server maker brands its BMC and tools differently; all offer Redfish on current hardware, with vendor extensions under `Oem` keys.

| Concept | Dell | HPE | Lenovo | Supermicro | Open source |
| --- | --- | --- | --- | --- | --- |
| The BMC | iDRAC | iLO | XClarity Controller (XCC) | BMC | OpenBMC firmware |
| Graphical console | Virtual Console | Remote Console | Remote Console | iKVM | Web KVM |
| Virtual media | Virtual Media | Virtual Media | Media mount | Virtual Media | Virtual Media |
| Fleet firmware tool | Repository Manager, System Update | Service Pack for ProLiant | XClarity Essentials OneCLI | Supermicro Update Manager | fwupd and LVFS where supported |
| RAID controller CLI | perccli | ssacli | StorCLI (Broadcom-based) | StorCLI (Broadcom-based) | StorCLI, mdadm |

## Set the UEFI Firmware Settings That Matter

With the BMC reachable, the next layer is the system firmware that runs before the operating system: UEFI (Unified Extensible Firmware Interface), though menus still say "BIOS". A wrong setting shows up later as a host that will not PXE boot, a VM that cannot get a device, or uneven latency. Decide these once per hardware model and apply them to every server of that model.

| Setting | Recommended Value | Why |
| --- | --- | --- |
| Boot mode | UEFI, with legacy CSM (Compatibility Support Module, the old BIOS emulation) off where still offered | Secure Boot, large GPT (GUID Partition Table) disks, UEFI HTTP boot and current iPXE builds assume UEFI. |
| Secure Boot | On, once your boot chain is signed | Firmware refuses an unsigned bootloader or kernel. The [Linux Hardening Field Manual](/docs/linux_hardening/) covers keys, `mokutil` and TPM-bound disk encryption. |
| TPM (Trusted Platform Module, a security chip that stores keys) | Enabled, TPM 2.0 | Measured boot (a record of each boot stage) and disk keys sealed to that boot state. |
| CPU virtualization | Intel VT-x or AMD-V (SVM) on | Required for virtual machines under the Linux KVM hypervisor (a different KVM from the keyboard-video-mouse console), including [KubeVirt](/docs/kubevirt/) VMs. |
| IOMMU | Intel VT-d or AMD-Vi on | Required for device passthrough and SR-IOV. |
| SR-IOV | Enabled globally, then per NIC | Lets one NIC present many virtual functions. |
| Power profile | Performance, or "OS controlled" when Linux manages power | Deep power saving adds wake-up latency to idle CPUs. |
| Power restore policy | Last state, or always on | Decides whether the host powers on after a power cut. Redfish calls it `PowerRestorePolicy`: `AlwaysOn`, `AlwaysOff` or `LastState`. |
| Network boot | On for the one port cabled to the provisioning network, off on the rest | A host that tries every port wastes minutes and may boot from the wrong network. |

You can set these in the firmware setup screen through the BMC console, but for more than a few servers set them through Redfish. Redfish exposes them through the `Bios` resource under each system. Attribute names are vendor-defined, so read them first:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/Bios | jq '.Attributes'
```

The `Bios` resource is read-only. Its `@Redfish.Settings` annotation names a settings resource (often `.../Bios/Settings`) that takes a `PATCH`, applied at the next host reset. Secure Boot has its own standard resource with a writable `SecureBootEnable` and a `SecureBootCurrentBoot` that reports what the last boot used:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/SecureBoot | jq '{SecureBootEnable, SecureBootCurrentBoot}'
```

After the host boots, confirm from Linux. The directory exists only when the host booted in UEFI mode:

```console
$ ls /sys/firmware/efi
```

Check Secure Boot:

```console
$ mokutil --sb-state
```

Check the IOMMU; a non-zero count of IOMMU groups means it is active:

```console
$ ls /sys/kernel/iommu_groups | wc -l
```

On Intel hosts the kernel may also need `intel_iommu=on` on its command line, depending on how the distribution built it.

Store the attribute values per hardware model in Git and apply them with the `redfish_config` module from the `community.general` Ansible collection; the [Ansible Field Manual](/docs/ansible/) covers the workflow. When someone changes a setting by hand, the difference from Git then shows which server drifted and which setting changed.

## Set Up Storage Controllers and Check Disk Health

Firmware decides how the host boots; the storage controller decides what the operating system sees as a disk. That matters most when the software above it handles redundancy itself. This section helps you pick the controller mode, protect its write cache, and read the health of each disk.

### Choose RAID Mode or HBA Mode

A hardware RAID controller combines physical disks into a virtual drive and presents only that to the operating system. An HBA (host bus adapter), or a RAID controller in HBA, JBOD (just a bunch of disks) or passthrough mode, presents each physical disk as it is. Many controllers can run either way, set in their firmware menu or CLI.

Use hardware RAID for a boot disk pair when the operating system does not mirror its own boot disk, or for a single-host database that benefits from the controller cache. Use HBA mode for software-defined storage. Ceph, as run by [Rook](/docs/rook/), and [Longhorn](/docs/longhorn/) replicate across hosts and need each disk, its errors and its SMART data directly. Ceph's hardware guidance prefers plain HBAs, or RAID controllers in IT (initiator target, a plain HBA firmware) or JBOD mode, for its per-disk OSDs (object storage daemons), and says software mirroring (Linux MD or ZFS) is enough for boot volumes. A RAID virtual drive under Ceph hides a failing disk from the system meant to react to it.

NVMe drives usually connect directly to PCIe with no controller. Tri-mode controllers that put NVMe behind RAID are the exception; treat those like any RAID controller.

### Protect the Controller Write Cache

With write-back cache, a RAID controller acknowledges a write once it reaches controller memory, which a battery backup unit (BBU) or a supercapacitor with flash must protect through a power cut. When that protection fails or is still charging, the controller falls back to write-through (acknowledge only after the disk has the data), and latency jumps. Alert on the cache policy and protection health. Never force write-back on failed protection: that trades latency for data loss on the next power cut.

### Read Disk Health With SMART

SMART (Self-Monitoring, Analysis and Reporting Technology) is the health data each drive keeps about itself. smartmontools provides `smartctl` for SATA, SAS and NVMe; nvme-cli provides `nvme`. Both need root.

List the drives smartctl can see and the device type for each:

```console
$ sudo smartctl --scan
```

Print the health verdict, attributes and error logs for one drive:

```console
$ sudo smartctl -x /dev/sda
```

The overall verdict often reads `PASSED` until late, so trend these SATA attributes instead: `Reallocated_Sector_Ct` (5), `Current_Pending_Sector` (197), `Offline_Uncorrectable` (198), and `UDMA_CRC_Error_Count` (199), which counts transfer errors and usually means a cable or backplane, not the disk.

Behind a RAID controller the operating system sees only the virtual drive, so plain `smartctl /dev/sda` reads the wrong thing. Pass the controller type and physical disk number with `-d`. For disk 0 on a Broadcom MegaRAID-based controller:

```console
$ sudo smartctl -x -d megaraid,0 /dev/sda
```

HPE Smart Array controllers use `-d cciss,N` the same way; the `smartctl` manual page lists every type.

For NVMe, read one drive's SMART log:

```console
$ sudo nvme log smart /dev/nvme0
```

In nvme-cli 3.0, `nvme log smart` replaced `nvme smart-log`, which remains a deprecated alias; nvme-cli 2.x has only the old form. Act on a non-zero `critical_warning`, `available_spare` falling toward its threshold, rising `media_errors`, and `percentage_used` near 100, the drive's own estimate of rated endurance used.

## Configure Host Network Interfaces

With storage settled, the next layer is the host's network cards (NICs). Most NIC problems come from settings that differ between the host, the NIC firmware and the switch, so check all three. The [Networking Field Manual](/docs/networking/) covers addressing and routing; the switch side of every setting below belongs to the [Network Switches Field Manual](/docs/network_switches/).

### Check the NIC Driver, Firmware and Offloads

Show the driver and NIC firmware version:

```console
$ ethtool -i <interface>
```

`ethtool -S <interface>` shows the NIC's own counters, where drops and CRC errors appear before the kernel notices. NIC firmware and kernel drivers ship separately but are tested in pairs, so read the vendor's compatibility notes before updating either.

Offloads move per-packet work from the CPU to the NIC: checksums, splitting large sends into packets (TSO and GSO, TCP and generic segmentation offload), and merging received packets (GRO and LRO, generic and large receive offload). Show what is on:

```console
$ ethtool -k <interface>
```

Leave the defaults unless you have a reason. LRO merges packets in a way that breaks forwarding, so hosts that route or bridge (Kubernetes nodes, hypervisors) keep it off, and the kernel disables it when forwarding is on. A firmware bug in one offload can also corrupt traffic; turning that offload off with `ethtool -K <interface> <feature> off` proves the cause. `ethtool -K` changes last until reboot, so persist them in the distribution's network configuration.

### Create SR-IOV Virtual Functions

SR-IOV (Single Root I/O Virtualization) lets one NIC port present many virtual functions (VFs), each a lightweight PCIe device you hand to a VM or pod, bypassing the host's software switch. It needs the IOMMU and SR-IOV enabled in firmware. Create four VFs; if some exist, write `0` first, because the kernel refuses to change a non-zero count directly:

```console
$ echo 4 | sudo tee /sys/class/net/<interface>/device/sriov_numvfs
```

Confirm they exist; the output lists one `vf` line per virtual function under the port:

```console
$ ip link show <interface>
```

The count resets at reboot. Set it again at boot from your network configuration tool or a systemd unit.

### Bond NIC Ports for Redundancy

Bonding joins NIC ports into one logical interface, so the host stays on the network when one port, cable or switch fails. Two modes cover most needs:

- **active-backup**: one port carries traffic, the other waits. No switch configuration, and it works across two independent switches.
- **802.3ad (LACP, Link Aggregation Control Protocol)**: all ports carry traffic, and host and switch negotiate membership. It needs matching LACP on the switch, with both ports on one switch or a pair that acts as one (MLAG, multi-chassis link aggregation, or a vendor equivalent). The [Network Switches Field Manual](/docs/network_switches/#bundle-links-with-lacp-and-mlag) covers the switch side.

On Ubuntu, netplan holds the network configuration. This netplan bond uses LACP, with a layer 3 and 4 hash so connections spread across both ports. Save it as a file under `/etc/netplan/`, for example `/etc/netplan/60-bond0.yaml`:

```yaml
network:
  version: 2
  ethernets:
    ens1f0: {}
    ens1f1: {}
  bonds:
    bond0:
      interfaces: [ens1f0, ens1f1]
      addresses: [198.51.100.21/24]
      routes:
        - to: default
          via: 198.51.100.1
      parameters:
        mode: 802.3ad
        lacp-rate: fast
        mii-monitor-interval: 100
        transmit-hash-policy: layer3+4
```

Apply it. Run this from the BMC console, not over SSH, because a mistake in the file can cut off the network you are connected through:

```console
$ sudo netplan apply
```

Read the bond's live state, including each member's LACP partner:

```console
$ cat /proc/net/bonding/bond0
```

One TCP connection still uses one member, so a single flow never exceeds one port's speed. Firmware PXE cannot speak LACP; [The Server Will Not PXE Boot](#the-server-will-not-pxe-boot) covers the switch setting that lets such a port boot.

### Set the Host MTU for Jumbo Frames

The MTU (maximum transmission unit) is the largest packet a link carries; Ethernet's default is 1500 bytes. Jumbo frames (commonly a 9000-byte host MTU) cut per-packet overhead for bulk storage and replication, which is why teams turn them on with 25G and faster NICs. They work only when every hop agrees: both hosts, every switch port and VLAN interface, and any router between. One hop left at 1500 produces [Large Transfers Stall but Small Ones Work](#large-transfers-stall-but-small-ones-work).

Keep 1500 unless you control every hop end to end and have measured a benefit. If you raise it, prove the path with a ping that forbids fragmentation and carries the largest payload that fits, 9000 minus 28 bytes of headers:

```console
$ ping -M do -s 8972 -c 3 <peer-address>
```

Switch vendors count MTU differently (some include the Ethernet header, so their maximum reads 9216), so matching numbers are not proof. The ping is. The [Network Switches Field Manual](/docs/network_switches/#set-mtu-end-to-end) covers the switch settings.

## Provision Bare Metal

With firmware, disks and NICs set, the server is ready for an operating system. Provisioning takes a server with empty disks to a running operating system without anyone at the console. The installer arrives over the network with PXE and iPXE, or as a disk image through virtual media.

### Boot Over the Network With PXE and iPXE

PXE (Preboot Execution Environment) is the network boot in every server NIC's firmware. The firmware sends a DHCP request, receives an address and a boot file name, fetches the file over TFTP (Trivial File Transfer Protocol) and runs it. TFTP is slow and unauthenticated, so the usual pattern is to chainload: PXE fetches iPXE, a small open-source bootloader, which then fetches the kernel, the initrd (initial RAM disk, a small file system the kernel starts from) and a boot script over HTTP or HTTPS. iPXE 2.0.0 added UEFI Secure Boot support through a dedicated iPXE shim and publishes Secure Boot builds for x86-64 and AArch64.

DHCP must answer two clients differently: firmware PXE needs the iPXE binary for its architecture, and iPXE needs the script. Three DHCP options tell them apart:

| DHCP Option | Name | Use |
| --- | --- | --- |
| 93 | Client system architecture | IANA assigns 0 to x86 BIOS, 7 to x64 UEFI, 11 to ARM 64-bit UEFI and 16 to x64 UEFI HTTP boot. Some x64 firmware sends 9, so match 7 and 9. |
| 77 | User class | iPXE sends `iPXE`, marking the second stage. |
| 67 | Boot file name | A TFTP path for the first stage, an HTTP URL for the second. Option 66 names the TFTP server when it is not the DHCP server. |

dnsmasq is a small DHCP, DNS and TFTP server that suits a provisioning network. Run this DHCP server only on an isolated provisioning network or VLAN: on a shared network it answers other machines' DHCP requests and can make them boot an installer. Save this as `/etc/dnsmasq.d/pxe.conf`:

```ini
# Serve DHCP only on the provisioning interface.
interface=eth1
bind-interfaces
dhcp-range=192.0.2.100,192.0.2.199,255.255.255.0,12h

# Tag each request by what is asking.
dhcp-match=set:bios,option:client-arch,0
dhcp-match=set:efi-x64,option:client-arch,7
dhcp-match=set:efi-x64,option:client-arch,9
dhcp-userclass=set:ipxe,iPXE

# First stage: firmware PXE gets an iPXE binary over TFTP.
dhcp-boot=tag:bios,tag:!ipxe,undionly.kpxe
dhcp-boot=tag:efi-x64,tag:!ipxe,ipxe.efi

# Second stage: iPXE itself gets a script over HTTP.
dhcp-boot=tag:ipxe,http://192.0.2.5/boot.ipxe

enable-tftp
tftp-root=/srv/tftp
```

Check the syntax before restarting the service:

```console
$ sudo dnsmasq --test --conf-file=/etc/dnsmasq.d/pxe.conf
```

Restart dnsmasq to load the file:

```console
$ sudo systemctl restart dnsmasq
```

The `ipxeboot.tar.gz` archive on the iPXE release page holds the boot binaries; place `undionly.kpxe` and `ipxe.efi` in `/srv/tftp`. A minimal `boot.ipxe` for an installer:

```text
#!ipxe
kernel http://192.0.2.5/images/vmlinuz initrd=initrd.img console=ttyS0,115200
initrd http://192.0.2.5/images/initrd.img
boot
```

The `http://192.0.2.5/` paths in the script and in `pxe.conf` point at any web server that serves these files. To test, set a one-time PXE boot through the BMC and reset the host, then watch its console.

### Use a Provisioning System

A DHCP server and a script install one server. A fleet needs inventory, per-machine configuration, BMC control and a record of what is installed where:

| System | Where It Fits | Status on 2026-12-12 |
| --- | --- | --- |
| MAAS (Metal as a Service) | Standalone service from Canonical that discovers, commissions and deploys images over PXE, with power control through IPMI, Redfish and vendor drivers. | 3.8, the first long-term support release, announced November 2026. |
| Tinkerbell | Workflow engine for bare metal: DHCP and iPXE (Smee), metadata (Tootles), workflows (Tink) and BMC control (Rufio), installed on Kubernetes, with network and ISO booting. | CNCF sandbox; release 0.26.0, November 2026. |
| Metal3 | Kubernetes-native: a `BareMetalHost` resource per server, reconciled by the Bare Metal Operator through Ironic (the OpenStack bare-metal provisioning service); the usual Cluster API provider for bare metal (Cluster API creates Kubernetes clusters from Kubernetes resources). | CNCF incubating since August 2025; Bare Metal Operator 0.14.3, November 2026. |

Choose MAAS when the install is the end of the job, Metal3 when hosts should be Kubernetes objects managed with GitOps (Git as the source of desired state, as in [the Argo CD manual](/docs/argocd/)), and Tinkerbell to build your own workflow. All three hold BMC credentials, which belong in a secret store ([the Secrets manual](/docs/secrets/)); declare the surrounding infrastructure as code, as the [Terraform Field Manual](/docs/terraform/) shows.

### Use Redfish Virtual Media Instead

With virtual media, the BMC fetches an ISO over HTTP or HTTPS and presents it to the host as a drive. No DHCP is involved, so it works across routed networks without a provisioning VLAN, and Metal3 offers it as a boot method. The cost: the BMC must hold that connection through every reboot of the install, which not every BMC does (see [Virtual Media Disconnects After a Reboot](#virtual-media-disconnects-after-a-reboot)), and some vendors license it separately.

Recent schemas place `VirtualMedia` under the system and deprecate the copy under the manager, but many BMCs still offer only the manager's. Insert an ISO into the slot whose `MediaTypes` includes `CD` or `DVD`:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X POST -H 'Content-Type: application/json' \
    -d '{"Image": "https://images.example.test/installer.iso", "Inserted": true, "WriteProtected": true}' \
    https://bmc01.example.test/redfish/v1/Systems/<system-id>/VirtualMedia/<media-id>/Actions/VirtualMedia.InsertMedia
```

Set a one-time boot override to `Cd` with the `PATCH` from [Use Redfish](#use-redfish), and reset the host. When the install finishes, call `VirtualMedia.EjectMedia` so the next reboot does not start the installer again.

### Install an Operating System Through Virtual Media, Start to Finish

The pieces above make one task: boot a server from an installer ISO with nobody at the rack. Put the ISO on a web server that the BMC can reach on the management network, open the host console in a second terminal (`sol activate`, or the BMC's graphical console), then work through these steps.

List the virtual media slots. Try the system's collection first; if it does not exist, use the manager's, whose ID you read from `/redfish/v1/Managers`:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Managers/<manager-id>/VirtualMedia | jq -r '.Members[]."@odata.id"'
```

Read one slot to find the one whose `MediaTypes` includes `CD` or `DVD`, and confirm nothing is inserted already:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Managers/<manager-id>/VirtualMedia/<media-id> | jq '{MediaTypes, Inserted, Image}'
```

Insert the ISO into that slot with the `VirtualMedia.InsertMedia` action shown above, using the slot's own URI. Then set the next boot, and only the next boot, to the virtual CD:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X PATCH -H 'Content-Type: application/json' \
    -d '{"Boot": {"BootSourceOverrideTarget": "Cd", "BootSourceOverrideEnabled": "Once", "BootSourceOverrideMode": "UEFI"}}' \
    https://bmc01.example.test/redfish/v1/Systems/<system-id>
```

Power the host on with `ResetType` `On`, or restart it with `ForceRestart` if it is already running, and watch the installer start on the console. When the installation finishes, eject the ISO. The action takes no parameters, but some BMCs reject a `POST` without a body, so send an empty JSON object:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X POST -H 'Content-Type: application/json' \
    -d '{}' \
    https://bmc01.example.test/redfish/v1/Managers/<manager-id>/VirtualMedia/<media-id>/Actions/VirtualMedia.EjectMedia
```

Read the slot again and confirm `Inserted` is `false`, and read the system's `Boot` object to confirm `BootSourceOverrideEnabled` is back to `Disabled`. If the BMC drops the media when the installer reboots, see [Virtual Media Disconnects After a Reboot](#virtual-media-disconnects-after-a-reboot).

## Deploy Hardware Monitoring

With servers installed, the remaining task is watching the hardware. A Prometheus exporter translates something that does not speak Prometheus into metrics; a hardware exporter reads each BMC, so sensor data arrives even when the host is down.

This section deploys the Prometheus IPMI exporter, `prometheus-community/ipmi_exporter`, release **1.10.1**: actively maintained in the Prometheus community organization (with fixes merged in December 2026), and packaged as a community Helm chart. It reads BMCs over IPMI with FreeIPMI (an open-source set of IPMI command-line tools) bundled in its image, and follows the multi-target exporter pattern: one exporter serves many BMCs, and Prometheus names the BMC in a `target` URL parameter on each scrape. Because it needs IPMI over LAN, it conflicts with turning IPMI off in [Secure the BMC](#secure-the-bmc); [If IPMI Over LAN Is Off](#if-ipmi-over-lan-is-off) gives the Redfish alternative.

The section shows three ways to run the exporter: Helm on Kubernetes, plain Kubernetes manifests, and Docker Compose. Any of them works, because the exporter keeps no state. Whichever you choose, the exporter needs a network path to the BMCs on UDP 623.

Create a monitoring account on each BMC with the IPMI `user` privilege (Redfish role `ReadOnly`), so the exporter cannot change anything. A module in the configuration is a named set of credentials and collectors; `default` applies when a scrape names none. Save it as `ipmi_exporter_config.yml`:

```yaml
modules:
  default:
    # A read-only BMC account created for monitoring only.
    user: "monitor"
    pass: "<monitor-password>"
    # LAN_2_0 is IPMI 2.0 over RMCP+, the encrypted session type.
    driver: "LAN_2_0"
    privilege: "user"
    # Milliseconds per IPMI session. A scrape can take this long per collector.
    timeout: 10000
    collectors:
      - bmc
      - ipmi
      - chassis
      - sel
```

This file holds a password, so it never goes into Git or a ConfigMap; each method below loads it as a secret. [The Secrets manual](/docs/secrets/) covers sourcing that secret from a store instead of a file.

### On Kubernetes With Helm

Choose Helm when Prometheus already runs in the cluster and you manage add-ons with charts. The community-maintained chart, linked from the exporter's README, is [`prometheus-community/prometheus-ipmi-exporter` on Artifact Hub](https://artifacthub.io/packages/helm/prometheus-community/prometheus-ipmi-exporter). Chart **0.8.2** installs exporter **1.10.1**.

Create the namespace:

```console
$ kubectl create namespace hardware-monitoring
```

Create the Secret; the chart expects the whole file under one key:

```console
$ kubectl create secret generic ipmi-exporter-config --namespace hardware-monitoring --from-file=config.yml=ipmi_exporter_config.yml
```

Add the chart repository:

```console
$ helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
```

Update it:

```console
$ helm repo update prometheus-community
```

Save the settings you change as `values.yaml`. By default the chart renders a `modules` block from values into a ConfigMap; `configSecret` points it at your Secret instead:

```yaml
# Short resource names: Deployment and Service are both "ipmi-exporter".
fullnameOverride: ipmi-exporter

# Read the exporter configuration, including BMC credentials, from a Secret
# you create yourself, instead of from the modules block in this file.
configSecret:
  enabled: true
  name: ipmi-exporter-config
  key: config.yml

# The image already runs as the nobody user; state it so the kubelet can
# enforce non-root, and drop every Linux capability.
containerSecurityContext:
  runAsNonRoot: true
  runAsUser: 65534
  allowPrivilegeEscalation: false
  capabilities:
    drop: ["ALL"]

resources:
  requests:
    cpu: 100m
    memory: 128Mi
  limits:
    cpu: 500m
    memory: 256Mi

# Set true only if the Prometheus Operator CRDs (custom resource
# definitions) are installed.
serviceMonitor:
  enabled: false
```

The image's user is the name `nobody`, and the kubelet can enforce `runAsNonRoot` only against a numeric user, so the values set `runAsUser: 65534`. Install the pinned chart:

```console
$ helm upgrade --install ipmi-exporter prometheus-community/prometheus-ipmi-exporter --version 0.8.2 --namespace hardware-monitoring --create-namespace -f values.yaml
```

Wait for the pod to report ready:

```console
$ kubectl get pods --namespace hardware-monitoring
```

In a second terminal, forward the exporter's port:

```console
$ kubectl port-forward --namespace hardware-monitoring svc/ipmi-exporter 9290:9290
```

Scrape one BMC by hand. Each `ipmi_up` line is one collector, and `1` means it read the BMC:

```console
$ curl -s 'http://127.0.0.1:9290/ipmi?target=192.0.2.10' | grep '^ipmi_up'
```

### On Kubernetes With Manifests

Choose plain manifests when the cluster has no Helm or you want every field in view. These also make the root filesystem read-only, with a writable `/tmp` for FreeIPMI's sensor cache. Create the namespace and Secret with the two `kubectl create` commands above, then save this as `ipmi-exporter.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: hardware-monitoring
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ipmi-exporter
  namespace: hardware-monitoring
  labels:
    app.kubernetes.io/name: ipmi-exporter
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: ipmi-exporter
  template:
    metadata:
      labels:
        app.kubernetes.io/name: ipmi-exporter
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 65534
        runAsGroup: 65534
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: ipmi-exporter
          image: prometheuscommunity/ipmi-exporter:v1.10.1
          args: ["--config.file=/etc/ipmi-exporter/config.yml"]
          env:
            # FreeIPMI keeps its sensor cache under $HOME; the root
            # filesystem is read-only, so point it at the writable /tmp.
            - name: HOME
              value: /tmp
          ports:
            - name: http
              containerPort: 9290
          readinessProbe:
            httpGet:
              path: /
              port: http
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /
              port: http
            periodSeconds: 30
            failureThreshold: 5
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: 500m
              memory: 256Mi
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          volumeMounts:
            - name: config
              mountPath: /etc/ipmi-exporter
              readOnly: true
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: config
          secret:
            secretName: ipmi-exporter-config
        - name: tmp
          emptyDir: {}
---
apiVersion: v1
kind: Service
metadata:
  name: ipmi-exporter
  namespace: hardware-monitoring
  labels:
    app.kubernetes.io/name: ipmi-exporter
spec:
  selector:
    app.kubernetes.io/name: ipmi-exporter
  ports:
    - name: http
      port: 9290
      targetPort: http
```

Apply it:

```console
$ kubectl apply -f ipmi-exporter.yaml
```

Wait for the rollout:

```console
$ kubectl rollout status deployment/ipmi-exporter --namespace hardware-monitoring
```

Prove it answers with the same `port-forward` and `curl` as above.

### With Docker Compose

Choose Compose for a monitoring host outside Kubernetes that already sits on the BMC network. The exporter keeps no state, so the file declares no volumes; the configuration arrives as a Compose secret mounted read-only under `/run/secrets/`. Save this as `compose.yaml` beside `ipmi_exporter_config.yml`:

```yaml
services:
  ipmi-exporter:
    image: prometheuscommunity/ipmi-exporter:v1.10.1
    command: ["--config.file=/run/secrets/ipmi_exporter_config"]
    secrets:
      - ipmi_exporter_config
    environment:
      # FreeIPMI writes its sensor cache under $HOME; point it at the tmpfs.
      HOME: /tmp
    read_only: true
    tmpfs:
      - /tmp
    ports:
      # Publish on loopback only; Prometheus on this host scrapes it.
      - "127.0.0.1:9290:9290"
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:9290/"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

secrets:
  ipmi_exporter_config:
    file: ./ipmi_exporter_config.yml
```

Compose mounts a file secret with the host file's ownership and mode, and the exporter runs as UID 65534, so hand that UID the file:

```console
$ sudo chown 65534:65534 ipmi_exporter_config.yml
```

Make it readable by its owner only:

```console
$ sudo chmod 0400 ipmi_exporter_config.yml
```

Start the exporter:

```console
$ docker compose up -d
```

Check its status; `STATUS` reads `healthy` once the healthcheck passes:

```console
$ docker compose ps
```

Scrape one BMC through it:

```console
$ curl -s 'http://127.0.0.1:9290/ipmi?target=192.0.2.10' | grep '^ipmi_up'
```

### Scrape the Exporter From Prometheus

The exporter reads a BMC only when Prometheus asks, so the scrape job does the targeting: copy each listed BMC into the `target` parameter, keep it as the `instance` label, and send the request to the exporter. The [Prometheus Field Manual](/docs/prometheus/) explains relabeling. Add this job to `prometheus.yml`, using `127.0.0.1:9290` as the replacement for the Compose deployment:

```yaml
scrape_configs:
  - job_name: ipmi
    metrics_path: /ipmi
    params:
      module: [default]
    scrape_interval: 1m
    scrape_timeout: 50s
    static_configs:
      - targets:
          - bmc01.example.test
          - bmc02.example.test
    relabel_configs:
      # Hand the BMC name to the exporter as ?target=...
      - source_labels: [__address__]
        target_label: __param_target
      # Keep the BMC name as the instance label on every series.
      - source_labels: [__param_target]
        target_label: instance
      # Send the scrape itself to the exporter, not to the BMC.
      - target_label: __address__
        replacement: ipmi-exporter.hardware-monitoring.svc:9290
```

Collectors run in sequence, each able to wait the module's `timeout`, so size `scrape_timeout` for your slowest BMC.

### Alert on Hardware Faults

Metrics help only when someone acts on them, and alerting rules tell Prometheus when to notify a person. Alert first on `ipmi_up == 0` (the exporter could not read a BMC), on `ipmi_fan_speed_state`, `ipmi_temperature_state`, `ipmi_voltage_state` or `ipmi_sensor_state` above 0 (a sensor outside its nominal range), and on `ipmi_chassis_power_state == 0` for hosts that should be on. The four sensor `_state` metrics use `0` for nominal, `1` for warning and `2` for critical. The chassis metrics use different values: `ipmi_chassis_power_state` is `1` for on and `0` for off, and `ipmi_chassis_drive_fault_state` and `ipmi_chassis_cooling_fault_state` are `1` for no fault and `0` for a fault, so alert on those when they equal `0`. A starting rule file; save it as `hardware.rules.yml` and list it under `rule_files` in `prometheus.yml`:

```yaml
groups:
  - name: hardware
    rules:
      # The exporter cannot read this BMC: network, account or BMC fault.
      - alert: BMCUnreachable
        expr: ipmi_up == 0
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }}: collector {{ $labels.collector }} cannot read the BMC"
      # A fan, temperature, voltage or other sensor left its nominal range.
      - alert: HardwareSensorNotNominal
        expr: >
          ipmi_fan_speed_state > 0 or ipmi_temperature_state > 0
          or ipmi_voltage_state > 0 or ipmi_sensor_state > 0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }}: sensor {{ $labels.name }} is not nominal"
      # The chassis reports a drive or cooling fault (0 means a fault here).
      - alert: ChassisFault
        expr: ipmi_chassis_drive_fault_state == 0 or ipmi_chassis_cooling_fault_state == 0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.instance }}: the chassis reports a drive or cooling fault"
```

The [Prometheus Field Manual](/docs/prometheus/#recording-and-alerting-rules) covers rule files, the `for` duration and routing alerts to people.

### If IPMI Over LAN Is Off

When you turn IPMI over LAN off, the IPMI exporter has nothing to read. The Redfish exporter with the most recent activity is fishymetrics: release **0.21.0** in December 2026, image `comcast/fishymetrics`, the same multi-target pattern (`/scrape?model=<model>&target=<bmc>`), credentials from the `BMC_USERNAME` and `BMC_PASSWORD` environment variables or HashiCorp Vault, and a Helm chart kept in its repository rather than a published chart repository. Its collectors are tuned to the server models its maintainers run, so test it against yours first.

### Prepare the Exporter for Production

These deployments are a lab starting point. For production, source BMC credentials from your secret store ([the Secrets manual](/docs/secrets/)), add TLS and basic authentication with `--web.config.file` if anything besides Prometheus can reach the exporter ([the TLS Certificates manual](/docs/tls_certificates/)), and run one exporter per management network.

## Secure the BMC

A BMC needs more protection than any host it manages: whoever controls it can power the host off, boot their own ISO, read the console and flash firmware, and none of that shows in the host's logs. The [Node and VM Hardening Field Manual](/docs/node_hardening/) states the rule from the host side; this section gives the BMC steps.

### Isolate the Management Network

Cable every BMC's dedicated port to a management network that carries nothing else: its own switches or VLAN, no route from user or server networks, no route to the internet. Reach it only through a jump host or a management VPN with its own authentication. Avoid shared LOM on production NICs. Allow only what you use: HTTPS (443) for Redfish and the web UI, UDP 623 if you still need IPMI, and any ports the BMC's KVM uses. The [Network Switches Field Manual](/docs/network_switches/) covers building the management VLAN and its access lists.

### Change Default Credentials and Manage Accounts

Many current servers ship with a unique default password on a pull-out tag; older, refurbished and some low-cost servers still ship a well-known default. Change it before the BMC joins the network, then:

- Create named accounts, or connect the BMC to your directory (LDAP or Active Directory through the Redfish `AccountService`), instead of sharing one administrator.
- Use the least role that does the job. Redfish defines `Administrator`, `Operator` and `ReadOnly`; monitoring gets `ReadOnly`.
- Keep the remaining local administrator password unique per BMC, in your secret store, so one leak opens one server, not the fleet.

Audit the accounts on a BMC:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/AccountService/Accounts | jq -r '.Members[]."@odata.id"'
```

### Turn Off IPMI Over LAN Where Redfish Suffices

IPMI 2.0 has a design flaw firmware cannot fix: during the RAKP (Remote Authenticated Key-Exchange Protocol) handshake, a BMC sends a salted hash of a user's password to anyone who asks for that user name, before authentication completes, so an attacker on the network can guess the password offline (CVE-2013-4786). Strong unique passwords and isolation limit the damage; turning IPMI over LAN off removes it.

Once your tools speak Redfish, turn it off in the manager's network protocol settings. Find the manager ID with `GET /redfish/v1/Managers`, then:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X PATCH -H 'Content-Type: application/json' \
    -d '{"IPMI": {"ProtocolEnabled": false}}' \
    https://bmc01.example.test/redfish/v1/Managers/<manager-id>/NetworkProtocol
```

The same `NetworkProtocol` resource controls SSH, SNMP, SSDP, Telnet and the BMC's other services; turn off each one you do not use. If you must keep IPMI, allow cipher suite 17, disable suite 0 (no authentication), and confirm suite 0 is refused.

### Keep Firmware Current and Replace the Certificate

BMC firmware is an embedded operating system with a web server, TLS library and network stack, and it receives security fixes like any other. Subscribe to each vendor's advisories and patch BMCs on a schedule; [Update Firmware Across a Fleet](#update-firmware-across-a-fleet) covers how.

A BMC ships with a self-signed certificate, which teaches people to accept certificate warnings and lets an attacker on the management network pretend to be the BMC. Replace it with one from your internal certificate authority. Redfish standardizes this in `CertificateService`: `GenerateCSR` makes the BMC create a key and a signing request, and `ReplaceCertificate` installs the signed certificate in the HTTPS certificate collection under the manager's `NetworkProtocol`. The [TLS Certificates Field Manual](/docs/tls_certificates/) covers running the authority and monitoring expiry.

Finally, forward the manager's `LogServices` (logins, configuration changes, firmware updates) through syslog or Redfish event subscriptions, so BMC changes are recorded somewhere the BMC cannot erase.

## Update Firmware Across a Fleet

Patching the BMC is one part of a larger job. BMC, UEFI, controller, NIC, disk and power supply firmware each ship fixes on their own schedule. Updating hundreds of servers without an outage needs the same care as a software rollout: know what runs where, test, roll out in stages, and plan the way back.

### Inventory Firmware Versions First

The Redfish `UpdateService` lists every firmware component the BMC knows, with its version, in `FirmwareInventory`:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/UpdateService/FirmwareInventory | jq -r '.Members[]."@odata.id"'
```

Collect it from every BMC on a schedule. Inside Linux, `fwupdmgr get-devices` lists what fwupd can update from the LVFS (Linux Vendor Firmware Service), for vendors that publish there.

### Roll Out in Stages: Lab, Canary, Then Waves

Build each update as a tested baseline: one set of versions for one hardware model, from the vendor's bundle, applied in the order its release notes specify. Then roll it out like software:

1. Apply the baseline to a lab server of that model and run real load on it for days.
2. Apply it to a canary group in production: a few servers in different racks whose loss the platform tolerates. The canary group shows a problem before it reaches the rest of the fleet.
3. Apply it to the rest in waves (batches of servers, one batch at a time), each no larger than the failure your platform survives. Drain each host first: cordon and drain a Kubernetes node; set the storage system's maintenance flag on a storage node so it does not start rebuilding.

Redfish can make the BMC fetch an image from your firmware server with `SimpleUpdate`, which returns a task to follow:

```console
$ curl -s --cacert bmc-ca.pem -u operator -X POST -H 'Content-Type: application/json' \
    -d '{"ImageURI": "https://firmware.example.test/bmc/<firmware-file>"}' \
    https://bmc01.example.test/redfish/v1/UpdateService/Actions/UpdateService.SimpleUpdate
```

The BMC answers `202 Accepted`, and the response body is the task resource. Its `@odata.id` is the task's URI, usually under `/redfish/v1/TaskService/Tasks/`. The `Location` response header names a task monitor instead: a URI that answers `202` until the operation ends, then returns the operation's result. Read the task until `TaskState` reads `Completed`. `Exception` means the update failed, `Cancelled` (or `Killed` on older BMCs) means it was stopped, and `Messages` says why:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test<task-uri> | jq '{TaskState, PercentComplete, Messages}'
```

BMCs that cannot fetch from a URL accept an upload at the `MultipartHttpPushUri` that `UpdateService` names. Most UEFI, controller and NIC updates apply at the next host reboot, so an update is done only when the host has rebooted and the inventory shows the new version. Drive both steps from automation; the [Ansible Field Manual](/docs/ansible/) shows the pattern.

### Plan the Rollback Before You Start

Firmware is harder to roll back than software, so know the way back for each component before the first wave:

- **BMC firmware** often keeps the previous image in a second flash bank; confirm yours does before relying on it.
- **UEFI firmware** may refuse a downgrade after a security fix raises its anti-rollback version, so the old version can be gone for good.
- **A UEFI update changes the measured boot state.** Hosts that open encrypted disks with a TPM key sealed to that state can stop booting unattended; the [Linux Hardening Field Manual](/docs/linux_hardening/) covers keeping a recovery key for this case.
- **An interrupted update can leave a component unable to start.** Never cut power during an update, and do not update a server whose power supplies are not both healthy.

Record before and after versions for every server in each wave, so a fault a week later traces to a change.

## Run Disconnected

Every task above fetched something: firmware, boot files, installer images, container images. Without internet access, serve everything locally: firmware bundles from an internal HTTPS server for `SimpleUpdate`, and iPXE binaries and installer images from the provisioning server. Mirror the exporter image and chart into your internal registry; the [Zarf Field Manual](/docs/zarf/) covers packaging both. Keep a laptop with ipmitool, curl and jq that can join the management network directly, for when the network's own services are down.

## Failure Modes and Fixes

Each entry starts from what you see, lists the likely causes with the most common first, gives the command that tells them apart, and then the fix.

### The BMC Does Not Answer on the Network

Symptom: the BMC's web page and Redfish time out, and ping to the BMC fails, while the host itself still runs.

Causes, in order: the network path (the cable is in the wrong port, the switch port is down or in the wrong VLAN); the BMC's own network settings changed (DHCP gave it a new address, its NIC mode moved to shared LOM, or a VLAN tag was set); or the BMC firmware stopped responding. If you can log in to the host, read the BMC's settings in-band, as [Run `ipmitool` on the Host Itself](#run-ipmitool-on-the-host-itself) describes:

```console
$ sudo ipmitool lan print 1
```

Check `IP Address`, `IP Address Source`, `MAC Address` and `802.1q VLAN ID`. If any of them is wrong, set it through the BMC's setup screen or `ipmitool lan set`. If they are right, find the MAC address on the switch and check that port's link and VLAN ([Network Switches Field Manual](/docs/network_switches/)). If the settings and the switch port are both right, the cause is narrower but not proven: an access list, a route or a disabled protocol on the BMC can still block you. From a host on the management segment, test the service you need, such as `curl -s --cacert bmc-ca.pem https://bmc01.example.test/redfish/v1/`, which needs no credentials, and check the management network's access lists and routes and the BMC's `NetworkProtocol` settings. If those are right too, or the in-band command hangs, the BMC firmware has probably stopped responding. Restart it from the host as a planned maintenance step. A cold reset restarts only the BMC; the host keeps running, but you lose the BMC console, virtual media and sensor readings for a few minutes while the BMC starts again:

```console
$ sudo ipmitool mc reset cold
```

If the BMC answers neither way, removing every power cord for a minute restarts it. That also stops the host, so drain the host first.

### `ipmitool` Cannot Establish an RMCP+ Session

Symptom: every ipmitool command to one BMC prints `Error: Unable to establish IPMI v2 / RMCP+ session`, often right after you upgrade ipmitool to 1.8.19.

Causes, in order: a wrong user name or password (ipmitool prints the same error); the BMC does not offer cipher suite 17, the new default, which is common on older BMC firmware; the account is not allowed IPMI over LAN access, or IPMI over LAN is off; or a firewall blocks UDP 623. Retry with cipher suite 3:

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E -C 3 chassis power status
```

If suite 3 works, the BMC lacks suite 17: update the BMC firmware or enable suite 17 in its IPMI settings, and use `-C 3` only on the isolated management network until then. If suite 3 fails too, check the account in the BMC web page or under the Redfish `AccountService`, and check that `IPMI.ProtocolEnabled` is `true` in the manager's `NetworkProtocol` resource.

### The Server Will Not PXE Boot

Symptom: the host tries network boot and moves on to the next boot device, stays at "Start PXE over IPv4", or gets an address but fails to fetch a file.

Causes, in order: boot mode and boot file disagree (a UEFI host offered a BIOS file, or the reverse); network boot is off on the cabled port; the DHCP request never arrives (wrong VLAN, no DHCP relay on a routed segment, or a switch port still blocked while spanning tree converges); the port belongs to an LACP bond on the switch, which keeps it down because firmware cannot negotiate LACP; Secure Boot rejects an unsigned iPXE; or a firewall blocks TFTP (UDP 69) or HTTP. Watch the console through the BMC for the firmware's own error, and watch the exchange on the provisioning server:

```console
$ sudo tcpdump -ni eth1 port 67 or port 68 or port 69
```

No request points to the switch: fix the VLAN or relay, make the port an edge port (often called portfast), and for bonded ports enable the vendor's LACP fallback, which lets a port come up alone without an LACP partner ([Network Switches Field Manual](/docs/network_switches/)). A request with no offer points to the DHCP configuration, such as a missing `client-arch` match. A failed fetch after an offer points to the file path, firewall or boot mode. A file Secure Boot refuses needs the Secure Boot iPXE build.

### Virtual Media Disconnects After a Reboot

Symptom: the installer boots from virtual media, reboots for its second stage, and then cannot find its source, or the host shows "no bootable device".

Causes, in order: the BMC ejects the media on a host reset because its eject policy ties the mount to power events or to the session that inserted it (the Redfish schema defines `OnPowerOff` and `Session` policies for this case); the BMC lost its HTTP connection to the image server during the reboot (a short timeout, a redirect, or an untrusted certificate); or the BMC itself restarted. Many BMCs drop virtual media across a host reboot. Read the slot after the failure:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/VirtualMedia/<media-id> | jq '{Inserted, ConnectedVia, Image, EjectPolicy}'
```

The lasting fix: provision over PXE and iPXE, where each boot stage fetches what it needs and reboots do not matter. If virtual media is the only option, use an installer that loads into memory in one stage, set `EjectPolicy` to `Persistent` where supported, and update the BMC firmware.

### The Host Starts the Installer Again After the Install

Symptom: the installation finished, but at the next reboot the host boots the installer, or the network installer, again instead of the new system.

Causes, in order: the boot override was set to `Continuous` instead of `Once`; the ISO is still inserted and the firmware's boot order puts the virtual CD before the disk; the PXE server still offers this host an installer. Read the override and the boot order the BMC holds:

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id> | jq '.Boot'
```

If `BootSourceOverrideEnabled` reads `Continuous`, clear it with the `Disabled` `PATCH` from [Use Redfish](#use-redfish). Eject the media with `VirtualMedia.EjectMedia`, then reboot. For a PXE install, mark the host as installed in your provisioning system, or remove its entry from the DHCP configuration, so the next network boot falls through to the disk.

### Large Transfers Stall but Small Ones Work

Symptom: ping works and SSH logs in, but file copies, image pulls, replication or TLS handshakes hang. Often it started when someone enabled jumbo frames, frequently on 25G or faster NICs.

Causes, in order: an MTU mismatch, where one hop (a host NIC, switch port, VLAN interface or bond member) is still at 1500 and drops 9000-byte frames; ICMP "fragmentation needed" messages blocked, so the sender never learns the path MTU; or an offload or firmware bug that corrupts large segments. Test with the largest payload that should fit:

```console
$ ping -M do -s 8972 -c 3 <peer-address>
```

If that fails and `-s 1472` succeeds, the path passes 1500-byte IPv4 packets but not 9000-byte ones. The limit is somewhere between the two, so narrow it with intermediate sizes, then find the hop by checking each interface, bond member and VLAN subinterface with `ip -d link show`. The fix: keep 1500 unless every hop is set end to end and the ping proves it. If MTUs match and transfers still stall, turn TSO and GRO off on one host as a test. The change lasts until reboot:

```console
$ sudo ethtool -K <interface> tso off gro off
```

If that cures it, update NIC firmware and driver together, then turn the offloads back on. The [Networking Field Manual](/docs/networking/) covers MTU problems behind tunnels.

### A Disk Shows Healthy in the OS but the Controller Reports Errors

Symptom: the controller CLI, the BMC's storage page or its event log reports media errors, predictive failure or a degraded virtual drive, but `smartctl /dev/sda` shows nothing wrong.

Causes, in order: the operating system sees the controller's virtual drive, not the physical disks; the controller found errors during a patrol read or consistency check, scans the operating system never sees; or the errors are on the path (cable, backplane, expander), not the disk. Read the physical disk through the controller:

```console
$ sudo smartctl -x -d megaraid,0 /dev/sda
```

Compare it with the controller's per-disk error and predictive failure counts. Media errors and reallocated or pending sectors mean a failing disk: replace it while the array has redundancy, and let the rebuild finish before you touch another disk. Rising CRC errors on a clean surface point to the cable or slot. Then alert on controller and BMC storage health, not only on what the operating system reports.

### Every BMC Shows `ipmi_up` 0

Symptom: after deploying the exporter, every `ipmi_up` series is `0` and its log repeats `connection timeout`.

Causes, in order: no route or a blocking firewall or NetworkPolicy between the exporter and the BMCs on UDP 623; IPMI over LAN is off on the BMCs; or a wrong account, which usually shows as an authentication error instead. Run the same read from inside the exporter; `-P` prompts for the password:

```console
$ kubectl exec -it --namespace hardware-monitoring deploy/ipmi-exporter -- bmc-info -h 192.0.2.10 -u monitor -P -D LAN_2_0 -l user
```

On the Compose host, run the same `bmc-info` command through `docker compose exec ipmi-exporter`. A timeout means network or protocol; an authentication error means account, password or privilege. If policy keeps IPMI off, use a Redfish exporter ([If IPMI Over LAN Is Off](#if-ipmi-over-lan-is-off)).

## Choosing IPMI or Redfish

Build new tooling on Redfish: HTTPS with real certificates, role-based accounts, and one standard schema for virtual media, BIOS, Secure Boot, certificates and firmware, still being extended while IPMI is frozen. Keep IPMI only for quick ipmitool checks, Serial over LAN, and tools that speak nothing else; isolate it, use cipher suite 17 and a low-privilege account, and plan the day you turn it off.

## Quick Reference

### `ipmitool`

Remote commands take `-I lanplus -H <bmc> -U <user> -E`, with the password in `IPMI_PASSWORD`. On the host itself, run them with `sudo` and no options.

| Task | Command |
| --- | --- |
| Power state | `chassis power status` |
| Power on, off, hard reset, power cycle, graceful off | `chassis power on`, `off`, `reset`, `cycle`, `soft` |
| One-time UEFI PXE boot | `chassis bootdev pxe options=efiboot` |
| One-time boot from virtual CD | `chassis bootdev cdrom options=efiboot` |
| Confirm the boot override | `chassis bootparam get 5` |
| Chassis state, restore policy, faults | `chassis status` |
| Light the locate LED for 60 seconds | `chassis identify 60` |
| Model and serial numbers | `fru print` |
| BMC firmware version | `mc info` |
| One sensor type | `sdr type Temperature` |
| BMC accounts | `user list 1` |
| Sensors | `sdr elist` |
| System Event Log | `sel elist` |
| Serial console (leave with `~.`, or `~~.` inside SSH) | `sol activate` |
| Free a stuck serial console session | `sol deactivate` |
| Use cipher suite 3 for an older BMC | add `-C 3` |
| BMC network settings (on the host) | `sudo ipmitool lan print 1` |
| Restart the BMC only (on the host) | `sudo ipmitool mc reset cold` |

### Redfish

| Task | Method and URI |
| --- | --- |
| Service root (no credentials) | `GET /redfish/v1/` |
| Reset the host | `POST /redfish/v1/Systems/<id>/Actions/ComputerSystem.Reset` with `ResetType` |
| One-time boot override | `PATCH /redfish/v1/Systems/<id>` with `Boot.BootSourceOverrideTarget` and `BootSourceOverrideEnabled: Once` |
| BIOS attributes | `GET /redfish/v1/Systems/<id>/Bios`; `PATCH` the resource `@Redfish.Settings` names |
| Virtual media | `POST .../VirtualMedia/<id>/Actions/VirtualMedia.InsertMedia` or `VirtualMedia.EjectMedia` |
| Firmware inventory and update | `GET /redfish/v1/UpdateService/FirmwareInventory`; `POST .../UpdateService.SimpleUpdate` with `ImageURI`; read the task at the response body's `@odata.id` until `TaskState` is `Completed` |
| Turn off IPMI over LAN | `PATCH /redfish/v1/Managers/<id>/NetworkProtocol` with `IPMI.ProtocolEnabled: false` |
| Clear a boot override | `PATCH /redfish/v1/Systems/<id>` with `Boot.BootSourceOverrideEnabled: Disabled` |
| Power on after an outage | `PATCH /redfish/v1/Systems/<id>` with `PowerRestorePolicy: AlwaysOn` |
| Host MAC addresses | `GET /redfish/v1/Systems/<id>/EthernetInterfaces/<nic-id>` |
| Locate LED | `PATCH /redfish/v1/Chassis/<id>` with `LocationIndicatorActive: true` |
| Identify an unknown BMC | `GET /redfish/v1/` and read `Vendor`, `Product` |

### Host Checks

| Check | Command |
| --- | --- |
| Secure Boot state | `mokutil --sb-state` |
| UEFI boot mode | `ls /sys/firmware/efi` (exists only after a UEFI boot) |
| IOMMU active | `ls /sys/kernel/iommu_groups \| wc -l` (non-zero) |
| NIC driver and firmware | `ethtool -i <interface>` |
| NIC offloads | `ethtool -k <interface>` |
| Bond and LACP state | `cat /proc/net/bonding/bond0` |
| Path MTU for 9000 | `ping -M do -s 8972 -c 3 <peer-address>` |
| Disk health, direct or behind MegaRAID | `sudo smartctl -x /dev/<disk>`, `sudo smartctl -x -d megaraid,<n> /dev/sda` |
| NVMe health | `sudo nvme log smart /dev/nvme0` |

### Hardware Monitoring and Ports

| Item | Value |
| --- | --- |
| Chart and image | `prometheus-community/prometheus-ipmi-exporter` 0.8.2; `prometheuscommunity/ipmi-exporter:v1.10.1` |
| Test one BMC | `curl -s 'http://127.0.0.1:9290/ipmi?target=<bmc>'` |
| First alerts | `ipmi_up == 0`; `ipmi_fan_speed_state`, `ipmi_temperature_state`, `ipmi_voltage_state` or `ipmi_sensor_state` above 0 (1 warning, 2 critical); `ipmi_chassis_drive_fault_state` or `ipmi_chassis_cooling_fault_state` `== 0` (a fault); `ipmi_chassis_power_state == 0` for hosts that should be on |
| Ports | UDP 623 IPMI; TCP 443 Redfish; UDP 67 and 68 DHCP; UDP 69 TFTP; TCP 9290 exporter |

## Sources

- [DMTF Redfish standards page](https://www.dmtf.org/standards/redfish): Redfish specification and schema bundle.
- [DMTF Redfish-Publications repository](https://github.com/DMTF/Redfish-Publications): the 2026.2 schemas behind every Redfish property used.
- [Intel IPMI home page](https://www.intel.com/content/www/us/en/products/docs/servers/ipmi/ipmi-home.html): no further IPMI specification updates planned.
- [NVD entry for CVE-2013-4786](https://nvd.nist.gov/vuln/detail/CVE-2013-4786): the IPMI 2.0 RAKP password hash disclosure.
- [ipmitool on Codeberg](https://codeberg.org/IPMITool/ipmitool): upstream, release 1.8.19, options and cipher suite 17.
- [Prometheus IPMI exporter](https://github.com/prometheus-community/ipmi_exporter): release 1.10.1, configuration and metrics.
- [IPMI exporter metrics reference](https://github.com/prometheus-community/ipmi_exporter/blob/master/docs/metrics.md): `ipmi_up` and the meaning of the sensor `_state` values.
- [Prometheus alerting rules](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/): the rule file format.
- [FreeIPMI](https://www.gnu.org/software/freeipmi/): `bmc-info` and the tools inside the exporter image.
- [`prometheus-community/prometheus-ipmi-exporter` on Artifact Hub](https://artifacthub.io/packages/helm/prometheus-community/prometheus-ipmi-exporter): chart 0.8.2 and `configSecret`.
- [Prometheus multi-target exporter guide](https://prometheus.io/docs/guides/multi-target-exporter/): the scrape job relabeling.
- [fishymetrics](https://github.com/Comcast/fishymetrics): Redfish exporter release 0.21.0.
- [smartmontools](https://www.smartmontools.org/): `smartctl` options and device types; release 7.5.
- [nvme-cli](https://github.com/linux-nvme/nvme-cli): release 3.3 and `nvme log smart`.
- [Ceph hardware recommendations for storage devices](https://docs.ceph.com/en/latest/start/hardware-storage-devices/): HBAs over RAID for OSDs.
- [iPXE 2.0.0 release](https://github.com/ipxe/ipxe/releases/tag/v2.0.0): Secure Boot shim and boot binaries.
- [IANA Processor Architecture Types](https://www.iana.org/assignments/dhcpv6-parameters/dhcpv6-parameters.xhtml): DHCP option 93 values.
- [dnsmasq manual page](https://thekelleys.org.uk/dnsmasq/docs/dnsmasq-man.html): the PXE configuration options and `--test`.
- [MAAS 3.8 LTS announcement](https://canonical.com/blog/15-years-of-long-term-support-for-bare-metal-automation-with-maas): MAAS 3.8 LTS.
- [Tinkerbell repository](https://github.com/tinkerbell/tinkerbell) and [CNCF project page](https://www.cncf.io/projects/tinkerbell/): release 0.26.0 and sandbox status.
- [Metal3 supported hardware](https://book.metal3.io/bmo/supported_hardware) and [CNCF project page](https://www.cncf.io/projects/metal3-io/): boot methods and incubating status.
- [Linux kernel bonding documentation](https://docs.kernel.org/networking/bonding.html) and [SR-IOV how-to](https://docs.kernel.org/PCI/pci-iov-howto.html): bond modes and SR-IOV.
- [Ansible community.general Redfish modules](https://docs.ansible.com/ansible/latest/collections/community/general/redfish_command_module.html): Redfish automation.
- [fwupd](https://fwupd.org/): Linux firmware updates through the LVFS.
- [Nmap reference guide](https://nmap.org/book/man.html): port selection, `--open` and greppable output.
- [OpenSSL `s_client` and `x509` commands](https://docs.openssl.org/master/man1/openssl-s_client/): reading and fingerprinting a server certificate.
