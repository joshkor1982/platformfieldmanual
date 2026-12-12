---
title: "Linkerd Field Manual"
description: "Install Linkerd, inject the proxy, prove mutual TLS by default, route and retry traffic, read the golden metrics, and choose it against Istio."
sidebar:
  label: "Linkerd"
  order: 7
---

Download the [Linkerd PDF](/field-manuals/linkerd.pdf) for offline use, the [EPUB](/field-manuals/epub/linkerd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#linkerd-field-manual).

## About This Manual

This manual covers running a Linkerd service mesh from a shell: installing the control plane, injecting the proxy into workloads, proving mutual TLS, reading the golden metrics, routing and retrying HTTP traffic, rotating trust, and the failures you meet most. It leaves out multicluster topologies in depth and writing your own extensions; it only summarizes Linkerd's authorization policy, because the ideas behind client certificates and trust chains belong to the [mTLS and X.509 Field Manual](/docs/mtls_x509/), which you should read first alongside the [Kubernetes Field Manual](/docs/kubernetes/). You need a Kubernetes cluster you administer, the `linkerd` CLI, and `openssl` or `step` to generate certificates for the Helm install.

It was written against the Linkerd open source project's **edge-26.12.3** release (published 2026-12-11), the matching `linkerd` CLI, and the official **linkerd-crds** and **linkerd-control-plane** Helm charts at **chart version 2026.12.3**. Since Linkerd 2.15 (February 2024), the open source project no longer tags separate "stable" releases; [Choosing Linkerd](#choosing-linkerd) covers what that means for a production install. Every command, flag and CRD field was checked against the official Linkerd documentation on 2026-12-12. Linkerd is a Cloud Native Computing Foundation (CNCF) **graduated** project, the highest of the foundation's three maturity levels (sandbox, incubating, graduated), reached on 2021-07-28 and confirmed current on the CNCF project page on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

A service mesh moves networking concerns that every service shares (encryption, identity, retries, timeouts and request-level metrics) out of application code and into a proxy the platform runs beside each workload. [The Istio Field Manual](/docs/istio/) covers that idea in depth; Linkerd is the other CNCF graduated mesh and takes a narrower, more opinionated approach to the same problem.

Linkerd has two parts you meet in every diagnosis:

| Part | What It Does |
| --- | --- |
| Control plane | Three Deployments in the `linkerd` namespace: `destination` (service discovery and routing policy), `identity` (the certificate authority that issues each proxy's workload certificate), and `proxy-injector` (a mutating admission webhook that adds the proxy container to new pods). |
| Data plane proxy | `linkerd2-proxy`, a micro-proxy written in Rust specifically for Linkerd, not a general-purpose proxy. It runs as a sidecar container in every meshed pod and carries that pod's traffic. |

Linkerd does not use Envoy. Where Istio's sidecar and Envoy Gateway's data plane are both Envoy, Linkerd's own proxy is purpose-built: it understands HTTP/1.1, HTTP/2, gRPC and raw TCP well enough to retry, time out and report on them, and little else. The smaller feature surface means a smaller resource footprint per proxy and less configuration to audit, at the cost of the extension mechanisms (WebAssembly filters, a programmable filter chain) that a general-purpose proxy offers. [Choosing Linkerd](#choosing-linkerd) weighs that trade-off against Istio directly.

A concrete example: you add the namespace label `linkerd.io/inject: enabled` to a namespace and restart a Deployment in it. The proxy-injector webhook adds a `linkerd-proxy` container to each new pod. From that point, every call in or out of the pod passes through the proxy, which requests a short-lived certificate from `identity`, encrypts the connection to any other meshed pod, and records the request's latency and outcome, all without a line of application code changing. That default-on encryption and default-on metrics, with nothing to configure, is Linkerd's central idea.

Three objects carry the rest of the manual. A **ServiceAccount** is the Kubernetes identity Linkerd ties a workload certificate to; two pods with the same ServiceAccount share one mesh identity. A **Server** is a Linkerd custom resource that names a port on a set of pods, the thing authorization policy protects. An **AuthorizationPolicy** names which clients, identified by ServiceAccount or by mesh identity, may reach a Server. Without any AuthorizationPolicy, meshed pods can reach each other freely once mTLS is working; AuthorizationPolicy only restricts, it does not grant.

## Deploy Linkerd

Linkerd's control plane runs only on Kubernetes: `identity` and `destination` depend on the Kubernetes API, watch Kubernetes objects and issue certificates tied to ServiceAccounts, and there is no standalone binary to run elsewhere. Docker Compose does not apply. The project ships no hand-maintained plain YAML either; both supported paths generate manifests for you, so there is no separate "On Kubernetes With Manifests" section below.

### On Kubernetes With Helm

Choose Helm when you manage the rest of your cluster with Helm, want `helm upgrade` for later changes, or need to template values across environments. The project publishes the official charts, [`linkerd-crds` and `linkerd-control-plane` on the edge Helm repository](https://helm.linkerd.io/edge), maintained by the Linkerd project itself.

Add the chart repository:

```console
$ helm repo add linkerd-edge https://helm.linkerd.io/edge
```

Update your local chart index:

```console
$ helm repo update
```

Helm installs do not generate certificates for you, so create a trust anchor and an issuer certificate first. The `step` CLI (from Smallstep, covered in [the mTLS and X.509 Field Manual](/docs/mtls_x509/)) creates both:

```console
$ step certificate create root.linkerd.cluster.local ca.crt ca.key --profile root-ca --no-password --insecure
```

Issue an intermediate certificate that `identity` uses to sign workload certificates, valid for one year:

```console
$ step certificate create identity.linkerd.cluster.local issuer.crt issuer.key --profile intermediate-ca --not-after 8760h --no-password --insecure --ca ca.crt --ca-key ca.key
```

Install the CRDs chart first; Linkerd requires its CRDs to exist before the control plane chart installs:

```console
$ helm install linkerd-crds linkerd-edge/linkerd-crds --version 2026.12.3 -n linkerd --create-namespace
```

Install the control plane chart, passing the trust anchor and issuer material by file so neither key touches your values file:

```console
$ helm install linkerd-control-plane linkerd-edge/linkerd-control-plane --version 2026.12.3 -n linkerd --set-file identityTrustAnchorsPEM=ca.crt --set-file identity.issuer.tls.crtPEM=issuer.crt --set-file identity.issuer.tls.keyPEM=issuer.key
```

Confirm every component is healthy:

```console
$ linkerd check
```

A commonly changed value is `proxy.resources`, the CPU and memory request and limit injected into every sidecar; raise it from the chart default if your workloads push high request rates. `identity.issuer.tls.crtPEM` and the matching key are the two values you rotate when the issuer certificate nears its one-year expiry; [Rotate Trust](#rotate-trust) covers that without downtime.

### With the linkerd CLI Installer

Choose the CLI installer for a quick lab, or when you want one tool for install, upgrade and diagnosis. It renders the same kind of manifests as Helm and still needs certificates, but it generates a working trust anchor for you if you do not supply one.

Install the CLI itself from the project's install script. By default this fetches the latest edge release; pin one with `export LINKERD2_VERSION=edge-26.12.3` first if you need a specific version:

```console
$ curl --proto '=https' --tlsv1.2 -sSfL https://run.linkerd.io/install-edge | sh
```

Add the CLI to your shell's path:

```console
$ export PATH=$HOME/.linkerd2/bin:$PATH
```

Run the pre-install checks. This catches a missing permission or an incompatible Kubernetes version before you change the cluster:

```console
$ linkerd check --pre
```

Render and apply the CRDs:

```console
$ linkerd install --crds | kubectl apply -f -
```

Render and apply the control plane. Without further flags this generates its own trust anchor, which is fine for a lab and wrong for anything you intend to keep:

```console
$ linkerd install | kubectl apply -f -
```

Confirm every component is healthy, the same check that follows a Helm install:

```console
$ linkerd check
```

Either method is a lab starting point. Before relying on an install, decide who owns certificate rotation (see [Rotate Trust](#rotate-trust)), size `proxy.resources` from a real workload, and read [Choosing Linkerd](#choosing-linkerd) for what "stable" means for the binaries you are running. The [Secrets manual](/docs/secrets/) covers keeping the issuer key out of Git once you move past a lab trust anchor.

## Inject the Proxy

A control plane with no meshed workloads encrypts nothing. Injection is the step that adds `linkerd2-proxy` to a pod, and you can do it per namespace or per workload.

Label a namespace so every pod created in it from now on gets the proxy:

```console
$ kubectl annotate namespace <namespace> linkerd.io/inject=enabled
```

Existing pods in that namespace are untouched until they restart, because injection happens at pod creation through the webhook. Trigger a rollout to inject already-running workloads:

```console
$ kubectl rollout restart deployment -n <namespace> <deployment>
```

To inject one manifest without labeling its namespace, pipe it through the CLI before applying it. This rewrites the pod spec locally and adds the proxy container, the init container that redirects traffic (unless you use the Linkerd CNI plugin), and the required annotations:

```console
$ kubectl get deploy <deployment> -n <namespace> -o yaml | linkerd inject - | kubectl apply -f -
```

Confirm a workload is meshed by its container count: a meshed pod shows one more container than its spec requests, the injected `linkerd-proxy`.

```console
$ kubectl get pod -n <namespace> <pod> -o jsonpath='{.spec.containers[*].name}'
```

Check the proxies specifically, which also validates that each one reached the control plane and has a current certificate:

```console
$ linkerd check --proxy
```

## Prove Mutual TLS Is Working

Linkerd's proxies encrypt and authenticate connections between meshed pods automatically, with no policy required to turn it on. Prove that rather than trust it.

List the identity each proxy is presenting and receiving on a live connection with `linkerd viz` (installed in the next section) or inspect a single proxy directly. Query one proxy's own view of a connection's security:

```console
$ kubectl exec -n <namespace> <pod> -c linkerd-proxy -- linkerd-await --port 4191
```

The more direct proof is the `tls` field on the golden metrics. After installing the visualization extension below, every edge between two meshed workloads reports `tls="true"` once both ends are meshed, and `tls="false"` or no edge at all when one end is not. A connection between a meshed pod and an unmeshed one is sent in plaintext; Linkerd does not block it by default, it only mTLS-encrypts the hops where both ends are meshed.

Each workload's identity is tied to its Kubernetes ServiceAccount, not its pod name or address: two pods behind the same Deployment, using the same ServiceAccount, present the same identity, for example `<serviceaccount>.<namespace>.serviceaccount.identity.linkerd.cluster.local`. Changing a pod's ServiceAccount changes what it can authenticate as, the same way changing a Cilium pod's labels changes its [Cilium identity](/docs/cilium/#what-it-is).

The control plane's `identity` component issues a leaf certificate to each proxy that expires in 24 hours and is rotated automatically with no restart; you never touch these by hand. The trust anchor and issuer certificate you supplied at install are the credentials you do manage, and [Rotate Trust](#rotate-trust) covers their lifecycle.

## Install the Visualization Extension

The control plane alone issues certificates and routes traffic; it does not store metrics or give you a CLI view of request volume. The `linkerd-viz` extension adds that: a Prometheus instance scoped to mesh metrics, a metrics API, and the `linkerd viz` CLI subcommands.

Install it the same way you installed the control plane, through the CLI's manifest generator:

```console
$ linkerd viz install | kubectl apply -f -
```

Confirm it is healthy:

```console
$ linkerd check --proxy
```

Show the golden metrics (success rate, requests per second, and latency percentiles) for every meshed workload in a namespace:

```console
$ linkerd viz stat deploy -n <namespace>
```

Watch live requests between two workloads, useful when a symptom is intermittent and you need to see it happen:

```console
$ linkerd viz tap deploy/<deployment> -n <namespace>
```

The viz extension's own Prometheus retains data for a short window by default and is not meant as your long-term metrics store. Scrape or federate the same series into the metrics stack you keep for everything else; [the Prometheus manual](/docs/prometheus/) and [the Observability manual](/docs/observability/) cover retention and alerting.

## Route and Retry Traffic

Linkerd routes HTTP traffic using the Kubernetes Gateway API's `HTTPRoute`, the same resource [Istio](/docs/istio/#ingress-with-the-kubernetes-gateway-api) and [Cilium](/docs/cilium/) use for ingress, applied here between internal services rather than at the edge.

Save this `HTTPRoute` as `split.yaml`, sending 90 percent of traffic for a Service to one backend and 10 percent to a canary, matched by the `parentRefs` field naming the Service it attaches to:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: web-split
  namespace: <namespace>
spec:
  parentRefs:
    - name: web
      kind: Service
      group: core
      port: 8080
  rules:
    - backendRefs:
        - name: web
          port: 8080
          weight: 90
        - name: web-canary
          port: 8080
          weight: 10
```

Apply it:

```console
$ kubectl apply -f split.yaml
```

Retries and timeouts are configured on the `Service` directly, through annotations the proxy reads, rather than on the route. Add this annotation to retry idempotent GET requests up to the proxy's limit, and remove it from any endpoint that is not safe to repeat:

```console
$ kubectl annotate service web -n <namespace> retry.linkerd.io/http=5xx
```

Set a per-request timeout the same way, as a duration string:

```console
$ kubectl annotate service web -n <namespace> timeout.linkerd.io/request=300ms
```

A retry budget protects a struggling backend from a thundering herd of retries; the proxy caps retries as a ratio of original requests rather than retrying every failure unconditionally. Watch `linkerd viz stat` before and after adding a retry annotation: success rate should rise and request volume to the backend should rise only by the budgeted amount, not multiply unbounded.

## Rotate Trust

The trust anchor and issuer certificate you generated at install time are the one piece of Linkerd's mTLS that does not rotate itself. Plan for both.

The issuer certificate and key, the one `identity` uses to sign workload certificates, expires on the schedule you set at creation (8,760 hours, one year, in the install commands above). Generate a new issuer certificate from the same trust anchor before the old one expires, then update the running control plane without restarting every workload:

```console
$ helm upgrade linkerd-control-plane linkerd-edge/linkerd-control-plane --version 2026.12.3 -n linkerd --set-file identityTrustAnchorsPEM=ca.crt --set-file identity.issuer.tls.crtPEM=issuer-new.crt --set-file identity.issuer.tls.keyPEM=issuer-new.key
```

Rotating the trust anchor itself, the root that every proxy trusts, is a bigger operation: every proxy must be given the new anchor before the old one is removed, because a proxy that only trusts the old anchor rejects connections signed under the new one. Test this on a disposable cluster with two anchors trusted simultaneously before attempting it on anything live, and never let the anchor and issuer lapse at the same time you are testing a rotation. For an external CA, Linkerd's control plane credentials can be issued and rotated by cert-manager (covered in [the cert-manager Field Manual](/docs/cert_manager/)) instead of the manual `step` flow shown here, which removes the manual renewal step entirely.

## Operate Disconnected

A proxy that cannot reach `identity` to renew its 24-hour leaf certificate is the first thing to fail on a site that loses its uplink to the control plane, if the control plane itself is remote. Keep the control plane local to any site that must keep working while partitioned; Linkerd gives you no mechanism to extend `identity`'s reach across a link you expect to drop.

Test disconnection on purpose before relying on it. Mesh two workloads on a lab cluster, confirm `tls="true"` between them, then block the control plane's Service address with a reversible firewall rule while leaving existing pod-to-pod traffic alone. Existing connections and already-issued leaf certificates keep working until they expire; a new pod injected during the outage, or a proxy whose 24-hour certificate lapses during the outage, cannot get a new one until `identity` is reachable again. Record how long your test outage ran against that 24-hour window, then restore connectivity and confirm every proxy's certificate is current with `linkerd check --proxy`.

## Upgrade the Control Plane

Because the open source project only publishes edge releases, every upgrade crosses a release built within the last week rather than a long-tested minor version. Read that release's entry in the [edge release roundups](https://linkerd.io/blog/) before upgrading, and keep the previous release's rendered manifests or Helm values so you can compare or roll back.

Run the pre-upgrade checks, which also catch a drifted CRD version:

```console
$ linkerd check --pre
```

Upgrade the CRDs chart first, then the control plane chart, in the same order as the original install:

```console
$ helm upgrade linkerd-crds linkerd-edge/linkerd-crds --version <new-chart-version> -n linkerd
```

```console
$ helm upgrade linkerd-control-plane linkerd-edge/linkerd-control-plane --version <new-chart-version> -n linkerd --set-file identityTrustAnchorsPEM=ca.crt --set-file identity.issuer.tls.crtPEM=issuer.crt --set-file identity.issuer.tls.keyPEM=issuer.key
```

An upgraded control plane does not upgrade already-injected proxies; a pod keeps the proxy version it was injected with until it restarts. Roll your workloads after a control plane upgrade and confirm the fleet is on one proxy version:

```console
$ linkerd check --proxy
```

## Choosing Linkerd

Linkerd and Istio solve the same problem for a Kubernetes platform: encrypted, observable, policy-controlled traffic between services, with no application code change. Both are CNCF graduated projects, and either one is a defensible choice. The real differences are in shape, not in whether the idea works.

| Axis | Linkerd | Istio |
| --- | --- | --- |
| Data plane proxy | `linkerd2-proxy`, a purpose-built Rust micro-proxy | Envoy (sidecar mode) or ztunnel plus optional Envoy waypoints (ambient mode) |
| Sidecarless option | None; every meshed pod runs the proxy as a sidecar | [Ambient mode](/docs/istio/#ambient-mode) moves L4 to a per-node proxy and makes L7 optional per namespace |
| L7 extensibility | None by design; no WASM plugins, no filter chain to author | Envoy's filter chain and WASM plugins, Istio's EnvoyFilter for cases the built-in API does not cover |
| Traffic routing | Gateway API `HTTPRoute`, retry and timeout annotations on the Service | Gateway API `HTTPRoute`, plus the Istio `VirtualService` and `DestinationRule` for header-based routing, mirroring and fault injection |
| Resource footprint per proxy | Smaller; a Rust proxy with a narrow feature set | Larger for an Envoy sidecar; ambient mode's per-node ztunnel reduces this at cluster scale |
| Open source release model | Edge releases only since 2.15 (February 2024); the open source project no longer tags "stable" builds | Every minor release (1.30, 1.31, 1.32, and so on) is produced, tagged and supported by the open source project itself, with no separate vendor-only stable stream |
| Where supported, signed binaries come from | A vendor distribution; Buoyant Enterprise for Linkerd (BEL) is the primary one, free for individuals and organizations under 50 employees, paid above that for production use | The open source releases themselves; several vendors also offer managed or supported distributions, but using upstream Istio in production needs no vendor relationship |
| CNI requirement | None required; works with iptables redirect or an optional CNI plugin | Ambient mode requires its own CNI plugin; sidecar mode does not |

Pick Linkerd when the resource cost and configuration surface of a general-purpose proxy are the problem you are solving, when your routing needs stop at weighted splits, retries and timeouts, and when you are comfortable running the open source project's edge releases directly, building from source, or paying for a vendor distribution for signed, support-backed binaries. Pick Istio when you need Envoy's L7 depth (WASM, header manipulation, fault injection, a large ecosystem of Envoy-based tooling), when ambient mode's per-node proxy matters at your cluster's scale, or when running every release directly from the open source project, with no separate stable-versus-edge distinction, matters more than proxy footprint. Running both is uncommon and not a supported combination; choose one mesh per cluster.

## When It Breaks

### Proxy Not Injected

Symptom: a pod in a labeled namespace starts with no `linkerd-proxy` container. Likely causes, in order: the pod was already running before you labeled the namespace, the namespace or pod carries an explicit `linkerd.io/inject: disabled` annotation that overrides the namespace label, or the proxy-injector webhook itself is unhealthy. Check the webhook:

```console
$ kubectl get pods -n linkerd -l linkerd.io/control-plane-component=proxy-injector
```

Restart the workload to trigger injection, remove a conflicting `disabled` annotation, or fix the webhook and retry.

### `linkerd check` Fails on Certificate Expiry

Symptom: `linkerd check` reports the issuer certificate or trust anchor is expired or expiring soon. Cause: the one-year validity you set at install has run out, or is about to. This is not an application outage yet; existing connections keep working on their already-issued leaf certificates until those also expire. Generate a new issuer certificate from the same trust anchor and run the Helm upgrade in [Rotate Trust](#rotate-trust) before the deadline, not after.

### Connection Between Two Meshed Pods Reports `tls="false"`

Symptom: `linkerd viz stat` or `linkerd viz tap` shows plaintext between two pods you expected to be meshed. Likely causes: one of the two pods is not actually injected, one pod's proxy has not yet reached the control plane to get its first certificate, or you are reading traffic to or from a third, unmeshed hop in the path. Confirm both pods carry the `linkerd-proxy` container and that both pass `linkerd check --proxy`.

### A Request Fails Only Through the Mesh, Not Direct to the Pod

Symptom: `curl` to the pod's address succeeds; the same request through the Service or an `HTTPRoute` fails or times out. Likely causes: a timeout or retry annotation set too aggressively for the real response time, an `HTTPRoute` whose `backendRefs` point at the wrong Service or port, or an `AuthorizationPolicy` that does not list the caller. List the policy objects in the namespace and compare them against the caller's identity:

```console
$ kubectl get authorizationpolicy,server -n <namespace>
```

Loosen the timeout, fix the route, or add the caller to the authorization policy.

### Upgrade Leaves Proxies on Two Versions

Symptom: after an upgrade, `linkerd check --proxy` warns that proxies are running more than one version. Cause: an upgraded control plane does not touch already-running sidecars; only a pod restart re-injects the current proxy. Roll every Deployment in the mesh and re-run the check.

### CLI and Control Plane Versions Do Not Match

Symptom: `linkerd check` warns about a version mismatch between the CLI and the control plane. Cause: you installed the control plane with one edge release and later downloaded a different edge release of the CLI, or vice versa. Set `LINKERD2_VERSION` to the exact release you installed and reinstall the CLI, or upgrade the control plane to match the CLI you have.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `linkerd check --pre` | Verify a cluster before installing |
| `linkerd check` | Verify the control plane |
| `linkerd check --proxy` | Verify the control plane and every injected proxy |
| `linkerd install --crds \| kubectl apply -f -` | Generate and apply the CRDs (CLI path) |
| `linkerd install \| kubectl apply -f -` | Generate and apply the control plane (CLI path) |
| `linkerd viz install \| kubectl apply -f -` | Install the metrics and dashboard extension |
| `kubectl annotate namespace <ns> linkerd.io/inject=enabled` | Mesh every new pod in a namespace |
| `kubectl get deploy <d> -n <ns> -o yaml \| linkerd inject - \| kubectl apply -f -` | Mesh one workload without labeling its namespace |
| `linkerd viz stat deploy -n <ns>` | Golden metrics (success rate, RPS, latency) per workload |
| `linkerd viz tap deploy/<d> -n <ns>` | Live per-request view |

| Setting | Default | Meaning |
| --- | --- | --- |
| Leaf (workload) certificate validity | 24 hours | Rotated automatically by the proxy and `identity`; never managed by hand |
| Issuer certificate validity (install default) | As set at creation; the install examples here use 8,760 hours (one year) | Must be rotated manually before expiry |
| `linkerd.io/inject` | Unset (not injected) | Set `enabled` on a namespace or pod to mesh it, `disabled` to override a namespace label |

## Sources

- [Linkerd releases and versions](https://linkerd.io/releases): the edge release cadence, versioning scheme (`edge-y.m.n`) and what changed in 2.15.
- [How Linkerd licensing actually works](https://www.buoyant.io/articles/how-linkerd-licensing-actually-works-apache-2-0-edge-releases-and-what-bel-pays-for): the Apache 2.0 license, what edge releases are, and what Buoyant Enterprise for Linkerd adds.
- [CNCF announces Linkerd graduation](https://www.cncf.io/announcements/2021/07/28/cloud-native-computing-foundation-announces-linkerd-graduation/): the 2021-07-28 graduation date and criteria.
- [Install Linkerd with Helm](https://linkerd.io/2.18/tasks/install-helm/): the certificate generation steps, `linkerd-crds` and `linkerd-control-plane` chart installation order and values.
- [Getting started](https://linkerd.io/2.18/getting-started/): the CLI install script, `linkerd check --pre`, and the CLI installer flow.
- [Automatic mTLS](https://linkerd.io/2.18/features/automatic-mtls/): how `identity` issues and rotates workload certificates, and external CA integration with cert-manager and Vault.
- [Linkerd CLI reference](https://linkerd.io/2.18/reference/cli/): every top-level CLI subcommand, including `install`, `check`, `inject`, `viz` and `upgrade`.
- [Retries and timeouts](https://linkerd.io/2.18/features/retries-and-timeouts/): the `retry.linkerd.io` and `timeout.linkerd.io` Service annotations and retry budgets.
- [Linkerd and the Kubernetes Gateway API](https://linkerd.io/2.18/features/httproute/): using `HTTPRoute` for internal traffic splitting.
- [Helm chart repository index](https://helm.linkerd.io/edge/index.yaml): the published chart versions and app versions this manual pins.
- [Istio ambient mode](https://istio.io/latest/docs/ambient/architecture/): the ztunnel and waypoint architecture this manual compares Linkerd against in [Choosing Linkerd](#choosing-linkerd).
