---
title: "mTLS and X.509 Field Manual"
description: "Mutual TLS from design to rotation: a private CA hierarchy, separate client and server identities, enforcement at the proxy and in code, and trust rotation without an outage."
sidebar:
  label: "mTLS and X.509"
  order: 33
---

Download the [mTLS and X.509 PDF](/field-manuals/mtls_x509.pdf) for offline use, the [EPUB](/field-manuals/epub/mtls_x509.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#mtls-and-x509-field-manual).

## About This Manual

This manual covers mutual TLS (mTLS), where both ends of a connection present certificates, and the X.509 design decisions behind it: how to lay out a private CA hierarchy, how to give servers and clients separate identities, how to enforce client certificates at a proxy and in application code, how to issue through step-ca (Smallstep's open source online CA) and cert-manager, and how to rotate a CA without cutting anyone off. Read the [TLS and Certificates Field Manual](/docs/tls_certificates/) first; it covers reading certificates, chains, file formats, trust stores and server-side failures, and this manual builds on it. You need OpenSSL, curl and a scratch directory. The lab CA in this manual is a learning tool and a starting point for design, not a production PKI (public key infrastructure, the keys, CAs and processes that issue certificates).

It was written against **OpenSSL 3.5 LTS** (3.5.10, released 2026-12-01), and every OpenSSL command also runs on the 4.1 feature series. The step-ca commands match the **step CLI 0.31.0** (released 2026-09-25) and the step-ca documentation; the cert-manager example matches **cert-manager 1.21.3** (released 2026-10-23). Every command, directive and API was checked against official documentation on 2026-12-09. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

In ordinary TLS only the server proves who it is. In mutual TLS the server also asks the client for a certificate, and the client proves it holds the matching private key. Both sides then know which identity is on the other end before a single application byte moves.

You meet mTLS between services inside a platform, between devices and the broker they report to, on administrative APIs, in service meshes such as [Istio](/docs/istio/), and in workload identity systems such as [SPIRE](/docs/spire/), which issue and rotate these certificates for you. For example, a sensor gateway presents a certificate naming `spiffe://example.internal/gateway/site-3`; the ingest API accepts the connection only if that certificate chains to the platform's private CA.

A valid client certificate proves identity, not permission. Keep three checks distinct:

- **Chain validation:** was the certificate issued through a path that ends at a CA you trust?
- **Identity validation:** is the peer the service or workload you expect, by the name in its certificate?
- **Authorization:** may that identity perform this operation on this resource?

The TLS layer answers the first two. Your application or proxy policy must answer the third. Write the authorization rule beside the identity rule: the gateway above may submit measurements for site 3, not administer every site. Treating "presented a certificate from our CA" as "may do anything" is a common and costly mTLS design mistake.

Client certificates now come from a private CA. Public CAs are removing the client authentication purpose from the certificates they issue; Let's Encrypt removed it from its default profile on 2026-02-11 and retired its last client profile on 2026-07-08. The [TLS and Certificates Field Manual](/docs/tls_certificates/) has the details.

## The X.509 Fields That Carry Identity

With the checks named, look at where a certificate stores the identity and the limits a verifier enforces. A verifier's policy decides how each field is used; the certificate only carries them.

| Field | What It Means for mTLS |
| --- | --- |
| Subject Alternative Name (SAN) | The identity. `DNS:` for a host name, `IP:` for an address, `URI:` for a workload identity such as a SPIFFE ID. Do not rely on the Subject's Common Name. |
| Extended Key Usage (EKU) | `serverAuth` for a server, `clientAuth` for a client. Issue them separately so a stolen client key cannot impersonate a server. |
| Key Usage | `digitalSignature` for an ECDSA leaf; `keyCertSign` and `cRLSign` for a CA. |
| Basic Constraints | `CA:TRUE` with an optional `pathlen`, the number of CA levels allowed below this one; `CA:FALSE` on a leaf. |
| Name Constraints | On a CA: the names it may issue for. A CA limited to `.example.internal` cannot issue a valid certificate for `www.example.org`. |
| Authority and Subject Key Identifiers | Hashes that link a certificate to its issuer. Strict verifiers require them. |
| Validity | The window in which the certificate can be accepted. |
| Serial and Issuer | Together they identify a certificate in revocation lists and CA audit logs. |

A **SPIFFE ID** is a URI of the form `spiffe://<trust-domain>/<path>`, defined by the SPIFFE (Secure Production Identity Framework for Everyone) standard. Putting one in a URI SAN by hand does not make an ordinary HTTPS client check it. Host name verification and workload identity authorization are different policies, implemented by different code.

## Designing the CA Hierarchy

Before you issue anything, decide which keys sign what, because that layout decides how much a single lost key costs you.

Use two tiers. The **root** CA signs only intermediates; keep its key offline or in a hardware security module, and bring it out a few times a year. **Intermediate** CAs sign leaves; each one runs inside an issuance service and carries a scope (a site, an environment, a purpose), a lifetime shorter than the root's, and a recovery plan. If an intermediate leaks, you revoke it and distribute nothing new to verifiers, because they trust the root.

Set limits in the CA certificates themselves:

- `pathlen:1` on the root and `pathlen:0` on an intermediate stop an intermediate from creating further CAs.
- Name constraints on an intermediate restrict the names it can issue for, so a compromise of a site CA cannot mint identities for another domain.
- Separate intermediates for servers and clients, or for each environment, keep a mistake in one from spreading.

Decide who may request each name and how the CA authenticates the request. Automating issuance without checking name ownership automates impersonation. Record the issuer's policy and audit trail, not only its API.

Choose lifetimes together with renewal reliability. A 24-hour leaf limits a stolen key's value, but only if renewal works every day. A site that loses its link to the CA for a week needs either a local issuer, longer leaves, or both, plus reliable local time, since every validity check depends on the clock.

## Deciding How Revocation Works

Revocation is how you invalidate a certificate before it expires, and in a private PKI you build it yourself. There are three options:

- **CRL (certificate revocation list):** the CA publishes a signed list of revoked serials, and the verifier loads it. nginx reads one with `ssl_crl`; HAProxy with `crl-file` on the `bind` line. The list must be refreshed before it expires or verification fails.
- **OCSP (Online Certificate Status Protocol):** the verifier asks a responder about one certificate. Public CAs are shutting OCSP down, and most TLS libraries do not query it unless the application asks.
- **Short lifetimes:** issue leaves that live for hours or days and stop renewing a revoked identity. The exposure is bounded by the remaining lifetime.

Do not assume a TLS library fetches revocation data for you. For each verifier, write down whether it checks revocation, how fresh the data must be, and whether an unreachable source means reject or accept. Short lifetimes plus an issuer that refuses revoked identities is the simplest design that works offline.

## Building a Lab CA Hierarchy

Now build the two-tier design in a scratch directory to see each decision as a command. Nothing generated here belongs in a production trust store. The keys are unencrypted only so the exercise runs without prompts.

:::caution
These commands create signing keys. Use a private scratch directory, never reuse these keys, and delete them when you finish.
:::

Make new files readable only by you, for this shell:

```console
$ umask 077
```

Generate the root key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out root.key
```

Create the root certificate. `pathlen:1` allows one CA level below it, and the Key Usage limits the key to signing certificates and CRLs:

```console
$ openssl req -new -x509 -key root.key -sha256 -days 30 -subj '/CN=Field Lab Root' -addext 'basicConstraints=critical,CA:TRUE,pathlen:1' -addext 'keyUsage=critical,keyCertSign,cRLSign' -out root.pem
```

Generate the intermediate key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out issuer.key
```

Create the intermediate's signing request:

```console
$ openssl req -new -key issuer.key -subj '/CN=Field Lab Issuer' -out issuer.csr
```

Save the intermediate's extensions as `issuer.ext`. The name constraints permit DNS names under `example.internal` and URIs whose host is `example.internal`:

```ini
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,keyCertSign,cRLSign
nameConstraints=critical,permitted;DNS:.example.internal,permitted;URI:example.internal
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
```

Sign the intermediate with the root:

```console
$ openssl x509 -req -in issuer.csr -CA root.pem -CAkey root.key -CAcreateserial -days 20 -sha256 -extfile issuer.ext -out issuer.pem
```

Verify the intermediate under strict rules:

```console
$ openssl verify -x509_strict -CAfile root.pem issuer.pem
```

`openssl x509 -req` is a signer, not a CA. It keeps no database of what it issued, runs no approval step, publishes no revocation data and is unsafe for concurrent issuance. Use an operational CA such as step-ca for those duties.

## Issuing Server and Client Identities

With the intermediate in place, issue one identity for the server and a different one for the client. Each gets its own key and its own purpose; sharing a key between services makes ownership, revocation and incident scope ambiguous.

Generate the server key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server.key
```

Create the server's request:

```console
$ openssl req -new -key server.key -subj '/CN=api.example.internal' -out server.csr
```

Save `server.ext` with the server's DNS name and the `serverAuth` purpose:

```ini
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
subjectAltName=DNS:api.example.internal
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
```

Sign the server certificate for two days:

```console
$ openssl x509 -req -in server.csr -CA issuer.pem -CAkey issuer.key -CAcreateserial -days 2 -sha256 -extfile server.ext -out server.pem
```

Generate a separate client key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out client.key
```

Create the client's request:

```console
$ openssl req -new -key client.key -subj '/CN=reader' -out client.csr
```

Save `client.ext` with a URI identity and the `clientAuth` purpose:

```ini
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=clientAuth
subjectAltName=URI:spiffe://example.internal/workload/reader
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
```

Sign the client certificate, reusing the intermediate's serial file:

```console
$ openssl x509 -req -in client.csr -CA issuer.pem -CAkey issuer.key -CAserial issuer.srl -days 2 -sha256 -extfile client.ext -out client.pem
```

## Testing Identity, Purpose and Constraints

A lab that tests only the valid certificate cannot prove the verifier checks anything, so run each check both ways.

Verify the server's chain, purpose and name together:

```console
$ openssl verify -x509_strict -CAfile root.pem -untrusted issuer.pem -purpose sslserver -verify_hostname api.example.internal server.pem
```

Verify the client's chain and purpose:

```console
$ openssl verify -x509_strict -CAfile root.pem -untrusted issuer.pem -purpose sslclient client.pem
```

Both print `OK`. Now ask for the wrong server name:

```console
$ openssl verify -CAfile root.pem -untrusted issuer.pem -verify_hostname wrong.example.internal server.pem
```

This fails with `error 62 at 0 depth lookup: hostname mismatch`. Use the client certificate as a server:

```console
$ openssl verify -CAfile root.pem -untrusted issuer.pem -purpose sslserver client.pem
```

This fails with `error 26 at 0 depth lookup: unsuitable certificate purpose`. Leave out the intermediate:

```console
$ openssl verify -CAfile root.pem server.pem
```

This fails with `error 20`: the verifier cannot complete the path. Supplying the intermediate with `-untrusted` makes it chain material, not a new trust anchor; trust stays rooted in `root.pem`.

To see the name constraints work, sign a certificate for `www.example.org` with the same intermediate (use a `server.ext` copy with that name) and verify it. It fails with `error 47 at 0 depth lookup: permitted subtree violation`.

## Assembling the Presented Chain

Each side sends its leaf and the intermediates; the root travels separately as trust material. Keep the two roles apart in file names and configuration.

Assemble the server's chain, leaf first:

```console
$ cat server.pem issuer.pem > server-chain.pem
```

Assemble the client's chain:

```console
$ cat client.pem issuer.pem > client-chain.pem
```

After deployment, inspect the file the application loads, not the one in your source directory. A container mount or copied configuration may not hold the same bytes.

## Requiring Client Certificates at a Proxy

A reverse proxy is the usual place to enforce mTLS, because it terminates TLS before traffic reaches the application. The [nginx](/docs/nginx/) and [HAProxy](/docs/haproxy/) manuals cover the full listener configuration; these are the lines that turn client verification on.

In an nginx `server` block, require a client certificate that chains to your CA:

```nginx
ssl_client_certificate /etc/nginx/tls/client-ca.pem;
ssl_verify_client on;
ssl_verify_depth 2;
```

nginx sends the names of the CAs in `ssl_client_certificate` to clients during the handshake; when you do not want that list disclosed, its documentation points to `ssl_trusted_certificate` instead. `ssl_verify_depth` defaults to 1; raise it if client chains carry more intermediates. The verification result is in the `$ssl_client_verify` variable.

In HAProxy, the requirement sits on the `bind` line:

```haproxy
bind :443 ssl crt /etc/haproxy/tls/server.pem ca-file /etc/haproxy/tls/client-ca.pem verify required
```

In Envoy, configure a `DownstreamTlsContext` with a validation context and `require_client_certificate: true`. An `UpstreamTlsContext` authenticates the other direction, Envoy to its backends, and does not enforce client certificates.

For every proxy, test three clients: no certificate, a trusted certificate and a certificate from an unrelated CA. If the proxy passes the client identity to the backend in a header, overwrite that header at the proxy on every request and block direct access to the backend; otherwise any client can send the header itself.

## Connecting With curl and OpenSSL

From the client side, present your identity while keeping server verification on.

Call the API with a client certificate:

```console
$ curl --fail --show-error --cacert root.pem --cert client-chain.pem --key client.key https://api.example.internal/
```

Inspect the same handshake with OpenSSL, with name checking and an abort on any verification error:

```console
$ openssl s_client -connect api.example.internal:443 -servername api.example.internal -verify_hostname api.example.internal -verify_return_error -CAfile root.pem -cert client.pem -cert_chain issuer.pem -key client.key -brief </dev/null
```

A successful run prints `Verification: OK` and `Verified peername: api.example.internal`. Without `-verify_return_error`, `s_client` prints a verification error and continues, so a diagnostic session is not an acceptance test. A valid handshake followed by an HTTP 403 can be correct: the identity was accepted and authorization refused it.

## Using a Client Certificate in Python

Application code needs the same three pieces: the trust root, the client chain and the client key. Python's default context keeps server verification and host name checking on. Save this as `client.py` in the lab directory:

```python
import ssl
import urllib.request

context = ssl.create_default_context(cafile="root.pem")
context.minimum_version = ssl.TLSVersion.TLSv1_2
context.load_cert_chain("client-chain.pem", "client.key")

with urllib.request.urlopen(
    "https://api.example.internal/healthz",
    context=context,
    timeout=5,
) as response:
    print(response.status)
```

Since Python 3.13 the default context applies OpenSSL's strict X.509 checks, so certificates without Authority Key Identifiers, or CA certificates without Key Usage, fail here while curl accepts them; the lab certificates above pass. Do not turn off `check_hostname` to accept a certificate issued for the wrong name; fix the issuance. Treat a timeout as a different result from a verification failure.

## Using a Client Certificate in Go

Go's `crypto/tls` takes the same pieces as a `tls.Config`. Load the roots and identity once, check every error, and give the client a deadline:

```go
package main

import (
	"crypto/tls"
	"crypto/x509"
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	pem, err := os.ReadFile("root.pem")
	if err != nil {
		log.Fatal(err)
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(pem) {
		log.Fatal("root.pem contains no usable certificates")
	}
	identity, err := tls.LoadX509KeyPair("client-chain.pem", "client.key")
	if err != nil {
		log.Fatal(err)
	}
	transport := &http.Transport{TLSClientConfig: &tls.Config{
		RootCAs:      roots,
		Certificates: []tls.Certificate{identity},
		MinVersion:   tls.VersionTLS12,
	}}
	client := &http.Client{Transport: transport, Timeout: 5 * time.Second}
	response, err := client.Get("https://api.example.internal/healthz")
	if err != nil {
		log.Fatal(err)
	}
	defer response.Body.Close()
	log.Printf("status=%d", response.StatusCode)
}
```

This client loads its certificate once at startup. A long-running service that must pick up renewed certificates sets `GetClientCertificate` on the `tls.Config` to load the current file on each handshake.

On a Go server, set `ClientAuth: tls.RequireAndVerifyClientCert` and `ClientCAs` to a pool holding your CA. The verified chain is then in `r.TLS.VerifiedChains`, and your handler authorizes the identity it finds there. Never set `InsecureSkipVerify` to get past a verification error.

## Issuing Through step-ca

The OpenSSL signer above has no policy, audit or renewal. step-ca, from Smallstep, is an online CA that adds them: it authenticates requests through **provisioners** (one-time tokens, OIDC single sign-on, ACME, cloud instance identity and others), applies certificate templates, and renews certificates over mTLS. Its default TLS certificate lifetime is 24 hours.

Bootstrap trust on a client. Get the root fingerprint from the CA operator through a channel you already trust, never from the CA URL itself:

```console
$ step ca bootstrap --ca-url https://ca.example.internal --fingerprint <root-sha256-fingerprint>
```

Request a server certificate; the CLI asks for a provisioner and its credential:

```console
$ step ca certificate api.example.internal server.pem server.key
```

Inspect what the CA granted, because its template and policy decide the actual names and purposes:

```console
$ step certificate inspect server.pem --short
```

Run renewal as a daemon that renews after two-thirds of the lifetime and reloads the service:

```console
$ step ca renew --daemon --exec "nginx -s reload" server.pem server.key
```

Run the daemon under your service manager so it restarts with the host. A renewed file that the application never rereads leaves the old certificate in use until it expires.

## Issuing Client Certificates With cert-manager

Inside Kubernetes, cert-manager issues and renews certificates into Secrets. The [cert-manager Field Manual](/docs/cert_manager/) covers installing it, creating a CA issuer and following a request through to a Secret. For mTLS, the part that differs is the Certificate itself: a URI identity and the client purpose. This example assumes a Ready Issuer named `lab-issuer` in the `field-lab` namespace:

```yaml
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: field-client
  namespace: field-lab
spec:
  secretName: field-client-tls
  duration: 48h
  renewBefore: 12h
  privateKey:
    algorithm: ECDSA
    size: 256
    rotationPolicy: Always
  uris:
    - spiffe://example.internal/workload/reader
  usages:
    - digital signature
    - client auth
  issuerRef:
    name: lab-issuer
    kind: Issuer
```

Without `usages`, cert-manager does not request the client purpose, so always list `client auth` and let the certificate state what it is for. Mount the Secret only into the workload that owns the identity.

## Workload Identity With SPIFFE and SPIRE

Hand-issued client certificates work for a handful of services. At scale, SPIRE, the reference implementation of SPIFFE, issues them for you: it attests each node and workload by what it can observe (for example, the Kubernetes namespace and service account), then delivers a short-lived X.509 certificate called an **SVID** (SPIFFE Verifiable Identity Document) and the trust bundle through a local socket, the Workload API, and rotates both before expiry.

In a SPIRE lab, a registered workload can fetch its SVID to check what SPIRE issued:

```console
$ spire-agent api fetch x509 -socketPath /run/spire/sockets/agent.sock
```

Applications should use a SPIFFE library that follows Workload API updates instead of copying a credential into a file. Federation between trust domains distributes bundles; it does not authorize every identity in the other domain. The [SPIRE Field Manual](/docs/spire/) covers registration, deployment and federation.

## Rotating Trust Without an Outage

Sooner or later you replace a CA: it nears expiry, its key is retired, or the hierarchy changes. Leaf rotation and trust-anchor rotation are different jobs. A new leaf from the same CA needs only a reload of the service that holds it. A new root changes what every verifier trusts, so it needs an overlap period in which both old and new are accepted.

Move through these stages and confirm each one before starting the next:

1. Old CA trusted, old leaves in use.
2. A bundle containing both the old and new CA distributed to every verifier, and confirmed loaded.
3. New leaves issued from the new CA and loaded by every service and client.
4. Fresh handshakes in both directions prove the new identities work.
5. Old leaves expire or are retired.
6. Old CA removed from the bundle, and the negative tests from Testing Identity, Purpose and Constraints repeated.

Do not remove the old CA until every peer has moved and you understand the rollback window. The inventory must include devices that connect rarely, batch jobs and disaster-recovery copies; silence from a peer does not prove it updated.

Plan renewal lead time from issuance delay, delivery delay, reload delay and the longest expected link outage. A process can hold a certificate in memory after its file changes, and an established TLS session can outlive the certificate that started it, so test a new connection and a long-lived one during every rotation.

A compromised CA is not a scheduled rotation. Keeping the overlap open also keeps the attacker's certificates valid, so decide the trade between containment and availability explicitly with the service owners.

## When It Breaks

### Handshake Fails With `certificate required`

Symptom: the client sees `tlsv13 alert certificate required` (TLS alert 116) or `peer did not return a certificate`. The server demands a client certificate and received none. In order of likelihood: the client was not given one, its certificate and key paths are wrong, or the client did not offer it because its CA is not in the list the server sent.

Connect with OpenSSL and present the identity explicitly:

```console
$ openssl s_client -connect api.example.internal:443 -servername api.example.internal -CAfile root.pem -cert client.pem -cert_chain issuer.pem -key client.key -brief </dev/null
```

If this works, fix the client's configuration. If it fails the same way, check the server's accepted CA file.

### Server Rejects the Client Certificate as `unknown ca`

Symptom: the client sees `alert unknown ca` or `bad certificate`, and the server log shows a verification error. The client certificate does not chain to the CA the server trusts, most often because the client sent only its leaf and the server trusts only the root.

Verify the client chain against the server's CA file:

```console
$ openssl verify -CAfile client-ca.pem -untrusted issuer.pem -purpose sslclient client.pem
```

Send the chain (`client-chain.pem`) instead of the leaf, or add the intermediate to the server's accepted CA file.

### Verification Fails With `unsuitable certificate purpose`

Symptom: `error 26` or `unsupported certificate purpose`. A server certificate is being used as a client certificate, or the reverse. Read the purpose:

```console
$ openssl x509 -in client.pem -noout -ext extendedKeyUsage
```

Reissue with `clientAuth` for clients and `serverAuth` for servers. In cert-manager, set `usages` explicitly.

### Verification Fails With `permitted subtree violation`

Symptom: `error 47`. The certificate names something outside the issuing CA's name constraints. Compare the two:

```console
$ openssl x509 -in issuer.pem -noout -ext nameConstraints
```

Issue the name from a CA whose constraints permit it. A leading dot (`.example.internal`) matches names below the domain, not the domain itself.

### Client Certificate From a Public CA Stopped Working

Symptom: a client that used a publicly issued certificate fails after its latest renewal. Public CAs no longer include `clientAuth`. Confirm it:

```console
$ openssl x509 -in client.pem -noout -ext extendedKeyUsage
```

If only `TLS Web Server Authentication` appears, move the client to a private CA and add that CA to the server's accepted list.

### Works in curl, Fails in the Application

Symptom: curl with the same files succeeds and the application fails. In order of likelihood: the application uses its own trust store, loads only the leaf instead of the chain, or applies stricter checks (Python 3.13 and later). Run the strict check that matches Python's behavior:

```console
$ openssl verify -x509_strict -CAfile root.pem -untrusted issuer.pem client.pem
```

Fix the certificates if strict checking fails; otherwise point the application at the same root and chain files curl used.

### Handshake Succeeds and the Request Is Denied

Symptom: `Verification: OK` in `s_client`, and the application returns 401 or 403. This is authorization, not TLS. Read the identity the server accepted from its log or the identity header, compare it with the policy for that resource, and fix the policy or the identity. Do not widen the trusted CA list to make it pass.

## Quick Reference

| Task | Command |
| --- | --- |
| Read identity fields | `openssl x509 -in client.pem -noout -ext subjectAltName,extendedKeyUsage` |
| Verify a server identity | `openssl verify -x509_strict -CAfile root.pem -untrusted issuer.pem -purpose sslserver -verify_hostname <name> server.pem` |
| Verify a client identity | `openssl verify -x509_strict -CAfile root.pem -untrusted issuer.pem -purpose sslclient client.pem` |
| Read name constraints | `openssl x509 -in issuer.pem -noout -ext nameConstraints` |
| mTLS request with curl | `curl --cacert root.pem --cert client-chain.pem --key client.key https://<name>/` |
| mTLS handshake with OpenSSL | `openssl s_client -connect <name>:443 -servername <name> -verify_hostname <name> -verify_return_error -CAfile root.pem -cert client.pem -cert_chain issuer.pem -key client.key -brief </dev/null` |
| Bootstrap step-ca trust | `step ca bootstrap --ca-url <url> --fingerprint <fingerprint>` |
| Renew with step-ca | `step ca renew --daemon --exec "<reload command>" server.pem server.key` |

| Setting | Where | Meaning |
| --- | --- | --- |
| `ssl_verify_client on` | nginx | Require and verify a client certificate |
| `ssl_client_certificate <file>` | nginx | CAs that client certificates must chain to |
| `verify required` with `ca-file <file>` | HAProxy `bind` | Require a client certificate from these CAs |
| `require_client_certificate: true` | Envoy `DownstreamTlsContext` | Require a client certificate |
| `RequireAndVerifyClientCert` | Go `tls.Config.ClientAuth` | Require and verify a client certificate |
| `extendedKeyUsage=clientAuth` | Certificate | Allows use as a client certificate |
| `pathlen:0` | CA certificate | No CA may sit below this one |

## Sources

- [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280): X.509 fields, basic constraints, name constraints and path validation.
- [OpenSSL 3.5 `openssl-verify`](https://docs.openssl.org/3.5/man1/openssl-verify/), [`openssl-x509`](https://docs.openssl.org/3.5/man1/openssl-x509/), [`openssl-s_client`](https://docs.openssl.org/3.5/man1/openssl-s_client/) and [verification options](https://docs.openssl.org/3.5/man1/openssl-verification-options/): every OpenSSL command, flag and error code above.
- [Let's Encrypt: Ending TLS Client Authentication](https://letsencrypt.org/2025/05/14/ending-tls-client-authentication/) and [ACME profiles](https://letsencrypt.org/docs/profiles/): removal of `clientAuth` and the retired `tlsclient` profile.
- [nginx `ngx_http_ssl_module`](https://nginx.org/en/docs/http/ngx_http_ssl_module.html): `ssl_verify_client`, `ssl_client_certificate`, `ssl_trusted_certificate`, `ssl_verify_depth` and `ssl_crl`.
- [HAProxy 3.2 configuration manual](https://docs.haproxy.org/3.2/configuration.html): `bind` options `ca-file`, `verify` and `crl-file`.
- [Envoy TLS API](https://www.envoyproxy.io/docs/envoy/latest/api-v3/extensions/transport_sockets/tls/v3/tls.proto): `DownstreamTlsContext` and `require_client_certificate`.
- [Python `ssl` module](https://docs.python.org/3/library/ssl.html): default context behavior and strict flags since 3.13.
- [Go `crypto/tls`](https://pkg.go.dev/crypto/tls): `Config`, `ClientAuth`, `GetClientCertificate`.
- [step-ca documentation](https://smallstep.com/docs/step-ca/), [`step ca certificate`](https://smallstep.com/docs/step-cli/reference/ca/certificate/) and [`step ca renew`](https://smallstep.com/docs/step-cli/reference/ca/renew/): provisioners, lifetimes and renewal daemon behavior.
- [cert-manager Certificate resource](https://cert-manager.io/docs/usage/certificate/): `uris`, `usages` and their defaults.
- [SPIFFE concepts](https://spiffe.io/docs/latest/spiffe-about/spiffe-concepts/) and [SVID delivery](https://spiffe.io/docs/latest/deploying/svids/): SPIFFE IDs, SVIDs and the Workload API.
