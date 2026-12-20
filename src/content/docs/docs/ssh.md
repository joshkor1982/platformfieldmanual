---
title: "SSH Field Manual"
description: "OpenSSH from first connection to fleet access: keys, host verification, client config, the agent, jump hosts, tunnels, server settings, certificates and debugging."
sidebar:
  label: "SSH"
  order: 27
---

Download the [SSH PDF](/field-manuals/ssh.pdf) for offline use, the [EPUB](/field-manuals/epub/ssh.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#ssh-field-manual).

## About This Manual

This manual covers OpenSSH: the client tools (`ssh`, `ssh-keygen`, `ssh-agent`, `ssh-add`, `scp`, `sftp`) and the server (`sshd` and its configuration file, `sshd_config`). It goes from a first connection, through keys, client configuration, jump hosts and tunnels, to the server settings and certificates that control access for many machines. [The Moving Data manual](/docs/moving_data/) owns file transfer, [the Linux Hardening manual](/docs/linux_hardening/) owns host hardening beyond the SSH essentials, and [the Networking manual](/docs/networking/) covers the addresses, ports and firewalls underneath. You need a shell on a Linux or macOS machine and, for the server sections, `sudo` on a Linux host. To set up key login, start at [Create and Install Your Keys](#create-and-install-your-keys). To reach hosts behind a bastion, go to [Reach Internal Hosts Through a Jump Host](#reach-internal-hosts-through-a-jump-host). When a connection fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Every command and option was checked against the OpenSSH manual pages and release notes on 2026-12-09. The manual was written against **OpenSSH 10.6p2**, released 2026-11-05 and current on the check date. Distributions ship older versions (Ubuntu 26.04 LTS ships 10.2; RHEL 10 ships 9.9), and most of this manual works unchanged back to OpenSSH 8.x. Where a feature needs a newer release, the text names the version. Placeholders sit in angle brackets: `<host>` is a hostname or an alias from `~/.ssh/config`, `<user>` is a remote username.

Check your installed version before you rely on a newer option:

```console
$ ssh -V
```

## SSH Protocol Overview and Key Roles

SSH (Secure Shell) gives you an encrypted, authenticated connection to another machine. Over that one connection you run a shell, run single commands, copy files and forward network ports. OpenSSH is the implementation that almost every Linux distribution, macOS and the BSDs ship. Its server, `sshd`, listens on TCP port 22 by default.

Two sets of keys do two different jobs. Most SSH confusion comes from mixing them up:

- **Host keys** prove the server is the machine you meant. Each server has its own key pair in `/etc/ssh/ssh_host_*_key`. Your client records each server's public host key in `~/.ssh/known_hosts` the first time you connect, and refuses to connect if that key later changes.
- **User keys** prove who you are. You generate a key pair. The private half stays on your machine, and the public half goes into `~/.ssh/authorized_keys` on every server account you may log in to.

Here is what happens when you run `ssh deploy@db.example.org`:

1. The client opens TCP port 22, and both sides agree on algorithms. Since OpenSSH 10.0 the default key exchange is `mlkem768x25519-sha256`. It combines the post-quantum algorithm ML-KEM with the classic X25519 algorithm, so a recording of the session stays safe even against a future quantum computer. OpenSSH 9.0 to 9.9 default to the older combination `sntrup761x25519-sha512`.
2. The server proves its identity with its host key. The client checks the key against `known_hosts`, or asks you to confirm its fingerprint on a first connection.
3. You prove your identity, usually by signing a challenge with your private key. The server checks the signature against `authorized_keys`.
4. The encrypted session carries your shell, commands, file transfers or tunnels.

The figure shows the four steps and where each half of each key lives.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/ssh-light.svg" alt="What happens when you run ssh deploy@db.example.org. 1: the ssh client on your machine opens TCP port 22 to sshd on the server, and both sides agree on algorithms. 2: the server proves its identity with its private host key from /etc/ssh, and the client checks that key against ~/.ssh/known_hosts on your machine. 3: you prove your identity by signing a challenge with your private key, ~/.ssh/id_ed25519, and the server checks the signature against ~/.ssh/authorized_keys in the account you log in to. 4: the encrypted session then carries your shell, commands, file copies and tunnels. Each key pair keeps its private half on one side and the copy that checks it on the other side." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/ssh-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>The two key pairs cross over. The server keeps its private host key and your known_hosts file checks it; you keep your private key and the server's authorized_keys file checks it.</figcaption>
</figure>

An **agent** (`ssh-agent`) is a background program that holds your unlocked private keys in memory. With an agent, you type a passphrase once per login session, not once per connection.

## Connect to a Server

The rest of this manual builds on one command. Before you set up keys, you can log in with the account's password, if the server allows passwords.

Open a shell on a remote host as a named user:

```console
$ ssh <user>@<host>
```

Connect to a server that listens on a port other than 22:

```console
$ ssh -p 2222 <user>@<host>
```

Run one command on the remote host and return, without an interactive shell:

```console
$ ssh <user>@<host> 'uptime'
```

Quote the remote command. Without quotes, your local shell expands variables and wildcards before `ssh` sends them.

### Verify the Server on First Connection

The first time you connect to a server, the client has no record of its host key. It prints `The authenticity of host '<host> (<address>)' can't be established`, shows the key fingerprint, and asks `Are you sure you want to continue connecting (yes/no/[fingerprint])?`. A fingerprint is a short hash of the key, such as `SHA256:` followed by 43 characters. If you accept without checking, an attacker who poses as the server gets your password or your session. Get the real fingerprint through a channel you trust: the server's console, its provisioning output, or the person who built it. At the prompt you can paste that fingerprint, and the client accepts the key only if it matches.

On the server, print the host key fingerprint to compare:

```console
$ ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

On your machine, look up the entry your client stored for a host:

```console
$ ssh-keygen -F <host>
```

`StrictHostKeyChecking` in the client configuration decides what happens with unknown keys:

- `ask` (the default) prompts you.
- `accept-new` records new hosts without asking, but still refuses a changed key.
- `yes` refuses every host that is not already in `known_hosts`.

`accept-new` suits newly built machines on a network you trust. For many machines, host certificates remove the question; see [Manage Access With Certificates](#manage-access-with-certificates).

### Fix Host Keys After a Machine Is Rebuilt

Reinstalling an operating system, reflashing a board or recreating a virtual machine gives the machine new host keys. Your `known_hosts` still holds the old key for that name or address, so the next connection fails with `REMOTE HOST IDENTIFICATION HAS CHANGED`. When you know the machine was rebuilt, the repair is to fetch the new key, check its fingerprint, and replace the stale entry.

`ssh-keyscan` connects to a server and prints its public host keys without logging in. Fetch the Ed25519 host key, and give up after 5 seconds if the host does not answer:

```console
$ ssh-keyscan -T 5 -t ed25519 <host>
```

Fetch the key and print its fingerprint in one pipeline, so you can compare it with the fingerprint from the machine's console or build output. `ssh-keygen -lf -` reads keys from standard input:

```console
$ ssh-keyscan -t ed25519 <host> 2>/dev/null | ssh-keygen -lf -
```

Fetch the key from a server on a non-default port:

```console
$ ssh-keyscan -p 2222 -t ed25519 <host>
```

The client stores a host on a non-default port as `[host]:port`, so remove that form of the entry when the port is not 22. Quote the brackets so your shell does not treat them as a pattern:

```console
$ ssh-keygen -R '[<host>]:2222'
```

:::caution
Appending a scanned key trusts whatever answered on the network at that moment. Compare the fingerprint first, as above, and only then add the key.
:::

After the fingerprint matches, add the key to your `known_hosts`:

```console
$ ssh-keyscan -t ed25519 <host> >> ~/.ssh/known_hosts
```

Lab machines that you rebuild every week fill `known_hosts` with stale entries. Keep them in their own file, so a rebuild never touches the keys of your real servers. Name the file for one connection:

```console
$ ssh -o UserKnownHostsFile=~/.ssh/known_hosts_lab -o StrictHostKeyChecking=accept-new <user>@<host>
```

Or set it for a group of hosts in `~/.ssh/config`:

```text
Host 10.0.5.*
    UserKnownHostsFile ~/.ssh/known_hosts_lab
    StrictHostKeyChecking accept-new
```

:::caution
Deleting the lab file forgets every host key in it. Do it only when every lab machine was rebuilt.
:::

When you rebuild the whole lab, delete the file and let `accept-new` record each new key on the next connection:

```console
$ rm ~/.ssh/known_hosts_lab
```

A machine that you reach by more than one address, such as a LAN address and a VPN address, gets one entry per address. `HostKeyAlias` stores and checks the key under one name of your choosing for every address:

```console
$ ssh -o HostKeyAlias=<name> <user>@<address>
```

### Connect Over a Direct Cable With IPv6 Link-Local

A new machine on a direct cable, with no DHCP server on that link, has no IPv4 address. It still has an IPv6 link-local address, `fe80::` followed by an identifier, because every IPv6 interface configures one on its own. You can log in over that address before the machine has any other network. [The Networking manual](/docs/networking/#find-a-new-machine-on-the-network) shows how to find the address. A link-local address is valid only on one link, so add `%` and the name of your own interface that faces the machine (`eth0` on Linux, a name such as `en5` on macOS):

```console
$ ssh <user>@fe80::5054:ff:fe12:3456%eth0
```

On a machine with more than one network, use the address of one interface as the source of the connection. The `-B` option binds the connection to that interface's address before it connects:

```console
$ ssh -B <interface> <user>@<host>
```

### Leave a Hung Session

A session can stop responding when the network drops. The client watches for escape sequences: a tilde (`~`) followed by one character, typed at the start of a line. Press Enter, then type `~.` to disconnect a hung session. `~#` lists forwarded connections, and `~?` lists the rest. `~C` opens a command line for adding a forward, but since OpenSSH 9.2 it works only when the client configuration sets `EnableEscapeCommandline yes`.

## Create and Install Your Keys

A password login works, but a key pair is safer and is what automation uses. Your user key is your identity on every server you reach. Generate it once, protect it with a passphrase, and copy only the public half to servers. Use the Ed25519 key type: the keys are short, signing is fast, and `ssh-keygen` has made it the default type since OpenSSH 9.5.

Generate an Ed25519 key pair. `ssh-keygen` asks for a passphrase and writes `~/.ssh/id_ed25519` (private) and `~/.ssh/id_ed25519.pub` (public):

```console
$ ssh-keygen -t ed25519 -C "you@example.org"
```

Generate a second key under its own file name, so keys for different purposes do not overwrite each other:

```console
$ ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_work -C "work key"
```

Generate an RSA key only for a target that cannot accept Ed25519, such as old network equipment. The default RSA size is 3072 bits, and 4096 bits costs little more:

```console
$ ssh-keygen -t rsa -b 4096 -C "legacy target"
```

If you have a FIDO2 hardware security key (a USB or NFC device that stores keys), generate a key whose private half never leaves the device. Every use needs a touch on the device:

```console
$ ssh-keygen -t ed25519-sk -C "hardware key"
```

Change a key's passphrase without generating a new key:

```console
$ ssh-keygen -p -f ~/.ssh/id_ed25519
```

Show a key's fingerprint, to compare it with one that someone published:

```console
$ ssh-keygen -lf ~/.ssh/id_ed25519.pub
```

Print the public key that belongs to a private key. Use it when the `.pub` file is lost, or to confirm which private key a public key came from. `ssh-keygen` asks for the passphrase if the key has one:

```console
$ ssh-keygen -y -f ~/.ssh/id_ed25519
```

Print the fingerprint of every key in an `authorized_keys` file, one line each, to see who can log in to an account:

```console
$ ssh-keygen -lf ~/.ssh/authorized_keys
```

GitHub publishes each user's public keys at `https://github.com/<github-user>.keys`. Fingerprint them and compare the list with the keys a person has on a server:

```console
$ curl -s https://github.com/<github-user>.keys | ssh-keygen -lf -
```

A key for an unattended job, such as a deploy script, cannot stop for a passphrase. `-N ""` sets an empty passphrase. Anyone who copies the file can use the key, so give it its own file name and limit what it may do on the server, as in [Limit What a Key May Do](#limit-what-a-key-may-do):

```console
$ ssh-keygen -t ed25519 -f ~/.ssh/deploy_key -N "" -C "deploy key"
```

The client refuses a private key file that other users can read, with `WARNING: UNPROTECTED PRIVATE KEY FILE!`. `ssh-keygen` creates the file with the right mode. If you copy a key from elsewhere, set the mode to owner read and write only:

```console
$ chmod 600 ~/.ssh/id_ed25519
```

### Install a Public Key on a Server

The server needs your public key in the target account's `~/.ssh/authorized_keys`. `ssh-copy-id` logs in once (with a password or another key) and appends the key. It creates the directory and file with the right permissions:

```console
$ ssh-copy-id -i ~/.ssh/id_ed25519.pub <user>@<host>
```

Install the key on a server that listens on another port:

```console
$ ssh-copy-id -p 2222 -i ~/.ssh/id_ed25519.pub <user>@<host>
```

On a machine without `ssh-copy-id`, do the same work with one pipeline. It sends the public key over standard input, creates `~/.ssh` if it is missing, appends the key and sets the permissions:

```console
$ cat ~/.ssh/id_ed25519.pub | ssh <user>@<host> 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys'
```

If you set up the file by hand, set the permissions yourself. `sshd` ignores the file when `~/.ssh` or `authorized_keys` is writable by group or others. This check is the `StrictModes` setting, on by default. On the server, set the directory mode:

```console
$ chmod 700 ~/.ssh
```

Then set the file mode:

```console
$ chmod 600 ~/.ssh/authorized_keys
```

Test the key from your machine. Expect a prompt for the key's passphrase, if the key has one, but not for the account password:

```console
$ ssh -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519 <user>@<host>
```

Git hosting services accept SSH keys too, but give no shell. Test that GitHub accepts your key. A working key prints a greeting with your GitHub user name and says that GitHub does not provide shell access:

```console
$ ssh -T git@github.com
```

### Limit What a Key May Do

A key for automation, such as a backup job, needs to do one thing. Restrict it with options in front of the key in `authorized_keys`. `restrict` turns off port, agent and X11 forwarding (X11 is the protocol that shows remote graphical programs on your screen) and terminal allocation. `command` forces the one command the key may run:

```text
restrict,command="/usr/local/bin/backup-only.sh" ssh-ed25519 AAAA... backup-key
```

## Save Connection Settings in the Client Config

Once you connect to more than a few hosts, `~/.ssh/config` saves you from typing users, ports, keys and jump hosts each time. The client reads the command line first, then `~/.ssh/config`, then `/etc/ssh/ssh_config`. For most options it keeps **the first value it finds**. `IdentityFile` is the exception: every matching entry adds a key to the list, and so does `-i` on the command line. Put specific `Host` blocks near the top of the file and general defaults at the bottom.

A typical entry:

```text
Host prod-db
    HostName 203.0.113.10
    User deploy
    Port 2222
    IdentityFile ~/.ssh/id_ed25519_work
    IdentitiesOnly yes
```

With that entry, `ssh prod-db` connects to `203.0.113.10` on port 2222 as `deploy` with the work key. `IdentitiesOnly yes` stops `ssh` from offering agent keys that the configuration does not name. Without it, the server's `MaxAuthTries` limit (6 by default) can close the connection before the client tries your real key.

Match a group of hosts by pattern:

```text
Host 10.0.1.*
    User admin
    StrictHostKeyChecking accept-new
```

Split the configuration across files, so machine-specific settings stay out of a shared or version-controlled file:

```text
Include ~/.ssh/config.d/*
```

`Include` reads the files at the point where the line appears, and the first-value rule still applies. An `Include` at the top of the file therefore wins over every block after it, so put it there only for overrides. Put it lower for files that hold defaults. Relative paths resolve from `~/.ssh`, and an `Include` inside a `Host` block applies only to that host.

Set defaults for every host at the bottom of the file:

```text
Host *
    IdentityFile ~/.ssh/id_ed25519
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

Because `IdentityFile` entries add up, this default key joins the list for every host, after any key a specific block names: `prod-db` above offers the work key and then `id_ed25519`, even with `IdentitiesOnly yes`. `ssh -G prod-db` shows the full list.

`ServerAliveInterval 30` sends a check through the encrypted channel every 30 seconds when the connection is idle. `ServerAliveCountMax 3` drops the connection after three checks go unanswered. Together they detect a dead connection in about 90 seconds, for example when a NAT device (a router that shares one public address among many machines) or a VPN forgets the connection. Without them, a plain TCP connection can stay open for hours after the other end is gone. `ServerAliveInterval` is 0 by default, which means the client sends no checks.

Print the configuration that applies to a host after every file, `Host` block and `Match` block is evaluated:

```console
$ ssh -G <host>
```

The full output runs to more than a hundred lines. When a host connects as the wrong user, through the wrong jump host or with the wrong `known_hosts` file, filter it to the settings that decide those things:

```console
$ ssh -G <host> | grep -iE '^(hostname|user|port|identityfile|proxyjump|userknownhostsfile|stricthostkeychecking|batchmode) '
```

On OpenSSH 10.5 and later, list the keys the client will offer to a host, in order:

```console
$ ssh -Z <host>
```

## Type Your Passphrase Once With the Agent

A passphrase protects your key on disk, but typing it for every connection is slow. `ssh-agent` holds unlocked keys in memory and signs on request, so the client decrypts the private key file once. Most desktop sessions, including macOS, start an agent for you. The environment variable `SSH_AUTH_SOCK` holds the path of the agent's socket. Since OpenSSH 10.1, agent sockets live under `~/.ssh/agent/`, not `/tmp`.

On a host that does not start an agent, start one and load its environment into the current shell:

```console
$ eval "$(ssh-agent -s)"
```

Add a key to the running agent:

```console
$ ssh-add ~/.ssh/id_ed25519
```

Add a key for a limited time, so the agent removes it automatically:

```console
$ ssh-add -t 4h ~/.ssh/id_ed25519
```

Add a key that asks for your confirmation every time something uses it. On desktops this needs an `ssh-askpass` program:

```console
$ ssh-add -c ~/.ssh/id_ed25519
```

List the keys currently loaded:

```console
$ ssh-add -l
```

Print the full public keys the agent holds, in `authorized_keys` format, ready to paste onto a server:

```console
$ ssh-add -L
```

Remove all keys from the agent:

```console
$ ssh-add -D
```

### Forward the Agent to a Remote Host

**Agent forwarding** lets a remote host use your local agent to log in to a further host, and the key never leaves your machine. Forward your agent for one connection:

```console
$ ssh -A <host>
```

:::caution
Anyone with root on the host you forward to can use your agent socket while you are connected. They cannot copy the key, but they can log in anywhere your key works for as long as the session lasts. To reach hosts behind a bastion, use `ProxyJump` (next section) instead. Use forwarding only for hosts you trust, with keys added using `-c` or `-t`.
:::

Turn on agent forwarding for one host in the config:

```text
Host build-box
    ForwardAgent yes
```

On the remote host, check whether the session sees an agent. An empty result means no agent is forwarded:

```console
$ echo "$SSH_AUTH_SOCK"
```

## Reach Internal Hosts Through a Jump Host

Many networks expose one machine to the outside and keep the rest internal. That machine is a bastion, also called a jump host, and you reach everything else through it. `ProxyJump` connects you through the bastion without a shell on it. The client opens an SSH connection to the bastion and asks it to forward a TCP connection to the target. Then the client runs a second SSH session to the target through that forwarded connection, encrypted from your machine to the target. The bastion never sees the contents of your session or your keys.

Jump through one bastion to an internal host:

```console
$ ssh -J bastion.example.org deploy@10.0.1.20
```

Chain through more than one hop, left to right:

```console
$ ssh -J bastion1.example.org,bastion2.example.org deploy@10.0.1.20
```

Name the user and port of the jump host in the same argument, when the bastion uses its own account or a non-default port:

```console
$ ssh -J jumpuser@bastion.example.org:2222 deploy@10.0.1.20
```

Jump and open a tunnel in one command. This reaches a web interface on port 443 of an internal host from `https://localhost:8443` on your machine, with no shell:

```console
$ ssh -N -J bastion.example.org -L 8443:localhost:443 deploy@10.0.1.20
```

Set the jump in the config, so `ssh prod-app` goes through the bastion:

```text
Host prod-app
    HostName 10.0.1.20
    User deploy
    ProxyJump bastion.example.org

Host bastion.example.org
    HostName 203.0.113.5
    User jumpuser
```

Each hop uses its own `Host` block, so the bastion gets its own user and key. Tunnels, `scp`, `sftp` and `rsync` all work through a configured `ProxyJump` with no extra flags. `ProxyJump` replaced the older form `ProxyCommand ssh -W %h:%p bastion`, which you still find in old configs. When both are set, the one that appears first wins.

When you are already inside the network, skip the `ProxyJump` that your config sets for a host. A value given on the command line comes first, so `none` wins and the client connects straight to the target:

```console
$ ssh -o ProxyJump=none prod-app
```

## Forward Ports Through Tunnels

SSH can carry other TCP traffic through its encrypted connection. A tunnel lets you reach a service behind a firewall without opening a port in that firewall. There are three kinds of forward, named for where the listening port opens: local (on your machine), remote (on the server) and dynamic (a proxy on your machine).

### Local Forward: Reach a Remote Service From Your Machine

A local forward opens a port on your machine that leads to a service on the far side. For example, reach a database that listens only on the remote host's loopback address (127.0.0.1, reachable only from that same machine):

```console
$ ssh -L 5432:localhost:5432 deploy@db-bastion
```

The syntax is `-L <local_port>:<target_host>:<target_port>`. The far side resolves `<target_host>`, so `localhost` here means `db-bastion` itself, not your laptop. Point your database client at `localhost:5432` on your machine.

By default the local port listens on your loopback address only.

:::caution
Binding to `0.0.0.0` lets anyone who can reach your machine use the tunnel, with the far side's access. Bind to a specific interface address you control, and only when other machines need the tunnel.
:::

Name a bind address before the local port to open the tunnel to other machines on your network:

```console
$ ssh -L 0.0.0.0:8080:internal-app:80 bastion
```

### Remote Forward: Let the Server Reach Your Machine

A remote forward opens a port on the far side that leads back to a service on your machine or network. Let the remote host reach a service on your laptop's port 3000 through its own port 9000:

```console
$ ssh -R 9000:localhost:3000 deploy@remote-host
```

The remote port listens on the server's loopback address only, unless the server's `sshd_config` sets `GatewayPorts`. With `GatewayPorts yes`, every remote forward listens on all addresses. With `GatewayPorts clientspecified`, the client may name a bind address. With `clientspecified` set, open the port to the remote network:

```console
$ ssh -R 0.0.0.0:9000:localhost:3000 deploy@remote-host
```

### Dynamic Forward: Use SSH as a SOCKS Proxy

A dynamic forward turns `ssh` into a SOCKS proxy. SOCKS is a protocol in which a client tells the proxy which host and port it wants, so one tunnel reaches many destinations, not one fixed port. Start the proxy on local port 1080:

```console
$ ssh -D 1080 bastion
```

Point `curl` at the proxy. `socks5h` makes the far side resolve the name, so internal DNS names work:

```console
$ curl --proxy socks5h://localhost:1080 https://internal.example.org/
```

### Reverse Dynamic Forward: Lend a Remote Host Your Internet Access

The opposite case comes up when you bring up a new machine on an isolated network: you can reach it over SSH, but it cannot reach the internet to download packages. A remote forward with only a port number and no destination makes your `ssh` client a SOCKS proxy for the remote host. The remote host connects to that port on its own loopback address, and your machine makes the onward connections. This needs OpenSSH 7.6 or later on the client only, because the client does all the work. Open the proxy on the remote host's port 1080:

```console
$ ssh -N -R 1080 -o ExitOnForwardFailure=yes <user>@<host>
```

Then, in a second session on the remote host, send a download through it:

```console
$ curl --proxy socks5h://localhost:1080 -O https://example.com/package.tar.gz
```

Anyone on the remote host can use the proxy while the session lasts, so close it when the download finishes.

### Run a Tunnel in the Background

A tunnel often needs no shell. Run a forward in the background, and fail at once if the local port is taken:

```console
$ ssh -fN -o ExitOnForwardFailure=yes -L 5432:localhost:5432 db-bastion
```

`-f` moves `ssh` to the background after authentication. `-N` runs no remote command, because the tunnel needs none. Without `ExitOnForwardFailure`, a forward that cannot bind its port prints only a warning, and the session stays up without a working tunnel.

Stop a background tunnel by matching its command line:

```console
$ pkill -f 'ssh -fN -o ExitOnForwardFailure=yes -L 5432'
```

### Reuse One Connection for Many Sessions

Connection sharing (also called multiplexing) reuses one authenticated connection for every later session to the same host. Repeated `ssh`, `scp` and `git` calls then start without a new login. Create a private directory for the control sockets, the files through which later sessions find the shared connection:

```console
$ mkdir -m 700 -p ~/.ssh/sockets
```

Then turn on sharing in the config:

```text
Host *
    ControlMaster auto
    ControlPath ~/.ssh/sockets/%C
    ControlPersist 10m
```

`%C` is a hash of the local host, remote host, port and user, so each destination gets its own short socket name. `ControlPersist 10m` keeps the shared connection open for ten minutes after the last session closes.

Check whether a shared connection to a host is running. The client prints `Master running` and the process ID when it is:

```console
$ ssh -O check <host>
```

Add a forward to a running shared connection, without opening a new session or logging in again:

```console
$ ssh -O forward -L 8080:localhost:80 <host>
```

Close a shared connection, and every tunnel on it, through its control socket:

```console
$ ssh -O exit <host>
```

## Run Commands and Scripts on Remote Hosts

Most work on a new machine is a series of commands, and you do not need an interactive shell for them. When you give `ssh` a command, it runs that command through the remote user's shell, connects the remote program's input and output to your terminal or pipeline, and exits with the remote command's exit status. When `ssh` itself fails, for example because it cannot connect or log in, it exits with 255. Those three facts let you drive remote machines from scripts and pipelines.

Run several commands in one connection. The remote shell reads the semicolons:

```console
$ ssh <user>@<host> 'hostname; uptime; df -h /'
```

### Quote for the Right Shell

Two shells read every remote command: yours, then the remote one. Single quotes pass the text to the remote shell unchanged. Double quotes let your local shell expand variables first. A backslash keeps one variable for the remote side. This command prints your local user name and then the remote one:

```console
$ ssh <user>@<host> "echo local user $USER, remote user \$USER"
```

When the quoting gets deep, stop quoting and send a script on standard input instead, as in [Run a Local Script on the Remote Host](#run-a-local-script-on-the-remote-host).

### Run a Command That Needs `sudo`

With a command, `ssh` allocates no terminal, and `sudo` refuses to ask for a password without one. `-t` forces terminal allocation, so `sudo` can prompt you:

```console
$ ssh -t <user>@<host> 'sudo journalctl -u ssh -n 20'
```

In scripts no one is there to type a password. `sudo -n` (non-interactive) fails at once with `sudo: a password is required` instead of waiting. Test whether an account has passwordless `sudo` on a host:

```console
$ ssh <user>@<host> 'sudo -n true && echo "passwordless sudo works"'
```

### Run a Local Script on the Remote Host

Copying a script to a machine, running it and deleting it takes three steps. `bash -s` reads the script from standard input instead, so you send it through the connection and leave nothing behind. Check the script's syntax on your machine first:

```console
$ bash -n ./setup.sh
```

Run the local script on the remote host:

```console
$ ssh <user>@<host> 'bash -s' < ./setup.sh
```

Pass arguments to the script after `--`. They become `$1`, `$2` and so on inside the script:

```console
$ ssh <user>@<host> 'bash -s -- --check' < ./setup.sh
```

Run the script as root on a host with passwordless `sudo`. `-n` makes `sudo` fail at once instead of waiting for a password that the script cannot type:

```console
$ ssh <user>@<host> 'sudo -n bash -s' < ./setup.sh
```

For a few lines, write the script inline as a heredoc. Quote the marker (`'EOF'`) so your local shell expands nothing, and every `$` reaches the remote shell as written:

```console
$ ssh <user>@<host> 'bash -s' <<'EOF'
set -eu
hostname
ip -br addr
df -h /
EOF
```

Write a file that only root may write, such as a file under `/etc`. Redirection runs as your user, so `sudo cat > /etc/motd` fails. `sudo tee` writes the file as root, and `> /dev/null` drops the copy that `tee` prints. `tee` replaces the file's whole contents, so keep a copy of the old file if you may need it:

```console
$ ssh <user>@<host> 'sudo -n tee /etc/motd > /dev/null' < ./motd
```

### Make SSH Safe Inside Scripts

An interactive prompt inside a script hangs the script forever. Two options fix that. `BatchMode=yes` turns off every prompt (passwords, passphrases and new host keys), so `ssh` fails instead of asking. `ConnectTimeout` limits how long the client waits for the TCP connection. Test whether key login works, without any chance of a prompt. Exit status 0 means it works, and 255 means it does not:

```console
$ ssh -o BatchMode=yes -o ConnectTimeout=10 <user>@<host> true
```

`ConnectTimeout` covers only the connection. A remote command that hangs still hangs your script. Limit the whole run with `timeout`, part of GNU coreutils on Linux (on macOS, install `coreutils` with Homebrew):

```console
$ timeout 60 ssh -o BatchMode=yes -o ConnectTimeout=10 <user>@<host> 'uptime'
```

Wait for a machine to come back after a reboot, trying every 5 seconds until a login succeeds:

```console
$ until ssh -o BatchMode=yes -o ConnectTimeout=5 <user>@<host> true; do sleep 5; done
```

Run the same command on a list of hosts, one host name per line in `hosts.txt`. `-n` stops `ssh` from reading standard input. Without it, the first `ssh` reads the rest of the list, and the loop ends after one host:

```console
$ while read -r host; do ssh -n -o BatchMode=yes -o ConnectTimeout=10 "$host" 'hostname; uptime'; done < hosts.txt
```

Hide warnings such as `Warning: Permanently added ... to the list of known hosts` from the output of a script, and keep real errors:

```console
$ ssh -o LogLevel=ERROR <user>@<host> 'hostname'
```

## Copy Files Over SSH

File transfer uses the same connection, keys and jump hosts as everything above. [The Moving Data manual](/docs/moving_data/) owns this topic, including resuming, verification, unreliable links and large files. In short:

- **`rsync` over SSH** is the default for anything you might repeat or resume, because it sends only what changed.
- **`sftp`** gives an interactive session (`get`, `put`, `ls`, and `reget` to resume) and a batch mode with `-b`.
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

`scp` takes the port with a capital `-P`, because lowercase `-p` preserves file times. Copy to a server on port 2222:

```console
$ scp -P 2222 report.pdf <user>@<host>:/srv/reports/
```

Copy a file from the server to the current directory on your machine:

```console
$ scp <user>@<host>:/var/log/app.log .
```

Copy a whole directory with `-r`:

```console
$ scp -r ./config <user>@<host>:/tmp/
```

An IPv6 address contains colons, so `scp` needs it in square brackets to tell the address from the path. Quote the whole destination so your shell leaves the brackets and the `%` alone:

```console
$ scp ./setup.sh '<user>@[fe80::5054:ff:fe12:3456%eth0]:/tmp/'
```

`rsync` takes the SSH command with `-e`, so it can use a port, a key or any other client option. Sync a working tree to a build host on port 2222 with a named key, and leave out the Git metadata:

```console
$ rsync -avz -e 'ssh -p 2222 -i ~/.ssh/id_ed25519_work' --exclude .git ./ <user>@<host>:/srv/app/
```

Sync into a directory that only root may write. `--rsync-path` runs the remote `rsync` under `sudo`, which works only when the account has passwordless `sudo`. Files with the same names on the server are overwritten:

```console
$ rsync -az --rsync-path='sudo rsync' ./conf/ <user>@<host>:/etc/app/
```

### Stream Files Through `tar` and Standard Output

Because `ssh` carries standard input and output, you can stream an archive through it and never write an archive file on either side. It keeps file permissions and links inside the archive, and it works on minimal hosts that have `tar` but no `rsync`. Push a local directory to the server and unpack it there. Unpacking overwrites files with the same names in the target directory:

```console
$ tar -czf - -C ./site . | ssh <user>@<host> 'mkdir -p /srv/www && tar -xzf - -C /srv/www'
```

Pull a remote directory into a local one. Create `./backup` first:

```console
$ ssh <user>@<host> 'tar -czf - -C /var/lib/app .' | tar -xzf - -C ./backup
```

Pull a file that only root can read. `sudo -n cat` reads it on the server, and your local shell writes the output to a file:

```console
$ ssh <user>@<host> 'sudo -n cat /root/capture.pcap' > capture.pcap
```

Confirm the copy is complete by comparing checksums. Print the checksum on the server:

```console
$ ssh <user>@<host> 'sudo -n sha256sum /root/capture.pcap'
```

Print the checksum of your copy. On an older macOS release without `sha256sum`, use `shasum -a 256`:

```console
$ sha256sum capture.pcap
```

## Configure the SSH Server

Everything so far happens on the client. On the server side, `sshd` reads `/etc/ssh/sshd_config`. Debian, Ubuntu and the RHEL family include `/etc/ssh/sshd_config.d/*.conf` at the top of that file. Like the client, `sshd` keeps the first value it reads for each keyword. A drop-in file such as `/etc/ssh/sshd_config.d/00-local.conf` therefore overrides the main file, and it sorts ahead of the `50-cloud-init.conf` that cloud images ship. This section covers the settings every SSH server needs. [The Linux Hardening manual's SSH Hardening section](/docs/linux_hardening/#ssh-hardening) turns them into a baseline for many hosts and adds brute-force throttling and two-factor login.

:::caution
A wrong `sshd_config` can lock you out. Keep a second session open until a new connection succeeds, and know how to reach the console.
:::

The baseline drop-in allows keys only, refuses root login, and lets only a named group of people connect. Before you reload, create the `ssh-users` group and add your own account to it, or you lock yourself out. Create the group:

```console
$ sudo groupadd ssh-users
```

Add your account to the group:

```console
$ sudo usermod -aG ssh-users <user>
```

Write the baseline to a drop-in such as `/etc/ssh/sshd_config.d/00-local.conf`:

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

These lines change the following upstream defaults: `PermitRootLogin prohibit-password`, `PasswordAuthentication yes`, `KbdInteractiveAuthentication yes`, `MaxAuthTries 6` and `LoginGraceTime 120`. Leave `Ciphers` and `KexAlgorithms` at the defaults unless a compliance document names algorithms. A pinned list misses the better defaults that later releases bring.

OpenSSH 9.8 and later also slow down addresses that keep failing authentication (`PerSourcePenalties`). This is on by default and needs no configuration.

Turn off forwarding on hosts that must not relay traffic. `DisableForwarding yes` turns off TCP, agent, X11 and Unix-socket forwarding in one line:

```text
DisableForwarding yes
```

A bastion needs a different policy. `ProxyJump` works by asking the bastion to forward a TCP connection, so `DisableForwarding yes` breaks every jump through it, and so does `AllowTcpForwarding no` for the people who jump. Do not use `DisableForwarding yes` on a bastion at all: it overrides every other forwarding setting, including an exception in a `Match` block. `AllowTcpForwarding` defaults to `yes`, so an exception alone changes nothing for anyone else. Turn TCP forwarding off for everyone, then allow local forwarding, the kind `ProxyJump` uses, for one group. A `Match` block runs until the next `Match` or the end of the file, so close it with `Match all`:

```text
AllowTcpForwarding no

Match Group bastion-users
    AllowTcpForwarding local
Match all
```

These settings control only the forwarding that `sshd` itself does. A user with a shell on the bastion can still run a relay program such as `nc`, so limit who gets a shell there.

Check the configuration for errors before you apply it:

```console
$ sudo sshd -t
```

Print the effective value of every keyword. The output shows whether your drop-in won. Plain `-T` shows the global baseline and does not apply `Match` blocks:

```console
$ sudo sshd -T | grep -iE 'permitrootlogin|passwordauthentication|allowgroups'
```

On a bastion, test the `Match` policy with connection parameters, once for a member of `bastion-users` and once for another account. `-C` applies the `Match` blocks that fit those parameters. The member's result shows `allowtcpforwarding local`:

```console
$ sudo sshd -T -C user=<jump-user>,addr=<client-ip>,host=<client-name>,laddr=<bastion-ip>,lport=22 | grep -i allowtcpforwarding
```

The other account's result shows `allowtcpforwarding no`:

```console
$ sudo sshd -T -C user=<other-user>,addr=<client-ip>,host=<client-name>,laddr=<bastion-ip>,lport=22 | grep -i allowtcpforwarding
```

Reload `sshd` to apply the change. Existing sessions stay connected. On Debian and Ubuntu the unit is `ssh`:

```console
$ sudo systemctl reload ssh
```

On the RHEL family the unit is `sshd`:

```console
$ sudo systemctl reload sshd
```

Ubuntu 22.10 and later start `sshd` through socket activation (`ssh.socket`), so a `Port` or `ListenAddress` change also needs `sudo systemctl daemon-reload` and a restart of `ssh.socket`. The Linux Hardening manual shows the steps.

Then, from your second terminal, open a new connection and confirm you get in before you close the first session.

## Manage Access With Certificates

Plain keys do not scale to many machines. Every new user means editing `authorized_keys` on every server, and every new server means a fingerprint prompt on every client. SSH certificates fix both problems. A certificate authority (CA) is an SSH key pair you keep safe. It signs a user's or host's public key together with a list of names and an expiry date. Servers trust any user key the user CA signed, and clients trust any host key the host CA signed. Unlike plain keys, certificates expire on their own.

Generate the user CA key pair once. Keep the private half offline or in a secrets manager, never on a bastion (see [the Secrets manual](/docs/secrets/)):

```console
$ ssh-keygen -t ed25519 -f user_ca -C "user CA"
```

Generate a separate host CA the same way, so a leak of one CA does not compromise the other:

```console
$ ssh-keygen -t ed25519 -f host_ca -C "host CA"
```

### User Certificates

A user sends you their public key, you sign it on the machine that holds the CA, and you return the certificate. Sign a user's public key. `-I` is a key ID that appears in server logs, `-n` lists the **principals** (the account names the certificate may log in as), and `-V` sets the validity period:

```console
$ ssh-keygen -s user_ca -I "alice-2026-12-09" -n deploy,admin -V +1d ~/.ssh/id_ed25519.pub
```

This writes `~/.ssh/id_ed25519-cert.pub` next to the key, and `ssh` offers the certificate automatically. Always pass `-n`, because `sshd` rejects a certificate with no principals. Keep lifetimes short, hours or days, so a lost laptop's certificate expires before anyone needs to revoke it.

Read a certificate's principals and validity:

```console
$ ssh-keygen -Lf ~/.ssh/id_ed25519-cert.pub
```

Tell the server to trust user certificates from the CA, in `sshd_config`. Copy `user_ca.pub` (the public half) to the server first. By default a certificate logs in only to an account whose name is one of its principals:

```text
TrustedUserCAKeys /etc/ssh/user_ca.pub
```

### Host Certificates

Sign a server's host key with the host CA. `-h` marks the result as a host certificate, and `-n` lists the names clients use to reach the server:

```console
$ ssh-keygen -s host_ca -h -I "web01" -n web01.example.org,10.0.1.21 -V +52w /etc/ssh/ssh_host_ed25519_key.pub
```

Tell the server to present the certificate, in `sshd_config`:

```text
HostKey /etc/ssh/ssh_host_ed25519_key
HostCertificate /etc/ssh/ssh_host_ed25519_key-cert.pub
```

Tell clients to trust host certificates from the CA for a whole domain, with one line in `~/.ssh/known_hosts` (or in `/etc/ssh/ssh_known_hosts` for every user on the machine). The text after the host pattern is the contents of `host_ca.pub`:

```text
@cert-authority *.example.org ssh-ed25519 AAAA... host CA
```

### Revoke Keys and Certificates

When a key is lost or a person leaves, block it at once. Do not wait for a certificate to expire, and remember that a plain key never expires. A key revocation list (KRL) is a compact file of revoked keys and certificates that `sshd` checks on every login. Create one that revokes a public key:

```console
$ sudo ssh-keygen -k -f /etc/ssh/revoked_keys.krl lost_key.pub
```

Add another key to the existing list (`-u` updates the list instead of replacing it):

```console
$ sudo ssh-keygen -k -u -f /etc/ssh/revoked_keys.krl another_lost_key.pub
```

Point `sshd` at the list in `sshd_config`:

```text
RevokedKeys /etc/ssh/revoked_keys.krl
```

:::caution
If the `RevokedKeys` file is missing or unreadable, `sshd` refuses public key login for every user. Create the file before you add the line, and copy it to each server together with the configuration.
:::

## Debug a Failing Connection

When a connection fails, the client's verbose output names the step that failed. Each `-v` adds a level of detail, up to three. The [Failure Modes and Fixes](#failure-modes-and-fixes) entries below use these commands.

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

Test one key alone. `-i` adds to the keys your configuration names rather than replacing them, so skip the configuration with `-F /dev/null` and name the real host and user yourself. Add `-p` for a non-default port and `-J` if the host needs a jump:

```console
$ ssh -v -F /dev/null -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519_work <user>@<real-host>
```

`ssh -Q` lists what **your client** supports, not what a server offers. List the client's key exchange algorithms:

```console
$ ssh -Q kex
```

List the client's ciphers:

```console
$ ssh -Q cipher
```

To see what a server offers, read the `peer server KEXINIT proposal` lines in `ssh -vv` output. The `kex: algorithm:` line in `ssh -v` output shows what the two sides chose.

When the client output is not enough, run a second copy of the server in the foreground, in debug mode, on a spare port. It serves one connection and prints its side of the conversation. `sshd` requires its full path for this:

```console
$ sudo /usr/sbin/sshd -d -p 2222
```

Then connect to it from another terminal with `ssh -p 2222 <host>`. Allow the port through the firewall if needed.

## Failure Modes and Fixes

Each entry starts from what you see, then gives the causes, the command that tells them apart, and the fix. For the network layers under SSH, see [the Networking manual's Failure Modes and Fixes section](/docs/networking/#failure-modes-and-fixes).

### Permission Denied (`publickey`)

Symptom: `ssh` offers keys and the server rejects every one.

See which keys the client offered and which methods the server still accepts:

```console
$ ssh -v <user>@<host> 2>&1 | grep -E 'Offering|Authentications that can continue'
```

The usual causes, most likely first:

1. The public key is not in that account's `authorized_keys`. Fix: install it with `ssh-copy-id`.
2. `~/.ssh` or `authorized_keys` is writable by group or others, so `StrictModes` ignores it. Fix: `chmod 700 ~/.ssh` and `chmod 600 ~/.ssh/authorized_keys`.
3. The account is not in `AllowGroups` or `AllowUsers`. Fix: add the account to the allowed group, or to the `AllowUsers` list.
4. The key was pasted with a line break in the middle. Fix: put the key on one line.

If no `Offering` line appears for your key, the client never tried it; see [Too Many Authentication Failures](#too-many-authentication-failures) and [Unprotected Private Key File](#unprotected-private-key-file). The server's log names the reason for a refusal. On Debian and Ubuntu, read it on the server:

```console
$ sudo journalctl -u ssh --since -30m
```

On the RHEL family, use `-u sshd`.

### Unprotected Private Key File

Symptom: the client prints `WARNING: UNPROTECTED PRIVATE KEY FILE!` and `Permissions 0644 for '<file>' are too open`, then `Load key "<file>": bad permissions`, and login fails.

The private key file is readable by other users, so the client ignores it. This happens most often after you copy a key from another machine or an archive. Check the mode:

```console
$ ls -l ~/.ssh/id_ed25519
```

Fix: make the file readable and writable by its owner only:

```console
$ chmod 600 ~/.ssh/id_ed25519
```

### Too Many Authentication Failures

Symptom: the server closes the connection with `Too many authentication failures` before the client tries the key you wanted.

The client offered more keys than the server's `MaxAuthTries` allows. Tell the client to offer only the keys you name, or set `IdentitiesOnly yes` for that host in the config. Keys from `IdentityFile` lines that match the host are still offered; if the error persists, list them with `ssh -G <host>`:

```console
$ ssh -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519 <user>@<host>
```

### Connection Refused or Timed Out

Symptom: `ssh` fails before any SSH exchange, or hangs with no output.

Test the port directly:

```console
$ nc -zv <host> 22
```

- `Connection refused` means the host answered and nothing listens on that port. `sshd` is stopped, or it listens on another port. Fix: on the server console, start the service, or connect with `-p` and the right port.
- A timeout means something drops the packets on the way: a firewall, a wrong address or a wrong route. Fix: work through [the Networking manual's connectivity ladder](/docs/networking/#test-a-connection-layer-by-layer).
- A connection that opens and then hangs before the server's version banner, or fails with `kex_exchange_identification`, usually means a network device in the path that interferes with the connection, or an `sshd` that is overloaded and does not accept new connections. Fix: read the server log for the time of the attempt.

### Locked Out After Changing `sshd_config`

Symptom: after you reload `sshd`, new connections fail with `Permission denied` or `Connection refused`, on a host that accepted you before.

If you kept a second session open, use it. Otherwise reach the host's console. Validate the configuration and print the effective values of the keywords you changed:

```console
$ sudo sshd -T | grep -iE 'allowgroups|allowusers|permitrootlogin|passwordauthentication|pubkeyauthentication|port'
```

The usual causes are an account outside `AllowGroups`, another drop-in that sets the same keyword first, or a `Port` change that the Ubuntu `ssh.socket` unit did not pick up. [The Linux Hardening manual's Locked Out of SSH entry](/docs/linux_hardening/#locked-out-of-ssh) gives the full recovery, including how to move the drop-in aside.

### Host Key Verification Failed

Symptom: `ssh` refuses to connect with `REMOTE HOST IDENTIFICATION HAS CHANGED`.

Find out why the key changed before you do anything. A rebuilt or reinstalled server gets new host keys. A change you cannot explain can be an attacker in the path. Confirm the new fingerprint through a trusted channel, as in [Verify the Server on First Connection](#verify-the-server-on-first-connection), then remove only the stale entry:

```console
$ ssh-keygen -R <host>
```

Never set `StrictHostKeyChecking no` to get past this error. `accept-new` does not help either: by design, it still refuses a changed key.

### No Matching Host Key Type Found

Symptom: `ssh` stops with `Unable to negotiate with <address> port 22: no matching host key type found. Their offer: ssh-rsa`.

The server offers only the old `ssh-rsa` signature, which uses the SHA-1 hash. OpenSSH 8.8 and later turn it off by default. The server is usually an old appliance or switch. The best fix is on the server: upgrade it, or give it an Ed25519 host key. For a device you cannot change, allow the old algorithm for that host only. Test it once on the command line:

```console
$ ssh -o HostKeyAlgorithms=+ssh-rsa <user>@<host>
```

If that works, make it permanent for that host in the config. The `PubkeyAcceptedAlgorithms` line also lets an RSA user key log in to a server that accepts only the old signature:

```text
Host old-switch.example.org
    HostKeyAlgorithms +ssh-rsa
    PubkeyAcceptedAlgorithms +ssh-rsa
```

The `+` adds the algorithm to the default list instead of replacing the list. A message with `no matching key exchange method found` is the same problem for key exchange; use `KexAlgorithms +<algorithm>` with the algorithm named in `Their offer`.

### Warning: Not Using a Post-Quantum Key Exchange

Symptom: OpenSSH 10.1 or later prints `WARNING: connection is not using a post-quantum key exchange algorithm.` when it connects.

The server is older than OpenSSH 9.0, is another SSH implementation without the combined algorithms, or has a `KexAlgorithms` line that removed them. The fix is on the server: upgrade it, or remove the pinned list. Confirm what the two sides chose:

```console
$ ssh -v <host> 2>&1 | grep 'kex: algorithm'
```

For a device you cannot upgrade, turn off the warning for that host only:

```text
Match host old-switch.example.org
    WarnWeakCrypto no-pq-kex
```

### ProxyJump Fails but SSH to the Bastion Works

Symptom: `ssh -J bastion target` fails while `ssh bastion` succeeds.

Check the bastion's effective forwarding settings for the account you jump as. Plain `sshd -T` skips `Match` blocks, so pass the connection parameters with `-C`. `-t` gives `sudo` a terminal for its password prompt:

```console
$ ssh -t bastion 'sudo sshd -T -C user=<jump-user>,addr=<client-ip>,host=<client-name>,laddr=<bastion-ip>,lport=22 | grep -iE "allowtcpforwarding|disableforwarding"'
```

`allowtcpforwarding no`, `allowtcpforwarding remote` or `disableforwarding yes` for that account breaks every jump; allow local forwarding as shown in [Configure the SSH Server](#configure-the-ssh-server). If forwarding is allowed, check that the bastion itself can reach the target:

```console
$ ssh bastion 'nc -zv 10.0.1.20 22'
```

### A Script Hangs or Fails at an SSH Prompt

Symptom: a script that calls `ssh` stops and waits, or, with `BatchMode=yes`, fails with `Host key verification failed.` or `Permission denied`.

Without `BatchMode`, the client waits for an answer that no one types: a password, a key passphrase or a new host key confirmation. With `BatchMode`, the same situations fail at once, which is what you want in a script. Find which prompt it is with verbose output:

```console
$ ssh -v -o BatchMode=yes -o ConnectTimeout=10 <user>@<host> true 2>&1 | grep -iE 'host key|known_hosts|Authentications that can continue|Permission denied'
```

- `Host key verification failed.` means the host is not in `known_hosts`, or its key changed. Fix: fetch and check the key as in [Fix Host Keys After a Machine Is Rebuilt](#fix-host-keys-after-a-machine-is-rebuilt), or set `StrictHostKeyChecking accept-new` for hosts on a network you trust.
- `Permission denied` means no key worked, and the password prompt that would come next is turned off. Fix: install a key for the account, and load it into the agent if it has a passphrase.

### A Loop Over Hosts Runs Only Once

Symptom: a `while read` loop that runs `ssh` for each host in a file handles the first host and then ends.

`ssh` reads its standard input to send it to the remote command, so the first `ssh` swallows the rest of the host list. Fix: add `-n`, which connects the client's input to `/dev/null`, as in [Make SSH Safe Inside Scripts](#make-ssh-safe-inside-scripts).

### `sudo` Says a Terminal Is Required

Symptom: `ssh <host> 'sudo <command>'` fails with `sudo: a terminal is required to read the password`.

The remote command runs without a terminal, and `sudo` will not read a password without one. Fix: add `-t` for an interactive run, so `sudo` can prompt you. For a script, give the account passwordless `sudo` for the commands it needs and use `sudo -n`. When you send a script on standard input, `-t` cannot help: the client prints `Pseudo-terminal will not be allocated because stdin is not a terminal`, because the script occupies the input.

### Agent Forwarding Does Nothing on the Remote Host

Symptom: `ssh -A` connects, but a second hop from the remote host finds no keys.

Check that the remote session sees an agent and its keys:

```console
$ ssh -A <host> 'echo "$SSH_AUTH_SOCK"; ssh-add -l'
```

An empty `SSH_AUTH_SOCK` means forwarding is off on the client (`ForwardAgent no`, or no `-A`) or on the server (`AllowAgentForwarding no` or `DisableForwarding yes`). `The agent has no identities` means forwarding works and your local agent is empty. Fix: run `ssh-add` on your own machine.

### Local Forward Fails: Address Already in Use

Symptom: `ssh -L` prints `bind [127.0.0.1]:5432: Address already in use`, and the tunnel does not work.

Another program, often an earlier tunnel you forgot, already listens on that local port. Find it on Linux:

```console
$ ss -ltnp 'sport = :5432'
```

On macOS, find it with `lsof`:

```console
$ lsof -nP -iTCP:5432 -sTCP:LISTEN
```

Fix: stop the old tunnel, or pick another local port, such as `-L 15432:localhost:5432`. For a remote forward, the same problem shows as `Warning: remote port forwarding failed for listen port`, and the busy port is on the server.

### A Tunnel Stops Passing Traffic After a While

Symptom: a `-L` or `-D` forward that you opened hours ago stops passing traffic, with no error.

A NAT device or firewall dropped the idle TCP connection underneath SSH. Add client keepalives, so the session either stays alive or fails with an error, then restart the tunnel:

```text
Host *
    ServerAliveInterval 30
    ServerAliveCountMax 3
```

For a tunnel that must come back by itself, run it as a systemd service with `Restart=always`; see [the Linux and systemd manual](/docs/linux_systemd/).

### `scp` Fails Against an Old Device

Symptom: `scp` fails at once against an old appliance with a protocol or subsystem error.

The device lacks SFTP, which `scp` uses by default since OpenSSH 9.0. Force the legacy protocol:

```console
$ scp -O <file> <user>@<host>:<path>
```

[The Moving Data manual](/docs/moving_data/#scp-and-sftp-in-brief) covers this case.

## Quick Reference

These are the commands and settings from the sections above, in the order you meet them.

| Task | Command or Setting |
| --- | --- |
| Show the client version | `ssh -V` |
| Connect on another port | `ssh -p 2222 user@host` |
| Run one remote command | `ssh user@host 'uptime'` |
| Generate an Ed25519 key | `ssh-keygen -t ed25519 -C "label"` |
| Install a public key on a server | `ssh-copy-id -i key.pub user@host` |
| Show a key's fingerprint | `ssh-keygen -lf key.pub` |
| Show the server's host key fingerprint (on the server) | `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` |
| Remove a stale host key | `ssh-keygen -R host` |
| Remove a stale host key on another port | `ssh-keygen -R '[host]:2222'` |
| Fetch and fingerprint a host key | `ssh-keyscan -t ed25519 host 2>/dev/null \| ssh-keygen -lf -` |
| Connect over IPv6 link-local | `ssh user@fe80::<suffix>%eth0` |
| Print the public half of a private key | `ssh-keygen -y -f ~/.ssh/id_ed25519` |
| Fix private key permissions | `chmod 600 ~/.ssh/id_ed25519` |
| Show the merged config for a host | `ssh -G host` |
| List keys the client will offer (10.5+) | `ssh -Z host` |
| Add a key to the agent for 4 hours | `ssh-add -t 4h ~/.ssh/id_ed25519` |
| Jump through a bastion | `ssh -J bastion user@target` |
| Skip a configured jump host | `ssh -o ProxyJump=none host` |
| Local forward | `ssh -L 5432:localhost:5432 host` |
| Remote forward | `ssh -R 9000:localhost:3000 host` |
| SOCKS proxy | `ssh -D 1080 host` |
| SOCKS proxy for the remote host (7.6+) | `ssh -N -R 1080 host` |
| Background tunnel | `ssh -fN -o ExitOnForwardFailure=yes -L 5432:localhost:5432 host` |
| Check a shared connection | `ssh -O check host` |
| Close a shared connection | `ssh -O exit host` |
| Run `sudo` with a password prompt | `ssh -t host 'sudo command'` |
| Run a local script remotely | `ssh host 'bash -s' < script.sh` |
| Test key login from a script | `ssh -o BatchMode=yes -o ConnectTimeout=10 host true` |
| Loop over hosts without eating input | `ssh -n host 'command'` |
| Sync a directory | `rsync -av ./dir/ user@host:/path/` |
| Sync with SSH options | `rsync -avz -e 'ssh -p 2222' ./dir/ user@host:/path/` |
| Stream a directory with `tar` | `tar -czf - -C ./dir . \| ssh host 'tar -xzf - -C /path'` |
| Copy to an old device without SFTP | `scp -O file user@host:/path/` |
| Allow an old `ssh-rsa` host key, one host | `ssh -o HostKeyAlgorithms=+ssh-rsa host` |
| Validate the server config | `sudo sshd -t` |
| Show effective server settings (global) | `sudo sshd -T` |
| Show settings for one connection, with `Match` applied | `sudo sshd -T -C user=<user>,addr=<ip>,host=<name>,laddr=<ip>,lport=22` |
| Sign a user certificate | `ssh-keygen -s user_ca -I id -n principal -V +1d key.pub` |
| Sign a host certificate | `ssh-keygen -s host_ca -h -I id -n name -V +52w key.pub` |
| Trust a host CA (known_hosts) | `@cert-authority *.example.org <ca-public-key>` |
| Trust a user CA (sshd_config) | `TrustedUserCAKeys /etc/ssh/user_ca.pub` |
| Verbose client debug | `ssh -vvv host` |
| Run a debug server | `sudo /usr/sbin/sshd -d -p 2222` |

Escape sequences, typed at the start of a line in a session: `~.` disconnects a hung session, `~#` lists forwarded connections, `~?` lists the rest, and `~C` opens a command line for adding a forward (OpenSSH 9.2 and later need `EnableEscapeCommandline yes`).

## Sources

- [OpenSSH release notes](https://www.openssh.org/releasenotes.html): 10.6p2 release date, the `mlkem768x25519-sha256` default (10.0), `EnableEscapeCommandline` (9.2), the agent socket move and `WarnWeakCrypto` (10.1), `ssh -Z` (10.5), the `scp -R` deprecation (10.6), `scp` over SFTP (9.0), Ed25519 as the `ssh-keygen` default (9.5), `PerSourcePenalties` (9.8) and `ssh-rsa` signatures off by default (8.8).
- [OpenSSH post-quantum page](https://www.openssh.org/pq.html): the warning text, the default algorithms by version and per-host suppression.
- [ssh(1)](https://man.openbsd.org/ssh): `-J`, `-L`, `-R`, `-D`, `-f`, `-N`, `-G`, `-Q`, `-Z`, verbosity levels and escape sequences.
- [ssh_config(5)](https://man.openbsd.org/ssh_config): the first-value rule and the `IdentityFile` exception, `Include`, `ProxyJump`, `ControlPath`, `ServerAliveInterval`, `StrictHostKeyChecking`, `HostKeyAlgorithms`, `PubkeyAcceptedAlgorithms`, `EnableEscapeCommandline` and `WarnWeakCrypto`.
- [sshd_config(5)](https://man.openbsd.org/sshd_config): server keyword defaults, `GatewayPorts`, `AllowTcpForwarding local`, `DisableForwarding` overriding other forwarding options, `Match`, `TrustedUserCAKeys`, `RevokedKeys` and `PerSourcePenalties`.
- [sshd(8)](https://man.openbsd.org/sshd): `-t`, `-T`, `-C` connection parameters for `Match` testing, `-d`, and the `authorized_keys` options including `restrict`.
- [ssh-keygen(1)](https://man.openbsd.org/ssh-keygen): key types and defaults, certificate signing, validity syntax and key revocation lists.
- [ssh-add(1)](https://man.openbsd.org/ssh-add) and [ssh-agent(1)](https://man.openbsd.org/ssh-agent): agent lifetimes, confirmation and sockets.
- [ssh-keyscan(1)](https://man.openbsd.org/ssh-keyscan): fetching host keys, `-t`, `-p` and `-T`.
- [OpenSSH 7.6 release notes](https://www.openssh.org/txt/release-7.6): reverse dynamic forwarding with `-R` and a port alone, implemented in the client.
- [sudo(8)](https://www.sudo.ws/docs/man/sudo.man/): `-n` for non-interactive use.
- [Ubuntu 26.04 openssh package](https://launchpad.net/ubuntu/resolute/+source/openssh) and [RHEL-60564](https://issues.redhat.com/browse/RHEL-60564): the OpenSSH versions Ubuntu 26.04 LTS (10.2p1) and RHEL 10 (9.9p1) ship.
- [PROTOCOL.certkeys](https://github.com/openssh/openssh-portable/blob/master/PROTOCOL.certkeys): the OpenSSH certificate format.
