---
title: "Cryptography Field Manual"
description: "Hashing versus encryption versus signing, symmetric and asymmetric choices, certificates, password storage, randomness, post-quantum, and the openssl command for each."
sidebar:
  label: "Cryptography"
  order: 53
---

## About This Manual

This manual covers the cryptography a platform engineer actually touches: what hashing, encryption, and signing each promise and do not promise, when to reach for a symmetric cipher versus a public key, how certificates establish trust, how to store passwords and secrets correctly, where randomness comes from, and what the post-quantum transition means for you today. It does not cover DNS; see the *CoreDNS Field Manual* for that. It does not cover issuing or operating certificates day to day; see the *TLS and Certificates* and *mTLS and X.509* field manuals for that practice.

It was written against **OpenSSL 3.5 LTS** (3.5.10, supported until April 2030), the line most 2026 Linux distributions ship and the one every command below targets. Output was cross-checked against **OpenSSL 4.1.1**, the current feature release; the two differ only in a handful of newer subcommands (`openssl kdf` with ARGON2ID, the ML-KEM and ML-DSA algorithms), which are flagged inline, and never in the invocation shown. Every command was checked on 9 December 2026. Sample output is shown only where it is deterministic; a real digest, signature, or key will differ from the one printed here.

Print your installed version before anything else:

```console
$ openssl version
```

Placeholders sit in angle brackets. The `$` is the shell prompt; you do not type it. Run every command below in a scratch directory you are willing to delete.

## What Each Operation Actually Proves

The single most common design mistake is treating hashing, encryption, and signing as interchangeable ways to "secure" data. They prove three different things, and only one of them keeps a secret.

| Operation | Needs a Key? | Reversible? | What It Proves | Command |
| --- | --- | --- | --- | --- |
| Hashing | No | No | The data is unchanged since the hash was taken (but anyone can recompute it, including an attacker) | `openssl dgst -sha256 <file>` |
| Encryption | Yes (one shared key, or a key pair) | Yes, with the key | Nothing at all about who sent it, only that holders of the key can read it | `openssl enc -aes-256-gcm ...` or `age -r <recipient>` |
| Signing | Yes (a private key; verified with the matching public key) | No (the signature is not the message) | The message came from the private key's holder and has not changed since | `openssl pkeyutl -sign -inkey <key>` |

A hash with no key proves integrity only if the hash itself reaches you over a channel the attacker cannot touch; otherwise an attacker who can replace the file can replace the hash printed next to it. Encryption without a key exchanged or authenticated some other way protects against nobody in particular. Signing proves authorship and integrity together, which is why release artifacts and certificates are signed, not merely hashed.

A fourth operation sits between hashing and signing and is worth naming here because it shows up constantly: a **MAC** (message authentication code) proves a message came from someone holding a *shared* secret key, with no public/private split. HMAC-SHA256 is the one you will meet most:

Compute an HMAC over a file:

```console
$ openssl mac -digest SHA256 -macopt key:lab-key -in hello.txt HMAC
```

Never build a MAC by hashing a key and a message together (`sha256(key + message)`). SHA-256 and SHA-512 are vulnerable to length extension: an attacker who knows only the digest and the message length can compute a valid digest for `message + attacker-chosen suffix` without ever learning the key. HMAC's two-pass construction is specifically designed to prevent this. Use `openssl mac` or your language's `hmac` module, never a hand-rolled concatenation.

Verify a tag with a timing-safe comparison, never `==` or `string.compare`. An attacker who can measure how long a comparison takes can recover a valid tag one byte at a time from a comparison that returns early on the first mismatch. Use `hmac.compare_digest` in Python, `hmac.Equal` or `crypto/subtle.ConstantTimeCompare` in Go, `CRYPTO_memcmp` in OpenSSL-linked C.

## What Cryptography Does Not Promise

Name the gaps as plainly as the promises, because "it's encrypted" gets treated as a complete answer in design reviews far too often.

* **Availability.** Cryptography detects tampering and rejects it, which turns a tampering attempt into a denial of service. It never keeps a service up.
* **Endpoint security.** TLS protects data between two processes. It does nothing about a compromised process at either end, which sees plaintext by design, before encryption and after decryption.
* **Authorization.** Proving a request came from a specific key says nothing about whether that key's holder may perform the request. Identity and permission are separate layers; see [Certificates and Chains of Trust](#certificates-and-chains-of-trust) below for where this bites hardest.
* **Freshness.** A validly signed message replayed tomorrow still verifies. Protocols add nonces, counters, and timestamps to stop replay; the signature or MAC primitive itself does not.
* **Confidentiality of metadata.** Encryption hides content, not the fact that a message was sent, its approximate size, or its timing. An observer who cannot read your TLS traffic still learns who you talked to, roughly how much data moved, and when.

## Security Levels: What "128-bit" Means

You will see algorithms described as offering "128-bit security." A primitive offers *n* bits of security if the best known attack costs on the order of 2^n operations. For a symmetric cipher the best attack is brute force over the key, so key size and security level match. For RSA and elliptic curves the best attack is smarter than brute force, so the numbers diverge:

| Security Level | Symmetric | RSA | Elliptic Curve |
| --- | --- | --- | --- |
| 112 bits (legacy floor) | 3TDEA, retired | 2048-bit | 224-bit |
| 128 bits (today's floor) | AES-128 | 3072-bit | 256-bit (P-256, X25519) |
| 192 bits | AES-192 | 7680-bit | 384-bit (P-384) |
| 256 bits | AES-256 | 15360-bit | 512-bit or more (P-521) |

This table explains a decade of industry behavior in one line: doubling an RSA key from 2048 to 4096 bits costs roughly eight times the signing work and still falls short of 256-bit elliptic curve security, which is why Ed25519 and ECDSA P-256 replaced RSA for most new keys. Treat 128 bits as the floor for anything you design now, and RSA-2048 as something you are migrating away from, not introducing.

## Hash a File

Any of these three tools produces the identical SHA-256 digest, because the algorithm is a standard with exactly one correct output per input:

```console
$ sha256sum hello.txt
```

```console
$ shasum -a 256 hello.txt
```

```console
$ openssl dgst -sha256 hello.txt
```

`sha256sum` is the GNU coreutils tool on Linux; `shasum` is the Perl tool on macOS and the BSDs; `openssl dgst` works wherever OpenSSL is installed and covers every digest algorithm the build supports, including `-sha3-256` and `-blake2b512`.

Use SHA-256 by default. It has no practical attack, every tool and auditor accepts it, and 128 bits of collision resistance (half its 256-bit output, by the birthday bound) is far past any attack that exists or is foreseeable. Never choose MD5 or SHA-1 for anything new: both have practical, affordable chosen-prefix collision attacks that have already forged a rogue CA certificate (MD5, 2008) and forged PGP key certifications (SHA-1, 2020). NIST requires SHA-1 retired from all uses by 31 December 2030.

Verify a file against a published checksum list:

```console
$ sha256sum -c SHA256SUMS
```

This exits nonzero on a mismatch, so scripts can gate on it. Remember what it does not prove: a checksum file is only as trustworthy as the channel it arrived over. If an attacker can replace the data file, they can replace `SHA256SUMS` next to it. That is why release checksums are signed, not merely published.

## Symmetric Versus Asymmetric, and When Each Appears

**Symmetric** cryptography uses one secret key for both directions: encrypt and decrypt, or seal and open. It is fast, and it is what actually moves your bytes: every TLS session, VPN tunnel, and encrypted disk uses a symmetric cipher for the bulk data.

**Asymmetric** (public key) cryptography gives each party a key pair: a private key that never leaves its owner, and a public key anyone can have. You never encrypt bulk data directly with a public key, because asymmetric operations are thousands of times slower than a symmetric cipher and their ciphertexts are large. Instead you use the public key to agree on or wrap a symmetric key, then do the real work with that. This two-step pattern is called hybrid encryption, and TLS, SSH, age, and PGP all work this way.

| | Algorithm | Key Size for 128-bit Security | Where You Meet It |
| --- | --- | --- | --- |
| Symmetric cipher | AES-256-GCM | 32 bytes | TLS, disk encryption, VPNs, most KMS APIs |
| Symmetric cipher | ChaCha20-Poly1305 | 32 bytes | WireGuard, SSH, devices with no AES hardware |
| Asymmetric, key exchange | X25519 (Curve25519) | 32-byte keys | TLS 1.3, SSH, WireGuard, age |
| Asymmetric, key exchange | ECDH on P-256 | 32-byte keys | TLS on FIPS-constrained or HSM-backed systems |
| Asymmetric, signatures | Ed25519 | 32-byte public key, 64-byte signature | SSH keys, Git commit signing, Sigstore, internal systems |
| Asymmetric, signatures | ECDSA P-256 | 32-byte keys | Public web TLS certificates, HSMs, FIPS systems |
| Asymmetric, legacy | RSA-3072 or RSA-4096 | 384 to 512-byte keys | Legacy interoperability, older HSMs, some code signing |

Choose AES-256-GCM or ChaCha20-Poly1305 for bulk symmetric encryption; both are authenticated (AEAD), meaning they detect tampering as part of decryption, and neither should ever be chosen over an unauthenticated mode like CBC or CTR for new work. Choose X25519 for key exchange and Ed25519 for signatures unless something you must interoperate with (an older HSM, the public web PKI, a FIPS boundary) requires P-256 or RSA.

### Hash a File with a Faster Algorithm

BLAKE3 outperforms SHA-256 by multithreading and SIMD, and is popular for build systems and deduplicating backup tools. It is not a NIST standard, so OpenSSL does not ship it; install `b3sum` (the 1.8.x line is current) from the BLAKE3 project instead:

```console
$ b3sum hello.txt
```

## Encrypt a File

`openssl enc` is the tool everyone reaches for first and the one with the sharpest edges. It does not support AEAD modes at all:

```console
$ openssl enc -aes-256-gcm -pbkdf2 -in secret.env -out secret.env.enc
```

```text
enc: AEAD ciphers not supported
```

Use CBC with `-pbkdf2` and a high iteration count instead, and understand you are getting confidentiality with no integrity protection:

```console
$ openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in secret.env -out secret.env.enc -pass pass:lab-only
```

```console
$ openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in secret.env.enc -pass pass:lab-only
```

Without `-pbkdf2`, older OpenSSL derives the key with a single MD5 iteration, which is weak. Always pass `-pbkdf2` and a six-figure `-iter` count.

For anything that matters, use a tool built for the job instead of `openssl enc`. [age](https://age-encryption.org) is a small, modern file encryption tool with no configuration knobs. It encrypts under ChaCha20-Poly1305 with a random file key, which is authenticated, so a modified file fails to decrypt instead of silently producing garbage:

Generate an identity and encrypt a file to it:

```console
$ age-keygen -o lab.agekey
```

```console
$ age -r <public-key-from-above> -o secret.env.age secret.env
```

Decrypt it back:

```console
$ age -d -i lab.agekey secret.env.age
```

age 1.3 added a hybrid post-quantum recipient type (`age-keygen -pq`, combining ML-KEM-768 with X25519); the classic X25519 type remains the default as of age 1.3.2.

## Key Exchange, in Two Sentences

Two parties who have never met agree on a shared secret over a network an attacker can read: each side combines its own private key with the other side's public key, using elliptic curve Diffie-Hellman (ECDH, usually X25519), and both arrive at the identical secret that an eavesdropper who saw both public keys cannot compute. Plain Diffie-Hellman is anonymous and must be paired with authentication (a certificate signature, a known SSH host key, a WireGuard static key) or a man in the middle can run the exchange twice and sit between both parties undetected.

Run one yourself:

```console
$ openssl genpkey -algorithm X25519 -out a.key && openssl genpkey -algorithm X25519 -out b.key
```

```console
$ openssl pkey -in a.key -pubout -out a.pub && openssl pkey -in b.key -pubout -out b.pub
```

```console
$ openssl pkeyutl -derive -inkey a.key -peerkey b.pub -out ab.bin
```

```console
$ openssl pkeyutl -derive -inkey b.key -peerkey a.pub -out ba.bin
```

```console
$ cmp ab.bin ba.bin && echo "same shared secret"
```

Every modern protocol also makes the exchange **ephemeral**: a fresh key pair per session, discarded after use, so a long-term signing key's later theft cannot decrypt sessions recorded in the past. This property is forward secrecy, and TLS 1.3 requires it for every full handshake.

## Generate Keys

Generate every key with the tool that will use it, on the machine that will hold it, and never hand-assemble one from raw bytes.

An asymmetric key pair:

```console
$ openssl genpkey -algorithm ed25519 -out ed.key
```

```console
$ openssl pkey -in ed.key -pubout -out ed.pub
```

A random symmetric key, 32 bytes for AES-256 or ChaCha20:

```console
$ openssl rand -hex 32
```

Restrict file permissions while generating, so no tool ever leaves a readable window:

```console
$ (umask 077; openssl genpkey -algorithm ed25519 -out umask.key)
```

OpenSSL, `ssh-keygen`, and `age-keygen` all write private key files at mode `0600` by default; confirm it with `ls -l` rather than assuming.

## Sign and Verify

Ed25519 is the default choice for new signing work: fixed 64-byte signatures, a 32-byte public key, no parameters to pick wrong, and a deterministic nonce by design, so there is no runtime random number generator for a weak implementation to get wrong (the failure that let researchers recover Sony's PlayStation 3 signing key in 2010, from a constant ECDSA nonce). Because Ed25519 signs the message itself rather than a digest you supply, pass `-rawin`:

```console
$ openssl pkeyutl -sign -inkey ed.key -rawin -in hello.txt -out hello.sig
```

```console
$ openssl pkeyutl -verify -pubin -inkey ed.pub -rawin -in hello.txt -sigfile hello.sig
```

```text
Signature Verified Successfully
```

Tamper with the file and verification fails loudly, with exit status 1:

```console
$ echo tampered >> hello.txt && openssl pkeyutl -verify -pubin -inkey ed.pub -rawin -in hello.txt -sigfile hello.sig
```

Where you must use RSA, sign with RSA-PSS, never the older PKCS#1 v1.5 padding:

```console
$ openssl dgst -sha256 -sigopt rsa_padding_mode:pss -sigopt rsa_pss_saltlen:-1 -sign rsa.key -out hello.sig hello.txt
```

```console
$ openssl dgst -sha256 -sigopt rsa_padding_mode:pss -sigopt rsa_pss_saltlen:-1 -verify rsa.pub -signature hello.sig hello.txt
```

Build a release checksum file and sign it, the pattern behind every signed release you download:

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

```console
$ openssl pkeyutl -sign -inkey ed.key -rawin -in SHA256SUMS -out SHA256SUMS.sig
```

A verifier who has only your public key can then confirm both the signature and the checksums in two steps, with no other trust required.

## Certificates and Chains of Trust

A certificate binds a public key to a name (a hostname, a workload identity) with a signature from whoever issued it. A chain of trust is just repeated signature verification: a leaf certificate is signed by an intermediate, the intermediate is signed by a root, and a verifier that already trusts the root can walk the chain and accept the leaf without ever having seen it before. The root is the one certificate nobody signs; you choose to trust it directly, which is why root keys are generated once, kept offline, and protected far more carefully than anything they sign.

Three checks are easy to blur together and must stay distinct:

* **Chain validation.** Was this certificate issued through a path that leads back to a root you trust?
* **Identity validation.** Does the name in the certificate match who you intended to talk to?
* **Authorization.** Now that you know who they are, what are they allowed to do?

A valid, verified certificate answers the first two questions and nothing about the third. An mTLS deployment that treats "presented a certificate signed by our CA" as "may perform this operation" has conflated identity with permission, which is the most common mTLS design mistake.

Inspect a certificate's fields without touching its private key:

```console
$ openssl x509 -in cert.pem -noout -text
```

Check just what you need for triage, dates and name included:

```console
$ openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName
```

Fetch and inspect the certificate a live server presents:

```console
$ openssl s_client -connect example.org:443 -servername example.org </dev/null 2>/dev/null | openssl x509 -text -noout
```

This manual stops at the concept. For issuing certificates from a private CA, running cert-manager, rotating without an outage, and debugging a broken handshake, see the [TLS and Certificates Field Manual](/docs/tls_certificates/). For requiring client certificates, separating identity from authorization in practice, SPIRE, and CA hierarchy design, see the [mTLS and X.509 Field Manual](/docs/mtls_x509/).

## Password Storage

Storing passwords looks like a hashing problem and is not one. SHA-256 is designed to be fast, and fast is exactly wrong here: human-chosen passwords carry little entropy, so an attacker who steals a password database does not attack the hash function, they guess passwords and hash each guess. A modern GPU computes billions of SHA-256 hashes per second, which turns a stolen database of plain SHA-256 hashes into a solved dictionary attack within minutes.

Never hash passwords with a general-purpose hash function, salted or not. Use a password hashing function instead, which defends with a tunable work factor and, in the modern designs, deliberate memory hardness that neutralizes a GPU's cost advantage.

| Algorithm | Minimum Parameters | Notes |
| --- | --- | --- |
| Argon2id | memory 19 MiB, 2 iterations, 1 lane | RFC 9106; the default choice for anything new |
| scrypt | N = 2^17 (128 MiB), r=8, p=1 | Memory-hard, older than Argon2, widely available |
| bcrypt | cost 10 or higher | Not memory-hard; acceptable only for legacy systems; truncates input at 72 bytes |
| PBKDF2-HMAC-SHA256 | 600,000 iterations | Use only where FIPS 140 validation requires it; not memory-hard |

Run Argon2id from the shell to test parameter cost (OpenSSL 3.2 and later):

```console
$ openssl kdf -keylen 32 -kdfopt pass:correct-horse -kdfopt salt:saltsaltsaltsalt -kdfopt iter:2 -kdfopt memcost:19456 -kdfopt lanes:1 ARGON2ID
```

In application code, use a library that produces the PHC string format (`$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`), which stores the parameters alongside the hash so you can raise them later and rehash each password on the user's next successful login.

Two mistakes break authentication systems outright: passing a raw binary SHA-256 digest into bcrypt (bcrypt stops at the first zero byte, which many digests contain early, silently truncating the input), and storing passwords with reversible encryption "so support can read them," which turns one key compromise into every credential in plaintext. Never do either.

## Randomness

Every key, nonce, and salt in this manual starts as random bytes, and if an attacker can predict them, nothing else here matters. The 2008 Debian OpenSSL bug reduced SSH and TLS key generation entropy to the process ID for nearly two years; the 2010 PlayStation 3 signing-key recovery came from a constant, not random, ECDSA nonce. Neither failure was visible until someone exploited it.

**`/dev/urandom` is fine.** The old argument about `/dev/random` blocking for "more entropy" is settled and has been since Linux kernel 5.6 (2020): both devices draw from the same CSPRNG, and `/dev/random` no longer blocks once it is seeded once at boot. The only remaining difference is early boot, before the kernel has collected any entropy at all, which is why the actual best practice is one level more specific than "use `/dev/urandom`": call the `getrandom()` system call, or your language's wrapper around it, which blocks only until the one-time boot seed and never again.

Never use a general-purpose random function (`rand()` in C, `Math.random()` in JavaScript, Python's `random` module, Go's `math/rand`) for a key, token, or nonce. These are fast and statistically uniform, and predictable from a handful of outputs, which is a vulnerability, not a convenience.

Generate 32 random bytes three equivalent ways:

```console
$ openssl rand -hex 32
```

```console
$ head -c 32 /dev/urandom | xxd -p -c 64
```

```console
$ python3 -c "import secrets; print(secrets.token_hex(32))"
```

`openssl rand -base64 32` prints the same amount of randomness as base64, which is convenient for pasting into a configuration file.

A nonce (a number used once per key) does not need to be secret, but it must never repeat under the same key. For AES-GCM specifically, a repeated nonce leaks the authentication subkey and lets an attacker forge valid tags on arbitrary ciphertexts under that key, not merely reveal plaintext. Let the protocol generate nonces (TLS, SSH, WireGuard, age all do this correctly) rather than constructing them yourself; if you must generate one, use a strictly increasing counter that is persisted before use, or a random value from a nonce space large enough that birthday collisions stay negligible (XChaCha20's 192-bit nonce, not a 96-bit one, for high-volume random generation).

## Post-Quantum, in Plain Words

A sufficiently large quantum computer running Shor's algorithm would break RSA, Diffie-Hellman, ECDH, ECDSA, and Ed25519 outright, at any key size; bigger keys do not help against it. No such machine exists as of late 2026, and nobody knows reliably when, or if, one will. The transition to post-quantum algorithms is happening anyway, for a reason that has nothing to do with when the machine arrives: an adversary can record your encrypted traffic today and decrypt it the moment a capable quantum computer exists. This is called **harvest now, decrypt later**, and it means anything that must stay confidential for years is already exposed to an attacker's decryption, not merely their observation.

NIST published the first three post-quantum standards in August 2024:

* **ML-KEM** (FIPS 203) replaces Diffie-Hellman for key exchange. ML-KEM-768 is the common parameter set.
* **ML-DSA** (FIPS 204) is the primary post-quantum signature scheme.
* **SLH-DSA** (FIPS 205) is a conservative, hash-based signature backup, with large signatures (8 to 50 KB) and slow signing; a good fit for long-lived roots and firmware.

Because signatures only need to resist forgery until the moment they are checked, and key exchange protects data that can be harvested now and decrypted decades later, the industry moved key exchange first. The deployed answer is **hybrid key exchange**: run classical X25519 and ML-KEM-768 together and derive the session key from both, so an attacker must break both the lattice problem and the elliptic curve problem to read your traffic. This is no longer experimental. Chrome, Firefox, Apple's platforms, current OpenSSL, Go, and most major CDNs negotiate the hybrid group `X25519MLKEM768` by default as of late 2026.

Check what a real connection negotiates:

```console
$ openssl s_client -brief -connect www.iana.org:443 -servername www.iana.org </dev/null
```

```text
Negotiated TLS1.3 group: X25519MLKEM768
```

Run the key encapsulation mechanism yourself:

```console
$ openssl genpkey -algorithm ML-KEM-768 -out mlkem.key
```

```console
$ openssl pkey -in mlkem.key -pubout -out mlkem.pub
```

```console
$ openssl pkeyutl -encap -pubin -inkey mlkem.pub -out ct.bin -secret ss1.bin
```

```console
$ openssl pkeyutl -decap -inkey mlkem.key -in ct.bin -secret ss2.bin
```

```console
$ cmp ss1.bin ss2.bin && echo "same shared secret"
```

Signatures and certificates are further behind: private PKIs can issue ML-DSA certificates with current OpenSSL, but the public web PKI does not accept post-quantum certificate chains as of late 2026. OpenSSH switched its default key exchange to the hybrid `mlkem768x25519-sha256` in version 10.0.

What this means for you now: upgrade TLS libraries and OpenSSH to versions that default to the hybrid (OpenSSL 3.5 or later, OpenSSH 10.0 or later, current Go), and treat any backup or archive encrypted to a long-lived public key, intended to stay confidential for years, as a harvest-now target today, not a future problem. age 1.3's hybrid recipients are one way to protect new backups.

## When It Breaks

### `openssl enc` Refuses GCM

Symptom: `enc: AEAD ciphers not supported`.

`openssl enc` has no AEAD support at all. Use CBC with `-pbkdf2` and accept no built-in integrity, or switch to `age` or `openssl pkeyutl` with a proper AEAD construction.

### Signature Verification Fails on an Unmodified File

Symptom: `Verification failure`, with no other explanation, on a file you are certain is correct.

Confirm which digest algorithm was used to sign, since `-verify` must name the same one:

```console
$ openssl pkeyutl -verify -pubin -inkey key.pub -sigfile file.sig -in file -rawin
```

For RSA, confirm the padding mode (PSS versus PKCS#1 v1.5) matches on both sides; mismatched `-sigopt` flags between signer and verifier produce the same generic failure as a genuinely bad signature.

### Chain Verification Fails With "Unable to Get Local Issuer Certificate"

Symptom: `openssl verify` reports `error 20` even though the certificate looks fine in `-text`.

The intermediate is missing from the verification. Supply it explicitly:

```console
$ openssl verify -CAfile root.pem -untrusted intermediate.pem leaf.pem
```

A server that sends only its leaf certificate, with no intermediate, fails this way for every client that does not already cache the intermediate separately; this is the single most common cause of "works in my browser, fails from this other client."

### A Key File Has the Wrong Permissions

Symptom: an SSH client or TLS server refuses to load a key, or a security scanner flags it.

```console
$ ls -l server.key
-rw-r--r--  1 operator  staff  1704 Dec  9 09:10 server.key
```

World- or group-readable private key files are a finding regardless of whether anything has exploited them yet. Fix the mode and regenerate if the key may have already been read by someone who should not have had access:

```console
$ chmod 600 server.key
```

### A Password Hash Takes Too Long or Too Short

Symptom: login latency complaints after raising Argon2id parameters, or a security review flags hashing as too fast.

Time the hash at your actual login rate before picking parameters, not from a single run:

```console
$ time openssl kdf -keylen 32 -kdfopt pass:correct-horse -kdfopt salt:saltsaltsaltsalt -kdfopt iter:2 -kdfopt memcost:19456 -kdfopt lanes:1 ARGON2ID
```

Tune memory first, then iterations; memory cost is what removes the GPU's advantage. A hash that takes 50 to 250 milliseconds on your production hardware is the usual target; slower than that starts to show up as login latency under load.

### A Nonce or IV Was Reused

Symptom: no symptom at all, which is the actual danger. Nonce reuse under an AEAD does not error; it silently breaks confidentiality and, for AES-GCM, integrity for every message under that key.

Audit for it rather than wait for a symptom: any process that keeps its own counter state across a restart, a cloned VM, or a container respawned from the same image is a reuse risk. Fix by deriving a fresh key per instance, or by persisting and advancing the counter before encrypting, never after.

## Command Reference

| Task | Command |
| --- | --- |
| Hash a file | `sha256sum <file>` or `openssl dgst -sha256 <file>` |
| HMAC a file | `openssl mac -digest SHA256 -macopt key:<key> -in <file> HMAC` |
| Verify a checksum list | `sha256sum -c SHA256SUMS` |
| Random bytes | `openssl rand -hex 32` |
| Generate an asymmetric key pair | `openssl genpkey -algorithm ed25519 -out key.pem` |
| Extract the public key | `openssl pkey -in key.pem -pubout -out key.pub` |
| Generate a symmetric key | `openssl rand -hex 32` |
| Encrypt a file (CBC, no AEAD) | `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in <file> -out <file>.enc` |
| Encrypt a file (modern, authenticated) | `age -r <recipient> -o <file>.age <file>` |
| Sign a file (Ed25519) | `openssl pkeyutl -sign -inkey key.pem -rawin -in <file> -out <file>.sig` |
| Verify a signature (Ed25519) | `openssl pkeyutl -verify -pubin -inkey key.pub -rawin -in <file> -sigfile <file>.sig` |
| X25519 key exchange | `openssl pkeyutl -derive -inkey <key> -peerkey <peer.pub> -out shared.bin` |
| Argon2id password hash (test) | `openssl kdf -keylen 32 -kdfopt pass:<pw> -kdfopt salt:<salt> -kdfopt iter:2 -kdfopt memcost:19456 -kdfopt lanes:1 ARGON2ID` |
| Inspect a certificate | `openssl x509 -in cert.pem -noout -text` |
| Fetch a live server's certificate | `openssl s_client -connect <host>:443 -servername <host> </dev/null \| openssl x509 -text -noout` |
| Verify a certificate chain | `openssl verify -CAfile root.pem -untrusted intermediate.pem leaf.pem` |
| ML-KEM encapsulate | `openssl pkeyutl -encap -pubin -inkey <pub> -out ct.bin -secret ss.bin` |
| Check negotiated TLS group | `openssl s_client -brief -connect <host>:443 -servername <host> </dev/null` |

## Sources

- [OpenSSL documentation](https://docs.openssl.org/3.5/) (3.5 LTS manual pages, `openssl-enc`, `openssl-dgst`, `openssl-pkeyutl`, `openssl-kdf`, `openssl-x509`, `openssl-verify`)
- [OpenSSL release page](https://openssl-library.org/source/) (current supported branches and release dates)
- [age-encryption.org](https://age-encryption.org) (age format and recipient types)
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106) (Argon2)
- [FIPS 203, 204, 205](https://csrc.nist.gov/pubs/fips/203/final) (ML-KEM, ML-DSA, SLH-DSA)
- [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024) (hybrid post-quantum groups for TLS 1.3)

Continue with the [TLS and Certificates Field Manual](/docs/tls_certificates/) for issuing and rotating certificates, the [mTLS and X.509 Field Manual](/docs/mtls_x509/) for mutual authentication in practice, and the [Secrets Field Manual](/docs/secrets/) for where keys and passwords live at rest.
