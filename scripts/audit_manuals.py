import os, re, sys, json, pathlib, ipaddress
D = pathlib.Path(sys.argv[1])
SKIP = {"index", "complete"}
# Words this library must not contain are kept out of the repository. Put one pattern per
# line in scripts/private_words.txt (ignored by git) or name a file in PFM_PRIVATE_WORDS.
_WORDS = pathlib.Path(os.environ.get("PFM_PRIVATE_WORDS", pathlib.Path(__file__).with_name("private_words.txt")))
_LIST = [w.strip() for w in _WORDS.read_text().splitlines() if w.strip()] if _WORDS.exists() else []
SENS = r"\b(" + "|".join(_LIST) + r")\b" if _LIST else None
TELLS = r"\b(delve|seamless(ly)?|robust|comprehensive|leverag(e|es|ing)|in conclusion|it'?s worth noting|game[- ]changer|unlock|empower|simply|utiliz(e|es|ing)|cutting[- ]edge|plethora|myriad)\b"
SHIP = r"\b(hull|planet|flight school|the captain|one ship)\b"
LOWER = {"a","an","the","and","or","of","to","in","on","for","with","at","by","from","vs","as","nor","but","into","per","via","is"}
out = {}
for f in sorted(D.glob("*.md")):
    s = f.stem
    if s in SKIP: continue
    t = f.read_text()
    body = re.sub(r"```.*?```", "", t, flags=re.S)
    r = {}
    r["words"] = len(t.split())
    r["dashes"] = len(re.findall("[–—]", t))
    r["nonascii"] = sorted(set(c for c in t if ord(c) > 127))[:12]
    heads = re.findall(r"^(#{2,3}) (.+)$", body, re.M)
    h2 = [h for l, h in heads if l == "##"]
    r["h2"] = h2
    need = {"about": any("About This Manual" in h for h in h2),
            # the opening concept section: "Purpose and Scope", or a named one right after "About This Manual"
            "what": any("Purpose and Scope" in h for h in h2) or (len(h2) > 1 and h2[0] == "About This Manual"),
            "breaks": any("Failure Modes and Fixes" in h for h in h2),
            "ref": any(re.search("Cheat Sheet|Quick Reference", h) for h in h2),
            "sources": any(h == "Sources" for h in h2)}
    r["missing"] = [k for k, v in need.items() if not v]
    about = re.search(r"## About This Manual\n(.+?)\n## ", t, re.S)
    a = about.group(1) if about else ""
    r["version_claim"] = bool(re.search(r"\d+\.\d+", a))
    # The check date is the latest date in a sentence that says "checked" or
    # "verified"; a release date often comes earlier in the same paragraph.
    # Fall back to the latest date anywhere in About This Manual.
    said = [d for sent in re.split(r"(?<=[.!?])\s+", a)
            if re.search(r"\b(checked|verified)\b", sent, re.I)
            for d in re.findall(r"20\d\d-\d\d-\d\d", sent)]
    ds = said or re.findall(r"20\d\d-\d\d-\d\d", a)
    r["checked_date"] = max(ds) if ds else None
    src = re.search(r"## Sources\n(.+)$", t, re.S)
    r["source_links"] = len(re.findall(r"https?://", src.group(1))) if src else 0
    r["sensitive"] = sorted(set((x if isinstance(x, str) else x[0]).lower() for x in re.findall(SENS, body, re.I))) if SENS else []
    # Inline code holds command and flag names (`restic unlock`), not prose.
    prose = re.sub(r"`[^`\n]*`", "", body)
    r["tells"] = sorted(set(x[0].lower() if isinstance(x, tuple) else x.lower() for x in re.findall(TELLS, prose, re.I)))
    r["ship_era"] = sorted(set(x.lower() for x in re.findall(SHIP, body, re.I)))
    ips = []
    for ip in set(re.findall(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", t)):
        try:
            a_ = ipaddress.ip_address(ip)
        except ValueError:
            continue
        # Documentation ranges (RFC 5737) and shared address space for
        # carrier-grade NAT (RFC 6598, 100.64.0.0/10) are not public addresses.
        doc = any(a_ in ipaddress.ip_network(n) for n in ["192.0.2.0/24","198.51.100.0/24","203.0.113.0/24","100.64.0.0/10"])
        if not (a_.is_private or a_.is_loopback or doc or a_.is_unspecified or a_.is_multicast or a_.is_link_local or ip.startswith(("1.1.1.","8.8.","9.9.9"))):
            ips.append(ip)
    r["public_ips"] = sorted(ips)
    bad = []
    for l, h in heads:
        ws = re.findall(r"[A-Za-z][\w'-]*", re.sub(r"`[^`]*`", "", h))
        for i, w in enumerate(ws):
            if w.islower() and (i == 0 or w not in LOWER) and not re.match(r"^(kubectl|helm|git|e\.g|vs)$", w):
                bad.append(h); break
    r["case_heads"] = bad[:5]
    links = re.findall(r"\]\((/[^)#\s]+)", t)
    r["internal_links"] = links
    blocks = re.findall(r"```(sh|bash|console|shell)\n(.*?)```", t, re.S)
    multi = sum(1 for _, b in blocks if len([x for x in b.splitlines() if x.strip() and not x.strip().startswith("#") and not x.rstrip().endswith("\\") ]) > 1)
    r["sh_blocks"] = len(blocks); r["multi_cmd_blocks"] = multi
    r["todo"] = len(re.findall(r"\b(TODO|TBD|FIXME|XXX)\b", t))
    out[s] = r
json.dump(out, open(sys.argv[2], "w"), indent=1)
print("manuals", len(out))
for k in ["dashes","todo"]:
    print(k, {s:v[k] for s,v in out.items() if v[k]})
print("missing", {s:v["missing"] for s,v in out.items() if v["missing"]})
print("no version", [s for s,v in out.items() if not v["version_claim"]])
print("dates", sorted(set((v["checked_date"]) for v in out.values() if True), key=str))
print("old/no date", [s for s,v in out.items() if not v["checked_date"] or v["checked_date"] < "2026-11-01"])
print("few sources(<3)", {s:v["source_links"] for s,v in out.items() if v["source_links"] < 3})
print("sensitive", {s:v["sensitive"] for s,v in out.items() if v["sensitive"]})
print("ship", {s:v["ship_era"] for s,v in out.items() if v["ship_era"]})
print("tells", {s:v["tells"] for s,v in out.items() if v["tells"]})
print("ips", {s:v["public_ips"] for s,v in out.items() if v["public_ips"]})
print("nonascii", {s:v["nonascii"] for s,v in out.items() if v["nonascii"]})
print("casing", {s:v["case_heads"] for s,v in out.items() if v["case_heads"]})
print("multi-cmd blocks", {s:f'{v["multi_cmd_blocks"]}/{v["sh_blocks"]}' for s,v in out.items() if v["multi_cmd_blocks"]})
