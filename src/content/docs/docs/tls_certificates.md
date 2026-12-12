---
title: "TLS and Certificates Field Manual"
description: "How TLS certificates work, and the openssl commands to read, issue, convert, probe and monitor them, with the trust store and lifetime rules that decide whether a connection succeeds."
sidebar:
  label: "TLS and Certificates"
  order: 43
---

Download the [TLS and Certificates PDF](/field-manuals/tls_certificates.pdf) for offline use, the [EPUB](/field-manuals/epub/tls_certificates.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#tls-and-certificates-field-manual).

## About This Manual

This manual covers server TLS certificates in the field: what a certificate and a chain are, how to read one, how to make keys, requests and a small private certificate authority with `openssl`, how to convert between file formats, how to probe a live server, how long public certificates may now live, how to watch for expiry, and how to add a CA to a host's trust store. It ends with the failures you meet most, by symptom. It leaves out client certificates and CA hierarchy design (see the [mTLS and X.509 Field Manual](/docs/mtls_x509/)), running certificates inside Kubernetes (see the [cert-manager Field Manual](/docs/cert_manager/)), SSH certificates (see the [SSH Field Manual](/docs/ssh/)), signing container images (see the [Cosign Field Manual](/docs/cosign/)) and the underlying primitives (see the [Cryptography Field Manual](/docs/cryptography/)).

It was written against **OpenSSL 3.5 LTS** (3.5.10, released 2026-12-01 and supported until 2030-04-08), the series most current Linux distributions ship. Every command also runs unchanged on the 4.1 feature series (4.1.1, released 2026-12-01). The protocol reference is TLS 1.3 as specified in RFC 9846 (July 2026), which replaced RFC 8446. Commands, flags and certificate rules were checked against the OpenSSL manual pages, the RFCs, the CA/Browser Forum Baseline Requirements and Let's Encrypt announcements on 2026-12-09. Sample output appears only where it is deterministic. The `$` is the shell prompt; do not type it. Example names use `example.test` and addresses come from the documentation range `192.0.2.0/24`.

## What It Is

TLS (Transport Layer Security) is the protocol under HTTPS and most other encrypted connections. It does two jobs: it encrypts the traffic, and it lets the client confirm it reached the server it meant to reach. The second job is the one certificates do, and the one that breaks.

A **certificate** is a small signed document, in the X.509 format defined by RFC 5280, that binds a public key to one or more names. The server holds the matching **private key** and never sends it. A **certificate authority (CA)** is whoever signs certificates; a client accepts a certificate only if it can trace the signature back to a CA it already trusts.

Here is what happens when you open `https://portal.example.test`:

1. The client connects and sends a hello message that names the host it wants (**SNI**, Server Name Indication) and the application protocols it speaks (**ALPN**, Application-Layer Protocol Negotiation, for example `h2` for HTTP/2).
2. The server picks the certificate for that name and sends it together with the **intermediate** CA certificates that signed it. This list is the **chain**.
3. The server signs part of the handshake with its private key, proving it holds the key the certificate names.
4. The client walks the chain from the server's certificate (the **leaf**) up to a **root** CA certificate in its **trust store**, the local list of roots it trusts. It checks every signature, checks that today falls inside each certificate's validity dates, and checks that `portal.example.test` appears in the leaf's **Subject Alternative Name (SAN)** list.
5. If every check passes, both sides derive session keys and the encrypted conversation begins.

Every failure in this manual is one of those checks failing: a missing intermediate, a root the client does not trust, a name not in the SAN list, a date outside the window, or a key that does not match.

Use TLS 1.3 wherever both ends support it, and TLS 1.2 only for peers that cannot. TLS 1.0 and 1.1 are formally deprecated (RFC 8996), and RFC 9852 (July 2026) requires new protocols built on TLS to require TLS 1.3.

## Reading Certificates

Most certificate work starts with reading one, so learn the inspection commands first.

Dump a certificate file in human-readable form:

```console
$ openssl x509 -in cert.pem -noout -text
```

Print only the fields you triage with:

```console
$ openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName
```

Fetch and dump the certificate a live server presents:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null 2>/dev/null | openssl x509 -noout -text
```

Print the SHA-256 fingerprint, for comparing two copies of a certificate:

```console
$ openssl x509 -in cert.pem -noout -fingerprint -sha256
```

Print the serial number, which revocation lists and CA logs key on:

```console
$ openssl x509 -in cert.pem -noout -serial
```

These fields decide whether a certificate works:

| Field | Why It Matters |
| --- | --- |
| Subject Alternative Name | The only names and IP addresses clients accept. Modern clients ignore the Common Name (CN) in the Subject for name matching (RFC 9525), so a name that appears only in the CN fails. |
| Validity (Not Before, Not After) | Outside this window nothing else matters. Check the client's clock too. |
| Issuer | Must match the Subject of the next certificate up the chain, ending at a root the client trusts. |
| Key Usage | What the key may do. A server leaf needs `digitalSignature`. `keyEncipherment` matters only for RSA keys used with TLS 1.2 RSA key exchange. A CA needs `keyCertSign`. |
| Extended Key Usage | The application purpose: `serverAuth` for a server, `clientAuth` for a client. The wrong purpose fails even with a valid chain. |
| Basic Constraints | `CA:TRUE` on a CA, `CA:FALSE` or absent on a leaf. A leaf cannot sign other certificates. |
| Authority and Subject Key Identifiers | Hashes that let a verifier match a certificate to its issuer. Strict verifiers, including Python 3.13 and later, reject a non-root certificate without an Authority Key Identifier. |

## Chains and Verification

Now that you can read one certificate, look at how certificates link together. A server must send its leaf plus every intermediate; clients hold only roots. Most "untrusted certificate" errors come from a server that omits an intermediate, not from a client that lacks a root.

Verify a leaf against a CA file:

```console
$ openssl verify -CAfile ca.pem server.pem
```

Verify a leaf when the intermediate is a separate file. `-untrusted` supplies chain material without making it a trust anchor:

```console
$ openssl verify -CAfile root.pem -untrusted intermediate.pem server.pem
```

Show every certificate a live server sends, in order:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null
```

Find where a missing intermediate lives. Public CAs publish it at the CA Issuers URL in the Authority Information Access (AIA) extension; the command prints `No extensions in certificate` when the certificate has no AIA:

```console
$ openssl x509 -in server.pem -noout -ext authorityInfoAccess
```

List the subject and issuer of every certificate in a bundle file. `openssl x509` alone reads only the first certificate in a file:

```console
$ openssl crl2pkcs7 -nocrl -certfile chain.pem | openssl pkcs7 -print_certs -noout
```

A correct server bundle reads top to bottom: leaf first, and each certificate's issuer equal to the next one's subject. The root may be left out, since the client must already have it.

## Keys and CSRs

To get a certificate you generate a key pair, then send the public half to a CA inside a **certificate signing request (CSR)**, a file that carries the public key, the names you want and a signature proving you hold the private key.

Choose ECDSA on the P-256 curve for server certificates: its keys are small, its signatures are fast, and TLS clients widely support it. The CA/Browser Forum Baseline Requirements let public CAs certify only RSA keys and ECDSA keys on P-256, P-384 and P-521, so a public certificate cannot carry an Ed25519 key, and many TLS clients cannot use one. Keep Ed25519 for SSH keys and signatures, covered in the [Cryptography Field Manual](/docs/cryptography/).

Generate an ECDSA P-256 key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server.key
```

Generate an RSA key instead, for old clients that cannot use ECDSA:

```console
$ openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out server.key
```

Create a CSR with its SANs in one command, with no configuration file:

```console
$ openssl req -new -key server.key -out server.csr -subj "/CN=portal.example.test" -addext "subjectAltName=DNS:portal.example.test,IP:192.0.2.10"
```

Read the CSR back before you submit it:

```console
$ openssl req -in server.csr -noout -text
```

Create a self-signed certificate and its key in one command, for a quick local test. `-noenc` leaves the key unencrypted; it replaced `-nodes`, which still works but is deprecated:

```console
$ openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -keyout server.key -out server.pem -days 30 -noenc -subj "/CN=portal.example.test" -addext "subjectAltName=DNS:portal.example.test"
```

`openssl req -x509` marks every certificate it makes `CA:TRUE`, including this one. That is fine for a throwaway test; for anything longer lived, issue the leaf from a CA as the next section shows.

## A Minimal Private CA

A private CA lets you issue certificates for internal names that no public CA will sign. This section builds the smallest useful one: a CA certificate that signs leaves directly. It suits a lab or a handful of internal services. For a root kept offline with intermediates beneath it, and for client certificates, follow the [mTLS and X.509 Field Manual](/docs/mtls_x509/). Keep the CA key off shared machines; anyone who reads it can issue certificates your clients trust.

Generate the CA key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out ca.key
```

Create the self-signed CA certificate. The Key Usage extension is required: strict verifiers refuse a CA certificate without one:

```console
$ openssl req -x509 -new -key ca.key -out ca.pem -days 3650 -subj "/CN=Example Lab CA" -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign"
```

Generate the server key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server.key
```

Create the server CSR with its SANs:

```console
$ openssl req -new -key server.key -out server.csr -subj "/CN=portal.example.test" -addext "subjectAltName=DNS:portal.example.test,IP:192.0.2.10"
```

Write the extensions the signed certificate must carry. Signing does not copy extensions from the CSR unless you tell it to, and the key identifiers are not added unless you ask:

```ini
# server.ext
basicConstraints = CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = DNS:portal.example.test, IP:192.0.2.10
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid,issuer
```

Sign the CSR with the CA:

```console
$ openssl x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -extfile server.ext -out server.pem
```

Instead of an extensions file, `-copy_extensions copy` carries the CSR's own extensions into the certificate. Use it only when you trust whoever wrote the CSR, because the requester then chooses the names and purposes.

Prove the result verifies under strict rules, the same rules Python and other strict clients apply:

```console
$ openssl verify -x509_strict -CAfile ca.pem server.pem
```

The command prints `server.pem: OK`.

## Format Conversions

Servers, Java keystores and Windows tools each want certificates in a different container, so you convert often. **PEM** is base64 text between `-----BEGIN` and `-----END` lines; **DER** is the same bytes in raw binary. **PKCS#12** (`.p12`, `.pfx`) bundles a key, its certificate and the chain in one password-protected file.

Convert PEM to DER:

```console
$ openssl x509 -in cert.pem -outform DER -out cert.der
```

Convert DER to PEM:

```console
$ openssl x509 -in cert.der -inform DER -out cert.pem
```

Export a key, its certificate and the chain into a PKCS#12 bundle (OpenSSL 3.x encrypts it with AES-256-CBC and PBKDF2 by default):

```console
$ openssl pkcs12 -export -in cert.pem -inkey server.key -certfile chain.pem -name portal -out bundle.p12
```

Extract the leaf certificate from a PKCS#12 bundle:

```console
$ openssl pkcs12 -in bundle.p12 -clcerts -nokeys -out cert.pem
```

Extract the private key, unencrypted:

```console
$ openssl pkcs12 -in bundle.p12 -nocerts -noenc -out server.key
```

## Inspecting TLS Live

Files on disk tell you what should be served; a live probe tells you what is. `openssl s_client` is the probe. These flags matter:

| Flag | What It Does |
| --- | --- |
| `-servername <name>` | Sets SNI. Without it many servers return a default certificate and your diagnosis is wrong. |
| `-showcerts` | Prints the full chain the server sent, not only the leaf. |
| `-verify_hostname <name>` | Checks the leaf against the name, the way a browser does. |
| `-verify_return_error` | Aborts the handshake on a verification failure instead of printing the error and carrying on. |
| `-tls1_3`, `-tls1_2` | Forces one protocol version, to test what the server supports. |
| `-alpn <list>` | Offers ALPN protocols and shows which one the server picks. |
| `-brief` | Prints a short summary of the connection instead of the full dump. |
| `-CAfile <file>` | Verifies against a specific CA file instead of the system store. |

Probe a server and read the full handshake:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null
```

Read the output bottom up: the `Verify return code` line first, then the protocol and cipher lines, then the chain at the top. These are the return codes you meet:

| Code | Meaning |
| --- | --- |
| 0 (ok) | Chain verified. |
| 9 | Certificate not yet valid: the client clock is behind, or the certificate is post-dated. |
| 10 | Certificate expired. |
| 18 | The leaf is self-signed and not in the trust store. |
| 19 | The chain ends in a self-signed root the client does not trust. |
| 20 | Unable to get the local issuer certificate: the served chain is incomplete, or the root is missing from the store. |
| 21 | Unable to verify the first certificate: the same cause, seen from the leaf. |
| 26 | Unsuitable certificate purpose: the Extended Key Usage does not allow this use. |
| 62 | Hostname mismatch against the SANs (only reported when you ask for a hostname check). |
| 85 | Missing Authority Key Identifier, under strict checking. |
| 92 | CA certificate has no Key Usage extension, under strict checking. |

Check that the server negotiates HTTP/2 over ALPN:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -alpn h2,http/1.1 -brief </dev/null
```

Force TLS 1.3 only:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -tls1_3 -brief </dev/null
```

Probe a mail server that upgrades to TLS with STARTTLS:

```console
$ openssl s_client -connect mail.example.test:25 -starttls smtp -brief </dev/null
```

## How Long Certificates Live

Certificate lifetimes are getting short on a fixed schedule, and that schedule is why renewal must be automated. Publicly trusted CAs follow the CA/Browser Forum Baseline Requirements, which Ballot SC-081 amended in April 2025:

| Certificates Issued On or After | Maximum Validity | Domain Validation Reuse |
| --- | --- | --- |
| 2026-03-15 | 200 days | 200 days |
| 2027-03-15 | 100 days | 100 days |
| 2029-03-15 | 47 days | 10 days |

Let's Encrypt, a free public CA that issues through the ACME protocol (Automatic Certificate Management Environment), is moving faster. Its default `classic` profile issues 90-day certificates until 2027-02-10, then 64-day certificates, then 45-day certificates from 2028-02-16. The opt-in `tlsserver` profile already issues 45-day certificates, and the `shortlived` profile issues certificates of about six days that may also name IP addresses.

Two older mechanisms are gone from public certificates:

- **OCSP** (Online Certificate Status Protocol), the live revocation check, is ending. Let's Encrypt stopped putting OCSP URLs in certificates on 2025-05-07 and turned its OCSP service off on 2025-08-06; its certificates carry a CRL (certificate revocation list) URL instead. `openssl s_client -status`, which requests a stapled OCSP response, now usually reports that no response was sent.
- **Client authentication.** Public CAs are removing the `clientAuth` Extended Key Usage under browser root program policy. Let's Encrypt dropped it from its default profile on 2026-02-11 and retired its last `tlsclient` profile on 2026-07-08. Client certificates for mutual TLS now come from a private CA; see the [mTLS and X.509 Field Manual](/docs/mtls_x509/).

Private CAs are not bound by these rules, but the reasoning carries over: a short lifetime limits the damage of a stolen key, and only works when renewal is automatic. In Kubernetes, cert-manager renews for you; see the [cert-manager Field Manual](/docs/cert_manager/). On a plain host, use an ACME client for public names, or a private CA with an automated renewal command such as step-ca, covered in the mTLS manual.

## Expiry Monitoring

Even with automation, watch expiry directly, because renewal can succeed while the service keeps serving the old certificate.

Print a certificate file's expiry:

```console
$ openssl x509 -in cert.pem -noout -enddate
```

Exit nonzero if the certificate expires within 30 days (2,592,000 seconds), the form scripts use. It prints `Certificate will expire` or `Certificate will not expire`:

```console
$ openssl x509 -in cert.pem -noout -checkend 2592000
```

Check a live endpoint's expiry:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null 2>/dev/null | openssl x509 -noout -enddate
```

Sweep a directory tree and name every certificate that expires within 30 days:

```console
$ find /etc/ssl/local -name '*.pem' -exec sh -c 'openssl x509 -in "$1" -noout -checkend 2592000 >/dev/null 2>&1 || echo "EXPIRING: $1"' _ {} \;
```

Alert well before expiry: at a 45-day lifetime, a 30-day threshold leaves no margin, so alert when less than a third of the lifetime remains.

## Trust Stores

A private CA's certificates verify only on hosts that trust its root. Adding a CA to the system store affects every TLS client on the host, so add only CAs you operate.

On Debian and Ubuntu, copy the root in PEM format to a file ending in `.crt`:

```console
$ sudo cp ca.pem /usr/local/share/ca-certificates/example-lab-ca.crt
```

Rebuild the Debian bundle:

```console
$ sudo update-ca-certificates
```

On RHEL and Fedora, copy the root into the anchors directory:

```console
$ sudo cp ca.pem /etc/pki/ca-trust/source/anchors/example-lab-ca.pem
```

Rebuild the RHEL consolidated stores:

```console
$ sudo update-ca-trust
```

On macOS, trust a root in the System keychain:

```console
$ sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ca.pem
```

Remove that trust again on macOS:

```console
$ sudo security remove-trusted-cert -d ca.pem
```

Prove the system store now trusts your chain. With no `-CAfile`, OpenSSL uses the default store:

```console
$ openssl verify server.pem
```

Language runtimes may ignore the system store. Java uses its own keystore, managed with `keytool`. Python's `requests` uses the `certifi` bundle unless `REQUESTS_CA_BUNDLE` points elsewhere. Containers carry their own store inside the image. "Works in curl, fails in the app" is usually this.

## When It Breaks

### Unable to Get Local Issuer Certificate

Symptom: `unable to get local issuer certificate`, `x509: certificate signed by unknown authority`, or verify code 20 or 21. Two faults share these messages: the server sends an incomplete chain (most likely), or the client lacks the root.

See what the server sends:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null
```

One certificate in the output means the server omits its intermediate. Fix the server's chain file: leaf first, then the intermediates, concatenated. A full chain that ends in an unfamiliar root means the client is missing the CA; add it as in Trust Stores, then prove it:

```console
$ openssl verify -CAfile ca.pem server.pem
```

### Hostname Mismatch

Symptom: verify code 62, or a client error that lists the certificate's names. The name you dialed is not in the SAN list; a matching CN does not count.

Read the SANs:

```console
$ openssl x509 -in cert.pem -noout -ext subjectAltName
```

Reissue the certificate with the right SANs, using the CSR command in Keys and CSRs, or dial a name that is listed. For a service reached by IP address, the SAN must contain an `IP:` entry, not `DNS:`.

### A Renewed Certificate Is Still Not Served

Symptom: the file on disk shows a new expiry date, and clients still see the old one. The most likely cause is that the service loaded the certificate at startup and never reloaded it.

Compare the wire against the disk:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null 2>/dev/null | openssl x509 -noout -enddate
```

Reload the service, nginx in this example:

```console
$ sudo systemctl reload nginx
```

If it still serves the old certificate, the service reads a different file than the one you renewed. List the files it holds open:

```console
$ sudo lsof -p <pid> | grep -i -E 'pem|crt|key'
```

### Wrong Certificate Without SNI

Symptom: browsers work, and a script or monitoring probe gets a different certificate or a handshake error. The server or proxy selects certificates by SNI, and the failing client sends none, usually because it dials an IP address.

Probe by address with the name set:

```console
$ openssl s_client -connect 192.0.2.10:443 -servername portal.example.test -brief </dev/null
```

Probe again without `-servername`; a different certificate confirms SNI routing. Fix the client to send SNI. curl sends it from the URL's host name, so use `--resolve` to keep the name while you target the address:

```console
$ curl -v --resolve portal.example.test:443:192.0.2.10 https://portal.example.test/
```

### Certificate Is Not Yet Valid on One Host

Symptom: `certificate is not yet valid` (code 9), or valid certificates rejected on one host only. The certificate is fine; the host clock is wrong.

Print the host clock in UTC and compare it with the certificate's Not Before date:

```console
$ date -u
```

Check the time source's status:

```console
$ chronyc tracking
```

Step the clock immediately if it is far off:

```console
$ sudo chronyc makestep
```

Then fix time synchronization so it stays correct; the [Linux Hardening Field Manual](/docs/linux_hardening/) covers time sync.

### Private Key Does Not Match the Certificate

Symptom: the server refuses to start with `key values mismatch`, or handshakes fail after a renewal that replaced only one of the two files.

Hash the public key inside the certificate:

```console
$ openssl x509 -in cert.pem -noout -pubkey | openssl sha256
```

Hash the public key derived from the private key:

```console
$ openssl pkey -in server.key -pubout | openssl sha256
```

Different hashes prove the mismatch. Deploy the key and certificate from the same issuance together. This comparison works for every key type, unlike the older RSA-only modulus comparison.

### Python Rejects a Certificate That curl Accepts

Symptom: Python 3.13 or later fails with `certificate verify failed: Missing Authority Key Identifier` or `CA cert does not include key usage extension`, while curl and older clients connect. Python's default context now turns on OpenSSL's strict mode (`VERIFY_X509_STRICT`), which enforces RFC 5280 rules many hand-made private CAs skip.

Reproduce the failure with OpenSSL:

```console
$ openssl verify -x509_strict -CAfile ca.pem server.pem
```

Reissue the CA certificate with a Key Usage extension and the leaf with `authorityKeyIdentifier`, as in A Minimal Private CA. Do not clear the strict flag in application code; the certificates are what is wrong.

### PKCS#12 Import Fails With `unsupported`

Symptom: `openssl pkcs12` fails with an `unsupported` or `RC2-40-CBC` error on a `.p12` file made by old Java or Windows tooling. The file uses legacy RC2 encryption, which OpenSSL 3.x moved to its legacy provider.

Retry the same command with `-legacy`:

```console
$ openssl pkcs12 -legacy -in bundle.p12 -clcerts -nokeys -out cert.pem
```

Re-export the bundle with current OpenSSL so later imports do not need the flag.

## Quick Reference

| Task | Command |
| --- | --- |
| Read a certificate | `openssl x509 -in cert.pem -noout -text` |
| Triage fields | `openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName` |
| Read a live certificate | `openssl s_client -connect <host>:443 -servername <host> </dev/null 2>/dev/null \| openssl x509 -noout -text` |
| Show the served chain | `openssl s_client -connect <host>:443 -servername <host> -showcerts </dev/null` |
| List a bundle | `openssl crl2pkcs7 -nocrl -certfile chain.pem \| openssl pkcs7 -print_certs -noout` |
| Verify a chain | `openssl verify -CAfile root.pem -untrusted intermediate.pem server.pem` |
| Verify strictly | `openssl verify -x509_strict -CAfile ca.pem server.pem` |
| ECDSA P-256 key | `openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server.key` |
| CSR with SANs | `openssl req -new -key server.key -out server.csr -subj "/CN=<name>" -addext "subjectAltName=DNS:<name>"` |
| Sign a CSR | `openssl x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -extfile server.ext -out server.pem` |
| Expires within 30 days? | `openssl x509 -in cert.pem -noout -checkend 2592000` |
| Key matches certificate? | Compare `openssl x509 -in cert.pem -noout -pubkey \| openssl sha256` with `openssl pkey -in server.key -pubout \| openssl sha256` |
| PEM to DER | `openssl x509 -in cert.pem -outform DER -out cert.der` |
| Build a PKCS#12 bundle | `openssl pkcs12 -export -in cert.pem -inkey server.key -certfile chain.pem -out bundle.p12` |
| Trust a CA (Debian) | `sudo cp ca.pem /usr/local/share/ca-certificates/<name>.crt` then `sudo update-ca-certificates` |
| Trust a CA (RHEL) | `sudo cp ca.pem /etc/pki/ca-trust/source/anchors/` then `sudo update-ca-trust` |

| Public Certificate Rule | Value |
| --- | --- |
| Maximum validity, issued from 2026-03-15 | 200 days |
| Maximum validity, issued from 2027-03-15 | 100 days |
| Maximum validity, issued from 2029-03-15 | 47 days |
| Let's Encrypt default lifetime | 90 days, then 64 days from 2027-02-10, 45 days from 2028-02-16 |
| Public key types | RSA, ECDSA P-256, P-384, P-521 |
| Revocation | CRL; Let's Encrypt OCSP ended 2025-08-06 |
| Client authentication | Not available from public CAs; use a private CA |

## Sources

- [OpenSSL 3.5 manual pages](https://docs.openssl.org/3.5/man1/openssl-x509/): `openssl-x509`, `openssl-req`, `openssl-verify`, `openssl-s_client`, `openssl-pkcs12` and `openssl-verification-options`, the reference for every command and verify code above.
- [OpenSSL releases](https://openssl-library.org/source/): supported series, current versions, release and end-of-support dates.
- [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280): the X.509 certificate profile, extensions and path validation.
- [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846): TLS 1.3, obsoleting RFC 8446 and RFC 5246.
- [RFC 9525](https://www.rfc-editor.org/rfc/rfc9525): service identity checks against SANs, and why the CN is not used.
- [RFC 9852](https://www.rfc-editor.org/rfc/rfc9852): new protocols using TLS must require TLS 1.3.
- [CA/Browser Forum Baseline Requirements](https://cabforum.org/working-groups/server/baseline-requirements/requirements/): maximum validity schedule, validation reuse periods and permitted key types.
- [Ballot SC-081v3](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/): the April 2025 vote that set the reduction schedule.
- [Let's Encrypt: Decreasing Certificate Lifetimes to 45 Days](https://letsencrypt.org/2025/12/02/from-90-to-45/) and [ACME profiles](https://letsencrypt.org/docs/profiles/): lifetime dates and profile contents.
- [Let's Encrypt: OCSP service end of life](https://letsencrypt.org/2025/08/06/ocsp-service-has-reached-end-of-life/) and [upcoming and completed features](https://letsencrypt.org/upcoming-features/): OCSP and client authentication removal dates.
- [Python `ssl` module](https://docs.python.org/3/library/ssl.html): strict verification flags in the default context since Python 3.13.
- [Debian `update-ca-certificates(8)`](https://manpages.debian.org/update-ca-certificates), [`update-ca-trust(8)`](https://man.archlinux.org/man/update-ca-trust.8) and [macOS `security(1)`](https://keith.github.io/xcode-man-pages/security.1.html): trust store commands.
