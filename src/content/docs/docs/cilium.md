---
title: "Cilium Field Manual"
description: "Install Cilium in a lab cluster, prove pod connectivity, enforce and observe network policy with Hubble, and find where packets stop."
sidebar:
  label: "Cilium"
  order: 25
---

Download the [Cilium PDF](/field-manuals/cilium.pdf) for offline use, the [EPUB](/field-manuals/epub/cilium.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cilium-field-manual).

## About This Manual

This manual covers Cilium as the network layer of a Kubernetes cluster: installing it in a lab, proving a known-good request, restricting it with network policy, watching the verdicts with Hubble, and finding the point where packets stop. It leaves out migrating a running cluster from another network plugin, BGP and multi-cluster design in depth, and Cilium's service mesh features beyond a summary; the [Istio Field Manual](/docs/istio/) owns service mesh. Read the [Networking Field Manual](/docs/networking/) and the [Kubernetes Field Manual](/docs/kubernetes/) first. You need a disposable Linux Kubernetes cluster, cluster administrator access, and a way into the nodes that does not depend on the pod network.

It was written against **Cilium 1.20.5** (released 2026-11-17) and **cilium CLI 0.20.3** (released 2026-11-12). The 1.20, 1.19 and 1.18 branches all received patch releases on 2026-11-17. Examples use Kubernetes NetworkPolicy `networking.k8s.io/v1` and CiliumNetworkPolicy `cilium.io/v2`. Every command, Helm value and policy field was checked against the official Cilium documentation and release pages on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

Every Kubernetes cluster needs a CNI (Container Network Interface) plugin: the component that gives each pod an address, connects it to other pods, and enforces NetworkPolicy. Cilium is a CNI plugin that does this work with eBPF (extended Berkeley Packet Filter), small programs loaded into the Linux kernel that inspect and forward packets without leaving the kernel. Because it already sees every packet, Cilium can also replace kube-proxy for Service load balancing, encrypt traffic between nodes, and report every forwarding decision it makes.

A Cilium installation has four parts you meet in every diagnosis:

| Part | What It Does |
| --- | --- |
| Agent | A DaemonSet pod (`cilium`) on every node. It loads the eBPF programs and keeps them in step with Kubernetes. |
| Operator | A Deployment (`cilium-operator`) that does cluster-wide work such as address allocation and garbage collection. |
| Hubble | The observability layer. Each agent records flows; Hubble Relay gathers them from every node for the `hubble` CLI and UI. |
| cilium CLI | A tool on your workstation for install, status and tests. Inside an agent pod the debug tool is `cilium-dbg`. |

Policy in Cilium is built on identity, not addresses. Cilium groups pods that share the same security-relevant labels into a numeric security identity and writes policy decisions against that identity. For example, every pod labeled `app=client` in namespace `shop` shares one identity, so a rule that allows `app=client` follows those pods wherever they are scheduled. The consequence: changing a pod's labels can change what it may reach, even when its address stays the same. Treat deployment labels as part of the security contract.

Cilium and a service mesh overlap. Cilium enforces L3 and L4 policy (addresses, identities, ports) for every pod, can enforce some L7 HTTP rules through an Envoy proxy it runs on each node, offers Gateway API ingress, and can encrypt node-to-node traffic with WireGuard or IPsec. Its mutual authentication feature is beta in 1.20. A mesh such as Istio gives each workload a certificate identity, mTLS between workloads, and rich L7 routing and authorization. Many clusters run both: Cilium as the CNI and network policy engine, Istio for workload identity and L7. [Running Cilium Beside Istio](#running-cilium-beside-istio) covers the settings that combination needs.

## Set Up a Lab Cluster

Installing a CNI is the one step that can cut every pod off the network, so start on a new cluster built without a CNI. Cilium needs Linux kernel 5.10 or later (or a distribution kernel with the same features, such as 4.18 on RHEL 8.10) on AMD64 or AArch64 nodes.

:::caution
Replacing an existing CNI interrupts all pod networking. Use a new lab cluster for this manual, keep node access independent of the pod network, and keep the cluster's provisioning files before installing.
:::

Before installing, record the pod and Service address ranges, node addresses, interface MTU, kernel versions, firewall rules between nodes, and two decisions: tunnel (VXLAN or Geneve encapsulation between nodes) or native routing, and whether Cilium replaces kube-proxy. The Helm default leaves kube-proxy in place (`kubeProxyReplacement: "false"`), which is also the mode Cilium recommends when running beside Istio.

Nodes must reach each other on these ports, from the Cilium system requirements:

| Port | Use |
| --- | --- |
| UDP 8472 | VXLAN tunnel |
| UDP 6081 | Geneve tunnel |
| TCP 4240 | Cluster health checks between agents |
| TCP 4244 | Hubble server on each node |
| TCP 4245 | Hubble Relay |
| UDP 51871 | WireGuard encryption |

For a local lab, kind (Kubernetes in Docker) can build a cluster with no CNI. Save this as `kind-config.yaml`:

```yaml
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
  - role: worker
  - role: worker
networking:
  disableDefaultCNI: true
```

Create the cluster:

```console
$ kind create cluster --config kind-config.yaml
```

The nodes report `NotReady` until a CNI is installed. Confirm the context points at the lab before any change:

```console
$ kubectl config current-context
```

## Deploy Cilium

Cilium is a CNI plugin, so it runs only on Kubernetes: Docker Compose does not apply, and
Cilium ships no plain-manifest install path, only its Helm chart (optionally rendered through
the cilium CLI), so Kubernetes with Manifests does not apply either.

### On Kubernetes With Helm

The project publishes the official chart, [`cilium/cilium` on Artifact
Hub](https://artifacthub.io/packages/helm/cilium/cilium). The cilium CLI, installed next, is a
thin wrapper that renders this same chart for your cluster; use it for day-to-day install and
status, and Helm directly when you need full control over values or GitOps.

Install the cilium CLI from its GitHub releases. The CLI release is separate from the Cilium release; the download URL pattern is `https://github.com/cilium/cilium-cli/releases/download/<cli-version>/cilium-linux-amd64.tar.gz`, with a `.sha256sum` file beside it. Verify the checksum, then extract the binary into `/usr/local/bin`:

```console
$ sudo tar xzvfC cilium-linux-amd64.tar.gz /usr/local/bin
```

Install a pinned Cilium release through the CLI:

```console
$ cilium install --version 1.20.5
```

To manage Cilium with Helm directly instead, add the chart repository:

```console
$ helm repo add cilium https://helm.cilium.io/
```

Update it:

```console
$ helm repo update cilium
```

Save a `values.yaml` with the settings you actually change. Cilium always installs into
`kube-system`, the namespace every cluster already has:

```yaml
# values.yaml
kubeProxyReplacement: "false"   # leave kube-proxy in place; required when running beside Istio
hubble:
  relay:
    enabled: true                # deploy Hubble Relay for `hubble observe`
cni:
  exclusive: true                # set false only when another CNI plugin shares the node
```

Install the same release from the chart, pinned to the chart version you rendered, with
`--create-namespace` as a harmless no-op since `kube-system` already exists:

```console
$ helm install cilium cilium/cilium --version 1.20.5 --namespace kube-system --create-namespace -f values.yaml
```

Wait until every component reports ready:

```console
$ cilium status --wait
```

Confirm the agent DaemonSet is running on every node:

```console
$ kubectl -n kube-system get pods -l k8s-app=cilium -o wide
```

Run the built-in connectivity test. It creates its own test namespace, deploys client and server pods, and generates traffic, so run it only on a lab cluster:

```console
$ cilium connectivity test
```

Read every result, including skipped tests. Tests that probe the internet fail in an isolated lab without a local stand-in; record which failures are expected. If the test pods fail with "too many open files", raise the host's inotify limits (`fs.inotify.max_user_instances` and `fs.inotify.max_user_watches`).

For a disconnected install, mirror every image the chart enables (agent, operator, Envoy, Hubble Relay and UI) and pin them by digest in your values file. A successful install on a node with warm image caches does not prove an offline rebuild works; the [Zarf Field Manual](/docs/zarf/) covers packaging for disconnected sites.

Running a single, hand-tuned `values.yaml` is a lab starting point. For production, review
Cluster Mesh and BGP settings against your actual topology, keep the Hubble Relay and any
mTLS material out of the chart's defaults as [the Secrets manual](/docs/secrets/) describes,
and prove the upgrade and rollback path in [Upgrade and Recover](#upgrade-and-recover) before
you depend on it.

## Prove a Baseline Request

Before adding policy, prove that a plain request works. Without this baseline, a broken application looks exactly like a policy that is working.

Pick a server image that listens on TCP 8080 and a client image that has a shell and `curl`, both from a registry the cluster can reach, pinned by digest. Save this as `workloads.yaml` with your images substituted:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pfm-net
---
apiVersion: v1
kind: Pod
metadata:
  name: server
  namespace: pfm-net
  labels:
    app: server
spec:
  containers:
    - name: server
      image: <server-image-by-digest>
      ports:
        - containerPort: 8080
---
apiVersion: v1
kind: Pod
metadata:
  name: client
  namespace: pfm-net
  labels:
    app: client
spec:
  containers:
    - name: client
      image: <client-image-by-digest>
      command: ["sh", "-c", "sleep 3600"]
---
apiVersion: v1
kind: Service
metadata:
  name: server
  namespace: pfm-net
spec:
  selector:
    app: server
  ports:
    - port: 8080
      targetPort: 8080
```

Apply the manifest:

```console
$ kubectl apply -f workloads.yaml
```

Wait for both pods to be ready:

```console
$ kubectl wait -n pfm-net --for=condition=Ready pod --all --timeout=120s
```

Request the Service by name from the client:

```console
$ kubectl exec -n pfm-net client -- curl --fail --max-time 5 http://server:8080/
```

The server returns its normal response. If it fails, check pod status, the Service's EndpointSlices, the server's logs and DNS before you add any policy. The request by name depends on CoreDNS; the [CoreDNS Field Manual](/docs/coredns/) covers cluster DNS.

## Deny, Allow, and Prove the Difference

With a working baseline, you can now restrict it and prove the restriction does what you intend. Two policy models apply on a Cilium cluster:

- **Kubernetes NetworkPolicy** is allow-only. Selecting a pod for a direction (ingress or egress) puts it into default deny for that direction, and every policy that selects it adds allows. One policy cannot subtract what another allows. The [Kubernetes Security Field Manual](/docs/kubernetes_security/#networkpolicy) owns these semantics.
- **CiliumNetworkPolicy** adds identity-aware rules, L7 HTTP and DNS rules, and explicit deny rules (`ingressDeny`, `egressDeny`) that win over any allow.

Cilium's policy enforcement mode decides what an unselected pod may do. In the default mode (`policyEnforcementMode: default`), a pod has unrestricted access until a policy with an ingress or egress section selects it, and then only allowed traffic passes in that direction. The `always` mode denies everything not allowed, even for unselected pods; `never` disables enforcement.

Save this ingress-only policy as `deny.yaml`. Its empty `ingress` list allows nothing:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: server-ingress
  namespace: pfm-net
spec:
  podSelector:
    matchLabels:
      app: server
  policyTypes: [Ingress]
  ingress: []
```

Apply it to block ingress to the lab server:

```console
$ kubectl apply -f deny.yaml
```

Repeat the baseline `curl`. It must fail with a timeout. The client still resolves the name, because this policy restricts only the server's ingress. If the request still succeeds, check for another policy that allows it, confirm the server's labels match the selector, and confirm you tested the same path.

Save `allow.yaml`. It uses the same name, so applying it replaces the empty ingress list with one allowed caller and port:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: server-ingress
  namespace: pfm-net
spec:
  podSelector:
    matchLabels:
      app: server
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: client
      ports:
        - protocol: TCP
          port: 8080
```

Allow the intended caller:

```console
$ kubectl apply -f allow.yaml
```

The baseline request succeeds again. Now run a negative control: relabel the client so it no longer matches.

```console
$ kubectl label pod -n pfm-net client app=untrusted --overwrite
```

The request must fail. Restore the label and prove success once more:

```console
$ kubectl label pod -n pfm-net client app=client --overwrite
```

A `podSelector` in a rule matches pods in the policy's own namespace only; cross-namespace callers need a `namespaceSelector`.

### Add an L7 Rule With CiliumNetworkPolicy

NetworkPolicy stops at ports. A CiliumNetworkPolicy can also allow only certain HTTP methods and paths; Cilium then sends matching traffic through its node-local Envoy proxy. Save this as `l7.yaml`:

```yaml
apiVersion: cilium.io/v2
kind: CiliumNetworkPolicy
metadata:
  name: server-l7
  namespace: pfm-net
spec:
  endpointSelector:
    matchLabels:
      app: server
  ingress:
    - fromEndpoints:
        - matchLabels:
            app: client
      toPorts:
        - ports:
            - port: "8080"
              protocol: TCP
          rules:
            http:
              - method: GET
                path: "/"
```

Apply it:

```console
$ kubectl apply -f l7.yaml
```

A `GET /` from the client succeeds; any other method or path gets an HTTP `403 Forbidden` from the proxy instead of a timeout. That difference is useful in diagnosis: a timeout means an L3 or L4 drop, a 403 means an L7 denial. Cilium cannot read L7 traffic that is already encrypted end to end, such as Istio mTLS; see [Running Cilium Beside Istio](#running-cilium-beside-istio).

Delete the lab namespace when you finish. This removes the workloads and policies, not Cilium:

```console
$ kubectl delete namespace pfm-net
```

## Watch Verdicts With Hubble

A failed `curl` tells you that a request failed, not where. Hubble shows each flow with its source and destination identity, port and verdict (`FORWARDED` or `DROPPED`), so you can see the drop and the reason.

Enabling Hubble and Relay through the CLI changes the installation and restarts the agents. Schedule it as a network change, not as an incident-time command:

```console
$ cilium hubble enable
```

On a Helm install, set `hubble.relay.enabled=true` in your values instead. Relay must reach TCP 4244 on every node.

In a separate terminal, forward the Relay port to your workstation. The command stays in the foreground and serves Relay at `127.0.0.1:4245`:

```console
$ cilium hubble port-forward
```

Check that Relay sees every node:

```console
$ hubble status
```

Show dropped flows in the lab namespace from the last three minutes:

```console
$ hubble observe --namespace pfm-net --verdict DROPPED --since 3m
```

Follow one pod's flows live while you repeat a test:

```console
$ hubble observe --pod pfm-net/client --follow
```

Compare the failed and successful requests: source and destination identity, port, verdict and drop reason (for example `Policy denied`). An empty result is not proof that no traffic occurred; check `hubble status` first. Hubble keeps a bounded ring buffer of recent flows on each node, so it is not a durable audit trail. Export the flows you need for an incident record, and avoid collecting payload detail you do not need. The [Observability Field Manual](/docs/observability/) covers long-term storage for metrics and logs.

## Inspect the Agent on a Node

Hubble answers "what happened to this flow". The agent answers "what does this node believe". Use it when Hubble is not deployed, or when a problem is specific to one node.

Find the agent pod on the node in question:

```console
$ kubectl -n kube-system get pods -l k8s-app=cilium -o wide
```

Print that agent's detailed status, including controller and health failures:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg status --verbose
```

List the endpoints (pods) on the node with their identities and policy enforcement state:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg endpoint list
```

Stream drop notifications from the datapath as they happen:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg monitor --type drop
```

Check node-to-node health as the agents measure it:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-health status
```

Collect a support archive (agent state, logs and configuration from every node) before you restart anything:

```console
$ cilium sysdump
```

Before Cilium 1.15 the in-pod tool was called `cilium`; older runbooks show `cilium status` run inside the agent pod. On current releases, `cilium` is the workstation CLI and `cilium-dbg` is the in-pod tool.

## Separate DNS From MTU Problems

Two faults masquerade as policy problems more often than any other: name resolution and packet size. Test them separately.

**DNS.** A request by name depends on the client reaching its resolver, usually CoreDNS through the `kube-dns` Service. Compare a request by name with a request to the Service's ClusterIP. If only the name fails, check the pod's `/etc/resolv.conf` and the CoreDNS pods, as the [CoreDNS Field Manual](/docs/coredns/) describes. Any egress policy that selects a pod must allow UDP and TCP 53 to the DNS pods. Cilium DNS rules and FQDN rules (`toFQDNs`) send DNS through Cilium's DNS proxy, so a name that resolved earlier can map to different addresses after its TTL expires.

**MTU.** Path MTU faults show up as small requests succeeding while large transfers stall. Tunnel encapsulation consumes part of each packet, and WireGuard adds its own overhead. Compare a same-node request with a cross-node request, then test increasing payload sizes along the real route. A firewall that drops ICMP hides the "fragmentation needed" messages that path MTU discovery depends on. The [Networking Field Manual](/docs/networking/) covers packet capture on the nodes.

Change one variable at a time and save node evidence before restarting an agent.

## Running Cilium Beside Istio

Istio redirects pod traffic with its own CNI plugin, which ambient mode requires and sidecar mode can use, so Cilium must share the node's CNI configuration with it. Cilium's Istio integration guide lists these settings:

| Setting | Why |
| --- | --- |
| `cni.exclusive: false` | By default Cilium removes other CNI configurations from the node, which would remove Istio's. |
| `socketLB.hostNamespaceOnly: true` | Needed only when Cilium replaces kube-proxy, so Cilium's socket load balancing does not bypass Istio's proxies. |
| `bpf.masquerade` left off | The Istio ambient prerequisites say BPF masquerading breaks pod health checks; keep the default iptables masquerading. |

In ambient mode, Istio rewrites kubelet health probes to come from the link-local address `169.254.7.127`. If you already run default-deny policies, Cilium drops those probes. The Istio ambient prerequisites give this cluster-wide allow, which does not itself turn on default deny:

```yaml
apiVersion: cilium.io/v2
kind: CiliumClusterwideNetworkPolicy
metadata:
  name: allow-ambient-hostprobes
spec:
  description: "Allows SNAT-ed kubelet health check probes into ambient pods"
  enableDefaultDeny:
    egress: false
    ingress: false
  endpointSelector: {}
  ingress:
    - fromCIDR:
        - "169.254.7.127/32"
```

Pick one owner for L7 policy. Once Istio encrypts traffic with mTLS, Cilium sees only the encrypted stream (in ambient mode, a tunnel on port 15008) and cannot apply L7 HTTP rules to it. Cilium L3 and L4 policy still applies. Use Istio AuthorizationPolicy for L7 rules on meshed workloads, and keep Cilium for L3 and L4 isolation.

## Operate Through Disconnection

Clusters at the edge lose their uplink, and that is a different failure from losing the Kubernetes API or a node. Existing local forwarding usually keeps working while the API server is unreachable, because the eBPF programs are already loaded. That is not a guarantee for new pods, new identities, route changes, agent restarts or certificate renewal.

Test each case on its own. Keep two local workloads exchanging requests, cut only the external uplink with a reversible control, and record existing and new connections separately. Then test a pod restart and an agent restart in separate trials, restoring the baseline between them so each failure has one cause. Record the longest outage you tested, what survived, what failed, and how the cluster recovered.

Cluster Mesh connects several Cilium clusters; it does not make a partitioned remote service local. Decide which services need local endpoints during an outage, and where DNS resolves while the link is down.

## Upgrade and Recover

Cilium upgrades replace the agent on every node, so prepare them like any network change. Before upgrading, save the Helm values, rendered manifests, image digests and a passing connectivity test. Read the upgrade notes for every minor version you cross, and run the upgrade pre-flight check the upgrade guide describes. Run your policy tests on a representative lab first. A Helm rollback does not reverse every change to eBPF map formats or kernel state, so read the version's rollback notes before relying on one.

When a node fails, separate scheduling health from network health. When an agent fails, collect `cilium sysdump` before you restart it. When a route fails, check the underlay network rather than reinstalling Cilium. Prefer replacing a node over deleting eBPF maps by hand.

Cilium suits teams that can operate Linux networking and keep node kernels current. A small cluster with simple needs may be better served by a simpler CNI. Turn on L7 policy, Cluster Mesh, BGP and mesh features when a requirement and an owner justify each one.

## When It Breaks

### Nodes Stay NotReady After Install

Symptom: `kubectl get nodes` shows `NotReady` and pods sit in `ContainerCreating`. Likely causes, in order: the agent cannot start on that node (image pull failure, kernel too old), another CNI's configuration is still present, or the agent cannot reach the API server. Check the agents:

```console
$ cilium status
```

Then read the failing agent's log:

```console
$ kubectl -n kube-system logs <cilium-pod> -c cilium-agent --tail=100
```

Fix the image source or kernel, remove the leftover CNI configuration from `/etc/cni/net.d/` on a lab node, or restore API reachability.

### Policy Applied but Traffic Still Flows

Symptom: you applied a deny and the request still succeeds. Likely causes: another policy allows the traffic, the selector does not match the pod's labels, you reused an existing connection, or enforcement mode is `never`. List every policy in the namespace:

```console
$ kubectl get networkpolicy,ciliumnetworkpolicy -n <namespace>
```

Check the endpoint's enforcement state on its node with `cilium-dbg endpoint list`. Fix the selector or the conflicting allow, and retest with a new connection.

### Everything Breaks After the First Egress Policy

Symptom: after adding a policy with an egress section, every request by name fails. Cause: the policy put the pod into default deny for egress, which also blocks DNS. Confirm with Hubble:

```console
$ hubble observe --namespace <namespace> --port 53 --verdict DROPPED
```

Add an egress allow for UDP and TCP 53 to the `kube-dns` pods, as the `allow-dns` policy in the [Kubernetes Security Field Manual](/docs/kubernetes_security/#networkpolicy) shows.

### Same-Node Traffic Works, Cross-Node Fails

Symptom: two pods on one node talk; the same pods on different nodes time out. Likely causes: the tunnel port (UDP 8472 for VXLAN, UDP 6081 for Geneve) is blocked between nodes, native routing lacks routes for the pod ranges, or an MTU mismatch. Check node-to-node health from an agent:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-health status
```

Open the tunnel port between nodes, add the missing routes, or correct the MTU.

### Large Transfers Stall

Symptom: small requests succeed, large downloads hang. Cause: the path MTU is smaller than the packets Cilium sends, and ICMP that would report it is blocked. Test payload sizes between the two nodes with `ping -M do -s <size>` and allow ICMP "fragmentation needed" through the firewall, or set Cilium's MTU to the smallest link on the path.

### Hubble Shows No Flows

Symptom: `hubble observe` returns nothing while traffic is clearly flowing. Likely causes: the port-forward stopped, Relay cannot reach TCP 4244 on some nodes, or Hubble is disabled. Check Relay's view of the nodes:

```console
$ hubble status
```

Restart the port-forward, open TCP 4244 between nodes, or enable Hubble.

### Probes Fail Once Istio Ambient Is Installed

Symptom: pods in an ambient namespace fail readiness probes after you add a default-deny policy. Cause: Cilium drops the probes from `169.254.7.127`. Apply the `allow-ambient-hostprobes` policy in [Running Cilium Beside Istio](#running-cilium-beside-istio).

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm install cilium cilium/cilium --version 1.20.5 -n kube-system --create-namespace -f values.yaml` | Deploy with the official Helm chart |
| `cilium status --wait` | Wait for every Cilium component to be ready |
| `cilium connectivity test` | Run the built-in end-to-end tests (lab only) |
| `cilium hubble enable` | Enable Hubble and Relay (restarts agents) |
| `cilium hubble port-forward` | Serve Relay at `127.0.0.1:4245` |
| `hubble status` | Relay health and connected nodes |
| `hubble observe --namespace <ns> --verdict DROPPED --since 3m` | Recent drops in a namespace |
| `hubble observe --pod <ns>/<pod> --follow` | Live flows for one pod |
| `kubectl -n kube-system get pods -l k8s-app=cilium -o wide` | Agent pod per node |
| `kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg status --verbose` | One agent's detailed state |
| `kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg endpoint list` | Endpoints, identities, enforcement |
| `kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg monitor --type drop` | Live datapath drops |
| `cilium sysdump` | Support archive from every node |

| Question | Evidence |
| --- | --- |
| Are agents healthy? | `cilium status` and the affected agent's log |
| Does a selector match? | Pod labels and every policy that selects the pod |
| Does the Service have backends? | EndpointSlices and pod readiness |
| Where is traffic dropped? | Hubble verdicts and drop reasons |
| Is it only cross-node? | Paired same-node and cross-node tests |
| Is it L4 or L7? | Timeout (L3 or L4 drop) versus HTTP 403 (L7 denial) |

| Helm Value | Default | Meaning |
| --- | --- | --- |
| `kubeProxyReplacement` | `"false"` | Whether Cilium replaces kube-proxy |
| `policyEnforcementMode` | `default` | `default`, `always` or `never` |
| `hubble.relay.enabled` | `false` | Deploy Hubble Relay |
| `cni.exclusive` | `true` | Remove other CNI configurations; set `false` beside Istio |
| `socketLB.hostNamespaceOnly` | `false` | Set `true` beside Istio when replacing kube-proxy |

## Sources

- [Cilium releases](https://github.com/cilium/cilium/releases) and [cilium CLI releases](https://github.com/cilium/cilium-cli/releases): versions and release dates.
- [Cilium quick installation](https://docs.cilium.io/en/stable/gettingstarted/k8s-install-default/): CLI install, `cilium install`, `cilium status --wait` and the connectivity test.
- [`cilium/cilium` Helm chart](https://artifacthub.io/packages/helm/cilium/cilium): the official chart the CLI renders, and the values it exposes directly.
- [System requirements](https://docs.cilium.io/en/stable/operations/system_requirements/): kernel version, architectures and firewall ports.
- [Policy enforcement modes](https://docs.cilium.io/en/stable/security/policy/intro/): `default`, `always`, `never` and `enableDefaultDeny`.
- [Deny policies](https://docs.cilium.io/en/stable/security/policy/deny/): `ingressDeny` and `egressDeny` precedence.
- [Hubble setup](https://docs.cilium.io/en/stable/observability/hubble/setup/): `cilium hubble enable`, Relay and `hubble observe`.
- [Troubleshooting](https://docs.cilium.io/en/stable/operations/troubleshooting/): `cilium-dbg` commands, `cilium-health` and `cilium sysdump`.
- [Integration with Istio](https://docs.cilium.io/en/stable/network/servicemesh/istio/): `cni.exclusive`, `socketLB.hostNamespaceOnly` and L7 policy limits under mTLS.
- [Istio ambient platform prerequisites](https://istio.io/latest/docs/ambient/install/platform-prerequisites/): Cilium settings and the health probe policy.
- [Transparent encryption](https://docs.cilium.io/en/stable/security/network/encryption/): IPsec, WireGuard and ztunnel options and their status.
- [Kubernetes NetworkPolicy](https://kubernetes.io/docs/concepts/services-networking/network-policies/): NetworkPolicy semantics.
- [Upgrade guide](https://docs.cilium.io/en/stable/operations/upgrade/): pre-flight checks and rollback notes.
