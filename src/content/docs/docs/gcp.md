---
title: "Google Cloud Field Manual"
description: "Google Cloud terminology in a nutshell: the mental model, every service you actually meet, the CLI, and the bills that surprise you."
sidebar:
  label: "Google Cloud"
  order: 61
---

## About This Manual

This manual is for an engineer who knows one cloud, or none, and just landed on Google Cloud (GCP). It is not a how-to; it is the vocabulary and the shape of the thing, so you can read a diagram, a Terraform file, or a coworker's sentence and know what they mean.

Checked against Google Cloud's own products page and current documentation on 2026-12-09. Google renames services more often than the other two providers: Cloud Functions was folded into Cloud Run and renamed Cloud Run functions in 2024, Container Registry was retired in favor of Artifact Registry, and several database products quietly dropped their "Cloud" prefix (Cloud Spanner is now written as Spanner in current docs, Cloud Bigtable as Bigtable). This manual uses the current names; if a doc, blog post, or coworker says the old one, they mean the same service.

## The Mental Model

Google Cloud organizes everything around the **project**. A project is the real unit of work: it's the billing boundary, the quota boundary, and the boundary where you enable APIs before you can use them. Almost every gcloud command and every Terraform provider block starts with "which project," the same way AWS starts with "which account."

The **resource hierarchy** sits above projects: an **Organization** at the top (tied to a Google Workspace or Cloud Identity domain), **Folders** underneath it for grouping projects the way AWS OUs group accounts, and projects underneath folders, or directly under the org if nobody bothered to use folders. Resources (a VM, a bucket) live inside a project, at the bottom of the tree.

**Cloud IAM** binds a principal (a user, a group, a service account, or a Google group) to a role, at any level of that hierarchy. A binding inherits downward: a role granted at the org level applies to every folder and project beneath it unless something narrows it. Roles are bundles of permissions; **predefined roles** cover most needs, **custom roles** exist for the rest, and the oldest, broadest roles (Owner, Editor, Viewer, sometimes called "basic roles") are the ones you're supposed to be migrating away from, not granting to new projects. IAM itself is allow-only: there's no explicit Deny statement inside a role binding the way AWS and Azure have, though a separate overlay, IAM Deny policies, exists for the rare case you need one. **Organization Policies** are the other guardrail layer: they can block an action (like creating a public bucket) even if IAM would otherwise allow it, the same role an AWS SCP plays.

A typical structure looks like:

- An **Organization** tied to the company's Workspace or Cloud Identity domain, owning every folder and project underneath it.
- **Folders** per team or per business unit, used as the attachment point for IAM bindings and Organization Policies that should apply to everything that team owns.
- One **project** per environment per application (`checkout-dev`, `checkout-staging`, `checkout-prod`), so an environment's blast radius, quota, and bill are all visible on their own.
- **Shared VPC**: a networking exception to the per-project isolation above. One host project owns the actual VPC network and subnets; other **service projects** attach to it and run workloads inside those shared subnets, which is how a large org gets per-team project isolation without each team also owning and peering its own network.

Geography has two layers. A **Region** is a geographic area (`us-central1`, `europe-west4`); each Region has multiple **Zones** (`us-central1-a`, `us-central1-b`). Resources are **zonal** (a VM, a zonal disk), **regional** (a subnet, a regional managed instance group), or **global** (a VPC network, an image, IAM itself), and which one applies changes how you reference the resource in every API call and gcloud command.

## Compute

**Compute Engine**
On-demand virtual machines, sized by machine type (CPU, memory, and optionally GPU or TPU). The baseline compute unit; reach for it when you need control over the OS and runtime, or a workload that doesn't fit a managed platform.

**Managed Instance Groups (MIGs)**
Adds and removes Compute Engine instances to match load or a schedule, built from an instance template so new instances come up configured the same way. The autoscaling layer on top of Compute Engine.

**Bare Metal Solution**
Dedicated, single-tenant physical servers, colocated next to Google Cloud but not virtualized, for workloads (often Oracle databases) that specifically need bare metal and can't run virtualized.

**Sole-tenant nodes**
A middle ground between Compute Engine and Bare Metal Solution: your VMs run on physical hosts dedicated to your project only, for licensing that cares about physical cores or compliance that cares about not sharing hardware.

**Spot VMs**
Spare Compute Engine capacity sold at a steep discount, reclaimable by Google with short notice when it needs the capacity back. Reach for it for batch jobs, CI runners, and anything stateless that can tolerate being killed mid-run; never for a database or anything that can't checkpoint.

## Containers and Kubernetes

**Google Kubernetes Engine (GKE)**
A managed Kubernetes control plane, the service Kubernetes itself was born next to. **Autopilot** mode manages the nodes for you and bills per pod resource request; **Standard** mode gives you the nodes to manage yourself.

**Artifact Registry**
Stores and scans container images, plus other build artifacts (Maven, npm, Python packages). Replaced the older Container Registry, which is retired; everything new should point at Artifact Registry.

**Cloud Run**
Serverless containers: give it a container image, it runs it, scales it to zero when idle, and bills per request and compute time actually used. Reach for it for HTTP services and background jobs that don't need a full Kubernetes cluster.

## Serverless Functions

**Cloud Run functions**
Runs your code on a trigger (an HTTP request, a Pub/Sub message, a storage event, a schedule), billed per invocation and execution time. This is the service everyone still calls "Cloud Functions"; Google renamed it in 2024 when it unified the underlying infrastructure with Cloud Run, so a function today is effectively a Cloud Run service that Google builds the container for.

## Storage

**Cloud Storage**
Object storage for unstructured data: files, backups, logs, static sites, datasets. Addressed over HTTP, not a filesystem; storage classes (Standard, Nearline, Coldline, Archive) trade retrieval speed for price within the same bucket.

**Persistent Disk**
Block storage volumes attached to Compute Engine instances, like a virtual hard disk. **Hyperdisk** is the newer, higher-performance option for workloads that outgrow standard Persistent Disk.

**Filestore**
A managed network file system (NFS) that many instances mount at once. Reach for it when several Compute Engine instances or GKE pods need to share the same files.

**Cloud Storage Archive class**
The coldest storage class within Cloud Storage, for data you rarely read back. Cheapest per GB by a wide margin, with a minimum storage duration and a retrieval cost; reach for it for compliance archives and long-term backups, never for anything you might need in a hurry.

## Databases

**Cloud SQL**
Managed Postgres, MySQL, or SQL Server. Google handles patching, backups, and failover; you still design the schema and write the queries.

**Spanner**
A globally distributed, strongly consistent relational database: horizontal scale with the transactional guarantees of a normal SQL database, something AWS and Azure don't have a direct equivalent for. Reach for it when you've actually outgrown Cloud SQL's single-region ceiling, not by default; it costs more and the data model has real constraints of its own.

**Firestore**
Managed NoSQL, document-oriented, with real-time listeners that push changes to connected clients. Reach for it for mobile and web app backends that want data synced live without you building the plumbing.

**Bigtable**
Managed NoSQL, wide-column, built for very high write throughput and huge datasets (time series, IoT telemetry, analytics feeds). Reach for it when Firestore's query model doesn't fit and you're dealing in terabytes or more.

**AlloyDB for PostgreSQL**
A Postgres-compatible database built for higher performance than Cloud SQL's Postgres option, with its own storage layer, roughly the same role Amazon Aurora plays next to RDS. Reach for it when Cloud SQL's performance ceiling becomes the problem and you don't want to leave Postgres.

**Memorystore**
A managed in-memory cache, Redis or Memcached, sitting in front of a slower database or computed result. Reach for it to cut database load and latency for data you read far more than you write.

**BigQuery**
A data warehouse for SQL analytics over enormous volumes, with storage and compute billed separately and a serverless query model. Reach for it for BI dashboards and batch analytics, not for your application's transactional database; it has always been called BigQuery, no "Cloud" prefix to drop.

## Networking

**Virtual Private Cloud (VPC)**
The private network your resources live in. Unlike AWS and Azure, a GCP VPC network is **global** by default: one VPC can span every region without peering, with subnets created per region inside it.

**Cloud Load Balancing**
Distributes traffic across backends, and unlike the other two clouds, it's a single global anycast service rather than separate regional load balancer resources; the Layer 4 and Layer 7 flavors are configuration choices (forwarding rules and backend services) within the same product, not separate products.

**Cloud DNS**
Managed DNS: public and private zones, with routing policies for geolocation and weighted traffic.

**Cloud CDN**
Caches and serves content from edge locations close to users, in front of Cloud Storage, Cloud Run, or any origin you point it at, layered onto Cloud Load Balancing rather than a separate standalone product.

**Cloud Interconnect**
A private, dedicated network link from your data center into Google Cloud, bypassing the public internet entirely. Reach for it when a VPN isn't fast or stable enough, or compliance requires it.

**Cloud NAT**
Lets resources in a subnet with no external IP reach the internet outbound (for updates, API calls) without a public IP on each instance. One-way: nothing from the internet can initiate a connection back in.

**VPC Network Peering**
Connects two VPC networks, your own or across projects, so resources in each can reach the other over internal IPs. Reach for it to connect a handful of networks; past a handful, the non-transitive nature of peering (A peered with B and B peered with C does not let A reach C) pushes most teams toward Shared VPC or a hub-and-spoke design instead.

**Private Service Connect**
A private path to a service, yours or a vendor's, that never crosses the public internet, without the IP range management a full VPC peering connection requires. Reach for it to reach a specific service privately, not to connect whole networks; it plays the same role AWS PrivateLink does.

## Identity and Secrets

**Cloud IAM**
Who can do what, to which resource. See The Mental Model above for how roles, bindings, and the resource hierarchy fit together.

**Cloud KMS (Key Management Service)**
Manages encryption keys and the hardware security modules that protect them. Most GCP storage services (Cloud Storage, Persistent Disk, Cloud SQL) take a Cloud KMS key and encrypt with it transparently, on top of the encryption at rest Google applies by default regardless.

**Secret Manager**
Stores and versions credentials, API keys, and tokens, with IAM-level access control per secret. Reach for it instead of an environment variable or a config file whenever a secret needs versioning or an audit trail.

**Service Accounts**
Non-human identities that a VM, a Cloud Run service, or a pipeline authenticates as, instead of a person's own credentials. Nearly every IAM binding on a workload, as opposed to a person, is granted to a service account; it is the GCP analog of an AWS IAM role or an Azure managed identity.

**Workload Identity Federation**
Lets a workload outside Google Cloud (a GitHub Actions runner, a workload in another cloud) assume a GCP service account's permissions without a downloaded service account key. Reach for it over a static key file for any CI/CD pipeline that needs to talk to GCP; it is the thing Google wants to replace long-lived service account keys with entirely.

## Observability

**Cloud Logging**
Centralized log storage and search for anything that ships logs to it: Compute Engine with the agent, GKE and Cloud Run by default, and most managed services automatically.

**Cloud Monitoring**
Time-series metrics (CPU, request count, custom application metrics) with alerting policies that notify a team or trigger automation. Cloud Logging and Cloud Monitoring both sit under the umbrella Google calls Google Cloud Observability, the successor to the old Stackdriver brand.

**Cloud Trace**
Distributed tracing: follows one request as it crosses Cloud Run services, GKE pods, and Cloud Functions, so you can see where the time actually went.

**Error Reporting**
Groups exceptions and stack traces from your logs into one issue per distinct error, with a count and a first/last seen time, instead of you grepping Cloud Logging for the same stack trace fifty times.

## Delivery

**Cloud Build**
Runs build and test steps from a config file or a trigger on a source push, producing container images or other artifacts. Google's equivalent of a CI pipeline runner.

**Cloud Deploy**
Automates progressive delivery to GKE and Cloud Run (canary, rolling, approval gates), picking up where Cloud Build leaves off.

**Cloud Source Repositories**
Google's older private Git hosting. It stopped onboarding new customers in June 2024; Google now points new users at **Secure Source Manager** instead, but most GCP teams simply host Git elsewhere (GitHub, GitLab) and use Cloud Build's triggers to react to pushes there.

**Infrastructure Manager**
Google's managed Terraform runner: it stores Terraform state and runs plans and applies for you, rather than being a separate templating language. It replaced the older Deployment Manager, which used its own YAML/Python templates and is now considered legacy; most GCP-only and multi-cloud shops alike use Terraform directly, with or without Infrastructure Manager running it.

## Security

**Security Command Center**
Aggregates vulnerability and threat findings across your projects: misconfigurations, exposed resources, active threats, and compliance posture, in one dashboard.

**Cloud Armor**
Filters malicious HTTP traffic (SQL injection, bot patterns, rate limits) in front of Cloud Load Balancing, and separately absorbs large-scale denial-of-service traffic; the WAF and DDoS-protection jobs AWS splits into WAF and Shield are one product here.

**Binary Authorization**
Blocks a container image from deploying to GKE or Cloud Run unless it carries an attestation (a signature from a trusted build pipeline, typically) proving it passed the checks you require. Reach for it to enforce "only images that came out of CI, signed, get deployed," not as a vulnerability scanner itself.

## Government and Sovereign Clouds

**Assured Workloads**
Google's control layer for regulated workloads inside commercial Google Cloud, now marketed as part of the broader Google Cloud Sovereign Cloud portfolio alongside Google Cloud Dedicated and Google Cloud Air-Gapped. It constrains data residency, personnel access, and encryption key control for workloads needing FedRAMP, ITAR, or similar regimes, without moving you to a fully separate partition the way AWS GovCloud does.

## Rosetta Stone

The same job, three names. Use this when you're reading a diagram or a doc written for someone else's cloud.

| GCP | AWS | Azure | What it does |
| --- | --- | --- | --- |
| Compute Engine | Amazon EC2 | Virtual Machines | On-demand virtual servers, the baseline compute unit |
| Managed Instance Groups (MIGs) | EC2 Auto Scaling | Virtual Machine Scale Sets | Adds and removes instances to match load |
| Bare Metal Solution | EC2 Dedicated Hosts / Outposts | Azure Dedicated Host | Single-tenant hardware for licensing or hardware-level control |
| (run on GKE or Compute Engine) | AWS Batch | Azure Batch | Runs large parallel or batch jobs without managing a cluster |
| Google Kubernetes Engine (GKE) | Amazon EKS | Azure Kubernetes Service (AKS) | A managed Kubernetes control plane |
| Artifact Registry | Amazon ECR | Azure Container Registry | Stores and scans container images |
| Cloud Run | AWS Fargate | Azure Container Apps | Runs a container without you managing the node |
| Cloud Run functions | AWS Lambda | Azure Functions | Runs code on a trigger, billed per invocation |
| Cloud Storage | Amazon S3 | Blob Storage | Object storage for unstructured data over HTTP |
| Persistent Disk | Amazon EBS | Azure Managed Disks | Block storage attached to one VM at a time |
| Filestore | Amazon EFS | Azure Files | A network file system mounted by many instances |
| Cloud Storage Archive class | S3 Glacier | Azure Archive storage tier | Cheapest tier, built for data you rarely read |
| Cloud SQL | Amazon RDS | Azure SQL Database | Managed relational databases, patched and backed up for you |
| Firestore (+ Bigtable for wide-column) | Amazon DynamoDB | Azure Cosmos DB | Managed NoSQL that scales horizontally |
| Memorystore | Amazon ElastiCache | Azure Managed Redis | A managed in-memory cache in front of a slower store |
| BigQuery | Amazon Redshift | Azure Synapse Analytics | A data warehouse for SQL analytics |
| VPC | Amazon VPC | Virtual Network (VNet) | The private network your resources live in |
| Cloud Load Balancing | Elastic Load Balancing (ALB/NLB) | Load Balancer / Application Gateway | Distributes traffic across backends, L4 and L7 |
| Cloud DNS | Amazon Route 53 | Azure DNS | Managed DNS hosting and resolution |
| Cloud CDN | Amazon CloudFront | Azure Front Door | Caches and serves content from edge locations |
| Cloud Interconnect | AWS Direct Connect | Azure ExpressRoute | A private dedicated link from your data center |
| Cloud NAT | NAT Gateway | Azure NAT Gateway | Outbound internet for private subnets, no inbound |
| Cloud IAM | AWS IAM | Microsoft Entra ID + Azure RBAC | Who can do what, to which resource |
| Cloud KMS | AWS KMS | Azure Key Vault (keys) | Manages encryption keys and the hardware behind them |
| Secret Manager | AWS Secrets Manager | Azure Key Vault (secrets) | Stores and rotates credentials and tokens |
| Cloud Logging | Amazon CloudWatch Logs | Azure Monitor Logs | Centralized log storage and search |
| Cloud Monitoring | Amazon CloudWatch Metrics | Azure Monitor Metrics | Time-series metrics and alerting |
| Cloud Trace | AWS X-Ray | Application Insights | Distributed tracing across services |
| Cloud Build + Cloud Deploy | AWS CodePipeline | Azure Pipelines | Automates build, test, and deploy stages |
| Infrastructure Manager / Terraform | AWS CloudFormation | ARM templates / Bicep | Native declarative infrastructure as code |
| Security Command Center | GuardDuty + Inspector | Microsoft Defender for Cloud | Finds threats and vulnerabilities across resources |
| Cloud Armor | AWS WAF | Azure Web Application Firewall | Filters malicious HTTP traffic at the edge |
| Cloud Armor (DDoS protection) | AWS Shield | Azure DDoS Protection | Absorbs large-scale denial-of-service traffic |
| Assured Workloads (Google Cloud Sovereign Cloud) | AWS GovCloud (US) | Azure Government | An isolated environment meeting government compliance regimes |

## The CLI in Brief

Two separate logins exist, and conflating them is the most common auth mistake on this platform. Authenticate the CLI itself:

```console
$ gcloud auth login
```

Separately authenticate Application Default Credentials, the ones client libraries and most SDKs pick up:

```console
$ gcloud auth application-default login
```

gcloud organizes settings into **configurations**, each a named bundle of account, project, and default region/zone. Switch between them instead of juggling flags:

```console
$ gcloud config configurations activate myconfig
```

Who am I, and which account is active:

```console
$ gcloud auth list
```

List every region available to you:

```console
$ gcloud compute regions list
```

List running instances with the fields that matter:

```console
$ gcloud compute instances list
```

Tail logs live (this is a beta command; the stable alternative, `logging read`, polls instead of streaming):

```console
$ gcloud beta logging tail "resource.type=gce_instance"
```

There's no single gcloud command that prints "this month's cost" the way AWS and Azure have one; billing data flows through the console's Billing Reports or a BigQuery export you query yourself. The closest CLI touchpoint is confirming which billing account a project is even linked to:

```console
$ gcloud billing accounts list
```

## Billing Gotchas

Two tools catch most of this before the invoice does: **Billing Budgets** sends an alert when spend or forecasted spend crosses a threshold you set, and the **Billing Reports** view in the console (or a BigQuery billing export if you want to query it yourself) breaks spend down by project, service, or label so you can see which of the five gotchas below is actually the culprit.

**Egress.** Data leaving Google Cloud to the internet is billed per GB; data coming in is free. On top of that, the default network tier is **Premium**, which routes over Google's own backbone and costs more than the **Standard** tier; traffic that doesn't need Premium's latency and reliability (batch jobs, non-interactive workloads) can be switched to Standard and billed less for the same bytes.

**Cloud NAT hours.** Each Cloud NAT gateway bills per hour, plus a per-GB data processing charge, plus a small charge for every VM actively using it. Multi-region deployments that give every region its own NAT gateway "to be safe" multiply this across regions that may barely be used.

**Inter-zone and inter-region traffic.** Traffic over internal IPs within the same zone is free. Traffic between zones in the same region, and especially between regions, is billed per GB, and the rate climbs further for traffic that crosses continents. A service spread across zones for availability pays this on every call between replicas.

**Idle load balancers.** A forwarding rule bills hourly even with zero traffic, on top of the per-GB data processing charge once traffic exists. Decommission the service behind it and leave the forwarding rule and backend service in place, and the hourly charge keeps running with nothing to show for it.

**Persistent Disk snapshot sprawl.** Snapshots are incremental after the first and billed for the bytes stored, same shape as the other two clouds. The two ways this gets out of hand here specifically: a Snapshot Schedule with no retention policy keeps every snapshot forever, and a Persistent Disk left behind by a deleted instance keeps billing at full price, since deleting a VM does not automatically delete its disks.

## When It Breaks

### Auth Expired or Invalid

Symptom: `Reauthentication required` or `invalid_grant` on a call that used to work.

Check which credential is actually stale; CLI login and Application Default Credentials expire independently:

```console
$ gcloud auth list
```

Re-run whichever one is stale:

```console
$ gcloud auth application-default login
```

### Permission Denied

Symptom: `PERMISSION_DENIED`, usually naming the missing permission directly.

Check the IAM bindings on the resource itself:

```console
$ gcloud projects get-iam-policy my-project
```

If the binding looks right, remember IAM is inherited down the resource hierarchy, so a Deny-equivalent restriction, or a missing grant, can live at the folder or org level instead of the project you're looking at. Also check **Organization Policy** constraints, which block actions outright regardless of what IAM allows:

```console
$ gcloud resource-manager org-policies list --project=my-project
```

### API Not Enabled

Symptom: `PERMISSION_DENIED` or `API ... has not been used in project ... before or it is disabled`, on a call that has nothing to do with IAM.

Every Google Cloud API has to be explicitly enabled per project before anything can call it, even for the project owner. This is the single most common new-project trap on GCP, and it looks exactly like a permissions error until you read the message closely. Enable the API it names:

```console
$ gcloud services enable compute.googleapis.com
```

Check which APIs are already enabled on a project before assuming the problem is somewhere else:

```console
$ gcloud services list --enabled
```

### Quota Exceeded

Symptom: `RESOURCE_EXHAUSTED`, or a 429 response naming a quota metric.

Check current usage against compute quotas in a region:

```console
$ gcloud compute regions describe us-central1 --format="table(quotas)"
```

Most quota increases are self-service through the Quotas page in the console; there is no single CLI command that covers every quota type across every service.

### GKE Pod Can't Pull an Image

Symptom: a pod sits in `ImagePullBackOff`, and the image is in Artifact Registry, not a public registry.

The usual cause is the node's service account missing the Artifact Registry Reader role on the repository, not a Kubernetes-level secret problem the way it would be on a cluster pulling from a private registry outside the cloud it runs in. Check the binding:

```console
$ gcloud artifacts repositories get-iam-policy my-repo --location=us-central1
```

Grant it if missing:

```console
$ gcloud artifacts repositories add-iam-policy-binding my-repo --location=us-central1 --member="serviceAccount:<node-sa>" --role="roles/artifactregistry.reader"
```

### Checking If It's Not You

The Google Cloud Status Dashboard (public, per-product and per-region) shows broad incidents. **Personalized Service Health**, in the console, narrows that down to incidents actually touching resources in your own project, which is usually the faster path to an answer. If your support tier includes it, open a case through Cloud Customer Care.

## Cheat Sheet

| Task | Command |
| --- | --- |
| Authenticate the CLI | `gcloud auth login` |
| Authenticate client libraries (ADC) | `gcloud auth application-default login` |
| Who am I | `gcloud auth list` |
| Set the active project | `gcloud config set project <project-id>` |
| List regions | `gcloud compute regions list` |
| List instances | `gcloud compute instances list` |
| Tail logs (beta) | `gcloud beta logging tail "resource.type=gce_instance"` |
| Read recent logs (stable) | `gcloud logging read "resource.type=gce_instance" --limit 50` |
| Which billing account | `gcloud billing accounts list` |
| Check IAM bindings | `gcloud projects get-iam-policy <project-id>` |
| Switch configuration | `gcloud config configurations activate <name>` |
| Enable an API | `gcloud services enable <api>.googleapis.com` |

## Sources

- [https://cloud.google.com/products](https://cloud.google.com/products) (Google Cloud product listing, checked 2026-12-09)
- [https://docs.cloud.google.com/source-repositories/docs/release-notes](https://docs.cloud.google.com/source-repositories/docs/release-notes) (Cloud Source Repositories closed to new customers, June 2024)
- [https://cloud.google.com/blog/products/serverless/google-cloud-functions-is-now-cloud-run-functions](https://cloud.google.com/blog/products/serverless/google-cloud-functions-is-now-cloud-run-functions) (Cloud Functions renamed Cloud Run functions)
- [https://docs.cloud.google.com/sdk/gcloud/reference/beta/logging/tail](https://docs.cloud.google.com/sdk/gcloud/reference/beta/logging/tail) (gcloud logging tail, beta status)
- [https://cloud.google.com/blog/products/identity-security/delivering-a-secure-open-sovereign-digital-world](https://cloud.google.com/blog/products/identity-security/delivering-a-secure-open-sovereign-digital-world) (Google Cloud Sovereign Cloud portfolio, Assured Workloads)
- [https://cloud.google.com/iam/docs/overview](https://cloud.google.com/iam/docs/overview) (IAM concepts, resource hierarchy, policy inheritance)
- [https://cloud.google.com/compute/docs/regions-zones](https://cloud.google.com/compute/docs/regions-zones) (regions, zones, and resource scope)
