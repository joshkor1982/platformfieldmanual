---
title: "oauth2-proxy Field Manual"
description: "Put an OIDC login in front of any web app: provider setup, cookies, who gets in, header trust, nginx and Traefik integration, and redirect-loop debugging."
sidebar:
  label: "oauth2-proxy"
  order: 55
---

Download the [oauth2-proxy PDF](/field-manuals/oauth2_proxy.pdf) for offline use, the [EPUB](/field-manuals/epub/oauth2_proxy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#oauth2-proxy-field-manual).

## About This Manual

This manual adds OpenID Connect (OIDC) login to a web application that has no login of its own, using oauth2-proxy. It covers deployment, session settings, access rules, identity-header trust and login failures. It leaves out the providers that do not speak OIDC and the alpha YAML configuration format. You need a working OIDC identity provider, a gateway such as [nginx](/docs/nginx/) or [Traefik](/docs/traefik/) that terminates TLS (the encryption behind HTTPS), and the OAuth 2.0 and OIDC terms (issuer, client, scopes, tokens) that the [Keycloak Field Manual](/docs/keycloak/#oauth-20-and-oidc-core-concepts) defines.

Every flag, default, endpoint and log message was checked on 2026-12-12 against the official documentation and the source of **oauth2-proxy v7.15.6** (released 2026-11-05). [Deploy oauth2-proxy](#deploy-oauth2-proxy) pins the project's official Helm chart, **`oauth2-proxy/oauth2-proxy` 10.7.4**, whose `appVersion` matches v7.15.6 exactly. Examples protect `https://app.example.org` with a Keycloak realm whose issuer is `https://auth.example.org/realms/demo`; substitute your own issuer. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders. If a login fails or loops, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

## Purpose and Scope

oauth2-proxy is a small reverse proxy that handles login for an application. A reverse proxy is a server that receives requests on behalf of another server and passes them on. oauth2-proxy answers every request first. It sends anyone without a valid session to the identity provider (IdP), the service that checks passwords and issues tokens. It lets everyone else through, with their identity attached as HTTP headers. The application never sees a password or a token unless you choose to pass one to it.

For example, an internal metrics dashboard has no login. You put oauth2-proxy in front of it and register oauth2-proxy as a client at Keycloak. A visitor who opens the dashboard goes to Keycloak, signs in, and comes back with a session cookie. oauth2-proxy then checks that the visitor is in the `operators` group and passes the request to the dashboard with `X-Forwarded-Email: alice@example.org` attached.

In OAuth terms, oauth2-proxy is a confidential client of your IdP: a client that runs on a server and can keep a client secret. It uses the authorization code flow, in which the browser carries a short-lived code back to the proxy and the proxy exchanges that code for tokens. It validates the ID token it receives (the IdP's signed statement of who signed in) and turns it into its own session. The [Keycloak Field Manual](/docs/keycloak/#oauth-20-and-oidc-core-concepts) explains these terms and flows; this manual uses them the same way.

### The Parts and What Each Does

| Part | What It Does |
| --- | --- |
| Identity provider (IdP) | Signs the person in and issues tokens. Any OIDC issuer works: Keycloak, Ory Hydra, Okta, Entra ID, Google. |
| Client | oauth2-proxy's registration at the IdP: client ID, client secret, the allowed redirect URI and the allowed scopes. Give each proxy its own. |
| oauth2-proxy | Runs the login flow, validates the ID token, applies its allow rules, stores the session, and forwards the request or answers a gateway. |
| Session cookie | `_oauth2_proxy` by default. Holds the encrypted session, or only a ticket that points to a session kept on the server. |
| CSRF cookie | Protects one login flow against cross-site request forgery (CSRF), where another site tricks the browser into finishing a login it did not start. Lives 15 minutes by default. |
| Upstream | The application. In reverse proxy mode it receives `X-Forwarded-User`, `X-Forwarded-Email`, `X-Forwarded-Groups` and `X-Forwarded-Preferred-Username`. |
| Gateway (optional) | nginx or Traefik in front, either routing to the proxy or asking it for a verdict on each request. |

### The Endpoints It Owns

Every path under `/oauth2/` belongs to the proxy, not the application. `--proxy-prefix` changes the prefix. The `rd` parameter that several paths take means "redirect destination": where the browser goes when the step is done.

| Path | Purpose |
| --- | --- |
| `/oauth2/start` | Sets a CSRF cookie and redirects to the IdP. Takes `rd=<path>` for where to land afterwards. |
| `/oauth2/callback` | The redirect URI. Exchanges the code for tokens, validates them and sets the session cookie. |
| `/oauth2/sign_in` | The sign-in page with a provider button, or a direct redirect with `--skip-provider-button`. |
| `/oauth2/sign_out` | Clears the proxy's cookies. Takes `rd=<url>`, checked against `--whitelist-domain`. |
| `/oauth2/auth` | Answers `202` with a valid session and `401` without. nginx `auth_request` and Traefik `forwardAuth` call it. |
| `/oauth2/userinfo` | Returns the session's user, email, groups and preferred username as JSON. |
| `/ping` | Liveness: `200` whenever the process serves HTTP. |
| `/ready` | Readiness: `200` only when underlying connections, such as Redis, are up. |

### One Login, Step by Step

1. The browser requests `https://app.example.org/page` with no session cookie. The proxy sets a CSRF cookie and redirects to the IdP (through its sign-in page unless `--skip-provider-button` is set).
2. The IdP signs the person in and redirects back to `/oauth2/callback?code=...&state=...`.
3. The proxy checks `state` against the CSRF cookie, redeems the code at the token endpoint, and verifies the ID token's signature, issuer and audience.
4. It applies the allow rules: email domain, allowed groups, allowed emails. A failure here is a `403`.
5. It writes the session cookie and redirects to `/page`. From then on, each request carries the cookie and passes without a login.

The figure shows the same login as three passes through the proxy, numbered in order.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/oauth2_proxy-light.svg" alt="One login through oauth2-proxy, in three passes. With no session: 1, the browser asks for /page; 2, oauth2-proxy sets a CSRF cookie and redirects the browser to the IdP sign-in page. On the callback: 3, after sign-in the IdP redirects the browser to /oauth2/callback with a code and a state value, and the proxy checks the state against the CSRF cookie; 4, the proxy redeems the code at the IdP token endpoint; 5, it verifies the ID token and applies its allow rules, answering 403 if a rule fails; 6, it sets the _oauth2_proxy session cookie and redirects the browser back to /page. Signed in: 7, the browser sends /page with the cookie; 8, the proxy finds a valid session and forwards the request to the upstream app with X-Forwarded-User and X-Forwarded-Email headers. The app never sees a password or a token." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/oauth2_proxy-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>The browser carries only redirects, the one-time code and the session cookie; the proxy redeems the code with the IdP directly. The app sees only the signed-in request, with the user's identity in X-Forwarded headers.</figcaption>
</figure>

## Choose a Deployment Mode

Before you write any configuration, decide how oauth2-proxy sits in front of the application. There are two ways, and the choice decides which headers the application may trust later.

**Reverse proxy mode** puts oauth2-proxy in the request path. The gateway, or the browser, talks to oauth2-proxy, and oauth2-proxy forwards to the application set in `--upstream`. One hop does both authentication and proxying. This is the simpler pattern and the right default for one application.

**Auth-request mode** keeps the gateway in the request path. The gateway proxies to the application and, before each request, asks oauth2-proxy for a verdict. The proxy never touches application traffic. It returns identity in `X-Auth-Request-*` response headers, which the gateway copies onto the upstream request.

| | Reverse Proxy Mode | Auth-Request Mode |
| --- | --- | --- |
| Who forwards to the app | oauth2-proxy | The gateway |
| Identity headers upstream | The `X-Forwarded-*` headers the proxy sets | Whatever the gateway copies from `X-Auth-Request-*` |
| Gateway config | One route to the proxy | A subrequest or forwardAuth middleware, plus a route for `/oauth2/` |
| Main cost | One more hop for every byte | Gateway-specific redirect handling |

In either mode, prefer one proxy per application: its own container, its own client at the IdP and its own cookie scoped to that application's host name. A shared proxy in front of several applications means one stolen cookie or one wrong allow rule affects all of them.

## Configure the Provider

With the mode chosen, connect the proxy to your IdP. The commands here and in the deployment sections need Docker or another container runtime, `curl` and `jq`. oauth2-proxy reads every flag from an environment variable named `OAUTH2_PROXY_` plus the flag name in capitals with underscores. Flags that take a list use the plural: `--email-domain` becomes `OAUTH2_PROXY_EMAIL_DOMAINS`.

First, register a confidential client at the IdP with these settings:

- The standard (authorization code) flow is on.
- Direct access grants (password login through the API) are off.
- The redirect URI is `https://app.example.org/oauth2/callback`.

Next, read the issuer's discovery document, the JSON file at a well-known path that lists the IdP's endpoints. It names the exact issuer string and the endpoints the proxy uses:

```console
$ curl -s https://auth.example.org/realms/demo/.well-known/openid-configuration | jq '{issuer, authorization_endpoint, token_endpoint, jwks_uri}'
```

The proxy compares the issuer as a plain string. Set `--oidc-issuer-url` to exactly what the `issuer` field says. Include a trailing slash only if the `issuer` field has one (Keycloak has none). Otherwise the proxy refuses to start with `issuer did not match the issuer returned by provider`.

The example below also turns on PKCE (Proof Key for Code Exchange). With PKCE, the proxy sends a hash of a random value when the login starts and proves it knows the value when it redeems the code, so a stolen code is useless to anyone else. Set it for every client.

This is a minimal environment file, `proxy.env`, for Keycloak in reverse proxy mode behind a gateway. `TRUSTED_PROXY_IPS` is the address range of the gateway; [Pass Identity Headers to the App Safely](#pass-identity-headers-to-the-app-safely) explains why it matters.

```ini
OAUTH2_PROXY_PROVIDER=keycloak-oidc
OAUTH2_PROXY_OIDC_ISSUER_URL=https://auth.example.org/realms/demo
OAUTH2_PROXY_CLIENT_ID=app-proxy
OAUTH2_PROXY_CLIENT_SECRET_FILE=/run/secrets/client-secret
OAUTH2_PROXY_COOKIE_SECRET=<cookie-secret>
OAUTH2_PROXY_REDIRECT_URL=https://app.example.org/oauth2/callback
OAUTH2_PROXY_CODE_CHALLENGE_METHOD=S256
OAUTH2_PROXY_EMAIL_DOMAINS=*
OAUTH2_PROXY_HTTP_ADDRESS=0.0.0.0:4180
OAUTH2_PROXY_UPSTREAMS=http://app:8080
OAUTH2_PROXY_REVERSE_PROXY=true
OAUTH2_PROXY_TRUSTED_PROXY_IPS=172.18.0.0/16
```

Save the client secret from the IdP in a file named `client-secret`, with no trailing newline, and generate the cookie secret as [The Cookie Secret](#the-cookie-secret) shows.

Validate the configuration without starting the proxy. This is useful in CI. It reports an invalid setting and exits instead of serving:

```console
$ docker run --rm --env-file proxy.env -v "$PWD/client-secret:/run/secrets/client-secret:ro" quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 --config-test
```

Run the proxy in the background to try the configuration. This command publishes no port. Use it to read the startup log with `docker logs app-proxy`; the Compose setup in [Deploy oauth2-proxy](#deploy-oauth2-proxy) publishes port 4180:

```console
$ docker run -d --name app-proxy --env-file proxy.env -v "$PWD/client-secret:/run/secrets/client-secret:ro" quay.io/oauth2-proxy/oauth2-proxy:v7.15.6
```

These are the provider flags you set most:

| Flag | Default | Use It To |
| --- | --- | --- |
| `--provider` | `google` | Pick the provider type. Use `oidc` for any standards-compliant issuer, or `keycloak-oidc` for Keycloak, which adds `--allowed-role`. |
| `--oidc-issuer-url` | none | Point at the issuer. Must match the discovery document's `issuer` exactly. |
| `--client-id`, `--client-secret` | none | Identify this proxy to the IdP. |
| `--client-secret-file` | none | Read the secret from a file (no trailing newline) instead of the environment; you can rotate the file in place. |
| `--redirect-url` | derived from the request | Set the callback URL. Must be registered at the IdP, character for character. |
| `--scope` | `openid email profile` for OIDC; when you leave it unset and set `--allowed-group`, `groups` is added | Request scopes. Add `offline_access` where the IdP needs it for a refresh token. |
| `--oidc-groups-claim` | `groups` | Read groups from another claim. |
| `--oidc-email-claim` | `email` | Read the email from another claim. |
| `--code-challenge-method` | none | Use PKCE; set `S256`. The startup log warns when the provider supports PKCE and you have not set it. |
| `--skip-oidc-discovery` | `false` | Supply `--login-url`, `--redeem-url` and `--oidc-jwks-url` by hand, for an issuer with no working discovery document. |
| `--http-address` | `127.0.0.1:4180` | Set the listen address. In a container, set `0.0.0.0:4180` or nothing outside the container can connect. |
| `--prompt` | none | Send the OIDC `prompt` parameter (`none`, `login`, `consent`, `select_account`). Takes priority over `--approval-prompt` (default `force`). |
| `--insecure-oidc-allow-unverified-email` | `false` | Accept an ID token whose `email_verified` claim is false. Leave it off unless the IdP never verifies addresses. |

With Keycloak, the oauth2-proxy Keycloak guide also adds an Audience mapper to the client. The mapper puts the client ID in the access token's `aud` (audience) claim as well as the ID token's. Without it, the proxy logs `audience from claim aud with value [...] does not match with any of allowed audiences`.

### The Cookie Secret

The cookie secret encrypts and signs every session cookie. oauth2-proxy accepts it in two forms:

1. It first tries to decode the value as base64 with the URL-safe alphabet (`-` and `_`, not `+` and `/`). If that gives 16, 24 or 32 bytes, it uses the decoded bytes.
2. Otherwise it uses the raw string, which must then be 16, 24 or 32 characters long.

This rule causes a common startup failure. `openssl rand -base64 32` produces 44 characters in the standard alphabet. The value passes only when the output happens to contain no `+` or `/`, so the same command works on one run and fails on the next.

Generate a secret that always passes (32 hexadecimal characters, which decode as URL-safe base64 to 24 bytes):

```console
$ openssl rand -hex 16
```

Or generate the form the project documents, a URL-safe base64 string of 32 random bytes:

```console
$ openssl rand -base64 32 | tr -- '+/' '-_'
```

:::caution
Rotating the cookie secret invalidates every existing session at once; every user signs in again on their next request. Rotate in a planned window, never as a side effect of an unrelated redeploy.
:::

## Deploy oauth2-proxy

The `docker run` commands above prove that a configuration works. This section runs the proxy as a standing service. oauth2-proxy is a stateless HTTP process with no database of its own, so it runs equally well as a Kubernetes Deployment or a Compose service. Pick one of the three methods below.

### On Kubernetes With Helm

Choose Helm for the normal case. oauth2-proxy has no operator and no plain manifests of its own, so Helm is the project's only packaged install path. The project publishes the official chart, [`oauth2-proxy/oauth2-proxy` on Artifact Hub](https://artifacthub.io/packages/helm/oauth2-proxy/oauth2-proxy), from the `oauth2-proxy/manifests` repository. The [Helm manual](/docs/helm/) covers Helm itself.

Add the chart repository:

```console
$ helm repo add oauth2-proxy https://oauth2-proxy.github.io/manifests
```

Update the local chart index:

```console
$ helm repo update oauth2-proxy
```

Create the namespace. The credentials Secret must exist in it before the install:

```console
$ kubectl create namespace app
```

Create the Secret the chart reads, so credentials stay out of the values file. The chart expects the keys `client-id`, `client-secret` and `cookie-secret`:

```console
$ kubectl create secret generic oauth2-proxy-creds -n app --from-literal=client-id=app-proxy --from-literal=client-secret='<client-secret>' --from-literal=cookie-secret='<cookie-secret>'
```

Save `values.yaml` with the settings you change: which Secret to read, the provider configuration, and the ingress that gets traffic to the proxy. The provider configuration goes in `config.configFile`, in the config-file form of the same settings as `proxy.env` (lowercase, with the `OAUTH2_PROXY_` prefix removed). The upstream is the application's Kubernetes Service, named `<service>.<namespace>.svc.cluster.local`; here a Service named `app` in the namespace `app`.

```yaml
config:
  # A Secret you create yourself, with keys client-id, client-secret and
  # cookie-secret; the chart never stores them in the values file.
  existingSecret: oauth2-proxy-creds
  configFile: |
    provider = "keycloak-oidc"
    oidc_issuer_url = "https://auth.example.org/realms/demo"
    redirect_url = "https://app.example.org/oauth2/callback"
    code_challenge_method = "S256"
    email_domains = [ "*" ]
    upstreams = [ "http://app.app.svc.cluster.local:8080" ]

extraArgs:
  # Any flag without its own values.yaml key goes here.
  reverse-proxy: "true"
  # The address range of the ingress controller pods.
  trusted-proxy-ip: "<pod-cidr>"

ingress:
  enabled: true
  className: nginx
  hosts:
    - app.example.org
```

The chart also has `config.emailDomains` and `config.upstreams` keys, but a `config.configFile` you set replaces the file those keys generate. Keep both settings in `configFile`, as shown above. The chart already sets `--http-address=0.0.0.0:4180` for you.

Install the chart into the namespace, pinned to the release this manual checked:

```console
$ helm install app-proxy oauth2-proxy/oauth2-proxy --version 10.7.4 --namespace app --create-namespace -f values.yaml
```

Confirm the pod is running:

```console
$ kubectl get pods -n app -l app.kubernetes.io/instance=app-proxy
```

Confirm the proxy answers from inside the cluster. The chart's Service listens on port 80 and forwards to the container's port 4180, so the URL has no port. Expect `200`:

```console
$ kubectl run -n app curl-test --rm -it --image=curlimages/curl --restart=Never -- curl -s -o /dev/null -w '%{http_code}\n' http://app-proxy-oauth2-proxy.app.svc.cluster.local/ping
```

### On Kubernetes With Manifests

Skip hand-written manifests unless a cluster policy forbids Helm. oauth2-proxy publishes no manifests of its own, so anything you apply directly is a Deployment and Service you maintain yourself, with none of the chart's upgrade or templating support. Where that tradeoff is acceptable, pin the image, set resource requests, and probe `/ready` and `/ping`, the same endpoints the chart's own probes use. The `--http-address` argument is required here: the chart sets it for you, but a hand-written Deployment that leaves it out listens on `127.0.0.1` only, and both probes fail.

Save this as `oauth2-proxy.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: oauth2-proxy
  namespace: app
spec:
  replicas: 2
  selector:
    matchLabels:
      app: oauth2-proxy
  template:
    metadata:
      labels:
        app: oauth2-proxy
    spec:
      securityContext:
        runAsNonRoot: true
      containers:
        - name: oauth2-proxy
          image: quay.io/oauth2-proxy/oauth2-proxy:v7.15.6
          args:
            - --config=/etc/oauth2-proxy/oauth2_proxy.cfg
            - --http-address=0.0.0.0:4180
          env:
            - name: OAUTH2_PROXY_CLIENT_ID
              valueFrom:
                secretKeyRef:
                  name: oauth2-proxy-creds
                  key: client-id
            - name: OAUTH2_PROXY_CLIENT_SECRET
              valueFrom:
                secretKeyRef:
                  name: oauth2-proxy-creds
                  key: client-secret
            - name: OAUTH2_PROXY_COOKIE_SECRET
              valueFrom:
                secretKeyRef:
                  name: oauth2-proxy-creds
                  key: cookie-secret
          ports:
            - name: http
              containerPort: 4180
          resources:
            requests:
              cpu: 50m
              memory: 64Mi
            limits:
              memory: 128Mi
          readinessProbe:
            httpGet:
              path: /ready
              port: http
            initialDelaySeconds: 5
          livenessProbe:
            httpGet:
              path: /ping
              port: http
            initialDelaySeconds: 10
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
          volumeMounts:
            - name: config
              mountPath: /etc/oauth2-proxy
      volumes:
        - name: config
          configMap:
            name: oauth2-proxy-config
---
apiVersion: v1
kind: Service
metadata:
  name: oauth2-proxy
  namespace: app
spec:
  selector:
    app: oauth2-proxy
  ports:
    - port: 4180
      targetPort: http
```

The Deployment mounts a ConfigMap and reads the same credentials Secret as the Helm install. Create the Secret with the same `kubectl create secret` command. Save the `configFile` content from the Helm values above as `oauth2_proxy.cfg`, then create the ConfigMap from it:

```console
$ kubectl create configmap oauth2-proxy-config -n app --from-file=oauth2_proxy.cfg
```

Apply the Deployment and Service:

```console
$ kubectl apply -f oauth2-proxy.yaml
```

### With Docker Compose

Choose Compose for a lab or a single host without Kubernetes. The default image has no shell, `curl` or `wget`, so a healthcheck that runs a command inside the container needs the `-alpine` variant of the same release. This `compose.yaml` reuses `proxy.env` and `client-secret` from [Configure the Provider](#configure-the-provider) and adds a Redis session store, which keeps large sessions out of browser cookies and lets sign-out delete the session on the server ([Move Sessions to a Store Instead of the Cookie](#move-sessions-to-a-store-instead-of-the-cookie) explains the store). Cookie-backed sessions also survive a proxy restart when the cookie secret and the related settings stay the same, so Redis is not needed for that, and it adds a dependency that needs its own persistence and availability plan:

```yaml
services:
  redis:
    image: redis:8.2
    command: ["redis-server", "--requirepass", "<redis-password>"]
    volumes:
      - oauth2-proxy-redis:/data
    healthcheck:
      test: ["CMD", "redis-cli", "-a", "<redis-password>", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  oauth2-proxy:
    image: quay.io/oauth2-proxy/oauth2-proxy:v7.15.6-alpine
    env_file: proxy.env
    environment:
      OAUTH2_PROXY_SESSION_STORE_TYPE: redis
      OAUTH2_PROXY_REDIS_CONNECTION_URL: redis://redis:6379
      OAUTH2_PROXY_REDIS_PASSWORD: "<redis-password>"
    volumes:
      - ./client-secret:/run/secrets/client-secret:ro
    ports:
      - "127.0.0.1:4180:4180"
    depends_on:
      redis:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:4180/ping"]
      interval: 15s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  oauth2-proxy-redis:
```

Bring the stack up:

```console
$ docker compose up -d
```

Confirm both containers are healthy:

```console
$ docker compose ps
```

Confirm the proxy answers. Expect `200`:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4180/ping
```

To complete a reverse proxy mode lab, add your application's service to this file and point `OAUTH2_PROXY_UPSTREAMS` in `proxy.env` at it.

### Before Production

Treat the three methods above as a starting point. Before production:

- Move `client-secret`, the cookie secret and the Redis password out of files and environment variables into a secret store (see the [Secrets Field Manual](/docs/secrets/)).
- Terminate real TLS in front of the proxy (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)).
- Run at least two replicas behind a load balancer, so a restart of one replica does not stop sign-in. All replicas share the same cookie secret.

## Set Cookie Scope and Session Lifetime

Once the proxy runs, the session cookie is what keeps a user signed in. Its scope and lifetime decide both how often users sign in and how much one stolen cookie can open.

| Flag | Default | Use It To |
| --- | --- | --- |
| `--cookie-name` | `_oauth2_proxy` | Rename the cookie, for example to run two proxies on one host. The docs suggest a `__Host-` or `__Secure-` prefix. |
| `--cookie-domain` | request host | Scope the cookie. Leave unset unless you want single sign-on across subdomains. |
| `--cookie-path` | `/` | Limit the cookie to a path. |
| `--cookie-secure` | `true` | Send only over HTTPS. Turn off only for a plain-HTTP lab. |
| `--cookie-httponly` | `true` | Hide the cookie from page JavaScript. |
| `--cookie-samesite` | empty | `lax`, `strict`, `none` or empty. `lax` suits most applications. |
| `--cookie-expire` | `168h` | Bound a session's life. `0` makes a browser-session cookie. |
| `--cookie-refresh` | `0` (off) | Refresh tokens at the IdP after this age. Must be less than `--cookie-expire`. |
| `--cookie-csrf-per-request` | `false` | Give each login flow its own CSRF cookie instead of one shared cookie. |
| `--cookie-csrf-expire` | `15m` | Bound the life of a CSRF cookie. |
| `--session-cookie-minimal` | `false` | Keep only user, email and groups in the cookie and drop the tokens. |

A wide cookie domain, such as `.example.org`, gives single sign-on across subdomains behind proxies that share the cookie secret. It also lets a cookie stolen from one application open all of them. A per-host cookie costs one extra silent redirect per application. Prefer per-host unless you are deliberately building single sign-on.

### Move Sessions to a Store Instead of the Cookie

By default, the browser holds the whole encrypted session, tokens included, in the cookie. When the cookie grows past about 4 KB, oauth2-proxy splits it into `_oauth2_proxy` and `_oauth2_proxy_1`. A Redis store keeps the session on the server and leaves only a small ticket in the cookie. Sign-out then also deletes the server-side session. Add these lines to the environment file:

```ini
OAUTH2_PROXY_SESSION_STORE_TYPE=redis
OAUTH2_PROXY_REDIS_CONNECTION_URL=redis://redis.example.org:6379
OAUTH2_PROXY_REDIS_PASSWORD=<redis-password>
```

With a store, `/ready` also checks Redis. If Redis is down, nobody can sign in or stay signed in. Run Redis with persistence and a password, or with `--redis-use-sentinel` or `--redis-use-cluster` for failover.

## Decide Who Gets In

After a user signs in successfully, the proxy runs its authorization checks. The email gate is one check that accepts a match in either list: an email whose domain is in `--email-domain`, or an email listed in `--authenticated-emails-file`. A user must then also pass each group or role check you configure.

| Flag | Check |
| --- | --- |
| `--email-domain` | The email's domain is in the list. `*` accepts any email. Required unless `--authenticated-emails-file` is set. |
| `--authenticated-emails-file` | The email is one of the lines in the file. An alternative to the domain list, not a further restriction on it. |
| `--allowed-group` | At least one of the user's groups (from `--oidc-groups-claim`) is in the list. |
| `--allowed-role` | With `keycloak-oidc` only: the user holds the realm role, or `<client-id>:<role>` for a client role. |
| `--htpasswd-file` | Also accept basic-auth users from a bcrypt htpasswd file. |

The email check is mandatory. Leave it out, even with `--allowed-group` set, and the proxy refuses to start with `missing setting for email validation`. A group check is therefore always two settings together:

```ini
OAUTH2_PROXY_EMAIL_DOMAINS=*
OAUTH2_PROXY_ALLOWED_GROUPS=platform-admin,iam-admin
```

Because the domain list and the email file are alternatives, `EMAIL_DOMAINS=*` with an email file still admits every signed-in user. To admit only the people in the file, remove `OAUTH2_PROXY_EMAIL_DOMAINS` from `proxy.env`, mount the file into the container, and set only the file, one email per line:

```ini
OAUTH2_PROXY_AUTHENTICATED_EMAILS_FILE=/etc/oauth2-proxy/emails.txt
```

With `alice@example.org` in the file, Alice gets in and `bob@example.org` gets `403`. Test the combination you choose with one allowed and one denied user. Group and role checks have their own rules, which follow.

The proxy compares group names as exact strings, and case matters. Keycloak writes full group paths (`/platform-admin`) unless its group mapper has full path turned off; match whatever the token carries.

Setting `--allowed-group` without `--scope` also adds `groups` to the requested scopes, so the IdP must offer a `groups` scope to this client. The [Keycloak Field Manual](/docs/keycloak/#put-groups-in-the-token) shows how to create one.

To let in anyone who can sign in at the IdP, while still recording who came, keep `EMAIL_DOMAINS=*` and leave `ALLOWED_GROUPS` out.

## Pass Identity Headers to the App Safely

Once a user is in, the application learns who they are from HTTP headers. You control exactly which headers it receives and which of them it can trust.

| Flag | Default | Effect |
| --- | --- | --- |
| `--pass-user-headers` | `true` | Set `X-Forwarded-User`, `-Email`, `-Groups` and `-Preferred-Username` on the upstream request. |
| `--skip-auth-strip-headers` | `true` | Strip client-supplied copies of the headers the proxy would set. |
| `--set-xauthrequest` | `false` | Set `X-Auth-Request-User`, `-Email`, `-Groups` and `-Preferred-Username` on `/oauth2/auth` responses, for auth-request gateways. |
| `--pass-access-token` | `false` | Add `X-Forwarded-Access-Token` upstream (or `X-Auth-Request-Access-Token` with `--set-xauthrequest`). Needs tokens kept in the session. |
| `--set-authorization-header` | `false` | Add `Authorization: Bearer <id-token>` to `/oauth2/auth` responses. |
| `--pass-host-header` | `true` | Keep the browser's `Host` header on the upstream request. |
| `--prefer-email-to-user` | `false` | Use the email as `X-Forwarded-User`. |
| `--reverse-proxy` | `false` | Accept `X-Forwarded-*` and `X-Real-IP` from the gateway in front. Both official gateway integrations require it. |
| `--trusted-proxy-ip` | none (trusts all) | Accept forwarded headers only from these proxy addresses or ranges. |

Set `--reverse-proxy` only when a gateway sits in front, and always pair it with `--trusted-proxy-ip`. When `--trusted-proxy-ip` is unset, the proxy trusts forwarded headers from every source address, for backwards compatibility. A client that can reach the proxy directly can then fake its own address and the original URL. The [nginx Field Manual](/docs/nginx/) covers the same rule for nginx's real-IP module.

Which header family an application may trust depends on the deployment mode, because each mode resets a different set of names:

| Mode | Trust | Never Trust |
| --- | --- | --- |
| Reverse proxy | `X-Forwarded-User`, `-Email`, `-Groups`, `-Preferred-Username` | `X-Auth-Request-*` |
| nginx `auth_request` | Only the headers nginx sets with `proxy_set_header` from `auth_request_set` | Anything else the client sent |
| Traefik `forwardAuth` | The names listed in `authResponseHeaders` | Any identity header not listed there |

:::caution
The proxy resets only the identity headers it sets itself. In reverse proxy mode, a client-forged `X-Auth-Request-Groups` header passes through untouched, because that family belongs to auth-request mode. An application must trust only the header family its own mode resets, and only on requests that can reach it solely through the proxy. A network path that skips the proxy lets a caller forge any header it likes.
:::

## Protect an App With nginx auth_request

This section and the next set up auth-request mode with a gateway. With nginx, nginx proxies to the application itself and asks oauth2-proxy about each request through an internal subrequest (the `auth_request` directive). Run the proxy with `--reverse-proxy`, `--set-xauthrequest` and `--trusted-proxy-ip` set to nginx's address. This configuration follows the project's own example:

```nginx
server {
  listen 443 ssl;
  server_name app.example.org;

  location /oauth2/ {
    proxy_pass       http://oauth2-proxy:4180;
    proxy_set_header Host                    $host;
    proxy_set_header X-Real-IP               $remote_addr;
    proxy_set_header X-Auth-Request-Redirect $request_uri;
  }

  location = /oauth2/auth {
    proxy_pass       http://oauth2-proxy:4180;
    proxy_set_header Host             $host;
    proxy_set_header X-Real-IP        $remote_addr;
    proxy_set_header X-Forwarded-Uri  $request_uri;
    proxy_set_header Content-Length   "";
    proxy_pass_request_body           off;
  }

  location / {
    auth_request /oauth2/auth;
    error_page 401 = @oauth2_signin;

    auth_request_set $user   $upstream_http_x_auth_request_user;
    auth_request_set $email  $upstream_http_x_auth_request_email;
    auth_request_set $groups $upstream_http_x_auth_request_groups;
    proxy_set_header X-User   $user;
    proxy_set_header X-Email  $email;
    proxy_set_header X-Groups $groups;

    # Needed for --cookie-refresh: pass the refreshed cookie to the browser.
    auth_request_set $auth_cookie $upstream_http_set_cookie;
    add_header Set-Cookie $auth_cookie;

    proxy_pass http://app:8080;
  }

  location @oauth2_signin {
    return 302 /oauth2/sign_in?rd=$scheme://$host$request_uri;
  }
}
```

nginx overwrites `X-User`, `X-Email` and `X-Groups` with the authentication result, but other request headers from the client still pass through. Configure the application to trust only those three identity headers, and block direct access that bypasses nginx. The named location `@oauth2_signin` turns the `401` into a real `302` redirect, which every browser follows. Older guides use `error_page 401 =403 /oauth2/sign_in;`. That returns a `403` carrying a `Location` header, which browsers do not follow, so with `--skip-provider-button` the user sees a bare "Found." link. For API paths that should get a plain `401` instead of a redirect, use a separate `location` with `auth_request` and no `error_page`.

nginx copies only the first `Set-Cookie` header from the subrequest. When a large session splits into `_oauth2_proxy` and `_oauth2_proxy_1`, the second part is lost and the user loops back to login. The project's nginx guide shows how to copy the second part. The simpler fix is a Redis session store or `--session-cookie-minimal`.

## Protect an App With Traefik forwardAuth

With Traefik, the `forwardAuth` middleware asks oauth2-proxy for a verdict on each request. Point `forwardAuth` at the proxy's root, not at `/oauth2/auth`, and run the proxy with `--upstream=static://202`, `--reverse-proxy` and `--skip-provider-button=true` (`OAUTH2_PROXY_SKIP_PROVIDER_BUTTON=true` in the environment file). `static://202` tells the proxy to answer every authenticated request itself with a `202` instead of forwarding it. An authenticated request then gets a `202` and passes. With `--skip-provider-button`, an anonymous one gets a `302` to the IdP, which Traefik hands to the browser. Without it, the proxy answers with its sign-in page and a `403`, and the user clicks the provider button to continue.

```yaml
http:
  routers:
    app:
      rule: "Host(`app.example.org`)"
      service: app
      middlewares: [oauth-auth]
    oauth:                                 # longer rule wins: /oauth2/* skips the middleware
      rule: "Host(`app.example.org`) && PathPrefix(`/oauth2/`)"
      service: oauth2-proxy
  middlewares:
    oauth-auth:
      forwardAuth:
        address: "http://oauth2-proxy:4180/"    # the root, not /oauth2/auth
        trustForwardHeader: true
        authResponseHeaders:
          - X-Auth-Request-User
          - X-Auth-Request-Email
          - X-Auth-Request-Groups
  services:
    app:
      loadBalancer:
        servers: [{url: "http://app:8080"}]
    oauth2-proxy:
      loadBalancer:
        servers: [{url: "http://oauth2-proxy:4180"}]
```

`trustForwardHeader` passes the original host and path to the proxy in `X-Forwarded-*` headers, so `rd` points back to the page the user asked for. Traefik copies the `authResponseHeaders` onto the upstream request, replacing anything the client sent under those names. Add `--set-xauthrequest` so the proxy sends them.

The project also documents another pattern: `address` set to `/oauth2/auth` plus an `errors` middleware that serves `/oauth2/sign_in?rd={url}` on `401`. That pattern needs `statusRewrites` with `"401": 302` on the errors middleware, which Traefik supports from v3.4. Without it, the browser receives a `401` carrying a redirect it does not follow.

## Check That Login Works

After the proxy runs behind your gateway, in either mode, check each stage from the command line before you send users to it. Start with what an anonymous visitor gets. Behind nginx, or behind Traefik with `--skip-provider-button`, expect a `302` and a redirect URL at the IdP or at `/oauth2/sign_in`. Behind Traefik without that flag, a `403` with the sign-in page is the expected answer, not a fault:

```console
$ curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://app.example.org/
```

The next two checks need a signed-in session. Sign in once in a browser, open the developer tools, and copy the value of the `_oauth2_proxy` cookie for `app.example.org`. Cookies are under the Application tab in Chrome and Edge, and under the Storage tab in Firefox. If the session is split, send `_oauth2_proxy_1` as well, separated by `; `.

Ask for the gateway verdict with that cookie. Expect `202`; a `401` means the proxy does not accept the session:

```console
$ curl -s -b '_oauth2_proxy=<cookie-value>' -o /dev/null -w '%{http_code}\n' https://app.example.org/oauth2/auth
```

Read what the session holds. The JSON shows the user, email and groups that the allow rules and the upstream headers use:

```console
$ curl -s -b '_oauth2_proxy=<cookie-value>' https://app.example.org/oauth2/userinfo
```

## Sign Users Out

Sign-out has two halves, and most setups get only the first. `/oauth2/sign_out` clears the proxy's own cookies, but the user is still signed in at the IdP, so the next request signs them in again without a password prompt. To end both, send the user to the IdP's end-session endpoint after the proxy clears its cookie. Add the IdP's host to `--whitelist-domain`, the list of domains the proxy accepts as a redirect destination. Without it, the proxy ignores the redirect.

The `rd` value below (shown before URL encoding) sends the user to Keycloak's logout endpoint. The proxy replaces `{id_token}` with the session's ID token, which needs tokens kept in the session (so not with `--session-cookie-minimal`):

```text
https://app.example.org/oauth2/sign_out?rd=https://auth.example.org/realms/demo/protocol/openid-connect/logout?id_token_hint={id_token}&post_logout_redirect_uri=https://app.example.org/
```

URL-encode the whole `rd` value in the link you publish. Register `https://app.example.org/` as a valid post-logout redirect URI on the client at the IdP.

## Failure Modes and Fixes

Start every investigation with the proxy's log; the line for the failed request almost always names the cause. Read recent authentication outcomes from the `app-proxy` container that `docker run` started. With Compose, use `docker compose logs oauth2-proxy` in place of `docker logs app-proxy`:

```console
$ docker logs --since 10m app-proxy 2>&1 | grep -E 'AuthSuccess|AuthFailure|Warning|ERROR'
```

On Kubernetes, read the same lines from the Helm release's pods. With a label selector (`-l`), `kubectl logs` prints only the last 10 lines of each pod unless you set `--tail`, so `--tail=-1` asks for every line:

```console
$ kubectl logs -n app -l app.kubernetes.io/instance=app-proxy --since=10m --tail=-1 | grep -E 'AuthSuccess|AuthFailure|Warning|ERROR'
```

To run the other `docker logs` commands below on Kubernetes, use `kubectl logs -n app -l app.kubernetes.io/instance=app-proxy` in place of `docker logs app-proxy`, with the same options and `grep` filter. Add `--tail=-1` when the command has no `--tail` of its own.

### The Proxy Will Not Start or Keeps Restarting

The container exits seconds after start. The proxy validates its configuration and contacts the issuer once at startup, and exits on any failure. Read the last lines before the exit:

```console
$ docker logs --tail 30 app-proxy 2>&1 | grep -E 'invalid configuration|ERROR|issuer'
```

| Log Says | Cause | Fix |
| --- | --- | --- |
| `cookie_secret must be 16, 24, or 32 bytes to create an AES cipher` | Wrong length, or standard base64 with `+` or `/` | Regenerate with `openssl rand -hex 16`. |
| `issuer did not match the issuer returned by provider` | Trailing slash or host mismatch | Copy `issuer` from the discovery document. |
| `missing setting for email validation` | `--email-domain` unset | Set `--email-domain=*` or an emails file. |
| `connection refused` or `no such host` | Issuer unreachable from the container | Test DNS and HTTPS to the issuer from the container's network. |

A container that restarts shows `Up` between restarts. Check the restart count twice, a minute apart, before you trust that it is stable:

```console
$ docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' app-proxy
```

### The Pod Never Starts or Crash Loops After the Helm Install

The pod the chart created is not `Running`. The status column tells the two causes apart. List the pods:

```console
$ kubectl get pods -n app -l app.kubernetes.io/instance=app-proxy
```

- **`CreateContainerConfigError`**: the container never started, so it has no log. The Secret that `config.existingSecret` names is missing, or lacks the `client-id`, `client-secret` or `cookie-secret` key. The pod's events name the exact Secret and key. Create or fix the Secret, and the kubelet starts the container on its next attempt.
- **`CrashLoopBackOff`**: the container starts and exits. This is the same startup failure as in [The Proxy Will Not Start or Keeps Restarting](#the-proxy-will-not-start-or-keeps-restarting), and the log names it. Fix the value in `values.yaml` and run `helm upgrade` with the same arguments as the install.

Read the pod's events, which show `couldn't find key` or `secret ... not found` for a Secret problem:

```console
$ kubectl describe pods -n app -l app.kubernetes.io/instance=app-proxy
```

Read the startup error for a crash loop:

```console
$ kubectl logs -n app -l app.kubernetes.io/instance=app-proxy --tail=20
```

### The Gateway Gets Connection Refused

nginx or Traefik logs `connection refused` to port 4180, while the proxy logs show it started. The proxy listens on `127.0.0.1:4180` by default, which inside a container is unreachable from anywhere else. Set `OAUTH2_PROXY_HTTP_ADDRESS=0.0.0.0:4180` (or `--http-address=0.0.0.0:4180`) and restart.

### Endless Redirect Between the App and the IdP

The browser bounces between the application and the login page. The proxy set a cookie and the browser never sent it back, so every request looks anonymous, including the one right after a successful login. Look for the callback failure in the log:

```console
$ docker logs --since 10m app-proxy 2>&1 | grep -E 'CSRF|cookie domain'
```

The causes, most likely first:

- **The Secure flag on plain HTTP.** With `--cookie-secure=true` (the default) and a browser that sees plain HTTP, the browser refuses the cookie, and the callback logs `unable to obtain CSRF cookie: CSRF cookie with name '...' was not found`. Serve HTTPS end to end, or set `--cookie-secure=false` only for a plain-HTTP lab.
- **The cookie domain does not cover the host.** The proxy logs `Warning: request host is "app.example.org" but using configured cookie domain of "dashboard.example.org"`, and the browser drops the cookie. Set `--cookie-domain` to the host users browse, or leave it unset.
- **The redirect URL names a different host.** If `--redirect-url` points at `a.example.org` while users browse `b.example.org`, the cookie lands on `a` and every request to `b` starts over. The redirect URL's host must be the host in the address bar.
- **A split session cookie lost its second part.** The log shows `AuthSuccess` and then a new login for the same client, repeating, with no error. Behind nginx `auth_request`, only the first `Set-Cookie` reaches the browser. Use Redis, `--session-cookie-minimal`, or the project's multi-part cookie recipe.

Check from the browser side too. Open the developer tools, go to the Network tab, select the `/oauth2/callback` response, and read its `Set-Cookie` headers. A warning icon next to a cookie names the attribute the browser refused.

### Login Fails With CSRF Token Mismatch

The user signed in at the IdP, but the callback returns `403` and the log reads `CSRF token mismatch, potential attack`. Two login flows started at once (two tabs, or a page and a background request) and overwrote one shared CSRF cookie. Set `--cookie-csrf-per-request=true` so each flow gets its own cookie. Also list background polling paths in `--api-route`, so they get a `401` instead of starting a login. Without that, the per-request CSRF cookies pile up until the browser sends `400 Request Header Or Cookie Too Large`.

### Login Succeeds, Then 403

The IdP login works and the proxy answers `403`. The log line is `[AuthFailure] Invalid authentication via OAuth2: unauthorized` whatever rule failed, so test each one. The most common cause is a missing groups claim: the IdP does not put groups in the token.

A user rejected at the callback has no proxy session, because the proxy saves the session only after authorization succeeds. Inspect the claims at the IdP instead, with its token preview for that user and client; in Keycloak, that is the client's Client scopes tab, Evaluate. [Put Groups in the Token](/docs/keycloak/#put-groups-in-the-token) shows the mapper. No `groups` claim means the fix is at the IdP (add a group mapper and allow the `groups` scope), not in a proxy flag. A `groups` claim with `/platform-admin` where you configured `platform-admin` means the IdP sends full group paths, and the proxy matches the exact string.

When the user does hold a valid proxy session and a later request is refused, read what the session holds, with the cookie value from [Check That Login Works](#check-that-login-works):

```console
$ curl -s -b '_oauth2_proxy=<cookie-value>' https://app.example.org/oauth2/userinfo
```

### Login Page Shows an Invalid Scope Error

The IdP rejects the login request before showing its form, with an `invalid_scope` or `Invalid scopes` error. The proxy requested a scope the client does not have, usually `groups`, which `--allowed-group` adds automatically. Create and assign a `groups` client scope at the IdP, or set `--scope` explicitly to scopes the client allows.

### Login Fails With an Audience Mismatch

The callback fails with `audience from claim aud with value [...] does not match with any of allowed audiences`. The token's `aud` claim does not contain the proxy's client ID. On Keycloak, add an Audience mapper for the client. On other IdPs, add the audience the IdP sends with `--oidc-extra-audience`.

### The Session Dies After About an Hour

Users are signed out roughly once an hour with no other symptom. The token refresh is not happening or is failing, so the session ends when the tokens expire. Check these in order:

1. `--cookie-refresh` is off by default. Set it to a value shorter than the IdP's access token lifetime.
2. Some IdPs issue a refresh token only when `offline_access` is in the requested scope. Keycloak issues one for a normal code flow. Add `offline_access` to `--scope` where the IdP needs it, and confirm the client may request it.

### The Browser Shows a Found Link Instead of Redirecting

The browser shows a `401` or `403` page with a "Found." link. The gateway kept an error status on what should have been a redirect. For nginx, use the named-location pattern in [Protect an App With nginx auth_request](#protect-an-app-with-nginx-auth_request). For Traefik, use the root-address pattern or `statusRewrites` in [Protect an App With Traefik forwardAuth](#protect-an-app-with-traefik-forwardauth).

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm install app-proxy oauth2-proxy/oauth2-proxy --version 10.7.4 -n app --create-namespace -f values.yaml` | Install the official chart. |
| `kubectl apply -f oauth2-proxy.yaml` | Apply hand-written Deployment and Service manifests. |
| `docker compose up -d` | Start the Compose lab (proxy plus Redis). |
| `docker run --rm quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 --version` | Version of the image. |
| `docker run --rm quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 --help` | Every flag and its default. |
| `docker run --rm --env-file proxy.env <image> --config-test` | Validate a configuration and exit. |
| `curl -s https://<issuer>/.well-known/openid-configuration \| jq -r .issuer` | Exact issuer string. |
| `curl -s http://<host>:4180/ping` | Process liveness. |
| `curl -s http://<host>:4180/ready` | Readiness, including the session store. |
| `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://app.example.org/` | What an anonymous browser gets. |
| `curl -s -b '_oauth2_proxy=<cookie-value>' https://app.example.org/oauth2/userinfo` | The session's user, email and groups. |
| `curl -s -b '_oauth2_proxy=<cookie-value>' -o /dev/null -w '%{http_code}\n' https://app.example.org/oauth2/auth` | Gateway verdict: `202` or `401`. |
| `docker logs --since 10m <container> 2>&1 \| grep -E 'AuthSuccess\|AuthFailure\|Warning\|ERROR'` | Recent login outcomes. |
| `kubectl logs -n app -l app.kubernetes.io/instance=app-proxy --since=10m --tail=-1 \| grep -E 'AuthSuccess\|AuthFailure\|Warning\|ERROR'` | Recent login outcomes on Kubernetes. |
| `kubectl logs -n app -l app.kubernetes.io/instance=app-proxy --tail=20` | Startup error on Kubernetes. |
| `docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' <container>` | Crash-loop check; run it twice. |
| `openssl rand -hex 16` | A valid cookie secret. |

| Setting | Fixes |
| --- | --- |
| `OAUTH2_PROXY_EMAIL_DOMAINS=*` | Required alongside `ALLOWED_GROUPS`. |
| `OAUTH2_PROXY_HTTP_ADDRESS=0.0.0.0:4180` | Connection refused from outside the container. |
| `OAUTH2_PROXY_TRUSTED_PROXY_IPS=<gateway-range>` | Forged forwarded headers from direct clients. |
| `OAUTH2_PROXY_SESSION_COOKIE_MINIMAL=true` | Oversized or split session cookies. |
| `OAUTH2_PROXY_SESSION_STORE_TYPE=redis` | Large sessions, real sign-out. |
| `OAUTH2_PROXY_COOKIE_CSRF_PER_REQUEST=true` | CSRF mismatches from parallel logins. |
| `OAUTH2_PROXY_COOKIE_REFRESH=<duration>` | Sessions that end when the tokens expire. |
| `OAUTH2_PROXY_CODE_CHALLENGE_METHOD=S256` | PKCE, recommended for every client. |

## Sources

- [`oauth2-proxy/oauth2-proxy` chart on Artifact Hub](https://artifacthub.io/packages/helm/oauth2-proxy/oauth2-proxy): the official chart, its version, `appVersion` and `config`/`extraArgs` keys.
- [oauth2-proxy configuration overview](https://oauth2-proxy.github.io/oauth2-proxy/configuration/overview): every flag and default above, environment variable naming, cookie secret generation, `--trusted-proxy-ip` and `--config-test`.
- [oauth2-proxy endpoints](https://oauth2-proxy.github.io/oauth2-proxy/features/endpoints): `/oauth2/*` paths, `/ready`, the `202` and `401` contract and sign-out with `{id_token}`.
- [nginx integration](https://oauth2-proxy.github.io/oauth2-proxy/configuration/integrations/nginx): the `auth_request` configuration, the named-location redirect and multi-part cookies.
- [Traefik integration](https://oauth2-proxy.github.io/oauth2-proxy/configuration/integrations/traefik): the root-address and errors-middleware `forwardAuth` patterns.
- [Keycloak OIDC provider](https://oauth2-proxy.github.io/oauth2-proxy/configuration/providers/keycloak_oidc): `keycloak-oidc`, the audience and group mappers, `--allowed-role` and `--allowed-group`.
- [oauth2-proxy releases](https://github.com/oauth2-proxy/oauth2-proxy/releases) and [source at v7.15.6](https://github.com/oauth2-proxy/oauth2-proxy/tree/v7.15.6): the release date, the cookie secret decoding rule, the default OIDC scopes, the `127.0.0.1:4180` listen default and the log messages quoted above.
- [Chart templates in `oauth2-proxy/manifests`](https://github.com/oauth2-proxy/manifests/tree/main/helm/oauth2-proxy): the chart's `--http-address` argument, Service port 80, probes and the Secret keys it reads.
- [Kubernetes DNS for Services and Pods](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/): the `<service>.<namespace>.svc.cluster.local` name used for the upstream.
- [Traefik errors middleware](https://doc.traefik.io/traefik/v3.4/middlewares/http/errorpages/): `statusRewrites`, available from Traefik v3.4.
- [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700): OAuth 2.0 security practice behind PKCE and exact redirect URI matching.
