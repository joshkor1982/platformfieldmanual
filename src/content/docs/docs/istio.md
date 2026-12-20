---
title: "Istio Field Manual"
description: "Install Istio in sidecar or ambient mode, onboard workloads, prove mTLS, route and authorize traffic, upgrade by revision, and debug the proxies."
sidebar:
  label: "Istio"
  order: 11
---

Download the [Istio PDF](/field-manuals/istio.pdf) for offline use, the [EPUB](/field-manuals/epub/istio.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#istio-field-manual).

## About This Manual

This manual covers running an Istio service mesh from a shell, in sidecar or ambient mode; it leaves out multicluster topologies, virtual machine workloads and Envoy filter authoring. You need a Kubernetes cluster you administer, the `istioctl` client and the [Kubernetes Field Manual](/docs/kubernetes/). To install, start at [Deploy Istio](#deploy-istio); when requests fail, go to [Failure Modes and Fixes](#failure-modes-and-fixes); before an upgrade, read [Upgrade With a Canary Revision](#upgrade-with-a-canary-revision).

It was written against **Istio 1.32** (1.32.1, released 2026-12-02), with `istioctl` 1.32. On that date Istio supports the 1.30, 1.31 and 1.32 lines; 1.32 is supported on Kubernetes 1.33 through 1.37, and 1.30 is expected to reach end of life on 2026-12-16. Commands, fields and labels match the official Istio documentation as checked on 2026-12-12. Commands that apply to one mode only are marked; the rest work in both. Placeholders: `<pod>` is a pod name, `<ns>` a namespace, and `<revision>` a control plane revision label such as `1-32-1`.

## Purpose and Scope

A service mesh moves the networking concerns every service shares (encryption, identity, retries, timeouts, routing and access control) out of application code and into proxies the platform runs. Istio is a service mesh for Kubernetes. Without it, a team that wants encrypted, authenticated calls between twenty services changes twenty code bases. With it, enrolled workloads get mutual TLS (mTLS: both ends of the connection prove their identity with a certificate) without application changes, and a policy decides which caller may reach which service. Enrolling a namespace starts encryption between enrolled workloads, but it does not reject plaintext; a `STRICT` authentication policy does that, as [Require and Prove Mutual TLS](#require-and-prove-mutual-tls) shows.

Two network terms appear throughout. L4 (layer 4, the transport layer) is about connections: addresses, ports and TCP. L7 (layer 7, the application layer) is about the content of requests: HTTP methods, paths and headers. A proxy that works at L4 can allow or block a connection. A proxy that works at L7 can also route or block one request by its path.

Istio has a control plane and a data plane:

| Part | What It Does |
| --- | --- |
| istiod | The control plane. It reads Istio and Kubernetes resources, turns them into proxy configuration, and acts as the certificate authority (CA) that issues each workload's identity certificate. |
| Envoy | The open source proxy that carries traffic. Istio configures it over the xDS API (Envoy's discovery protocol). The [Envoy Field Manual](/docs/envoy/) covers Envoy on its own. |
| Sidecar mode | Istio injects an Envoy container (`istio-proxy`) into every pod. Each pod's proxy handles its L4 and L7 traffic. |
| Ambient mode | No proxy inside the pod. A per-node proxy called ztunnel (zero-trust tunnel) handles L4 traffic and mTLS; an optional Envoy-based waypoint proxy handles L7 for a namespace or service. Ambient mode has been generally available since Istio 1.24. |
| HBONE | HTTP-Based Overlay Network Environment: the mTLS tunnel, on port 15008, that ambient proxies use to carry traffic between nodes. |

The figure shows both modes, with every proxy fetching its configuration and certificate from istiod.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/istio-light.svg" alt="An Istio mesh in three lanes: sidecar mode at the top, the control plane in the middle, and ambient mode at the bottom. In the control plane, istiod turns mesh resources into proxy configuration and acts as the certificate authority. Every proxy dials istiod on port 15012 to fetch its configuration over xDS and its workload certificate. In sidecar mode, pod A and pod B each carry an istio-proxy Envoy container, and pod A's proxy calls pod B's proxy over mTLS. In ambient mode, the pods carry no proxy. Pod A's traffic goes to the ztunnel on node 1, which carries it in an HBONE mTLS tunnel on port 15008 to the ztunnel on node 2, which hands it to pod B." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/istio-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Every proxy dials istiod on port 15012 for configuration and certificates. In sidecar mode the proxy rides inside each pod; in ambient mode the pods carry no proxy and a ztunnel on each node carries the call over HBONE.</figcaption>
</figure>

Every workload's identity is a SPIFFE ID (SPIFFE, the Secure Production Identity Framework for Everyone, is a standard format for workload identities) derived from its Kubernetes service account, for example `spiffe://cluster.local/ns/shop/sa/frontend`. Policies name callers by that identity, written without the scheme as `cluster.local/ns/shop/sa/frontend`. The [SPIRE Field Manual](/docs/spire/) covers SPIFFE and using SPIRE as Istio's identity source.

Istio does not replace your CNI plugin (Container Network Interface: the plugin that gives each pod its network) or Kubernetes NetworkPolicy. NetworkPolicy, enforced by the CNI, filters by address and port before traffic reaches a proxy. Istio authorizes by cryptographic identity and, with a sidecar or waypoint, by HTTP method and path. Clusters often run both. If your CNI is Cilium, which can also enforce some L7 rules and encrypt traffic, read [Running Cilium Beside Istio](/docs/cilium/#running-cilium-beside-istio) in the Cilium Field Manual for the settings the combination needs and for which layer should own L7 policy.

Choose a mode per namespace. Sidecar mode is the longest-established and gives every pod a full L7 proxy, at the cost of a proxy per pod and a restart to add or upgrade it. Ambient mode adds workloads without restarts and costs less per pod, and you add waypoints only where you need L7 features.

## Deploy Istio

Istio runs only inside a Kubernetes cluster. istiod needs the Kubernetes API to read mesh configuration and to issue certificates, so it has no standalone or Docker Compose mode. You install the control plane with Istio's official Helm charts or with the `istioctl` installer; both methods are below. Istio does not ship plain YAML manifests to apply by hand. If a GitOps tool needs plain manifests, render them from the charts with `helm template`.

Whichever method you choose, download `istioctl` first. The rest of this manual uses it to inspect and manage the mesh, whichever way istiod was installed. This script downloads and unpacks a pinned release into the current directory:

```console
$ curl -L https://istio.io/downloadIstio | ISTIO_VERSION=1.32.1 sh -
```

Add the client to your path from inside the unpacked directory:

```console
$ export PATH=$PWD/bin:$PATH
```

Run the preflight checks before you change the cluster:

```console
$ istioctl x precheck
```

`x` is the short form of `experimental`. `precheck`, `describe` and `check-inject` are still experimental commands.

### On Kubernetes With Helm

Choose Helm when the cluster already manages its other applications through Helm releases and you want istiod's upgrades and rollbacks to go through the same pipeline. The [Helm Field Manual](/docs/helm/) covers Helm itself. The project publishes the official charts (`base`, `istiod`, `cni`, `ztunnel`, `gateway`) at its [chart source on GitHub](https://github.com/istio/istio/tree/1.32.1/manifests/charts), installed the way the [Istio Helm installation guide](https://istio.io/latest/docs/setup/install/helm/) describes. Each chart's version matches the Istio release version exactly, so chart version 1.32.1 installs Istio 1.32.1.

Add the chart repository:

```console
$ helm repo add istio https://blob.istio.io/istio-release/charts
```

Refresh the index:

```console
$ helm repo update
```

Install the base chart first. It creates the `istio-system` namespace and the cluster-wide custom resource definitions (CRDs: the schemas for Istio's own resource types) and roles that every other chart depends on:

```console
$ helm install istio-base istio/base -n istio-system --create-namespace --version 1.32.1
```

Save this as `istiod-values.yaml`. It holds two settings you are likely to change first: where proxies write their access logs, and how much CPU and memory the istiod pod requests:

```yaml
meshConfig:
  # Send every proxy's access log to stdout. Empty (no access log) by default.
  accessLogFile: /dev/stdout
# CPU and memory the istiod pod requests. These are the chart defaults.
resources:
  requests:
    cpu: 500m
    memory: 2048Mi
```

The sidecar proxies have their own, separate setting, `global.proxy.resources`, with a chart default of `100m` CPU and `128Mi` memory per pod. Do not put istiod's values there, or every injected pod requests what istiod requests.

Sidecar mode: install istiod, pinned to the same version as the base chart:

```console
$ helm install istiod istio/istiod -n istio-system --version 1.32.1 -f istiod-values.yaml --wait
```

Ambient mode: replace that command with the three installs below. First, install istiod with the ambient profile:

```console
$ helm install istiod istio/istiod -n istio-system --version 1.32.1 --set profile=ambient -f istiod-values.yaml --wait
```

Ambient mode: install the Istio CNI node agent, which detects ambient pods and redirects their traffic to ztunnel:

```console
$ helm install istio-cni istio/cni -n istio-system --version 1.32.1 --set profile=ambient --wait
```

Ambient mode: install ztunnel, the per-node proxy:

```console
$ helm install ztunnel istio/ztunnel -n istio-system --version 1.32.1 --wait
```

Ambient waypoints also need the Kubernetes Gateway API CRDs. [Ingress With the Kubernetes Gateway API](#ingress-with-the-kubernetes-gateway-api) shows how to install them.

An ingress gateway (the proxy that accepts traffic from outside the cluster) is optional in both modes. The istioctl `default` profile includes one; install it with Helm if you want the same result. Create its namespace first. Gateway pods get their configuration through injection, so the namespace must not carry the `istio-injection=disabled` label:

```console
$ kubectl create namespace istio-ingress
```

Install the gateway chart into it. `--wait` also waits for the gateway's `LoadBalancer` Service to get an external IP. If the cluster cannot provide one, leave out `--wait`. Otherwise the command waits until the Helm timeout (5 minutes by default) and marks the release as failed:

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

### With the `istioctl` Installer

Choose `istioctl install` for a lab, or when one command that installs a known-good set of components matters more than sending every change through Helm. [Upgrade With a Canary Revision](#upgrade-with-a-canary-revision) covers moving between versions with this method.

Install the default profile for sidecar mode:

```console
$ istioctl install --set profile=default -y
```

Or install the ambient profile instead:

```console
$ istioctl install --set profile=ambient -y
```

A profile is a named set of components and settings:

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

### Verify the Install

These checks apply whichever method installed istiod.

Print client, control plane and data plane versions:

```console
$ istioctl version
```

Ambient mode adds two DaemonSets, `istio-cni-node` and `ztunnel`. Confirm both have a ready pod on every node:

```console
$ kubectl get daemonset -n istio-system
```

Check the live configuration across every namespace for errors:

```console
$ istioctl analyze -A
```

By default, istiod creates its own self-signed root CA and signs every workload certificate with it. That suits a lab. A production mesh usually keeps its root CA offline and gives istiod an intermediate CA certificate and key in a Secret named `cacerts` in `istio-system`. Istio's [Plug in CA Certificates](https://istio.io/latest/docs/tasks/security/cert-management/plugin-ca-cert/) task gives the steps. [Rotating Trust Without an Outage](/docs/mtls_x509/#rotating-trust-without-an-outage) in the mTLS and X.509 Field Manual explains the overlap period a root change needs, and [the Secrets manual](/docs/secrets/) covers keeping values files out of git when they carry credentials.

## Add Workloads to the Mesh

The control plane is running, but the mesh does nothing for a workload until you enroll it. Sidecar and ambient modes enroll differently. Label each namespace for one mode, never both. When both are present on a pod or namespace, sidecar mode takes precedence.

### Sidecar Mode

Sidecar mode adds the `istio-proxy` container to each pod as Kubernetes creates it. A mutating webhook (a Kubernetes hook that changes a pod before it is stored) does the injection for every namespace that carries an injection label.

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

Ambient mode needs the `istio-cni-node` and `ztunnel` DaemonSets, which the `ambient` profile or the ambient Helm charts install. Enrollment changes nothing inside the pod: ztunnel on each node picks up the traffic.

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

## Require and Prove Mutual TLS

With workloads enrolled, the next step is to make sure their traffic is encrypted. mTLS is the core promise of the mesh: both ends of each connection present a certificate issued by istiod, so traffic is encrypted and the caller's identity is known. The [mTLS and X.509 Field Manual](/docs/mtls_x509/) covers the certificate ideas underneath. Istio meshes start in `PERMISSIVE` mode, which accepts both mTLS and plaintext so you can add workloads to the mesh one at a time. A PeerAuthentication resource changes that. This one requires mTLS for the whole mesh because it sits in the root namespace, `istio-system`:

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

Save it as `peer-authentication.yaml` and apply it. Apply every resource file in this manual the same way:

```console
$ kubectl apply -f peer-authentication.yaml
```

Scope the policy to one namespace by changing `metadata.namespace`. Modes: `STRICT` rejects plaintext and `PERMISSIVE` accepts both. Sidecar mode also supports `DISABLE`, which turns mTLS off. Ambient mode ignores `DISABLE`, because its tunnel (HBONE) always uses mTLS; use `PERMISSIVE` or `STRICT` to decide whether plaintext from outside the mesh is admitted.

List every PeerAuthentication in force:

```console
$ kubectl get peerauthentication -A
```

Sidecar mode: confirm a pod holds a valid workload certificate. `<pod>.<ns>` names one pod in one namespace. Expect a `default` row (the workload certificate) and a `ROOTCA` row (the trust root), both with `VALID CERT` set to `true`:

```console
$ istioctl proxy-config secret <pod>.<ns>
```

Ambient mode: confirm the workload's traffic uses HBONE:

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

Once calls are encrypted, you can control where they go. Routing rules let you send a share of traffic to a new version, retry failed calls and set timeouts without changing the application. The resources differ by mode: sidecar mode uses Istio's VirtualService and DestinationRule, and ambient mode uses a Gateway API HTTPRoute attached to the destination Service.

### Sidecar Mode: VirtualService and DestinationRule

Two resources work together. A VirtualService says where requests go. A DestinationRule defines the subsets of a destination (named groups of its pods, selected by label) and its connection settings.

A VirtualService that sends `/api` to version 2 with a timeout and retries, and sends every other request to version 1:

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
    - route:
        - destination:
            host: app.prod.svc.cluster.local
            subset: v1
```

The last rule has no `match`, so it catches every request the rules above it did not. Keep a rule like it at the end of each VirtualService. Without it, a request that matches no rule gets a 404 response with the `NR` (no route) flag in the access log.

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

A subset whose labels match no pods has no endpoints, and callers get 503 responses. Keep each subset's labels matching the labels on its pods.

### Ambient Mode: HTTPRoute on the Service

In ambient mode, L7 routing such as path matches and timeouts needs a waypoint, because ztunnel handles only L4; [Add L7 in Ambient Mode With Waypoints](#add-l7-in-ambient-mode-with-waypoints) deploys one. Installing the waypoint is not enough on its own: give it routing rules with an HTTPRoute whose `parentRefs` names the destination Service. Istio treats VirtualService in ambient mode as alpha, and mixing it with Gateway API configuration is not supported.

Gateway API routes send traffic to Services, not subsets, so this example assumes one Service per version, `app-v1` and `app-v2`, beside the `app` Service that callers use. It sends `/api` to version 2 with a 10 second timeout and every other request to version 1. Set each `port` to your Service port:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: app
  namespace: prod
spec:
  parentRefs:
    - group: ""
      kind: Service
      name: app
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /api
      backendRefs:
        - name: app-v2
          port: 80
      timeouts:
        request: 10s
    - backendRefs:
        - name: app-v1
          port: 80
```

This route has no retry settings. Retries in HTTPRoute are a newer Gateway API feature; check the Istio documentation for your release before relying on them.

### Ingress With the Kubernetes Gateway API

Traffic from outside the cluster enters through a gateway. Istio supports the Kubernetes Gateway API beside its own API and intends to make it the default for traffic management; ambient waypoints already require it. Kubernetes does not install the Gateway API CRDs. Install the version the Istio ambient documentation names:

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

Routing decides where a request goes; authorization decides whether it may go at all. mTLS tells a workload who is calling, and an AuthorizationPolicy decides whether that caller may proceed. Start from default deny (nothing is allowed until a policy allows it) and open specific paths. An AuthorizationPolicy with an empty spec allows nothing in its namespace:

```yaml
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: allow-nothing
  namespace: prod
spec: {}
```

:::caution
Applying `allow-nothing` blocks every request to every workload in the namespace until allow policies exist. Apply the allow policies first, and test the change in a lab.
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
- **Ambient mode with a waypoint:** attach the policy to the service with `targetRefs` instead of `selector`, and the waypoint in front of that service enforces the L7 rules.

The two policies above are the complete sidecar-mode pair. Ambient mode needs three policies, because two different proxies enforce them. The namespace-wide `allow-nothing` stays, and ztunnel enforces it at each destination pod. Once a waypoint sits in the path, the destination's ztunnel sees the waypoint's identity, not the frontend's, so it needs its own allow rule for the waypoint. The caller, method and path rule moves to the waypoint.

This example uses the named waypoint `app-waypoint` from [Add L7 in Ambient Mode With Waypoints](#add-l7-in-ambient-mode-with-waypoints). A waypoint runs as the service account named after its Gateway. This ztunnel policy admits only traffic that comes through the waypoint:

```yaml
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: allow-waypoint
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
              - cluster.local/ns/prod/sa/app-waypoint
```

Then, in `allow-frontend`, replace the `selector` block with this one, so the waypoint for the `app` Service enforces the caller, method and path rule:

```yaml
spec:
  targetRefs:
    - kind: Service
      group: ""
      name: app
```

Test both directions from a pod that runs as the `frontend` service account. A `GET` to `http://app.prod.svc.cluster.local/api/` through the Service succeeds. A `POST` to the same URL gets `403` from the waypoint. A request sent straight to an `app` pod's IP address skips the waypoint, so ztunnel sees the frontend's identity, finds no matching allow rule, and resets the connection.

List the policies in force:

```console
$ kubectl get authorizationpolicy -A
```

## Add L7 in Ambient Mode With Waypoints

The two sections above showed that ambient mode needs a waypoint for L7 routing and L7 policy. A waypoint is the Envoy proxy that gives ambient workloads L7 features: HTTP routing, retries, and L7 authorization. Without one, ambient mode gives you mTLS and L4 policy only. Waypoints are Gateway API resources, so the Gateway API CRDs from [Ingress With the Kubernetes Gateway API](#ingress-with-the-kubernetes-gateway-api) must be installed.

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
A policy attached to a Service with `targetRefs` is enforced only on traffic that reaches the waypoint. It does not move to ztunnel when the waypoint goes away. If the `istio.io/use-waypoint` label names a waypoint that does not exist, ztunnel sends traffic straight to the destination, and that traffic bypasses every waypoint rule unless a ztunnel policy such as `allow-waypoint` in [Authorize Requests](#authorize-requests) requires the waypoint's identity. Before you delete a waypoint, check which Services and namespaces are enrolled in it and which ztunnel policies protect them.
:::

Delete every waypoint in a namespace:

```console
$ istioctl waypoint delete --all -n <ns>
```

When you remove waypoints on purpose, also remove the enrollment label from the namespace, so the label does not name a waypoint that no longer exists. The trailing `-` removes the label:

```console
$ kubectl label namespace <ns> istio.io/use-waypoint-
```

## Check Configuration Before You Apply It

Routing rules, policies and waypoints are all configuration, and a mistake in any of them usually shows up as 503 responses. `istioctl analyze` catches most of these mistakes before they reach traffic, such as a VirtualService that points at a subset no DestinationRule defines. Run it before you apply changes.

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

## Observe the Mesh

Proxies report traffic metrics without changes to the application, and can emit access logs and trace spans once you configure them. Connected distributed traces need two more things: a tracing provider and sampling rate, set through [the Telemetry API and mesh configuration](https://istio.io/latest/docs/tasks/observability/distributed-tracing/overview/), and applications that copy the trace headers (`traceparent`, `tracestate` and `x-request-id`) from each incoming request onto the outgoing requests it triggers. Without that propagation, each hop appears as a separate trace. Istio ships sample addons in `samples/addons/` of the release directory you unpacked: Prometheus (metrics), Grafana (dashboards), Kiali (a graph of the mesh and its configuration) and Jaeger (traces). The samples are tuned for a quick start, not for production. The [Observability Field Manual](/docs/observability/) and the [Prometheus Field Manual](/docs/prometheus/) cover running these tools in production.

Deploy the sample Prometheus from the release directory. Kiali reads its metrics from it:

```console
$ kubectl apply -f samples/addons/prometheus.yaml
```

Deploy the sample Kiali:

```console
$ kubectl apply -f samples/addons/kiali.yaml
```

Each `istioctl dashboard` command opens a local port to an addon and needs that addon deployed. Open the Kiali mesh graph:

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

`grafana`, `jaeger` and `zipkin` work the same way. The Jaeger and Zipkin dashboards show traces only after you configure the tracing provider described at the start of this section.

Access logs record one line per request. If you set `meshConfig.accessLogFile` in the Helm values earlier, they are already on. Otherwise, enable them for the whole mesh with the Telemetry API:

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

## Upgrade With a Canary Revision

An in-place upgrade replaces istiod for every workload at once and must step through each minor version. A revision-based (canary) upgrade runs the new control plane beside the old one, moves namespaces one at a time, and can jump two minor versions, for example 1.30 to 1.32. This procedure applies to sidecar mode. In ambient mode, upgrading ztunnel in place briefly interrupts all ambient traffic on each node. Follow the [ambient upgrade guide](https://istio.io/latest/docs/ambient/upgrade/helm/) instead, and drain each node first if long-lived connections matter.

Download the new release as in [Deploy Istio](#deploy-istio), then run the new `istioctl`'s preflight checks:

```console
$ istioctl x precheck
```

Install the new control plane beside the old one under a revision name. Revision names cannot contain dots; write 1.32.1 as `1-32-1`. The `minimal` profile installs istiod only, so the upgrade does not add a second set of gateways:

```console
$ istioctl install --revision=<revision> --set profile=minimal -y
```

If you installed with Helm, do these two steps instead. Upgrade the base chart first, so the cluster-wide resources match the new version:

```console
$ helm upgrade istio-base istio/base -n istio-system --version <new-version>
```

Then install the new istiod as a second Helm release with its own revision:

```console
$ helm install istiod-<revision> istio/istiod -n istio-system --version <new-version> --set revision=<revision> -f istiod-values.yaml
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
Uninstalling the old control plane cannot be undone for that revision. Confirm with `istioctl proxy-status` that no proxy still uses it.
:::

Remove the old control plane:

```console
$ istioctl uninstall --revision <old-revision> -y
```

With Helm, remove the old istiod release instead (here the original release name, `istiod`):

```console
$ helm delete istiod -n istio-system
```

## Read What a Proxy Holds

When a request fails, the first question is what configuration the proxy really holds, which can differ from what you applied. These commands read it. `proxy-config` reads Envoy proxies (sidecars, gateways and waypoints); `ztunnel-config` reads ztunnel. [Failure Modes and Fixes](#failure-modes-and-fixes) uses them by symptom.

Show every Envoy proxy, its sync status with istiod, and its version:

```console
$ istioctl proxy-status
```

`SYNCED` means the proxy accepted the latest configuration. `STALE` means istiod sent an update and the proxy has not acknowledged it; start debugging at istiod.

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

## Failure Modes and Fixes

Each entry starts from what you see, gives the likely causes, the command that tells them apart, and the fix.

### Pod Has No `istio-proxy` Container

Symptom: the pod shows `1/1` in `READY` and has no `istio-proxy` container. Causes, most likely first: the namespace has no injection label, the pod was created before the label, the pod opts out with `sidecar.istio.io/inject=false`, or the namespace carries both `istio-injection` and `istio.io/rev`. Check the namespace labels:

```console
$ kubectl get namespace <ns> -L istio-injection,istio.io/rev
```

Ask Istio whether the injection webhook will inject the workload, and why not:

```console
$ istioctl x check-inject deployment/<name> -n <ns>
```

If the label is missing, add it:

```console
$ kubectl label namespace <ns> istio-injection=enabled
```

Then restart the workload so its pods are recreated:

```console
$ kubectl rollout restart deployment -n <ns>
```

If both `istio-injection` and `istio.io/rev` are present, `istio-injection` wins; remove one. Remove the `sidecar.istio.io/inject=false` pod label if the pod should be in the mesh.

### Calls Between Services Return 503

Symptom: a service gets 503 responses from another service in the mesh. Check these four things in order. First, is the client proxy synced?

```console
$ istioctl proxy-status
```

Second, does the configuration pass analysis?

```console
$ istioctl analyze -A
```

Third, does the client's cluster have endpoints?

```console
$ istioctl proxy-config endpoint <client-pod>.<ns> --cluster "outbound|80||app.prod.svc.cluster.local"
```

No endpoints usually means a DestinationRule subset whose labels match no pods, or every pod failing readiness. Fix the subset labels or the failing pods. Fourth, read the response flags in the client's access log:

- `UH` (no healthy upstream): no endpoint is ready. Check the destination pods and their readiness probes.
- `UF` (upstream connection failure): the connection to the destination failed, often an mTLS mismatch such as a `STRICT` destination and a client outside the mesh. See the next entry.
- `NR` (no route): no route matched the request. Check the VirtualService rules and add a final rule with no `match`.

### Connections Reset After Enabling STRICT

Symptom: calls from pods outside the mesh start failing with connection resets the moment STRICT applies. Cause: the client has no proxy, so it sends plaintext that STRICT rejects. Find the policy:

```console
$ kubectl get peerauthentication -A
```

Find the client namespaces that carry no mesh label:

```console
$ kubectl get namespace -L istio-injection,istio.io/rev,istio.io/dataplane-mode
```

Set the policy back to `PERMISSIVE` while you add the remaining clients to the mesh. If the STRICT policy is in another namespace, patch that one instead:

```console
$ kubectl patch peerauthentication default -n istio-system --type merge -p '{"spec":{"mtls":{"mode":"PERMISSIVE"}}}'
```

Then add the remaining clients to the mesh and apply STRICT again.

### Traffic Ignores a New Routing Rule

Symptom: traffic does not follow the VirtualService rule you applied. Causes: within one VirtualService the first matching HTTP rule wins, so a broad match above your rule hides it. Several VirtualServices for the same host merge in no guaranteed order. In ambient mode, routing needs a waypoint on the service and an HTTPRoute attached to that Service, as [Ambient Mode: HTTPRoute on the Service](#ambient-mode-httproute-on-the-service) shows. In sidecar mode, see what the proxy received:

```console
$ istioctl proxy-config route <pod>.<ns>
```

Then check for conflicts and unreferenced hosts:

```console
$ istioctl analyze -A
```

Move specific matches above prefix matches, and keep one VirtualService per host.

### Ambient Pod Shows TCP Instead of HBONE

Symptom: `istioctl ztunnel-config workloads` does not list the pod, or shows `TCP` instead of `HBONE`. Check the namespace label:

```console
$ kubectl get namespace <ns> -L istio.io/dataplane-mode
```

Check the node agents:

```console
$ kubectl get daemonset -n istio-system
```

Label the namespace `istio.io/dataplane-mode=ambient` if the label is missing, and remove `istio.io/dataplane-mode=none` from the pod. A pod that also has a sidecar is handled by sidecar mode. If the `istio-cni-node` pod on that node restarted recently, recreate the workload pod.

### Ambient Policy With Paths or Methods Blocks Everything or Nothing

Symptom: an AuthorizationPolicy with `methods` or `paths` either blocks every request or blocks nothing. Cause: no waypoint enforces it, so ztunnel skips the L7 rules (ALLOW fails closed, DENY fails open). Check for a waypoint:

```console
$ istioctl waypoint list -n <ns>
```

Deploy a waypoint, enroll the service, and attach the policy to the service with `targetRefs`, as in [Authorize Requests](#authorize-requests).

### Readiness Probes Fail on a Cilium Cluster

Symptom: ambient pods fail readiness probes after a default-deny network policy lands. Cause: Cilium drops kubelet probes that Istio rewrites to come from `169.254.7.127`. Apply the probe allow policy in [Running Cilium Beside Istio](/docs/cilium/#running-cilium-beside-istio).

### `istioctl proxy-status` Shows STALE

Symptom: one or more proxies show `STALE`. Cause: istiod sent an update and the proxy did not acknowledge it. The Istio documentation names two usual causes: a network problem between the proxy and istiod, or a bug in Istio. Read istiod's log for push errors:

```console
$ kubectl logs deploy/istiod -n istio-system
```

Read the proxy's own log for connection errors to istiod:

```console
$ kubectl logs <pod> -n <ns> -c istio-proxy
```

Proxies fetch configuration and certificates from istiod on port 15012. Fix the network path to that port (a NetworkPolicy or firewall rule often blocks it), then restart the pod if it does not recover. If the network is clean, collect `istioctl bug-report` and report the bug.

### TLS Errors After a CA Change

Symptom: TLS errors mesh-wide or on one pod after a CA change. Read the certificate validity a proxy holds:

```console
$ istioctl proxy-config secret <pod>.<ns>
```

Compare a proxy's root CA with istiod's:

```console
$ istioctl proxy-config rootca-compare <pod>.<ns>
```

An expired workload certificate on one pod means its proxy lost contact with istiod; check `istioctl proxy-status` and the istiod logs, then recreate the pod. Mismatched roots after a CA migration mean some proxies never restarted onto the new trust bundle; restart them. The [mTLS and X.509 Field Manual](/docs/mtls_x509/) covers rotating a CA without an outage.

### Some Proxies Still Run the Old Version After an Upgrade

Symptom: after an upgrade, some proxies still run the old version. List proxy versions:

```console
$ istioctl proxy-status
```

Find namespaces still labeled for the old revision:

```console
$ kubectl get namespace -L istio-injection,istio.io/rev
```

Relabel them to the new revision or tag, restart their deployments, and only then uninstall the old revision. A namespace with plain `istio-injection=enabled` follows the `default` tag or default revision; move it deliberately with `istioctl tag set default --revision <revision>`.

### Calls to External Services Fail

Symptom (sidecar mode): a pod can reach services inside the cluster but not a host outside it, and HTTPS calls fail during the TLS handshake (curl exits with code 35). Cause: the mesh's outbound traffic policy is `REGISTRY_ONLY`, so proxies block every host that is not in Istio's service registry. The default, `ALLOW_ANY`, lets such calls through. Read the mesh configuration and look for `outboundTrafficPolicy`. A revision install names the ConfigMap `istio-<revision>` instead of `istio`:

```console
$ kubectl get configmap istio -n istio-system -o yaml
```

If it says `REGISTRY_ONLY`, register the external host with a ServiceEntry. `resolution: DNS` makes the proxy resolve the name itself, so a client cannot reach a different address by faking the `Host` header:

```yaml
apiVersion: networking.istio.io/v1
kind: ServiceEntry
metadata:
  name: api-external
  namespace: prod
spec:
  hosts:
    - api.example.com
  ports:
    - number: 443
      name: https
      protocol: HTTPS
  resolution: DNS
  location: MESH_EXTERNAL
```

## Quick Reference

These are the commands and labels the sections above explain.

| Command | Purpose |
| --- | --- |
| `istioctl x precheck` | Check a cluster before install or upgrade |
| `istioctl install --set profile=<profile> -y` | Install a profile |
| `helm install istio-base istio/base -n istio-system --create-namespace --version <v>` | Install the Helm base chart |
| `helm install istiod istio/istiod -n istio-system --version <v> -f <values> --wait` | Install istiod with Helm (add `--set profile=ambient` for ambient) |
| `helm install istiod-<revision> istio/istiod -n istio-system --version <v> --set revision=<revision>` | Install a canary istiod with Helm |
| `istioctl version` | Client, control plane and data plane versions |
| `istioctl analyze -A` | Check every namespace for configuration errors |
| `istioctl x check-inject deployment/<name> -n <ns>` | Explain whether a workload gets a sidecar |
| `istioctl proxy-status` | Sync state and version of every Envoy proxy |
| `istioctl proxy-config <cluster\|listener\|route\|endpoint\|secret> <pod>.<ns>` | Read one proxy's configuration |
| `istioctl proxy-config rootca-compare <pod>.<ns>` | Compare a proxy's root CA with istiod's |
| `istioctl x describe pod <pod>.<ns>` | Everything that affects one pod |
| `istioctl ztunnel-config <workloads\|services\|policies\|certificates>` | Read ztunnel state (ambient) |
| `istioctl waypoint apply -n <ns> --enroll-namespace --wait` | Add and enroll a namespace waypoint (ambient) |
| `istioctl waypoint list -A` | List waypoints |
| `istioctl dashboard <kiali\|prometheus\|grafana\|jaeger>` | Open an addon in the browser |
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

| Setting | Default | Where |
| --- | --- | --- |
| mTLS mode | `PERMISSIVE` | PeerAuthentication `spec.mtls.mode` |
| Outbound traffic policy | `ALLOW_ANY` | `meshConfig.outboundTrafficPolicy.mode` |
| Access log file | Empty (off) | `meshConfig.accessLogFile` |
| istiod requests (Helm) | `500m` CPU, `2048Mi` memory | istiod chart `resources` |
| Sidecar requests (Helm) | `100m` CPU, `128Mi` memory | istiod chart `global.proxy.resources` |

| Port | Used For |
| --- | --- |
| 15008 | HBONE mTLS tunnel between ambient proxies |
| 15012 | istiod configuration (xDS) and certificate service |

## Sources

- [Istio releases](https://github.com/istio/istio/releases) and [supported releases](https://istio.io/latest/docs/releases/supported-releases/): versions, dates, support windows and Kubernetes compatibility.
- [Istio 1.32 announcement](https://istio.io/latest/news/releases/1.32.x/announcing-1.32/) and [upgrade notes](https://istio.io/latest/news/releases/1.32.x/announcing-1.32/upgrade-notes/): changes in the current line.
- [Istio 1.27 upgrade notes](https://istio.io/latest/news/releases/1.27.x/announcing-1.27/upgrade-notes/): native sidecars on by default.
- [Istio 1.24 announcement](https://istio.io/latest/news/releases/1.24.x/announcing-1.24/): ambient mode general availability.
- [istioctl reference](https://istio.io/latest/docs/reference/commands/istioctl/): every `istioctl` command and flag, including `x check-inject`.
- [Installation profiles](https://istio.io/latest/docs/setup/additional-setup/config-profiles/) and [download](https://istio.io/latest/docs/setup/additional-setup/download-istio-release/): profiles and the components each installs.
- [Install with Helm](https://istio.io/latest/docs/setup/install/helm/), [install ambient with Helm](https://istio.io/latest/docs/ambient/install/helm/) and [chart source at tag 1.32.1](https://github.com/istio/istio/tree/1.32.1/manifests/charts): the official charts, their values (istiod `resources`, `global.proxy.resources`), the install order and the Gateway API CRD version.
- [Installing gateways](https://istio.io/latest/docs/setup/additional-setup/gateway/): gateway injection and the `istio-injection=disabled` namespace rule.
- [Sidecar injection](https://istio.io/latest/docs/setup/additional-setup/sidecar-injection/): injection labels and their precedence.
- [Add workloads to ambient](https://istio.io/latest/docs/ambient/usage/add-workloads/), [verify mTLS in ambient](https://istio.io/latest/docs/ambient/usage/verify-mtls-enabled/), [waypoints](https://istio.io/latest/docs/ambient/usage/waypoint/), [ztunnel L4 policy](https://istio.io/latest/docs/ambient/usage/l4-policy/) and [enforce authorization policies](https://istio.io/latest/docs/ambient/getting-started/enforce-auth-policies/): ambient labels, HBONE checks, waypoint flags, `targetRefs`, and L7 fail-closed and fail-open behavior.
- [Canary upgrades](https://istio.io/latest/docs/setup/upgrade/canary/), [upgrade with Helm](https://istio.io/latest/docs/setup/upgrade/helm/) and [ambient upgrade with Helm](https://istio.io/latest/docs/ambient/upgrade/helm/): revisions, tags, the Helm canary steps and ztunnel upgrade disruption.
- [Plug in CA certificates](https://istio.io/latest/docs/tasks/security/cert-management/plugin-ca-cert/): the `cacerts` Secret in `istio-system` that gives istiod an intermediate CA from your own root.
- [Application requirements](https://istio.io/latest/docs/ops/deployment/application-requirements/): the ports Istio uses, including 15008 and 15012.
- [Debugging Envoy and istiod](https://istio.io/latest/docs/ops/diagnostic-tools/proxy-cmd/): `proxy-status` states, including `STALE`.
- [Egress control](https://istio.io/latest/docs/tasks/traffic-management/egress/egress-control/): `ALLOW_ANY` and `REGISTRY_ONLY`, and ServiceEntry with DNS resolution.
- [Access logs](https://istio.io/latest/docs/tasks/observability/logs/access-log/): Telemetry API and `meshConfig.accessLogFile`.
- [Distributed tracing overview](https://istio.io/latest/docs/tasks/observability/distributed-tracing/overview/): tracing providers, sampling, and the headers applications must propagate.
- [Ambient L7 features](https://istio.io/latest/docs/ambient/usage/l7-features/): HTTPRoute attached to a Service, and VirtualService in ambient mode as alpha.
- [Sample addons README](https://github.com/istio/istio/tree/1.32.1/samples/addons): the sample Prometheus, Grafana, Kiali and Jaeger deployments and their quick-start scope.
- [Ambient platform prerequisites](https://istio.io/latest/docs/ambient/install/platform-prerequisites/): Cilium settings and the probe address.
