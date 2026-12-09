---
title: "SSH Field Manual"
description: "OpenSSH keys, config, agent forwarding, jump hosts, tunnels, and the hardening and debugging that keep remote access working."
sidebar:
  label: "SSH"
  order: 51
---

## About This Manual

This manual covers OpenSSH: the client (`ssh`, `scp`, `sftp`, `ssh-keygen`, `ssh-agent`) and the server (`sshd`, `sshd_config`). It was written against **OpenSSH 10.6p2**, released 2026-11-05, the current stable release. Nearly everything here has worked unchanged since OpenSSH 7.x; version-dependent behavior is flagged inline.

Every command was checked against the OpenSSH manual pages and release notes on 2026-12-09.

Check your installed version before relying on a newer flag:

```console
$ ssh -V
```

Placeholders sit in angle brackets. `<host>` is a hostname or alias from `~/.ssh/config`, `<user>` is a remote username, `<key>` is a key file path.

## Keys

Ed25519 is the key type to generate today: small, fast, and resistant to the implementation mistakes that affect RSA. Use RSA only when a target genuinely requires it (old network gear, some vendor appliances).

Generate a new ed25519 keypair:

```console
$ ssh-keygen -t ed25519 -C "you@example.org"
```

Generate it with a specific file path, so multiple keys do not collide:

```console
$ ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_work -C "work key"
```

Generate an RSA key only when you must, at a strength worth having:

```console
$ ssh-keygen -t rsa -b 4096 -C "legacy target"
```

Change a key's passphrase without regenerating it:

```console
$ ssh-keygen -p -f ~/.ssh/id_ed25519
```

Show a key's fingerprint, to compare against what a server operator published:

```console
$ ssh-keygen -lf ~/.ssh/id_ed25519.pub
```

Copy a public key to a remote host's `authorized_keys`, creating the directory and file with correct permissions:

```console
$ ssh-copy-id -i ~/.ssh/id_ed25519.pub <user>@<host>
```

`authorized_keys` and `.ssh` must not be group- or world-writable, or `sshd` refuses to use them under default `StrictModes`:

```console
$ chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys
```

Restrict what a specific key is allowed to do, directly in `authorized_keys`, ahead of the key itself:

```
command="/usr/local/bin/backup-only.sh",no-port-forwarding,no-X11-forwarding,no-agent-forwarding ssh-ed25519 AAAA... backup-key
```

## Config File

`~/.ssh/config` holds per-host defaults so you stop typing the same flags. Entries are matched top to bottom, first match wins per setting, so put specific hosts above general ones.

A typical entry:

```
Host prod-db
    HostName 203.0.113.10
    User deploy
    Port 2222
    IdentityFile ~/.ssh/id_ed25519_work
    IdentitiesOnly yes
```

`IdentitiesOnly yes` stops `ssh` from offering every key in the agent before the one you named, which avoids tripping a server's `MaxAuthTries` and getting locked out of an account that is actually reachable.

Match a group of hosts by pattern:

```
Host 10.0.1.*
    User admin
    StrictHostKeyChecking accept-new
```

Split config across files, so machine-specific overrides stay out of version control:

```
Include ~/.ssh/config.d/*
Include ~/.ssh/config.local
```

`Include` lines are processed at the point they appear, so put them first if you want later per-host blocks to override what they bring in.

Set a default identity file for every host that does not override it:

```
Host *
    IdentityFile ~/.ssh/id_ed25519
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

`ServerAliveInterval`/`ServerAliveCountMax` send a keepalive and drop the connection after it goes unanswered, which is what actually detects a dead NAT or VPN link; TCP alone can sit open for a long time after the other end vanished.

Check what configuration actually applies to a host, merged from every file and the command line:

```console
$ ssh -G <host>
```

## Agent and Forwarding

`ssh-agent` holds decrypted private keys in memory so you type a passphrase once per session instead of once per connection.

Start an agent and load its environment into the current shell (most desktop sessions already do this):

```console
$ eval "$(ssh-agent -s)"
```

Add a key to the running agent:

```console
$ ssh-add ~/.ssh/id_ed25519
```

List the keys currently loaded:

```console
$ ssh-add -l
```

Add a key for a limited time, so it drops out of the agent automatically:

```console
$ ssh-add -t 4h ~/.ssh/id_ed25519
```

Remove all keys from the agent:

```console
$ ssh-add -D
```

Forward your local agent to a remote host, so that host can use your key to authenticate onward, without the key itself ever leaving your machine:

```console
$ ssh -A <host>
```

:::caution
Agent forwarding exposes the agent socket to anyone with root on the host you forward to; they can ask your agent to sign things while you are connected, though they still cannot extract the key material. Prefer `ProxyJump` for hopping through a bastion instead of agent forwarding plus a second manual hop.
:::

Make agent forwarding permanent for one host in config, rather than passing `-A` every time:

```
Host bastion
    ForwardAgent yes
```

Confirm which agent socket a session actually sees:

```console
$ echo $SSH_AUTH_SOCK
```

## Jump Hosts

`ProxyJump` routes a connection through one or more intermediate hosts without you opening a separate session on each one. It replaced the older `ProxyCommand` with `nc` for this exact case.

Jump through one bastion to reach an internal host:

```console
$ ssh -J bastion.example.org deploy@10.0.1.20
```

Chain through more than one hop, left to right:

```console
$ ssh -J bastion1,bastion2 deploy@10.0.1.20
```

Set it permanently in config, so `ssh prod-db` just works:

```
Host prod-db
    HostName 10.0.1.20
    User deploy
    ProxyJump bastion.example.org

Host bastion.example.org
    HostName 203.0.113.5
    User jumpuser
```

With `ProxyJump` configured, every other feature in this manual (agent, forwarding, `scp`, `sftp`) works through the jump transparently; you do not treat the bastion hop specially in the command you run.

## Tunnels

A local, remote, or dynamic forward opens a TCP tunnel through an existing SSH connection.

### Local Forward

A local forward makes a port on your machine reach something on the far side of the connection, as if it were local.

Reach a remote database through a port on localhost:

```console
$ ssh -L 5432:localhost:5432 deploy@db-bastion
```

The syntax is `-L <local_port>:<target_host>:<target_port>`; `<target_host>` is resolved from the remote side, not yours, so `localhost` here means localhost on `db-bastion`, not on your laptop.

Bind the local side to a specific interface, not just `127.0.0.1`:

```console
$ ssh -L 0.0.0.0:8080:internal-app:80 bastion
```

### Remote Forward

A remote forward makes a port on the far side reach back to something on your machine or network.

Let the remote host reach a service running on your laptop:

```console
$ ssh -R 9000:localhost:3000 deploy@remote-host
```

Allow other hosts on the remote side's network to use that forwarded port, not just the remote host itself (requires `GatewayPorts` enabled server-side):

```console
$ ssh -R 0.0.0.0:9000:localhost:3000 deploy@remote-host
```

### Dynamic Forward (SOCKS)

A dynamic forward turns `ssh` into a SOCKS proxy, so any SOCKS-aware client can route arbitrary destinations through the tunnel, not just one fixed port.

```console
$ ssh -D 1080 bastion
```

Point a browser or `curl` at the SOCKS proxy:

```console
$ curl --socks5 localhost:1080 https://internal.example.org
```

### Background and Persistent Tunnels

Run a forward in the background without a shell attached, useful for a tunnel you just need open:

```console
$ ssh -fN -L 5432:localhost:5432 db-bastion
```

`-f` backgrounds after authentication, `-N` skips running a remote command at all, since the tunnel is the point.

Kill a background tunnel by finding and signaling it:

```console
$ pkill -f 'ssh -fN -L 5432'
```

Reuse one connection for multiple tunnels and sessions with connection multiplexing:

```
Host *
    ControlMaster auto
    ControlPath ~/.ssh/sockets/%r@%h-%p
    ControlPersist 10m
```

The first connection to a host opens the real TCP session; every subsequent `ssh` to the same host reuses it over the control socket, skipping the TCP and auth handshake entirely. `ControlPersist 10m` keeps that socket open for 10 minutes after the last session closes, so a quick second connection right after the first is instant.

## scp, sftp, and rsync Over SSH

`scp` is being phased out upstream in favor of `sftp`-based transfer because its wire protocol has had real parsing vulnerabilities; prefer `sftp` or `rsync -e ssh` for anything beyond a quick one-off copy.

Copy a file to a remote host:

```console
$ scp report.pdf deploy@<host>:/srv/reports/
```

Copy a directory recursively:

```console
$ scp -r ./build deploy@<host>:/srv/app/
```

Copy through a jump host:

```console
$ scp -J bastion.example.org report.pdf deploy@10.0.1.20:/srv/reports/
```

Open an interactive SFTP session:

```console
$ sftp deploy@<host>
```

Inside an SFTP session, the commands mirror a local shell: `ls`, `cd`, `get <file>`, `put <file>`, `mkdir`, `rm`.

Transfer one file non-interactively over SFTP, without a shell session:

```console
$ sftp deploy@<host>:/srv/reports/report.pdf ./
```

Sync a directory with `rsync` over SSH, transferring only what changed:

```console
$ rsync -avz --progress ./build/ deploy@<host>:/srv/app/
```

`-a` is archive mode (preserves permissions, times, symlinks, recurses), `-v` is verbose, `-z` compresses in transit. Add `--delete` to remove files on the remote side that no longer exist locally; test with `--dry-run` first.

```console
$ rsync -avz --delete --dry-run ./build/ deploy@<host>:/srv/app/
```

Resume an interrupted transfer of large files:

```console
$ rsync -avz --partial --progress ./bigfile.tar deploy@<host>:/srv/
```

## sshd Hardening Basics

These go in `/etc/ssh/sshd_config` (or a drop-in under `/etc/ssh/sshd_config.d/`) on the server. Validate syntax before reloading:

```console
$ sudo sshd -t
```

Disable root login over SSH:

```
PermitRootLogin no
```

Disable password authentication entirely once keys are deployed, so a guessed or leaked password cannot get in:

```
PasswordAuthentication no
KbdInteractiveAuthentication no
```

Confirm public key auth is on (it is the default, but confirm it explicitly):

```
PubkeyAuthentication yes
```

Limit which accounts may connect at all:

```
AllowGroups ssh-users
```

Limit authentication attempts per connection, which blunts credential-stuffing against any auth method still enabled:

```
MaxAuthTries 3
```

Lower the grace period for completing authentication, so a connection that opens and never authenticates does not sit open indefinitely:

```
LoginGraceTime 20
```

Drop dead connections instead of letting them hang:

```
ClientAliveInterval 60
ClientAliveCountMax 3
```

Turn off forwarding and tunneling you are not using, per the principle that an unused feature is only ever a liability:

```
AllowAgentForwarding no
AllowTcpForwarding no
X11Forwarding no
```

Only set `AllowTcpForwarding no` on hosts that are not meant to be jump hosts; it breaks `ProxyJump` and tunneling through that host for everyone.

Apply config.d overrides per host or group, which is cleaner than editing the main file:

```
Match Group bastion-users
    AllowTcpForwarding yes
    X11Forwarding no
```

Reload after any change, which re-reads config without dropping existing sessions:

```console
$ sudo systemctl reload sshd
```

## Certificates in Brief

SSH certificates let a CA sign a key once, instead of distributing that key's public half to every host or user it needs to be trusted by. They expire, which plain authorized keys and known_hosts entries do not unless you manage that yourself.

Generate a CA keypair once, and keep its private half offline or in a secrets manager, never on a bastion:

```console
$ ssh-keygen -t ed25519 -f ca_key -C "internal CA"
```

Sign a user's public key into a certificate, scoped to specific login principals and an expiry:

```console
$ ssh-keygen -s ca_key -I "user-cert-2026-12" -n deploy,admin -V +52w ~/.ssh/id_ed25519.pub
```

This produces `id_ed25519-cert.pub` next to the key. `-n` lists the principals (remote usernames) the certificate is valid for; `-V +52w` sets a one-year expiry from signing time.

Sign a host key, so clients can trust the host without pinning its raw key in `known_hosts`:

```console
$ ssh-keygen -s ca_key -h -I "host-cert-webserver01" -n webserver01.example.org -V +52w host_key.pub
```

Tell a server to present its certificate:

```
HostCertificate /etc/ssh/ssh_host_ed25519_key-cert.pub
HostKey /etc/ssh/ssh_host_ed25519_key
```

Tell a server to trust client certificates signed by your CA, instead of (or alongside) a flat `authorized_keys` file:

```
TrustedUserCAKeys /etc/ssh/ca_key.pub
```

Tell a client to trust host certificates signed by your CA for a whole domain, instead of pinning every host individually:

```
@cert-authority *.example.org ssh-ed25519 AAAA... internal CA
```

Revoke a certificate before its expiry by adding its key ID to a revocation list the server checks:

```
RevokedKeys /etc/ssh/revoked_keys.krl
```

## Debugging With -v

Each `-v` raises verbosity by one level; three is the practical maximum.

See the negotiation and authentication steps:

```console
$ ssh -v <host>
```

See key offers and more connection detail:

```console
$ ssh -vv <host>
```

See everything, including low-level packet and channel activity:

```console
$ ssh -vvv <host>
```

Test a specific identity file in isolation, ignoring the agent and config defaults:

```console
$ ssh -vvv -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519_work <user>@<host>
```

Check what the server actually offers before debugging the client at all:

```console
$ ssh -Q kex
$ ssh -Q cipher
```

## When It Breaks

### Permission Denied (publickey)

Symptom: `ssh` offers keys and the server rejects every one.

See exactly which keys were offered and why each was refused:

```console
$ ssh -vvv <user>@<host> 2>&1 | grep -E 'Offering|Authentications'
```

Confirm the server's view of your authorized key, permissions included:

```console
$ ssh <user>@<host> 'ls -la ~/.ssh && cat ~/.ssh/authorized_keys'
```

The usual causes: wrong key offered because `IdentitiesOnly` is unset and the agent offered a different key first and hit `MaxAuthTries`; `authorized_keys` or `.ssh` writable by group or other, which `StrictModes` refuses silently; or the key was pasted with a line break in the middle.

### Connection Hangs at Banner Exchange

Symptom: `ssh` connects to the port but never gets past `debug1: Local version string`.

Check whether the port is actually open versus merely being swallowed by a firewall:

```console
$ nc -vz <host> 22
```

A hang here (versus an immediate refusal) usually means a firewall is dropping packets silently rather than rejecting the connection, or `sshd` is overloaded and not accepting new connections off its listen queue.

### Host Key Verification Failed

Symptom: `ssh` refuses to connect because the key presented does not match `known_hosts`.

See the stored key for comparison:

```console
$ ssh-keygen -F <host>
```

If the host was legitimately rebuilt, remove the stale entry rather than blanket-disabling checking:

```console
$ ssh-keygen -R <host>
```

Confirm the new key's fingerprint against the host operator out of band before accepting it; `StrictHostKeyChecking accept-new` is fine for a brand new host, never for one that already had an entry.

### ProxyJump Fails but Direct SSH to the Bastion Works

Symptom: `ssh -J bastion target` fails while `ssh bastion` alone succeeds.

Check the bastion's own config for forwarding restrictions:

```console
$ ssh bastion 'sshd -T 2>/dev/null | grep -i forwarding'
```

`AllowTcpForwarding no` on the bastion breaks `ProxyJump` for everyone, since it tunnels over a forwarded channel under the hood. Also check that the target host is reachable from the bastion itself, not just from your laptop:

```console
$ ssh bastion 'nc -vz target 22'
```

### Agent Forwarding Does Nothing on the Remote Host

Symptom: `ssh -A` connects fine, but a second hop from the remote host back out fails to find any keys.

Confirm the remote `sshd` allows it:

```console
$ ssh host 'sshd -T 2>/dev/null | grep -i agentforwarding'
```

Confirm the socket actually exists on the remote side:

```console
$ ssh -A host 'echo $SSH_AUTH_SOCK && ssh-add -l'
```

If `SSH_AUTH_SOCK` is empty, forwarding is disabled either client-side (`ForwardAgent no` or missing `-A`) or server-side (`AllowAgentForwarding no`).

### A Tunnel Dies Silently After a While

Symptom: a `-L` or `-D` forward opened hours ago stops passing traffic, with no error.

The usual cause is an idle NAT or firewall timing out the TCP connection underneath SSH. Add keepalives so the session either survives or fails visibly instead of going silently dead:

```
Host *
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

### "Too Many Authentication Failures"

Symptom: the server closes the connection before you are prompted for a password at all.

The client offered more keys than the server's `MaxAuthTries` allows before trying the one you actually wanted. Tell the client to offer only the key you name:

```console
$ ssh -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519 <user>@<host>
```

## Cheat Sheet

| Task | Command |
| --- | --- |
| Generate ed25519 key | `ssh-keygen -t ed25519 -C "label"` |
| Install public key remotely | `ssh-copy-id -i key.pub user@host` |
| Show merged config for a host | `ssh -G host` |
| Add key to agent for 4 hours | `ssh-add -t 4h ~/.ssh/id_ed25519` |
| Jump through a bastion | `ssh -J bastion user@target` |
| Local forward | `ssh -L 5432:localhost:5432 host` |
| Remote forward | `ssh -R 9000:localhost:3000 host` |
| SOCKS proxy | `ssh -D 1080 host` |
| Background tunnel, no shell | `ssh -fN -L 5432:localhost:5432 host` |
| Sync a directory over SSH | `rsync -avz ./dir/ user@host:/path/` |
| Non-interactive SFTP get | `sftp user@host:/path/file ./` |
| Sign a user cert | `ssh-keygen -s ca_key -I id -n principal -V +52w key.pub` |
| Trust a CA for host certs | `@cert-authority *.example.org <ca-pubkey>` |
| Verbose debug | `ssh -vvv host` |
| Remove a stale host key | `ssh-keygen -R host` |
| Validate sshd config | `sudo sshd -t` |

## Sources

- OpenSSH release notes: [https://www.openssh.org/releasenotes.html](https://www.openssh.org/releasenotes.html)
- `ssh` manual page: [https://man.openbsd.org/ssh](https://man.openbsd.org/ssh)
- `ssh_config` manual page: [https://man.openbsd.org/ssh_config](https://man.openbsd.org/ssh_config)
- `sshd_config` manual page: [https://man.openbsd.org/sshd_config](https://man.openbsd.org/sshd_config)
- `ssh-keygen` manual page: [https://man.openbsd.org/ssh-keygen](https://man.openbsd.org/ssh-keygen)
- OpenSSH certificates (PROTOCOL.certkeys): [https://cvsweb.openbsd.org/src/usr.bin/ssh/PROTOCOL.certkeys](https://cvsweb.openbsd.org/src/usr.bin/ssh/PROTOCOL.certkeys)
- `rsync` manual page: [https://download.samba.org/pub/rsync/rsync.1](https://download.samba.org/pub/rsync/rsync.1)
