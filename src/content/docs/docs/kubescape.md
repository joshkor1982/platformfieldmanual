---
title: "Kubescape Field Manual"
description: "Scan clusters, manifests, and images for misconfiguration and vulnerabilities, score them against named compliance frameworks, and run the scanner continuously with the Kubescape Operator."
sidebar:
  label: "Kubescape"
  order: 50
---

Download the [Kubescape PDF](/field-manuals/kubescape.pdf) for offline use, the [EPUB](/field-manuals/epub/kubescape.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubescape-field-manual).

## About This Manual

This manual covers Kubescape as a Kubernetes security posture and compliance scanner: the CLI's cluster, manifest, Helm chart, and image scans; the named compliance frameworks it scores against; deploying the Kubescape Operator so scanning runs continuously inside a cluster instead of as a one-off command; reading vulnerability and misconfiguration results; accepting a finding through an exception instead of silencing the whole check; and the operations work of upgrading, running disconnected, and reviewing the operator's own access. It leaves out ARMO's commercial SaaS dashboard beyond the one optional setting that connects to it, the eBPF-based runtime detection and remediation capabilities (both off by default and each a bigger commitment on its own), and general Kubernetes RBAC and admission concepts, which [the Kubernetes Security manual](/docs/kubernetes_security/) owns. You need a disposable lab cluster and `kubectl` access to follow the operator sections; the CLI sections need only a kubeconfig or a local checkout of manifests.

This manual was written against **Kubescape CLI v4.0.21** (released 2026-11-13) and the **`kubescape-operator` Helm chart v1.42.0** (app version 1.42.0, released 2026-11-06), which installs component images `kubescape:v4.0.20`, `kubevuln:v0.3.578`, `node-agent:v0.3.310`, `operator:v0.2.209`, `storage:v0.0.382`, and `synchronizer:v0.0.175`. Every command, flag, framework name, and custom resource in this manual was checked against the official Kubescape and ARMO documentation, the `kubescape/kubescape`, `kubescape/regolibrary`, and `kubescape/helm-charts` repositories, and a local `helm template` render of the chart, on 2026-12-12. On that same date, the [Cloud Native Computing Foundation](https://www.cncf.io/) project page for Kubescape confirmed its maturity level as **Incubating**, the middle of the foundation's three levels (Sandbox, Incubating, Graduated); there is no public record of it moving to Graduated.

## What It Is

A Kubernetes cluster drifts from a secure baseline the same way any system does: a Deployment ships without a resource limit, a Pod runs as root because nobody set `runAsNonRoot`, a Secret gets mounted somewhere it should not, an image sits for months with an unpatched CVE (Common Vulnerabilities and Exposures entry, the public ID for a known flaw). Kubescape is an open source scanner that finds that drift. It reads a Kubernetes object, whether live in a cluster or sitting in a YAML file, and checks it against a set of rules. Point it at a cluster, a directory of manifests, a Helm chart, a Git repository, or a container image, and it reports what is wrong and how serious it is.

Kubescape groups its rules two ways, and both matter for how you read a report:

- **Configuration scanning** (also called posture or misconfiguration scanning) checks how an object is built: does the container run privileged, does the Pod have a NetworkPolicy, is the API server's anonymous authentication on. These are the controls in [the Kubernetes Security manual](/docs/kubernetes_security/), evaluated and scored automatically instead of read off a checklist by hand.
- **Vulnerability scanning** checks what runs inside a container image: which packages are installed, and whether any of them carry a published CVE. This is the same kind of work [the Trivy manual](/docs/trivy/) covers in depth; Kubescape's own vulnerability engine is [Grype](https://github.com/anchore/grype), from Anchore, not Trivy, so expect its CVE output to look like Grype's rather than Trivy's, even though both tools answer the same question.

A **framework** is a named, versioned collection of **controls**; a control is one rule, such as "containers must not run as UID 0." Kubescape ships frameworks for the NSA and CISA (Cybersecurity and Infrastructure Security Agency) Kubernetes Hardening Guidance, several versions of the CIS (Center for Internet Security) Kubernetes Benchmark, the MITRE ATT&CK matrix for containers, and others covered in [Scan Against a Compliance Framework](#scan-against-a-compliance-framework). Scoring a cluster against a framework is what turns a list of failed checks into a single number a manager or an auditor can read.

Kubescape entered the CNCF Sandbox, the entry stage for a new project, in December 2022, and moved to Incubating, the middle stage, in January 2025; a project reaches Graduated, the top stage, only after further review, which has not happened for Kubescape as of this manual's check date.

You can run Kubescape two ways, and most clusters end up using both. The **CLI** (`kubescape`) is a single binary you run by hand or in CI: point it at a target, get a report, done. The **Kubescape Operator** is a set of Kubernetes Deployments and DaemonSets that watch the cluster continuously, rescanning on a schedule and on every change, and storing results as objects you query with `kubectl`. [Deploy Kubescape](#deploy-kubescape) and [Read Scan Results From the Cluster](#read-scan-results-from-the-cluster) cover the difference in practice.

Kubescape's posture scanning reports; it does not block anything by itself outside of one optional admission webhook. [Kyverno](/docs/kyverno/) owns admission-time enforcement: Kyverno sits in the API server's request path and can refuse an object outright, where Kubescape's default mode scores and records it after the fact. [Falco](/docs/falco/) owns a third question again: it watches running processes for live, syscall-level threat behavior, where Kubescape's scans are point-in-time or scheduled snapshots of configuration and image content. The three answer "may this object be created," "is this configuration and these images acceptable," and "is a running workload doing something it should not," in that order, and a mature estate usually runs more than one.

## Install the Kubescape CLI

Every CLI workflow in this manual starts with the binary on your workstation or CI runner. Kubescape ships as a single static binary with no required dependencies beyond network access to pull its control definitions and, for image scans, a vulnerability database.

Install it with Homebrew on macOS or Linux:

```console
$ brew install kubescape
```

Or run the project's install script, which detects your OS and architecture, downloads the matching release, and verifies the download against a `checksums.sha256` manifest published with the release before it places the binary on your `PATH`:

```console
$ curl -s https://raw.githubusercontent.com/kubescape/kubescape/master/install.sh | /bin/bash
```

The script fails closed if the checksum manifest or your binary's entry in it is missing, so a stripped-down mirror cannot silently hand you an unverified file. That check binds the binary to the project's own manifest, not to a cryptographic signing identity; the script leaves Sigstore and SLSA provenance verification as a manual step for anyone who wants that stronger guarantee. Pin a specific release instead of the latest one with `-v`:

```console
$ curl -s https://raw.githubusercontent.com/kubescape/kubescape/master/install.sh | /bin/bash -s -- -v v4.0.21
```

A `kubectl` plugin install works the same way through Krew:

```console
$ kubectl krew install kubescape
```

Confirm the version you installed:

```console
$ kubescape version
```

## Scan a Cluster

With the binary installed, the fastest way to see what Kubescape does is to point it at a cluster using your current kubeconfig context. Use a lab cluster you do not depend on for anything else the first time, since the scan deploys a temporary agent across every node.

```console
$ kubescape scan
```

With no path and no URL, `kubescape scan` reads the cluster behind your current `kubectl` context, not a local file. It checks every control in its default framework set and prints a posture overview grouped into categories such as control plane, access control, secrets, network, and workload, each with a pass or fail count and the resources behind it.

Part of that scan needs data the Kubernetes API cannot give it, such as the kubelet's own configuration file or the kernel version on a node. For that, Kubescape rolls out a short-lived DaemonSet called the host scanner into its own namespace, reads what it needs from each node's filesystem, and deletes the DaemonSet and namespace again when the scan finishes. If a node cannot schedule that DaemonSet, for example because of a taint with no matching toleration, Kubescape reports the node-level controls as inconclusive for that node rather than failing the whole scan.

Narrow a scan to the namespaces you actually own, which matters on a shared or multi-tenant cluster:

```console
$ kubescape scan --include-namespaces payments,checkout
```

Or scan everything except the namespaces you do not control:

```console
$ kubescape scan --exclude-namespaces kube-system,kube-public
```

A bare `kubescape scan` is informational: it always exits `0`, regardless of how many controls fail. [Score Compliance and Gate a Pipeline](#score-compliance-and-gate-a-pipeline) covers the flags that turn specific results into a failing exit code.

## Scan Against a Compliance Framework

A plain `kubescape scan` evaluates the cluster against Kubescape's default set of frameworks at once, which is useful for a first look but not for proving compliance with one named standard. `kubescape list frameworks` prints every framework the installed CLI ships, each with the name you pass to `kubescape scan framework <name>`.

```console
$ kubescape list frameworks
```

The frameworks that matter most for a general Kubernetes cluster:

| Framework name | What it is |
| --- | --- |
| `nsa` | The NSA and CISA's Kubernetes Hardening Guidance: baseline hardening advice for pods, network policy, authentication, and logging. |
| `cis-v1.12.0` | The current CIS Kubernetes Benchmark, the Center for Internet Security's consensus checklist for a vanilla cluster's control plane and nodes. Kubescape also ships `cis-v1.10.0` for an older benchmark version. |
| `cis-eks-t1.8.0`, `cis-aks-t1.8.0`, `cis-gke-v1.9.0` | CIS benchmark variants for Amazon EKS, Azure AKS, and Google GKE, which score the settings each managed service controls differently from a self-managed cluster. Kubescape also ships `cis-eks-t1.7.0` and `cis-aks-t1.2.0` for older benchmark versions. |
| `mitre` | The MITRE ATT&CK matrix for containers, which maps findings to adversary techniques rather than to a hardening checklist. |

Run one framework by name:

```console
$ kubescape scan framework nsa
```

Kubescape also ships several smaller or more specialized frameworks: `soc2` (controls relevant to a SOC 2 audit), `security` (general security threat controls), `ism` (the Australian Signals Directorate's Information Security Manual, evaluated as partial evidence rather than full compliance), `ClusterScan` and `WorkloadScan` (narrower control sets scoped to a cluster or a single workload), `NodeVulnerabilities` (known CVEs in the control plane, kubelet, and container runtime binaries themselves, as opposed to the CVEs in your own workload images), `AgentRuntimeHardening` (evidence-based checks for AI agent sandbox custom resources, a newer and narrower addition), and `AllControls` (every control, with no framework grouping). `ArmoBest` and `DevOpsBest` are ARMO's own curated control sets rather than external standards.

Run a single control by its ID when you only care about one rule, for example during a fix:

```console
$ kubescape scan control C-0005 -v
```

List every control Kubescape knows about, with the frameworks each one belongs to:

```console
$ kubescape list controls
```

## Scan Manifests, a Helm Chart, or a Git Repository

Configuration scanning does not need a running cluster at all. The same engine that scores a live cluster can score the YAML you are about to apply, which catches a misconfiguration in review instead of in production.

Scan a directory of plain manifests:

```console
$ kubescape scan ./manifests/
```

Point Kubescape at a directory containing a `Chart.yaml` and it renders the chart with its default `values.yaml` before scanning the result; override the values the same way you would with `helm template`:

```console
$ kubescape scan ./charts/app/ --set image.tag=1.4.2
```

Scan a Git repository directly, without cloning it yourself first:

```console
$ kubescape scan https://github.com/<org>/<repo>
```

A manifest scan cannot see anything the API server or a node would tell it: it has no live Secret data, no actual Pod status, and no kubelet configuration, so every control that depends on cluster state is skipped rather than guessed at. Treat a clean manifest scan as a gate before `kubectl apply` or `helm install`, not as a substitute for scanning the cluster itself afterward.

## Score Compliance and Gate a Pipeline

A posture scan on its own is a report; a CI gate needs a number and an exit code. Kubescape computes two related scores. The **control compliance score** is the share of scanned resources that passed one control. The **framework compliance score** is the average of every control's score inside that framework. Both appear in the normal scan output; `--format json` gives you the raw numbers to parse.

Fail the build when a framework's score falls below a threshold. This flag only affects `scan framework`, `scan control`, and a plain scan run with `--view resource` or `--view control`; a default cluster-wide posture scan ignores it:

```console
$ kubescape scan framework nsa --compliance-threshold 80
```

Fail on severity instead of, or alongside, a score. This flag applies to every scan view and is evaluated against the full report before any display filtering, so a narrower `--format` or view cannot hide a finding from the gate:

```console
$ kubescape scan framework cis-v1.12.0 --severity-threshold high
```

Write a machine-readable report for a pipeline to upload or archive. Supported formats vary slightly by subcommand but commonly include `json`, `sarif` (for GitHub code scanning), `junit`, `csv`, `markdown`, `html`, `pdf`, and `github-actions`:

```console
$ kubescape scan framework nsa --format json --output report.json
```

The usual pipeline shape mirrors any other scanner's: one run that writes the full report as an artifact with no gate, and a second, narrower run whose exit code the pipeline actually checks.

## Scan a Container Image for Vulnerabilities

Vulnerability scanning is a separate command from posture scanning, because it is a separate question: not "is this object configured safely" but "does this image carry a known CVE."

```console
$ kubescape scan image registry.example.test/app:1.4.2
```

Scan several images in one run and write a CSV for a ticket or a spreadsheet:

```console
$ kubescape scan image nginx:1.27 redis:7 --format csv --output images.csv
```

Fail the run only on vulnerabilities at or above a severity, evaluated across every image in the command:

```console
$ kubescape scan image registry.example.test/app:1.4.2 --severity-threshold high
```

Two narrower gates exist for teams that prioritize by real-world exploitation rather than severity alone: `--fail-on-kev` fails on any vulnerability listed in CISA's Known Exploited Vulnerabilities catalog, and `--epss-threshold <0 to 1>` fails above a given EPSS (Exploit Prediction Scoring System) probability. [Accept or Suppress a Finding](#accept-or-suppress-a-finding) covers waiving a specific CVE instead of failing the whole image on it.

## Deploy Kubescape

Everything so far runs as a one-off command from your workstation or CI runner. The Kubescape Operator is a different thing: a set of controllers that run inside the cluster so posture and vulnerability scanning happen continuously, on a schedule and on every change, with results stored as Kubernetes objects instead of printed to a terminal and discarded. The project supports exactly one way to install it. Docker Compose does not apply: the operator depends on the Kubernetes API, an aggregated API server for its own result types, and a DaemonSet on every node, none of which mean anything outside a cluster.

### On Kubernetes With Helm

Choose Helm whenever you want continuous, cluster-side scanning that feeds `kubectl`-queryable results, rather than a scan you run and read once. The project publishes the official chart, [`kubescape/kubescape-operator` on Artifact Hub](https://artifacthub.io/packages/helm/kubescape/kubescape-operator), and its own chart README states plainly that Helm (or ArgoCD, pointed at the same chart) is the only supported installation path; other tooling, including a hand-written set of manifests, risks the CRDs and TLS certificates the chart manages for you being set up incorrectly.

Add the chart repository:

```console
$ helm repo add kubescape https://kubescape.github.io/helm-charts/
```

Refresh the index:

```console
$ helm repo update kubescape
```

Save the settings you are likely to change as `values.yaml`:

```yaml
# Cluster name shown in scan results and, if you connect one, the ARMO dashboard.
# Required: the chart has no usable default.
clusterName: "lab-cluster"

capabilities:
  # Core posture (misconfiguration) scanning of live objects.
  configurationScan: enable
  # Re-scan on a schedule instead of only at install and object change.
  continuousScan: enable
  # Node-level CIS checks (kubelet, container runtime, kernel).
  nodeScan: enable
  # Image vulnerability scanning (builds SBOMs, then matches them against CVEs).
  vulnerabilityScan: enable
  # Validating admission webhook that can block objects on posture rules.
  admissionController: enable
  # eBPF-based runtime anomaly detection; off by default and a bigger commitment.
  runtimeDetection: disable
  # Lets the operator act on SecurityException and ClusterSecurityException
  # objects instead of only reporting every finding every time.
  riskAcceptance: enable

# Leave these empty for a fully self-hosted install with no ARMO cloud account.
# Set them only if you also want results synchronized to ARMO's SaaS dashboard.
account: ""
accessKey: ""
```

Install the chart pinned to the version this manual checked, into its own namespace:

```console
$ helm install kubescape kubescape/kubescape-operator --version 1.42.0 --namespace kubescape --create-namespace -f values.yaml
```

Confirm every component came up. A healthy install shows Running pods for `kubescape`, `kubevuln`, `operator`, `storage`, and a `node-agent` pod per node:

```console
$ kubectl get pods -n kubescape
```

Confirm the aggregated API server behind the `storage` component is healthy; `storage` authenticates callers through the main API server, so a `MissingEndpoints` condition here means scan results have nowhere to land:

```console
$ kubectl get apiservices | grep kubescape
```

The first continuous scan can take a few minutes to land. Once it has, list what it found:

```console
$ kubectl get workloadconfigurationscans -A
```

Upgrading across a release that changes a custom resource's schema needs one extra step, because `helm upgrade` does not touch the contents of the chart's `crds/` directory on its own:

```console
$ helm pull kubescape/kubescape-operator --version 1.42.0 --untar --untardir /tmp/kubescape-chart && kubectl apply --server-side --force-conflicts -f /tmp/kubescape-chart/kubescape-operator/crds/
```

### On Kubernetes With Manifests

Skip this. The project's own chart documentation states that Helm or ArgoCD against the same chart are the only supported paths, and warns that other tools, including Kustomize or a hand-maintained set of manifests, can produce a cluster the chart's own upgrade and certificate logic was never designed to reconcile with. There is no official plain-manifest bundle to apply instead.

### With Docker Compose

Skip this too. The operator's job is continuous, cluster-wide scanning backed by Kubernetes custom resources, an aggregated API server, and a DaemonSet; none of that has a meaning outside a Kubernetes cluster, so there is nothing for Compose to run.

Run the install above with `riskAcceptance: enable`, `account` and `accessKey` left blank, and a narrow set of capabilities as a starting point, not a finished production setup. Before you rely on it, decide where the Secret the chart creates for your `accessKey` lives if you do connect a cloud account ([the Secrets manual](/docs/secrets/) covers keeping that out of a values file in Git), and review the RBAC each component actually holds, covered in [The Operator's Access and RBAC](#the-operators-access-and-rbac) below, against [the Kubernetes Security manual](/docs/kubernetes_security/)'s general RBAC guidance.

## Read Scan Results From the Cluster

Once the operator is running, its two scan families land as different objects instead of printing to a terminal, so query them the way you would any other Kubernetes resource. Configuration scanning writes one `WorkloadConfigurationScan` per workload and a cluster-wide `WorkloadConfigurationScanSummary`, both served through the aggregated API the `storage` component runs:

```console
$ kubectl get workloadconfigurationscans -n <namespace>
```

Vulnerability scanning writes a `VulnerabilityManifest` and a `VulnerabilityManifestSummary` per scanned image, built from a `SBOM` (software bill of materials, an inventory of the packages inside the image) that the `kubevuln` component generates and matches against Grype's vulnerability feed, the same engine the CLI's `scan image` command uses:

```console
$ kubectl get vulnerabilitymanifests -n <namespace>
```

Read one report in full, the same way you would any custom resource:

```console
$ kubectl describe vulnerabilitymanifest <name> -n <namespace>
```

The `ApplicationProfile` objects the `node-agent` component builds (from runtime process and network behavior, when `relevancy` is enabled) narrow a vulnerability report to the packages a workload actually exercises, which cuts down on findings for code paths that never run. None of these objects block anything on their own; they are what [the admission controller capability](#deploy-kubescape) and the continuous-scan schedule read from, and what a dashboard or your own tooling reads to act on.

## Accept or Suppress a Finding

Not every finding gets fixed today, and the honest answer to that is a recorded, time-bound exception, not a disabled rule. Kubescape gives you three mechanisms, at three different scopes, and the assignment says plainly which to reach for: the CLI's two exception files are a one-time, scan-time filter; the in-cluster custom resources are a persistent decision the continuous scanner honors on every future run.

For a posture scan, write a JSON exceptions file and pass it with `--exceptions`. Each entry needs at least one resource matcher and one policy matcher; multiple keys in one matcher are ANDed, and separate matchers in the list are ORed:

```json
[
  {
    "name": "kube-system-hostpath-accepted",
    "policyType": "postureExceptionPolicy",
    "actions": ["alertOnly"],
    "resources": [
      {
        "designatorType": "Attributes",
        "attributes": {
          "namespace": "kube-system",
          "kind": "Pod"
        }
      }
    ],
    "posturePolicies": [
      { "controlName": "Allowed hostPath" }
    ]
  }
]
```

Run the scan with it:

```console
$ kubescape scan framework nsa --exceptions exceptions.json
```

For an image scan, the exceptions file has a different shape, because it waives a CVE rather than a posture control, and it carries its own expiry:

```json
[
  {
    "metadata": { "name": "openssl-awaiting-upstream-fix" },
    "kind": "VulnerabilitiesIgnorePolicy",
    "targets": [
      {
        "designatorType": "Attributes",
        "attributes": { "registry": "registry.example.test", "imageName": "app" }
      }
    ],
    "vulnerabilities": ["CVE-2024-6119"],
    "severities": [],
    "expirationDate": "2027-01-31"
  }
]
```

```console
$ kubescape scan image registry.example.test/app:1.4.2 --exceptions image-exceptions.json
```

Once `expirationDate` passes, Kubescape warns that the policy expired and reports the CVE again instead of silently continuing to hide it. A waived vulnerability also stops counting toward the `--fail-on-kev` and `--epss-threshold` gates, so an exception you grant for severity reasons can quietly defeat a different gate if you are not watching both.

Both of those files are local to the machine running the scan. The in-cluster equivalent is a Kubernetes custom resource the operator reads on every continuous scan, gated behind the `riskAcceptance` capability shown in [Deploy Kubescape](#deploy-kubescape). `SecurityException` is namespaced (short name `se`); `ClusterSecurityException` is cluster-scoped (short name `cse`) and additionally supports a `namespaceSelector`. Both require an `author`, a `reason`, and at least one of a `vulnerabilities` list or a `posture` list:

```yaml
apiVersion: kubescape.io/v1beta1
kind: SecurityException
metadata:
  name: legacy-image-ignores-known-cve
  namespace: payments
spec:
  author: "platform-team@example.test"
  reason: "Patched in the next base image rebuild; tracked in SEC-1234."
  expiresAt: "2027-01-31T00:00:00Z"
  match:
    resources:
      - kind: Pod
    images:
      - "registry.example.test/legacy-api:*"
  vulnerabilities:
    - vulnerability:
        id: CVE-2024-6119
      status: affected
      actionStatement: "Rebuild scheduled; mitigated by network policy in the interim."
```

Apply it like any other object:

```console
$ kubectl apply -f security-exception.yaml
```

List every exception in the cluster with its reason and expiry, so a review has something to read besides a disappearing finding:

```console
$ kubectl get securityexceptions,clustersecurityexceptions -A
```

The `vulnerabilities` entries follow the OpenVEX vocabulary: `status` is one of `not_affected`, `affected`, `fixed`, or `under_investigation`; a `not_affected` status requires a `justification` from a fixed list (for example, the vulnerable code is not present or not reachable); an `affected` status requires an `actionStatement` describing what you are doing about it instead. The `posture` entries are plainer: a `controlID`, an optional `frameworkName`, and an `action` of either `ignore` or `alert_only`. Neither CRD enforces its own expiry through Kubernetes validation, since a schema cannot compare a date to "now"; expiry is checked at scan time, so an expired exception looks the same as a valid one until the next scan runs and reports the finding again. Review the list on a schedule rather than trusting that an expired exception will visibly disappear on its own.

## Upgrade the Operator

Treat a Kubescape upgrade like any other operator upgrade: read the chart's release notes for the version range you are crossing, because a release that changes a custom resource's schema, such as the fields the `SecurityException` kind gained for OpenVEX support, needs its CRDs applied by hand first, as shown in [Deploy Kubescape](#deploy-kubescape). `helm upgrade` updates every templated object but never touches the contents of the chart's `crds/` directory, which is standard Helm behavior and not a Kubescape-specific quirk; skipping that step leaves old field definitions in place and a new release's writes to the new fields are pruned or rejected.

Upgrade with the same values file you installed with, bumping only the version:

```console
$ helm upgrade kubescape kubescape/kubescape-operator --version <new-chart-version> -n kubescape -f values.yaml
```

Confirm every component is back to Running before you consider the upgrade finished:

```console
$ kubectl get pods -n kubescape
```

`helm uninstall` removes the chart's templated objects but, following the same Helm behavior noted above, never deletes the CRDs themselves, so results and exceptions that existed before the uninstall are not silently destroyed by it; delete them explicitly if you want them gone.

## Run Kubescape Disconnected

A cluster with no route to the public internet still needs fresh compliance frameworks and a fresh vulnerability feed, so Kubescape gives each of its two scan families its own offline path.

For CLI posture scans, download the frameworks and controls you use ahead of time, on a connected machine:

```console
$ kubescape download artifacts --output ./ks-artifacts
```

Carry that directory into the disconnected environment and scan from it instead of reaching out for the latest definitions:

```console
$ kubescape scan --use-artifacts-from ./ks-artifacts
```

For vulnerability scanning, the Kubescape Operator chart can run its own local copy of the Grype vulnerability database inside the cluster instead of pulling the public feed on every scan. It is off by default:

```yaml
grypeOfflineDB:
  enabled: true
```

Enabling it rolls out a CronJob (`5 0 * * *` by default, just after midnight) that refreshes a local offline database image, `quay.io/kubescape/grype-offline-db`, pinned by the chart to a digest rather than a floating tag; `kubevuln` then matches images against that local copy. Mirror the component images themselves (`quay.io/kubescape/kubescape`, `kubevuln`, `node-agent`, `operator`, `storage`, `synchronizer`, and `grype-offline-db`) into a registry your cluster can reach, and repoint each component's `image.repository` value at it, the same pattern [the Trivy manual](/docs/trivy/) and [the Falco manual](/docs/falco/) use for their own air-gapped images. A successful render on a node with the images already cached does not prove a cold pull works; rehearse the pull from the mirror before you rely on it.

The operator also calls out once a day to report its own version; `capabilities.kubescapeOffline: enable` suppresses that one call without affecting scanning itself, which is a smaller and separate setting from the offline database above.

## The Operator's Access and RBAC

Every component the chart installs gets its own `ServiceAccount` and its own `ClusterRole` or `Role` inside the `kubescape` namespace, rather than one shared identity, so a compromise of one component does not automatically hand over every other component's access. Review this the way you would review any workload's RBAC footprint, per [the Kubernetes Security manual](/docs/kubernetes_security/)'s guidance on auditing bindings.

The grants worth knowing before you install: the `kubescape` component's `ClusterRole` can read Pods, Secrets, and ConfigMaps cluster-wide, and can `update` Namespace objects, which it uses to read and, where needed, label namespaces during a scan. The `operator` component's `ClusterRole` can get, watch, list, and delete every scan and SBOM object the other components write, and its namespaced `Role` inside `kubescape` can create, update, and delete ConfigMaps, Secrets, and CronJobs in that one namespace, which backs the scheduling work in [Read Scan Results From the Cluster](#read-scan-results-from-the-cluster). The `storage` component's `ServiceAccount` binds the built-in `system:auth-delegator` `ClusterRole`, which is the standard binding any Kubernetes aggregated API server needs to authenticate callers through the main API server, not a Kubescape-specific grant.

Two capabilities, both off by default, add more access and deserve a second look before you enable them. `remediation` grants the operator `patch` on Deployments, StatefulSets, DaemonSets, and Pods (to annotate a finding) and `create`, `update`, and `delete` on NetworkPolicies (to quarantine a workload it judges compromised); `runtimeDetection` adds the eBPF-based behavioral layer this manual otherwise leaves to [Falco](/docs/falco/). Confirm what a service account can do before you trust a values file's defaults:

```console
$ kubectl auth can-i delete networkpolicies --as system:serviceaccount:kubescape:operator -A
```

## When It Breaks

### A Scan Always Passes No Matter What You Break

Symptom: you deliberately misconfigure a test Pod, run `kubescape scan`, and every control still shows passing, or the command exits `0` in a pipeline that was supposed to fail on it.

The most likely cause is that a bare `kubescape scan` does not gate on `--compliance-threshold` at all; that flag only applies to `scan framework`, `scan control`, or a scan run with `--view resource` or `--view control`. Confirm by running the narrower form directly:

```console
$ kubescape scan framework nsa --compliance-threshold 80
```

If that still passes, check that the misconfigured object is actually in scope: compare its namespace against any `--include-namespaces` or `--exclude-namespaces` filter, and against the `excludeLabels` or `excludeNamespaces` settings if the scan runs through the operator rather than the CLI.

### Node-Level Controls Are Always Inconclusive

Symptom: every control that depends on kubelet configuration, kernel version, or open ports reports as skipped or unknown, on every node, every time.

The host scanner DaemonSet that collects this data could not schedule or could not reach the host filesystem it needs. List it while a scan is running:

```console
$ kubectl get pods -A -l app=host-scanner
```

If nothing appears, a node taint with no matching toleration, or a `PodSecurity` restricted namespace rejecting the DaemonSet's host mounts, is the usual cause; [the Kubernetes Security manual](/docs/kubernetes_security/) covers both. If the pods appear but the controls still fail, check their logs for a permissions error reading the host paths it mounts.

### The Operator Pods Never Go Ready

Symptom: after `helm install`, `kubectl get pods -n kubescape` shows pods stuck in `Pending`, `CrashLoopBackOff`, or `ContainerCreating`.

Check events for the specific failure first, since the causes differ by component:

```console
$ kubectl describe pod <pod> -n kubescape
```

A `storage` pod stuck `NotReady` on an older cluster usually means the Kubernetes version is below the chart's minimum of 1.28; the chart's own comments note that on older clusters the delegated-authentication informer never syncs. A `kubevuln` pod `OOMKilled` under load means its default memory limit is too low for the image sizes in your cluster; raise `kubevuln.resources.limits.memory` in your values file. A pod unable to pull its image in a disconnected cluster is the mirroring gap covered in [Run Kubescape Disconnected](#run-kubescape-disconnected).

### The Aggregated API Reports MissingEndpoints

Symptom: `kubectl get apiservices` shows the Kubescape `APIService` with a `False` available condition and a `MissingEndpoints` reason, and commands like `kubectl get workloadconfigurationscans` return a server error instead of results.

The `storage` Deployment behind that `APIService` is not Ready. Check it directly:

```console
$ kubectl get deployment -n kubescape storage
```

This is the same underlying cause as the previous entry on older clusters; confirm the cluster meets the chart's minimum Kubernetes version before looking anywhere else.

### Helm Upgrade Succeeds but New Exception Fields Are Rejected

Symptom: after upgrading the chart, a `SecurityException` object that worked before now fails to apply, or applies but silently drops fields like `actionStatement` or `response`.

`helm upgrade` does not update the contents of a chart's `crds/` directory on its own, so the cluster is still running an older version of the `SecurityException` schema. Apply the CRDs from the new chart version by hand, as shown in [Deploy Kubescape](#deploy-kubescape), then reapply the exception.

### An Exception Does Not Stop the Finding From Reappearing

Symptom: you applied a `SecurityException` or a CLI exceptions file, and the same finding comes back on the next scan anyway.

Check the exception's expiry first; an expired CLI exceptions entry or CRD is reported as expired rather than silently ignored, by design:

```console
$ kubectl get securityexceptions -n <namespace> -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.spec.expiresAt}{"\n"}{end}'
```

If it has not expired, check that `capabilities.riskAcceptance` is actually `enable` in the running operator's values, since the CRDs apply cleanly either way but only take effect when that capability is on. Finally, check the exception's `match` block against the resource's real namespace, kind, and image reference; a typo there means the exception never matches anything.

## Choosing Kubescape

Kubescape's case is breadth in one tool: a single operator that scores a cluster against named external standards (CIS, NSA-CISA, MITRE), scans images for CVEs, and lets you record an accepted risk as a Kubernetes object, through one Helm chart and one set of custom resources. Assembling the same coverage from [Trivy](/docs/trivy/), [Kyverno](/docs/kyverno/), and [Falco](/docs/falco/) separately gives a deeper tool in each layer: Trivy's scanning reaches further into infrastructure-as-code, secrets, and licenses; Kyverno can generate and mutate objects as well as block them, with a richer policy language; Falco's detection is live and syscall-level rather than scheduled. That depth costs three systems to operate, three upgrade cycles, and your own work mapping each tool's findings back to a named framework.

Reach for Kubescape first when a framework score (CIS, NSA-CISA) is itself the deliverable, when one install should cover both posture and vulnerability scanning before you need deeper tools, or when a small cluster does not justify three separate operators yet. Reach for the three-tool stack, or add pieces of it alongside Kubescape, once Kyverno's admission-time blocking, Falco's runtime detection, or Trivy's broader scanning depth become first-class concerns of their own.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the CLI | `curl -s https://raw.githubusercontent.com/kubescape/kubescape/master/install.sh \| /bin/bash` |
| Print the CLI version | `kubescape version` |
| Scan the current cluster | `kubescape scan` |
| Scan one framework | `kubescape scan framework nsa` |
| Scan one control | `kubescape scan control C-0005 -v` |
| Scan local manifests or a chart | `kubescape scan ./manifests/` |
| Scan a Git repository | `kubescape scan https://github.com/<org>/<repo>` |
| Scan a container image | `kubescape scan image <image>` |
| List frameworks or controls | `kubescape list frameworks`, `kubescape list controls` |
| Gate on a framework score | `kubescape scan framework <name> --compliance-threshold <0-100>` |
| Gate on severity | `kubescape scan framework <name> --severity-threshold <low\|medium\|high\|critical>` |
| Waive a posture finding | `kubescape scan framework <name> --exceptions exceptions.json` |
| Waive a CVE in an image | `kubescape scan image <image> --exceptions image-exceptions.json` |
| Download artifacts for offline use | `kubescape download artifacts --output <dir>` |
| Scan with downloaded artifacts | `kubescape scan --use-artifacts-from <dir>` |
| Add the operator's chart repository | `helm repo add kubescape https://kubescape.github.io/helm-charts/` |
| Install the operator | `helm install kubescape kubescape/kubescape-operator --version 1.42.0 -n kubescape --create-namespace -f values.yaml` |
| Check operator pods | `kubectl get pods -n kubescape` |
| List configuration scan results | `kubectl get workloadconfigurationscans -A` |
| List vulnerability scan results | `kubectl get vulnerabilitymanifests -A` |
| List in-cluster exceptions | `kubectl get securityexceptions,clustersecurityexceptions -A` |

| Framework name | Standard |
| --- | --- |
| `nsa` | NSA and CISA Kubernetes Hardening Guidance |
| `cis-v1.12.0` | CIS Kubernetes Benchmark, current version |
| `cis-eks-t1.8.0` / `cis-aks-t1.8.0` / `cis-gke-v1.9.0` | CIS Benchmark for EKS, AKS, and GKE |
| `mitre` | MITRE ATT&CK matrix for containers |
| `soc2` | Controls relevant to a SOC 2 audit |

## Sources

- [Kubescape on the CNCF projects page](https://www.cncf.io/projects/kubescape/): current maturity level (Incubating) and the dates it moved through the CNCF Sandbox and Incubating stages.
- [`kubescape/kubescape` releases](https://github.com/kubescape/kubescape/releases): CLI version history, including v4.0.21.
- [`kubescape/kubescape` README and getting-started guide](https://github.com/kubescape/kubescape): installation methods, `scan` subcommands, output formats, and compliance-threshold behavior.
- [`kubescape/kubescape` CLI reference](https://github.com/kubescape/kubescape/blob/master/docs/cli-reference.md): exact flags for `scan`, `list`, `download`, and `config`, including `--compliance-threshold`, `--severity-threshold`, `--fail-on-kev`, and `--epss-threshold`.
- [`kubescape/kubescape` image-scanning doc](https://github.com/kubescape/kubescape/blob/master/docs/image-scanning.md): `scan image` syntax and the `VulnerabilitiesIgnorePolicy` exceptions schema.
- [`kubescape/regolibrary` frameworks directory](https://github.com/kubescape/regolibrary/tree/master/frameworks): the full list of shipped frameworks and their definitions.
- [`kubescape-operator` chart on Artifact Hub](https://artifacthub.io/packages/helm/kubescape/kubescape-operator) and the [`kubescape/helm-charts` repository](https://github.com/kubescape/helm-charts): chart and app versions, `values.yaml` defaults, and the bundled CRDs.
- [ARMO Hub documentation, exceptions and risk acceptance](https://hub.armosec.io/docs/risk-acceptance-cli): the CLI posture-exceptions file schema (`postureExceptionPolicy`).
- [ARMO Hub documentation, in-cluster component RBAC](https://hub.armosec.io/docs/in-cluster-components-rbac-permissions): the service accounts, ClusterRoles, and Roles each operator component holds.
- [CNCF blog, Kubescape becomes a CNCF Incubating project](https://www.cncf.io/blog/2025/02/26/kubescape-becomes-a-cncf-incubating-project/): the announcement of the Incubating milestone.
