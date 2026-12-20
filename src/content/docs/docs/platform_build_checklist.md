---
title: "Platform Build Checklist Field Manual"
description: "A checklist for proposing and building an internal developer platform, on premises or off: the questions to ask, the decisions to make, what the proposal contains, what must be in hand before you build, the order to build in, and every part you need. Each part has its reason, common choices and the field manual that covers it."
sidebar:
  label: "Platform Build Checklist"
  order: 7
---

Download the [Platform Build Checklist PDF](/field-manuals/platform_build_checklist.pdf) for offline use, the [EPUB](/field-manuals/epub/platform_build_checklist.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#platform-build-checklist-field-manual).

## About This Manual

An internal developer platform is the shared set of services that lets a product team take code from a laptop to production without building its own infrastructure. This manual is the checklist for proposing one and building it. The situation it is written for: you walk into an organization, a client's or your own, and you are asked to propose the whole build. The manual covers the questions to ask, the decisions to get made, what the proposal contains, what must be in your hands before you build, the order to build in and every part you need. It covers a platform on your own hardware (on premises), on a public cloud (off premises) or on both.

It does not explain how to install or run any part. Each part links to the field manual that does. [The Platform Engineering manual](/docs/platform_engineering/) explains how to run the result as a product, and [the Golden Path to Production manual](/docs/golden_path/) follows one change through all the parts.

It is for an engineer, a consultant or a lead who has been asked to scope and build a platform, or to find the gaps in one that exists. The groups draw on the capability areas in the CNCF (Cloud Native Computing Foundation) Platforms White Paper, which was checked against its published text on 2026-12-19. The tools named are examples in common use, not a ranking. Each was checked against its project's own site on the same date to confirm that it is still maintained; [the CNCF Landscape manual](/docs/cncf_landscape/) compares the projects you choose between.

If this is your first platform, use the manual in this order:

1. Read [Terms](#terms), then [The Map](#the-map).
2. Take [Questions to Ask](#questions-to-ask) to the first meetings, get [Decisions to Make First](#decisions-to-make-first) made, then write the proposal from [Platform Proposal Contents](#platform-proposal-contents).
3. Do not build until every line of [Ready to Build](#ready-to-build) is true.
4. Make the first lap of the map: build the rows marked **First**, for one service, with the tools in [A Starter Set](#a-starter-set). Follow each row's manual to install the part, and pass each stop's test before you move on.
5. Make the second lap: add every row marked **Before production**. Only then let real users depend on it.

## Platform Component Groups Overview

A platform has twelve groups of parts. The first group is everything you settle before you build, and the rest are things you run. The table lists the groups by subject. [The Map](#the-map) gives the order to build them in.

| Group | What it gives you | Examples of parts |
| --- | --- | --- |
| [Before you start](#before-you-start) | A reason, an owner, money and the slow items under way | A first user team, a decision on where it runs, hardware ordered or accounts opened |
| [A place to run](#a-place-to-run) | Machines, a network and names | Servers or cloud accounts, DNS, a load balancer, infrastructure as code |
| [Identity, secrets and certificates](#identity-secrets-and-certificates) | Proof of who and what is allowed | Single sign-on, a secrets store, certificate issuance |
| [Source code and builds](#source-code-and-builds) | A change becomes a tested artifact | Git hosting, CI, image builds, scanning, signing |
| [Artifact storage](#artifact-storage) | One trusted home for what you build and pull | A container registry, package mirrors |
| [A runtime for workloads](#a-runtime-for-workloads) | Somewhere for containers to run | An orchestrator, a pod network, ingress |
| [Storage and data services](#storage-and-data-services) | State that survives a restart | Volumes, object storage, databases, messaging |
| [Delivery](#delivery) | The artifact reaches each environment | Packaging, GitOps, environments, rollback |
| [Guardrails](#guardrails) | Unsafe workloads are refused | Admission policy, network policy, posture scans |
| [Observability](#observability) | You can see what is happening | Metrics, logs, traces, alerts |
| [Backup and recovery](#backup-and-recovery) | You can get it all back | Backups, an off-site copy, a timed restore |
| [The developer's front door](#the-developers-front-door) | Teams can use all of it without a ticket | Templates, documentation, self-service |

A thirteenth group, [Running the Platform Itself](#running-the-platform-itself), lists what the platform team needs to keep the parts working.

### Checklist Table Column Guide

Each table has the same five columns. **You need** names the part. **Why** gives the reason in one line. **Common choices** names tools in common use. **Manual** links the field manual that covers it; a dash means this library has no manual for it yet. **When** says how soon you need it:

| When | Meaning |
| --- | --- |
| First | Nothing runs without it. Have it before the first service deploys |
| Before production | A demo works without it. Real users must not depend on a platform that lacks it |
| Later | Add it when the problem it solves shows up, and not before |

You do not need every part to start. [Components to Defer Until Needed](#components-to-defer-until-needed) lists the parts teams most often add too early.

## Terms

The tables use these words without stopping to explain them.

| Term | Meaning |
| --- | --- |
| Artifact | A file a build produces and a deployment uses, such as a container image or a chart |
| Container image | A package holding an app and everything it needs to run |
| Registry | A server that stores container images and serves them to the machines that run them |
| Digest | A fingerprint of an image's exact contents. Deploying by digest means the image cannot change underneath you |
| CI (continuous integration) | A system that builds and tests every change automatically |
| Orchestrator | Software that decides which machine runs each container and restarts it when it fails. Kubernetes is the common one |
| Cluster, node, pod | A cluster is one orchestrator and its machines. A node is one machine. A pod is one or more containers scheduled together, usually one running copy of an app |
| Control plane | The part of a cluster that holds its state and makes its decisions. It stores that state in a database called etcd |
| Namespace | A named area inside a cluster, usually one for each team or app |
| Pod network | The software that lets pods on different nodes reach each other. Kubernetes calls its plug-in interface CNI |
| Ingress | The part that receives traffic from outside and sends it to the right app |
| Load balancer | One stable address that spreads traffic across several machines |
| Infrastructure as code | Machines, networks and settings described in files in Git and applied by a tool, in place of setting them by hand |
| GitOps | Git holds the description of what should run, and a controller in the cluster keeps the cluster matching it |
| Environment | One complete copy of where apps run, such as development, staging or production |
| Promotion | Moving one tested artifact from one environment to the next without rebuilding it |
| Layer | A group of platform parts with one owner and one version, which depends only on the layers under it |
| Platform stack | One version of every platform part, tested together and promoted as a set |
| Identity provider | The system that holds user accounts and signs people in. Single sign-on means one account works for every tool |
| Secret | A value that grants access, such as a password, a token or a private key |
| Certificate | A file that proves a server's name and lets traffic be encrypted. TLS is the encryption used, and ACME is a protocol for issuing certificates automatically |
| Admission policy | A rule the cluster checks before it accepts a workload, rejecting what breaks it |
| Signing and provenance | A signature proves who published an image. Provenance is the record of where and how it was built |
| Bill of materials | The list of every component inside an image, also called an SBOM |
| OCI artifact | Anything stored in a registry in the same format as an image, such as a chart or a signature |
| Posture scan | A check of a cluster's settings against a published baseline |
| Hardening profile | A published list of secure settings for a system, such as a CIS Benchmark or a STIG |
| Tenancy | How several teams share a platform while staying separated |
| Out-of-band management | A small controller in each server, on its own network, that works when the server itself will not boot |
| Bastion host | One guarded machine that administrators connect through to reach the rest |
| Workload identity | An identity the platform gives each service, so it needs no stored password |
| Failure domain | A group of things that fail together, such as one rack, one power feed or one cloud zone |
| Managed service | A part the provider runs for you, such as a database or a Kubernetes control plane |
| Disconnected | A site with no internet link, also called air-gapped. Everything it needs must be carried in |
| Recovery targets | How much data you can afford to lose and how long you can afford to be down |
| Point-in-time recovery | Restoring a database to its state at a chosen minute |
| Object lock | A storage setting that stops an object from being changed or deleted for a set time |
| Service level objective | A target for how well a service must work, such as the share of requests that succeed. The error budget is the amount of failure the target allows |
| Golden path | The one supported route a change takes from commit to production |
| Self-service | A developer gets what they need without asking a person |

## The Map

Build the groups in this order. Each stop has a test you can run. Pass it before you start the next stop.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/platform_build_checklist-light.svg" alt="The build order of a platform drawn as a route with nine stops that snakes through two rows. The top row runs left to right: stop 0, Before you start, with questions, a proposal and the slow items; stop 1, Foundation, with machines, a network and names; stop 2, Run, with a runtime, storage and ingress; stop 3, Trust, with identity, secrets and certificates; stop 4, Build, with Git, CI and a registry. The route drops down at the right. The bottom row runs right to left: stop 5, Ship, with GitOps and environments; stop 6, See and recover, with metrics, logs and backups; stop 7, Guard, with policy and scanning; stop 8, Open the door, with templates, documentation and self-service." width="1000" height="272" loading="lazy" />
  <img class="fig-d" src="/diagrams/platform_build_checklist-dark.svg" alt="" aria-hidden="true" width="1000" height="272" loading="lazy" />
  <figcaption>The build order as a route with nine stops. Go around it twice: once with the parts marked First, then again with the parts marked Before production.</figcaption>
</figure>

| Stop | You build | Move on when |
| --- | --- | --- |
| 0. Before you start | [Before You Start](#before-you-start) | Every line of [Ready to Build](#ready-to-build) is true |
| 1. Foundation | [A Place to Run](#a-place-to-run) | Off premises: you can delete the non-production network and machines and recreate them from Git with one command. On premises: you can reinstall a server over the network and bring it back to the same state from Git |
| 2. Run | [A Runtime for Workloads](#a-runtime-for-workloads), [Storage and Data Services](#storage-and-data-services) | A test image runs on the cluster, answers a request from outside it, and keeps a file through a restart |
| 3. Trust | [Identity, Secrets and Certificates](#identity-secrets-and-certificates) | A person signs in with their own account. A workload answers at a real name over TLS and reads a secret, with no person handling the certificate or the secret |
| 4. Build | [Source Code and Builds](#source-code-and-builds), [Artifact Storage](#artifact-storage) | A commit produces a tested image in your own registry, and the cluster can pull it |
| 5. Ship | [Delivery](#delivery) | A merge changes what runs, and a revert puts it back |
| 6. See and recover | [Observability](#observability), [Backup and Recovery](#backup-and-recovery) | An alert reaches a person, and a restore has been run and timed |
| 7. Guard | [Guardrails](#guardrails) | The platform refuses an image that is unsigned or runs as root |
| 8. Open the door | [The Developer's Front Door](#the-developers-front-door), [Running the Platform Itself](#running-the-platform-itself) | A new developer ships a service in a day without a ticket |

Go around the map twice.

- **Lap one** gets one service running in a non-production environment. Build only the rows marked **First**, at stops 1 to 5, then the **First** rows of stop 8: a service template, a first-day guide and a support channel. At stop 6, build metrics, logs and a dashboard, and leave its test for lap two. Stop 7 has no **First** rows.
- **Lap two** makes it safe for real users. Add every row marked **Before production** at every stop, and pass the tests for stops 6 and 7. Rows marked **Later** wait until the problem they solve appears.

Two parts must exist before the cluster they will later run on: a Git repository for the platform's own code, and somewhere to hold the first secrets. Start with a hosted service or one small server for these, as [Needed Wherever It Runs](#needed-wherever-it-runs) lists. The first cluster pulls its images from public registries or from media you carry in. At stop 4 you move those pulls to your own registry.

Do not skip stop 3. Adding identity and secrets later means changing every part built before them.

## Before You Start

This section takes you from an idea to the first commit in five steps. None of it is a tool. Most of it is waiting on other people for purchases, approvals and answers. Ask for quotes and waiting times in step 1, and place the orders as soon as the proposal is approved.

| Step | What you do | You finish with |
| --- | --- | --- |
| 1. Ask | Work through [Questions to Ask](#questions-to-ask) with the people who know, and ask how long each slow item takes | Answers in writing, waiting times, and a list of what nobody could answer |
| 2. Settle | Confirm [A Reason, an Owner and Money](#a-reason-an-owner-and-money) and get [Decisions to Make First](#decisions-to-make-first) made | A decision log |
| 3. Propose | Write the proposal from [Platform Proposal Contents](#platform-proposal-contents) | An approved scope, cost and schedule |
| 4. Prepare | Place the orders for the slow items, and gather what is [Needed Wherever It Runs](#needed-wherever-it-runs) | Hardware on order or accounts open, names and addresses assigned |
| 5. Check | Go down [Ready to Build](#ready-to-build) | Every line true |

### Questions to Ask

Ask these before you design anything. The right column says what each answer changes in the proposal. Write the answers down and send them back to the people who gave them, so a wrong answer is caught now. When nobody can answer a question, list it in the proposal as an open risk with an owner.

#### The Goal and the People

| Ask | The answer changes |
| --- | --- |
| What problem are you solving, and how will you know it is solved? | The scope and the measure of success |
| Who asked for this, who pays for it and who signs off? | Who approves the proposal and each stop on the map |
| Which team will use it first, and how do they ship today? | The first service and the golden path |
| How many teams, services and developers are there now, and in two years? | Sizing and how teams share the platform |
| Who will run it after the build is finished? | How much you rent, how simple the design must be, and the handover |
| What has been tried before, and why did it stop? | The risks you write down first |
| What is the deadline, and what is driving it? | Which stops are in the first phase |

#### Current-State Discovery Questions

| Ask | The answer changes |
| --- | --- |
| What runs today, and where? | Whether this is a new build or a migration, and the migration section of the proposal |
| Where does the source code live, and how is it built and deployed now? | Whether you reuse their Git host and pipelines or bring new ones |
| What do people sign in with? | The identity provider you connect to |
| Which tools are already bought, or required by policy? | The choices that are made for you |
| What monitoring, ticketing and on-call exist? | What the platform reports into |
| Which address ranges are in use, and who controls the firewalls and proxies? | The address plan, and who you need on your side |
| What hardware, cloud accounts and contracts already exist? | Where it runs, and how long you wait |
| Which languages and build tools do the teams use? | The service templates, the image builds and the package mirrors |
| Is there already a certificate authority? | Where certificates come from |

#### Rules and Limits

| Ask | The answer changes |
| --- | --- |
| What data will it hold, and which rules apply to that data? | Location, encryption, logging and who may operate it |
| Who must approve it before it goes live, and what do they require? | The controls you build in, and the schedule |
| Must it work with no internet connection? | Mirrors, packaging and how updates arrive |
| Where must the data stay? | The regions, or the need for your own site |
| What is allowed to leave the network, and which software is approved? | The registry mirror and the list of parts you may use |
| Does a proxy inspect encrypted traffic on the way out? | Whether image pulls and certificate checks work, and which certificates every machine must trust |
| Who is allowed to hold administrator access? | Who can build and operate it, including you |
| What is the budget, and is it money to buy or money to rent? | On premises or off, and what you run yourself |
| How long does a purchase take, and which vendors are approved? | The schedule, and the first order you place |

#### The Workloads

| Ask | The answer changes |
| --- | --- |
| What kinds of workload will run: web services, batch jobs, data pipelines, machine learning, virtual machines? | The runtime, and special hardware such as GPUs |
| Which need to keep data, how much, and how fast does it grow? | Storage, databases and backup size |
| How many users, at what peak, and from where? | Capacity, ingress and the number of sites |
| What does an hour of downtime cost, and during which hours does it matter? | The availability target and the on-call cover |
| How much data can be lost in a failure? | Backup frequency and replication |
| What must it connect to outside itself? | Network links, identity and firewall requests |

#### Day-to-Day Operations

| Ask | The answer changes |
| --- | --- |
| How is a change approved today? | How delivery is designed, and whether a merge can be the approval |
| Which environments exist today, who may deploy to each, and what moves a change from one to the next? | The environments you propose and the promotion rule |
| Who answers when something breaks at night? | The on-call plan, or the need to create one |
| Who patches, and how fast must a fix be applied? | The upgrade plan and how much you automate |
| What evidence must be shown to an auditor, and how often? | Audit logs, compliance tooling and reports |
| Who will train the teams, and who owns the documentation? | The front door, and the handover |

### A Reason, an Owner and Money

| You need | Why | What it looks like | Manual |
| --- | --- | --- | --- |
| A problem stated in numbers | "We want a platform" is not a reason, and you cannot show progress against it | How long a new service takes to reach production today, and the hours lost to hand-built environments | [platform_engineering](/docs/platform_engineering/#platform-effectiveness-metrics) |
| A sponsor | Someone with authority over the budget must defend the work while it is slow | A named leader who agreed to the scope and the cost | - |
| A first user team and one real service | Real requirements come from a real service, not from guesses | One willing product team and the service it will move | [platform_engineering](/docs/platform_engineering/#start-with-the-thinnest-viable-platform) |
| A named owner and a platform team | Shared services with no owner stop being maintained | At least two engineers and a lead. A team that size covers office hours only; cover at night needs a larger rotation | [software_teams](/docs/software_teams/) |
| A written scope | Teams must know what the platform does and what stays theirs | A one-page shared responsibility statement | [platform_engineering](/docs/platform_engineering/#decide-what-the-platform-team-owns) |
| Money to build it and to run it | Running costs continue every year after the build | A three-year cost for hardware or cloud spend, licenses, support and people, so that buying and renting can be compared | [capacity_math](/docs/capacity_math/) |
| The skills, or a plan to get them | A platform nobody on the team can operate is a liability | Each group in this manual with a name or a training plan beside it | - |
| A decision log | Later engineers need to know why each part was chosen | Architecture decision records in Git | [adrs_design_docs](/docs/adrs_design_docs/) |
| One golden path, written down | The parts have no value until one change can travel through them | A page that names each step from commit to production | [golden_path](/docs/golden_path/) |

### Decisions to Make First

Each of these changes what you buy or build. Get each one made, and write it in the decision log with its reason.

| Decision | Why it comes first | Options | Manual |
| --- | --- | --- | --- |
| Where it runs | It decides what you buy, what you rent and how long you wait | On premises, a public cloud, both, or a disconnected site | [Choose Where It Runs](#choose-where-it-runs) |
| Kubernetes or not | Not every system needs it, and the choice shapes every later part | Kubernetes, virtual machines with a container engine, a managed service | [need_kubernetes](/docs/need_kubernetes/) |
| Run a part yourself or rent it | Every part you run needs upgrades and someone on call | Decide part by part: a managed service where one fits, your own where it must be | [platform_engineering](/docs/platform_engineering/#build-buy-or-adopt) |
| Connected or disconnected | A site without internet needs every image, package and update carried to it | Always connected, sometimes connected, never connected | [zarf](/docs/zarf/), [unreliable_networks](/docs/unreliable_networks/) |
| What data it will hold | The kind of data decides location, encryption and who may operate the platform | Public, internal or regulated data, and the rules that come with each | [compliance](/docs/compliance/) |
| Recovery targets | They set the cost of backups and of a second site | How much data you can lose and how long you can be down, in hours | [backup_recovery](/docs/backup_recovery/) |
| An availability target | Each step up in availability costs more than the last | A service level objective for the platform and for each tier of service | [sre](/docs/sre/) |
| How teams share it | One shared cluster and one cluster for each team need different networks, identity and budgets | Shared with namespaces, a cluster for each team, or a mix | [multi_tenancy](/docs/multi_tenancy/) |
| Which environments, and how separate | Each environment is another copy to pay for and keep current, and the separation sets how many clusters and accounts you need | A platform sandbox, one non-production environment and production is the smallest set | [Environments, Layers and Promotion](#environments-layers-and-promotion) |

If the site is disconnected, four rows in the parts tables move up to **First**: a mirror of upstream images, language package repositories, packaging for disconnected sites, and a written way to carry updates in.

### Needed Wherever It Runs

| You need | Why | What it looks like | Manual |
| --- | --- | --- | --- |
| A domain name you control | Every service name and certificate hangs from it | A registered domain with DNS you can change by API | [how_dns_works](/docs/how_dns_works/) |
| An address plan | Ranges that overlap block every later link between sites | Ranges for nodes, pods, services and each site, written down, with none overlapping | [networking](/docs/networking/) |
| A naming convention | Names end up in DNS, certificates, dashboards and bills, and are hard to change | One pattern for environments, clusters, hosts and services | - |
| A source of identity | You need to know where accounts come from before you choose a sign-in tool | The organization's directory, or a decision to run your own | [keycloak](/docs/keycloak/) |
| The security approval path | If the system needs sign-off to run, the reviewers shape the design; learn their rules before you build | A named approver, the list of required controls and a date | [compliance](/docs/compliance/), [stigs](/docs/stigs/) |
| A support decision for each part | Open source is free to download and not free to run | For each part: community support, paid support or a vendor's service | [platform_engineering](/docs/platform_engineering/#build-buy-or-adopt) |
| A starting place for code and secrets | The platform's own code and first secrets must exist before the cluster they will later run on | A hosted Git repository or one small server, and SOPS with age keys or a team password manager for the first secrets | [git](/docs/git/), [secrets](/docs/secrets/) |
| Your own access | A builder with no account, badge or laptop cannot start, and these can take weeks | Named accounts, a way onto the network, site access and any background check the organization requires | - |
| Firewall and proxy requests | Image pulls and sign-in links fail first on a blocked connection | A list of every connection the build needs, submitted to the network owner | [networking](/docs/networking/) |
| A first-boot order | The registry needs a cluster, and the cluster needs images from a registry | A written order that names what each part pulls from on day one | [platform_engineering](/docs/platform_engineering/#the-dependency-direction-rule) |

### Slow Items on Premises

On your own hardware, the wait is for physical things. Order them first: nothing else can start until they arrive.

| You need | Why | What it looks like | Manual |
| --- | --- | --- | --- |
| Space and racks | The room sets the limit on how many machines you can add | A room or a colocation cage, with the rack units counted | [capacity_math](/docs/capacity_math/) |
| Power | A platform on one feed stops when that feed does | Two separate feeds, a UPS sized to the measured load, and power distribution units | [power](/docs/power/#a-and-b-feeds) |
| Cooling | Every watt that goes in comes out as heat | Cooling rated for the whole power budget | [power](/docs/power/#the-power-budget-is-the-cooling-budget) |
| Physical security | Physical access defeats every software control | A locked space, an access list and a way in at night | - |
| Internet and site links | A carrier circuit can take months to install | Two circuits from different carriers, and public addresses | [networking](/docs/networking/) |
| Switches and cabling | Nothing can be installed until the servers have a network | Switches in pairs, a separate management switch, cables and optics | [network_switches](/docs/network_switches/) |
| Servers | Delivery takes weeks or months | Enough nodes for the control plane, the workloads and storage, plus a spare | [servers_oob](/docs/servers_oob/), [capacity_math](/docs/capacity_math/) |
| Storage hardware | State needs disks sized for growth, not for today | Disks in the nodes or a storage system, with spare capacity | [rook](/docs/rook/), [longhorn](/docs/longhorn/) |
| Out-of-band management | You must be able to fix a server that will not boot without driving to it | A management controller in every server, on its own network | [servers_oob](/docs/servers_oob/#secure-the-bmc) |
| Hardware support and spares | A failed part with no replacement is an outage that lasts until shipping does | A support contract with a response time, and spare disks and power supplies on site | - |
| Hands on site | Some faults need a person at the machine | Staff with access, or a remote hands service | - |
| A place for backups to go | A backup stored beside the original is lost with it | A second site, or rented storage elsewhere | [backup_recovery](/docs/backup_recovery/) |

### Slow Items Off Premises

On a public cloud, the wait is for agreements, accounts and limits. The machines are ready in minutes, but only after these are.

| You need | Why | What it looks like | Manual |
| --- | --- | --- | --- |
| A contract and a way to pay | Buying a cloud service can take as long as buying hardware | An agreement, a billing account and a support plan | - |
| An account structure | A separate account is the strongest wall a cloud gives you | Separate accounts, subscriptions or projects for production, non-production and shared services | [aws](/docs/aws/), [azure](/docs/azure/), [gcp](/docs/gcp/) |
| A protected root account | The first account can delete everything | Multi-factor sign-in, no daily use and a written emergency procedure | - |
| Budgets, alerts and tags | A cloud bill has no ceiling unless you set one | A budget with alerts for each account, and required tags for owner and environment | - |
| Regions | Law and distance decide them, and changing later is a migration | A main region and a recovery region | - |
| Raised quotas | New accounts start with low limits, and raising them can take days | The limits you will reach, requested before you build | - |
| Sign-in from your directory | People should reach the cloud with the account they already have | Single sign-on from your directory to the console and the command line | [aws_cli](/docs/aws_cli/), [azure_cli](/docs/azure_cli/), [gcloud_cli](/docs/gcloud_cli/) |
| A baseline for every account | Each new account should start with networks, audit logs and rules in place | Code that sets up an account the same way every time, often called a landing zone | [terraform](/docs/terraform/) |
| Links to your other sites | Cloud workloads usually need to reach something you already run | A VPN or a private circuit to offices and data centers | [wireguard](/docs/wireguard/) |
| An estimate of data transfer cost | Traffic that leaves a cloud is billed by volume | A monthly estimate of data leaving each region | - |
| An exit note for each rented service | A managed service is easy to start and hard to leave | One paragraph for each service on what leaving would take | [platform_engineering](/docs/platform_engineering/#exit-cost-and-the-maintenance-tail) |

### Platform Proposal Contents

The proposal turns the answers into a document a sponsor can approve and you can build from. Each row is a section.

| Section | What it says |
| --- | --- |
| The problem and the measure | What is wrong today, in numbers, and the number that will show it is fixed |
| Scope | What the platform will do in this phase, and a plain list of what it will not |
| Answers and open questions | What you were told, and what nobody could answer, each with an owner |
| Who provides what | What the organization must supply and by when: access, hardware, accounts, people, decisions |
| Where it runs | On premises, off premises or both, and the reason |
| Options considered | The main alternative for each large choice, and why it was not chosen |
| The parts list | Every part from this manual, marked build, rent, reuse or leave out |
| The design on one page | One diagram of the parts and how a change travels through them |
| Environments and promotion | Which environments exist, how they are separated, and what moves an application and a platform change forward |
| Layers | The platform's layers, the owner of each, and how each is upgraded |
| The build order | The stops on [The Map](#the-map), each with its test |
| Sizing and cost | What to buy or rent, the cost to build and the cost to run each year |
| People | Who builds, who runs it afterward, and the training between the two |
| The schedule | The stops in order, with every slow item and its waiting time shown |
| Migration | Which existing workloads move, in what order, and what stays where it is |
| Risks | What could stop the work, and what you would do about each |
| Acceptance | The tests that show the platform is finished |
| Handover | The documents, runbooks and on-call transfer you will leave behind |
| Decisions needed | What the sponsor must decide, and by which date |
| Changes | How a change to the scope is asked for, priced and approved |

### Ready to Build

This is the gate between planning and building. When every line is true, start at stop 1 of [The Map](#the-map).

- [ ] The proposal is approved, and the scope is agreed in writing.
- [ ] You know by name the sponsor, the security approver, the network owner, the identity owner and the first user team.
- [ ] The decisions in [Decisions to Make First](#decisions-to-make-first) are in the decision log.
- [ ] On premises: the hardware is racked, powered, cabled and reachable. Off premises: the accounts exist and the quotas are raised.
- [ ] You have your own administrator accounts, not shared ones, and a way in: a VPN, a bastion host or out-of-band management.
- [ ] Address ranges are assigned to you, and a DNS zone is yours to change.
- [ ] A Git repository exists for the platform's code, and you can push to it.
- [ ] You have a place to keep secrets from the first day, such as SOPS with age keys or a team password manager.
- [ ] The identity source is reachable, and a test group with test users exists.
- [ ] The firewall and proxy requests are approved and open.
- [ ] You can pull the images and packages you need, or you have them on media.
- [ ] Licenses and support contracts are in hand.
- [ ] The first service is chosen, and its team has time set aside.
- [ ] The first-boot order is written.
- [ ] The test for each stop on the map is agreed with the sponsor.
- [ ] You know how to reach people: a shared channel, a meeting schedule and the hours when changes are allowed.

## Choose Where It Runs

On premises means machines you own, in a room you control. Off premises means machines you rent from a public cloud. The parts of a platform are the same in both. What changes is who builds each part, what you pay and what you wait for.

| Question | On premises | Off premises |
| --- | --- | --- |
| What you pay | Hardware up front, then power, space and people | By the hour, for as long as it runs |
| Time to the first machine | Weeks or months | Minutes, once the account exists |
| Who repairs hardware | You | The provider |
| What stays yours | Everything | Accounts, identity, network rules, data, configuration and the bill |
| Works without internet | Yes | No |
| Growing | You buy ahead of need | You rent as needed, within your quotas |
| Where the data is | Where you put it | In the regions the provider offers |
| The usual surprise | Capacity or a hardware fault you did not plan for | A bill or a dependence you did not plan for |

Choose on premises when the data must stay on a site, when the site can lose its internet link, or when the load is steady and you already have the room and the staff. Choose off premises when speed matters most, when the load swings, or when the team is too small to run hardware. If you run both, both lists in [Before You Start](#before-you-start) apply, and you add two parts: the link between the sites and one identity that works on each. A small site at the edge is the on-premises list at a smaller size; [the Edge Hardware manual](/docs/edge_hardware/) and [the Unreliable Networks manual](/docs/unreliable_networks/) cover what changes there.

### Build Versus Rent by Component Group

| Group | On premises you build | Off premises you can rent |
| --- | --- | --- |
| A place to run | Racks, power, switches, servers and a way to install them | Accounts, virtual networks and virtual machines |
| Identity, secrets and certificates | An identity provider, a secrets store, a certificate authority | The provider's identity, secrets and certificate services, joined to your directory |
| Source code and builds | A Git host and build runners | A hosted Git service with hosted runners |
| Artifact storage | A registry you run | A managed registry |
| A runtime for workloads | A Kubernetes distribution you install and upgrade | A managed Kubernetes service; node upgrades, add-ons and workloads stay yours |
| Storage and data services | A storage system and databases you run | Managed disks, object storage and database services |
| Delivery | A GitOps controller | The same controller; few teams rent this |
| Guardrails | Admission policy and scanners | The same, plus the provider's account-wide rules |
| Observability | A metrics and logging stack you run | The provider's monitoring, or your own stack |
| Backup and recovery | A second site, or rented storage elsewhere | A second region or a second account |
| The developer's front door | Templates, documentation, self-service | The same |

A rented part still appears in the tables that follow. You still choose it, configure it, pay for it and back up what it holds.

## Environments, Layers and Promotion

Two things move through a platform: the applications that teams ship, and the platform itself. Each needs places to be tried before production and a rule for moving forward. Decide this before you build, because it sets how many clusters, accounts and copies of each part you need.

### The Environments You Need

An environment is one complete place where software runs. The names vary between organizations; the purposes do not.

| Environment | What it is for | How a change arrives | Data |
| --- | --- | --- | --- |
| Platform sandbox | The platform team tries platform changes here first. It is allowed to break | The platform team, at any time | None that matters |
| Development | A developer sees a change running minutes after it merges | Automatically, on merge | Made-up data |
| Test or QA | Automated and manual tests run against a copy that holds still | Automatically, when development passes | Made-up or masked data |
| Staging | A last rehearsal, built to match production in shape and settings | By promotion | Made-up or masked data |
| Production | Real users | By promotion, with the approval the organization requires | Real data |

The smallest workable set is three: a platform sandbox, one non-production environment and production. A small organization often combines development and test. Add an environment only when it catches problems the others miss, because each one is another copy to pay for and keep current.

How far apart the environments sit is a separate choice:

| Separation | What it protects against | Cost |
| --- | --- | --- |
| Namespaces in one cluster | Accidents between teams | Lowest. A cluster fault or a bad platform change reaches every environment |
| A cluster for each environment | A platform change or cluster fault in one environment reaching another | A second set of cluster services to run |
| An account, network or site for each environment | A mistake or an attacker with wide access in one environment reaching another | Highest. Separate networks, credentials and bills |

Give production its own cluster, and its own account or network where you can. Development and test can share one.

### Promotion Paths for Applications and Platforms

Promotion is moving one tested thing from one environment to the next without rebuilding it. A platform has two promotion paths.

| What is promoted | The unit | The path | What lets it move forward |
| --- | --- | --- | --- |
| An application | One image, built once and named by its digest | Development, test, staging, production | Tests pass, plus an approval where the organization requires one |
| The platform | One platform stack: a version of every platform part, tested together | Platform sandbox, non-production clusters, production clusters | Platform tests pass, then a waiting period in non-production |

Both paths need the same parts.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| One build, used everywhere | If each environment builds its own copy, you test one thing and ship another | The pipeline builds once and every environment pulls that image | [golden_path](/docs/golden_path/#stage-8-promote-the-same-digest-to-staging-and-production) | First |
| Promotion by digest | A tag can be moved to different contents; a digest cannot | The digest written into Git for each environment | [golden_path](/docs/golden_path/#stage-8-promote-the-same-digest-to-staging-and-production) | First |
| Settings kept apart from the artifact | Settings are the only thing that should differ between environments | A values file or an overlay for each environment, in Git | [helm](/docs/helm/) | First |
| A record of what runs where | You must be able to answer "which version is in production?" from Git | An environment repository with one folder for each environment | [golden_path](/docs/golden_path/#write-the-environment-repository) | First |
| A written rule for each step | Everyone must know who or what moves a change forward | Automatic when tests pass, or an approved pull request | [delivery_discipline](/docs/delivery_discipline/) | First |
| Environments that match | A test in an environment unlike production proves little about production | The same code builds every environment, with the differences listed | [delivery_discipline](/docs/delivery_discipline/#configuration-drifts-between-environments) | Before production |
| A platform stack with a version | The platform can only be promoted if its parts are pinned and tested as one set | A file in Git that pins the version of every part; a Zarf package or UDS bundle for a disconnected site | [zarf](/docs/zarf/), [uds](/docs/uds/) | Before production |
| Platform tests | After a platform change, something must show that teams can still deploy | A sample service deployed through the golden path in each environment | [testing](/docs/testing/) | Before production |
| A promotion tool | With many services, promotions edited by hand go wrong | A pipeline job that opens the pull request, Kargo | [golden_path](/docs/golden_path/#promote-with-kargo) | Later |

### The Platform in Layers

Build and upgrade the platform as layers. Each layer depends only on the layers under it, has one owner and its own version, and is upgraded on its own.

| Layer | Parts from this manual | Built at stop | Changes as |
| --- | --- | --- | --- |
| Site or account | Machines, networks, DNS, cloud accounts | 1 | A change to infrastructure code |
| Host and cluster | Operating system image, container runtime, Kubernetes, pod network | 1 and 2 | A new node image or cluster version |
| Cluster services | Ingress, certificates, secret delivery, storage, policy, metrics and log collection | 2, 3, 6 and 7 | A new platform stack |
| Platform services | Identity provider, Git host, CI, registry, GitOps controller, dashboards | 3, 4 and 5 | A new platform stack |
| Developer interface | Templates, documentation, self-service | 8 | A new template version |
| Applications | The services teams ship | After stop 8 | The application promotion path |

Four rules make the layers useful:

- Give every layer a named owner and a version number.
- Let a layer depend only on layers below it. [The Dependency Direction Rule](/docs/platform_engineering/#the-dependency-direction-rule) explains why.
- Upgrade one layer at a time, and promote that change through every environment before you start the next.
- Keep what belongs to one site (its names, addresses and secrets) in separate files from the shared layer code, so an upgrade cannot overwrite it.

[Layer the Platform](/docs/platform_engineering/#layer-the-platform) covers how to draw the layers and keep them apart.

## A Place to Run

This group is the machines, the network and the names that every other group sits on. The first table applies wherever the platform runs. The two after it list what differs on your own hardware and on a public cloud.

### Wherever It Runs

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| A network plan | Address ranges that overlap are expensive to change later | Address ranges for nodes, pods and services; subnets; firewall rules | [networking](/docs/networking/) | First |
| DNS you can change by API | Every service needs a name, and people must not type addresses | A cloud DNS zone, an internal DNS server | [how_dns_works](/docs/how_dns_works/) | First |
| Time synchronization | Certificates, logs and consensus all fail when clocks disagree | chrony, the cloud's time service | [automation_layer](/docs/automation_layer/) | First |
| A load balancer | The cluster's own address and the ingress need one stable entry point in front of changing machines | A cloud load balancer, HAProxy on two hosts | [haproxy](/docs/haproxy/) | First |
| Infrastructure as code | A platform you cannot rebuild from Git is a platform you cannot recover | Terraform or OpenTofu, Pulumi, Ansible | [terraform](/docs/terraform/), [pulumi](/docs/pulumi/), [ansible](/docs/ansible/) | First |
| Administrator access | Operators need a way in that is not open to the internet | A bastion host, WireGuard, a mesh VPN | [ssh](/docs/ssh/), [wireguard](/docs/wireguard/), [netbird](/docs/netbird/) | First |
| A hardened operating system image | Every node starts from the same known baseline | A minimal distribution with a hardening profile applied | [linux_hardening](/docs/linux_hardening/), [node_hardening](/docs/node_hardening/) | Before production |
| A second failure domain | One rack, zone or site failing must not stop everything | A second rack, a second availability zone, a second site | [platform_engineering](/docs/platform_engineering/#failure-domains) | Before production |

### On Premises

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| Servers, racked and reachable | The cluster's nodes are these machines; nothing runs until they answer on the network | Rack servers, edge devices | [servers_oob](/docs/servers_oob/), [edge_hardware](/docs/edge_hardware/) | First |
| Switches and an edge router or firewall | The machines need a network, and the network needs a guarded way out | Switches in pairs, a firewall at the edge | [network_switches](/docs/network_switches/) | First |
| A way to install machines | Installing by hand does not repeat and does not scale | Network boot, MAAS, Tinkerbell, Metal3 | [servers_oob](/docs/servers_oob/#provision-bare-metal) | First |
| Out-of-band management in use | A server that will not boot must be fixable from a desk | IPMI or Redfish on a separate network | [servers_oob](/docs/servers_oob/) | First |
| Power that survives an outage | A power cut must end in a clean shutdown, not a corrupt disk | A UPS with a shutdown order | [power](/docs/power/) | Before production |
| Hardware monitoring | A failing disk or fan should page you before it stops | Collectors that read the management controllers and disk health | [servers_oob](/docs/servers_oob/#deploy-hardware-monitoring) | Before production |
| A firmware baseline | Mixed firmware gives faults you cannot reproduce | A recorded version for each model, and a staged way to update | [servers_oob](/docs/servers_oob/#update-firmware-across-a-fleet) | Before production |
| A hypervisor | Virtual machines let a few servers carry many separate roles | Proxmox VE, KVM with libvirt, VMware vSphere | [bare_metal_hypervisors](/docs/bare_metal_hypervisors/) | Later |

### Off Premises

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| An account for each environment | A mistake in development must not be able to reach production | Accounts, subscriptions or projects under one organization | [aws](/docs/aws/), [azure](/docs/azure/), [gcp](/docs/gcp/) | First |
| A virtual network | Workloads need private addresses and a controlled way out | A virtual network with private and public subnets | [aws](/docs/aws/), [azure](/docs/azure/), [gcp](/docs/gcp/) | First |
| Compute | The cluster's nodes are these machines | Virtual machines, managed node groups | [aws](/docs/aws/), [azure](/docs/azure/), [gcp](/docs/gcp/) | First |
| Roles in place of long-lived keys | A key in a file is a key that leaks | Roles assumed through single sign-on, workload identity for services | [aws_cli](/docs/aws_cli/), [azure_cli](/docs/azure_cli/), [gcloud_cli](/docs/gcloud_cli/) | First |
| The provider's audit log, kept | After an incident you need to know which account did what | The provider's activity log, sent to a separate account | [aws](/docs/aws/), [azure](/docs/azure/), [gcp](/docs/gcp/) | Before production |
| Account-wide rules | Some settings must be impossible, not discouraged | Organization policies that block public storage or unapproved regions | [aws](/docs/aws/), [azure](/docs/azure/), [gcp](/docs/gcp/) | Before production |
| Cost alerts that reach a person | A runaway resource bills by the hour until someone notices | Budget alerts, anomaly detection | - | Before production |

## Identity, Secrets and Certificates

Every other part needs to know who is asking and whether they are allowed. It runs on the first cluster, so it comes straight after stop 2.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| An identity provider with single sign-on | One account for each person, removed in one place when they leave | Keycloak, Dex, a cloud or corporate directory | [keycloak](/docs/keycloak/) | First |
| Groups mapped to roles | Access is granted to a team, not typed in by hand for each person | Role-based access control fed by directory groups | [kubernetes_security](/docs/kubernetes_security/) | First |
| A secrets store | Passwords and keys must not sit in plain text in Git, images or chat | OpenBao or Vault, a cloud secrets manager | [secrets](/docs/secrets/) | First |
| Encrypted secrets in Git | The first secrets are needed before the store is running | SOPS with age, Sealed Secrets | [secrets](/docs/secrets/) | First |
| A way to deliver secrets to workloads | Apps must read secrets from the store at run time, not from a file in Git | External Secrets Operator, the Secrets Store CSI Driver | [secrets](/docs/secrets/) | First |
| Certificate issuance and renewal | A certificate renewed by hand is eventually forgotten, and the service stops when it expires | cert-manager with an ACME service, or with an internal certificate authority such as step-ca | [cert_manager](/docs/cert_manager/), [tls_certificates](/docs/tls_certificates/) | First |
| Key management for encryption at rest | Stored data and backups need keys that are not kept beside them | A cloud key management service, a hardware security module | [cryptography](/docs/cryptography/) | Before production |
| An emergency account | When single sign-on is down, you still need a way in to repair it | One local administrator account, sealed, logged and tested on a schedule | - | Before production |
| Workload identity between services | Services should prove who they are to each other without a shared password | SPIFFE and SPIRE, a cloud workload identity | [spire](/docs/spire/), [mtls_x509](/docs/mtls_x509/) | Later |
| A sign-in proxy | Tools with no login of their own still need one | OAuth2 Proxy | [oauth2_proxy](/docs/oauth2_proxy/) | Later |

## Source Code and Builds

This group turns a code change into a tested, signed artifact. [The Software Factory manual](/docs/software_factory/) shows how its parts connect.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| Git hosting with pull requests | Every change needs a record, a review and a protected main branch | GitLab, Forgejo or Gitea, GitHub | [git](/docs/git/), [gitlab](/docs/gitlab/) | First |
| A CI system and runners | Builds and tests must run the same way for every change | GitLab CI, GitHub Actions, Tekton, Jenkins | [pipelines](/docs/pipelines/) | First |
| A way to build container images | The container is the unit the rest of the platform moves | BuildKit, Buildah, Cloud Native Buildpacks, ko | [docker](/docs/docker/), [podman](/docs/podman/) | First |
| Automated tests in the pipeline | A pipeline that only builds proves nothing about the change | Unit, integration and smoke tests | [testing](/docs/testing/) | First |
| Review rules | A second person reads every change before it merges | Required approvals, code owners | [pr_review](/docs/pr_review/) | First |
| Approved base images | Every image inherits the flaws of the image under it | A small set of minimal, patched base images | [container_security](/docs/container_security/#choose-a-hardened-base-image) | Before production |
| Vulnerability scanning and a bill of materials | You need to know what is inside an image and what is wrong with it | Trivy, Grype, Syft | [trivy](/docs/trivy/) | Before production |
| Signing and provenance | The runtime needs proof that an image came from your pipeline | Cosign, in-toto attestations | [cosign](/docs/cosign/) | Before production |
| Secret scanning | A key committed to Git must be caught before someone else finds it | Gitleaks, the Git host's own scanner | [secrets](/docs/secrets/) | Before production |
| Dependency updates | Old dependencies are where most known flaws come from | Renovate, Dependabot | - | Later |

## Artifact Storage

Builds need a place to put what they make, and the runtime needs a place to pull from. Both should be a registry you control, so an outage at a public registry does not stop your deployments.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| A container registry | Images need one home, addressed by digest, that the runtime can always reach | Harbor, Zot, a cloud registry | [harbor](/docs/harbor/) | First |
| Storage for charts and other OCI artifacts | Packages, signatures and bills of materials travel with the image | The same registry | [helm](/docs/helm/) | First |
| A mirror of upstream images | A public registry outage or rate limit must not stop your deploys | A pull-through cache or replicated project in the registry | [harbor](/docs/harbor/) | Before production |
| Retention and cleanup rules | A registry with no cleanup fills its disk | Tag retention, garbage collection | [harbor](/docs/harbor/) | Before production |
| Language package repositories | Builds should not depend on public package indexes being up | Nexus Repository, Artifactory, Pulp | - | Later |

## A Runtime for Workloads

This group is where containers run. The rows assume Kubernetes, the common choice. With another orchestrator you need the same functions: scheduling, a network between workloads and a way for traffic to get in.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| A container runtime | Something on each node has to start the containers | containerd, CRI-O | [containerd](/docs/containerd/), [cri_o](/docs/cri_o/) | First |
| An orchestrator | Workloads need scheduling, restarts and rolling updates | Kubernetes (a managed service, RKE2, k3s), a container engine with systemd | [kubernetes](/docs/kubernetes/), [podman](/docs/podman/) | First |
| A pod network | Containers on different nodes must reach each other | Cilium, Calico, Flannel | [cilium](/docs/cilium/) | First |
| Service discovery | A pod's address changes on every restart, so services must find each other by name | CoreDNS | [coredns](/docs/coredns/) | First |
| Ingress or a gateway | Outside traffic needs a route to the right service, with TLS | Traefik, Envoy Gateway, NGINX Gateway Fabric, HAProxy | [traefik](/docs/traefik/), [envoy](/docs/envoy/), [nginx](/docs/nginx/) | First |
| Load balancer addresses for services | On your own hardware, nothing hands an outside address to a service unless you add it | MetalLB, kube-vip, Cilium | [bare_metal_hypervisors](/docs/bare_metal_hypervisors/) | First, on premises |
| DNS records created automatically | A new service should get its name without a person editing DNS | ExternalDNS | - | Before production |
| A tenancy model | Teams sharing a cluster need limits and separation | Namespaces with quotas, a cluster for each team | [multi_tenancy](/docs/multi_tenancy/) | Before production |
| Cluster lifecycle | You will create, upgrade and replace clusters many times | A managed service, Cluster API, the distribution's installer | [cluster_api](/docs/cluster_api/) | Before production |
| Autoscaling | Load changes, and idle machines cost money | Horizontal Pod Autoscaler, KEDA, a node autoscaler | [cluster_autoscaling](/docs/cluster_autoscaling/), [keda](/docs/keda/) | Later |
| A service mesh | Some rules require every connection between services to be encrypted and authorized, and a mesh does that without changing the apps | Istio, Linkerd. The Linkerd project publishes only edge releases; stable builds come from its vendor | [istio](/docs/istio/), [linkerd](/docs/linkerd/) | Later |
| Virtual machines beside containers | Some workloads cannot be put in a container | KubeVirt | [kubevirt](/docs/kubevirt/) | Later |
| GPU support | Machine learning workloads need the cluster to find and share GPUs | NVIDIA GPU Operator, device plugins | [genai_kubernetes](/docs/genai_kubernetes/) | Later |

## Storage and Data Services

This group holds everything that must still be there after a restart: files, objects, database rows and messages.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| Volume storage | Any workload that keeps files needs a disk that follows it | Cloud disks, Longhorn, Rook with Ceph | [longhorn](/docs/longhorn/), [rook](/docs/rook/) | First |
| Object storage | Backups, logs, artifacts and many apps store data as objects | A cloud object store, Ceph Object Gateway, SeaweedFS | [object_storage](/docs/object_storage/) | Before production |
| A database offering | When several teams need the same database, one supported offering replaces several hand-built copies | A cloud database service, a PostgreSQL operator such as CloudNativePG | [databases](/docs/databases/) | Later |
| A cache | Some services keep sessions or computed results in memory, shared between their copies | Valkey, Redis | - | Later |
| Messaging and events | Services that must not wait for each other need a broker | Kafka, NATS, an MQTT broker | [kafka](/docs/kafka/), [nats](/docs/nats/), [mqtt](/docs/mqtt/) | Later |

Until there is a database offering, the first service runs its own database on volume storage, or uses the provider's database service. Either way its backups are a **Before production** row in [Backup and Recovery](#backup-and-recovery).

## Delivery

This group moves the signed artifact into each environment and checks that it works there.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| A packaging format | A deployment needs one reviewed description of what to run | Helm, Kustomize, Carvel | [helm](/docs/helm/), [carvel](/docs/carvel/) | First |
| A GitOps controller | Git is the record of what should run, and a controller makes it true | Argo CD, Flux | [argocd](/docs/argocd/), [flux](/docs/flux/) | First |
| Environments and a promotion rule | A change is proven somewhere safe before it reaches users | The set in [Environments, Layers and Promotion](#environments-layers-and-promotion) | [delivery_discipline](/docs/delivery_discipline/), [golden_path](/docs/golden_path/) | First |
| A tested rollback | The fastest fix for a bad release is the previous one | A revert in Git, the controller's rollback | [delivery_discipline](/docs/delivery_discipline/) | First |
| Verification after deploy | A deploy that finished is not a deploy that works | Health checks, smoke tests, an automated analysis step | [golden_path](/docs/golden_path/) | Before production |
| Progressive delivery | A risky release reaches a few users before all of them | Argo Rollouts, Flagger | - | Later |
| Feature flags | Releasing code and turning a feature on become separate decisions | OpenFeature with a flag service | - | Later |
| Packaging for disconnected sites | A site with no internet needs everything carried to it | Zarf, UDS | [zarf](/docs/zarf/), [uds](/docs/uds/) | Later |

## Guardrails

This group makes the platform refuse what you decided it must not run, and records who did what.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| Admission policy | The cluster rejects workloads that break the rules, before they start | Kyverno, OPA Gatekeeper, validating admission policies | [kyverno](/docs/kyverno/), [opa](/docs/opa/) | Before production |
| Pod security standards | Containers must not run as root or reach the host by default | Pod Security Admission | [kubernetes_security](/docs/kubernetes_security/#pod-security-standards-and-admission) | Before production |
| Network policy | A compromised pod must not reach every other pod | Default deny with named exceptions. Confirm that the pod network enforces policy; some defaults do not | [cilium](/docs/cilium/) | Before production |
| Signature checks at admission | Signing has no effect until the cluster refuses an unsigned image | A verification policy in Kyverno or the Sigstore policy controller | [cosign](/docs/cosign/), [container_security](/docs/container_security/#enforce-at-admission) | Before production |
| Audit logs | After an incident you need to know who changed what | The API server audit log, shipped off the cluster | [kubernetes_security](/docs/kubernetes_security/#record-who-did-what-with-audit-logging) | Before production |
| Posture scanning | Settings drift away from the baseline unless something checks them | Kubescape, kube-bench, Trivy | [kubescape](/docs/kubescape/) | Before production |
| Protection for public entry points | Anything reachable from the internet is probed and attacked | A web application firewall, the provider's denial-of-service protection, rate limits | - | Before production, if public |
| Runtime threat detection | Some attacks only show while the workload runs | Falco, Tetragon, KubeArmor | [falco](/docs/falco/) | Later |
| Compliance evidence | A regulated system must show proof that each control is in place | Lula, a STIG profile | [lula](/docs/lula/), [compliance](/docs/compliance/), [stigs](/docs/stigs/) | Later |

## Observability

This group shows what the platform and its apps are doing. Build the first three rows before the first service goes live, so they are already collecting data when the first fault happens.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| Metrics | Numbers over time show load, errors and saturation | Prometheus, with Thanos or Mimir for long retention | [prometheus](/docs/prometheus/) | First |
| Logs in one place | Logs on a node are gone when the node is | Fluent Bit with Loki or OpenSearch | [fluent_bit](/docs/fluent_bit/) | First |
| Dashboards | People need a shared picture during an incident | Grafana | [grafana](/docs/grafana/) | First |
| Alerts with a route to a person | A fault must reach someone who can act on it | Alertmanager with an on-call tool | [prometheus](/docs/prometheus/), [sre](/docs/sre/) | Before production |
| A check from outside | The platform cannot report that it is unreachable | A probe that requests a page from a second location | [observability](/docs/observability/) | Before production |
| Service level objectives | A written target settles whether a fault needs action | An objective and an error budget for each service | [sre](/docs/sre/) | Before production |
| Traces | One request crosses many services, and logs alone do not show the path | OpenTelemetry with Jaeger or Tempo | [opentelemetry](/docs/opentelemetry/), [jaeger](/docs/jaeger/) | Later |
| Cost visibility | Teams cannot lower a bill they cannot see | OpenCost | - | Later |

## Backup and Recovery

This group lets you return every team's work after a mistake, a failure or an attack. A backup counts only after you have restored from it and timed the restore.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| Backups of cluster state | Losing the control plane's data loses every object in the cluster | etcd snapshots where you run the control plane. With a managed service, rebuild the cluster's state from Git | [etcd](/docs/etcd/) | Before production |
| Backups of workloads and volumes | A deleted namespace or a failed disk should be an inconvenience | Velero, the storage system's snapshots | [velero](/docs/velero/) | Before production |
| Database backups with point-in-time recovery | A bad write must be reversible to the minute before it | pgBackRest, Barman, the cloud service's recovery | [databases](/docs/databases/) | Before production |
| Backups of what the platform depends on | Git, the registry, the secrets store and the identity provider are data too | Each tool's own export, stored with the rest | [backup_recovery](/docs/backup_recovery/) | Before production |
| An off-site copy with separate credentials | An attacker or a mistake with full access must not reach the backups | A second account or site, with object lock | [backup_recovery](/docs/backup_recovery/), [object_storage](/docs/object_storage/) | Before production |
| A restore test on a schedule | A backup that completes can still fail to restore | A timed restore into an empty environment | [backup_recovery](/docs/backup_recovery/#testing-restores-on-a-schedule) | Before production |
| A rebuild procedure | When a site is lost, you rebuild from Git and restore the data | Infrastructure as code plus a written recovery runbook | [platform_engineering](/docs/platform_engineering/#runbooks-that-work-under-pressure) | Before production |

## The Developer's Front Door

This group is how a developer uses everything above without asking the platform team.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| A service template | A new service should start with the pipeline, checks and deployment already working | A template repository, Backstage software templates, Copier | [golden_path](/docs/golden_path/), [backstage](/docs/backstage/) | First |
| Documentation with a first-day path | A new developer should reach a running service by following one page | A getting-started page that ends with a running service | [platform_engineering](/docs/platform_engineering/#support-and-documentation-are-product-features) | First |
| A support channel | Users need one public place to ask, and you need to see what they ask | A chat channel and an issue tracker | [platform_engineering](/docs/platform_engineering/#support-and-documentation-are-product-features) | First |
| Self-service for common requests | A namespace, an environment or a database should not need a ticket | A pull request to a Git repository, Crossplane | [crossplane](/docs/crossplane/) | Before production |
| A local development setup | Developers need to run and test before they push | kind or k3d, Dev Containers, Tilt, Skaffold | - | Before production |
| A portal and service catalog | With many services, people need to find what exists and who owns it | Backstage | [backstage](/docs/backstage/) | Later |
| A platform API or command-line tool | Automation needs something steadier than a web page | A small CLI, Crossplane composite resources | [crossplane](/docs/crossplane/) | Later |

## Running the Platform Itself

Once the parts are live, the platform team needs its own working practices. None of these is a tool you install.

| You need | Why | Common choices | Manual | When |
| --- | --- | --- | --- | --- |
| A copy of the platform for testing changes | An upgrade should fail somewhere other than production first | The platform sandbox: a smaller cluster built from the same code | [delivery_discipline](/docs/delivery_discipline/) | Before production |
| An upgrade plan for every part | Every part has its own release cycle and support dates | A list of versions, support dates and an owner for each | [platform_engineering](/docs/platform_engineering/#day-2-operations) | Before production |
| Operating system patching for nodes | Unpatched nodes are the most common known weakness, and patching needs reboots that must not stop workloads | Automatic updates with controlled reboots (kured), system-upgrade-controller, or replacing nodes with a new image | - | Before production |
| An owner and a deadline for security findings | Scan results that nobody owns are not fixed | A rule that names who fixes a finding and how fast, by severity | - | Before production |
| A security test before go-live | The approver, or an outside tester, should try to break it before an attacker does | A penetration test, or the approver's own assessment | - | Before production |
| An on-call rotation and incident process | Someone must answer, and know what to do, when it breaks at night | A rotation, severity levels, a review after each incident | [incidents_postmortems](/docs/incidents_postmortems/), [sre](/docs/sre/) | Before production |
| Runbooks | The person on call is not always the person who built it | One page for each known failure | [platform_engineering](/docs/platform_engineering/#runbooks-that-work-under-pressure) | Before production |
| A triage method | Under pressure, people need an order in which to look | A fixed first five minutes | [platform_triage](/docs/platform_triage/) | Before production |
| Capacity tracking | Running out of disk, addresses or quota is predictable | Headroom targets and a monthly review | [capacity_math](/docs/capacity_math/) | Before production |
| A measure of whether it works | You need a number to show the sponsor that the platform helps | Time to a first deploy, adoption, delivery metrics | [platform_engineering](/docs/platform_engineering/#platform-effectiveness-metrics) | Before production |
| A change log and a deprecation rule | Users depend on what you promised, and need warning when it changes | A published change log and a notice period | [platform_engineering](/docs/platform_engineering/) | Before production |

## A Starter Set

Use this table for any part where the organization has no tool and no rule that picks one. It names a workable choice for the main parts marked **First**, so a first build does not stall on comparing options. Where the organization already runs a tool for a part, use that tool.

| Part | On premises | Off premises |
| --- | --- | --- |
| Infrastructure as code | OpenTofu for anything with an API, Ansible for hosts | OpenTofu |
| Installing machines | Network boot with the distribution's installer | The provider's machine images |
| Administrator access | WireGuard to a bastion host | The provider's session service, or WireGuard to a bastion host |
| Time synchronization | chrony, pointed at two or more time sources | The provider's time service |
| Kubernetes | RKE2 | The provider's managed Kubernetes service |
| Pod network | Cilium | The managed service's default, after you confirm it enforces network policy |
| Load balancer | HAProxy in front of the cluster's address; MetalLB for service addresses | The provider's load balancer |
| Ingress | Traefik | Traefik |
| Certificates | cert-manager with step-ca as the internal certificate authority | cert-manager with an ACME service |
| Identity | Keycloak, connected to the organization's directory | The organization's directory, directly or through Keycloak |
| Secrets | SOPS with age to start, then OpenBao with External Secrets Operator | SOPS with age to start, then the provider's secrets manager with External Secrets Operator |
| Git hosting and CI | GitLab | A hosted Git service with its own CI |
| Image builds | BuildKit in the pipeline | The same |
| Registry | Harbor | The provider's registry |
| Volume storage | Longhorn for a few nodes, Rook with Ceph for more | The provider's disks |
| Object storage | The object gateway of Rook with Ceph | The provider's object store |
| Packaging | Helm | Helm |
| GitOps | Argo CD | The same |
| Metrics and dashboards | Prometheus and Grafana | The same, or the provider's monitoring |
| Logs | Fluent Bit sending to Loki | The same, or the provider's logging |
| Service template | A template repository in the Git host | The same |

On the second lap, add these first, in this order: backups with Velero to object storage and a timed restore, Trivy scanning in the pipeline, image signing with Cosign, then admission policy with Kyverno.

## Components to Defer Until Needed

Every part is something to upgrade, secure and be paged about. Leave these out until you have the problem in the right column.

| Part | Add it when |
| --- | --- |
| A service mesh | You need encrypted, authorized traffic between services and cannot get it from the pod network |
| A portal | You have more services than people can keep track of in a list |
| A second cluster | One cluster cannot meet an isolation, location or availability need |
| Tracing | Requests cross enough services that logs no longer show where time goes |
| Progressive delivery | A full rollout to all users at once has become too risky |
| Runtime threat detection | Admission policy and posture scans are in place and tuned |
| A database offering | A second team asks for the same database the first one runs |
| Messaging | A real service needs to send work that the receiver handles later |
| A platform API or CLI | The same pull request is being written by hand many times a week |

## Failure Modes and Fixes

Each entry is a symptom of a missing part. Find the symptom, then add the part.

### Every Team Has Built Its Own Pipeline

Symptom: no two services build or deploy the same way, and a fix to one pipeline helps one team. The missing part is a service template with the pipeline inside it. Add one from [The Developer's Front Door](#the-developers-front-door), and move one team onto it before you ask the rest.

### A Password Is Found in Git

Symptom: a credential appears in a repository, an image or a chat message. The missing parts are a secrets store and a way to deliver secrets to workloads, both in [Identity, Secrets and Certificates](#identity-secrets-and-certificates), and secret scanning in [Source Code and Builds](#source-code-and-builds). Treat the credential as public and replace it; [the Secrets Management manual](/docs/secrets/) covers the cleanup.

### Deploys Stop When a Public Registry Has a Bad Day

Symptom: pods wait on image pulls during an outage or a rate limit that is not yours. The missing part is a mirror of upstream images in your own registry, in [Artifact Storage](#artifact-storage).

### A Certificate Expires and Takes a Service Down

Symptom: a service fails on a date nobody was watching. The missing part is automated certificate issuance and renewal, in [Identity, Secrets and Certificates](#identity-secrets-and-certificates), plus an alert on days to expiry.

### Nobody Can Say Why It Is Down

Symptom: an outage starts with people logging in to machines to read files. The missing parts are metrics, central logs and a dashboard, the first three rows of [Observability](#observability).

### The Restore Fails on the Day You Need It

Symptom: backups ran every night, and the restore does not work or takes a day. The missing part is the scheduled restore test in [Backup and Recovery](#backup-and-recovery).

### A New Developer Needs a Week to Ship

Symptom: the first deploy takes meetings, tickets and access requests. The missing parts are documentation with a first-day path and self-service, in [The Developer's Front Door](#the-developers-front-door). Measure the time from a new account to a running service, and work on the longest wait.

### One Person Leaving Would Stop the Platform

Symptom: one engineer holds the knowledge or the only working access. The missing parts are infrastructure as code, runbooks and group-based access, in [A Place to Run](#a-place-to-run), [Running the Platform Itself](#running-the-platform-itself) and [Identity, Secrets and Certificates](#identity-secrets-and-certificates).

### The Project Waits Months Before Anything Is Installed

Symptom: the team is ready and the work cannot start, because a purchase, a circuit, an account or an approval has not arrived. The missing part is the slow-items list in [Before You Start](#before-you-start), begun on the first day. Start the item with the longest wait now, and build on borrowed or rented capacity while you wait.

### The Cloud Bill Is Several Times the Estimate

Symptom: the first invoices are far above the plan and nobody can say which team caused it. The missing parts are budgets, alerts and tags in [Slow Items Off Premises](#slow-items-off-premises), and cost visibility in [Observability](#observability).

### The Platform Cannot Start From Cold

Symptom: after a full power loss, the cluster waits for the registry and the registry runs on the cluster. The missing part is the first-boot order in [Needed Wherever It Runs](#needed-wherever-it-runs). Write down what each part needs at start, and break every loop.

## Quick Reference

Print this section. The first list covers [Before You Start](#before-you-start). The three after it follow the **When** column: **First** is lap one of [The Map](#the-map), and **Before production** is lap two.

### Before You Start

Take [Questions to Ask](#questions-to-ask) to the first meetings. Then tick these, and finish with the gate in [Ready to Build](#ready-to-build).

- [ ] The questions asked, the answers written down and sent back
- [ ] The proposal written and approved
- [ ] A problem stated in numbers, a sponsor, a named owner and a platform team
- [ ] A first user team and one real service
- [ ] A written scope and one golden path written down
- [ ] A three-year cost to build it and run it, and a decision log
- [ ] The skills for each group, or a training plan
- [ ] Decided: where it runs, Kubernetes or not, and which parts you rent
- [ ] Decided: connected or disconnected, and what data it will hold
- [ ] Decided: recovery targets, an availability target and tenancy
- [ ] Decided: which environments, how separate they are, and the platform's layers with an owner for each
- [ ] A domain name, an address plan and a naming convention
- [ ] A source of identity, the security approval path and a support decision for each part
- [ ] A starting place for code and secrets, and a first-boot order
- [ ] Your own access, and the firewall and proxy requests submitted

On premises, also:

- [ ] Space, racks, power on two feeds and cooling
- [ ] Physical security and hands on site
- [ ] Two internet circuits and public addresses
- [ ] Switches, cabling, servers and storage hardware ordered, with a spare
- [ ] Out-of-band management, hardware support and spare parts
- [ ] A place off site for backups

Off premises, also:

- [ ] A contract, a billing account and a support plan
- [ ] An account structure and a protected root account
- [ ] Budgets, alerts and required tags
- [ ] Regions chosen and quotas raised
- [ ] Sign-in from your directory, and a baseline for every account
- [ ] Links to your other sites, and an estimate of data transfer cost
- [ ] An exit note for each rented service

### First: Before the First Service Deploys

- [ ] On premises: servers installed over the network, switches, an edge firewall and out-of-band management in use
- [ ] Off premises: an account for each environment, a virtual network, and roles in place of long-lived keys
- [ ] A network plan and a load balancer
- [ ] DNS you can change by API, and time synchronization
- [ ] Infrastructure as code and a closed path for administrator access
- [ ] An identity provider with single sign-on, and groups mapped to roles
- [ ] A secrets store, encrypted secrets in Git, and a way to deliver secrets to workloads
- [ ] Certificate issuance and renewal
- [ ] Git hosting with pull requests and review rules
- [ ] A CI system that builds a container image and runs tests
- [ ] A container registry that also stores charts
- [ ] A container runtime, an orchestrator, a pod network and service discovery
- [ ] Ingress with TLS, and on premises, load balancer addresses for services
- [ ] Volume storage
- [ ] A packaging format, a GitOps controller and a tested rollback
- [ ] A platform sandbox, one non-production environment and production
- [ ] One build promoted by digest, settings kept for each environment, a record of what runs where, and a written rule for each step
- [ ] Metrics, central logs and a dashboard
- [ ] A service template, a first-day guide and a support channel

### Before Production: Before Real Users Depend on It

- [ ] A hardened operating system image and a second failure domain
- [ ] Key management for encryption at rest, and an emergency account
- [ ] Approved base images, vulnerability scanning with a bill of materials, and secret scanning
- [ ] Image signing, and a signature check at admission
- [ ] A mirror of upstream images, and registry cleanup rules
- [ ] A tenancy model, a cluster lifecycle you have used, and DNS records created automatically
- [ ] Object storage
- [ ] Verification after each deploy, and environments that match
- [ ] A platform stack with a version, promoted through the sandbox and non-production first, with platform tests
- [ ] Admission policy, pod security standards and network policy
- [ ] Audit logs kept off the cluster, posture scanning, and protection for public entry points
- [ ] Alerts with a route to a person, a check from outside and service level objectives
- [ ] Backups of cluster state, workloads, volumes and databases
- [ ] Backups of Git, the registry, the secrets store and the identity provider
- [ ] An off-site copy with separate credentials
- [ ] A restore you ran and timed, and a written rebuild procedure
- [ ] Self-service for common requests, and a local development setup
- [ ] A test copy of the platform, an upgrade plan for every part, and operating system patching for nodes
- [ ] An owner and a deadline for security findings, and a security test before go-live
- [ ] On-call, runbooks, a triage method and capacity tracking
- [ ] A number that shows whether the platform works, a change log and a deprecation rule
- [ ] On premises: clean shutdown on power loss, hardware monitoring and a firmware baseline
- [ ] Off premises: the provider's audit log kept, account-wide rules and cost alerts

### Later: When the Problem Shows Up

- [ ] Workload identity between services, and a sign-in proxy
- [ ] Dependency updates and language package repositories
- [ ] Autoscaling, a service mesh, virtual machines beside containers, GPU support, a hypervisor
- [ ] A database offering, a cache, and messaging
- [ ] Progressive delivery, feature flags, a promotion tool and packaging for disconnected sites
- [ ] Runtime threat detection and compliance evidence
- [ ] Traces and cost visibility
- [ ] A portal with a service catalog, and a platform API or CLI

## Sources

- [CNCF Platforms White Paper](https://tag-app-delivery.cncf.io/whitepapers/platforms/): the thirteen capability areas of a platform and example projects for each, which the groups in this manual draw on.
- [CNCF Platform Engineering Maturity Model](https://tag-app-delivery.cncf.io/whitepapers/platform-eng-maturity-model/): how investment, adoption, interfaces, operations and measurement mature.
- [Team Topologies key concepts](https://teamtopologies.com/key-concepts): the thinnest viable platform.
- [OpenGitOps principles](https://opengitops.dev/): the four GitOps principles behind the delivery group.
