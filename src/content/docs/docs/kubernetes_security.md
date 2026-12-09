---
title: "Kubernetes RBAC and Pod Security Field Manual"
description: "Who may do what, and what a pod may do: authentication, RBAC, service accounts, Pod Security Admission, NetworkPolicy, audit logging and control plane hardening, by command."
sidebar:
  label: "Kubernetes Security"
  order: 3
---

Download the [Kubernetes Security PDF](/field-manuals/kubernetes_security.pdf) for offline use, the [EPUB](/field-manuals/epub/kubernetes_security.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubernetes-rbac-and-pod-security-field-manual).

## About This Manual

This manual covers the two questions a Kubernetes cluster answers on every request: who may do what, and what a pod may do once it runs. It covers authentication, RBAC, service accounts, Pod Security Admission, the `securityContext` fields that matter, NetworkPolicy, quotas, audit logging, control plane hardening, the CIS Kubernetes Benchmark with kube-bench, and where image policy plugs in. It assumes you can already read pods and namespaces with `kubectl`, as taught in [the Kubernetes manual](/docs/kubernetes/). etcd operation and backup belong to [the etcd manual](/docs/etcd/), Secret handling to [the Secrets manual](/docs/secrets/), node operating system hardening to [the Linux Hardening manual](/docs/linux_hardening/), and policy engines to [the Kyverno manual](/docs/kyverno/).

It was written against **Kubernetes v1.37**; the newest patch on 2026-12-09 is v1.37.4, released 2026-12-08, and the supported release lines on that date are v1.35, v1.36 and v1.37. The kube-bench chapter uses kube-bench v0.17.0, released 2026-11-30. Every command, field and configuration key was checked against the official Kubernetes documentation, the Kubernetes source for v1.37.4 and the kube-bench repository on 2026-12-09, and version-dependent behavior is flagged inline.

## What It Is

Kubernetes security is a set of layers, each answering one question. The API server checks every request: who is asking, whether that identity may do this, and whether the object it sends is acceptable. Once a pod runs, the kubelet and the container runtime enforce what the pod may do on the node, and the network plugin enforces whom it may talk to. Everything rests on the control plane itself: whoever can read etcd or holds the cluster CA owns the cluster, whatever RBAC says.

| Layer | Question | Controls In This Manual |
| --- | --- | --- |
| Authentication | Who is calling? | Certificates, OIDC, service account tokens |
| Authorization | May this identity do this? | RBAC |
| Admission | Is this object acceptable? | Pod Security Admission, quotas, ValidatingAdmissionPolicy, webhooks |
| Runtime | What may the container do on the node? | `securityContext`, seccomp, capabilities |
| Network | Whom may the pod reach? | NetworkPolicy |
| Record | What happened? | Audit logging |
| Foundation | Who can bypass all of the above? | etcd access, encryption at rest, certificates, API server and kubelet flags |

The shape of every job in this manual: find out which layer refused or allowed the request, grant the smallest permission that fixes it, and prove the result with a read-only check before you walk away.

### The Request Path

Every API request passes three gates in order: authentication, authorization, admission. Knowing which gate rejected you saves most of a troubleshooting session, because each gate has its own error, its own configuration and its own fix.

| Gate | Question It Answers | Error You See |
| --- | --- | --- |
| Authentication | Who are you? | `401 Unauthorized` |
| Authorization | May this identity do this verb on this resource? | `403 Forbidden` |
| Admission | Is the object acceptable, and should it be changed first? | `403 Forbidden` or a validation error from a named plugin |

Authentication runs a chain of authenticators (client certificates, bearer tokens, OIDC, webhooks). The first one that succeeds wins and attaches a username, a UID, groups, and extra fields to the request. Every authenticated request also joins the group `system:authenticated`. A request no authenticator claims becomes `system:anonymous` in group `system:unauthenticated` if anonymous access is on, which it is by default.

Authorization runs the authorizers named in `--authorization-mode` in order, commonly `Node,RBAC`. The first authorizer to allow or deny decides. If none has an opinion, the request is denied. Authorization checks only the user, groups, extra fields, verb, API group, resource, subresource, namespace, and resource name; it never looks inside the object body.

Admission runs only for requests that create, update, delete, or connect. Reads skip it. Mutating plugins run first (defaults, injected tokens, image policy rewrites), then validating plugins (PodSecurity, ResourceQuota, your webhooks and CEL policies). One rejection anywhere fails the request.

Ask the server who it thinks you are:

```console
$ kubectl auth whoami
```

:::note
The v1.37 reference still labels `kubectl auth whoami` experimental. The answer comes from the stable `authentication.k8s.io/v1` SelfSubjectReview API, so the output shape may change but the facts do not.
:::

In v1.37 the default admission plugins include `NamespaceLifecycle`, `LimitRanger`, `ServiceAccount`, `PodSecurity`, `ResourceQuota`, `MutatingAdmissionPolicy`, `ValidatingAdmissionPolicy` and the two webhook plugins; the `--enable-admission-plugins` entry in the kube-apiserver reference lists them all. `--enable-admission-plugins` adds plugins to that default set. On a kubeadm control plane node, read what the API server was given:

```console
$ sudo grep admission /etc/kubernetes/manifests/kube-apiserver.yaml
```

## Authentication

Kubernetes has no User object. Humans arrive with a certificate, an OIDC token, or a token a webhook can validate, and the API server trusts whatever name the credential carries. Workloads arrive with service account tokens, the one identity type Kubernetes manages itself.

### Client Certificates

The API server trusts any certificate signed by the CA in `--client-ca-file`. The certificate's Common Name becomes the username and each Organization becomes a group. There is no revocation list: a leaked certificate stays valid until it expires or the CA rotates. Keep certificate lifetimes short and reserve certificates for break-glass and bootstrap use.

Read the identity inside a kubeconfig's client certificate:

```console
$ kubectl config view --raw -o jsonpath='{.users[0].user.client-certificate-data}' | base64 -d | openssl x509 -noout -subject -enddate
```

:::caution
A certificate whose Organization is `system:masters` bypasses RBAC entirely and bypasses any authorization webhook. Nothing you do in RBAC can remove that access. Treat such files as root credentials.
:::

### OIDC

With OIDC, your identity provider issues an ID token, kubectl presents it as a bearer token, and the API server validates the signature against the issuer's keys. Users and groups then live in the identity provider, where they can be disabled in one place. Two configuration styles exist. The flag style:

```text
--oidc-issuer-url=https://idp.example.test/realms/platform
--oidc-client-id=kubernetes
--oidc-username-claim=email
--oidc-username-prefix=oidc:
--oidc-groups-claim=groups
--oidc-groups-prefix=oidc:
--oidc-ca-file=/etc/kubernetes/pki/idp-ca.crt
```

The structured style, which replaces every `--oidc-*` flag and supports several issuers:

```yaml
apiVersion: apiserver.config.k8s.io/v1
kind: AuthenticationConfiguration
jwt:
- issuer:
    url: https://idp.example.test/realms/platform
    audiences:
    - kubernetes
  claimMappings:
    username:
      claim: email
      prefix: "oidc:"
    groups:
      claim: groups
      prefix: "oidc:"
```

Point the API server at the file with `--authentication-config=<path>`. The flag is mutually exclusive with the `--oidc-*` flags. Always set a prefix: without one, a group claim of `system:masters` from a misconfigured identity provider becomes cluster root.

### Service Account Tokens

Since v1.22 the kubelet obtains each pod's token through the TokenRequest API and mounts it as a projected volume at `/var/run/secrets/kubernetes.io/serviceaccount/token`. These are *bound tokens*: bound to an audience, to an expiry, and to the pod object, so a token copied out of a deleted pod stops working. The kubelet refreshes the file when it is older than 80 percent of its lifetime or older than 24 hours; applications must reread the file instead of caching it at startup.

Request a token by hand for testing:

```console
$ kubectl create token <serviceaccount> -n <namespace> --duration 10m
```

Request a token for a different audience, such as an external secrets store:

```console
$ kubectl create token <serviceaccount> -n <namespace> --audience https://vault.example.test
```

Bind a hand-issued token to a Secret so it dies when the Secret does:

```console
$ kubectl create token <serviceaccount> --bound-object-kind Secret --bound-object-name <secret>
```

The legacy long-lived token, a Secret of type `kubernetes.io/service-account-token` carrying the annotation `kubernetes.io/service-account.name`, still works when you create it by hand. Avoid it; it never expires and it survives the pod that used it.

### Impersonation

A user holding the `impersonate` verb can act as another user, group, or service account by sending `Impersonate-User`, `Impersonate-Group`, and `Impersonate-Uid` headers. kubectl exposes them as `--as`, `--as-group`, and `--as-uid`. Impersonation is the right way for an administrator to work day to day: hold a low-privilege account, impersonate `cluster-admin` only when a task needs it, and the audit log records both identities.

Run one command as another identity:

```console
$ kubectl get pods -n <namespace> --as=<user> --as-group=<group>
```

## RBAC

RBAC grants permissions through four objects in the `rbac.authorization.k8s.io/v1` API group. A Role lists rules inside one namespace; a ClusterRole lists rules for the whole cluster or for cluster-scoped resources. A RoleBinding attaches a Role or a ClusterRole to subjects within one namespace; a ClusterRoleBinding attaches a ClusterRole everywhere. Permissions are purely additive. There are no deny rules, so the only way to take access away is to remove the binding.

### Roles and Rules

A rule names API groups, resources, and verbs. The empty string `""` is the core API group (pods, secrets, configmaps, services, namespaces, nodes).

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: payments
  name: pod-reader
rules:
- apiGroups: [""]                       # <1>
  resources: ["pods", "pods/log"]       # <2>
  verbs: ["get", "list", "watch"]       # <3>
- apiGroups: ["apps"]
  resources: ["deployments"]
  resourceNames: ["api"]                # <4>
  verbs: ["get", "patch"]
```

- `<1>` The core group. Named groups such as `apps`, `batch`, and `networking.k8s.io` go here by name.
- `<2>` A subresource is written `resource/subresource`. Logs, exec, portforward, status, and scale are all subresources with their own grant.
- `<3>` `get`, `list`, and `watch` return the same data; granting one of them on `secrets` grants the contents.
- `<4>` `resourceNames` narrows a rule to named objects. It cannot narrow `create` or `deletecollection`, because the name is unknown when the request is authorized.

Authorization sees a verb, not an HTTP method. The API server maps each request to one:

| HTTP Method | Request Verb | Note |
| --- | --- | --- |
| `POST` | `create` | Cannot be limited by `resourceNames` |
| `GET`, `HEAD` on one object | `get` | Returns the full object |
| `GET` on a collection | `list` | Returns full objects, including Secret data |
| `GET` with `watch=true` | `watch` | Same data exposure as `list` |
| `PUT` | `update` | Whole object |
| `PATCH` | `patch` | Partial object |
| `DELETE` on one object | `delete` | Not applicable |
| `DELETE` on a collection | `deletecollection` | Cannot be limited by `resourceNames` |

Create the same Role from the command line:

```console
$ kubectl create role pod-reader --verb=get,list,watch --resource=pods,pods/log -n payments
```

Create a ClusterRole for a resource in a named API group, using the `resource.group` form:

```console
$ kubectl create clusterrole deployment-viewer --verb=get,list,watch --resource=deployments.apps
```

Grant a non-resource URL, which only a ClusterRole can do:

```console
$ kubectl create clusterrole metrics-reader --verb=get --non-resource-url=/metrics
```

:::caution
A wildcard `*` in `verbs`, `resources`, or `apiGroups` grants every matching item that exists today and every one added by a future upgrade or CRD install. Write explicit lists.
:::

### Bindings

A binding joins subjects to one role. Subjects are `User` and `Group` names exactly as the authenticator produced them, or a `ServiceAccount` by namespace and name. The `roleRef` is immutable: to point a binding at a different role you delete and recreate it.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: pod-reader
  namespace: payments
subjects:
- kind: User
  name: oidc:ana@example.test          # <1>
  apiGroup: rbac.authorization.k8s.io
- kind: Group
  name: oidc:payments-oncall
  apiGroup: rbac.authorization.k8s.io
- kind: ServiceAccount
  name: api
  namespace: payments                  # <2>
roleRef:
  kind: Role                           # <3>
  name: pod-reader
  apiGroup: rbac.authorization.k8s.io
```

- `<1>` Usernames are case sensitive and include any prefix the authenticator added.
- `<2>` A ServiceAccount subject carries its own namespace; the binding may live elsewhere.
- `<3>` A RoleBinding may reference a Role in its namespace or a ClusterRole; the ClusterRole's rules then apply only in this namespace.

Bind a built-in ClusterRole inside one namespace:

```console
$ kubectl create rolebinding ana-edit --clusterrole=edit --user=oidc:ana@example.test -n payments
```

Bind a Role to a service account in the same namespace:

```console
$ kubectl create rolebinding api-pod-reader --role=pod-reader --serviceaccount=payments:api -n payments
```

Grant read-only access to every service account in a namespace, cluster wide:

```console
$ kubectl create clusterrolebinding qa-view --clusterrole=view --group=system:serviceaccounts:qa
```

Apply RBAC manifests with rule-aware merging instead of `kubectl apply`:

```console
$ kubectl auth reconcile -f rbac.yaml
```

Make the manifest authoritative, removing rules and subjects it no longer lists:

```console
$ kubectl auth reconcile -f rbac.yaml --remove-extra-permissions --remove-extra-subjects
```

Preview a reconcile without changing anything; `reconcile` supports only the client dry run, which still reads the live objects and lists the rules it would add:

```console
$ kubectl auth reconcile -f rbac.yaml --dry-run=client
```

### Default ClusterRoles

Four user-facing ClusterRoles ship with every cluster. Bind `admin`, `edit`, and `view` with RoleBindings; bind `cluster-admin` almost never.

| ClusterRole | What It Grants |
| --- | --- |
| `cluster-admin` | Everything, everywhere. Bound by default to the group `system:masters` through a ClusterRoleBinding. |
| `admin` | Full control inside a namespace, including Roles and RoleBindings. Cannot change the namespace itself or its ResourceQuota. |
| `edit` | Read and write most objects in a namespace, including Secrets. Cannot see or change Roles and RoleBindings. |
| `view` | Read most objects in a namespace. Cannot read Secrets, Roles, or RoleBindings. |

`admin`, `edit`, and `view` are aggregated ClusterRoles: the controller fills their rules from every ClusterRole carrying the matching label, which is how CRDs join them.

Extend `view` to a custom resource by labeling a ClusterRole:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: view-backups
  labels:
    rbac.authorization.k8s.io/aggregate-to-view: "true"
rules:
- apiGroups: ["backup.example.test"]
  resources: ["backups"]
  verbs: ["get", "list", "watch"]
```

Create your own aggregate ClusterRole, whose rules the control plane fills in:

```console
$ kubectl create clusterrole monitoring --aggregation-rule="rbac.example.test/aggregate-to-monitoring=true"
```

### The Dangerous Verbs

Some grants are worth more than they look. Each of the following turns into cluster-admin in one or two steps, so audit them by name.

| Grant | Why It Escalates |
| --- | --- |
| `escalate` on `roles` or `clusterroles` | Lets the holder write a role containing permissions they do not have. Without it, RBAC refuses the write. |
| `bind` on `roles` or `clusterroles` | Lets the holder bind a role they do not hold, including `cluster-admin`. |
| `impersonate` on `users`, `groups`, or `serviceaccounts` | Lets the holder become anyone they may impersonate, including members of `system:masters`. |
| `create` on `pods` or any workload resource | A pod can mount any Secret in the namespace and run as any service account there; a privileged pod owns the node. |
| `get`, `list`, or `watch` on `secrets` | All three return the Secret contents, including service account tokens. |
| `create` on `serviceaccounts/token` | Mints a token for any existing service account in scope. |
| Any access to `nodes/proxy`, including `get` | Reaches the kubelet API directly: logs, exec and attach on every pod on the node, bypassing audit and admission. `get` is not read-only here. |
| `create` on `persistentvolumes` | A `hostPath` PersistentVolume exposes the node filesystem. |
| `create` on `certificatesigningrequests` plus `update` on `certificatesigningrequests/approval` | Issues client certificates for any username, including system components. |
| write on `mutatingwebhookconfigurations` or `validatingwebhookconfigurations` | Reads, and for mutating webhooks rewrites, every admitted object. |
| `patch` on `namespaces` | Changes the Pod Security labels and NetworkPolicy selector labels on the namespace. |

Grant `bind` and `escalate` only when they are narrowed to specific roles:

```yaml
rules:
- apiGroups: ["rbac.authorization.k8s.io"]
  resources: ["clusterroles"]
  verbs: ["bind", "escalate"]
  resourceNames: ["admin", "edit", "view"]
```

## Auditing Who Can Do What

A few commands answer most access questions. The SelfSubjectAccessReview behind `kubectl auth can-i` evaluates the real authorizer chain, so the answer includes webhooks and Node authorization, not only RBAC.

Ask whether you may do one thing:

```console
$ kubectl auth can-i create deployments -n <namespace>
```

Ask about a subresource:

```console
$ kubectl auth can-i get pods --subresource=log -n <namespace>
```

Ask whether you are a cluster superuser (`*` on `*`):

```console
$ kubectl auth can-i '*' '*'
```

Ask on behalf of a service account, which requires `impersonate` on `serviceaccounts`:

```console
$ kubectl auth can-i list secrets --as=system:serviceaccount:<namespace>:<serviceaccount> -n <namespace>
```

Ask on behalf of a human, with their groups:

```console
$ kubectl auth can-i delete nodes --as=<user> --as-group=<group>
```

List everything a subject may do in a namespace:

```console
$ kubectl auth can-i --list --as=<user> -n <namespace>
```

Use the exit code in a script instead of parsing `yes` and `no`:

```console
$ kubectl auth can-i create pods -n <namespace> --quiet
```

Find every ClusterRoleBinding that grants `cluster-admin`, with its subjects:

```console
$ kubectl get clusterrolebindings -o jsonpath='{range .items[?(@.roleRef.name=="cluster-admin")]}{.metadata.name}{"\t"}{.subjects}{"\n"}{end}'
```

Find every binding, in every namespace, that names a given subject:

```console
$ kubectl get rolebindings,clusterrolebindings -A -o jsonpath='{range .items[?(@.subjects[*].name=="<name>")]}{.kind}{"\t"}{.metadata.namespace}{"\t"}{.metadata.name}{"\n"}{end}'
```

List ClusterRoles with their verbs, then read the output for `*`:

```console
$ kubectl get clusterroles -o custom-columns='NAME:.metadata.name,VERBS:.rules[*].verbs'
```

Find bindings that grant anything to unauthenticated callers:

```console
$ kubectl get clusterrolebindings -o jsonpath='{range .items[?(@.subjects[*].name=="system:unauthenticated")]}{.metadata.name}{"\n"}{end}'
```

Read the rules of a ClusterRole as a table:

```console
$ kubectl describe clusterrole <name>
```

:::tip
Review bindings on a schedule, not only after incidents. A deleted user's bindings stay behind, and a new account created under the same name inherits them.
:::

## Service Accounts

Every namespace gets a `default` service account, every pod without `serviceAccountName` uses it, and by default every pod receives its token. The result is that most pods carry an API credential they never use. Done right, a service account is created per workload, mounted only where needed, and bound to the smallest Role that lets the workload run.

Create a service account with automount off:

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: api
  namespace: payments
automountServiceAccountToken: false
```

Turn automount off for the namespace's `default` account, so pods that forgot to pick one get nothing:

```console
$ kubectl patch serviceaccount default -n <namespace> -p '{"automountServiceAccountToken": false}'
```

Name the service account in the pod and, for the pods that do not call the API, keep the token out:

```yaml
spec:
  serviceAccountName: api
  automountServiceAccountToken: false
```

The pod setting wins over the service account setting, so a workload that needs the API sets `automountServiceAccountToken: true` on its own pod and leaves the account default at `false`.

Mount a token with a short lifetime and a specific audience when the workload talks to something other than the API server:

```yaml
spec:
  serviceAccountName: api
  automountServiceAccountToken: false
  containers:
  - name: api
    image: registry.example.test/api:1.4.2
    volumeMounts:
    - name: vault-token
      mountPath: /var/run/secrets/tokens
      readOnly: true
  volumes:
  - name: vault-token
    projected:
      sources:
      - serviceAccountToken:
          path: vault-token          # <1>
          expirationSeconds: 3600    # <2>
          audience: vault            # <3>
```

- `<1>` File name under the mount path.
- `<2>` Requested lifetime; the kubelet rotates the file before it expires.
- `<3>` The receiving service must check this audience, so a token stolen from here is useless against the API server.

Confirm which service account a running pod uses:

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.serviceAccountName}{"\n"}'
```

Confirm whether a token was mounted:

```console
$ kubectl exec <pod> -n <namespace> -- ls /var/run/secrets/kubernetes.io/serviceaccount
```

Check what the pod's identity may do before you ship it:

```console
$ kubectl auth can-i --list --as=system:serviceaccount:<namespace>:<serviceaccount> -n <namespace>
```

Find legacy long-lived token Secrets. Kubernetes stopped creating them automatically in v1.24, so any you find were created by hand or survive from an older cluster:

```console
$ kubectl get secrets -A --field-selector type=kubernetes.io/service-account-token
```

## Pod Security Standards and Admission

The *Pod Security Standards* define three profiles. *Pod Security Admission* is the built-in validating plugin, `PodSecurity`, that enforces a profile per namespace from labels. It has been generally available since v1.25 and replaces PodSecurityPolicy.

| Profile | What It Forbids |
| --- | --- |
| `privileged` | Nothing. For system agents run by trusted operators (CNI, storage, node monitoring). |
| `baseline` | Known privilege escalations: host namespaces, privileged containers, `hostPath`, host ports, the `host` field in probes and lifecycle hooks (v1.34 and later), non-default `procMount`, `Unconfined` seccomp, capabilities beyond a safe list, unsafe sysctls, disabling AppArmor, and custom SELinux users, roles or types. |
| `restricted` | Everything in `baseline`, plus: volume types limited to configMap, csi, downwardAPI, emptyDir, ephemeral, persistentVolumeClaim, projected, and secret; `allowPrivilegeEscalation` must be `false`; `runAsNonRoot` must be `true`; `runAsUser` must not be `0`; seccomp must be set to `RuntimeDefault` or `Localhost`; capabilities must drop `ALL` and may add only `NET_BIND_SERVICE`. |

### Namespace Labels

Each namespace carries up to three modes, each with an optional pinned version.

| Mode | Effect |
| --- | --- |
| `enforce` | Violating pods are rejected. Applies only to Pod objects, not to the Deployment or Job that creates them. |
| `audit` | Violations are allowed and recorded as an annotation on the audit event. Applies to pods and to workload templates. |
| `warn` | Violations are allowed and returned to the client as a warning. Applies to pods and to workload templates. When you set `enforce` and leave `warn` unset, `warn` defaults to the enforce level. |

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: payments
  labels:
    pod-security.kubernetes.io/enforce: baseline
    pod-security.kubernetes.io/enforce-version: v1.37   # <1>
    pod-security.kubernetes.io/audit: restricted         # <2>
    pod-security.kubernetes.io/audit-version: v1.37
    pod-security.kubernetes.io/warn: restricted
    pod-security.kubernetes.io/warn-version: v1.37
```

- `<1>` Pin the profile definition to a minor version so an upgrade that tightens the standard does not reject running workloads. `latest` floats.
- `<2>` Audit and warn at the level you want to enforce next; enforce one level below until the warnings are gone.

:::danger
Because `enforce` ignores Deployments, a Deployment whose template violates the profile is accepted and then creates no pods. The failure appears as `FailedCreate` events on its ReplicaSet. At `kubectl apply` the author sees only a `Warning: would violate PodSecurity` line, which scripts and CI logs bury, and none at all if someone set `warn` to a looser level than `enforce`. Keep `warn` at least as strict as `enforce`, and check ReplicaSet events after every rollout to a newly enforced namespace.
:::

### Roll Out a Profile Without Breaking Workloads

Dry-run the label change against every existing pod; the server returns one warning per pod that would be rejected and persists nothing:

```console
$ kubectl label --dry-run=server --overwrite ns <namespace> pod-security.kubernetes.io/enforce=restricted
```

Dry-run across every namespace at once:

```console
$ kubectl label --dry-run=server --overwrite ns --all pod-security.kubernetes.io/enforce=baseline
```

Turn on `warn` and `audit` everywhere first, with no `enforce`:

```console
$ kubectl label --overwrite ns --all pod-security.kubernetes.io/audit=baseline pod-security.kubernetes.io/warn=baseline
```

List namespaces that still have no enforce level:

```console
$ kubectl get namespaces --selector='!pod-security.kubernetes.io/enforce'
```

Enforce on one namespace, pinned:

```console
$ kubectl label --overwrite ns <namespace> pod-security.kubernetes.io/enforce=restricted pod-security.kubernetes.io/enforce-version=v1.37
```

Read the labels back:

```console
$ kubectl get ns <namespace> --show-labels
```

### Cluster Defaults and Exemptions

Namespaces without labels fall back to the defaults in the admission configuration file, passed with `--admission-control-config-file`. Exemptions skip every mode for the listed users, runtime classes, or namespaces.

```yaml
apiVersion: apiserver.config.k8s.io/v1
kind: AdmissionConfiguration
plugins:
- name: PodSecurity
  configuration:
    apiVersion: pod-security.admission.config.k8s.io/v1
    kind: PodSecurityConfiguration
    defaults:
      enforce: "baseline"
      enforce-version: "v1.37"
      audit: "restricted"
      audit-version: "v1.37"
      warn: "restricted"
      warn-version: "v1.37"
    exemptions:
      usernames: []
      runtimeClasses: []
      namespaces: ["kube-system"]
```

:::caution
Do not exempt controller service accounts such as `system:serviceaccount:kube-system:replicaset-controller`. Exempting the controller exempts every user who can create a Deployment, which is everyone with `edit`.
:::

## Security Context Fields

The `securityContext` block is where a manifest states what a container may do. These are the fields the `restricted` profile checks, which makes them the fields to set on every workload you write. Pod-level fields apply to all containers; container-level fields override them, and some exist only at one level.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: api
spec:
  securityContext:                          # <1>
    runAsNonRoot: true
    runAsUser: 10001
    runAsGroup: 10001
    fsGroup: 10001
    seccompProfile:
      type: RuntimeDefault
  containers:
  - name: api
    image: registry.example.test/api:1.4.2
    securityContext:                        # <2>
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
    volumeMounts:
    - name: tmp
      mountPath: /tmp
  volumes:
  - name: tmp
    emptyDir: {}                            # <3>
```

- `<1>` Pod level: `runAsNonRoot`, `runAsUser`, `runAsGroup`, `fsGroup`, `seccompProfile`, `seLinuxOptions`, `appArmorProfile`, `sysctls`, `supplementalGroups`. Only `fsGroup`, `sysctls`, and the supplemental group fields are pod-only.
- `<2>` Container level only: `allowPrivilegeEscalation`, `readOnlyRootFilesystem`, `capabilities`, `privileged`, `procMount`.
- `<3>` A read-only root filesystem breaks any process that writes to `/tmp` or a cache path; give it an `emptyDir` there.

| Field | What It Does |
| --- | --- |
| `runAsNonRoot: true` | The kubelet refuses to start a container whose image would run as UID 0. Combine with `runAsUser` when the image leaves the user unset. |
| `runAsUser`, `runAsGroup` | Fix the UID and GID regardless of the image's `USER` line. |
| `allowPrivilegeEscalation: false` | Sets `no_new_privs`, so setuid binaries and file capabilities cannot raise privilege. Cannot be combined with `privileged: true` or `CAP_SYS_ADMIN`. |
| `readOnlyRootFilesystem: true` | Mounts the image layers read-only. Writes go only to declared volumes. |
| `capabilities.drop: ["ALL"]` | Removes every Linux capability. Add back `NET_BIND_SERVICE` if the process binds a port below 1024, and nothing else under `restricted`. |
| `seccompProfile.type: RuntimeDefault` | Applies the container runtime's default syscall filter. `Localhost` with `localhostProfile` names a file under the kubelet's seccomp directory. `Unconfined` turns filtering off. |
| `privileged: false` | The default. `true` hands the container every capability and every host device. |

Make `RuntimeDefault` the kubelet-wide default for pods that set nothing, in the kubelet configuration:

```yaml
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
seccompDefault: true
```

Check the effective user inside a running container:

```console
$ kubectl exec <pod> -n <namespace> -- id
```

Read a running pod's effective security context:

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.securityContext}{"\n"}{range .spec.containers[*]}{.name}{": "}{.securityContext}{"\n"}{end}'
```

## NetworkPolicy

By default every pod can reach every other pod and the internet. A `NetworkPolicy` selects pods and lists the traffic they may receive (`Ingress`) and send (`Egress`). A pod selected by a policy of a given type is *isolated* for that direction: only listed traffic passes. Policies are additive; the allowed set is the union of every policy that selects the pod. Reply traffic for an allowed connection is always permitted.

:::danger
NetworkPolicy is implemented by the CNI plugin. On a plugin without policy support (for example a bare Flannel install), every policy you apply is accepted by the API server and enforces nothing. Test with a real connection, not by reading the object.
:::

Deny all ingress and egress to every pod in a namespace; this is the baseline every other policy builds on:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-all
  namespace: payments
spec:
  podSelector: {}            # <1>
  policyTypes:
  - Ingress
  - Egress
```

- `<1>` An empty selector matches every pod in the namespace.

Allow DNS, which the default deny just broke for every pod in the namespace:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-dns
  namespace: payments
spec:
  podSelector: {}
  policyTypes:
  - Egress
  egress:
  - to:
    - namespaceSelector:
        matchLabels:
          kubernetes.io/metadata.name: kube-system   # <1>
      podSelector:
        matchLabels:
          k8s-app: kube-dns                           # <2>
    ports:
    - protocol: UDP
      port: 53
    - protocol: TCP
      port: 53
```

- `<1>` Kubernetes labels every namespace with its own name under this key, so you can target a namespace without adding labels to it.
- `<2>` CoreDNS keeps the `k8s-app: kube-dns` label for compatibility. A `namespaceSelector` and `podSelector` in the same list item are ANDed; as separate items they are ORed.

Allow ingress to the database from the API pods only, on one port:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: db-from-api
  namespace: payments
spec:
  podSelector:
    matchLabels:
      app: db
  policyTypes:
  - Ingress
  ingress:
  - from:
    - podSelector:
        matchLabels:
          app: api
    ports:
    - protocol: TCP
      port: 5432
```

Allow egress from the API pods to one external range, excluding a subnet inside it:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: api-egress-partner
  namespace: payments
spec:
  podSelector:
    matchLabels:
      app: api
  policyTypes:
  - Egress
  egress:
  - to:
    - ipBlock:
        cidr: 203.0.113.0/24
        except:
        - 203.0.113.128/25
    ports:
    - protocol: TCP
      port: 443
```

List the policies in a namespace:

```console
$ kubectl get networkpolicy -n <namespace>
```

Read which pods a policy selects and what it allows:

```console
$ kubectl describe networkpolicy <policy> -n <namespace>
```

Prove a connection from inside a pod, which is the only test that counts:

```console
$ kubectl exec <pod> -n <namespace> -- nc -zv -w 3 <service>.<namespace>.svc 5432
```

:::note
A `podSelector` must match a pod's labels, not its Deployment's labels. When both ends of a connection are isolated, both policies must allow it: the source's egress policy and the destination's ingress policy.
:::

## Quotas and Limit Ranges

Quotas are a security control as much as a capacity control. Any identity that can create objects can fill etcd or starve the nodes; a ResourceQuota caps what one namespace may consume and how many objects it may hold. A LimitRange supplies defaults so a quota does not reject every pod that forgot to set requests.

```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: payments
  namespace: payments
spec:
  hard:
    requests.cpu: "8"
    requests.memory: 16Gi
    limits.cpu: "16"
    limits.memory: 32Gi
    pods: "50"
    services.loadbalancers: "0"      # <1>
    services.nodeports: "0"
    persistentvolumeclaims: "10"
    requests.storage: 200Gi
    count/secrets: "50"              # <2>
    count/deployments.apps: "20"
```

- `<1>` Zero is a valid cap. Tenants that must not expose services get `0` here.
- `<2>` `count/<resource>` for core resources, `count/<resource>.<group>` for the rest, counts objects of any kind.

Once a quota names `requests.cpu` or `requests.memory`, every new pod in the namespace must set that request or be rejected. Give it a LimitRange so unset pods receive defaults instead of a refusal:

```yaml
apiVersion: v1
kind: LimitRange
metadata:
  name: defaults
  namespace: payments
spec:
  limits:
  - type: Container
    default:                 # <1>
      cpu: 500m
      memory: 256Mi
    defaultRequest:          # <2>
      cpu: 100m
      memory: 128Mi
    max:
      cpu: "4"
      memory: 8Gi
    maxLimitRequestRatio:
      cpu: "10"
```

- `<1>` Injected as the limit for containers that set none.
- `<2>` Injected as the request for containers that set none. LimitRange does not check that your explicit request fits under the default limit; a request above it makes the pod invalid.

Create a quota from the command line:

```console
$ kubectl create quota <name> -n <namespace> --hard=pods=50,requests.cpu=8,requests.memory=16Gi
```

Read current use against the cap:

```console
$ kubectl describe quota -n <namespace>
```

Read the limit ranges in force:

```console
$ kubectl describe limitrange -n <namespace>
```

A rejected request returns `403 Forbidden` with `exceeded quota:` and the resource that overflowed. A Deployment whose pods would exceed the quota is still created; its ReplicaSet records each refused pod as a `FailedCreate` event.

## Audit Logging

The audit log is the record of who did what to the API. Without `--audit-policy-file` nothing is logged. The policy is a list of rules; the first rule that matches a request sets the level, so order rules from specific to general and end with a catch-all.

| Level | What Is Recorded |
| --- | --- |
| `None` | Nothing. Use it to drop noise explicitly. |
| `Metadata` | User, timestamp, verb, resource, response code. No bodies. |
| `Request` | Metadata plus the request body. |
| `RequestResponse` | Metadata plus both bodies. Large; use it for the few resources where the final state matters. |

```yaml
apiVersion: audit.k8s.io/v1
kind: Policy
omitStages:
- RequestReceived                       # <1>
rules:
- level: None                           # <2>
  users: ["system:kube-proxy"]
  verbs: ["watch"]
  resources:
  - group: ""
    resources: ["endpoints", "services", "endpointslices"]
- level: None
  userGroups: ["system:authenticated"]
  nonResourceURLs: ["/api*", "/version", "/healthz*", "/readyz*", "/livez*"]
- level: Metadata                       # <3>
  resources:
  - group: ""
    resources: ["secrets", "configmaps"]
  - group: "authentication.k8s.io"
    resources: ["tokenreviews"]
- level: RequestResponse                # <4>
  resources:
  - group: "rbac.authorization.k8s.io"
  - group: ""
    resources: ["namespaces", "serviceaccounts"]
  - group: "admissionregistration.k8s.io"
  - group: "networking.k8s.io"
    resources: ["networkpolicies"]
- level: Request
  verbs: ["create", "update", "patch", "delete", "deletecollection"]
- level: Metadata                       # <5>
  omitStages:
  - RequestReceived
```

- `<1>` Every request would otherwise produce two events. Dropping the first stage halves the volume.
- `<2>` Silence the control plane's own chatter before anything else matches it.
- `<3>` Record that a Secret was read, but never its body.
- `<4>` Permission changes, namespace label changes, and webhook changes are the events you reconstruct an incident from. Keep both bodies.
- `<5>` Catch-all: every remaining request at Metadata. A policy with no rules is invalid.

Pass the policy and a log backend to the API server. On a kubeadm cluster these are flags on the static pod manifest, with `hostPath` mounts for both paths:

```text
--audit-policy-file=/etc/kubernetes/audit-policy.yaml
--audit-log-path=/var/log/kubernetes/audit/audit.log
--audit-log-maxage=30
--audit-log-maxbackup=10
--audit-log-maxsize=100
```

`--audit-log-maxsize` is in megabytes and rotates the file; `--audit-log-maxbackup` and `--audit-log-maxage` prune the rotated files. Their defaults (100 MB, 100 files, 366 days) hold up to 10 GB on the control plane disk.

Ship events instead of, or as well as, writing them locally. The webhook backend takes a kubeconfig-format file naming the collector and batches by default:

```text
--audit-webhook-config-file=/etc/kubernetes/audit-webhook.yaml
--audit-webhook-mode=batch
```

Count events per user in the local log, which holds one JSON event per line; [the jq and yq manual](/docs/jq_yq/) shows richer queries:

```console
$ sudo grep -o '"username":"[^"]*"' /var/log/kubernetes/audit/audit.log | sort | uniq -c | sort -rn | head
```

Find who touched a Secret, trimmed to the fields that matter:

```console
$ sudo grep '"resource":"secrets"' /var/log/kubernetes/audit/audit.log | grep -o '"username":"[^"]*"\|"verb":"[^"]*"\|"name":"[^"]*"\|"requestReceivedTimestamp":"[^"]*"' | paste - - - -
```

Confirm the API server actually loaded the policy:

```console
$ kubectl get pod -n kube-system -l component=kube-apiserver -o jsonpath='{range .items[*].spec.containers[*].command[*]}{@}{"\n"}{end}' | grep audit
```

## Control Plane and etcd Hygiene

Everything in this manual can be bypassed by anyone who can read etcd or hold the admin kubeconfig. The control plane has a short list of settings that close those paths.

### Encryption at Rest

The API server stores Secrets in etcd unencrypted unless you give it an `EncryptionConfiguration`, so anyone with an etcd snapshot or a copy of the control plane disk reads every Secret. [The Secrets manual](/docs/secrets/) walks through writing the configuration, re-encrypting existing Secrets and rotating keys. Two choices in it matter for hardening:

- **The provider.** A `kms` v2 provider, which keeps the key in an external key service, is the strongest choice. Of the local providers, the Kubernetes documentation rates `secretbox` strong and recommends against `aescbc`, which is open to padding oracle attacks, and `aesgcm` unless you rotate keys automatically. `identity` means no encryption, and putting it first in the list turns encryption off.
- **The scope.** Encrypt `secrets` at least, and any other resource, such as `configmaps` or a custom resource, that carries credentials.

Prove a Secret is encrypted on disk by reading its raw value from etcd. An encrypted record starts with `k8s:enc:<provider>:v1:<key-name>:`, for example `k8s:enc:secretbox:v1:key1:`; an unencrypted one starts with `k8s` followed by readable field names:

```console
$ sudo etcdctl --endpoints=https://127.0.0.1:2379 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key get /registry/secrets/<namespace>/<secret> | hexdump -C | head
```

Since v1.37, the API server can also list and delete resources it can no longer decrypt, for example after a lost key, through the API instead of by editing etcd; this is a beta feature.

### etcd Access

Access to etcd is root on the cluster. Run it with `--client-cert-auth=true` and `--trusted-ca-file`, so only holders of a certificate from the etcd CA connect, and give that certificate to the API servers alone (`--etcd-cafile`, `--etcd-certfile`, `--etcd-keyfile`). Peer traffic uses `--peer-client-cert-auth=true` with `--peer-trusted-ca-file`. Firewall ports 2379 and 2380 to the control plane nodes.

Take an etcd snapshot before any control plane change, and store it like a root credential: it holds every Secret in the cluster, encrypted only if encryption at rest was on when each was written. [The etcd manual](/docs/etcd/) covers taking, checking and restoring snapshots with `etcdctl` and `etcdutl`.

### Certificates and the Admin Kubeconfig

kubeadm issues component certificates for one year and CA certificates for ten. An expired API server certificate takes the cluster down with every kubectl call failing TLS.

List every certificate and its remaining time:

```console
$ sudo kubeadm certs check-expiration
```

Renew them all:

```console
$ sudo kubeadm certs renew all
```

The control plane components read their certificates only at start, so restart each static pod after a renewal: move its manifest out of `/etc/kubernetes/manifests/`, wait about 20 seconds for the kubelet to stop it, and move it back. Do one component, and one control plane node, at a time. A `kubeadm upgrade` renews the certificates as part of the upgrade, so clusters upgraded at least once a year rarely hit expiry.

kubeadm writes two superuser kubeconfigs. `/etc/kubernetes/super-admin.conf` is bound to `system:masters` and bypasses RBAC; `/etc/kubernetes/admin.conf` is bound to the group `kubeadm:cluster-admins`, which RBAC grants `cluster-admin` and which you can therefore revoke. Move `super-admin.conf` off the node into break-glass storage and hand out nothing but OIDC identities for daily work.

Turn on kubelet certificate rotation so node certificates renew themselves, in the kubelet configuration:

```yaml
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
rotateCertificates: true
serverTLSBootstrap: true
```

`serverTLSBootstrap` makes the kubelet request its serving certificate from the cluster CA instead of self-signing, which lets the API server verify kubelets with `--kubelet-certificate-authority`. Someone or something must approve the resulting `kubernetes.io/kubelet-serving` CSRs.

List pending CSRs:

```console
$ kubectl get csr
```

### API Server and Kubelet Flags Worth Checking

| Setting | Secure Value | Why |
| --- | --- | --- |
| kube-apiserver `--anonymous-auth` | `false`, or restrict with an `anonymous` block in `AuthenticationConfiguration` to `/healthz`, `/readyz`, `/livez` | Anonymous requests reach RBAC as `system:unauthenticated` |
| kube-apiserver `--authorization-mode` | `Node,RBAC` | `AlwaysAllow` is the flag default when no config file is given |
| kube-apiserver `--profiling` | `false` | Defaults to `true`; exposes `/debug/pprof` |
| kube-apiserver `--service-account-lookup` | `true` (default) | Rejects tokens whose Secret was deleted |
| kube-apiserver `--tls-min-version` | `VersionTLS12` or `VersionTLS13` | States the floor explicitly. Current releases are built with Go 1.22 or later, whose servers already refuse TLS 1.0 and 1.1 when no minimum is set |
| kubelet `authentication.anonymous.enabled` | `false` (default) | Anonymous kubelet access reads logs and runs exec |
| kubelet `authorization.mode` | `Webhook` (default) | `AlwaysAllow` makes every kubelet caller root on the node |
| kubelet `readOnlyPort` | `0` (default) | An unauthenticated port with pod and node data |
| kubelet `protectKernelDefaults` | `true` | Default `false` lets the kubelet rewrite sysctls |

## CIS Benchmark With kube-bench

kube-bench runs the CIS Kubernetes Benchmark, the Center for Internet Security's consensus checklist for configuring Kubernetes, against a node and prints a pass, fail or warn per check with a remediation for each failure. It reads configuration files and process arguments on the node, so it runs on the node or in a pod with the host filesystem mounted, one target at a time. The targets are `master` (API server, controller manager and scheduler), `controlplane`, `etcd`, `node` (kubelet) and `policies` (RBAC, service accounts, Pod Security and NetworkPolicy).

Run it as a Job in the cluster, using the manifest from the release you trust:

```console
$ kubectl apply -f https://raw.githubusercontent.com/aquasecurity/kube-bench/v0.17.0/job.yaml
```

Print the report from the pod the Job created:

```console
$ kubectl logs -l job-name=kube-bench
```

Run it directly on a control plane node against every target:

```console
$ sudo kube-bench run --targets master,controlplane,etcd,node,policies
```

kube-bench maps the detected Kubernetes version to a CIS benchmark release. In v0.17.0 the newest entry maps Kubernetes 1.34 and 1.35 to `cis-2.0`; for a newer cluster such as v1.37 it steps down to the nearest mapped version and uses `cis-2.0`. Name the benchmark explicitly so reports stay comparable across kube-bench upgrades:

```console
$ sudo kube-bench run --benchmark cis-2.0 --targets node
```

Run a single check by its CIS number:

```console
$ sudo kube-bench run --targets master --check 1.2.1
```

Write machine-readable output for a ticket or a pipeline gate:

```console
$ sudo kube-bench run --targets node --json --outputfile /var/tmp/kube-bench-node.json
```

Return exit code 3 when any check fails, for use in CI:

```console
$ sudo kube-bench run --targets node --exit-code 3
```

Reading the output: each check prints `[PASS]`, `[FAIL]`, `[WARN]`, or `[INFO]` with its number and title. `WARN` means the check is manual or the tool could not inspect the setting, not that it passed. The remediation section repeats every failed and warned check with the exact flag or file change. Fix the `FAIL` lines on the API server, controller manager, scheduler, etcd, and kubelet, and treat `WARN` lines as a review list. The `policies` target covers RBAC, service accounts, Pod Security, and NetworkPolicy, and most of its checks are manual; this manual's chapters are the remediation for that section.

## Image Policy Hooks

Nothing in this manual decides whether an image is one you built. That decision belongs to admission, and three hooks exist for it; this chapter points at them without repeating their manuals.

`ValidatingAdmissionPolicy` is built in, stable since v1.30, and evaluates CEL expressions against the object with no webhook to run. It cannot verify a signature, because it has no network access, but it enforces the policies around images: registry allow lists, no `latest` tag, digests only.

```yaml
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicy
metadata:
  name: images-from-internal-registry
spec:
  failurePolicy: Fail
  matchConstraints:
    resourceRules:
    - apiGroups: [""]
      apiVersions: ["v1"]
      operations: ["CREATE", "UPDATE"]
      resources: ["pods"]
  validations:
  - expression: "object.spec.containers.all(c, c.image.startsWith('registry.example.test/'))"
    message: "images must come from registry.example.test"
---
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicyBinding
metadata:
  name: images-from-internal-registry
spec:
  policyName: images-from-internal-registry
  validationActions: [Warn]           # <1>
  matchResources:
    namespaceSelector:
      matchExpressions:
      - key: kubernetes.io/metadata.name
        operator: NotIn
        values: ["kube-system"]
```

- `<1>` Start with `Warn` or `Audit`, read what trips it, then switch to `Deny`. `Deny` and `Warn` cannot be combined.

Kyverno is the usual choice for signature verification. Its `ImageValidatingPolicy` (`policies.kyverno.io/v1`) matches images by reference, names [cosign](/docs/cosign/) or Notary attestors with a public key or keyless identity, and admits a pod only when the signature check succeeds; [the Kyverno manual](/docs/kyverno/) covers writing one and migrating from the older `ClusterPolicy` form. Sigstore's policy-controller does the same job with a `ClusterImagePolicy`. The built-in `ImagePolicyWebhook` admission plugin, configured through `--admission-control-config-file`, calls a backend you write.

Whichever you choose, it sits in the admission path for every pod: set its failure policy deliberately, exempt `kube-system`, and run it in warn mode before enforce, exactly as with Pod Security.

Check whether a cluster already has admission webhooks or policies in the pod path:

```console
$ kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations,validatingadmissionpolicies
```

## When It Breaks

### Forbidden

Symptom: `Error from server (Forbidden): <resource> is forbidden: User "<user>" cannot <verb> resource "<resource>" in API group "<group>" in the namespace "<namespace>"`.

The message is complete: it names the identity the server resolved, the verb, the resource, the group, and the namespace. Authentication succeeded; authorization said no. Confirm the identity is the one you expected:

```console
$ kubectl auth whoami
```

Confirm the denial with the exact verb, resource, and group from the message:

```console
$ kubectl auth can-i <verb> <resource>.<group> -n <namespace>
```

List what the identity does have in that namespace:

```console
$ kubectl auth can-i --list -n <namespace>
```

Find bindings that name the identity or its groups, then compare the role's rules against the message. The common faults: the binding is in the wrong namespace, the Role lacks the subresource (`pods/log`, `deployments/scale`), the group in the message carries an OIDC prefix the binding omits, or the resource lives in a named API group and the rule says `""`.

A `Forbidden` whose message mentions `exceeded quota`, `violates PodSecurity`, or a webhook name is an admission rejection with the same status code; read the message, not the code.

### Unauthorized

Symptom: `error: You must be logged in to the server (Unauthorized)`.

No authenticator accepted the credential. Check which context and user kubectl is using:

```console
$ kubectl config current-context
```

Read the user entry for an expired certificate or a stale token:

```console
$ kubectl config view --minify
```

If the user is a client certificate, check its dates with the command in the Authentication chapter. If it is an OIDC token, the token has usually expired and the credential plugin needs to log in again. If it is a service account token, `--service-account-lookup` rejects tokens whose Secret or pod no longer exists, and a bound token past its expiry is refused by design. Issue a fresh one:

```console
$ kubectl create token <serviceaccount> -n <namespace>
```

A `401` for every user at once after a control plane change usually means the API server lost `--client-ca-file`, `--service-account-key-file`, or the OIDC issuer became unreachable. Check the API server log.

### Pod Rejected by Pod Security

Symptom: a direct `kubectl apply` of a Pod fails with `pods "<pod>" is forbidden: violates PodSecurity "restricted:latest": allowPrivilegeEscalation != false (container "<name>" must set securityContext.allowPrivilegeEscalation=false), ...` (trimmed), or a Deployment applies cleanly and never gets pods.

For the Deployment case, the refusal is on the ReplicaSet:

```console
$ kubectl describe replicaset -n <namespace> -l app=<app>
```

The `FailedCreate` event lists every violated control. Each one names the field and the required value; fix the pod template until the list is empty. The usual set for `restricted`:

```yaml
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
  containers:
  - name: app
    securityContext:
      allowPrivilegeEscalation: false
      capabilities:
        drop: ["ALL"]
```

Test the fixed manifest against the namespace without creating anything:

```console
$ kubectl apply -f pod.yaml --dry-run=server
```

If the workload cannot meet the profile (a CNI agent, a node exporter that needs `hostPID`), move it to a namespace labeled `privileged` instead of loosening the application namespace.

### Pod Cannot Reach DNS After Default Deny

Symptom: after a default-deny egress policy lands, pods log `no such host` or `Temporary failure in name resolution`, connections by IP still work, and nothing in the application changed.

Confirm it is resolution and not reachability:

```console
$ kubectl exec <pod> -n <namespace> -- nslookup kubernetes.default
```

Confirm the DNS pods are running and carry the label your policy selects:

```console
$ kubectl get pods -n kube-system -l k8s-app=kube-dns
```

List the egress policies that select the pod:

```console
$ kubectl get networkpolicy -n <namespace> -o yaml
```

Apply the `allow-dns` policy from the NetworkPolicy chapter, with both UDP and TCP on port 53, and retest. If it still fails, the `namespaceSelector` and `podSelector` are probably in separate list items (which ORs them, allowing all of `kube-system` but not DNS specifically on some plugins) or the CNI plugin does not implement egress policy at all.

### Token Expired

Symptom: a workload that worked for hours starts receiving `401 Unauthorized` from the API server or from a service that validates its projected token.

Bound tokens expire. The kubelet rewrites the file before expiry, but an application that read it once at startup holds the old string. Confirm the file on disk is fresh:

```console
$ kubectl exec <pod> -n <namespace> -- cat /var/run/secrets/kubernetes.io/serviceaccount/token | cut -d. -f2 | base64 -d 2>/dev/null
```

The decoded payload shows `exp` as a Unix timestamp. If the file is current and the application still fails, the application is caching; make it reread the token on each request or every few minutes. If the token was copied out of the pod to run somewhere else, it stopped working when the pod died, which is the intended behavior. Issue a token bound to the right object instead:

```console
$ kubectl create token <serviceaccount> -n <namespace> --duration 1h
```

### Audit Log Too Large

Symptom: the control plane disk fills, or the API server grows slow, after turning on auditing.

Measure what is being written:

```console
$ sudo du -sh /var/log/kubernetes/audit/
```

Find the heaviest users and verbs with the counting commands in the Audit Logging chapter. The usual causes, in order: `RequestReceived` not omitted (doubles the volume), `RequestResponse` on high-churn resources such as pods, events, or leases, and no `None` rule for system components' watches. Lower the catch-all to `Metadata`, add `None` rules for `system:kube-proxy`, `system:kube-scheduler`, `system:kube-controller-manager`, and the node group's `leases` traffic, and tighten `--audit-log-maxsize` and `--audit-log-maxbackup`. The policy file is read at API server start; restart the static pod after editing it, or move to the webhook backend and let the collector keep history.

## Quick Reference

| Command | Answers |
| --- | --- |
| `kubectl auth whoami` | Who the server thinks you are |
| `kubectl auth can-i <verb> <resource> -n <ns>` | One permission check |
| `kubectl auth can-i --list -n <ns>` | Everything you may do here |
| `kubectl auth can-i '*' '*'` | Are you a superuser |
| `kubectl auth can-i <verb> <resource> --as=system:serviceaccount:<ns>:<sa>` | What a workload may do |
| `kubectl auth can-i get pods --subresource=log` | Subresource check |
| `kubectl auth reconcile -f rbac.yaml --dry-run=client` | Preview RBAC changes |
| `kubectl create role <n> --verb=get,list --resource=pods -n <ns>` | Namespaced role |
| `kubectl create rolebinding <n> --clusterrole=view --serviceaccount=<ns>:<sa> -n <ns>` | Bind a built-in role to a workload |
| `kubectl get clusterrolebindings -o jsonpath='{range .items[?(@.roleRef.name=="cluster-admin")]}{.metadata.name}{"\n"}{end}'` | Who is cluster-admin |
| `kubectl create token <sa> -n <ns> --duration 10m` | Short-lived test token |
| `kubectl get secrets -A --field-selector type=kubernetes.io/service-account-token` | Legacy tokens still around |
| `kubectl label --dry-run=server --overwrite ns <ns> pod-security.kubernetes.io/enforce=restricted` | What would break under a profile |
| `kubectl get namespaces --selector='!pod-security.kubernetes.io/enforce'` | Namespaces with no enforcement |
| `kubectl describe replicaset -n <ns> -l app=<app>` | Why a Deployment has no pods |
| `kubectl exec <pod> -n <ns> -- id` | Effective UID in the container |
| `kubectl get networkpolicy -n <ns>` | Policies in force |
| `kubectl exec <pod> -n <ns> -- nslookup kubernetes.default` | DNS still works after default deny |
| `kubectl describe quota -n <ns>` | Use against the cap |
| `sudo kubeadm certs check-expiration` | Certificate remaining time |
| `kubectl get csr` | Pending kubelet certificates |
| `etcdctl ... get /registry/secrets/<ns>/<name> \| hexdump -C` | Encryption at rest is real |
| `sudo kube-bench run --targets node --benchmark cis-2.0` | CIS checks on a node |
| `kubectl get validatingwebhookconfigurations,validatingadmissionpolicies` | What else sits in admission |

| Field | Set It To |
| --- | --- |
| `automountServiceAccountToken` | `false` on the ServiceAccount and on pods that do not call the API |
| `pod-security.kubernetes.io/enforce` | `baseline` now, `restricted` once `warn` is quiet |
| `pod-security.kubernetes.io/enforce-version` | The current minor, `v1.37`, not `latest` |
| `securityContext.runAsNonRoot` | `true` |
| `securityContext.allowPrivilegeEscalation` | `false` |
| `securityContext.readOnlyRootFilesystem` | `true`, with an `emptyDir` on `/tmp` |
| `securityContext.capabilities.drop` | `["ALL"]` |
| `securityContext.seccompProfile.type` | `RuntimeDefault` |
| `NetworkPolicy` first | `podSelector: {}` with both policy types, then `allow-dns` |
| `ResourceQuota` | Caps on `pods`, `requests.*`, `count/*`, and `0` on load balancers for tenants |
| Audit policy catch-all | `Metadata`, with `RequestReceived` omitted |
| `EncryptionConfiguration` first provider | `kms` v2, or `secretbox`; never `identity` |

## Sources

- [https://kubernetes.io/releases/](https://kubernetes.io/releases/) (supported release lines on 2026-12-09; v1.37.4 released 2026-12-08)
- [https://kubernetes.io/docs/reference/access-authn-authz/authentication/](https://kubernetes.io/docs/reference/access-authn-authz/authentication/) (authentication strategies, OIDC flags, AuthenticationConfiguration, impersonation, anonymous requests)
- [https://kubernetes.io/docs/reference/access-authn-authz/authorization/](https://kubernetes.io/docs/reference/access-authn-authz/authorization/) (authorizer chain, request attributes, verb mapping, access review APIs)
- [https://kubernetes.io/docs/reference/access-authn-authz/admission-controllers/](https://kubernetes.io/docs/reference/access-authn-authz/admission-controllers/) (admission phases, default plugins, PodSecurity, ImagePolicyWebhook)
- [https://kubernetes.io/docs/reference/access-authn-authz/rbac/](https://kubernetes.io/docs/reference/access-authn-authz/rbac/) (Role, ClusterRole, bindings, aggregation, escalate and bind, default ClusterRoles, kubectl create role and auth reconcile)
- [https://kubernetes.io/docs/concepts/security/rbac-good-practices/](https://kubernetes.io/docs/concepts/security/rbac-good-practices/) (privilege escalation risks by verb and resource)
- [https://kubernetes.io/docs/concepts/security/service-accounts/](https://kubernetes.io/docs/concepts/security/service-accounts/) and [https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/](https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/) (bound tokens, projected volumes, automount, token rotation, legacy Secrets)
- [https://kubernetes.io/docs/reference/kubectl/generated/kubectl\_auth/](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_auth/) and [https://kubernetes.io/docs/reference/kubectl/generated/kubectl\_create/kubectl\_create\_token/](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_create/kubectl_create_token/) (kubectl auth can-i, whoami, reconcile and its client-only dry run, create token flags, v1.37)
- [https://kubernetes.io/docs/concepts/security/pod-security-standards/](https://kubernetes.io/docs/concepts/security/pod-security-standards/) (privileged, baseline, restricted controls)
- [https://kubernetes.io/docs/concepts/security/pod-security-admission/](https://kubernetes.io/docs/concepts/security/pod-security-admission/) and [https://kubernetes.io/docs/tasks/configure-pod-container/enforce-standards-namespace-labels/](https://kubernetes.io/docs/tasks/configure-pod-container/enforce-standards-namespace-labels/) (labels, modes, exemptions, admission configuration, dry run)
- [https://kubernetes.io/docs/tasks/configure-pod-container/security-context/](https://kubernetes.io/docs/tasks/configure-pod-container/security-context/) (securityContext fields by level, seccomp types)
- [https://kubernetes.io/docs/concepts/services-networking/network-policies/](https://kubernetes.io/docs/concepts/services-networking/network-policies/) (NetworkPolicy spec, default deny, isolation semantics)
- [https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/) (kube-dns label, nslookup test)
- [https://kubernetes.io/docs/concepts/policy/resource-quotas/](https://kubernetes.io/docs/concepts/policy/resource-quotas/) and [https://kubernetes.io/docs/concepts/policy/limit-range/](https://kubernetes.io/docs/concepts/policy/limit-range/) (quota keys, count syntax, LimitRange fields and behavior)
- [https://kubernetes.io/docs/tasks/debug/debug-cluster/audit/](https://kubernetes.io/docs/tasks/debug/debug-cluster/audit/) (audit policy, levels, stages, log and webhook backends)
- [https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/](https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/) (provider strength table, etcd verification prefix)
- [https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/](https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/) (etcd TLS flags and access restriction)
- [https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/](https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/) (undecryptable resource handling beta in v1.37)
- [https://github.com/kubernetes/kubernetes/blob/v1.37.4/staging/src/k8s.io/pod-security-admission/api/helpers.go](https://github.com/kubernetes/kubernetes/blob/v1.37.4/staging/src/k8s.io/pod-security-admission/api/helpers.go) (warn level defaults to the enforce level when unset)
- [https://go.dev/doc/go1.22](https://go.dev/doc/go1.22) (crypto/tls servers default to a TLS 1.2 minimum)
- [https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/) (certificate lifetimes, check-expiration, renew, admin.conf and super-admin.conf)
- [https://kubernetes.io/docs/reference/command-line-tools-reference/kube-apiserver/](https://kubernetes.io/docs/reference/command-line-tools-reference/kube-apiserver/) and [https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/](https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/) (API server flags and defaults, KubeletConfiguration fields and defaults)
- [https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/](https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/) (ValidatingAdmissionPolicy and binding, stable since v1.30)
- [https://github.com/aquasecurity/kube-bench](https://github.com/aquasecurity/kube-bench) (v0.17.0, 2026-11-30; job.yaml, run flags, cfg/config.yaml version and target mapping, version step-down in cmd/common.go)
- [https://kyverno.io/docs/policy-types/image-validating-policy/](https://kyverno.io/docs/policy-types/image-validating-policy/) (ImageValidatingPolicy, policies.kyverno.io/v1)
