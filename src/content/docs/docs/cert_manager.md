---
title: "cert-manager Field Manual"
description: "Install cert-manager, issue certificates from ACME and private CAs, distribute trust, renew without outages, and trace a stuck certificate to the resource that failed."
sidebar:
  label: "cert-manager"
  order: 57
---

Download the [cert-manager PDF](/field-manuals/cert_manager.pdf) for offline use, the [EPUB](/field-manuals/epub/cert_manager.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cert-manager-field-manual).

## About This Manual

This manual covers running cert-manager on Kubernetes: installing and upgrading it, issuing certificates from a private CA and from Let's Encrypt, requesting certificates from Ingress and Gateway resources, distributing trust with trust-manager, making applications pick up renewed certificates, rotating a CA issuer, monitoring, backup, running disconnected, and tracing a failed issuance. It assumes you can read a certificate with `openssl`, as taught in the [TLS and Certificates Field Manual](/docs/tls_certificates/), and that you know [Kubernetes](/docs/kubernetes/) and [Helm](/docs/helm/). CA hierarchy design and client certificates belong to the [mTLS and X.509 Field Manual](/docs/mtls_x509/); workload identity at scale belongs to the [SPIRE Field Manual](/docs/spire/). For a first install, start at [Deploy cert-manager](#deploy-cert-manager). For a certificate that will not become Ready, go straight to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against **cert-manager 1.21.3**, released 2026-10-23. The 1.21 series (first released 2026-07-08) supports Kubernetes 1.33 to 1.36; the 1.20 series (1.20.5, released 2026-10-28) supported Kubernetes 1.32 to 1.35 and left support when 1.22.0 shipped on 2026-12-17. It also uses **cmctl 2.6.2** (released 2026-10-27) and **trust-manager 0.26.0** (released 2026-10-27). Every command, field and Helm value was checked against the cert-manager documentation and release notes on 2026-12-12. The private CA examples are a lab starting point; a production CA needs the design work in the mTLS manual. The `$` is the shell prompt; do not type it.

## Purpose and Scope

cert-manager is a Kubernetes controller that obtains certificates and keeps them renewed. A controller is a program that runs in the cluster, watches objects you declare, and changes the cluster to match them. You declare the certificate you want as a Kubernetes object. cert-manager generates a private key, gets the certificate signed by an issuer, and writes both into a Secret (the Kubernetes object that holds keys and passwords) that your ingress controller, gateway or pod mounts. Before the certificate expires, it repeats the process.

For example, you declare "a certificate for `portal.example.com`, signed by Let's Encrypt, stored in the Secret `portal-tls`". cert-manager proves to Let's Encrypt that you control the name, stores the signed certificate in `portal-tls`, and replaces it about every two months without you running a command.

A few terms appear on every page of this manual:

- A **CA** (certificate authority) is the party whose key signs certificates. Clients accept a certificate when they trust the CA that signed it.
- A **leaf** certificate is the one a server or client presents for itself. It is the end of the chain and cannot sign other certificates.
- An **intermediate** is a CA certificate between the leaf and the root CA. A server sends it with the leaf so clients can build the chain.

Five resource types carry the work, and a failure always sits in one of them:

| Resource | Purpose and Scope |
| --- | --- |
| Issuer | How to get certificates signed, scoped to one namespace: a private CA, an ACME server such as Let's Encrypt (ACME is the protocol public CAs use to issue certificates automatically), HashiCorp Vault, or an external issuer plugin. |
| ClusterIssuer | The same, usable from every namespace. Its Secrets live in the cluster resource namespace, `cert-manager` by default. |
| Certificate | What you want: the names, key type, lifetime, issuer and destination Secret. |
| CertificateRequest | One signing request for one issuance, created by cert-manager from a Certificate. |
| Order and Challenge | ACME only. An Order is one request to the ACME server; a Challenge is one proof of control of one name. |

The output is a Secret of type `kubernetes.io/tls` with three keys: `tls.crt` (the leaf followed by intermediates), `tls.key` (the private key) and, for most issuers, `ca.crt` (the issuing CA). The figure shows how one issuance walks from the Certificate to that Secret.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cert_manager-light.svg" alt="How cert-manager issues one certificate. You apply a Certificate and an Issuer or ClusterIssuer. 1: the controller creates a CertificateRequest from the Certificate. 2: the CertificateRequest is signed through the issuer it names: a private CA, an ACME server such as Let's Encrypt, or Vault. For ACME only, the request also creates an Order, and the Order creates one Challenge per name, which the ACME server checks before it signs. 3: the controller writes the private key and the signed certificate into a Secret with the keys tls.crt and tls.key, plus ca.crt for issuers that return their CA, which ACME issuers do not. 4: an Ingress, Gateway or pod mounts that Secret. At two-thirds of the lifetime the controller repeats the chain. A stuck certificate is traced in the same order, stopping at the first resource that reports a problem." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/cert_manager-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Every issuance passes through the red cards in order, and ACME issuers add an Order and Challenges. When a certificate is stuck, walk the same order and stop at the first resource that reports a problem.</figcaption>
</figure>

cert-manager runs three components in its namespace: the **controller**, which does the work; the **webhook**, which validates cert-manager objects when you apply them; and the **cainjector**, which copies CA bundles into webhook and API service configurations.

These defaults shape every Certificate you write:

- `duration` defaults to 90 days, and cert-manager renews when two-thirds of the lifetime has passed unless you set `renewBefore` or `renewBeforePercentage`.
- `privateKey.rotationPolicy` defaults to `Always` since 1.18: every renewal generates a new key. Before 1.18 the default was `Never`. Since 1.20 the default can no longer be switched back by feature gate.
- Without `usages`, the controller requests `digital signature` and `key encipherment`. The usage guide also lists `server auth` as a default, but the 1.21 API reference and controller do not add it, so set `usages` explicitly whenever the purpose matters.
- Only one old CertificateRequest is kept per Certificate (`revisionHistoryLimit` defaults to 1 since 1.18).

## Deploy cert-manager

Install cert-manager once per cluster, from its own pinned chart or its own static bundle. Never install it as a subchart of an application: two copies conflict, because both try to manage the same resources and webhooks. cert-manager is a Kubernetes controller, so it runs only on Kubernetes. Confirm your Kubernetes version is in the supported range in [About This Manual](#about-this-manual) before you start.

Both install methods below are a lab starting point. For production, scale the controller for availability, back up CA private keys and ACME account keys as [Backing Up and Restoring](#backing-up-and-restoring) describes, and keep DNS-01 provider credentials out of a values file in git, as the [Secrets manual](/docs/secrets/) describes.

### On Kubernetes With Helm

Choose Helm for every normal install and upgrade; it is the path the project documents and tests releases against. The project publishes the official chart, [`cert-manager` on Artifact Hub](https://artifacthub.io/packages/helm/cert-manager/cert-manager), also mirrored at the OCI registry used below.

Install the chart from the OCI registry, with its custom resource definitions (CRDs, the definitions that add Certificate, Issuer and the other cert-manager object types to the Kubernetes API):

```console
$ helm install cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --namespace cert-manager --create-namespace --set crds.enabled=true
```

Check that the three pods (controller, webhook and cainjector) are `Running`:

```console
$ kubectl get pods -n cert-manager
```

Install cmctl, the cert-manager command-line tool, with Go (Homebrew users can run `brew install cmctl`):

```console
$ go install github.com/cert-manager/cmctl/v2@v2.6.2
```

Wait until the API answers; it prints `The cert-manager API is ready`:

```console
$ cmctl check api --wait=2m
```

Running pods are not enough: the API is ready only when the webhook answers admission requests. If the check times out, go to [Applying a cert-manager Object Times Out](#applying-a-cert-manager-object-times-out).

### On Kubernetes With Manifests

Use the static bundle where Helm is not available. The project attaches it to every GitHub release, with the CRDs, the controller, the webhook, and the cainjector all in one file:

```console
$ kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.21.3/cert-manager.yaml
```

Confirm the API is ready the same way as after a Helm install, with `cmctl check api --wait=2m`. There is no values file, so every setting you would otherwise pass with `--set` is a manifest edit instead. To upgrade, follow the version-specific upgrade instructions and reapply the new version's bundle with your reviewed customizations. If you choose to move the installation to Helm, plan and test that migration separately from a minor-version upgrade.

### With Docker Compose

Docker Compose does not apply. This manual deploys cert-manager into Kubernetes with the chart or the static bundle, and Docker Compose alone does not provide the Kubernetes API and webhook integration the installation requires.

## Issuing From a Private CA

With cert-manager running, the next step is an issuer. A private CA issuer signs certificates with a CA key held in a Secret. It needs no outside service, so it is the quickest way to get internal certificates and a good place to learn the resource chain. The pattern has two steps: a self-signed issuer creates a CA certificate, then a CA issuer uses that certificate to sign everything else.

This lab stores the CA private key in a Kubernetes Secret, so anyone who can read that Secret can issue certificates your clients trust. Use a disposable cluster or namespace. Save this as `root.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pki-lab
---
apiVersion: cert-manager.io/v1
kind: Issuer
metadata:
  name: bootstrap
  namespace: pki-lab
spec:
  selfSigned: {}
---
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: lab-root
  namespace: pki-lab
spec:
  isCA: true
  commonName: Lab Root CA
  subject:
    organizations:
      - Example Lab
  secretName: lab-root-key
  duration: 2160h
  privateKey:
    algorithm: ECDSA
    size: 256
  issuerRef:
    name: bootstrap
    kind: Issuer
    group: cert-manager.io
```

Set a subject on a self-signed certificate: its issuer name is copied from its subject, and RFC 5280 does not allow an empty issuer. `isCA: true` adds the `cert sign` usage for you. Because `rotationPolicy` defaults to `Always`, this root gets a new key when it renews after two-thirds of its 90 days. Clients that trust only the old root then stop trusting new leaves. [Rotating a CA Issuer](#rotating-a-ca-issuer) explains how to change a CA deliberately.

Apply the file:

```console
$ kubectl apply -f root.yaml
```

Wait for the root certificate to become Ready:

```console
$ kubectl wait -n pki-lab --for=condition=Ready certificate/lab-root --timeout=120s
```

Save the CA issuer as `issuer.yaml`. It signs with the key and certificate in `lab-root-key`:

```yaml
apiVersion: cert-manager.io/v1
kind: Issuer
metadata:
  name: lab-ca
  namespace: pki-lab
spec:
  ca:
    secretName: lab-root-key
```

Create the issuer:

```console
$ kubectl apply -f issuer.yaml
```

Wait for the issuer to become Ready before requesting certificates from it:

```console
$ kubectl wait -n pki-lab --for=condition=Ready issuer/lab-ca --timeout=120s
```

For a CA used from every namespace, make it a ClusterIssuer and put its Secret in the `cert-manager` namespace. The CA issuer does not publish revocation data, the lists that tell clients a certificate is no longer valid before it expires. Its `crlDistributionPoints` (CRL, certificate revocation list) and `ocspServers` (OCSP, Online Certificate Status Protocol) fields only write URLs into issued certificates; you run the CRL or OCSP service yourself.

## Issuing and Inspecting a Certificate

With a Ready issuer, request a certificate for one server name, then check that the Secret holds what you asked for. Save this as `service.yaml`:

```yaml
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: service
  namespace: pki-lab
spec:
  secretName: service-tls
  duration: 24h
  renewBefore: 8h
  dnsNames:
    - service.example.test
  privateKey:
    algorithm: ECDSA
    size: 256
  usages:
    - digital signature
    - server auth
  issuerRef:
    name: lab-ca
    kind: Issuer
    group: cert-manager.io
```

Apply the Certificate:

```console
$ kubectl apply -f service.yaml
```

Wait for it to become Ready:

```console
$ kubectl wait -n pki-lab --for=condition=Ready certificate/service --timeout=120s
```

Read the status of the Certificate and the resources it created in one screen:

```console
$ cmctl status certificate service -n pki-lab
```

Export only the public certificate from the Secret. The command prints only `tls.crt` and does not write the private key to the output file, but the caller still needs read access to the whole Secret, including its key. To give public material to people who must not have that access, publish it separately, for example the CA certificate through a trust-manager Bundle, as [Distributing Trust With trust-manager](#distributing-trust-with-trust-manager) shows:

```console
$ kubectl get secret service-tls -n pki-lab -o jsonpath='{.data.tls\.crt}' | base64 --decode > service.pem
```

Check the names, issuer and dates:

```console
$ openssl x509 -in service.pem -noout -subject -issuer -dates -ext subjectAltName
```

The subject alternative name (SAN, the list of names the certificate is valid for) contains `service.example.test`, and the issuer is the lab root. Read the dates rather than assuming them: an issuer can return a shorter lifetime than you asked for.

Export the CA certificate; again, only the public part reaches the file:

```console
$ kubectl get secret lab-root-key -n pki-lab -o jsonpath='{.data.tls\.crt}' | base64 --decode > root.pem
```

Verify the right name succeeds:

```console
$ openssl verify -CAfile root.pem -purpose sslserver -verify_hostname service.example.test service.pem
```

Verify a wrong name fails; a check that never fails proves nothing:

```console
$ openssl verify -CAfile root.pem -purpose sslserver -verify_hostname wrong.example.test service.pem
```

These checks prove the Secret is correct, not that the application serves it. To prove the application serves it, compare the certificate in the Secret with the one the application presents. A serial number identifies a certificate only within its issuing CA, and every renewal gets a new one, so compare the issuer and serial together, or the SHA-256 fingerprint of the whole certificate.

Print the issuer, serial number and fingerprint of the certificate in the Secret:

```console
$ openssl x509 -in service.pem -noout -issuer -serial -fingerprint -sha256
```

Print the same fields for the certificate the application presents. Run this from a host that can reach the application on port 443:

```console
$ openssl s_client -connect service.example.test:443 -servername service.example.test </dev/null 2>/dev/null | openssl x509 -noout -issuer -serial -fingerprint -sha256
```

The fingerprints match when the application serves the current certificate. These checks prove identity only; the chain and hostname checks above remain separate. The [TLS and Certificates Field Manual](/docs/tls_certificates/#probing-a-live-server) covers probing live servers in more depth.

## Issuing From Let's Encrypt With ACME

A private CA works for names only your own clients use. For names the public internet resolves, an ACME issuer gets certificates from a public CA such as Let's Encrypt, which browsers already trust. ACME (Automatic Certificate Management Environment, RFC 8555) proves you control each name through a **challenge**:

- **HTTP-01** serves a token at `http://<name>/.well-known/acme-challenge/<token>` on port 80. The name must reach your cluster from the internet.
- **DNS-01** publishes a TXT record at `_acme-challenge.<name>`. cert-manager needs write access to your DNS zone. Only DNS-01 can issue wildcard certificates.

Start with the staging server. It has much higher rate limits and issues certificates that browsers do not trust, so you can test without using up your production limits. Save this as `letsencrypt-staging.yaml`:

```yaml
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-staging
spec:
  acme:
    server: https://acme-staging-v02.api.letsencrypt.org/directory
    email: platform-team@example.com
    privateKeySecretRef:
      name: letsencrypt-staging-account-key
    solvers:
      - http01:
          ingress:
            ingressClassName: <ingress-class>
```

`privateKeySecretRef` names the Secret where cert-manager stores the ACME account key; back it up. Let's Encrypt stopped sending expiry reminder emails in June 2025, so the email address does not replace your own expiry alerts.

Apply the issuer:

```console
$ kubectl apply -f letsencrypt-staging.yaml
```

Confirm the ACME account registered; the Ready condition is True:

```console
$ kubectl describe clusterissuer letsencrypt-staging
```

When a staging certificate issues correctly, create a second ClusterIssuer for production. Copy the file, change `metadata.name` to `letsencrypt-prod`, change `server` to `https://acme-v02.api.letsencrypt.org/directory`, and give `privateKeySecretRef` its own name, such as `letsencrypt-prod-account-key`. Then point your Certificates or Ingress annotations at `letsencrypt-prod`; cert-manager reissues each certificate from the new issuer.

### Using the DNS-01 Challenge

Use DNS-01 when the name is not reachable from the internet on port 80, or when you need a wildcard certificate. This example uses Cloudflare. First store a Cloudflare API token in a Secret named `cloudflare-api-token`, key `api-token`, in the `cert-manager` namespace. Reading the token from a file keeps it out of your shell history:

```console
$ kubectl create secret generic cloudflare-api-token -n cert-manager --from-file=api-token=cloudflare-token.txt
```

Then replace the `solvers` list in the issuer with this one:

```yaml
    solvers:
      - dns01:
          cloudflare:
            apiTokenSecretRef:
              name: cloudflare-api-token
              key: api-token
```

cert-manager has built-in DNS-01 support for ACMEDNS, Akamai, Azure DNS, Cloudflare, Google Cloud DNS, Route 53, DigitalOcean and RFC 2136. Other providers need a community webhook, which can read the DNS credentials you give it. To avoid granting write access to a whole zone, delegate `_acme-challenge.<name>` with a CNAME record to a smaller zone and set `cnameStrategy: Follow` on the solver.

### Planning for Let's Encrypt Lifetimes and Rate Limits

Three Let's Encrypt behaviors affect how you configure Certificates:

- **Lifetimes are shrinking.** The default profile issues 90-day certificates until 2027-02-10, then 64-day, then 45-day from 2028-02-16. cert-manager renews at two-thirds of the actual lifetime, so the defaults adapt. A fixed `renewBefore` larger than the new lifetime does not adapt. Use `renewBeforePercentage` instead of `renewBefore` on ACME certificates.
- **Profiles.** Since cert-manager 1.18, `spec.acme.profile` selects an ACME profile, such as `tlsserver` for 45-day certificates now or `shortlived` for six-day certificates.
- **Rate limits.** Production allows 50 new certificates per registered domain and 5 certificates for the same exact set of names every 7 days, and 5 failed validations per name per account per hour. A broken solver that retries in a loop hits these limits. Fix the cause on staging.

cert-manager 1.21 adds experimental support for ACME Renewal Information (ARI, RFC 9773), behind the `ACMEUseARI` feature gate. With ARI, the CA tells clients when to renew. Let's Encrypt exempts ARI-timed renewals from its rate limits.

## Requesting Certificates From Ingress and Gateway Resources

Writing a Certificate for every host is optional: cert-manager can read your routing objects and create the Certificate itself. Annotate an Ingress with `cert-manager.io/cluster-issuer` (or `cert-manager.io/issuer` for a namespaced issuer). cert-manager then creates a Certificate named after each `tls[].secretName`, with the hosts in `tls[].hosts` as its names:

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: portal
  namespace: web
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-staging
spec:
  ingressClassName: <ingress-class>
  rules:
    - host: portal.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: portal
                port:
                  number: 80
  tls:
    - hosts:
        - portal.example.com
      secretName: portal-tls
```

Other annotations set Certificate fields, for example `cert-manager.io/duration`, `cert-manager.io/renew-before`, `cert-manager.io/private-key-algorithm` and `cert-manager.io/usages`.

### Enabling Gateway API Support

Gateway API is the newer Kubernetes routing API that replaces Ingress for many controllers. cert-manager supports it, but the support is off by default. Install the Gateway API CRDs first, then turn the support on with a Helm value:

```console
$ helm upgrade cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --namespace cert-manager --reuse-values --set config.gatewayAPI.enabled=true
```

cert-manager checks for the Gateway API CRDs only at startup. If you installed the CRDs after cert-manager, restart the controller:

```console
$ kubectl rollout restart deployment cert-manager -n cert-manager
```

Then annotate a Gateway the same way as an Ingress. This example is an alternative to the Ingress above: give each Secret one source, because two Certificates that write the same Secret keep replacing each other. cert-manager creates a Certificate for each HTTPS listener, with the listener's `hostname` as the name and the Secret named in `tls.certificateRefs` as the destination:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: portal
  namespace: web
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-staging
spec:
  gatewayClassName: <gateway-class>
  listeners:
    - name: https
      hostname: portal.example.com
      port: 443
      protocol: HTTPS
      tls:
        mode: Terminate
        certificateRefs:
          - name: portal-tls
```

In 1.21 the old configuration names `enableGatewayAPI` and `enableGatewayAPIListenerSet` are deprecated in favor of `gatewayAPI.enabled` and `gatewayAPI.enableListenerSet`. ListenerSet support is alpha.

## Distributing Trust With trust-manager

Issuing certificates from a private CA is not enough: every client must also trust that CA. trust-manager, a companion project, copies CA certificates into ConfigMaps or Secrets in the namespaces that need them, through a `Bundle` resource (API `trust.cert-manager.io/v1alpha1`).

Install trust-manager next to cert-manager:

```console
$ helm upgrade trust-manager oci://quay.io/jetstack/charts/trust-manager --install --namespace cert-manager --wait
```

trust-manager reads sources only from its trust namespace, `cert-manager` by default. The lab CA lives in `pki-lab`, so copy only its public certificate into the trust namespace. This uses the `root.pem` you exported in [Issuing and Inspecting a Certificate](#issuing-and-inspecting-a-certificate) and never copies the CA key:

```console
$ kubectl create secret generic lab-root-ca -n cert-manager --from-file=ca.crt=root.pem
```

This Bundle publishes that CA as `trust-bundle.pem` in a ConfigMap in every namespace labeled `trust=lab`. Save it as `bundle.yaml`:

```yaml
apiVersion: trust.cert-manager.io/v1alpha1
kind: Bundle
metadata:
  name: lab-trust
spec:
  sources:
    - secret:
        name: lab-root-ca
        key: ca.crt
  target:
    configMap:
      key: trust-bundle.pem
    namespaceSelector:
      matchLabels:
        trust: lab
```

Label the namespaces that need the CA:

```console
$ kubectl label namespace pki-lab trust=lab
```

Apply the Bundle:

```console
$ kubectl apply -f bundle.yaml
```

Confirm the ConfigMap arrived. It has the same name as the Bundle:

```console
$ kubectl get configmap lab-trust -n pki-lab -o jsonpath='{.data.trust-bundle\.pem}'
```

Mount the ConfigMap into clients and point them at the file. A source with `useDefaultCAs: true` adds the public CA bundle that trust-manager ships. If you use it, run trust-manager 0.26.0 or later: the 0.25.0 default bundle still trusted CA certificates that were later withdrawn after a compromise. Writing to Secret targets instead of ConfigMaps is off by default. To turn it on, set the chart value `secretTargets.enabled=true`, plus either `secretTargets.authorizedSecretsAll=true` or a list of Secret names in `secretTargets.authorizedSecrets`, which limits the Secrets trust-manager may write.

## Making Applications Pick Up Renewed Certificates

A renewed Secret helps only if the application reads it. Kubernetes updates a Secret mounted as a volume after a delay. A Secret mounted with `subPath` is never updated, and a Secret exposed as environment variables never changes inside a running process. Many servers also read their certificate once at startup.

Write down how each consumer reloads. There are four cases: it watches the file, it reloads on a signal, it needs a rolling restart, or its controller reloads it (most ingress controllers and gateways watch their Secrets). For consumers that need a restart, run a controller that restarts workloads when a referenced Secret changes; [Secret Propagation Delay to Running Pods](/docs/secrets/#secret-propagation-delay-to-running-pods) in the Secrets manual covers Reloader, one such controller.

Run a renewal drill on each consumer. Force a renewal:

```console
$ cmctl renew service -n pki-lab
```

Then record three fingerprints with the commands in [Issuing and Inspecting a Certificate](#issuing-and-inspecting-a-certificate): the old certificate's, the new one in the Secret, and the one a new TLS connection presents. The drill fails if the application still serves the old certificate after the interval you allow, even though the Certificate is Ready.

## Monitoring Certificates

Renewal is automatic, so the failures you must catch are the ones where it stops. Alert on what expires and on what fails to reconcile, and deliver those alerts by a path that does not depend on the failing issuer. The controller exports Prometheus metrics for every Certificate, including `certmanager_certificate_expiration_timestamp_seconds`, `certmanager_certificate_renewal_timestamp_seconds` and `certmanager_certificate_ready_status`.

Metrics are on by default (`prometheus.enabled: true`). If you run the Prometheus Operator, also create a ServiceMonitor, which is off by default, so Prometheus scrapes the controller:

```console
$ helm upgrade cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --namespace cert-manager --reuse-values --set prometheus.servicemonitor.enabled=true
```

A seven-day expiry warning suits certificates whose normal renewal leaves more than seven days of validity, such as the 90-day default. The 24-hour lab certificate and six-day `shortlived` ACME certificates never have seven days left, so a seven-day rule fires for them from the moment they are issued. The first rule below therefore excludes the lab issuer through the `issuer_name` label; extend that matcher for your own short-lived issuers, or give them a separate rule with a shorter threshold. The second rule covers every lifetime: it fires when a certificate's planned renewal time passed more than an hour ago:

```yaml
groups:
  - name: cert-manager
    rules:
      - alert: CertificateExpiringSoon
        expr: certmanager_certificate_expiration_timestamp_seconds{issuer_name!="lab-ca"} - time() < 7 * 24 * 3600
        for: 1h
        labels:
          severity: warning
        annotations:
          summary: "Certificate {{ $labels.namespace }}/{{ $labels.name }} expires within 7 days"
      - alert: CertificateRenewalOverdue
        expr: time() - certmanager_certificate_renewal_timestamp_seconds > 3600
        for: 15m
        labels:
          severity: warning
        annotations:
          summary: "Certificate {{ $labels.namespace }}/{{ $labels.name }} missed its renewal time"
```

Test the rules against one normal renewal and one failed renewal before you rely on them. Add a third rule on `certmanager_certificate_ready_status{condition="False"} == 1`. Separately, probe the certificate each application actually serves, because a Ready Certificate does not prove the application reloaded. The [Prometheus Field Manual](/docs/prometheus/) covers rules and alert routing.

## Upgrading cert-manager

Upgrade one minor version at a time, always to the latest patch release of that minor version, and read the release notes for every minor version you cross before you start. Minor versions can remove Helm values. For example, 1.21 removed the Helm values `prometheus.servicemonitor.targetPort`, `prometheus.servicemonitor.path` and `prometheus.podmonitor.path`. The chart's schema rejects leftover keys, so an upgrade with an old values file fails validation.

If you installed with `crds.enabled=true`, Helm upgrades the CRDs together with the chart. Upgrade to a new version and keep your current values (`--reset-then-reuse-values` needs Helm 3.14 or later):

```console
$ helm upgrade cert-manager oci://quay.io/jetstack/charts/cert-manager --version <new-version> --namespace cert-manager --reset-then-reuse-values
```

Then confirm the API answers with `cmctl check api --wait=2m`. Since 1.15, `helm uninstall` keeps the CRDs, and with them every Certificate and Issuer.

## Rotating a CA Issuer

A CA certificate expires too. A CA issuer does not rotate the CA certificate or key in the Secret it references. If a Certificate resource manages that Secret, as the lab root's does, the Certificate controller renews and rotates it on its own schedule, so coordinate that renewal with trust distribution; neither resource gives you a safe trust-anchor rotation. A CA issuer also does not check a leaf's lifetime against the CA's: it can issue a leaf that outlives its CA. Track the expiry of every certificate in the chain, not only the leaves.

Replacing the CA safely is a trust-anchor rotation: clients must trust the new CA before any server presents a certificate from it. The general procedure lives in the [mTLS and X.509 Field Manual](/docs/mtls_x509/#rotating-trust-without-an-outage). With cert-manager, the steps map like this:

1. Create a new CA Secret and a new Issuer for it; leave the old Issuer running.
2. Add the new CA certificate as a second source in the trust-manager Bundle, and confirm every client has the bundle with both CAs.
3. Point Certificates at the new Issuer by changing `issuerRef`; cert-manager reissues them.
4. Confirm every application serves a certificate from the new CA.
5. After the old leaves expire, remove the old CA from the Bundle and delete the old Issuer.

A compromised CA is different: the overlap period keeps the attacker's certificates valid too. Decide with the service owners whether to accept an outage instead. cert-manager provides no revocation service.

## Backing Up and Restoring

Most of what cert-manager creates can be recreated, but some keys cannot. Back up the objects that describe intent and the Secrets that would be expensive or impossible to recreate. Issuers, ClusterIssuers and Certificates describe intent. The Secrets to keep are each CA issuer's CA Secret, each ACME issuer's account key Secret and DNS provider credentials, and the Secrets of any external issuer's authentication. Encrypt the backup; it holds signing keys.

Leave out Orders, Challenges and CertificateRequests. They record one-time events, backup tools do not restore their status, and a restored copy confuses the controller. Leave out Certificates created from Ingress annotations too; cert-manager recreates them.

Restore in this order: CRDs and cert-manager, then Secrets, then Issuers and ClusterIssuers, then Certificates and Ingresses. If cert-manager finds a Certificate with no Secret, it issues a new certificate, which for ACME uses up rate limit. With Velero, include cluster-scoped resources and restore in two passes: everything except Certificates first, then the Certificates you created by hand. The [Velero Field Manual](/docs/velero/) covers the tool.

Accept a restore only after you issue a fresh certificate from each restored issuer, verify it, and see a client connect with it.

## Running Disconnected

In a cluster with no internet access, list the real dependencies of each issuer instead of calling the whole setup offline:

- An ACME issuer needs the ACME server, plus the public validation path or a DNS API.
- A private CA issuer needs only the cluster and its CA Secret.
- Vault or step-ca issuers need their service and its storage.

Carry these into the disconnected environment: the cert-manager chart and its images (controller, webhook, cainjector and startup API check), cmctl, trust-manager and its trust package image if you use it, issuer configuration, public trust bundles and these recovery instructions. Keep CA signing keys on separate, protected media. To pull images from your own registry, set the chart values `imageRegistry` (default `quay.io`) and `imageNamespace` (default `jetstack`), or set `repository` on each component's `image` block to override one image.

Set the renewal margin from the longest planned disconnection, plus recovery time and clock error. Certificates do not gain lifetime when the issuer is unreachable, and setting clocks back is not a renewal strategy. Test the margin: keep the application serving, block only the issuer, watch renewal attempts fail with clear events, then restore the path before expiry and measure recovery.

## Failure Modes and Fixes

Each entry below is named by what you see. Start with [Certificate Stays Not Ready](#certificate-stays-not-ready) when you do not know where the problem is; it walks the whole chain.

### Certificate Stays Not Ready

Symptom: `kubectl get certificate` shows `READY False` for longer than a few minutes. Something in the chain from Certificate to CertificateRequest to Issuer (and Order and Challenge for ACME) is stuck. Walk it in that order and stop at the first resource that reports a problem.

Show the whole chain and its latest events:

```console
$ cmctl status certificate <name> -n <namespace>
```

List the requests the Certificate created:

```console
$ kubectl get certificaterequest -n <namespace>
```

Read the request's conditions and events:

```console
$ kubectl describe certificaterequest <request-name> -n <namespace>
```

Check the issuer the request names (for a ClusterIssuer, run `kubectl describe clusterissuer <issuer-name>`):

```console
$ kubectl describe issuer <issuer-name> -n <namespace>
```

Read the result this way:

- **The request is not approved.** cert-manager's built-in approver approves requests for the built-in `Issuer` and `ClusterIssuer` types automatically. A request that stays unapproved means the built-in approver does not cover it and no approval policy (such as approver-policy) approved it. Either auto-approval is turned off (the chart value `disableAutoApproval=true`), or the request names an external issuer that is not in the chart value `approveSignerNames`.
- **The issuer is not Ready.** For a CA issuer, its Secret is missing or has no key. For an ACME issuer, the account did not register. The issuer's events say which.
- **The request is ACME and pending.** Continue into its Order and Challenge with `kubectl get order,challenge -n <namespace>`, then use the challenge entries below.

After fixing the cause, trigger a new attempt:

```console
$ cmctl renew <name> -n <namespace>
```

Do not delete the destination Secret to force renewal: that removes a working certificate before a replacement exists.

### HTTP-01 Challenge Stays Pending

Symptom: the Challenge reports a reason that starts `Waiting for HTTP-01 challenge propagation`, followed by what the self-check got. cert-manager runs a self-check, fetching the token itself, before it asks the CA to validate. In order of likelihood:

1. The solver's Ingress uses the wrong ingress class.
2. A firewall or load balancer blocks port 80.
3. DNS for the name points elsewhere.
4. The cluster cannot reach its own public address, so the self-check fails although the CA could succeed. This happens when the router does not support hairpin routing (traffic from inside the network to the network's own public address), or when split-horizon DNS gives the cluster a different answer than the internet does.

Read the solver's own reason:

```console
$ kubectl describe challenge <challenge-name> -n <namespace>
```

Fetch the challenge URL from outside the cluster. Its final path component is the Challenge's token. Expect HTTP 200 and a body that matches the Challenge's key authorization (`spec.key`), not the token by itself:

```console
$ curl -v http://portal.example.com/.well-known/acme-challenge/<token>
```

Print the token and the expected body for comparison:

```console
$ kubectl get challenge <challenge-name> -n <namespace> -o jsonpath='{.spec.token}{"\n"}{.spec.key}{"\n"}'
```

If the outside fetch fails, fix the ingress class, firewall or DNS. If the outside fetch works and only the in-cluster self-check fails, fix in-cluster DNS or hairpin routing.

### DNS-01 Challenge Stays Pending

Symptom: the Challenge reports a reason that starts `Waiting for DNS-01 challenge propagation`. In order of likelihood: the DNS provider credentials are wrong or lack permission, the solver targets the wrong zone, or the cluster's resolver returns stale or filtered answers.

Find the authoritative name servers for the zone:

```console
$ dig +short NS example.com
```

Ask one of them for the TXT record directly:

```console
$ dig +short TXT _acme-challenge.portal.example.com @<authoritative-server>
```

Compare the answer with the value the Challenge expects, which `kubectl get challenge <challenge-name> -n <namespace> -o jsonpath='{.spec.key}'` prints. If you delegate `_acme-challenge` names with a CNAME, follow the CNAME and ask the authoritative servers of the target zone. A missing or wrong value points to a write, zone, delegation or propagation problem: check the credentials and the Challenge events. If the authoritative servers consistently return the correct value but the self-check still fails, investigate caching or filtering in the cluster resolver. Then point the self-check at public resolvers with the controller flags `--dns01-recursive-nameservers-only` and `--dns01-recursive-nameservers=<ip>:53`, set through the chart's `extraArgs` in your values file:

```yaml
extraArgs:
  - --dns01-recursive-nameservers-only
  - --dns01-recursive-nameservers=<ip>:53
```

### Applying a cert-manager Object Times Out

Symptom: `kubectl apply` fails with `failed calling webhook "webhook.cert-manager.io"` and `context deadline exceeded`, `i/o timeout` or `connection refused`. The API server cannot reach the webhook pod.

Check that the webhook Service has endpoints:

```console
$ kubectl get endpoints cert-manager-webhook -n cert-manager
```

`<none>` means the webhook pod is not Ready; read its logs. Endpoints present with `i/o timeout` means a network block between the control plane and the pod. On private clusters and with network policies, allow the control plane to reach the webhook on TCP 10250, its default port.

### No Certificate Appears for an Annotated Ingress or Gateway

Symptom: you added `cert-manager.io/cluster-issuer` or `cert-manager.io/issuer` to an Ingress or Gateway, and `kubectl get certificate -n <namespace>` shows nothing for it. In order of likelihood:

1. The Ingress has no `tls` section, or the `tls` entry has no `secretName`. cert-manager creates Certificates only from `tls` entries.
2. For a Gateway, Gateway API support is not enabled, or cert-manager started before the Gateway API CRDs existed.
3. The annotation name is misspelled, so cert-manager ignores it.

Read the events on the routing object; cert-manager records an event when it creates or updates a Certificate or cannot parse an annotation. A value the API server rejects shows only in the controller log, and a misspelled annotation leaves no trace:

```console
$ kubectl describe ingress <ingress-name> -n <namespace>
```

For a Gateway, enable support and restart the controller as [Enabling Gateway API Support](#enabling-gateway-api-support) shows. For an Ingress, add the `tls` entry with `hosts` and `secretName`.

### Browsers Say a Let's Encrypt Certificate Is Not Trusted

Symptom: the Certificate is Ready, the application serves it, and browsers report an untrusted issuer. The most likely cause is that the certificate came from the staging server.

Read the issuer of the certificate in the Secret:

```console
$ kubectl get secret <secret> -n <namespace> -o jsonpath='{.data.tls\.crt}' | base64 --decode | openssl x509 -noout -issuer
```

If the organization or common name in the issuer starts with `(STAGING)`, for example `CN=(STAGING) Counterfeit Cashew R10`, it is a staging certificate. Create the production ClusterIssuer as [Issuing From Let's Encrypt With ACME](#issuing-from-lets-encrypt-with-acme) describes, then change the annotation or `issuerRef` to it. cert-manager reissues the certificate. If the issuer is a production name, the server is probably sending the leaf without its intermediates; see the [TLS and Certificates Field Manual](/docs/tls_certificates/#unable-to-get-local-issuer-certificate).

### Issuance Repeats Until a Rate Limit Is Hit

Symptom: events show a new CertificateRequest every few minutes, and the ACME server eventually refuses with a rate limit error. In order of likelihood: `renewBefore` is longer than the lifetime the CA actually issues, two Certificates write the same Secret, or, before 1.21.3, a stale ARI renewal window carried over from a previous certificate.

Compare the renewal time with the certificate's expiry:

```console
$ kubectl get certificate <name> -n <namespace> -o jsonpath='{.status.renewalTime}{"\n"}{.status.notAfter}{"\n"}'
```

If the renewal time is already in the past for a certificate that was just issued, the renewal window is wrong: switch to `renewBeforePercentage`. Search for a second Certificate with the same `secretName` and remove the duplicate. For the ARI case, upgrade to 1.21.3 or later.

### The Application Still Serves the Old Certificate

Symptom: the Certificate is Ready with a new expiry, and clients see the old certificate. The application has not reloaded. Compare the fingerprint of the certificate in the Secret with the one the application serves, using the commands in [Issuing and Inspecting a Certificate](#issuing-and-inspecting-a-certificate). Then reload or restart the consumer, and fix its reload mechanism as [Making Applications Pick Up Renewed Certificates](#making-applications-pick-up-renewed-certificates) describes.

### Helm Upgrade Fails Schema Validation

Symptom: `helm upgrade` to 1.21 fails with `additional properties` errors. Your values file still sets keys the chart removed, such as `prometheus.servicemonitor.targetPort`. Delete them, read the release notes for the versions you cross, and run the upgrade again as [Upgrading cert-manager](#upgrading-cert-manager) shows.

## Quick Reference

These are the commands and fields you return to most. The sections above explain each one.

| Task | Command |
| --- | --- |
| Install | `helm install cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --namespace cert-manager --create-namespace --set crds.enabled=true` |
| Install without Helm | `kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.21.3/cert-manager.yaml` |
| Upgrade | `helm upgrade cert-manager oci://quay.io/jetstack/charts/cert-manager --version <new-version> --namespace cert-manager --reset-then-reuse-values` |
| Check the pods | `kubectl get pods -n cert-manager` |
| Check the API | `cmctl check api --wait=2m` |
| All Certificates | `kubectl get certificate -A` |
| One Certificate's chain | `cmctl status certificate <name> -n <namespace>` |
| Requests | `kubectl get certificaterequest -n <namespace>` |
| ACME orders and challenges | `kubectl get order,challenge -n <namespace>` |
| Force renewal | `cmctl renew <name> -n <namespace>` |
| Renew all in a namespace | `cmctl renew --all -n <namespace>` |
| Wait for Ready | `kubectl wait -n <namespace> --for=condition=Ready certificate/<name> --timeout=120s` |
| Export the public certificate | `kubectl get secret <secret> -n <namespace> -o jsonpath='{.data.tls\.crt}' \| base64 --decode` |
| Issuer, serial and fingerprint in a file | `openssl x509 -in <file>.pem -noout -issuer -serial -fingerprint -sha256` |
| Issuer, serial and fingerprint a server presents | `openssl s_client -connect <host>:443 -servername <host> </dev/null 2>/dev/null \| openssl x509 -noout -issuer -serial -fingerprint -sha256` |
| Restart after adding Gateway API CRDs | `kubectl rollout restart deployment cert-manager -n cert-manager` |

| Certificate Field | Default or Meaning |
| --- | --- |
| `duration` | 90 days |
| `renewBefore` or `renewBeforePercentage` | Renew this long, or this percentage of the lifetime, before expiry; otherwise at two-thirds of the lifetime |
| `privateKey.rotationPolicy` | `Always` since 1.18 |
| `usages` | Set explicitly; unset requests `digital signature` and `key encipherment` |
| `isCA` | Issue a CA certificate |
| `issuerRef` | `name`, `kind` (`Issuer` or `ClusterIssuer`), `group` |

| Annotation | Effect |
| --- | --- |
| `cert-manager.io/cluster-issuer` | Create Certificates for this Ingress or Gateway from a ClusterIssuer |
| `cert-manager.io/issuer` | The same, from an Issuer in the same namespace |
| `cert-manager.io/duration`, `cert-manager.io/renew-before` | Set lifetime and renewal on the created Certificate |

| Let's Encrypt Server | URL |
| --- | --- |
| Staging | `https://acme-staging-v02.api.letsencrypt.org/directory` |
| Production | `https://acme-v02.api.letsencrypt.org/directory` |

## Sources

- [cert-manager supported releases](https://cert-manager.io/docs/releases/): release dates, support windows and supported Kubernetes versions.
- [cert-manager v1.21.3 release](https://github.com/cert-manager/cert-manager/releases/tag/v1.21.3) and [release list](https://github.com/cert-manager/cert-manager/releases): current versions, the static `cert-manager.yaml` bundle, the 1.21 breaking Helm changes, ARI support and the 1.18 default changes.
- [Helm installation](https://cert-manager.io/docs/installation/helm/) and [verifying the installation](https://cert-manager.io/docs/installation/verify/): install command, CRD handling and `cmctl check api`.
- [Upgrading cert-manager](https://cert-manager.io/docs/installation/upgrade/): the `helm upgrade --reset-then-reuse-values` command and CRD upgrades with `crds.enabled`.
- [`cert-manager` on Artifact Hub](https://artifacthub.io/packages/helm/cert-manager/cert-manager) and the [1.21.3 chart values](https://github.com/cert-manager/cert-manager/blob/v1.21.3/deploy/charts/cert-manager/values.yaml): the official chart listing, `imageRegistry`, `imageNamespace`, Prometheus and `extraArgs` values.
- [Certificate resource](https://cert-manager.io/docs/usage/certificate/): defaults for duration, renewal, key rotation and usages.
- [CertificateRequest resource](https://cert-manager.io/docs/usage/certificaterequest/): the built-in approver, `approveSignerNames` and `disableAutoApproval`.
- [SelfSigned](https://cert-manager.io/docs/configuration/selfsigned/) and [CA](https://cert-manager.io/docs/configuration/ca/) issuers: CA bootstrap, subject requirement, no CA rotation and no leaf lifetime check.
- [ACME issuer](https://cert-manager.io/docs/configuration/acme/) and [DNS-01](https://cert-manager.io/docs/configuration/acme/dns01/): solvers, the `profile` field, built-in DNS providers, CNAME delegation and self-check nameserver flags.
- [Ingress](https://cert-manager.io/docs/usage/ingress/) and [Gateway API](https://cert-manager.io/docs/usage/gateway/) usage: annotations, `config.gatewayAPI.enabled`, the Gateway example and the restart after installing CRDs.
- [trust-manager](https://cert-manager.io/docs/trust/trust-manager/), its [installation guide](https://cert-manager.io/docs/trust/trust-manager/installation/) and its [releases](https://github.com/cert-manager/trust-manager/releases): Bundle API, install command, trust namespace, Secret targets and the 0.26.0 default bundle fix.
- [cmctl reference](https://cert-manager.io/docs/reference/cmctl/) and [cmctl releases](https://github.com/cert-manager/cmctl/releases): commands and current version.
- [Troubleshooting](https://cert-manager.io/docs/troubleshooting/), [ACME troubleshooting](https://cert-manager.io/docs/troubleshooting/acme/) and [webhook troubleshooting](https://cert-manager.io/docs/troubleshooting/webhook/): the resource walk, challenge messages and webhook errors.
- [Backup and restore](https://cert-manager.io/docs/devops-tips/backup/): what to back up, what to exclude and restore order.
- [Let's Encrypt rate limits](https://letsencrypt.org/docs/rate-limits/), [profiles](https://letsencrypt.org/docs/profiles/), [staging environment](https://letsencrypt.org/docs/staging-environment/) and [lifetime changes](https://letsencrypt.org/2025/12/02/from-90-to-45/): limits, profile lifetimes, dates and the `(STAGING)` issuer names.
- [Kubernetes Secrets](https://kubernetes.io/docs/concepts/configuration/secret/): how mounted Secrets update and the `subPath` exception.
