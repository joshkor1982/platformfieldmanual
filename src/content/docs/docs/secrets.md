---
title: "Secrets Management Field Manual"
description: "Keep credentials out of git, images and logs: encrypt them in git, pull them from a store, or inject them at runtime, then rotate without an outage."
sidebar:
  label: "Secrets"
  order: 45
---

Download the [Secrets PDF](/field-manuals/secrets.pdf) for offline use, the [EPUB](/field-manuals/epub/secrets.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#secrets-management-field-manual).

## About This Manual

This manual covers storing and delivering credentials on a Kubernetes platform: finding where secrets leak, hardening Kubernetes Secrets, and running the tools that keep plaintext out of git and etcd. Those tools are Sealed Secrets, SOPS with age, External Secrets Operator, OpenBao and HashiCorp Vault (which share a command surface), the Secrets Store CSI Driver and Reloader. It assumes you know [Kubernetes](/docs/kubernetes/) objects and [Helm](/docs/helm/). Signing keys for container images are covered in the [Cosign Field Manual](/docs/cosign/), TLS certificate issuance in the [cert-manager Field Manual](/docs/cert_manager/), and replacing static credentials with workload identity in the [SPIRE Field Manual](/docs/spire/).

It was written against **External Secrets Operator v2.15.0** (released 2026-11-10, Helm chart 2.15.0), **Sealed Secrets v0.41.2** (2026-10-26, Helm chart 2.22.0), **SOPS v3.13.3** (2026-07-23), **age v1.4.0** (2026-12-01), **OpenBao v2.7.3** (2026-11-19, Helm chart 0.30.8), **Vault 2.2.2** (2026-11-12, Helm chart 0.35.0), **Secrets Store CSI Driver v1.6.2** (2026-11-05, Helm chart 1.6.2) and **Reloader v1.4.25** (2026-11-20, Helm chart 2.2.21). Every command, flag and configuration key was checked against each project's official documentation and repository on 2026-12-12, and the SOPS, age and OpenBao dev-mode commands were run locally. Every value shown as `<password>`, `<token>` or `<api-key>` is a placeholder. The `$` is the shell prompt; do not type it.

## What It Is

A secret is any value whose disclosure lets someone act as you: a database password, an API token, a private key, a connection string with the password inside it. Every running service needs some, and each one has to get from the person or system that creates it to the process that uses it without being copied anywhere an attacker can read.

Secrets management is the set of tools and habits that control that path. Four parties are involved: the people who create and rotate credentials; a **store** that holds them (a vault server, a cloud secrets manager, or encrypted files in git); a **delivery** mechanism that puts them in front of the workload (a Kubernetes Secret, a mounted file, an environment variable); and the **workload** that reads them. Most leaks happen in the gaps between these parties, in git history, image layers, logs and over-broad access.

For example, a payments service needs a database password. Without secrets management, someone pastes it into a values file, it lands in git, and every clone holds it forever. With it, the password lives in a store, a controller copies it into a Kubernetes Secret that only the payments namespace can read, and rotating it is a write to the store followed by a rolling restart.

The rest of this manual follows that path: where secrets leak today, how Kubernetes Secrets behave, the three delivery patterns and the tools for each, then rotation, audit and disconnected operation.

## Where Secrets Leak

Before choosing a tool, find the places your secrets already escape to. Four places swallow secrets quietly, and each has a check you can run today.

### Git History

A secret committed once lives in every clone, fork and CI cache forever. Removing it from the current tree changes nothing; rotating it is the only fix, and rewriting history is cleanup after the rotation. The [Git Field Manual](/docs/git/) covers history rewriting in depth.

Scan a repository's full history for anything that looks like a credential (`gitleaks dir <path>` scans a plain directory, and the pre-commit hook with id `gitleaks` blocks new ones):

```console
$ gitleaks git -v .
```

:::caution
Rewriting history changes every commit hash after the removed one. Every clone must re-clone, every open branch must be rebased, and the old history still exists on any fork or mirror you do not control. Rotate the secret first; the rewrite only reduces how many copies float around.
:::

Remove a file from all history after the secret it held has been rotated (`--replace-text <file>` rewrites a string instead):

```console
$ git filter-repo --invert-paths --path <path/to/file>
```

### Image Layers

Anything a Dockerfile `ARG`, `ENV` or `COPY` touches is in the image forever, including layers a later `RUN rm` appears to delete. Pulling the image is reading the secret.

Show what every layer recorded, including build arguments and environment values:

```console
$ docker history --no-trunc <image>
```

Pass a build-time secret without writing it into any layer. It is mounted at `/run/secrets/<id>` for that `RUN` only (or exposed as a variable with `env=<VAR>`), and supplied with `docker build --secret id=<id>,src=<path> .`; the [Docker Field Manual](/docs/docker/) covers BuildKit:

```dockerfile
RUN --mount=type=secret,id=npmrc \
    cp /run/secrets/npmrc /root/.npmrc && npm ci && rm /root/.npmrc
```

### Process Environment

An environment variable is readable by anyone who can read `/proc/<pid>/environ`: the same user, root, a debugger, a crash reporter and every child process. Kubernetes adds a second exposure: a Pod spec with a literal `value:` is readable by anyone with `get pods`, while a `secretKeyRef` shows only the Secret name.

Print the environment of a running process on Linux:

```console
$ tr '\0' '\n' < /proc/<pid>/environ
```

Prefer files mounted from a volume over environment variables where the application allows it: files can be updated in place, environment variables cannot.

### Logs and Release Metadata

Debug logging that prints configuration, access logs with tokens in query strings, and crash dumps all capture secrets. Helm keeps every value you ever passed in a release Secret named `sh.helm.release.v1.<release>.v<n>`, and anyone who can read it runs `helm get values <release> --all` to see them. Keep passwords out of values files by referencing a Secret the chart does not create, or by encrypting the values file with SOPS before it enters git.

## Kubernetes Secrets as They Are

Most delivery paths end in a Kubernetes Secret, so know its limits. A Secret is a namespaced object whose `data` field holds base64-encoded bytes. Base64 is an encoding, not encryption: anyone who can read the object can read the value.

Decode one key of a Secret:

```console
$ kubectl get secret <name> -n <namespace> -o jsonpath='{.data.password}' | base64 -d
```

Render a Secret manifest without applying it, from a file rather than a literal so the value stays out of shell history; this is the input for sealing or encryption:

```console
$ kubectl create secret generic <name> -n <namespace> --from-file=password=./password.txt --dry-run=client -o yaml
```

The typed Secrets tell consumers what shape to expect: `kubernetes.io/tls` (`tls.crt`, `tls.key`; `kubectl create secret tls`), `kubernetes.io/dockerconfigjson` (`.dockerconfigjson`; `kubectl create secret docker-registry`), `kubernetes.io/basic-auth` (`username`, `password`) and `kubernetes.io/ssh-auth` (`ssh-privatekey`). A Secret is limited to 1 MiB. Set `immutable: true` on Secrets that never change; the kubelet stops watching them and any edit to the data is rejected.

### Encryption at Rest

By default the API server writes Secrets to etcd in plain text, so an etcd snapshot or a control-plane disk image holds every Secret in the cluster. Managed services usually encrypt etcd for you; on a cluster you build, you turn it on. The [Kubernetes Security Field Manual](/docs/kubernetes_security/) places this among the other control-plane controls.

Pick the provider first. A `kms` provider with `apiVersion: v2` keeps the key in an external key service and is the strongest choice. Of the local providers, the Kubernetes documentation rates `secretbox` strong, recommends against `aescbc` (open to padding oracle attacks), and recommends against `aesgcm` unless you rotate keys automatically. The example below uses `secretbox`.

Generate a 32-byte key:

```console
$ head -c 32 /dev/urandom | base64
```

Write the encryption configuration on each control-plane node, for example at `/etc/kubernetes/enc/enc.yaml`:

```yaml
apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources:
      - secrets                                  # <1>
    providers:
      - secretbox:                               # <2>
          keys:
            - name: key1
              secret: <base64-key>
      - identity: {}                             # <3>
```

- `<1>` Add `configmaps` or custom resource names if they also carry sensitive data.
- `<2>` The first provider encrypts new writes. Replace this block with `kms` (`apiVersion: v2`) to hand the key to an external plugin over a Unix socket.
- `<3>` `identity` last lets the server still read anything written before encryption was on. `identity` first means nothing is encrypted.

Point the API server at the file by adding these flags to its command line, which on a kubeadm cluster is the static Pod manifest `/etc/kubernetes/manifests/kube-apiserver.yaml` (the file's directory must also be mounted into the Pod):

```text
--encryption-provider-config=/etc/kubernetes/enc/enc.yaml
--encryption-provider-config-automatic-reload=true
```

Re-encrypt every Secret already stored, after all API servers have the new configuration:

```console
$ kubectl get secrets --all-namespaces -o json | kubectl replace -f -
```

Verify directly in etcd; the stored value must start with `k8s:enc:secretbox:v1:key1:`:

```console
$ sudo etcdctl --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key get /registry/secrets/<namespace>/<name> | hexdump -C
```

Rotate the key in four steps: add the new key second in the list on every API server, move it first on every API server, run the `kubectl replace` pass, then remove the old key. The key file sits on the control-plane node, so encryption at rest protects snapshots and etcd access, not a compromised control plane. Treat every etcd snapshot like a root credential regardless; the [etcd Field Manual](/docs/etcd/) covers taking and restoring them.

### RBAC on Secrets

Anyone who can create a Pod in a namespace can mount any Secret in that namespace, so `create pods` is `get secrets` in disguise. Deployments, Jobs and CronJobs are the same door.

Check what a service account can do with Secrets (`--list` shows everything it may do):

```console
$ kubectl auth can-i get secrets -n <namespace> --as=system:serviceaccount:<namespace>:<service-account>
```

Grant `get` on named Secrets through a Role with `resourceNames`, not `list` or `watch` across the namespace. Controllers that manage Secrets (External Secrets Operator, cert-manager, Sealed Secrets) legitimately need broad access; treat their service accounts as privileged and audit them.

## The Three Patterns

With the Kubernetes baseline understood, choose how secrets reach it. Every secrets setup for Kubernetes is one of three shapes. Pick by where the plaintext may live and by what the application can read.

| Pattern | Tools | Plaintext Lives In |
| --- | --- | --- |
| Encrypt in git | Sealed Secrets, SOPS with age | etcd after the controller decrypts; git holds ciphertext |
| Pull from a store | External Secrets Operator | The store and etcd; ESO copies into a Kubernetes Secret |
| Inject at runtime | Secrets Store CSI Driver, Vault Agent Injector, `bao agent` | A memory-backed volume in the Pod; etcd only if you opt into syncing |

Encrypt in git when you have no central store, when the cluster is disconnected, or when a small team wants rotation to be a commit. Sealed Secrets ties ciphertext to one cluster's key; SOPS ties it to people's age keys and works outside Kubernetes too.

Pull from a store when several clusters or non-Kubernetes consumers share credentials, when the store rotates them, or when you need one audit trail. The result is still a Kubernetes Secret, so Ingress TLS, `imagePullSecrets` and environment variables all work.

Inject at runtime when the secret must never sit in etcd, when you can change the application to read files, and when you accept that Pod startup depends on the store being reachable. Most estates run two patterns: a store with ESO for the bulk, and encrypt-in-git for the bootstrap secrets the store itself needs.

## Sealed Secrets

Sealed Secrets is the simplest encrypt-in-git tool. A controller in the cluster holds a private key. You encrypt a Secret with the matching public key into a `SealedSecret` resource, commit it, and the controller decrypts it into a normal Secret. Only that cluster can decrypt.

## Deploy Sealed Secrets

The controller is a Kubernetes controller with nothing to seal against outside a cluster, so Docker Compose does not apply. Helm is the only path the project documents; it ships no plain manifests.

### On Kubernetes With Helm

The project publishes the official chart, [`sealed-secrets/sealed-secrets` on Artifact Hub](https://artifacthub.io/packages/helm/sealed-secrets/sealed-secrets). Add the chart repository; the project moved it from `bitnami-labs.github.io` to `bitnami.github.io` in 2026, so update any older bookmark:

```console
$ helm repo add sealed-secrets https://bitnami.github.io/sealed-secrets
```

Refresh the index:

```console
$ helm repo update
```

Install the controller, pinned to the chart version this manual checked, under the name `kubeseal` expects:

```console
$ helm install sealed-secrets sealed-secrets/sealed-secrets --version 2.22.0 -n kube-system --set-string fullnameOverride=sealed-secrets-controller
```

Confirm the controller is ready:

```console
$ kubectl -n kube-system get pods -l app.kubernetes.io/name=sealed-secrets
```

### On Kubernetes With Manifests

Skip plain manifests. The Helm chart is the only install path the project documents.

### With Docker Compose

Skip Compose. The controller only has something to do inside the cluster whose Secrets it seals and unseals; it has no meaning on its own.

Back up the sealing keys before the first production secret, as [Keys, Renewal, and Backup](#keys-renewal-and-backup) below describes; a lost key means every `SealedSecret` in git becomes unrecoverable.

Fetch the public certificate once and commit it; sealing then works offline. If the controller runs under another name or namespace, add `--controller-name` and `--controller-namespace`, or `kubeseal` fails to find it:

```console
$ kubeseal --fetch-cert > pub-cert.pem
```

Seal a Secret manifest into a `SealedSecret`:

```console
$ kubectl create secret generic <name> -n <namespace> --from-file=password=./password.txt --dry-run=client -o yaml | kubeseal --cert pub-cert.pem --format yaml > <name>-sealed.yaml
```

Apply it like any manifest; the controller creates the Secret. `kubeseal --validate < <file>` checks that the running controller can still decrypt a file. Add or update one key without re-sealing the rest:

```console
$ kubectl create secret generic <name> -n <namespace> --from-file=api-key=./api-key.txt --dry-run=client -o json | kubeseal --merge-into <name>-sealed.json
```

The default `strict` scope binds the ciphertext to the Secret's name and namespace; renaming either gives a decryption error. `--scope namespace-wide` allows renames within the namespace, and `--scope cluster-wide` allows any name anywhere. Annotate an existing Secret with `sealedsecrets.bitnami.com/managed: "true"` so the controller may overwrite it, or with `sealedsecrets.bitnami.com/patch: "true"` to add keys without deleting the others.

### Keys, Renewal, and Backup

The controller creates a new sealing key every 30 days (`--key-renew-period` on the controller; `0` disables) and keeps all old private keys, so old files keep working. Nothing is re-encrypted for you.

Re-encrypt a file with the newest key before retiring old ones; this updates the file, not the cluster object:

```console
$ kubeseal --re-encrypt < <name>-sealed.yaml > <name>-sealed.new.yaml
```

:::caution
Losing the sealing keys loses every `SealedSecret` in git. A cluster rebuild generates fresh keys that cannot decrypt the old files. Back the keys up before the first production secret, and again after every renewal.
:::

Back up every sealing key the controller holds:

```console
$ kubectl get secret -n kube-system -l sealedsecrets.bitnami.com/sealed-secrets-key -o yaml > sealed-secrets-keys.yaml
```

Restore after a rebuild with `kubectl apply -f sealed-secrets-keys.yaml`, then restart the controller so it loads them:

```console
$ kubectl delete pod -n kube-system -l app.kubernetes.io/name=sealed-secrets
```

Decrypt a sealed file offline from a key backup, for disaster recovery only:

```console
$ kubeseal --recovery-unseal --recovery-private-key sealed-secrets-keys.yaml < <name>-sealed.yaml
```

Key renewal is not secret rotation: an attacker who copied a `SealedSecret` and a leaked key still has the value. Rotate the credential itself.

## SOPS and age

SOPS is the other encrypt-in-git tool, and it works outside Kubernetes too. It encrypts the values of a YAML, JSON, ENV or INI file and leaves the keys readable, so the file still diffs and reviews in git. age supplies the keys: a public *recipient* that anyone may encrypt to, and a private *identity* that decrypts.

age v1.4.0 changed the default key type. `age-keygen` now generates post-quantum hybrid keys: the recipient starts `age1pq1` and runs to roughly 2,000 characters, and the identity starts `AGE-SECRET-KEY-PQ-1`. The age project warns that files encrypted only to the older X25519 keys (`age1...`, `AGE-SECRET-KEY-1...`) could become decryptable in the future, and asks users to generate post-quantum keys and re-encrypt. SOPS 3.13.3 reads both kinds. `age-keygen -pq=false` still produces a legacy key for tools that cannot parse the new one.

Generate an identity; the recipient prints to the terminal and is written into the file as a comment:

```console
$ age-keygen -o keys.txt
```

Print the recipient again later:

```console
$ age-keygen -y keys.txt
```

SOPS looks for identities in `$XDG_CONFIG_HOME/sops/age/keys.txt`, falling back to `~/.config/sops/age/keys.txt` on Linux and `~/Library/Application Support/sops/age/keys.txt` on macOS. Override with `SOPS_AGE_KEY_FILE` (a path) or `SOPS_AGE_KEY` (the identity itself).

Tell SOPS which recipients to use for which files with a `.sops.yaml` at the repository root:

```yaml
creation_rules:
  - path_regex: clusters/prod/.*\.yaml$          # <1>
    encrypted_regex: ^(data|stringData)$         # <2>
    age: >-
      age1pq1<recipient-a>,
      age1pq1<recipient-b>                       # <3>
  - path_regex: .*\.yaml$
    encrypted_regex: ^(data|stringData)$
    age: age1pq1<recipient-a>
```

- `<1>` Rules are tried in order and the first match wins. The path is relative to the `.sops.yaml`. A rule without `path_regex` matches everything.
- `<2>` Encrypt only the values under `data` and `stringData`, so `kind`, `metadata` and the name stay readable to tools and reviewers.
- `<3>` Several recipients: any one identity decrypts. Include a cluster recipient and at least two people.

Encrypt a Secret manifest in place (`--age <recipient>` overrides the configuration file):

```console
$ sops encrypt -i clusters/prod/db-credentials.yaml
```

Edit in your `$EDITOR`; SOPS decrypts, waits and re-encrypts on save:

```console
$ sops edit clusters/prod/db-credentials.yaml
```

Print one decrypted value:

```console
$ sops decrypt --extract '["stringData"]["password"]' clusters/prod/db-credentials.yaml
```

Change one value without an editor (the new value is JSON, so a string carries its own quotes):

```console
$ sops set clusters/prod/db-credentials.yaml '["stringData"]["password"]' '"<new-password>"'
```

`sops decrypt <file>` prints the whole plaintext, and `sops exec-env <file> '<command>'` runs a program with the decrypted keys as environment variables and no plaintext on disk.

### Recipient Changes and Rotation

Each file carries its own data key, encrypted once per recipient in its `sops:` block. Adding or removing a person, or moving everyone to post-quantum keys, means updating that block in every file.

After editing `.sops.yaml`, sync a file's recipients to it (add `-y` to skip the prompt):

```console
$ sops updatekeys clusters/prod/db-credentials.yaml
```

Generate a new data key and re-encrypt all values, after a recipient was removed:

```console
$ sops rotate -i clusters/prod/db-credentials.yaml
```

When an identity is compromised, do it in this order: remove the recipient from `.sops.yaml`, run `updatekeys`, run `rotate -i`, commit, then rotate the real credentials inside the file. Rotating the real values first lets the old identity read the new values. To require several identities at once, split recipients into `key_groups` in the creation rule and set `shamir_threshold`.

### Flux

Flux's kustomize-controller decrypts SOPS files itself, given an age identity in a Secret in `flux-system`; kustomize-controller v1.10.2 embeds SOPS 3.13.3, so post-quantum identities work. The [Flux Field Manual](/docs/flux/) covers Kustomizations. Create a cluster identity with `age-keygen -o age.agekey`, add its recipient to `.sops.yaml`, and store the identity where Flux reads it:

```console
$ cat age.agekey | kubectl create secret generic sops-age --namespace=flux-system --from-file=age.agekey=/dev/stdin
```

Point the Kustomization at the Secret (the CLI equivalent is `flux create kustomization ... --decryption-provider=sops --decryption-secret=sops-age`):

```yaml
apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata:
  name: apps
  namespace: flux-system
spec:
  interval: 10m
  path: ./clusters/prod
  prune: true
  sourceRef:
    kind: GitRepository
    name: flux-system
  decryption:
    provider: sops                               # <1>
    secretRef:
      name: sops-age                             # <2>
```

- `<1>` The only provider is `sops`.
- `<2>` The Secret in the same namespace that holds `age.agekey`.

Keep `age.agekey` off your laptop once it is in the cluster, or encrypt it with SOPS under the people's recipients and store it with the bootstrap material.

### Argo CD

Argo CD has no built-in SOPS support. Its documentation recommends tools that populate secrets on the destination cluster (Sealed Secrets, External Secrets Operator, the CSI driver) over tools that decrypt during manifest generation, because generated manifests sit in plain text in the repo server's Redis cache. If you need SOPS in [Argo CD](/docs/argocd/) anyway, KSOPS is the kustomize generator plugin for it: set `kustomize.buildOptions: "--enable-alpha-plugins --enable-exec"` in the `argocd-cm` ConfigMap, give the repo server the `ksops` binary and an age identity named through `SOPS_AGE_KEY_FILE`, and declare a `kind: ksops` generator (`apiVersion: viaduct.ai/v1`) listing the encrypted files.

Build locally the same way Argo CD does:

```console
$ kustomize build --enable-alpha-plugins --enable-exec .
```

## External Secrets Operator

When credentials already live in a store, External Secrets Operator (ESO) is the pull-from-a-store tool. It reads from a store you run (OpenBao, Vault, a cloud secrets manager, another Kubernetes namespace) and writes Kubernetes Secrets. You describe the mapping in an `ExternalSecret`, and ESO keeps the Secret in sync.

## Deploy External Secrets Operator

ESO is a Kubernetes controller: the `SecretStore`, `ClusterSecretStore`, and `ExternalSecret` custom resources it reconciles only exist inside a cluster, so Docker Compose does not apply.

### On Kubernetes With Helm

The project publishes the official chart, [`external-secrets/external-secrets` on Artifact Hub](https://artifacthub.io/packages/helm/external-secrets-operator/external-secrets). Add the chart repository:

```console
$ helm repo add external-secrets https://charts.external-secrets.io
```

Refresh the index:

```console
$ helm repo update
```

Save the one setting most readers change as `values.yaml`; the chart manages the CRDs by default:

```yaml
installCRDs: true   # false if you manage the CRDs yourself, outside Helm
```

Install, pinned to the chart version this manual checked:

```console
$ helm install external-secrets external-secrets/external-secrets --version 2.15.0 -n external-secrets --create-namespace -f values.yaml
```

Confirm the controller is ready:

```console
$ kubectl -n external-secrets get pods
```

### On Kubernetes With Manifests

Skip plain manifests. The Helm chart is the path the project documents and tests; a hand-written Deployment would still need the same CRDs the chart installs.

### With Docker Compose

Skip Compose. ESO reconciles Kubernetes custom resources against the API server, so it has no meaning outside a Kubernetes cluster.

Before you point it at anything, set up the stores below and keep `refreshInterval` short enough that a rotated credential reaches workloads inside your recovery time objective.

### Stores

A `SecretStore` is namespaced and usable only by `ExternalSecret` objects in its namespace. A `ClusterSecretStore` is cluster-scoped and usable from any namespace its `conditions` allow. Both carry one `provider` block.

Define a cluster-wide store backed by OpenBao or Vault KV version 2 with Kubernetes authentication:

```yaml
apiVersion: external-secrets.io/v1
kind: ClusterSecretStore
metadata:
  name: bao
spec:
  conditions:
    - namespaceSelector:
        matchLabels:
          secrets.example.test/bao: "true"       # <1>
  provider:
    vault:                                       # <2>
      server: "https://bao.example.test:8200"
      path: "secret"                             # <3>
      version: "v2"
      caProvider:
        type: ConfigMap
        namespace: external-secrets
        name: bao-ca
        key: ca.crt
      auth:
        kubernetes:
          mountPath: "kubernetes"                # <4>
          role: "eso"
          serviceAccountRef:
            name: external-secrets
            namespace: external-secrets
            audiences:
              - vault                            # <5>
```

- `<1>` Only namespaces with this label may reference the store. `namespaces` and `namespaceRegexes` are the other condition types; one match suffices.
- `<2>` OpenBao speaks the Vault API, so ESO's OpenBao page points at the `vault` provider.
- `<3>` The KV mount name, not `secret/data`. ESO adds the `data/` segment for version 2.
- `<4>` The auth method's mount path in the store, and a role bound to this service account.
- `<5>` The token audience. Set the same value as `audience` on the role; Vault logs a warning for Kubernetes auth roles without an audience, and checking it stops a token minted for another service from logging in.

Check that ESO validated the store; a healthy one shows `Reason: Valid` and `store validated`:

```console
$ kubectl describe clustersecretstore bao
```

For the hub-and-spoke or offline case where no external store exists, the `kubernetes` provider reads Secrets from another namespace. Set `provider.kubernetes.remoteNamespace` to the source namespace, `server.caProvider` to the `kube-root-ca.crt` ConfigMap (omit `server.url` for the local cluster), and `auth.serviceAccount.name` to a service account that holds a Role in the source namespace with `get`, `list` and `watch` on `secrets`, plus `create` on `selfsubjectrulesreviews` in `authorization.k8s.io`, which ESO uses to validate the store.

### ExternalSecret

Map store entries to a Kubernetes Secret:

```yaml
apiVersion: external-secrets.io/v1
kind: ExternalSecret
metadata:
  name: db-credentials
  namespace: payments
spec:
  refreshInterval: 1h                            # <1>
  refreshPolicy: Periodic                        # <2>
  secretStoreRef:
    kind: ClusterSecretStore
    name: bao
  target:
    name: db-credentials
    creationPolicy: Owner                        # <3>
    deletionPolicy: Retain                       # <4>
  data:
    - secretKey: password                        # <5>
      remoteRef:
        key: payments/db
        property: password
  dataFrom:
    - extract:
        key: payments/db                         # <6>
```

- `<1>` How often ESO re-reads the store. The default is `1h`; `0` fetches once.
- `<2>` `Periodic` (default), `CreatedOnce` (never update), or `OnChange` (update only when this object changes).
- `<3>` `Owner` deletes the Secret with the ExternalSecret; `Orphan` leaves it; `Merge` writes keys into a Secret something else created; `CreateOrMerge` creates it if missing, merges otherwise, and leaves it behind on deletion.
- `<4>` When the store entry disappears: `Retain` keeps the Secret and reports an error, `Delete` removes it, `Merge` removes only the missing keys.
- `<5>` The key in the Kubernetes Secret, filled from one `property` of the entry at `key`, a path under the store's mount.
- `<6>` `extract` copies every field of the entry as a Secret key; `find` selects entries by name pattern or tags.

Check the result; a synced object shows `Reason: SecretSynced` and `Secret was synced`:

```console
$ kubectl describe externalsecret db-credentials -n payments
```

Force a refresh ahead of the interval:

```console
$ kubectl annotate es db-credentials -n payments force-sync=$(date +%s) --overwrite
```

A `target.template` renders the Secret from the fetched values, which is how you build a connection string or a typed Secret: set `engineVersion: v2`, a `type` such as `kubernetes.io/tls`, and `data` entries written as Go templates, for example `DATABASE_URL: "postgres://{{ .username }}:{{ .password }}@db.example.test:5432/payments"`. `templateFrom` pulls the template body from a ConfigMap or Secret.

Before uninstalling, list what ESO still owns with `kubectl get SecretStores,ClusterSecretStores,ExternalSecrets -A`. Secrets created with `creationPolicy: Owner` disappear with their ExternalSecret, so switch to `Orphan` first if the workloads must keep running.

## OpenBao and Vault

ESO and the CSI driver need a store behind them, and OpenBao or Vault is the usual self-hosted one. OpenBao is the open source fork of HashiCorp Vault; the commands below are identical with `vault` in place of `bao` and `VAULT_ADDR` in place of `BAO_ADDR`. Both are a server that holds secrets encrypted under a root key, which is itself protected by a *seal*. The same server's transit engine can also hold signing keys that never leave it, which is how the [Cosign Field Manual](/docs/cosign/) signs with `hashivault://` and `openbao://` keys.

### Dev Versus Production

Dev mode (`bao server -dev -dev-root-token-id="root"`) runs in memory, starts unsealed and listens on plain HTTP with a known root token. It exists for trying commands and nothing else. Production runs `bao server -config=/etc/openbao/config.hcl` with integrated Raft storage and TLS:

```hcl
api_addr     = "https://bao-1.example.test:8200"   # <1>
cluster_addr = "https://bao-1.example.test:8201"   # <2>

listener "tcp" {
  address       = "0.0.0.0:8200"
  tls_cert_file = "/etc/openbao/tls/tls.crt"
  tls_key_file  = "/etc/openbao/tls/tls.key"
}

storage "raft" {
  path    = "/var/lib/openbao"                     # <3>
  node_id = "bao-1"
  retry_join {
    leader_api_addr = "https://bao-2.example.test:8200"
  }
}
```

- `<1>` The address clients and other nodes use to reach this node's API.
- `<2>` The address for Raft and request forwarding between nodes.
- `<3>` The data directory. Snapshots, not file copies, are the backup.

## Deploy OpenBao or Vault

OpenBao and Vault run anywhere, not only on Kubernetes, so pick the method that matches where the rest of your stores and workloads run.

### On Kubernetes With Helm

Choose Helm to run the server as the cluster's own StatefulSet, with Raft storage on a PersistentVolume. The project publishes the official chart, [`openbao/openbao` on Artifact Hub](https://artifacthub.io/packages/helm/openbao/openbao) (`hashicorp/vault` is the equivalent for Vault). Add the chart repository:

```console
$ helm repo add openbao https://openbao.github.io/openbao-helm
```

Refresh the index:

```console
$ helm repo update
```

Save the settings you are likely to change as `values.yaml`; `server.ha.raft.enabled` runs integrated Raft storage instead of a single in-cluster instance:

```yaml
server:
  ha:
    enabled: true
    raft:
      enabled: true
      setNodeId: true
  dataStorage:
    enabled: true
    size: 10Gi
injector:
  enabled: true     # the Agent Injector mutating webhook; see Agent Injection below
csi:
  enabled: true      # the Secrets Store CSI Driver provider; see Secrets Store CSI Driver
```

Install, pinned to the chart version this manual checked:

```console
$ helm install bao openbao/openbao --version 0.30.8 -n openbao --create-namespace -f values.yaml
```

Confirm the pods exist; every replica stays `0/1` ready until you initialize and unseal it below:

```console
$ kubectl -n openbao get pods
```

Initialize and unseal each pod from inside the cluster, exactly as [Initialize and Unseal](#initialize-and-unseal) describes, by running `bao` through `kubectl exec` instead of a local shell.

### On Kubernetes With Manifests

Skip plain manifests. The Helm chart manages the StatefulSet, the Raft peer list, and the injector and CSI provider webhooks together; a hand-written StatefulSet would still need the same webhook wiring.

### With Docker Compose

Choose Compose for a single dev or lab instance outside Kubernetes; a production cluster still needs Raft and TLS as [Dev Versus Production](#dev-versus-production) describes, which Compose does not provide with more than one replica. Save this as `compose.yaml`:

```yaml
services:
  openbao:
    image: openbao/openbao:2.7.3
    cap_add:
      - IPC_LOCK
    command: ["server", "-dev", "-dev-listen-address=0.0.0.0:8200"]
    environment:
      BAO_DEV_ROOT_TOKEN_ID: ${BAO_DEV_ROOT_TOKEN_ID}
    ports:
      - "8200:8200"
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:8200/v1/sys/health?standbyok=true"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped
```

Generate a root token and keep it in `.env`, which Compose substitutes and never writes into `compose.yaml`:

```console
$ echo "BAO_DEV_ROOT_TOKEN_ID=$(openssl rand -hex 16)" > .env
```

Start it:

```console
$ docker compose up -d
```

Confirm it answers, unsealed, as dev mode always is:

```console
$ curl -s http://127.0.0.1:8200/v1/sys/health
```

Dev mode runs in memory and starts unsealed with a known root token: anything written is gone on restart, and it must never be reachable from outside your workstation. Replace it with Raft storage and a real seal, as [Dev Versus Production](#dev-versus-production) and [Initialize and Unseal](#initialize-and-unseal) describe, before anything but a lab depends on it; see the [cert-manager manual](/docs/cert_manager/) for issuing the TLS certificate a production listener needs.

### Initialize and Unseal

Initialization happens once per cluster and prints the unseal key shares and the initial root token. Nothing will ever print them again.

Initialize with five shares, any three of which unseal:

```console
$ bao operator init -key-shares=5 -key-threshold=3
```

Give each share to a different person or place; do not store them beside the data. Unseal after every restart by entering shares until the threshold is met:

```console
$ bao operator unseal
```

Check the state; unsealed shows `Sealed: false` with the share count and threshold:

```console
$ bao status
```

Auto unseal replaces the manual step with a `seal` stanza: `transit` uses another OpenBao or Vault cluster's transit engine (`address`, `token`, `key_name`, `mount_path`); `static` (OpenBao only) reads a 32-byte key from a file or environment variable; cloud KMS and PKCS#11 seals cover hardware and cloud key services. With auto unseal, `init` prints *recovery keys* instead of unseal keys. Recovery keys authorize rekeying and root token generation; they cannot unseal a cluster whose seal backend is gone.

Replace shares held by people who left with `bao operator rekey -init -key-shares=5 -key-threshold=3` (`-target=recovery` does the same for recovery keys). Recover a lost root token with `bao operator generate-root -init`, which needs the threshold of unseal or recovery keys.

### KV Version 2

KV version 2 keeps versions of every entry, so a bad write is a rollback rather than an outage.

Enable it at the conventional mount:

```console
$ bao secrets enable -path=secret kv-v2
```

Write an entry; every `put` creates a new version and replaces all fields (`bao kv patch` changes one field):

```console
$ bao kv put -mount=secret payments/db username=<user> password=<password>
```

Read it (`-field=password` prints one field, `-version=1` an older version):

```console
$ bao kv get -mount=secret payments/db
```

`bao kv rollback -version=<n>` writes an old version as the new latest, `bao kv delete` soft-deletes the latest version, `bao kv undelete -versions=<n>` brings it back, `bao kv destroy -versions=<n>` removes a version permanently, `bao kv metadata get` shows the history, and `bao kv metadata put -max-versions <n>` caps it. All take `-mount=secret` and the path.

### Policies

Policies deny by default and grant capabilities on paths. For KV version 2 the data path carries a `data/` segment the CLI hides. Load a policy file with `bao policy write <name> <file.hcl>` and print it back with `bao policy read <name>`.

A read-only policy for one application:

```hcl
path "secret/data/payments/*" {
  capabilities = ["read"]                        # <1>
}
path "secret/metadata/payments/*" {
  capabilities = ["list"]                        # <2>
}
```

- `<1>` `read` on `secret/data/...` lets `bao kv get` work.
- `<2>` `list` on `secret/metadata/...` lets `bao kv list` work.

### Kubernetes Authentication

Pods log in with their service account token; the server verifies it through the Kubernetes TokenReview API and issues a token carrying the role's policies.

Enable the method at its default path:

```console
$ bao auth enable kubernetes
```

Tell it how to reach the cluster. The reviewer JWT belongs to a service account with the `system:auth-delegator` ClusterRole:

```console
$ bao write auth/kubernetes/config kubernetes_host=https://<kube-api>:443 kubernetes_ca_cert=@ca.crt token_reviewer_jwt=@reviewer.jwt
```

Create a role that binds a service account in a namespace to a policy, with an explicit audience:

```console
$ bao write auth/kubernetes/role/payments bound_service_account_names=payments bound_service_account_namespaces=payments policies=payments-read audience=vault ttl=1h
```

Test a login by hand from inside a Pod with `bao write auth/kubernetes/login role=payments jwt=@/var/run/secrets/kubernetes.io/serviceaccount/token`.

### Agent Injection

For the inject-at-runtime pattern without the CSI driver, `bao agent -config=<file>` runs as a sidecar: an `auto_auth` block with `method "kubernetes"` logs in with the Pod's service account, a `sink "file"` stores the token, and `template` blocks render secrets to a shared volume. Vault ships a mutating webhook, the Vault Agent Injector, that adds the sidecar from Pod annotations: `vault.hashicorp.com/agent-inject: "true"`, `vault.hashicorp.com/role: "<role>"`, and one `vault.hashicorp.com/agent-inject-secret-<name>: "<path>"` per secret, rendered under `/vault/secrets/<name>`. The OpenBao Helm chart (`https://openbao.github.io/openbao-helm`) carries the same `injector` and `csi` values as the Vault chart.

### Audit and Backup

Audit devices log every request and response with sensitive values replaced by salted HMACs. If the only audit device cannot write, the server stops answering requests rather than run unaudited, so give it two devices or watch the disk.

Enable a file audit device:

```console
$ bao audit enable file file_path=/var/log/openbao_audit.log
```

Take a Raft snapshot; this is the backup, and its contents stay encrypted under the cluster's root key:

```console
$ bao operator raft snapshot save bao-$(date +%F).snap
```

Restore it on the active node of a cluster initialized with the same unseal or recovery keys:

```console
$ bao operator raft snapshot restore bao-<date>.snap
```

Back up four things and keep them apart: the snapshots, the unseal or recovery key shares, the server configuration with its TLS material, and the transit or static seal key if you use one. A snapshot without the keys of the cluster that made it is unreadable. The [Backup and Recovery Field Manual](/docs/backup_recovery/) covers scheduling and rehearsing restores.

## Secrets Store CSI Driver

The CSI driver is the inject-at-runtime tool. It mounts secrets from an external store into a Pod as files on a memory-backed volume, so the values never enter etcd unless you ask. A provider plugin per store (Vault, Azure, GCP, AWS and others) does the fetching; OpenBao is served by the Vault provider.

## Deploy Secrets Store CSI Driver

The driver is a Kubernetes CSI (Container Storage Interface) driver, so it runs only on Kubernetes; Docker Compose does not apply, and the project ships no plain manifests to apply by hand.

### On Kubernetes With Helm

The project publishes the official chart, [`secrets-store-csi-driver/secrets-store-csi-driver` on Artifact Hub](https://artifacthub.io/packages/helm/secrets-store-csi-driver/secrets-store-csi-driver). Add the chart repository:

```console
$ helm repo add secrets-store-csi-driver https://kubernetes-sigs.github.io/secrets-store-csi-driver/charts
```

Refresh the index:

```console
$ helm repo update
```

Install, pinned to the chart version this manual checked, with rotation and Secret syncing turned on (both are off by default):

```console
$ helm install csi-secrets-store secrets-store-csi-driver/secrets-store-csi-driver --version 1.6.2 --namespace kube-system --set syncSecret.enabled=true --set enableSecretRotation=true --set rotationPollInterval=2m
```

Confirm the driver's DaemonSet is ready on every node:

```console
$ kubectl -n kube-system get pods -l app=secrets-store-csi-driver
```

Install the Vault provider from the Vault chart, pinned the same way (the OpenBao chart exposes the same `csi.enabled` value):

```console
$ helm install vault hashicorp/vault --version 0.35.0 --set "csi.enabled=true"
```

### On Kubernetes With Manifests

Skip plain manifests. The Helm chart is the only install path the project documents.

### With Docker Compose

Skip Compose. The driver is a CSI plugin registered with the kubelet; it has no meaning outside a Kubernetes node.

Rotation and Secret syncing are both off by default, as shown above; turn them on deliberately and confirm `rotationPollInterval` fits the store's own credential lifetime before you rely on it.

Describe what to mount in a `SecretProviderClass`:

```yaml
apiVersion: secrets-store.csi.x-k8s.io/v1
kind: SecretProviderClass
metadata:
  name: payments-db
  namespace: payments
spec:
  provider: vault
  parameters:
    vaultAddress: "https://bao.example.test:8200"
    roleName: "payments"                         # <1>
    objects: |
      - objectName: "db-password"                # <2>
        secretPath: "secret/data/payments/db"    # <3>
        secretKey: "password"
  secretObjects:                                 # <4>
    - secretName: db-credentials
      type: Opaque
      data:
        - objectName: db-password
          key: password
```

- `<1>` The Kubernetes auth role the provider logs in with, using the Pod's service account.
- `<2>` The file name under the mount path.
- `<3>` The API path, with the `data/` segment KV version 2 requires. Append `?version=<n>` to pin a version. Omit `secretKey` to write the whole response as JSON.
- `<4>` Optional: also create a Kubernetes Secret from the mounted files, for environment variables or Ingress TLS.

In the Pod, add a volume with `csi.driver: secrets-store.csi.k8s.io`, `csi.readOnly: true` and `csi.volumeAttributes.secretProviderClass: payments-db`, mount it read-only at `/mnt/secrets-store`, and run the Pod under the service account the role binds. Verify the files arrived:

```console
$ kubectl exec <pod> -n payments -- ls /mnt/secrets-store/
```

With rotation enabled the driver re-fetches no more often than `rotationPollInterval` and rewrites the files and any synced Secret. It never restarts the Pod. The synced Secret exists only while a Pod mounts the volume and is deleted with the last such Pod, so it cannot bootstrap anything that starts before the application. When a Pod sticks in `ContainerCreating`, the mount failed: `kubectl describe pod` shows the provider error, and the driver's own log is the `secrets-store` container of its DaemonSet pods in `kube-system`.

## Rotation and Restarts

Whichever pattern you chose, rotation is a procedure, not a command. The shape is the same for every credential: create the new one while the old still works, publish it through your pattern, roll the consumers, verify, then revoke the old one. Revoking first is how rotations become outages.

### Database Credentials

Create a second password or a second user on the database, so both work during the roll. Write the new value where your pattern reads it: `bao kv put` or `bao kv patch` for ESO, `sops set` plus a commit for SOPS, a re-sealed file for Sealed Secrets. Wait for the Kubernetes Secret to change, roll the consumers, check the application logs for authentication errors, then drop the old password or user. The [Databases Field Manual](/docs/databases/) covers creating the second user.

### Registry Tokens

An `imagePullSecret` is read at image pull time, so running Pods are unaffected and new Pods use whatever the Secret holds when they are scheduled. Generate the new credential on the registry, then render the Secret:

```console
$ kubectl create secret docker-registry regcred -n payments --docker-server=registry.example.test --docker-username=<user> --docker-password=<new-token> --docker-email=<email> --dry-run=client -o yaml
```

Pipe that through `kubeseal` or `sops encrypt`, commit, and revoke the old token once a fresh Pod has pulled with the new one.

### TLS Keys

Let cert-manager renew certificates; it rewrites the Secret before expiry, and the [cert-manager Field Manual](/docs/cert_manager/) covers making each consumer pick up the renewal. For a hand-managed pair, write a new `kubernetes.io/tls` Secret with the same name, restart or reload the consumer, then confirm the server presents the new certificate:

```console
$ openssl s_client -connect app.example.test:443 -servername app.example.test </dev/null 2>/dev/null | openssl x509 -noout -dates
```

### The Restart Problem

A new value in a Secret does not reach a running process by itself. A Secret used as an environment variable is read once, at container start, and never again. A Secret mounted as a volume is updated in place after the kubelet notices, which takes up to the kubelet sync period plus its cache delay; a `subPath` mount is never updated. CSI-mounted files update only if rotation is enabled. Nothing restarts the Pod for you.

Restart a workload by hand after a Secret change:

```console
$ kubectl rollout restart deployment/<name> -n <namespace>
```

Add the `stakater` chart repository (`https://stakater.github.io/stakater-charts`), then install Reloader to do it automatically, pinned to the chart version this manual checked:

```console
$ helm install reloader stakater/reloader --version 2.2.21
```

Annotate the workload, not the Secret: `reloader.stakater.com/auto: "true"` restarts it when any Secret or ConfigMap it references changes, and `secret.reloader.stakater.com/reload: "<name>"` limits that to named Secrets. For CSI-mounted secrets, start Reloader with `--enable-csi-integration=true` and use `secretproviderclass.reloader.stakater.com/auto: "true"`; this also needs rotation enabled in the CSI driver. Reloader handles Deployments, StatefulSets, DaemonSets and Argo Rollouts, among others.

In a Helm chart, hash the Secret into a Pod template annotation so a changed value triggers a normal rollout:

```yaml
  template:
    metadata:
      annotations:
        checksum/secret: {{ include (print $.Template.BasePath "/secret.yaml") . | sha256sum }}
```

The checksum works only when Helm renders the Secret; a Secret written by ESO or Sealed Secrets changes outside Helm, which is what Reloader is for.

## Audit

You cannot answer "who read this secret" after the fact unless something wrote it down at the time. Each layer keeps its own record.

The API server audit log records every request. Log Secrets at `Metadata` level only: a rule with `level: Metadata` for `resources: ["secrets"]` in group `""` records who, which verb, which Secret and when. `Request` and `RequestResponse` would copy the Secret value into the log.

Enable it with these API server flags, set the same way as the encryption flags above:

```text
--audit-policy-file=/etc/kubernetes/audit-policy.yaml
--audit-log-path=/var/log/kubernetes/audit/audit.log
--audit-log-maxage=30
--audit-log-maxbackup=10
--audit-log-maxsize=100
```

Pull every read of one Secret out of the log:

```console
$ sudo jq -c 'select(.objectRef.resource=="secrets" and .objectRef.name=="db-credentials") | {t: .requestReceivedTimestamp, user: .user.username, verb: .verb}' /var/log/kubernetes/audit/audit.log
```

A Pod that mounts a Secret appears as the node's kubelet (`system:node:<node>`), not as the application; ESO appears as its own service account. Combine the audit log with RBAC to know who could have read a Secret, and with the store's audit log to know who did. An OpenBao audit entry carries the token's policies and the Kubernetes service account that logged in, so a read of `secret/data/payments/db` traces to a Pod identity, and the `sys/audit-hash` endpoint hashes a known value so you can search for it.

For encrypt-in-git patterns, git itself is the audit trail of who changed the ciphertext, and the `sops:` block records `lastmodified`. Who decrypted is not recorded anywhere: anyone holding a recipient identity can decrypt a SOPS file silently. That is the pattern's cost, and the reason to keep the recipient list short.

## Air-Gapped Operation

Nothing in this manual needs the internet at run time, but each tool has a part that assumes it.

Sealed Secrets is fully offline: fetch the certificate once with `--fetch-cert`, carry `pub-cert.pem` to the sealing machine, and seal with `--cert`. Carry the key backup out on separate media. SOPS with age is fully offline. Keep identities on hardware tokens or on the disconnected side, and never use a cloud KMS recipient in an enclave that cannot reach it, because every file would then carry a data key nobody inside can unwrap.

External Secrets Operator and the CSI driver need their images mirrored (`helm template <release> <chart> | grep 'image:'` lists them; the [Harbor Field Manual](/docs/harbor/) covers mirroring) and a store inside the enclave: run OpenBao there, or use the ESO Kubernetes provider to pull from a hub namespace. OpenBao runs offline on Raft with a Shamir or static seal; cloud KMS seals are out. Snapshots cross the gap on media and restore into a cluster initialized with the same keys. Flux decryption is offline by construction once the age identity is in the cluster.

Clocks still matter. age and SOPS do not care, but TLS validity does, and an enclave with no time source presents certificates that nothing trusts.

## When It Breaks

### ExternalSecret Shows SecretSyncedError

Symptom: the ExternalSecret's `Ready` condition is `False` with reason `SecretSyncedError`, and the target Secret is missing or stale.

Read the condition message and the events; they name the layer that failed:

```console
$ kubectl describe externalsecret <name> -n <namespace>
```

Check the store next with `kubectl describe clustersecretstore <store>`; an invalid store fails every ExternalSecret that uses it. The common causes, by message:

- `permission denied` from the store: the Kubernetes auth role's `bound_service_account_names` or `bound_service_account_namespaces` does not match ESO's service account, the role's `audience` differs from the audience ESO requests, or the policy lacks `read` on `secret/data/<path>`.
- `not found`: the `remoteRef.key` is wrong, or the store's `path` was written as `secret/data` instead of `secret`, so ESO doubled the segment.
- `secrets "<name>" already exists`: a Secret of that name exists and `creationPolicy` is `Owner`. Delete it, or use `Merge`.
- A key removed in the store with `deletionPolicy: Retain`: the Secret is kept and the error is the report. Switch to `Delete` or `Merge` if that is what you want.
- The namespace is not allowed by the ClusterSecretStore `conditions`.

Watch the controller while you force a sync with the `force-sync` annotation:

```console
$ kubectl logs -n external-secrets deploy/external-secrets --since=5m
```

### Sealed Secret Fails to Decrypt After a Rebuild

Symptom: after a cluster rebuild or a controller reinstall, `SealedSecret` objects exist but no Secrets appear, and the controller reports that no key could decrypt the secret.

Confirm the complaint:

```console
$ kubectl describe sealedsecret <name> -n <namespace>
```

If you have the key backup, apply it and restart the controller as in Keys, Renewal, and Backup. If you have no backup, the files are lost: regenerate every credential, fetch the new certificate and re-seal. The same error with no rebuild means the name or namespace changed under `strict` scope; re-seal with the correct metadata or a wider `--scope`.

### SOPS Cannot Find a Key

Symptom: `sops decrypt` reports that it failed to get the data key and that no age identity matched, or Flux reports a decryption failure on the Kustomization.

Print your recipient and compare it with the `recipient:` lines in the file's `sops:` block:

```console
$ age-keygen -y ~/.config/sops/age/keys.txt
```

If your recipient is not in the file, someone who can decrypt it must add you to `.sops.yaml` and run `sops updatekeys`. If it is, check `SOPS_AGE_KEY_FILE` and the default path. An identity that starts `AGE-SECRET-KEY-PQ-1` needs a SOPS build that understands post-quantum keys; upgrade an old `sops` or Flux before blaming the file. For Flux, confirm the `sops-age` Secret exists in `flux-system` with a key named `age.agekey` and that the file's recipients include the cluster's public key, then run `flux reconcile kustomization <name> --with-source`.

### OpenBao Sealed After Restart

Symptom: `bao status` shows `Sealed: true`; every client gets a sealed error; ESO stores go `ValidationFailed`.

With a Shamir seal this is expected after every restart. Unseal with the threshold of shares:

```console
$ bao operator unseal
```

With auto unseal, the seal backend was unreachable at start: read the server log for the seal error. For a `transit` seal, confirm the sealing cluster is unsealed and the token is valid; for a `static` seal, confirm the key file is present and readable by the service user. Recovery keys do not unseal an auto-unseal cluster; fix the backend.

### Pod Gets a Stale Secret

Symptom: the Secret in the API holds the new value but the application still uses the old one.

Find how the Secret reaches the container, under `env` and `volumeMounts`:

```console
$ kubectl get pod <pod> -n <namespace> -o yaml
```

Then apply the matching fix:

- Environment variable: read once. Restart the workload, or install Reloader.
- Volume with `subPath`: never updated. Drop `subPath` or restart.
- Plain volume: wait out the kubelet sync period, then compare the file with the API object.
- CSI volume: rotation is off, or `rotationPollInterval` has not elapsed. The synced Secret changes only when a mounting Pod's volume is refreshed.
- ESO: `refreshInterval` is `0`, `refreshPolicy` is `CreatedOnce` or `OnChange`, or the target Secret is `immutable`. Force a sync and read the condition.
- Immutable Secret: it cannot change. Create a new one under a new name and roll.

Compare what the container sees with what the API holds (hash the decoded API value the same way):

```console
$ kubectl exec <pod> -n <namespace> -- cat /mnt/secrets/password | sha256sum
```

## Quick Reference

The commands an operator reaches for most, by tool:

| Task | Command |
| --- | --- |
| Decode a Secret key | `kubectl get secret <n> -o jsonpath='{.data.<k>}' \| base64 -d` |
| Check Secret access | `kubectl auth can-i get secrets -n <ns> --as=<subject>` |
| Re-encrypt etcd after a key change | `kubectl get secrets -A -o json \| kubectl replace -f -` |
| Restart after a Secret change | `kubectl rollout restart deployment/<n>` |
| Scan a repo for leaks | `gitleaks git -v .` |
| Deploy Sealed Secrets | `helm install sealed-secrets sealed-secrets/sealed-secrets --version 2.22.0 -n kube-system` |
| Deploy ESO | `helm install external-secrets external-secrets/external-secrets --version 2.15.0 -n external-secrets --create-namespace` |
| Deploy OpenBao (Kubernetes) | `helm install bao openbao/openbao --version 0.30.8 -n openbao --create-namespace` |
| Deploy OpenBao (Compose lab) | `docker compose up -d` (dev mode; never expose it) |
| Deploy the CSI driver | `helm install csi-secrets-store secrets-store-csi-driver/secrets-store-csi-driver --version 1.6.2 -n kube-system` |
| Fetch the sealing certificate | `kubeseal --fetch-cert > pub-cert.pem` |
| Seal a manifest | `kubeseal --cert pub-cert.pem --format yaml < secret.yaml` |
| Re-encrypt with the newest key | `kubeseal --re-encrypt < old.yaml > new.yaml` |
| Back up sealing keys | `kubectl get secret -n kube-system -l sealedsecrets.bitnami.com/sealed-secrets-key -o yaml` |
| New age identity, print its recipient | `age-keygen -o keys.txt`, `age-keygen -y keys.txt` |
| Encrypt or edit in place | `sops encrypt -i <file>`, `sops edit <file>` |
| Sync recipients, rotate data key | `sops updatekeys <file>`, `sops rotate -i <file>` |
| Force an ESO refresh | `kubectl annotate es <n> force-sync=$(date +%s) --overwrite` |
| Check an ESO store | `kubectl describe clustersecretstore <n>` |
| Unseal and check | `bao operator unseal`, `bao status` |
| Write and read KV | `bao kv put -mount=secret <path> k=v`, `bao kv get -mount=secret <path>` |
| Snapshot | `bao operator raft snapshot save <file>` |

Settings to remember:

| Setting | Value |
| --- | --- |
| Encryption at rest provider | `kms` v2, or `secretbox`; never `identity` first |
| Secret size limit | 1 MiB |
| Sealed Secrets key renewal | Every 30 days |
| ESO `refreshInterval` default | `1h` |
| CSI rotation and Secret sync | Off unless enabled at install |

## Sources

- [Kubernetes Secrets](https://kubernetes.io/docs/concepts/configuration/secret/) (Secret types, size limit, immutability, update propagation)
- [Encrypting Confidential Data at Rest](https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/) (providers and their ratings, EncryptionConfiguration, key rotation, etcd verification)
- [Kubernetes auditing](https://kubernetes.io/docs/tasks/debug/debug-cluster/audit/) (audit policy and API server flags)
- [Sealed Secrets](https://github.com/bitnami-labs/sealed-secrets) (README and controller flags; v0.41.2, 2026-10-26)
- [`sealed-secrets/sealed-secrets` on Artifact Hub](https://artifacthub.io/packages/helm/sealed-secrets/sealed-secrets) (the official chart, now published from `bitnami.github.io`)
- [SOPS documentation](https://getsops.io/docs/) and [SOPS repository](https://github.com/getsops/sops) (usage, configuration, key groups, post-quantum age keys; v3.13.3, 2026-07-23)
- [age](https://github.com/FiloSottile/age) and [age v1.4.0 release notes](https://github.com/FiloSottile/age/releases/tag/v1.4.0) (post-quantum default keys, `age-keygen -pq=false`; 2026-12-01)
- [Flux SOPS guide](https://fluxcd.io/flux/guides/mozilla-sops/) (age key Secret, Kustomization decryption)
- [Argo CD secret management](https://argo-cd.readthedocs.io/en/stable/operator-manual/secret-management/) and [KSOPS](https://github.com/viaduct-ai/kustomize-sops) (destination-cluster tools, KSOPS generator)
- [External Secrets Operator](https://external-secrets.io/latest/) (ExternalSecret, stores, Vault and Kubernetes providers, refresh and creation policies; v2.15.0, 2026-11-10)
- [`external-secrets/external-secrets` on Artifact Hub](https://artifacthub.io/packages/helm/external-secrets-operator/external-secrets) (the official chart)
- [OpenBao documentation](https://openbao.org/docs/) and [releases](https://github.com/openbao/openbao/releases) (server, operator, kv, policies, Kubernetes auth, audit, raft, seals, agent; v2.7.3, 2026-11-19)
- [Vault documentation](https://developer.hashicorp.com/vault/docs) (Kubernetes auth roles and audience, CSI provider parameters, agent injector annotations; 2.2.2, 2026-11-12)
- [OpenBao Helm chart](https://github.com/openbao/openbao-helm) (chart repository and values)
- [Secrets Store CSI Driver](https://secrets-store-csi-driver.sigs.k8s.io/) (installation, rotation, sync as Kubernetes Secret, troubleshooting; v1.6.2, 2026-11-05)
- [`secrets-store-csi-driver/secrets-store-csi-driver` on Artifact Hub](https://artifacthub.io/packages/helm/secrets-store-csi-driver/secrets-store-csi-driver) (the official chart)
- [Reloader](https://github.com/stakater/Reloader) (annotations, CSI integration flag, installation; v1.4.25, 2026-11-20)
- [gitleaks](https://github.com/gitleaks/gitleaks) and [git-filter-repo](https://github.com/newren/git-filter-repo) (history scanning and rewriting)
- [Docker build secrets](https://docs.docker.com/build/building/secrets/) (BuildKit secret mounts)
