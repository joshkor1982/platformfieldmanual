---
title: "Backstage Field Manual"
description: "Stand up Backstage's software catalog, scaffold a service with a template, render its docs, sign users in, and deploy, upgrade and back it up in production."
sidebar:
  label: "Backstage"
  order: 64
---

Download the [Backstage PDF](/field-manuals/backstage.pdf) for offline use, the [EPUB](/field-manuals/epub/backstage.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#backstage-field-manual).

## About This Manual

This manual covers Backstage from the terminal: the software catalog and its `catalog-info.yaml` files, Software Templates that scaffold a new service into the catalog, TechDocs for docs-as-code, the plugin system, signing users in and tying them to catalog ownership, and the operations that keep a running Backstage healthy (upgrading its packages, backing up its database, and the limits of running it disconnected). It does not teach writing a custom plugin or frontend extension from scratch, SAML or LDAP authentication, or Red Hat Developer Hub's packaging of Backstage, which adds its own dynamic plugin system on top of what this manual covers. Read [the Platform Engineering manual](/docs/platform_engineering/) first for what an internal developer platform is and why a team builds one; this manual assumes that case is already made. If your `catalog-info.yaml` files live in Git, as they do in every example here, [the Git manual](/docs/git/) covers Git itself. You need Node.js, a container runtime, and either `kubectl` or Docker Compose for the deployment steps.

This manual was written against **Backstage 1.57.0** (released 2026-11-17), the **`@backstage/create-app` 0.9.4** scaffolding tool, and the **`backstage/backstage`** community Helm chart **2.12.0**. Backstage is a Cloud Native Computing Foundation **Incubating** project; it entered the CNCF Sandbox in September 2020 and moved to Incubating on 2022-03-15. Checked against [cncf.io's project page](https://www.cncf.io/projects/backstage/) on 2026-12-12, Backstage has not graduated. Every command, config key, and version in this manual was checked against the official Backstage documentation and GitHub releases on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

A platform team that adopts Kubernetes, a service mesh, a CI system, and a dozen other tools gives its engineers a dozen places to look for one answer: who owns this service, what does it depend on, and where are its docs. Backstage is an open source framework, originally built at Spotify and now developed under the CNCF, for building one web frontend that answers those questions. [The Platform Engineering manual](/docs/platform_engineering/) calls this kind of single front door a golden path; Backstage is the most widely adopted tool for building one.

Everything in Backstage hangs off one idea: the **software catalog**, a database of every piece of software your organization runs, each entry called an **entity**. An entity is not the running service itself; it is a record that says the service exists, who owns it, what it depends on, and where to find its code and docs. A concrete example: a team ships a payments API. Without a catalog, a new engineer finds it by asking around. With Backstage, the engineer searches the catalog, finds the `payments-api` entity, sees its owning team, opens its API spec, reads its rendered documentation, and checks its production readiness, all from the same page.

Three other pieces build on the catalog, each covered in its own section below. **Software Templates** (the scaffolder) let a developer generate a new service from a form instead of copying an old repository by hand, and the new service lands in the catalog automatically. **TechDocs** renders Markdown documentation that lives next to a service's code as pages inside Backstage, so docs stay versioned with the code instead of drifting in a wiki. **Plugins** are how Backstage itself is built and extended: the catalog, TechDocs, and the scaffolder are each a plugin, and your organization adds more for CI status, cost reporting, or anything else a team wants on the page with its service.

Backstage is a framework, not an application you download and run. There is no single `backstage` binary or container image published by the project for you to deploy as is; the `@backstage/create-app` tool generates a working application into your own repository, and you build, configure, and deploy that generated application as your own code. [Deploy Backstage](#deploy-backstage) covers that sequence end to end.

## Deploy Backstage

Because Backstage is scaffolded rather than installed, "deploying Backstage" has two parts that most tools do not separate: generating your app, then deploying the image you build from it. Docker Compose and plain Kubernetes manifests both apply, since the generated app is an ordinary Node.js backend serving a bundled frontend behind one HTTP port. A Helm chart applies too, but only a community chart exists; [On Kubernetes With Helm](#on-kubernetes-with-helm) explains what it covers.

### Scaffold the App

Generate a new Backstage app with the official scaffolding tool, pinned to the release checked for this manual. Running it with `npx` downloads the tool for this one run without installing it globally:

```console
$ npx @backstage/create-app@0.9.4
```

Answer the one prompt, a name for the app directory, and the tool writes a full application: a `packages/app` frontend, a `packages/backend` backend, a `catalog-info.yaml` for the app itself, and an `app-config.yaml` with `better-sqlite3` as the default database, meant for a first run on your workstation, not for anything you keep. Confirm it runs before changing anything:

```console
$ yarn --cwd <app-name> dev
```

`yarn dev` starts the frontend and backend together on `localhost:3000`. Stop it before continuing; the rest of this section builds the app into a container instead.

### Build the Container Image

Compile the backend into a deployable bundle from the app's root directory. `yarn tsc` generates the TypeScript type declarations the build step needs, and `yarn build:backend` produces `packages/backend/dist/bundle.tar.gz` (the compiled backend) and `packages/backend/dist/skeleton.tar.gz` (the `package.json` files needed to reinstall its dependencies without the source):

```console
$ yarn install --immutable && yarn tsc && yarn build:backend
```

Backstage's own deployment documentation shows a multi-stage Dockerfile that builds the whole app inside Docker, so the image is reproducible from source rather than from whatever happens to be in your working tree. Save this as `Dockerfile` in the app's root, next to `package.json`:

```dockerfile
# Stage 1: a skeleton of dependency manifests only, so the expensive
# install step below is cached until a package.json actually changes.
FROM node:24.24.0-trixie-slim AS packages
WORKDIR /app
COPY backstage.json package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
COPY packages packages
RUN find packages -mindepth 2 -maxdepth 2 ! -name "package.json" -print | xargs rm -rf

# Stage 2: install every dependency and compile the backend.
FROM node:24.24.0-trixie-slim AS build
WORKDIR /app
RUN --mount=type=cache,target=/var/cache/apt \
    apt-get update && apt-get install -y --no-install-recommends python3 g++ build-essential
COPY --from=packages /app ./
COPY . .
RUN --mount=type=cache,target=/app/.yarn/cache yarn install --immutable
RUN yarn tsc
RUN yarn build:backend
RUN mkdir -p dist/skeleton dist/bundle \
    && tar xzf packages/backend/dist/skeleton.tar.gz -C dist/skeleton \
    && tar xzf packages/backend/dist/bundle.tar.gz -C dist/bundle

# Stage 3: a runtime image with only production dependencies and the
# compiled backend, running as the non-root `node` user.
FROM node:24.24.0-trixie-slim
WORKDIR /app
RUN --mount=type=cache,target=/var/cache/apt \
    apt-get update && apt-get install -y --no-install-recommends python3 g++ build-essential
COPY --from=build --chown=node:node /app/dist/skeleton/ ./
RUN --mount=type=cache,target=/app/.yarn/cache yarn workspaces focus --all --production
COPY --from=build --chown=node:node /app/dist/bundle/ ./
COPY --chown=node:node app-config.yaml app-config.production.yaml ./
USER node
ENV NODE_ENV=production
CMD ["node", "packages/backend", "--config", "app-config.yaml", "--config", "app-config.production.yaml"]
```

The base image, `node:24-trixie-slim`, matches what Backstage's own Dockerfile documentation uses today; `node:24.24.0-trixie-slim` pins it to one build. Python and a C++ toolchain are needed because `better-sqlite3`, a dependency of the generated app, compiles a native module even though production traffic uses Postgres. The build needs BuildKit for the `--mount=type=cache` syntax, which Docker enables by default since Docker Engine 23; confirm yours does with `docker buildx version`.

Build the image:

```console
$ docker build -t registry.example.test/platform/backstage:1.57.0 .
```

### On Kubernetes With Helm

Choose Helm if you already manage cluster add-ons with it and want its upgrade and rollback lifecycle for this one, too. No chart is official: the Backstage project does not publish or support one itself. The GitHub organization that runs the Backstage project also publishes [`backstage/backstage` on Artifact Hub](https://artifacthub.io/packages/helm/backstage/backstage), and Artifact Hub's verified-publisher check confirms the chart comes from that organization's own repository, but Artifact Hub does not mark it an official package, and the chart's own README warns that its default image is a vanilla build meant for demos, not production. Treat it the way you would treat any actively maintained community chart: read what it does before you rely on it.

Add the chart repository:

```console
$ helm repo add backstage https://backstage.github.io/charts
```

Update your local chart index:

```console
$ helm repo update backstage
```

Save `values.yaml`, pointing `backstage.image` at the image you built above instead of the chart's demo default, and turning on the chart's bundled PostgreSQL for a lab:

```yaml
backstage:
  image:
    registry: registry.example.test
    repository: platform/backstage
    tag: "1.57.0"
  appConfig:
    app:
      baseUrl: https://backstage.example.com
    backend:
      baseUrl: https://backstage.example.com
  resources:
    requests:
      cpu: 250m
      memory: 512Mi
    limits:
      memory: 1Gi

postgresql:
  enabled: true
  auth:
    username: backstage
```

The chart's bundled PostgreSQL is a Bitnami subchart. Since late 2025 most Bitnami images sit behind a paid Broadcom subscription, so this chart's default `postgresql.image` falls back to `bitnamilegacy/postgresql`, a frozen, unpatched image; use it for a lab only, and point `postgresql.enabled` at `false` with your own managed database for anything else. When enabled, the chart injects `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER` and `POSTGRES_PASSWORD` into the Backstage container automatically, matching the `${POSTGRES_HOST}`-style variables your `app-config.production.yaml` reads.

Install the chart, pinned to the version checked for this manual, into its own namespace:

```console
$ helm install backstage-lab backstage/backstage --version 2.12.0 --namespace backstage --create-namespace -f values.yaml
```

Confirm the pods come up:

```console
$ kubectl get pods -n backstage
```

Confirm the backend reports itself live, from inside the cluster:

```console
$ kubectl exec -n backstage deploy/backstage-lab -- wget -qO- http://127.0.0.1:7007/.backstage/health/v1/liveness
```

### On Kubernetes With Manifests

Choose plain manifests when you manage the rest of your cluster with `kubectl apply` or GitOps and do not want Helm as a dependency for one application. The database here is a single-replica PostgreSQL `StatefulSet` for a lab; a managed database service is the production-grade choice, since nothing here replicates it or fails it over.

Create the namespace:

```console
$ kubectl create namespace backstage
```

Create the database credentials Secret:

```console
$ kubectl create secret generic backstage-db-credentials -n backstage --from-literal=POSTGRES_USER=backstage --from-literal=POSTGRES_PASSWORD='<password>'
```

Save the rest as `manifests.yaml`. The ConfigMap holds the production config override that points the backend's database connection at environment variables the Deployment sets from the Secret:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: backstage-config
  namespace: backstage
data:
  app-config.production.yaml: |
    app:
      baseUrl: https://backstage.example.com
    backend:
      baseUrl: https://backstage.example.com
      database:
        client: pg
        connection:
          host: ${POSTGRES_HOST}
          port: ${POSTGRES_PORT}
          user: ${POSTGRES_USER}
          password: ${POSTGRES_PASSWORD}
---
apiVersion: v1
kind: Service
metadata:
  name: postgres
  namespace: backstage
spec:
  selector:
    app: postgres
  ports:
    - port: 5432
  clusterIP: None
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: backstage
spec:
  serviceName: postgres
  replicas: 1
  selector:
    matchLabels: { app: postgres }
  template:
    metadata:
      labels: { app: postgres }
    spec:
      containers:
        - name: postgres
          image: postgres:19.0
          ports: [{ containerPort: 5432 }]
          env:
            - { name: POSTGRES_DB, value: backstage }
            - name: POSTGRES_USER
              valueFrom: { secretKeyRef: { name: backstage-db-credentials, key: POSTGRES_USER } }
            - name: POSTGRES_PASSWORD
              valueFrom: { secretKeyRef: { name: backstage-db-credentials, key: POSTGRES_PASSWORD } }
          volumeMounts:
            - { name: postgres-data, mountPath: /var/lib/postgresql/data, subPath: postgres }
          readinessProbe:
            exec: { command: ["pg_isready", "-U", "backstage"] }
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits: { memory: 1Gi }
  volumeClaimTemplates:
    - metadata: { name: postgres-data }
      spec:
        accessModes: ["ReadWriteOnce"]
        resources: { requests: { storage: 10Gi } }
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: backstage
  namespace: backstage
spec:
  replicas: 1
  strategy: { type: Recreate }
  selector:
    matchLabels: { app: backstage }
  template:
    metadata:
      labels: { app: backstage }
    spec:
      containers:
        - name: backstage
          image: registry.example.test/platform/backstage:1.57.0
          args: ["node", "packages/backend", "--config", "app-config.yaml", "--config", "/app-config/app-config.production.yaml"]
          ports: [{ containerPort: 7007 }]
          env:
            - { name: POSTGRES_HOST, value: postgres.backstage.svc.cluster.local }
            - { name: POSTGRES_PORT, value: "5432" }
            - name: POSTGRES_USER
              valueFrom: { secretKeyRef: { name: backstage-db-credentials, key: POSTGRES_USER } }
            - name: POSTGRES_PASSWORD
              valueFrom: { secretKeyRef: { name: backstage-db-credentials, key: POSTGRES_PASSWORD } }
          volumeMounts: [{ name: config, mountPath: /app-config }]
          readinessProbe:
            httpGet: { path: /.backstage/health/v1/readiness, port: 7007 }
            initialDelaySeconds: 30
          livenessProbe:
            httpGet: { path: /.backstage/health/v1/liveness, port: 7007 }
            initialDelaySeconds: 60
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits: { memory: 1Gi }
          securityContext: { runAsNonRoot: true, allowPrivilegeEscalation: false }
      volumes:
        - { name: config, configMap: { name: backstage-config } }
---
apiVersion: v1
kind: Service
metadata:
  name: backstage
  namespace: backstage
spec:
  selector: { app: backstage }
  ports: [{ port: 80, targetPort: 7007 }]
```

The readiness and liveness paths are the backend's own built-in health endpoints; no extra plugin is needed to get them. `strategy: Recreate` avoids two Backstage pods running database migrations against the same Postgres at once during a rollout. Parse the file before applying it:

```console
$ python3 -c "import yaml,sys; list(yaml.safe_load_all(open(sys.argv[1])))" manifests.yaml
```

Apply it:

```console
$ kubectl apply -f manifests.yaml
```

### With Docker Compose

Docker Compose suits a lab or a demo that needs the same Postgres-backed app without a cluster. Save this as `compose.yaml`:

```yaml
services:
  postgres:
    image: postgres:19.0
    environment:
      POSTGRES_DB: backstage
      POSTGRES_USER: backstage
      POSTGRES_PASSWORD: "<password>"
    volumes:
      - backstage-db:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U backstage"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  backstage:
    image: registry.example.test/platform/backstage:1.57.0
    environment:
      POSTGRES_HOST: postgres
      POSTGRES_PORT: "5432"
      POSTGRES_USER: backstage
      POSTGRES_PASSWORD: "<password>"
    ports:
      - "127.0.0.1:7007:7007"
    depends_on:
      postgres:
        condition: service_healthy
    healthcheck:
      test: ["CMD-SHELL", "node -e \"require('http').get('http://127.0.0.1:7007/.backstage/health/v1/liveness', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))\""]
      interval: 15s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  backstage-db:
```

The healthcheck calls `node` directly rather than `curl`, because the `node:24-trixie-slim` base image this manual builds from carries neither `curl` nor `wget`. Bring the stack up:

```console
$ docker compose up -d
```

Confirm both containers are healthy:

```console
$ docker compose ps
```

Confirm the backend answers, from the host:

```console
$ curl -sf http://127.0.0.1:7007/.backstage/health/v1/readiness
```

These three paths are a starting point. Before production, move secrets out of environment files and into a real store (see [the Secrets manual](/docs/secrets/)), terminate TLS at a hostname you control (see [the TLS Certificates manual](/docs/tls_certificates/)), and replace a single Postgres container or pod with a managed or replicated database, since nothing above gives you a second copy of your catalog if that one disk fails.

## The Software Catalog and `catalog-info.yaml`

With something running, the next question is what goes into it. Every catalog entity is defined by a YAML file, almost always named `catalog-info.yaml`, that lives in the same Git repository as the thing it describes, usually at the repository root. A minimal one for a service looks like this:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: payments-api
  description: Accepts and settles customer payments.
  annotations:
    github.com/project-slug: example-org/payments-api
    backstage.io/techdocs-ref: dir:.
spec:
  type: service
  lifecycle: production
  owner: group:default/payments-team
  system: billing
```

`kind` names what the entity represents. Backstage ships nine built-in kinds: **Component** (a piece of software: a service, a library, a website), **API** (a boundary between two components, described in OpenAPI, AsyncAPI, GraphQL, or another schema format), **Resource** (infrastructure a component needs, such as a database or a queue), **System** (a group of components and APIs that work together, such as `billing` above), **Domain** (a grouping of systems, for organizing a large catalog), **Group** and **User** (who owns things and who signs in), **Location** (a pointer at other catalog files, used to register them), and **Template** (a Software Template; see the next section). `owner` names the Group or User responsible, written in lowercase as `<kind>:<namespace>/<name>`; almost everything else in the catalog, including who may edit an entity in the UI, follows from that one field.

An entity has to get from a file in Git into the catalog's database somehow, and Backstage supports two ways. A **Location** entity, or a `catalog.locations` entry in `app-config.yaml`, points at one file or URL directly; that works but means registering every new repository by hand. **Discovery providers** crawl a whole GitHub organization, GitLab group, or similar source and register every `catalog-info.yaml` they find on a schedule, which is why the Backstage documentation calls discovery "the preferred method for ingesting entities into the catalog." Installing the GitHub provider and pointing it at an organization looks like this in `app-config.yaml`:

```yaml
catalog:
  providers:
    github:
      myOrg:
        organization: "example-org"
        catalogPath: "/catalog-info.yaml"
        schedule:
          frequency: { minutes: 30 }
          timeout: { minutes: 3 }
```

GitLab has an equivalent discovery provider and OAuth integration; [the GitLab manual](/docs/gitlab/) covers GitLab itself, and this manual's auth section below covers wiring either source to sign-in.

## Software Templates: The Scaffolder

A catalog full of hand-written `catalog-info.yaml` files only works if people keep writing them correctly, so Backstage lets a platform team encode "how we start a new service" as a form instead of a wiki page. A **Software Template** is itself a catalog entity, `kind: Template`, that a developer runs from the **Create** page in the Backstage UI. Filling in the form's fields runs a server-side pipeline of **steps**, usually: fetch a skeleton of files, substitute the form's answers into them, push the result to a new repository, and register that repository's `catalog-info.yaml` in the catalog, so the new service shows up owned and documented from its first commit.

A template file, `template.yaml`, has the same `apiVersion`/`kind`/`metadata` shape as any entity, plus a `scaffolder.backstage.io/v1beta3` apiVersion and a `spec` with `parameters` (the form) and `steps` (the pipeline):

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: new-service
  title: New Service
  description: Scaffold a Node.js service with a catalog entry.
spec:
  owner: group:default/platform-team
  type: service
  parameters:
    - title: Fill in the basics
      required: [name, repoUrl]
      properties:
        name:
          title: Name
          type: string
        repoUrl:
          title: Repository Location
          type: string
          ui:field: RepoUrlPicker
  steps:
    - id: fetch
      name: Fetch Skeleton
      action: fetch:template
      input:
        url: ./skeleton
        values:
          name: "${{ parameters.name }}"
    - id: publish
      name: Publish
      action: publish:github
      input:
        repoUrl: "${{ parameters.repoUrl }}"
    - id: register
      name: Register
      action: catalog:register
      input:
        repoContentsUrl: "${{ steps.publish.output.repoContentsUrl }}"
        catalogInfoPath: /catalog-info.yaml
```

Register the template the same way you register any entity, through a Location or a discovery provider. After you edit a template, Backstage keeps serving the version it already cached; refresh its Location from the catalog's Locations view, or wait for the next discovery run, before you assume a change is live.

## TechDocs: Docs Rendered From the Catalog

A catalog entry that answers "who owns this and what does it depend on" still leaves "how do I actually use it" to a separate wiki unless you also solve docs. TechDocs answers that by rendering ordinary Markdown into pages inside Backstage, built and wired in automatically by `create-app`, so a fresh app has it without installing anything extra.

TechDocs follows the same docs-as-code rule as any other documentation that lives with its code: the source files sit in the same repository as the `catalog-info.yaml` they document, in a `docs/` directory with an `index.md`, alongside an `mkdocs.yml` that configures the Python static-site generator MkDocs:

```text
payments-api/
  catalog-info.yaml
  mkdocs.yml
  docs/
    index.md
```

The `backstage.io/techdocs-ref` annotation on the entity, already shown in the `catalog-info.yaml` example above, tells TechDocs where to fetch that source from: `dir:.` means the same repository and path as the entity file itself, and `url:<repository-url>` points at a different one when docs and code are split apart. A minimal local setup needs three keys in `app-config.yaml`:

```yaml
techdocs:
  builder: "local"
  generator:
    runIn: "docker"
  publisher:
    type: "local"
```

With `runIn: docker`, the backend pulls a `techdocs-container` image and runs MkDocs inside it on demand; that is the easiest way to get started and the wrong one for production, where the Backstage documentation recommends building docs in CI and publishing the result to object storage instead of generating them inside the running backend. [Operate Backstage](#operate-backstage) below covers the alternative, `runIn: local`, for sites that cannot reach that image at all.

## Plugins: Extending Backstage

Everything above, the catalog, the scaffolder, TechDocs, is itself a Backstage plugin; "plugins" is not an add-on system bolted onto a fixed core, it is how Backstage is built. This manual documents the plugin architecture current apps ship with today: the **new backend system**, stable and the default since well before this manual's version, where a backend is a list of plugin packages passed to `createBackend()`; and the **new frontend system**, which became the default for apps `create-app` generates in Backstage 1.49 and reached a stable 1.0 of its own public APIs in 1.57.0, the release this manual is written against. Apps built on older releases, or generated with the `--legacy` flag, use the older frontend plugin APIs (`createPlugin`, `createRoutableExtension`); those still run, but the migration guide, not this manual, is the place to move off them.

In the new backend system, adding a plugin is one line in `packages/backend/src/index.ts`, naming the package to import:

```ts
backend.add(import('@backstage/plugin-kubernetes-backend'));
```

Two plugins are worth knowing by name because most catalogs end up using one or both. The **Kubernetes plugin** (`@backstage/plugin-kubernetes` and its backend counterpart) adds a tab to a Component's page showing the pods, deployments, and their health for that service, matched to the cluster by a `backstage.io/kubernetes-id` annotation on the entity. The **GitHub Actions plugin**, maintained in the community `@backstage-community` namespace after moving out of the core project, shows a repository's workflow runs on its Component page, matched by the same `github.com/project-slug` annotation the catalog's own GitHub discovery uses. Both follow the same pattern every plugin uses: read one annotation off the entity, and use it to look up something in an external system.

## Sign In and Tie Users to Ownership

A catalog of ownership only means something once Backstage knows who is looking at it, which is what sign-in and the catalog's own **User** and **Group** entities are for. GitHub is one of several supported OAuth providers; GitLab is another, and [the GitLab manual](/docs/gitlab/) covers GitLab's own OAuth application settings if you use it instead.

Create an OAuth App under your GitHub organization's developer settings, with its authorization callback URL pointed at the backend's auth handler, not the frontend:

```text
http://localhost:7007/api/auth/github/handler/frame
```

Install the provider module into the backend from the app's root directory:

```console
$ yarn --cwd packages/backend add @backstage/plugin-auth-backend-module-github-provider
```

Register it alongside the auth backend in `packages/backend/src/index.ts`:

```ts
backend.add(import('@backstage/plugin-auth-backend-module-github-provider'));
```

Add the provider block to `app-config.yaml`, with the client ID and secret from the OAuth App kept out of the file itself (see [the Secrets manual](/docs/secrets/)):

```yaml
auth:
  environment: development
  providers:
    github:
      development:
        clientId: ${AUTH_GITHUB_CLIENT_ID}
        clientSecret: ${AUTH_GITHUB_CLIENT_SECRET}
        signIn:
          resolvers:
            - resolver: userIdMatchingUserEntityAnnotation
```

The `resolver` is the piece that answers "which catalog User is this". `userIdMatchingUserEntityAnnotation` matches the signed-in GitHub account's numeric user ID against a `github.com/user-id` annotation on a `kind: User` entity; Backstage recommends it over matching on the GitHub username, which can change. Once a session resolves to a User entity, that User's `memberOf` relationships to Group entities are what the catalog means by "ownership": a Component owned by `group:default/payments-team` is editable, in the UI, by anyone whose User entity is a member of that group. Set `signIn.resolvers` to try more than one resolver in order if your organization has accounts that predate a consistent annotation; a resolver is skipped, not treated as a failure, when it finds no match.

## Operate Backstage

Running Backstage past the first demo means three ongoing jobs: keeping its packages current, keeping its database recoverable, and knowing what breaks when the site it runs on loses its uplink.

### Upgrade the App's Packages

Backstage has no single version you download; your app is a set of `@backstage/*` npm packages pinned in its `package.json`, and "upgrading Backstage" means bumping all of them together. The Backstage CLI's `versions:bump` command does that, from the app's root:

```console
$ yarn backstage-cli versions:bump
```

By default it tracks the monthly main release line; `--release next` tracks the weekly pre-release line instead, which is for testing upcoming changes, not for anything you run. Bumping dependencies is only half the job: `create-app` also generates files you own and edit, so after bumping, read the `@backstage/create-app` package's changelog for the versions you crossed, or run the changes through the [Backstage Upgrade Helper](https://backstage.github.io/upgrade-helper/), which diffs the generated template between two versions and shows what changed in files like `packages/backend/src/index.ts`. A major architecture shift, such as the move from the legacy frontend system to the new one, needs its own migration guide, not a package bump; read the release notes for every release line you cross, the same discipline [the GitLab manual](/docs/gitlab/#upgrade-along-the-supported-path) describes for GitLab's own required upgrade stops.

### Back Up the Catalog's Database

Backstage keeps a separate logical PostgreSQL database per plugin, named `<prefix><plugin-id>` with a default prefix of `backstage_plugin_`, so the catalog's own data lives in a database literally named `backstage_plugin_catalog`, not in one database called `backstage`. A backup of "Backstage" that covers only a database by that name misses everything, including the catalog.

Backstage's own documentation does not give a catalog-specific backup or restore procedure; back up the Postgres instance using Postgres's own tools, the same way you would for any other application's database. [The Databases manual](/docs/databases/) covers running PostgreSQL as an operator, and [the Backup and Recovery manual](/docs/backup_recovery/) covers taking a consistent backup with `pgBackRest` or `pg_dump`, restoring it into an isolated instance, and measuring the result, rather than trusting a backup that merely completed. For a catalog populated mostly by discovery providers reading Git, the Postgres data is a rebuildable cache of what is already in your repositories; for one with manually curated entities, Locations, or scaffolder run history, it is not, so test a real restore before you decide which case you are in.

### Running Disconnected

Backstage's own documentation mostly does not cover running an instance with no network access, so say that plainly rather than inventing a procedure it does not describe. Two real blockers show up if you try: building the app needs an npm or Yarn registry, so an air-gapped build needs an offline mirror such as Verdaccio, the same pattern [the Zarf manual](/docs/zarf/) uses for packaging other Kubernetes software across an air gap; and TechDocs' default `generator.runIn: docker` setting pulls a `techdocs-container` image at render time, which fails with no registry to pull it from. Installing `mkdocs-techdocs-core` from pip directly into your own backend image and setting `generator.runIn: local` avoids that pull, at the cost of keeping Python and MkDocs patched inside an image you otherwise run as Node.js; pair it with `publisher.type: local` and a persistent volume, since the local publisher's generated pages otherwise live only in the pod's ephemeral filesystem.

## When It Breaks

### A New `catalog-info.yaml` Never Shows Up

Symptom: you pushed a `catalog-info.yaml` and the entity never appears in the catalog. Likely causes, in order: the discovery provider has not run its schedule yet, the file does not match the configured `catalogPath`, or the repository's branch or topic is excluded by a `filters` block. Check the provider's own processing errors, which the catalog records per entity:

```console
$ curl -s http://127.0.0.1:7007/api/catalog/entities/by-name/component/default/<name> | jq .status
```

Confirm the discovery schedule and path in `app-config.yaml` match the file's real location, or register it directly as a Location to confirm the file itself is valid before blaming discovery.

### TechDocs Shows "Documentation Not Found"

Symptom: a Component's Docs tab reports no documentation, even though `docs/index.md` exists in the repository. Likely causes, in order: the entity is missing the `backstage.io/techdocs-ref` annotation, the generator could not reach the source repository to fetch the files, or the build succeeded but the publisher wrote the output somewhere the frontend is not reading from. Check the backend log from the generation attempt, which names the preparer, generator, and publisher steps it ran, and confirm `techdocs.publisher.type` in `app-config.yaml` matches where you are actually looking for the output.

### Sign-In Succeeds but the User Owns Nothing

Symptom: a developer signs in through GitHub, but the UI shows them as owning no services they expect to see. Cause: the configured `signIn.resolvers` found no matching catalog User entity, so Backstage created or logged in a session with no ownership relationships attached. Check whether a `kind: User` entity exists for that person with the annotation the resolver expects, for example `github.com/user-id`, and confirm the User's `memberOf` field names the Group that owns the services in question.

### A Scaffolder Run Fails Partway Through

Symptom: a template run shows a failed step after already creating a repository or opening a pull request. Cause: steps run in order and do not roll back earlier ones automatically, so a later step's failure, commonly `publish:github` hitting a permissions error or `catalog:register` pointing at the wrong path, leaves the earlier side effect in place. Read the failed step's log in the scaffolder task view, fix the input it names, and manually clean up or reuse what the earlier steps already created rather than rerunning the whole template blind.

### The Backend Will Not Start After an Upgrade

Symptom: `yarn start` or the container fails immediately after a `versions:bump`, often with a module resolution or a config schema error. Cause: a package was bumped without its matching change in generated code, because `versions:bump` only updates dependency versions, not the files `create-app` generated into your repository. Check the error against the current release's changelog and the Upgrade Helper diff for the versions you crossed; a config key this manual or an older version of your `app-config.yaml` names may have been renamed or removed.

### Pods Stay Pending or CrashLoop on Kubernetes

Symptom: the Backstage Deployment never reaches Ready. Likely causes, in order: the backend cannot reach Postgres (check the Service name and port the Deployment's `POSTGRES_HOST` points at), the readiness probe path is wrong for the image's actual backend version, or the pod has no permission to create the per-plugin databases on first start. Read the pod's log directly:

```console
$ kubectl logs -n backstage deploy/backstage
```

Confirm Postgres accepts the exact credentials in the Secret, and that the database user has permission to create new databases, which the default per-plugin database mode requires.

## Quick Reference

| Task | Command |
| --- | --- |
| Scaffold a new app | `npx @backstage/create-app@0.9.4` |
| Run the app locally | `yarn --cwd <app-name> dev` |
| Compile the backend bundle | `yarn install --immutable && yarn tsc && yarn build:backend` |
| Build the container image | `docker build -t <image> .` |
| Add the community Helm chart repo | `helm repo add backstage https://backstage.github.io/charts` |
| Install with Helm | `helm install <release> backstage/backstage --version 2.12.0 -n <namespace> --create-namespace -f values.yaml` |
| Bring up the Compose lab | `docker compose up -d` |
| Readiness endpoint | `GET /.backstage/health/v1/readiness` on port 7007 |
| Liveness endpoint | `GET /.backstage/health/v1/liveness` on port 7007 |
| Bump all `@backstage/*` packages | `yarn backstage-cli versions:bump` |
| Add an auth provider module | `yarn --cwd packages/backend add @backstage/plugin-auth-backend-module-<provider>-provider` |

| Fact | Value |
| --- | --- |
| Default backend port | 7007 |
| Default database-per-plugin prefix | `backstage_plugin_` |
| Catalog's own database name | `backstage_plugin_catalog` |
| `catalog-info.yaml` apiVersion | `backstage.io/v1alpha1` |
| Template apiVersion | `scaffolder.backstage.io/v1beta3` |
| Built-in entity kinds | Component, API, Resource, System, Domain, Group, User, Location, Template |
| TechDocs source location annotation | `backstage.io/techdocs-ref: dir:.` |
| GitHub sign-in annotation | `github.com/user-id` |
| CNCF maturity level | Incubating (checked 2026-12-12) |

## Sources

- [Backstage CNCF project page](https://www.cncf.io/projects/backstage/): the CNCF maturity level and the dates it entered Sandbox and moved to Incubating.
- [Backstage v1.57.0 release notes](https://backstage.io/docs/releases/v1.57.0): the release this manual is written against, and the new frontend system reaching 1.0.
- [Getting started](https://backstage.io/docs/getting-started/): Node.js prerequisites and the `@backstage/create-app` scaffolding command.
- [Deploying with Docker](https://backstage.io/docs/deployment/docker): the multi-stage Dockerfile shape, the backend build commands, and the image build command.
- [Deploying with Kubernetes](https://backstage.io/docs/deployment/k8s): the manifest shapes this manual's Kubernetes example follows.
- [`backstage/backstage` chart on Artifact Hub](https://artifacthub.io/packages/helm/backstage/backstage): the community Helm chart, its version, and its bundled PostgreSQL subchart.
- [Descriptor format of catalog entities](https://backstage.io/docs/features/software-catalog/descriptor-format): every built-in entity kind and the `catalog-info.yaml` shape.
- [GitHub Discovery](https://backstage.io/docs/integrations/github/discovery): the discovery provider's configuration and why it is preferred over manual Locations.
- [Writing Software Templates](https://backstage.io/docs/features/software-templates/writing-templates): the `template.yaml` shape, its apiVersion, and the scaffolder's built-in actions.
- [TechDocs: creating and publishing documentation](https://backstage.io/docs/features/techdocs/creating-and-publishing): the `docs/` folder convention and the `backstage.io/techdocs-ref` annotation.
- [TechDocs getting started](https://backstage.io/docs/features/techdocs/getting-started): the `generator.runIn` and `publisher.type` configuration keys, including running the generator without Docker.
- [GitHub authentication provider](https://backstage.io/docs/auth/github/provider): the OAuth App setup, the `app-config.yaml` provider block, and the sign-in resolvers.
- [Keeping Backstage updated](https://backstage.io/docs/getting-started/keeping-backstage-updated): `versions:bump`, release lines, and the Upgrade Helper.
- [Configuring plugin databases](https://backstage.io/docs/tutorials/configuring-plugin-databases): the per-plugin database naming and prefix this manual's backup section depends on.
