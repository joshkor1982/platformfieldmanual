---
title: "How DNS Works Field Manual"
description: "Follow a name lookup from the application to the authoritative server and back, read what dig tells you, and find which part of the path failed when a name does not resolve."
sidebar:
  label: "How DNS Works"
  order: 25
---

Download the [How DNS Works PDF](/field-manuals/how_dns_works.pdf) for offline use, the [EPUB](/field-manuals/epub/how_dns_works.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#how-dns-works-field-manual).

:::tip[Fast answers]
- `dig <name>`: what your configured resolver answers, with the response code and how many seconds each record may still be cached.
- `dig @<server> <name>`: what one specific DNS server answers. Ask two servers and compare.
- `dig +trace <name>`: walks from the root servers down to the servers that own the name, without your resolver's cache. Shows where a delegation breaks.
- `resolvectl query <name>` on Linux with systemd-resolved (the local resolver service on many systemd distributions), `getent hosts <name>` on any Linux, `dscacheutil -q host -a name <name>` on macOS: what applications on this host get, including the hosts file.
- `kubectl exec -n <namespace> <pod> -- nslookup <name>`: what a pod gets. Needs a cluster, and `nslookup` in the container image.
- **Propagation is caching.** A change must first reach every authoritative server. Resolvers that cached the old answer keep using it for its remaining TTL (time to live), and application caches, open connections and serve-stale policies can stretch that further, so keep the old address serving for an overlap.
:::

## About This Manual

This quick guide explains what happens when a program looks up a name: the servers involved, the records they return, the caches between them, DNS inside Kubernetes, private and secure DNS, and the failures you meet most. Running a DNS server belongs to [the CoreDNS manual](/docs/coredns/), and the host resolver commands to [Name Resolution in the Networking manual](/docs/networking/#name-resolution) and [the Linux and systemd manual](/docs/linux_systemd/#check-addresses-ports-and-dns). You need a shell with `dig`, and Docker for the lab. If a name fails right now, go to [Failure Modes and Fixes](#failure-modes-and-fixes). To learn the path, read [DNS Lookup Path From Application to Server](#dns-lookup-path-from-application-to-server), then run [the lab](#deploy-a-dns-lab).

The protocol facts were checked against RFC 1034, 1035, 2308, 4033, 7858, 8484 and 8659, the IANA root servers page, and the Kubernetes v1.37 and CoreDNS documentation on 2026-12-13. The lab and the trace were run that day with **CoreDNS 1.15.0** (released 2026-10-21) and **dig 9.20.30** on Alpine 3.25.0.

## Background and Motivation

Almost every connection starts with a name lookup, so a DNS fault looks like many other faults: a timeout, "host not found", a slow first request, or traffic that goes to an old server. DNS is a short chain of questions and caches. When you know each link, two or three commands tell you which one failed.

## DNS Lookup Path From Application to Server

DNS (the Domain Name System) turns a name such as `www.example.org` into data a program needs, most often an IP address. No single server knows every name. Each part of the name belongs to a different set of servers, and a lookup asks them in turn, from the right end of the name to the left.

A browser opens `https://www.example.org/`. Here is the lookup:

1. **The application asks the operating system.** In this example, the browser uses the operating system's resolver library, for example `getaddrinfo()`. Some applications, including browsers configured for DNS over HTTPS, use their own resolver instead; [Encrypted DNS: DoT and DoH](#encrypted-dns-dot-and-doh) explains that path.
2. **The stub resolver checks local sources.** The library and any local resolver service form the **stub resolver**, a small client that cannot find names on its own. It checks the hosts file (`/etc/hosts`) and its cache. If either has the answer, the lookup ends here.
3. **The stub asks a recursive resolver.** It sends one question to the server in its configuration, such as the office DNS server or a cloud provider's resolver. A **recursive resolver** does the remaining work and returns a final answer.
4. **The recursive resolver asks a root server.** The root does not know `www.example.org`. It returns a **referral**: the servers for `org`, the top-level domain (TLD).
5. **It asks a TLD server, then the domain's servers.** A `.org` server refers it to the servers for `example.org`. Those servers are **authoritative**: they hold the real records. One answers: `www.example.org` is `192.0.2.10`, and you may keep this answer for 300 seconds.
6. **The answer returns and is cached at each level.** The recursive resolver caches the answer and the referrals; the stub and the browser may cache it too. Each cache keeps it until its **TTL** (time to live, in seconds) runs out.

The next lookup for `www.example.org` from any client of that resolver stops at step 3. A lookup for `mail.example.org` skips the root and `.org`, because the resolver already knows the `example.org` servers.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/how_dns_works-light.svg" alt="One DNS lookup for www.example.org. 1: the application asks the stub resolver on the same machine. 2: the stub resolver asks a recursive resolver. 3: the recursive resolver asks a root server, which refers it to the .org servers. 4: the .org servers refer it to the example.org name servers. 5: the authoritative server answers with the address and a TTL. The answer travels back the same way and is cached at the recursive resolver and the stub resolver until its TTL runs out." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/how_dns_works-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Only the recursive resolver walks the hierarchy. Root and .org servers answer with referrals, not addresses; the domain's own servers give the final answer, and caches keep it for its TTL.</figcaption>
</figure>

### See the Path With `dig +trace`

`dig +trace` makes `dig` walk the path itself, from the root down, following every referral. It uses your configured resolver mainly to get the list of root servers. The `+nodnssec` option hides signature records. Trace a real public name:

```console
$ dig +trace +nodnssec www.example.org
```

The output, trimmed. Server lists are shortened, and addresses appear as `<address>` because they change:

```text
.			511964	IN	NS	a.root-servers.net.
.			511964	IN	NS	m.root-servers.net.
;; Received 239 bytes from <address>#53(<address>) in 45 ms

org.			172800	IN	NS	v2n1.pir-ns.org.
;; Received 429 bytes from <address>#53(l.root-servers.net) in 58 ms

example.org.		3600	IN	NS	katelyn.ns.cloudflare.com.
;; Received 103 bytes from <address>#53(v2n1.pir-ns.org) in 30 ms

www.example.org.	300	IN	A	<address>
;; Received 76 bytes from <address>#53(katelyn.ns.cloudflare.com) in 28 ms
```

Read it in four blocks: your resolver listed the 13 root servers, `a` to `m`; a root server referred `dig` to the `.org` servers; a `.org` server referred it to the `example.org` servers; one of those answered. The second column is the TTL. If no root list appears, your configured resolver did not return one, as some VPN (virtual private network) and container resolvers do not; name one that does with `dig +trace @<resolver> <name>`. The `@<resolver>` applies only to that first root lookup, because `dig` sends every later query to the authoritative servers directly. If the root list appears but the trace then stalls, look at the server it was asking next and check that this host may send DNS traffic directly to the internet.

## Recursive and Authoritative Server Roles

The lookup used two kinds of server, and much confusion comes from mixing them up. A **recursive resolver** answers any question for its clients by asking other servers and caching what it learns. An **authoritative server** answers only for the zones it holds, from its own data. In `dig` output, the `aa` (authoritative answer) flag means the server answered from its own data, and `ra` (recursion available) means it offers recursion.

### Zones and Delegation

A **zone** is a part of the name tree managed by one set of authoritative servers, such as `example.org` and the names under it. Its top, `example.org` itself, is the **zone apex**. A **delegation** hands a subtree to other servers with NS (name server) records in the parent zone. To give `lab.example.org` to another team, the `example.org` owner adds:

```text
lab.example.org.      3600  IN  NS  ns1.lab.example.org.
```

Now the `example.org` servers answer questions about `app.lab.example.org` with a referral to `ns1.lab.example.org`. The root delegates `org` the same way, and `org` delegates `example.org`.

### Glue Records

Here the server's name sits inside the zone it serves: to reach `ns1.lab.example.org`, a resolver needs an address that lives in `lab.example.org`. The parent solves this with a **glue record**, a copy of the server's address kept next to the NS record:

```text
ns1.lab.example.org.  3600  IN  A   192.0.2.53
```

The parent returns the glue in the additional section of the referral. Missing or wrong glue makes the child zone unreachable, and lookups fail with `SERVFAIL`, the response code for "the resolver could not get an answer".

### The SOA Record

Every zone has one **SOA** (start of authority) record at its apex. It describes the zone, not a host:

```text
example.org. 3600 IN SOA ns1.example.org. hostmaster.example.org. 2026121301 3600 600 86400 300
```

| Field | Example | Meaning |
| --- | --- | --- |
| Primary server | `ns1.example.org.` | Where the zone is edited |
| Contact | `hostmaster.example.org.` | An email address; the first `.` stands for `@` |
| Serial | `2026121301` | Zone version. Secondary servers copy the zone when it goes up |
| Refresh, retry, expire | `3600 600 86400` | Seconds that control how secondary servers copy the zone |
| Minimum | `300` | Upper limit on how long resolvers cache "this name does not exist" |

The last field matters most in operations; [Negative Caching](#negative-caching) explains why.

## Record Types and When to Use Each

Each record has a name, a TTL, a type and data. These are the types you meet in platform work:

| Type | Holds | Use It For |
| --- | --- | --- |
| `A` | An IPv4 address | Pointing a name at a server |
| `AAAA` | An IPv6 address | The same for IPv6. Publish it only if the service answers on IPv6 |
| `CNAME` | Another name (an alias) | Pointing a name at a name someone else manages, such as a load balancer |
| `MX` | Priority and mail server name | Where other mail servers deliver mail for the domain |
| `TXT` | Free text | SPF (Sender Policy Framework, the servers allowed to send mail for the domain), and proof of domain control for certificate authorities and cloud services |
| `NS` | A name server name | Delegating a zone, and listing a zone's own servers |
| `SOA` | Zone settings | One per zone, at the apex |
| `SRV` | Priority, weight, port and target | Finding a service and its port, such as `_ldap._tcp.example.org`. Kubernetes publishes these for named Service ports |
| `PTR` | A name | Reverse lookups. `192.0.2.10` is looked up as `10.2.0.192.in-addr.arpa`, a zone the owner of the address block controls |
| `CAA` | Certificate authority names | Which certificate authorities may issue certificates for the domain |

A **CAA** (Certification Authority Authorization) record such as `example.org. IN CAA 0 issue "letsencrypt.org"` lets only that authority issue. Public certificate authorities must check CAA first, so a forgotten CAA record often explains a failed automated certificate request. The ACME (Automatic Certificate Management Environment) DNS-01 challenge, which proves control of a name with a TXT record at `_acme-challenge.<name>`, also depends on DNS. See [Using the DNS-01 Challenge](/docs/cert_manager/#using-the-dns-01-challenge), [ACME Domain Validation Challenges](/docs/caddy/#acme-domain-validation-challenges), and [the TLS Certificates manual](/docs/tls_certificates/) for the certificates themselves.

### The CNAME Rules

A CNAME says "this name is another name; ask about that one". Three rules follow:

- **A CNAME cannot sit beside other records at the same name** (RFC 1034). If `shop.example.org` is a CNAME, it cannot also have an A, MX or TXT record.
- **A CNAME cannot sit at the zone apex**, because the apex always has SOA and NS records. To point a bare domain at a provider's name, use your DNS provider's ALIAS record or CNAME flattening. These are provider features, not standard types: the provider resolves the target and publishes plain A and AAAA records.
- **MX and NS records must point at names with address records, not at a CNAME** (RFC 2181).

## Caching, TTLs and Propagation

Caching makes DNS fast and makes changes slow to appear. Each cache counts a record's TTL down and must ask again at zero. When people say a change is "propagating", nothing is being pushed to resolvers. The change must first reach the authoritative servers, which can take a zone reload or a transfer to secondary servers; resolvers that cached the old record keep it for its remaining TTL. Some resolvers also serve expired data while they cannot reach the authoritative servers (RFC 8767), and applications and open connections can hold an old address longer. `dig` shows the remaining seconds in the second column, and [the lab](#watch-a-cached-answer-count-down) shows it counting down.

### Negative Caching

Resolvers also cache "no". For a name that does not exist, the authoritative server returns `NXDOMAIN` (the response code for "no such name") with the zone's SOA record in the authority section. RFC 2308 says resolvers cache that answer for the smaller of the SOA record's TTL and its minimum field. The same applies to `NODATA`: the name exists, but has no record of the type asked for.

The trap: someone asks for `new.example.org` before you create it, and the SOA minimum is 3600. You add the record a minute later, and those resolvers keep answering "does not exist" for up to an hour. Where you add names often, keep the minimum short, such as 300 seconds. Keep the SOA record's own TTL no higher than its minimum too, because not every server applies the "smaller of the two" rule: CoreDNS 1.15.0 serves and caches the SOA with its own TTL even when the minimum is smaller. [The Negative-Cache Trap](/docs/coredns/#the-negative-cache-trap) shows how to clear a cached denial from CoreDNS.

### Plan a Migration With TTLs

When you move a service to a new address, the TTL decides how long clients keep using the old one:

1. At least one old TTL before the move, lower the TTL to 300 or 60 seconds, so every cache picks up the short value.
2. Make the change and confirm that every authoritative server serves it. Most clients move within the short TTL.
3. Keep the old address serving for a while, because application caches, open connections and some clients ignore TTLs.
4. When the new address is stable, raise the TTL again, for example to 3600. Short TTLs mean more queries and more waiting on lookups.

### Caches That Do Not Follow the TTL

Some caches keep records longer or shorter than the TTL:

- **Resolvers with limits.** Many cap TTLs. CoreDNS's `cache` plugin caps positive answers at 3600 seconds and negative answers at 1800 by default.
- **Application caches.** The Java runtime caches lookups for the time in its `networkaddress.cache.ttl` security property; `-1` means forever.
- **Open connections.** A program keeps using an existing connection, and connection pools can keep connections open for hours. DNS is asked again only for a new connection.
- **Hosts files.** An `/etc/hosts` entry wins over DNS on most systems and never expires.

## Check Records Before and After a Change

Most DNS work is a record change at a DNS provider, followed by the question "is it live yet?". The answer comes in three steps: ask the authoritative servers, which show what the zone now says; ask a resolver, which shows what clients get; and compare the two. These commands use `+short`, which prints only the record data. Drop it when you also want the status and the TTL.

Ask for one record type by name. A `CNAME` lookup shows whether a name is an alias, and for which name:

```console
$ dig +short CNAME www.example.org
```

Read a domain's TXT records, which hold mail sender policies and domain verification codes from cloud services:

```console
$ dig +short TXT example.org
```

Read the mail servers for a domain, with their priorities:

```console
$ dig +short MX example.org
```

Read the CAA records before you request a public certificate. No output means any certificate authority may issue:

```console
$ dig +short CAA example.org
```

Look up the name for an address, the reverse (PTR) record:

```console
$ dig +short -x 192.0.2.10
```

### Confirm Every Authoritative Server Has the Change

A zone has several authoritative servers, and a change reaches them one by one. Ask one of them directly for the record you changed. Its answer is the zone's current data, with no cache in between:

```console
$ dig +short A www.example.org @<authoritative-server>
```

Every zone change raises the SOA serial. Print the SOA record from each authoritative server. Each line shows the server, then its SOA record, where the serial is the number after the contact address. When every server prints the same serial, every server has the change:

```console
$ for ns in $(dig +short NS example.org); do echo "$ns $(dig +short SOA example.org @"$ns")"; done
```

Check a DNS-01 challenge record before you let a certificate client continue. The record lives at `_acme-challenge.` in front of the name the certificate covers:

```console
$ dig +short TXT _acme-challenge.www.example.org @<authoritative-server>
```

Then ask the resolver your clients use. If it still prints the old data, the second column of a full answer shows how many seconds its cached copy has left:

```console
$ dig +noall +answer A www.example.org @<resolver>
```

### Test a Resolver From a Script

A script that checks DNS must not hang for the default 5 seconds and 3 tries on a dead server. Give up after 2 seconds and one try:

```console
$ dig +short +timeout=2 +tries=1 @<resolver> www.example.org
```

When an answer does not fit in a UDP reply, the server marks it truncated and the client asks again over TCP on port 53. A firewall that allows only UDP breaks those large answers. Force the query over TCP to test that path:

```console
$ dig +tcp @<resolver> www.example.org
```

Container images often ship `nslookup` and not `dig`. Ask one server with `nslookup` by naming it after the query:

```console
$ nslookup www.example.org <resolver>
```

## DNS Inside Kubernetes

Pods use the same chain, with the cluster DNS server, usually CoreDNS, as their recursive resolver. Two settings make pods different: a list of search domains, and `ndots`, which decides when the list is used.

### Pod `resolv.conf` Fields and Defaults

The kubelet, the agent on each node, writes `/etc/resolv.conf` into each pod. With the default DNS policy, `ClusterFirst`, a pod in the `prod` namespace gets something like:

```text
nameserver 10.96.0.10
search prod.svc.cluster.local svc.cluster.local cluster.local
options ndots:5
```

`nameserver` is the address of the `kube-dns` Service in front of CoreDNS. `search` lists the **search domains**, suffixes the stub resolver tries adding to a name. `ndots:5` means a name with fewer than five dots is tried with each search domain first and only then as written. The default in glibc, the C library behind most Linux resolvers, is `ndots:1`.

A Service `web` in namespace `prod` has the full name `web.prod.svc.cluster.local`, and CoreDNS answers it from the Kubernetes API. A pod in `prod` can ask for `web`, because the first search domain completes it. A pod in another namespace asks for `web.prod`. [Kubernetes Service Discovery](/docs/coredns/#kubernetes-service-discovery) lists every cluster record, and the [Kubernetes manual](/docs/kubernetes/#names-do-not-resolve-inside-pods) has the in-cluster checks.

### Effect of `ndots:5` on Lookup Volume

`www.example.org` has two dots, fewer than five, so a pod in `prod` tries every search domain first. One lookup becomes four queries, and twice that when the pod asks for both A and AAAA records:

```text
www.example.org.prod.svc.cluster.local.   NXDOMAIN
www.example.org.svc.cluster.local.        NXDOMAIN
www.example.org.cluster.local.            NXDOMAIN
www.example.org.                          NOERROR
```

Search domains inherited from the node add more. The fixes, smallest first:

- **Write external names with a trailing dot**, such as `www.example.org.`, so the search list is skipped. Some HTTP and TLS libraries reject a trailing dot, so test your client.
- **Lower `ndots` for the workload** with `dnsConfig`. With `ndots:2`, `www.example.org` is tried as written first, and short names such as `web` still work:

```yaml
spec:
  dnsConfig:
    options:
      - name: ndots
        value: "2"
```

- **Run NodeLocal DNSCache**, a cache on every node. It answers the extra queries locally, which removes most of the delay and the connection tracking drops behind lookup timeouts. See [Scaling and NodeLocal DNSCache](/docs/coredns/#scaling-and-nodelocal-dnscache).

### Test Lookups From Inside the Cluster

Many application images have no DNS tools, so start a short-lived pod that has them. This pod runs `nslookup` for the cluster's own API Service, prints the result and deletes itself. An answer proves that pods reach the cluster DNS server and that it serves Service names:

```console
$ kubectl run dnstest --rm -it --restart=Never --image=busybox:1.37 -- nslookup kubernetes.default.svc.cluster.local
```

Look up an outside name from the same kind of pod. If the Service name works and this fails, the cluster DNS server cannot reach its upstream resolver:

```console
$ kubectl run dnstest --rm -it --restart=Never --image=busybox:1.37 -- nslookup www.example.org
```

## Private Names, Split DNS and Secure DNS

Internal networks often need different answers from the public internet, and protection for the answers. The linked CoreDNS sections show the configuration for each idea here.

### Private and Split DNS

A **private zone** holds names only internal clients can resolve, such as `db.internal.example.org`. **Split DNS** (split horizon) gives the same name different answers by client: `portal.example.org` is `10.0.0.20` on the office network and `192.0.2.20` for everyone else. It works only if every client asks the right server. A laptop on a VPN, or a container that bypasses the host resolver, gets the wrong view: a wrong address or `NXDOMAIN` for a name that works for others. See [Split-Horizon by Listen Address](/docs/coredns/#split-horizon-by-listen-address), [Serve Private Names Without Leaking Misses](/docs/coredns/#serve-private-names-without-leaking-misses) and [Route One Zone From `systemd-resolved`](/docs/coredns/#route-one-zone-from-systemd-resolved).

### DNSSEC: What It Proves and What It Does Not

DNSSEC (DNS Security Extensions, RFC 4033) adds signatures to records. The zone owner signs its records, and the parent zone publishes a fingerprint of the child's key, so a **validating resolver** can check a chain of signatures from the root down. If the check passes, it sets the `ad` (authenticated data) flag; if it fails, it returns `SERVFAIL`.

DNSSEC proves that an answer came from the zone owner unchanged, and it can prove that a name does not exist. It does not encrypt, so anyone on the path sees the names you ask for. It does not prove the data is correct: a wrong address is signed like a right one. It does not protect the hop from a validating resolver to a stub that does not validate. The common failure is a broken chain after a key change or a move to a new DNS provider: every validating resolver then returns `SERVFAIL` for the whole zone, as [SERVFAIL for a Name That Should Work](#servfail-for-a-name-that-should-work) shows.

### Encrypted DNS: DoT and DoH

Classic DNS is plain text over UDP or TCP port 53. **DNS over TLS** (DoT, RFC 7858) carries it inside TLS (Transport Layer Security) on port 853. **DNS over HTTPS** (DoH, RFC 8484) carries it inside HTTPS, normally on port 443. Both hide queries from the network between client and resolver, and authenticate the resolver with a certificate; neither hides them from the resolver. An application with its own DoH setting, such as some browsers, may skip the system resolver, so private names fail in that application only. See [Forward Over DNS over TLS](/docs/coredns/#forward-over-dns-over-tls) and [Names Resolve With `dig` but Not in the Browser](/docs/coredns/#names-resolve-with-dig-but-not-in-the-browser).

`dig` 9.20, the version this manual uses, speaks both. Query a resolver over DNS over TLS on port 853. Without `+tls-ca`, `dig` encrypts the query but does not check the server's certificate:

```console
$ dig +tls @<resolver> www.example.org
```

Query a resolver over DNS over HTTPS. `dig` sends the query to `https://<resolver>/dns-query` on port 443:

```console
$ dig +https @<resolver> www.example.org
```

## Deploy a DNS Lab

DNS servers are deployed with Helm, plain manifests or Docker Compose in [Deploy CoreDNS](/docs/coredns/#deploy-coredns). This guide has no software of its own, so this section builds a small lab instead, to show delegation, caching and negative answers on your machine:

| Container | Address | Role |
| --- | --- | --- |
| `dnsguide-parent` | `10.53.0.10` | Authoritative for `example.org`; delegates `lab.example.org` |
| `dnsguide-child` | `10.53.0.11` | Authoritative for `lab.example.org` |
| `dnsguide-resolver` | `10.53.0.12` | Caching forwarder that clients ask |

You need Docker and a free `10.53.0.0/24` network. Nothing touches a cluster, and only the image pulls reach the internet.

### Build the Lab

Make an empty working directory with subdirectories `parent`, `child` and `resolver`. Save this as `parent/Corefile`; it serves one zone file and logs each query:

```text
example.org:53 {
    file /etc/coredns/db.example.org
    log
    errors
}
```

Save the parent zone as `parent/db.example.org`. The `lab` NS record is the delegation, and the `ns1.lab` A record is its glue. The SOA's own TTL equals its minimum, 30 seconds:

```text
$ORIGIN example.org.
$TTL 60
@        30 IN SOA ns1.example.org. hostmaster.example.org. 2026121301 3600 600 86400 30
@           IN NS  ns1.example.org.
ns1         IN A   10.53.0.10
www         IN A   192.0.2.10
lab         IN NS  ns1.lab.example.org.
ns1.lab     IN A   10.53.0.11
```

Save `child/Corefile`:

```text
lab.example.org:53 {
    file /etc/coredns/db.lab.example.org
    log
    errors
}
```

Save the child zone as `child/db.lab.example.org`:

```text
$ORIGIN lab.example.org.
$TTL 60
@        30 IN SOA ns1.lab.example.org. hostmaster.example.org. 2026121301 3600 600 86400 30
@           IN NS  ns1.lab.example.org.
ns1         IN A   10.53.0.11
app         IN A   192.0.2.20
```

Save `resolver/Corefile`. It forwards every question to the parent and caches answers for at most 300 seconds:

```text
.:53 {
    forward . 10.53.0.10
    cache 300
    log
    errors
}
```

Write a Dockerfile for a client image with `dig`:

```console
$ printf 'FROM alpine:3.25.0\nRUN apk add -q --no-cache bind-tools\n' > Dockerfile.dig
```

Build it:

```console
$ docker build -q -t dnsguide-dig:local -f Dockerfile.dig .
```

Create the lab network:

```console
$ docker network create --subnet 10.53.0.0/24 dnsguide
```

Start the parent server:

```console
$ docker run -d --name dnsguide-parent --network dnsguide --ip 10.53.0.10 -v "$PWD/parent:/etc/coredns:ro" coredns/coredns:1.15.0 -conf /etc/coredns/Corefile
```

Start the child server:

```console
$ docker run -d --name dnsguide-child --network dnsguide --ip 10.53.0.11 -v "$PWD/child:/etc/coredns:ro" coredns/coredns:1.15.0 -conf /etc/coredns/Corefile
```

Start the resolver:

```console
$ docker run -d --name dnsguide-resolver --network dnsguide --ip 10.53.0.12 -v "$PWD/resolver:/etc/coredns:ro" coredns/coredns:1.15.0 -conf /etc/coredns/Corefile
```

Check that all three run. If one is missing, `docker logs <container>` names the zone file line it rejected:

```console
$ docker ps --filter name=dnsguide --format '{{.Names}}\t{{.Status}}'
```

### Follow a Delegation by Hand

Ask the parent about a name in the child zone, the way a recursive resolver walks the tree. The `+norec` option asks the server not to recurse:

```console
$ docker run --rm --network dnsguide dnsguide-dig:local dig +norec @10.53.0.10 app.lab.example.org
```

The output, trimmed:

```text
;; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 47131
;; flags: qr; QUERY: 1, ANSWER: 0, AUTHORITY: 1, ADDITIONAL: 2

;; AUTHORITY SECTION:
lab.example.org.	60	IN	NS	ns1.lab.example.org.

;; ADDITIONAL SECTION:
ns1.lab.example.org.	60	IN	A	10.53.0.11
```

That is a referral: no answer and no `aa` flag, the child's NS record in the authority section, and the glue in the additional section. Follow it to the child, which answers as the owner:

```console
$ docker run --rm --network dnsguide dnsguide-dig:local dig +noall +answer @10.53.0.11 app.lab.example.org
```

```text
app.lab.example.org.	60	IN	A	192.0.2.20
```

### Watch a Cached Answer Count Down

Ask the resolver, the way a client does:

```console
$ docker run --rm --network dnsguide dnsguide-dig:local dig +noall +answer @10.53.0.12 www.example.org
```

```text
www.example.org.	60	IN	A	192.0.2.10
```

Wait 15 seconds and run the same command again:

```text
www.example.org.	45	IN	A	192.0.2.10
```

The resolver answered from its cache, and the TTL shows how long its copy stays valid. The parent's log shows a single query from the resolver at `10.53.0.12`:

```console
$ docker logs dnsguide-parent 2>&1 | grep www
```

```text
[INFO] 10.53.0.12:41659 - 39745 "A IN www.example.org. udp 44 false 1232" NOERROR qr,aa,rd 104 0.00005325s
```

That cached copy is what propagation means. To watch a change move through it, edit the record, increase the zone's SOA serial, and wait for CoreDNS to reload the zone (its `file` plugin checks for a new serial once a minute by default). Query the parent directly to confirm it serves the new answer, then compare the resolver. Measure how long the resolver keeps the old answer from the TTL it shows, not from the moment you edited the file.

### See a Negative Answer and Its SOA

Ask the resolver for a name that does not exist:

```console
$ docker run --rm --network dnsguide dnsguide-dig:local dig @10.53.0.12 nosuch.example.org
```

The output, trimmed:

```text
;; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 56905

;; AUTHORITY SECTION:
example.org.		30	IN	SOA	ns1.example.org. hostmaster.example.org. 2026121301 3600 600 86400 30
```

The SOA names the zone that said no, `example.org`, and its TTL is how long the "no" is cached. Ask again 10 seconds later, printing only the authority section:

```console
$ docker run --rm --network dnsguide dnsguide-dig:local dig +noall +authority @10.53.0.12 nosuch.example.org
```

```text
example.org.		20	IN	SOA	ns1.example.org. hostmaster.example.org. 2026121301 3600 600 86400 30
```

If you added `nosuch` to the zone, increased the serial and the parent reloaded it, the resolver would keep answering `NXDOMAIN` from its cache until that TTL ran out.

### Remove the Lab

This deletes the three lab containers and their logs:

```console
$ docker rm -f dnsguide-parent dnsguide-child dnsguide-resolver
```

Remove the network:

```console
$ docker network rm dnsguide
```

Remove the client image:

```console
$ docker image rm dnsguide-dig:local
```

The lab teaches; it is not a production design. A production DNS service needs at least two servers per zone, monitoring and a change process, as [the CoreDNS manual](/docs/coredns/) describes.

## Failure Modes and Fixes

Find which link fails before you change anything: the application, the stub resolver, the recursive resolver or the authoritative servers. The `dig` status is the first clue. `NXDOMAIN` means a server says the name does not exist, `SERVFAIL` means the resolver could not get an answer, and a timeout means no server replied. [Split Name Resolution Into Two Tests](/docs/platform_triage/#split-name-resolution-into-two-tests) places these checks in a wider incident.

### Works by IP but Not by Name

`curl http://192.0.2.10/` works and `curl http://www.example.org/` fails with "could not resolve host". The network is fine; name resolution is not. Resolve the name the way applications do:

```console
$ getent hosts www.example.org
```

Ask the configured DNS server directly, without the host's cache and search list:

```console
$ dig @<resolver> www.example.org
```

If `dig` answers and `getent` fails, the fault is on the host; see the next section. If `dig` fails too, read its status and use the sections below. [Works by IP, Fails by Name](/docs/networking/#works-by-ip-fails-by-name) has the systemd-resolved checks.

### Works With `dig` but Not in the Application

`dig` talks straight to a DNS server. Applications use the system library, which also reads the hosts file, the search list and the name service switch (`/etc/nsswitch.conf`, the order of sources such as `files` and `dns`). Likely causes, in order: an old `/etc/hosts` entry; a search domain that changes a short name; an application cache, as in [Caches That Do Not Follow the TTL](#caches-that-do-not-follow-the-ttl); or the application runs in a container or uses its own DoH resolver.

Look for the name in the hosts file:

```console
$ grep -n 'www.example.org' /etc/hosts
```

Read the source order:

```console
$ grep '^hosts' /etc/nsswitch.conf
```

Read the nameservers, search list and options:

```console
$ cat /etc/resolv.conf
```

Fix or remove a stale hosts entry, use the full name with a trailing dot where the application allows, and restart an application that holds a cached answer. For a container, read the `resolv.conf` inside it, not the host's.

### Lookups Are Slow

The first request takes seconds and later ones are fast. Likely causes, in order: the first `nameserver` is unreachable, so each lookup waits for the glibc timeout (5 seconds by default) before trying the next; `ndots` and the search list add failed queries; or AAAA (IPv6) queries get no reply while A queries work. Time a lookup through the system library:

```console
$ time getent ahosts www.example.org
```

Query the resolver for the AAAA record. A fast A query and a slow AAAA query mean the two record types are handled differently somewhere on the path; that alone does not prove an IPv6 transport fault, because an AAAA query can travel over IPv4:

```console
$ dig AAAA @<resolver> www.example.org
```

Remove or repair the unreachable resolver, and reduce search list queries as in [Effect of `ndots:5` on Lookup Volume](#effect-of-ndots5-on-lookup-volume). To separate the record type from the transport, repeat the same query with `dig -4` and `dig -6` against a resolver reachable over both, and check DNS filtering and resolver logs. For AAAA timeouts, fix the firewall or device that drops them; as a stopgap on glibc hosts, `options single-request-reopen` in `resolv.conf` sends the A and AAAA queries one after the other.

### SERVFAIL for a Name That Should Work

The resolver tried and could not answer. Likely causes, in order: its upstream or the path to it is down; the delegation is broken, with parent NS or glue records that point at servers that do not answer for the zone; or DNSSEC validation failed. The `+cd` (checking disabled) option makes a validating resolver return the answer even if signatures fail:

```console
$ dig +cd @<resolver> www.example.org
```

If `+cd` returns an answer and a normal query returns `SERVFAIL`, DNSSEC validation failed. Newer `dig` versions also print an `EDE` line (Extended DNS Error, RFC 8914), such as `EDE: 9 (DNSKEY Missing)`. Before you blame the zone, compare another trusted validating resolver, read the resolver's logs, and check the failing resolver's clock and trust anchors, because a wrong clock or trust anchor fails validation locally. When those checks point at the zone's data, ask the zone operator to fix the signatures or the parent's fingerprint record. If `+cd` fails too, follow the delegation without a cache:

```console
$ dig +trace www.example.org
```

The trace stops at the broken step. A referral normally has no `aa` flag, so read its NS and glue records, then query the delegated server directly. A delegated server that does not answer, or does not serve the child zone, indicates a broken delegation: correct the NS and glue records at the parent, usually through the domain registrar. A timeout alone can also be a network-path failure. If the trace works but your resolver fails, the resolver or its upstream is at fault; for CoreDNS, see [Every Outside Name Returns SERVFAIL](/docs/coredns/#every-outside-name-returns-servfail).

### The Old Address Will Not Go Away

You changed a record and some clients still use the old address. Likely causes, in order: resolvers hold the old record until its TTL runs out; a negative answer was cached before you created the name; or a client, application or hosts file keeps its own copy. Find the zone's authoritative servers:

```console
$ dig +short NS example.org
```

Confirm that one of them serves the new data:

```console
$ dig +noall +answer @<authoritative-server> www.example.org
```

Ask the clients' resolver. The TTL column is how many seconds its old copy has left:

```console
$ dig +noall +answer @<resolver> www.example.org
```

If the authoritative answer is old, fix the zone and check that the SOA serial went up. If only the resolver is old, wait out the TTL or flush that resolver. On a client with systemd-resolved, flush the local cache:

```console
$ sudo resolvectl flush-caches
```

On macOS, run `sudo dscacheutil -flushcache` and then `sudo killall -HUP mDNSResponder`. Restart applications that cache lookups, and next time follow [Plan a Migration With TTLs](#plan-a-migration-with-ttls).

### NXDOMAIN for a Name That Exists

The record is in your DNS provider or zone file, and clients get `NXDOMAIN`. Likely causes, in order: a negative answer cached before the record existed; the record is in a different zone from the one clients reach, such as a zone at an old provider or a private zone with the same name; a search domain changed the name; or split DNS sends this client to a server without the name. Read which zone denied it, from the SOA in the authority section:

```console
$ dig @<resolver> www.example.org | grep -E 'status|SOA'
```

Compare the SOA owner name, serial and response with direct answers from the expected authoritative servers and with the parent's delegation. The SOA's primary-server field need not appear in the zone's NS records (a hidden primary is a valid design), so that difference alone does not prove a wrong view. If the zone or serial differs from what the authoritative servers serve, fix the delegation or the client's split DNS routing. If it is the right zone, the denial is cached for the SOA's TTL; wait or flush as in the previous section. To rule out a search domain, retry with the full name and a trailing dot. In Kubernetes, also see [Pods Cannot Resolve Service Names](/docs/coredns/#pods-cannot-resolve-service-names).

## Quick Reference

| Command | What It Tells You or Does |
| --- | --- |
| `dig <name>` | The resolver's answer, status and remaining TTL |
| `dig @<server> <name>` | One specific server's answer |
| `dig +noall +answer <name>` | Answer records with TTLs only |
| `dig +trace <name>` | Each referral from the root down, without your resolver's cache |
| `dig +norec @<server> <name>` | What a server knows itself; shows referrals |
| `dig +cd @<resolver> <name>` | The answer with DNSSEC validation off |
| `dig +short NS <zone>` | A zone's authoritative servers |
| `dig -x <address>` | Reverse lookup (PTR) |
| `dig +short CNAME <name>`, `TXT`, `MX`, `CAA` | One record type only |
| `dig +short A <name> @<authoritative-server>` | What the zone says now, with no cache in between |
| `dig +short SOA <zone> @<server>` | The zone serial a server holds |
| `dig +short +timeout=2 +tries=1 @<resolver> <name>` | A quick answer or a quick failure, for scripts |
| `dig +tcp @<resolver> <name>` | Whether DNS over TCP gets through |
| `dig +tls @<resolver> <name>`, `dig +https @<resolver> <name>` | DNS over TLS and DNS over HTTPS |
| `getent hosts <name>` | What Linux applications get, including `/etc/hosts` |
| `resolvectl query <name>` | What systemd-resolved returns |
| `dscacheutil -q host -a name <name>` | What macOS applications get |
| `kubectl exec -n <namespace> <pod> -- cat /etc/resolv.conf` | A pod's nameserver, search list and `ndots` |
| `kubectl run dnstest --rm -it --restart=Never --image=busybox:1.37 -- nslookup <name>` | A lookup from a throwaway pod |
| `sudo resolvectl flush-caches` | Empty the systemd-resolved cache |
| `sudo dscacheutil -flushcache` then `sudo killall -HUP mDNSResponder` | Empty the macOS caches |

| Item | Value |
| --- | --- |
| Ports | DNS 53 (UDP and TCP), DNS over TLS 853, DNS over HTTPS 443 |
| Kubernetes pod default | `ndots:5`, search `<namespace>.svc.cluster.local svc.cluster.local cluster.local` |
| glibc default | `ndots:1`, 5 second timeout |
| Negative cache time | Smaller of the SOA record's TTL and the SOA minimum field |
| Migration | Lower the TTL to 300 or 60 one old TTL ahead; raise it afterward |

## Sources

- [RFC 1034](https://www.rfc-editor.org/rfc/rfc1034): zones, delegation, glue, resolvers and the CNAME rule.
- [RFC 1035](https://www.rfc-editor.org/rfc/rfc1035): record formats, SOA fields and the zone file format.
- [RFC 2181](https://www.rfc-editor.org/rfc/rfc2181): MX and NS records must not point at an alias.
- [RFC 2308](https://www.rfc-editor.org/rfc/rfc2308): negative caching and the SOA in the authority section.
- [RFC 4033](https://www.rfc-editor.org/rfc/rfc4033): what DNSSEC authenticates, and that it gives no confidentiality.
- [RFC 7858](https://www.rfc-editor.org/rfc/rfc7858): DNS over TLS on port 853.
- [RFC 8484](https://www.rfc-editor.org/rfc/rfc8484): DNS over HTTPS.
- [RFC 8659](https://www.rfc-editor.org/rfc/rfc8659): CAA records and the certificate authority's duty to check them.
- [RFC 3596](https://www.rfc-editor.org/rfc/rfc3596): AAAA records, and that the queried address family is independent of the DNS transport.
- [RFC 8767](https://www.rfc-editor.org/rfc/rfc8767): resolvers serving stale cached data when authoritative servers cannot be reached.
- [RFC 8914](https://www.rfc-editor.org/rfc/rfc8914): Extended DNS Errors, the `EDE` codes `dig` prints.
- [dig (BIND 9 manual pages)](https://bind9.readthedocs.io/en/latest/manpages.html): `+short`, `+timeout`, `+tries`, `+tcp`, `+tls`, `+tls-ca` and `+https`, and the default timeout and tries.
- [IANA root servers](https://www.iana.org/domains/root/servers): the 13 named root server authorities.
- [Kubernetes: DNS for Services and Pods](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/): Service names, the pod `resolv.conf`, DNS policies and `dnsConfig`.
- [Kubernetes: Using NodeLocal DNSCache](https://kubernetes.io/docs/tasks/administer-cluster/nodelocaldns/): the per-node cache and its conntrack motivation.
- [CoreDNS `file` plugin](https://coredns.io/plugins/file/) and [`cache` plugin](https://coredns.io/plugins/cache/): the zone server and the cache defaults used in the lab.
- [CoreDNS manual](https://coredns.io/manual/toc/): Corefile syntax and server blocks.
- [resolv.conf(5)](https://man7.org/linux/man-pages/man5/resolv.conf.5.html): `ndots`, `timeout` and `single-request-reopen` in the glibc stub resolver.
- [resolvectl(1)](https://www.freedesktop.org/software/systemd/man/latest/resolvectl.html): `query` and `flush-caches` in systemd-resolved.
- [Java `InetAddress`](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/net/InetAddress.html): the `networkaddress.cache.ttl` property.
