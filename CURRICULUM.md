# Learning phases per planet

Three words carry the whole game:

- **Hull**: one machine. CPU and RAM are its fuel.
- **Ship**: one or more hulls flown as one thing. One hull with Docker Compose is a ship. Three
  hulls bound into a Kubernetes cluster are a ship.
- **Fleet**: many ships.

Flight School gives you one hull. Linux, then Docker, then Compose, and you fly. You do not
need Kubernetes for one hull, and the game says so. At the first planet the Captain hands you
two more hulls, and the question "how do I run the same systems on three machines and keep
them alive" is the lesson. Kubernetes is the answer, not the starting point. From there every
planet adds one component from the CNCF landscape, each costs fuel, and each earns a medal.
Master a landscape category and you earn its badge. Zarf is last, because it packages
everything the voyage built.

Rules the outline follows:

- Train on it, build it, fly it. Learn the idea in port by building it onto the ship, then
  troubleshoot it in flight.
- Every tool arrives as the answer to a pain you already felt. Nobody installs a scheduler
  until a third hull is sitting idle while the first one is out of memory.
- Fuel is CPU and RAM. Every component has a cost and the gauge shows it. Overspend and the
  flight fails with the real failure: OOM kill, pod pending, eviction.
- The tool is never the lesson. CoreDNS is how we learn DNS; Argo CD is how we learn GitOps.
- Easy to Insane follows the ship: Easy on one hull, Medium on one cluster, Hard across three
  ships, Insane across the fleet.
- The pocket guides are the reference, never a prerequisite. Reading earns XP; it never
  unlocks a planet.

Legend: **have** = mission exists today (id in parentheses), **move** = exists but sits on the
wrong planet now, **new** = needs writing.

## Fuel

Each hull has a fuel capacity. Flight School's hull is 4 CPU and 8 GB. Every system aboard
draws fuel, and the ship bar shows draw against capacity next to hull integrity.

| System | Draw |
|---|---|
| Life support (the service itself) | 0.5 CPU · 512 MB |
| Prometheus and node exporter | 0.5 CPU · 1 GB |
| k3s server (control plane) | 1 CPU · 1 GB per hull |
| CoreDNS | 0.1 CPU · 128 MB |
| Harbor | 1 CPU · 2 GB |
| Postgres | 0.5 CPU · 1 GB |
| cert-manager | 0.1 CPU · 128 MB |
| Argo CD | 0.5 CPU · 1 GB |
| Keycloak | 1 CPU · 1 GB |
| Istio | 0.5 CPU · 1 GB per hull |
| OpenTelemetry Collector | 0.3 CPU · 512 MB per hull |

What fuel teaches, in order: a single hull fills up (planet 1); requests and limits stop one
system from starving another (planet 2); a scheduler puts work where fuel is (planet 2);
eviction and priority decide who dies first (planet 5); and at fleet scale the question becomes
cost per ship (planet 11). New hulls arrive from the Captain at planets 1, 7 and 10. Upgrades
(more fuel per hull) are a reward for a clean RCA.

## Phase 0. Flight School. Docked. One hull, no cluster. Easy.

| Step | The ship | Learn | Pocket guides | Build | Failures to fix |
|---|---|---|---|---|---|
| 0.1 The hull | 1 hull | processes, units, journals, disks, users, permissions, ports | Linux and systemd · Git | Run life support as a systemd unit (have: build-unit) | Service will not start (have: life-203). Disk full from journals (new). Port already in use (new) |
| 0.2 Containers | 1 hull | images and layers, one process per container, logs, restart policies, volumes, limits | Docker · Podman | Put life support in a container (new: build-container) | Container exits on start (new) |
| 0.3 The ship | 1 hull, Compose | a compose file as the ship's manifest: services, networks, volumes, restart policies, healthchecks | Docker (Compose chapter) | The ship's systems as one Compose stack: life support, sensors, cargo (new: build-compose) | A dependency starts in the wrong order, no healthcheck (new) |

Clearance to launch is the Phase 0 missions. Pattern learned: **one machine, described in one
file.** Compose is already declarative; what it cannot do is span hulls or heal them.

## Phase 1. One hull. Planet 1. Easy.

| Planet | The ship | Learn | Pocket guides | Port build | Flight failure |
|---|---|---|---|---|---|
| 1 Kessa | 1 hull, Compose | watch the fuel: metrics, scrape targets, alert rules, why green is not the same as working | Observability | Prometheus and node exporter on Compose (move: build-prometheus, re-based on Compose) | Container is OOM killed as the hull runs out of fuel (new). Sensors stayed green while a system died (move: sensors-blind) |

Arrival at Kessa: the Captain assigns two more hulls. "Run everything on all three. I want it
alive when one of them dies." You now have three machines and one compose file.

Badge: **Observability** (Prometheus medal). Also the **Container Runtime** badge from Flight
School (Docker, Podman medals).

## Phase 2. Three hulls become one ship. Planets 2 to 6. Medium.

The lesson of planet 2 is the question itself: when do you need Kubernetes? The honest answer
is "when you have more than one hull and you want the work placed and healed without you."
The game makes you feel it before it tells you.

| Planet | The ship | Learn | Pocket guides | Port build | Flight failure |
|---|---|---|---|---|---|
| 2 Tolvar | 3 hulls, 1 cluster | when you need Kubernetes: scheduling across hulls, desired state, self-healing, requests and limits, Helm as the package | Kubernetes · Helm | Bind the three hulls into one k3s cluster and move the Compose stack to manifests (move: build-k8s, re-based on three hulls) | Bridge console keeps rebooting, a crash loop (move: bridge-crashloop). A pod stays Pending: no hull has the fuel (new) |
| 3 Quen | 3 hulls, 1 cluster | service discovery and the network: cluster DNS, resolution order, the hosts-file trap, CNI | Networking | Stand up cluster DNS with CoreDNS (move: build-coredns) | Comms cannot reach the registry (move: comms-dns) |
| 4 Ilyra | 3 hulls, 1 cluster | registries and artifacts: tags versus digests, pull policy, auth, signing | GitLab · Git | A registry of your own with Harbor (move: build-harbor); sign an image (tutorial: Signed Artifacts with Cosign) | Cargo loader will not load (move: cargo-pull) |
| 5 Draxis | 3 hulls, 1 cluster | state and the control plane: etcd, quorum, persistent volumes, WAL, eviction, backups you have restored | Kubernetes (operations chapters) | Put the data core on the cluster with a restore drill (new: build-datacore); the control plane on all three hulls (move: build-ha) | Data core is out of space (move: core-wal). The bridge has lost quorum (move: bridge-etcd, retuned from Insane to Hard) |
| 6 Somara | 3 hulls, 1 cluster | TLS and PKI: chains, rotation, private CAs, not-yet-valid versus expired, clocks | TLS and Certificates | Automate the shields with cert-manager (have: build-certmanager) | Shields reject every connection (move: shields-tls). Navigation woke up in 1970 (move: nav-clock) |

Pattern learned: **desired state and reconciliation across machines.** You declare, the
scheduler places and heals.

Badges: **Scheduling and Orchestration** (k3s medal), **Application Definition** (Helm),
**Service Discovery** (CoreDNS), **Cloud Native Network** (the CNI), **Container Registry**
(Harbor), **Security and Compliance** (Cosign), **Cloud Native Storage** (the volume provider),
**Database** (Postgres), **Key Management** (cert-manager).

## Phase 3. Three ships. Planets 7 to 9. Hard.

Arrival at Somara: the Captain needs three ships, not one. Building the second cluster by hand
takes a day; the third drifts from the first within a week. This is where the engineering
patterns earn their place, and where the game stops letting you fix ships one at a time.

| Planet | The ship | Learn | Pocket guides | Port build | Flight failure |
|---|---|---|---|---|---|
| 7 Velk | 3 ships | declarative versus imperative: idempotence, desired state, plan before apply, state files, drift | Ansible · Terraform | Codify the ship: the hull setup becomes a playbook, the yard becomes Terraform, and two more ships are built from them (new: build-codify) | Maintenance drones keep changing things, a non-idempotent task (move: drones-idem). The shipyard wants to scrap the data hull, moved state (move: yard-moved) |
| 8 Nythos | 3 ships | GitOps: git as the source of truth, reconcile loops, pruning, drift detection, sync waves, one repository for three clusters | Flux · Argo CD | Hand the engines to Argo CD (have: build-argocd; tutorial: GitOps from Zero with Flux) | A third of the fleet has drifted (move: fleet-drift) |
| 9 Corvane | 3 ships, linked | pipelines and supply chain: build, test, sign, promote; digests not tags; provenance. The ships talk over a tunnel | CI/CD Pipelines · Networking | A pipeline that builds, signs and promotes a release (new: build-pipeline); a comms link between the ships (move: build-link; tutorial: A WireGuard Mesh for a Small Fleet) | The engines ignored the new release, a mutable tag (move: engines-tag). Large transfers stall over the tunnel (move: engines-mtu) |

Pattern learned: **automation is the only way to have three of anything.** The rollout step
appears here: codify, or fix by hand up to the hand limit, never all at once.

Badges: **Automation and Configuration** (Ansible, Terraform medals), **Continuous Integration
and Delivery** (Argo CD, Flux, Tekton or GitLab CI medals).

## Phase 4. The fleet. Planets 10 to 12. Hard to Insane.

Three ships become dozens. Identity, distribution and telemetry have to work for all of them
at once, and fuel becomes cost per ship.

| Planet | The ship | Learn | Pocket guides | Port build | Flight failure |
|---|---|---|---|---|---|
| 10 Halcyra | 12 ships | identity and the mesh: OIDC, realms and clients, mTLS, zero trust between ships | Keycloak · Istio | Fleet sign-on with Keycloak (new: build-keycloak); mTLS between ships with a mesh (new, optional: build-mesh) | Every certificate expires tonight (have: fleet-certwave) |
| 11 Brennix | 24 ships | fleet distribution: thundering herds, peer-to-peer delivery, snowflakes, telemetry cost per ship | Observability (OpenTelemetry chapter) | Peer-to-peer image delivery with Dragonfly (move: build-dragonfly); fleet-wide telemetry with OpenTelemetry (move: build-otel) | The fleet stampeded the registry (move: fleet-herd). One ship cannot be rebuilt (move: fleet-snowflake) |
| 12 Ondra | 48 ships | progressive delivery: canaries, rollback criteria, blast radius | Argo CD (Rollouts chapter) | Progressive delivery with Argo Rollouts (have: build-rollouts) | A rollout took down the whole fleet (have: fleet-rollout) |

Pattern learned: **every secret and every connection is a lifecycle, and every change needs a
blast radius.**

Badges: **Identity** (Keycloak), **Service Mesh** (Istio), **Image Distribution** (Dragonfly),
**Observability, advanced** (OpenTelemetry), **Progressive Delivery** (Argo Rollouts).

## Phase 5. Chief Engineer. Planets 13 to 15. Insane.

You report to the Captain. The failures are now about engineers and decisions, and the fleet
is too big for you to touch a ship yourself.

| Planet | The ship | Learn | Pocket guides | Port build | Flight failure |
|---|---|---|---|---|---|
| 13 Zephon | 96 ships | training the engineers: game days, blameless review, runbooks a stranger can follow | none required | Game days with Chaos Mesh (have: build-chaos) | Every incident ends with a page to you (have: lead-train) |
| 14 Marisel | 150 ships | platform as a product: golden paths, standards as code, exceptions, a catalogue | none required | Standards as code with Kyverno (have: build-kyverno); a fleet catalogue and ship template with Backstage (have: build-backstage) | Every ship wants an exception (have: lead-decide) |
| 15 Aurelis | 200 ships | offline delivery and recovery: pack everything the voyage built, deliver it disconnected, prove restore before you need it | Zarf | Prove recovery with Velero before the landing (have: build-velero); package the fleet with Zarf (new: build-zarf; tutorial: Package an App for the Airgap with Zarf; lesson: What Offline-Ready Needs to Prove) | The approach to Aurelis (have: lead-captain) |

Pattern closed: **the platform is what survives when you are not there.**

Badges: **Chaos Engineering** (Chaos Mesh), **Policy** (Kyverno), **Developer Portal**
(Backstage), **Backup and Recovery** (Velero), **Edge and Air-gap Delivery** (Zarf).

## The ship page grows with the ship

The ship page is not a fixed diagram. It is the ship as it exists right now, and it grows as
capabilities are built and as the fleet scales. Four stages.

| Stage | When | What the ship page shows |
|---|---|---|
| **One hull** | Flight School to planet 1 | One hull outline. Only the systems you have built appear on it: life support after 0.1, cargo after 0.2, sensors after planet 1. Everything else is a dim ghost module labelled "not installed, built at planet N". Fuel gauge on the hull. |
| **The cluster** | planets 2 to 6 | Three hulls drawn side by side, bound by the bridge. Systems now sit on the cluster, not on a hull, and the schematic shows which hull each pod landed on. A hull going dark in flight shows work moving to the other two. |
| **The flagship** | planets 7 to 12 | Your ship becomes the management cluster. The schematic keeps your own systems and gains a fleet rail: every other ship as a small hull with its own hull integrity, fuel and sync state, managed from your bridge. Argo CD runs here and reconciles the others; Backstage, Keycloak and the registry live here and serve the fleet. You stop fixing ships. You fix the thing that fixes ships. |
| **Clusters that manage clusters** | planets 13 to 15 | The fleet is too big for one flagship. Squadrons form, each with its own flagship managing its ships, and your ship manages the flagships. The map groups ships into squadrons; the ship page shows two tiers: the flagships you command, and under each one the ships it commands. A failure can now be in a ship, in a flagship, or in the link between tiers, and the RCA has to say which. |

The CNCF projects that carry this, in the order they arrive: Argo CD with ApplicationSets and
a hub-and-spoke layout (planet 8), Cluster API for stamping out ships from the flagship (planet
9, inside the codify and pipeline work), Keycloak and the registry served fleet-wide (planets
10 and 11), then a fleet manager for the top tier at planet 13 (Open Cluster Management,
Rancher Fleet or Karmada; one is chosen, the others are named in the debrief). Crossplane is
the optional build at planet 14 for ships that need cloud resources provisioned from the
flagship.

In data terms: each subsystem in `SUBSYSTEMS` gets an `installedBy` build id and the schematic
renders it as a ghost until that build is cleared; `FLEET` gains a `tiers` curve (1 flagship
from planet 7, squadrons of 12 from planet 13); and the ship page gets a fleet rail from the
flagship stage onward, which is the fleet grid already on the career card, promoted and given a
state per ship.

## Badges and medals

Two kinds of recognition, both from the CNCF landscape:

- **A medal is a tool you have used and mastered.** Mastered means: built it in port, fixed a
  failure in it in flight, and filed the RCA. One medal per tool: Docker, Podman, k3s, Helm,
  CoreDNS, Harbor, Cosign, Postgres, cert-manager, Prometheus, Ansible, Terraform, Argo CD,
  Flux, Tekton or GitLab CI, WireGuard, Keycloak, Istio, Dragonfly, OpenTelemetry, Argo
  Rollouts, Chaos Mesh, Kyverno, Backstage, Velero, Zarf.
- **A badge is a landscape category.** You earn it with the first medal in that category and
  it fills in as you add more. The categories above map onto the 18 the game already tracks
  (the current MEDALS table becomes the badge table; medals move down one level to tools).

The Record page shows badges as a landscape grid (the CNCF map, dark until earned) and the
medals under each badge.

## The ship's growth, planet by planet

| Planet | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ships | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 3 | 3 | 3 | 12 | 24 | 48 | 96 | 150 | 200 |
| Hulls per ship | 1 | 1 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 |
| Orchestration | Compose | Compose | k3s | k3s | k3s | k3s | k3s | k3s | k3s | k3s | k3s | k3s | k3s | k3s | k3s | k3s |

Today the fleet curve is 1, 1, 2, 3, 4, 6, 8, 12, 24, 40, 64, 96, 120, 160, 200. The proposed
curve holds at one ship through planet 6 (hulls grow, ships do not), jumps to three at planet 7
where codifying becomes the lesson, and then climbs. The ship bar gains hulls and fuel next to
the ship count, and the schematic shows three hulls once the ship is a cluster.

## Pocket guide reading order

Ordered by the voyage it reads as a course. The shelf should follow it with a phase label
between groups: The Hull, One Ship, The Cluster, Three Ships, The Fleet, Capstone.

1. Linux and systemd
2. Git
3. Docker
4. Podman
5. Observability
6. Kubernetes
7. Helm
8. Networking
9. GitLab
10. TLS and Certificates
11. Ansible
12. Terraform
13. Flux
14. Argo CD
15. CI/CD Pipelines
16. Keycloak
17. Istio
18. Zarf

## What this changes in the game

- The voyage table in `src/hud/ship.ts` is re-ordered to the planets above. The fleet curve
  becomes the growth table, with hulls per ship and an orchestration label added.
- A fuel model: capacity per hull, draw per component (the table above, kept as data on each
  build), a Fuel vital in the ship bar, and two new failure shapes (OOM on one hull, Pending on
  a cluster) that fire when the draw exceeds capacity.
- Flight School has three steps (hull, containers, the Compose ship). Clearance to launch is
  the Phase 0 missions. build-k8s moves to planet 2 and is re-based on three hulls.
- Ten missions are new: disk full, port in use, container exits on start, the Compose ship,
  start order without a healthcheck, OOM on one hull, pod Pending for fuel, the data core on
  the cluster, codify the ship, a signing pipeline, fleet sign-on with Keycloak, package the
  fleet with Zarf. Everything else exists and moves.
- Medals become per tool; the existing 18-category table becomes badges. The Record page gets
  the landscape grid.
- The ship page grows in four stages (one hull, the cluster, the flagship, clusters that manage
  clusters): ghost modules until built, three hulls once clustered, a fleet rail once the ship is
  the management cluster, two tiers once squadrons form.
- Planets with two listed builds offer the second as an optional build in port. Planets with
  two listed failures draw the flight failure from that pool and keep the rest as training.
- The lesson routes (sectors) get the same phase headings so the reading order and the voyage
  order are one order.

## What stays out

- No tool-themed planets. Harbor, CoreDNS and the rest are how a concept is taught, and the
  planet is named for the concept.
- No Kubernetes before you have more than one hull. If the player asks why, the game answers.
- No gate between the shelf and the ship. Reading earns XP; it never unlocks a planet.
