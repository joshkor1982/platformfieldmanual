---
title: "Carvel Field Manual"
description: "Template with ytt, pin images with kbld, deploy with kapp, move bundles with imgpkg, vendor files with vendir, and reconcile with kapp-controller."
sidebar:
  label: "Carvel"
  order: 11
---

Download the [Carvel PDF](/field-manuals/carvel.pdf) for offline use, the [EPUB](/field-manuals/epub/carvel.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#carvel-field-manual).

## About This Manual

This manual covers the six main Carvel tools: `ytt`, `kbld`, `kapp`, `kapp-controller` (with its `kctrl` command line), `imgpkg` and `vendir`. You use them to write configuration, pin it, deploy it and carry it into a network with no internet. The manual does not cover `secretgen-controller` beyond a short mention, or the experimental `kwt` and Terraform provider. It is for engineers who already run workloads with `kubectl`; if you do not, start with [the Kubernetes manual](/docs/kubernetes/). If something is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was checked against carvel.dev and the `carvel-dev` repositories on 2026-12-17, and written against **ytt 0.56.0**, **kbld 0.50.0**, **kapp 0.66.3**, **kapp-controller and kctrl 0.61.2**, **imgpkg 0.49.2** and **vendir 0.47.0**, the newest release of each on that date. The workflows were run on macOS on Apple silicon, against a throwaway `kind` cluster on Kubernetes 1.34.11 and a local registry that served TLS from a private certificate authority. Replace `registry.example.test` with your own registry.

## Purpose and Scope

Carvel is a set of small tools for shipping applications to Kubernetes. Each tool does one job and hands plain files to the next, so you can adopt one and leave the rest. `ytt` can feed `kubectl`, and `kapp` can deploy YAML that another program rendered.

The project is in the Sandbox level of the Cloud Native Computing Foundation (CNCF), the entry level for hosted projects; it was accepted on 2022-09-14. All six tools are Apache 2.0 licensed, their repositories are active, and each had a release in November or December 2026.

| Tool | Its job | Version | Released |
| --- | --- | --- | --- |
| `ytt` | Fill in and patch YAML as data, not as text | 0.56.0 | 2026-11-16 |
| `kbld` | Replace image tags with digests, and build images | 0.50.0 | 2026-11-16 |
| `kapp` | Deploy a set of objects as one application | 0.66.3 | 2026-12-04 |
| `kapp-controller` | Do the same from inside the cluster, continuously | 0.61.2 | 2026-12-04 |
| `imgpkg` | Pack configuration and its images into a registry, and move them | 0.49.2 | 2026-11-16 |
| `vendir` | Copy third-party files into your repository from a declared source | 0.47.0 | 2026-11-16 |

The same organization maintains `secretgen-controller` (0.22.0), which generates Secrets in a cluster and shares them between namespaces. The project lists `kwt` and `terraform-provider-carvel` as experimental. Their last releases date from 2023, so check their state before you depend on either.

The rest of this manual uses six terms:

- An **OCI registry** is a server that stores container images in the format set by the Open Container Initiative (OCI).
- A **digest** is the SHA-256 fingerprint of an image, written `name@sha256:...`. A tag such as `1.29` can be moved to different content; a digest cannot.
- A **bundle** is an OCI image that `imgpkg` creates to hold configuration files plus a list of the images that configuration needs.
- A **lock file** records the exact versions a tool chose, so that the next run can choose the same ones.
- A **custom resource** (CR) is a Kubernetes object of a kind that an add-on defines, such as the `App` kind from `kapp-controller`.
- A **data value** is a `ytt` input: a named setting that templates read.

The figure shows how the tools line up on the way from your repository to a cluster.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/carvel-light.svg" alt="The Carvel tools on the path from a repository to a cluster. 1: vendir copies third-party files into the repository and records them in a lock file. 2: ytt renders templates and data values into YAML. 3: kbld replaces image tags with digests. 4: imgpkg pushes the configuration and the image list to a registry as a bundle. From there, either kapp on your machine deploys the rendered YAML, or kapp-controller inside the cluster pulls the bundle and runs ytt, kbld and kapp itself." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/carvel-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>You can stop after any step. The command-line path ends in kapp; the in-cluster path ends in kapp-controller.</figcaption>
</figure>

## Install the Tools

Each tool is a single binary on its repository's GitHub release page, so you install only what you use. The example installs `ytt` on a Linux AMD64 machine. The others follow the same pattern with their own repository name and version.

Download the binary:

```console
$ curl -fsSLO https://github.com/carvel-dev/ytt/releases/download/v0.56.0/ytt-linux-amd64
```

Download the checksum list:

```console
$ curl -fsSLO https://github.com/carvel-dev/ytt/releases/download/v0.56.0/checksums.txt
```

Download the certificate that signed the list:

```console
$ curl -fsSLO https://github.com/carvel-dev/ytt/releases/download/v0.56.0/checksums.txt.pem
```

Download the signature:

```console
$ curl -fsSLO https://github.com/carvel-dev/ytt/releases/download/v0.56.0/checksums.txt.sig
```

A checksum proves that the download is intact. The signature proves who published the checksum list. Check it with `cosign`, which [the Cosign manual](/docs/cosign/) covers; the output ends in `Verified OK`. Cosign 3 also prints a notice that these two flags are deprecated:

```console
$ cosign verify-blob checksums.txt --certificate checksums.txt.pem --signature checksums.txt.sig --certificate-identity-regexp='^https://github.com/carvel-dev/' --certificate-oidc-issuer=https://token.actions.githubusercontent.com
```

Check the binary against the verified list. The line must end in `OK`:

```console
$ sha256sum -c checksums.txt --ignore-missing
```

Install it on your path:

```console
$ sudo install -m 0755 ytt-linux-amd64 /usr/local/bin/ytt
```

Confirm the version, which prints `ytt version 0.56.0`:

```console
$ ytt version
```

The `kctrl` binary comes from the `kapp-controller` release page. That release signs its checksum list with a single bundle file, `checksums.json`, in place of a separate certificate and signature:

```console
$ cosign verify-blob checksums.txt --bundle checksums.json --certificate-identity-regexp='^https://github.com/carvel-dev/' --certificate-oidc-issuer=https://token.actions.githubusercontent.com
```

The project also publishes a Homebrew tap, `carvel-dev/carvel`, for macOS and Linux workstations. It was not run for this manual.

## Template Configuration With `ytt`

One application usually needs slightly different YAML in each environment. Text templating can produce broken indentation and quoting. `ytt` avoids that by reading YAML as a tree of maps and lists. Its instructions sit in comments that start with `#@`, written in a small Python-like language called Starlark.

### Declare the Inputs

Start with a schema, which names every data value, gives it a default and fixes its type. The default's type is the value's type: `2` makes an integer, `hello` a string. A validation annotation narrows what is allowed. Save this as `config/schema.yaml`:

```yaml
#@data/values-schema
---
name: web
#@schema/validation min=1, max=10
replicas: 2
image: nginx:1.29-alpine
greeting: hello
```

### Write the Template

A template is YAML that reads those values. `load` imports a module, `#@ def` defines a reusable fragment, and `#@ data.values.<key>` inserts a value. Save this as `config/app.yaml`:

```yaml
#@ load("@ytt:data", "data")

#@ def labels():
app: #@ data.values.name
#@ end

---
apiVersion: v1
kind: ConfigMap
metadata:
  name: #@ data.values.name
  labels: #@ labels()
data:
  greeting: #@ data.values.greeting
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: #@ data.values.name
  labels: #@ labels()
spec:
  replicas: #@ data.values.replicas
  selector:
    matchLabels: #@ labels()
  template:
    metadata:
      labels: #@ labels()
    spec:
      containers:
      - name: web
        image: #@ data.values.image
        ports:
        - containerPort: 80
        envFrom:
        - configMapRef:
            name: #@ data.values.name
```

A comment for humans starts with `#!`. A plain `#` comment in a template is an error.

Render the directory to standard output:

```console
$ ytt -f config/
```

### Set Values per Environment

Each environment supplies only what differs. A values file is plain YAML with no annotations. Save this as `envs/prod.yaml`:

```yaml
replicas: 4
greeting: hello from prod
```

Render with it:

```console
$ ytt -f config/ --data-values-file envs/prod.yaml
```

Override one string from the command line:

```console
$ ytt -f config/ -v greeting="hello again"
```

`-v` always passes a string. Use `--data-value-yaml` when the value is a number, a boolean or a list:

```console
$ ytt -f config/ --data-value-yaml replicas=3
```

Read values from environment variables with a prefix. Here `DEMO_greeting` sets `greeting`, and a double underscore steps into a nested map:

```console
$ DEMO_greeting=hi ytt -f config/ --data-values-env DEMO
```

`ytt` rejects a wrong type, a value outside its validation and a key the schema never declared, and it exits 1 in each case. A pipeline therefore stops at the typo, before anything reaches the cluster.

Show the final values after every file and flag has applied:

```console
$ ytt -f config/ --data-values-inspect
```

Print the schema as OpenAPI version 3, which documents the inputs and which a `kapp-controller` package can publish:

```console
$ ytt -f config/ --data-values-schema-inspect -o openapi-v3
```

### Patch With Overlays

Sometimes you need to change something the template author did not turn into a value, often in a file you vendored and do not want to edit. An **overlay** is a YAML document that says which documents to match and what to merge into them. `missing_ok=True` adds a key that is not there yet. Save this as `envs/limits.yaml`:

```yaml
#@ load("@ytt:overlay", "overlay")

#@overlay/match by=overlay.subset({"kind": "Deployment"})
---
spec:
  template:
    spec:
      containers:
      #@overlay/match by="name"
      - name: web
        #@overlay/match missing_ok=True
        resources:
          limits:
            memory: 64Mi
```

Apply the overlay together with the production values:

```console
$ ytt -f config/ -f envs/limits.yaml --data-values-file envs/prod.yaml
```

A document match expects exactly one document unless you say otherwise. When nothing matches, `ytt` stops with `Expected number of matched nodes to be 1, but was 0`, so a renamed object cannot silently lose its patch. Add `expects="1+"` to the match when several documents should change.

### Reuse a Library

A **library** is a directory under `_ytt_lib/` that renders on its own, with its own schema. It lets you instantiate the same template several times with different values. Put a schema and a template in `_ytt_lib/web/`, then call it from a top-level file:

```yaml
#@ load("@ytt:library", "library")
#@ load("@ytt:template", "template")

#@ web = library.get("web")
--- #@ template.replace(web.with_data_values({"name": "blue"}).eval())
--- #@ template.replace(web.with_data_values({"name": "green"}).eval())
```

### `ytt` Access Scope and Limits

Template code sees only the files you pass with `-f`, and it has no network or general filesystem access. `ytt` sets no CPU or memory limit of its own, so put a timeout around templates you did not write. `-f` and `--data-values-file` also accept HTTP URLs; prefer vendored local files in pipelines.

## Pin Images With `kbld`

The rendered YAML still names `nginx:1.29-alpine`, and a tag can point somewhere else tomorrow. `kbld` reads YAML, finds every `image` key, asks the registry for the digest and writes the digest in its place. It also adds an annotation that records the original tag.

### Resolve Tags to Digests

Pipe rendered configuration through `kbld`:

```console
$ ytt -f config/ | kbld -f -
```

The log line shows the choice made:

```text
resolve | final: nginx:1.29-alpine -> index.docker.io/library/nginx@sha256:5616878291a2eed594aee8db4dade5878cf7edcb475e59193904b198d9b830de
```

A tag that does not exist fails the whole run with `MANIFEST_UNKNOWN`, which catches the mistake before a Pod does.

List the references `kbld` would act on, without contacting a registry:

```console
$ ytt -f config/ | kbld -f - --unresolved-inspect
```

A multi-platform tag points to an index that lists one image per platform, and `kbld` keeps the index digest by default. Pin one platform only when every node shares it:

```console
$ ytt -f config/ | kbld -f - --platform linux/arm64
```

### Lock the Result

Resolving again next week can give a different digest. A lock file keeps the choice.

Write the digests in the ImagesLock format that `imgpkg` bundles use:

```console
$ ytt -f config/ | kbld -f - --imgpkg-lock-output images.lock.yml
```

Pass the lock back in as another input, and `kbld` reuses its digests:

```console
$ ytt -f config/ | kbld -f - -f images.lock.yml
```

### Build and Push an Image

`kbld` can also build the images your YAML refers to, using Docker or another supported builder, and push them. A `Config` document, which `kbld` consumes and removes from the output, maps an image name to a source directory and a destination:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: hello
spec:
  containers:
  - name: web
    image: hello-web
---
apiVersion: kbld.k14s.io/v1alpha1
kind: Config
sources:
- image: hello-web
  path: src
destinations:
- image: hello-web
  newImage: registry.example.test/demo/hello-web
```

With a `Dockerfile` in `src/`, build, push and pin in one step:

```console
$ kbld -f app.yml
```

The annotation on the output records the local source path, which can name your user account. Turn annotations off for output you publish:

```console
$ kbld -f app.yml --images-annotation=false
```

## Deploy With `kapp`

`kubectl apply` handles objects one at a time and does not remember which of them belong together. `kapp` treats everything you hand it as one **application**. It labels every object, records the application in a ConfigMap named after it, shows the changes before it makes them, waits until the objects are ready, and deletes objects you removed from the files.

`kapp` runs on your machine with your kubeconfig. It installs nothing in the cluster.

### Preview and Deploy

Create the namespace that the examples use:

```console
$ kubectl create namespace demo
```

See what would change, line by line, and stop there. With `--diff-exit-status`, exit status 2 means no changes and 3 means changes are pending, which suits a pipeline gate:

```console
$ ytt -f config/ | kapp deploy -a web-app -n demo -f - --diff-changes --diff-run --diff-exit-status
```

Deploy. `-y` skips the confirmation prompt:

```console
$ ytt -f config/ | kapp deploy -a web-app -n demo -f - -y
```

`kapp` creates the objects in a safe order, then follows the Deployment down to its Pods until they are ready. The default wait limit is 15 minutes; shorten it in pipelines:

```console
$ ytt -f config/ | kapp deploy -a web-app -n demo -f - --wait-timeout 5m -y
```

When a field was changed in the cluster by someone else, `kapp` compares against the live object, so the next diff shows the drift and the deploy puts it back.

The application name must not match the name of a ConfigMap in your own files, because the record is itself a ConfigMap. That is why the example uses `web-app` for objects named `web`.

### Inspect an Application

List the applications in a namespace:

```console
$ kapp ls -n demo
```

Show every object in one application, with children such as ReplicaSets and Pods indented under their owners:

```console
$ kapp inspect -a web-app -n demo --tree
```

Follow the logs of its Pods, including new ones as they start:

```console
$ kapp logs -a web-app -n demo -f
```

List past deployments with their start time, outcome and change count:

```console
$ kapp app-change ls -a web-app -n demo
```

`kapp` keeps up to 200 of these records per application by default. They are history, not a restore point: there is no `rollback` command. To go back, render the previous Git commit and deploy it.

### Restart Pods When Configuration Changes

A Deployment does not restart its Pods when a ConfigMap it reads changes. A `kapp.k14s.io/versioned` annotation solves this. `kapp` creates a new object for each change (`web-ver-1`, then `web-ver-2`) and rewrites the references to it, which rolls the Deployment. You can add the annotation from an overlay, saved in `config/`:

```yaml
#@ load("@ytt:overlay", "overlay")

#@overlay/match by=overlay.subset({"kind": "ConfigMap"})
---
metadata:
  #@overlay/match missing_ok=True
  annotations:
    #@overlay/match missing_ok=True
    kapp.k14s.io/versioned: ""
```

The old versions stay in the cluster, so an older ReplicaSet still finds the configuration it was built with. Limit how many remain with the `kapp.k14s.io/num-versions` annotation.

### Order the Changes

Some objects must finish before others start, such as a database migration before the new release. Put the first object in a named group and give the second a rule that waits for the group:

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: migrate
  annotations:
    kapp.k14s.io/change-group: "example.com/migrate"
    kapp.k14s.io/update-strategy: fallback-on-replace
    kapp.k14s.io/deploy-logs: ""
spec:
  template:
    spec:
      restartPolicy: Never
      containers:
      - name: migrate
        image: nginx:1.29-alpine
        command: ["sh", "-c", "echo migrating; sleep 3; echo done"]
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: after-migrate
  annotations:
    kapp.k14s.io/change-rule: "upsert after upserting example.com/migrate"
data:
  ready: "true"
```

`upsert` means create or update. `fallback-on-replace` lets `kapp` delete and recreate the Job when a later release changes a field Kubernetes will not update in place. Replacing a stateful object this way can lose data, so set it object by object.

### Delete an Application

This command deletes every object the application owns, including any PersistentVolumeClaims that were part of your files. Read the list before you confirm:

```console
$ kapp delete -a web-app -n demo
```

### Safety Rails

`kapp` refuses two easy mistakes. It will not take over an object that another application owns, and it will not accept empty input, which would otherwise delete the whole application when a templating step upstream fails.

One case passes through: an existing object that no application owns is adopted and labeled. A later delete removes it. Look for an `update` on an object you thought was new.

Preflight checks run before any change. This one confirms that your account is allowed to make each of the planned changes:

```console
$ ytt -f config/ | kapp deploy -a web-app -n demo -f - --preflight=PermissionValidation -y
```

`CRDUpgradeSafety` is the other check available; it guards against unsafe changes to CustomResourceDefinitions.

## Move Bundles With `imgpkg`

A cluster with no internet cannot pull from public registries. Copying images one by one misses some and leaves your YAML pointing at the old addresses. A bundle solves both: it carries the configuration and the list of images, and copying the bundle copies them all.

### Lay Out a Bundle

A bundle is a directory with a `.imgpkg/images.yml` file at its root. Let `kbld` write that file from your rendered configuration:

```text
bundle/
  .imgpkg/
    images.yml
  config/
    app.yaml
    schema.yaml
```

From inside the bundle directory, record the images:

```console
$ ytt -f config/ | kbld -f - --imgpkg-lock-output .imgpkg/images.yml > ../rendered.yml
```

Push the directory to your registry:

```console
$ imgpkg push -b registry.example.test/demo/web-bundle:1.0.0 -f .
```

`imgpkg` reads your Docker credentials file. For a pipeline, set `IMGPKG_REGISTRY_HOSTNAME`, `IMGPKG_REGISTRY_USERNAME` and `IMGPKG_REGISTRY_PASSWORD`. For a registry with a private certificate authority (CA), add `--registry-ca-cert-path <ca-file>` to each command. Authenticated registries were not run for this manual.

List what the bundle references:

```console
$ imgpkg describe -b registry.example.test/demo/web-bundle:1.0.0
```

List the tags in the repository:

```console
$ imgpkg tag list -i registry.example.test/demo/web-bundle
```

### Cross an Airgap

On the connected side, write the bundle and every image it lists into one tar file. It includes all platforms of a multi-platform image, so it can be large: the single nginx image here produced about 200 MB.

```console
$ imgpkg copy -b registry.example.test/demo/web-bundle:1.0.0 --to-tar web-bundle.tar
```

Carry the file across. On the disconnected side, load it into the internal registry and record where it landed:

```console
$ imgpkg copy --tar web-bundle.tar --to-repo registry.example.test/airgap/web-bundle --lock-output bundle.lock.yml
```

Both forms of `copy` accept `--cosign-signatures` to carry image signatures along; that flag was not run for this manual.

### Pull and Render the Relocated Bundle

Pull the files out of the internal copy:

```console
$ imgpkg pull -b registry.example.test/airgap/web-bundle:1.0.0 -o pulled
```

The pulled `images.yml` now names the internal repository, at the same digests. Feed it to `kbld` and the rendered YAML points inside your network with no edits:

```console
$ ytt -f pulled/config | kbld -f - -f pulled/.imgpkg/images.yml
```

A bundle can list other bundles. Add `--recursive` to `pull` to fetch those too.

## Vendor Upstream Files With `vendir`

You often depend on files someone else publishes: a release manifest, a chart, a directory in another repository. Downloading them by hand leaves no record of what you have. `vendir` reads a `vendir.yml` that declares each source, copies the files into place and writes a lock file.

This example takes one directory from a Git tag and one file from a GitHub release. Sources can also be a registry image, a bundle, a Helm chart, an HTTP archive, another local directory or inline text.

```yaml
apiVersion: vendir.k14s.io/v1alpha1
kind: Config
minimumRequiredVersion: 0.47.0
directories:
- path: vendor
  contents:
  - path: ytt-examples
    git:
      url: https://github.com/carvel-dev/ytt
      ref: v0.56.0
      depth: 1
    includePaths:
    - examples/schema/**/*
    newRootPath: examples/schema
  - path: kapp-controller
    githubRelease:
      slug: carvel-dev/kapp-controller
      tag: v0.61.2
      disableAutoChecksumValidation: true
      assetNames: ["release.yml"]
      checksums:
        release.yml: d2cd38fb3395afc45c9f91444cfbe47eccfade471bddf1308d7949a9b2a9f56c
```

`vendir` can read checksums from a release's notes by itself. The example turns that off and states the expected checksum in the file, so a changed download fails review and fails the sync.

Fetch everything and write `vendir.lock.yml`:

```console
$ vendir sync
```

Commit `vendir.yml`, the lock file and the vendored files. Later, fetch exactly what the lock recorded, even if a branch or tag has moved:

```console
$ vendir sync --locked
```

`vendir` owns the directories it manages. A sync removes anything you added or edited there, so keep your changes outside them and apply them with `ytt` overlays.

On a shared public address, GitHub can rate limit release downloads. `vendir` reads a token from `VENDIR_GITHUB_API_TOKEN`.

## Reconcile in the Cluster With `kapp-controller`

Running `kapp` by hand or from a pipeline means the cluster drifts between runs. `kapp-controller` runs inside the cluster and repeats the work: it fetches the configuration, templates it, and deploys it with `kapp`, on a schedule. This is the GitOps pattern that [the Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/) also describe.

### Install the Controller

The release is one manifest. Deploy it with `kapp`, so that upgrades and removal are tracked like any other application:

```console
$ kapp deploy -a kc -f https://github.com/carvel-dev/kapp-controller/releases/download/v0.61.2/release.yml
```

Confirm that the controller Pod shows `2/2` ready:

```console
$ kubectl get pods -n kapp-controller
```

For a disconnected cluster, the release also publishes the controller as a bundle, pinned by digest. Copy it to a tar file:

```console
$ imgpkg copy -b ghcr.io/carvel-dev/kapp-controller-package-bundle@sha256:334d2738e03b7956ac1ee8ed890adb94cc09a04bcc14063fceb917092c2b89d1 --to-tar kc.tar
```

Load it into the internal registry:

```console
$ imgpkg copy --tar kc.tar --to-repo registry.example.test/mirror/kapp-controller --lock-output kc.lock.yml
```

Pull it, using the digest that the lock file records:

```console
$ imgpkg pull -b registry.example.test/mirror/kapp-controller@sha256:334d2738e03b7956ac1ee8ed890adb94cc09a04bcc14063fceb917092c2b89d1 -o kc-bundle
```

Render a manifest that pulls from your registry, then deploy `kc.yml` with `kapp` as above. The copy, pull and render steps were run; the rendered file was not deployed.

```console
$ ytt -f kc-bundle/config | kbld -f - -f kc-bundle/.imgpkg/images.yml > kc.yml
```

### Trust a Private Registry

The controller pulls with its own settings, not those of your machine. It reads a Secret named `kapp-controller-config` in its own namespace. The `caCerts` key adds your private CA:

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: kapp-controller-config
  namespace: kapp-controller
stringData:
  caCerts: |
    -----BEGIN CERTIFICATE-----
    <your-ca-certificate>
    -----END CERTIFICATE-----
```

Apply it:

```console
$ kubectl apply -f kc-config.yml
```

Restart the controller so it reads the new settings:

```console
$ kubectl rollout restart deployment/kapp-controller -n kapp-controller
```

The nodes need to trust the CA as well, because the kubelet pulls the application images. That is a container runtime setting, covered in [the containerd manual](/docs/containerd/). The same Secret has a `dangerousSkipTLSVerify` key, which skips certificate checks. It does not make the controller speak plain HTTP, and it has no place in production. [The TLS Certificates manual](/docs/tls_certificates/) covers running a private CA.

### Give the App Its Own Permissions

The controller does not deploy with its own account. Every `App` names a ServiceAccount in its namespace, and the deploy can do only what that account can do. The account needs rights on the objects it deploys, on ConfigMaps (where `kapp` keeps its record), and read access to the ReplicaSets and Pods it waits on. Save this as `rbac.yml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: apps
---
apiVersion: v1
kind: ServiceAccount
metadata:
  name: web-deployer
  namespace: apps
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: web-deployer
  namespace: apps
rules:
- apiGroups: [""]
  resources: ["configmaps", "services"]
  verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
- apiGroups: ["apps"]
  resources: ["deployments"]
  verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
- apiGroups: ["apps"]
  resources: ["replicasets"]
  verbs: ["get", "list", "watch"]
- apiGroups: [""]
  resources: ["pods"]
  verbs: ["get", "list", "watch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: web-deployer
  namespace: apps
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: web-deployer
subjects:
- kind: ServiceAccount
  name: web-deployer
  namespace: apps
```

Apply it:

```console
$ kubectl apply -f rbac.yml
```

### Declare an App

An `App` has three stages: `fetch` the files, `template` them and `deploy` them. This one fetches the relocated bundle, renders it with `ytt`, and lets `kbld` rewrite the images from the bundle's lock. A `fetch` stage can also use Git, an HTTP archive, a Helm chart, a plain image or inline files. Save this as `app.yml`:

```yaml
apiVersion: kappctrl.k14s.io/v1alpha1
kind: App
metadata:
  name: web
  namespace: apps
spec:
  serviceAccountName: web-deployer
  syncPeriod: 1m
  fetch:
  - imgpkgBundle:
      image: registry.example.test/airgap/web-bundle:1.0.0
  template:
  - ytt:
      paths:
      - config
  - kbld:
      paths:
      - "-"
      - .imgpkg/images.yml
  deploy:
  - kapp: {}
```

`"-"` stands for the output of the step before it. `syncPeriod` is how often the controller repeats the work; the default and the minimum are both 30 seconds. A registry that needs a login takes a `secretRef` under the fetch entry.

Apply it:

```console
$ kubectl apply -f app.yml
```

Watch for `Reconcile succeeded` in the description column:

```console
$ kubectl get app -n apps
```

Follow the fetch, template and deploy output of one app:

```console
$ kctrl app status -a web -n apps
```

Data values come from a Secret or ConfigMap in the same namespace, listed under the `ytt` step:

```yaml
  template:
  - ytt:
      paths:
      - config
      valuesFrom:
      - secretRef:
          name: web-values
```

Create that Secret from a values file:

```console
$ kubectl create secret generic web-values -n apps --from-file=values.yml=envs/prod.yaml
```

### Operate an App

Reconcile now instead of waiting for the next sync. Manual changes to the deployed objects are put back:

```console
$ kctrl app kick -a web -n apps
```

Pause reconciliation while you investigate. A kick unpauses the app, so do not kick one you mean to keep paused:

```console
$ kctrl app pause -a web -n apps
```

Deleting an app deletes what it deployed. It needs the ServiceAccount and its bindings to still exist:

```console
$ kctrl app delete -a web -n apps
```

To remove the `App` object and keep the workload, set `noopDelete: true` in its spec before you delete it.

### Publish Packages

An `App` suits your own software. To hand software to other teams or customers with versions and documented settings, use packaging:

- A **Package** is one version of one piece of software: a values schema plus the `App` template that installs it.
- A **PackageMetadata** holds what all versions share, such as the display name.
- A **PackageRepository** points the cluster at a bundle of many packages.
- A **PackageInstall** asks for a version of a package and supplies values.

A repository is a bundle with this layout. Two versions of one package look like this:

```text
repo/
  .imgpkg/
    images.yml
  packages/
    web.example.com/
      metadata.yml
      1.0.0.yml
      1.1.0.yml
```

The metadata file names the software:

```yaml
apiVersion: data.packaging.carvel.dev/v1alpha1
kind: PackageMetadata
metadata:
  name: web.example.com
spec:
  displayName: Web
  shortDescription: A small web server
```

Each version file pins its bundle by digest. The object name must be the package name, a period and the version:

```yaml
apiVersion: data.packaging.carvel.dev/v1alpha1
kind: Package
metadata:
  name: web.example.com.1.0.0
spec:
  refName: web.example.com
  version: 1.0.0
  valuesSchema:
    openAPIv3:
      type: object
      properties:
        replicas:
          type: integer
          default: 2
        greeting:
          type: string
          default: hello
  template:
    spec:
      fetch:
      - imgpkgBundle:
          image: registry.example.test/airgap/web-bundle@sha256:<bundle-digest>
      template:
      - ytt:
          paths:
          - config
      - kbld:
          paths:
          - "-"
          - .imgpkg/images.yml
      deploy:
      - kapp: {}
```

Record the bundles the repository refers to, so that one `imgpkg copy` moves the whole repository:

```console
$ kbld -f packages/ --imgpkg-lock-output .imgpkg/images.yml
```

Push the repository:

```console
$ imgpkg push -b registry.example.test/demo/pkg-repo:1.0.0 -f .
```

`kctrl package release` and `kctrl package repository release` can generate these files for you; they were not run for this manual.

### Install a Package

Packages live in a namespace. Put a repository in `kapp-controller-packaging-global` to offer its packages to every namespace:

```console
$ kctrl package repository add -r demo -n kapp-controller-packaging-global --url registry.example.test/demo/pkg-repo:1.0.0
```

Confirm that the repository reconciled:

```console
$ kctrl package repository list -n kapp-controller-packaging-global
```

List the packages a namespace can install:

```console
$ kctrl package available list -n apps
```

Read the settings a version accepts:

```console
$ kctrl package available get -p web.example.com/1.0.0 -n apps --values-schema
```

Put your settings in `pkg-values.yml`:

```yaml
replicas: 3
greeting: from a package
```

Without `--service-account-name`, `kctrl` creates a ServiceAccount and binds it to a ClusterRole that allows every verb on every resource. That makes the package a cluster administrator. Always name an account with only the rights the package needs:

```console
$ kctrl package install -i web -p web.example.com --version 1.0.0 -n apps --values-file pkg-values.yml --service-account-name web-deployer
```

List what is installed:

```console
$ kctrl package installed list -n apps
```

Move to a newer version. The controller applies the new version's configuration with the same values:

```console
$ kctrl package installed update -i web -n apps --version 1.1.0
```

In a `PackageInstall` written by hand, `versionSelection.constraints` can be a range. The controller then installs newer matching versions as soon as they appear, so pin an exact version where upgrades need a review.

Uninstall the package and what it deployed:

```console
$ kctrl package installed delete -i web -n apps
```

## Operate the Platform

The tools keep little state of their own, so operating them is mostly a matter of keeping your inputs safe and upgrading in order.

**Upgrades.** Replace a command-line binary with the verified new one. Upgrade the controller by deploying the newer `release.yml` to the same application name, `kc`. Read the release notes first, and try the upgrade on a test cluster.

**Removal order.** Delete every `PackageInstall` and `App` before you remove the controller. Their deletion is carried out by the controller, so objects left behind cannot finish deleting.

**Backup and restore.** Keep templates, values, `App` and package resources, and lock files in Git. Keep bundles in a registry that you back up, or keep the tar files. Secrets referenced by apps need their own protected backup. Restore by installing the controller, restoring the Secrets and service accounts, and applying the resources again. The `kapp` records are ConfigMaps in the cluster; a cluster backup such as the one in [the Velero manual](/docs/velero/) includes them.

**Secrets.** Do not put secret values in data values files in Git or in inline fields of a resource. Reference a Secret, or commit files encrypted with SOPS, which `kapp-controller` can decrypt during templating. SOPS was not run for this manual; [the Secrets manual](/docs/secrets/) compares the options.

**Access.** Anyone who can create an `App` in a namespace can use any ServiceAccount there that they can name. Grant that right as carefully as you grant the accounts. [The Kubernetes Security manual](/docs/kubernetes_security/) covers role design.

**Disconnected work.** `ytt` and `kapp` need no internet. `kbld` needs the registry unless every image resolves from a lock. `vendir` needs its sources, so sync before you disconnect and carry the vendored files.

## Failure Modes and Fixes

Start with the message. Each tool prints the failing step, and the in-cluster resources keep the detail in `.status.usefulErrorMessage`.

### `ytt` Reports a Comment It Cannot Parse

The message is `Expected ytt-formatted string`. A template contains a plain `#` comment. Change it to `#!`, or for files you do not control, add `--ignore-unknown-comments`.

### A Data Value Is Rejected

`Given data value is not declared in schema` means a misspelled key or a key missing from the schema. `One or more data values were invalid` means the wrong type, often a number passed with `-v`; use `--data-value-yaml`. Print the accepted keys:

```console
$ ytt -f config/ --data-values-schema-inspect
```

### An Overlay Matches Nothing

The message is `Expected number of matched nodes to be 1, but was 0`. The object was renamed, or its kind differs. Render without the overlay and compare the names:

```console
$ ytt -f config/
```

### `kapp` Reports a Disallowed Label

The message ends in `has a disallowed label 'kapp.k14s.io/is-app'`. The application name equals the name of a ConfigMap in your files. Delete the empty record that the failed run left, after confirming that it owns no objects:

```console
$ kapp delete -a <wrong-name> -n <namespace>
```

Then deploy under a different name, such as one ending in `-app`.

### `kapp` Reports Ownership Errors

`is already associated with a different app` means two applications claim one object. Usually the same file is deployed twice under two names. Find the owner:

```console
$ kapp ls -A
```

Remove the object from one set of files. Override ownership only when you are merging applications on purpose.

### `kapp` Refuses an Empty Set of Resources

The message starts `Trying to apply empty set of resources`. The command before the pipe failed or matched no files. Run it alone and read its error. Do not add the dangerous flag the message names unless you mean to delete the application.

### `kapp` Cannot Find a Kind

`Expected to find kind` means the cluster has no such API and your files contain no matching CustomResourceDefinition. Install the add-on that provides it, or deploy its CRD in the same application. Check what the cluster serves:

```console
$ kubectl api-resources
```

### A Deploy Times Out Waiting

`Timed out waiting after` follows a list of what was still pending, and the lines above it name the reason, such as `ImagePullBackOff` or a failing probe. The new objects stay in the cluster. Read the events:

```console
$ kubectl get events -n <namespace> --sort-by=.lastTimestamp
```

Fix the input and deploy again.

### A Field Is Immutable

Kubernetes refuses to change some fields, commonly in Jobs and selectors. For an object that is safe to recreate, add `kapp.k14s.io/update-strategy: fallback-on-replace`. For anything holding data, plan a migration instead.

### The Controller Cannot Reach the Registry

`server gave HTTP response to HTTPS client` means the registry serves plain HTTP; give it TLS. An `x509` certificate error means the controller does not trust the issuer; add `caCerts` and restart it. Read the full error:

```console
$ kubectl get app <name> -n <namespace> -o jsonpath='{.status.usefulErrorMessage}'
```

### An App Fails With Forbidden

The message names the ServiceAccount, the verb and the resource. Add that rule to its Role. Check one permission directly:

```console
$ kubectl auth can-i update configmaps --as=system:serviceaccount:<namespace>:<serviceaccount> -n <namespace>
```

### A Package Is Not Found

`Package <name> not found` usually means the repository was added to a different namespace from the install. Move the repository to `kapp-controller-packaging-global`, or install in the repository's namespace.

### An App Is Stuck Deleting

The description reads `Delete failed`, often because the ServiceAccount or its RoleBinding was removed first. Apply them again and the controller finishes the delete:

```console
$ kubectl apply -f rbac.yml
```

### `kctrl` Times Out Waiting for Caches

`Timed out waiting for caches to sync` can appear after the change has already reconciled. Check the real state before you retry:

```console
$ kubectl get app,packagerepository,packageinstall -A
```

## Choosing Carvel

Choose Carvel when you want separate tools that work on plain YAML, when you must carry software across an airgap with its images, or when you distribute versioned packages to clusters you do not run.

[Helm](/docs/helm/) is the better fit when the software you consume ships as charts and you want its release history and rollback command. `kapp-controller` can fetch and render a chart, so the two combine. For continuous delivery with a web interface and a large user base, look at [Argo CD](/docs/argocd/) or [Flux](/docs/flux/). Carvel's Sandbox status means a smaller community than those projects, so weigh who will support it in your organization.

## Quick Reference

| Task | Command or setting |
| --- | --- |
| Render with environment values | `ytt -f config/ --data-values-file <file>` |
| Show the accepted inputs | `ytt -f config/ --data-values-schema-inspect` |
| Pin images and write a lock | `kbld -f - --imgpkg-lock-output <file>` |
| Preview a deploy | `kapp deploy -a <app> -f - --diff-changes --diff-run` |
| Inspect an application | `kapp inspect -a <app> --tree` |
| Delete an application | `kapp delete -a <app>` |
| Move a bundle offline | `imgpkg copy --to-tar`, then `imgpkg copy --tar --to-repo` |
| Fetch locked third-party files | `vendir sync --locked` |
| Reconcile now | `kctrl app kick -a <app>` |
| Install a package safely | `kctrl package install` with `--service-account-name` |

| Annotation | Effect |
| --- | --- |
| `kapp.k14s.io/versioned` | New object per change, references rewritten |
| `kapp.k14s.io/num-versions` | How many old versions to keep |
| `kapp.k14s.io/change-group` | Names a group for ordering |
| `kapp.k14s.io/change-rule` | Orders this object against a group |
| `kapp.k14s.io/update-strategy` | `fallback-on-replace`, `always-replace` or `skip` |
| `kapp.k14s.io/deploy-logs` | Shows the Pod's logs during a deploy |

## Sources

- [Carvel project site](https://carvel.dev/): the tool list and each tool's documentation.
- [CNCF: Carvel](https://www.cncf.io/projects/carvel/): maturity level and acceptance date.
- [Carvel governance repository](https://github.com/carvel-dev/carvel): governed repositories, experimental tools, maintainers and security policy.
- [ytt documentation](https://carvel.dev/ytt/docs/latest/): data values, schema, overlays, libraries and file handling.
- [kbld documentation](https://carvel.dev/kbld/docs/latest/): resolution, locks, building and configuration.
- [kapp documentation](https://carvel.dev/kapp/docs/latest/): diff, apply, ordering, waiting, configuration and dangerous flags.
- [imgpkg documentation](https://carvel.dev/imgpkg/docs/latest/): bundles, the airgapped workflow and authentication.
- [vendir documentation](https://carvel.dev/vendir/docs/latest/): the configuration and lock file formats.
- [kapp-controller documentation](https://carvel.dev/kapp-controller/docs/latest/): the App spec, packaging, controller configuration, the security model and SOPS.
- [ytt releases](https://github.com/carvel-dev/ytt/releases), [kbld releases](https://github.com/carvel-dev/kbld/releases), [kapp releases](https://github.com/carvel-dev/kapp/releases), [kapp-controller releases](https://github.com/carvel-dev/kapp-controller/releases), [imgpkg releases](https://github.com/carvel-dev/imgpkg/releases) and [vendir releases](https://github.com/carvel-dev/vendir/releases): versions, dates, checksums and signature steps.
- [secretgen-controller](https://github.com/carvel-dev/secretgen-controller): its purpose and releases.
