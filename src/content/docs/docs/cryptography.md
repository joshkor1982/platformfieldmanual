---
title: "Cryptography Field Manual"
description: "What hashing, encryption and signing each prove, which algorithms to pick, how to store passwords, where randomness comes from, what post-quantum means today, and the openssl command for each."
sidebar:
  label: "Cryptography"
  order: 43
---

Download the [Cryptography PDF](/field-manuals/cryptography.pdf) for offline use, the [EPUB](/field-manuals/epub/cryptography.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cryptography-field-manual).

## About This Manual

This manual covers the cryptography a platform engineer touches: what hashing, encryption and signing each promise, when to use a symmetric cipher or a public key, how a certificate carries trust, how to store passwords, where random numbers come from, and what the post-quantum transition means for you now. It teaches the primitives with the `openssl` command line and the `age` file encryption tool. It leaves the day-to-day certificate work to other manuals: reading certificates, private CAs and trust stores belong to the [TLS and Certificates Field Manual](/docs/tls_certificates/), CA hierarchy design, client certificates and rotating trust without an outage to the [mTLS and X.509 Field Manual](/docs/mtls_x509/), and running certificates inside Kubernetes to the [cert-manager Field Manual](/docs/cert_manager/). Where keys and passwords live at rest belongs to the [Secrets Field Manual](/docs/secrets/). You need a shell and nothing else.

Commands, defaults and parameters were checked on 2026-12-09 against the OpenSSL manual pages, the NIST standards, the RFCs and the age release notes. The manual was written against **OpenSSL 3.5 LTS** (3.5.10, released 2026-12-01 and supported until 2030-04-08), the long-term support series current Linux distributions ship, and every command also runs on the 4.1 feature series (4.1.1, released 2026-12-01). File encryption uses **age 1.4.0** (released 2026-12-01). Sample output appears only where it is deterministic; a real key, signature or random value differs from any shown here. The `$` is the shell prompt; do not type it. Run the examples in a scratch directory you can delete.

Print your installed version before anything else:

```console
$ openssl version
```

## What It Is

Cryptography is a set of mathematical tools that turn a security question into a check a computer can run. A platform runs on it everywhere: every TLS connection, SSH login, VPN tunnel, signed container image, encrypted disk and stored password depends on a few primitives. You rarely implement one, but you choose them, configure them and debug them, and the most expensive mistakes come from using the right tool for the wrong job.

A few terms carry the rest of the manual. **Plaintext** is readable data; **ciphertext** is its encrypted form. A **key** is a secret value that controls an operation. A **primitive** is one building block, such as a hash function or a cipher; a **protocol**, such as TLS, combines primitives to deliver a guarantee.

The most common design mistake is treating hashing, encryption and signing as three ways to "secure" data. They prove three different things, and only one of them keeps a secret.

| Operation | Needs a Key? | Reversible? | What It Proves | Command |
| --- | --- | --- | --- | --- |
| Hashing | No | No | The data is unchanged since the hash was taken, but anyone can recompute it, including an attacker | `openssl dgst -sha256 <file>` |
| Encryption | Yes (one shared key, or a key pair) | Yes, with the key | Only holders of the key can read it; nothing about who sent it | `age -R <recipients> <file>` |
| Signing | Yes (a private key, checked with the matching public key) | No (the signature is not the message) | The message came from the private key's holder and has not changed since | `openssl pkeyutl -sign -inkey <key>` |

A hash with no key proves integrity only if the hash reaches you over a channel the attacker cannot touch; an attacker who can replace a file can replace the hash printed next to it. Signing proves origin and integrity together, which is why release artifacts and certificates are signed, not merely hashed.

A fourth operation sits between hashing and signing. A **MAC** (message authentication code) proves a message came from someone holding a shared secret key, with no public and private split. HMAC-SHA256 is the one you meet most, in webhook signatures, API request signing and session cookies.

Compute an HMAC over a file:

```console
$ openssl mac -digest SHA256 -macopt key:lab-key -in hello.txt HMAC
```

Never build a MAC by hashing a key and a message together (`sha256(key + message)`). SHA-256 and SHA-512 allow length extension: an attacker who knows only the digest and the message length can compute a valid digest for the message plus a suffix of their choosing, without the key. HMAC's two-pass construction prevents this. Use `openssl mac` or your language's `hmac` module.

Check a received tag with a constant-time comparison, never `==`. A comparison that returns at the first mismatched byte leaks, through its timing, how many bytes matched, and an attacker can recover a valid tag one byte at a time. Use `hmac.compare_digest` in Python, `hmac.Equal` or `subtle.ConstantTimeCompare` in Go, and `CRYPTO_memcmp` in C linked against OpenSSL.

## What Cryptography Does Not Promise

The gaps matter as much as the promises, because "it is encrypted" often ends a design review that should have continued.

* **Availability.** Cryptography detects tampering and rejects the data, which turns a tampering attempt into a denial of service. It never keeps a service up.
* **Endpoint security.** TLS protects data between two processes. A compromised process at either end sees plaintext by design.
* **Authorization.** Proving a request came from a key says nothing about whether the key's holder may make that request. [Certificates and Chains of Trust](#certificates-and-chains-of-trust) shows where this bites hardest.
* **Freshness.** A validly signed message replayed tomorrow still verifies. Protocols add nonces, counters and timestamps to stop replay; the primitive does not.
* **Confidentiality of metadata.** Encryption hides content, not the fact that a message was sent, its approximate size or its timing.

## Security Levels and Key Sizes

Algorithms are compared by their security level. A primitive offers *n* bits of security when the best known attack costs about 2^n operations. For a symmetric cipher the best attack is trying every key, so key size and security level match. For RSA and elliptic curves the best attacks are much better than trying every key, so their keys must be larger for the same level. NIST SP 800-57 Part 1 gives the equivalences:

| Security Level | Symmetric | RSA Modulus | Elliptic Curve |
| --- | --- | --- | --- |
| 112 bits (legacy floor) | 3TDEA (disallowed) | 2048-bit | 224 to 255-bit |
| 128 bits | AES-128 | 3072-bit | 256 to 383-bit (P-256, X25519, Ed25519) |
| 192 bits | AES-192 | 7680-bit | 384 to 511-bit (P-384) |
| 256 bits | AES-256 | 15360-bit | 512-bit or more (P-521) |

The table explains why elliptic curves replaced RSA for most new keys. A 256-bit curve key gives 128-bit security; RSA needs a 3072-bit modulus for the same level, and signing with RSA slows roughly eightfold each time the modulus doubles. Treat 128 bits as the floor for anything you design now.

Key size no longer settles the question for public-key algorithms. NIST IR 8547 (final, October 2026) deprecates RSA, ECDSA, EdDSA and elliptic curve Diffie-Hellman after 2030 and disallows them after 2035, at every key size, because a large quantum computer would break them all. [Post-Quantum in Plain Words](#post-quantum-in-plain-words) explains what to do about it.

## Hash a File

A **hash function** maps any input to a fixed-size digest; changing one bit of the input changes the digest beyond recognition. Hashing is the primitive you run most often, to check that a download or a backup arrived intact.

Each of these three tools prints the same SHA-256 digest, because the algorithm has exactly one correct output per input. On Linux, use GNU coreutils:

```console
$ sha256sum hello.txt
```

On macOS and the BSDs, use the Perl tool:

```console
$ shasum -a 256 hello.txt
```

Anywhere OpenSSL is installed:

```console
$ openssl dgst -sha256 hello.txt
```

`openssl dgst` covers every digest the build supports, including `-sha3-256` and `-blake2b512`.

Use SHA-256 by default. It has no practical attack, every tool and auditor accepts it, and its 128 bits of collision resistance (half the output size, because of the birthday bound) are far beyond any feasible attack. Never choose MD5 or SHA-1 for anything new: both have practical chosen-prefix collision attacks, which forged a rogue CA certificate (MD5, 2008) and PGP key certifications (SHA-1, 2020). NIST disallows SHA-1 in validated cryptographic modules after 2030.

Verify files against a published checksum list:

```console
$ sha256sum -c SHA256SUMS
```

The command exits nonzero on a mismatch, so scripts can gate on it. A checksum file is only as trustworthy as the channel it arrived over, which is why releases sign their checksum files; [Sign and Verify](#sign-and-verify) shows how.

### Hash Faster With BLAKE3

BLAKE3 is a newer hash function that runs several times faster than SHA-256 by using every core and vector instructions, which makes it popular in build systems and deduplicating backup tools. It is not a NIST standard, so OpenSSL does not ship it; install `b3sum` (1.8.9, released 2026-12-01) from the BLAKE3 project or your package manager, then hash a file:

```console
$ b3sum hello.txt
```

Stay with SHA-256 wherever a compliance regime or an outside verifier is involved.

## Symmetric Versus Asymmetric, and When Each Appears

Hashing needs no key; everything after this section does, and keys come in two shapes.

**Symmetric** cryptography uses one secret key for both directions: encrypt and decrypt, or tag and check. It is fast, and it moves your bytes: every TLS session, VPN tunnel and encrypted disk uses a symmetric cipher for the bulk data.

**Asymmetric** (public key) cryptography gives each party a key pair: a private key that never leaves its owner, and a public key anyone can have. You never encrypt bulk data directly with a public key, because public-key operations are far slower than a symmetric cipher and their outputs are large. Instead you use the public key to agree on or wrap a fresh symmetric key, then encrypt the data with that. This pattern is **hybrid encryption**, and TLS, SSH, age and PGP all work this way.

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

Choose AES-256-GCM or ChaCha20-Poly1305 for bulk encryption. Both are **AEAD** ciphers (authenticated encryption with associated data): they detect tampering as part of decryption. Never choose an unauthenticated mode such as CBC or CTR for new work. Choose X25519 for key exchange and Ed25519 for signatures unless something you must interoperate with (an older HSM, the public web PKI, a FIPS boundary) requires P-256 or RSA. Public CAs certify only RSA and ECDSA keys; the [TLS and Certificates Field Manual](/docs/tls_certificates/) covers that choice for server certificates.

## Key Exchange

Hybrid encryption needs both sides to hold the same symmetric key without ever sending it. **Key exchange** solves that: each side combines its own private key with the other side's public key, using elliptic curve Diffie-Hellman (ECDH, usually over X25519), and both arrive at the same secret, which an eavesdropper who saw both public keys cannot compute.

Plain Diffie-Hellman proves nothing about who is on the other end. It must be paired with authentication (a certificate signature, a known SSH host key, a WireGuard static key), or an attacker in the middle runs one exchange with each side and relays between them unseen.

Run an exchange yourself. Generate Alice's key:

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

Modern protocols make the exchange **ephemeral**: a fresh key pair per session, discarded after use, so a later theft of the long-term signing key cannot decrypt sessions recorded in the past. This property is **forward secrecy**. Every TLS 1.3 handshake that uses certificates includes an ephemeral exchange.

## Generate Keys

Generate every key with the tool that will use it, on the machine that will hold it. A key that travels is a key that can leak.

Generate an Ed25519 private key:

```console
$ openssl genpkey -algorithm ed25519 -out ed.key
```

Extract its public key, which you can share freely:

```console
$ openssl pkey -in ed.key -pubout -out ed.pub
```

Generate an RSA-3072 key only when something you interoperate with requires RSA:

```console
$ openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out rsa.key
```

Generate a random 32-byte symmetric key, the size for AES-256 or ChaCha20:

```console
$ openssl rand -hex 32
```

`openssl genpkey`, `ssh-keygen` and `age-keygen` write private key files readable by their owner only (mode `0600`). A tool that writes with your default file mode can leave the key readable for a moment; set a strict mask for the subshell that runs it:

```console
$ (umask 077; openssl genpkey -algorithm ed25519 -out umask.key)
```

Confirm the mode with `ls -l` rather than assuming it.

## Encrypt a File

With keys in hand, you can encrypt a file. The tool most people reach for first, `openssl enc`, has the sharpest edges: it does not support AEAD modes, and its manual page says it never will, because it streams output before it could check an authentication tag.

```console
$ openssl enc -aes-256-gcm -pbkdf2 -in secret.env -out secret.env.enc
enc: AEAD ciphers not supported
```

If you must use `openssl enc`, use CBC with `-pbkdf2` and a high iteration count, and understand that you get confidentiality with no integrity protection: a modified file decrypts to garbage or fails at random, and nothing tells you which. The `pass:` form puts the password in the process list, so use it in a lab only:

```console
$ openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in secret.env -out secret.env.enc -pass pass:lab-only
```

Decrypt it with the same cipher, `-pbkdf2` and `-iter` values:

```console
$ openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in secret.env.enc -pass pass:lab-only
```

Without `-pbkdf2` or `-iter`, `openssl enc` derives the key with a single round of SHA-256 (MD5 before OpenSSL 1.1.0) and prints `deprecated key derivation used`. With `-pbkdf2` and no `-iter`, it uses 10,000 iterations.

For anything that matters, use [age](https://age-encryption.org), a small file encryption tool with no configuration knobs. It encrypts each file under a random key with ChaCha20-Poly1305, so a modified file fails to decrypt instead of producing garbage. Since age 1.4.0, `age-keygen` generates post-quantum hybrid keys (ML-KEM-768 combined with X25519, recipients starting `age1pq1`) by default, and `age` warns when you encrypt to an older X25519 recipient. On age 1.3, pass `-pq` to `age-keygen` for the same key type.

Generate an identity (the private key file):

```console
$ age-keygen -o lab.agekey
```

Write its recipient (the public key) to a file; post-quantum recipients run to about 2,000 characters, so a file beats copying from the terminal:

```console
$ age-keygen -y lab.agekey > lab.agepub
```

Encrypt a file to that recipient:

```console
$ age -R lab.agepub -o secret.env.age secret.env
```

Decrypt it back:

```console
$ age -d -i lab.agekey secret.env.age
```

The [Secrets Field Manual](/docs/secrets/) covers age with SOPS for secrets kept in git.

## Sign and Verify

Encryption hides a file; signing proves who produced it. Ed25519 is the default choice for new signing work: fixed 64-byte signatures, a 32-byte public key, no parameters to pick wrong, and a nonce derived from the key and message rather than from a random number generator. ECDSA needs a fresh random nonce per signature, and a repeated or predictable one reveals the private key, which is how Sony's PlayStation 3 signing key was recovered in 2010.

Sign a file. Ed25519 signs the message itself rather than a digest, which `-rawin` states; OpenSSL 3.5 and later imply it for Ed25519, and earlier versions require it:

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

Verify again; the check fails with `Signature Verification Failure` and exit status 1:

```console
$ openssl pkeyutl -verify -pubin -inkey ed.pub -rawin -in hello.txt -sigfile hello.sig
```

Where you must use RSA, sign with RSA-PSS padding rather than the older PKCS#1 v1.5 padding. Extract the RSA public key first:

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

The pattern behind every signed release you download is a checksum file plus one signature. Build the checksum file:

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

Sign it:

```console
$ openssl pkeyutl -sign -inkey ed.key -rawin -in SHA256SUMS -out SHA256SUMS.sig
```

A verifier who holds only your public key checks the signature on `SHA256SUMS`, then checks the files against it with `sha256sum -c`. Container images and other artifacts use the same idea through Sigstore; see the [Cosign Field Manual](/docs/cosign/).

## Certificates and Chains of Trust

A signature proves a message came from a key, but not whose key it is. A **certificate** closes that gap: it binds a public key to a name (a hostname, a workload identity) with a signature from the issuer. A **chain of trust** is repeated signature checking: a leaf certificate is signed by an intermediate, the intermediate by a root, and a verifier that already trusts the root can walk the chain and accept a leaf it has never seen. Nobody signs the root; you choose to trust it directly, which is why root keys are generated once, kept offline and guarded more carefully than anything they sign.

Three checks are easy to blur and must stay distinct:

* **Chain validation.** Was this certificate issued through a path that leads to a root you trust?
* **Identity validation.** Does the name in the certificate match the party you meant to reach?
* **Authorization.** Now that you know who they are, what may they do?

A verified certificate answers the first two questions and nothing about the third. A mutual TLS deployment that treats "presented a certificate signed by our CA" as "may perform this operation" has merged identity with permission, the most common mutual TLS design mistake.

Print a certificate's fields to see the binding for yourself:

```console
$ openssl x509 -in cert.pem -noout -text
```

This manual stops at the concept. The [TLS and Certificates Field Manual](/docs/tls_certificates/) covers reading certificates, building chains, a small private CA, probing live servers and trust stores. The [mTLS and X.509 Field Manual](/docs/mtls_x509/) covers CA hierarchy design, client certificates, keeping authorization separate in practice and rotating a trust anchor without an outage. The [cert-manager Field Manual](/docs/cert_manager/) covers issuing and renewing certificates inside Kubernetes.

## Password Storage

Storing passwords looks like a hashing problem and is not one. SHA-256 is designed to be fast, and fast is exactly wrong here: human-chosen passwords carry little entropy, so an attacker with a stolen password database guesses passwords and hashes each guess. A single GPU computes billions of SHA-256 hashes per second, so a database of plain SHA-256 password hashes falls to a dictionary attack.

Never hash passwords with a general-purpose hash function, salted or not. Use a **password hashing function**, which is slow on purpose through a tunable work factor and, in the modern designs, uses a lot of memory per guess (memory hardness), which removes most of a GPU's advantage. The OWASP Password Storage Cheat Sheet sets these minimums:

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

In application code, use a library that produces the PHC string format (`$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`). It stores the parameters beside the hash, so you can raise them later and rehash each password at the user's next successful login.

Two mistakes break authentication outright. Feeding a raw binary SHA-256 digest into bcrypt fails because many bcrypt implementations stop at the first zero byte, which silently truncates the input. Storing passwords with reversible encryption "so support can read them" turns one key compromise into every credential in plaintext.

## Randomness

Every key, nonce and salt in this manual starts as random bytes, and if an attacker can predict them, nothing else here matters. The 2008 Debian OpenSSL bug cut the randomness of SSH and TLS keys generated over nearly two years to little more than the process ID; neither that bug nor the PlayStation 3 nonce failure was visible until someone exploited it.

**Use the operating system's generator.** On Linux, `/dev/random` and `/dev/urandom` draw from the same kernel generator, and since kernel 5.6 (2020) `/dev/random` blocks only until the generator is seeded once at boot. The remaining risk is very early boot, before that first seeding. The `getrandom()` system call, and your language's wrapper around it, waits for the seed and never blocks after it, so prefer it in code.

Never use a general-purpose random function (`rand()` in C, `Math.random()` in JavaScript, Python's `random` module, Go's `math/rand`) for a key, token or nonce. These are statistically uniform and predictable from a handful of outputs.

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

A **nonce** (a number used once per key) does not need to be secret, but it must never repeat under the same key. For AES-GCM, a repeated nonce leaks the authentication key and lets an attacker forge valid ciphertexts, not merely read plaintext. Let the protocol generate nonces (TLS, SSH, WireGuard and age all do). If you must generate them, use a counter persisted before each use, or random nonces from a space large enough that collisions stay negligible: XChaCha20's 192-bit nonce rather than a 96-bit one for high-volume random generation.

## Post-Quantum in Plain Words

A large enough quantum computer running Shor's algorithm would break RSA, Diffie-Hellman, ECDH, ECDSA and Ed25519 at any key size; bigger keys do not help. Nobody has built one, and nobody can say reliably when anyone will. The transition is happening anyway because of **harvest now, decrypt later**: an adversary can record encrypted traffic today and decrypt it once such a machine exists. Anything that must stay confidential for years is already exposed to that risk.

NIST published the first three post-quantum standards in August 2024:

* **ML-KEM** (FIPS 203) is a key encapsulation mechanism (KEM) that replaces Diffie-Hellman for agreeing on keys. ML-KEM-768 is the common parameter set.
* **ML-DSA** (FIPS 204) is the primary post-quantum signature scheme.
* **SLH-DSA** (FIPS 205) is a conservative hash-based signature scheme with large signatures (about 8 to 50 KB) and slow signing, suited to long-lived roots and firmware.

Signatures only need to resist forgery until they are checked, while key exchange protects data that can be recorded now and attacked later, so the industry moved key exchange first. The deployed answer is **hybrid key exchange**: run X25519 and ML-KEM-768 together and derive the session key from both, so an attacker must break both to read the traffic. RFC 10024 (August 2026) standardizes the TLS 1.3 group `X25519MLKEM768`. OpenSSL 3.5 and later offer it by default, as do current browsers and Go. OpenSSH made the equivalent `mlkem768x25519-sha256` its default key exchange in version 10.0.

Check what a real connection negotiates:

```console
$ openssl s_client -brief -connect example.org:443 -servername example.org </dev/null
```

The output includes a line like:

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

Encapsulate: the sender creates a shared secret and a ciphertext from the public key alone:

```console
$ openssl pkeyutl -encap -pubin -inkey mlkem.pub -out ct.bin -secret ss1.bin
```

Decapsulate: the receiver recovers the same secret from the ciphertext with the private key:

```console
$ openssl pkeyutl -decap -inkey mlkem.key -in ct.bin -secret ss2.bin
```

Compare them:

```console
$ cmp ss1.bin ss2.bin && echo "same shared secret"
same shared secret
```

Signatures and certificates lag behind. A private PKI can issue ML-DSA certificates with OpenSSL 3.5 or later, but as of late 2026 the CA/Browser Forum had not adopted a ballot allowing ML-DSA in publicly trusted TLS certificates, so the public web still runs on RSA and ECDSA chains.

What to do now:

1. Upgrade TLS libraries and OpenSSH to versions that negotiate the hybrid by default: OpenSSL 3.5 or later, OpenSSH 10.0 or later, Go 1.24 or later.
2. Treat any backup or archive encrypted to a long-lived classical public key as a harvest-now target. Re-encrypt it to post-quantum recipients, such as age 1.4 keys.
3. Inventory where RSA and elliptic curve keys sign things you must trust after 2030, the date after which NIST IR 8547 deprecates them.

## When It Breaks

### `openssl enc` Refuses GCM

Symptom: `enc: AEAD ciphers not supported`.

`openssl enc` has no AEAD support and never will. Use `age` for file encryption. If you are stuck with `openssl enc`, use `-aes-256-cbc -pbkdf2 -iter 600000` and accept that the result has no integrity protection.

### `openssl enc -d` Says `bad decrypt`

Symptom: decryption prints `bad decrypt` and exits with status 1, though you are sure of the password.

The likely causes, in order:

1. The `-iter` value differs from the one used to encrypt. With `-pbkdf2` and no `-iter`, OpenSSL uses 10,000 iterations, so a file encrypted with `-iter 600000` fails to decrypt without it.
2. One side used `-pbkdf2` and the other did not.
3. The file was encrypted by OpenSSL older than 1.1.0 without `-md`, which used MD5 for key derivation; add `-md md5` to decrypt it, then re-encrypt with current settings.
4. The password really is wrong. `openssl enc` cannot tell this apart from the causes above.

Retry with the exact options used to encrypt:

```console
$ openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in secret.env.enc -pass pass:lab-only
```

### Signature Verification Fails on an Unmodified File

Symptom: `Signature Verification Failure` or `Verification failure` on a file you are sure is correct.

Signer and verifier must agree on every option. Check, in order: that the public key matches the private key that signed (compare `openssl pkey -pubout` output from both); that an RSA signature uses the same digest and padding on both sides, since a PSS signature checked without the `-sigopt` flags fails exactly like a forged one; and that line endings or a trailing newline did not change in transit, which `sha256sum` on both machines reveals. Then verify with the options the signer used:

```console
$ openssl dgst -sha256 -sigopt rsa_padding_mode:pss -sigopt rsa_pss_saltlen:-1 -verify rsa.pub -signature hello.rsa.sig hello.txt
```

### Chain Verification Fails With `unable to get local issuer certificate`

Symptom: `openssl verify` or a client reports error 20.

The verifier cannot find the intermediate certificate, usually because the server sends only its leaf. The [TLS and Certificates Field Manual](/docs/tls_certificates/) walks through diagnosing and fixing the served chain.

### A Private Key File Is Readable by Others

Symptom: `ssh` refuses a key with `UNPROTECTED PRIVATE KEY FILE!`, or a scanner flags a key file.

```console
$ ls -l server.key
-rw-r--r--  1 operator  staff  1704 Dec  9 09:10 server.key
```

A group- or world-readable private key is a finding whether or not anyone has read it. Restrict it to the owner:

```console
$ chmod 600 server.key
```

If someone who should not have had access may have read the key, replace it: generate a new key and reissue whatever certificate or trust depends on it.

### A Password Hash Takes Too Long or Too Short

Symptom: login latency complaints after raising Argon2id parameters, or a review flags hashing as too fast.

Time the hash on your production hardware before choosing parameters:

```console
$ time openssl kdf -keylen 32 -kdfopt pass:correct-horse -kdfopt salt:saltsaltsaltsalt -kdfopt iter:2 -kdfopt memcost:19456 -kdfopt lanes:1 ARGON2ID
```

Tune memory first, then iterations; memory cost is what removes the GPU's advantage. Aim for a time your login path can absorb at peak concurrency, and never go below the OWASP minimums. Remember that memory cost multiplies by concurrent logins: 19 MiB times 200 simultaneous logins is almost 4 GiB.

### A Nonce Was Reused

Symptom: none, which is the danger. Nonce reuse under an AEAD raises no error; it silently breaks confidentiality and, for AES-GCM, integrity for every message under that key.

Look for it by design review rather than waiting for a symptom: any process that keeps its own nonce counter across a restart, a cloned VM or a container started from the same snapshot is a reuse risk. Derive a fresh key per instance, or persist and advance the counter before encrypting, never after.

### age Warns About a Legacy Recipient

Symptom: after upgrading to age 1.4, `age` warns on every encryption to an `age1...` recipient.

age 1.4 treats X25519-only keys as legacy because a future quantum computer could decrypt files encrypted to them. Generate a new identity with `age-keygen`, share the new `age1pq1...` recipient, and re-encrypt files that must stay confidential for years.

## Quick Reference

| Task | Command |
| --- | --- |
| Hash a file | `sha256sum <file>` or `openssl dgst -sha256 <file>` |
| Check files against a checksum list | `sha256sum -c SHA256SUMS` |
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
- [BLAKE3 releases](https://github.com/BLAKE3-team/BLAKE3/releases) (`b3sum` 1.8.9)
