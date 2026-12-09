---
title: "AWS Field Manual"
description: "AWS in plain words: how accounts, Regions and IAM fit together, the services you meet every week, the CLI, the bills that surprise you, and the same service on Google Cloud and Azure."
sidebar:
  label: "AWS"
  order: 44
---

Download the [AWS PDF](/field-manuals/aws.pdf) for offline use, the [EPUB](/field-manuals/epub/aws.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#aws-field-manual).

## About This Manual

This manual is for an engineer who knows one cloud, or none, and has to work on Amazon Web Services (AWS) today. It teaches the vocabulary and the shape of the platform so you can read an architecture diagram, a Terraform file or a colleague's sentence and know what each name means. It is not a step-by-step build guide for any one service. You need basic networking (subnets, CIDR ranges, NAT and DNS, covered in [the Networking manual](/docs/networking/)) and comfort in a shell.

It was checked against AWS documentation, the AWS products page and AWS What's New on 2026-12-09, and the commands match AWS CLI version 2 (release 2.43.6, published 2026-12-09). AWS renames services often: AWS Application Migration Service became AWS Transform MGN in June 2026, and Amazon QuickSight became Amazon Quick Suite in October 2025 and is now AWS Quick. The core services here have kept their names for years, but check a service's own page before you write anything that has to stay correct.

## What It Is

AWS is a public cloud: you rent computing, storage, databases and networking from Amazon through an API, pay for what you use, and never touch the hardware. Every action, whether a click in the web console, a CLI command or a Terraform apply, becomes an authenticated API call to a service endpoint such as `ec2.us-east-1.amazonaws.com`.

Three ideas carry the rest of this manual. An **account** is the container that owns resources and receives the bill. A **Region** is the geographic location where those resources run. **IAM** (Identity and Access Management) decides which identity may call which API on which resource. For example, "create a virtual machine" means: in account 111122223333, in Region `eu-west-1`, an IAM role that is allowed `ec2:RunInstances` calls the EC2 API.

If you know Google Cloud or Azure, the account plays the role of a Google Cloud project or an Azure subscription. The [Google Cloud manual](/docs/gcp/) and the [Azure manual](/docs/azure/) cover those platforms, and the service map near the end of this manual lines up all three.

## How AWS Is Organized

Everything on AWS hangs off the account, so start there.

**Accounts.** An account is the hard isolation boundary: its own bill, its own service quotas, its own blast radius if something goes wrong. Real AWS estates are multi-account by design: one account for shared networking, one per environment, often one per team or workload.

**AWS Organizations** ties accounts together. An organization has one **root**, under which you create **organizational units (OUs)**, folders that hold accounts. **Service control policies (SCPs)** attach to the root, an OU or an account and set the maximum permissions any IAM user or role in the affected accounts can have. SCPs never grant access; they only limit it. They do not apply to the management account, the account that owns the organization, which is one more reason to run nothing there.

**Landing zones.** Most organizations past a handful of accounts run **AWS Control Tower** or an equivalent "landing zone": a standard account layout plus baseline guardrails, so a new account does not start from a blank slate. You often hear "the landing zone" or "the account vending machine" before you hear the product name. A typical layout has:

- A **management account** that owns billing and Organizations, and runs no workloads.
- A **log archive account** that receives CloudTrail and AWS Config logs from every other account, so no account can tamper with its own audit trail.
- A **security tooling** (or audit) account that runs GuardDuty, Security Hub and similar tools with read access across the organization.
- One account per environment (development, staging, production), sometimes per team as well.

**Regions and Availability Zones.** A **Region** is an independent geographic area such as `us-east-1` or `eu-west-1`. Each Region contains several **Availability Zones (AZs)**: physically separate data centers with independent power and networking, three or more in most Regions. Some services are global (IAM, Route 53, CloudFront), most are regional, and some resources live in exactly one AZ (an EBS volume, a running EC2 instance). Spreading a workload across AZs is how you survive a data center failure.

**IAM.** IAM works in policies, not in permissions you toggle one by one. A policy is a JSON document of `Allow` and `Deny` statements. It attaches to an identity (a user, group or role) or to a resource such as an S3 bucket. Everything is denied by default, and an explicit `Deny` anywhere (an identity policy, a resource policy or an SCP) beats any `Allow`. People and services should get access through **roles**: a role is assumed through **AWS STS** (Security Token Service), which hands back temporary credentials. Workloads use roles too: an EC2 instance profile, a Lambda execution role, or EKS Pod Identity for Kubernetes pods. Long-lived user access keys are the exception, not the pattern.

**Tags.** Most resources accept **tags**, key-value pairs used for cost allocation, automation and conditions in IAM policies. A resource with no tags is invisible to cost reports that split spend by team or project, so tagging discipline is usually what decides whether a monthly bill is readable.

## Getting Started With the AWS CLI

The AWS CLI is how you explore an account from a terminal, and the rest of this manual uses it. Install version 2 by following the [official installation guide](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) for your platform, then confirm the version:

```console
$ aws --version
```

The recommended sign-in path for people is **IAM Identity Center** single sign-on (SSO). Create a named profile that points at your organization's sign-in portal:

```console
$ aws configure sso
```

Sign in with that profile; the CLI opens a browser and caches temporary credentials:

```console
$ aws sso login --profile <profile>
```

The Identity Center sign-in lasts 8 hours by default; an administrator can set it anywhere from 15 minutes to 90 days. Recent CLI releases also add `aws login`, which reuses your AWS Management Console sign-in to fetch temporary credentials for local development. Long-lived access keys (`aws configure` with an access key ID and secret) still work, but they never expire on their own, so a leaked key stays dangerous until someone notices and rotates it. To act as a role in another account, `aws sts assume-role` returns temporary credentials for that role.

Settings live in `~/.aws/config` and `~/.aws/credentials`, organized into named **profiles**. Pick one per command with `--profile <profile>`, or export `AWS_PROFILE` for the whole shell. `AWS_REGION` (or the older `AWS_DEFAULT_REGION`) sets the Region the same way.

Check which identity and account you are using. Run this first whenever something behaves oddly:

```console
$ aws sts get-caller-identity
```

List the Regions enabled for your account:

```console
$ aws ec2 describe-regions --output table
```

List instances with the fields that matter, using a JMESPath `--query` to trim the output:

```console
$ aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
```

Follow a CloudWatch Logs log group live:

```console
$ aws logs tail <log-group> --follow
```

Pull the month's cost so far. The end date is exclusive, so set it to tomorrow to include today:

```console
$ aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2026-12-10 --granularity MONTHLY --metrics UnblendedCost
```

## Compute

Compute is where your code runs. Pick the service by how much of the machine you want to manage.

**Amazon EC2 (Elastic Compute Cloud)**
On-demand virtual machines, sized by instance type (CPU, memory, network, sometimes GPU). The baseline compute unit; reach for it when you need control of the operating system and runtime, or a workload that does not fit a managed platform.

**EC2 Auto Scaling**
Adds and removes EC2 instances to match load or a schedule, within a group you define. It pairs with a launch template so new instances come up configured the same way.

**EC2 Spot Instances**
Spare EC2 capacity sold at a steep discount. AWS can reclaim it with a two-minute interruption notice. Use it for batch jobs, CI runners and anything stateless that tolerates being stopped mid-run; never for a database or anything that cannot checkpoint.

**AWS Graviton**
AWS's own Arm-based processors, offered as instance types across EC2, RDS and Lambda and usually cheaper per unit of performance than the equivalent x86 instance. Choose it for new workloads unless a dependency requires x86.

**EC2 Dedicated Hosts and AWS Outposts**
A Dedicated Host is a physical server reserved for your instances, usually for software licensed by physical core. Outposts puts AWS hardware and APIs in your own data center for workloads that must stay on premises but should look like AWS.

**AWS Batch**
Queues and runs batch jobs on EC2, Spot or Fargate capacity that it provisions and scales for you. Use it for large parallel jobs such as rendering or simulations when you do not want to run a scheduler yourself.

## Containers and Kubernetes

Containers package an application with its dependencies; these services store, schedule and run them. [The Kubernetes manual](/docs/kubernetes/) covers Kubernetes itself.

**Amazon EKS (Elastic Kubernetes Service)**
A managed Kubernetes control plane: AWS runs etcd and the API server. You run the worker nodes as EC2 instances, let EKS manage them, or use Fargate.

**Amazon ECS (Elastic Container Service)**
AWS's own, simpler container orchestrator. It uses tasks and services instead of pods and deployments. Use it when you want containers on AWS without taking on Kubernetes.

**Amazon ECR (Elastic Container Registry)**
Stores and scans container images. EKS and ECS pull from it with IAM permissions, so you manage no registry passwords.

**AWS Fargate**
Serverless compute for containers under ECS or EKS. You set CPU and memory for a task and AWS runs it without you provisioning or patching a node.

## Serverless Functions

Functions run small pieces of code in response to events, with no server for you to keep running.

**AWS Lambda**
Runs your code on a trigger (an HTTP request, a queue message, a schedule, an S3 upload) and bills per request and execution time. A single invocation can run for at most 15 minutes, and a function that has been idle pays a cold-start delay on its next call. Use it for event-driven glue code and APIs with spiky traffic.

**Amazon API Gateway**
Puts a managed HTTP API in front of Lambda functions or any backend: routing, throttling, authentication and request validation without a web server of your own. It is the usual front door for a Lambda-based API.

## Storage

Storage comes in three shapes: objects over HTTP, block devices for one machine, and shared file systems. [The Object Storage manual](/docs/object_storage/) teaches the S3 model and its command-line tools in depth.

**Amazon S3 (Simple Storage Service)**
Object storage for files, backups, logs, static sites and datasets. You address it over HTTP, not as a file system; capacity is effectively unlimited, and you pay per GB stored and per request.

**S3 Glacier storage classes**
The archive classes of S3 for data you rarely read: Glacier Instant Retrieval (millisecond reads), Glacier Flexible Retrieval (minutes to hours) and Glacier Deep Archive (hours). Lower storage prices come with retrieval fees and minimum storage durations. Do not confuse them with the original standalone Amazon Glacier vault service, which stopped accepting new customers on 2025-12-15; new archives belong in the S3 storage classes.

**Amazon EBS (Elastic Block Store)**
Block storage volumes that attach to an EC2 instance, like a virtual disk. Use it for a database's data directory or anything that needs a real file system with low latency. A volume lives in one AZ.

**Amazon EFS (Elastic File System)**
A managed NFS file system that many instances and containers mount at once. Use it when several machines must share the same files.

**Amazon FSx**
Managed file systems for workloads that need a specific one: FSx for Windows File Server, FSx for Lustre (high-performance computing), FSx for NetApp ONTAP and FSx for OpenZFS. Use it when EFS's NFS-only model does not fit.

## Databases

AWS runs the database engine; you still design the schema and own the data. [The Databases manual](/docs/databases/) covers engine choice and operations, and [the Backup and Recovery manual](/docs/backup_recovery/) covers backup strategy.

**Amazon RDS (Relational Database Service)**
Managed PostgreSQL, MySQL, MariaDB, SQL Server, Oracle or Db2. AWS handles patching, backups and failover to a standby in another AZ (Multi-AZ).

**Amazon Aurora**
A MySQL- and PostgreSQL-compatible engine, managed through RDS, with its own distributed storage layer for higher throughput and faster failover than standard RDS. Use it when RDS performance becomes the limit and you want to stay relational. **Aurora DSQL**, generally available since May 2025, is a separate serverless, distributed PostgreSQL-compatible service with strong consistency across Regions.

**Amazon DynamoDB**
Managed NoSQL, key-value and document. It scales by partition key without you sharding by hand. Use it when access patterns are known up front and you need predictable low-latency reads at scale.

**Amazon ElastiCache**
A managed in-memory cache running Valkey, Redis OSS or Memcached, placed in front of a slower database. Use it to cut database load and latency for data you read far more often than you write.

**Amazon DocumentDB**
A MongoDB-compatible managed database. Use it when an application already speaks the MongoDB API and you want AWS to run the cluster.

**Amazon Redshift**
A columnar data warehouse for SQL analytics over large volumes. Use it for dashboards and batch analytics, not as an application's transactional database.

## Networking

Every resource that has an IP address lives inside a network you define. The concepts (CIDR, routing, NAT) are in [the Networking manual](/docs/networking/); this section gives the AWS names.

**Amazon VPC (Virtual Private Cloud)**
Your private, isolated network in one Region: subnets (each in one AZ), route tables and gateways. Two firewall layers apply. **Security groups** are stateful and attach to individual resources, so return traffic is allowed automatically. **Network ACLs** are stateless and attach to a subnet, so you must allow both directions. Most teams filter with security groups and leave network ACLs at their permissive default.

**Elastic Load Balancing**
Spreads traffic across backends. The Application Load Balancer (ALB) works at Layer 7: HTTP, with host and path routing. The Network Load Balancer (NLB) works at Layer 4: TCP and UDP, very high throughput, static IP addresses. The Classic Load Balancer is the previous generation; do not start new work on it.

**Amazon Route 53**
Managed DNS: public and private hosted zones, health checks, routing policies (latency, geolocation, weighted) and domain registration.

**Amazon CloudFront**
A content delivery network (CDN) that caches and serves content from edge locations near users, in front of S3, a load balancer or any origin.

**NAT gateway**
Lets resources in a private subnet reach the internet outbound (for updates and API calls) without a public IP address of their own. Nothing on the internet can open a connection back in through it.

**AWS Direct Connect**
A private, dedicated link from your data center into AWS that bypasses the public internet. Use it when a VPN is not fast or stable enough, or compliance requires it.

**AWS Transit Gateway**
A hub that connects many VPCs, and on-premises networks over Direct Connect or VPN, without a full mesh of peering connections. Use it once more than a handful of VPCs need to reach each other.

**AWS PrivateLink**
Private access to one specific service, yours or a vendor's, through an endpoint in your VPC, with no traffic on the public internet and no IP range coordination. Use it to reach a service, not to join whole networks.

## Identity and Secrets

IAM itself is explained in How AWS Is Organized above. These services hold the keys and secrets your workloads use. [The Secrets manual](/docs/secrets/) covers secret handling across tools.

**AWS KMS (Key Management Service)**
Creates and controls encryption keys, protected by hardware security modules. Most storage services (S3, EBS, RDS) take a KMS key ID and encrypt with it transparently.

**AWS Secrets Manager**
Stores credentials, API keys and tokens, with built-in rotation for RDS and some other services. Use it whenever a secret must be rotated or audited, instead of an environment variable or a config file.

**AWS Systems Manager Parameter Store**
Stores configuration values and secrets, more cheaply than Secrets Manager and without built-in rotation. Use it for configuration and for secrets that do not rotate.

## Observability

These services tell you what your systems are doing and who changed what. [The Observability manual](/docs/observability/) covers the practice, and [the OpenTelemetry manual](/docs/opentelemetry/) covers instrumentation.

**Amazon CloudWatch Logs**
Central log storage and search for Lambda, ECS, EC2 (with the CloudWatch agent) and most managed services.

**Amazon CloudWatch metrics and alarms**
Time-series metrics (CPU, request count, your own application metrics) and alarms that notify a team or trigger scaling.

**AWS X-Ray**
Distributed tracing: follows one request across Lambda, API Gateway and backend services so you can see where the time went. AWS now recommends instrumenting with OpenTelemetry (through the AWS Distro for OpenTelemetry) rather than the X-Ray SDKs and daemon, which entered maintenance mode on 2026-02-25 and reach end of support on 2027-02-25. The X-Ray service itself stays supported.

**AWS CloudTrail**
A record of API calls made in your account: who called what, from where and when. CloudWatch Logs carries application and system output; CloudTrail is the audit trail for control-plane actions, and the first place to look when you ask "who did this?".

## Delivery

Delivery services build, test and deploy your code. [The Pipelines manual](/docs/pipelines/) covers CI/CD design and [the Terraform manual](/docs/terraform/) covers infrastructure as code.

**AWS CodePipeline, CodeBuild and CodeDeploy**
CodePipeline chains build, test and deploy stages; CodeBuild runs the build and test steps; CodeDeploy rolls the result out. Many teams use them with Git hosted elsewhere. **AWS CodeCommit**, AWS's own Git hosting, closed to new customers in July 2024 and returned to full general availability on 2025-11-24, so you will meet both "CodeCommit is deprecated" and current CodeCommit setups.

**AWS CloudFormation**
AWS's native infrastructure as code: you describe resources in JSON or YAML and CloudFormation creates, updates or deletes them to match. Teams with a multi-cloud footprint usually use Terraform instead, and meet CloudFormation underneath AWS features and tools that generate it.

## Security

These services find threats and filter hostile traffic. [The Linux Hardening manual](/docs/linux_hardening/) covers the hosts themselves.

**Amazon GuardDuty**
Watches account activity, network flow and DNS logs for threats such as compromised credentials and unusual API calls.

**Amazon Inspector**
Scans EC2 instances, container images in ECR and Lambda functions for known vulnerabilities.

**AWS Security Hub and Security Hub CSPM**
The current AWS Security Hub, generally available since 2025-12-02, correlates findings from GuardDuty, Inspector, Macie and posture checks into prioritized risks. The previous product, which aggregates findings and scores accounts against standards such as CIS and PCI DSS, is now named **AWS Security Hub CSPM** (cloud security posture management). Older documentation that says "Security Hub" usually means the CSPM product.

**AWS WAF (Web Application Firewall)**
Filters malicious HTTP traffic (SQL injection, bots, rate limits) in front of CloudFront, an ALB or API Gateway, using your own rules or managed rule groups.

**AWS Shield**
Absorbs denial-of-service (DDoS) traffic. Shield Standard is automatic and free for every account; Shield Advanced adds larger-scale protection and access to a response team, for a fee.

## Government and Sovereign Clouds

Some public-sector workloads must run in an environment with extra controls over where data lives and who operates the infrastructure.

**AWS GovCloud (US)**
Two Regions, AWS GovCloud (US-East) and AWS GovCloud (US-West), that are physically and logically isolated from commercial AWS and operated by US citizens on US soil. Account holders must pass a screening of US person status. AWS positions them for controlled unclassified information and regimes such as FedRAMP High, ITAR and DoD Impact Level 5. GovCloud is a separate partition: it has its own accounts, credentials, endpoints and ARNs (`arn:aws-us-gov:...`), and fewer services than commercial AWS.

## Billing Gotchas

Most surprise bills come from a handful of patterns. Two tools catch them early: **AWS Budgets** alerts when actual or forecast spend crosses a threshold you set, and **Cost Explorer** (the console view behind the `ce` CLI commands) breaks spend down by service, account or tag.

**Egress.** Data leaving AWS for the internet is billed per GB; data coming in is free. A public API or media service that never priced this out pays for it every month. Data transfer from AWS origins to CloudFront is free, so serving through CloudFront often costs less than serving the same bytes straight from S3 or a load balancer.

**NAT gateway hours.** Each NAT gateway bills per hour in every AZ where you deploy one, plus a per-GB processing charge. One NAT gateway per AZ is the right design for production and an expensive habit in a development account. Gateway VPC endpoints for S3 and DynamoDB carry that traffic with no NAT gateway and no endpoint charge, and interface endpoints cover other AWS services.

**Inter-AZ traffic.** Data between AZs in the same Region is charged on both sides: once as it leaves one resource and again as it arrives at the other. Services spread across AZs for availability pay this on every call between replicas. Same-AZ traffic over private IP addresses is free, which is why very chatty services are sometimes pinned to one AZ with the availability trade-off accepted.

**Idle load balancers.** An ALB or NLB bills per hour plus capacity units, whether or not it carries traffic. Delete the service behind it but not the load balancer, and it bills until someone notices. A regular sweep for load balancers with near-zero request counts catches most of this.

**EBS snapshot sprawl.** Snapshots are incremental, but each is billed for the blocks it still references. A snapshot schedule with no retention policy collects thousands of old snapshots. **Amazon Data Lifecycle Manager** applies retention rules (keep the last N, delete the rest) and is the usual fix.

## The Same Service on Each Cloud

This table maps each AWS service to its closest Google Cloud and Azure counterparts, row for row the same as the tables in the Google Cloud and Azure manuals. Use it when you read a diagram or document written for another cloud. The matches are by job, not by feature: two services in one row can differ a great deal in detail.

| AWS | Google Cloud | Azure | What it does |
| --- | --- | --- | --- |
| Account | Project | Subscription | The basic boundary for billing, quotas and blast radius |
| AWS Organizations and organizational units | Organization and folders | Management groups | Groups those boundaries into a tree for policy and billing |
| Service control policies (SCPs) | Organization Policy | Azure Policy | Guardrails that block actions whatever access is granted |
| IAM | IAM | Microsoft Entra ID and Azure RBAC | Who can do what, to which resource |
| IAM roles for workloads | Service accounts | Managed identities | The identity a workload runs as, with no stored secret |
| Amazon EC2 | Compute Engine | Azure Virtual Machines | On-demand virtual machines |
| EC2 Auto Scaling | Managed instance groups (MIGs) | Virtual Machine Scale Sets | Adds and removes VMs to match load |
| EC2 Spot Instances | Spot VMs | Azure Spot Virtual Machines | Discounted spare capacity that can be reclaimed |
| EC2 Dedicated Hosts | Sole-tenant nodes | Azure Dedicated Host | Physical hosts reserved for your VMs |
| AWS Batch | Batch | Azure Batch | Runs queued batch jobs on VMs it provisions |
| Amazon EKS | Google Kubernetes Engine (GKE) | Azure Kubernetes Service (AKS) | Managed Kubernetes |
| Amazon ECR | Artifact Registry | Azure Container Registry | Stores container images |
| AWS Fargate | Cloud Run | Azure Container Apps | Runs containers without you managing nodes |
| AWS Lambda | Cloud Run functions | Azure Functions | Runs code on a trigger, billed per use |
| Amazon S3 | Cloud Storage | Azure Blob Storage | Object storage over HTTP |
| Amazon EBS | Persistent Disk and Hyperdisk | Azure Managed Disks | Block storage for a VM |
| Amazon EFS | Filestore | Azure Files | Shared network file system |
| S3 Glacier storage classes | Cloud Storage Archive class | Blob Storage Archive tier | Cheapest storage for data you rarely read |
| Amazon RDS and Aurora | Cloud SQL and AlloyDB | Azure SQL Database, Azure Database for PostgreSQL and MySQL | Managed relational databases |
| Amazon DynamoDB | Firestore (Bigtable for wide-column) | Azure Cosmos DB | Managed NoSQL that scales horizontally |
| Amazon ElastiCache | Memorystore | Azure Managed Redis | Managed in-memory cache |
| Amazon Redshift | BigQuery | Azure Synapse Analytics and Microsoft Fabric | Data warehouse for SQL analytics |
| Amazon VPC | VPC network | Virtual Network (VNet) | Your private network |
| Security groups | Firewall rules (Cloud NGFW) | Network security groups (NSGs) | Stateful traffic filtering for instances |
| Elastic Load Balancing (ALB, NLB) | Cloud Load Balancing | Azure Load Balancer and Application Gateway | Spreads traffic across backends at Layer 4 and Layer 7 |
| Amazon Route 53 | Cloud DNS | Azure DNS | Managed DNS |
| Amazon CloudFront | Cloud CDN | Azure Front Door | Content delivery at the edge |
| AWS Direct Connect | Cloud Interconnect | Azure ExpressRoute | Private dedicated link from your data center |
| NAT gateway | Cloud NAT | Azure NAT Gateway | Outbound-only internet access for private resources |
| AWS Transit Gateway | Network Connectivity Center | Azure Virtual WAN | Hub that connects many networks |
| AWS PrivateLink | Private Service Connect | Azure Private Link | Private access to one service |
| AWS KMS | Cloud KMS | Azure Key Vault (keys) | Manages encryption keys |
| AWS Secrets Manager | Secret Manager | Azure Key Vault (secrets) | Stores and versions secrets |
| Amazon CloudWatch Logs | Cloud Logging | Azure Monitor Logs (Log Analytics) | Central log storage and search |
| Amazon CloudWatch metrics and alarms | Cloud Monitoring | Azure Monitor Metrics | Metrics and alerting |
| AWS X-Ray | Cloud Trace | Application Insights | Distributed tracing |
| AWS CloudTrail | Cloud Audit Logs | Activity Log | Audit record of control-plane actions |
| AWS CodePipeline and CodeBuild | Cloud Build and Cloud Deploy | Azure Pipelines | Build, test and deploy pipelines |
| AWS CloudFormation | Infrastructure Manager (runs Terraform) | ARM templates and Bicep | Provider-native infrastructure as code |
| GuardDuty, Inspector and Security Hub | Security Command Center | Microsoft Defender for Cloud | Finds threats, vulnerabilities and misconfigurations |
| AWS WAF | Cloud Armor | Azure Web Application Firewall | Filters malicious HTTP traffic |
| AWS Shield | Cloud Armor | Azure DDoS Protection | Absorbs denial-of-service traffic |
| AWS GovCloud (US) | Assured Workloads | Azure Government | Controlled environment for regulated US public-sector work |

## When It Breaks

Most AWS problems announce themselves with an error code. Find yours below.

### Expired Token or No Credentials

Symptom: `An error occurred (ExpiredToken)` or `Unable to locate credentials`.

The usual cause is an SSO session that ran out; the next most common is a shell with no profile selected. Sign in again:

```console
$ aws sso login --profile <profile>
```

Then confirm which identity the CLI now uses:

```console
$ aws sts get-caller-identity
```

If you get `Unable to locate credentials`, check that `AWS_PROFILE` is set or pass `--profile`.

### Access Denied on a Call That Should Work

Symptom: `AccessDenied` or `UnauthorizedOperation`.

The most common cause is the wrong identity, from the wrong profile or account. Check it first:

```console
$ aws sts get-caller-identity
```

If the identity is right, test whether its policies allow the action. The simulator evaluates the role's identity policies, its permissions boundary and any SCPs that apply, and reports which one decided:

```console
$ aws iam simulate-principal-policy --policy-source-arn <role-arn> --action-names ec2:RunInstances
```

If the simulation allows the action and the real call still fails, look at what the simulator does not fetch for you: the resource policy on the target (a bucket policy or a KMS key policy) and resource control policies (RCPs), which the simulator does not support. Recent error messages often name the policy type that denied the request.

### A Limit Was Hit

Symptom: `LimitExceededException`, `VcpuLimitExceeded`, or a create call that names a quota.

Check the applied value of the quota. Quota `L-1216C47A` is the vCPU limit for running On-Demand standard instances (the A, C, D, H, I, M, R, T and Z families):

```console
$ aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A
```

Request an increase. Many requests are approved automatically; larger ones go to AWS Support:

```console
$ aws service-quotas request-service-quota-increase --service-code ec2 --quota-code L-1216C47A --desired-value 64
```

`InsufficientInstanceCapacity` is different: AWS has no spare capacity for that instance type in that AZ right now. Try another AZ or instance type, or retry later.

### S3 Returns Access Denied

Symptom: `AccessDenied` reading or writing an object, although the caller's IAM policy allows `s3:GetObject`.

S3 evaluates the IAM policy, the bucket policy and the account's guardrails together, and an explicit `Deny` in any of them wins. Read the bucket policy first, because it is the one people forget:

```console
$ aws s3api get-bucket-policy --bucket <bucket>
```

If the bucket is meant to be public, check **Block Public Access**, which overrides a bucket policy that grants public access:

```console
$ aws s3api get-public-access-block --bucket <bucket>
```

If the objects are encrypted with a customer-managed KMS key, the caller also needs `kms:Decrypt` on that key. [The Object Storage manual](/docs/object_storage/) covers bucket policy structure.

### Calls Fail With Throttling

Symptom: `ThrottlingException`, `Throttling` or `Rate exceeded`, usually from a script that makes many calls in a tight loop.

This is a per-second request-rate limit on the API, separate from the resource quotas above. AWS SDKs and the CLI retry with exponential backoff by default. If a loop still fails, slow it down, or batch the work: one `describe-instances` call with filters beats one call per instance. The CLI retry behavior is set by `retry_mode` and `max_attempts` in `~/.aws/config`.

### CloudFormation Stack Stuck in UPDATE_ROLLBACK_FAILED

Symptom: a stack sits in `UPDATE_ROLLBACK_FAILED` and refuses both updates and a clean rollback.

Read the recent events to find the resource that failed to roll back, which is often not the one you changed:

```console
$ aws cloudformation describe-stack-events --stack-name <stack> --max-items 20
```

Fix the cause if you can (a resource deleted by hand, a missing permission), then let the rollback continue. If you cannot, skip the failed resource. Warning: CloudFormation marks skipped resources as complete without changing them, so the stack no longer matches reality until you reconcile those resources by hand:

```console
$ aws cloudformation continue-update-rollback --stack-name <stack> --resources-to-skip <logical-resource-id>
```

### Checking Whether AWS Is Having a Problem

The AWS Health Dashboard shows two views: events affecting your own account's resources, and the public service health for every Region. Check your account view first. If your support plan includes it, open a case with AWS Support; higher plans get faster response times.

## Quick Reference

| Task | Command |
| --- | --- |
| Check the CLI version | `aws --version` |
| Set up an SSO profile | `aws configure sso` |
| Sign in (SSO) | `aws sso login --profile <profile>` |
| Who am I | `aws sts get-caller-identity` |
| Use a profile for one command | `aws <command> --profile <profile>` |
| Use a profile for the shell | `export AWS_PROFILE=<profile>` |
| List enabled Regions | `aws ec2 describe-regions --output table` |
| List instances | `aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table` |
| Follow logs | `aws logs tail <log-group> --follow` |
| Month-to-date cost | `aws ce get-cost-and-usage --time-period Start=<yyyy-mm-01>,End=<tomorrow> --granularity MONTHLY --metrics UnblendedCost` |
| Simulate a policy | `aws iam simulate-principal-policy --policy-source-arn <arn> --action-names <action>` |
| Check a quota | `aws service-quotas get-service-quota --service-code <code> --quota-code <code>` |
| Request a quota increase | `aws service-quotas request-service-quota-increase --service-code <code> --quota-code <code> --desired-value <n>` |
| Read a bucket policy | `aws s3api get-bucket-policy --bucket <bucket>` |
| Read stack events | `aws cloudformation describe-stack-events --stack-name <stack> --max-items 20` |

## Sources

- [AWS products](https://aws.amazon.com/products/): current service names and categories, checked 2026-12-09.
- [AWS CLI version 2 changelog](https://github.com/aws/aws-cli/blob/v2/CHANGELOG.rst): CLI release 2.43.6.
- [AWS CLI command reference](https://docs.aws.amazon.com/cli/latest/reference/): every command and flag in this manual, including the exclusive end date of `ce get-cost-and-usage`.
- [IAM Identity Center user interactive sessions](https://docs.aws.amazon.com/singlesignon/latest/userguide/user-interactive-sessions.html): 8-hour default sign-in, 15 minutes to 90 days.
- [Service control policies](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html): SCPs never grant permissions and do not affect the management account.
- [IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html): which policy types the simulator evaluates (SCPs yes, RCPs no).
- [IAM policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html): default deny and explicit deny precedence.
- [Spot Instance interruption notices](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-instance-termination-notices.html): the two-minute warning.
- [Amazon FSx](https://aws.amazon.com/fsx/): the four FSx file system types.
- [Engine versions in ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/engine-versions.html): Valkey, Redis OSS and Memcached support.
- [Aurora DSQL general availability](https://aws.amazon.com/about-aws/whats-new/2025/05/amazon-aurora-dsql-generally-available): GA in May 2025.
- [AWS Service Availability Updates](https://aws.amazon.com/about-aws/whats-new/2025/10/aws-service-availability): services closed to new customers, including the standalone Amazon Glacier service.
- [AWS CodeCommit returns to general availability](https://aws.amazon.com/blogs/devops/aws-codecommit-returns-to-general-availability): the November 2025 reversal.
- [X-Ray SDK and daemon support timeline](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-daemon-timeline.html): maintenance mode and end-of-support dates.
- [Security Hub general availability](https://aws.amazon.com/about-aws/whats-new/2025/12/security-hub-near-real-time-risk-analytics): the new Security Hub and the Security Hub CSPM rename.
- [AWS Transform MGN rebrand](https://aws.amazon.com/about-aws/whats-new/2026/06/aws-transform-mgn-rebrand/): Application Migration Service renamed in June 2026.
- [QuickSight evolves to Amazon Quick Suite](https://aws.amazon.com/blogs/business-intelligence/reimagine-business-intelligence-amazon-quicksight-evolves-to-amazon-quick-suite): the October 2025 rename.
- [Understanding data transfer charges](https://docs.aws.amazon.com/cur/latest/userguide/cur-data-transfers-charges.html): inter-AZ transfer billed for both inbound and outbound traffic.
- [AWS GovCloud (US)](https://aws.amazon.com/govcloud-us/): Regions, operator and screening requirements, compliance scope.
