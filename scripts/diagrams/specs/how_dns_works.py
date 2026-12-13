"""How DNS Works: the path of one lookup, from the application to the authoritative server."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One DNS lookup for www.example.org. 1: the application asks the stub resolver on the "
        "same machine. 2: the stub resolver asks a recursive resolver. 3: the recursive resolver "
        "asks a root server, which refers it to the .org servers. 4: the .org servers refer it to "
        "the example.org name servers. 5: the authoritative server answers with the address and a "
        "TTL. The answer travels back the same way and is cached at the recursive resolver and the "
        "stub resolver until its TTL runs out."),
        cell_w=190, cell_h=104, top=34)
    f.lane(0, "Your machine")
    f.lane(1, "Your resolver")
    f.lane(2, "DNS hierarchy")
    f.card("app", 0, 0, "Application", "wants www.example.org", w=0.82)
    f.card("stub", 1, 0, "Stub resolver", "cache, hosts file", w=0.82)
    f.card("rec", 1, 1, "Recursive resolver", "cache, follows referrals", style="accent", w=0.82)
    f.card("root", 0, 2, "Root servers", "refer: ask .org", w=0.82)
    f.card("tld", 1, 2, ".org servers", "refer: ask example.org", w=0.82)
    f.card("auth", 2, 2, "example.org servers", "A 192.0.2.10, TTL 300", style="accent", w=0.82)
    f.arrow("app", "stub", "1")
    f.arrow("stub", "rec", "2")
    f.arrow("rec", "root", "3", route="h")
    f.arrow("rec", "tld", "4")
    f.arrow("rec", "auth", "5", style="flow_acc", route="h")
    f.note(1.92, 0.3, "answers come back this way")
    f.note(1.92, 0.48, "and are cached for the TTL")
    f.legend("accent", "where the answer is cached or comes from")
    f.legend("flow", "a question, in order")
    return f
