---
title: "Azure Field Manual"
description: "Microsoft Azure in plain words: how tenants, subscriptions, resource groups and RBAC fit together, the services you meet every week, the az CLI, the bills that surprise you, and the same service on AWS and Google Cloud."
sidebar:
  label: "Azure"
  order: 86
---

Download the [Azure PDF](/field-manuals/azure.pdf) for offline use, the [EPUB](/field-manuals/epub/azure.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#azure-field-manual).

## About This Manual

This manual is for an engineer who knows one cloud, or none, and has to work on Microsoft Azure today. It teaches the vocabulary and the shape of the platform so you can read an architecture diagram, a Terraform file or a colleague's sentence and know what each name means. It is not a step-by-step build guide for any one service. You need basic networking (subnets, CIDR ranges, NAT and DNS, covered in [the Networking manual](/docs/networking/)) and comfort in a shell. To sign in and pick the right subscription, start at [Getting Started With the Azure CLI](#getting-started-with-the-azure-cli). For an error message, go to [Failure Modes and Fixes](#failure-modes-and-fixes). To translate a name from AWS or Google Cloud, go to [The Same Service on Each Cloud](#the-same-service-on-each-cloud).

It was checked against Microsoft Learn documentation, Azure Updates and the Azure products page on 2026-12-09, and the commands match Azure CLI 2.94.1, released 2026-12-07. Azure announces retirements years ahead, and several are in progress: Azure Active Directory became Microsoft Entra ID in 2023, Basic Load Balancer retired on 2025-09-30, Azure Cache for Redis is retiring in favor of Azure Managed Redis, and Microsoft Sentinel leaves the Azure portal for the Microsoft Defender portal by 2027-03-31. This manual uses current names. When a document or colleague uses an old name, it means the same service or its direct replacement.

## Purpose and Scope

Azure is Microsoft's public cloud: you rent computing, storage, databases and networking from Microsoft through an API, pay for what you use, and never touch the hardware. Every resource-management action becomes an authenticated call to **Azure Resource Manager (ARM)**, the control-plane API (the API that creates, changes and deletes resources) at `management.azure.com`. A click in the Azure portal, an `az` command and a Terraform apply that creates a resource all end up as the same kind of call. Data operations, such as reading a blob or querying a database, go to the service's own data-plane endpoint instead and pass that service's authorization checks.

Three ideas carry the rest of this manual. A **subscription** is the container that collects charges and quotas. A **region** is where resources run. **Azure RBAC** (role-based access control) decides which identity may do what, and the identities themselves live in **Microsoft Entra ID**, Microsoft's directory service. For example, "create a virtual machine" means: in subscription "prod-payments", in resource group `rg-payments` (a folder for related resources, explained in the next section), in region `westeurope`, a user holding the Virtual Machine Contributor role asks Resource Manager for a `Microsoft.Compute/virtualMachines` resource. The figure follows that request through Resource Manager.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/azure-light.svg" alt="One request to create a virtual machine on Azure. 1: the portal, the az CLI or Terraform signs in to Microsoft Entra ID and gets a token. 2: it sends the request with that token to Azure Resource Manager at management.azure.com. 3: Resource Manager checks Azure RBAC for a role that allows the action at this scope or a scope above it. 4: it checks Azure Policy and resource locks, which can deny the request whatever the role. 5: it passes the request to the Microsoft.Compute resource provider. 6: the provider creates the VM in its resource group, subscription and region. A missing role, a policy denial or a lock refuses the request with an error that names the cause." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/azure-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Every resource-management request, from any tool, passes the same checks in Resource Manager before a resource provider builds anything. A role grants the action, but a policy denial or a lock still refuses it.</figcaption>
</figure>

If you know AWS or Google Cloud, the subscription plays the role of an AWS account or a Google Cloud project. The [AWS manual](/docs/aws/) and the [Google Cloud manual](/docs/gcp/) cover those platforms, and the service map near the end of this manual lines up all three.

## Azure Resource Hierarchy and Governance

Azure has more layers than the other two clouds. Each layer answers a different question: who are you, which rules apply, who pays, and which resources belong together.

**Tenant.** A **Microsoft Entra ID tenant** is the identity root: one directory of users, groups and applications, usually tied to a company's domain. One tenant can hold many subscriptions. Each subscription trusts exactly one tenant.

**Management groups** sit between the tenant and its subscriptions. They organize subscriptions the way AWS organizational units organize accounts. Their main job is to be a place to attach policy and access that should apply to many subscriptions at once.

**Subscriptions** are the billing and quota boundary, and the usual unit of isolation between environments or teams.

**Resource groups** are containers inside a subscription for resources that share a lifecycle: you deploy them together and delete them together. A resource group is not a billing boundary and not a network boundary. Nearly every create command asks which resource group the new resource belongs to.

A typical structure looks like this:

- One **Microsoft Entra ID tenant** for the organization, holding every user, group, service principal and managed identity. Service principals and managed identities are the identities that applications sign in as; [Identity and Secrets](#identity-and-secrets) explains them.
- **Management groups** for broad groupings (by business unit, or "production" versus "non-production"), carrying the Azure Policy assignments and role assignments that should apply widely.
- One **subscription** per application per environment, or per team. Each environment then has its own quota, its own bill and its own blast radius (how much a mistake or a breach can damage).
- **Resource groups** inside each subscription, usually one per application or deployment unit.

**Azure RBAC** assigns a **role** to a **security principal** (a user, a group, a service principal or a managed identity) at a **scope**: a management group, subscription, resource group or single resource. Assignments add up and inherit downward. For example, Reader on a subscription lets a user read every resource group in it. Role assignments only grant access. To block something no matter what RBAC allows, Azure uses **Azure Policy**, a separate system that can deny a configuration (a disallowed VM size, a region outside the approved list). It does the same job as an AWS service control policy or a Google Cloud organization policy.

**Resource locks** are a third control. A lock on a subscription, resource group or resource applies to everyone, whatever their role. `CanNotDelete` blocks deletion but allows changes. `ReadOnly` blocks changes as well. Locks cover only control-plane operations: a lock on a storage account stops someone deleting the account, not deleting the blobs inside it. Teams put locks on shared networking and production resources to prevent accidents, and protect the data itself with the service's own authorization and data-protection features (such as soft delete and versioning).

**Resource providers.** Every resource type belongs to a **resource provider** namespace, such as `Microsoft.Compute` for VMs or `Microsoft.ContainerService` for AKS. A subscription must be registered for a provider before it can create that provider's resources. Many providers register automatically on first use. The rest produce an error that [Failure Modes and Fixes](#subscription-not-registered-for-a-resource-provider) covers.

**Resource IDs.** Every resource has a **resource ID**, a path that names its subscription, resource group, provider, type and name:

```text
/subscriptions/<subscription-id>/resourceGroups/<resource-group>/providers/Microsoft.Compute/virtualMachines/<vm-name>
```

Commands that take `--scope`, `--resource` or `--ids` expect this string. Most `show` commands print it with `--query id`. Print the resource ID of a VM:

```console
$ az vm show --resource-group <resource-group> --name <vm-name> --query id --output tsv
```

**Tags.** Most resources, resource groups and subscriptions accept **tags**, name-value pairs such as `Environment=Production`, up to 50 per resource. Cost reports and automation scripts can sort and filter resources by tag. Resources do not inherit tags from their resource group or subscription. If you want that, assign an Azure Policy that copies them. Tags are stored as plain text, so never put a secret in one.

**Regions and Availability Zones.** A **region** is a geographic area (`eastus`, `westeurope`). Many regions offer **Availability Zones**: separate groups of one or more data centers within the region, each with independent power, cooling and networking. Not every region has them, and not every service supports them. Check zone support per region and per service rather than assuming it.

**Region pairs.** Microsoft pairs some regions with another region in the same geography (East US with West US, North Europe with West Europe). A few services use the pair for geo-replication. Geo-redundant storage (GRS), for example, copies data to the paired region. Many newer regions have no pair and rely on Availability Zones instead. A pair is an input to your disaster recovery design. It does not give you automatic failover.

## Getting Started With the Azure CLI

The Azure CLI, `az`, is how you explore a subscription from a terminal, and the rest of this manual uses it. [The Azure CLI manual](/docs/azure_cli/) covers the tool in depth: pinning, sign-in for pipelines, output, scripting and its errors. Install it by following the [official installation guide](https://learn.microsoft.com/cli/azure/install-azure-cli) for your platform, then confirm the version:

```console
$ az version
```

Sign in interactively. The CLI opens a browser:

```console
$ az login
```

On a machine with no browser, sign in with a device code that you enter on another device:

```console
$ az login --use-device-code
```

On an Azure VM or other resource that has a managed identity, sign in as that identity. No secret is involved:

```console
$ az login --identity
```

In a pipeline that runs outside Azure, prefer **workload identity federation**: the service principal trusts short-lived tokens from the pipeline platform, so no secret exists to leak or expire. [Identity and Secrets](#identity-and-secrets) explains it, and [Delivery](#delivery) shows where pipelines use it.

As a fallback for an integration that cannot use federation, sign in as a service principal with its application (client) ID, a client secret and the tenant ID. The secret expires and needs rotation, and it must stay in the pipeline's protected secret store. Read it from that store into a variable rather than typing it, so it does not land in shell history:

```console
$ az login --service-principal --username <app-id> --password "$AZURE_CLIENT_SECRET" --tenant <tenant-id>
```

Azure has no profile file the way AWS does. Signing in stores tokens under `~/.azure`, and one sign-in sees every subscription the account can access, in every tenant it belongs to. Commands run against one **active subscription** at a time. Before you change anything, set the subscription you mean; do not trust whichever one was active last. List the subscriptions you can see:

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

The CLI prints JSON by default. Two options shape that output in every command. `--output table` prints a readable table, and `--output tsv` prints bare values for scripts. `--query` takes a JMESPath expression (a small query language for JSON) that keeps only the fields you ask for, so `--query id` returns only the resource ID.

List the regions available to the subscription:

```console
$ az account list-locations --output table
```

List the resource groups in the active subscription:

```console
$ az group list --output table
```

List VMs with their power state and IP addresses (`-d` adds those details):

```console
$ az vm list -d --output table
```

Logs collected in a **Log Analytics workspace** are queried in Kusto Query Language (KQL). Some services also expose live log streams, such as `az webapp log tail` for App Service. The command comes from the `log-analytics` CLI extension, which the CLI offers to install on first use. Run a query against a workspace by its workspace ID (a GUID, a 36-character globally unique identifier). This example reads the `AzureActivity` table, which has data only if the Activity Log is exported to that workspace:

```console
$ az monitor log-analytics query --workspace <workspace-id> --analytics-query "AzureActivity | take 50"
```

Cost reporting through the CLI is limited. `az consumption usage list` works, but its command group is still in preview. The portal's Cost analysis, described in [Charges That Surprise You](#charges-that-surprise-you), is the better tool. List usage for a date range:

```console
$ az consumption usage list --start-date 2026-12-01 --end-date 2026-12-09
```

## Compute

Compute is where your code runs. Pick the service by how much of the machine you want to manage.

**Azure Virtual Machines**
On-demand virtual machines, sized by VM size (CPU, memory, and optionally GPU). The VM is the basic compute unit. Use it when you need control of the operating system and runtime, or for a workload that does not fit a managed platform. A VM that you stop from inside its operating system still bills for compute; [Charges That Surprise You](#charges-that-surprise-you) explains how to stop the charge.

**Virtual Machine Scale Sets**
Adds and removes VMs to match load or a schedule. Every instance is built from one shared configuration, so new instances come up the same way.

**Azure Spot Virtual Machines**
Spare Azure capacity sold at a large discount. Azure can evict a Spot VM when it needs the capacity back or the price rises above your maximum. If you opt in to Scheduled Events, the VM gets a best-effort warning up to 30 seconds before eviction; design recovery so it does not depend on receiving that warning. The default eviction policy, Deallocate, stops the VM but keeps its disks, which still bill and still count against quota. The Delete policy removes the VM and its disks. Use Spot for batch jobs, CI (continuous integration) runners and anything stateless. Never use it for a database or for any job that cannot save its progress and resume.

**Azure Dedicated Host**
A physical server reserved for your VMs. Use it for software licensed by physical core, or when compliance rules forbid sharing hardware with other customers.

**Azure Batch**
Runs large parallel or batch jobs across a pool of VMs that Azure provisions and removes for you. Use it for rendering, simulations and similar jobs when you do not want to run a scheduler yourself.

## Containers and Kubernetes

Containers package an application with its dependencies. These services store and run them. [The Kubernetes manual](/docs/kubernetes/) covers Kubernetes itself.

**Azure Kubernetes Service (AKS)**
Managed Kubernetes: Azure runs the control plane, and you run node pools of VMs. Pods reach other Azure services as managed identities through **Microsoft Entra Workload ID**, which maps a Kubernetes service account to a managed identity so the pod needs no stored secret.

**Azure Container Registry**
Stores container images and other OCI (Open Container Initiative) artifacts, such as Helm charts ([the Helm manual](/docs/helm/) covers charts). AKS pulls from it with a managed identity that holds a pull role (`AcrPull` in the standard permission mode), so you manage no registry passwords.

**Azure Container Apps**
Serverless containers: you give it an image, and it runs the container, scales it with traffic (down to zero when idle) and bills for the compute used. Use it for services and jobs that do not need a full Kubernetes cluster. **Azure Container Instances** is the older way to run a single container or a small group, without scaling or ingress features.

## Serverless Functions

Functions run small pieces of code in response to events, with no server for you to keep running.

**Azure Functions**
Runs your code on a trigger (an HTTP request, a queue message, a schedule, a blob upload). Microsoft now recommends the **Flex Consumption** plan for new serverless apps: pay per use, faster scaling and private networking. The original **Consumption** plan is legacy, and running it on Linux retires on 2028-09-30. The Premium and Dedicated plans keep instances running when you cannot accept cold starts (the delay while a new instance starts to serve the first request).

## Storage

Storage comes in three shapes: objects over HTTP, block devices for one machine, and shared file systems. Almost all of it lives in a **storage account**, a named container with its own endpoints, redundancy setting and access keys. A storage account name becomes part of a public DNS name, such as `<account>.blob.core.windows.net`, so it must be unique across all of Azure: 3 to 24 lowercase letters and numbers. [The Object Storage manual](/docs/object_storage/) teaches the object storage model in depth. Tools such as `rclone` also work with Blob Storage.

**Redundancy.** Every storage account keeps several copies of your data. The redundancy setting decides where those copies live:

| Setting | Where the copies live | What it survives |
| --- | --- | --- |
| LRS (locally redundant storage) | One data center in the primary region | A failed drive, server or rack |
| ZRS (zone-redundant storage) | Three or more Availability Zones in the primary region | The loss of one Availability Zone |
| GRS (geo-redundant storage) | LRS in the primary region, plus an asynchronous copy in the paired region | The loss of the primary region, after a failover |
| GZRS (geo-zone-redundant storage) | ZRS in the primary region, plus an asynchronous copy in the paired region | The loss of one Availability Zone, or of the primary region after a failover |

The secondary copy in GRS and GZRS is asynchronous, so a regional failure can lose the most recent writes. The `RA-` variants (RA-GRS, RA-GZRS) also let you read from the secondary region. Redundancy is not a backup: an unwanted delete or overwrite propagates to the replicas too. Use versioning, soft delete, immutability or independent backups, according to how far back you need to recover.

**Azure Blob Storage**
Object storage for files, backups, logs, static sites and datasets, addressed over HTTP. **Access tiers** (Hot, Cool, Cold, Archive) trade a lower storage price for higher access costs and minimum storage periods. You can set the tier per blob.

**Archive tier**
The coldest Blob Storage tier, for data you rarely read. An archived blob is offline: you must **rehydrate** it to an online tier before reading it. Rehydration takes up to 15 hours at standard priority, and can finish in under an hour at high priority for blobs under 10 GB. Blobs should stay in Archive at least 180 days, or an early deletion fee applies.

**Azure Managed Disks**
Block storage volumes for VMs, like virtual disks. Use them for a database's data directory or anything that needs a real file system with low latency.

**Azure Files**
Managed file shares over SMB (the Windows file-sharing protocol) or NFS (the Unix and Linux one) that many VMs and containers mount at once, in Azure or on premises.

**Azure NetApp Files**
A high-performance managed NFS and SMB service built on NetApp technology, for workloads that need more throughput or lower latency than Azure Files gives.

## Databases

Azure runs the database engine. You still design the schema and own the data. [The Databases manual](/docs/databases/) covers engine choice and operations, and [the Backup and Recovery manual](/docs/backup_recovery/) covers backup strategy.

**Azure SQL Database**
The SQL Server engine as a managed service, provisioned or serverless. Azure handles patching, backups and failover. **Azure SQL Managed Instance** is the option when you need near-complete SQL Server compatibility.

**Azure Database for PostgreSQL and Azure Database for MySQL**
Managed PostgreSQL and MySQL (the Flexible Server deployment), the same role Azure SQL Database plays for SQL Server.

**Azure Cosmos DB**
Managed NoSQL with several APIs (NoSQL, MongoDB, Apache Cassandra, Apache Gremlin and Table), global distribution and five consistency levels that you choose between. Use it when an application needs low-latency reads in several regions at once.

**Azure Managed Redis**
A managed in-memory cache built on Redis Enterprise, placed in front of a slower database. It replaces **Azure Cache for Redis**. New customers could no longer create Basic, Standard or Premium caches from 2026-04-01, and existing customers lost that ability on 2026-10-01. Those tiers retire on 2028-09-30, and the Enterprise tiers retire on 2027-03-31. Start new work on Azure Managed Redis.

**Azure Synapse Analytics and Microsoft Fabric**
Synapse is a data warehouse for SQL analytics paired with Spark-based processing. Microsoft steers new analytics work toward **Microsoft Fabric**, a broader platform that covers warehousing, data engineering and Power BI, so you will meet both names.

## Networking

Every resource with a private IP address lives in a network you define. The concepts (CIDR, routing, NAT) are in [the Networking manual](/docs/networking/). This section gives the Azure names and the places Azure differs.

**Virtual Network (VNet)**
Your private network in one region: subnets, route tables and peering (a direct private connection) to other VNets. **Network security groups (NSGs)** filter traffic with allow and deny rules at the subnet or network interface. NSGs are stateful, so return traffic for an allowed connection is allowed automatically. **Azure Firewall** is a separate managed firewall for central filtering. It usually sits in a hub network, a central VNet that the other VNets (the spokes) send their traffic through.

**Outbound internet access.** The portal, and the network API version released after 2026-03-31, create new VNets with **private subnets** by default. A VM in a private subnet gets no implicit internet access. You must add an explicit outbound method, such as a NAT gateway, a public IP address or load balancer outbound rules. Existing VNets, and templates or tools that pin an earlier API version, keep the earlier "default outbound access" behavior. Check a subnet's `defaultOutboundAccess` setting and its configured outbound path rather than inferring them from the VNet's creation date.

**Azure NAT Gateway**
Gives resources in a subnet outbound internet access through static public IP addresses, without a public IP on each VM. Nothing on the internet can open a connection back in through it. This is the usual answer to the private-subnet default above.

**Azure Load Balancer and Application Gateway**
Azure Load Balancer works at Layer 4 (TCP and UDP, high throughput). Application Gateway works at Layer 7 (HTTP, host and path routing, optional web application firewall). Basic Load Balancer retired on 2025-09-30. Use the Standard SKU (stock keeping unit, Azure's word for a product tier).

**Azure Front Door**
A global entry point that combines CDN (content delivery network) caching, global HTTP load balancing and a web application firewall, in front of origins in one or many regions. It replaces Azure CDN Standard from Microsoft (classic), which accepts no new resources and retires on 2027-09-30.

**Azure DNS**
Managed DNS: public and private zones, served from Microsoft's global anycast network (the same addresses answer from many locations, so a query goes to the nearest one).

**Azure ExpressRoute**
A private, dedicated link from your data center into Azure that does not cross the public internet. Use it when a VPN is not fast or stable enough, or when compliance requires it.

**Azure Virtual WAN**
A managed hub that connects many VNets and on-premises sites (over ExpressRoute or VPN) without a peering between every pair. Use it once more than a few VNets need to reach each other.

**Azure Private Link**
Private access to one specific service (yours, Microsoft's or a vendor's) through a private endpoint in your VNet, with no traffic on the public internet. Use it to reach a service, not to join whole networks.

**Azure Bastion**
A managed jump host (a server you connect through to reach private machines) for RDP and SSH into VMs from the portal or the CLI, so no VM needs a public IP address or open management ports.

## Identity and Secrets

[Azure Resource Hierarchy and Governance](#azure-resource-hierarchy-and-governance) explains the tenant and RBAC. The services here cover identities for people and workloads, keys and secrets. [The Secrets manual](/docs/secrets/) covers secret handling across tools.

**Microsoft Entra ID**
The directory of users, groups and applications behind every tenant, and the service that signs people and workloads in. It was named Azure Active Directory until 2023. The rename changed the name, not the service.

**Service principals**
The identity an application or pipeline signs in as. You create an **app registration** (the application's definition in Entra ID), and the service principal is that application's identity in your tenant, the one you assign roles to. It signs in with a client secret or certificate that you create and must rotate yourself. Each secret has a fixed expiry date chosen at creation time. An expired secret is a common reason a pipeline that worked yesterday fails today with no code change. **Workload identity federation** removes the secret: the service principal trusts tokens from an outside identity provider, such as GitHub Actions, through OpenID Connect (OIDC).

**Managed identities**
An identity that Azure attaches to a resource (a VM, a function, an AKS workload through Workload ID) and manages the credentials for, so no secret is stored anywhere. Use a managed identity instead of a service principal secret whenever the workload runs in Azure.

**Azure Key Vault**
Stores keys, certificates and secrets in one service. Where AWS and Google Cloud split keys and secrets into two products, Key Vault does both jobs. Key Vault has two layers of access. The **control plane** manages the vault itself (create, delete, network rules). The **data plane** reads and writes the secrets, keys and certificates inside it. Roles such as Owner, Contributor and Key Vault Contributor cover only the control plane. To read a secret, a principal needs a data-plane role such as **Key Vault Secrets User**. Data-plane access is controlled through Azure RBAC (the recommended model, and the default for vaults created with API version 2026-02-01 or later) or the older vault access policies (permission lists stored on the vault itself).

## Observability

These services tell you what your systems are doing and who changed what. [The Observability manual](/docs/observability/) covers the practice, and [the OpenTelemetry manual](/docs/opentelemetry/) covers instrumentation.

**Azure Monitor**
The name for Azure's metrics, logs and alerts. **Log Analytics workspaces** store log data that you query in KQL. **Application Insights** is the application performance monitoring layer for requests, dependencies and distributed traces from your own code. **Diagnostic settings** on each resource choose which of its logs and metrics go to a workspace, a storage account or an event hub. A resource sends no resource logs anywhere until you create one.

**Activity Log**
Records control-plane operations on your resources (create, update, delete) and who started them, retained free for 90 days. It is the first place to look when you ask "who did this?". Export it to a workspace or storage account to keep it longer.

**Network Watcher**
Network diagnostics: connection troubleshooting between two resources, packet capture and flow logs. NSG flow logs accept no new configurations and retire on 2027-09-30. New setups use virtual network flow logs.

## Delivery

Delivery services build, test and deploy your code. [The Pipelines manual](/docs/pipelines/) covers CI/CD (continuous integration and continuous delivery) design and [the Terraform manual](/docs/terraform/) covers infrastructure as code.

**Azure Pipelines**
Build, test and deploy pipelines, part of Azure DevOps.

**GitHub Actions**
Microsoft owns GitHub, and many Azure teams run their pipelines there. They sign in to Azure through workload identity federation (described in [Identity and Secrets](#identity-and-secrets)) instead of a stored secret. Expect to meet both Azure Pipelines and GitHub Actions, often in the same organization.

**ARM templates and Bicep**
Azure's native infrastructure as code. ARM templates are JSON. Bicep is a more readable language that compiles to ARM templates. Teams that work across several clouds usually use Terraform instead.

## Security

These services find threats and filter hostile traffic. [The Linux Hardening manual](/docs/linux_hardening/) covers the hosts themselves.

**Microsoft Defender for Cloud**
Collects misconfiguration, vulnerability and threat findings across subscriptions, with a secure score and compliance reporting. It does about the same jobs as AWS Security Hub, GuardDuty and Inspector together.

**Azure Web Application Firewall**
Filters malicious HTTP traffic (SQL injection, bots, rate limits) on Application Gateway or Front Door, using managed rule sets or your own rules.

**Azure DDoS Protection**
Azure's default infrastructure-level DDoS (distributed denial-of-service) protection covers every Azure service at no charge. The paid tiers, **DDoS Network Protection** (per virtual network) and **DDoS IP Protection** (per public IP address), tune the protection to your own traffic and add attack analytics and alerts. Network Protection also includes the DDoS Rapid Response team and cost protection.

**Microsoft Sentinel**
A cloud SIEM (security information and event management system): it collects security logs from Azure, other clouds and on-premises sources, then correlates and searches across them. Sentinel now runs in the Microsoft Defender portal. Managing it from the Azure portal ends on 2027-03-31.

## Government and Sovereign Clouds

Some public-sector workloads must run with extra controls over where data lives and who can reach the systems that hold it.

**Azure Government**
A separate instance of Azure in physically isolated US data centers (regions US Gov Virginia, US Gov Arizona and US Gov Texas). Access to systems that process customer data is limited to screened US persons, and customers must pass an eligibility check. It has its own portal and endpoints. Point the CLI at it with `az cloud set --name AzureUSGovernment` before signing in. Service availability differs from global Azure, so check each service. Microsoft 365 has its own separate government environments, which you may meet alongside Azure Government but which are a different product.

## Charges That Surprise You

Most surprise bills come from a few patterns. Two tools catch them early. **Cost Management budgets** alert when actual or forecast spend crosses a threshold you set. **Cost analysis** in the portal breaks spend down by subscription, resource group or tag.

**Stopped VMs that still bill.** A VM shut down from inside its operating system, or with `az vm stop`, is in the **Stopped** state: it keeps its place on the host and bills for compute. Only **Stopped (deallocated)** releases the hardware and stops the compute charge. Disks and public IP addresses bill in both states. Deallocate a VM you want to stop paying for:

```console
$ az vm deallocate --resource-group <resource-group> --name <vm-name>
```

**Egress.** Data leaving Azure for the internet is billed per GB, and traffic between regions is billed too. Data coming in is free. Traffic between Availability Zones in the same region has been free since 2024, so zone-redundant designs carry no transfer charge here, unlike on AWS and Google Cloud.

**NAT gateway charges.** Each NAT gateway bills per hour plus per GB processed, and each public IP address it uses bills separately. With private subnets now the default, the number of NAT gateways grows quickly. One per subnet "to be safe" multiplies all three charges.

**Log Analytics ingestion.** Log Analytics bills per GB ingested into Analytics tables (with 31 days of retention included), plus retention beyond that. Diagnostic settings that send every category from every resource into a workspace are the most common source of an unexpected Azure Monitor bill. Send only the categories you query, and use the cheaper Basic or Auxiliary table plans for high-volume logs you rarely search.

**Idle load balancers.** Standard Load Balancer and Application Gateway bill per hour, plus data processed, whether or not they carry traffic. There is no free Basic tier to fall back to. If you delete a service but leave its load balancer, the load balancer bills until someone deletes it.

**Orphaned disks and snapshots.** Unless a VM was created with its disks, network interfaces and public IP addresses set to delete with it, deleting the VM leaves them behind. Orphaned disks keep billing at full price, and snapshots bill for the data they hold. List unattached disks:

```console
$ az disk list --query "[?diskState=='Unattached']" --output table
```

## The Same Service on Each Cloud

This table maps each Azure service to its closest AWS and Google Cloud counterparts. It has the same rows as the tables in the AWS and Google Cloud manuals. Use it when you read a diagram or document written for another cloud. The matches are by job, not by feature: two services in one row can differ a great deal in detail.

| Azure | AWS | Google Cloud | What it does |
| --- | --- | --- | --- |
| Subscription | Account | Project | The basic boundary for billing, quotas and isolation |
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

## Failure Modes and Fixes

Most Azure failures return an error code. Find yours below. Before anything else, run `az account show`: a wrong account or a wrong active subscription causes many of these errors.

### Token Expired or Sign-In Required

Symptom: `Please run 'az login' to setup account`, or an `AADSTS` error such as `AADSTS700082` (the refresh token expired after a long period of inactivity) or `AADSTS70043` (the token failed a Conditional Access sign-in frequency check).

Sign in again:

```console
$ az login
```

For a service principal in CI, check whether its client secret or certificate has passed its expiry date before you debug the pipeline. Entra ID shows the expiry on the app registration's **Certificates & secrets** page. The lasting fix is workload identity federation or a managed identity, which have no secret to expire.

### Authorization Failed

Symptom: `AuthorizationFailed`, naming the action and the scope but not why.

The causes, most likely first: the wrong account or subscription, a missing role assignment, a role assignment that has not taken effect yet, or an Azure Policy denial. Confirm the active account and subscription first with `az account show`. Then list what is assigned to the principal at that scope, including assignments inherited from above. `<principal-id>` is the object ID, sign-in name or service principal app ID:

```console
$ az role assignment list --assignee <principal-id> --scope <resource-id> --include-inherited --output table
```

If the assignment is there but new, wait. A role assignment can take up to 10 minutes to take effect. Sign out and sign in again (`az logout`, then `az login`) to pick it up sooner.

If RBAC looks right and the error is `RequestDisallowedByPolicy`, Azure Policy denied the request. List policy compliance for the resource:

```console
$ az policy state list --resource <resource-id>
```

### Resource Is Locked

Symptom: `ScopeLocked` on a delete or update that should otherwise work.

A resource lock (described in [Azure Resource Hierarchy and Governance](#azure-resource-hierarchy-and-governance)) on the resource or on a scope above it blocks the change, whatever your role. List the locks on a resource group:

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

Register the namespace the error names. Registration takes a few minutes:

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

### The VM Size Is Not Available in This Region

Symptom: `SkuNotAvailable`, or a message that the requested size "is currently not available in location", when you create a VM or a node pool.

This is not a quota problem. The VM size is not offered in that region or zone, or not to your subscription, or there is no Spot capacity for it right now. List the sizes in the region, including the restricted ones (`--all`), and read the Restrictions column:

```console
$ az vm list-skus --location eastus --size Standard_D --all --output table
```

`None` means the size is available. `NotAvailableForSubscription` means it is not offered to you in that region or zone. Pick another size, zone or region. If you need that exact size there, open a SKU request with Azure Support.

### A New VM Cannot Reach the Internet

Symptom: a VM in a recently created VNet cannot download packages or reach public APIs, while VMs in older VNets work.

The subnet is probably private (the default in the portal and in the network API version released after 2026-03-31), so the VM has no outbound path. Check the subnet's setting:

```console
$ az network vnet subnet show --resource-group <resource-group> --vnet-name <vnet> --name <subnet> --query defaultOutboundAccess
```

A value of `false` means you need an explicit outbound method. Attach a NAT gateway to the subnet, or give the VM a public IP address or a load balancer outbound rule. Also check the NSG and any route table that sends traffic to a firewall.

### You Cannot Connect to a VM Over SSH or RDP

Symptom: SSH or RDP to a VM times out or the connection is refused.

The causes, most likely first: the VM is not running, it has no public IP address, an NSG rule blocks the port, or the service inside the VM is down. Check the power state and IP addresses:

```console
$ az vm list -d --resource-group <resource-group> --output table
```

If the VM has no public IP address, connect through Azure Bastion or over a VPN instead. If the VM is running and you connect to an address it has, check the NSG rules next. Find the name of its network interface:

```console
$ az vm show --resource-group <resource-group> --name <vm-name> --query "networkProfile.networkInterfaces[].id" --output tsv
```

The last part of that resource ID is the interface name. List the NSG rules that apply to it, from both the subnet and the interface (the VM must be running):

```console
$ az network nic list-effective-nsg --resource-group <resource-group> --name <nic-name>
```

Inside each NSG, rules run in priority order, lowest number first, and the first match wins. Azure evaluates the subnet NSG and the interface NSG separately (for inbound traffic, the subnet NSG first), and both must allow the connection: an allow in one cannot override a deny in the other. In each NSG that applies, look for a rule that allows TCP 22 (SSH) or 3389 (RDP) from your address with a lower priority number than any deny rule that also matches. If none exists, add a narrow allow rule for your address only; do not open the port to the whole internet.

### Key Vault Returns Forbidden Although You Own the Vault

Symptom: `Forbidden` or `does not have secrets get permission` when you read a secret, although you are Owner or Contributor on the vault.

Owner and Contributor are control-plane roles. They let you manage the vault, not read what is inside it. Check which access model the vault uses:

```console
$ az keyvault show --name <vault-name> --query properties.enableRbacAuthorization
```

If the value is `true`, grant a data-plane role, such as Key Vault Secrets User, at the vault's scope:

```console
$ az role assignment create --role "Key Vault Secrets User" --assignee <principal-id> --scope <vault-resource-id>
```

If the value is `false`, the vault uses access policies. Add an access policy that lets the principal read secrets (`get` and `list`):

```console
$ az keyvault set-policy --name <vault-name> --object-id <principal-object-id> --secret-permissions get list
```

If access is correct and the error persists, check the vault's firewall: a vault that allows only selected networks rejects requests from anywhere else.

### AKS Pods Cannot Pull Images From Azure Container Registry

Symptom: pods stay in `ErrImagePull` or `ImagePullBackOff`, and the pod events show `401 Unauthorized` for an `azurecr.io` image.

The usual cause is that the cluster's kubelet identity (the managed identity the nodes pull images with) lacks a pull role on the registry. Run the built-in check, which tests authentication and network access from the cluster to the registry:

```console
$ az aks check-acr --name <cluster-name> --resource-group <resource-group> --acr <registry-name>.azurecr.io
```

Check the registry's role assignment permissions mode before you fix it. For a registry in the standard RBAC mode, attach the registry to the cluster. This assigns `AcrPull` to the kubelet identity, and you need permission to create role assignments (for example, Owner) to run it:

```console
$ az aks update --name <cluster-name> --resource-group <resource-group> --attach-acr <registry-name>
```

`--attach-acr` does not support a registry in the "RBAC Registry + ABAC Repository Permissions" mode. For that registry, assign the `Container Registry Repository Reader` role, with the repository conditions you intend, to the kubelet identity with `az role assignment create`.

If the check passes and pulls still fail, read the exact error in the pod events with `kubectl describe pod`: it tells you whether the image name or tag is wrong, a repository permission is missing or the network path to the registry is blocked. [The Kubernetes manual](/docs/kubernetes/#image-will-not-pull-imagepullbackoff) covers image pull failures in general.

### Azure Itself May Be Down

Symptom: many resources or services fail at the same time, in ways your recent changes do not explain.

The public Azure status page shows broad incidents by service and region. **Azure Service Health** in the portal shows only the issues and planned maintenance that affect your subscriptions, which is the faster answer during an outage. If your support plan covers it, open a support request in the portal.

## Quick Reference

| Task | Command |
| --- | --- |
| Check the CLI version | `az version` |
| Sign in | `az login` |
| Sign in without a browser | `az login --use-device-code` |
| Sign in as the resource's managed identity | `az login --identity` |
| Sign in as a service principal (client-secret fallback when federation is not available) | `az login --service-principal --username <app-id> --password "$AZURE_CLIENT_SECRET" --tenant <tenant-id>` |
| List subscriptions | `az account list --output table` |
| Set the active subscription | `az account set --subscription <subscription-id>` |
| Who am I | `az account show` |
| List regions | `az account list-locations --output table` |
| List resource groups | `az group list --output table` |
| List VMs | `az vm list -d --output table` |
| Show a VM's resource ID | `az vm show --resource-group <resource-group> --name <vm-name> --query id --output tsv` |
| Query logs (KQL) | `az monitor log-analytics query --workspace <workspace-id> --analytics-query "<query>"` |
| Usage for a period (preview) | `az consumption usage list --start-date <date> --end-date <date>` |
| Stop a VM and its compute charge | `az vm deallocate --resource-group <resource-group> --name <vm-name>` |
| List unattached disks | `az disk list --query "[?diskState=='Unattached']" --output table` |
| Check role assignments | `az role assignment list --assignee <principal-id> --include-inherited --output table` |
| Check policy compliance | `az policy state list --resource <resource-id>` |
| List locks | `az lock list --resource-group <resource-group> --output table` |
| Register a resource provider | `az provider register --namespace <namespace>` |
| Check vCPU quota in a region | `az vm list-usage --location <region> --output table` |
| Check which VM sizes a region offers | `az vm list-skus --location <region> --size <size-prefix> --all --output table` |
| List effective NSG rules on an interface | `az network nic list-effective-nsg --resource-group <resource-group> --name <nic-name>` |
| Check a subnet's default outbound access | `az network vnet subnet show --resource-group <resource-group> --vnet-name <vnet> --name <subnet> --query defaultOutboundAccess` |
| Check a vault's access model | `az keyvault show --name <vault-name> --query properties.enableRbacAuthorization` |
| Grant read access to a vault's secrets (RBAC) | `az role assignment create --role "Key Vault Secrets User" --assignee <principal-id> --scope <vault-resource-id>` |
| Test AKS access to a registry | `az aks check-acr --name <cluster-name> --resource-group <resource-group> --acr <registry-name>.azurecr.io` |
| Attach a registry to AKS | `az aks update --name <cluster-name> --resource-group <resource-group> --attach-acr <registry-name>` |
| Use Azure Government | `az cloud set --name AzureUSGovernment` |

## Sources

- [Azure products](https://azure.microsoft.com/en-us/products): current service names, checked 2026-12-09.
- [Azure CLI releases](https://github.com/Azure/azure-cli/releases): Azure CLI 2.94.1.
- [Azure CLI reference](https://learn.microsoft.com/cli/azure/reference-index): every command and flag in this manual, including the preview `consumption` group.
- [Sign in with a managed identity](https://learn.microsoft.com/cli/azure/authenticate-azure-cli-managed-identity): `az login --identity`.
- [Sign in with a service principal](https://learn.microsoft.com/cli/azure/authenticate-azure-cli-service-principal): `az login --service-principal` with a secret or certificate.
- [New name for Azure Active Directory](https://learn.microsoft.com/entra/fundamentals/new-name): the rename to Microsoft Entra ID.
- [Azure RBAC overview](https://learn.microsoft.com/azure/role-based-access-control/overview): roles, scopes and inheritance.
- [Troubleshoot Azure RBAC](https://learn.microsoft.com/azure/role-based-access-control/troubleshooting): the 10-minute delay before role assignment changes take effect.
- [Management groups](https://learn.microsoft.com/azure/governance/management-groups/overview): the subscription hierarchy.
- [Use tags to organize your Azure resources](https://learn.microsoft.com/azure/azure-resource-manager/management/tag-resources): the 50-tag limit, no inheritance, plain-text storage.
- [Region pairs and nonpaired regions](https://learn.microsoft.com/azure/reliability/regions-paired): which regions pair and what pairing does.
- [Resource provider registration errors](https://learn.microsoft.com/azure/azure-resource-manager/troubleshooting/error-register-resource-provider): `MissingSubscriptionRegistration`.
- [SKU not available errors](https://learn.microsoft.com/azure/azure-resource-manager/troubleshooting/error-sku-not-available): `SkuNotAvailable` and `az vm list-skus`.
- [VM states and billing](https://learn.microsoft.com/azure/virtual-machines/states-billing): Stopped bills for compute; Stopped (deallocated) does not.
- [Azure Spot Virtual Machines](https://learn.microsoft.com/azure/virtual-machines/spot-vms): best-effort eviction notice of up to 30 seconds through Scheduled Events, and eviction policies.
- [Azure Storage redundancy](https://learn.microsoft.com/azure/storage/common/storage-redundancy): LRS, ZRS, GRS and GZRS.
- [Default outbound access](https://learn.microsoft.com/azure/virtual-network/ip-services/default-outbound-access): private subnets by default for new VNets in the portal and the API version released after 2026-03-31; earlier API versions keep the old default.
- [Network security groups](https://learn.microsoft.com/azure/virtual-network/network-security-groups-overview): stateful rules and the NSG flow log retirement.
- [az network nic](https://learn.microsoft.com/cli/azure/network/nic): `list-effective-nsg`.
- [az keyvault](https://learn.microsoft.com/cli/azure/keyvault): `set-policy` and the `enableRbacAuthorization` property.
- [Basic Load Balancer retirement](https://azure.microsoft.com/en-us/updates/azure-basic-load-balancer-will-be-retired-on-30-september-2025-upgrade-to-standard-load-balancer/): retired 2025-09-30.
- [Azure CDN (classic) retirement FAQ](https://learn.microsoft.com/azure/cdn/classic-cdn-retirement-faq): retirement on 2027-09-30 and migration to Front Door.
- [Azure Cache for Redis retirement FAQ](https://learn.microsoft.com/azure/azure-cache-for-redis/retirement-faq): creation and retirement dates.
- [Azure Functions Consumption plan](https://learn.microsoft.com/azure/azure-functions/consumption-plan): legacy status and the Linux retirement date.
- [Archive rehydration](https://learn.microsoft.com/azure/storage/blobs/archive-rehydrate-overview): rehydration times and the 180-day minimum.
- [Key Vault RBAC guide](https://learn.microsoft.com/azure/key-vault/general/rbac-guide): control plane and data plane, data-plane roles, and RBAC as the default from API version 2026-02-01.
- [Integrate Azure Container Registry with AKS](https://learn.microsoft.com/azure/aks/cluster-container-registry-integration): `--attach-acr`, the `AcrPull` role, `az aks check-acr`, and the `Container Registry Repository Reader` role for ABAC-enabled registries.
- [Control plane and data plane operations](https://learn.microsoft.com/azure/azure-resource-manager/management/control-plane-and-data-plane): which operations go through Resource Manager.
- [Lock your resources](https://learn.microsoft.com/azure/azure-resource-manager/management/lock-resources): `CanNotDelete` and `ReadOnly`, and their limit to control-plane operations.
- [How network security groups filter traffic](https://learn.microsoft.com/azure/virtual-network/network-security-group-how-it-works): subnet and interface NSGs are evaluated separately.
- [What are availability zones?](https://learn.microsoft.com/azure/reliability/availability-zones-overview): a zone is a group of one or more data centers.
- [az webapp log](https://learn.microsoft.com/cli/azure/webapp/log): `az webapp log tail` for live App Service logs.
- [Azure DDoS Protection overview](https://learn.microsoft.com/azure/ddos-protection/ddos-protection-overview): tiers and features.
- [Activity Log](https://learn.microsoft.com/azure/azure-monitor/platform/activity-log): what it records and the 90-day retention.
- [Azure Monitor Logs cost](https://learn.microsoft.com/azure/azure-monitor/logs/cost-logs): per-GB ingestion and 31 days of included retention.
- [Update on inter-availability zone data transfer pricing](https://azure.microsoft.com/updates/update-on-interavailability-zone-data-transfer-pricing): no charge across Availability Zones.
- [Sentinel transition to the Defender portal](https://techcommunity.microsoft.com/t5/microsoft-sentinel-blog/update-new-timeline-for-transitioning-sentinel-experience-to/ba-p/4490464): the 2027-03-31 date.
- [Azure Government overview](https://learn.microsoft.com/azure/azure-government/documentation-government-welcome): isolation, screening and regions.
- [Microsoft Entra error codes](https://learn.microsoft.com/entra/identity-platform/reference-error-codes): `AADSTS700082` and `AADSTS70043`.
