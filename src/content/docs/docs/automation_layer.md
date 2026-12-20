---
title: "Choosing Your Automation Layer Field Manual"
description: "Decide which automation tool owns each layer of a platform, from firmware to applications, connect the tools at clean hand-off points, and stop two tools from fighting over the same resource."
sidebar:
  label: "Choosing Your Automation Layer"
  order: 44
---

Download the [Choosing Your Automation Layer PDF](/field-manuals/automation_layer.pdf) for offline use, the [EPUB](/field-manuals/epub/automation_layer.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#choosing-your-automation-layer-field-manual).

## About This Manual

Choose one owner for each platform resource, then define how its outputs reach the next layer. This manual compares the tools that can own a layer (Terraform and OpenTofu, Pulumi, Ansible, Crossplane, Helm with a GitOps controller, Cluster API, cloud-init and image builders such as Packer), works through a small site, and shows how to change owners without deleting live resources. It does not teach any one tool: each has its own manual, linked at first mention, and this manual sends you there for commands. It is for platform engineers who are building a platform or untangling one that grew without a plan. Read [the Platform Engineering manual](/docs/platform_engineering/) first if layers and reconciliation are new to you. To pick tools now, go to [Pick a Tool for Each Layer](#pick-a-tool-for-each-layer). If two tools are already fighting, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was checked against official documentation, release pages and license files on 2026-12-12, for these versions: **Terraform 1.17.3** (released 2026-12-02), **OpenTofu 1.13.11** (2026-11-30), **Pulumi CLI 3.280.0** (2026-12-09), **ansible-core 2.22.1** (2026-11-30), **Crossplane 2.5.0** (2026-11-24), **Helm 4.3.3** (2026-12-06), **Argo CD 3.6.6** (2026-12-10), **Flux 2.10.2** (2026-12-10), **Cluster API 1.15.0** (2026-12-08), **Packer 1.16.3** (2026-11-25) and **cloud-init 26.2.1** (2026-12-10). CNCF (Cloud Native Computing Foundation) levels on cncf.io that day: Helm, Argo, Flux and Crossplane are graduated, and OpenTofu is sandbox. Cluster API is a Kubernetes subproject. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

A platform is built in layers, and every layer needs automation. No single tool does every layer well: a tool that creates cloud networks does not keep applications running, and neither one installs firmware. So every real platform uses several tools. The choice that matters is which tool owns which layer, and how each tool hands its results to the next one.

Here is a small example. A team needs one web service on Kubernetes in a cloud account. OpenTofu creates the network and the managed cluster. A GitOps controller inside the cluster installs the web service from Git. OpenTofu passes the cluster's address to the pipeline that installs the GitOps controller, and from then on Git is the only input. Each tool owns a different set of objects, and nothing is owned twice.

### The Layers of a Platform

This manual uses six layers. [The Platform Engineering manual](/docs/platform_engineering/#layer-the-platform) gives a longer layer table and the rules for keeping layers apart; this list is the part that matters for choosing tools.

| Layer | What It Holds | Example Objects |
| --- | --- | --- |
| Machines and firmware | Physical servers, their BMCs (baseboard management controllers, the small computers that power and configure a server remotely), firmware and boot settings | A server's BIOS settings, a RAID volume, a PXE boot entry |
| Operating system and configuration | What runs inside each machine | Packages, users, SSH keys, time sync, kernel settings |
| Cloud and network resources | Things a platform API creates | Accounts, networks, DNS records, load balancers, VM templates, storage buckets |
| Clusters | Kubernetes clusters and their nodes | Control-plane machines, node pools, cluster version |
| Workloads | What runs inside a cluster | Platform services (ingress, monitoring, certificates) and applications |
| Ongoing reconciliation | The loops that keep every layer matching its declaration | GitOps controllers, Kubernetes controllers, scheduled drift checks |

The last row is not a set of objects. It is how often each layer above it is checked and corrected.

### Two Questions That Sort Every Tool

Two questions place any automation tool. Answer them before you compare features.

**Imperative Versus Declarative Tools.** An **imperative** tool runs the steps you write, in order: "install package A, then copy file B, then restart service C." A **declarative** tool takes a description of the end state ("package A is installed, file B has this content") and works out the steps itself. Declarative tools are safer to run again, because they compare first and change only what differs. Ansible sits between the two: a playbook is an ordered list of tasks, but most modules check the target before they act, so a second run changes nothing.

**One-Shot Versus Continuous Tools.** A **one-shot** tool acts only when someone or something runs it, such as `tofu apply` or `ansible-playbook`. Between runs, nothing watches the result. A **continuous** tool is a controller, a program that runs in a loop, compares the declaration with the real system on a timer or on each event, and corrects any difference. Kubernetes controllers, Crossplane, Cluster API, Argo CD and Flux work this way.

| | One-Shot | Continuous |
| --- | --- | --- |
| Imperative | Shell scripts, Ansible tasks that run commands | A cron job that reruns a script |
| Declarative | Terraform, OpenTofu, Pulumi, most Ansible modules, Helm | Crossplane, Cluster API, Argo CD, Flux |

Neither column is better. A one-shot tool gives you a plan to review before anything changes, which suits layers that change rarely and break badly, such as a network. A continuous tool repairs drift without anyone running a command, which suits layers that change often and must stay correct, such as applications. **Drift** is any difference between the declaration and the real system that the tool did not make, such as a setting someone changed by hand. [The Platform Engineering manual](/docs/platform_engineering/#declarative-convergence) explains reconcile loops, idempotence and drift in depth.

### One Owner per Resource

The rule the rest of this manual depends on: every resource has exactly one owning tool. A **resource** here is any object that automation creates or changes: a VM, a DNS record, a Kubernetes Deployment, a file on a host. The **owner** is the one tool whose declaration says what that resource should look like. Other tools may read it. Only the owner writes it.

When two tools own one resource, each one reverts the other's changes. The result is a resource that changes back and forth on every run, with no error message to tell you why. [Two Tools Owning the Same Resource](#two-tools-owning-the-same-resource) shows how this happens and [Two Tools Keep Changing the Same Setting Back and Forth](#two-tools-keep-changing-the-same-setting-back-and-forth) shows how to find it.

A **hand-off** is the point where one tool's result becomes another tool's input. Good hand-offs pass data (an address, an ID, a file in Git), never shared ownership. For example, OpenTofu creates a VM and publishes its address as an output; Ansible reads that address as inventory and configures the inside of the VM. OpenTofu owns the VM; Ansible owns the packages inside it.

## Compare the Tools Layer by Layer

Each tool below gets the same short profile: what it is good at, where it hurts, how it records state and handles drift, the skills it assumes, its license, and how it fits a disconnected (air-gapped) site, one with no path to the internet. **State** is a tool's record of what it created, which it uses to decide what to change next. Follow the link to each tool's manual for commands.

### Terraform and OpenTofu

[Terraform](/docs/terraform/) and OpenTofu are declarative, one-shot tools for anything with an API: cloud accounts, networks, DNS, hypervisor VMs and templates, managed Kubernetes clusters. You write HCL (HashiCorp Configuration Language) files, run a plan to see the changes, and apply them. OpenTofu is a fork of Terraform that reads the same files and providers. [The Terraform manual](/docs/terraform/#terraform-and-opentofu) lists where the two differ.

- **Good at:** long-lived infrastructure that a person should review before it changes. The plan step shows every create, change and destroy. The provider ecosystem is the largest of any tool here.
- **Hurts when:** you need something kept correct between runs, because nothing runs between applies. It also hurts when one configuration grows large: every plan reads every resource, and one bad change can block everyone who shares that state.
- **State and drift:** a state file maps each resource address to the real object. Teams keep it in a shared backend with locking. A plan detects drift; `plan -detailed-exitcode` turns that into an exit code a scheduled job can alert on (0 means no changes, 2 means changes present). Losing the state does not delete anything, but the tool then forgets what it owns.
- **Skills:** HCL, the target platform's API vocabulary, and state handling (move, import, remove). Most infrastructure engineers can read a `.tf` file without knowing a programming language.
- **License:** Terraform 1.6 and later is under the Business Source License 1.1 (BUSL), with IBM as licensor. The license allows production use, including internal use in an organization, unless you offer Terraform to third parties as a paid product that competes with IBM's paid versions. Each version converts to the Mozilla Public License 2.0 (MPL 2.0) four years after it is published. BUSL is source-available, not an open source license under the Open Source Initiative definition. OpenTofu is under MPL 2.0, governed by the Linux Foundation, and has been a CNCF sandbox project since 2025-04-23. Providers stayed under MPL 2.0 and work with both.
- **Air-gapped fit:** good. Mirror the providers into a local directory or network mirror, and keep the state backend inside the network. [Provider Lock Files and Offline Mirrors](/docs/terraform/#provider-lock-files-and-offline-mirrors) shows the steps.

### Pulumi

[Pulumi](/docs/pulumi/) does the same job as Terraform, declarative and one-shot, but you write the declaration in a general-purpose language such as TypeScript, Python or Go.

- **Good at:** infrastructure with a lot of repetition or logic, written by a team of software engineers. You get loops, functions, type checking and your normal test framework.
- **Hurts when:** the people who maintain the infrastructure are not programmers, or when a reviewer must understand a program to know what it will create. A preview still shows the result, but the code can hide it behind functions.
- **State and drift:** like Terraform, with stacks (one deployed copy of a project) and a backend. `pulumi refresh --preview-only` shows the differences between recorded state and the live resources without saving them, and `pulumi preview --refresh --expect-no-changes` fails when the program would change the refreshed infrastructure.
- **Skills:** a programming language, its package manager, and Terraform-style state concepts.
- **License:** the CLI, engine, SDKs and providers are Apache 2.0. Pulumi Cloud, the hosted state and policy service, is commercial. [Licensing](/docs/pulumi/#licensing-what-is-open-source-and-what-is-not) has the full split.
- **Air-gapped fit:** workable. Use a self-managed backend (a local path or an S3-compatible server), and carry language packages and provider plugins in. You carry two dependency trees: the provider plugins and your language's packages.

### Ansible

[Ansible](/docs/ansible/) connects to machines over SSH and runs tasks from a playbook in order. Most modules are written to be idempotent: they check first and change only what differs. It is one-shot.

- **Good at:** the inside of a machine. Packages, files, users, services, kernel settings, and ordered procedures such as a rolling restart one host at a time. It needs no agent on the target, only SSH and Python.
- **Hurts when:** you use it to create cloud resources (see [Ansible Creating Cloud Resources With No State](#ansible-creating-cloud-resources-with-no-state)), or when one run covers hundreds of hosts and every deploy waits for it. Task order matters, so a playbook that works from a clean host can fail from a half-configured one.
- **State and drift:** none recorded. Ansible observes the target on every run. That is good for drift (each run corrects it) and bad for deletion: removing a task does not remove what the task created. `ansible-playbook --check --diff` is the drift report.
- **Skills:** YAML, Jinja2 templates, SSH, and Linux administration.
- **License:** ansible-core is under the GNU General Public License v3.0. AWX, the open source web interface and scheduler, is a separate project. Red Hat Ansible Automation Platform is the commercial product.
- **Air-gapped fit:** very good. It needs only SSH from a control node. Install collections from tarballs, as [Collections on a Disconnected Network](/docs/ansible/#collections-on-a-disconnected-network) shows.

### Crossplane

[Crossplane](/docs/crossplane/) runs controllers inside a Kubernetes cluster that create and continuously reconcile external resources, such as a cloud database or bucket, from Kubernetes objects. Its composition feature lets a platform team define a small API ("give me a database, size small") that application teams call with `kubectl apply`.

- **Good at:** self-service resources that many teams request again and again, with access control from Kubernetes RBAC (role-based access control) and drift corrected without anyone running a command.
- **Hurts when:** you need to review a change before it applies, because there is no plan step, only a local render. It also hurts when you forget that Crossplane itself needs a healthy cluster: if that cluster is gone, nothing reconciles (see [Crossplane Without a Plan for Its Own Control Plane](#crossplane-without-a-plan-for-its-own-control-plane)).
- **State and drift:** the Kubernetes objects are the state, stored in the cluster's etcd database. Each provider checks its resources on an interval and reverts drift. `spec.managementPolicies` limits what Crossplane may do, for example `["Observe"]` to read only.
- **Skills:** operating Kubernetes, custom resources, and writing compositions. Debugging means reading controller conditions and events.
- **License:** Apache 2.0; a CNCF graduated project.
- **Air-gapped fit:** good, once every package image is mirrored. [Run Crossplane Disconnected](/docs/crossplane/#run-crossplane-disconnected) shows the image rewrite.

### Helm With a GitOps Controller

[Helm](/docs/helm/) packages Kubernetes objects as charts and installs them as releases. On its own, `helm upgrade` is a one-shot command. A GitOps controller, [Argo CD](/docs/argocd/) or [Flux](/docs/flux/), turns it into a continuous loop: the controller reads charts and values from Git or an OCI registry (a container registry that also stores other artifacts) and keeps the cluster matching.

- **Good at:** everything inside a cluster: platform services and applications. Git history becomes the deploy history, and a revert is a commit.
- **Hurts when:** you need ordered, one-time steps such as a database migration, or when the controller must also manage the cluster it runs on before that cluster exists. Something else must create the cluster and install the controller first.
- **State and drift:** Git holds the desired state. The two controllers use Helm differently. Flux's Helm controller installs real Helm releases, and Helm stores each release's history in Secrets in the cluster. Argo CD only renders the chart with Helm and manages the resulting objects itself through an `Application`, so no Helm release exists. Argo CD corrects live drift when automated self-heal is on. Flux Kustomizations reconcile the fields they manage, but a Flux `HelmRelease` corrects drift in the chart's objects only when you set `spec.driftDetection.mode: enabled`.
- **Skills:** Kubernetes objects, Helm values, Git workflow, and the controller's own objects (an Argo CD `Application`, a Flux `Kustomization` or `HelmRelease`).
- **License:** Helm, Argo CD and Flux are Apache 2.0, and all three are CNCF graduated projects.
- **Air-gapped fit:** good with a Git server and registry inside the network. [The Zarf manual](/docs/zarf/) covers carrying charts and images across the gap.

### Cluster API

Cluster API describes Kubernetes clusters as Kubernetes objects. Controllers in a **management cluster** create the machines, install Kubernetes, replace failed machines and roll upgrades node by node in the clusters they build, called **workload clusters**. [The Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/#describe-clusters-as-data) covers it with the Proxmox provider.

- **Good at:** many clusters, or clusters on hardware you own, where machines fail and upgrades must roll one node at a time without a person watching.
- **Hurts when:** you have one cluster, because you now run two (the management cluster too). Each provider release supports only some core versions, so every upgrade means checking a compatibility table.
- **State and drift:** the objects in the management cluster are the state. Controllers reconcile continuously and replace a machine that fails its health check. `clusterctl move` moves the objects to another management cluster, but the project states that it was not designed as a backup and restore tool.
- **Skills:** Kubernetes operations, the infrastructure provider's objects, and how the node image is built.
- **License:** Apache 2.0; a subproject of the Kubernetes SIG Cluster Lifecycle (special interest group).
- **Air-gapped fit:** workable. Mirror the provider images and point `clusterctl` at local copies of the provider release files.

### cloud-init and Image Builders

These tools work on the machine image and the first boot, before any other configuration tool connects.

**cloud-init** reads data supplied at launch, called user data and metadata, and configures a machine at first boot: host name, users, SSH keys, network, a first script. Most of its modules, such as the ones that create users, write files and run commands, run once per instance; a few, such as `bootcmd`, run at every boot. It is the hand-off point between "a VM exists" and "a VM is reachable". The NoCloud data source reads that data from a local disk labeled `CIDATA`, so it works without any metadata service. cloud-init is dual licensed under GPL v3 and Apache 2.0.

**Packer** builds machine images. It boots a temporary VM, runs provisioners (shell scripts or Ansible), and saves the disk as a template. [The Node and VM Hardening manual](/docs/node_hardening/#build-golden-images-with-packer) shows a full build. Packer 1.10.0 and later is under the same BUSL 1.1 terms as Terraform. The Kubernetes image-builder project, which builds node images for Cluster API, uses Packer and Ansible and pins Packer 1.9.5 by default.

- **Good at:** moving configuration out of runtime and into a tested image. A node built from an image carries no drift on day one, and rollback means using the previous image.
- **Hurts when:** you use cloud-init as a configuration manager. It runs once, so a change to user data does nothing on a running machine. User data is also not secret; [Keep Secrets Out of cloud-init User Data](/docs/node_hardening/#keep-secrets-out-of-cloud-init-user-data) explains where it leaks.
- **State and drift:** none. An image is a versioned file. You fix drift by replacing the machine with a new one built from the current image.
- **Skills:** cloud-config YAML, shell, and Packer's HCL templates.
- **Air-gapped fit:** cloud-init works offline with NoCloud. Packer needs its plugins and base images carried in, and many teams build images on the connected side and carry the finished image across.

## Pick a Tool for Each Layer

With the profiles in mind, choose a tool per layer, not one tool for the whole platform. Start from the default in each row, and move to the alternative only when the condition in the third column is true for you.

| Layer | Default Owner | Choose Instead When | Avoid |
| --- | --- | --- | --- |
| Machines and firmware | A provisioning system (MAAS, Metal3 or Tinkerbell) driving each BMC through Redfish, from [the Servers and Out-of-Band Management manual](/docs/servers_oob/#use-a-provisioning-system) | Ansible with Redfish modules, for a few servers with no provisioning system | Hand configuration through each BMC's web page |
| Node images | Packer, or image-builder for Cluster API nodes, with Ansible as the provisioner | An immutable node OS such as Talos, configured by a machine configuration file | Long scripts in cloud-init user data |
| First boot | cloud-init | The immutable OS's own first-boot mechanism | cloud-init for settings that must change later |
| Operating system on long-lived hosts | Ansible | Replace hosts from new images instead of changing them, when the hosts can be rebuilt | Terraform provisioners (`remote-exec`) |
| Cloud and network resources | OpenTofu or Terraform | Pulumi for a team of programmers; Crossplane for resources that application teams request themselves | Ansible cloud modules |
| Clusters | OpenTofu or Terraform for managed cloud clusters | Cluster API for many clusters or clusters on hardware you own | Hand-run `kubeadm` commands on each node |
| Platform services in the cluster | Helm charts applied by Argo CD or Flux | Kustomize overlays applied by the same controller, for services with no chart | Terraform `helm_release` for every service |
| Applications | Argo CD or Flux | A pipeline that runs `helm upgrade`, for a single small cluster with no GitOps controller | Terraform |
| Ongoing reconciliation | GitOps, Crossplane and Cluster API controllers, plus scheduled drift checks for the one-shot tools | No alternative: every layer needs a check | A layer that nothing checks, which drifts without anyone noticing |

Four questions settle most rows when you are unsure:

1. **How often does this layer change, and how bad is a mistake?** Rare and severe changes (networks, accounts) want a plan you review. Frequent changes (applications) want a controller.
2. **Who changes it?** If application teams change it themselves, give them a narrow API (a Crossplane composition, a Git directory with a template) instead of access to the platform tool.
3. **What does the team already know?** A tool nobody on the team can debug at night is the wrong tool, whatever its features. [Build, Buy, or Adopt](/docs/platform_engineering/#build-buy-or-adopt) covers counting that cost.
4. **Does it have to work disconnected?** Every tool on the path to recovery must run without the internet. Check each one against its profile above.

## A Worked Example: One Site, Six Layers

This example puts the table to work on one realistic platform, so you can see each choice and each hand-off together. The site has five rack servers. It must run a production cluster and a staging cluster, keep working when its internet link is down, and be rebuilt from Git if a server is lost. It follows the design that [the Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/) recommends for three to ten servers: Proxmox VE (a hypervisor, the software that runs virtual machines) with clusters as VMs.

| Layer | Tool | What It Owns | Why This Tool |
| --- | --- | --- | --- |
| Machines and firmware | A provisioning system, or Redfish virtual media | BIOS settings, RAID volumes, the Proxmox VE install on each server | The servers have BMCs, and a reinstall must not need a person at the rack |
| Host operating system | Ansible | Proxmox host settings: time sync, users, SSH keys, package repositories, monitoring agent | Five long-lived hosts that are hard to replace; the hosts are configured, not rebuilt |
| Hypervisor resources | OpenTofu with the `bpg/proxmox` provider | Network bridges, storage pools, API tokens and roles, the management cluster VMs, DNS records | These change rarely, and a reviewed plan protects the whole site |
| Node image | image-builder (Packer and Ansible) | A cloud-init-enabled VM template with the Kubernetes packages | Cluster API needs a template, and a tested image means nodes start without drift |
| Clusters | Cluster API with the Proxmox provider, in a small management cluster | The production and staging clusters, their machines and versions | Failed nodes are replaced and upgrades roll without a person running commands |
| Platform services and applications | Flux with Helm charts from a Git server on the site | Ingress, certificates, monitoring, secrets sync, and every application | Every in-cluster change is a reviewed commit, and Flux reverts hand edits because each `HelmRelease` sets `spec.driftDetection.mode: enabled` |

The OpenTofu and Ansible runs are one-shot, so the site also runs scheduled drift checks: `tofu plan -detailed-exitcode` every night and `ansible-playbook --check --diff` every week, with an alert on any change. Cluster API and Flux reconcile continuously.

### Data Formats for Each Hand-Off

Each arrow in the platform is a hand-off of data, and you can name the format of each one. If you cannot name the format, two tools are probably sharing a resource instead. The figure shows the six hand-offs of this site, and the table after it names the format of each one.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/automation_layer-light.svg" alt="The worked example site, one tool per layer, joined by hand-offs of data. On the hosts, the provisioning system hands the server names to Ansible as a static inventory file. On the hypervisor, OpenTofu hands its outputs to Ansible as an inventory and to Cluster API as a variables file. image-builder hands Cluster API the VM template name. Cluster API stores each new cluster's kubeconfig in a Secret, which a bootstrap job reads once to install Flux. Flux then deploys platform services and applications from Git commits only. Ansible and OpenTofu run one-shot, with weekly and nightly drift checks; Cluster API and Flux reconcile continuously." width="760" height="480" loading="lazy" />
  <img class="fig-d" src="/diagrams/automation_layer-dark.svg" alt="" aria-hidden="true" width="760" height="480" loading="lazy" />
  <figcaption>Every arrow carries data, such as an inventory file, a variables file, a template name or a Secret, and each layer has exactly one owning tool. The one-shot tools get scheduled drift checks; Cluster API and Flux reconcile continuously.</figcaption>
</figure>

| From | To | What Passes | How |
| --- | --- | --- | --- |
| Provisioning system | Ansible | Host names and management addresses of the five servers | A static inventory file in Git; the hosts are few and long-lived |
| OpenTofu | Ansible | Addresses of the management cluster VMs | `tofu output -json` rendered into an inventory file at the start of each pipeline run, shown in [Try the OpenTofu to Ansible Hand-Off](#try-the-opentofu-to-ansible-hand-off) |
| OpenTofu | Cluster API | Template ID, bridge name, address pool, control-plane address | `tofu output -json` written to a variables file that the pipeline commits next to the cluster definitions |
| image-builder | Cluster API | The template name and version | The template name in the cluster definition; a new version is a commit |
| Cluster API | Flux | Access to each new workload cluster | Cluster API stores each workload cluster's kubeconfig in a Secret named `<cluster-name>-kubeconfig`; the bootstrap job reads it once to install Flux |
| Flux | Applications | Everything after bootstrap | Git commits only |

**Keep secret values out of the committed outputs and inventory files.** OpenTofu stores every value in its state file, and `tofu output -json` prints values marked `sensitive` in plain text. The kubeconfig that Cluster API hands to the bootstrap job is itself a credential, so restrict who can read that Secret. Put other secrets in a secret store. The tool that creates a secret writes it to the store, and every consumer reads it from the store: OpenTofu through an ephemeral resource or a write-only argument where the provider supports one (an ephemeral value never reaches state or plan files; Terraform 1.10 and OpenTofu 1.11 added ephemeral resources), Ansible through a lookup plugin, and clusters through the External Secrets Operator. An ordinary data source can read the store too, but OpenTofu saves the value it reads in state, so protect the state wherever that happens. [The Secrets manual](/docs/secrets/) covers the store and the operator.

**The GitOps controller needs exactly one bootstrap.** Something outside the cluster must install Flux or Argo CD the first time. Use one tool for that, one time: `flux bootstrap`, a pipeline job, or a single Terraform `helm_release` as [Manage a Helm Release From Terraform](/docs/terraform/#manage-a-helm-release-from-terraform) shows. After that, the controller manages its own upgrades from Git, and the bootstrapping tool must stop managing it.

### The Same Platform on a Cloud Account

On a cloud account, the provider owns the machines and firmware, so the first row disappears. OpenTofu creates the accounts, the network, the identity roles and a managed Kubernetes cluster with its node pools. Node images come from the provider or from Packer. Flux or Argo CD runs inside the cluster as before. Add Crossplane only when application teams need to request their own databases or buckets through a reviewed API. Then OpenTofu owns the cluster Crossplane runs in, and Crossplane owns only what teams request through it.

## Deploy the Automation Layers

Use the installation guide linked below for each tool. The lab after the table demonstrates an OpenTofu to Ansible inventory hand-off without a cloud account.

| Tool | Where to Deploy It From |
| --- | --- |
| Terraform and OpenTofu | [Install and Pin Versions](/docs/terraform/#install-and-pin-versions) |
| Pulumi | [Deploy Pulumi](/docs/pulumi/#deploy-pulumi) |
| Ansible | [Install](/docs/ansible/#install) |
| Crossplane | [Deploy Crossplane](/docs/crossplane/#deploy-crossplane) |
| Helm | [Install Helm](/docs/helm/#install-helm) |
| Argo CD | [Deploy Argo CD](/docs/argocd/#deploy-argo-cd) |
| Flux | [Deploy Flux](/docs/flux/#deploy-flux) |
| Zarf | [Deploy Zarf](/docs/zarf/#deploy-zarf) |
| Cluster API | [Deploy Cluster API](/docs/bare_metal_hypervisors/#deploy-cluster-api) |
| Packer | [Build Golden Images With Packer](/docs/node_hardening/#build-golden-images-with-packer) |
| Bare-metal provisioning | [Provision Bare Metal](/docs/servers_oob/#provision-bare-metal) |
| CI runners that run the one-shot tools | [the CI/CD Pipelines manual](/docs/pipelines/) |

### Try the OpenTofu to Ansible Hand-Off

The most common hand-off is OpenTofu creating machines and Ansible configuring them. This small example shows the data path end to end with no cloud account: OpenTofu publishes an output in the shape of an Ansible inventory, and `ansible-inventory` reads it. You need OpenTofu 1.13 and ansible-core 2.22, or Docker to run both in containers.

Create an empty directory and save this file as `main.tf`. The `terraform_data` resources stand in for real VMs. In a real configuration, replace them with your provider's VM resource and read the address from its attribute:

```hcl
terraform {
  required_version = ">= 1.6"
}

# The machines this layer owns. A map stands in for real VMs
# so the example runs without a cloud account.
variable "web_hosts" {
  type = map(string)
  default = {
    web-1 = "192.0.2.11"
    web-2 = "192.0.2.12"
  }
}

# One terraform_data object per host stands in for the VM resource.
resource "terraform_data" "web" {
  for_each = var.web_hosts
  input    = { name = each.key, address = each.value }
}

# The hand-off: an Ansible YAML inventory, written as JSON.
output "ansible_inventory" {
  value = {
    all = {
      children = {
        web = {
          hosts = {
            for name, host in terraform_data.web :
            name => { ansible_host = host.output.address }
          }
        }
      }
    }
  }
}
```

Initialize the directory. This configuration uses no providers, so it needs no network:

```console
$ tofu init
```

Check the configuration. It prints `Success! The configuration is valid.`:

```console
$ tofu validate
```

Apply it. This writes a local state file with the two stand-in hosts:

```console
$ tofu apply -auto-approve
```

Write the output to an inventory file. Ansible's YAML inventory plugin also reads files that end in `.json`:

```console
$ tofu output -json ansible_inventory > inventory.json
```

Show the groups and hosts Ansible sees:

```console
$ ansible-inventory -i inventory.json --graph
```

The output shows both hosts in the `web` group:

```text
@all:
  |--@ungrouped:
  |--@web:
  |  |--web-1
  |  |--web-2
```

Show every host with its variables. The output lists `ansible_host` for each host under `_meta.hostvars`:

```console
$ ansible-inventory -i inventory.json --list
```

To run the OpenTofu commands without installing OpenTofu, use the official image and pass the subcommand. For example, validate:

```console
$ docker run --rm -v "$PWD":/work -w /work ghcr.io/opentofu/opentofu:1.13.11 validate
```

To run the Ansible check without installing Ansible, install ansible-core in a throwaway Python container and read the same file:

```console
$ docker run --rm -v "$PWD":/work -w /work python:3.13-slim sh -c "pip install --quiet ansible-core==2.22.1 && ansible-inventory -i inventory.json --list"
```

### Configure What OpenTofu Built

The lab stops at the inventory, because its hosts are stand-ins. With real VMs behind the output, the hand-off continues into Ansible. A new VM is often still booting when OpenTofu reports success, and cloud-init may still be installing packages, so wait for both before Ansible changes anything. Two tools writing the same package database at once is the overlap [One Owner per Resource](#one-owner-per-resource) warns against.

Wait until every host in the `web` group accepts SSH and can run a module. Hosts that are not ready within 600 seconds fail:

```console
$ ansible web -i inventory.json -m ansible.builtin.wait_for_connection -a 'timeout=600'
```

Wait until cloud-init has finished first boot on each host. `cloud-init status --wait` returns only when cloud-init is done, and a non-zero exit code means it reported a problem; read `cloud-init status --long` on that host before you go on:

```console
$ ansible web -i inventory.json -m ansible.builtin.command -a 'cloud-init status --wait'
```

Dry run the configuration play against the new hosts and read the diff:

```console
$ ansible-playbook -i inventory.json site.yml --check --diff
```

Apply it:

```console
$ ansible-playbook -i inventory.json site.yml
```

This is a lab starting point. In production, generate `inventory.json` in the same pipeline job that runs Ansible, from the shared state backend, so the inventory is never older than the state. Never put a secret in an output that feeds inventory. For a cloud, a dynamic inventory plugin that asks the cloud API is often simpler than an output; [Where It Sits](/docs/ansible/#terraform-and-ansible-division-of-labor) in the Ansible manual shows one. The `cloud.terraform` collection also ships inventory plugins that read a state file directly.

## Avoid These Anti-Patterns

The layer table tells you what to do. These four patterns are what goes wrong most often when teams skip it, and each one has a direct fix.

### Ansible Creating Cloud Resources With No State

Ansible has modules for most cloud APIs, so it is tempting to create the network and VMs in the same playbook that configures them. The problem shows up later. Ansible records no state, so it cannot tell you what it created. Remove a task, and the resource stays running and billed, with nothing that tracks it. Rename a resource in a task, and the next run creates a second one. There is no plan, so a reviewer sees YAML, not the list of changes.

Fix: move resource creation to OpenTofu, Terraform or Pulumi, import the existing resources (see [Move a Layer From One Tool to Another](#move-a-layer-from-one-tool-to-another)), and keep Ansible for the inside of the machines. Ansible cloud modules remain useful for read-only lookups and for one-time operations such as taking a snapshot before maintenance.

### Terraform Managing In-Cluster Applications

Terraform can install Helm releases and Kubernetes objects through its `helm` and `kubernetes` providers. For every application, this goes wrong in three ways. Every plan refreshes every release in the same state, so one application change waits on all of them. When the cluster and its contents share one configuration, the provider cannot be configured until the cluster exists, and one failed apply blocks both. And between applies nothing corrects drift, which a GitOps controller does continuously.

Fix: let Terraform create the cluster and, at most, install the GitOps controller once. Then remove that release from Terraform state without deleting it, and let the controller manage itself and everything else from Git. Keep the cluster in one state and in-cluster objects in Git.

### Two Tools Owning the Same Resource

This happens through overlap that nobody planned. Common cases:

- Terraform creates a Deployment, and Argo CD or Flux also applies a manifest for it. Each reverts the other's fields.
- Ansible templates `/etc/chrony.conf`, and a cloud-init script on the same image writes it again at every boot.
- Terraform sets a node pool's size, and the cluster autoscaler changes it. The next plan shrinks the pool back.
- Crossplane and Terraform both declare the same bucket under different names.

Fix: pick the one owner, remove the resource from the other tool without deleting it, and tell the remaining tool to ignore fields that a third party changes on purpose. In Terraform, that is `lifecycle { ignore_changes = [...] }`. In Argo CD, it is `ignoreDifferences`, with the `RespectIgnoreDifferences=true` sync option so a sync also leaves those fields alone. In Flux, remove the field from Git, or set the `kustomize.toolkit.fluxcd.io/ssa` annotation (values `Override`, the default, `Merge`, `IfNotPresent` and `Ignore`) on the object.

### Crossplane Without a Plan for Its Own Control Plane

Crossplane manages resources from inside a Kubernetes cluster, so that cluster becomes the most important cluster you run. If it is lost, nothing reconciles. If it is rebuilt from Git without the `crossplane.io/external-name` annotations, Crossplane creates new copies of resources whose cloud ID the provider generates, such as a network. If someone deletes managed resource objects while cleaning up the old cluster, Crossplane deletes the real resources and their data.

Fix, before you put a production resource under Crossplane:

- Create the Crossplane cluster with a tool outside it (OpenTofu or Cluster API), and do not let Crossplane manage its own cluster.
- Keep every provider, composition and resource definition in Git, applied by a GitOps controller, so a new control plane can be built from Git.
- Know how a rebuilt control plane re-adopts existing resources: the `crossplane.io/external-name` annotation links an object to the real resource, and `managementPolicies: ["Observe"]` lets you check the link before Crossplane may change anything. [Adopt a Resource That Already Exists](/docs/crossplane/#adopt-a-resource-that-already-exists) shows both.
- Remove `Delete` from the management policies of resources whose loss would hurt, so a mistaken object deletion leaves the real resource in place.
- Practice the rebuild in a lab before you need it.

The same rule applies to the Cluster API management cluster: build it from outside, keep its definitions in Git, and practice rebuilding it.

## Move a Layer From One Tool to Another

Teams change owners as a platform grows: Ansible-built VMs move to OpenTofu, `helm install` commands move to GitOps, Terraform moves to OpenTofu. Every safe move follows the same four steps, whatever the tools:

1. **Pause the old tool and adopt in the new tool without changing anything.** Stop the old tool's scheduled applies or syncs so only one tool can write. Import the existing resource into the new tool, or declare it read-only, and confirm the new tool's plan or diff shows no changes.
2. **Hand over the hand-offs.** Point downstream consumers (outputs, inventory, Git paths) at the new tool.
3. **Release from the old tool without deleting.** Every tool has a "forget" action. Use it, never a delete, and remove the old declaration in the same reviewed change. A Terraform `removed` block with `destroy = false` does both; `state rm` alone leaves a declaration that the next run creates again. Confirm the old tool's plan neither creates nor deletes the resource.
4. **Enable writes in the new tool and run both tools' drift checks.** The old tool shows nothing to manage and the new tool shows no changes.

Step 3 is where data is lost. Removing a resource block from Terraform, a Git file from a pruning GitOps controller, or an object from Crossplane deletes the real thing unless you release it first.

| From | To | Adopt With | Release With |
| --- | --- | --- | --- |
| Terraform | OpenTofu | `tofu init`, then `tofu plan` shows no changes; the state format is shared | Nothing to release; stop running `terraform`. [The Terraform manual](/docs/terraform/#terraform-and-opentofu) lists the features that block a move back |
| Terraform or OpenTofu | Pulumi | `pulumi import --from terraform ./terraform.tfstate`; `pulumi convert --from terraform` translates HCL to code | `terraform state rm <addr>` or a `removed` block, as in [Stop Managing a Resource Without Deleting It](/docs/terraform/#stop-managing-a-resource-without-deleting-it) |
| Terraform or OpenTofu | Crossplane | `crossplane.io/external-name` with `managementPolicies: ["Observe"]`, then `["*"]` | A `removed` block, or `terraform state rm <addr>` and the block's deletion in one change |
| Ansible cloud modules | OpenTofu | `import` blocks, as in [Adopt an Existing Resource](/docs/terraform/#adopt-an-existing-resource) | Delete the Ansible tasks; Ansible kept no state, so there is nothing else to release |
| Manual `helm install` or Terraform `helm_release` | Flux | A `HelmRelease` with the same release name and namespace, so Flux takes over the existing Helm release | `terraform state rm` for a `helm_release`, with the block deleted in the same change; nothing for a manual install |
| Manual `helm install` or Terraform `helm_release` | Argo CD | An `Application` with the same values, whose rendered objects match the live ones by kind, name and namespace; `argocd app diff <app>` shows no changes, and you have reviewed how Argo CD runs the chart's Helm hooks | Retire the old Helm owner in a documented change: `terraform state rm` and the block's deletion for a `helm_release`; for a manual install, stop running `helm upgrade`. Do not run `helm uninstall`, which deletes the live objects |
| Argo CD or Flux | Another owner | The new owner's import or adopt step | `argocd app delete <app> --cascade=false`; in Flux, the `kustomize.toolkit.fluxcd.io/prune: disabled` annotation before you remove the file from Git |
| Hand-built nodes | Images and Cluster API | New nodes from the image join beside the old ones | Drain and delete the old nodes one at a time |

Move one layer at a time, and finish each move. A half-finished move leaves two owners, which is the anti-pattern above.

### Release a Resource From OpenTofu Without Deleting It

Step 3 is the one that destroys data when it goes wrong, so here it is as commands for the most common case: OpenTofu gives up a resource that another tool now owns. The new owner has already adopted the resource and shows no changes.

Back up the state before you change what it tracks. The file holds every value in the state, secrets included, so store it like a credential:

```console
$ tofu state pull > state.backup.json
```

Delete the resource block from the configuration and add a `removed` block in the same change, with `destroy = false`:

```hcl
removed {
  from = aws_s3_bucket.logs

  lifecycle {
    destroy = false
  }
}
```

Plan the change and read it closely. The plan must list the bucket as leaving the state and must show no destroy. If any destroy appears, stop and fix the configuration:

```console
$ tofu plan
```

Apply the reviewed change:

```console
$ tofu apply
```

Confirm that OpenTofu no longer tracks the bucket. The search prints nothing when the address is gone:

```console
$ tofu state list | grep aws_s3_bucket.logs
```

Then run the new owner's drift check and confirm it still shows no changes.

## Operate the Layers Together

Once each layer has one owner, operations come down to five habits.

**Check drift on a schedule for every one-shot tool.** The continuous tools report drift in their own status. The one-shot tools report it only when run. Run their dry-run modes from a scheduled pipeline job and alert on any change: `tofu plan -detailed-exitcode` (exit code 2 means changes), `pulumi preview --refresh --expect-no-changes` (fails when the program would change the refreshed infrastructure), and `ansible-playbook <playbook>.yml --check --diff`. To see only how the live resources differ from Pulumi's recorded state, run `pulumi refresh --preview-only` instead. A non-zero exit can also mean an API or credential failure, so read the output before you treat it as drift. [Drift: Detect, Then Decide Who Acts](/docs/platform_engineering/#drift-detect-then-decide-who-acts) explains which drift a tool may correct automatically and which a person must review.

A scheduled drift job for the OpenTofu layer can read the exit code directly. This script treats exit code 2 as drift and anything else non-zero as a failed check, and waits up to ten minutes for a deploy that holds the state lock:

```sh
#!/bin/sh
tofu plan -detailed-exitcode -lock-timeout=10m -no-color > plan.txt
case $? in
  0) echo "no drift" ;;
  2) echo "drift found, see plan.txt"; exit 2 ;;
  *) echo "plan failed, see plan.txt"; exit 1 ;;
esac
```

Run the same check by hand before you trust the job:

```console
$ tofu plan -detailed-exitcode -lock-timeout=10m
```

Show only how the live resources differ from the state, without the changes your code would also make:

```console
$ tofu plan -refresh-only
```

Check the operating system layer the same way. In check mode, a `changed` count above zero in the recap is drift:

```console
$ ansible-playbook -i <inventory> site.yml --check --diff
```

**Choose the upgrade order from each component's compatibility matrix and migration guide.** A lower layer's tool can break the layer above it, and an upper-layer controller can also need an upgrade before a lower-layer API changes. A bottom-up order works when the existing upper layers support each intermediate version: for example, upgrade the hypervisor provider in OpenTofu and confirm the plan is empty, then upgrade Cluster API, then the GitOps controller. Change one independently verifiable layer at a time where possible, so a failure stays easy to trace.

**Keep the recovery path below the layer it repairs.** The tool that rebuilds a cluster must not run in that cluster. The OpenTofu state for a network must not live in storage that only that network can reach. The Git server that Flux reads from must not run only in the cluster Flux deploys. Draw the path you would use to rebuild the site from nothing, and check that each step needs only the layers below it.

**Write the ownership down.** Keep a short table in the platform repository, like the worked example's, that names the owner of each layer and each hand-off. Turn it into checks where you can, for example a CI job that fails when a Terraform configuration declares a `kubernetes_deployment` resource. [The Executable Standards manual](/docs/executable_standards/) shows how to turn a written rule like this into a check that blocks a bad change.

**Run every layer disconnected.** For a site with no internet link, list for each tool what it downloads on a normal run and carry it in: providers and plugins (OpenTofu, Pulumi, Packer), collections (Ansible), packages and images (Crossplane, Cluster API, Helm charts). Rebuild one environment from an empty cache inside the network before you trust the list.

## Failure Modes and Fixes

Most failures between layers look like a tool misbehaving. Usually two tools disagree, or a hand-off is stale. Each entry gives the symptom, the likely causes, the command that tells them apart, and the fix.

### Two Tools Keep Changing the Same Setting Back and Forth

Symptom: a field changes, then changes back, on every run or reconcile. A plan shows the same change every night. An Argo CD application goes `OutOfSync` after every sync.

Causes, most likely first: a GitOps controller and Terraform both own the object; an autoscaler or operator changes a field that a declaration also sets; cloud-init or a boot script rewrites a file that Ansible manages.

For a Kubernetes object, see which field managers own the field. Each tool writes under its own manager name:

```console
$ kubectl get deployment <name> -n <namespace> --show-managed-fields -o yaml
```

For a file on a host, check whether something other than Ansible wrote it last. Compare its change time with the last Ansible run, and search the image and cloud-init data for the file name:

```console
$ sudo grep -rl '<file-path>' /etc/cloud /var/lib/cloud/instance
```

For a cloud resource, ask each OpenTofu root module whether its state tracks the object's ID. More than one answer means two states own the same object:

```console
$ tofu -chdir=<root-module-dir> state list -id=<provider-specific-id>
```

Fix: choose one owner, release the resource from the other tool without deleting it, and ignore fields that a controller changes on purpose (`ignore_changes` in Terraform, `ignoreDifferences` in Argo CD, removing the field from Git in Flux). [A Field Keeps Reverting After Each Reconcile](/docs/flux/#a-field-keeps-reverting-after-each-reconcile) and [App Shows OutOfSync Again Right After Every Sync](/docs/argocd/#app-shows-outofsync-again-right-after-every-sync) have the controller-specific steps.

### A Terraform Change Reverts Within Minutes

Symptom: `terraform apply` succeeds and changes a Kubernetes object, a node pool size or a cloud setting, and a few minutes later the old value is back.

Cause: a continuous tool owns the same thing and reconciled after your apply. It is usually a GitOps controller with self-heal, the cluster autoscaler, or Crossplane managing the same cloud resource.

Find the continuous owner. For a Kubernetes object, the managed-fields command in the previous entry names it. For a cloud resource, list every Crossplane managed resource with its external name, and look for the resource Terraform changed:

```console
$ kubectl get managed -A
```

Fix: make the change in the owner's declaration (a Git commit for Flux or Argo CD, the managed resource for Crossplane) and remove the resource from Terraform with a `removed` block, or with `state rm` and the block's deletion in the same change. For an autoscaled field, add it to `ignore_changes` in Terraform.

### A Hand Fix Disappeared After the Next Run

Symptom: someone changed a setting by hand during an incident. After the next Ansible run, Terraform apply or GitOps reconcile, the change is gone and the incident returns.

Cause: the declaration still holds the old value. The tool did its job: it put the declared state back.

Confirm which tool reverted it. Read the change list from the last run: the Ansible play recap and `--diff` output, the Terraform apply log, or the controller's events:

```console
$ flux events --for Kustomization/<name> -n flux-system
```

Fix: write every emergency change into the declaration as soon as the incident is stable, in the same day. If you must stop a tool from undoing a fix while you prepare the commit, pause it on purpose and record that you did: `flux suspend kustomization <name>`, or turn off automated sync in Argo CD. Resume it after the commit lands.

### Plan Fails Because the State Is Locked

Symptom: `tofu plan` or `terraform plan` fails with `Error acquiring the state lock`, or `pulumi up` reports that the stack is locked.

Causes: another run is in progress, often a scheduled drift check or a pipeline job; or a run died and left its lock behind.

Read the lock information in the error (who, which operation, when), then check the pipeline for a running job before you touch the lock. Fix: wait for the running job, or, only when you have confirmed the owner is gone, release the lock as [Error Acquiring the State Lock](/docs/terraform/#error-acquiring-the-state-lock) or [A Self-Managed Backend Reports the Stack Is Locked](/docs/pulumi/#a-self-managed-backend-reports-the-stack-is-locked) shows. Give scheduled drift checks their own time window so they do not collide with deploys.

### The State File Is Lost or Damaged

Symptom: a plan wants to create every resource again, or init fails to read the state.

Causes: the backend was changed or deleted, someone ran with a local backend by mistake, or a write was interrupted.

List the resources in the state that the working directory reads. An empty list or a read error confirms the problem; then compare the `backend` block with the one in version control:

```console
$ tofu state list
```

Fix: do not apply. An apply against empty state creates duplicates or fails on name conflicts. Restore the state from the backend's versioning (enable object versioning on the state bucket before you need it), or rebuild it with `import` blocks for each resource. Then run a plan and confirm it shows no changes. Real resources are not deleted when state is lost, only forgotten.

### Deploys Wait Behind a Long Ansible Run

Symptom: every deploy, even a one-line change, waits 30 minutes or more for a full Ansible run over every host.

Causes: one playbook covers every role and host; Ansible is doing work that belongs in an image; or connection settings are slow.

Time each task to see where the run spends its time. The `ansible.posix.profile_tasks` callback prints a per-task timing summary:

```console
$ ANSIBLE_CALLBACKS_ENABLED=ansible.posix.profile_tasks ansible-playbook -i <inventory> <playbook>.yml
```

Fix: move slow, rarely changing work (package installs, hardening) into the image, so hosts start correct. Split the playbook by role and run only what changed, with `--limit` and `--tags`. Move application deploys out of Ansible into the GitOps controller. Tune connections as [Runs Are Slow](/docs/ansible/#runs-are-slow) shows.

### Ansible Configures the Wrong Hosts or None

Symptom: a playbook skips new machines, or tries to reach machines that no longer exist.

Cause: the inventory was generated from an older state, or by hand, and is out of date with what OpenTofu created.

Compare the hosts in the inventory with the hosts in the current output:

```console
$ ansible-inventory -i inventory.json --graph
```

Fix: generate the inventory from `tofu output -json` in the same pipeline job that runs Ansible, as in [Try the OpenTofu to Ansible Hand-Off](#try-the-opentofu-to-ansible-hand-off), or switch to a dynamic inventory plugin.

### Removing a Resource From Code Deleted the Real Resource

Symptom: during a migration, you deleted a resource from one tool's code, and the real database, bucket or workload was destroyed.

Cause: you skipped the release step. Terraform destroys what its code no longer declares, a pruning GitOps controller deletes what Git no longer holds, and deleting a Crossplane managed resource deletes the external resource.

Check what the next run would delete before you merge any migration change:

```console
$ tofu plan
```

Fix: restore from backup ([the Backup and Recovery manual](/docs/backup_recovery/)). Then follow the release column of the table in [Move a Layer From One Tool to Another](#move-a-layer-from-one-tool-to-another) for the rest of the move.

## Quick Reference

### Default Owner per Layer

| Layer | Default Owner | Continuous? |
| --- | --- | --- |
| Machines and firmware | Provisioning system over Redfish | No |
| Node images and first boot | Packer or image-builder, cloud-init | No |
| Host operating system | Ansible | No; add a scheduled check |
| Cloud and network resources | OpenTofu or Terraform | No; add a scheduled plan |
| Self-service cloud resources | Crossplane | Yes |
| Clusters | OpenTofu (managed cloud) or Cluster API (owned hardware) | Cluster API: yes |
| Platform services and applications | Helm charts through Argo CD or Flux | Yes |

### Drift Checks

| Tool | Command | Drift Signal |
| --- | --- | --- |
| OpenTofu or Terraform | `tofu plan -detailed-exitcode` | Exit code 2 |
| OpenTofu or Terraform, live changes only | `tofu plan -refresh-only` | Objects listed as changed outside OpenTofu |
| Pulumi | `pulumi preview --refresh --expect-no-changes` | Non-zero exit; read the output, because API and credential errors also exit non-zero |
| Ansible | `ansible-playbook <playbook>.yml --check --diff` | `changed` count in the recap |
| Argo CD | `argocd app diff <app>` | Exit code 1 |
| Flux | `flux diff kustomization <name> --path <dir>` | Exit code 1 |
| Kubernetes object owners | `kubectl get <kind> <name> -n <namespace> --show-managed-fields -o yaml` | More than one manager on a field |

### Release Without Deleting

| Tool | Command or Setting |
| --- | --- |
| Terraform or OpenTofu | A `removed` block with `lifecycle { destroy = false }`, or `tofu state rm <addr>` while applies are paused and the block's deletion in the same change |
| Argo CD | `argocd app delete <app> --cascade=false` |
| Flux | `kustomize.toolkit.fluxcd.io/prune: disabled` on the object |
| Crossplane | `managementPolicies` without `Delete`, for example `["Observe"]` |
| Ansible | Delete the task; nothing is recorded |

### Hand-Off Commands

| Job | Command |
| --- | --- |
| Export an output as an inventory | `tofu output -json ansible_inventory > inventory.json` |
| Check what Ansible sees | `ansible-inventory -i inventory.json --graph` |
| Wait for new hosts to accept SSH | `ansible web -i inventory.json -m ansible.builtin.wait_for_connection -a 'timeout=600'` |
| Wait for cloud-init to finish | `ansible web -i inventory.json -m ansible.builtin.command -a 'cloud-init status --wait'` |
| Find which state tracks an object | `tofu -chdir=<dir> state list -id=<id>` |
| Import Terraform state into Pulumi | `pulumi import --from terraform ./terraform.tfstate` |
| Move Cluster API objects to a new management cluster | `clusterctl move --to-kubeconfig=<target-kubeconfig>` |

## Sources

- [Terraform license file at v1.17.3](https://github.com/hashicorp/terraform/blob/v1.17.3/LICENSE): BUSL 1.1 terms, IBM as licensor, the additional use grant, and the four-year change to MPL 2.0.
- [Terraform releases](https://github.com/hashicorp/terraform/releases) and [OpenTofu releases](https://github.com/opentofu/opentofu/releases): versions 1.17.3 and 1.13.11 and their dates.
- [Terraform plan command](https://developer.hashicorp.com/terraform/cli/commands/plan): `-detailed-exitcode` exit codes and refresh-only mode.
- [Terraform output values](https://developer.hashicorp.com/terraform/language/values/outputs): sensitive outputs stored in state and printed in plain text by `-json`.
- [Terraform lifecycle meta-argument](https://developer.hashicorp.com/terraform/language/meta-arguments/lifecycle): `ignore_changes` for fields another process manages. [OpenTofu resource syntax](https://opentofu.org/docs/language/resources/syntax/): the `removed` block with `lifecycle.destroy = false`.
- [OpenTofu 1.11.0 release announcement](https://opentofu.org/blog/opentofu-1-11-0): ephemeral resources and write-only attributes.
- [Pulumi migration from Terraform](https://www.pulumi.com/docs/iac/guides/migration/migrating-to-pulumi/from-terraform/): `pulumi convert --from terraform` and `pulumi import --from terraform`.
- [Pulumi preview command](https://www.pulumi.com/docs/iac/cli/commands/pulumi_preview/): `--expect-no-changes`.
- [ansible-core releases](https://github.com/ansible/ansible/releases) and [license](https://github.com/ansible/ansible/blob/devel/COPYING): version 2.22.1 and GPL v3.
- [cloud.terraform collection](https://github.com/ansible-collections/cloud.terraform): inventory plugins that read Terraform state.
- [OpenTofu](https://www.cncf.io/projects/opentofu/), [Crossplane](https://www.cncf.io/projects/crossplane/), [Helm](https://www.cncf.io/projects/helm/), [Argo](https://www.cncf.io/projects/argo/) and [Flux](https://www.cncf.io/projects/flux/) on cncf.io: OpenTofu sandbox since 2025-04-23, the others graduated.
- [Uninstall Crossplane guide](https://docs.crossplane.io/latest/guides/uninstall-crossplane/): `kubectl get managed` lists every managed resource.
- [Argo CD diffing customization](https://argo-cd.readthedocs.io/en/stable/user-guide/diffing/) and [sync options](https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/): `ignoreDifferences` and `RespectIgnoreDifferences=true`.
- [argocd app delete reference](https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd_app_delete/): the `--cascade` flag, default true.
- [Flux Kustomization reference](https://fluxcd.io/flux/components/kustomize/kustomizations/): the `ssa` apply policies and the `prune: disabled` annotation.
- [clusterctl move](https://cluster-api.sigs.k8s.io/reference/clusterctl/commands/move): moving Cluster API objects between management clusters and its stated limits as a backup tool.
- Release pages for [Pulumi](https://github.com/pulumi/pulumi/releases), [Crossplane](https://github.com/crossplane/crossplane/releases), [Helm](https://github.com/helm/helm/releases), [Argo CD](https://github.com/argoproj/argo-cd/releases), [Flux](https://github.com/fluxcd/flux2/releases), [Cluster API](https://github.com/kubernetes-sigs/cluster-api/releases), [Packer](https://github.com/hashicorp/packer/releases) and [cloud-init](https://github.com/canonical/cloud-init/releases): the versions and dates in About This Manual.
- [Kubernetes image-builder CAPI images](https://image-builder.sigs.k8s.io/capi/capi.html): Packer and Ansible as build tools, and the default pinned Packer 1.9.5.
- [Packer license file at v1.16.3](https://github.com/hashicorp/packer/blob/v1.16.3/LICENSE): BUSL 1.1 for Packer 1.10.0 and later.
- [cloud-init boot stages](https://docs.cloud-init.io/en/latest/explanation/boot.html), [module reference](https://docs.cloud-init.io/en/latest/reference/modules.html) and [NoCloud data source](https://docs.cloud-init.io/en/latest/reference/datasources/nocloud.html): first-boot behavior, per-instance and per-boot module frequency, and configuration from a `CIDATA` disk without a metadata service.
- [cloud-init license](https://github.com/canonical/cloud-init/blob/main/LICENSE): dual GPL v3 and Apache 2.0.
- [OpenTofu container image](https://opentofu.org/docs/intro/install/docker/): the `ghcr.io/opentofu/opentofu` image used in the hand-off example.
