---
title: "mTLS and X.509 Field Manual"
description: "Mutual TLS from design to rotation: a private CA hierarchy, separate client and server identities, enforcement at the proxy and in code, and trust rotation without an outage."
sidebar:
  label: "mTLS and X.509"
  order: 59
---

Download the [mTLS and X.509 PDF](/field-manuals/mtls_x509.pdf) for offline use, the [EPUB](/field-manuals/epub/mtls_x509.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#mtls-and-x509-field-manual).

## About This Manual

This manual covers mutual TLS (mTLS): Transport Layer Security where both ends of a connection present a certificate. It also covers the X.509 design decisions behind mTLS. You learn how to lay out a private certificate authority (CA) hierarchy, give servers and clients separate identities, require client certificates at a proxy and in application code, issue certificates through step-ca (Smallstep's open source online CA) and cert-manager, and rotate a CA without cutting anyone off. Read the [TLS and Certificates Field Manual](/docs/tls_certificates/) first; it covers reading certificates, chains, file formats, trust stores and server-side failures, and this manual builds on it. You need OpenSSL, curl and a scratch directory. The Python, Go and step-ca sections also need Python 3, Go or the `step` CLI. The lab CA in this manual is for learning and design. It is not a production PKI (public key infrastructure: the keys, CAs and processes that issue certificates).

It was written against **OpenSSL 3.5 LTS** (3.5.10, released 2026-12-01), and every OpenSSL command also runs on the 4.1 feature series. The step-ca commands match the **step CLI 0.31.0** (released 2026-09-25) and the step-ca documentation; the cert-manager example matches **cert-manager 1.21.3** (released 2026-10-23). Every command, directive and API was checked against official documentation on 2026-12-09. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders. To design a new setup, start at [Purpose and Scope](#purpose-and-scope) and [Designing the CA Hierarchy](#designing-the-ca-hierarchy). To turn on client certificates in a proxy, go to [Requiring Client Certificates at a Proxy](#requiring-client-certificates-at-a-proxy). To replace a CA, go to [Rotating Trust Without an Outage](#rotating-trust-without-an-outage). For a failing handshake, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

## Purpose and Scope

In ordinary TLS, only the server proves who it is. In mutual TLS, the server also asks the client for a certificate, and the client proves it holds the matching private key. Both sides then know which identity is on the other end before any application data moves.

You meet mTLS between services inside a platform, between devices and the broker they report to, on administrative APIs, in service meshes such as [Istio](/docs/istio/) and [Linkerd](/docs/linkerd/), and in workload identity systems such as [SPIRE](/docs/spire/), which issue and rotate these certificates for you. For example, a sensor gateway presents a certificate that names `spiffe://example.internal/gateway/site-3`. The ingest API accepts the connection only if that certificate chains to the platform's private CA.

A valid client certificate proves identity, not permission. Keep three checks separate:

- **Chain validation:** was the certificate issued through a path that ends at a CA you trust?
- **Identity validation:** is the peer the service or workload you expect, by the name in its certificate?
- **Authorization:** may that identity perform this operation on this resource?

TLS answers the first check: it verifies the certificate chain and that the peer holds the private key. The second check needs explicit configuration. Ordinary HTTPS clients check the server name, but a client workload identity needs a SAN policy, such as the Envoy matcher or the Go handler later in this manual. Your application or proxy policy must answer the third. Write the authorization rule next to the identity rule: the gateway in the example may submit measurements for site 3, but it may not administer every site. A common and costly mTLS design mistake is to treat "presented a certificate from our CA" as "may do anything".

The figure shows one common arrangement: the proxy runs the chain and identity checks, and the application behind it runs authorization.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/mtls_x509-light.svg" alt="A two-tier private CA and one mutual TLS connection, in three lanes. The offline root CA, limited by pathlen:1, signs two intermediates: a client issuer and a server issuer, each limited by pathlen:0. The client issuer issues the sensor gateway a leaf with the clientAuth purpose; the server issuer issues the proxy a leaf with the serverAuth purpose. The gateway dials the proxy over mTLS on port 443 and presents its leaf and its issuer. The proxy holds only the root as trust material. It runs check 1, chain validation, and check 2, identity validation against the SAN, then passes the verified identity to the ingest API. The API runs check 3, authorization: may this identity perform this operation on this resource." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/mtls_x509-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>The offline root signs separate client and server intermediates, and each issues leaves for one purpose only. Notice that the proxy here stops at checks 1 and 2: a certificate that passes both still needs the ingest API to authorize the request.</figcaption>
</figure>

Issue client certificates from a private CA. Public CAs are removing the client authentication purpose from the certificates they issue. Let's Encrypt removed it from its default profile on 2026-02-11 and retired its last client profile on 2026-07-08. The [TLS and Certificates Field Manual](/docs/tls_certificates/) has the details.

## The X.509 Fields That Carry Identity

X.509 is the standard format for certificates (RFC 5280). This section shows where a certificate stores the identity and the limits that a verifier enforces. The certificate only carries these fields; the verifier's policy decides how it uses each one. A **leaf** certificate is the one a server or client presents as its own identity; a **CA** certificate signs other certificates.

| Field | What It Means for mTLS |
| --- | --- |
| Subject Alternative Name (SAN) | The identity. `DNS:` for a host name, `IP:` for an address, `URI:` for a workload identity such as a SPIFFE ID. Do not rely on the Subject's Common Name (CN). |
| Extended Key Usage (EKU) | The purpose: `serverAuth` for a server, `clientAuth` for a client. Issue them separately so that a stolen client key cannot impersonate a server. |
| Key Usage | The operations the key may perform: `digitalSignature` for an ECDSA (elliptic curve) leaf; `keyCertSign` and `cRLSign` for a CA. |
| Basic Constraints | `CA:TRUE` with an optional `pathlen`, the number of CA levels allowed below this one; `CA:FALSE` on a leaf. |
| Name Constraints | On a CA: the names it may issue for. A CA limited to `.example.internal` cannot issue a valid certificate for `www.example.org`. |
| Authority and Subject Key Identifiers | Hashes that link a certificate to its issuer. Strict verifiers require them. |
| Validity | The window (Not Before to Not After) in which the certificate can be accepted. |
| Serial and Issuer | Together, they identify one certificate in revocation lists and CA audit logs. |

A **SPIFFE ID** is a URI of the form `spiffe://<trust-domain>/<path>`, defined by the SPIFFE (Secure Production Identity Framework for Everyone) standard. A SPIFFE ID in a URI SAN does not make an ordinary HTTPS client check it. Host name verification and workload identity authorization are different policies, and different code implements each one.

## Designing the CA Hierarchy

Before you issue anything, decide which keys sign what. That layout decides how much a single lost key costs you.

Use two tiers. The **root** CA signs only intermediates. Keep its key offline or in a hardware security module (HSM), and use it only a few times a year. **Intermediate** CAs sign leaves. Each intermediate runs inside an issuance service and has a scope (a site, an environment or a purpose), a lifetime shorter than the root's, and a recovery plan. If an intermediate key leaks, you revoke that intermediate and issue a new one. Verifiers trust the root, not the intermediate, so the replacement does not change their trust anchor. The root still vouches for the compromised intermediate, though, so every verifier must also reject it: distribute current revocation data and enable checks that cover intermediates, or deploy another explicit policy that blocks that issuer. Confirm the block with a certificate from the compromised issuer.

Set limits in the CA certificates themselves:

- `pathlen:1` on the root and `pathlen:0` on an intermediate stop an intermediate from creating further CAs.
- Name constraints on an intermediate restrict the names it can issue for. If someone steals a site CA's key, they cannot create identities for another domain.
- Separate intermediates for servers and clients, or for each environment, keep a mistake in one from spreading to the others.

Decide who may request each name and how the CA authenticates the request. If you automate issuance without checking that the requester owns the name, you automate impersonation. Record the issuer's policy and audit trail, not only its API.

Choose leaf lifetimes together with renewal reliability. A 24-hour leaf limits what a stolen key is worth, but only if renewal works every day. A site that loses its link to the CA for a week needs a local issuer, longer leaves, or both. It also needs reliable local time, because every validity check depends on the clock.

## Deciding How Revocation Works

Revocation invalidates a certificate before it expires. In a private PKI, you build revocation yourself. There are three options:

- **CRL (certificate revocation list):** the CA publishes a signed list of revoked serial numbers, and the verifier loads it. nginx reads one with `ssl_crl`; HAProxy reads one with `crl-file` on the `bind` line. You must refresh the list before it expires, or verification fails.
- **OCSP (Online Certificate Status Protocol):** the verifier asks a responder about one certificate. Public CAs are ending their OCSP services, and most TLS libraries do not query it unless the application asks.
- **Short lifetimes:** issue leaves that live for hours or days, and stop renewing a revoked identity. A short lifetime limits how long a stolen certificate passes a fresh validity check. Connections that are already open can survive expiry, so define connection lifetime, reconnection and session resumption behavior when you set the containment window (see [Rotating Trust Without an Outage](#rotating-trust-without-an-outage)).

Do not assume a TLS library fetches revocation data for you. For each verifier, write down whether it checks revocation, how fresh the data must be, and whether an unreachable source means reject or accept. Short lifetimes plus an issuer that refuses to renew revoked identities is the least complex design that works offline.

## Building a Lab CA Hierarchy

Now build the two-tier design in a scratch directory, so that you see each decision as a command. Nothing you generate here belongs in a production trust store. The keys are unencrypted only so that the exercise runs without password prompts.

:::caution
These commands create signing keys. Use a private scratch directory, never reuse these keys, and delete them when you finish.
:::

Make new files readable only by you, for this shell:

```console
$ umask 077
```

Generate the root key, an ECDSA key on the P-256 curve:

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

Create the intermediate's certificate signing request (CSR), the file that asks a CA to sign a public key:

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

Sign the intermediate with the root. The command prints `Certificate request self-signature ok` and the subject, and `-CAcreateserial` creates `root.srl` to track serial numbers:

```console
$ openssl x509 -req -in issuer.csr -CA root.pem -CAkey root.key -CAcreateserial -days 20 -sha256 -extfile issuer.ext -out issuer.pem
```

Verify the intermediate under strict rules. It prints `issuer.pem: OK`:

```console
$ openssl verify -x509_strict -CAfile root.pem issuer.pem
```

`openssl x509 -req` is a signer, not a CA. It keeps no record of what it issued, runs no approval step, publishes no revocation data, and is unsafe when two people issue at once. Use an operational CA such as step-ca for those duties; [Issuing Through step-ca](#issuing-through-step-ca) shows how.

## Issuing Server and Client Identities

With the intermediate in place, issue one identity for the server and a different one for the client. Each gets its own key and its own purpose. If services share a key, nobody can tell which service owns it, what to revoke, or how far an incident spreads.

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

Sign the server certificate for two days. `-CAcreateserial` creates `issuer.srl`:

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

Read back the identity and purpose that the client certificate carries:

```console
$ openssl x509 -in client.pem -noout -ext subjectAltName,extendedKeyUsage
```

The output shows the client purpose and the SPIFFE ID:

```text
X509v3 Extended Key Usage:
    TLS Web Client Authentication
X509v3 Subject Alternative Name:
    URI:spiffe://example.internal/workload/reader
```

## Testing Identity, Purpose and Constraints

A lab that tests only the valid certificate cannot prove that the verifier checks anything. Run each check both ways: once where it must pass and once where it must fail.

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

This fails with `error 62 at 0 depth lookup: hostname mismatch`. Next, use the client certificate as a server:

```console
$ openssl verify -CAfile root.pem -untrusted issuer.pem -purpose sslserver client.pem
```

This fails with `error 26 at 0 depth lookup: unsuitable certificate purpose`. Next, leave out the intermediate:

```console
$ openssl verify -CAfile root.pem server.pem
```

This fails with `error 20 at 0 depth lookup: unable to get local issuer certificate`: the verifier cannot complete the path. When you supply the intermediate with `-untrusted`, it is chain material, not a new trust anchor (a certificate the verifier trusts without further proof). Trust stays rooted in `root.pem`.

To see the name constraints work, issue a certificate for a name outside `example.internal`. Copy the server extensions with the name changed to `www.example.org`:

```console
$ sed 's/api.example.internal/www.example.org/' server.ext > outside.ext
```

Sign it with the same intermediate:

```console
$ openssl x509 -req -in server.csr -CA issuer.pem -CAkey issuer.key -CAserial issuer.srl -days 2 -sha256 -extfile outside.ext -out outside.pem
```

Verify it:

```console
$ openssl verify -CAfile root.pem -untrusted issuer.pem outside.pem
```

This fails with `error 47 at 0 depth lookup: permitted subtree violation`. The intermediate signed the certificate, but no verifier accepts it.

## Assembling the Presented Chain

During the handshake, each side sends its leaf and the intermediates. The root is not sent; each verifier already holds it as trust material. Keep the two roles apart in file names and configuration: a chain file is what you present, and a CA file is what you trust.

Assemble the server's chain, leaf first:

```console
$ cat server.pem issuer.pem > server-chain.pem
```

Assemble the client's chain:

```console
$ cat client.pem issuer.pem > client-chain.pem
```

List the certificates in a chain file, in order, to confirm the leaf comes first and each issuer follows the certificate it signed:

```console
$ openssl crl2pkcs7 -nocrl -certfile server-chain.pem | openssl pkcs7 -print_certs -noout
```

The output lists the leaf, then the intermediate that signed it:

```text
subject=CN=api.example.internal
issuer=CN=Field Lab Issuer

subject=CN=Field Lab Issuer
issuer=CN=Field Lab Root
```

After deployment, inspect the file the application loads, not the one in your source directory. A container mount or a copied configuration may not hold the same bytes.

## Requiring Client Certificates at a Proxy

A reverse proxy is the usual place to enforce mTLS, because it terminates TLS before traffic reaches the application. The [nginx](/docs/nginx/), [HAProxy](/docs/haproxy/) and [Envoy](/docs/envoy/) manuals cover the full listener configuration. This section shows the lines that turn on client verification and how each proxy exposes the client identity.

In an nginx `server` block, require a client certificate that chains to your CA:

```nginx
ssl_client_certificate /etc/nginx/tls/client-ca.pem;
ssl_verify_client on;
ssl_verify_depth 2;
```

nginx sends the names of the CAs in `ssl_client_certificate` to clients during the handshake. If you do not want that list disclosed, the nginx documentation points to `ssl_trusted_certificate` instead. `ssl_verify_depth` defaults to 1; raise it if client chains carry more intermediates. The `$ssl_client_verify` variable holds the result (`SUCCESS`, `FAILED:<reason>` or `NONE`), and `$ssl_client_s_dn` holds the client's subject.

In HAProxy, the requirement sits on the `bind` line:

```haproxy
bind :443 ssl crt /etc/haproxy/tls/server.pem ca-file /etc/haproxy/tls/client-ca.pem verify required
```

HAProxy exposes the client's subject through the `ssl_c_s_dn` sample fetch, which you can use in ACLs or in a header for the backend.

In Envoy, configure a `DownstreamTlsContext` with `require_client_certificate: true` and a `validation_context`. Envoy can also check the client's identity, not only its chain: `match_typed_subject_alt_names` accepts the connection only if a SAN matches. This `transport_socket` goes inside the listener's filter chain entry:

```yaml
transport_socket:
  name: envoy.transport_sockets.tls
  typed_config:
    "@type": type.googleapis.com/envoy.extensions.transport_sockets.tls.v3.DownstreamTlsContext
    require_client_certificate: true
    common_tls_context:
      tls_certificates:
        - certificate_chain: { filename: "/etc/envoy/tls/server-chain.pem" }
          private_key: { filename: "/etc/envoy/tls/server.key" }
      validation_context:
        trusted_ca: { filename: "/etc/envoy/tls/client-ca.pem" }
        match_typed_subject_alt_names:
          - san_type: URI
            matcher:
              exact: "spiffe://example.internal/workload/reader"
```

The SAN match runs in addition to the chain check, never instead of it: a SAN is only as trustworthy as the CA that signed it. An `UpstreamTlsContext` authenticates the other direction, from Envoy to its backends, and does not enforce client certificates.

For every proxy, test three clients: one with no certificate, one with a trusted certificate and one with a certificate from an unrelated CA. Only the trusted one may get through. If the proxy passes the client identity to the backend in a header, overwrite that header at the proxy on every request and block direct access to the backend. Otherwise, any client can send the header itself.

## Connecting With curl and OpenSSL

From the client side, present your identity and keep server verification on. The commands in this section connect to `api.example.internal`; replace it with your server's name.

Call the API with a client certificate:

```console
$ curl --fail --show-error --cacert root.pem --cert client-chain.pem --key client.key https://api.example.internal/
```

curl prints the response body. With `--fail`, an HTTP error status such as 403 makes curl print the error and exit with a non-zero code.

Inspect the same handshake with OpenSSL. `-servername` sends the server name in the handshake (SNI, Server Name Indication), `-verify_hostname` checks that the server certificate carries that name, and `-verify_return_error` stops on any verification error:

```console
$ openssl s_client -connect api.example.internal:443 -servername api.example.internal -verify_hostname api.example.internal -verify_return_error -CAfile root.pem -cert client.pem -cert_chain issuer.pem -key client.key -brief </dev/null
```

A successful run prints `Verification: OK` and `Verified peername: api.example.internal`.

Both lines report the client's check of the server, not the server's check of the client. With TLS 1.3, the server checks the client certificate after the client finishes its part of the handshake, so `s_client` can print `Verification: OK` and exit before a rejection arrives. Use the curl command, which sends a request and reads the answer, to prove the server accepted the client.

Without `-verify_return_error`, `s_client` prints a verification error and continues, so a diagnostic session is not an acceptance test. A valid handshake followed by an HTTP 403 can be correct: the server accepted the identity and authorization refused it.

## Using a Client Certificate in Python

Application code needs the same three pieces as curl: the trust root, the client chain and the client key. Python's default context keeps server verification and host name checking on. Save this as `client.py` in the lab directory:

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

Since Python 3.13, the default context applies OpenSSL's strict X.509 checks. Certificates without Authority Key Identifiers, or CA certificates without Key Usage, fail in Python while curl accepts them. The lab certificates pass. Do not turn off `check_hostname` to accept a certificate issued for the wrong name; fix the issuance. Treat a timeout as a different result from a verification failure.

## Using a Client Certificate in Go

Go's `crypto/tls` package takes the same pieces as a `tls.Config`. Load the roots and identity once, check every error, and give the client a deadline:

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

This client loads its certificate once at startup. A long-running service that must pick up renewed certificates sets `GetClientCertificate` on the `tls.Config` to load the current file on each handshake. Never set `InsecureSkipVerify` to get past a verification error.

### Requiring Client Certificates in a Go Server

On the server side, `ClientAuth: tls.RequireAndVerifyClientCert` rejects any client without a certificate that chains to `ClientCAs`. The verified chain is then in `r.TLS.VerifiedChains`, and your handler authorizes the identity it finds there. This server accepts only the lab's reader identity on `/healthz` and returns 403 for any other verified client:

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
	clientCAs := x509.NewCertPool()
	if !clientCAs.AppendCertsFromPEM(pem) {
		log.Fatal("root.pem contains no usable certificates")
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		leaf := r.TLS.VerifiedChains[0][0]
		for _, uri := range leaf.URIs {
			if uri.String() == "spiffe://example.internal/workload/reader" {
				w.Write([]byte("ok\n"))
				return
			}
		}
		http.Error(w, "identity not allowed", http.StatusForbidden)
	})
	server := &http.Server{
		Addr:              ":8443",
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
		TLSConfig: &tls.Config{
			ClientAuth: tls.RequireAndVerifyClientCert,
			ClientCAs:  clientCAs,
			MinVersion: tls.VersionTLS12,
		},
	}
	log.Fatal(server.ListenAndServeTLS("server-chain.pem", "server.key"))
}
```

Save it as `server.go` in the lab directory and start it:

```console
$ go run server.go
```

In a second terminal in the same directory, call it with the client identity. `--resolve` sends `api.example.internal` to the local machine, so you need no DNS entry:

```console
$ curl --resolve api.example.internal:8443:127.0.0.1 --fail --show-error --cacert root.pem --cert client-chain.pem --key client.key https://api.example.internal:8443/healthz
```

curl prints `ok`. With TLS 1.3, a client without a certificate fails the handshake with the `certificate required` alert, and the server logs `tls: client didn't provide a certificate`. The identity check and the authorization rule sit in the same handler, which is where [Purpose and Scope](#purpose-and-scope) says they belong.

## Issuing Through step-ca

The OpenSSL signer in the lab has no policy, no audit trail and no renewal. step-ca, from Smallstep, is an online CA that adds them. It authenticates each request through a **provisioner**, a configured way to prove who is asking: one-time tokens, OIDC (OpenID Connect) single sign-on, ACME (the Automatic Certificate Management Environment protocol), cloud instance identity and others. It applies certificate templates, and it renews certificates over mTLS. Its default TLS certificate lifetime is 24 hours.

Bootstrap trust on a client. This saves the CA's root and URL in the step configuration. Get the root fingerprint from the CA operator through a channel you already trust, never from the CA URL itself:

```console
$ step ca bootstrap --ca-url https://ca.example.internal --fingerprint <root-sha256-fingerprint>
```

Request a server certificate. The CLI asks you to pick a provisioner and enter its credential:

```console
$ step ca certificate api.example.internal server.pem server.key
```

Inspect what the CA granted, because its template and policy decide the actual names and purposes:

```console
$ step certificate inspect server.pem --short
```

Run renewal as a daemon. It renews the certificate when about two-thirds of its lifetime has passed, then runs the reload command:

```console
$ step ca renew --daemon --exec "nginx -s reload" server.pem server.key
```

Run the daemon under your service manager so that it restarts with the host. A renewed file that the application never reads again leaves the old certificate in use until it expires. The renewal authenticates with the current certificate over mTLS, so a certificate that has already expired cannot renew itself unless the CA allows renewal after expiry.

### Creating CA Certificates With the step CLI

The `step` CLI can also create a root and an intermediate on an offline machine, without a running step-ca. The [Linkerd](/docs/linkerd/) documentation uses this method to create the mesh's trust anchor and issuer. The `root-ca` and `intermediate-ca` profiles set the same Basic Constraints and Key Usage as the OpenSSL lab: `pathlen:1` on the root and `pathlen:0` on the intermediate.

Create a root valid for 30 days (720 hours):

```console
$ step certificate create "Field Lab Root" root.crt root.key --profile root-ca --not-after 720h --no-password --insecure
```

Create an intermediate signed by that root, valid for 20 days:

```console
$ step certificate create "Field Lab Issuer" issuer.crt issuer.key --profile intermediate-ca --not-after 480h --ca root.crt --ca-key root.key --no-password --insecure
```

`--no-password --insecure` writes the private key unencrypted, which suits only a lab. Leave both flags out for a real CA, and the CLI asks for a password to encrypt the key.

## Issuing Client Certificates With cert-manager

Inside Kubernetes, cert-manager issues certificates, stores them in Secrets and renews them. The [cert-manager Field Manual](/docs/cert_manager/) covers installing it, creating a CA issuer and following a request through to a Secret. For mTLS, the part that differs is the Certificate resource itself: it needs a URI identity and the client purpose. This example assumes an Issuer named `lab-issuer` in the `field-lab` namespace, and that the Issuer reports `Ready`:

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

Without `usages`, cert-manager does not request the client purpose. Always list `client auth`, so that the certificate states what it is for.

Check what the issued certificate carries by decoding it from the Secret:

```console
$ kubectl get secret field-client-tls -n field-lab -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -ext subjectAltName,extendedKeyUsage
```

The output must show the `spiffe://` URI and `TLS Web Client Authentication`. Mount the Secret only into the workload that owns the identity.

## Workload Identity With SPIFFE and SPIRE

Hand-issued client certificates work for a small number of services. With many services, SPIRE, the reference implementation of SPIFFE, issues them for you. It attests each node and workload: it confirms what the workload is from facts it can observe, such as the Kubernetes namespace and service account. It then delivers a short-lived X.509 certificate called an **SVID** (SPIFFE Verifiable Identity Document) and the **trust bundle** (the CA certificates that verify peers) through a local socket called the Workload API, and it rotates both before they expire.

In a SPIRE lab, a registered workload can fetch its SVID to check what SPIRE issued:

```console
$ spire-agent api fetch x509 -socketPath /run/spire/sockets/agent.sock
```

Applications should use a SPIFFE library that follows Workload API updates instead of copying a credential into a file. Federation between trust domains shares their bundles; it does not authorize every identity in the other domain. The [SPIRE Field Manual](/docs/spire/) covers registration, deployment and federation.

## Rotating Trust Without an Outage

At some point you replace a CA: it nears expiry, its key is retired, or the hierarchy changes. Leaf rotation and trust anchor rotation are different jobs. A new leaf from the same CA needs only a reload of the service that holds it. A new root changes what every verifier trusts, so it needs an overlap period in which verifiers accept both the old and the new root.

The overlap uses a **bundle**: one PEM file that holds both CA certificates. Build it from the old and new roots:

```console
$ cat old-root.pem new-root.pem > client-ca-bundle.pem
```

Count the certificates in it. The answer must be 2:

```console
$ grep -c 'BEGIN CERTIFICATE' client-ca-bundle.pem
```

Move through these stages, and confirm each one before you start the next:

1. Old CA trusted, old leaves in use.
2. The bundle with both the old and new CA distributed to every verifier, and confirmed loaded.
3. New leaves issued from the new CA and loaded by every service and client.
4. Fresh handshakes in both directions prove that the new identities work.
5. Old leaves expire or are retired.
6. Old CA removed from the bundle, and the negative tests from [Testing Identity, Purpose and Constraints](#testing-identity-purpose-and-constraints) repeated.

Do not remove the old CA until every peer has moved and you know the rollback window: how long you can still return to the old CA if the new one fails. The inventory must include devices that connect rarely, batch jobs and disaster recovery copies. If a peer is silent, that does not prove it updated.

Plan renewal lead time, how long before expiry renewal starts, from four delays: issuance, delivery, reload and the longest expected link outage. A process can keep a certificate in memory after its file changes, and an established TLS session can outlive the certificate that started it. Test a new connection and a long-lived one during every rotation. For a cert-manager CA issuer, the [cert-manager Field Manual](/docs/cert_manager/) maps these stages to its resources.

A compromised CA is not a scheduled rotation. While the overlap stays open, the attacker's certificates also stay valid. Decide the trade-off between containment and availability with the service owners, and write it down.

## Failure Modes and Fixes

Each entry starts from the error you see. Run the commands from the directory that holds the certificate files, and replace `api.example.internal` with your server's name.

### Handshake Fails With `certificate required`

Symptom: the client sees `tlsv13 alert certificate required` (TLS alert 116) or `peer did not return a certificate`. With TLS 1.2, the same failure often shows as `alert handshake failure` (alert 40). The server demands a client certificate and received none. In order of likelihood: the client was not configured with one, its certificate or key path is wrong, or the client did not offer it because its CA is not in the CA list the server sent.

Send a request with the identity given explicitly:

```console
$ curl --fail --show-error --cacert root.pem --cert client-chain.pem --key client.key https://api.example.internal/
```

If this works, fix the client's configuration. If it fails the same way, check the server's accepted CA file. Do not rely on `openssl s_client ... </dev/null` alone here: with TLS 1.3, it can print `CONNECTION ESTABLISHED` and exit before the server's alert arrives.

### Server Rejects the Client Certificate as `unknown ca`

Symptom: the client sees `alert unknown ca` or `bad certificate`, and the server log shows a verification error. The client certificate does not chain to a CA the server trusts. The most common cause is that the client sent only its leaf, and the server trusts only the root.

Verify the client chain against the server's CA file, here `client-ca.pem`:

```console
$ openssl verify -CAfile client-ca.pem -untrusted issuer.pem -purpose sslclient client.pem
```

If this prints `OK`, send the chain (`client-chain.pem`) instead of the leaf, or add the intermediate to the server's accepted CA file. If it fails with `error 20`, the server trusts a different CA from the one that issued the client.

### Verification Fails With `unsuitable certificate purpose`

Symptom: `error 26` or `unsupported certificate purpose`. A server certificate is in use as a client certificate, or the reverse. Read the purpose:

```console
$ openssl x509 -in client.pem -noout -ext extendedKeyUsage
```

Reissue with `clientAuth` for clients and `serverAuth` for servers. In cert-manager, set `usages` explicitly.

### Verification Fails With `permitted subtree violation`

Symptom: `error 47`. The certificate names something outside the issuing CA's name constraints. Read the constraints and compare them with the certificate's SAN:

```console
$ openssl x509 -in issuer.pem -noout -ext nameConstraints
```

Issue the name from a CA whose constraints permit it. A leading dot (`.example.internal`) matches names below the domain, not the domain itself.

### Verification Fails With `certificate has expired`

Symptom: `error 10 at 0 depth lookup: certificate has expired`, or `certificate is not yet valid` (`error 9`). In order of likelihood: renewal stopped, the service renewed the file but never loaded it, or the clock on one host is wrong. Read the validity window of the certificate the peer actually uses:

```console
$ openssl x509 -in client.pem -noout -startdate -enddate
```

If the dates are in the past, find out why renewal stopped (the renewal daemon, cert-manager or SPIRE) and renew. If the file is current but the handshake still fails, reload the service. If the dates are correct and only one host rejects them, fix that host's clock; the [TLS and Certificates Field Manual](/docs/tls_certificates/) covers clock checks.

### `step ca renew` Fails After the Certificate Expired

Symptom: the renewal daemon stopped for longer than the certificate lifetime, and `step ca renew` now fails. Renewal authenticates with the current certificate over mTLS, and the CA refuses an expired certificate unless it allows renewal after expiry. Read the expiry date:

```console
$ step certificate inspect server.pem --short
```

Request a new certificate with `step ca certificate`, which authenticates through a provisioner instead. Then restart the renewal daemon under the service manager, so that it survives the next reboot.

### Client Certificate From a Public CA Stopped Working

Symptom: a client that used a publicly issued certificate fails after its latest renewal. Public CAs no longer include `clientAuth`. Confirm it:

```console
$ openssl x509 -in client.pem -noout -ext extendedKeyUsage
```

If only `TLS Web Server Authentication` appears, move the client to a private CA and add that CA to the server's accepted list.

### Some Peers Fail After a CA Rotation

Symptom: after you issue leaves from a new CA, or remove the old CA from the bundle, some connections fail with `unknown ca` or `error 20` while others work. A verifier did not load the bundle with both CAs, or a peer still presents a leaf from the old CA. Read the issuer of the certificate the failing peer presents:

```console
$ openssl x509 -in client.pem -noout -issuer -enddate
```

If the issuer is the old CA, put the old CA back in the bundle and reissue that peer before you try again. If the issuer is the new CA, reload the verifier and confirm it reads the bundle file you changed. Return to the stage in [Rotating Trust Without an Outage](#rotating-trust-without-an-outage) that the failing peer has not completed.

### Works in curl, Fails in the Application

Symptom: curl with the same files succeeds, and the application fails. In order of likelihood: the application uses its own trust store, loads only the leaf instead of the chain, or applies stricter checks (Python 3.13 and later). Run the strict check that matches Python's behavior:

```console
$ openssl verify -x509_strict -CAfile root.pem -untrusted issuer.pem client.pem
```

If strict checking fails, fix the certificates. Otherwise, point the application at the same root and chain files that curl used.

### Handshake Succeeds and the Request Is Denied

Symptom: the handshake completes, and the application returns 401 or 403. This is authorization, not TLS. Read the identity the server accepted from its log or from the identity header. Compare it with the policy for that resource, and fix the policy or the identity. Do not widen the trusted CA list to make the request pass.

## Quick Reference

| Task | Command |
| --- | --- |
| Read identity fields | `openssl x509 -in client.pem -noout -ext subjectAltName,extendedKeyUsage` |
| Read the validity window | `openssl x509 -in client.pem -noout -startdate -enddate` |
| Verify a server identity | `openssl verify -x509_strict -CAfile root.pem -untrusted issuer.pem -purpose sslserver -verify_hostname <name> server.pem` |
| Verify a client chain and purpose | `openssl verify -x509_strict -CAfile root.pem -untrusted issuer.pem -purpose sslclient client.pem` |
| Read name constraints | `openssl x509 -in issuer.pem -noout -ext nameConstraints` |
| List certificates in a chain file | `openssl crl2pkcs7 -nocrl -certfile <chain.pem> \| openssl pkcs7 -print_certs -noout` |
| mTLS request with curl | `curl --fail --show-error --cacert root.pem --cert client-chain.pem --key client.key https://<name>/` |
| Inspect the handshake (server check only) | `openssl s_client -connect <name>:443 -servername <name> -verify_hostname <name> -verify_return_error -CAfile root.pem -cert client.pem -cert_chain issuer.pem -key client.key -brief </dev/null` |
| Bootstrap step-ca trust | `step ca bootstrap --ca-url <url> --fingerprint <fingerprint>` |
| Renew with step-ca | `step ca renew --daemon --exec "<reload command>" server.pem server.key` |
| Create a root with the step CLI | `step certificate create "<name>" root.crt root.key --profile root-ca` |
| Create an intermediate with the step CLI | `step certificate create "<name>" issuer.crt issuer.key --profile intermediate-ca --ca root.crt --ca-key root.key` |
| Count certificates in a bundle | `grep -c 'BEGIN CERTIFICATE' <bundle.pem>` |

| Setting | Where | Meaning |
| --- | --- | --- |
| `ssl_verify_client on` | nginx | Require and verify a client certificate |
| `ssl_client_certificate <file>` | nginx | CAs that client certificates must chain to |
| `verify required` with `ca-file <file>` | HAProxy `bind` | Require a client certificate from these CAs |
| `require_client_certificate: true` | Envoy `DownstreamTlsContext` | Require a client certificate |
| `match_typed_subject_alt_names` | Envoy `validation_context` | Accept only clients whose SAN matches |
| `RequireAndVerifyClientCert` | Go `tls.Config.ClientAuth` | Require and verify a client certificate |
| `extendedKeyUsage=clientAuth` | Certificate | Allows use as a client certificate |
| `pathlen:0` | CA certificate | No CA may sit below this one |

| Error | Meaning |
| --- | --- |
| `error 10` | Certificate has expired |
| `error 20` | Verifier cannot find the issuer: missing intermediate or untrusted CA |
| `error 26` | Wrong purpose: server certificate used as a client, or the reverse |
| `error 47` | Name outside the issuing CA's name constraints |
| `error 62` | Host name does not match the certificate |
| Alert 116 `certificate required` | Server demanded a client certificate and got none (TLS 1.3) |
| Alert 48 `unknown ca` | Client certificate does not chain to a CA the server trusts |

## Sources

- [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280): X.509 fields, basic constraints, name constraints and path validation.
- [RFC 8446](https://www.rfc-editor.org/rfc/rfc8446): TLS 1.3 client authentication and the `certificate_required` alert.
- [OpenSSL 3.5 `openssl-verify`](https://docs.openssl.org/3.5/man1/openssl-verify/), [`openssl-x509`](https://docs.openssl.org/3.5/man1/openssl-x509/), [`openssl-s_client`](https://docs.openssl.org/3.5/man1/openssl-s_client/) and [verification options](https://docs.openssl.org/3.5/man1/openssl-verification-options/): every OpenSSL command, flag and error code above.
- [Let's Encrypt: Ending TLS Client Authentication](https://letsencrypt.org/2025/05/14/ending-tls-client-authentication/) and [ACME profiles](https://letsencrypt.org/docs/profiles/): removal of `clientAuth` and the retired `tlsclient` profile.
- [nginx `ngx_http_ssl_module`](https://nginx.org/en/docs/http/ngx_http_ssl_module.html): `ssl_verify_client`, `ssl_client_certificate`, `ssl_trusted_certificate`, `ssl_verify_depth`, `ssl_crl` and the `$ssl_client_verify` and `$ssl_client_s_dn` variables.
- [HAProxy 3.2 configuration manual](https://docs.haproxy.org/3.2/configuration.html): `bind` options `ca-file`, `verify` and `crl-file`, and the `ssl_c_s_dn` sample fetch.
- [Envoy TLS API](https://www.envoyproxy.io/docs/envoy/latest/api-v3/extensions/transport_sockets/tls/v3/tls.proto) and [common TLS types](https://www.envoyproxy.io/docs/envoy/latest/api-v3/extensions/transport_sockets/tls/v3/common.proto): `DownstreamTlsContext`, `require_client_certificate`, `trusted_ca` and `match_typed_subject_alt_names`.
- [Python `ssl` module](https://docs.python.org/3/library/ssl.html): default context behavior and strict flags since 3.13.
- [Go `crypto/tls`](https://pkg.go.dev/crypto/tls): `Config`, `ClientAuth`, `ClientCAs`, `GetClientCertificate` and `ConnectionState.VerifiedChains`.
- [step-ca documentation](https://smallstep.com/docs/step-ca/), [`step ca certificate`](https://smallstep.com/docs/step-cli/reference/ca/certificate/), [`step ca renew`](https://smallstep.com/docs/step-cli/reference/ca/renew/) and [`step certificate create`](https://smallstep.com/docs/step-cli/reference/certificate/create/): provisioners, lifetimes, renewal daemon behavior, renewal after expiry and the `root-ca` and `intermediate-ca` profiles.
- [cert-manager Certificate resource](https://cert-manager.io/docs/usage/certificate/): `uris`, `usages` and their defaults.
- [SPIFFE concepts](https://spiffe.io/docs/latest/spiffe-about/spiffe-concepts/) and [SVID delivery](https://spiffe.io/docs/latest/deploying/svids/): SPIFFE IDs, SVIDs and the Workload API.
