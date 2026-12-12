---
title: "cert-manager Field Manual"
description: "Install cert-manager, issue certificates from ACME and private CAs, distribute trust, renew without outages, and trace a stuck certificate to the resource that failed."
sidebar:
  label: "cert-manager"
  order: 39
---

Download the [cert-manager PDF](/field-manuals/cert_manager.pdf) for offline use, the [EPUB](/field-manuals/epub/cert_manager.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cert-manager-field-manual).

## About This Manual

This manual covers running cert-manager on Kubernetes: installing it, issuing certificates from a private CA and from Let's Encrypt, requesting certificates from Ingress and Gateway resources, distributing trust with trust-manager, making applications pick up renewed certificates, rotating a CA issuer, monitoring, backup, running disconnected, and tracing a failed issuance. It assumes you can read a certificate with `openssl`, as taught in the [TLS and Certificates Field Manual](/docs/tls_certificates/), and that you know [Kubernetes](/docs/kubernetes/) and [Helm](/docs/helm/). CA hierarchy design and client certificates belong to the [mTLS and X.509 Field Manual](/docs/mtls_x509/); workload identity at scale belongs to the [SPIRE Field Manual](/docs/spire/).

It was written against **cert-manager 1.21.3**, released 2026-10-23. The 1.21 series (first released 2026-07-08) supports Kubernetes 1.33 to 1.36; the 1.20 series (1.20.5, released 2026-10-28) remains supported for Kubernetes 1.32 to 1.35 until 1.22 ships. It also uses **cmctl 2.6.2** (released 2026-10-27) and **trust-manager 0.26.0** (released 2026-10-27). Every command, field and Helm value was checked against the cert-manager documentation and release notes on 2026-12-12. The private CA examples are a lab starting point; a production CA needs the design work in the mTLS manual. The `$` is the shell prompt; do not type it.

## What It Is

cert-manager is a Kubernetes controller that obtains certificates and keeps them renewed. You declare the certificate you want as a Kubernetes object; cert-manager generates a private key, gets the certificate signed by an issuer, and writes both into a Secret that your ingress controller, gateway or pod mounts. Before the certificate expires, it repeats the process.

Five resource types carry that work, and a failure always sits in one of them:

| Resource | What It Is |
| --- | --- |
| Issuer | How to get certificates signed, scoped to one namespace: a private CA, an ACME server such as Let's Encrypt (ACME is the protocol public CAs use to issue certificates automatically), HashiCorp Vault, or an external issuer plugin. |
| ClusterIssuer | The same, usable from every namespace. Its Secrets live in the cluster resource namespace, `cert-manager` by default. |
| Certificate | What you want: the names, key type, lifetime, issuer and destination Secret. |
| CertificateRequest | One signing request for one issuance, created by cert-manager from a Certificate. |
| Order and Challenge | ACME only. An Order is one request to the ACME server; a Challenge is one proof of control of one name. |

The output is a Secret of type `kubernetes.io/tls` with three keys: `tls.crt` (the leaf followed by intermediates), `tls.key` (the private key) and, for most issuers, `ca.crt` (the issuing CA).

cert-manager runs three components in its namespace: the **controller**, which does the work; the **webhook**, which validates cert-manager objects when you apply them; and the **cainjector**, which copies CA bundles into webhook and API service configurations.

These defaults shape every Certificate you write:

- `duration` defaults to 90 days, and cert-manager renews when two-thirds of the lifetime has passed unless you set `renewBefore` or `renewBeforePercentage`.
- `privateKey.rotationPolicy` defaults to `Always` since 1.18: every renewal generates a new key. Before 1.18 the default was `Never`. Since 1.20 the default can no longer be switched back by feature gate.
- Without `usages`, the controller requests `digital signature` and `key encipherment`. The usage guide also lists `server auth` as a default, but the 1.21 API reference and controller do not add it, so set `usages` explicitly whenever the purpose matters.
- Only one old CertificateRequest is kept per Certificate (`revisionHistoryLimit` defaults to 1 since 1.18).

## Deploy cert-manager

Install cert-manager once per cluster, from its own pinned chart or its own static bundle, and never as a subchart of an application; two copies fight over the same resources and webhooks. cert-manager is a Kubernetes controller, so it runs only on Kubernetes; Docker Compose does not apply. Confirm your Kubernetes version is in the supported range above before you start.

### On Kubernetes With Helm

Choose Helm for every normal install and upgrade; it is the path the project documents and tests releases against. The project publishes the official chart, [`cert-manager` on Artifact Hub](https://artifacthub.io/packages/helm/cert-manager/cert-manager), also mirrored at the OCI registry used below.

Install the chart from the OCI registry, with its custom resource definitions (CRDs):

```console
$ helm install cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --namespace cert-manager --create-namespace --set crds.enabled=true
```

Install cmctl, the cert-manager command-line tool, with Go (Homebrew users can run `brew install cmctl`):

```console
$ go install github.com/cert-manager/cmctl/v2@v2.6.2
```

Wait until the API answers; it prints `The cert-manager API is ready`:

```console
$ cmctl check api --wait=2m
```

Running pods are not enough: the API is ready only when the webhook answers admission requests. If the check times out, go to Applying a cert-manager Object Times Out in When It Breaks.

Before an upgrade, read the release notes for every minor version you cross. For example, 1.21 removed the Helm values `prometheus.servicemonitor.targetPort`, `prometheus.servicemonitor.path` and `prometheus.podmonitor.path`, and the chart's schema rejects leftover keys, so an upgrade with an old values file fails validation. Helm uninstall keeps the CRDs, and with them every Certificate and Issuer, since 1.15.

### On Kubernetes With Manifests

Use the static bundle where Helm is not available. The project attaches it to every GitHub release, with the CRDs, the controller, the webhook, and the cainjector all in one file:

```console
$ kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.21.3/cert-manager.yaml
```

Confirm the API is ready the same way as after a Helm install, with `cmctl check api --wait=2m`. There is no values file, so every setting you would otherwise pass with `--set` is a manifest edit instead, and an upgrade means downloading and reapplying the new version's bundle; move to Helm before your first cross-minor-version upgrade.

### With Docker Compose

Skip Compose. cert-manager's controller, webhook, and cainjector talk to the Kubernetes API server and to each other over its admission and conversion webhooks, so none of them has a meaning outside a Kubernetes cluster.

Both forms above are a lab starting point. Scale the controller for availability, keep CA private keys and ACME account keys backed up as [Backing Up and Restoring](#backing-up-and-restoring) describes, and see the [Secrets manual](/docs/secrets/) for keeping DNS-01 provider credentials out of a values file in git.

## Issuing From a Private CA

A private CA issuer signs certificates with a CA key held in a Secret. It is the quickest way to get internal certificates, and the place to learn the resource chain. The pattern has two steps: a self-signed issuer creates a CA certificate, then a CA issuer uses that certificate to sign everything else.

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

Set a subject on a self-signed certificate: its issuer name is copied from its subject, and RFC 5280 does not allow an empty issuer. `isCA: true` adds the `cert sign` usage for you. Because `rotationPolicy` defaults to `Always`, this root gets a new key when it renews after two-thirds of its 90 days, and clients that trust only the old root stop trusting new leaves; Rotating a CA Issuer explains how to change a CA deliberately.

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

For a CA used from every namespace, make it a ClusterIssuer and put its Secret in the `cert-manager` namespace. The CA issuer does not publish revocation data. Its `crlDistributionPoints` and `ocspServers` fields only write URLs into issued certificates; you run the CRL or OCSP service yourself.

## Issuing and Inspecting a Certificate

With a Ready issuer, request a certificate for one server name. Save this as `service.yaml`:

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

Export only the public certificate from the Secret. The command never reads `tls.key`:

```console
$ kubectl get secret service-tls -n pki-lab -o jsonpath='{.data.tls\.crt}' | base64 --decode > service.pem
```

Check the names, issuer and dates:

```console
$ openssl x509 -in service.pem -noout -subject -issuer -dates -ext subjectAltName
```

The SAN contains `service.example.test` and the issuer is the lab root. Read the dates rather than assuming them: an issuer can return a shorter lifetime than you asked for.

Export the CA certificate, again without the key:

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

These checks prove the Secret is correct, not that the application serves it. Connect to the application with `openssl s_client` and compare the serial number it presents with the Secret's.

## Issuing From Let's Encrypt With ACME

For names the public internet resolves, an ACME issuer gets certificates from a public CA such as Let's Encrypt. ACME (Automatic Certificate Management Environment, RFC 8555) proves you control each name through a **challenge**: HTTP-01 serves a token at `http://<name>/.well-known/acme-challenge/<token>` on port 80, and DNS-01 publishes a TXT record at `_acme-challenge.<name>`. Only DNS-01 can issue wildcard certificates.

Start with the staging server, which has much higher rate limits and issues untrusted certificates, then switch the `server` URL to production (`https://acme-v02.api.letsencrypt.org/directory`). Save this as `letsencrypt-staging.yaml`:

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

To use DNS-01, replace the solver. This one uses Cloudflare with an API token stored in a Secret named `cloudflare-api-token` (key `api-token`) in the `cert-manager` namespace:

```yaml
    solvers:
      - dns01:
          cloudflare:
            apiTokenSecretRef:
              name: cloudflare-api-token
              key: api-token
```

cert-manager has built-in DNS-01 support for ACMEDNS, Akamai, Azure DNS, Cloudflare, Google Cloud DNS, Route 53, DigitalOcean and RFC 2136; other providers need a community webhook, which can read the DNS credentials you give it. To avoid granting write access to a whole zone, delegate `_acme-challenge.<name>` with a CNAME to a smaller zone and set `cnameStrategy: Follow` on the solver.

Three Let's Encrypt behaviors matter for planning:

- **Lifetimes are shrinking.** The default profile issues 90-day certificates until 2027-02-10, then 64-day, then 45-day from 2028-02-16. cert-manager renews at two-thirds of the actual lifetime, so the defaults adapt; a fixed `renewBefore` larger than the new lifetime does not. Use `renewBeforePercentage` instead of `renewBefore` on ACME certificates.
- **Profiles.** Since cert-manager 1.18, `spec.acme.profile` selects an ACME profile, such as `tlsserver` for 45-day certificates now or `shortlived` for six-day certificates.
- **Rate limits.** Production allows 50 new certificates per registered domain and 5 certificates for the same exact set of names every 7 days, and 5 failed validations per name per account per hour. A broken solver retried in a loop hits these; fix the cause on staging.

cert-manager 1.21 adds experimental support for ACME Renewal Information (ARI, RFC 9773), which lets the CA tell clients when to renew, behind the `ACMEUseARI` feature gate. Let's Encrypt exempts ARI-timed renewals from its rate limits.

## Requesting Certificates From Ingress and Gateway Resources

Writing a Certificate for every host is optional: cert-manager can read your routing objects and create the Certificate itself. Annotate an Ingress with `cert-manager.io/cluster-issuer` (or `cert-manager.io/issuer` for a namespaced issuer), and cert-manager creates a Certificate named after each `tls[].secretName`, with the hosts in `tls[].hosts` as its names:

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

Gateway API support must be enabled. Install the Gateway API CRDs first, then set the Helm value and restart cert-manager, which checks for the CRDs only at startup:

```console
$ helm upgrade cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --namespace cert-manager --reuse-values --set config.gatewayAPI.enabled=true
```

Then annotate a Gateway the same way. cert-manager creates a Certificate for each HTTPS listener from its `hostname` and the Secret named in `tls.certificateRefs`. In 1.21 the old configuration names `enableGatewayAPI` and `enableGatewayAPIListenerSet` are deprecated in favor of `gatewayAPI.enabled` and `gatewayAPI.enableListenerSet`; ListenerSet support is alpha.

## Distributing Trust With trust-manager

Issuing certificates from a private CA is half the job; every client must also trust that CA. trust-manager, a companion project, copies CA certificates into ConfigMaps or Secrets in the namespaces that need them, through a `Bundle` resource (API `trust.cert-manager.io/v1alpha1`).

Install trust-manager next to cert-manager:

```console
$ helm upgrade trust-manager oci://quay.io/jetstack/charts/trust-manager --install --namespace cert-manager --wait
```

Sources are read from the trust namespace, `cert-manager` by default. This Bundle publishes the lab CA, stored in a Secret named `lab-root-ca` in that namespace, as `trust-bundle.pem` in a ConfigMap in every namespace labeled `trust=lab`:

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

Mount the ConfigMap into clients and point them at the file. A source with `useDefaultCAs: true` adds the public CA bundle trust-manager ships; upgrade to 0.26.0 or later if you use it, because the 0.25.0 default bundle still trusted CA certificates since withdrawn after a compromise.

## Making Applications Pick Up Renewed Certificates

A renewed Secret helps only if the application reads it. Kubernetes updates a Secret mounted as a volume after a delay, but a Secret mounted with `subPath` is never updated, and a Secret exposed as environment variables never changes inside a running process. Many servers also read their certificate once at startup.

Document how each consumer reloads: it watches the file, it reloads on a signal, it needs a rolling restart, or its controller reloads it (most ingress controllers and gateways watch their Secrets). For consumers that need a restart, a controller that restarts workloads when a referenced Secret changes closes the gap.

Run a renewal drill on each consumer. Force a renewal:

```console
$ cmctl renew service -n pki-lab
```

Then record the old serial, the new serial in the Secret, and the serial a new TLS connection presents. The drill fails if the application still serves the old serial past your allowed interval, even though the Certificate is Ready.

## Rotating a CA Issuer

A CA issuer does not rotate the CA in its Secret, and it performs no check of a leaf's lifetime against the CA's: it can issue a leaf that outlives its CA. Track the expiry of every certificate in the chain, not only the leaves.

Replacing the CA safely is a trust-anchor rotation, and the general procedure lives in the [mTLS and X.509 Field Manual](/docs/mtls_x509/). With cert-manager, the steps map like this:

1. Create a new CA Secret and a new Issuer for it; leave the old Issuer running.
2. Add the new CA certificate as a second source in the trust-manager Bundle, and confirm every client has the bundle with both CAs.
3. Point Certificates at the new Issuer by changing `issuerRef`; cert-manager reissues them.
4. Confirm every application serves a certificate from the new CA.
5. After the old leaves expire, remove the old CA from the Bundle and delete the old Issuer.

A compromised CA is different: keeping the overlap keeps the attacker's certificates valid. Decide that trade-off with the service owners. cert-manager provides no revocation service.

## Monitoring Certificates

Alert on what expires and on what fails to reconcile, and deliver those alerts by a path that does not depend on the failing issuer. The controller exports Prometheus metrics for every Certificate, including `certmanager_certificate_expiration_timestamp_seconds`, `certmanager_certificate_renewal_timestamp_seconds` and `certmanager_certificate_ready_status`.

This rule fires for any certificate expiring within seven days:

```yaml
groups:
  - name: cert-manager
    rules:
      - alert: CertificateExpiringSoon
        expr: certmanager_certificate_expiration_timestamp_seconds - time() < 7 * 24 * 3600
        for: 1h
        labels:
          severity: warning
        annotations:
          summary: "Certificate {{ $labels.namespace }}/{{ $labels.name }} expires within 7 days"
```

Add a second rule on `certmanager_certificate_ready_status{condition="False"} == 1`. Separately, probe the certificate each application actually serves, since a Ready Certificate does not prove the application reloaded. The [Prometheus Field Manual](/docs/prometheus/) covers rules and alert routing.

## Running Disconnected

In a cluster with no internet access, list each issuer's real dependencies instead of calling the whole setup offline. An ACME issuer needs the ACME server, the public validation path or a DNS API. A private CA issuer needs only the cluster and its CA Secret. Vault or step-ca issuers need their service and its storage.

Carry these into the disconnected environment: the cert-manager chart and its images (controller, webhook, cainjector and startup API check), cmctl, trust-manager and its trust package image if you use it, issuer configuration, public trust bundles and these recovery instructions. Keep CA signing keys on separate, protected media.

Set the renewal margin from the longest planned disconnection, recovery time and clock error. Certificates do not gain lifetime when the issuer is unreachable, and setting clocks back is not a renewal strategy. Test it: keep the application serving, block only the issuer, watch renewal attempts fail with clear events, then restore the path before expiry and measure recovery.

## Backing Up and Restoring

Back up the objects that describe intent and the Secrets that would be expensive or impossible to recreate. Issuers, ClusterIssuers and Certificates describe intent. The Secrets to keep are each CA issuer's CA Secret, each ACME issuer's account key Secret and DNS provider credentials, and the Secrets of any external issuer's authentication. Encrypt the backup; it holds signing keys.

Leave out Orders, Challenges and CertificateRequests. They record one-time events, backup tools do not restore their status, and a restored copy confuses the controller. Leave out Certificates created from Ingress annotations too; cert-manager recreates them.

Restore in this order: CRDs and cert-manager, then Secrets, then Issuers and ClusterIssuers, then Certificates and Ingresses. If cert-manager finds a Certificate with no Secret, it issues a new certificate, which for ACME spends rate limit. With Velero, include cluster-scoped resources and restore in two passes: everything except Certificates first, then the Certificates you created by hand. The [Velero Field Manual](/docs/velero/) covers the tool.

Accept a restore only after you issue a fresh certificate from each restored issuer, verify it, and see a client connect with it.

## When It Breaks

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

A request that is not approved points at an approval policy; an issuer that is not Ready points at its Secret or account; an ACME request continues into its Order and Challenge, below. After fixing the cause, trigger a new attempt:

```console
$ cmctl renew <name> -n <namespace>
```

Do not delete the destination Secret to force renewal: that removes a working certificate before a replacement exists.

### HTTP-01 Challenge Stays Pending

Symptom: the Challenge reports `Waiting for http-01 challenge propagation`. cert-manager runs a self-check, fetching the token itself, before it asks the CA to validate. In order of likelihood: the solver's Ingress uses the wrong class, a firewall or load balancer blocks port 80, DNS for the name points elsewhere, or the cluster cannot reach its own public address (NAT loopback or split-horizon DNS), so the self-check fails although the CA could succeed.

Read the solver's own reason:

```console
$ kubectl describe challenge <challenge-name> -n <namespace>
```

Fetch the token URL from outside the cluster; the response body must be the token:

```console
$ curl -v http://portal.example.com/.well-known/acme-challenge/<token>
```

If the outside fetch works and only the in-cluster self-check fails, fix in-cluster DNS or hairpin routing.

### DNS-01 Challenge Stays Pending

Symptom: the Challenge reports `Waiting for dns-01 challenge propagation`. In order of likelihood: the DNS provider credentials are wrong or lack permission, the solver targets the wrong zone, or the cluster's resolver returns stale or filtered answers.

Find the authoritative name servers for the zone:

```console
$ dig +short NS example.com
```

Ask one of them for the TXT record directly:

```console
$ dig +short TXT _acme-challenge.portal.example.com @<authoritative-server>
```

No record means the solver never wrote it: check the credentials and events. A record that exists while the self-check still fails means the cluster resolver is the problem; point the self-check at public resolvers with the controller flags `--dns01-recursive-nameservers-only` and `--dns01-recursive-nameservers=<ip>:53`, set through the chart's `extraArgs`.

### Applying a cert-manager Object Times Out

Symptom: `kubectl apply` fails with `failed calling webhook "webhook.cert-manager.io"` and `context deadline exceeded`, `i/o timeout` or `connection refused`. The API server cannot reach the webhook pod.

Check that the webhook Service has endpoints:

```console
$ kubectl get endpoints cert-manager-webhook -n cert-manager
```

`<none>` means the webhook pod is not Ready; read its logs. Endpoints present with `i/o timeout` means a network block between the control plane and the pod: on private clusters and with network policies, allow the control plane to reach the webhook on TCP 10250, its default port.

### Issuance Repeats Until a Rate Limit Is Hit

Symptom: events show a new CertificateRequest every few minutes, and the ACME server eventually refuses with a rate limit error. In order of likelihood: `renewBefore` is longer than the lifetime the CA actually issues, two Certificates write the same Secret, or a stale ARI renewal window from a previous certificate (fixed in 1.21.3).

Compare the renewal time with the certificate's lifetime:

```console
$ kubectl get certificate <name> -n <namespace> -o jsonpath='{.status.renewalTime}{"\n"}{.status.notAfter}{"\n"}'
```

A renewal time at or before issuance means the window is wrong: switch to `renewBeforePercentage`. Search for a second Certificate with the same `secretName` and remove the duplicate.

### The Application Still Serves the Old Certificate

Symptom: the Certificate is Ready with a new expiry, and clients see the old certificate. The application has not reloaded. Compare the Secret's expiry with the served one, using the commands in Making Applications Pick Up Renewed Certificates and the [TLS and Certificates Field Manual](/docs/tls_certificates/), then reload or restart the consumer and fix its reload mechanism.

### Helm Upgrade Fails Schema Validation

Symptom: `helm upgrade` to 1.21 fails with `additional properties` errors. Your values file still sets keys the chart removed, such as `prometheus.servicemonitor.targetPort`. Delete them, read the release notes for the versions you cross, and run the upgrade again.

## Quick Reference

| Task | Command |
| --- | --- |
| Install | `helm install cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --namespace cert-manager --create-namespace --set crds.enabled=true` |
| Install without Helm | `kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.21.3/cert-manager.yaml` |
| Check the API | `cmctl check api --wait=2m` |
| All Certificates | `kubectl get certificate -A` |
| One Certificate's chain | `cmctl status certificate <name> -n <namespace>` |
| Requests | `kubectl get certificaterequest -n <namespace>` |
| ACME orders and challenges | `kubectl get order,challenge -n <namespace>` |
| Force renewal | `cmctl renew <name> -n <namespace>` |
| Renew all in a namespace | `cmctl renew --all -n <namespace>` |
| Export the public certificate | `kubectl get secret <secret> -n <namespace> -o jsonpath='{.data.tls\.crt}' \| base64 --decode` |
| Wait for Ready | `kubectl wait -n <namespace> --for=condition=Ready certificate/<name> --timeout=120s` |

| Certificate Field | Default or Meaning |
| --- | --- |
| `duration` | 90 days |
| `renewBefore` / `renewBeforePercentage` | Renew this long, or this percentage of the lifetime, before expiry; otherwise at two-thirds of the lifetime |
| `privateKey.rotationPolicy` | `Always` since 1.18 |
| `usages` | Set explicitly; unset requests `digital signature` and `key encipherment` |
| `isCA` | Issue a CA certificate |
| `issuerRef` | `name`, `kind` (`Issuer` or `ClusterIssuer`), `group` |

| Annotation | Effect |
| --- | --- |
| `cert-manager.io/cluster-issuer` | Create Certificates for this Ingress or Gateway from a ClusterIssuer |
| `cert-manager.io/issuer` | The same, from an Issuer in the same namespace |
| `cert-manager.io/duration`, `cert-manager.io/renew-before` | Set lifetime and renewal on the created Certificate |

## Sources

- [cert-manager supported releases](https://cert-manager.io/docs/releases/): release dates, support windows and supported Kubernetes versions.
- [cert-manager v1.21.3 release](https://github.com/cert-manager/cert-manager/releases/tag/v1.21.3) and [release list](https://github.com/cert-manager/cert-manager/releases): current versions, the 1.21 breaking Helm changes, ARI support and the 1.18 default changes.
- [Helm installation](https://cert-manager.io/docs/installation/helm/) and [verifying the installation](https://cert-manager.io/docs/installation/verify/): install command, CRD handling and `cmctl check api`.
- [`cert-manager` on Artifact Hub](https://artifacthub.io/packages/helm/cert-manager/cert-manager): the official chart listing, current and past chart versions.
- [cert-manager v1.21.3 release assets](https://github.com/cert-manager/cert-manager/releases/tag/v1.21.3): the static `cert-manager.yaml` and `cert-manager.crds.yaml` bundles.
- [Certificate resource](https://cert-manager.io/docs/usage/certificate/): defaults for duration, renewal, key rotation and usages.
- [SelfSigned](https://cert-manager.io/docs/configuration/selfsigned/) and [CA](https://cert-manager.io/docs/configuration/ca/) issuers: CA bootstrap, subject requirement, no CA rotation and no leaf lifetime check.
- [ACME issuer](https://cert-manager.io/docs/configuration/acme/) and [DNS-01](https://cert-manager.io/docs/configuration/acme/dns01/): solvers, the `profile` field, built-in DNS providers, CNAME delegation and self-check nameserver flags.
- [Ingress](https://cert-manager.io/docs/usage/ingress/) and [Gateway API](https://cert-manager.io/docs/usage/gateway/) usage: annotations and `config.gatewayAPI.enabled`.
- [trust-manager](https://cert-manager.io/docs/trust/trust-manager/) and its [releases](https://github.com/cert-manager/trust-manager/releases): Bundle API, install command and the 0.26.0 default bundle fix.
- [cmctl reference](https://cert-manager.io/docs/reference/cmctl/) and [cmctl releases](https://github.com/cert-manager/cmctl/releases): commands and current version.
- [Troubleshooting](https://cert-manager.io/docs/troubleshooting/), [ACME troubleshooting](https://cert-manager.io/docs/troubleshooting/acme/) and [webhook troubleshooting](https://cert-manager.io/docs/troubleshooting/webhook/): the resource walk, challenge messages and webhook errors.
- [Backup and restore](https://cert-manager.io/docs/devops-tips/backup/): what to back up, what to exclude and restore order.
- [Let's Encrypt rate limits](https://letsencrypt.org/docs/rate-limits/), [profiles](https://letsencrypt.org/docs/profiles/) and [lifetime changes](https://letsencrypt.org/2025/12/02/from-90-to-45/): limits, profile lifetimes and dates.
- [Kubernetes Secrets](https://kubernetes.io/docs/concepts/configuration/secret/): how mounted Secrets update and the `subPath` exception.
