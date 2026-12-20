---
title: "Command Bible Volume 2 Field Manual"
description: "Command Bible Volume 2, Machines, Provisioning and Identity: its everyday commands, one line each under a label that says what it does."
sidebar:
  label: "Command Bible Vol 2"
  order: 140
---

Download the [Command Bible Volume 2 PDF](/field-manuals/command_bible_volume_2.pdf) for offline use, the [EPUB](/field-manuals/epub/command_bible_volume_2.epub) for an e-reader, or get the whole book from [the Command Bible](/docs/command_bible/).

## About This Manual

This is volume 2 of 5 of [the Command Bible](/docs/command_bible/), the library with the prose taken out. It holds 998 everyday commands from 24 manuals on these shelves: Hardware; Provisioning; Identity and Access. Each command sits under a short label that says what it does, and each tool's section links its full manual, which explains the why, the setup and the rare cases.

The Command Bible's first page explains how to read an entry, lists every tool by volume, and holds the commands to start with when something breaks. In short: `$ ` is the prompt, words in angle brackets such as `<pod>` are placeholders for your own values, and a warning line comes before every command that deletes or overwrites something. This volume matches the library's edition 1.14.0, verified against its manuals on 2026-12-20.

## Hardware

### Edge Hardware

The full [Edge Hardware manual](/docs/edge_hardware/) explains each of these.

#### Storage

**List Disks Before Flashing**

```console
$ lsblk -o NAME,SIZE,MODEL,SERIAL,TRAN,RM,MOUNTPOINTS
```

**Check NVMe Drive Health**

```console
$ sudo nvme smart-log /dev/<device>
```

**Check for Storage Errors After a Boot Failure**

```console
$ sudo dmesg | grep -iE 'mmc|ext4|i/o error'
```

#### Find the Flashing Target

**Watch the Kernel Log as You Insert a Card**

```console
$ sudo dmesg --follow
```

**List Stable Disk Names With Model and Serial**

```console
$ ls -l /dev/disk/by-id/
```

**Show What Is Mounted From the Target**

```console
$ lsblk -o NAME,SIZE,MODEL,MOUNTPOINTS /dev/<device>
```

**Unmount a Partition Before Writing**

```console
$ sudo umount /dev/<partition>
```

**Check a Download Against Its Checksum**

```console
$ sha256sum -c <image-name>.img.xz.sha256
```

#### Write and Verify Images on Linux

**Decompress an Image and Keep the Original**

```console
$ xz -dk <image-name>.img.xz
```

**Write an Image With dd**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ sudo dd if=<image-name>.img of=/dev/<device> bs=4M conv=fsync status=progress
```

**Verify a Written Image Byte for Byte**

```console
$ sudo cmp -n "$(stat -c %s <image-name>.img)" <image-name>.img /dev/<device>
```

**Stream an xz Image Onto a Device**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ xzcat <image-name>.img.xz | sudo dd of=/dev/<device> bs=4M conv=fsync status=progress
```

**Stream a zstd Image Onto a Device**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ zstd -dc <image-name>.img.zst | sudo dd of=/dev/<device> bs=4M conv=fsync status=progress
```

**Write an Image With Raspberry Pi Imager**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ sudo rpi-imager --cli --cloudinit-userdata user-data <image-name>.img.xz /dev/<device>
```

**Capture a Card as a Compressed Image**

```console
$ sudo dd if=/dev/<device> bs=4M status=progress | xz -T0 > <image-name>.img.xz
```

#### Write and Verify Images on macOS

**List External Disks on macOS**

```console
$ diskutil list external physical
```

**Show a Disk's Size and Protocol**

```console
$ diskutil info /dev/disk<N>
```

**Check a Download's Checksum on macOS**

```console
$ shasum -a 256 -c <image-name>.img.xz.sha256
```

**Unmount Every Volume on a Disk**

```console
$ diskutil unmountDisk /dev/disk<N>
```

**Write an Image to the Raw Disk**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ xz -dc <image-name>.img.xz | sudo dd of=/dev/rdisk<N> bs=4m status=progress
```

**Verify a Written Image on macOS**

```console
$ sudo cmp -n "$(stat -f %z <image-name>.img)" <image-name>.img /dev/rdisk<N>
```

**Eject a Disk Safely**

```console
$ diskutil eject /dev/disk<N>
```

#### First Boot and Bootloader

**Validate a User Data File**

```console
$ cloud-init schema --config-file user-data
```

**Set the Wi-Fi Country on Raspberry Pi OS**

```console
$ sudo raspi-config nonint do_wifi_country <country-code>
```

**Show the Wireless Regulatory Domain**

```console
$ iw reg get
```

**Check Whether the Radio Is Blocked**

```console
$ rfkill list
```

**Enable SSH From the Boot Partition**

```console
$ touch <boot-partition-mountpoint>/ssh
```

**Wait for First Boot and Show the Result**

```console
$ cloud-init status --wait --long
```

**Print the Board Model**

```console
$ cat /proc/device-tree/model
```

**Print the Board Serial Number**

```console
$ tr -d '\0' < /proc/device-tree/serial-number
```

**Print the Ethernet MAC Address**

```console
$ cat /sys/class/net/eth0/address
```

**Confirm the Root Filesystem Size**

```console
$ df -h /
```

**Enable the Raspberry Pi Overlay Root**

```console
$ sudo raspi-config nonint do_overlayfs 0
```

**Check the Bootloader for Updates**

```console
$ sudo rpi-eeprom-update
```

**Stage the Latest Bootloader**

```console
$ sudo rpi-eeprom-update -a
```

**Show the Bootloader Version**

```console
$ vcgencmd bootloader_version
```

**Read the Bootloader Configuration**

```console
$ rpi-eeprom-config
```

**Edit the Bootloader Configuration**

```console
$ sudo rpi-eeprom-config --edit
```

#### Thermal and Power

**Check Raspberry Pi Power and Thermal Throttling**

```console
$ vcgencmd get_throttled
```

**Check Raspberry Pi Temperature**

```console
$ vcgencmd measure_temp
```

**Check System Temperature Zones**

```console
$ cat /sys/class/thermal/thermal_zone*/temp
```

**Find Undervoltage Events in the Kernel Log**

```console
$ sudo dmesg | grep -i undervoltage
```

**Read the Raspberry Pi 5 Supply Voltage**

```console
$ vcgencmd pmic_read_adc EXT5V_V
```

**Read the Current CPU Clock**

```console
$ vcgencmd measure_clock arm
```

**Watch Temperature and Throttling Together**

```console
$ watch -n 2 'vcgencmd measure_temp; vcgencmd get_throttled'
```

**Check UPS Status**

```console
$ upsc <ups-name>@localhost ups.status
```

#### Serial Console

**Open a Serial Console With picocom**

```console
$ picocom -b 115200 /dev/ttyUSB0
```

**Allow Your User to Open Serial Ports**

```console
$ sudo usermod -aG dialout <user>
```

**Open a Serial Console and Capture It**

```console
$ minicom -D /dev/ttyUSB0 -b 115200 -C console.log
```

**List Serial Adapters on macOS**

```console
$ ls /dev/cu.*
```

**Open a Serial Console on macOS**

```console
$ screen /dev/cu.usbserial-<id> 115200
```

**Start a Login Prompt on a Serial Port**

```console
$ sudo systemctl enable --now serial-getty@ttyS0.service
```

#### Network and Watchdog

**Check the Hardware Watchdog**

```console
$ sudo wdctl
```

**Check Link Speed and Duplex**

```console
$ ethtool <interface>
```

**Read the Negotiated Link Speed**

```console
$ cat /sys/class/net/eth0/speed
```

**List Link Negotiations in the Kernel Log**

```console
$ sudo dmesg | grep -i 'link is up'
```

**Show NIC Error Counters**

```console
$ ethtool -S eth0
```

**Show Interface Error Counters**

```console
$ ip -s link show dev eth0
```

**Test the Path MTU**

```console
$ ping -c 3 -M do -s 1472 <peer-address>
```

**Check Whether the Clock Is Synchronized**

```console
$ timedatectl show -p NTPSynchronized --value
```

**Show the Wi-Fi Link and Signal**

```console
$ iw dev wlan0 link
```

**Check Wi-Fi Power Saving**

```console
$ iw dev wlan0 get power_save
```

**Turn Off Wi-Fi Power Saving**

```console
$ sudo iw dev wlan0 set power_save off
```

**Turn Off Power Saving for a Connection**

```console
$ sudo nmcli connection modify <connection-name> 802-11-wireless.powersave 2
```

**Join a Wi-Fi Network With a Passphrase Prompt**

```console
$ sudo nmcli --ask device wifi connect <ssid>
```

### Servers and Out-of-Band

The full [Servers and Out-of-Band manual](/docs/servers_oob/) explains each of these.

#### BMC Power and Console

**Check Chassis Power Status**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis power status
```

**Show BMC LAN Configuration**

```console
$ sudo ipmitool lan print 1
```

**Check System Power State via Redfish**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id> | jq '{PowerState, BiosVersion, Boot}'
```

**List the System Event Log**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sel elist
```

**Open a Serial-Over-LAN Console**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sol activate
```

**Reset Chassis Power**

Warning: Power-cycles the server and interrupts anything running on it.

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis power reset
```

**Cold Reset the BMC**

Warning: Reboots the BMC itself; out-of-band access drops briefly.

```console
$ sudo ipmitool mc reset cold
```

**Show Chassis Status and Faults**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis status
```

**Light the Locate LED**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis identify 60
```

**Set a One-Time UEFI PXE Boot**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootdev pxe options=efiboot
```

**Set a One-Time Boot From Virtual CD**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootdev cdrom options=efiboot
```

**Confirm the Stored Boot Override**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootparam get 5
```

**Free a Stuck Serial Console Session**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sol deactivate
```

**Retry With Cipher Suite 3**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E -C 3 chassis power status
```

#### BMC Inventory and Accounts

**List Every Sensor**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sdr elist
```

**List One Sensor Type**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sdr type Temperature
```

**Print Model and Serial Numbers**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E fru print
```

**Show BMC Firmware Version**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E mc info
```

**List BMC Accounts**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E user list 1
```

**Load the In-Band IPMI Driver**

```console
$ sudo modprobe ipmi_devintf
```

#### Redfish Discovery and Reads

**Find Hosts Answering HTTPS on a Subnet**

```console
$ nmap -p 443 --open -oG - 192.0.2.0/24 | awk '/443\/open/{print $2}'
```

**Identify a BMC From Its Service Root**

```console
$ curl -sk https://192.0.2.10/redfish/v1/ | jq '{Vendor, Product, RedfishVersion}'
```

**Record a BMC Certificate Fingerprint**

```console
$ openssl s_client -connect 192.0.2.10:443 </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256
```

**List Systems a BMC Manages**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems | jq -r '.Members[]."@odata.id"'
```

**Read a System's Boot Override**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id> | jq '.Boot'
```

**List a Host's Network Interfaces**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/EthernetInterfaces | jq -r '.Members[]."@odata.id"'
```

**Read a Host NIC's MAC Address**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/EthernetInterfaces/<interface-id> | jq '{Id, MACAddress, LinkStatus}'
```

**List Virtual Media Slots**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Managers/<manager-id>/VirtualMedia | jq -r '.Members[]."@odata.id"'
```

**Read a Virtual Media Slot**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Managers/<manager-id>/VirtualMedia/<media-id> | jq '{MediaTypes, Inserted, Image}'
```

**Read BIOS Attributes**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/Bios | jq '.Attributes'
```

**Read Secure Boot State**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/SecureBoot | jq '{SecureBootEnable, SecureBootCurrentBoot}'
```

**List Firmware Components**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/UpdateService/FirmwareInventory | jq -r '.Members[]."@odata.id"'
```

**List BMC Accounts via Redfish**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/AccountService/Accounts | jq -r '.Members[]."@odata.id"'
```

#### Storage Health

**Check Disk SMART Health**

```console
$ sudo smartctl -x /dev/<device>
```

**Check NVMe SMART Health**

```console
$ sudo nvme log smart /dev/<device>
```

**List Drives smartctl Can See**

```console
$ sudo smartctl --scan
```

**Check a Disk Behind a MegaRAID Controller**

```console
$ sudo smartctl -x -d megaraid,0 /dev/sda
```

#### Network Interfaces

**Check NIC Driver and Firmware Version**

```console
$ ethtool -i <interface>
```

**Check NIC Offload Settings**

```console
$ ethtool -k <interface>
```

**Show Interface Link State**

```console
$ ip link show <interface>
```

**Check Bonded Interface Status**

```console
$ cat /proc/net/bonding/bond0
```

**Apply a Netplan Configuration**

```console
$ sudo netplan apply
```

**Test a Jumbo Frame Path**

```console
$ ping -M do -s 8972 -c 3 <peer-address>
```

**Watch PXE Traffic on the Provisioning Server**

```console
$ sudo tcpdump -ni eth1 port 67 or port 68 or port 69
```

### Network Switches

The full [Network Switches manual](/docs/network_switches/) explains each of these.

#### Inspect Topology and Status

**Show VLAN Configuration**

```console
$ show vlan brief
```

**Show Port Channel Status**

```console
$ show interfaces portchannel
```

**Show LLDP Neighbors**

```console
$ show lldp table
```

**Show LLDP Neighbors with lldpcli**

```console
$ sudo lldpcli show neighbors
```

#### MLAG and Spanning Tree Health

**Check MLAG State**

```console
$ mclagdctl -i 1 dump state
```

**Check MLAG Configuration Sanity**

```console
$ show mlag config-sanity
```

**Check BPDU Guard Status**

```console
$ show spanning-tree bpdu_guard
```

**Check Interface Error Counters**

```console
$ show interfaces counters errors
```

**Check Bonded Interface Status**

```console
$ cat /proc/net/bonding/bond0
```

#### Port and Config Changes

**Shut Down a Port**

```console
$ sudo config interface shutdown <interface>
```

**Bring a Port Back Up**

```console
$ sudo config interface startup <interface>
```

**Save the Running Configuration**

```console
$ sudo config save -y
```

**Reload the Switch Configuration**

Warning: Reloads the switch configuration and can drop network connectivity.

```console
$ sudo config reload -y
```

### Power

The full [Power manual](/docs/power/) explains each of these.

#### UPS Status

**Check UPS Status**

```console
$ upsc <ups-name>@localhost ups.status
```

**Check UPS Load**

```console
$ upsc <ups-name>@localhost ups.load
```

**Check Battery Charge and Runtime**

```console
$ upsc <ups-name>@localhost | grep -E '^battery\.(charge|runtime)'
```

**Follow UPS Monitor Logs**

```console
$ journalctl -u nut-monitor.service -f
```

#### BMC Power Readings

**Check Chassis Power Status via BMC**

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E chassis status
```

**Check Real Power Draw**

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E dcmi power reading
```

### Capacity Math

The full [Capacity Math manual](/docs/capacity_math/) explains each of these.

#### Disk Space

**Check Disk Space on a Path**

```console
$ df -H <path>
```

**Find What Is Filling Up Disk**

```console
$ sudo du -xh --max-depth=1 /var | sort -h
```

**Check RAID Rebuild Status**

```console
$ cat /proc/mdstat
```

**Convert Bytes to a Human-Readable Size**

```console
$ numfmt --to=iec 4000000000000
```

#### Capacity and Network Throughput

**Check Node Capacity and Allocation**

```console
$ kubectl describe nodes
```

**Measure Real Throughput Between Hosts**

```console
$ iperf3 -c <receiver-host> -t 30 -P 4
```

**Check TCP Receive Buffer Sizes**

```console
$ sysctl net.ipv4.tcp_rmem
```

## Provisioning

### Choosing Your Automation Layer

The full [Choosing Your Automation Layer manual](/docs/automation_layer/) explains each of these.

#### OpenTofu Workflow

**Initialize an OpenTofu Working Directory**

```console
$ tofu init
```

**Validate the Configuration**

```console
$ tofu validate
```

**Preview Changes Before Applying**

```console
$ tofu plan
```

**Apply a Reviewed Change**

```console
$ tofu apply
```

**Apply Changes**

Warning: Applies infrastructure changes without a manual confirmation step.

```console
$ tofu apply -auto-approve
```

**List Resources in State**

```console
$ tofu state list
```

**Write an Output as an Ansible Inventory**

```console
$ tofu output -json ansible_inventory > inventory.json
```

**Check for Drift With an Exit Code**

```console
$ tofu plan -detailed-exitcode -lock-timeout=10m
```

**Show Only Live Changes**

```console
$ tofu plan -refresh-only
```

**Back Up the State Before Releasing a Resource**

```console
$ tofu state pull > state.backup.json
```

**Confirm a Resource Left the State**

```console
$ tofu state list | grep aws_s3_bucket.logs
```

**Find Which State Tracks an Object**

```console
$ tofu -chdir=<root-module-dir> state list -id=<provider-specific-id>
```

#### Ansible Hand-Off

**Show the Hosts Ansible Sees**

```console
$ ansible-inventory -i inventory.json --graph
```

**List Hosts With Their Variables**

```console
$ ansible-inventory -i inventory.json --list
```

**Wait for New Hosts to Accept SSH**

```console
$ ansible web -i inventory.json -m ansible.builtin.wait_for_connection -a 'timeout=600'
```

**Wait for First Boot to Finish**

```console
$ ansible web -i inventory.json -m ansible.builtin.command -a 'cloud-init status --wait'
```

**Dry Run the Configuration Play**

```console
$ ansible-playbook -i inventory.json site.yml --check --diff
```

**Apply the Configuration Play**

```console
$ ansible-playbook -i inventory.json site.yml
```

**Check the Operating System Layer for Drift**

```console
$ ansible-playbook -i <inventory> site.yml --check --diff
```

#### GitOps Reconciliation

**Show Which Tools Own an Object's Fields**

```console
$ kubectl get deployment <name> -n <namespace> --show-managed-fields -o yaml
```

**List Resources Managed by a Reconciler**

```console
$ kubectl get managed -A
```

**List Events for a Kustomization**

```console
$ flux events --for Kustomization/<name> -n flux-system
```

### Bare Metal and Hypervisors

The full [Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/) explains each of these.

#### VMs and Cluster Quorum

**List VMs on a Host**

```console
$ sudo virsh list --all
```

**Inspect a VM's Configuration**

```console
$ sudo qm config <vmid>
```

**Check Proxmox Cluster Quorum**

```console
$ sudo pvecm status
```

#### Ceph and Time Sync

**Check Ceph Cluster Health**

```console
$ sudo ceph -s
```

**Show Ceph Health Details**

```console
$ sudo ceph health detail
```

**Check System Clock Sync**

```console
$ timedatectl
```

**Check Chrony Time Offset**

```console
$ chronyc tracking
```

#### MicroCloud Cluster

**Start MicroCloud Setup**

```console
$ sudo microcloud init
```

**Join a Machine to MicroCloud**

```console
$ sudo microcloud join
```

**List LXD Cluster Members**

```console
$ lxc cluster list
```

**Check MicroCeph Status**

```console
$ sudo microceph status
```

**Show MicroCloud Snap Versions**

```console
$ snap list lxd microcloud microceph microovn
```

**Hold Automatic Snap Refreshes**

```console
$ sudo snap refresh --hold lxd microcloud microceph microovn
```

#### LXD Instances

**Launch an LXD Virtual Machine**

```console
$ lxc launch ubuntu:24.04 <name> --vm -c limits.cpu=4 -c limits.memory=8GiB -d root,size=100GiB
```

**List Instances Compactly**

```console
$ lxc list -c ns4tSL -f compact
```

**Wait for cloud-init in an Instance**

```console
$ lxc exec <name> -- cloud-init status --wait
```

**Open a Shell in an Instance**

```console
$ lxc exec <name> -- bash
```

**Copy a File Into an Instance**

```console
$ lxc file push <local-file> <name>/root/<local-file>
```

**Copy a File Out of an Instance**

```console
$ lxc file pull <name>/var/log/cloud-init-output.log .
```

**Attach to an Instance's Console**

```console
$ lxc console <name>
```

**Show an Instance's State and Log**

```console
$ lxc info <name> --show-log
```

**Change an Instance's Memory Limit**

```console
$ lxc config set <name> limits.memory=16GiB
```

**Protect an Instance From Deletion**

```console
$ lxc config set <name> security.protection.delete=true
```

**Snapshot an Instance**

```console
$ lxc snapshot <name> <snapshot-name>
```

**Restore an Instance Snapshot**

Warning: Discards every change made since the snapshot.

```console
$ lxc restore <name> <snapshot-name>
```

**Export an Instance to a File**

```console
$ lxc export <name> <name>-backup.tar.gz
```

**Delete an Instance**

Warning: Destroys the instance's root disk and snapshots.

```console
$ lxc delete --force <name>
```

#### LXD Platform and Remote Access

**List Storage Pools**

```console
$ lxc storage list
```

**Show Storage Pool Usage**

```console
$ lxc storage info <pool>
```

**List Networks**

```console
$ lxc network list
```

**Show a Network's Configuration**

```console
$ lxc network show <network>
```

**Show the Default Profile**

```console
$ lxc profile show default
```

**Create a Client Trust Token**

```console
$ lxc config trust add --name <client-name>
```

**Add a Remote LXD Server**

```console
$ lxc remote add <remote-name> <token>
```

**List Instances on a Remote**

```console
$ lxc list <remote-name>:
```

#### libvirt and Multipass

**Create a VM From a Cloud Image**

```console
$ sudo virt-install --name <vm> --memory 4096 --vcpus 2 --import --disk size=20,backing_store=/var/lib/libvirt/images/<cloud-image>.qcow2 --osinfo linux2022 --cloud-init user-data=user-data --network network=default --noautoconsole
```

**Show a VM's Addresses**

```console
$ sudo virsh domifaddr <vm>
```

**Attach to a VM's Serial Console**

```console
$ sudo virsh console <vm>
```

**Show a VM's State and Size**

```console
$ sudo virsh dominfo <vm>
```

**Shut a VM Down Cleanly**

```console
$ sudo virsh shutdown <vm>
```

**Force a VM Off**

Warning: Cuts the VM's power at once; unwritten data in the guest is lost.

```console
$ sudo virsh destroy <vm>
```

**Start a VM**

```console
$ sudo virsh start <vm>
```

**Start a VM When the Host Boots**

```console
$ sudo virsh autostart <vm>
```

**Snapshot a VM**

```console
$ sudo virsh snapshot-create-as <vm> <snapshot-name>
```

**Launch a Multipass VM With User Data**

```console
$ multipass launch 24.04 --name <name> --cpus 2 --memory 4G --disk 20G --cloud-init user-data
```

**List Multipass VMs**

```console
$ multipass list
```

**Check cloud-init in a Multipass VM**

```console
$ multipass exec <name> -- cloud-init status --long
```

**Open a Shell in a Multipass VM**

```console
$ multipass shell <name>
```

**Delete and Purge a Multipass VM**

Warning: Deletes the VM and its disk with no way to recover them.

```console
$ multipass delete --purge <name>
```

#### Disk Images

**Show a Disk Image's Format and Size**

```console
$ qemu-img info <image>.qcow2
```

**Convert a Raw Image to QCOW2**

```console
$ qemu-img convert -p -f raw -O qcow2 <image>.raw <image>.qcow2
```

**Convert a QCOW2 Image to Raw**

```console
$ qemu-img convert -p -f qcow2 -O raw <image>.qcow2 <image>.raw
```

**Grow a Disk Image**

Warning: Never run against a running VM's image.

```console
$ qemu-img resize <image>.qcow2 +20G
```

### Terraform

The full [Terraform manual](/docs/terraform/) explains each of these.

#### Install and Version

**Download a Release Archive**

```console
$ curl -LO https://releases.hashicorp.com/terraform/1.17.3/terraform_1.17.3_linux_amd64.zip
```

**Download the Release Checksums**

```console
$ curl -LO https://releases.hashicorp.com/terraform/1.17.3/terraform_1.17.3_SHA256SUMS
```

**Verify the Archive Checksum**

```console
$ sha256sum --check --ignore-missing terraform_1.17.3_SHA256SUMS
```

**Install the Binary on the Path**

```console
$ sudo install -m 0755 terraform /usr/local/bin/terraform
```

**Add the HashiCorp Homebrew Tap**

```console
$ brew tap hashicorp/tap
```

**Install Terraform With Homebrew**

```console
$ brew install hashicorp/tap/terraform
```

**Check the Installed Version**

```console
$ terraform version
```

**Print the Version as JSON**

```console
$ terraform version -json
```

**Turn On Tab Completion**

```console
$ terraform -install-autocomplete
```

#### Initialize and Backends

**Initialize a Working Directory**

```console
$ terraform init
```

**Upgrade Providers and Modules**

```console
$ terraform init -upgrade
```

**Reconfigure the Backend Without Copying State**

```console
$ terraform init -reconfigure
```

**Initialize With a Backend Settings File**

```console
$ terraform init -backend-config=prod.backend.hcl
```

**Set One Backend Setting Inline**

```console
$ terraform init -backend-config="key=staging/terraform.tfstate"
```

**Switch to Another Environment's Backend**

```console
$ terraform init -reconfigure -backend-config=staging.backend.hcl
```

**Carry State Into a New Backend**

Warning: Back up the state first and migrate from one machine only; two concurrent migrations can split the state.

```console
$ terraform init -migrate-state
```

**Migrate State Without Prompts**

Warning: It copies state into the new backend without asking, so run it once, from one machine, after a backup.

```console
$ terraform init -migrate-state -force-copy
```

**Initialize Without the Backend**

```console
$ terraform init -backend=false
```

**Initialize Another Directory**

```console
$ terraform -chdir=environments/prod init
```

**Initialize Without Prompts**

```console
$ terraform init -input=false
```

**Fail CI on a Lock File Change**

```console
$ terraform init -lockfile=readonly
```

#### Modules

**Download Modules Only**

```console
$ terraform get
```

**Update Downloaded Modules**

```console
$ terraform get -update
```

**List Modules and Resolved Versions**

```console
$ terraform modules -json
```

#### Format, Validate and Test

**Format the Current Directory**

```console
$ terraform fmt
```

**Format the Whole Tree**

```console
$ terraform fmt -recursive
```

**Check Formatting Without Changing Files**

```console
$ terraform fmt -recursive -check -diff
```

**Validate a Configuration**

```console
$ terraform validate
```

**Validate With JSON Output**

```console
$ terraform validate -json
```

**Run Module Tests**

Warning: Run blocks that apply create real infrastructure that costs money; a failed cleanup can leave it running.

```console
$ terraform test
```

**Run One Test File**

```console
$ terraform test -filter=tests/<file>.tftest.hcl
```

**Run Tests With Plan and State Output**

```console
$ terraform test -verbose
```

**Write a JUnit Test Report**

```console
$ terraform test -junit-xml=test-results.xml
```

#### Plan and Review

**Preview a Plan**

```console
$ terraform plan
```

**Save a Plan to a File**

```console
$ terraform plan -out=release.tfplan
```

**Show a Saved Plan**

```console
$ terraform show release.tfplan
```

**Show a Saved Plan as JSON**

```console
$ terraform show -json release.tfplan
```

**List What a Saved Plan Changes**

```console
$ terraform show -json release.tfplan | jq -r '.resource_changes[] | select(.change.actions != ["no-op"]) | "\(.change.actions | join(",")) \(.address)"'
```

**List What a Saved Plan Deletes**

```console
$ terraform show -json release.tfplan | jq -r '.resource_changes[] | select(.change.actions | index("delete")) | .address'
```

**Find What Forces a Replacement**

```console
$ terraform show release.tfplan | grep -n 'forces replacement'
```

**Save a Plan as Plain Text**

```console
$ terraform show -no-color release.tfplan > plan.txt
```

**Gate CI on Pending Changes**

```console
$ terraform plan -detailed-exitcode
```

**Plan in CI Without Prompts**

```console
$ terraform plan -input=false -out=release.tfplan
```

**Stream the Plan as JSON**

```console
$ terraform plan -json
```

**Plan Without Refreshing**

```console
$ terraform plan -refresh=false
```

**Wait for a Held State Lock**

```console
$ terraform plan -lock-timeout=5m
```

#### Variables

**Plan with a Variables File**

```console
$ terraform plan -var-file=prod.tfvars
```

**Plan an Environment Into a Saved Plan**

```console
$ terraform plan -var-file=prod.tfvars -out=prod.tfplan
```

**Layer Two Variables Files**

```console
$ terraform plan -var-file=common.tfvars -var-file=prod.tfvars
```

**Set One Variable Inline**

```console
$ terraform plan -var 'instance_count=3'
```

**Set a Variable From the Environment**

```console
$ TF_VAR_instance_count=3 terraform plan
```

#### Apply, Replace and Target

**Apply Changes Interactively**

```console
$ terraform apply
```

**Apply a Saved Plan**

```console
$ terraform apply release.tfplan
```

**Apply a Saved Plan in CI**

```console
$ terraform apply -input=false release.tfplan
```

**Apply Without a Prompt**

Warning: Applies a plan nobody reviewed.

```console
$ terraform apply -auto-approve
```

**Limit Concurrent Operations**

```console
$ terraform apply -parallelism=3
```

**Plan the Replacement of One Resource**

```console
$ terraform plan -replace=<addr>
```

**Replace One Resource During Apply**

Warning: Destroys and re-creates the resource; read the plan before you confirm.

```console
$ terraform apply -replace=<addr>
```

**Remove a Taint Mark**

```console
$ terraform untaint <addr>
```

**Plan Only One Resource**

Warning: Leaves the rest of the configuration unapplied; follow it with a full plan.

```console
$ terraform plan -target=<addr>
```

**Target Resources With Keyed Addresses**

```console
$ terraform plan -target='module.network.aws_subnet.this["app"]' -target=module.network.aws_route_table.main
```

**Apply Only One Resource**

Warning: Leaves the rest of the configuration unapplied; follow it with a full plan.

```console
$ terraform apply -target=<addr>
```

#### Outputs and Console

**Print All Output Values**

```console
$ terraform output
```

**Print One Output Value for a Script**

```console
$ terraform output -raw instance_ip
```

**Print All Outputs as JSON**

```console
$ terraform output -json
```

**Print a List Output One Item per Line**

```console
$ terraform output -json web_ips | jq -r '.[]'
```

**Write a Sensitive Output to a Private File**

Warning: Overwrites any file of that name.

```console
$ (umask 077 && terraform output -raw <output-name> > <keyfile>.pem)
```

**Open the Console**

```console
$ terraform console
```

**Evaluate One Expression**

```console
$ echo 'cidrsubnet("10.20.0.0/16", 8, 4)' | terraform console
```

**Open the Console With an Environment's Variables**

```console
$ terraform console -var-file=prod.tfvars
```

**Open the Console Against a Fresh Plan**

```console
$ terraform console -plan
```

#### Read the State

**List Resources in State**

```console
$ terraform state list
```

**List Resources Under One Module**

```console
$ terraform state list module.vpc
```

**Check Whether State Knows a Name**

```console
$ terraform state list | grep <name>
```

**Show One Resource's State**

```console
$ terraform state show <addr>
```

**Show a Keyed Resource's State**

```console
$ terraform state show 'module.network.aws_subnet.this["app"]'
```

**Find the Address of a Real Object**

```console
$ terraform state list -id=<provider-specific-id>
```

**Show the Whole State Readably**

```console
$ terraform show
```

**Show the State as JSON**

```console
$ terraform show -json
```

**Read the Raw State**

```console
$ terraform state pull
```

**Print the State Serial and Lineage**

```console
$ terraform state pull | jq '{serial, lineage}'
```

**Search the State for Secrets**

```console
$ terraform state pull | grep -i -E 'password|secret|token'
```

#### Move, Forget and Adopt Resources

**Back Up the State With a Timestamp**

```console
$ terraform state pull > state.backup.$(date +%Y%m%d%H%M%S).json
```

**Preview a State Move**

```console
$ terraform state mv -dry-run 'aws_subnet.this["app"]' 'aws_subnet.this["application"]'
```

**Rename a Resource in State**

```console
$ terraform state mv <old-addr> <new-addr>
```

**Move a Resource Into a Module**

```console
$ terraform state mv aws_instance.web module.app.aws_instance.web
```

**Rename a Keyed Resource in State**

```console
$ terraform state mv 'aws_subnet.this["app"]' 'aws_subnet.this["application"]'
```

**Preview a State Removal**

```console
$ terraform state rm -dry-run 'module.network.aws_subnet.this["app"]'
```

**Stop Managing a Resource Without Deleting It**

```console
$ terraform state rm <addr>
```

**Adopt an Existing Resource**

```console
$ terraform import <addr> <provider-specific-id>
```

**Import Into a Keyed Resource With Variables**

```console
$ terraform import -var-file=prod.tfvars 'module.network.aws_subnet.this["app"]' <provider-specific-id>
```

**Generate Configuration for Import Blocks**

```console
$ terraform plan -generate-config-out=generated.tf
```

**Change a Provider's Source in State**

```console
$ terraform state replace-provider registry.terraform.io/<old-namespace>/<type> registry.terraform.io/<new-namespace>/<type>
```

#### Recover the State

**Upload a Repaired State File**

Warning: Overwrites the remote state completely.

```console
$ terraform state push errored.tfstate
```

**List Stored Versions of the State Object**

```console
$ aws s3api list-object-versions --bucket <bucket> --prefix <key> --query 'Versions[].[VersionId,LastModified,Size]' --output table
```

**Download an Earlier State Version**

```console
$ aws s3api get-object --bucket <bucket> --key <key> --version-id <version-id> restored.tfstate
```

**Check a Restored State's Lineage**

```console
$ jq '{serial, lineage}' restored.tfstate
```

**Upload an Older State Over the Current One**

Warning: It overwrites the current state, so Terraform forgets every object created after that version.

```console
$ terraform state push -force restored.tfstate
```

#### Workspaces

**List Workspaces**

```console
$ terraform workspace list
```

**Show the Current Workspace**

```console
$ terraform workspace show
```

**Create a Workspace**

```console
$ terraform workspace new staging
```

**Switch Workspaces**

```console
$ terraform workspace select staging
```

**Switch, Creating the Workspace if Missing**

```console
$ terraform workspace select -or-create staging
```

**Select a Workspace From the Environment**

```console
$ TF_WORKSPACE=staging terraform plan
```

**Delete a Workspace**

Warning: It deletes that workspace's state file.

```console
$ terraform workspace delete staging
```

**Delete a Workspace That Still Tracks Resources**

Warning: Its resources keep running with nothing managing them, and the state that tracked them is gone.

```console
$ terraform workspace delete -force staging
```

#### Drift and State Locks

**Detect Drift Without Proposing Fixes**

```console
$ terraform plan -refresh-only
```

**Detect Drift With an Exit Code**

```console
$ terraform plan -refresh-only -detailed-exitcode
```

**Run a Scheduled Drift Check**

```console
$ terraform plan -refresh-only -detailed-exitcode -lock-timeout=10m
```

**Accept Drift Into State**

```console
$ terraform apply -refresh-only
```

**Plan Without Taking the Lock**

```console
$ terraform plan -lock=false
```

**Read a Stuck DynamoDB Lock**

```console
$ aws dynamodb get-item --table-name <lock-table> --key '{"LockID": {"S": "example-tfstate/network/terraform.tfstate"}}'
```

**Release a Stuck State Lock**

Warning: Only run this when no other operation actually holds the lock; forcing it while one does can corrupt state.

```console
$ terraform force-unlock <lock-id>
```

**Release a Stuck Lock Without a Prompt**

Warning: Only after you confirm the lock holder has stopped and no other run started; releasing a live lock can corrupt state.

```console
$ terraform force-unlock -force <lock-id>
```

#### Destroy

**Preview a Destroy**

```console
$ terraform plan -destroy
```

**Save a Destroy Plan**

```console
$ terraform plan -destroy -out=destroy.tfplan
```

**Apply a Saved Destroy Plan**

Warning: It deletes everything the saved plan lists, with no prompt.

```console
$ terraform apply destroy.tfplan
```

**Destroy Infrastructure**

Warning: Destroys every resource the configuration manages, with a confirmation prompt.

```console
$ terraform destroy
```

**Destroy One Resource and Its Dependents**

Warning: It also deletes every resource that depends on the target.

```console
$ terraform destroy -target=<addr>
```

#### Providers and Offline Mirrors

**Show Required Providers**

```console
$ terraform providers
```

**Lock Provider Checksums for Several Platforms**

```console
$ terraform providers lock -platform=linux_amd64 -platform=darwin_arm64 -platform=windows_amd64
```

**Build an Offline Provider Mirror**

```console
$ terraform providers mirror -platform=linux_amd64 /opt/terraform/providers
```

**Initialize From a Local Provider Directory**

```console
$ terraform init -plugin-dir=/opt/terraform/providers
```

**Initialize With a Custom CLI Configuration**

```console
$ TF_CLI_CONFIG_FILE=/opt/terraform/mirror.tfrc terraform init
```

**Lock Checksums From a Local Mirror**

```console
$ terraform providers lock -fs-mirror=/opt/terraform/providers -platform=linux_amd64
```

**Dump Every Provider Schema**

```console
$ terraform providers schema -json
```

**List the Attributes of One Resource Type**

```console
$ terraform providers schema -json | jq '.provider_schemas["registry.terraform.io/hashicorp/aws"].resource_schemas.aws_instance.block.attributes | keys'
```

#### Environment Variables

**Mark the Run as Automation**

```console
$ export TF_IN_AUTOMATION=1
```

**Turn Off Prompts for Every Command**

```console
$ export TF_INPUT=0
```

**Add Flags to One Subcommand**

```console
$ TF_CLI_ARGS_plan="-lock-timeout=5m" terraform plan
```

**Create a Provider Cache Directory**

```console
$ mkdir -p "$HOME/.terraform.d/plugin-cache"
```

**Share One Provider Cache**

```console
$ export TF_PLUGIN_CACHE_DIR="$HOME/.terraform.d/plugin-cache"
```

**Use a Separate Data Directory per Environment**

```console
$ export TF_DATA_DIR=.terraform-prod
```

**Give the Registry More Time**

```console
$ export TF_REGISTRY_CLIENT_TIMEOUT=30
```

#### Debugging and Graphs

**Turn On Debug Logs for One Run**

```console
$ TF_LOG=DEBUG terraform plan
```

**Debug a Backend That Init Cannot Reach**

```console
$ TF_LOG=DEBUG terraform init
```

**Write a Trace Log to a File**

```console
$ TF_LOG=TRACE TF_LOG_PATH=./terraform.log terraform apply release.tfplan
```

**Log Only the Providers**

```console
$ TF_LOG_PROVIDER=TRACE terraform plan
```

**Capture a Crash Report**

```console
$ terraform plan 2> crash.txt
```

**Print the Dependency Graph**

```console
$ terraform graph
```

**Render the Dependency Graph as an Image**

```console
$ terraform graph | dot -Tsvg > graph.svg
```

**Highlight a Dependency Cycle**

```console
$ terraform graph -type=plan -draw-cycles | dot -Tsvg > cycles.svg
```

**Print the Graph as Mermaid**

```console
$ terraform graph -format=mermaid
```

#### OpenTofu Core Cycle

**Install OpenTofu With Homebrew**

```console
$ brew install opentofu
```

**Check the OpenTofu Version**

```console
$ tofu version
```

**Initialize With OpenTofu**

```console
$ tofu init
```

**Check Formatting With OpenTofu**

```console
$ tofu fmt -recursive -check
```

**Validate With OpenTofu**

```console
$ tofu validate
```

**Save a Plan With OpenTofu**

```console
$ tofu plan -out=release.tfplan
```

**Apply a Saved Plan With OpenTofu**

```console
$ tofu apply release.tfplan
```

**List State With OpenTofu**

```console
$ tofu state list
```

**Run Tests With OpenTofu**

Warning: Run blocks that apply create real infrastructure; a failed cleanup can leave it running.

```console
$ tofu test
```

**Destroy With OpenTofu**

Warning: It deletes every resource in the state; the only recovery is rebuilding and restoring data from backups.

```console
$ tofu destroy
```

#### OpenTofu Migration and Features

**Confirm OpenTofu Proposes No Changes**

```console
$ tofu plan -detailed-exitcode
```

**Apply Once After Moving to OpenTofu**

```console
$ tofu apply
```

**Pass Variables to Init for Early Evaluation**

```console
$ tofu init -var-file=prod.tfvars
```

**Plan Everything Except One Resource**

Warning: The excluded resource and its dependents stay unapplied, so follow it with a full plan.

```console
$ tofu plan -exclude=<addr>
```

**Exclude Addresses Listed in a File**

Warning: Every listed address and its dependents stay unapplied, so follow it with a full plan.

```console
$ tofu plan -exclude-file=exclude.txt
```

**Pass Encryption Settings From the Environment**

Warning: Losing the key or passphrase it names makes the encrypted state unreadable.

```console
$ export TF_ENCRYPTION="$(cat encryption.hcl)"
```

**Build an OpenTofu Provider Mirror**

```console
$ tofu providers mirror -platform=linux_amd64 /opt/tofu/providers
```

### Ansible

The full [Ansible manual](/docs/ansible/) explains each of these.

#### Install and Collections

**Check the Installed Version**

```console
$ ansible --version
```

**Install Declared Collections**

```console
$ ansible-galaxy collection install -r requirements.yml
```

**Install Roles and Collections Together**

```console
$ ansible-galaxy install -r requirements.yml
```

**Install Roles Into the Project**

```console
$ ansible-galaxy role install -r requirements.yml -p roles
```

**Install Collections Into the Project**

```console
$ ansible-galaxy collection install -r requirements.yml -p ./collections
```

**Upgrade Collections Within Their Constraints**

```console
$ ansible-galaxy collection install -r requirements.yml --upgrade
```

**List Installed Collections**

```console
$ ansible-galaxy collection list
```

**Bundle Collections for a Disconnected Network**

```console
$ ansible-galaxy collection download -r requirements.yml -p ./collection_bundle
```

**Install Collections Without Network Access**

```console
$ ansible-galaxy collection install -r requirements.yml --offline
```

**Lint a Project**

```console
$ ansible-lint
```

**Look Up a Module's Documentation**

```console
$ ansible-doc ansible.builtin.copy
```

#### Inventory and Connectivity

**Show the Inventory Group Tree**

```console
$ ansible-inventory -i inventory.ini --graph
```

**Show One Group's Branch of the Tree**

```console
$ ansible-inventory -i inventory.ini --graph web
```

**Print the Full Inventory as JSON**

```console
$ ansible-inventory -i inventory.ini --list
```

**Print the Inventory as YAML**

```console
$ ansible-inventory -i inventory.ini --list --yaml
```

**Print Every Variable One Host Gets**

```console
$ ansible-inventory -i inventory.ini --host <host>
```

**List Hosts a Pattern Matches**

```console
$ ansible <pattern> -i inventory.ini --list-hosts
```

**Test Connectivity to All Hosts**

```console
$ ansible all -i inventory.ini -m ansible.builtin.ping
```

**Ping a Host That Is Not in the Inventory**

```console
$ ansible all -i '192.0.2.50,' -u <user> -m ansible.builtin.ping
```

**Connect With a Specific User and Key**

```console
$ ansible <pattern> -i inventory.ini -u <user> --private-key ~/.ssh/<keyfile> -m ansible.builtin.ping
```

**Reach Hosts Through a Jump Host**

```console
$ ansible <pattern> -i inventory.ini --ssh-common-args='-o ProxyJump=<user>@<jump-host>' -m ansible.builtin.ping
```

**Wait for Hosts to Accept Connections**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.wait_for_connection -a 'timeout=600'
```

**Show the Full SSH Command for a Host**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.ping -vvvv
```

**Test Plain SSH to a Host**

```console
$ ssh -i <keyfile> <user>@<address>
```

#### Ad Hoc Commands

**Run an Ad Hoc Command**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.command -a 'uptime'
```

**Run a Shell Command with Pipes**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.shell -a 'ss -tln | grep 443'
```

**Copy a File to Targets as Root**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.copy -a 'src=./app.conf dest=/etc/app.conf mode=0644' -b
```

**Install a Package on Targets**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.package -a 'name=htop state=present' -b
```

**Restart a Service on Targets**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.service -a 'name=nginx state=restarted' -b
```

**Run a Command as Another User**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.command -a 'whoami' -b --become-user <user>
```

**Collect a File From Every Host**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.fetch -a 'src=/etc/os-release dest=./collected/'
```

**Upgrade Packages as a Background Job**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.apt -a 'upgrade=dist update_cache=true' -b -B 1800 -P 30
```

**Reboot Hosts One at a Time**

Warning: Reboots every host the pattern matches; check it with --list-hosts first.

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.reboot -b --forks 1
```

**Gather Facts from a Host**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup
```

**Gather Only Matching Facts**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup -a 'filter=ansible_default_ipv4'
```

**Filter Facts by Wildcard**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.setup -a 'filter=ansible_distribution*'
```

**Gather Only the Network Facts**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup -a 'gather_subset=!all,network'
```

**Print What a Variable Resolves To**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.debug -a 'var=ansible_host'
```

#### Bring Up a Fresh Machine

**Record a New Host's SSH Key**

```console
$ ssh-keyscan -H 192.0.2.50 >> ~/.ssh/known_hosts
```

**Install Python With the Raw Module**

```console
$ ansible new -i inventory.ini -u <user> -k -K -b -m ansible.builtin.raw -a 'apt-get update && apt-get install -y python3'
```

**Push Your SSH Key With a Password Login**

```console
$ ansible new -i inventory.ini -u <user> -k -m ansible.posix.authorized_key -a "user=<user> key={{ lookup('ansible.builtin.file', '~/.ssh/id_ed25519.pub') }}"
```

**Confirm Key Login and Python**

```console
$ ansible new -i inventory.ini -u <user> -m ansible.builtin.ping
```

**Run the Bootstrap Play With Password Prompts**

```console
$ ansible-playbook -i inventory.ini bootstrap.yml -u <user> -k -K
```

**Dry Run the Site Playbook on New Hosts**

```console
$ ansible-playbook -i inventory.ini site.yml --limit new --check --diff
```

**Skip Host Key Checking for One Run**

Warning: Accepts any host key, including an impostor's; use only on an isolated lab network.

```console
$ ANSIBLE_HOST_KEY_CHECKING=False ansible new -i inventory.ini -m ansible.builtin.ping
```

**Remove a Changed Host Key**

```console
$ ssh-keygen -R <address>
```

#### Playbooks

**Check a Playbook's Syntax**

```console
$ ansible-playbook -i inventory.ini site.yml --syntax-check
```

**Dry Run a Playbook with a Diff**

```console
$ ansible-playbook -i inventory.ini site.yml --check --diff
```

**Dry Run One Host First**

```console
$ ansible-playbook -i inventory.ini site.yml --limit web1 --check --diff
```

**Apply and Show Each File's Diff**

```console
$ ansible-playbook -i inventory.ini site.yml --diff
```

**List a Playbook's Tasks**

```console
$ ansible-playbook -i inventory.ini site.yml --list-tasks
```

**List a Playbook's Tags**

```console
$ ansible-playbook -i inventory.ini site.yml --list-tags
```

**Run Only Tagged Tasks**

```console
$ ansible-playbook -i inventory.ini site.yml --tags 'deploy,config'
```

**Skip Tagged Tasks**

```console
$ ansible-playbook -i inventory.ini site.yml --skip-tags 'slow'
```

**Limit a Run to Part of the Inventory**

```console
$ ansible-playbook -i inventory.ini site.yml --limit 'web:&staging'
```

**Limit a Run to Named Hosts**

```console
$ ansible-playbook -i inventory.ini site.yml --limit 'web1,db1'
```

**List the Hosts a Run Would Touch**

```console
$ ansible-playbook -i inventory.ini site.yml --limit web1 --list-hosts
```

**Rerun Only the Hosts That Failed**

```console
$ ansible-playbook -i inventory.ini site.yml --limit @site.retry
```

**Resume at a Named Task**

```console
$ ansible-playbook -i inventory.ini site.yml --start-at-task 'Restart application'
```

**Confirm Each Task Before It Runs**

```console
$ ansible-playbook -i inventory.ini site.yml --step
```

**Run With Connection Detail**

```console
$ ansible-playbook -i inventory.ini site.yml -vvv
```

**Pass One Variable**

```console
$ ansible-playbook -i inventory.ini site.yml -e app_version=2.4.1
```

**Pass a File of Variables**

```console
$ ansible-playbook -i inventory.ini site.yml -e @release_vars.yml
```

**Pass Typed Variables as JSON**

```console
$ ansible-playbook -i inventory.ini site.yml -e '{"replicas": 3, "canary": true}'
```

**Become Root With a Sudo Password Prompt**

```console
$ ansible-playbook -i inventory.ini site.yml -b -K
```

**Run as a Different User With a Specific Key**

```console
$ ansible-playbook -i inventory.ini site.yml -u <user> --private-key ~/.ssh/<keyfile>
```

**Test a Play on the Control Node**

```console
$ ansible-playbook -i 'localhost,' -c local site.yml -e target=localhost --check
```

**Run Handlers Even After a Failure**

```console
$ ansible-playbook -i inventory.ini site.yml --force-handlers
```

**Raise the Number of Parallel Hosts**

```console
$ ansible-playbook -i inventory.ini site.yml --forks 25
```

**Force Fresh Facts Despite the Cache**

```console
$ ansible-playbook -i inventory.ini site.yml --flush-cache
```

#### Vault

**Create an Encrypted Vault File**

```console
$ ansible-vault create group_vars/prod/secrets.yml
```

**Edit an Encrypted Vault File**

```console
$ ansible-vault edit group_vars/prod/secrets.yml
```

**View an Encrypted Vault File's Plaintext**

```console
$ ansible-vault view group_vars/prod/secrets.yml
```

**Encrypt an Existing File**

```console
$ ansible-vault encrypt host_vars/db1/secrets.yml
```

**Encrypt a File Under a Labeled Vault ID**

```console
$ ansible-vault encrypt --vault-id prod@prompt host_vars/db1/secrets.yml
```

**Encrypt One Value From Standard Input**

```console
$ ansible-vault encrypt_string --vault-id prod@prompt --stdin-name 'api_token'
```

**Change a Vault File's Password**

```console
$ ansible-vault rekey group_vars/prod/secrets.yml
```

**Rekey Many Files Without Prompts**

```console
$ ansible-vault rekey --vault-password-file ~/.vault_pass_old --new-vault-password-file ~/.vault_pass_new group_vars/*/secrets.yml
```

**Run a Playbook with a Vault Password Prompt**

```console
$ ansible-playbook -i inventory.ini site.yml --ask-vault-pass
```

**Run a Playbook With a Vault Password File**

```console
$ ansible-playbook -i inventory.ini site.yml --vault-password-file ~/.vault_pass
```

**Run With Labeled Vault IDs**

```console
$ ansible-playbook -i inventory.ini site.yml --vault-id prod@~/.vault_pass_prod --vault-id dev@prompt
```

**Decrypt a Vault File to Plaintext**

Warning: Leaves the plaintext on disk until you re-encrypt or delete it; prefer view or edit.

```console
$ ansible-vault decrypt host_vars/db1/secrets.yml
```

#### Lint, Docs and Configuration

**Lint One Playbook**

```console
$ ansible-lint site.yml
```

**Lint Against the Strictest Profile**

```console
$ ansible-lint --profile production
```

**Record Current Lint Findings as Ignored**

```console
$ ansible-lint --generate-ignore
```

**Lint Without Network Access**

```console
$ ansible-lint --offline
```

**Show Changed Configuration Settings**

```console
$ ansible-config dump --only-changed
```

**Include Plugin Settings in the Dump**

```console
$ ansible-config dump --only-changed -t all
```

**Find Unknown Configuration Settings**

```console
$ ansible-config validate
```

**List the Modules in One Collection**

```console
$ ansible-doc -l ansible.posix
```

**List Connection Plugins**

```console
$ ansible-doc -t connection -l
```

**Read a Lookup Plugin's Documentation**

```console
$ ansible-doc -t lookup ansible.builtin.file
```

**Print Task Results as YAML**

```console
$ ANSIBLE_CALLBACK_RESULT_FORMAT=yaml ansible-playbook -i inventory.ini site.yml
```

**Time Each Task**

```console
$ ANSIBLE_CALLBACKS_ENABLED=ansible.posix.profile_tasks ansible-playbook -i inventory.ini site.yml
```

### Harbor

The full [Harbor manual](/docs/harbor/) explains each of these.

#### Health and Version

**Check Harbor Is Reachable**

```console
$ curl -s https://registry.example.test/api/v2.0/ping
```

**Check Component Health**

```console
$ curl -s https://registry.example.test/api/v2.0/health
```

**Read the Running Version**

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/systeminfo
```

#### Images

**Log In to the Registry**

```console
$ docker login registry.example.test
```

**Tag an Image for a Project**

```console
$ docker tag <image>:<tag> registry.example.test/<project>/<image>:<tag>
```

**Push an Image**

```console
$ docker push registry.example.test/<project>/<image>:<tag>
```

**Pull an Image**

```console
$ docker pull registry.example.test/<project>/<image>:<tag>
```

**Pull an Image by Digest**

```console
$ docker pull registry.example.test/<project>/<image>@sha256:<digest>
```

#### Operations and Troubleshooting

**List Harbor Pods**

```console
$ kubectl -n harbor get pods
```

**Read the Core Component's Logs**

```console
$ kubectl -n harbor logs deploy/harbor-core
```

**Tail the Core Log on a Compose Install**

```console
$ sudo tail -n 200 /var/log/harbor/core.log
```

**Scan an Artifact for Vulnerabilities**

```console
$ curl -u admin:<password> -X POST https://registry.example.test/api/v2.0/projects/<project>/repositories/<repo>/artifacts/<tag>/scan
```

**List Garbage Collection Runs**

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/system/gc
```

### Zarf

The full [Zarf manual](/docs/zarf/) explains each of these.

#### Install and Initialize

**Check the CLI Version**

```console
$ zarf version
```

**Print the CLI Version as JSON**

```console
$ zarf version -o json
```

**Load Zsh Completion for This Session**

```console
$ source <(zarf completion zsh)
```

**Install Zsh Completion for Every Shell**

```console
$ zarf completion zsh > "${fpath[1]}/_zarf"
```

**Show the Active Kubeconfig Context**

```console
$ zarf tools kubectl config current-context
```

**Download the Matching Init Package**

```console
$ zarf tools download-init -o .
```

**Initialize a Cluster**

```console
$ zarf init --confirm
```

**Initialize With the Git Server**

```console
$ zarf init --components=git-server --confirm
```

**Initialize on a Different Registry NodePort**

```console
$ zarf init --registry-port=30333 --confirm
```

**Initialize With Opt-In Agent Mutation**

```console
$ zarf init --agent-mutation-policy labeled --confirm
```

**Initialize With an Init Values File**

```console
$ zarf init --values init-values.yaml --confirm
```

**Initialize Against an External Registry**

```console
$ zarf init --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

**Initialize Against an External Git Server**

```console
$ zarf init --git-url https://git.example.test --git-push-username <user> --git-push-password <password> --confirm
```

**Generate an Agent Certificate for One Year**

```console
$ zarf tools gen-pki agent-hook.zarf.svc --duration 8760h
```

**Initialize With Your Own Agent Certificate**

```console
$ zarf init --agent-tls-ca tls.ca --agent-tls-cert tls.crt --agent-tls-key tls.key --confirm
```

**Initialize in Proxy Registry Mode**

```console
$ zarf init --registry-mode=proxy --injector-image=<image> --confirm
```

#### Author Package Definitions

**Render a Create-Time Template**

```console
$ zarf dev template --set VERSION=1.0.0
```

**Render a Template From a Values File**

```console
$ zarf dev template --set-file template-values.yaml
```

**Convert a v1alpha1 Definition to v1beta1**

```console
$ zarf dev upgrade zarf.yaml > zarf-v1beta1.yaml
```

**Generate a Definition From a Git Chart**

```console
$ zarf dev generate podinfo --url https://github.com/stefanprodan/podinfo.git --version 6.4.0 --gitPath charts/podinfo --output-directory ./podinfo
```

**Generate a Values Schema**

```console
$ zarf dev generate-schema . > values.schema.json
```

**Compute a SHA-256 for a File or URL**

```console
$ zarf dev sha256sum https://example.com/<file>
```

**Show the Fully Rendered Definition**

```console
$ zarf dev inspect definition .
```

**Render Manifests Before Building**

```console
$ zarf dev inspect manifests .
```

**Show Chart Values Files Before Building**

```console
$ zarf dev inspect values-files .
```

**Show Why an Image Is Needed**

```console
$ zarf dev find-images . --why <image>
```

**Add Missing Images to the Definition**

Warning: Rewrites zarf.yaml; comments and blank lines may change.

```console
$ zarf dev find-images . --update
```

#### Build and Inspect Packages

**Build a Package**

```console
$ zarf package create . --confirm
```

**Lint a Package Definition**

```console
$ zarf dev lint .
```

**List Images a Definition References**

```console
$ zarf dev find-images .
```

**Inspect a Package's Definition**

```console
$ zarf package inspect definition zarf-package-<name>-<arch>-<version>.tar.zst
```

**List Images in a Package**

```console
$ zarf package inspect images zarf-package-<name>-<arch>-<version>.tar.zst
```

**Verify a Package Signature**

```console
$ zarf package verify zarf-package-<name>-<arch>-<version>.tar.zst --key ./cosign.pub
```

#### Build Options

**Build for arm64**

```console
$ zarf package create . -a arm64 --confirm
```

**Split a Package Into 500 MB Parts**

```console
$ zarf package create . -m 500 --confirm
```

**Build Without SBOMs**

```console
$ zarf package create . --skip-sbom --confirm
```

**Build a Differential Package**

```console
$ zarf package create . --differential ./zarf-package-<name>-<arch>-<old-version>.tar.zst --confirm
```

**Write the Package to a Directory**

```console
$ zarf package create . -o ./build --confirm
```

**Build Straight to a Registry**

```console
$ zarf package create . -o oci://registry.example.test/<project> --confirm
```

**Write SBOMs to a Directory**

```console
$ zarf package create . --sbom-out ./sbom --confirm
```

**Build One Flavor**

```console
$ zarf package create . --flavor <flavor> --confirm
```

**Pull Images Through a Mirror**

```console
$ zarf package create . --registry-override docker.io=registry.example.test/dockerio --confirm
```

**Fill v1alpha1 Templates at Build Time**

```console
$ zarf package create . --set VERSION=1.0.0 --confirm
```

**Build With Debug Logging**

```console
$ zarf package create . --log-level debug --confirm
```

**Build With Cache and Temp on Another Disk**

```console
$ zarf package create . --cache /mnt/<large-disk>/zarf-cache --tmpdir /mnt/<large-disk>/tmp --confirm
```

**Clear the Build Cache**

```console
$ zarf tools clear-cache
```

**Build and Deploy to a Test Cluster**

```console
$ zarf dev deploy .
```

**Build and Deploy With a Test Value**

```console
$ zarf dev deploy . --set-values site.message="Test build"
```

#### Inspect Packages in Depth

**Render a Package's Manifests**

```console
$ zarf package inspect manifests zarf-package-<name>-<arch>-<version>.tar.zst
```

**Render Manifests for One Component With Values**

```console
$ zarf package inspect manifests <package.tar.zst> --components core --values site-values.yaml
```

**Extract a Package's SBOMs**

```console
$ zarf package inspect sbom zarf-package-<name>-<arch>-<version>.tar.zst --output ./sbom
```

**Extract One Component's SBOMs**

```console
$ zarf package inspect sbom <package.tar.zst> --keys core --output ./sbom
```

**Print a Package Digest**

```console
$ zarf package inspect digest <package.tar.zst>
```

**Show a Package's Values Files**

```console
$ zarf package inspect values-files <package.tar.zst>
```

**Extract a Package's Documentation**

```console
$ zarf package inspect documentation <package.tar.zst> --output ./docs
```

**Read the Init Package Migration Guide**

```console
$ zarf package inspect documentation zarf-init-<arch>-v<new-version>.tar.zst --keys=migration
```

**List Images of a Deployed Package**

```console
$ zarf package inspect images <name>
```

**Show a Deployed Package's Definition**

```console
$ zarf package inspect definition <name>
```

**Unpack a Package Tarball**

```console
$ zarf tools archiver decompress <package.tar.zst> ./unpacked --unarchive-all
```

#### Deploy and Manage

**Deploy a Package**

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst --confirm
```

**List Deployed Packages**

```console
$ zarf package list
```

**Show One Deployed Package**

```console
$ zarf package list <name>
```

**List Deployed Packages as JSON**

```console
$ zarf package list -o json
```

**List Connect Shortcuts**

```console
$ zarf connect list
```

**Tunnel to the Internal Registry**

```console
$ zarf connect registry
```

**Print Generated Credentials**

```console
$ zarf tools get-creds
```

**Remove a Deployed Package**

Warning: Uninstalls the package's deployed components and deletes their workloads.

```console
$ zarf package remove <name> --confirm
```

**Remove Selected Components**

Warning: Uninstalls the named components and deletes their workloads.

```console
$ zarf package remove <name> --components <component> --confirm
```

**Remove a Package by Its Tarball**

Warning: Uninstalls the package's deployed components and deletes their workloads.

```console
$ zarf package remove <package.tar.zst> --confirm
```

**Remove Zarf from the Cluster**

Warning: Removes Zarf, its registry and its agent from the cluster.

```console
$ zarf destroy --confirm
```

**Remove Zarf and Everything It Installed**

Warning: Also uninstalls every chart Zarf deployed outside the zarf namespace, your applications included.

```console
$ zarf destroy --remove-components --confirm
```

#### Deploy Options

**Deploy Chosen Optional Components**

```console
$ zarf package deploy <package.tar.zst> --components "debug-tools" --confirm
```

**Deploy With a Values File**

```console
$ zarf package deploy <package.tar.zst> --values site-values.yaml --confirm
```

**Set One Value at Deploy Time**

```console
$ zarf package deploy <package.tar.zst> --set-values site.message="Maintenance tonight" --confirm
```

**Deploy With More Time and Retries**

```console
$ zarf package deploy <package.tar.zst> --timeout 30m --retries 5 --confirm
```

**Adopt Existing Resources on Deploy**

```console
$ zarf package deploy <package.tar.zst> --take-ownership --confirm
```

**Take Back Conflicting Fields**

```console
$ zarf package deploy <package.tar.zst> --force-conflicts --confirm
```

**Deploy Into Another Namespace**

```console
$ zarf package deploy <package.tar.zst> --namespace <namespace> --confirm
```

**Deploy Without Pushing Images**

```console
$ zarf package deploy <package.tar.zst> --connected --confirm
```

**Deploy a Split Package**

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst.part000 --confirm
```

**Deploy From an HTTPS URL**

```console
$ zarf package deploy https://packages.example.test/<package.tar.zst> --shasum <sha256> --confirm
```

**Deploy From an OCI Registry**

```console
$ zarf package deploy oci://registry.example.test/<project>/<name>:<version> --confirm
```

**Deploy With Debug Logging**

```console
$ ZARF_LOG_LEVEL=debug zarf package deploy <package.tar.zst> --confirm
```

#### Publish and Pull

**Publish a Package to a Registry**

```console
$ zarf package publish zarf-package-<name>-<arch>-<version>.tar.zst oci://registry.example.test/<project>
```

**Publish Under a Custom Tag**

```console
$ zarf package publish zarf-package-<name>-<arch>-<version>.tar.zst oci://registry.example.test/<project> --tag <tag>
```

**Copy a Package Between Registries**

```console
$ zarf package publish oci://registry.example.test/<project>/<name>:<version> oci://release.example.test/<project>
```

**Pull a Package From a Registry**

```console
$ zarf package pull oci://registry.example.test/<project>/<name>:<version>
```

**Pull a Package for arm64**

```console
$ zarf package pull oci://registry.example.test/<project>/<name>:<version> -a arm64
```

**Pull a Package Into a Directory**

```console
$ zarf package pull oci://registry.example.test/<project>/<name>:<version> -o /mnt/<transfer-media>
```

**Compute a Remote Package Checksum**

```console
$ zarf dev sha256sum https://packages.example.test/<package.tar.zst>
```

**Pull a Package From an HTTPS URL**

```console
$ zarf package pull https://packages.example.test/<package.tar.zst> --shasum <sha256>
```

**Initialize From the Published Init Package**

```console
$ zarf init oci://ghcr.io/zarf-dev/packages/v1beta1/init:v1.1.0 --confirm
```

#### Sign and Verify

**Generate a Signing Key Pair**

```console
$ zarf tools gen-key
```

**Sign at Build Time**

```console
$ zarf package create . --signing-key ./cosign.key --signing-key-pass <password> --confirm
```

**Sign a Built Package**

```console
$ zarf package sign zarf-package-<name>-<arch>-<version>.tar.zst --signing-key ./cosign.key
```

**Sign With an AWS KMS Key**

```console
$ zarf package sign zarf-package-<name>-<arch>-<version>.tar.zst --signing-key awskms://alias/<key-alias>
```

**Sign a Package in a Registry**

```console
$ zarf package sign oci://registry.example.test/<project>/<name>:<version> --signing-key ./cosign.key --output ./signed
```

**Re-Sign After a Key Rotation**

Warning: Replaces the package's existing signature.

```console
$ zarf package sign <package.tar.zst> --signing-key ./new-cosign.key --overwrite
```

**Verify a Package in a Registry**

```console
$ zarf package verify oci://registry.example.test/<project>/<name>:<version> --key ./cosign.pub
```

**Check an Unsigned Package's Checksums**

```console
$ zarf package verify <package.tar.zst>
```

**Deploy Only if the Signature Is Valid**

```console
$ zarf package deploy <package.tar.zst> --key ./cosign.pub --verify=always --confirm
```

**Sign Keylessly at Build Time**

```console
$ zarf package create . --keyless --confirm
```

**Verify a Keyless Signature**

```console
$ zarf package verify <package.tar.zst> --certificate-identity <identity> --certificate-oidc-issuer <issuer>
```

**Write a Sigstore Trust Root File**

```console
$ zarf tools trusted-root create --with-default-services --out trusted_root.json
```

**Verify Against a Trust Root File**

```console
$ zarf package verify <package.tar.zst> --certificate-identity <identity> --certificate-oidc-issuer <issuer> --trusted-root trusted_root.json
```

**Deploy Without Signature Checks**

Warning: Turns off signature verification; use only on a test cluster.

```console
$ zarf package deploy <package.tar.zst> --verify=never --confirm
```

#### Registry and Images

**List Repositories in the Zarf Registry**

```console
$ zarf tools registry catalog
```

**List Tags in the Zarf Registry**

```console
$ zarf tools registry ls 127.0.0.1:31999/stefanprodan/podinfo
```

**Print an Image Digest**

```console
$ zarf tools registry digest 127.0.0.1:31999/stefanprodan/podinfo:<tag>
```

**Print an Image Manifest**

```console
$ zarf tools registry manifest 127.0.0.1:31999/stefanprodan/podinfo:<tag>
```

**Save an Image to a Tarball**

```console
$ zarf tools registry pull 127.0.0.1:31999/stefanprodan/podinfo:<tag> podinfo.tar
```

**Push an Image Tarball**

```console
$ zarf tools registry push podinfo.tar registry.example.test/stefanprodan/podinfo:6.4.0
```

**Copy an Image Between Registries**

```console
$ zarf tools registry copy ghcr.io/stefanprodan/podinfo:6.4.0 registry.example.test/stefanprodan/podinfo:6.4.0
```

**Copy Every Tag of a Repository**

```console
$ zarf tools registry copy --all-tags ghcr.io/stefanprodan/podinfo registry.example.test/stefanprodan/podinfo
```

**List Repositories in Another Registry**

```console
$ zarf tools registry catalog registry.example.test
```

**Log In to a Registry From Standard Input**

```console
$ cat <password-file> | zarf tools registry login registry.example.test --username <user> --password-stdin
```

**Log Out of a Registry**

```console
$ zarf tools registry logout registry.example.test
```

**Delete an Image by Digest**

Warning: Removes the image; pods that need it fail to pull until you redeploy.

```console
$ zarf tools registry delete 127.0.0.1:31999/stefanprodan/podinfo@sha256:<digest>
```

**Prune Unreferenced Images**

Warning: Deletes every image no deployed package references.

```console
$ zarf tools registry prune --confirm
```

**Mirror a Package Into Your Registry**

```console
$ zarf package mirror-resources <package.tar.zst> --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

**Mirror Only Images**

```console
$ zarf package mirror-resources <package.tar.zst> --images --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

**Mirror Only Git Repositories**

```console
$ zarf package mirror-resources <package.tar.zst> --repos --git-url https://git.example.test --git-push-username <user> --git-push-password <password> --confirm
```

**Mirror One Component**

```console
$ zarf package mirror-resources <package.tar.zst> --components core --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

**Mirror Images Without Tag Checksums**

```console
$ zarf package mirror-resources <package.tar.zst> --images --no-img-checksum --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

#### Credentials and Certificates

**Print the Registry Push Credential**

```console
$ zarf tools get-creds registry
```

**Print the Read-Only Registry Credential**

```console
$ zarf tools get-creds registry-readonly
```

**Print the Git Server Credential**

```console
$ zarf tools get-creds git
```

**Print All Credentials as JSON**

```console
$ zarf tools get-creds -o json
```

**Rotate Registry Credentials**

Warning: Invalidates the old registry password for every client outside Zarf.

```console
$ zarf tools update-creds registry --confirm
```

**Rotate Git Server Credentials**

Warning: Invalidates the old Git password for every client outside Zarf.

```console
$ zarf tools update-creds git --confirm
```

**Rotate the Agent Certificate**

```console
$ zarf tools update-creds agent --confirm
```

**Record New External Registry Credentials**

```console
$ zarf tools update-creds registry --registry-push-username <user> --registry-push-password <password> --confirm
```

#### Connect and Wait

**Tunnel to the Git Server**

```console
$ zarf connect git
```

**Tunnel to a Package Shortcut**

```console
$ zarf connect <connect-name>
```

**Tunnel on a Fixed Local Port**

```console
$ zarf connect <connect-name> --local-port 8080
```

**Open a Shortcut in the Browser**

```console
$ zarf connect <connect-name> --open
```

**Find Connect Shortcut Labels**

```console
$ zarf tools kubectl get services -A -l zarf.dev/connect-name
```

**Tunnel to Any Service**

```console
$ zarf connect resource --name <service> --namespace <namespace> --remote-port 8080
```

**Tunnel to One Pod**

```console
$ zarf connect resource --name <pod> --type=pod --namespace <namespace> --remote-port 8080 --local-port 9090
```

**Wait for a Deployment**

```console
$ zarf tools wait-for resource deployment <name> -n <namespace>
```

**Wait for Pods by Label**

```console
$ zarf tools wait-for resource pod app=podinfo -n <namespace>
```

**Wait for a Pod to Be Ready**

```console
$ zarf tools wait-for resource pod <pod> ready -n <namespace>
```

**Wait for a CRD to Exist**

```console
$ zarf tools wait-for resource crd <crd-name>
```

**Wait for a Service to Be Deleted**

```console
$ zarf tools wait-for resource svc <service> delete -n <namespace>
```

**Wait With a Longer Timeout**

```console
$ zarf tools wait-for resource deployment <name> -n <namespace> --timeout 10m
```

**Wait for an HTTP 200**

```console
$ zarf tools wait-for network http localhost:8080 200
```

**Wait for a TCP Port**

```console
$ zarf tools wait-for network tcp localhost:8080
```

#### Troubleshoot the Agent and Registry

**List Pods in the Zarf Namespace**

```console
$ zarf tools kubectl get pods -n zarf
```

**Find the Injector Pod**

```console
$ zarf tools kubectl get pods -n zarf -l app=zarf-injector
```

**List the Injector Payload ConfigMaps**

```console
$ zarf tools kubectl get configmaps -n zarf -l zarf-injector=payload
```

**Show the Registry Service and NodePort**

```console
$ zarf tools kubectl get services -n zarf
```

**Check the Registry Volume**

```console
$ zarf tools kubectl get pvc -n zarf
```

**List All Admission Webhooks**

```console
$ zarf tools kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
```

**Read the Agent Webhook Registration**

```console
$ zarf tools kubectl get mutatingwebhookconfiguration zarf -o yaml
```

**Read the Agent Log**

```console
$ zarf tools kubectl logs -n zarf deployment/agent-hook --tail=50
```

**Show Agent Labels on Every Namespace**

```console
$ zarf tools kubectl get namespaces -L zarf.dev/agent
```

**Show One Namespace's Labels**

```console
$ zarf tools kubectl get namespace <namespace> --show-labels
```

**Print Pod Images in a Namespace**

```console
$ zarf tools kubectl get pods -n <namespace> -o jsonpath='{.items[*].spec.containers[*].image}'
```

**Print a Pod's Annotations**

```console
$ zarf tools kubectl get pod <pod> -n <namespace> -o jsonpath='{.metadata.annotations}'
```

**Find Pods That Cannot Pull**

```console
$ zarf tools kubectl get pods -A | grep -E 'ImagePullBackOff|ErrImagePull'
```

**Let the Agent Rewrite a Namespace**

```console
$ zarf tools kubectl label namespace <namespace> zarf.dev/agent=mutate --overwrite
```

**Exclude a Namespace From the Agent**

```console
$ zarf tools kubectl label namespace <namespace> zarf.dev/agent=ignore --overwrite
```

**Recreate Pods After a Label Change**

```console
$ zarf tools kubectl rollout restart deployment/<name> -n <namespace>
```

**List Deployed Package Records**

```console
$ zarf tools kubectl get secrets -n zarf -l package-deploy-info
```

**Read Recent Events in a Namespace**

```console
$ zarf tools kubectl get events -n <namespace> --sort-by=.lastTimestamp
```

**Print Node Architectures**

```console
$ zarf tools kubectl get nodes -o jsonpath='{.items[*].status.nodeInfo.architecture}'
```

**Watch the Zarf Namespace in K9s**

```console
$ zarf tools monitor -n zarf
```

**Rewrite Git URLs in a File**

Warning: Overwrites the file after you confirm the diff.

```console
$ zarf dev patch-git https://git.example.test <file>
```

#### Bundled Tools

**Run kubectl Through Zarf**

```console
$ zarf tools kubectl get pods -A
```

**List Helm Releases**

```console
$ zarf tools helm list -A
```

**Show a Release's History**

```console
$ zarf tools helm history <release> -n <namespace>
```

**List Component Names With yq**

```console
$ zarf tools yq '.components[].name' zarf.yaml
```

**Pretty-Print a Pod's Containers**

```console
$ zarf tools kubectl get pod <pod> -n <namespace> -o json | zarf tools yq -P '.spec.containers'
```

**Convert JSON to YAML**

```console
$ zarf tools yq -oy '.' <file>.json
```

**Set a Field in Place With yq**

Warning: Edits the file in place with no backup.

```console
$ zarf tools yq -i '.metadata.version = "1.0.1"' zarf.yaml
```

**Generate an SBOM for an Image**

```console
$ zarf tools sbom scan registry:ghcr.io/stefanprodan/podinfo:6.4.0 -o spdx-json=podinfo.spdx.json
```

**Compress a Directory**

```console
$ zarf tools archiver compress ./site-docs site-docs.tar.zst
```

#### Configuration

**Write a Blank Config File**

```console
$ zarf dev generate-config
```

**Write a YAML Config File**

```console
$ zarf dev generate-config zarf-config.yaml
```

**Point Zarf at a Config File**

```console
$ export ZARF_CONFIG=./site-config.yaml
```

**Build for arm64 Through the Environment**

```console
$ ZARF_ARCHITECTURE=arm64 zarf package create . --confirm
```

### Pulumi

The full [Pulumi manual](/docs/pulumi/) explains each of these.

#### Install and Projects

**Confirm the CLI Version**

```console
$ pulumi version
```

**Create a New Project from a Template**

```console
$ pulumi new aws-typescript
```

**Create a New Stack**

```console
$ pulumi stack init prod
```

**List Stacks**

```console
$ pulumi stack ls
```

**Switch the Active Stack**

```console
$ pulumi stack select dev
```

#### Configuration

**Set a Configuration Value**

```console
$ pulumi config set aws:region us-east-1
```

**Set a Secret Configuration Value**

```console
$ pulumi config set --secret dbPassword
```

**Read Stack Outputs**

```console
$ pulumi stack output
```

#### Deploy and Manage

**Preview a Change**

```console
$ pulumi preview
```

**Apply a Change**

```console
$ pulumi up
```

**Apply Without Confirmation**

Warning: Applies infrastructure changes without a manual confirmation step.

```console
$ pulumi up --yes
```

**Refresh State from Real Infrastructure**

```console
$ pulumi refresh
```

**Import an Existing Resource**

```console
$ pulumi import aws:s3/bucket:Bucket logs example-logs
```

**Cancel a Stuck Update**

```console
$ pulumi cancel
```

**Destroy Stack Resources**

Warning: Destroys every resource the stack manages, with a confirmation prompt.

```console
$ pulumi destroy
```

### Crossplane

The full [Crossplane manual](/docs/crossplane/) explains each of these.

#### Install and Status

**Check the CLI Version**

```console
$ crossplane version --client
```

**Check Crossplane Is Running**

```console
$ kubectl get pods -n crossplane-system
```

**List Installed Providers**

```console
$ kubectl get providers
```

**List Installed Functions**

```console
$ kubectl get functions
```

**List Compositions**

```console
$ kubectl get compositions
```

#### Resources and Compositions

**Read a Resource's Conditions**

```console
$ kubectl describe <managed-resource-kind> <name> -n <namespace>
```

**Trace a Composite Resource's Status**

```console
$ crossplane resource trace <xr-kind>.<group> <name> -n <namespace>
```

**Render a Composition Locally**

```console
$ crossplane composition render <xr.yaml> <composition.yaml> <functions.yaml>
```

#### Upgrade and Troubleshooting

**Upgrade the Chart**

```console
$ helm upgrade crossplane crossplane-stable/crossplane --version <new-version> --namespace crossplane-system -f values.yaml
```

**Read a Provider's Package Revision**

```console
$ kubectl describe providerrevisions -l pkg.crossplane.io/package=<provider-name>
```

**Read the Core Container's Log**

```console
$ kubectl logs -n crossplane-system deployment/crossplane -c crossplane
```

**Read a Provider Pod's Logs**

```console
$ kubectl logs -n crossplane-system -l pkg.crossplane.io/provider=<provider-name>
```

### Cluster API

The full [Cluster API manual](/docs/cluster_api/) explains each of these.

#### Install and Providers

**Check the CLI Version**

```console
$ clusterctl version
```

**List Installed Providers**

```console
$ kubectl get providers -A --kubeconfig ./mgmt.kubeconfig
```

#### Cluster Status

**List Nodes in a Workload Cluster**

```console
$ kubectl get nodes --kubeconfig ./<cluster-name>.kubeconfig
```

**Describe a Cluster's Status**

```console
$ clusterctl describe cluster <cluster-name> --kubeconfig ./mgmt.kubeconfig
```

**List Control Plane and Worker Status**

```console
$ kubectl get kubeadmcontrolplane,machinedeployment,machines --kubeconfig ./mgmt.kubeconfig
```

**Watch Machines**

```console
$ kubectl get machines --watch --kubeconfig ./mgmt.kubeconfig
```

**Show All Conditions for a Cluster**

```console
$ clusterctl describe cluster <cluster-name> --show-conditions all --kubeconfig ./mgmt.kubeconfig
```

#### Upgrade, Move and Delete

**Check Available Upgrades**

```console
$ clusterctl upgrade plan --kubeconfig ./mgmt.kubeconfig
```

**Upgrade Cluster API and Providers**

```console
$ clusterctl upgrade apply --contract v1beta2 --wait-providers --kubeconfig ./mgmt.kubeconfig
```

**Preview Moving the Management Cluster**

```console
$ clusterctl move --to-kubeconfig ./target.kubeconfig --namespace default --dry-run --kubeconfig ./mgmt.kubeconfig
```

**Delete a Cluster**

Warning: Destroys the cluster's machines and every workload and volume on them.

```console
$ kubectl delete cluster <cluster-name> --kubeconfig ./mgmt.kubeconfig
```

**Read the Core Controller's Log**

```console
$ kubectl logs -n capi-system deployment/capi-controller-manager --kubeconfig ./mgmt.kubeconfig
```

### UDS

The full [UDS manual](/docs/uds/) explains each of these.

#### Install and Set Up the Shell

**Load Zsh Completion for This Session**

```console
$ source <(uds completion zsh)
```

**Install Zsh Completion for New Shells**

```console
$ uds completion zsh > "${fpath[1]}/_uds"
```

**Alias the Embedded kubectl**

```console
$ alias k='uds zarf tools kubectl'
```

**Show the Deploy Flags**

```console
$ uds deploy --help
```

#### Build and Inspect Bundles

**Check the CLI Version**

```console
$ uds version
```

**Build a Bundle**

```console
$ uds create . --confirm
```

**List a Bundle's Variables**

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --list-variables
```

**Print a Bundle With Pinned Digests**

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst
```

**List Images From a Bundle Definition**

```console
$ uds inspect uds-bundle.yaml --list-images
```

**List Variables of a Published Bundle**

```console
$ uds inspect oci://registry.example.test/bundles/podinfo-app:0.1.0 --list-variables
```

**Write Bundle SBOMs to a Tarball**

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --sbom
```

**Extract Bundle SBOMs to a Folder**

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --sbom --extract
```

#### Deploy and Distribute

**Deploy a Bundle**

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst
```

**List Deployed Bundles**

```console
$ uds list
```

**Remove a Deployed Bundle**

Warning: Uninstalls every package the bundle deployed and deletes their workloads.

```console
$ uds remove uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm
```

**Publish a Bundle to a Registry**

```console
$ uds publish uds-bundle-podinfo-app-amd64-0.1.0.tar.zst oci://registry.example.test/bundles
```

**Pull a Published Bundle**

```console
$ uds pull oci://registry.example.test/bundles/platform:0.2.0 -o ./transfer
```

**Build and Publish in One Step**

```console
$ uds create . -o oci://registry.example.test/bundles --confirm
```

**Deploy a Published Bundle**

```console
$ uds deploy oci://registry.example.test/bundles/podinfo-app:0.1.0 --confirm
```

**Deploy Only Named Packages**

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --packages init,core --confirm
```

**Resume a Failed Deploy**

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --resume --confirm
```

**Raise the Deploy Retry Count**

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --retries 5 --confirm
```

**Take Back Fields Changed by Hand**

Warning: Overwrites manual edits to the fields Helm takes ownership of.

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --force-conflicts --confirm
```

**Deploy With One Site's Config**

```console
$ UDS_CONFIG=./site-a/uds-config.yaml uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --confirm
```

**Remove One Package From a Bundle**

Warning: Uninstalls the named package and deletes its workloads.

```console
$ uds remove uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --packages podinfo --confirm
```

#### CLI Options and Logging

**Deploy With Debug Logging**

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm --log-level debug
```

**Deploy Without Spinners or Color**

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm --no-progress --no-color
```

**Build With a Workspace Cache and Temp Dir**

```console
$ uds create . --confirm --output ./build --uds-cache ./cache --tmpdir ./tmp --no-log-file
```

**Pull With More Parallel Layers**

```console
$ uds pull oci://registry.example.test/bundles/platform:0.2.0 -o ./transfer --oci-concurrency 6
```

#### Dev Deploy

**Build and Deploy a Bundle Directory**

```console
$ uds dev deploy .
```

**Rebuild Local Packages and Deploy**

```console
$ uds dev deploy . --force-create
```

**Dev Deploy Another Package Version**

```console
$ uds dev deploy . --ref podinfo=<tag>
```

**Dev Deploy a Package Flavor**

```console
$ uds dev deploy . --flavor upstream
```

#### Tasks and Policy Monitoring

**List Available Tasks**

```console
$ uds run --list
```

**Run a Task**

```console
$ uds run build
```

**Read the Log of the Last Operation**

```console
$ uds logs
```

**Stream Policy Engine Events**

```console
$ uds monitor pepr
```

**Show Denied Admission Events**

```console
$ uds monitor pepr denied
```

**List Tasks Including Included Files**

```console
$ uds run --list-all
```

**List Tasks as a Markdown Table**

```console
$ uds run --list=md
```

**Run an Included Task**

```console
$ uds run <include>:<task>
```

**Run a Task From Another File**

```console
$ uds run --file tasks/release.yaml publish
```

**Set a Task Variable**

```console
$ uds run build --set PACKAGE_VERSION=0.2.0
```

**Dry Run a Task**

```console
$ uds run deploy --dry-run
```

**Pass an Input to a Task**

```console
$ uds run <task> --with <input>=<value>
```

#### Operator and Policy Streams

**List the Pepr Controller Pods**

```console
$ uds zarf tools kubectl get pods -n pepr-system
```

**Stream All Admission Decisions**

```console
$ uds monitor pepr policies
```

**Stream Allowed Admissions**

```console
$ uds monitor pepr allowed
```

**Stream Denials and Operator Errors**

```console
$ uds monitor pepr failed
```

**Follow Operator Reconciles**

```console
$ uds monitor pepr operator --follow
```

**Follow Every Event With Timestamps**

```console
$ uds monitor pepr --follow --timestamps
```

**Print Raw JSON Events**

```console
$ uds monitor pepr --json
```

**Show Recent Denials in One Namespace**

```console
$ uds monitor pepr denied -n podinfo --since 1h
```

**Show Recent Mutations**

```console
$ uds monitor pepr mutated --since 15m
```

**Read the Operator Controller Log**

```console
$ uds zarf tools kubectl logs -n pepr-system -l app=pepr-uds-core-watcher --tail=50
```

**List Admission Webhooks**

```console
$ uds zarf tools kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
```

**Show Webhook Failure Policies**

```console
$ uds zarf tools kubectl get validatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy
```

#### Zarf Packages and Registry

**Show the Embedded Zarf Version**

```console
$ uds zarf version
```

**List Deployed Zarf Packages**

```console
$ uds zarf package list
```

**List Images in a Zarf Package**

```console
$ uds zarf package inspect images oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2
```

**Write a Zarf Package SBOM**

```console
$ uds zarf package inspect sbom oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2 --output ./sbom
```

**Render a Zarf Package's Manifests**

```console
$ uds zarf package inspect manifests oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2
```

**Check a Zarf Package Schema**

```console
$ uds zarf package inspect definition oci://registry.example.test/apps/my-app:1.2.0
```

**Remove a Zarf Package**

Warning: Uninstalls the package components and deletes their workloads.

```console
$ uds zarf package remove podinfo --confirm
```

**Check the In-Cluster Registry Pods**

```console
$ uds zarf tools kubectl get pods -n zarf
```

**Show a Pod's Real Images**

```console
$ uds zarf tools kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.containers[*].image}'
```

**Show Namespace Labels**

```console
$ uds zarf tools kubectl get namespace <namespace> --show-labels
```

**List In-Cluster Registry Repositories**

```console
$ uds zarf tools registry catalog
```

**Read an Image Digest in the Registry**

```console
$ uds zarf tools registry digest 127.0.0.1:31999/stefanprodan/podinfo:6.6.2
```

**List Tags of a Repository**

```console
$ uds zarf tools registry ls registry.example.test/stefanprodan/podinfo
```

**Show Zarf Registry Credentials**

```console
$ uds zarf tools get-creds registry
```

**Log In to a Registry**

```console
$ printf '%s' "$REGISTRY_TOKEN" | uds zarf tools registry login registry.example.test --username <username> --password-stdin
```

**Clear the Zarf Cache**

Warning: Deletes the cached images and Git repositories; the next build downloads them again.

```console
$ uds zarf tools clear-cache
```

#### Helm, Waits and Dashboards

**List Helm Releases**

```console
$ uds zarf tools helm list -A
```

**Show Release Values**

```console
$ uds zarf tools helm get values <release> -n <namespace>
```

**Show Release History**

```console
$ uds zarf tools helm history <release> -n <namespace>
```

**Wait for a Deployment**

```console
$ uds zarf tools wait-for resource deployment podinfo -n podinfo
```

**Wait for a Package to Be Ready**

```console
$ uds zarf tools wait-for resource package podinfo '{.status.phase}'=Ready -n podinfo --timeout 10m
```

**Open the k9s Dashboard**

```console
$ uds zarf tools monitor
```

**Open k9s Read Only in All Namespaces**

```console
$ uds zarf tools monitor -A --readonly
```

**List Package Names in a Bundle File**

```console
$ uds zarf tools yq '.packages[].name' uds-bundle.yaml
```

**Scan an Image for an SBOM**

```console
$ uds zarf tools sbom scan registry:ghcr.io/stefanprodan/podinfo:6.6.2
```

#### Packages and Generated Objects

**List Packages by Short Name**

```console
$ uds zarf tools kubectl get pkg -A
```

**Wait for All Packages to Be Ready**

```console
$ uds zarf tools kubectl wait --for=jsonpath='{.status.phase}'=Ready packages --all -A --timeout=10m
```

**Show a Package Spec as YAML**

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.spec}' | uds zarf tools yq -P
```

**Show a Package's Traffic Rules**

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.spec.network.allow}' | uds zarf tools yq -P
```

**Show a Package's Status**

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.status}' | uds zarf tools yq -P
```

**Describe a Package**

```console
$ uds zarf tools kubectl describe package podinfo -n podinfo
```

**List Generated Routing and Policies**

```console
$ uds zarf tools kubectl get virtualservice,authorizationpolicy,networkpolicy -n podinfo
```

**Show Network Policy Owners**

```console
$ uds zarf tools kubectl get networkpolicy -n podinfo -o custom-columns=POLICY:.metadata.name,OWNER_KIND:.metadata.ownerReferences[*].kind,OWNER:.metadata.ownerReferences[*].name
```

**Select a Package's Network Policies**

```console
$ uds zarf tools kubectl get networkpolicy -n podinfo -l uds/package=podinfo
```

**List mTLS Policies**

```console
$ uds zarf tools kubectl get peerauthentication -A
```

**List Generated Monitors**

```console
$ uds zarf tools kubectl get podmonitor,servicemonitor -n podinfo
```

**Read an SSO Client ID Safely**

```console
$ uds zarf tools kubectl get secret sso-client-uds-core-podinfo -n podinfo -o go-template='{{index .data "clientId" | base64decode}} {{index .data "redirectUris" | base64decode}}{{"\n"}}'
```

**List SSO Secret Keys Without Values**

```console
$ uds zarf tools kubectl get secret sso-client-uds-core-podinfo -n podinfo -o go-template='{{range $k, $v := .data}}{{$k}}{{"\n"}}{{end}}'
```

#### Connections, Gateways and Platform Logs

**Test a Connection From a Pod**

```console
$ uds zarf tools kubectl exec -n podinfo deploy/podinfo -- wget -T 3 -qO- http://backend.backend.svc.cluster.local:8080
```

**Show Pod and Service Labels**

```console
$ uds zarf tools kubectl get pods,svc -n podinfo --show-labels
```

**Read the Tenant Gateway Address**

```console
$ gateway_ip=$(uds zarf tools kubectl get service tenant-ingressgateway -n istio-tenant-gateway -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
```

**Request an App Through the Gateway**

```console
$ curl --fail --silent --show-error --max-time 15 --resolve "podinfo.example.com:443:$gateway_ip" --cacert root.pem https://podinfo.example.com/
```

**List Tenant Gateway Pods**

```console
$ uds zarf tools kubectl get pods -n istio-tenant-gateway
```

**Read the Tenant Gateway Log**

```console
$ uds zarf tools kubectl logs -n istio-tenant-gateway -l app=tenant-ingressgateway --tail=50
```

**List Keycloak Pods**

```console
$ uds zarf tools kubectl get pods -n keycloak
```

**Read the Keycloak Log**

```console
$ uds zarf tools kubectl logs -n keycloak -l app.kubernetes.io/name=keycloak --tail=50
```

**Read the Authservice Log**

```console
$ uds zarf tools kubectl logs -n authservice -l app.kubernetes.io/name=authservice --tail=50
```

**List Pods Oldest First**

```console
$ uds zarf tools kubectl get pods -A --sort-by=.metadata.creationTimestamp
```

**Restart a Deployment**

Warning: Replaces the pods and interrupts sessions they hold.

```console
$ uds zarf tools kubectl rollout restart deployment/podinfo -n podinfo
```

**Wait for a Rollout**

```console
$ uds zarf tools kubectl rollout status deployment/podinfo -n podinfo --timeout=120s
```

#### Exemptions and Cluster Config

**List Exemptions in Every Namespace**

```console
$ uds zarf tools kubectl get exemptions -A
```

**Read One Exemption**

```console
$ uds zarf tools kubectl get exemption node-agent -n uds-policy-exemptions -o yaml
```

**Show the Cluster Domains**

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.expose}{"\n"}'
```

**Show the Cluster Name and Tags**

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.attributes}{"\n"}'
```

**Show the CA Bundle Settings**

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.caBundle}{"\n"}'
```

**Patch the Cluster Name and Tags**

Warning: Changes the live cluster settings until the next Core deploy overwrites them.

```console
$ uds zarf tools kubectl patch clusterconfig uds-cluster-config --type=merge -p '{"spec":{"attributes":{"clusterName":"edge-01","tags":["edge","staging"]}}}'
```

#### Cluster Capacity, Network and DNS Checks

**List Storage Classes**

```console
$ uds zarf tools kubectl get storageclass
```

**Show Node CPU and Memory**

```console
$ uds zarf tools kubectl get nodes -o custom-columns=NAME:.metadata.name,CPU:.status.capacity.cpu,MEMORY:.status.capacity.memory
```

**List LoadBalancer Services**

```console
$ uds zarf tools kubectl get svc -A --field-selector spec.type=LoadBalancer
```

**List Ingress Classes**

```console
$ uds zarf tools kubectl get ingressclass
```

**Resolve the Tenant Wildcard**

```console
$ dig +short test.example.com
```

**Resolve the Admin Wildcard**

```console
$ dig +short test.admin.example.com
```

**Show the Tenant Gateway Service**

```console
$ uds zarf tools kubectl get svc -n istio-tenant-gateway tenant-ingressgateway
```

#### Gateway Certificate Checks

**Build a Full Certificate Chain**

Warning: Overwrites tenant-fullchain.pem if it exists.

```console
$ cat tenant.pem intermediate.pem root.pem > tenant-fullchain.pem
```

**Count Certificates in a Chain**

```console
$ grep -c 'BEGIN CERTIFICATE' tenant-fullchain.pem
```

**Verify a Chain and Host Name**

```console
$ openssl verify -CAfile root.pem -untrusted tenant-fullchain.pem -verify_hostname podinfo.example.com <(openssl x509 -in tenant-fullchain.pem)
```

**Check a Key Matches Its Certificate**

```console
$ diff <(openssl x509 -in tenant.pem -pubkey -noout) <(openssl pkey -in tenant.key -pubout) && echo "tenant key matches"
```

**Show Certificate Names and Expiry**

```console
$ openssl x509 -in tenant.pem -noout -subject -issuer -ext subjectAltName -enddate
```

**Base64 Encode a Chain on One Line**

Warning: Overwrites tenant-fullchain.b64 if it exists.

```console
$ base64 < tenant-fullchain.pem | tr -d '\n' > tenant-fullchain.b64
```

#### Node Kernel and Time Checks

**Print the Kernel Version**

```console
$ uname -r
```

**Check br_netfilter Is Loaded**

```console
$ awk '$1 == "br_netfilter" {print $1}' /proc/modules
```

**Check br_netfilter Is Built In**

```console
$ grep -E '/br_netfilter\.ko(\.(xz|zst|gz))?$' /lib/modules/"$(uname -r)"/modules.builtin
```

**Check BTF Is Exposed**

```console
$ ls -l /sys/kernel/btf/vmlinux
```

**Check BPF Ring Buffer Support**

```console
$ sudo bpftool feature probe | grep -i ringbuf
```

**Read File and inotify Limits**

```console
$ sysctl fs.inotify.max_user_watches fs.inotify.max_user_instances fs.nr_open fs.file-max
```

**Check the Clock Is Synchronized**

```console
$ timedatectl show --property=NTPSynchronized --value
```

**Find the Running Time Service**

```console
$ systemctl is-active chronyd chrony systemd-timesyncd
```

**List chrony Time Sources**

```console
$ chronyc -n sources -v
```

**Show chrony Offset**

```console
$ chronyc tracking
```

**Show the timesyncd Server**

```console
$ timedatectl show-timesync --property=ServerName --property=ServerAddress
```

#### Metrics, Database and Cluster Identity

**Check a Service Account Can Read Metrics**

```console
$ uds zarf tools kubectl auth can-i get /metrics --as=system:serviceaccount:<namespace>:<serviceaccount>
```

**Read Metrics as a Service Account**

```console
$ uds zarf tools kubectl get --raw=/metrics --as=system:serviceaccount:<namespace>:<serviceaccount> | grep -m 1 '^apiserver_request_total'
```

**Test a PostgreSQL Login Over Verified TLS**

```console
$ PGPASSFILE=./keycloak.pgpass PGSSLMODE=verify-full PGSSLROOTCERT=./db-ca.pem psql -X -w -h db.example.test -U keycloak -d keycloak -c 'SELECT current_user;'
```

**Print the Cluster UID**

```console
$ uds zarf tools kubectl get namespace kube-system -o jsonpath='{.metadata.uid}{"\n"}'
```

## Identity and Access

### Keycloak

The full [Keycloak manual](/docs/keycloak/) explains each of these.

#### Status and Admin Session

**Check Readiness**

```console
$ curl -s http://127.0.0.1:9000/health/ready
```

**Check Liveness**

```console
$ curl -s http://127.0.0.1:9000/health/live
```

**Print the Effective Configuration**

```console
$ bin/kc.sh show-config
```

**Start an Authenticated Admin Session**

```console
$ kcadm.sh config credentials --server https://auth.example.org --realm master --user admin
```

**List Realms**

```console
$ kcadm.sh get realms --fields realm,enabled
```

#### Clients and Users

**Find a User by Username**

```console
$ kcadm.sh get users -r <realm> -q username=<username>
```

**Find a Client by Client ID**

```console
$ kcadm.sh get clients -r <realm> -q clientId=<client-id> --fields id,clientId
```

**Read a Client Secret**

```console
$ kcadm.sh get clients/$CID/client-secret -r <realm>
```

**Set a User's Temporary Password**

```console
$ kcadm.sh set-password -r <realm> --username <username> --new-password '<password>' --temporary
```

**Disable a User Account**

```console
$ kcadm.sh update users/<user-id> -r <realm> -s enabled=false
```

**Grant a Realm Role to a User**

```console
$ kcadm.sh add-roles -r <realm> --uusername <username> --rolename <role>
```

**Log Out a User's Sessions Everywhere**

```console
$ kcadm.sh create users/<user-id>/logout -r <realm>
```

#### Audit and Realm Lifecycle

**Read Recent Audit Events**

```console
$ kcadm.sh get events -r <realm> --offset 0 --limit 100
```

**Export a Realm**

```console
$ bin/kc.sh export --dir /tmp/export --realm <realm>
```

**Delete a User**

Warning: Permanently removes the account and its credentials.

```console
$ kcadm.sh delete users/<user-id> -r <realm>
```

### Ory

The full [Ory manual](/docs/ory/) explains each of these.

#### Install and Status

**Print the Kratos Version**

```console
$ kratos version
```

**Print the Hydra Version**

```console
$ hydra version
```

**Check Kratos Readiness**

```console
$ curl -s http://127.0.0.1:4434/health/ready
```

#### Sessions, OAuth2 and Permissions

**Check Who a Session Belongs to**

```console
$ curl --fail --silent --show-error --cookie <cookie-jar> https://identity.example.org/sessions/whoami
```

**Inspect Hydra's OIDC Discovery Document**

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/openid-configuration
```

**Inspect Published Signing Keys**

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/jwks.json
```

**Register a Machine Client**

```console
$ hydra create oauth2-client --endpoint http://127.0.0.1:4445 --name <name> --grant-type client_credentials --scope <scope>
```

**Request a Client Credentials Token**

```console
$ hydra perform client-credentials --endpoint http://127.0.0.1:4444 --scope <scope>
```

**Read an OAuth2 Client's Registration**

```console
$ hydra get oauth2-client <client-id> --endpoint http://127.0.0.1:4445
```

**Check a Permission with Keto**

```console
$ keto check User:<subject> <relation> Document:<object> --read-remote 127.0.0.1:4466 --insecure-disable-transport-security
```

#### Migrations

**Show Pending Kratos Migrations**

```console
$ kratos migrate sql status -e
```

**Apply Kratos Migrations**

```console
$ kratos migrate sql up -e --yes
```

**Read the Migration Container's Log**

```console
$ docker compose logs kratos-migrate
```

### `oauth2-proxy`

The full [oauth2-proxy manual](/docs/oauth2_proxy/) explains each of these.

#### Setup and Health Checks

**Generate a Cookie Secret**

```console
$ openssl rand -base64 32 | tr -- '+/' '-_'
```

**Check the Proxy Answers**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4180/ping
```

**Check That Login Redirects**

```console
$ curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://app.example.org/
```

**Check the Pod Is Running**

```console
$ kubectl get pods -n app -l app.kubernetes.io/instance=app-proxy
```

#### Sessions and Troubleshooting

**Check the Gateway Verdict for a Session**

```console
$ curl -s -b '_oauth2_proxy=<cookie-value>' -o /dev/null -w '%{http_code}\n' https://app.example.org/oauth2/auth
```

**Read What a Session Holds**

```console
$ curl -s -b '_oauth2_proxy=<cookie-value>' https://app.example.org/oauth2/userinfo
```

**Read Recent Authentication Outcomes**

```console
$ docker logs --since 10m app-proxy 2>&1 | grep -E 'AuthSuccess|AuthFailure|Warning|ERROR'
```

**Read Authentication Outcomes on Kubernetes**

```console
$ kubectl logs -n app -l app.kubernetes.io/instance=app-proxy --since=10m --tail=-1 | grep -E 'AuthSuccess|AuthFailure|Warning|ERROR'
```

**Check the Restart Count**

```console
$ docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' app-proxy
```

**Read Pod Events After a Crash**

```console
$ kubectl describe pods -n app -l app.kubernetes.io/instance=app-proxy
```

### SPIRE

The full [SPIRE manual](/docs/spire/) explains each of these.

#### Health and Status

**Check Server Health**

```console
$ spire-server healthcheck
```

**Check Agent Health**

```console
$ sudo /opt/spire/bin/spire-agent healthcheck
```

**Print a Server Status Summary**

```console
$ spire-server debug getinfo
```

**Show the Current CA Authorities**

```console
$ spire-server localauthority x509 show
```

#### Entries and SVIDs

**List Attested Agents**

```console
$ sudo /opt/spire/bin/spire-server agent list
```

**Create a Workload Registration Entry**

```console
$ spire-server entry create -parentID spiffe://example.org/node/host01 -spiffeID spiffe://example.org/host01/api -selector unix:user:api
```

**Show Entries for a SPIFFE ID**

```console
$ spire-server entry show -spiffeID spiffe://example.org/ns/payments/sa/api
```

**Delete a Registration Entry**

```console
$ spire-server entry delete -entryID <entry-id>
```

**Fetch an X509-SVID**

```console
$ spire-agent api fetch x509 -write /tmp/svid
```

**Generate a Join Token**

```console
$ spire-server token generate -spiffeID spiffe://example.org/node/edge07 -ttl 3600
```

#### Federation and Agent Lifecycle

**List Federated Bundles**

```console
$ spire-server bundle list
```

**Evict a Decommissioned Agent**

```console
$ spire-server agent evict -spiffeID spiffe://example.org/spire/agent/join_token/<token>
```

**Ban a Compromised Agent**

```console
$ spire-server agent ban -spiffeID spiffe://example.org/spire/agent/k8s_psat/prod-east/<node-uid>
```

**List Federation Relationships**

```console
$ spire-server federation list
```

### `cert-manager`

The full [cert-manager manual](/docs/cert_manager/) explains each of these.

#### Install and Status

**Check the API Is Ready**

```console
$ cmctl check api --wait=2m
```

**Check cert-manager Pods**

```console
$ kubectl get pods -n cert-manager
```

#### Certificates and Issuers

**List Certificate Requests**

```console
$ kubectl get certificaterequest -n <namespace>
```

**Show a Certificate's Status**

```console
$ cmctl status certificate <name> -n <namespace>
```

**Read a Request's Conditions**

```console
$ kubectl describe certificaterequest <request-name> -n <namespace>
```

**Check an Issuer's Status**

```console
$ kubectl describe issuer <issuer-name> -n <namespace>
```

**Read a Challenge's Reason**

```console
$ kubectl describe challenge <challenge-name> -n <namespace>
```

**Read a Certificate's Details**

```console
$ openssl x509 -in <cert.pem> -noout -subject -issuer -dates -ext subjectAltName
```

**Verify a Certificate Against a CA**

```console
$ openssl verify -CAfile <ca.pem> -purpose sslserver -verify_hostname <hostname> <cert.pem>
```

#### Renewal and Upgrade

**Force a Certificate Renewal**

```console
$ cmctl renew <name> -n <namespace>
```

**Upgrade cert-manager**

```console
$ helm upgrade cert-manager oci://quay.io/jetstack/charts/cert-manager --version <new-version> --namespace cert-manager --reset-then-reuse-values
```

### TLS and Certificates

The full [TLS and Certificates manual](/docs/tls_certificates/) explains each of these.

#### Inspect a Certificate

**Dump a Certificate in Human-Readable Form**

```console
$ openssl x509 -in <cert.pem> -noout -text
```

**Print Key Fields of a Certificate**

```console
$ openssl x509 -in <cert.pem> -noout -subject -issuer -dates -ext subjectAltName
```

**Print a Certificate's Fingerprint**

```console
$ openssl x509 -in <cert.pem> -noout -fingerprint -sha256
```

**Print a Certificate's Serial Number**

```console
$ openssl x509 -in <cert.pem> -noout -serial
```

**Hash a Certificate's Public Key**

```console
$ openssl x509 -in <cert.pem> -noout -pubkey | openssl sha256
```

#### Keys and CSRs

**Generate an ECDSA Key**

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out <key.pem>
```

**Create a CSR with SANs**

```console
$ openssl req -new -key <key.pem> -out <csr.pem> -subj "/CN=portal.example.test" -addext "subjectAltName=DNS:portal.example.test,IP:192.0.2.10"
```

**Read a CSR Back**

```console
$ openssl req -in <csr.pem> -noout -text
```

**Hash a Private Key's Public Key**

```console
$ openssl pkey -in <key.pem> -pubout | openssl sha256
```

#### Verify Chains and Trust

**Verify a Certificate Against a CA**

```console
$ openssl verify -CAfile <ca.pem> <cert.pem>
```

**Verify a Certificate with an Intermediate**

```console
$ openssl verify -CAfile <ca.pem> -untrusted <intermediate.pem> <cert.pem>
```

**Verify Against the System Trust Store**

```console
$ openssl verify <cert.pem>
```

**Print the Default Trust Store Directory**

```console
$ openssl version -d
```

**Rebuild the System Trust Store on Debian or Ubuntu**

```console
$ sudo update-ca-certificates
```

#### Live Server Checks

**Show the Full Chain a Server Sends**

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null
```

**Probe a Live Server's Handshake**

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null
```

**Check a Live Endpoint's Expiry**

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null 2>/dev/null | openssl x509 -noout -enddate
```

**Force a Hostname and SNI with curl**

```console
$ curl -v --resolve portal.example.test:443:192.0.2.10 https://portal.example.test/
```

#### Expiry and Format Conversion

**Print a Certificate's Expiry Date**

```console
$ openssl x509 -in <cert.pem> -noout -enddate
```

**Check if a Certificate Expires Soon**

```console
$ openssl x509 -in <cert.pem> -noout -checkend 1209600
```

**Convert PEM to DER**

```console
$ openssl x509 -in <cert.pem> -outform DER -out <cert.der>
```

**Export a PKCS#12 Bundle**

```console
$ openssl pkcs12 -export -in <cert.pem> -inkey <key.pem> -certfile <chain.pem> -name portal -out <bundle.p12>
```

**Extract a Leaf Certificate from a PKCS#12 Bundle**

```console
$ openssl pkcs12 -in <bundle.p12> -clcerts -nokeys -out <cert.pem>
```

### mTLS and X.509

The full [mTLS and X.509 manual](/docs/mtls_x509/) explains each of these.

#### Verify Chains and Call APIs

**Verify a Server Certificate's Chain, Purpose and Name**

```console
$ openssl verify -x509_strict -CAfile <ca.pem> -untrusted <intermediate.pem> -purpose sslserver -verify_hostname api.example.internal <server.pem>
```

**Verify a Client Certificate's Chain and Purpose**

```console
$ openssl verify -x509_strict -CAfile <ca.pem> -untrusted <intermediate.pem> -purpose sslclient <client.pem>
```

**Call an API with a Client Certificate**

```console
$ curl --fail --show-error --cacert <ca.pem> --cert <client-chain.pem> --key <client.key> https://api.example.internal/
```

**Assemble a Server's Certificate Chain**

```console
$ cat <server.pem> <intermediate.pem> > <server-chain.pem>
```

**List Certificates in a Chain File**

```console
$ openssl crl2pkcs7 -nocrl -certfile <server-chain.pem> | openssl pkcs7 -print_certs -noout
```

#### step-ca Issuance

**Request a Certificate from step-ca**

```console
$ step ca certificate api.example.internal <server.pem> <server.key>
```

**Inspect a Certificate step-ca Issued**

```console
$ step certificate inspect <server.pem> --short
```

**Run Certificate Renewal as a Daemon**

```console
$ step ca renew --daemon --exec "nginx -s reload" <server.pem> <server.key>
```

#### Certificate Details and SPIFFE

**Read a Certificate's Purpose**

```console
$ openssl x509 -in <client.pem> -noout -ext extendedKeyUsage
```

**Read a Certificate's Validity Window**

```console
$ openssl x509 -in <client.pem> -noout -startdate -enddate
```

**Read a Certificate's Issuer and Expiry**

```console
$ openssl x509 -in <client.pem> -noout -issuer -enddate
```

**Fetch an SVID from the Workload API**

```console
$ spire-agent api fetch x509 -socketPath /run/spire/sockets/agent.sock
```

### Secrets

The full [Secrets manual](/docs/secrets/) explains each of these.

#### Inspect and Decrypt Secrets

**Scan a Repository's Git History for Secrets**

```console
$ gitleaks git -v .
```

**Decode a Kubernetes Secret**

```console
$ kubectl get secret <name> -n <namespace> -o jsonpath='{.data.password}' | base64 -d
```

**Fetch the Sealing Public Certificate**

```console
$ kubeseal --fetch-cert > pub-cert.pem
```

**Print One Decrypted Value with SOPS**

```console
$ sops decrypt --extract '["stringData"]["password"]' <file>
```

**Read a KV Secret**

```console
$ bao kv get -mount=secret <path>
```

#### SOPS and age Files

**Create an age Identity**

```console
$ age-keygen -o keys.txt
```

**Print an Identity's Recipient**

```console
$ age-keygen -y keys.txt
```

**Encrypt a File in Place With SOPS**

```console
$ sops encrypt -i clusters/prod/db-credentials.yaml
```

**Edit an Encrypted File**

```console
$ sops edit clusters/prod/db-credentials.yaml
```

**Encrypt a Dotenv File to a Recipient**

```console
$ sops encrypt --age <recipient> app.env > app.enc.env
```

**Run a Script With Decrypted Variables**

```console
$ sops exec-env app.enc.env './deploy.sh'
```

**Hand a Program the Decrypted File**

```console
$ sops exec-file app.enc.env '<command> {}'
```

**Check Whether a File Is Encrypted**

```console
$ sops filestatus app.enc.env
```

**Update a File's Recipients**

```console
$ sops updatekeys clusters/prod/db-credentials.yaml
```

**Rotate a File's Data Key**

```console
$ sops rotate -i clusters/prod/db-credentials.yaml
```

**Encrypt a File With age**

Warning: Overwrites the output file if it exists.

```console
$ age -r <recipient> -o backup.tar.gz.age backup.tar.gz
```

**Encrypt to Several Recipients**

Warning: Overwrites the output file if it exists.

```console
$ age -R recipients.txt -o backup.tar.gz.age backup.tar.gz
```

**Archive and Encrypt a Directory**

```console
$ tar czf - <directory> | age -r <recipient> > <directory>.tar.gz.age
```

**Decrypt a File With age**

Warning: Overwrites the output file if it exists.

```console
$ age -d -i keys.txt -o backup.tar.gz backup.tar.gz.age
```

**Decrypt and Unpack an Archive**

```console
$ age -d -i keys.txt <directory>.tar.gz.age | tar xzf -
```

**Encrypt With a Passphrase**

```console
$ age -p -o notes.txt.age notes.txt
```

**Encrypt to an SSH Public Key**

```console
$ age -R ~/.ssh/id_ed25519.pub -o notes.txt.age notes.txt
```

**Decrypt With an SSH Private Key**

```console
$ age -d -i ~/.ssh/id_ed25519 notes.txt.age
```

#### OpenBao Operations

**Check OpenBao's Seal Status**

```console
$ bao status
```

**Take a Raft Snapshot Backup**

```console
$ bao operator raft snapshot save bao-$(date +%F).snap
```

**Restart a Workload After a Secret Change**

```console
$ kubectl rollout restart deployment/<name> -n <namespace>
```

#### 1Password CLI

**Check the 1Password CLI Version**

```console
$ op --version
```

**Sign In to 1Password**

```console
$ op signin
```

**List Configured Accounts**

```console
$ op account list
```

**Check the Signed-In Account**

```console
$ op whoami
```

**List Your Vaults**

```console
$ op vault list
```

**List the Items in a Vault**

```console
$ op item list --vault <vault>
```

**List Item Titles by Tag**

```console
$ op item list --vault <vault> --tags <tag> --format json | jq -r '.[].title'
```

**List an Item's Field Names Only**

```console
$ op item get <item> --vault <vault> --format json | jq -r '.fields[].label'
```

**Read One Secret**

```console
$ op read 'op://<vault>/<item>/<field>'
```

**Log In to a Registry From the Vault**

```console
$ op read 'op://<vault>/<item>/<field>' | docker login registry.example.test -u <user> --password-stdin
```

**Fingerprint a Secret Without Printing It**

```console
$ op read -n 'op://<vault>/<item>/<field>' | shasum -a 256 | cut -c1-8
```

**Run a Command With References Resolved**

```console
$ op run --env-file=.env.refs -- ./deploy.sh
```

**Render a Config File From a Template**

```console
$ op inject -i config.yml.tpl -o config.yml
```

#### direnv

**Hook direnv Into zsh**

```console
$ echo 'eval "$(direnv hook zsh)"' >> ~/.zshrc
```

**Approve a Project's .envrc**

```console
$ direnv allow
```

**Reload the Project Environment**

```console
$ direnv reload
```

**Show direnv Status**

```console
$ direnv status
```

**Withdraw Approval of an .envrc**

```console
$ direnv deny
```

**Run a Command With a Project's Environment**

```console
$ direnv exec . ./deploy.sh
```

**Run Terraform With Project Secrets Resolved**

```console
$ direnv exec . op run -- terraform plan
```

**Check a Variable Is Set Without Printing It**

```console
$ direnv exec . sh -c 'echo "${#API_TOKEN}"'
```

#### aws-vault

**Store AWS Keys in the Keychain**

```console
$ aws-vault add <profile>
```

**List Profiles and Sessions**

```console
$ aws-vault list
```

**Prove Which AWS Identity a Profile Uses**

```console
$ aws-vault exec <profile> -- aws sts get-caller-identity
```

**Run Terraform With Temporary AWS Credentials**

```console
$ aws-vault exec <profile> -- terraform plan
```

**List the AWS Variables aws-vault Sets**

```console
$ aws-vault exec <profile> -- env | grep '^AWS_' | cut -d= -f1
```

**Run With the Stored Keys and No Session**

Warning: Hands the command long-lived keys that do not expire; use only when session credentials fail.

```console
$ aws-vault exec <profile> --no-session -- <command>
```

**Open the AWS Console as a Profile**

```console
$ aws-vault login <profile>
```

### Cryptography

The full [Cryptography manual](/docs/cryptography/) explains each of these.

#### Keys and Random Data

**Check the Installed OpenSSL Version**

```console
$ openssl version
```

**Generate Secure Random Bytes**

```console
$ openssl rand -hex 32
```

**Generate an Ed25519 Key**

```console
$ openssl genpkey -algorithm ed25519 -out <key.pem>
```

**Extract a Public Key**

```console
$ openssl pkey -in <key.pem> -pubout -out <pub.pem>
```

#### Sign, Verify and Encrypt

**Sign a File with a Private Key**

```console
$ openssl pkeyutl -sign -inkey <key.pem> -rawin -in <file> -out <file.sig>
```

**Verify a Signature with a Public Key**

```console
$ openssl pkeyutl -verify -pubin -inkey <pub.pem> -rawin -in <file> -sigfile <file.sig>
```

**Encrypt a File with age**

```console
$ age -R <recipient.pub> -o <file.age> <file>
```

**Decrypt a File with age**

```console
$ age -d -i <identity.key> <file.age>
```

## The Other Volumes

- [Volume 1: Clusters, Containers and Networks](/docs/command_bible_volume_1/): Start Here; Orchestration and Management; Runtime; Networking.
- [Volume 3: Security, Delivery and Cloud](/docs/command_bible_volume_3/): Policy and Scanning; App Definition and Delivery; Cloud Providers.
- [Volume 4: Data, Messaging and Observability](/docs/command_bible_volume_4/): Data and Storage; Streaming and Messaging; Observability and Analysis.
- [Volume 5: Languages, the Shell and Practice](/docs/command_bible_volume_5/): Languages and Scripting; Linux and the Shell; Engineering Practice; AI and Agents.
