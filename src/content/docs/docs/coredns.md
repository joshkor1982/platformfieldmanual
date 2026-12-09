---
title: "CoreDNS Field Manual"
description: "Corefile anatomy, the plugins that matter, Kubernetes service discovery, forwarding, and debugging a resolver with dig and the log plugin."
sidebar:
  label: "CoreDNS"
  order: 52
---

## About This Manual

This manual covers CoreDNS the way you meet it at a shell: writing and reading a Corefile,
the dozen plugins you actually use, how it serves cluster DNS inside Kubernetes, and how to
debug a resolver that will not answer correctly. It was written against **CoreDNS 1.14.7**,
the current stable release as of 9 December 2026, which is also the version EKS and RKE2 ship
for Kubernetes 1.37. Every command and Corefile example was checked against the official
plugin documentation and release notes on 9 December 2026. Sample output appears only where
it is deterministic; a resolver's exact log timing and query IDs vary run to run.

Placeholders sit in angle brackets. Example names use `example.test` and `example.org`.
Example addresses use the documentation ranges `192.0.2.0/24` and `100.64.0.0/10` (shared
address space commonly used for a private overlay). The shell prompt `$` is not part of a
command.

## CoreDNS in Five Minutes

CoreDNS is a DNS server written in Go. It does almost nothing on its own: every feature
(answering from a file, forwarding, caching, logging, serving Kubernetes records) is a
plugin. You pick plugins in a configuration file called the Corefile, and CoreDNS chains them
together for each query.

| Part | What It Is |
| --- | --- |
| Binary | `/coredns` in the official image. One static binary; the image has no shell and no `kill`. |
| Corefile | The configuration file. Default path is `./Corefile`; set another with `-conf`. |
| Server block | A group of plugins that serves one or more zones on one port. |
| Zone | The name suffix a server block answers for. `.` means every name. |
| Plugin | One feature in the chain: `hosts`, `forward`, `cache`, `kubernetes`, `log`, and so on. |
| Plugin chain | The ordered list of plugins a query passes through. The order is fixed when the binary is compiled, not by the order you write in the Corefile. |

### How a Query Flows

1. A packet arrives on a port. CoreDNS picks the server block for that port whose zone is the
   longest match for the query name.
2. The query enters that block's plugin chain at the top.
3. Each plugin either writes an answer and stops, or passes the query to the next plugin.
4. If the last plugin passes the query on and nothing answered, CoreDNS returns `SERVFAIL` and
   logs `no next plugin found`.

Plugins that only observe (`log`, `errors`, `prometheus`) always pass the query on. Plugins
that answer (`hosts`, `file`, `kubernetes`, `forward`) stop the chain unless told to fall
through for names they do not recognize.

### A First Corefile

```text
.:53 {                            # <1>
    bind 127.0.0.1 192.0.2.53     # <2>

    hosts /etc/coredns/hosts {    # <3>
        reload 5s
        no_reverse
        fallthrough
    }

    forward . 192.0.2.1           # <4>

    cache 300                     # <5>

    log                           # <6>
    errors
}
```

1. One server block: every zone (`.`) on port 53.
2. Listen only on loopback and one interface address, not on every address.
3. Answer from a file in `/etc/hosts` format, re-read it every 5 seconds, build no reverse
   (PTR) records, and pass unknown names on.
4. Send everything the hosts file did not answer to an upstream resolver.
5. Cache answers, with a maximum TTL of 300 seconds.
6. Log every query to stdout, and log errors.

### Ports and Listeners

A server block's key is `[scheme://]zone[:port]`. Without a port, the block uses the default
from the `-dns.port` flag (53). Several blocks can share a port as long as their zones differ;
CoreDNS routes each query to the most specific zone. Without `bind`, a block listens on every
address of the host for that port.

Read the listeners at the top of the log, the first thing to check after any change:

```console
$ docker logs <container> | head -3
.:53 on 192.0.2.53
.:53 on 127.0.0.1
CoreDNS-1.14.7
```

A missing listener line means a block did not bind.

### Plugins You Meet First

| Plugin | What It Does |
| --- | --- |
| `bind` | Restricts which addresses a block listens on. |
| `hosts` | Answers from an `/etc/hosts`-format file. |
| `file` | Answers from an RFC 1035 zone file, with a proper SOA and NXDOMAIN. |
| `kubernetes` | Answers service and pod names from the Kubernetes API, for cluster DNS. |
| `forward` | Proxies queries to upstream resolvers over UDP, TCP, or DNS over TLS. |
| `cache` | Caches answers and negative answers. |
| `log` | Logs one line per query. |
| `errors` | Logs errors that plugins return. |
| `reload` | Reloads the Corefile when its content changes. |
| `health` | HTTP liveness endpoint, default `:8080/health`. |
| `ready` | HTTP readiness endpoint, default `:8181/ready`. |
| `prometheus` | Metrics endpoint, default `:9153/metrics`. |
| `rewrite` | Changes the query, and optionally the answer, before other plugins see it. |
| `view` | Selects a server block by an expression, such as the client address. |

## Build a Small Test Setup

The examples below assume a resolver you can reach by address and port, and a client with
`dig`. Both are quick to stand up in a container if you do not already have one.

Build a client image with `dig` and `curl`:

```console
$ printf 'FROM alpine:3.20\nRUN apk add -q --no-cache bind-tools curl\n' > Dockerfile.dig
$ docker build -q -t dnslab-dig:local -f Dockerfile.dig .
```

Run a CoreDNS instance against a Corefile and a hosts file in the current directory:

```console
$ docker run -d --name dnslab -p 192.0.2.53:53:53/udp -p 192.0.2.53:53:53/tcp \
    -v "$PWD/Corefile:/etc/coredns/Corefile:ro" \
    -v "$PWD/hosts:/etc/coredns/hosts:ro" \
    coredns/coredns:1.14.7 -conf /etc/coredns/Corefile
```

Print the version of the pinned image:

```console
$ docker run --rm coredns/coredns:1.14.7 -version
```

List the plugins compiled into the image:

```console
$ docker run --rm coredns/coredns:1.14.7 -plugins
```

## Write a Corefile

A Corefile is a list of server blocks. Each block names the zones and port it serves, then
lists plugins with their arguments. Whitespace and line breaks are free; `#` starts a comment.

### Server Block Keys

```text
.:53 { ... }                              # every zone, port 53
example.test { ... }                      # one zone, default port
example.test:5353 { ... }                 # one zone, port 5353
example.test example.org:53 { ... }       # two zones share a block
tls://.:853 { ... }                       # DNS over TLS listener
```

Rules that bite:

- Two blocks on the same port must serve different zones; CoreDNS picks the longest matching
  zone for each query.
- A block listens on every address unless it has `bind`. Two blocks on the same port and zone
  with different `bind` addresses are allowed, which is how you split traffic by interface.
- The port in the key wins over `-dns.port`. Use the flag only when the Corefile leaves the
  port out.

### Plugin Lines

A plugin line is the plugin name, optional arguments, and an optional block of options in
braces:

```text
hosts /etc/coredns/hosts {
    reload 5s
    no_reverse
    fallthrough
}
```

The order you write plugins in the Corefile does not matter. CoreDNS runs them in the order
compiled into the binary; see [Plugin Order Is Compiled In](#plugin-order-is-compiled-in).

### Snippets and Environment Variables

A snippet is a named block in parentheses that you pull in with `import`. `{$VAR}` substitutes
an environment variable when CoreDNS reads the file:

```text
(common) {
    log
    errors
    cache 300
}

.:{$DNS_PORT} {
    bind {$BIND_IP}
    import common
    forward . 192.0.2.1
    prometheus :9153
}
```

### Check a Corefile Before You Ship It

CoreDNS 1.14.7 has no "validate only" flag. Start the file in a throwaway container and read
the first lines: a parse error names the file, the line, and the problem, and the process
exits 1.

```console
$ docker run --rm -v "$PWD:/etc/coredns:ro" coredns/coredns:1.14.7 \
    -conf /etc/coredns/Corefile.bad
plugin/forward: /etc/coredns/Corefile.bad:2 - Error during parsing: unknown policy 'sequentail'
```

### Command-Line Flags

| Flag | Meaning |
| --- | --- |
| `-conf <file>` | Corefile to load. Default `Corefile` in the working directory. |
| `-dns.port <port>` | Port for blocks that do not name one. Default 53. |
| `-pidfile <file>` | Write the process ID to a file. |
| `-plugins` | List the plugins compiled into this binary, then exit. |
| `-quiet` | Do not print the listener list and version at start. |
| `-version` | Print the version, then exit. |

## The Plugins That Matter

### bind: Choose Listen Addresses

```text
bind 127.0.0.1 192.0.2.53
bind lo eth0                 # interface names work too; lo also binds ::1
```

`bind` takes addresses or interface names. CoreDNS fails at start if an address is not on the
host, with `cannot assign requested address`, and exits. Under a restart policy that becomes a
crash loop until the address appears, which is exactly how a resolver bound to a VPN or mesh
address behaves at boot before that interface comes up.

### hosts: Answer From a Hosts File

```text
hosts [FILE [ZONES...]] {
    [INLINE]                 # e.g. 10.0.0.1 example.test
    ttl SECONDS              # default 3600
    no_reverse               # do not build PTR records
    reload DURATION          # default 5s; 0 disables
    fallthrough [ZONES...]
}
```

- Each line is `IP name [name...]`. Several lines for one name produce several records, in
  file order.
- `reload` checks the file's modification time and size on that interval and re-reads it if
  either changed.
- Without `fallthrough`, a name in the plugin's zones that is not in the file gets `SERVFAIL`,
  not `NXDOMAIN`, because a hosts file has no SOA to put in a denial.
- With `fallthrough`, the query goes to the next plugin, usually `forward`.

### file: Serve a Real Zone

```text
example.test:53 {
    file /etc/coredns/db.example.test {
        reload 2s            # default 1m; checks the SOA serial
    }
    errors
}
```

```text
$ORIGIN example.test.
$TTL 60
@       IN SOA ns.example.test. admin.example.test. 2026100901 3600 600 86400 30
@       IN NS  ns.example.test.
ns      IN A   192.0.2.10
app     IN A   192.0.2.10
grafana IN CNAME app
```

`file` gives you everything `hosts` cannot: CNAMEs, MX and SRV records, and a proper
`NXDOMAIN` with the zone's SOA, which clients cache for the SOA minimum.

:::caution
`file` reloads only when the SOA serial goes up. Edit a record without bumping the serial and
the server keeps serving the old data indefinitely. Use a date-based serial (`YYYYMMDDnn`) so
it always goes up.
:::

### kubernetes: Serve Cluster Service Records

```text
cluster.local in-addr.arpa ip6.arpa {
    pods insecure
    fallthrough in-addr.arpa ip6.arpa
    ttl 30
}
```

The `kubernetes` plugin talks to the Kubernetes API and answers names for Services and,
optionally, Pods, in the zones listed (`cluster.local` by default). It is the plugin that
turns CoreDNS into cluster DNS. See [Kubernetes Service Discovery](#kubernetes-service-discovery)
for the records it produces and how to debug it.

### forward: Send Queries Upstream

```text
forward . 1.1.1.1 8.8.8.8                       # plain UDP, falls back to TCP
forward . tls://1.1.1.1 tls://1.0.0.1 {
    tls_servername cloudflare-dns.com           # name to check on the server cert
    policy sequential                           # random (default), round_robin, sequential
    health_check 5s                             # probe interval for down upstreams
    max_fails 3                                 # failures before an upstream is "down"
    expire 10s                                  # close idle upstream connections
}
forward example.test 192.0.2.1:53               # only this zone, custom port
```

The first argument is the zone to forward (`.` for everything). Upstreams take `IP[:port]`,
`tls://IP[:port]`, or a file in `resolv.conf` format. `forward` returns `SERVFAIL` when every
upstream is down.

### cache: Cache Answers

```text
cache [TTL] [ZONES...]
cache {
    success CAPACITY [TTL] [MINTTL]
    denial  CAPACITY [TTL] [MINTTL]
    prefetch AMOUNT [DURATION] [PERCENTAGE%]
    serve_stale [DURATION] [REFRESH_MODE]
}
```

:::caution
The bare number in `cache 300` is the **maximum TTL in seconds**, not the number of entries.
The default capacity is 9984 entries per cache (success and denial, separately).
:::

- Cached answers survive changes to the data behind them. A negative answer (`NXDOMAIN`)
  cached from upstream keeps being served even after you add the name to a hosts file; see
  [The Negative-Cache Trap](#the-negative-cache-trap).
- `serve_stale` keeps answering from expired entries when upstreams fail, useful for a site
  that loses its uplink.
- The cache sits before `hosts`, `file`, and `kubernetes` in the compiled plugin chain, so it
  caches their answers too.

### log and errors: See What Happens

```text
log                                       # one line per query
log . "{remote} {type} {name} {rcode}"    # custom format
errors                                    # log plugin errors
```

`log` is chatty: one line per query, every query. On a busy resolver it can produce gigabytes,
so pair it with a bounded log driver. `errors` logs only failures, such as
`plugin/hosts: no next plugin found` or an upstream timeout.

### reload: Pick Up Corefile Changes

```text
reload [INTERVAL] [JITTER]   # default 30s, jitter 15s
```

`reload` hashes the Corefile on an interval and restarts the server in place when the hash
changes. A Corefile that fails to parse is rejected and the old configuration keeps serving.
Put `reload` in one block; it applies to the whole process.

### health and ready: Probe the Process

```text
health :8080 {
    lameduck 5s              # keep serving 5s after a stop signal
}
ready :8181
```

`/health` answers `200` while the process runs. `/ready` answers `200` once every plugin that
reports readiness has finished loading, and `503` before that; for the `kubernetes` plugin,
that means the initial API sync has completed. Use `/health` for restart decisions and
`/ready` for load balancing or a Kubernetes readiness probe.

```console
$ curl -s -w ' %{http_code}\n' http://<server>:8080/health
```

### prometheus: Export Metrics

```text
prometheus :9153
```

```console
$ curl -s http://<server>:9153/metrics | grep -E '^coredns_(dns_requests_total|cache_hits_total|hosts_entries)'
```

| Metric | Watch It For |
| --- | --- |
| `coredns_dns_requests_total` | Query rate by type and protocol. |
| `coredns_dns_responses_total` | Response codes; a rise in `SERVFAIL` or `NXDOMAIN` is the first sign of trouble. |
| `coredns_cache_hits_total`, `coredns_cache_misses_total` | Cache effectiveness. |
| `coredns_forward_requests_total` | Load on upstreams. |
| `coredns_hosts_entries` | Records loaded from hosts files. Zero means the file was empty or unreadable. |
| `coredns_reload_failed_total` | Corefile reloads that failed and left the old configuration running. |
| `coredns_build_info` | Running version and revision. |

### rewrite: Change the Question

```text
rewrite name exact old.example.test new.example.test
rewrite name suffix .old.example.test. .new.example.test. answer auto
rewrite name regex (.*)\.internal\.example\.test\.$ {1}.example.test. answer auto
```

`answer auto` rewrites the name in the reply back to what the client asked, so the client
accepts it. Without it, a client sees an answer for a name it never asked about and may
discard it.

### view: Select a Block by Client

```text
example.test:53 {
    view internal {
        expr incidr(client_ip(), '192.0.2.0/24')
    }
    file /etc/coredns/db.example.test
}

example.test:53 {
    forward . 192.0.2.1
}
```

Blocks with the same zone and port are tried in order; a block whose `view` expression is
false is skipped. A block without a view catches everyone else. This is split-horizon DNS
inside one process.

### template, chaos, whoami, loop

| Plugin | Use |
| --- | --- |
| `template` | Synthesizes answers from a regular expression, or a fixed response code, for whole patterns of names. |
| `chaos` | Answers `CH TXT version.bind` and similar with text you give. |
| `whoami` | Answers with the client's address and port; a fast liveness test. |
| `loop` | Detects a forwarding loop back to this server at start and exits with an error instead of melting down. |

:::caution
`template` runs before `hosts`, `file`, and `kubernetes` in the compiled order. A catch-all
such as `template ANY ANY { rcode NXDOMAIN }` in the same block as `hosts` answers first and
hides every hosts record. Keep catch-all templates out of any block that also serves `hosts`,
`file`, or `kubernetes` records.
:::

## Kubernetes Service Discovery

Kubernetes has used CoreDNS as its cluster DNS add-on since 1.11, replacing kube-dns. A
`kubeadm`-built cluster, and most managed offerings, run CoreDNS as a Deployment in
`kube-system`, fronted by a Service (still commonly named `kube-dns` for backward
compatibility) that every pod's `/etc/resolv.conf` points at.

### The Default Corefile

The ConfigMap `coredns` in `kube-system` holds the Corefile. The shape `kubeadm` renders has
not changed in its essentials for several releases:

```text
.:53 {
    errors
    health {
       lameduck 5s
    }
    ready
    kubernetes cluster.local in-addr.arpa ip6.arpa {
       pods insecure
       fallthrough in-addr.arpa ip6.arpa
       ttl 30
    }
    prometheus :9153
    forward . /etc/resolv.conf {
       max_concurrent 1000
    }
    cache 30
    loop
    reload
    loadbalance
}
```

Read it on a live cluster:

```console
$ kubectl -n kube-system get configmap coredns -o yaml
```

### What Resolves to What

| Name Pattern | Resolves To |
| --- | --- |
| `<service>.<namespace>.svc.cluster.local` | The Service's ClusterIP (or round-robin across endpoints for a headless Service) |
| `<pod-ip-with-dashes>.<namespace>.pod.cluster.local` | A Pod's own IP, only with `pods insecure` or `pods verified` set |
| `_<port-name>._<protocol>.<service>.<namespace>.svc.cluster.local` | SRV records for a named Service port |
| `<statefulset-pod>.<service>.<namespace>.svc.cluster.local` | A specific Pod behind a headless Service backing a StatefulSet |

`cluster.local` is the default cluster domain; a cluster can be built with a different one, in
which case both the `kubernetes` plugin's zone and every pod's `/etc/resolv.conf` search list
must agree.

### Read a Pod's Resolver Configuration

```console
$ kubectl exec <pod> -n <namespace> -- cat /etc/resolv.conf
```

A normal pod shows a `nameserver` line pointing at the cluster DNS Service's ClusterIP, and a
`search` line listing the pod's own namespace, `svc.cluster.local`, and `cluster.local`, plus
`options ndots:5`. `ndots:5` is why an unqualified name with fewer than five dots tries every
search suffix before trying the name as given, which is the most common cause of a slow first
lookup for an external hostname from inside a pod.

### Test Resolution From Inside the Cluster

Run a disposable pod and resolve a Service name from it:

```console
$ kubectl run -it --rm dnsutils --image=busybox:1.36 --restart=Never -- \
    nslookup <service>.<namespace>.svc.cluster.local
```

For `dig`, run a pod from an image that carries it (the Alpine-plus-`bind-tools` image built in
[Build a Small Test Setup](#build-a-small-test-setup) works, pushed to a registry the cluster
can pull from, or built directly in-cluster with a build step your platform already has).

### Check the CoreDNS Deployment Itself

List the pods, by the label every distribution uses for compatibility with old kube-dns
tooling:

```console
$ kubectl -n kube-system get pods -l k8s-app=kube-dns
```

Read recent logs across every replica:

```console
$ kubectl -n kube-system logs -l k8s-app=kube-dns --tail=50
```

Force a restart after a ConfigMap change, rather than waiting for the kubelet's periodic
ConfigMap sync and the `reload` plugin's own interval to both land:

```console
$ kubectl -n kube-system rollout restart deployment coredns
```

### Scaling and NodeLocal DNSCache

The stock Deployment typically runs two replicas with pod anti-affinity, which is enough for
most clusters but becomes a bottleneck under very high query rates or when `kube-proxy`'s
conntrack table starts dropping UDP DNS packets under load. NodeLocal DNSCache adds a caching
resolver as a DaemonSet on every node, listening on a link-local address, so most queries
never leave the node and never touch `kube-proxy`'s iptables or IPVS rules at all. Consider it
when `coredns_dns_responses_total` shows a rising `SERVFAIL` share under load rather than
scaling the central Deployment further.

## Recipes

### Serve Private Names Without Leaking Misses

A Corefile that uses `fallthrough` and one catch-all forwarding block sends a miss on a private
zone upstream, which leaks the name you asked for and lets the upstream's `NXDOMAIN` reach the
client. Give the private zone its own block with no `fallthrough`, and keep forwarding only in
the catch-all block:

```text
internal.example.test:53 {
    bind 192.0.2.50
    hosts /etc/coredns/hosts {
        reload 5s
        no_reverse
    }
    log
    errors
}

.:53 {
    bind 192.0.2.50
    forward . 192.0.2.1
    cache 300
    errors
}
```

A miss on the private zone now returns `SERVFAIL` locally instead of leaking to the upstream.
If clients need a clean `NXDOMAIN`, serve the zone with `file` instead of `hosts`, since a
hosts file has no SOA to deny with.

### Split-Horizon by Listen Address

Give the same name different answers depending on which interface the query arrives on. Two
blocks share zone and port; `bind` separates them:

```text
.:53 {
    bind lo
    hosts {
        100.64.0.10 app.example.test
    }
}
.:53 {
    bind eth0
    hosts {
        192.0.2.10 app.example.test
    }
}
```

This is the pattern for a host on two networks: bind the private block to the overlay
interface and the public block to the LAN interface, so nothing on the LAN can reach the
private block.

### A Closed Network With No Upstream

On a network with no internet path, leave `forward` out entirely. Queries can never leak, and
a name that does not exist gets an answer immediately instead of a timeout:

```text
.:53 {
    bind 192.0.2.40
    hosts /etc/coredns/hosts internal.test {
        reload 5s
        no_reverse
        ttl 60
    }
    cache 300
    log
    errors
}
```

Expect `SERVFAIL`, not `NXDOMAIN`, for any miss inside or outside the zone, because there is
no SOA and no next plugin. Some client resolvers treat `SERVFAIL` as "try the next server," so
if clients list a second resolver they will ask it next. Use a `file` zone with a real SOA
when a definite `NXDOMAIN` matters.

### Run on a Non-53 Port

Port 53 is often already taken on a Linux host: `systemd-resolved` listens on
`127.0.0.53:53`, and a mesh VPN client commonly runs its own resolver on port 53 of its
interface address. Rather than fight them, run CoreDNS on another port and bind it to the
addresses you need:

```text
.:5353 {
    bind 127.0.0.1 <overlay-address>
    ...
}
```

:::caution
Port 5353 is the multicast DNS port. Avahi and other mDNS daemons bind `0.0.0.0:5353` without
`SO_REUSEPORT`, and CoreDNS then cannot bind any address on 5353 and crash-loops. Check
`sudo ss -ulpn | grep 5353` before picking the port.
:::

### Route One Zone From systemd-resolved

Route only a specific zone through a local CoreDNS, leaving everything else on the normal
upstream:

```ini
# /etc/systemd/resolved.conf.d/50-private-zone.conf
[Resolve]
DNS=127.0.0.1:5353
Domains=~<zone>
```

```console
$ sudo systemctl restart systemd-resolved
$ resolvectl query app.<zone>
```

The `~` makes the domain a routing domain only, not a search suffix.

### Forward Over DNS over TLS

```text
. {
    forward . tls://1.1.1.1 tls://1.0.0.1 {
        tls_servername cloudflare-dns.com
        health_check 5s
    }
    cache
    errors
}
```

`tls_servername` must match the certificate the upstream presents. A wrong name makes every
forward fail with a TLS error and every query `SERVFAIL`.

### Run It Under a Container, Pinned by Digest

```yaml
services:
  coredns:
    image: coredns/coredns:1.14.7
    restart: unless-stopped
    network_mode: host
    volumes:
      - ./Corefile:/etc/coredns/Corefile:ro
      - ./hosts:/etc/coredns/hosts:ro
    command: ["-conf", "/etc/coredns/Corefile"]
    logging:
      driver: json-file
      options:
        max-size: "1m"
        max-file: "3"
```

`network_mode: host` is deliberate when `bind` needs to see the host's real interfaces,
including a VPN or mesh interface, rather than a container-network address.

:::caution
Keep `max-size` and `max-file` whenever the block has `log`. Without them, the query log on a
busy resolver grows until the disk is full, and everything else on that host fails with it.
:::

A tag can be re-pushed; a digest cannot. Record the digest you tested and deploy that:

```console
$ docker image inspect coredns/coredns:1.14.7 --format '{{index .RepoDigests 0}}'
```

## Make a Change Take Effect

CoreDNS has four separate reload paths, with a cache sitting in front of all of them.

| You Changed | What Picks It Up | Catch |
| --- | --- | --- |
| A hosts file | `hosts` `reload` option (default 5s) | Only if the container sees the new file; see the single-file bind-mount trap below. |
| A zone file | `file` `reload` option (default 1m) | Only if the SOA serial went up. |
| The Corefile | `reload` plugin, or `SIGUSR1` | A bad Corefile is rejected; the old one keeps running. |
| Anything | Process or container restart | Drops the cache and briefly stops answering. |

### The Negative-Cache Trap

If anyone asked for a name before you added it, the `NXDOMAIN` from upstream is already in
the cache and keeps winning, counted down from the cache's max TTL. Clear it with a Corefile
reload or a restart:

```console
$ docker kill -s SIGUSR1 <container>
```

A cheaper permanent fix for a zone that changes often: cap denial TTL short in the cache
block, so a name you add shows up within seconds instead of minutes:

```text
cache {
    denial 9984 30
}
```

Clients cache too. A peer that asked during the gap holds its own copy of the denial for its
own negative TTL, and no server-side action clears that.

### The Single-File Bind-Mount Trap

A container runtime mounts a single file by inode. Tools that write a new file and rename it
over the old one (most config management, `sed -i`, most editors) create a new inode, and the
container keeps reading the old one. The `hosts` `reload` option never fires, because from
inside the container nothing changed.

Two fixes: mount the directory that holds the file instead of the file itself, or recreate the
container after every replace.

### Signals

| Signal | Effect in 1.14.7 |
| --- | --- |
| `SIGUSR1` | Reloads the Corefile and rebuilds every plugin, which empties the cache. Logs `SIGUSR1: Reloading`. |
| `SIGHUP` | No reload. Nothing is logged and the process keeps running. |
| `SIGTERM`, `SIGINT` | Shuts down, after the `health` lameduck period if one is set. |

The image has no shell and no `kill` binary, so send signals from outside the container:

```console
$ docker kill -s SIGUSR1 <container>
```

### A Corefile That Fails to Reload

With the `reload` plugin running, a broken Corefile is logged and ignored; the server keeps
answering from the last good configuration, and a metric counts the failure:

```console
$ curl -s http://<server>:9153/metrics | grep ^coredns_reload_failed_total
```

:::caution
The failure is silent to clients. The next container restart loads the broken file, and the
server does not start at all. Alert on `coredns_reload_failed_total` greater than zero.
:::

## Debugging With dig and log

`dig` sends one question to one server and prints the whole reply. It ignores your system
resolver configuration when you name a server with `@`, which is exactly what you want when
testing CoreDNS directly: you see what that server says, not what a cache in between
remembers.

### Ask a Specific Server

```console
$ dig @<server> -p <port> <name>
```

| Field | What It Tells You |
| --- | --- |
| `status` | The response code: `NOERROR`, `NXDOMAIN` (name does not exist), `SERVFAIL` (server could not answer), `REFUSED` (server will not answer for that zone). |
| `flags: aa` | Authoritative answer. The `hosts`, `file`, and `kubernetes` plugins set it. |
| `flags: ra` missing | The server does not advertise recursion. Harmless for CoreDNS with `hosts`; `dig` warns about it anyway. |
| TTL | Seconds a client may cache the record. A `cache <ttl>` setting caps this. |
| `SERVER` | Confirms which address and port answered. Check it when you suspect you hit the wrong listener. |

:::tip
`-p` is mandatory for a non-53 port. Without it, `dig` asks port 53 and, if nothing listens
there, prints `no servers could be reached` after its timeout.
:::

### Get Just the Answer

```console
$ dig +short @<server> -p <port> <name>
```

```console
$ dig +noall +answer @<server> -p <port> <name>
```

`+short` prints only the data, which suits scripts. `+noall +answer` keeps the full record
line with TTL and type.

### Check the Response Code and Who Denied It

```console
$ dig @<server> -p <port> <name> | grep -E 'status|SOA'
```

An `NXDOMAIN` carries the SOA of the zone that denied the name. If the SOA belongs to an
upstream zone rather than your own, the denial came from upstream, which usually means
`fallthrough` sent a miss further than you wanted.

### Other Record Types, TCP, and Reverse Lookups

```console
$ dig @<server> -p <port> <name> AAAA
$ dig @<server> -p <port> <name> ANY
$ dig +tcp @<server> -p <port> <name>
$ dig @<server> -p <port> -x 100.64.0.10
```

CoreDNS listens on both TCP and UDP for every DNS block. Test TCP when answers are large or a
firewall might allow only one protocol.

### Ask a Server Who It Is

`chaos` answers `version.bind` in the CH class; `whoami` echoes the client's address and port,
the fastest way to prove a listener is up and which source address it sees:

```console
$ dig +short @<server> CH TXT version.bind
$ dig +noall +answer @<server> -p <port> whoami.example.test
```

### Watch the Query Log

With `log` in the block, every query becomes one line on stdout:

```console
$ docker logs <container> | tail -2
[INFO] 192.0.2.30:43541 - 27004 "A IN app.example.test. udp 55 false 1232" NOERROR qr,aa,rd 90 0.000091417s
```

The fields are client address and port, query ID, the question (type, class, name, protocol,
size, DO bit, buffer size), then response code, response flags, response size, and duration.
Match the query ID to the `id:` that `dig` printed to pair a request with its log line.

### Read the Errors Plugin

```console
$ docker logs <container> 2>&1 | grep -E 'ERROR|plugin/'
[ERROR] plugin/errors: 2 app.example.test. A: plugin/hosts: no next plugin found
```

The number after `plugin/errors:` is the DNS response code (2 is `SERVFAIL`). The text after
the name says which plugin gave up and why.

## When It Breaks

### The Four-Command Triage

Run these first, in order. Each rules out one layer.

```console
$ docker ps -a --filter name=<container> --format '{{.Status}}'
```

```console
$ docker logs --tail 20 <container>
```

```console
$ dig +short @<server> -p <port> whoami.example.test
```

```console
$ dig @<server> -p <port> <name> | grep -E 'status|SOA|IN'
```

`whoami` needs the plugin in the block; on a server without it, any name you know is in the
zone does the same job.

### Symptom Table

| Symptom | Likely Cause |
| --- | --- |
| Container `Restarting`, log says `bind: address already in use` | Another process holds the port. On 5353, usually `avahi-daemon`. |
| Log says `bind: cannot assign requested address` | A `bind` address is not on the host yet, for example a VPN or mesh interface that is not up. |
| `dig` says `no servers could be reached` | Wrong port (forgot `-p`), wrong address, or a firewall. |
| `SERVFAIL` for a name that should exist | Hosts file unreadable or empty; or `hosts` without `fallthrough` and the name is missing. |
| `SERVFAIL` for every outside name, log says `no next plugin found` | No `forward` in the block, or the zone has no block that forwards. |
| `NXDOMAIN` with an upstream SOA for a private name | The name is missing from the file and `fallthrough` sent it upstream; or a cached denial. |
| A record you just added does not resolve | Negative cache, or a single-file bind mount that still points at the old inode. |
| A zone file edit does nothing | SOA serial not bumped. |
| Corefile edit does nothing | No `reload` plugin and no `SIGUSR1`; or the new file failed to parse (check the log). |
| Containers on the host cannot resolve private names | The container runtime's embedded DNS cannot reach a non-53 port. |
| Answers carry a lower TTL than the zone says | `cache <ttl>` caps it. |

### Address Already in Use

Read the end of the log:

```console
$ docker logs <container> | tail -2
ListenPacket: listen udp 127.0.0.1:5353: bind: address already in use
```

Find who holds the port:

```console
$ sudo ss -ulpn | grep 5353
UNCONN 0  0    0.0.0.0:5353  0.0.0.0:*  users:(("avahi-daemon",pid=9693,fd=12))
```

A listener on the wildcard address `0.0.0.0` claims the port on every address. CoreDNS sets
`SO_REUSEPORT` on its own sockets, so two CoreDNS processes can share a port, but a wildcard
listener that does not set it blocks every specific-address bind.

:::caution
Masking `avahi-daemon` breaks `.local` name discovery for printers and other mDNS devices on
that host. Usually fine on a server, rarely fine on a workstation.
:::

```console
$ sudo systemctl disable --now avahi-daemon.socket avahi-daemon.service
$ sudo systemctl mask avahi-daemon.socket avahi-daemon.service
```

### A Hosts File That Loads Zero Records

The official image runs as `nonroot`. A hosts file with mode `0600` owned by another user
cannot be read, and CoreDNS logs nothing about it: it starts, listens, and answers `SERVFAIL`
for every name.

```console
$ dig @<server> -p <port> <name> | grep status
;; ->>HEADER<<- opcode: QUERY, status: SERVFAIL, id: 14929
```

Keep zone and hosts files at `0644`. With `prometheus` enabled, `coredns_hosts_entries 0`
gives it away immediately.

### Names Resolve With dig but Not in the Browser

`dig @server` asks the server directly. Browsers and most applications ask the operating
system, which may route the domain somewhere else or hold a cached failure.

```console
$ resolvectl query <name>
$ resolvectl status | grep -A3 'DNS Domain'
```

On macOS:

```console
$ scutil --dns | grep -B2 -A4 '<zone>'
$ sudo dscacheutil -flushcache
$ sudo killall -HUP mDNSResponder
```

## Expert Topics

### Plugin Order Is Compiled In

CoreDNS runs plugins in the order listed in `plugin.cfg` when the binary was built, whatever
order the Corefile uses. `-plugins` prints them alphabetically, so it does not show the real
order. Two consequences that matter in practice:

- `cache` runs before `hosts`, `file`, and `kubernetes`. A cached answer, including a cached
  `NXDOMAIN`, wins over a record you just added.
- `template` runs before `hosts`, `file`, and `kubernetes`. A catch-all template hides every
  record those plugins would otherwise answer, in the same block.

### Two CoreDNS Processes, One Port

CoreDNS opens its listeners with `SO_REUSEPORT`. Two CoreDNS processes in one network
namespace can both bind the same port, and the kernel spreads packets between them. That is
how a reload swaps listeners without dropping packets, and it is also why a second, forgotten
CoreDNS process on a host does not fail loudly: it quietly takes a share of the queries. If
answers flip between two versions of a zone, look for a second process.

### Running as nonroot

The official image runs `/coredns` as user `nonroot:nonroot` and still binds ports below 1024
on the host network, through a file capability baked into the binary rather than through root.
This is also why file modes matter: every file you mount must be world-readable, or owned by
the container's user.

### Cache Semantics in Detail

| Setting | Effect |
| --- | --- |
| `cache` | Defaults: 9984 entries each for success and denial, max TTL 3600 s for success and 1800 s for denial. |
| `cache 300` | Caps both success and denial TTLs at 300 s. Clients see TTLs of at most 300. |
| `success 9984 3600 5` | Capacity, max TTL, min TTL for positive answers. |
| `denial 9984 30` | Cap negative answers at 30 s, so a name you add shows up within 30 s. |
| `prefetch 10` | Refresh popular entries before they expire. |
| `serve_stale 1h` | Answer from expired entries for up to an hour when upstreams fail. |

### Health Versus Ready Versus Lameduck

`health` reports that the process runs. `ready` reports that every plugin implementing
readiness has finished loading, for example that the `kubernetes` plugin has completed its
initial API sync. `lameduck` delays shutdown so a load balancer or a Kubernetes Service has
time to stop sending traffic. On a single-host resolver with nothing in front of it, only
`health` earns its place; behind a load balancer or inside Kubernetes, use all three.

### Forwarding Loops

If a host's resolver points back at CoreDNS, and CoreDNS forwards to that same resolver, every
query circles until it times out. The `loop` plugin sends a probe query at start and exits
with an error if the probe comes back, which is louder and safer than a melted resolver.

### Alert on These

| Condition | Why |
| --- | --- |
| `coredns_reload_failed_total > 0` | A broken Corefile is waiting for the next restart. |
| `coredns_hosts_entries == 0` | The hosts file is empty or unreadable. |
| `SERVFAIL` share of `coredns_dns_responses_total` rising | Upstream down, file missing, or plugin chain broken. |
| Container or pod restart count rising | Bind failures at start: port taken or address missing. |
| `/health` not `200` | Process wedged or gone. |

## Cheat Sheet

Read-only commands first. Commands that change a resolver are marked `!`.

| Command | Purpose |
| --- | --- |
| `docker run --rm coredns/coredns:1.14.7 -version` | Version and revision |
| `docker run --rm coredns/coredns:1.14.7 -plugins` | Plugins compiled into the image |
| `dig @<server> -p <port> <name>` | Full answer from one server |
| `dig +short @<server> -p <port> <name>` | Just the data |
| `dig +noall +answer @<server> -p <port> <name>` | Records with TTLs |
| `dig @<server> -p <port> <name> \| grep -E 'status\|SOA'` | Response code and who denied it |
| `dig +tcp @<server> -p <port> <name>` | Test the TCP listener |
| `dig @<server> -p <port> -x <ip>` | Reverse lookup |
| `dig +short @<server> CH TXT version.bind` | Server identity (`chaos`) |
| `docker logs --tail 30 <container>` | Listeners, queries, errors |
| `docker logs <container> 2>&1 \| grep ERROR` | Plugin errors only |
| `curl -s http://<server>:8080/health` | Liveness |
| `curl -s http://<server>:8181/ready` | Readiness |
| `curl -s http://<server>:9153/metrics \| grep ^coredns_` | Metrics |
| `sudo ss -ulpn \| grep <port>` | Who holds the port |
| `kubectl -n kube-system get configmap coredns -o yaml` | Live cluster Corefile |
| `kubectl -n kube-system get pods -l k8s-app=kube-dns` | Cluster DNS pod status |
| `kubectl -n kube-system logs -l k8s-app=kube-dns --tail=50` | Cluster DNS logs |
| `resolvectl query <name>` | Resolve through systemd-resolved |
| `scutil --dns` | macOS resolver configuration |
| `! docker kill -s SIGUSR1 <container>` | Reload the Corefile, empty the cache |
| `! docker restart <container>` | Re-read single-file mounts, empty the cache |
| `! sed -i 's/<old-serial>/<new-serial>/' <zone-file>` | Bump the SOA serial so `file` reloads |
| `! echo '<ip> <name>' >> <hosts-file>` | Add a hosts record in place |
| `! kubectl -n kube-system rollout restart deployment coredns` | Force-pick-up a ConfigMap change |
| `! sudo systemctl mask avahi-daemon.socket avahi-daemon.service` | Free UDP 5353 on a server |
