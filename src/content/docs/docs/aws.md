---
title: "AWS Field Manual"
description: "AWS in plain words: how accounts, Regions and IAM fit together, the services you meet every week, the CLI, the bills that surprise you, and the same service on Google Cloud and Azure."
sidebar:
  label: "AWS"
  order: 84
---

Download the [AWS PDF](/field-manuals/aws.pdf) for offline use, the [EPUB](/field-manuals/epub/aws.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#aws-field-manual).

## About This Manual

This manual is for an engineer who knows one cloud, or none, and has to work on Amazon Web Services (AWS) today. It teaches the vocabulary and the shape of the platform so you can read an architecture diagram, a Terraform file ([the Terraform manual](/docs/terraform/)) or a colleague's sentence and know what each name means. It is not a step-by-step build guide for any one service. You need basic networking (subnets, CIDR ranges, NAT and DNS, covered in [the Networking manual](/docs/networking/)) and comfort in a shell. To set up a terminal, start at [Getting Started With the AWS CLI](#getting-started-with-the-aws-cli). If a command fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes). To read a diagram drawn for another cloud, use [The Same Service on Each Cloud](#the-same-service-on-each-cloud).

It was checked against AWS documentation, the AWS products page and AWS What's New on 2026-12-09, and the commands match AWS CLI version 2 (release 2.43.6, published 2026-12-09). AWS renames services often: AWS Application Migration Service became AWS Transform MGN in June 2026, and Amazon QuickSight became Amazon Quick Suite in October 2025 and is now AWS Quick. The core services here have kept their names for years, but check a service's own page before you write anything that has to stay correct.

## Purpose and Scope

AWS is a public cloud: you rent computing, storage, databases and networking from Amazon through an API, pay for what you use, and never touch the hardware. Every action, whether a click in the web console, a CLI command or a Terraform apply, becomes an authenticated API call to a service endpoint such as `ec2.us-east-1.amazonaws.com`.

Three ideas carry the rest of this manual. An **account** is the container that owns resources and receives the bill. A **Region** is the geographic location where those resources run. **IAM** (Identity and Access Management) decides which identity may call which API on which resource. For example, "create a virtual machine" means: in account 111122223333, in Region `eu-west-1`, an IAM role that is allowed `ec2:RunInstances` calls the EC2 API. The figure follows that call from your terminal to a running instance.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/aws-light.svg" alt="One AWS API call that creates a virtual machine in account 111122223333. 1: the AWS CLI on your machine asks the regional AWS STS endpoint to assume a role and gets temporary credentials. 2: the CLI signs a RunInstances call with those credentials and sends it over HTTPS to the regional EC2 endpoint in eu-west-1. 3: the endpoint asks IAM, a global service, whether the role's policies and any SCP allow the call. 4: if they do, EC2 launches the instance in one Availability Zone, eu-west-1a. A second zone, eu-west-1b, is a separate Availability Zone in the same Region where you can run a copy to survive the loss of the first." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/aws-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Notice that the CLI never sends a password: it trades its sign-in for temporary credentials from STS, and the regional EC2 endpoint checks those against IAM before it creates anything. Global services such as IAM serve every Region, while the instance lives in a single Availability Zone.</figcaption>
</figure>

If you know Google Cloud or Azure, the account plays the role of a Google Cloud project or an Azure subscription. The [Google Cloud manual](/docs/gcp/) and the [Azure manual](/docs/azure/) cover those platforms, and the service map near the end of this manual lines up all three.

## AWS Account and Region Structure

Every AWS resource belongs to exactly one account, so start with accounts. This section then covers how accounts are grouped, where resources run, how access is granted, and how you name and label resources.

### Accounts and AWS Organizations

An **account** is the main isolation boundary. It has its own bill, its own service quotas (limits on how much of each resource you can create), and its own **blast radius**: how far the damage spreads when something goes wrong. The boundary holds only as far as cross-account access allows: a leaked credential still reaches every other account whose roles trust it or whose resource policies allow it, as [Work in Another Account by Assuming a Role](#work-in-another-account-by-assuming-a-role) shows. Most teams still use many accounts, so a mistake in one account stays there unless access to the others was granted: one for shared networking, one per environment, and often one per team or workload.

**AWS Organizations** ties accounts together. An organization has one **root**, under which you create **organizational units (OUs)**, folders that hold accounts. **Service control policies (SCPs)** attach to the root, an OU or an account and set the maximum permissions any IAM user or role in the affected accounts can have. SCPs never grant access; they only limit it. For example, an SCP on the production OU can deny every action outside two approved Regions, and no IAM policy inside those accounts can override it. SCPs do not apply to the management account, the account that owns the organization, which is one more reason to run nothing there.

### Landing Zones

A **landing zone** is a standard account layout plus baseline guardrails, so a new account does not start empty and unprotected. Most organizations with more than a few accounts build one with **AWS Control Tower** or an equivalent tool. You often hear "the landing zone" or "the account vending machine" (the process that creates a new, preconfigured account on request) before you hear the product name. A typical layout has:

- A **management account** that owns billing and Organizations, and runs no workloads.
- A **log archive account** that receives logs from every other account: CloudTrail (the record of API calls) and AWS Config (the record of resource configuration changes). Because the logs leave the account that produced them, no account can change its own audit trail.
- A **security tooling** (or audit) account that runs threat detection tools such as GuardDuty and Security Hub, with read access across the organization. The [Security](#security) section describes those tools.
- One account per environment (development, staging, production), sometimes per team as well.

### Regions and Availability Zones

A **Region** is an independent geographic area such as `us-east-1` or `eu-west-1`. Each Region contains several **Availability Zones (AZs)**: isolated groups of one or more data centers, each with redundant power, networking and connectivity, three or more in most Regions. Spread replicas across AZs so the loss of one zone does not take down the workload. AZ names add a letter to the Region name, such as `eu-west-1a`.

Services exist at three levels:

- **Global**: one instance for the whole account, such as IAM, Route 53 and CloudFront.
- **Regional**: most services. A resource created in one Region does not appear in another.
- **Zonal**: some resources live in exactly one AZ, such as an EBS volume or a running EC2 instance.

Spreading a workload across AZs is how you survive the loss of one data center. If a resource seems to be missing, first check that the CLI or console is set to the Region where you created it.

### IAM: Who Can Call Which API

IAM works in policies, not in permissions you switch on one by one. A **policy** is a JSON document of `Allow` and `Deny` statements. Each statement names actions (API calls such as `s3:GetObject`) and resources. This identity policy lets its holder read objects in one bucket:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::example-bucket/*"
    }
  ]
}
```

A policy attaches to an identity (a user, group or role) or to a resource such as an S3 bucket. Everything is denied by default, and an explicit `Deny` anywhere (an identity policy, a resource policy or an SCP) wins over any `Allow`. A **permissions boundary** is an optional policy on a user or role that sets the maximum the identity's own policies can grant, in the same way an SCP does for a whole account.

People and services get access through **roles**. A role has policies but no password or long-lived key. You **assume** a role through **AWS STS** (Security Token Service), which returns temporary credentials that expire, usually within an hour. Workloads use roles too: an EC2 instance profile, a Lambda execution role, or EKS Pod Identity for Kubernetes pods. Long-lived IAM user access keys are the exception, not the pattern.

### Resource Names (ARNs)

Policies, CLI commands and error messages identify resources by their **ARN** (Amazon Resource Name), a string that names a resource uniquely across AWS. The general form is `arn:<partition>:<service>:<region>:<account-id>:<resource>`. Two examples:

- `arn:aws:iam::111122223333:role/deploy` is the role `deploy` in account 111122223333. The Region field is empty because IAM is global.
- `arn:aws:s3:::example-bucket` is a bucket. The Region and account fields are empty because bucket names are unique within a partition.

The **partition** is a group of Regions with its own separate identity system. Commercial AWS is `aws`; the isolated government Regions use `aws-us-gov` (see [Government and Sovereign Clouds](#government-and-sovereign-clouds)).

### Tags

Most resources accept **tags**: key-value pairs such as `team=payments` or `env=prod`. You use them for cost allocation, automation and conditions in IAM policies. A resource with no tags is invisible to cost reports that split spend by team or project, so consistent tagging usually decides whether a monthly bill is readable.

## Getting Started With the AWS CLI

The AWS CLI (command line interface) is how you explore an account from a terminal, and the rest of this manual uses it. This section installs it, signs you in, and shows the commands you run every day. [The AWS CLI manual](/docs/aws_cli/) covers the tool in depth: pinning, profiles, output, scripting and its errors.

### Install and Check the CLI

Install version 2 by following the [official installation guide](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) for your platform, then confirm the version. The output starts with `aws-cli/2.`:

```console
$ aws --version
```

### Sign In With IAM Identity Center

The recommended sign-in path for people is **IAM Identity Center** single sign-on (SSO): you sign in once in a browser and the CLI receives temporary credentials. Create a named profile that points at your organization's sign-in portal:

```console
$ aws configure sso
```

The command asks for a session name, your portal's start URL (it looks like `https://<portal>.awsapps.com/start`), the Region where Identity Center runs, and the registration scopes (accept the default). It then opens a browser to sign in, lists the accounts and roles you can use, and asks for a default Region, an output format and a profile name.

Sign in with that profile on later days. The CLI opens a browser and caches the temporary credentials:

```console
$ aws sso login --profile <profile>
```

The Identity Center sign-in lasts 8 hours by default. An administrator can set it anywhere from 15 minutes to 90 days. When it ends, commands fail with a message that the SSO session has expired or that the token refresh failed. Run `aws sso login` again to continue.

Two other sign-in paths exist. Recent CLI releases add `aws login`, which reuses your AWS Management Console sign-in to fetch temporary credentials for local development. Long-lived access keys (`aws configure` with an access key ID and secret) still work, but they never expire on their own, so a leaked key stays dangerous until someone notices and rotates it.

### Profiles, Regions and Config Files

Settings live in two files, organized into named **profiles**: `~/.aws/config` holds profiles and Regions, and `~/.aws/credentials` holds long-lived keys if you use any. `aws configure sso` writes entries like these to `~/.aws/config`:

```ini
[profile dev]
sso_session = example-sso
sso_account_id = 111122223333
sso_role_name = ReadOnly
region = eu-west-1
output = json

[sso-session example-sso]
sso_start_url = https://<portal>.awsapps.com/start
sso_region = us-east-1
sso_registration_scopes = sso:account:access
```

Pick a profile for one command with `--profile <profile>`, or export `AWS_PROFILE` for the whole shell. `AWS_REGION` (or the older `AWS_DEFAULT_REGION`) sets the Region the same way, and `--region` sets it for one command. `--output` chooses `json`, `text`, `table` or `yaml` output.

### Work in Another Account by Assuming a Role

To act in another account, you assume a role there. The easiest way is a profile that names the role and the profile whose credentials request it. Add this to `~/.aws/config`; the CLI then assumes the role and refreshes the credentials for you:

```ini
[profile prod-admin]
role_arn = arn:aws:iam::<account-id>:role/<role-name>
source_profile = dev
region = eu-west-1
```

For a one-off script, `aws sts assume-role` returns the temporary credentials directly:

```console
$ aws sts assume-role --role-arn arn:aws:iam::<account-id>:role/<role-name> --role-session-name <your-name>
```

The role's **trust policy** must allow your identity to assume it. If it does not, the call fails with `AccessDenied` for `sts:AssumeRole`.

### Everyday Commands

Check which identity and account you are using. Run this first whenever something behaves in a way you do not expect:

```console
$ aws sts get-caller-identity
```

List the Regions enabled for your account:

```console
$ aws ec2 describe-regions --output table
```

List instances with only the fields you need. The `--query` option takes a JMESPath expression (a small query language for JSON) that trims the output:

```console
$ aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
```

Follow a CloudWatch Logs log group live:

```console
$ aws logs tail <log-group> --follow
```

Pull the month's cost so far. The end date is exclusive (the report stops before that day), so set it to tomorrow to include today. This example runs on 2026-12-09. `UnblendedCost` is the cost at the rate charged for each item of usage. Each Cost Explorer API request costs USD 0.01:

```console
$ aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2026-12-10 --granularity MONTHLY --metrics UnblendedCost
```

With the CLI working, the next sections describe the services you meet most, grouped by the job they do.

## Compute

Compute is where your code runs. Pick the service by how much of the machine you want to manage.

**Amazon EC2 (Elastic Compute Cloud)**
On-demand virtual machines, called instances, sized by instance type (CPU, memory, network, sometimes GPU). The baseline compute unit. Use it when you need control of the operating system and runtime, or for a workload that does not fit a managed platform.

**EC2 Auto Scaling**
Adds and removes EC2 instances to match load or a schedule, within a group you define. It pairs with a launch template so new instances come up configured the same way.

**EC2 Spot Instances**
Spare EC2 capacity sold at a large discount. AWS can reclaim it at any time. EC2 normally sends a two-minute warning before it stops or terminates a Spot Instance, but the notice is best effort, and hibernation starts immediately with no warning. Design for abrupt loss and save progress during normal operation instead of waiting for the notice. Use it for batch jobs, CI runners and anything stateless that tolerates being stopped mid-run. Never use it for a database or for a job that cannot save its progress and resume.

**Savings Plans and Reserved Instances**
Lower prices in exchange for a one-year or three-year commitment. A Savings Plan commits to a steady amount of compute spend per hour; Compute Savings Plans also cover Fargate and Lambda. A Reserved Instance commits to a specific instance configuration. Buy them for the baseline load that runs all the time, and leave the variable part On-Demand or on Spot.

**AWS Graviton**
AWS's own Arm-based processors, offered as instance types across EC2, RDS and Lambda and usually cheaper per unit of performance than the equivalent x86 instance. Choose it for new workloads unless a dependency requires x86.

**EC2 Dedicated Hosts and AWS Outposts**
A Dedicated Host is a physical server reserved for your instances, usually for software licensed by physical core. Outposts puts AWS hardware and APIs in your own data center for workloads that must stay on premises but should look like AWS.

**AWS Batch**
Queues and runs batch jobs on EC2, Spot or Fargate capacity that it provisions and scales for you. Use it for large parallel jobs such as rendering or simulations when you do not want to run a scheduler yourself.

**AWS Systems Manager Session Manager**
Opens a shell on an instance through the AWS API, with no SSH key, no open inbound port and no public IP address. The instance needs the SSM Agent (preinstalled on Amazon Linux and many other AWS images) and an instance profile that allows Systems Manager. It also needs outbound HTTPS access to the Systems Manager endpoints, through a NAT gateway or VPC endpoints. Your workstation needs the Session Manager plugin for the CLI. Start a session:

```console
$ aws ssm start-session --target <instance-id>
```

## Containers and Kubernetes

Containers package an application with its dependencies; these services store, schedule and run them. [The Kubernetes manual](/docs/kubernetes/) covers Kubernetes itself.

**Amazon EKS (Elastic Kubernetes Service)**
A managed Kubernetes control plane: AWS runs etcd and the API server. You run the worker nodes as EC2 instances, let EKS manage them, or use Fargate. Write a `kubectl` configuration entry for a cluster:

```console
$ aws eks update-kubeconfig --name <cluster-name> --region <region>
```

**Amazon ECS (Elastic Container Service)**
AWS's own, simpler container orchestrator. It uses tasks and services instead of pods and deployments. Use it when you want containers on AWS without taking on Kubernetes.

**Amazon ECR (Elastic Container Registry)**
Stores and scans container images. EKS and ECS pull from it with IAM permissions, so you manage no registry passwords.

**AWS Fargate**
Serverless compute for containers under ECS or EKS. You set CPU and memory for a task and AWS runs it without you provisioning or patching a node.

## Serverless Functions

Functions run small pieces of code in response to events, with no server for you to keep running.

**AWS Lambda**
Runs your code on a trigger (an HTTP request, a queue message, a schedule, an S3 upload) and bills per request and execution time. The longest one invocation can run depends on how the function runs and how it is called: the general function timeout quota is 30 minutes, and functions on Lambda Managed Instances can run up to 90 minutes for asynchronous and most event source mapping invocations. Check the Lambda quotas page for your function's mode before you design around a number. A function that has been idle pays a **cold start** on its next call: a delay while AWS prepares a new environment to run it. Use Lambda for event-driven code that connects services, and for APIs with sudden, uneven traffic.

**Amazon API Gateway**
Puts a managed HTTP API in front of Lambda functions or any backend: routing, throttling, authentication and request validation without a web server of your own. It is the usual entry point for a Lambda-based API.

## Storage

Storage comes in three shapes: objects over HTTP, block devices for one machine, and shared file systems. [The Object Storage manual](/docs/object_storage/) teaches the S3 model and its command-line tools in depth.

**Amazon S3 (Simple Storage Service)**
Object storage for files, backups, logs, static sites and datasets. You address it over HTTP, not as a file system; capacity is effectively unlimited, and you pay per GB stored and per request.

**S3 Glacier storage classes**
The archive classes of S3 for data you rarely read: Glacier Instant Retrieval (millisecond reads), Glacier Flexible Retrieval (minutes to hours) and Glacier Deep Archive (hours). Lower storage prices come with retrieval fees and minimum storage durations. Do not confuse them with the original standalone Amazon Glacier vault service, which stopped accepting new customers on 2025-12-15; new archives belong in the S3 storage classes.

**Amazon EBS (Elastic Block Store)**
Block storage volumes that attach to an EC2 instance, like a virtual disk. Use it for a database's data directory or anything that needs a real file system with low latency. A volume lives in one AZ, and attaches only to an instance in that AZ.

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

You define the network for resources such as EC2 instances and most database deployments: a VPC, described below. Other managed services, Lambda among them, run in networks AWS operates and expose service endpoints; whether they can reach into your VPC privately depends on the service. The concepts (CIDR, routing, NAT) are in [the Networking manual](/docs/networking/); this section gives the AWS names.

**Amazon VPC (Virtual Private Cloud)**
Your private, isolated network in one Region: subnets (each in one AZ), route tables and gateways. Each Region of a new account has a **default VPC** with a public subnet in each AZ, so a resource you launch without choosing a network lands there. Two firewall layers apply. **Security groups** are stateful and attach to individual resources, so return traffic is allowed automatically. **Network ACLs** are stateless and attach to a subnet, so you must allow both directions. Most teams filter with security groups and leave network ACLs at their permissive default.

**Internet gateway**
Connects a VPC to the internet. A **public subnet** is a subnet whose route table sends `0.0.0.0/0` to an internet gateway; a **private subnet** has no such route. An instance in a public subnet also needs a public IP address to be reachable from the internet.

**NAT gateway**
Lets resources in a private subnet reach the internet outbound (for updates and API calls) without a public IP address of their own. Nothing on the internet can open a connection back in through it.

**Elastic Load Balancing**
Spreads traffic across backends. The Application Load Balancer (ALB) works at Layer 7: HTTP, with host and path routing. The Network Load Balancer (NLB) works at Layer 4: TCP and UDP, very high throughput, static IP addresses. The Classic Load Balancer is the previous generation; do not start new work on it.

**Amazon Route 53**
Managed DNS: public and private hosted zones, health checks, routing policies (latency, geolocation, weighted) and domain registration.

**Amazon CloudFront**
A content delivery network (CDN) that caches and serves content from edge locations near users, in front of S3, a load balancer or any origin.

**AWS Direct Connect**
A private, dedicated link from your data center into AWS that bypasses the public internet. Use it when a VPN is not fast or stable enough, or compliance requires it.

**AWS Transit Gateway**
A hub that connects many VPCs, and on-premises networks over Direct Connect or VPN, without a full mesh of peering connections. Use it once more than a few VPCs need to reach each other.

**AWS PrivateLink**
Private access to one specific service, yours or a vendor's, through an endpoint in your VPC, with no traffic on the public internet and no IP range coordination. Use it to reach a service, not to join whole networks.

## Identity and Secrets

[IAM: Who Can Call Which API](#iam-who-can-call-which-api) explains IAM itself. The services in this section hold the keys, secrets and certificates your workloads use. [The Secrets manual](/docs/secrets/) covers secret handling across tools.

**AWS IAM Identity Center**
The sign-in service for people. It connects to your identity provider (or holds users itself) and gives each person roles in the accounts they need. The CLI uses it through `aws sso login`, as shown in [Sign In With IAM Identity Center](#sign-in-with-iam-identity-center).

**AWS KMS (Key Management Service)**
Creates and controls encryption keys, protected by hardware security modules. Most storage services (S3, EBS, RDS) take a KMS key ID and encrypt with it transparently. Every KMS key has its own **key policy**. An IAM policy can grant access to a key only when the key policy allows IAM policies to do so. The default key policy allows it; a custom key policy may not.

**AWS Secrets Manager**
Stores credentials, API keys and tokens, with built-in rotation for RDS and some other services. Use it whenever a secret must be rotated or audited, instead of an environment variable or a config file.

**AWS Systems Manager Parameter Store**
Stores configuration values and secrets, more cheaply than Secrets Manager and without built-in rotation. Use it for configuration and for secrets that do not rotate.

**AWS Certificate Manager (ACM)**
Issues and renews public TLS certificates at no charge for use with integrated services such as ALB, CloudFront and API Gateway. [The TLS Certificates manual](/docs/tls_certificates/) explains certificates and chains.

## Observability

These services tell you what your systems are doing and who changed what. [The Observability manual](/docs/observability/) covers the practice, and [the OpenTelemetry manual](/docs/opentelemetry/) covers instrumentation.

**Amazon CloudWatch Logs**
Central log storage and search for Lambda, ECS, EC2 (with the CloudWatch agent) and most managed services. Logs are kept in **log groups**. By default, a log group keeps its data forever; see [CloudWatch Logs Kept Forever](#cloudwatch-logs-kept-forever) for what that costs.

**Amazon CloudWatch metrics and alarms**
Time-series metrics (CPU, request count, your own application metrics) and alarms that notify a team or trigger scaling.

**AWS X-Ray**
Distributed tracing: follows one request across Lambda, API Gateway and backend services so you can see where the time went. AWS now recommends instrumenting with OpenTelemetry (through the AWS Distro for OpenTelemetry) rather than the X-Ray SDKs and daemon, which entered maintenance mode on 2026-02-25 and reach end of support on 2027-02-25. The X-Ray service itself stays supported.

**AWS CloudTrail**
A record of API calls made in your account: who called what, from where and when. CloudWatch Logs carries application and system output; CloudTrail is the audit trail for control-plane actions, and the first place to look when you ask "who did this?". With no setup, CloudTrail **event history** keeps the last 90 days of management events (actions that create, change or delete resources) in each Region, at no charge. To keep events longer, or to collect them from every account, create a **trail** that writes them to S3, usually in the log archive account.

## Delivery

Delivery services build, test and deploy your code. [The Pipelines manual](/docs/pipelines/) covers CI/CD design and [the Terraform manual](/docs/terraform/) covers infrastructure as code.

**AWS CodePipeline, CodeBuild and CodeDeploy**
CodePipeline chains build, test and deploy stages; CodeBuild runs the build and test steps; CodeDeploy rolls the result out. Many teams use them with Git hosted elsewhere. **AWS CodeCommit**, AWS's own Git hosting, closed to new customers in July 2024 and returned to full general availability on 2025-11-24, so you will meet both "CodeCommit is deprecated" and current CodeCommit setups.

**AWS CloudFormation**
AWS's native infrastructure as code: you describe resources in JSON or YAML and CloudFormation creates, updates or deletes them to match. A set of resources that CloudFormation manages together is a **stack**. Teams with resources on several clouds usually use Terraform instead, and meet CloudFormation underneath AWS features and tools that generate it.

## Let a CI Pipeline Deploy Without Stored Keys

A pipeline that deploys to AWS needs credentials. The safe pattern stores no AWS key in the CI system at all. Instead, the CI system issues the job a short-lived **OIDC token** (OpenID Connect, a signed statement of which repository and branch the job runs for). AWS STS checks that token and returns temporary credentials for a role. This section sets up the AWS side for GitHub Actions; [Actions: Secrets, Environments and OIDC Cloud Logins](/docs/pipelines/#actions-secrets-environments-and-oidc-cloud-logins) in the Pipelines manual covers the workflow side.

First, register GitHub as an OIDC identity provider in the account, once per account. AWS verifies GitHub's certificate against its own list of trusted certificate authorities, so you do not need a thumbprint:

```console
$ aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com
```

Next, write a trust policy that lets only one repository and branch assume the role. Save it as `trust.json`. The `sub` (subject) condition is what stops any other repository from using the role:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<account-id>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:<owner>/<repo>:ref:refs/heads/main"
        }
      }
    }
  ]
}
```

Create the role with that trust policy:

```console
$ aws iam create-role --role-name <role-name> --assume-role-policy-document file://trust.json
```

Attach the permissions the pipeline needs, and no more:

```console
$ aws iam attach-role-policy --role-name <role-name> --policy-arn <policy-arn>
```

The workflow then uses the official `aws-actions/configure-aws-credentials` action with the role's ARN. A job that runs in a GitHub environment, for a tag, or for a pull request sends a different `sub` value, so the trust policy must list each form you deploy from. If the login fails with `Not authorized to perform sts:AssumeRoleWithWebIdentity`, compare the token's `sub` with the policy as described in [the Pipelines manual](/docs/pipelines/#cloud-login-fails-with-not-authorized-oidc).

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
Absorbs distributed denial-of-service (DDoS) traffic. Shield Standard is automatic and free for every account; Shield Advanced adds larger-scale protection and access to a response team, for a fee.

## Government and Sovereign Clouds

Some public-sector workloads must run in an environment with extra controls over where data lives and who operates the infrastructure.

**AWS GovCloud (US)**
Two Regions, AWS GovCloud (US-East) and AWS GovCloud (US-West), that are physically and logically isolated from commercial AWS and operated by US citizens on US soil. Account holders must pass a screening of US person status. AWS positions them for controlled unclassified information and regimes such as FedRAMP High, ITAR and DoD Impact Level 5. GovCloud is a separate partition (see [Resource Names (ARNs)](#resource-names-arns)): it has its own accounts, credentials, endpoints and ARNs (`arn:aws-us-gov:...`), and fewer services than commercial AWS.

## Charges That Surprise You

Most unexpected bills come from a few patterns. Two tools catch them early: **AWS Budgets** alerts when actual or forecast spend crosses a threshold you set, and **Cost Explorer** (the console view behind the `ce` CLI commands) breaks spend down by service, account or tag. Set a budget in every account on the first day.

### Data Leaving AWS (Egress)

Data leaving AWS for the internet is billed per GB; data coming in is free. A public API or media service that did not plan for this cost pays it every month. Data transfer from AWS origins to CloudFront is free, so serving through CloudFront often costs less than serving the same bytes straight from S3 or a load balancer.

### NAT Gateway Hours and Processing

Each NAT gateway bills per hour in every AZ where you deploy one, plus a per-GB processing charge. With zonal NAT gateways, route each AZ through its own gateway in production, so one zone's failure does not cut off the others. A newer regional availability mode gives one NAT gateway resource that expands across the AZs where your workloads run; compare availability, routing and cost for each mode before you choose. In a development account, it is often a cost you do not need. Gateway VPC endpoints for S3 and DynamoDB carry that traffic with no NAT gateway and no endpoint charge, and interface endpoints cover other AWS services.

### Traffic Between Availability Zones

Data between AZs in the same Region is charged on both sides: once as it leaves one resource and again as it arrives at the other. Many cross-AZ paths pay this, but exceptions depend on the service: for example, replication traffic for an RDS Multi-AZ deployment is free. Same-AZ traffic over private IP addresses is free. Price the actual client, load balancer, replica and storage paths before you change an availability design to save transfer costs.

### Idle Load Balancers

An ALB or NLB bills per hour plus capacity units, whether or not it carries traffic. If you delete the service behind it but not the load balancer, it bills until someone notices. A regular check for load balancers with near-zero request counts catches most of this.

### Old EBS Snapshots Kept Forever

Snapshots are incremental, but each is billed for the blocks it still references. A snapshot schedule with no retention policy collects thousands of old snapshots. **Amazon Data Lifecycle Manager** applies retention rules (keep the last N, delete the rest) and is the usual fix.

### CloudWatch Logs Kept Forever

A new log group keeps its data indefinitely, and you pay for every GB stored. A busy service that logs for years builds a large, steady storage charge. List the log groups that have no retention setting:

```console
$ aws logs describe-log-groups --query 'logGroups[?!retentionInDays].logGroupName' --output text
```

Set a retention period on each one. Warning: CloudWatch Logs deletes events older than the new period, so export anything you must keep first:

```console
$ aws logs put-retention-policy --log-group-name <log-group> --retention-in-days 30
```

## The Same Service on Each Cloud

This table maps each AWS service to its closest Google Cloud and Azure counterparts, row for row the same as the tables in the Google Cloud and Azure manuals. Use it when you read a diagram or document written for another cloud. The matches are by job, not by feature: two services in one row can differ a great deal in detail.

| AWS | Google Cloud | Azure | What it does |
| --- | --- | --- | --- |
| Account | Project | Subscription | The basic boundary for billing, quotas and isolation |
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

## Failure Modes and Fixes

Most AWS failures come with an error code in the message. Find the code or the symptom below. In almost every case, the first command to run is `aws sts get-caller-identity`, which shows the identity and account the CLI is using.

### Expired Token or No Credentials

Symptom: `An error occurred (ExpiredToken)`, `The SSO session associated with this profile has expired or is otherwise invalid`, `Token has expired and refresh failed`, or `Unable to locate credentials`.

The usual cause is an SSO session that ran out. The next most common is a shell with no profile selected, and the third is old access key environment variables that override your profile. Show where the CLI looks for credentials and which source it found. The `Type` column names the source, for example `env` for environment variables:

```console
$ aws configure list
```

If the session ran out, sign in again:

```console
$ aws sso login --profile <profile>
```

Then confirm which identity the CLI now uses:

```console
$ aws sts get-caller-identity
```

If you get `Unable to locate credentials`, check that `AWS_PROFILE` is set or pass `--profile`. If `aws configure list` shows `env` but you meant to use a profile, run `unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN`; those variables take precedence over the profile in `AWS_PROFILE`.

### Access Denied on a Call That Should Work

Symptom: `AccessDenied` or `UnauthorizedOperation`.

The most common cause is the wrong identity, from the wrong profile or account. Check it first:

```console
$ aws sts get-caller-identity
```

Some EC2 errors include an `Encoded authorization failure message`. Decode it to see which action and which resource were denied. The caller needs permission for `sts:DecodeAuthorizationMessage`:

```console
$ aws sts decode-authorization-message --encoded-message <encoded-message> --query DecodedMessage --output text
```

If the identity is right, test whether its policies allow the action. The simulator evaluates the role's identity policies, its permissions boundary and any SCPs that apply, and reports which one decided:

```console
$ aws iam simulate-principal-policy --policy-source-arn <role-arn> --action-names ec2:RunInstances
```

If the simulation allows the action and the real call still fails, look at the two policy types the simulator does not check for you. The first is the resource policy on the target, such as a bucket policy or a KMS key policy. The second is a **resource control policy (RCP)**: an AWS Organizations policy that limits what anyone can do to resources in the affected accounts. The simulator does not support RCPs. Recent error messages often name the policy type that denied the request.

### Create Fails With a Limit or Capacity Error

Symptom: `LimitExceededException`, `VcpuLimitExceeded`, `InsufficientInstanceCapacity`, or a create call that names a quota.

A quota is a per-account, per-Region limit that you can raise; a capacity error means AWS itself has no spare hardware. If you do not know the quota code, list the quotas for the service with their codes and current values:

```console
$ aws service-quotas list-service-quotas --service-code ec2 --query 'Quotas[].[QuotaCode,QuotaName,Value]' --output table
```

Check the applied value of one quota. Quota `L-1216C47A` is the vCPU limit for running On-Demand standard instances (the A, C, D, H, I, M, R, T and Z families):

```console
$ aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A
```

Request an increase. Many requests are approved automatically; larger ones go to AWS Support:

```console
$ aws service-quotas request-service-quota-increase --service-code ec2 --quota-code L-1216C47A --desired-value 64
```

`InsufficientInstanceCapacity` is different: AWS has no spare capacity for that instance type in that AZ right now. A quota increase does not help. Try another AZ or instance type, or retry later.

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

### Connection to an EC2 Instance Times Out

Symptom: SSH, HTTP or any other connection to an instance hangs and then times out. A timeout, rather than `Connection refused`, means a network layer dropped the packets before they reached the instance's software.

The causes, most likely first: the security group has no inbound rule for your port and source address; the instance has no public IP address or sits in a private subnet; a network ACL blocks the traffic. Show the instance's public IP, subnet and security groups:

```console
$ aws ec2 describe-instances --instance-ids <instance-id> --query 'Reservations[].Instances[].[PublicIpAddress,SubnetId,SecurityGroups[].GroupId]' --output json
```

Read the inbound rules of each security group:

```console
$ aws ec2 describe-security-groups --group-ids <security-group-id> --query 'SecurityGroups[].IpPermissions'
```

Check the subnet's route table for a `0.0.0.0/0` route to an internet gateway (`igw-...`). If this returns nothing, the subnet uses the VPC's main route table:

```console
$ aws ec2 describe-route-tables --filters Name=association.subnet-id,Values=<subnet-id>
```

Add the missing inbound rule to the security group. If the instance has no public IP address or its subnet has no route to an internet gateway, do not open it to the internet; put a load balancer in front of it instead. To reach an instance in a private subnet without opening any port, use Session Manager, described in [Compute](#compute).

### Calls Fail With Throttling

Symptom: `ThrottlingException`, `Throttling` or `Rate exceeded`, usually from a script that makes many calls in a loop with no pause between them.

This is a per-second request-rate limit on the API, separate from the resource quotas above. AWS SDKs and the CLI retry with exponential backoff by default. If a loop still fails, slow it down, or batch the work: one `describe-instances` call with filters is better than one call per instance. The CLI retry behavior is set by `retry_mode` and `max_attempts` in `~/.aws/config`. For example, this profile makes up to 10 attempts in total, counting the first request, and slows its own request rate when AWS throttles it:

```ini
[profile <profile>]
retry_mode = adaptive
max_attempts = 10
```

### A Resource Changed or Disappeared and You Need to Know Who Did It

Symptom: an instance was terminated, a security group rule changed, or a bucket policy is different, and nobody remembers doing it.

CloudTrail event history records every management API call in the last 90 days, in the Region where the call happened. Search by the API action. This finds recent `TerminateInstances` calls; the output names the identity, the time and the source IP address of each call:

```console
$ aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=TerminateInstances --max-results 20
```

To search by the resource instead, use `AttributeKey=ResourceName,AttributeValue=<resource-id>`. Run the search in the Region of the resource; global services such as IAM record their events in `us-east-1`. For events older than 90 days, query the trail's files in the log archive account.

### The Bill Jumped and You Need to Know Why

Symptom: a Budgets alert fires, or the monthly bill is much higher than the month before.

Break the month's cost down by service per day; a sudden step in one service usually points at the cause. Set the dates as in [Everyday Commands](#everyday-commands):

```console
$ aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2026-12-10 --granularity DAILY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE
```

Then match the service against [Charges That Surprise You](#charges-that-surprise-you). NAT gateway charges, EBS volumes and snapshots, and most EC2 data transfer appear under `EC2 - Other`, not under a service of their own.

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

### Several Services Fail at Once: Check AWS Health

Symptom: calls that worked an hour ago fail across several services or accounts, with server errors (`5xx`, `InternalError`, `ServiceUnavailable`) rather than permission errors.

The AWS Health Dashboard shows two views: events affecting your own account's resources, and the public service health for every Region at `https://health.aws.amazon.com/health/status`. Check your account view first, because an event can affect your resources without appearing on the public page. If your support plan includes it, open a case with AWS Support; higher plans get faster response times.

## Quick Reference

| Task | Command |
| --- | --- |
| Check the CLI version | `aws --version` |
| Set up an SSO profile | `aws configure sso` |
| Sign in (SSO) | `aws sso login --profile <profile>` |
| Who am I | `aws sts get-caller-identity` |
| Show where credentials come from | `aws configure list` |
| Use a profile for one command | `aws <command> --profile <profile>` |
| Use a profile for the shell | `export AWS_PROFILE=<profile>` |
| Assume a role once | `aws sts assume-role --role-arn <role-arn> --role-session-name <name>` |
| List enabled Regions | `aws ec2 describe-regions --output table` |
| List instances | `aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table` |
| Shell on an instance, no SSH | `aws ssm start-session --target <instance-id>` |
| Configure `kubectl` for EKS | `aws eks update-kubeconfig --name <cluster-name> --region <region>` |
| Follow logs | `aws logs tail <log-group> --follow` |
| Find log groups kept forever | `aws logs describe-log-groups --query 'logGroups[?!retentionInDays].logGroupName' --output text` |
| Set log retention | `aws logs put-retention-policy --log-group-name <log-group> --retention-in-days 30` |
| Month-to-date cost | `aws ce get-cost-and-usage --time-period Start=<yyyy-mm-01>,End=<tomorrow> --granularity MONTHLY --metrics UnblendedCost` |
| Cost per service per day | `aws ce get-cost-and-usage --time-period Start=<yyyy-mm-01>,End=<tomorrow> --granularity DAILY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE` |
| Simulate a policy | `aws iam simulate-principal-policy --policy-source-arn <arn> --action-names <action>` |
| Decode an EC2 denial | `aws sts decode-authorization-message --encoded-message <encoded-message> --query DecodedMessage --output text` |
| Find who made a change | `aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=<action>` |
| List quotas and codes | `aws service-quotas list-service-quotas --service-code <code>` |
| Check a quota | `aws service-quotas get-service-quota --service-code <code> --quota-code <code>` |
| Request a quota increase | `aws service-quotas request-service-quota-increase --service-code <code> --quota-code <code> --desired-value <n>` |
| Read a bucket policy | `aws s3api get-bucket-policy --bucket <bucket>` |
| Read stack events | `aws cloudformation describe-stack-events --stack-name <stack> --max-items 20` |

| Setting | Where | Meaning |
| --- | --- | --- |
| `AWS_PROFILE` | Environment | Profile for every command in the shell |
| `AWS_REGION` | Environment | Region for every command in the shell |
| `role_arn`, `source_profile` | `~/.aws/config` | Profile that assumes a role in another account |
| `retry_mode`, `max_attempts` | `~/.aws/config` | CLI retry behavior when throttled |
| Identity Center session | Identity Center settings | 8 hours by default, 15 minutes to 90 days |
| CloudTrail event history | Every Region, no setup | 90 days of management events |

## Sources

- [AWS products](https://aws.amazon.com/products/): current service names and categories, checked 2026-12-09.
- [AWS CLI version 2 changelog](https://github.com/aws/aws-cli/blob/v2/CHANGELOG.rst): CLI release 2.43.6.
- [AWS CLI command reference](https://docs.aws.amazon.com/cli/latest/reference/): every command and flag in this manual, including the exclusive end date of `ce get-cost-and-usage`.
- [IAM Identity Center user interactive sessions](https://docs.aws.amazon.com/singlesignon/latest/userguide/user-interactive-sessions.html): 8-hour default sign-in, 15 minutes to 90 days.
- [Service control policies](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html): SCPs never grant permissions and do not affect the management account.
- [IAM policy simulator](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_testing-policies.html): which policy types the simulator evaluates (SCPs yes, RCPs no).
- [IAM policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html): default deny and explicit deny precedence.
- [Key policies in AWS KMS](https://docs.aws.amazon.com/kms/latest/developerguide/key-policies.html): IAM policies grant access to a KMS key only when the key policy allows it.
- [Create an OpenID Connect identity provider in IAM](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html): OIDC provider setup, and verification against trusted certificate authorities instead of a thumbprint.
- [CloudTrail event history](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/view-cloudtrail-events.html): 90 days of management events per Region, at no charge.
- [CloudWatch Logs log groups and retention](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Working-with-log-groups-and-streams.html): log data is kept indefinitely by default.
- [AWS Cost Explorer pricing](https://aws.amazon.com/aws-cost-management/aws-cost-explorer/pricing/): USD 0.01 per API request.
- [Spot Instance interruption notices](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-instance-termination-notices.html): the two-minute warning, best-effort delivery and immediate hibernation.
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html): the 30-minute function timeout and the 90-minute limit for Lambda Managed Instances.
- [Regions and Availability Zones](https://docs.aws.amazon.com/global-infrastructure/latest/regions/aws-regions-availability-zones.html): an AZ is one or more discrete data centers.
- [NAT gateway regional availability](https://aws.amazon.com/about-aws/whats-new/2025/11/aws-nat-gateway-regional-availability/): the regional availability mode, announced November 2025.
- [Amazon RDS pricing](https://aws.amazon.com/rds/pricing/): free data transfer for Multi-AZ replication.
- [AWS CLI retries](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-retries.html): `max_attempts` counts the initial request.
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
