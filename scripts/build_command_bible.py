#!/usr/bin/env python3
"""Regenerate src/content/docs/docs/command_bible.md from src/data/command_bible.json.

The Command Bible is the library's everyday commands, one line each, under a
short label that says what the command does. The curated list lives in
src/data/command_bible.json, keyed by manual slug. Each tool's commands sit in
topics, in the order someone uses the tool:

    {"kubernetes": [{"topic": "Pods and Logs",
                     "commands": [{"label": "List Pods in All Namespaces",
                                   "cmd": "kubectl get pods -A"}, ...]},
                    ...], ...}

An entry may carry "warn", a one-line warning printed before a destructive
command. Shelves and tools appear in the order of src/lib/categories.mjs.

Every command must still exist in its source manual: each word of the entry,
apart from <placeholders>, has to appear, in order, in one `$ ` command line
of that manual. The script exits 1 and names the entry when one does not, so a
manual edit can never leave the bible teaching a command the manual dropped.

Run from the site root:
    python3 scripts/build_command_bible.py
    python3 scripts/build_command_bible.py --check   # verify only, write nothing
"""

from __future__ import annotations

import json
import re
import shlex
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "src" / "content" / "docs" / "docs"
DATA = ROOT / "src" / "data" / "command_bible.json"
CATEGORIES = ROOT / "src" / "lib" / "categories.mjs"
OUT = DOCS / "command_bible.md"
SLUG = "command_bible"
PLACEHOLDER = re.compile(r"<[^<>\s]+>")


def categories():
    src = CATEGORIES.read_text()
    pat = re.compile(r"key: '(\w+)',\s*title: '([^']+)'.*?slugs: \[([^\]]*)\]", re.S)
    return [(m.group(2), re.findall(r"'(\w+)'", m.group(3))) for m in pat.finditer(src)]


def frontmatter(slug):
    text = (DOCS / f"{slug}.md").read_text()
    label = re.search(r'^\s+label: "([^"]+)"', text, re.M)
    return text, (label.group(1) if label else slug)


def command_lines(text):
    """Every `$ ` line inside a console block, without the prompt."""
    lines, inside = [], False
    for line in text.splitlines():
        if line.startswith("```"):
            inside = not inside and line[3:].strip() == "console"
            continue
        if inside and line.startswith("$ "):
            lines.append(line[2:])
    return lines


def token_pattern(token):
    """A command word as a regex: each <placeholder> stands for any value."""
    parts = PLACEHOLDER.split(token)
    return re.compile(".+?".join(re.escape(p) for p in parts) + r"\Z", re.S)


def in_order(patterns, tokens):
    it = iter(tokens)
    return all(any(p.match(t) for t in it) for p in patterns)


def found_in(cmd, source_lines):
    """True when every word of cmd matches, in order, a word of one source line.

    A word that is wholly a placeholder may stand for a value the manual wrote
    as more than one word, so it is skipped rather than matched.
    """
    pats = [token_pattern(t) for t in split(cmd) if not PLACEHOLDER.fullmatch(t)]
    return any(in_order(pats, split(line)) for line in source_lines)


def split(cmd):
    """Shell words, so a quoted value counts as one word; plain split if unbalanced."""
    try:
        return shlex.split(cmd, comments=False)
    except ValueError:
        return cmd.split()


def entries(data, slug):
    """Every command of one tool, across its topics, in order."""
    return [e for t in data.get(slug, []) for e in t["commands"]]


def heading(label):
    """Title Case headings keep lowercase tool names in code font."""
    return re.sub(r"\b(containerd|systemd|jq|yq|cert-manager|oauth2-proxy|etcd|nginx|tmux)\b", r"`\1`", label)


def render(data):
    shelves = []
    for title, slugs in categories():
        tools = [s for s in slugs if data.get(s)]
        if tools:
            shelves.append((title, tools))
    total = sum(len(entries(data, s)) for _, tools in shelves for s in tools)
    ntools = sum(len(tools) for _, tools in shelves)

    out = [
        "---",
        'title: "Command Bible Field Manual"',
        'description: "The everyday commands from every manual in the library, one line each '
        'under a label that says what it does, grouped by shelf and tool."',
        "sidebar:",
        '  label: "Command Bible"',
        "  order: 131",
        "---",
        "",
        "Download the [Command Bible PDF](/field-manuals/command_bible.pdf) for offline use, "
        "the [EPUB](/field-manuals/epub/command_bible.epub) for an e-reader, or read every manual "
        "in one volume in [The Complete Field Manual](/docs/complete/#command-bible-field-manual).",
        "",
        "## About This Manual",
        "",
        f"This manual is the library with the prose taken out: {total:,} everyday commands from "
        f"{ntools} manuals, each under a short label that says what it does. It is for the moment "
        "you know what you need to do and want the exact command, whether that is pinging a host, "
        "following a pod's logs or undoing a commit. It leaves out the why, the setup and the "
        "rare cases; each tool's section links its full manual, which explains every command here "
        "and covers the rest.",
        "",
        "Every command is taken from its tool's manual, which names the version it was written "
        "against and the date it was checked against the official documentation. This collection "
        "matches the library's edition 1.8.0, verified against those manuals on 2026-12-16. You "
        "need a shell; [the Shell and Coreutils manual](/docs/shell_coreutils/) covers one.",
        "",
        "## What Each Entry Gives You",
        "",
        "The book runs shelf, then tool, then topic. Shelves follow the library's order. Inside "
        "each tool the commands sit under topics, such as Contexts and Namespaces or "
        "Troubleshooting, and the topics run in the order you use the tool: install or connect, "
        "inspect, change, clean up, then troubleshoot. Each entry is a label that says what the "
        "command does, then the command underneath. For example:",
        "",
        "**Ping a Host**",
        "",
        "```console",
        "$ ping -c 4 10.0.0.1",
        "```",
        "",
        "Read the commands with these conventions:",
        "",
        "- `$ ` is the prompt. Type what follows it.",
        "- Words in angle brackets, such as `<pod>` or `<namespace>`, are placeholders. Replace "
        "the brackets and the word with your own value.",
        "- Commands that need root start with `sudo`.",
        "- A warning line comes before every command that deletes or overwrites something. Read "
        "it before you run the command.",
        "- Example names such as `example.com`, `registry.example.test` and `10.0.0.1` stand in "
        "for your own hosts and addresses.",
        "",
    ]
    for title, tools in shelves:
        out += [f"## {title}", ""]
        for slug in tools:
            _, label = frontmatter(slug)
            out += [f"### {heading(label)}", "",
                    f"The full [{label} manual](/docs/{slug}/) explains each of these.", ""]
            for topic in data[slug]:
                out += [f"#### {heading(topic['topic'])}", ""]
                for e in topic["commands"]:
                    out += [f"**{e['label']}**", ""]
                    if e.get("warn"):
                        out += [f"Warning: {e['warn']}", ""]
                    out += ["```console", f"$ {e['cmd']}", "```", ""]
    return out


def main():
    check_only = "--check" in sys.argv
    data = json.loads(DATA.read_text())
    known = {s for _, slugs in categories() for s in slugs}
    errors = []
    for slug, topics in data.items():
        if slug not in known:
            errors.append(f"{slug}: not a manual in categories.mjs")
            continue
        names = [t.get("topic", "") for t in topics]
        for name in names:
            if not name or names.count(name) > 1 or re.search("[–—]", name):
                errors.append(f"{slug}: topic '{name}' is empty, repeated or has a dash")
        if any(not t.get("commands") for t in topics):
            errors.append(f"{slug}: a topic has no commands")
        text, _ = frontmatter(slug)
        lines = command_lines(text)
        for e in entries(data, slug):
            if not found_in(e["cmd"], lines):
                errors.append(f"{slug}: '{e['label']}' is no longer in the manual: {e['cmd']}")
            if re.search("[–—]", e["label"] + e["cmd"] + e.get("warn", "")):
                errors.append(f"{slug}: '{e['label']}' contains a dash character")
    errors += tail_checks(data)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        sys.exit(1)
    if check_only:
        print(f"command bible: {sum(len(entries(data, s)) for s in data)} commands verified")
        return
    OUT.write_text("\n".join(render(data) + render_tail(data)).rstrip("\n") + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}")

# The closing sections. Every command here is also checked against the
# manual named beside it, exactly like the shelf entries.
BREAKS = [
    ("A Host or Service Cannot Be Reached",
     "Climb the connectivity ladder: the gateway, the route, the port, then the protocol. The first test that fails names the broken layer.",
     [("networking", "Ping the Gateway", "ping -c 4 10.0.0.1"),
      ("networking", "Show the Route to an Address", "ip route get 10.20.30.40"),
      ("networking", "Test if a TCP Port Is Open", "nc -zv 10.0.0.5 443"),
      ("networking", "Test an HTTPS Endpoint with curl", "curl -v --connect-timeout 3 -o /dev/null https://portal.example.org/")]),
    ("A Name Does Not Resolve",
     "Check which resolver the host uses, then ask a DNS server directly, then ask the way applications do.",
     [("networking", "Show DNS Resolver Status", "resolvectl status"),
      ("networking", "Look Up an Address with dig", "dig +short @10.0.0.53 portal.example.org"),
      ("networking", "Resolve a Host via the System Resolver", "getent hosts portal.example.org")]),
    ("A Pod Will Not Start or Keeps Restarting",
     "The events say why the pod is stuck; the previous container's log says why it crashed.",
     [("platform_triage", "Describe a Pod's Scheduling and Events", "kubectl -n <namespace> describe pod <pod>"),
      ("platform_triage", "Read a Crashed Container's Previous Log", "kubectl -n <namespace> logs <pod> -c <container> --previous --tail=100"),
      ("platform_triage", "List Recent Events in a Namespace", "kubectl events -n <namespace>")]),
    ("A Service on a Linux Host Is Down",
     "Find the failed unit, read its status, then read its log.",
     [("platform_triage", "List Failed systemd Units", "systemctl --failed --no-pager"),
      ("linux_systemd", "Check a Unit's Status", "systemctl status <unit>"),
      ("linux_systemd", "Follow a Unit's Logs", "journalctl -u <unit> -n 100 -f")]),
    ("A Disk Is Full",
     "Find the full filesystem, then the directory that filled it.",
     [("linux_systemd", "Check Disk Space Usage", "df -h"),
      ("linux_systemd", "Find What Is Using Disk Space", "sudo du -xh -d1 /var | sort -h")]),
    ("A Certificate Is Rejected",
     "See what the server sends, check the dates, then check the chain.",
     [("tls_certificates", "Show the Full Chain a Server Sends", "openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null"),
      ("tls_certificates", "Print a Certificate's Expiry Date", "openssl x509 -in <cert.pem> -noout -enddate"),
      ("tls_certificates", "Verify a Certificate with an Intermediate", "openssl verify -CAfile <ca.pem> -untrusted <intermediate.pem> <cert.pem>")]),
    ("You Are Not Sure Which Cluster You Are On",
     "Check before any change. Most cluster accidents start in the wrong context.",
     [("platform_triage", "Check the Current kubectl Context", "kubectl config current-context"),
      ("platform_triage", "Show the Active Cluster and User", "kubectl config view --minify")]),
]

QUICK = [
    ("kubernetes", "List pods in all namespaces", "kubectl get pods -A"),
    ("kubernetes", "Follow a pod's logs", "kubectl logs <pod> -f --tail=100"),
    ("kubernetes", "Open a shell in a container", "kubectl exec -it <pod> -- sh"),
    ("kubernetes", "Apply a manifest", "kubectl apply -f <file.yaml>"),
    ("kubernetes", "Roll back a Deployment", "kubectl rollout undo deployment/<name>"),
    ("helm", "List releases in all namespaces", None),
    ("docker", "List running containers", None),
    ("git", "Show status with branch info", "git status -sb"),
    ("git", "Push a new branch and set upstream", "git push -u origin <branch>"),
    ("ssh", "Connect to a server", None),
    ("networking", "Test if a TCP port is open", "nc -zv 10.0.0.5 443"),
    ("networking", "List listening sockets with process names", "sudo ss -ltnp"),
    ("linux_systemd", "Follow a unit's logs", "journalctl -u <unit> -n 100 -f"),
    ("linux_systemd", "Check disk space usage", "df -h"),
    ("tls_certificates", "Print a certificate's expiry date", "openssl x509 -in <cert.pem> -noout -enddate"),
    ("jq_yq", "Read a value from YAML", None),
]

SOURCES = [
    ("Kubernetes: kubectl reference", "https://kubernetes.io/docs/reference/kubectl/", "kubectl commands and flags"),
    ("Git reference manual", "https://git-scm.com/docs", "git commands and options"),
    ("Docker CLI reference", "https://docs.docker.com/reference/cli/docker/", "docker commands"),
    ("Helm commands", "https://helm.sh/docs/helm/", "helm commands and flags"),
    ("The Linux man-pages project", "https://man7.org/linux/man-pages/", "ip, ss, ping and the other Linux networking and process tools"),
    ("systemd manual pages", "https://www.freedesktop.org/software/systemd/man/latest/", "systemctl, journalctl and resolvectl"),
    ("OpenSSL command documentation", "https://docs.openssl.org/master/man1/", "openssl x509, req, verify and s_client"),
    ("GNU Coreutils manual", "https://www.gnu.org/software/coreutils/manual/", "the core shell utilities"),
]


def quick_cmd(data, slug, label, cmd):
    """A Quick Reference row takes its command from the shelf entry with that label."""
    if cmd:
        return cmd
    for e in entries(data, slug):
        if e["label"].lower() == label.lower():
            return e["cmd"]
    raise SystemExit(f"quick reference: no {slug} entry labeled '{label}'")


def tail_checks(data):
    errors = []
    for _, _, cmds in BREAKS:
        for slug, label, cmd in cmds:
            if not found_in(cmd, command_lines((DOCS / f"{slug}.md").read_text())):
                errors.append(f"When It Breaks: '{label}' is not in {slug}: {cmd}")
    for slug, label, cmd in QUICK:
        c = quick_cmd(data, slug, label, cmd)
        if not found_in(c, command_lines((DOCS / f"{slug}.md").read_text())):
            errors.append(f"Quick Reference: '{label}' is not in {slug}: {c}")
    return errors


def render_tail(data):
    out = ["## When It Breaks", "",
           "When something fails, start with these commands, chosen by symptom. Each one also "
           "appears on its tool's shelf above, and its manual explains how to read the result.", ""]
    for symptom, intro, cmds in BREAKS:
        out += [f"### {symptom}", "", intro, ""]
        for slug, label, cmd in cmds:
            out += [f"**{label}**", "", "```console", f"$ {cmd}", "```", ""]
    out += ["## Quick Reference", "",
            "The commands most engineers type every day, from the shelves above:", "",
            "| Task | Command | Manual |", "| --- | --- | --- |"]
    for slug, label, cmd in QUICK:
        c = quick_cmd(data, slug, label, cmd).replace("|", "\\|")
        _, name = frontmatter(slug)
        out.append(f"| {label[0].upper() + label[1:]} | `{c}` | [{name}](/docs/{slug}/) |")
    out += ["", "## Sources", "",
            "Each tool's manual lists the sources for its own commands. These are the official "
            "references for the tools that fill most of this book:", ""]
    for name, url, what in SOURCES:
        out.append(f"- [{name}]({url}): {what}.")
    return out

if __name__ == "__main__":
    main()
