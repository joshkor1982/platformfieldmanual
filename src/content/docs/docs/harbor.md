---
title: "Harbor Field Manual"
description: "Install, secure, replicate, scan, sign, back up, and repair a private Harbor registry, on Kubernetes or a single disconnected host."
sidebar:
  label: "Harbor"
  order: 48
---

Download the [Harbor PDF](/field-manuals/harbor.pdf) for offline use, the [EPUB](/field-manuals/epub/harbor.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#harbor-field-manual).

## About This Manual

This manual covers running Harbor as a private registry: installing it with Helm or the offline installer, securing it with TLS and single sign-on, dividing it into projects, pushing to it from CI (continuous integration) pipelines, replicating between sites, scanning and signing what it holds, reclaiming disk, backing it up, and repairing it when pulls or pushes fail. It leaves out P2P preheat (loading images ahead of time into peer-to-peer distribution tools), webhooks, and building Harbor from source. You should know how to push and pull images with [Docker](/docs/docker/) or [Podman](/docs/podman/), and, for the Kubernetes install, how to run [Helm](/docs/helm/). For a new install, start at [Deploy Harbor](#deploy-harbor). For a failing pull or push, go to [Failure Modes and Fixes](#failure-modes-and-fixes). For a disconnected site, read [Replication and Proxy Cache](#replication-and-proxy-cache) and [Feed the Scanner on a Disconnected Host](#feed-the-scanner-on-a-disconnected-host).

It was written against **Harbor v2.16.0** (released 2026-11-10), with notes where the maintenance line **v2.15.5** (released 2026-11-12) differs, and against the Helm chart **v1.20.0** (released 2026-12-09), the first chart that installs Harbor v2.16.0. Every command, flag, and configuration key was checked against the official documentation at [goharbor.io/docs/2.16.0](https://goharbor.io/docs/2.16.0/), the v2.16.0 API specification and source templates, and the chart's `values.yaml` on 2026-12-12.

## Purpose and Scope

Harbor is an open source container registry and a graduated Cloud Native Computing Foundation (CNCF) project. A plain registry stores images and answers pulls. Harbor wraps one (the CNCF Distribution registry) with what a shared, long-lived registry needs: access control, quotas, vulnerability scanning, signature enforcement, retention, garbage collection, replication, and an audit log. It stores any OCI artifact (content packaged in the Open Container Initiative format that registries speak), so Helm charts, signatures, and SBOMs (software bills of materials, lists of the packages inside an image) live beside images.

Harbor is a set of cooperating containers, not one binary:

| Component | What It Does |
| --- | --- |
| core | The API, the token service that issues pull and push tokens, and policy checks |
| portal | The web interface |
| registry | The Distribution registry that stores blobs (image layers) and manifests (the documents that list an artifact's layers) |
| jobservice | Background jobs: replication, scans, garbage collection, retention |
| database | PostgreSQL: projects, users, policies, scan results, and the map of tags to digests |
| cache | Valkey, a Redis-compatible key-value store (Redis itself before v2.15.2): sessions and job queues |
| trivy-adapter | The default vulnerability scanner, optional |
| nginx | The front proxy on a single-host install |

The figure shows how the components connect and which of them hold state.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/harbor-light.svg" alt="Harbor in four lanes: the client, the entry, the services, and the state. 1: a Docker or Podman client connects over HTTPS to the front proxy, which is Harbor's nginx on a single host or an ingress on Kubernetes. The proxy sends the web interface to the portal. 2: it sends every API, token, and registry request to core. 3: core issues the client's token, checks policy, and passes pushes and pulls through to the registry. 4: the registry writes blobs and manifests to registry storage. Core keeps projects, users, policies, and the map of tags to digests in PostgreSQL. Core hands background work such as garbage collection and scans to jobservice, which queues it in the Valkey cache; Valkey also holds sessions. The state to back up is PostgreSQL and registry storage; the cache can be lost." width="760" height="452" loading="lazy" />
  <img class="fig-d" src="/diagrams/harbor-dark.svg" alt="" aria-hidden="true" width="760" height="452" loading="lazy" />
  <figcaption>Every push and pull passes through core, which issues the token and checks policy before the registry touches storage. Back up PostgreSQL and registry storage together; the Valkey cache can be lost.</figcaption>
</figure>

Everything you store follows one model. A **project** holds **repositories**; a repository holds **artifacts**; an artifact is identified by its **digest** (the SHA-256 of its manifest), and **tags** are movable names that point at digests. So `registry.example.test/team/app:1.4.2` is project `team`, repository `app`, tag `1.4.2`. Every policy (membership, quota, retention, immutability, scanning, signing, replication) attaches to the project.

Harbor owns the registry side of getting software into a disconnected network: it can sit at the far side of an air gap (the break between a connected network and one with no internet access), take images in through replication or a [Zarf](/docs/zarf/) package (Zarf owns packaging and deploying across the gap, and can use Harbor as its external registry), and serve every cluster there. For the tools Harbor integrates with, see [the Cosign manual](/docs/cosign/) for signing and [the Trivy manual](/docs/trivy/) for scanning.

Harbor has no `harbor version` command. Read the running version from the API with any valid login; the `harbor_version` field holds it. An anonymous call omits the version, the external URL, and the read-only flag:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/systeminfo
```

## Deploy Harbor

Harbor publishes two official ways to install it: a Helm chart for Kubernetes and an offline installer that runs Harbor under Docker Compose on one host. It has no supported plain-manifest install: the chart is the only path Harbor documents for Kubernetes, and hand-written manifests drift from it as soon as a component changes. Choose Helm for a cluster that already runs other software this way. Choose the offline installer for a single host that must carry Harbor's own images in rather than reach Docker Hub.

Either install, as shown here, is a lab or single-site starting point. For production, move the chart to an external PostgreSQL, an external cache, and shared registry storage as the end of [On Kubernetes With Helm](#on-kubernetes-with-helm) describes. Put a certificate from a real CA (certificate authority) in front of Harbor instead of a self-signed one (see [TLS and a Private CA](#tls-and-a-private-ca)). Keep credentials, the database password, and `harbor_admin_password` out of files committed to Git (see [the Secrets manual](/docs/secrets/)).

### On Kubernetes With Helm

The official chart at `https://helm.goharbor.io` deploys every component into one namespace. It needs Kubernetes 1.20 or later and Helm 3.2.0 or later. The bundled PostgreSQL, cache, and volumes suit a single-replica install; production high availability needs an external PostgreSQL, an external cache, and shared storage, covered at the end of this subsection.

Add the chart repository:

```console
$ helm repo add harbor https://helm.goharbor.io
```

List the chart versions and the Harbor release each one carries:

```console
$ helm search repo harbor/harbor --versions
```

Write the values that matter before the first install. The chart defaults to a self-signed certificate and the hostname `core.harbor.domain`; change both.

```yaml
expose:
  type: ingress                              # <1>
  tls:
    enabled: true
    certSource: secret                       # <2>
    secret:
      secretName: harbor-tls
  ingress:
    className: nginx
    hosts:
      core: registry.example.test
externalURL: https://registry.example.test   # <3>
existingSecretAdminPassword: harbor-admin    # <4>
persistence:
  persistentVolumeClaim:
    registry:
      storageClass: fast
      size: 200Gi                            # <5>
trivy:
  enabled: true
metrics:
  enabled: true
```

- `<1>` One of `ingress`, `clusterIP`, `nodePort`, `loadBalancer`, or `route` (a Gateway API HTTPRoute). With `ingress`, the chart's nginx is not deployed.
- `<2>` `auto` generates a self-signed certificate; `secret` reads a TLS Secret you created (see [TLS and a Private CA](#tls-and-a-private-ca)); `none` leaves TLS to the ingress controller's default certificate.
- `<3>` The URL clients use. It goes into the token service, and the chart does not support a path prefix.
- `<4>` A Secret holding the key `HARBOR_ADMIN_PASSWORD` (change the key with `existingSecretAdminPasswordKey`). Without it, `harborAdminPassword` applies, and it defaults to `Harbor12345`.
- `<5>` The registry volume defaults to 5Gi, which fills during the first real push session.

Install into its own namespace, pinning the chart version:

```console
$ helm install harbor harbor/harbor -n harbor --create-namespace --version 1.20.0 -f values.yaml
```

Watch the components come up:

```console
$ kubectl get pods -n harbor -w
```

Confirm the API answers through the ingress; the response reports `healthy` only when every component is:

```console
$ curl -s https://registry.example.test/api/v2.0/health
```

Upgrade in place with the same values file. Read the upgrade notes in [Upgrade a Single-Host Install](#upgrade-a-single-host-install) first; they apply to the chart too:

```console
$ helm upgrade harbor harbor/harbor -n harbor --version <chart-version> -f values.yaml
```

:::note
The chart sets the ingress annotations `nginx.ingress.kubernetes.io/proxy-body-size: "0"` and `ingress.kubernetes.io/proxy-body-size: "0"` by default. If you replace `expose.ingress.annotations`, keep them, or large layer pushes fail with HTTP 413 (see [Push Fails With 413 or Blob Unknown](#push-fails-with-413-or-blob-unknown)).
:::

For high availability, set `database.type: external` and `redis.type: external`, give the registry shared storage (`persistence.persistentVolumeClaim.registry.accessMode: ReadWriteMany`, or `persistence.imageChartStorage.type` set to an object store such as S3; see [the Object Storage manual](/docs/object_storage/)), and raise `core.replicas`, `portal.replicas`, `jobservice.replicas`, and `registry.replicas` to two or more. Harbor does not support Redis Cluster or TLS to the cache.

### With Docker Compose

The offline installer is one tarball that holds every Harbor image and the Compose files, for a host that cannot reach Docker Hub. The host needs at least 2 CPUs, 4 GB of memory, and 40 GB of disk (4 CPUs, 8 GB, and 160 GB recommended), Docker Engine newer than 20.10, Docker Compose newer than 2.3, and ports 80 and 443 free.

Download the installer for your architecture and its signature bundle. From v2.16.0 the file name carries the architecture (`amd64` or `arm64`); v2.15.x and earlier ship one `harbor-offline-installer-<version>.tgz`:

```console
$ curl -LO https://github.com/goharbor/harbor/releases/download/v2.16.0/harbor-offline-installer-v2.16.0-amd64.tgz
```

Download the signature bundle published beside it:

```console
$ curl -LO https://github.com/goharbor/harbor/releases/download/v2.16.0/harbor-offline-installer-v2.16.0-amd64.tgz.sigstore.json
```

Verify the tarball. The release workflow signs each installer with Cosign keyless signing in GitHub Actions. The documentation page still describes an OpenPGP `.asc` file, but current release assets carry only the Sigstore bundle:

```console
$ cosign verify-blob --bundle harbor-offline-installer-v2.16.0-amd64.tgz.sigstore.json --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-identity https://github.com/goharbor/harbor/.github/workflows/publish_release.yml@refs/tags/v2.16.0 harbor-offline-installer-v2.16.0-amd64.tgz
```

A good tarball prints:

```text
Verified OK
```

Unpack it:

```console
$ tar xzvf harbor-offline-installer-v2.16.0-amd64.tgz
```

Copy the configuration template:

```console
$ cp harbor/harbor.yml.tmpl harbor/harbor.yml
```

Edit the keys every install needs:

```yaml
hostname: registry.example.test             # <1>
https:
  port: 443
  certificate: /etc/harbor/ssl/registry.example.test.crt
  private_key: /etc/harbor/ssl/registry.example.test.key
harbor_admin_password: <initial-password>   # <2>
database:
  password: <db-password>
data_volume: /data                          # <3>
trivy:
  ignore_unfixed: false
  skip_update: false
jobservice:
  max_job_workers: 10
log:
  level: info
  local:
    location: /var/log/harbor
```

- `<1>` The name clients type. Never `localhost` or `127.0.0.1`; the name is baked into tokens.
- `<2>` Used on first start only. Later changes go through the portal or the API.
- `<3>` Every persistent byte (registry blobs, database, cache, Trivy data) lives under this path.

From the `harbor` directory, run the installer with the scanner:

```console
$ sudo ./install.sh --with-trivy
```

Check that every container is `Up`:

```console
$ sudo docker compose ps
```

Confirm the API answers; the response reports `healthy` only when every component is:

```console
$ curl -s https://registry.example.test/api/v2.0/health
```

Log in once as `admin` with the initial password, then push a test image (see [Push and Pull](#push-and-pull)). Container logs land in `/var/log/harbor/`, one file per component (`core.log`, `registry.log`, `jobservice.log`, `trivy-adapter.log`).

### Reconfigure a Single-Host Install

Reconfiguring follows one fixed sequence. Stop and remove the containers; image data and the database stay on disk under `data_volume`:

```console
$ sudo docker compose down -v
```

Edit `harbor.yml`, then regenerate the component configuration from it:

```console
$ sudo ./prepare --with-trivy
```

Start again:

```console
$ sudo docker compose up -d
```

:::caution
`prepare` rewrites `common/config/`. Hand edits there, including the nginx configuration, are lost on the next run. Make changes in `harbor.yml`, or re-apply them after every `prepare`.
:::

### Upgrade a Single-Host Install

Upgrading means stopping, backing up, and letting the new `prepare` image migrate `harbor.yml`; core migrates the database schema when it starts. Migration to v2.16.0 is supported from v2.14.0 and later; older installs step through intermediate versions. v2.16.0 also moves the bundled database from PostgreSQL 15 to PostgreSQL 18: the database container runs `pg_upgrade` on its first start, so the backup below is the only way back. An external PostgreSQL is yours to upgrade separately.

These steps use absolute paths so that no step depends on the directory you are in. `/opt/harbor` stands for the `harbor/` directory the installer unpacked, `/data` for `data_volume`, and `/backup` for your backup location; substitute your own. Stop the old instance:

```console
$ sudo docker compose -f /opt/harbor/docker-compose.yml down
```

With the containers stopped, move the old install directory to the backup location:

```console
$ sudo mv /opt/harbor /backup/harbor
```

Keep the database:

```console
$ sudo cp -r /data/database /backup/
```

Unpack the new installer into `/opt`, which creates a new `/opt/harbor`:

```console
$ sudo tar xzvf harbor-offline-installer-v2.16.0-amd64.tgz -C /opt
```

Migrate the old configuration file in place:

```console
$ sudo docker run -it --rm -v /:/hostfs goharbor/prepare:v2.16.0 migrate -i /backup/harbor/harbor.yml
```

Copy the migrated `harbor.yml` into the new install directory:

```console
$ sudo cp /backup/harbor/harbor.yml /opt/harbor/harbor.yml
```

Change to the new install directory:

```console
$ cd /opt/harbor
```

Run the installer as before:

```console
$ sudo ./install.sh --with-trivy
```

A failed schema migration shows in `core.log`. Harbor does not support downgrades, so the rollback is: stop the new instance with `docker compose -f /opt/harbor/docker-compose.yml down`, remove `/opt/harbor`, move `/backup/harbor` back to `/opt/harbor`, restore `/backup/database` to `/data/database`, and run the old `install.sh` from `/opt/harbor`.

## TLS and a Private CA

With Harbor installed, give it a certificate that every client trusts before anyone pushes to it. Harbor must run on HTTPS: Docker refuses plain HTTP unless each daemon is told otherwise, and the token service embeds the hostname. A private CA works as long as every client trusts it. Create the CA and a server certificate as [the TLS Certificates manual](/docs/tls_certificates/) shows under A Minimal Private CA. Harbor's requirements on the result:

- The subject alternative name (SAN) list holds every name clients use, such as `registry.example.test`. Clients check the SAN list, not the common name.
- If an intermediate CA signed the server certificate, the server file holds the leaf followed by the intermediate, so Harbor serves the chain.

Append the intermediate to the server certificate:

```console
$ cat intermediate.crt >> registry.example.test.crt
```

On a compose host, point `harbor.yml` at the pair (`https.certificate` and `https.private_key`) and apply it with the steps in [Reconfigure a Single-Host Install](#reconfigure-a-single-host-install). On the chart, create the Secret the values file names:

```console
$ kubectl -n harbor create secret tls harbor-tls --cert=registry.example.test.crt --key=registry.example.test.key
```

Each client trusts the CA per registry host, in its own place. Docker reads `/etc/docker/certs.d/<host>[:<port>]/ca.crt`; the directory name carries the port only when the registry is not on 443. Create the directory:

```console
$ sudo mkdir -p /etc/docker/certs.d/registry.example.test
```

Copy the CA into it:

```console
$ sudo cp ca.crt /etc/docker/certs.d/registry.example.test/ca.crt
```

Podman, Skopeo, Buildah, and CRI-O read `/etc/containers/certs.d/<host>[:<port>]/ca.crt` (rootless: `$HOME/.config/containers/certs.d/`):

```console
$ sudo install -D -m 0644 ca.crt /etc/containers/certs.d/registry.example.test/ca.crt
```

containerd reads the `ca` field of `/etc/containerd/certs.d/<host>/hosts.toml`:

```toml
server = "https://registry.example.test"

[host."https://registry.example.test"]
  capabilities = ["pull", "resolve", "push"]
  ca = "/etc/containerd/certs.d/registry.example.test/ca.crt"
```

Helm has no per-host trust directory; pass the CA when you log in, or trust it at the OS level:

```console
$ helm registry login registry.example.test --ca-file ca.crt
```

Some systems need the CA in the OS trust store before the Docker daemon trusts it. On Debian and Ubuntu, copy it in:

```console
$ sudo cp ca.crt /usr/local/share/ca-certificates/example-root-ca.crt
```

Rebuild the Debian or Ubuntu trust store:

```console
$ sudo update-ca-certificates
```

On the Red Hat family, copy it in:

```console
$ sudo cp ca.crt /etc/pki/ca-trust/source/anchors/example-root-ca.crt
```

Rebuild the Red Hat trust store:

```console
$ sudo update-ca-trust
```

Harbor itself needs the CA when it talks to other systems that use it: an OIDC provider (clear Verify Certificate only as a last resort), a replication endpoint (`ca_certificate` on the endpoint, or `insecure: true` in a lab), and Trivy (the `trust-certificates` directory from [Feed the Scanner on a Disconnected Host](#feed-the-scanner-on-a-disconnected-host)).

## Authentication With OIDC

Decide how people sign in before you create users, because Harbor stops you from changing it later. Harbor authenticates people against its own database, an LDAP (Lightweight Directory Access Protocol) directory, UAA (the Cloud Foundry User Account and Authentication server), or an OIDC (OpenID Connect) single sign-on (SSO) provider such as Keycloak ([the Keycloak manual](/docs/keycloak/)), Okta, or Dex. You can switch from database to OIDC only while `admin` is the only local user; once other users exist, the mode is locked.

Register Harbor as a client at the provider with the redirect URI `https://registry.example.test/c/oidc/callback` (also shown at the bottom of Harbor's Authentication page). Then set the mode and provider:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/configurations -d '{"auth_mode":"oidc_auth","oidc_name":"sso","oidc_endpoint":"https://sso.example.test/realms/platform","oidc_client_id":"harbor","oidc_client_secret":"<client-secret>","oidc_scope":"openid,profile,email,offline_access","oidc_verify_cert":"true","oidc_auto_onboard":"true","oidc_user_claim":"preferred_username","oidc_groups_claim":"groups","oidc_admin_group":"harbor-admins"}'
```

The fields, in the order the portal shows them:

| Field | Meaning |
| --- | --- |
| `oidc_name` | Label on the login button |
| `oidc_endpoint` | Issuer URL; Harbor appends the well-known discovery path |
| `oidc_scope` | Must include `openid`; usually `profile` and `email`; `offline_access` for refresh tokens |
| `oidc_groups_claim` | ID-token claim that carries group names |
| `oidc_admin_group` | The one group whose members become Harbor administrators |
| `oidc_auto_onboard` | Create the Harbor user on first login, named from `oidc_user_claim` |
| `oidc_group_filter` | Regular expression that narrows which groups Harbor imports |
| `oidc_logout` | End the provider session on Harbor logout |
| `primary_auth_mode` | Make OIDC the default button; `/account/sign-in` still reaches the local `admin` |

Read the configuration back to confirm:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/configurations
```

OIDC users cannot `docker login` with their SSO password, because Docker and Helm cannot follow the browser redirect. Each user opens User Profile in the portal, copies the CLI secret, and uses it as the password. One secret exists per user, and generating a new one invalidates the old. The secret is tied to the user's ID token (the identity token the provider issues at login) and survives token refresh, so without `offline_access` it stops working when the token expires and the user must log in through the browser again:

```console
$ docker login registry.example.test -u <username> --password-stdin < cli-secret.txt
```

Groups map to project members with a role, so a provider group can be Developer in one project and Guest in another. When people join or leave, you change the group at the provider, not Harbor. Robot accounts, the credentials for pipelines described in the next section, are unaffected by the authentication mode; CI keeps using them.

## Projects and Robot Accounts

With Harbor running and sign-in decided, the next job is to give each team a project and each pipeline a credential. A project is the unit of access control and policy. This manual shows each task as a call to Harbor's REST API with `curl`, so you can script it; every call matches an action in the web portal, and [Script Harbor Through the API](#script-harbor-through-the-api) explains the conventions. Harbor creates one public project, `library`, at install. Any user can create projects until you set `project_creation_restriction` to `adminonly`.

Create a private project with a 100 GiB quota (`storage_limit` is in bytes, and `-1` means unlimited):

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X POST https://registry.example.test/api/v2.0/projects -d '{"project_name":"team","metadata":{"public":"false"},"storage_limit":107374182400}'
```

Restrict project creation to administrators:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/configurations -d '{"project_creation_restriction":"adminonly"}'
```

Members hold one of five built-in roles: Project Admin, Maintainer, Developer, Guest, or Limited Guest. Developer and above can push; Guest can pull; Limited Guest can pull but cannot see the project's members or logs. From v2.16.0 an administrator can also define custom project roles (Administration, Roles) that combine individual resource and action permissions, which project administrators then assign on the Members tab.

A **robot account** is a non-human credential with an explicit permission list and an expiry. Project robots are named `robot$<project>+<name>`; system robots, which can span projects, are named `robot$<name>`. The `robot$` prefix is the `robot_name_prefix` setting, and robots expire after 30 days by default (`robot_token_duration`). Harbor does not store the secret: copy it when the robot is created, or refresh it later.

Create a project robot that can push and pull for 90 days. Push always requires pull:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X POST https://registry.example.test/api/v2.0/robots -d '{"name":"ci-push","description":"CI pushes to team","level":"project","duration":90,"permissions":[{"kind":"project","namespace":"team","access":[{"resource":"repository","action":"pull"},{"resource":"repository","action":"push"}]}]}'
```

The response carries `name` (`robot$team+ci-push`) and `secret`. Save the secret to a file and use the pair as a username and password; quote the name, because `$` is special to the shell:

```console
$ docker login registry.example.test -u 'robot$team+ci-push' --password-stdin < secret.txt
```

List robots:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/robots
```

Delete one by ID. Deletion stops any new authentication with the robot's secret, so update any pipeline that uses it first. Registry bearer tokens already issued to the robot stay usable until they expire (`token_expiration`, 30 minutes by default). For a compromised robot, include that lifetime in containment, and check access both with a fresh login and from an existing session:

```console
$ curl -u admin:<password> -X DELETE https://registry.example.test/api/v2.0/robots/<robot-id>
```

Set `duration` to `-1` for a robot that never expires. Never grant CI the Update Project Member permission (it lets a robot promote itself to Project Admin) or the Tag Retention permissions (they let it delete artifacts indirectly).

## Push and Pull

With a project and a credential in place, push the first image. Every reference has the shape `<host>/<project>/<repository>:<tag>`. The project must exist before the push; Harbor does not create projects on push, and you cannot push into a proxy cache project (a read-only mirror of another registry, see [Replication and Proxy Cache](#replication-and-proxy-cache)).

Log in with a user or robot account:

```console
$ docker login registry.example.test
```

Tag a local image into a project:

```console
$ docker tag app:1.4.2 registry.example.test/team/app:1.4.2
```

Push it:

```console
$ docker push registry.example.test/team/app:1.4.2
```

Pull it back on another host:

```console
$ docker pull registry.example.test/team/app:1.4.2
```

Podman uses the same references and credentials. Log in:

```console
$ podman login registry.example.test
```

Push a local image under its Harbor name:

```console
$ podman push app:1.4.2 registry.example.test/team/app:1.4.2
```

Helm charts travel as OCI artifacts too (Helm 3.8.0 or later). Log in to the registry:

```console
$ helm registry login registry.example.test
```

Push a packaged chart into a project:

```console
$ helm push app-1.4.2.tgz oci://registry.example.test/team
```

Install straight from the registry:

```console
$ helm install app oci://registry.example.test/team/app --version 1.4.2
```

Users who sign in through OIDC cannot type their identity-provider password into `docker login`; they use a CLI secret instead (see [Authentication With OIDC](#authentication-with-oidc)).

When Harbor runs on plain HTTP in a lab (never in production), the clients must be told. Docker reads the list from `/etc/docker/daemon.json` and needs a restart afterward:

```json
{
  "insecure-registries": ["registry.example.test"]
}
```

Podman keeps the same fact in `/etc/containers/registries.conf`:

```toml
[[registry]]
location = "registry.example.test"
insecure = true
```

## Tags, Digests, and Immutability

Once images flow in, decide which references can change. Tags are convenient but risky: anyone with push rights can move one. By default, pushing an existing tag moves it to the new artifact and leaves the old one untagged but still pullable by digest. Removing a tag never removes the artifact; deleting an artifact removes its manifest and every tag on it.

Read the digest behind a tag without pulling the layers (crane is a small registry CLI from the go-containerregistry project):

```console
$ crane digest registry.example.test/team/app:1.4.2
```

Pull by digest, which is the only reference a deployment should carry:

```console
$ docker pull registry.example.test/team/app@sha256:<digest>
```

List the artifacts of a repository with their tags and digests:

```console
$ curl -s -u admin:<password> 'https://registry.example.test/api/v2.0/projects/team/repositories/app/artifacts?with_tag=true'
```

An **immutability rule** freezes matching tags in a project: the tag cannot be deleted, re-pushed, retagged over, or overwritten by replication, and the artifact it points at cannot be deleted. Rules live under the project's Policy tab, Tag Immutability; a project holds at most 15, and they combine with OR. Each rule has a repository pattern and a tag pattern, each a comma-separated list in `matching` or `excluding` mode, in doublestar syntax: `*` matches within one path segment, `**` crosses segments, and `{a,b}` lists alternatives.

Two rules cover most teams. Freeze every release tag:

```text
Repositories: matching **
Tags:         matching v*
```

Freeze everything except moving tags:

```text
Repositories: matching **
Tags:         excluding latest,nightly,rc*
```

List a project's immutability rules:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/projects/team/immutabletagrules
```

:::note
Immutability protects tags, not digests. If `v1` and `v2` point at the same digest and only `v1` is immutable, `v2` can still be removed. Untagged artifacts are never immutable.
:::

A **retention rule** is the opposite policy: it deletes artifacts the project no longer needs. Each rule keeps the N most recently pushed or pulled artifacts, those pushed or pulled in the last N days, or everything, scoped by repository and tag patterns, with an option to include untagged artifacts. Up to 15 rules per project combine with OR, one schedule covers them all, and an artifact survives if any of its tags matches a rule. Retention deletes manifests; the disk space comes back only after garbage collection (see [Garbage Collection and Quotas](#garbage-collection-and-quotas)).

:::caution
Retention cannot be undone. Run Dry Run from the project's Tag Retention tab and read the log before Run Now, and before saving a schedule.
:::

To copy an artifact to another project without re-pushing the layers, use the portal's Actions, Copy. Guest in the source and Developer in the destination are enough; signatures and SBOMs attached to it travel with it, and the destination project's quota grows by the artifact's size.

## Replication and Proxy Cache

Replication and proxy cache are how images reach a Harbor that builds nothing itself, such as a site registry or the far side of a one-way link. **Replication** copies artifacts between Harbor and another registry, in push mode (Harbor sends) or pull mode (Harbor fetches). Replication between Harbor instances on different versions is not supported, so upgrade both ends together.

Register the remote registry first (Administration, Registries). Each endpoint has a provider type, a URL, a credential, and a Verify Remote Cert setting; the portal's Test Connection button (or `POST /registries/ping` with the same body) checks it before you save:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X POST https://registry.example.test/api/v2.0/registries -d '{"name":"site-b","type":"harbor","url":"https://registry-b.example.test","insecure":false,"credential":{"type":"basic","access_key":"robot$promote","access_secret":"<secret>"}}'
```

Providers include another Harbor, Docker Hub, a plain Distribution registry, the major cloud registries, GitHub Container Registry, Quay, Artifactory, and GitLab. A Harbor endpoint takes a user or robot with write access to the destination project. From v2.15.0 an endpoint can carry its own CA (`ca_certificate`) for a remote with a private certificate.

A rule names the direction, a source filter, a destination, a trigger, and options. Filters match on name, tag, label, and resource type, with the same doublestar syntax as immutability. The destination namespace defaults to the source project, and `dest_namespace_replace_count` sets how many leading path segments to flatten (1 by default; `-1` flattens everything). Triggers are `manual`, `scheduled` (a cron expression in `trigger_settings.cron`), or `event_based`, which fires on push and retag and, with `replicate_deletion`, mirrors deletions.

Create a manual push rule that promotes release tags to site B:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X POST https://registry.example.test/api/v2.0/replication/policies -d '{"name":"promote-team-to-site-b","dest_registry":{"id":<registry-id>},"dest_namespace":"team","dest_namespace_replace_count":1,"filters":[{"type":"name","value":"team/**"},{"type":"tag","value":"v*","decoration":"matches"}],"trigger":{"type":"manual"},"override":true,"enabled":true}'
```

Start it:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X POST https://registry.example.test/api/v2.0/replication/executions -d '{"policy_id":<policy-id>}'
```

Watch its executions:

```console
$ curl -s -u admin:<password> 'https://registry.example.test/api/v2.0/replication/executions?policy_id=<policy-id>'
```

List the tasks of one execution:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/replication/executions/<execution-id>/tasks
```

Four rule options matter most: `speed` caps each task in KB/s (`-1` is unlimited), `override` replaces same-named artifacts at the destination, `copy_by_chunk` moves blobs in chunks (Harbor to Harbor), and `single_active_replication` skips a run while the previous one is still going. Cosign signatures that match the filter replicate with their subject, and Harbor to Harbor keeps the link between them; other destinations receive them as separate artifacts. Only manual and scheduled triggers carry signatures.

A **proxy cache project** is a project bound to a registry endpoint. A pull for an image the project does not hold fetches it from upstream, serves it, and caches it; later pulls check the upstream manifest with a HEAD request and serve the cache when nothing changed or the upstream is unreachable. Harbor creates a seven-day retention policy on each new proxy cache project, and you cannot push into one. Any user who can pull from the project can pull anything the endpoint's credential can see.

Create one by naming the registry endpoint:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X POST https://registry.example.test/api/v2.0/projects -d '{"project_name":"dockerhub","registry_id":<registry-id>,"metadata":{"public":"true"}}'
```

Pull through it by prefixing the upstream path with `<host>/<proxy-project>/`; official Docker Hub images live under `library/`:

```console
$ docker pull registry.example.test/dockerhub/library/alpine:3.20
```

To send every Docker Hub pull on a Kubernetes node through the cache, give containerd a `hosts.toml` for `docker.io` ([the containerd manual](/docs/containerd/) covers enabling `config_path`). Create `/etc/containerd/certs.d/docker.io/hosts.toml`:

```toml
server = "https://registry-1.docker.io"

[host."https://registry.example.test/v2/dockerhub"]
  capabilities = ["pull", "resolve"]
  override_path = true
```

Podman and CRI-O take the equivalent mirror in `/etc/containers/registries.conf`:

```toml
[[registry]]
prefix = "docker.io"
location = "docker.io"

[[registry.mirror]]
location = "registry.example.test/dockerhub"
```

Proxy cache projects take extra metadata beyond the bandwidth limit `proxy_speed_kb`: `max_upstream_conn` caps concurrent upstream connections (v2.15.0 and later), `proxy_cache_local_on_not_found` keeps serving an image the upstream has removed (v2.15.1 and later), and v2.16.0 adds `proxy_cache_filter_pattern` (proxy only matching repositories) and `proxy_referrer_api` (forward OCI 1.1 referrer queries upstream, so signatures and SBOMs attached upstream resolve through the cache).

## Vulnerability Scanning With Trivy

Harbor scans what it stores through a pluggable scanner; Trivy is the default, installed with `--with-trivy` or `trivy.enabled: true` in the chart. This section covers Harbor's side: scan triggers, the pull-blocking policy, and feeding the scanner offline. For Trivy itself (what it detects, severities, ignore files), see [the Trivy manual](/docs/trivy/). Other scanners attach under Administration, Interrogation Services, Scanners, where one is marked default.

The adapter downloads its vulnerability database from `ghcr.io/aquasecurity/trivy-db` and the Java index from `ghcr.io/aquasecurity/trivy-java-db`. If anonymous downloads hit rate limits, set `trivy.github_token` (chart: `trivy.gitHubToken`).

Scan one artifact:

```console
$ curl -u admin:<password> -X POST https://registry.example.test/api/v2.0/projects/team/repositories/app/artifacts/1.4.2/scan
```

Read the report once the status is `Complete`:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/projects/team/repositories/app/artifacts/1.4.2/additions/vulnerabilities
```

Scan status moves through `Not Scanned`, `Queued`, `Scanning`, and `Complete`; a failure shows as `View log` and an unsupported media type as `Unsupported`.

Scan All (Administration, Interrogation Services, Vulnerability) scans every artifact in every project and puts a heavy load on the scanner and the registry; schedule it `Hourly`, `Daily`, `Weekly`, or `Custom` with a cron expression. Per project, Automatically Scan Images on Push scans each new artifact as it arrives.

Prevent Vulnerable Images From Running is the project policy that turns a report into a block: a pull of an artifact whose worst finding is at or above the chosen severity (`low`, `medium`, `high`, or `critical`) fails. Image indexes (one tag that holds an image for each CPU architecture) are judged per platform, so an arm64 pull is not blocked by amd64 findings. The CVE allowlist exempts named CVE IDs (Common Vulnerabilities and Exposures identifiers, in the form `CVE-<year>-<number>`); the system allowlist (Configuration, Security) applies to every project unless a project switches to its own, optionally with an expiry.

Turn on scan on push and a `high` block for one project:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/projects/team -d '{"metadata":{"auto_scan":"true","prevent_vul":"true","severity":"high"}}'
```

SBOM generation (v2.11 and later) uses the same scanner: `auto_sbom_generation` in the project metadata produces an SPDX document (a standard SBOM format) for each new artifact, stored as an accessory beside it.

### Feed the Scanner on a Disconnected Host

On a disconnected host the adapter cannot fetch its databases, so you carry them. Download `trivy.db`, `metadata.json`, and `trivy-java.db` on a connected machine as [the Trivy manual](/docs/trivy/) describes under Mirror the Databases Into an Airgap. The compose install mounts `<data_volume>/trivy-adapter/trivy` at `/home/scanner/.cache/trivy` inside the adapter, so the files go to `/data/trivy-adapter/trivy/db/` and `/data/trivy-adapter/trivy/java-db/`, with the same ownership as the files already there. Then tell the scanner to stop looking for updates in `harbor.yml`:

```yaml
trivy:
  skip_update: true
  skip_java_db_update: true
  offline_scan: true
```

The chart spells the same keys `trivy.skipUpdate`, `trivy.skipJavaDBUpdate`, and `trivy.offlineScan`. Apply with `prepare --with-trivy` and `docker compose up -d` (or `helm upgrade`), and repeat the copy every time you refresh the database. A stale database does not know recent vulnerabilities, so a clean report from it proves nothing.

The adapter must also trust the certificate of the registry it scans. If Harbor's certificate comes from a private CA, put the CA file in `common/config/shared/trust-certificates/` on the compose host (mounted at `/harbor_cust_cert`) and restart the adapter:

```console
$ sudo docker restart trivy-adapter
```

## Signing and Enforcement

Harbor does not sign anything itself. It stores signatures that Cosign or Notation push, shows them beside the artifact, and can refuse to serve an unsigned artifact. [The Cosign manual](/docs/cosign/) covers keys, keyless signing, and verification; this section covers what Harbor does with the result.

Harbor stores a signature as an **accessory**: an artifact attached to its subject, listed under it in the portal and in the `accessories` API, kept and deleted with it, and copied with it on replication between Harbor instances.

Sign by digest, never by tag, because a tag can move after you sign:

```console
$ cosign sign --key cosign.key registry.example.test/team/app@sha256:<digest>
```

List the accessories Harbor recorded for that artifact:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/projects/team/repositories/app/artifacts/sha256:<digest>/accessories
```

Cosign v3 attaches signatures as Sigstore bundles through the OCI 1.1 referrers API (the registry call that lists every artifact attached to another artifact) instead of the older `.sig` tag. Harbor recognizes those bundles from v2.15.0. As of v2.16.0 it classifies every Sigstore bundle as a Cosign signature, including attestations made with `cosign attest` (tracked in goharbor/harbor issue 24527), so an artifact that carries only an attestation shows as signed and passes the Cosign enforcement below. Keep verifying identities with `cosign verify` or an admission policy ([the Kyverno manual](/docs/kyverno/)) rather than trusting the signed status in the portal alone.

Notation, the Notary Project's signing CLI, signs with an X.509 certificate and verifies against a trust policy. Harbor stores Notation signatures as accessories in the same way. Sign by digest, authenticating with `NOTATION_USERNAME` and `NOTATION_PASSWORD` or a prior `notation login`:

```console
$ notation sign registry.example.test/team/app@sha256:<digest>
```

Verify it against a trust policy you imported with `notation policy import`:

```console
$ notation verify registry.example.test/team/app@sha256:<digest>
```

Enforce signing per project in the Configuration tab: check Cosign, Notation, or both. With both checked, an artifact needs both kinds of signature to be pulled. The API keys are `enable_content_trust_cosign` for Cosign and `enable_content_trust` for Notation:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/projects/team -d '{"metadata":{"enable_content_trust_cosign":"true"}}'
```

Garbage collection never removes a signature on its own; it goes when its subject goes. Harbor does not support `cosign clean`. Harbor does not scan signatures, and event-based replication does not carry them: use manual or scheduled triggers for signed projects.

## Garbage Collection and Quotas

Deleting an artifact or a tag frees nothing on disk. **Garbage collection** (GC) removes blobs that no manifest references, and can delete untagged artifacts first. It runs without blocking pushes or pulls, skips blobs uploaded in the last two hours, and can be started at most once per minute. Everything is under Administration, Clean Up, Garbage Collection.

Preview what a run would remove and how much space it would free:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X POST https://registry.example.test/api/v2.0/system/gc/schedule -d '{"schedule":{"type":"Manual"},"parameters":{"delete_untagged":true,"dry_run":true,"workers":1}}'
```

Run it for real. This permanently deletes what the dry run listed, so read that run's log first:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X POST https://registry.example.test/api/v2.0/system/gc/schedule -d '{"schedule":{"type":"Manual"},"parameters":{"delete_untagged":true,"dry_run":false,"workers":1}}'
```

List past runs:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/system/gc
```

Read the log of one run:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/system/gc/<gc-id>/log
```

Set a weekly schedule. Schedule types are `Hourly`, `Daily`, `Weekly`, or `Custom` with a six-field cron expression that starts with seconds:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/system/gc/schedule -d '{"schedule":{"type":"Weekly","cron":"0 0 0 * * 6"},"parameters":{"delete_untagged":true,"dry_run":false,"workers":1}}'
```

:::caution
`delete_untagged` removes every untagged artifact, including the previous digest of each tag you re-pushed and any artifact a deployment still references by digest. A retention keep rule governs retention jobs only; GC does not consult it, so it does not exempt an untagged artifact from this option. Disable untagged deletion while required digests remain untagged, or tag them (with a tag immutability rule that protects the tag) before you enable it. Dry run first, and check the dry-run output against your deployed and rollback digests. Stopping a running GC does not restore what it already removed.
:::

A **quota** caps the storage a project may use. The default for new projects is set in Administration, Project Quotas (`-1` is unlimited); a per-project value overrides it. Usage counts a blob once per project, so a layer shared by two projects counts in both and the total can exceed real disk use. When a push would cross the limit, Harbor rejects the manifest upload and the client reports the quota error; with concurrent pushes, the rejection lands on whichever manifest arrives last.

List quotas and their usage:

```console
$ curl -s -u admin:<password> 'https://registry.example.test/api/v2.0/quotas?reference=project'
```

Change one project's quota (`hard.storage` in bytes):

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/quotas/<quota-id> -d '{"hard":{"storage":214748364800}}'
```

Audit logs grow without bound too. Administration, Clean Up, Log Rotation purges records older than a set number of hours or days by event type, on the same schedule types, with Dry Run and Purge Now. If you need the records for compliance, forward them to syslog first with `audit_log_forward_endpoint`; the compose install's local endpoint is `harbor-log:10514`.

## Backup and Restore

Harbor's state is three things: the PostgreSQL database (projects, users, robots, policies, scan results, and the map of tags to digests), the registry storage (blobs and manifests under `/data/registry` or your object store), and the configuration (`harbor.yml` or the chart values). The cache can be lost; sessions and in-flight jobs go with it. A backup that misses the database leaves blobs nobody can name; one that misses the registry leaves names for blobs nobody has. [The Backup and Recovery manual](/docs/backup_recovery/) covers testing restores in general.

Put Harbor in read-only mode first so the database and the blobs agree. Pulls continue; pushes and deletes fail with `The system is in read-only mode. Any modification is prohibited.`:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/configurations -d '{"read_only":"true"}'
```

On a compose host, these steps use `/opt/harbor` for the install directory, `/data` for `data_volume` and `/backup` for the backup location, as in [Upgrade a Single-Host Install](#upgrade-a-single-host-install). Stop the containers to get a consistent copy of the database:

```console
$ sudo docker compose -f /opt/harbor/docker-compose.yml down
```

With the containers stopped, copy the install directory:

```console
$ sudo cp -a /opt/harbor /backup/harbor
```

Copy the whole data volume:

```console
$ sudo cp -a /data /backup/data
```

Start again:

```console
$ sudo docker compose -f /opt/harbor/docker-compose.yml up -d
```

Leave read-only mode:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/configurations -d '{"read_only":"false"}'
```

Restore follows the upgrade rollback procedure: stop the instance with `docker compose -f /opt/harbor/docker-compose.yml down`, remove the broken `/opt/harbor`, copy `/backup/harbor` and `/backup/data` back to `/opt/harbor` and `/data`, and run `./install.sh` from `/opt/harbor`. Restore a database only into the Harbor release that wrote it; schema migrations run forward, never back.

On Kubernetes, Harbor documents backup with Velero ([the Velero manual](/docs/velero/)). Exclude the cache from the backup; the names below are the chart defaults for a release called `harbor`. Label the cache pod:

```console
$ kubectl -n harbor label pod/harbor-redis-0 velero.io/exclude-from-backup=true
```

Label its volume claim:

```console
$ kubectl -n harbor label pvc/data-harbor-redis-0 velero.io/exclude-from-backup=true
```

Label the volume behind the claim:

```console
$ kubectl label pv/$(kubectl -n harbor get pvc data-harbor-redis-0 --template={{.spec.volumeName}}) velero.io/exclude-from-backup=true
```

Back up the namespace with volume snapshots (or `--default-volumes-to-fs-backup` where there is no snapshot driver):

```console
$ velero backup create harbor-backup --include-namespaces harbor --snapshot-volumes --wait
```

Restore it:

```console
$ velero restore create harbor-restore --from-backup harbor-backup --wait
```

The restored instance comes back in read-only mode; turn it off as above. The Velero path covers only the chart's internal database and volumes, not an external PostgreSQL or object store, and the result is crash-consistent (equal to a copy taken at a sudden power loss): replication, GC, or scan jobs that were running may sit `In Progress` and must be stopped from the Job Service Dashboard. The registry purges stale uploads every 168 hours by default, and a backup taken during a purge can fail to restore cleanly.

## Script Harbor Through the API

Everything in the portal is a call to `/api/v2.0/`, with basic authentication for users and robots, so every task in this manual can be scripted. Passing `-u admin:<password>` on the command line leaves the password in your shell history; in scripts, use a robot account with only the permissions the script needs. The interactive explorer at `https://registry.example.test/devcenter-api-2.0` runs calls as the signed-in user, and the full specification is `api/v2.0/swagger.yaml` in the source tree. Earlier sections show the calls for each task; the calls below show the state of the whole instance.

Liveness, with no credentials; it answers `Pong`:

```console
$ curl -s https://registry.example.test/api/v2.0/ping
```

Instance counters (projects, repositories, storage):

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/statistics
```

Free and total capacity of the data volume:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/systeminfo/volumes
```

Delete a tag without touching the artifact:

```console
$ curl -u admin:<password> -X DELETE https://registry.example.test/api/v2.0/projects/team/repositories/app/artifacts/sha256:<digest>/tags/nightly
```

Audit log, filtered to deletions:

```console
$ curl -s -u admin:<password> 'https://registry.example.test/api/v2.0/audit-logs?q=operation%3Ddelete&page_size=50'
```

Three API details cause most scripting errors. A repository name that contains a slash must be URL-encoded twice when it appears in the path, so `tools/app` becomes `tools%252Fapp`. List calls return 10 items by default; pass `page_size` and follow the `Link` header or `X-Total-Count`. Booleans and numbers in `configurations` and project `metadata` are often quoted strings; the API accepts both.

## Failure Modes and Fixes

Each entry is named for the symptom you see. It gives the likely causes in order, the command that tells them apart, and the fix. If you do not know which component failed, start with [Harbor Reports Unhealthy or the Portal Does Not Load](#harbor-reports-unhealthy-or-the-portal-does-not-load).

### Pods Stay Pending After the Helm Install

Symptom: `kubectl get pods -n harbor` shows one or more pods stuck `Pending` after `helm install` or `helm upgrade`.

The chart's PersistentVolumeClaims (PVCs, the requests for storage) are the usual cause: no default StorageClass, a `storageClass` you named that does not exist, or a size the backing storage cannot grant. Read the reason:

```console
$ kubectl -n harbor describe pvc
```

The fix depends on the claim's state, because Kubernetes does not let an update change an existing claim's storage class, and `helm upgrade` does not get around that:

- **The named StorageClass is missing.** Create the intended class, or correct the class in your values file so new claims use it.
- **An unbound claim from a failed first install names the wrong class.** Confirm that it is `Pending`, has no bound volume and holds no data. Then delete that claim, correct the values file, and run `helm upgrade` so the chart creates it again. A claim from a StatefulSet's volume template is recreated only after you also delete and recreate that StatefulSet with the corrected template.
- **A bound claim names the wrong class.** Plan a storage migration to a new claim; do not delete a bound claim to fix a typo.
- **The size is wrong.** A larger size works only when the StorageClass sets `allowVolumeExpansion: true`. Kubernetes rejects a smaller size.

### Harbor Reports Unhealthy or the Portal Does Not Load

Symptom: the health check reports `unhealthy`, the portal shows an error page, or every client call fails at once.

The health check reports `healthy` only when every component is healthy. A failed core, database, or registry stops every client call; a failed scanner stops only scans. Ask Harbor which component failed; the response lists each component with its status and, for a failed one, an `error` field:

```console
$ curl -s https://registry.example.test/api/v2.0/health
```

On a compose host, find containers that are restarting or exited:

```console
$ sudo docker compose ps
```

Read the log of the failed component, named after it under `/var/log/harbor/` (here, core):

```console
$ sudo tail -n 200 /var/log/harbor/core.log
```

On Kubernetes, find the pod that is not `Running`:

```console
$ kubectl -n harbor get pods
```

Read the core log. For a release called `harbor`, the chart names the core deployment `harbor-core`; for another failed pod, use the name from the list:

```console
$ kubectl -n harbor logs deploy/harbor-core
```

The usual causes, in order: the database or cache is down or unreachable, so core cannot start; the disk is full ([Disk Full](#disk-full)); or a hand edit under `common/config/` broke a component (run `prepare` to regenerate those files from `harbor.yml`). Fix the failed component first; the others recover when it does.

### Pull Fails With 401 Unauthorized

Symptom: `docker pull` or a Kubernetes node reports `unauthorized`, or a token request returns 401 for an image that exists.

Work through the causes in order. Confirm the project is public, or that the identity is a member:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/projects/team
```

Check the robot: disabled, expired, or missing `pull`. Robots expire after 30 days by default, and an expired one fails exactly like a wrong password:

```console
$ curl -s -u admin:<password> 'https://registry.example.test/api/v2.0/robots?q=name%3Dteam%2Bci-push'
```

Test the credential itself the way `docker login` does: request a token with no scope. A valid robot gets `200`. A wrong secret, a name without the `robot$` prefix, or a disabled or expired robot gets `401`:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' -u 'robot$team+ci-push:<secret>' 'https://registry.example.test/service/token?service=harbor-registry'
```

If the token request returns `200` and the pull still fails, the credential works and the robot lacks `pull` on that repository; fix its permissions. Do not test a robot with `/api/v2.0/users/current`: that endpoint answers only for users, and returns a precondition error for every robot, even a valid one.

Then check the name. When a client reaches Harbor by another name or port, the pull can fail because the certificate's SAN list does not hold that name, because the token realm Harbor advertises in its `WWW-Authenticate` challenge points to an address the client cannot reach, or because the client does not find the credentials it stored for the other name. Compare the name the client uses with the certificate SANs, the advertised realm and the `external_url` field. Read the configured URL:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/systeminfo
```

Read the challenge the client actually receives, including the advertised realm:

```console
$ curl -s -o /dev/null -D - https://registry.example.test/v2/
```

Kubernetes `imagePullSecrets` hold the registry name too, and it must match exactly. If an OIDC user is pulling, their CLI secret may have expired with the ID token; a new browser login makes it valid again.

### Certificate Errors on Pull

Symptom: `x509: certificate signed by unknown authority`, `certificate is valid for <other-name>`, or `tls: failed to verify certificate`.

Read what Harbor serves, including the issuer and the SAN list:

```console
$ openssl s_client -connect registry.example.test:443 -servername registry.example.test -showcerts </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -ext subjectAltName
```

An unknown authority means the client lacks the CA in the right place for that tool ([TLS and a Private CA](#tls-and-a-private-ca)). A wrong-name error means the SAN list omits the name the client used; reissue the certificate with every name, then run `prepare` again on a compose host or replace the `harbor-tls` Secret on the chart. An error on some clients but not others usually means Harbor serves only the leaf; append the intermediate to the certificate file. After placing a new CA on a Docker host, restart the daemon if it does not pick up the `certs.d` entry:

```console
$ sudo systemctl restart docker
```

Harbor hits the same error outward when an endpoint it calls presents a private certificate; see the end of [TLS and a Private CA](#tls-and-a-private-ca).

### Login Fails With Server Gave HTTP Response to HTTPS Client

Symptom: `docker login` or `docker pull` fails with `http: server gave HTTP response to HTTPS client`.

The client speaks HTTPS, but Harbor answers on plain HTTP. Either Harbor runs without TLS, or the client reached a port that serves HTTP. Check whether the port answers HTTPS; a working port prints `Pong`:

```console
$ curl -s https://registry.example.test/api/v2.0/ping
```

If this fails with a TLS error and the same URL with `http://` prints `Pong`, Harbor has no certificate on that port. The fix is a certificate ([TLS and a Private CA](#tls-and-a-private-ca)). In a lab only, list the registry as insecure on each client instead, as [Push and Pull](#push-and-pull) shows for Docker and Podman.

### Push Fails With 413 or Blob Unknown

Symptom: a push fails on a large layer with `413 Request Entity Too Large`, or uploads every layer and then fails with `blob unknown` or `blob upload unknown`.

Harbor's own nginx sets `client_max_body_size 0`, so a 413 comes from something in front of it: an ingress controller, a load balancer, or a corporate proxy. On the chart, confirm the body-size annotation survived your values:

```console
$ kubectl -n harbor get ingress -o yaml | grep proxy-body-size
```

On a compose host behind your own reverse proxy, set an unlimited body size there. If that proxy already sets `X-Forwarded-Proto`, remove the `proxy_set_header X-Forwarded-Proto $scheme;` lines from `common/config/nginx/nginx.conf` in the `/`, `/v2/`, and `/service/` locations, and re-apply the change after every `prepare`.

`blob unknown` after the layers uploaded means the registry lost the upload session or the blob between calls. Read the registry log for the request IDs:

```console
$ sudo tail -n 200 /var/log/harbor/registry.log
```

The usual causes: a load balancer spreading one push across registry replicas without shared storage (fix the storage, not the balancer); a quota rejection at manifest time, which the client reports as the project exceeding its quota (raise the quota or run GC); or a GC that removed blobs from a push that stalled for more than two hours (retry the push). Check quota usage:

```console
$ curl -s -u admin:<password> 'https://registry.example.test/api/v2.0/quotas?reference=project'
```

Check recent GC runs:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/system/gc
```

### Push or Delete Fails With Read-Only Mode

Symptom: pulls work, but every push or delete fails with `The system is in read-only mode. Any modification is prohibited.`

Harbor is still in read-only mode. The two usual causes are a backup that set it and never cleared it, and a Velero restore, which brings Harbor back in read-only mode on purpose. Confirm it; `read_only` is `true`:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/systeminfo
```

If no backup is running, turn it off:

```console
$ curl -u admin:<password> -H 'Content-Type: application/json' -X PUT https://registry.example.test/api/v2.0/configurations -d '{"read_only":"false"}'
```

### Scans Stuck in Queued or Failing

Symptom: artifacts sit in `Queued` or `Scanning` for hours, or every scan ends in `View log`.

Look at the job queues. A long `IMAGE_SCAN` queue with no free workers means the jobservice is overloaded or stopped:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/jobservice/queues
```

Read the adapter log. A database download failure (no internet, a rate limit, an untrusted proxy certificate) is the usual root cause:

```console
$ sudo tail -n 200 /var/log/harbor/trivy-adapter.log
```

Fixes by cause: set `trivy.github_token` for rate limits; carry the database by hand and set `skip_update` where there is no internet ([Feed the Scanner on a Disconnected Host](#feed-the-scanner-on-a-disconnected-host)); add the CA to `trust-certificates` when the adapter cannot verify Harbor's own certificate; raise `trivy.timeout` (default `5m0s`, capped at 30 minutes by the scan job) for very large images. Clear a backlog from Administration, Job Service Dashboard: stop the `IMAGE_SCAN` queue, free the workers, then rescan. `Unsupported` on signatures and other non-image artifacts is not an error.

### Replication Fails or Nothing Arrives

Symptom: executions end `Failed`, tasks retry, or nothing arrives at the destination.

Read the failed task's log; the first lines name the cause:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/replication/executions/<execution-id>/tasks/<task-id>/log
```

Match it: a certificate error means the endpoint needs the CA (`ca_certificate`) or, in a lab, `insecure: true`; a 401 or 403 means the endpoint credential lacks write access to the destination project; a 404 after the push means the destination project does not exist and the credential cannot create it; a version error means the two Harbors run different releases; a slow or hung task means `speed` is throttled or the destination sits behind its own body-size limit. Re-test the endpoint after changing it:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/registries/<registry-id>/info
```

A rule cannot be edited while an execution is running; stop the execution first. Signatures replicate only on manual and scheduled triggers, so an event-based rule that drops signatures is working as designed. Immutable tags at the destination are not overwritten, even with `override`. On v2.16.0, creating a policy whose source is a Harbor endpoint with an empty username and password fails; this is a known issue in the release notes, so give the endpoint a robot credential.

### Disk Full

Symptom: pushes fail, the database refuses writes, or the `registry` or `database` pod is evicted.

Confirm free and total space on the data volume through the API:

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/systeminfo/volumes
```

On a compose host, find which directory uses the space:

```console
$ sudo du -sh /data/registry /data/database /var/log/harbor /data/trivy-adapter
```

If it is the registry, run GC with `delete_untagged` after a dry run, then add retention rules so it stays down; deleting artifacts in the portal frees nothing until GC runs. If it is the database, purge audit logs (Clean Up, Log Rotation) and forward them to syslog from now on. If it is `/var/log/harbor`, lower `log.local.rotate_size` (default `200M`) and `rotate_count` (default 50), or set `log.level` back to `info`. If it is the Trivy data, the report directory `trivy-adapter/reports` can be cleared and regenerates on the next scan.

:::caution
Never free space by deleting under `/data/registry` or `/data/database` by hand. The database still names the blobs you removed, and every pull of them fails with `blob unknown` from then on. Delete through Harbor and let GC remove the bytes.
:::

## Quick Reference

| Task | Command |
| --- | --- |
| Component health, no auth | `curl -s https://<host>/api/v2.0/health` |
| Liveness, no auth (answers `Pong`) | `curl -s https://<host>/api/v2.0/ping` |
| Version, external URL, read-only flag | `curl -s -u <user>:<pw> https://<host>/api/v2.0/systeminfo` |
| Test a user's credential | `curl -s -u <user>:<pw> https://<host>/api/v2.0/users/current` |
| Test a robot's credential | `curl -s -o /dev/null -w '%{http_code}\n' -u '<robot>:<secret>' 'https://<host>/service/token?service=harbor-registry'` |
| Artifacts with tags | `curl -s -u <user>:<pw> 'https://<host>/api/v2.0/projects/<p>/repositories/<r>/artifacts?with_tag=true'` |
| Quota usage | `curl -s -u <user>:<pw> 'https://<host>/api/v2.0/quotas?reference=project'` |
| GC history | `curl -s -u <user>:<pw> https://<host>/api/v2.0/system/gc` |
| Job queues | `curl -s -u <user>:<pw> https://<host>/api/v2.0/jobservice/queues` |
| Scan one artifact | `curl -u <user>:<pw> -X POST https://<host>/api/v2.0/projects/<p>/repositories/<r>/artifacts/<tag>/scan` |
| Leave read-only mode | `curl -u <user>:<pw> -H 'Content-Type: application/json' -X PUT https://<host>/api/v2.0/configurations -d '{"read_only":"false"}'` |
| Pull by digest | `docker pull <host>/<p>/<repo>@sha256:<digest>` |
| Digest of a tag | `crane digest <host>/<p>/<repo>:<tag>` |
| Push a chart | `helm push <chart>.tgz oci://<host>/<p>` |
| Install on Kubernetes | `helm install harbor harbor/harbor -n harbor --create-namespace --version <chart> -f values.yaml` |
| First compose install | `sudo ./install.sh --with-trivy` |
| Stop, keep data | `sudo docker compose down -v` |
| Regenerate config | `sudo ./prepare --with-trivy` |
| Migrate `harbor.yml` | `sudo docker run -it --rm -v /:/hostfs goharbor/prepare:v<version> migrate -i <path>/harbor.yml` |

| Path or Setting | What It Holds |
| --- | --- |
| `harbor.yml` | Compose install configuration; `prepare` renders everything else from it |
| `/data` | Registry blobs, database, cache, Trivy data (`data_volume`) |
| `/var/log/harbor/` | One log per component on a compose host |
| `common/config/shared/trust-certificates/` | CAs the Trivy adapter trusts; mounted at `/harbor_cust_cert` |
| `/etc/docker/certs.d/<host>/ca.crt` | CA Docker trusts for one registry |
| `/etc/containers/certs.d/<host>/ca.crt` | CA Podman, Skopeo, and CRI-O trust for one registry |
| `/etc/containerd/certs.d/<host>/hosts.toml` | containerd trust and mirror for one registry |
| `robot_token_duration` | Robot expiry in days, default 30 |
| `project_creation_restriction` | `everyone` (default) or `adminonly` |
| `read_only` | Freeze pushes and deletes for backup |
| Chart `persistence.persistentVolumeClaim.registry.size` | Registry volume, default 5Gi |
| `trivy.timeout` | Scan timeout, default `5m0s`, capped at 30 minutes |

## Sources

- [Harbor documentation for v2.16.0](https://goharbor.io/docs/2.16.0/) (all product behavior described here, checked 2026-12-09)
- [Harbor installation and configuration](https://goharbor.io/docs/2.16.0/install-config/) (prerequisites, installer, `harbor.yml` keys, HTTPS, lifecycle)
- [Harbor administration](https://goharbor.io/docs/2.16.0/administration/) (robot accounts, replication, proxy cache, scanning, GC, quotas, log rotation, OIDC, Velero backup, upgrade, custom roles)
- [Working with projects](https://goharbor.io/docs/2.16.0/working-with-projects/) (projects, tags, immutability, retention, signing, Helm OCI charts)
- [Harbor v2.16.0 API specification](https://github.com/goharbor/harbor/blob/v2.16.0/api/v2.0/swagger.yaml) (REST paths, request bodies, proxy cache and replication fields)
- [Harbor v2.16.0 system information handler](https://github.com/goharbor/harbor/blob/v2.16.0/src/server/v2.0/handler/systeminfo.go) (`harbor_version`, `external_url`, and `read_only` returned only to authenticated callers)
- [Harbor v2.16.0 configuration template](https://github.com/goharbor/harbor/blob/v2.16.0/make/harbor.yml.tmpl) (Trivy offline keys, log rotation defaults)
- [Harbor database image for v2.16.0](https://github.com/goharbor/harbor/tree/v2.16.0/make/photon/db) (PostgreSQL 15 to 18 `pg_upgrade` on first start)
- [Harbor release workflow](https://github.com/goharbor/harbor/blob/v2.16.0/.github/workflows/publish_release.yml) (keyless `cosign sign-blob` of installer tarballs)
- [Harbor releases](https://github.com/goharbor/harbor/releases) (v2.16.0 released 2026-11-10 with its known issues, v2.15.5 released 2026-11-12)
- [Harbor Helm chart](https://github.com/goharbor/harbor-helm) (chart v1.20.0 with Harbor v2.16.0 and v1.19.5 with Harbor v2.15.5, both 2026-12-09; `values.yaml` keys)
- [Harbor issue 24527](https://github.com/goharbor/harbor/issues/24527) (Cosign v3 attestations classified as signatures)
- [containerd registry host configuration](https://github.com/containerd/containerd/blob/main/docs/hosts.md) (`hosts.toml`)
- [containers-certs.d and containers-registries.conf](https://github.com/containers/image/tree/main/docs) (Podman and CRI-O trust and mirrors)
- [Notation quickstart](https://notaryproject.dev/docs/quickstart-guides/quickstart-sign-image-artifact/) (Notation commands and trust policy)
