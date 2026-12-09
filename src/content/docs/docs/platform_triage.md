---
title: "Platform Triage Field Manual"
description: "A method for the first hour of a platform failure: find the failing layer, keep the evidence, change one thing, and prove recovery."
sidebar:
  label: "Platform Triage"
  order: 60
---

Download the [Platform Triage PDF](/field-manuals/platform_triage.pdf) for offline use, the [EPUB](/field-manuals/epub/platform_triage.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#platform-triage-field-manual).

## About This Manual

This manual is a method for the first hour of a platform failure: decide what is actually failing, find the layer where it fails, keep the evidence, change one thing, and prove the fix. It follows one request through hosts, the cluster, name resolution, identity, registries, databases, the front door, storage, and time, and gives the single observation at each layer that separates one cause from another. It does not teach each tool in depth. Every layer links to the manual that owns it, and [the Observability manual](/docs/observability/) owns collecting signals and writing queries. It is for the on-call engineer who has authorized read access to the affected environment and a working knowledge of [Linux and systemd](/docs/linux_systemd/) and [Kubernetes](/docs/kubernetes/).

Commands were checked on 2026-12-09 against the Kubernetes 1.37 documentation, the systemd 262 manual pages, the chrony 4.9 documentation, and the PostgreSQL 19 documentation (the views used here are unchanged since PostgreSQL 10). HTTP status meanings follow RFC 9110. Replace `<namespace>`, `<pod>`, `<container>`, `<service>`, `<claim>`, and `<node>` with your own objects. Example names and addresses are placeholders.

## What Triage Is

**Triage** is deciding where to look, and in what order, before you change anything. During an outage the pressure is to act: restart the pod, roll back the release, scale up. Each of those changes the system you are trying to understand, and some destroy the evidence that would have told you the cause.

The method rests on one fact: a request crosses many layers, and a failure in one layer shows up as a symptom in another. A user sees `503 Service Unavailable` from the load balancer. The load balancer is fine; it has no healthy backend. The backend pods are crash-looping because they cannot reach the database. The database refuses connections because its disk is full. The visible symptom is three layers away from the cause.

Five ideas carry the rest of the manual:

- **The failing operation.** One specific thing a specific caller tried that did not work, stated precisely enough to repeat.
- **A control.** A comparable operation that still works. The difference between the two points at the cause.
- **A disprovable hypothesis.** A guess about the cause that predicts an observation you can check, and that the check can prove wrong.
- **Evidence.** Exact errors, bounded logs, and timestamps, kept before anything restarts.
- **A change boundary.** What you may change, what you must not, and how you undo each change.

Each layer of a typical platform has one first check and one manual that owns the details:

| Layer | First Decisive Check | Owning Manual |
| --- | --- | --- |
| Host | Load, memory, disk, inodes, failed units | [Linux and systemd](/docs/linux_systemd/) |
| Cluster | Node conditions, API readiness | [Kubernetes](/docs/kubernetes/) |
| Workload | Pod status, events, previous logs | [Kubernetes](/docs/kubernetes/) |
| Service routing | EndpointSlices behind the Service | [Kubernetes](/docs/kubernetes/) |
| Names | Application resolver against a direct query | [Networking](/docs/networking/), [CoreDNS](/docs/coredns/) |
| Identity | Issuer discovery, token time, 401 against 403 | [Keycloak](/docs/keycloak/), [TLS Certificates](/docs/tls_certificates/) |
| Images | Registry `/v2/` response, exact pull error | [Harbor](/docs/harbor/), [containerd](/docs/containerd/) |
| Database | Connections, blocked sessions, replication | [Databases](/docs/databases/) |
| Front door | Which proxy emitted the error | [NGINX](/docs/nginx/), [HAProxy](/docs/haproxy/), [Traefik](/docs/traefik/) |
| Storage | Claim state and events | [Kubernetes](/docs/kubernetes/), [Longhorn](/docs/longhorn/) |
| Time | Clock offset and selected source | [Linux Hardening](/docs/linux_hardening/) |
| Alerting | Delivery and acknowledgment, not only firing | [Observability](/docs/observability/) |

## Start With the User's Failing Operation

Everything starts from a precise statement of what is broken. Write one sentence that names what should work and what happens instead: the caller, the destination, the time, and the observable failure. "The platform is down" is too broad to choose a next test.

For example: an authenticated browser loads the home page but receives `503` when it requests a report. That points somewhere different from every client failing to resolve a name, or one node failing to pull an image.

Separate scope from cause. Find one affected client and one comparable working client, and compare the same operation on both, not unrelated health endpoints. A successful `ping` does not contradict a failed authenticated application call.

### Spend the First Five Minutes in This Order

Use this order unless the first observation points straight at a layer:

1. Confirm the environment and the current time.
2. Reproduce one bounded failing request.
3. Determine whether the failure affects one client, one service, or many.
4. Check host pressure and cluster readiness on the affected path.
5. Follow the first failing dependency, keeping evidence before any change.

Confirm the Kubernetes context before you inspect or act:

```console
$ kubectl config current-context
```

Record a UTC timestamp for correlating logs across systems:

```console
$ date -u
```

A terminal tab left from yesterday may point at another cluster; check it every time. If the API server is unavailable, continue with host and network observations instead of repeating a list command that cannot complete.

## Make a Hypothesis You Can Disprove

With the failing operation stated, guess at its cause in a form you can test. A useful hypothesis predicts an observation. "DNS is broken" is weak. "The application's resolver times out while a direct query to the same upstream server succeeds" tells you exactly what to compare.

For each hypothesis, record the observation that supports it, the observation that would disprove it, and the least disruptive test between them. Change one variable at a time. If a restart improves the symptom, record that as a recovery, not as a proven cause.

Keep an incident note while you work: command, time, target, result, and your interpretation. Redact credentials and personal data before you share it. An exact error message with a timestamp is worth more than a screenshot of several terminals.

### Set a Change Boundary

Before any repair, name the affected users, the persistent state involved, the rollback, and a second way to reach the system if the change cuts off the first. A routine restart is not low risk when the component is the only identity provider or the only database.

Escalate before destructive storage actions, identity deletion, quorum changes, or promoting a database replica. Protect the part of the platform that still works while you investigate the part that does not.

## Check the Host

Host pressure produces errors in unrelated services at nearly the same time, so check it before you assume an application changed. [The Linux and systemd manual](/docs/linux_systemd/) explains each of these commands and what to do about each result.

Read load and uptime:

```console
$ uptime
```

Load counts processes running or waiting, including those waiting on disk. Compare it with the CPU count from `nproc`. High load with idle CPUs points at storage, not computation.

Read memory availability:

```console
$ free -h
```

Read the `available` column. Used memory alone is not proof of a leak; look for kernel out-of-memory kills before you blame the application.

Read filesystem capacity:

```console
$ df -h
```

Check inodes separately; a filesystem can have free bytes and no free inodes:

```console
$ df -i
```

Check the mount the failing service actually uses. A container's overlay filesystem and its data volume can fill independently.

Read kernel messages from the last 15 minutes of the current boot:

```console
$ sudo journalctl -k --since -15min --no-pager
```

List failed systemd units:

```console
$ systemctl --failed --no-pager
```

Do not delete logs to recover space before you identify what is consuming it and keep the evidence you need. Database write-ahead logs, container layers, and application data each need their own retention procedure.

## Check Cluster Readiness

If the host is healthy, move up to the cluster. Start with the nodes that serve the affected workload. A cluster-wide list maps the scope; it is not a list of things to restart.

Read node status:

```console
$ kubectl get nodes -o wide
```

Read the affected node's conditions and recent events:

```console
$ kubectl describe node <node>
```

Disk pressure, memory pressure, network unavailability, and a missing heartbeat each lead to different next steps. The API shows what the node last reported, which can be stale during a control-plane failure; compare it with what you saw on the host.

Read the API server's readiness checks when your role permits it:

```console
$ kubectl get --raw='/readyz?verbose'
```

A `Forbidden` answer from a diagnostic endpoint means your role lacks access, not that the API is unhealthy. Keep authorization failures, readiness failures, and connection failures apart.

## Tell Pending Pods From Crashing Pods

With the nodes understood, look at the workload. A **Pending** pod was never started on a node; a **crashing** container started and then exited. They have different causes, so name which one you have before you go further. [The Kubernetes manual](/docs/kubernetes/) routes each pod status to its fix.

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

For a Pending pod, tell apart resource shortage, scheduling constraints, unbound storage, and image problems. For a crash, compare the exit reason, the application's last error, and probe behavior. A failing liveness probe restarts the container while the real problem sits in a dependency.

### Keep Events in Their Time Window

Events record what the cluster did to an object. Read the namespace's recent events:

```console
$ kubectl events -n <namespace>
```

Narrow them to one object:

```console
$ kubectl events -n <namespace> --for pod/<pod>
```

Events expire (after one hour by default) and repeated ones are merged. A missing event does not prove an action never happened, and an old warning may not explain current behavior. Match events to the failing request's time.

## Follow a Service to Its Endpoints

A pod can be healthy while traffic still fails to reach it. A Service object can exist and select no ready pods, which breaks routing with no ingress or DNS fault at all.

Read the Service definition:

```console
$ kubectl -n <namespace> get service <service> -o yaml
```

List the EndpointSlices behind it; an empty list means no ready backends:

```console
$ kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service> -o wide
```

Compare the Service's selector with the pods' labels and readiness. Check that the Service's `targetPort` matches the port the application actually listens on. Test from the same network position as the failing caller. A ready endpoint does not prove a network policy allows that caller; use a source you know is allowed to tell selection, transport, and policy apart.

## Split Name Resolution Into Two Tests

When the caller cannot find the service at all, test names next. Ask the resolver the application normally uses, then ask the intended DNS server directly. The difference separates the host's resolver configuration from the server's answer. [The Networking manual](/docs/networking/) owns the full DNS walk.

On a host with systemd-resolved, show which servers each interface uses:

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

Use an existing diagnostic pod that already has the tools. Creating a new pod during a registry outage can fail at the image pull before it tests DNS at all.

Read the pod's resolver configuration:

```console
$ kubectl -n <namespace> exec <pod> -- cat /etc/resolv.conf
```

If `nslookup` is in the image, resolve the cluster's own API Service name:

```console
$ kubectl -n <namespace> exec <pod> -- nslookup kubernetes.default.svc
```

Then query the external name that actually fails. Cluster names can resolve while forwarding to the upstream resolver fails. [The CoreDNS manual](/docs/coredns/) covers the cluster DNS server's logs and configuration once you know which side fails.

## Separate Connection, TLS, Authentication, and Authorization

Names resolve and the service answers, but users are refused. Identity failures need four checks kept apart: can you connect, does TLS verify, are you authenticated, and are you authorized. In HTTP, `401 Unauthorized` means the request lacks valid credentials, and `403 Forbidden` means the server understood the request and refuses it, usually because the identity lacks permission.

Read the identity provider's OpenID Connect discovery document from the expected issuer:

```console
$ curl --fail --silent --show-error https://login.example.internal/.well-known/openid-configuration
```

Compare its `issuer` with the issuer, redirect URI, and audience the application expects. Never paste a user's access token into an online decoder; decode it locally and protect the personal claims inside.

When many tokens become invalid at once, check time before you replace credentials. A signing-key rotation, a stale key cache, or a changed issuer URL also breaks many applications at once. For browser login loops, check whether the browser accepted the session cookie and sent it back to the right origin; a `curl` success does not prove the browser's cookie policy allows the flow. [The Keycloak manual](/docs/keycloak/) and [the OAuth2 Proxy manual](/docs/oauth2_proxy/) cover the provider and proxy sides, and [the TLS Certificates manual](/docs/tls_certificates/) covers chain and name failures.

## Diagnose Registry and Image Failures

When pods cannot start because their images will not pull, the pull itself has several steps: DNS, TCP, TLS, authentication, the manifest, the right CPU architecture, and the layer downloads. Keep the exact error from `kubectl describe pod` before you change the image reference.

Compare the image reference with the intended immutable digest. A tag existing in the registry does not prove that a requested digest or platform variant exists.

Probe the registry's API root without credentials:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://registry.example.internal/v2/
```

The OCI distribution specification defines `GET /v2/`. A `200` or a `401` with an authentication challenge proves the registry is reachable and speaking the protocol. A connection refusal or a TLS error is a different failure. Follow the registry's authentication flow rather than turning off certificate verification.

Check the registry's storage and the node's image filesystem separately. A full node disk fails pulls even while the registry serves other clients normally. [The Harbor manual](/docs/harbor/) and [the containerd manual](/docs/containerd/) cover each side.

## Inspect the Database Without Changing State

When the application reports database errors, look before you touch anything. Use a read-only diagnostic role and a preconfigured `psql` service entry, so passwords stay out of command lines and shell history. [The Databases manual](/docs/databases/) owns the diagnosis of connections, locks, and replication; this section names the three questions to answer first.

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

Idle connections can exhaust the connection limit while the database does little work. Compare application pool sizes and replica counts with the database's limit before you raise it.

Find sessions blocked by another session, without terminating either:

```sql
SELECT pid, pg_blocking_pids(pid) AS blocked_by
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

An empty result can reflect what your diagnostic role is allowed to see. Know its visibility before you conclude nothing is waiting.

Do not promote a standby because one client cannot reach the primary. Establish which node owns the primary role and fence the old one first. Two writable primaries turn an availability incident into divergent data, which is far harder to recover.

## Diagnose the Front Door

When internal checks pass but external users fail, follow the same request through public DNS, TLS, the proxy's route selection, the Service, and the backend. Keep the hostname and path constant and change only the boundary you are testing.

Send a request for the real hostname to one specific address, bypassing DNS for this test only:

```console
$ curl --show-error --resolve app.example.internal:443:192.0.2.20 --cacert lab-root.pem https://app.example.internal/healthz
```

Compare the result with a normal request. `--resolve` is a test, not a DNS repair.

Read gateway errors carefully and find out which proxy produced them. RFC 9110 defines `502 Bad Gateway` as an invalid response from the upstream server, `503 Service Unavailable` as the server being temporarily unable to handle the request (often no healthy backends), and `504 Gateway Timeout` as no timely response from upstream. Read that proxy's own error log before you choose a fix. [The NGINX](/docs/nginx/), [HAProxy](/docs/haproxy/), and [Traefik](/docs/traefik/) manuals each show where.

After a certificate change, test with a fresh connection. Pooled connections can keep working and hide a broken chain or name until they reconnect.

## Inspect Persistent Storage

Stateful workloads fail when their volumes do. A Pending claim may be waiting on topology, a provisioner, a missing storage class, or capacity. A Bound claim does not prove the pod can mount and use it.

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

A class with `volumeBindingMode: WaitForFirstConsumer` leaves claims Pending until a pod that uses them is scheduled. Check that pod's scheduling constraints before you treat the provisioner as broken. For attach or mount failures, read the node's events and the storage driver's controller logs.

:::caution
Deleting a claim, a volume, or a finalizer can destroy data or skip the storage system's cleanup safeguards. Identify the backing storage, its reclaim policy, and a tested recovery path before any destructive action.
:::

If a filesystem is full, decide whether the supported remedy is retention, expansion, or repair. A snapshot is not automatically an independent backup, and the application may need its own consistency procedure. [The Backup and Recovery manual](/docs/backup_recovery/) covers that distinction, and [the Longhorn manual](/docs/longhorn/) covers one storage system in depth.

## Check Time When Unrelated Services Fail Together

Certificates, tokens, leases, logs, and replication all depend on clocks. When several unrelated services fail at once, a shared clock problem is a cheap thing to rule out.

Read chrony's estimate of the clock's offset and its synchronization state:

```console
$ chronyc tracking
```

List time sources and which one is selected:

```console
$ chronyc sources -v
```

A reachable source is not necessarily the selected one, and a selected source is not necessarily accurate. Record the offset, the source, and the time of the last update together.

:::caution
Stepping the clock can disrupt databases, leases, authentication, and running jobs. Do not step time as a reflex. Follow your platform's time-recovery procedure and check dependent services afterward.
:::

At an isolated site, define the reference clock and how long the site may run without it. Reaching a public NTP name is not a time design for a disconnected network. [The Linux Hardening manual](/docs/linux_hardening/) covers time synchronization configuration.

## Read Logs With a Question

Logs answer questions; they do not volunteer causes. Pick a service, a time window, and the event you expect to find before you read.

Read one service's log for the last 15 minutes:

```console
$ journalctl -u <service> --since -15min --no-pager
```

When clocks differ between systems, correlate by request identifiers and ordering as well as timestamps. Keep the original timestamps; never edit evidence to fit a preferred timeline.

A missing log line has several explanations: the request never arrived, the log level filtered it, the process died before flushing, or log collection failed. Check the application's local log before you blame the central log store. [The Observability manual](/docs/observability/) covers querying central logs with LogQL.

## Prove Alert Delivery Separately From Detection

If the outage was found by a user rather than by an alert, the alerting path failed too, and it needs its own triage. An alert rule firing does not prove a person was notified. Trace rule evaluation, routing, grouping, delivery, and receipt, and look for rejected requests and retries at the notification service.

Send a synthetic alert with an obvious test label to an agreed recipient. Confirm delivery and acknowledgment, then resolve it. Never cause a real incident to test the pager.

A **dead man's switch** is an alert that always fires, watched by an outside system that pages when the alert stops arriving. It only works when the watcher shares no failure with what it watches; if both run at the same site, losing the site silences both. Test loss of the heartbeat and loss of the notification path as separate cases.

Give every critical channel a named on-call owner and a response expectation. A delivered message that nobody is responsible for reading is still a failure. [The Observability manual](/docs/observability/) shows how to check Alertmanager routing with `amtool`.

## Make One Repair and Verify Recovery

Once evidence points at a cause, change one thing. Write down the effect you expect before you apply the change, and the result that would show it made things worse. Keep the prior configuration and whatever you need to undo it.

After the change, repeat the original failing operation from an affected client. Also test a neighboring operation, and test that something which should be refused still is if the change touched authorization. A green service status is not proof of recovery.

Watch long enough to cover the relevant retry, cache refresh, or token expiry. A stale cache can make the first request succeed while the fault returns at the next refresh.

If the repair was a mitigation, label it that way. Record the open root-cause question and the condition under which the mitigation must be removed or replaced.

## Write the Incident Note Before Context Disappears

The note is what the next on-call engineer reads, so keep it factual and separate what you saw from what you concluded. Use this structure:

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

## When It Breaks

Triage fails in recognizable ways. Each entry below is a pattern in how a response goes wrong, the reason behind it, and the habit that prevents it.

### Several People Changed Things and Nobody Knows What Fixed It

Symptom: the service recovered, but three engineers restarted, scaled, and edited configuration during the same ten minutes.

Cause: no single person owned changes, so effects overlapped and the cause cannot be reconstructed. The fault may return with no record of what cured it.

Fix: name one person who approves every change during the incident, announce each change before making it, and log it with a timestamp. Others observe and report.

### The Restart Fixed It, Then It Came Back

Symptom: a restart cleared the errors, and the same failure returned hours later.

Cause: the restart reset a symptom (a full connection pool, a leaked file handle, a stale cache) without touching the cause, and the evidence that would have shown the cause died with the old process.

Fix: before the next restart, keep the previous container's log (`kubectl logs --previous`), the relevant metrics window, and a thread dump or connection count if the runtime offers one. Record the restart as a mitigation and keep the root-cause question open.

### The Evidence Was Gone Before Anyone Read It

Symptom: by the time someone looks, the crashed pod is replaced, the events have expired, and the journal only covers the current boot.

Cause: the first actions destroyed state: a deleted pod, a rolled deployment, a reboot on a host without persistent journal storage.

Fix: make "save the first error" step 3 of every response. Copy `describe` output, previous logs, and events into the incident note first. Configure persistent journals and central log shipping before the next incident; see [the Linux and systemd manual](/docs/linux_systemd/).

### The Team Debugged the Wrong Cluster

Symptom: commands show a healthy system while users report failures, or a change lands somewhere nobody intended.

Cause: the terminal's Kubernetes context or SSH session pointed at another environment.

Fix: run `kubectl config current-context` at the start of every session and before every change, and put the context in the shell prompt. [The Kubernetes manual](/docs/kubernetes/) covers contexts.

### Every Health Check Is Green but Users Still Fail

Symptom: dashboards and health endpoints report healthy while users get errors.

Cause: the checks test something other than the failing operation, such as a `/healthz` that never touches the database, or a probe from inside the cluster when users come through the front door.

Fix: reproduce the user's exact operation from the user's side of the network, and compare it with a control. Afterward, add a check that exercises that operation end to end.

### A Diagnostic Command Made the Outage Worse

Symptom: the struggling component degrades further while you investigate.

Cause: an unbounded `kubectl get` across all namespaces against an overloaded API server, a new debug pod that cannot pull its image during a registry outage, or a heavy query against a saturated database.

Fix: bound every query by namespace, label, time window, or `--tail`. Use diagnostic pods and tools that already exist. Read state from the cheapest source first, such as the host before the API, and the database's statistics views before ad hoc queries.

### The Team Chased One Theory for an Hour

Symptom: everyone works on "it is DNS" while evidence that does not fit piles up unread.

Cause: the first plausible hypothesis became the only one, and observations were read as support instead of tested against a disproof.

Fix: write down at least two hypotheses with the observation that would disprove each. When a test does not match a prediction, drop or revise the theory instead of explaining the result away.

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
| Is the host under pressure | `uptime`, `free -h`, `df -h`, `df -i` |
| What failed on the host | `systemctl --failed --no-pager` |
| Kernel errors | `sudo journalctl -k --since -15min --no-pager` |
| Are nodes ready | `kubectl get nodes -o wide` |
| Is the API server ready | `kubectl get --raw='/readyz?verbose'` |
| Why is this pod unhappy | `kubectl -n <namespace> describe pod <pod>` |
| Why did it crash | `kubectl -n <namespace> logs <pod> -c <container> --previous` |
| What happened recently | `kubectl events -n <namespace>` |
| Does the Service have backends | `kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service>` |
| Is it the resolver or the server | `resolvectl query <name>` against `dig @<server> <name>` |
| Is the registry reachable | `curl -sS -D - -o /dev/null https://<registry>/v2/` |
| Is a session blocked | `SELECT pid, pg_blocking_pids(pid) FROM pg_stat_activity ...` |
| Bypass DNS for one request | `curl --resolve <name>:443:<address> https://<name>/` |
| Is a claim stuck | `kubectl -n <namespace> describe pvc <claim>` |
| Is the clock right | `chronyc tracking` |

## Sources

- [Debug Pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/): Pending and crashing pod diagnosis.
- [Debug Services](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/): selectors, endpoints, and port checks.
- [EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/): the `kubernetes.io/service-name` label and the Endpoints deprecation.
- [Debugging DNS Resolution](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/): in-cluster resolver tests.
- [kubectl events](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_events/): `--for`, `--types`, and `--watch`.
- [Kubernetes API health endpoints](https://kubernetes.io/docs/reference/using-api/health-checks/): `/readyz?verbose` and the deprecated `/healthz`.
- [kube-apiserver reference](https://kubernetes.io/docs/reference/command-line-tools-reference/kube-apiserver/): `--event-ttl` default of one hour.
- [Persistent Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/): claims, binding, and reclaim policy.
- [journalctl(1)](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html): kernel and unit queries with relative times.
- [chronyc 4.9](https://chrony-project.org/doc/4.9/chronyc.html): `tracking` and `sources` output.
- [PostgreSQL 19 cumulative statistics views](https://www.postgresql.org/docs/19/monitoring-stats.html): `pg_stat_activity` and `pg_stat_replication`.
- [PostgreSQL 19 session information functions](https://www.postgresql.org/docs/19/functions-info.html): `pg_blocking_pids`.
- [RFC 9110, HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html): meanings of 401, 403, 502, 503, and 504.
- [OCI Distribution Specification](https://github.com/opencontainers/distribution-spec/blob/main/spec.md): the `GET /v2/` endpoint.
- [OpenID Connect Discovery 1.0](https://openid.net/specs/openid-connect-discovery-1_0.html): the `/.well-known/openid-configuration` document.
- [Google SRE Book, Effective Troubleshooting](https://sre.google/sre-book/effective-troubleshooting/) and [Managing Incidents](https://sre.google/sre-book/managing-incidents/): hypothesis testing and single incident command.
