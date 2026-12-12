---
title: "Google Cloud Field Manual"
description: "Google Cloud in plain words: how projects, the resource hierarchy and IAM fit together, the services you meet every week, gcloud, the bills that surprise you, and the same service on AWS and Azure."
sidebar:
  label: "Google Cloud"
  order: 63
---

Download the [Google Cloud PDF](/field-manuals/gcp.pdf) for offline use, the [EPUB](/field-manuals/epub/gcp.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#google-cloud-field-manual).

## About This Manual

This manual is for an engineer who knows one cloud, or none, and has to work on Google Cloud (often still called GCP, Google Cloud Platform) today. It teaches the vocabulary and the shape of the platform so you can read an architecture diagram, a Terraform file or a colleague's sentence and know what each name means. It is not a step-by-step build guide for any one service. You need basic networking (subnets, CIDR ranges, NAT and DNS, covered in [the Networking manual](/docs/networking/)) and comfort in a shell.

It was checked against Google Cloud documentation, release notes and the products page on 2026-12-09, and the commands match Google Cloud CLI (`gcloud`) release 595.0.0 from 2026-12-04. Google renames and retires products often: Cloud Functions became Cloud Run functions in August 2024, Container Registry shut down in 2025 in favor of Artifact Registry, Deployment Manager reached end of support on 2026-03-31, and current documentation writes Spanner and Bigtable without their old "Cloud" prefix. This manual uses current names; when a document or colleague uses an old one, it means the same service or its direct replacement.

## What It Is

Google Cloud is Google's public cloud: you rent computing, storage, databases, networking and data analytics from Google through an API, pay for what you use, and never touch the hardware. Every action, whether a click in the Google Cloud console, a `gcloud` command or a Terraform apply, becomes an authenticated call to a service API such as `compute.googleapis.com`.

Three ideas carry the rest of this manual. A **project** is the container that owns resources, enables APIs and collects charges. A **region** and its **zones** are where those resources run. **IAM** (Identity and Access Management) decides which principal may do what on which resource. For example, "create a virtual machine" means: in project `checkout-prod`, in zone `europe-west4-a`, a principal holding a role that includes `compute.instances.create` calls the Compute Engine API, which must already be enabled in that project.

If you know AWS or Azure, the project plays the role of an AWS account or an Azure subscription. The [AWS manual](/docs/aws/) and the [Azure manual](/docs/azure/) cover those platforms, and the service map near the end of this manual lines up all three.

## How Google Cloud Is Organized

Almost every `gcloud` command and Terraform provider block starts with "which project", so start there.

**Projects.** A project is the unit of work: the billing boundary, the quota boundary, and the place where you enable each API before you can use it. A project has a globally unique **project ID** (`checkout-prod`) that you type in commands, plus a project number that appears in some error messages.

**The resource hierarchy.** Above projects sits an **organization**, tied to a Google Workspace or Cloud Identity domain. Under it, **folders** group projects the way AWS organizational units group accounts, and folders can nest. Resources such as a VM or a bucket live inside a project at the bottom of the tree.

**IAM.** IAM grants a **role** to a **principal** on a resource. A principal is a user account, a service account, a Google group, or a whole Workspace or Cloud Identity domain. A role is a bundle of permissions: **predefined roles** cover most needs, **custom roles** cover the rest, and the oldest, broadest **basic roles** (Owner, Editor, Viewer) are the ones to avoid on anything new. Grants made higher in the hierarchy inherit downward: a role granted on a folder applies to every project in it. Allow policies only grant access; to block a permission no matter what is granted, Google offers separate **IAM deny policies**.

**Organization Policy.** The **Organization Policy Service** is the second guardrail layer. Its constraints block a configuration outright (for example, "no public buckets" or "only these regions") even when IAM would allow it, the same job an AWS service control policy or an Azure Policy assignment does.

A typical structure looks like this:

- An **organization** tied to the company's Workspace or Cloud Identity domain, owning every folder and project.
- **Folders** per business unit or team, used as the attachment point for IAM grants and organization policies that should cover everything that team owns.
- One **project** per application per environment (`checkout-dev`, `checkout-staging`, `checkout-prod`), so each environment's blast radius, quota and bill stand on their own.
- **Shared VPC**: one **host project** owns the VPC network and its subnets, and **service projects** run workloads inside those shared subnets. A large organization gets per-team project isolation without each team owning and peering its own network.

**Regions and zones.** A **region** is a geographic area (`us-central1`, `europe-west4`); each region has several **zones** (`us-central1-a`, `us-central1-b`). Resources are **zonal** (a VM, a zonal disk), **regional** (a subnet, a regional managed instance group) or **global** (a VPC network, an image, a global load balancer). Which scope a resource has decides which flag you pass (`--zone`, `--region` or neither) in every command.

## Getting Started With gcloud

The Google Cloud CLI, `gcloud`, is how you explore a project from a terminal, and the rest of this manual uses it. Install it by following the [official installation guide](https://cloud.google.com/sdk/docs/install) for your platform, then confirm the version:

```console
$ gcloud version
```

Two separate sign-ins exist, and confusing them is the most common auth mistake on this platform. Sign the CLI itself in:

```console
$ gcloud auth login
```

Separately, create **Application Default Credentials (ADC)**, the credentials that client libraries, Terraform and most SDKs pick up:

```console
$ gcloud auth application-default login
```

`gcloud` keeps settings in **configurations**, each a named bundle of account, project and default region and zone. Create one per project or environment:

```console
$ gcloud config configurations create <name>
```

Set the project for the active configuration:

```console
$ gcloud config set project <project-id>
```

Switch between configurations instead of passing flags on every command:

```console
$ gcloud config configurations activate <name>
```

List the accounts the CLI has signed in, with the active one marked. This shows CLI credentials only, not ADC:

```console
$ gcloud auth list
```

List the regions available to the project:

```console
$ gcloud compute regions list
```

List VM instances:

```console
$ gcloud compute instances list
```

Follow log entries as they arrive. This command is in beta and needs an extra Python package (`grpcio`), described in the [live tailing guide](https://cloud.google.com/logging/docs/reference/tools/gcloud-logging#live-tailing):

```console
$ gcloud beta logging tail "resource.type=gce_instance"
```

Read recent entries with the generally available command, which returns a batch instead of streaming:

```console
$ gcloud logging read "resource.type=gce_instance" --limit 50
```

No `gcloud` command prints "this month's cost". Spend appears in the console's Billing Reports, or in a billing export to BigQuery that you query yourself. The closest CLI check is which billing account a project is linked to, and whether billing is enabled at all:

```console
$ gcloud billing projects describe <project-id>
```

## Compute

Compute is where your code runs. Pick the service by how much of the machine you want to manage.

**Compute Engine**
On-demand virtual machines, sized by machine type (CPU, memory, and optionally GPU or TPU). The baseline compute unit; reach for it when you need control of the operating system and runtime, or a workload that does not fit a managed platform.

**Managed instance groups (MIGs)**
Adds and removes Compute Engine instances to match load or a schedule, built from an instance template so new instances come up configured the same way. A MIG also recreates instances that fail health checks.

**Spot VMs**
Spare Compute Engine capacity sold at a steep discount. Google can reclaim it at any time, by default with only about 30 seconds for a clean shutdown. Use it for batch jobs, CI runners and anything stateless that tolerates being stopped mid-run; never for a database or anything that cannot checkpoint.

**Sole-tenant nodes**
Physical hosts dedicated to your project's VMs, for software licensed by physical core or compliance rules that forbid sharing hardware.

**Bare Metal Solution**
Dedicated, non-virtualized servers in facilities next to Google Cloud regions, for workloads (often Oracle databases) that must run on bare metal.

**Batch**
A managed service that queues batch jobs and runs them on Compute Engine VMs it creates and deletes for you. Batch itself costs nothing; you pay for the VMs. Use it for large parallel jobs such as rendering or simulations when you do not want to run a scheduler yourself.

## Containers and Kubernetes

Containers package an application with its dependencies; these services store and run them. [The Kubernetes manual](/docs/kubernetes/) covers Kubernetes itself.

**Google Kubernetes Engine (GKE)**
Managed Kubernetes. In **Autopilot** mode Google manages the nodes and bills mainly for the CPU, memory and storage your pods request; in **Standard** mode you manage node pools and pay for the nodes.

**Artifact Registry**
Stores container images and other build artifacts (Maven, npm, Python and more) and can scan images for vulnerabilities. It replaced Container Registry: writes to Container Registry stopped on 2025-03-18 and reads on 2025-06-03. `gcr.io` addresses still work when they are hosted in Artifact Registry.

**Cloud Run**
Serverless containers: give it an image and it runs it, scales it with traffic (down to zero when idle) and bills for the compute used. Cloud Run **services** answer HTTP requests; Cloud Run **jobs** run a container to completion. Use it for services and jobs that do not need a full Kubernetes cluster.

## Serverless Functions

Functions run small pieces of code in response to events, with no server for you to keep running.

**Cloud Run functions**
Runs your code on a trigger (an HTTP request, a Pub/Sub message, a Cloud Storage event, a schedule) and bills for execution time. This is the service formerly named Cloud Functions; Google renamed it in August 2024 when it moved functions onto Cloud Run's infrastructure, so a function is now a Cloud Run service whose container Google builds from your source.

## Storage

Storage comes in three shapes: objects over HTTP, block devices for one machine, and shared file systems. [The Object Storage manual](/docs/object_storage/) teaches the object storage model in depth; its tools such as `rclone` also speak to Cloud Storage.

**Cloud Storage**
Object storage for files, backups, logs, static sites and datasets, addressed over HTTP. **Storage classes** (Standard, Nearline, Coldline, Archive) trade a lower storage price for retrieval fees and minimum storage durations, and objects in one bucket can use different classes.

**Archive storage class**
The coldest Cloud Storage class, for data you rarely read: the lowest storage price, with a retrieval fee and a minimum storage duration, but reads still return in milliseconds. Use it for compliance archives and long-term backups.

**Persistent Disk and Hyperdisk**
Block storage volumes for Compute Engine VMs, like virtual disks. Persistent Disk is the long-standing option for first- and second-generation machine series; **Hyperdisk** is the newer option, used by recent series such as C4 and N4, with performance you provision separately from capacity.

**Filestore**
A managed NFS file system that many VMs and GKE pods mount at once. Use it when several machines must share the same files.

## Databases

Google runs the engine; you still design the schema and own the data. [The Databases manual](/docs/databases/) covers engine choice and operations, and [the Backup and Recovery manual](/docs/backup_recovery/) covers backup strategy.

**Cloud SQL**
Managed PostgreSQL, MySQL or SQL Server, with patching, backups and high-availability failover handled for you.

**AlloyDB for PostgreSQL**
A PostgreSQL-compatible database with its own storage layer, built for higher throughput than Cloud SQL's PostgreSQL option; it plays roughly the role Amazon Aurora plays next to RDS. Use it when Cloud SQL's performance becomes the limit and you want to stay on PostgreSQL.

**Spanner**
A horizontally scalable, strongly consistent relational database that can span regions while keeping SQL and transactions. AWS's closest counterpart is Aurora DSQL. Use it when you have outgrown a single-instance database, not by default: it costs more and its data model has constraints of its own.

**Firestore**
Managed document database with real-time listeners that push changes to connected clients. Use it for mobile and web backends that want data synced live.

**Bigtable**
Managed wide-column NoSQL built for very high write throughput and very large datasets (time series, telemetry, analytics feeds). Use it when you deal in terabytes and Firestore's query model does not fit.

**Memorystore**
Managed in-memory caches: Memorystore for Valkey, for Redis Cluster, for Redis, and for Memcached, placed in front of a slower database. Use it to cut database load and latency for data you read far more often than you write.

**BigQuery**
A serverless data warehouse for SQL analytics over very large datasets, with storage and query compute billed separately. Use it for dashboards and batch analytics, not as an application's transactional database.

## Networking

Every resource with an IP address lives in a network you define. The concepts (CIDR, routing, NAT) are in [the Networking manual](/docs/networking/); this section gives the Google Cloud names and the places Google differs.

**Virtual Private Cloud (VPC) network**
Your private network. Unlike AWS and Azure, a VPC network is **global**: one network spans every region, and you create subnets per region inside it, so VMs in different regions talk over internal IP addresses with no peering.

**Firewall rules (Cloud NGFW)**
Stateful filtering for VM traffic, part of **Cloud Next Generation Firewall (Cloud NGFW)**. VPC firewall rules attach to a network and select targets by network tag, service account or secure tag; network and hierarchical **firewall policies** group rules and apply them across networks, folders or the whole organization.

**Cloud Load Balancing**
One product family covering Layer 7 **Application Load Balancers** and Layer 4 **Network Load Balancers** (proxy and passthrough). Several types are **global**: one anycast IP address in front of backends in many regions. Others are **regional** or **internal**. You build any of them from the same parts: a forwarding rule, a target proxy, a URL map for Layer 7, and backend services.

**Cloud DNS**
Managed DNS: public and private zones, with routing policies for geolocation, weighted and failover answers.

**Cloud CDN**
Caches content at Google's edge locations in front of Cloud Storage, Cloud Run or any backend, and runs on an external Application Load Balancer rather than as a standalone service.

**Cloud NAT**
Lets VMs and other resources without external IP addresses reach the internet outbound (for updates and API calls). Nothing on the internet can open a connection back in through it.

**Cloud Interconnect**
A private, dedicated link from your data center into Google's network, direct (Dedicated Interconnect) or through a provider (Partner Interconnect). Use it when a VPN is not fast or stable enough, or compliance requires it.

**VPC Network Peering**
Connects two VPC networks, in the same or different projects, over internal IP addresses. Peering is not transitive: if A peers with B and B with C, A still cannot reach C. That limit pushes larger estates to Shared VPC or a hub.

**Network Connectivity Center**
A hub-and-spoke service that connects VPC networks and on-premises sites (over Cloud VPN or Interconnect) through a central hub, instead of a mesh of peerings. Use it once more than a handful of networks need to reach each other.

**Private Service Connect**
Private access to one specific service, yours, Google's or a vendor's, through an endpoint IP address in your VPC, with no traffic on the public internet and no IP range coordination. Use it to reach a service, not to join whole networks.

## Identity and Secrets

IAM itself is explained in How Google Cloud Is Organized above. These services cover workload identity, keys and secrets. [The Secrets manual](/docs/secrets/) covers secret handling across tools.

**Service accounts**
Identities for workloads rather than people: a VM, a Cloud Run service or a pipeline runs as a service account and receives its IAM roles. Downloadable service account keys are long-lived secrets; avoid them whenever another method exists.

**Workload Identity Federation**
Lets a workload outside Google Cloud (a GitHub Actions runner, a workload on another cloud) exchange its own token for short-lived Google credentials, with no downloaded key. For GKE pods, **Workload Identity Federation for GKE** does the same for Kubernetes service accounts. Use federation for any CI/CD pipeline that talks to Google Cloud.

**Cloud KMS (Key Management Service)**
Creates and controls encryption keys, with hardware security module (HSM) and external key options. Google encrypts data at rest by default; services such as Cloud Storage, Persistent Disk and Cloud SQL can also use a Cloud KMS key you control (a customer-managed encryption key).

**Secret Manager**
Stores and versions credentials, API keys and tokens, with IAM access per secret, audit logging and optional rotation notifications. Use it whenever a secret needs versions or an audit trail, instead of an environment variable or a config file.

## Observability

These services tell you what your systems are doing and who changed what. Together they form **Google Cloud Observability**, the successor to the Stackdriver brand. [The Observability manual](/docs/observability/) covers the practice, and [the OpenTelemetry manual](/docs/opentelemetry/) covers instrumentation.

**Cloud Logging**
Central log storage and search. GKE, Cloud Run and most managed services send logs automatically; Compute Engine VMs need the Ops Agent.

**Cloud Monitoring**
Time-series metrics (CPU, request count, your own application metrics) with alerting policies that notify a team or trigger automation. It also accepts Prometheus metrics through Managed Service for Prometheus.

**Cloud Trace**
Distributed tracing: follows one request across Cloud Run services, GKE pods and functions so you can see where the time went.

**Error Reporting**
Groups exceptions and stack traces from your logs into one entry per distinct error, with a count and first-seen and last-seen times.

**Cloud Audit Logs**
Records who did what, where and when: Admin Activity logs (configuration changes, always on) and Data Access logs (reads and data changes, mostly off by default because of volume). They are the first place to look when you ask "who did this?".

## Delivery

Delivery services build, test and deploy your code. [The Pipelines manual](/docs/pipelines/) covers CI/CD design and [the Terraform manual](/docs/terraform/) covers infrastructure as code.

**Cloud Build**
Runs build and test steps from a config file or a trigger on a source push, producing container images or other artifacts.

**Cloud Deploy**
Manages delivery to GKE and Cloud Run through a sequence of targets (canary, rolling, approval gates), picking up where Cloud Build leaves off.

**Cloud Source Repositories and Secure Source Manager**
Cloud Source Repositories is Google's older Git hosting; it closed to new customers on 2024-06-17, and existing users can keep it. **Secure Source Manager** is the current managed Git service. Most teams host Git on GitHub or GitLab and connect Cloud Build triggers to it; [the Git manual](/docs/git/) covers Git itself.

**Infrastructure Manager**
Google's managed Terraform runner: it stores state and runs plans and applies for you, using standard Terraform configuration. It replaced **Deployment Manager**, whose YAML, Jinja and Python templates reached end of support on 2026-03-31. Many teams run Terraform directly, with or without Infrastructure Manager.

## Security

These services find threats and filter hostile traffic. [The Kubernetes Security manual](/docs/kubernetes_security/) covers cluster hardening.

**Security Command Center**
Collects misconfiguration, vulnerability and threat findings across your organization and projects, with compliance reporting, in one place.

**Cloud Armor**
Filters malicious HTTP traffic (SQL injection, bots, rate limits) and absorbs denial-of-service traffic in front of external load balancers. The web application firewall and DDoS jobs that AWS splits into WAF and Shield are one product here.

**Binary Authorization**
Blocks a container image from deploying to GKE or Cloud Run unless it carries the attestations you require, typically a signature from your CI pipeline. It enforces "only images the pipeline built and signed"; it is not a vulnerability scanner.

## Government and Sovereign Clouds

Some public-sector and regulated workloads must run with extra controls over where data lives and who can access it. Google's approach differs from the separate-partition model of AWS GovCloud and Azure Government.

**Assured Workloads**
A control layer inside commercial Google Cloud. You create a folder with a **control package** (Google now names them "Data Boundary for ...", for example Data Boundary for FedRAMP High or Data Boundary for Impact Level 5), and Assured Workloads restricts that folder to in-scope services and approved regions, limits support access to personnel who meet the package's requirements (US persons in the US, for US packages), and supports encryption keys you control. Some packages are in a premium tier that costs extra.

**Sovereign cloud portfolio**
For requirements that commercial-cloud controls cannot meet, Google also offers Google Cloud Data Boundary, Google Cloud Dedicated (operated with a local partner) and Google Cloud Air-Gapped (no connection to Google or the internet). These are separately contracted offerings, not settings on an ordinary project.

## Billing Gotchas

Most surprise bills come from a handful of patterns. Two tools catch them early: **Cloud Billing budgets** alert when actual or forecast spend crosses a threshold you set, and **Billing Reports** in the console (or a billing export to BigQuery) break spend down by project, service or label.

**Egress and network tiers.** Data leaving Google Cloud for the internet is billed per GB; data coming in is free. The default **Premium Tier** carries traffic on Google's backbone to the point nearest the user; **Standard Tier** hands it to the public internet sooner and costs less. Batch and non-interactive traffic often does not need Premium.

**Cloud NAT charges.** A Cloud NAT gateway bills per hour based on the number of VMs using it (the hourly rate stops rising at 32 VMs), plus a per-GiB processing charge, plus an hourly charge for each external IP address it uses. Giving every region its own gateway "to be safe" multiplies this across regions that barely use it.

**Inter-zone and inter-region traffic.** Traffic over internal IP addresses within one zone is free. Traffic between zones in the same region is billed per GB, and traffic between regions costs more, most of all between continents. A service spread across zones for availability pays this on every call between replicas.

**Idle load balancers.** Forwarding rules bill per hour even with no traffic, on top of per-GB data processing. Delete the service but leave the forwarding rule and backend service in place, and the hourly charge keeps running.

**Orphaned disks and snapshots.** Snapshots are incremental after the first and billed for the data stored. A snapshot schedule with no retention policy keeps everything. Deleting a VM deletes only the disks marked for auto-delete (the boot disk, by default); a disk attached separately survives the VM and keeps billing at full price. List unattached disks with `gcloud compute disks list --filter="-users:*"`.

## The Same Service on Each Cloud

This table maps each Google Cloud service to its closest AWS and Azure counterparts, row for row the same as the tables in the AWS and Azure manuals. Use it when you read a diagram or document written for another cloud. The matches are by job, not by feature: two services in one row can differ a great deal in detail.

| Google Cloud | AWS | Azure | What it does |
| --- | --- | --- | --- |
| Project | Account | Subscription | The basic boundary for billing, quotas and blast radius |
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

## When It Breaks

Most Google Cloud problems announce themselves with an error status. Find yours below.

### Reauthentication Required

Symptom: `Reauthentication required`, `invalid_grant`, or a tool such as Terraform failing on credentials while `gcloud` works.

The CLI login and Application Default Credentials expire independently, so first find out which one is stale. Check the CLI account:

```console
$ gcloud auth list
```

Check ADC by asking it for a token; an error here means ADC needs a new login:

```console
$ gcloud auth application-default print-access-token
```

Renew whichever failed. For ADC:

```console
$ gcloud auth application-default login
```

For the CLI, run `gcloud auth login`.

### Permission Denied

Symptom: `PERMISSION_DENIED`, usually naming the missing permission, such as `compute.instances.create`.

First confirm the active account and project are the ones you meant; a wrong configuration is the most common cause. Then read the project's allow policy:

```console
$ gcloud projects get-iam-policy <project-id>
```

Grants inherit from folders and the organization, so the role you need may be missing at a higher level, or an IAM deny policy there may block it. If IAM looks right, check organization policies, which block configurations no matter what IAM allows:

```console
$ gcloud org-policies list --project=<project-id>
```

The **Policy Troubleshooter** in the console takes a principal, a resource and a permission and explains which policy allowed or denied it.

### The API Has Not Been Used or Is Disabled

Symptom: `PERMISSION_DENIED` or `SERVICE_DISABLED` with the message `API ... has not been used in project ... before or it is disabled`.

Every Google Cloud API must be enabled in each project before anything can call it, even for the project owner. This is the most common trap in a new project, and it looks like a permissions error until you read the message. Enable the API it names:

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

See Compute Engine usage against limits in one region:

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

A resource that fails with `ZONE_RESOURCE_POOL_EXHAUSTED` is different: the zone has no spare capacity for that machine type right now. Try another zone or machine type.

### GKE Pod Cannot Pull an Image From Artifact Registry

Symptom: a pod sits in `ImagePullBackOff` and the image lives in Artifact Registry.

The usual cause is the node pool's service account lacking the Artifact Registry Reader role on the repository, or the repository being in another project. Kubernetes image pull secrets are not the issue here. Check who can read the repository:

```console
$ gcloud artifacts repositories get-iam-policy <repository> --location=us-central1
```

Grant read access to the node service account if it is missing:

```console
$ gcloud artifacts repositories add-iam-policy-binding <repository> --location=us-central1 --member="serviceAccount:<node-service-account>" --role="roles/artifactregistry.reader"
```

### Checking Whether Google Cloud Is Having a Problem

The public **Google Cloud Service Health** dashboard shows broad incidents by product and region. **Personalized Service Health** in the console narrows that to incidents affecting your own projects, which is usually the faster answer. If your support plan includes it, open a case with Cloud Customer Care.

## Quick Reference

| Task | Command |
| --- | --- |
| Check the CLI version | `gcloud version` |
| Sign the CLI in | `gcloud auth login` |
| Sign client libraries in (ADC) | `gcloud auth application-default login` |
| Who am I (CLI) | `gcloud auth list` |
| Test ADC | `gcloud auth application-default print-access-token` |
| Create a configuration | `gcloud config configurations create <name>` |
| Switch configuration | `gcloud config configurations activate <name>` |
| Set the active project | `gcloud config set project <project-id>` |
| List regions | `gcloud compute regions list` |
| List instances | `gcloud compute instances list` |
| Follow logs (beta) | `gcloud beta logging tail "<filter>"` |
| Read recent logs | `gcloud logging read "<filter>" --limit 50` |
| Billing link for a project | `gcloud billing projects describe <project-id>` |
| Read IAM grants | `gcloud projects get-iam-policy <project-id>` |
| List organization policies | `gcloud org-policies list --project=<project-id>` |
| Enable an API | `gcloud services enable <api>.googleapis.com` |
| List enabled APIs | `gcloud services list --enabled` |
| List quotas for a service | `gcloud quotas info list --service=<api>.googleapis.com --project=<project-id>` |
| List unattached disks | `gcloud compute disks list --filter="-users:*"` |

## Sources

- [Google Cloud products](https://cloud.google.com/products): current service names, checked 2026-12-09.
- [Google Cloud SDK release notes](https://cloud.google.com/sdk/docs/release-notes): `gcloud` release 595.0.0.
- [gcloud CLI reference](https://cloud.google.com/sdk/gcloud/reference): every command and flag in this manual, including the beta status of `logging tail`.
- [IAM overview](https://cloud.google.com/iam/docs/overview): principals, roles, inheritance and deny policies.
- [Regions and zones](https://cloud.google.com/compute/docs/regions-zones): zonal, regional and global resources.
- [Spot VMs](https://docs.cloud.google.com/compute/docs/instances/spot): preemption and shutdown timing.
- [Batch documentation](https://docs.cloud.google.com/batch): the managed batch service.
- [Cloud Functions is now Cloud Run functions](https://cloud.google.com/blog/products/serverless/google-cloud-functions-is-now-cloud-run-functions): the August 2024 rename.
- [Container Registry deprecation](https://docs.cloud.google.com/container-registry/docs/deprecations/container-registry-deprecation): shutdown dates.
- [Deployment Manager deprecation](https://docs.cloud.google.com/deployment-manager/docs/deprecations): end of support on 2026-03-31.
- [Cloud Source Repositories release notes](https://docs.cloud.google.com/source-repositories/docs/release-notes): closed to new customers on 2024-06-17.
- [Memorystore for Valkey general availability](https://cloud.google.com/blog/products/databases/announcing-general-availability-of-memorystore-for-valkey): Memorystore engines.
- [Hyperdisk overview](https://docs.cloud.google.com/compute/docs/disks/hyperdisks): Hyperdisk for recent machine series.
- [Load balancing overview](https://docs.cloud.google.com/load-balancing/docs/load-balancing-overview): global, regional and internal load balancer types.
- [Cloud NGFW overview](https://docs.cloud.google.com/firewall/docs/about-firewalls): stateful firewall rules and policies.
- [Network Connectivity Center overview](https://docs.cloud.google.com/network-connectivity/docs/network-connectivity-center/concepts/overview): hub and spokes.
- [Cloud NAT pricing](https://cloud.google.com/nat/pricing): per-VM hourly rate capped at 32 VMs, processing and IP charges.
- [Network pricing](https://cloud.google.com/vpc/network-pricing): same-zone, inter-zone and inter-region transfer, network tiers.
- [Assured Workloads overview](https://docs.cloud.google.com/assured-workloads/docs/concepts): control packages and data boundaries.
- [Google Cloud sovereign cloud portfolio](https://cloud.google.com/blog/products/identity-security/delivering-a-secure-open-sovereign-digital-world): Data Boundary, Dedicated and Air-Gapped offerings.
