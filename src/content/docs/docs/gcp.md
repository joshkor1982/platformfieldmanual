---
title: "Google Cloud Field Manual"
description: "Google Cloud in plain words: how projects, the resource hierarchy and IAM fit together, the services you meet every week, gcloud, the bills that surprise you, and the same service on AWS and Azure."
sidebar:
  label: "Google Cloud"
  order: 85
---

Download the [Google Cloud PDF](/field-manuals/gcp.pdf) for offline use, the [EPUB](/field-manuals/epub/gcp.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#google-cloud-field-manual).

## About This Manual

Use this manual to understand Google Cloud's (often still called GCP, Google Cloud Platform) projects, identity model, common services and CLI, so you can read an architecture diagram or a Terraform file and know what each name means. It is not a step-by-step build guide for any one service. It assumes basic networking (subnets, CIDR ranges, NAT and DNS, covered in [the Networking manual](/docs/networking/)) and comfort in a shell; no previous Google Cloud experience is required. Start with [Set Up the gcloud CLI](#set-up-the-gcloud-cli), use [Failure Modes and Fixes](#failure-modes-and-fixes) for a failed command, and use [The Same Service on Each Cloud](#the-same-service-on-each-cloud) to translate a name from AWS or Azure.

It was checked against Google Cloud documentation, release notes and the products page on 2026-12-09, and the commands match Google Cloud CLI (`gcloud`) release 595.0.0 from 2026-12-08. Google renames and retires products often. This manual uses current names, and each service entry gives the older name you may still meet in documents.

## Purpose and Scope

Google Cloud is Google's public cloud. You rent computing, storage, databases, networking and data analytics from Google, pay for what you use, and never touch the hardware. Every action, whether a click in the Google Cloud console, a `gcloud` command or a Terraform apply, becomes an authenticated call to a service API (application programming interface) such as `compute.googleapis.com`.

The rest of this manual depends on three ideas. A **project** is the container that owns resources, turns on APIs and collects charges. A **region** and its **zones** are where those resources run. **IAM** (Identity and Access Management) decides which **principal** (a person, a group or a workload identity) may do what on which resource. For example, "create a virtual machine" means: in project `checkout-prod`, in zone `europe-west4-a`, a principal holding a role that includes the permission `compute.instances.create` calls the Compute Engine API, which must already be enabled in that project.

The figure follows that call through the three checks it must pass before the VM exists.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/gcp-light.svg" alt="One Google Cloud API call that creates a virtual machine in project checkout-prod. 1: gcloud or Terraform signs the call with its credentials (the CLI sign-in or Application Default Credentials) and sends it over HTTPS to the Compute Engine API, compute.googleapis.com. 2: the call fails with SERVICE_DISABLED unless the Compute Engine API is enabled in the project. 3: IAM checks that the principal holds a role with the permission compute.instances.create. Grants made on the organization or a folder inherit down to the project, and an IAM deny policy blocks the permission whatever is granted; a failure returns PERMISSION_DENIED. 4: Organization Policy constraints, such as allowed regions, refuse a configuration even when IAM allows the action. 5: if every check passes, Compute Engine creates the VM in zone europe-west4-a." width="760" height="452" loading="lazy" />
  <img class="fig-d" src="/diagrams/gcp-dark.svg" alt="" aria-hidden="true" width="760" height="452" loading="lazy" />
  <figcaption>The call must pass three separate checks: the API must be enabled in the project, IAM must grant the permission, and organization policy must allow the configuration. Each check fails with its own error, so the error tells you which one to fix.</figcaption>
</figure>

If you know AWS or Azure, the project plays the role of an AWS account or an Azure subscription. The [AWS manual](/docs/aws/) and the [Azure manual](/docs/azure/) cover those platforms, and [The Same Service on Each Cloud](#the-same-service-on-each-cloud) lines up all three.

## Google Cloud Resource Hierarchy and Governance

Almost every `gcloud` command and Terraform provider block starts with "which project", so this section starts with projects, then explains what sits above them (the resource hierarchy) and who may act on them (IAM).

**Projects.** A project is the unit of work. It is the billing boundary, the quota boundary, and the place where you enable each API before you can use it. A project has a globally unique **project ID** (`checkout-prod`) that you type in commands, plus a **project number** (a long number) that appears in some error messages and service account names.

**The resource hierarchy.** Above projects sits an **organization**. An organization is tied to one Google Workspace domain (Google's email and office suite) or Cloud Identity domain (the same user directory without the office apps). Under the organization, **folders** group projects the way AWS organizational units group accounts, and folders can nest. Resources such as a VM (virtual machine) or a bucket live inside a project at the bottom of the tree.

**IAM.** IAM grants a **role** to a **principal** on a resource. A principal is a user account, a service account (an identity for a workload, covered in [Identity and Secrets](#identity-and-secrets)), a Google group, or a whole Workspace or Cloud Identity domain. A role is a bundle of permissions, named like `roles/compute.viewer`. **Predefined roles** cover most needs and **custom roles** cover the rest. The oldest and broadest **basic roles** (Owner, Editor, Viewer) give access to almost every service at once, so avoid them on anything new. Grants made higher in the hierarchy inherit downward: a role granted on a folder applies to every project in it. These grants live in **allow policies**, and allow policies only grant access. To block a permission no matter what is granted, Google offers separate **IAM deny policies**.

**Organization Policy.** The **Organization Policy Service** is the second layer of control, after IAM. Its **constraints** block a configuration outright (for example, "no public buckets" or "only these regions") even when IAM allows the action. It does the same job as an AWS service control policy or an Azure Policy assignment.

**Regions and zones.** A **region** is a geographic area (`us-central1`, `europe-west4`). Each region has several **zones** (`us-central1-a`, `us-central1-b`), which are separate failure domains inside the region. Compute Engine resources use one of three API scopes. A **zonal** resource lives in one zone (a VM, a zonal disk). A **regional** resource belongs to one region (a subnet, a regional managed instance group). A **global** resource is not tied to one region (a VPC network, an image, a global load balancer). For these resources the scope decides which flag you pass: `--zone`, `--region` or neither. Other services have their own location models, such as Cloud Storage's regional, dual-region and multi-region buckets. Check a resource's location field and its command's flags, and do not read global scope as a promise that data is replicated to every region.

A typical structure looks like this:

- An **organization** tied to the company's Workspace or Cloud Identity domain, owning every folder and project.
- **Folders** per business unit or team. You attach IAM grants and organization policies to a folder when they must cover everything that team owns.
- One **project** per application per environment (`checkout-dev`, `checkout-staging`, `checkout-prod`). This separates many permissions and quotas between environments and makes each environment's costs easy to attribute. Several projects can still share one billing account and one invoice, and project separation is not a spending cap, so review shared dependencies and billing controls separately.
- **Shared VPC**: one **host project** owns the VPC network and its subnets, and **service projects** run workloads inside those shared subnets. A large organization gets separate projects per team without each team owning and peering its own network. [Networking](#networking) explains VPC networks and peering.

## Set Up the `gcloud` CLI

The Google Cloud CLI, `gcloud`, is how you work with a project from a terminal, and the rest of this manual uses it. This section installs it, signs it in, points it at a project, and runs the first commands you use to look around. [The Google Cloud CLI manual](/docs/gcloud_cli/) covers the tool in depth: components, configurations, output, scripting and its errors.

### Install and Sign In

Install the CLI by following the [official installation guide](https://cloud.google.com/sdk/docs/install) for your platform, then confirm the version:

```console
$ gcloud version
```

The CLI and your applications can use different credentials. The `gcloud` CLI uses its own stored credentials. Client libraries, Terraform and most SDKs (software development kits) ignore those and look for **Application Default Credentials (ADC)** instead, a separate credential found through a search order (a credential file named in an environment variable, a local ADC file, or an attached service account). Sign in with `gcloud auth login` for CLI work, and configure ADC separately when local code or Terraform needs it.

Sign the CLI in. It opens a browser for you to choose a Google account:

```console
$ gcloud auth login
```

If local code or Terraform uses ADC, create a local ADC file. This is one local-development option; follow your organization's federation or impersonation setup when it supplies another:

```console
$ gcloud auth application-default login
```

On a VM, a GKE pod or a Cloud Run service, you do not run either command. There, ADC comes from the service account attached to the workload.

List the accounts the CLI has signed in, with the active one marked. This shows CLI credentials only, not ADC:

```console
$ gcloud auth list
```

### Keep Projects Apart With Configurations

`gcloud` keeps settings in **configurations**. Each configuration is a named bundle of account, project and default region and zone. Create one per project or environment; the new configuration becomes the active one:

```console
$ gcloud config configurations create <name>
```

A new configuration does not copy the account from the previous one. Set the account, using one that `gcloud auth list` shows:

```console
$ gcloud config set account <email>
```

Set the project for the active configuration:

```console
$ gcloud config set project <project-id>
```

Set a default region, so regional commands stop asking for `--region`:

```console
$ gcloud config set compute/region <region>
```

Set a default zone, so zonal commands stop asking for `--zone`:

```console
$ gcloud config set compute/zone <zone>
```

Switch between configurations instead of passing flags on every command. Switching changes the CLI's account and project, not the separately stored ADC identity:

```console
$ gcloud config configurations activate <name>
```

Show the account, project, region and zone the CLI uses right now. Run this first whenever a command acts on the wrong project or fails with a permission error:

```console
$ gcloud config list
```

### First Commands in a Project

With a configuration active, these commands answer the first questions about a project. List the regions available to the project:

```console
$ gcloud compute regions list
```

List VM instances:

```console
$ gcloud compute instances list
```

Read recent log entries. The quoted argument is a Cloud Logging filter; this one selects entries from Compute Engine VMs. The command returns a batch of entries and exits:

```console
$ gcloud logging read "resource.type=gce_instance" --limit 50
```

Follow log entries as they arrive instead. This command is in beta and needs an extra Python package (`grpcio`), described in the [live tailing guide](https://cloud.google.com/logging/docs/reference/tools/gcloud-logging#live-tailing):

```console
$ gcloud beta logging tail "resource.type=gce_instance"
```

No `gcloud` command prints "this month's cost". Spend appears in the console's Billing Reports, or in a billing export to BigQuery that you query yourself. The closest CLI check shows which billing account a project is linked to, and whether billing is enabled at all:

```console
$ gcloud billing projects describe <project-id>
```

## Compute

Compute is where your code runs. Choose the service by how much of the machine you want to manage, from a whole VM down to a queued job.

**Compute Engine**
On-demand virtual machines, sized by **machine type** (a fixed amount of CPU and memory, and optionally a GPU, a graphics processing unit, or a TPU, Google's tensor processing unit for machine learning). It is the basic compute unit. Use it when you need control of the operating system and runtime, or when a workload does not fit a managed platform.

**Managed instance groups (MIGs)**
Adds and removes Compute Engine instances to match load or a schedule. A MIG builds every instance from an **instance template** (a saved VM definition: machine type, image, disks, network), so new instances come up configured the same way. A MIG also recreates instances that fail their **health check**, a periodic request that tests whether the application answers.

**Spot VMs**
Spare Compute Engine capacity sold at a large discount. Google can reclaim it at any time. The default shutdown window is best effort, up to 30 seconds, so do not depend on receiving all of it. Use Spot capacity when the workload tolerates eviction and capacity gaps: batch jobs, CI (continuous integration) runners that build and test code, and stateless services. A job must be safe to restart from a checkpoint or to retry from the beginning. As a starting rule, keep databases and other stateful services off Spot unless you have an explicit recovery design.

**Sole-tenant nodes**
Physical hosts dedicated to your project's VMs, for software licensed by physical core or for compliance rules that forbid sharing hardware.

**Bare Metal Solution**
Dedicated, non-virtualized servers in facilities next to Google Cloud regions, for workloads (often Oracle databases) that must run on bare metal.

**Batch**
A managed service that queues batch jobs and runs them on Compute Engine VMs it creates and deletes for you. Batch itself costs nothing; you pay for the VMs. Use it for large parallel jobs such as rendering or simulations when you do not want to run a job scheduler yourself.

To open a shell on a VM, use `gcloud compute ssh`. It looks up the VM, creates an SSH key for you if you have none, and uses the VM's configured access method. With **OS Login** turned on, access follows your Google identity and IAM roles, and metadata keys are ignored. Otherwise, the CLI adds the public key to the project or instance metadata so the VM accepts it. [The SSH manual](/docs/ssh/) covers SSH itself. Connect to a VM:

```console
$ gcloud compute ssh <instance> --zone=<zone>
```

A VM with no external IP address cannot be reached directly from outside its network. For such a VM, `gcloud compute ssh` automatically tries to tunnel through **Identity-Aware Proxy (IAP)**, a Google service that checks your IAM permissions and then forwards the connection to the VM's internal address. IAP supplies the connection path; OS Login or metadata keys still decide the Linux account. Pass `--tunnel-through-iap` to select IAP explicitly:

```console
$ gcloud compute ssh <instance> --zone=<zone> --tunnel-through-iap
```

If the connection hangs or fails, see [`gcloud compute ssh` Times Out or Fails](#gcloud-compute-ssh-times-out-or-fails).

## Containers and Kubernetes

Containers package an application with its dependencies, and these services store and run them. [The Kubernetes manual](/docs/kubernetes/) covers Kubernetes itself.

**Google Kubernetes Engine (GKE)**
Managed Kubernetes. Google runs the control plane in both modes; the difference is the nodes. In **Autopilot** mode, Google also manages the nodes and bills mainly for the CPU, memory and storage your pods request. In **Standard** mode, you manage **node pools** (groups of nodes with the same machine type and settings) and pay for the nodes.

`kubectl` reaches a GKE cluster through an authentication plugin, `gke-gcloud-auth-plugin`, that gets tokens from your `gcloud` sign-in. Install the plugin as a `gcloud` component (package-manager installs use the `google-cloud-cli-gke-gcloud-auth-plugin` package instead):

```console
$ gcloud components install gke-gcloud-auth-plugin
```

Write the cluster's address and credentials into your kubeconfig, the file `kubectl` reads. `--location` takes the cluster's zone or region:

```console
$ gcloud container clusters get-credentials <cluster> --location=<location>
```

**Artifact Registry**
Stores container images and other build artifacts (Maven, npm, Python and more) and can scan images for vulnerabilities. Image addresses look like `<region>-docker.pkg.dev/<project-id>/<repository>/<image>`. It replaced Container Registry: writes to Container Registry stopped on 2025-03-18 and reads on 2025-06-03. `gcr.io` addresses still work when they are hosted in Artifact Registry.

Before `docker push` or `docker pull` works against Artifact Registry, register `gcloud` as Docker's credential helper for the registry host of your region:

```console
$ gcloud auth configure-docker <region>-docker.pkg.dev
```

**Cloud Run**
Serverless containers: give it an image and it runs it, scales it with traffic (down to zero when idle) and bills for the compute used. Cloud Run **services** answer HTTP requests. Cloud Run **jobs** run a container to completion. Use it for services and jobs that do not need a full Kubernetes cluster.

## Serverless Functions

Functions run small pieces of code in response to events, with no server for you to keep running. On Google Cloud, functions are built on Cloud Run, described in the previous section.

**Cloud Run functions**
Runs your code when a trigger fires and bills for execution time. A trigger is an HTTP request, a Pub/Sub message (Pub/Sub is Google's messaging service), a Cloud Storage event or a schedule. Cloud Functions (2nd gen) was renamed Cloud Run functions in August 2024. These functions run as Cloud Run services whose container Google builds from your source code. First-generation Cloud Functions remain a distinct deployment model and need an explicit migration.

## Storage

Storage comes in three shapes: objects over HTTP, block devices for one machine, and shared file systems. [The Object Storage manual](/docs/object_storage/) teaches the object storage model in depth, and its tools such as `rclone` also work with Cloud Storage.

**Cloud Storage**
Object storage for files, backups, logs, static sites and datasets, addressed over HTTP. Data lives as **objects** inside **buckets**, and bucket addresses look like `gs://<bucket>`. **Storage classes** (Standard, Nearline, Coldline, Archive) trade a lower storage price for retrieval fees and minimum storage durations, and objects in one bucket can use different classes. **Archive** is the coldest class, for data you rarely read: it has the lowest storage price, with a retrieval fee and a minimum storage duration, but reads still return in milliseconds. Use Archive for compliance archives and long-term backups.

The `gcloud storage` commands work with Cloud Storage. Older scripts use `gsutil`, which Google now calls legacy and minimally maintained, and plans to remove from the Google Cloud CLI package after March 2027. List the objects in a bucket:

```console
$ gcloud storage ls gs://<bucket>
```

Copy a local file into a bucket:

```console
$ gcloud storage cp <file> gs://<bucket>/
```

**Persistent Disk and Hyperdisk**
Block storage volumes for Compute Engine VMs, like virtual disks. Persistent Disk is the long-standing option for first- and second-generation machine series. **Hyperdisk** is the newer option, used by recent series such as C4 and N4, with performance you provision separately from capacity.

**Filestore**
A managed NFS (Network File System) share that many VMs and GKE pods mount at once. Use it when several machines must share the same files.

## Databases

Google runs the database engine; you still design the schema and own the data. [The Databases manual](/docs/databases/) covers engine choice and operations, and [the Backup and Recovery manual](/docs/backup_recovery/) covers backup strategy.

**Cloud SQL**
Managed PostgreSQL, MySQL or SQL Server, with patching, backups and high-availability failover handled for you.

**AlloyDB for PostgreSQL**
A PostgreSQL-compatible database with its own storage layer, built for higher throughput than Cloud SQL's PostgreSQL option. It plays roughly the role Amazon Aurora plays next to RDS. Use it when Cloud SQL's performance becomes the limit and you want to stay on PostgreSQL.

**Spanner**
Formerly Cloud Spanner. A horizontally scalable, strongly consistent relational database that can span regions while keeping SQL and transactions. AWS's closest counterpart is Aurora DSQL. Use it when you have outgrown a single-instance database, not by default: it costs more and its data model has constraints of its own.

**Firestore**
A managed **NoSQL** document database (it stores JSON-like documents instead of SQL tables), with real-time listeners that push changes to connected clients. Use it for mobile and web backends that want data synced live.

**Bigtable**
Formerly Cloud Bigtable. A managed **wide-column** NoSQL database: rows keyed by one row key, with many columns that can differ from row to row. It is built for very high write throughput and very large datasets (time series, telemetry, analytics feeds). Use it when you deal in terabytes and Firestore's query model does not fit.

**Memorystore**
Managed in-memory caches: Memorystore for Valkey, for Redis Cluster, for Redis, and for Memcached, placed in front of a slower database. Use it to cut database load and latency for data you read far more often than you write.

**BigQuery**
A serverless data warehouse for SQL analytics over very large datasets, with storage and query compute billed separately. Use it for dashboards and batch analytics, not as an application's transactional database.

## Networking

Every resource with an IP address lives in a network you define. The concepts (CIDR, routing, NAT) are in [the Networking manual](/docs/networking/). This section gives the Google Cloud names and the places where Google differs from other clouds.

**Virtual Private Cloud (VPC) network**
Your private network. Unlike AWS and Azure, a VPC network is **global**: one network spans every region, and you create subnets per region inside it. VMs in different regions talk over internal IP addresses with no peering.

**Firewall rules (Cloud NGFW)**
Stateful filtering for VM traffic, part of **Cloud Next Generation Firewall (Cloud NGFW)**. Stateful means that when a rule allows a connection, the reply traffic is allowed automatically. VPC firewall rules attach to a network and select their target VMs by **network tag** (a text label you put on a VM) or by service account. Network and hierarchical **firewall policies** group rules and apply them across networks, folders or the whole organization. Supported firewall policies can also select targets by **secure tag** (an IAM-controlled tag that only authorized principals can attach); VPC firewall rules cannot.

**Cloud Load Balancing**
One product family covering Layer 7 **Application Load Balancers** (HTTP and HTTPS) and Layer 4 **Network Load Balancers** (TCP and UDP, proxy and passthrough). Several types are **global**: one **anycast** IP address, announced from many Google locations at once, sits in front of backends in many regions and sends each user to a nearby one. Other types are **regional** or **internal**. The parts depend on the type. Every type has a **forwarding rule** (the IP address and port clients connect to) and, in current designs, a **backend service** (the group of VMs, pods or serverless services that answer). Proxy load balancers add a **target proxy**, which ends the client connection, and Application Load Balancers also add a **URL map** (which path goes to which backend). A passthrough Network Load Balancer has no target proxy: its forwarding rule sends traffic to the backend service, and the client connection reaches the backend intact.

**Cloud DNS**
Managed DNS: public and private zones, with routing policies for geolocation, weighted and failover answers.

**Cloud CDN**
A CDN (content delivery network) that caches content at Google's edge locations in front of Cloud Storage, Cloud Run or any backend. It runs on an external Application Load Balancer rather than as a standalone service.

**Cloud NAT**
Lets VMs and other resources without external IP addresses reach the internet outbound (for updates and API calls). Nothing on the internet can open a connection back in through it. A Cloud NAT gateway is configured on a **Cloud Router** in one region, and it serves only the subnets in that region.

**Private Google Access**
A per-subnet setting that lets VMs without external IP addresses reach Google APIs and services, such as Cloud Storage and Artifact Registry, without Cloud NAT.

**Cloud VPN**
An encrypted IPsec (Internet Protocol Security) tunnel over the internet between your VPC network and another network, such as an office or another cloud. **HA VPN**, the recommended type, uses two interfaces with two external IP addresses and dynamic routing (BGP, Border Gateway Protocol), and can carry a 99.99% availability SLA (service level agreement). **Classic VPN** has a single interface and static routing.

**Cloud Interconnect**
A private, dedicated link from your data center into Google's network, direct (Dedicated Interconnect) or through a provider (Partner Interconnect). Use it when a VPN is not fast or stable enough, or when compliance requires a private link.

**VPC Network Peering**
Connects two VPC networks, in the same or different projects, over internal IP addresses. Peering is not transitive: if A peers with B and B with C, A still cannot reach C. That limit pushes larger organizations to Shared VPC or to a hub.

**Network Connectivity Center**
A hub-and-spoke service that connects VPC networks and on-premises sites (over Cloud VPN or Interconnect) through a central hub, instead of a mesh of peerings. Use it once more than a few networks need to reach each other.

**Private Service Connect**
Private access to one specific service, yours, Google's or a vendor's, through an endpoint IP address in your VPC. Traffic stays off the public internet and you do not need to coordinate IP ranges. Use it to reach one service, not to join whole networks.

## Identity and Secrets

IAM itself is explained in [Google Cloud Resource Hierarchy and Governance](#google-cloud-resource-hierarchy-and-governance). These services cover the identities workloads run as, encryption keys and secrets. [The Secrets manual](/docs/secrets/) covers secret handling across tools.

Most daily IAM work is granting a role. This command adds one principal to one role on a project. The member takes a prefix that says what kind of principal it is, such as `user:`, `group:` or `serviceAccount:`:

```console
$ gcloud projects add-iam-policy-binding <project-id> --member="user:<email>" --role="roles/<role>"
```

**Service accounts**
Identities for workloads rather than people. A VM, a Cloud Run service or a pipeline runs as a service account and receives its IAM roles. A service account has an email-style name such as `<name>@<project-id>.iam.gserviceaccount.com`. Downloadable service account keys are long-lived secrets: anyone who copies the key file acts as the service account until someone deletes the key. Avoid keys whenever another method exists.

**Workload Identity Federation**
Lets a workload outside Google Cloud (a GitHub Actions runner, a workload on another cloud) exchange its own token for short-lived Google credentials, with no downloaded key. Use federation for any CI/CD (continuous integration and continuous delivery) pipeline that talks to Google Cloud; [the Pipelines manual](/docs/pipelines/) covers the pipeline side. On the Google side, you create a **workload identity pool** and, inside it, a **provider** that trusts the outside system's token issuer. Then you grant roles to the federated identities, either directly on resources (Google's recommendation) or by letting them act as a service account. For GitHub, the provider must have an **attribute condition** that limits which tokens it accepts, for example to your organization. Many unrelated organizations share GitHub's token issuer, so a provider without a condition would trust all of them. Prefer the numeric ID claims (`repository_owner_id`, `repository_id`) over names, because a deleted name can be registered again by someone else. For GKE pods, **Workload Identity Federation for GKE** gives Kubernetes service accounts Google credentials in the same way.

**Cloud KMS (Key Management Service)**
Creates and controls encryption keys, with hardware security module (HSM) and external key options. Google encrypts data at rest by default. Services such as Cloud Storage, Persistent Disk and Cloud SQL can also use a Cloud KMS key you control, called a customer-managed encryption key (CMEK).

**Secret Manager**
Stores and versions credentials, API keys and tokens, with IAM access per secret, audit logging and optional rotation notifications. Use it whenever a secret needs versions or an audit trail, instead of an environment variable or a config file.

## Observability

These services tell you what your systems are doing and who changed what. Together they form **Google Cloud Observability**, the successor to the Stackdriver brand. [The Observability manual](/docs/observability/) covers the practice, and [the OpenTelemetry manual](/docs/opentelemetry/) covers instrumentation.

**Cloud Logging**
Central log storage and search. GKE, Cloud Run and most managed services send logs automatically. Compute Engine exposes platform metrics such as CPU, disk and network activity without an agent. For guest logs and additional host or application telemetry, install the **Ops Agent**, Google's logging and metrics agent, or another supported collector.

**Cloud Monitoring**
Time-series metrics (CPU, request count, your own application metrics) with alerting policies that notify a team or trigger automation. It also accepts Prometheus metrics through Managed Service for Prometheus.

**Cloud Trace**
Distributed tracing: follows one request across Cloud Run services, GKE pods and functions so you can see where the time went.

**Error Reporting**
Groups exceptions and stack traces from your logs into one entry per distinct error, with a count and first-seen and last-seen times.

**Cloud Audit Logs**
Records who did what, where and when. **Admin Activity** logs record configuration changes and are always on. **Data Access** logs record reads and data changes, and are mostly off by default because of their volume. Audit logs are the first place to look when you ask "who did this?".

## Delivery

Delivery services build, test and deploy your code. [The Pipelines manual](/docs/pipelines/) covers CI/CD design and [the Terraform manual](/docs/terraform/) covers infrastructure as code.

**Cloud Build**
Runs build and test steps from a config file or from a trigger on a source push, producing container images or other artifacts.

**Cloud Deploy**
Promotes a release to GKE or Cloud Run through a sequence of **targets** (environments such as staging and production), with optional approval steps and **canary** rollouts that send a small share of traffic to the new version first. It takes over after Cloud Build produces the release artifact.

**Cloud Source Repositories and Secure Source Manager**
Cloud Source Repositories is Google's older Git hosting. It closed to new customers on 2024-06-17, and existing users can keep it. **Secure Source Manager** is the current managed Git service. Most teams host Git on GitHub or GitLab and connect Cloud Build triggers to it. [The Git manual](/docs/git/) covers Git itself.

**Infrastructure Manager**
Google's managed Terraform runner: it stores state and runs plans and applies for you, using standard Terraform configuration. It replaced **Deployment Manager**, whose YAML, Jinja and Python templates reached end of support on 2026-03-31. Many teams run Terraform directly, with or without Infrastructure Manager.

## Security

These services find threats and filter hostile traffic. [The Kubernetes Security manual](/docs/kubernetes_security/) covers cluster hardening.

**Security Command Center**
Collects misconfiguration, vulnerability and threat findings across your organization and projects in one place, with compliance reporting.

**Cloud Armor**
Filters malicious HTTP traffic (SQL injection, bots, rate limits) and absorbs DDoS (distributed denial-of-service) traffic in front of external load balancers. AWS splits these jobs into AWS WAF (web application firewall) and AWS Shield; on Google Cloud they are one product.

**Binary Authorization**
Blocks a container image from deploying to GKE or Cloud Run unless it carries the **attestations** you require, typically a signature that your CI pipeline adds after it builds the image. It enforces "only images the pipeline built and signed". It is not a vulnerability scanner.

## Government and Sovereign Clouds

Some public-sector and regulated workloads must run with extra controls over where data lives and who can access it. Google's approach differs from the separate-partition model of AWS GovCloud and Azure Government: Google adds controls inside its commercial cloud instead of running a separate one.

**Assured Workloads**
A control layer inside commercial Google Cloud. You create a folder with a **control package**. Google now names these packages "Data Boundary for ...", for example Data Boundary for FedRAMP High (FedRAMP is the US federal cloud security authorization program) or Data Boundary for Impact Level 5 (a US Department of Defense data sensitivity level). Assured Workloads then restricts that folder to in-scope services and approved regions, limits support access to personnel who meet the package's requirements, and supports encryption keys you control. Each package sets its own services, locations and support-personnel rules: for example, US Data Boundary and Support adds support restrictions that the location-only US Data Boundary package does not. Check the selected package's current control list and your contractual requirements. Some packages are in a premium tier that costs extra.

**Sovereign cloud portfolio**
For requirements that commercial-cloud controls cannot meet, Google also offers Google Cloud Data Boundary, Google Cloud Dedicated (operated with a local partner) and Google Cloud Air-Gapped (no connection to Google or the internet). These are separately contracted offerings, not settings on an ordinary project.

## Charges That Surprise You

Most surprise bills come from a few patterns. Two tools catch them early. **Cloud Billing budgets** alert when actual or forecast spend crosses a threshold you set. **Billing Reports** in the console (or a billing export to BigQuery) break spend down by project, service or label.

**Egress and network tiers.** Egress is data leaving Google Cloud for the internet, and it is billed per GB; data coming in is free. The default **Premium Tier** carries traffic on Google's own network to the point nearest the user. **Standard Tier** hands it to the public internet sooner and costs less. Batch and non-interactive traffic often does not need Premium.

**Cloud NAT charges.** A Cloud NAT gateway bills per hour based on the number of VMs using it (the hourly rate stops rising at 32 VMs), plus a per-GiB processing charge, plus an hourly charge for each external IP address it uses. Giving every region its own gateway "to be safe" multiplies this cost across regions that barely use it.

**Inter-zone and inter-region traffic.** Traffic over internal IP addresses within one zone is free. Traffic between zones in the same region is billed per GB, and traffic between regions costs more, most of all between continents. A service spread across zones for availability pays this charge on every call between replicas.

**Idle load balancers.** Forwarding rules bill per hour even with no traffic, on top of per-GB data processing. If you delete the service but leave the forwarding rule and backend service in place, the hourly charge keeps running.

**Orphaned disks and snapshots.** Snapshots are incremental after the first and billed for the data stored. A snapshot schedule with no retention policy keeps every snapshot. Deleting a VM deletes only the disks marked for auto-delete (the boot disk, by default). A disk attached separately survives the VM and keeps billing at full price. List disks that no VM uses:

```console
$ gcloud compute disks list --filter="-users:*"
```

## The Same Service on Each Cloud

This table maps each Google Cloud service to its closest AWS and Azure counterparts, row for row the same as the tables in the AWS and Azure manuals. Use it when you read a diagram or document written for another cloud. The matches are by job, not by feature: two services in one row can differ a great deal in detail.

| Google Cloud | AWS | Azure | What it does |
| --- | --- | --- | --- |
| Project | Account | Subscription | The basic boundary for billing, quotas and isolation |
| Organization and folders | AWS Organizations and organizational units | Management groups | Groups those boundaries into a tree for policy and billing |
| Organization Policy | Service control policies (SCPs) | Azure Policy | Guardrails that block actions whatever access is granted |
| IAM | IAM | Microsoft Entra ID and Azure RBAC | Who can do what, to which resource |
| Service accounts | IAM roles for workloads | Managed identities | The identity a workload runs as, with no stored secret |
| Compute Engine | Amazon EC2 | Azure Virtual Machines | On-demand virtual machines |
| Managed instance groups (MIGs) | EC2 Auto Scaling | Virtual Machine Scale Sets | Adds and removes VMs to match load |
| Spot VMs | EC2 Spot Instances | Azure Spot Virtual Machines | Discounted spare capacity that can be reclaimed |
| Sole-tenant nodes | EC2 Dedicated Hosts | Azure Dedicated Host | Physical hosts reserved for your VMs |
| Batch | AWS Batch | Azure Batch | Runs queued batch jobs on VMs it provisions |
| Google Kubernetes Engine (GKE) | Amazon EKS | Azure Kubernetes Service (AKS) | Managed Kubernetes |
| Artifact Registry | Amazon ECR | Azure Container Registry | Stores container images |
| Cloud Run | AWS Fargate | Azure Container Apps | Runs containers without you managing nodes |
| Cloud Run functions | AWS Lambda | Azure Functions | Runs code on a trigger, billed per use |
| Cloud Storage | Amazon S3 | Azure Blob Storage | Object storage over HTTP |
| Persistent Disk and Hyperdisk | Amazon EBS | Azure Managed Disks | Block storage for a VM |
| Filestore | Amazon EFS | Azure Files | Shared network file system |
| Cloud Storage Archive class | S3 Glacier storage classes | Blob Storage Archive tier | Cheapest storage for data you rarely read |
| Cloud SQL and AlloyDB | Amazon RDS and Aurora | Azure SQL Database, Azure Database for PostgreSQL and MySQL | Managed relational databases |
| Firestore (Bigtable for wide-column) | Amazon DynamoDB | Azure Cosmos DB | Managed NoSQL that scales horizontally |
| Memorystore | Amazon ElastiCache | Azure Managed Redis | Managed in-memory cache |
| BigQuery | Amazon Redshift | Azure Synapse Analytics and Microsoft Fabric | Data warehouse for SQL analytics |
| VPC network | Amazon VPC | Virtual Network (VNet) | Your private network |
| Firewall rules (Cloud NGFW) | Security groups | Network security groups (NSGs) | Stateful traffic filtering for instances |
| Cloud Load Balancing | Elastic Load Balancing (ALB, NLB) | Azure Load Balancer and Application Gateway | Spreads traffic across backends at Layer 4 and Layer 7 |
| Cloud DNS | Amazon Route 53 | Azure DNS | Managed DNS |
| Cloud CDN | Amazon CloudFront | Azure Front Door | Content delivery at the edge |
| Cloud Interconnect | AWS Direct Connect | Azure ExpressRoute | Private dedicated link from your data center |
| Cloud NAT | NAT gateway | Azure NAT Gateway | Outbound-only internet access for private resources |
| Network Connectivity Center | AWS Transit Gateway | Azure Virtual WAN | Hub that connects many networks |
| Private Service Connect | AWS PrivateLink | Azure Private Link | Private access to one service |
| Cloud KMS | AWS KMS | Azure Key Vault (keys) | Manages encryption keys |
| Secret Manager | AWS Secrets Manager | Azure Key Vault (secrets) | Stores and versions secrets |
| Cloud Logging | Amazon CloudWatch Logs | Azure Monitor Logs (Log Analytics) | Central log storage and search |
| Cloud Monitoring | Amazon CloudWatch metrics and alarms | Azure Monitor Metrics | Metrics and alerting |
| Cloud Trace | AWS X-Ray | Application Insights | Distributed tracing |
| Cloud Audit Logs | AWS CloudTrail | Activity Log | Audit record of control-plane actions |
| Cloud Build and Cloud Deploy | AWS CodePipeline and CodeBuild | Azure Pipelines | Build, test and deploy pipelines |
| Infrastructure Manager (runs Terraform) | AWS CloudFormation | ARM templates and Bicep | Provider-native infrastructure as code |
| Security Command Center | GuardDuty, Inspector and Security Hub | Microsoft Defender for Cloud | Finds threats, vulnerabilities and misconfigurations |
| Cloud Armor | AWS WAF | Azure Web Application Firewall | Filters malicious HTTP traffic |
| Cloud Armor | AWS Shield | Azure DDoS Protection | Absorbs denial-of-service traffic |
| Assured Workloads | AWS GovCloud (US) | Azure Government | Controlled environment for regulated US public-sector work |

## Failure Modes and Fixes

Most Google Cloud problems show an error status such as `PERMISSION_DENIED` or `RESOURCE_EXHAUSTED`. Find the status or the symptom you see below.

### Reauthentication Required or `invalid_grant`

Symptom: `Reauthentication required`, `invalid_grant`, or a tool such as Terraform failing on credentials while `gcloud` works.

The CLI sign-in and Application Default Credentials (ADC) expire independently, so first find out which one has expired. The usual cause of "Terraform fails, `gcloud` works" is expired ADC. Check the CLI account:

```console
$ gcloud auth list
```

Check ADC by asking it for a token. An error here means ADC needs a new sign-in:

```console
$ gcloud auth application-default print-access-token
```

Renew whichever failed. For ADC:

```console
$ gcloud auth application-default login
```

For the CLI:

```console
$ gcloud auth login
```

### A Call Fails With `PERMISSION_DENIED`

Symptom: `PERMISSION_DENIED`, usually naming the missing permission, such as `compute.instances.create`.

The most common cause is the wrong account or project in the active configuration. Check both first:

```console
$ gcloud config list
```

If the account and project are right, read the project's allow policy and look for a role on your account or one of its groups:

```console
$ gcloud projects get-iam-policy <project-id>
```

Grants inherit from folders and the organization, so the role you need may be missing at a higher level, or an IAM deny policy there may block it. If IAM looks right, check organization policies, which block configurations no matter what IAM allows. This command lists the policies set on the project itself:

```console
$ gcloud org-policies list --project=<project-id>
```

A project with no local policy can still inherit a restriction. If the error names a constraint, show the effective policy after inheritance:

```console
$ gcloud org-policies describe <constraint> --effective --project=<project-id>
```

The **Policy Troubleshooter** in the console takes a principal, a resource and a permission and explains which policy allowed or denied it. If the message names an API that is disabled, the next entry applies instead.

### API Has Not Been Used in Project or Is Disabled

Symptom: `PERMISSION_DENIED` or `SERVICE_DISABLED` with the message `API ... has not been used in project ... before or it is disabled`.

Every Google Cloud API must be enabled in each project before anything can call it, even for the project owner. This is the most common error in a new project, and it looks like a permissions error until you read the message. Enable the API it names:

```console
$ gcloud services enable compute.googleapis.com
```

List the APIs a project already has enabled:

```console
$ gcloud services list --enabled
```

New enablements can take a minute or two to take effect.

### Quota Exceeded

Symptom: `RESOURCE_EXHAUSTED`, `QUOTA_EXCEEDED`, or HTTP 429 naming a quota metric.

A quota is a limit Google sets per project, such as the number of CPUs in a region. See Compute Engine usage against limits in one region:

```console
$ gcloud compute regions describe us-central1 --flatten=quotas --format="table(quotas.metric,quotas.limit,quotas.usage)"
```

For any service, list its quotas to find the quota ID:

```console
$ gcloud quotas info list --service=compute.googleapis.com --project=<project-id>
```

Request a higher value by creating a quota preference with that ID:

```console
$ gcloud quotas preferences create --service=compute.googleapis.com --project=<project-id> --quota-id=<quota-id> --preferred-value=<n> --dimensions=region=us-central1
```

A resource that fails with `ZONE_RESOURCE_POOL_EXHAUSTED` has a different cause: the zone has no spare capacity for that machine type right now. Try another zone or machine type.

### `gcloud compute ssh` Times Out or Fails

Symptom: `gcloud compute ssh` hangs and times out, or fails with an IAP error such as `4003: 'failed to connect to backend'` or `4033: 'not authorized'`.

The likely causes, in order:

1. No firewall rule allows TCP port 22 to the VM from where you connect. Through IAP, the source is Google's IAP address range, not your own address. IAP error 4003 usually means this.
2. Your account lacks the IAP-secured Tunnel User role (`roles/iap.tunnelResourceAccessor`), or the VM is stopped. IAP error 4033 means one of these.

Check that the VM is running and whether it has an external IP address:

```console
$ gcloud compute instances describe <instance> --zone=<zone> --format="value(status,networkInterfaces[0].accessConfigs[0].natIP)"
```

List the firewall rules and look for one that allows `tcp:22` on the VM's network:

```console
$ gcloud compute firewall-rules list
```

If no rule allows SSH from IAP, create one. Replace `<iap-range>` with the source range listed in the [IAP TCP forwarding guide](https://docs.cloud.google.com/iap/docs/using-tcp-forwarding):

```console
$ gcloud compute firewall-rules create allow-ssh-from-iap --network=<network> --direction=INGRESS --action=allow --rules=tcp:22 --source-ranges=<iap-range>
```

If the error is 4033 and the VM is running, grant yourself the tunnel role on the project, or ask the project owner to grant it:

```console
$ gcloud projects add-iam-policy-binding <project-id> --member="user:<email>" --role="roles/iap.tunnelResourceAccessor"
```

### A VM Without an External IP Cannot Reach the Internet

Symptom: on a VM with only an internal IP address, package updates, `curl` to an outside site or image pulls time out.

A VM without an external IP address has no path to the internet until a Cloud NAT gateway serves its subnet. If only Google APIs fail (Cloud Storage, Artifact Registry), the subnet may also lack Private Google Access. Find the Cloud Routers, which hold the Cloud NAT gateways:

```console
$ gcloud compute routers list
```

List the Cloud NAT gateways on a router in the VM's region. An empty list means only that this router has no NAT configuration; check the other routers in the VM's project and region, and whether an existing gateway covers the VM's subnet and IP range:

```console
$ gcloud compute routers nats list --router=<router> --region=<region>
```

Check whether the VM's subnet has Private Google Access turned on. `True` means it is on:

```console
$ gcloud compute networks subnets describe <subnet> --region=<region> --format="get(privateIpGoogleAccess)"
```

Turn on Private Google Access for that subnet if Google APIs are what fail:

```console
$ gcloud compute networks subnets update <subnet> --region=<region> --enable-private-ip-google-access
```

If the VM needs the wider internet and no gateway covers its subnet, check your intended egress design (some networks send traffic through a central firewall instead), then create a Cloud Router and a Cloud NAT gateway in that region, following the [Cloud NAT setup guide](https://docs.cloud.google.com/nat/docs/set-up-manage-network-address-translation).

### `kubectl` Says `gke-gcloud-auth-plugin` Not Found

Symptom: `kubectl` against a GKE cluster fails with `executable gke-gcloud-auth-plugin not found` or asks you to install the plugin.

`kubectl` gets its GKE token from `gke-gcloud-auth-plugin`, and the plugin is not part of the default `gcloud` install. Check whether it is on your `PATH`:

```console
$ gke-gcloud-auth-plugin --version
```

Install it:

```console
$ gcloud components install gke-gcloud-auth-plugin
```

If you installed `gcloud` from a Linux package repository, `gcloud components` is turned off; install the `google-cloud-cli-gke-gcloud-auth-plugin` package with `apt-get` or `yum` instead. Then write fresh credentials to your kubeconfig:

```console
$ gcloud container clusters get-credentials <cluster> --location=<location>
```

### GKE Pod Cannot Pull an Image From Artifact Registry

Symptom: a pod sits in `ImagePullBackOff` and the image lives in Artifact Registry.

Read the pod's pull event first. An authorization error points to permissions, `not found` points to a wrong image path or tag, and a connection timeout points to the network path (see the previous entry):

```console
$ kubectl describe pod <pod> -n <namespace>
```

For an authorization failure, find the identity that pulls. If the pod uses an `imagePullSecret` for Artifact Registry, the account behind that secret needs repository access. Otherwise the node pool's service account does, and the usual cause is that it lacks the Artifact Registry Reader role on the repository, often because the repository is in another project. If the node pool uses custom access scopes, they must also allow reading from Artifact Registry. Find the service account the node pool runs as. `default` means the Compute Engine default service account, `<project-number>-compute@developer.gserviceaccount.com`:

```console
$ gcloud container node-pools describe <node-pool> --cluster=<cluster> --location=<location> --project=<cluster-project> --format="value(config.serviceAccount)"
```

The node service account belongs to the cluster project, but the IAM binding belongs to the repository, which can be in a different project. Pass the registry's project and location explicitly, or the command looks in the active project. Check who can read the repository:

```console
$ gcloud artifacts repositories get-iam-policy <repository> --project=<registry-project> --location=<registry-location>
```

Grant read access to the identity you found if it is missing:

```console
$ gcloud artifacts repositories add-iam-policy-binding <repository> --project=<registry-project> --location=<registry-location> --member="serviceAccount:<node-service-account>" --role="roles/artifactregistry.reader"
```

### Checking Whether Google Cloud Is Having a Problem

When nothing in your own configuration explains a failure, check the provider. The public **Google Cloud Service Health** dashboard shows broad incidents by product and region. **Personalized Service Health** in the console narrows that to incidents affecting your own projects, which is usually the faster answer. If your support plan includes it, open a case with Cloud Customer Care.

## Quick Reference

These are the commands from this manual that you come back for. The body of the manual explains each one.

| Task | Command |
| --- | --- |
| Check the CLI version | `gcloud version` |
| Sign the CLI in | `gcloud auth login` |
| Sign client libraries in (ADC) | `gcloud auth application-default login` |
| Which accounts are signed in (CLI) | `gcloud auth list` |
| Test ADC | `gcloud auth application-default print-access-token` |
| Show active account, project, region and zone | `gcloud config list` |
| Create a configuration | `gcloud config configurations create <name>` |
| Set the account for the active configuration | `gcloud config set account <email>` |
| Switch configuration | `gcloud config configurations activate <name>` |
| Set the active project | `gcloud config set project <project-id>` |
| Set the default region | `gcloud config set compute/region <region>` |
| Set the default zone | `gcloud config set compute/zone <zone>` |
| List regions | `gcloud compute regions list` |
| List instances | `gcloud compute instances list` |
| SSH to a VM | `gcloud compute ssh <instance> --zone=<zone>` |
| SSH to a VM with no external IP | `gcloud compute ssh <instance> --zone=<zone> --tunnel-through-iap` |
| Read recent logs | `gcloud logging read "<filter>" --limit 50` |
| Follow logs (beta) | `gcloud beta logging tail "<filter>"` |
| Billing link for a project | `gcloud billing projects describe <project-id>` |
| Install the GKE auth plugin for `kubectl` | `gcloud components install gke-gcloud-auth-plugin` |
| Get GKE credentials for `kubectl` | `gcloud container clusters get-credentials <cluster> --location=<location>` |
| Let Docker push to and pull from Artifact Registry | `gcloud auth configure-docker <region>-docker.pkg.dev` |
| List objects in a bucket | `gcloud storage ls gs://<bucket>` |
| Copy a file to a bucket | `gcloud storage cp <file> gs://<bucket>/` |
| Read IAM grants | `gcloud projects get-iam-policy <project-id>` |
| Grant a role on a project | `gcloud projects add-iam-policy-binding <project-id> --member="user:<email>" --role="roles/<role>"` |
| List organization policies set on a project | `gcloud org-policies list --project=<project-id>` |
| Show the effective policy for a constraint | `gcloud org-policies describe <constraint> --effective --project=<project-id>` |
| Enable an API | `gcloud services enable <api>.googleapis.com` |
| List enabled APIs | `gcloud services list --enabled` |
| List quotas for a service | `gcloud quotas info list --service=<api>.googleapis.com --project=<project-id>` |
| List firewall rules | `gcloud compute firewall-rules list` |
| List Cloud NAT gateways | `gcloud compute routers nats list --router=<router> --region=<region>` |
| Turn on Private Google Access | `gcloud compute networks subnets update <subnet> --region=<region> --enable-private-ip-google-access` |
| List unattached disks | `gcloud compute disks list --filter="-users:*"` |

## Sources

- [Google Cloud products](https://cloud.google.com/products): current service names, checked 2026-12-09.
- [Google Cloud SDK release notes](https://docs.cloud.google.com/sdk/docs/release-notes): `gcloud` release 595.0.0 of 2026-12-08.
- [gcloud CLI reference](https://cloud.google.com/sdk/gcloud/reference): every command and flag in this manual, including the beta status of `logging tail`.
- [gcloud compute ssh reference](https://docs.cloud.google.com/sdk/gcloud/reference/compute/ssh): key generation and the `--tunnel-through-iap` flag.
- [Using IAP for TCP forwarding](https://docs.cloud.google.com/iap/docs/using-tcp-forwarding): the firewall rule, the IAP source range and the Tunnel User role.
- [IAP frequently asked questions](https://docs.cloud.google.com/iap/docs/faq): IAP error codes 4003 and 4033.
- [IAM overview](https://cloud.google.com/iam/docs/overview): principals, roles, inheritance and deny policies.
- [Workload Identity Federation with deployment pipelines](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines): pools, providers, the required GitHub attribute condition and direct resource access.
- [Regions and zones](https://cloud.google.com/compute/docs/regions-zones): zonal, regional and global resources.
- [Spot VMs](https://docs.cloud.google.com/compute/docs/instances/spot): preemption and the best-effort shutdown window.
- [Batch documentation](https://docs.cloud.google.com/batch): the managed batch service.
- [Install kubectl and configure cluster access](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/cluster-access-for-kubectl): `gke-gcloud-auth-plugin` and its install commands.
- [gcloud container clusters get-credentials reference](https://docs.cloud.google.com/sdk/gcloud/reference/container/clusters/get-credentials): the `--location` flag.
- [Cloud Functions is now Cloud Run functions](https://cloud.google.com/blog/products/serverless/google-cloud-functions-is-now-cloud-run-functions): the August 2024 rename.
- [Container Registry deprecation](https://docs.cloud.google.com/container-registry/docs/deprecations/container-registry-deprecation): shutdown dates.
- [gsutil tool](https://docs.cloud.google.com/storage/docs/gsutil): legacy status and removal from the CLI package after March 2027.
- [Deployment Manager deprecation](https://docs.cloud.google.com/deployment-manager/docs/deprecations): end of support on 2026-03-31.
- [Cloud Source Repositories release notes](https://docs.cloud.google.com/source-repositories/docs/release-notes): closed to new customers on 2024-06-17.
- [Memorystore for Valkey general availability](https://cloud.google.com/blog/products/databases/announcing-general-availability-of-memorystore-for-valkey): Memorystore engines.
- [Hyperdisk overview](https://docs.cloud.google.com/compute/docs/disks/hyperdisks): Hyperdisk for recent machine series.
- [Load balancing overview](https://docs.cloud.google.com/load-balancing/docs/load-balancing-overview): global, regional and internal load balancer types.
- [Cloud NGFW overview](https://docs.cloud.google.com/firewall/docs/about-firewalls): stateful firewall rules and policies.
- [Cloud VPN overview](https://docs.cloud.google.com/network-connectivity/docs/vpn/concepts/overview): HA VPN and Classic VPN interfaces, routing and availability.
- [Configure Private Google Access](https://docs.cloud.google.com/vpc/docs/configure-private-google-access): enabling and checking the subnet setting.
- [Network Connectivity Center overview](https://docs.cloud.google.com/network-connectivity/docs/network-connectivity-center/concepts/overview): hub and spokes.
- [Cloud NAT pricing](https://cloud.google.com/nat/pricing): per-VM hourly rate capped at 32 VMs, processing and IP charges.
- [Network pricing](https://cloud.google.com/vpc/network-pricing): same-zone, inter-zone and inter-region transfer, network tiers.
- [Assured Workloads overview](https://docs.cloud.google.com/assured-workloads/docs/concepts): control packages and data boundaries.
- [Assured Workloads data boundaries](https://docs.cloud.google.com/assured-workloads/docs/data-boundaries): the services, locations and support-personnel rules of each control package.
- [Google Cloud sovereign cloud portfolio](https://cloud.google.com/blog/products/identity-security/delivering-a-secure-open-sovereign-digital-world): Data Boundary, Dedicated and Air-Gapped offerings.
