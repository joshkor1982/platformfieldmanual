---
title: "SSH Field Manual"
description: "OpenSSH from first connection to fleet access: keys, host verification, client config, the agent, jump hosts, tunnels, server settings, certificates and debugging."
sidebar:
  label: "SSH"
  order: 13
---

Download the [SSH PDF](/field-manuals/ssh.pdf) for offline use, the [EPUB](/field-manuals/epub/ssh.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#ssh-field-manual).

## About This Manual

This manual covers OpenSSH: the client tools (`ssh`, `ssh-keygen`, `ssh-agent`, `ssh-add`, `scp`, `sftp`) and the server (`sshd` and `sshd_config`). It takes you from what SSH is and how a first connection works, through keys, client configuration, jump hosts and tunnels, to the server settings and certificates that run access for a fleet. File transfer gets a summary here; [the Moving Data manual](/docs/moving_data/) owns it. Host hardening beyond the SSH essentials belongs to [the Linux Hardening manual](/docs/linux_hardening/). You need a shell on a Linux or macOS machine and, for the server sections, `sudo` on a Linux host. [The Networking manual](/docs/networking/) covers the addresses, ports and firewalls underneath.

Every command and option was checked against the OpenSSH manual pages and release notes on 2026-12-09. The manual was written against **OpenSSH 10.6p2**, released 2026-11-05 and current on the check date. Distributions ship older versions (Ubuntu 26.04 LTS ships 10.2; RHEL 10 ships 9.9), and most of this manual works unchanged back to OpenSSH 8.x. Where a feature needs a newer release, the text names the version. Placeholders sit in angle brackets: `<host>` is a hostname or an alias from `~/.ssh/config`, `<user>` is a remote username.

Check your installed version before you rely on a newer option:

```console
$ ssh -V
```

## What SSH Is

SSH (Secure Shell) gives you an encrypted, authenticated connection to another machine. Over that one connection you run a shell, run single commands, copy files and forward network ports. OpenSSH is the implementation almost every Linux distribution, macOS and the BSDs ship; the server, `sshd`, listens on TCP port 22 by default.

Two sets of keys do two different jobs, and most SSH confusion comes from mixing them up:

- **Host keys** prove the server is the machine you meant. Each server has its own key pair in `/etc/ssh/ssh_host_*_key`. Your client records each server's public host key in `~/.ssh/known_hosts` the first time you connect and refuses to connect if it later changes.
- **User keys** prove you are you. You generate a key pair; the private half stays on your machine, and the public half goes into `~/.ssh/authorized_keys` on every server account you may log in to.

Here is what happens when you run `ssh deploy@db.example.org`:

1. The client opens TCP port 22 and both sides agree on algorithms. Since OpenSSH 10.0 the default key exchange is `mlkem768x25519-sha256`, a hybrid of the post-quantum ML-KEM algorithm and classic X25519, so a recording of the session stays safe even against a future quantum computer. OpenSSH 9.0 to 9.9 default to the older hybrid `sntrup761x25519-sha512`.
2. The server proves itself with its host key. The client checks it against `known_hosts`, or asks you to confirm the fingerprint on a first connection.
3. You prove yourself, usually by signing a challenge with your private key. The server checks the signature against `authorized_keys`.
4. The encrypted session carries your shell, commands, file transfers or tunnels.

An **agent** (`ssh-agent`) holds your unlocked private keys in memory, so you type a passphrase once per login session rather than once per connection.

## Keys

Your user key is your identity on every server you reach, so generate it once, protect it with a passphrase, and copy only the public half anywhere. Ed25519 is the type to generate: short keys, fast signatures, and `ssh-keygen` has made it the default since OpenSSH 9.5.

Generate an Ed25519 key pair; `ssh-keygen` asks for a passphrase and writes `~/.ssh/id_ed25519` and `~/.ssh/id_ed25519.pub`:

```console
$ ssh-keygen -t ed25519 -C "you@example.org"
```

Generate a second key under its own file name, so keys for different purposes do not overwrite each other:

```console
$ ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_work -C "work key"
```

Generate an RSA key only for a target that cannot take Ed25519, such as old network gear. The default RSA size is 3072 bits; 4096 costs little more:

```console
$ ssh-keygen -t rsa -b 4096 -C "legacy target"
```

If you have a FIDO2 hardware security key, generate a key whose private half never leaves the device; every use needs a touch:

```console
$ ssh-keygen -t ed25519-sk -C "hardware key"
```

Change a key's passphrase without regenerating it:

```console
$ ssh-keygen -p -f ~/.ssh/id_ed25519
```

Show a key's fingerprint, to compare against one someone published:

```console
$ ssh-keygen -lf ~/.ssh/id_ed25519.pub
```

### Install a Public Key on a Server

The server needs your public key in the target account's `~/.ssh/authorized_keys`. `ssh-copy-id` logs in once (with a password or another key) and appends it, creating the directory and file with the right permissions:

```console
$ ssh-copy-id -i ~/.ssh/id_ed25519.pub <user>@<host>
```

If you set it up by hand, `sshd` ignores the file when `~/.ssh` or `authorized_keys` is writable by group or others (the `StrictModes` check, on by default). On the server, set the directory mode:

```console
$ chmod 700 ~/.ssh
```

Then set the file mode:

```console
$ chmod 600 ~/.ssh/authorized_keys
```

Restrict what an automation key may do with options in front of the key in `authorized_keys`. `restrict` turns off port, agent and X11 forwarding and terminal allocation; `command` forces the one command the key may run:

```text
restrict,command="/usr/local/bin/backup-only.sh" ssh-ed25519 AAAA... backup-key
```

## Verify the Server on First Connection

The first time you connect to a server, the client has no record of its host key and shows a fingerprint for you to accept. Accepting blindly defeats the check that stops an attacker posing as the server. Get the real fingerprint through a channel you trust: the server's console, its provisioning output, or the person who built it.

On the server, print the host key fingerprint to compare:

```console
$ ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Look up the entry your client stored for a host:

```console
$ ssh-keygen -F <host>
```

`StrictHostKeyChecking` in the client config decides what happens with unknown keys: `ask` (the default) prompts, `accept-new` records new hosts without asking but still refuses a changed key, and `yes` refuses anything not already known. `accept-new` suits freshly built machines on a network you trust. For a fleet, host certificates remove the question entirely; see [Certificates](#certificates).

## Client Configuration

Once you connect to more than a couple of hosts, `~/.ssh/config` stops you retyping users, ports, keys and jump hosts. The client reads the command line first, then `~/.ssh/config`, then `/etc/ssh/ssh_config`, and for each option it keeps **the first value it finds**. Put specific `Host` blocks near the top of the file and general defaults at the bottom.

A typical entry:

```text
Host prod-db
    HostName 203.0.113.10
    User deploy
    Port 2222
    IdentityFile ~/.ssh/id_ed25519_work
    IdentitiesOnly yes
```

With that entry, `ssh prod-db` connects to `203.0.113.10` on port 2222 as `deploy` with the work key. `IdentitiesOnly yes` stops `ssh` from offering every key in the agent before the one you named; without it, a server's `MaxAuthTries` limit (6 by default) can close the connection before your real key is tried.

Match a group of hosts by pattern:

```text
Host 10.0.1.*
    User admin
    StrictHostKeyChecking accept-new
```

Split configuration across files, so machine-specific settings stay out of a shared or version-controlled file:

```text
Include ~/.ssh/config.d/*
```

`Include` reads the files at the point where the line appears, and the first-value rule still applies. An `Include` at the top of the file therefore wins over every block after it, so put it there only for overrides; put it lower for files that hold defaults. Relative paths resolve from `~/.ssh`, and an `Include` inside a `Host` block applies only to that host.

Set defaults for every host at the bottom of the file:

```text
Host *
    IdentityFile ~/.ssh/id_ed25519
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

`ServerAliveInterval 30` sends a check through the encrypted channel every 30 seconds when the connection is idle, and `ServerAliveCountMax 3` drops the connection after three go unanswered. That detects a dead NAT mapping or VPN path in about 90 seconds; plain TCP can sit open for hours after the other end vanished. Both are off by default.

Print the configuration that applies to a host after every file, `Host` block and `Match` block has been evaluated:

```console
$ ssh -G <host>
```

On OpenSSH 10.5 and later, list the keys the client will offer to a host, in order:

```console
$ ssh -Z <host>
```

## The Agent and Agent Forwarding

`ssh-agent` holds unlocked keys in memory and signs on request, so the private key file is decrypted once. Most desktop sessions, including macOS, start an agent for you; `SSH_AUTH_SOCK` holds the path of its socket. Since OpenSSH 10.1, agent sockets live under `~/.ssh/agent/` rather than `/tmp`.

Start an agent and load its environment into the current shell, on a host that does not start one:

```console
$ eval "$(ssh-agent -s)"
```

Add a key to the running agent:

```console
$ ssh-add ~/.ssh/id_ed25519
```

Add a key for a limited time, so it drops out of the agent automatically:

```console
$ ssh-add -t 4h ~/.ssh/id_ed25519
```

Add a key that asks for your confirmation every time something uses it (needs an `ssh-askpass` program on desktops):

```console
$ ssh-add -c ~/.ssh/id_ed25519
```

List the keys currently loaded:

```console
$ ssh-add -l
```

Remove all keys from the agent:

```console
$ ssh-add -D
```

**Agent forwarding** lets a remote host use your local agent to authenticate onward, without the key leaving your machine. Forward your agent for one connection:

```console
$ ssh -A <host>
```

:::caution
Anyone with root on the host you forward to can use your agent socket while you are connected. They cannot copy the key, but they can log in anywhere your key works for as long as the session lasts. Use `ProxyJump` (next section) to reach hosts behind a bastion instead, and keep forwarding for hosts you trust, with keys added using `-c` or `-t`.
:::

Turn on agent forwarding for one host in the config:

```text
Host build-box
    ForwardAgent yes
```

Check whether a session sees an agent:

```console
$ echo "$SSH_AUTH_SOCK"
```

## Jump Hosts

A bastion (or jump host) is the one machine exposed to the outside, through which you reach everything else. `ProxyJump` connects you through it without a shell on the bastion: the client opens an SSH connection to the bastion, asks it to forward a TCP connection to the target, and runs a second, end-to-end encrypted SSH session through that. The bastion never sees your session or your keys.

Jump through one bastion to an internal host:

```console
$ ssh -J bastion.example.org deploy@10.0.1.20
```

Chain through more than one hop, left to right:

```console
$ ssh -J bastion1.example.org,bastion2.example.org deploy@10.0.1.20
```

Set it in the config, so `ssh prod-app` goes through the bastion:

```text
Host prod-app
    HostName 10.0.1.20
    User deploy
    ProxyJump bastion.example.org

Host bastion.example.org
    HostName 203.0.113.5
    User jumpuser
```

Each hop uses its own `Host` block, so the bastion gets its own user and key. Every other feature in this manual (tunnels, `scp`, `sftp`, `rsync`) works through a configured `ProxyJump` with no extra flags. `ProxyJump` replaced the older `ProxyCommand ssh -W %h:%p bastion` form, which you still meet in old configs; when both are set, whichever appears first wins.

## Tunnels

SSH can carry other TCP traffic through its encrypted connection, which reaches a service behind a firewall without opening a port. There are three kinds of forward, named for where the listening port opens.

### Local Forward

A local forward opens a port on your machine that leads to a service on the far side. Reach a database that listens only on the remote host's loopback:

```console
$ ssh -L 5432:localhost:5432 deploy@db-bastion
```

The syntax is `-L <local_port>:<target_host>:<target_port>`. The far side resolves `<target_host>`, so `localhost` here means `db-bastion` itself, not your laptop. Point your client at `localhost:5432` on your machine.

By default the local port listens on loopback only. Naming a bind address opens it to other machines on your network:

:::caution
Binding to `0.0.0.0` lets anyone who can reach your machine use the tunnel, with the far side's access. Bind to a specific interface address you control, and only when others need it.
:::

```console
$ ssh -L 0.0.0.0:8080:internal-app:80 bastion
```

### Remote Forward

A remote forward opens a port on the far side that leads back to a service on your machine or network. Let the remote host reach a service on your laptop's port 3000:

```console
$ ssh -R 9000:localhost:3000 deploy@remote-host
```

The remote port listens on the server's loopback only, unless the server sets `GatewayPorts yes` (every remote forward listens on all addresses) or `GatewayPorts clientspecified` (the client may name a bind address). With `clientspecified` set, open the port to the remote network:

```console
$ ssh -R 0.0.0.0:9000:localhost:3000 deploy@remote-host
```

### Dynamic Forward (SOCKS)

A dynamic forward turns `ssh` into a SOCKS proxy: any SOCKS-aware client sends arbitrary destinations through the tunnel, not one fixed port. Start the proxy on local port 1080:

```console
$ ssh -D 1080 bastion
```

Point `curl` at the proxy; `socks5h` makes the far side resolve the name, so internal DNS names work:

```console
$ curl --proxy socks5h://localhost:1080 https://internal.example.org/
```

### Background Tunnels

A tunnel often needs no shell. Run a forward in the background, failing at once if the local port is taken:

```console
$ ssh -fN -o ExitOnForwardFailure=yes -L 5432:localhost:5432 db-bastion
```

`-f` moves `ssh` to the background after authentication, and `-N` runs no remote command, because the tunnel is the point. Without `ExitOnForwardFailure`, a forward that cannot bind only prints a warning and the session stays up, useless.

Stop a background tunnel by matching its command line:

```console
$ pkill -f 'ssh -fN -o ExitOnForwardFailure=yes -L 5432'
```

### Connection Sharing

Connection sharing (multiplexing) reuses one authenticated connection for every later session to the same host, which makes repeated `ssh`, `scp` and `git` calls start instantly. Create a private directory for the control sockets:

```console
$ mkdir -m 700 -p ~/.ssh/sockets
```

Then turn sharing on in the config:

```text
Host *
    ControlMaster auto
    ControlPath ~/.ssh/sockets/%C
    ControlPersist 10m
```

`%C` is a hash of the local host, remote host, port and user, so each destination gets its own short socket name. `ControlPersist 10m` keeps the shared connection open for ten minutes after the last session closes.

Close a shared connection, and every tunnel on it, by asking its control socket:

```console
$ ssh -O exit <host>
```

## File Transfer

File transfer rides the same connection, keys and jump hosts as everything above. [The Moving Data manual](/docs/moving_data/) owns this topic: resuming, verification, bad links and large files. The short version:

- **`rsync` over SSH** is the default for anything you might repeat or resume, because it sends only what changed.
- **`sftp`** gives an interactive session (`get`, `put`, `ls`, `reget` to resume) and batch mode with `-b`.
- **`scp`** suits a quick one-off copy. Since OpenSSH 9.0 it uses the SFTP protocol underneath. Use `scp -O` to force the legacy protocol for an old device that lacks SFTP. OpenSSH 10.6 began deprecating `scp -R` (a remote-to-remote copy run from the first remote host).

Copy a file to a remote directory:

```console
$ scp report.pdf <user>@<host>:/srv/reports/
```

Copy through a jump host:

```console
$ scp -J bastion.example.org report.pdf deploy@10.0.1.20:/srv/reports/
```

Sync a directory, sending only what changed:

```console
$ rsync -av ./build/ <user>@<host>:/srv/app/
```

## Server Configuration Essentials

On the server side, `sshd` reads `/etc/ssh/sshd_config`. Debian, Ubuntu and the RHEL family include `/etc/ssh/sshd_config.d/*.conf` at the top of that file, and like the client, `sshd` keeps the first value it reads for each keyword. A drop-in such as `/etc/ssh/sshd_config.d/00-local.conf` therefore overrides the main file and sorts ahead of the `50-cloud-init.conf` that cloud images ship. This section covers the settings every SSH server needs; [the Linux Hardening manual](/docs/linux_hardening/) owns the full hardening procedure, brute-force throttling and two-factor login.

:::caution
A wrong `sshd_config` can lock you out. Keep a second session open until a new connection succeeds, and know how to reach the console.
:::

The baseline drop-in, matching the Linux Hardening manual: keys only, no root login, and a named group of people who may connect. Create the `ssh-users` group and add your own account before you reload:

```text
PermitRootLogin no
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
AllowGroups ssh-users
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
```

The upstream defaults these lines change: `PermitRootLogin prohibit-password`, `PasswordAuthentication yes`, `KbdInteractiveAuthentication yes`, `MaxAuthTries 6` and `LoginGraceTime 120`. Leave `Ciphers` and `KexAlgorithms` at the defaults unless a compliance document names algorithms; a pinned list misses the better defaults that later releases bring.

OpenSSH 9.8 and later also throttle addresses that keep failing authentication (`PerSourcePenalties`), on by default with no configuration.

Turn off forwarding on hosts that should not relay traffic. `DisableForwarding yes` turns off TCP, agent, X11 and Unix-socket forwarding in one line:

```text
DisableForwarding yes
```

Do not set `AllowTcpForwarding no` or `DisableForwarding yes` on a bastion. `ProxyJump` works by asking the bastion to forward a TCP connection, so either setting breaks every jump through it. Use a `Match` block to grant forwarding to one group only:

```text
Match Group bastion-users
    AllowTcpForwarding yes
```

Check the configuration for errors before you apply it:

```console
$ sudo sshd -t
```

Print the effective value of every keyword, which shows whether your drop-in won:

```console
$ sudo sshd -T | grep -iE 'permitrootlogin|passwordauthentication|allowgroups'
```

Reload `sshd` to apply the change. Existing sessions stay connected. On Debian and Ubuntu the unit is `ssh`:

```console
$ sudo systemctl reload ssh
```

On the RHEL family the unit is `sshd`:

```console
$ sudo systemctl reload sshd
```

Ubuntu 22.10 and later start `sshd` through socket activation (`ssh.socket`), so a `Port` or `ListenAddress` change also needs `sudo systemctl daemon-reload` and a restart of `ssh.socket`; the Linux Hardening manual shows the steps.

Then, from your second terminal, open a new connection and confirm you get in before you close the first.

## Certificates

Plain keys scale badly: every new user means editing `authorized_keys` on every server, and every new server means a fingerprint prompt on every client. SSH certificates fix both. A certificate authority (CA) is an SSH key pair you keep safe; it signs a user's or host's public key together with a list of names and an expiry date. Servers trust any user key the CA signed, and clients trust any host key the CA signed. Unlike plain keys, certificates expire on their own.

Generate the CA key pair once. Keep the private half offline or in a secrets manager, never on a bastion (see [the Secrets manual](/docs/secrets/)):

```console
$ ssh-keygen -t ed25519 -f user_ca -C "user CA"
```

### User Certificates

Sign a user's public key. `-I` is a key ID that appears in server logs, `-n` lists the **principals** (the account names the certificate may log in as), and `-V` sets the validity:

```console
$ ssh-keygen -s user_ca -I "alice-2026-12-09" -n deploy,admin -V +1d ~/.ssh/id_ed25519.pub
```

This writes `~/.ssh/id_ed25519-cert.pub` next to the key, and `ssh` offers it automatically. Always pass `-n`: `sshd` rejects a certificate with no principals. Short lifetimes, hours or days, mean a lost laptop's certificate expires before anyone needs to revoke it.

Read a certificate's principals and validity:

```console
$ ssh-keygen -Lf ~/.ssh/id_ed25519-cert.pub
```

Tell the server to trust user certificates from the CA, in `sshd_config`. By default a certificate logs in only to an account whose name is one of its principals:

```text
TrustedUserCAKeys /etc/ssh/user_ca.pub
```

### Host Certificates

Sign a server's host key with a separate host CA. `-h` marks it as a host certificate, and `-n` lists the names clients use to reach it:

```console
$ ssh-keygen -s host_ca -h -I "web01" -n web01.example.org,10.0.1.21 -V +52w /etc/ssh/ssh_host_ed25519_key.pub
```

Tell the server to present the certificate, in `sshd_config`:

```text
HostKey /etc/ssh/ssh_host_ed25519_key
HostCertificate /etc/ssh/ssh_host_ed25519_key-cert.pub
```

Tell clients to trust host certificates from the CA for a whole domain, with one line in `~/.ssh/known_hosts` (or `/etc/ssh/ssh_known_hosts` for every user):

```text
@cert-authority *.example.org ssh-ed25519 AAAA... host CA
```

### Revoking Keys and Certificates

A key revocation list (KRL) is a compact file of revoked keys and certificates that `sshd` checks on every login. Create one that revokes a public key:

```console
$ sudo ssh-keygen -k -f /etc/ssh/revoked_keys.krl lost_key.pub
```

Add another key to the existing list (`-u` updates instead of replacing):

```console
$ sudo ssh-keygen -k -u -f /etc/ssh/revoked_keys.krl another_lost_key.pub
```

Point `sshd` at the list in `sshd_config`:

```text
RevokedKeys /etc/ssh/revoked_keys.krl
```

:::caution
If the `RevokedKeys` file is missing or unreadable, `sshd` refuses public key login for every user. Create the file before you add the line, and copy it with the configuration.
:::

## Debugging

When a connection fails, the client's verbose output names the step that failed. Each `-v` adds a level, up to three.

Show the algorithm negotiation and each authentication attempt:

```console
$ ssh -v <host>
```

Add the server's proposed algorithms and more connection detail:

```console
$ ssh -vv <host>
```

Show everything, including channel and packet activity:

```console
$ ssh -vvv <host>
```

Test one key in isolation, ignoring the agent's other keys:

```console
$ ssh -v -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519_work <user>@<host>
```

`ssh -Q` lists what **your client** supports, not what a server offers. List the client's key exchange algorithms:

```console
$ ssh -Q kex
```

List the client's ciphers:

```console
$ ssh -Q cipher
```

To see what a server offers, read the `peer server KEXINIT proposal` lines in `ssh -vv` output, and the `kex: algorithm:` line in `ssh -v` output for what was chosen.

When the client output is not enough, run a second, foreground copy of the server in debug mode on a spare port. It serves one connection and prints its side of the conversation; `sshd` requires its full path for this:

```console
$ sudo /usr/sbin/sshd -d -p 2222
```

Then connect to it from another terminal with `ssh -p 2222 <host>`, allowing the port through the firewall if needed.

## When It Breaks

Each entry starts from what you see. For the network layers under SSH, see [the Networking manual's When It Breaks section](/docs/networking/#when-it-breaks).

### Permission Denied (publickey)

Symptom: `ssh` offers keys and the server rejects every one.

See which keys were offered and what the server accepted:

```console
$ ssh -v <user>@<host> 2>&1 | grep -E 'Offering|Authentications that can continue'
```

The usual causes, most likely first: the public key is not in that account's `authorized_keys`; `~/.ssh` or `authorized_keys` is writable by group or others, so `StrictModes` ignores it; the account is not in `AllowGroups` or `AllowUsers`; or the key was pasted with a line break in the middle. The server's log names the reason. On Debian and Ubuntu, read it on the server:

```console
$ sudo journalctl -u ssh --since -30m
```

On the RHEL family, use `-u sshd`.

### Too Many Authentication Failures

Symptom: the server closes the connection with `Too many authentication failures` before the key you wanted was tried.

The client offered more keys than the server's `MaxAuthTries` allows. Tell the client to offer only the key you name, or set `IdentitiesOnly yes` for that host in the config:

```console
$ ssh -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519 <user>@<host>
```

### Connection Refused or Timed Out

Symptom: `ssh` fails before any SSH exchange, or hangs with no output.

Test the port directly:

```console
$ nc -zv <host> 22
```

`Connection refused` means the host answered and nothing listens on that port: `sshd` is stopped, or it listens on another port. A timeout means packets are dropped on the way: a firewall, a wrong address or a wrong route. A connection that opens and then hangs before the banner usually means a middlebox, or an `sshd` overloaded and not accepting new connections.

### Host Key Verification Failed

Symptom: `ssh` refuses to connect with `REMOTE HOST IDENTIFICATION HAS CHANGED`.

Find out why the key changed before you do anything. A rebuilt or reinstalled server gets new host keys; an unexplained change can be an attacker in the path. Confirm the new fingerprint through a trusted channel, as in [Verify the Server on First Connection](#verify-the-server-on-first-connection), then remove only the stale entry:

```console
$ ssh-keygen -R <host>
```

Never set `StrictHostKeyChecking no` to get past this. `accept-new` does not help either: it still refuses a changed key, by design.

### Warning: Not Using a Post-Quantum Key Exchange

Symptom: OpenSSH 10.1 or later prints `WARNING: connection is not using a post-quantum key exchange algorithm.` on connect.

The server is older than OpenSSH 9.0, is another SSH implementation without the hybrid algorithms, or has a `KexAlgorithms` line that removed them. The fix is on the server: upgrade it, or remove the pinned list. Confirm what was negotiated:

```console
$ ssh -v <host> 2>&1 | grep 'kex: algorithm'
```

For a device you cannot upgrade, silence the warning for that host only:

```text
Match host old-switch.example.org
    WarnWeakCrypto no-pq-kex
```

### ProxyJump Fails but SSH to the Bastion Works

Symptom: `ssh -J bastion target` fails while `ssh bastion` succeeds.

Check the bastion's effective forwarding settings (`-t` gives `sudo` a terminal for its password prompt):

```console
$ ssh -t bastion 'sudo sshd -T | grep -iE "allowtcpforwarding|disableforwarding"'
```

`allowtcpforwarding no` or `disableforwarding yes` on the bastion breaks every jump. If forwarding is allowed, check that the bastion itself can reach the target:

```console
$ ssh bastion 'nc -zv 10.0.1.20 22'
```

### Agent Forwarding Does Nothing on the Remote Host

Symptom: `ssh -A` connects, but a second hop from the remote host finds no keys.

Check that the remote session sees an agent and its keys:

```console
$ ssh -A <host> 'echo "$SSH_AUTH_SOCK"; ssh-add -l'
```

An empty `SSH_AUTH_SOCK` means forwarding is off on the client (`ForwardAgent no`, or no `-A`) or on the server (`AllowAgentForwarding no` or `DisableForwarding yes`). `The agent has no identities` means forwarding works and your local agent is empty: run `ssh-add` locally.

### A Tunnel Dies Silently After a While

Symptom: a `-L` or `-D` forward opened hours ago stops passing traffic, with no error.

An idle NAT or firewall timed out the TCP connection underneath SSH. Add client keepalives so the session either stays alive or fails visibly, then restart the tunnel:

```text
Host *
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

For a tunnel that must come back by itself, run it as a systemd service with `Restart=always`; see [the Linux and systemd manual](/docs/linux_systemd/).

### scp Fails Against an Old Device

Symptom: `scp` fails immediately against an old appliance with a protocol error. The device lacks SFTP; force the legacy protocol with `scp -O`. [The Moving Data manual](/docs/moving_data/) covers this case.

## Quick Reference

| Task | Command or Setting |
| --- | --- |
| Show the client version | `ssh -V` |
| Generate an Ed25519 key | `ssh-keygen -t ed25519 -C "label"` |
| Install a public key on a server | `ssh-copy-id -i key.pub user@host` |
| Show a key's fingerprint | `ssh-keygen -lf key.pub` |
| Show the server's host key fingerprint (on the server) | `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` |
| Remove a stale host key | `ssh-keygen -R host` |
| Show the merged config for a host | `ssh -G host` |
| List keys the client will offer (10.5+) | `ssh -Z host` |
| Add a key to the agent for 4 hours | `ssh-add -t 4h ~/.ssh/id_ed25519` |
| Jump through a bastion | `ssh -J bastion user@target` |
| Local forward | `ssh -L 5432:localhost:5432 host` |
| Remote forward | `ssh -R 9000:localhost:3000 host` |
| SOCKS proxy | `ssh -D 1080 host` |
| Background tunnel | `ssh -fN -o ExitOnForwardFailure=yes -L 5432:localhost:5432 host` |
| Close a shared connection | `ssh -O exit host` |
| Sync a directory | `rsync -av ./dir/ user@host:/path/` |
| Sign a user certificate | `ssh-keygen -s user_ca -I id -n principal -V +1d key.pub` |
| Sign a host certificate | `ssh-keygen -s host_ca -h -I id -n name -V +52w key.pub` |
| Trust a host CA (known_hosts) | `@cert-authority *.example.org <ca-public-key>` |
| Trust a user CA (sshd_config) | `TrustedUserCAKeys /etc/ssh/user_ca.pub` |
| Verbose client debug | `ssh -vvv host` |
| Validate the server config | `sudo sshd -t` |
| Show effective server settings | `sudo sshd -T` |
| Run a debug server | `sudo /usr/sbin/sshd -d -p 2222` |

Escape sequences, typed at the start of a line in a session: `~.` disconnects a hung session, `~#` lists forwarded connections, `~C` opens a command line for adding a forward, and `~?` lists the rest.

## Sources

- [OpenSSH release notes](https://www.openssh.org/releasenotes.html): 10.6p2 release date, the `mlkem768x25519-sha256` default (10.0), the agent socket move and `WarnWeakCrypto` (10.1), `ssh -Z` (10.5), the `scp -R` deprecation (10.6), `scp` over SFTP (9.0), Ed25519 as the `ssh-keygen` default (9.5) and `PerSourcePenalties` (9.8).
- [OpenSSH post-quantum page](https://www.openssh.org/pq.html): the warning text, the default algorithms by version and per-host suppression.
- [ssh(1)](https://man.openbsd.org/ssh): `-J`, `-L`, `-R`, `-D`, `-f`, `-N`, `-G`, `-Q`, `-Z`, verbosity levels and escape sequences.
- [ssh_config(5)](https://man.openbsd.org/ssh_config): the first-value rule, `Include`, `ProxyJump`, `ControlPath`, `ServerAliveInterval`, `StrictHostKeyChecking` and `WarnWeakCrypto`.
- [sshd_config(5)](https://man.openbsd.org/sshd_config): server keyword defaults, `GatewayPorts`, `DisableForwarding`, `TrustedUserCAKeys`, `RevokedKeys` and `PerSourcePenalties`.
- [sshd(8)](https://man.openbsd.org/sshd): `-t`, `-T`, `-d`, and the `authorized_keys` options including `restrict`.
- [ssh-keygen(1)](https://man.openbsd.org/ssh-keygen): key types and defaults, certificate signing, validity syntax and key revocation lists.
- [ssh-add(1)](https://man.openbsd.org/ssh-add) and [ssh-agent(1)](https://man.openbsd.org/ssh-agent): agent lifetimes, confirmation and sockets.
- [Ubuntu 26.04 openssh package](https://launchpad.net/ubuntu/resolute/+source/openssh) and [RHEL-60564](https://issues.redhat.com/browse/RHEL-60564): the OpenSSH versions Ubuntu 26.04 LTS (10.2p1) and RHEL 10 (9.9p1) ship.
- [PROTOCOL.certkeys](https://github.com/openssh/openssh-portable/blob/master/PROTOCOL.certkeys): the OpenSSH certificate format.
