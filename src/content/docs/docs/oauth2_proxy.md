---
title: "oauth2-proxy Field Manual"
description: "The sidecar-auth pattern: provider config, cookies, header trust, nginx and Traefik integration, and redirect-loop debugging."
sidebar:
  label: "oauth2-proxy"
  order: 52
---

## About This Manual

oauth2-proxy is a small reverse proxy that puts an OAuth2 or OIDC login in front of an application that has none of its own. It answers every request itself first, sends anyone without a valid session to the identity provider, and forwards everyone else to the application with their identity attached as headers.

This manual was written against **oauth2-proxy v7.15.6**, the current stable release as of 2026-12-09. Commands and flags were checked against the official oauth2-proxy documentation and the project's GitHub repository on 2026-12-09. Examples use `example.org` as the protected domain and a generic OIDC provider; anywhere you see `<issuer>`, substitute your own identity provider, for example a Keycloak realm at `https://auth.example.org/realms/example/`. Placeholders sit in angle brackets.

Print the version of a given image:

```console
$ docker run --rm quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 --version
```

## oauth2-proxy in Two Sentences

oauth2-proxy runs the OAuth2 or OIDC login flow on an application's behalf, validates the resulting token, and either forwards the authenticated request to the application or answers a gateway's yes-or-no question about whether the request should be allowed through. The application itself never sees a password or a token unless you deliberately pass one upstream.

## The Moving Parts

| Part | What It Does |
| --- | --- |
| Identity provider (IdP) | Logs the person in and issues an ID token. Any OIDC-compliant issuer works: Keycloak, Okta, Entra ID, Google. |
| OAuth2 client | A registration at the IdP: client ID, client secret, allowed redirect URIs and scopes. One per proxy instance. |
| oauth2-proxy | Runs the login flow, validates the ID token, applies its allow rules, stores the session, and forwards or answers. |
| Session cookie | `_oauth2_proxy` by default. Holds the encrypted session, or only a ticket into a session store. |
| CSRF cookie | `_oauth2_proxy_csrf` (or one per flow). Lives only for the length of one login, 15 minutes by default. |
| Upstream | The application. Receives authenticated requests plus `X-Forwarded-User`, `X-Forwarded-Email`, and `X-Forwarded-Groups`. |
| Gateway (optional) | nginx or Traefik in front, either routing straight to the proxy or asking it for a yes or no on each request. |

## The Endpoints It Owns

Everything under `/oauth2/` belongs to the proxy, not the application. The prefix is configurable with `--proxy-prefix`.

| Path | Purpose |
| --- | --- |
| `/oauth2/start` | Mints a CSRF cookie and redirects to the IdP. Takes `rd=<path>` for where to land afterwards. |
| `/oauth2/callback` | The redirect URI. Exchanges the code for tokens, validates them, sets the session cookie. |
| `/oauth2/sign_in` | The sign-in page with the provider button, or a straight redirect with `--skip-provider-button`. |
| `/oauth2/sign_out` | Clears the session cookie. Takes `rd=<url>`, checked against `--whitelist-domain`. |
| `/oauth2/auth` | Answers `202` with a valid session, `401` without. This is what nginx `auth_request` and Traefik `forwardAuth` call. |
| `/oauth2/userinfo` | Returns the session's user, email, and groups as JSON. |
| `/ping` | Liveness: `200` whenever the process serves HTTP. |
| `/ready` | Readiness: also checks the session store when one is configured. |

## One Login, Step by Step

1. The browser requests `https://app.example.org/page`. No session cookie, so the proxy answers `302` to `/oauth2/start` (or straight to the IdP with `--skip-provider-button`) and sets a CSRF cookie.
2. The IdP logs the person in and redirects back to `/oauth2/callback?code=...&state=...`.
3. The proxy checks `state` against the CSRF cookie, redeems the code at the token endpoint, and verifies the ID token's signature, issuer, and audience.
4. It applies the allow rules: email domain, allowed groups, allowed emails. A failure here is a `403`.
5. It writes the session cookie and redirects to `/page`. From then on, each request carries the cookie and goes straight upstream.

## The Sidecar-Auth Pattern: Two Ways to Deploy It

**Reverse proxy mode** puts oauth2-proxy directly in the request path: the gateway, or the browser, talks to oauth2-proxy, and oauth2-proxy forwards to the application set in `--upstream`. One hop does both authentication and proxying. This is the simpler pattern and the right default for a single application behind its own sidecar.

**Auth-request mode** keeps the gateway in the request path instead: the gateway proxies straight to the application and, before each request, asks oauth2-proxy's `/oauth2/auth` for a verdict. The proxy never touches application traffic; it hands identity back in `X-Auth-Request-*` response headers, which the gateway copies onto the upstream request.

| | Reverse Proxy Mode | Auth-Request Mode |
| --- | --- | --- |
| Who forwards to the app | oauth2-proxy | The gateway |
| Identity headers upstream | The `X-Forwarded-*` headers the proxy sets; it strips client-supplied copies of those names only | Whatever the gateway copies from `X-Auth-Request-*` |
| Gateway config | One route to the proxy | A subrequest or forwardAuth middleware, plus a route for `/oauth2/` |
| Where it bites | One more network hop for every byte | Gateway-specific redirect handling |

Run oauth2-proxy as a per-application sidecar either way: one container, its own OAuth2 client at the IdP, its own cookie locked to that application's host name. A shared proxy in front of several applications means one compromised cookie, or one misconfigured allow rule, affects all of them.

## Provider Config

```console
$ docker run --rm --env-file proxy.env quay.io/oauth2-proxy/oauth2-proxy:v7.15.6
```

| Flag | Default | Use It To |
| --- | --- | --- |
| `--provider` | `google` | Pick the provider type. Use `oidc` for any standards-compliant issuer. |
| `--oidc-issuer-url` | none | Point at the issuer. Must match the discovery document's `issuer` string exactly, trailing slash included. |
| `--client-id`, `--client-secret` | none | Identify this proxy to the IdP. |
| `--client-secret-file` | none | Read the secret from a file instead of the environment. |
| `--redirect-url` | derived from the request | Set the callback URL. Must be registered at the IdP, character for character. |
| `--scope` | `openid email profile` for OIDC | Request claims. Add `groups` to gate on groups, `offline_access` to get a refresh token. |
| `--oidc-groups-claim` | `groups` | Read groups from another claim. |
| `--oidc-email-claim` | `email` | Read the email from another claim. |
| `--insecure-oidc-allow-unverified-email` | `false` | Accept an ID token whose `email_verified` is false. |
| `--code-challenge-method` | none | Use PKCE (`S256`). The startup log warns when the provider supports it and you have not set it. |
| `--skip-oidc-discovery` | `false` | Supply `--login-url`, `--redeem-url`, and `--oidc-jwks-url` by hand, for an issuer with no working discovery document. |
| `--approval-prompt` | `force` | Sent to the IdP as `approval_prompt`. `auto` lets the IdP skip a repeat consent screen. Ignored if `--prompt` is also set. |
| `--prompt` | none | The standard OIDC `prompt` parameter (`none`, `login`, `consent`, `select_account`). Takes priority over `--approval-prompt` when set. |

Read the issuer's discovery document before you set anything else; it names the exact issuer string and the endpoints the proxy will use:

```console
$ curl -s https://auth.example.org/realms/example/.well-known/openid-configuration \
    | tr ',' '\n' | grep -E '"(issuer|authorization_endpoint|token_endpoint|jwks_uri)"'
```

The issuer comparison is a plain string comparison. One provider emits a trailing slash, another does not; configure `--oidc-issuer-url` with whatever the discovery document's own `issuer` field says, or the proxy refuses to start with `issuer did not match the issuer returned by provider`.

### The Cookie Secret

The cookie secret encrypts and signs every session cookie. oauth2-proxy accepts a raw string of exactly 16, 24, or 32 characters, or a base64 string that decodes to 16, 24, or 32 bytes, decoded with the **URL-safe** alphabet (`-` and `_`), not the standard one (`+` and `/`). That rule is a trap: `openssl rand -base64 32` works or fails at random, depending on whether the output happens to contain `+` or `/`.

Generate a secret that always passes validation:

```console
$ openssl rand -hex 16
```

Or, if you need base64:

```console
$ openssl rand -base64 32 | tr '/+' '_-'
```

:::caution
Rotating the cookie secret invalidates every existing session at once; every user of that surface re-authenticates on their next request. Rotate in a scheduled window, never as a side effect of an unrelated redeploy.
:::

## Cookie and Session Settings

| Flag | Default | Use It To |
| --- | --- | --- |
| `--cookie-name` | `_oauth2_proxy` | Rename the cookie, for example to run two proxies on one host name. |
| `--cookie-domain` | request host | Scope the cookie. Leave unset, or set it to the exact host, unless you want SSO across subdomains. |
| `--cookie-path` | `/` | Limit the cookie to a path. |
| `--cookie-secure` | `true` | Send only over HTTPS. Turn off only for a plain-HTTP lab. |
| `--cookie-httponly` | `true` | Hide the cookie from page JavaScript. |
| `--cookie-samesite` | empty | `lax`, `strict`, `none`, or empty. `lax` suits most sidecars. |
| `--cookie-expire` | `168h` | Bound a session's life. |
| `--cookie-refresh` | `0` (off) | Refresh tokens at the IdP after this age. Must be less than `--cookie-expire`. Needs `offline_access` in scope. |
| `--cookie-csrf-per-request` | `false` | Use a uniquely named CSRF cookie per login flow, instead of one shared cookie. |
| `--cookie-csrf-expire` | `15m` | Bound the life of a CSRF cookie. |
| `--session-cookie-minimal` | `false` | Keep only user, email, and groups in the cookie; drop the tokens. |

A wide cookie domain gives single sign-on across subdomains behind proxies that share the secret, and lets a cookie stolen from one application open all of them. A per-host cookie costs one extra silent redirect per application. Pick deliberately, and prefer per-host for anything you are not deliberately building SSO for.

### Move Sessions to a Store Instead of the Cookie

The default session store puts the whole encrypted session, tokens included, in the browser. A Redis store keeps the session server-side and leaves only a ticket in the cookie, which also lets sign-out actually revoke a session rather than waiting for it to expire.

```console
OAUTH2_PROXY_SESSION_STORE_TYPE=redis
OAUTH2_PROXY_REDIS_CONNECTION_URL=redis://redis.example.org:6379
```

`/ready` then also checks the store; if the store is down, nobody can log in or stay logged in. Run it with persistence and a password, or with `--redis-use-sentinel` for failover.

## Decide Who Gets In

Authorization runs after a successful login. A user passes only if every configured check passes.

| Flag | Check |
| --- | --- |
| `--email-domain` | The email's domain is in the list. `*` accepts any email. Required unless `--authenticated-emails-file` is set. |
| `--authenticated-emails-file` | The email is one of the lines in the file. |
| `--allowed-group` | At least one of the user's groups (from `--oidc-groups-claim`) is in the list. |
| `--htpasswd-file` | Additionally accept basic-auth users from a bcrypt htpasswd file. |

The email check is mandatory. Leave it out, even with `--allowed-group` set, and the proxy refuses to start with `missing setting for email validation`. A group gate is therefore always two settings together:

```console
OAUTH2_PROXY_EMAIL_DOMAINS=*
OAUTH2_PROXY_ALLOWED_GROUPS=platform-admin,iam-admin
```

Group names are compared as exact strings; `ADMIN` is not `ADMINS`, and case matters. An *authenticated door*, one that refuses nobody who can log in but records who came, leaves `ALLOWED_GROUPS` out entirely and keeps `EMAIL_DOMAINS=*`.

## Headers Passed Upstream

| Flag | Default | Effect |
| --- | --- | --- |
| `--pass-user-headers` | `true` | Set `X-Forwarded-User`, `-Email`, `-Groups`, `-Preferred-Username` on the upstream request. |
| `--skip-auth-strip-headers` | `true` | Strip client-supplied copies of the headers the proxy would set. |
| `--set-xauthrequest` | `false` | Set `X-Auth-Request-User`, `-Email`, `-Groups` on `/oauth2/auth` responses, for auth-request gateways. |
| `--pass-access-token` | `false` | Add `X-Forwarded-Access-Token` upstream. Needs tokens kept in the session. |
| `--set-authorization-header` | `false` | Add `Authorization: Bearer <id_token>` to `/oauth2/auth` responses. |
| `--pass-host-header` | `true` | Keep the browser's `Host` header on the upstream request. |
| `--prefer-email-to-user` | `false` | Use the email as `X-Forwarded-User`. |
| `--reverse-proxy` | `false` | Trust `X-Forwarded-*` and `X-Real-IP` from the gateway in front, for the client address and the original URL. Set only when a trusted gateway sits in front. |

Which header family an application may trust depends entirely on the deployment mode, because each mode resets a different set of names:

| Mode | Trust | Never Trust |
| --- | --- | --- |
| Reverse proxy | `X-Forwarded-User`, `-Email`, `-Groups`, `-Preferred-Username` | `X-Auth-Request-*` |
| nginx `auth_request` | Only the headers nginx sets with `proxy_set_header` from `auth_request_set` | Anything else the client sent |
| Traefik `forwardAuth` | The names listed in `authResponseHeaders` | Any `X-Auth-Request-*` not listed there |

:::caution
The proxy resets only the identity headers it itself sets. In reverse proxy mode, a client-forged `X-Auth-Request-Groups` header passes straight through untouched, because that family belongs to auth-request mode, not reverse proxy mode. An application must trust only the header family its own deployment mode actually resets, and only on requests that are provably reachable only through the proxy. A route that reaches the application without passing through the proxy lets a caller forge any header it likes.
:::

## Fence an App With nginx auth_request

nginx proxies to the application itself and asks oauth2-proxy about each request through an internal subrequest.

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
    proxy_set_header Content-Length   "";
    proxy_pass_request_body           off;
  }

  location / {
    auth_request /oauth2/auth;
    error_page 401 = /oauth2/sign_in;          # see the caution below

    auth_request_set $user   $upstream_http_x_auth_request_user;
    auth_request_set $email  $upstream_http_x_auth_request_email;
    auth_request_set $groups $upstream_http_x_auth_request_groups;
    proxy_set_header X-User   $user;
    proxy_set_header X-Email  $email;
    proxy_set_header X-Groups $groups;

    auth_request_set $auth_cookie $upstream_http_set_cookie;
    add_header Set-Cookie $auth_cookie;

    proxy_pass http://app:8080;
  }
}
```

The upstream receives exactly the headers nginx sets with `auth_request_set`, nothing else. `--set-xauthrequest` must be on for `/oauth2/auth` to carry those `X-Auth-Request-*` response headers in the first place.

:::caution
`error_page 401 = /oauth2/sign_in;` (bare `=`) keeps the browser's status at whatever `/oauth2/sign_in` itself returns. The commonly copied alternative, `error_page 401 =403 /oauth2/sign_in;`, renders the sign-in page with a `403` status and its provider button; that is correct only without `--skip-provider-button`. Pair `=403` with the button page, or bare `=` with `--skip-provider-button`; mixing the two leaves the browser holding a `403` with a `Location` header it will never follow.
:::

## Fence an App With Traefik forwardAuth

Point `forwardAuth` at the proxy's root, not at `/oauth2/auth`, and run the proxy with `--upstream=static://202`. For an anonymous request the proxy then answers with its normal `302` to the IdP, and Traefik hands that redirect straight to the browser.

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

`trustForwardHeader` lets the proxy see the original host and path from Traefik's `X-Forwarded-*` headers, so `rd` points back to the page the user actually asked for. `authResponseHeaders` is copied onto the upstream request, replacing anything the client sent under those same names.

:::caution
The tempting alternative, pointing `address` at `.../oauth2/auth` and adding an `errors` middleware that serves `/oauth2/sign_in?rd={url}` on `401`, keeps the response status at `401`. The browser then receives a `401` carrying a `Location` header it has no reason to follow, and the login never happens. Use the root-address pattern above instead.
:::

## Debugging a Redirect Loop

A loop means the proxy set a cookie and the browser never sent it back, so every request looks anonymous again, including the one straight after a successful login.

Read the proxy's own explanation first; it is almost always in the log line for the failed callback:

```console
$ docker logs --since 10m <container> 2>&1 | grep -i 'Invalid authentication\|Warning:'
```

**The Secure flag on plain HTTP.** With `--cookie-secure=true` (the default) behind a gateway that serves plain HTTP, or a TLS terminator that forwards HTTP in a way that confuses the browser's own view of the scheme, the browser refuses to store the cookie at all, and the callback fails with:

```
Invalid authentication via OAuth2. Error while loading CSRF cookie: http: named cookie not present
```

Fix: serve HTTPS end to end, or set `--cookie-secure=false` only for a genuinely plain-HTTP lab, never for anything reachable from a real network.

**The cookie domain does not cover the host.** The proxy warns and sets the cookie anyway, and the browser rejects a cookie scoped to a domain that does not cover the host it is talking to:

```
Warning: request host is "app.example.org" but using configured cookie domain of "dashboard.example.org"
```

Fix: set `--cookie-domain` to the exact host users browse, or leave it unset.

**The redirect URL names a different host than the one users type.** If `--redirect-url` points at `a.example.org` while users browse `b.example.org`, the session cookie lands on `a` and every request to `b` starts the login over from nothing. Fix: the redirect URL's host must be the host in the browser's address bar.

**The session cookie is too large and the browser silently drops part of it.** The log shows no error at all; the only pattern is `AuthSuccess`, then `Initiating login` for the same client seconds or minutes later, repeating. The default session store packs the ID token, access token, and refresh token into the cookie; a large token plus a long groups claim pushes it past the browser's roughly 4 KB per-cookie limit. Fix with `--session-cookie-minimal` if nothing upstream needs the raw tokens, or move sessions to Redis.

**Two login flows overwrote each other's CSRF cookie.** A page and its favicon, or two browser tabs, starting a login at the same moment share one CSRF cookie by default; the first callback to land then fails with `CSRF token mismatch, potential attack`, even though the user did log in correctly. Fix with `--cookie-csrf-per-request`, which names each flow's own cookie separately; pair it with `--api-route` for any path that polls in the background, or you trade this failure for an oversized-header failure instead.

Inspect from the browser side too: open developer tools, the Network tab, select the `/oauth2/callback` response, and read its `Set-Cookie` headers directly. A warning icon next to a cookie there names the exact attribute the browser refused.

## When It Breaks

### Symptom Table

| Symptom | Likely Cause |
| --- | --- |
| Container restarting, log says `connection refused` or `no such host` | Issuer unreachable at startup, often a DNS resolver problem inside the container |
| `invalid configuration: cookie_secret must be 16, 24, or 32 bytes` | Wrong secret length, or standard (non URL-safe) base64 |
| `issuer did not match the issuer returned by provider` | Trailing slash or host mismatch in `--oidc-issuer-url` |
| `missing setting for email validation` | `--email-domain` unset |
| `403` at `/oauth2/callback`, log `unauthorized` | Email domain or group check failed; see Decide Who Gets In |
| Endless redirect between the application and the IdP | See Debugging a Redirect Loop above |
| Re-login every page load, a minute or two after logging in | Session cookie too big; the browser dropped it |
| `400 Request Header Or Cookie Too Large` | Accumulated per-request CSRF cookies from a page that polls |
| Browser shows a `401` or `403` page with a "Found" link instead of following it | The gateway kept the error status on what should have been a redirect; see the nginx and Traefik recipes above |

### It Will Not Start

The proxy contacts the issuer once, at startup, and exits on any failure. The last line before each restart names the reason.

```console
$ docker logs --tail 30 <container> 2>&1 | grep -E 'invalid configuration|ERROR'
```

A container that restarts reads `Up` between restarts; check the restart count twice, a minute apart, before trusting that it is stable:

```console
$ docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' <container>
```

### Login Succeeds, Then 403

The log line is always `[AuthFailure] Invalid authentication via OAuth2: unauthorized`, whatever the specific rule that failed, so test each one in turn. The most common cause is the groups claim missing entirely: `groups` left out of `--scope`, or the IdP simply not mapping groups into the token. Check what the session actually holds:

```console
$ curl -s -b <cookie-jar> https://app.example.org/oauth2/userinfo
```

No `groups` key at all means the fix is at the IdP (map the claim, or add the scope to the client's allowed scopes), not in any proxy flag.

### The Session Dies Early

Logged out roughly once an hour, with no other symptom, usually means the refresh is failing: most IdPs issue a refresh token only when `offline_access` is in the requested scope, regardless of the client's registered grant types. Without one, a session carrying `--cookie-refresh` dies silently when the access token expires. Add `offline_access` to `--scope` and confirm the client at the IdP is actually allowed to request it.

## Cheat Sheet

| Command | Purpose |
| --- | --- |
| `docker run --rm quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 --version` | Version of the image. |
| `docker run --rm quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 --help` | Every flag and its default. |
| `curl -s http://<host>:4180/ping` | Process liveness. |
| `curl -s http://<host>:4180/ready` | Readiness, including the session store. |
| `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://<fqdn>/` | What an anonymous browser gets. |
| `curl -s -b <jar> https://<fqdn>/oauth2/userinfo` | The session's user, email, and groups. |
| `curl -s -b <jar> -o /dev/null -w '%{http_code}\n' https://<fqdn>/oauth2/auth` | Gateway verdict: `202` or `401`. |
| `curl -s https://<issuer>/.well-known/openid-configuration` | Exact issuer string and endpoints. |
| `docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' <c>` | Crash-loop check; run it twice. |
| `docker logs --tail 30 <c> \| grep -E 'invalid configuration\|ERROR'` | Why it will not start. |
| `docker logs --since 10m <c> \| grep -E 'AuthSuccess\|AuthFailure'` | Login outcomes. |
| `openssl rand -hex 16` | A valid 32-character cookie secret. |
| `! https://<fqdn>/oauth2/sign_out?rd=<url>` | Sign out (`rd` must be on `--whitelist-domain`). |
| `! OAUTH2_PROXY_SESSION_COOKIE_MINIMAL=true` | Fix an oversized cookie session. |
| `! OAUTH2_PROXY_COOKIE_CSRF_PER_REQUEST=true` | Fix CSRF mismatches from parallel logins. |
| `! OAUTH2_PROXY_EMAIL_DOMAINS=*` | Required alongside `ALLOWED_GROUPS`. |

Commands marked `!` change a running proxy's behavior; everything else only reads state.

## Sources

- [https://oauth2-proxy.github.io/oauth2-proxy/](https://oauth2-proxy.github.io/oauth2-proxy/) (official documentation)
- [https://oauth2-proxy.github.io/oauth2-proxy/configuration/overview](https://oauth2-proxy.github.io/oauth2-proxy/configuration/overview) (flag reference)
- [https://oauth2-proxy.github.io/oauth2-proxy/configuration/integration](https://oauth2-proxy.github.io/oauth2-proxy/configuration/integration) (nginx and Traefik integration patterns)
- [https://github.com/oauth2-proxy/oauth2-proxy/releases](https://github.com/oauth2-proxy/oauth2-proxy/releases) (current stable release)
