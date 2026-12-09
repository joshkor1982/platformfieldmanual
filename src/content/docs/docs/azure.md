---
title: "Azure Field Manual"
description: "Microsoft Azure in plain words: how tenants, subscriptions, resource groups and RBAC fit together, the services you meet every week, the az CLI, the bills that surprise you, and the same service on AWS and Google Cloud."
sidebar:
  label: "Azure"
  order: 46
---

Download the [Azure PDF](/field-manuals/azure.pdf) for offline use, the [EPUB](/field-manuals/epub/azure.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#azure-field-manual).

## About This Manual

This manual is for an engineer who knows one cloud, or none, and has to work on Microsoft Azure today. It teaches the vocabulary and the shape of the platform so you can read an architecture diagram, a Terraform file or a colleague's sentence and know what each name means. It is not a step-by-step build guide for any one service. You need basic networking (subnets, CIDR ranges, NAT and DNS, covered in [the Networking manual](/docs/networking/)) and comfort in a shell.

It was checked against Microsoft Learn documentation, Azure Updates and the Azure products page on 2026-12-09, and the commands match Azure CLI 2.94.1, released 2026-12-07. Azure announces retirements years ahead, and several are in progress: Azure Active Directory became Microsoft Entra ID in 2023, Basic Load Balancer retired on 2025-09-30, Azure Cache for Redis is retiring in favor of Azure Managed Redis, and Microsoft Sentinel leaves the Azure portal for the Microsoft Defender portal by 2027-03-31. This manual uses current names; when a document or colleague uses an old one, it means the same service or its direct replacement.

## What It Is

Azure is Microsoft's public cloud: you rent computing, storage, databases and networking from Microsoft through an API, pay for what you use, and never touch the hardware. Every action, whether a click in the Azure portal, an `az` command or a Terraform apply, becomes an authenticated call to **Azure Resource Manager (ARM)**, the single control-plane API at `management.azure.com` that every service sits behind.

Three ideas carry the rest of this manual. A **subscription** is the container that collects charges and quotas. A **region** is where resources run. **Azure RBAC** (role-based access control) decides which identity may do what, and identities themselves live in **Microsoft Entra ID**. For example, "create a virtual machine" means: in subscription "prod-payments", in resource group `rg-payments`, in region `westeurope`, a user holding the Virtual Machine Contributor role asks Resource Manager for a `Microsoft.Compute/virtualMachines` resource.

If you know AWS or Google Cloud, the subscription plays the role of an AWS account or a Google Cloud project. The [AWS manual](/docs/aws/) and the [Google Cloud manual](/docs/gcp/) cover those platforms, and the service map near the end of this manual lines up all three.

## How Azure Is Organized

Azure has more layers than the other two clouds, and each one answers a different question.

**Tenant.** A **Microsoft Entra ID tenant** is the identity root: one directory of users, groups and applications, usually tied to a company's domain. One tenant can hold many subscriptions; each subscription trusts exactly one tenant.

**Management groups** sit between the tenant and its subscriptions and organize subscriptions the way AWS organizational units organize accounts. They are mainly an attachment point for policy and access that should apply widely.

**Subscriptions** are the billing and quota boundary, and the usual unit of isolation between environments or teams.

**Resource groups** are containers inside a subscription for resources that share a lifecycle and get deployed and deleted together. A resource group is not a billing boundary and not a network boundary. Nearly every create command asks which resource group the new resource belongs to.

A typical structure looks like this:

- One **Microsoft Entra ID tenant** for the organization, holding every user, group, service principal and managed identity.
- **Management groups** for broad groupings (by business unit, or "production" versus "non-production"), carrying the Azure Policy assignments and role assignments that should apply widely.
- One **subscription** per application per environment, or per team, so each environment's blast radius, quota and bill stand on their own.
- **Resource groups** inside each subscription, usually one per application or deployment unit.

**Azure RBAC** assigns a **role** to a **security principal** (a user, a group, a service principal or a managed identity) at a **scope**: a management group, subscription, resource group or single resource. Assignments add up and inherit downward. Role assignments only grant access. To block something no matter what RBAC allows, Azure uses **Azure Policy**, a separate system that can deny a configuration (a disallowed VM size, a region outside the approved list) the same way an AWS service control policy or a Google Cloud organization policy does.

**Resource providers.** Every resource type belongs to a **resource provider** namespace, such as `Microsoft.Compute` for VMs or `Microsoft.ContainerService` for AKS. A subscription must be registered for a provider before it can create that provider's resources. Many register automatically on first use, and the rest produce an error you will meet in When It Breaks.

**Regions and Availability Zones.** A **region** is a geographic area (`eastus`, `westeurope`). Many regions offer **Availability Zones**, physically separate data centers within the region, but not every region has them and not every service supports them. Check zone support per region and per service rather than assuming it.

**Region pairs.** Microsoft pairs some regions with another region in the same geography (East US with West US, North Europe with West Europe). A few services use the pair for geo-replication; geo-redundant storage (GRS), for example, copies data to the paired region. Many newer regions have no pair and rely on Availability Zones instead. A pair is an input to your disaster recovery design, not a failover you get for free.

## Getting Started With the Azure CLI

The Azure CLI, `az`, is how you explore a subscription from a terminal, and the rest of this manual uses it. Install it by following the [official installation guide](https://learn.microsoft.com/cli/azure/install-azure-cli) for your platform, then confirm the version:

```console
$ az version
```

Sign in interactively; the CLI opens a browser:

```console
$ az login
```

On a machine with no browser, sign in with a device code that you enter on another device:

```console
$ az login --use-device-code
```

Azure has no profile file the way AWS does. Signing in stores tokens under `~/.azure`, and one sign-in sees every subscription the account can access in its tenant. Commands run against one **active subscription** at a time, so list them and set the one you mean rather than trusting whatever was last active. List the subscriptions you can see:

```console
$ az account list --output table
```

Set the active subscription:

```console
$ az account set --subscription <subscription-id>
```

Show who you are and which subscription is active:

```console
$ az account show
```

List the regions available to the subscription:

```console
$ az account list-locations --output table
```

List VMs with their power state and IP addresses (`-d` adds those details):

```console
$ az vm list -d --output table
```

Logs in Azure are queried, not tailed: they live in a **Log Analytics workspace** and you ask for them in Kusto Query Language (KQL). The command comes from the `log-analytics` CLI extension, which the CLI offers to install on first use. Run a query against a workspace by its workspace ID (a GUID):

```console
$ az monitor log-analytics query --workspace <workspace-id> --analytics-query "AzureActivity | take 50"
```

Cost reporting through the CLI is thin. `az consumption usage list` works but sits in a command group that is still in preview:

```console
$ az consumption usage list --start-date 2026-12-01 --end-date 2026-12-09
```

## Compute

Compute is where your code runs. Pick the service by how much of the machine you want to manage.

**Azure Virtual Machines**
On-demand virtual machines, sized by VM size (CPU, memory, and optionally GPU). The baseline compute unit; reach for it when you need control of the operating system and runtime, or a workload that does not fit a managed platform.

**Virtual Machine Scale Sets**
Adds and removes VMs to match load or a schedule, built from a shared configuration so new instances come up the same way.

**Azure Spot Virtual Machines**
Spare Azure capacity sold at a steep discount. Azure evicts it with 30 seconds' notice when it needs the capacity back or the price rises above your maximum. The default eviction policy, Deallocate, stops the VM but keeps its disks, which still bill and still count against quota; the Delete policy removes the VM and its disks. Use Spot for batch jobs, CI runners and anything stateless; never for a database or anything that cannot checkpoint.

**Azure Dedicated Host**
A physical server reserved for your VMs, for software licensed by physical core or compliance rules that forbid sharing hardware.

**Azure Batch**
Runs large parallel or batch jobs across a pool of VMs that Azure provisions and removes for you. Use it for rendering, simulations and similar jobs when you do not want to run a scheduler yourself.

## Containers and Kubernetes

Containers package an application with its dependencies; these services store and run them. [The Kubernetes manual](/docs/kubernetes/) covers Kubernetes itself.

**Azure Kubernetes Service (AKS)**
Managed Kubernetes: Azure runs the control plane, and you run node pools of VMs. Pods reach other Azure services as managed identities through **Microsoft Entra Workload ID**.

**Azure Container Registry**
Stores container images and other OCI artifacts. AKS pulls from it with a managed identity, so you manage no registry passwords.

**Azure Container Apps**
Serverless containers: give it an image and it runs it, scales it with traffic (down to zero when idle) and bills for the compute used. Use it for services and jobs that do not need a full Kubernetes cluster. **Azure Container Instances** is the older, simpler way to run a single container or group without scaling or ingress features.

## Serverless Functions

Functions run small pieces of code in response to events, with no server for you to keep running.

**Azure Functions**
Runs your code on a trigger (an HTTP request, a queue message, a schedule, a blob upload). Microsoft now recommends the **Flex Consumption** plan for new serverless apps: pay per use, faster scaling and private networking. The original **Consumption** plan is legacy, and running it on Linux retires on 2028-09-30. The Premium and Dedicated plans keep instances warm when you cannot accept cold starts.

## Storage

Storage comes in three shapes: objects over HTTP, block devices for one machine, and shared file systems. Almost all of it lives in a **storage account**, a named container with its own endpoints, redundancy setting and access keys. [The Object Storage manual](/docs/object_storage/) teaches the object storage model in depth; tools such as `rclone` also speak to Blob Storage.

**Azure Blob Storage**
Object storage for files, backups, logs, static sites and datasets, addressed over HTTP. **Access tiers** (Hot, Cool, Cold, Archive) trade a lower storage price for higher access costs and minimum storage periods, and you can set the tier per blob.

**Archive tier**
The coldest Blob Storage tier, for data you rarely read. An archived blob is offline: you must **rehydrate** it to an online tier before reading it, which takes up to 15 hours at standard priority and can finish in under an hour at high priority for blobs under 10 GB. Blobs should stay in Archive at least 180 days, or an early deletion fee applies.

**Azure Managed Disks**
Block storage volumes for VMs, like virtual disks. Use them for a database's data directory or anything that needs a real file system with low latency.

**Azure Files**
Managed file shares over SMB or NFS that many VMs and containers mount at once, in Azure or on premises.

**Azure NetApp Files**
A high-performance managed NFS and SMB service built on NetApp technology, for workloads that outgrow Azure Files' throughput and latency.

## Databases

Azure runs the engine; you still design the schema and own the data. [The Databases manual](/docs/databases/) covers engine choice and operations, and [the Backup and Recovery manual](/docs/backup_recovery/) covers backup strategy.

**Azure SQL Database**
Managed SQL Server engine as a service, provisioned or serverless, with patching, backups and failover handled for you. **Azure SQL Managed Instance** is the option for near-complete SQL Server compatibility.

**Azure Database for PostgreSQL and Azure Database for MySQL**
Managed PostgreSQL and MySQL (the Flexible Server deployment), the same role Azure SQL Database plays for SQL Server.

**Azure Cosmos DB**
Managed NoSQL with several APIs (NoSQL, MongoDB, Apache Cassandra, Apache Gremlin and Table), global distribution and five tunable consistency levels. Use it when an application needs low-latency reads in several regions at once.

**Azure Managed Redis**
A managed in-memory cache built on Redis Enterprise, placed in front of a slower database. It replaces **Azure Cache for Redis**: new customers could no longer create Basic, Standard or Premium caches from 2026-04-01, existing customers lost that ability on 2026-10-01, and those tiers retire on 2028-09-30 (the Enterprise tiers on 2027-03-31). Start new work on Azure Managed Redis.

**Azure Synapse Analytics and Microsoft Fabric**
Synapse is a data warehouse for SQL analytics paired with Spark-based processing. Microsoft steers new analytics work toward **Microsoft Fabric**, a broader platform that covers warehousing, data engineering and Power BI, so you will meet both names.

## Networking

Every resource with a private IP address lives in a network you define. The concepts (CIDR, routing, NAT) are in [the Networking manual](/docs/networking/); this section gives the Azure names and the places Azure differs.

**Virtual Network (VNet)**
Your private network in one region: subnets, route tables and peering to other VNets. **Network security groups (NSGs)** filter traffic with allow and deny rules at the subnet or network interface. NSGs are stateful, so return traffic for an allowed connection is allowed automatically. **Azure Firewall** is a separate managed firewall for central filtering in a hub network.

**Outbound internet access.** VNets created after 2026-03-31 have **private subnets** by default: a VM in them gets no implicit internet access, and you must add an explicit outbound method such as a NAT gateway, a public IP address or load balancer outbound rules. Older VNets keep the earlier "default outbound access" behavior until you change them.

**Azure NAT Gateway**
Gives resources in a subnet outbound internet access through static public IP addresses, without a public IP on each VM. Nothing on the internet can open a connection back in through it. This is the usual answer to the private-subnet default above.

**Azure Load Balancer and Application Gateway**
Azure Load Balancer works at Layer 4 (TCP and UDP, high throughput). Application Gateway works at Layer 7 (HTTP, host and path routing, optional web application firewall). Basic Load Balancer retired on 2025-09-30; use the Standard SKU.

**Azure Front Door**
A global entry point that combines CDN caching, global HTTP load balancing and a web application firewall, in front of origins in one or many regions. It replaces Azure CDN Standard from Microsoft (classic), which accepts no new resources and retires on 2027-09-30.

**Azure DNS**
Managed DNS: public and private zones on Microsoft's global anycast network.

**Azure ExpressRoute**
A private, dedicated link from your data center into Azure that bypasses the public internet. Use it when a VPN is not fast or stable enough, or compliance requires it.

**Azure Virtual WAN**
A managed hub that connects many VNets and on-premises sites (over ExpressRoute or VPN) without a mesh of peerings. Use it once more than a handful of VNets need to reach each other.

**Azure Private Link**
Private access to one specific service, yours, Microsoft's or a vendor's, through a private endpoint in your VNet, with no traffic on the public internet. Use it to reach a service, not to join whole networks.

**Azure Bastion**
A managed jump host for RDP and SSH into VMs from the portal or the CLI, so no VM needs a public IP address or open management ports.

## Identity and Secrets

The tenant and RBAC are explained in How Azure Is Organized above. These services cover identities for people and workloads, keys and secrets. [The Secrets manual](/docs/secrets/) covers secret handling across tools.

**Microsoft Entra ID**
The directory of users, groups and applications behind every tenant, and the service that signs people and workloads in. It was named Azure Active Directory until 2023; the rename changed the name, not the service.

**Service principals**
The identity an application or pipeline signs in as, backed by a client secret or certificate that you create and must rotate yourself. Secrets have a fixed expiry date chosen at creation time, a common cause of pipelines that fail one morning for no visible reason.

**Managed identities**
An identity that Azure attaches to a resource (a VM, a function, an AKS workload through Workload ID) and manages the credentials for, so no secret is stored anywhere. Use a managed identity instead of a service principal secret whenever the workload runs in Azure.

**Azure Key Vault**
Stores keys, certificates and secrets in one service, with access controlled through Azure RBAC (the recommended model) or the older vault access policies. Where AWS and Google Cloud split keys and secrets into two products, Key Vault does both jobs.

## Observability

These services tell you what your systems are doing and who changed what. [The Observability manual](/docs/observability/) covers the practice, and [the OpenTelemetry manual](/docs/opentelemetry/) covers instrumentation.

**Azure Monitor**
The umbrella for metrics, logs and alerts. **Log Analytics workspaces** store log data that you query in KQL; **Application Insights** is the application performance monitoring layer for requests, dependencies and distributed traces from your own code.

**Activity Log**
Records control-plane operations on your resources (create, update, delete) and who started them, retained free for 90 days. It is the first place to look when you ask "who did this?"; export it to a workspace or storage account to keep it longer.

**Network Watcher**
Network diagnostics: connection troubleshooting between two resources, packet capture and flow logs. NSG flow logs accept no new configurations and retire on 2027-09-30; new setups use virtual network flow logs.

## Delivery

Delivery services build, test and deploy your code. [The Pipelines manual](/docs/pipelines/) covers CI/CD design and [the Terraform manual](/docs/terraform/) covers infrastructure as code.

**Azure Pipelines**
Build, test and deploy pipelines, part of Azure DevOps.

**GitHub Actions**
Microsoft owns GitHub, and many Azure teams run their pipelines there, signing in to Azure through OpenID Connect workload identity federation instead of a stored secret. Expect both names in real estates, often in the same organization.

**ARM templates and Bicep**
Azure's native infrastructure as code. ARM templates are JSON; Bicep is a more readable language that compiles to ARM templates. Teams with a multi-cloud footprint usually use Terraform instead.

## Security

These services find threats and filter hostile traffic. [The Linux Hardening manual](/docs/linux_hardening/) covers the hosts themselves.

**Microsoft Defender for Cloud**
Collects misconfiguration, vulnerability and threat findings across subscriptions, with a secure score and compliance reporting. It covers roughly the ground of AWS Security Hub, GuardDuty and Inspector together.

**Azure Web Application Firewall**
Filters malicious HTTP traffic (SQL injection, bots, rate limits) on Application Gateway or Front Door, using managed rule sets or your own rules.

**Azure DDoS Protection**
Azure's default infrastructure-level DDoS protection covers every Azure service at no charge. The paid tiers, **DDoS Network Protection** (per virtual network) and **DDoS IP Protection** (per public IP address), add tuning to your traffic, attack analytics and alerts; Network Protection also includes the DDoS Rapid Response team and cost protection.

**Microsoft Sentinel**
A cloud SIEM (security information and event management system): it collects security logs from Azure, other clouds and on-premises sources, then correlates and hunts across them. Sentinel now runs in the Microsoft Defender portal; managing it from the Azure portal ends on 2027-03-31.

## Government and Sovereign Clouds

Some public-sector workloads must run with extra controls over where data lives and who can reach the systems that hold it.

**Azure Government**
A separate instance of Azure in physically isolated US data centers (regions US Gov Virginia, US Gov Arizona and US Gov Texas), with access to systems that process customer data limited to screened US persons. Customers must pass an eligibility check. It has its own portal and endpoints; point the CLI at it with `az cloud set --name AzureUSGovernment` before signing in. Service availability differs from global Azure, so check each service. Microsoft 365 has its own separate government environments, which you may meet alongside Azure Government but which are a different product.

## Billing Gotchas

Most surprise bills come from a handful of patterns. Two tools catch them early: **Cost Management budgets** alert when actual or forecast spend crosses a threshold you set, and **Cost analysis** in the portal breaks spend down by subscription, resource group or tag.

**Egress.** Data leaving Azure for the internet is billed per GB, and traffic between regions is billed too; data coming in is free. Traffic between Availability Zones in the same region has been free since 2024, so zone-redundant designs carry no transfer penalty here, unlike on AWS and Google Cloud.

**NAT gateway charges.** Each NAT gateway bills per hour plus per GB processed, and each public IP address it uses bills separately. With private subnets now the default, NAT gateways multiply quickly; one per subnet "to be safe" multiplies all three charges.

**Log Analytics ingestion.** Log Analytics bills per GB ingested into Analytics tables (with 31 days of retention included), plus retention beyond that. Diagnostic settings that send every category from every resource into a workspace are the most common source of an unexpected Azure Monitor bill. Send only the categories you query, and use the cheaper Basic or Auxiliary table plans for high-volume logs you rarely search.

**Idle load balancers.** Standard Load Balancer and Application Gateway bill per hour, plus data processed, whether or not they carry traffic. There is no free Basic tier to fall back to. Delete the service but not the load balancer, and it bills until someone notices.

**Orphaned disks and snapshots.** Unless a VM was created with its disks, network interfaces and public IP addresses set to delete with it, deleting the VM leaves them behind, and orphaned disks keep billing at full price. Snapshots bill for the data they hold. List unattached disks with `az disk list --query "[?diskState=='Unattached']" --output table`.

## The Same Service on Each Cloud

This table maps each Azure service to its closest AWS and Google Cloud counterparts, row for row the same as the tables in the AWS and Google Cloud manuals. Use it when you read a diagram or document written for another cloud. The matches are by job, not by feature: two services in one row can differ a great deal in detail.

| Azure | AWS | Google Cloud | What it does |
| --- | --- | --- | --- |
| Subscription | Account | Project | The basic boundary for billing, quotas and blast radius |
| Management groups | AWS Organizations and organizational units | Organization and folders | Groups those boundaries into a tree for policy and billing |
| Azure Policy | Service control policies (SCPs) | Organization Policy | Guardrails that block actions whatever access is granted |
| Microsoft Entra ID and Azure RBAC | IAM | IAM | Who can do what, to which resource |
| Managed identities | IAM roles for workloads | Service accounts | The identity a workload runs as, with no stored secret |
| Azure Virtual Machines | Amazon EC2 | Compute Engine | On-demand virtual machines |
| Virtual Machine Scale Sets | EC2 Auto Scaling | Managed instance groups (MIGs) | Adds and removes VMs to match load |
| Azure Spot Virtual Machines | EC2 Spot Instances | Spot VMs | Discounted spare capacity that can be reclaimed |
| Azure Dedicated Host | EC2 Dedicated Hosts | Sole-tenant nodes | Physical hosts reserved for your VMs |
| Azure Batch | AWS Batch | Batch | Runs queued batch jobs on VMs it provisions |
| Azure Kubernetes Service (AKS) | Amazon EKS | Google Kubernetes Engine (GKE) | Managed Kubernetes |
| Azure Container Registry | Amazon ECR | Artifact Registry | Stores container images |
| Azure Container Apps | AWS Fargate | Cloud Run | Runs containers without you managing nodes |
| Azure Functions | AWS Lambda | Cloud Run functions | Runs code on a trigger, billed per use |
| Azure Blob Storage | Amazon S3 | Cloud Storage | Object storage over HTTP |
| Azure Managed Disks | Amazon EBS | Persistent Disk and Hyperdisk | Block storage for a VM |
| Azure Files | Amazon EFS | Filestore | Shared network file system |
| Blob Storage Archive tier | S3 Glacier storage classes | Cloud Storage Archive class | Cheapest storage for data you rarely read |
| Azure SQL Database, Azure Database for PostgreSQL and MySQL | Amazon RDS and Aurora | Cloud SQL and AlloyDB | Managed relational databases |
| Azure Cosmos DB | Amazon DynamoDB | Firestore (Bigtable for wide-column) | Managed NoSQL that scales horizontally |
| Azure Managed Redis | Amazon ElastiCache | Memorystore | Managed in-memory cache |
| Azure Synapse Analytics and Microsoft Fabric | Amazon Redshift | BigQuery | Data warehouse for SQL analytics |
| Virtual Network (VNet) | Amazon VPC | VPC network | Your private network |
| Network security groups (NSGs) | Security groups | Firewall rules (Cloud NGFW) | Stateful traffic filtering for instances |
| Azure Load Balancer and Application Gateway | Elastic Load Balancing (ALB, NLB) | Cloud Load Balancing | Spreads traffic across backends at Layer 4 and Layer 7 |
| Azure DNS | Amazon Route 53 | Cloud DNS | Managed DNS |
| Azure Front Door | Amazon CloudFront | Cloud CDN | Content delivery at the edge |
| Azure ExpressRoute | AWS Direct Connect | Cloud Interconnect | Private dedicated link from your data center |
| Azure NAT Gateway | NAT gateway | Cloud NAT | Outbound-only internet access for private resources |
| Azure Virtual WAN | AWS Transit Gateway | Network Connectivity Center | Hub that connects many networks |
| Azure Private Link | AWS PrivateLink | Private Service Connect | Private access to one service |
| Azure Key Vault (keys) | AWS KMS | Cloud KMS | Manages encryption keys |
| Azure Key Vault (secrets) | AWS Secrets Manager | Secret Manager | Stores and versions secrets |
| Azure Monitor Logs (Log Analytics) | Amazon CloudWatch Logs | Cloud Logging | Central log storage and search |
| Azure Monitor Metrics | Amazon CloudWatch metrics and alarms | Cloud Monitoring | Metrics and alerting |
| Application Insights | AWS X-Ray | Cloud Trace | Distributed tracing |
| Activity Log | AWS CloudTrail | Cloud Audit Logs | Audit record of control-plane actions |
| Azure Pipelines | AWS CodePipeline and CodeBuild | Cloud Build and Cloud Deploy | Build, test and deploy pipelines |
| ARM templates and Bicep | AWS CloudFormation | Infrastructure Manager (runs Terraform) | Provider-native infrastructure as code |
| Microsoft Defender for Cloud | GuardDuty, Inspector and Security Hub | Security Command Center | Finds threats, vulnerabilities and misconfigurations |
| Azure Web Application Firewall | AWS WAF | Cloud Armor | Filters malicious HTTP traffic |
| Azure DDoS Protection | AWS Shield | Cloud Armor | Absorbs denial-of-service traffic |
| Azure Government | AWS GovCloud (US) | Assured Workloads | Controlled environment for regulated US public-sector work |

## When It Breaks

Most Azure problems announce themselves with an error code. Find yours below.

### Token Expired or Sign-In Required

Symptom: `Please run 'az login' to setup account`, or an `AADSTS` error such as `AADSTS700082` (the refresh token expired after a long period of inactivity) or `AADSTS70043` (the token failed a Conditional Access sign-in frequency check).

Sign in again:

```console
$ az login
```

For a service principal in CI, check whether its client secret or certificate has passed its expiry date before you debug the pipeline. Entra ID shows the expiry on the app registration's **Certificates & secrets** page.

### Authorization Failed

Symptom: `AuthorizationFailed`, naming the action and the scope but not why.

Confirm the active account and subscription first with `az account show`; a wrong subscription is the most common cause. Then list what is assigned to the principal at that scope, including assignments inherited from above:

```console
$ az role assignment list --assignee <principal-id> --scope <resource-id> --include-inherited --output table
```

If RBAC looks right, the error is probably a policy denial (`RequestDisallowedByPolicy`). List policy compliance for the resource:

```console
$ az policy state list --resource <resource-id>
```

### Resource Is Locked

Symptom: `ScopeLocked` on a delete or update that should otherwise work.

**Resource locks** (`CanNotDelete` or `ReadOnly`) attach to a subscription, resource group or resource, apply to everyone regardless of RBAC, and exist to stop accidental changes. List the locks on a resource group:

```console
$ az lock list --resource-group <resource-group> --output table
```

Warning: removing a lock removes the protection against accidental deletion for everything under its scope. Confirm with the lock's owner first, then delete it:

```console
$ az lock delete --name <lock-name> --resource-group <resource-group>
```

### Subscription Not Registered for a Resource Provider

Symptom: `MissingSubscriptionRegistration`, saying the subscription is not registered to use a namespace, on a resource type you have never deployed in this subscription.

List the providers already registered:

```console
$ az provider list --query "[?registrationState=='Registered'].namespace" --output table
```

Register the namespace the error names; registration takes a few minutes:

```console
$ az provider register --namespace Microsoft.ContainerService
```

### Quota Exceeded

Symptom: `QuotaExceeded` or `OperationNotAllowed`, naming a vCPU family limit in a region.

Check usage against limits in that region:

```console
$ az vm list-usage --location eastus --output table
```

Request a higher limit in the portal's **Quotas** page, or with the `quota` CLI extension, which the CLI offers to install on first use. Use the family name from the usage list (for example `standardDSv3Family`) as the resource name:

```console
$ az quota update --resource-name standardDSv3Family --scope /subscriptions/<subscription-id>/providers/Microsoft.Compute/locations/eastus --limit-object value=<n> --resource-type dedicated
```

### A New VM Cannot Reach the Internet

Symptom: a VM in a recently created VNet cannot download packages or reach public APIs, while VMs in older VNets work.

VNets created after 2026-03-31 use private subnets by default, so the VM has no outbound path. Check the subnet's setting:

```console
$ az network vnet subnet show --resource-group <resource-group> --vnet-name <vnet> --name <subnet> --query defaultOutboundAccess
```

A value of `false` means you need an explicit outbound method. Attach a NAT gateway to the subnet, or give the VM a public IP address or a load balancer outbound rule. Also check the NSG and any route table that sends traffic to a firewall.

### Checking Whether Azure Is Having a Problem

The public Azure status page shows broad incidents by service and region. **Azure Service Health** in the portal is personalized: it shows only the issues and planned maintenance that affect your subscriptions, which is the faster answer during an outage. If your support plan covers it, open a support request in the portal.

## Quick Reference

| Task | Command |
| --- | --- |
| Check the CLI version | `az version` |
| Sign in | `az login` |
| Sign in without a browser | `az login --use-device-code` |
| List subscriptions | `az account list --output table` |
| Set the active subscription | `az account set --subscription <subscription-id>` |
| Who am I | `az account show` |
| List regions | `az account list-locations --output table` |
| List VMs | `az vm list -d --output table` |
| List resource groups | `az group list --output table` |
| Query logs (KQL) | `az monitor log-analytics query --workspace <workspace-id> --analytics-query "<query>"` |
| Usage for a period (preview) | `az consumption usage list --start-date <date> --end-date <date>` |
| Check role assignments | `az role assignment list --assignee <principal-id> --include-inherited --output table` |
| Check policy compliance | `az policy state list --resource <resource-id>` |
| List locks | `az lock list --resource-group <resource-group>` |
| Register a resource provider | `az provider register --namespace <namespace>` |
| Check vCPU quota in a region | `az vm list-usage --location <region> --output table` |
| List unattached disks | `az disk list --query "[?diskState=='Unattached']" --output table` |
| Use Azure Government | `az cloud set --name AzureUSGovernment` |

## Sources

- [Azure products](https://azure.microsoft.com/en-us/products): current service names, checked 2026-12-09.
- [Azure CLI releases](https://github.com/Azure/azure-cli/releases): Azure CLI 2.94.1.
- [Azure CLI reference](https://learn.microsoft.com/cli/azure/reference-index): every command and flag in this manual, including the preview `consumption` group.
- [New name for Azure Active Directory](https://learn.microsoft.com/entra/fundamentals/new-name): the rename to Microsoft Entra ID.
- [Azure RBAC overview](https://learn.microsoft.com/azure/role-based-access-control/overview): roles, scopes and inheritance.
- [Management groups](https://learn.microsoft.com/azure/governance/management-groups/overview): the subscription hierarchy.
- [Region pairs and nonpaired regions](https://learn.microsoft.com/azure/reliability/regions-paired): which regions pair and what pairing does.
- [Resource provider registration errors](https://learn.microsoft.com/azure/azure-resource-manager/troubleshooting/error-register-resource-provider): `MissingSubscriptionRegistration`.
- [Azure Spot Virtual Machines](https://learn.microsoft.com/azure/virtual-machines/spot-vms): 30-second eviction notice and eviction policies.
- [Default outbound access](https://learn.microsoft.com/azure/virtual-network/ip-services/default-outbound-access): private subnets by default for new VNets after 2026-03-31.
- [Network security groups](https://learn.microsoft.com/azure/virtual-network/network-security-groups-overview): stateful rules and the NSG flow log retirement.
- [Basic Load Balancer retirement](https://azure.microsoft.com/en-us/updates/azure-basic-load-balancer-will-be-retired-on-30-september-2025-upgrade-to-standard-load-balancer/): retired 2025-09-30.
- [Azure CDN (classic) retirement FAQ](https://learn.microsoft.com/azure/cdn/classic-cdn-retirement-faq): retirement on 2027-09-30 and migration to Front Door.
- [Azure Cache for Redis retirement FAQ](https://learn.microsoft.com/azure/azure-cache-for-redis/retirement-faq): creation and retirement dates.
- [Azure Functions Consumption plan](https://learn.microsoft.com/azure/azure-functions/consumption-plan): legacy status and the Linux retirement date.
- [Archive rehydration](https://learn.microsoft.com/azure/storage/blobs/archive-rehydrate-overview): rehydration times and the 180-day minimum.
- [Azure DDoS Protection overview](https://learn.microsoft.com/azure/ddos-protection/ddos-protection-overview): tiers and features.
- [Activity Log](https://learn.microsoft.com/azure/azure-monitor/platform/activity-log): what it records and the 90-day retention.
- [Azure Monitor Logs cost](https://learn.microsoft.com/azure/azure-monitor/logs/cost-logs): per-GB ingestion and 31 days of included retention.
- [Update on inter-availability zone data transfer pricing](https://azure.microsoft.com/updates/update-on-interavailability-zone-data-transfer-pricing): no charge across Availability Zones.
- [Sentinel transition to the Defender portal](https://techcommunity.microsoft.com/t5/microsoft-sentinel-blog/update-new-timeline-for-transitioning-sentinel-experience-to/ba-p/4490464): the 2027-03-31 date.
- [Azure Government overview](https://learn.microsoft.com/azure/azure-government/documentation-government-welcome): isolation, screening and regions.
- [Microsoft Entra error codes](https://learn.microsoft.com/entra/identity-platform/reference-error-codes): `AADSTS700082` and `AADSTS70043`.
