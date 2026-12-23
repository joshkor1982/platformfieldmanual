---
title: "Secrets Management Field Manual"
description: "Keep credentials out of git, images and logs: encrypt them in git, pull them from a store, or inject them at runtime, then rotate without an outage."
sidebar:
  label: "Secrets"
  order: 60
---

Download the [Secrets PDF](/field-manuals/secrets.pdf) for offline use, the [EPUB](/field-manuals/epub/secrets.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#secrets-management-field-manual).

## About This Manual

This manual covers storing and delivering credentials on a Kubernetes platform: where secrets leak, how to harden Kubernetes Secrets, and the tools that keep plaintext out of Git, from Sealed Secrets and SOPS to External Secrets Operator, OpenBao and Vault. It assumes you know [Kubernetes](/docs/kubernetes/) objects and [Helm](/docs/helm/). Image signing keys, TLS certificate issuance and workload identity have their own manuals: [Cosign](/docs/cosign/), [cert-manager](/docs/cert_manager/) and [SPIRE](/docs/spire/).

- If a secret has leaked, go first to [A Secret Was Committed to Git](#a-secret-was-committed-to-git).
- To pick a tool, start at [Choose a Delivery Pattern](#choose-a-delivery-pattern).
- If an application still uses an old value, go to [Pod Gets a Stale Secret](#pod-gets-a-stale-secret).
- To keep your own tokens and cloud keys out of dotfiles and shell history, go to [Keep Your Own Credentials Out of Files and Shell History](#keep-your-own-credentials-out-of-files-and-shell-history).

It was written against **External Secrets Operator v2.15.0** (released 2026-11-10, Helm chart 2.15.0), **Sealed Secrets v0.41.2** (2026-10-26, Helm chart 2.22.0), **SOPS v3.13.3** (2026-07-23), **age v1.4.0** (2026-12-01), **OpenBao v2.7.3** (2026-11-19, Helm chart 0.30.8), **Vault 2.2.2** (2026-11-12, Helm chart 0.35.0), **Secrets Store CSI Driver v1.6.2** (2026-11-05, Helm chart 1.6.2) and **Reloader v1.4.25** (2026-11-20, Helm chart 2.2.21). Every command, flag and configuration key was checked against each project's official documentation and repository on 2026-12-12. Every value shown as `<password>`, `<token>` or `<api-key>` is a placeholder. The `$` is the shell prompt; do not type it.

## Purpose and Scope

A secret is any value whose disclosure lets someone act as you: a database password, an API token, a private key, a connection string with the password inside it. Every running service needs some. Each one has to get from the person or system that creates it to the process that uses it, without being copied anywhere an attacker can read.

Secrets management is the set of tools and habits that control that path. Four parties are involved:

- The **people** who create and rotate credentials.
- A **store** that holds them: a vault server, a cloud secrets manager, or encrypted files in git.
- A **delivery** mechanism that puts them in front of the workload: a Kubernetes Secret, a mounted file, or an environment variable.
- The **workload** that reads them.

Most leaks happen in the gaps between these parties: in git history, image layers, logs, and access rules that are wider than they need to be.

For example, a payments service needs a database password. Without secrets management, someone pastes the password into a Helm values file, it lands in git, and every clone holds it forever. With secrets management, the password lives in a store. A controller copies it into a Kubernetes Secret that only the payments namespace can read. Rotating it is a write to the store followed by a rolling restart.

The rest of this manual follows that path: where secrets leak today, how Kubernetes Secrets behave, the three delivery patterns and the tools for each, then rotation, audit and disconnected operation.

## Find Where Secrets Leak Today

Before you choose a tool, find the places your secrets already reach. There are four common places, and each has a check you can run today.

### Secrets in Git History

A secret committed once lives in every clone, fork and CI cache forever. Removing it from the current files does not remove it from history. Rotating the secret is the only fix; rewriting history is cleanup after the rotation. The [Git Field Manual](/docs/git/) covers history rewriting in depth.

gitleaks is a scanner that searches files and git history for values that look like credentials. Scan a repository's full history:

```console
$ gitleaks git -v .
```

`gitleaks dir <path>` scans a plain directory instead. To block new leaks, add the pre-commit hook with the id `gitleaks` to the repository's pre-commit configuration.

:::caution
Rewriting history changes every commit hash after the removed one. Every clone must re-clone, every open branch must be rebased, and the old history still exists on any fork or mirror you do not control. Rotate the secret first; the rewrite only reduces how many copies exist.
:::

After you rotate the secret, remove the file that held it from all history with git-filter-repo (`--replace-text <file>` rewrites a string instead of removing a file):

```console
$ git filter-repo --invert-paths --path <path/to/file>
```

### Secrets in Image Layers

A container image is a stack of layers, and each Dockerfile instruction adds one. Anything a Dockerfile `ARG`, `ENV` or `COPY` touches stays in the image, including files that a later `RUN rm` appears to delete. Anyone who can pull the image can read the secret.

Show what every layer recorded, including build arguments and environment values:

```console
$ docker history --no-trunc <image>
```

BuildKit, the Docker build engine, can pass a secret to one `RUN` step without writing it into any layer. The secret is mounted at `/run/secrets/<id>` for that step only. Add `env=<VAR>` to the mount to expose it as an environment variable instead. The [Docker Field Manual](/docs/docker/) covers BuildKit in depth.

This Dockerfile step uses an npm credentials file during the build and leaves no copy in the image:

```dockerfile
RUN --mount=type=secret,id=npmrc \
    cp /run/secrets/npmrc /root/.npmrc && npm ci && rm /root/.npmrc
```

Supply the secret from a local file when you build:

```console
$ docker build --secret id=npmrc,src=<path> .
```

### Secrets in Environment Variables

An environment variable is readable by anyone who can read `/proc/<pid>/environ`: the same user, root, a debugger, a crash reporter, and every child process. Kubernetes adds a second exposure. A Pod spec with a literal `value:` is readable by anyone with permission to `get pods`, while a `secretKeyRef` shows only the Secret name.

Print the environment of a running process on Linux:

```console
$ tr '\0' '\n' < /proc/<pid>/environ
```

Prefer files mounted from a volume over environment variables when the application can read files. Kubernetes can update a mounted file in place; it cannot change the environment of a running process.

### Secrets in Logs and Helm Releases

Debug logging that prints configuration, access logs with tokens in query strings, and crash dumps all capture secrets. Review what your applications log before you trust a log pipeline with production traffic.

Helm stores every value you ever passed in a release Secret named `sh.helm.release.v1.<release>.v<n>`. Anyone who can read that Secret can run `helm get values <release> --all` and see every password you set. To keep a credential out of the release record, pass the chart a reference to a Secret managed outside the chart. SOPS keeps a values file encrypted in Git, but a value decrypted for Helm still lands in the release record and needs the same access protection.

## Kubernetes Secret Storage Mechanics

Most delivery paths end in a Kubernetes Secret, so you need to know what it does and does not protect. A Secret is a namespaced object whose `data` field holds base64-encoded bytes. Base64 is an encoding, not encryption: anyone who can read the object can read the value.

Decode one key of a Secret:

```console
$ kubectl get secret <name> -n <namespace> -o jsonpath='{.data.password}' | base64 -d
```

Render a Secret manifest without applying it. Read the value from a file rather than typing it on the command line, so it stays out of shell history. This output is the input for sealing or encryption later in this manual:

```console
$ kubectl create secret generic <name> -n <namespace> --from-file=password=./password.txt --dry-run=client -o yaml
```

A Secret's `type` tells consumers which keys to expect:

| Type | Keys | Create With |
| --- | --- | --- |
| `kubernetes.io/tls` | `tls.crt`, `tls.key` | `kubectl create secret tls` |
| `kubernetes.io/dockerconfigjson` | `.dockerconfigjson` | `kubectl create secret docker-registry` |
| `kubernetes.io/basic-auth` | `username`, `password` | A manifest |
| `kubernetes.io/ssh-auth` | `ssh-privatekey` | A manifest |

A Secret is limited to 1 MiB. Set `immutable: true` on Secrets that never change: the kubelet stops watching them, and the API server rejects any edit to the data.

### Encrypt Secrets in etcd

etcd is the key-value database where the Kubernetes API server stores every object. By default the API server writes Secrets to etcd in plain text, so an etcd snapshot or a copy of a control-plane disk holds every Secret in the cluster. Managed Kubernetes services usually encrypt etcd for you. On a cluster you build, you turn encryption on yourself. The [Kubernetes Security Field Manual](/docs/kubernetes_security/) places this among the other control-plane controls.

Pick the encryption provider first. A `kms` provider with `apiVersion: v2` keeps the key in an external key management service (KMS) and is the strongest choice. Of the providers that keep the key on the node, the Kubernetes documentation rates `secretbox` strong, recommends against `aescbc` (open to padding oracle attacks), and recommends against `aesgcm` unless you rotate keys automatically. The example below uses `secretbox`.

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
- `<3>` `identity` means "no encryption". Listed last, it lets the server still read anything written before encryption was on. Listed first, it means nothing is encrypted.

Point the API server at the file by adding these flags to its command line. On a kubeadm cluster, the command line is in the static Pod manifest `/etc/kubernetes/manifests/kube-apiserver.yaml`, and the file's directory must also be mounted into that Pod:

```text
--encryption-provider-config=/etc/kubernetes/enc/enc.yaml
--encryption-provider-config-automatic-reload=true
```

After every API server has the new configuration, re-encrypt every Secret already stored:

```console
$ kubectl get secrets --all-namespaces -o json | kubectl replace -f -
```

Verify directly in etcd. The stored value must start with `k8s:enc:secretbox:v1:key1:`:

```console
$ sudo etcdctl --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key get /registry/secrets/<namespace>/<name> | hexdump -C
```

Rotate the encryption key in four steps:

1. Add the new key second in the list on every API server.
2. Move the new key first on every API server.
3. Run the `kubectl replace` pass above.
4. Remove the old key.

The key file sits on the control-plane node, so encryption at rest protects snapshots and direct etcd access. It does not protect against an attacker who controls the control plane. Treat every etcd snapshot like a root credential regardless; the [etcd Field Manual](/docs/etcd/) covers taking and restoring them.

### Limit Who Can Read Secrets With RBAC

Role-based access control (RBAC) decides which users and service accounts may do what to which objects. For Secrets, one rule surprises people: anyone who can create a Pod in a namespace can read every Secret in that namespace, because the Pod can mount any of them. Permission to create Deployments, Jobs or CronJobs gives the same access, because each of them creates Pods.

Check whether a service account can read Secrets (`--list` instead of `get secrets` shows everything it may do):

```console
$ kubectl auth can-i get secrets -n <namespace> --as=system:serviceaccount:<namespace>:<service-account>
```

Grant `get` on named Secrets through a Role with `resourceNames`. Do not grant `list` or `watch` across the namespace, because `list` returns the values of every Secret. Controllers that manage Secrets (External Secrets Operator, cert-manager, Sealed Secrets) need broad access to do their job; treat their service accounts as privileged and audit them.

## Choose a Delivery Pattern

Kubernetes Secrets alone leave two gaps: the value must come from somewhere, and it must not sit in git as plain text. Every secrets setup for Kubernetes closes those gaps in one of three ways. Choose by where the value may be stored and by what the application can read. The figure shows the path the value takes in each pattern.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/secrets-light.svg" alt="The three ways a secret reaches a Pod on Kubernetes. Encrypt in git: git holds only ciphertext, a SealedSecret or a SOPS file; GitOps applies it and a controller (Sealed Secrets or Flux with SOPS) decrypts it into a Kubernetes Secret stored in etcd. Pull from a store: the value lives in a store such as OpenBao or a cloud secrets manager; External Secrets Operator reads it on a refresh interval and writes a Kubernetes Secret, so the value is stored in the store and in etcd. Inject at runtime: the Secrets Store CSI Driver or a Vault or OpenBao agent fetches the value when the Pod starts and writes it as files on a memory-backed volume inside the Pod, so it never reaches etcd unless syncing is turned on." width="760" height="422" loading="lazy" />
  <img class="fig-d" src="/diagrams/secrets-dark.svg" alt="" aria-hidden="true" width="760" height="422" loading="lazy" />
  <figcaption>Only inject at runtime avoids creating a Kubernetes Secret. The other two patterns both end in an ordinary Kubernetes Secret, stored in etcd (encrypted when API encryption is on), so the access rules on Secrets still decide who can read it.</figcaption>
</figure>

| Pattern | Tools | Where the Value Is Stored or Exposed | Choose It When |
| --- | --- | --- | --- |
| Encrypt in git | Sealed Secrets, SOPS with age | Git holds only ciphertext; the controller writes a Kubernetes Secret | You have no central store, the cluster is disconnected, or a small team wants a rotation to be a commit |
| Pull from a store | External Secrets Operator (ESO) | The store, and the Kubernetes Secret ESO writes | Several clusters or non-Kubernetes consumers share credentials, the store rotates them, or you need one audit trail |
| Inject at runtime | Secrets Store CSI Driver, Vault Agent Injector, `bao agent` | The store and a memory-backed volume in the Pod; a Kubernetes Secret only if you turn on syncing | The value must never be a Kubernetes Secret, and the application reads files |

A Kubernetes Secret is stored in etcd, encrypted there when API encryption is enabled as [Encrypt Secrets in etcd](#encrypt-secrets-in-etcd) shows, and readable by any authorized API client either way. Sealed Secrets ties the ciphertext to one cluster's key; SOPS ties it to people's age keys and also works outside Kubernetes. A store-backed Secret still works for Ingress TLS, `imagePullSecrets` and environment variables. Runtime injection makes Pod startup depend on the store being reachable. The Secrets Store CSI Driver is a Container Storage Interface (CSI) driver: a volume plugin that fetches values from the store and mounts them as files.

**Ansible Vault** is an encrypt-in-git tool for the secrets that Ansible playbooks use, not for Kubernetes Secrets. It is a feature of Ansible and is not related to HashiCorp Vault. It encrypts a whole file, or one value with `ansible-vault encrypt_string`, with AES256 under a password. Everyone who runs the playbook needs that password, while SOPS lets each person decrypt with their own key. Ansible decrypts the values only while the playbook runs. [Encrypt Secrets With Vault](/docs/ansible/#encrypt-secrets-with-vault) in the Ansible manual shows the commands.

Most platforms run two patterns: a store with ESO for most credentials, and encrypt-in-git for the bootstrap secrets that the store itself needs before it can start.

## Choose a Pattern When Your Configuration Lives in Git

GitOps is the practice of keeping the desired state of a cluster in a Git repository and letting a controller, such as [Flux](/docs/flux/) or [Argo CD](/docs/argocd/), apply what Git holds. Everything the cluster runs must then come from Git, including the reference to every secret, and Git must never hold a secret as plain text, because every clone keeps every commit forever. This section compares the tools for that case, tool by tool, and adds what each costs to rotate and recover. Each row links to the section that sets the tool up. The terms used in the tables:

- **What Git holds**: the file you commit, in place of the secret.
- **Stored or exposed in**: every place the value is stored or can be read while the system runs. A Kubernetes Secret here means etcd, encrypted when API encryption is enabled.
- **Who can decrypt**: who can turn what Git holds, or what the cluster holds, back into the value.

| Pattern | What Git Holds | Stored or Exposed In | Who Can Decrypt |
| --- | --- | --- | --- |
| [Sealed Secrets](#sealed-secrets) | A `SealedSecret`: ciphertext for one cluster | A Kubernetes Secret | The controller, with its private key; anyone holding a key backup; anyone who can read the resulting Secret |
| [SOPS decrypted by Flux](#decrypt-sops-files-in-flux) | Manifests with encrypted values | A Kubernetes Secret | Every age recipient: the people listed in `.sops.yaml` and the cluster's identity |
| SOPS with the helm-secrets plugin | Encrypted Helm values files | The machine that runs `helm upgrade`, the Helm release Secret, and the Kubernetes Secret | Every age recipient; anyone who can read the release Secret with `helm get values` |
| [SOPS or other plugins in Argo CD](#decrypt-sops-files-in-argo-cd) | Encrypted files, or placeholders a plugin fills | The Argo CD repo server and its Redis cache, and the Kubernetes Secret | Every recipient; the repo server; anyone with access to the repo server's API or its Redis cache |
| [External Secrets Operator](#external-secrets-operator) with a store | An `ExternalSecret` that names a store path; no secret material | The store and the Kubernetes Secret | Anyone the store's policies allow; ESO's service account; anyone who can read the resulting Secret |
| [Secrets Store CSI Driver](#secrets-store-csi-driver) | A `SecretProviderClass` that names a store path | The store and a memory-backed volume in the Pod; a Kubernetes Secret only if syncing is on | Anyone the store's policies allow; anyone who can run `kubectl exec` in the Pod |
| [Vault or OpenBao Agent injection](#inject-secrets-with-an-agent-sidecar) | Pod annotations that name a role and a store path | The store and a memory-backed volume in the Pod | Anyone the store's policies allow; anyone who can run `kubectl exec` in the Pod |

The helm-secrets plugin decrypts SOPS-encrypted values files at the moment Helm reads them, for example `helm upgrade <release> <chart> -f secrets://secrets.yaml`. Under Helm 4 it installs as three signed plugins (`secrets`, `secrets-getter` and `secrets-post-renderer`), version 4.7.11 on 2026-12-12; its installation page lists the URLs. Because Helm stores every value in the release Secret, a value decrypted this way also sits in that Secret, as [Secrets in Logs and Helm Releases](#secrets-in-logs-and-helm-releases) explains.

The second table compares what each pattern costs to run:

| Pattern | Rotate a Value | Recover After Losing the Cluster | Fit for an Air-Gapped Network |
| --- | --- | --- | --- |
| Sealed Secrets | Seal the new value and commit it | Restore the sealing key backup first, or every `SealedSecret` in Git is lost | Works fully offline |
| SOPS with Flux or helm-secrets | `sops set` or `sops edit`, then commit | Keep at least two people's identities and a backup of the cluster identity; Git holds everything else | Works fully offline |
| SOPS or plugins in Argo CD | The same as SOPS, plus a sync | The same as SOPS, plus the plugin setup on the repo server | Works offline; the plugin images must be mirrored |
| External Secrets Operator | Write the store; the Secret changes at the next successful refresh, normally within `refreshInterval` | Restore the store from its backup; Git rebuilds the `ExternalSecret` objects | Needs a store inside the network and mirrored images |
| Secrets Store CSI Driver | Write the store; files change only if rotation is on, after `rotationPollInterval` | Restore the store from its backup | Needs a store inside the network and mirrored images; Pods cannot start while the store is down |
| Agent injection | Write the store; the agent renders static secrets again every 5 minutes by default and renews leased ones before they expire | Restore the store from its backup | Needs a store inside the network and mirrored images; Pods cannot start while the store is down |

No pattern restarts the application for you. Every rotation still ends with the steps in [Rotate a Credential Without an Outage](#rotate-a-credential-without-an-outage).

How to choose:

- **One cluster, small team, no store:** Sealed Secrets or SOPS with Flux. Choose SOPS when people need to read or edit values offline, or when the same files serve more than one cluster. Choose Sealed Secrets when nobody should be able to decrypt outside the cluster.
- **Several clusters, or credentials that other systems also use:** External Secrets Operator with a store. Git then holds no secret material at all, and the store keeps one audit trail.
- **A value must never be stored as a Kubernetes Secret:** the CSI driver without syncing, or agent injection, and only for applications that read files.
- **Argo CD:** prefer a pattern that creates the Secret in the cluster (Sealed Secrets, ESO or the CSI driver). Argo CD's own documentation recommends against plugins that decrypt while it renders manifests, because the rendered plaintext stays in its cache.
- **A disconnected network:** Sealed Secrets and SOPS need nothing outside the cluster. ESO, the CSI driver and agent injection need a store inside the network, as [Run Without Internet Access](#run-without-internet-access-air-gapped) describes.

Whichever pattern you choose, the store or the encryption keys are now the most valuable thing on the platform. Back them up first: [Back Up and Renew the Sealing Keys](#back-up-and-renew-the-sealing-keys) for Sealed Secrets, at least two recipients for SOPS as [Add or Remove People and Rotate the Data Key](#add-or-remove-people-and-rotate-the-data-key) describes, and [Audit Requests and Back Up the Server](#audit-requests-and-back-up-the-server) for OpenBao.

## Sealed Secrets

Sealed Secrets is the encrypt-in-git tool with the fewest parts to run. A controller in the cluster holds a private key. You encrypt a Secret with the matching public key into a `SealedSecret` resource, commit it, and the controller decrypts it into a normal Secret. Only that cluster can decrypt it.

For example, you seal a database password on your laptop and commit `db-credentials-sealed.yaml`. Anyone can read the repository, but only the controller in the production cluster can turn that file back into the `db-credentials` Secret.

## Deploy Sealed Secrets

The controller runs inside the cluster whose Secrets it decrypts. The project documents two install paths: the Helm chart and a single `controller.yaml` manifest attached to each release.

### On Kubernetes With Helm

The project publishes the official chart, [`sealed-secrets/sealed-secrets` on Artifact Hub](https://artifacthub.io/packages/helm/sealed-secrets/sealed-secrets). Add the chart repository at the address the project README gives. Older guides show `bitnami-labs.github.io`; use the address below:

```console
$ helm repo add sealed-secrets https://bitnami.github.io/sealed-secrets
```

Refresh the index:

```console
$ helm repo update
```

Install the controller, pinned to the chart version this manual checked. The `fullnameOverride` gives the controller the name `sealed-secrets-controller`, which is the name `kubeseal` looks for by default:

```console
$ helm install sealed-secrets sealed-secrets/sealed-secrets --version 2.22.0 -n kube-system --set-string fullnameOverride=sealed-secrets-controller
```

Confirm the controller is ready:

```console
$ kubectl -n kube-system get pods -l app.kubernetes.io/name=sealed-secrets
```

### On Kubernetes With Manifests

Each release attaches a `controller.yaml`. It installs the custom resource definition (CRD, the schema that adds the `SealedSecret` type to the Kubernetes API) and the controller into `kube-system`, under the name `sealed-secrets-controller` that `kubeseal` expects. Apply the one for the version this manual checked:

```console
$ kubectl apply -f https://github.com/bitnami/sealed-secrets/releases/download/v0.41.2/controller.yaml
```

Confirm the controller is ready. The manifest labels its Pods `name=sealed-secrets-controller`, not the Helm chart's `app.kubernetes.io/name=sealed-secrets`:

```console
$ kubectl -n kube-system get pods -l name=sealed-secrets-controller
```

### With Docker Compose

Compose does not apply. The controller only has work to do inside the cluster whose Secrets it decrypts.

## Seal Secrets With kubeseal

With the controller running, you seal Secrets on your workstation with the `kubeseal` client, commit the sealed files, and let the controller decrypt them in the cluster.

Install `kubeseal` on macOS:

```console
$ brew install kubeseal
```

On Linux x86_64, download the client from the release:

```console
$ curl -OL "https://github.com/bitnami/sealed-secrets/releases/download/v0.41.2/kubeseal-0.41.2-linux-amd64.tar.gz"
```

Extract the binary:

```console
$ tar -xvzf kubeseal-0.41.2-linux-amd64.tar.gz kubeseal
```

Install it on your path:

```console
$ sudo install -m 755 kubeseal /usr/local/bin/kubeseal
```

Back up the sealing keys before you seal the first production secret, as [Back Up and Renew the Sealing Keys](#back-up-and-renew-the-sealing-keys) describes. If you lose the keys, every `SealedSecret` in git becomes unrecoverable.

Fetch the public certificate once and commit it; sealing then works offline. If the controller runs under another name or namespace, add `--controller-name` and `--controller-namespace`, or `kubeseal` cannot find it:

```console
$ kubeseal --fetch-cert > pub-cert.pem
```

Seal a Secret manifest into a `SealedSecret`:

```console
$ kubectl create secret generic <name> -n <namespace> --from-file=password=./password.txt --dry-run=client -o yaml | kubeseal --cert pub-cert.pem --format yaml > <name>-sealed.yaml
```

Apply the sealed file like any manifest; the controller creates the Secret. To check that the running controller can still decrypt a file, run `kubeseal --validate < <file>`.

Add or update one key in an existing sealed file without re-sealing the rest:

```console
$ kubectl create secret generic <name> -n <namespace> --from-file=api-key=./api-key.txt --dry-run=client -o json | kubeseal --merge-into <name>-sealed.json
```

The scope decides where a sealed file may be used. The default `strict` scope binds the ciphertext to the Secret's name and namespace, so renaming either gives a decryption error. `--scope namespace-wide` allows renames within the namespace, and `--scope cluster-wide` allows any name in any namespace.

The controller does not overwrite a Secret it did not create. Annotate an existing Secret with `sealedsecrets.bitnami.com/managed: "true"` so the controller may overwrite it, or with `sealedsecrets.bitnami.com/patch: "true"` so it adds keys without deleting the others.

### Back Up and Renew the Sealing Keys

The controller creates a new sealing key every 30 days (`--key-renew-period` on the controller; `0` turns renewal off). It keeps all old private keys, so old sealed files keep working. Nothing is re-encrypted for you.

Re-encrypt a sealed file with the newest key before you retire old keys. This updates the file, not the object in the cluster:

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

The backup file holds private keys in plain base64. Store it encrypted and away from the cluster, like any root credential.

After a rebuild, restore the keys with `kubectl apply -f sealed-secrets-keys.yaml`, then restart the controller so it loads them. For a manifest install, use the label `name=sealed-secrets-controller` instead:

```console
$ kubectl delete pod -n kube-system -l app.kubernetes.io/name=sealed-secrets
```

For disaster recovery only, decrypt a sealed file offline from a key backup:

```console
$ kubeseal --recovery-unseal --recovery-private-key sealed-secrets-keys.yaml < <name>-sealed.yaml
```

Key renewal is not secret rotation. An attacker who copied a `SealedSecret` and also has a leaked key can still read the value. Rotate the credential itself.

## Encrypt Files With SOPS and age

SOPS is the other encrypt-in-git tool, and it also works outside Kubernetes. It encrypts the values of a YAML, JSON, ENV or INI file and leaves the keys readable, so the file still shows useful diffs and can be reviewed in git. age is a small file-encryption tool that supplies the keys: a public *recipient* that anyone may encrypt to, and a private *identity* that decrypts.

For example, a Secret manifest encrypted with SOPS still shows `kind: Secret` and `name: db-credentials` in plain text, while the password under `stringData` becomes `ENC[AES256_GCM,...]`.

Install both tools from their release pages or a package manager; on macOS, `brew install sops age` installs both.

age v1.4.0 changed the default key type. `age-keygen` now generates post-quantum hybrid keys, which combine a classic algorithm with one designed to resist future quantum computers. The recipient starts `age1pq1` and runs to roughly 2,000 characters, and the identity starts `AGE-SECRET-KEY-PQ-1`. The age project warns that files encrypted only to the older X25519 keys (`age1...`, `AGE-SECRET-KEY-1...`) could become decryptable in the future, and asks users to generate post-quantum keys and re-encrypt. SOPS 3.13.3 reads both kinds. `age-keygen -pq=false` still produces an older key for tools that cannot parse the new one.

Generate an identity. The recipient prints to the terminal and is also written into the file as a comment:

```console
$ age-keygen -o keys.txt
```

Print the recipient again later:

```console
$ age-keygen -y keys.txt
```

SOPS looks for identities in `$XDG_CONFIG_HOME/sops/age/keys.txt`. When that variable is not set, it uses `~/.config/sops/age/keys.txt` on Linux and `~/Library/Application Support/sops/age/keys.txt` on macOS. Override the location with `SOPS_AGE_KEY_FILE` (a path) or `SOPS_AGE_KEY` (the identity itself).

The identity you generated is in `keys.txt` in the current directory, where SOPS does not look. Either move it to the default location for your system, or point SOPS at it for this shell with an absolute path:

```console
$ export SOPS_AGE_KEY_FILE="$PWD/keys.txt"
```

Keep `keys.txt` out of the repository. The `sops decrypt` step below confirms that SOPS can find and use the identity.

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

- `<1>` Rules are tried in order and the first match wins. The path is relative to the `.sops.yaml`. A rule without `path_regex` matches every file.
- `<2>` Encrypt only the values under `data` and `stringData`, so `kind`, `metadata` and the name stay readable to tools and reviewers.
- `<3>` Several recipients: any one identity decrypts. Include a cluster recipient and at least two people.

Encrypt a Secret manifest in place (`--age <recipient>` overrides the configuration file):

```console
$ sops encrypt -i clusters/prod/db-credentials.yaml
```

Edit the file in your `$EDITOR`. SOPS decrypts it, waits for you to save, and re-encrypts it:

```console
$ sops edit clusters/prod/db-credentials.yaml
```

Print one decrypted value:

```console
$ sops decrypt --extract '["stringData"]["password"]' clusters/prod/db-credentials.yaml
```

Change one value without an editor. The new value is JSON, so a string carries its own quotes:

```console
$ sops set clusters/prod/db-credentials.yaml '["stringData"]["password"]' '"<new-password>"'
```

`sops decrypt <file>` prints the whole plaintext. `sops exec-env <file> '<command>'` runs a program with the decrypted keys as environment variables and writes no plaintext to disk.

SOPS also encrypts dotenv files, one `KEY=value` per line, which suit tools that read their settings from the environment. The example `.sops.yaml` above only matches `.yaml` files, so name the recipient on the command line. This prints the encrypted file to standard output, and the redirect writes it to a new file:

```console
$ sops encrypt --age <recipient> app.env > app.enc.env
```

Delete the plaintext `app.env` once the encrypted copy decrypts correctly, and add its name to `.gitignore`.

Run a deploy script with the decrypted values as its environment variables. The values exist only in that process and its children:

```console
$ sops exec-env app.enc.env './deploy.sh'
```

Some programs read their settings only from a file. `exec-file` hands the program the decrypted contents at the path `{}`. By default that path is a named pipe, so the plaintext is never stored as a regular file:

```console
$ sops exec-file app.enc.env '<command> {}'
```

Check whether a file is encrypted before you commit it, for example from a pre-commit hook. It prints `{"encrypted":true}` or `{"encrypted":false}`:

```console
$ sops filestatus app.enc.env
```

### Add or Remove People and Rotate the Data Key

SOPS encrypts each file with its own random data key. It then encrypts that data key once for each recipient and stores the copies in the file's `sops:` block. Adding or removing a person, or moving everyone to post-quantum keys, therefore means updating that block in every file.

After you edit `.sops.yaml`, update a file's recipients to match it (add `-y` to skip the prompt):

```console
$ sops updatekeys clusters/prod/db-credentials.yaml
```

After you remove a recipient, generate a new data key and re-encrypt all values:

```console
$ sops rotate -i clusters/prod/db-credentials.yaml
```

When an identity is compromised, work in this order:

1. Remove the recipient from `.sops.yaml`.
2. Run `sops updatekeys` on every file.
3. Run `sops rotate -i` on every file.
4. Commit.
5. Rotate the real credentials inside the files.

If you rotate the real values first, the old identity can read the new values. To require several identities to decrypt together, split the recipients into `key_groups` in the creation rule and set `shamir_threshold` to the number of groups needed.

### Encrypt Any File With age Alone

SOPS encrypts structured files value by value. For anything else, such as a backup archive, a kubeconfig or a database dump, use age directly. It encrypts the whole file to one or more recipients, and only a matching identity decrypts it. The same identities you made for SOPS work here.

:::caution
age overwrites the output file named with `-o` if it already exists.
:::

Encrypt a file to one recipient:

```console
$ age -r <recipient> -o backup.tar.gz.age backup.tar.gz
```

Encrypt to every recipient listed in a file, one per line, so any one of several people can decrypt:

```console
$ age -R recipients.txt -o backup.tar.gz.age backup.tar.gz
```

Archive and encrypt a directory in one stream, so no unencrypted archive touches the disk:

```console
$ tar czf - <directory> | age -r <recipient> > <directory>.tar.gz.age
```

Decrypt a file with your identity:

```console
$ age -d -i keys.txt -o backup.tar.gz backup.tar.gz.age
```

Decrypt and unpack an encrypted archive in one stream:

```console
$ age -d -i keys.txt <directory>.tar.gz.age | tar xzf -
```

Encrypt with a passphrase instead of a key, for a file you hand to someone who has no age identity. age prompts for the passphrase and can generate a strong one for you:

```console
$ age -p -o notes.txt.age notes.txt
```

age also accepts an SSH public key (`ssh-ed25519` or `ssh-rsa`) as a recipient, which lets you encrypt to a colleague whose SSH public key you already have:

```console
$ age -R ~/.ssh/id_ed25519.pub -o notes.txt.age notes.txt
```

They decrypt with the matching SSH private key:

```console
$ age -d -i ~/.ssh/id_ed25519 notes.txt.age
```

SSH keys are classic keys, not post-quantum ones. age refuses to encrypt one file to a mix of post-quantum (`age1pq1`) and classic recipients, because the classic recipient would leave the file open to the attack the post-quantum key exists to prevent. Use one kind of recipient per file.

### Decrypt SOPS Files in Flux

Flux is a GitOps tool that applies what is in git to the cluster. Its kustomize-controller decrypts SOPS files itself, given an age identity in a Secret in the `flux-system` namespace. kustomize-controller v1.10.2 embeds SOPS 3.13.3, so post-quantum identities work. The [Flux Field Manual](/docs/flux/) covers Kustomizations.

Create a cluster identity with `age-keygen -o age.agekey` and add its recipient to `.sops.yaml`. Files that are already encrypted do not pick up the new recipient on their own. Run `sops updatekeys -y <file>` on every encrypted file the cluster must decrypt, as [Add or Remove People and Rotate the Data Key](#add-or-remove-people-and-rotate-the-data-key) describes, and commit the result. Then store the identity where Flux reads it:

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

Once the identity is in the cluster, remove `age.agekey` from your laptop. If you must keep a copy, encrypt it with SOPS under the people's recipients and store it with the other bootstrap material.

### Decrypt SOPS Files in Argo CD

Argo CD has no built-in SOPS support. Its documentation recommends tools that create secrets on the destination cluster (Sealed Secrets, External Secrets Operator, the CSI driver) over tools that decrypt while Argo CD generates manifests. The reason: generated manifests sit in plain text in the repo server's Redis cache.

If you need SOPS in [Argo CD](/docs/argocd/) anyway, KSOPS is the kustomize generator plugin for it. Set it up in three steps:

1. Set `kustomize.buildOptions: "--enable-alpha-plugins --enable-exec"` in the `argocd-cm` ConfigMap.
2. Give the repo server the `ksops` binary and an age identity, named through `SOPS_AGE_KEY_FILE`.
3. Declare a `kind: ksops` generator (`apiVersion: viaduct.ai/v1`) that lists the encrypted files.

Build locally the same way Argo CD does, to test the generator before you push:

```console
$ kustomize build --enable-alpha-plugins --enable-exec .
```

## External Secrets Operator

When credentials already live in a store, External Secrets Operator (ESO) is the pull-from-a-store tool. It reads from a store you run (OpenBao, Vault, a cloud secrets manager, or another Kubernetes namespace) and writes Kubernetes Secrets. You describe the mapping in an `ExternalSecret` object, and ESO keeps the Secret in sync with the store.

## Deploy External Secrets Operator

ESO is a Kubernetes controller. The `SecretStore`, `ClusterSecretStore` and `ExternalSecret` custom resources it reconciles exist only inside a cluster.

### On Kubernetes With Helm

The project publishes the official chart, [`external-secrets/external-secrets` on Artifact Hub](https://artifacthub.io/packages/helm/external-secrets-operator/external-secrets). Add the chart repository:

```console
$ helm repo add external-secrets https://charts.external-secrets.io
```

Refresh the index:

```console
$ helm repo update
```

Save the one setting most readers change as `values.yaml`. The chart installs and manages the custom resource definitions (CRDs) by default:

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

Use the Helm chart. It is the install path the project documents and tests. The project publishes its CRDs as a manifest bundle, but not the controller itself.

If you set `installCRDs: false`, apply the CRDs yourself before you install the chart. The CRDs are too large for a normal `kubectl apply`, so use server-side apply:

```console
$ kubectl apply --server-side -f https://raw.githubusercontent.com/external-secrets/external-secrets/v2.15.0/deploy/crds/bundle.yaml
```

### With Docker Compose

Compose does not apply. ESO reconciles Kubernetes custom resources against the API server, so it has no work to do outside a cluster.

## Sync Secrets From a Store With ESO

With ESO running, you connect it to a store and then map store entries to Kubernetes Secrets. The `refreshInterval` on each mapping sets the normal polling cadence. It is not a guaranteed maximum: propagation also depends on the controller and the store being available and the reconciliation succeeding, and the application must still pick up the new value. Even so, if you must replace a leaked password everywhere within 15 minutes, a `1h` interval is too long. Monitor the last successful refresh and application uptake. For an emergency rotation, force a refresh and check every consumer before you revoke the old credential.

### Connect ESO to a Store

A store object tells ESO where the store is and how to log in. A `SecretStore` is namespaced and usable only by `ExternalSecret` objects in its own namespace. A `ClusterSecretStore` is cluster-scoped and usable from any namespace its `conditions` allow. Both carry one `provider` block.

Define a cluster-wide store backed by OpenBao or Vault KV version 2 (the versioned key-value engine described in [Store and Version Secrets in KV Version 2](#store-and-version-secrets-in-kv-version-2)), with Kubernetes authentication:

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

- `<1>` Only namespaces with this label may reference the store. `namespaces` and `namespaceRegexes` are the other condition types; one match is enough.
- `<2>` OpenBao speaks the Vault API, so ESO's OpenBao page points at the `vault` provider.
- `<3>` The KV mount name, not `secret/data`. ESO adds the `data/` segment for version 2.
- `<4>` The auth method's mount path in the store, and a role bound to this service account.
- `<5>` The token audience. Set the same value as `audience` on the role. Vault logs a warning for Kubernetes auth roles without an audience, and checking the audience stops a token minted for another service from logging in.

Check that ESO validated the store. A healthy store shows `Reason: Valid` and `store validated`:

```console
$ kubectl describe clustersecretstore bao
```

When no external store exists, for example on a disconnected cluster, the `kubernetes` provider reads Secrets from another namespace. One central namespace holds the values, and other namespaces copy from it. Configure it like this:

- Set `provider.kubernetes.remoteNamespace` to the source namespace.
- Set `server.caProvider` to the `kube-root-ca.crt` ConfigMap, and omit `server.url` for the local cluster.
- Set `auth.serviceAccount.name` to a service account that holds a Role in the source namespace with `get`, `list` and `watch` on `secrets`, plus `create` on `selfsubjectrulesreviews` in `authorization.k8s.io`, which ESO uses to validate the store.

### Map Store Entries to a Secret

An `ExternalSecret` names a store, the entries to read, and the Kubernetes Secret to write:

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

- `<1>` How often ESO re-reads the store. The default is `1h`; `0s` fetches once. A bare `0` is a number, and the API server rejects it because the field takes a string.
- `<2>` `Periodic` (default), `CreatedOnce` (never update), or `OnChange` (update only when this object changes).
- `<3>` `Owner` deletes the Secret with the ExternalSecret; `Orphan` leaves it; `Merge` writes keys into a Secret something else created; `CreateOrMerge` creates it if missing, merges otherwise, and leaves it behind on deletion.
- `<4>` What happens when the store entry disappears: `Retain` keeps the Secret and reports an error, `Delete` removes it, `Merge` removes only the missing keys.
- `<5>` The key in the Kubernetes Secret, filled from one `property` of the entry at `key`, a path under the store's mount.
- `<6>` `extract` copies every field of the entry as a Secret key; `find` selects entries by name pattern or tags.

Check the result. A synced object shows `Reason: SecretSynced` and `secret synced`:

```console
$ kubectl describe externalsecret db-credentials -n payments
```

Force a refresh before the interval ends:

```console
$ kubectl annotate es db-credentials -n payments force-sync=$(date +%s) --overwrite
```

A `target.template` builds the Secret from the fetched values. Use it for a connection string or a typed Secret: set `engineVersion: v2`, a `type` such as `kubernetes.io/tls`, and `data` entries written as Go templates. For example, `DATABASE_URL: "postgres://{{ .username }}:{{ .password }}@db.example.test:5432/payments"` combines two fetched fields into one key. `templateFrom` reads the template body from a ConfigMap or Secret.

### Uninstall ESO Without Losing Secrets

Secrets created with `creationPolicy: Owner` disappear when their ExternalSecret is deleted, and uninstalling ESO deletes its custom resources. Before you uninstall, list what ESO still owns:

```console
$ kubectl get SecretStores,ClusterSecretStores,ExternalSecrets -A
```

Switch each ExternalSecret that running workloads depend on to `creationPolicy: Orphan` first, so its Secret stays behind.

## OpenBao and Vault

ESO and the CSI driver need a store behind them, and OpenBao or Vault is the usual self-hosted store. OpenBao is the open source fork of HashiCorp Vault. The commands below are identical with `vault` in place of `bao` and `VAULT_ADDR` in place of `BAO_ADDR`.

Both are a server that holds secrets encrypted under a root key. A *seal* protects the root key: until the server is unsealed, it cannot decrypt anything and answers no requests. The server's transit engine, which encrypts and signs data for clients without handing out its keys, can also hold signing keys that never leave the server. That is how the [Cosign Field Manual](/docs/cosign/) signs with `hashivault://` and `openbao://` keys.

### Dev Mode Versus a Production Server

Dev mode (`bao server -dev -dev-root-token-id="root"`) runs in memory, starts unsealed, and listens on plain HTTP with a known root token, the initial credential that has full access. Use it only to try commands.

Production runs `bao server -config=/etc/openbao/config.hcl` with TLS and integrated Raft storage. Raft is the consensus protocol the server nodes use to keep one replicated copy of the data. A minimal configuration for the first of three nodes:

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
- `<3>` The data directory. Raft snapshots, not file copies, are the backup.

## Deploy OpenBao or Vault

OpenBao and Vault run anywhere, not only on Kubernetes. Pick the method that matches where the rest of your workloads run.

### On Kubernetes With Helm

Choose Helm to run the server as a StatefulSet in the cluster, with Raft storage on a PersistentVolume. The project publishes the official chart, [`openbao/openbao` on Artifact Hub](https://artifacthub.io/packages/helm/openbao/openbao) (`hashicorp/vault` is the equivalent for Vault). Add the chart repository:

```console
$ helm repo add openbao https://openbao.github.io/openbao-helm
```

Refresh the index:

```console
$ helm repo update
```

Save the settings you are likely to change as `values.yaml`. `server.ha.raft.enabled` runs several replicas on integrated Raft storage instead of a single instance:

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
  enabled: true     # the Agent Injector webhook; see Inject Secrets With an Agent Sidecar
csi:
  enabled: true     # the provider for the Secrets Store CSI Driver
```

Install, pinned to the chart version this manual checked:

```console
$ helm install bao openbao/openbao --version 0.30.8 -n openbao --create-namespace -f values.yaml
```

Confirm the Pods exist. Every replica stays `0/1` ready until you initialize and unseal it:

```console
$ kubectl -n openbao get pods
```

Raft keeps one replicated store, so initialize only one Pod. Initializing each Pod would create separate clusters. With the release name `bao`, the chart names the Pods `bao-openbao-0`, `bao-openbao-1` and `bao-openbao-2`, and its default configuration serves plain HTTP inside the Pod network and sets no `retry_join`, so you join the other Pods by hand. Initialize the first Pod, as [Initialize and Unseal](#initialize-and-unseal) describes:

```console
$ kubectl -n openbao exec -ti bao-openbao-0 -- bao operator init -key-shares=5 -key-threshold=3
```

Unseal it with three of the shares. Run this command once per share:

```console
$ kubectl -n openbao exec -ti bao-openbao-0 -- bao operator unseal
```

Join the second Pod to the first through the chart's headless `bao-openbao-internal` Service:

```console
$ kubectl -n openbao exec -ti bao-openbao-1 -- bao operator raft join http://bao-openbao-0.bao-openbao-internal:8200
```

Unseal it with the same cluster's shares, once per share:

```console
$ kubectl -n openbao exec -ti bao-openbao-1 -- bao operator unseal
```

Repeat the join and unseal for `bao-openbao-2`. Then log in with the root token:

```console
$ kubectl -n openbao exec -ti bao-openbao-0 -- bao login
```

Confirm all three peers and exactly one leader before you store any credential:

```console
$ kubectl -n openbao exec -ti bao-openbao-0 -- bao operator raft list-peers
```

For production, enable TLS on the listener and add `retry_join` blocks to the chart's Raft configuration, as the server configuration earlier shows, so that Pods rejoin without manual steps.

### On Kubernetes With Manifests

Use the Helm chart. It manages the StatefulSet, the Raft peer list, and the injector and CSI provider webhooks together; a hand-written StatefulSet would still need the same webhook wiring.

### With Docker Compose

Choose Compose for a single dev or lab instance outside Kubernetes. A production cluster needs Raft and TLS, as [Dev Mode Versus a Production Server](#dev-mode-versus-a-production-server) describes, and this Compose file does not provide them. Save this as `compose.yaml`:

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
      - "127.0.0.1:8200:8200"   # loopback only; dev mode has no TLS
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:8200/v1/sys/health?standbyok=true"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped
```

Generate a root token and keep it in `.env`, which Compose reads for substitution, so the token never appears in `compose.yaml`:

```console
$ echo "BAO_DEV_ROOT_TOKEN_ID=$(openssl rand -hex 16)" > .env
```

Make the file readable only by you, and keep it out of Git:

```console
$ chmod 600 .env
```

Start it:

```console
$ docker compose up -d
```

Confirm it answers. Dev mode always starts unsealed:

```console
$ curl -s http://127.0.0.1:8200/v1/sys/health
```

Dev mode keeps everything in memory, so anything you write is gone on restart. The port mapping binds to `127.0.0.1` because Docker otherwise publishes on every host address; never make dev mode reachable from outside your workstation. A server that other machines reach is a production setup with TLS. Before anything except a lab depends on it, replace it with Raft storage and a real seal, as [Dev Mode Versus a Production Server](#dev-mode-versus-a-production-server) and [Initialize and Unseal](#initialize-and-unseal) describe. The [cert-manager Field Manual](/docs/cert_manager/) covers issuing the TLS certificate a production listener needs.

## Initialize and Configure OpenBao

A new production server holds nothing and stays sealed. This section takes it from first start to a store that Pods can log in to, then covers audit and backup.

Every `bao` command reads the server address from the `BAO_ADDR` environment variable. Set it in your shell before you start (use `http://127.0.0.1:8200` for the Compose lab):

```console
$ export BAO_ADDR=https://bao-1.example.test:8200
```

### Initialize and Unseal

Initialization happens once per cluster. It splits the unseal key into shares with Shamir's secret sharing, so that a set number of shares together rebuild the key and fewer shares reveal nothing. It prints the shares and the initial root token. Nothing will ever print them again.

Initialize with five shares, any three of which unseal:

```console
$ bao operator init -key-shares=5 -key-threshold=3
```

Give each share to a different person or place, and do not store the shares beside the data. After every restart, unseal by entering shares until the threshold is met. Run this command once per share:

```console
$ bao operator unseal
```

Check the state. An unsealed server shows `Sealed: false` with the share count and threshold:

```console
$ bao status
```

Auto unseal replaces the manual step with a `seal` stanza in the server configuration:

- `transit` uses another OpenBao or Vault cluster's transit engine (`address`, `token`, `key_name`, `mount_path`).
- `static` (OpenBao only) reads a 32-byte key from a file or environment variable.
- Cloud KMS seals and PKCS#11 seals (the standard interface to hardware security modules) cover cloud key services and hardware.

With auto unseal, `init` prints *recovery keys* instead of unseal keys. Recovery keys authorize rekeying and root token generation. They cannot unseal a cluster whose seal backend is gone.

Replace shares held by people who left with `bao operator rekey -init -key-shares=5 -key-threshold=3` (`-target=recovery` does the same for recovery keys). Recover a lost root token with `bao operator generate-root -init`, which needs the threshold of unseal or recovery keys.

The configuration commands in the rest of this section need a token. Log in with the initial root token; the command prompts for it:

```console
$ bao login
```

The root token can do anything. Once you have set up an auth method and policies for the people who run the server, revoke it with `bao token revoke <root-token>`.

### Store and Version Secrets in KV Version 2

KV version 2 is the key-value secrets engine that keeps a history of every entry, so a bad write is a rollback rather than an outage.

Enable it at the conventional mount path `secret`:

```console
$ bao secrets enable -path=secret kv-v2
```

Write an entry. Every `put` creates a new version and replaces all fields (`bao kv patch` changes one field and keeps the rest):

```console
$ bao kv put -mount=secret payments/db username=<user> password=<password>
```

Read it (`-field=password` prints one field, `-version=1` an older version):

```console
$ bao kv get -mount=secret payments/db
```

The other commands for versions, each with `-mount=secret` and the path:

| Command | What It Does |
| --- | --- |
| `bao kv rollback -version=<n>` | Writes an old version as the new latest version |
| `bao kv delete` | Soft-deletes the latest version |
| `bao kv undelete -versions=<n>` | Brings back a soft-deleted version |
| `bao kv destroy -versions=<n>` | Removes a version permanently |
| `bao kv metadata get` | Shows the version history |
| `bao kv metadata put -max-versions <n>` | Caps how many versions are kept |

### Grant Read Access With a Policy

A policy grants capabilities on paths, and everything not granted is denied. For KV version 2, the real API path carries a `data/` segment that the `bao kv` commands hide. Load a policy file with `bao policy write <name> <file.hcl>` and print it back with `bao policy read <name>`.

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

### Let Pods Log In With Kubernetes Authentication

Kubernetes authentication lets a Pod log in with its service account token instead of a stored password. The server checks the token with the Kubernetes TokenReview API and issues a server token carrying the role's policies.

Enable the method at its default path:

```console
$ bao auth enable kubernetes
```

Tell it how to reach the cluster. The reviewer JWT (JSON Web Token) belongs to a service account with the `system:auth-delegator` ClusterRole, which allows it to call the TokenReview API:

```console
$ bao write auth/kubernetes/config kubernetes_host=https://<kube-api>:443 kubernetes_ca_cert=@ca.crt token_reviewer_jwt=@reviewer.jwt
```

Create a role that binds a service account in a namespace to a policy, with an explicit audience:

```console
$ bao write auth/kubernetes/role/payments bound_service_account_names=payments bound_service_account_namespaces=payments policies=payments-read audience=vault ttl=1h
```

The role checks the token's audience, and the token Kubernetes mounts by default is issued for the API server, not for `vault`, so a login with it fails. Give the Pod a separate projected service account token with the `vault` audience and a bounded lifetime, at its own path:

```yaml
spec:
  serviceAccountName: payments
  containers:
    - name: app
      volumeMounts:
        - name: vault-token
          mountPath: /var/run/secrets/vault
          readOnly: true
  volumes:
    - name: vault-token
      projected:
        sources:
          - serviceAccountToken:
              audience: vault
              expirationSeconds: 600
              path: token
```

Test a login by hand from inside that Pod with `bao write auth/kubernetes/login role=payments jwt=@/var/run/secrets/vault/token`. A successful login prints a token and the policies attached to it. Each client must present a token with the same audience: ESO sets it under `audiences` as [Connect ESO to a Store](#connect-eso-to-a-store) shows, the Vault CSI provider takes an `audience` parameter in the `SecretProviderClass`, and the Vault Agent Injector reads a projected token volume named in `vault.hashicorp.com/agent-service-account-token-volume-name`. Keep the role's audience check on.

### Inject Secrets With an Agent Sidecar

The agent is the inject-at-runtime option that does not use the CSI driver. `bao agent -config=<file>` runs as a sidecar container next to the application, configured with three blocks:

- An `auto_auth` block with `method "kubernetes"` logs in with the Pod's service account.
- A `sink "file"` block stores the resulting token.
- `template` blocks render secrets to files on a volume the application shares.

Vault ships a mutating webhook, the Vault Agent Injector, that adds the sidecar to a Pod from annotations on the Pod:

- `vault.hashicorp.com/agent-inject: "true"` turns injection on.
- `vault.hashicorp.com/role: "<role>"` names the Kubernetes auth role.
- One `vault.hashicorp.com/agent-inject-secret-<name>: "<path>"` per secret renders it under `/vault/secrets/<name>`.

The OpenBao Helm chart carries the same `injector` and `csi` values as the Vault chart.

### Audit Requests and Back Up the Server

Audit devices log every request and response, with sensitive values replaced by salted HMACs (keyed hashes, so the log holds a fingerprint of each value, not the value). If the only audit device cannot write, the server stops answering requests rather than run without an audit record. Give it two devices, or monitor the disk.

Enable a file audit device:

```console
$ bao audit enable file file_path=/var/log/openbao_audit.log
```

Take a Raft snapshot. This is the backup, and its contents stay encrypted under the cluster's root key:

```console
$ bao operator raft snapshot save bao-$(date +%F).snap
```

Restore it on the active node of a cluster initialized with the same unseal or recovery keys:

```console
$ bao operator raft snapshot restore bao-<date>.snap
```

Back up four things and keep them apart:

- The snapshots.
- The unseal or recovery key shares.
- The server configuration with its TLS material.
- The transit or static seal key, if you use one.

A snapshot without the keys of the cluster that made it is unreadable. The [Backup and Recovery Field Manual](/docs/backup_recovery/) covers scheduling and rehearsing restores.

## Secrets Store CSI Driver

The CSI driver is the inject-at-runtime tool. It mounts secrets from an external store into a Pod as files on a memory-backed volume, so the values never enter etcd unless you ask for that. A provider plugin for each store (Vault, Azure, GCP, AWS and others) does the fetching. OpenBao has its own provider, named `openbao`, which accepts the same parameters as the Vault provider.

## Deploy Secrets Store CSI Driver

The driver is a CSI plugin that the kubelet calls on every node, so it runs only on Kubernetes. You install two parts: the driver itself, and the provider for your store.

### On Kubernetes With Helm

The project publishes the official chart, [`secrets-store-csi-driver/secrets-store-csi-driver` on Artifact Hub](https://artifacthub.io/packages/helm/secrets-store-csi-driver/secrets-store-csi-driver). Add the chart repository:

```console
$ helm repo add secrets-store-csi-driver https://kubernetes-sigs.github.io/secrets-store-csi-driver/charts
```

Refresh the index:

```console
$ helm repo update
```

Install, pinned to the chart version this manual checked, with rotation and Secret syncing turned on. Both are off by default:

```console
$ helm install csi-secrets-store secrets-store-csi-driver/secrets-store-csi-driver --version 1.6.2 --namespace kube-system --set syncSecret.enabled=true --set enableSecretRotation=true --set rotationPollInterval=2m
```

Confirm the driver's DaemonSet is ready on every node:

```console
$ kubectl -n kube-system get pods -l app=secrets-store-csi-driver
```

Install the provider next. If you installed OpenBao from its chart with `csi.enabled: true`, the `openbao` provider is already running; skip this step. For Vault, add the HashiCorp chart repository:

```console
$ helm repo add hashicorp https://helm.releases.hashicorp.com
```

Install the Vault provider from the Vault chart, pinned the same way. This command also installs a Vault server and the Agent Injector; add `--set server.enabled=false --set injector.enabled=false` when your Vault server runs elsewhere:

```console
$ helm install vault hashicorp/vault --version 0.35.0 --set "csi.enabled=true"
```

### On Kubernetes With Manifests

The project also documents an install from the YAML files in its repository's `deploy/` directory. Helm is the recommended path. Clone the repository at the release this manual checked:

```console
$ git clone --depth 1 --branch v1.6.2 https://github.com/kubernetes-sigs/secrets-store-csi-driver.git
```

Apply the five core manifests from inside the clone:

```console
$ kubectl apply -f deploy/rbac-secretproviderclass.yaml -f deploy/csidriver.yaml -f deploy/secrets-store.csi.x-k8s.io_secretproviderclasses.yaml -f deploy/secrets-store.csi.x-k8s.io_secretproviderclasspodstatuses.yaml -f deploy/secrets-store-csi-driver.yaml
```

The driver manifest starts with rotation off (`--enable-secret-rotation=false`). To turn rotation on, change that argument to `true` in `deploy/secrets-store-csi-driver.yaml` before you apply it.

To sync mounted values into Kubernetes Secrets, also apply the extra permissions that syncing needs:

```console
$ kubectl apply -f deploy/rbac-secretprovidersyncing.yaml
```

Then install the provider for your store, as the Helm section above shows.

### With Docker Compose

Compose does not apply. The driver is a CSI plugin registered with the kubelet, so it has no work to do outside a Kubernetes node.

## Mount Secrets Into a Pod With the CSI Driver

With the driver and provider running, you describe what to fetch in a `SecretProviderClass`, then mount it in the Pod. Before you rely on rotation, confirm that `rotationPollInterval` is shorter than the lifetime of the credentials in the store.

Describe what to mount:

```yaml
apiVersion: secrets-store.csi.x-k8s.io/v1
kind: SecretProviderClass
metadata:
  name: payments-db
  namespace: payments
spec:
  provider: vault                                # <1>
  parameters:
    vaultAddress: "https://bao.example.test:8200"
    roleName: "payments"                         # <2>
    objects: |
      - objectName: "db-password"                # <3>
        secretPath: "secret/data/payments/db"    # <4>
        secretKey: "password"
  secretObjects:                                 # <5>
    - secretName: db-credentials
      type: Opaque
      data:
        - objectName: db-password
          key: password
```

- `<1>` The provider that fetches the values: `vault` for the Vault provider, `openbao` for the OpenBao provider.
- `<2>` The Kubernetes auth role the provider logs in with, using the Pod's service account.
- `<3>` The file name under the mount path.
- `<4>` The API path, with the `data/` segment KV version 2 requires. Append `?version=<n>` to pin a version. Omit `secretKey` to write the whole response as JSON.
- `<5>` Optional: also create a Kubernetes Secret from the mounted files, for environment variables or Ingress TLS.

In the Pod spec, make three changes:

1. Add a volume with `csi.driver: secrets-store.csi.k8s.io`, `csi.readOnly: true` and `csi.volumeAttributes.secretProviderClass: payments-db`.
2. Mount the volume read-only at `/mnt/secrets-store`.
3. Run the Pod under the service account that the role binds.

Verify the files arrived:

```console
$ kubectl exec <pod> -n payments -- ls /mnt/secrets-store/
```

With rotation turned on, the driver re-fetches no more often than `rotationPollInterval` and rewrites the files and any synced Secret. It never restarts the Pod. The synced Secret exists only while a Pod mounts the volume, and it is deleted with the last such Pod, so it cannot provide a value to anything that starts before the application.

## Rotate a Credential Without an Outage

Whichever pattern you chose, rotation is a procedure, not a command. The order is the same for every credential:

1. Create the new credential while the old one still works.
2. Publish it through your pattern.
3. Restart or reload the consumers.
4. Verify they use the new credential.
5. Revoke the old one.

Revoking first turns a rotation into an outage. Step 3 is where most rotations go wrong, so start with how a new value reaches a running process.

### Secret Propagation Delay to Running Pods

A new value in a Secret does not reach a running process by itself:

- A Secret used as an environment variable is read once, at container start, and never again.
- A Secret mounted as a volume is updated in place after the kubelet notices the change, which takes up to the kubelet sync period plus its cache delay.
- A volume mounted with `subPath` is never updated.
- CSI-mounted files update only if rotation is turned on.

Nothing restarts the Pod for you. Restart a workload by hand after a Secret change:

```console
$ kubectl rollout restart deployment/<name> -n <namespace>
```

Reloader is a controller that restarts workloads automatically when a Secret or ConfigMap they use changes. Add its chart repository:

```console
$ helm repo add stakater https://stakater.github.io/stakater-charts
```

Install Reloader, pinned to the chart version this manual checked:

```console
$ helm install reloader stakater/reloader --version 2.2.21
```

Annotate the workload, not the Secret:

- `reloader.stakater.com/auto: "true"` restarts it when any Secret or ConfigMap it references changes.
- `secret.reloader.stakater.com/reload: "<name>"` limits that to the named Secrets.
- For CSI-mounted secrets, start Reloader with `--enable-csi-integration=true` and use `secretproviderclass.reloader.stakater.com/auto: "true"`. This also needs rotation turned on in the CSI driver.

Reloader handles Deployments, StatefulSets, DaemonSets and Argo Rollouts, among others.

In a Helm chart that renders its own Secret, hash the Secret into a Pod template annotation. A changed value then changes the annotation, which triggers a normal rollout:

```yaml
  template:
    metadata:
      annotations:
        checksum/secret: {{ include (print $.Template.BasePath "/secret.yaml") . | sha256sum }}
```

The checksum works only when Helm renders the Secret. A Secret written by ESO or Sealed Secrets changes outside Helm, which is the case Reloader covers.

### Rotate a Database Password

Create a second password or a second user on the database, so both work during the change. The [Databases Field Manual](/docs/databases/) covers creating the second user. Then:

1. Write the new value where your pattern reads it: `bao kv put` or `bao kv patch` for ESO, `sops set` plus a commit for SOPS, or a re-sealed file for Sealed Secrets.
2. Wait for the Kubernetes Secret to change, or force an ESO sync.
3. Restart the consumers.
4. Check the application logs for authentication errors.
5. Drop the old password or user.

### Rotate a Registry Token

An `imagePullSecret` is read when the kubelet pulls an image. Running Pods are unaffected, and new Pods use whatever the Secret holds when they are scheduled. Generate the new credential on the registry, then render the Secret:

```console
$ kubectl create secret docker-registry regcred -n payments --docker-server=registry.example.test --docker-username=<user> --docker-password=<new-token> --docker-email=<email> --dry-run=client -o yaml
```

Seal that output with `kubeseal` or save it to a file and encrypt it with `sops encrypt -i`, then commit it. Revoke the old token after a new Pod has pulled its image with the new one.

### Rotate a TLS Key Pair

Let cert-manager renew certificates. It rewrites the Secret before expiry, and the [cert-manager Field Manual](/docs/cert_manager/) covers making each consumer pick up the renewal. For a pair you manage by hand, write a new `kubernetes.io/tls` Secret with the same name and restart or reload the consumer. Then confirm the server presents the new certificate:

```console
$ openssl s_client -connect app.example.test:443 -servername app.example.test </dev/null 2>/dev/null | openssl x509 -noout -dates
```

The `notAfter` date in the output must match the new certificate.

## Find Out Who Read a Secret

You cannot answer "who read this secret" after the fact unless something recorded it at the time. Each layer keeps its own record: the Kubernetes API server, the store, and git.

The API server audit log records every request to the API. Log Secrets at `Metadata` level only: a rule with `level: Metadata` for `resources: ["secrets"]` in group `""` records who, which verb, which Secret and when. The `Request` and `RequestResponse` levels would copy the Secret value into the log.

Turn on the audit log with these API server flags, set the same way as the encryption flags in [Encrypt Secrets in etcd](#encrypt-secrets-in-etcd):

```text
--audit-policy-file=/etc/kubernetes/audit-policy.yaml
--audit-log-path=/var/log/kubernetes/audit/audit.log
--audit-log-maxage=30
--audit-log-maxbackup=10
--audit-log-maxsize=100
```

Pull the successful named reads of one Secret out of the log. The filter matches the namespace as well as the name, because another namespace can hold a Secret with the same name, and keeps only completed `get` requests that succeeded:

```console
$ sudo jq -c 'select(.stage=="ResponseComplete" and .objectRef.resource=="secrets" and .objectRef.namespace=="<namespace>" and .objectRef.name=="db-credentials" and .verb=="get" and .responseStatus.code==200) | {t: .requestReceivedTimestamp, user: .user.username}' /var/log/kubernetes/audit/audit.log
```

A `list` or `watch` returns Secret values without naming the object, so report successful collection reads that cover the namespace separately, as potential exposure. A cluster-wide request has no namespace in its record; the request URI shows any selector:

```console
$ sudo jq -c 'select(.stage=="ResponseComplete" and .objectRef.resource=="secrets" and (.verb=="list" or .verb=="watch") and (.objectRef.namespace=="<namespace>" or .objectRef.namespace==null) and .responseStatus.code==200) | {t: .requestReceivedTimestamp, user: .user.username, verb: .verb, uri: .requestURI}' /var/log/kubernetes/audit/audit.log
```

Together these show recorded API access, not everyone who used the value. Reads from a mounted volume, a cache, or a copy taken earlier do not appear in the API audit log.

A Pod that mounts a Secret appears as the node's kubelet (`system:node:<node>`), not as the application. ESO appears as its own service account. Combine the audit log with RBAC to learn who *could* read a Secret, and with the store's audit log to learn who *did*.

An OpenBao audit entry carries the token's policies and the Kubernetes service account that logged in, so a read of `secret/data/payments/db` traces to a Pod identity. Because the log holds HMACs instead of values, use the `sys/audit-hash` endpoint to hash a known value and then search the log for that hash.

For the encrypt-in-git patterns, git history records who changed the ciphertext, and the `sops:` block records `lastmodified`. Nothing records who decrypted: anyone holding a recipient identity can decrypt a SOPS file without a trace. That is the cost of the pattern, and the reason to keep the recipient list short.

## Keep Your Own Credentials Out of Files and Shell History

Everything above delivers secrets to workloads. Your own workstation has the same problem on a smaller scale: an API token exported in `~/.zshrc`, a `.env` file with a database password beside the code, cloud keys in `~/.aws/credentials`, and passwords typed into commands that shell history keeps. Three small tools close those gaps, and they work together:

- **The 1Password CLI, `op`**, reads a value from a password manager at the moment a command needs it, so the value never sits in a file.
- **direnv** loads a project's environment variables when you enter its directory and unloads them when you leave.
- **aws-vault** keeps AWS access keys in your operating system's keychain and hands each command short-lived credentials instead of the stored keys.

The pattern matters more than the products: keep references in files, keep values in a store, and resolve the reference only for the one command that needs it. The same shape works with OpenBao, as [Initialize and Configure OpenBao](#initialize-and-configure-openbao) shows.

### Read Secrets From a Password Manager With `op`

The 1Password CLI, `op`, reads items from your 1Password vaults. These commands use version 2 of the CLI; version 1 had different subcommands, so older guides may not match. A **secret reference** names one field of one item, in the form `op://<vault>/<item>/<field>`. A reference is safe to commit and share, because it is useless without access to the vault.

Check that the CLI is installed:

```console
$ op --version
```

Sign in. With several accounts, add `--account <sign-in-address>` to choose one:

```console
$ op signin
```

List the accounts this machine knows about:

```console
$ op account list
```

Check which account the current shell is signed in to. The command fails when no session is active, which makes it a quick test at the top of a script:

```console
$ op whoami
```

List the vaults you can read:

```console
$ op vault list
```

List the items in one vault:

```console
$ op item list --vault <vault>
```

List only the titles of items that carry a tag, which is how a team marks the items one project uses:

```console
$ op item list --vault <vault> --tags <tag> --format json | jq -r '.[].title'
```

List the field names of an item without printing any value, so you can write a reference to the right field:

```console
$ op item get <item> --vault <vault> --format json | jq -r '.fields[].label'
```

Print one value. Use this to feed another command, not to read secrets on screen:

```console
$ op read 'op://<vault>/<item>/<field>'
```

Pipe a registry token straight into `docker login`, so it never appears in shell history, the process list or a file:

```console
$ op read 'op://<vault>/<item>/<field>' | docker login registry.example.test -u <user> --password-stdin
```

Compare two copies of a secret, such as the one in the vault and the one a server uses, without printing either. Take the same short fingerprint of each and compare the fingerprints. `-n` leaves off the trailing newline, which would otherwise change the hash:

```console
$ op read -n 'op://<vault>/<item>/<field>' | shasum -a 256 | cut -c1-8
```

Most tools read credentials from environment variables. Keep a file of references instead of values, one variable per line, and commit it if you like:

```text
# .env.refs
DB_PASSWORD=op://<vault>/db/password
API_TOKEN=op://<vault>/api/credential
```

Run a command with those references resolved to real values. The values exist only in that command's environment, and `op run` masks them if the command prints them:

```console
$ op run --env-file=.env.refs -- ./deploy.sh
```

Some programs read a configuration file instead. Write a template in which `{{ op://<vault>/<item>/<field> }}` marks each secret, then render the real file from it. The result holds plaintext secrets, so delete it when you are done; `op inject` asks before it overwrites an existing file:

```console
$ op inject -i config.yml.tpl -o config.yml
```

### Load Project Variables With direnv

direnv loads environment variables from a file named `.envrc` when you change into its directory, and unloads them when you leave. Each project then carries its own settings, such as which cloud profile or Terraform workspace it uses, without anything in your shell startup files.

Hook direnv into zsh, so it runs each time the prompt appears. Open a new shell afterwards; for bash, use `direnv hook bash` in `~/.bashrc`:

```console
$ echo 'eval "$(direnv hook zsh)"' >> ~/.zshrc
```

An `.envrc` is a shell script. Keep settings and secret references in it, never secret values, so it can be committed. `dotenv_if_exists` also loads a personal `.env.local` file when one exists; keep that file in `.gitignore`:

```sh
# .envrc
export AWS_PROFILE=staging
export TF_VAR_environment=staging
export DB_PASSWORD="op://<vault>/db/password"
dotenv_if_exists .env.local
```

direnv refuses to load a new or changed `.envrc` until you approve it, because the file runs as code every time you enter the directory. Read the file, then approve it:

```console
$ direnv allow
```

direnv reloads by itself when `.envrc` changes, and when a file loaded with `dotenv_if_exists` changes. Reload by hand when something else the `.envrc` depends on changed, such as a file it reads with plain shell commands:

```console
$ direnv reload
```

Show which `.envrc` is loaded and whether it is allowed:

```console
$ direnv status
```

Withdraw approval, for example after a pull changed the file and you have not read it yet:

```console
$ direnv deny
```

Run one command with a directory's environment, from a script, a CI job or a shell without the hook:

```console
$ direnv exec . ./deploy.sh
```

`op run` with no `--env-file` resolves any environment variable whose value is a secret reference, so the two tools combine. Run a plan with the project's settings and its secrets resolved for that one command:

```console
$ direnv exec . op run -- terraform plan
```

Check that a variable is set without printing it. The command prints only the length of the value, and `0` means it is empty or missing:

```console
$ direnv exec . sh -c 'echo "${#API_TOKEN}"'
```

### Run AWS Commands With aws-vault

The AWS command line and SDKs read long-lived access keys from `~/.aws/credentials` in plain text. aws-vault moves those keys into the operating system's keychain and, for each command, uses them to request temporary credentials from AWS STS (Security Token Service), the AWS service that issues short-lived credentials. The command sees only the temporary credentials, in environment variables. Profiles still live in `~/.aws/config`; [the AWS manual](/docs/aws/) explains profiles and roles.

Store a profile's access keys in the keychain. aws-vault prompts for the key ID and secret, so neither lands in shell history:

```console
$ aws-vault add <profile>
```

List profiles and whether each has stored credentials or an active session:

```console
$ aws-vault list
```

Prove which identity a profile resolves to:

```console
$ aws-vault exec <profile> -- aws sts get-caller-identity
```

Run Terraform or any other AWS tool with that profile's temporary credentials:

```console
$ aws-vault exec <profile> -- terraform plan
```

See which AWS variables aws-vault sets, by name only, without printing their values:

```console
$ aws-vault exec <profile> -- env | grep '^AWS_' | cut -d= -f1
```

Temporary credentials made without MFA (multi-factor authentication) cannot call the IAM API, so a command that manages IAM users or roles can fail under aws-vault's default session. `--no-session` skips the temporary session and passes the stored long-lived keys straight to the command. Use it only for the command that needs it, because that command then holds keys that do not expire:

```console
$ aws-vault exec <profile> --no-session -- <command>
```

Open the AWS web console signed in as the profile, in your browser:

```console
$ aws-vault login <profile>
```

## Run Without Internet Access (Air-Gapped)

An air-gapped network has no connection to the internet. Nothing in this manual needs the internet at run time, but each tool has a part that assumes it.

**Sealed Secrets** works fully offline. Fetch the certificate once with `--fetch-cert`, carry `pub-cert.pem` to the sealing machine, and seal with `--cert`. Carry the key backup out on separate media.

**SOPS with age** works fully offline. Keep identities on hardware tokens or inside the disconnected network. Never use a cloud KMS recipient in a network that cannot reach that KMS, because every file would then carry a data key that nobody inside can decrypt.

**External Secrets Operator and the CSI driver** need their images mirrored into a registry inside the network. `helm template <release> <chart> | grep 'image:'` lists the images, and the [Harbor Field Manual](/docs/harbor/) covers mirroring. They also need a store inside the network: run OpenBao there, or use the ESO `kubernetes` provider to copy from a central namespace.

**OpenBao** runs offline on Raft with a Shamir or static seal; cloud KMS seals cannot work. Snapshots cross the gap on media and restore into a cluster initialized with the same keys.

**Flux** decryption works offline once the age identity is in the cluster.

Clocks still matter. age and SOPS do not check time, but TLS does, and a network with no time source ends up with clocks that make valid certificates look expired or not yet valid.

## Failure Modes and Fixes

### A Secret Was Committed to Git

Symptom: gitleaks, a reviewer or a hosting provider's scanner reports a credential in a commit, or you notice one in a diff after pushing.

Treat the value as public from the moment it was pushed. Find every commit and file that holds it:

```console
$ gitleaks git -v .
```

Then fix it in this order:

1. Rotate the credential where it is issued, as [Rotate a Credential Without an Outage](#rotate-a-credential-without-an-outage) describes, and revoke the old value.
2. Check the store's or the service's own logs for use of the old value since the push.
3. Move the new value into your chosen pattern, so it never enters git as plain text again.
4. Optionally rewrite history with `git filter-repo`, as [Secrets in Git History](#secrets-in-git-history) describes.

Deleting the file in a new commit does not help: the old commit still holds the value.

### ExternalSecret Shows SecretSyncedError

Symptom: the ExternalSecret's `Ready` condition is `False` with reason `SecretSyncedError`, and the target Secret is missing or stale.

Read the condition message and the events. They name the layer that failed:

```console
$ kubectl describe externalsecret <name> -n <namespace>
```

Check the store next with `kubectl describe clustersecretstore <store>`. An invalid store fails every ExternalSecret that uses it. The common causes, by message:

- `permission denied` from the store: the Kubernetes auth role's `bound_service_account_names` or `bound_service_account_namespaces` does not match ESO's service account, the role's `audience` differs from the audience ESO requests, or the policy lacks `read` on `secret/data/<path>`.
- `Secret does not exist` in the ESO log, with `could not get secret data from provider` on the object: the `remoteRef.key` is wrong, or the store's `path` was written as `secret/data` instead of `secret`, so ESO doubled the segment.
- A hand-made Secret of the same name loses its extra keys: with `creationPolicy: Owner`, ESO takes the Secret over, replaces all of its data and owns it, so deleting the ExternalSecret deletes the Secret too. Use `Merge` to keep a Secret that something else manages.
- A key was removed in the store and `deletionPolicy` is `Retain`: the Secret is kept and the error is the report. Switch to `Delete` or `Merge` if you want the Secret to follow the store.
- The namespace is not allowed by the ClusterSecretStore `conditions`.

Watch the controller log while you force a sync with the `force-sync` annotation:

```console
$ kubectl logs -n external-secrets deploy/external-secrets --since=5m
```

### Sealed Secret Fails to Decrypt After a Rebuild

Symptom: after a cluster rebuild or a controller reinstall, `SealedSecret` objects exist but no Secrets appear, and the controller reports that no key could decrypt the secret.

Confirm the error:

```console
$ kubectl describe sealedsecret <name> -n <namespace>
```

If you have the key backup, apply it and restart the controller as [Back Up and Renew the Sealing Keys](#back-up-and-renew-the-sealing-keys) describes. If you have no backup, the files are lost: regenerate every credential, fetch the new certificate, and seal again. The same error without a rebuild means the name or namespace changed under `strict` scope; seal again with the correct metadata or a wider `--scope`.

### kubeseal Cannot Find the Controller

Symptom: `kubeseal --fetch-cert` or `kubeseal` without `--cert` fails with an error that it cannot fetch the certificate, often naming a service `sealed-secrets-controller` that is not found.

Causes, most likely first: the chart was installed without `fullnameOverride=sealed-secrets-controller`, so the controller has another name; the controller runs in a namespace other than `kube-system`; or your kubeconfig points at another cluster. `kubeseal` reaches the controller through its Service, so find where that Service runs and what it is called:

```console
$ kubectl get services -A | grep sealed-secrets
```

Pass the real name and namespace with `--controller-name` and `--controller-namespace`, or reinstall with the `fullnameOverride` shown in [On Kubernetes With Helm](#on-kubernetes-with-helm). Seal with `--cert pub-cert.pem` to avoid the lookup altogether.

### SOPS Cannot Find a Key

Symptom: `sops decrypt` reports that it failed to get the data key and that no age identity matched, or Flux reports a decryption failure on the Kustomization.

Print your recipient and compare it with the `recipient:` lines in the file's `sops:` block:

```console
$ age-keygen -y ~/.config/sops/age/keys.txt
```

Then fix the cause you find:

- Your recipient is not in the file: someone who can decrypt it must add you to `.sops.yaml` and run `sops updatekeys`.
- Your recipient is in the file: check `SOPS_AGE_KEY_FILE` and the default path for your operating system.
- Your identity starts `AGE-SECRET-KEY-PQ-1`: you need a SOPS build that understands post-quantum keys. Upgrade an old `sops` or Flux before you suspect the file.
- Flux fails: confirm the `sops-age` Secret exists in `flux-system` with a key named `age.agekey`, and that the file's recipients include the cluster's recipient. Then run `flux reconcile kustomization <name> --with-source`.

### OpenBao Sealed After Restart

Symptom: `bao status` shows `Sealed: true`, every client gets a sealed error, and ESO stores go `ValidationFailed`.

With a Shamir seal this is expected after every restart. Unseal with the threshold of shares, one command per share:

```console
$ bao operator unseal
```

With auto unseal, the seal backend was unreachable when the server started. Read the server log for the seal error. For a `transit` seal, confirm the sealing cluster is unsealed and the token is valid. For a `static` seal, confirm the key file is present and readable by the service user. Recovery keys do not unseal an auto-unseal cluster; fix the backend.

### OpenBao Stops Answering Requests

Symptom: the server is unsealed, but requests hang or fail with an internal error, and the server log contains `no audit backend succeeded in logging the request`.

The likely cause is a full or unwritable audit log disk, because the server refuses requests it cannot audit. Check free space where the audit log lives:

```console
$ df -h /var/log
```

Free space or rotate the log, and the server answers again. To prevent a repeat, add a second audit device so one failing device does not stop the server, and monitor the disk.

### Pod Stuck in ContainerCreating With a CSI Volume

Symptom: a Pod that mounts a CSI secrets volume stays in `ContainerCreating`.

The mount failed. The events name the provider error:

```console
$ kubectl describe pod <pod> -n <namespace>
```

Common causes: the Pod's service account is not bound by the auth role named in `roleName`, the `secretPath` lacks the `data/` segment, the provider is not installed, the `provider` field names a provider you did not install (`vault` or `openbao`), or the `SecretProviderClass` is in another namespace. The driver's own log is the `secrets-store` container of its DaemonSet Pods in `kube-system`.

### Pod Gets a Stale Secret

Symptom: the Secret in the API holds the new value, but the application still uses the old one.

Find how the Secret reaches the container, under `env` and `volumeMounts`:

```console
$ kubectl get pod <pod> -n <namespace> -o yaml
```

Then apply the matching fix:

- Environment variable: read once at start. Restart the workload, or install Reloader.
- Volume with `subPath`: never updated. Drop `subPath` or restart.
- Plain volume: wait for the kubelet sync period, then compare the file with the API object.
- CSI volume: rotation is off, or `rotationPollInterval` has not passed. The synced Secret changes only when a mounting Pod's volume is refreshed.
- ESO: `refreshInterval` is `0`, `refreshPolicy` is `CreatedOnce` or `OnChange`, or the target Secret is `immutable`. Force a sync and read the condition.
- Immutable Secret: it cannot change. Create a new one under a new name and roll the workload.

Compare what the container sees with what the API holds. Hash the decoded API value the same way:

```console
$ kubectl exec <pod> -n <namespace> -- cat <mount-path>/password | sha256sum
```

## Quick Reference

The commands an operator returns to most, by tool:

| Task | Command |
| --- | --- |
| Scan a repository for leaks | `gitleaks git -v .` |
| Decode a Secret key | `kubectl get secret <name> -o jsonpath='{.data.<key>}' \| base64 -d` |
| Check Secret access | `kubectl auth can-i get secrets -n <namespace> --as=<subject>` |
| Re-encrypt etcd after a key change | `kubectl get secrets -A -o json \| kubectl replace -f -` |
| Restart after a Secret change | `kubectl rollout restart deployment/<name> -n <namespace>` |
| Deploy Sealed Secrets | `helm install sealed-secrets sealed-secrets/sealed-secrets --version 2.22.0 -n kube-system --set-string fullnameOverride=sealed-secrets-controller` |
| Fetch the sealing certificate | `kubeseal --fetch-cert > pub-cert.pem` |
| Seal a manifest | `kubeseal --cert pub-cert.pem --format yaml < secret.yaml` |
| Re-encrypt with the newest key | `kubeseal --re-encrypt < old.yaml > new.yaml` |
| Back up sealing keys | `kubectl get secret -n kube-system -l sealedsecrets.bitnami.com/sealed-secrets-key -o yaml` |
| New age identity, print its recipient | `age-keygen -o keys.txt`, `age-keygen -y keys.txt` |
| Encrypt or edit in place | `sops encrypt -i <file>`, `sops edit <file>` |
| Sync recipients, rotate data key | `sops updatekeys <file>`, `sops rotate -i <file>` |
| Run a command with decrypted variables | `sops exec-env <file> '<command>'` |
| Is this file encrypted? | `sops filestatus <file>` |
| Encrypt and decrypt any file | `age -r <recipient> -o <file>.age <file>`, `age -d -i keys.txt -o <file> <file>.age` |
| Encrypt with a passphrase | `age -p -o <file>.age <file>` |
| Check the 1Password session | `op whoami` |
| Read one secret into a command | `op read 'op://<vault>/<item>/<field>'` |
| Run with references resolved | `op run --env-file=<file> -- <command>` |
| Render a config from a template | `op inject -i <template> -o <file>` |
| Approve a project's `.envrc` | `direnv allow` |
| Run with a project's environment | `direnv exec . <command>` |
| Store AWS keys in the keychain | `aws-vault add <profile>` |
| Run with temporary AWS credentials | `aws-vault exec <profile> -- <command>` |
| Install with SOPS-encrypted values (helm-secrets) | `helm upgrade <release> <chart> -f secrets://<file>` |
| Deploy ESO | `helm install external-secrets external-secrets/external-secrets --version 2.15.0 -n external-secrets --create-namespace -f values.yaml` |
| Check an ESO store | `kubectl describe clustersecretstore <name>` |
| Force an ESO refresh | `kubectl annotate es <name> force-sync=$(date +%s) --overwrite` |
| Deploy OpenBao (Kubernetes) | `helm install bao openbao/openbao --version 0.30.8 -n openbao --create-namespace -f values.yaml` |
| Deploy OpenBao (Compose lab) | `docker compose up -d` (dev mode; never expose it) |
| Initialize OpenBao | `bao operator init -key-shares=5 -key-threshold=3` |
| Unseal and check | `bao operator unseal`, `bao status` |
| Write and read KV | `bao kv put -mount=secret <path> <key>=<value>`, `bao kv get -mount=secret <path>` |
| Roll back a KV entry | `bao kv rollback -mount=secret -version=<n> <path>` |
| Snapshot | `bao operator raft snapshot save <file>` |
| Deploy the CSI driver | `helm install csi-secrets-store secrets-store-csi-driver/secrets-store-csi-driver --version 1.6.2 -n kube-system --set syncSecret.enabled=true --set enableSecretRotation=true --set rotationPollInterval=2m` |
| Deploy Reloader | `helm install reloader stakater/reloader --version 2.2.21` |

Settings to remember:

| Setting | Value |
| --- | --- |
| Encryption at rest provider | `kms` v2, or `secretbox`; never `identity` first |
| Secret size limit | 1 MiB |
| Sealed Secrets key renewal | Every 30 days |
| ESO `refreshInterval` default | `1h` |
| CSI rotation and Secret sync | Off unless turned on at install |
| API server audit level for Secrets | `Metadata` |

## Sources

- [Kubernetes Secrets](https://kubernetes.io/docs/concepts/configuration/secret/) (Secret types, size limit, immutability, update propagation)
- [Encrypting Confidential Data at Rest](https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/) (providers and their ratings, EncryptionConfiguration, key rotation, etcd verification)
- [Kubernetes auditing](https://kubernetes.io/docs/tasks/debug/debug-cluster/audit/) (audit policy, API server flags, audit event stages and fields)
- [Sealed Secrets](https://github.com/bitnami/sealed-secrets) (README, controller flags, Helm repository address; v0.41.2, 2026-10-26)
- [Sealed Secrets v0.41.2 release](https://github.com/bitnami/sealed-secrets/releases/tag/v0.41.2) (`controller.yaml` manifest install, `kubeseal` client install)
- [`sealed-secrets/sealed-secrets` on Artifact Hub](https://artifacthub.io/packages/helm/sealed-secrets/sealed-secrets) (the official chart)
- [SOPS documentation](https://getsops.io/docs/) and [SOPS repository](https://github.com/getsops/sops) (usage, configuration, key groups, post-quantum age keys; v3.13.3, 2026-07-23)
- [age](https://github.com/FiloSottile/age) and [age v1.4.0 release notes](https://github.com/FiloSottile/age/releases/tag/v1.4.0) (post-quantum default keys, `age-keygen -pq=false`; 2026-12-01)
- [Ansible Vault guide](https://docs.ansible.com/projects/ansible/latest/vault_guide/vault.html) (file and single-value encryption, vault passwords, `rekey`)
- [helm-secrets](https://github.com/jkroepke/helm-secrets), its [installation page](https://github.com/jkroepke/helm-secrets/wiki/Installation) and [releases](https://github.com/jkroepke/helm-secrets/releases) (decrypting values files with `secrets://`, the three signed Helm 4 plugins, v4.7.11 of 2026-11-12)
- [Vault Agent templates](https://developer.hashicorp.com/vault/docs/agent-and-proxy/agent/template) (`static_secret_render_interval` default of 5 minutes and renewal of leased secrets)
- [Flux SOPS guide](https://fluxcd.io/flux/guides/mozilla-sops/) (age key Secret, Kustomization decryption)
- [Argo CD secret management](https://argo-cd.readthedocs.io/en/stable/operator-manual/secret-management/) and [KSOPS](https://github.com/viaduct-ai/kustomize-sops) (destination-cluster tools, why plugins expose secrets through the repo server and Redis, KSOPS generator)
- [External Secrets Operator](https://external-secrets.io/latest/) (installation, ExternalSecret, stores, Vault and Kubernetes providers, refresh and creation policies; v2.15.0, 2026-11-10)
- [`external-secrets/external-secrets` on Artifact Hub](https://artifacthub.io/packages/helm/external-secrets-operator/external-secrets) (the official chart)
- [OpenBao documentation](https://openbao.org/docs/) and [releases](https://github.com/openbao/openbao/releases) (server, operator, kv, policies, Kubernetes auth, audit, raft, seals, agent; v2.7.3, 2026-11-19)
- [Vault documentation](https://developer.hashicorp.com/vault/docs) (Kubernetes auth roles and audience, CSI provider installation and parameters, agent injector annotations; 2.2.2, 2026-11-12)
- [OpenBao Helm chart](https://github.com/openbao/openbao-helm) (chart repository and values; the 0.30.8 `values.yaml` default Raft configuration without `retry_join`, and the `<release>-openbao` naming)
- [`bao operator raft`](https://openbao.org/docs/commands/operator/raft/) (`join` and `list-peers`)
- [Projected volumes](https://kubernetes.io/docs/concepts/storage/projected-volumes/) (`serviceAccountToken` with `audience` and `expirationSeconds`)
- [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/) (published ports bind to all host addresses unless you give `127.0.0.1`)
- [Helm storage backends](https://helm.sh/docs/topics/advanced/#storage-backends) (release records hold the chart and values)
- [Vault Helm chart](https://github.com/hashicorp/vault-helm) (`server.enabled`, `injector.enabled` and `csi.enabled` values)
- [OpenBao CSI provider](https://github.com/openbao/openbao-csi-provider) (the `openbao` provider name and its accepted parameters)
- [Secrets Store CSI Driver](https://secrets-store-csi-driver.sigs.k8s.io/) (Helm and YAML installation, rotation, sync as Kubernetes Secret, troubleshooting; v1.6.2, 2026-11-05)
- [`secrets-store-csi-driver/secrets-store-csi-driver` on Artifact Hub](https://artifacthub.io/packages/helm/secrets-store-csi-driver/secrets-store-csi-driver) (the official chart)
- [Reloader](https://github.com/stakater/Reloader) (annotations, CSI integration flag, installation; v1.4.25, 2026-11-20)
- [1Password CLI reference](https://www.1password.dev/cli/reference) and [secret references](https://www.1password.dev/cli/secret-references) (`op signin`, `op item`, `op read`, `op run`, `op inject` and the `op://` syntax)
- [direnv](https://direnv.net/) and its [stdlib](https://direnv.net/man/direnv-stdlib.1.html) (`allow`, `exec`, the shell hook and `dotenv_if_exists`)
- [aws-vault](https://github.com/ByteNess/aws-vault), the repository Homebrew installs from (`add`, `list`, `exec`, `--no-session` and `login`)
- [AWS STS GetSessionToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetSessionToken.html) (session credentials without MFA cannot call the IAM API)
- [gitleaks](https://github.com/gitleaks/gitleaks) and [git-filter-repo](https://github.com/newren/git-filter-repo) (history scanning and rewriting)
- [Docker build secrets](https://docs.docker.com/build/building/secrets/) (BuildKit secret mounts)
