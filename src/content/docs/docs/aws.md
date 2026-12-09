---
title: "AWS Field Manual"
description: "AWS terminology in a nutshell: the mental model, every service you actually meet, the CLI, and the bills that surprise you."
sidebar:
  label: "AWS"
  order: 60
---

## About This Manual

This manual is for an engineer who knows one cloud, or none, and just landed on AWS. It is not a how-to; it is the vocabulary and the shape of the thing, so you can read a diagram, a Terraform file, or a coworker's sentence and know what they mean.

Checked against AWS's own products page and current documentation on 2026-12-09. Cloud providers rename and reorganize services constantly; AWS alone renamed or rebranded several services in 2025 and 2026 (AWS Application Migration Service became AWS Transform MGN, Amazon QuickSight's parent product became AWS Quick). The core services in this manual, the ones you meet every week, have been stable for years, but check the service's own page before you write anything that has to be correct in six months.

## The Mental Model

AWS organizes everything around the **account**. An account is the hard isolation boundary: its own billing, its own service limits, its own blast radius if something goes wrong. Nearly every real AWS estate is multi-account by design, not as an afterthought: one account for shared networking, one per environment, one per team, sometimes one per workload.

**AWS Organizations** ties accounts together. A root Organization contains accounts, grouped into **Organizational Units (OUs)** the way folders group files. **Service Control Policies (SCPs)** attach at the OU or account level and set a ceiling on what any identity in that account can do, no matter what its own permissions say. SCPs are guardrails, not grants: they only take away, never give.

Geography has two layers. A **Region** is an independent geographic area (`us-east-1`, `eu-west-1`); each Region contains multiple **Availability Zones (AZs)**, physically separate data centers with independent power and networking, usually three or more per Region. Some services are global (IAM, Route 53), most are regional, and some resources live in exactly one AZ (an EBS volume, an EC2 instance's underlying host).

**IAM (Identity and Access Management)** thinks in policies, not in permissions you edit directly. A policy is a JSON document of Allow and Deny statements, attached to a user, group, or role (identity-based) or to a resource like an S3 bucket (resource-based). Everything is denied by default, and an explicit Deny anywhere always wins over any Allow, including one from an SCP above it. Roles, not long-lived user credentials, are how both people and services are meant to get access: a role is assumed through **AWS STS** and hands back temporary credentials.

Most organizations that have grown past a handful of accounts run **AWS Control Tower** or an equivalent landing zone on top of Organizations: it bakes in a standard account structure and a baseline of SCPs so new accounts don't start from a blank slate. You'll meet this as "the landing zone" or "the account vending machine" before you meet the word Control Tower itself. A typical landing zone has:

- A **Management** account: owns billing and Organizations itself, and nothing else runs here.
- A **Log Archive** account: a single destination for CloudTrail and config logs from every other account, so no account can tamper with its own audit trail.
- A **Security Tooling / Audit** account: runs GuardDuty, Security Hub, and similar tools with read access across the Organization.
- One account per environment (dev, staging, production), sometimes per team on top of that.

Everything you create can carry **tags**, key-value pairs used for cost allocation, automation, and access control conditions in IAM policies. A resource with no tags is invisible to cost reports that split spend by team or project; tagging discipline, or the lack of it, is usually the real reason a monthly bill is unreadable.

## Compute

**Amazon EC2 (Elastic Compute Cloud)**
On-demand virtual machines, sized by instance type (CPU, memory, network, sometimes GPU). The baseline compute unit; reach for it when you need control over the OS and runtime, or a workload that doesn't fit a managed platform.

**EC2 Auto Scaling**
Adds and removes EC2 instances to match load or a schedule, within a group you define. Pairs with a Launch Template so new instances come up configured the same way.

**EC2 Dedicated Hosts / AWS Outposts**
Dedicated Hosts give you a physical server reserved for your instances only, usually for licensing that cares about physical cores. Outposts extends AWS infrastructure and APIs into your own data center, for workloads that must stay on premises but still look like AWS.

**EC2 Spot Instances**
Spare EC2 capacity sold at a steep discount, interruptible with two minutes' notice when AWS needs the capacity back. Reach for it for batch jobs, CI runners, and anything stateless that can tolerate being killed mid-run; never for a database or anything that can't checkpoint.

**AWS Graviton**
AWS's own ARM-based processor family, offered as an instance type option across EC2, RDS, and Lambda, usually cheaper per unit of performance than the equivalent x86 instance. Reach for it by default for new workloads unless a dependency specifically requires x86.

## Containers and Kubernetes

**Amazon EKS (Elastic Kubernetes Service)**
A managed Kubernetes control plane. You run worker nodes (EC2 or Fargate) or let EKS manage them too; either way, AWS runs etcd and the API server so you don't.

**Amazon ECS (Elastic Container Service)**
AWS's own, simpler container orchestrator, not Kubernetes. Tasks and services instead of pods and deployments; reach for it when you want containers on AWS without taking on Kubernetes itself.

**Amazon ECR (Elastic Container Registry)**
Stores and scans your container images. Integrates with EKS and ECS without extra credential plumbing when both sit in the same account.

**AWS Fargate**
Serverless compute for containers, used underneath ECS or EKS. You specify CPU and memory for a task; AWS runs it without you provisioning or patching a node. Reach for it when you want containers without owning the instance underneath them.

## Serverless Functions

**AWS Lambda**
Runs your code on a trigger (an HTTP request, a queue message, a schedule, an S3 upload) and bills per invocation and execution time. No server to patch, but a cold start and a time limit come with the deal; reach for it for event-driven glue code and APIs with spiky, unpredictable traffic.

**Amazon API Gateway**
Fronts Lambda functions (or any backend) with a managed HTTP API: routing, throttling, auth, and request validation, without you running a web server. The usual front door for a Lambda-based API.

## Storage

**Amazon S3 (Simple Storage Service)**
Object storage for unstructured data: files, backups, logs, static sites, datasets. Addressed over HTTP, not a filesystem; effectively unlimited capacity, billed per GB stored and per request.

**Amazon EBS (Elastic Block Store)**
Block storage volumes attached to one EC2 instance at a time, like a virtual hard disk. Reach for it for a database's data directory or anything that needs a real filesystem with low latency.

**Amazon EFS (Elastic File System)**
A network file system (NFS) that many instances mount at once. Reach for it when several EC2 instances or containers need to share the same files.

**Amazon FSx**
Managed Windows File Server and Lustre file systems, for workloads that specifically need those filesystems rather than generic NFS. Reach for it when EFS's NFS-only model doesn't fit, most often Windows workloads or HPC jobs that need Lustre's throughput.

**S3 Glacier**
The cold storage tier of S3, for data you rarely read back. Cheapest per GB by far, but retrieval takes minutes to hours depending on the tier you choose; reach for it for compliance archives and long-term backups, never for anything you might need in a hurry.

## Databases

**Amazon RDS (Relational Database Service)**
Managed Postgres, MySQL, MariaDB, SQL Server, or Oracle. AWS handles patching, backups, and failover (Multi-AZ); you still design the schema and write the queries.

**Amazon DynamoDB**
Managed NoSQL, key-value and document. Scales horizontally by partition key without you sharding anything by hand; reach for it when access patterns are known up front and you need predictable low-latency reads at scale.

**Amazon ElastiCache**
A managed in-memory cache, Redis or Memcached, sitting in front of a slower database or computed result. Reach for it to cut database load and latency for data you read far more than you write.

**Amazon Redshift**
A data warehouse for SQL analytics over large volumes, columnar storage under the hood. Reach for it for BI dashboards and batch analytics, not for your application's transactional database.

**Amazon Aurora**
A MySQL- and Postgres-compatible database engine, API-compatible with RDS but with its own distributed storage layer underneath, built for higher throughput and faster failover than stock RDS. Reach for it when RDS's performance ceiling becomes the problem and you don't want to leave the relational model.

**Amazon DocumentDB**
A MongoDB-compatible managed database, built on the same storage approach as Aurora. Reach for it when an application already speaks the MongoDB wire protocol and you want AWS running the cluster instead of you.

## Networking

**Amazon VPC (Virtual Private Cloud)**
The private, isolated network your resources live in: subnets, route tables, and the boundary everything else in this section operates inside. Two layers of firewall sit on top: **security groups** are stateful and attach to individual resources (a return packet is automatically allowed); **network ACLs** are stateless and attach to a subnet (you must allow both directions yourself). Most teams do all their real filtering with security groups and leave NACLs at their permissive default.

**Elastic Load Balancing (ALB, NLB, CLB)**
Distributes traffic across backends. The Application Load Balancer (ALB) works at Layer 7 (HTTP, host and path routing); the Network Load Balancer (NLB) works at Layer 4 (raw TCP/UDP, extreme throughput, static IPs); the Classic Load Balancer (CLB) is the old one you shouldn't start new work on.

**Amazon Route 53**
Managed DNS: hosted zones, health checks, and routing policies (latency-based, geolocation, weighted). Also handles domain registration.

**Amazon CloudFront**
A content delivery network (CDN): caches and serves content from edge locations close to users, in front of S3, an ALB, or any origin you point it at.

**AWS Direct Connect**
A private, dedicated network link from your data center into AWS, bypassing the public internet entirely. Reach for it when a VPN isn't fast or stable enough, or compliance requires it.

**NAT Gateway**
Lets resources in a private subnet reach the internet outbound (for updates, API calls) without having a public IP themselves. One-way: nothing from the internet can initiate a connection back in.

**AWS Transit Gateway**
A hub that connects many VPCs (and on-premises networks over Direct Connect or VPN) without a full mesh of peering connections. Reach for it once you have more than a handful of VPCs that all need to talk to each other.

**AWS PrivateLink**
A private path to a service, yours or a vendor's, that never crosses the public internet, without the IP range management a VPC peering connection or Transit Gateway attachment requires. Reach for it to reach a specific service (an API, a SaaS endpoint) privately, not to connect whole networks.

## Identity and Secrets

**AWS IAM**
Who can do what, to which resource. Users, groups, roles, and policies; see The Mental Model above for how the pieces fit together.

**AWS KMS (Key Management Service)**
Manages encryption keys and the hardware security modules that protect them. Most AWS storage services (S3, EBS, RDS) take a KMS key ID and encrypt with it transparently.

**AWS Secrets Manager**
Stores and rotates credentials, API keys, and tokens, with automatic rotation for RDS and a few other integrations. Reach for it instead of an environment variable or a config file whenever a secret has to be rotated or audited.

**AWS Systems Manager Parameter Store**
Stores configuration values and secrets, cheaper than Secrets Manager and without built-in rotation. Reach for it for non-rotating config and secrets where the cost of Secrets Manager's per-secret pricing isn't worth it.

## Observability

**Amazon CloudWatch Logs**
Centralized log storage and search for anything that ships logs to it: Lambda, ECS, EC2 with the agent installed, and most managed services by default.

**Amazon CloudWatch Metrics**
Time-series metrics (CPU, request count, custom application metrics) with alarms that trigger actions, like notifying a team or scaling a group.

**AWS X-Ray**
Distributed tracing: follows one request as it crosses Lambda functions, API Gateway, and backend services, so you can see where the time actually went.

**AWS CloudTrail**
A log of every API call made against your account: who called what, from where, and when. Different job from CloudWatch Logs, which carries application and infrastructure output; CloudTrail is the audit trail for control-plane activity, and the first place to look after "who did this."

## Delivery

**AWS CodePipeline**
Automates build, test, and deploy stages, usually calling CodeBuild (build and test) and CodeDeploy (deploy) as steps, or any third-party tool you wire in. CodeCommit, AWS's own Git hosting, was de-emphasized for new signups in 2024 and returned to full general availability in late 2025; most teams host Git elsewhere and only use CodePipeline for the pipeline itself.

**AWS CloudFormation**
Declarative infrastructure as code, native to AWS: you describe resources in JSON or YAML, CloudFormation creates, updates, or deletes them to match. Most teams on a multi-cloud footprint use Terraform instead and treat CloudFormation as what AWS's own console features generate under the hood.

## Security

**Amazon GuardDuty / Amazon Inspector**
GuardDuty watches account activity and network traffic for threats (compromised credentials, unusual API calls). Inspector scans EC2 instances, container images, and Lambda functions for known vulnerabilities. Different jobs, often run together.

**AWS WAF (Web Application Firewall)**
Filters malicious HTTP traffic (SQL injection, bot patterns, rate limits) in front of CloudFront, an ALB, or API Gateway, using rules you write or managed rule groups you subscribe to.

**AWS Shield**
Absorbs large-scale denial-of-service traffic before it reaches your resources. Shield Standard is automatic and free on every account; Shield Advanced adds larger-scale protection and a response team, for a fee.

**AWS Security Hub**
Aggregates findings from GuardDuty, Inspector, third-party scanners, and your own checks into one place, scored against standards like CIS or PCI DSS. Reach for it when the findings from five different tools need one dashboard instead of five tabs.

## Government and Sovereign Clouds

**AWS GovCloud (US)**
An isolated AWS partition, two Regions (US-East, US-West), with administrative access restricted to screened US persons. Built for workloads needing FedRAMP High, ITAR, or DoD Impact Level 4/5 compliance. Expect fewer services than commercial AWS and separate endpoints, ARNs, and credentials from your normal account.

## Rosetta Stone

The same job, three names. Use this when you're reading a diagram or a doc written for someone else's cloud.

| AWS | GCP | Azure | What it does |
| --- | --- | --- | --- |
| Amazon EC2 | Compute Engine | Virtual Machines | On-demand virtual servers, the baseline compute unit |
| EC2 Auto Scaling | Managed Instance Groups (MIGs) | Virtual Machine Scale Sets | Adds and removes instances to match load |
| EC2 Dedicated Hosts / Outposts | Bare Metal Solution | Azure Dedicated Host | Single-tenant hardware for licensing or hardware-level control |
| AWS Batch | (run on GKE or Compute Engine) | Azure Batch | Runs large parallel or batch jobs without managing a cluster |
| Amazon EKS | Google Kubernetes Engine (GKE) | Azure Kubernetes Service (AKS) | A managed Kubernetes control plane |
| Amazon ECR | Artifact Registry | Azure Container Registry | Stores and scans container images |
| AWS Fargate | Cloud Run | Azure Container Apps | Runs a container without you managing the node |
| AWS Lambda | Cloud Run functions | Azure Functions | Runs code on a trigger, billed per invocation |
| Amazon S3 | Cloud Storage | Blob Storage | Object storage for unstructured data over HTTP |
| Amazon EBS | Persistent Disk | Azure Managed Disks | Block storage attached to one VM at a time |
| Amazon EFS | Filestore | Azure Files | A network file system mounted by many instances |
| S3 Glacier | Cloud Storage Archive class | Azure Archive storage tier | Cheapest tier, built for data you rarely read |
| Amazon RDS | Cloud SQL | Azure SQL Database | Managed relational databases, patched and backed up for you |
| Amazon DynamoDB | Firestore (+ Bigtable for wide-column) | Azure Cosmos DB | Managed NoSQL that scales horizontally |
| Amazon ElastiCache | Memorystore | Azure Managed Redis | A managed in-memory cache in front of a slower store |
| Amazon Redshift | BigQuery | Azure Synapse Analytics | A data warehouse for SQL analytics |
| Amazon VPC | VPC | Virtual Network (VNet) | The private network your resources live in |
| Elastic Load Balancing (ALB/NLB) | Cloud Load Balancing | Load Balancer / Application Gateway | Distributes traffic across backends, L4 and L7 |
| Amazon Route 53 | Cloud DNS | Azure DNS | Managed DNS hosting and resolution |
| Amazon CloudFront | Cloud CDN | Azure Front Door | Caches and serves content from edge locations |
| AWS Direct Connect | Cloud Interconnect | Azure ExpressRoute | A private dedicated link from your data center |
| NAT Gateway | Cloud NAT | Azure NAT Gateway | Outbound internet for private subnets, no inbound |
| AWS IAM | Cloud IAM | Microsoft Entra ID + Azure RBAC | Who can do what, to which resource |
| AWS KMS | Cloud KMS | Azure Key Vault (keys) | Manages encryption keys and the hardware behind them |
| AWS Secrets Manager | Secret Manager | Azure Key Vault (secrets) | Stores and rotates credentials and tokens |
| Amazon CloudWatch Logs | Cloud Logging | Azure Monitor Logs | Centralized log storage and search |
| Amazon CloudWatch Metrics | Cloud Monitoring | Azure Monitor Metrics | Time-series metrics and alerting |
| AWS X-Ray | Cloud Trace | Application Insights | Distributed tracing across services |
| AWS CodePipeline | Cloud Build + Cloud Deploy | Azure Pipelines | Automates build, test, and deploy stages |
| AWS CloudFormation | Infrastructure Manager / Terraform | ARM templates / Bicep | Native declarative infrastructure as code |
| GuardDuty + Inspector | Security Command Center | Microsoft Defender for Cloud | Finds threats and vulnerabilities across resources |
| AWS WAF | Cloud Armor | Azure Web Application Firewall | Filters malicious HTTP traffic at the edge |
| AWS Shield | Cloud Armor (DDoS protection) | Azure DDoS Protection | Absorbs large-scale denial-of-service traffic |
| AWS GovCloud (US) | Assured Workloads (Google Cloud Sovereign Cloud) | Azure Government | An isolated environment meeting government compliance regimes |

## The CLI in Brief

Auth with IAM Identity Center single sign-on (the current recommended path) or a long-lived access key pair:

```console
$ aws configure sso
```

```console
$ aws sso login --profile myprofile
```

Credentials and defaults live in `~/.aws/credentials` and `~/.aws/config`, organized into named **profiles**. Select one per command with `--profile <name>`, or export `AWS_PROFILE` for the whole shell session. `AWS_DEFAULT_REGION` sets the region the same way.

SSO sessions expire in hours and are the current recommended approach; long-lived access key pairs (`aws configure` with an access key ID and secret) still work and never expire on their own, which is exactly why they're the weaker choice: a leaked key pair is a standing liability until someone notices and rotates it. If you need to act as a role in another account, `aws sts assume-role` hands back temporary credentials for that role without a separate login.

Who am I, and which account am I actually in:

```console
$ aws sts get-caller-identity
```

List every region available to you:

```console
$ aws ec2 describe-regions --output table
```

List running instances with the fields that matter:

```console
$ aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
```

Tail a CloudWatch Logs group live:

```console
$ aws logs tail /my/log-group --follow
```

Pull this month's cost so far:

```console
$ aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2026-12-09 --granularity MONTHLY --metrics UnblendedCost
```

## Billing Gotchas

Two tools catch most of this before the invoice does: **AWS Budgets** sends an alert when spend or forecasted spend crosses a threshold you set, and **Cost Explorer** (the console view behind the `ce` CLI commands above) breaks spend down by service, account, or tag so you can see which of the five gotchas below is actually the culprit.

**Egress.** Data leaving AWS to the internet is billed per GB; data coming in is free. A public API or media-heavy service that never priced this out bleeds money quietly, every single month. CloudFront in front of the origin usually costs less than serving the same bytes directly from S3 or an ALB, because CDN egress is priced lower than origin egress; it's not just a latency win.

**NAT Gateway hours.** Each NAT Gateway bills hourly, in every AZ you deploy one, plus a per-GB processing charge on top. "One NAT Gateway per AZ for high availability" is the right call architecturally and the wrong call for a dev account that never needed the redundancy. VPC endpoints (for S3, DynamoDB, and other AWS services) route traffic to those services without touching a NAT Gateway at all, and are usually cheaper for anything talking only to other AWS services.

**Inter-AZ traffic.** Data transferred between Availability Zones in the same region costs $0.01/GB in each direction, so a single request-response pair that crosses zones costs about 2 cents per GB combined. Services spread across AZs for availability pay this on every call between them. Same-AZ traffic over private IPs is free, which is why latency-sensitive, chatty services are sometimes deliberately pinned to one AZ and accept the availability trade-off.

**Idle load balancers.** An ALB or NLB bills hourly, plus Load Balancer Capacity Units, whether or not it carries any traffic. Decommission the service behind it and forget to delete the load balancer, and it bills forever. A quarterly sweep for load balancers with zero or near-zero request count catches most of this.

**EBS snapshot sprawl.** Snapshots are incremental, but each one is billed for the blocks it references. An automated snapshot schedule with no lifecycle or retention policy accumulates thousands of old snapshots that nobody ever prunes. Amazon Data Lifecycle Manager automates retention (keep the last N, delete the rest) and is the usual fix once the pile is already large.

## When It Breaks

### Auth Expired or Invalid

Symptom: `An error occurred (ExpiredToken)` or `Unable to locate credentials`.

Re-authenticate an SSO session, since those tokens expire in hours:

```console
$ aws sso login --profile myprofile
```

Confirm who you actually are afterward:

```console
$ aws sts get-caller-identity
```

### Permission Denied

Symptom: `AccessDenied` or `UnauthorizedOperation` on a call that should work.

Confirm which identity you're actually using; a wrong profile is the single most common cause:

```console
$ aws sts get-caller-identity
```

If the identity looks right, the usual remaining cause is an explicit Deny somewhere above the account: a Service Control Policy at the OU or Organization level overrides any Allow your own IAM policy grants.

### Quota Exceeded

Symptom: `LimitExceededException`, `InsufficientInstanceCapacity`, or a creation call fails naming a limit.

Check current usage against the limit:

```console
$ aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A
```

Most soft limits can be raised without a human in the loop:

```console
$ aws service-quotas request-service-quota-increase --service-code ec2 --quota-code L-1216C47A --desired-value 50
```

### S3 Access Denied

Symptom: `AccessDenied` reading or writing an S3 object, even though the caller's IAM policy allows `s3:GetObject`.

S3 checks the bucket policy and the IAM policy independently; either one denying the action is enough to block it, and an explicit Deny in either one wins outright. Read the bucket policy first, since it's the one most often forgotten about:

```console
$ aws s3api get-bucket-policy --bucket my-bucket
```

If the bucket has **Block Public Access** settings enabled at the account or bucket level, those override even a bucket policy that explicitly allows public access; check them next:

```console
$ aws s3api get-public-access-block --bucket my-bucket
```

### API Throttling

Symptom: `ThrottlingException` or `Rate exceeded`, usually from a script making many calls in a tight loop.

This is not a quota problem; it's a per-second request rate limit on the API itself, separate from the resource limits above. Retry with exponential backoff, which every AWS SDK does by default; if you're calling the raw CLI in a loop, add your own sleep or batch the calls (`describe-instances` with multiple filters beats one call per instance).

### CloudFormation Stack Stuck

Symptom: a stack sits in `UPDATE_ROLLBACK_FAILED` and refuses both further updates and a clean rollback.

Read the events to find the resource that actually failed, which is usually a different resource than the one you changed:

```console
$ aws cloudformation describe-stack-events --stack-name my-stack --max-items 20
```

Skip the resource that can't roll back and let CloudFormation continue past it, which is the standard escape hatch for this state:

```console
$ aws cloudformation continue-update-rollback --stack-name my-stack --resources-to-skip <LogicalResourceId>
```

### Checking If It's Not You

The AWS Health Dashboard (in the console, scoped to your account) shows events actually affecting your resources. The public AWS Service Health Dashboard shows broader regional and service-wide incidents. If your support plan includes it, open a case through AWS Support; Business and Enterprise plans get faster response times than Basic.

## Cheat Sheet

| Task | Command |
| --- | --- |
| Authenticate (SSO) | `aws sso login --profile <profile>` |
| Who am I | `aws sts get-caller-identity` |
| List regions | `aws ec2 describe-regions --output table` |
| List instances | `aws ec2 describe-instances --query 'Reservations[].Instances[]' --output table` |
| Tail logs | `aws logs tail <log-group> --follow` |
| This month's cost | `aws ce get-cost-and-usage --time-period Start=<date>,End=<date> --granularity MONTHLY --metrics UnblendedCost` |
| Check a quota | `aws service-quotas get-service-quota --service-code <code> --quota-code <code>` |
| Simulate a policy | `aws iam simulate-principal-policy --policy-source-arn <arn> --action-names <action>` |
| Switch profile for one command | `aws <command> --profile <profile>` |
| Switch profile for the session | `export AWS_PROFILE=<profile>` |

## Sources

- [https://aws.amazon.com/products/](https://aws.amazon.com/products/) (AWS product listing, checked 2026-12-09)
- [https://aws.amazon.com/govcloud-us/](https://aws.amazon.com/govcloud-us/) (AWS GovCloud overview)
- [https://docs.aws.amazon.com/cli/latest/reference/ce/get-cost-and-usage.html](https://docs.aws.amazon.com/cli/latest/reference/ce/get-cost-and-usage.html) (Cost Explorer CLI reference)
- [https://aws.amazon.com/blogs/architecture/overview-of-data-transfer-costs-for-common-architectures/](https://aws.amazon.com/blogs/architecture/overview-of-data-transfer-costs-for-common-architectures/) (data transfer and cross-AZ pricing)
- [https://aws.amazon.com/about-aws/whats-new/2026/06/aws-transform-mgn-rebrand/](https://aws.amazon.com/about-aws/whats-new/2026/06/aws-transform-mgn-rebrand/) (AWS Application Migration Service rebrand, example of ongoing renames)
- [https://docs.aws.amazon.com/IAM/latest/UserGuide/](https://docs.aws.amazon.com/IAM/latest/UserGuide/) (IAM concepts and policy evaluation)
