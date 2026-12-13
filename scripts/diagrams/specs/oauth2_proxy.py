"""oauth2-proxy: one login through the proxy, from the first anonymous request to a signed-in request."""
from pfmfig import Flow

ALT = (
    "One login through oauth2-proxy, in three passes. With no session: 1, the browser asks for "
    "/page; 2, oauth2-proxy sets a CSRF cookie and redirects the browser to the IdP sign-in page. "
    "On the callback: 3, after sign-in the IdP redirects the browser to /oauth2/callback with a "
    "code and a state value, and the proxy checks the state against the CSRF cookie; 4, the proxy "
    "redeems the code at the IdP token endpoint; 5, it verifies the ID token and applies its allow "
    "rules, answering 403 if a rule fails; 6, it sets the _oauth2_proxy session cookie and "
    "redirects the browser back to /page. Signed in: 7, the browser sends /page with the cookie; "
    "8, the proxy finds a valid session and forwards the request to the upstream app with "
    "X-Forwarded-User and X-Forwarded-Email headers. The app never sees a password or a token.")


def build():
    f = Flow(760, alt=ALT, cell_w=196, cell_h=104, top=34)
    f.lane(0, "No session")
    f.lane(1, "Callback")
    f.lane(2, "Signed in")
    w = 0.78
    f.card("b0", 0, 0, "Browser", "GET /page", w=w)
    f.card("start", 1, 0, "oauth2-proxy", "CSRF cookie, 302", style="accent", w=w)
    f.card("login", 2, 0, "IdP sign-in", "password, MFA", w=w)
    f.card("cb", 2, 1, "/oauth2/callback", "check state", style="accent", w=w)
    f.card("token", 1, 1, "Token endpoint", "code for ID token", w=w)
    f.card("verify", 0, 1, "Verify, allow", "fail: 403", style="accent", w=w)
    f.card("b1", 0, 2, "Browser", "_oauth2_proxy cookie", w=w)
    f.card("check", 1, 2, "oauth2-proxy", "session valid", style="accent", w=w)
    f.card("app", 2, 2, "Upstream app", "X-Forwarded-Email", w=w)
    f.arrow("b0", "start", "1")
    f.arrow("start", "login", "2")
    f.arrow("login", "cb", "3 code + state")
    f.arrow("cb", "token", "4")
    f.arrow("token", "verify", "5")
    f.arrow("verify", "b1", "6 cookie, 302 /page")
    f.arrow("b1", "check", "7", style="flow_acc")
    f.arrow("check", "app", "8", style="flow_acc")
    f.legend("accent", "oauth2-proxy")
    f.legend("flow", "the login, in order")
    f.legend("flow_acc", "a signed-in request")
    return f
