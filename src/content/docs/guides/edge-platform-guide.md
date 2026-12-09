---
title: The Edge Platform Guide
description: How to build a platform for an estate the internet cannot reach, from substrate to delivery to promotion, in one read.
sidebar:
  order: 1
  badge: { text: 'solid', variant: 'success' }
---

This guide assembles the site's blog posts and tutorials into one argument: how to build a
platform for a small estate of machines in places with no reliable network, no resident
operator, and no tolerance for software nobody can account for. It is written to be read
whole, start to finish, by an engineer who has run systems but not this kind.

## Terms

Plain words first, because the field is thick with jargon.

| Term | What it means here |
|---|---|
| DDIL | Denied, Degraded, Intermittent, Limited-bandwidth: network conditions where the connection is the exception, not the rule |
| Estate | The full set of machines you are responsible for, as one system |
| Edge node | A machine deployed near where data originates, far from any data center |
| Airgap | A boundary no network crosses; software crosses it as physical media or a one-way transfer |
| Bundle | One artifact carrying everything a delivery needs: images, config, manifests, and its own proof of integrity |
| Convergence | Continuously making a machine's actual state match a declared desired state |
| Overlay / mesh | A virtual network (here, WireGuard) laid over whatever physical networks exist |
| Digest | The cryptographic hash that names a container image's exact bytes, unlike a tag, which is a movable label |
| Soak | Running a release under realistic conditions for a set time before promoting it further |

## Chapter 1: The shape of the problem

Every platform assumption you imported from the cloud inverts at the edge. There, compute is
elastic, the network is reliable, and a human is on call; here, the hardware is fixed, the
network is a rumor, and the nearest engineer might be a flight away. So the design question
for every component becomes: **what happens if this fails at 3am and nobody notices for a
week?**

Three consequences follow immediately. First, the steady state must work with the link down;
connectivity is a bonus to exploit, never a dependency to assume. Second, every silent
failure mode is intolerable, because silence plus no observer equals an outage with no start
time; every quiet failure must be made loud or made impossible. Third, a failed change is not
a rollback, it is a trip, so the cost asymmetry between careful and fast is extreme and you
should price it that way.

The short-form argument for this posture is
[Designing for a Disconnected Edge](/blog/designing-for-a-disconnected-edge/).

## Chapter 2: Choose the substrate honestly

The first concrete decision is what runs the workloads, and the honest answer depends on the
site's size, not on fashion.

A single-node box does not need an orchestrator. It needs a process supervisor with restart
policy, dependency ordering, bounded logs, and boot integration, and it already has one:
systemd. Containers become unit files through Quadlet, declarative and diffable, delivered
like any other file. The reasoning, including the exact conditions that would reverse it, is
[The Single-Node Edge Box](/blog/single-node-edge-without-kubernetes/); the build is
[Containers as Systemd Services](/tutorials/podman-quadlet-services/).

A site with real multi-node needs (failover, workload churn, a compliance target written
against Kubernetes) earns a cluster, and at the edge that means a lightweight distribution:
k3s, or RKE2 where the accreditation posture demands it, with embedded etcd for the control
plane and MetalLB answering for services on your own metal. That build is
[Three-Node k3s with MetalLB](/tutorials/k3s-cluster-metallb/).

The discipline is to decide per site and write the decision down, because the two postures
converge operationally anyway: both are declared in Git, both converge, both get the same
delivery chain.

## Chapter 3: The two-layer split

Before any delivery mechanics, draw one line through every machine: the **platform layer**
(identical on every box: binaries, templates, unit files) versus the **instance layer** (this
box's identity, declarations, and secrets). An upgrade replaces the first and must be unable
to touch the second.

The test is concrete: can you replace the whole platform layer while the box is running and
lose nothing an operator configured? If not, the split is not real, and every upgrade is a
small act of data loss waiting for its moment. One corollary saves real pain: nothing that
names a specific deployment belongs in the shared layer, because the shared layer ships to
every site, including sites that should not know your other sites exist.

## Chapter 4: Delivery is a custody chain

Connected infrastructure pulls; disconnected infrastructure receives. That inversion defines
the delivery design:

1. **Build once, connected.** Resolve everything the deployment needs (images, charts,
   files) and pin images by digest. A tag is a mutable pointer; if you mirrored `latest`,
   you cannot say what you shipped, and in an airgap you cannot re-pull to check.
2. **Bundle.** Package all of it as one artifact with a checksum list inside. One tarball
   per delivery, so the question "what arrived" has a one-word answer.
3. **Sign the manifest.** One signature over the checksum list covers the whole release:
   verify one signature, then plain hashes establish every file in it. Integrity is not
   authenticity; the signature is the part a hostile party cannot forge. Distribute the
   public key out-of-band, never beside the artifacts it verifies.
4. **Verify at every boundary.** Before transfer, after transfer, and at deploy time, with
   the deploy refusing loudly on failure. Refusal must be the failure mode: a missing
   verification tool stops the install rather than silently degrading to a checksum.

The working chain is [Signed Artifacts with Cosign](/tutorials/cosign-signed-artifacts/) for
the proof layer and [Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/)
for the packaging, which also solves the bootstrap problem a disconnected cluster has (no
registry to pull from, and the registry itself is an image) with its init package.

## Chapter 5: Convergence, with a ledger

Configuration management at the edge has one acceptable semantics: **level-triggered,
idempotent convergence.** Converge to the declared state from wherever the box currently is;
never apply deltas, because you will not know the starting point after weeks of disconnect.
Running twice must do what running once did, because retry is what makes unattended operation
possible.

Convergence must also run in both directions. Creating from a declaration is the easy half;
if removing an entry does not remove what it created, then your declared state is only a
statement about what you added, and the dangerous residue is the removed-but-running service
still holding a valid credential. Test the remover against the creator with a check that
reads both, because the removal path is the one nobody exercises until it matters.

Two operational rules complete the chapter. Split repair from report: runtime faults (a dead
unit) repair automatically and immediately, while declaration drift (the desired state itself
changed) is reported and applied by a human; a watchdog that applies config changes is a 3am
outage on a timer. And make apply a deliberate act: show the diff, have a person read it, and
treat a secret going blank in that diff as a stop signal, a lesson that cost a real estate a
near-miss, told in [Read the Dry Run](/blog/read-the-dry-run/).

On clusters, the converger is Flux reconciling from a repository mirror inside the enclave,
which keeps last-known-good desired state applying through a WAN outage:
[GitOps from Zero with Flux](/tutorials/flux-gitops/).

## Chapter 6: The mesh is the hallway

Management traffic (SSH, deploys, metrics) needs a stable address space that survives sites
renumbering, moving, and NAT-ing. A WireGuard overlay in 100.64.0.0/10 gives every node one
address that never changes, encrypted by default, with a keypair per node as its identity:
[A WireGuard Mesh for a Small Fleet](/tutorials/wireguard-mesh/).

Treat the mesh as a platform component with the platform's disciplines. Its CIDR is allowed
by name in every egress fence, or you will cut your own tunnel during a hardening pass.
Firewall changes near it get verified with new connections and a reboot test, because
established flows will carry your probes across a ruleset that strands the box at the next
boot: [Verify Firewall Changes With New Connections](/blog/verify-firewalls-with-new-connections/).

And where data leaves the estate to outside consumers, the mesh boundary is one-way by
structure, with consumers dialing a release gateway that never forwards anything inward:
[One Way Out](/blog/one-way-data-release/).

## Chapter 7: Observability for an estate nobody watches

At this scale the enemy is quiet degradation. The posture that works: buy the collection,
build the judgment. Prometheus and node_exporter on every box, one Grafana inside the mesh,
and a short list of hand-written alerts that gauge levels rather than average rates: disk
percentage, the size of known risk files, unit failures, certificate runway, peer
reachability. Every alert names the next command in its text, because its reader has no
context and cannot ask.

Two non-negotiables earned by incident. Health checks must exercise the path that actually
seizes, because a TCP connect probe stays green through a total userspace freeze
([Build Health Checks That Can Actually Fail](/blog/health-checks-that-can-fail/)). And health must leave the
box: a machine that silently self-healed four hundred times looks identical to one that never
had a problem, until the day it cannot. The full reasoning is
[Observability for a Small Disconnected Estate](/blog/observability-for-small-disconnected-estates/).

## Chapter 8: Soak, promote, and the ladder

Releases climb a ladder: build, lab, one forgiving site, fleet. Three rules make the ladder
real rather than ceremonial:

- **Build once, promote by reference.** Nothing is rebuilt per environment, so the artifact
  that soaked is bit-for-bit the artifact that ships. Promotion is moving a pointer, which
  also makes it reviewable.
- **Soak is a duration, not a test pass.** Green tests prove the happy path; soak catches
  the slow failures (the leak, the WAL that grows, the timer that misfires daily) that only
  time surfaces. Promotion happens after soak time at the previous rung, as a decision.
- **Install beside, then switch.** Versioned directories and an atomic switch mean rollback
  is a symlink flip the site can perform offline, not a download it cannot.

The acceptance test for the whole platform compresses into one move, and it is the test this
guide has been building toward: **pull the WAN and watch what breaks.** Deploys, convergence,
DNS, monitoring, and recovery must all keep working. If the estate passes that, it is an edge
platform. If it does not, you have found your next chapter.

## Where to go from here

Build the tutorials in order ([the sequence is here](/tutorials/)), read the [blog posts](/blog/)
for the calls you are about to face, and keep the [Field Notes](/field-notes/) within reach
for the night something lies to you. Everything on this site exists because something,
somewhere, did.
