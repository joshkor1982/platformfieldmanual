---
title: "Linux Hardening Field Manual"
description: "Lock down a Linux host that runs containers: accounts, SSH, firewall, mandatory access control, audit, updates, integrity, encryption, logging and a CIS self-check, on Ubuntu and RHEL."
sidebar:
  label: "Linux Hardening"
  order: 51
---

Download the [Linux Hardening PDF](/field-manuals/linux_hardening.pdf) for offline use, the [EPUB](/field-manuals/epub/linux_hardening.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#linux-hardening-field-manual).

## About This Manual

This manual walks you through locking down a Linux host that runs containers: accounts, SSH, the firewall, mandatory access control, audit, kernel settings, updates, file integrity, time, disk encryption, the container runtime, off-box logging and a scanner self-check, ending with a checklist you can run on every new host. It assumes you can manage services and read the journal, as taught in the [Linux and systemd Field Manual](/docs/linux_systemd/), and use SSH, as taught in the [SSH Field Manual](/docs/ssh/). It leaves Kubernetes cluster security to the [Kubernetes Security Field Manual](/docs/kubernetes_security/), runtime threat detection to the [Falco Field Manual](/docs/falco/) and credential storage to the [Secrets Field Manual](/docs/secrets/).

Commands, keys and defaults were checked on 2026-12-09 against the OpenSSH, audit, nftables, firewalld, systemd and chrony manual pages, the kernel documentation, the Ubuntu and Red Hat documentation and the CIS benchmark listings. The manual covers the two families you meet in the field: **Ubuntu** 24.04 LTS and 26.04 LTS (26.04 ships OpenSSH 10.2, systemd 259, Linux 7.0, sudo-rs as the default `sudo` and chrony as the default time daemon) and **RHEL** 9.9 and 10.3 (both released 2026-11-11 with OpenSSH 9.9p1). Sample output appears only where it is deterministic. Commands that need root use `sudo`; where Ubuntu and RHEL differ, the Ubuntu command comes first.

Print the release you are on before you start:

```console
$ cat /etc/os-release
```

## What It Is

Hardening a host means three things: removing ways in, shrinking what an intruder can do after getting in, and keeping evidence of what happened. A default server install leaves all three loose. Password logins are allowed, every port a package opens is reachable, an administrator's mistake goes unrecorded, and logs live only on the machine an attacker would want to clean up.

A concrete example shows how the layers work together. An attacker steals a developer's laptop and finds an SSH key. On a hardened host the key alone gets nowhere from outside the management network, because the firewall drops SSH from other addresses. From inside it, the account has no blanket `sudo`, so the attacker cannot reach root. If they find another way, mandatory access control confines the compromised service, the audit log records each privileged command, and those records have already been shipped to a collector the attacker cannot reach.

A few terms recur. **Least privilege** means each account and process gets only the access its job needs. **Mandatory access control** (MAC) is a kernel policy, AppArmor on Ubuntu and SELinux on RHEL, that confines programs even when they run as root. The **audit subsystem** (`auditd`) records security-relevant system calls. A **CIS Benchmark** is a published hardening baseline from the Center for Internet Security that scanners check a host against.

Many steps here can lock you out of the host you are hardening. Each one carries a warning and a recovery path. The standing rule for all of them: keep a second session open, on the console or over SSH, until a fresh connection has proven the change.

## Threat Model for a Container Host

Hardening starts with knowing what you defend, from whom, and what you accept. Write this down once per fleet; every later section closes one of the gaps it names.

What you defend on a host that runs containers:

- The host kernel, which every container shares. A kernel escape is a host compromise.
- The container runtime socket. Anyone who can talk to it can start a privileged container and own the host.
- Credentials at rest: SSH keys, kubeconfigs, registry tokens, cluster join tokens, and the disk itself if the host is stolen or decommissioned carelessly.
- The audit trail. An attacker who can edit or stop logging can hide.

Who you defend against, in the order you usually meet them:

- Internet scanners and credential stuffing against SSH and exposed cluster ports.
- A compromised workload trying to reach the runtime socket, the kubelet, the cloud metadata service or another node.
- A person with a valid login doing more than their role allows, by accident or on purpose.
- Someone with physical access to the disk.

What you accept: containers share the kernel, so you do not get virtual machine isolation, and the runtime runs as root unless you go rootless.

## Accounts and sudo

Accounts come first because every other control assumes you know who did what. Nobody logs in as root, every person has their own account, and privilege comes through `sudo` rules that name commands. Shared accounts destroy the audit trail; a `sudo` rule that grants `ALL` is root with extra steps.

List accounts whose password field holds a usable hash, rather than a lock marker (`!` or `*`):

```console
$ sudo awk -F: '$2 !~ /^[!*]/ {print $1}' /etc/shadow
```

Find accounts with UID 0 other than root:

```console
$ awk -F: '$3 == 0 && $1 != "root"' /etc/passwd
```

Find accounts with an empty password field:

```console
$ sudo awk -F: '$2 == ""' /etc/shadow
```

Lock the root password. `sudo` still works, and console recovery through single-user mode still works:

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

Password quality comes from `pam_pwquality`, configured in `/etc/security/pwquality.conf`. Set the few values that matter and leave the credit settings alone; length beats complexity:

```ini
minlen = 14
minclass = 2
dictcheck = 1
usercheck = 1
enforce_for_root
```

Lockout after repeated failures comes from `pam_faillock`, configured in `/etc/security/faillock.conf`. On RHEL, turn it on with `sudo authselect enable-feature with-faillock`; on Ubuntu, add the `preauth`, `authfail` and `authsucc` lines to the PAM auth stack as `pam_faillock(8)` shows. The values:

```ini
deny = 5
unlock_time = 900
fail_interval = 900
```

`faillock --user <user>` shows the failure records. Clear them after a legitimate lockout:

```console
$ sudo faillock --user <user> --reset
```

Put `sudo` rules in `/etc/sudoers.d/`, one file per role. The directory is read through `@includedir`, which skips file names that contain a dot or end in `~`, so name files without an extension. A rule names who, on which hosts, as whom, and what:

```text
Cmnd_Alias CONTAINER_OPS = /usr/bin/systemctl restart containerd, /usr/bin/journalctl
%cluster-ops ALL = (root) CONTAINER_OPS
%cluster-admins ALL = (ALL) ALL
```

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

With accounts in order, close the main remote way in. The goal is keys only, no root login, a named group of who may connect, and the distribution's algorithm defaults. The [SSH Field Manual](/docs/ssh/) explains each `sshd_config` keyword and key management; this section turns them into a fleet baseline you can roll out without locking yourself out.

:::caution
A wrong `sshd_config` locks you out of every host that gets it. Before each change, open a second SSH session and leave it connected, test the configuration with `sshd -t`, and know how to reach the console (hypervisor, IPMI, cloud serial console) if both sessions die.
:::

Both families include `/etc/ssh/sshd_config.d/*.conf` at the top of `sshd_config`, and sshd keeps the first value it reads for each keyword. A drop-in therefore overrides the main file, and a drop-in named `00-` wins over the `50-cloud-init.conf` that cloud images ship. Write `/etc/ssh/sshd_config.d/00-hardening.conf`:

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

Keep `authorized_keys` tight. With the default `StrictModes yes`, sshd ignores a key file that others can write; keep `~/.ssh` at mode 700 and the file at 600. Restrict what an automation key may do with options in front of the key:

```text
restrict,from="192.0.2.0/24",command="/usr/local/bin/backup-pull" ssh-ed25519 AAAA... backup@ci
```

:::note
Ubuntu 22.10 and later start sshd through socket activation (`ssh.socket`). A systemd generator copies `Port` and `ListenAddress` from `sshd_config` into the socket unit, so after changing either, run `sudo systemctl daemon-reload` and `sudo systemctl restart ssh.socket`, or the host keeps listening on the old port.
:::

### Throttle Repeated Failures

Keys stop password guessing, but scanners still fill the log and consume connections. OpenSSH 9.8 and later include `PerSourcePenalties`, which throttles source addresses that keep failing authentication and is on by default upstream. That covers Ubuntu 25.04 and later (26.04 ships 10.2), RHEL 10 and RHEL 9.8 and later (9.9p1). Confirm it on your host:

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

A stolen key is still a working key. `libpam-google-authenticator` (Ubuntu) or `google-authenticator` (EPEL on RHEL) adds a time-based code as a second factor. Each user runs `google-authenticator` once, the PAM `sshd` stack gets `auth required pam_google_authenticator.so`, and sshd needs `KbdInteractiveAuthentication yes` plus `AuthenticationMethods publickey,keyboard-interactive` so the key is checked first and the code second. Test it on one host with the module's `nullok` option, so users without a code are not locked out yet, before you roll it to a fleet.

## The Firewall

SSH is now locked down, but every other listening port is still reachable. The firewall closes them: default deny inbound, SSH from the management range only, the cluster ports a node needs, and a logged drop for everything else. On Ubuntu, write nftables directly; on RHEL, drive firewalld, which writes nftables for you. The [Networking Field Manual](/docs/networking/) covers both tools in general.

:::caution
A ruleset that lacks your management range or the SSH port drops your own session and every session after it. Before the first load, open a console you can reach without the network, and check the file with `nft -c -f` so a syntax error cannot leave the host half-configured. Keep the loopback and established-connection rules; without them DNS, the cluster and your own session break.
:::

Ubuntu installs ufw as its default frontend. Two managers on one host fight, so disable ufw before you load your own ruleset:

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
- `<3>` The node and control plane addresses. A CNI that uses an overlay adds its own ports; check the CNI's documentation.
- `<4>` `policy drop` is the default deny; every rule below it is an exception.
- `<5>` SSH only from management. A jump host in this range is the normal shape.
- `<6>` The Kubernetes defaults: API server 6443, etcd 2379-2380, kubelet 10250, kube-proxy 10256, then NodePort 30000-32767. A container host outside a cluster deletes these lines.
- `<7>` The line above logs what reaches the bottom, rate limited so a scan cannot fill the journal; the prefix is what you search for later. Then the packet is counted and dropped.

There is no `forward` chain on purpose. Docker and CNI plugins install their own forward rules in their own tables, and a drop verdict in any base chain is final, so a `policy drop` forward chain in your table overrides their accepts and cuts container traffic. Leave forwarding to the runtime.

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

`sudo nft -a list ruleset` prints the live ruleset with handles and counters. Read what was dropped in the last hour:

```console
$ sudo journalctl -k --since -1h -g 'nft-drop'
```

On RHEL, firewalld is the manager and the `public` zone is the default. Print what it currently allows:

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

Confirm from the second session. `firewall-cmd --get-active-zones` shows which interface sits in which zone; a node with two NICs often has its cluster NIC in the wrong one. `firewall-cmd --runtime-to-permanent` keeps runtime changes you made while testing.

## Mandatory Access Control

The firewall limits who can reach a service; mandatory access control limits what the service can touch once reached. Keep AppArmor (Ubuntu) and SELinux (RHEL) enforcing. When something is denied, read the denial and fix the policy; turning MAC off to make a service start is the move this section exists to prevent.

### AppArmor on Ubuntu

Show what is loaded and in which mode:

```console
$ sudo aa-status
```

Profiles live in `/etc/apparmor.d/`, traditionally named after the binary's path with `/` replaced by `.`. Ubuntu 24.04 and later ship many more profiles, including ones that gate unprivileged user namespaces; a program that stops working after an upgrade has usually met one.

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

Print the mode; the only acceptable answer on a production host is `Enforcing`:

```console
$ getenforce
```

The persistent setting is `SELINUX=enforcing` in `/etc/selinux/config`. Setting `disabled` there no longer turns SELinux fully off on current RHEL; a host that must boot without it uses the `selinux=0` kernel parameter, and you should not have one.

Read recent denials with user and context names resolved:

```console
$ sudo ausearch -m AVC,USER_AVC -ts recent -i
```

Get a plain-language explanation; this needs the `setroubleshoot-server` package:

```console
$ sudo sealert -a /var/log/audit/audit.log
```

Most denials have one of three fixes, and a custom policy module is the last resort, not the first. A service listening on a port the policy does not know needs the port added to the right type (use `-m` instead of `-a` when `semanage port -l` shows the port already assigned to another type):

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
`setenforce 0` turns enforcement off for the whole host until the next boot and stops protecting every other service while you debug one. Make one domain permissive instead; the rest of the host stays enforced and the domain still logs what would have been denied.
:::

Make a single domain permissive while you collect denials; `semanage permissive -d` removes it again:

```console
$ sudo semanage permissive -a <domain>_t
```

`restorecon -nvr <path>` reports mislabeled files under a path without changing anything; run it before you blame the policy.

## Audit Logging With auditd

The sections so far prevent; this one proves. auditd records who did what at the system call level: every change to `sudo` rules, every write under `/etc`, every command a logged-in user runs as root.

Install the package (`auditd` on Ubuntu, `audit` on RHEL), then write rules as files in `/etc/audit/rules.d/`, which `augenrules` merges in natural sort order. Write `/etc/audit/rules.d/50-hardening.rules`:

```text
-D
-b 8192
-f 1

-a always,exit -F arch=b64 -F path=/etc/sudoers -F perm=wa -k sudoers
-a always,exit -F arch=b64 -F dir=/etc/sudoers.d -F perm=wa -k sudoers
-a always,exit -F arch=b64 -F dir=/etc -F perm=wa -k etc_changes

-a always,exit -F arch=b64 -F dir=/etc/docker -F perm=wa -k runtime_config
-a always,exit -F arch=b64 -F dir=/etc/containerd -F perm=wa -k runtime_config
-a always,exit -F arch=b64 -F path=/run/docker.sock -F perm=a -k runtime_sock
-a always,exit -F arch=b64 -F path=/run/containerd/containerd.sock -F perm=a -k runtime_sock

-a always,exit -F arch=b64 -S execve -F euid=0 -F auid>=1000 -F auid!=unset -k priv_cmd
-a always,exit -F arch=b32 -S execve -F euid=0 -F auid>=1000 -F auid!=unset -k priv_cmd

-e 2
```

What each group does, top to bottom:

- `-D` deletes existing rules, `-b` sets the kernel backlog, and `-f 1` makes a failure print a kernel message rather than panic the host.
- The `sudoers` and `etc_changes` rules are the system call form of a file watch. `perm=wa` means write and attribute change. `auditctl(8)` requires the `arch` field before `perm` (and before `-S`), so it knows which system call table to use. `dir=` watches a whole tree, and `/etc` is noisy during package upgrades; see "Audit Log Fills the Disk" if it is too noisy for you.
- The `runtime_config` rules record changes to the runtime's configuration, and the `runtime_sock` rules record changes to the sockets' owner or mode, such as someone making the Docker socket world-writable.
- The `priv_cmd` rules record commands run as root by a real logged-in user: `sudo`, `su` and setuid programs. x86_64 needs both the b64 and b32 rules because system call numbers differ between the two tables.
- `-e 2` locks the rules until reboot. An attacker with root cannot quietly remove a rule; neither can you, so it goes last and only once the rules are stable.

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

:::note
With `-e 2` loaded, rule changes need a reboot. On RHEL, the auditd unit refuses `systemctl stop auditd`; use `sudo service auditd restart` when you must restart the daemon itself, and `augenrules --load` when you only changed rules.
:::

`ausearch` filters events and `aureport` summarizes them. List every privileged command from today, with names resolved:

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

`aureport -m` lists account modifications: new users, group edits, password changes. Keep the log bounded in `/etc/audit/auditd.conf`. These five lines decide whether a full disk stops the host or only the log (`max_log_file` is in megabytes):

```ini
max_log_file = 50
num_logs = 10
max_log_file_action = rotate
space_left_action = syslog
admin_space_left_action = suspend
```

`suspend` stops writing audit records when the admin threshold is crossed; `halt` stops the host. Choose `halt` only where the compliance regime says a host must not run unaudited, and only after testing what that does to a cluster node.

## Kernel and sysctl Hardening

With the system call trail in place, turn to the kernel itself. A handful of kernel settings close whole classes of attack at no cost. Write them to `/etc/sysctl.d/60-hardening.conf`; the file name sorts after the distribution's own files, so your values win:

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
net.ipv6.conf.all.accept_source_route = 0
```

- `<1>` Kernel pointers print as zeros for everyone; a leaked kernel address is the first step of most kernel exploits.
- `<2>` Only processes with `CAP_SYSLOG` may read the kernel ring buffer, which otherwise leaks addresses and hardware details to every user.
- `<3>` A process may trace only its own descendants. Value 1 keeps debuggers working on programs they start; value 2 limits attaching to processes with `CAP_SYS_PTRACE`; value 3 forbids it entirely and cannot be undone until reboot.
- `<4>` Unprivileged `bpf()` is off. Ubuntu and RHEL already default to 2, which an administrator can change at runtime; value 1 cannot be undone until reboot. Container runtimes and CNIs load BPF programs as root and are unaffected.
- `<5>` The hard link, symlink, FIFO and regular-file protections stop a class of races in world-writable sticky directories such as `/tmp`; value 2 extends the FIFO and file protections to group-writable sticky directories.
- `<6>` Loose reverse path filtering. Strict mode (1) drops legitimate traffic on multi-homed cluster nodes with asymmetric routes; loose mode still drops packets from addresses with no route at all. Some CNIs document their own `rp_filter` requirements; check yours before applying.
- `<7>` No ICMP redirects in either direction and no source routing. A host is not a router and must not let a neighbor rewrite its routes.

Two settings are absent on purpose. `net.ipv4.ip_forward` must stay at 1 on a container host; the runtime sets it and containers need it. `kernel.kexec_load_disabled=1` cannot be undone until reboot and breaks kdump crash dumps, so set it only where you do not collect them.

Apply every file in the sysctl directories:

```console
$ sudo sysctl --system
```

Read one value back:

```console
$ sysctl net.ipv4.conf.all.accept_redirects
net.ipv4.conf.all.accept_redirects = 0
```

## Unattended Security Updates and Reboot Windows

A hardened configuration decays as vulnerabilities are published against the packages under it, so security updates should install themselves. Reboots happen in a window you choose, or not at all on a node the cluster must drain first. The failure to design against is a node rebooting at 02:00 with ten pods on it and no drain.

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

`Automatic-Reboot "false"` on a cluster node means a kernel update waits for you. Set it to `"true"` with a time only on hosts nothing depends on, or hand reboots to a cluster-aware tool that drains first.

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

`reboot = when-needed` reboots after an update that requires it; keep `never` on cluster nodes for the same drain reason. Turn on the timer that follows this file:

```console
$ sudo systemctl enable --now dnf-automatic.timer
```

The package also ships `dnf-automatic-download.timer`, `dnf-automatic-install.timer` and `dnf-automatic-notifyonly.timer`, which override the file's download and apply settings; enable only one. Move the run into your window with `sudo systemctl edit dnf-automatic.timer`, which creates a drop-in: set `OnCalendar=` once to clear the default, then `OnCalendar=*-*-* 03:00:00` and a `RandomizedDelaySec=` so a fleet does not start at once. Ask whether a reboot is pending; exit status 1 means yes:

```console
$ sudo dnf needs-restarting -r
```

## File Integrity With AIDE

Updates change files you expect to change; file integrity monitoring catches the ones you did not. AIDE (Advanced Intrusion Detection Environment) hashes the files you choose and reports what changed since a baseline: the modified binary, the extra `authorized_keys` line, the new setuid file. It works only if you re-baseline after every planned change; a report that is always 400 lines long goes unread.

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

Integrity checks, certificates, Kerberos and audit evidence all assume the clocks agree. A host whose clock drifts fails TLS handshakes in ways that look like network faults (the [TLS and Certificates Field Manual](/docs/tls_certificates/) shows the symptom), and its audit log cannot be lined up against anyone else's. Treat time as a security dependency and authenticate it with **NTS** (Network Time Security), which signs time responses so an attacker on the path cannot shift your clock.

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

Confirm NTS authenticated each server; without this check, `nts` in the configuration is a wish, not a control:

```console
$ chronyc -N authdata
```

## Disk Encryption at Rest and Secure Boot

Everything so far protects a running host. LUKS (Linux Unified Key Setup) disk encryption protects data on a disk that leaves your control: a stolen laptop, a drive returned under warranty, a decommissioned node. It does nothing against an attacker on the running host. Secure Boot and a key sealed in the TPM (Trusted Platform Module) let the host open its disk at boot without a passphrase, while refusing to release the key if the boot chain changed.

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

Add a recovery key that is generated rather than chosen, and store the printed key in your secrets vault:

```console
$ sudo systemd-cryptenroll --recovery-key /dev/<device>
```

Enroll the TPM, bound to PCR 7, the platform configuration register that measures the Secure Boot policy. Without `--tpm2-pcrs=` the enrollment binds to no PCRs at all and releases the key on any boot chain, which defeats the point:

```console
$ sudo systemd-cryptenroll --tpm2-device=auto --tpm2-pcrs=7 /dev/<device>
```

Tell the initramfs to use it, in `/etc/crypttab`:

```text
<volume-name> UUID=<uuid> none tpm2-device=auto
```

Rebuild the initramfs after editing `crypttab` (`sudo update-initramfs -u` on Ubuntu, `sudo dracut -f` on RHEL), reboot, and confirm the volume opened without a prompt. On RHEL, clevis does the same binding with `clevis luks bind -d /dev/<device> tpm2 '{"pcr_bank":"sha256","pcr_ids":"7"}'`. Remove a key slot you no longer trust with `cryptsetup luksKillSlot /dev/<device> <slot>`, after confirming another slot still opens the volume.

Secure Boot checks the bootloader and kernel signatures before they run, and PCR 7 records its state. Confirm it is on:

```console
$ mokutil --sb-state
SecureBoot enabled
```

`bootctl status` gives the same answer with firmware and TPM details. A host that must load an unsigned kernel module (some GPU and storage drivers) either signs it with a Machine Owner Key enrolled through `mokutil --import` or does not run Secure Boot. Decide that before you bind the disk to PCR 7, because enrolling a Machine Owner Key changes PCR 7.

## Container Host Specifics

The host is now locked down; the container runtime is the last large way to root. The runtime socket is root, so the goals are rootless where you can, user namespaces where you cannot, no privileged containers, and the host firewall and MAC left on. Everything here keeps a workload compromise from becoming a host compromise. The [Docker Field Manual](/docs/docker/) and [Podman Field Manual](/docs/podman/) cover the runtimes themselves.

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

`no-new-privileges` stops processes gaining privilege through setuid binaries. `live-restore` keeps containers running across a daemon restart, so patching the runtime no longer forces a workload outage. `icc: false` stops containers on the default bridge from talking to each other. `userns-remap` maps container root to an unprivileged range for the `dockremap` user from `/etc/subuid`; it hides existing images and containers, so turn it on when you build the host, not after.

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

Never run `--privileged`. It disables the dropped capabilities, the device restrictions, the read-only kernel mounts, seccomp, and AppArmor or SELinux confinement in one flag; a privileged container is the host. Run with the smallest capability set, no new privileges, a read-only root filesystem and a process limit instead:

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

Every record so far lives on the host, and logs that live only on the host die with it and lie for whoever owns it. Ship the journal and the audit log to a collector, over TLS, as they are written, and keep a bounded local copy for triage. The [Observability Field Manual](/docs/observability/) covers the collector side.

Make the local journal persistent and bounded, and forward to the local syslog socket, in `/etc/systemd/journald.conf.d/10-hardening.conf`:

```ini
[Journal]
Storage=persistent
SystemMaxUse=2G
ForwardToSyslog=yes
```

Restart `systemd-journald` after editing. RHEL's rsyslog reads the journal directly through `imjournal`, so the forward setting is harmless there; on Ubuntu, rsyslog reads the forwarded socket.

Install `rsyslog` if the host lacks it (Debian 12 and later do not install it by default), then forward everything over TLS to the collector. The CA, certificate and key come from your PKI; `x509/name` makes the client check the collector's certificate name, so a spoofed collector cannot harvest your logs. Write `/etc/rsyslog.d/60-forward.conf`:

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
  action.resumeRetryCount="-1"
)
```

The disk-assisted queue (`queue.filename`) and unlimited retries mean a collector outage buffers locally instead of losing events. Restart `rsyslog`, then send a test line and confirm it arrives at the collector:

```console
$ logger -t hardening-test "forwarding check from $(hostname)"
```

Send the audit log too: set `active = yes` in `/etc/audit/plugins.d/syslog.conf` so the same forwarder carries audit records, and budget collector storage for their volume first.

Without rsyslog, `systemd-journal-upload` posts the journal to a `systemd-journal-remote` receiver (port 19532 by default), configured with `URL=`, `ServerKeyFile=`, `ServerCertificateFile=` and `TrustedCertificateFile=` in `/etc/systemd/journal-upload.conf`; it suits a collector that speaks the journal format.

## CIS Style Self-Check

With every control in place, a scanner tells you what you forgot and gives you a number to track over time. The number is not a risk score. Read the failures, decide which ones matter for the host's role, and record the ones you reject with a reason; that record is worth more to an auditor than a higher score.

The CIS Benchmarks publish two profiles. Level 1 is a baseline any organization can adopt with little performance or usability impact; Level 2 is defense in depth for environments where security outweighs convenience, and some of its items break things if applied carelessly. Each recommendation is tagged Automated (a scanner can check it) or Manual. As of 2026-12-09, CIS lists benchmarks for Ubuntu 24.04 (v2.0.0), Ubuntu 26.04 (v1.0.0), RHEL 9 (v3.0.1) and RHEL 10 (v1.0.1).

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

OpenSCAP evaluates a SCAP data stream (a machine-readable benchmark), and the `scap-security-guide` package ships the CIS, STIG and other profiles for the distribution. On RHEL, install `openscap-scanner` and `scap-security-guide`, then list the profiles in the data stream:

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

## When It Breaks

### Locked Out of SSH

Symptom: `Permission denied`, a connection that hangs, or `Connection refused` on a host that accepted you an hour ago.

Get to the console (hypervisor, IPMI, cloud serial console) or use the second session you left open. Print the effective configuration and look for the keyword you changed:

```console
$ sudo sshd -T | grep -iE 'allowgroups|allowusers|permitrootlogin|passwordauthentication|pubkeyauthentication'
```

Read why sshd refused you; `LogLevel VERBOSE` names the key it tried. On RHEL the unit is `sshd`:

```console
$ sudo journalctl -u ssh --since -30m
```

The common causes, in order: your account is not in the `AllowGroups` group; `~/.ssh` or `authorized_keys` is group-writable and `StrictModes` ignored it; another drop-in that sorts earlier sets the same keyword first; fail2ban banned your jump host; `pam_faillock` locked the account; or the firewall lost the management rule.

`sudo fail2ban-client status sshd` shows a ban, `sudo faillock --user <user>` shows a lockout, and `sudo nft list ruleset` shows whether the management rule is still there; the fix for each is in its own section. If the configuration is beyond quick repair, move the drop-in aside, then restart sshd; the shipped configuration accepts keys:

```console
$ sudo mv /etc/ssh/sshd_config.d/00-hardening.conf /root/
```

### Service Blocked by SELinux or AppArmor

Symptom: a service fails to start or a container cannot read its volume, with `Permission denied` on a path whose Unix permissions are correct.

Confirm it is MAC and not file permissions by reading the recent denials:

```console
$ sudo ausearch -m AVC,USER_AVC -ts recent -i
```

On Ubuntu without auditd, `sudo journalctl -k -g 'apparmor="DENIED"'` reads the same from the kernel log. On RHEL, ask what the denial means; `-w` explains without generating policy:

```console
$ sudo ausearch -m AVC -ts recent | audit2allow -w
```

Then fix the cause, not the symptom: a label (`semanage fcontext` plus `restorecon`), a port (`semanage port`), a boolean (`setsebool -P`), or on Ubuntu a rule in `/etc/apparmor.d/local/`. If you must unblock a service in production before the fix is ready, make its single domain permissive with `semanage permissive -a`, or its single profile complain with `aa-complain`, and set a reminder to revert. `setenforce 0` and `aa-teardown` are the wrong tools: they drop protection for every other service.

A container volume on RHEL usually needs the `container_file_t` label. Podman's `:Z` and `:z` volume options relabel the host path for you; never use them on a system directory.

### Firewall Drops Cluster Traffic

Symptom: nodes show `NotReady`, pods on other nodes cannot reach a service here, or `kubectl logs` and `kubectl exec` time out for pods on this node (that is the kubelet port, 10250).

Read what the firewall dropped in the last few minutes; the prefix comes from your ruleset:

```console
$ sudo journalctl -k --since -10m -g 'nft-drop'
```

Each log line carries `SRC=`, `DST=`, `PROTO=` and `DPT=`. Match `DPT` against the cluster ports in "The Firewall" and `SRC` against your cluster range. The usual finds are a new node outside the range, a CNI port you never added (VXLAN 8472/udp for flannel, Geneve 6081/udp for OVN, Cilium's health port), or an overlay that uses IP protocols the `tcp` and `udp` rules do not match.

`sudo nft -a list ruleset` shows which rule counters are climbing. On RHEL, `firewall-cmd --get-active-zones` shows which zone the cluster interface landed in; a NIC in the wrong zone gets the wrong rules. Add the missing port permanently, then run `sudo firewall-cmd --reload`:

```console
$ sudo firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="198.51.100.0/24" port port="8472" protocol="udp" accept'
```

On nftables, add a temporary rule at runtime, prove it fixes the symptom, then write it into `/etc/nftables.conf` so the next boot keeps it:

```console
$ sudo nft add rule inet filter input ip saddr 198.51.100.0/24 udp dport 8472 accept
```

### Container Networking Breaks After a Firewall Reload

Symptom: right after `nft -f /etc/nftables.conf` or a restart of the `nftables` service, containers lose outbound access, published ports stop answering, or pods cannot reach services.

The ruleset file starts with `flush ruleset`, which deleted the tables Docker, kube-proxy and the CNI plugin had created. Confirm by listing the tables; only yours remain:

```console
$ sudo nft list tables
```

Restart the components that own the missing tables (`sudo systemctl restart docker`, the kube-proxy and CNI pods, fail2ban), then replace `flush ruleset` with the declare-and-delete lines for your own table shown in "The Firewall", so the next reload touches only your table.

### Audit Log Fills the Disk

Symptom: `/var/log/audit` is the biggest directory on the root filesystem, `auditctl -s` shows a rising `lost` count, or auditd stopped logging after `admin_space_left` tripped.

Find the key that generates the volume:

```console
$ sudo aureport -k --summary
```

`sudo aureport -x --summary -ts today` then narrows it to the noisy executable. The usual culprit is the `/etc` directory watch during package upgrades, or the `priv_cmd` rule on a host where an automation account runs many root commands. Fix the rule, not the disk: scope the watch to the files that matter, or exclude the noisy process by `auid` or `exe`. Then check `auditd.conf`: `max_log_file` and `num_logs` set the ceiling, `max_log_file_action = rotate` keeps to it, and `space_left_action = syslog` warns you before `admin_space_left_action` suspends logging. Sending auditd `SIGUSR1` rotates the current log immediately. With `-e 2`, the rule change takes effect at the next reboot; plan it with a drain.

### Unattended Upgrade Rebooted a Node

Symptom: a node disappeared from the cluster at 02:00 and came back ten minutes later with its pods rescheduled, or did not come back at all.

Confirm it was a planned reboot and not a crash:

```console
$ journalctl --list-boots
```

Read what the updater did in the minutes before the reboot; on RHEL, `sudo journalctl -u dnf-automatic --since yesterday` is the equivalent:

```console
$ sudo grep -i reboot /var/log/unattended-upgrades/unattended-upgrades.log
```

The fix is the policy, not the package: `Automatic-Reboot "false"` or `reboot = never` on cluster nodes, and a cluster-aware reboot tool that cordons, drains, reboots and uncordons one node at a time when `/var/run/reboot-required` appears or `dnf needs-restarting -r` returns 1. Kured is the common choice on Kubernetes. If the node did not come back, the console shows whether it is waiting for a LUKS passphrase because a firmware update changed PCR 7; the recovery key from "Disk Encryption at Rest and Secure Boot" opens it.

## Quick Reference

### Hardening Checklist

Run this top to bottom on a new host, before it joins a cluster and before it holds anything you cannot rebuild. Each line names the section that explains it and the command that proves it.

1. Record the release with `cat /etc/os-release`, and patch to current before anything else.
2. Root password locked: `sudo passwd -S root` shows `L` (Ubuntu) or `LK` (RHEL). ("Accounts and sudo")
3. No second UID 0 and no empty passwords: the two `awk` checks return nothing.
4. Every person has their own account, in the `ssh-users` group, with a key.
5. Unused accounts locked with `usermod -L -e 1`; service accounts on `nologin`.
6. `pwquality.conf` and `faillock.conf` set; `faillock` lists nothing unexpected.
7. `sudo` rules in `/etc/sudoers.d/` name commands; `sudo -l -U <user>` shows no surprise `ALL`.
8. SSH drop-in in place: `sudo sshd -T` shows `permitrootlogin no`, `passwordauthentication no` and `allowgroups ssh-users`. ("SSH Hardening")
9. A password login attempt fails with `Permission denied (publickey)`.
10. `sshd -T` shows `persourcepenalties` enabled, or fail2ban or sshguard runs with the management range in `ignoreip`.
11. Firewall default deny: `sudo nft list ruleset` shows `policy drop` on input, SSH from management only and cluster ports from the cluster range only; the file has no `flush ruleset`. On RHEL, `firewall-cmd --list-all` shows no bare `ssh` service. ("The Firewall")
12. Firewall persists: `systemctl is-enabled nftables` (or `firewalld`) prints `enabled`.
13. Drops are logged: `journalctl -k -g nft-drop` shows entries after a port scan from outside.
14. MAC enforcing: `getenforce` prints `Enforcing`, or `aa-status` shows profiles in enforce mode and none disabled. ("Mandatory Access Control")
15. auditd running with your rules: `sudo auditctl -l` lists the `sudoers`, `etc_changes`, `runtime_config`, `runtime_sock` and `priv_cmd` keys; `auditctl -s` shows `enabled 2` once stable. ("Audit Logging With auditd")
16. `auditd.conf` bounds the log, and `space_left_action` is not `ignore`.
17. sysctl file applied: `sysctl net.ipv4.conf.all.accept_redirects` prints `0` and `sysctl kernel.kptr_restrict` prints `2`. ("Kernel and sysctl Hardening")
18. Security updates automatic: `systemctl list-timers` shows `apt-daily-upgrade.timer` or `dnf-automatic.timer`; the reboot policy matches the host's role. ("Unattended Security Updates and Reboot Windows")
19. AIDE baseline built after all of the above, with the database and configuration copied off host and a check scheduled. ("File Integrity With AIDE")
20. Time authenticated: `chronyc -N authdata` shows NTS for every server, and `chronyc tracking` shows a selected source. ("Time Sync as a Security Control")
21. Disk encrypted where the threat model needs it: `cryptsetup luksDump` shows a TPM token and a recovery slot, the header is backed up off host, and `mokutil --sb-state` prints `SecureBoot enabled`. ("Disk Encryption at Rest and Secure Boot")
22. Runtime socket group has no surprise members (`getent group docker`); `daemon.json` sets `no-new-privileges` and `live-restore`; rootless or user namespaces where possible; no privileged containers. ("Container Host Specifics")
23. Workload namespaces carry a `pod-security.kubernetes.io/enforce` label.
24. Journal persistent and bounded; rsyslog or journal upload forwards over TLS; a `logger` test line reaches the collector; audit records included. ("Logging Off the Box")
25. Scanner run and reviewed with `lynis audit system` or `oscap xccdf eval`, each accepted failure recorded with a reason. ("CIS Style Self-Check")
26. Second session closed only after every step above has been proven from a fresh connection.

### Where Each Setting Lives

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
- [Ubuntu Server: AppArmor](https://ubuntu.com/server/docs/how-to/security/apparmor/) and [automatic updates](https://ubuntu.com/server/docs/how-to/software/automatic-updates/)
- [Ubuntu Security Guide](https://documentation.ubuntu.com/security/compliance/usg/) (supported releases, `usg audit`)
- [Red Hat: new for developers in RHEL 10.3 and 9.9](https://developers.redhat.com/articles/2026/11/11/new-for-developers-in-rhel-10-3-and-9-9) (release date) and [RHEL 9.8 release notes](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/9.8_release_notes/new-features) (OpenSSH 9.9 in RHEL 9)
- [sudo-rs](https://github.com/trifectatechfoundation/sudo-rs) (supported `sudoers` subset, syslog-only logging)
- [nftables wiki](https://wiki.nftables.org) and [nft(8)](https://manpages.ubuntu.com/manpages/noble/en/man8/nft.8.html) (rulesets, logging, `-c`, `-f`, `-a`)
- [firewalld manual pages](https://firewalld.org/documentation/man-pages/) (`firewall-cmd`, rich rule language)
- [auditctl(8)](https://man7.org/linux/man-pages/man8/auditctl.8.html), [auditd.conf(5)](https://man7.org/linux/man-pages/man5/auditd.conf.5.html) and the kernel's [audit permission classes](https://github.com/torvalds/linux/blob/master/include/asm-generic/audit_write.h) (rule fields, `-f`, `-e 2`, space actions, which system calls `perm` matches)
- [Kernel sysctl documentation](https://docs.kernel.org/admin-guide/sysctl/kernel.html), [fs sysctls](https://docs.kernel.org/admin-guide/sysctl/fs.html) and [Yama](https://docs.kernel.org/admin-guide/LSM/Yama.html) (`kptr_restrict`, `unprivileged_bpf_disabled`, `protected_*`, `ptrace_scope`)
- [semanage-port(8)](https://man7.org/linux/man-pages/man8/semanage-port.8.html), [pam_faillock(8)](https://manpages.ubuntu.com/manpages/noble/en/man8/pam_faillock.8.html) and [sudoers(5)](https://www.sudo.ws/docs/man/sudoers.man/) (SELinux ports, lockout, `@includedir` naming)
- [dnf-automatic(8)](https://www.man7.org/linux/man-pages/man8/dnf-automatic.8.html) (`upgrade_type`, `reboot`, timers)
- [systemd-cryptenroll(1)](https://man7.org/linux/man-pages/man1/systemd-cryptenroll.1.html) and [systemd-journal-upload(8)](https://man7.org/linux/man-pages/man8/systemd-journal-upload.service.8.html) (PCR binding default, upload keys and port)
- [chrony documentation](https://chrony-project.org/documentation.html) (`nts`, `chronyc authdata`)
- [rsyslog documentation](https://docs.rsyslog.com) (`omfwd`, TLS, queues)
- [Docker Engine security](https://docs.docker.com/engine/security/) and [dockerd reference](https://docs.docker.com/reference/cli/dockerd/) (`docker` group warning, rootless mode, `daemon.json` keys)
- [Podman documentation](https://docs.podman.io) (`podman run`, `podman info`, `--userns=auto`)
- [Kubernetes ports and protocols](https://kubernetes.io/docs/reference/networking/ports-and-protocols/) (cluster ports)
- [Lynis releases](https://github.com/CISOfy/lynis/releases) (3.1.7, hardening index)
- [ComplianceAsCode content](https://github.com/ComplianceAsCode/content) (RHEL 10 and Ubuntu 24.04 profile IDs)
- [CIS Ubuntu Linux benchmarks](https://www.cisecurity.org/benchmark/ubuntu_linux) and [CIS Red Hat Enterprise Linux benchmarks](https://www.cisecurity.org/benchmark/red_hat_linux) (benchmark versions as of 2026-12-09)
