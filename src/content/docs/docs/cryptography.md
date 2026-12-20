---
title: "Cryptography Field Manual"
description: "What hashing, encryption and signing each prove, which algorithms to pick, how to store passwords, where randomness comes from, what post-quantum means today, and the openssl command for each."
sidebar:
  label: "Cryptography"
  order: 61
---

Download the [Cryptography PDF](/field-manuals/cryptography.pdf) for offline use, the [EPUB](/field-manuals/epub/cryptography.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cryptography-field-manual).

## About This Manual

This manual covers the cryptography a platform engineer touches: what hashing, encryption and signing each promise, when to use a symmetric cipher or a public key, how a certificate carries trust, how to store passwords, where random numbers come from, and what the post-quantum transition means for you now. It teaches each building block with the `openssl` command line and the `age` file encryption tool. Day-to-day certificate work belongs to other manuals: reading certificates, private certificate authorities and trust stores to the [TLS and Certificates Field Manual](/docs/tls_certificates/), CA hierarchy design, client certificates and rotating trust without an outage to the [mTLS and X.509 Field Manual](/docs/mtls_x509/), and certificates inside Kubernetes to the [cert-manager Field Manual](/docs/cert_manager/). Where keys and passwords live at rest belongs to the [Secrets Field Manual](/docs/secrets/). To check a download, go to [Hash a File](#hash-a-file). To encrypt a file for someone, go to [Encrypt a File](#encrypt-a-file). To pick an algorithm, start with the choice table in [Quick Reference](#quick-reference).

Commands, defaults and parameters were checked on 2026-12-09 against the OpenSSL manual pages, the NIST standards, the RFCs and the age release notes. The manual was written against **OpenSSL 3.5 LTS** (long-term support; 3.5.10, released 2026-12-01 and supported until 2030-04-08), the series current Linux distributions ship, and every command also runs on the 4.1 feature series (4.1.1, released 2026-12-01). File encryption uses **age 1.4.0** (released 2026-12-01). You need a shell, OpenSSL 3.5 or later and age. On macOS, the `openssl` in `/usr/bin` is LibreSSL, which lacks several commands here, so install OpenSSL from a package manager. Keys, signatures and random values you generate differ from any shown here. The `$` is the shell prompt; do not type it. Run the examples in a scratch directory you can delete.

Print your installed version before anything else. The first word must be `OpenSSL`, followed by 3.5 or later:

```console
$ openssl version
```

## Purpose and Scope

Cryptography is a set of mathematical tools that turn a security question into a check a computer can run. A platform depends on it everywhere: every TLS connection, SSH login, VPN tunnel, signed container image, encrypted disk and stored password uses a few building blocks. You rarely implement one, but you choose them, configure them and debug them. The most expensive mistakes come from using the right tool for the wrong job. The [SSH Field Manual](/docs/ssh/) and the [WireGuard Field Manual](/docs/wireguard/) cover those protocols; this manual covers the building blocks under them.

The rest of the manual uses a few terms. **Plaintext** is readable data; **ciphertext** is its encrypted form. A **key** is a value that controls a cryptographic operation. Symmetric keys and private keys must stay secret; public keys are designed to be shared. A **primitive** is one building block, such as a hash function or a cipher. A **protocol**, such as TLS, combines primitives to deliver a guarantee.

The most common design mistake is to treat hashing, encryption and signing as three ways to "secure" data. They prove three different things, and only one of them keeps a secret.

| Operation | Needs a Key? | Reversible? | What It Proves | Command |
| --- | --- | --- | --- | --- |
| Hashing | No | No | The data is unchanged since the hash was taken, but anyone can recompute it, including an attacker | `openssl dgst -sha256 <file>` |
| Encryption | Yes (one shared key, or a key pair) | Yes, with the key | Only holders of the key can read it; nothing about who sent it | `age -R <recipients> <file>` |
| Signing | Yes (a private key, checked with the matching public key) | No (the signature is not the message) | The message came from the private key's holder and has not changed since | `openssl pkeyutl -sign -inkey <key>` |

A hash with no key proves integrity only if the hash reaches you over a channel the attacker cannot touch. An attacker who can replace a file can also replace the hash printed next to it. Signing proves origin and integrity together, which is why release artifacts and certificates are signed, not only hashed.

A fourth operation sits between hashing and signing. A **MAC** (message authentication code) proves a message came from someone who holds a shared secret key, with no public and private split. HMAC-SHA256 is the one you meet most, in webhook signatures, API request signing and session cookies. [Prove a Message With a Shared Key (HMAC)](#prove-a-message-with-a-shared-key-hmac) shows how to compute and check one.

## Limits of Cryptographic Protection

The gaps matter as much as the promises. "It is encrypted" often ends a design review too early, so check each of these separately.

* **Availability.** Cryptography detects tampering and rejects the data, so a tampering attempt becomes a denial of service. It never keeps a service up.
* **Endpoint security.** TLS protects data between two processes. A compromised process at either end sees plaintext by design.
* **Authorization.** Proof that a request came from a key says nothing about whether the key's holder may make that request. [Certificates and Chains of Trust](#certificates-and-chains-of-trust) shows where this causes the most damage.
* **Freshness.** A validly signed message replayed tomorrow still verifies. Protocols add nonces (numbers used once), counters and timestamps to stop replay; the primitive does not.
* **Confidentiality of metadata.** Encryption hides content, not the fact that a message was sent, its approximate size or its timing.

## Security Levels and Key Sizes

Before you pick an algorithm, you need a way to compare them. Algorithms are compared by their **security level**: a primitive offers *n* bits of security when the best known attack costs about 2^n operations. For a symmetric cipher, the best attack is to try every key, so key size and security level match. For RSA and elliptic curves, the best attacks are much faster than trying every key, so their keys must be larger for the same level. NIST (the US National Institute of Standards and Technology) gives the equivalences in SP 800-57 Part 1:

| Security Level | Symmetric | RSA Modulus | Elliptic Curve |
| --- | --- | --- | --- |
| 112 bits (legacy floor) | 3TDEA, triple DES with three keys (disallowed) | 2048-bit | 224 to 255-bit |
| 128 bits | AES-128 | 3072-bit | 256 to 383-bit (P-256, X25519, Ed25519) |
| 192 bits | AES-192 | 7680-bit | 384 to 511-bit (P-384) |
| 256 bits | AES-256 | 15360-bit | 512-bit or more (P-521) |

The table explains why elliptic curves replaced RSA for most new keys. A 256-bit curve key gives 128-bit security; RSA needs a 3072-bit modulus for the same level, and RSA signing slows roughly eightfold each time the modulus doubles. Treat 128 bits as the floor for anything you design now.

Key size no longer settles the question for public-key algorithms. NIST IR 8547 (final, October 2026) deprecates RSA, the elliptic curve signature schemes ECDSA and EdDSA (Ed25519 is an EdDSA scheme), and elliptic curve Diffie-Hellman key exchange after 2030, and disallows them after 2035, at every key size, because a large quantum computer would break them all. [Prepare for Post-Quantum Cryptography](#prepare-for-post-quantum-cryptography) explains what to do about it.

## Hash a File

A **hash function** maps any input to a fixed-size value called a **digest**. Change one bit of the input and the digest changes completely. Hashing is the primitive you run most often, to check that a download or a backup arrived intact.

Create a small test file. Later sections use it too:

```console
$ printf 'hello\n' > hello.txt
```

On Linux, hash it with GNU coreutils:

```console
$ sha256sum hello.txt
```

It prints the digest, then the file name:

```text
5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03  hello.txt
```

On macOS and the BSDs, use the Perl tool:

```console
$ shasum -a 256 hello.txt
```

Anywhere OpenSSL is installed:

```console
$ openssl dgst -sha256 hello.txt
```

All three print the same digest, because the algorithm has exactly one correct output per input. `openssl dgst` covers every digest the build supports, including `-sha3-256` and `-blake2b512`.

Use SHA-256 by default. It has no practical attack, and every tool and auditor accepts it. Its collision resistance is 128 bits, half its output size, because of the **birthday bound**: in a set of random values, two of them match much sooner than one matches a value chosen in advance. 128 bits is far beyond any feasible attack.

Never choose MD5 or SHA-1 for anything new. Both have practical **chosen-prefix collision** attacks: an attacker picks two different starting texts and computes endings that make both hash to the same digest. These attacks forged a rogue certificate authority (CA) certificate (MD5, 2008) and certifications of PGP (Pretty Good Privacy) keys (SHA-1, 2020). NIST disallows SHA-1 in validated cryptographic modules after 2030.

Verify files against a published checksum list:

```console
$ sha256sum -c SHA256SUMS
```

The command prints `OK` or `FAILED` for each file and exits nonzero on any mismatch, so scripts can stop on it. A checksum file is only as trustworthy as the channel it arrived over, which is why releases sign their checksum files; [Sign a Release](#sign-a-release) shows how. [`sha256sum -c` Reports `FAILED`](#sha256sum--c-reports-failed) covers the failures.

### Prove a Message With a Shared Key (HMAC)

A plain hash proves nothing when the attacker can recompute it. An HMAC (hash-based message authentication code) mixes a secret key into the hash, so only someone who holds the key can produce or check the value, called a **tag**.

Compute an HMAC-SHA256 tag over the test file with the key `lab-key`:

```console
$ openssl mac -digest SHA256 -macopt key:lab-key -in hello.txt HMAC
```

It prints the tag in hex. Anyone with the same key and file gets the same tag:

```text
9600A6F08C42464E7CB45C4FB50A0007D1276563E0F7E77471D7E7CD3F6A595D
```

Never build a MAC by hashing a key and a message together (`sha256(key + message)`). SHA-256 and SHA-512 allow **length extension**: an attacker who knows only the digest and the message length can compute a valid digest for the message plus a suffix of their choice, without the key. HMAC hashes in two passes, which prevents this. Use `openssl mac` or your language's `hmac` module.

Check a received tag with a constant-time comparison, never `==`. A comparison that returns at the first mismatched byte leaks, through its timing, how many bytes matched, and an attacker can recover a valid tag one byte at a time. Use `hmac.compare_digest` in Python, `hmac.Equal` or `subtle.ConstantTimeCompare` in Go, and `CRYPTO_memcmp` in C linked against OpenSSL.

### Hash Faster With BLAKE3

BLAKE3 is a newer hash function built for speed. It uses vector (SIMD) instructions and can hash parts of a large input in parallel. How much faster it runs than SHA-256 depends on the implementation, the hardware and the input size; the `b3sum` command-line tool uses multithreading by default, while the C library does not multithread. Build systems and deduplicating backup tools use it for its speed. OpenSSL does not ship it. Install `b3sum` (1.8.9, released 2026-12-01) from the BLAKE3 project or your package manager, then hash a file:

```console
$ b3sum hello.txt
```

Stay with SHA-256 wherever a compliance regime or an outside verifier is involved.

## Choose Symmetric or Public-Key Algorithms

A plain hash needs no key, and an HMAC needs one shared secret. The rest of the manual uses two kinds of keys, and the kind decides what a key can do.

**Symmetric** cryptography uses one secret key for both directions: encrypt and decrypt, or tag and check. It is fast, and it carries your data: every TLS session, VPN tunnel and encrypted disk uses a symmetric cipher for the bulk data.

**Asymmetric** (public key) cryptography gives each party a key pair: a private key that never leaves its owner, and a public key anyone can have. You never encrypt bulk data directly with a public key, because public-key operations are far slower than a symmetric cipher and their outputs are large. Instead you use the public key to agree on or wrap a fresh symmetric key, then encrypt the data with that symmetric key. This pattern is **hybrid encryption**, and TLS, SSH, age and PGP all work this way. The figure follows one file through age.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cryptography-light.svg" alt="Hybrid encryption of one file, the way age does it. The sender generates a fresh random 16-byte file key and derives a 32-byte payload key from it with HKDF. 1: the sender encrypts the file with the payload key using ChaCha20-Poly1305, an AEAD cipher, which produces ciphertext with an authentication tag. 2: the sender wraps the file key to the recipient&#39;s public key. 3: two things cross the wire: the wrapped file key in the file header, and the ciphertext with its tag in the file body. The file key itself never travels. 4: the recipient unwraps the file key with their private key. 5: from the same file key, the recipient derives the payload key, decrypts the body and checks the tag; a changed file fails the check and is rejected." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/cryptography-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>The public key only wraps a 16-byte file key; a 32-byte payload key derived from it drives the fast symmetric cipher that carries the data. Only the wrapped key and the ciphertext cross the wire, and a changed file fails the tag check.</figcaption>
</figure>

The table uses three more terms. FIPS 140 is the US federal standard for validated cryptographic modules; a "FIPS system" may use only approved algorithms (the [Compliance Field Manual](/docs/compliance/) covers it). An **HSM** (hardware security module) is a device that stores keys and signs with them without ever releasing them. The **public web PKI** (public key infrastructure) is the set of public certificate authorities that browsers trust.

| Role | Algorithm | Size | Where You Meet It |
| --- | --- | --- | --- |
| Symmetric cipher | AES-256-GCM | 32-byte key | TLS, disk encryption, VPNs, most cloud key management APIs |
| Symmetric cipher | ChaCha20-Poly1305 | 32-byte key | TLS, WireGuard, SSH, age, devices without AES hardware |
| Key exchange | X25519 | 32-byte keys | TLS 1.3, SSH, WireGuard |
| Key exchange | ECDH on P-256 | 32-byte keys | TLS on FIPS-constrained or HSM-backed systems |
| Key exchange, post-quantum hybrid | X25519MLKEM768 | 1,216-byte client share | TLS 1.3 by default in current browsers and OpenSSL 3.5 and later |
| Signatures | Ed25519 | 32-byte public key, 64-byte signature | SSH keys, Git commit signing, internal systems |
| Signatures | ECDSA P-256 | 32-byte private key | Public TLS certificates, HSMs, FIPS systems |
| Signatures, legacy | RSA-3072 or RSA-4096 | 384 to 512-byte modulus | Older HSMs, legacy interoperability, some code signing |

Choose AES-256-GCM (AES in Galois/Counter Mode) or ChaCha20-Poly1305 for bulk encryption. Both are **AEAD** ciphers (authenticated encryption with associated data): they detect tampering as part of decryption. Never choose an unauthenticated mode such as CBC (cipher block chaining) or CTR (counter mode) for new work; they hide the content but do not detect changes. Choose X25519 for key exchange (or the X25519MLKEM768 hybrid that [Prepare for Post-Quantum Cryptography](#prepare-for-post-quantum-cryptography) explains) and Ed25519 for signatures unless something you must work with (an older HSM, the public web PKI, a FIPS boundary) requires P-256 or RSA. Public CAs certify only RSA and ECDSA keys; the [TLS and Certificates Field Manual](/docs/tls_certificates/) covers that choice for server certificates.

## Agree on a Shared Key

Hybrid encryption needs both sides to hold the same symmetric key without ever sending it. **Key exchange** solves that. Each side combines its own private key with the other side's public key, using elliptic curve Diffie-Hellman (ECDH, usually over X25519). Both arrive at the same secret, and an eavesdropper who saw both public keys cannot compute it.

Plain Diffie-Hellman proves nothing about who is on the other end. Pair it with authentication (a certificate signature, a known SSH host key, a WireGuard static key). Otherwise an attacker in the middle runs one exchange with each side and relays between them unseen.

Run an exchange yourself. The two parties are called Alice and Bob by convention. Generate Alice's key:

```console
$ openssl genpkey -algorithm X25519 -out a.key
```

Generate Bob's key:

```console
$ openssl genpkey -algorithm X25519 -out b.key
```

Extract Alice's public key:

```console
$ openssl pkey -in a.key -pubout -out a.pub
```

Extract Bob's public key:

```console
$ openssl pkey -in b.key -pubout -out b.pub
```

Derive the secret on Alice's side, from her private key and Bob's public key:

```console
$ openssl pkeyutl -derive -inkey a.key -peerkey b.pub -out ab.bin
```

Derive it on Bob's side:

```console
$ openssl pkeyutl -derive -inkey b.key -peerkey a.pub -out ba.bin
```

Compare the two:

```console
$ cmp ab.bin ba.bin && echo "same shared secret"
same shared secret
```

Protocols do not use this raw secret as a key. They pass it through a key derivation function (KDF), such as HKDF (the HMAC-based KDF) in TLS 1.3, to produce the session keys.

Modern protocols make the exchange **ephemeral**: a fresh key pair per session, discarded after use. A later theft of the long-term signing key then cannot decrypt sessions recorded in the past. This property is **forward secrecy**. Every TLS 1.3 handshake that uses certificates includes an ephemeral exchange.

## Generate Secure Random Numbers

Every key, nonce and salt in this manual starts as random bytes. If an attacker can predict them, nothing else here matters. The 2008 Debian OpenSSL bug cut the randomness of SSH and TLS keys generated over nearly two years to little more than the process ID. A failure like that shows no symptom until someone exploits it.

**Use the operating system's generator.** On Linux, `/dev/random` and `/dev/urandom` draw from the same kernel generator. Since kernel 5.6 (2020), `/dev/random` blocks only until the generator is seeded once at boot. The remaining risk is very early boot, before that first seeding. The `getrandom()` system call, and your language's wrapper around it, waits for the seed and never blocks after it, so prefer it in code.

Never use a general-purpose random function (`rand()` in C, `Math.random()` in JavaScript, Python's `random` module, Go's `math/rand`) for a key, token or nonce. Their output looks evenly spread, but an attacker can predict it from a handful of earlier outputs.

Generate 32 random bytes with OpenSSL, printed as hex:

```console
$ openssl rand -hex 32
```

The same from the kernel directly:

```console
$ head -c 32 /dev/urandom | xxd -p -c 64
```

The same from Python, which uses the operating system's generator:

```console
$ python3 -c "import secrets; print(secrets.token_hex(32))"
```

`openssl rand -base64 32` prints the same amount of randomness as base64, which is shorter to paste into a configuration file.

A **nonce** (a number used once per key) does not need to be secret, but it must never repeat under the same key. For AES-GCM, a repeated nonce leaks the authentication key and lets an attacker forge valid ciphertexts, not only read plaintext. Let the protocol generate nonces (TLS, SSH, WireGuard and age all do). If you must generate them, use a counter saved to disk before each use, or random nonces from a space large enough that repeats stay negligible. For high-volume random nonces, use XChaCha20-Poly1305 when your protocol and library support it, rather than a cipher with a 96-bit nonce. It is an AEAD with a 192-bit nonce, which makes random nonce collisions negligible at practical volumes. Use its AEAD interface, which verifies the tag on decryption.

## Generate Keys

With a secure source of randomness, you can generate keys. Generate every key with the tool that will use it, on the machine that will hold it. A key that travels is a key that can leak.

Generate an Ed25519 private key:

```console
$ openssl genpkey -algorithm ed25519 -out ed.key
```

Extract its public key, which you can share freely:

```console
$ openssl pkey -in ed.key -pubout -out ed.pub
```

Generate an RSA-3072 key only when something you work with requires RSA:

```console
$ openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out rsa.key
```

Generate a random 32-byte symmetric key, the size for AES-256 or ChaCha20:

```console
$ openssl rand -hex 32
```

`openssl genpkey`, `ssh-keygen` and `age-keygen` write private key files readable by their owner only (mode `0600`). A tool that writes with your default file mode can leave the key readable for a moment. Set a strict file mode mask for the subshell that runs it:

```console
$ (umask 077; openssl genpkey -algorithm ed25519 -out umask.key)
```

Confirm the mode rather than assuming it. The listing must start with `-rw-------`:

```console
$ ls -l umask.key
```

## Encrypt a File

Now that you have keys, you can encrypt a file. Create a test file that stands in for a secret:

```console
$ printf 'DB_PASSWORD=lab-only\n' > secret.env
```

### Encrypt With `age`

Use [age](https://age-encryption.org), a small file encryption tool with no configuration options. It encrypts each file under a random key with ChaCha20-Poly1305, so a modified file fails to decrypt instead of producing garbage. Since age 1.4.0, `age-keygen` generates post-quantum hybrid keys (ML-KEM-768 combined with X25519, recipients starting `age1pq1`) by default, and `age` warns when you encrypt to an older X25519 recipient. On age 1.3, pass `-pq` to `age-keygen` for the same key type.

Generate an identity (the private key file):

```console
$ age-keygen -o lab.agekey
```

Write its recipient (the public key) to a file. Post-quantum recipients are about 2,000 characters long, so a file is safer than copying from the terminal:

```console
$ age-keygen -y lab.agekey > lab.agepub
```

Encrypt a file to that recipient:

```console
$ age -R lab.agepub -o secret.env.age secret.env
```

Decrypt it back. The original line, `DB_PASSWORD=lab-only`, prints to the terminal:

```console
$ age -d -i lab.agekey secret.env.age
```

The [Secrets Field Manual](/docs/secrets/) covers age with SOPS, a tool that encrypts the values in configuration files so you can keep them in git.

### Encrypt With `openssl enc` When `age` Is Not Available

`openssl enc` is installed almost everywhere, but it does not support AEAD modes. Its manual page says it never will, because it streams output before it could check an authentication tag:

```console
$ openssl enc -aes-256-gcm -pbkdf2 -in secret.env -out secret.env.enc
enc: AEAD ciphers not supported
```

If you must use `openssl enc`, use CBC with `-pbkdf2` and a high iteration count. Understand that you get confidentiality with no integrity protection: a modified file decrypts to garbage or fails at random, and nothing tells you which. `-pbkdf2` derives the key from the password with PBKDF2, and `-salt` adds a random **salt**, a value stored with the file so the same password gives a different key each time. The `pass:` form puts the password in the process list, so use it in a lab only:

```console
$ openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in secret.env -out secret.env.enc -pass pass:lab-only
```

Decrypt it with the same cipher, `-pbkdf2` and `-iter` values:

```console
$ openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in secret.env.enc -pass pass:lab-only
```

Without `-pbkdf2` or `-iter`, `openssl enc` derives the key with a single round of SHA-256 (MD5 before OpenSSL 1.1.0) and prints `deprecated key derivation used`. With `-pbkdf2` and no `-iter`, it uses 10,000 iterations.

## Sign and Verify

Encryption hides a file; signing proves who produced it. Ed25519 is the default choice for new signing work. It has fixed 64-byte signatures, a 32-byte public key and no parameters you can set wrongly. It also derives its nonce from the key and message rather than from a random number generator. ECDSA needs a correctly generated secret nonce for each signature. Implementations generate it randomly or derive it deterministically with a defined construction such as RFC 6979. A nonce reused across different messages, predictable or exposed reveals the private key. Attackers have recovered real product signing keys this way.

Sign the test file. Ed25519 signs the message itself rather than a digest, which `-rawin` states; OpenSSL 3.5 and later imply it for Ed25519, and earlier versions require it:

```console
$ openssl pkeyutl -sign -inkey ed.key -rawin -in hello.txt -out hello.sig
```

Verify the signature with the public key:

```console
$ openssl pkeyutl -verify -pubin -inkey ed.pub -rawin -in hello.txt -sigfile hello.sig
Signature Verified Successfully
```

Change the file:

```console
$ echo tampered >> hello.txt
```

Verify again. The check fails with `Signature Verification Failure` and exit status 1:

```console
$ openssl pkeyutl -verify -pubin -inkey ed.pub -rawin -in hello.txt -sigfile hello.sig
```

Where you must use RSA, sign with RSA-PSS (probabilistic signature scheme) padding rather than the older PKCS#1 v1.5 padding. Extract the RSA public key first:

```console
$ openssl pkey -in rsa.key -pubout -out rsa.pub
```

Sign with PSS:

```console
$ openssl dgst -sha256 -sigopt rsa_padding_mode:pss -sigopt rsa_pss_saltlen:-1 -sign rsa.key -out hello.rsa.sig hello.txt
```

Verify with the same digest and padding options:

```console
$ openssl dgst -sha256 -sigopt rsa_padding_mode:pss -sigopt rsa_pss_saltlen:-1 -verify rsa.pub -signature hello.rsa.sig hello.txt
Verified OK
```

### Sign a Release

One common release pattern signs a checksum file that lists several archives. Other projects sign each artifact individually or publish attestations. This example uses a signed checksum file. In a directory of release archives, build the checksum file:

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

Sign it:

```console
$ openssl pkeyutl -sign -inkey ed.key -rawin -in SHA256SUMS -out SHA256SUMS.sig
```

A verifier who holds only your public key checks the signature on the checksum file first, and expects `Signature Verified Successfully`:

```console
$ openssl pkeyutl -verify -pubin -inkey ed.pub -rawin -in SHA256SUMS -sigfile SHA256SUMS.sig
```

Then the verifier checks the archives against it:

```console
$ sha256sum -c SHA256SUMS
```

Container images and other artifacts use the same idea through Sigstore, a public signing and transparency service; see the [Cosign Field Manual](/docs/cosign/).

## Certificates and Chains of Trust

A signature proves a message came from a key, but not whose key it is. A **certificate** answers that question: it binds a public key to a name (a hostname, a workload identity) with a signature from the issuer, a certificate authority (CA). A **chain of trust** is repeated signature checking. A leaf certificate is signed by an intermediate, the intermediate by a root, and a verifier that already trusts the root can walk the chain and accept a leaf it has never seen. A root certificate is commonly self-signed, but its authority comes from your verifier's trusted configuration, not from that self-signature. Because everything below a root depends on it, CAs keep root keys offline and guard them more carefully than anything they sign, under a defined lifecycle and recovery policy.

Three checks are easy to confuse and must stay separate:

* **Chain validation.** Was this certificate issued through a path that leads to a root you trust?
* **Identity validation.** Does the name in the certificate match the party you meant to reach?
* **Authorization.** Now that you know who they are, what may they do?

A verified certificate answers the first two questions and says nothing about the third. A mutual TLS deployment that treats "presented a certificate signed by our CA" as "may perform this operation" has merged identity with permission, a common mutual TLS design mistake.

Print a certificate's fields to see the binding for yourself:

```console
$ openssl x509 -in cert.pem -noout -text
```

This manual stops at the concept. The [TLS and Certificates Field Manual](/docs/tls_certificates/) covers reading certificates, building chains, a small private CA, probing live servers and trust stores. The [mTLS and X.509 Field Manual](/docs/mtls_x509/) covers CA hierarchy design, client certificates, keeping authorization separate in practice and rotating a trust anchor without an outage. The [cert-manager Field Manual](/docs/cert_manager/) covers issuing and renewing certificates inside Kubernetes.

## Store Passwords

Storing passwords looks like a hashing problem, and it is not one. SHA-256 is designed to be fast, and fast is wrong here. Human-chosen passwords carry little randomness, so an attacker with a stolen password database guesses passwords and hashes each guess. A single graphics processor (GPU) computes billions of SHA-256 hashes per second, so a database of plain SHA-256 password hashes falls to a dictionary attack.

Never hash passwords with a general-purpose hash function, salted or not. Use a **password hashing function** instead. It is slow on purpose, through a tunable **work factor**, and the modern designs also use a lot of memory per guess (**memory hardness**), which removes most of a GPU's advantage. Each stored hash also gets its own random salt, so two users with the same password get different hashes. The OWASP (Open Worldwide Application Security Project) Password Storage Cheat Sheet sets these minimums:

| Algorithm | Minimum Parameters | Notes |
| --- | --- | --- |
| Argon2id | 19 MiB memory, 2 iterations, 1 lane | RFC 9106; the default choice for anything new |
| scrypt | N = 2^17 (128 MiB), r = 8, p = 1 | Memory-hard, older than Argon2, widely available |
| bcrypt | Cost 10 or higher | Not memory-hard; legacy systems only; reads at most 72 bytes of input |
| PBKDF2-HMAC-SHA256 | 600,000 iterations | Only where FIPS 140 validation requires it; not memory-hard |

Run Argon2id from the shell to measure parameter cost (OpenSSL 3.2 and later; `memcost` counts 1 KiB blocks, so 19456 is 19 MiB):

```console
$ openssl kdf -keylen 32 -kdfopt pass:correct-horse -kdfopt salt:saltsaltsaltsalt -kdfopt iter:2 -kdfopt memcost:19456 -kdfopt lanes:1 ARGON2ID
```

In application code, use a library that produces the PHC (Password Hashing Competition) string format, such as `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`. It stores the parameters beside the hash, so you can raise them later and rehash each password at the user's next successful login.

Two mistakes break password storage outright. Feeding a raw binary SHA-256 digest into bcrypt fails because many bcrypt implementations stop at the first zero byte, which silently shortens the input. Storing passwords with reversible encryption "so support can read them" turns one key compromise into every credential in plaintext.

## Prepare for Post-Quantum Cryptography

A large enough quantum computer running Shor's algorithm (a quantum method that factors numbers and solves discrete logarithms quickly) would break RSA, Diffie-Hellman, ECDH, ECDSA and Ed25519 at any key size; bigger keys do not help. Nobody has built one, and nobody can say reliably when anyone will. The transition is happening anyway because of **harvest now, decrypt later**: an adversary can record encrypted traffic today and decrypt it once such a machine exists. Anything that must stay confidential for years is already exposed to that risk.

NIST published the first three post-quantum standards in August 2024:

* **ML-KEM** (FIPS 203) is a key encapsulation mechanism (KEM): the sender creates a fresh shared secret and locks it with the receiver's public key, and only the receiver's private key unlocks it. It replaces Diffie-Hellman for agreeing on keys. ML-KEM-768 is the common parameter set.
* **ML-DSA** (FIPS 204) is the primary post-quantum signature scheme.
* **SLH-DSA** (FIPS 205) is a conservative hash-based signature scheme with large signatures (about 8 to 50 KB) and slow signing, suited to long-lived roots and firmware.

Signatures only need to resist forgery until they are checked. Key exchange protects data that can be recorded now and attacked later, so the industry moved key exchange first. The deployed answer is **hybrid key exchange**: run X25519 and ML-KEM-768 together and derive the session key from both, so an attacker must break both to read the traffic. RFC 10024 (August 2026) standardizes the TLS 1.3 group `X25519MLKEM768`. OpenSSL 3.5 and later offer it by default, as do current browsers and Go. OpenSSH made the equivalent `mlkem768x25519-sha256` its default key exchange in version 10.0.

Check what a real connection negotiates:

```console
$ openssl s_client -brief -connect example.org:443 -servername example.org </dev/null
```

The output includes a line like this one:

```text
Negotiated TLS1.3 group: X25519MLKEM768
```

You can run the encapsulation yourself with OpenSSL 3.5 or later. Generate an ML-KEM key pair:

```console
$ openssl genpkey -algorithm ML-KEM-768 -out mlkem.key
```

Extract the public key:

```console
$ openssl pkey -in mlkem.key -pubout -out mlkem.pub
```

Encapsulate. The sender creates a shared secret and a ciphertext from the public key alone:

```console
$ openssl pkeyutl -encap -pubin -inkey mlkem.pub -out ct.bin -secret ss1.bin
```

Decapsulate. The receiver recovers the same secret from the ciphertext with the private key:

```console
$ openssl pkeyutl -decap -inkey mlkem.key -in ct.bin -secret ss2.bin
```

Compare them:

```console
$ cmp ss1.bin ss2.bin && echo "same shared secret"
same shared secret
```

Signatures and certificates are further behind. A private PKI can issue ML-DSA certificates with OpenSSL 3.5 or later. As of late 2026, the CA/Browser Forum (the body of certificate authorities and browser makers that sets the rules for public certificates) had not adopted a ballot that allows ML-DSA in publicly trusted TLS certificates. The public web still runs on RSA and ECDSA chains.

What to do now:

1. Upgrade TLS libraries and OpenSSH to versions that negotiate the hybrid by default: OpenSSL 3.5 or later, OpenSSH 10.0 or later, Go 1.24 or later.
2. Treat any backup or archive encrypted to a long-lived classical public key as a harvest-now target. Re-encrypt it to post-quantum recipients, such as age 1.4 keys.
3. Inventory where RSA and elliptic curve keys sign things you must trust after 2030, the date after which NIST IR 8547 deprecates them.

## Failure Modes and Fixes

### An Algorithm Is Not Found or a Command Is Invalid

Symptom: `Algorithm ML-KEM-768 not found`, `'kdf' is an invalid command`, or an unknown option such as `-rawin` or `-encap`.

The likely causes, in order:

1. The `openssl` first on your `PATH` is LibreSSL. macOS ships LibreSSL as `/usr/bin/openssl`, and it has no `kdf`, `mac` or ML-KEM support.
2. The OpenSSL version is too old for the command. ML-KEM and ML-DSA, which the `-encap` and `-decap` examples use, need 3.5. Argon2 in `openssl kdf` needs 3.2.

Print the version. LibreSSL prints `LibreSSL` as the first word:

```console
$ openssl version
```

List every `openssl` on your `PATH`, in the order the shell finds them:

```console
$ which -a openssl
```

Install OpenSSL 3.5 or later from your package manager, and put its `bin` directory ahead of `/usr/bin` in `PATH`, or call it by its full path.

### `sha256sum -c` Reports `FAILED`

Symptom: `sha256sum -c` prints `FAILED` for one or more files and exits with status 1.

The likely causes, in order:

1. The download is incomplete or corrupt. The line ends in `FAILED`, and sha256sum warns `computed checksum did NOT match`.
2. The checksum file lists files you did not download. The line ends in `FAILED open or read`, after a `No such file or directory` error.
3. The file really changed after the checksum was taken, by mistake or by an attacker.

For cause 2, check only the files that are present:

```console
$ sha256sum -c --ignore-missing SHA256SUMS
```

For causes 1 and 3, download the file again and recheck it. If it still fails, verify the signature on the checksum file as in [Sign a Release](#sign-a-release), and do not use the file until both checks pass.

### `openssl enc` Says `AEAD ciphers not supported`

Symptom: `enc: AEAD ciphers not supported` when you pass a GCM cipher such as `-aes-256-gcm`.

`openssl enc` has no AEAD support and never will. Use [age](#encrypt-with-age) for file encryption. If `openssl enc` is your only option, use `-aes-256-cbc -pbkdf2 -iter 600000` and accept that the result has no integrity protection.

### `openssl enc -d` Says `bad decrypt`

Symptom: decryption prints `bad decrypt` and exits with status 1, though you are sure of the password. Some garbage bytes may print before the error; discard that output.

The likely causes, in order:

1. The `-iter` value differs from the one used to encrypt. With `-pbkdf2` and no `-iter`, OpenSSL uses 10,000 iterations, so a file encrypted with `-iter 600000` fails to decrypt without it.
2. One side used `-pbkdf2` and the other did not.
3. The file was encrypted by OpenSSL older than 1.1.0 without `-md`, which used MD5 for key derivation. Add `-md md5` to decrypt it, then re-encrypt with current settings.
4. The password really is wrong. `openssl enc` cannot tell this apart from the causes above.

Retry with the exact options used to encrypt:

```console
$ openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in secret.env.enc -pass pass:lab-only
```

### `age` Says `no identity matched any of the recipients`

Symptom: `age -d` prints `age: error: no identity matched any of the recipients` and exits with status 1.

The file was encrypted to a recipient whose identity you did not pass with `-i`. Either you passed the wrong identity file, or the sender used an old or wrong recipient. age cannot list the recipients a file was encrypted to. Instead, print the recipient that belongs to your identity, and ask the sender whether they used that recipient:

```console
$ age-keygen -y lab.agekey
```

Retry with the matching identity file, or ask the sender to encrypt again to your current recipient.

### `age` Warns About a Legacy Recipient

Symptom: after an upgrade to age 1.4, `age` warns on every encryption to an `age1...` recipient.

age 1.4 treats X25519-only keys as legacy, because a future quantum computer could decrypt files encrypted to them. Generate a new identity with `age-keygen`, share the new `age1pq1...` recipient, and re-encrypt files that must stay confidential for years.

### Signature Verification Fails on an Unmodified File

Symptom: `Signature Verification Failure` or `Verification failure` on a file you are sure is correct.

Signer and verifier must agree on every option. Check these causes, in order:

1. The public key does not match the private key that signed. Compare the `openssl pkey -pubout` output from both.
2. An RSA signature uses a different digest or padding on each side. A PSS signature checked without the `-sigopt` flags fails exactly like a forged one.
3. Line endings or a trailing newline changed in transit. `sha256sum` on both machines shows the difference.

Then verify with the options the signer used:

```console
$ openssl dgst -sha256 -sigopt rsa_padding_mode:pss -sigopt rsa_pss_saltlen:-1 -verify rsa.pub -signature hello.rsa.sig hello.txt
```

### Chain Verification Fails With `unable to get local issuer certificate`

Symptom: `openssl verify` or a client reports error 20.

The verifier cannot find the intermediate certificate, usually because the server sends only its leaf. The [TLS and Certificates Field Manual](/docs/tls_certificates/#unable-to-get-local-issuer-certificate) walks through diagnosing and fixing the served chain.

### A Private Key File Is Readable by Others

Symptom: `ssh` refuses a key with `UNPROTECTED PRIVATE KEY FILE!`, or a scanner flags a key file.

Check the file mode:

```console
$ ls -l server.key
-rw-r--r--  1 operator  staff  1704 Dec  9 09:10 server.key
```

Restrict private-key access to the principals that need it. A world-readable private key is always a finding. For a service key, check the identity the service runs as and your approved access policy before you change its owner or group permissions. For a personal key file like this one, use owner-only permissions:

```console
$ chmod 600 server.key
```

If someone who should not have had access may have read the key, replace it: generate a new key and reissue whatever certificate or trust depends on it.

### Logins Are Slow, or a Review Says Password Hashing Is Too Fast

Symptom: login latency complaints after you raise Argon2id parameters, or a review flags hashing as too fast.

Time the hash on your production hardware before you choose parameters:

```console
$ time openssl kdf -keylen 32 -kdfopt pass:correct-horse -kdfopt salt:saltsaltsaltsalt -kdfopt iter:2 -kdfopt memcost:19456 -kdfopt lanes:1 ARGON2ID
```

Tune memory first, then iterations; memory cost is what removes the GPU's advantage. Aim for a time your login path can absorb at peak concurrency, and never go below the OWASP minimums. Memory cost multiplies by concurrent logins: 19 MiB times 200 simultaneous logins is almost 4 GiB.

### A Nonce Was Reused

Symptom: none, which is the danger. Nonce reuse under an AEAD cipher raises no error. AES-GCM and ChaCha20-Poly1305 require a unique nonce for each message under a key. Reuse can expose the relationship between the affected plaintexts and undermine authentication, and AES-GCM reuse can let an attacker forge messages. It does not by itself decrypt every message under the key. Identify the affected messages, then replace the key through your application's recovery procedure.

Look for it by design review rather than waiting for a symptom. Any process that keeps its own nonce counter across a restart, a cloned VM or a container started from the same snapshot is a reuse risk. Derive a fresh key per instance, or save and advance the counter before you encrypt, never after.

## Quick Reference

| Task | Command |
| --- | --- |
| Check which OpenSSL you run | `openssl version` |
| Hash a file | `sha256sum <file>` or `openssl dgst -sha256 <file>` |
| Check files against a checksum list | `sha256sum -c SHA256SUMS` |
| Check only the files present | `sha256sum -c --ignore-missing SHA256SUMS` |
| HMAC a file | `openssl mac -digest SHA256 -macopt key:<key> -in <file> HMAC` |
| Random bytes | `openssl rand -hex 32` |
| Generate an Ed25519 key | `openssl genpkey -algorithm ed25519 -out <key>` |
| Generate an RSA-3072 key | `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out <key>` |
| Extract a public key | `openssl pkey -in <key> -pubout -out <key>.pub` |
| X25519 key exchange | `openssl pkeyutl -derive -inkey <key> -peerkey <peer.pub> -out <secret>` |
| Make an age identity and recipient | `age-keygen -o <identity>`, then `age-keygen -y <identity> > <recipients>` |
| Encrypt a file (authenticated) | `age -R <recipients> -o <file>.age <file>` |
| Decrypt a file | `age -d -i <identity> <file>.age` |
| Encrypt with `openssl enc` (no integrity) | `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in <file> -out <file>.enc` |
| Decrypt with `openssl enc` | `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in <file>.enc` |
| Sign a file (Ed25519) | `openssl pkeyutl -sign -inkey <key> -rawin -in <file> -out <file>.sig` |
| Verify a signature (Ed25519) | `openssl pkeyutl -verify -pubin -inkey <key>.pub -rawin -in <file> -sigfile <file>.sig` |
| Sign with RSA-PSS | `openssl dgst -sha256 -sigopt rsa_padding_mode:pss -sigopt rsa_pss_saltlen:-1 -sign <key> -out <file>.sig <file>` |
| Measure Argon2id cost | `openssl kdf -keylen 32 -kdfopt pass:<pw> -kdfopt salt:<salt> -kdfopt iter:2 -kdfopt memcost:19456 -kdfopt lanes:1 ARGON2ID` |
| Print a certificate | `openssl x509 -in <cert> -noout -text` |
| Check the negotiated TLS group | `openssl s_client -brief -connect <host>:443 -servername <host> </dev/null` |
| ML-KEM encapsulate | `openssl pkeyutl -encap -pubin -inkey <pub> -out <ct> -secret <secret>` |

| Choice | Default | Use Instead Only When |
| --- | --- | --- |
| Hash | SHA-256 | BLAKE3 for speed outside compliance scope |
| Bulk encryption | AES-256-GCM or ChaCha20-Poly1305 | Never CBC or CTR for new work |
| Key exchange | X25519MLKEM768 (hybrid) | X25519 or P-256 where the peer lacks ML-KEM |
| Signatures | Ed25519 | ECDSA P-256 or RSA-3072 for public certificates, HSMs or FIPS |
| Password hashing | Argon2id, 19 MiB, t=2, p=1 | PBKDF2-HMAC-SHA256, 600,000 iterations, under FIPS |
| Random numbers | `getrandom()` or the language's secure wrapper | Never `rand()`, `Math.random()` or `math/rand` |
| File encryption | age 1.4 post-quantum keys | `openssl enc` only where age is unavailable |

## Sources

- [OpenSSL 3.5 manual pages](https://docs.openssl.org/3.5/) (`openssl-enc` defaults and AEAD refusal, `openssl-pkeyutl` `-rawin`, `-encap` and `-decap`, `openssl-kdf`, `EVP_KDF-ARGON2`, `openssl-dgst`, `openssl-mac`)
- [OpenSSL downloads](https://openssl-library.org/source/) (3.5.10 and 4.1.1 release dates, 3.5 LTS support until 2030-04-08)
- [age releases](https://github.com/FiloSottile/age/releases) (1.3.0 post-quantum recipients, 1.4.0 post-quantum keys by default and the legacy-key warning)
- [NIST SP 800-57 Part 1 Rev. 5](https://csrc.nist.gov/pubs/sp/800/57/pt1/r5/final) (security strength equivalences for symmetric, RSA and elliptic curve keys)
- [NIST IR 8547](https://csrc.nist.gov/pubs/ir/8547/final) (final October 2026: quantum-vulnerable public-key algorithms deprecated after 2030 and disallowed after 2035; SHA-1 after 2030)
- [FIPS 203](https://csrc.nist.gov/pubs/fips/203/final), [FIPS 204](https://csrc.nist.gov/pubs/fips/204/final) and [FIPS 205](https://csrc.nist.gov/pubs/fips/205/final) (ML-KEM, ML-DSA, SLH-DSA)
- [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024) (hybrid post-quantum key agreement for TLS 1.3, including `X25519MLKEM768`)
- [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106) (Argon2) and [RFC 2104](https://www.rfc-editor.org/rfc/rfc2104) (HMAC)
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) (Argon2id, scrypt, bcrypt and PBKDF2 minimums)
- [OpenSSH release notes](https://www.openssh.com/releasenotes.html) (`mlkem768x25519-sha256` as the default key exchange in 10.0)
- [random(4)](https://man7.org/linux/man-pages/man4/random.4.html) and [getrandom(2)](https://man7.org/linux/man-pages/man2/getrandom.2.html) (Linux random devices and blocking behavior)
- [BLAKE3 releases](https://github.com/BLAKE3-team/BLAKE3/releases) (`b3sum` 1.8.9) and [README](https://github.com/BLAKE3-team/BLAKE3/blob/1.8.9/README.md) (multithreading in `b3sum` by default, none in the C implementation)
- [age source, v1.4.0](https://github.com/FiloSottile/age/blob/v1.4.0/primitives.go) (16-byte file key, HKDF-derived ChaCha20-Poly1305 payload key)
- [RFC 6979](https://www.rfc-editor.org/rfc/rfc6979.html) (deterministic ECDSA nonces)
- [RFC 5280](https://www.rfc-editor.org/rfc/rfc5280.html) (self-signed certificates and trust anchors in path validation)
- [RFC 8452](https://www.rfc-editor.org/rfc/rfc8452.html) (nonce reuse in AES-GCM compared with misuse-resistant AEADs)
- [GNU coreutils manual, sha2 utilities](https://www.gnu.org/software/coreutils/manual/html_node/sha2-utilities.html) (`sha256sum -c` and `--ignore-missing`)
