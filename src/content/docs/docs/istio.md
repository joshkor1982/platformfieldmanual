---
title: "Istio Field Manual"
description: "Install Istio in sidecar or ambient mode, onboard workloads, prove mTLS, route and authorize traffic, upgrade by revision, and debug the proxies."
sidebar:
  label: "Istio"
  order: 5
---

Download the [Istio PDF](/field-manuals/istio.pdf) for offline use, the [EPUB](/field-manuals/epub/istio.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#istio-field-manual).

## About This Manual

This manual covers running an Istio service mesh from a shell: installing it, adding workloads in sidecar or ambient mode, proving mutual TLS, routing and authorizing traffic, upgrading the control plane, and reading proxy state when requests fail. It leaves out multicluster topologies, VM workloads and Envoy filter authoring. Read the [Kubernetes Field Manual](/docs/kubernetes/) first, and the [mTLS and X.509 Field Manual](/docs/mtls_x509/) for the certificate ideas underneath the mesh. You need a Kubernetes cluster you administer and the `istioctl` client.

It was written against **Istio 1.32** (1.32.1, released 2026-12-02), with `istioctl` 1.32. On that date Istio supports the 1.30, 1.31 and 1.32 lines; 1.32 is supported on Kubernetes 1.33 through 1.37, and 1.30 is expected to reach end of life on 2026-12-16. Every command, field and label was checked against the official Istio documentation, most recently on 2026-12-12. Sample output appears only where it is deterministic. Commands that apply to one mode only are marked; the rest work in both. Placeholders: `<pod>` is a pod name, `<ns>` a namespace, and `<revision>` a control plane revision label such as `1-32-1`.

## What It Is

A service mesh moves the networking concerns every service shares (encryption, identity, retries, timeouts, routing and access control) out of application code and into proxies the platform runs. Istio is a service mesh for Kubernetes. Without it, a team that wants encrypted, authenticated calls between twenty services changes twenty code bases; with it, a label on a namespace gives every call mutual TLS and a policy decides which caller may reach which service.

Istio has a control plane and a data plane:

| Part | What It Does |
| --- | --- |
| istiod | The control plane. It reads Istio and Kubernetes resources, turns them into proxy configuration, and acts as the certificate authority that issues each workload's identity certificate. |
| Envoy | The proxy that carries traffic. Istio configures it over the xDS API (Envoy's discovery protocol). |
| Sidecar mode | Istio injects an Envoy container (`istio-proxy`) into every pod. Each pod's proxy handles its L4 and L7 traffic. |
| Ambient mode | No proxy inside the pod. A per-node proxy called ztunnel (zero-trust tunnel) handles L4 traffic and mTLS; an optional Envoy-based waypoint proxy handles L7 for a namespace or service. Ambient mode has been generally available since Istio 1.24. |
| HBONE | HTTP-Based Overlay Network Environment: the mTLS tunnel, on port 15008, that ambient proxies use to carry traffic between nodes. |

Every workload's identity is a SPIFFE ID derived from its Kubernetes service account, for example `spiffe://cluster.local/ns/shop/sa/frontend`. Policies name callers by that identity, written without the scheme as `cluster.local/ns/shop/sa/frontend`. The [SPIRE Field Manual](/docs/spire/) covers SPIFFE and using SPIRE as Istio's identity source.

Istio does not replace your CNI plugin or Kubernetes NetworkPolicy. NetworkPolicy, enforced by the CNI, filters by address and port before traffic reaches a proxy; Istio authorizes by cryptographic identity and, with a sidecar or waypoint, by HTTP method and path. Clusters often run both. If your CNI is Cilium, which can also enforce some L7 rules and encrypt traffic, read [Running Cilium Beside Istio](/docs/cilium/#running-cilium-beside-istio) in the Cilium Field Manual for the settings the combination needs and for which layer should own L7 policy.

Choose a mode per namespace. Sidecar mode is the longest-established and gives every pod a full L7 proxy, at the cost of a proxy per pod and a restart to add or upgrade it. Ambient mode adds workloads without restarts and costs less per pod, and you add waypoints only where you need L7 features.

## Deploy Istio

Istio's control plane runs only inside a Kubernetes cluster: istiod needs the Kubernetes API to read mesh configuration and issue certificates, and has no standalone mode, so Docker Compose does not apply. Istio also ships no plain YAML manifests for you to hand-apply; the control plane installs either through its own `istioctl` installer or through its official Helm charts, both covered below, so there is no separate "On Kubernetes With Manifests" path.

Whichever method you choose, download `istioctl` first. The rest of this manual uses it to inspect and manage the mesh, independent of how istiod itself got installed. This script fetches and unpacks a pinned release into the current directory:

```console
$ curl -L https://istio.io/downloadIstio | ISTIO_VERSION=1.32.1 sh -
```

Add the client to your path from inside the unpacked directory:

```console
$ export PATH=$PWD/bin:$PATH
```

Run the preflight checks before touching the cluster:

```console
$ istioctl x precheck
```

`x` is the short form of `experimental`; precheck and describe still live under it.

### On Kubernetes With Helm

Choose Helm when the cluster already manages every other application through Helm releases and istiod's upgrades and rollbacks should go through the same pipeline. The project publishes the official charts (`base`, `istiod`, `cni`, `ztunnel`, `gateway`) at its [chart source on GitHub](https://github.com/istio/istio/tree/1.32.1/manifests/charts), installed the way the [Istio Helm installation guide](https://istio.io/latest/docs/setup/install/helm/) describes; each chart's version tracks the Istio release version exactly, so chart version 1.32.1 installs Istio 1.32.1.

Add the chart repository:

```console
$ helm repo add istio https://blob.istio.io/istio-release/charts
```

Refresh the index:

```console
$ helm repo update
```

Install the base chart first. It creates the `istio-system` namespace and the cluster-wide CRDs and roles every other chart depends on:

```console
$ helm install istio-base istio/base -n istio-system --create-namespace --version 1.32.1
```

Save this as `istiod-values.yaml`. These are two settings readers change first: where access logs go, and how much CPU and memory istiod's control plane pod may request:

```yaml
meshConfig:
  # Send every proxy's access log to stdout; empty (no logging) by default.
  accessLogFile: /dev/stdout
global:
  proxy:
    resources:
      requests:
        cpu: 500m
        memory: 2048Mi
```

Install istiod, pinned to the same version as the base chart:

```console
$ helm install istiod istio/istiod -n istio-system --version 1.32.1 -f istiod-values.yaml --wait
```

Replicating the `default` profile also means an ingress gateway. Create its namespace first; a gateway namespace must not carry a sidecar-injection label:

```console
$ kubectl create namespace istio-ingress
```

Install the gateway chart into it:

```console
$ helm install istio-ingress istio/gateway -n istio-ingress --version 1.32.1 --wait
```

Confirm the control plane pods run:

```console
$ kubectl get pods -n istio-system
```

Confirm the gateway pod runs in its own namespace:

```console
$ kubectl get pods -n istio-ingress
```

List the releases Helm now manages:

```console
$ helm list -n istio-system
```

### With istioctl's Installer

Choose `istioctl install` for a lab, or when one command installing a known-good combination of components matters more than routing every change through Helm. [Upgrade With a Canary Revision](#upgrade-with-a-canary-revision) covers moving between versions with this method.

Install the default profile for sidecar mode:

```console
$ istioctl install --set profile=default -y
```

Or install the ambient profile instead:

```console
$ istioctl install --set profile=ambient -y
```

| Profile | Installs |
| --- | --- |
| `default` | istiod and an ingress gateway. The production starting point for sidecar mode. |
| `ambient` | istiod, the Istio CNI node agent and ztunnel. No gateway. |
| `demo` | istiod, ingress and egress gateways, with high tracing and access logging. Not for performance tests. |
| `minimal` | istiod only. |
| `remote` | Nothing locally; for a cluster that uses a control plane in another cluster. |
| `empty` | Nothing. A base for a custom component list. |
| `preview` | The default profile plus experimental features. |

Check that the control plane pods run:

```console
$ kubectl get pods -n istio-system
```

### Verify Either Way

These checks apply whichever method installed istiod.

Print client, control plane and data plane versions:

```console
$ istioctl version
```

Ambient mode adds two DaemonSets, `istio-cni-node` and `ztunnel`. Confirm both have a ready pod on every node:

```console
$ kubectl get daemonset -n istio-system
```

Lint the live configuration across every namespace:

```console
$ istioctl analyze -A
```

Both methods install the `default` profile's self-signed root CA, which suits a lab. A mesh bound for production usually plugs in an external certificate authority instead of istiod's own; [the mTLS and X.509 Field Manual](/docs/mtls_x509/) covers that migration, and [the Secrets manual](/docs/secrets/) covers keeping the values files above out of git when they carry real resource limits or registry credentials.

## Add Workloads to the Mesh

The mesh does nothing for a workload until you enroll it. Sidecar and ambient modes enroll differently; label a namespace for one mode, never both. When both are present on a pod or namespace, sidecar mode takes precedence.

### Sidecar Mode

Enable automatic injection for a namespace:

```console
$ kubectl label namespace <ns> istio-injection=enabled
```

Or bind the namespace to a specific control plane revision or tag instead:

```console
$ kubectl label namespace <ns> istio.io/rev=<revision>
```

If a namespace carries both labels, `istio-injection` wins; keep only one.

Injection happens when a pod is created, so restart existing workloads:

```console
$ kubectl rollout restart deployment -n <ns>
```

Show which namespaces carry which labels:

```console
$ kubectl get namespace -L istio-injection,istio.io/rev
```

Confirm a pod got its proxy. Since Istio 1.27, Istio injects `istio-proxy` as a Kubernetes native sidecar (an init container that keeps running) on eligible pods, so list both container lists:

```console
$ kubectl get pod <pod> -n <ns> -o jsonpath='{.spec.initContainers[*].name}{" | "}{.spec.containers[*].name}'
```

An injected pod also shows `2/2` in the `READY` column of `kubectl get pods` where an uninjected one shows `1/1`.

### Ambient Mode

Add a namespace to the ambient mesh. No restart is needed and no container is added to the pods:

```console
$ kubectl label namespace <ns> istio.io/dataplane-mode=ambient
```

Opt one pod out:

```console
$ kubectl label pod <pod> -n <ns> istio.io/dataplane-mode=none
```

Confirm ztunnel captured the workloads. The `PROTOCOL` column shows `HBONE` for captured workloads and `TCP` for the rest:

```console
$ istioctl ztunnel-config workloads
```

## Inspect the Mesh

When a request fails, the question is almost always "what configuration does this proxy actually hold". These commands read it. `proxy-config` reads Envoy proxies (sidecars, gateways and waypoints); `ztunnel-config` reads ztunnel.

Show every Envoy proxy, its sync status with istiod, and its version:

```console
$ istioctl proxy-status
```

A proxy marked `STALE` has not accepted the latest configuration; start debugging at istiod.

Dump one proxy's full Envoy configuration:

```console
$ istioctl proxy-config all <pod>.<ns>
```

Show the upstream clusters (Envoy's name for a destination service and its settings) a proxy knows:

```console
$ istioctl proxy-config cluster <pod>.<ns>
```

Show its listeners, filtered to one port:

```console
$ istioctl proxy-config listener <pod>.<ns> --port 8080
```

Show its route tables:

```console
$ istioctl proxy-config route <pod>.<ns>
```

Show the endpoints behind one cluster. Cluster names take the form `outbound|<port>|<subset>|<host>`:

```console
$ istioctl proxy-config endpoint <pod>.<ns> --cluster "outbound|80||app.prod.svc.cluster.local"
```

Show the certificates the proxy holds:

```console
$ istioctl proxy-config secret <pod>.<ns>
```

Raise a proxy's log level while you debug:

```console
$ istioctl proxy-config log <pod>.<ns> --level debug
```

Summarize what affects one pod (Services, routing rules, policies, injection state):

```console
$ istioctl x describe pod <pod>.<ns>
```

Ambient only: show the services ztunnel routes to:

```console
$ istioctl ztunnel-config services
```

Ambient only: show the authorization policies ztunnel enforces:

```console
$ istioctl ztunnel-config policies
```

Collect a support archive (cluster state, proxy configuration, istiod logs) when you open an issue:

```console
$ istioctl bug-report
```

## Prove Mutual TLS

Mutual TLS is the mesh's core promise: both ends of each connection present a certificate issued by istiod, so traffic is encrypted and the caller's identity is known. Istio meshes start in `PERMISSIVE` mode, which accepts both mTLS and plaintext so you can onboard workloads gradually. A PeerAuthentication resource changes that. This one requires mTLS for the whole mesh because it sits in the root namespace:

```yaml
apiVersion: security.istio.io/v1
kind: PeerAuthentication
metadata:
  name: default
  namespace: istio-system
spec:
  mtls:
    mode: STRICT
```

Scope it to one namespace by changing `metadata.namespace`. Modes: `STRICT` rejects plaintext, `PERMISSIVE` accepts both, and `DISABLE` turns mTLS off.

List every PeerAuthentication in force:

```console
$ kubectl get peerauthentication -A
```

Sidecar mode: confirm a pod holds a valid workload certificate. Expect a `default` row (the workload certificate) and a `ROOTCA` row (the trust root), both with `VALID CERT` set to `true`:

```console
$ istioctl proxy-config secret <pod>.<ns>
```

Ambient mode: confirm the workload's traffic rides HBONE:

```console
$ istioctl ztunnel-config workloads
```

Ambient mode: inspect the certificates ztunnel holds for its node's workloads:

```console
$ istioctl ztunnel-config certificates
```

To prove mTLS on a real connection, query Prometheus for `istio_tcp_connections_opened_total` and check that its `connection_security_policy` label is `mutual_tls`. In ambient mode, ztunnel's log also records `src.identity` and `dst.identity` for every connection.

:::note
HBONE capture alone does not reject plaintext from outside the mesh. Only a `STRICT` PeerAuthentication does that, in both modes.
:::

## Route Traffic

Routing rules let you send a share of traffic to a new version, retry failed calls and set timeouts without changing the application. Two resources work together: a VirtualService says where requests go, and a DestinationRule defines the named subsets and connection settings for a destination.

A VirtualService that sends `/api` to version 2 with a timeout and retries:

```yaml
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: app
  namespace: prod
spec:
  hosts:
    - app.prod.svc.cluster.local
  http:
    - match:
        - uri:
            prefix: /api
      route:
        - destination:
            host: app.prod.svc.cluster.local
            subset: v2
      timeout: 10s
      retries:
        attempts: 3
        perTryTimeout: 2s
        retryOn: 5xx,reset,connect-failure
```

The DestinationRule that defines the subsets the VirtualService names:

```yaml
apiVersion: networking.istio.io/v1
kind: DestinationRule
metadata:
  name: app
  namespace: prod
spec:
  host: app.prod.svc.cluster.local
  subsets:
    - name: v1
      labels:
        version: v1
    - name: v2
      labels:
        version: v2
```

A subset whose labels match no pods produces a cluster with no endpoints, and callers get 503 responses. Keep subsets and pod labels in step. In ambient mode, L7 routing such as retries and path matches needs a waypoint, because ztunnel handles only L4.

### Ingress With the Kubernetes Gateway API

Istio supports the Kubernetes Gateway API beside its own API and intends to make it the default for traffic management; ambient waypoints already require it. Kubernetes does not install its CRDs (custom resource definitions); install the version the Istio ambient documentation names:

```console
$ kubectl apply --server-side -f https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.7.0/experimental-install.yaml
```

A Gateway with `gatewayClassName: istio` makes Istio deploy and configure a gateway proxy for it:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: public-gw
  namespace: prod
spec:
  gatewayClassName: istio
  listeners:
    - name: https
      port: 443
      protocol: HTTPS
      hostname: app.example.com
      tls:
        certificateRefs:
          - name: public-cert
```

An HTTPRoute attaches routes to that Gateway:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: app
  namespace: prod
spec:
  parentRefs:
    - name: public-gw
  hostnames:
    - app.example.com
  rules:
    - backendRefs:
        - name: app
          port: 8080
```

`public-cert` is a Kubernetes TLS Secret in the Gateway's namespace; the [cert-manager Field Manual](/docs/cert_manager/) covers issuing and renewing it.

### Ingress With the Istio Gateway Resource

Clusters built before the Gateway API matured use Istio's own Gateway resource with the ingress gateway that the `default` profile installs. You will meet it in existing configuration:

```yaml
apiVersion: networking.istio.io/v1
kind: Gateway
metadata:
  name: public-gw
  namespace: prod
spec:
  selector:
    istio: ingressgateway
  servers:
    - port:
        number: 443
        name: https
        protocol: HTTPS
      tls:
        mode: SIMPLE
        credentialName: public-cert
      hosts:
        - app.example.com
```

Attach a VirtualService to it by adding these fields to the VirtualService spec:

```yaml
spec:
  hosts:
    - app.example.com
  gateways:
    - public-gw
```

Confirm the route reached the gateway's proxy:

```console
$ istioctl proxy-config route <gateway-pod>.<ns>
```

## Authorize Requests

mTLS tells a workload who is calling; an AuthorizationPolicy decides whether the caller may proceed. Start from default deny and open specific paths. An AuthorizationPolicy with an empty spec allows nothing in its namespace:

```yaml
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: allow-nothing
  namespace: prod
spec: {}
```

:::caution
Applying `allow-nothing` blocks every request to every workload in the namespace until allow policies exist. Stage the allow policies first, in a lab.
:::

Allow one caller, one method and one path prefix:

```yaml
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: allow-frontend
  namespace: prod
spec:
  selector:
    matchLabels:
      app: app
  action: ALLOW
  rules:
    - from:
        - source:
            principals:
              - cluster.local/ns/prod/sa/frontend
      to:
        - operation:
            methods: ["GET"]
            paths: ["/api/*"]
```

The principal is the caller's SPIFFE identity without the `spiffe://` prefix. It exists only when the connection uses mTLS.

Where the policy runs depends on the mode:

- **Sidecar mode:** the destination pod's sidecar enforces every rule.
- **Ambient mode without a waypoint:** ztunnel enforces only L4 attributes (principals, namespaces, IP blocks, ports). It cannot read `methods` or `paths`. An ALLOW rule containing them is skipped, so the policy matches nothing and traffic is denied (fails closed). A DENY rule containing only L7 attributes is skipped too, so traffic is **allowed** (fails open).
- **Ambient mode with a waypoint:** attach the policy to the waypoint with `targetRefs` instead of `selector`, and the waypoint enforces the L7 rules.

List the policies in force:

```console
$ kubectl get authorizationpolicy -A
```

## Add L7 in Ambient Mode With Waypoints

A waypoint is the Envoy proxy that gives ambient workloads L7 features: HTTP routing, retries, and L7 authorization. Without one, ambient mode gives you mTLS and L4 policy only. Waypoints are Gateway API resources, so the Gateway API CRDs from [Ingress With the Kubernetes Gateway API](#ingress-with-the-kubernetes-gateway-api) must be installed.

Confirm the Gateway API CRDs exist:

```console
$ kubectl get crd gateways.gateway.networking.k8s.io
```

Deploy a waypoint for a namespace and enroll the namespace in it in one step:

```console
$ istioctl waypoint apply -n <ns> --enroll-namespace --wait
```

Or deploy a named waypoint for chosen services:

```console
$ istioctl waypoint apply -n <ns> --name app-waypoint
```

Point one service at that waypoint:

```console
$ kubectl label service app -n <ns> istio.io/use-waypoint=app-waypoint
```

A waypoint handles traffic addressed to services by default. `--for` changes that to `workload` (traffic addressed to pod IPs), `all`, or `none`; the choice is stored in the `istio.io/waypoint-for` label on the Gateway. The `istio.io/use-waypoint` label works on a namespace, a service or a pod, and the most specific one wins.

List waypoints everywhere:

```console
$ istioctl waypoint list -A
```

Check that a namespace's waypoints are programmed:

```console
$ istioctl waypoint status -n <ns>
```

:::caution
Deleting a waypoint removes L7 routing and L7 policy for everything enrolled in it. ALLOW rules with L7 attributes then fail closed, and DENY rules with only L7 attributes fail open.
:::

Delete every waypoint in a namespace:

```console
$ istioctl waypoint delete --all -n <ns>
```

## Observe the Mesh

Every proxy reports metrics, access logs and trace spans, so the mesh gives you traffic visibility without instrumenting the application. Istio ships sample addons (Prometheus, Grafana, Kiali, Jaeger) in `samples/addons/` of the release archive; each `istioctl dashboard` command needs its addon deployed. The [Observability Field Manual](/docs/observability/) covers running Prometheus and Grafana for real.

Open the Kiali mesh graph:

```console
$ istioctl dashboard kiali
```

Open Prometheus:

```console
$ istioctl dashboard prometheus
```

Open one proxy's Envoy admin page:

```console
$ istioctl dashboard envoy <pod>.<ns>
```

`grafana`, `jaeger` and `zipkin` work the same way.

Enable access logs for the whole mesh with the Telemetry API:

```yaml
apiVersion: telemetry.istio.io/v1
kind: Telemetry
metadata:
  name: mesh-default
  namespace: istio-system
spec:
  accessLogging:
    - providers:
        - name: envoy
```

Older installs set the mesh option at install time instead; you will see it in existing configuration:

```console
$ istioctl install --set meshConfig.accessLogFile=/dev/stdout
```

Read a sidecar's access log:

```console
$ kubectl logs <pod> -n <ns> -c istio-proxy
```

Ambient mode: read ztunnel's log, which records each L4 connection with source and destination identities:

```console
$ kubectl logs ds/ztunnel -n istio-system
```

Ambient mode: raise the log level of one ztunnel pod (find it with `kubectl get pods -n istio-system -l app=ztunnel -o wide`):

```console
$ istioctl ztunnel-config log <ztunnel-pod>.istio-system --level debug
```

## Lint Configuration Before It Ships

`istioctl analyze` catches most misconfigurations that end as 503 responses, such as a VirtualService pointing at a subset no DestinationRule defines. Run it before applying changes.

Analyze the current namespace against the live cluster:

```console
$ istioctl analyze
```

Analyze a local file in the context of the live cluster:

```console
$ istioctl analyze virtualservice.yaml
```

Analyze files only, without cluster access:

```console
$ istioctl analyze --use-kube=false virtualservice.yaml
```

List the analyzers that run:

```console
$ istioctl analyze -L
```

Findings carry codes such as `IST0101` (referenced resource not found). Fix errors before warnings.

## Upgrade With a Canary Revision

An in-place upgrade replaces istiod for every workload at once and must step through each minor version. A revision-based (canary) upgrade runs the new control plane beside the old one, moves namespaces one at a time, and can jump two minor versions, for example 1.30 to 1.32. This procedure applies to sidecar mode; in ambient mode, upgrading ztunnel in place briefly disrupts all ambient traffic on each node, so follow the ambient upgrade guide and drain nodes if long-lived connections matter.

Run the new `istioctl`'s preflight checks:

```console
$ istioctl x precheck
```

Install the new control plane beside the old one under a revision name. Revision names cannot contain dots; write 1.32.1 as `1-32-1`:

```console
$ istioctl install --revision=<revision> --set profile=minimal -y
```

Confirm both istiods run:

```console
$ kubectl get pods -n istio-system -l app=istiod
```

Revision tags save you from relabeling namespaces at every upgrade. A tag is a stable name that points at a revision. Point a tag at the current revision:

```console
$ istioctl tag set prod-stable --revision <revision>
```

Label a namespace with the tag. Remove `istio-injection` in the same command, because it overrides `istio.io/rev`:

```console
$ kubectl label namespace <ns> istio-injection- istio.io/rev=prod-stable --overwrite
```

At the next upgrade, move the tag to the new revision:

```console
$ istioctl tag set prod-stable --revision <new-revision> --overwrite
```

Restart the namespace's workloads so their proxies come from the new revision:

```console
$ kubectl rollout restart deployment -n <ns>
```

Confirm which revision each proxy now uses:

```console
$ istioctl proxy-status
```

List tags and the revisions behind them:

```console
$ istioctl tag list
```

:::caution
Uninstalling the old control plane is the point of no return for that revision. Confirm with `istioctl proxy-status` that no proxy still uses it.
:::

Remove the old control plane:

```console
$ istioctl uninstall --revision <old-revision> -y
```

## When It Breaks

### Sidecar Not Injected

Symptom: the pod shows `1/1` and has no `istio-proxy` container. Check the namespace labels:

```console
$ kubectl get namespace <ns> -L istio-injection,istio.io/rev
```

Label the namespace, then restart the workload so its pods are recreated:

```console
$ kubectl rollout restart deployment -n <ns>
```

If both `istio-injection` and `istio.io/rev` are present, `istio-injection` wins; remove one. A pod label `sidecar.istio.io/inject=false` disables injection for that pod. Pods created before the label never get a proxy without a restart.

### 503 Between Services

Climb this ladder in order. First, is the client proxy synced?

```console
$ istioctl proxy-status
```

Second, does the configuration lint clean?

```console
$ istioctl analyze -A
```

Third, does the client's cluster have endpoints?

```console
$ istioctl proxy-config endpoint <client-pod>.<ns> --cluster "outbound|80||app.prod.svc.cluster.local"
```

No endpoints usually means a DestinationRule subset whose labels match no pods, or every pod failing readiness. Fourth, read the response flags in the client's access log: `UH` means no healthy upstream, `UF` an upstream connection failure (often an mTLS mismatch), and `NR` no route.

### Connections Reset After Enabling STRICT

Symptom: calls from pods outside the mesh start failing with connection resets the moment STRICT applies. Find the policy:

```console
$ kubectl get peerauthentication -A
```

Return to the migration mode while you onboard the remaining clients:

```console
$ kubectl patch peerauthentication default -n istio-system --type merge -p '{"spec":{"mtls":{"mode":"PERMISSIVE"}}}'
```

Then add the remaining clients to the mesh and apply STRICT again.

### VirtualService Not Taking Effect

Symptom: traffic ignores your new rule. Within one VirtualService the first matching HTTP rule wins, so a broad match above your rule shadows it. Several VirtualServices for the same host merge in no guaranteed order. In ambient mode, L7 rules also need a waypoint on the service. See what the proxy received:

```console
$ istioctl proxy-config route <pod>.<ns>
```

Then lint for conflicts and unreferenced hosts:

```console
$ istioctl analyze -A
```

Move specific matches above prefix matches, and keep one VirtualService per host.

### Ambient Pod Not Captured

Symptom: `istioctl ztunnel-config workloads` misses the pod or shows `TCP` instead of `HBONE`. Check the namespace label:

```console
$ kubectl get namespace <ns> -L istio.io/dataplane-mode
```

Check the node agents:

```console
$ kubectl get daemonset -n istio-system
```

Label the namespace `istio.io/dataplane-mode=ambient` if the label is missing, and remove `istio.io/dataplane-mode=none` from the pod. A pod that also has a sidecar is handled by sidecar mode. If the `istio-cni-node` pod on that node restarted recently, recreate the workload pod.

### L7 Policy Ignored or Everything Denied in Ambient Mode

Symptom: an AuthorizationPolicy with `methods` or `paths` either blocks every request or blocks nothing. Cause: no waypoint enforces it, so ztunnel skips the L7 rules (ALLOW fails closed, DENY fails open). Check for a waypoint:

```console
$ istioctl waypoint list -n <ns>
```

Deploy a waypoint, enroll the service, and attach the policy to it with `targetRefs`.

### Health Probes Fail on a Cilium Cluster

Symptom: ambient pods fail readiness probes after a default-deny network policy lands. Cause: Cilium drops kubelet probes that Istio rewrites to come from `169.254.7.127`. Apply the probe allow policy in [Running Cilium Beside Istio](/docs/cilium/#running-cilium-beside-istio).

### Certificate Rotation Trouble

Symptom: TLS errors mesh-wide or on one pod after a CA change. Read the certificate validity a proxy holds:

```console
$ istioctl proxy-config secret <pod>.<ns>
```

Compare a proxy's root CA with istiod's:

```console
$ istioctl proxy-config rootca-compare <pod>.<ns>
```

An expired workload certificate on one pod means its proxy lost contact with istiod; check `istioctl proxy-status` and the istiod logs, then recreate the pod. Mismatched roots after a CA migration mean some proxies never restarted onto the new trust bundle. The [mTLS and X.509 Field Manual](/docs/mtls_x509/) covers rotating a CA without an outage.

### Proxies Left on the Old Revision

Symptom: after an upgrade, some proxies still run the old version. List proxy versions:

```console
$ istioctl proxy-status
```

Find namespaces still labeled for the old revision:

```console
$ kubectl get namespace -L istio-injection,istio.io/rev
```

Relabel them to the new revision or tag, restart their deployments, and only then uninstall the old revision. A namespace with plain `istio-injection=enabled` follows the `default` tag or default revision; move it deliberately with `istioctl tag set default --revision <revision>`.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `istioctl x precheck` | Check a cluster before install or upgrade |
| `istioctl install --set profile=<profile> -y` | Install a profile |
| `helm install istio-base istio/base -n istio-system --create-namespace --version <v>` | Install the Helm base chart |
| `helm install istiod istio/istiod -n istio-system --version <v> -f <values> --wait` | Install istiod with Helm |
| `istioctl version` | Client, control plane and data plane versions |
| `istioctl analyze -A` | Lint every namespace |
| `istioctl proxy-status` | Sync state and version of every Envoy proxy |
| `istioctl proxy-config <cluster\|listener\|route\|endpoint\|secret> <pod>.<ns>` | Read one proxy's configuration |
| `istioctl proxy-config rootca-compare <pod>.<ns>` | Compare a proxy's root CA with istiod's |
| `istioctl x describe pod <pod>.<ns>` | Everything that affects one pod |
| `istioctl ztunnel-config <workloads\|services\|policies\|certificates>` | Read ztunnel state (ambient) |
| `istioctl waypoint apply -n <ns> --enroll-namespace --wait` | Add and enroll a namespace waypoint (ambient) |
| `istioctl waypoint list -A` | List waypoints |
| `istioctl tag set <tag> --revision <revision> --overwrite` | Point a revision tag |
| `istioctl uninstall --revision <revision> -y` | Remove one control plane revision |
| `istioctl bug-report` | Support archive |

| Label | Where | Meaning |
| --- | --- | --- |
| `istio-injection=enabled` | Namespace | Sidecar injection from the default revision |
| `istio.io/rev=<revision-or-tag>` | Namespace | Sidecar injection from a named revision or tag |
| `sidecar.istio.io/inject=false` | Pod | Skip injection for this pod |
| `istio.io/dataplane-mode=ambient` | Namespace or pod | Add to the ambient mesh |
| `istio.io/dataplane-mode=none` | Pod | Keep this pod out of ambient |
| `istio.io/use-waypoint=<name>` | Namespace, service or pod | Send traffic through a waypoint |

| Envoy Response Flag | Meaning |
| --- | --- |
| `UH` | No healthy upstream |
| `UF` | Upstream connection failure |
| `NR` | No route configured |

## Sources

- [Istio releases](https://github.com/istio/istio/releases) and [supported releases](https://istio.io/latest/docs/releases/supported-releases/): versions, dates, support windows and Kubernetes compatibility.
- [Istio 1.32 announcement](https://istio.io/latest/news/releases/1.32.x/announcing-1.32/) and [upgrade notes](https://istio.io/latest/news/releases/1.32.x/announcing-1.32/upgrade-notes/): changes in the current line.
- [Istio 1.27 upgrade notes](https://istio.io/latest/news/releases/1.27.x/announcing-1.27/upgrade-notes/): native sidecars on by default.
- [Istio 1.24 announcement](https://istio.io/latest/news/releases/1.24.x/announcing-1.24/): ambient mode general availability.
- [istioctl reference](https://istio.io/latest/docs/reference/commands/istioctl/): every `istioctl` command and flag.
- [Installation profiles](https://istio.io/latest/docs/setup/additional-setup/config-profiles/) and [download](https://istio.io/latest/docs/setup/additional-setup/download-istio-release/): profiles and the components each installs.
- [Install with Helm](https://istio.io/latest/docs/setup/install/helm/) and [chart source at tag 1.32.1](https://github.com/istio/istio/tree/1.32.1/manifests/charts): the official `base`, `istiod` and `gateway` charts, their values and the Helm install order.
- [Sidecar injection](https://istio.io/latest/docs/setup/additional-setup/sidecar-injection/): injection labels and their precedence.
- [Add workloads to ambient](https://istio.io/latest/docs/ambient/usage/add-workloads/), [verify mTLS in ambient](https://istio.io/latest/docs/ambient/usage/verify-mtls-enabled/), [waypoints](https://istio.io/latest/docs/ambient/usage/waypoint/) and [ztunnel L4 policy](https://istio.io/latest/docs/ambient/usage/l4-policy/): ambient labels, HBONE checks, waypoint flags and L7 fail-closed and fail-open behavior.
- [Canary upgrades](https://istio.io/latest/docs/setup/upgrade/canary/) and [ambient upgrade with Helm](https://istio.io/latest/docs/ambient/upgrade/helm/): revisions, tags and ztunnel upgrade disruption.
- [Access logs](https://istio.io/latest/docs/tasks/observability/logs/access-log/): Telemetry API and `meshConfig.accessLogFile`.
- [Ambient platform prerequisites](https://istio.io/latest/docs/ambient/install/platform-prerequisites/): Cilium settings and the probe address.
