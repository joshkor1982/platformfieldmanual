---
title: "Node and VM Hardening Field Manual"
description: "Harden a fleet of Kubernetes nodes and virtual machines: build signed golden images, choose a node OS, automate CIS and STIG baselines, check kubelets with kube-bench, coordinate reboots, and protect disks, boot and metadata."
sidebar:
  label: "Node and VM Hardening"
  order: 74
---

Download the [Node and VM Hardening PDF](/field-manuals/node_hardening.pdf) for offline use, the [EPUB](/field-manuals/epub/node_hardening.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#node-and-vm-hardening-field-manual).

## About This Manual

This manual applies a security baseline across Kubernetes nodes and virtual machines, then detects drift and coordinates safe updates. Hardening one host (accounts, SSH, firewall, SELinux, auditd and the rest) belongs to the [Linux Hardening Field Manual](/docs/linux_hardening/); read it first, because this manual assumes those controls and shows how to apply them at scale. You also need the [Ansible Field Manual](/docs/ansible/) for remediation roles, and a disposable lab cluster for the examples. The common entry points are [Build Golden Images With Packer](#build-golden-images-with-packer), [Detect Drift on a Schedule](#detect-drift-on-a-schedule) and [Patch the Fleet and Coordinate Reboots](#patch-the-fleet-and-coordinate-reboots).

Every version, flag, default and command was checked against official documentation, release pages and source on 2026-12-12. Versions: **Packer 1.16.3** (released 2026-11-25) with the QEMU plugin 1.1.8 and Ansible plugin 1.1.6, **kube-bench 0.17.0**, **kured 1.23.0** with Helm chart 6.1.0, **ComplianceAsCode 0.1.83**, **OpenSCAP 1.4.6**, the Ansible Lockdown **UBUNTU24-CIS 1.9.0** role, **Clevis 25**, **Tang 16**, **fapolicyd 2.0.2**, **Kubernetes v1.37**, and **RKE2** and **k3s v1.37.3**. Node operating systems: **RHEL 9.9 and 10.3**, **Ubuntu 24.04 and 26.04 LTS**, **Debian 13.8**, **Talos Linux 1.14.8**, **Flatcar** Stable 4757.2.4 and LTS 4081.3.12, and **Bottlerocket 1.71.0**. kured is a CNCF Sandbox project and Flatcar a CNCF Incubating project; kube-bench and Packer are not CNCF projects. The `$` is the shell prompt; do not type it.

## Purpose and Scope

Hardening one host is a checklist you run by hand. Hardening a fleet is a system that keeps hundreds of hosts at one known state without anyone logging in. The controls are the same; four things change.

**Baselines.** A baseline is the written list of settings every node of a role must have. It usually starts from a CIS Benchmark (a configuration guide published by the Center for Internet Security) or a STIG (Security Technical Implementation Guide, the configuration standard published by DISA, the US Defense Information Systems Agency), plus your documented exceptions. In a fleet the baseline lives in code, because code is the only thing that applies it the same way on node 1 and node 400.

**Drift.** Drift is the gap that opens between the baseline and a running node: a setting changed during an incident, a package that rewrote a file, a node built before the baseline changed. A fleet drifts by default, so you need a scheduled check that finds drift and a way to remove it.

**Scale.** A ten-minute manual step becomes two working weeks across 500 hosts. Anything manual gets automated or stops happening.

**Nodes nobody can touch.** Edge nodes, nodes in a locked cage and nodes on a disconnected network have no person nearby to type a disk passphrase or read a console. They must boot, decrypt, patch and report on their own. The [Edge Hardware Field Manual](/docs/edge_hardware/) covers the devices themselves.

A concrete example: a cluster has 40 workers. During an incident an engineer sets `PermitRootLogin yes` in worker 17's SSH server configuration to debug a login problem, and forgets to revert it. A one-host checklist never catches this, because nobody reruns it on worker 17. In a fleet model, the nightly OS baseline scan flags worker 17 as the only node that allows root login, and the fix is not to log in and edit it back: you drain worker 17 and replace it with a fresh node from the current image, which cannot carry the change. The figure shows that loop.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/node_hardening-light.svg" alt="The fleet hardening loop. 1: the baseline, a CIS or STIG profile with a tailoring file of documented exceptions, lives in git. 2: Packer builds a node image with the baseline baked in. 3: the pipeline signs the image with cosign, and every node boots from that signed version. A node then drifts when someone changes it by hand, such as SSH root login turned back on. 4: a nightly OpenSCAP scan from a systemd timer fails on that node and raises an alert. 5: you drain and delete the drifted node. 6: a fresh node from the current image takes its place, so it cannot carry the change. A change that should last goes back into the code, never onto a node by hand." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/node_hardening-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Notice that no arrow returns from the drifted node to the fleet: a node that fails the nightly scan is drained and replaced from the signed image, never repaired by hand.</figcaption>
</figure>

The manual builds that model in order: pick an operating system, bake the baseline into a versioned image, enforce and measure it at runtime, harden the kubelet, run the in-cluster checks, patch and reboot without outages, protect the disk and boot chain, restrict what may execute, and close the VM-specific gaps.

## Pick a Base Operating System for Nodes

The operating system decides how much there is to harden and how you change it, so choose it first. Node operating systems fall into two families.

A **general-purpose distribution** (RHEL, Ubuntu, Debian) has a package manager, a shell, SSH and every tool you know. You harden it by removing and configuring, and the baseline tooling in this manual targets it directly. You keep full flexibility and take on the whole attack surface.

An **immutable node OS** (Talos Linux, Flatcar, Bottlerocket) ships the system as a signed, read-only image you replace as a unit. There is little to configure and almost nothing to drift. You give up the package manager, usually the shell, and often the CIS and STIG content auditors expect.

### General-Purpose Distributions

**RHEL** has a ten-year life cycle per major release (about five years of Full Support, then about five of Maintenance Support), extendable on eligible minor releases. RHEL 9.9 and 10.3 shipped on 2026-11-11. It includes SELinux enforcing, fapolicyd, Clevis, and the `scap-security-guide` package, which holds CIS and DISA STIG profiles as SCAP content (Security Content Automation Protocol: a standard, machine-readable format for security checks). That makes RHEL the easiest base for a fleet that must prove STIG compliance.

**Ubuntu LTS** gets five years of standard security maintenance: to May 2029 for 24.04 and May 2031 for 26.04. Ubuntu Pro extends coverage to ten years across the whole archive and adds Kernel Livepatch (kernel fixes without a reboot), FIPS 140 modules (cryptography validated under the US government standard, which the [Compliance Field Manual](/docs/compliance/#fips-140-validated-cryptography) explains) and the Ubuntu Security Guide (USG) for CIS and DISA STIG; the Legacy add-on reaches fifteen years. Pro is free for personal use on up to five machines.

**Debian** gives each stable release about three years of full support and two of Long Term Support. Debian 13 is at 13.8 (2026-11-21), and Debian 12 LTS ends 2028-06-30. CIS publishes Debian benchmarks, but there is no vendor compliance tooling.

### Immutable Node Operating Systems

**Talos Linux** exists only to run Kubernetes. It has no shell, no SSH and no passwords; you manage it through a declarative API with `talosctl`. It runs from a signed SquashFS image that is never modified, while writable storage holds machine and Kubernetes state, including etcd on control-plane nodes and kubelet and containerd data under `/var`. An immutable OS image does not make all node data disposable: back up persistent data and follow the Talos reset and recovery procedures. It supports Secure Boot through a Unified Kernel Image (UKI: one signed file holding the kernel, initramfs and command line) and encrypts its state partitions with TPM-sealed or network-held keys. You give up anything outside Kubernetes on the node and every host tool that assumes a shell, including the node checks of kube-bench (the CIS Kubernetes Benchmark scanner that [Deploy Node Hardening Checks](#deploy-node-hardening-checks) sets up).

**Flatcar Container Linux** is a minimal container host and the successor to CoreOS Container Linux. `/usr` is read-only and verified with dm-verity (a kernel feature that checks every block against a signed hash tree). There are two `/usr` partitions: updates land on the inactive one and a reboot swaps them, so a bad update rolls back by booting the other side. You configure it at first boot with Ignition, a provisioning tool that runs once in early boot and writes disks, files and users from a JSON configuration. You add software as systemd system extensions, images that overlay extra files onto the read-only `/usr`. It runs Docker and containerd, with or without Kubernetes.

**Bottlerocket** is an AWS-sponsored container OS. Its root filesystem is read-only and verified with dm-verity, SELinux is always enforcing, and non-developer builds ship no shell, no SSH server and no interpreters. Settings change through an API, usually as TOML in user data, and debugging access goes through a control container (enabled by default) and an admin container. Supported variants target Amazon EKS, Amazon ECS and VMware; bare metal Kubernetes variants are no longer supported.

[Choosing a Node OS](#choosing-a-node-os) near the end compares what each locks down and what it costs.

## Build Golden Images With Packer

With an OS chosen, stop configuring nodes after they boot and build them hardened. A **golden image** is a versioned machine image (a QCOW2 disk in QEMU's image format, an AMI or Amazon Machine Image, a VMware template) that already carries the baseline, so every node starts identical. Building an image is a build, not a deploy: it runs in a pipeline, produces an artifact and touches no cluster.

Packer builds images from a template written in HCL (HashiCorp Configuration Language). It boots a temporary VM from a base image, connects over SSH, runs provisioners (shell, Ansible), shuts the VM down and saves the disk. Plugins target each platform: `qemu` for local disks built with QEMU and KVM (the hypervisor in the Linux kernel), `amazon-ebs` for AMIs, others for vSphere and the clouds. The [Terraform Field Manual](/docs/terraform/) covers HCL itself. Immutable systems skip this step: Talos, Flatcar and Bottlerocket images come signed from the vendor and take declarative configuration at boot.

### Write the Template

The example builds an Ubuntu 24.04 node image: it patches a dated cloud image, applies CIS Level 1 Server with the Ansible Lockdown role, cleans per-instance state, and writes a checksum and manifest. Next to the template sit a cloud-init seed (`seed/user-data`, plus a `seed/meta-data` holding only an `instance-id`) that creates a temporary build user, and the Ansible files. To run it you need a Linux build host with `/dev/kvm`, Packer, QEMU, Ansible, and `xorriso` or `mkisofs`, which Packer uses to turn the seed files into a disk the guest reads at boot.

Generate the throwaway key pair the build logs in with, and put the public half in the seed:

```console
$ ssh-keygen -t ed25519 -N '' -f build_key -C packer-build
```

The seed puts the `packer` user in an `ssh-users` group, which matters once the baseline restricts SSH to that group. Write `seed/user-data`:

```yaml
#cloud-config
groups:
  - ssh-users
users:
  - name: packer
    groups: [ssh-users]
    sudo: "ALL=(ALL) NOPASSWD:ALL"
    shell: /bin/bash
    lock_passwd: true
    ssh_authorized_keys:
      - ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleBuildKeyOnlyReplaceMe packer-build
```

Write `node-image.pkr.hcl`:

```hcl
packer {
  required_version = ">= 1.16.0"
  required_plugins {
    qemu = {
      source  = "github.com/hashicorp/qemu"
      version = "~> 1.1.8"
    }
    ansible = {
      source  = "github.com/hashicorp/ansible"
      version = "~> 1.1.6"
    }
  }
}

variable "base_release" {
  type        = string
  description = "Dated Ubuntu cloud image release to build from."
  default     = "release-20261017"
}

variable "image_version" {
  type        = string
  description = "Version stamped on the output image, for example 2026.12.1."
}

variable "ssh_private_key_file" {
  type        = string
  description = "Private key that matches the public key in seed/user-data."
  default     = "build_key"
}

locals {
  base_url = "https://cloud-images.ubuntu.com/releases/noble/${var.base_release}"
  name     = "node-ubuntu2404-cis-${var.image_version}"
}

source "qemu" "node" {
  iso_url              = "${local.base_url}/ubuntu-24.04-server-cloudimg-amd64.img"
  iso_checksum         = "file:${local.base_url}/SHA256SUMS"
  disk_image           = true
  format               = "qcow2"
  disk_size            = "20G"
  disk_compression     = true
  accelerator          = "kvm"
  headless             = true
  memory               = 4096
  cpus                 = 2
  cd_files             = ["./seed/user-data", "./seed/meta-data"]
  cd_label             = "cidata"
  ssh_username         = "packer"
  ssh_private_key_file = var.ssh_private_key_file
  ssh_timeout          = "15m"
  shutdown_command     = "sudo sh -c 'userdel --force --remove packer; shutdown -P now'"
  output_directory     = "output/${local.name}"
  vm_name              = "${local.name}.qcow2"
}

build {
  name    = "node-image"
  sources = ["source.qemu.node"]

  provisioner "shell" {
    inline = [
      "cloud-init status --wait",
      "sudo apt-get update",
      "sudo DEBIAN_FRONTEND=noninteractive apt-get -y full-upgrade",
    ]
  }

  provisioner "ansible" {
    playbook_file    = "./ansible/harden.yml"
    galaxy_file      = "./ansible/requirements.yml"
    user             = "packer"
    extra_arguments  = ["--tags", "level1-server"]
    ansible_env_vars = ["ANSIBLE_HOST_KEY_CHECKING=False"]
  }

  provisioner "shell" {
    inline = [
      "echo '${var.image_version}' | sudo tee /etc/node-image-version",
      "sudo rm -f /etc/ssh/ssh_host_*",
      "sudo cloud-init clean --logs --seed --machine-id",
    ]
  }

  post-processor "manifest" {
    output     = "output/${local.name}/manifest.json"
    strip_path = true
  }

  post-processor "checksum" {
    checksum_types = ["sha256"]
    output         = "output/${local.name}/${local.name}.{{.ChecksumType}}"
  }
}
```

The choices that matter:

- `base_release` pins a dated cloud image, and `iso_checksum = "file:..."` verifies it against the published `SHA256SUMS`. The moving `release` directory gives you a different base every week and no way to rebuild an old image.
- `image_version` has no default, so every build is stamped. The value lands in `/etc/node-image-version`, which is how a fleet report finds nodes on an old image.
- The last shell step removes what must be unique per node. `cloud-init clean --machine-id` sets `/etc/machine-id` to `uninitialized` so each clone generates its own, and deleting the SSH host keys makes each node generate new ones.
- The `shutdown_command` deletes the build user in the same command that powers off, because the build is logged in as that user until the end.

### Bake the Baseline In

The Ansible provisioner applies CIS Level 1 Server during the build. CIS sorts its settings into levels: Level 1 holds settings that rarely break a working system, and Level 2 adds stricter settings for high-security systems that can reduce function. "Server" and "Workstation" name the profile for each kind of machine. Pin the role in `ansible/requirements.yml`:

```yaml
---
roles:
  - name: UBUNTU24-CIS
    src: https://github.com/ansible-lockdown/UBUNTU24-CIS.git
    scm: git
    version: "1.9.0"

collections:
  - name: community.general
  - name: community.crypto
  - name: ansible.posix
```

A baseline written for a general server breaks a Kubernetes node in specific places, so the playbook records each exception as a variable instead of editing the role. Write `ansible/harden.yml`:

```yaml
---
- name: Harden the node image to CIS Level 1 Server
  hosts: all
  become: true
  vars:
    # Level 1 only; the --tags argument in the Packer template matches this.
    ubtu24cis_level_2: false
    # Kubernetes nodes route pod traffic, so keep IP forwarding on.
    ubtu24cis_is_router: true
    # The node firewall is managed per role, not by the image baseline.
    ubtu24cis_firewall_package: "none"
    # Only members of this group may log in over SSH. The build user is a member.
    ubtu24cis_sshd_allow_groups: "ssh-users"
  roles:
    - role: UBUNTU24-CIS
```

`ubtu24cis_is_router: true` skips rule 3.3.1, which sets `net.ipv4.ip_forward=0`; a node that cannot forward cannot route pod traffic. `ubtu24cis_firewall_package: "none"` skips the section that installs UFW with default deny, because node firewall rules depend on the role and on the CNI plugin (Container Network Interface: the component that connects pods to the network), as the [Linux Hardening Field Manual](/docs/linux_hardening/) shows. Each exception is a commented line in version control, which is the record an assessor asks for.

### Validate and Build

Download the plugins the template names:

```console
$ packer init .
```

Check formatting; a non-zero exit means `packer fmt` would change the files:

```console
$ packer fmt -check .
```

Validate the template without building:

```console
$ packer validate -var image_version=2026.12.1 .
The configuration is valid.
```

Build the image on a Linux host with KVM and Ansible; it takes tens of minutes:

```console
$ packer build -var image_version=2026.12.1 .
```

The output directory holds the QCOW2 disk, its `.sha256` file and `manifest.json`. On RHEL, `oscap xccdf generate fix --fix-type blueprint` or `--fix-type kickstart` turns a ComplianceAsCode profile into an image builder blueprint or kickstart file, a second route to baking the baseline in. For AMIs, the `amazon-ebs` builder's `imds_support = "v2.0"` marks the image IMDSv2-only (version 2 of the AWS Instance Metadata Service, which requires a session token), which [Protect Instance Metadata](#protect-instance-metadata) explains.

If the build stops at `Waiting for SSH to become available...`, see [Packer Times Out Waiting for SSH](#packer-times-out-waiting-for-ssh).

### Sign the Image and Record Provenance

A checksum proves the file did not change, not who built it. Sign the image so provisioning can refuse anything your pipeline did not produce; the [Cosign and Sigstore Field Manual](/docs/cosign/) covers keys, keyless signing and offline use. Sign with the pipeline's key:

```console
$ cosign sign-blob --yes --key cosign.key --bundle node-ubuntu2404-cis-2026.12.1.qcow2.sigstore.json node-ubuntu2404-cis-2026.12.1.qcow2
```

Verify before you import the image anywhere:

```console
$ cosign verify-blob --key cosign.pub --bundle node-ubuntu2404-cis-2026.12.1.qcow2.sigstore.json node-ubuntu2404-cis-2026.12.1.qcow2
```

Provenance is the record of how the image was made: template commit, base image checksum, role version, build time. Attach it with `cosign attest-blob`, using a predicate (the JSON statement the attestation signs) built from `manifest.json` and pipeline metadata, and store the bundles beside the image.

### Roll Nodes Instead of Patching in Place

The point of an image is that you replace nodes instead of repairing them. When the baseline, a package or the kubelet changes, build a new version, then for each node add a replacement, drain the old node and delete it. Cluster API machine deployments (Cluster API is the Kubernetes project that manages machines as cluster objects), cloud autoscaling groups with instance refresh, and Terraform with a new image ID all automate this loop. A replaced node cannot carry drift, and rollback means pointing at the previous version. In-place patching still covers security updates between builds and nodes you cannot replace; [Patch the Fleet and Coordinate Reboots](#patch-the-fleet-and-coordinate-reboots) covers it. Rebuild at least as often as you patch, so the two never diverge for long.

## Prove Each New Node Is Unique and Ready

A golden image only helps if each node built from it comes up as itself. A clone that kept the image's machine ID or SSH host keys looks like another node to DHCP, monitoring and every SSH client, and a node that joins before first-boot setup finished can miss its hardening. Run these checks on each new node, or across a batch, before it takes work.

Wait for cloud-init to finish and print its result. `status: done` with no errors means the user data applied:

```console
$ cloud-init status --wait --long
```

Confirm the node runs the image version you expect, from the file the Packer template writes:

```console
$ cat /etc/node-image-version
```

### Check That Clones Do Not Share an Identity

Compare the machine IDs across a batch from your admin workstation. The loop prints any ID that two or more nodes share, so empty output means every node is unique:

```console
$ for host in node-01 node-02 node-03; do ssh "$host" cat /etc/machine-id; done | sort | uniq -d
```

Compare the SSH host keys the same way. `ssh-keyscan` reads each node's public host key without logging in, and the loop prints any key that two nodes present:

```console
$ for host in node-01 node-02 node-03; do ssh-keyscan -t ed25519 "$host" 2>/dev/null; done | awk '{print $3}' | sort | uniq -d
```

A shared machine ID is fixed on the node as [the Linux and systemd manual](/docs/linux_systemd/#give-a-cloned-machine-its-own-identity) shows. Fix shared host keys by generating new ones on each affected node, then fix the image so the next batch starts clean.

:::caution
The SSH server cannot accept new connections between the next two commands. Run them in one session, from the console or from an SSH session you keep open, and do not disconnect until the restart succeeds.
:::

Delete the copied host keys:

```console
$ sudo rm -f /etc/ssh/ssh_host_*
```

Generate a new host key of every default type that is missing:

```console
$ sudo ssh-keygen -A
```

Restart the SSH server so it loads the new keys. The unit is `ssh` on Debian and Ubuntu and `sshd` on RHEL:

```console
$ sudo systemctl restart ssh
```

Clients that connected before now see a changed host key; [SSH Warns That a Rebuilt Node's Host Key Changed](#ssh-warns-that-a-rebuilt-nodes-host-key-changed) covers clearing the old entry.

### Check Accounts and `sudo` Rules

A baseline fixes accounts in the image, but user data and hand changes add more. List every account with user ID 0, which has root's power whatever its name; only `root` should print:

```console
$ awk -F: '$3 == 0 {print $1}' /etc/passwd
```

List the members of the groups that grant full `sudo`: `sudo` on Debian and Ubuntu, `wheel` on RHEL:

```console
$ getent group sudo wheel
```

Show exactly what one account may run through `sudo`, including rules from every file under `/etc/sudoers.d/`:

```console
$ sudo -l -U <user>
```

Check every sudoers file for syntax errors; a broken file can stop `sudo` for every account on the node:

```console
$ sudo visudo -c
```

[The Linux Hardening manual](/docs/linux_hardening/#lock-down-accounts-and-sudo) covers what the rules should say. At fleet scale, these checks belong in the nightly drift scan, so a hand-added account shows up the next morning.

## Automate STIG and CIS Baselines at Scale

The image carries the baseline at boot; runtime tooling keeps it there. You need content that encodes the baseline, a tool that applies it, and a scheduled check for drift. The [Compliance Field Manual](/docs/compliance/) explains what the rules are and how results become evidence, and the [STIGs in Practice Field Manual](/docs/stigs/) covers STIG scans and checklists; this section runs them across a fleet.

### Tailor and Remediate With ComplianceAsCode and OpenSCAP

ComplianceAsCode is the upstream project behind `scap-security-guide`. Each release ships one SCAP data stream per product (a single XML file that bundles the rules, their checks and the CIS, STIG and other profiles that select them), plus generated remediation as Bash, Ansible, kickstart and image blueprints; the release archive's `ansible/` directory holds one playbook per profile, such as `rhel10-playbook-stig.yml`. Release 0.1.83 (2026-11-27) moved the RHEL 9 STIG profile to DISA V2R10 and RHEL 10 to V1R3.

OpenSCAP (`oscap`) evaluates a host against a profile; the [Linux Hardening Field Manual](/docs/linux_hardening/) shows a single-host scan. A fleet needs two more features.

**Tailoring** records your exceptions once, in a file every scan uses, so the next content release does not erase them; the [STIGs in Practice Field Manual](/docs/stigs/#tailor-the-profile-instead-of-editing-content) shows a tailoring file in full. `autotailor`, in the `openscap-utils` package, copies a profile and removes rules. This copies the RHEL 10 CIS Level 2 Server profile (`cis`) for Kubernetes nodes and drops the IP forwarding rule:

```console
$ autotailor --unselect sysctl_net_ipv4_ip_forward --tailored-profile-id cis_k8s_node --output k8s-node-tailoring.xml /usr/share/xml/scap/ssg/content/ssg-rhel10-ds.xml cis
```

**Remediation** comes two ways. `oscap xccdf eval --remediate` runs each failed rule's fix on the live host during the scan, which the man page says to use only with trusted content. A fleet wants a generated playbook you review, commit and run through your Ansible pipeline:

```console
$ oscap xccdf generate fix --fix-type ansible --tailoring-file k8s-node-tailoring.xml --profile xccdf_org.ssgproject.content_profile_cis_k8s_node --output k8s-node-fix.yml /usr/share/xml/scap/ssg/content/ssg-rhel10-ds.xml
```

### Ansible Lockdown Roles

Ansible Lockdown is a set of open-source remediation roles maintained by MindPoint Group, one repository per benchmark and OS, each with an optional audit companion. Current releases, all active in December 2026: `UBUNTU24-CIS` 1.9.0, `UBUNTU24-STIG` 1.6.0, `RHEL9-CIS` 2.5.0, `RHEL9-STIG` 2.9.1, `RHEL10-CIS` 1.2.0 and `RHEL10-STIG` 1.2.2. Before you point one at a fleet:

- The roles change systems; they are not auditors. Check mode is not supported: `--check` completes without errors and proves nothing.
- Each release tracks one benchmark version. `UBUNTU24-CIS` 1.9.0 implements CIS Ubuntu 24.04 v1.0.0, while its development branch tracks v2.0.0, which renumbers many controls. Pin releases and read the changelog before moving.
- Every control has a toggle named after its ID (`ubtu24cis_rule_1_1_1_1`), and `--tags level1-server` selects a level. Do not exclude Level 2 with `--skip-tags`: a control tagged Level 1 Server and Level 2 Workstation would be skipped too.
- Disruptive controls (PAM changes, password aging on existing accounts) run only when the role's `disruption_high` variable is true.

### Detect Drift on a Schedule

A baseline applied once is a baseline you hope still holds. Run the scan from a systemd timer on every node. Write `/etc/systemd/system/oscap-drift.service`:

```ini
[Unit]
Description=OpenSCAP drift scan against the node baseline

[Service]
Type=oneshot
StateDirectory=oscap
ExecStart=/usr/bin/oscap xccdf eval --tailoring-file /etc/oscap/k8s-node-tailoring.xml --profile xccdf_org.ssgproject.content_profile_cis_k8s_node --results-arf /var/lib/oscap/results-arf.xml /usr/share/xml/scap/ssg/content/ssg-rhel10-ds.xml
```

Write `/etc/systemd/system/oscap-drift.timer`; the random delay keeps a fleet from scanning at the same second:

```ini
[Unit]
Description=Nightly OpenSCAP drift scan

[Timer]
OnCalendar=*-*-* 01:30:00
RandomizedDelaySec=45m
Persistent=true

[Install]
WantedBy=timers.target
```

Turn the timer on:

```console
$ sudo systemctl enable --now oscap-drift.timer
```

`oscap` exits 2 when any rule fails, so the service ends `failed` on a drifted node, and monitoring that alerts on failed units (such as the Prometheus node exporter's systemd collector) turns drift into an alert. Because the tailoring file removes accepted exceptions, a clean node passes and a failure means something changed. Collect the ARF (Asset Reporting Format) file as evidence. Fix drift in the image or playbook, then replace or rerun; never by hand. When every node fails at once, see [Drift Scan Fails on Every Node](#drift-scan-fails-on-every-node).

## Harden the Kubelet

The OS baseline does not cover Kubernetes. The kubelet, the agent on every node that starts pods, serves an API on port 10250 that reads logs and runs commands in containers; a kubelet that accepts anonymous or unauthorized requests gives any caller control of every pod on the node. The [Kubernetes RBAC and Pod Security Field Manual](/docs/kubernetes_security/) lists the flags to check; this section sets them across a fleet and proves they stayed set. Container runtime settings belong to the [containerd Field Manual](/docs/containerd/) and the [CRI-O Field Manual](/docs/cri_o/).

Configure the kubelet through a `KubeletConfiguration` file rather than command-line flags, most of which are deprecated:

```yaml
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
authentication:
  anonymous:
    enabled: false
  webhook:
    enabled: true
  x509:
    clientCAFile: /etc/kubernetes/pki/ca.crt
authorization:
  mode: Webhook
readOnlyPort: 0
rotateCertificates: true
serverTLSBootstrap: true
protectKernelDefaults: true
seccompDefault: true
tlsMinVersion: VersionTLS12
```

| Field | File Default | What It Does |
| --- | --- | --- |
| `authentication.anonymous.enabled` | `false` | When true, callers with no credentials get in as `system:anonymous`. |
| `authorization.mode` | `Webhook` | Asks the API server whether each caller may do each action; `AlwaysAllow` permits everything. |
| `readOnlyPort` | `0` | Nonzero opens an unauthenticated port listing pods and node data. |
| `rotateCertificates` | `false` | Renews the kubelet's client certificate before it expires. |
| `serverTLSBootstrap` | `false` | Gets the serving certificate from the cluster CA instead of self-signing. |
| `protectKernelDefaults` | `false` | Exits if kernel settings differ from what the kubelet expects, instead of changing them. |
| `seccompDefault` | `false` | Uses the runtime's default seccomp profile (`RuntimeDefault`) when a workload does not specify one. An explicit profile, including `Unconfined`, overrides it; use admission policy to reject unwanted overrides. |

Two caveats. These safe defaults belong to the file; the old flags default to anonymous access on, `AlwaysAllow` and read-only port 10255, so a kubelet started with flags and no file is open. And `serverTLSBootstrap` creates certificate signing requests that core Kubernetes deliberately never approves for serving certificates; turn it on only with an approver that checks each request comes from the node it names, or `kubectl logs` and `kubectl exec` fail on new nodes ([`kubectl logs` and `kubectl exec` Fail on New Nodes](#kubectl-logs-and-kubectl-exec-fail-on-new-nodes) shows the fix). The [TLS and Certificates Field Manual](/docs/tls_certificates/) explains signing requests.

`protectKernelDefaults` checks six kernel values and refuses to start if any differ. Bake them into the image as `/etc/sysctl.d/90-kubelet.conf` before you turn it on:

```ini
vm.overcommit_memory = 1
vm.panic_on_oom = 0
kernel.panic = 10
kernel.panic_on_oops = 1
kernel.keys.root_maxkeys = 1000000
kernel.keys.root_maxbytes = 25000000
```

Where the file lives depends on the installer. kubeadm keeps the cluster-wide configuration in the `kubelet-config` ConfigMap in `kube-system` and writes it to `/var/lib/kubelet/config.yaml`, so a hand edit on a node is overwritten by the next `kubeadm upgrade`; change the ConfigMap. A kubelet started with `--config-dir` also merges `.conf` drop-in files in name order, which suits per-role overrides baked into an image.

Read the configuration a running kubelet uses, through the API server:

```console
$ kubectl get --raw "/api/v1/nodes/<node-name>/proxy/configz" | jq '.kubeletconfig | {anonymous: .authentication.anonymous.enabled, authz: .authorization.mode, readOnlyPort, rotateCertificates, protectKernelDefaults}'
```

A field at its zero value can print as `null`; for `readOnlyPort` that means 0. Loop it over `kubectl get nodes -o name` and worker 17 from the opening example stands out.

### Use the RKE2 and k3s Hardening Guides

RKE2 and k3s ship their own hardening settings. Use them instead of setting each kubelet value by hand. **RKE2** has a CIS mode: `profile: "cis"` in `/etc/rancher/rke2/config.yaml` checks host prerequisites, runs etcd as a dedicated `etcd` user, tightens file permissions to 600, applies default NetworkPolicies, enforces Pod Security `restricted` outside a few system namespaces, sets `protect-kernel-defaults` and turns on API audit logging. Before the first start, the host needs the `etcd` user and the profile's kernel settings file copied into `/etc/sysctl.d/`, exactly as the RKE2 hardening guide lists. **k3s** has no profile switch; its hardening guide lists `protect-kernel-defaults: true`, `secrets-encryption: true`, API server arguments for Pod Security admission, audit logging and the `NodeRestriction` and `EventRateLimit` plugins, and the kernel settings above. Both publish self-assessment guides that map each CIS check to the command that proves it on their file layout.

## Deploy Node Hardening Checks

Two hardening pieces run inside the cluster: kube-bench, a Job that checks each node's Kubernetes components against the CIS Kubernetes Benchmark, and kured (Kubernetes Reboot Daemon), a DaemonSet that reboots nodes safely after patches. [Patch the Fleet and Coordinate Reboots](#patch-the-fleet-and-coordinate-reboots) explains how kured decides when to reboot and what each safeguard in its values file does. kured has an official Helm chart; kube-bench has no official chart and deploys from the project's manifest. Docker Compose does not apply: both tools inspect or reboot Kubernetes nodes through the Kubernetes API and host mounts. A Packer image build is a build, not a deploy, as [Build Golden Images With Packer](#build-golden-images-with-packer) explains.

### On Kubernetes With Helm

Use the chart for kured so its schedule and safeguards live in a reviewed values file. The project publishes the official chart, [`kured/kured` on Artifact Hub](https://artifacthub.io/packages/helm/kured/kured), from the [kubereboot charts repository](https://github.com/kubereboot/charts); chart 6.1.0 deploys kured 1.23.0. kube-bench has only community charts (the most visible, from Delivery Hero, still ships kube-bench 0.8.0), so it uses manifests below.

Add the chart repository:

```console
$ helm repo add kubereboot https://kubereboot.github.io/charts
```

Refresh the index:

```console
$ helm repo update
```

Write `kured-values.yaml`:

```yaml
configuration:
  # How often each node checks whether it needs a reboot.
  period: "1h"
  # Reboot only inside this window, in this time zone.
  startTime: "02:00"
  endTime: "05:00"
  timeZone: "UTC"
  rebootDays: [mo, tu, we, th]
  # One node at a time. Higher values reboot several nodes with no workload safeguards.
  concurrency: 1
  # Cancel a reboot attempt whose drain takes longer than this; kured uncordons and retries later.
  drainTimeout: "30m"
  forceReboot: false
  # Do not reboot a node that runs pods with this label.
  blockingPodSelector:
    - "reboot-blocker=true"
  # Record reboot state on the node objects.
  annotateNodes: true
  # RHEL-family nodes: uncomment to replace the Debian-style sentinel file.
  # rebootSentinelCommand: 'sh -c "! needs-restarting --reboothint"'

# Control plane nodes need reboots too; tolerate their taint.
tolerations:
  - key: node-role.kubernetes.io/control-plane
    operator: Exists
    effect: NoSchedule

resources:
  requests:
    cpu: 10m
    memory: 32Mi
  limits:
    memory: 128Mi
```

Install the chart pinned to its version:

```console
$ helm upgrade --install kured kubereboot/kured --version 6.1.0 -n kured --create-namespace -f kured-values.yaml
```

kured runs privileged so it can enter the host's mount namespace and reboot it, which the `baseline` and `restricted` Pod Security levels reject. Label the namespace before the pods can start:

```console
$ kubectl label namespace kured pod-security.kubernetes.io/enforce=privileged
```

Confirm a pod runs on every node:

```console
$ kubectl -n kured rollout status daemonset/kured
```

Read the first log lines, which print the reboot schedule, the lock annotation and the sentinel kured watches:

```console
$ kubectl -n kured logs daemonset/kured --tail=10
```

### On Kubernetes With Manifests

kube-bench publishes a Job manifest per release, and the tag pins both the manifest and the image (`docker.io/aquasec/kube-bench:v0.17.0`). It mounts host paths read-only and uses the host process table, so it needs a namespace that allows privileged pods. Write `kube-bench-namespace.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: kube-bench
  labels:
    # kube-bench reads host paths and the host process table, which the
    # baseline and restricted Pod Security levels reject.
    pod-security.kubernetes.io/enforce: privileged
```

Create the namespace:

```console
$ kubectl apply -f kube-bench-namespace.yaml
```

Run the official Job, which scans whichever one node the scheduler picks:

```console
$ kubectl apply -n kube-bench -f https://raw.githubusercontent.com/aquasecurity/kube-bench/v0.17.0/job.yaml
```

Wait for it:

```console
$ kubectl -n kube-bench wait --for=condition=complete job/kube-bench --timeout=5m
```

Print the report:

```console
$ kubectl -n kube-bench logs job/kube-bench
```

A fleet needs every node scanned. This manifest pins a Job to one named node, names the benchmark, and deletes itself a day after finishing. Probes do not apply to a Job that runs once, and the container runs as root because the files it checks are root-only; every mount is read-only. Write `kube-bench-node-job.yaml`, keeping the literal `NODE_NAME`, which the loop replaces:

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: kube-bench-NODE_NAME
  namespace: kube-bench
  labels:
    app.kubernetes.io/name: kube-bench
spec:
  backoffLimit: 0
  ttlSecondsAfterFinished: 86400
  template:
    metadata:
      labels:
        app.kubernetes.io/name: kube-bench
    spec:
      # Pin the scan to one node; the loop that applies this file sets the name.
      nodeName: NODE_NAME
      hostPID: true
      restartPolicy: Never
      tolerations:
        - operator: Exists
      containers:
        - name: kube-bench
          image: docker.io/aquasec/kube-bench:v0.17.0
          command: ["kube-bench", "run", "--targets", "node", "--benchmark", "cis-2.0"]
          resources:
            requests:
              cpu: 50m
              memory: 64Mi
            limits:
              memory: 256Mi
          securityContext:
            # Root reads the kubelet's root-owned files; every mount is read-only.
            runAsUser: 0
            allowPrivilegeEscalation: false
          volumeMounts:
            - name: var-lib-kubelet
              mountPath: /var/lib/kubelet
              readOnly: true
            - name: etc-systemd
              mountPath: /etc/systemd
              readOnly: true
            - name: lib-systemd
              mountPath: /lib/systemd
              readOnly: true
            - name: etc-kubernetes
              mountPath: /etc/kubernetes
              readOnly: true
            - name: usr-bin
              mountPath: /usr/local/mount-from-host/bin
              readOnly: true
      volumes:
        - name: var-lib-kubelet
          hostPath:
            path: /var/lib/kubelet
        - name: etc-systemd
          hostPath:
            path: /etc/systemd
        - name: lib-systemd
          hostPath:
            path: /lib/systemd
        - name: etc-kubernetes
          hostPath:
            path: /etc/kubernetes
        - name: usr-bin
          hostPath:
            path: /usr/bin
```

Create one Job per node (a node name longer than about 50 characters needs a shorter suffix, because Job names are limited to 63):

```console
$ for node in $(kubectl get nodes -o jsonpath='{.items[*].metadata.name}'); do sed "s/NODE_NAME/${node}/g" kube-bench-node-job.yaml | kubectl apply -f -; done
```

Wait for every scan:

```console
$ kubectl -n kube-bench wait --for=condition=complete job -l app.kubernetes.io/name=kube-bench --timeout=10m
```

Print each node's summary:

```console
$ for job in $(kubectl -n kube-bench get jobs -l app.kubernetes.io/name=kube-bench -o name); do echo "${job}"; kubectl -n kube-bench logs "${job}" | grep -A4 '== Summary node =='; done
```

To scan on a schedule, wrap the pod template in a CronJob per node pool, or rerun the loop after each image rollout.

### Read kube-bench Results

kube-bench prints one line per check, prefixed `[PASS]`, `[FAIL]`, `[WARN]` or `[INFO]` with its CIS number, then remediations for every failed and warned check, then a summary in this shape:

```text
== Summary node ==
<n> checks PASS
<n> checks FAIL
<n> checks WARN
<n> checks INFO
```

`FAIL` is an automated check that found a wrong value; fix it in the image or kubelet configuration. `WARN` usually means a manual check or a setting the tool could not read, which is a review item, not a pass. In `cis-2.0`, node checks 4.2.1, 4.2.2, 4.2.4, 4.2.10 and 4.2.14 cover anonymous authentication, the authorization mode, the read-only port, certificate rotation and `seccompDefault`.

Know which benchmark ran. CIS publishes the Kubernetes Benchmark at v2.1.0, while kube-bench 0.17.0's newest generic mapping is `cis-2.0`, which it uses for Kubernetes 1.34, 1.35 and anything newer. Name it with `--benchmark` so reports stay comparable across kube-bench upgrades. kube-bench's benchmarks newer than `cis-1.23`, including the newest RKE2 and k3s ones, no longer check `protectKernelDefaults`; RKE2's CIS profile and the k3s guide still set it, so keep it on. The [Kubernetes RBAC and Pod Security Field Manual](/docs/kubernetes_security/) covers `--json` output and pipeline gates.

These steps are a lab starting point. For production, mirror both images into your own registry, keep kube-bench output as evidence beside the OpenSCAP results, and keep any kured notification URL in a Secret, as the [Secrets Management Field Manual](/docs/secrets/) describes.

## Patch the Fleet and Coordinate Reboots

Between image builds, nodes still take security updates, and a kernel update needs a reboot. The [Linux Hardening Field Manual](/docs/linux_hardening/) turns on automatic updates with automatic reboots off for cluster nodes, which leaves a patched kernel on disk and an old one running. Rebooting a node safely is four steps: cordon (mark unschedulable), drain (evict pods so they restart elsewhere), reboot, and uncordon. The drain is the step that fails, so know it by hand:

```console
$ kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data --timeout=30m
```

`kubectl drain` cordons first; after the reboot, `kubectl uncordon <node-name>` returns the node to service.

kured runs those steps for you. Every `period` (one hour by default) each kured pod checks whether its node needs a reboot, by default by looking for `/var/run/reboot-required`, which Ubuntu and Debian create after a kernel or library update. Inside the window, the pod takes a cluster-wide lock (an annotation on the kured DaemonSet), drains its node, runs `systemctl reboot` on the host, uncordons the node when it returns, and releases the lock. One node holds the lock at a time unless you raise `concurrency`, which the kured documentation warns is not safe for production.

The safeguards in the values file are the ones that matter:

- **The window.** `startTime`, `endTime`, `rebootDays` and `timeZone` confine reboots. The defaults are every day, all day, in UTC.
- **Blocking pods.** `blockingPodSelector` skips any node running a matching pod.
- **Blocking alerts.** With `prometheusUrl` set, any active alert blocks reboots. If you alert on pending reboots, exclude that alert with `alertFilterRegexp`, or it blocks the reboot that would clear it.
- **Drain timeout.** A PodDisruptionBudget (a limit on how many replicas may be down at once) can stall a drain forever. With `forceReboot: false`, a failed or timed-out drain (`drainTimeout`) cancels that reboot attempt: kured releases its lock, tries to uncordon the node and retries on a later pass. If the node stays cordoned, read the uncordon error in the kured log before you intervene. `forceReboot: true` reboots anyway, defeating the budget.

RHEL-family nodes create no sentinel file. Set `rebootSentinelCommand`, which kured runs on the host, treating exit status 0 as "reboot needed"; `needs-restarting --reboothint` exits 1 when a reboot is needed, so the documented command inverts it.

Immutable systems bring their own coordinators. Flatcar's `locksmithd` reboots right after an update by default; on Kubernetes, Flatcar recommends the Flatcar Linux Update Operator, or kured with `locksmithd.service` masked. Bottlerocket has an update operator, and Talos upgrades run node by node with `talosctl upgrade`. The rule is the same everywhere: one node at a time, drained first, inside a window.

Show which node holds the kured lock, if any:

```console
$ kubectl -n kured get daemonset kured -o jsonpath='{.metadata.annotations.weave\.works/kured-node-lock}'
```

### See What One Node Is Waiting For

When a node looks out of step with the rest, check its own view of updates before you reach for the fleet tools. List the upgrades waiting on a Debian or Ubuntu node:

```console
$ apt list --upgradable
```

Show when the automatic update jobs last ran and next run. `apt-daily.timer` refreshes the package lists and `apt-daily-upgrade.timer` runs unattended-upgrades:

```console
$ systemctl list-timers 'apt-daily*'
```

List the packages that asked for the pending reboot. The file exists only while a reboot is pending, which is the same file kured watches:

```console
$ cat /var/run/reboot-required.pkgs
```

On RHEL, ask whether the updated packages need a reboot; it exits 1 and names them when one is needed:

```console
$ sudo needs-restarting -r
```

To keep one package at a tested version during routine updates, such as a container runtime the cluster version depends on, hold it as [the Linux and systemd manual](/docs/linux_systemd/#hold-inspect-and-repair-packages) shows, and record the hold in the baseline so the drift scan knows it is deliberate.

## Unattended Disk Decryption and Boot Integrity

Patching protects the running node; disk encryption protects data when the node stops. The [Linux Hardening Field Manual](/docs/linux_hardening/) shows LUKS (Linux Unified Key Setup) on one host with a TPM (Trusted Platform Module) binding. At fleet scale the questions are how hundreds of encrypted nodes boot with nobody to type a passphrase, and what each method defends against.

### Open Encrypted Disks at Boot With Clevis, Tang and the TPM

Clevis binds a LUKS key slot to a **pin**, a policy that must be satisfied to release the key, and runs the pin in the initramfs at boot. Three pins matter:

- **tpm2** seals the key in the TPM, released only when the platform configuration registers (PCRs), which hold measurements of firmware and boot chain, match their values at binding time.
- **tang** derives the key through an exchange with a Tang server. The server never sees or stores the key; the node can rebuild it only while it reaches the server. This is NBDE (Network-Bound Disk Encryption).
- **sss** (Shamir's Secret Sharing) splits the key across other pins with a threshold `t`: at least `t` of them must succeed.

Run two or more Tang servers per site, so one can fail or restart without stopping every node from booting. Install the `tang` package and start the socket, which listens on port 80 and generates keys on first start:

```console
$ sudo systemctl enable --now tangd.socket
```

On a RHEL node, install `clevis-luks` and `clevis-dracut` (Ubuntu: `clevis-luks` and `clevis-initramfs`). Bind the volume so it opens only when either Tang server answers and the TPM's Secure Boot measurement (PCR 7) is unchanged:

```console
$ sudo clevis luks bind -d /dev/<device> sss '{"t":2,"pins":{"sss":{"t":1,"pins":{"tang":[{"url":"http://tang1.example.test"},{"url":"http://tang2.example.test"}]}},"tpm2":{"pcr_bank":"sha256","pcr_ids":"7"}}}'
```

The outer threshold of 2 requires both the network and the same hardware; the inner threshold of 1 lets either Tang server answer. Binding uses a free key slot and asks for an existing passphrase; keep that slot as your recovery path. The initramfs must bring up the network to reach Tang: on RHEL, put `hostonly_cmdline=yes` in a file under `/etc/dracut.conf.d/` so dracut adds `rd.neednet=1` for Tang bindings, then regenerate every initramfs:

```console
$ sudo dracut -fv --regenerate-all
```

Rotate Tang keys on a schedule: generate new keys, rename the old ones with a leading dot so the server stops advertising them while still answering old bindings, run `clevis luks regen` on each node, and delete the old keys only when no node uses them. Back up the key directory (`/var/db/tang` by default) as a secret; losing every Tang server's keys means passphrases on every node.

### Type the Passphrase Over SSH When There Is No TPM or Tang

Some nodes have neither a TPM nor a reachable Tang server: single-board computers, older hardware, a site whose network comes up after the nodes. On Debian and Ubuntu, which build the initramfs with initramfs-tools, `dropbear-initramfs` puts a small SSH server, Dropbear, into the initramfs. At boot the node brings up its network, starts Dropbear and waits; you connect and type the passphrase from anywhere you can reach it. Someone still types the passphrase at every boot, but nobody has to stand at the console. On RHEL, use Clevis with Tang instead.

Install the package:

```console
$ sudo apt install dropbear-initramfs
```

Put the public keys allowed to connect, one per line, in `/etc/dropbear/initramfs/authorized_keys`. Then set Dropbear's options in `/etc/dropbear/initramfs/dropbear.conf`. This line listens on port 2222, refuses passwords (`-s`) and turns off port forwarding (`-j -k`):

```text
DROPBEAR_OPTIONS="-p 2222 -s -j -k"
```

Dropbear has its own host key, different from the node's normal one. The separate port makes your SSH client record that key on its own, as `[<node-address>]:2222`, instead of warning that the node's key changed.

The initramfs needs an address before Dropbear can answer. By default it asks DHCP; for a static address or a specific interface, set the `ip=` kernel parameter (in `GRUB_CMDLINE_LINUX` in `/etc/default/grub`, followed by `sudo update-grub`, on a GRUB system). The network card's driver must be in the initramfs too: if the node never answers on port 2222, add the driver's module name to `/etc/initramfs-tools/modules`. Rebuild every installed kernel's initramfs so it includes Dropbear, your keys and the settings:

```console
$ sudo update-initramfs -u -k all
```

At the next boot, connect and answer the prompt. `cryptroot-unlock` asks for the passphrase and hands it to the waiting boot:

```console
$ ssh -t -p 2222 root@<node-address> cryptroot-unlock
```

The connection closes as the boot continues, and the node's normal SSH server comes up on port 22. Before you rely on this path, confirm on the running node that the passphrase you will type still opens the volume. `--test-passphrase` checks it without opening anything:

```console
$ sudo cryptsetup open --test-passphrase /dev/<device>
```

Know the limit. The initramfs and Dropbear's host key sit on the unencrypted boot partition, so anyone who can change that partition can replace the pre-boot server and record the passphrase you type. This protects a disk that is taken away; it does not protect a node an attacker can tamper with and return. Treat a host key warning on port 2222 as a reason to stop and inspect the node, not to clear the entry.

### Secure Boot and Measured Boot

**Secure Boot** enforces: firmware refuses a boot loader or kernel not signed by a trusted key. **Measured boot** records: each stage hashes the next into TPM PCRs (PCR 7 holds the Secure Boot state; by systemd convention PCR 11 holds the measured UKI) and blocks nothing. The record is used two ways: a TPM-sealed disk key is released only if measurements match, and a remote verifier can check a signed quote of the PCRs before trusting the node. Keylime, a CNCF Sandbox project, does this remote attestation for fleets. Talos combines all three when you install it from its Secure Boot image and turn on TPM disk encryption in the machine configuration: a signed UKI under Secure Boot, and disk keys bound by default to PCR 7 plus a signed PCR 11 policy, so signed upgrades keep decrypting.

### Boot and Disk Control Threat Coverage

| Control | Defends Against | Does Not Defend Against |
| --- | --- | --- |
| LUKS with a passphrase | A disk or powered-off node leaving your control | The running node; needs a person at every boot |
| LUKS with the TPM (PCR 7) | A disk moved to another machine; unsigned boot components | The whole node stolen and booted: the key is released and login controls are the only barrier |
| LUKS with Tang | A node or disk taken off your network | An attacker on your network with the node, or with a Tang server too |
| `sss` with Tang and TPM, `t=2` | Both of the above | The running node |
| Secure Boot | Unsigned boot loaders, kernels and modules | Signed but vulnerable code; compromise after boot |
| Measured boot with attestation | A changed boot chain going unnoticed | Nothing by itself; something must act on the report |

None of these protects a running, compromised node; the rest of the hardening is for that.

## Allowlist Applications With fapolicyd

Boot controls decide what may start the system; application allowlisting decides what may run afterward. fapolicyd (File Access Policy Daemon) uses the kernel's fanotify interface to allow or deny each execution and file open based on trust. A file is trusted if it is in the RPM database (on RHEL-family systems) or in a file trust list you maintain. The default rules allow trusted programs, libraries and scripts, and deny with an audit event any untrusted executable, so a binary dropped into `/tmp` is denied even for root.

Start in permissive mode, which logs without enforcing: set `permissive = 1` in `/etc/fapolicyd/fapolicyd.conf`, then start the daemon:

```console
$ sudo systemctl enable --now fapolicyd
```

Run the node's real workload for a while, then read what would have been denied; denials are audit events of type `FANOTIFY`:

```console
$ sudo ausearch -m FANOTIFY -ts recent -i
```

For live debugging, stop the service and run the daemon in the foreground, printing only denials:

```console
$ sudo fapolicyd --permissive --debug-deny
```

When the list is clean, set `permissive = 0` and restart. `fapolicyd-cli --check-status` reports daemon health.

### fapolicyd Trust Gaps on Kubernetes Nodes

fapolicyd trusts what the package manager installed, and a Kubernetes node runs many programs it did not install: Kubernetes binaries from tarballs (a downloaded `kubelet`, RKE2's tarball install in `/usr/local/bin`, the single `k3s` binary), CNI plugins that a DaemonSet copies into `/opt/cni/bin`, statically built agents, and automation (Ansible copies Python module files to a temporary directory on the node, which the default rules treat as untrusted). Prefer RPM installs, which RKE2 and most runtimes publish. For the rest, add files to a named trust file under `/etc/fapolicyd/trust.d/`:

```console
$ sudo fapolicyd-cli --file add /opt/cni/bin/ --trust-file cni
```

The daemon does not notice trust file changes on its own; reload the trust database:

```console
$ sudo fapolicyd-cli --update
```

Trust follows the `integrity` setting. With the default `none`, a listed path is trusted whatever its contents; `size` compares sizes; `ima` and `sha256` compare hashes, and then every plugin or agent upgrade needs a trust update in the same change. Containers raise one more question: fapolicyd watches only the filesystem types in `watch_fs` (by default `ext2,ext3,ext4,tmpfs,xfs,vfat,iso9660,btrfs`), and container root filesystems mount as `overlay`. Test what your container processes are subject to before assuming they are covered or exempt; the [Container Security Field Manual](/docs/container_security/) covers confining containers.

## Harden Virtual Machines

Everything so far applies to bare metal and VMs alike. VMs add the hypervisor below the guest and cloud services around it (metadata, user data, consoles), each with its own controls.

### Isolate Guests on the Hypervisor

The hypervisor is the boundary between guests, so treat its host as the most sensitive machine in the rack: patch it first, run nothing else on it, and keep its management interface on a separate network. On KVM with libvirt, keep sVirt on; it labels each QEMU process separately with SELinux or AppArmor, so a guest that escapes into its QEMU process still cannot reach another guest's disk. Give guests only the devices they use: no host shared folders, no USB or sound on servers, no device passthrough without an IOMMU (the hardware that confines a device's memory access to its guest). Keep guests of different trust levels, such as internet-facing ingress and nodes holding secrets, on different hosts. Where the threat model includes the host operator, confidential VMs encrypt guest memory against the host, using CPU features such as AMD SEV-SNP and Intel TDX. The [KubeVirt Field Manual](/docs/kubevirt/) covers VMs inside Kubernetes.

### Keep Secrets Out of cloud-init User Data

cloud-init configures a VM at first boot from **user data** supplied at launch, and user data is not secret. It leaks in four places:

- Anyone who can describe the instance in the cloud API can read it.
- Any process on the VM that reaches the metadata service can read it.
- cloud-init keeps a copy in `/var/lib/cloud/instance/user-data.txt`, and `cloud-init collect-logs` puts that copy in support bundles.
- Anything a script prints lands in `/var/log/cloud-init-output.log`.

Keep secrets out. Give the VM an identity, such as a cloud IAM role (an identity in the cloud's Identity and Access Management service), a workload identity or a short-lived bootstrap token, and fetch secrets from the secret store at boot, as the [Secrets Management Field Manual](/docs/secrets/) describes. A Kubernetes join token in user data is tolerable only because a kubeadm bootstrap token expires after 24 hours by default. The Packer template above already runs `cloud-init clean --logs --seed --machine-id`, so no build-time data ships in the image.

Check a running node for secrets that slipped into its user data. The copy cloud-init keeps is readable only by root; any match is a credential to rotate:

```console
$ sudo grep -inE 'password|passwd|token|secret' /var/lib/cloud/instance/user-data.txt
```

### Protect Instance Metadata

Every major cloud serves instance metadata at the link-local address `169.254.169.254`, including user data and, on AWS, temporary credentials for the instance's IAM role. A server-side request forgery bug in any pod can turn that into stolen cloud credentials.

On AWS, IMDSv2 requires a session token obtained with a `PUT` request, which most request-forgery bugs cannot send, and the token response carries a hop limit: at 1, a pod behind a network hop cannot complete the exchange, while host processes can. Require IMDSv2 with a hop limit of 1:

```console
$ aws ec2 modify-instance-metadata-options --instance-id <instance-id> --http-tokens required --http-put-response-hop-limit 1 --http-endpoint enabled
```

Confirm nothing still uses IMDSv1 first; the CloudWatch metric `MetadataNoToken` counts those calls. AWS suggests a hop limit of 2 for containers that need metadata; prefer giving those pods their own cloud identity and keeping 1. Mark the image IMDSv2-only with `imds_support = "v2.0"` in Packer's `amazon-ebs` builder, and set `HttpTokens=required` and `HttpPutResponseHopLimit=1` explicitly in the launch template or the account's default metadata options, so no node starts open. The image setting by itself supplies a hop limit of 2. Check the effective options on a newly launched node with `aws ec2 describe-instances --instance-ids <instance-id> --query 'Reservations[].Instances[].MetadataOptions'`. On clouds without a token mechanism, block pod egress to the address with a NetworkPolicy in each workload namespace:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: deny-cloud-metadata
  namespace: <namespace>
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        - ipBlock:
            cidr: 0.0.0.0/0
            except:
              - 169.254.169.254/32
```

NetworkPolicies add together, so another policy allowing `0.0.0.0/0` in the namespace reopens the address, and your CNI must enforce NetworkPolicy at all.

### Control Serial Consoles and BMC Access

Consoles bypass network controls, which is why you need them in an outage and why they need their own controls. The EC2 serial console, for example, is off by default per account and Region, is authorized per user and instance through IAM, and needs a password-based OS user on Linux, which a hardened image lacks. Keep account access off, grant it during an incident with IAM scoped to the affected instances, and keep a break-glass account whose password lives in your secret store.

On bare metal, the BMC (baseboard management controller, reached through IPMI, the older management protocol, or Redfish, its HTTPS-based successor) can power-cycle the server, mount media and read its console. The [Servers and Out-of-Band Management Field Manual](/docs/servers_oob/#secure-the-bmc) covers BMC setup in detail. Put BMCs on a separate management network reachable only from a jump host, give each a unique credential from the secret store, patch their firmware, turn off unused protocols (IPMI over LAN when you manage through Redfish), and send their logs to your collector. Hypervisor consoles (VNC and SPICE, the protocols that show a VM's screen) should listen only on localhost and be reached through an authenticated tunnel.

## Operate Disconnected

Nodes nobody can touch are often on networks nobody can reach. Everything above works offline if you plan the dependencies:

- **Content.** Mirror the kube-bench and kured images into an internal registry (`registry.example.test`), mirror OS repositories and `scap-security-guide`, and pin Lockdown roles from an internal Git mirror.
- **Images.** Build and sign outside, carry the image, bundle and provenance in together, and verify before import.
- **Tang.** Run at least two Tang servers inside each site so a cut-off site still boots.
- **Time.** TPM quotes, certificates and scan evidence assume correct clocks; run local NTS (Network Time Security, authenticated NTP) sources as the [Linux Hardening Field Manual](/docs/linux_hardening/#time-sync-as-a-security-control) describes.
- **Results.** Queue scan output locally and forward it when the link returns, so evidence has no gaps.

## Failure Modes and Fixes

Each entry starts from what you see, then gives the likely causes, the command that tells them apart, and the fix.

### Packer Times Out Waiting for SSH

Symptom: `packer build` prints `Waiting for SSH to become available...` and fails when `ssh_timeout` (15 minutes in the template) runs out.

Likely causes, in order: the public key in `seed/user-data` does not match `build_key`; the guest never read the seed, so the `packer` user does not exist (a missing `seed/meta-data` file, or a `cd_label` other than `cidata`); the build host has no KVM, so the guest boots too slowly or not at all. Rerun the build with debug logging written to a file:

```console
$ PACKER_LOG=1 PACKER_LOG_PATH=packer-debug.log packer build -var image_version=2026.12.1 .
```

`ssh: unable to authenticate` in the log means the guest is up and the user exists, but the key does not match: generate the key pair again and paste the new public half into the seed. Connection timeouts or refusals instead mean the guest never applied the seed or never finished booting. Packer prints a VNC address near the start of the build; connect a VNC viewer to it to watch the guest console. Confirm that the build host has KVM:

```console
$ ls -l /dev/kvm
```

No such file means virtualization is off in the firmware, the `kvm` kernel module is not loaded, or the host is a VM without nested virtualization. If the file exists, the user that runs Packer needs read and write access to it, usually through membership in the `kvm` group.

### Nodes Built From the New Image Go NotReady

Symptom: nodes from a new image version join but stay `NotReady`, or their pods cannot reach other nodes.

The baseline changed something Kubernetes needs. Check forwarding on a new node:

```console
$ sysctl net.ipv4.ip_forward
```

`0` means the CIS forwarding rule ran; set the router exception or tailor the rule out. Other usual finds: a firewall package with default deny, `protectKernelDefaults` on without the kernel settings file (`journalctl -u kubelet` names the value that differs), or SSH restricted to a group your automation account is not in. Fix the image, build a new version, and keep the previous one until the new one passes.

### Drift Scan Fails on Every Node

Symptom: `oscap-drift.service` shows `failed` on every node, or on a whole node pool, after the nightly scan.

Drift on one node is a changed node. Drift on every node at once has a shared cause. Likely causes, in order: a `scap-security-guide` update added or changed rules that your tailoring file does not cover; an image or playbook change reverted a setting across the fleet; `oscap` could not run at all (a wrong path, a missing tailoring file, a profile ID that does not match). Read the exit status first:

```console
$ systemctl status oscap-drift.service
```

`status=2` means the scan ran and rules failed. `status=1` means `oscap` hit an error before it judged anything; check the paths and the profile ID in the unit file. For `status=2`, list the failed rules from the last day. `oscap` writes a carriage return into each result line, and `journalctl` hides lines with such characters as `blob data` unless you pass `-a`:

```console
$ sudo journalctl -a -o cat -u oscap-drift.service --since yesterday | grep -B3 'Result.*fail'
```

Each match shows the rule's title, its `Rule` ID and the `fail` result.

If the same new rules fail everywhere after a content update, decide for each rule: fix it in the image and playbook, or add it to the tailoring file with the reason written beside it. Test each content release on one node pool before it reaches the fleet. The [Compliance Field Manual](/docs/compliance/#oscap-exits-2-and-the-pipeline-fails) covers the same exit codes in a pipeline.

### `kubectl logs` and `kubectl exec` Fail on New Nodes

Symptom: on nodes that joined after you set `serverTLSBootstrap: true`, `kubectl logs` and `kubectl exec` fail with a TLS error such as `remote error: tls: internal error`, while the node shows `Ready`.

The kubelet asked the cluster for a serving certificate and nobody approved the request, so it has no certificate for port 10250. List the certificate signing requests:

```console
$ kubectl get csr
```

Requests with the signer `kubernetes.io/kubelet-serving` in the `Pending` condition confirm it. Check that the requestor is `system:node:<node-name>` and that the names and addresses in the request belong to that node, then approve it:

```console
$ kubectl certificate approve <csr-name>
```

The kubelet picks up the certificate without a restart. For a fleet, run an approver that makes the same check on every request, so new nodes do not wait for a person.

### kube-bench Fails Checks the Distribution Already Handles

Symptom: dozens of `FAIL` lines on an RKE2, k3s or managed cluster you know is hardened, often about missing manifest or kubelet service files.

The generic `cis-*` benchmarks expect kubeadm's layout (`/etc/kubernetes/manifests`, the kubelet systemd drop-in). RKE2 and k3s keep configuration under `/var/lib/rancher` and `/etc/rancher`, and managed services hide the control plane. kube-bench picks a distribution benchmark only when it recognizes the platform, and an explicit `--benchmark`, like the one in the per-node Job, overrides detection. Confirm which benchmark ran. Add `--json` to the `command` in `kube-bench-node-job.yaml`. A Job's pod template cannot change, so delete the node's old Job with `kubectl -n kube-bench delete job kube-bench-<node-name>`, create it again with the `sed` and `kubectl apply` pair from the loop, and read the `version` field of the new output:

```console
$ kubectl -n kube-bench logs job/kube-bench-<node-name> | jq -r '.Controls[].version'
```

Run the distribution's benchmark instead: in kube-bench 0.17.0 the newest are `rke2-cis-1.9` and `k3s-cis-1.11`, and job files exist for EKS, GKE and AKS. Add mounts for the distribution's paths, and treat its self-assessment guide as the authority; RKE2's and k3s's guides reach CIS 2.0, newer than kube-bench maps for them, so record remaining differences with the guide's audit command as evidence.

### kured Never Reboots a Node That Needs It

Symptom: nodes show a pending reboot for days and kured does nothing.

Check in order: the time is outside `startTime`, `endTime` or `rebootDays` in the configured `timeZone`; an active Prometheus alert blocks reboots; a pod matching `blockingPodSelector` runs on the node; another node holds a stuck lock; on RHEL, `rebootSentinelCommand` is unset so no sentinel ever appears. Show the lock holder:

```console
$ kubectl -n kured get daemonset kured -o jsonpath='{.metadata.annotations.weave\.works/kured-node-lock}'
```

A lock naming a healthy, uncordoned node is stale; the `lockTtl` setting releases locks after a duration you choose. The kured pod on the affected node logs why it did not act: `kubectl -n kured logs <kured-pod>`.

### A Drain Hangs and the Node Stays Cordoned

Symptom: kured or a manual drain never finishes, and the node stays `SchedulingDisabled`.

A PodDisruptionBudget allows zero disruptions, usually because a single-replica workload has a budget requiring one available. List budgets and their allowed disruptions:

```console
$ kubectl get pdb -A
```

A budget with `0` under `ALLOWED DISRUPTIONS` is the blocker. Scale the workload to two replicas or fix the budget; do not force a drain on stateful workloads. After a timed-out drain, kured releases its lock, tries to uncordon the node and retries later. If the node stays `SchedulingDisabled`, read the uncordon error with `kubectl -n kured logs <kured-pod>`, fix its cause, and uncordon the node once the budget is fixed.

### Node Hangs at Boot Waiting for a Passphrase

Symptom: a node never rejoins after a reboot, and the console shows a LUKS passphrase prompt.

Likely causes, in order: the initramfs cannot reach any Tang server (network not up in early boot, a firewall change, Tang down); the TPM refused the key because PCR 7 changed (a firmware update, a new Secure Boot key, or a new MOK, the Machine Owner Key that the shim boot loader trusts); the initramfs was rebuilt without the Clevis module. Type the recovery passphrase to get the node up, then list its bindings:

```console
$ sudo clevis luks list -d /dev/<device>
```

Test whether Tang answers from the node:

```console
$ curl -sf http://tang1.example.test/adv
```

A JSON advertisement means Tang is reachable now, which points at early-boot networking: check for `rd.neednet=1` in `/proc/cmdline` and rerun `sudo dracut -fv --regenerate-all`. No answer points at Tang or the path. If only the TPM pin failed after a firmware update, rebind it with `sudo clevis luks regen -d /dev/<device> -s <slot>`. Apply firmware updates to one test node before the rest of the fleet.

### fapolicyd Blocks a Container Runtime

Symptom: after enforcing fapolicyd, pods stay in `ContainerCreating`, the kubelet logs `permission denied` running a CNI plugin, or the runtime fails to start.

Read the denials; each names the program and file:

```console
$ sudo ausearch -m FANOTIFY -ts recent -i
```

The usual finds are CNI plugins copied into `/opt/cni/bin` or a runtime or Kubernetes binary from a tarball. Confirm a file is absent from the trust database:

```console
$ sudo fapolicyd-cli --dump-db | grep /opt/cni/bin
```

Install from RPM where you can; otherwise run `fapolicyd-cli --file add <path> --trust-file <name>` and `fapolicyd-cli --update`. With `integrity` set to `sha256` or `ima`, the next upgrade of those files breaks again, so put the trust update in the same change as the upgrade.

### SSH Warns That a Rebuilt Node's Host Key Changed

Symptom: after you replace or reimage a node that kept its name or address, `ssh` stops with `WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!` and refuses to connect.

The new node generated new host keys, as it should, and your client still holds the old node's key for that name. The warning is also exactly what an attacker in the path would cause, so confirm the change was yours: compare the fingerprint the warning prints with the one the new node reports from its console or first-boot log:

```console
$ ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

When they match, remove the old entry from your known hosts file:

```console
$ ssh-keygen -R <node-name>
```

Connect again and accept the new key. If the node is also reached by address, remove that entry too. For a fleet, publish host keys from the build or first boot into your inventory, or sign them with an SSH certificate authority as [the SSH manual](/docs/ssh/#host-certificates) describes, so clients trust new nodes without a prompt. [Fix Host Keys After a Machine Is Rebuilt](/docs/ssh/#fix-host-keys-after-a-machine-is-rebuilt) in the same manual covers the client side in more detail.

### Pods Lose Cloud Credentials After Requiring IMDSv2

Symptom: right after requiring IMDSv2 or lowering the hop limit, a pod that calls the cloud API times out or finds no credentials.

The pod used the node's role through the metadata service, which a hop limit of 1 blocks behind a network hop. Confirm from the node, where a token request still works:

```console
$ curl -sf -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 60"
```

A token on the node and a timeout in the pod confirm the hop limit. Give the pod its own cloud identity, or raise the hop limit to 2 for that node pool and accept that every pod on it can reach the node's credentials.

## Choosing a Node OS

The choice is between controlling everything and having less to control:

| If You Need | Choose | What It Locks Down | What You Give Up |
| --- | --- | --- | --- |
| STIG evidence with vendor tooling, FIPS and long support | RHEL | SELinux enforcing, fapolicyd, crypto policies, SCAP content included | You harden and maintain everything; subscription cost |
| A familiar general-purpose base with long paid coverage | Ubuntu LTS with Pro | AppArmor, Livepatch, USG for CIS and STIG, ten years (fifteen with Legacy) | The same configuration burden; Pro for compliance tooling |
| A community base with no subscription | Debian | What you configure yourself | Vendor compliance tooling; a shorter window |
| Kubernetes only, smallest surface, API-only management | Talos Linux | No shell, SSH or passwords; signed read-only OS; Secure Boot and TPM disk keys | Host tooling, kube-bench node checks, non-Kubernetes workloads |
| A minimal container host with A/B updates, Kubernetes or not | Flatcar | Read-only `/usr` with dm-verity, A/B rollback, Ignition-only configuration | Packages; changes go through system extensions and reprovisioning |
| Container nodes on AWS or VMware with vendor updates | Bottlerocket | dm-verity root, SELinux always enforcing, no shell or interpreters | Bare metal Kubernetes support; host access only through control and admin containers |

A common split: an immutable OS for workers that run only pods, and RHEL or Ubuntu for nodes that must carry STIG evidence, run non-container agents, or sit under support contracts. Whichever you pick, most controls in this manual have an equivalent; on an immutable OS the equivalent is usually a setting rather than a script.

## Quick Reference

### Fleet Hardening Checklist

1. OS chosen per node role, with its support end date recorded.
2. Golden image from a pinned, checksum-verified base by a versioned Packer template; `packer validate` in CI.
3. Baseline baked in, every exception a commented variable or tailoring entry.
4. Image signed and verified before import; nodes report `/etc/node-image-version` and are replaced, not repaired.
5. Nightly drift scan with a tailoring file; failures alert.
6. Kubelet: anonymous off, `Webhook` authorization, read-only port 0, certificate rotation, `protectKernelDefaults` with its kernel settings, `seccompDefault`.
7. kube-bench on every node with a named benchmark; failures fixed in the image.
8. kured or the OS's update operator: one node at a time, in a window, with budgets that allow a disruption.
9. Disks bound with Clevis to Tang and the TPM; recovery passphrase and Tang keys backed up.
10. Secure Boot on; attestation where the threat model needs it.
11. fapolicyd enforcing on RHEL nodes, unpackaged binaries trusted deliberately.
12. No secrets in user data; IMDSv2 with hop limit 1 or metadata egress blocked; consoles and BMCs off by default and scoped.

### Commands

| Task | Command |
| --- | --- |
| Validate a template | `packer validate -var image_version=<v> .` |
| Build an image | `packer build -var image_version=<v> .` |
| Build with a debug log | `PACKER_LOG=1 PACKER_LOG_PATH=packer-debug.log packer build -var image_version=<v> .` |
| Sign an image | `cosign sign-blob --yes --key cosign.key --bundle <image>.sigstore.json <image>` |
| Verify an image before import | `cosign verify-blob --key cosign.pub --bundle <image>.sigstore.json <image>` |
| Write a tailoring file | `autotailor --unselect <rule> --tailored-profile-id <id> --output <file> <datastream> <profile>` |
| Generate an Ansible fix | `oscap xccdf generate fix --fix-type ansible --tailoring-file <file> --profile <id> --output <playbook> <datastream>` |
| Turn on the nightly drift scan | `systemctl enable --now oscap-drift.timer` |
| List failed rules from the drift scan | `journalctl -a -o cat -u oscap-drift.service --since yesterday \| grep -B3 'Result.*fail'` |
| Read a kubelet's live config | `kubectl get --raw "/api/v1/nodes/<node-name>/proxy/configz"` |
| Approve a kubelet serving certificate | `kubectl get csr`, check the request, then `kubectl certificate approve <csr-name>` |
| Run kube-bench once | `kubectl apply -n kube-bench -f https://raw.githubusercontent.com/aquasecurity/kube-bench/v0.17.0/job.yaml` |
| Read kube-bench output | `kubectl -n kube-bench logs job/kube-bench` |
| Install kured | `helm upgrade --install kured kubereboot/kured --version 6.1.0 -n kured --create-namespace -f kured-values.yaml` |
| Check kured | `kubectl -n kured rollout status daemonset/kured` |
| Show the kured lock holder | `kubectl -n kured get daemonset kured -o jsonpath='{.metadata.annotations.weave\.works/kured-node-lock}'` |
| Drain a node | `kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data --timeout=30m` |
| Return a node to service | `kubectl uncordon <node-name>` |
| Find a blocking disruption budget | `kubectl get pdb -A` |
| Start a Tang server | `systemctl enable --now tangd.socket` |
| List disk bindings | `clevis luks list -d /dev/<device>` |
| Rebind a failed pin | `clevis luks regen -d /dev/<device> -s <slot>` |
| Trust unpackaged binaries | `fapolicyd-cli --file add <path> --trust-file <name>`, then `fapolicyd-cli --update` |
| Read fapolicyd denials | `ausearch -m FANOTIFY -ts recent -i` |
| Require IMDSv2 | `aws ec2 modify-instance-metadata-options --instance-id <id> --http-tokens required --http-put-response-hop-limit 1 --http-endpoint enabled` |
| First boot finished on a new node | `cloud-init status --wait --long` |
| Find shared machine IDs in a batch | `for host in <hosts>; do ssh "$host" cat /etc/machine-id; done \| sort \| uniq -d` |
| Find shared SSH host keys in a batch | `for host in <hosts>; do ssh-keyscan -t ed25519 "$host" 2>/dev/null; done \| awk '{print $3}' \| sort \| uniq -d` |
| Regenerate host keys on a clone | `sudo rm -f /etc/ssh/ssh_host_*`, `sudo ssh-keygen -A`, restart the SSH server |
| Accounts with user ID 0 | `awk -F: '$3 == 0 {print $1}' /etc/passwd` |
| What one account may run with `sudo` | `sudo -l -U <user>` |
| Packages that need a reboot | `cat /var/run/reboot-required.pkgs`, `sudo needs-restarting -r` |
| Enter a disk passphrase over SSH at boot | `ssh -t -p 2222 root@<node-address> cryptroot-unlock` |
| Test a disk passphrase | `sudo cryptsetup open --test-passphrase /dev/<device>` |

## Sources

- [Packer documentation](https://developer.hashicorp.com/packer/docs) and [Packer releases](https://releases.hashicorp.com/packer/) (HCL templates, `init`, `fmt`, `validate`, post-processors; version 1.16.3)
- [Packer QEMU plugin](https://developer.hashicorp.com/packer/integrations/hashicorp/qemu), [Ansible plugin](https://developer.hashicorp.com/packer/integrations/hashicorp/ansible) and [Amazon plugin](https://github.com/hashicorp/packer-plugin-amazon) (`disk_image`, `cd_files`, `galaxy_file`, `imds_support`)
- [Ubuntu cloud images](https://cloud-images.ubuntu.com/releases/noble/) (dated releases and `SHA256SUMS`)
- [cloud-init CLI reference](https://docs.cloud-init.io/en/latest/reference/cli.html) (`clean --machine-id`, `collect-logs` contents)
- [ComplianceAsCode content](https://github.com/ComplianceAsCode/content) and [0.1.83 release](https://github.com/ComplianceAsCode/content/releases/tag/v0.1.83) (profiles, generated playbooks, STIG versions)
- [OpenSCAP manual pages](https://github.com/OpenSCAP/openscap/tree/main/utils) (`--remediate`, fix types, tailoring, `autotailor`)
- [Ansible Lockdown UBUNTU24-CIS](https://github.com/ansible-lockdown/UBUNTU24-CIS) and [Ansible Lockdown organization](https://github.com/ansible-lockdown) (cautions, variables, tags, releases)
- [Kubelet configuration reference](https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/) and [types.go at v1.37.4](https://github.com/kubernetes/kubernetes/blob/v1.37.4/staging/src/k8s.io/kubelet/config/v1beta1/types.go) (field defaults)
- [Kubelet TLS bootstrapping](https://kubernetes.io/docs/reference/access-authn-authz/kubelet-tls-bootstrapping/) (serving certificates are not auto-approved)
- [Kubelet configuration file](https://kubernetes.io/docs/tasks/administer-cluster/kubelet-config-file/) and [reconfiguring a kubeadm cluster](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-reconfigure/) (`--config-dir`, `configz`, the `kubelet-config` ConfigMap)
- [Kubelet kernel tunables in source](https://github.com/kubernetes/kubernetes/blob/v1.37.4/pkg/kubelet/cm/container_manager_linux.go) (the six values `protectKernelDefaults` checks)
- [kube-bench repository](https://github.com/aquasecurity/kube-bench) and [v0.17.0 job manifest](https://github.com/aquasecurity/kube-bench/blob/v0.17.0/job.yaml) (benchmark mapping, node checks, output format)
- [CIS Kubernetes Benchmarks](https://www.cisecurity.org/benchmark/kubernetes) (version 2.1.0) and [CIS Debian benchmarks](https://www.cisecurity.org/benchmark/debian_linux)
- [RKE2 CIS hardening guide](https://docs.rke2.io/security/hardening_guide) and [k3s CIS hardening guide](https://docs.k3s.io/security/hardening-guide) (`profile: cis`, host steps, settings)
- [kured configuration](https://kured.dev/docs/configuration/), [`kured/kured` on Artifact Hub](https://artifacthub.io/packages/helm/kured/kured) and [kured on cncf.io](https://www.cncf.io/projects/kured/) (window, lock, sentinel command, chart 6.1.0, Sandbox status)
- [Flatcar update strategies](https://www.flatcar.org/docs/latest/updates-releases/releases/update-strategies/), [disk layout](https://www.flatcar.org/docs/latest/devguide/sdk-disk-partitions/), [releases](https://www.flatcar.org/releases) and [Flatcar on cncf.io](https://www.cncf.io/projects/flatcar/) (A/B `/usr`, dm-verity, update operator, Incubating status)
- [Talos philosophy](https://docs.siderolabs.com/talos/v1.14/learn-more/philosophy), [disk encryption](https://docs.siderolabs.com/talos/v1.14/configure-your-talos-cluster/storage-and-disk-management/disk-encryption) and [Secure Boot](https://docs.siderolabs.com/talos/v1.14/platform-specific-installations/bare-metal-platforms/secureboot) (no shell or SSH, SquashFS, PCR 7 and 11)
- [Bottlerocket repository](https://github.com/bottlerocket-os/bottlerocket) and [security features](https://github.com/bottlerocket-os/bottlerocket/blob/develop/SECURITY_FEATURES.md) (variants, dm-verity, SELinux, control and admin containers)
- [RHEL life cycle](https://access.redhat.com/support/policy/updates/errata) and [RHEL 10.3 and 9.9 announcement](https://developers.redhat.com/articles/2026/11/11/new-for-developers-in-rhel-10-3-and-9-9) (support phases, release date)
- [Ubuntu release cycle](https://ubuntu.com/about/release-cycle) and [Ubuntu Pro](https://ubuntu.com/pro) (5, 10 and 15 year coverage; free tier)
- [Debian releases](https://www.debian.org/releases/) (Debian 13.8, Debian 12 LTS end)
- [Clevis](https://github.com/latchset/clevis) and [Tang](https://github.com/latchset/tang) (pins, `sss` thresholds, Tang socket and key rotation)
- [RHEL 10 policy-based decryption](https://docs.redhat.com/en/documentation/Red_Hat_Enterprise_Linux/10/html/security_hardening/configuring-automated-unlocking-of-encrypted-volumes-by-using-policy-based-decryption) (`clevis-dracut`, `hostonly_cmdline`, `rd.neednet=1`)
- [Keylime on cncf.io](https://www.cncf.io/projects/keylime/) (remote attestation, Sandbox status)
- [Debian `dropbear-initramfs` README](https://salsa.debian.org/debian/dropbear/-/blob/master/debian/dropbear-initramfs.README.Debian) and [cryptsetup(8)](https://man7.org/linux/man-pages/man8/cryptsetup.8.html) (pre-boot SSH server, `cryptroot-unlock`, `--test-passphrase`)
- [ssh-keygen(1)](https://man.openbsd.org/ssh-keygen.1) and [ssh-keyscan(1)](https://man.openbsd.org/ssh-keyscan.1) (`-A` host key generation, `-R`, scanning host keys)
- [machine-id(5)](https://www.freedesktop.org/software/systemd/man/latest/machine-id.html) (why each clone needs its own ID)
- [fapolicyd](https://github.com/linux-application-whitelisting/fapolicyd) (trust sources, debugging, `fapolicyd-cli`, `watch_fs` and `integrity`)
- [EC2 instance metadata options](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-IMDS-existing-instances.html) and [accessing instance metadata](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instancedata-data-retrieval.html) (IMDSv2, hop limit, containers, `MetadataNoToken`)
- [EC2 Serial Console access](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configure-access-to-serial-console.html) (off by default, IAM scoping, password-based user)
