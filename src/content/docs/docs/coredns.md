---
title: "CoreDNS Field Manual"
description: "Corefile anatomy, the plugins that matter, Kubernetes service discovery, forwarding, and debugging a resolver with dig and the log plugin."
sidebar:
  label: "CoreDNS"
  order: 30
---

Download the [CoreDNS PDF](/field-manuals/coredns.pdf) for offline use, the [EPUB](/field-manuals/epub/coredns.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#coredns-field-manual).

## About This Manual

This manual covers CoreDNS the way you meet it at a shell: writing and reading a Corefile, the dozen plugins you use most, how it serves cluster DNS inside Kubernetes, and how to debug a resolver that does not answer correctly. It leaves out writing your own plugins, DNSSEC signing and the cloud DNS backends. Read [Name Resolution in the Networking Field Manual](/docs/networking/#name-resolution) first for resolver basics. You need Docker (or another container runtime) and `dig`, and a Kubernetes cluster for the cluster DNS sections.

Every command and Corefile example was checked against the official plugin documentation and release notes on 2026-12-12, and the standalone examples were run against the `coredns/coredns:1.15.0` image. The manual is written against **CoreDNS 1.15.0** (released 2026-10-21). Kubernetes clusters often run an older release: kubeadm for Kubernetes 1.37 deploys CoreDNS 1.14.6, and everything here applies to 1.14 unless marked. [Deploy CoreDNS](#deploy-coredns) pins the same 1.15.0 image in its Helm, manifest and Compose examples, and uses the official Helm chart at version 1.50.8. Sample output appears only where it is deterministic; log timing and query IDs change from run to run. Placeholders sit in angle brackets. Example names use `example.test` and `example.org`, and example addresses use the documentation ranges `192.0.2.0/24` and `198.51.100.0/24`. The `$` is the shell prompt; do not type it.

If you arrived with a problem, go straight to its section:

- A name does not resolve right now: [Failure Modes and Fixes](#failure-modes-and-fixes).
- Pods cannot resolve names: [Pods Cannot Resolve Service Names](#pods-cannot-resolve-service-names).
- A change you made does not show up: [Make a Change Take Effect](#make-a-change-take-effect).

## Purpose and Scope

Every name lookup needs a DNS server that answers it. For example, when an application connects to `app.example.test`, something must turn that name into an address such as `192.0.2.10`. CoreDNS is a DNS server written in Go that can answer from files, forward questions to other DNS servers (called upstream resolvers), cache answers, and serve service names out of the Kubernetes API. It is the default cluster DNS server in Kubernetes, so pods with the usual `ClusterFirst` DNS policy send their lookups to it. It is also a small, single-binary choice for split-horizon DNS (different answers for different clients) on a host or a closed network.

CoreDNS does almost nothing on its own: every feature (answering from a file, forwarding, caching, logging, serving Kubernetes records) is a plugin. You choose plugins in a configuration file called the Corefile, and CoreDNS chains them together for each query.

| Part | Purpose and Scope |
| --- | --- |
| Binary | `/coredns` in the official image. One static binary; the image is distroless, with no shell and no `kill`. |
| Corefile | The configuration file. Default path is `./Corefile`; set another with `-conf`. |
| Server block | A group of plugins that serves one or more zones on one port. |
| Zone | The name suffix a server block answers for. `.` means every name. |
| Plugin | One feature in the chain: `hosts`, `forward`, `cache`, `kubernetes`, `log`, and so on. |
| Plugin chain | The ordered list of plugins a query passes through. The order is fixed when the binary is compiled, not by the order you write in the Corefile. |

### Plugin Chain Query Processing

1. A packet arrives on a port. CoreDNS picks the server block for that port whose zone is the longest match for the query name.
2. The query enters that block's plugin chain at the top.
3. Each plugin either writes an answer and stops, or passes the query to the next plugin.
4. If the last plugin passes the query on and nothing answered, CoreDNS returns `SERVFAIL` (the "server failure" response code) and logs `no next plugin found`.

Plugins that only observe (`log`, `errors`, `prometheus`) always pass the query on. Plugins that answer (`hosts`, `file`, `kubernetes`, `forward`) stop the chain. The `fallthrough` option changes that: with it, a plugin passes on any name it does not recognize, so the next plugin can try. The figure follows one query through the [first Corefile](#a-first-corefile) below.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/coredns-light.svg" alt="One query through the first Corefile in this manual. The plugins run in the order compiled into the binary, not the order written in the Corefile. 1: a client asks for app.example.test on port 53. 2: the listener picks the server block whose zone best matches the name, here .:53, and hands the query to errors and log, which only observe. 3: they pass it to cache, which answers if it holds the name. 4: on a miss the query reaches hosts, which answers names listed in its file. 5: with fallthrough, any other name passes to forward. 6: forward sends it to the upstream resolver at 192.0.2.1. Any plugin that answers stops the chain and the reply goes back to the client. If forward reaches no upstream, the client gets SERVFAIL." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/coredns-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The query visits plugins in compiled order, so cache runs before hosts even though the Corefile lists it later. The first plugin that answers ends the chain; only names nothing else knows reach the upstream resolver.</figcaption>
</figure>

Three response codes appear throughout this manual. `NOERROR` means the server answered. `NXDOMAIN` means the name does not exist. `SERVFAIL` means the server could not produce an answer. Every answer also carries a TTL (time to live): the number of seconds a client or cache may keep it.

### A First Corefile

This example answers names from a local hosts file and sends every other question to one upstream resolver:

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
3. Answer from a file in `/etc/hosts` format, re-read it every 5 seconds, build no reverse (PTR) records, and pass unknown names on.
4. Send everything the hosts file did not answer to an upstream resolver.
5. Cache answers, with a maximum TTL of 300 seconds.
6. Log every query to stdout, and log errors.

### Ports and Listeners

A server block's key is `[scheme://]zone[:port]`. Without a port, the block uses the default from the `-dns.port` flag (53). Several blocks can share a port as long as their zones differ; CoreDNS routes each query to the most specific zone. Without `bind`, a block listens on every address of the host for that port.

At start, CoreDNS prints one line per listener, then its version. These lines are the first thing to check after any change. Read them from the container log:

```console
$ docker logs <container>
.:53 on 192.0.2.53
.:53 on 127.0.0.1
CoreDNS-1.15.0
linux/amd64, go1.27.3, a6fde3f
```

A line from the Go runtime about `GOMAXPROCS` may come first. A block without `bind` prints only its key, such as `.:53`. A missing listener line means a block did not bind.

### Plugins You Meet First

This table lists the plugins the rest of the manual uses. [The Plugins That Matter](#the-plugins-that-matter) gives the syntax and defaults of each.

| Plugin | What It Does |
| --- | --- |
| `bind` | Restricts which addresses a block listens on. |
| `hosts` | Answers from an `/etc/hosts`-format file. |
| `file` | Answers from an RFC 1035 zone file. The zone file has an SOA (start of authority) record, so the server can return a proper `NXDOMAIN`. |
| `kubernetes` | Answers service and pod names from the Kubernetes API, for cluster DNS. |
| `forward` | Proxies queries to upstream resolvers over UDP, TCP, DNS over TLS, DNS over HTTPS, or (since 1.15) DNS over QUIC. |
| `cache` | Caches answers and negative answers. |
| `log` | Logs one line per query. |
| `errors` | Logs errors that plugins return. |
| `reload` | Reloads the Corefile when its content changes. |
| `health` | HTTP liveness endpoint, default `:8080/health`. |
| `ready` | HTTP readiness endpoint, default `:8181/ready`. |
| `prometheus` | Metrics endpoint, default `localhost:9153/metrics`. |
| `rewrite` | Changes the query, and optionally the answer, before other plugins see it. |
| `view` | Selects a server block by an expression, such as the client address. |

## Build a Small Test Setup

The examples that follow assume a CoreDNS server you can reach by address and port, and a client with `dig`. Both run in containers, so you can build them on any host with Docker.

Make an empty working directory and save this lab Corefile in it as `Corefile`. The first block answers every query for `whoami.example.test` with the client's address, which proves the server is up. The second block answers from a hosts file and forwards everything else. Replace `192.0.2.1` with an upstream resolver you can reach:

```text
whoami.example.test:53 {
    whoami
}

.:53 {
    hosts /etc/coredns/hosts {
        reload 5s
        no_reverse
        fallthrough
    }
    forward . 192.0.2.1
    cache 300
    log
    errors
}
```

The lab Corefile has no `bind` line. Inside a container, CoreDNS sees only the container's own addresses, so a `bind` to a host address fails at start.

Save a hosts file next to it as `hosts`, with one record:

```text
192.0.2.10 app.example.test
```

Write a Dockerfile for a client image with `dig` and `curl`:

```console
$ printf 'FROM alpine:3.23\nRUN apk add -q --no-cache bind-tools curl\n' > Dockerfile.dig
```

Build the client image:

```console
$ docker build -q -t dnslab-dig:local -f Dockerfile.dig .
```

Run a CoreDNS instance with the current directory, which holds `Corefile` and `hosts`, mounted as `/etc/coredns`. Mount the directory, not the single files, so edits reach the container (see [The Single-File Bind-Mount Trap](#the-single-file-bind-mount-trap)). The `-p` options publish port 53 on `192.0.2.53`; use an address that exists on your host:

```console
$ docker run -d --name dnslab -p 192.0.2.53:53:53/udp -p 192.0.2.53:53:53/tcp -v "$PWD:/etc/coredns:ro" coredns/coredns:1.15.0 -conf /etc/coredns/Corefile
```

Print the version of the pinned image:

```console
$ docker run --rm coredns/coredns:1.15.0 -version
CoreDNS-1.15.0
linux/amd64, go1.27.3, a6fde3f
```

List the plugins compiled into the image:

```console
$ docker run --rm coredns/coredns:1.15.0 -plugins
```

Ask the lab server for the hosts record from the client image. Replace `192.0.2.53` with the address you published:

```console
$ docker run --rm dnslab-dig:local dig +short @192.0.2.53 app.example.test
```

It prints `192.0.2.10`, the address from the hosts file. If you see no address, read the container log with `docker logs dnslab` and go to [Failure Modes and Fixes](#failure-modes-and-fixes).

## Deploy CoreDNS

The test setup is for learning. This section shows three ways to run CoreDNS for real use: a Helm release and plain manifests on Kubernetes, and Docker Compose on a host. On Kubernetes, the cluster already runs a CoreDNS Deployment as its default cluster DNS. The Kubernetes examples add a second, separately managed CoreDNS for a job the built-in one does not do, such as a dedicated resolver for one internal zone. Use Compose for a CoreDNS on a host outside any cluster.

### On Kubernetes With Helm

Choose Helm when you want a CoreDNS release of your own that you track and upgrade separately from the cluster's built-in DNS, for example a resolver that serves `internal.example.test` to a specific set of namespaces. The project publishes the official chart, [`coredns/coredns` on Artifact Hub](https://artifacthub.io/packages/helm/coredns/coredns). The [Helm Field Manual](/docs/helm/) covers repositories, values and releases.

Add the chart repository:

```console
$ helm repo add coredns https://coredns.github.io/helm
```

Update it:

```console
$ helm repo update coredns
```

Save a `values.yaml` with only the settings you change. The chart's own appVersion (the CoreDNS release it installs by default) is 1.14.7, so pin `image.tag` to match the release this manual covers:

```yaml
# values.yaml
replicaCount: 2              # kube-system's CoreDNS already serves the cluster default; this is a second instance
image:
  tag: "1.15.0"               # chart 1.50.8 defaults to appVersion 1.14.7
service:
  name: coredns-internal
servers:
  - zones:
      - zone: internal.example.test.
    port: 53
    plugins:
      - name: errors
      - name: health
      - name: ready
      - name: forward
        parameters: . 192.0.2.1   # your real upstream resolver
      - name: cache
        parameters: 30
      - name: loop
      - name: reload
      - name: loadbalance
```

Install it into its own namespace, pinned to chart version 1.50.8:

```console
$ helm install coredns-internal coredns/coredns --version 1.50.8 --namespace coredns-internal --create-namespace -f values.yaml
```

Confirm the pods are running:

```console
$ kubectl -n coredns-internal get pods -l app.kubernetes.io/instance=coredns-internal
```

The chart names the Service from `service.name`, so it is `coredns-internal` in the `coredns-internal` namespace. Resolve a name in the zone from inside the cluster, the same way [Test Resolution From Inside the Cluster](#test-resolution-from-inside-the-cluster) does:

```console
$ kubectl run dig --rm -it --restart=Never --image=registry.k8s.io/e2e-test-images/jessie-dnsutils:1.3 -- dig @coredns-internal.coredns-internal.svc.cluster.local app.internal.example.test
```

### On Kubernetes With Manifests

Plain manifests suit a small, dedicated CoreDNS that you want to read top to bottom in one file, under your own GitOps pipeline (deploys driven from files in a Git repository) instead of a Helm release. Save this as `coredns-manifests.yaml`, with the same zone as the Helm example:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: coredns-internal
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: coredns-internal
  namespace: coredns-internal
data:
  Corefile: |
    internal.example.test:53 {
        errors
        health :8080
        ready :8181
        forward . 192.0.2.1
        cache 30
        loop
        reload
    }
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: coredns-internal
  namespace: coredns-internal
spec:
  replicas: 2
  selector:
    matchLabels:
      app: coredns-internal
  template:
    metadata:
      labels:
        app: coredns-internal
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 65532
        runAsGroup: 65532
      containers:
        - name: coredns
          image: coredns/coredns:1.15.0
          args: ["-conf", "/etc/coredns/Corefile"]
          ports:
            - containerPort: 53
              protocol: UDP
            - containerPort: 53
              protocol: TCP
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
          readinessProbe:
            httpGet:
              path: /ready
              port: 8181
          livenessProbe:
            httpGet:
              path: /health
              port: 8080
          volumeMounts:
            - name: config
              mountPath: /etc/coredns
              readOnly: true
      volumes:
        - name: config
          configMap:
            name: coredns-internal
---
apiVersion: v1
kind: Service
metadata:
  name: coredns-internal
  namespace: coredns-internal
spec:
  selector:
    app: coredns-internal
  ports:
    - name: dns-udp
      port: 53
      protocol: UDP
    - name: dns-tcp
      port: 53
      protocol: TCP
```

Apply it:

```console
$ kubectl apply -f coredns-manifests.yaml
```

Confirm the pods are running:

```console
$ kubectl -n coredns-internal get pods
```

### With Docker Compose

Use Compose for a host that is not part of a Kubernetes cluster, such as a split-horizon resolver on a gateway or a mesh node. Put the Corefile, and any hosts or zone files, in a `coredns` directory next to the Compose file, then save this as `compose.yaml`:

```yaml
services:
  coredns:
    image: coredns/coredns:1.15.0
    restart: unless-stopped
    network_mode: host
    volumes:
      - ./coredns:/etc/coredns:ro
    command: ["-conf", "/etc/coredns/Corefile"]
    healthcheck:
      test: ["CMD", "/coredns", "-version"]
      interval: 30s
      timeout: 3s
      retries: 3
    logging:
      driver: json-file
      options:
        max-size: "1m"
        max-file: "3"
```

The official image has no shell, so the healthcheck runs the binary's own `-version` flag as a process check: it confirms CoreDNS starts, not that it answers queries. The volume mounts the directory that holds `Corefile`, not the file itself; see [The Single-File Bind-Mount Trap](#the-single-file-bind-mount-trap). The `logging` block caps the log at three files of 1 MB each. Keep it whenever the Corefile has `log`: without it, the query log on a busy resolver grows until the disk is full, and everything else on that host fails with it.

Start the service:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Prove it answers. This query needs a `whoami.example.test` block like the one in the lab Corefile:

```console
$ dig +noall +additional @127.0.0.1 -p 53 whoami.example.test
```

`network_mode: host` lets CoreDNS see the host's real interfaces, which `bind` needs for a VPN or mesh address. Change it to published ports only if you do not need that.

This Compose file is a lab starting point, not a production design. For production traffic, run more than one instance behind health checks, and keep secrets such as TSIG keys (shared keys that sign zone transfers and updates) out of the image, as [the Secrets manual](/docs/secrets/) describes.

### Pin the Container Image by Digest

A tag such as `1.15.0` can be pushed again with different content; a digest (a hash of the image content) cannot. Print the digest of the image you tested:

```console
$ docker image inspect coredns/coredns:1.15.0 --format '{{index .RepoDigests 0}}'
```

Put the output, `coredns/coredns@sha256:<digest>`, in the Compose file's `image` line in place of the tag.

## Write a Corefile

With a server running, you can write your own configuration. A Corefile is a list of server blocks. Each block names the zones and port it serves, then lists plugins with their arguments. CoreDNS ignores extra spaces and blank lines, and `#` starts a comment.

### Server Block Keys

The key before the opening brace says which names and which port a block serves:

```text
.:53 { ... }                              # every zone, port 53
example.test { ... }                      # one zone, default port
example.test:5353 { ... }                 # one zone, port 5353
example.test example.org:53 { ... }       # two zones share a block
tls://.:853 { ... }                       # DNS over TLS listener
```

Three rules cause most surprises:

- Two blocks on the same port normally serve different zones; CoreDNS picks the longest matching zone for each query.
- A block listens on every address unless it has `bind`. Two blocks on the same port and zone are allowed only when different `bind` addresses or a `view` separate them. That is how you split traffic by interface or by client.
- The port in the key wins over `-dns.port`. Use the flag only when the Corefile leaves the port out.

### Plugin Lines

A plugin line is the plugin name, optional arguments, and an optional block of options in braces:

```text
hosts /etc/coredns/hosts {
    reload 5s
    no_reverse
    fallthrough
}
```

The order you write different plugins in the Corefile does not matter. CoreDNS runs them in the order compiled into the binary; see [Plugin Order Is Compiled In](#plugin-order-is-compiled-in). Order still matters inside one plugin's repeated lines: several `forward` lines in a block are evaluated in the order you write them, so put a more specific zone before a catch-all, and `rewrite` rules apply in the order written.

### Snippets and Environment Variables

When several blocks repeat the same plugins, write them once as a snippet. A snippet is a named block in parentheses that you pull in with `import`. `{$VAR}` substitutes an environment variable when CoreDNS reads the file. In this example, starting CoreDNS with `DNS_PORT=53` and `BIND_IP=192.0.2.53` gives a block on `192.0.2.53` port 53 with `log`, `errors` and `cache 300`:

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

### Check a Corefile Before You Use It

CoreDNS has no "validate only" flag. Start the file in a temporary container and read the first lines. A parse error names the plugin, the file, the line and the problem, and the process exits with status 1. For example, given a `Corefile.bad` whose third line misspells a `forward` policy:

```console
$ docker run --rm -v "$PWD:/etc/coredns:ro" coredns/coredns:1.15.0 -conf /etc/coredns/Corefile.bad
plugin/forward: /etc/coredns/Corefile.bad:3 - Error during parsing: unknown policy 'sequentail'
```

A file that parses starts normally and prints its listener lines. Stop that container with `Ctrl+C`.

### Command-Line Flags

The `coredns` binary takes few flags; most settings live in the Corefile:

| Flag | Meaning |
| --- | --- |
| `-conf <file>` | Corefile to load. Default `Corefile` in the working directory. |
| `-dns.port <port>`, `-p <port>` | Port for blocks that do not name one. Default 53. |
| `-log-format text\|json` | Log format for the whole process (1.15 and later). Default `text`. |
| `-pidfile <file>` | Write the process ID to a file. |
| `-plugins` | List the plugins compiled into this binary, then exit. |
| `-quiet` | Do not print the listener list and version at start. |
| `-version` | Print the version, then exit. |

## The Plugins That Matter

You now know how a Corefile is built. This section covers what goes inside the blocks. Each plugin below has its syntax, its defaults and the behavior that surprises people. Defaults come from each plugin's README for 1.15.0.

### `bind`: Choose Listen Addresses

By default a block listens on every address of the host. `bind` limits it to the addresses or interfaces you name:

```text
bind 127.0.0.1 192.0.2.53
bind lo eth0                 # interface names work too; lo also binds ::1
```

`bind` takes addresses or interface names. CoreDNS fails at start if an address is not on the host, with `cannot assign requested address`, and exits. Under a restart policy that becomes a crash loop until the address appears, which is how a resolver bound to a VPN or mesh address behaves at boot before that interface comes up.

### `hosts`: Answer From a Hosts File

`hosts` answers from a file in the same format as `/etc/hosts`. Use it for a short list of fixed names. The syntax and defaults:

```text
hosts [FILE [ZONES...]] {
    [INLINE]                 # e.g. 192.0.2.10 app.example.test
    ttl SECONDS              # default 3600
    no_reverse               # do not build PTR records
    reload DURATION          # default 5s; 0 disables
    fallthrough [ZONES...]
}
```

- Each line is `IP name [name...]`. Several lines for one name produce several records. The plugin serves only A, AAAA and PTR records.
- `reload` checks the file's modification time and size on that interval and re-reads it if either changed.
- Without `fallthrough`, a name in the plugin's zones that is not in the file gets `SERVFAIL`, not `NXDOMAIN`, because a hosts file has no SOA to put in a denial.
- With `fallthrough`, the query goes to the next plugin, usually `forward`.

### `file`: Serve a Real Zone

A zone file is the standard DNS file format (RFC 1035) that every authoritative DNS server reads. Use `file` when you need record types other than addresses, or a clean `NXDOMAIN` for names that do not exist. This block serves `example.test` from a zone file:

```text
example.test:53 {
    file /etc/coredns/db.example.test {
        reload 2s            # default 1m; checks the SOA serial
    }
    errors
}
```

The zone file it reads, `db.example.test`:

```text
$ORIGIN example.test.
$TTL 60
@       IN SOA ns.example.test. admin.example.test. 2026120901 3600 600 86400 30
@       IN NS  ns.example.test.
ns      IN A   192.0.2.10
app     IN A   192.0.2.10
grafana IN CNAME app
```

`file` gives you everything `hosts` cannot: CNAMEs, MX and SRV records, and a proper `NXDOMAIN` with the zone's SOA. Resolvers cache that negative answer for the lower of the SOA record's TTL and its MINIMUM field, and a resolver's own cache settings can shorten it further.

:::caution
`file` reloads only when the SOA serial goes up. Edit a record without bumping the serial and the server keeps serving the old data. Use a date-based serial (`YYYYMMDDnn`) so it always goes up. Since 1.15, the `reload_by_mtime` option reloads on the file's modification time instead.
:::

### `kubernetes`: Serve Cluster Service Records

This is the plugin that makes CoreDNS the DNS server of a Kubernetes cluster. The block below is the one kubeadm writes:

```text
kubernetes cluster.local in-addr.arpa ip6.arpa {
    pods insecure
    fallthrough in-addr.arpa ip6.arpa
    ttl 30
}
```

The `kubernetes` plugin watches the Kubernetes API and answers names for Services and, optionally, Pods, in the zones listed (`cluster.local` by default). Its default record TTL is 5 seconds; the `ttl` option changes it. See [Kubernetes Service Discovery](#kubernetes-service-discovery) for the records it produces and how to debug it.

### `forward`: Send Queries Upstream

`forward` sends queries that no earlier plugin answered to one or more upstream resolvers and returns their answer. Three common forms:

```text
forward . 1.1.1.1 8.8.8.8                       # plain DNS over UDP, TCP when needed
forward . tls://1.1.1.1 {
    tls_servername cloudflare-dns.com           # name to check on the server cert
    policy sequential                           # random (default), round_robin, sequential
    health_check 5s                             # probe interval (default 0.5s)
    max_fails 3                                 # failed checks before "down" (default 2)
    expire 10s                                  # close idle upstream connections (default 10s)
}
forward example.test 192.0.2.1:53               # only this zone, custom port
```

The first argument is the zone to forward (`.` for everything). Upstreams take `IP[:port]`, `tls://`, `https://`, `quic://` (1.15 and later), or a file in `resolv.conf` format. When every upstream is marked down, `forward` still sends each query to a random upstream, so clients see slow failures; the `failfast_all_unhealthy_upstreams` option returns `SERVFAIL` immediately instead.

### `cache`: Cache Answers

`cache` keeps answers in memory so repeated questions do not go to the upstream or the file again. It caches positive answers (success) and negative answers such as `NXDOMAIN` (denial) separately. The full syntax:

```text
cache [TTL] [ZONES...]
cache [TTL] [ZONES...] {
    success CAPACITY [TTL] [MINTTL]
    denial  CAPACITY [TTL] [MINTTL]
    prefetch AMOUNT [[DURATION] [PERCENTAGE%]]
    serve_stale [DURATION] [immediate|verify]
    servfail DURATION
    disable success|denial [ZONES...]
}
```

:::caution
The bare number in `cache 300` is the **maximum TTL in seconds**, not the number of entries. The default capacity is 9984 entries per cache (success and denial, separately).
:::

| Setting | Effect |
| --- | --- |
| `cache` | Defaults: 9984 entries each for success and denial, maximum TTL 3600 s for success and 1800 s for denial, minimum TTL 5 s. |
| `cache 300` | Caps both success and denial TTLs at 300 s. Clients see TTLs of at most 300. A record with a shorter TTL keeps its own TTL. |
| `success 9984 3600 5` | Capacity, maximum TTL and minimum TTL for positive answers. |
| `denial 9984 30` | Cap negative answers at 30 s, so a name you add shows up within 30 s. |
| `prefetch 10` | Refresh popular entries before they expire. |
| `serve_stale 1h` | Keep expired entries for up to an hour. In the default `immediate` mode, CoreDNS sends an eligible expired entry first and refreshes it afterward, even when upstreams are healthy. `serve_stale 1h verify` tries the upstream first and falls back to the stale entry only if that fails, which adds latency while it waits. |
| `servfail 0` | Stop caching `SERVFAIL`. Without this option, `SERVFAIL` is cached for 5 s. |
| `disable success cluster.local` | Do not cache positive answers for that zone. |

- Cached answers survive changes to the data behind them. A negative answer (`NXDOMAIN`) cached from upstream keeps being served even after you add the name to a hosts file; see [The Negative-Cache Trap](#the-negative-cache-trap).
- `serve_stale` returns expired entries with a TTL of 0 by default. RFC 8767 recommends 30 seconds; write `serve_stale 1h immediate 30s` to follow it.
- The cache sits before `hosts`, `file`, and `kubernetes` in the compiled plugin chain, so it caches their answers too.

### `log` and `errors`: Log Queries and Failures

These two plugins are how you see what the server does. `log` records every query; `errors` records only failures:

```text
log                                       # one line per query
log . "{remote} {type} {name} {rcode}"    # custom format
errors                                    # log plugin errors
```

`log` writes one line for every query. On a busy resolver that can reach gigabytes, so pair it with a log driver that limits size, such as the Compose `logging` block in [With Docker Compose](#with-docker-compose). `errors` logs only failures, such as `plugin/hosts: no next plugin found` or an upstream timeout. Since 1.15, starting CoreDNS with `-log-format=json` writes every log line, including the query log, as structured JSON for a log pipeline.

### `reload`: Pick Up Corefile Changes

Without `reload`, CoreDNS reads the Corefile only at start. With it, CoreDNS checks the file on an interval:

```text
reload [INTERVAL] [JITTER]   # default 30s, jitter 15s; minimum 2s and 1s
```

`reload` hashes the Corefile on an interval and restarts the server in place when the hash changes. A Corefile that fails to parse is rejected and the old configuration keeps serving. Put `reload` in one block; it applies to the whole process. It also detects changes to configuration files pulled in with `import`. It does not watch hosts files or zone files; those use the `reload` option of `hosts` and the SOA serial of `file`.

### `health` and `ready`: Probe the Process

These two plugins open small HTTP endpoints that a container runtime, load balancer or Kubernetes probe can check:

```text
health :8080 {
    lameduck 5s              # keep serving 5s after a stop signal
}
ready :8181
```

`/health` answers `200` while the process runs. `/ready` answers `200` once every plugin that reports readiness has finished loading, and `503` with the list of plugins that are not ready before that; for the `kubernetes` plugin, that means the initial API sync has completed. During the `lameduck` period `/health` still answers `200` and `/ready` stops answering OK, so a load balancer or a Kubernetes Service stops sending queries before the process exits. Use `/health` for restart decisions and `/ready` for load balancing or a Kubernetes readiness probe. On a single host with nothing in front of the resolver, `health` alone is enough.

Check the liveness endpoint and print the status code:

```console
$ curl -s -w ' %{http_code}\n' http://<server>:8080/health
OK 200
```

### `prometheus`: Export Metrics

`prometheus` publishes counters such as queries, response codes and cache hits on an HTTP endpoint that Prometheus scrapes:

```text
prometheus :9153
```

Without an address, the plugin listens on `localhost:9153` only; give it `:9153` to scrape from another host. Read the key metrics:

```console
$ curl -s http://<server>:9153/metrics | grep -E '^coredns_(dns_responses_total|cache_hits_total|hosts_entries)'
```

| Metric | Watch It For |
| --- | --- |
| `coredns_dns_requests_total` | Query rate by type and protocol. |
| `coredns_dns_responses_total` | Response codes; a rise in `SERVFAIL` or `NXDOMAIN` is the first sign of trouble. |
| `coredns_cache_hits_total`, `coredns_cache_misses_total` | Cache effectiveness. |
| `coredns_proxy_request_duration_seconds_count{proxy_name="forward"}` | Load on each upstream, by response code. It replaces the deprecated `coredns_forward_requests_total`. |
| `coredns_forward_healthcheck_broken_total` | Times every upstream was down at once. |
| `coredns_hosts_entries` | Records loaded from a hosts file and its inline entries. Zero, or no series at all, means nothing is loaded; it does not say why. |
| `coredns_reload_failed_total` | Corefile reloads that failed and left the old configuration running. |
| `coredns_build_info` | Running version and revision. |

The [Prometheus Field Manual](/docs/prometheus/) covers scraping and alert rules; [Monitor and Alert](#monitor-and-alert) lists the conditions worth paging on.

### `rewrite`: Change the Question

`rewrite` changes a query before the answering plugins see it. For example, it can answer `old.example.test` with the records of `new.example.test` during a rename. Three forms:

```text
rewrite name exact old.example.test new.example.test
rewrite name suffix .old.example.test. .new.example.test. answer auto
rewrite name regex (.*)\.internal\.example\.test\.$ {1}.example.test. answer auto
```

An `exact` name rewrite also rewrites the name in the reply back to what the client asked, automatically. The `suffix` and `regex` forms need `answer auto` for that, so the client accepts the reply; without it, a client sees an answer for a name it never asked about and may discard it. Check the answer section with `dig` after adding a rule.

### `view`: Select a Block by Client

`view` gives different clients different answers from one CoreDNS process. In this example, clients in `192.0.2.0/24` get the private zone file, and every other client is forwarded upstream:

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

Blocks with the same zone and port are tried in order; a block whose `view` expression is false is skipped. A block without a view answers every other client.

### Four Smaller Plugins

You meet these plugins less often, but each solves one specific job:

| Plugin | Use |
| --- | --- |
| `template` | Synthesizes answers from a regular expression, or a fixed response code, for whole patterns of names. |
| `chaos` | Answers `CH TXT version.bind` and similar queries with text you give. |
| `whoami` | Answers with the client's address and port in the additional section; a fast liveness test. |
| `loop` | Detects a forwarding loop back to this server at start and stops the server with an error, instead of sending queries in a circle until they time out. |

:::caution
`template` runs before `hosts`, `file`, and `kubernetes` in the compiled order. A catch-all such as `template ANY ANY { rcode NXDOMAIN }` in the same block as `hosts` answers first and hides every hosts record. Keep catch-all templates out of any block that also serves `hosts`, `file`, or `kubernetes` records.
:::

## Kubernetes Service Discovery

Inside a cluster, CoreDNS is what turns a Service name into an address. It is the default cluster DNS implementation: `kubeadm` and most managed offerings run it as a Deployment named `coredns` in `kube-system`, behind a Service still named `kube-dns` for backward compatibility. A pod with the default `ClusterFirst` DNS policy gets an `/etc/resolv.conf` that points at that Service. Other settings change that: the `Default` policy inherits the node's resolver, `None` takes its servers from the pod's `dnsConfig`, a host-network pod uses the node's resolver unless it sets `ClusterFirstWithHostNet`, and [NodeLocal DNSCache](https://kubernetes.io/docs/tasks/administer-cluster/nodelocaldns/) puts a cache on each node in the path. Read a pod's `dnsPolicy` and its `/etc/resolv.conf` to see the server it actually uses. The [Kubernetes Field Manual](/docs/kubernetes/) covers Services and the general triage order.

### The Default Corefile

The ConfigMap `coredns` in `kube-system` holds the Corefile. This is the shape `kubeadm` renders for Kubernetes 1.37:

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
    cache 30 {
       disable success cluster.local
       disable denial cluster.local
    }
    loop
    reload
    loadbalance
}
```

The `disable` lines keep the cache from holding cluster names, so a new Service resolves as soon as the `kubernetes` plugin sees it. `forward . /etc/resolv.conf` sends everything else to the node's own resolvers.

Read the live Corefile:

```console
$ kubectl -n kube-system get configmap coredns -o yaml
```

### Kubernetes Service and Pod DNS Name Patterns

| Name Pattern | Resolves To |
| --- | --- |
| `<service>.<namespace>.svc.cluster.local` | The Service's ClusterIP, or the ready pod addresses for a headless Service |
| `<pod-ip-with-dashes>.<namespace>.pod.cluster.local` | A Pod's own IP, only with `pods insecure` or `pods verified` set |
| `_<port-name>._<protocol>.<service>.<namespace>.svc.cluster.local` | SRV records for a named Service port |
| `<statefulset-pod>.<service>.<namespace>.svc.cluster.local` | A specific Pod behind a headless Service backing a StatefulSet |

`cluster.local` is the default cluster domain. A cluster built with a different one needs the `kubernetes` plugin's zone and every pod's search list to agree.

### Read a Pod's Resolver Configuration

Print the resolver configuration a pod sees:

```console
$ kubectl exec <pod> -n <namespace> -- cat /etc/resolv.conf
```

A normal pod shows a `nameserver` line with the `kube-dns` Service's ClusterIP, a `search` line listing the pod's namespace, `svc.cluster.local` and `cluster.local`, and `options ndots:5`. With `ndots:5`, a name with fewer than five dots is tried with every search suffix before it is tried as given, so `api.example.org` from a pod costs several failed lookups first. That is the most common cause of a slow first lookup for an external name. A trailing dot (`api.example.org.`) skips the search list; the [Networking Field Manual](/docs/networking/) explains the search and ndots rules.

### Test Resolution From Inside the Cluster

Run a disposable pod from the Kubernetes DNS test image, which carries `nslookup` and `dig`, and resolve a Service name:

```console
$ kubectl run dnstest -it --rm --restart=Never --image=registry.k8s.io/e2e-test-images/jessie-dnsutils:1.3 -- dig <service>.<namespace>.svc.cluster.local
```

### Check the CoreDNS Deployment Itself

List the pods by the label every distribution keeps for compatibility with kube-dns tooling:

```console
$ kubectl -n kube-system get pods -l k8s-app=kube-dns
```

Read recent logs across every replica:

```console
$ kubectl -n kube-system logs -l k8s-app=kube-dns --tail=50
```

Force a restart after a ConfigMap change, rather than waiting for the kubelet's periodic ConfigMap sync and the `reload` plugin's interval:

```console
$ kubectl -n kube-system rollout restart deployment coredns
```

### Scaling and NodeLocal DNSCache

The kubeadm Deployment runs two replicas that prefer different nodes. That is enough for most clusters. Under very high query rates, though, the nodes' connection tracking table (conntrack, where the Linux kernel records each network flow for NAT and firewall rules) can drop UDP DNS packets. That shows up as lookups that time out after several seconds. NodeLocal DNSCache, stable since Kubernetes 1.18, runs a caching CoreDNS as a DaemonSet on every node, listening on a link-local address such as `169.254.20.10`. Pods query their own node, cache misses go to the cluster CoreDNS over TCP, and the UDP conntrack entries are no longer created. Consider it when lookups time out under load, before you add more central replicas.

## Recipes

These are the configurations people build CoreDNS for outside Kubernetes: private names, split horizon and closed networks.

### Serve Private Names Without Leaking Misses

A Corefile that uses `fallthrough` and one catch-all forwarding block sends a miss on a private zone upstream, which leaks the name you asked for and lets the upstream's `NXDOMAIN` reach the client. Give the private zone its own block with no `fallthrough`, and keep forwarding only in the catch-all block:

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

A miss on the private zone now returns `SERVFAIL` locally instead of leaking to the upstream. If clients need a clean `NXDOMAIN`, serve the zone with `file` instead of `hosts`, since a hosts file has no SOA to deny with.

### Split-Horizon by Listen Address

Give the same name different answers depending on which interface the query arrives on. Two blocks share zone and port; `bind` separates them:

```text
.:53 {
    bind lo
    hosts {
        198.51.100.10 app.example.test
    }
}
.:53 {
    bind eth0
    hosts {
        192.0.2.10 app.example.test
    }
}
```

This is the pattern for a host on two networks: bind the private block to the overlay interface (a VPN or mesh interface) and the public block to the LAN interface. Binding chooses where each block listens; it is not access control. Linux treats an address as belonging to the host, not to one interface, so a LAN client that sends a query to the overlay address can still reach the private block. If LAN clients must not reach it, add a firewall rule that drops DNS traffic from the LAN to the overlay address, and test the rule with `dig` from a LAN client.

### A Closed Network With No Upstream

On a network with no internet path, leave `forward` out entirely. Queries can never leak, and a name that does not exist gets an answer immediately instead of a timeout:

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

Expect `SERVFAIL`, not `NXDOMAIN`, for any miss inside or outside the zone, because there is no SOA and no next plugin. Some client resolvers treat `SERVFAIL` as "try the next server," so if clients list a second resolver they ask it next. Use a `file` zone with a real SOA when a definite `NXDOMAIN` matters.

### Run on a Non-53 Port

Port 53 is often already taken on a Linux host: `systemd-resolved` listens on `127.0.0.53:53`, and a mesh VPN client commonly runs its own resolver on port 53 of its interface address. Instead of stopping those services, run CoreDNS on another port and bind it to the addresses you need:

```text
.:5353 {
    bind 127.0.0.1 <overlay-address>
    ...
}
```

:::caution
Port 5353 is the multicast DNS port. Avahi and other mDNS daemons bind `0.0.0.0:5353` without `SO_REUSEPORT`, and CoreDNS then cannot bind any address on 5353 and crash-loops. Check `sudo ss -ulpn | grep 5353` before picking the port.
:::

### Route One Zone From `systemd-resolved`

With CoreDNS on a non-53 port, the host's own lookups do not reach it yet. `systemd-resolved` can send only one zone to the local CoreDNS and leave everything else on the normal upstream. Write a drop-in file:

```ini
# /etc/systemd/resolved.conf.d/50-private-zone.conf
[Resolve]
DNS=127.0.0.1:5353
Domains=~<zone>
```

The `~` makes the domain a routing domain only, not a search suffix. Restart the resolver to load the drop-in:

```console
$ sudo systemctl restart systemd-resolved
```

Resolve a name in the zone through `systemd-resolved` to confirm the route:

```console
$ resolvectl query app.<zone>
```

### Forward Over DNS over TLS

DNS over TLS encrypts the queries between CoreDNS and the upstream, so nothing on the path can read or change them. This block forwards every query to a public resolver over TLS on port 853:

```text
. {
    forward . tls://1.1.1.1 {
        tls_servername cloudflare-dns.com
        health_check 5s
    }
    cache
    errors
}
```

`tls_servername` must match the certificate the upstream presents. A wrong name makes every forward fail with a TLS error and every query `SERVFAIL`.

## Make a Change Take Effect

When CoreDNS seems to ignore a change, the cause is usually which reload path applies. There are four, and the cache sits in front of all of them.

| You Changed | What Picks It Up | Catch |
| --- | --- | --- |
| A hosts file | `hosts` `reload` option (default 5s) | Only if the container sees the new file; see [The Single-File Bind-Mount Trap](#the-single-file-bind-mount-trap). |
| A zone file | `file` `reload` option (default 1m) | Only if the SOA serial went up, unless `reload_by_mtime` is set. |
| The Corefile | `reload` plugin, or `SIGUSR1` | A bad Corefile is rejected; the old one keeps running. |
| Anything | Process or container restart | Drops the cache and briefly stops answering. |

### The Negative-Cache Trap

If anyone asked for a name before you added it, the `NXDOMAIN` from upstream is already in the cache. CoreDNS keeps serving that cached denial until its TTL runs out. A Corefile reload rebuilds every plugin and empties the cache. Send the reload signal:

```console
$ docker kill -s SIGUSR1 <container>
```

For a zone that changes often, cap the denial TTL in the cache block so a name you add shows up within seconds:

```text
cache {
    denial 9984 30
}
```

Clients cache too. A client that asked during the gap holds its own copy of the denial for its own negative TTL, and nothing on the server clears that.

### The Single-File Bind-Mount Trap

A container runtime mounts a single file by inode. Tools that write a new file and rename it over the old one (most configuration management, `sed -i`, most editors) create a new inode, and the container keeps reading the old one. The `hosts` `reload` option never fires, because from inside the container nothing changed.

Mount the directory that holds the file instead of the file itself, or recreate the container after every replace. To check, compare the file inside the container with the file on the host; if they differ, the mount points at the old inode.

### Signals

A signal is a message the operating system delivers to a running process. CoreDNS reacts to these:

| Signal | Effect |
| --- | --- |
| `SIGUSR1` | Reloads the Corefile and rebuilds every plugin, which empties the cache. Logs `SIGUSR1: Reloading`. |
| `SIGHUP` | No reload. Nothing is logged and the process keeps running. |
| `SIGTERM`, `SIGINT` | Shuts down, after the `health` lameduck period if one is set. |

The image has no shell and no `kill` binary, so send signals from outside the container with `docker kill -s <signal>`.

### A Corefile That Fails to Reload

With the `reload` plugin running, a broken Corefile is logged and ignored; the server keeps answering from the last good configuration. A Corefile that does not parse logs `Corefile parse failed`. A Corefile that parses but fails to start logs `Corefile changed but reload failed` and increments a counter. Read the counter:

```console
$ curl -s http://<server>:9153/metrics | grep ^coredns_reload_failed_total
```

The counter only grows until the process restarts. A nonzero value does not prove the current file is bad, because a later good edit does not reset it, and zero does not rule out a parse failure, because parse failures are not counted. Read the log as well.

:::caution
The failure is silent to clients. The next container restart loads the broken file, and the server does not start at all. Alert on reload errors in the log and on an increase in the counter, such as `increase(coredns_reload_failed_total[5m]) > 0`. Validate a candidate Corefile before you replace the live one, and confirm the intended records answer after each reload.
:::

## Debugging With `dig` and `log`

Once CoreDNS is running and configured, `dig` is how you check what it answers. `dig` sends one question to one server and prints the whole reply. When you name a server with `@`, it ignores your system resolver configuration. That is what you want when testing CoreDNS directly: you see what that server says, not what a cache in between remembers.

### Ask a Specific Server

Send one query to one server and port:

```console
$ dig @<server> -p <port> <name>
```

These fields in the reply tell you what happened:

| Field | What It Tells You |
| --- | --- |
| `status` | The response code: `NOERROR`, `NXDOMAIN` (name does not exist), `SERVFAIL` (server could not answer), `REFUSED` (server will not answer for that zone). |
| `flags: aa` | Authoritative answer. The `hosts`, `file`, and `kubernetes` plugins set it. |
| `flags: ra` missing | The server does not advertise recursion. Harmless for CoreDNS serving `hosts`; `dig` warns about it anyway. |
| TTL | Seconds a client may cache the record. A `cache <ttl>` setting caps it. |
| `SERVER` | Which address and port answered. Check it when you suspect you hit the wrong listener. |

:::tip
`-p` is mandatory for a non-53 port. Without it, `dig` asks port 53 and, if nothing listens there, prints `no servers could be reached` after its timeout.
:::

### Get Only the Answer

Print only the record data, for scripts:

```console
$ dig +short @<server> -p <port> <name>
```

Print the full answer records, with TTL and type:

```console
$ dig +noall +answer @<server> -p <port> <name>
```

### Check the Response Code and Who Denied It

Print only the status line and any SOA record in the reply:

```console
$ dig @<server> -p <port> <name> | grep -E 'status|SOA'
```

An `NXDOMAIN` carries the SOA of the zone that denied the name. If the SOA belongs to an upstream zone rather than your own, the denial came from upstream, which usually means `fallthrough` sent a miss further than you wanted.

### Other Record Types, TCP, and Reverse Lookups

Ask for IPv6 records:

```console
$ dig @<server> -p <port> <name> AAAA
```

Ask over TCP instead of UDP:

```console
$ dig +tcp @<server> -p <port> <name>
```

Ask for the reverse (PTR) record of an address:

```console
$ dig @<server> -p <port> -x 198.51.100.10
```

CoreDNS listens on both TCP and UDP for every DNS block. Test TCP when answers are large or when a firewall might allow only one protocol.

### Ask a Server Who It Is

`whoami` returns the client's address and port in the additional section. It is the fastest way to prove a listener is up and to see which source address it sees. `+short` and `+answer` print nothing for it, so ask for the additional section:

```console
$ dig +noall +additional @<server> -p <port> whoami.example.test
whoami.example.test.	0	IN	A	192.0.2.30
_udp.whoami.example.test. 0	IN	SRV	0 0 43541 .
```

`chaos` answers `version.bind` in the CH (Chaos) class. By convention, DNS servers use this class to report their own identity, such as their version. Ask for it from the block that serves `.` or `bind`:

```console
$ dig +short @<server> -p <port> CH TXT version.bind
```

### Watch the Query Log

With `log` in the block, every query becomes one line on stdout. Read the last one:

```console
$ docker logs <container> | tail -1
[INFO] 192.0.2.30:43541 - 27004 "A IN app.example.test. udp 45 false 4096" NOERROR qr,aa,rd 66 0.000091417s
```

The fields are client address and port, query ID, the question (type, class, name, protocol, size, DO bit, buffer size), then response code, response flags, response size and duration. Match the query ID to the `id:` that `dig` printed to pair a request with its log line.

### Read the Errors Plugin

Print only the error lines from the container log:

```console
$ docker logs <container> 2>&1 | grep -E 'ERROR|plugin/'
[ERROR] plugin/errors: 2 app.example.test. A: plugin/hosts: no next plugin found
```

The number after `plugin/errors:` is the DNS response code (2 is `SERVFAIL`). The text after the name says which plugin gave up and why.

## Internals That Explain Odd Behavior

When CoreDNS does something that looks like a bug, one of these four implementation details usually explains it.

### Plugin Order Is Compiled In

CoreDNS runs plugins in the order listed in `plugin.cfg` when the binary was built, whatever order the Corefile uses. That covers the order between different plugins; repeated `forward` lines and `rewrite` rules still run in the order you write them. `-plugins` prints them alphabetically, so it does not show the real order. Two consequences matter in practice:

- `cache` runs before `hosts`, `file`, and `kubernetes`. A cached answer, including a cached `NXDOMAIN`, is served instead of a record you just added.
- `template` runs before `hosts`, `file`, and `kubernetes`. A catch-all template hides every record those plugins would otherwise answer, in the same block.

### Two CoreDNS Processes, One Port

CoreDNS opens its listeners with `SO_REUSEPORT`, a socket option that lets several processes bind the same address and port. Two CoreDNS processes in one network namespace can both bind the same port, and the kernel spreads packets between them. That is how a reload swaps listeners without dropping packets. It is also why a second, forgotten CoreDNS process on a host does not fail at start: it takes a share of the queries without any error. If answers change between two versions of a zone from one query to the next, look for a second process with `sudo ss -ulpn | grep ':53 '`.

### Running as the `nonroot` User

The official image is built on a distroless base (an image with no shell or package manager) and runs `/coredns` as UID and GID 65532 (`nonroot`). It still binds port 53, which normally needs root, because the binary carries the `cap_net_bind_service` file capability. This is also why file modes matter: every file you mount must be readable by that user.

### Forwarding Loops

If a host's resolver points back at CoreDNS, and CoreDNS forwards to that same resolver, every query circles until it times out. The `loop` plugin sends a probe query at start and stops the server with an error if the probe comes back. In Kubernetes this shows as CoreDNS pods in `CrashLoopBackOff` with a `Loop ... detected` log line, usually because the node's `/etc/resolv.conf` points at a local stub resolver such as `127.0.0.53`. Point the kubelet's `resolvConf` at the real upstream file (for systemd-resolved, `/run/systemd/resolve/resolv.conf`); [CoreDNS Pods Crash With a Loop Detected](#coredns-pods-crash-with-a-loop-detected) gives the steps.

## Monitor and Alert

A resolver fails quietly: clients retry, applications time out, and nothing points at DNS. Alert on these conditions with the metrics from the [prometheus plugin](#prometheus-export-metrics):

| Condition | Why |
| --- | --- |
| `increase(coredns_reload_failed_total[5m]) > 0` | A changed Corefile failed to load; the old configuration still serves, and the next restart may fail. Pair it with an alert on `Corefile parse failed` in the log. |
| `coredns_hosts_entries == 0` | No hosts entries are loaded. Check the file, its mount and its permissions. |
| `SERVFAIL` share of `coredns_dns_responses_total` rising | Upstream down, file missing, or plugin chain broken. |
| `coredns_forward_healthcheck_broken_total` increasing | Every upstream was down at once. |
| Container or pod restart count rising | Bind failures at start: port taken or address missing. |
| `/health` not `200` | Process hung or stopped. |

## Failure Modes and Fixes

When a name does not resolve, work from the process outward: is CoreDNS running, did it start cleanly, does it answer at all, and what does it answer for the failing name. Each of these four checks rules out one layer.

Check that the container is running:

```console
$ docker ps -a --filter name=<container> --format '{{.Status}}'
```

Read what it logged at start and since:

```console
$ docker logs --tail 20 <container>
```

Check that the listener answers at all:

```console
$ dig +noall +additional @<server> -p <port> whoami.example.test
```

`whoami` needs a block with the `whoami` plugin, as in the lab Corefile. On a server without it, ask for any name you know is in the zone.

Ask about the failing name and read the status and SOA lines:

```console
$ dig @<server> -p <port> <name> | grep -E 'status|SOA|IN'
```

Find the symptom in this table, then read the section it points to:

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| Container `Restarting`, log says `bind: address already in use` | Another process holds the port. On 5353, usually `avahi-daemon`. | [Container Restarts With Address Already in Use](#container-restarts-with-address-already-in-use) |
| Log says `bind: cannot assign requested address` | A `bind` address is not on the host yet, for example a VPN or mesh interface that is not up. | [Container Restarts With Cannot Assign Requested Address](#container-restarts-with-cannot-assign-requested-address) |
| `dig` says `no servers could be reached` | Wrong port (forgot `-p`), wrong address, or a firewall. | [`dig` Says No Servers Could Be Reached](#dig-says-no-servers-could-be-reached) |
| `SERVFAIL` for a name that should exist | Hosts file unreadable or empty; or `hosts` without `fallthrough` and the name is missing. | [Names From a Hosts File Return SERVFAIL](#names-from-a-hosts-file-return-servfail) |
| `SERVFAIL` for every outside name | No `forward` in the block (log says `no next plugin found`), or every upstream is unreachable. | [Every Outside Name Returns SERVFAIL](#every-outside-name-returns-servfail) |
| `NXDOMAIN` with an upstream SOA for a private name | The name is missing from the file and `fallthrough` sent it upstream; or a cached denial. | Add the name, and give the private zone its own block as in [Serve Private Names Without Leaking Misses](#serve-private-names-without-leaking-misses). |
| A record you just added does not resolve | A cached `NXDOMAIN`, or a single-file bind mount that still points at the old inode. | [The Negative-Cache Trap](#the-negative-cache-trap) and [The Single-File Bind-Mount Trap](#the-single-file-bind-mount-trap) |
| A zone file edit does nothing | The SOA serial did not go up. | Raise the serial, or set `reload_by_mtime`; see [`file`: Serve a Real Zone](#file-serve-a-real-zone). |
| Corefile edit does nothing | No `reload` plugin and no `SIGUSR1`; or the new file failed to parse. | Read the log, check `coredns_reload_failed_total`, then see [A Corefile That Fails to Reload](#a-corefile-that-fails-to-reload). |
| CoreDNS pods in `CrashLoopBackOff`, log says `Loop ... detected` | The node's resolver points back at CoreDNS. | [CoreDNS Pods Crash With a Loop Detected](#coredns-pods-crash-with-a-loop-detected) |
| Containers on the host cannot resolve private names | The containers do not use the host's resolver, and cannot reach a CoreDNS on a non-53 port. | [Containers on the Host Cannot Resolve Private Names](#containers-on-the-host-cannot-resolve-private-names) |
| Answers carry a lower TTL than the zone says | `cache <ttl>` caps the TTL. | Expected behavior. Raise the `cache` TTL if you need longer client caching. |

### Container Restarts With Address Already in Use

Another process already listens on the port, so CoreDNS cannot bind it and exits. The restart policy then starts it again in a loop. Read the end of the log:

```console
$ docker logs <container> | tail -2
ListenPacket: listen udp 127.0.0.1:5353: bind: address already in use
```

Find who holds the port:

```console
$ sudo ss -ulpn | grep 5353
UNCONN 0  0    0.0.0.0:5353  0.0.0.0:*  users:(("avahi-daemon",pid=9693,fd=12))
```

A listener on the wildcard address `0.0.0.0` claims the port on every address. CoreDNS sets `SO_REUSEPORT` on its own sockets, so two CoreDNS processes can share a port, but a wildcard listener that does not set it blocks every specific-address bind. Pick another port, or stop the other daemon.

:::caution
Disabling `avahi-daemon` breaks `.local` name discovery for printers and other mDNS (multicast DNS) devices on that host. A server rarely needs it; a workstation often does.
:::

Stop Avahi and keep it from starting at boot:

```console
$ sudo systemctl disable --now avahi-daemon.socket avahi-daemon.service
```

Mask it so another package cannot start it again:

```console
$ sudo systemctl mask avahi-daemon.socket avahi-daemon.service
```

### Container Restarts With Cannot Assign Requested Address

A `bind` line names an address that is not on the host. CoreDNS exits at start, and the restart policy starts it again in a loop. This happens at boot when CoreDNS starts before a VPN or mesh interface comes up, or when the address changed. Read the end of the log:

```console
$ docker logs --tail 5 <container>
```

List the addresses the host has now:

```console
$ ip -brief address
```

If the address appears once the interface is up, the restart policy starts CoreDNS on its own and no fix is needed beyond waiting. If the address is gone for good, change the `bind` line to an address the host has. The [Networking Field Manual](/docs/networking/) explains interfaces and addresses.

### `dig` Says No Servers Could Be Reached

`dig` got no reply at all, so the query never reached a listener or the reply never came back. In order of likelihood: the query went to the wrong port (no `-p` for a non-53 port), the wrong address, or a firewall dropped it. On the server, list the UDP listeners on the port:

```console
$ sudo ss -ulpn | grep ':<port> '
```

With host networking the process is `coredns`; with published container ports it is `docker-proxy`. If nothing listens on the address and port you asked, CoreDNS did not bind or the port is not published; read its log and check the `-p` options. If it listens, run the same `dig` on the server itself. An answer on the server and no answer from the client means a firewall between them; the [Networking Field Manual](/docs/networking/) covers firewalls.

### Names From a Hosts File Return SERVFAIL

The image runs as UID 65532. A hosts file with mode `0600` owned by another user cannot be read, and CoreDNS logs nothing about it: it starts, listens, and answers `SERVFAIL` for every name in the zone. Confirm the status:

```console
$ dig @<server> -p <port> <name> | grep status
;; ->>HEADER<<- opcode: QUERY, status: SERVFAIL, id: 14929
```

Keep zone and hosts files at `0644`. With `prometheus` enabled, a `coredns_hosts_entries` value of 0, or no series for that file, confirms that no entries are loaded, not why. The file can also be empty, mounted at another path, or unreachable because a parent directory blocks UID 65532. Compare the file the container sees with the file on the host, and check its owner, mode and each directory on its path, before you change permissions.

If other names in the file answer and only one name fails, that name is missing from the file and the `hosts` block has no `fallthrough`. Add the name to the file; the `reload` option picks it up within 5 seconds.

### Every Outside Name Returns SERVFAIL

Private names answer, but every internet name returns `SERVFAIL`. In order of likelihood: the block has no `forward`, every upstream is down or unreachable, or a DNS over TLS upstream fails its certificate check. Read the errors:

```console
$ docker logs <container> 2>&1 | grep -E 'ERROR|plugin/'
```

`no next plugin found` means no plugin answered: add `forward . <upstream>` to the block that serves `.`. An `i/o timeout` against an upstream address means CoreDNS cannot reach it. Ask the upstream directly from the CoreDNS host:

```console
$ dig @<upstream> example.org
```

If that fails too, the fault is the upstream or the path to it, not CoreDNS. A TLS or `x509` error means `tls_servername` does not match the upstream's certificate; see [Forward Over DNS over TLS](#forward-over-dns-over-tls). To stop clients waiting on a dead upstream, add the `failfast_all_unhealthy_upstreams` option described in [`forward`: Send Queries Upstream](#forward-send-queries-upstream).

### Pods Cannot Resolve Service Names

Pods get `no such host` or time out for cluster names. In order of likelihood: the CoreDNS pods are not running or not ready, the `kube-dns` Service has no endpoints, or a NetworkPolicy blocks port 53. Check the CoreDNS pods first, as in [Check the CoreDNS Deployment Itself](#check-the-coredns-deployment-itself). If they are in `CrashLoopBackOff` with a loop message, go to [CoreDNS Pods Crash With a Loop Detected](#coredns-pods-crash-with-a-loop-detected).

Check that the `kube-dns` Service has endpoints:

```console
$ kubectl -n kube-system get endpointslice -l kubernetes.io/service-name=kube-dns
```

If the `ENDPOINTS` column shows `<unset>`, the Service selects no CoreDNS pods: check that the pods exist and carry the `k8s-app=kube-dns` label. The column also lists pods that are not ready, so an address there does not prove a pod can answer. Compare it with the `READY` column of the pod check, and read the logs of any pod that is not ready. If ready endpoints exist, test from a pod as in [Test Resolution From Inside the Cluster](#test-resolution-from-inside-the-cluster). If the test pod resolves but pods in some namespaces do not, an egress NetworkPolicy there may block port 53; the [Kubernetes Security Field Manual](/docs/kubernetes_security/#networkpolicy) shows the `allow-dns` policy. The [Kubernetes Field Manual](/docs/kubernetes/#names-do-not-resolve-inside-pods) has the wider DNS triage.

### CoreDNS Pods Crash With a Loop Detected

The CoreDNS pods restart in `CrashLoopBackOff`, and the log has a `Loop ... detected` line from the `loop` plugin. The cause is a forwarding loop: `forward . /etc/resolv.conf` sends queries to the node's resolver, and that resolver is a local stub such as `127.0.0.53` that sends them back. [Forwarding Loops](#forwarding-loops) explains the mechanism. Confirm the message:

```console
$ kubectl -n kube-system logs -l k8s-app=kube-dns --tail=20
```

On the node, check which file the kubelet gives to pods with the `Default` DNS policy, such as CoreDNS. On a kubeadm node, the kubelet configuration is in `/var/lib/kubelet/config.yaml`:

```console
$ sudo grep resolvConf /var/lib/kubelet/config.yaml
```

With systemd-resolved, the value must be `/run/systemd/resolve/resolv.conf`, the file that lists the real upstream servers. kubeadm sets this when it detects systemd-resolved; a node built another way may not. Correct the value, restart the kubelet with `sudo systemctl restart kubelet`, then restart CoreDNS:

```console
$ kubectl -n kube-system rollout restart deployment coredns
```

### External Names Are Slow From Pods

The first lookup of an external name from a pod takes longer than the same lookup from the node. The cause is `ndots:5`, which makes the pod try every search suffix first, as [Read a Pod's Resolver Configuration](#read-a-pods-resolver-configuration) explains. With `log` enabled, the CoreDNS log shows the extra queries: `NXDOMAIN` answers for the name with `<namespace>.svc.cluster.local` and the other suffixes added. Use fully qualified names with a trailing dot in application configuration, or lower `ndots` for the workload with `dnsConfig.options` in the pod spec.

### Containers on the Host Cannot Resolve Private Names

The host resolves a private name through CoreDNS, but containers on the same host get `NXDOMAIN` or a timeout. A container does not use the host's systemd-resolved routing. The container runtime gives it its own `/etc/resolv.conf`, and a `nameserver` line in that file holds an address only, with no port. Applications that use that resolver configuration therefore need a DNS listener on port 53, or a forwarder on port 53 that sends queries on to CoreDNS's custom port. An explicit client such as `dig -p` can still query the custom port directly. Print the resolver configuration a container gets:

```console
$ docker run --rm dnslab-dig:local cat /etc/resolv.conf
```

If the `nameserver` is not an address where CoreDNS listens on port 53, the container bypasses CoreDNS. Make CoreDNS listen on port 53 at an address the containers can reach, such as a host interface address, and point the containers at it with the `--dns <address>` option of `docker run`, or the `dns` key in the Docker daemon configuration for every container.

### Names Resolve With `dig` but Not in the Browser

`dig @server` asks the server directly. Browsers and most applications ask the operating system instead. The operating system may route the domain to a different server, or hold a cached failure. On Linux with systemd-resolved, resolve the name the way applications do:

```console
$ resolvectl query <name>
```

Show which link and server handle which domains:

```console
$ resolvectl status
```

On macOS, show the resolver configuration for the zone:

```console
$ scutil --dns | grep -B2 -A4 '<zone>'
```

Then flush the macOS directory service cache:

```console
$ sudo dscacheutil -flushcache
```

And restart the macOS resolver so it drops cached answers:

```console
$ sudo killall -HUP mDNSResponder
```

## Quick Reference

These are the commands from this manual that you come back to. Commands that only read state:

| Command | Purpose |
| --- | --- |
| `docker run --rm coredns/coredns:1.15.0 -version` | Version and revision |
| `docker run --rm coredns/coredns:1.15.0 -plugins` | Plugins compiled into the image |
| `dig @<server> -p <port> <name>` | Full answer from one server |
| `dig +short @<server> -p <port> <name>` | Only the data |
| `dig +noall +answer @<server> -p <port> <name>` | Records with TTLs |
| `dig @<server> -p <port> <name> \| grep -E 'status\|SOA'` | Response code and who denied it |
| `dig +tcp @<server> -p <port> <name>` | Test the TCP listener |
| `dig @<server> -p <port> -x <ip>` | Reverse lookup |
| `dig +noall +additional @<server> -p <port> whoami.example.test` | Prove the listener answers (`whoami`) |
| `dig +short @<server> -p <port> CH TXT version.bind` | Server identity (`chaos`) |
| `docker logs --tail 30 <container>` | Listeners, queries, errors |
| `docker logs <container> 2>&1 \| grep -E 'ERROR\|plugin/'` | Plugin errors only |
| `curl -s http://<server>:8080/health` | Liveness |
| `curl -s http://<server>:8181/ready` | Readiness |
| `curl -s http://<server>:9153/metrics \| grep ^coredns_` | Metrics |
| `sudo ss -ulpn \| grep <port>` | Who holds the port |
| `kubectl -n kube-system get configmap coredns -o yaml` | Live cluster Corefile |
| `kubectl -n kube-system get pods -l k8s-app=kube-dns` | Cluster DNS pod status |
| `kubectl -n kube-system get endpointslice -l kubernetes.io/service-name=kube-dns` | CoreDNS pod addresses behind `kube-dns` |
| `kubectl -n kube-system logs -l k8s-app=kube-dns --tail=50` | Cluster DNS logs |
| `resolvectl query <name>` | Resolve through systemd-resolved |
| `scutil --dns` | macOS resolver configuration |
| `docker image inspect coredns/coredns:1.15.0 --format '{{index .RepoDigests 0}}'` | Image digest to pin |
| `docker compose ps` | Compose container and health status |

Commands that change a resolver:

| Command | Purpose |
| --- | --- |
| `helm install coredns-internal coredns/coredns --version 1.50.8 -n coredns-internal --create-namespace -f values.yaml` | Deploy with the official Helm chart |
| `kubectl apply -f coredns-manifests.yaml` | Deploy with plain manifests |
| `docker compose up -d` | Deploy with Compose |
| `docker kill -s SIGUSR1 <container>` | Reload the Corefile, empty the cache |
| `docker restart <container>` | Re-read single-file mounts, empty the cache |
| `sed -i 's/<old-serial>/<new-serial>/' <zone-file>` | Bump the SOA serial so `file` reloads |
| `kubectl -n kube-system rollout restart deployment coredns` | Pick up a ConfigMap change now |
| `sudo systemctl mask avahi-daemon.socket avahi-daemon.service` | Free UDP 5353 on a server |

## Sources

- [CoreDNS releases](https://github.com/coredns/coredns/releases): 1.15.0 and 1.14.x release dates and change lists, including DNS over QUIC forwarding and JSON logging.
- [CoreDNS plugin documentation](https://coredns.io/plugins/): syntax and defaults for `hosts`, `file`, `kubernetes`, `forward`, `cache`, `log`, `reload`, `health`, `ready`, `prometheus`, `rewrite`, `view`, `whoami`, `chaos` and `loop`.
- [CoreDNS manual](https://coredns.io/manual/toc/): Corefile syntax, server blocks, snippets and environment substitution.
- [`plugin.cfg` at v1.15.0](https://github.com/coredns/coredns/blob/v1.15.0/plugin.cfg): the compiled plugin order.
- [CoreDNS Dockerfile at v1.15.0](https://github.com/coredns/coredns/blob/v1.15.0/Dockerfile): distroless base, UID 65532 and the bind capability.
- [`coredns/coredns` Helm chart](https://artifacthub.io/packages/helm/coredns/coredns): the official chart, its values and the default appVersion it installs.
- [kubeadm CoreDNS manifests for Kubernetes 1.37](https://github.com/kubernetes/kubernetes/blob/release-1.37/cmd/kubeadm/app/phases/addons/dns/manifests.go) and [kubeadm constants](https://github.com/kubernetes/kubernetes/blob/release-1.37/cmd/kubeadm/app/constants/constants.go): the default Corefile and the deployed CoreDNS version.
- [DNS for Services and Pods](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/): record names and pod resolver configuration.
- [Debugging DNS resolution](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/): in-cluster test pod and loop troubleshooting.
- [NodeLocal DNSCache](https://kubernetes.io/docs/tasks/administer-cluster/nodelocaldns/): feature status, link-local listener and conntrack motivation.
- [RFC 8767](https://www.rfc-editor.org/rfc/rfc8767): serving stale data and the recommended 30-second stale TTL.
- [RFC 2308, section 5](https://www.rfc-editor.org/rfc/rfc2308#section-5): a negative answer is cached for the lower of the SOA record's TTL and its MINIMUM field.
