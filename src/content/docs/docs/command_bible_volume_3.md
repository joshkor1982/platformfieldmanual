---
title: "Command Bible Volume 3 Field Manual"
description: "Command Bible Volume 3, Security, Delivery and Cloud: its everyday commands, one line each under a label that says what it does."
sidebar:
  label: "Command Bible Volume 3"
  order: 141
---

Download the [Command Bible Volume 3 PDF](/field-manuals/command_bible_volume_3.pdf) for offline use, the [EPUB](/field-manuals/epub/command_bible_volume_3.epub) for an e-reader, or get the whole book from [the Command Bible](/docs/command_bible/).

## About This Manual

This is volume 3 of 5 of [the Command Bible](/docs/command_bible/), the library with the prose taken out. It holds 1,007 everyday commands from 30 manuals on these shelves: Policy and Scanning; App Definition and Delivery; Cloud Providers. Each command sits under a short label that says what it does, and each tool's section links its full manual, which explains the why, the setup and the rare cases.

The Command Bible's first page explains how to read an entry, lists every tool by volume, and holds the commands to start with when something breaks. In short: `$ ` is the prompt, words in angle brackets such as `<pod>` are placeholders for your own values, and a warning line comes before every command that deletes or overwrites something. This volume matches the library's edition 1.13.1, verified against its manuals on 2026-12-18.

## Policy and Scanning

### Kyverno

The full [Kyverno manual](/docs/kyverno/) explains each of these.

#### Install and Status

**Print the CLI Version**

```console
$ kyverno version
```

**Confirm Controllers Are Running**

```console
$ kubectl -n kyverno get pods
```

**Check a Policy's Status**

```console
$ kubectl get vpol <policy>
```

#### Test and Apply Policies

**Test a Policy Against a Manifest**

```console
$ kyverno apply <policy>.yaml --resource <manifest>.yaml --detailed-results
```

**Apply Multiple Policies to Multiple Manifests**

```console
$ kyverno apply policies/ --resource manifests/
```

**Run Policy Tests**

```console
$ kyverno test .
```

#### Reports and Troubleshooting

**List Policy Reports**

```console
$ kubectl get policyreport -A
```

**Read Policy Failures in a Namespace**

```console
$ kubectl get polr -n <namespace> -o json | jq -r '.items[] | .scope.name as $r | .results[]? | select(.result == "fail") | [$r, .policy, .message] | @tsv'
```

**List Recent Policy Violation Events**

```console
$ kubectl get events -A --field-selector reason=PolicyViolation
```

**Read the Admission Controller's Logs**

```console
$ kubectl -n kyverno logs deployment/kyverno-admission-controller
```

**Read Why an Admission Pod Is Not Running**

```console
$ kubectl -n kyverno describe pod <admission-pod>
```

**Delete the Validating Webhook**

Warning: Stops all Kyverno admission checks cluster-wide until the controller re-creates the webhook.

```console
$ kubectl delete validatingwebhookconfiguration kyverno-resource-validating-webhook-cfg
```

### Falco

The full [Falco manual](/docs/falco/) explains each of these.

#### Status and Rules

**Check the Falco Version**

```console
$ falco --version
```

**Check Falco Health**

```console
$ curl -s http://127.0.0.1:8765/healthz
```

**List Loaded Rules**

```console
$ falco -L
```

**Describe One Loaded Rule**

```console
$ falco -l "Build Tool Executed in Production Container"
```

**List Available Output Fields**

```console
$ falco --list
```

#### Validate, Reload and Troubleshoot

**Validate a Rules File**

```console
$ falco -V /etc/falco/falco_rules.yaml -V /etc/falco/rules.d/build_tools.yaml
```

**Check Config and Rules Without Running**

```console
$ sudo falco --dry-run
```

**Reload Rules by Hand**

```console
$ sudo kill -HUP "$(pidof falco)"
```

**Disable or Enable Rules for One Run**

```console
$ sudo falco -o "rules[].disable.rule=Terminal shell in container" -o "rules[].enable.tag=network"
```

**Read Performance Metrics**

```console
$ curl -s http://127.0.0.1:8765/metrics | grep -E "falcosecurity_scap_n_(evts|drops)_total|cpu_usage_ratio|memory_rss"
```

### Trivy

The full [Trivy manual](/docs/trivy/) explains each of these.

#### Install and Check Version

**Install Trivy**

```console
$ brew install trivy
```

**Check the Trivy Version**

```console
$ trivy version
```

#### Scan Images, Code and Clusters

**Scan an Image for Vulnerabilities**

```console
$ trivy image registry.example.test/app:1.4.2
```

**Scan for High and Critical Fixable Issues**

```console
$ trivy image --severity HIGH,CRITICAL --ignore-unfixed registry.example.test/app:1.4.2
```

**Scan a Project Filesystem**

```console
$ trivy fs .
```

**Run a Full Gate Scan on a Repository**

```console
$ trivy fs --scanners vuln,misconfig,secret,license --severity HIGH,CRITICAL .
```

**Scan Infrastructure Code for Misconfigurations**

```console
$ trivy config ./deploy
```

**Scan a Source Tree for Secrets**

```console
$ trivy fs --scanners secret .
```

**Scan a Running Kubernetes Cluster**

```console
$ trivy k8s --report summary
```

#### SBOM, Reports and CI Gates

**Generate an SBOM for an Image**

```console
$ trivy image --format cyclonedx --output app.cdx.json registry.example.test/app@sha256:<digest>
```

**Scan an SBOM for Vulnerabilities**

```console
$ trivy sbom app.cdx.json
```

**Write a JSON Vulnerability Report**

```console
$ trivy image --format json --output report.json registry.example.test/app:1.4.2
```

**Gate a Pipeline on Fixable Findings**

```console
$ trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed registry.example.test/app@sha256:<digest>
```

#### Troubleshooting

**Clear the Scan Cache**

```console
$ trivy clean --scan-cache
```

**Debug a Database Download Failure**

```console
$ trivy image --debug --download-db-only
```

**Raise the Scan Timeout**

```console
$ trivy image --timeout 15m registry.example.test/app:1.4.2
```

### Cosign

The full [Cosign manual](/docs/cosign/) explains each of these.

#### Install and Setup

**Check the Cosign Version**

```console
$ cosign version
```

**Initialize the Sigstore Trust Root**

```console
$ cosign initialize
```

**Generate a Signing Key Pair**

```console
$ cosign generate-key-pair
```

#### Sign and Attest Images

**Sign an Image with a Key**

```console
$ cosign sign --key cosign.key registry.example.test/app@sha256:<digest>
```

**Sign an Image Keylessly**

```console
$ cosign sign registry.example.test/app@sha256:<digest>
```

**Attach a Provenance Attestation**

```console
$ cosign attest --predicate provenance.json --type slsaprovenance1 registry.example.test/app@sha256:<digest>
```

#### Verify Images and Attestations

**Verify an Image Signature with a Key**

```console
$ cosign verify --key cosign.pub registry.example.test/app@sha256:<digest>
```

**Verify a Keyless Signature by Identity**

```console
$ cosign verify --certificate-identity maintainer@example.test --certificate-oidc-issuer https://accounts.google.com registry.example.test/app@sha256:<digest>
```

**Verify an SBOM Attestation**

```console
$ cosign verify-attestation --type spdxjson --key cosign.pub registry.example.test/app@sha256:<digest>
```

**List Signatures, Attestations and SBOMs**

```console
$ cosign tree registry.example.test/app@sha256:<digest>
```

#### Files and Cleanup

**Sign a File**

```console
$ cosign sign-blob --yes --bundle release.tar.gz.sigstore.json release.tar.gz
```

**Verify a Signed File**

```console
$ cosign verify-blob --bundle release.tar.gz.sigstore.json --key cosign.pub release.tar.gz
```

**Remove All Signatures from an Image**

Warning: Deletes every signature, attestation and SBOM attached to the image.

```console
$ cosign clean --type all --force registry.example.test/app@sha256:<digest>
```

**Read the Identity in a Failed Verification**

```console
$ cosign verify --certificate-identity-regexp '.*' --certificate-oidc-issuer-regexp '.*' -o text registry.example.test/app@sha256:<digest>
```

### Linux Hardening

The full [Linux Hardening manual](/docs/linux_hardening/) explains each of these.

#### System and Access Checks

**Check the OS Release**

```console
$ cat /etc/os-release
```

**List Listening Sockets and Owning Processes**

```console
$ sudo ss -tulpn
```

**Check Time Sync Status**

```console
$ chronyc tracking
```

**Show What a User Can Run with Sudo**

```console
$ sudo -l -U <user>
```

**List Who Has Docker Group Access**

```console
$ getent group docker
```

#### SSH Configuration

**Check the SSH Daemon Config for Errors**

```console
$ sudo sshd -t
```

**Print an Effective SSH Setting**

```console
$ sudo sshd -T | grep -i permitrootlogin
```

**Restart the SSH Daemon**

```console
$ sudo systemctl restart ssh
```

**Read Why SSH Refused a Login**

```console
$ sudo journalctl -u ssh --since -30m
```

#### Firewall

**List the Active Firewall Rules**

```console
$ sudo firewall-cmd --list-all
```

**Reload the Firewall Configuration**

```console
$ sudo firewall-cmd --reload
```

#### Mandatory Access Control

**Show AppArmor Status**

```console
$ sudo aa-status
```

**Check the SELinux Enforcement Mode**

```console
$ getenforce
```

**Read Recent SELinux Denials**

```console
$ sudo ausearch -m AVC,USER_AVC -ts recent -i
```

#### Audit and Integrity

**List Active Audit Rules**

```console
$ sudo auditctl -l
```

**Apply Sysctl Settings from Files**

```console
$ sudo sysctl --system
```

**Simulate a Security Update Run**

```console
$ sudo unattended-upgrade -v --dry-run
```

**Check Files Against the AIDE Baseline**

```console
$ sudo aide -c /etc/aide/aide.conf --check
```

**Show LUKS Key Slots on a Device**

```console
$ sudo cryptsetup luksDump /dev/<device>
```

**Audit the Host with Lynis**

```console
$ sudo lynis audit system
```

### OPA

The full [OPA manual](/docs/opa/) explains each of these.

#### Check Version and Format Policies

**Check the OPA Version**

```console
$ opa version
```

**List Rego Files That Need Formatting**

```console
$ opa fmt -l authz.rego
```

**Check Rego Files for Errors**

```console
$ opa check authz.rego
```

#### Test and Trace Policies

**Evaluate a Policy Against Input**

```console
$ opa eval -d authz.rego -i input.json -f pretty 'data.authz.allow'
```

**Run Policy Tests**

```console
$ opa test . -v
```

**Gate on Test Coverage**

```console
$ opa test --coverage --threshold 80 .
```

**Trace a Rule's Evaluation**

```console
$ opa eval -d authz.rego -i input.json --format=pretty --explain=full 'data.authz.allow'
```

#### Build and Run the Server

**Build a Policy Bundle**

```console
$ opa build -b . -o bundle.tar.gz
```

**Run OPA as a Server**

```console
$ opa run --server --addr=127.0.0.1:8181 --config-file=config.yaml
```

#### Gatekeeper on Kubernetes

**Confirm Gatekeeper Pods Are Running**

```console
$ kubectl get pods -n gatekeeper-system
```

**List Constraint Templates**

```console
$ kubectl get constrainttemplates
```

**Read a Constraint's Violations**

```console
$ kubectl get k8srequiredlabels ns-must-have-team-label -o jsonpath='{.status.violations}'
```

### Kubescape

The full [Kubescape manual](/docs/kubescape/) explains each of these.

#### Cluster Scans

**Check the Kubescape Version**

```console
$ kubescape version
```

**Scan the Current Cluster**

```console
$ kubescape scan
```

**Scan Specific Namespaces**

```console
$ kubescape scan --include-namespaces payments,checkout
```

#### Compliance Framework Scans

**List Available Compliance Frameworks**

```console
$ kubescape list frameworks
```

**Scan Against a Compliance Framework**

```console
$ kubescape scan framework nsa
```

**Gate a Framework Scan on Severity**

```console
$ kubescape scan framework cis-v1.12.0 --severity-threshold high
```

#### Manifest, Repository and Image Scans

**Scan a Directory of Manifests**

```console
$ kubescape scan ./manifests/
```

**Scan a Git Repository**

```console
$ kubescape scan https://github.com/<org>/<repo>
```

**Scan a Container Image for Vulnerabilities**

```console
$ kubescape scan image registry.example.test/app:1.4.2
```

**Gate an Image Scan on Severity**

```console
$ kubescape scan image registry.example.test/app:1.4.2 --severity-threshold high
```

#### Cluster Components and Results

**Confirm Kubescape Components Are Running**

```console
$ kubectl get pods -n kubescape
```

**List Configuration Scan Results**

```console
$ kubectl get workloadconfigurationscans -n <namespace>
```

**List Accepted Security Exceptions**

```console
$ kubectl get securityexceptions,clustersecurityexceptions -A
```

**Check What the Operator's Service Account Can Do**

```console
$ kubectl auth can-i delete networkpolicies --as system:serviceaccount:kubescape:operator -A
```

### Pepr

The full [Pepr manual](/docs/pepr/) explains each of these.

#### Scaffold a Module

**Check the Node.js Version**

```console
$ node --version
```

**Print the Pepr Version**

```console
$ npx pepr --version
```

**List the Pepr Commands**

```console
$ npx pepr --help
```

**Show One Command's Flags**

```console
$ npx pepr init --help
```

**Scaffold a Module Without Prompts**

```console
$ npx pepr@2.0.9 init --name owner-policy --description "Require owner labels" --uuid owner-policy --error-behavior reject --skip-post-init --yes
```

**Scaffold a Module Interactively**

```console
$ npx pepr@2.0.9 init
```

**Scaffold a Fail-Open Module With Post-Init Steps**

```console
$ npx pepr@2.0.9 init --name label-defaults --description "Add default labels" --uuid label-defaults --error-behavior audit --yes
```

**Install the Module Dependencies**

```console
$ npm install
```

**Lint the Module**

```console
$ npx eslint .
```

#### Build and Deploy

**Build a Pepr Module**

```console
$ npx pepr build --rbac-mode scoped
```

**Print the Generated Validating Webhook**

```console
$ sed -n '/kind: ValidatingWebhookConfiguration/,$p' dist/pepr-module-owner-policy.yaml
```

**Show Failure Policy and Timeout Lines**

```console
$ grep -nE 'failurePolicy|timeoutSeconds' dist/pepr-module-owner-policy.yaml
```

**Override the Webhook Timeout for One Build**

```console
$ npx pepr build --rbac-mode scoped --timeout 5
```

**Build Into Another Output Directory**

```console
$ npx pepr build --rbac-mode scoped --output build/owner-policy
```

**Make the Zarf Package Wrap the Helm Chart**

```console
$ npx pepr build --rbac-mode scoped --zarf chart
```

**Set the Zarf Component and Release Name**

```console
$ npx pepr build --rbac-mode scoped --zarf chart --custom-name owner-policy
```

**Build With a Mirrored Controller Image**

```console
$ npx pepr build --rbac-mode scoped --custom-image registry.example.test/pepr/controller:v2.0.9
```

**Build With the Iron Bank Controller Image**

```console
$ npx pepr build --rbac-mode scoped --registry "Iron Bank"
```

**Reference an Image Pull Secret**

```console
$ npx pepr build --rbac-mode scoped --custom-image registry.example.test/pepr/controller:v2.0.9 --with-pull-secret registry-credentials
```

**Build From Another Entry Point**

```console
$ npx pepr build --rbac-mode scoped --entry-point pepr-strict.ts
```

**Bake a Log Level Into the Build**

```console
$ LOG_LEVEL=debug npx pepr build --rbac-mode scoped
```

**Build Only the Bundled Code**

```console
$ npx pepr build --no-embed
```

**Build and Push a Custom Controller Image**

```console
$ npx pepr build --rbac-mode scoped --registry-info registry.example.test/platform
```

**Show the Current kubectl Context**

```console
$ kubectl config current-context
```

**Apply the Generated Manifest**

```console
$ kubectl apply -f dist/pepr-module-owner-policy.yaml
```

**Preview Changes Before Reapplying**

```console
$ kubectl diff -f dist/pepr-module-owner-policy.yaml
```

**Wait for the Admission Rollout**

```console
$ kubectl -n pepr-system rollout status deployment/pepr-owner-policy
```

**Wait for the Watcher Rollout**

```console
$ kubectl -n pepr-system rollout status deployment/pepr-owner-policy-watcher
```

**List One Module's Deployments**

```console
$ kubectl get deployments -n pepr-system -l pepr.dev/uuid=owner-policy
```

**Deploy a Module to a Lab Cluster**

```console
$ npx pepr deploy --yes
```

**Deploy With a Custom Controller Image**

```console
$ npx pepr deploy --image registry.example.test/pepr/controller:v2.0.9 --yes
```

**Force Deploy Over Changed Fields**

```console
$ npx pepr deploy --force --yes
```

**Create an Image Pull Secret in pepr-system**

```console
$ npx pepr deploy --pull-secret registry-credentials --docker-server registry.example.test --docker-username <username> --docker-password "$REGISTRY_PASSWORD" --docker-email <email>
```

#### Deploy With Helm

**Show the Chart's Values**

```console
$ helm show values ./dist/owner-policy-chart
```

**Render the Chart**

```console
$ helm template owner-policy ./dist/owner-policy-chart -f values.yaml
```

**Lint the Chart**

```console
$ helm lint ./dist/owner-policy-chart -f values.yaml
```

**Install the Module Chart**

```console
$ helm install owner-policy ./dist/owner-policy-chart -f values.yaml
```

**Check a Helm Release Status**

```console
$ helm status owner-policy
```

**Upgrade the Module Release**

```console
$ helm upgrade owner-policy ./dist/owner-policy-chart -f values.yaml
```

**Read the Release's Values**

```console
$ helm get values owner-policy
```

**List the Release's Revisions**

```console
$ helm history owner-policy
```

**Roll Back the Module Release**

```console
$ helm rollback owner-policy <revision>
```

#### Package With Zarf

**Create the Module's Zarf Package**

```console
$ uds zarf package create dist --confirm
```

**Deploy the Module's Zarf Package**

```console
$ uds zarf package deploy zarf-package-pepr-owner-policy-amd64-0.0.1.tar.zst --confirm
```

**List Deployed Zarf Packages**

```console
$ uds zarf package list
```

#### Test in a Lab Cluster

**Create the pepr-dev k3d Cluster**

```console
$ npm run k3d-setup
```

**Run the Module Locally Against k3d**

```console
$ npx pepr dev --yes
```

**Run the Module Locally Against kind**

```console
$ npx pepr dev --host host.docker.internal --yes
```

**Create the Demo Namespace**

```console
$ kubectl create namespace pepr-demo
```

**Create a ConfigMap Without an Owner**

```console
$ kubectl create configmap no-owner -n pepr-demo --from-literal=k=v
```

**Apply a ConfigMap With an Owner**

```console
$ kubectl apply -f owned-configmap.yaml
```

**Read the Mutation Annotations**

```console
$ kubectl get configmap has-owner -n pepr-demo -o jsonpath='{.metadata.annotations}{"\n"}'
```

**Show a ConfigMap's Labels**

```console
$ kubectl get configmap has-owner -n pepr-demo --show-labels
```

**Test a Write With a Server Dry Run**

```console
$ kubectl create configmap dry-run-check -n pepr-demo --from-literal=k=v --dry-run=server
```

**Apply the Scaffold's Sample Objects**

```console
$ kubectl apply -f capabilities/hello-pepr.samples.yaml
```

**Delete the Lab Cluster**

Warning: Destroys the pepr-dev cluster and everything in it.

```console
$ k3d cluster delete pepr-dev
```

#### Custom Resources and Types

**Scaffold a Namespaced CRD**

```console
$ npx pepr crd create --group cache --version v1alpha1 --kind Memcached --plural memcacheds --short-name mc
```

**Scaffold a Cluster-Scoped CRD**

```console
$ npx pepr crd create --group platform --version v1alpha1 --kind Tenant --plural tenants --short-name tn --scope Cluster
```

**Generate CRD YAML**

```console
$ npx pepr crd generate
```

**Generate CRD YAML Into Another Directory**

```console
$ npx pepr crd generate --output deploy/crds
```

**Install a Generated CRD**

```console
$ kubectl apply -f crds/memcached.yaml
```

**Confirm the API Serves a CRD**

```console
$ kubectl get crd memcacheds.cache.pepr.dev
```

**Generate Types From a Cluster CRD**

```console
$ npx pepr kfc --yes crd certificates.cert-manager.io generated
```

**Generate Types From a CRD File**

```console
$ npx pepr kfc --yes crd ./upstream/widget-crd.yaml generated
```

**List the KFC Commands**

```console
$ npx pepr kfc --yes
```

#### Monitor Decisions, Logs, and Metrics

**List Deployed Module UUIDs**

```console
$ npx pepr uuid
```

**Show One Module's UUID and Description**

```console
$ npx pepr uuid owner-policy
```

**Stream Admission Decisions**

```console
$ npx pepr monitor
```

**Stream One Module's Decisions**

```console
$ npx pepr monitor owner-policy
```

**Read Admission Logs**

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=100
```

**Read One Module's Recent Admission Logs**

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server --prefix --since=10m
```

**Follow One Module's Admission Logs**

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server -f
```

**Read One Module's Watcher Logs**

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy-watcher -c watcher --tail=100
```

**Filter Admission Answers With jq**

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server --tail=500 | jq -R -c 'fromjson? | select(.msg == "Check response")'
```

**Forward a Port to the Admission Controller**

```console
$ kubectl -n pepr-system port-forward deployment/pepr-owner-policy 3000:3000
```

**Fetch Admission Metrics**

```console
$ curl -sk https://localhost:3000/metrics | grep '^pepr_'
```

**Forward a Port to the Watcher**

```console
$ kubectl -n pepr-system port-forward deployment/pepr-owner-policy-watcher 3001:3000
```

**Fetch Watcher Metrics**

```console
$ curl -sk https://localhost:3001/metrics | grep '^pepr_'
```

**Check Enforcement With a Known-Bad Object**

```console
$ kubectl apply -f known-bad-configmap.yaml --dry-run=server
```

#### Inspect a Running Module

**Confirm Admission Pods Are Ready**

```console
$ kubectl get pods -n pepr-system -l pepr.dev/controller=admission
```

**Show Pods and Their Nodes**

```console
$ kubectl get pods -n pepr-system -o wide
```

**List One Module's Admission Pods**

```console
$ kubectl get pods -n pepr-system -l app=pepr-owner-policy
```

**List Module Deployments With UUIDs**

```console
$ kubectl get deployments -n pepr-system -L pepr.dev/uuid
```

**Show Each Controller's Image**

```console
$ kubectl get deployments -n pepr-system -o custom-columns=NAME:.metadata.name,IMAGE:.spec.template.spec.containers[0].image
```

**Describe the Admission Deployment**

```console
$ kubectl describe deployment pepr-owner-policy -n pepr-system
```

**List Recent Events in pepr-system**

```console
$ kubectl get events -n pepr-system --sort-by=.lastTimestamp
```

**List the Module Secrets**

```console
$ kubectl get secrets -n pepr-system
```

**List All Webhook Configurations**

```console
$ kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
```

**Table Validating Webhook Policies and Timeouts**

```console
$ kubectl get validatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy,TIMEOUT:.webhooks[*].timeoutSeconds
```

**Table Mutating Webhook Policies and Timeouts**

```console
$ kubectl get mutatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy,TIMEOUT:.webhooks[*].timeoutSeconds
```

**Check a Webhook's Failure Policy**

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[*].failurePolicy}{"\n"}'
```

**Print Each Webhook's Policy and Timeout**

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{range .webhooks[*]}{.name}{"\t"}{.failurePolicy}{"\t"}{.timeoutSeconds}{"\n"}{end}'
```

**Print a Webhook's Rules**

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[0].rules}{"\n"}'
```

**Print a Webhook's Namespace Selector**

```console
$ kubectl get mutatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[0].namespaceSelector}{"\n"}'
```

**Check the Webhook Service Endpoints**

```console
$ kubectl get endpointslices -n pepr-system -l kubernetes.io/service-name=pepr-owner-policy
```

**Confirm the PeprStore CRD Exists**

```console
$ kubectl get crd peprstores.pepr.dev
```

**List Every Module's Store**

```console
$ kubectl get peprstores -n pepr-system
```

**Read One Module's Store**

```console
$ kubectl get peprstore pepr-owner-policy-store -n pepr-system -o yaml
```

#### Restart Controllers and Change the Log Level

**Restart the Admission Controller**

```console
$ kubectl rollout restart deployment/pepr-owner-policy -n pepr-system
```

**Wait for the Admission Restart**

```console
$ kubectl rollout status deployment/pepr-owner-policy -n pepr-system
```

**Restart the Watcher**

```console
$ kubectl rollout restart deployment/pepr-owner-policy-watcher -n pepr-system
```

**Wait for the Watcher Restart**

```console
$ kubectl rollout status deployment/pepr-owner-policy-watcher -n pepr-system
```

**List the Controller's Environment**

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system --list
```

**Turn On Debug Logging Until the Next Apply**

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system LOG_LEVEL=debug
```

**Return to the Info Log Level**

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system LOG_LEVEL=info
```

#### Upgrade

**Pin a New Pepr Version**

```console
$ npm install --save-exact pepr@<version>
```

**Show the Installed Pepr Version**

```console
$ npm ls pepr
```

**Update Pepr Without Touching Templates**

```console
$ npx pepr update --skip-template-update --yes
```

**Update Pepr and Rewrite Template Files**

Warning: Overwrites the generated template files and the sample capability if present.

```console
$ npx pepr update
```

#### Pepr on a UDS Core Cluster

**List the UDS Core Controller Pods**

```console
$ kubectl get pods -n pepr-system
```

**Print the UDS Core Webhooks and Policies**

```console
$ kubectl get validatingwebhookconfiguration pepr-uds-core -o jsonpath='{range .webhooks[*]}{.name}{"\t"}{.failurePolicy}{"\t"}{.timeoutSeconds}{"\n"}{end}'
```

**Stream All Pepr Events**

```console
$ uds monitor pepr
```

**Stream UDS Operator Events**

```console
$ uds monitor pepr operator
```

**Stream All Policy Decisions**

```console
$ uds monitor pepr policies
```

**Stream Allowed Requests**

```console
$ uds monitor pepr allowed
```

**Stream Denied Requests**

```console
$ uds monitor pepr denied
```

**Stream Mutations**

```console
$ uds monitor pepr mutated
```

**Stream Denials and Operator Errors**

```console
$ uds monitor pepr failed
```

**Follow Denials Live**

```console
$ uds monitor pepr denied --follow
```

**Show Recent Denials With Timestamps**

```console
$ uds monitor pepr denied --since 10m --timestamps
```

**Limit Policy Decisions to One Namespace**

```console
$ uds monitor pepr policies -n podinfo
```

**Print Raw JSON Operator Logs**

```console
$ uds monitor pepr operator --since 30m --json
```

**List Policy Exemptions**

```console
$ kubectl get exemptions -A
```

**Table Exemption Policies and Matchers**

```console
$ kubectl get exemptions -n uds-policy-exemptions -o custom-columns=NAME:.metadata.name,POLICIES:.spec.exemptions[*].policies,NAMESPACE:.spec.exemptions[*].matcher.namespace,MATCH:.spec.exemptions[*].matcher.name
```

**Read One Exemption**

```console
$ kubectl get exemption <name> -n uds-policy-exemptions -o yaml
```

**Dry Run a Noncompliant Pod**

```console
$ kubectl apply -f privileged-pod.yaml --dry-run=server
```

**Apply a Noncompliant Pod to See the Denial**

```console
$ kubectl apply -f privileged-pod.yaml
```

**Confirm the Denied Pod Does Not Exist**

```console
$ kubectl get pod privileged-test -n podinfo
```

**Read Recent Denials**

```console
$ uds monitor pepr denied --since 5m
```

#### Remove a Module

**Delete a Module's Webhook Configurations**

Warning: Stops the module's enforcement at once.

```console
$ kubectl delete validatingwebhookconfiguration,mutatingwebhookconfiguration pepr-owner-policy --ignore-not-found
```

**Find Objects Still Carrying the Pepr Finalizer**

```console
$ kubectl get <kind> -A -o json | jq -r '.items[] | select((.metadata.finalizers // []) | index("pepr.dev/finalizer")) | "\(.metadata.namespace)/\(.metadata.name)"'
```

**Delete a Module's Deployments and Services**

Warning: Deletes the module's controllers.

```console
$ kubectl delete -n pepr-system deployment,service pepr-owner-policy pepr-owner-policy-watcher --ignore-not-found
```

**Delete a Module's Secrets**

Warning: Deletes the module's certificate, path token, and code.

```console
$ kubectl delete -n pepr-system secret pepr-owner-policy-api-path pepr-owner-policy-tls pepr-owner-policy-module
```

**Delete a Module's Service Account and Store RBAC**

Warning: Deletes the module's objects named in the command.

```console
$ kubectl delete -n pepr-system serviceaccount/pepr-owner-policy role/pepr-owner-policy-store rolebinding/pepr-owner-policy-store
```

**Delete a Module's Cluster RBAC**

Warning: Deletes the module's objects named in the command.

```console
$ kubectl delete clusterrole/pepr-owner-policy clusterrolebinding/pepr-owner-policy
```

**Delete a Module's Store and Schedule Data**

Warning: Deletes the module's stored data.

```console
$ kubectl delete -n pepr-system peprstores pepr-owner-policy-store pepr-owner-policy-schedule --ignore-not-found
```

**Confirm No Module Objects Remain**

```console
$ kubectl get deployments,services,secrets,peprstores -n pepr-system
```

**Delete the Only Module From Its Manifest**

Warning: Deletes the pepr-system namespace and every module in it.

```console
$ kubectl delete -f dist/pepr-module-owner-policy.yaml
```

**Uninstall the Only Module's Helm Release**

Warning: Deletes the pepr-system namespace and every module in it.

```console
$ helm uninstall owner-policy
```

#### Admission Webhooks and Troubleshooting

**Read the Last 50 Admission Log Lines**

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=50
```

**Check the Webhook Certificate Expiry**

```console
$ kubectl get secret pepr-owner-policy-tls -n pepr-system -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -enddate
```

**Read a Module's Webhook Configurations**

```console
$ kubectl get validatingwebhookconfiguration,mutatingwebhookconfiguration pepr-owner-policy -o yaml
```

**Read the Watcher Logs**

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=watcher --tail=100
```

**Check the Watcher's Restart Count**

```console
$ kubectl get pods -n pepr-system -l app=pepr-owner-policy-watcher
```

**Check the Module's RBAC for an Action**

```console
$ kubectl auth can-i list secrets -n pepr-demo --as=system:serviceaccount:pepr-system:pepr-owner-policy
```

**Read the Crashed Container's Log**

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy --previous
```

**Describe the Admission Pods**

```console
$ kubectl describe pod -n pepr-system -l app=pepr-owner-policy
```

### Compliance

The full [Compliance manual](/docs/compliance/) explains each of these.

#### FIPS, Crypto and Scan Checks

**Check FIPS Mode State**

```console
$ fips-mode-setup --check
```

**Read the FIPS Kernel Flag**

```console
$ cat /proc/sys/crypto/fips_enabled
```

**List Available Compliance Profiles**

```console
$ oscap info --profiles /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml
```

**Check the Active Crypto Policy**

```console
$ update-crypto-policies --show
```

**Count Scan Results by Status**

```console
$ sudo oscap xccdf eval --profile xccdf_org.ssgproject.content_profile_stig /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml | grep '^Result' | sort | uniq -c
```

### STIGs in Practice

The full [STIGs in Practice manual](/docs/stigs/) explains each of these.

#### Hardening Checks and Reports

**Check the Server's SSH Ciphers and MACs**

```console
$ sudo sshd -T | grep -i -E '^(ciphers|macs)'
```

**Check an Account's Lockout Failures**

```console
$ sudo faillock --user <username>
```

**Reset an Account's Lockout Failures**

```console
$ sudo faillock --user <username> --reset
```

**Check Audit Storage Settings**

```console
$ sudo grep -E '^(space_left|disk_full_action)' /etc/audit/auditd.conf
```

**Check Which STIG Release a Profile Targets**

```console
$ oscap info --profile xccdf_org.ssgproject.content_profile_stig ssg-ubuntu2404-ds.xml
```

**Generate an HTML Report from Scan Results**

```console
$ oscap xccdf generate report --output report.html arf.xml
```

### Lula

The full [Lula manual](/docs/lula/) explains each of these.

#### OSCAL Workflow and Troubleshooting

**Check the Lula Version**

```console
$ lula version
```

**Lint an OSCAL Component Definition**

```console
$ lula tools lint -f component.yaml
```

**Validate a Component Definition**

```console
$ lula validate -f component.yaml --non-interactive
```

**Evaluate Assessment Results**

```console
$ lula evaluate -f assessment-results.yaml
```

**Compose a Component Definition**

```console
$ lula tools compose -f component.yaml -o component-composed.yaml
```

**Report on a Component Definition**

```console
$ lula report -f component-composed.yaml
```

**Find What Is Using the Web Port**

```console
$ lsof -nP -iTCP:3000 -sTCP:LISTEN
```

### Container Security

The full [Container Security manual](/docs/container_security/) explains each of these.

#### Image Scanning and Vulnerabilities

**List Available Grype Database Archives**

```console
$ grype db list
```

**Check the Grype Database Status**

```console
$ grype db status
```

**Print the User an Image Declares**

```console
$ docker image inspect --format '{{.Config.User}}' registry.example.test/apps/hello@sha256:<digest>
```

**Count Vulnerabilities by Package Type**

```console
$ trivy image --format json registry.example.test/apps/hello@sha256:<digest> | jq -r '.Results[] | "\(.Type) \(.Vulnerabilities | length)"'
```

**Suppress Findings with a VEX Document**

```console
$ trivy image --vex vex.json --show-suppressed registry.example.test/apps/hello@sha256:<digest>
```

### Node and VM Hardening

The full [Node and VM Hardening manual](/docs/node_hardening/) explains each of these.

#### New Node Checks

**Wait for First Boot and Show the Result**

```console
$ cloud-init status --wait --long
```

**Show the Node's Image Version**

```console
$ cat /etc/node-image-version
```

**Find Shared Machine IDs in a Batch**

```console
$ for host in node-01 node-02 node-03; do ssh "$host" cat /etc/machine-id; done | sort | uniq -d
```

**Find Shared SSH Host Keys in a Batch**

```console
$ for host in node-01 node-02 node-03; do ssh-keyscan -t ed25519 "$host" 2>/dev/null; done | awk '{print $3}' | sort | uniq -d
```

**Delete Copied SSH Host Keys**

Warning: New SSH connections fail until new host keys exist; keep your session open.

```console
$ sudo rm -f /etc/ssh/ssh_host_*
```

**Generate Missing SSH Host Keys**

```console
$ sudo ssh-keygen -A
```

**Restart the SSH Server**

```console
$ sudo systemctl restart ssh
```

**List Accounts With User ID 0**

```console
$ awk -F: '$3 == 0 {print $1}' /etc/passwd
```

**List Members of the sudo Groups**

```console
$ getent group sudo wheel
```

**Show What a User May Run With sudo**

```console
$ sudo -l -U <user>
```

**Check Every sudoers File**

```console
$ sudo visudo -c
```

**Search User Data for Secrets**

```console
$ sudo grep -inE 'password|passwd|token|secret' /var/lib/cloud/instance/user-data.txt
```

#### Updates and Reboots

**List Pending Upgrades**

```console
$ apt list --upgradable
```

**Show the Automatic Update Timers**

```console
$ systemctl list-timers 'apt-daily*'
```

**List Packages That Need a Reboot**

```console
$ cat /var/run/reboot-required.pkgs
```

**Check Whether RHEL Needs a Reboot**

```console
$ sudo needs-restarting -r
```

#### Node Maintenance and Troubleshooting

**Drain a Node for Maintenance**

Warning: Evicts every pod from the node and deletes any data those pods held in emptyDir volumes.

```console
$ kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data --timeout=30m
```

**Show Which Node Holds the Reboot Lock**

```console
$ kubectl -n kured get daemonset kured -o jsonpath='{.metadata.annotations.weave\.works/kured-node-lock}'
```

**Print a Kube-bench Report**

```console
$ kubectl -n kube-bench logs job/kube-bench
```

**List Pending Certificate Signing Requests**

```console
$ kubectl get csr
```

**Approve a Certificate Signing Request**

```console
$ kubectl certificate approve <csr-name>
```

**List Pod Disruption Budgets**

```console
$ kubectl get pdb -A
```

**Read fapolicyd Denials**

```console
$ sudo ausearch -m FANOTIFY -ts recent -i
```

**Show a Host Key's Fingerprint**

```console
$ ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

**Remove a Host's Old Key From known_hosts**

```console
$ ssh-keygen -R <node-name>
```

#### Disk Encryption at Boot

**Install the Pre-Boot SSH Server**

```console
$ sudo apt install dropbear-initramfs
```

**Rebuild Every Initramfs**

```console
$ sudo update-initramfs -u -k all
```

**Enter a Disk Passphrase Over SSH**

```console
$ ssh -t -p 2222 root@<node-address> cryptroot-unlock
```

**Test a Disk Passphrase**

```console
$ sudo cryptsetup open --test-passphrase /dev/<device>
```

**Start a Tang Server**

```console
$ sudo systemctl enable --now tangd.socket
```

**List a Disk's Clevis Bindings**

```console
$ sudo clevis luks list -d /dev/<device>
```

**Rebuild Every Initramfs With dracut**

```console
$ sudo dracut -fv --regenerate-all
```

## App Definition and Delivery

### Git

The full [Git manual](/docs/git/) explains each of these.

#### Setup and Configuration

**Check the Git Version**

```console
$ git --version
```

**Set the Git User Name**

```console
$ git config --global user.name "<your name>"
```

**Set the Git User Email**

```console
$ git config --global user.email "<you@example.com>"
```

**Clone a Repository**

```console
$ git clone <url>
```

**Initialize a New Repository**

```console
$ git init
```

**Set Git to Rebase on Pull**

```console
$ git config --global pull.rebase true
```

**Create the Upstream on First Push**

```console
$ git config --global push.autoSetupRemote true
```

**List Every Setting and Its File**

```console
$ git config --list --show-origin
```

**Show One Setting and Its Source**

```console
$ git config --show-origin --get user.email
```

**Set an Email for One Repository**

```console
$ git config user.email "<you@example.com>"
```

**Override a Setting for One Command**

```console
$ git -c user.email="<you@example.com>" commit -m "<message>"
```

#### Credentials and Hooks

**List Credential Helpers and Their Files**

```console
$ git config --show-origin --get-all credential.helper
```

**Store Credentials in the macOS Keychain**

```console
$ git config --global credential.helper osxkeychain
```

**Use the GitHub CLI as Credential Helper**

```console
$ gh auth setup-git
```

**Remove All Global Credential Helpers**

```console
$ git config --global --unset-all credential.helper
```

**Forget a Stored HTTPS Credential**

```console
$ printf 'protocol=https\nhost=<git-host>\n\n' | git credential reject
```

**Rewrite HTTPS URLs to SSH for a Host**

```console
$ git config --global url."git@<git-host>:".insteadOf "https://<git-host>/"
```

**List URL Rewrites**

```console
$ git config --global --get-regexp '^url\.'
```

**Run Hooks From a Shared Directory**

```console
$ git config core.hooksPath .githooks
```

**Commit Without Running Hooks**

```console
$ git commit --no-verify -m "<message>"
```

#### Signing

**Sign Commits With an SSH Key**

```console
$ git config --global gpg.format ssh
```

**Sign Every Commit**

```console
$ git config --global commit.gpgsign true
```

**List GPG Secret Keys**

```console
$ gpg --list-secret-keys --keyid-format=long
```

**Export a GPG Public Key**

```console
$ gpg --armor --export <key-id>
```

**Sign and Sign Off a Commit**

```console
$ git commit -S -s -m "<message>"
```

**Re-Sign the Last Commit**

```console
$ git commit --amend --no-edit -S
```

**Show Signature Status of Unpushed Commits**

```console
$ git log --format='%h %G? %GS %s' @{upstream}..HEAD
```

**Re-Sign Every Commit Since Main**

Warning: Rewrites every commit on the branch; push with --force-with-lease.

```console
$ git rebase --exec 'git commit --amend --no-edit -S' origin/main
```

**Verify a Commit Signature**

```console
$ git verify-commit HEAD
```

**Restart the GPG Agent**

```console
$ gpgconf --kill gpg-agent
```

#### Clone Only What You Need

**Clone the Latest Commit Only**

```console
$ git clone --depth 1 <url>
```

**Clone One Tag Snapshot**

```console
$ git clone --depth 1 --branch <tag> <url>
```

**Check Whether a Clone Is Shallow**

```console
$ git rev-parse --is-shallow-repository
```

**Fetch the Rest of a Shallow Clone**

```console
$ git fetch --unshallow
```

**Clone Without File Contents**

```console
$ git clone --filter=blob:none <url>
```

**Clone for a Sparse Checkout**

```console
$ git clone --filter=blob:none --sparse <url>
```

**Choose Directories for a Sparse Checkout**

```console
$ git sparse-checkout set <dir> <dir>
```

**Return to a Full Working Tree**

```console
$ git sparse-checkout disable
```

**Export a Tag as a Tarball**

```console
$ git archive --format=tar.gz --prefix=<name>/ -o <name>.tar.gz <tag>
```

**Bundle a Repository Into One File**

```console
$ git bundle create <file>.bundle --all
```

**Verify a Bundle**

```console
$ git bundle verify <file>.bundle
```

**Clone From a Bundle**

```console
$ git clone --branch <branch> <file>.bundle <dir>
```

#### Status and History

**Show Status with Branch Info**

```console
$ git status -sb
```

**Show Unstaged Changes**

```console
$ git diff
```

**Show Staged Changes**

```console
$ git diff --staged
```

**Show the Commit Graph**

```console
$ git log --oneline --graph --decorate --all
```

**View the Reflog**

```console
$ git reflog
```

**Show Staged Files With Status Letters**

```console
$ git diff --staged --name-status
```

**Check Staged Changes for Whitespace Errors**

```console
$ git diff --staged --check
```

**Show Script-Friendly Status**

```console
$ git status --porcelain
```

**Explain Why a Path Is Ignored**

```console
$ git check-ignore -v <path>
```

**List Untracked Files Not Ignored**

```console
$ git ls-files --others --exclude-standard
```

#### Staging and Committing

**Stage a File**

```console
$ git add <path>
```

**Stage Changes Interactively**

```console
$ git add -p
```

**Commit with a Message**

```console
$ git commit -m "<message>"
```

**Amend the Last Commit**

```console
$ git commit --amend --no-edit
```

**Commit With a Subject and a Body**

```console
$ git commit -m "<subject>" -m "<body>"
```

**Commit a Message From a File**

```console
$ git commit -F <file>
```

**Commit Nothing to Restart CI**

```console
$ git commit --allow-empty -m "<message>"
```

**Stop Tracking a Directory**

```console
$ git rm -r --cached <dir>
```

**Rename a Tracked File**

```console
$ git mv <old-path> <new-path>
```

#### Branches and Merging

**Create and Switch to a Branch**

```console
$ git switch -c <branch>
```

**Merge a Branch**

```console
$ git merge <branch>
```

**Delete a Merged Branch**

```console
$ git branch -d <branch>
```

**Show the Current Branch Name**

```console
$ git branch --show-current
```

**List Local and Remote Branches**

```console
$ git branch -a
```

**List Remote Branches Newest First**

```console
$ git for-each-ref --sort=-committerdate --format='%(committerdate:short) %(authorname) %(refname:short)' refs/remotes/origin
```

**Find Remote Branches Containing a Commit**

```console
$ git branch -r --contains <sha>
```

**Merge Only if Fast-Forward**

```console
$ git merge --ff-only <branch>
```

**Squash a Branch Into Staged Changes**

```console
$ git merge --squash <branch>
```

**Test a Merge Without Touching Files**

```console
$ git merge-tree --write-tree --name-only HEAD <branch>
```

**Point a Branch at Another Commit**

Warning: Commits only the old position reached survive only in the reflog.

```console
$ git branch -f <branch> <sha>
```

**Reset a Local Branch to Its Remote**

Warning: Drops local commits on that branch.

```console
$ git switch -C <branch> origin/<branch>
```

#### Remote Sync

**List Remotes**

```console
$ git remote -v
```

**Push the Current Branch**

```console
$ git push
```

**Push a New Branch and Set Upstream**

```console
$ git push -u origin <branch>
```

**Pull with Rebase**

```console
$ git pull --rebase
```

**Force Push Safely After a Rewrite**

Warning: Overwrites the remote branch's history; use only right after rewriting commits you own.

```console
$ git push --force-with-lease origin <branch>
```

**Pull Only When It Fast-Forwards**

```console
$ git pull --ff-only
```

**Show a Remote URL**

```console
$ git remote get-url origin
```

**Show What a Remote Tracks**

```console
$ git remote show origin
```

**List Branches on the Remote**

```console
$ git ls-remote --heads origin
```

**List Tags on the Remote**

```console
$ git ls-remote --tags origin
```

**Fetch One Branch Into a Tracking Ref**

```console
$ git fetch origin '+refs/heads/<branch>:refs/remotes/origin/<branch>'
```

**Fetch One Tag Only**

```console
$ git fetch --no-tags origin tag <tag>
```

**Count Commits Ahead and Behind**

```console
$ git rev-list --left-right --count origin/<branch>...HEAD
```

**Push HEAD to a Named Branch**

```console
$ git push origin HEAD:refs/heads/<branch>
```

**Force Push Against an Expected Commit**

Warning: Overwrites the remote branch if it is still at the expected commit.

```console
$ git push --force-with-lease=<branch>:<expected-sha> origin <branch>
```

#### Rebase and Cherry Pick

**Rebase Onto Main**

```console
$ git rebase main
```

**Edit Recent Commits Interactively**

```console
$ git rebase -i HEAD~5
```

**Continue a Rebase After Resolving Conflicts**

```console
$ git rebase --continue
```

**Abort a Rebase**

```console
$ git rebase --abort
```

**Cherry Pick a Commit**

```console
$ git cherry-pick <sha>
```

**Continue a Rebase Without an Editor**

```console
$ git -c core.editor=true rebase --continue
```

**Run Tests on Every Commit**

```console
$ git rebase --exec "<test-command>" origin/main
```

**Compare a Branch Before and After Rebase**

```console
$ git range-diff @{u} @{1} @
```

**Squash a Branch by Soft Reset**

Warning: Squashing others' commits records their work as yours.

```console
$ git reset --soft $(git merge-base origin/main HEAD)
```

**Cherry Pick and Record the Source**

```console
$ git cherry-pick -x <sha>
```

**Cherry Pick a Range of Commits**

```console
$ git cherry-pick <first-sha>^..<last-sha>
```

**Abort a Cherry Pick**

```console
$ git cherry-pick --abort
```

**Find Commits Already on Main**

```console
$ git cherry -v main <branch>
```

#### Investigate History

**Log With Chosen Fields**

```console
$ git log --format='%h %cs %an %s' -20
```

**Show Only a Commit Message**

```console
$ git show -s --format=%B <sha>
```

**Show Files a Commit Changed**

```console
$ git show --stat <sha>
```

**Find Commits That Add or Remove a String**

```console
$ git log -S"<string>" --oneline
```

**Search All Branches for a String**

```console
$ git log --all -S"<string>" --oneline
```

**Find When a File Was Added**

```console
$ git log --diff-filter=A --format='%h %cs %an %s' -- <path>
```

**Find When a File Was Deleted**

```console
$ git log --diff-filter=D --oneline -- <path>
```

**Restore a Deleted File**

```console
$ git restore --source=<sha>~1 <path>
```

**Trace a Function Through History**

```console
$ git log -L :<function>:<path>
```

**Blame a Range of Lines**

```console
$ git blame -L 10,40 <path>
```

**Show the Merge Base With Main**

```console
$ git merge-base origin/main HEAD
```

**Check Whether a Commit Is on Main**

```console
$ git merge-base --is-ancestor <sha> origin/main && echo "on main"
```

**Show an Object Type**

```console
$ git cat-file -t <name>
```

**List Files at a Commit**

```console
$ git ls-tree -r --name-only <ref>
```

**Compare Two Files Outside Git**

```console
$ git diff --no-index <file-a> <file-b>
```

**Find the Commit That Broke Something**

```console
$ git bisect run <test-command>
```

#### Undoing Changes

**Discard Unstaged Changes to a File**

Warning: Discards uncommitted changes to the file.

```console
$ git restore <path>
```

**Unstage a File**

```console
$ git restore --staged <path>
```

**Discard the Last Commit and All Changes**

Warning: Deletes the last commit and all uncommitted changes.

```console
$ git reset --hard HEAD~1
```

**Revert a Commit**

```console
$ git revert <sha>
```

**Undo the Last Commit, Keep Changes Staged**

```console
$ git reset --soft HEAD~1
```

**Match the Remote Branch Exactly**

Warning: Discards local commits and uncommitted changes to tracked files.

```console
$ git reset --hard origin/<branch>
```

**Revert Without an Editor**

```console
$ git revert --no-edit <sha>
```

**Revert a Pushed Merge Commit**

```console
$ git revert -m 1 <sha>
```

**Preview a Full Clean**

```console
$ git clean -ndx
```

**Delete Untracked and Ignored Files**

Warning: Deletes ignored files too, including local configuration.

```console
$ git clean -fdx
```

#### Stashing and Tags

**Stash Changes with a Label**

```console
$ git stash push -m "<label>"
```

**List Stashes**

```console
$ git stash list
```

**Pop the Latest Stash**

```console
$ git stash pop
```

**Create an Annotated Tag**

```console
$ git tag -a v1.4.0 -m "<message>"
```

**Stash Some Files Only**

```console
$ git stash push -m "<label>" -- <path> <path>
```

**Take One File From a Stash**

```console
$ git restore --source=stash@{0} <path>
```

**Create a Signed Tag on a Commit**

```console
$ git tag -s v1.4.0 -m "<message>" <sha>
```

**List Version Tags Newest First**

```console
$ git tag -l "v*" --sort=-v:refname
```

**Find Releases Containing a Commit**

```console
$ git tag --contains <sha>
```

**Show the Latest Reachable Tag**

```console
$ git describe --tags --abbrev=0
```

**Push Annotated Tags With the Branch**

```console
$ git push --follow-tags
```

**Verify a Signed Tag**

```console
$ git verify-tag v1.4.0
```

#### Worktrees and Submodules

**Add a Worktree on a New Branch From Main**

```console
$ git worktree add -b <branch> ../<dir> origin/main
```

**Add a Detached Worktree**

```console
$ git worktree add --detach ../<dir> <sha>
```

**List Worktrees**

```console
$ git worktree list
```

**Force-Remove a Worktree**

Warning: Deletes the worktree directory with any uncommitted work.

```console
$ git worktree remove --force ../<dir>
```

**Clear Records of Deleted Worktrees**

```console
$ git worktree prune
```

**Initialize Submodules**

```console
$ git submodule update --init --recursive
```

**Add a Submodule**

```console
$ git submodule add <url> <path>
```

**Move a Submodule to Its Newest Commit**

```console
$ git submodule update --remote <path>
```

#### Patches and Recovery

**Save Uncommitted Changes as a Patch**

```console
$ git diff > <file>.patch
```

**Check That a Patch Applies**

```console
$ git apply --check <file>.patch
```

**Apply a Patch With a Three-Way Fallback**

```console
$ git apply --3way <file>.patch
```

**Write Branch Commits as Patch Files**

```console
$ git format-patch origin/main..HEAD -o <dir>
```

**Apply Patch Files as Commits**

```console
$ git am <dir>/*.patch
```

**Show the Reflog With Timestamps**

```console
$ git reflog --date=iso
```

**Rescue a Lost Commit on a Branch**

```console
$ git branch rescue <sha>
```

**Show What Git Ignores in a Tracked File**

```console
$ git ls-files -v | grep -E '^(S|[a-z])'
```

**Clear the Skip-Worktree Flag**

```console
$ git update-index --no-skip-worktree <path>
```

#### Repository Size

**Show Repository Size on Disk**

```console
$ git count-objects -vH
```

**List Every Path Ever Committed**

```console
$ git log --all --format= --name-only | sort -u
```

**Analyze History for Large Files**

```console
$ git filter-repo --analyze
```

**Strip Large Files From All History**

Warning: Rewrites history; everyone must re-clone.

```console
$ git filter-repo --strip-blobs-bigger-than 10M
```

**Expire the Reflog Now**

Warning: Removes your ability to recover from the reflog.

```console
$ git reflog expire --expire=now --all
```

**Delete Unreachable Objects Now**

Warning: Unreachable commits cannot be recovered afterwards.

```console
$ git gc --prune=now
```

### GitLab

The full [GitLab manual](/docs/gitlab/) explains each of these.

#### Runners

**List Registered Runners**

```console
$ sudo gitlab-runner list
```

**Verify Runner Authentication**

```console
$ sudo gitlab-runner verify
```

**Check the Runner Service Status**

```console
$ sudo gitlab-runner status
```

#### Merge Requests

**List Open Merge Requests**

```console
$ glab mr list
```

**Create a Merge Request**

```console
$ glab mr create --fill
```

**Merge a Merge Request**

```console
$ glab mr merge 123 --squash --remove-source-branch
```

#### Pipelines

**Validate a Pipeline File**

```console
$ glab ci lint
```

**View the Latest Pipeline**

```console
$ glab ci view
```

**Print Pipeline Status**

```console
$ glab ci status
```

**Stream a Job Log**

```console
$ glab ci trace lint
```

**Retry a Failed Job**

```console
$ glab ci retry lint
```

#### Service Status and Backups

**Show GitLab Service Status**

```console
$ sudo gitlab-ctl status
```

**Apply Configuration Changes**

```console
$ sudo gitlab-ctl reconfigure
```

**Create a Backup**

```console
$ sudo gitlab-backup create
```

**Restore from a Backup**

Warning: Overwrites the current GitLab data with the restored backup.

```console
$ sudo gitlab-backup restore BACKUP=<backup-id>
```

### CI/CD Pipelines

The full [CI/CD Pipelines manual](/docs/pipelines/) explains each of these.

#### GitHub Actions Workflows

**List Recent Workflow Runs**

```console
$ gh run list --workflow ci.yml --limit 3
```

**Trigger a Manual Workflow Run**

```console
$ gh workflow run ci.yml --field environment=staging
```

**Show a Run's Jobs and Steps**

```console
$ gh run view <run-id>
```

**Print Logs of Failed Steps**

```console
$ gh run view <run-id> --log-failed
```

**Rerun Failed Jobs**

```console
$ gh run rerun <run-id> --failed
```

**Run a Workflow From Another Branch**

```console
$ gh workflow run ci.yml --ref <branch>
```

**Pass Workflow Inputs as JSON**

```console
$ echo '{"environment":"staging"}' | gh workflow run ci.yml --json
```

**Find the Run a Dispatch Started**

```console
$ gh run list --workflow ci.yml --branch <branch> --limit 1 --json databaseId --jq '.[0].databaseId'
```

**Show a Workflow File on a Branch**

```console
$ gh workflow view ci.yml --ref <branch> --yaml
```

**Disable a Workflow**

```console
$ gh workflow disable ci.yml
```

**Enable a Workflow**

```console
$ gh workflow enable ci.yml
```

**List Workflows Including Disabled**

```console
$ gh workflow list --all
```

#### Check Workflows Before You Push

**Lint Every Workflow File**

```console
$ actionlint
```

**Lint One Workflow File**

```console
$ actionlint .github/workflows/ci.yml
```

**Print Lint Errors One per Line**

```console
$ actionlint -oneline
```

**Create a CodeQL Database**

```console
$ codeql database create <db-dir> --language=python --build-mode=none --source-root=.
```

**Run the CodeQL Security Suite**

```console
$ codeql database analyze <db-dir> codeql/python-queries:codeql-suites/python-security-and-quality.qls --download --format=sarif-latest --output=<file>.sarif
```

**List Findings in a SARIF File**

```console
$ jq -r '.runs[].results[] | [.ruleId, .locations[0].physicalLocation.artifactLocation.uri, .locations[0].physicalLocation.region.startLine] | @tsv' <file>.sarif
```

#### Find and Read Runs

**List Failed Runs**

```console
$ gh run list --workflow ci.yml --status failure --limit 10
```

**List Runs for a Commit**

```console
$ gh run list --commit <sha>
```

**List Runs in Progress**

```console
$ gh run list --status in_progress
```

**List Runs That Never Started**

```console
$ gh run list --status startup_failure --limit 10
```

**Show Every Step of a Run**

```console
$ gh run view <run-id> --verbose
```

**Show What a Run Tested**

```console
$ gh run view <run-id> --json event,headBranch,headSha
```

**List Jobs With Their IDs**

```console
$ gh api repos/<owner>/<repo>/actions/runs/<run-id>/jobs --jq '.jobs[] | [.id, .name, .conclusion] | @tsv'
```

**Print One Job's Log**

```console
$ gh run view --job <job-id> --log
```

**Print One Job's Failed Steps**

```console
$ gh run view --job <job-id> --log-failed
```

**Read Why a Job Never Ran**

```console
$ gh api repos/<owner>/<repo>/check-runs/<job-id>/annotations --jq '.[] | [.annotation_level, .message] | @tsv'
```

**Read an Earlier Attempt's Log**

```console
$ gh run view <run-id> --attempt 1 --log
```

**Count Run Results on Main**

```console
$ gh run list --workflow ci.yml --branch main --status completed --limit 100 --json conclusion --jq 'group_by(.conclusion) | map({(.[0].conclusion): length}) | add'
```

#### Control Runs

**Watch a Run Until It Finishes**

```console
$ gh run watch <run-id>
```

**Wait for a Run in a Script**

```console
$ gh run watch <run-id> --exit-status --interval 30
```

**Check a Run by Exit Status**

```console
$ gh run view <run-id> --exit-status
```

**Rerun Every Job**

```console
$ gh run rerun <run-id>
```

**Rerun One Job**

```console
$ gh run rerun --job <job-id>
```

**Rerun With Debug Logging**

```console
$ gh run rerun <run-id> --debug
```

**Cancel a Run**

```console
$ gh run cancel <run-id>
```

**Force Cancel a Stuck Run**

```console
$ gh run cancel <run-id> --force
```

**Delete a Run**

Warning: Deletes the run's logs and artifacts for good.

```console
$ gh run delete <run-id>
```

#### Artifacts and Caches

**Download All Artifacts of a Run**

```console
$ gh run download <run-id>
```

**Download Artifacts by Pattern**

```console
$ gh run download <run-id> --pattern '<glob>' --dir <dir>
```

**List Caches**

```console
$ gh cache list --limit 50
```

**List Caches by Key Prefix**

```console
$ gh cache list --key cargo-
```

**List the Largest Caches**

```console
$ gh cache list --sort size_in_bytes --order desc
```

**Delete a Cache**

Warning: The next run rebuilds what the cache held.

```console
$ gh cache delete <key>
```

**Delete Every Cache for a Branch**

Warning: The next runs on that branch rebuild everything.

```console
$ gh cache delete --all --ref refs/heads/<branch>
```

#### Secrets, Variables and Environments

**Set a Secret**

```console
$ gh secret set API_KEY
```

**Set a Secret From a File**

```console
$ gh secret set <name> < <file>
```

**Set an Environment Secret**

```console
$ gh secret set <name> --env production
```

**List Secret Names**

```console
$ gh secret list
```

**Delete a Secret**

Warning: Workflows that read it get an empty string.

```console
$ gh secret delete <name>
```

**Set a Variable**

```console
$ gh variable set <name> --body <value>
```

**List Variables**

```console
$ gh variable list
```

**List Environments a Run Waits On**

```console
$ gh api repos/<owner>/<repo>/actions/runs/<run-id>/pending_deployments --jq '.[] | [.environment.id, .environment.name] | @tsv'
```

**Approve a Pending Deployment**

```console
$ gh api -X POST repos/<owner>/<repo>/actions/runs/<run-id>/pending_deployments -F 'environment_ids[]=<environment-id>' -f state=approved -f comment='<reason>'
```

#### Runners

**List Self-Hosted Runners**

```console
$ gh api repos/<owner>/<repo>/actions/runners
```

**Show Which Runner Took a Job**

```console
$ gh api repos/<owner>/<repo>/actions/jobs/<job-id> --jq '{runner_name, labels, status, conclusion}'
```

**Check the API Rate Limit**

```console
$ gh api rate_limit
```

#### Tekton Workflows

**List Tekton Pipelines**

```console
$ tkn pipeline list
```

**Stream Logs of the Last Pipeline Run**

```console
$ tkn pipelinerun logs --last -f
```

**Describe a Failed Task Run**

```console
$ tkn taskrun describe <taskrun>
```

### Delivery Discipline

The full [Delivery Discipline manual](/docs/delivery_discipline/) explains each of these.

#### Staged Diff Checks

**Summarize the Staged Changes**

```console
$ git diff --cached --stat
```

**List Staged File Names**

```console
$ git diff --cached --name-only
```

**Search Added Lines for Addresses and Home Paths**

```console
$ git diff --cached -U0 | grep '^+' | grep -nE '([0-9]{1,3}\.){3}[0-9]{1,3}|/home/|/Users/'
```

**Search Added Lines for Private Names**

```console
$ git diff --cached -U0 | grep '^+' | grep -niE '<name-1>|<name-2>'
```

**Check Staged Changes for Whitespace Errors and Conflict Markers**

```console
$ git diff --cached --check
```

**Scan Unmerged Commits for Secrets**

```console
$ gitleaks git --no-banner --log-opts="origin/main..HEAD" .
```

**Scan the Working Tree for Secrets**

```console
$ gitleaks dir --no-banner --redact .
```

#### Dry Runs

**Save a Terraform Plan**

```console
$ terraform plan -out=plan.tfplan
```

**Run a Playbook in Check Mode With a Diff**

```console
$ ansible-playbook -i <inventory> site.yml --check --diff
```

**Compare a Manifest With the Live Cluster**

```console
$ kubectl diff -f <manifest>.yaml
```

**Validate a Manifest Through the API Server Without Saving It**

```console
$ kubectl apply --dry-run=server -f <manifest>.yaml
```

**Show What a Push Would Update**

```console
$ git push --dry-run origin <branch>
```

#### Local Gates and CI

**Run Go Static Checks**

```console
$ go vet ./...
```

**Run Go Tests With the Race Detector and No Cache**

```console
$ go test -race -count=1 ./...
```

**Lint a Shell Script**

```console
$ shellcheck <script>.sh
```

**Watch a Pull Request's Checks**

```console
$ gh pr checks <number> --watch --fail-fast
```

**Watch a Workflow Run and Return Its Result**

```console
$ gh run watch <run-id> --exit-status
```

#### Verify Downloads

**Download a Release File**

```console
$ curl -fsSLO https://example.com/releases/<tool>-<version>-linux-amd64.tar.gz
```

**Download the Checksum File**

```console
$ curl -fsSLO https://example.com/releases/SHA256SUMS
```

**Check Downloads Against a Checksum File on Linux**

```console
$ sha256sum --check --ignore-missing SHA256SUMS
```

**Check Downloads Against a Checksum File on macOS**

```console
$ shasum -a 256 --check --ignore-missing SHA256SUMS
```

**Check a File Against One Published Hash**

```console
$ echo "<sha256-hex>  <tool>-<version>-linux-amd64.tar.gz" | sha256sum --check
```

**Show a Public Key's Fingerprint Without Importing It**

```console
$ gpg --show-keys --with-fingerprint <publisher-key>.asc
```

**Import a Publisher's Public Key**

```console
$ gpg --import <publisher-key>.asc
```

**Verify a Signed Checksum File**

```console
$ gpg --verify SHA256SUMS.asc SHA256SUMS
```

**Verify a File's Sigstore Bundle and Signer**

```console
$ cosign verify-blob --bundle <file>.sigstore.json --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/v<version>" --certificate-oidc-issuer https://token.actions.githubusercontent.com <file>
```

**Verify an Image Signature by Digest**

```console
$ cosign verify --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/v<version>" --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/<app>@sha256:<digest>
```

**Verify a File's GitHub Build Attestation**

```console
$ gh attestation verify <file> --repo <owner>/<repo>
```

#### Verify Your Own Release

**Verify the Latest Commit's Signature**

```console
$ git verify-commit HEAD
```

**Show the Latest Commit's Signature Status**

```console
$ git log -1 --format='%h %G? %s'
```

**Verify a Release Tag's Signature**

```console
$ git verify-tag v<version>
```

**Show a Go Binary's Embedded Build Information**

```console
$ go version -m <binary>
```

**Search a Binary for Text That Must Not Ship**

```console
$ strings <binary> | grep -ciE '/home/|/Users/|<internal-name>'
```

### Golden Path to Production

The full [Golden Path to Production manual](/docs/golden_path/) explains each of these.

#### Promotion and Rollout Checks

**Wait for a Rollout to Finish**

```console
$ kubectl rollout status deployment/<app> -n <namespace> --timeout=5m
```

**Wait for an Argo CD App to Sync and Go Healthy**

```console
$ argocd app wait <app> --health --sync --operation --timeout 300
```

**Revert a Promotion Commit**

```console
$ git revert --no-edit <sha>
```

**Compare Environment Overlays**

```console
$ diff <(kustomize build envs/staging) <(kustomize build envs/prod)
```

**Check Which Image Is Running**

```console
$ kubectl get deployment <app> -n <namespace> -o jsonpath='{.spec.template.spec.containers[0].image}'
```

**Find Workflows That Reach a Cluster**

```console
$ grep -rnE 'kubectl (apply|set|rollout)|helm (upgrade|install)|KUBECONFIG' .github/workflows/
```

### Argo CD

The full [Argo CD manual](/docs/argocd/) explains each of these.

#### Install and Login

**Check the CLI Version**

```console
$ argocd version --client
```

**Print the Initial Admin Password**

```console
$ argocd admin initial-password -n argocd
```

**Log In to Argo CD**

```console
$ argocd login localhost:8080 --username admin
```

**List Stored Contexts**

```console
$ argocd context
```

#### Repositories, Clusters and Applications

**List Registered Repositories**

```console
$ argocd repo list
```

**List Registered Clusters**

```console
$ argocd cluster list
```

**List Applications**

```console
$ argocd app list
```

**Get an Application's Status**

```console
$ argocd app get <app>
```

#### Syncing and Diffing

**Show the Diff Between Git and the Cluster**

```console
$ argocd app diff <app>
```

**Preview a Sync Without Applying**

```console
$ argocd app sync <app> --dry-run
```

**Sync an Application**

```console
$ argocd app sync <app>
```

**Sync and Prune Removed Resources**

Warning: Deletes cluster resources that Git no longer defines.

```console
$ argocd app sync <app> --prune
```

#### History, Rollback and Cleanup

**Show Deployment History**

```console
$ argocd app history <app>
```

**Roll Back to a Previous Version**

Warning: Reverts the live deployment to an older revision.

```console
$ argocd app rollback <app> <id>
```

**List an Application's Resources with Health**

```console
$ argocd app resources <app>
```

**Follow Logs from an Application's Pods**

```console
$ argocd app logs <app> --kind Deployment --name <name> --follow
```

**Delete an Application**

Warning: Deletes the application and every resource it manages.

```console
$ argocd app delete <app>
```

**Export Argo CD State as a Backup**

```console
$ argocd admin export -n argocd > argocd-backup.yaml
```

### Flux

The full [Flux manual](/docs/flux/) explains each of these.

#### Install and Health Checks

**Check the Flux CLI Version**

```console
$ flux --version
```

**Check Cluster Prerequisites Before Install**

```console
$ flux check --pre
```

**Run the Flux Health Check**

```console
$ flux check
```

#### Sources, Kustomizations and Helm Releases

**List All Sources**

```console
$ flux get sources all -A
```

**List Kustomizations**

```console
$ flux get kustomizations -A
```

**Show What a Kustomization Manages**

```console
$ flux tree kustomization <kustomization> -n flux-system
```

**List Helm Releases**

```console
$ flux get helmreleases -A
```

**Print Status of Every Flux Resource**

```console
$ flux get all -A
```

**List Objects That Are Not Ready**

```console
$ flux get all -A --status-selector ready=false
```

#### Reconciling and Controlling Sync

**Reconcile a Kustomization Now**

```console
$ flux reconcile kustomization <kustomization>
```

**Refresh a Source**

```console
$ flux reconcile source git <source>
```

**Suspend a Kustomization**

```console
$ flux suspend kustomization <kustomization>
```

**Resume a Kustomization**

```console
$ flux resume kustomization <kustomization>
```

**Preview Changes Before Pushing**

```console
$ flux diff kustomization <kustomization> --path <path>
```

#### Troubleshooting

**Show Events from Flux Objects**

```console
$ flux events -A
```

**Stream Controller Error Logs**

```console
$ flux logs --level=error -A --follow
```

**Trace a Workload to Its Flux Object**

```console
$ flux trace -n <namespace> deployment <name>
```

**Print a Cluster-Wide Flux Report**

```console
$ flux stats -A
```

### Backstage

The full [Backstage manual](/docs/backstage/) explains each of these.

#### Scaffold and Build

**Scaffold a New Backstage App**

```console
$ npx @backstage/create-app@<version>
```

**Start the App Locally**

```console
$ yarn --cwd <app-name> start
```

**Build the Container Image**

```console
$ docker build -t registry.example.test/platform/backstage:<version> .
```

**Bump Backstage Package Versions**

```console
$ yarn backstage-cli versions:bump
```

#### Install and Deploy

**Add the Backstage Helm Repo**

```console
$ helm repo add backstage https://backstage.github.io/charts
```

**Update the Helm Chart Index**

```console
$ helm repo update backstage
```

**Install Backstage with Helm**

```console
$ helm install <release-name> backstage/backstage --version <version> --namespace backstage --create-namespace -f values.yaml
```

**Start the Stack with Compose**

```console
$ docker compose up -d
```

**Apply a Manifest**

```console
$ kubectl apply -f <file>
```

#### Operate and Troubleshoot

**List Backstage Pods**

```console
$ kubectl get pods -n backstage
```

**Wait for the Deployment to Roll Out**

```console
$ kubectl rollout status -n backstage deploy/backstage
```

**Port Forward to the Backend**

```console
$ kubectl port-forward -n backstage svc/<release-name> 7007:7007
```

**Check Backend Readiness**

```console
$ curl -sf http://127.0.0.1:7007/.backstage/health/v1/readiness
```

**Check Compose Container Health**

```console
$ docker compose ps
```

**Describe a Failing Pod**

```console
$ kubectl describe pod -n backstage -l app=backstage
```

**Read the Backend Log**

```console
$ kubectl logs -n backstage deploy/backstage
```

### Knative

The full [Knative manual](/docs/knative/) explains each of these.

#### Install and Upgrade the Operator

**Add the Knative Operator Helm Repo**

```console
$ helm repo add knative-operator https://knative.github.io/operator
```

**Update the Helm Chart Index**

```console
$ helm repo update
```

**Install the Knative Operator**

```console
$ helm install knative-operator --create-namespace --namespace knative-operator knative-operator/knative-operator --version <version>
```

**Check the Operator Pod Is Running**

```console
$ kubectl get pods -n knative-operator
```

**Upgrade Serving to a New Version**

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v<serving-version>/serving-core.yaml
```

#### Serving and Eventing Status

**Check Serving Install Status**

```console
$ kubectl get knativeserving knative-serving -n knative-serving -o jsonpath='{.status.conditions}'
```

**List Serving Component Pods**

```console
$ kubectl get pods -n knative-serving
```

**List Eventing Component Pods**

```console
$ kubectl get pods -n knative-eventing
```

#### Services, Revisions, Triggers and Logs

**Get a Service's URL**

```console
$ kubectl get ksvc <service> -n <namespace> -o jsonpath='{.status.url}'
```

**List a Service's Revisions**

```console
$ kubectl get revisions -n <namespace> -l serving.knative.dev/service=<service>
```

**Check a Broker Is Ready**

```console
$ kubectl get broker default -n <namespace>
```

**Check a Trigger Is Ready**

```console
$ kubectl get trigger -n <namespace>
```

**Wait for a Service to Become Ready**

```console
$ kubectl wait -n <namespace> --for=condition=Ready ksvc/<service> --timeout=120s
```

**Read a Service's Container Log**

```console
$ kubectl logs -n <namespace> -l serving.knative.dev/service=<service> -c user-container --tail=20
```

**Describe a Revision**

```console
$ kubectl describe revision -n <namespace> -l serving.knative.dev/service=<service>
```

### Dapr

The full [Dapr manual](/docs/dapr/) explains each of these.

#### Install the Control Plane

**Install the Dapr CLI**

```console
$ brew install dapr/tap/dapr-cli
```

**Add the Dapr Helm Repo**

```console
$ helm repo add dapr https://dapr.github.io/helm-charts/
```

**Update the Helm Chart Index**

```console
$ helm repo update
```

**Install the Dapr Control Plane**

```console
$ helm upgrade --install dapr dapr/dapr --version <version> --namespace dapr-system --create-namespace -f values.yaml --wait
```

**Check the Control Plane Is Running**

```console
$ kubectl get deployments,statefulsets -n dapr-system
```

**Check Control Plane Health**

```console
$ dapr status -k
```

#### Sidecar and Building Blocks

**Check the Sidecar Was Injected**

```console
$ kubectl get pod -n <namespace> -l app=<app-label> -o jsonpath='{.items[0].spec.containers[*].name}'
```

**Port Forward to the Sidecar**

```console
$ kubectl port-forward -n <namespace> deploy/<deployment-name> 3500:3500
```

**Check the Sidecar Health Endpoint**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3500/v1.0/healthz
```

**Save a State Value**

```console
$ curl -X POST -H "Content-Type: application/json" -d '[{"key":"<key>","value":{"status":"placed"}}]' http://localhost:3500/v1.0/state/<statestore>
```

**Read a State Value**

```console
$ curl http://localhost:3500/v1.0/state/<statestore>/<key>
```

**Publish an Event**

```console
$ curl -X POST -H "Content-Type: application/json" -d '{"orderId":"<id>"}' http://localhost:3500/v1.0/publish/<pubsub>/<topic>
```

**List Loaded Components**

```console
$ curl -s http://localhost:3500/v1.0/metadata | jq '.components'
```

#### Troubleshooting

**Read the Crashed Sidecar's Log**

```console
$ kubectl logs -n <namespace> <pod> -c daprd --previous --tail=50
```

**Describe a Crashing Pod**

```console
$ kubectl describe pod -n <namespace> <pod>
```

### Carvel

The full [Carvel manual](/docs/carvel/) explains each of these.

#### Install and Verify

**Verify a Signed Checksum List**

```console
$ cosign verify-blob checksums.txt --certificate checksums.txt.pem --signature checksums.txt.sig --certificate-identity-regexp='^https://github.com/carvel-dev/' --certificate-oidc-issuer=https://token.actions.githubusercontent.com
```

**Check a Download Against the List**

```console
$ sha256sum -c checksums.txt --ignore-missing
```

#### Templates and Values

**Render a Template Directory**

```console
$ ytt -f config/
```

**Render With a Values File**

```console
$ ytt -f config/ --data-values-file <file>
```

**Show the Final Data Values**

```console
$ ytt -f config/ --data-values-inspect
```

**Show the Accepted Inputs**

```console
$ ytt -f config/ --data-values-schema-inspect
```

#### Images and Bundles

**Pin Image Tags to Digests**

```console
$ ytt -f config/ | kbld -f -
```

**Write an Images Lock**

```console
$ ytt -f config/ | kbld -f - --imgpkg-lock-output <file>
```

**Push a Bundle**

```console
$ imgpkg push -b <registry>/<bundle>:<tag> -f .
```

**List What a Bundle References**

```console
$ imgpkg describe -b <registry>/<bundle>:<tag>
```

**Write a Bundle to a Tar File**

```console
$ imgpkg copy -b <registry>/<bundle>:<tag> --to-tar <file>
```

**Load a Tar File Into a Registry**

```console
$ imgpkg copy --tar <file> --to-repo <registry>/<bundle>
```

**Pull a Bundle**

```console
$ imgpkg pull -b <registry>/<bundle>:<tag> -o <directory>
```

#### Vendored Files

**Fetch Declared Files**

```console
$ vendir sync
```

**Fetch Exactly What Was Locked**

```console
$ vendir sync --locked
```

#### Deploy and Inspect

**Preview a Deploy**

```console
$ ytt -f config/ | kapp deploy -a <app> -n <namespace> -f - --diff-changes --diff-run
```

**Deploy an Application**

```console
$ ytt -f config/ | kapp deploy -a <app> -n <namespace> -f - -y
```

**List Applications**

```console
$ kapp ls -n <namespace>
```

**Show an Application's Objects**

```console
$ kapp inspect -a <app> -n <namespace> --tree
```

**Follow Application Logs**

```console
$ kapp logs -a <app> -n <namespace> -f
```

**List Past Deployments**

```console
$ kapp app-change ls -a <app> -n <namespace>
```

**Delete an Application**

Warning: Deletes every object the application owns, including volume claims in your files.

```console
$ kapp delete -a <app> -n <namespace>
```

#### In-Cluster Apps and Packages

**Install the Controller**

```console
$ kapp deploy -a kc -f https://github.com/carvel-dev/kapp-controller/releases/download/<version>/release.yml
```

**Watch an App Reconcile**

```console
$ kctrl app status -a <app> -n <namespace>
```

**Reconcile an App Now**

```console
$ kctrl app kick -a <app> -n <namespace>
```

**Pause an App**

```console
$ kctrl app pause -a <app> -n <namespace>
```

**List Available Packages**

```console
$ kctrl package available list -n <namespace>
```

**Install a Package**

```console
$ kctrl package install -i <name> -p <package> --version <version> -n <namespace> --values-file <file> --service-account-name <serviceaccount>
```

**List Installed Packages**

```console
$ kctrl package installed list -n <namespace>
```

**Uninstall a Package**

Warning: Removes the package and everything it deployed.

```console
$ kctrl package installed delete -i <name> -n <namespace>
```

#### Troubleshooting

**Read an App's Error**

```console
$ kubectl get app <name> -n <namespace> -o jsonpath='{.status.usefulErrorMessage}'
```

**Check a Service Account's Permission**

```console
$ kubectl auth can-i update configmaps --as=system:serviceaccount:<namespace>:<serviceaccount> -n <namespace>
```

## Cloud Providers

### AWS

The full [AWS manual](/docs/aws/) explains each of these.

#### Install, Configure and Authenticate

**Check the CLI Version**

```console
$ aws --version
```

**Configure SSO Sign-in**

```console
$ aws configure sso
```

**Sign In with SSO**

```console
$ aws sso login --profile <profile>
```

**Check the Active Identity**

```console
$ aws sts get-caller-identity
```

**Show Where the CLI Gets Its Credentials**

```console
$ aws configure list
```

#### Compute and Logs

**Connect to an Instance via Session Manager**

```console
$ aws ssm start-session --target <instance-id>
```

**Write EKS Credentials to kubeconfig**

```console
$ aws eks update-kubeconfig --name <cluster-name> --region <region>
```

**List EC2 Instances**

```console
$ aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
```

**Follow a Log Group Live**

```console
$ aws logs tail <log-group> --follow
```

#### IAM Roles

**Assume a Role for Temporary Credentials**

```console
$ aws sts assume-role --role-arn arn:aws:iam::<account-id>:role/<role-name> --role-session-name <your-name>
```

**Create an IAM Role**

```console
$ aws iam create-role --role-name <role-name> --assume-role-policy-document file://trust.json
```

**Attach a Policy to a Role**

```console
$ aws iam attach-role-policy --role-name <role-name> --policy-arn <policy-arn>
```

#### Policy and Access Analysis

**Decode an Access Denied Message**

```console
$ aws sts decode-authorization-message --encoded-message <encoded-message> --query DecodedMessage --output text
```

**Simulate Whether a Policy Allows an Action**

```console
$ aws iam simulate-principal-policy --policy-source-arn <role-arn> --action-names ec2:RunInstances
```

**Read a Bucket Policy**

```console
$ aws s3api get-bucket-policy --bucket <bucket>
```

**Check Block Public Access Settings**

```console
$ aws s3api get-public-access-block --bucket <bucket>
```

**Read a Security Group's Inbound Rules**

```console
$ aws ec2 describe-security-groups --group-ids <security-group-id> --query 'SecurityGroups[].IpPermissions'
```

#### Cost Management

**Check Total Monthly Cost**

```console
$ aws ce get-cost-and-usage --time-period Start=<start-date>,End=<end-date> --granularity MONTHLY --metrics UnblendedCost
```

**Break Down Daily Cost by Service**

```console
$ aws ce get-cost-and-usage --time-period Start=<start-date>,End=<end-date> --granularity DAILY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE
```

#### Logs, Quotas and CloudFormation

**Find Log Groups with No Retention Set**

```console
$ aws logs describe-log-groups --query 'logGroups[?!retentionInDays].logGroupName' --output text
```

**Set a Log Group Retention Period**

Warning: Deletes CloudWatch Logs events older than the new retention period.

```console
$ aws logs put-retention-policy --log-group-name <log-group> --retention-in-days 30
```

**Check a Service Quota's Value**

```console
$ aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A
```

**Find Who Terminated an EC2 Instance**

```console
$ aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=TerminateInstances --max-results 20
```

**Read Recent CloudFormation Stack Events**

```console
$ aws cloudformation describe-stack-events --stack-name <stack> --max-items 20
```

**Continue a Stuck Stack Rollback**

Warning: Marks the skipped resource as rolled back without reverting it, which can leave the stack out of sync with real infrastructure.

```console
$ aws cloudformation continue-update-rollback --stack-name <stack> --resources-to-skip <logical-resource-id>
```

### AWS CLI

The full [AWS CLI manual](/docs/aws_cli/) explains each of these.

#### Install and Update

**Download the Linux Package**

```console
$ curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
```

**Verify the Package Signature**

```console
$ gpg --verify awscliv2.sig awscliv2.zip
```

**Install on Linux**

```console
$ sudo ./aws/install
```

**Show the Version**

```console
$ aws --version
```

**Update an Official Install**

```console
$ aws update
```

**Run a Pinned Container Image**

```console
$ docker run --rm public.ecr.aws/aws-cli/aws-cli:2.44.2 --version
```

#### Sign In and Out

**Create an Identity Center Profile**

```console
$ aws configure sso
```

**Sign In With Identity Center**

```console
$ aws sso login --profile dev
```

**Sign In From a Remote Shell**

```console
$ aws sso login --profile dev --use-device-code
```

**Sign In With Console Credentials**

```console
$ aws login --profile console-dev
```

**Export Credentials for Another Tool**

```console
$ aws configure export-credentials --profile dev --format env
```

**Sign Out of Identity Center**

```console
$ aws sso logout
```

**Sign Out of Console Sessions**

```console
$ aws logout --all
```

**Store Keys in the Keychain**

```console
$ aws-vault add dev
```

**List aws-vault Profiles**

```console
$ aws-vault list
```

**Run a Command With Keychain Keys**

```console
$ aws-vault exec dev -- aws sts get-caller-identity
```

**Run Without a Session Token**

```console
$ aws-vault exec dev --no-session -- aws iam list-access-keys
```

**Run Terraform With Keychain Keys**

```console
$ aws-vault exec dev -- terraform plan
```

**Rotate a Stored Key**

```console
$ aws-vault rotate dev
```

**Open the Console as a Profile**

```console
$ aws-vault login dev
```

#### Check Identity and Settings

**Show Who You Are**

```console
$ aws sts get-caller-identity
```

**Print the Account Number**

```console
$ aws sts get-caller-identity --query Account --output text
```

**Show Where Settings Come From**

```console
$ aws configure list
```

**List Profiles**

```console
$ aws configure list-profiles
```

**Set a Profile Region**

```console
$ aws configure set region eu-west-1 --profile dev
```

**Print the ARN for One Profile**

```console
$ AWS_PROFILE=dev aws sts get-caller-identity --query Arn --output text
```

**Test a Profile's Session**

```console
$ aws sts get-caller-identity --profile dev --query Account --output text
```

#### IAM Basics

**List IAM Users**

```console
$ aws iam list-users --query 'Users[].[UserName,CreateDate]' --output table
```

**List a User's Access Keys**

```console
$ aws iam list-access-keys --user-name <user> --query 'AccessKeyMetadata[].[AccessKeyId,Status,CreateDate]' --output table
```

**List a Role's Policies**

```console
$ aws iam list-attached-role-policies --role-name <role> --query 'AttachedPolicies[].PolicyArn' --output text
```

**Show Who May Assume a Role**

```console
$ aws iam get-role --role-name <role> --query Role.AssumeRolePolicyDocument
```

**Simulate a Permission**

```console
$ aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::111122223333:role/<role> --action-names s3:GetObject --resource-arns 'arn:aws:s3:::amzn-s3-demo-bucket/*' --query 'EvaluationResults[].[EvalActionName,EvalDecision]' --output text
```

**Create an Access Key**

```console
$ aws iam create-access-key --user-name <user>
```

**Deactivate an Access Key**

```console
$ aws iam update-access-key --user-name <user> --access-key-id <access-key-id> --status Inactive
```

**Delete an Access Key**

Warning: The key stops working for good.

```console
$ aws iam delete-access-key --user-name <user> --access-key-id <old-access-key-id>
```

#### Find Commands and Shape Output

**Read Help for One Operation**

```console
$ aws ec2 describe-instances help
```

**List Help Topics**

```console
$ aws help topics
```

**Filter at AWS**

```console
$ aws ec2 describe-instances --filters Name=tag:env,Values=dev Name=instance-state-name,Values=running
```

**Pick Fields Into a Table**

```console
$ aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
```

**List Running Instance IDs**

```console
$ aws ec2 describe-instances --query "Reservations[].Instances[?State.Name=='running'][].InstanceId" --output text
```

**Find Your Newest Image**

```console
$ aws ec2 describe-images --owners self --query 'sort_by(Images,&CreationDate)[-1].ImageId' --output text
```

#### Script and Wait

**Wait for an Instance to Run**

```console
$ aws ec2 wait instance-running --instance-ids i-0123456789abcdef0
```

**Generate an Input Template**

```console
$ aws ec2 run-instances --generate-cli-skeleton yaml-input > run.yaml
```

**Run From an Input File**

```console
$ aws ec2 run-instances --cli-input-yaml file://run.yaml
```

**Check Permission Without Acting**

```console
$ aws ec2 terminate-instances --instance-ids i-0123456789abcdef0 --dry-run
```

**Print Errors as JSON**

```console
$ aws s3api head-object --bucket amzn-s3-demo-bucket --key missing.txt --cli-error-format json
```

**Write a Debug Log**

```console
$ aws s3 ls --debug 2> debug.txt
```

#### Instances and Systems Manager

**Find an Instance by Public IP**

```console
$ aws ec2 describe-instances --region eu-west-1 --filters Name=ip-address,Values=203.0.113.10 --query 'Reservations[].Instances[].[InstanceId,State.Name,LaunchTime]' --output text
```

**Start an Instance**

```console
$ aws ec2 start-instances --instance-ids i-0123456789abcdef0
```

**Stop an Instance**

Warning: Instance store data is lost.

```console
$ aws ec2 stop-instances --instance-ids i-0123456789abcdef0
```

**Read Security Group Rules**

```console
$ aws ec2 describe-security-groups --group-ids sg-0123456789abcdef0 --query 'SecurityGroups[].IpPermissions'
```

**Read an Instance's Console Output**

```console
$ aws ec2 get-console-output --instance-id i-0123456789abcdef0 --latest --output text
```

**List Instances SSM Can Reach**

```console
$ aws ssm describe-instance-information --query 'InstanceInformationList[].[InstanceId,PingStatus,PlatformName]' --output table
```

**Send a Shell Command**

```console
$ aws ssm send-command --instance-ids i-0123456789abcdef0 --document-name AWS-RunShellScript --parameters 'commands=["systemctl is-active nginx","uptime"]' --comment "check web service" --query Command.CommandId --output text
```

**Read a Command's Output**

```console
$ aws ssm get-command-invocation --instance-id i-0123456789abcdef0 --command-id <command-id> --query StandardOutputContent --output text
```

**List Commands Run on an Instance**

```console
$ aws ssm list-commands --instance-id i-0123456789abcdef0 --query 'Commands[].[RequestedDateTime,Status,Comment]' --output text
```

**Forward a Port to an Instance**

```console
$ aws ssm start-session --target i-0123456789abcdef0 --document-name AWS-StartPortForwardingSession --parameters 'portNumber=["5432"],localPortNumber=["15432"]'
```

**Forward a Port to a Host Behind It**

```console
$ aws ssm start-session --target i-0123456789abcdef0 --document-name AWS-StartPortForwardingSessionToRemoteHost --parameters 'host=["db.internal.example.com"],portNumber=["5432"],localPortNumber=["15432"]'
```

#### S3 Files

**List Objects With Sizes**

```console
$ aws s3 ls s3://amzn-s3-demo-bucket/logs/ --recursive --human-readable --summarize
```

**Create a Bucket**

```console
$ aws s3 mb s3://amzn-s3-demo-bucket --region eu-west-1
```

**Upload a File**

Warning: Replaces an object with the same key.

```console
$ aws s3 cp ./backup.tar.gz s3://amzn-s3-demo-bucket/backups/backup.tar.gz
```

**Download an Object**

```console
$ aws s3 cp s3://amzn-s3-demo-bucket/backups/backup.tar.gz .
```

**Upload a Directory**

```console
$ aws s3 cp ./logs s3://amzn-s3-demo-bucket/logs/ --recursive
```

**Sync and Delete Extras**

Warning: Deletes objects under the prefix that are missing locally.

```console
$ aws s3 sync ./site s3://amzn-s3-demo-bucket/site --delete
```

**Preview a Recursive Delete**

```console
$ aws s3 rm s3://amzn-s3-demo-bucket/tmp/ --recursive --dryrun
```

**Delete Everything Under a Prefix**

Warning: Without versioning, the objects cannot be recovered.

```console
$ aws s3 rm s3://amzn-s3-demo-bucket/tmp/ --recursive
```

**Turn On Versioning**

```console
$ aws s3api put-bucket-versioning --bucket amzn-s3-demo-bucket --versioning-configuration Status=Enabled
```

#### Everyday Tasks

**Preview a Sync to S3**

```console
$ aws s3 sync ./site s3://amzn-s3-demo-bucket/site --dryrun
```

**Create a Download Link**

```console
$ aws s3 presign s3://amzn-s3-demo-bucket/reports/report.csv --expires-in 3600
```

**Follow a Log Group**

```console
$ aws logs tail /aws/lambda/<function-name> --since 1h --follow --format short
```

**Read a Secret**

```console
$ aws secretsmanager get-secret-value --secret-id prod/db --query SecretString --output text
```

**Add an EKS Cluster to kubeconfig**

```console
$ aws eks update-kubeconfig --name <cluster-name> --region eu-west-1 --alias dev-cluster
```

**Log Docker In to ECR**

```console
$ aws ecr get-login-password --region eu-west-1 | docker login --username AWS --password-stdin 111122223333.dkr.ecr.eu-west-1.amazonaws.com
```

**Open a Shell on an Instance**

```console
$ aws ssm start-session --target i-0123456789abcdef0
```

### Google Cloud

The full [Google Cloud manual](/docs/gcp/) explains each of these.

#### Install, Sign In and Configure

**Check the gcloud Version**

```console
$ gcloud version
```

**Sign In to gcloud**

```console
$ gcloud auth login
```

**Create Application Default Credentials**

```console
$ gcloud auth application-default login
```

**Set the Active Project**

```console
$ gcloud config set project <project-id>
```

**Show the Active Config**

```console
$ gcloud config list
```

#### Compute and GKE

**List Compute Instances**

```console
$ gcloud compute instances list
```

**SSH into a VM**

```console
$ gcloud compute ssh <instance> --zone=<zone>
```

**SSH into a VM through IAP**

```console
$ gcloud compute ssh <instance> --zone=<zone> --tunnel-through-iap
```

**Install the GKE Auth Plugin**

```console
$ gcloud components install gke-gcloud-auth-plugin
```

**Get Credentials for a GKE Cluster**

```console
$ gcloud container clusters get-credentials <cluster> --location=<location>
```

#### Storage, Registry, IAM and APIs

**Authenticate Docker to Artifact Registry**

```console
$ gcloud auth configure-docker <region>-docker.pkg.dev
```

**List Objects in a Bucket**

```console
$ gcloud storage ls gs://<bucket>
```

**Copy a File to a Bucket**

```console
$ gcloud storage cp <file> gs://<bucket>/
```

**Grant an IAM Role**

```console
$ gcloud projects add-iam-policy-binding <project-id> --member="user:<email>" --role="roles/<role>"
```

**Enable an API**

```console
$ gcloud services enable compute.googleapis.com
```

### Google Cloud CLI

The full [Google Cloud CLI manual](/docs/gcloud_cli/) explains each of these.

#### Install and Update

**Show Version and Components**

```console
$ gcloud version
```

**Move to an Exact Version**

```console
$ gcloud components update --version 596.0.0
```

**Stop Update Checks Machine-Wide**

```console
$ gcloud config set component_manager/disable_update_check true --installation
```

**Add Beta Commands and the GKE Plugin**

```console
$ gcloud components install beta gke-gcloud-auth-plugin
```

**Pin the APT Package**

```console
$ sudo apt-get update && sudo apt-get install google-cloud-cli=596.0.0-0
```

#### Sign In and Credentials

**Sign In the CLI**

```console
$ gcloud auth login
```

**Sign In Without a Local Browser**

```console
$ gcloud auth login --no-browser
```

**Sign In Code and Terraform (ADC)**

```console
$ gcloud auth application-default login
```

**Test ADC**

```console
$ gcloud auth application-default print-access-token
```

**Sign In From a Credential File**

```console
$ gcloud auth login --cred-file=gcp-credentials.json
```

**Revoke Every Stored Account**

Warning: Signs out every stored account on this machine.

```console
$ gcloud auth revoke --all
```

**Revoke and Delete ADC**

Warning: Local code and Terraform lose their sign-in.

```console
$ gcloud auth application-default revoke
```

**Sign In the CLI and ADC Together**

```console
$ gcloud auth login --update-adc
```

**List Stored Accounts**

```console
$ gcloud auth list
```

#### Impersonation and CI

**Impersonate for One Command**

```console
$ gcloud storage buckets list --impersonate-service-account=deployer@example-project.iam.gserviceaccount.com
```

**Impersonate by Default**

```console
$ gcloud config set auth/impersonate_service_account deployer@example-project.iam.gserviceaccount.com
```

**Write an Impersonated ADC File**

```console
$ gcloud auth application-default login --impersonate-service-account deployer@example-project.iam.gserviceaccount.com
```

**Create a Federation Credential File**

```console
$ gcloud iam workload-identity-pools create-cred-config projects/123456789/locations/global/workloadIdentityPools/ci-pool/providers/ci-provider --credential-source-file=/run/ci/oidc-token --output-file=gcp-credentials.json
```

**List Workload Identity Pools**

```console
$ gcloud iam workload-identity-pools list --location=global --project=example-project --format="table(name, displayName, state)"
```

**List a Pool's Providers**

```console
$ gcloud iam workload-identity-pools providers list --workload-identity-pool=ci-pool --location=global --project=example-project --format="table(name, displayName, state)"
```

#### Configurations and Projects

**Create a Configuration**

```console
$ gcloud config configurations create prod
```

**List Configurations**

```console
$ gcloud config configurations list
```

**Show Effective Settings**

```console
$ gcloud config list
```

**Pick a Configuration for This Shell**

```console
$ export CLOUDSDK_ACTIVE_CONFIG_NAME=dev
```

**Set the Quota Project**

```console
$ gcloud config set billing/quota_project example-project
```

**Set the ADC Quota Project**

```console
$ gcloud auth application-default set-quota-project example-project
```

**List Set CLOUDSDK Variables by Name**

```console
$ env | grep -o '^CLOUDSDK_[A-Z_]*'
```

**Print the Active Project**

```console
$ gcloud config get project
```

**Set the Default Region**

```console
$ gcloud config set compute/region europe-west4
```

**Set the Default Zone**

```console
$ gcloud config set compute/zone europe-west4-a
```

**Activate a Configuration Everywhere**

```console
$ gcloud config configurations activate prod
```

**List Your Projects**

```console
$ gcloud projects list --format="table(projectId, name, projectNumber)"
```

#### Help and Output

**Search All Help Offline**

```console
$ gcloud help -- iap tunnel
```

**Read Filter Syntax**

```console
$ gcloud topic filters
```

**Find a Resource's Field Names**

```console
$ gcloud compute instances list --limit=1 --format=json
```

**Table With Short Zone Names**

```console
$ gcloud compute instances list --format="table(name, zone.basename(), status)"
```

**List Unattached Disks**

```console
$ gcloud compute disks list --filter="-users:*" --format="table(name, zone.basename(), sizeGb)"
```

**List Project Owners**

```console
$ gcloud projects get-iam-policy example-project --flatten="bindings[].members" --filter="bindings.role=roles/owner" --format="value(bindings.members)"
```

#### Scripting

**Turn Off Prompts for a Job**

```console
$ export CLOUDSDK_CORE_DISABLE_PROMPTS=1
```

**Enable APIs Without Waiting**

```console
$ gcloud services enable container.googleapis.com artifactregistry.googleapis.com --async
```

**Wait for a Service Operation**

```console
$ gcloud services operations wait operations/<operation-id>
```

**Create a VM From a Flags File**

```console
$ gcloud compute instances create example-vm --flags-file=vm-flags.yaml
```

**Show HTTP Traffic**

```console
$ gcloud projects describe example-project --log-http
```

#### Everyday Tasks

**SSH Through IAP**

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap
```

**Forward a Port Through IAP**

```console
$ gcloud compute start-iap-tunnel example-vm 5432 --local-host-port=localhost:5432 --zone=europe-west4-a
```

**Copy a File to a Bucket**

```console
$ gcloud storage cp report.csv gs://example-bucket/reports/
```

**Preview a Sync**

```console
$ gcloud storage rsync ./site gs://example-bucket/site --recursive --dry-run
```

**Get GKE Credentials**

```console
$ gcloud container clusters get-credentials example-cluster --location=europe-west4 --project=example-project
```

**Set Up the Docker Helper**

```console
$ gcloud auth configure-docker europe-west4-docker.pkg.dev
```

#### Compute Engine VMs

**Find the Image in a Family**

```console
$ gcloud compute images describe-from-family debian-12 --project=debian-cloud --format="value(name)"
```

**Create a VM Without a Public IP**

```console
$ gcloud compute instances create example-vm --zone=europe-west4-a --machine-type=e2-small --image-family=debian-12 --image-project=debian-cloud --no-address --tags=ssh-iap --shielded-secure-boot --project=example-project
```

**Allow SSH Only From IAP**

```console
$ gcloud compute firewall-rules create allow-iap-ssh --network=default --direction=INGRESS --allow=tcp:22 --source-ranges=35.235.240.0/20 --target-tags=ssh-iap --project=example-project
```

**List Firewall Rules**

```console
$ gcloud compute firewall-rules list --project=example-project
```

**List Subnets and Ranges**

```console
$ gcloud compute networks subnets list --project=example-project --format="table(name, region.basename(), ipCidrRange, network.basename())"
```

**Find a VM by External IP**

```console
$ gcloud compute instances list --filter="networkInterfaces.accessConfigs.natIP:203.0.113.10" --format="value(name, zone.basename())" --project=example-project
```

**Print a VM's Internal IP**

```console
$ gcloud compute instances describe example-vm --zone=europe-west4-a --format="value(networkInterfaces[0].networkIP)" --project=example-project
```

**Run One Command Over SSH**

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap --command="sudo systemctl status nginx --no-pager" --project=example-project
```

**Copy a File to a VM**

```console
$ gcloud compute scp ./app.tar.gz example-vm:~/ --zone=europe-west4-a --tunnel-through-iap --project=example-project
```

**Copy a Directory From a VM**

```console
$ gcloud compute scp --recurse example-vm:/var/log/app ./vm-logs --zone=europe-west4-a --tunnel-through-iap --project=example-project
```

**Troubleshoot SSH**

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap --troubleshoot --project=example-project
```

**Stop a VM**

```console
$ gcloud compute instances stop example-vm --zone=europe-west4-a --project=example-project
```

**Start a VM**

```console
$ gcloud compute instances start example-vm --zone=europe-west4-a --project=example-project
```

**Hard Reset a VM**

Warning: The guest gets no chance to flush disks or stop services.

```console
$ gcloud compute instances reset example-vm --zone=europe-west4-a --project=example-project
```

**Read the Serial Port Output**

```console
$ gcloud compute instances get-serial-port-output example-vm --zone=europe-west4-a --project=example-project
```

**Allow Serial Console Access**

```console
$ gcloud compute instances add-metadata example-vm --zone=europe-west4-a --metadata=serial-port-enable=TRUE --project=example-project
```

**Connect to the Serial Console**

```console
$ gcloud compute connect-to-serial-port example-vm --zone=europe-west4-a --project=example-project
```

**Delete a VM**

Warning: Deletes the boot disk and its data unless you pass --keep-disks=boot.

```console
$ gcloud compute instances delete example-vm --zone=europe-west4-a --project=example-project
```

#### Roles and Cloud Run

**Create a Service Account**

```console
$ gcloud iam service-accounts create reader --display-name="Read-only reader" --project=example-project
```

**List Service Accounts**

```console
$ gcloud iam service-accounts list --project=example-project --format="table(email, displayName)"
```

**Grant a Project Role**

```console
$ gcloud projects add-iam-policy-binding example-project --member="serviceAccount:reader@example-project.iam.gserviceaccount.com" --role="roles/pubsub.subscriber" --condition=None
```

**Deploy a Private Cloud Run Service**

```console
$ gcloud run deploy example-service --image=europe-west4-docker.pkg.dev/example-project/apps/web:1.0.0 --region=europe-west4 --no-allow-unauthenticated --project=example-project
```

**List Cloud Run Services**

```console
$ gcloud run services list --region=europe-west4 --project=example-project
```

**Print a Service URL**

```console
$ gcloud run services describe example-service --region=europe-west4 --format="value(status.url)" --project=example-project
```

**Read Cloud Run Logs**

```console
$ gcloud run services logs read example-service --region=europe-west4 --limit=50 --project=example-project
```

**Read Log Text Through Cloud Logging**

```console
$ gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="example-service"' --limit=50 --format="value(textPayload)" --project=example-project
```

### Azure

The full [Azure manual](/docs/azure/) explains each of these.

#### Install, Sign In and Configure

**Check the Azure CLI Version**

```console
$ az version
```

**Sign In to Azure**

```console
$ az login
```

**Sign In with a Device Code**

```console
$ az login --use-device-code
```

**List Available Subscriptions**

```console
$ az account list --output table
```

**Set the Active Subscription**

```console
$ az account set --subscription <subscription-id>
```

**Show the Current Account and Subscription**

```console
$ az account show
```

#### Resource Groups and VMs

**List Resource Groups**

```console
$ az group list --output table
```

**List VMs with Power State and IP**

```console
$ az vm list -d --output table
```

**Get a VM's Resource ID**

```console
$ az vm show --resource-group <resource-group> --name <vm-name> --query id --output tsv
```

**Deallocate a VM**

```console
$ az vm deallocate --resource-group <resource-group> --name <vm-name>
```

#### Access and Troubleshooting

**List Role Assignments for a Principal**

```console
$ az role assignment list --assignee <principal-id> --scope <resource-id> --include-inherited --output table
```

**Remove a Resource Lock**

```console
$ az lock delete --name <lock-name> --resource-group <resource-group>
```

**Check if AKS Can Pull from a Container Registry**

```console
$ az aks check-acr --name <cluster-name> --resource-group <resource-group> --acr <registry-name>.azurecr.io
```

### Azure CLI

The full [Azure CLI manual](/docs/azure_cli/) explains each of these.

#### Install and Pin

**Pin a Version on apt**

```console
$ sudo apt-get install azure-cli=2.94.1-1~noble
```

**Hold the Package**

```console
$ sudo apt-mark hold azure-cli
```

**Install on macOS**

```console
$ brew install --cask azure-cli
```

**Pin a Version on Windows**

```console
$ winget install --exact --id Microsoft.AzureCLI --version 2.94.1
```

**Show CLI and Extension Versions**

```console
$ az version
```

**Install an Extension From a File**

```console
$ az extension add --source ./<extension-name>-<version>-py3-none-any.whl --yes
```

#### Sign In and Out

**Sign In as a Person**

```console
$ az login
```

**Sign In Without a Browser**

```console
$ az login --use-device-code
```

**Sign In to One Tenant**

```console
$ az login --tenant <tenant-id>
```

**Sign In as a Managed Identity**

```console
$ az login --identity
```

**Sign In From CI With OIDC**

```console
$ az login --service-principal --username <client-id> --tenant <tenant-id> --federated-token "$ID_TOKEN"
```

**Sign In With a Certificate**

```console
$ az login --service-principal --username <client-id> --certificate ./sp.pem --tenant <tenant-id>
```

**Sign Out**

```console
$ az logout
```

#### Tenants and Subscriptions

**Show the Active Context**

```console
$ az account show --query "{subscription:name, id:id, tenant:tenantId, identity:user.name}" --output table
```

**Set the Active Subscription**

```console
$ az account set --subscription <subscription-id>
```

**Aim One Command**

```console
$ az group list --subscription <subscription-id> --output table
```

**Refresh the Subscription List**

```console
$ az account list --refresh --output table
```

**Separate a Context**

```console
$ export AZURE_CONFIG_DIR="$HOME/.azure-prod"
```

#### Configuration and Help

**Show All Settings**

```console
$ az config get
```

**Set a Folder Default**

```console
$ az config set defaults.group=rg-web --local
```

**Stop Runtime Extension Installs**

```console
$ az config set extension.use_dynamic_install=no
```

**Turn Off Telemetry**

```console
$ az config set core.collect_telemetry=false
```

**Help on a Command**

```console
$ az vm create --help
```

**Search for a Command**

```console
$ az find "storage account network rules"
```

#### Output and Scripting

**One Bare Value**

```console
$ az group show --name rg-web --query location --output tsv
```

**Filter and Rename Fields**

```console
$ az vm list --resource-group rg-web --show-details --query "[?powerState=='VM running'].{Name:name, Size:hardwareProfile.vmSize}" --output table
```

**Act on Many IDs**

```console
$ az vm list --resource-group rg-web --show-details --query "[?powerState=='VM deallocated'].id" --output tsv | az vm start --ids @-
```

**Wait for Creation**

```console
$ az vm wait --resource-group rg-web --name vm-web-01 --created --timeout 1200
```

**Preview a Deployment**

```console
$ az deployment group what-if --resource-group rg-web --template-file main.bicep
```

**Lock a Resource Group**

```console
$ az lock create --name keep-rg-data --lock-type CanNotDelete --resource-group rg-data --notes "Holds production data"
```

#### Resource Groups and Providers

**List Resource Group Names**

```console
$ az group list --query "[].name" --output tsv
```

**List Groups With Region and State**

```console
$ az group list --query "[].{Name:name, Location:location, State:properties.provisioningState}" --output table
```

**Check a Group Exists**

```console
$ az group exists --name rg-lab
```

**Create a Resource Group**

```console
$ az group create --name rg-lab --location westeurope
```

**List What a Group Holds**

```console
$ az resource list --resource-group rg-lab --query "[].{Name:name, Type:type}" --output table
```

**Check a Provider Registration**

```console
$ az provider show --namespace Microsoft.ContainerInstance --query registrationState --output tsv
```

**Register a Provider**

```console
$ az provider register --namespace Microsoft.ContainerInstance --wait
```

**Show Core Quota in a Region**

```console
$ az vm list-usage --location westeurope --output table
```

**Check a VM Size Is Offered**

```console
$ az vm list-skus --location westeurope --size Standard_D2s --resource-type virtualMachines --output table
```

#### Networks and Security Rules

**Create a VNet and Subnet**

```console
$ az network vnet create --resource-group rg-lab --name vnet-lab --address-prefixes 10.20.0.0/16 --subnet-name snet-vms --subnet-prefixes 10.20.1.0/24
```

**Add a Subnet**

```console
$ az network vnet subnet create --resource-group rg-lab --vnet-name vnet-lab --name snet-apps --address-prefixes 10.20.2.0/24
```

**List Subnets With NSG and Routes**

```console
$ az network vnet subnet list --resource-group rg-lab --vnet-name vnet-lab --query "[].{Name:name, Prefix:addressPrefix, NSG:networkSecurityGroup.id, Routes:routeTable.id}" --output table
```

**Create an NSG**

```console
$ az network nsg create --resource-group rg-lab --name nsg-vms
```

**Allow SSH From One Address**

```console
$ az network nsg rule create --resource-group rg-lab --nsg-name nsg-vms --name allow-ssh-admin --priority 100 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes 203.0.113.10/32 --destination-port-ranges 22
```

**Attach an NSG to a Subnet**

```console
$ az network vnet subnet update --resource-group rg-lab --vnet-name vnet-lab --name snet-vms --network-security-group nsg-vms
```

**List NSG Rules**

```console
$ az network nsg rule list --resource-group rg-lab --nsg-name nsg-vms --output table
```

**Delete an NSG Rule**

Warning: Traffic the rule allowed stops at once.

```console
$ az network nsg rule delete --resource-group rg-lab --nsg-name nsg-vms --name allow-https
```

**Create a Static Public IP**

```console
$ az network public-ip create --resource-group rg-lab --name pip-lab-01 --sku Standard --allocation-method Static
```

**Print a Public IP Address**

```console
$ az network public-ip show --resource-group rg-lab --name pip-lab-01 --query ipAddress --output tsv
```

**List Public IPs and Attachments**

```console
$ az network public-ip list --resource-group rg-lab --query "[].{Name:name, IP:ipAddress, Attached:ipConfiguration.id}" --output table
```

**Route Outbound Through an Appliance**

```console
$ az network route-table route create --resource-group rg-lab --route-table-name rt-vms --name default-via-firewall --address-prefix 0.0.0.0/0 --next-hop-type VirtualAppliance --next-hop-ip-address 10.20.0.4
```

**Peer Two VNets**

```console
$ az network vnet peering create --resource-group rg-hub --vnet-name vnet-hub --name hub-to-lab --remote-vnet <lab-vnet-id> --allow-vnet-access
```

**List Peerings and State**

```console
$ az network vnet peering list --resource-group rg-hub --vnet-name vnet-hub --query "[].{Name:name, State:peeringState}" --output table
```

#### Virtual Machines

**List Image Aliases**

```console
$ az vm image list --output table
```

**Create a Private Linux VM**

```console
$ az vm create --resource-group rg-lab --name vm-lab-01 --image Ubuntu2404 --size Standard_D2s_v5 --admin-username azureuser --ssh-key-values ~/.ssh/id_ed25519.pub --vnet-name vnet-lab --subnet snet-vms --public-ip-address "" --nsg "" --os-disk-delete-option Delete --nic-delete-option Delete
```

**List VMs With State and Addresses**

```console
$ az vm list --resource-group rg-lab --show-details --query "[].{Name:name, Power:powerState, Private:privateIps, Public:publicIps}" --output table
```

**Show a VM's Addresses**

```console
$ az vm list-ip-addresses --resource-group rg-lab --name vm-lab-01 --output table
```

**Print a VM's Power State**

```console
$ az vm get-instance-view --resource-group rg-lab --name vm-lab-01 --query "instanceView.statuses[?starts_with(code, 'PowerState/')].displayStatus" --output tsv
```

**Print a VM's Resource ID**

```console
$ az vm show --resource-group rg-lab --name vm-lab-01 --query id --output tsv
```

**Show a VM's Managed Identity**

```console
$ az vm identity show --resource-group rg-lab --name vm-lab-01 --query principalId --output tsv
```

**Start a VM**

```console
$ az vm start --resource-group rg-lab --name vm-lab-01
```

**Restart a VM**

```console
$ az vm restart --resource-group rg-lab --name vm-lab-01
```

**Stop the Guest, Keep Billing**

```console
$ az vm stop --resource-group rg-lab --name vm-lab-01
```

**Stop Paying for Compute**

```console
$ az vm deallocate --resource-group rg-web --name vm-web-01
```

**List Resize Options**

```console
$ az vm list-vm-resize-options --resource-group rg-lab --name vm-lab-01 --output table
```

**Resize a VM**

Warning: The VM restarts to apply the new size.

```console
$ az vm resize --resource-group rg-lab --name vm-lab-01 --size Standard_D4s_v5
```

**Open a Port on a VM**

```console
$ az vm open-port --resource-group rg-lab --name vm-lab-01 --port 443 --priority 1010
```

#### Get Into a VM

**Run a Command Without SSH**

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts "uptime"
```

**Print Only the Command Output**

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts "journalctl -u nginx -n 50 --no-pager" --query "value[0].message" --output tsv
```

**Run a Local Script in a VM**

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts @check.sh
```

**Turn On Boot Diagnostics**

```console
$ az vm boot-diagnostics enable --resource-group rg-lab --name vm-lab-01
```

**Read the Boot Log**

```console
$ az vm boot-diagnostics get-boot-log --resource-group rg-lab --name vm-lab-01 | tail -n 50
```

**Open the Serial Console**

```console
$ az serial-console connect --resource-group rg-lab --name vm-lab-01
```

**Reset a User's SSH Key**

Warning: Replaces the user's authorized key.

```console
$ az vm user update --resource-group rg-lab --name vm-lab-01 --username azureuser --ssh-key-value ~/.ssh/id_ed25519.pub
```

**Turn On Bastion Native Client**

```console
$ az network bastion update --resource-group rg-hub --name <bastion-name> --enable-tunneling true
```

**SSH Through Bastion**

```console
$ az network bastion ssh --resource-group rg-hub --name <bastion-name> --target-resource-id <vm-id> --auth-type ssh-key --username azureuser --ssh-key ~/.ssh/id_ed25519
```

**Tunnel a Port Through Bastion**

```console
$ az network bastion tunnel --resource-group rg-hub --name <bastion-name> --target-resource-id <vm-id> --resource-port 22 --port 50022
```

**Show Effective Routes**

```console
$ az network nic show-effective-route-table --resource-group rg-lab --name <nic-name> --output table
```

**Show Effective NSG Rules**

```console
$ az network nic list-effective-nsg --resource-group rg-lab --name <nic-name>
```

#### Disks and Custom Images

**List Disks With State**

```console
$ az disk list --resource-group rg-lab --query "[].{Name:name, State:diskState, SizeGB:diskSizeGb}" --output table
```

**List Unattached Disks**

```console
$ az disk list --resource-group rg-lab --query "[?diskState=='Unattached'].name" --output tsv
```

**Delete a Disk**

Warning: Deletes the disk and its data permanently.

```console
$ az disk delete --resource-group rg-lab --name <disk-name> --yes
```

**Convert a Raw Image to a Fixed VHD**

```console
$ qemu-img convert -f raw -o subformat=fixed,force_size -O vpc image.raw image.vhd
```

**Upload a VHD as a Page Blob**

```console
$ az storage blob upload --account-name <account> --container-name vhds --name image.vhd --file ./image.vhd --auth-mode login
```

**Create a Disk From a VHD**

```console
$ az disk create --resource-group rg-lab --name disk-custom-os --source https://<account>.blob.core.windows.net/vhds/image.vhd --os-type Linux --hyper-v-generation V2 --sku Standard_LRS
```

**Boot a VM From a Disk**

```console
$ az vm create --resource-group rg-lab --name vm-custom-01 --attach-os-disk disk-custom-os --os-type linux --size Standard_D2s_v5 --vnet-name vnet-lab --subnet snet-vms --public-ip-address "" --nsg ""
```

**Make an Image From a Disk**

```console
$ az image create --resource-group rg-lab --name img-custom --source disk-custom-os --os-type Linux --hyper-v-generation V2
```

#### Blob Storage

**Create a Locked-Down Storage Account**

```console
$ az storage account create --resource-group rg-lab --name <account> --location westeurope --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 --allow-blob-public-access false
```

**Grant Yourself Blob Data Access**

```console
$ az role assignment create --assignee "$(az ad signed-in-user show --query id --output tsv)" --role "Storage Blob Data Contributor" --scope "$(az storage account show --resource-group rg-lab --name <account> --query id --output tsv)"
```

**Create a Container**

```console
$ az storage container create --account-name <account> --name backups --auth-mode login
```

**Upload a File**

```console
$ az storage blob upload --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --file ./app.tar.gz --auth-mode login
```

**List Blobs Under a Prefix**

```console
$ az storage blob list --account-name <account> --container-name backups --prefix app/ --auth-mode login --query "[].{Name:name, Bytes:properties.contentLength}" --output table
```

**Download a Blob**

Warning: Overwrites a local file of the same name.

```console
$ az storage blob download --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --file ./restore/app.tar.gz --auth-mode login
```

**Delete a Blob**

Warning: Without soft delete, the blob cannot be recovered.

```console
$ az storage blob delete --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --auth-mode login
```

**Make a Read-Only Link**

```console
$ az storage blob generate-sas --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --permissions r --expiry 2026-12-20T00:00Z --https-only --as-user --auth-mode login --full-uri --output tsv
```

**Copy a Blob Server Side**

```console
$ az storage blob copy start --account-name <account> --destination-container vhds --destination-blob image.vhd --source-uri "<source-url-with-sas>" --auth-mode login
```

**Check a Copy's Status**

```console
$ az storage blob show --account-name <account> --container-name vhds --name image.vhd --auth-mode login --query properties.copy.status --output tsv
```

#### Container Instances

**Run a Public Container**

```console
$ az container create --resource-group rg-lab --name aci-hello --image mcr.microsoft.com/azuredocs/aci-helloworld --os-type Linux --cpu 1 --memory 1.5 --ports 80 --ip-address Public --dns-name-label <label>
```

**List Container Groups**

```console
$ az container list --resource-group rg-lab --query "[].{Name:name, State:provisioningState}" --output table
```

**Print a Container's State**

```console
$ az container show --resource-group rg-lab --name aci-hello --query instanceView.state --output tsv
```

**Stream Container Logs**

```console
$ az container logs --resource-group rg-lab --name aci-hello --follow
```

**Open a Shell in a Container**

```console
$ az container exec --resource-group rg-lab --name aci-hello --exec-command "/bin/sh"
```

**Restart a Container Group**

```console
$ az container restart --resource-group rg-lab --name aci-hello
```

**Delete a Container Group**

Warning: Removes the group and anything written inside it.

```console
$ az container delete --resource-group rg-lab --name aci-hello --yes
```

#### Everyday Jobs and Raw APIs

**Read a Secret Into a Variable**

```console
$ db_password="$(az keyvault secret show --vault-name <vault> --name db-password --query value --output tsv)"
```

**Upload a Folder to Blob Storage**

```console
$ az storage blob upload-batch --account-name <account> --destination <container> --source ./site --auth-mode login
```

**Get AKS Credentials**

```console
$ az aks get-credentials --resource-group rg-k8s --name aks-prod --file ~/.kube/aks-prod
```

**Sign In to a Registry**

```console
$ az acr login --name <registry>
```

**Call Resource Manager Directly**

```console
$ az rest --method get --url "/subscriptions/{subscriptionId}/resourcegroups?api-version=2021-04-01" --query "value[].name"
```

**Switch to Azure Government**

```console
$ az cloud set --name AzureUSGovernment
```

#### Clean Up

**List Everything in a Group**

```console
$ az resource list --resource-group rg-lab --output table
```

**Delete a Resource Group**

Warning: Deletes every resource in the group, with its data, and cannot be undone.

```console
$ az group delete --name rg-lab --yes --no-wait
```

**Wait for a Group to Be Gone**

```console
$ az group wait --name rg-lab --deleted
```

**Delete One Side of a Peering**

Warning: Removes the connection between the two networks.

```console
$ az network vnet peering delete --resource-group rg-hub --vnet-name vnet-hub --name hub-to-lab
```

## The Other Volumes

- [Volume 1: Clusters, Containers and Networks](/docs/command_bible_volume_1/): Start Here; Orchestration and Management; Runtime; Networking.
- [Volume 2: Machines, Provisioning and Identity](/docs/command_bible_volume_2/): Hardware; Provisioning; Identity and Access.
- [Volume 4: Data, Messaging and Observability](/docs/command_bible_volume_4/): Data and Storage; Streaming and Messaging; Observability and Analysis.
- [Volume 5: Languages, the Shell and Practice](/docs/command_bible_volume_5/): Languages and Scripting; Linux and the Shell; Engineering Practice; AI and Agents.
