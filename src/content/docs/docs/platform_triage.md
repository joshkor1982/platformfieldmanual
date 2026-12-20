---
title: "Platform Triage Field Manual"
description: "A method for the first hour of a platform failure: find the failing layer, keep the evidence, change one thing, and prove recovery."
sidebar:
  label: "Platform Triage"
  order: 103
---

Download the [Platform Triage PDF](/field-manuals/platform_triage.pdf) for offline use, the [EPUB](/field-manuals/epub/platform_triage.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#platform-triage-field-manual).

## About This Manual

This manual is a method for the first hour of a platform failure: decide what is failing, find the layer where it fails, keep the evidence, change one thing, and prove the fix. It follows one request through hosts, the cluster, name resolution, identity, registries, databases, the entry proxy, storage, and time, and gives the one check at each layer that separates one cause from another. It does not teach each tool in depth; each layer links to the manual that owns it. It is for the on-call engineer who has authorized read access to the affected environment and a working knowledge of [Linux and systemd](/docs/linux_systemd/) and [Kubernetes](/docs/kubernetes/). If something is failing now, start with [Spend the First Five Minutes in This Order](#spend-the-first-five-minutes-in-this-order), then use the layer table in [Triage Methodology and Failure-Layer Model](#triage-methodology-and-failure-layer-model) to jump to the layer that fails. The [Quick Reference](#quick-reference) holds the checklist and the first command for each question.

Commands were checked on 2026-12-09 against the Kubernetes 1.37 documentation, the systemd 262 manual pages, the chrony 4.9 documentation, and the PostgreSQL 19 documentation (the views used here are unchanged since PostgreSQL 10). HTTP status meanings follow RFC 9110. Replace `<namespace>`, `<pod>`, `<container>`, `<deployment>`, `<service>`, `<claim>`, and `<node>` with your own objects. Example names and addresses are placeholders.

## Triage Methodology and Failure-Layer Model

**Triage** is deciding where to look, and in what order, before you change anything. During an outage you feel pressure to act: restart the pod, roll back the release, scale up. Each of those actions changes the system you are trying to understand, and some destroy the evidence that would show the cause.

The method rests on one fact: a request crosses many layers, and a failure in one layer shows up as a symptom in another. For example, a user sees `503 Service Unavailable` from the load balancer. The load balancer works; it has no healthy backend. The backend pods restart again and again (Kubernetes reports this as `CrashLoopBackOff`) because they cannot reach the database. The database refuses connections because its disk is full. The symptom the user sees is three layers away from the cause. The figure shows that chain and the first check at each layer.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/platform_triage-light.svg" alt="A user request fails with 503 Service Unavailable. The load balancer returned it because it has no healthy backend. 1: the backend pods are in CrashLoopBackOff. 2: they crash because the database refuses their connections. 3: the database refuses connections because its disk is full. The user sees the symptom at the entry proxy, three layers above the cause. Beside each layer is its first check: which proxy returned the error, the previous container log, the database connection count, and disk usage and claim events." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/platform_triage-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The 503 at the load balancer is a symptom, not the cause. Follow the first failing dependency down one layer at a time, running each layer's first check, until you reach the full disk.</figcaption>
</figure>

The rest of the manual uses five ideas:

- **The failing operation.** One specific thing a specific caller tried that did not work, stated precisely enough to repeat.
- **A control.** A comparable operation that still works. The difference between the two points at the cause.
- **A disprovable hypothesis.** A guess about the cause that predicts an observation you can check, and that the check can prove wrong.
- **Evidence.** Exact errors, bounded logs (a fixed time window or line count, not everything), and timestamps, kept before anything restarts.
- **A change boundary.** What you may change, what you must not change, and how you undo each change.

Each layer of a typical platform has one first check, a section in this manual, and a manual that owns the details:

| Layer | First Check | Owning Manual |
| --- | --- | --- |
| [Host](#check-the-host) | Load, memory, disk, inodes, failed units | [Linux and systemd](/docs/linux_systemd/) |
| [Processes and ports](#identify-the-process-listening-on-each-port) | Which process listens, since when, on which binary or image | [Linux and systemd](/docs/linux_systemd/), [Docker](/docs/docker/) |
| [Cluster](#check-cluster-readiness) | Node conditions, API readiness | [Kubernetes](/docs/kubernetes/) |
| [Workload](#tell-pending-pods-from-crashing-pods) | Pod status, events, previous logs | [Kubernetes](/docs/kubernetes/) |
| [Service routing](#follow-a-service-to-its-endpoints) | EndpointSlices behind the Service | [Kubernetes](/docs/kubernetes/) |
| [Names](#split-name-resolution-into-two-tests) | Application resolver against a direct query | [Networking](/docs/networking/), [CoreDNS](/docs/coredns/) |
| [Identity](#separate-connection-tls-authentication-and-authorization) | Issuer discovery, token time, 401 against 403 | [Keycloak](/docs/keycloak/), [TLS Certificates](/docs/tls_certificates/) |
| [Images](#diagnose-registry-and-image-failures) | Registry `/v2/` response, exact pull error | [Harbor](/docs/harbor/), [containerd](/docs/containerd/) |
| [Database](#inspect-the-database-without-changing-state) | Connections, blocked sessions, replication | [Databases](/docs/databases/) |
| [Entry proxy](#find-which-proxy-returned-the-error) | Which proxy returned the error | [NGINX](/docs/nginx/), [HAProxy](/docs/haproxy/), [Traefik](/docs/traefik/) |
| [Storage](#check-volume-claims-and-mounts) | Claim state and events | [Kubernetes](/docs/kubernetes/), [Longhorn](/docs/longhorn/) |
| [Time](#check-time-when-unrelated-services-fail-together) | Clock offset and selected source | [Linux Hardening](/docs/linux_hardening/) |
| [Alerting](#prove-alert-delivery-separately-from-detection) | Delivery and acknowledgment, not only firing | [Observability](/docs/observability/), [Prometheus](/docs/prometheus/) |

## Start With the User's Failing Operation

Every investigation starts from a precise statement of what is broken. Write one sentence that names what should work and what happens instead: the caller, the destination, the time, and the observable failure. "The platform is down" is too broad to choose a next test.

For example: an authenticated browser loads the home page but receives `503` when it requests a report. That points somewhere different from "every client fails to resolve a name" or "one node fails to pull an image".

Find out how wide the failure is before you look for its cause. Find one affected client and one comparable working client (your control), and run the same operation on both. Do not compare unrelated health endpoints. A successful `ping` does not contradict a failed authenticated application call, because the two test different layers.

### Spend the First Five Minutes in This Order

Use this order unless the first observation points straight at a layer:

1. Confirm the environment and the current time.
2. Reproduce one failing request that you can repeat, and save its exact error.
3. Determine whether the failure affects one client, one service, or many.
4. Check host pressure and cluster readiness on the affected path.
5. Follow the first failing dependency, keeping evidence before any change.

Confirm the Kubernetes context (the cluster and user that `kubectl` talks to) before you inspect or act:

```console
$ kubectl config current-context
```

Record a UTC timestamp for correlating logs across systems:

```console
$ date -u
```

A terminal tab left open from yesterday may point at another cluster, so check the context every time. If the API server does not answer, continue with host and network checks instead of repeating a command that cannot complete; [kubectl Hangs or Is Refused During the Outage](#kubectl-hangs-or-is-refused-during-the-outage) tells the causes apart.

## Make a Hypothesis You Can Disprove

With the failing operation stated, write a guess at its cause in a form you can test. A useful hypothesis predicts an observation. "DNS is broken" is weak. "The application's resolver times out while a direct query to the same upstream server succeeds" tells you exactly what to compare.

For each hypothesis, record three things: the observation that supports it, the observation that would disprove it, and the least disruptive test that tells them apart. Change one variable at a time. If a restart improves the symptom, record that as a recovery, not as a proven cause.

Keep a running incident note while you work: command, time, target, result, and your interpretation. Redact credentials and personal data before you share it. An exact error message with a timestamp is worth more than a screenshot of several terminals. At the end, this running note becomes the summary described in [Write the Incident Note Before Context Disappears](#write-the-incident-note-before-context-disappears).

### Set a Change Boundary Before Any Repair

A change boundary protects the parts of the platform that still work. Before any repair, name the affected users, the persistent state involved, the rollback, and a second way to reach the system if the change cuts off the first. A routine restart is not low risk when the component is the only identity provider or the only database.

Escalate to the system's owner before any of these actions:

- Destructive storage actions, such as deleting a volume or a claim.
- Deleting identities, clients, or signing keys.
- Quorum changes: adding or removing members of a consensus cluster such as [etcd](/docs/etcd/).
- Promoting a database replica to primary.

## Check the Host

Host pressure (a shortage of CPU, memory, disk space, or disk throughput) produces errors in unrelated services at nearly the same time. Check it before you assume an application changed. [The Linux and systemd manual](/docs/linux_systemd/#quick-host-health-checks) explains each of these commands and what to do about each result.

Read load and uptime:

```console
$ uptime
```

Load counts processes that are running or waiting, including those waiting on disk. Compare it with the CPU count from `nproc`. High load with idle CPUs points at storage, not computation.

Read memory availability:

```console
$ free -h
```

Read the `available` column. High used memory alone does not prove a leak. Look for kernel out-of-memory kills in the kernel messages below before you blame the application.

Read filesystem capacity:

```console
$ df -h
```

Check inodes (the per-file records a filesystem keeps) separately, because a filesystem can have free bytes and no free inodes:

```console
$ df -i
```

Check the mount that the failing service uses. A container's overlay filesystem and its data volume can fill independently.

Read kernel messages from the last 15 minutes of the current boot:

```console
$ sudo journalctl -k --since -15min --no-pager
```

List failed systemd units:

```console
$ systemctl --failed --no-pager
```

Do not delete logs to recover space until you know what is consuming it and have kept the evidence you need. Database write-ahead logs, container layers, and application data each need their own retention procedure.

## Identify the Process Listening on Each Port

Host pressure tells you whether the machine is struggling. The next question is whether the machine runs what you think it runs. A deploy can report success while the old process keeps serving: the binary was replaced on disk but the process never restarted, the container still runs the previous image, a service listens only on the loopback address (`127.0.0.1`, reachable from the host itself and nowhere else), or a forgotten test copy holds the port. Ask the operating system which process owns the port, what it is, and when it started. These checks are read-only, so they are safe during an incident.

List every listening TCP socket with the process that owns it. `ss` is the socket statistics tool on Linux; `-l` shows listening sockets, `-t` TCP, `-n` numbers instead of names, and `-p` the owning process, which needs `sudo` for other users' processes:

```console
$ sudo ss -ltnp
```

Read the `Local Address:Port` column. `127.0.0.1:8080` accepts connections only from the host itself; `0.0.0.0:8080`, `*:8080` or `[::]:8080` accepts them on every interface. A service that works when you test it on the host and fails from everywhere else is often bound to loopback.

Show only the socket on one port:

```console
$ sudo ss -ltnp 'sport = :443'
```

List listening UDP sockets, for DNS, time, syslog and other UDP services:

```console
$ sudo ss -lunp
```

On macOS, and on Linux hosts without `ss`, ask `lsof` which process listens on a port. `-nP` keeps addresses and ports as numbers:

```console
$ sudo lsof -nP -iTCP:443 -sTCP:LISTEN
```

With the process ID (PID) from either command, read when the process started and the full command line it runs. A start time before your deploy means the process never restarted:

```console
$ ps -o pid,ppid,user,lstart,args -p <pid>
```

On Linux, read which file the process is running. If the file was replaced or deleted after the process started, the link ends in `(deleted)`: the process still runs the old binary from memory, and only a restart loads the new one:

```console
$ sudo readlink /proc/<pid>/exe
```

Find processes by a part of their command line, with the full command line shown. This is the procps `pgrep` on Linux; on macOS, `pgrep -fl` shows the same:

```console
$ pgrep -af <pattern>
```

For a systemd service, read the PID systemd tracks, when the service last became active, and which unit file and drop-in files define it. A different `MainPID` from the one listening on the port means something other than the service holds that port:

```console
$ systemctl show -p MainPID,ActiveEnterTimestamp,FragmentPath,DropInPaths <service>
```

For containers, list what runs, on which image, for how long, and with which published ports:

```console
$ docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
```

The image name in that list can hide a change: a tag such as `:latest` may point at a newer image than the one the container started from. Read the image ID the container actually runs and its start time:

```console
$ docker inspect -f '{{.Image}} {{.State.StartedAt}}' <container>
```

Read the ID of the image the tag points at now. If it differs from the container's image ID, the container still runs the old image and needs to be recreated:

```console
$ docker image inspect -f '{{.Id}}' <image>:<tag>
```

In Kubernetes, list the image digest each pod's containers actually run, which can differ from the tag in the Deployment when a tag moved between pulls:

```console
$ kubectl -n <namespace> get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.containerStatuses[*].imageID}{"\n"}{end}'
```

From the caller's side, test whether the port accepts a TCP connection at all, without speaking the application's protocol. In Bash, opening `/dev/tcp/<host>/<port>` makes a TCP connection, and `timeout` stops the attempt after three seconds so a filtered port cannot hang the test:

```console
$ timeout 3 bash -c '</dev/tcp/192.0.2.10/5432' && echo open || echo closed
```

`nc` (netcat) makes the same test where it is installed. `-z` connects without sending data, `-v` reports the result, and `-w 3` sets a three-second limit:

```console
$ nc -vz -w 3 192.0.2.10 5432
```

`open` proves a process accepted the connection; it does not prove the right process did, or that it will answer the application's protocol. A refused connection means nothing listens on that address and port, or a firewall rejected the attempt. A timeout usually means a firewall dropped the packets silently. Compare the result from the failing caller with the result from the host itself: the same port open locally and closed remotely points at the bind address or a firewall, not at the application.

## Check Cluster Readiness

If the host is healthy, move up to the cluster. Start with the nodes that run the affected workload. A cluster-wide list shows you the scope of the failure; it is not a list of things to restart.

Read node status:

```console
$ kubectl get nodes -o wide
```

Read the affected node's conditions and recent events:

```console
$ kubectl describe node <node>
```

Disk pressure, memory pressure, network unavailability, and a missing heartbeat each lead to different next steps. The API shows what the node last reported, which can be out of date during a control-plane failure. Compare it with what you saw on the host.

Read the API server's readiness checks, if your role permits it:

```console
$ kubectl get --raw='/readyz?verbose'
```

A `Forbidden` answer from a diagnostic endpoint means your role lacks access, not that the API is unhealthy. Keep three kinds of failure apart: authorization failures, readiness failures, and connection failures.

## Tell Pending Pods From Crashing Pods

With the nodes understood, look at the workload. A **Pending** pod has at least one container that is not yet running: it may have no node yet, or it may be scheduled and still pulling images, mounting volumes or running init containers. A **crashing** container started and then exited. They have different causes, so name which one you have before you go further. For a Pending pod, the `NODE` column below and the events tell you which: no node means a scheduling problem, and a node means an image, mount or startup problem. [The Kubernetes manual](/docs/kubernetes/#debug-a-pod) routes each pod status to its fix.

List the namespace's pods with their nodes and restart counts:

```console
$ kubectl -n <namespace> get pods -o wide
```

Read the pod's scheduling decisions, mounts, image state, and events:

```console
$ kubectl -n <namespace> describe pod <pod>
```

For a restarted container, read the previous instance's log before another restart replaces it:

```console
$ kubectl -n <namespace> logs <pod> -c <container> --previous --tail=100
```

Read the current instance separately:

```console
$ kubectl -n <namespace> logs <pod> -c <container> --tail=100
```

For a Pending pod, tell apart four causes: resource shortage, scheduling constraints, unbound storage, and image problems. The `Events` section of `describe pod` names which one applies. For a crash, compare the exit reason, the application's last error, and probe behavior. A **liveness probe** is the periodic health check the kubelet runs against a container; when it fails, the kubelet restarts the container. A liveness probe that checks a dependency restarts a healthy container again and again while the real problem sits in that dependency.

### Keep Events in Their Time Window

Events record what the cluster did to an object: scheduling, pulling images, killing containers. Read the namespace's recent events:

```console
$ kubectl events -n <namespace>
```

Narrow them to one object:

```console
$ kubectl events -n <namespace> --for pod/<pod>
```

Events expire after one hour by default, and repeated events are merged into one entry with a count. A missing event does not prove an action never happened, and an old warning may not explain current behavior. Match events to the time of the failing request.

## Follow a Service to Its Endpoints

A pod can be healthy while traffic still fails to reach it. A **Service** gives a stable name and address to a set of pods chosen by a label selector. **EndpointSlices** are the objects that list the pod addresses behind a Service, each with conditions that say whether it is ready to take traffic. A Service can exist and select no ready pods, which breaks routing with no ingress or DNS fault at all. [The Kubernetes manual](/docs/kubernetes/#check-services-and-network-paths) covers Services in depth.

Read the Service definition:

```console
$ kubectl -n <namespace> get service <service> -o yaml
```

List the EndpointSlices behind it. This finds the slices; it does not prove there are usable backends, because a slice can exist with no endpoints or with only unready ones:

```console
$ kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service> -o wide
```

Read each endpoint's addresses and its `ready`, `serving` and `terminating` conditions:

```console
$ kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service> -o yaml
```

Traffic normally goes only to endpoints with `ready: true`. On a Service with `publishNotReadyAddresses: true`, `ready` is always true, so it says nothing about the application; check the pods' readiness instead. These steps apply to a Service with a selector. A Service without one has slices that someone manages by hand, so check whoever writes them.

Compare the Service's selector with the pods' labels and readiness. Check that the Service's `targetPort` matches the port the application listens on. Test from the same network position as the failing caller. A ready endpoint does not prove a network policy allows that caller. Test from a source you know is allowed, so you can tell selection, transport, and policy apart.

## Split Name Resolution Into Two Tests

When the caller cannot find the service at all, test names next. Ask the resolver the application normally uses, then ask the intended DNS server directly. The difference separates the host's resolver configuration from the server's answer. [The Networking manual](/docs/networking/#name-resolution) owns the full DNS walk.

On a host with systemd-resolved (the local resolver service on many systemd distributions), show which DNS servers each interface uses:

```console
$ resolvectl status
```

Resolve the name through the host's normal path:

```console
$ resolvectl query app.example.internal
```

Query the DNS server directly:

```console
$ dig @192.0.2.53 app.example.internal A
```

A timeout, an `NXDOMAIN` (the server says the name does not exist), and a wrong answer have different causes. Do not report all three as "DNS is down". Record the name, record type, server, and response code, and confirm the application uses the same resolver you tested.

### Test From Inside the Cluster

Pods use the cluster's DNS server, not the host's resolver, so test from a pod too. Use an existing diagnostic pod that already has the tools. A new pod created during a registry outage can fail at the image pull before it tests DNS at all.

Read the pod's resolver configuration:

```console
$ kubectl -n <namespace> exec <pod> -- cat /etc/resolv.conf
```

If `nslookup` is in the image, resolve the cluster's own API Service name:

```console
$ kubectl -n <namespace> exec <pod> -- nslookup kubernetes.default.svc
```

Then query the external name that fails. Cluster names can resolve while forwarding to the upstream resolver fails. [The CoreDNS manual](/docs/coredns/) covers the cluster DNS server's logs and configuration once you know which side fails.

## Separate Connection, TLS, Authentication, and Authorization

Names resolve and the service answers, but users are refused. Identity failures need four checks kept apart: can you connect, does TLS verify, are you authenticated (does the server know who you are), and are you authorized (may you do this). In HTTP, `401 Unauthorized` means the request lacks valid credentials. `403 Forbidden` means the server understood the request and refuses it, usually because the identity lacks permission.

Most platforms use OpenID Connect (OIDC), a login protocol built on OAuth 2.0. An OIDC identity provider publishes a **discovery document**: a JSON file at a fixed path that lists its issuer name, its endpoints, and where to find its signing keys. Read it from the expected issuer:

```console
$ curl --fail --silent --show-error https://login.example.internal/.well-known/openid-configuration
```

Compare its `issuer` field with what the application expects. Check three values: the issuer (the URL that identifies the provider, which appears in each token's `iss` claim), the redirect URI (where the provider sends the browser after login), and the audience (the application a token is for, in the `aud` claim). Never paste a user's access token into an online decoder. Decode it locally and protect the personal claims inside.

When many tokens become invalid at once, check [time](#check-time-when-unrelated-services-fail-together) before you replace credentials. A signing-key rotation, a stale key cache, or a changed issuer URL also breaks many applications at once.

For browser login loops, check whether the browser accepted the session cookie and sent it back to the right origin. A `curl` success does not prove the browser's cookie policy allows the flow. [The Keycloak manual](/docs/keycloak/) and [the OAuth2 Proxy manual](/docs/oauth2_proxy/) cover the provider and proxy sides, and [the TLS Certificates manual](/docs/tls_certificates/) covers chain and name failures.

## Diagnose Registry and Image Failures

When pods cannot start because their images do not pull, remember that a pull has several steps: DNS, TCP, TLS, authentication, the manifest, the right CPU architecture, and the layer downloads. Any step can fail. Keep the exact error from `kubectl describe pod` before you change the image reference.

Compare the image reference with the intended digest. A **digest** is the `sha256:` content hash that names exactly one image and never changes. A tag that exists in the registry does not prove that a requested digest or platform variant exists.

Probe the registry's API root without credentials:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://registry.example.internal/v2/
```

The OCI (Open Container Initiative) distribution specification defines `GET /v2/` as the registry's API root. A `200`, or a `401` with an authentication challenge, proves the registry is reachable and speaks the protocol. A refused connection or a TLS error is a different failure. Follow the registry's authentication flow rather than turning off certificate verification.

Check the registry's storage and the node's image filesystem separately. A full node disk fails pulls even while the registry serves other clients normally. [The Harbor manual](/docs/harbor/) covers the registry side, and [the containerd manual](/docs/containerd/) covers the node side.

## Inspect the Database Without Changing State

When the application reports database errors, look before you touch anything. Answer three questions first: are connections exhausted, is a session blocked, and which node is the primary. [The Databases manual](/docs/databases/) owns the full diagnosis of each; this section gives the first check for each.

Use a read-only diagnostic role and a `psql` service entry, so passwords stay out of command lines and shell history. A service entry is a named section in `~/.pg_service.conf` that holds the connection settings:

```ini
[<service-name>]
host=db.example.internal
port=5432
dbname=<database>
user=<diagnostic-role>
```

Put the password in `~/.pgpass` (one line per connection, in the form `host:port:database:user:password`) and set the file's mode to `0600`, or `psql` ignores it. Grant the diagnostic role the built-in `pg_monitor` role. Without it, the role still sees every session, but in rows for other users' sessions many columns are null, including the state and the query. The count by state below then puts those sessions in one group with an empty state.

Open a diagnostic session through the service entry:

```console
$ psql 'service=<service-name>'
```

Inside `psql`, count connections by state without printing query text:

```sql
SELECT state, count(*)
FROM pg_stat_activity
GROUP BY state
ORDER BY count(*) DESC;
```

Idle connections can exhaust the connection limit while the database does little work. Compare application pool sizes and replica counts with the database's limit before you raise it. [The Databases manual](/docs/databases/#find-and-free-connections) shows how to find which application holds them.

Find sessions blocked by another session, without terminating either:

```sql
SELECT pid, pg_blocking_pids(pid) AS blocked_by
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

Each row is a waiting session and the process IDs of the sessions that block it. An empty result means no session waits on a lock at this moment, so run the query again while the failure is happening. To see what the blocking sessions are running, the role needs `pg_monitor`. [Find What Is Blocking a Query](/docs/databases/#find-what-is-blocking-a-query) shows the next step.

Find out whether the node you are connected to is a primary or a standby. The function returns `t` (true) on a standby and `f` (false) on the primary:

```sql
SELECT pg_is_in_recovery();
```

On the primary, list the connected standbys and how far behind each one is:

```sql
SELECT client_addr, state, replay_lag
FROM pg_stat_replication;
```

[Check Replication Lag and Slots](/docs/databases/#check-replication-lag-and-slots) explains the lag columns.

Do not promote a standby because one client cannot reach the primary. First establish which node owns the primary role, then fence the old primary (stop it from accepting writes, for example by shutting it down or cutting its network access). Two writable primaries turn an availability incident into divergent data, which is much harder to recover.

## Find Which Proxy Returned the Error

The **entry proxy** is the load balancer, ingress controller, or reverse proxy that external requests reach first. Look here when internal checks pass but external users fail. Follow the same request through public DNS, TLS, the proxy's route selection, the Service, and the backend. Keep the hostname and path the same, and change only the boundary you are testing.

Send a request for the real hostname to one specific address, bypassing DNS for this test only. `--cacert` names the CA certificate file that `curl` uses to verify the server's certificate, so the test checks TLS instead of skipping verification:

```console
$ curl --show-error --resolve app.example.internal:443:192.0.2.20 --cacert lab-root.pem https://app.example.internal/healthz
```

Compare the result with a normal request to the same URL. `--resolve` is a test, not a DNS repair.

A request often passes through more than one proxy (a cloud load balancer, then an ingress controller), and any of them can return a gateway error. Find out which proxy produced the status before you choose a fix. RFC 9110 defines these codes:

| Status | Meaning | Usual Cause |
| --- | --- | --- |
| `502 Bad Gateway` | The proxy received an invalid response from upstream | Backend crashed, closed the connection, or speaks the wrong protocol |
| `503 Service Unavailable` | The server is temporarily unable to handle the request | No healthy backends behind the proxy |
| `504 Gateway Timeout` | The proxy received no timely response from upstream | Backend too slow, or a network path that drops packets |

Read that proxy's own error log next. [The NGINX](/docs/nginx/), [HAProxy](/docs/haproxy/), and [Traefik](/docs/traefik/) manuals each show where it is.

After a certificate change, test with a new connection. Pooled connections (connections a client keeps open for reuse) can keep working and hide a broken chain or name until they reconnect.

## Check Volume Claims and Mounts

Stateful workloads fail when their volumes fail. A **PersistentVolumeClaim** (PVC, or claim) is a pod's request for storage; it becomes Bound when a volume is assigned to it. A Pending claim may wait on topology (the zone or node the volume must live in), a provisioner (the driver that creates volumes), a missing storage class, or capacity. A Bound claim does not prove the pod can mount and use it.

List the claims in the namespace:

```console
$ kubectl -n <namespace> get pvc
```

Read one claim's events:

```console
$ kubectl -n <namespace> describe pvc <claim>
```

List storage classes and their binding modes:

```console
$ kubectl get storageclass
```

A class with `volumeBindingMode: WaitForFirstConsumer` leaves claims Pending until a pod that uses them is scheduled. Check that pod's scheduling constraints before you treat the provisioner as broken. For attach or mount failures, read the node's events and the storage driver's controller logs. [The Kubernetes manual](/docs/kubernetes/#check-storage-claims) covers claims in depth.

:::caution
Deleting a claim, a volume, or a finalizer can destroy data or skip the storage system's cleanup safeguards. A finalizer is a marker that blocks deletion until a controller finishes its cleanup. Identify the backing storage, its reclaim policy, and a tested recovery path before any destructive action.
:::

If a filesystem is full, decide whether the supported remedy is retention, expansion, or repair. A snapshot is not automatically an independent backup, and the application may need its own consistency procedure. [The Backup and Recovery manual](/docs/backup_recovery/) covers that distinction, and [the Longhorn manual](/docs/longhorn/) covers one storage system in depth.

## Check Time When Unrelated Services Fail Together

Certificates, tokens, leases, logs, and replication all depend on clocks. When several unrelated services fail at once, a shared clock problem is quick to check. The commands below use chrony, a Network Time Protocol (NTP) client and server that many Linux distributions install by default.

Read chrony's estimate of the clock's offset and its synchronization state:

```console
$ chronyc tracking
```

List time sources and which one is selected:

```console
$ chronyc sources -v
```

A reachable source is not always the selected one, and a selected source is not always accurate. Record the offset, the source, and the time of the last update together.

If the host uses systemd-timesyncd instead of chrony, show its server, offset, and last update:

```console
$ timedatectl timesync-status
```

:::caution
Stepping the clock (jumping it to the correct time at once, instead of adjusting it gradually) can disrupt databases, leases, authentication, and running jobs. Do not step time as a reflex. Follow your platform's time-recovery procedure and check dependent services afterward.
:::

At an isolated site, define the reference clock and how long the site may run without it. Reaching a public NTP name is not a time design for a disconnected network. [The Linux Hardening manual](/docs/linux_hardening/#time-sync-as-a-security-control) covers time synchronization configuration, and [the Linux and systemd manual](/docs/linux_systemd/#clock-skew-breaks-tls) covers clock skew that breaks TLS.

## Read Logs With a Question

Logs do not show the cause on their own. Before you read, decide what you are looking for: a service, a time window, and the event you expect to find.

Read one service's log for the last 15 minutes:

```console
$ journalctl -u <service> --since -15min --no-pager
```

When clocks differ between systems, correlate by request identifiers and order of events as well as timestamps. Keep the original timestamps; never edit evidence to fit a preferred timeline.

A missing log line has several explanations: the request never arrived, the log level filtered it, the process died before it wrote the line, or log collection failed. Check the application's local log before you blame the central log store. [The Observability manual](/docs/observability/#query-logs-with-loki) covers querying central logs with LogQL, the query language of the Loki log store.

## Prove Alert Delivery Separately From Detection

If a user found the outage before an alert did, the alerting path failed too, and it needs its own triage. An alert rule that fires does not prove that a person was notified. Trace each step: rule evaluation, routing, grouping, delivery, and receipt. Look for rejected requests and retries at the notification service.

Send a test alert with an obvious test label to an agreed recipient. Confirm delivery and acknowledgment, then resolve it. Never cause a real incident to test the pager.

A **heartbeat alert** (often called a dead man's switch) is an alert that always fires, watched by an outside system that pages when the alert stops arriving. It works only when the watcher shares no failure with what it watches. If both run at the same site, losing the site silences both. Test loss of the heartbeat and loss of the notification path as separate cases. [The Observability manual](/docs/observability/#monitor-the-monitoring) shows how to set one up.

Give every critical channel a named on-call owner and a response expectation. A delivered message that nobody is responsible for reading is still a failure. [The Prometheus manual](/docs/prometheus/#test-routes-and-manage-silences) shows how to test Alertmanager (the Prometheus component that routes alerts to people) with `amtool`, and [Alerts Fire but No Notification Arrives](/docs/prometheus/#alerts-fire-but-no-notification-arrives) covers delivery failures.

## Make One Repair and Verify Recovery

Once the evidence points at a cause, change one thing, inside your [change boundary](#set-a-change-boundary-before-any-repair). Before you apply the change, write down the effect you expect and the result that would show it made things worse. Keep the prior configuration and whatever you need to undo the change.

After the change, repeat the original failing operation from an affected client. Also test a neighboring operation. If the change touched authorization, test that a request that should be refused is still refused. A green service status does not prove recovery.

Watch long enough to cover the relevant retry, cache refresh, or token expiry. A stale cache can make the first request succeed while the fault returns at the next refresh.

If the repair was a mitigation (it removed the symptom but not the cause), label it that way. Record the open root-cause question and the condition under which the mitigation must be removed or replaced.

## Write the Incident Note Before Context Disappears

The incident note is what the next on-call engineer reads, so keep it factual and separate what you saw from what you concluded. Build it from the running note you kept during the response, using this structure:

| Field | Record |
| --- | --- |
| Impact | Which operation and which users were affected |
| Time | First observation, mitigation, and verified recovery, in UTC |
| Evidence | Exact errors, bounded logs, and relevant versions |
| Cause | The proven mechanism, or the current unproven hypothesis |
| Action | What changed and who authorized it |
| Verification | The original request, the refusal tests, and how long you watched |
| Follow-up | Owner, remaining risk, and the test that closes it |

Do not describe a dependency outage as an application fix, a restart as a root cause, or a merged change as a verified deployment. Those distinctions keep the next incident from starting with a misleading history.

## Failure Modes and Fixes

The first entry covers losing your main diagnostic tool during an outage. The rest describe common ways an incident response goes wrong: each gives the symptom, the cause, a check that confirms it, and the habit that fixes it.

### kubectl Hangs or Is Refused During the Outage

Symptom: `kubectl` commands hang, time out, or fail with `Unable to connect to the server`, `Unauthorized`, `Forbidden`, or an `x509` certificate error.

Causes, most likely first: the control plane or your network path to it is down; your credentials expired; your role lacks permission; the context points at the wrong cluster or CA; the client or server clock is wrong.

Check: show which server address and user the current context uses:

```console
$ kubectl config view --minify
```

Probe the API server's liveness with a short timeout, so the command fails fast instead of hanging:

```console
$ kubectl get --raw='/livez' --request-timeout=5s
```

Fix: a timeout or refused connection means the control plane or the path to it is down, so continue on the hosts and follow [API Server Unreachable](/docs/kubernetes/#api-server-unreachable). `Unauthorized` means renew your credentials, and `Forbidden` means ask for the role you need; neither means the cluster is down. An `x509` error means the wrong context or CA, or a [clock problem](#check-time-when-unrelated-services-fail-together). [Context or Auth Errors](/docs/kubernetes/#context-or-auth-errors) covers each message.

### Several People Changed Things and Nobody Knows What Fixed It

Symptom: the service recovered, but three engineers restarted, scaled, and edited configuration during the same ten minutes.

Cause: no single person owned changes, so effects overlapped and the cause cannot be reconstructed. The fault may return with no record of what cured it.

Check: list the rollout history of each affected workload. It shows only changes to the pod template, such as a new image or environment variable:

```console
$ kubectl -n <namespace> rollout history deployment/<deployment>
```

Scaling, deleting a pod and editing a separate ConfigMap create no revision, so an empty or short history does not mean nobody changed anything. Compare the revisions with the events still retained for the same time window, the API server audit log if your cluster keeps one, and the release or GitOps history, then with the changes in the incident note. A change that appears in those records but not in the note is one that nobody announced.

Fix: name one person who approves every change during the incident (often called the incident commander). Announce each change before you make it, and log it with a timestamp. Everyone else observes and reports.

### The Restart Fixed It, Then It Came Back

Symptom: a restart cleared the errors, and the same failure returned hours later.

Cause: the restart reset a symptom (a full connection pool, a leaked file handle, a stale cache) without touching the cause, and the evidence that would have shown the cause was lost with the old process.

Check: compare the time the failure returned with the restart time and with any interval in the system, such as a cache refresh, a token lifetime, or the time a pool takes to fill. A failure that returns after the same interval each time points at that interval.

Fix: before the next restart, keep the previous container's log (`kubectl logs --previous`), the relevant metrics window, and a thread dump or connection count if the runtime offers one. Record the restart as a mitigation and keep the root-cause question open.

### The Evidence Was Gone Before Anyone Read It

Symptom: by the time someone looks, the crashed pod is replaced, the events have expired, and the journal covers only the current boot.

Cause: the first actions destroyed state: a deleted pod, a rolled-out deployment, or a reboot on a host that keeps its journal only in memory.

Check: list the boots the host's journal still holds:

```console
$ journalctl --list-boots
```

If only the current boot appears on a host that has rebooted before, no older boot is visible in the journals you can read. That fits a journal kept only in memory, but retention limits, a vacuum, or missing read permission give the same result. Check the `Storage=` setting (`systemd-analyze cat-config systemd/journald.conf` prints every file that sets it), whether `/var/log/journal` exists, and the retention settings before you conclude the journal is volatile.

Fix: save the first error before any restart, as step 2 of [the first five minutes](#spend-the-first-five-minutes-in-this-order) says. Copy `describe` output, previous logs, and events into the incident note first. Before the next incident, configure persistent journals and central log shipping; see [Read the Journal](/docs/linux_systemd/#read-the-journal) in the Linux and systemd manual.

### The Team Debugged the Wrong Cluster

Symptom: commands show a healthy system while users report failures, or a change lands somewhere nobody intended.

Cause: the terminal's Kubernetes context or SSH session pointed at another environment.

Check: `kubectl config view --minify` shows the server address the context uses, which you can compare with the affected environment.

Fix: run `kubectl config current-context` at the start of every session and before every change, and show the context in the shell prompt. [The Kubernetes manual](/docs/kubernetes/#choose-the-cluster-and-namespace) covers contexts.

### Every Health Check Is Green but Users Still Fail

Symptom: dashboards and health endpoints report healthy while users get errors.

Cause: the checks test something other than the failing operation. Examples are a `/healthz` endpoint that never touches the database, or a probe from inside the cluster when users come through the entry proxy.

Check: from one affected client, run the health check and the user's operation one after the other. If the health check passes and the operation fails, the check does not cover the failing path.

Fix: reproduce the user's exact operation from the user's side of the network, and compare it with a control. Afterward, add a check that exercises that operation end to end.

### A Diagnostic Command Made the Outage Worse

Symptom: the struggling component degrades further while you investigate.

Cause: an unbounded `kubectl get` across all namespaces against an overloaded API server, a new debug pod that cannot pull its image during a registry outage, or a heavy query against a saturated database.

Check: compare the time the component got worse with the command times in your incident note.

Fix: limit every query by namespace, label, time window, or `--tail`. Use diagnostic pods and tools that already exist. Read state from the cheapest source first, such as the host before the API, and the database's statistics views before ad hoc queries.

### The Team Followed One Theory for an Hour

Symptom: everyone works on "it is DNS" while evidence that does not fit is left unread.

Cause: the first plausible hypothesis became the only one, and observations were read as support instead of tested against a disproof.

Check: read the incident note. If every test in it targets the same hypothesis and none could have proved it wrong, the team is following one theory.

Fix: write down at least two hypotheses, each with the observation that would disprove it. When a test does not match a prediction, drop or revise the theory instead of explaining the result away.

## Quick Reference

The first-response checklist:

1. Confirm the environment, UTC time, and the exact failing operation.
2. Establish the affected scope and a comparable working control.
3. Save the first useful error before restarting anything.
4. Check host pressure, node readiness, and the Service's actual endpoints.
5. Separate DNS, TCP, TLS, authentication, and authorization.
6. Inspect storage and database state without deleting or promoting anything.
7. Test the notification path if detection did not lead to a response.
8. Make one reversible change with a stated prediction.
9. Repeat the original operation and the relevant refusal tests.
10. Record whether recovery is a mitigation or a demonstrated fix.

The first command for each question:

| Question | Command |
| --- | --- |
| Which cluster is this terminal on | `kubectl config current-context` |
| Which server and user does it use | `kubectl config view --minify` |
| Is the API server alive at all | `kubectl get --raw='/livez' --request-timeout=5s` |
| Is the host under pressure | `uptime`, `free -h`, `df -h`, `df -i` |
| What failed on the host | `systemctl --failed --no-pager` |
| Did the kernel log errors | `sudo journalctl -k --since -15min --no-pager` |
| Which process listens on a port | `sudo ss -ltnp 'sport = :<port>'`, or `sudo lsof -nP -iTCP:<port> -sTCP:LISTEN` |
| When did that process start | `ps -o pid,ppid,user,lstart,args -p <pid>` |
| Is it running a binary that was replaced on disk | `sudo readlink /proc/<pid>/exe` (look for `(deleted)`) |
| Which image does a container really run | `docker inspect -f '{{.Image}} {{.State.StartedAt}}' <container>` |
| Does a port accept TCP from here | `timeout 3 bash -c '</dev/tcp/<host>/<port>'` |
| Which boots remain in the journal | `journalctl --list-boots` |
| Are nodes ready | `kubectl get nodes -o wide` |
| Is the API server ready | `kubectl get --raw='/readyz?verbose'` |
| What is wrong with this pod | `kubectl -n <namespace> describe pod <pod>` |
| Why did it crash | `kubectl -n <namespace> logs <pod> -c <container> --previous` |
| What happened recently | `kubectl events -n <namespace>` |
| Does the Service have backends | `kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service>` |
| Is it the resolver or the server | `resolvectl query <name>` against `dig @<server> <name>` |
| Is the identity provider's issuer right | `curl --fail --silent --show-error https://<issuer>/.well-known/openid-configuration` |
| Is the registry reachable | `curl -sS -D - -o /dev/null https://<registry>/v2/` |
| Is a session blocked | `SELECT pid, pg_blocking_pids(pid) FROM pg_stat_activity ...` |
| Is this database node a standby | `SELECT pg_is_in_recovery();` |
| Bypass DNS for one request | `curl --resolve <name>:443:<address> https://<name>/` |
| Is a claim stuck | `kubectl -n <namespace> describe pvc <claim>` |
| Is the clock right | `chronyc tracking`, or `timedatectl timesync-status` with systemd-timesyncd |
| Which pod-template revisions exist | `kubectl -n <namespace> rollout history deployment/<deployment>` |

## Sources

- [Debug Pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/): Pending and crashing pod diagnosis.
- [Pod lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-phase): the Pending phase covers both waiting for a node and setting up containers.
- [Debug Services](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/): selectors, endpoints, and port checks.
- [EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/): the `kubernetes.io/service-name` label, the Endpoints deprecation, and the `ready`, `serving` and `terminating` conditions.
- [Debugging DNS Resolution](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/): in-cluster resolver tests.
- [kubectl events](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_events/): `--for`, `--types`, and `--watch`.
- [kubectl reference](https://kubernetes.io/docs/reference/kubectl/kubectl/): the global `--request-timeout` flag.
- [kubectl rollout history](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_history/): revisions of a workload.
- [Liveness, Readiness, and Startup Probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): what a failing liveness probe does.
- [Kubernetes API health endpoints](https://kubernetes.io/docs/reference/using-api/health-checks/): `/livez`, `/readyz?verbose`, and the deprecated `/healthz`.
- [kube-apiserver reference](https://kubernetes.io/docs/reference/command-line-tools-reference/kube-apiserver/): `--event-ttl` default of one hour.
- [Persistent Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/): claims, binding, and reclaim policy.
- [ss(8)](https://man7.org/linux/man-pages/man8/ss.8.html): listening sockets, owning processes and the `sport` filter.
- [proc_pid_exe(5)](https://man7.org/linux/man-pages/man5/proc_pid_exe.5.html): the `/proc/<pid>/exe` link and its `(deleted)` suffix.
- [systemctl(1)](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html) and [org.freedesktop.systemd1(5)](https://www.freedesktop.org/software/systemd/man/latest/org.freedesktop.systemd1.html): `systemctl show` and the `MainPID`, `ActiveEnterTimestamp`, `FragmentPath` and `DropInPaths` properties.
- [docker container inspect](https://docs.docker.com/reference/cli/docker/container/inspect/) and [docker container ls](https://docs.docker.com/reference/cli/docker/container/ls/): the image a container runs and the format templates.
- [Bash reference manual, redirections](https://www.gnu.org/software/bash/manual/html_node/Redirections.html): `/dev/tcp/<host>/<port>`.
- [journalctl(1)](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html): kernel and unit queries with relative times, and `--list-boots`.
- [journald.conf(5)](https://www.freedesktop.org/software/systemd/man/latest/journald.conf.html): `Storage=` and the retention settings that remove old journal files.
- [chronyc 4.9](https://chrony-project.org/doc/4.9/chronyc.html): `tracking` and `sources` output.
- [timedatectl(1)](https://www.freedesktop.org/software/systemd/man/latest/timedatectl.html): `timesync-status` for hosts that use systemd-timesyncd.
- [PostgreSQL 19 cumulative statistics views](https://www.postgresql.org/docs/19/monitoring-stats.html): `pg_stat_activity`, `pg_stat_replication`, and who can see other sessions.
- [PostgreSQL 19 session information functions](https://www.postgresql.org/docs/19/functions-info.html): `pg_blocking_pids`.
- [PostgreSQL 19 system administration functions](https://www.postgresql.org/docs/19/functions-admin.html): `pg_is_in_recovery`.
- [PostgreSQL 19 connection service file](https://www.postgresql.org/docs/19/libpq-pgservice.html) and [password file](https://www.postgresql.org/docs/19/libpq-pgpass.html): `~/.pg_service.conf`, `~/.pgpass`, and the `0600` permission rule.
- [PostgreSQL 19 predefined roles](https://www.postgresql.org/docs/19/predefined-roles.html): `pg_monitor` and `pg_read_all_stats`.
- [RFC 9110, HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html): meanings of 401, 403, 502, 503, and 504.
- [OCI Distribution Specification](https://github.com/opencontainers/distribution-spec/blob/main/spec.md): the `GET /v2/` endpoint.
- [OpenID Connect Discovery 1.0](https://openid.net/specs/openid-connect-discovery-1_0.html): the `/.well-known/openid-configuration` document.
- [Google SRE Book, Effective Troubleshooting](https://sre.google/sre-book/effective-troubleshooting/) and [Managing Incidents](https://sre.google/sre-book/managing-incidents/): hypothesis testing and single incident command.
