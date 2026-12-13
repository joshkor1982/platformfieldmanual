"""Keycloak: one login with the authorization code flow and PKCE, then one API call."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The authorization code flow with PKCE against Keycloak. 1: the webapp creates a random "
        "state value and a PKCE challenge and redirects the browser to the Keycloak login page at "
        "the realm's auth endpoint. 2: after the password and one-time code, Keycloak redirects "
        "the browser back to the webapp's registered redirect URI with a one-time code and the "
        "state. 3: the webapp sends the code and its PKCE verifier, plus its secret if it is a "
        "confidential client, straight to the Keycloak token endpoint. 4: Keycloak returns an "
        "access token, an ID token and a refresh token; the ID token stays with the webapp. "
        "5: the webapp calls the API with the access token. 6: the API checks the token's "
        "signature against the public keys it fetches and caches from the realm's JWKS URL, "
        "then checks iss, aud and exp."),
        cell_w=184, cell_h=104, top=34)
    f.lane(0, "In the browser")
    f.lane(1, "Server to server")
    f.lane(2, "Using the token")
    f.card("app", 0, 0, "Webapp", "state + challenge")
    f.card("login", 1, 0, "Keycloak login", ".../auth", style="accent")
    f.card("cb", 2, 0, "Webapp callback", "code + state")
    f.card("token", 2, 1, "Token endpoint", ".../token", style="accent")
    f.card("held", 1, 1, "Webapp", "access, ID, refresh")
    f.card("api", 1, 2, "API", "checks the JWT")
    f.card("jwks", 2, 2, "JWKS keys", ".../certs", style="accent")
    f.arrow("app", "login", "1")
    f.arrow("login", "cb", "2", style="flow_acc")
    f.arrow("cb", "token", "3", style="flow_acc")
    f.arrow("token", "held", "4")
    f.arrow("held", "api", "5 access token")
    f.arrow("api", "jwks", "6")
    f.note(0.0, 1.40, "a stolen code fails")
    f.note(0.0, 1.57, "without the verifier")
    f.legend("accent", "Keycloak, realm demo")
    f.legend("flow_acc", "the one-time code")
    f.legend("flow", "a request, in order")
    return f
