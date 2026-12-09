---
title: "Azure Field Manual"
description: "Azure terminology in a nutshell: the mental model, every service you actually meet, the CLI, and the bills that surprise you."
sidebar:
  label: "Azure"
  order: 62
---

## About This Manual

This manual is for an engineer who knows one cloud, or none, and just landed on Microsoft Azure. It is not a how-to; it is the vocabulary and the shape of the thing, so you can read a diagram, a Terraform file, or a coworker's sentence and know what they mean.

Checked against Azure's own products page and current documentation on 2026-12-09. Azure renames and retires services on a schedule you can usually see coming years ahead, but it still catches people: Azure Active Directory became Microsoft Entra ID in 2023, Basic Load Balancer was retired on 30 September 2025, and Azure Cache for Redis is in the middle of a multi-year retirement in favor of Azure Managed Redis as of 2026. This manual uses the current names; if a doc, blog post, or coworker says the old one, they mean the same service, or its direct replacement.

## The Mental Model

Azure organizes everything around the **subscription**. A subscription is the billing and quota boundary, the closest Azure equivalent to an AWS account or a GCP project. Inside a subscription, resources live in **resource groups**: logical containers that group resources sharing a lifecycle, created and deleted together. A resource group is not a billing boundary and not a network boundary; it is just "the things that get torn down as a unit," and nearly everything you create asks which resource group it belongs to.

Above subscriptions, **management groups** organize subscriptions the way AWS OUs organize accounts, mainly as an attachment point for policy and access that should apply broadly. All of this sits on top of a **Microsoft Entra ID tenant**: the identity root, tied to a company's domain, shared across every subscription under it. One tenant can hold many subscriptions; one subscription belongs to exactly one tenant.

A typical structure looks like:

- A **Microsoft Entra ID tenant** for the organization, holding every user, group, and service principal.
- **Management groups** for broad groupings (by business unit, or by environment class such as "production" versus "non-production"), used to attach Azure Policy and role assignments that should apply widely.
- One **subscription** per environment per application, or per team, so an environment's blast radius, quota, and bill are all visible on their own.
- **Resource groups** inside each subscription, usually one per application or one per deployment unit, holding everything that application needs.

**Azure RBAC (role-based access control)** binds a security principal (a user, a group, a service principal, or a managed identity) to a role definition, at a scope: management group, subscription, resource group, or an individual resource. Assignments are additive and inherit downward, the same shape as AWS IAM roles and GCP IAM bindings. Azure RBAC itself is allow-only; **Azure Policy** is the separate, parallel system that can block an action (like creating a VM of a disallowed size, or a resource outside an approved region) regardless of what RBAC permits, the same role an AWS SCP or a GCP Organization Policy plays.

Geography has two layers, with a wrinkle the other two clouds don't have. A **region** is a geographic area (`eastus`, `westeurope`). **Availability Zones** exist within many, but not all, regions, and not every service supports them, so "is this region zone-redundant" is a question you actually have to ask per service, not assume.

Regions also come in **paired regions**, two regions Microsoft designates for disaster recovery replication (`eastus` pairs with `westus`, for example), a concept unique to Azure among the three clouds. Some platform-level services (geo-redundant storage, Entra ID) replicate automatically to the paired region; most services don't, and pairing is a planning input for your own disaster recovery design, not something that happens for you.

## Compute

**Virtual Machines**
On-demand virtual machines, sized by VM size (CPU, memory, and optionally GPU). The baseline compute unit; reach for it when you need control over the OS and runtime, or a workload that doesn't fit a managed platform.

**Virtual Machine Scale Sets**
Adds and removes VMs to match load or a schedule, built from a shared configuration so new instances come up configured the same way. The autoscaling layer on top of Virtual Machines.

**Azure Dedicated Host**
A physical server reserved for your VMs only, for licensing that cares about physical cores or compliance that cares about not sharing hardware with other tenants.

**Spot Virtual Machines**
Spare Azure capacity sold at a steep discount, evictable with short notice when Azure needs the capacity back. Reach for it for batch jobs, CI runners, and anything stateless that can tolerate being killed mid-run; never for a database or anything that can't checkpoint.

**Azure Batch**
Runs large parallel or batch workloads across a pool of VMs that Azure provisions and tears down for you, without you standing up a cluster yourself. Reach for it for render farms, Monte Carlo simulations, and similar embarrassingly parallel jobs.

## Containers and Kubernetes

**Azure Kubernetes Service (AKS)**
A managed Kubernetes control plane. You run the node pools; Azure runs etcd and the API server so you don't.

**Azure Container Registry**
Stores and scans container images. Integrates with AKS without extra credential plumbing when both sit in the same subscription.

**Azure Container Apps**
Serverless containers: give it a container image, it runs it, scales it to zero when idle, and bills per request and compute time actually used. Reach for it for HTTP services and background jobs that don't need a full Kubernetes cluster; **Azure Container Instances** is the older, simpler option for just running a container without the scaling and ingress features Container Apps adds.

## Serverless Functions

**Azure Functions**
Runs your code on a trigger (an HTTP request, a queue message, a schedule, a blob upload) and bills per execution and compute time under the Consumption plan, or runs on a dedicated plan if you need to avoid cold starts. Reach for it for event-driven glue code and APIs with spiky, unpredictable traffic.

## Storage

**Azure Blob Storage**
Object storage for unstructured data: files, backups, logs, static sites, datasets. Addressed over HTTP, not a filesystem; access tiers (Hot, Cool, Cold, Archive) trade retrieval speed for price within the same storage account.

**Azure Managed Disks**
Block storage volumes attached to one VM at a time, like a virtual hard disk. Reach for it for a database's data directory or anything that needs a real filesystem with low latency.

**Azure Files**
A managed network file system, reachable over SMB or NFS, mounted by many VMs or containers at once. Reach for it when several instances need to share the same files, on premises or in Azure.

**Azure NetApp Files**
A high-performance managed NFS and SMB file service, built on NetApp hardware, for workloads that outgrow Azure Files' throughput and latency. Reach for it for the same reason you'd reach for a dedicated file appliance on premises: it's what Azure Files isn't built to be.

**Azure Archive storage tier**
The coldest access tier within Blob Storage, for data you rarely read back. Cheapest per GB by a wide margin, with a retrieval delay measured in hours; reach for it for compliance archives and long-term backups, never for anything you might need in a hurry.

## Databases

**Azure SQL Database**
A managed SQL Server-compatible database, serverless or provisioned, with patching, backups, and failover handled for you.

**Azure Cosmos DB**
Managed NoSQL, multi-model (document, key-value, graph, and column-family APIs over one engine), with global distribution and tunable consistency levels built in. Reach for it when an application needs low-latency reads in multiple regions at once, or wants a consistency model other than "fully consistent" or "eventually consistent" as the only two choices.

**Azure Managed Redis**
A fully managed in-memory cache built on Redis Enterprise, sitting in front of a slower database or computed result. This replaces **Azure Cache for Redis**, which is being retired in stages through 2026 and 2028; new deployments should go straight to Azure Managed Redis.

**Azure Synapse Analytics**
A data warehouse for SQL analytics over large volumes, paired with Spark-based big data processing in the same service. Microsoft is steering new analytics workloads toward **Microsoft Fabric**, a broader analytics platform that includes Synapse-style capability alongside Power BI and data engineering tools; expect to meet both names in the wild for a while.

**Azure Database for PostgreSQL / MySQL**
Managed Postgres and MySQL, the same role Azure SQL Database plays for SQL Server but as dedicated services with their own pricing and feature set. Reach for either when the application already speaks that engine's wire protocol and you don't want to run it yourself.

## Networking

**Virtual Network (VNet)**
The private, isolated network your resources live in: subnets, route tables, and the boundary everything else in this section operates inside. Two layers of firewall sit on top: **Network Security Groups** filter traffic by rule at the subnet or network interface level; **Azure Firewall** is a separate managed firewall appliance for more centralized, stateful filtering across a hub network.

**Azure Load Balancer / Application Gateway**
Azure Load Balancer works at Layer 4 (raw TCP/UDP, high throughput); Application Gateway works at Layer 7 (HTTP, host and path routing, and a built-in WAF option). Two separate products for the two jobs AWS and GCP each fold into one load balancing service. Basic Load Balancer was retired on 30 September 2025; every load balancer deployed today is the Standard SKU.

**Azure DNS**
Managed DNS: public and private zones, hosted on Microsoft's global anycast network.

**Azure Front Door**
A global entry point that combines CDN caching, global HTTP load balancing, and a WAF in one product, in front of origins that can span multiple regions.

**Azure ExpressRoute**
A private, dedicated network link from your data center into Azure, bypassing the public internet entirely. Reach for it when a VPN isn't fast or stable enough, or compliance requires it.

**Azure NAT Gateway**
Lets resources in a subnet reach the internet outbound (for updates, API calls) without a public IP on each instance. One-way: nothing from the internet can initiate a connection back in.

**Azure Private Link**
A private path to a service, yours or a vendor's, that never crosses the public internet, without the IP range management a full VNet peering connection requires. Reach for it to reach a specific service privately, not to connect whole networks.

**Azure Virtual WAN**
A managed hub that connects many VNets and on-premises sites (over ExpressRoute or VPN) without a full mesh of peering connections. Reach for it once you have more than a handful of VNets that all need to talk to each other, the same role AWS Transit Gateway plays.

**Azure Bastion**
A managed jump host for RDP and SSH into VMs over the Azure portal, without giving any VM a public IP or opening those ports to the internet. Reach for it instead of a hand-rolled bastion VM for the same job.

## Identity and Secrets

**Microsoft Entra ID**
Who can do what, to which resource, plus the directory of users, groups, and applications behind it. Formerly Azure Active Directory; the rename changed the name only, not the underlying service or its APIs. See The Mental Model above for how it anchors the tenant.

**Azure Key Vault**
Stores encryption keys, certificates, and secrets (credentials, API keys, tokens) in one service, with access controlled through Azure RBAC or the older vault access policy model. Where AWS and GCP split "keys" and "secrets" into two products, Azure Key Vault does both jobs.

**Service Principals**
The identity an application or pipeline authenticates as, backed by a client secret or certificate you create and must rotate yourself. The older, more manual counterpart to a Managed Identity.

**Managed Identities**
An identity automatically tied to an Azure resource (a VM, a Function, an AKS pod via workload identity), used to authenticate to other Azure services without a stored credential anywhere. Reach for it instead of a service principal secret whenever the workload lives in Azure; it is the Azure analog of an AWS IAM role or a GCP service account.

## Observability

**Azure Monitor**
The umbrella for metrics, logs, and alerting across Azure. **Log Analytics** is the query engine and storage for log data within Azure Monitor, queried in Kusto Query Language (KQL); **Application Insights** is the application performance monitoring layer within Azure Monitor, covering requests, dependencies, and distributed tracing for your own application code.

**Network Watcher**
Diagnostic tooling for the network layer specifically: packet capture, connection troubleshooting between two resources, and flow logs for Network Security Groups. Reach for it before Azure Monitor when the question is "why can't these two things talk to each other" rather than "what is this application doing."

## Delivery

**Azure Pipelines**
Automates build, test, and deploy stages, part of Azure DevOps.

**GitHub Actions**
Since Microsoft owns GitHub, a large share of Azure teams run their pipelines here instead of Azure Pipelines, authenticating to Azure over OpenID Connect federation rather than a stored secret. Expect to meet both names in real Azure estates, often in the same organization.

**Azure Resource Manager (ARM) templates / Bicep**
Declarative infrastructure as code, native to Azure. ARM templates are JSON; Bicep is a newer, more readable syntax that compiles down to the same ARM templates underneath. Most teams on a multi-cloud footprint use Terraform instead and treat ARM/Bicep as what the Azure portal generates under the hood.

## Security

**Microsoft Defender for Cloud**
Aggregates vulnerability and threat findings across your subscriptions: misconfigurations, exposed resources, active threats, and a compliance posture score, in one dashboard. The Azure equivalent of AWS Security Hub plus GuardDuty plus Inspector in one product.

**Azure Web Application Firewall**
Filters malicious HTTP traffic (SQL injection, bot patterns, rate limits) in front of Application Gateway or Front Door, using managed rule sets or custom rules you write.

**Azure DDoS Protection**
Absorbs large-scale denial-of-service traffic before it reaches your resources. A basic tier is automatic and free on every subscription; the paid tier adds larger-scale protection, cost protection credits, and a response team.

**Microsoft Sentinel**
A cloud-native SIEM: collects security logs from Azure, other clouds, and on-premises sources, then correlates and hunts across all of it. Reach for it when Defender for Cloud's per-resource findings need to be correlated into incidents across an entire estate, not just Azure.

## Government and Sovereign Clouds

**Azure Government**
A physically and logically isolated instance of Azure, in dedicated US datacenters, with access limited to screened US persons and its own portal and service endpoints. Built for workloads needing FedRAMP High, DoD Impact Level 4/5, CJIS, or similar regimes. Microsoft pairs it with separate GCC High and DoD environments for Microsoft 365 collaboration workloads, which is a second product you'll meet alongside Azure Government rather than the same thing under a different name.

## Rosetta Stone

The same job, three names. Use this when you're reading a diagram or a doc written for someone else's cloud.

| Azure | AWS | GCP | What it does |
| --- | --- | --- | --- |
| Virtual Machines | Amazon EC2 | Compute Engine | On-demand virtual servers, the baseline compute unit |
| Virtual Machine Scale Sets | EC2 Auto Scaling | Managed Instance Groups (MIGs) | Adds and removes instances to match load |
| Azure Dedicated Host | EC2 Dedicated Hosts / Outposts | Bare Metal Solution | Single-tenant hardware for licensing or hardware-level control |
| Azure Batch | AWS Batch | (run on GKE or Compute Engine) | Runs large parallel or batch jobs without managing a cluster |
| Azure Kubernetes Service (AKS) | Amazon EKS | Google Kubernetes Engine (GKE) | A managed Kubernetes control plane |
| Azure Container Registry | Amazon ECR | Artifact Registry | Stores and scans container images |
| Azure Container Apps | AWS Fargate | Cloud Run | Runs a container without you managing the node |
| Azure Functions | AWS Lambda | Cloud Run functions | Runs code on a trigger, billed per invocation |
| Blob Storage | Amazon S3 | Cloud Storage | Object storage for unstructured data over HTTP |
| Azure Managed Disks | Amazon EBS | Persistent Disk | Block storage attached to one VM at a time |
| Azure Files | Amazon EFS | Filestore | A network file system mounted by many instances |
| Azure Archive storage tier | S3 Glacier | Cloud Storage Archive class | Cheapest tier, built for data you rarely read |
| Azure SQL Database | Amazon RDS | Cloud SQL | Managed relational databases, patched and backed up for you |
| Azure Cosmos DB | Amazon DynamoDB | Firestore (+ Bigtable for wide-column) | Managed NoSQL that scales horizontally |
| Azure Managed Redis | Amazon ElastiCache | Memorystore | A managed in-memory cache in front of a slower store |
| Azure Synapse Analytics | Amazon Redshift | BigQuery | A data warehouse for SQL analytics |
| Virtual Network (VNet) | Amazon VPC | VPC | The private network your resources live in |
| Load Balancer / Application Gateway | Elastic Load Balancing (ALB/NLB) | Cloud Load Balancing | Distributes traffic across backends, L4 and L7 |
| Azure DNS | Amazon Route 53 | Cloud DNS | Managed DNS hosting and resolution |
| Azure Front Door | Amazon CloudFront | Cloud CDN | Caches and serves content from edge locations |
| Azure ExpressRoute | AWS Direct Connect | Cloud Interconnect | A private dedicated link from your data center |
| Azure NAT Gateway | NAT Gateway | Cloud NAT | Outbound internet for private subnets, no inbound |
| Microsoft Entra ID + Azure RBAC | AWS IAM | Cloud IAM | Who can do what, to which resource |
| Azure Key Vault (keys) | AWS KMS | Cloud KMS | Manages encryption keys and the hardware behind them |
| Azure Key Vault (secrets) | AWS Secrets Manager | Secret Manager | Stores and rotates credentials and tokens |
| Azure Monitor Logs | Amazon CloudWatch Logs | Cloud Logging | Centralized log storage and search |
| Azure Monitor Metrics | Amazon CloudWatch Metrics | Cloud Monitoring | Time-series metrics and alerting |
| Application Insights | AWS X-Ray | Cloud Trace | Distributed tracing across services |
| Azure Pipelines | AWS CodePipeline | Cloud Build + Cloud Deploy | Automates build, test, and deploy stages |
| ARM templates / Bicep | AWS CloudFormation | Infrastructure Manager / Terraform | Native declarative infrastructure as code |
| Microsoft Defender for Cloud | GuardDuty + Inspector | Security Command Center | Finds threats and vulnerabilities across resources |
| Azure Web Application Firewall | AWS WAF | Cloud Armor | Filters malicious HTTP traffic at the edge |
| Azure DDoS Protection | AWS Shield | Cloud Armor (DDoS protection) | Absorbs large-scale denial-of-service traffic |
| Azure Government | AWS GovCloud (US) | Assured Workloads (Google Cloud Sovereign Cloud) | An isolated environment meeting government compliance regimes |

## The CLI in Brief

Log in interactively, which opens a browser:

```console
$ az login
```

On a headless machine, use the device code flow instead:

```console
$ az login --use-device-code
```

Azure has no profile file the way AWS does. Signing in stores tokens under `~/.azure`, and a sign-in can see every subscription the account has access to within its tenant. Work happens against one **active subscription** at a time; set it explicitly rather than trusting whatever was last active:

```console
$ az account set --subscription "my-subscription-id"
```

Who am I, and which subscription is active:

```console
$ az account show
```

List every region available to you:

```console
$ az account list-locations -o table
```

List running VMs with the fields that matter:

```console
$ az vm list -d -o table
```

Query logs through Azure Monitor's Log Analytics (requires a workspace; this is not a plain tail, it's a KQL query):

```console
$ az monitor log-analytics query --workspace <workspace-id> --analytics-query "AzureActivity | take 50"
```

Cost reporting via the CLI is thinner than the other two clouds. `az consumption usage list` works but is still a preview command:

```console
$ az consumption usage list --start-date 2026-12-01 --end-date 2026-12-09
```

## Billing Gotchas

Two tools catch most of this before the invoice does: **Azure Cost Management** budgets send an alert when spend or forecasted spend crosses a threshold you set, and the Cost Analysis view in the portal breaks spend down by subscription, resource group, or tag so you can see which of the five gotchas below is actually the culprit.

**Egress.** Data leaving Azure to the internet is billed per GB; data coming in is free. Intra-region traffic between resources in the same zone is typically free, which makes the next gotcha the one people miss.

**Azure NAT Gateway hours.** Each NAT Gateway bills hourly, plus a per-GB data processing charge, plus the cost of the static public IP it requires. One NAT Gateway per subnet "to be safe" multiplies all three charges across subnets that may barely use it.

**Inter-availability-zone traffic.** Data transferred between Availability Zones in the same region is billed per GB in both directions. A zone-redundant deployment built specifically for resilience pays this on every call between replicas in different zones, which is the trade-off for the resilience, not a bug.

**Idle load balancers.** Standard Load Balancer and Application Gateway bill hourly, plus data processed, regardless of whether they carry traffic. There is no free Basic tier to fall back to anymore: Basic Load Balancer was retired on 30 September 2025, so every load balancer today is a billed Standard SKU from the moment it exists. Decommission the service behind it and forget to delete the load balancer, and it bills forever.

**Managed Disk snapshot sprawl.** The first snapshot of a disk is billed close to the full disk size; later snapshots are incremental. Snapshots and disks left behind by a deleted VM keep billing at full price, since deleting a VM does not automatically delete its disks or their snapshots.

## When It Breaks

### Auth Expired or Invalid

Symptom: `AADSTS70043` naming an expired token, or `Please run 'az login' to setup account`.

Re-authenticate interactively:

```console
$ az login
```

For a service principal used in CI, confirm the secret or certificate hasn't expired before assuming the pipeline itself is broken; Entra ID app secrets have a fixed expiry date set when they were created, and there's no warning at creation time if it's set too short.

### Permission Denied

Symptom: `AuthorizationFailed`, naming the action and the resource, but not why.

Check what's actually assigned at that resource, and remember to check scopes above it too, since Azure RBAC inherits down from management group to subscription to resource group to resource:

```console
$ az role assignment list --assignee <principal-id> --scope <resource-id> --include-inherited
```

If the role assignment looks right, check **Azure Policy** next; a policy can deny an action outright even when RBAC permits it:

```console
$ az policy state list --resource <resource-id>
```

### Resource Group Locked

Symptom: `ScopeLocked`, on a delete or update that should otherwise work.

Azure Resource Locks (CanNotDelete or ReadOnly) attach to a subscription, resource group, or resource, independently of RBAC, specifically to stop accidental deletes and changes. List what's locked before assuming it's a permissions problem:

```console
$ az lock list --resource-group my-resource-group
```

Remove the lock once you've confirmed it's safe to proceed:

```console
$ az lock delete --name my-lock --resource-group my-resource-group
```

### Resource Provider Not Registered

Symptom: `MissingSubscriptionRegistration`, stating the subscription isn't registered to use a given namespace, on a resource type you've never deployed in this subscription before.

Every Azure resource type belongs to a **resource provider** namespace (`Microsoft.Compute`, `Microsoft.ContainerService`, and so on), and a subscription has to register a namespace before it can create resources of that type. Check what's already registered:

```console
$ az provider list --query "[?registrationState=='Registered']" --output table
```

Register the namespace the error named:

```console
$ az provider register --namespace Microsoft.ContainerService
```

### Quota Exceeded

Symptom: `QuotaExceeded` or `OperationNotAllowed`, naming a core or vCPU family limit in a region.

Check current usage against quota in that region:

```console
$ az vm list-usage --location eastus -o table
```

Request an increase through the Quotas page in the portal, or for some quota types directly:

```console
$ az support tickets create --ticket-name "quota-increase" --severity minimal --description "vCPU quota increase" --problem-classification "<classification-id>" --title "vCPU quota increase"
```

### Checking If It's Not You

The Azure Status page (public, per-service and per-region) shows broad incidents. **Azure Service Health**, in the portal, is personalized: it shows only the services, regions, and resources actually affecting your subscription, which is the faster path to an answer during an outage. Open a support request with `az support tickets create`, or through the portal, if your plan covers it.

## Cheat Sheet

| Task | Command |
| --- | --- |
| Authenticate | `az login` |
| Authenticate headless | `az login --use-device-code` |
| Who am I | `az account show` |
| Set the active subscription | `az account set --subscription <id>` |
| List regions | `az account list-locations -o table` |
| List VMs | `az vm list -d -o table` |
| Query logs (KQL) | `az monitor log-analytics query --workspace <id> --analytics-query "<query>"` |
| This month's usage | `az consumption usage list --start-date <date> --end-date <date>` |
| Check role assignments | `az role assignment list --assignee <id> --include-inherited` |
| Check for a resource lock | `az lock list --resource-group <name>` |
| Check quota in a region | `az vm list-usage --location <region> -o table` |
| Register a resource provider | `az provider register --namespace <namespace>` |
| List resource groups | `az group list -o table` |
| Check a role assignment's scope | `az role assignment list --assignee <id> --include-inherited -o table` |

## Sources

- [https://azure.microsoft.com/en-us/products](https://azure.microsoft.com/en-us/products) (Azure product listing, checked 2026-12-09)
- [https://learn.microsoft.com/entra/fundamentals/new-name](https://learn.microsoft.com/entra/fundamentals/new-name) (Azure Active Directory renamed Microsoft Entra ID)
- [https://azure.microsoft.com/en-us/updates/azure-basic-load-balancer-will-be-retired-on-30-september-2025-upgrade-to-standard-load-balancer/](https://azure.microsoft.com/en-us/updates/azure-basic-load-balancer-will-be-retired-on-30-september-2025-upgrade-to-standard-load-balancer/) (Basic Load Balancer retirement)
- [https://learn.microsoft.com/azure/redis/whats-new](https://learn.microsoft.com/azure/redis/whats-new) (Azure Cache for Redis retirement, Azure Managed Redis)
- [https://learn.microsoft.com/azure/role-based-access-control/overview](https://learn.microsoft.com/azure/role-based-access-control/overview) (Azure RBAC concepts, scope, and inheritance)
- [https://learn.microsoft.com/cli/azure/consumption/usage](https://learn.microsoft.com/cli/azure/consumption/usage) (az consumption usage, preview status)
- [https://learn.microsoft.com/azure/azure-government/documentation-government-overview-wwps](https://learn.microsoft.com/azure/azure-government/documentation-government-overview-wwps) (Azure Government and GCC High)
- [https://learn.microsoft.com/azure/azure-resource-manager/troubleshooting/error-register-resource-provider](https://learn.microsoft.com/azure/azure-resource-manager/troubleshooting/error-register-resource-provider) (resource provider registration errors)
- [https://learn.microsoft.com/azure/reliability/cross-region-replication-azure](https://learn.microsoft.com/azure/reliability/cross-region-replication-azure) (paired regions)
- [https://learn.microsoft.com/azure/availability-zones/az-overview](https://learn.microsoft.com/azure/availability-zones/az-overview) (Availability Zones, per-service and per-region support)
- [https://learn.microsoft.com/azure/governance/management-groups/overview](https://learn.microsoft.com/azure/governance/management-groups/overview) (management groups and the subscription hierarchy)
