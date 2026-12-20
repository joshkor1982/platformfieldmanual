---
title: "Caddy Field Manual"
description: "Run Caddy as a web server and reverse proxy with automatic HTTPS: write a Caddyfile, get certificates from ACME or a local CA, balance and health-check backends, deploy with Docker Compose or Kubernetes, run it disconnected, and fix the failures you meet most."
sidebar:
  label: "Caddy"
  order: 34
---

Download the [Caddy PDF](/field-manuals/caddy.pdf) for offline use, the [EPUB](/field-manuals/epub/caddy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#caddy-field-manual).

## About This Manual

This manual shows you how to run Caddy as a reverse proxy with automatic HTTPS. You start with a local-CA lab on Docker Compose or Kubernetes, then configure public certificates, backend routing, monitoring and recovery. It leaves out certificate fundamentals (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)), certificates inside Kubernetes (see the [cert-manager Field Manual](/docs/cert_manager/)), login in front of an application (see the [oauth2-proxy Field Manual](/docs/oauth2_proxy/)), PHP, layer 4 proxying, and Caddy as an ACME server. Read the [Networking Field Manual](/docs/networking/) and the [Docker Field Manual](/docs/docker/) first, and the [Kubernetes Field Manual](/docs/kubernetes/) for the Kubernetes path. To run Caddy now, go to [Deploy Caddy](#deploy-caddy). If a certificate or a request fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes). If you are new to Caddy, read [Purpose and Scope](#purpose-and-scope) first.

It was written against **Caddy 2.11.9** (released 2026-11-05), the image `caddy:2.11.9`, and the builder image `caddy:2.11.9-builder` with **xcaddy v0.4.7**. The lab backend is `traefik/whoami:v1.12.0`, and the manifests were validated against Kubernetes 1.37 schemas with kubeconform v0.8.0. Caddy is not a CNCF-hosted project: it appears in the CNCF landscape with no maturity level. Every directive, option, default and command was checked against the Caddy documentation, the Caddy source at v2.11.9 and the project repositories on 2026-12-12, and the Compose lab was run on that date. The `$` is the shell prompt; do not type it. Examples use `example.com`, `example.internal` and the documentation range `192.0.2.0/24`.

## Purpose and Scope

Caddy is a web server and reverse proxy written in Go under the Apache 2.0 license. A reverse proxy accepts requests from clients and forwards each one to the backend server that should answer it. Caddy's distinguishing feature is **automatic HTTPS**: when a site in the configuration has a host name, Caddy gets a TLS certificate for it, renews it before it expires, and redirects plain HTTP to HTTPS, with no extra tool.

Here is a complete configuration for a public site:

```caddyfile
app.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

When Caddy starts with this file, it does four things:

1. It sees the host name `app.example.com` and turns on automatic HTTPS for it.
2. It asks a public certificate authority (CA), Let's Encrypt by default, for a certificate through ACME (Automatic Certificate Management Environment, RFC 8555), the protocol public CAs use to issue certificates to software.
3. It listens on port 443 for HTTPS, and on port 80, where it answers plain HTTP with a `308 Permanent Redirect` to HTTPS.
4. It forwards each request to `127.0.0.1:8080` and adds `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host` headers, so the application knows the original client, scheme and host.

The figure shows who connects to whom on that host, and where the data directory and the admin API described in the table below live.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/caddy-light.svg" alt="Caddy serving app.example.com on one host. 1: a client connects to Caddy on port 443 for HTTPS; on port 80 Caddy answers with a 308 redirect to HTTPS. 2: Caddy forwards each request to the application at 127.0.0.1:8080. To get the certificate, Caddy places an ACME order with a public CA, Let's Encrypt by default, and the CA connects back to Caddy on port 80 or 443 to check the challenge. On the same host, Caddy keeps certificates, private keys and ACME account keys in its data directory, /data in the official image, and its admin API listens on localhost:2019, where only local processes such as caddy reload reach it." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/caddy-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Notice that the CA dials back into Caddy to check the HTTP-01 or TLS-ALPN-01 challenge, so port 80 or 443 must be reachable from the internet; the DNS-01 challenge needs no inbound connection. Certificates live in the data directory, and only local processes reach the admin API.</figcaption>
</figure>

The rest of this manual depends on six ideas:

| Idea | What It Means |
| --- | --- |
| Caddyfile | The human-written configuration format. Each **site block** starts with a **site address** and holds **directives**, such as `reverse_proxy` or `file_server`, that handle requests. |
| Site address | Decides the protocol. A host name or IP address means HTTPS with a managed certificate. A `http://` prefix, or a port with no host, means plain HTTP. |
| JSON config | Caddy's native configuration. A **config adapter** converts a Caddyfile to JSON before Caddy runs it. |
| Admin API | A REST API on `localhost:2019` by default. `caddy reload` and live changes go through it. |
| Data directory | Where Caddy stores certificates, private keys, ACME account keys and its local CA. In the official image this is `/data`. Losing it means getting every certificate again. |
| Local CA | A private CA that Caddy creates for itself. By default it signs certificates for IP addresses and for local or internal names, such as `localhost` and names ending in `.internal`. |

## Deploy Caddy

Caddy is a single binary, so it runs on a host, in a container, or as a Kubernetes workload. This section shows plain Kubernetes manifests and Docker Compose. Kubernetes with Helm does not apply: the Caddy project publishes no Helm chart for Caddy as a web server. Community charts on Artifact Hub, such as `alekc/caddy`, are maintained by individual contributors, and the `caddy-ingress-controller` chart belongs to an ingress project still marked work in progress (see [Run Caddy in Kubernetes](#run-caddy-in-kubernetes)).

Both paths run the same design. Caddy terminates HTTPS for `app.example.internal` with a certificate from its local CA, proxies to a `whoami` backend that echoes the request it receives, and answers a health check and Prometheus metrics on a separate plain HTTP port, 8081. Because `.internal` names never get public certificates, certificate issuance in this lab needs no public DNS record and no connection to a public CA. For disconnected use, preload the images and the validation schemas; the container or cluster network still resolves the backend's service name. [With Docker Compose](#with-docker-compose) explains each line of the Caddyfile.

### On Kubernetes With Manifests

Choose manifests when Caddy runs as one workload behind a Kubernetes Service, and a mainstream controller handles the cluster's own ingress. The file creates a namespace, the backend Deployment and Service, a ConfigMap with the Caddyfile, a PersistentVolumeClaim (PVC) for the data directory, and the Caddy Deployment and Service.

The pod runs as a non-root user with a read-only root file system. A non-root process cannot listen on ports below 1024 by default, so the global options move Caddy to ports 8080 and 8443, and the Service maps ports 80 and 443 onto them. Caddy's automatic redirect still sends clients to `https://app.example.internal/` without a port, because Caddy treats its configured `https_port` as internal. `skip_install_trust` stops Caddy from trying to add its root to the container's trust store, which a non-root process cannot write. Save this as `caddy-manifests.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: caddy-lab
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: whoami
  namespace: caddy-lab
spec:
  replicas: 2
  selector:
    matchLabels:
      app: whoami
  template:
    metadata:
      labels:
        app: whoami
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 65532
        runAsGroup: 65532
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: whoami
          image: traefik/whoami:v1.12.0
          args: ["--port", "8080"]
          ports:
            - name: http
              containerPort: 8080
          resources:
            requests:
              cpu: 10m
              memory: 16Mi
          readinessProbe:
            httpGet:
              path: /health
              port: http
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
---
apiVersion: v1
kind: Service
metadata:
  name: whoami
  namespace: caddy-lab
spec:
  selector:
    app: whoami
  ports:
    - name: http
      port: 8080
      targetPort: http
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: caddy-config
  namespace: caddy-lab
data:
  Caddyfile: |
    {
    	http_port 8080
    	https_port 8443
    	skip_install_trust
    	metrics
    }

    app.example.internal {
    	tls internal
    	encode zstd gzip
    	reverse_proxy whoami:8080 {
    		health_uri /health
    		health_interval 10s
    	}
    	log
    }

    :8081 {
    	respond /healthz 200
    	metrics /metrics
    }
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: caddy-data
  namespace: caddy-lab
spec:
  accessModes: ["ReadWriteOnce"]
  resources:
    requests:
      storage: 1Gi
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: caddy
  namespace: caddy-lab
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels:
      app: caddy
  template:
    metadata:
      labels:
        app: caddy
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 65532
        runAsGroup: 65532
        fsGroup: 65532
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: caddy
          image: caddy:2.11.9
          ports:
            - name: http
              containerPort: 8080
            - name: https
              containerPort: 8443
            - name: health
              containerPort: 8081
          resources:
            requests:
              cpu: 100m
              memory: 64Mi
            limits:
              memory: 256Mi
          readinessProbe:
            httpGet:
              path: /healthz
              port: health
          livenessProbe:
            httpGet:
              path: /healthz
              port: health
            periodSeconds: 20
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          volumeMounts:
            - name: caddyfile
              mountPath: /etc/caddy
              readOnly: true
            - name: data
              mountPath: /data
            - name: config
              mountPath: /config
      volumes:
        - name: caddyfile
          configMap:
            name: caddy-config
        - name: data
          persistentVolumeClaim:
            claimName: caddy-data
        - name: config
          emptyDir: {}
---
apiVersion: v1
kind: Service
metadata:
  name: caddy
  namespace: caddy-lab
spec:
  selector:
    app: caddy
  ports:
    - name: http
      port: 80
      targetPort: http
    - name: https
      port: 443
      targetPort: https
```

Three choices in this file matter for Caddy in particular:

- **The PVC holds `/data`.** The local CA's root key and every certificate live there. With an `emptyDir`, each new pod creates a new root, and every client that trusted the old one fails. `fsGroup` makes the volume writable by the non-root user.
- **One replica with the `Recreate` strategy.** `Recreate` avoids overlapping old and new Caddy pods. With a `ReadWriteOnce` volume, a rolling update can stall if the replacement lands on another node; pods on the same node may share the volume. `Recreate` trades that uncertainty for a short interruption during updates. [Run Caddy in Kubernetes](#run-caddy-in-kubernetes) covers more replicas.
- **`/config` is an `emptyDir`.** Caddy writes an automatic copy of its last configuration there. The ConfigMap is the source of truth, so that copy can be lost.

Validate the file before you apply it. This runs kubeconform in a container and contacts no cluster, but by default it pulls the image and downloads the Kubernetes schemas from GitHub:

```console
$ docker run --rm -v "$PWD:/work:ro" ghcr.io/yannh/kubeconform:v0.8.0 -strict -summary -kubernetes-version 1.37.0 /work/caddy-manifests.yaml
```

The summary reports 7 valid resources. For a disconnected run, preload the `ghcr.io/yannh/kubeconform:v0.8.0` image, and copy the `v1.37.0-standalone-strict` directory from the [`yannh/kubernetes-json-schema`](https://github.com/yannh/kubernetes-json-schema) repository into a `schemas` directory beside the manifest, so the path `schemas/v1.37.0-standalone-strict/deployment-apps-v1.json` exists. Then point `-schema-location` at the local copy:

```console
$ docker run --rm -v "$PWD:/work:ro" ghcr.io/yannh/kubeconform:v0.8.0 -strict -summary -kubernetes-version 1.37.0 -schema-location '/work/schemas/{{.NormalizedKubernetesVersion}}-standalone{{.StrictSuffix}}/{{.ResourceKind}}{{.KindSuffix}}.json' /work/caddy-manifests.yaml
```

Apply the file to your lab cluster:

```console
$ kubectl apply -f caddy-manifests.yaml
```

Wait for the Caddy Deployment. If the pod stays `Pending`, the cluster probably has no default StorageClass for the PVC; see the Kubernetes manual's [Check Storage Claims](/docs/kubernetes/#check-storage-claims):

```console
$ kubectl -n caddy-lab rollout status deploy/caddy
```

Copy the local CA's root certificate out of the pod, so that `curl` can verify the site:

```console
$ kubectl -n caddy-lab exec deploy/caddy -- cat /data/caddy/pki/authorities/local/root.crt > caddy-root.crt
```

Forward local port 8443 to the Service's HTTPS port. Leave this running in its own terminal:

```console
$ kubectl -n caddy-lab port-forward svc/caddy 8443:443
```

In a second terminal, send a request. `--resolve` makes `curl` connect to `127.0.0.1` while it uses `app.example.internal` for TLS and the `Host` header:

```console
$ curl --cacert caddy-root.crt --resolve app.example.internal:8443:127.0.0.1 https://app.example.internal:8443/
```

The response is the whoami page; its `X-Forwarded-Proto: https` line shows that Caddy terminated TLS. To change the configuration later, edit the ConfigMap, wait until the mounted file changes (the kubelet refreshes ConfigMap volumes periodically, which can take a minute or longer), then reload Caddy:

```console
$ kubectl -n caddy-lab exec deploy/caddy -- caddy reload --config /etc/caddy/Caddyfile
```

### With Docker Compose

Compose suits a single host that fronts containers on the same Docker network. Here Caddy runs as root inside the container, as the official image starts by default, and listens on the standard ports. Port 443 is also published for UDP, because Caddy serves HTTP/3 over UDP.

Create a directory for the Caddyfile next to your `compose.yaml`:

```console
$ mkdir conf
```

Save the Caddyfile as `conf/Caddyfile`. Caddyfiles are indented with tabs by convention, and `caddy fmt` rewrites a file into that form:

```caddyfile
{
	email admin@example.com
	skip_install_trust
	metrics
}

app.example.internal {
	tls internal
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
		-Server
	}
	reverse_proxy whoami:80 {
		health_uri /health
		health_interval 10s
	}
	log
}

:8081 {
	respond /healthz 200
	metrics /metrics
}
```

The first block has no name; it holds **global options**. `email` registers your address with an ACME CA once a site needs a public certificate. `tls internal` asks the local CA for the certificate; Caddy picks the local CA for `.internal` names on its own, but the explicit line states the intent. `reverse_proxy` forwards to the `whoami` service and checks its `/health` path every 10 seconds. `log` turns on access logs. The `:8081` block is plain HTTP because it has a port and no host name. [Serve Files, Set Headers and Redirect](#serve-files-set-headers-and-redirect) explains `encode` and `header`.

Save the service definition as `compose.yaml`. The health check uses the BusyBox `wget` that the image includes:

```yaml
name: caddy-lab

services:
  caddy:
    image: caddy:2.11.9
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "443:443/udp"
    volumes:
      - ./conf:/etc/caddy:ro
      - caddy_data:/data
      - caddy_config:/config
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8081/healthz"]
      interval: 30s
      timeout: 3s
      retries: 3
      start_period: 10s
    depends_on:
      - whoami

  whoami:
    image: traefik/whoami:v1.12.0
    restart: unless-stopped

volumes:
  caddy_data:
  caddy_config:
```

The named volumes matter most. `caddy_data` holds `/data`: the local CA, every certificate and private key, and the ACME account keys. `caddy_config` holds `/config`, the automatic copy of the last configuration. Without the data volume, every container recreation starts from nothing: Caddy creates a new local CA, and for public names it orders every certificate again, which spends rate limits.

Check the Compose file. The command prints nothing when the file is valid:

```console
$ docker compose config -q
```

Check the Caddyfile with the same image. The last line of output is `Valid configuration`:

```console
$ docker run --rm -v "$PWD/conf:/etc/caddy:ro" caddy:2.11.9 caddy validate --config /etc/caddy/Caddyfile
```

Start the services:

```console
$ docker compose up -d
```

Confirm that the `caddy` container reports `healthy`:

```console
$ docker compose ps
```

Copy the local CA's root certificate out of the data volume:

```console
$ docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
```

Send an HTTPS request that verifies the certificate against that root. The whoami page shows `X-Forwarded-Proto: https`:

```console
$ curl --cacert caddy-root.crt --resolve app.example.internal:443:127.0.0.1 https://app.example.internal/
```

Send plain HTTP and show only the headers. Caddy answers `308 Permanent Redirect` with `Location: https://app.example.internal/`:

```console
$ curl -sSI --resolve app.example.internal:80:127.0.0.1 http://app.example.internal/
```

Now prove that the data volume keeps the CA. Print the root's fingerprint:

```console
$ docker compose exec caddy cat /data/caddy/pki/authorities/local/root.crt | openssl x509 -noout -fingerprint -sha256
```

Remove the containers and the network, keeping the volumes:

```console
$ docker compose down
```

Start again. The fingerprint command prints the same value, and the HTTPS `curl` still succeeds with the root you copied:

```console
$ docker compose up -d
```

:::caution
`docker compose down -v` also deletes the named volumes, including the local CA and every certificate. Caddy then creates a new root, and `curl --cacert caddy-root.crt` fails with `unable to get local issuer certificate`. Run it only when you mean to start over.
:::

Both examples are lab starting points. For production, use real names as [Get Certificates Automatically](#get-certificates-automatically) describes, back up the data directory as [Reload, Upgrade and Back Up](#reload-upgrade-and-back-up) shows, keep credentials out of the Caddyfile as [the Secrets manual](/docs/secrets/) describes, and plan for more than one instance before the service carries traffic that cannot pause.

## Write a Caddyfile

With Caddy running, most of your work is editing the Caddyfile. A Caddyfile has at most one global options block, which comes first, then one or more site blocks. A site block can serve several addresses:

```caddyfile
example.com, www.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

A **matcher** limits a directive to some requests. The common forms are `*` (every request), a path such as `/api/*`, and a **named matcher**, which starts with `@` and can test headers, methods, client addresses and more:

```caddyfile
app.example.com {
	@internal_clients client_ip 192.0.2.0/24
	handle @internal_clients {
		reverse_proxy 127.0.0.1:9000
	}
	handle {
		respond "Forbidden" 403
	}
}
```

Remember this rule: **Caddy does not run directives in the order you write them.** The Caddyfile adapter sorts them into a fixed order; for example, `redir` runs before `respond`, `respond` before `reverse_proxy`, and `reverse_proxy` before `file_server`. To control the order, use `handle` blocks, which are mutually exclusive (the first match wins, and more specific paths are tried first), or a `route` block, which keeps the order you write.

Format a file into the standard layout, in place:

```console
$ caddy fmt --overwrite Caddyfile
```

Validate a file. Caddy loads every module as if starting, without serving:

```console
$ caddy validate --config Caddyfile
```

Show the JSON that the Caddyfile becomes. This is the most direct way to see what a directive does:

```console
$ caddy adapt --config Caddyfile --pretty
```

Apply the file to a running Caddy through the admin API:

```console
$ caddy reload --config Caddyfile
```

In the Compose lab, run the same commands inside the container, for example `docker compose exec -w /etc/caddy caddy caddy reload`.

## Choose Between the Caddyfile, JSON and the Admin API

Caddy accepts configuration three ways, and mixing them causes confusion, so choose one source of truth:

| Method | Use It When | What to Know |
| --- | --- | --- |
| Caddyfile | People edit the configuration and review it in Git. | Converted to JSON at load time. Covers almost every common need. |
| JSON file | A program generates the configuration, or you need a setting the Caddyfile does not expose. | The complete model. `caddy run --config caddy.json` loads it. |
| Admin API | A controller changes routes at runtime. | Changes live in memory and in the automatic copy in `/config`. A reload from a file replaces them. |

The admin API listens on `localhost:2019`, so any process in Caddy's network namespace reaches it: on a host install, every local process; in Kubernetes, every container in the same Pod, not only the Caddy container. Keep untrusted workloads out of that boundary, or use the Unix socket described in [Secure the Server](#secure-the-server). The `curl` commands below run on a host install; in the Compose lab use `docker compose exec caddy wget -qO- http://127.0.0.1:2019/config/` instead. Read the running configuration:

```console
$ curl -s http://localhost:2019/config/
```

Replace the running configuration with a JSON file:

```console
$ curl -s -X POST -H "Content-Type: application/json" --data-binary @caddy.json http://localhost:2019/load
```

When the API is your only source, `caddy run --resume` restarts Caddy from the automatic copy. When you use a Caddyfile, treat API changes as temporary.

## Get Certificates Automatically

Automatic HTTPS is the reason most teams choose Caddy, and it is where most first-day failures happen. Caddy decides per name. A public DNS name, such as `app.example.com`, gets a certificate from a public ACME CA. Local and internal names (`localhost`, names ending in `.localhost`, `.local`, `.internal` or `.home.arpa`) and IP addresses get one from the local CA by default. Some public CAs, including Let's Encrypt, now issue certificates for public IP addresses, but that needs an issuance configuration this manual does not cover. For a public name, three things must be true before Caddy starts: the name's A or AAAA record points at the server, at least one configured challenge can succeed (port 80 reachable for HTTP-01, port 443 for TLS-ALPN-01, or DNS-01 with no inbound connection), and the data directory is writable and persistent. A default web deployment exposes both ports anyway: 80 for redirects and HTTP-01, 443 for HTTPS and TLS-ALPN-01.

### ACME Domain Validation Challenges

Before a CA issues a certificate, it checks that you control the name. That check is a **challenge**:

| Challenge | How the CA Checks | Needs |
| --- | --- | --- |
| HTTP-01 | Fetches a token over HTTP on port 80 at the name. | Port 80 reachable from the CA. |
| TLS-ALPN-01 | Makes a special TLS handshake on port 443 at the name. | Port 443 reachable from the CA. |
| DNS-01 | Looks up a TXT record that Caddy writes under `_acme-challenge.<name>`. | A DNS provider module and an API credential. No open ports. |

HTTP-01 and TLS-ALPN-01 are on by default. DNS-01 needs configuration, and turning it on turns the other two off by default. DNS-01 is the only way to get a wildcard certificate such as `*.example.com` from Let's Encrypt, and the only way to get a public certificate for a server the internet cannot reach. [Build a Custom Binary With `xcaddy`](#build-a-custom-binary-with-xcaddy) adds a DNS provider module.

By default Caddy uses Let's Encrypt, then ZeroSSL if Let's Encrypt fails. If both fail, it retries in the background with exponential backoff, up to one day between attempts, for up to 30 days, using the Let's Encrypt staging environment during retries to protect your rate limits. Certificate work never blocks startup, so Caddy serves while it waits, and clients of a name with no certificate get a TLS handshake error.

Set an email address so the CA can warn you, and use the staging CA while you test. Staging certificates are not trusted by browsers, but staging has much higher limits:

```caddyfile
{
	email admin@example.com
	acme_ca https://acme-staging-v02.api.letsencrypt.org/directory
}
```

Remove the `acme_ca` line for production. Caddy renews when one third of a certificate's lifetime remains, or earlier when the CA asks through ACME Renewal Information (ARI, RFC 9773). For Let's Encrypt lifetimes and rate limits, see the cert-manager manual's [Planning for Let's Encrypt Lifetimes and Rate Limits](/docs/cert_manager/#planning-for-lets-encrypt-lifetimes-and-rate-limits); they apply to Caddy too. Instances that use the same storage share certificates and coordinate renewals through locks in it, so several instances behind a load balancer do not order the same certificate twice.

### Use the Local CA for Internal Names

The local CA gives internal services HTTPS without a public CA. Its files live in the data directory under `pki/authorities/local`:

| Certificate | Default Lifetime | Role |
| --- | --- | --- |
| Root (`Caddy Local Authority - <year> ECC Root`) | 3600 days (about 10 years) | The certificate clients trust. |
| Intermediate | 7 days | Signs site certificates; renewed automatically. |
| Site (leaf) certificate | 12 hours | Served to clients; renewed automatically. |

Because site certificates last 12 hours, clients must trust the root, never a single site certificate. Copy `root.crt` to each client's trust store; the TLS manual's [Adding a CA to a Trust Store](/docs/tls_certificates/#adding-a-ca-to-a-trust-store) covers each operating system. On a host where Caddy runs with enough privilege, `caddy trust` installs the root into that host's store. Use `tls internal` per site, or `local_certs` to send every site to the local CA:

```caddyfile
{
	local_certs
	skip_install_trust
}

app.example.internal, api.example.internal {
	reverse_proxy app:8080
}
```

Short lifetimes need correct clocks; see the TLS manual's [Certificate Is Not Yet Valid on One Host](/docs/tls_certificates/#certificate-is-not-yet-valid-on-one-host).

### Restrict On-Demand TLS

**On-demand TLS** gets a certificate during the first TLS handshake for a name, instead of at startup. It exists for platforms that serve names they cannot list in advance, such as a hosting service where customers point their own domains at your servers.

The risk is direct: anyone can point any DNS name at your address and make Caddy order certificates, which fills storage and spends rate limits. Caddy 2.11.9 refuses to load on-demand TLS for unlisted names from a public CA without a permission check. The usual check is an **ask endpoint**, an HTTP service you write that answers `2xx` only for names you allow:

```caddyfile
{
	on_demand_tls {
		ask http://127.0.0.1:9123/allowed
	}
}

https:// {
	tls {
		on_demand
	}
	reverse_proxy app:8080
}
```

Caddy calls the endpoint with `?domain=<name>` while the client's handshake waits, so answer in milliseconds from an indexed lookup of your customer records, with no DNS queries or other network calls. Never write an ask endpoint that allows every name.

## Proxy to Backends

Most deployments put Caddy in front of application servers. This section covers spreading requests, removing failed backends, and the headers backends receive.

### Spread Requests Across Backends

List several upstreams (backends) in one `reverse_proxy`. The default policy is `random`, and retries are off. This example picks the backend with the fewest active requests, retries for up to five seconds, and turns on both kinds of health check:

```caddyfile
app.example.com {
	reverse_proxy app1:8080 app2:8080 app3:8080 {
		lb_policy least_conn
		lb_retries 2
		lb_try_duration 5s

		health_uri /healthz
		health_interval 10s
		health_timeout 2s
		health_fails 2

		fail_duration 30s
		max_fails 3
		unhealthy_status 5xx
	}
}
```

Other policies include `round_robin`, `first` (primary and standby, in the order listed), `ip_hash` and `client_ip_hash` (the same client reaches the same backend), and `cookie`. A request whose connection failed is always retried while time remains; after a connection succeeded, only `GET` requests are retried by default.

### Remove Failed Backends With Health Checks

- **Active checks** run on a timer; `health_uri` or `health_port` turns them on. The defaults are a 30-second interval, a 5-second timeout and an expected `200`. Above, two failed checks in a row mark a backend down.
- **Passive checks** watch real requests; `fail_duration`, how long Caddy remembers a failure, turns them on. Above, three failures within 30 seconds mark a backend down.

When Caddy cannot connect to the backend it chose, it answers `502`. When every backend is marked down, it answers `503` with `no upstreams available`. Show each backend's active requests and remembered failures:

```console
$ curl -s http://localhost:2019/reverse_proxy/upstreams
```

### Know What Headers the Backend Receives

Caddy passes incoming headers through, including `Host`, and sets `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host`. It ignores those three when a client sends them, unless the request comes from a proxy you trust ([Trust Client Addresses Only From Your Proxies](#trust-client-addresses-only-from-your-proxies)). It also adds a `Via` header. For an HTTPS backend, use the `https://` scheme. Since Caddy 2.11.0, Caddy sets `Host` to the upstream's name for HTTPS upstreams, so the `header_up Host {upstream_hostport}` line in older guides is no longer needed. Change request headers with `header_up` and response headers with `header_down`:

```caddyfile
app.example.com {
	reverse_proxy https://backend.example.internal {
		header_up X-Request-Source "edge"
		header_down -X-Powered-By
	}
}
```

## Serve Files, Set Headers and Redirect

A single site often serves static files, proxies an API and sets security headers. This example does all three and redirects the `www` name to the bare name:

```caddyfile
www.example.com {
	redir https://example.com{uri} permanent
}

example.com {
	root /srv
	encode
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
		-Server
	}
	handle /api/* {
		reverse_proxy app1:8080 app2:8080
	}
	handle {
		try_files {path} /index.html
		file_server
	}
}
```

- `redir ... permanent` sends `301 Moved Permanently`. Use `308` when clients must repeat the same method, such as `POST`.
- `root /srv` sets the file directory, and `file_server` serves it. Directory listings stay off unless you add `browse`.
- `try_files {path} /index.html` serves the file if it exists and `index.html` otherwise, which single-page applications need.
- `encode` with no arguments compresses with Zstandard or gzip, chosen from the client's `Accept-Encoding`. Responses under 512 bytes are not compressed.
- `header` sets response headers, and a leading `-` removes one. Caddy does not add HSTS (`Strict-Transport-Security`) by default, and it sends `Server: Caddy` unless you remove it.

## Trust Client Addresses Only From Your Proxies

When clients connect to Caddy directly, each connection's address is the client's. When a load balancer or a CDN (content delivery network) sits in front, every connection comes from that proxy, and the client address arrives only in a header such as `X-Forwarded-For`. Caddy trusts no proxy by default, so logs, the `client_ip` matcher and backends all see the proxy's address. List the ranges of your proxies, and only those:

```caddyfile
{
	servers {
		trusted_proxies static 192.0.2.0/24
		trusted_proxies_strict
	}
}

app.example.com {
	reverse_proxy app:8080
	log
}
```

For requests from those ranges, Caddy reads the client address from `X-Forwarded-For` (or the headers in `client_ip_headers`) and passes the incoming `X-Forwarded-*` values to the backend. `trusted_proxies_strict` reads the header from right to left. Use it when the proxy appends the connecting address on the right, as most load balancers and CDNs do, because a client can write anything on the left. The shortcut `static private_ranges` trusts every private range; use it only when no client can connect from a private address. If the proxy speaks the PROXY protocol (a header at the start of each connection that carries the client address), use the `proxy_protocol` listener wrapper in the `servers` block, restricted with `allow` to the proxy's addresses.

## Read Logs and Metrics

Logs answer "what happened to this request"; metrics answer "how is the service doing". Caddy writes its process log to standard error. Access logs, one JSON record per request, are off until a site has a `log` directive. In the Compose lab, read the latest access records:

```console
$ docker compose logs --no-log-prefix caddy | grep http.log.access | tail -n 5
```

Each record holds `request.remote_ip` (the connection's address), `request.client_ip` (the real client, once proxies are trusted), `request.host`, `request.uri`, `status` and `duration`. Failed requests also produce a record from logger `http.log.error`, whose `msg` says why. To write access logs to a rotated file:

```caddyfile
app.example.com {
	log {
		output file /var/log/caddy/app-access.log {
			roll_size 100MiB
			roll_keep 10
		}
		format json
	}
	reverse_proxy app:8080
}
```

Metrics stay off until the `metrics` global option is set. The admin API then serves them at `localhost:2019/metrics`, which only local processes reach, so the lab also exposes them on port 8081 with the `metrics` directive. A Prometheus server on the same Docker network scrapes them with:

```yaml
scrape_configs:
  - job_name: caddy
    static_configs:
      - targets: ["caddy:8081"]
```

The metrics you use most are `caddy_http_requests_total`, `caddy_http_request_duration_seconds`, `caddy_reverse_proxy_upstreams_healthy` (1 or 0 per backend) and `caddy_config_last_reload_successful`. Alert when the last one is 0: a reload failed and Caddy still runs the old configuration. The [Prometheus Field Manual](/docs/prometheus/) covers scraping and alerting.

## Build a Custom Binary With `xcaddy`

Caddy modules are compiled into the binary; there is no runtime plugin loading. DNS provider modules for DNS-01 are the most common reason to build your own, because the standard image contains none. `xcaddy`, the official build tool, downloads Caddy and the modules you name and compiles them together. The builder image contains Go and `xcaddy`, so you need neither on your machine.

This Dockerfile adds the RFC 2136 module, which updates any DNS server that accepts standard dynamic updates, such as BIND, signed with a TSIG key (a shared secret). Pin Caddy and every module to a version:

```dockerfile
FROM caddy:2.11.9-builder AS builder
RUN xcaddy build v2.11.9 \
    --with github.com/caddy-dns/rfc2136@v1.0.0

FROM caddy:2.11.9
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
```

Build the image:

```console
$ docker build -t registry.example.test/platform/caddy:2.11.9-rfc2136 .
```

List the non-standard modules in it. The command prints `dns.providers.rfc2136`:

```console
$ docker run --rm registry.example.test/platform/caddy:2.11.9-rfc2136 caddy list-modules --skip-standard
```

Use the module in a site block. `{env.NAME}` placeholders read the key from environment variables, so the secret stays out of the file:

```caddyfile
*.example.com {
	tls {
		dns rfc2136 {
			key_name {env.TSIG_KEY_NAME}
			key_alg hmac-sha256
			key {env.TSIG_KEY}
			server 192.0.2.53:53
		}
	}
	reverse_proxy 127.0.0.1:8080
}
```

The `caddy-dns` organization on GitHub holds modules for many DNS providers, each maintained by the community, so check a module's activity before you depend on it. A configuration that names a module the binary lacks fails with `module not registered: dns.providers.<name>`. With Compose, replace the `image:` line with `build: .` and keep the Dockerfile beside `compose.yaml`.

## Run Caddy in Kubernetes

Kubernetes routes outside traffic into a cluster through an **ingress controller** (a proxy that implements Ingress objects) or a **Gateway API implementation** (a proxy that implements the newer Gateway and HTTPRoute objects). Caddy has a project for each, and neither is mainstream:

- **`caddyserver/ingress`** calls itself a work-in-progress ingress controller. Its newest controller image, `caddy/ingress:v0.2.1`, dates from 2023-11-20, and its newest chart, `caddy-ingress-controller` 1.3.0, from 2025-01-05. Recent commits are mostly dependency updates.
- **`caddyserver/gateway`** calls itself work in progress. Its only releases, v0.0.1 and v0.1.0, date from May 2024, and Caddy does not appear in the Gateway API project's list of implementations.

For the cluster edge, use a maintained controller, such as [Traefik](/docs/traefik/) or an [Envoy](/docs/envoy/)-based Gateway API implementation, with cert-manager for certificates. Run Caddy as an ordinary workload behind a Service when one application needs its features, as the manifests in [Deploy Caddy](#deploy-caddy) do. Plan these points:

- **More than one replica needs shared storage.** Replicas coordinate certificates only through the same storage. Mount a `ReadWriteMany` volume at `/data` in every replica, or let cert-manager issue the certificate into a Secret, mount it, and load it with `tls <cert_file> <key_file>`.
- **Public ACME from inside a cluster** needs the configured challenge to succeed: port 80 reachable at the name for HTTP-01 or port 443 for TLS-ALPN-01, usually through a Service of type `LoadBalancer`, or DNS-01 with no inbound port.
- **Client addresses.** A `LoadBalancer` or `NodePort` Service with the default `externalTrafficPolicy: Cluster` replaces the client address with a node address. `externalTrafficPolicy: Local` keeps it.
- **Probes.** Probe a dedicated health route, as port 8081 does in the lab. A probe through the site's HTTPS route exercises its TLS handshake and backend routing, but kubelet HTTPS probes skip certificate verification. Check certificate trust and hostname validity with a verifying client, such as the lab's `curl --cacert` request.

## Reload, Upgrade and Back Up

Caddy changes configuration without a restart, and it holds state worth protecting, so these routines are part of daily operation.

**Reload.** `caddy reload` sends the new configuration through the admin API. Caddy switches only if the new configuration loads; on any error, the old one keeps serving and the command exits non-zero. Since 2.11.0, `SIGUSR1` makes a process started with `caddy run --config <file>` reload that file:

```console
$ docker compose kill -s USR1 caddy
```

The official packages run Caddy as the `caddy` user under systemd, and `sudo systemctl reload caddy` reloads `/etc/caddy/Caddyfile`. `caddy run --watch` is for local development only. A configuration change aborts certificate orders in progress, so batch changes rather than reloading every few seconds.

**Upgrade.** Read the release notes for every version you skip; 2.11.9, for example, made conflicting `client_auth` settings a Caddyfile error. Validate your configuration with the new image, then change the pinned tag and recreate the container. Rolling back is changing the tag back:

```console
$ docker run --rm -v "$PWD/conf:/etc/caddy:ro" caddy:<new-version> caddy validate --config /etc/caddy/Caddyfile
```

**Back up.** The data directory holds private keys, ACME account keys and the local CA's root key, so protect a backup as a secret. `caddy storage export` (marked experimental) writes the storage to a tar archive; in the Compose lab:

```console
$ docker compose exec -T caddy caddy storage export -c /etc/caddy/Caddyfile -o - > caddy-storage.tar
```

`caddy storage import` restores it into empty storage before Caddy starts. A copy of the volume taken while Caddy is stopped also works. Restore before the first start on a new host, or Caddy creates a new local CA and orders new public certificates.

## Secure the Server

Caddy's defaults are reasonable: HTTPS by default, TLS 1.2 minimum and TLS 1.3 maximum, modern cipher suites. These settings close the remaining gaps:

- **Keep the admin API local.** Anyone who reaches it can replace the whole configuration. Never set `admin :2019` or `admin 0.0.0.0:2019`. For file-permission control, use a Unix socket in a directory the Caddy user owns, such as `admin unix//run/caddy/admin.sock`. `admin off` removes the API, and then every change needs a restart.
- **Run as a non-root user.** The packages use the `caddy` user. In a container, run non-root on high ports, as the Kubernetes manifests do.
- **Protect the data directory.** It holds private keys; only the Caddy user should read it.
- **Keep secrets out of the Caddyfile.** Use `{env.NAME}` placeholders and inject the variables from your secret store.
- **Set timeouts** with `timeouts` in the `servers` global option when clients are untrusted. By default Caddy allows 1 minute to read request headers and 5 minutes of idle keep-alive, and sets no limit on reading a request body.
- **Add login** in front of applications that have none with the `forward_auth` directive, which asks an authentication service before each request; see the [oauth2-proxy Field Manual](/docs/oauth2_proxy/).
- **Limit request bodies** where the application expects small requests:

```caddyfile
app.example.com {
	request_body {
		max_size 10MB
	}
	reverse_proxy app:8080
}
```

## Run Caddy Disconnected

On a network with no internet access, Caddy cannot reach a public CA. It still runs, but for any public-looking name it keeps retrying ACME while clients get handshake errors. Replace each public dependency with a local one, and pick one certificate source per site:

1. **The local CA.** Set `local_certs`, or `tls internal` per site, and distribute the root as in [Use the Local CA for Internal Names](#use-the-local-ca-for-internal-names).
2. **An internal ACME CA,** such as step-ca. `acme_ca_root` gives Caddy the CA's root so it trusts the ACME endpoint itself:

```caddyfile
{
	acme_ca https://ca.example.internal/acme/acme/directory
	acme_ca_root /etc/caddy/certs/internal-root.pem
	email platform@example.com
}

app.example.internal {
	reverse_proxy app:8080
}
```

3. **Certificate files issued by another process.** Caddy does not manage names covered by a loaded certificate and does not watch the files: after replacing them, run `caddy reload --force`, because a reload of an unchanged configuration does nothing. If the issuer's certificates carry an OCSP (Online Certificate Status Protocol) URL that Caddy cannot reach, turn stapling off:

```caddyfile
{
	ocsp_stapling off
}

app.example.internal {
	tls /etc/caddy/certs/app.crt /etc/caddy/certs/app.key
	reverse_proxy app:8080
}
```

Carry in `caddy:2.11.9`, any custom build and the backend images, pinned by digest. A custom build downloads Go modules, so build it on the connected side and move the image; see the Docker manual's [Save and Load for Disconnected Hosts](/docs/docker/#save-and-load-for-disconnected-hosts) and the [Zarf Field Manual](/docs/zarf/). Test a cold start (stop everything, then start) while disconnected, because a running instance hides startup dependencies.

## Failure Modes and Fixes

Start with Caddy's own log: certificate, reload and proxy errors all appear there, with a `logger` name that says which part failed. In the Compose lab, show the errors:

```console
$ docker compose logs --no-log-prefix caddy | grep '"level":"error"'
```

### Certificate Is Never Issued

Clients get a handshake error or a browser warning for a public name, and the log shows errors from `tls.obtain` or `tls.issuance.acme`. The usual causes, in order: the challenge port (80 for HTTP-01, 443 for TLS-ALPN-01) is not reachable from the internet; DNS for the name points elsewhere (check AAAA records too); a rate limit was hit (error type `urn:ietf:params:acme:error:rateLimited`); or the data directory is not writable. Check what public DNS returns for the name:

```console
$ dig +short app.example.com A app.example.com AAAA
```

From a host outside your network, check that port 80 answers:

```console
$ curl -sSI http://app.example.com/
```

Fix the record or the firewall, then reload. Test with the staging `acme_ca`. After a production rate limit, wait for it to expire; retries do not help. If you cannot open the ports, switch to DNS-01.

### Certificates and the Local CA Change After Every Restart

After a restart or redeploy, clients that trusted Caddy's root fail with `unable to get local issuer certificate`, and for public names the log shows new orders on every start. Cause: `/data` is not persistent. Compare the root fingerprint before and after a restart:

```console
$ docker compose exec caddy cat /data/caddy/pki/authorities/local/root.crt | openssl x509 -noout -fingerprint -sha256
```

A changed fingerprint confirms it. Mount a named volume (Compose) or a PVC (Kubernetes) at `/data`, then distribute the new root. On a host install, check that `/var/lib/caddy`, the `caddy` user's home, persists.

### Redirect Loop Behind Another Proxy or a CDN

The browser reports too many redirects. Show the first response without following it:

```console
$ curl -sSI https://app.example.com/
```

Two causes produce the loop:

- **The proxy in front ends TLS and connects to Caddy over plain HTTP.** Caddy answers with a `308` to HTTPS, the proxy calls Caddy over HTTP again, and so on. Make the proxy connect to Caddy over HTTPS, or serve the site on a `http://` address so Caddy does not redirect.
- **The application redirects to HTTPS** because it sees `X-Forwarded-Proto: http`. Caddy sets that header from its own connection unless the request comes from a trusted proxy. Add the proxy's ranges to `trusted_proxies`, so Caddy passes the proxy's `X-Forwarded-Proto: https` through.

### Logs and Backends Show the Proxy's Address, Not the Client's

Every access record shows the address of a load balancer, a CDN, a Kubernetes node or the Docker network gateway. Show the latest record:

```console
$ docker compose logs --no-log-prefix caddy | grep http.log.access | tail -n 1
```

If `client_ip` equals `remote_ip` and that address is your proxy, add the proxy's ranges with `trusted_proxies` and turn on `trusted_proxies_strict`. If it is a Kubernetes node, set `externalTrafficPolicy: Local` on the Service. If it is the Docker network gateway, Docker's port publishing relayed the connection, which is normal for requests from the same machine.

### Caddy Returns 502 or 503

The error page comes from Caddy, not the application, and the code tells you which case you have:

- **502 Bad Gateway:** Caddy could not connect to the chosen backend, resolve its name, or complete TLS with it. The error record says which, for example `dial tcp: lookup whoami ... no such host` or `connection refused`.
- **503 Service Unavailable** with `no upstreams available`: health checks marked every backend down.

Read the most recent error record:

```console
$ docker compose logs --no-log-prefix caddy | grep http.log.error | tail -n 1
```

For a 502 in Docker, remember that `localhost` is the Caddy container itself; name the backend by its service name and container port, not a published host port. For a 503, request the health path on one backend directly and compare the answer with `health_uri` and `health_status`.

### Caddy Orders Certificates for Names You Do Not Serve

Storage grows, the log shows orders for unknown names, and the CA returns rate-limit errors. Cause: on-demand TLS with an ask endpoint that allows too much, often one that answers `200` for every name. With the `debug` global option on for a short time, the log shows each name Caddy asks about:

```console
$ docker compose logs --no-log-prefix caddy | grep 'asking for permission for on-demand certificate'
```

Make the ask endpoint return `2xx` only for names in your customer records, reload, and delete the unwanted certificates from storage once orders stop.

### Reload Fails or the New Configuration Has No Effect

`caddy reload` exits non-zero and the site keeps its old behavior. The new configuration failed to load, so the old one stays. The error names the file, line and reason:

```text
adapting config using caddyfile: parsing caddyfile tokens for 'reverse_proxy': unrecognized subdirective health_interval_typo, at /etc/caddy/Caddyfile:16
```

See the same error without touching the running server:

```console
$ caddy validate --config Caddyfile
```

Common causes are a typo, a module the binary lacks (`module not registered`), on-demand TLS without a permission check (`on-demand TLS cannot be enabled without a permission module to prevent abuse`), and a certificate file path that does not exist. If the reload succeeds and nothing changes, check that you edited the file Caddy reads; in Kubernetes, the ConfigMap volume may not have refreshed yet.

### Clients Say the Certificate Is Not Trusted

`curl` reports `unable to get local issuer certificate`, or browsers warn, for a site that uses the local CA. The client does not trust Caddy's root. Show the issuer of the certificate Caddy serves:

```console
$ openssl s_client -connect 127.0.0.1:443 -servername app.example.internal </dev/null 2>/dev/null | openssl x509 -noout -issuer
```

`Caddy Local Authority - ECC Intermediate` means the local CA. Install the root from the data directory into the client's trust store; some browsers keep their own store. If a root that worked before stopped working, the data directory was lost; see [Certificates and the Local CA Change After Every Restart](#certificates-and-the-local-ca-change-after-every-restart).

### Caddy Will Not Start: Address Already in Use

The log ends with `listen tcp :443: bind: address already in use`, or the same for `:80`. Another server holds the port. Find it:

```console
$ sudo ss -ltnp 'sport = :443'
```

Stop the other server, or move Caddy with `http_port` and `https_port`. Public ACME with HTTP-01 or TLS-ALPN-01 still needs port 80 or 443 at the name, so forward them to Caddy's new ports.

## Choosing Caddy, nginx, HAProxy or Traefik

All four terminate TLS, route by host and path, balance across backends and check backend health, so the choice is rarely about a missing feature. The [nginx](/docs/nginx/), [HAProxy](/docs/haproxy/) and [Traefik](/docs/traefik/) manuals share one comparison: **nginx** suits a host that also serves static files, caches responses or carries many hand-written virtual hosts; **HAProxy** suits a dedicated load balancer with detailed health checks, connection queues, stick-table rate limits and a runtime API; **Traefik** suits platforms where services appear and disappear, because it builds routes from container labels or Kubernetes resources and gets certificates by itself through ACME.

**Caddy** suits a host or a small set of services where you want HTTPS with the least configuration: one Caddyfile you read top to bottom, ACME certificates without a separate tool, a local CA for internal names, and on-demand TLS for names you cannot list. The costs: certificate state lives in a data directory that you must persist and share between instances; plugins need a custom build; layer 4 proxying needs a third-party module; and in Kubernetes no Caddy controller is mainstream, so the cluster edge belongs to another proxy. For an xDS-driven proxy or a service mesh data plane, see the [Envoy Field Manual](/docs/envoy/).

If your team already runs one of them well, keep it unless you need a feature it lacks. Moving to another proxy for one feature usually takes more work than it saves.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `docker compose up -d` | Start the Compose lab |
| `docker compose ps` | Check the container's health |
| `docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt` | Copy the local CA root out |
| `curl --cacert caddy-root.crt --resolve app.example.internal:443:127.0.0.1 https://app.example.internal/` | Test HTTPS with the local CA |
| `docker compose exec -w /etc/caddy caddy caddy reload` | Reload the Caddyfile in Compose |
| `docker compose kill -s USR1 caddy` | Reload by signal (2.11.0 and later) |
| `kubectl apply -f caddy-manifests.yaml` | Deploy the manifests |
| `kubectl -n caddy-lab rollout status deploy/caddy` | Wait for the Caddy pod |
| `kubectl -n caddy-lab exec deploy/caddy -- caddy reload --config /etc/caddy/Caddyfile` | Reload in Kubernetes |
| `caddy validate --config Caddyfile` | Check a configuration without serving |
| `caddy adapt --config Caddyfile --pretty` | Show the JSON a Caddyfile becomes |
| `caddy fmt --overwrite Caddyfile` | Format a Caddyfile in place |
| `caddy reload --config Caddyfile` | Apply a configuration; the old one stays on error |
| `caddy reload --force` | Reload to pick up replaced certificate files |
| `caddy list-modules --skip-standard` | Non-standard modules in the binary |
| `caddy trust` | Install the local CA root on this host |
| `curl -s http://localhost:2019/config/` | Read the running configuration |
| `curl -s http://localhost:2019/reverse_proxy/upstreams` | Backend request counts and failures |

| Setting | Default | Meaning |
| --- | --- | --- |
| `admin` | `localhost:2019` | Admin API address; keep it local |
| `http_port` / `https_port` | `80` / `443` | Listening ports for HTTP and HTTPS |
| `acme_ca` | Let's Encrypt, then ZeroSSL | ACME directory; use staging while testing |
| `local_certs` | off | Send every site to the local CA |
| `on_demand_tls { ask <url> }` | none | Required permission check for on-demand TLS |
| `trusted_proxies static <ranges>` | none trusted | Proxies whose `X-Forwarded-*` headers Caddy believes |
| `lb_policy` | `random` | How `reverse_proxy` picks a backend |
| `health_interval` / `health_timeout` | `30s` / `5s` | Active health check timing |
| `fail_duration` | `0` (passive checks off) | How long a failure counts against a backend |
| Local CA lifetimes | root 3600d, intermediate 7d, leaf 12h | Trust the root; the rest renew automatically |
| Data directory | `/data/caddy` (image), `/var/lib/caddy/.local/share/caddy` (packages) | Certificates, keys, local CA; must persist |

## Sources

- [Caddy 2.11.9 release notes](https://github.com/caddyserver/caddy/releases/tag/v2.11.9): version, release date and breaking changes.
- [Automatic HTTPS](https://caddyserver.com/docs/automatic-https): internal names, ACME challenges, issuer fallback, retries, on-demand TLS, storage and the local CA.
- [Caddyfile global options](https://caddyserver.com/docs/caddyfile/options): `admin`, ports, ACME and local CA options, `on_demand_tls`, `ocsp_stapling`, trusted proxies, `proxy_protocol`, timeouts, metrics and renewal timing.
- [`tls` directive](https://caddyserver.com/docs/caddyfile/directives/tls): `internal`, certificate files, DNS challenge, on-demand TLS and local CA lifetimes.
- [`reverse_proxy` directive](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy): load balancing, retries, health checks, default headers and HTTPS upstreams.
- [Caddyfile directives](https://caddyserver.com/docs/caddyfile/directives): the fixed directive order.
- [Command line](https://caddyserver.com/docs/command-line): `reload`, `validate`, `adapt`, `fmt`, `list-modules`, `trust`, `storage` and `run --watch`.
- [Admin API](https://caddyserver.com/docs/api): `/load`, `/config/` and `/reverse_proxy/upstreams`.
- [Keep Caddy running](https://caddyserver.com/docs/running): the recommended Compose file, reload commands and systemd paths.
- [Build from source](https://caddyserver.com/docs/build): `xcaddy` and the builder image.
- [Monitoring Caddy with metrics](https://caddyserver.com/docs/metrics): enabling metrics and the admin `/metrics` endpoint.
- [Conventions](https://caddyserver.com/docs/conventions): data and config directory locations.
- [Caddy on Docker Hub](https://hub.docker.com/_/caddy): the `2.11.9` and `2.11.9-builder` tags.
- [`caddy-dns/rfc2136`](https://github.com/caddy-dns/rfc2136): the RFC 2136 DNS module and its syntax.
- [`caddyserver/ingress`](https://github.com/caddyserver/ingress) and [`caddyserver/gateway`](https://github.com/caddyserver/gateway): the state of the Caddy Kubernetes controllers.
- [Gateway API implementations](https://gateway-api.sigs.k8s.io/docs/implementations/list/): the list of implementations.
- [kubeconform](https://github.com/yannh/kubeconform): the offline manifest validator.
- [RFC 8555](https://www.rfc-editor.org/rfc/rfc8555) and [RFC 9773](https://www.rfc-editor.org/rfc/rfc9773): ACME and ACME Renewal Information.
