---
title: "Ory Field Manual"
description: "Run the open source Ory stack (Kratos, Hydra, Keto and Oathkeeper) as separate services: identities, OAuth 2.0 and OIDC, permissions, migrations, backup and recovery."
sidebar:
  label: "Ory"
  order: 35
---

Download the [Ory PDF](/field-manuals/ory.pdf) for offline use, the [EPUB](/field-manuals/epub/ory.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#ory-field-manual).

## About This Manual

This manual shows you how to operate an identity system built from the self-hosted, open source Ory components: which service owns which decision, how to inspect a failed login, how to register OAuth clients and check permissions, and how to keep identities safe through migrations, backups and outages. It leaves out the hosted Ory Network and building a custom login UI. You need the OAuth 2.0 and OpenID Connect terms (issuer, client, scopes, tokens) that the [Keycloak Field Manual](/docs/keycloak/#how-oauth-20-and-openid-connect-work) defines, plus HTTP, TLS, SQL backup and reverse proxy basics (see the [nginx Field Manual](/docs/nginx/) and the [Backup and Recovery Field Manual](/docs/backup_recovery/)).

Every command, port and API path was checked on 2026-12-09 against the official Ory documentation and the source of the **v26.2.0** release of Kratos, Hydra, Keto and Oathkeeper (all four released 2026-03-20, still the current release on the check date). Examples use `https://identity.example.org` for Kratos and `https://login.example.org` as the Hydra issuer, with administrative ports on loopback. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders, and keep secret-bearing files and API responses private.

## What It Is

Ory is a family of open source identity services written in Go. Where a single product such as [Keycloak](/docs/keycloak/) does login, OAuth, permissions and admin in one server, Ory splits those jobs into separate services that you deploy and combine as needed. Each one is a single binary with its own database schema, its own configuration and two listeners: a public API for browsers and applications, and an administrative API that must never face the internet.

For example, a document-sharing product might use Kratos for sign-up, login and password recovery; Hydra so that a partner's mobile app can get OAuth tokens to call the product's API; and Keto to answer "may alice edit document 42?" on every request. A web app that only needs its own users to log in can run Kratos alone.

| Component | Responsibility | Public Port | Admin Port |
| --- | --- | --- | --- |
| Kratos | Identities, credentials, self-service flows (registration, login, recovery, verification) and sessions | 4433 | 4434 |
| Hydra | OAuth 2.0 authorization server and OpenID provider: the issuer that hands out tokens | 4444 | 4445 |
| Keto | Relationship-based permission checks | 4466 (read) | 4467 (write) |
| Oathkeeper | Identity and access proxy: authenticates and authorizes requests before they reach a backend | 4455 (proxy) | 4456 (API) |
| Login and consent app | Your application: shows login and consent screens and connects Hydra to Kratos or another user store | Yours | None |

Hydra has no user database and no login screen of its own. When a client asks Hydra for tokens, Hydra redirects the browser to your login and consent app, which authenticates the user (often through Kratos) and tells Hydra's admin API whom to issue tokens for. Ory also sells a hosted service, Ory Network, and enterprise builds; their documentation shares a site with the open source projects, so check the deployment-model banner before you copy an example.

## Draw the Request and Administrative Paths

Before you deploy anything, write down who talks to which listener, because exposing an admin port is the most damaging Ory mistake. For each component, record the public URL, the admin listener, the database, the secrets, the callers and the backup owner. Mark which paths browsers, application servers, automation and operators use.

Administrative APIs create identities, issue tokens on a user's behalf and grant permissions, and they have no built-in authentication. Keep them on loopback or a private network, and put any remote admin access behind authentication you control, such as client certificates (see the [mTLS and X.509 Field Manual](/docs/mtls_x509/)). A reverse proxy must not publish every port of a container.

Inspect the listening sockets on the service host:

```console
$ sudo ss -ltnp
```

Then test from outside the management network that the admin ports refuse connections. A firewall rule on paper is not the same as a refused connection.

## Establish a Reproducible Baseline

You can only recover or upgrade what you can reproduce. Record image digests, component versions, configuration hashes, database versions, schema migration state and the identity schema revision. Include the login UI and the reverse proxy, which can break a flow without any change to Kratos or Hydra.

Print the Kratos version:

```console
$ kratos version
```

Print the Hydra version:

```console
$ hydra version
```

Keep the matching configuration reference and CLI with an offline copy of each release. Pin exact versions in the recovery plan, never `latest`: starting a different binary against a restored database can run an unintended migration in the middle of an outage.

### Prepare a Disposable Lab

Use a separate database and a separate Compose project or Kubernetes namespace. Create test users with synthetic addresses and no real credentials, and run a local mail sink if recovery or verification flows are in scope. Set stable public URLs and TLS trust before you open a login screen; changing host names midway changes cookies, redirects and issuer comparisons and muddies every result.

For a Compose lab, check service state:

```console
$ docker compose ps
```

Validate the Compose file without printing substituted secrets:

```console
$ docker compose config --quiet
```

## Model Identity Traits Without Granting Privilege

Kratos stores each user as an identity whose fields, called traits, follow a JSON Schema you supply: the identity schema. The schema also marks which traits act as login identifiers and which receive recovery and verification messages. Users can edit their own traits through the settings flow, so the schema is user-editable data, not an authorization source.

Never make a self-service trait the authoritative source of an administrative role. A user-supplied department or display name is not a permission grant; keep grants in Keto or in Kratos metadata that only the admin API can write.

Treat every schema change as a data migration. Keep test cases for:

- A new identity with only the required traits.
- An existing identity created under the previous schema.
- An invalid identifier and an unexpected property.
- A user attempting to change an administratively owned property.
- A recovery flow after the change.

Test the identity system on the real database topology too. Create the same email address from two requests at once and confirm that exactly one succeeds and that login and recovery still work for it.

## Inspect Browser Flows Without Reimplementing Them

Kratos runs each self-service action (login, registration, recovery, settings) as a flow: a server-side object with an id, an expiry and a set of form fields for the UI to render. Browser flows use cookies and anti-CSRF tokens; API flows, for native apps, return a session token instead. Use the flow type designed for the client, and never put a native session token into a browser app to avoid cookie handling.

Inspect the start of a browser login flow without following redirects:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://identity.example.org/self-service/login/browser
```

Check the redirect destination and the cookie attributes in the output. Do not paste cookies or flow URLs into a public issue. Use a browser's developer tools to follow a complete flow with a disposable identity and a clean cookie jar.

The UI should render the action, method and form nodes the flow provides rather than hard-coding a previous response. Handle an expired flow by starting a new one, never by disabling CSRF protection.

### Verify a Session

A session is Kratos's record that an identity has authenticated. For a lab session stored in a protected curl cookie jar, ask Kratos who it represents:

```console
$ curl --fail --silent --show-error --cookie /run/lab-session.cookies https://identity.example.org/sessions/whoami
```

Treat the response as personal data. Check the stable identity id and the authentication level your application needs, not only a display name, and confirm that an expired or missing session is refused. Logging out of one application does not revoke every session and token for that identity; decide the scope of logout and of emergency revocation explicitly.

## Make Recovery an Operable Service

Account recovery and email verification depend on Kratos's courier, the component that sends email and SMS, and on a working delivery path. A running courier process does not prove that a user receives a message or that its link works through the public proxy.

Test with a disposable identity and a local mail sink. Check the destination, the expiry, single use and the public URL inside the message. Never log the full recovery code or link as routine evidence.

Show the courier options for the installed release:

```console
$ kratos courier watch --help
```

List messages the courier gave up on, through the Kratos admin API:

```console
$ curl --fail --silent --show-error "http://127.0.0.1:4434/admin/courier/messages?status=abandoned"
```

Monitor queue age and failed delivery separately from login success. A healthy population of signed-in users can hide broken recovery until the next password reset wave. If a site has no mail path while disconnected, document an approved manual recovery procedure rather than promising self-service recovery.

## Connect Hydra to Login and Consent

Hydra implements the OAuth 2.0 and OIDC protocol but delegates every human decision to your login and consent app. Each authorization request carries a login challenge, and then a consent challenge. The app fetches the challenge from Hydra's admin API (`/admin/oauth2/auth/requests/login` and `/admin/oauth2/auth/requests/consent`), checks the user's real session, and accepts or rejects it. It must never accept an identity because the browser supplied an identifier.

Use a stable subject, the user id Hydra puts in the `sub` claim. Changing it makes an existing user appear to every OAuth client as a new account.

Inspect discovery through the public issuer URL:

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/openid-configuration
```

Check the issuer and the authorization, token and JWKS endpoints. The issuer must match what clients validate, including scheme, host and any path, and internal container names must never appear in browser-facing redirects.

### Register Clients With Narrow Redirects

Each client has a type, redirect URIs, grant types, scopes and a token endpoint authentication method. A public client, such as a single-page or native app, cannot keep a secret, so it uses the authorization code flow with PKCE and no secret.

Register a confidential web client against the admin API:

```console
$ hydra create oauth2-client --endpoint http://127.0.0.1:4445 --name webapp --grant-type authorization_code,refresh_token --response-type code --scope openid,offline_access --redirect-uri https://app.example.org/callback
```

Register a public client for a browser app (no secret; PKCE required by your app):

```console
$ hydra create oauth2-client --endpoint http://127.0.0.1:4445 --name spa --grant-type authorization_code,refresh_token --response-type code --scope openid --redirect-uri https://app.example.org/spa/callback --token-endpoint-auth-method none
```

Register exact redirect URIs and reject unexpected return targets; do not use broad wildcards to make preview environments convenient. Test an unregistered redirect URI and a mismatched `state` value as negative cases, because a successful happy-path login does not prove the protocol is safe.

## Validate Tokens the Way Hydra Issues Them

The [Keycloak Field Manual](/docs/keycloak/#how-oauth-20-and-openid-connect-work) explains access, ID and refresh tokens and how to validate them; the rules apply unchanged here. What differs is Hydra's default: access tokens are opaque strings, not JWTs (`strategies.access_token` defaults to `opaque`). An API must call introspection on Hydra's admin API to check one, which keeps revocation immediate but makes every API call depend on Hydra. Setting `strategies.access_token` to `jwt` lets APIs validate locally against the JWKS, at the cost of tokens that stay valid until they expire.

Introspect a token from the admin side:

```console
$ hydra introspect token --endpoint http://127.0.0.1:4445 <access-token>
```

Inspect the published signing keys without handling any user's token:

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/jwks.json
```

Use the `jwks_uri` from discovery if it differs in your deployment. APIs that cache keys need a refresh and failure policy, and must fetch new keys only from the issuer's own HTTPS endpoint; accepting a key from anywhere else defeats signature verification.

### Define Machine Authentication Separately

The client credentials flow authenticates a client, not a person. Give each machine client a narrow scope and a named owner, and never reuse a person's session in an unattended job. Rotate a client secret with overlap where the registration allows it: prove the new secret works, remove the old one, then prove the old one fails. Keep tokens and secrets out of process arguments and shell history; see the [Secrets Field Manual](/docs/secrets/) for delivery patterns.

## Add Authorization at the Resource Boundary

A successful login says who someone is, not what they may do; Keto answers the second question. Keto stores relationships as tuples, such as "user alice is an editor of document readme", and evaluates permission questions against them using a namespace model written in the Ory Permission Language.

Ask Keto whether a subject holds a relation on an object, through the read API:

```console
$ keto check User:alice view Document:readme --read-remote 127.0.0.1:4466 --insecure-disable-transport-security
```

The `--insecure-disable-transport-security` flag is for a loopback lab only; use TLS for the read API anywhere else. Keep the permission model small enough to explain with concrete cases: for a document, distinguish reader, editor, owner and administrator, and test direct membership, inherited membership, removal and unrelated subjects.

Treat writes to the relationship graph as administrative operations on the write API. A public client must never create the relationship that authorizes its own request. Record the actor and the resource whenever you grant or revoke access.

### Test Revocation and Failure Behavior

Measure what happens after a grant is removed, including caches in the application, the proxy and the client. A correct permission service cannot undo an application that keeps reusing an old allow decision. Decide which operations fail closed when Keto is unreachable, and never turn a permission-service outage into an allow. For replicated storage, test the documented consistency model rather than assuming every node sees a change at once.

## Put Oathkeeper at a Deliberate Boundary

Oathkeeper sits in front of backends and runs each request through access rules. Each rule matches a method and URL and runs a pipeline of separate stages: authenticators (who is this?), an authorizer (may they?) and mutators (rewrite identity into headers or a token for the backend). A successful authenticator says nothing about authorization, so an `allow` authorizer is a decision, not a default.

Keep rules narrow by method and URL, review every permissive fallback, and make sure clients cannot reach the backend directly and forge the identity headers Oathkeeper would set. When another proxy calls Oathkeeper's decision API instead of routing through it, check what that proxy sends and which response headers it copies; wiring that works in proxy mode can differ in decision mode.

Test these requests before exposure:

1. An authenticated request with the required permission.
2. An authenticated request without the permission.
3. A request with no credentials.
4. A request carrying forged identity headers.
5. A request for a path outside the rule set.
6. A request while the authorization dependency is unavailable.

## Keep Public URLs, Cookies and Proxies Consistent

Most login loops are a disagreement between the public URL, the application's idea of its own URL, and the cookie's scope. Fix that contract rather than weakening cookie security or trusting every forwarded header.

Record the external origin of each browser-facing component. Confirm that TLS termination preserves the scheme and that each service accepts forwarded headers only from the proxy in front of it. Inspect response headers for the expected URL and cookie attributes:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://identity.example.org/
```

Check the cookie's `Domain`, `Path`, `Secure`, `HttpOnly` and `SameSite` attributes against the application's real browser flow. Cross-origin and same-site are different tests; do not judge them from how host names look. Use browser traces for cookie decisions, because `curl` can reach an endpoint while a browser correctly refuses to attach a cookie.

## Migrate Databases as a Separate Operation

Each Ory service creates and upgrades its own schema with a `migrate sql` command, and an upgrade usually needs one. Keep the connection string (DSN) in a protected file or secret store and pass it through the `DSN` environment variable with `-e`, so the password never lands in shell history.

Show which Kratos migrations are applied and pending:

```console
$ kratos migrate sql status -e
```

Show the same for Hydra:

```console
$ hydra migrate sql status -e
```

:::caution
Migrations change persistent identity state. Before you run one, restore a recent backup into an isolated database, run the migration there, and keep that backup as your way back. Restarting an older image does not reverse a migration.
:::

Apply pending Kratos migrations (repeat with `hydra` for Hydra):

```console
$ kratos migrate sql up -e --yes
```

The older form `migrate sql <dsn>`, which you will still see in guides, is deprecated in favor of `migrate sql up`. Run migrations once, from the release process, rather than letting every replica race to migrate at startup. Afterwards, verify existing login, new registration, recovery, session checks, token issuance and permission checks, and count identities; a migration exit code does not prove that users kept access.

## Back Up More Than the Database

Recovery needs the database plus everything that gives it meaning: identity schemas, configuration, signing and encryption secrets, client registrations, permission models and the login and consent app. Keep compatible versions of each together.

Protect backups as credential-bearing assets: anyone with the backup and its keys holds every password hash and signing secret. Keep the recovery material reachable when the identity service itself is down. Restore into isolation with synthetic or protected identities, and block mail delivery, callbacks and replication from the restored copy.

Write down what restoring an older point can bring back: old sessions, removed clients, revoked permissions or earlier trait values. Reconcile changes made after the recovery point before you reopen access.

## Plan for Disconnection

When a site loses its link, tokens already issued keep working only as long as their checks are local. Local JWT signature validation does not make registration, recovery, refresh, introspection or permission changes work without the services.

For each site, record which components stay local: identity, database, authorization, key distribution, DNS, time and message delivery. Test a cold start as well as a running system with warm caches. Choose token and session lifetimes from your risk and recovery needs; stretching every credential to outlast a long outage also stretches the life of a stolen one. Rehearse by cutting one dependency at a time and recording what was accepted, refused and cached, and how the system converged when the link returned.

## When It Breaks

Capture one failing flow with a disposable identity before you change anything, and avoid collecting unbounded logs that contain real sessions and personal data.

### Login Loops Back to the Login Page

The user submits the form and lands on the login page again. The browser did not store the session cookie, or the cookie is scoped to a different host than the app. Read the cookie attributes and redirect target:

```console
$ curl --silent --show-error --dump-header - --output /dev/null https://identity.example.org/self-service/login/browser
```

Make the public URLs in the Kratos configuration match the browser's address bar, serve HTTPS end to end, and set the cookie domain to cover both the UI and Kratos. Confirm the fix in browser developer tools, not only with `curl`.

### Recovery or Verification Email Never Arrives

The flow says a message was sent and nothing arrives. The message was never queued, the courier is not running, or delivery failed. List abandoned messages:

```console
$ curl --fail --silent --show-error "http://127.0.0.1:4434/admin/courier/messages?status=abandoned"
```

An empty list with no queued message points at the flow or schema (no trait marked for recovery). Abandoned messages point at SMTP settings or the relay. If messages sit in `queued`, nothing is sending them: run `kratos courier watch` as its own process, or start Kratos with `kratos serve --watch-courier` on a single-instance setup.

### OAuth Client Gets a Redirect URI Error

Hydra refuses the authorization request with a redirect URI mismatch. The URI the client sends is not registered character for character, or the request names the wrong client. Read the client's registration:

```console
$ hydra get oauth2-client <client-id> --endpoint http://127.0.0.1:4445
```

Register the exact URI the client sends; do not add a wildcard.

### Clients Reject Tokens With an Invalid Issuer

Clients report an issuer mismatch, or redirects point at an internal container name. Hydra's public URL setting does not match the URL clients use. Read the issuer Hydra advertises:

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/openid-configuration
```

Set Hydra's issuer and public URLs (`urls.self.issuer` and `urls.self.public`) to the public HTTPS origin and restart.

### Login Works but Access Is Denied

Authentication succeeds and the resource refuses the request. The identity is fine; the relationship is missing, or the application asks Keto the wrong question. Ask Keto the same question the application asks:

```console
$ keto check User:alice view Document:readme --read-remote 127.0.0.1:4466 --insecure-disable-transport-security
```

If Keto answers `Denied`, write the missing tuple through the write API as an audited admin change. If it answers `Allowed`, the application, a cache or Oathkeeper's authorizer is making a different decision.

### Every Flow Is Slow

Logins, token calls and checks all slow down together. The shared factor is the database: slow queries or an exhausted connection pool. Count database connections by state on PostgreSQL (see the [Databases Field Manual](/docs/databases/)):

```console
$ sudo -u postgres psql -c "select state, count(*) from pg_stat_activity group by state;"
```

Many `idle in transaction` or a count at the server's limit points at the pool; few connections with slow responses points at queries or the disk.

### One Node Behaves Differently

One replica accepts what the others refuse. Its configuration, image or schema state differs. Compare versions and migration state on each node:

```console
$ kratos migrate sql status -e
```

Redeploy the odd node from the same pinned image and configuration hash as the rest.

### Users Missing or Changed After a Restore

Users cannot sign in, or OAuth clients see them as new accounts, after a restore or migration. The restore point predates their changes, or the subject identifiers changed. Do not repair login by deleting and recreating identities: a new identity gets a new id, which every client treats as a different user. Preserve the records, reproduce the failure in an isolated copy, and use supported admin APIs or migrations, with an audit trail, rather than editing credential tables by hand.

## Quick Reference

| Task | Command or Endpoint |
| --- | --- |
| Kratos version | `kratos version` |
| Hydra version | `hydra version` |
| Migration state | `kratos migrate sql status -e`, `hydra migrate sql status -e` |
| Apply migrations | `kratos migrate sql up -e --yes`, `hydra migrate sql up -e --yes` |
| Courier options | `kratos courier watch --help` |
| Abandoned messages | `GET http://127.0.0.1:4434/admin/courier/messages?status=abandoned` |
| Session identity | `GET <kratos-public>/sessions/whoami` |
| Start a browser login | `GET <kratos-public>/self-service/login/browser` |
| OpenID discovery | `GET <issuer>/.well-known/openid-configuration` |
| Signing keys | The discovery document's `jwks_uri` (default `/.well-known/jwks.json`) |
| Register a client | `hydra create oauth2-client --endpoint http://127.0.0.1:4445 ...` |
| Read a client | `hydra get oauth2-client <client-id> --endpoint http://127.0.0.1:4445` |
| Introspect a token | `hydra introspect token --endpoint http://127.0.0.1:4445 <token>` |
| Permission check | `keto check <ns>:<subject> <relation> <ns>:<object> --read-remote 127.0.0.1:4466` |
| Host listeners | `sudo ss -ltnp` |

| Component | Public | Admin |
| --- | --- | --- |
| Kratos | 4433 | 4434 |
| Hydra | 4444 | 4445 |
| Keto | 4466 (read) | 4467 (write) |
| Oathkeeper | 4455 (proxy) | 4456 (API) |

## Sources

- [Kratos](https://github.com/ory/kratos/releases), [Hydra](https://github.com/ory/hydra/releases), [Keto](https://github.com/ory/keto/releases) and [Oathkeeper](https://github.com/ory/oathkeeper/releases) releases: v26.2.0 release dates and notes; the configuration schemas at that tag give the default ports and `strategies.access_token`.
- [Kratos configuration reference](https://www.ory.com/docs/kratos/reference/configuration): public and admin URLs, cookies and courier settings.
- [Identity schemas](https://www.ory.com/docs/kratos/manage-identities/identity-schema) and [self-service flows](https://www.ory.com/docs/kratos/self-service): traits, identifiers, browser and API flows.
- [Session management](https://www.ory.com/docs/kratos/session-management/overview): `/sessions/whoami` and session lifetimes.
- [Mail courier for self-hosted Kratos](https://www.ory.com/docs/kratos/self-hosted/mail-courier-selfhosted) and [`kratos courier watch`](https://www.ory.com/docs/kratos/cli/kratos-courier-watch): message delivery and the courier process.
- [`kratos migrate sql`](https://www.ory.com/docs/kratos/cli/kratos-migrate-sql) and [`hydra migrate sql`](https://www.ory.com/docs/hydra/cli/hydra-migrate-sql): `-e`, `--yes`, subcommands and the backup warning.
- [Hydra production preparation](https://www.ory.com/docs/hydra/self-hosted/production) and [custom login and consent flow](https://www.ory.com/docs/oauth2-oidc/custom-login-consent/flow): admin API exposure and the challenge flow.
- [`hydra create oauth2-client`](https://www.ory.com/docs/hydra/cli/hydra-create-oauth2-client) and [`hydra introspect token`](https://www.ory.com/docs/hydra/cli/hydra-introspect-token): client registration and introspection flags.
- [Keto relation tuples](https://www.ory.com/docs/keto/concepts/relation-tuples) and [`keto check`](https://www.ory.com/docs/keto/cli/keto-check): the relationship model and the check command.
- [Oathkeeper access rules](https://www.ory.com/docs/oathkeeper/api-access-rules) and [rule pipeline](https://www.ory.com/docs/oathkeeper/pipeline): authenticators, authorizers and mutators.
- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html) and [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700): token validation and current OAuth 2.0 security practice.
