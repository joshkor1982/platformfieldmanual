---
title: "TLS and Certificates Field Manual"
description: "How TLS certificates work, and the openssl commands to read, issue, convert, probe and monitor them, with the trust store and lifetime rules that decide whether a connection succeeds."
sidebar:
  label: "TLS and Certificates"
  order: 58
---

Download the [TLS and Certificates PDF](/field-manuals/tls_certificates.pdf) for offline use, the [EPUB](/field-manuals/epub/tls_certificates.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#tls-and-certificates-field-manual).

## About This Manual

Use this manual to inspect, issue and troubleshoot server TLS certificates on hosts you run: read a certificate and its chain, make keys, requests and a small private certificate authority with `openssl`, make hosts trust it, probe a live server and watch for expiry. If a connection is failing now, go straight to [Failure Modes and Fixes](#failure-modes-and-fixes). To issue a certificate for an internal service, start at [Creating Keys and Certificate Requests](#creating-keys-and-certificate-requests). Client certificates and CA hierarchies ([the mTLS and X.509 Field Manual](/docs/mtls_x509/)), certificates inside Kubernetes ([the cert-manager Field Manual](/docs/cert_manager/)), SSH certificates ([the SSH Field Manual](/docs/ssh/)) and image signing ([the Cosign Field Manual](/docs/cosign/)) have their own manuals.

It was written against **OpenSSL 3.5 LTS** (3.5.10, released 2026-12-01 and supported until 2030-04-08), the series most current Linux distributions ship. Every command also runs unchanged on the 4.1 feature series (4.1.1, released 2026-12-01). The protocol reference is TLS 1.3 as specified in RFC 9846 (July 2026), which replaced RFC 8446. Commands, flags and certificate rules were checked against the OpenSSL manual pages, the RFCs, the CA/Browser Forum Baseline Requirements and Let's Encrypt announcements on 2026-12-09. Sample output appears only where it is deterministic. The `$` is the shell prompt; do not type it. Example names use `example.test` and addresses come from the documentation range `192.0.2.0/24`.

## Purpose and Scope

TLS (Transport Layer Security) is the protocol under HTTPS and most other encrypted connections. It does two jobs. It encrypts the traffic, and it lets the client confirm that it reached the server it meant to reach. Certificates do the second job, and the second job is the one that breaks.

A **certificate** is a small signed document, in the X.509 format defined by RFC 5280, that binds a public key to one or more names. The server holds the matching **private key** and never sends it. A **certificate authority (CA)** is whoever signs certificates. A client accepts a certificate only if it can trace the signature back to a CA it already trusts.

Here is what happens when you open `https://portal.example.test`:

1. The client connects and sends a hello message. The message names the host it wants (**SNI**, Server Name Indication) and the application protocols it speaks (**ALPN**, Application-Layer Protocol Negotiation, for example `h2` for HTTP/2).
2. The server picks the certificate for that name. It sends it together with the **intermediate** CA certificates, the CA certificates between the server's certificate and the root. This ordered list is the **chain**.
3. The server signs part of the handshake with its private key. This proves it holds the key that the certificate names.
4. The client walks the chain from the server's certificate (the **leaf**) up to a **root** CA certificate in its **trust store**, the local list of roots it trusts. It checks every signature. It checks that today falls inside each certificate's validity dates. It checks that `portal.example.test` appears in the leaf's **Subject Alternative Name (SAN)** list.
5. If every check passes, both sides derive session keys and the encrypted conversation begins.

Most failures in this manual are one of those checks failing: a missing intermediate, a root the client does not trust, a name not in the SAN list, a date outside the window, or a key that does not match. Protocol negotiation and loading local files (an encrypted key, an unsupported PKCS#12 format) can fail before those checks run, and [Failure Modes and Fixes](#failure-modes-and-fixes) covers those too. The figure shows where each certificate check sits.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/tls_certificates-light.svg" alt="How a client decides to trust a server certificate. 1: the client hello names the host it wants, portal.example.test, through SNI, and the server picks the leaf certificate for that name. The server sends the leaf and the intermediate CA certificate; it keeps the private key, which never leaves the server and must match the public key in the leaf. 2: the client checks that the name is in the leaf's SAN list and that today is inside its validity dates, then follows the leaf's issuer to the intermediate and checks its signature. 3: it follows the intermediate's issuer to a root CA certificate that is already in the client's trust store. If any link is missing, untrusted, expired or for the wrong name, the connection fails." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/tls_certificates-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>The server sends the leaf and the intermediate but never the private key, and the client follows each issuer up to a root it already holds. A missing intermediate or a root absent from the trust store breaks the walk.</figcaption>
</figure>

Use TLS 1.3 wherever both ends support it, and TLS 1.2 only for peers that cannot. TLS 1.0 and 1.1 are formally deprecated (RFC 8996), and RFC 9852 (July 2026) requires new protocols built on TLS to require TLS 1.3.

## Reading a Certificate

Most certificate work starts with reading one, so learn the inspection commands first. Every command here reads a PEM file, the text format described in [Converting Between File Formats](#converting-between-file-formats).

Dump a certificate file in human-readable form:

```console
$ openssl x509 -in cert.pem -noout -text
```

Print only the fields you check first when something fails:

```console
$ openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName
```

The output has one line each for `subject=`, `issuer=`, `notBefore=` and `notAfter=`, then the SAN list, for example `DNS:portal.example.test, IP Address:192.0.2.10`.

Fetch and dump the certificate a live server presents:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null 2>/dev/null | openssl x509 -noout -text
```

Print the SHA-256 fingerprint, a hash of the whole certificate, to compare two copies of a certificate:

```console
$ openssl x509 -in cert.pem -noout -fingerprint -sha256
```

Print the serial number, the number the CA assigned to this certificate. Revocation lists and CA logs identify certificates by it:

```console
$ openssl x509 -in cert.pem -noout -serial
```

These fields decide whether a certificate works:

| Field | Why It Matters |
| --- | --- |
| Subject Alternative Name | The names and IP addresses clients match. Browsers and other clients that follow RFC 9525 ignore the Common Name (CN) in the Subject, so a name that appears only in the CN fails there. Put every name in the SAN of every certificate you issue, even though some older checkers, including OpenSSL's own hostname check, still fall back to the CN. |
| Validity (Not Before, Not After) | Outside this window, nothing else matters. Check the client's clock too. |
| Issuer | Must match the Subject of the next certificate up the chain, ending at a root the client trusts. |
| Key Usage | What the key may do. A server leaf needs `digitalSignature`. `keyEncipherment` matters only for RSA keys used with TLS 1.2 RSA key exchange. A CA needs `keyCertSign`. |
| Extended Key Usage | The application purpose: `serverAuth` for a server, `clientAuth` for a client. The wrong purpose fails even with a valid chain. |
| Basic Constraints | `CA:TRUE` on a CA, `CA:FALSE` or absent on a leaf. A leaf cannot sign other certificates. |
| Authority and Subject Key Identifiers | Hashes that let a verifier match a certificate to its issuer. Strict verifiers, including Python 3.13 and later, reject a non-root certificate without an Authority Key Identifier. |

## Verifying a Chain

Now that you can read one certificate, look at how certificates link together. A server must send its leaf plus every intermediate, because clients hold only roots. Most "untrusted certificate" errors come from a server that leaves out an intermediate, not from a client that lacks a root.

Verify a leaf against a CA file:

```console
$ openssl verify -CAfile ca.pem server.pem
```

A good chain prints one line:

```text
server.pem: OK
```

Verify a leaf when the intermediate is a separate file. A **trust anchor** is a certificate the verifier trusts without further proof, usually a root. `-CAfile` supplies trust anchors. `-untrusted` supplies intermediates that the verifier uses to build the chain but does not trust on their own:

```console
$ openssl verify -CAfile root.pem -untrusted intermediate.pem server.pem
```

Show every certificate a live server sends, in order:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null
```

Find where a missing intermediate lives. Public CAs publish it at the CA Issuers URL in the Authority Information Access (AIA) extension. The command prints `No extensions in certificate` when the certificate has no AIA:

```console
$ openssl x509 -in server.pem -noout -ext authorityInfoAccess
```

List the subject and issuer of every certificate in a bundle file. `openssl x509` alone reads only the first certificate in a file:

```console
$ openssl crl2pkcs7 -nocrl -certfile chain.pem | openssl pkcs7 -print_certs -noout
```

A correct server bundle reads top to bottom: the leaf first, then each certificate's issuer equal to the next one's subject. You can leave the root out, since the client must already have it.

## Creating Keys and Certificate Requests

You can read and verify certificates; now make one. To get a certificate, you generate a key pair. Then you send the public half to a CA inside a **certificate signing request (CSR)**, a file that carries the public key, the names you want, and a signature that proves you hold the private key.

Choose ECDSA on the P-256 curve for server certificates. Its keys are small, its signatures are fast, and TLS clients widely support it. The CA/Browser Forum Baseline Requirements let public CAs certify only RSA keys and ECDSA keys on P-256, P-384 and P-521. So a public certificate cannot carry an Ed25519 key, and many TLS clients cannot use one. Keep Ed25519 for SSH keys and signatures, covered in the [Cryptography Field Manual](/docs/cryptography/).

Generate an ECDSA P-256 key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server.key
```

Generate an RSA key instead, for old clients that cannot use ECDSA:

```console
$ openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out server.key
```

The key file is the secret that proves the server's identity. OpenSSL 3 writes it readable only by its owner. Confirm the mode shows `-rw-------`, and keep that mode when you copy the file:

```console
$ ls -l server.key
```

Create a CSR with its SANs in one command, with no configuration file:

```console
$ openssl req -new -key server.key -out server.csr -subj "/CN=portal.example.test" -addext "subjectAltName=DNS:portal.example.test,IP:192.0.2.10"
```

Read the CSR back before you submit it, and confirm that every name you need is in the SAN list:

```console
$ openssl req -in server.csr -noout -text
```

Create a self-signed certificate and its key in one command, for a quick local test. `-noenc` leaves the key unencrypted. It replaced `-nodes`, which still works but is deprecated:

```console
$ openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -keyout server.key -out server.pem -days 30 -noenc -subj "/CN=portal.example.test" -addext "subjectAltName=DNS:portal.example.test" -addext "basicConstraints=critical,CA:FALSE"
```

`openssl req -x509` takes its default extensions from the `openssl.cnf` it loads, and the stock file marks the certificate `CA:TRUE`. The `basicConstraints` line above overrides that, because `-addext` replaces an extension of the same name. Confirm what you got:

```console
$ openssl x509 -in server.pem -noout -ext basicConstraints
```

A self-signed certificate is fine for a short test. For anything longer lived, issue the leaf from a CA, as the next section shows.

## Running a Minimal Private CA

A private CA lets you issue certificates for internal names that no public CA will sign. This section builds the smallest useful one: a CA certificate that signs leaves directly. It suits a lab or a few internal services. For a root kept offline with intermediates beneath it, and for client certificates, follow the [mTLS and X.509 Field Manual](/docs/mtls_x509/). Keep the CA key off shared machines. Anyone who reads it can issue certificates that your clients trust.

Generate the CA key:

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out ca.key
```

Create the self-signed CA certificate. The Key Usage extension is required, because strict verifiers refuse a CA certificate without one:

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

Write the extensions the signed certificate must carry. Signing does not copy extensions from the CSR unless you tell it to. OpenSSL 3.2 and later add the key identifiers by default; listing them here documents the profile you intend, so a reviewer can read it in one place:

```ini
# server.ext
basicConstraints = CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = DNS:portal.example.test, IP:192.0.2.10
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid,issuer
```

Sign the CSR with the CA. `-CAcreateserial` creates `ca.srl` if it does not exist. That file records the last serial number the CA used, and OpenSSL adds one to it for each new certificate. Keep it beside `ca.key`:

```console
$ openssl x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -extfile server.ext -out server.pem
```

Instead of an extensions file, `-copy_extensions copy` carries the CSR's own extensions into the certificate. Use it only when you trust whoever wrote the CSR, because the requester then chooses the names and purposes.

Check the extensions the certificate actually carries:

```console
$ openssl x509 -in server.pem -noout -ext basicConstraints,keyUsage,extendedKeyUsage,subjectAltName
```

Prove the result verifies under strict rules, the same rules Python and other strict clients apply:

```console
$ openssl verify -x509_strict -CAfile ca.pem server.pem
```

The command prints `server.pem: OK`. Clients still reject the certificate until they trust `ca.pem`, which the next section sets up.

## Adding a CA to a Trust Store

A private CA's certificates verify only on hosts that trust its root. Adding a CA to the system trust store affects every TLS client on the host that uses that store, so add only CAs you operate.

On Debian and Ubuntu, copy the root in PEM format to a file ending in `.crt`:

```console
$ sudo cp ca.pem /usr/local/share/ca-certificates/example-lab-ca.crt
```

Rebuild the system bundle, `/etc/ssl/certs/ca-certificates.crt`:

```console
$ sudo update-ca-certificates
```

On RHEL and Fedora, copy the root into the anchors directory:

```console
$ sudo cp ca.pem /etc/pki/ca-trust/source/anchors/example-lab-ca.pem
```

Rebuild the bundles that programs on RHEL read:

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

Each check below covers only the client it names; a pass for one does not prove another application on the host trusts the root. On Linux, test the distribution's OpenSSL. With no `-CAfile`, it reads the default locations of its build, which on Debian, Ubuntu, RHEL and Fedora are the store you rebuilt above:

```console
$ openssl verify server.pem
```

That default comes from the build's `OPENSSLDIR`, unless the `SSL_CERT_FILE` or `SSL_CERT_DIR` environment variable overrides it. Print the directory to see which store an `openssl` binary reads:

```console
$ openssl version -d
```

On macOS, the keychain serves Safari and other programs that use Apple's trust service. Test that trust with `security`:

```console
$ security verify-cert -c server.pem -p ssl -s portal.example.test
```

An OpenSSL installed separately on macOS, for example from Homebrew, reads its own `cert.pem` under its `OPENSSLDIR`, not the keychain. Test it with `-CAfile ca.pem`, or add the root to that build's store as its documentation describes.

Language runtimes and containers may ignore the system trust store:

- **Java** reads its own `cacerts` keystore. Some Linux packages build that keystore from the system trust store; a JDK unpacked from an archive does not. Import the CA with `keytool`, shown in [The Application Says Untrusted and curl Works](#the-application-says-untrusted-and-curl-works).
- **Python `requests`** uses the `certifi` bundle that ships with the package, unless the `REQUESTS_CA_BUNDLE` environment variable points to another file.
- **Containers** carry their own trust store inside the image. Adding a CA on the host changes nothing inside the container.

## Converting Between File Formats

Servers, Java keystores and Windows tools each want certificates in a different container format, so you convert often:

- **PEM** is base64 text between `-----BEGIN` and `-----END` lines. Most Linux servers use it. A PEM file can hold several certificates, one after another.
- **DER** is the same bytes as PEM in raw binary, with one certificate per file.
- **PKCS#12** (`.p12`, `.pfx`) bundles a key, its certificate and the chain in one password-protected file. Windows and Java tools import it.

Convert PEM to DER:

```console
$ openssl x509 -in cert.pem -outform DER -out cert.der
```

Convert DER to PEM:

```console
$ openssl x509 -in cert.der -inform DER -out cert.pem
```

Export a key, its certificate and the chain into a PKCS#12 bundle. The command asks for an export password. OpenSSL 3.x encrypts the bundle with AES-256-CBC and a key derived from the password with PBKDF2 by default:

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

## Probing a Live Server

Files on disk tell you what the server should send. A live probe tells you what it does send. `openssl s_client` is the probe. These flags matter:

| Flag | What It Does |
| --- | --- |
| `-servername <name>` | Sets SNI. Without it, many servers return a default certificate and your diagnosis is wrong. |
| `-showcerts` | Prints the full chain the server sent, not only the leaf. |
| `-verify_hostname <name>` | Checks the leaf against the name. OpenSSL falls back to the CN when the leaf has no DNS SAN, which browsers do not, so read the SAN list as well when you test for browsers. |
| `-verify_return_error` | Stops the handshake on a verification failure instead of printing the error and continuing. |
| `-tls1_3`, `-tls1_2` | Forces one protocol version, to test what the server supports. |
| `-alpn <list>` | Offers ALPN protocols and shows which one the server picks. |
| `-brief` | Prints a short summary of the connection instead of the full dump. |
| `-CAfile <file>` | Verifies against a specific CA file instead of the system trust store. |

Probe a server and read the full handshake:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null
```

Read the output from the bottom up: the `Verify return code` line first, then the protocol and cipher lines, then the chain at the top. `openssl verify` reports the same codes as `error <code>`. These are the codes you meet:

| Code | Meaning |
| --- | --- |
| 0 (ok) | Chain verified. |
| 9 | Certificate not yet valid: the client clock is behind, or the certificate starts in the future. |
| 10 | Certificate expired. |
| 18 | The leaf is self-signed and not in the trust store. |
| 19 | The chain ends in a self-signed root that the client does not trust. |
| 20 | Unable to get the local issuer certificate: the served chain is incomplete, or the root is missing from the trust store. |
| 21 | Unable to verify the first certificate: OpenSSL could not find an issuer for the leaf. It usually appears together with 20, for the same causes. |
| 26 | Unsuitable certificate purpose: the Extended Key Usage does not allow this use. |
| 62 | Hostname mismatch against the SANs (reported only when you ask for a hostname check). |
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

Probe a mail server that upgrades a plain connection to TLS with STARTTLS:

```console
$ openssl s_client -connect mail.example.test:25 -starttls smtp -brief </dev/null
```

## Public Certificate Validity Period Schedule

Public certificates now expire after a short time, and the maximum lifetime keeps falling on a fixed schedule. That schedule is why renewal must be automated. Publicly trusted CAs follow the CA/Browser Forum Baseline Requirements, the rules that CAs and browser makers agree on together. Ballot SC-081, a vote of the Forum in April 2025, set this schedule:

| Certificates Issued On or After | Maximum Validity | Domain Validation Reuse |
| --- | --- | --- |
| 2026-03-15 | 200 days | 200 days |
| 2027-03-15 | 100 days | 100 days |
| 2029-03-15 | 47 days | 10 days |

**Domain validation reuse** is how long a CA may rely on an earlier proof that you control a domain before it must check again.

Let's Encrypt is a free public CA that issues certificates through ACME (Automatic Certificate Management Environment), a protocol that lets software request and renew certificates without a person. It is shortening lifetimes faster than the schedule requires. An ACME **profile** is a named set of certificate contents that a client can ask for. The default `classic` profile issues 90-day certificates until 2027-02-10, then 64-day certificates, then 45-day certificates from 2028-02-16. The opt-in `tlsserver` profile already issues 45-day certificates. The `shortlived` profile issues certificates of about six days that may also name IP addresses.

Two older features are leaving public certificates:

- **OCSP** (Online Certificate Status Protocol), the live revocation check, is ending. Let's Encrypt stopped putting OCSP URLs in certificates on 2025-05-07 and turned its OCSP service off on 2025-08-06. Its certificates carry a CRL (certificate revocation list, a signed list of revoked serial numbers) URL instead. `openssl s_client -status` asks the server for a stapled OCSP response, a revocation answer that the server fetches and attaches to the handshake. It now usually reports that no response was sent.
- **Client authentication.** Public CAs are removing the `clientAuth` Extended Key Usage, because browser root programs (the rules each browser sets for the CAs it trusts) now require it. Let's Encrypt dropped it from its default profile on 2026-02-11 and retired its last `tlsclient` profile on 2026-07-08. Client certificates for mutual TLS now come from a private CA; see the [mTLS and X.509 Field Manual](/docs/mtls_x509/).

Private CAs are not bound by these rules, but the same reasoning applies. A short lifetime limits the damage of a stolen key, and it works only when renewal is automatic. In Kubernetes, cert-manager renews for you; see the [cert-manager Field Manual](/docs/cert_manager/). On a plain host, use an ACME client for public names. For private names, use a private CA with an automated renewal command, such as step-ca, the open-source CA server covered in the mTLS manual.

## Watching for Expiry

Automated renewal can fail, and it can succeed while the service keeps serving the old certificate. Watch expiry directly, on disk and on the wire.

Choose the alert threshold first, from the renewal schedule. Let's Encrypt advises clients to renew when a third of the lifetime remains, unless ACME Renewal Information (ARI), a renewal time that the CA publishes for each certificate, says otherwise. An expiry alert must fire only after that renewal point has passed, so that the alert means "renewal failed". It must also fire early enough for you to fix the failure by hand. For example:

- A 90-day certificate renews with 30 days left, so alert at 14 days (1209600 seconds).
- A 45-day certificate renews with 15 days left. A 30-day alert fires on every healthy certificate, so alert at 7 days (604800 seconds).

The commands below use 14 days (1209600 seconds), the alert for a 90-day certificate. Replace that number with your own threshold in seconds.

Print a certificate file's expiry:

```console
$ openssl x509 -in cert.pem -noout -enddate
```

Exit with a nonzero status if the certificate expires within 14 days. Scripts use this form. It prints `Certificate will expire` (exit 1) or `Certificate will not expire` (exit 0). It reads only the first certificate in the file, and it also exits nonzero when it cannot read the file at all:

```console
$ openssl x509 -in cert.pem -noout -checkend 1209600
```

Check a live endpoint's expiry:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null 2>/dev/null | openssl x509 -noout -enddate
```

To check a whole directory tree, use a script that reads every certificate in each file, including bundles, and keeps files it cannot read apart from certificates that expire. Save it as `check_cert_expiry.sh`:

```sh
#!/bin/sh
# Usage: check_cert_expiry.sh <directory> <threshold-seconds>
# Prints EXPIRING for each certificate inside the threshold and UNREADABLE for
# each file or certificate it cannot parse. Exits 1 if it printed either.
dir=$1
threshold=$2
work=$(mktemp -d) || exit 2
trap 'rm -rf "$work"' EXIT
find "$dir" -type f -name '*.pem' > "$work/files"
status=0
while IFS= read -r file; do
  rm -f "$work"/cert.*
  # Write each certificate in the file to its own file; keys are skipped.
  if ! awk -v out="$work/cert." '
      /-----BEGIN CERTIFICATE-----/ { n++; inside = 1 }
      inside { print > (out n) }
      /-----END CERTIFICATE-----/ { inside = 0; close(out n) }
    ' "$file"; then
    echo "UNREADABLE: $file"
    status=1
    continue
  fi
  set -- "$work"/cert.*
  if [ ! -e "$1" ]; then
    echo "SKIPPED (no certificate): $file"
    continue
  fi
  for cert in "$@"; do
    if ! openssl x509 -in "$cert" -noout 2>/dev/null; then
      echo "UNREADABLE: $file (certificate ${cert##*.})"
      status=1
    elif ! openssl x509 -in "$cert" -noout -checkend "$threshold" >/dev/null; then
      echo "EXPIRING: $file (certificate ${cert##*.}, $(openssl x509 -in "$cert" -noout -enddate))"
      status=1
    fi
  done
done < "$work/files"
exit "$status"
```

Run it against a directory with your threshold. A file that holds only a key is reported as skipped and does not fail the run:

```console
$ sh check_cert_expiry.sh /etc/ssl/local 1209600
```

## Failure Modes and Fixes

Each entry starts from what you see, then gives the likely causes, the command that tells them apart, and the fix. The verify codes come from the table in [Probing a Live Server](#probing-a-live-server).

### Unable to Get Local Issuer Certificate

Symptom: `unable to get local issuer certificate`, `x509: certificate signed by unknown authority`, `self-signed certificate in certificate chain`, or verify code 19, 20 or 21. Two faults share these messages. The server sends an incomplete chain (most likely), or the client lacks the root.

See what the server sends:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null
```

Read the leaf's `issuer` and its Authority Key Identifier, then work out which CA signed it. A leaf signed directly by a root, as in [Running a Minimal Private CA](#running-a-minimal-private-ca), needs no intermediate, so one certificate in the output is correct there. When the issuer is an intermediate the client does not already have and the server sent only the leaf, the server leaves out its intermediate. Fix the server's chain file: the leaf first, then the intermediates, concatenated. Several certificates in the output do not prove the chain is right either; verify it against the root the client should use. When the chain ends in a root the client lacks, decide separately whether that root deserves trust, from its owner and not from the server that presented it. Only then add it as in [Adding a CA to a Trust Store](#adding-a-ca-to-a-trust-store), and prove the chain:

```console
$ openssl verify -CAfile ca.pem server.pem
```

### Hostname Mismatch

Symptom: verify code 62, or a client error that lists the certificate's names. The name you connected to is not in the SAN list. Browsers and RFC 9525 clients ignore a matching CN, though OpenSSL's `-verify_hostname` check can still accept one, so a certificate can pass `openssl` and fail in a browser.

Read the SANs:

```console
$ openssl x509 -in cert.pem -noout -ext subjectAltName
```

Reissue the certificate with the right SANs, using the CSR command in [Creating Keys and Certificate Requests](#creating-keys-and-certificate-requests), or connect to a name that is listed. For a service reached by IP address, the SAN must contain an `IP:` entry, not `DNS:`.

### Certificate Has Expired

Symptom: `certificate has expired`, or verify code 10, on every client. The likely causes, in order: renewal stopped running, renewal ran but the service still serves the old file, or an intermediate in the served chain expired.

Read the expiry of every certificate the server sends. The leaf is listed first, and each `Not After` line belongs to the `Subject` line below it:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null 2>/dev/null | openssl crl2pkcs7 -nocrl -certfile /dev/stdin | openssl pkcs7 -print_certs -noout -text | grep -E 'Subject:|Not After'
```

Then read the expiry of the file on disk with `openssl x509 -in cert.pem -noout -enddate`. If the leaf expired and the file on disk is also old, renewal failed: read the renewal tool's logs and fix it, then renew. If the file on disk is newer than the served leaf, go to [A Renewed Certificate Is Still Not Served](#a-renewed-certificate-is-still-not-served). If an intermediate expired, replace the chain file with the current intermediate from your CA.

### A Renewed Certificate Is Still Not Served

Symptom: the file on disk shows a new expiry date, and clients still see the old one. The most likely cause is that the service loaded the certificate at startup and never reloaded it.

Compare the served certificate with the file on disk. Print the served expiry:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null 2>/dev/null | openssl x509 -noout -enddate
```

Reload the service, nginx in this example:

```console
$ sudo systemctl reload nginx
```

If it still serves the old certificate, two causes remain. The reload failed because the configuration has an error, so nginx kept the old certificate. Or the configuration points at a different file than the one you renewed. Test the configuration and print the certificate paths it uses:

```console
$ sudo nginx -T 2>&1 | grep -E 'emerg|test failed|ssl_certificate'
```

A `test failed` line means the configuration has an error, and the `[emerg]` line above it names the error. Fix it before you reload again. Otherwise, compare each `ssl_certificate` path with the file you renewed. For other services, read the certificate path in the service's own configuration.

### Wrong Certificate Without SNI

Symptom: browsers work, and a script or monitoring probe gets a different certificate or a handshake error. The server or proxy selects certificates by SNI, and the failing client sends none, usually because it connects to an IP address.

Probe by address with the name set:

```console
$ openssl s_client -connect 192.0.2.10:443 -servername portal.example.test -brief </dev/null
```

Probe again without `-servername`. A different certificate confirms that the server selects by SNI. Fix the client to send SNI. curl sends it from the URL's host name, so use `--resolve` to keep the name while you target the address:

```console
$ curl -v --resolve portal.example.test:443:192.0.2.10 https://portal.example.test/
```

### Certificate Is Not Yet Valid on One Host

Symptom: `certificate is not yet valid` (code 9), or valid certificates rejected on one host only. The certificate is fine; the host clock is wrong.

Print the host clock in UTC and compare it with the certificate's Not Before date:

```console
$ date -u
```

On a host that runs chrony, the default time daemon on RHEL and Fedora, check the status of the time source:

```console
$ chronyc tracking
```

Step the clock immediately if it is far off:

```console
$ sudo chronyc makestep
```

On a host that runs systemd-timesyncd instead, check whether the clock is synchronized:

```console
$ timedatectl status
```

Then fix time synchronization so the clock stays correct. The [Linux Hardening Field Manual](/docs/linux_hardening/#time-sync-as-a-security-control) covers time sync.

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

### Handshake Fails With `protocol version`

Symptom: the connection fails before any certificate check, with `tlsv1 alert protocol version`, `unsupported protocol` or `no protocols available`. The two ends share no TLS version. Most often, an old client offers only TLS 1.0 or 1.1, or a server accepts only TLS 1.3 and the client stops at 1.2.

Test whether the server accepts TLS 1.2:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -tls1_2 -brief </dev/null
```

Test whether it accepts TLS 1.3:

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -tls1_3 -brief </dev/null
```

A refused version prints the `protocol version` alert. Update or reconfigure the old end so both share TLS 1.2 or 1.3. Do not turn TLS 1.0 or 1.1 back on.

### The Application Says Untrusted and curl Works

Symptom: curl on the same host connects, and the application reports an untrusted or unknown CA. The application does not read the system trust store that curl reads, as described in [Adding a CA to a Trust Store](#adding-a-ca-to-a-trust-store). For the same symptom with client certificates, see the [mTLS and X.509 Field Manual](/docs/mtls_x509/#works-in-curl-fails-in-the-application).

Prove the chain is good against your CA file, so you know the fault is in the application's trust store:

```console
$ openssl verify -CAfile ca.pem server.pem
```

For Java 9 and later, import the CA into the JDK's `cacerts` keystore. Its initial password is `changeit`:

```console
$ sudo keytool -importcert -cacerts -alias example-lab-ca -file ca.pem
```

For Python `requests`, point the bundle variable at a file that holds your CA. The system bundle holds it after you add the CA to the system trust store. The path is `/etc/ssl/certs/ca-certificates.crt` on Debian and Ubuntu, shown here, and `/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem` on RHEL and Fedora. The variable applies to programs you start from this shell:

```console
$ export REQUESTS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt
```

For a container, add the CA during the image build with the same trust store commands the image's base distribution uses, then rebuild the image. If the chain verifies and the application still fails, check the strict rules in the next entry.

### Python Rejects a Certificate That curl Accepts

Symptom: Python 3.13 or later fails with `certificate verify failed: Missing Authority Key Identifier` or `CA cert does not include key usage extension`, while curl and older clients connect. Python's default context now turns on OpenSSL's strict mode (`VERIFY_X509_STRICT`). Strict mode enforces RFC 5280 rules that many hand-made private CAs skip.

Reproduce the failure with OpenSSL:

```console
$ openssl verify -x509_strict -CAfile ca.pem server.pem
```

Reissue the CA certificate with a Key Usage extension and the leaf with `authorityKeyIdentifier`, as in [Running a Minimal Private CA](#running-a-minimal-private-ca). Do not clear the strict flag in application code. The certificates are what is wrong.

### Service Asks for a Passphrase at Startup

Symptom: the service waits for a passphrase at startup, or fails under systemd because no one can type it. The private key file is encrypted.

Read the first two lines of the key file. `BEGIN ENCRYPTED PRIVATE KEY` confirms an encrypted key. An older format shows `BEGIN RSA PRIVATE KEY` or `BEGIN EC PRIVATE KEY` followed by `Proc-Type: 4,ENCRYPTED`, which also means encrypted:

```console
$ head -2 server.key
```

Write an unencrypted copy. The command asks for the passphrase once. Point the service at the new file, and confirm with `ls -l` that only its owner can read it:

```console
$ openssl pkey -in server.key -out server-plain.key
```

### PKCS#12 Import Fails With `unsupported`

Symptom: `openssl pkcs12` fails with an `unsupported` or `RC2-40-CBC` error on a `.p12` file made by old Java or Windows tools. The file uses the old RC2 encryption, which OpenSSL 3.x moved to its legacy provider, a module of old algorithms that is off by default.

Retry the same command with `-legacy`:

```console
$ openssl pkcs12 -legacy -in bundle.p12 -clcerts -nokeys -out cert.pem
```

Export the bundle again with current OpenSSL so later imports do not need the flag.

## Quick Reference

| Task | Command |
| --- | --- |
| Read a certificate | `openssl x509 -in cert.pem -noout -text` |
| Check the first fields | `openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName` |
| Read a live certificate | `openssl s_client -connect <host>:443 -servername <host> </dev/null 2>/dev/null \| openssl x509 -noout -text` |
| Show the served chain | `openssl s_client -connect <host>:443 -servername <host> -showcerts </dev/null` |
| List a bundle | `openssl crl2pkcs7 -nocrl -certfile chain.pem \| openssl pkcs7 -print_certs -noout` |
| Verify a chain | `openssl verify -CAfile root.pem -untrusted intermediate.pem server.pem` |
| Verify strictly | `openssl verify -x509_strict -CAfile ca.pem server.pem` |
| ECDSA P-256 key | `openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server.key` |
| CSR with SANs | `openssl req -new -key server.key -out server.csr -subj "/CN=<name>" -addext "subjectAltName=DNS:<name>"` |
| Sign a CSR | `openssl x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -extfile server.ext -out server.pem` |
| Expires within 14 days? | `openssl x509 -in cert.pem -noout -checkend 1209600` |
| Served expiry | `openssl s_client -connect <host>:443 -servername <host> </dev/null 2>/dev/null \| openssl x509 -noout -enddate` |
| Key matches certificate? | Compare `openssl x509 -in cert.pem -noout -pubkey \| openssl sha256` with `openssl pkey -in server.key -pubout \| openssl sha256` |
| Test a TLS version | `openssl s_client -connect <host>:443 -servername <host> -tls1_2 -brief </dev/null` |
| PEM to DER | `openssl x509 -in cert.pem -outform DER -out cert.der` |
| Build a PKCS#12 bundle | `openssl pkcs12 -export -in cert.pem -inkey server.key -certfile chain.pem -out bundle.p12` |
| Trust a CA (Debian) | `sudo cp ca.pem /usr/local/share/ca-certificates/<name>.crt` then `sudo update-ca-certificates` |
| Trust a CA (RHEL) | `sudo cp ca.pem /etc/pki/ca-trust/source/anchors/` then `sudo update-ca-trust` |
| Trust a CA (Java 9+) | `sudo keytool -importcert -cacerts -alias <name> -file ca.pem` |

| Public Certificate Rule | Value |
| --- | --- |
| Maximum validity, issued from 2026-03-15 | 200 days |
| Maximum validity, issued from 2027-03-15 | 100 days |
| Maximum validity, issued from 2029-03-15 | 47 days |
| Let's Encrypt default lifetime | 90 days, then 64 days from 2027-02-10, 45 days from 2028-02-16 |
| When to renew | A third of the lifetime left, or when ARI says |
| Public key types | RSA, ECDSA P-256, P-384, P-521 |
| Revocation | CRL; Let's Encrypt OCSP ended 2025-08-06 |
| Client authentication | Not available from public CAs; use a private CA |

## Sources

- [OpenSSL 3.5 manual pages](https://docs.openssl.org/3.5/man1/openssl-x509/): `openssl-x509`, `openssl-req`, `openssl-verify`, `openssl-s_client`, `openssl-pkcs12` and `openssl-verification-options`, the reference for every command and verify code above.
- [OpenSSL 3.5 `X509_check_host`](https://docs.openssl.org/3.5/man3/X509_check_host/): the hostname check falls back to the subject DN when no SAN of the right type is present.
- [OpenSSL releases](https://openssl-library.org/source/): supported series, current versions, release and end-of-support dates.
- [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280): the X.509 certificate profile, extensions and path validation.
- [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846): TLS 1.3, obsoleting RFC 8446 and RFC 5246.
- [RFC 9525](https://www.rfc-editor.org/rfc/rfc9525): service identity checks against SANs, and why the CN is not used.
- [RFC 9852](https://www.rfc-editor.org/rfc/rfc9852): new protocols using TLS must require TLS 1.3.
- [CA/Browser Forum Baseline Requirements](https://cabforum.org/working-groups/server/baseline-requirements/requirements/): maximum validity schedule, validation reuse periods and permitted key types.
- [Ballot SC-081v3](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/): the April 2025 vote that set the reduction schedule.
- [Let's Encrypt: Decreasing Certificate Lifetimes to 45 Days](https://letsencrypt.org/2025/12/02/from-90-to-45/) and [ACME profiles](https://letsencrypt.org/docs/profiles/): lifetime dates and profile contents.
- [Let's Encrypt integration guide](https://letsencrypt.org/docs/integration-guide/): renew when a third of the lifetime remains, and check ARI for renewal timing.
- [Let's Encrypt: OCSP service end of life](https://letsencrypt.org/2025/08/06/ocsp-service-has-reached-end-of-life/) and [upcoming and completed features](https://letsencrypt.org/upcoming-features/): OCSP and client authentication removal dates.
- [Python `ssl` module](https://docs.python.org/3/library/ssl.html): strict verification flags in the default context since Python 3.13.
- [Requests: SSL certificate verification](https://requests.readthedocs.io/en/latest/user/advanced/#ssl-cert-verification): the `certifi` bundle and `REQUESTS_CA_BUNDLE`.
- [nginx command-line parameters](https://nginx.org/en/docs/switches.html) and [controlling nginx](https://nginx.org/en/docs/control.html): `nginx -T`, and how a reload keeps the old configuration when the new one fails.
- [Java `keytool`](https://docs.oracle.com/en/java/javase/21/docs/specs/man/keytool.html): `-importcert`, the `-cacerts` option and the initial `cacerts` password.
- [Debian `update-ca-certificates(8)`](https://manpages.debian.org/update-ca-certificates), [Fedora `update-ca-trust(8)`](https://src.fedoraproject.org/rpms/ca-certificates/blob/rawhide/f/update-ca-trust.8.txt) and [macOS `security(1)`](https://keith.github.io/xcode-man-pages/security.1.html): trust store commands.
