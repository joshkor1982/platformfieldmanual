---
title: "Kubernetes RBAC and Pod Security Field Manual"
description: "Who may do what, and what a pod may do: authentication, RBAC, service accounts, Pod Security Admission, NetworkPolicy, audit logging and control plane hardening, by command."
sidebar:
  label: "Kubernetes Security"
  order: 8
---

Download the [Kubernetes Security PDF](/field-manuals/kubernetes_security.pdf) for offline use, the [EPUB](/field-manuals/epub/kubernetes_security.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubernetes-rbac-and-pod-security-field-manual).

## About This Manual

This manual covers the two questions a Kubernetes cluster answers on every request: who may do what, and what a pod may do once it runs. It covers identity, permissions, admission, runtime restrictions and network policy, then shows how to audit and harden the control plane. It is for an engineer who must lock down a cluster or fix an access error, and it assumes you can already read pods and namespaces with `kubectl`, as taught in [the Kubernetes manual](/docs/kubernetes/). Node operating system hardening belongs to [the Linux Hardening manual](/docs/linux_hardening/); etcd, Secrets and policy engines have their own manuals, linked where this manual meets them.

It was written against **Kubernetes v1.37**; the newest patch on 2026-12-09 is v1.37.4, released 2026-12-08, and the supported release lines on that date are v1.35, v1.36 and v1.37. The kube-bench section uses kube-bench v0.17.0, released 2026-11-30. Every command, field and configuration key was checked against the official Kubernetes documentation, the Kubernetes source for v1.37.4 and the kube-bench repository on 2026-12-09, and version-dependent behavior is flagged inline.

## Purpose and Scope

Every action in a Kubernetes cluster is a request to the API server, the control plane component that stores and serves every object. `kubectl get pods` is a request. A controller that creates a pod for a Deployment sends a request. Kubernetes security is a set of layers around those requests and around the pods they create, and each layer answers one question.

The API server checks every request: who is asking, whether that identity may do this, and whether the object it sends is acceptable. Once a pod runs, the kubelet (the agent on each node that starts containers) and the container runtime enforce what the pod may do on the node. The network plugin, called the CNI (Container Network Interface) plugin, enforces whom the pod may talk to. All of this rests on the control plane itself. Anyone who can read etcd (the database that stores every object) or who holds the cluster CA (certificate authority, the key that signs the cluster's certificates) has full control of the cluster, whatever RBAC says.

| Layer | Question | Controls In This Manual |
| --- | --- | --- |
| Authentication | Who is calling? | Certificates, OIDC, service account tokens |
| Authorization | May this identity do this? | RBAC |
| Admission | Is this object acceptable? | Pod Security Admission, quotas, ValidatingAdmissionPolicy, webhooks |
| Runtime | What may the container do on the node? | `securityContext`, seccomp, capabilities |
| Network | Whom may the pod reach? | NetworkPolicy |
| Record | What happened? | Audit logging |
| Foundation | Who can bypass all of the above? | etcd access, encryption at rest, certificates, API server and kubelet flags |

Most jobs in this manual follow the same three steps: find out which layer refused or allowed the request, grant the smallest permission that fixes it, and prove the result with a read-only check.

### API Server Request Pipeline

Every API request passes three gates in order: authentication, authorization, admission. When a request fails, first find out which gate rejected it. Each gate has its own error, its own configuration and its own fix.

| Gate | Question It Answers | Error You See |
| --- | --- | --- |
| Authentication | Who are you? | `401 Unauthorized` |
| Authorization | May this identity do this verb on this resource? | `403 Forbidden` |
| Admission | Is the object acceptable, and should it be changed first? | `403 Forbidden` or a validation error from a named plugin |

The figure shows the gates in order, what enforces the rules once a pod runs, and the one path that skips every gate.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/kubernetes_security-light.svg" alt="How a write request passes the API server. 1: kubectl or a pod sends the request with a certificate, OIDC token or service account token, and authentication turns that credential into a user and groups, or fails with 401 Unauthorized. 2: authorization, usually the Node and RBAC authorizers, decides whether that identity may use this verb on this resource, or fails with 403 Forbidden. 3: admission plugins such as Pod Security, ResourceQuota and webhooks change or reject the object. 4: only then does the API server store it in etcd. Reads skip admission. The kubelet on each node is also a caller: it watches the API server for its pods, then enforces securityContext through the container runtime, while the CNI plugin enforces NetworkPolicy. Anyone with direct etcd access skips every gate." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/kubernetes_security-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Each gate has its own error, so a 401 points at authentication and a 403 at authorization or admission. Direct access to etcd goes around all three gates, which is why the control plane hardening section matters.</figcaption>
</figure>

For example, when you run `kubectl apply` on a Deployment, authentication turns your credential into a username. Authorization checks that this username may `patch` (or `create`) `deployments` in the namespace. Admission then checks the Deployment itself, for example against the namespace's quota, before the API server stores it.

Authentication runs a chain of authenticators: client certificates, bearer tokens (a token string sent in the HTTP `Authorization` header), OIDC and webhooks. The first one that succeeds wins and attaches a username, a UID (unique ID), groups and extra fields to the request. Every authenticated request also joins the group `system:authenticated`. A request that carries no credential becomes `system:anonymous` in group `system:unauthenticated` if anonymous access is on, which it is by default. A request with a credential that no authenticator accepts fails with `401 Unauthorized`.

Authorization runs the authorizers named in `--authorization-mode` in order, commonly `Node,RBAC`. The first authorizer to allow or deny decides. If none has an opinion, the request is denied. Authorization checks only the user, groups, extra fields, verb, API group, resource, subresource, namespace and resource name. It never looks inside the object body.

Admission runs only for requests that create, update, delete or connect. Reads skip it. Mutating plugins, which can change the object, run first (defaults, injected tokens, image policy rewrites). Validating plugins, which can only accept or reject, run next (PodSecurity, ResourceQuota, your webhooks and your CEL policies; CEL is the Common Expression Language, a small expression language the API server evaluates itself). One rejection anywhere fails the request.

Ask the server who it thinks you are:

```console
$ kubectl auth whoami
```

:::note
The v1.37 reference still labels `kubectl auth whoami` experimental. The answer comes from the stable `authentication.k8s.io/v1` SelfSubjectReview API, so the output shape may change but the facts do not.
:::

In v1.37 the default admission plugins include `NamespaceLifecycle`, `LimitRanger`, `ServiceAccount`, `PodSecurity`, `ResourceQuota`, `MutatingAdmissionPolicy`, `ValidatingAdmissionPolicy` and the two webhook plugins; the `--enable-admission-plugins` entry in the kube-apiserver reference lists them all. `--enable-admission-plugins` adds plugins to that default set. On a control plane node built with kubeadm (the standard tool for building a cluster), the API server runs as a static pod, a pod the kubelet starts from a manifest file on disk. Read the admission flags the API server was given:

```console
$ sudo grep admission /etc/kubernetes/manifests/kube-apiserver.yaml
```

## Authentication

Authentication is the first gate: it decides who is calling. Kubernetes has no User object. Humans arrive with a certificate, an OIDC token or a token a webhook can validate, and the API server trusts whatever name the credential carries. Workloads arrive with service account tokens, the one identity type Kubernetes manages itself.

### Client Certificates

The API server trusts any certificate signed by the CA in `--client-ca-file`. The certificate's Common Name (CN) becomes the username and each Organization (O) becomes a group. There is no revocation list: a leaked certificate stays valid until it expires or the CA is replaced. Keep certificate lifetimes short, and use certificates only for cluster bootstrap and for break-glass access (emergency access you use when normal login is broken).

Read the identity and expiry date inside the client certificate of your current context. `--minify` keeps only the current context's user, and `--flatten` embeds a certificate that the kubeconfig references by file path. A user that logs in with a token or an exec plugin has no client certificate, and the command prints nothing for it:

```console
$ kubectl config view --raw --minify --flatten -o jsonpath='{.users[0].user.client-certificate-data}' | base64 -d | openssl x509 -noout -subject -enddate
```

:::caution
A certificate whose Organization is `system:masters` bypasses RBAC entirely and bypasses any authorization webhook. Nothing you do in RBAC can remove that access. Treat such files as root credentials.
:::

### Log In Through an Identity Provider With OIDC

OpenID Connect (OIDC) is a login standard. With OIDC, your identity provider issues an ID token (a signed JSON Web Token, or JWT), kubectl presents it as a bearer token, and the API server checks the signature against the issuer's keys. Users and groups then live in the identity provider, where you can disable an account in one place. kubectl gets the token through a credential plugin named in the kubeconfig.

There are two ways to configure OIDC on the API server. The first is a set of command-line flags:

```text
--oidc-issuer-url=https://idp.example.test/realms/platform
--oidc-client-id=kubernetes
--oidc-username-claim=email
--oidc-username-prefix=oidc:
--oidc-groups-claim=groups
--oidc-groups-prefix=oidc:
--oidc-ca-file=/etc/kubernetes/pki/idp-ca.crt
```

The second is a structured configuration file, which replaces every `--oidc-*` flag and supports several issuers:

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

Point the API server at the file with `--authentication-config=<path>`. You cannot use this flag together with the `--oidc-*` flags. Always set a prefix. Without one, a misconfigured identity provider that sends a group claim of `system:masters` gives that user full control of the cluster.

### Service Account Tokens

A service account is the identity a pod uses to call the API server. Since v1.22 the kubelet gets each pod's token through the TokenRequest API and mounts it as a projected volume (a volume the kubelet fills with generated content) at `/var/run/secrets/kubernetes.io/serviceaccount/token`. These are *bound tokens*: each is bound to an audience (the service that may accept it), to an expiry time and to the pod object, so a token copied out of a deleted pod stops working. The kubelet refreshes the file when it is older than 80 percent of its lifetime or older than 24 hours. Applications must read the file again instead of caching it at startup.

Request a token by hand for testing:

```console
$ kubectl create token <serviceaccount> -n <namespace> --duration 10m
```

Request a token for a different audience, such as an external secrets store:

```console
$ kubectl create token <serviceaccount> -n <namespace> --audience https://vault.example.test
```

Bind a hand-issued token to a Secret, so the token stops working when the Secret is deleted:

```console
$ kubectl create token <serviceaccount> --bound-object-kind Secret --bound-object-name <secret>
```

The legacy long-lived token, a Secret of type `kubernetes.io/service-account-token` carrying the annotation `kubernetes.io/service-account.name`, still works when you create it by hand. Avoid it: it never expires, and it keeps working after the pod that used it is gone.

### Impersonation

Impersonation lets one identity act as another. A user who holds the `impersonate` verb can act as another user, group or service account by sending `Impersonate-User`, `Impersonate-Group` and `Impersonate-Uid` headers. kubectl exposes them as `--as`, `--as-group` and `--as-uid`. Use impersonation for daily administration. Work from a low-privilege account, and impersonate a user or group that holds `cluster-admin` only when a task needs it. The audit log records both identities.

Run one command as another identity:

```console
$ kubectl get pods -n <namespace> --as=<user> --as-group=<group>
```

## Grant Permissions With RBAC

Authentication tells the API server who is calling. Role-based access control (RBAC) is the authorizer that decides what that identity may do. It grants permissions through four objects in the `rbac.authorization.k8s.io/v1` API group:

- A **Role** lists rules inside one namespace.
- A **ClusterRole** lists rules for the whole cluster or for cluster-scoped resources such as nodes.
- A **RoleBinding** attaches a Role or a ClusterRole to subjects (users, groups or service accounts) within one namespace.
- A **ClusterRoleBinding** attaches a ClusterRole to subjects in every namespace.

Permissions only add up. There are no deny rules, so the only way to take access away is to remove the binding that grants it.

### Write a Role

A Role is a list of rules. Each rule names API groups, resources and verbs (the action, such as `get` or `delete`). The empty string `""` is the core API group (pods, secrets, configmaps, services, namespaces, nodes).

This Role lets its subjects read pods and their logs, and read and patch one named Deployment:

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

- `<1>` The core group. Named groups such as `apps`, `batch` and `networking.k8s.io` go here by name.
- `<2>` A subresource is written `resource/subresource`. Logs, exec, portforward, status and scale are all subresources, and each needs its own grant.
- `<3>` `get`, `list` and `watch` return the same data. Granting any one of them on `secrets` grants the Secret contents.
- `<4>` `resourceNames` limits a rule to named objects. It cannot limit `create` or `deletecollection`, because the name is unknown when the request is authorized.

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

Grant access to a non-resource URL (an API server path that is not an object, such as `/metrics`), which only a ClusterRole can do:

```console
$ kubectl create clusterrole metrics-reader --verb=get --non-resource-url=/metrics
```

:::caution
A wildcard `*` in `verbs`, `resources` or `apiGroups` grants every matching item that exists today and every one added by a future upgrade or CRD install (a CustomResourceDefinition adds a new resource type to the cluster). Write explicit lists.
:::

### Bind a Role to Users, Groups and Service Accounts

A Role does nothing until a binding connects it to subjects. Subjects are `User` and `Group` names exactly as the authenticator produced them, or a `ServiceAccount` by namespace and name. The `roleRef` field cannot be changed: to point a binding at a different role, delete the binding and create it again.

This RoleBinding gives one user, one group and one service account the `pod-reader` Role:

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
- `<2>` A ServiceAccount subject carries its own namespace, so the binding may live in a different namespace.
- `<3>` A RoleBinding may reference a Role in its own namespace or a ClusterRole. A ClusterRole's rules then apply only in this namespace.

Bind a built-in ClusterRole inside one namespace:

```console
$ kubectl create rolebinding ana-edit --clusterrole=edit --user=oidc:ana@example.test -n payments
```

Bind a Role to a service account in the same namespace:

```console
$ kubectl create rolebinding api-pod-reader --role=pod-reader --serviceaccount=payments:api -n payments
```

Grant read-only access, in every namespace, to all service accounts of the `qa` namespace:

```console
$ kubectl create clusterrolebinding qa-view --clusterrole=view --group=system:serviceaccounts:qa
```

`kubectl apply` replaces lists such as rules and subjects as a whole. `kubectl auth reconcile` understands RBAC objects instead: it adds missing rules and subjects and keeps the rest. Apply RBAC manifests with it:

```console
$ kubectl auth reconcile -f rbac.yaml
```

Make the manifest authoritative, removing rules and subjects it no longer lists:

```console
$ kubectl auth reconcile -f rbac.yaml --remove-extra-permissions --remove-extra-subjects
```

Preview a reconcile without changing anything. `reconcile` supports only the client dry run, which still reads the live objects and lists the rules it would add:

```console
$ kubectl auth reconcile -f rbac.yaml --dry-run=client
```

### Use the Built-In `admin`, `edit` and `view` Roles

You do not need to write a Role for every common case. Four user-facing ClusterRoles ship with every cluster. Bind `admin`, `edit` and `view` with RoleBindings, so they apply in one namespace. Bind `cluster-admin` almost never.

| ClusterRole | What It Grants |
| --- | --- |
| `cluster-admin` | Everything, everywhere. Bound by default to the group `system:masters` through a ClusterRoleBinding. |
| `admin` | Full control inside a namespace, including Roles and RoleBindings. Cannot change the namespace itself or its ResourceQuota. |
| `edit` | Read and write most objects in a namespace, including Secrets. Cannot see or change Roles and RoleBindings. |
| `view` | Read most objects in a namespace. Cannot read Secrets, Roles or RoleBindings. |

`admin`, `edit` and `view` are aggregated ClusterRoles: a controller fills their rules from every ClusterRole that carries a matching label. For example, when you install a CRD for backups, a ClusterRole labeled `aggregate-to-view` makes backups readable by everyone who holds `view`.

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

Create your own aggregated ClusterRole, whose rules the control plane fills from every ClusterRole carrying the label you name:

```console
$ kubectl create clusterrole monitoring --aggregation-rule="rbac.example.test/aggregate-to-monitoring=true"
```

### Permissions That Lead to Cluster-Admin

Some permissions give much more access than their names suggest. Each of the following can open a path toward full cluster control (`cluster-admin`). How far it reaches depends on its scope (one namespace or the whole cluster), the identities available in that scope, admission controls such as Pod Security, and the holder's other permissions. Some grant cluster-wide privilege directly, some hand over the identities in one namespace, and some reach a node. Check for them by name when you review access.

| Grant | Why It Escalates |
| --- | --- |
| `escalate` on `roles` or `clusterroles` | Lets the holder write a role containing permissions they do not have. Without it, RBAC refuses the write. |
| `bind` on `roles` or `clusterroles` | Lets the holder bind a role they do not hold, including `cluster-admin`. |
| `impersonate` on `users`, `groups` or `serviceaccounts` | Lets the holder become anyone they may impersonate, including members of `system:masters`. |
| `create` on `pods` or any workload resource | A pod can mount any Secret in the namespace and run as any service account there, so the holder gains every identity in the namespace. A privileged pod, where admission allows one, controls the node. |
| `get`, `list` or `watch` on `secrets` | All three return the Secret contents, including any service account token Secrets, so the holder gains the identities stored there. |
| `create` on `serviceaccounts/token` | Creates a token for any existing service account in scope; the holder gains whatever those accounts may do. |
| Any access to `nodes/proxy`, including `get` | Reaches the kubelet API directly: logs, exec and attach on every pod on the node, bypassing audit and admission. `get` is not read-only here. |
| `create` on `persistentvolumes` | A `hostPath` PersistentVolume (one that mounts a directory from the node) exposes the node filesystem. |
| `create` on `certificatesigningrequests`, `update` on `certificatesigningrequests/approval`, and `approve` on the `signers` resource for a signer the API server trusts for client certificates | With the built-in `kubernetes.io/kube-apiserver-client` signer, issues client certificates for any username, including system components; by default the `CertificateSubjectRestriction` admission plugin blocks only the `system:masters` group. A CertificateSigningRequest (CSR) is the API object that asks a signer, such as the cluster CA, to sign a certificate. |
| write on `mutatingwebhookconfigurations` or `validatingwebhookconfigurations` | Lets the holder send every admitted object to their own webhook, which reads it and, for a mutating webhook, rewrites it. |
| `patch` on `namespaces` | Changes the Pod Security labels and the labels that NetworkPolicy selectors match on the namespace. |

When you must grant `bind` and `escalate`, limit them to specific roles:

```yaml
rules:
- apiGroups: ["rbac.authorization.k8s.io"]
  resources: ["clusterroles"]
  verbs: ["bind", "escalate"]
  resourceNames: ["admin", "edit", "view"]
```

## Check Who Can Do What

After you write roles and bindings, you need to answer questions such as "may this service account read Secrets?" and "who is cluster-admin?". A few commands answer most of them. `kubectl auth can-i` sends a SelfSubjectAccessReview, an API request that runs the real authorizer chain, so the answer includes webhooks and Node authorization, not only RBAC.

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

Find every binding, in every namespace, that names a given subject. A binding can list several subjects, and a `kubectl` JSONPath filter refuses to compare more than one value at a time, so this uses `jq`'s `any`. For a full audit, also match the subject's `kind`, and a service account's `namespace`, because two subjects of different kinds can share a name:

```console
$ kubectl get rolebindings,clusterrolebindings -A -o json | jq -r --arg subject "<name>" '.items[] | select(any(.subjects[]?; .name == $subject)) | [.kind, (.metadata.namespace // "-"), .metadata.name] | @tsv'
```

List ClusterRoles with their verbs, then read the output for `*`:

```console
$ kubectl get clusterroles -o custom-columns='NAME:.metadata.name,VERBS:.rules[*].verbs'
```

Find bindings that grant anything to unauthenticated callers:

```console
$ kubectl get rolebindings,clusterrolebindings -A -o json | jq -r '.items[] | select(any(.subjects[]?; .kind == "Group" and .name == "system:unauthenticated")) | [.kind, (.metadata.namespace // "-"), .metadata.name] | @tsv'
```

Read the rules of a ClusterRole as a table:

```console
$ kubectl describe clusterrole <name>
```

:::tip
Review bindings on a schedule, not only after incidents. When you delete a user from the identity provider, the bindings that name that user stay in the cluster, and a new account created with the same name receives them.
:::

## Give Each Workload a Minimal Service Account

The commands above often show that workloads hold more access than they need. Every namespace gets a `default` service account, every pod without `serviceAccountName` uses it, and by default every pod receives its token. As a result, most pods carry an API credential they never use. The safer pattern is one service account per workload, a token mounted only where the workload calls the API, and a binding to the smallest Role that lets the workload run.

Create a service account with automount off:

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: api
  namespace: payments
automountServiceAccountToken: false
```

Turn automount off for the namespace's `default` account, so pods that do not name an account get no token:

```console
$ kubectl patch serviceaccount default -n <namespace> -p '{"automountServiceAccountToken": false}'
```

Name the service account in the pod and, for pods that do not call the API, keep the token out:

```yaml
spec:
  serviceAccountName: api
  automountServiceAccountToken: false
```

The pod setting wins over the service account setting. A workload that needs the API sets `automountServiceAccountToken: true` on its own pod, and the account default stays `false`.

When the workload talks to something other than the API server, mount a token with a short lifetime and a specific audience:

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
- `<2>` Requested lifetime. The kubelet replaces the file before it expires.
- `<3>` The receiving service must check this audience. A token stolen from this file is then useless against the API server.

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

Find legacy long-lived token Secrets. Kubernetes stopped creating them automatically in v1.24, so any you find were created by hand or remain from an older cluster:

```console
$ kubectl get secrets -A --field-selector type=kubernetes.io/service-account-token
```

## Pod Security Standards and Admission

RBAC decides who may create a pod. Pod Security decides what that pod may ask for, such as running as root or mounting the node's filesystem. The *Pod Security Standards* define three profiles, each a list of pod settings it forbids. *Pod Security Admission* is the built-in validating admission plugin, `PodSecurity`, that enforces one profile per namespace, chosen by namespace labels. It has been generally available since v1.25 and replaces PodSecurityPolicy, which v1.25 removed.

| Profile | What It Forbids |
| --- | --- |
| `privileged` | Nothing. For system agents run by trusted operators (CNI, storage, node monitoring). |
| `baseline` | Known privilege escalations: host namespaces, privileged containers, `hostPath`, host ports, the `host` field in probes and lifecycle hooks (v1.34 and later), non-default `procMount`, `Unconfined` seccomp, capabilities beyond a safe list, unsafe sysctls, disabling AppArmor, and custom SELinux users, roles or types. |
| `restricted` | Everything in `baseline`, plus: volume types limited to configMap, csi, downwardAPI, emptyDir, ephemeral, persistentVolumeClaim, projected and secret; `allowPrivilegeEscalation` must be `false`; `runAsNonRoot` must be `true`; `runAsUser` must not be `0`; seccomp must be set to `RuntimeDefault` or `Localhost`; capabilities must drop `ALL` and may add only `NET_BIND_SERVICE`. |

`baseline` is designed so that common application pods pass it without changes. `restricted` usually needs the settings in [Security Context Fields](#security-context-fields), which explains each one.

### Set the Profile With Namespace Labels

Each namespace carries up to three modes. Each mode names a profile and can pin the profile to a Kubernetes version.

| Mode | Effect |
| --- | --- |
| `enforce` | Violating pods are rejected. Applies only to Pod objects, not to the Deployment or Job that creates them. |
| `audit` | Violations are allowed and recorded as an annotation on the audit event. Applies to pods and to workload templates. |
| `warn` | Violations are allowed and returned to the client as a warning. Applies to pods and to workload templates. When you set `enforce` and leave `warn` unset, `warn` defaults to the enforce level. |

This namespace enforces `baseline`, and audits and warns at `restricted`:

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

- `<1>` Pin the profile definition to a minor version, so an upgrade that tightens the standard does not reject running workloads. `latest` follows the running Kubernetes version.
- `<2>` Audit and warn at the level you want to enforce next. Enforce one level below until the warnings stop.

:::danger
Because `enforce` ignores Deployments, a Deployment whose template violates the profile is accepted and then creates no pods. The failure appears as `FailedCreate` events on its ReplicaSet. At `kubectl apply` the author sees only a `Warning: would violate PodSecurity` line, which is easy to miss in script and CI logs, and sees nothing if someone set `warn` to a looser level than `enforce`. Keep `warn` at least as strict as `enforce`, and check ReplicaSet events after every rollout to a newly enforced namespace.
:::

### Roll Out a Profile Without Breaking Workloads

Turning on `enforce` in a namespace that already runs workloads can stop new pods from starting. Test the change first, then move one step at a time.

Dry-run the label change against every existing pod. The server returns one warning per pod that would be rejected and saves nothing:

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

### Set Cluster-Wide Defaults and Exemptions

A namespace without labels uses the defaults in the API server's admission configuration file, passed with `--admission-control-config-file`. The same file lists exemptions, which skip every mode for the listed users, runtime classes or namespaces.

This configuration enforces `baseline` everywhere by default and exempts `kube-system`:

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

Pod Security rejects pods by checking their `securityContext` block, the part of a manifest that states what a container may do. This section explains the fields the `restricted` profile checks, so you can set them on every workload you write. Pod-level fields apply to all containers. Container-level fields override them, and some fields exist at only one level.

Two Linux terms appear below. Seccomp is a kernel filter that limits which system calls a process may make. Capabilities split the power of the root user into separate pieces, such as `NET_BIND_SERVICE` (bind a port below 1024), so a process can hold one piece without full root.

This pod runs as a fixed non-root user, with no capabilities and a read-only root filesystem:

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

- `<1>` Pod level: `runAsNonRoot`, `runAsUser`, `runAsGroup`, `fsGroup`, `seccompProfile`, `seLinuxOptions`, `appArmorProfile`, `sysctls`, `supplementalGroups`. Only `fsGroup`, `sysctls` and the supplemental group fields are pod-only.
- `<2>` Container level only: `allowPrivilegeEscalation`, `readOnlyRootFilesystem`, `capabilities`, `privileged`, `procMount`.
- `<3>` A read-only root filesystem breaks any process that writes to `/tmp` or a cache path. Give it an `emptyDir` volume there.

| Field | What It Does |
| --- | --- |
| `runAsNonRoot: true` | The kubelet refuses to start a container whose image would run as UID 0. Combine it with `runAsUser` when the image leaves the user unset. |
| `runAsUser`, `runAsGroup` | Fix the UID and GID, whatever the image's `USER` line says. |
| `allowPrivilegeEscalation: false` | Sets the kernel's `no_new_privs` flag, so setuid binaries and file capabilities cannot raise privilege. Cannot be combined with `privileged: true` or `CAP_SYS_ADMIN`. |
| `readOnlyRootFilesystem: true` | Mounts the image layers read-only. Writes go only to declared volumes. |
| `capabilities.drop: ["ALL"]` | Removes every Linux capability. Add back `NET_BIND_SERVICE` if the process binds a port below 1024, and nothing else under `restricted`. |
| `seccompProfile.type: RuntimeDefault` | Applies the container runtime's default system call filter. `Localhost` with `localhostProfile` names a file under the kubelet's seccomp directory. `Unconfined` turns filtering off. |
| `privileged: false` | The default. `true` gives the container every capability and every host device. |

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

The security context limits what a pod may do on its node. NetworkPolicy limits whom it may talk to. By default every pod can reach every other pod and the internet. A `NetworkPolicy` selects pods and lists the traffic they may receive (`Ingress`) and send (`Egress`). A pod selected by a policy of a given type is *isolated* for that direction: only listed traffic passes. Policies only add up: the allowed traffic is the union of every policy that selects the pod. Reply traffic for an allowed connection is always allowed, and so is traffic into a pod from the node it runs on.

:::danger
NetworkPolicy is implemented by the CNI plugin. On a plugin without policy support (for example a bare Flannel install), the API server accepts every policy you apply and nothing enforces it. Test with a real connection, not by reading the object.
:::

Start with a policy that denies all ingress and egress to every pod in a namespace. Every other policy builds on it:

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

The default deny also blocks DNS for every pod in the namespace. Allow DNS again:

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

- `<1>` Kubernetes labels every namespace with its own name under this key, so you can select a namespace without adding labels to it.
- `<2>` CoreDNS keeps the `k8s-app: kube-dns` label for compatibility. A `namespaceSelector` and a `podSelector` in the same list item must both match (AND). Written as separate list items, either one is enough (OR), which allows much more traffic.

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

The default deny also blocks the API pods' egress, so the database policy alone does not open the connection. Allow egress from the API pods to the database pods on the same port:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: api-egress-db
  namespace: payments
spec:
  podSelector:
    matchLabels:
      app: api
  policyTypes:
  - Egress
  egress:
  - to:
    - podSelector:
        matchLabels:
          app: db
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

Prove a connection from inside a pod. This is the only test that shows what the CNI plugin enforces. The image must contain `nc`; if it does not, run the test from a debug pod that carries the same labels. From a pod labeled `app=api`, connect to the database Service. The connection succeeds:

```console
$ kubectl exec <api-pod> -n payments -- nc -zv -w 3 <db-service>.payments.svc 5432
```

Run the same test from a pod in `payments` without the `app=api` label. It times out, which proves the policies select by label:

```console
$ kubectl exec <other-pod> -n payments -- nc -zv -w 3 <db-service>.payments.svc 5432
```

:::note
A `podSelector` must match a pod's labels, not its Deployment's labels. When both ends of a connection are isolated, both policies must allow it: the source's egress policy and the destination's ingress policy.
:::

## Cap Namespace Use With Quotas and Limit Ranges

Quotas are a security control as much as a capacity control. Any identity that can create objects can fill etcd or use up the nodes' CPU and memory. A ResourceQuota caps what one namespace may consume and how many objects it may hold. A LimitRange supplies default requests and limits (the CPU and memory a container reserves and may not exceed), so a quota does not reject every pod that forgot to set them.

This quota caps compute, storage and object counts, and forbids load balancers and node ports:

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
- `<2>` `count/<resource>` counts objects of a core resource, and `count/<resource>.<group>` counts objects in any other group.

Once a quota names `requests.cpu` or `requests.memory`, every new pod in the namespace must set that request or be rejected. Add a LimitRange so pods without requests receive defaults instead of a refusal:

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

A rejected request returns `403 Forbidden` with `exceeded quota:` and the resource that went over the cap. A Deployment whose pods would exceed the quota is still created; its ReplicaSet records each refused pod as a `FailedCreate` event.

## Control Which Images May Run

Pod Security, quotas and NetworkPolicy limit what a pod may do. None of them checks whether the image is one you built and trust. That check also belongs to admission, and three tools can make it. This section shows where each fits and links to the manuals that cover them.

`ValidatingAdmissionPolicy` is built in, stable since v1.30, and evaluates CEL expressions against the object with no webhook to run. It cannot verify a signature, because it has no network access. It can enforce the rules around images: registry allow lists, no `latest` tag, digests only.

This policy and binding warn when a pod outside `kube-system` uses an image from any registry other than `registry.example.test`. It checks regular, init and ephemeral containers, and it matches the `pods/ephemeralcontainers` subresource, because `kubectl debug` adds ephemeral containers through that subresource rather than through the pod itself:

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
      resources: ["pods", "pods/ephemeralcontainers"]
  validations:
  - expression: >-
      object.spec.containers.all(c, c.image.startsWith('registry.example.test/')) &&
      (!has(object.spec.initContainers) || object.spec.initContainers.all(c, c.image.startsWith('registry.example.test/'))) &&
      (!has(object.spec.ephemeralContainers) || object.spec.ephemeralContainers.all(c, c.image.startsWith('registry.example.test/')))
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

- `<1>` Start with `Warn` or `Audit`, read what the policy catches, then switch to `Deny`. `Deny` and `Warn` cannot be combined.

Before you switch to `Deny`, prove that the policy catches each container list. This test pod has an external image only in an init container:

```yaml
# registry-policy-test.yaml
apiVersion: v1
kind: Pod
metadata:
  name: registry-policy-test
  namespace: payments
spec:
  initContainers:
  - name: init
    image: docker.io/library/busybox:1.37
    command: ["true"]
  containers:
  - name: app
    image: registry.example.test/app:1.0
```

Send it through admission without creating it. `kubectl` prints a warning that contains the policy's message:

```console
$ kubectl apply --dry-run=server -f registry-policy-test.yaml
```

Test the ephemeral container path against a throwaway pod in a test namespace, because an ephemeral container cannot be removed from a pod once added. The same warning appears:

```console
$ kubectl debug <test-pod> -n <test-namespace> --image=docker.io/library/busybox:1.37 -- true
```

Kyverno is the usual choice for signature verification. Its `ImageValidatingPolicy` (`policies.kyverno.io/v1`) matches images by reference, names [cosign](/docs/cosign/) or Notary attestors with a public key or keyless identity, and admits a pod only when the signature check succeeds; [the Kyverno manual](/docs/kyverno/) covers writing one and migrating from the older `ClusterPolicy` form. Sigstore's policy-controller does the same job with a `ClusterImagePolicy`. The built-in `ImagePolicyWebhook` admission plugin, configured through `--admission-control-config-file`, calls a backend you write.

Whichever you choose, it runs in the admission path for every pod. Set its failure policy on purpose, exempt `kube-system`, and run it in warn mode before you enforce, as with Pod Security.

Check whether a cluster already has admission webhooks or policies in the pod path:

```console
$ kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations,validatingadmissionpolicies
```

## Record Who Did What With Audit Logging

The controls so far decide what is allowed. The audit log records what happened: who sent which request to the API, when, and with what result. Without `--audit-policy-file` the API server logs nothing. The audit policy is a list of rules. The first rule that matches a request sets its level, so order rules from specific to general and end with a catch-all rule.

| Level | What Is Recorded |
| --- | --- |
| `None` | Nothing. Use it to drop noise explicitly. |
| `Metadata` | User, timestamp, verb, resource, response code. No bodies. |
| `Request` | Metadata plus the request body. |
| `RequestResponse` | Metadata plus both bodies. Large; use it for the few resources where the final state matters. |

Each request can produce an event at more than one stage. `RequestReceived` is written as soon as the request arrives, and `ResponseComplete` after the response is sent. This policy drops the first stage, silences routine control plane traffic, and records permission changes in full:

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
- `<2>` Drop the control plane's own routine requests first, before a broader rule matches them.
- `<3>` Record that a Secret was read, but never its body.
- `<4>` Permission changes, namespace label changes and webhook changes are the events you need to reconstruct an incident. Keep both bodies.
- `<5>` Catch-all: every remaining request at `Metadata`. A policy with no rules is invalid.

Pass the policy and a log backend to the API server. On a kubeadm cluster these are flags in the static pod manifest, with `hostPath` mounts for both paths:

```text
--audit-policy-file=/etc/kubernetes/audit-policy.yaml
--audit-log-path=/var/log/kubernetes/audit/audit.log
--audit-log-maxage=30
--audit-log-maxbackup=10
--audit-log-maxsize=100
```

`--audit-log-maxsize` is in megabytes and rotates the file. `--audit-log-maxbackup` and `--audit-log-maxage` delete old rotated files. Their defaults (100 MB, 100 files, 366 days) allow up to 10 GB on the control plane disk.

You can send events to a collector instead of, or as well as, writing them locally. The webhook backend takes a kubeconfig-format file that names the collector, and sends events in batches by default:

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

Confirm the API server is running with the audit flags:

```console
$ kubectl get pod -n kube-system -l component=kube-apiserver -o jsonpath='{range .items[*].spec.containers[*].command[*]}{@}{"\n"}{end}' | grep audit
```

## Harden the Control Plane and etcd

Everything in this manual can be bypassed by anyone who can read etcd or who holds a superuser kubeconfig. The settings in this section remove those paths around RBAC and admission.

### Encrypt Secrets at Rest

The API server stores Secrets in etcd unencrypted unless you give it an `EncryptionConfiguration`. Without it, anyone with an etcd snapshot or a copy of the control plane disk reads every Secret. [The Secrets manual](/docs/secrets/) walks through writing the configuration, re-encrypting existing Secrets and rotating keys. Two choices in it matter for hardening:

- **The provider.** A `kms` v2 provider, which keeps the key in an external key management service (KMS), is the strongest choice. Of the local providers, the Kubernetes documentation rates `secretbox` strong. It recommends against `aescbc`, which has a known weakness (padding oracle attacks), and against `aesgcm` unless you rotate keys automatically. `identity` means no encryption, and putting it first in the list turns encryption off.
- **The scope.** Encrypt `secrets` at least, and any other resource, such as `configmaps` or a custom resource, that carries credentials.

Prove a Secret is encrypted on disk by reading its raw value from etcd. Check for the prefix of the provider and version you configured: for example, `k8s:enc:secretbox:v1:<key-name>:` for secretbox, or `k8s:enc:kms:v2:<provider-name>:` for KMS v2. An unencrypted record starts with `k8s` followed by readable field names. Then confirm that the API server can still read the Secret with `kubectl get secret`:

```console
$ sudo etcdctl --endpoints=https://127.0.0.1:2379 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key get /registry/secrets/<namespace>/<secret> | hexdump -C | head
```

Since v1.37, the API server can also list and delete resources it can no longer decrypt, for example after a lost key, through the API instead of by editing etcd. This is a beta feature.

### Restrict Who Can Reach etcd

Access to etcd is root access to the cluster. Run etcd with `--client-cert-auth=true` and `--trusted-ca-file`, so only holders of a certificate from the etcd CA can connect, and give that certificate to the API servers alone (`--etcd-cafile`, `--etcd-certfile`, `--etcd-keyfile`). Peer traffic between etcd members uses `--peer-client-cert-auth=true` with `--peer-trusted-ca-file`. Allow ports 2379 and 2380 through the firewall only from the control plane nodes.

Take an etcd snapshot before any control plane change, and store it like a root credential: it holds every Secret in the cluster, encrypted only if encryption at rest was on when each Secret was written. [The etcd manual](/docs/etcd/) covers taking, checking and restoring snapshots with `etcdctl` and `etcdutl`.

### Renew Certificates and Lock Away the Super-Admin Kubeconfig

kubeadm issues component certificates for one year and CA certificates for ten. When the API server certificate expires, every client that connects to it over TLS fails, including `kubectl` and the cluster's own controllers.

List every certificate and its remaining time:

```console
$ sudo kubeadm certs check-expiration
```

Renew them all. On a cluster with several control plane nodes, run this on each one:

```console
$ sudo kubeadm certs renew all
```

The control plane components read their certificates only at start, so restart each static pod after a renewal. kubectl cannot restart a static pod. Instead, move its manifest out of `/etc/kubernetes/manifests/`, wait about 20 seconds for the kubelet to stop it, and move it back. Do one component, and one control plane node, at a time. `renew all` also renews the client certificates inside `admin.conf`, `controller-manager.conf` and `scheduler.conf`, so copy the new `admin.conf` to any machine that used the old one. A `kubeadm upgrade` renews the certificates as part of the upgrade, so clusters upgraded at least once a year rarely reach expiry.

kubeadm writes two superuser kubeconfigs. `/etc/kubernetes/super-admin.conf` is bound to `system:masters` and bypasses RBAC. `/etc/kubernetes/admin.conf` is bound to the group `kubeadm:cluster-admins`, which RBAC grants `cluster-admin`, so you can revoke it. Move `super-admin.conf` off the node into break-glass storage, and give people only OIDC identities for daily work.

Turn on kubelet certificate rotation so node certificates renew themselves, in the kubelet configuration:

```yaml
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
rotateCertificates: true
serverTLSBootstrap: true
```

`serverTLSBootstrap` makes the kubelet request its serving certificate from the cluster CA instead of signing its own. The API server can then verify kubelets with `--kubelet-certificate-authority`. A person or an approver controller must approve the resulting `kubernetes.io/kubelet-serving` CSRs.

List pending CSRs:

```console
$ kubectl get csr
```

### API Server and Kubelet Settings to Check

These settings decide whether the API server and the kubelet accept unauthenticated or unauthorized callers. Check each one on every cluster you take over.

| Setting | Secure Value | Why |
| --- | --- | --- |
| kube-apiserver `--anonymous-auth` | `false`, or restrict with an `anonymous` block in `AuthenticationConfiguration` to `/healthz`, `/readyz`, `/livez` | Anonymous requests reach RBAC as `system:unauthenticated` |
| kube-apiserver `--authorization-mode` | `Node,RBAC` | `AlwaysAllow` is the flag default when no config file is given |
| kube-apiserver `--profiling` | `false` | Defaults to `true`; exposes the Go profiling endpoints at `/debug/pprof` |
| kube-apiserver `--service-account-lookup` | `true` (default) | Rejects tokens whose Secret was deleted |
| kube-apiserver `--tls-min-version` | `VersionTLS12` or `VersionTLS13` | States the minimum explicitly. Current releases are built with Go 1.22 or later, whose servers already refuse TLS 1.0 and 1.1 when no minimum is set |
| kubelet `authentication.anonymous.enabled` | `false` (default) | Anonymous kubelet access reads logs and runs exec |
| kubelet `authorization.mode` | `Webhook` (default) | `AlwaysAllow` makes every kubelet caller root on the node |
| kubelet `readOnlyPort` | `0` (default) | An unauthenticated port with pod and node data |
| kubelet `protectKernelDefaults` | `true` | Default `false` lets the kubelet change kernel settings (sysctls) |

## Check Nodes Against the CIS Benchmark With kube-bench

After you harden the cluster, check it against an outside standard. kube-bench runs the CIS Kubernetes Benchmark, the Center for Internet Security's consensus checklist for configuring Kubernetes, against a node. It prints a pass, fail or warn result per check, with a remediation for each failure. It reads configuration files and process arguments on the node, so it runs on the node or in a pod with the host filesystem mounted, one target at a time. The targets are `master` (API server, controller manager and scheduler), `controlplane` (how users authenticate and what the audit policy records), `etcd`, `node` (kubelet) and `policies` (RBAC, service accounts, Pod Security and NetworkPolicy).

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

kube-bench maps the detected Kubernetes version to a CIS benchmark release. In v0.17.0 the newest entry maps Kubernetes 1.34 and 1.35 to `cis-2.0`. For a newer cluster such as v1.37, it falls back to the nearest mapped version and uses `cis-2.0`. Name the benchmark explicitly so reports stay comparable across kube-bench upgrades:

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

Each check prints `[PASS]`, `[FAIL]`, `[WARN]` or `[INFO]` with its number and title. `WARN` means the check is manual or the tool could not inspect the setting, not that it passed. The remediation section repeats every failed and warned check with the exact flag or file change. Fix the `FAIL` lines on the API server, controller manager, scheduler, etcd and kubelet, and treat `WARN` lines as a review list. Most checks in the `policies` target are manual; the RBAC, service account, Pod Security and NetworkPolicy sections of this manual are the remediation for them.

## Failure Modes and Fixes

Each entry starts from the error or behavior you see, lists the likely causes, gives the command that tells them apart, and gives the fix.

### Request Fails With 403 Forbidden

Symptom: `Error from server (Forbidden): <resource> is forbidden: User "<user>" cannot <verb> resource "<resource>" in API group "<group>" in the namespace "<namespace>"`.

The message names the identity the server resolved, the verb, the resource, the group and the namespace. Authentication succeeded; authorization said no. Confirm the identity is the one you expected:

```console
$ kubectl auth whoami
```

Confirm the denial with the exact verb, resource and group from the message:

```console
$ kubectl auth can-i <verb> <resource>.<group> -n <namespace>
```

List what the identity does have in that namespace:

```console
$ kubectl auth can-i --list -n <namespace>
```

Find the bindings that name the identity or its groups, with the commands in [Check Who Can Do What](#check-who-can-do-what), then compare the role's rules with the message. The common causes:

- The binding is in the wrong namespace.
- The Role lacks the subresource (`pods/log`, `pods/exec`, `deployments/scale`).
- The user or group in the message carries an OIDC prefix that the binding omits.
- The resource is in a named API group and the rule says `""`.

A `Forbidden` whose message mentions `exceeded quota`, `violates PodSecurity` or a webhook name is an admission rejection with the same status code. Read the message, not the code, and go to the matching entry below.

### kubectl Says You Must Be Logged In (401 Unauthorized)

Symptom: `error: You must be logged in to the server (Unauthorized)`.

No authenticator accepted the credential. Check which context and user kubectl is using:

```console
$ kubectl config current-context
```

Read the user entry for an expired certificate or an old token:

```console
$ kubectl config view --minify
```

The cause depends on the credential type:

- **Client certificate:** check its dates with the command in [Client Certificates](#client-certificates).
- **OIDC token:** the token has usually expired, and the credential plugin needs to log in again.
- **Service account token:** `--service-account-lookup` rejects tokens whose Secret or pod no longer exists, and a bound token past its expiry is refused by design.

Issue a fresh service account token:

```console
$ kubectl create token <serviceaccount> -n <namespace>
```

A `401` for every user at once, after a control plane change, usually means the API server lost `--client-ca-file` or `--service-account-key-file`, or the OIDC issuer became unreachable. Check the API server log.

### Pod Rejected by Pod Security

Symptom: a direct `kubectl apply` of a Pod fails with `pods "<pod>" is forbidden: violates PodSecurity "restricted:latest": allowPrivilegeEscalation != false (container "<name>" must set securityContext.allowPrivilegeEscalation=false), ...` (trimmed), or a Deployment applies cleanly and never gets pods.

For the Deployment case, the refusal is on the ReplicaSet:

```console
$ kubectl describe replicaset -n <namespace> -l app=<app>
```

The `FailedCreate` event lists every violated control. Each one names the field and the required value. Fix the pod template until the list is empty. The usual set for `restricted`:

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

### Container Will Not Start Because the Image Runs as Root

Symptom: the pod shows `CreateContainerConfigError`, and its events say `container has runAsNonRoot and image will run as root` or `container has runAsNonRoot and image has non-numeric user (<user>), cannot verify user is non-root`.

Pod Security accepted the pod because it sets `runAsNonRoot: true`. The kubelet then checks the image itself before it starts the container. Two causes:

- The image runs as root, because its `USER` line is missing or is `root`.
- The image's `USER` is a name, such as `nobody`. The kubelet can check only a numeric UID, so it refuses to start the container.

Read the exact message:

```console
$ kubectl describe pod <pod> -n <namespace>
```

Read the user the image declares, on a machine with Docker ([the Docker manual](/docs/docker/) covers image inspection):

```console
$ docker image inspect --format '{{.Config.User}}' <image>
```

Fix it in one of two ways. Set a numeric `runAsUser`, such as `10001`, in the pod's `securityContext`, as shown in [Security Context Fields](#security-context-fields). Or rebuild the image with a numeric `USER` line, as [the Container Security manual](/docs/container_security/) shows. Either way, the files the process writes must be writable by that UID, or the container fails later with permission errors.

### Pods Rejected by a Quota

Symptom: `pods "<pod>" is forbidden: exceeded quota: <quota>, requested: ..., used: ..., limited: ...`, or `pods "<pod>" is forbidden: failed quota: <quota>: must specify ...`. For a Deployment, no pods appear and the ReplicaSet shows `FailedCreate` events with the same text.

`exceeded quota` means the namespace has used its cap for the named resource. `must specify` means the quota caps a resource, such as `requests.cpu`, that the pod does not set, and no LimitRange supplies a default. Read use against the cap:

```console
$ kubectl describe quota -n <namespace>
```

Check whether a LimitRange supplies defaults:

```console
$ kubectl describe limitrange -n <namespace>
```

For `exceeded quota`, lower the pod's requests or replica count, delete unused objects, or ask whoever owns the quota to raise it (the built-in `admin` role cannot change a ResourceQuota). For `must specify`, set requests and limits in the pod template, or add a LimitRange as shown in [Cap Namespace Use With Quotas and Limit Ranges](#cap-namespace-use-with-quotas-and-limit-ranges).

### Pod Cannot Reach DNS After Default Deny

Symptom: after a default-deny egress policy is applied, pods log `no such host` or `Temporary failure in name resolution`, connections by IP address still work, and nothing in the application changed.

Confirm it is name resolution and not reachability:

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

Apply the `allow-dns` policy from [NetworkPolicy](#networkpolicy), with both UDP and TCP on port 53, and test again. If it still fails, check two causes. First, the DNS pods may carry a different label than the policy selects; the command above shows their labels. Second, the cluster may run NodeLocal DNSCache, a DNS cache that runs on each node in the host network. Most network plugins treat a host-network pod as the node itself, so a pod selector does not match it. Allow the cache's address with an `ipBlock` rule instead.

### NetworkPolicy Has No Effect

Symptom: you applied a policy that should block a connection, and the connection still succeeds.

The likely causes, in order:

1. The CNI plugin does not enforce NetworkPolicy. The API server accepts the policy anyway.
2. The policy's `podSelector` does not match the pod's labels, or the policy is in a different namespace than the pod.
3. The traffic comes from the pod's own node, such as kubelet probes or a host-network pod. Traffic from the node into the pod is always allowed.

Compare the pod's labels with the policy's selector:

```console
$ kubectl get pods -n <namespace> --show-labels
```

Read which pods the policy selects:

```console
$ kubectl describe networkpolicy <policy> -n <namespace>
```

If the selector matches, find which CNI plugin the cluster runs by its pods in `kube-system`:

```console
$ kubectl get pods -n kube-system -o wide
```

If the plugin does not support NetworkPolicy, policies cannot work until you install one that does. [The Cilium manual](/docs/cilium/#policy-applied-but-traffic-still-flows) covers this symptom for Cilium. Always retest with the `nc` command in [NetworkPolicy](#networkpolicy).

### Workload Gets 401 After Running for Hours

Symptom: a workload that worked for hours starts receiving `401 Unauthorized` from the API server, or from a service that checks its projected token.

Bound tokens expire. The kubelet rewrites the token file before it expires, but an application that read the file once at startup still holds the old token. Confirm the file on disk is current. A token's payload is base64url-encoded without padding, which plain `base64 -d` does not always decode, so this command converts the alphabet and lets `jq` decode it. If the pod mounts its projected token at another path, use that path. A decode failure prints an error rather than nothing:

```console
$ kubectl exec <pod> -n <namespace> -- cat /var/run/secrets/kubernetes.io/serviceaccount/token | jq -R 'split(".")[1] | gsub("-";"+") | gsub("_";"/") | @base64d | fromjson | {exp, expires: (.exp | todate), aud}'
```

The output shows `exp`, the expiry time as a Unix timestamp, the same time in UTC, and `aud`, the audiences that may accept the token. Decoding only inspects the token; it does not verify its signature. If the file is current and the application still fails, the application caches the token. Change it to read the file again on each request or every few minutes. If the token was copied out of the pod to run somewhere else, it stopped working when the pod was deleted, which is the intended behavior. Issue a token for that use instead:

```console
$ kubectl create token <serviceaccount> -n <namespace> --duration 1h
```

### Every kubectl Call Fails With an Expired Certificate

Symptom: `kubectl` fails with an error that contains `x509: certificate has expired or is not yet valid`, often for every user at once.

The likely causes, in order: the API server certificate expired (kubeadm issues it for one year), the client certificate in your kubeconfig expired, or the clock on your machine or on the node is wrong, which produces "not yet valid". On a control plane node, list every certificate and its remaining time:

```console
$ sudo kubeadm certs check-expiration
```

If the server certificates have expired, renew them on every control plane node and restart the static pods, as [Renew Certificates and Lock Away the Super-Admin Kubeconfig](#renew-certificates-and-lock-away-the-super-admin-kubeconfig) shows. Then copy the renewed `admin.conf` to the machines that use it. If only your own client certificate expired, check it with the command in [Client Certificates](#client-certificates) and ask for a new credential. If the dates look valid, check the clock; [the TLS Certificates manual](/docs/tls_certificates/#certificate-is-not-yet-valid-on-one-host) covers clock problems.

### Control Plane Disk Fills After Turning On Auditing

Symptom: the control plane disk fills, or the API server slows down, after you turn on auditing.

Measure what is being written:

```console
$ sudo du -sh /var/log/kubernetes/audit/
```

Find the heaviest users and verbs with the counting commands in [Record Who Did What With Audit Logging](#record-who-did-what-with-audit-logging). The usual causes, in order:

1. `RequestReceived` is not omitted, which doubles the volume.
2. `RequestResponse` is set on resources that change often, such as pods, events or leases.
3. No `None` rule drops the watches of system components.

Lower the catch-all rule to `Metadata`. Add `None` rules for `system:kube-proxy`, `system:kube-scheduler`, `system:kube-controller-manager` and the node group's `leases` traffic. Lower `--audit-log-maxsize` and `--audit-log-maxbackup`. The API server reads the policy file only at start, so restart the static pod after editing it, or move to the webhook backend and let the collector keep the history.

## Quick Reference

These are the commands and settings from the body that you come back to most. In the tables, `<ns>` is the namespace, `<sa>` the service account and `<name>` the object name.

| Command | Answers |
| --- | --- |
| `kubectl auth whoami` | Who the server thinks you are |
| `kubectl auth can-i <verb> <resource> -n <ns>` | One permission check |
| `kubectl auth can-i --list -n <ns>` | Everything you may do here |
| `kubectl auth can-i '*' '*'` | Are you a superuser |
| `kubectl auth can-i <verb> <resource> --as=system:serviceaccount:<ns>:<sa>` | What a workload may do |
| `kubectl auth can-i get pods --subresource=log` | Subresource check |
| `kubectl auth reconcile -f rbac.yaml --dry-run=client` | Preview RBAC changes |
| `kubectl create role <name> --verb=get,list --resource=pods -n <ns>` | Namespaced role |
| `kubectl create rolebinding <name> --clusterrole=view --serviceaccount=<ns>:<sa> -n <ns>` | Bind a built-in role to a workload |
| `kubectl get clusterrolebindings -o jsonpath='{range .items[?(@.roleRef.name=="cluster-admin")]}{.metadata.name}{"\n"}{end}'` | Who is cluster-admin |
| `kubectl create token <sa> -n <ns> --duration 10m` | Short-lived test token |
| `kubectl get secrets -A --field-selector type=kubernetes.io/service-account-token` | Legacy tokens still around |
| `kubectl label --dry-run=server --overwrite ns <ns> pod-security.kubernetes.io/enforce=restricted` | What would break under a profile |
| `kubectl get namespaces --selector='!pod-security.kubernetes.io/enforce'` | Namespaces with no enforcement |
| `kubectl describe replicaset -n <ns> -l app=<app>` | Why a Deployment has no pods |
| `kubectl exec <pod> -n <ns> -- id` | Effective UID in the container |
| `kubectl get networkpolicy -n <ns>` | Policies in force |
| `kubectl get pods -n <ns> --show-labels` | Labels a policy selector must match |
| `kubectl exec <pod> -n <ns> -- nslookup kubernetes.default` | DNS still works after default deny |
| `kubectl describe quota -n <ns>` | Use against the cap |
| `kubectl describe limitrange -n <ns>` | Default requests and limits |
| `kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations,validatingadmissionpolicies` | What else runs in admission |
| `sudo kubeadm certs check-expiration` | Certificate remaining time |
| `sudo kubeadm certs renew all` | Renew control plane certificates |
| `kubectl get csr` | Pending kubelet certificates |
| `etcdctl ... get /registry/secrets/<ns>/<name> \| hexdump -C` | Encryption at rest is in effect |
| `sudo kube-bench run --targets node --benchmark cis-2.0` | CIS checks on a node |

| Field | Set It To |
| --- | --- |
| `automountServiceAccountToken` | `false` on the ServiceAccount and on pods that do not call the API |
| `pod-security.kubernetes.io/enforce` | `baseline` now, `restricted` once `warn` shows no violations |
| `pod-security.kubernetes.io/enforce-version` | The current minor, `v1.37`, not `latest` |
| `securityContext.runAsNonRoot` | `true` |
| `securityContext.runAsUser` | A numeric non-zero UID, such as `10001` |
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
- [https://github.com/kubernetes/kubernetes/blob/master/pkg/kubelet/kuberuntime/security\_context\_others.go](https://github.com/kubernetes/kubernetes/blob/master/pkg/kubelet/kuberuntime/security_context_others.go) (kubelet runAsNonRoot checks and their error messages)
- [https://kubernetes.io/docs/concepts/services-networking/network-policies/](https://kubernetes.io/docs/concepts/services-networking/network-policies/) (NetworkPolicy spec, default deny, isolation semantics, AND and OR selector behavior, node traffic always allowed, hostNetwork pods)
- [https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/) (kube-dns label, nslookup test)
- [https://kubernetes.io/docs/concepts/policy/resource-quotas/](https://kubernetes.io/docs/concepts/policy/resource-quotas/) and [https://kubernetes.io/docs/concepts/policy/limit-range/](https://kubernetes.io/docs/concepts/policy/limit-range/) (quota keys, count syntax, LimitRange fields and behavior)
- [https://kubernetes.io/docs/tasks/debug/debug-cluster/audit/](https://kubernetes.io/docs/tasks/debug/debug-cluster/audit/) (audit policy, levels, stages, log and webhook backends)
- [https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/](https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/) (provider strength table, etcd verification prefix)
- [https://kubernetes.io/docs/tasks/administer-cluster/kms-provider/](https://kubernetes.io/docs/tasks/administer-cluster/kms-provider/) (the `k8s:enc:kms:v2:` prefix for KMS v2 data in etcd)
- [https://kubernetes.io/docs/reference/access-authn-authz/certificate-signing-requests/](https://kubernetes.io/docs/reference/access-authn-authz/certificate-signing-requests/) (CSR approval needs `update` on the approval subresource and `approve` on `signers`; the `kube-apiserver-client` signer has no subject restrictions)
- [https://kubernetes.io/docs/reference/kubectl/generated/kubectl\_config/kubectl\_config\_view/](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_config/kubectl_config_view/) (`--minify` for the current context and `--flatten` for embedded certificates)
- [https://datatracker.ietf.org/doc/html/rfc7515](https://datatracker.ietf.org/doc/html/rfc7515) (JSON Web Signature: base64url encoding without padding)
- [https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/](https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/) (etcd TLS flags and access restriction)
- [https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/](https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/) (undecryptable resource handling beta in v1.37)
- [https://github.com/kubernetes/kubernetes/blob/v1.37.4/staging/src/k8s.io/pod-security-admission/api/helpers.go](https://github.com/kubernetes/kubernetes/blob/v1.37.4/staging/src/k8s.io/pod-security-admission/api/helpers.go) (warn level defaults to the enforce level when unset)
- [https://go.dev/doc/go1.22](https://go.dev/doc/go1.22) (crypto/tls servers default to a TLS 1.2 minimum)
- [https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/) (certificate lifetimes, check-expiration, renew on every control plane node, restarting static pods, renewed kubeconfig files, admin.conf and super-admin.conf)
- [https://kubernetes.io/docs/reference/command-line-tools-reference/kube-apiserver/](https://kubernetes.io/docs/reference/command-line-tools-reference/kube-apiserver/) and [https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/](https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/) (API server flags and defaults, including the audit log rotation defaults; KubeletConfiguration fields and defaults)
- [https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/](https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/) (ValidatingAdmissionPolicy and binding, stable since v1.30)
- [https://github.com/aquasecurity/kube-bench](https://github.com/aquasecurity/kube-bench) (v0.17.0, 2026-11-30; job.yaml, run flags, cfg/config.yaml version and target mapping, version step-down in cmd/common.go)
- [https://kyverno.io/docs/policy-types/image-validating-policy/](https://kyverno.io/docs/policy-types/image-validating-policy/) (ImageValidatingPolicy, policies.kyverno.io/v1)
