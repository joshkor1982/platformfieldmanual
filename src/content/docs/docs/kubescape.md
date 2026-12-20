---
title: "Kubescape Field Manual"
description: "Scan clusters, manifests, and images for misconfiguration and vulnerabilities, score them against named compliance frameworks, and run the scanner continuously with the Kubescape Operator."
sidebar:
  label: "Kubescape"
  order: 68
---

Download the [Kubescape PDF](/field-manuals/kubescape.pdf) for offline use, the [EPUB](/field-manuals/epub/kubescape.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubescape-field-manual).

## About This Manual

This manual covers Kubescape, a scanner that checks Kubernetes clusters, manifests, Helm charts, and container images for security problems and scores them against named compliance standards. It covers the command-line tool (CLI) and the in-cluster Kubescape Operator. It leaves out the commercial dashboard from ARMO, the company that started Kubescape, except for the one setting that connects to it. It also leaves out the runtime detection and remediation features (both off by default) and general Kubernetes RBAC (role-based access control) and admission concepts, which [the Kubernetes Security manual](/docs/kubernetes_security/) owns. For a first scan, start at [Install the Kubescape CLI](#install-the-kubescape-cli). For a CI (continuous integration) gate, go to [Score Compliance and Gate a Pipeline](#score-compliance-and-gate-a-pipeline). For a failure, go to [Failure Modes and Fixes](#failure-modes-and-fixes). The CLI sections need a kubeconfig or a folder of manifests; the operator sections need a lab cluster and `kubectl`.

This manual was written against **Kubescape CLI v4.0.21** (released 2026-11-13) and the **`kubescape-operator` Helm chart v1.42.0** (app version 1.42.0, released 2026-11-06), which installs component images `kubescape:v4.0.20`, `kubevuln:v0.3.578`, `node-agent:v0.3.310`, `operator:v0.2.209`, `storage:v0.0.382`, and `synchronizer:v0.0.175`. The commands, flags, framework names, and custom resources were checked against the official Kubescape and ARMO documentation and the `kubescape/kubescape`, `kubescape/regolibrary`, and `kubescape/helm-charts` repositories on 2026-12-12.

## Purpose and Scope

Kubescape is an open source security scanner for Kubernetes. It reads Kubernetes objects, live in a cluster or as YAML files, checks them against a set of rules, and reports what is wrong and how serious it is. It also scans container images for known vulnerabilities.

A cluster moves away from a secure setup over time. For example, a Deployment ships without a memory limit, a Pod runs as root because nobody set `runAsNonRoot`, or an image runs for months with an unpatched CVE (a Common Vulnerabilities and Exposures entry, the public ID for a known security flaw). Kubescape finds these problems. You can point it at a cluster, a folder of manifests, a Helm chart, a Git repository, or a container image.

Kubescape does two kinds of scanning, and a report mixes both:

- **Configuration scanning** (also called posture or misconfiguration scanning) checks how an object is built. Does the container run privileged? Does the Pod have a NetworkPolicy? Is anonymous authentication on for the API server? These are the controls that [the Kubernetes Security manual](/docs/kubernetes_security/) explains, checked and scored automatically.
- **Vulnerability scanning** checks what is inside a container image: which packages are installed, and whether any of them has a published CVE. [The Trivy manual](/docs/trivy/) covers the same kind of work. Kubescape uses a different engine, [Grype](https://github.com/anchore/grype) from Anchore, so its CVE output looks like Grype output, not Trivy output.

Two terms appear in every report. A **control** is one rule, such as "containers must not run as user ID 0." Each control has an ID such as `C-0005`. A **framework** is a named, versioned set of controls taken from a published standard. Kubescape ships frameworks for the NSA and CISA (the US National Security Agency and Cybersecurity and Infrastructure Security Agency) Kubernetes Hardening Guidance, several versions of the CIS (Center for Internet Security) Kubernetes Benchmark, the MITRE ATT&CK matrix for containers (a public catalog of attacker techniques), and others listed in [Scan Against a Compliance Framework](#scan-against-a-compliance-framework). A framework score turns a list of failed checks into one number that a manager or an auditor can read.

You can run Kubescape in two ways, and you can use both on the same cluster:

- The **CLI** (`kubescape`) is a single binary that you run by hand or in CI pipelines. You give it a target, and it prints a report and exits.
- The **Kubescape Operator** is a set of Deployments and a DaemonSet that run inside the cluster. They scan on a schedule and when objects change, and they store results as Kubernetes objects that you read with `kubectl`. [Deploy Kubescape](#deploy-kubescape) installs it.

The figure shows how the operator's parts connect, and how the CLI differs.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/kubescape-light.svg" alt="The Kubescape Operator inside a cluster, with the CLI outside it, in three lanes: outside the cluster, the control plane, and the kubescape namespace. In the kubescape namespace, the operator component watches the Kubernetes API server and, when an object changes or on a schedule, tells the kubescape component to run a configuration scan and the kubevuln component to run an image scan. Both write their results through the API server, which forwards requests for result objects to the storage component, an aggregated API server that holds them. You read the results with kubectl get through the same API server. The kubescape CLI also reads objects through the API server with your kubeconfig, but it prints a report and exits without storing anything in the cluster." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/kubescape-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Every scanner writes its results through the API server, which hands them to the storage component, so you read them with kubectl like any other object. The CLI talks to the same API server but keeps nothing in the cluster.</figcaption>
</figure>

Kubescape reports problems. It does not block anything, apart from one optional admission webhook (a check that the API server calls before it stores a new or changed object). Two other tools on this shelf answer different questions:

| Tool | Question it answers | When it acts |
| --- | --- | --- |
| [Kyverno](/docs/kyverno/) | May this object be created? | At admission, before the object exists. It can refuse the request. |
| Kubescape | Are this configuration and these images acceptable? | After the object exists, on demand or on a schedule. |
| [Falco](/docs/falco/) | Is a running workload doing something it should not? | Continuously, from system calls on each node. |

Many clusters run more than one of these. [Choosing Kubescape](#choosing-kubescape) compares them in more detail.

Kubescape is a CNCF (Cloud Native Computing Foundation) project. The foundation has three maturity levels: Sandbox, Incubating, and Graduated. Kubescape entered the Sandbox in December 2022 and moved to Incubating in January 2025. On 2026-12-12 the CNCF project page still listed it as Incubating.

## Install the Kubescape CLI

Every CLI task in this manual starts with the binary on your workstation or CI runner. Kubescape ships as one static binary. It needs network access to download control definitions and, for image scans, a vulnerability database. [Run Kubescape Disconnected](#run-kubescape-disconnected) covers networks without internet access.

Install it with Homebrew on macOS or Linux:

```console
$ brew install kubescape
```

Or run the project's install script. The script detects your operating system and CPU architecture, downloads the matching release, and checks the download against the `checksums.sha256` file published with the release. It then places the binary on your `PATH`:

```console
$ curl -s https://raw.githubusercontent.com/kubescape/kubescape/master/install.sh | /bin/bash
```

If the checksum file is missing, or has no entry for your binary, the script stops instead of installing an unverified file. This check proves the binary matches the project's checksum file. It does not prove who signed the release. If you need that stronger check, verify the release signature and its provenance yourself. The signature is made with Sigstore, a public signing service. The provenance follows SLSA (Supply-chain Levels for Software Artifacts) and records how and where the binary was built. [The Cosign manual](/docs/cosign/) explains how to verify both.

To install a specific release instead of the latest one, pass `-v`:

```console
$ curl -s https://raw.githubusercontent.com/kubescape/kubescape/master/install.sh | /bin/bash -s -- -v v4.0.21
```

To install Kubescape as a `kubectl` plugin, use Krew:

```console
$ kubectl krew install kubescape
```

Confirm the version you installed:

```console
$ kubescape version
```

## Scan a Cluster

With the binary installed, the fastest way to see what Kubescape does is to scan a cluster. The scan reads objects through the Kubernetes API and does not change them. Use a lab cluster the first time so that you can compare the report against objects you know.

First, confirm which cluster your current `kubectl` context points at, because Kubescape scans that cluster:

```console
$ kubectl config current-context
```

Run the scan:

```console
$ kubescape scan
```

With no path and no URL, `kubescape scan` reads the cluster behind your current context, not a local file. It checks every control in its default frameworks and prints a summary grouped into categories such as control plane, access control, secrets, network, and workload. Each category shows pass and fail counts and the resources behind them.

To scan a different cluster without switching your context, pass `--kube-context`:

```console
$ kubescape scan --kube-context <context-name>
```

Some controls need data that the Kubernetes API does not have, such as the kubelet configuration file or the kernel version on each node. In v4, the CLI does not deploy anything to collect this data. It reads host data objects (in the `hostdata.kubescape.cloud` API group) that the Kubescape Operator's `node-agent` DaemonSet writes on each node. On a cluster without the operator, the CLI reports those node-level controls as skipped. [Node-Level Controls Are Always Skipped](#node-level-controls-are-always-skipped) explains how to check this.

On a shared cluster, limit the scan to the namespaces you own:

```console
$ kubescape scan --include-namespaces payments,checkout
```

Or scan everything except the namespaces you do not control:

```console
$ kubescape scan --exclude-namespaces kube-system,kube-public
```

You cannot combine `--include-namespaces` and `--exclude-namespaces` in one scan.

A bare `kubescape scan` only reports. It exits `0` no matter how many controls fail. [Score Compliance and Gate a Pipeline](#score-compliance-and-gate-a-pipeline) covers the flags that make the command fail.

## Scan Against a Compliance Framework

A plain `kubescape scan` checks the cluster against several default frameworks at once. That is useful for a first look, but it does not report against one named standard. Scan one named framework to report results against that control set. Record the framework version, the resource scope, the skipped and failed checks, and any manual checks the framework still requires. A passing scan is evidence for the controls it assessed, not proof of complete compliance.

List every framework the installed CLI ships, with the name you pass to `kubescape scan framework <name>`:

```console
$ kubescape list frameworks
```

These frameworks matter most for a general Kubernetes cluster:

| Framework name | What it is |
| --- | --- |
| `nsa` | The NSA and CISA Kubernetes Hardening Guidance: baseline hardening advice for Pods, network policy, authentication, and logging. |
| `cis-v1.12.0` | The current CIS Kubernetes Benchmark, a consensus checklist for the control plane and nodes of a self-managed cluster. Kubescape also ships `cis-v1.10.0` for an older benchmark version. |
| `cis-eks-t1.8.0`, `cis-aks-t1.8.0`, `cis-gke-v1.9.0` | CIS benchmark variants for Amazon EKS, Azure AKS, and Google GKE. The cloud provider manages some settings on these services, so the checks differ from a self-managed cluster. Kubescape also ships `cis-eks-t1.7.0` and `cis-aks-t1.2.0` for older benchmark versions. |
| `mitre` | The MITRE ATT&CK matrix for containers. It maps findings to attacker techniques instead of to a hardening checklist. |

Scan against one framework:

```console
$ kubescape scan framework nsa
```

Kubescape also ships smaller or more specialized frameworks:

- `soc2`: controls relevant to a SOC 2 audit.
- `security`: general security controls.
- `ism`: the Australian Signals Directorate's Information Security Manual. Kubescape treats a pass as partial evidence, not full compliance.
- `ClusterScan` and `WorkloadScan`: smaller control sets for a whole cluster or for one workload.
- `NodeVulnerabilities`: known CVEs in the control plane, kubelet, and container runtime binaries, not in your workload images.
- `AgentRuntimeHardening`: checks for the custom resources of AI agent sandboxes, a newer and narrower addition.
- `AllControls`: every control, with no framework grouping.
- `ArmoBest` and `DevOpsBest`: control sets chosen by ARMO, not taken from an external standard.

To check one rule, for example while you fix it, scan a single control by its ID. The `-v` flag lists every resource, not only the failed ones:

```console
$ kubescape scan control C-0005 -v
```

List every control, with the frameworks each one belongs to:

```console
$ kubescape list controls
```

## Scan Manifests, a Helm Chart, or a Git Repository

Configuration scanning does not need a running cluster. The engine that scores a live cluster can also score the YAML you are about to apply. This finds a misconfiguration during review, before it reaches production.

Scan a directory of plain manifests:

```console
$ kubescape scan ./manifests/
```

If the directory contains a `Chart.yaml`, Kubescape renders the chart with its default `values.yaml` and scans the result. Override values the same way you do with `helm template`:

```console
$ kubescape scan ./charts/app/ --set image.tag=1.4.2
```

Scan a Git repository directly, without cloning it first:

```console
$ kubescape scan https://github.com/<org>/<repo>
```

A file scan cannot see anything that only the API server or a node knows. It has no Secret data, no Pod status, and no kubelet configuration, so it skips every control that needs cluster state. Use a clean file scan as a check before `kubectl apply` or `helm install`. Then scan the cluster after you deploy.

## Score Compliance and Gate a Pipeline

A scan on its own is a report. A CI gate needs a pass or fail result, which the pipeline reads from the exit code: `0` means pass and `1` means fail. Kubescape computes two scores that you can gate on:

- The **control compliance score** is the percentage of scanned resources that pass one control.
- The **framework compliance score** is the average of the control scores in that framework.

For example, if 8 of 10 Deployments pass a control, that control scores 80. Both scores appear in the normal output; `--format json` gives the raw numbers for a script to read.

To fail the build when a framework score falls below a threshold, use `--compliance-threshold`. This flag works only with `scan framework`, `scan control`, and a plain scan run with `--view resource` or `--view control`. A plain `kubescape scan` ignores it:

```console
$ kubescape scan framework nsa --compliance-threshold 80
```

To fail on severity instead of, or as well as, a score, use `--severity-threshold`. It accepts `low`, `medium`, `high`, or `critical`, and fails if any finding is at or above that level. It works in every scan view. Kubescape checks it against the full report before any display filter, so an output format or view cannot hide a finding from the gate:

```console
$ kubescape scan framework cis-v1.12.0 --severity-threshold high
```

To save a report for the pipeline to upload or archive, use `--format` and `--output`. Supported formats vary by subcommand. Common ones are `json`, `sarif` (Static Analysis Results Interchange Format, which GitHub code scanning reads), `junit` (the XML test report most CI systems display), `csv`, `markdown`, `html`, `pdf`, and `github-actions`:

```console
$ kubescape scan framework nsa --format json --output report.json
```

A common pipeline runs Kubescape twice. The first run writes the full report as a pipeline artifact and does not gate. The second run uses a threshold flag, and the pipeline checks its exit code.

## Scan a Container Image for Vulnerabilities

Vulnerability scanning uses a separate command because it answers a separate question. Posture scanning asks "is this object configured safely?" Image scanning asks "does this image contain a package with a known CVE?"

Scan one image:

```console
$ kubescape scan image registry.example.test/app:1.4.2
```

Scan several images in one run and write a Markdown report that you can attach to a ticket:

```console
$ kubescape scan image nginx:1.27 redis:7 --format markdown --output images.md
```

`scan image` accepts fewer formats than a posture scan. It does not accept `csv` or `github-actions`.

For a private registry, Kubescape uses your Docker configuration or credential helper. If neither is available, pass a username and password. The credentials apply to every image in the run, so images that need different credentials need separate runs:

```console
$ kubescape scan image registry.example.test/app:1.4.2 -u <username> -p <password>
```

To fail the run on vulnerabilities at or above a severity, use `--severity-threshold`. Kubescape checks it across every image in the command:

```console
$ kubescape scan image registry.example.test/app:1.4.2 --severity-threshold high
```

Two more gates rank vulnerabilities by real-world attacks instead of by severity alone:

- `--fail-on-kev` fails on any vulnerability in the KEV (Known Exploited Vulnerabilities) catalog, a list CISA publishes of flaws that attackers are known to use.
- `--epss-threshold <0 to 1>` fails on any vulnerability whose EPSS (Exploit Prediction Scoring System) score is at or above the value. EPSS is the estimated probability that a flaw is exploited in the next 30 days, so `0.1` means a 10 percent chance.

To waive one CVE instead of failing the whole image on it, see [Accept or Suppress a Finding](#accept-or-suppress-a-finding).

## Deploy Kubescape

The CLI runs once and prints a report. The Kubescape Operator runs inside the cluster instead. It scans on a schedule and when objects change, and it stores results as Kubernetes objects that you can query later. The operator needs the Kubernetes API, an aggregated API server for its result types, and a DaemonSet on every node, so it runs only on Kubernetes.

### On Kubernetes With Helm

Use the Helm chart when you want continuous scanning with results you can read through `kubectl`. The project publishes the chart as [`kubescape/kubescape-operator` on Artifact Hub](https://artifacthub.io/packages/helm/kubescape/kubescape-operator). The chart README states that Helm, or [Argo CD](/docs/argocd/) pointed at the same chart, is the only supported installation path. Other tools can set up the chart's CRDs (CustomResourceDefinitions, which add new object types to Kubernetes) and TLS certificates incorrectly, and the project publishes no plain-manifest bundle. There is no Docker Compose option: for a scanner outside Kubernetes, use the CLI from [Install the Kubescape CLI](#install-the-kubescape-cli). [The Helm manual](/docs/helm/) covers Helm itself.

The chart requires Kubernetes 1.28 or later. Helm refuses to install it on an older cluster. If the chart reaches an older cluster another way, the `storage` component never becomes Ready.

Add the chart repository:

```console
$ helm repo add kubescape https://kubescape.github.io/helm-charts/
```

Refresh the index:

```console
$ helm repo update kubescape
```

Save the settings you are likely to change as `values.yaml`. Each `capabilities` entry turns one feature on (`enable`) or off (`disable`). Two terms in the file need a definition. An SBOM (software bill of materials) is a list of the packages inside an image. eBPF is a Linux kernel feature that lets a program watch system activity, such as process starts and network connections, without changing the kernel.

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

Install the chart into its own namespace, pinned to the version this manual was checked against:

```console
$ helm install kubescape kubescape/kubescape-operator --version 1.42.0 --namespace kubescape --create-namespace -f values.yaml
```

Confirm that every component started. A healthy install shows Running Pods for `kubescape`, `kubevuln`, `operator`, and `storage`, and one `node-agent` Pod per node:

```console
$ kubectl get pods -n kubescape
```

The `storage` component runs an aggregated API server: an extra API server that the main Kubernetes API server forwards requests to, so that scan results look like ordinary Kubernetes objects. Confirm that it is available. The `AVAILABLE` column must show `True`; a `MissingEndpoints` reason means scan results have nowhere to go:

```console
$ kubectl get apiservices | grep kubescape
```

The first scan can take a few minutes. When it finishes, list what it found:

```console
$ kubectl get workloadconfigurationscans -A
```

Treat this install as a lab starting point, not a finished production setup. Before you rely on it, do two things. If you connect an ARMO account, decide where the Secret that holds `accessKey` lives; [the Secrets manual](/docs/secrets/) covers keeping it out of a values file in Git. Then review the access each component holds, described in [Review the Operator's Access and RBAC](#review-the-operators-access-and-rbac).

## Read Scan Results From the Cluster

The operator stores its results as objects in the cluster, so you read them with `kubectl` like any other resource. The two scan families write different object types, all served by the `storage` component's aggregated API.

Configuration scanning writes one `WorkloadConfigurationScan` per workload and a `WorkloadConfigurationScanSummary`. List them for one namespace:

```console
$ kubectl get workloadconfigurationscans -n <namespace>
```

Vulnerability scanning writes a `VulnerabilityManifest` and a `VulnerabilityManifestSummary` per scanned image. The `kubevuln` component builds an SBOM for the image and matches it against Grype's vulnerability data, the same engine that `kubescape scan image` uses. List them:

```console
$ kubectl get vulnerabilitymanifests -n <namespace>
```

Read one report in full:

```console
$ kubectl describe vulnerabilitymanifest <name> -n <namespace>
```

When the `relevancy` capability is on (the chart default), the `node-agent` component also builds `ApplicationProfile` objects. An ApplicationProfile records which files, processes, and network connections a workload uses at runtime. Kubescape uses it to prioritize the packages the workload was observed using during the learning period. A package that was not observed is not proven unreachable or safe: a request path nobody exercised can load it later. Keep the full vulnerability report, check that the profile is complete, and exercise representative workload paths before you rely on the filtered view.

None of these objects block anything. The admission webhook and your own tools read them and decide what to do.

## Accept or Suppress a Finding

Some findings cannot be fixed today. The right response is a recorded exception with a reason and an expiry date, not a disabled control. Kubescape has three ways to record one:

| Mechanism | Scope | When it applies |
| --- | --- | --- |
| CLI posture exceptions file | One control, for matching resources | Only for the scan run that passes the file |
| CLI image exceptions file | One or more CVEs, for matching images | Only for the scan run that passes the file |
| `SecurityException` or `ClusterSecurityException` resource | Controls or CVEs, in the cluster | Every operator scan, until it expires |

### Exceptions for a CLI Posture Scan

For a posture scan, write a JSON exceptions file and pass it with `--exceptions`. Each entry needs at least one resource matcher and at least one policy matcher. Inside one matcher, all keys must match. Across the matchers in a list, any one can match. This example accepts the `Allowed hostPath` control for Pods in `kube-system`:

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

Run the scan with the file:

```console
$ kubescape scan framework nsa --exceptions exceptions.json
```

### Exceptions for a CLI Image Scan

An image exceptions file has a different shape, because it waives a CVE instead of a control. It also carries its own expiry date:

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

Run the image scan with the file:

```console
$ kubescape scan image registry.example.test/app:1.4.2 --exceptions image-exceptions.json
```

After `expirationDate` passes, Kubescape warns that the policy expired and reports the CVE again. A waived vulnerability also stops counting toward the `--fail-on-kev` and `--epss-threshold` gates. An exception you grant because of severity therefore also stops those gates from failing on that CVE. Check all your gates when you write an exception.

### Exceptions in the Cluster

Both files above exist only on the machine that runs the scan. In the cluster, you record an exception as a Kubernetes resource that the operator reads on every scan. This works only when the `riskAcceptance` capability is on, as in the values file in [Deploy Kubescape](#deploy-kubescape). There are two kinds:

- `SecurityException` applies to one namespace. Its short name is `se`.
- `ClusterSecurityException` applies to the whole cluster. Its short name is `cse`. It also supports a `namespaceSelector`.

Both require an `author`, a `reason`, and at least one of a `vulnerabilities` list or a `posture` list:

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

List every exception in the cluster with its reason and expiry, so a reviewer can see what was accepted:

```console
$ kubectl get securityexceptions,clustersecurityexceptions -A
```

The `vulnerabilities` entries use the OpenVEX vocabulary. OpenVEX is an open format for stating whether a product is affected by a vulnerability. The rules are:

- `status` is one of `not_affected`, `affected`, `fixed`, or `under_investigation`.
- `not_affected` requires a `justification` from a fixed list, for example that the vulnerable code is not present or cannot be reached.
- `affected` requires an `actionStatement` that says what you are doing about it.

The `posture` entries are simpler: a `controlID`, an optional `frameworkName`, and an `action` of `ignore` or `alert_only`.

Kubernetes does not enforce `expiresAt`, because a schema cannot compare a date with the current time. Kubescape checks the date at scan time. Until the next scan runs, an expired exception looks the same as a valid one. Review the exception list on a schedule.

## Upgrade the Operator

An operator upgrade replaces every component, so read the chart release notes for every version between yours and the target first. Some releases change a custom resource schema. For example, `SecurityException` gained fields for OpenVEX support. `helm upgrade` updates every templated object but never changes the files in the chart's `crds/` directory. This is standard Helm behavior. If you skip the CRD step, the old schema stays in place and the API server drops or rejects writes to the new fields.

Download and unpack the new chart version:

```console
$ helm pull kubescape/kubescape-operator --version <new-chart-version> --untar --untardir /tmp/kubescape-chart
```

Apply its CRDs before you upgrade. Server-side apply with `--force-conflicts` takes ownership of fields that Helm set at install:

```console
$ kubectl apply --server-side --force-conflicts -f /tmp/kubescape-chart/kubescape-operator/crds/
```

Upgrade with the same values file you installed with, changing only the version:

```console
$ helm upgrade kubescape kubescape/kubescape-operator --version <new-chart-version> -n kubescape -f values.yaml
```

Confirm that every component is Running and Ready again:

```console
$ kubectl get pods -n kubescape
```

Running Pods do not prove that scanning works. Before you call the upgrade finished, confirm that the aggregated API shows `True` in the `AVAILABLE` column with `kubectl get apiservices | grep kubescape`, then wait for the next scan and check that its results are newer than the upgrade and cover the namespaces you expect.

For the same Helm reason, `helm uninstall` removes the chart's templated objects but never deletes the CRDs, so custom resources such as `SecurityException` records stay in the cluster until you delete them. Scan results served by the `storage` component's aggregated API have a separate lifecycle; do not assume CRD retention preserves them. Export the evidence you must keep, and check the configured storage retention, before you uninstall.

## Run Kubescape Disconnected

A cluster with no route to the internet still needs current frameworks and a current vulnerability database. Each scan family has its own offline path.

For CLI posture scans, download the frameworks and controls on a connected machine:

```console
$ kubescape download artifacts --output ./ks-artifacts
```

Copy that directory into the disconnected network and scan from it, so the CLI does not try to download definitions:

```console
$ kubescape scan --use-artifacts-from ./ks-artifacts
```

For vulnerability scanning, the operator chart can run its own copy of the Grype vulnerability database inside the cluster instead of downloading the public feed for every scan. It is off by default. Turn it on in `values.yaml`:

```yaml
grypeOfflineDB:
  enabled: true
```

This adds a CronJob that runs at `5 0 * * *` by default (00:05 every day). It refreshes a local database image, `quay.io/kubescape/grype-offline-db`, which the chart pins by digest instead of by tag. `kubevuln` then matches images against that local copy.

You also need every component image in a registry the cluster can reach. Mirror `quay.io/kubescape/kubescape`, `kubevuln`, `node-agent`, `operator`, `storage`, `synchronizer`, and `grype-offline-db` into your registry. Then set each component's `image.repository` value to the mirror. [The Trivy manual](/docs/trivy/) and [the Falco manual](/docs/falco/) use the same pattern. Test a pull from the mirror on a node that does not have the images cached; an install on a node that already has them does not prove the mirror works.

The operator also contacts the internet once a day to report its version. `capabilities.kubescapeOffline: enable` stops that call. It does not change scanning and is separate from the offline database above.

## Review the Operator's Access and RBAC

The operator reads every workload in the cluster, so check what access it holds before you install it. Each component gets its own `ServiceAccount` and its own `ClusterRole`, or a `Role` in the `kubescape` namespace. Separate service accounts remove unnecessary direct grants, but they do not by themselves contain a compromise to one component. Review the indirect paths too: credentials a component can read, workloads it can create (a CronJob can run as another service account and mount Secrets in its namespace), host access, and the admission rules that constrain it. Review these grants the same way you review any workload's RBAC, using [the Kubernetes Security manual](/docs/kubernetes_security/).

These grants matter most:

- The `kubescape` component's `ClusterRole` can read Pods, Secrets, and ConfigMaps in every namespace. It can also `update` Namespace objects, which it uses to read and, when needed, label namespaces during a scan.
- The `operator` component's `ClusterRole` can get, watch, list, and delete every scan and SBOM object the other components write. Its `Role` in the `kubescape` namespace can create, update, and delete ConfigMaps, Secrets, and CronJobs in that namespace, which it uses to manage scheduled scans.
- The `storage` component's `ServiceAccount` is bound to the built-in `system:auth-delegator` `ClusterRole`. Every aggregated API server needs this binding to check callers with the main API server. It is not specific to Kubescape.

Two capabilities add more access. Both are off by default. Review them before you turn them on:

- `remediation` gives the operator `patch` on Deployments, StatefulSets, DaemonSets, and Pods (to annotate a finding), and `create`, `update`, and `delete` on NetworkPolicies (to isolate a workload it judges compromised).
- `runtimeDetection` adds eBPF-based behavior detection, which this manual leaves to [Falco](/docs/falco/).

To check what a service account can do, ask the API server. This example checks whether the operator can delete NetworkPolicies:

```console
$ kubectl auth can-i delete networkpolicies --as system:serviceaccount:kubescape:operator -A
```

## Failure Modes and Fixes

Each entry starts with what you see, then gives the likely causes, the command that tells them apart, and the fix. CLI problems come first, then operator problems.

### Kubescape Scans the Wrong Cluster

Symptom: the report lists namespaces or nodes you do not recognize, or the scan fails with a connection error.

Kubescape scans the cluster behind your current `kubectl` context. The usual cause is a different context than you expected, or a kubeconfig that points at a cluster you cannot reach. Check the current context:

```console
$ kubectl config current-context
```

If the context is wrong, pass the right one to Kubescape instead of changing your shell's context:

```console
$ kubescape scan --kube-context <context-name>
```

If the context is right but the scan cannot connect, confirm that `kubectl` reaches the same cluster:

```console
$ kubectl cluster-info
```

If `kubectl` also fails, the problem is the kubeconfig or the network, not Kubescape.

### A Scan Always Passes No Matter What You Break

Symptom: you misconfigure a test Pod on purpose, run `kubescape scan`, and every control still passes, or the command exits `0` in a pipeline that should fail.

The most likely cause is that a bare `kubescape scan` ignores `--compliance-threshold`. That flag works only with `scan framework`, `scan control`, or a scan with `--view resource` or `--view control`. Run the narrower form:

```console
$ kubescape scan framework nsa --compliance-threshold 80
```

If that still passes, check that the misconfigured object is in scope. Compare its namespace with any `--include-namespaces` or `--exclude-namespaces` filter. If the operator runs the scan, compare it with the `excludeLabels` and `excludeNamespaces` settings.

### Node-Level Controls Are Always Skipped

Symptom: every control that depends on kubelet configuration, kernel version, or open ports shows as skipped or unknown, on every node, on every scan.

In v4, node data comes only from host data objects that the operator's `node-agent` DaemonSet writes. Likely causes, in order:

1. The Kubescape Operator is not installed, so nothing collects node data.
2. The operator is installed with host data collection turned off: `nodeAgent.config.hostSensor.enabled: false`. The default is `true`.
3. `node-agent` Pods are missing from some nodes, for example because of a node selector, affinity or a taint with no matching toleration, or they run but are not Ready.

Check whether the host data types exist in the cluster. The chart creates them only when host data collection is on, so an empty list means cause 1 or cause 2:

```console
$ kubectl api-resources --api-group=hostdata.kubescape.cloud
```

Compare where `node-agent` runs with the full list of nodes you intend to scan. `DESIRED` counts only the nodes the DaemonSet is eligible for, so it can be lower than your node count:

```console
$ kubectl get daemonset node-agent -n kubescape
```

List the `node-agent` Pods with their nodes, and compare them with `kubectl get nodes`:

```console
$ kubectl get pods -n kubescape -o wide | grep node-agent
```

To fix cause 1, install the operator as in [Deploy Kubescape](#deploy-kubescape). To fix cause 2, set `nodeAgent.config.hostSensor.enabled: true` in your values file and run `helm upgrade`. For cause 3, inspect the selectors, affinity and taints of each omitted node. For a Pod that exists but is not Ready, read its events and container status with `kubectl describe pod` before you change anything. Add a toleration to the `node-agent` values only when an observed scheduling failure and your intended placement call for it; [the Kubernetes Security manual](/docs/kubernetes_security/) covers taints and Pod Security admission, which can also reject the DaemonSet's host mounts.

### An Image Scan Fails With an Authentication Error

Symptom: `kubescape scan image` fails for an image in a private registry with an `unauthorized` or `denied` error, while public images scan.

Kubescape reads registry credentials from your Docker configuration or credential helper. The cause is usually that the machine running the scan, often a CI runner, has no login for that registry. Pass credentials on the command line:

```console
$ kubescape scan image registry.example.test/app:1.4.2 -u <username> -p <password>
```

One set of credentials applies to the whole run. If images come from registries with different credentials, scan them in separate runs.

### The Operator Pods Never Go Ready

Symptom: after `helm install`, `kubectl get pods -n kubescape` shows Pods stuck in `Pending`, `CrashLoopBackOff`, or `ContainerCreating`.

The causes differ by component, so read the Pod's events first:

```console
$ kubectl describe pod <pod> -n kubescape
```

Match what you see to a cause:

- A `storage` Pod stuck `NotReady`: check the server version with `kubectl version` first. Below the chart's minimum of 1.28, the chart's comments note that the delegated-authentication informer never syncs; upgrade the cluster. On a supported version, read the `storage` logs with `kubectl logs deployment/storage -n kubescape` and the conditions of the Kubescape `APIService` with `kubectl describe apiservice <apiservice-name>`, using the name from `kubectl get apiservices`.
- A `kubevuln` Pod `OOMKilled` (killed for using too much memory): its memory limit is too low for the image sizes in your cluster. Raise `kubevuln.resources.limits.memory` in your values file and run `helm upgrade`.
- A Pod with `ImagePullBackOff` in a disconnected cluster: read the error in the event. `not found` means the image or tag is not in your mirror; `unauthorized` or `denied` means the node has no credentials for the mirror; a timeout points to the network path. See [Run Kubescape Disconnected](#run-kubescape-disconnected).

### The Aggregated API Reports MissingEndpoints

Symptom: `kubectl get apiservices` shows the Kubescape `APIService` as `False` with the reason `MissingEndpoints`, and `kubectl get workloadconfigurationscans` returns a server error.

The `storage` Deployment that serves this API is not Ready. Check it:

```console
$ kubectl get deployment -n kubescape storage
```

If it is not Ready, follow the `storage` cause in [The Operator Pods Never Go Ready](#the-operator-pods-never-go-ready). On older clusters, the usual cause is a Kubernetes version below 1.28.

### Helm Upgrade Succeeds but New Exception Fields Are Rejected

Symptom: after a chart upgrade, a `SecurityException` that worked before fails to apply, or applies but loses fields such as `actionStatement` or `response`.

`helm upgrade` does not update the chart's CRDs, so the cluster still has the old `SecurityException` schema. Apply the CRDs from the new chart version as shown in [Upgrade the Operator](#upgrade-the-operator), then apply the exception again.

### An Exception Does Not Stop the Finding From Reappearing

Symptom: you applied a `SecurityException` or a CLI exceptions file, and the same finding appears on the next scan.

Check the expiry first. Kubescape reports an expired exception as expired and shows the finding again. List the names and expiry dates in a namespace:

```console
$ kubectl get securityexceptions -n <namespace> -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.spec.expiresAt}{"\n"}{end}'
```

If it has not expired, check that `capabilities.riskAcceptance` is `enable` in the values of the running release. The exception resources apply without error either way, but the operator honors them only when that capability is on. Finally, compare the exception's `match` block with the resource's real namespace, kind, and image reference. A typo there means the exception matches nothing.

## Choosing Kubescape

One Kubescape install delivers framework scoring, image scanning and recorded exceptions. [Trivy](/docs/trivy/), [Kyverno](/docs/kyverno/) and [Falco](/docs/falco/) together cover the same ground and each goes further in its own area: Trivy also scans infrastructure as code, secrets and licenses, Kyverno can create and change objects as well as block them, and Falco detects threats from system calls as they happen. The cost is three systems to run, three upgrade cycles, and your own work to map each tool's findings to a named framework.

For example, a team that must give an auditor a CIS Benchmark result for one small cluster each quarter gets it from a single Kubescape install. A team that must refuse privileged Pods before they are created needs an admission controller such as Kyverno, whichever scanner it runs.

Choose Kubescape first when:

- A framework score, such as CIS or NSA and CISA, is the thing you must deliver.
- You want one install to cover both posture and vulnerability scanning.
- The cluster is small and does not justify three separate operators yet.

Add Kyverno, Falco, or Trivy, alongside Kubescape or instead of it, when admission blocking, runtime detection, or deeper scanning becomes a requirement of its own.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the CLI | `curl -s https://raw.githubusercontent.com/kubescape/kubescape/master/install.sh \| /bin/bash` |
| Print the CLI version | `kubescape version` |
| Scan the current cluster | `kubescape scan` |
| Scan a named context | `kubescape scan --kube-context <context-name>` |
| Scan one framework | `kubescape scan framework nsa` |
| Scan one control | `kubescape scan control C-0005 -v` |
| Scan local manifests or a chart | `kubescape scan ./manifests/` |
| Scan a Git repository | `kubescape scan https://github.com/<org>/<repo>` |
| Scan a container image | `kubescape scan image <image>` |
| Scan a private image | `kubescape scan image <image> -u <username> -p <password>` |
| List frameworks or controls | `kubescape list frameworks`, `kubescape list controls` |
| Gate on a framework score | `kubescape scan framework <name> --compliance-threshold <0-100>` |
| Gate on severity | `kubescape scan framework <name> --severity-threshold <low\|medium\|high\|critical>` |
| Gate an image scan on severity | `kubescape scan image <image> --severity-threshold high` |
| Gate an image scan on known exploits | `kubescape scan image <image> --fail-on-kev` |
| Write a JSON report | `kubescape scan framework <name> --format json --output report.json` |
| Waive a posture finding | `kubescape scan framework <name> --exceptions exceptions.json` |
| Waive a CVE in an image | `kubescape scan image <image> --exceptions image-exceptions.json` |
| Download artifacts for offline use | `kubescape download artifacts --output <dir>` |
| Scan with downloaded artifacts | `kubescape scan --use-artifacts-from <dir>` |
| Add the operator's chart repository | `helm repo add kubescape https://kubescape.github.io/helm-charts/` |
| Install the operator | `helm install kubescape kubescape/kubescape-operator --version 1.42.0 -n kubescape --create-namespace -f values.yaml` |
| Download a chart version for its CRDs | `helm pull kubescape/kubescape-operator --version <new-chart-version> --untar --untardir <chart-dir>` |
| Apply new CRDs before an upgrade | `kubectl apply --server-side --force-conflicts -f <chart-dir>/kubescape-operator/crds/` |
| Upgrade the operator | `helm upgrade kubescape kubescape/kubescape-operator --version <new-chart-version> -n kubescape -f values.yaml` |
| Check operator Pods | `kubectl get pods -n kubescape` |
| Check the aggregated API | `kubectl get apiservices \| grep kubescape` |
| Check that node data exists | `kubectl api-resources --api-group=hostdata.kubescape.cloud` |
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
- [`kubescape/kubescape` CLI reference](https://github.com/kubescape/kubescape/blob/master/docs/cli-reference.md): exact flags for `scan`, `list`, `download`, and `config`, including `--kube-context`, `--host-scan`, `--compliance-threshold`, `--severity-threshold`, `--fail-on-kev`, `--epss-threshold`, and the `scan image` registry credentials.
- [`kubescape/kubescape` host sensor source at v4.0.21](https://github.com/kubescape/kubescape/tree/v4.0.21/core/pkg/hostsensorutils): the CLI reads node data from `hostdata.kubescape.cloud` objects written by the operator's `node-agent`.
- [`kubescape/kubescape` image-scanning doc](https://github.com/kubescape/kubescape/blob/master/docs/image-scanning.md): `scan image` syntax and the `VulnerabilitiesIgnorePolicy` exceptions schema.
- [`kubescape/regolibrary` frameworks directory](https://github.com/kubescape/regolibrary/tree/master/frameworks): the full list of shipped frameworks and their definitions.
- [`kubescape-operator` chart on Artifact Hub](https://artifacthub.io/packages/helm/kubescape/kubescape-operator) and the [`kubescape/helm-charts` repository](https://github.com/kubescape/helm-charts): chart and app versions, `values.yaml` defaults, and the bundled CRDs.
- [ARMO Hub documentation, exceptions and risk acceptance](https://hub.armosec.io/docs/risk-acceptance-cli): the CLI posture-exceptions file schema (`postureExceptionPolicy`).
- [ARMO Hub documentation, in-cluster component RBAC](https://hub.armosec.io/docs/in-cluster-components-rbac-permissions): the service accounts, ClusterRoles, and Roles each operator component holds.
- [CNCF blog, Kubescape becomes a CNCF Incubating project](https://www.cncf.io/blog/2025/02/26/kubescape-becomes-a-cncf-incubating-project/): the announcement of the Incubating milestone.
