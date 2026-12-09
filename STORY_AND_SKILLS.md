# The story, the skills, and the missing books

Companion to `CURRICULUM.md`. That file says what each planet teaches. This one says who is
talking, why it matters to the crew, what the player becomes, and which books the voyage still
needs on the shelf.

## 1. Premise

You are the newest engineer on a ship that has to reach Aurelis. The ship is a cluster. The
crew depends on systems you keep running, and the Captain depends on you telling the truth
about them. Every planet is a level; every level is a thing a platform engineer has to learn
in the order they actually learn it. You start with one hull and a compose file and end as the
Chief Engineer of two hundred ships, with engineers you trained running the flagships under you.

Tone: a working ship, not a space opera. People are tired, competent and dry. Nobody shouts.
The Captain asks short questions and expects straight answers. Failures are never anyone's
fault in the telling and always somebody's lesson in the debrief.

## 2. The cast

Fictional names, deliberately varied, not based on anyone.

| Who | Role on the ship | What they teach | Voice |
|---|---|---|---|
| **Captain Idris Vale** | Commands the ship, later the fleet | Decisions, blast radius, what "under control" means | Short sentences. "Is it fixed, or does it look fixed?" |
| **Chief Engineer Maren Okafor** | Your Flight School instructor; hands you the ship at launch and retires | The method: observe, hypothesise, change one thing, prove it | Returns in every debrief as the voice of the RCA. "What did you actually prove?" |
| **Quartermaster Dax Ferreira** | Cargo hold: images, artifacts, the registry | Tags versus digests, provenance, what you are actually running | Suspicious of anything unsigned. Keeps a ledger. |
| **Navigator Sol Anquetil** | Navigation: time, DNS, position | Clocks, resolution, why the ship thinks it is 1970 | Precise. Hates the hosts file. |
| **Comms Officer Reza Lindqvist** | Comms array: tunnels, certificates, the mesh | TLS lifetimes, MTU, zero trust between ships | Calm during outages, furious about expired certs. |
| **Yard Boss Tamsin Greaves** | Shipyard: infrastructure, Terraform, new hulls | Desired state, plan before apply, moved state | Builds things once. Will not touch a hull by hand. |
| **Drone Master Kofi Mensah** | Maintenance drones: Ansible, config | Idempotence, drift, "the drones keep changing things" | Trusts the playbook more than people. |
| **Dr. Imani Castellanos** | Ship's surgeon and sensors | Observability: the patient looked fine | "Green is a colour, not a diagnosis." |
| **Security Officer Noor Haddad** | Ship security: who and what is allowed to run, talk and read | Runtime detection, policy, least privilege, secrets, workload identity | Assumes breach. "Show me the rule that would have caught it." |
| **Ensign Juno Park** | Junior engineer, joins at planet 7 | You train them. By planet 13 they run a flagship | Eager, fast, skips the RCA until you make it stick. |

The crew appear in three places: the brief before a mission (one line each, in character),
inside missions as the source of a log line or a wrong suggestion, and in the debrief where
one of them asks the second RCA question.

## 3. The arc

**Flight School (docked).** Okafor runs you through the hull. Linux, containers, the compose
file. Her last lesson is the method. At launch: "She is yours, engineer. Keep her flying."
Vale takes the bridge.

**One hull (planet 1).** The ship runs on one machine and the fuel gauge is the plot. The
Captain asks for sensors; you add Prometheus and the hull runs out of memory. Castellanos:
"Now you can see it die. That is progress." At Kessa the Captain assigns two more hulls and the
line that opens Phase 2: "Run everything on all three. I want it alive when one of them dies."

**Three hulls become one ship (planets 2 to 6).** The question is "when do you need
Kubernetes" and the ship answers it. Anquetil owns the DNS planet, Ferreira the registry,
Castellanos the state planet where the data core fills, Lindqvist the certificate planet.
The ship becomes a cluster. Okafor's debriefs get harder: "You fixed it. Why did it break?"

**Three ships (planets 7 to 9).** Vale: "I need three ships." Greaves refuses to build the
second one by hand. Mensah's drones drift the third. Park arrives, keen and careless. This is
where the game stops letting you fix ships one at a time and the rollout step appears. The
pain is the lesson; Ansible, Terraform, GitOps and pipelines are the relief.

**The fleet (planets 10 to 12).** Dozens of ships. Your ship is now the flagship, the thing
that fixes ships. Lindqvist's certificates all expire in one night. Ferreira's registry gets
stampeded. A rollout takes down the fleet and the Captain wants to know why there was no
canary. Vale's promotion line: "You report to me from here. I need your engineers as good as
you, and I need straight answers."

**Chief Engineer (planets 13 to 15).** Park runs a flagship. The pages stop coming to you
only if you trained people and wrote the runbooks. Every ship wants an exception and you
decide which the fleet can afford. At Aurelis the last mission is proving recovery before the
landing. Vale: "Every ship, every soul. Well done, Chief."

### Planet beats

Each planet has four story lines, held in `VOYAGE.legs` beside `goal`: `arrive` (the Captain
on arrival), `order` (the port work order, from the crew member who owns it), `trouble` (the
first line of the flight failure, from whoever notices), `debrief` (the crew member's question
in the RCA). Example for planet 5, Draxis:

- arrive: Vale: "Draxis. Supplies for six weeks and a data core that is already full."
- order: Castellanos: "I want the records on the cluster and I want to watch you restore them
  before we leave. A backup you have not restored is a rumour."
- trouble: Castellanos: "The data core stopped accepting writes. The disk says full. The
  table sizes say otherwise."
- debrief: Okafor: "You grew the disk and it worked. For how long? What was holding the
  space?"

Writing all sixty lines is a content pass over `ship.ts`; the shape is fixed here.

## 4. Role-play that teaches

- **Choices with consequences.** Missions already branch on options with traps. Two additions:
  a **wardroom** before each flight where a crew member proposes a shortcut and you accept or
  refuse (accepting costs nothing now and costs hull later; refusing costs time now), and a
  **Captain's trust** meter that rises when your status reports match what the gauges show
  and falls when you say "under control" and it was not.
- **Standing orders.** After every RCA you write one standing order in your own words (a
  text field, stored in the save). Later missions quote it back: "Your standing order from
  Draxis says: never grow a disk before you know what filled it." The player's own rules become
  the game's hints. This is the single strongest learning device in the design.
- **Skill checks.** Some options are only available with a skill at a level (see below). The
  option still shows, greyed, with the skill it needs. Without it you take the longer path:
  more steps, more clock. Nobody is blocked; experience is faster.
- **The log is the diary.** Every alert, action, fix, RCA, promotion, medal and standing order
  is in the Engineer's Log in order. At Aurelis the log is the story you played.

## 5. Skills

Skills are the CNCF landscape, and you gain them by doing. There are no skill points to spend.

### Levels

| Level | Name | Earned by |
|---|---|---|
| 1 | Seen | Read the manual's chapter for it, or saw it in a mission |
| 2 | Used | Built it in port |
| 3 | Fixed | Fixed a flight failure in it |
| 4 | Mastered | Filed the RCA without a relapse, and fixed a second failure in it |
| 5 | Taught | Trained an engineer on it in Phase 5 (the lead missions) |

A **medal** is a skill at Mastered. A **badge** is a landscape category with one skill at
Mastered, and it fills as the category's other skills rise.

### The tree

Categories from the landscape; the skills in each are the tools the voyage uses. The Record
page draws this as the landscape map, dark until earned.

| Category (badge) | Skills |
|---|---|
| Host and Runtime | Linux and systemd, Docker, Podman, containerd, Compose |
| Scheduling and Orchestration | k3s, kubeadm, Helm, Cluster API |
| Service Discovery and Network | CoreDNS, Cilium or Flannel, WireGuard, Istio |
| Registry and Supply Chain | Harbor, Cosign and Sigstore, Dragonfly, Zarf |
| Storage and Data | Longhorn or local-path, Postgres, Velero |
| Security and Policy | cert-manager, Keycloak, Kyverno, Falco, Trivy, SPIRE, External Secrets and Vault, RBAC and Pod Security, Linux hardening |
| Observability and Chaos | Prometheus, OpenTelemetry Collector, Chaos Mesh |
| Automation and Delivery | Ansible, Terraform, Argo CD, Flux, Tekton or GitLab CI, Argo Rollouts |
| Platform and People | Backstage, runbooks, game days, standing orders |

### Where skills come from in the data

Each drill gains `skills: { 'harbor': 'used' }`-style tags (the level it grants on a clean
clear). `renderObjectives()` folds them into a skill state per save. Skill checks on options
are `needs: { skill: 'etcd', level: 2 }`. All of it is data in `ship.ts`; the engine changes
are small.

## 6. The missing books

The voyage uses tools the shelf does not have. Every one below is a field manual to write in
the same pipeline as the 18 that exist: `00-books/personal/field_manuals/<slug>/guide.adoc` and
`book.toml`, built with `house_style/tools/housebook.py`, pocket trim, field theme, every
command checked against the official docs on a stated date, no dashes, then synced to the site
with `scripts/sync-field-manuals.py` which also renders the cover.

| Wave | Slug | Title | Planet that needs it | Skill |
|---|---|---|---|---|
| 1 | harbor | Harbor Field Manual | 4 | Registry |
| 1 | cosign | Cosign and Sigstore Field Manual | 4, 9 | Supply chain |
| 1 | velero | Velero Field Manual | 5, 15 | Backup and recovery |
| S | falco | Falco Field Manual | 6 onward (the ship's alarm) | Runtime security |
| S | trivy | Trivy Field Manual | 4 | Scanning and SBOM |
| S | kyverno | Kyverno Field Manual | 14 (policy from planet 6 as a training mission) | Policy |
| S | spire | SPIFFE and SPIRE Field Manual | 10 | Workload identity |
| S | secrets | Secrets Management Field Manual (External Secrets, Vault or OpenBao, Sealed Secrets) | 6 | Secrets |
| S | kubernetes_security | Kubernetes RBAC and Pod Security Field Manual | 2 onward | Least privilege in the cluster |
| S | linux_hardening | Linux Hardening Field Manual | Flight School | The hull's own defences |
| 2 | coredns | CoreDNS Field Manual | 3 | Service discovery |
| 2 | postgres | Postgres Operations Field Manual | 5 | Data |
| 2 | otel | OpenTelemetry Collector Field Manual | 11 | Observability |
| 3 | tekton | Tekton Field Manual | 9 | Pipelines |
| 3 | dragonfly | Dragonfly Field Manual | 11 | Image distribution |
| 3 | argo_rollouts | Argo Rollouts Field Manual | 12 | Progressive delivery |
| 3 | chaos_mesh | Chaos Mesh Field Manual | 13 | Chaos |
| 3 | backstage | Backstage Field Manual | 14 | Developer portal |
| 3 | wireguard | WireGuard Field Manual | 9 | Network |
| 4 | k3s | k3s Field Manual | 2 | Orchestration |
| 4 | cluster_api | Cluster API Field Manual | 9 | Fleet provisioning |
| 4 | cilium | Cilium Field Manual | 3 | Network |
| 4 | longhorn | Longhorn Field Manual | 5 | Storage |
| 4 | ocm | Open Cluster Management Field Manual | 13 | Fleet management |
| 4 | crossplane | Crossplane Field Manual | 14 | Infrastructure from the cluster |
| 4 | compose | Docker Compose Field Manual | Flight School | Host and runtime |

The CNCF Projects book already covers each of these at chapter depth and is the seed for every
manual. Wave 1 and the security wave (S) are in progress as of 2026-11-15; the rest follow in
voyage order.

**Security runs through the whole voyage, not one planet.** Haddad's thread: Linux hardening
at Flight School (the hull's own defences), RBAC and Pod Security the day the cluster exists,
Trivy on every image the registry accepts, secrets out of manifests before the first GitOps
repo, Falco as the ship's alarm from the certificate planet onward, SPIRE when ships have to
trust each other, Kyverno as the fleet's standards. Each is a training mission on its planet
and a skill in the Security and Policy badge.

## 7. What gets built, in order

1. Story lines on every leg (`arrive`, `order`, `trouble`, `debrief`) and the cast in briefs
   and debriefs.
2. Skills on every drill, the skill state in the save, the landscape map on the Record page,
   medals and badges re-based on skills.
3. Standing orders after each RCA, quoted back in later missions.
4. The wardroom choice and the Captain's trust meter.
5. Skill checks on options.
6. The manuals, wave by wave, each landing on the shelf and in the System panel of the
   subsystem that uses it.
