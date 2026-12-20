---
title: "Backstage Field Manual"
description: "Stand up Backstage's software catalog, scaffold a service with a template, render its docs, sign users in, and deploy, upgrade and back it up in production."
sidebar:
  label: "Backstage"
  order: 81
---

Download the [Backstage PDF](/field-manuals/backstage.pdf) for offline use, the [EPUB](/field-manuals/epub/backstage.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#backstage-field-manual).

## About This Manual

This manual covers Backstage from the terminal: the software catalog and its `catalog-info.yaml` files, Software Templates that create a new service and add it to the catalog, TechDocs for documentation kept next to the code, plugins, sign-in tied to catalog ownership, and the operations that keep a running Backstage healthy (upgrades, database backups, and running disconnected). It does not teach writing a custom plugin, SAML or LDAP sign-in, or Red Hat Developer Hub, which packages Backstage with its own dynamic plugin system. Read [the Platform Engineering manual](/docs/platform_engineering/) first for what an internal developer platform is and why a team builds one. You need Node.js, Yarn, Docker, and either `kubectl` or Docker Compose; [the Git manual](/docs/git/) covers the Git repositories that hold every `catalog-info.yaml` here. To stand up a first instance, go to [Deploy Backstage](#deploy-backstage). To fix a running one, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

The commands, configuration keys and versions in this manual were checked against the official Backstage documentation and GitHub releases on 2026-12-12. It was written against **Backstage 1.57.0** (released 2026-11-17), the **`@backstage/create-app` 0.9.4** scaffolding tool, and the community **`backstage/backstage`** Helm chart **2.12.0**. Backstage is a Cloud Native Computing Foundation (CNCF) **Incubating** project: it entered the CNCF Sandbox in September 2020, moved to Incubating on 2022-03-15, and had not graduated when [cncf.io's project page](https://www.cncf.io/projects/backstage/) was checked on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders such as `<app-name>`.

## Purpose and Scope

A platform team that runs Kubernetes, a CI system, a service mesh and a dozen other tools gives its engineers a dozen places to look for three answers: who owns this service, what does it depend on, and where are its docs. Backstage is an open source framework for building one internal web portal that answers those questions. Spotify built it and gave it to the CNCF, where it is developed today.

Every part of Backstage builds on the **software catalog**: a database of the software your organization runs. Each record in the catalog is an **entity**. An entity is not the running service itself. It is a record that says the service exists, who owns it, what it depends on, and where its code and docs live. For example, a team ships a payments API. Without a catalog, a new engineer finds it by asking around. With Backstage, the engineer searches the catalog, opens the `payments-api` entity, and sees its owning team, its API definition and its documentation on one page.

Three other features build on the catalog, and each has its own section below:

- **Software Templates** (also called the scaffolder) let a developer create a new service by filling in a form instead of copying an old repository. The new service is added to the catalog automatically. [The Platform Engineering manual](/docs/platform_engineering/#golden-paths-not-mandates) calls the supported route for a common job a golden path; a template is a common way to publish one.
- **TechDocs** turns Markdown files stored in a service's repository into pages inside Backstage, so docs change with the code instead of going stale in a separate wiki.
- **Plugins** are how Backstage is built and extended. The catalog, TechDocs and the scaffolder are plugins, and you add more to show CI status, Kubernetes workloads, or anything else a team wants next to its service.

Backstage is a framework, not an application you download and run. The project publishes no ready-to-use container image for production. Instead, the `@backstage/create-app` tool generates an application into your own repository, and you build, configure and deploy it as your own code. The generated app has two parts: a **frontend**, a React web application that runs in the browser, and a **backend**, a Node.js server that listens on port 7007, stores the catalog in a database, and serves the frontend in production. The figure shows how these parts connect once the app runs.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/backstage-light.svg" alt="Backstage in three lanes: you, the Backstage app, and the Git host. Your browser runs the React frontend, which it loads from the Backstage backend on port 7007, and calls the backend's API over HTTPS. The backend stores the catalog of entities in PostgreSQL on port 5432. The backend also dials the Git host: a discovery provider scans the repositories on a schedule and reads each catalog-info.yaml file into the catalog, and a Software Template pushes a new repository and then registers its catalog-info.yaml the same way. The Git files are the source of truth; the catalog is a copy the backend refreshes." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/backstage-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Every arrow starts at the backend except your browser's: Backstage pulls catalog-info.yaml files from Git into its PostgreSQL catalog, so the repositories stay the source of truth and the catalog is a copy it refreshes.</figcaption>
</figure>

## Deploy Backstage

Because Backstage is generated rather than installed, deployment has two stages: generate and build your app, then run the container image you built. Every deployment path below runs that same image. Pick one path after you build it:

- [On Kubernetes With Helm](#on-kubernetes-with-helm) if you manage cluster add-ons with Helm.
- [On Kubernetes With Manifests](#on-kubernetes-with-manifests) if you use `kubectl apply` or GitOps.
- [With Docker Compose](#with-docker-compose) for a lab or demo without a cluster.

### Scaffold the App

Backstage needs Node.js and Yarn on your workstation. The Getting Started guide recommends Node.js 24 or 26 and enables Yarn through Corepack, a launcher that runs the Yarn version a project asks for. Node.js 24 bundles Corepack; Node.js 25 and later do not. On Node.js 26, install Corepack first:

```console
$ npm install --global corepack
```

Enable Corepack:

```console
$ corepack enable
```

Generate a new Backstage app, pinned to the release checked for this manual. `npx` downloads the tool for this one run without installing it globally:

```console
$ npx @backstage/create-app@0.9.4
```

The tool asks one question, the name of the app directory, and writes a full application: a `packages/app` frontend, a `packages/backend` backend, a `catalog-info.yaml` for the app itself, and an `app-config.yaml`. The default database is an in-memory SQLite database (through the `better-sqlite3` package), so everything in it is lost when the backend stops. It is for a first run on your workstation only.

Start the frontend and backend together to confirm the app runs before you change anything:

```console
$ yarn --cwd <app-name> start
```

Open `http://localhost:3000` in a browser to see the frontend; the backend listens on port 7007. Stop it with Ctrl+C before you continue. The rest of this section builds the app into a container image.

### Build the Container Image

Backstage's deployment documentation describes two ways to build an image: a host build, where you compile on your workstation and copy the result into the image, and a multi-stage build, where Docker does all the work from source. The host build is faster. This manual uses the multi-stage build, because the build machine then needs only Docker, not Node.js and Yarn, and the image never picks up compiled files left over on your workstation.

The same documentation lists two things to set up before an image is useful to anyone else:

- **A real sign-in provider.** A new app signs you in with the guest provider, which Backstage disables outside development. The image runs with `NODE_ENV=production`, so on a deployed instance the site loads but guest sign-in fails. Before you build the image below, complete the provider, frontend sign-in page and User and Group catalog setup in [Sign In and Tie Users to Ownership](#sign-in-and-tie-users-to-ownership), then return here. Those steps add backend packages and edit frontend source, so an image built before them does not contain them; if you already built one, rebuild, push and redeploy it. Pass the provider's runtime variables through the deployment you choose.
- **A PostgreSQL database.** Each deployment path below provides one.

If Node.js and Yarn are on your workstation, you can first confirm that the app compiles there, so a type error shows up in seconds instead of halfway through a Docker build. This check is optional, because the Docker build runs the same steps. Run these three commands from the app's root directory. Install the dependencies exactly as `yarn.lock` records them:

```console
$ yarn install --immutable
```

Check the TypeScript code and generate the type declarations the build needs:

```console
$ yarn tsc
```

Build the backend. This writes `packages/backend/dist/bundle.tar.gz` (the compiled backend) and `packages/backend/dist/skeleton.tar.gz` (only the `package.json` files, used to install dependencies in the image):

```console
$ yarn build:backend
```

The multi-stage build needs a different `.dockerignore` file from the one `create-app` generates. The generated file excludes `packages/*/src`, which is right for a host build, but the multi-stage build compiles that source inside Docker and fails without it. Replace the contents of `.dockerignore` in the app's root with this list, which excludes only build output and installed dependencies:

```text
dist-types
node_modules
packages/*/dist
packages/*/node_modules
plugins/*/dist
plugins/*/node_modules
*.local.yaml
```

Save this as `Dockerfile` in the app's root, next to `package.json`. It repeats the same three steps inside Docker. If your app has a `plugins/` directory with internal plugins, add `COPY plugins plugins` after `COPY packages packages` in stage 1:

```dockerfile
# Stage 1: a skeleton of dependency manifests only, so the install step
# below is cached until a package.json file changes.
FROM node:24.24.0-trixie-slim AS packages
WORKDIR /app
COPY backstage.json package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
COPY packages packages
RUN find packages -mindepth 2 -maxdepth 2 ! -name "package.json" -print | xargs rm -rf

# Stage 2: install every dependency, then copy the source and compile
# the backend.
FROM node:24.24.0-trixie-slim AS build
WORKDIR /app
RUN --mount=type=cache,target=/var/cache/apt \
    apt-get update && apt-get install -y --no-install-recommends python3 g++ build-essential
COPY --from=packages /app ./
RUN --mount=type=cache,target=/app/.yarn/cache yarn install --immutable
COPY . .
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
COPY --from=build --chown=node:node /app/.yarn ./.yarn
COPY --from=build --chown=node:node /app/.yarnrc.yml /app/backstage.json /app/yarn.lock /app/package.json ./
COPY --from=build --chown=node:node /app/dist/skeleton/ ./
RUN --mount=type=cache,target=/app/.yarn/cache yarn workspaces focus --all --production
COPY --from=build --chown=node:node /app/dist/bundle/ ./
COPY --chown=node:node app-config.yaml app-config.production.yaml ./
COPY --chown=node:node examples ./examples
USER node
ENV NODE_ENV=production
CMD ["node", "packages/backend", "--config", "app-config.yaml", "--config", "app-config.production.yaml"]
```

A few lines need explanation:

- The base image, `node:24-trixie-slim`, is the one Backstage's Docker documentation uses; `node:24.24.0-trixie-slim` pins it to one Node.js release.
- Stage 2 runs `yarn install` before `COPY . .`, so Docker reuses the cached install layer when only source files change.
- Stage 3 copies the root `package.json`, `yarn.lock` and Yarn settings next to the skeleton. The skeleton holds only each package's `package.json`, and `yarn workspaces focus` needs the root files to install the production dependencies.
- Python and a C++ toolchain are installed because `better-sqlite3`, a dependency of the generated app, compiles a native module, even though production uses PostgreSQL.
- The `--mount=type=cache` lines need BuildKit, the Docker build engine, which is the default since Docker Engine 23. Run `docker buildx version` to confirm yours has it.
- The `node` user in the official Node.js images has user ID 1000. The Kubernetes manifests below depend on that number.
- `COPY examples ./examples` brings in the example entity, template and organization files. The generated `app-config.production.yaml` points the catalog at `./examples/...`, relative to the backend's working directory, `/app`; without the copy those catalog locations point at files the image does not have. This is lab data: for production, replace those `catalog.locations` with your real catalog sources before you build.

Build the image, tagged with the Backstage version it contains:

```console
$ docker build -t registry.example.test/platform/backstage:1.57.0 .
```

Push it to the registry your cluster or Compose host pulls from:

```console
$ docker push registry.example.test/platform/backstage:1.57.0
```

### On Kubernetes With Helm

Choose Helm if you already manage cluster add-ons with it and want its upgrade and rollback commands for Backstage too; [the Helm manual](/docs/helm/) covers Helm itself. No chart is official: the Backstage project does not support one. The `backstage` GitHub organization publishes the [`backstage/backstage` chart on Artifact Hub](https://artifacthub.io/packages/helm/backstage/backstage) as a verified publisher, but Artifact Hub does not mark it an official package. The chart's README warns that its default image (`ghcr.io/backstage/backstage:latest`) is a demo build, not for production. Read what the chart does before you rely on it, as you would with any community chart.

Add the chart repository:

```console
$ helm repo add backstage https://backstage.github.io/charts
```

Update your local chart index:

```console
$ helm repo update backstage
```

Save this as `values.yaml`. It points `backstage.image` at the image you built instead of the demo default, and turns on the chart's bundled PostgreSQL for a lab:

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

The bundled PostgreSQL is a Bitnami subchart. Since late 2025, most Bitnami images require a paid Broadcom subscription, so this chart's default `postgresql.image` is `bitnamilegacy/postgresql`, a frozen image that gets no security patches. Use it for a lab only. For anything else, set `postgresql.enabled: false` and connect a database you run and patch yourself. When the subchart is enabled, the chart sets `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER` and `POSTGRES_PASSWORD` in the Backstage container, which are the variables the generated `app-config.production.yaml` reads.

Install the chart, pinned to the version checked for this manual, into its own namespace:

```console
$ helm install backstage-lab backstage/backstage --version 2.12.0 --namespace backstage --create-namespace -f values.yaml
```

Confirm the pods come up:

```console
$ kubectl get pods -n backstage
```

The image has neither `curl` nor `wget`, so check the backend from your workstation instead. In a second terminal, forward local port 7007 to the chart's Service, which listens on port 7007:

```console
$ kubectl port-forward -n backstage svc/backstage-lab 7007:7007
```

Ask the backend whether it is live. An HTTP 200 response means the backend process is up:

```console
$ curl -sf http://127.0.0.1:7007/.backstage/health/v1/liveness
```

### On Kubernetes With Manifests

Choose plain manifests if you manage the rest of your cluster with `kubectl apply` or GitOps and do not want Helm for one application. The database here is a single-replica PostgreSQL `StatefulSet` for a lab. Nothing replicates it or fails it over, so use a managed or replicated database in production.

Create the namespace:

```console
$ kubectl create namespace backstage
```

Create the Secret that holds the database credentials:

```console
$ kubectl create secret generic backstage-db-credentials -n backstage --from-literal=POSTGRES_USER=backstage --from-literal=POSTGRES_PASSWORD='<password>'
```

Save the rest as `manifests.yaml`. The ConfigMap holds a production configuration file that points the backend's database connection at environment variables, and the Deployment fills those variables from the Secret:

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
    catalog:
      locations:
        - type: file
          target: ./examples/entities.yaml
        - type: file
          target: ./examples/template/template.yaml
          rules:
            - allow: [Template]
        - type: file
          target: ./examples/org.yaml
          rules:
            - allow: [User, Group]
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
            - { name: postgres-data, mountPath: /var/lib/postgresql, subPath: postgres }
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
          securityContext: { runAsNonRoot: true, runAsUser: 1000, allowPrivilegeEscalation: false }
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

Five settings in this file prevent common failures:

- The ConfigMap replaces the image's `app-config.production.yaml`, so it repeats the `catalog.locations` list with paths that are valid from `/app`. A list in a later configuration file replaces the list from `app-config.yaml`, whose example paths are relative to the source tree and do not exist in the image.

- The readiness and liveness paths are the backend's built-in health endpoints, so no extra plugin is needed.
- `strategy: Recreate` stops the old pod before the new one starts, so two Backstage pods never run database migrations against the same PostgreSQL at once during a rollout.
- `runAsUser: 1000` gives Kubernetes the numeric user ID of the image's `node` user. Without it, `runAsNonRoot: true` blocks the container, because Kubernetes cannot prove that a user given by name is not root.
- The PostgreSQL volume mounts at `/var/lib/postgresql`, not `/var/lib/postgresql/data`. From PostgreSQL 18, the official image stores data in a version-named directory under `/var/lib/postgresql` and refuses to start when a volume is mounted at the old `data` path.

Parse the file before you apply it, to catch YAML indentation errors. This needs the Python `yaml` module (PyYAML):

```console
$ python3 -c "import yaml,sys; list(yaml.safe_load_all(open(sys.argv[1])))" manifests.yaml
```

Apply it:

```console
$ kubectl apply -f manifests.yaml
```

Wait for the Backstage Deployment to become ready:

```console
$ kubectl rollout status -n backstage deploy/backstage
```

In a second terminal, forward local port 7007 to the Backstage Service, which listens on port 80:

```console
$ kubectl port-forward -n backstage svc/backstage 7007:80
```

Ask the backend whether it is ready to serve requests:

```console
$ curl -sf http://127.0.0.1:7007/.backstage/health/v1/readiness
```

A ready backend does not prove the catalog found its files. Confirm that the files the catalog locations name exist in the container:

```console
$ kubectl exec -n backstage deploy/backstage -- ls examples examples/template
```

Then read the backend log for catalog processing errors that name a file under `examples/`:

```console
$ kubectl logs -n backstage deploy/backstage | grep -i 'examples/'
```

### With Docker Compose

Docker Compose runs the same image and a PostgreSQL container on one host, without a cluster. Use it for a lab or a demo; [the Docker manual](/docs/docker/) covers Compose itself. Save this as `compose.yaml`:

```yaml
services:
  postgres:
    image: postgres:19.0
    environment:
      POSTGRES_DB: backstage
      POSTGRES_USER: backstage
      POSTGRES_PASSWORD: "<password>"
    volumes:
      - backstage-db:/var/lib/postgresql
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

The Backstage healthcheck calls `node` directly because the `node:24-trixie-slim` base image has neither `curl` nor `wget`. The PostgreSQL volume mounts at `/var/lib/postgresql` for the same reason given in the Kubernetes section. Start the stack in the background:

```console
$ docker compose up -d
```

Confirm both containers report `healthy`:

```console
$ docker compose ps
```

Confirm the backend answers from the host:

```console
$ curl -sf http://127.0.0.1:7007/.backstage/health/v1/readiness
```

### Before You Run It in Production

These three paths are starting points. Before production, do four things:

- Replace the guest sign-in with a real provider; see [Sign In and Tie Users to Ownership](#sign-in-and-tie-users-to-ownership).
- Move passwords and client secrets out of environment files and into a secret store; see [the Secrets manual](/docs/secrets/).
- Serve Backstage over HTTPS at a hostname you control, matching `app.baseUrl` and `backend.baseUrl`; see [the TLS Certificates manual](/docs/tls_certificates/).
- Replace the single PostgreSQL container or pod with a managed or replicated database. Nothing above keeps a second copy of your catalog if that one disk fails.

## The Software Catalog and `catalog-info.yaml`

With Backstage running, the next job is to fill the catalog. Each entity is defined in a YAML file, almost always named `catalog-info.yaml`, stored at the root of the Git repository of the thing it describes. A minimal file for a service looks like this:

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

The `annotations` are key-value labels that plugins read; each one is explained where the plugin that uses it appears. `kind` names what the entity represents. Backstage has nine built-in kinds:

| Kind | What it represents |
| --- | --- |
| Component | A piece of software: a service, a library, a website. |
| API | A boundary between components, described in OpenAPI, AsyncAPI, GraphQL or another schema format. |
| Resource | Infrastructure a component needs, such as a database or a queue. |
| System | A group of components and APIs that work together, such as `billing` above. |
| Domain | A group of systems, for organizing a large catalog. |
| Group | A team or other group of people that owns entities. |
| User | A person who signs in and belongs to groups. |
| Location | A pointer to other catalog files, used to register them. |
| Template | A Software Template; see [Software Templates](#software-templates-the-scaffolder). |

`owner` names the Group or User responsible for the entity. It is an **entity reference**, written `<kind>:<namespace>/<name>`, such as `group:default/payments-team`. Entities that you do not put in a namespace are in the `default` namespace. Ownership drives the catalog's "Owned" filter, the owner shown on every entity page, and the sign-in features in [Sign In and Tie Users to Ownership](#sign-in-and-tie-users-to-ownership).

### Register a Single File by Hand

The catalog must learn where each file is. The simplest way is a **location**: a pointer to one file. You can add one from the UI with the **Register Existing Component** page (at `/catalog-import`), which also validates the file and shows any errors. You can also list it in `app-config.yaml`:

```yaml
catalog:
  locations:
    - type: url
      target: https://github.com/example-org/payments-api/blob/main/catalog-info.yaml
```

A `url` location needs a reader integration for its Git host. Backstage reads public GitHub locations anonymously through its default GitHub integration; private repositories need credentials, and a token also raises the API rate limit. Organization discovery has its own credential requirements, covered in the next section. The catalog also filters what it accepts by kind. With no `catalog.rules` key, it accepts only Component, API and Location entities. When `catalog.rules` is present, it replaces that default, so list every kind you want, for example:

```yaml
catalog:
  rules:
    - allow: [Component, API, Resource, System, Domain, Location, Template]
```

### Discover Every Repository Automatically

Registering each repository by hand does not scale. A **discovery provider** scans a whole GitHub organization or GitLab group on a schedule and registers every `catalog-info.yaml` it finds. The Backstage documentation calls discovery "the preferred method for ingesting entities into the catalog." This example sets up GitHub discovery.

Install the GitHub catalog module from the app's root directory:

```console
$ yarn --cwd packages/backend add @backstage/plugin-catalog-backend-module-github
```

Register it in `packages/backend/src/index.ts`, next to the existing catalog backend line:

```ts
backend.add(import('@backstage/plugin-catalog-backend-module-github'));
```

Give Backstage a GitHub token that can read the organization's repositories (a personal access token needs at least the `repo` scope), and point the provider at the organization. Both go in `app-config.yaml`, with the token read from an environment variable:

```yaml
integrations:
  github:
    - host: github.com
      token: ${GITHUB_TOKEN}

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

`myOrg` is a provider ID you choose; it lets you configure more than one provider. `catalogPath` is where the provider looks in each repository, and `schedule` sets how often it scans. With this schedule the provider finds a new repository within about 30 minutes of its first push. Catalog processing then reads and ingests the file on its own loop, so the 30 minutes does not bound when the entity appears. The provider also accepts a `filters` block to limit which branches, repositories, topics or visibility levels it scans.

GitLab has an equivalent discovery provider; [the GitLab manual](/docs/gitlab/) covers GitLab itself.

## Software Templates: The Scaffolder

The catalog stays accurate only if every new service starts with a correct `catalog-info.yaml`. Software Templates solve that by turning "how we start a new service" into a form. A **Software Template** is a catalog entity of `kind: Template` that a developer runs from the **Create** page in the Backstage UI. The developer fills in the form, and the backend runs a list of **steps**, usually:

1. Fetch a skeleton of files and fill in the form's answers.
2. Push the result to a new repository.
3. Register the new repository's `catalog-info.yaml` in the catalog.

The new service appears in the catalog, owned and documented, from its first commit.

A template file, `template.yaml`, uses the `scaffolder.backstage.io/v1beta3` apiVersion and has a `spec` with `parameters` (the form fields) and `steps` (the actions to run):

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

Each step names a built-in `action`:

- `fetch:template` copies the `./skeleton` directory next to `template.yaml` and replaces placeholders in its files. A file in the skeleton writes `${{ values.name }}` where the service name belongs.
- `publish:github` creates the repository and pushes the files. It uses the GitHub integration token from the previous section, so that token must be allowed to create repositories.
- `catalog:register` adds the new repository's `catalog-info.yaml` to the catalog. The skeleton must contain that file.

Register the template like any other entity, through a location or a discovery provider, and allow the `Template` kind in `catalog.rules`. After you edit a template, Backstage keeps showing the copy it already read until its next refresh. Refresh the entity from its page in the UI, or wait for catalog processing to reread it, before you test a change. Discovery only finds new repository locations on its own schedule; it is not what rereads an existing template.

## TechDocs: Docs Rendered From the Catalog

The catalog says who owns a service and what it depends on. Engineers also need to know how to use it. TechDocs answers that by turning Markdown files in the service's repository into pages inside Backstage. Apps generated by `create-app` include TechDocs already.

The documentation source lives in the same repository as `catalog-info.yaml`: a `docs/` directory with an `index.md`, and an `mkdocs.yml` file that configures MkDocs, the Python static site generator TechDocs uses:

```text
payments-api/
  catalog-info.yaml
  mkdocs.yml
  docs/
    index.md
```

The `backstage.io/techdocs-ref` annotation, shown in the `catalog-info.yaml` example above, tells TechDocs where the source is. `dir:.` means the same repository and directory as `catalog-info.yaml`. `url:<repository-url>` points at another repository when docs and code are kept apart.

TechDocs has three parts: the **builder** decides who builds the pages, the **generator** runs MkDocs, and the **publisher** stores the result where the frontend reads it. A minimal local setup needs three keys in `app-config.yaml`:

```yaml
techdocs:
  builder: "local"
  generator:
    runIn: "docker"
  publisher:
    type: "local"
```

With `runIn: docker`, the backend starts a `techdocs-container` image and runs MkDocs inside it when someone opens a page. That is the quickest way to start on a workstation. It fails in a Kubernetes pod, which has no Docker daemon to start containers with. For production, the Backstage documentation recommends `builder: "external"`: build the pages in CI with the TechDocs CLI and publish them to object storage, so the backend only serves finished pages. [Running Disconnected](#running-disconnected) covers the other option, `runIn: local`.

## Plugins: Extending Backstage

Everything so far (the catalog, the scaffolder, TechDocs) is a Backstage plugin. Plugins are not an add-on system on top of a fixed core; they are how Backstage is built. This manual uses the plugin systems that current apps ship with:

- The **new backend system**, where the backend is a list of plugin packages passed to `createBackend()` in `packages/backend/src/index.ts`. This is the default for apps generated by current releases.
- The **new frontend system**, the default for apps that `create-app` generates since Backstage 1.49. Its public APIs reached a stable 1.0 in Backstage 1.57.0.

Apps generated before 1.49, or with the `--legacy` flag, use the old frontend plugin APIs (`createPlugin`, `createRoutableExtension`). They still run; the Backstage app migration guide covers moving off them.

In the new backend system, adding a backend plugin is one line in `packages/backend/src/index.ts` that names the package, after you add the package with `yarn --cwd packages/backend add`:

```ts
backend.add(import('@backstage/plugin-kubernetes-backend'));
```

Two plugins appear in most installations:

- The **Kubernetes plugin** (`@backstage/plugin-kubernetes` and `@backstage/plugin-kubernetes-backend`) adds a tab to a Component's page that shows the service's pods and deployments and their health. It finds them through a `backstage.io/kubernetes-id` annotation on the entity. It also needs a `kubernetes` block in `app-config.yaml` that lists the clusters to query and how to authenticate to them.
- The **GitHub Actions plugin**, maintained in the community `@backstage-community` namespace, shows a repository's workflow runs on its Component page. It finds them through the same `github.com/project-slug` annotation that GitHub discovery uses.

Most plugins work this way: read one annotation from the entity, and use it to look up data in an external system.

## Sign In and Tie Users to Ownership

Ownership in the catalog means something only when Backstage knows who is signed in. Sign-in works in three parts: an auth provider (such as GitHub) proves who the person is, a **sign-in resolver** matches that person to a `kind: User` entity in the catalog, and the User's group memberships decide what the person owns. GitHub is the example here; GitLab and other OAuth providers follow the same pattern.

Create an OAuth App in your GitHub organization's developer settings. Set its homepage URL to the frontend and its authorization callback URL to the backend's auth handler. For local development, the callback URL is:

```text
http://localhost:7007/api/auth/github/handler/frame
```

In production, use the same path on your `backend.baseUrl`, such as `https://backstage.example.com/api/auth/github/handler/frame`.

Install the GitHub provider module from the app's root directory:

```console
$ yarn --cwd packages/backend add @backstage/plugin-auth-backend-module-github-provider
```

Register it next to the auth backend in `packages/backend/src/index.ts`:

```ts
backend.add(import('@backstage/plugin-auth-backend-module-github-provider'));
```

Add the provider to `app-config.yaml`. Read the OAuth App's client ID and secret from environment variables instead of writing them in the file; see [the Secrets manual](/docs/secrets/):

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

`auth.environment` selects which block under the provider applies. In production, set it to `production` and add a `production:` block with that environment's OAuth App.

The frontend also needs a sign-in page that offers GitHub. In an app on the new frontend system, add it in `packages/app/src/App.tsx` and include the module in the `features` list passed to `createApp`:

```tsx
import { SignInPage } from '@backstage/core-components';
import { githubAuthApiRef } from '@backstage/core-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';
import { createFrontendModule } from '@backstage/frontend-plugin-api';

const signInPage = SignInPageBlueprint.make({
  params: {
    loader: async () => props => (
      <SignInPage
        {...props}
        provider={{
          id: 'github-auth-provider',
          title: 'GitHub',
          message: 'Sign in using GitHub',
          apiRef: githubAuthApiRef,
        }}
      />
    ),
  },
});

const signInModule = createFrontendModule({
  pluginId: 'app',
  extensions: [signInPage],
});
```

The resolver answers the question "which catalog User is this person?" `userIdMatchingUserEntityAnnotation` matches the GitHub account's numeric user ID against a `github.com/user-id` annotation on a `kind: User` entity. Backstage recommends it over matching the GitHub username, because a username can change. The GitHub provider also offers `emailMatchingUserEntityProfileEmail` and `emailLocalPartMatchingUserEntityName`. If no User entity matches, sign-in fails with "Failed to sign-in, unable to resolve user identity." That is why User and Group entities must be in the catalog before anyone signs in, usually loaded from your organization's directory by an org data provider such as the GitHub org provider.

A User entity for the example looks like this. `memberOf` lists the groups the person belongs to:

```yaml
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  name: jdoe
  annotations:
    github.com/user-id: "1234567"
spec:
  memberOf: [payments-team]
```

After sign-in, this person owns everything owned by `group:default/payments-team`, and the catalog's "Owned" filter lists those entities. The Backstage documentation advises configuring a single sign-in resolver, because each extra resolver adds a way to sign in as someone else. If you list more than one, they are tried in order, and the next one runs only when the previous one finds no match.

## Operate Backstage

Running Backstage after the first demo means four ongoing jobs: calling its API for scripts and checks, keeping its packages current, keeping its database recoverable, and knowing what fails when the site loses its network connection.

### Call the Backend API From a Terminal

The backend's plugin APIs, such as the catalog API at `/api/catalog`, reject requests without credentials, so a plain `curl` gets `401 Unauthorized`. For scripts and troubleshooting, add a static access token to `app-config.yaml`, read from an environment variable:

```yaml
backend:
  auth:
    externalAccess:
      - type: static
        options:
          token: ${ADMIN_CURL_TOKEN}
          subject: admin-curl-access
```

Generate a long random token for that variable. The Backstage documentation suggests this command:

```console
$ node -p 'require("crypto").randomBytes(24).toString("base64")'
```

After you restart the backend with the token set, read one entity, here the `payments-api` Component, with the token in the `Authorization` header:

```console
$ curl -s -H "Authorization: Bearer $ADMIN_CURL_TOKEN" http://127.0.0.1:7007/api/catalog/entities/by-name/component/default/payments-api
```

The token gives full access to every plugin API unless you add `accessRestrictions`. Treat it like a password.

### Upgrade the App's Packages

Your app is a set of `@backstage/*` npm packages pinned in its `package.json` files. Upgrading Backstage means moving all of them to one release together. The Backstage CLI's `versions:bump` command does that. Run it from the app's root:

```console
$ yarn backstage-cli versions:bump
```

By default, it moves to the latest `main` release, which comes out monthly. `--release next` tracks the weekly pre-release line instead, which is for testing upcoming changes, not for production. `--release <version>`, such as `--release 1.57.0`, pins or downgrades to one release. The app's current version is in `backstage.json`.

Bumping packages is half the job. `create-app` also generated files that you own, such as `packages/backend/src/index.ts`, and `versions:bump` does not change them. After bumping, compare those files with what a new app would contain. Use the [Backstage Upgrade Helper](https://backstage.github.io/upgrade-helper/), which shows the differences in the generated app between two versions, or read the `@backstage/create-app` changelog for the versions you crossed. A large change, such as moving from the old frontend system to the new one, has its own migration guide. Read the release notes for every release you cross, as [the GitLab manual](/docs/gitlab/#upgrade-along-the-supported-path) advises for GitLab's required upgrade stops.

### Back Up the Catalog's Database

Backstage gives each plugin its own PostgreSQL database, named `<prefix><plugin-id>`. The default prefix is `backstage_plugin_`, so the catalog's data is in a database named `backstage_plugin_catalog`, not in a database named `backstage`. A backup of only the `backstage` database misses all of it.

List the databases to see what a backup must cover. On the Kubernetes manifests above, run `psql` in the PostgreSQL pod:

```console
$ kubectl exec -n backstage postgres-0 -- psql -U backstage -l
```

The Backstage documentation gives no Backstage-specific backup procedure. Back up the PostgreSQL instance with PostgreSQL's own tools, as you would for any application. For a lab, `pg_dumpall` writes every database on the instance into one SQL file on your workstation:

```console
$ kubectl exec -n backstage postgres-0 -- pg_dumpall -U backstage > backstage-all.sql
```

For production, [the Databases manual](/docs/databases/) covers running PostgreSQL, and [the Backup and Recovery manual](/docs/backup_recovery/) covers consistent backups with `pgBackRest` or `pg_dump`, restoring into an isolated instance, and proving that the restore works. A backup that completed is not proof that it restores.

How much the database matters depends on where your entities come from. If discovery providers load almost everything from Git, the database is a cache that Backstage can rebuild from your repositories. If people register locations by hand, or you need the scaffolder's run history, the database holds data that exists nowhere else. Test a real restore before you decide which case you are in.

### Running Disconnected

The Backstage documentation does not describe running without network access, but two problems appear when you try:

- **Building the app needs an npm registry.** An air-gapped build needs an offline mirror such as Verdaccio. [The Zarf manual](/docs/zarf/) uses the same pattern to move other Kubernetes software across an air gap.
- **TechDocs pulls an image.** The default `generator.runIn: docker` pulls a `techdocs-container` image when it builds pages, which fails with no registry to pull from.

To avoid the image pull, install the `mkdocs-techdocs-core` Python package into your own backend image and set `generator.runIn: local`. The cost is that you must keep Python and MkDocs patched inside an image that otherwise only runs Node.js. Pair it with `publisher.type: local` and a persistent volume, because the local publisher otherwise keeps generated pages only in the pod's temporary filesystem, and they are lost when the pod restarts.

## Failure Modes and Fixes

### A New `catalog-info.yaml` Never Shows Up

Symptom: you pushed a `catalog-info.yaml`, and the entity never appears in the catalog. Likely causes, in order:

1. The discovery provider has not run since your push. With the schedule above, it runs every 30 minutes.
2. The file path does not match the provider's `catalogPath`, or a `filters` block excludes the repository, branch or topic.
3. The entity's kind is not allowed by `catalog.rules`.
4. The file fails validation, for example a missing `spec.owner` or a name with characters that are not allowed.

Search the backend log for the repository name. Processing errors name the file's URL:

```console
$ kubectl logs -n backstage deploy/backstage | grep payments-api
```

To test the file itself, paste its URL into the **Register Existing Component** page at `/catalog-import`. It validates the file and shows any error before it registers anything. If the file is valid there, compare the provider's `catalogPath`, `filters` and `schedule` with the repository, and check `catalog.rules` for the kind.

### TechDocs Shows "Documentation Not Found"

Symptom: a Component's Docs tab reports no documentation, but `docs/index.md` exists in the repository. Likely causes, in order:

1. The entity has no `backstage.io/techdocs-ref` annotation.
2. The generator cannot run. With `runIn: docker` inside a Kubernetes pod, there is no Docker daemon to start the `techdocs-container` image.
3. The backend cannot read the source repository, because the integration token is missing or lacks access.
4. The build succeeded, but the publisher wrote the pages somewhere the frontend does not read, because `techdocs.publisher.type` differs between the system that builds and the system that serves.

Search the backend log for TechDocs messages. They name the step (prepare, generate or publish) that failed:

```console
$ kubectl logs -n backstage deploy/backstage | grep -i techdocs
```

Add the annotation if it is missing. If the generate step failed in Kubernetes, switch to `runIn: local` (see [Running Disconnected](#running-disconnected)) or to `builder: "external"` with pages built in CI.

### Sign-In Fails With "Unable to Resolve User Identity"

Symptom: the GitHub sign-in window completes, but Backstage shows "Failed to sign-in, unable to resolve user identity." Cause: the sign-in resolver found no `kind: User` entity that matches the account. Check, in order:

1. A User entity exists for that person. Search for the person's name in the catalog with the kind filter set to User.
2. The User entity carries the annotation the resolver expects, such as `github.com/user-id`, with the person's numeric GitHub ID as a quoted string.
3. The `User` kind is allowed by `catalog.rules` for the location that holds it.

Load User and Group entities from your directory with an org data provider, or add the missing User entity by hand. The `dangerouslyAllowSignInWithoutUserInCatalog` option skips this check, but the Backstage documentation warns that it is a security risk in production.

### Sign-In Works but the User Owns Nothing

Symptom: a developer signs in, but the "Owned" filter shows none of the services they expect. Cause: the User entity is not connected to the Group that owns those services. Open the User entity and confirm that `memberOf` names the same Group that appears in the services' `spec.owner`, including its namespace. A service owned by `group:default/payments-team` is not owned by a member of `group:platform/payments-team`.

### A Scaffolder Run Fails Partway Through

Symptom: a template run shows a failed step after it already created a repository. Cause: steps run in order, and a failed step does not undo the steps before it. Common failures are `publish:github` getting a permission error because the integration token cannot create repositories, and `catalog:register` pointing at a `catalogInfoPath` that the skeleton does not contain. Read the failed step's log in the scaffolder task view and fix the input it names. Then delete or reuse the repository that the earlier steps created before you run the template again, or the publish step fails because the repository already exists.

### The Backend Will Not Start After an Upgrade

Symptom: `yarn start` or the container exits right after a `versions:bump`, often with a module resolution error or a configuration schema error. Cause: `versions:bump` changed the package versions but not the files `create-app` generated into your repository, which may need matching changes. Compare those files with the Upgrade Helper diff for the versions you crossed, and check the release notes for renamed or removed configuration keys in your `app-config.yaml`.

### The Docker Build Fails at `yarn tsc` or `yarn build:backend`

Symptom: the image build stops in stage 2 at `yarn tsc` or `yarn build:backend`, with errors about missing source files, while the same commands work on your workstation. Cause: the `.dockerignore` that `create-app` generates excludes `packages/*/src`, so Docker never copies the source into the build. Check whether your `.dockerignore` excludes source directories:

```console
$ grep -n "src\|plugins" .dockerignore
```

If it lists `packages/*/src` or `plugins`, replace its contents with the multi-stage list in [Build the Container Image](#build-the-container-image). To see the full output of the failing step, add `--progress=plain` to `docker build`.

### The Backstage Pod Never Becomes Ready

Symptom: the Backstage Deployment never reaches Ready on Kubernetes. Likely causes, in order:

1. The pod shows `CreateContainerConfigError` because `runAsNonRoot: true` is set without a numeric `runAsUser`, and the image names its user `node`. The pod events say the image "has non-numeric user (node), cannot verify user is non-root".
2. The backend cannot reach PostgreSQL. Check the Service name and port that `POSTGRES_HOST` and `POSTGRES_PORT` point at.
3. The database user cannot create databases. The default one-database-per-plugin mode creates them on first start.
4. A probe path is wrong for the image.

Show the pod's events, which report configuration errors such as cause 1:

```console
$ kubectl describe pod -n backstage -l app=backstage
```

Read the backend's log, which reports database errors such as causes 2 and 3:

```console
$ kubectl logs -n backstage deploy/backstage
```

Confirm that PostgreSQL accepts the exact credentials in the Secret, and that the database user has permission to create databases.

### The PostgreSQL Container Exits on First Start

Symptom: the `postgres:19.0` container exits at once, and its log starts with "Error: in 18+, these Docker images are configured to store database data in a format which is compatible with "pg_ctlcluster"". Cause: the volume is mounted at `/var/lib/postgresql/data`, the path that images before PostgreSQL 18 used. Read the log to confirm:

```console
$ kubectl logs -n backstage postgres-0
```

Mount the volume at `/var/lib/postgresql` instead, as the manifests and `compose.yaml` above do. If the old path holds data from an older PostgreSQL version, upgrade that data with `pg_upgrade` or a dump and restore; a new major version cannot read it directly.

### Curl to the Backend Returns 401 Unauthorized

Symptom: `curl` to a path under `/api/`, such as `/api/catalog/entities`, returns `401`, while the health endpoints under `/.backstage/health/` work. Cause: plugin APIs require credentials by default. Add a static access token as shown in [Call the Backend API From a Terminal](#call-the-backend-api-from-a-terminal), restart the backend, and send the token in an `Authorization: Bearer` header.

## Quick Reference

| Task | Command |
| --- | --- |
| Scaffold a new app | `npx @backstage/create-app@0.9.4` |
| Run the app locally | `yarn --cwd <app-name> start` |
| Install dependencies from the lockfile | `yarn install --immutable` |
| Type-check the code | `yarn tsc` |
| Build the backend bundle | `yarn build:backend` |
| Build the container image | `docker build -t <image> .` |
| Add the community Helm chart repo | `helm repo add backstage https://backstage.github.io/charts` |
| Install with Helm | `helm install <release> backstage/backstage --version 2.12.0 -n <namespace> --create-namespace -f values.yaml` |
| Start the Compose lab | `docker compose up -d` |
| Reach the backend in a cluster | `kubectl port-forward -n backstage svc/<service> 7007:<service-port>` |
| Read the backend log | `kubectl logs -n backstage deploy/backstage` |
| Call a plugin API | `curl -H "Authorization: Bearer <token>" http://127.0.0.1:7007/api/catalog/entities/by-name/<kind>/<namespace>/<name>` |
| Bump all `@backstage/*` packages | `yarn backstage-cli versions:bump` |
| Add an auth provider module | `yarn --cwd packages/backend add @backstage/plugin-auth-backend-module-<provider>-provider` |
| Add GitHub discovery | `yarn --cwd packages/backend add @backstage/plugin-catalog-backend-module-github` |
| List the plugin databases | `kubectl exec -n backstage postgres-0 -- psql -U backstage -l` |

| Fact | Value |
| --- | --- |
| Default backend port | 7007 |
| Local frontend port (`yarn start`) | 3000 |
| Readiness endpoint | `GET /.backstage/health/v1/readiness` |
| Liveness endpoint | `GET /.backstage/health/v1/liveness` |
| Default database-per-plugin prefix | `backstage_plugin_` |
| Catalog's database name | `backstage_plugin_catalog` |
| Kinds allowed with no `catalog.rules` | Component, API, Location |
| `catalog-info.yaml` apiVersion | `backstage.io/v1alpha1` |
| Template apiVersion | `scaffolder.backstage.io/v1beta3` |
| Built-in entity kinds | Component, API, Resource, System, Domain, Group, User, Location, Template |
| TechDocs source annotation | `backstage.io/techdocs-ref: dir:.` |
| GitHub sign-in annotation | `github.com/user-id` |
| GitHub OAuth callback path | `/api/auth/github/handler/frame` on the backend |
| PostgreSQL 18+ volume mount path | `/var/lib/postgresql` |
| CNCF maturity level | Incubating (checked 2026-12-12) |

## Sources

- [Backstage CNCF project page](https://www.cncf.io/projects/backstage/): the CNCF maturity level and the dates Backstage entered Sandbox and moved to Incubating.
- [Backstage v1.57.0 release notes](https://backstage.io/docs/releases/v1.57.0): the release this manual is written against, and the new frontend system reaching 1.0.
- [Backstage v1.49.0 release notes](https://backstage.io/docs/releases/v1.49.0): new apps using the new frontend system by default, and the `--legacy` flag for `create-app`.
- [Getting started](https://backstage.io/docs/getting-started/): Node.js and Yarn prerequisites, the `@backstage/create-app` command, `yarn start`, and the default in-memory database.
- [Deploying with Docker](https://backstage.io/docs/deployment/docker): the host and multi-stage builds, the `node:24-trixie-slim` base image, the backend build commands, the multi-stage `.dockerignore`, and the sign-in and database prerequisites.
- [Guest authentication provider](https://backstage.io/docs/auth/guest/provider): the guest provider and its restriction to development.
- [Deploying with Kubernetes](https://backstage.io/docs/deployment/k8s): the manifest shapes this manual's Kubernetes example follows.
- [`backstage/backstage` chart on Artifact Hub](https://artifacthub.io/packages/helm/backstage/backstage): the community Helm chart, its version, its Service port, and its bundled PostgreSQL subchart.
- [PostgreSQL official image](https://hub.docker.com/_/postgres): the PostgreSQL 18 and later data directory under `/var/lib/postgresql`.
- [Kubernetes: Configure a Security Context](https://kubernetes.io/docs/tasks/configure-pod-container/security-context/): `runAsUser` and `runAsNonRoot`.
- [Descriptor format of catalog entities](https://backstage.io/docs/features/software-catalog/descriptor-format): every built-in entity kind and the `catalog-info.yaml` shape.
- [Catalog configuration](https://backstage.io/docs/features/software-catalog/configuration): static locations, the default `catalog.rules` and the catalog processing interval.
- [GitHub locations](https://backstage.io/docs/integrations/github/locations/): the default GitHub integration, anonymous reads of public repositories and the rate-limit reason for a token.
- [`create-app` default template at v1.57.0](https://github.com/backstage/backstage/tree/v1.57.0/packages/create-app/templates/default-app): the generated `app-config.production.yaml` example catalog locations and the Dockerfile line that copies `examples`.
- [Corepack installation](https://github.com/nodejs/corepack#how-to-install): Corepack ships with Node.js 14.19.0 up to, but not including, 25.0.0.
- [GitHub Discovery](https://backstage.io/docs/integrations/github/discovery): the discovery module, its configuration, and why it is preferred over manual locations.
- [Writing Software Templates](https://backstage.io/docs/features/software-templates/writing-templates): the `template.yaml` shape, its apiVersion, and the scaffolder's built-in actions.
- [TechDocs: creating and publishing documentation](https://backstage.io/docs/features/techdocs/creating-and-publishing): the `docs/` directory convention and the `backstage.io/techdocs-ref` annotation.
- [TechDocs getting started](https://backstage.io/docs/features/techdocs/getting-started): the `generator.runIn` and `publisher.type` keys, including running the generator without Docker.
- [GitHub authentication provider](https://backstage.io/docs/auth/github/provider): the OAuth App setup, the provider block, the GitHub resolvers, and resolver order.
- [Sign-in identities and resolvers](https://backstage.io/docs/auth/identity-resolver): the "unable to resolve user identity" error and the advice to use one resolver.
- [Authentication overview](https://backstage.io/docs/auth/): the frontend sign-in page with `SignInPageBlueprint`.
- [Service to service auth](https://backstage.io/docs/auth/service-to-service-auth): default authentication on plugin APIs and static external access tokens.
- [Keeping Backstage updated](https://backstage.io/docs/getting-started/keeping-backstage-updated): `versions:bump`, release lines, and the Upgrade Helper.
- [Configuring plugin databases](https://backstage.io/docs/tutorials/configuring-plugin-databases): the per-plugin database naming and prefix the backup section depends on.
