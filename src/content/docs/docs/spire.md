---
title: "SPIFFE and SPIRE Field Manual"
description: "Give every workload a short-lived, attested identity: run SPIRE servers and agents, register workloads, rotate SVIDs, and federate trust domains."
sidebar:
  label: "SPIRE"
  order: 56
---

Download the [SPIRE PDF](/field-manuals/spire.pdf) for offline use, the [EPUB](/field-manuals/epub/spire.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#spiffe-and-spire-field-manual).

## About This Manual

This manual covers giving workloads a cryptographic identity with SPIFFE and SPIRE: standing up a server and agents on Linux hosts and on Kubernetes, attesting nodes, registering workloads, fetching and rotating identities, federating trust domains, feeding identities to Envoy and Istio, and running SPIRE in production. It assumes you can read an X.509 certificate (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)); the [mTLS and X.509 Field Manual](/docs/mtls_x509/) owns CA hierarchy design and mutual TLS enforcement, and this manual links to it rather than repeating it. For Kubernetes installs you need [Kubernetes](/docs/kubernetes/) and [Helm](/docs/helm/). If something is broken, go to [Failure Modes and Fixes](#failure-modes-and-fixes). To stand up SPIRE, start at [Deploy SPIRE](#deploy-spire). To give a new workload an identity, read [Workload Registration](#workload-registration) and then [Fetching an SVID From a Workload](#fetching-an-svid-from-a-workload).

It was written against **SPIRE 1.16.0** (released 2026-11-05), the `spire` Helm chart **0.31.1** from `spiffe/helm-charts-hardened` (released 2026-11-27, which deploys SPIRE 1.16.0), and **spire-controller-manager 0.8.1** (released 2026-10-31). Every command, flag and configuration key was checked against the SPIRE 1.16.0 repository documentation, the chart's values and spiffe.io on 2026-12-12. The official `ghcr.io/spiffe/spire-server` and `ghcr.io/spiffe/spire-agent` container images were checked at the same tag, `1.16.0`, on the same date. Example trust domains are `example.org` and `partner.example`. The `$` is the shell prompt; do not type it.

## Purpose and Scope

SPIFFE answers one question: which piece of software is on the other end of this connection? Passwords, API keys and long-lived client certificates answer it badly. They must be placed on the machine before the software starts, so something has to hold them, copy them and rotate them, and whoever can read the file can be the service. A leaked key stays valid until a person notices.

SPIFFE (Secure Production Identity Framework for Everyone) is a set of open standards that replaces the placed secret with an **attested** identity. The platform already knows facts about a workload: which node it runs on, which Kubernetes service account it uses, which Unix user owns the process. SPIRE (the SPIFFE Runtime Environment) checks those facts at runtime, matches them against a registration you wrote in advance, and issues a short-lived credential that names the workload. Nothing is pre-placed in the workload, the credential expires in an hour by default, and renewal is automatic.

For example, a payments API pod starts on any node. The SPIRE agent on that node sees that the caller runs in namespace `payments` under service account `api`, finds the matching registration, and hands the pod a certificate naming `spiffe://example.org/ns/payments/sa/api`. A database proxy that allows only that name keeps working when the pod moves between clusters, changes IP address or scales to 40 replicas. Policy follows the name, not the network.

SPIFFE is the specification; SPIRE is its production implementation and the subject of this manual. [Istio](/docs/istio/), [Cilium](/docs/cilium/) and [cert-manager](/docs/cert_manager/)'s `csi-driver-spiffe` also issue or accept SPIFFE identities, so choosing SPIFFE IDs does not lock you to SPIRE.

## SPIFFE IDs, Trust Domains, and SVIDs

Everything in SPIRE is built from four ideas: a name, the domain that issues it, the credential that carries it, and the local API that delivers it.

A **SPIFFE ID** is a URI that names one workload:

```text
spiffe://example.org/ns/payments/sa/api
```

The host part, `example.org`, is the **trust domain**: one root of trust, run by one operator, with its own signing keys. The path, `/ns/payments/sa/api`, is your naming scheme. SPIRE does not interpret it, but everything downstream matches on it, so choose a scheme once and keep it. The Kubernetes convention `/ns/<namespace>/sa/<service-account>` is the one most tooling expects.

The SPIFFE ID standard sets these rules. Deployments break when an ID ignores them:

- The trust domain is lowercase and uses only letters, numbers, dots, dashes and underscores.
- The whole ID stays at or under 2048 bytes.
- Path segments use the same characters as the trust domain, and uppercase is allowed. A segment must not be empty, `.` or `..`.
- The path must not end in `/`.
- The path is case-sensitive: `/ns/Payments` and `/ns/payments` are two different IDs.

An **SVID** (SPIFFE Verifiable Identity Document) is the credential that carries a SPIFFE ID. It comes in two forms:

| Form | Where the ID Lives | Use It For |
| --- | --- | --- |
| X509-SVID | Exactly one URI subject alternative name (SAN) in a leaf certificate | Mutual TLS between workloads; the default choice |
| JWT-SVID | The `sub` claim; `aud` and `exp` are required | Hops through a layer 7 proxy or a load balancer that terminates TLS |

An X509-SVID is an ordinary leaf certificate with the SPIFFE ID in its URI SAN; a certificate with more than one URI SAN is not a valid SVID. The [mTLS and X.509 Field Manual](/docs/mtls_x509/) explains the fields, the difference between checking the chain, the identity and the permission, and how a verifier uses each one. A JWT-SVID is a bearer token: anyone who captures it can replay it until `exp`, so keep its lifetime short (the SPIRE default is 5 minutes), mint it for exactly one audience, and send it only over an encrypted channel.

A **trust bundle** is the set of CA certificates and JWT signing keys a workload should trust for a trust domain. SPIRE delivers the bundle beside every SVID, so a workload never configures a CA file by hand.

The **Workload API** is a local gRPC service, on a Unix domain socket, from which a workload fetches its SVID and bundle. The caller presents nothing: no token, no password. The agent on the other side of the socket asks the kernel who is calling. For example, the kernel reports that the caller is process 4121, running as user ID 1000, and the agent then looks up that process's details.

## SPIRE Server and Agent Architecture

SPIRE is two binaries. `spire-server` runs once per trust domain; for availability, run several replicas against one shared database. It owns the CA keys, the datastore of registration entries and the record of attested agents. `spire-agent` runs on every node. It attests the node to the server, caches the SVIDs for the workloads registered on that node, and serves the Workload API socket. The figure shows which side opens each connection.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/spire-light.svg" alt="SPIRE in one trust domain, example.org, in three lanes: node 1, the server host, and node 2. 1: you run the spire-server CLI on the server host to write registration entries. The SPIRE server holds the CA keys and keeps registration entries and attested agents in its datastore. 2: on each node a SPIRE agent dials the server on port 8081 to attest the node and sync the entries it may issue, and caches their SVIDs. 3: a workload on that node calls its local agent's Workload API over a Unix socket, presents no secret, and receives its SVID and trust bundle once the agent attests it. Workloads never talk to the server." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/spire-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Every arrow points from the side that dials: agents dial the server on port 8081, and workloads dial only the agent on their own node. State lives in two places, the server's CA keys and its datastore of entries and agents.</figcaption>
</figure>

The flow for a new workload:

1. **Node attestation.** The agent proves what its node is (a join token, a Kubernetes projected service account token, a cloud instance document, or a key held in a TPM, the Trusted Platform Module chip on the motherboard). The server issues the agent its own SVID and records node **selectors**, facts such as `k8s_psat:cluster:prod`.
2. **Registration.** You create a **registration entry**: a SPIFFE ID, a **parent ID** (the agent or group of agents that may issue it), and a set of workload selectors that must all be true.
3. **Sync.** The agent fetches every entry whose parent is itself or a **node alias** it matches (one shared ID for a group of agents, covered in [Workload Registration](#workload-registration)), and pre-fetches the SVIDs.
4. **Workload attestation.** A process connects to the socket. The agent asks its workload attestors about the caller (`unix:uid:1000`, `k8s:ns:payments`, `k8s:sa:api`) and returns the SVIDs of every entry whose selectors are a subset of what it observed.

Two sockets matter. The server's private API socket, default `/tmp/spire-server/private/api.sock`, is where the `spire-server` CLI talks to the server; keep it root-only. The agent's public Workload API socket, default `/tmp/spire-agent/public/api.sock`, is what workloads call; the Helm chart puts it at `/run/spire/agent-sockets/spire-agent.sock` on the node. Every CLI subcommand takes `-socketPath` when you move either one.

Agents have SPIFFE IDs too, under the reserved path `spiffe://example.org/spire/agent/<attestor>/<...>`. A join-token agent is `spiffe://example.org/spire/agent/join_token/<token>`; a Kubernetes agent is `spiffe://example.org/spire/agent/k8s_psat/<cluster>/<node-uid>`. The server itself is `spiffe://example.org/spire/server`. Since 1.16.0, attestation fails for any agent ID outside `/spire/agent`, which matters only if you run external node attestor plugins or a custom `agent_path_template`.

## Deploy SPIRE

Every SPIRE deployment has the same parts: one server (or several replicas) per trust domain, and one agent on every node that runs workloads. SPIRE is not tied to Kubernetes. Choose the path that matches where your workloads run:

| Path | Choose It For |
| --- | --- |
| [Install on a Single Host](#install-on-a-single-host) | Linux VMs and bare metal under systemd, and the simplest lab |
| [On Kubernetes With Helm](#on-kubernetes-with-helm) | Any Kubernetes cluster; the supported production install |
| [With Docker Compose](#with-docker-compose) | Trying registration, federation or the Workload API on a laptop without a cluster |

Each path ends with the same three checks: the server reports healthy, the agent reports healthy, and `spire-server agent list` shows the agent.

### Install on a Single Host

This layout runs the server and one agent on one Linux host with systemd, which is enough for a lab, a jump box that needs its own identity, or the first node of a VM fleet. SPIRE ships no unit files; the two below are the minimum (the [Linux and systemd Field Manual](/docs/linux_systemd/) covers units in depth). Run the server as an unprivileged user. Run the agent as root unless you have verified that your workload attestors work without it; the `unix` attestor's `discover_workload_path` option, for example, reads other users' process paths from `/proc`.

Download the release tarball:

```console
$ curl -sLO https://github.com/spiffe/spire/releases/download/v1.16.0/spire-1.16.0-linux-amd64-musl.tar.gz
```

Fetch the checksum file published with it:

```console
$ curl -sLO https://github.com/spiffe/spire/releases/download/v1.16.0/spire-1.16.0-linux-amd64-musl_sha256sum.txt
```

Verify before unpacking:

```console
$ sha256sum -c spire-1.16.0-linux-amd64-musl_sha256sum.txt
```

Unpack into `/opt`; the tarball contains `bin/`, `conf/server/` and `conf/agent/` under `spire-1.16.0/`:

```console
$ sudo tar -xzf spire-1.16.0-linux-amd64-musl.tar.gz -C /opt
```

Give the install a version-independent path:

```console
$ sudo mv /opt/spire-1.16.0 /opt/spire
```

Create the service user:

```console
$ sudo useradd --system --home /opt/spire --shell /usr/sbin/nologin spire
```

Create the server's data directory, owned by that user:

```console
$ sudo install -d -o spire -g spire -m 0750 /opt/spire/data/server
```

The minimal server configuration, `/opt/spire/conf/server/server.conf`:

```hcl
server {
    bind_address = "0.0.0.0"                       # <1>
    bind_port = "8081"
    socket_path = "/tmp/spire-server/private/api.sock"
    trust_domain = "example.org"                   # <2>
    data_dir = "/opt/spire/data/server"
    log_level = "INFO"
    ca_ttl = "24h"                                 # <3>
    default_x509_svid_ttl = "1h"
    default_jwt_svid_ttl = "5m"
}

plugins {
    DataStore "sql" {
        plugin_data {
            database_type = "sqlite3"              # <4>
            connection_string = "/opt/spire/data/server/datastore.sqlite3"
        }
    }
    NodeAttestor "join_token" {                    # <5>
        plugin_data {}
    }
    KeyManager "disk" {                            # <6>
        plugin_data = {
            keys_path = "/opt/spire/data/server/keys.json"
        }
    }
}
```

- `<1>` Agents connect to this address and port over TLS.
- `<2>` Lowercase, and never changed after the first entry is created. Every SPIFFE ID embeds it.
- `<3>` Each TTL (time to live) is a lifetime: how long a CA certificate or an SVID stays valid. These three are the defaults, written out so you can see them. [Rotation and TTLs](#rotation-and-ttls) covers the ratio to keep.
- `<4>` SQLite is for a single server. Two servers sharing one trust domain need `postgres` or `mysql`.
- `<5>` Join tokens attest the first agents by hand; add a platform attestor later without removing this one.
- `<6>` `disk` survives restarts. `memory` does not, and forces every agent to re-attest after a server restart.

Validate the file before starting anything:

```console
$ sudo /opt/spire/bin/spire-server validate -config /opt/spire/conf/server/server.conf
```

The server unit, `/etc/systemd/system/spire-server.service`:

```ini
[Unit]
Description=SPIRE Server
After=network-online.target
Wants=network-online.target

[Service]
User=spire
Group=spire
ExecStart=/opt/spire/bin/spire-server run -config /opt/spire/conf/server/server.conf
Restart=on-failure
RestartSec=5s
RuntimeDirectory=spire-server

[Install]
WantedBy=multi-user.target
```

Enable and start it:

```console
$ sudo systemctl enable --now spire-server.service
```

Confirm the server is serving; a healthy server prints `Server is healthy.`:

```console
$ sudo /opt/spire/bin/spire-server healthcheck
```

Anything else is in the journal:

```console
$ sudo journalctl -u spire-server.service -n 50 --no-pager
```

Export the trust bundle the agent uses to authenticate the server on first contact:

```console
$ sudo /opt/spire/bin/spire-server bundle show | sudo tee /opt/spire/conf/agent/bootstrap.crt > /dev/null
```

The minimal agent configuration, `/opt/spire/conf/agent/agent.conf`:

```hcl
agent {
    data_dir = "/opt/spire/data/agent"
    log_level = "INFO"
    server_address = "127.0.0.1"                   # <1>
    server_port = "8081"
    socket_path = "/tmp/spire-agent/public/api.sock"
    trust_bundle_path = "/opt/spire/conf/agent/bootstrap.crt"  # <2>
    trust_domain = "example.org"
}

plugins {
    NodeAttestor "join_token" {
        plugin_data {}
    }
    KeyManager "disk" {
        plugin_data {
            directory = "/opt/spire/data/agent"
        }
    }
    WorkloadAttestor "unix" {                      # <3>
        plugin_data {}
    }
}
```

- `<1>` On any other host, the server's reachable address. Agents dial the server; the server never dials agents.
- `<2>` The bootstrap bundle. Set only one of `trust_bundle_path`, `trust_bundle_url`, `trust_bundle_spiffe_workload_api` or `insecure_bootstrap`. `insecure_bootstrap = true` skips server authentication; use it only in a lab you will delete.
- `<3>` Produces `unix:uid`, `unix:user`, `unix:gid` and `unix:group` selectors for every caller.

The agent unit, `/etc/systemd/system/spire-agent.service`. The join token is read from a root-only file so it never appears in the unit or the process list:

```ini
[Unit]
Description=SPIRE Agent
After=network-online.target spire-server.service
Wants=network-online.target

[Service]
ExecStart=/opt/spire/bin/spire-agent run -config /opt/spire/conf/agent/agent.conf -joinTokenFile /etc/spire/join_token
Restart=on-failure
RestartSec=5s

[Install]
WantedBy=multi-user.target
```

:::caution
A join token is single use and expires 600 seconds after generation by default. Generate it immediately before the first start. Once the agent holds its own SVID in its data directory, it renews without the token, but it still reads `-joinTokenFile` on every start and refuses to start if the file is missing or empty. After the agent attests, remove the flag from the unit first, then delete the file, as shown at the end of this section.
:::

Generate the token. `-spiffeID` also creates a readable alias, `spiffe://example.org/node/host01`, for the agent the token will attest:

```console
$ sudo /opt/spire/bin/spire-server token generate -spiffeID spiffe://example.org/node/host01
```

The output is one line, `Token: <token>`. Create the token directory, readable by root only:

```console
$ sudo install -d -m 0700 /etc/spire
```

Write the token to the file the unit reads:

```console
$ echo "<token>" | sudo tee /etc/spire/join_token > /dev/null
```

Enable and start the agent:

```console
$ sudo systemctl enable --now spire-agent.service
```

Confirm the agent attested and is serving the Workload API; a healthy agent prints `Agent is healthy.`:

```console
$ sudo /opt/spire/bin/spire-agent healthcheck
```

Confirm from the server's side that the node is attested:

```console
$ sudo /opt/spire/bin/spire-server agent list
```

The agent's own ID contains the token, which changes if the node ever re-joins. The alias `spiffe://example.org/node/host01` stays the same, so use it as the parent ID of every workload entry you create for this host.

Now take the token out of the startup path. Edit `/etc/systemd/system/spire-agent.service` and remove `-joinTokenFile /etc/spire/join_token` from the `ExecStart` line. Then reload systemd so it reads the changed unit:

```console
$ sudo systemctl daemon-reload
```

Delete the used token:

```console
$ sudo rm /etc/spire/join_token
```

Restart the agent to prove it starts from its saved state alone:

```console
$ sudo systemctl restart spire-agent.service
```

Run `spire-agent healthcheck` again and confirm it prints `Agent is healthy.`. If the node ever loses its data directory and must attest again with a join token, generate a fresh token and add the flag back for that start.

### On Kubernetes With Helm

The supported path on Kubernetes is the `spire` umbrella chart from `spiffe/helm-charts-hardened`. The chart applies the production recommendations (split namespaces, Pod Security Standard labels, security contexts) that a hand-written StatefulSet and DaemonSet would have to reproduce by hand. The SPIFFE "Quickstart for Kubernetes" applies plain manifests from the `spire-tutorials` repository instead; use those manifests to learn, not to run production.

The chart deploys these components:

- The server, as a StatefulSet.
- The agent, as a DaemonSet (one agent per node).
- The SPIFFE CSI driver, a Container Storage Interface plugin that mounts the agent socket into pods.
- The controller manager, which turns custom resources into registration entries.
- An OIDC discovery provider, which publishes the JWT-SVID signing keys in OpenID Connect format so systems outside SPIFFE, such as a cloud identity service, can verify JWT-SVIDs.

By default, node attestation is `k8s_psat` and workload attestation is `k8s`, so no join tokens are needed.

With the chart's production recommendations turned on, the Helm release lives in one namespace and the components in two others: the server in `spire-server`, and the agents and CSI driver in `spire-system`. The commands below follow that layout.

Install the CRDs (custom resource definitions, which add the `ClusterSPIFFEID` and related resource types to the Kubernetes API) first. They are a separate chart so the main chart can be upgraded without touching them. Pin both charts. Version 0.6.1 is the `spire-crds` chart in the same repository release as `spire` 0.31.1:

```console
$ helm upgrade --install -n spire-mgmt spire-crds spire-crds --repo https://spiffe.github.io/helm-charts-hardened/ --version 0.6.1 --create-namespace
```

A minimal production values file, `values.yaml`:

```yaml
global:
  spire:
    clusterName: prod-east                         # <1>
    trustDomain: example.org
    recommendations:
      enabled: true                                # <2>
    namespaces:
      create: true                                 # <3>
    caSubject:
      country: US
      organization: Example
      commonName: example.org
spire-server:
  dataStore:
    sql:
      databaseType: postgres                       # <4>
      databaseName: spire
      host: postgres.example.test
      port: 5432
      username: spire
      password: <password>
```

- `<1>` The cluster name is written into every agent's SPIFFE ID and into the `k8s_psat:cluster` selector. Pick a final value before the first install.
- `<2>` Turns on the production recommendations: the split namespace layout, Pod Security Standard labels, security contexts, Prometheus exporters, and a strict check that `trustDomain` is no longer the sample value.
- `<3>` Creates the `spire-server` and `spire-system` namespaces.
- `<4>` SQLite on a PersistentVolume is the default and is fine for one replica. Two or more server replicas share one external database; the [Databases Field Manual](/docs/databases/) covers running it. Supply the password from a Secret rather than a values file in git, as the [Secrets Management Field Manual](/docs/secrets/) explains.

:::caution
With `recommendations.enabled: true`, the chart's strict mode refuses to render while `trustDomain`, `clusterName`, or `caSubject.organization` and `caSubject.commonName` still hold the chart's own sample values (`example.org`, `example-cluster`, `Example`). `helm template` and `helm install` both fail with `<field> must be set`. The example values in this manual include those sample values, so they fail this check. Replace every placeholder above with the real value for your environment before you run either command.
:::

Install or upgrade the stack, pinned to the chart version this manual uses:

```console
$ helm upgrade --install -n spire-mgmt spire spire --repo https://spiffe.github.io/helm-charts-hardened/ --version 0.31.1 -f values.yaml
```

Watch the server come up; its pod is `spire-server-0`:

```console
$ kubectl get pods -n spire-server -w
```

Run server commands with `kubectl exec` into the server container. Every `spire-server` command in this manual works this way on Kubernetes. Check the server's health:

```console
$ kubectl exec -n spire-server spire-server-0 -c spire-server -- ./bin/spire-server healthcheck
```

List the attested agents; there is one per node, with a `k8s_psat` attestation type:

```console
$ kubectl exec -n spire-server spire-server-0 -c spire-server -- ./bin/spire-server agent list
```

Workloads reach the agent socket through the CSI driver rather than a `hostPath` volume, which most admission policies forbid. Add this to any pod that needs an identity:

```yaml
spec:
  containers:
    - name: api
      image: registry.example.test/payments/api:1.4.0
      env:
        - name: SPIFFE_ENDPOINT_SOCKET            # <1>
          value: unix:///spiffe-workload-api/spire-agent.sock
      volumeMounts:
        - name: spiffe-workload-api
          mountPath: /spiffe-workload-api
          readOnly: true
  volumes:
    - name: spiffe-workload-api
      csi:
        driver: "csi.spiffe.io"                    # <2>
        readOnly: true
```

- `<1>` The environment variable every SPIFFE SDK reads by default. The `unix://` scheme is required.
- `<2>` The driver bind-mounts the agent's socket directory into the pod; it is an ephemeral inline volume with no PersistentVolumeClaim.

:::note
The driver mounts the directory, not the socket file, so a pod that starts before the agent on its node still sees the socket appear once the agent is ready. A pod that lists the directory and finds it empty is waiting on the agent, not misconfigured.
:::

### With Docker Compose

Use this Compose layout to bootstrap a server and an attested agent without a Kubernetes cluster. It stops short of workload attestation across containers; the end of this section describes the two layouts the SPIRE tutorials use for that. It runs the same two binaries as the single-host install, each in its own container. The project publishes official images at `ghcr.io/spiffe/spire-server` and `ghcr.io/spiffe/spire-agent`, tagged to the release. The [Docker Field Manual](/docs/docker/) covers Compose itself.

Reuse the `server.conf` and `agent.conf` from [Install on a Single Host](#install-on-a-single-host) with one change: the agent's `server_address` becomes the Compose service name, `spire-server`, instead of `127.0.0.1`. The server's `bind_address` is already `0.0.0.0`, so the agent container can reach it. Save the files as `conf/server/server.conf` and `conf/agent/agent.conf` under your working directory.

Save this as `compose.yaml`:

```yaml
services:
  spire-server:
    image: ghcr.io/spiffe/spire-server:1.16.0
    command: ["-config", "/opt/spire/conf/server/server.conf"]
    ports:
      - "8081:8081"
    volumes:
      - ./conf/server:/opt/spire/conf/server:ro
      - spire_server_data:/opt/spire/data/server   # CA keys and the registration datastore
    healthcheck:
      test: ["CMD", "/opt/spire/bin/spire-server", "healthcheck"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

  spire-agent:
    image: ghcr.io/spiffe/spire-agent:1.16.0
    command: ["-config", "/opt/spire/conf/agent/agent.conf", "-joinTokenFile", "/opt/spire/conf/agent/join_token"]
    depends_on:
      spire-server:
        condition: service_healthy
    volumes:
      - ./conf/agent:/opt/spire/conf/agent:ro
      - spire_agent_data:/opt/spire/data/agent      # the agent's own SVID, so it survives a recreate
      - spire_agent_socket:/tmp/spire-agent/public  # the Workload API socket, shared with workload containers
    healthcheck:
      test: ["CMD", "/opt/spire/bin/spire-agent", "healthcheck"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

volumes:
  spire_server_data:
  spire_agent_data:
  spire_agent_socket:
```

The images have no shell, so the `command` list is appended to the image's own entrypoint (`spire-server run` or `spire-agent run`) rather than replacing it. Start the server first, since the agent needs its bundle and a join token before it can attest:

```console
$ docker compose up -d spire-server
```

Export the trust bundle the agent uses to authenticate the server on first contact:

```console
$ docker compose exec spire-server /opt/spire/bin/spire-server bundle show > conf/agent/bootstrap.crt
```

The single-host `agent.conf` already sets `trust_bundle_path = "/opt/spire/conf/agent/bootstrap.crt"`, which is where this file appears inside the agent container. Generate a join token, naming the agent so later workload entries have a stable parent ID:

```console
$ docker compose exec spire-server /opt/spire/bin/spire-server token generate -spiffeID spiffe://example.org/node/lab-1
```

Write the printed token to the file the agent reads:

```console
$ echo "<token>" > conf/agent/join_token
```

Start the agent:

```console
$ docker compose up -d spire-agent
```

Confirm both containers are healthy:

```console
$ docker compose ps
```

Confirm the agent attested from the server's side:

```console
$ docker compose exec spire-server /opt/spire/bin/spire-server agent list
```

The `spire_agent_socket` volume shares the Workload API socket with other containers, the same role the CSI driver plays on Kubernetes. Sharing the socket is not enough on its own. The agent identifies a caller by its process ID (PID), and it can look up only processes in its own PID namespace. Each container has its own PID namespace by default, so the agent cannot attest a workload in another container. The SPIRE Compose tutorials in the `spire-tutorials` repository use one of two layouts:

- Run the agent and the workload containers with `pid: "host"`, mount the Docker socket into the agent container, and use the `docker` workload attestor. The nested SPIRE tutorial does this.
- Build the workload image on the `spire-agent` image and run an agent inside each workload container. The federation tutorial does this.

The single-host install and this Compose layout are lab starting points. Before production, move the datastore to PostgreSQL or MySQL before you add a second server replica, back up the datastore and the `disk` KeyManager's key file as [Back Up and Restore the Server](#back-up-and-restore-the-server) describes, and keep database credentials and any upstream authority material out of a values file or `compose.yaml` in git, as the [Secrets Management Field Manual](/docs/secrets/) explains.

### Running the CLI on Each Layout

The rest of this manual shows server and agent commands as plain `spire-server` and `spire-agent`. Run them as follows for your layout:

| Layout | `spire-server` Becomes | `spire-agent` Becomes |
| --- | --- | --- |
| Single host | `sudo /opt/spire/bin/spire-server` | `/opt/spire/bin/spire-agent`, run as the workload's user |
| Kubernetes | `kubectl exec -n spire-server spire-server-0 -c spire-server -- ./bin/spire-server` | A copy of `spire-agent` inside a pod that mounts the CSI volume |
| Compose | `docker compose exec spire-server /opt/spire/bin/spire-server` | `docker compose exec spire-agent /opt/spire/bin/spire-agent` |

`spire-agent api` commands are attested like any workload, so the identity they show is the identity of whoever runs them. [Fetching an SVID From a Workload](#fetching-an-svid-from-a-workload) explains how to use that for debugging.

## Node Attestation

With a server running, decide how it trusts new nodes. Node attestation decides which agents the server accepts and what the server knows about them. An **attestor** is the plugin that does the proving. Pick the attestor that matches where the node runs; the server can run several at once, and each agent uses one.

| Attestor | Proves | Where |
| --- | --- | --- |
| `join_token` | Possession of a one-time token you generated | VMs and bare metal you bootstrap by hand or with configuration management |
| `k8s_psat` | A projected service account token the API server validates | Every Kubernetes cluster |
| `aws_iid`, `gcp_iit`, `azure_imds` | A signed cloud instance identity document | Cloud VMs |
| `tpm_devid` | A DevID certificate whose key lives in the node's TPM 2.0 | Bare metal and edge hardware with a TPM |
| `x509pop`, `sshpop` | Possession of a key behind an existing X.509 or SSH host certificate | Fleets that already have host certificates |

[Install on a Single Host](#install-on-a-single-host) shows join tokens in use. A join token is a bootstrap mechanism, not a fact about the platform: an agent attested by join token carries no selectors beyond its own ID. Give each token a `-spiffeID` and use that alias as the parent of the node's workload entries.

Kubernetes PSAT (projected service account token) is the default in the Helm chart. Kubernetes signs a short-lived token for the agent's pod, and the server asks the Kubernetes API to confirm it. Three settings must agree. First, the agent mounts a projected token with audience `spire-server`:

```yaml
volumes:
  - name: spire-token
    projected:
      sources:
        - serviceAccountToken:
            path: spire-agent
            expirationSeconds: 600
            audience: spire-server
```

Second, the agent names its cluster:

```hcl
NodeAttestor "k8s_psat" {
    plugin_data {
        cluster = "prod-east"
        token_path = "/var/run/secrets/tokens/spire-agent"   # the default
    }
}
```

Third, the server lists every cluster it accepts and which service accounts may attest from each:

```hcl
NodeAttestor "k8s_psat" {
    plugin_data {
        clusters = {
            "prod-east" = {
                service_account_allow_list = ["spire-system:spire-agent"]   # <1>
                audience = ["spire-server"]
                allowed_node_label_keys = ["topology.kubernetes.io/zone"]   # <2>
            }
        }
    }
}
```

- `<1>` `<namespace>:<service-account>`. Any other pod presenting a token is refused, even if the token is valid. With `clusters` empty, no cluster may attest.
- `<2>` Node and pod labels become selectors only for the keys you list here (`allowed_pod_label_keys` is the pod equivalent), so unlisted labels cannot broaden an entry.

The server validates the token through the TokenReview API, so its service account needs `create` on `tokenreviews` and `get` on `pods` and `nodes`; the chart creates that RBAC. Since 1.16.0 the server also rejects a token whose pod UID does not match the pod it fetches. The resulting selectors include `k8s_psat:cluster`, `k8s_psat:agent_ns`, `k8s_psat:agent_sa`, `k8s_psat:agent_pod_name`, `k8s_psat:agent_node_name`, `k8s_psat:agent_node_uid`, `k8s_psat:agent_node_label:<key>:<value>` and `k8s_psat:agent_pod_label:<key>:<value>`.

TPM attestation (`tpm_devid`) suits hardware you ship to a site you cannot visit. A DevID (device identity) is a certificate whose private key was created inside the node's TPM and cannot leave it, so the certificate proves which physical machine is asking. The agent points at the DevID certificate and the TPM key blobs behind it. The server holds the CA that issued the DevIDs (`devid_ca_path`) and the TPM manufacturer's endorsement CA (`endorsement_ca_path`). Provisioning DevIDs is a separate workflow outside SPIRE; plan the time for it before you choose this attestor.

The rest of this section manages agents after they attest. Inspect what the server recorded for one agent, including its node selectors:

```console
$ spire-server agent show -spiffeID spiffe://example.org/spire/agent/k8s_psat/prod-east/<node-uid>
```

:::caution
Evicting an agent deletes its attestation record. Every workload on that node loses identity when the agent's cached SVIDs expire, unless the agent re-attests first, which a join-token agent cannot do without a new token.
:::

Remove an agent you have decommissioned:

```console
$ spire-server agent evict -spiffeID spiffe://example.org/spire/agent/join_token/<token>
```

Ban an agent so it can never re-attest, for a node you believe is compromised:

```console
$ spire-server agent ban -spiffeID spiffe://example.org/spire/agent/k8s_psat/prod-east/<node-uid>
```

## Workload Registration

An attested node is not enough: no workload gets an SVID until a registration entry says it may. An entry is the policy statement "a process that looks like this, on a node like that, is this SPIFFE ID." Every selector on an entry must match. A workload with more selectors than the entry names still matches. For example, an entry with `k8s:ns:payments` and `k8s:sa:api` matches every pod in namespace `payments` that runs as service account `api`, whatever its labels or image. Use the fewest selectors that still identify exactly one workload.

The selectors each workload attestor produces:

| Attestor | Selectors |
| --- | --- |
| `unix` | `unix:uid`, `unix:user`, `unix:gid`, `unix:group`, `unix:supplementary_gid`, `unix:supplementary_group`; with `discover_workload_path = true` also `unix:path` and `unix:sha256` |
| `k8s` | `k8s:ns`, `k8s:sa`, `k8s:pod-name`, `k8s:pod-uid`, `k8s:pod-label:<key>:<value>`, `k8s:pod-owner:<kind>:<name>`, `k8s:pod-owner-uid`, `k8s:container-name`, `k8s:container-image`, `k8s:pod-image`, `k8s:pod-image-count`, `k8s:pod-init-image`, `k8s:node-name`, `k8s:ns-label:<key>:<value>` |
| `docker` | Container labels, image ID and environment variables of a Docker container (rootless Podman needs `use_rootless_podman` since 1.16.0) |
| `systemd` | The unit name and fragment path of a systemd service |

Create an entry for a Unix process on the single host, parented to the alias you gave its join token:

```console
$ spire-server entry create -parentID spiffe://example.org/node/host01 -spiffeID spiffe://example.org/host01/api -selector unix:user:api
```

The selector matches processes that run as the Unix user `api`. Create that account if the host does not have it, or put the name of an existing service account in the selector instead:

```console
$ sudo useradd --system --no-create-home --shell /usr/sbin/nologin api
```

The output of `entry create` echoes the entry with an `Entry ID` (a generated UUID unless you pass `-entryID`), the SPIFFE ID, the parent ID, the TTLs and the selectors.

A **node alias** lets one entry cover many agents. It is an entry with the `-node` flag whose selectors are node selectors; every agent that matches gains the alias as a second identity, and workload entries can name the alias as their parent. Create an alias for every agent in the production cluster:

```console
$ spire-server entry create -spiffeID spiffe://example.org/cluster/prod-east -selector k8s_psat:cluster:prod-east -node
```

Register a Kubernetes workload against the alias, so it gets its SVID on whichever node schedules it:

```console
$ spire-server entry create -parentID spiffe://example.org/cluster/prod-east -spiffeID spiffe://example.org/ns/payments/sa/api -selector k8s:ns:payments -selector k8s:sa:api
```

Add a DNS SAN for software that validates hostnames instead of SPIFFE IDs:

```console
$ spire-server entry create -parentID spiffe://example.org/cluster/prod-east -spiffeID spiffe://example.org/ns/payments/sa/db -selector k8s:ns:payments -selector k8s:sa:db -dns db.payments.svc.cluster.local
```

Show the entries for one SPIFFE ID:

```console
$ spire-server entry show -spiffeID spiffe://example.org/ns/payments/sa/api
```

`entry show` also filters by `-parentID` (every entry an agent or alias can issue) and by `-selector` (how you discover an accidental overlap), as [Workload Gets the Wrong Identity](#workload-gets-the-wrong-identity) shows.

Update an entry; `entry update` takes the same flags as `entry create` plus the `-entryID` to change:

```console
$ spire-server entry update -entryID <entry-id> -parentID spiffe://example.org/cluster/prod-east -spiffeID spiffe://example.org/ns/payments/sa/api -selector k8s:ns:payments -selector k8s:sa:api -x509SVIDTTL 1800
```

Delete an entry; the agent drops the SVID at its next sync and the workload stops receiving it:

```console
$ spire-server entry delete -entryID <entry-id>
```

### Registering Pods With the Controller Manager

Writing an entry by hand for every workload becomes hard to keep correct as pods come and go. On Kubernetes the chart runs `spire-controller-manager`, a controller that watches pods and creates, updates and deletes entries from a `ClusterSPIFFEID` template. The chart already installs a default `ClusterSPIFFEID` that gives every pod `spiffe://<trust-domain>/ns/<namespace>/sa/<service-account>` as a fallback. Add your own when a group of workloads needs a different ID, a DNS name or federation. One resource covers every pod in a labeled namespace:

```yaml
apiVersion: spire.spiffe.io/v1alpha1
kind: ClusterSPIFFEID
metadata:
  name: payments
spec:
  className: spire-mgmt-spire                      # <1>
  spiffeIDTemplate: "spiffe://{{ .TrustDomain }}/ns/{{ .PodMeta.Namespace }}/sa/{{ .PodSpec.ServiceAccountName }}"  # <2>
  namespaceSelector:
    matchLabels:
      spiffe.io/identity: "true"                   # <3>
  autoPopulateDNSNames: true                       # <4>
```

- `<1>` The chart's controller manager processes only resources carrying its class name, which defaults to `<release-namespace>-<release-name>`. A `ClusterSPIFFEID` without it is silently ignored.
- `<2>` A Go template over `.TrustDomain`, `.ClusterName`, `.ClusterDomain`, `.PodMeta`, `.PodSpec`, `.NodeMeta` and `.NodeSpec`.
- `<3>` `namespaceSelector` and `podSelector` are ordinary label selectors. A `ClusterSPIFFEID` with neither matches every pod.
- `<4>` Adds the DNS names of the Services that select the pod, for clients that verify hostnames.

The controller manager also handles node aliases for you, and offers `ClusterStaticEntry` for workloads that are not pods and `ClusterFederatedTrustDomain` for federation. Check what a `ClusterSPIFFEID` produced:

```console
$ kubectl get clusterspiffeid payments -o jsonpath='{.status.stats}'
```

The `podsSelected`, `entriesToSet` and `entryFailures` counters tell you whether the template rendered and the server accepted the result.

## Fetching an SVID From a Workload

Once an entry exists, check it from the workload's side. The fastest diagnostic in SPIRE is to ask the Workload API the same question your workload would, from the same place. `spire-agent api fetch x509` connects to the socket and prints the SVIDs the agent would hand to the calling process. Because the agent attests the caller, run it as the user, or inside the pod, whose identity you are debugging.

On the single host, fetch the X509-SVID as the `api` user you registered. Your own login account matches no entry, so a fetch run as yourself receives no identity:

```console
$ sudo -u api /opt/spire/bin/spire-agent api fetch x509 -socketPath /tmp/spire-agent/public/api.sock
```

The first line reads `Received 1 svid after <duration>`, then the SPIFFE ID (here `spiffe://example.org/host01/api`), validity window and chain. If several entries match, the count is higher; if none match, the command fails with a `PermissionDenied` error whose message is `no identity issued`.

Run the other `spire-agent api` commands in this section the same way, as the workload's user. To inspect the SVID with OpenSSL, write it to files. The `-write` option does not create the directory, so create it first, as the same user:

```console
$ mkdir -p /tmp/svid
```

Write the SVID, key and bundle into it:

```console
$ spire-agent api fetch x509 -write /tmp/svid
```

The files are `svid.0.pem`, `svid.0.key` and `bundle.0.pem`, plus `federated_bundle.0.<n>.pem` for each federated trust domain the entry names. Read the URI SAN and lifetime:

```console
$ openssl x509 -in /tmp/svid/svid.0.pem -noout -subject -dates -ext subjectAltName
```

Fetch a JWT-SVID for one audience:

```console
$ spire-agent api fetch jwt -audience payments-gateway
```

`spire-agent api validate jwt -audience <aud> -svid <token>` checks a JWT-SVID a peer presented against the agent's keys for that trust domain.

Watch rotation happen. This command stays connected and prints each new X509-SVID as the agent delivers it; stop it with Ctrl+C:

```console
$ spire-agent api watch -socketPath /tmp/spire-agent/public/api.sock
```

On Kubernetes, run the fetch from inside the pod, with the socket path the pod sees. The command below works only when the image carries a copy of `spire-agent` at `/opt/spire/bin`. Most application images do not. In that case, run a short-lived pod from an image that does, in the same namespace, with the same service account and the same CSI volume. An entry that selects only on namespace and service account, like the entries in this manual, matches the test pod too, so it receives the same identity.

```console
$ kubectl exec -n payments deploy/api -- /opt/spire/bin/spire-agent api fetch x509 -socketPath /spiffe-workload-api/spire-agent.sock
```

In application code, use a SPIFFE library such as `go-spiffe` v2 rather than parsing files. The library watches the socket, rotates the certificate in memory, and gives you a `tls.Config` that authorizes by SPIFFE ID. A mutual TLS server that accepts exactly one client identity:

```go
import (
    "github.com/spiffe/go-spiffe/v2/spiffeid"
    "github.com/spiffe/go-spiffe/v2/spiffetls"
    "github.com/spiffe/go-spiffe/v2/spiffetls/tlsconfig"
    "github.com/spiffe/go-spiffe/v2/workloadapi"
)

clientID := spiffeid.RequireFromString("spiffe://example.org/ns/web/sa/frontend")

listener, err := spiffetls.ListenWithMode(ctx, "tcp", ":8443",
    spiffetls.MTLSServerWithSourceOptions(
        tlsconfig.AuthorizeID(clientID),                                  // <1>
        workloadapi.WithClientOptions(workloadapi.WithAddr(socketPath)),  // <2>
    ))
```

- `<1>` The authorizer runs after chain validation. `tlsconfig.AuthorizeMemberOf(td)` accepts any ID in a trust domain; `AuthorizeAny()` accepts any valid SVID and leaves authorization entirely to your code.
- `<2>` `socketPath` is `unix:///spiffe-workload-api/spire-agent.sock` or similar. Omit the option to read `SPIFFE_ENDPOINT_SOCKET` instead.

The client side mirrors it with `spiffetls.DialWithMode` and `spiffetls.MTLSClientWithSourceOptions(tlsconfig.AuthorizeID(serverID), ...)`. The same library builds gRPC credentials and an `*http.Server` from a `workloadapi.X509Source`.

Software you cannot change gets its certificates from `spiffe-helper`, a sidecar that fetches SVIDs, writes them as PEM files, and signals the process to reload before expiry. A minimal `helper.conf`:

```hcl
agent_address = "/tmp/spire-agent/public/api.sock"
cmd = "/usr/sbin/nginx"
cmd_args = "-g 'daemon off;'"
renew_signal = "SIGHUP"
cert_dir = "/run/svid"
svid_file_name = "svid.pem"
svid_key_file_name = "svid_key.pem"
svid_bundle_file_name = "bundle.pem"
```

Run it in place of the process it wraps:

```console
$ spiffe-helper -config helper.conf
```

To test a TLS client or server before you register anything, mint an X509-SVID by hand from the server. The certificate is valid and signed by the current CA, but no agent rotates it, so use it only for tests. Like `api fetch`, `-write` needs an existing directory:

```console
$ mkdir -p /tmp/minted
```

Mint the SVID; the command writes `svid.pem`, `key.pem` and `bundle.pem`:

```console
$ spire-server x509 mint -spiffeID spiffe://example.org/test/client -ttl 1h -write /tmp/minted
```

## Rotation and TTLs

SPIRE renews every certificate it issues, including its own CA certificate, before it expires. Your job is to choose lifetimes that leave room for that renewal to happen. The defaults are a 24-hour CA (`ca_ttl`), 1-hour X509-SVIDs (`default_x509_svid_ttl`) and 5-minute JWT-SVIDs (`default_jwt_svid_ttl`). Agents renew their own SVID and every cached workload X509-SVID at about half of its lifetime. The server prepares the next CA when half of the current CA's lifetime remains (capped at 30 days before expiry) and publishes it in the bundle, then switches signing to it when one sixth remains (capped at 7 days). The overlap gives every consumer time to learn the new CA before anything chains to it.

The server never issues an SVID that outlives the CA that signs it; it shortens the SVID instead. To avoid shortened SVIDs during normal rotation, keep:

```text
SVID TTL <= min(ca_ttl / 6, 7 days)
```

A 1-hour SVID under a 24-hour CA has a 4-hour margin. A 6-hour SVID under a 24-hour CA does not, and the server logs warnings tagged `alert_type=shortened_lifetime` each time it clips one. Watch for that string in the server log:

```console
$ sudo journalctl -u spire-server.service --no-pager | grep shortened_lifetime
```

Shorter SVIDs limit the damage of a stolen key but raise the cost of an outage: a workload can renew only while its agent can reach a server. The `availability_target` agent setting (at least 24h when set) makes the agent rotate an X509-SVID once its remaining lifetime falls to the target, so a server outage shorter than the target costs nothing. The grace period (SVID lifetime minus the target) must be at least 12h for the target to hold.

When the default is wrong for one workload, set `-x509SVIDTTL` (in seconds) on its entry, as in the `entry update` example in [Workload Registration](#workload-registration).

The rest of this section is for an emergency, such as a suspected CA key compromise, not for routine work. Show the X.509 authorities (the CA keys) the server currently holds, with their state (active, prepared, old):

```console
$ spire-server localauthority x509 show
```

Force the rotation sequence by hand. Prepare a new authority:

```console
$ spire-server localauthority x509 prepare
```

:::caution
Activating a new authority makes every new SVID chain to it. A verifier that holds only the old bundle still accepts SVIDs on the old chain, but rejects every SVID on the new chain. Workload API consumers receive bundle updates automatically; anything that copied `bundle.0.pem` to a file, and every federation peer, must have the new authority before you activate it. Revoking the old authority afterward removes it from the bundle and breaks any SVID still chained to it.
:::

After `prepare`, confirm that the bundle carries the prepared authority as well as the active one:

```console
$ spire-server bundle show | openssl crl2pkcs7 -nocrl -certfile /dev/stdin | openssl pkcs7 -print_certs -noout
```

Check the same from the consumers that matter: fetch the bundle from a representative workload with `spire-agent api fetch x509 -write`, refresh every copied bundle file, and on each federation peer confirm with `spire-server bundle list` that it holds your refreshed bundle.

Activate the prepared authority once `show` lists it and the consumers have it:

```console
$ spire-server localauthority x509 activate -authorityID <authority-id>
```

Taint the old authority so agents rotate every SVID it signed ahead of schedule; revoke it with `localauthority x509 revoke` after the rotation completes:

```console
$ spire-server localauthority x509 taint -authorityID <old-authority-id>
```

After you revoke it, confirm that consumers and federation peers received the reduced bundle. A copied bundle file that still holds the old authority keeps trusting it.

## Federation Between Trust Domains

Rotation keeps one trust domain healthy; federation connects two of them. Two trust domains federate when each server fetches the other's bundle and keeps it fresh, so a workload in `example.org` can validate an SVID from `partner.example`. The use cases are two organizations, two clusters run by two teams with separate roots, or production and a partner's staging environment. Federation exchanges only CA public material; neither side can issue identities in the other's domain, and accepting a peer's bundle authorizes nothing by itself.

Each server exposes a **bundle endpoint**, an HTTPS listener on its own port. The `https_spiffe` profile serves the endpoint with the server's own SVID, so the peer needs a bootstrap bundle to verify the first connection. The `https_web` profile serves it with a web certificate trusted by the system store, and needs no bootstrap. Configure the endpoint and the peers in `server.conf`:

```hcl
server {
    # ... existing settings ...
    federation {
        bundle_endpoint {
            address = "0.0.0.0"
            port = 8443
            refresh_hint = "5m"                    # <1>
        }
        federates_with "partner.example" {
            bundle_endpoint_url = "https://spire.partner.example:8443"
            bundle_endpoint_profile "https_spiffe" {
                endpoint_spiffe_id = "spiffe://partner.example/spire/server"
            }
            bootstrap_bundle_path = "/opt/spire/conf/server/partner.example.bundle"  # <2>
            bootstrap_bundle_format = "spiffe"
        }
    }
}
```

- `<1>` How often peers should re-fetch. Keep it well under your `ca_ttl` so a prepared CA reaches peers before it activates.
- `<2>` New in 1.16.0: authenticates the first `https_spiffe` fetch from a file, replacing the manual `bundle set` step below.

Exchange bundles once, out of band: through a channel outside SPIRE that both sides trust, such as a reviewed change in a shared repository. Export yours in the SPIFFE bundle format (a JSON Web Key Set that carries JWT keys as well as X.509 roots):

```console
$ spire-server bundle show -format spiffe > example.org.bundle
```

On a partner server older than 1.16.0, import it under your trust domain's ID:

```console
$ spire-server bundle set -format spiffe -id spiffe://example.org -path example.org.bundle
```

You can also create a relationship at runtime instead of in the file. The controller manager uses this same server API when it applies a `ClusterFederatedTrustDomain`:

```console
$ spire-server federation create -trustDomain partner.example -bundleEndpointURL https://spire.partner.example:8443 -bundleEndpointProfile https_spiffe -endpointSpiffeID spiffe://partner.example/spire/server -trustDomainBundlePath partner.example.bundle -trustDomainBundleFormat spiffe
```

List the relationships:

```console
$ spire-server federation list
```

List the federated bundles the server holds, which is the proof that the fetch succeeded:

```console
$ spire-server bundle list
```

Federation at the server level does not change what workloads receive. A workload gets a peer's bundle only when its entry says so, which limits a partner compromise to the workloads that talk to that partner:

```console
$ spire-server entry create -parentID spiffe://example.org/cluster/prod-east -spiffeID spiffe://example.org/ns/payments/sa/gateway -selector k8s:ns:payments -selector k8s:sa:gateway -federatesWith spiffe://partner.example
```

On Kubernetes, the controller manager owns both halves. Declare the peer:

```yaml
apiVersion: spire.spiffe.io/v1alpha1
kind: ClusterFederatedTrustDomain
metadata:
  name: partner
spec:
  className: spire-mgmt-spire
  trustDomain: partner.example
  bundleEndpointURL: https://spire.partner.example:8443
  bundleEndpointProfile:
    type: https_spiffe
    endpointSPIFFEID: spiffe://partner.example/spire/server
  trustDomainBundle: |-
    { "keys": [ ... ] }                             # <1>
```

- `<1>` The partner's `bundle show -format spiffe` output, pasted once for bootstrap. Omit it for the `https_web` profile.

Then add `federatesWith: ["partner.example"]` to the `ClusterSPIFFEID` of each workload that needs the peer bundle.

Force a refresh when the partner tells you they rotated:

```console
$ spire-server federation refresh -id spiffe://partner.example
```

## SVIDs With Envoy and Service Meshes

Federation and registration decide who gets which identity; a proxy is often what uses it. A proxy in front of an application can terminate mutual TLS with the application's SVID, so the application code does not change. The SPIRE agent speaks the Secret Discovery Service (SDS) of [Envoy](/docs/envoy/), Envoy's API for receiving certificates at runtime, on the same socket as the Workload API. Envoy connects, is attested like any workload, and receives its certificate and validation context as SDS resources that the agent rotates in place, with no files and no restarts.

Point Envoy at the agent socket as a cluster:

```yaml
clusters:
  - name: spire_agent
    connect_timeout: 0.25s
    http2_protocol_options: {}
    load_assignment:
      cluster_name: spire_agent
      endpoints:
        - lb_endpoints:
            - endpoint:
                address:
                  pipe:
                    path: /tmp/spire-agent/public/api.sock
```

Request the certificate by SPIFFE ID and the trust bundle by trust domain:

```yaml
common_tls_context:
  tls_certificate_sds_secret_configs:
    - name: "spiffe://example.org/ns/payments/sa/api"   # <1>
      sds_config:
        resource_api_version: V3
        api_config_source:
          api_type: GRPC
          transport_api_version: V3
          grpc_services:
            envoy_grpc:
              cluster_name: spire_agent
  combined_validation_context:
    default_validation_context:
      match_typed_subject_alt_names:
        - san_type: URI
          matcher:
            exact: "spiffe://example.org/ns/web/sa/frontend"   # <2>
    validation_context_sds_secret_config:
      name: "spiffe://example.org"                           # <3>
      sds_config:
        resource_api_version: V3
        api_config_source:
          api_type: GRPC
          transport_api_version: V3
          grpc_services:
            envoy_grpc:
              cluster_name: spire_agent
```

- `<1>` The SPIFFE ID Envoy is registered as, or `default` for the single identity its entry grants.
- `<2>` Peer authorization by exact URI SAN. This is where SPIFFE policy lives in an Envoy deployment.
- `<3>` The bundle for one trust domain. `ROOTCA` names the agent's own domain; `ALL` returns the local bundle plus every federated bundle the Envoy entry names, and needs Envoy 1.18 or later.

The agent returns the validation context with Envoy's SPIFFE certificate validator, so Envoy checks each peer against the roots of that peer's own trust domain rather than one flat CA list. Set `disable_spiffe_cert_validation = true` in the agent's `sds` block only if you need plain X.509 chain validation.

Istio accepts SPIRE as its identity source through the same SDS mechanism. The current Istio integration guide installs the `spire` chart, registers pods that carry the label `spiffe.io/spire-managed-identity: "true"` through a `ClusterSPIFFEID`, and patches the sidecar template to mount the CSI volume where the proxy looks for it:

```yaml
spec:
  meshConfig:
    trustDomain: example.org                       # <1>
  values:
    sidecarInjectorWebhook:
      templates:
        spire: |
          labels:
            spiffe.io/spire-managed-identity: "true"
          spec:
            initContainers:                        # <2>
            - name: istio-proxy
              volumeMounts:
              - name: workload-socket
                mountPath: /run/secrets/workload-spiffe-uds
                readOnly: true
            volumes:
              - name: workload-socket
                csi:
                  driver: "csi.spiffe.io"
                  readOnly: true
```

- `<1>` Must equal the SPIRE trust domain, or the proxy rejects every SVID it is handed.
- `<2>` Istio injects `istio-proxy` as a native sidecar (an init container) by default on Kubernetes 1.33 and later. Patch `containers` instead if you disabled native sidecars; gateway templates always use `containers`.

Workloads opt in with the annotation `inject.istio.io/templates: "sidecar,spire"`. Check the certificate the proxy actually loaded:

```console
$ istioctl proxy-config secret deploy/api -n payments -o json
```

The Istio guide covers sidecar mode only; it does not describe ambient mode with SPIRE.

## Upstream Authorities

By default, the SPIRE server creates its own self-signed root CA, and every SVID chains to it. An **upstream authority** plugin makes it an intermediate under a CA you already run, so SPIRE-issued SVIDs chain to a root your other systems trust, and rebuilding the server does not change the root every consumer pins. Designing that root and intermediate hierarchy is covered in the [mTLS and X.509 Field Manual](/docs/mtls_x509/). The built-in plugins include `disk`, `cert-manager`, `vault`, `aws_pca`, `awssecret`, `gcp_cas` and `spire` (a parent SPIRE server, for nested deployments in which one SPIRE server signs the CA of another, such as one per site under a central server).

Chain under a CA whose key is on disk; the key file holds a single PEM key:

```hcl
UpstreamAuthority "disk" {
    plugin_data {
        key_file_path = "/opt/spire/conf/server/upstream_ca.key"
        cert_file_path = "/opt/spire/conf/server/upstream_ca.crt"   # <1>
        bundle_file_path = "/opt/spire/conf/server/upstream_root.crt"   # <2>
    }
}
```

- `<1>` Self-signed root: exactly one certificate. Intermediate: the intermediate followed by every certificate up to, but not including, the trusted root.
- `<2>` Required when `cert_file_path` is an intermediate; it is the set of roots that becomes the trust bundle.

On Kubernetes, ask [cert-manager](/docs/cert_manager/) to sign the SPIRE intermediate instead of handling keys yourself. The server creates a `CertificateRequest` against the issuer you name on each CA rotation:

```hcl
UpstreamAuthority "cert-manager" {
    plugin_data {
        namespace = "spire-server"                 # <1>
        issuer_name = "spire-ca"
        issuer_kind = "ClusterIssuer"              # <2>
        issuer_group = "cert-manager.io"
    }
}
```

- `<1>` The namespace in which `CertificateRequest` objects are created; the server's service account needs `create` on them there.
- `<2>` `Issuer` (the default) or `ClusterIssuer`. The issuer must be able to sign CA certificates, so a CA or Vault issuer works and an ACME issuer does not.

In the Helm chart the same plugin is `spire-server.upstreamAuthority.certManager.enabled: true`, and the chart creates the RBAC.

Because `ca_ttl` becomes a request to the upstream, confirm the upstream is willing to issue CAs for that lifetime on every renewal. An issuer with a shorter maximum clips it, and the server then logs `shortened_lifetime` warnings for SVIDs. Read what the server actually holds:

```console
$ spire-server bundle show | openssl crl2pkcs7 -nocrl -certfile /dev/stdin | openssl pkcs7 -print_certs -noout
```

:::caution
Taint or revoke an upstream-issued authority only in coordination with whoever runs the upstream CA. `spire-server upstreamauthority taint` and `revoke` act on the upstream's certificate as SPIRE sees it; they do not revoke anything in the upstream CA itself.
:::

## Back Up and Restore the Server

The server holds the state that defines your trust domain, so back it up before you change anything on it. Two things matter:

- The **datastore** holds every registration entry, every attested agent and the federated bundles. With SQLite it is one file; with PostgreSQL or MySQL it is the `spire` database.
- The **`disk` KeyManager file** (`keys_path`, `/opt/spire/data/server/keys.json` in the single-host install) holds the CA private keys.

A lost datastore means every agent must re-attest and every entry must be recreated. A lost key file means a new root CA that every consumer which pins the old one must learn. With an [upstream authority](#upstream-authorities), the root belongs to the upstream CA, but the intermediate keys are still in the key file.

On the single host, create a backup directory that only root can read, because the key file is a CA private key:

```console
$ sudo install -d -m 0700 /var/backups/spire
```

Copy the SQLite datastore with SQLite's online backup command, which gives a consistent copy while the server runs. A plain `cp` of a database that is being written can produce a corrupt copy. Install your distribution's `sqlite3` package if the command is missing:

```console
$ sudo sqlite3 /opt/spire/data/server/datastore.sqlite3 ".backup '/var/backups/spire/datastore.sqlite3'"
```

Copy the key file:

```console
$ sudo cp -p /opt/spire/data/server/keys.json /var/backups/spire/keys.json
```

For PostgreSQL or MySQL, back up the `spire` database with the database's own tools, as the [Databases Field Manual](/docs/databases/) describes. On Kubernetes, back up the external database, or the server's PersistentVolume when it holds SQLite.

To restore on a single host, stop the server, put both files back with `spire` as the owner, start the server, and run the deploy checks: `spire-server healthcheck`, then `spire-server agent list` to confirm the agents are still known. Rehearse the restore on a scratch host before you need it; the [Backup and Recovery Field Manual](/docs/backup_recovery/) covers restore rehearsals.

## Upgrading SPIRE

With a current backup, you can upgrade. SPIRE publishes a strict compatibility policy, and upgrades that ignore it break attestation. Servers within one cluster may differ by at most one minor version. Agents must not be newer than the oldest server they talk to, and may be up to one minor version older. So upgrade every server first, then the agents, one minor version at a time: 1.15.x to 1.16.0 is supported, 1.14.x to 1.16.0 is not. Upgrade servers one instance at a time, then agents one instance at a time.

Read the release notes for the version you are moving to before you start. SPIRE 1.16.0, for example, requires agent IDs under `/spire/agent`, requires `use_rootless_podman` for rootless Podman workload attestation, and removes the `use_sync_authorized_entries` agent option. A built-in plugin that changes behavior logs a warning tagged `alert_type=deprecated_config` for one minor version first, so search the logs for that string on the version you run today.

Back up the datastore and the server's key file before upgrading a server, as [Back Up and Restore the Server](#back-up-and-restore-the-server) shows. On Kubernetes, each chart release deploys one SPIRE version, so check which version the new chart deploys before you upgrade it. The chart supports upgrading one minor chart version at a time. An upgrade is a deliberate change to the `--version` pins: read the chart's upgrade notes, check whether the new chart needs a newer `spire-crds`, then re-run the `spire-crds` command from [On Kubernetes With Helm](#on-kubernetes-with-helm) with its new pin first, then the `spire` command with its new pin; `helm upgrade --install` upgrades an existing release.

## Air-Gapped Operation

An air-gapped network has no connection to the internet. Nothing in SPIRE needs the internet: it sends no telemetry home, checks for no updates and calls no external validation service. The work for a disconnected site is moving the release files onto the network and choosing options that do not depend on a public CA or a public time server.

Move the release tarball and its checksum file, verified on the connected side with `sha256sum -c` as shown in [Install on a Single Host](#install-on-a-single-host). Add the `spire-extras` tarball if you need the OIDC discovery provider. For Kubernetes, list the exact images the chart pulls:

```console
$ helm template spire spire --repo https://spiffe.github.io/helm-charts-hardened/ --version 0.31.1 -f values.yaml | grep 'image:' | sort -u
```

Mirror those images, set `global.spire.image.registry` in your values to your internal registry, and install the chart from a downloaded `.tgz` instead of `--repo`. The [Harbor Field Manual](/docs/harbor/) and the [Zarf Field Manual](/docs/zarf/) cover moving images onto a disconnected network.

Some options fail without internet access. Use the replacement in the right column:

| Avoid | Use Instead |
| --- | --- |
| `https_web` bundle endpoint with `acme` (automatic certificates from a public CA such as Let's Encrypt) | `https_spiffe` with a bootstrap bundle, or `https_web` with `serving_cert_file` from your internal PKI (public key infrastructure, your own CAs) |
| `trust_bundle_url` pointing at a public host | `trust_bundle_path` with the bundle placed by configuration management, or an internal HTTPS host |
| Hosts without a reliable time source | An internal NTP (Network Time Protocol) or PTP (Precision Time Protocol) source; SVID validity windows tolerate little clock difference |
| SQLite on a single server with no backup | PostgreSQL or MySQL with scheduled backups, as [Back Up and Restore the Server](#back-up-and-restore-the-server) describes |

Join tokens are the simplest bootstrap for an air-gapped VM fleet because they need no cloud metadata service. Generate them on the server host and deliver them with the agent configuration. Each is valid for 600 seconds by default, so raise `-ttl` (in seconds) when delivery takes longer:

```console
$ spire-server token generate -spiffeID spiffe://example.org/node/edge07 -ttl 3600
```

## Observability

An identity system fails late. When the server stops, nothing breaks at first, because workloads keep the SVIDs they hold. Then every SVID expires within one SVID lifetime, an hour with the defaults, and everything breaks together. SPIRE exposes health endpoints, Prometheus metrics, structured logs and an audit log, and the alerts that matter are about expiry and sync. The [Prometheus Field Manual](/docs/prometheus/) covers scraping and alert rules.

Turn on the HTTP health listener on both server and agent; the CLI `healthcheck` is for a human at a shell, the listener is for probes (it listens on `localhost:80` unless you set the address and port):

```hcl
health_checks {
    listener_enabled = true
    bind_address = "0.0.0.0"
    bind_port = "8080"
    live_path = "/live"
    ready_path = "/ready"
}
```

The chart configures these as Kubernetes probes for you. Probe the agent on a node:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/ready
```

Turn on Prometheus metrics. In a lab, serve them over plain HTTP on the loopback address only:

```hcl
telemetry {
    Prometheus {
        host = "127.0.0.1"
        port = 9988
    }
}
```

List what your build exposes, since the rendered metric names depend on the exporter and the `MetricPrefix` setting:

```console
$ curl -s http://127.0.0.1:9988/metrics | grep -v '^#' | cut -d'{' -f1 | sort -u
```

In production, serve the endpoint with the process's own SVID and accept only your Prometheus identity:

```hcl
telemetry {
    Prometheus {
        host = "0.0.0.0"
        port = 9988
        tls {
            use_spire_svid = true
            authorized_spiffe_ids = ["spiffe://example.org/ns/monitoring/sa/prometheus"]
        }
    }
}
```

With this block, the plain `curl` probe above no longer works, and changing `http` to `https` does not fix it. The listener accepts only a client that presents an X509-SVID for an authorized ID, and the server identifies itself by SPIFFE ID, which a hostname-checking HTTPS client does not verify. Give your scraper an SVID for the authorized ID, for example through `spiffe-helper` as in [Fetching an SVID From a Workload](#fetching-an-svid-from-a-workload), configure it to trust your bundle, and confirm the target's scrape status in Prometheus.

SPIRE's call counters carry a `status` label holding the gRPC status code, so one rule shape covers most failures: alert when the rate of a counter with `status` other than `OK` is above zero. The signals worth a page, by their documented metric keys:

| Metric Key | Alert When |
| --- | --- |
| `manager.x509_ca.rotate.ttl` (server) | The remaining CA lifetime falls below twice your longest SVID TTL; rotation is not completing |
| `ca.manager.x509_ca.prepare` (server) | Any call with `status` not `OK`; the next CA is not being prepared |
| `rpc.agent.v1.agent.attest_agent` (server) | A sustained non-`OK` rate; nodes cannot join or re-attest |
| `datastore.*` call counters (server) | Any non-`OK` status; the server cannot read or write entries and agents |
| `cache_manager.expiring_svids` (agent) | Above zero for longer than one rotation interval; the agent cannot reach a server |
| `manager.sync.fetch_entries_updates` (agent) | Non-`OK` status for several minutes; entries are stale |
| `workload_api.workload_attestation` (agent) | A rising non-`OK` rate; a workload attestor is failing on that node |

Add the two external checks SPIRE cannot do for itself: the server's port answers a TLS handshake from each node network, and the bundle endpoint (when federating) is reachable from each partner.

Logs are text by default; set `log_format = "json"` for a log pipeline. Index two strings: `alert_type=shortened_lifetime` (TTL misconfiguration, or an upstream clipping the CA) and `No identity issued` (a workload called the socket and matched nothing, logged at error level). To include the selectors the agent observed for a rejected caller, allow their prefixes in the agent configuration; selector values can carry sensitive data, so list only prefixes you are willing to log:

```hcl
agent {
    log_selectors = ["k8s:ns", "k8s:sa", "unix:user"]
}
```

Turn on the server audit log, which records every API call with the caller's identity, when a compliance regime requires it (`audit_log_exclude_agent_sync` drops the high-volume agent sync records):

```hcl
server {
    audit_log_enabled = true
}
```

For a quick summary without metrics, ask the server for its uptime, its counts of agents, entries and federated bundles, and its own SVID chain:

```console
$ spire-server debug getinfo
```

You can change the agent's log level at runtime without a restart, which is how you catch an intermittent attestation failure. The `logger` commands use the agent's admin API, which is off by default. Turn it on with `admin_socket_path` in the `agent` block. The agent refuses to start if the admin socket is in the directory that holds the Workload API socket, or below it, because workloads must not reach the admin API:

```hcl
agent {
    admin_socket_path = "/tmp/spire-agent/private/admin.sock"
}
```

Raise the level to `debug`:

```console
$ spire-agent logger set -level debug
```

Reset it when done:

```console
$ spire-agent logger reset
```

## Failure Modes and Fixes

Each entry below is named for what you see. Work through the causes in order; the first is the most likely. Commands use the plain `spire-server` and `spire-agent` form from [Running the CLI on Each Layout](#running-the-cli-on-each-layout).

### Helm Install Fails With a Must Be Set Error

Symptom: `helm install`, `helm upgrade` or `helm template` stops with `<field> must be set`, and nothing is deployed.

Cause: `global.spire.recommendations.enabled: true` turns on the chart's strict mode, and one of `trustDomain`, `clusterName`, `caSubject.organization` or `caSubject.commonName` still holds the chart's sample value (`example.org`, `example-cluster` or `Example`). The field named in the error is the one to fix.

Fix: set the real value in `values.yaml` and run the install command again. Choose both names carefully: the trust domain is part of every SPIFFE ID, and the cluster name is part of every agent ID and every `k8s_psat:cluster` selector.

### Server Does Not Start

Symptom: `systemctl status spire-server` shows the unit restarting, or the `spire-server-0` pod is in `CrashLoopBackOff`, and `spire-server healthcheck` fails.

Check the configuration file first; a syntax error or an invalid value stops the server at startup:

```console
$ sudo /opt/spire/bin/spire-server validate -config /opt/spire/conf/server/server.conf
```

If the file is valid, read the last error in the log:

```console
$ sudo journalctl -u spire-server.service -n 50 --no-pager
```

On Kubernetes, read the log of the previous, failed container:

```console
$ kubectl logs -n spire-server spire-server-0 -c spire-server --previous
```

The common causes, by what the log says:

- `permission denied` on a path under `data_dir`: the server runs as `spire` but the directory belongs to another user. Fix the owner with `chown -R spire:spire` on the data directory.
- A database connection error: the datastore host, port or password is wrong, or the database is down. Test the connection with the database's own client from the server host.
- A plugin error naming the KeyManager or UpstreamAuthority: the key file or the upstream CA files are missing or unreadable. Restore them from backup, as [Back Up and Restore the Server](#back-up-and-restore-the-server) describes.

### Agent Cannot Attest

Symptom: the agent starts, logs an attestation failure and never becomes healthy; `spire-server agent list` does not show it.

Confirm the agent can reach the server port and see which server answers:

```console
$ openssl s_client -connect spire.example.test:8081 </dev/null 2>/dev/null | openssl x509 -noout -subject -ext subjectAltName
```

The SAN must contain `spiffe://example.org/spire/server` with your trust domain. A different trust domain means the agent points at the wrong server, or `trust_domain` differs between the two configuration files.

For a join-token agent, the usual causes are a token already used (tokens are single use), a token older than its TTL (600 seconds by default), or a token generated on a different server. Generate a fresh one and restart the agent with it. If a join-token agent attested once and now fails after a restart, check whether its data directory survived; the agent's SVID lives there, and without it a used token cannot re-attest. Evict the old record and re-join:

```console
$ spire-server agent evict -spiffeID spiffe://example.org/spire/agent/join_token/<token>
```

For PSAT, three names must agree: the `cluster` in the agent configuration, the key under `clusters` in the server configuration, and the `k8s_psat:cluster:<name>` selector in any node alias. Then find the server's service account:

```console
$ kubectl get pod -n spire-server spire-server-0 -o jsonpath='{.spec.serviceAccountName}'
```

Check that it can review tokens:

```console
$ kubectl auth can-i create tokenreviews.authentication.k8s.io --as=system:serviceaccount:spire-server:<service-account>
```

A `no` means the chart's RBAC was not applied. Also confirm the agent's service account is in `service_account_allow_list` and that the projected token audience is `spire-server` on both sides.

### Workload Gets No SVID

Symptom: the workload's SDK reports `PermissionDenied: no identity issued`, or `spire-agent api fetch x509` run as that workload returns the same.

The agent found no entry whose selectors are all present on the caller and whose parent is this agent or an alias it matches. Work from the agent's view. Add the selector prefixes you use to `log_selectors`, provoke the fetch again, and read the `No identity issued` line in the agent log, which then lists the observed selectors.

Compare them with the entry you expected to match:

```console
$ spire-server entry show -spiffeID spiffe://example.org/ns/payments/sa/api
```

Then check that this agent is entitled to that entry. The entry's parent ID must be this agent's ID, or a node alias whose node selectors this agent has:

```console
$ spire-server agent show -spiffeID <agent-spiffe-id>
```

An entry that lists a selector the agent's attestors cannot produce (a `k8s:` selector on a host running only the `unix` attestor, for example) can never match. An entry created a moment ago may not have synced yet; the agent polls the server for entry updates, so wait a few seconds before concluding the selectors are wrong. On Kubernetes, a `ClusterSPIFFEID` without the chart's `className` produces no entries at all.

### Workload Gets the Wrong Identity

Symptom: the entry exists, the parent is right, the attestor is loaded, and the fetch returns an identity you did not expect, or several.

The common mistakes, each visible by comparing observed selectors with the entry:

- `k8s:sa` is the pod's service account, which defaults to `default`. A Deployment that never set `serviceAccountName` matches `k8s:sa:default`, and so does every other such pod in the namespace.
- `k8s:container-image` carries the image ID the runtime reports, which may be a digest rather than the tag you deployed. Match on `k8s:pod-label` or `k8s:sa` instead, or use the digest form deliberately.
- `unix:user` is the name the agent resolves for the caller's UID on the agent's host. A process in a container with its own `/etc/passwd` has a different name there; the agent sees the host's view.
- Two entries whose selectors are both subsets of the caller's both match, and the workload receives both SVIDs. Narrow the broader one, or set the `hint` field (available on `ClusterStaticEntry` and through the server API, not the `entry create` CLI) and select by hint in the SDK.

List every entry that would match a given set of selectors, from the server's side:

```console
$ spire-server entry show -selector k8s:ns:payments -selector k8s:sa:default
```

### Peers Report an Unknown Authority

Symptom: peers reject a workload's SVID with an unknown-authority error even though the SVID is fresh; or an agent that was offline for days now logs that it cannot verify the server.

Within one trust domain, the usual cause is a consumer that copied `bundle.0.pem` to a file and never refreshed it, and the server then rotated its CA. Consumers must read the bundle from the Workload API continuously. Confirm the live bundle holds the authority the SVID chains to:

```console
$ spire-server bundle show | openssl crl2pkcs7 -nocrl -certfile /dev/stdin | openssl pkcs7 -print_certs -noout
```

For an agent whose bootstrap bundle is too old, refresh the file and restart the agent. With `rebootstrap_mode = "always"` or `"auto"` the agent re-reads its configured bundle source itself, `rebootstrap_delay` (10 minutes by default) after it first sees a server it does not trust. Refresh the file by hand on a single host:

```console
$ sudo /opt/spire/bin/spire-server bundle show | sudo tee /opt/spire/conf/agent/bootstrap.crt > /dev/null
```

For a federated peer, force a refresh:

```console
$ spire-server federation refresh -id spiffe://partner.example
```

### Fresh SVID Rejected as Expired or Not Yet Valid

Symptom: a freshly issued SVID is rejected as not yet valid, or as expired; the agent logs certificate validity errors seconds after a successful fetch.

The cause is almost always clock skew: the clocks on two hosts disagree. X.509 validity is checked against the verifier's clock. For example, a verifier whose clock is 20 minutes behind rejects a certificate the server minted a moment ago as not yet valid. A verifier 20 minutes ahead treats every 1-hour SVID as expired 20 minutes early. Check that the host clock is synchronized:

```console
$ timedatectl show -p NTPSynchronized -p TimeUSec
```

Read the SVID's validity window and compare it with `date -u`:

```console
$ openssl x509 -in /tmp/svid/svid.0.pem -noout -dates
```

Fix the time source. Do not lengthen the TTL to hide the skew: a host whose clock is behind still rejects new certificates as not yet valid, whatever their lifetime.

### Workload Cannot Open the Agent Socket

Symptom: the workload reports `permission denied` or `no such file or directory` connecting to the Workload API socket.

Check the socket exists and what owns it:

```console
$ ls -l /tmp/spire-agent/public/api.sock
```

The agent creates the socket world-accessible on purpose; attestation, not file permissions, decides who gets an identity. `permission denied` therefore points at a parent directory: every one must be traversable by the caller's user. `no such file or directory` means the agent is not running, is bound to a different `socket_path`, or (in a pod) the CSI volume is missing or the pod started on a node whose agent is not ready.

In a pod, confirm the mount landed and the socket name matches what the agent creates:

```console
$ kubectl exec -n payments deploy/api -- ls -l /spiffe-workload-api/
```

The chart's agent socket is `spire-agent.sock`, and the chart's `socketAlternate.names` list adds `socket` as a second name for workloads you cannot reconfigure. A workload configured for `api.sock` looks for a file that is never created.

### Every Workload Loses Its Identity at Once

Symptom: across many nodes at the same time, workloads fail mutual TLS with expired certificates, or their SDKs report that they cannot fetch an SVID.

The most likely cause is that agents could not reach a server for longer than the remaining lifetime of the SVIDs they held. Agents keep serving cached SVIDs while the server is down, so the failure appears up to one SVID lifetime after the server stopped. Check the server first:

```console
$ spire-server healthcheck
```

If the server is healthy, check from an affected node that the server port answers, with the `openssl s_client` command from [Agent Cannot Attest](#agent-cannot-attest). A firewall change or a moved server address produces the same symptom. The agent metric `cache_manager.expiring_svids` above zero confirms that the agent holds SVIDs it cannot renew.

If the server starts but `spire-server agent list` is empty, the datastore was lost or replaced. Every agent must re-attest and every entry must exist again: restore the datastore from backup, as [Back Up and Restore the Server](#back-up-and-restore-the-server) describes.

Fix the server or the network path first. An agent whose own SVID is still valid renews the workload SVIDs on its next attempt, without a restart. The agent's own SVID also lasts 1 hour by default (the server setting `agent_ttl` defaults to `default_x509_svid_ttl`), so after a longer outage the agent logs that its SVID expired and shuts down. When it starts again, it attests from the beginning: a Kubernetes agent does this by itself when its pod restarts, and a join-token agent needs a new token, as [Agent Cannot Attest](#agent-cannot-attest) describes. To survive the next outage, run more than one server replica against a shared database, and set the agent's `availability_target` as [Rotation and TTLs](#rotation-and-ttls) explains.

## Quick Reference

These tables collect the commands and values from the body. For how to run `spire-server` and `spire-agent` on your layout, see [Running the CLI on Each Layout](#running-the-cli-on-each-layout).

Deploy and maintain:

| Task | Command |
| --- | --- |
| Install the Kubernetes CRDs | `helm upgrade --install -n spire-mgmt spire-crds spire-crds --repo https://spiffe.github.io/helm-charts-hardened/ --version 0.6.1 --create-namespace` |
| Install or upgrade the Kubernetes chart | `helm upgrade --install -n spire-mgmt spire spire --repo https://spiffe.github.io/helm-charts-hardened/ --version 0.31.1 -f values.yaml` |
| Start the Compose lab | `docker compose up -d spire-server`, then `docker compose up -d spire-agent` after the token and bundle are in place |
| Back up the SQLite datastore | `sudo sqlite3 /opt/spire/data/server/datastore.sqlite3 ".backup '/var/backups/spire/datastore.sqlite3'"` |
| Back up the server key file | `sudo cp -p /opt/spire/data/server/keys.json /var/backups/spire/keys.json` |

Server:

| Command | Purpose |
| --- | --- |
| `spire-server healthcheck` | `Server is healthy.` or not |
| `spire-server validate -config <file>` | Check a configuration file before restarting |
| `spire-server token generate -spiffeID <id> -ttl <seconds>` | One-time join token for a new agent |
| `spire-server agent list` | Attested agents, type, expiry |
| `spire-server agent show -spiffeID <id>` | One agent with its node selectors |
| `spire-server agent evict -spiffeID <id>` | Forget an agent; it may re-attest |
| `spire-server agent ban -spiffeID <id>` | Forget an agent; it may not re-attest |
| `spire-server entry create -parentID <id> -spiffeID <id> -selector <t:v>` | Register a workload |
| `spire-server entry create -spiffeID <id> -selector <node-selector> -node` | Node alias for a group of agents |
| `spire-server entry show -spiffeID <id>` | Entries by ID, `-parentID` or `-selector` |
| `spire-server entry update -entryID <id> ...` | Change an entry in place |
| `spire-server entry delete -entryID <id>` | Remove an entry |
| `spire-server bundle show -format spiffe` | Export this trust domain's bundle |
| `spire-server bundle set -format spiffe -id spiffe://<td> -path <file>` | Import a peer bundle |
| `spire-server bundle list` | Federated bundles held |
| `spire-server federation create -trustDomain <td> -bundleEndpointURL <url> -bundleEndpointProfile <p>` | Add a peer at runtime |
| `spire-server federation list` | Peers |
| `spire-server federation refresh -id spiffe://<td>` | Fetch a peer bundle now |
| `spire-server localauthority x509 show` | CA authorities and their state |
| `spire-server localauthority x509 prepare` | Stage a new CA |
| `spire-server localauthority x509 activate -authorityID <id>` | Switch signing to it |
| `spire-server localauthority x509 taint -authorityID <id>` | Force early rotation off an old CA |
| `spire-server x509 mint -spiffeID <id> -ttl <duration> -write <dir>` | Mint an SVID by hand for a test (`-ttl` takes a duration such as `1h`) |
| `spire-server debug getinfo` | Uptime, counts, server SVID chain |

Agent, from the node or inside a pod that mounts the socket. `api` commands show the identity of whoever runs them:

| Command | Purpose |
| --- | --- |
| `spire-agent healthcheck` | `Agent is healthy.` or not |
| `spire-agent api fetch x509` | What the caller would receive |
| `spire-agent api fetch x509 -write <dir>` | Same, as PEM files in an existing directory |
| `spire-agent api fetch jwt -audience <aud>` | A JWT-SVID for one audience |
| `spire-agent api validate jwt -audience <aud> -svid <token>` | Verify a peer's JWT-SVID |
| `spire-agent api watch` | Stream updates as SVIDs rotate |
| `spire-agent logger set -level debug` | Raise the log level without a restart (needs `admin_socket_path`) |
| `spire-agent logger reset` | Back to the configured level |

Defaults to remember:

| Setting | Default |
| --- | --- |
| Server port | 8081 |
| Server API socket | `/tmp/spire-server/private/api.sock` |
| Agent socket | `/tmp/spire-agent/public/api.sock`; chart: `/run/spire/agent-sockets/spire-agent.sock`; in pods: `/spiffe-workload-api/spire-agent.sock` |
| `ca_ttl` | 24h |
| X509-SVID TTL | 1h, renewed at about half |
| JWT-SVID TTL | 5m |
| Join token TTL | 600 seconds |
| Next CA prepared, activated | At 1/2 and 1/6 of the CA lifetime remaining |

## Sources

- [SPIFFE and SPIRE documentation](https://spiffe.io/docs/latest/) (concepts, deployment and integration guides)
- [SPIFFE standards](https://github.com/spiffe/spiffe/tree/main/standards) (SPIFFE ID, X509-SVID, JWT-SVID, Trust Domain and Bundle, Workload API and Federation)
- [SPIRE server reference at v1.16.0](https://github.com/spiffe/spire/blob/v1.16.0/doc/spire_server.md) (configuration defaults, federation, CLI)
- [SPIRE agent reference at v1.16.0](https://github.com/spiffe/spire/blob/v1.16.0/doc/spire_agent.md) (bootstrap and rebootstrapping, availability target, SDS, CLI)
- [SPIRE plugin and telemetry references](https://github.com/spiffe/spire/tree/v1.16.0/doc) (`k8s_psat`, `join_token`, `tpm_devid`, `unix`, `k8s`, `disk`, `cert-manager`; metric keys and Prometheus TLS)
- [SPIRE CA manager source](https://github.com/spiffe/spire/blob/v1.16.0/pkg/server/ca/manager/manager.go) (CA preparation and activation thresholds)
- [SPIRE upgrade and compatibility policy](https://github.com/spiffe/spire/blob/v1.16.0/doc/upgrading.md) (version skew and upgrade order)
- [SPIRE 1.16.0 release notes](https://github.com/spiffe/spire/releases/tag/v1.16.0) (released 2026-11-05; agent ID path, `bootstrap_bundle_path`, `k8s_psat` UID check)
- [helm-charts-hardened `spire` chart](https://github.com/spiffe/helm-charts-hardened/tree/spire-0.31.1/charts/spire) (chart 0.31.1, production values, namespace layout, controller manager class name, one-minor-version upgrade notes) and [`spire-crds` chart at the same tag](https://github.com/spiffe/helm-charts-hardened/tree/spire-0.31.1/charts/spire-crds) (version 0.6.1)
- [SPIFFE downloads](https://spiffe.io/downloads/) (official `ghcr.io/spiffe/spire-server` and `ghcr.io/spiffe/spire-agent` container images, used for the Compose lab)
- [spire-controller-manager documentation](https://github.com/spiffe/spire-controller-manager/tree/v0.8.1/docs) (`ClusterSPIFFEID`, `ClusterStaticEntry` and `ClusterFederatedTrustDomain`)
- [SPIFFE CSI driver](https://github.com/spiffe/spiffe-csi) (ephemeral inline socket volume)
- [SPIRE tutorials](https://github.com/spiffe/spire-tutorials) (the plain-manifest Kubernetes quickstart and the Compose federation and nested SPIRE layouts)
- [go-spiffe](https://github.com/spiffe/go-spiffe) (the v2 library and its mTLS examples)
- [spiffe-helper](https://github.com/spiffe/spiffe-helper) (sidecar and `helper.conf` reference)
- [Istio SPIRE integration](https://istio.io/latest/docs/ops/integrations/spire/) (SDS, the `spire` injection template, native sidecars)
