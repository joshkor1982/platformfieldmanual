---
title: "Cilium Field Manual"
description: "Install Cilium in a lab cluster, prove pod connectivity, enforce and observe network policy with Hubble, and find where packets stop."
sidebar:
  label: "Cilium"
  order: 35
---

Download the [Cilium PDF](/field-manuals/cilium.pdf) for offline use, the [EPUB](/field-manuals/epub/cilium.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cilium-field-manual).

## About This Manual

This manual covers Cilium as the network layer of a Kubernetes cluster: installing it in a lab, proving a known-good request, restricting it with network policy, watching the verdicts with Hubble, advertising Service addresses with BGP, upgrading, and finding the point where packets stop. It leaves out migrating a running cluster from another network plugin, multi-cluster design, and Cilium's service mesh features beyond a summary; the [Istio Field Manual](/docs/istio/) owns service mesh. Read the [Networking Field Manual](/docs/networking/) and the [Kubernetes Field Manual](/docs/kubernetes/) first. You need a disposable Linux Kubernetes cluster, cluster administrator access, and a way into the nodes that does not depend on the pod network. If traffic is failing now, start at [Failure Modes and Fixes](#failure-modes-and-fixes). To install Cilium for the first time, start at [Set Up a Lab Cluster](#set-up-a-lab-cluster). To write your first policy, start at [Deny, Allow, and Prove the Difference](#deny-allow-and-prove-the-difference).

It was written against **Cilium 1.20.5** (released 2026-11-17), **cilium CLI 0.20.3** (released 2026-11-12) and **Hubble CLI 1.20.5** (released 2026-12-07). The 1.20, 1.19 and 1.18 branches all received patch releases on 2026-11-17. Examples use Kubernetes NetworkPolicy `networking.k8s.io/v1` and Cilium resources `cilium.io/v2`. Every command, Helm value and policy field was checked against the official Cilium documentation and release pages on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

Every Kubernetes cluster needs a CNI (Container Network Interface) plugin: the component that gives each pod an address, connects it to other pods, and enforces NetworkPolicy. Cilium is a CNI plugin that does this work with eBPF (extended Berkeley Packet Filter): small programs loaded into the Linux kernel that inspect and forward packets inside the kernel. Because Cilium already sees every packet, it can also do three related jobs:

- Replace kube-proxy, the Kubernetes component that turns a Service address into the address of a backend pod.
- Encrypt traffic between nodes.
- Report every forwarding decision it makes.

A Cilium installation has four parts. You meet each of them in every diagnosis:

| Part | What It Does |
| --- | --- |
| Agent | A DaemonSet pod (`cilium`) on every node. It loads the eBPF programs and keeps them in step with Kubernetes. |
| Operator | A Deployment (`cilium-operator`) that does cluster-wide work such as address allocation and garbage collection. |
| Hubble | The observability layer. Each agent records flows; Hubble Relay gathers them from every node for the `hubble` CLI and UI. |
| cilium CLI | A tool on your workstation for install, status and tests. Inside an agent pod the debug tool is `cilium-dbg`. |

The figure shows where each part runs and which side opens each connection.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cilium-light.svg" alt="A Cilium installation in five lanes. You run the hubble CLI and reach Hubble Relay on TCP 4245 through a port-forward. Hubble Relay connects to the Hubble server in the Cilium agent on every node on TCP 4244. The agents on node 1 and node 2 load eBPF programs into their node's kernel and watch the Kubernetes API server. cilium-operator, which handles cluster-wide work such as address allocation, also talks to the API server. A request from a client pod on node 1 to a server pod on node 2 is forwarded and checked by those eBPF programs, and in tunnel mode it crosses between the nodes inside VXLAN on UDP 8472." width="760" height="511" loading="lazy" />
  <img class="fig-d" src="/diagrams/cilium-dark.svg" alt="" aria-hidden="true" width="760" height="511" loading="lazy" />
  <figcaption>Every node runs its own agent, and pod traffic between nodes passes through the eBPF programs each agent loads. Hubble Relay dials every agent on TCP 4244, so a blocked 4244 on one node hides that node's flows.</figcaption>
</figure>

Policy in Cilium is built on identity, not addresses. Cilium groups pods that share the same complete set of security-relevant labels into a numeric security identity, and it writes policy decisions against that identity. Two pods labeled `app=client` in namespace `shop` share an identity only if their other security-relevant labels match too, so a selector for `app=client` can match several identities. Either way, a rule that allows `app=client` follows the matching pods to any node. The result: when you change a pod's labels, you can change what it may reach, even when its address stays the same. Treat deployment labels as part of your security rules.

Network rules are described by the layer of the network they read. L3 (layer 3) is the IP address. L4 (layer 4) is the protocol and port, such as TCP 8080. L7 (layer 7) is the application request, such as an HTTP `GET /` on a path. Cilium and a service mesh overlap at these layers:

- Cilium enforces L3 and L4 policy (addresses, identities, ports) for every pod. It can enforce some L7 HTTP rules through an Envoy proxy it runs on each node. It offers Gateway API ingress (the Kubernetes standard for routing outside traffic into Services). It can encrypt node-to-node traffic with WireGuard or IPsec, and with ztunnel as a beta feature. Its mutual authentication feature, also beta, is deprecated in 1.20; the 1.20 upgrade notes recommend ztunnel transparent encryption in its place.
- A service mesh such as Istio gives each workload a certificate identity, mTLS (mutual TLS, where both ends of a connection prove their identity with certificates) between workloads, and detailed L7 routing and authorization.

Many clusters run both: Cilium as the CNI and network policy engine, and Istio for workload identity and L7. [Running Cilium Beside Istio](#running-cilium-beside-istio) covers the settings that combination needs.

## Set Up a Lab Cluster

Installing a CNI is the one step that can cut every pod off the network, so start on a new cluster built without a CNI. Cilium needs Linux kernel 5.10 or later (or a distribution kernel with the same features, such as 4.18 on RHEL 8.10) on AMD64 or AArch64 nodes.

:::caution
Replacing an existing CNI interrupts all pod networking. Use a new lab cluster for this manual, keep node access independent of the pod network, and keep the cluster's provisioning files before installing.
:::

Before installing, record these facts about the cluster:

- The pod and Service address ranges, and the node addresses.
- The interface MTU (maximum transmission unit: the largest packet a link carries, usually 1500 bytes).
- The kernel version on each node.
- The firewall rules between nodes.

Then make two decisions:

- **Tunnel or native routing.** In tunnel mode, Cilium wraps pod traffic in VXLAN or Geneve packets (two encapsulation formats that carry one packet inside another) between nodes. In native routing mode, the network between nodes must already route the pod address ranges.
- **Whether Cilium replaces kube-proxy.** The Helm default leaves kube-proxy in place (`kubeProxyReplacement: "false"`). This is also the mode Cilium recommends when running beside Istio.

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

The nodes report `NotReady` until a CNI is installed. That is expected. Confirm that your `kubectl` context points at the lab before you make any change:

```console
$ kubectl config current-context
```

## Deploy Cilium

Cilium is a CNI plugin, so it runs only on Kubernetes: Docker Compose does not apply. Cilium ships no plain-manifest install path, only its Helm chart (optionally rendered through the cilium CLI), so Kubernetes with Manifests does not apply either. You install the cilium CLI first, because both install paths use it to check the result. Then pick one install path: the cilium CLI for a quick lab, or Helm when you manage values in Git. Do not run both on the same cluster.

### Install the `cilium` CLI

The cilium CLI is released separately from Cilium, with its own version numbers. Download the release archive and its checksum file. This example is for Linux on AMD64; for AArch64 use `cilium-linux-arm64`, and on macOS use `cilium-darwin-amd64` or `cilium-darwin-arm64`:

```console
$ curl -L --fail --remote-name-all https://github.com/cilium/cilium-cli/releases/download/v0.20.3/cilium-linux-amd64.tar.gz{,.sha256sum}
```

Verify the checksum. The command prints `OK` when the archive is intact. On macOS, use `shasum -a 256 -c` instead:

```console
$ sha256sum --check cilium-linux-amd64.tar.gz.sha256sum
```

Extract the binary into `/usr/local/bin`:

```console
$ sudo tar xzvfC cilium-linux-amd64.tar.gz /usr/local/bin
```

### Install With the `cilium` CLI

The cilium CLI renders the official Helm chart for your cluster and installs it. It detects common cluster types, such as kind, and sets values to match. Install a pinned Cilium release:

```console
$ cilium install --version 1.20.5
```

Continue at [Verify the Install](#verify-the-install).

### On Kubernetes With Helm

The project publishes the official chart, [`cilium/cilium` on Artifact Hub](https://artifacthub.io/packages/helm/cilium/cilium). Use Helm directly when you need full control over values, or when a GitOps tool applies the chart. The [Helm Field Manual](/docs/helm/) covers Helm itself.

Add the chart repository:

```console
$ helm repo add cilium https://helm.cilium.io/
```

Update it:

```console
$ helm repo update cilium
```

Save a `values.yaml` with only the settings you change. Keep this file in version control, because every upgrade needs it:

```yaml
# values.yaml
kubeProxyReplacement: "false"   # keep kube-proxy for this lab; see the Istio section for full replacement settings
hubble:
  relay:
    enabled: true                # deploy Hubble Relay for `hubble observe`
cni:
  exclusive: true                # set false only when another CNI plugin shares the node
```

Install the chart into `kube-system`, the namespace every cluster already has. The chart version is the same as the Cilium version. The `--create-namespace` flag has no effect here, because `kube-system` already exists:

```console
$ helm install cilium cilium/cilium --version 1.20.5 --namespace kube-system --create-namespace -f values.yaml
```

### Verify the Install

Both install paths end here. Wait until every component reports ready:

```console
$ cilium status --wait
```

Confirm the agent DaemonSet is running on every node:

```console
$ kubectl -n kube-system get pods -l k8s-app=cilium -o wide
```

The nodes now report `Ready`. Run the built-in connectivity test. It creates its own test namespace, deploys client and server pods, and generates traffic, so run it only on a lab cluster:

```console
$ cilium connectivity test
```

Read every result, including skipped tests. Tests that reach the internet fail in an isolated lab that has no local replacement for those sites; record which failures you expect. If the test pods fail with "too many open files", raise the host's inotify limits (`fs.inotify.max_user_instances` and `fs.inotify.max_user_watches`).

For a disconnected install, mirror every image the chart enables (agent, operator, Envoy, Hubble Relay and UI) and pin them by digest in your values file. A successful install on a node that already has the images cached does not prove that an offline rebuild works. The [Zarf Field Manual](/docs/zarf/) covers packaging for disconnected sites.

A single `values.yaml` tuned by hand is a lab starting point. For production, do three more things:

- Review the BGP and multi-cluster settings against your real network.
- Decide how Hubble's TLS certificates are issued and rotated. The chart generates them with Helm by default (`hubble.tls.auto.method: helm`); it can also use a CronJob or cert-manager. The [cert-manager Field Manual](/docs/cert_manager/) and [the Secrets manual](/docs/secrets/) cover certificate and secret handling.
- Prove the upgrade and rollback path in [Upgrade and Recover](#upgrade-and-recover) before you depend on it.

## Prove a Baseline Request

With Cilium running, prove that a plain request works before you add any policy. Without this baseline, a broken application looks the same as a policy that blocks traffic.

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

The server returns its normal response. The request by name depends on CoreDNS, the cluster's DNS (Domain Name System) server; the [CoreDNS Field Manual](/docs/coredns/) covers cluster DNS. If the request fails, check pod status, the server's logs and DNS before you add any policy. Also confirm that the Service has a backend. This command lists the EndpointSlices (the objects that hold the pod addresses behind a Service), and the output must show the server pod's address:

```console
$ kubectl get endpointslices -n pfm-net -l kubernetes.io/service-name=server
```

## Deny, Allow, and Prove the Difference

With a working baseline, you can now restrict it and prove the restriction does what you intend. Two policy models apply on a Cilium cluster:

- **Kubernetes NetworkPolicy** is allow-only. When a policy selects a pod for a direction (ingress or egress), the pod goes into default deny for that direction: only traffic that some policy allows can pass. Every policy that selects the pod adds allows. One policy cannot subtract what another allows. The [Kubernetes Security Field Manual](/docs/kubernetes_security/#networkpolicy) owns these rules.
- **CiliumNetworkPolicy** adds identity-aware rules, L7 HTTP and DNS rules, and explicit deny rules (`ingressDeny`, `egressDeny`) that win over any allow.

Cilium's policy enforcement mode decides what an unselected pod may do. You set it with the Helm value `policyEnforcementMode`:

- `default`: a pod has unrestricted access until a policy with an ingress or egress section selects it. After that, only allowed traffic passes in that direction.
- `always`: Cilium denies everything not allowed, even for pods that no policy selects.
- `never`: Cilium enforces no policy at all.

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

Repeat the baseline `curl`. It must fail with a timeout: `curl` exits with code 28 after 5 seconds. The client still resolves the name, because this policy restricts only the server's ingress. If the request still succeeds, look for another policy that allows it, confirm the server's labels match the selector, and confirm you tested the same path.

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

The baseline request succeeds again. Now run a negative control, a test that must fail if the policy works. Relabel the client so it no longer matches:

```console
$ kubectl label pod -n pfm-net client app=untrusted --overwrite
```

Repeat the request. It must fail, because the new label gives the client a different identity. Restore the label:

```console
$ kubectl label pod -n pfm-net client app=client --overwrite
```

Repeat the request once more to prove it succeeds again. A `podSelector` in a rule matches pods in the policy's own namespace only; callers in other namespaces need a `namespaceSelector`.

### Add an L7 Rule With CiliumNetworkPolicy

NetworkPolicy stops at ports. A CiliumNetworkPolicy can also allow only certain HTTP methods and paths. Cilium then sends matching traffic through its Envoy proxy on the node. Save this as `l7.yaml`:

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

The `server-ingress` NetworkPolicy from the previous section still allows the client to reach TCP 8080 with any request. Policies are additive, and an L4 allow that overlaps an L7 rule makes the L7 restriction ineffective, so the old policy must go. Delete it, which leaves `server-l7` as the only policy that allows this traffic:

```console
$ kubectl delete networkpolicy server-ingress -n pfm-net
```

Test with a new request each time. Repeat the baseline `GET /`; it succeeds. Then request another path:

```console
$ kubectl exec -n pfm-net client -- curl --fail --max-time 5 http://server:8080/other
```

Then send another method to the allowed path:

```console
$ kubectl exec -n pfm-net client -- curl --fail --max-time 5 -X POST http://server:8080/
```

Both get an HTTP `403 Forbidden` from the proxy instead of a timeout, so `curl --fail` exits with code 22, and `hubble observe --namespace pfm-net --type l7` in the next section shows them as denied. In this controlled lab, the L4 drop earlier timed out and the L7 rejection returns 403. In a real incident, applications return 403 for their own reasons and timeouts have many causes, so match the request to Hubble's policy verdict and the proxy or application logs before you blame Cilium. Cilium cannot read L7 traffic that is already encrypted end to end, such as Istio mTLS; see [Running Cilium Beside Istio](#running-cilium-beside-istio).

Keep the `pfm-net` namespace for the next section, which watches these same requests with Hubble.

## Watch Verdicts With Hubble

A failed `curl` tells you that a request failed, not where. Hubble shows each flow with its source and destination identity, port and verdict (`FORWARDED` or `DROPPED`), so you can see the drop and the reason.

Hubble runs inside the cluster, and the `hubble` CLI reads it from your workstation. Install the CLI the same way as the cilium CLI. Its version comes from the project's `stable.txt` file (`https://raw.githubusercontent.com/cilium/hubble/main/stable.txt`). Download the archive and its checksum, with the version in place of `<hubble-version>` (for example `v1.20.5`):

```console
$ curl -L --fail --remote-name-all https://github.com/cilium/hubble/releases/download/<hubble-version>/hubble-linux-amd64.tar.gz{,.sha256sum}
```

Verify the checksum:

```console
$ sha256sum --check hubble-linux-amd64.tar.gz.sha256sum
```

Extract the binary:

```console
$ sudo tar xzvfC hubble-linux-amd64.tar.gz /usr/local/bin
```

Hubble itself is on by default (`hubble.enabled: true`), but Hubble Relay is not. A Helm install with the `values.yaml` above already has Relay. On a CLI install, enable Relay with the command below. It changes the installation and restarts the agents, so schedule it as a network change, not as a command to run during an incident:

```console
$ cilium hubble enable
```

Relay must reach TCP 4244 on every node.

In a separate terminal, forward the Relay port to your workstation. The command stays in the foreground and serves Relay at `127.0.0.1:4245`, the address the `hubble` CLI uses by default:

```console
$ cilium hubble port-forward
```

Check that Relay sees every node. The output shows a health check result and the number of connected nodes:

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

Compare the failed and successful requests: source and destination identity, port, verdict and drop reason (for example `Policy denied`). An empty result does not prove that no traffic occurred; check `hubble status` first.

Hubble keeps recent flows in a ring buffer on each node: a fixed-size store where new flows overwrite the oldest. It is not a durable audit record. Export the flows you need for an incident record, and do not collect payload detail you do not need. The [Observability Field Manual](/docs/observability/) covers long-term storage for metrics and logs.

When you finish the policy and Hubble exercises, delete the lab namespace. This removes the lab workloads and policies, not Cilium:

```console
$ kubectl delete namespace pfm-net
```

## Inspect the Agent on a Node

Hubble answers "what happened to this flow". The agent answers "what does this node believe". Use the agent when Hubble is not deployed, or when a problem affects only one node. All the commands in this section only read state.

Find the agent pod on the node in question:

```console
$ kubectl -n kube-system get pods -l k8s-app=cilium -o wide
```

Print that agent's detailed status, including controller and health failures:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg status --verbose
```

List the endpoints (the pods on this node, as Cilium sees them) with their identities and policy enforcement state:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg endpoint list
```

Stream drop notifications from the datapath (the eBPF programs that forward packets) as they happen:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg monitor --type drop
```

Check node-to-node health as the agents measure it:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-health status
```

Show the cluster-wide Cilium configuration. For example, the `enable-policy` key shows the policy enforcement mode:

```console
$ cilium config view
```

Collect a support archive (agent state, logs and configuration from every node) before you restart anything:

```console
$ cilium sysdump
```

Before Cilium 1.15 the in-pod tool was called `cilium`, so older runbooks show `cilium status` run inside the agent pod. On current releases, `cilium` is the workstation CLI and `cilium-dbg` is the in-pod tool.

## Separate DNS From MTU Problems

Two faults look like policy problems more often than any other: name resolution and packet size. Test them separately, and change one thing at a time. Save node evidence before you restart an agent.

### Test DNS Apart From the Service

A request by name depends on the client reaching its resolver, usually CoreDNS through the `kube-dns` Service. Compare the same request with and without DNS. Requesting the bare address is not a fair comparison, because it also changes the HTTP `Host` header and, for HTTPS, the TLS server name the certificate must match. Instead, keep the URL and tell `curl` which address to use for the name. Find the Service's ClusterIP (its fixed virtual address inside the cluster):

```console
$ kubectl get service -n <namespace> <service>
```

Request the same URL normally:

```console
$ kubectl exec -n <namespace> <client-pod> -- curl --fail --max-time 5 http://<service>.<namespace>.svc.cluster.local:<port>/
```

Request it again with `--resolve`, which skips DNS for that name and port and keeps the scheme, host, port and path unchanged:

```console
$ kubectl exec -n <namespace> <client-pod> -- curl --fail --max-time 5 --resolve <service>.<namespace>.svc.cluster.local:<port>:<cluster-ip> http://<service>.<namespace>.svc.cluster.local:<port>/
```

If only the normal request fails, inspect the DNS answer and the resolver path. Check the pod's `/etc/resolv.conf` and the CoreDNS pods, as the [CoreDNS Field Manual](/docs/coredns/) describes. Two Cilium details matter here:

- Any egress policy that selects a pod must allow UDP and TCP port 53 to the DNS pods.
- Cilium DNS rules and FQDN rules (`toFQDNs`, rules by fully qualified domain name such as `api.example.com`) send DNS through Cilium's DNS proxy. A name that resolved earlier can map to different addresses after its TTL (time to live, how long an answer stays valid) expires.

### Test Packet Size Between Nodes

A path MTU fault shows up as small requests succeeding while large transfers stall. Tunnel encapsulation uses part of each packet, and WireGuard adds its own overhead, so the largest pod packet is smaller than the link MTU. A firewall that drops ICMP (the protocol that carries network error messages) hides the "fragmentation needed" messages that path MTU discovery depends on.

Compare a same-node request with a cross-node request first. If only cross-node requests stall, test packet sizes from one node to another. On a node, send three pings that must not be fragmented (`-M do`). The packet size is the `-s` payload plus 28 bytes of IPv4 and ICMP headers, so on a 1500-byte link start at `-s 1472` and lower it until the pings pass:

```console
$ ping -M do -s <size> -c 3 <other-node-ip>
```

The largest size that passes, plus 28, is the path MTU. The [Networking Field Manual](/docs/networking/) covers packet capture on the nodes.

## Running Cilium Beside Istio

If your cluster also runs Istio, Cilium needs a few settings so the two do not undo each other's work. Istio redirects pod traffic with its own CNI plugin. Ambient mode (Istio's per-node proxy model, without a proxy in each pod) requires that plugin, and sidecar mode (a proxy container in each pod) can use it. Cilium must therefore share the node's CNI configuration with Istio. Cilium's Istio integration guide lists these settings:

| Setting | Why |
| --- | --- |
| `cni.exclusive: false` | By default Cilium removes other CNI configurations from the node, which would remove Istio's. |
| `socketLB.hostNamespaceOnly: true` | Needed only when Cilium replaces kube-proxy. It keeps Cilium's socket load balancing (choosing a Service backend when a pod opens a connection) from bypassing Istio's proxies. |
| `bpf.masquerade` left off | The Istio ambient prerequisites say BPF masquerading (rewriting a pod's source address to the node's address in eBPF) breaks pod health checks. Keep the default iptables masquerading. |

In ambient mode, Istio rewrites kubelet health probes so they come from the link-local address `169.254.7.127`. If you already run default-deny policies, Cilium drops those probes. The Istio ambient prerequisites give this cluster-wide allow. It does not turn on default deny by itself:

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

## Advertise Service Addresses With BGP

On your own hardware, a LoadBalancer Service needs an address that the network outside the cluster can route to a healthy node. BGP (Border Gateway Protocol) is the routing protocol that carries those routes between routers. Cilium's BGP control plane lets each node peer with the switches or routers next to it and advertise addresses. It does not program the datapath, so do not use it for traffic inside the cluster. The [Network Switches Field Manual](/docs/network_switches/) covers the switch side.

The example below advertises LoadBalancer addresses from one pool to one top-of-rack switch (the switch that connects the servers in one rack). It uses three building blocks:

- **Load Balancer IPAM** (IP address management) assigns addresses to LoadBalancer Services from a `CiliumLoadBalancerIPPool`. It is always installed, and it starts working when you create the first pool.
- **A `CiliumBGPClusterConfig`** says which nodes run BGP, their AS number (autonomous system number, the ID of a routing domain), and their peers.
- **A `CiliumBGPPeerConfig` and a `CiliumBGPAdvertisement`** say which address families the session carries and which addresses to advertise.

Turn on the BGP control plane in your Helm values. It is off by default:

```yaml
# add to values.yaml
bgpControlPlane:
  enabled: true
```

Apply the changed values to the running release:

```console
$ helm upgrade cilium cilium/cilium --version 1.20.5 --namespace kube-system -f values.yaml
```

Restart the agents so they load the new setting. This restarts the agent on every node, so schedule it as a network change:

```console
$ kubectl -n kube-system rollout restart ds/cilium
```

Save the pool, using an address range your network team assigns. This example uses a documentation range:

```yaml
apiVersion: cilium.io/v2
kind: CiliumLoadBalancerIPPool
metadata:
  name: lb-pool
spec:
  blocks:
    - cidr: "198.51.100.0/27"
```

Save the BGP resources. The nodes with label `rack: rack0` use AS 65001 and peer with a switch at `192.0.2.1` in AS 65000. The peer configuration advertises every `CiliumBGPAdvertisement` labeled `advertise: bgp`, and that advertisement selects Services labeled `bgp: lb`:

```yaml
apiVersion: cilium.io/v2
kind: CiliumBGPClusterConfig
metadata:
  name: cilium-bgp
spec:
  nodeSelector:
    matchLabels:
      rack: rack0
  bgpInstances:
    - name: "instance-65001"
      localASN: 65001
      peers:
        - name: "tor1"
          peerASN: 65000
          peerAddress: "192.0.2.1"
          peerConfigRef:
            name: "cilium-peer"
---
apiVersion: cilium.io/v2
kind: CiliumBGPPeerConfig
metadata:
  name: cilium-peer
spec:
  families:
    - afi: ipv4
      safi: unicast
      advertisements:
        matchLabels:
          advertise: "bgp"
---
apiVersion: cilium.io/v2
kind: CiliumBGPAdvertisement
metadata:
  name: lb-services
  labels:
    advertise: bgp
spec:
  advertisements:
    - advertisementType: "Service"
      service:
        addresses:
          - LoadBalancerIP
      selector:
        matchLabels:
          bgp: lb
```

Label each Service you want advertised so the `CiliumBGPAdvertisement` selects it:

```console
$ kubectl label service -n <namespace> <service> bgp=lb
```

By default, Cilium starts BGP sessions to its peers but does not listen for incoming ones, so the switch must accept the node addresses as neighbors. After you apply the resources, check the session state from every node. Each peer shows `established` when the session is up:

```console
$ cilium bgp peers
```

Show the routes each node advertises:

```console
$ cilium bgp routes advertised ipv4 unicast
```

## Operate Through Disconnection

Clusters at remote sites often lose their uplink, the network link from the site to outside networks. Losing the uplink is a different failure from losing the Kubernetes API server or a node. Existing local forwarding usually keeps working while the API server is unreachable, because the eBPF programs are already loaded. That is not a guarantee for new pods, new identities, route changes, agent restarts or certificate renewal.

Test each case on its own:

1. Keep two local workloads exchanging requests.
2. Cut only the external uplink, with a control you can reverse.
3. Record existing and new connections separately.
4. Test a pod restart and an agent restart in separate trials. Restore the baseline between them so each failure has one cause.
5. Record the longest outage you tested, what kept working, what failed, and how the cluster recovered.

Cluster Mesh connects several Cilium clusters so that pods in one can reach Services in another. It does not make a remote Service local when the link between clusters is down. Decide which Services need local endpoints during an outage, and where DNS resolves while the link is down.

## Upgrade and Recover

A Cilium upgrade replaces the agent on every node, so prepare it like any network change. Three rules from the upgrade guide apply to every upgrade:

- Upgrade to the latest patch release of your current minor version first.
- Move one minor version at a time, for example 1.19 to 1.20, never 1.18 to 1.20. Rollback is tested only between consecutive minor versions.
- Read the upgrade notes for the version you move to. Traffic through the Envoy proxy (L7 policy, Ingress and Gateway API) is interrupted during the upgrade, and those clients must reconnect.

Before upgrading, save the current Helm values, rendered manifests, image digests and a passing connectivity test. Save the values that are in the cluster now:

```console
$ helm get values cilium --namespace=kube-system -o yaml > old-values.yaml
```

Compare `old-values.yaml` with your `values.yaml` in version control, and check both for values the new version renames or removes. In your `values.yaml`, set `upgradeCompatibility` to the first Cilium minor version this cluster ran, for example `"1.19"`. It keeps the upgrade from changing settings the running datapath depends on.

Run the pre-flight check. It pulls the new images onto every node before the upgrade, so agents do not wait on image downloads, and it validates existing policies. When Cilium replaces kube-proxy, also pass `--set k8sServiceHost=<api-server-address>` and `--set k8sServicePort=<api-server-port>`:

```console
$ helm install cilium-preflight cilium/cilium --version <new-version> \
    --namespace kube-system \
    --set preflight.enabled=true \
    --set agent=false \
    --set operator.enabled=false
```

Compare the ready counts. The `cilium-pre-flight-check` DaemonSet must show the same `READY` number as the `cilium` DaemonSet:

```console
$ kubectl get daemonset -n kube-system | sed -n '1p;/cilium/p'
```

Watch the pre-flight Deployment until it shows `READY 1/1`. If it stays at `0/1`, a policy fails validation; read the CNP (CiliumNetworkPolicy) validation section of the upgrade guide before you continue. Press Ctrl+C to stop watching:

```console
$ kubectl get deployment -n kube-system cilium-pre-flight-check -w
```

Remove the pre-flight release:

```console
$ helm delete cilium-preflight --namespace=kube-system
```

Upgrade with your values file. Do not use `--reuse-values` across minor versions, because it ignores values the new chart adds:

```console
$ helm upgrade cilium cilium/cilium --version <new-version> --namespace kube-system -f values.yaml
```

Wait for every component, then run your connectivity and policy tests again:

```console
$ cilium status --wait
```

If the upgrade fails, roll back. List the release history to find the revision before the upgrade:

```console
$ helm history cilium --namespace=kube-system
```

Roll back to that revision:

```console
$ helm rollback cilium <revision> --namespace=kube-system
```

A rollback does not undo every change. If you already used a feature of the new minor version, by creating new resources or by turning it on in the configuration, read the version-specific notes in the upgrade guide before you roll back.

When something fails outside an upgrade, find which layer failed before you act:

- When a node fails, separate scheduling health from network health.
- When an agent fails, collect `cilium sysdump` before you restart it.
- When a route fails, check the underlay (the physical network between nodes) rather than reinstalling Cilium.
- Replace a broken node rather than deleting eBPF maps (the kernel tables Cilium keeps state in) by hand.

## Failure Modes and Fixes

Each entry below starts from what you see. If you do not know where traffic stops, run [Watch Verdicts With Hubble](#watch-verdicts-with-hubble) first; the verdict and drop reason usually point to one of these entries.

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

Symptom: you applied a deny and the request still succeeds. Likely causes: another policy allows the traffic, the selector does not match the pod's labels, you reused an existing connection, or the enforcement mode is `never`. List the namespaced policies:

```console
$ kubectl get networkpolicy,ciliumnetworkpolicy -n <namespace>
```

Cluster-wide policies can select the same pods, so list those too and read the selectors of any that might match the endpoint. The effective policy is the sum of both scopes:

```console
$ kubectl get ciliumclusterwidenetworkpolicies
```

Check the endpoint's enforcement state on its node:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg endpoint list
```

Check the enforcement mode in the `enable-policy` key of `cilium config view`. Fix the selector or the conflicting allow, and retest with a new connection.

### Everything Breaks After the First Egress Policy

Symptom: after adding a policy with an egress section, every request by name fails. Cause: the policy put the pod into default deny for egress, which also blocks DNS. Confirm with Hubble:

```console
$ hubble observe --namespace <namespace> --port 53 --verdict DROPPED
```

Add an egress allow for UDP and TCP 53 to the `kube-dns` pods, as the `allow-dns` policy in the [Kubernetes Security Field Manual](/docs/kubernetes_security/#networkpolicy) shows.

### Requests Return 403 Forbidden After an L7 Policy

Symptom: requests that worked before now get HTTP `403 Forbidden`, not a timeout. Likely cause: an L7 rule in a CiliumNetworkPolicy allows only some methods or paths, and this request is not one of them. The application itself can also return 403, so confirm the verdict before you change policy. Show the L7 flows with their method, path and verdict; a Cilium denial appears as a denied or dropped L7 flow for that request:

```console
$ hubble observe --namespace <namespace> --type l7
```

Add the method and path to the policy's `http` rules, or send the request the policy already allows. If the pod is in an Istio mesh, move the L7 rule to Istio; see [Running Cilium Beside Istio](#running-cilium-beside-istio).

### Same-Node Traffic Works, Cross-Node Fails

Symptom: two pods on one node talk; the same pods on different nodes time out. Likely causes: the tunnel port (UDP 8472 for VXLAN, UDP 6081 for Geneve) is blocked between nodes, native routing lacks routes for the pod ranges, or the MTU is too large for the path between nodes. Check node-to-node health from an agent:

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-health status
```

Open the tunnel port between nodes, add the missing routes, or correct the MTU.

### Large Transfers Stall

Symptom: small requests succeed, large downloads hang. Cause: the path MTU is smaller than the packets Cilium sends, and the ICMP messages that would report it are blocked. Test packet sizes between the two nodes:

```console
$ ping -M do -s <size> -c 3 <other-node-ip>
```

Allow ICMP "fragmentation needed" messages through the firewall, or set the Helm value `MTU` to the smallest link MTU on the path. [Test Packet Size Between Nodes](#test-packet-size-between-nodes) explains how to read the result.

### Hubble Shows No Flows

Symptom: `hubble observe` returns nothing while traffic is flowing. Likely causes: the port-forward stopped, Relay cannot reach TCP 4244 on some nodes, or Hubble is disabled. Check Relay's view of the nodes:

```console
$ hubble status
```

Restart the port-forward, open TCP 4244 between nodes, or enable Hubble.

### LoadBalancer Service Stays Pending

Symptom: a Service of type `LoadBalancer` shows `<pending>` in its `EXTERNAL-IP` column. Likely causes: no `CiliumLoadBalancerIPPool` exists, the pool's `serviceSelector` does not match the Service, or the pool has no free addresses. List the pools and their free addresses:

```console
$ kubectl get ippools
```

Create a pool, fix its selector, or add a block of addresses. If the Service has an address but nothing outside the cluster reaches it, check that the BGP sessions show `established` with `cilium bgp peers` and that the Service carries the label the `CiliumBGPAdvertisement` selects.

### Probes Fail Once Istio Ambient Is Installed

Symptom: pods in an ambient namespace fail readiness probes after you add a default-deny policy. Cause: Cilium drops the probes from `169.254.7.127`. Apply the `allow-ambient-hostprobes` policy in [Running Cilium Beside Istio](#running-cilium-beside-istio).

## Choosing Cilium

Cilium suits teams that can operate Linux networking and keep node kernels current. For a small cluster that needs only pod networking and basic NetworkPolicy, a simpler CNI can be easier to run. Turn on L7 policy, Cluster Mesh, BGP and service mesh features one at a time, and only when a requirement and a named owner justify each one.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `cilium install --version 1.20.5` | Install with the cilium CLI |
| `helm install cilium cilium/cilium --version 1.20.5 --namespace kube-system --create-namespace -f values.yaml` | Install with the official Helm chart |
| `cilium status --wait` | Wait for every Cilium component to be ready |
| `cilium connectivity test` | Run the built-in end-to-end tests (lab only) |
| `cilium config view` | Cluster-wide configuration, including `enable-policy` |
| `cilium hubble enable` | Enable Hubble Relay (restarts agents) |
| `cilium hubble port-forward` | Serve Relay at `127.0.0.1:4245` |
| `hubble status` | Relay health and connected nodes |
| `hubble observe --namespace <namespace> --verdict DROPPED --since 3m` | Recent drops in a namespace |
| `hubble observe --pod <namespace>/<pod> --follow` | Live flows for one pod |
| `hubble observe --namespace <namespace> --type l7` | HTTP requests and L7 verdicts |
| `hubble observe --namespace <namespace> --port 53 --verdict DROPPED` | Dropped DNS traffic |
| `kubectl get networkpolicy,ciliumnetworkpolicy -n <namespace>` | Every policy in a namespace |
| `kubectl -n kube-system get pods -l k8s-app=cilium -o wide` | Agent pod per node |
| `kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg status --verbose` | One agent's detailed state |
| `kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg endpoint list` | Endpoints, identities, enforcement |
| `kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg monitor --type drop` | Live datapath drops |
| `kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-health status` | Node-to-node health |
| `cilium bgp peers` | BGP session state from every node |
| `cilium bgp routes advertised ipv4 unicast` | Routes each node advertises |
| `kubectl get ippools` | Load Balancer IPAM pools and free addresses |
| `cilium sysdump` | Support archive from every node |
| `helm upgrade cilium cilium/cilium --version <new-version> --namespace kube-system -f values.yaml` | Upgrade, after the pre-flight check |
| `helm rollback cilium <revision> --namespace=kube-system` | Roll back to an earlier revision |

| Question | Evidence |
| --- | --- |
| Are agents healthy? | `cilium status` and the affected agent's log |
| Does a selector match? | Pod labels and every policy that selects the pod |
| Does the Service have backends? | EndpointSlices and pod readiness |
| Where is traffic dropped? | Hubble verdicts and drop reasons |
| Is it only cross-node? | Paired same-node and cross-node tests |
| Is it L4 or L7? | Hubble's verdict for the request: a dropped L3 or L4 flow, or a denied L7 flow; a timeout or a 403 alone does not say which |
| Is it DNS? | The normal request fails and the same URL with `curl --resolve <name>:<port>:<cluster-ip>` works |

| Helm Value | Default | Meaning |
| --- | --- | --- |
| `kubeProxyReplacement` | `"false"` | Whether Cilium replaces kube-proxy |
| `policyEnforcementMode` | `default` | `default`, `always` or `never` |
| `hubble.enabled` | `true` | Run Hubble in each agent |
| `hubble.relay.enabled` | `false` | Deploy Hubble Relay |
| `hubble.tls.auto.method` | `helm` | How Hubble TLS certificates are generated |
| `cni.exclusive` | `true` | Remove other CNI configurations; set `false` beside Istio |
| `socketLB.hostNamespaceOnly` | `false` | Set `true` beside Istio when replacing kube-proxy |
| `bgpControlPlane.enabled` | `false` | Run the BGP control plane |
| `MTU` | `0` (auto-detect) | Override the MTU Cilium uses for its interfaces |
| `upgradeCompatibility` | unset | First minor version the cluster ran; set before an upgrade |

## Sources

- [Cilium releases](https://github.com/cilium/cilium/releases), [cilium CLI releases](https://github.com/cilium/cilium-cli/releases) and [Hubble CLI releases](https://github.com/cilium/hubble/releases): versions and release dates.
- [Cilium quick installation](https://docs.cilium.io/en/stable/gettingstarted/k8s-install-default/): CLI download and checksum, `cilium install`, `cilium status --wait` and the connectivity test.
- [`cilium/cilium` Helm chart](https://artifacthub.io/packages/helm/cilium/cilium): the official chart the CLI renders, and the values it exposes directly.
- [Helm reference](https://docs.cilium.io/en/stable/helm-reference/): defaults for `kubeProxyReplacement`, `policyEnforcementMode`, `hubble.*`, `cni.exclusive`, `bgpControlPlane.enabled`, `MTU` and `upgradeCompatibility`.
- [System requirements](https://docs.cilium.io/en/stable/operations/system_requirements/): kernel version, architectures and firewall ports.
- [Policy enforcement modes](https://docs.cilium.io/en/stable/security/policy/intro/): `default`, `always`, `never`, `enable-policy` and `enableDefaultDeny`.
- [Deny policies](https://docs.cilium.io/en/stable/security/policy/deny/): `ingressDeny` and `egressDeny` precedence.
- [Hubble setup](https://docs.cilium.io/en/stable/observability/hubble/setup/): Hubble CLI install, `cilium hubble enable`, Relay, the port-forward and `hubble observe`.
- [Troubleshooting](https://docs.cilium.io/en/stable/operations/troubleshooting/): `cilium-dbg` commands, `cilium-health` and `cilium sysdump`.
- [Integration with Istio](https://docs.cilium.io/en/stable/network/servicemesh/istio/): `cni.exclusive`, `socketLB.hostNamespaceOnly` and L7 policy limits under mTLS.
- [Istio ambient platform prerequisites](https://istio.io/latest/docs/ambient/install/platform-prerequisites/): Cilium settings and the health probe policy.
- [BGP control plane](https://docs.cilium.io/en/stable/network/bgp-control-plane/bgp-control-plane/) and [BGP configuration](https://docs.cilium.io/en/stable/network/bgp-control-plane/bgp-control-plane-configuration/): `bgpControlPlane.enabled`, the BGP resources and `cilium bgp peers`.
- [Load Balancer IPAM](https://docs.cilium.io/en/stable/network/lb-ipam/): `CiliumLoadBalancerIPPool` and `kubectl get ippools`.
- [Transparent encryption](https://docs.cilium.io/en/stable/security/network/encryption/): IPsec, WireGuard and ztunnel options and their status.
- [Kubernetes NetworkPolicy](https://kubernetes.io/docs/concepts/services-networking/network-policies/): NetworkPolicy semantics.
- [Upgrade guide](https://docs.cilium.io/en/stable/operations/upgrade/): pre-flight check, `upgradeCompatibility`, rollback, and the 1.20 notes on mutual authentication.
