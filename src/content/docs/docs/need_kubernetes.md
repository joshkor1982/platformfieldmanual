---
title: "Do You Need Kubernetes? Field Manual"
description: "Decide whether a system should run on Kubernetes, on something simpler, or on a small middle ground, and write the decision down with the point at which you will choose again."
sidebar:
  label: "Do You Need Kubernetes?"
  order: 3
---

Download the [Do You Need Kubernetes? PDF](/field-manuals/need_kubernetes.pdf) for offline use, the [EPUB](/field-manuals/epub/need_kubernetes.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#do-you-need-kubernetes-field-manual).

:::tip
**Decide in five minutes.** Answer each question yes or no, then count the yes answers. A service is a program you build, deploy and version on its own schedule.

1. Do you run more than about ten services?
2. Do two or more teams deploy to the same machines?
3. At one site, does the work need more than three or four machines?
4. Do at least two people have time set aside to run, upgrade and restore a cluster?
5. Would each cluster sit inside one site, on a reliable local network?
6. Must capacity grow and shrink with load without a person acting?
7. Do you need rolling deploys, and work that restarts on another machine when one fails?
8. Must several teams or customers share machines and stay isolated from each other?
9. Does your team already run Kubernetes, or can you hire people who do?
10. Can you name a problem Kubernetes solves for you this year, beyond a wish to use it?

**Read the answers.** The questions surface requirements and operating constraints; they are not a validated scoring method. As a rough heuristic, 0 to 3 yes answers point to one host with Compose or Podman, or a few hosts managed with Ansible; 4 to 6 point to K3s, a managed Kubernetes service or Nomad; 7 to 10 make Kubernetes worth evaluating. A no to question 10 outweighs any count. Before you decide, name the problem Kubernetes must solve, compare it with the simpler options, and record the cost and recovery requirements.

**Three answers override the count.** If a customer or program requires Kubernetes, the answer is yes. If question 4 is no, do not run your own control plane. If question 5 is no and a site must keep working while its link is down, give that site its own setup instead of stretching one cluster across the link.
:::

## About This Manual

This manual covers what a Kubernetes cluster costs to own, five alternatives, when Kubernetes is the right answer, how to keep a later move cheap, and how to record the decision. It does not teach Kubernetes; [the Kubernetes manual](/docs/kubernetes/) does that, and [the Platform Engineering manual](/docs/platform_engineering/) covers platform strategy. There is nothing to deploy here. To set up what you choose, use the deploy sections of [the Docker](/docs/docker/#deploy-docker), [Podman](/docs/podman/#deploy-podman), [Kubernetes](/docs/kubernetes/#deploy-a-workload) and [Bare Metal and Hypervisors](/docs/bare_metal_hypervisors/#deploy-cluster-api) manuals. If you must answer today, use the checklist above, then read [Total Cost of Running Kubernetes](#total-cost-of-running-kubernetes). If an earlier choice is causing pain now, start at [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against **Kubernetes 1.37** (newest patch 1.37.4, released 2026-12-08), **K3s v1.37.3+k3s1**, **Nomad 2.1.1** (released 2026-10-29), **Podman 6.2.1** and **Kompose 1.39.0** (released 2026-11-24). Release dates, support windows, licenses and defaults were checked against the official project pages on 2026-12-13. Support dates move with every release, so check the release pages before you act on one.

## Common Kubernetes Adoption Failures

Most manuals in this library assume Kubernetes. They do not ask whether a system should run on it at all. Two failures are common. A small team adopts Kubernetes for a handful of services and spends more time on the cluster than on the product. Another team keeps everything on one hand-built server, and one disk failure stops the business. Neither is a failure of the tool. Both are decisions made without counting the cost, or without a point at which to decide again.

## Total Cost of Running Kubernetes

Kubernetes runs containers across a group of machines called a cluster. The control plane stores the desired state and acts on it: the API server, the scheduler that places work on machines, the controllers that repair drift, and etcd, the database that holds all cluster state. The nodes are the machines that run your containers. Kubernetes is free open source software. Its cost is the work to keep a cluster current, secure and recoverable, and that work is about the same for three services as for three hundred.

### Upgrades Never Stop

Kubernetes ships a new minor version (1.36, 1.37 and so on) about three times a year. The project maintains the three newest minor versions. Each gets about 14 months of patch support: 12 months of normal support, then 2 months of maintenance mode for security and critical fixes. Patches arrive about once a month. On 2026-12-13 the supported lines were:

| Minor Version | Newest Patch | End of Life |
| --- | --- | --- |
| 1.37 | 1.37.4 | 2027-10-28 |
| 1.36 | 1.36.8 | 2027-06-28 |
| 1.35 | 1.35.12 | 2027-02-28 |

The arithmetic matters. Three minor versions arrive each year, and a kubeadm cluster cannot skip one: 1.35 goes to 1.36, then to 1.37. To stay supported, you move about three minor versions a year, one step at a time. Each step can remove an API your manifests still use; [the Kubernetes manual](/docs/kubernetes/#deprecations-to-handle-before-you-upgrade) shows how to find them. A managed service such as Amazon EKS, Google Kubernetes Engine or Azure Kubernetes Service upgrades the control plane for you. You still upgrade nodes and add-ons, and each provider retires old versions on its own calendar.

### Certificates and Cluster State Need Care

Cluster components prove their identity with TLS certificates. Client certificates that kubeadm creates expire after one year, and kubeadm renews them during each control plane upgrade. A cluster nobody upgrades for a year can lock its administrators out. etcd holds every object in the cluster. It needs snapshots, a tested restore, space management and a healthy majority of members; [the etcd manual](/docs/etcd/#back-up-and-restore-with-snapshots) covers that work. Lose etcd without a backup and you lose the cluster's state.

### A Real Cluster Needs Add-Ons

A fresh cluster runs pods and little else. A cluster that serves users needs add-ons, and each one has its own releases, upgrade notes and security fixes:

| Job | Manuals in This Library |
| --- | --- |
| Pod networking (CNI, the Container Network Interface plugin) | [Cilium](/docs/cilium/) |
| Routing outside traffic in (Ingress or Gateway API) | [Traefik](/docs/traefik/), [Envoy](/docs/envoy/) |
| Issuing TLS certificates | [cert-manager](/docs/cert_manager/) |
| Volumes that survive restarts | [Longhorn](/docs/longhorn/), [Rook](/docs/rook/) |
| Metrics, logs and traces | [Prometheus](/docs/prometheus/), [Grafana](/docs/grafana/), [Fluent Bit](/docs/fluent_bit/) |
| Blocking unsafe configuration | [Kyverno](/docs/kyverno/), [OPA](/docs/opa/) |
| Backup outside the cluster | [Velero](/docs/velero/) |
| Applying changes from Git | [Argo CD](/docs/argocd/), [Flux](/docs/flux/) |

Add-ons also end. Ingress NGINX, a widely used ingress controller, was retired in March 2026. It gets no more releases or security fixes, and teams that used it had to plan and test a migration. Count each add-on as a small product you own.

### People and Skills

A cluster needs people who can upgrade it, restore etcd, and debug a network plugin while users wait. Plan for at least two, so the cluster does not depend on one person. If nobody has these skills yet, count training time or a managed service as part of the cost. Kubernetes skills are common and transfer between employers, which helps when you hire.

### Sites, Network Splits and Quorum

etcd accepts a change only when more than half of its members agree. That majority is quorum: 2 of 3 members, or 3 of 5. [The etcd manual](/docs/etcd/#quorum-how-many-members-must-agree) explains the math. Quorum makes a stretched cluster fragile. A stretched cluster has control plane members at different sites, joined by a wide-area link.

A concrete case: three control plane members, one at each of sites A, B and C. The figure shows this case. The link to site C drops. Sites A and B hold 2 of 3 votes and keep working. Site C holds 1 of 3, so nothing there can change: no deploys and no rescheduling. Containers already running at site C keep running. Ordinary pods tolerate an unreachable node for 300 seconds unless configured otherwise; after that, the control plane at A and B can evict site C's pods, and a workload controller such as a Deployment creates replacements at A and B if they have room. DaemonSet pods tolerate an unreachable node indefinitely, and detection time, scheduling and storage all affect how fast recovery really is. Now put two members at a main site and one at a remote site. If the main site loses power, the remote member holds 1 of 3 votes, and the cluster stops accepting changes everywhere.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/need_kubernetes-light.svg" alt="One Kubernetes cluster stretched across three sites, A, B and C, in three lanes, with one control plane member and its etcd vote at each site. The members keep etcd in step over the wide-area link. The link to site C drops. Sites A and B still hold 2 of 3 votes, a majority, so they keep working and accept changes. Site C holds 1 of 3 votes, so its member is frozen: no deploys and no rescheduling. The workers at site C keep running their pods. After the default 300-second toleration for an unreachable node expires, the control plane at A and B can evict site C's pods, and their workload controllers create replacements at sites A and B if they have room." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/need_kubernetes-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>The two sites that can still reach each other hold the majority and keep working. Site C keeps its running pods but can change nothing until the link returns.</figcaption>
</figure>

The rule: when a site must keep operating while its link is down, give it its own independent control plane, one host or one small cluster each. A single cluster can span well-connected failure zones within a region, but design its quorum, API endpoints, storage and workload placement for the failures it must survive; the Kubernetes guidance on running in multiple zones recommends spreading control plane members across at least three zones. [The Edge Hardware manual](/docs/edge_hardware/) covers the hardware at those sites.

## The Alternatives and When Each One Wins

With the cost of a cluster counted, compare what else can run your containers.

### One Host With Docker Compose or Podman

Docker Compose describes a group of containers in one YAML file. A restart policy such as `unless-stopped` restarts a container when it exits and when Docker starts at boot. Podman runs containers without a background daemon. Its Quadlet feature turns a short `.container` file into a systemd service, so systemd, the Linux service manager, starts the container at boot and restarts it on failure. See [the Docker manual](/docs/docker/#with-docker-compose), [the Podman manual](/docs/podman/#run-containers-at-boot-with-quadlet) and [the Linux and systemd manual](/docs/linux_systemd/).

- **Pick it when** one machine holds the load with room to spare ([the Capacity Math manual](/docs/capacity_math/) shows how to check), when hours of downtime after a hardware failure are survivable, or when a site is disconnected for long periods. One host has no quorum to lose.
- **Outgrow it when** the load no longer fits one machine, when a host outage is no longer acceptable, or when you copy the same files to many hosts by hand.

The host is a single point of failure, so keep its files in Git and test a rebuild from Git and backup.

### A Few Hosts Managed With Ansible

Several virtual machines or servers each run containers or packages under systemd. Ansible playbooks describe the state each host should have and apply it over SSH. A load balancer in front spreads traffic and skips a host that fails its health check. See [the Ansible manual](/docs/ansible/), [the Choosing Your Automation Layer manual](/docs/automation_layer/) and [the HAProxy manual](/docs/haproxy/).

- **Pick it when** you need redundancy across two to about ten hosts, each service has a fixed home, and the team knows Linux well.
- **Outgrow it when** your playbooks start to decide which host runs what (you are writing a scheduler), when a rolling deploy has become a long script, or when moving work off a failed host takes too long by hand.

### HashiCorp Nomad

Nomad is a workload scheduler: it places work on a group of machines and moves it when a machine fails. It runs as a single binary. Its task drivers run containers, plain binaries, Java applications and virtual machines. Each region runs three or five servers that agree through Raft, a protocol in which a majority must agree before a change is accepted. So the servers need quorum in the same way etcd does. Regions share no state, so a failure in one region stays there. The `disconnect` block in a job, available since Nomad 1.8, sets how long work on a client that lost its servers keeps running before Nomad replaces it. This library has no Nomad manual; use the [Nomad documentation](https://developer.hashicorp.com/nomad/docs).

Check the license first. Since version 1.7.0, Nomad uses the Business Source License 1.1, and the licensor is IBM. Production use is allowed, except offering Nomad to third parties as a hosted or embedded product that competes with the licensor's paid versions. Each release becomes Mozilla Public License 2.0 four years after publication. Ask your legal team whether the terms fit.

- **Pick it when** you run containers and non-container work and want one scheduler for both, or want scheduling across machines with fewer parts than Kubernetes.
- **Rule it out when** you need tools that exist only for Kubernetes, such as [Helm](/docs/helm/) charts and operators (controllers that install and run software such as databases), when you cannot hire for it, or when the license does not fit your product.

### A Managed Platform or Serverless Service

A cloud provider can run the machines for you. AWS Fargate, Google Cloud Run and Azure Container Apps run containers with no nodes for you to manage. Function services such as AWS Lambda run code in response to events. Cloud Run and Lambda scale to zero when idle. The [AWS](/docs/aws/#the-same-service-on-each-cloud), [Google Cloud](/docs/gcp/#the-same-service-on-each-cloud) and [Azure](/docs/azure/#the-same-service-on-each-cloud) manuals map matching services across the three clouds.

- **Pick it when** the system already lives in that cloud and always has a link to it, the team would rather pay for operations than staff them, or traffic comes in bursts.
- **Outgrow it when** steady high load makes per-use billing cost more than your own machines, when the system must run disconnected or on your own hardware, or when provider limits block a feature.

### K3s or Another Small Distribution

K3s is a certified Kubernetes distribution in one binary under 100 MB. A single K3s server stores its state in SQLite by default, so a one-node cluster has no etcd quorum to manage. For high availability, K3s runs embedded etcd on an odd number of servers, at least three. K3s is a CNCF (Cloud Native Computing Foundation) sandbox project. [The Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/#pick-a-kubernetes-distribution) compares it with k0s, MicroK8s and others.

K3s is still Kubernetes, with the same release cadence and upgrade arithmetic. What shrinks is the install and the number of parts. Manifests, Helm charts and skills work unchanged.

- **Pick it when** you need the Kubernetes API (a mandate, a chart, an operator) on small hardware, or each edge site gets its own one-node or three-node cluster ([the Edge Hardware manual](/docs/edge_hardware/#join-an-edge-node-with-k3s) shows how to join nodes).
- **Reassess it when** you need a managed control plane, a feature K3s leaves out, or a support arrangement your present installation does not provide. Commercial K3s support exists, so compare its supported versions and configurations before you treat a change of distribution as necessary. If you do move, it is a change of distribution, not a rewrite.

### Compare the Options

"Survives a network split" means work keeps running and can still be changed on each side of a broken link.

| Option | Typical Size | Moves Work When a Machine Fails | Survives a Network Split | Upgrade Work |
| --- | --- | --- | --- | --- |
| One host, Compose or Podman | 1 machine | No, restarts on the same host | Yes, nothing to split | OS, container engine |
| Hosts with Ansible | 2 to about 10 | No, by hand or script | Yes, hosts are independent | OS, engine, playbooks |
| Nomad | Many | Yes | Clients keep running; servers need quorum in a region | Servers and clients |
| Managed or serverless | Provider's | Yes | No, needs the provider | Mostly the provider's |
| K3s per site | 1 to a few per site | Yes, while the server and spare capacity remain; local volumes can pin a workload. Control plane HA with embedded etcd needs at least 3 servers | Yes, one cluster per site | Kubernetes cadence |
| Full Kubernetes | Many | Yes | The majority side keeps changing state; isolated sites need their own clusters to stay autonomous | Cluster and every add-on |

## Kubernetes Adoption Criteria

This manual is not an argument against Kubernetes. For many systems it is the best choice, and its costs are worth paying. Kubernetes is the right answer when several of these are true:

- **Many services and many teams.** Every team gets the same deploy API, health checks and rollback.
- **A platform team exists.** People whose job is the cluster absorb the upgrade and add-on work, so product teams do not.
- **Many machines.** The scheduler packs work onto machines and moves it when one fails. By hand, that work grows with every machine.
- **Standard tooling and hiring.** Kubernetes is a vendor-neutral standard. Documentation, training and skills carry over between teams and employers.
- **The ecosystem matters.** Operators, GitOps tools (which apply the state stored in Git to the cluster) such as [Argo CD](/docs/argocd/), and [node autoscaling](/docs/cluster_autoscaling/) exist for Kubernetes first.
- **Tenants share machines.** Namespaces, quotas and policy give each team or customer a boundary; [the Multi-Tenancy manual](/docs/multi_tenancy/) shows how far it goes.
- **A customer, program or platform requires it.** The decision is made. Spend your effort on running it cheaply: a managed control plane where you have a link, only the add-ons you need, and upgrades on a fixed schedule.

## Signs You Have Outgrown the Simple Option

A simple setup that works is not a problem. Watch for these signs that it has stopped working:

- You write scripts that decide which host runs which service.
- A deploy needs a maintenance window because you cannot replace containers one at a time.
- A host failure causes hours of outage and a manual recovery.
- The load is larger than the largest machine you can use.
- Several teams wait in line to edit one Compose file or playbook.
- Hosts that should be identical slowly differ from each other.

Two or more of these signs mean it is time to run the checklist again.

## Move Later Without a Rewrite

These habits cost little on one host, and they make a later move to Nomad or Kubernetes a change of packaging, not of code.

- **Ship containers from the first day.** Every option in this manual runs container images.
- **Put configuration in environment variables**, and secrets in files or a secret store. Every option passes both.
- **Give each service a health endpoint**, such as `/health`. Compose health checks, Quadlet `HealthCmd` and Kubernetes probes all call it.
- **Keep services stateless.** Store state in a database or object storage, so a service can run on any machine.
- **Exit cleanly on SIGTERM.** SIGTERM is the signal that asks a process to stop. Docker, systemd and Kubernetes all send it first, then send SIGKILL, which ends the process at once, after a grace period.
- **Retry connections at startup.** Kubernetes has no start-order setting like Compose's `depends_on`.
- **Write logs to standard output**, so every platform can collect them.

### Map a Compose File to Kubernetes

A Compose file written with these habits is a fair starting point for Kubernetes manifests. This one runs a web service and a database, with a health check, restart policies, a secret and a named volume. `POSTGRES_DB` makes the database image create the `shop` database, but only when it initializes an empty volume. The web service's database credentials are left out to keep the mapping short; in a real file, pass them the way your application reads them, for example as a second secret:

```yaml
services:
  web:
    image: registry.example.test/shop/web:1.4.0
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgres://db:5432/shop
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8080/health"]
      interval: 30s
      timeout: 5s
      retries: 3
  db:
    image: docker.io/library/postgres:17
    restart: unless-stopped
    environment:
      POSTGRES_DB: shop
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    secrets:
      - db_password
    volumes:
      - db-data:/var/lib/postgresql/data
volumes:
  db-data:
secrets:
  db_password:
    file: ./db_password.txt
```

Check the file. The command prints nothing when the file is valid:

```console
$ docker compose config --quiet
```

Each Compose key has a Kubernetes counterpart:

| Compose | Kubernetes |
| --- | --- |
| A service such as `web` | A Deployment for the pods, plus a Service for a stable name |
| `ports` | A Service, plus an Ingress or Gateway API route for outside traffic |
| `environment` | `env` in the container spec, or a ConfigMap |
| `secrets` | A Secret mounted as a file |
| `healthcheck` | A readiness, liveness or startup probe, chosen by what the check proves |
| `restart: unless-stopped` | Deployment pods use `restartPolicy: Always`, and the controller keeps the requested replica count. To stop the workload on purpose, change its desired state, for example by scaling to zero replicas |
| Named volume `db-data` | A PersistentVolumeClaim, usually with a StatefulSet |

Translate each health check by its purpose. A readiness probe takes a pod out of traffic; a liveness probe restarts its container. A dependency outage can make a service unready without making a restart useful, so use a liveness probe only for a condition that restarting that container fixes.

Kompose, a Kubernetes project tool, converts a Compose file into manifests. Its documentation says the result is not always one-to-one, so read and test what it writes:

```console
$ kompose convert -f compose.yaml
```

Podman can also write running containers out as Kubernetes YAML; see [the Podman manual](/docs/podman/#run-kubernetes-yaml-without-a-cluster).

## Write the Decision Down

A decision that lives only in memory gets argued again in every meeting. An architecture decision record (ADR) is a short file in the repository that records one decision: the situation, the choice, what it costs, and when you will look again. That last part is the one teams forget. A revisit trigger turns "we chose simple" into "we chose simple until this happens". Where a trigger is measurable, such as the number of services, [the Executable Standards manual](/docs/executable_standards/) shows how to turn it into a check that runs on every change.

The template:

```markdown
# ADR <number>: <decision in a few words>
Status: <proposed | accepted | replaced by ADR <number>>  Date: <YYYY-MM-DD>

## Context
<The system, its size, the team, the sites and the constraints.>
## Decision
<What you chose, in one or two sentences.>
## Consequences
<What gets easier, what gets harder, what you now must do.>
## When We Will Revisit
<Measurable triggers, and a review date even if no trigger fires.>
```

Filled in for a generic example:

```markdown
# ADR 0001: Run each site on Podman with systemd, not Kubernetes
Status: accepted  Date: 2026-12-13

## Context
A team of four runs five services at six remote sites, one server each.
Site links drop often, sometimes for days. Nobody on the team has run a
Kubernetes cluster, and no customer requires one.
## Decision
Each site runs its services as Podman containers defined in Quadlet files,
so systemd starts them at boot and restarts them on failure. Ansible pushes
files and images to a site whenever its link is up.
## Consequences
- A site keeps working through any link outage; it depends on nothing remote.
- No failover inside a site. A server failure stops that site until a spare
  is in place. Keep one spare per two sites; rehearse a rebuild quarterly.
- Upgrade work is the operating system and Podman. No Kubernetes skills needed.
## When We Will Revisit
- A site needs more than one server, or we run more than ten services.
- A second team deploys, or a customer requires Kubernetes.
- Otherwise at the review on 2027-12-13.
If a trigger fires, repeat the comparison against the new requirement.
Test the smallest option that meets each site's capacity, availability
and staffing needs, then record the new decision.
```

## Failure Modes and Fixes

Each entry gives the likely cause, how to tell causes apart, and the fix.

### We Adopted Kubernetes and Spend All Our Time on the Platform

Likely causes, in order: a self-run control plane for a small system, more add-ons than the system needs, and upgrades that fell behind. Track for one month the hours spent on the platform against the hours spent on the product. List every add-on with its version and the newest supported version. Compare the cluster's version with the supported lines on the Kubernetes releases page:

```console
$ kubectl version
```

Fix: move the control plane to a managed service where you have a link, remove add-ons that no checklist answer needs, and upgrade on a fixed schedule. If the checklist now scores 0 to 3, move small, stable services to a simpler option and record that in an ADR.

### Our Single Host Fell Over and Took Everything With It

The cause is a single point of failure with no tested way back. Ask two questions. Is every Compose file, Quadlet file and setting in Git? When did someone last restore the data to a different machine, and how long did it take? A "no" or a "never" is the cause.

Fix: keep configuration in Git, back up the data, and rehearse a timed rebuild on spare hardware; [the Backup and Recovery manual](/docs/backup_recovery/) covers restore tests. If the rebuild is still slower than users accept, add a second host behind a load balancer, or move to a scheduler.

### A Network Split Took Down Every Site

Likely causes: a cluster stretched across sites, so the cut-off side lost quorum, or a central service that every site needs, such as an image registry, DNS or sign-in. Find where the control plane members run. If they sit at more than one site, the cluster is stretched:

```console
$ kubectl get nodes -l node-role.kubernetes.io/control-plane -o wide
```

If the control plane sits at one site, list what each remote site pulls from the main site to start: images, DNS answers, sign-in tokens.

Fix: give each site its own setup, with images, configuration and name resolution kept at the site. Let the main site collect data and push updates when links are up, but never sit in the path that keeps a site running.

### We Cannot Hire Anyone Who Knows Our Homegrown Setup

The cause is a private platform built from custom scripts, with no public documentation and no hiring pool. To tell it apart from a training gap, give a new engineer one week and the written documentation, and ask them to ship a small change. List every part with no documentation outside your team.

Fix: replace custom parts with standard tools (Compose, Quadlet, Ansible, Nomad or Kubernetes), and write runbooks and ADRs for what remains. This is a real reason to adopt Kubernetes: its skills are common in the hiring market, and a custom scheduler's skills are not.

## Quick Reference

The checklist in short form. Each yes points toward Kubernetes: (1) more than about ten services; (2) two or more teams on the same machines; (3) more than three or four machines at a site; (4) two people with time to run and upgrade a cluster; (5) each cluster inside one site; (6) capacity must follow load automatically; (7) rolling deploys and failover between machines; (8) isolated tenants share machines; (9) Kubernetes skills on hand or in reach; (10) a named problem Kubernetes solves this year.

The counts below are this manual's rough heuristic, a starting point for discussion rather than a decision rule:

| Result | Meaning |
| --- | --- |
| 0 to 3 yes | Look first at one host with Compose or Podman, or hosts with Ansible |
| 4 to 6 yes | Look at K3s, a managed Kubernetes service, or Nomad |
| 7 to 10 yes | Kubernetes is worth evaluating |
| No to question 10 | Outweighs any count |
| Required by a customer or program | Yes, whatever the count |
| No to question 4 | No self-run control plane |
| No to question 5 | One independent setup per site that must run through a link outage |

| Fact (checked 2026-12-13) | Value |
| --- | --- |
| Kubernetes minor releases | About three a year; newest three supported |
| Patch support per minor version | About 14 months (12 normal, 2 maintenance) |
| Skipping a minor version with kubeadm | Not supported |
| kubeadm client certificates | 1 year, renewed on control plane upgrade |
| etcd quorum | More than half: 2 of 3, 3 of 5 |
| Pods on an unreachable node | Default toleration of 300 seconds, then eviction; replacement depends on the controller and free capacity (DaemonSets differ) |
| K3s high-availability servers | Odd number, at least three |
| Nomad servers per region; license | Three or five; Business Source License 1.1 |

## Sources

- [Kubernetes Releases](https://kubernetes.io/releases/): supported minor versions, newest patches and end-of-life dates.
- [Kubernetes Patch Releases](https://kubernetes.io/releases/patch-releases/): about 14 months of support and the monthly patch cadence.
- [Kubernetes Release Cycle](https://kubernetes.io/releases/release/): about three releases a year.
- [Upgrading kubeadm Clusters](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-upgrade/): skipping minor versions is not supported.
- [Certificate Management with kubeadm](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/): one-year client certificates and renewal on upgrade.
- [Taints and Tolerations](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/): the default 300-second toleration for unreachable and not-ready nodes, and the DaemonSet exception.
- [Running in Multiple Zones](https://kubernetes.io/docs/setup/best-practices/multiple-zones/): one cluster across failure zones in a region, with control plane replicas in at least three zones.
- [Liveness, Readiness and Startup Probes](https://kubernetes.io/docs/concepts/workloads/pods/probes/): what each probe type does.
- [SUSE Rancher Prime: K3s](https://documentation.suse.com/en-us/cloudnative/k3s/): the commercially supported K3s offering.
- [PostgreSQL image on Docker Hub](https://hub.docker.com/_/postgres): `POSTGRES_DB` and initialization of an empty data directory.
- [Ingress NGINX Retirement](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/): retirement in March 2026.
- [etcd FAQ](https://etcd.io/docs/v3.6/faq/): quorum, odd member counts, partitions and members spread across data centers.
- [Podman Quadlet reference](https://docs.podman.io/en/latest/markdown/podman-systemd.unit.5.html): Quadlet files, `[Container]` keys and boot start.
- [Compose services reference](https://docs.docker.com/reference/compose-file/services/): restart policies and `depends_on`.
- [What Is Nomad](https://developer.hashicorp.com/nomad/docs/what-is-nomad) and [Nomad Architecture](https://developer.hashicorp.com/nomad/docs/architecture): workloads, servers per region, Raft and independent regions.
- [Nomad disconnect block](https://developer.hashicorp.com/nomad/docs/job-specification/disconnect): work on a client that loses its servers.
- [Nomad LICENSE](https://github.com/hashicorp/nomad/blob/main/LICENSE) and [releases](https://github.com/hashicorp/nomad/releases): Business Source License 1.1 terms and version 2.1.1.
- [K3s documentation](https://docs.k3s.io/) and [K3s embedded etcd](https://docs.k3s.io/datastore/ha-embedded): binary size, SQLite default, odd server count.
- [K3s on the CNCF site](https://www.cncf.io/projects/k3s/): sandbox maturity level.
- [Kompose](https://kompose.io/) and [Kompose releases](https://github.com/kubernetes/kompose/releases): the convert command, its one-to-one warning, and version 1.39.0.
