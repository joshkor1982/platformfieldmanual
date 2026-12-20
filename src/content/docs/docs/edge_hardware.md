---
title: "Edge Hardware Field Manual"
description: "Choose, image, power, secure, network and recover small edge computers, from single-board computers to rugged servers, and join them to a K3s cluster that schedules work onto them on purpose."
sidebar:
  label: "Edge Hardware"
  order: 39
---

Download the [Edge Hardware PDF](/field-manuals/edge_hardware.pdf) for offline use, the [EPUB](/field-manuals/epub/edge_hardware.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#edge-hardware-field-manual).

## About This Manual

Choose, image, deploy and recover small computers at remote sites. This manual covers single-board computers in the Raspberry Pi class, GPU edge boards in the NVIDIA Jetson class, mini PCs and fanless industrial boxes, and rugged short-depth servers, including their storage, power, networking and K3s enrollment. It is for platform engineers who buy, build, ship and support these devices. Other manuals own the neighboring topics: [Linux Hardening](/docs/linux_hardening/) and [Node Hardening](/docs/node_hardening/), [Kubernetes](/docs/kubernetes/), [Networking](/docs/networking/) and [Network Switches](/docs/network_switches/), rack server BMCs in [Servers and Out-of-Band Management](/docs/servers_oob/), site power in [Power](/docs/power/), tunnels in [WireGuard](/docs/wireguard/), and packaging for disconnected sites in [Zarf](/docs/zarf/). Read the Networking and Kubernetes manuals first if those topics are new. If a device is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Every version, flag and default was checked against vendor and project documentation on 2026-12-12. It was written against **K3s v1.37.3+k3s1** (released 2026-12-02, the current `stable` channel), **Node Feature Discovery v0.20.1** with Helm chart **0.20.1** (released 2026-10-23), **Raspberry Pi Imager 2.0.12** (released 2026-10-08), **JetPack 7.2.2 with Jetson Linux 39.2.2**, and the images `quay.io/prometheus/node-exporter:v1.13.1` and `eclipse-mosquitto:2.1.4-alpine`. K3s is a CNCF Sandbox project, accepted on 2020-08-19; Node Feature Discovery is a Kubernetes SIGs project, not a separate CNCF project. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

Edge hardware is any computer that runs where the work happens instead of in a data center: a sensor gateway on a pole, an inference box in a vehicle, a small server at a remote site. The software is often the same as in a cloud. What changes is everything around it: nobody is on site, power fails without warning, the link is slow or down, and the box sits in heat, dust and vibration where someone could take it.

Four classes of hardware cover most edge work:

| Class | Typical CPU | Typical Storage | Remote Management | Typical Use |
| --- | --- | --- | --- | --- |
| Single-board computer (SBC), Raspberry Pi class | ARM64 | microSD, eMMC, or NVMe through an adapter | Serial console only | Sensor gateways, protocol bridges |
| GPU edge board, NVIDIA Jetson class | ARM64 with an integrated GPU | eMMC or NVMe | Debug serial console; USB recovery | Video analytics and inference near the sensor |
| Mini PC or fanless industrial box | x86-64, sometimes ARM64 | NVMe or SATA SSD | Intel Active Management Technology (AMT) on some business models | Site services, small clusters |
| Rugged short-depth server | x86-64 | Enterprise SSDs, often with power-loss protection | A baseboard management controller (BMC) | K3s servers, storage, many workloads |

Three ideas run through the rest of this manual:

1. **The image is the unit of deployment.** Build one tested image per hardware class. A small file read at first boot gives each unit its own name, network settings and credentials.
2. **Every write and every power event is a risk.** Flash wears out, and a power cut mid-write can corrupt a filesystem. The device must survive losing power at any instant.
3. **The recovery path cannot depend on the thing that broke.** If SSH over the primary link is the only way in, one bad network change leaves the box unreachable until someone visits.

A concrete example: a remote site runs a short-depth server as the K3s server, two Jetson-class boards running video inference, and a Raspberry Pi bridging a serial sensor to MQTT, all in one cluster. Labels and taints keep inference pods on the GPU boards and general workloads off the Pi. Each device boots a signed image and rolls back by itself if an update fails to come up healthy. The figure shows this site, including the second way in that keeps working when the primary link fails.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/edge_hardware-light.svg" alt="One remote site in three lanes: the remote hub, the site rack and the edge devices. In the edge lane, a Raspberry Pi bridges a serial sensor to MQTT, and two Jetson-class boards carry a GPU taint so only inference pods land on them. The Pi and the Jetson boards run the K3s agent, and each one dials the K3s server in the site rack on TCP 6443. The K3s server also reads a UPS over USB through NUT. The site's primary link to the remote hub is down, so a cellular modem carries a second path: the site dials out over WireGuard to a hub you control, which needs no inbound rule at the site, and you reach the site through that hub." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/edge_hardware-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Each agent dials the K3s server inside the site, and the site dials out to the hub, so no inbound rule is open to the outside. When the primary link fails, the cellular WireGuard path still reaches the hub.</figcaption>
</figure>

## Choose the Hardware

Every later decision, from images to scheduling, follows from what you buy. Before you buy, write down four things for each site: the workload, the power budget, the environment, and how a failed unit gets replaced. [The Capacity Math manual](/docs/capacity_math/) covers sizing memory, CPU and disk for a workload.

### Choose a CPU Architecture

Edge hardware uses two CPU architectures. ARM64 (also called AArch64) runs SBCs, Jetson boards and some fanless boxes. x86-64 (called AMD64 by distributions, registries and Kubernetes) runs most mini PCs and servers. A binary built for one does not run on the other.

Containers make this visible. An image tag can point to an index with one image per architecture, and the runtime pulls the one that matches. If the tag points to a single AMD64 image instead, an ARM64 node pulls it and the container fails with `exec format error`. If the tag is an index with no ARM64 entry, the pull itself fails. Check before you depend on an image:

```console
$ docker buildx imagetools inspect quay.io/prometheus/node-exporter:v1.13.1
```

The output has a `Platform:` line per architecture; look for `linux/arm64`.

Architecture also shapes boot and kernel. x86-64 machines boot standard UEFI and run distribution kernels. ARM64 boards boot vendor firmware: the Raspberry Pi has an EEPROM bootloader, and Jetson boards boot firmware from NVIDIA's Jetson Linux board support package (BSP), the bundle of kernel, drivers and firmware for that hardware, so you run NVIDIA's kernel (6.8 in Jetson Linux 39.2.2) on NVIDIA's schedule. Avoid 32-bit ARM (armhf) for new work.

Kubernetes records the architecture on every node as the label `kubernetes.io/arch`, with values such as `arm64` and `amd64`. [Deploy to Edge Nodes](#deploy-to-edge-nodes) uses it to send each workload to hardware that can run it.

### Size Memory, GPU and Network Ports

Memory on SBCs and Jetson modules is soldered, so buy the size you need for the device's whole life. Servers take ECC (error-correcting code) memory, which corrects single-bit errors; SBCs do not. A Jetson module shares one memory pool between CPU and GPU, so a model that needs 6 GB of GPU memory takes 6 GB from everything else.

A GPU at the edge is either integrated, as on Jetson, or a discrete PCIe card. The difference matters to Kubernetes: a discrete NVIDIA card appears on the PCI bus where tools can detect it, and a Jetson's integrated GPU does not. [On Kubernetes With Helm](#on-kubernetes-with-helm) labels both.

Count the network ports a site needs (uplink, sensors, management) and buy them on the board. Prefer network chips with mainline Linux drivers, meaning drivers included in the standard Linux kernel, so they keep working after kernel updates. USB network adapters lose their connection under vibration.

### Budget Power and Heat

Every watt a device draws becomes heat the enclosure must shed, so power and heat are one budget. Take the supply requirement from the vendor: Raspberry Pi recommends its 27 W USB-C supply for the Raspberry Pi 5, and a weaker supply causes undervoltage, which shows up as random resets and corrupted writes.

Every SoC (system on a chip, the processor package on an SBC or Jetson) slows down when hot, which is called thermal throttling. A Raspberry Pi progressively throttles its Arm cores between 80 C and 85 C and throttles the cores and GPU at 85 C; the official Raspberry Pi 5 fan starts at 50 C. On the Jetson Orin series, Jetson Linux starts software throttling at 99.0 C and hardware throttling at 103.0 C on standard modules. Jetson boards also have power modes that cap power draw; query the current one:

```console
$ sudo nvpmodel -q
```

A fanless box uses its chassis as the heatsink, so in a sealed cabinet in direct sun it can throttle well inside its datasheet range. [The Power manual](/docs/power/#the-power-budget-is-the-cooling-budget) shows how to turn watts into the cooling a cabinet or room needs.

### Match the Environment

Three datasheet numbers matter at the edge: the operating temperature range (not the storage range, which only applies while the box is off), the ingress protection rating, and the shock and vibration rating. The ingress protection (IP) code from IEC 60529 has two digits, the first for solids such as dust and the second for water; IP65 means dust-tight and protected against water jets. Rugged vendors often cite MIL-STD-810, a US military standard of environmental test methods; the claim means something only when the vendor names the methods and levels.

For dust and vibration, prefer fanless designs (fans pull dust in), avoid spinning disks, and use screw-held M.2 drives, latching connectors and strain relief. Test one unit in the real enclosure under the real workload before you buy a hundred.

## Store Data So It Survives

Check storage early when you plan or debug an edge device, because worn flash and interrupted writes can both stop it from booting: flash wears out as you write to it, and a power cut mid-write can leave a filesystem inconsistent. This section picks the medium, shows how to read its wear, then reduces both risks.

### Pick the Medium

| Medium | Endurance | Health Reporting | Use It For |
| --- | --- | --- | --- |
| microSD card | Lowest | Consumer cards usually report no useful wear estimate; some industrial cards expose vendor-specific lifetime and error counters, so check support for the exact card and reader | Boot media on low-write devices, or industrial endurance cards |
| eMMC (soldered flash) | Moderate | Life-time estimates from eMMC 5.0 on | SBCs and Jetson modules with modest writes |
| NVMe SSD, consumer | High; rated in TBW (terabytes written) | SMART log with percentage used | Most edge devices with real write loads |
| SSD with power-loss protection | High | Full SMART log | Servers, databases, anything that must survive power cuts |

SMART (Self-Monitoring, Analysis and Reporting Technology) is the health data a drive reports about itself, such as wear and error counts. Power-loss protection (PLP) is an enterprise SSD feature: capacitors hold enough charge to write the drive's cache to flash when power drops; without it, acknowledged writes can be lost. The K3s documentation says SD cards and eMMC cannot handle the I/O load of etcd, the database that stores cluster state, so put a K3s server on an SSD; an agent can run from eMMC. [The etcd manual](/docs/etcd/) explains why etcd is sensitive to slow disks.

Check eMMC wear with `mmc-utils`. The life-time estimates step from `0x01` (0 to 10 percent of rated life used) toward `0x0a` (90 to 100 percent), and a pre-end-of-life value above `0x01` means reserved blocks are in use:

```console
$ sudo mmc extcsd read /dev/mmcblk0 | grep -E 'Life Time|Pre EOL'
```

Check NVMe wear with `nvme-cli`. Watch `percentage_used`, `media_errors` and `critical_warning`; a rising `unsafe_shutdowns` count means the device keeps losing power without a clean shutdown:

```console
$ sudo nvme smart-log /dev/nvme0
```

Collect these on a schedule. A drive at 80 percent used is a planned replacement, not an outage.

### Write Less

Measure the device's write sources before you change logging; logs are a common one. On devices that ship logs elsewhere, keep the systemd journal in RAM with `/etc/systemd/journald.conf.d/60-edge.conf`:

```ini
[Journal]
# Keep the journal in RAM; ship logs off the box instead.
Storage=volatile
RuntimeMaxUse=64M
```

Restart journald to apply it:

```console
$ sudo systemctl restart systemd-journald
```

If logs must survive a reboot, keep `Storage=persistent` and cap it with `SystemMaxUse=`. Mount filesystems with `noatime` so reads do not write timestamps, and limit container log size as [With Docker Compose](#with-docker-compose) does. [The Linux Hardening manual](/docs/linux_hardening/#logging-off-the-box) covers shipping logs off the box.

### Make the Root Filesystem Read-Only

A read-only root reduces filesystem writes and with them the risk of corruption during a power cut. It does not guarantee that the flash or its controller survives every interruption, so test power-cut recovery on the hardware you choose and keep a recoverable image. An overlay filesystem makes a read-only root practical: the root stays read-only underneath, and a writable layer in RAM sits on top, so programs write normally and every change vanishes at reboot. Keep data you must keep, such as application state and the K3s agent directory, on a separate writable partition.

On Raspberry Pi OS, `raspi-config` turns the overlay on (Performance Options, then Overlay File System). Non-interactively, `0` means enable:

```console
$ sudo raspi-config nonint do_overlayfs 0
```

Reboot to apply it; the same menu can also write-protect the boot partition. On Ubuntu, the `overlayroot` package does the same job with `overlayroot="tmpfs"` in `/etc/overlayroot.conf`.

On an overlay system, a package you install is gone after the next reboot. Either turn the overlay off, update and turn it back on, or update by writing a new image to a second slot, as [A/B Updates and Automatic Rollback](#ab-updates-and-automatic-rollback) describes.

## Keep the Power On and the Box Booting

A filesystem that survives a power cut still needs the box to come back. This section covers riding through short outages, reading a board's power history, powering on when power returns, and rebooting a hung system.

### Ride Through Brownouts With a UPS

A brownout is a voltage dip short of an outage, enough to reset an SBC or corrupt a write. An uninterruptible power supply (UPS) bridges short dips and gives time for a clean shutdown in a long outage; small DC UPS units fit SBCs and routers. Network UPS Tools (NUT) reads the UPS over USB or the network, and its `upsmon` service shuts the host down on low battery. [The Power manual](/docs/power/#nut-shutdown-sequence-and-roles) covers UPS sizing and a coordinated shutdown across several hosts. Ask NUT for the status:

```console
$ upsc <ups-name>@localhost ups.status
```

`OL` means on line power, `OB` on battery, `LB` low battery. Test the chain once by pulling the UPS plug and watching the device shut down cleanly.

### Read a Raspberry Pi's Power and Heat History

A Raspberry Pi records undervoltage and throttling in one number, a bit field where each bit is a separate flag. Read it:

```console
$ vcgencmd get_throttled
```

`throttled=0x0` is clean. The low bits describe the board now, and the high bits record what happened since boot:

| Bit Value | Meaning |
| --- | --- |
| `0x1` | Undervoltage detected now |
| `0x2` | Arm CPU frequency capped now |
| `0x4` | Throttled now |
| `0x8` | Soft temperature limit active now |
| `0x10000` | Undervoltage has occurred since boot |
| `0x20000` | Arm CPU frequency capping has occurred since boot |
| `0x40000` | Throttling has occurred since boot |
| `0x80000` | Soft temperature limit has occurred since boot |

Add the values to read a result. For example, `0x50000` is `0x40000` plus `0x10000`: the board saw undervoltage and throttled since boot, even if it looks healthy now. Any undervoltage bit means the supply or cable is too weak; replace it before you look for software causes.

The kernel also logs each undervoltage event with a timestamp, which tells you whether it happens at boot, under load or at random:

```console
$ sudo dmesg | grep -i undervoltage
```

On a Raspberry Pi 5, read the supply voltage arriving at the board. A healthy USB-C supply reads close to 5 V; readings well below it under load point at the supply or the cable:

```console
$ vcgencmd pmic_read_adc EXT5V_V
```

Read the current Arm CPU clock in hertz. A clock far below the board's rated speed while it is busy means it is throttling now:

```console
$ vcgencmd measure_clock arm
```

Watch temperature and the throttle flags together while you run the real workload; `watch` reruns the commands every two seconds:

```console
$ watch -n 2 'vcgencmd measure_temp; vcgencmd get_throttled'
```

### Power On After an Outage

A box that waits for its power button after an outage stays off until someone visits. On x86-64 machines, set the firmware option named something like "Restore on AC Power Loss" to Power On before the box ships. On a server, set the power restore policy in the BMC, the separate management chip that controls power and console even when the OS is down. With IPMI (Intelligent Platform Management Interface), `-E` reads the password from `IPMI_PASSWORD` so it stays out of shell history:

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E chassis policy always-on
```

Redfish, the current BMC API standard, exposes the same setting as `PowerRestorePolicy` on the computer system resource. [The Servers and Out-of-Band Management manual](/docs/servers_oob/#talk-to-a-bmc-with-ipmi-and-redfish) covers both protocols.

A Raspberry Pi boots when power is applied. On a Raspberry Pi 5, keep `WAIT_FOR_POWER_BUTTON` at its default `0`: with it and `POWER_OFF_ON_HALT` both `1`, the board waits for its button after every power loss. Read the bootloader configuration with `rpi-eeprom-config`. Jetson carrier boards differ; read your carrier board's documentation for automatic power-on and test it by cutting power.

### Reboot Hung Systems With a Watchdog

A watchdog is a hardware timer that resets the machine unless software resets the timer first, so a hung kernel or service manager gets rebooted. systemd drives it with `RuntimeWatchdogSec=`, which defaults to `0` (off); when set, systemd pings the watchdog at least once per half interval. Create `/etc/systemd/system.conf.d/60-watchdog.conf`:

```ini
[Manager]
# Reset the machine if systemd stops responding for 30 seconds.
RuntimeWatchdogSec=30s
# Bound how long a reboot may hang before the hardware forces it.
RebootWatchdogSec=10min
```

Apply it without rebooting:

```console
$ sudo systemctl daemon-reexec
```

Confirm the watchdog device and timeout:

```console
$ sudo wdctl
```

The Raspberry Pi bootloader's `BOOT_WATCHDOG_TIMEOUT` resets the board if the OS does not start in time, but it stops at the handover to the kernel, so use it beside the systemd watchdog. For one service that can hang without crashing, use its `WatchdogSec=` setting; [the Linux and systemd manual](/docs/linux_systemd/) covers it.

## Image and Flash Devices

With hardware and power settled, you need a repeatable way to put software on a device, so any new or replacement unit becomes a working member of the site from one image plus a little per-device configuration.

### Build a Golden Image

A golden image is a tested, versioned disk image for one hardware class, built from a script. It holds the OS, drivers, the container runtime or K3s binary, and your baseline hardening, and nothing unique to one device. cloud-init, the standard Linux tool that configures a machine at first boot from a small data file, then gives each unit its identity.

Strip identity from the image in the image-building environment, immediately before you capture it. Units that share a machine ID confuse DHCP, journald and cluster tools. When cloud-init manages first boot, clear its cached state and logs and reset the machine ID so systemd generates a new one on the next boot:

```console
$ sudo cloud-init clean --logs --machine-id
```

systemd can copy a D-Bus machine ID into `/etc/machine-id`, so make sure `/var/lib/dbus/machine-id` is absent or a symbolic link to `/etc/machine-id`, not a separate copied file:

```console
$ ls -l /var/lib/dbus/machine-id
```

Delete the SSH host keys so each unit generates its own at first boot (cloud-init does this by default), and remove any node credentials, such as a K3s token, that the build left behind:

```console
$ sudo rm -f /etc/ssh/ssh_host_*
```

Capture the image without booting it again. Then boot two test clones and confirm they report different machine IDs and SSH host keys.

Give each unit its name, network settings and join credentials at first boot from cloud-init user data, not by editing the image. Publish a SHA-256 checksum and a signature with every image version; [the Cosign manual](/docs/cosign/) covers signing.

### Flash SBC Storage

Flashing writes the golden image to a microSD card, eMMC module or NVMe drive attached to a Linux workstation. Writing to the wrong device destroys its contents, so identify the target first:

```console
$ lsblk -o NAME,SIZE,MODEL,SERIAL,TRAN,RM,MOUNTPOINTS
```

Pick the intended physical device by its known capacity, model and serial number, not by its bus type: a system can boot from SD or USB too, so a `usb` transport or `RM` value of `1` does not make a device safe to overwrite. Check the device's partitions and mount points, exclude the device that backs the running system, and unmount the target's filesystems before you write. Check the download against its published checksum:

```console
$ sha256sum -c <image-name>.img.xz.sha256
```

:::caution
The next two commands overwrite the whole target device. Confirm the device name with `lsblk` first.
:::

Raspberry Pi Imager's command-line mode writes the image, verifies the write by reading it back (on by default), and can add cloud-init user data:

```console
$ sudo rpi-imager --cli --cloudinit-userdata user-data <image-name>.img.xz /dev/<device>
```

On any Linux host, `dd` writes a raw image; `conv=fsync` flushes to the device before `dd` reports success:

```console
$ xzcat <image-name>.img.xz | sudo dd of=/dev/<device> bs=4M conv=fsync status=progress
```

For a Raspberry Pi 5 that boots from NVMe, set the bootloader order. `BOOT_ORDER` reads right to left, so `0xf416` tries NVMe (`6`), the SD card (`1`), USB (`4`), then restarts (`f`). Open the bootloader configuration, set `BOOT_ORDER=0xf416`, save and reboot:

```console
$ sudo rpi-eeprom-config --edit
```

### Confirm the Target Disk Before You Write

One wrong letter in a device name overwrites the wrong disk. Two checks make the target certain on Linux. Watch the kernel log, then insert the card or drive; the new lines name the device the kernel has created, such as `sdb` or `mmcblk0`:

```console
$ sudo dmesg --follow
```

List the stable device names. Each link in `/dev/disk/by-id/` carries the bus, model and serial number and points at the current `/dev` name, and writing to the link instead of `/dev/sdb` keeps the command aimed at that exact device even if names shift:

```console
$ ls -l /dev/disk/by-id/
```

Desktop systems mount a card's partitions as soon as you insert it. List what is mounted from the target:

```console
$ lsblk -o NAME,SIZE,MODEL,MOUNTPOINTS /dev/<device>
```

Unmount each mounted partition before you write, or the desktop can write to the card at the same time as `dd`:

```console
$ sudo umount /dev/<partition>
```

### Write and Verify an Image From Linux

`rpi-imager` verifies its own writes. With `dd`, verify by reading the device back and comparing it with the image, which needs the image uncompressed. Decompress it and keep the original; `-k` keeps the `.xz` file:

```console
$ xz -dk <image-name>.img.xz
```

:::caution
The next command overwrites the whole target device. Confirm the device name with `lsblk` first.
:::

Write the image; `status=progress` prints the bytes written as it goes:

```console
$ sudo dd if=<image-name>.img of=/dev/<device> bs=4M conv=fsync status=progress
```

Compare the device with the image, byte for byte, over the image's length. No output and an exit status of 0 mean the write is good; `differ: byte` means the card returned different data, which points at a failing or counterfeit card:

```console
$ sudo cmp -n "$(stat -c %s <image-name>.img)" <image-name>.img /dev/<device>
```

Some images ship compressed with zstd instead of xz. Stream one onto the device without an uncompressed copy:

```console
$ zstd -dc <image-name>.img.zst | sudo dd of=/dev/<device> bs=4M conv=fsync status=progress
```

### Write and Verify an Image From macOS

macOS names disks `/dev/disk<N>` and gives each a second, raw node, `/dev/rdisk<N>`, that bypasses the buffer cache and writes faster. List the external physical disks only, so the internal disk and disk images stay out of the list:

```console
$ diskutil list external physical
```

Confirm the size, the media name and the protocol (such as `USB` or `Secure Digital`) of the one you mean:

```console
$ diskutil info /dev/disk<N>
```

Check the download against its published checksum:

```console
$ shasum -a 256 -c <image-name>.img.xz.sha256
```

Unmount every volume on the disk. `unmountDisk` works on the whole disk, which `umount` does not:

```console
$ diskutil unmountDisk /dev/disk<N>
```

:::caution
The next command overwrites the whole target disk. Confirm the disk number with `diskutil list external physical` first.
:::

Decompress and write in one pipeline. macOS `dd` takes a lowercase `m` for megabytes, and recent macOS releases support `status=progress`:

```console
$ xz -dc <image-name>.img.xz | sudo dd of=/dev/rdisk<N> bs=4m status=progress
```

If `dd` stops with `Resource busy`, macOS mounted a volume again; run `diskutil unmountDisk` and write again. To verify, decompress the image with `xz -dk` as on Linux and compare the raw disk with it. macOS `stat` takes `-f %z` for the size:

```console
$ sudo cmp -n "$(stat -f %z <image-name>.img)" <image-name>.img /dev/rdisk<N>
```

Eject the disk so macOS finishes every write and releases it:

```console
$ diskutil eject /dev/disk<N>
```

### Capture a Working Card as an Image

When a hand-built unit works and you need copies quickly, capture its card. Strip its identity first, as [Build a Golden Image](#build-a-golden-image) shows, or every copy starts with the same machine ID and SSH host keys. Read the whole device and compress it; `-T0` uses every CPU core:

```console
$ sudo dd if=/dev/<device> bs=4M status=progress | xz -T0 > <image-name>.img.xz
```

The image is the size of the whole card, so write it only to cards at least as large.

### Set First-Boot Settings Before the First Power-On

A board on a remote shelf has no keyboard or screen. Put its first-boot settings on the boot partition before it leaves your desk, so it boots with its name, your SSH key and its network already set. Images that use cloud-init, such as Ubuntu Server for Raspberry Pi, read two files from the boot partition (named `system-boot` on Ubuntu): `user-data` and `network-config`. Raspberry Pi Imager writes the same files with its `--cloudinit-userdata` and `--cloudinit-networkconfig` options. After you write the image, mount the card again, or reinsert it, and edit them there.

`user-data` creates the account and sets the hostname. Save this as `user-data` on the boot partition, with your public key in place of the placeholder:

```yaml
#cloud-config
hostname: edge-01
users:
  - name: ops
    groups: [sudo]
    shell: /bin/bash
    lock_passwd: true
    sudo: "ALL=(ALL) NOPASSWD:ALL"
    ssh_authorized_keys:
      - ssh-ed25519 AAAA... ops@example.test
ssh_pwauth: false
timezone: Etc/UTC
```

`lock_passwd: true` and `ssh_pwauth: false` mean the account has no password and SSH accepts only the key, so keep the matching private key and a serial cable at hand. `network-config` uses the netplan format. Save this as `network-config` on the same partition:

```yaml
network:
  version: 2
  ethernets:
    eth0:
      dhcp4: true
      optional: true
  wifis:
    wlan0:
      dhcp4: true
      optional: true
      access-points:
        "<ssid>":
          password: "<passphrase>"
```

`optional: true` stops boot from waiting for an interface that has no cable or no signal. Check `user-data` before you put it on the card, on any machine with cloud-init installed:

```console
$ cloud-init schema --config-file user-data
```

On Raspberry Pi OS, the Wi-Fi radio stays blocked until you set the country whose radio rules apply. Set it (a two-letter ISO code such as `GB` or `US`) after first boot:

```console
$ sudo raspi-config nonint do_wifi_country <country-code>
```

Read the country the kernel's wireless stack uses:

```console
$ iw reg get
```

Confirm the radio is not blocked; `Soft blocked: yes` on the Wi-Fi line means no country was set or someone turned it off:

```console
$ rfkill list
```

On Raspberry Pi OS, an empty file named `ssh` on the boot partition turns the SSH server on at boot, whatever else is configured. Create it from the machine that holds the card:

```console
$ touch <boot-partition-mountpoint>/ssh
```

[The Linux and systemd manual](/docs/linux_systemd/#check-and-rerun-first-boot-setup-with-cloud-init) shows how to confirm on the board that cloud-init applied these files.

### Check a New Board After First Boot

Before a board leaves the bench, confirm it booted the way you meant and record what identifies it. Wait for first-boot setup to finish and print its result:

```console
$ cloud-init status --wait --long
```

Print the board model:

```console
$ cat /proc/device-tree/model
```

Print the board's serial number, for your inventory. The file ends in a null byte, which `tr` removes:

```console
$ tr -d '\0' < /proc/device-tree/serial-number
```

Print the Ethernet MAC address, for DHCP reservations and switch port records:

```console
$ cat /sys/class/net/eth0/address
```

Confirm the root filesystem fills the card or drive. Raspberry Pi OS and Ubuntu grow it at first boot; an image captured from a used board and written to a larger drive does not:

```console
$ df -h /
```

On Raspberry Pi OS, grow it with `sudo raspi-config nonint do_expand_rootfs` and reboot; elsewhere, follow [Grow a Partition and Its Filesystem](/docs/linux_systemd/#grow-a-partition-and-its-filesystem). Finish with `vcgencmd get_throttled` under load, as [Read a Raspberry Pi's Power and Heat History](#read-a-raspberry-pis-power-and-heat-history) shows, before the board ships.

### Update and Check the Raspberry Pi Bootloader

The Raspberry Pi 4 and 5 keep their bootloader in an EEPROM on the board, separate from the card. It decides which devices the board tries to boot from, so a wrong setting leaves a board that ignores a good card. Check its version and whether a newer release is available; without options, `rpi-eeprom-update` only reports:

```console
$ sudo rpi-eeprom-update
```

Stage the latest bootloader release; the board installs it at the next reboot:

```console
$ sudo rpi-eeprom-update -a
```

Read the running bootloader's version and build date:

```console
$ vcgencmd bootloader_version
```

For a fleet, or for a board that no longer boots, change the boot order with the bootloader images that Raspberry Pi Imager offers under its utility images (for example SD card boot, or NVMe and USB boot), rather than editing the configuration on a running board. Write the image to a spare card, boot the board from it, and wait until the green activity LED flashes in a steady pattern and an attached display turns green; the board has then rewritten its EEPROM with that boot order. Power it off and remove the card. A ready-made image avoids a typing mistake in `BOOT_ORDER` that only shows at the next power cycle. Afterward, boot the board normally and read the result with `rpi-eeprom-config`.

To boot a Raspberry Pi 5 from NVMe, write the image to the NVMe drive from the board itself while it runs from an SD card: the drive appears as `/dev/nvme0n1`, and the `rpi-imager` or `dd` commands above work unchanged. Then set an NVMe-first boot order and remove the card.

### Flash GPU Edge Boards From Native Linux

This section uses the Linux-host flashing procedure for Jetson Linux 39.2.2: a Linux host writes the board's storage over USB while the board waits in Force Recovery mode, a USB boot mode built into the module. To enter it on a developer kit: hold Force Recovery, press and release Power, release Force Recovery. Confirm the host sees it; NVIDIA uses USB vendor ID `0955`:

```console
$ lsusb | grep 0955
```

From the `Linux_for_Tegra` directory, after the prerequisite steps in the Jetson Linux quick start, flash an Orin Nano developer kit to its NVMe drive:

```console
$ sudo ./l4t_initrd_flash.sh --erase-all jetson-orin-nano-devkit internal
```

Run this from a native Linux host, Ubuntu on real hardware, not a virtual machine and not WSL (Windows Subsystem for Linux). During a flash the board disconnects and reconnects on USB several times as it moves between boot stages. USB passthrough into a VM must catch every reconnect and forward every transfer intact; when it misses one the flash stalls, and when a transfer is damaged the flash fails a checksum (often reported as a bad MD5) or the board boots a corrupt image. NVIDIA's SDK Manager does not officially support virtual machines, and its WSL flashing path is deprecated starting with JetPack 7.1. The Jetson Linux 39.2.2 quick start lists Ubuntu 22.04 or 20.04 for the host.

Supported developer kits also have an ISO installation path with firmware prerequisites; follow NVIDIA's guide for your exact kit and release if you use it.

Use a short cable into a port on the host itself, not a hub or front-panel extension. Keep a dedicated flashing machine with the BSP version you ship already installed, so a failed unit can be reflashed on site.

## Secure Boot and TPM at the Edge

A field device can be stolen or opened, so it must refuse to run unsigned software and refuse to release secrets to modified software. Secure Boot checks the signature of each boot stage before running it. A TPM (Trusted Platform Module) is a security chip, or firmware acting as one, that records measurements of each boot stage in PCRs (platform configuration registers) and releases a sealed secret only when they match. Together they let a device open its encrypted disk without a passphrase, and refuse if the boot chain changed.

Support differs sharply by class:

| Class | Secure Boot | TPM | What to Know |
| --- | --- | --- | --- |
| x86-64 mini PC or server | Standard UEFI Secure Boot | Usually TPM 2.0 | The mature path: LUKS (Linux Unified Key Setup, the standard Linux disk encryption format) with a TPM-bound key. |
| Raspberry Pi | Signed boot, set up with the `usbboot` tools | No hardware-protected key store | Signed boot writes OTP (one-time programmable) memory and is irreversible. Raspberry Pi OS does not support an encrypted root filesystem. |
| Jetson Orin and Thor | Hardware root of trust in fuses, then UEFI Secure Boot | Firmware TPM 2.0 in OP-TEE, a trusted execution environment | Fuse burning is irreversible. Production mode locks protected fuse writes, with exceptions for specified ODM fuses; follow the fuse specification and production procedure for the exact SoC. |

On x86-64 hosts, confirm Secure Boot is on:

```console
$ mokutil --sb-state
```

Confirm firmware, kernel and systemd all see a usable TPM 2.0:

```console
$ systemd-analyze has-tpm2
```

[The Linux Hardening manual](/docs/linux_hardening/#disk-encryption-at-rest-and-secure-boot) owns LUKS, TPM enrollment bound to PCR 7 and recovery keys. At the edge, also keep each device's recovery key in your secrets store by serial number, because a firmware update can break a TPM binding on a box far away.

For the irreversible Raspberry Pi and Jetson paths, practice on a unit you can lose, keep signing keys in a hardware security module (HSM), and record which units are fused with which key; a lost key means fused devices never take a new image.

## Manage and Recover Remotely

Every remote device eventually stops answering on its primary link. This section builds the second way in, then the update mechanism that undoes a bad update without you.

### Plan an Out-of-Band Path

Plan both a recovery interface and a secondary network path. An out-of-band path reaches a device without going through its OS or primary network: a BMC or a separately powered console gateway stays reachable when the target OS fails. A cellular modem gives another uplink, but a modem that the target host controls still depends on that host's OS and power. Pick at least one recovery path per site; the last column says which failure each option gets you through:

| Option | Hardware | What It Gives You |
| --- | --- | --- |
| BMC with Redfish or IPMI | Servers, some industrial boxes | Power, console, sensors and logs while the OS is down |
| Intel AMT, management built into some Intel business chipsets | Some business-class x86 mini PCs | Power and console while the OS is down, where supported |
| IP KVM, a small appliance that carries keyboard, video and mouse over the network | Anything with video out and USB in | Keyboard, video and mouse while the OS is down, including firmware screens |
| Serial console | Nearly every SBC, Jetson board and server | Login prompt and kernel messages through a broken network configuration or a stuck boot; remote use needs a separately powered console server |
| Switched power outlet | Any device | Remote power cycling of a hung device, the last resort |
| Cellular modem | Any device with USB or M.2 | A second network path when the primary link fails; a modem in the target host still depends on that host's OS and power |

Query a BMC through Redfish with its CA certificate, not with TLS checks turned off:

```console
$ curl --cacert bmc-ca.pem -u <bmc-user> https://<bmc-address>/redfish/v1/Systems
```

A serial console survives a broken network configuration, a full disk and a stuck boot. On x86-64 hosts, add `console=ttyS0,115200` to the kernel command line and start a login prompt on the port:

```console
$ sudo systemctl enable --now serial-getty@ttyS0.service
```

On a Raspberry Pi, set `enable_uart=1` in `config.txt` and keep `console=serial0,115200` in `cmdline.txt`. From a laptop with a USB serial adapter, connect at the same speed:

```console
$ picocom -b 115200 /dev/ttyUSB0
```

Use a USB serial adapter with 3.3 V logic levels for a Raspberry Pi's GPIO pins; a 5 V adapter or an RS-232 port can damage the board. On Debian and Ubuntu, serial devices belong to the `dialout` group, so add yourself once and log in again rather than running the terminal program as root:

```console
$ sudo usermod -aG dialout <user>
```

minicom is another common serial terminal. It can also save everything the board prints to a file, which you want when a boot fails once in twenty tries; `-C` names the capture file:

```console
$ minicom -D /dev/ttyUSB0 -b 115200 -C console.log
```

On macOS, USB serial adapters appear as `/dev/cu.*` devices, named after the adapter's driver or serial number. List them before and after you plug the adapter in:

```console
$ ls /dev/cu.*
```

Connect with `screen`, which macOS includes. To leave, press Ctrl-a, then k, then y:

```console
$ screen /dev/cu.usbserial-<id> 115200
```

If nothing appears, press Enter to get a fresh login prompt. Garbled characters mean the speed is wrong, and no output at all usually means the transmit and receive wires are swapped or the console is not enabled on the board.

### Add a Secondary Link

A cellular modem gives a site an uplink that does not depend on the primary link's cable, switch or provider. A modem plugged into the target host still fails with that host's OS or power, so put it in a separately powered gateway when it must also serve as the recovery path. ModemManager drives it; show a modem's state, signal and registration:

```console
$ mmcli -m 0
```

Never expose SSH or a BMC on a cellular address. Have the device dial out over WireGuard to a hub you control, so it needs no inbound rule and works behind carrier NAT (network address translation, where the carrier shares one public address among many devices and blocks inbound connections), with `PersistentKeepalive` set to hold the NAT mapping open. [The WireGuard manual](/docs/wireguard/) covers the configuration, and [the Networking manual](/docs/networking/#detecting-carrier-grade-nat) covers detecting carrier-grade NAT.

### A/B Updates and Automatic Rollback

An in-place update that fails halfway leaves a device that boots neither version. An A/B update keeps two root slots: the device writes the new image into the idle slot and boots it once as a trial. If it comes up healthy, the device marks it good; if not, the bootloader returns to the old slot unattended.

The health check is the part you design. "The kernel booted" is not enough: confirm the network is up, the K3s agent runs and the node is `Ready`, and the site's service answers. Then mark the boot good. The mechanisms exist on every class:

- **systemd-boot boot counting** on UEFI machines. An entry's file name carries a tries-left counter such as `+3`, decremented on each boot. `systemd-bless-boot.service` marks the entry good once `boot-complete.target` is reached, so order your health-check units before that target. An entry at zero tries is marked bad and the next newest entry boots.
- **Raspberry Pi `tryboot`.** A one-shot flag makes the next boot load `tryboot.txt` instead of `config.txt`; a crash or reset loads the original again. `BOOT_WATCHDOG_PARTITION` adds a fallback partition if the bootloader watchdog fires. Set the flag as you reboot into the new slot:

  ```console
  $ sudo reboot '0 tryboot'
  ```

- **Jetson A/B slots.** Jetson Linux keeps two bootloader slots by default and can keep two root filesystems (`ROOTFS_AB=1` when generating update payloads). A slot that fails to boot is marked unbootable and the other one boots. Show the slots:

  ```console
  $ sudo nvbootctrl dump-slots-info
  ```

- **Update frameworks.** RAUC, Mender, SWUpdate and OSTree-based systems wrap these mechanisms with signed bundles, delivery and reporting. Pick one per fleet instead of writing your own.

Test rollback first: give a lab unit an image that fails its health check and confirm it returns to the old slot unattended.

## Network the Device

A device that is imaged and recoverable still needs a working link and a correct clock before it can join a cluster. When an edge device's network fails, start with the negotiated link settings, the path MTU and the clock: a wrong clock breaks every TLS connection. [The Networking manual](/docs/networking/) owns addressing and routing, and [the Network Switches manual](/docs/network_switches/) owns the switch side; this section covers those three checks on small devices.

**Link negotiation.** Ethernet ports agree on speed and duplex through auto-negotiation. Leave it on at both ends; forcing speed on one side causes a duplex mismatch that collapses throughput. Check the `Speed:`, `Duplex:` and `Auto-negotiation:` lines:

```console
$ ethtool eth0
```

**MTU.** The MTU (maximum transmission unit) is the largest packet an interface sends; Ethernet's default is 1500 bytes. Jumbo frames (9000 bytes or more) work only when every interface, switch port and router on the path is set at least that high. One hop at 1500 drops the large packets, and if a firewall also filters the ICMP messages that would report it, large transfers hang while small requests succeed. Keep edge devices at 1500 unless you have configured every hop between the endpoints; [the Network Switches manual](/docs/network_switches/#set-mtu-end-to-end) shows how. Tunnels need less; see the [WireGuard manual's MTU section](/docs/wireguard/#mtu).

**Time.** A Raspberry Pi 4 has no real-time clock, and the Raspberry Pi 5's keeps time through a power cut only with a battery on its J5 connector. Until NTP corrects the clock, TLS certificate checks fail, including the K3s join. Make NTP reachable on the device's first network path; [the Linux Hardening manual](/docs/linux_hardening/#time-sync-as-a-security-control) covers time sync. Check that the clock has synchronized before anything joins a cluster; it prints `yes` or `no`:

```console
$ timedatectl show -p NTPSynchronized --value
```

### Check the Wired Link Without Extra Tools

Minimal images often lack `ethtool`. The kernel reports the negotiated speed in megabits per second through sysfs; `1000` is gigabit, and `10` or `100` on a gigabit port points at the cable:

```console
$ cat /sys/class/net/eth0/speed
```

The kernel logs every link negotiation. A link that renegotiates every few minutes, or comes up at a lower speed each time, shows a failing cable or connector:

```console
$ sudo dmesg | grep -i 'link is up'
```

Where `ethtool` is installed, read the driver's own error counters. On a board with a bad cable, receive and CRC error counters climb while traffic flows:

```console
$ ethtool -S eth0
```

### Keep Wi-Fi Links Stable

Wi-Fi is often the only uplink at a temporary site, and two settings cause most of its trouble: a missing country setting, covered in [Set First-Boot Settings Before the First Power-On](#set-first-boot-settings-before-the-first-power-on), and power saving. Show the network the interface joined, its signal strength in dBm and its bit rate. Signal values are negative, and values closer to zero are stronger:

```console
$ iw dev wlan0 link
```

Check whether the radio's power saving is on. Power saving lets the radio sleep between beacons, which can add latency and delay or drop incoming connections such as SSH:

```console
$ iw dev wlan0 get power_save
```

Turn it off until the next reboot:

```console
$ sudo iw dev wlan0 set power_save off
```

On a system that manages Wi-Fi with NetworkManager, such as current Raspberry Pi OS, make it permanent for one connection. The value `2` means disable:

```console
$ sudo nmcli connection modify <connection-name> 802-11-wireless.powersave 2
```

Join a network from the command line with NetworkManager. `--ask` prompts for the passphrase, so it stays out of your shell history:

```console
$ sudo nmcli --ask device wifi connect <ssid>
```

## Deploy to Edge Nodes

With devices imaged, powered and reachable, you can put them to work. This section joins edge devices to a Kubernetes cluster and sends workloads to them on purpose, in four steps: install the K3s agent, label and taint edge nodes, install Node Feature Discovery with Helm so the cluster learns what each device can do, and run a DaemonSet pinned to ARM64 edge nodes from a plain manifest. For a single box with no cluster, skip to [With Docker Compose](#with-docker-compose). [The Kubernetes manual](/docs/kubernetes/) covers DaemonSets, labels and taints if they are new to you.

K3s is a lightweight Kubernetes distribution packaged as one binary. A K3s server runs the control plane, the components that store cluster state and decide where pods run. A K3s agent runs the kubelet (the node agent that starts and watches pods) and the container runtime, and joins a server. An agent needs at least 1 CPU core and 512 MB of RAM; a server needs 2 cores and 2 GB. Agents reach servers on TCP 6443. Nodes reach each other on UDP 8472 for Flannel, the default pod network, which wraps pod traffic in VXLAN (a format that carries Ethernet frames inside UDP packets), and on TCP 10250 for the kubelet.

### Join an Edge Node With K3s

This assumes a K3s server already runs at the site. The server writes the join token to `/var/lib/rancher/k3s/server/node-token`; move it to the edge device through your secrets process. On Raspberry Pi OS, first append `cgroup_memory=1 cgroup_enable=memory` to the single line in `/boot/firmware/cmdline.txt` and reboot, because K3s needs the memory cgroup.

Put the agent's settings in `/etc/rancher/k3s/config.yaml`, so the token stays off the command line and labels and taints apply at registration:

```yaml
# /etc/rancher/k3s/config.yaml on the edge device
server: https://k3s-server.example.test:6443
token-file: /etc/rancher/k3s/token        # mode 0600, owned by root
node-label:
  - "edge.example.com/site=site-a"        # reapplied every time K3s starts
node-taint:
  - "edge.example.com/dedicated=true:NoSchedule"   # applied only at first registration
```

K3s reapplies `node-label` at every start but never removes one you delete from the file, and applies `node-taint` only at first registration. Download the install script so you can read it:

```console
$ curl -sfL https://get.k3s.io -o k3s-install.sh
```

Install the agent pinned to the server's version; `INSTALL_K3S_EXEC=agent` selects agent mode, and the server and token come from the configuration file:

```console
$ sudo INSTALL_K3S_VERSION=v1.37.3+k3s1 INSTALL_K3S_EXEC=agent sh k3s-install.sh
```

Confirm the agent runs:

```console
$ sudo systemctl status k3s-agent
```

From your admin workstation, confirm the node joined with its architecture and site:

```console
$ kubectl get nodes -L kubernetes.io/arch,edge.example.com/site
```

Offline, carry in the release's `k3s-arm64` binary (as `/usr/local/bin/k3s`) and `k3s-airgap-images-arm64.tar.zst` (into `/var/lib/rancher/k3s/agent/images/`), check them against `sha256sum-arm64.txt`, and run the script with `INSTALL_K3S_SKIP_DOWNLOAD=true`. [The Zarf manual](/docs/zarf/) covers packaging the rest.

### Label and Taint Edge Nodes

Labels say what a node is, so edge workloads can find the right hardware; a taint keeps pods off a node unless they opt in, so general workloads do not land on a small board by accident.

Choose label keys with security in mind. A kubelet can set some of its own labels, so a compromised node could claim to be something it is not. The Kubernetes NodeRestriction admission plugin forbids kubelets from setting labels under `node-restriction.kubernetes.io/` and `node-role.kubernetes.io/`, so only an administrator can. Use the `node-restriction.kubernetes.io/` prefix for labels that decide where sensitive workloads run; that is also why the K3s file above does not set it. Mark a node as edge, as an administrator:

```console
$ kubectl label node <node-name> node-restriction.kubernetes.io/edge=true
```

Give it a role that `kubectl get nodes` shows in its `ROLES` column:

```console
$ kubectl label node <node-name> node-role.kubernetes.io/edge=
```

Taint a node that joined before you added `node-taint` to its configuration:

```console
$ kubectl taint nodes <node-name> edge.example.com/dedicated=true:NoSchedule
```

A matching toleration lets a pod use this tainted node, subject to its other scheduling requirements. It does not send the pod there: add the node selector to workloads that must run on these edge nodes, because a pod with the toleration but no selector can land here or anywhere else. Every DaemonSet you want on edge nodes, such as logging and monitoring agents, needs the toleration too.

### On Kubernetes With Helm

Node Feature Discovery (NFD) is a Kubernetes add-on that detects hardware features on each node, such as CPU instruction sets, kernel version and PCI devices, and publishes them as node labels. Choose it when your cluster mixes hardware and you want to schedule on what a node can do instead of labels typed by hand. The project publishes the official chart, [`node-feature-discovery` on Artifact Hub](https://artifacthub.io/packages/helm/node-feature-discovery/node-feature-discovery), from the [`kubernetes-sigs/node-feature-discovery` repository](https://github.com/kubernetes-sigs/node-feature-discovery). NFD runs only inside Kubernetes, so Compose does not apply to it.

NFD runs `nfd-worker`, a DaemonSet that inspects each node and so needs the edge toleration, plus `nfd-master`, which writes labels, and `nfd-gc`, which cleans up.

Add the chart repository:

```console
$ helm repo add nfd https://kubernetes-sigs.github.io/node-feature-discovery/charts
```

Update it:

```console
$ helm repo update nfd
```

Save the settings you change as `nfd-values.yaml`:

```yaml
# nfd-values.yaml: Node Feature Discovery for a cluster with tainted edge nodes
worker:
  # nfd-worker is a DaemonSet; tolerate the edge taint so it labels edge nodes too.
  tolerations:
    - key: edge.example.com/dedicated
      operator: Equal
      value: "true"
      effect: NoSchedule
  config:
    core:
      sleepInterval: 300s          # rediscover every 5 minutes instead of every minute
    sources:
      pci:
        # Label display controllers (03), processing accelerators (12), co-processors (0b40).
        deviceClassWhitelist: ["03", "0b40", "12"]
        deviceLabelFields: ["class", "vendor"]
master:
  replicaCount: 1                  # raise to 2 or more for a production control plane
```

Install the chart, pinned:

```console
$ helm upgrade --install nfd nfd/node-feature-discovery --version 0.20.1 --namespace node-feature-discovery --create-namespace -f nfd-values.yaml
```

The project now recommends its OCI registry over the classic repository; the equivalent chart reference is `oci://registry.k8s.io/nfd/charts/node-feature-discovery` with the same version, namespace and values. Wait for the pods:

```console
$ kubectl get pods --namespace node-feature-discovery
```

The worker runs on every node; the master and garbage collector run on untainted nodes, usually the K3s servers. Confirm labels arrived:

```console
$ kubectl get nodes -L feature.node.kubernetes.io/kernel-version.full,feature.node.kubernetes.io/system-os_release.ID
```

A node with a discrete NVIDIA GPU gets a PCI label from the device class and NVIDIA's vendor ID `10de`, such as `feature.node.kubernetes.io/pci-0300_10de.present=true` for a display-class card or `pci-0302_10de` for a 3D-controller card. A Jetson's integrated GPU is not on the PCI bus, so label it with an NFD feature file: every file in `/etc/kubernetes/node-feature-discovery/features.d/` becomes labels. Bake this into the Jetson golden image. NFD ignores dot files, so write a dot file first:

```console
$ printf 'edge.example.com/gpu=integrated\n' | sudo tee /etc/kubernetes/node-feature-discovery/features.d/.edge-gpu > /dev/null
```

Then rename it into place, so NFD never reads a half-written file:

```console
$ sudo mv /etc/kubernetes/node-feature-discovery/features.d/.edge-gpu /etc/kubernetes/node-feature-discovery/features.d/edge-gpu
```

The node gets `edge.example.com/gpu=integrated` at the worker's next pass; NFD allows labels in any namespace outside `kubernetes.io` by default. Running GPU workloads takes two more pieces. The NVIDIA Container Toolkit, which lets containers use the GPU, must be on the node (1.11.0 or later for integrated GPUs on Tegra-based systems such as Jetson). K3s detects it at start and adds an `nvidia` RuntimeClass, a Kubernetes object that names which container runtime runs a pod; pods request it with `runtimeClassName: nvidia`. The NVIDIA device plugin then advertises the `nvidia.com/gpu` resource that pods request in their limits.

### On Kubernetes With Manifests

A plain DaemonSet shows edge scheduling clearly: one pod on every matching node and none elsewhere. This one runs the Prometheus node exporter, which publishes hardware metrics such as temperatures, CPU frequency and filesystem usage, so throttling and full disks show up before they become outages. Monitoring charts usually deploy it for you; it is written out here so you can see every scheduling field. Save this as `edge-node-exporter.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: edge-monitoring
---
apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: node-exporter
  namespace: edge-monitoring
  labels:
    app.kubernetes.io/name: node-exporter
spec:
  selector:
    matchLabels:
      app.kubernetes.io/name: node-exporter
  updateStrategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 1
  template:
    metadata:
      labels:
        app.kubernetes.io/name: node-exporter
    spec:
      # Run only on ARM64 nodes that an administrator marked as edge nodes.
      nodeSelector:
        kubernetes.io/arch: arm64
        node-restriction.kubernetes.io/edge: "true"
      # Tolerate the taint that keeps general workloads off edge nodes.
      tolerations:
        - key: edge.example.com/dedicated
          operator: Equal
          value: "true"
          effect: NoSchedule
      hostNetwork: true
      hostPID: true
      securityContext:
        runAsNonRoot: true
        runAsUser: 65534
        runAsGroup: 65534
      containers:
        - name: node-exporter
          image: quay.io/prometheus/node-exporter:v1.13.1
          args:
            - --path.rootfs=/host
          ports:
            - name: metrics
              containerPort: 9100
          resources:
            requests:
              cpu: 10m
              memory: 32Mi
            limits:
              memory: 64Mi
          readinessProbe:
            httpGet:
              path: /
              port: metrics
            timeoutSeconds: 5
            periodSeconds: 30
          livenessProbe:
            httpGet:
              path: /
              port: metrics
            timeoutSeconds: 5
            initialDelaySeconds: 10
            periodSeconds: 60
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          volumeMounts:
            - name: host-root
              mountPath: /host
              readOnly: true
              mountPropagation: HostToContainer
      volumes:
        - name: host-root
          hostPath:
            path: /
```

The `nodeSelector` requires both labels, so the DaemonSet skips AMD64 servers and any ARM64 node not marked as edge, and the toleration lets it past the edge taint. The probes call the exporter's small landing page at `/` rather than `/metrics`, because a full scrape on a slow board can outlast a probe timeout. `hostNetwork` and `hostPID` let it report the node's real interfaces and processes; the host root is mounted read-only.

Apply it:

```console
$ kubectl apply -f edge-node-exporter.yaml
```

Wait for the rollout:

```console
$ kubectl -n edge-monitoring rollout status ds/node-exporter
```

Confirm one pod per edge node and none elsewhere:

```console
$ kubectl -n edge-monitoring get pods -o wide
```

To pin a Deployment instead, such as an inference service for Jetson boards, use the same toleration, a `nodeSelector` on `edge.example.com/gpu: integrated`, and `runtimeClassName: nvidia`.

### With Docker Compose

A single box with no cluster does not need Kubernetes. Compose runs a few containers from one file and restarts them after a reboot. This stack runs Mosquitto as a local MQTT broker that keeps queued and retained messages on a named volume, beside the node exporter. [The MQTT manual](/docs/mqtt/) covers the broker, including TLS and passwords. Both images publish ARM64 and AMD64 variants under the same tag. Save this as `compose.yaml`:

```yaml
# compose.yaml: one edge box, a local broker plus hardware telemetry
services:
  mosquitto:
    image: eclipse-mosquitto:2.1.4-alpine
    user: "1883:1883"
    ports:
      - "127.0.0.1:1883:1883"   # local clients only; see the MQTT manual for TLS
    configs:
      - source: mosquitto-conf
        target: /mosquitto/config/mosquitto.conf
    volumes:
      - mosquitto-data:/mosquitto/data   # queued and retained messages survive restarts
    healthcheck:
      test: ["CMD", "mosquitto_sub", "-h", "localhost", "-t", "$$SYS/broker/uptime", "-C", "1", "-W", "5"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 10s
    logging:
      driver: local                 # compressed, rotated logs, fewer writes to flash
      options:
        max-size: "10m"
        max-file: "3"
    restart: unless-stopped

  node-exporter:
    image: quay.io/prometheus/node-exporter:v1.13.1
    command:
      - "--path.rootfs=/host"
    network_mode: host             # report the host's interfaces, not the container's
    pid: host
    volumes:
      - "/:/host:ro,rslave"
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://localhost:9100/metrics"]
      interval: 30s
      timeout: 10s
      retries: 3
    logging:
      driver: local
      options:
        max-size: "10m"
        max-file: "3"
    restart: unless-stopped

configs:
  mosquitto-conf:
    content: |
      listener 1883
      allow_anonymous true
      persistence true
      persistence_location /mosquitto/data/

volumes:
  mosquitto-data:
```

Anonymous clients are acceptable only because the port is bound to loopback. `$$SYS` is Compose's escape for a literal `$SYS`, the broker's status topic. The `local` logging driver rotates logs so a chatty container cannot fill the flash.

Start the stack:

```console
$ docker compose up -d
```

Check that both services show `healthy` in the `STATUS` column:

```console
$ docker compose ps
```

Prove the broker answers by reading its version:

```console
$ docker compose exec mosquitto mosquitto_sub -h localhost -t '$SYS/broker/version' -C 1 -W 5
```

Prove the exporter answers on the host:

```console
$ curl --fail -s http://localhost:9100/metrics
```

These steps are a lab starting point. For production, put the broker behind TLS and passwords from your secrets store ([the Secrets manual](/docs/secrets/), [the TLS Certificates manual](/docs/tls_certificates/)), harden each node as [the Node Hardening manual](/docs/node_hardening/) describes, and run NFD's master with two or more replicas.

For a control plane that survives losing a box, run at least three K3s servers with embedded etcd, spread across the failure domains you intend to tolerate, and register nodes through an endpoint that survives a server failure. A second server alone does not do it: two etcd members lose quorum when one of them fails.

## Replace a Failed Unit

Edge units fail permanently: a card wears out, a board fails electrically, a box is crushed. Because the image is the unit of deployment, a replacement is a flash and a join, not a rebuild. Most of the work is removing the old node cleanly so the new one can take its name.

The name matters because of how K3s registers agents. Each agent picks a random node password at first join and keeps it in `/etc/rancher/node/password`. The server stores a hash of it in the Secret `<node-name>.node-password.k3s` in the `kube-system` namespace. A new unit that joins under the old name has a different password, so the server rejects it until you delete the old node, which also deletes that Secret.

If the old node still answers, move its pods off first. This deletes the contents of any `emptyDir` volume on the node:

```console
$ kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data
```

Delete the node object, which also removes its node password Secret:

```console
$ kubectl delete node <node-name>
```

Flash the golden image to the spare as [Flash SBC Storage](#flash-sbc-storage) or [Flash GPU Edge Boards From Native Linux](#flash-gpu-edge-boards-from-native-linux) describes, give it the old unit's first-boot data, and install the agent as in [Join an Edge Node With K3s](#join-an-edge-node-with-k3s). Labels and taints from `/etc/rancher/k3s/config.yaml` return at registration. Labels you added with `kubectl`, such as `node-restriction.kubernetes.io/edge=true` and the `node-role.kubernetes.io/edge` role, were stored on the deleted node object, so apply them again as in [Label and Taint Edge Nodes](#label-and-taint-edge-nodes). Then confirm the node's pods came back:

```console
$ kubectl get pods --all-namespaces -o wide --field-selector spec.nodeName=<node-name>
```

Before the failed unit leaves the site, wipe or remove its storage, because it holds the join token and any credentials the device used. If you cannot wipe it, treat it as a lost device, as the next section describes.

## Protect the Box Physically

Physical controls make holding the device harder, and a plan limits the damage when one goes missing. Use a locked cabinet or a case with security screws, and tamper-evident seals on the case and on unused ports. Many servers and industrial boxes have a chassis intrusion switch that the BMC records; read the event log after every site visit with `ipmitool sel list` or the Redfish log service. In firmware, set an administrator password, disable booting from USB and the network unless recovery needs it, and turn off unused ports and radios such as Wi-Fi and Bluetooth.

Treat debug interfaces as root access: a console with automatic login hands a shell to anyone with a cheap adapter. Require a password on every console and disable those you do not use for recovery.

Keep an inventory tying each serial number to its node name, credentials and keys. When a device goes missing, delete its Kubernetes node, revoke its tunnel peer, and rotate every credential it held. On K3s, rotate the join token on a server with `k3s token rotate`; every server, and every agent that joined with the old token, must then restart with the new one. TPM-bound disk encryption with Secure Boot is what keeps the stolen disk unreadable.

## Failure Modes and Fixes

Each entry is named for what you see. It gives the symptom, the likely causes in order, the command that tells them apart, and the fix. Power and storage failures come first, then heat, flashing and the network, then the cluster.

### A Board Fails to Boot After a Power Cut

Symptom: after a power cut, a board fails to boot, drops to an emergency shell, mounts root read-only, or loses recent files.

Causes, most likely first: a write in progress when power dropped; a worn-out SD card, which often fails into read-only mode; undervoltage corrupting writes; a counterfeit card smaller than its label. Look for storage errors in the kernel log:

```console
$ sudo dmesg | grep -iE 'mmc|ext4|i/o error'
```

On a Raspberry Pi, `vcgencmd get_throttled` shows whether undervoltage occurred. Replace the card; do not trust one that corrupted once. Then remove the cause: move write-heavy data to an SSD, turn on the overlay root, keep the journal in RAM, add a UPS, and fix undervoltage. Keep a spare imaged card at every site.

### A Board Resets at Random

Symptom: the device reboots without a command, uptime keeps resetting, and the log of the previous boot ends with no shutdown messages.

Causes, most likely first: undervoltage from a weak supply or a long, thin power cable; the watchdog resetting a hung system; a brownout the device has no UPS for. On a Raspberry Pi, check for undervoltage first:

```console
$ vcgencmd get_throttled
```

Any `0x1` or `0x10000` bit means the supply or cable is too weak; use the vendor's recommended supply and a short cable. On any Linux device, list recent boots:

```console
$ sudo journalctl --list-boots
```

Then read the last lines of the previous boot:

```console
$ sudo journalctl -b -1 -n 50
```

A log that stops mid-task with no shutdown messages means power loss or a hardware reset. If the last messages show a service or the kernel stuck, the watchdog did its job; fix the hang, not the watchdog. A journal kept in RAM (`Storage=volatile`) loses this history, so check the logs you ship off the box. On a server, the BMC event log (`ipmitool sel list`) records watchdog and power events.

### A Box Stays Off After Power Returns

Symptom: site power is back, but a device stays off until someone presses its button.

Causes, most likely first: the firmware power restore option is set to stay off or to restore the last state; on a Raspberry Pi 5, `WAIT_FOR_POWER_BUTTON=1`; the UPS has not turned its outputs back on. On a server, read the restore policy from the BMC:

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E chassis status
```

The `Power Restore Policy` line should read `always-on`; set it as [Power On After an Outage](#power-on-after-an-outage) shows. On a Raspberry Pi, read the bootloader configuration and confirm `WAIT_FOR_POWER_BUTTON` is `0` or absent:

```console
$ rpi-eeprom-config
```

On mini PCs and Jetson carrier boards, set the firmware option and test it by cutting power. If the UPS is the cause, [the Power manual](/docs/power/#hosts-stay-off-after-power-returns) covers UPS restart behavior.

### The Device Slows Down Under Load

Symptom: throughput or inference rate drops after a few minutes of load and recovers when it stops, often worse in the afternoon or in a closed cabinet.

Causes, most likely first: thermal throttling from poor airflow, a failed fan or a loose heatsink; a power mode that caps clocks; undervoltage. On a Raspberry Pi, read the temperature, then check `vcgencmd get_throttled` for `0x4` or `0x8` now, or `0x40000` and `0x80000` since boot:

```console
$ vcgencmd measure_temp
```

On a Jetson, watch temperatures, clocks and power rails every second:

```console
$ tegrastats --interval 1000
```

On x86-64, read the thermal zones, in thousandths of a degree Celsius:

```console
$ cat /sys/class/thermal/thermal_zone*/temp
```

Fix airflow first: clean filters, replace the fan, give a fanless chassis space, shade an outdoor enclosure. On a Jetson, check `sudo nvpmodel -q` for a low power mode. Alert on temperature from the node exporter.

### Flash Fails With a Checksum Error

Symptom: flashing a GPU edge board stops partway, reports a checksum or MD5 mismatch, or completes but the board will not boot.

Check these causes in this order: flashing through USB passthrough from a VM or WSL; a long cable, hub or front-panel port; a corrupt BSP download; a host Ubuntu release the BSP does not list. Watch the host's kernel log during the flash for USB disconnects and resets:

```console
$ sudo dmesg --follow
```

Flash from a native Linux host on a listed Ubuntu release, with a short cable into a port on the host. Re-extract the BSP from a download whose checksum you verified. If the board was left half-flashed, put it back in Force Recovery and flash again with `--erase-all`.

### A Freshly Flashed Board Never Accepts SSH

Symptom: a board written from a new image boots (its LEDs settle and it may answer ping), but SSH refuses the connection, rejects your key or never answers.

Causes, most likely first: cloud-init did not apply the first-boot files (a YAML error, a file saved with the wrong name or into the wrong partition); the account or key in `user-data` is not the one you use; the SSH server is not enabled on an image without cloud-init; the board took a different address than you expected. Connect the serial console as [Plan an Out-of-Band Path](#plan-an-out-of-band-path) shows and log in, or put the card back in your workstation and read the files. On the board, read what cloud-init did:

```console
$ cloud-init status --long
```

Check the user data it received against the schema:

```console
$ sudo cloud-init schema --system --annotate
```

`status: error` or schema errors name the line to fix. If cloud-init reports `done` but SSH still fails, read the SSH server's log for the rejected key or user with `sudo journalctl -u ssh -b`. Fix the files on the card, and write the image again rather than patching a half-configured board, so the unit matches the rest of the fleet.

### The Card Writes but Fails Verification

Symptom: `cmp` after a `dd` write reports `differ: byte`, or a board boots from a fresh card and then reports filesystem errors within hours.

Causes, most likely first: a counterfeit card that reports more capacity than it has, so writes past the real size wrap around or vanish; a failing card or reader; a write interrupted by removing the card before the system finished. Rewrite once in a different reader and compare again. A second failure in a known-good reader condemns the card: replace it with an endurance-rated card from a trusted supplier, and do not ship it.

### Link Comes Up at 10 or 100 Mbps

Symptom: a gigabit device is reachable but slow, and its switch port light differs from its neighbors.

Causes, most likely first: a damaged or poorly crimped cable, a loose or corroded connector, one end with speed forced, or a failing port. Check the negotiated speed:

```console
$ ethtool eth0
```

`Speed: 10Mb/s` or `100Mb/s` with `Auto-negotiation: on` points at the cable. Check the error counters:

```console
$ ip -s link show dev eth0
```

Rising `RX errors`, or CRC errors in `ethtool -S eth0`, confirm a physical fault. Swap in a known-good cable first, then try another switch port, and confirm neither end forces speed. Do not force 1000 Mb/s to hide it: gigabit over copper requires auto-negotiation. [The Network Switches manual](/docs/network_switches/#link-comes-up-at-10-mbps-or-flaps) covers the switch side.

### Large Transfers Stall but Small Ones Work

Symptom: ping and SSH work and small API calls succeed, but file copies, image pulls or TLS handshakes hang.

Causes, most likely first: an MTU mismatch on part of the path, often one device or switch port set to jumbo frames while another hop stays at 1500; a tunnel MTU with no room for its headers; a firewall dropping the ICMP that would report the problem. Send full-size packets with don't-fragment set (1472 bytes of payload plus 28 bytes of headers is 1500):

```console
$ ping -c 3 -M do -s 1472 <peer-address>
```

If 1472 fails and smaller sizes pass, a hop has a smaller MTU; compare `ip link show` on each interface on the path. Set every edge interface back to 1500 unless every hop is configured for jumbo frames. For tunnels, subtract the overhead as the [Networking manual](/docs/networking/#large-transfers-hang-small-ones-work) shows.

### Wi-Fi Drops Every Few Minutes

Symptom: a device on Wi-Fi answers for a while, then stops answering ping and SSH for seconds or minutes, then comes back; outbound connections from the device often keep working.

Causes, most likely first: radio power saving, which delays or drops traffic arriving at a sleeping radio; a weak signal; no Wi-Fi country set, which restricts the channels the radio may use; the network's own client timeouts. Check the signal and the power-saving state:

```console
$ iw dev wlan0 link
```

Then check power saving:

```console
$ iw dev wlan0 get power_save
```

Turn power saving off and make it permanent as [Keep Wi-Fi Links Stable](#keep-wi-fi-links-stable) shows. If the signal is weak, move the device or add an external antenna before you tune software. Confirm the country with `iw reg get`. For a link the site depends on, prefer a cable or a cellular path with its own antenna.

### The Agent Never Joins the Cluster

Symptom: `k3s-agent` keeps restarting and the node never appears in `kubectl get nodes`.

Causes, most likely first: no route to the server on TCP 6443; a wrong or rotated token; a wrong device clock, so the server's certificate looks expired or not yet valid; on Raspberry Pi OS, the memory cgroup not enabled. Read the agent's log:

```console
$ sudo journalctl -u k3s-agent --since "10 minutes ago"
```

Timeouts or refused connections point at the network or a firewall; test with `nc -vz k3s-server.example.test 6443`. An x509 error about validity points at the clock; check `timedatectl` and fix NTP. An authentication error points at the token file. A memory cgroup message on a Pi means the `cmdline.txt` change from [Join an Edge Node With K3s](#join-an-edge-node-with-k3s) is missing or was not followed by a reboot. A message that the node password was rejected is the next entry.

### A Replacement Node Is Rejected by the Server

Symptom: a new or reflashed unit that uses an old unit's name cannot register, and the agent log reports a rejected node password or a duplicate hostname.

Causes, most likely first: the old node object, and with it the node password Secret, still exists; two units were given the same hostname; `/etc/rancher/node/` was removed on a unit that kept its name. Look for the old node and its Secret:

```console
$ kubectl get secret -n kube-system <node-name>.node-password.k3s
```

If the Secret exists and the old unit is gone, delete the node object as [Replace a Failed Unit](#replace-a-failed-unit) shows, then restart the agent on the new unit with `sudo systemctl restart k3s-agent`. If two live units share a name, give one a new hostname in its first-boot data instead. If your fleet reuses hostnames on purpose, start the agents with `--with-node-id` (in `config.yaml`, `with-node-id: true`), which adds a unique ID to each node name.

### Edge Pods Stay Pending

Symptom: a workload meant for edge nodes stays `Pending`, or a DaemonSet wants fewer pods than you have edge nodes.

Causes, most likely first: the pod does not tolerate the edge taint; the `nodeSelector` names a label the nodes lack (a typo, or a `node-restriction.kubernetes.io/` label nobody applied); the node is `NotReady`. Read the scheduler's reason:

```console
$ kubectl describe pod <pod-name> -n <namespace>
```

`had untolerated taint {edge.example.com/dedicated: true}` means the toleration is missing; `didn't match Pod's node affinity/selector` means the labels do not match, so compare with `kubectl get nodes --show-labels`. If NFD's master or garbage collector is the pending pod on a cluster where every node is an edge node, add the toleration under `master.tolerations` and `gc.tolerations` in the chart values.

### A Container Fails With `exec format error`

Symptom: a pod schedules on an ARM64 node but its container exits at once and restarts in a loop, and its log shows `exec format error`.

Causes, most likely first: the tag points to a single AMD64 image instead of a multi-architecture index, so the node pulled and ran an AMD64 image; the image was pinned by the digest of one architecture's image instead of the digest of the index; a binary copied into the image was built for the wrong architecture. Read the container's log:

```console
$ kubectl logs <pod-name> -n <namespace>
```

List the architectures the tag provides:

```console
$ docker buildx imagetools inspect <image>:<tag>
```

If `linux/arm64` is missing, use an image that publishes it, or build one that does. This builds and pushes both architectures under one tag:

```console
$ docker buildx build --platform linux/amd64,linux/arm64 -t registry.example.test/<image>:<tag> --push .
```

[The Docker manual](/docs/docker/) covers multi-architecture builds.

## Quick Reference

The commands and values below are the ones explained in the sections above, grouped as you reach for them in the field.

| Task | Command |
| --- | --- |
| Write an image with Raspberry Pi Imager | `sudo rpi-imager --cli --cloudinit-userdata user-data <image> /dev/<device>` |
| Identify the target before flashing | `lsblk -o NAME,SIZE,MODEL,SERIAL,TRAN,RM,MOUNTPOINTS` |
| Enable the Raspberry Pi overlay root | `sudo raspi-config nonint do_overlayfs 0` |
| Flash a Jetson Orin Nano developer kit | `sudo ./l4t_initrd_flash.sh --erase-all jetson-orin-nano-devkit internal` |
| Show Jetson A/B slots | `sudo nvbootctrl dump-slots-info` |
| Raspberry Pi throttle and voltage history | `vcgencmd get_throttled` |
| Jetson temperatures, clocks and power | `tegrastats --interval 1000` |
| NVMe wear and unsafe shutdowns | `sudo nvme smart-log /dev/nvme0` |
| eMMC wear | `sudo mmc extcsd read /dev/mmcblk0 \| grep -E 'Life Time\|Pre EOL'` |
| UPS status | `upsc <ups-name>@localhost ups.status` |
| Set a server to power on after an outage | `ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E chassis policy always-on` |
| Confirm the hardware watchdog | `sudo wdctl` |
| Read the previous boot's last log lines | `sudo journalctl -b -1 -n 50` |
| Secure Boot state, TPM present | `mokutil --sb-state`, `systemd-analyze has-tpm2` |
| Link speed and errors | `ethtool eth0`, `ip -s link show dev eth0` |
| Path MTU test | `ping -c 3 -M do -s 1472 <peer-address>` |
| Open a serial console from a laptop | `picocom -b 115200 /dev/ttyUSB0` |
| Check an image's architectures | `docker buildx imagetools inspect <image>:<tag>` |
| Install a pinned K3s agent | `sudo INSTALL_K3S_VERSION=v1.37.3+k3s1 INSTALL_K3S_EXEC=agent sh k3s-install.sh` |
| Read the K3s agent log | `sudo journalctl -u k3s-agent --since "10 minutes ago"` |
| Mark and taint an edge node | `kubectl label node <node-name> node-restriction.kubernetes.io/edge=true`, `kubectl taint nodes <node-name> edge.example.com/dedicated=true:NoSchedule` |
| Install Node Feature Discovery | `helm upgrade --install nfd nfd/node-feature-discovery --version 0.20.1 --namespace node-feature-discovery --create-namespace -f nfd-values.yaml` |
| Apply the edge DaemonSet | `kubectl apply -f edge-node-exporter.yaml` |
| Start and check the single-box stack | `docker compose up -d`, `docker compose ps` |
| Remove a failed node before its replacement joins | `kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data`, `kubectl delete node <node-name>` |
| Stable names for the flashing target | `ls -l /dev/disk/by-id/` |
| Write an image from Linux | `sudo dd if=<image>.img of=/dev/<device> bs=4M conv=fsync status=progress` |
| Verify a write against the image | `sudo cmp -n "$(stat -c %s <image>.img)" <image>.img /dev/<device>` (macOS: `stat -f %z`, `/dev/rdisk<N>`) |
| Find and free an SD card on macOS | `diskutil list external physical`, `diskutil unmountDisk /dev/disk<N>` |
| Write an image from macOS | `xz -dc <image>.img.xz \| sudo dd of=/dev/rdisk<N> bs=4m status=progress`, then `diskutil eject /dev/disk<N>` |
| Validate first-boot user data | `cloud-init schema --config-file user-data` |
| Board model and serial number | `cat /proc/device-tree/model`, `tr -d '\0' < /proc/device-tree/serial-number` |
| Bootloader version and pending update | `sudo rpi-eeprom-update` |
| Raspberry Pi 5 supply voltage | `vcgencmd pmic_read_adc EXT5V_V` |
| Serial console from macOS | `screen /dev/cu.usbserial-<id> 115200` (leave with Ctrl-a, k, y) |
| Wi-Fi signal and power saving | `iw dev wlan0 link`, `iw dev wlan0 get power_save` |
| Negotiated wired speed | `cat /sys/class/net/eth0/speed` |

| Setting | Value or Default |
| --- | --- |
| K3s agent minimum | 1 core, 512 MB RAM |
| K3s server minimum | 2 cores, 2 GB RAM |
| K3s agent to server | TCP 6443 |
| K3s join token | `/var/lib/rancher/k3s/server/node-token` |
| K3s configuration file | `/etc/rancher/k3s/config.yaml` |
| K3s agent node password | `/etc/rancher/node/password`; server keeps a hash in Secret `<node-name>.node-password.k3s` in `kube-system` |
| Node to node | UDP 8472 (Flannel VXLAN), TCP 10250 (kubelet) |
| NFD feature files | `/etc/kubernetes/node-feature-discovery/features.d/` |
| Ethernet default MTU | 1500 bytes |
| Raspberry Pi 5 NVMe-first boot order | `BOOT_ORDER=0xf416` |
| systemd watchdog (this manual's example) | `RuntimeWatchdogSec=30s`, `RebootWatchdogSec=10min` |
| Raspberry Pi `get_throttled` bits | `0x1` undervoltage now, `0x4` throttled now, `0x10000` undervoltage since boot, `0x40000` throttled since boot |

## Sources

- [K3s requirements](https://docs.k3s.io/installation/requirements): architectures, minimum resources, ports, Raspberry Pi cgroups, datastore storage.
- [K3s agent CLI](https://docs.k3s.io/cli/agent) and [configuration file](https://docs.k3s.io/installation/configuration): labels, taints, `token-file`, `INSTALL_K3S_EXEC`.
- [K3s quick start](https://docs.k3s.io/quick-start) and [air-gap install](https://docs.k3s.io/installation/airgap): install script, token path, offline install.
- [K3s v1.37.3+k3s1 release](https://github.com/k3s-io/k3s/releases/tag/v1.37.3%2Bk3s1): the pinned version and its ARM64 artifacts.
- [K3s advanced options](https://docs.k3s.io/advanced) and [`k3s token`](https://docs.k3s.io/cli/token): the `nvidia` RuntimeClass and token rotation.
- [K3s architecture](https://docs.k3s.io/architecture): agent registration, node passwords and rejoining a node under an existing name.
- [K3s on cncf.io](https://www.cncf.io/projects/k3s/): Sandbox maturity and acceptance date.
- [NFD Helm deployment](https://kubernetes-sigs.github.io/node-feature-discovery/v0.20/deployment/helm.html) and [chart on Artifact Hub](https://artifacthub.io/packages/helm/node-feature-discovery/node-feature-discovery): repository, OCI location, values, version.
- [NFD customization guide](https://kubernetes-sigs.github.io/node-feature-discovery/v0.20/usage/customization-guide.html) and [feature labels](https://kubernetes-sigs.github.io/node-feature-discovery/v0.20/usage/features.html): feature files, PCI labels, label namespaces.
- [Kubernetes NodeRestriction](https://kubernetes.io/docs/reference/access-authn-authz/admission-controllers/#noderestriction): labels a kubelet may set.
- [Raspberry Pi hardware](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html), [configuration](https://www.raspberrypi.com/documentation/computers/configuration.html) and [OS](https://www.raspberrypi.com/documentation/computers/os.html) documentation: power, throttling, bootloader settings, `tryboot`, overlay root, serial console, `vcgencmd`.
- [Raspberry Pi secure boot example](https://github.com/raspberrypi/usbboot/blob/master/secure-boot-example/README.md): signed boot and its irreversible OTP change.
- [Raspberry Pi Imager 2.0.12 CLI source](https://github.com/raspberrypi/rpi-imager/blob/v2.0.12/src/cli.cpp): command-line options and write verification.
- [JetPack 7.2.2 notes](https://developer.nvidia.com/embedded/jetpack/downloads/archive-7.2.2) and [Jetson Linux quick start](https://docs.nvidia.com/jetson/archives/r39.2.2/DeveloperGuide/IN/QuickStart.html): versions, Force Recovery, flashing commands, host releases.
- [Jetson update and redundancy](https://docs.nvidia.com/jetson/archives/r39.2.2/DeveloperGuide/SD/Bootloader/UpdateAndRedundancy.html): A/B slots and `nvbootctrl`.
- [Jetson Secure Boot](https://docs.nvidia.com/jetson/archives/r39.2.2/DeveloperGuide/SD/Security/SecureBoot.html) and [firmware TPM](https://docs.nvidia.com/jetson/archives/r39.2.2/DeveloperGuide/SD/Security/FirmwareTPM.html): fuses, irreversibility, fTPM support.
- [Jetson Orin power and performance](https://docs.nvidia.com/jetson/archives/r39.2.2/DeveloperGuide/SD/PlatformPowerAndPerformance/JetsonOrinNanoSeriesJetsonOrinNxSeriesAndJetsonAgxOrinSeries.html) and [tegrastats](https://docs.nvidia.com/jetson/archives/r39.2.2/DeveloperGuide/AT/JetsonLinuxDevelopmentTools/TegrastatsUtility.html): power modes, throttling temperatures, monitoring.
- [SDK Manager on WSL](https://docs.nvidia.com/sdk-manager/wsl-systems/index.html): WSL flashing and its deprecation from JetPack 7.1.
- [NVIDIA device plugin](https://github.com/NVIDIA/k8s-device-plugin): Container Toolkit version for Tegra GPUs.
- [systemd-system.conf](https://www.freedesktop.org/software/systemd/man/latest/systemd-system.conf.html) and [Automatic Boot Assessment](https://systemd.io/AUTOMATIC_BOOT_ASSESSMENT/): watchdog defaults, boot counting.
- [mmc-utils](https://git.kernel.org/pub/scm/utils/mmc/mmc-utils.git/): eMMC life-time fields; SD cards report no health data.
- [Raspberry Pi bootloader EEPROM documentation](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html) and [rpi-eeprom repository](https://github.com/raspberrypi/rpi-eeprom): `rpi-eeprom-update`, `BOOT_ORDER` and bootloader recovery images.
- [cloud-init NoCloud data source](https://docs.cloud-init.io/en/latest/reference/datasources/nocloud.html) and [network configuration version 2](https://docs.cloud-init.io/en/latest/reference/network-config-format-v2.html): `user-data` and `network-config` on a boot partition.
- [iw documentation](https://wireless.docs.kernel.org/en/latest/en/users/documentation/iw.html) and [NetworkManager settings](https://networkmanager.dev/docs/api/latest/settings-802-11-wireless.html): link status, regulatory domain, `powersave` values.
- [minicom](https://salsa.debian.org/minicom-team/minicom) and [GNU coreutils `dd`](https://www.gnu.org/software/coreutils/manual/html_node/dd-invocation.html): serial capture and `dd` options.
- [node_exporter](https://github.com/prometheus/node_exporter), [Docker `local` logging driver](https://docs.docker.com/engine/logging/drivers/local/) and [ipmitool manual](https://github.com/ipmitool/ipmitool/blob/master/doc/ipmitool.1.in): exporter flags, log rotation, `IPMI_PASSWORD`.
