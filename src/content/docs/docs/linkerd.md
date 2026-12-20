---
title: "Linkerd Field Manual"
description: "Install Linkerd, inject the proxy, prove mutual TLS by default, route and retry traffic, read the golden metrics, and choose it against Istio."
sidebar:
  label: "Linkerd"
  order: 13
---

Download the [Linkerd PDF](/field-manuals/linkerd.pdf) for offline use, the [EPUB](/field-manuals/epub/linkerd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#linkerd-field-manual).

## About This Manual

This manual installs Linkerd, adds workloads to the mesh, configures traffic policy and diagnoses failures. It also covers certificate rotation and upgrades; multicluster deployments and custom extensions are outside its scope. You need administrator access to a Kubernetes cluster and familiarity with Pods, Deployments and ServiceAccounts ([the Kubernetes Field Manual](/docs/kubernetes/)) and with certificate chains ([the mTLS and X.509 Field Manual](/docs/mtls_x509/)). When something fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against the Linkerd open source project's **edge-26.12.3** release (published 2026-12-11), the matching `linkerd` CLI, and the official **linkerd-crds** and **linkerd-control-plane** Helm charts at **chart version 2026.12.3**. Since February 2024 (Linkerd 2.15), the open source project publishes only "edge" releases and no "stable" releases; [Choosing Linkerd](#choosing-linkerd) explains what that means for a production install. Every command, flag and CRD field was checked against the official Linkerd documentation on 2026-12-12. Linkerd is a Cloud Native Computing Foundation (CNCF) **graduated** project, the highest of the foundation's three maturity levels (sandbox, incubating, graduated). It graduated on 2021-07-28. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders such as `<namespace>`.

## Purpose and Scope

A service mesh moves networking jobs that every service needs (encryption, identity, retries, timeouts and per-request metrics) out of application code and into a proxy that runs beside each workload. [The Istio Field Manual](/docs/istio/) covers that idea in depth. Linkerd is the other CNCF graduated mesh. It solves the same problem with fewer features and less configuration.

Linkerd has two parts, and you meet both in every diagnosis:

| Part | What It Does |
| --- | --- |
| Control plane | Three Deployments in the `linkerd` namespace. `linkerd-destination` tells proxies where services are and which routing and authorization rules apply. `linkerd-identity` is the certificate authority (CA) that issues each proxy its workload certificate. `linkerd-proxy-injector` is a mutating admission webhook: it adds the proxy to each new pod as Kubernetes creates the pod. |
| Data plane proxy | `linkerd2-proxy`, a small proxy written in Rust only for Linkerd. It runs as a sidecar (an extra container) in every meshed pod and intercepts the pod's TCP traffic, except on ports you configure it to skip. A "meshed" pod is a pod that has this proxy. |

Linkerd does not use Envoy, the general-purpose proxy that Istio uses. Linkerd's proxy understands HTTP/1.1, HTTP/2, gRPC and raw TCP well enough to retry, time out and report on them, and little else. Its extension surface is narrower than Envoy's, so you have less configuration to review. Measure CPU, memory and latency with your own workload and features before you rank it against another proxy. The cost of the narrow surface is that you cannot extend it: there are no WebAssembly (WASM) plugins and no filter chain to program. [Choosing Linkerd](#choosing-linkerd) compares the two meshes directly.

Here is a concrete example. You add the annotation `linkerd.io/inject: enabled` to a namespace and restart a Deployment in it. The proxy-injector adds a `linkerd-proxy` container to each new pod. From then on, the proxy intercepts the pod's TCP traffic. Ports listed in the `config.linkerd.io/skip-inbound-ports` and `config.linkerd.io/skip-outbound-ports` annotations bypass it. The proxy gets a short-lived certificate from `linkerd-identity`, encrypts each connection that passes through it and through another meshed pod's proxy with mutual TLS (mTLS, where both ends prove their identity with a certificate), and records each request's latency and result. Check the traffic paths your application uses, including any skipped ports, before you treat the pod as fully covered. The application code does not change. This is Linkerd's central idea: encryption and metrics are on by default, with nothing to configure.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/linkerd-light.svg" alt="A Linkerd mesh in three lanes: the control plane, the meshed namespace, and an unmeshed client. In the control plane, the Kubernetes API server calls linkerd-proxy-injector, a mutating admission webhook, each time it creates a pod, and the injector adds the linkerd-proxy sidecar. linkerd-destination watches the API server. In the meshed namespace, the web pod and the api pod each hold an app container and a linkerd-proxy. The web pod's proxy dials linkerd-identity for a 24 hour workload certificate tied to its ServiceAccount, and dials linkerd-destination for service discovery, routes and authorization policy; the api pod's proxy does the same. One call: 1, the web app talks plaintext to its own proxy. 2, that proxy carries the call over mutual TLS to the api pod's proxy. 3, the api proxy hands it to the api app. An unmeshed client can still reach the api proxy in plaintext until a Server and AuthorizationPolicy forbid it." width="760" height="566" loading="lazy" />
  <img class="fig-d" src="/diagrams/linkerd-dark.svg" alt="" aria-hidden="true" width="760" height="566" loading="lazy" />
  <figcaption>The red path is one call: the web app talks plaintext to its own proxy, and only the two proxies speak mTLS. Every proxy dials linkerd-identity for its certificate and linkerd-destination for routes and policy, and an unmeshed client still gets through in plaintext until a Server forbids it.</figcaption>
</figure>

Three objects appear in the rest of the manual:

- A **ServiceAccount** is the Kubernetes identity that Linkerd ties a workload certificate to. Two pods with the same ServiceAccount share one mesh identity.
- A **Server** is a Linkerd custom resource that names one port on a set of pods. It is the thing that authorization rules protect.
- An **AuthorizationPolicy** is a Linkerd custom resource that names which clients may reach a Server.

By default, Linkerd allows all traffic: any client, meshed or not, can reach a meshed pod. When you create a Server for a port, Linkerd denies all traffic to that port except from clients that an AuthorizationPolicy allows. [Restrict Which Workloads Can Call a Service](#restrict-which-workloads-can-call-a-service) shows both objects.

## Deploy Linkerd

Linkerd's control plane runs only on Kubernetes. `linkerd-identity` and `linkerd-destination` read Kubernetes objects and issue certificates tied to ServiceAccounts, and there is no standalone binary for other platforms. Docker Compose does not apply. The project also ships no hand-maintained plain YAML: both supported install paths, Helm and the `linkerd` CLI, generate the manifests for you. Besides the `linkerd` CLI, you need `kubectl`, `helm` if you install with Helm, and the `step` CLI to create certificates. Prepare the cluster first, then pick one path.

### Prepare the Cluster

Both install paths need the `linkerd` CLI to check the cluster, and both need the Kubernetes Gateway API custom resource definitions (CRDs). Linkerd uses the Gateway API's `HTTPRoute` resource for routing and authorization, and the `linkerd-crds` chart does not install them by default (its `installGatewayAPI` value is `false`).

The project's install script fetches the latest edge release by default. To pin the release this manual uses, set `LINKERD2_VERSION` first:

```console
$ export LINKERD2_VERSION=edge-26.12.3
```

Download and install the CLI:

```console
$ curl --proto '=https' --tlsv1.2 -sSfL https://run.linkerd.io/install-edge | sh
```

Add the CLI to your shell's path:

```console
$ export PATH=$HOME/.linkerd2/bin:$PATH
```

Check whether the Gateway API CRDs are already installed. The command prints the Gateway API bundle version, or a `NotFound` error when the CRDs are missing:

```console
$ kubectl get crds/httproutes.gateway.networking.k8s.io -o "jsonpath={.metadata.annotations.gateway\.networking\.k8s\.io/bundle-version}"
```

If they are missing, install the standard channel of the Gateway API. The Linkerd documentation lists Gateway API versions 1.2.1 to 1.5.1 as supported for Linkerd 2.20, the latest major version, and its install command uses v1.5.1. If the cluster already has a version outside that range, change it before you install Linkerd:

```console
$ kubectl apply -f https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.5.1/standard-install.yaml
```

Run the pre-install checks. They find a missing permission or an unsupported Kubernetes version before you change the cluster:

```console
$ linkerd check --pre
```

### On Kubernetes With Helm

Choose Helm when you manage the rest of your cluster with Helm, want `helm upgrade` for later changes, or need the same values across several environments. The Linkerd project publishes the official charts, `linkerd-crds` and `linkerd-control-plane`, in its [edge Helm repository](https://helm.linkerd.io/edge). [The Helm manual](/docs/helm/) covers Helm itself.

Add the chart repository:

```console
$ helm repo add linkerd-edge https://helm.linkerd.io/edge
```

Update your local chart index:

```console
$ helm repo update
```

A Helm install does not create certificates for you. You create two first. The **trust anchor** is the root certificate that every proxy trusts. The **issuer certificate** is an intermediate CA certificate, signed by the trust anchor, that `linkerd-identity` uses to sign each workload certificate. The `step` CLI, covered in [the mTLS and X.509 Field Manual](/docs/mtls_x509/#issuing-through-step-ca), creates both.

Create the trust anchor certificate and key:

```console
$ step certificate create root.linkerd.cluster.local ca.crt ca.key --profile root-ca --no-password --insecure
```

Create the issuer certificate and key, signed by the trust anchor and valid for one year (8760 hours):

```console
$ step certificate create identity.linkerd.cluster.local issuer.crt issuer.key --profile intermediate-ca --not-after 8760h --no-password --insecure --ca ca.crt --ca-key ca.key
```

Install the CRDs chart first. The control plane chart needs Linkerd's CRDs to exist before it installs:

```console
$ helm install linkerd-crds linkerd-edge/linkerd-crds --version 2026.12.3 -n linkerd --create-namespace
```

Install the control plane chart. Pass the trust anchor and issuer files with `--set-file`, so that no key is written into a values file:

```console
$ helm install linkerd-control-plane linkerd-edge/linkerd-control-plane --version 2026.12.3 -n linkerd --set-file identityTrustAnchorsPEM=ca.crt --set-file identity.issuer.tls.crtPEM=issuer.crt --set-file identity.issuer.tls.keyPEM=issuer.key
```

Confirm that every component is healthy:

```console
$ linkerd check
```

Keep any other settings you change in a values file, for example `values.yaml`, and pass it with `-f values.yaml` on every install and upgrade. The later commands in this manual include `-f values.yaml`; leave it out if you keep no custom settings. A setting that people often change is `proxy.resources`, the CPU and memory requests and limits that Linkerd gives every proxy. Raise it when your workloads handle high request rates. The two `identity.issuer.tls` values are the ones you replace when the issuer certificate nears expiry; [Rotate Certificates](#rotate-certificates) covers that.

### With the `linkerd` CLI Installer

Choose the CLI installer for a lab, or when you want one tool for install, upgrade and diagnosis. It renders the same kind of manifests as Helm. If you do not supply certificates, it creates a trust anchor and issuer for you.

Render and apply the CRDs:

```console
$ linkerd install --crds | kubectl apply -f -
```

Render and apply the control plane. Without certificate flags, this creates one certificate that serves as both the trust anchor and the issuer, and it expires after 365 days. That is fine for a lab and wrong for a cluster you intend to keep:

```console
$ linkerd install | kubectl apply -f -
```

Confirm that every component is healthy, the same check that follows a Helm install:

```console
$ linkerd check
```

Treat either path as a lab starting point. Before you rely on an install, decide who renews the certificates (see [Rotate Certificates](#rotate-certificates)), size `proxy.resources` from a real workload, and read [Choosing Linkerd](#choosing-linkerd) for what edge releases mean for the binaries you run. When you move past a lab trust anchor, keep the issuer key out of Git; [the Secrets manual](/docs/secrets/) covers where it belongs instead.

## Inject the Proxy

A control plane with no meshed workloads encrypts nothing. Injection adds the Linkerd proxy to a pod. You can inject a whole namespace or one workload at a time.

Linkerd uses an annotation, not a label, to mark what to inject. Annotate a namespace so that every pod created in it from now on gets the proxy:

```console
$ kubectl annotate namespace <namespace> linkerd.io/inject=enabled
```

The webhook injects pods only when Kubernetes creates them, so pods that already run in that namespace stay unmeshed until they restart. Restart a Deployment to inject its pods:

```console
$ kubectl rollout restart deployment -n <namespace> <deployment>
```

To inject one workload without annotating its namespace, pipe its manifest through `linkerd inject` and apply the result. By default, `linkerd inject` only adds the `linkerd.io/inject: enabled` annotation to the pod template. The webhook then adds the proxy when the new pods start. (`linkerd inject --manual` writes the proxy container into the manifest instead, but then the webhook ignores the pod and Linkerd's configuration annotations do not apply.)

```console
$ kubectl get deploy <deployment> -n <namespace> -o yaml | linkerd inject - | kubectl apply -f -
```

Confirm that a pod is meshed by listing its container names. In this release, Linkerd adds the proxy as a Kubernetes native sidecar, which appears in the pod's `initContainers` list, not in `containers`. A meshed pod shows `linkerd-proxy` on the first line of output. It also shows `linkerd-init`, the container that redirects the pod's traffic to the proxy, unless you use the Linkerd CNI plugin:

```console
$ kubectl get pod -n <namespace> <pod> -o jsonpath='{.spec.initContainers[*].name}{"\n"}{.spec.containers[*].name}{"\n"}'
```

Check the proxies. This also confirms that each proxy reached the control plane and holds a current certificate:

```console
$ linkerd check --proxy
```

## See Traffic With the Viz Extension

Once workloads are meshed, you want to see their traffic. The control plane alone does not store metrics. The `linkerd-viz` extension adds that: a Prometheus instance for mesh metrics, a dashboard, and the `linkerd viz` CLI commands. The next section uses it to prove mTLS, so install it now.

Install the extension with the CLI's manifest generator:

```console
$ linkerd viz install | kubectl apply -f -
```

Confirm that it is healthy:

```console
$ linkerd viz check
```

Linkerd's **golden metrics** are the three numbers that tell you whether a service is healthy: success rate (the share of requests that did not fail), request rate in requests per second (RPS), and latency at the 50th, 95th and 99th percentiles. Show them for every meshed Deployment in a namespace:

```console
$ linkerd viz stat deploy -n <namespace>
```

Watch live requests to one workload. This helps when a problem comes and goes and you need to see it happen:

```console
$ linkerd viz tap deploy/<deployment> -n <namespace>
```

The viz extension's Prometheus keeps data for 6 hours by default (`storage.tsdb.retention.time: 6h` in the chart values) and is not a long-term metrics store. Scrape or federate the same series into the metrics stack you keep for everything else. [The Prometheus manual](/docs/prometheus/#federation-and-remote-write) covers federation, remote write and retention, and [the Observability manual](/docs/observability/) covers alerting.

## Prove Mutual TLS Is Working

Linkerd's proxies encrypt and authenticate connections between meshed pods automatically, with no policy needed to turn it on. Do not assume it works; prove it with the viz extension.

List the connections between Deployments in a namespace. The `SECURED` column shows a check mark for each connection that uses mTLS:

```console
$ linkerd viz edges deployment -n <namespace>
```

The output has the columns `SRC`, `DST`, `SRC_NS`, `DST_NS` and `SECURED`. A row with no check mark means at least one side is not meshed.

For a per-request view, tap a workload and read the `tls` field on each line:

```console
$ linkerd viz tap deploy/<deployment> -n <namespace>
```

A request between two meshed pods shows `tls=true`. A request from an unmeshed client, such as a kubelet health check, shows `tls=no_tls_from_remote`. Linkerd does not block plaintext by default. It encrypts only the connections where both ends are meshed, and accepts plaintext from unmeshed clients until an authorization rule forbids it.

Each workload's identity comes from its Kubernetes ServiceAccount, not its pod name or address. For example, every pod that runs as ServiceAccount `web` in namespace `shop` presents the identity `web.shop.serviceaccount.identity.linkerd.cluster.local`. If you change a pod's ServiceAccount, you change what it can authenticate as. This works like a [Cilium identity](/docs/cilium/#purpose-and-scope), which changes when a pod's labels change.

`linkerd-identity` issues each proxy a workload certificate that expires after 24 hours, and the proxy renews it automatically with no restart. You never touch these certificates by hand. The trust anchor and issuer certificate are the credentials you do manage; [Rotate Certificates](#rotate-certificates) covers them.

## Restrict Which Workloads Can Call a Service

mTLS tells each side who the other is. Authorization uses that identity to decide who may call whom. For example, you can allow only the `web` ServiceAccount to call the `api` pods on port 8080 and reject every other caller.

You need two objects. The Server names the port to protect. Save this as `api-server.yaml`:

```yaml
apiVersion: policy.linkerd.io/v1beta3
kind: Server
metadata:
  name: api-http
  namespace: <namespace>
spec:
  podSelector:
    matchLabels:
      app: api
  port: 8080
```

The port must appear in the pods' `ports` list, by number or by name. As soon as this Server exists, Linkerd denies every request to that port that no AuthorizationPolicy allows, including requests from other meshed clients. Linkerd still allows the kubelet's liveness and readiness probes automatically, as long as no route resource (`HTTPRoute` or `GRPCRoute`) is attached to the Server.

This Server enforces default deny at once, which suits a lab. For a live service, add `accessPolicy: audit` to its `spec` before you apply it. In audit mode, Linkerd logs and counts the requests it would deny but still lets them through. Apply the authorization and the Server, inspect the audit results for every legitimate caller, and then remove the field to enforce the default `deny`.

The AuthorizationPolicy names the allowed client. Save this as `api-policy.yaml`:

```yaml
apiVersion: policy.linkerd.io/v1alpha1
kind: AuthorizationPolicy
metadata:
  name: api-from-web
  namespace: <namespace>
spec:
  targetRef:
    group: policy.linkerd.io
    kind: Server
    name: api-http
  requiredAuthenticationRefs:
    - name: web
      kind: ServiceAccount
```

Apply the policy first, so that the allowed client is never blocked:

```console
$ kubectl apply -f api-policy.yaml
```

Apply the Server:

```console
$ kubectl apply -f api-server.yaml
```

Show which requests each authorization allows, and how many it rejects. In audit mode, enforce only when this shows no unexpected unauthorized requests:

```console
$ linkerd viz authz -n <namespace> deploy/api
```

If you later attach an `HTTPRoute` to the Server, for example to authorize clients by request path, Linkerd stops allowing probes automatically. Then add a route and an authorization for the probe paths too, or the probes fail and Kubernetes restarts the pods. The [Restricting access to services](https://linkerd.io/2-edge/tasks/restricting-access/) task in the Linkerd documentation shows that setup.

## Route and Retry Traffic

Linkerd routes HTTP traffic between internal services with the Kubernetes Gateway API's `HTTPRoute`, the same resource that [Istio](/docs/istio/#ingress-with-the-kubernetes-gateway-api) and [Cilium](/docs/cilium/) use for ingress. Here, the route attaches to a Service instead of to a gateway at the edge of the cluster.

This `HTTPRoute` sends 90 percent of the traffic for the `web` Service to the `web` backend and 10 percent to a `web-canary` backend. The `parentRefs` field names the Service that the route attaches to. Save it as `split.yaml`:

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

You set retries and timeouts with annotations that the proxy reads. Put them on the Service, or on an `HTTPRoute` to override the Service's values for that route. First check for a ServiceProfile, the older Linkerd resource for per-route settings, for the destination Service. A matching ServiceProfile takes precedence: proxies ignore these annotations and any `HTTPRoute` for that Service while it exists. Migrate its routing and retry behavior deliberately, and remove it once the equivalent Gateway API configuration is tested. Retry only idempotent requests, which have the same effect when sent twice, such as a GET that reads data. Never retry a request that is not safe to repeat, such as one that charges a payment. A retry annotation on a Service applies to every request to that Service, so put it on the Service only when all of its requests are safe to repeat. Otherwise, put it on an `HTTPRoute` that matches only the safe requests.

Retry requests that fail with a 5xx status code:

```console
$ kubectl annotate service web -n <namespace> retry.linkerd.io/http=5xx
```

The proxy retries each failed request once by default. Set `retry.linkerd.io/limit` to change the number of retries. The proxy never retries a request whose body is larger than 64 KiB. Retries happen on the client side, in the calling pod's proxy. When a route has several backends, such as the 90/10 split above, each retry can go to a different backend.

Set a timeout for the whole request, as a duration with a unit:

```console
$ kubectl annotate service web -n <namespace> timeout.linkerd.io/request=300ms
```

Each retry adds load to a backend that may already be failing. Watch `linkerd viz stat` before and after you add a retry annotation: the success rate should rise, and the request rate to the backend should rise by no more than the retry limit allows.

## Rotate Certificates

You now have a working mesh. The trust anchor and issuer certificate that you created at install are the only parts of Linkerd's mTLS that do not renew themselves, so plan for both. `linkerd check` warns when either one is valid for less than 60 days. For background on certificate chains and rotation, see [Rotating Trust Without an Outage](/docs/mtls_x509/#rotating-trust-without-an-outage) in the mTLS manual.

### Rotate the Issuer Certificate

The issuer certificate expires on the date you set when you created it (8760 hours, one year, in the commands above). This procedure needs the trust anchor key (`ca.key`) that you created with `step`. If you installed with the CLI and let it create the certificates, one certificate serves as both anchor and issuer, so follow [Rotate the Trust Anchor](#rotate-the-trust-anchor) instead and create your own anchor and issuer there.

Before the issuer expires, create a new issuer certificate and key, signed by the same trust anchor:

```console
$ step certificate create identity.linkerd.cluster.local issuer-new.crt issuer-new.key --profile intermediate-ca --not-after 8760h --no-password --insecure --ca ca.crt --ca-key ca.key
```

Give the new issuer to the running control plane. Pass your values file too: when you give `helm upgrade` any `--set` or `-f` option, Helm resets every setting you leave out to the chart default (see [Values Lost or Old Values Reappear](/docs/helm/#values-lost-or-old-values-reappear) in the Helm manual):

```console
$ helm upgrade linkerd-control-plane linkerd-edge/linkerd-control-plane --version 2026.12.3 -n linkerd -f values.yaml --set-file identityTrustAnchorsPEM=ca.crt --set-file identity.issuer.tls.crtPEM=issuer-new.crt --set-file identity.issuer.tls.keyPEM=issuer-new.key
```

If you installed with the CLI and supplied your own certificates, give the new issuer to the control plane with `linkerd upgrade` instead:

```console
$ linkerd upgrade --identity-issuer-certificate-file=issuer-new.crt --identity-issuer-key-file=issuer-new.key | kubectl apply -f -
```

Confirm that `linkerd-identity` loaded the new issuer. Look for an `IssuerUpdated` event:

```console
$ kubectl get events --field-selector reason=IssuerUpdated -n linkerd
```

Proxies receive certificates from the new issuer when they next renew, within 24 hours. To switch them now, restart the meshed workloads:

```console
$ kubectl rollout restart deployment -n <namespace>
```

Confirm that every proxy is healthy and no expiry warning remains:

```console
$ linkerd check --proxy
```

### Rotate the Trust Anchor

Rotating the trust anchor, the root that every proxy trusts, takes more steps. A proxy that trusts only the old anchor rejects certificates signed under the new one. So you first make every proxy trust both anchors, then move to a new issuer, then remove the old anchor. In short:

1. Save the current anchor from the `linkerd-identity-trust-roots` ConfigMap.
2. Create a new anchor with `step certificate create`, the same way as at install.
3. Combine both anchors into one file, `bundle.crt`, with `step certificate bundle`.
4. Install the bundle. With Helm, run the issuer `helm upgrade` command from the previous section with `identityTrustAnchorsPEM=bundle.crt` and your current issuer files. With the CLI, run `linkerd upgrade --identity-trust-anchors-file=bundle.crt | kubectl apply -f -`. Restart the meshed workloads, and wait until the `data plane proxies certificate match CA` check in `linkerd check --proxy` passes.
5. Create a new issuer signed by the new anchor (`--ca ca-new.crt --ca-key ca-new.key` in the `step` command), and install it as in the previous section. With Helm, keep `identityTrustAnchorsPEM=bundle.crt` in that command. Confirm the `IssuerUpdated` event and restart the workloads again.
6. Remove the old anchor by installing the new anchor alone: `identityTrustAnchorsPEM=ca-new.crt` with Helm, or `linkerd upgrade --identity-trust-anchors-file=ca-new.crt | kubectl apply -f -` with the CLI. Restart the workloads and run `linkerd check --proxy`.

The first three steps use these commands. Save the current trust anchor to a file. Certificates are not secret, so reading them from the cluster is safe:

```console
$ kubectl -n linkerd get cm linkerd-identity-trust-roots -o=jsonpath='{.data.ca-bundle\.crt}' > original-trust.crt
```

Create the new trust anchor certificate and key. Store the new key as carefully as the old one; you need it to sign every future issuer:

```console
$ step certificate create root.linkerd.cluster.local ca-new.crt ca-new.key --profile root-ca --no-password --insecure
```

Combine the new anchor and the current anchor into one bundle:

```console
$ step certificate bundle ca-new.crt original-trust.crt bundle.crt
```

Practice the full procedure on a disposable cluster first. Never let the trust anchor or the issuer expire while a rotation is in progress. Use cert-manager to automate issuer renewal; [the cert-manager Field Manual](/docs/cert_manager/) covers cert-manager, and the Linkerd documentation describes the setup. Keep a separate plan for trust anchor rotation and distribution: automating the issuer does not replace the trust bundle transition described above.

## Upgrade Linkerd

Linkerd changes often, so upgrades are routine. The open source project publishes edge releases weekly or close to weekly, so each upgrade moves you to a recent build rather than a long-tested minor version. Before you upgrade, read that release's notes in the [Linkerd releases](https://linkerd.io/releases/) list and keep the previous release's Helm values or rendered manifests so that you can compare or roll back.

Confirm that the current install is healthy before you change it. (Do not use `linkerd check --pre` here; it is for a cluster with no Linkerd installed.)

```console
$ linkerd check
```

Upgrade the CLI first, with the same install script you used at install. Set `LINKERD2_VERSION` to the target release to pin it:

```console
$ curl --proto '=https' --tlsv1.2 -sSfL https://run.linkerd.io/install-edge | sh
```

Upgrade the control plane next. Upgrade the CRDs first, then the control plane, the same order as the install. Use the commands for the path you installed with.

### Upgrade a Helm Install

Update your local chart index:

```console
$ helm repo update
```

Upgrade the CRDs chart:

```console
$ helm upgrade linkerd-crds linkerd-edge/linkerd-crds --version <new-chart-version> -n linkerd
```

Upgrade the control plane chart, with your values file and the current certificate files:

```console
$ helm upgrade linkerd-control-plane linkerd-edge/linkerd-control-plane --version <new-chart-version> -n linkerd -f values.yaml --set-file identityTrustAnchorsPEM=ca.crt --set-file identity.issuer.tls.crtPEM=issuer.crt --set-file identity.issuer.tls.keyPEM=issuer.key
```

### Upgrade a CLI Install

Render and apply the new CRDs:

```console
$ linkerd upgrade --crds | kubectl apply -f -
```

Render and apply the new control plane:

```console
$ linkerd upgrade | kubectl apply -f -
```

Remove objects that the new release no longer uses:

```console
$ linkerd prune | kubectl delete -f -
```

### Upgrade the Proxies

An upgraded control plane does not change the proxies that already run. Pods are immutable in Kubernetes, so a pod keeps the proxy version it was injected with until it restarts. Restart the meshed workloads in each namespace:

```console
$ kubectl rollout restart deployment -n <namespace>
```

Confirm that every proxy now runs the same version as the control plane:

```console
$ linkerd check --proxy
```

## Operate Disconnected

Some sites lose their network link for hours or days. On such a site, the first thing to fail is a proxy that cannot reach `linkerd-identity` to renew its 24-hour workload certificate, if the control plane runs on the far side of the link. Run the control plane locally at every site that must keep working while cut off. Linkerd has no feature that lets proxies renew certificates without reaching `linkerd-identity`.

Test a disconnection on purpose before you rely on it:

1. Mesh two workloads on a lab cluster and confirm that `linkerd viz edges` shows them as secured.
2. Block the control plane's Service addresses with a firewall rule you can remove, and leave pod-to-pod traffic open.
3. Watch what happens. Existing connections and certificates already issued keep working until they expire. A pod created during the outage, or a proxy whose 24-hour certificate expires during it, cannot get a certificate until `linkerd-identity` is reachable again.
4. Record how long the test outage ran compared with the 24-hour certificate lifetime.
5. Remove the rule and confirm that every proxy has a current certificate with `linkerd check --proxy`.

If you install from a private registry on a disconnected site, mirror the images the rendered manifests reference before you install or upgrade.

## Failure Modes and Fixes

Start most diagnoses with `linkerd check`, then `linkerd check --proxy`. Each failed check prints a hint and a link to the matching entry in the Linkerd documentation.

### Pod Starts Without the Proxy

Symptom: a pod in an annotated namespace has no `linkerd-proxy` container in either `initContainers` or `containers`. Likely causes, in order:

1. The pod was already running before you annotated the namespace. The webhook injects only new pods.
2. The pod or its workload carries `linkerd.io/inject: disabled`, which overrides the namespace annotation.
3. The namespace has a label instead of an annotation. `kubectl label` does not enable injection.
4. The proxy-injector webhook is unhealthy.

Check the proxy-injector pods:

```console
$ kubectl get pods -n linkerd -l linkerd.io/control-plane-component=proxy-injector
```

Show the namespace's annotations, to check that injection is enabled with an annotation (cause 3):

```console
$ kubectl get namespace <namespace> -o jsonpath='{.metadata.annotations}'
```

Show the pod's annotations, to look for `linkerd.io/inject: disabled` (cause 2):

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.metadata.annotations}'
```

Show the workload's pod-template annotations, which set the annotation on every new pod:

```console
$ kubectl get deployment <deployment> -n <namespace> -o jsonpath='{.spec.template.metadata.annotations}'
```

Fix: restart the workload, remove a conflicting `disabled` annotation, replace a label with an annotation, or fix the webhook and then restart the workload.

### `linkerd check` Warns That a Certificate Expires Soon

Symptom: `linkerd check` reports that the issuer certificate or the trust anchor is expired, or is valid for less than 60 days. Cause: the validity period you set at creation is running out. If the warning is about expiry soon, nothing is broken yet: existing workload certificates keep working until they expire. Once the issuer expires, proxies cannot renew their certificates, and meshed traffic fails within 24 hours. Fix: follow [Rotate the Issuer Certificate](#rotate-the-issuer-certificate), or [Rotate the Trust Anchor](#rotate-the-trust-anchor) if the anchor is the one expiring, before the deadline.

### Connection Between Two Pods Is Not Secured

Symptom: `linkerd viz edges` shows no check mark in `SECURED`, or `linkerd viz tap` shows `tls=no_tls_from_remote`, between two pods you expect to be meshed. Likely causes: one of the pods is not injected, one proxy has not yet received its first certificate, or the traffic comes from a third, unmeshed client such as a health check. Confirm that both pods show `linkerd-proxy` (see [Inject the Proxy](#inject-the-proxy)), then check both proxies:

```console
$ linkerd check --proxy -n <namespace>
```

Fix: restart the unmeshed workload so that the webhook injects it.

### Requests Fail Through the Mesh but Work Direct to the Pod

Symptom: a request to the pod's address succeeds, but the same request through the Service or an `HTTPRoute` fails or times out. Likely causes: a timeout annotation shorter than the real response time, an `HTTPRoute` whose `backendRefs` name the wrong Service or port, or a Server that has no AuthorizationPolicy for the caller. List the policy objects in the namespace and compare them with the caller's ServiceAccount:

```console
$ kubectl get server,authorizationpolicy,httproute -n <namespace>
```

Fix: raise the timeout, correct the route, or add the caller to the AuthorizationPolicy.

### Requests Are Denied After You Create a Server

Symptom: right after you apply a Server, or attach an `HTTPRoute` to one, requests to its port fail, often with HTTP 403 or gRPC `PermissionDenied`, or the pods' health probes start to fail. Likely causes: a Server denies all traffic that no AuthorizationPolicy allows, and once a route is attached to the Server, that includes the kubelet's probes. Show which requests are unauthorized:

```console
$ linkerd viz authz -n <namespace> deploy/<deployment>
```

Fix: add an AuthorizationPolicy for each legitimate caller, and for the probe paths if a route is attached to the Server, or set `accessPolicy: audit` on the Server while you find all the callers. See [Restrict Which Workloads Can Call a Service](#restrict-which-workloads-can-call-a-service).

### HTTPRoute Is Rejected or Has No Effect

Symptom: `kubectl apply` of an `HTTPRoute` fails with `no matches for kind "HTTPRoute"`, or the route applies but the traffic split, retry or timeout does not happen. Likely causes: the Gateway API CRDs are not installed, they are a version this Linkerd release does not support, `parentRefs` does not match the Service name and port, or a ServiceProfile for the same Service takes precedence. Check for a ServiceProfile:

```console
$ kubectl get serviceprofiles -n <namespace>
```

Check the installed Gateway API version:

```console
$ kubectl get crds/httproutes.gateway.networking.k8s.io -o "jsonpath={.metadata.annotations.gateway\.networking\.k8s\.io/bundle-version}"
```

Fix: install or change to a supported Gateway API version (see [Prepare the Cluster](#prepare-the-cluster)), make `parentRefs` match the Service exactly, or migrate the ServiceProfile's settings and remove it.

### Proxies Run Two Versions After an Upgrade

Symptom: after an upgrade, `linkerd check --proxy` warns at `data plane is up-to-date` or `data plane and cli versions match` that some proxies are not running the current version. Cause: an upgraded control plane does not change running pods; only a restart injects the new proxy. Fix: restart every meshed workload, as in [Upgrade the Proxies](#upgrade-the-proxies), and run the check again.

### CLI and Control Plane Versions Do Not Match

Symptom: `linkerd check` warns that the CLI version and the control plane version differ. Cause: you installed the control plane with one edge release and later installed a different edge release of the CLI, or the reverse. Show both versions:

```console
$ linkerd version
```

Fix: set `LINKERD2_VERSION` to the release the control plane runs and reinstall the CLI, or upgrade the control plane to match the CLI.

## Choosing Linkerd

Linkerd and Istio solve the same problem for a Kubernetes platform: encrypted, observable, policy-controlled traffic between services, with no change to application code. Both are CNCF graduated projects, and either one is a sound choice. They differ in shape, not in whether the idea works.

| Question | Linkerd | Istio |
| --- | --- | --- |
| Data plane proxy | `linkerd2-proxy`, a small Rust proxy built for Linkerd | Envoy (sidecar mode), or ztunnel plus optional Envoy waypoint proxies (ambient mode) |
| Option without sidecars | None; every meshed pod runs the proxy as a sidecar | [Ambient mode](/docs/istio/#ambient-mode) moves Layer 4 (L4, connection level) handling to a proxy on each node and makes Layer 7 (L7, request level) handling optional per namespace |
| L7 extensibility | None by design; no WASM plugins and no filter chain to write | Envoy's filter chain and WASM plugins, and Istio's EnvoyFilter for cases the built-in API does not cover |
| Traffic routing | Gateway API `HTTPRoute` with path, header, query and method matching, header changes and redirects; retry and timeout annotations; fault injection by splitting traffic to a backend that returns errors | Gateway API `HTTPRoute`, plus Istio's `VirtualService` and `DestinationRule` for mirroring, injected delays and aborts, and other Envoy-specific routing |
| Resource cost | Measure with your workload; one Rust sidecar per meshed pod | Measure with your workload; in sidecar mode one Envoy per pod, in ambient mode one ztunnel per node plus any waypoint proxies, compared with the sidecars they replace |
| Open source releases | Edge releases only since February 2024 (Linkerd 2.15); the open source project publishes no "stable" builds | The open source project produces, tags and supports each minor release itself; there is no separate vendor-only stable stream |
| Where supported stable binaries come from | A vendor distribution. Buoyant Enterprise for Linkerd (BEL), from the company that created Linkerd, is the one the Linkerd releases page lists. It is free for individuals and companies with fewer than 50 employees; larger companies pay for production use | The open source releases themselves; vendors also offer managed or supported distributions, but upstream Istio in production needs no vendor |
| CNI plugin | Optional; Linkerd redirects traffic with an init container (`linkerd-init`) or with its own CNI plugin | Ambient mode requires Istio's CNI node agent; sidecar mode does not |

Both meshes support request matching and several traffic-management operations, including header changes and fault injection, so compare the exact route features and extension mechanisms you need. Pick Linkerd when the configuration of a general-purpose proxy is the problem you want to remove, when its route features cover your needs, and when you can run edge releases directly, build from source, or pay for a vendor distribution. Pick Istio when you need Envoy-specific filters, WASM extensions or ambient deployment, or when you want every release straight from the open source project. Measure resource cost for either mesh with your own workload before you let it decide. Running both meshes in one cluster is not supported; choose one mesh per cluster.

## Quick Reference

These are the commands and settings from the body of this manual that you return to most.

| Command | Purpose |
| --- | --- |
| `linkerd check --pre` | Check a cluster before the first install |
| `linkerd check` | Check the control plane and installed extensions |
| `linkerd check --proxy` | Check the control plane and every injected proxy |
| `linkerd version` | Show the CLI and control plane versions |
| `linkerd install --crds \| kubectl apply -f -` | Install the CRDs (CLI path) |
| `linkerd install \| kubectl apply -f -` | Install the control plane (CLI path) |
| `linkerd upgrade --crds \| kubectl apply -f -` | Upgrade the CRDs (CLI path) |
| `linkerd upgrade \| kubectl apply -f -` | Upgrade the control plane (CLI path) |
| `linkerd prune \| kubectl delete -f -` | Remove objects an upgrade no longer uses (CLI path) |
| `linkerd viz install \| kubectl apply -f -` | Install the metrics and dashboard extension |
| `linkerd viz check` | Check the viz extension |
| `kubectl annotate namespace <namespace> linkerd.io/inject=enabled` | Mesh every new pod in a namespace |
| `kubectl get deploy <deployment> -n <namespace> -o yaml \| linkerd inject - \| kubectl apply -f -` | Mesh one workload without annotating its namespace |
| `linkerd viz stat deploy -n <namespace>` | Golden metrics (success rate, RPS, latency) per Deployment |
| `linkerd viz edges deployment -n <namespace>` | Show which connections use mTLS |
| `linkerd viz tap deploy/<deployment> -n <namespace>` | Live per-request view, including the `tls` field |
| `linkerd viz authz -n <namespace> deploy/<deployment>` | Authorized and unauthorized requests per Server |
| `kubectl get events --field-selector reason=IssuerUpdated -n linkerd` | Confirm that a new issuer certificate was loaded |

| Setting | Default | Meaning |
| --- | --- | --- |
| Workload certificate validity | 24 hours | Renewed automatically by the proxy and `linkerd-identity`; never managed by hand |
| Issuer certificate validity | Whatever you set at creation; this manual uses 8760 hours (one year) | Rotate it before it expires |
| Trust anchor created by `linkerd install` | 365 days | Also serves as the issuer; rotate it, or supply your own anchor and issuer |
| Gateway API versions for Linkerd 2.20 | 1.2.1 to 1.5.1 | Install the CRDs yourself; `linkerd-crds` sets `installGatewayAPI: false` |
| `linkerd.io/inject` annotation | Unset (not injected) | `enabled` on a namespace or pod meshes it; `disabled` overrides a namespace annotation |
| Default inbound policy | `all-unauthenticated` | Allows all traffic to ports that have no Server |
| Server `accessPolicy` | `deny` | Denies traffic to the Server's port that no AuthorizationPolicy allows; `audit` logs instead. Kubelet probes stay allowed until a route is attached to the Server |
| `retry.linkerd.io/limit` | 1 | Retries per failed request; bodies over 64 KiB are never retried |
| viz Prometheus retention | 6 hours | Short-term only; export metrics for longer storage |

## Sources

- [Linkerd releases and versions](https://linkerd.io/releases/): the edge release cadence, the `edge-y.m.n` version scheme, the end of open source stable releases in February 2024, and the vendor distributions.
- [How Linkerd licensing actually works](https://www.buoyant.io/articles/how-linkerd-licensing-actually-works-apache-2-0-edge-releases-and-what-bel-pays-for): the Apache 2.0 license, what edge releases are, and the terms of Buoyant Enterprise for Linkerd.
- [CNCF announces Linkerd graduation](https://www.cncf.io/announcements/2021/07/28/cloud-native-computing-foundation-announces-linkerd-graduation/): the 2021-07-28 graduation date.
- [Getting started](https://linkerd.io/2-edge/getting-started/): the CLI install script, `LINKERD2_VERSION`, `linkerd check --pre`, the CLI install flow and `linkerd inject`.
- [Installing Linkerd with Helm](https://linkerd.io/2-edge/tasks/install-helm/): the chart repository, the order of the `linkerd-crds` and `linkerd-control-plane` charts, the certificate values and the Helm upgrade steps.
- [Generating your own mTLS root certificates](https://linkerd.io/2-edge/tasks/generate-certificates/): the `step` commands for the trust anchor and issuer.
- [Gateway API support](https://linkerd.io/2-edge/features/gateway-api/): checking and installing the Gateway API CRDs, and the supported versions per Linkerd release.
- [Automatic mTLS](https://linkerd.io/2-edge/features/automatic-mtls/): the 24-hour workload certificates, which traffic is not encrypted (including skipped ports), and the expiry of the trust anchor and issuer.
- [Validating your mTLS traffic](https://linkerd.io/2-edge/tasks/validating-your-traffic/): `linkerd viz edges`, `linkerd viz tap` and the `tls` field values.
- [Authorization policy reference](https://linkerd.io/2-edge/reference/authorization-policy/): the default policies, the Server `accessPolicy` field, AuthorizationPolicy and MeshTLSAuthentication.
- [Authorization policy feature](https://linkerd.io/2-edge/features/server-policy/): the automatic authorization of kubelet probes and when a route attached to a Server removes it.
- [Restricting access to services](https://linkerd.io/2-edge/tasks/restricting-access/): creating a Server, authorizing clients, audit mode and health probes.
- [Retries reference](https://linkerd.io/2-edge/reference/retries/) and [Timeouts reference](https://linkerd.io/2-edge/reference/timeouts/): the `retry.linkerd.io` and `timeout.linkerd.io` annotations, the retry limit default, the 64 KiB body limit and ServiceProfile precedence.
- [HTTPRoute reference](https://linkerd.io/2-edge/reference/httproute/): supported matches and filters (header modifiers, redirects) and ServiceProfile precedence over HTTPRoutes.
- [Injecting faults](https://linkerd.io/2-edge/tasks/fault-injection/): fault injection by splitting `HTTPRoute` traffic to a backend that returns errors.
- [Manually rotating control plane TLS credentials](https://linkerd.io/2-edge/tasks/manually-rotating-control-plane-tls-credentials/): issuer and trust anchor rotation with Helm or `linkerd upgrade`, the trust bundle, the `IssuerUpdated` event and the 60-day expiry checks.
- [linkerd install certificate generation](https://github.com/linkerd/linkerd2/blob/edge-26.12.3/cli/cmd/options.go) and [default certificate lifetime](https://github.com/linkerd/linkerd2/blob/edge-26.12.3/pkg/tls/ca.go): `linkerd install` with no certificate flags uses one 365-day certificate as both trust anchor and issuer.
- [Upgrading Linkerd](https://linkerd.io/2-edge/tasks/upgrade/): the pre-upgrade check, the CRD-first order, `linkerd prune` and restarting the data plane.
- [Linkerd CLI reference](https://linkerd.io/2-edge/reference/cli/): every CLI command, including `check`, `inject`, `upgrade` and the `viz` subcommands.
- [linkerd-control-plane chart values](https://github.com/linkerd/linkerd2/blob/edge-26.12.3/charts/linkerd-control-plane/values.yaml) and [linkerd-viz chart values](https://github.com/linkerd/linkerd2/blob/edge-26.12.3/viz/charts/linkerd-viz/values.yaml): the native sidecar default, the default inbound policy, the 24-hour issuance lifetime and the 6-hour Prometheus retention.
- [Helm chart repository index](https://helm.linkerd.io/edge/index.yaml): the published chart versions and app versions this manual pins.
- [Istio ambient mode](https://istio.io/latest/docs/ambient/architecture/): the ztunnel and waypoint design that [Choosing Linkerd](#choosing-linkerd) compares against.
