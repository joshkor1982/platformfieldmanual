---
title: "Linux Hardening Field Manual"
description: "Lock down a Linux host that runs containers: accounts, SSH, firewall, mandatory access control, audit, updates, integrity, encryption, logging and a CIS self-check, on Ubuntu and RHEL."
sidebar:
  label: "Linux Hardening"
  order: 66
---

Download the [Linux Hardening PDF](/field-manuals/linux_hardening.pdf) for offline use, the [EPUB](/field-manuals/epub/linux_hardening.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#linux-hardening-field-manual).

## About This Manual

This manual shows you how to lock down one Linux host that runs containers, from accounts and SSH through the firewall, audit, encryption and log forwarding, and ends with a checklist you can run on every new host. It assumes you can manage services and read the journal, as taught in the [Linux and systemd Field Manual](/docs/linux_systemd/), and use SSH, as taught in the [SSH Field Manual](/docs/ssh/). Cluster-wide security, golden images, STIG scans and runtime threat detection have their own manuals, linked where this one meets them.

To harden a new host, read [Decide What You Defend](#decide-what-you-defend) and work down, or run the [Hardening Checklist](#hardening-checklist) if you know the steps; if a change locked you out or broke a service, go to [Failure Modes and Fixes](#failure-modes-and-fixes). Commands, keys and defaults were checked on 2026-12-09 against the upstream manual pages, the kernel documentation, the Ubuntu and Red Hat documentation and the CIS benchmark listings. The manual covers **Ubuntu** 24.04 LTS and 26.04 LTS (26.04 ships OpenSSH 10.2, systemd 259, Linux 7.0, sudo-rs as the default `sudo` and chrony as the default time daemon) and **RHEL** 9.9 and 10.3 (both released 2026-11-11 with OpenSSH 9.9p1). Commands that need root use `sudo`; where the families differ, the Ubuntu command comes first.

Print the release you are on before you start:

```console
$ cat /etc/os-release
```

## Purpose and Scope

Hardening a host means three things: removing ways in, shrinking what an intruder can do after getting in, and keeping evidence of what happened. Defaults differ by distribution and image. RHEL turns on firewalld and SELinux; Ubuntu turns on AppArmor but leaves ufw inactive; either may allow password logins, expose every port a package opens and keep logs only on the machine an attacker would want to clean up. Start by taking an inventory of what your image already does: its accounts, listening services, firewall, mandatory access control and logging. List the listening sockets and the processes behind them:

```console
$ sudo ss -tulpn
```

A concrete example shows how the layers work together. An attacker steals a developer's laptop and finds an SSH key. On a hardened host the key alone gets nowhere from outside the management network, because the firewall drops SSH from other addresses. From inside that network, the account has no `sudo` rule that grants every command, so the attacker cannot reach root. If they find another way, mandatory access control confines the compromised service, the audit log records the programs they run as root, and those records have already been shipped to a collector the attacker cannot reach. The figure shows these layers on one host.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/linux_hardening-light.svg" alt="One hardened container host in three lanes: outside, the host, and the log collector. Every inbound connection to a host service meets the nftables firewall on the host first, and its policy is drop. An attacker on the internet with a stolen key is dropped on port 22. 1, an admin in the management range, 192.0.2.0/24, passes the firewall on port 22. 2, the connection reaches sshd, which accepts keys only, for members of the AllowGroups group. The container runtime is confined by AppArmor or SELinux. auditd records programs run as root with the login user ID (auid) and hands the records to rsyslog, which forwards them over TLS on port 6514 to a log collector on another machine." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/linux_hardening-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The same SSH port is dropped for the attacker and open for the admin, because the firewall decides by source address before sshd sees the connection. The evidence path runs the other way: audit records leave the host over TLS as they are written.</figcaption>
</figure>

A few terms recur. **Least privilege** means each account and process gets only the access its job needs. **Mandatory access control** (MAC) is a kernel policy, AppArmor on Ubuntu and SELinux on RHEL, that confines programs even when they run as root. The **audit subsystem** (`auditd`) records security-relevant system calls. A **CIS Benchmark** is a published hardening baseline from the Center for Internet Security that scanners check a host against. A **container runtime** (Docker, containerd, Podman) is the service that starts and stops containers on the host.

Many steps here can lock you out of the host you are hardening. Each one carries a warning and a recovery path. One rule applies to all of them: keep a second session open, on the console or over SSH, until a fresh connection has proven the change.

## Decide What You Defend

Hardening starts with a **threat model**: a short written list of what you defend, from whom, and what risks you accept. Write it once per fleet. Every later section closes one of the gaps it names.

What you defend on a host that runs containers:

- The host kernel, which every container shares. A container that escapes through a kernel bug controls the host.
- The container runtime socket, the local file through which you send the runtime commands. Anyone who can talk to it can start a privileged container and take full control of the host.
- Credentials at rest: SSH keys, kubeconfig files (Kubernetes credentials), registry tokens, cluster join tokens, and the disk itself if the host is stolen or decommissioned carelessly.
- The audit trail. An attacker who can edit or stop logging can hide.

Who you defend against, in the order you usually meet them:

- Internet scanners, and automated login attempts with leaked username and password lists, against SSH and exposed cluster ports.
- A compromised workload trying to reach the runtime socket, the kubelet (the Kubernetes agent on each node), the cloud metadata service or another node.
- A person with a valid login doing more than their role allows, by accident or on purpose.
- Someone with physical access to the disk.

What you accept: containers share the kernel, so you do not get virtual machine isolation, and the runtime runs as root unless you run it rootless (as an ordinary user, covered in [Container Host Specifics](#container-host-specifics)).

## Lock Down Accounts and `sudo`

Accounts come first because every other control assumes you know who did what. Nobody logs in as root, every person has their own account, and privilege comes through `sudo` rules that name commands. Shared accounts destroy the audit trail, because every action looks like the same person. A `sudo` rule that grants `ALL` gives full root access, so it is not a restriction.

Start by finding the accounts that can log in with a password. Each line of `/etc/shadow` holds an account's password hash; a hash that starts with `!` or `*` means the password is locked. List accounts whose password field holds a usable hash:

```console
$ sudo awk -F: '$2 !~ /^[!*]/ {print $1}' /etc/shadow
```

The kernel treats any account with user ID (UID) 0 as root, whatever its name. Find accounts with UID 0 other than root:

```console
$ awk -F: '$3 == 0 && $1 != "root"' /etc/passwd
```

Find accounts with an empty password field:

```console
$ sudo awk -F: '$2 == ""' /etc/shadow
```

Lock the root password. `sudo` still works afterward. Rescue and emergency mode at the console start `sulogin`, which by default refuses a locked root account. Before you lock it, confirm you have another way to get a root shell at the console, such as a boot loader entry that starts a shell:

```console
$ sudo passwd -l root
```

`sudo passwd -S root` then reports the password as locked: `L` on Ubuntu, `LK` on RHEL.

:::caution
`passwd -l` and `usermod -L` lock the password only. An account with a key in `authorized_keys` still logs in over SSH. To lock an account outright, also set an expiry date in the past.
:::

Lock an unused account completely, password and expiry together:

```console
$ sudo usermod -L -e 1 <user>
```

Give a service account no login shell:

```console
$ sudo usermod -s /usr/sbin/nologin <user>
```

Set a maximum password age for an existing user; values in `/etc/login.defs` apply only to accounts created later, and `chage -l <user>` shows the current aging:

```console
$ sudo chage -M 365 <user>
```

Password rules and lockouts come from PAM (Pluggable Authentication Modules), the library stack that every login program calls to check a user. Password quality comes from the `pam_pwquality` module, configured in `/etc/security/pwquality.conf`. Set the few values below and leave the credit settings alone, because a long password resists guessing better than a short complex one:

```ini
minlen = 14
minclass = 2
dictcheck = 1
usercheck = 1
enforce_for_root
```

Lockout after repeated failures comes from `pam_faillock`, configured in `/etc/security/faillock.conf`. On RHEL, turn it on with `sudo authselect enable-feature with-faillock`; on Ubuntu, add the `preauth`, `authfail` and `authsucc` lines to the PAM auth stack as `pam_faillock(8)` shows. These values lock an account for 15 minutes (900 seconds) after 5 failures within 15 minutes:

```ini
deny = 5
unlock_time = 900
fail_interval = 900
```

`faillock --user <user>` shows the failure records. Clear them after a legitimate lockout:

```console
$ sudo faillock --user <user> --reset
```

Put `sudo` rules in `/etc/sudoers.d/`, one file per role. The directory is read through `@includedir`, which skips file names that contain a dot or end in `~`, so name files without an extension. A rule names who, on which hosts, as whom, and what. In this example, members of `cluster-ops` may restart containerd as root, and members of `cluster-admins` may run anything:

```text
Cmnd_Alias CONTAINER_OPS = /usr/bin/systemctl restart containerd
%cluster-ops ALL = (root) CONTAINER_OPS
%cluster-admins ALL = (ALL) ALL
```

A command listed with arguments, like `systemctl restart containerd`, matches only those exact arguments. A command listed with no arguments matches every argument. A rule that names `/usr/bin/journalctl` alone therefore also permits `journalctl --rotate` and `journalctl --vacuum-size=1K`, which archive and delete the logs you keep as evidence. Give read access to the journal through a group instead: members of `systemd-journal` read the whole system journal with plain `journalctl` and cannot delete it. Add an operator to the group:

```console
$ sudo usermod -aG systemd-journal <user>
```

After the user logs in again, `journalctl -n 5` run as that user shows system entries, and `sudo -l -U <user>` no longer lists `journalctl`. The `adm` and `wheel` groups also read the journal, but they carry other privileges on most distributions, so do not use them for a read-only role.

Edit the file through `visudo`, which refuses to save a file with a syntax error. Check an existing file without editing it:

```console
$ sudo visudo -c -f /etc/sudoers.d/cluster-ops
```

Print what `sudo` lets a user run:

```console
$ sudo -l -U <user>
```

:::note
Ubuntu 26.04 ships sudo-rs as the default `sudo`, with classic sudo still installable. sudo-rs reads the same `sudoers` syntax and `/etc/sudoers.d/`, always resets the environment, logs only through syslog and does not record sessions: `Defaults logfile` and `Defaults log_output` are not supported. Classic `sudo` on RHEL accepts `Defaults log_output` for session recording under `/var/log/sudo-io`. Check which one you have with `sudo --version` before copying a `Defaults` line between fleets.
:::

Restrict `su` to one group so a stolen password alone cannot reach root: `auth required pam_wheel.so use_uid` in `/etc/pam.d/su` limits it to the `wheel` group, and `group=<name>` names another.

## SSH Hardening

With accounts in order, close the main remote way into the host. The goal is keys only, no root login, a named group of who may connect, and the distribution's algorithm defaults. The [SSH Field Manual](/docs/ssh/) explains each `sshd_config` keyword and key management; this section turns them into a fleet baseline you can roll out without locking yourself out.

:::caution
A wrong `sshd_config` locks you out of every host that gets it. Before each change, open a second SSH session and leave it connected, test the configuration with `sshd -t`, and know how to reach the console if both sessions die: the hypervisor console, the server's management controller (IPMI, see the [Servers and Out-of-Band Management Field Manual](/docs/servers_oob/)) or the cloud serial console.
:::

Both families include `/etc/ssh/sshd_config.d/*.conf` at the top of `sshd_config`, and for most keywords sshd keeps the first value it reads. A drop-in therefore overrides the main file, and a drop-in named `00-` takes priority over the `50-cloud-init.conf` that cloud images ship. Two exceptions matter here. List keywords such as `AllowGroups` and `AllowUsers` append: every instance in any file adds to the list, so a later `AllowGroups` line can widen your `ssh-users` group rather than being ignored. And a `Match` block can change the policy for the connections it matches. Write `/etc/ssh/sshd_config.d/00-hardening.conf`:

```text
PermitRootLogin no
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
AllowGroups ssh-users
MaxAuthTries 3
LoginGraceTime 20
X11Forwarding no
LogLevel VERBOSE
```

Use `AllowGroups` rather than `AllowUsers` so that adding a person is a group change you can audit, not a configuration edit on every host. Create the group and add your own account before you restart, or you are the first person locked out.

Leave the algorithm lists at the defaults. Upstream OpenSSH has defaulted to a post-quantum hybrid key exchange since 9.0 and to `mlkem768x25519-sha256` since 10.0, with AES-GCM and ChaCha20 ciphers. A hand-written `Ciphers` or `KexAlgorithms` line freezes today's list and silently excludes better algorithms when the package upgrades. On RHEL, the system-wide crypto policy sets the SSH algorithms; change it with `update-crypto-policies` rather than in `sshd_config`. Pin algorithms only when a compliance document names them, and review the pin at every OS release. The [Cryptography Field Manual](/docs/cryptography/) explains the algorithms.

Check the configuration for errors:

```console
$ sudo sshd -t
```

Print the effective value of one keyword, after all includes:

```console
$ sudo sshd -T | grep -i permitrootlogin
```

A bare `sshd -T` shows the settings outside any `Match` block. To see what one connection gets, pass its details with `-C`; run it for each access path you rely on, and check that `allowgroups` lists only the groups you expect:

```console
$ sudo sshd -T -C user=<user>,host=<client-hostname>,addr=<client-ip> | grep -iE 'allowgroups|allowusers|permitrootlogin|passwordauthentication'
```

Restart the daemon; established sessions survive, so your second session stays up. On Ubuntu:

```console
$ sudo systemctl restart ssh
```

On RHEL:

```console
$ sudo systemctl restart sshd
```

Now prove the change from a new connection before you close anything. Open a new session with your key, then confirm a password attempt is refused:

```console
$ ssh -o PubkeyAuthentication=no -o PreferredAuthentications=password <user>@<host>
```

Expected result: `Permission denied (publickey)`.

Keep `authorized_keys` files strict. With the default `StrictModes yes`, sshd ignores a key file that others can write; keep `~/.ssh` at mode 700 and the file at 600. Restrict what an automation key may do with options in front of the key. In this line, `restrict` turns off forwarding and terminal allocation, `from=` accepts the key only from the given range, and `command=` runs one fixed program whatever the client asks for:

```text
restrict,from="192.0.2.0/24",command="/usr/local/bin/backup-pull" ssh-ed25519 AAAA... backup@ci
```

:::note
Ubuntu 22.10 and later start sshd through socket activation (`ssh.socket`). A systemd generator copies `Port` and `ListenAddress` from `sshd_config` into the socket unit, so after changing either, run `sudo systemctl daemon-reload` and `sudo systemctl restart ssh.socket`, or the host keeps listening on the old port. [sshd Still Listens on the Old Port](#sshd-still-listens-on-the-old-port) shows how to check.
:::

### Throttle Repeated Failures

Keys stop password guessing, but scanners still fill the log and use up connection slots. OpenSSH 9.8 and later include `PerSourcePenalties`, which throttles source addresses that keep failing authentication and is on by default upstream. That covers Ubuntu 25.04 and later (26.04 ships 10.2), RHEL 10 and RHEL 9.8 and later (9.9p1). Confirm it on your host:

```console
$ sudo sshd -T | grep -i persourcepenalties
```

On Ubuntu 24.04, which ships OpenSSH 9.6, add fail2ban or sshguard instead. fail2ban reads the journal and bans the source in the firewall; create `/etc/fail2ban/jail.local`:

```ini
[DEFAULT]
bantime = 1h
findtime = 10m
maxretry = 5
ignoreip = 127.0.0.1/8 ::1 192.0.2.0/24

[sshd]
enabled = true
backend = systemd
```

Put your management range in `ignoreip`, or a mistyped password from your own jump host bans your whole team. Show the jail's state, including the banned list:

```console
$ sudo fail2ban-client status sshd
```

`sudo fail2ban-client set sshd unbanip <address>` lifts a ban. sshguard does the same job with a smaller footprint; its `LOGREADER` setting in `sshguard.conf` takes a `journalctl` command and its `BACKEND` setting names the firewall helper (for example the nftables one). Run one of the two, not both.

### Add a Second Factor

A stolen key is still a working key. `libpam-google-authenticator` (Ubuntu) or `google-authenticator` (from EPEL, Extra Packages for Enterprise Linux, on RHEL) adds a time-based one-time code (TOTP) from a phone app as a second factor. Each user runs `google-authenticator` once, the PAM `sshd` stack gets `auth required pam_google_authenticator.so`, and sshd needs `KbdInteractiveAuthentication yes` plus `AuthenticationMethods publickey,keyboard-interactive` so the key is checked first and the code second. Test it on one host with the module's `nullok` option, so users without a code are not locked out yet, before you roll it to a fleet.

## Close Ports With the Firewall

SSH is now locked down, but every other listening port is still reachable. The host firewall closes them: it denies inbound traffic to host services by default, accepts SSH from the management range only, accepts the cluster ports a node needs, and logs and drops everything else. It does not filter traffic to containers; [Published Container Ports Bypass the Host Firewall](#published-container-ports-bypass-the-host-firewall) explains why and what covers them. On Ubuntu, write nftables rules directly; on RHEL, use firewalld, which writes nftables rules for you. The [Networking Field Manual](/docs/networking/) covers both tools in general.

:::caution
A ruleset that lacks your management range or the SSH port drops your own session and every session after it. Before the first load, open a console you can reach without the network, and check the file with `nft -c -f` so a syntax error cannot leave the host half-configured. Keep the loopback and established-connection rules; without them, DNS, the cluster and your own session break.
:::

Ubuntu installs ufw (Uncomplicated Firewall) as its default frontend. Two firewall managers on one host overwrite each other's rules, so disable ufw before you load your own ruleset:

```console
$ sudo ufw disable
```

Write `/etc/nftables.conf`. One `inet` table covers IPv4 and IPv6, and the input chain drops by default and logs what it drops at a bounded rate:

```text
#!/usr/sbin/nft -f
table inet filter                          # <1>
delete table inet filter

define mgmt = { 192.0.2.0/24 }             # <2>
define nodes = { 198.51.100.0/24 }         # <3>
define node_tcp = { 6443, 2379-2380, 10250, 10256 }

table inet filter {
  chain input {
    type filter hook input priority 0;
    policy drop;                           # <4>
    ct state vmap { established : accept,
      related : accept, invalid : drop }
    iifname lo accept
    icmp type echo-request limit rate 5/second accept
    icmpv6 type { nd-neighbor-solicit,
      nd-router-advert, nd-neighbor-advert } accept
    ip saddr $mgmt tcp dport 22 accept     # <5>
    ip saddr $nodes tcp dport $node_tcp accept  # <6>
    ip saddr $nodes tcp dport 30000-32767 accept
    ip saddr $nodes udp dport 30000-32767 accept
    limit rate 10/minute log prefix "nft-drop: " counter
    counter drop                           # <7>
  }
}
```

- `<1>` Declaring the table and then deleting it replaces only your own table on every reload. The common `flush ruleset` line instead wipes every table on the host, including the ones Docker, kube-proxy, the CNI plugin and fail2ban created, and cuts container traffic until they restart.
- `<2>` The addresses allowed to reach SSH. Never leave this as the whole internet.
- `<3>` The node and control plane addresses. The CNI (Container Network Interface) plugin connects pods across nodes; one that uses an overlay network adds its own ports, so check its documentation.
- `<4>` `policy drop` is the default deny; every rule below it is an exception.
- `<5>` SSH only from management. The usual setup is a jump host (one hardened host that administrators connect through) in this range.
- `<6>` The Kubernetes defaults: API server 6443, etcd 2379-2380, kubelet 10250, kube-proxy 10256, then the NodePort range 30000-32767 (ports Kubernetes opens on every node to expose a service). The NodePort lines decide only traffic delivered to the host itself; NodePort traffic forwarded to a pod bypasses this chain, as the last part of this section explains. A container host outside a cluster deletes these lines.
- `<7>` The line above logs what reaches the bottom, rate limited so a scan cannot fill the journal; the prefix is what you search for later. Then the packet is counted and dropped.

The ruleset has no `forward` chain, and that is deliberate. Docker and CNI plugins install their own forward rules in their own tables. A drop verdict in any base chain is final, so a `policy drop` forward chain in your table overrides their accepts and cuts container traffic. Leave forwarding to the runtime.

Check the file without applying it:

```console
$ sudo nft -c -f /etc/nftables.conf
```

Apply it:

```console
$ sudo nft -f /etc/nftables.conf
```

From your second session, confirm you can still connect, then load the ruleset at every boot:

```console
$ sudo systemctl enable --now nftables
```

Check what the unit does when it stops or reloads before you ever restart it on a running host:

```console
$ systemctl cat nftables
```

Debian's packaged unit, for example, runs `nft flush ruleset` as its `ExecStop` action, so `systemctl restart nftables` or `systemctl stop nftables` deletes every table on the host, including the runtime's and the CNI plugin's, whatever your file contains. Where the stop action flushes, apply changes with `sudo nft -f /etc/nftables.conf` or `sudo systemctl reload nftables` (after confirming `ExecReload` loads only your file), and never restart the unit on a host with running containers.

`sudo nft -a list ruleset` prints the live ruleset with handles and counters. Read what was dropped in the last hour:

```console
$ sudo journalctl -k --since -1h -g 'nft-drop'
```

On RHEL, firewalld is the manager. It groups interfaces into zones, each with its own rules, and the `public` zone is the default. Print what it currently allows:

```console
$ sudo firewall-cmd --list-all
```

The equivalent of the ruleset above removes the open SSH service, allows SSH from management through a rich rule, opens the cluster ports to the cluster range and logs drops. Each `--permanent` change takes effect at the reload, so your current session survives until then. Remove the open SSH service:

```console
$ sudo firewall-cmd --permanent --remove-service=ssh
```

Allow SSH from management:

```console
$ sudo firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="192.0.2.0/24" service name="ssh" accept'
```

Allow one cluster port from the cluster range; repeat for 2379-2380, 10250, 10256 and 30000-32767 (TCP and UDP):

```console
$ sudo firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="198.51.100.0/24" port port="6443" protocol="tcp" accept'
```

Log denied packets:

```console
$ sudo firewall-cmd --set-log-denied=all
```

Apply the permanent configuration, keeping connection state:

```console
$ sudo firewall-cmd --reload
```

Confirm from the second session. `firewall-cmd --get-active-zones` shows which interface sits in which zone; a node with two network interfaces often has its cluster interface in the wrong one. `firewall-cmd --runtime-to-permanent` keeps runtime changes you made while testing.

### Published Container Ports Bypass the Host Firewall

The nftables `input` chain in this section, like the firewalld rules above, filters only packets addressed to a socket on the host itself. When Docker publishes a container port, or kube-proxy serves a NodePort for a pod, the packet's destination is rewritten to the container's address before the input hook, so it takes the forward path and the input rules never see it. A port you publish with `docker run -p 8080:80` is therefore reachable from every address, whatever the input rules say. On RHEL, Docker also puts its bridge interfaces in a firewalld zone named `docker` whose target is `ACCEPT`. Control those ports where they are created: bind a published port to one address (`-p 192.0.2.10:8080:80`), use the filtering hooks your runtime documents (Docker's packet filtering and firewall documentation in Sources), and use Kubernetes network policy or your CNI plugin's policy for pods.

Test the boundary from a machine outside the management range rather than trusting the ruleset. SSH must time out:

```console
$ nc -vz -w 3 <host> 22
```

Repeat the test against every published container port and NodePort the host serves. Any port that answers is open to that network; if it should not be, close it at the runtime, the CNI plugin or the network boundary.

## Mandatory Access Control

The firewall limits who can reach a service; mandatory access control limits what the service can touch once reached. Keep AppArmor (Ubuntu) and SELinux (RHEL) enforcing. When something is denied, read the denial and fix the policy. Do not turn MAC off to make a service start: that removes the protection from every service on the host.

### AppArmor on Ubuntu

Show what is loaded and in which mode:

```console
$ sudo aa-status
```

A profile is the AppArmor policy for one program. Profiles live in `/etc/apparmor.d/`, usually named after the binary's path with `/` replaced by `.` (for example `usr.sbin.chronyd`). Ubuntu 24.04 and later ship many more profiles, including ones that gate unprivileged user namespaces; a program that stops working after an upgrade has usually met one.

Read recent denials. They arrive as kernel messages tagged `apparmor="DENIED"`, with `profile=` naming the policy and `name=` the path it wanted:

```console
$ sudo journalctl -k --since -1h -g 'apparmor="DENIED"'
```

With auditd installed, the same events also land in the audit log, where `sudo ausearch -m AVC -ts recent` finds them. Fix a denial without disabling the profile: put the profile in complain mode, exercise the program, let `aa-logprof` turn the logged events into rules you approve one by one, then return it to enforce mode. Switch to complain mode:

```console
$ sudo aa-complain /usr/sbin/<program>
```

Build rules from the logged events:

```console
$ sudo aa-logprof
```

Enforce again:

```console
$ sudo aa-enforce /usr/sbin/<program>
```

Ubuntu's packaged profiles end with an include of `local/<profile-name>`; put your additions in `/etc/apparmor.d/local/` so a package upgrade does not overwrite them, and check the profile's last lines to confirm the include is there. Reload one profile after editing:

```console
$ sudo apparmor_parser -r /etc/apparmor.d/<profile-name>
```

### SELinux on RHEL

SELinux gives every process and file a label (its context), and the policy says which process labels, called domains or types, may touch which file labels. Print the mode; the only acceptable answer on a production host is `Enforcing`:

```console
$ getenforce
```

The persistent setting is `SELINUX=enforcing` in `/etc/selinux/config`. Setting `disabled` there no longer turns SELinux fully off on current RHEL; a host that must boot without it uses the `selinux=0` kernel parameter, and you should not have one.

SELinux records each denial as an AVC (access vector cache) message in the audit log. Read recent denials with user and context names resolved:

```console
$ sudo ausearch -m AVC,USER_AVC -ts recent -i
```

Get a plain-language explanation; this needs the `setroubleshoot-server` package:

```console
$ sudo sealert -a /var/log/audit/audit.log
```

Most denials have one of three fixes, and a custom policy module is the last option, not the first. A service listening on a port the policy does not know needs the port added to the right type (use `-m` instead of `-a` when `semanage port -l` shows the port already assigned to another type):

```console
$ sudo semanage port -a -t http_port_t -p tcp <port>
```

Files in an unusual location carry the wrong label. Set the labeling rule:

```console
$ sudo semanage fcontext -a -t container_file_t "/srv/volumes(/.*)?"
```

Then apply it to the files:

```console
$ sudo restorecon -Rv /srv/volumes
```

A behavior the policy already anticipates sits behind a boolean; `-P` makes the change persistent:

```console
$ sudo setsebool -P container_manage_cgroup on
```

When none of those apply, generate a module from the denials since the last policy load and read it before you install it. `audit2allow` warns that its output can allow more than you intend:

```console
$ sudo audit2allow -a -l -M local
```

Install the module after reading `local.te`:

```console
$ sudo semodule -i local.pp
```

:::caution
`setenforce 0` turns enforcement off for the whole host until the next boot and stops protecting every other service while you debug one. Make one domain permissive instead; the rest of the host stays enforced and the domain still logs what would have been denied. A domain is a type, not a process: every process running in it loses confinement, and many workloads can share one. Every container started with the default label runs as `container_t`, for example.
:::

Before you relax a domain, list the processes that run in it, so you know what the change exposes:

```console
$ ps -eZ | grep <domain>_t
```

Where you can, reproduce the denial on a test host instead. If you must relax it in production, keep the window short and note when you will revert it. Make the domain permissive while you collect denials:

```console
$ sudo semanage permissive -a <domain>_t
```

Remove the exception and confirm the domain no longer appears in `sudo semanage permissive -l`:

```console
$ sudo semanage permissive -d <domain>_t
```

`restorecon -nvr <path>` reports mislabeled files under a path without changing anything; run it before you blame the policy.

## Record Privileged Actions With `auditd`

The sections so far prevent attacks; this one records evidence. auditd records security-relevant system calls: changes to `sudo` rules, writes under `/etc`, and the programs that logged-in users start as root. Each record carries the **audit user ID** (`auid`), the UID the person logged in with, which stays the same after `sudo` or `su`. That is how a root action traces back to a person.

Install the package (`auditd` on Ubuntu, `audit` on RHEL). Rules live as files in `/etc/audit/rules.d/`, which `augenrules` merges in natural sort order. The package ships a base file there that already sets `-D` (delete the rules loaded before), `-b` (the kernel backlog) and `-f` (what to do on an audit failure); read the files in the directory before you add yours. When `augenrules` merges them, it moves the last `-D` to the top of the result and the last `-e` to the end, and keeps only the last `-b` and `-f`, so one stray line in any file changes the whole policy.

Write rules for what the host actually runs. Check which runtime configuration directories and sockets exist:

```console
$ ls -d /etc/docker /etc/containerd /run/docker.sock /run/containerd/containerd.sock
```

Each rule ends with `-k <key>`, a label you search for later. Write `/etc/audit/rules.d/50-hardening.rules`, keeping only the runtime lines for paths that exist:

```text
-a always,exit -F arch=b64 -S execve -S execveat -F euid=0 -F auid>=1000 -F auid!=unset -k priv_cmd
-a always,exit -F arch=b32 -S execve -S execveat -F euid=0 -F auid>=1000 -F auid!=unset -k priv_cmd

-a always,exit -F arch=b64 -F path=/etc/sudoers -F perm=wa -k sudoers
-a always,exit -F arch=b64 -F dir=/etc/sudoers.d -F perm=wa -k sudoers
-a always,exit -F arch=b64 -F dir=/etc -F perm=wa -k etc_changes

-a always,exit -F arch=b64 -F dir=/etc/docker -F perm=wa -k runtime_config
-a always,exit -F arch=b64 -F dir=/etc/containerd -F perm=wa -k runtime_config
-a always,exit -F arch=b64 -F path=/run/docker.sock -F perm=a -k runtime_sock
```

What each group does, top to bottom:

- The `priv_cmd` rules record programs started with root as the effective user by a session whose login UID is 1000 or above: commands run through `sudo` or `su`, and setuid programs (programs that run as their owner, usually root, whoever starts them). `execve` and `execveat` are the two system calls that start a program. `auid>=1000` selects human accounts, and `auid!=unset` skips system services that never logged in. x86_64 needs both the b64 and b32 rules because system call numbers differ between the two tables.
- The `sudoers` and `etc_changes` rules are the system call form of a file watch. `perm=wa` means write and attribute change. `auditctl(8)` requires the `arch` field before `perm` (and before `-S`), so it knows which system call table to use. These lines cover 64-bit programs; on a host that runs 32-bit programs, add each one again with `arch=b32`. `dir=` watches a whole tree, and `/etc` is noisy during package upgrades; see [Audit Log Fills the Disk](#audit-log-fills-the-disk) if it produces too many records.
- The `runtime_config` rules record changes to the runtime's configuration, and the `runtime_sock` rule records changes to the socket's owner or mode, such as someone making the Docker socket world-writable. A `path=` rule follows the name, so it still covers a socket the runtime deletes and recreates at each restart.

Know what these rules do not record. A shell builtin such as `echo` or `cd`, typed in a root shell, starts no program, so it leaves no `priv_cmd` record; neither does an account below UID 1000 or a process with no login UID. The absence of a record is not proof that nothing happened. For a record of whole root sessions, use session recording, such as classic `sudo` with `Defaults log_output`.

Order matters when a rule cannot load. A `dir=` rule needs its directory to exist when the rules load, and a `path=` rule needs the parent directory. By default `auditctl` stops at the first rule that fails, so every rule after a missing path is silently absent; that is why the `priv_cmd` rules come first. `/run` is empty at boot, so do not watch `/run/containerd/containerd.sock` from this file: containerd creates `/run/containerd` when it starts, usually after the audit rules have loaded.

A path watch does not record clients that `connect()` to a socket: the kernel's permission classes for audit cover opening, writing and attribute changes, and `connect()` is in none of them. To see who talks to the runtime, use the runtime's own API logs, the Kubernetes API audit log, or a runtime security tool such as [Falco](/docs/falco/).

Load the merged rules into the kernel:

```console
$ sudo augenrules --load
```

List what the kernel is enforcing:

```console
$ sudo auditctl -l
```

Show the subsystem status, including lost events and the backlog:

```console
$ sudo auditctl -s
```

`augenrules --load` prints an error for a rule that fails to load; read its output, then compare `auditctl -l` with your file. Prove a rule fires before you rely on it. Run a harmless program as root through `sudo`:

```console
$ sudo id
```

Find the record it left, with names resolved; repeat the test for each key you depend on:

```console
$ sudo ausearch -k priv_cmd -ts recent -i
```

The last control, `-e 2`, locks the rules until reboot. An attacker with root cannot quietly remove a rule. Neither can you, so keep it in its own file and add that file only after the rules have loaded cleanly, produced the events you expect, and survived a reboot. When that is true, write `/etc/audit/rules.d/99-finalize.rules`:

```text
-e 2
```

Load the rules again with `sudo augenrules --load`; `auditctl -s` then shows `enabled 2`.

:::note
With `-e 2` loaded, rule changes need a reboot. On RHEL, the auditd unit refuses `systemctl stop auditd`; use `sudo service auditd restart` when you must restart the daemon itself, and `augenrules --load` when you only changed rules.
:::

`ausearch` filters events and `aureport` summarizes them. List today's recorded root program starts, with names resolved:

```console
$ sudo ausearch -k priv_cmd -ts today -i
```

Failed authentications since boot:

```console
$ sudo aureport -au --failed -ts boot
```

Which rule keys fire most; this is how you find a noisy rule:

```console
$ sudo aureport -k --summary
```

`aureport -m` lists account modifications: new users, group edits, password changes.

Keep the log bounded in `/etc/audit/auditd.conf`. These five lines decide whether a full disk stops the host or only the log. This example keeps at most 10 files of 50 megabytes each (`max_log_file` is in megabytes), warns through syslog when free space falls below the first threshold, and stops audit writes when it falls below the admin threshold:

```ini
max_log_file = 50
num_logs = 10
max_log_file_action = rotate
space_left_action = syslog
admin_space_left_action = suspend
```

`suspend` stops writing audit records when the admin threshold is crossed; `halt` stops the host. Choose `halt` only where the compliance regime says a host must not run unaudited, and only after testing what that does to a cluster node.

## Harden Kernel Settings With `sysctl`

`sysctl` reads and sets kernel parameters at runtime, and files in `/etc/sysctl.d/` set them at every boot. A short list of parameters blocks several common attack techniques without affecting normal workloads. Files from `/etc/sysctl.d/`, `/run/sysctl.d/` and `/usr/lib/sysctl.d/` are sorted together by file name, and the file whose name sorts last wins for a key it sets. Write these settings to `/etc/sysctl.d/60-hardening.conf`, and check that no later file, such as Ubuntu's `99-sysctl.conf`, sets the same keys:

```ini
kernel.kptr_restrict = 2                   # <1>
kernel.dmesg_restrict = 1                  # <2>
kernel.yama.ptrace_scope = 1               # <3>
kernel.unprivileged_bpf_disabled = 2       # <4>
kernel.randomize_va_space = 2
fs.protected_hardlinks = 1                 # <5>
fs.protected_symlinks = 1
fs.protected_fifos = 2
fs.protected_regular = 2
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 2            # <6>
net.ipv4.conf.default.rp_filter = 2
net.ipv4.conf.all.accept_redirects = 0     # <7>
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.secure_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.default.accept_source_route = 0
net.ipv4.conf.all.log_martians = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.icmp_ignore_bogus_error_responses = 1
net.ipv6.conf.all.accept_redirects = 0
net.ipv6.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_source_route = -1   # <8>
net.ipv6.conf.default.accept_source_route = -1
```

- `<1>` Kernel pointers print as zeros for everyone; a leaked kernel address is the first step of most kernel exploits.
- `<2>` Only processes with `CAP_SYSLOG` may read the kernel ring buffer, which otherwise leaks addresses and hardware details to every user.
- `<3>` A process may trace only its own descendants. Value 1 keeps debuggers working on programs they start; value 2 limits attaching to processes with `CAP_SYS_PTRACE`; value 3 forbids it entirely and cannot be undone until reboot.
- `<4>` Unprivileged `bpf()` is off. Ubuntu and RHEL already default to 2, which an administrator can change at runtime; value 1 cannot be undone until reboot. Container runtimes and CNIs load BPF programs as root and are unaffected.
- `<5>` The hard link, symlink, FIFO and regular-file protections stop a class of races in world-writable sticky directories such as `/tmp`; value 2 extends the FIFO and file protections to group-writable sticky directories.
- `<6>` Loose reverse path filtering. Reverse path filtering drops a packet whose source address the host has no route back to, which stops many spoofed packets. Strict mode (1) drops legitimate traffic on multi-homed cluster nodes with asymmetric routes; loose mode still drops packets from addresses with no route at all. Some CNIs document their own `rp_filter` requirements; check yours before applying.
- `<7>` No ICMP redirects in either direction and no IPv4 source routing. An ICMP redirect is a message that tells a host to send traffic through a different router; source routing lets the sender choose the path. A host is not a router and must not let a neighbor rewrite its routes. `log_martians` logs packets with impossible source addresses. The kernel combines `all` with each interface's own value: an interface sends redirects if either is 1, and accepts them if either is 1 while that interface does not forward. The `default` keys apply only to interfaces created after they are set, so an interface that already existed can keep its old value. Check every interface after boot, as shown below.
- `<8>` The IPv6 key is a number, not a switch. `0` still accepts routing header type 2 (used by Mobile IPv6); a negative value rejects all routing headers.

Two settings are left out deliberately. `net.ipv4.ip_forward` must stay at 1 on a container host; the runtime sets it and containers need it. `kernel.kexec_load_disabled=1` blocks loading a new kexec kernel until reboot. That includes the crash kernel that kdump (the service that saves a memory dump when the kernel crashes) loads. A crash kernel loaded before the switch stays usable, but kdump can no longer reload or replace it, for example after a kernel update or a kdump configuration change. Set it only where you have tested that kdump loads its kernel first at boot and that your update process copes with the lock until the next reboot.

Apply every file in the sysctl directories:

```console
$ sudo sysctl --system
```

`sysctl --system` prints each file as it applies it, in order, so you can see whether a later file overrides yours. Then read the effective redirect setting on every interface, not only the `all` key. Every line should end in `0`:

```console
$ sysctl -a --pattern '\.(accept|send)_redirects$'
```

An interface that still shows `1` existed before the `default` keys took effect, or a network manager set it later. Set it explicitly, for example `net.ipv4.conf.<interface>.send_redirects = 0` in your file, and check again after a reboot.

## Install Security Updates Without Surprise Reboots

A hardened host becomes less secure each time a vulnerability is published against a package it runs, so security updates should install themselves where your testing supports it. An update can disrupt the host in two ways, and each needs its own policy. A package update can restart the services that use it, including the container runtime, and a kernel update needs a host reboot. Reboots happen in a window you choose, or not at all on a node the cluster must drain first. Draining moves the pods off a node before it goes down. The failure to prevent is a node rebooting at 02:00 with ten pods on it and no drain.

On Ubuntu, `unattended-upgrades` is installed and enabled by default and pulls from the `-security` origin. Confirm the two switches in `/etc/apt/apt.conf.d/20auto-upgrades` are on:

```text
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
```

Set the policy in `/etc/apt/apt.conf.d/50unattended-upgrades`. The defaults are commented out with `//`; uncomment and set:

```text
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "false";
Unattended-Upgrade::Automatic-Reboot-WithUsers "false";
Unattended-Upgrade::Automatic-Reboot-Time "03:00";
```

`Automatic-Reboot "false"` on a cluster node means a kernel update waits for you. Set it to `"true"` with a time only on hosts nothing depends on, or hand reboots to a cluster-aware tool that drains first, as the [Node and VM Hardening Field Manual](/docs/node_hardening/) shows with kured.

The reboot switch does not stop service restarts. From Ubuntu 24.04, `unattended-upgrades` calls `needrestart`, which restarts the services that use an updated library automatically, apart from a built-in list of exceptions. To keep a critical service, such as the container runtime, out of automatic restarts while the rest stay automated, add a file under `/etc/needrestart/conf.d/`, for example `/etc/needrestart/conf.d/50-runtime.conf`:

```text
$nrconf{override_rc} = {
    qr(^containerd\.service$) => 0,
    qr(^docker\.service$) => 0,
};
```

A service you exclude keeps running the old library until you restart it, so restart it in your next maintenance window, after draining the node, and record when you did. Setting `$nrconf{restart} = 'l';` lists the services that need a restart instead of restarting any.

Simulate a run and read what it would do:

```console
$ sudo unattended-upgrade -v --dry-run
```

The `apt-daily.timer` and `apt-daily-upgrade.timer` units drive it, and `systemctl list-timers 'apt-daily*'` shows the next run. The log is `/var/log/unattended-upgrades/unattended-upgrades.log`, and a host waiting for a reboot has the file `/var/run/reboot-required`.

On RHEL, install `dnf-automatic` and set `/etc/dnf/automatic.conf`:

```ini
[commands]
upgrade_type = security
download_updates = yes
apply_updates = yes
reboot = never

[emitters]
emit_via = stdio
```

`reboot = when-needed` reboots after an update that requires it; keep `never` on cluster nodes for the same drain reason. A package's own update scripts can still restart its service; after a run, `sudo dnf needs-restarting -s` lists the services still running replaced files, which you restart in your window. Turn on the timer that follows this file:

```console
$ sudo systemctl enable --now dnf-automatic.timer
```

The package also ships `dnf-automatic-download.timer`, `dnf-automatic-install.timer` and `dnf-automatic-notifyonly.timer`, which override the file's download and apply settings; enable only one. Move the run into your window with `sudo systemctl edit dnf-automatic.timer`, which creates a drop-in: set `OnCalendar=` once to clear the default, then `OnCalendar=*-*-* 03:00:00` and a `RandomizedDelaySec=` so a fleet does not start at once. Ask whether a reboot is pending; exit status 1 means yes:

```console
$ sudo dnf needs-restarting -r
```

## Detect Changed Files With AIDE

Updates change files you expect to change; file integrity monitoring catches the ones you did not. AIDE (Advanced Intrusion Detection Environment) hashes the files you choose and reports what changed since a baseline, the database of hashes you accepted as good. It finds the modified binary, the extra `authorized_keys` line, the new setuid file. It works only if you rebuild the baseline after every planned change; a report that is always 400 lines long goes unread.

On Ubuntu, install `aide`; the configuration is `/etc/aide/aide.conf` with fragments under `/etc/aide/aide.conf.d/`. Build the first database and, when asked, install it as the baseline:

```console
$ sudo aideinit
```

Check against the baseline:

```console
$ sudo aide -c /etc/aide/aide.conf --check
```

On RHEL, install `aide`; the configuration is `/etc/aide.conf`, and its `database_in` and `database_out` lines set the database paths (by default `/var/lib/aide/aide.db.gz` and `/var/lib/aide/aide.db.new.gz`). Build the first database:

```console
$ sudo aide --init
```

Install it as the baseline:

```console
$ sudo mv /var/lib/aide/aide.db.new.gz /var/lib/aide/aide.db.gz
```

Check against it:

```console
$ sudo aide --check
```

After patching or a planned change, check first, read the differences, then accept them: `aide --update` checks and writes a new database in one pass, and you move it into place as above. Store a copy of the database and of `aide.conf` off the host. An attacker with root can rewrite the local database to match modified files; the off-host copy is what keeps the next check meaningful. Run the check from a timer and ship the report with the logs.

## Time Sync as a Security Control

Integrity checks, certificates, Kerberos and audit evidence all assume the clocks agree. A host whose clock is wrong fails TLS handshakes in ways that look like network faults (the [TLS and Certificates Field Manual](/docs/tls_certificates/) shows the symptom), and its audit log cannot be lined up against anyone else's. Treat time as a security dependency and authenticate it with **NTS** (Network Time Security). NTS authenticates the server through a TLS key exchange, then protects each NTP message against forgery and alteration. It cannot stop an attacker on the path from delaying packets unevenly to skew the measurement, and it does not make a wrong server right, so configure more than one independent source.

chrony is the default time daemon on RHEL and, since 25.10, on Ubuntu, where it comes configured for NTS against Ubuntu's own time servers; Ubuntu 24.04 still uses `systemd-timesyncd`, which has no NTS, so install `chrony` there. To use your own servers, add a file under `/etc/chrony/sources.d/` on Ubuntu (then `sudo chronyc reload sources`) or edit `/etc/chrony.conf` on RHEL and restart `chronyd`:

```text
server <ntp1.example.test> iburst nts
server <ntp2.example.test> iburst nts
```

Keep `makestep 1.0 3` (step the clock only during the first updates after start) and `rtcsync` from the shipped configuration. chrony also accepts time servers offered by DHCP, which are unauthenticated; on Ubuntu, comment out the `sourcedir /run/chrony-dhcp` line in `/etc/chrony/chrony.conf` when you require NTS. A host with no `allow` directive serves time to nobody, which is what a cluster node should do. Confirm chrony is tracking a source:

```console
$ chronyc tracking
```

List the sources; `^*` marks the one currently selected, `^?` a source that is unreachable or not yet measured:

```console
$ chronyc sources -v
```

Confirm NTS authenticated each server. `nts` in the configuration only asks for authentication; this command shows whether it happened. `authdata` is available only through chrony's local control socket, which root and the chrony user can open, so run it with `sudo`; without it, chrony answers `Not authorised`. `NTS` in the `Mode` column shows chrony loaded the `nts` option for that server. A nonzero `Cook` column (cookies, the tokens the server hands out after a successful key exchange, normally 8) shows the key exchange worked. `Atmp` counts key establishment attempts since the last success, so a value above 1 means it keeps failing:

```console
$ sudo chronyc -N authdata
```

## Disk Encryption at Rest and Secure Boot

Everything so far protects a running host. LUKS (Linux Unified Key Setup) disk encryption protects data on a disk that leaves your control: a stolen laptop, a drive returned under warranty, a decommissioned node. It does nothing against an attacker on the running host. Secure Boot and a key sealed in the TPM (Trusted Platform Module, a security chip on the motherboard or in the firmware) let the host open its disk at boot without a passphrase. The TPM releases the key only when the boot measurements it records, held in PCRs (platform configuration registers), match the policy you chose at enrollment; what that protects depends on which PCRs the policy names. A LUKS2 volume, the default format on both families, holds up to 32 **key slots**, each a separate way to open the same disk: a passphrase, a recovery key or a TPM binding. The **header** at the start of the volume holds those slots, and losing it makes the data unreadable.

:::caution
Losing every LUKS key slot and the header means losing the data, with no recovery. Before you add, wipe or rebind any slot, back up the header, and keep a passphrase or recovery key slot that does not depend on the TPM. A firmware update or a Secure Boot change can invalidate a TPM binding at any time.
:::

Back up the header to a file you store off the host:

```console
$ sudo cryptsetup luksHeaderBackup /dev/<device> --header-backup-file <device>-luks-header.img
```

Show the key slots and tokens on a volume:

```console
$ sudo cryptsetup luksDump /dev/<device>
```

Add a recovery key that is generated rather than chosen, and store the printed key in your secrets vault (the [Secrets Field Manual](/docs/secrets/) covers vaults):

```console
$ sudo systemd-cryptenroll --recovery-key /dev/<device>
```

Enroll the TPM, bound to PCR 7, the register that measures the Secure Boot policy: whether Secure Boot is on and which keys it trusts. PCR 7 does not identify a particular kernel, initrd or kernel command line; any boot chain signed by the same trusted keys produces the same value. Binding those as well takes more registers or a signed PCR policy (`systemd-cryptenroll(1)` lists them; PCR 11 measures a unified kernel image and PCR 14 the extra keys that shim, the first-stage boot loader, trusts), and each one you add makes legitimate updates more likely to need re-enrollment. What `systemd-cryptenroll` binds when you omit `--tpm2-pcrs=` differs between systemd releases and can depend on a policy it discovers, so always name the PCRs:

```console
$ sudo systemd-cryptenroll --tpm2-device=auto --tpm2-pcrs=7 /dev/<device>
```

Run `luksDump` again and confirm the new `systemd-tpm2` token lists the PCRs you meant.

Enrolling a token does not make the host use it. The `tpm2-device=auto` option in `/etc/crypttab` is read by `systemd-cryptsetup`, so it works only where systemd opens the volume:

```text
<volume-name> UUID=<uuid> none tpm2-device=auto
```

- A data volume opened after the host has booted: systemd opens it on both families, so the line above works on a host where `systemd-cryptenroll` could use the TPM.
- The root volume: the initramfs opens it, before the root filesystem exists. A dracut initramfs runs systemd and can use the token when it includes dracut's TPM2 support. Ubuntu's initramfs-tools, the default on 24.04, does not run `systemd-cryptsetup` and ignores the option; Ubuntu began moving installs to dracut in 25.10. Check which generator your host uses (`dpkg -l dracut initramfs-tools` shows which one is installed) before you rely on this path.
- On RHEL, the documented path for unlocking the root volume with a TPM is clevis, which binds with `clevis luks bind -d /dev/<device> tpm2 '{"pcr_bank":"sha256","pcr_ids":"7"}'` and needs the `clevis-dracut` package in the initramfs.

Rebuild the initramfs after editing `crypttab` (`sudo update-initramfs -u` with initramfs-tools, `sudo dracut -f` with dracut). Then reboot with the recovery key at hand and confirm the volume opened without a prompt. Only that reboot proves the unlock path; a successful enrollment does not. Remove a key slot you no longer trust with `cryptsetup luksKillSlot /dev/<device> <slot>`, after confirming another slot still opens the volume.

Secure Boot checks the bootloader and kernel signatures before they run, and PCR 7 records its state. Confirm it is on:

```console
$ mokutil --sb-state
SecureBoot enabled
```

`bootctl status` gives the same answer with firmware and TPM details. A host that must load an unsigned kernel module (some GPU and storage drivers) either signs it with a Machine Owner Key (MOK, a signing key you add to the boot loader's trusted list) enrolled through `mokutil --import`, or does not run Secure Boot. Decide that before you bind the disk to the TPM. Enrolling a Machine Owner Key changes what shim measures, in PCR 14 and, depending on the boot stack, PCR 7; test a MOK enrollment on a host with the recovery key at hand before you roll it out.

## Container Host Specifics

The container runtime offers a direct path to root that the controls so far do not close: whoever controls the runtime socket can start a container with full host access. The goals are to run the runtime rootless where you can, use user namespaces where you cannot (they map root inside a container to an unprivileged UID on the host), run no privileged containers, and leave the host firewall and MAC on. Everything here keeps a workload compromise from becoming a host compromise. The [Docker Field Manual](/docs/docker/) and [Podman Field Manual](/docs/podman/) cover the runtimes themselves.

The Docker socket `/var/run/docker.sock` is owned by root and the `docker` group, and Docker's own documentation says the group grants root-level privileges. Treat membership as a `sudo ALL` grant. List who has it:

```console
$ getent group docker
```

The same applies to `/run/containerd/containerd.sock`, whose owner and group are set under `[grpc]` in `/etc/containerd/config.toml`, and to `/run/podman/podman.sock` when the rootful Podman API socket is enabled. Never bind-mount any of them into a workload that does not need to drive the runtime.

Set the daemon defaults in `/etc/docker/daemon.json` so every container inherits them:

```json
{
  "no-new-privileges": true,
  "live-restore": true,
  "icc": false,
  "userns-remap": "default"
}
```

`no-new-privileges` stops processes from gaining privilege through setuid binaries. `live-restore` keeps containers running while the daemon restarts. Docker supports it only for patch-release upgrades, not major (`YY.MM`) ones, and only when daemon options such as the bridge address and storage driver are unchanged; a long daemon outage can also fill a container's log buffer and block its logging. Test a daemon restart on one host and still plan runtime upgrades as maintenance. `icc: false` stops containers on the default bridge from talking to each other. `userns-remap` maps container root to an unprivileged range for the `dockremap` user from `/etc/subuid`; it hides existing images and containers, so turn it on when you build the host, not after.

Rootless Docker runs the whole daemon as an ordinary user, so a daemon compromise is a user compromise. Set it up as that user after installing `uidmap`:

```console
$ dockerd-rootless-setuptool.sh install
```

Podman runs rootless by default when a non-root user runs `podman`, and needs only an `/etc/subuid` and `/etc/subgid` range for that user. Confirm you are rootless:

```console
$ podman info --format '{{.Host.Security.Rootless}}'
true
```

When Podman must run as root, give each container its own user namespace with `--userns=auto`, so root inside is an unprivileged UID outside; it needs a `containers` range in `/etc/subuid` and `/etc/subgid`.

Never run `--privileged`. One flag turns off the dropped capabilities, the device restrictions, the read-only kernel mounts, seccomp (the system call filter), and AppArmor or SELinux confinement. Under a rootful runtime, a privileged container's root has close to the access of root on the host. Under a rootless runtime it stays bounded by the host privileges of the user who started it, but it still loses the confinement that limits a compromised workload. Run with the smallest capability set, no new privileges, a read-only root filesystem and a process limit instead:

```console
$ podman run --cap-drop=all --security-opt no-new-privileges --read-only --pids-limit 256 --rm <image>
```

Find running Docker containers that were started privileged:

```console
$ sudo docker ps -q | xargs -r sudo docker inspect --format '{{.Name}} {{.HostConfig.Privileged}}'
```

On a clean host, every line ends in `false`. In Kubernetes the same rule is enforced per namespace by Pod Security Admission: label workload namespaces `pod-security.kubernetes.io/enforce=restricted` (or `baseline` where `restricted` is too strict), and reserve host networking, host paths and privileged pods for the system namespaces that need them. The [Kubernetes Security Field Manual](/docs/kubernetes_security/) covers it in full.

:::note
Ubuntu 24.04 and later restrict unprivileged user namespaces through AppArmor (`kernel.apparmor_restrict_unprivileged_userns = 1`). Rootless Docker and Podman keep working because Ubuntu ships profiles for them. Leave the setting at 1; a tool that breaks on it needs a profile, not a global exemption.
:::

## Logging Off the Box

Every record so far lives on the host. Logs that stay only on the host are lost when the disk fails, and an attacker with root can edit them. Send the journal and the audit log to a collector, a central log server on another machine, over TLS as they are written, and keep a bounded local copy for troubleshooting. The [Fluent Bit Field Manual](/docs/fluent_bit/) covers running a log-shipping agent and sending its records to a backend.

Make the local journal persistent and bounded, and forward to the local syslog socket, in `/etc/systemd/journald.conf.d/10-hardening.conf`:

```ini
[Journal]
Storage=persistent
SystemMaxUse=2G
ForwardToSyslog=yes
```

Restart `systemd-journald` after editing. RHEL's rsyslog reads the journal directly through `imjournal`, so the forward setting is harmless there; on Ubuntu, rsyslog reads the forwarded socket.

Install `rsyslog` if the host lacks it (Debian 12 and later do not install it by default), and install its TLS driver, which is a separate package: `rsyslog-gnutls` on both Ubuntu and RHEL. Without it, the `gtls` driver below fails to load. Then forward everything over TLS to the collector. The certificate authority (CA) file, client certificate and key come from your internal certificate authority, as the [TLS and Certificates Field Manual](/docs/tls_certificates/) explains. `x509/name` makes the client check the name in the collector's certificate, so a server that pretends to be the collector cannot receive your logs. Write `/etc/rsyslog.d/60-forward.conf`:

```text
global(
  DefaultNetstreamDriver="gtls"
  DefaultNetstreamDriverCAFile="/etc/pki/rsyslog/ca.pem"
  DefaultNetstreamDriverCertFile="/etc/pki/rsyslog/client-cert.pem"
  DefaultNetstreamDriverKeyFile="/etc/pki/rsyslog/client-key.pem"
)

action(
  type="omfwd"
  target="<collector.example.test>"
  port="6514"
  protocol="tcp"
  StreamDriver="gtls"
  StreamDriverMode="1"
  StreamDriverAuthMode="x509/name"
  StreamDriverPermittedPeers="<collector.example.test>"
  queue.type="linkedList"
  queue.filename="fwd-collector"
  queue.maxDiskSpace="1g"
  queue.saveOnShutdown="on"
  action.resumeRetryCount="-1"
)
```

Keep the key readable only by root and the rsyslog user. The queue files go to rsyslog's work directory, set by the main configuration (`$WorkDirectory /var/spool/rsyslog` on Ubuntu, `workDirectory="/var/lib/rsyslog"` on RHEL); confirm it exists and only rsyslog can write it.

The disk-assisted queue (`queue.filename`) and unlimited retries let the host buffer through a collector outage, within limits. `queue.maxDiskSpace` caps the spool; when the queue is full, rsyslog holds new messages briefly and then discards them. Part of a disk-assisted queue stays in memory: `queue.saveOnShutdown` writes it to disk on an orderly stop, but a crash, an out-of-memory kill or a power loss loses it. If you need stronger crash durability, the rsyslog queue documentation describes a pure disk queue and the `queue.checkpointInterval` and `queue.syncQueueFiles` settings, at a real cost in throughput. Watch the queue size and discard counters (the `impstats` module reports them), and test a collector outage, an rsyslog restart and a full spool before you promise any delivery target.

Check the configuration before you restart, because a syntax error stops forwarding:

```console
$ sudo rsyslogd -N1
```

Restart `rsyslog`, then send a test line and confirm it arrives at the collector. `logger` writes one message to the local log:

```console
$ logger -t hardening-test "forwarding check from $(hostname)"
```

Send the audit log too: set `active = yes` in `/etc/audit/plugins.d/syslog.conf` so the same forwarder carries audit records, and budget collector storage for their volume first. After restarting auditd, run `sudo id` and confirm its `priv_cmd` record reaches the collector, not only the `logger` line. Also confirm the collector requires and checks a client certificate; otherwise anything that can reach port 6514 can send records in your host's name.

Without rsyslog, `systemd-journal-upload` posts the journal to a `systemd-journal-remote` receiver (port 19532 by default), configured with `URL=`, `ServerKeyFile=`, `ServerCertificateFile=` and `TrustedCertificateFile=` in `/etc/systemd/journal-upload.conf`; it suits a collector that speaks the journal format.

## Check the Host Against a CIS Benchmark

A scanner tells you what you forgot and gives you a number to track over time. The number is not a risk score. Read the failures, decide which ones matter for the host's role, and record the ones you reject with a reason; that record is worth more to an auditor than a higher score.

The CIS Benchmarks publish two profiles. Level 1 is a baseline any organization can adopt with little performance or usability impact. Level 2 adds further layers of controls for environments where security matters more than convenience, and some of its items break services if you apply them without testing. Each recommendation is tagged Automated (a scanner can check it) or Manual. As of 2026-12-09, CIS lists benchmarks for Ubuntu 24.04 (v2.0.0), Ubuntu 26.04 (v1.0.0), RHEL 9 (v3.0.1) and RHEL 10 (v1.0.1).

### Lynis

Lynis is a shell script that audits both families with no profile files. Install it from the distribution or from the project's repository, whose packages track the current release (3.1.7, released 2026-06-25) more closely, then audit:

```console
$ sudo lynis audit system
```

Add `--cronjob` to run it unattended from a timer, with no colors and no prompts. The hardening index in the report file is points earned divided by points possible, scaled to 100; Lynis itself notes that 100 does not mean the system is secure. Read it:

```console
$ sudo grep hardening_index /var/log/lynis-report.dat
```

Warnings need action; suggestions are optional improvements. `lynis show details <TEST-ID>` shows what one test checked and why it fired.

### OpenSCAP

OpenSCAP evaluates a SCAP (Security Content Automation Protocol) data stream, a machine-readable benchmark. The `scap-security-guide` package ships the CIS, STIG and other profiles for the distribution; a STIG (Security Technical Implementation Guide) is the US Department of Defense baseline, covered in the [STIGs in Practice Field Manual](/docs/stigs/). On RHEL, install `openscap-scanner` and `scap-security-guide`, then list the profiles in the data stream:

```console
$ oscap info /usr/share/xml/scap/ssg/content/ssg-rhel10-ds.xml
```

Evaluate the CIS Level 1 server profile and write an HTML report you can read and a results file a pipeline can parse:

```console
$ sudo oscap xccdf eval --profile xccdf_org.ssgproject.content_profile_cis_server_l1 --results results.xml --report report.html /usr/share/xml/scap/ssg/content/ssg-rhel10-ds.xml
```

The exit status is 0 when every rule passed, 2 when at least one rule failed or was unknown, and 1 when the evaluation itself errored. In `report.html`, each rule is `pass`, `fail`, `notapplicable` or `notchecked`; a `fail` on a Level 1 Automated rule is where you start.

`oscap xccdf generate fix --profile <id> --fix-type ansible --output cis-fix.yml <datastream>` writes the remediation as an Ansible playbook you can read before you run it, instead of letting the scanner change the host. The [Ansible Field Manual](/docs/ansible/) covers running it across a fleet.

On Ubuntu, the Ubuntu Security Guide (USG) wraps OpenSCAP with Canonical's CIS profiles. It needs an Ubuntu Pro attachment (free for personal use on a few machines), then `sudo pro enable usg` and `sudo apt install usg`. Its documentation lists releases up to 24.04; check it before relying on USG for 26.04. Audit against Level 1 server:

```console
$ sudo usg audit cis_level1_server
```

The HTML and XML reports land under `/var/lib/usg/`. Without Pro, the upstream ComplianceAsCode data stream `ssg-ubuntu2404-ds.xml` carries the `cis_level1_server` and `cis_level2_server` profiles (still marked draft upstream), and `oscap` evaluates it as above.

## Failure Modes and Fixes

Each entry below is named by what you see. It gives the likely causes in order, the command that tells them apart, and the fix.

### Locked Out of SSH

Symptom: `Permission denied`, a connection that hangs, or `Connection refused` on a host that accepted you an hour ago.

Get to the console (hypervisor, IPMI, cloud serial console) or use the second session you left open. Print the effective configuration and look for the keyword you changed; add `-C user=<user>,host=<client-hostname>,addr=<client-ip>` to include any `Match` block that applies to your connection:

```console
$ sudo sshd -T | grep -iE 'allowgroups|allowusers|permitrootlogin|passwordauthentication|pubkeyauthentication'
```

Read why sshd refused you; `LogLevel VERBOSE` names the key it tried. On RHEL the unit is `sshd`:

```console
$ sudo journalctl -u ssh --since -30m
```

The common causes, in order:

1. Your account is not in the `AllowGroups` group. `id <user>` lists the user's groups.
2. `~/.ssh` or `authorized_keys` is group-writable, and `StrictModes` ignored it. The log says `bad ownership or modes`.
3. Another drop-in that sorts earlier sets the same keyword first, or a `Match` block changes it for your connection.
4. fail2ban banned your jump host. `sudo fail2ban-client status sshd` shows the ban.
5. `pam_faillock` locked the account. `sudo faillock --user <user>` shows the failures.
6. The firewall lost the management rule. `sudo nft list ruleset` shows whether it is still there.

The fix for each is in its own section: [Lock Down Accounts and sudo](#lock-down-accounts-and-sudo), [SSH Hardening](#ssh-hardening) or [Close Ports With the Firewall](#close-ports-with-the-firewall). If the configuration is beyond quick repair, move the drop-in aside; the shipped configuration accepts keys:

```console
$ sudo mv /etc/ssh/sshd_config.d/00-hardening.conf /root/
```

Then restart sshd (`ssh` on Ubuntu, `sshd` on RHEL), connect from a new session, and repair the drop-in before you put it back:

```console
$ sudo systemctl restart ssh
```

### `sshd` Still Listens on the Old Port

Symptom: on Ubuntu, you changed `Port` or `ListenAddress` in `sshd_config`, restarted `ssh`, and connections to the new port are refused while the old port still answers.

Ubuntu 22.10 and later start sshd through `ssh.socket`, and systemd, not sshd, holds the listening port. The socket unit picks up the new port only after a `daemon-reload`. The `Listen:` line of the socket's status shows which port systemd is listening on:

```console
$ systemctl status ssh.socket
```

Reload the unit files so the generator copies the new port into the socket unit:

```console
$ sudo systemctl daemon-reload
```

Restart the socket:

```console
$ sudo systemctl restart ssh.socket
```

Open the new port in the firewall before you close the old one.

### Permission Denied Although File Permissions Are Correct

Symptom: a service fails to start or a container cannot read its volume, with `Permission denied` on a path whose Unix owner and mode are correct. Mandatory access control (SELinux or AppArmor) is the usual cause.

Confirm it is MAC and not file permissions by reading the recent denials:

```console
$ sudo ausearch -m AVC,USER_AVC -ts recent -i
```

On Ubuntu without auditd, `sudo journalctl -k -g 'apparmor="DENIED"'` reads the same from the kernel log. SELinux policy also holds `dontaudit` rules that block an action without logging it. If you see no denial on RHEL, rebuild the policy with those rules off (`sudo semodule -DB`), repeat the failing action, read the denials again, then turn them back on with `sudo semodule -B`. If there is still no denial, the cause is elsewhere: check ownership, mode and the parent directories. On RHEL, ask what the denial means; `-w` explains without generating policy:

```console
$ sudo ausearch -m AVC -ts recent | audit2allow -w
```

Then fix the cause, not the symptom: a label (`semanage fcontext` plus `restorecon`), a port (`semanage port`), a boolean (`setsebool -P`), or on Ubuntu a rule in `/etc/apparmor.d/local/`. [Mandatory Access Control](#mandatory-access-control) shows each command. If you must unblock a service in production before the fix is ready, make its domain permissive with `semanage permissive -a`, or its profile complain with `aa-complain`, for a bounded window, and confirm enforcement afterward. First check what else shares that scope: `ps -eZ` lists the processes in an SELinux domain, and `aa-status` lists the processes each AppArmor profile confines. One domain or profile often covers many workloads, such as every container. `setenforce 0` and `aa-teardown` are the wrong tools: they remove protection from every other service.

A container volume on RHEL usually needs the `container_file_t` label. Podman's `:Z` and `:z` volume options relabel the host path for you; never use them on a system directory such as `/etc` or `/home`, because the relabel blocks the host's own services from those files.

### Nodes Go NotReady or `kubectl exec` Times Out

Symptom: after the firewall goes on, nodes show `NotReady`, pods on other nodes cannot reach a service here, or `kubectl logs` and `kubectl exec` time out for pods on this node (that is the kubelet port, 10250).

Check whether the firewall is dropping cluster traffic before you change it; a node can also go `NotReady` for reasons unrelated to the firewall, such as a stopped kubelet or a full disk. Read what the firewall dropped in the last few minutes; the prefix comes from your ruleset:

```console
$ sudo journalctl -k --since -10m -g 'nft-drop'
```

If nothing matches and the counter on the final drop rule is not climbing, the firewall is probably not the cause; look at the kubelet and the CNI plugin instead. Each log line carries `SRC=`, `DST=`, `PROTO=` and `DPT=`. Match `DPT` (the destination port) against the cluster ports in [Close Ports With the Firewall](#close-ports-with-the-firewall) and `SRC` against your cluster range. The usual causes are a new node outside the range, a CNI port you never added (VXLAN 8472/udp for flannel, Geneve 6081/udp for OVN, Cilium's health port), or an overlay that uses IP protocols the `tcp` and `udp` rules do not match.

`sudo nft -a list ruleset` shows which rule counters are climbing. On RHEL, `firewall-cmd --get-active-zones` shows which zone the cluster interface landed in; an interface in the wrong zone gets the wrong rules. Add the missing port permanently:

```console
$ sudo firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="198.51.100.0/24" port port="8472" protocol="udp" accept'
```

Then apply it with `sudo firewall-cmd --reload`.

On nftables, a new rule must sit above the log and drop rules at the end of the chain. `nft add rule` appends to the end, after the drop, where the rule never matches. List the chain with rule handles and note the handle of the `log prefix "nft-drop: "` rule:

```console
$ sudo nft -a list chain inet filter input
```

Insert a temporary rule before that handle at runtime and prove it fixes the symptom:

```console
$ sudo nft insert rule inet filter input handle <handle> ip saddr 198.51.100.0/24 udp dport 8472 accept
```

Then write the same rule into `/etc/nftables.conf` above the log line, so the next boot keeps it.

### Containers Lose Network After a Firewall Reload

Symptom: right after `nft -f /etc/nftables.conf` or a restart of the `nftables` service, containers lose outbound access, published ports stop answering, or pods cannot reach services.

Two things can delete the tables Docker, kube-proxy and the CNI plugin created: a `flush ruleset` line in the ruleset file, and the `nftables` unit's stop action, which runs on every `systemctl restart nftables`. Check first whether those tables are gone; if only your own table is listed, they were deleted:

```console
$ sudo nft list tables
```

Then find which of the two did it. The `/etc/nftables.conf` that the Ubuntu and Debian package ships starts with `flush ruleset`, so a host where you edited the shipped file may still have it:

```console
$ grep -n 'flush ruleset' /etc/nftables.conf
```

Read the unit's `ExecStop` and `ExecReload` lines; a stop action that runs `nft flush ruleset` deletes every table on a restart, whatever the file contains:

```console
$ systemctl cat nftables
```

Once the cause is confirmed, restart the components that own the missing tables (`sudo systemctl restart docker`, the kube-proxy and CNI pods, fail2ban). Replace `flush ruleset` in the file with the declare-and-delete lines for your own table shown in [Close Ports With the Firewall](#close-ports-with-the-firewall). If the unit's stop action flushes, apply future changes with `sudo nft -f /etc/nftables.conf` or a reload, not a restart.

### Audit Log Fills the Disk

Symptom: `/var/log/audit` is the biggest directory on the root filesystem, `auditctl -s` shows a rising `lost` count, or auditd stopped logging after `admin_space_left` tripped.

Find the key that generates the volume:

```console
$ sudo aureport -k --summary
```

`sudo aureport -x --summary -ts today` then narrows it to the noisy executable. The usual cause is the `/etc` directory watch during package upgrades, or the `priv_cmd` rule on a host where an automation account runs many root commands.

Fix the rule, not the disk: scope the watch to the files that matter, or exclude the noisy process by `auid` or `exe`. Then check `auditd.conf`: `max_log_file` and `num_logs` set the ceiling, `max_log_file_action = rotate` keeps to it, and `space_left_action = syslog` warns you before `admin_space_left_action` suspends logging. Sending auditd `SIGUSR1` rotates the current log immediately. With `-e 2`, the rule change takes effect at the next reboot; plan it with a drain.

### A Node Rebooted Overnight Without a Drain

Symptom: a node disappeared from the cluster at 02:00 and came back ten minutes later with its pods rescheduled, or did not come back at all.

Confirm it was a planned reboot and not a crash. This lists every boot the journal remembers, with its start and end times:

```console
$ journalctl --list-boots
```

Read what the updater did in the minutes before the reboot; on RHEL, `sudo journalctl -u dnf-automatic --since yesterday` is the equivalent:

```console
$ sudo grep -i reboot /var/log/unattended-upgrades/unattended-upgrades.log
```

The fix is the policy, not the package. Set `Automatic-Reboot "false"` or `reboot = never` on cluster nodes. Then let a cluster-aware reboot tool such as kured reboot nodes one at a time when `/var/run/reboot-required` appears or `dnf needs-restarting -r` returns 1. For each node, the tool cordons it (marks it so no new pods start there), drains it, reboots it and uncordons it. If the node did not come back, the console shows whether it is waiting for a disk passphrase; see the next entry.

### Boot Stops at a Disk Passphrase Prompt

Symptom: a host whose disk normally unlocks through the TPM stops at boot and asks for a LUKS passphrase.

The TPM did not release the key, so the unlock fell back to a passphrase. Possible causes include a change in a measured value the enrollment policy names (after a firmware update, a change to the Secure Boot setting or keys, or a newly enrolled Machine Owner Key), a failed or cleared TPM, and an initramfs that no longer contains the TPM unlock support. Find which one before you re-enroll.

Type the recovery key you stored when you set up the disk ([Disk Encryption at Rest and Secure Boot](#disk-encryption-at-rest-and-secure-boot)). Once the host is up, confirm Secure Boot is still on:

```console
$ mokutil --sb-state
```

Read the boot unit's messages; they show whether the TPM was found and why the unlock failed:

```console
$ sudo journalctl -b -u 'systemd-cryptsetup@*'
```

Compare what changed with your change records: firmware, Secure Boot keys, MOK enrollments and initramfs rebuilds. The firmware's own measurement log, which `tpm2_eventlog /sys/kernel/security/tpm0/binary_bios_measurements` from `tpm2-tools` prints, shows what was measured into each PCR on this boot.

If the change was planned, enroll the TPM again against the current measurements. `--wipe-slot=tpm2` removes the old TPM enrollment only after the new one succeeds:

```console
$ sudo systemd-cryptenroll --wipe-slot=tpm2 --tpm2-device=auto --tpm2-pcrs=7 /dev/<device>
```

On RHEL with a clevis binding, `sudo clevis luks regen -d /dev/<device> -s <slot>` rebinds the slot to the current values instead.

If you did not plan any firmware, Secure Boot or boot image change, treat the prompt as a possible sign that someone changed the boot chain, and investigate before you re-enroll.

### AIDE Reports Hundreds of Changed Files

Symptom: every AIDE check lists hundreds of changed files, and nobody reads the report any more.

The likely cause is a baseline older than your last patch run, so every updated package shows as a change. Do not assume it: a long report is also what an intrusion that replaced many files looks like. Check whether the changed paths match what the package manager installed. On Ubuntu, `/var/log/apt/history.log` lists recent upgrades; on RHEL, `dnf history` does. On Ubuntu, add `-c /etc/aide/aide.conf` to the two `aide` commands below. Run the check and read it once:

```console
$ sudo aide --check
```

When every change matches a planned update, accept the differences and write a new database in one pass:

```console
$ sudo aide --update
```

Move the new database into place as [Detect Changed Files With AIDE](#detect-changed-files-with-aide) shows, and copy it off the host. To stop the noise returning, rebuild the baseline as the last step of every patch window. If the report also lists files that change in normal operation (caches, logs), exclude those paths in `aide.conf` with a `!` rule.

### `chronyc authdata` Shows No NTS

Symptom: `sudo chronyc -N authdata` shows `0` in the `Cook` column for a server you configured with `nts`, or the `Atmp` count keeps rising. A `-` in the `Mode` column instead means chrony never loaded the `nts` option: check the server line and reload the sources as [Time Sync as a Security Control](#time-sync-as-a-security-control) shows.

NTS starts with a key exchange over TLS on TCP port 4460 (NTS-KE, NTS Key Establishment). The common causes are a firewall on the path that blocks TCP 4460, a server that does not offer NTS, or a host clock so far off that the server's certificate looks expired or not yet valid. Start with chrony's own log, which names the failure (`chronyd` on RHEL):

```console
$ sudo journalctl -u chrony --since -1h
```

Read the `Last`, `Atmp` and `NAK` columns of `authdata` beside it: `Last` shows how long ago a key exchange last succeeded, and `NAK` shows that the server rejected chrony's cookies and a new key exchange is needed. Then test TLS reachability and the server certificate, including its name, from the host:

```console
$ openssl s_client -connect <ntp1.example.test>:4460 -alpn ntske/1 -verify_hostname <ntp1.example.test> -verify_return_error </dev/null
```

A timeout means the port is blocked: open outbound TCP 4460 on the network firewall. A certificate verification error with a date in it means the local clock is wrong: compare `date -u` with a trusted clock, and set it by hand if needed. A completed handshake shows only that TLS works; it is not a completed NTS key exchange. If the handshake succeeds and `Cook` stays at `0`, the chrony log is where the cause shows. After you fix it, restart the service (`chrony` on Ubuntu, `chronyd` on RHEL) to start a new attempt at once. For hosts that start with the wrong time because they have no battery-backed clock, chrony's `nocerttimecheck <updates>` directive skips the certificate date check for that many clock updates. It weakens NTS, so use it only when you have no other choice.

## Quick Reference

### Hardening Checklist

Run this top to bottom on a new host, before it joins a cluster and before it holds anything you cannot rebuild. Each line gives a check, and the first line of each group links the section that explains it. Most checks confirm that a setting is in place; the lines marked **Test** exercise the behavior itself, which is stronger evidence.

1. Record the release with `cat /etc/os-release`, and patch to current before anything else.
2. Root password locked: `sudo passwd -S root` shows `L` (Ubuntu) or `LK` (RHEL). ([Lock Down Accounts and sudo](#lock-down-accounts-and-sudo))
3. No second UID 0 and no empty passwords: the two `awk` checks return nothing.
4. Every person has their own account, in the `ssh-users` group, with a key.
5. Unused accounts locked with `usermod -L -e 1`; service accounts on `nologin`.
6. `pwquality.conf` and `faillock.conf` set; `faillock` lists nothing unexpected.
7. `sudo` rules in `/etc/sudoers.d/` name commands with their arguments; `sudo -l -U <user>` shows no surprise `ALL` and no bare command such as `journalctl`.
8. SSH drop-in in place: `sudo sshd -T` shows `permitrootlogin no`, `passwordauthentication no` and `allowgroups ssh-users` with no other groups, and `sshd -T -C` shows the same for each access path. ([SSH Hardening](#ssh-hardening))
9. **Test:** a password login attempt fails with `Permission denied (publickey)`.
10. `sshd -T` shows `persourcepenalties` enabled, or fail2ban or sshguard runs with the management range in `ignoreip`.
11. Firewall default deny: `sudo nft list ruleset` shows `policy drop` on input, SSH from management only and cluster ports from the cluster range only; the file has no `flush ruleset`. On RHEL, `firewall-cmd --list-all` shows no bare `ssh` service. ([Close Ports With the Firewall](#close-ports-with-the-firewall))
12. Firewall persists: `systemctl is-enabled nftables` (or `firewalld`) prints `enabled`, and you know whether the unit's stop action flushes the ruleset (`systemctl cat nftables`).
13. **Test:** from outside the management range, SSH times out, every published container port and NodePort that answers is meant to, and `journalctl -k -g nft-drop` shows the dropped attempts.
14. MAC enforcing: `getenforce` prints `Enforcing`, or `aa-status` shows profiles in enforce mode and none disabled. ([Mandatory Access Control](#mandatory-access-control))
15. auditd running with your rules: after a reboot, `sudo auditctl -l` lists every rule in your file; **Test:** `sudo id` leaves a `priv_cmd` record; `auditctl -s` shows `enabled 2` once stable. ([Record Privileged Actions With auditd](#record-privileged-actions-with-auditd))
16. `auditd.conf` bounds the log, and `space_left_action` is not `ignore`.
17. sysctl settings effective after a reboot: `sysctl kernel.kptr_restrict` prints `2`, and `sysctl -a --pattern '\.(accept|send)_redirects$'` shows `0` for every interface, not only `all`. ([Harden Kernel Settings With sysctl](#harden-kernel-settings-with-sysctl))
18. Security updates automatic: `systemctl list-timers` shows `apt-daily-upgrade.timer` or `dnf-automatic.timer`; the reboot policy and the service restart policy (`needrestart` on Ubuntu) match the host's role. ([Install Security Updates Without Surprise Reboots](#install-security-updates-without-surprise-reboots))
19. AIDE baseline built after all of the above, with the database and configuration copied off host and a check scheduled. ([Detect Changed Files With AIDE](#detect-changed-files-with-aide))
20. Time authenticated: `sudo chronyc -N authdata` shows `NTS` and a nonzero `Cook` count for every server, and `chronyc tracking` shows a selected source. ([Time Sync as a Security Control](#time-sync-as-a-security-control))
21. Disk encrypted where the threat model needs it: `cryptsetup luksDump` shows a TPM token bound to the PCRs you chose and a recovery slot, the header is backed up off host, and `mokutil --sb-state` prints `SecureBoot enabled`; **Test:** a reboot unlocks without a prompt. ([Disk Encryption at Rest and Secure Boot](#disk-encryption-at-rest-and-secure-boot))
22. Runtime socket group has no surprise members (`getent group docker`); `daemon.json` sets `no-new-privileges` and `live-restore`; rootless or user namespaces where possible; no privileged containers. ([Container Host Specifics](#container-host-specifics))
23. Workload namespaces carry a `pod-security.kubernetes.io/enforce` label.
24. Journal persistent and bounded; rsyslog or journal upload forwards over TLS; **Test:** a `logger` line and a `priv_cmd` audit record both reach the collector. ([Logging Off the Box](#logging-off-the-box))
25. Scanner run and reviewed with `lynis audit system` or `oscap xccdf eval`, each accepted failure recorded with a reason. ([Check the Host Against a CIS Benchmark](#check-the-host-against-a-cis-benchmark))
26. Second session closed only after every step above has been proven from a fresh connection.

### Commands You Come Back For

| Task | Command |
| --- | --- |
| Check `sshd` configuration for errors | `sudo sshd -t` |
| Show the effective `sshd` setting | `sudo sshd -T \| grep -i <keyword>` |
| Show and clear a login lockout | `sudo faillock --user <user>`, then add `--reset` |
| Lift a fail2ban ban | `sudo fail2ban-client set sshd unbanip <address>` |
| Check and load the nftables file | `sudo nft -c -f /etc/nftables.conf`, then `sudo nft -f /etc/nftables.conf` |
| Read firewall drops | `sudo journalctl -k --since -1h -g 'nft-drop'` |
| Add a rule above the final drop | `sudo nft -a list chain inet filter input`, then `sudo nft insert rule inet filter input handle <handle> <rule>` |
| Apply firewalld changes | `sudo firewall-cmd --reload` |
| Read MAC denials | `sudo ausearch -m AVC,USER_AVC -ts recent -i` |
| Read AppArmor denials without auditd | `sudo journalctl -k -g 'apparmor="DENIED"'` |
| Make one SELinux domain permissive | `sudo semanage permissive -a <domain>_t` |
| Put one AppArmor profile in complain mode | `sudo aa-complain /usr/sbin/<program>` |
| Load and list audit rules | `sudo augenrules --load`, then `sudo auditctl -l` |
| Root program starts recorded today | `sudo ausearch -k priv_cmd -ts today -i` |
| Noisiest audit keys | `sudo aureport -k --summary` |
| Apply sysctl files | `sudo sysctl --system` |
| Check redirects on every interface | `sysctl -a --pattern '\.(accept\|send)_redirects$'` |
| Is a reboot pending (RHEL) | `sudo dnf needs-restarting -r` (exit 1 means yes) |
| Is a reboot pending (Ubuntu) | `ls /var/run/reboot-required` |
| Check files against the AIDE baseline | `sudo aide --check` (Ubuntu: add `-c /etc/aide/aide.conf`) |
| Check NTS authentication | `sudo chronyc -N authdata` |
| Show LUKS key slots | `sudo cryptsetup luksDump /dev/<device>` |
| Check Secure Boot | `mokutil --sb-state` |
| Re-enroll the TPM after a planned firmware change | `sudo systemd-cryptenroll --wipe-slot=tpm2 --tpm2-device=auto --tpm2-pcrs=7 /dev/<device>` |
| Run a CIS-style scan | `sudo lynis audit system` |

### Control File Locations by Distribution

| Control | Ubuntu | RHEL |
| --- | --- | --- |
| Password quality and lockout | `/etc/security/pwquality.conf`, `/etc/security/faillock.conf` | Same files; `authselect enable-feature with-faillock` |
| sudo rules | `/etc/sudoers.d/<role>` (sudo-rs on 26.04) | `/etc/sudoers.d/<role>` |
| SSH baseline | `/etc/ssh/sshd_config.d/00-hardening.conf`, unit `ssh` | Same file, unit `sshd`; algorithms from `update-crypto-policies` |
| Firewall | `/etc/nftables.conf`, unit `nftables` | `firewall-cmd --permanent`, then `--reload` |
| MAC | `/etc/apparmor.d/local/`, `aa-status` | `semanage`, `setsebool -P`, `getenforce` |
| Audit rules and limits | `/etc/audit/rules.d/`, `/etc/audit/auditd.conf` | Same |
| Kernel settings | `/etc/sysctl.d/60-hardening.conf` | Same |
| Security updates | `/etc/apt/apt.conf.d/50unattended-upgrades` | `/etc/dnf/automatic.conf`, `dnf-automatic.timer` |
| File integrity | `/etc/aide/aide.conf`, `aideinit` | `/etc/aide.conf`, `aide --init` |
| Time | `/etc/chrony/sources.d/` | `/etc/chrony.conf` |
| Disk encryption | `/etc/crypttab`, `systemd-cryptenroll` | `/etc/crypttab`, `systemd-cryptenroll` or `clevis` |
| Log forwarding | `/etc/rsyslog.d/60-forward.conf` | Same |

## Sources

- [OpenSSH manual pages](https://man.openbsd.org/sshd_config) and [release notes](https://www.openssh.com/releasenotes.html) (keywords, defaults, `-t` and `-T`, `PerSourcePenalties` in 9.8, `mlkem768x25519-sha256` default in 10.0)
- [Ubuntu 26.04 LTS release notes](https://documentation.ubuntu.com/release-notes/26.04/) (OpenSSH 10.2, systemd 259, Linux 7.0, sudo-rs)
- [Ubuntu sshd socket activation announcement](https://discourse.ubuntu.com/t/sshd-now-uses-socket-based-activation-ubuntu-22-10-and-later/30189) (`ssh.socket` and port changes)
- [Ubuntu 24.04 LTS release notes](https://discourse.ubuntu.com/t/ubuntu-24-04-lts-noble-numbat-release-notes/39890) (unprivileged user namespace restriction)
- [Ubuntu Server: time synchronization](https://ubuntu.com/server/docs/explanation/networking/about-time-synchronisation/) and [chrony client how-to](https://documentation.ubuntu.com/server/how-to/networking/chrony-client) (chrony default since 25.10, NTS sources, DHCP sources)
- [Ubuntu Server: AppArmor](https://ubuntu.com/server/docs/how-to/security/apparmor/) and [automatic updates](https://ubuntu.com/server/docs/how-to/software/automatic-updates/) (`needrestart` service restarts from 24.04, `override_rc`)
- [Ubuntu Security Guide](https://documentation.ubuntu.com/security/compliance/usg/) (supported releases, `usg audit`)
- [Red Hat: new for developers in RHEL 10.3 and 9.9](https://developers.redhat.com/articles/2026/11/11/new-for-developers-in-rhel-10-3-and-9-9) (release date) and [RHEL 9.8 release notes](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/9.8_release_notes/new-features) (OpenSSH 9.9 in RHEL 9)
- [sudo-rs](https://github.com/trifectatechfoundation/sudo-rs) (supported `sudoers` subset, syslog-only logging)
- [nftables wiki](https://wiki.nftables.org) and [nft(8)](https://manpages.ubuntu.com/manpages/noble/en/man8/nft.8.html) (rulesets, logging, `-c`, `-f`, `-a`), and Debian's [packaged nftables unit](https://sources.debian.org/src/nftables/1.0.6-2%2Bdeb12u2/debian/nftables.service) (`ExecStop` runs `nft flush ruleset`)
- [firewalld manual pages](https://firewalld.org/documentation/man-pages/) (`firewall-cmd`, rich rule language)
- [augenrules(8)](https://man7.org/linux/man-pages/man8/augenrules.8.html) (merge order, placement of `-D`, `-b`, `-f` and `-e`)
- [auditctl(8)](https://man7.org/linux/man-pages/man8/auditctl.8.html), [auditd.conf(5)](https://man7.org/linux/man-pages/man5/auditd.conf.5.html) and the kernel's [audit permission classes](https://github.com/torvalds/linux/blob/master/include/asm-generic/audit_write.h) (rule fields, `-c` and stopping at the first error, `-f`, `-e 2`, space actions, which system calls `perm` matches)
- [Kernel IP sysctl documentation](https://docs.kernel.org/networking/ip-sysctl.html) (how `all` and per-interface redirect values combine, IPv6 `accept_source_route` values) and [sysctl.d(5)](https://man7.org/linux/man-pages/man5/sysctl.d.5.html) (file order across directories)
- [Kernel sysctl documentation](https://docs.kernel.org/admin-guide/sysctl/kernel.html), [fs sysctls](https://docs.kernel.org/admin-guide/sysctl/fs.html) and [Yama](https://docs.kernel.org/admin-guide/LSM/Yama.html) (`kptr_restrict`, `unprivileged_bpf_disabled`, `kexec_load_disabled`, `protected_*`, `ptrace_scope`)
- [sulogin(8)](https://man7.org/linux/man-pages/man8/sulogin.8.html) (locked root account at the rescue console)
- [semanage-port(8)](https://man7.org/linux/man-pages/man8/semanage-port.8.html), [pam_faillock(8)](https://manpages.ubuntu.com/manpages/noble/en/man8/pam_faillock.8.html) and [sudoers(5)](https://www.sudo.ws/docs/man/sudoers.man/) (SELinux ports, lockout, `@includedir` naming, commands with and without arguments)
- [journalctl(1)](https://man7.org/linux/man-pages/man1/journalctl.1.html) (groups that read the system journal, `--rotate` and `--vacuum-size`)
- [dnf-automatic(8)](https://www.man7.org/linux/man-pages/man8/dnf-automatic.8.html) (`upgrade_type`, `reboot`, timers)
- [systemd-cryptenroll(1)](https://man7.org/linux/man-pages/man1/systemd-cryptenroll.1.html) and [systemd-journal-upload(8)](https://man7.org/linux/man-pages/man8/systemd-journal-upload.service.8.html) (PCR meanings, TPM2 enrollment, upload keys and port)
- [Debian cryptsetup bug 1031254](https://bugs.debian.org/cgi-bin/bugreport.cgi?bug=1031254) (initramfs-tools does not process systemd TPM2 crypttab options at early boot)
- [chrony documentation](https://chrony-project.org/documentation.html) (`nts`, `nocerttimecheck`, NTS-KE port 4460, `chronyc authdata` columns and socket-only access)
- [RFC 8915](https://www.rfc-editor.org/rfc/rfc8915.html) (what NTS protects, and the delay attacks it cannot prevent)
- [rsyslog documentation](https://docs.rsyslog.com) and its [queue concepts](https://docs.rsyslog.com/doc/concepts/queues.html) (`omfwd`, TLS, `maxDiskSpace`, `saveOnShutdown`, crash durability)
- [Docker packet filtering and firewalls](https://docs.docker.com/engine/network/packet-filtering-firewalls/) (published ports routed before the host input rules, the `docker` firewalld zone) and [live restore](https://docs.docker.com/engine/daemon/live-restore/) (patch-release upgrades only, unchanged daemon options, log buffer)
- [Docker Engine security](https://docs.docker.com/engine/security/) and [dockerd reference](https://docs.docker.com/reference/cli/dockerd/) (`docker` group warning, rootless mode, `daemon.json` keys)
- [Podman documentation](https://docs.podman.io) (`podman run`, `podman info`, `--userns=auto`)
- [Kubernetes ports and protocols](https://kubernetes.io/docs/reference/networking/ports-and-protocols/) (cluster ports)
- [Lynis releases](https://github.com/CISOfy/lynis/releases) (3.1.7, hardening index)
- [ComplianceAsCode content](https://github.com/ComplianceAsCode/content) (RHEL 10 and Ubuntu 24.04 profile IDs)
- [CIS Ubuntu Linux benchmarks](https://www.cisecurity.org/benchmark/ubuntu_linux) and [CIS Red Hat Enterprise Linux benchmarks](https://www.cisecurity.org/benchmark/red_hat_linux) (benchmark versions as of 2026-12-09)
