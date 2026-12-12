#!/usr/bin/env python3
"""Render the light cover thumbnails the site shelves use.

The book editions are now light, so the listing covers are too. This fills the
house light cover template (00-books/house_style/cover/field_cover_light_template.svg)
once per manual, using the site's own self-hosted fonts, and rasterizes each with
headless Chrome into public/field-manuals/covers-light/<slug>.png.

Title and dek come from each page's frontmatter; the top line is the manual's
category. Run after adding or renaming a manual:

    python3 scripts/build_covers_light.py --all
"""
from __future__ import annotations
import argparse, os, re, shutil, subprocess, sys, tempfile
from html import escape
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DOCS = REPO / "src" / "content" / "docs" / "docs"
FONTS = REPO / "public" / "fonts"
OUT = REPO / "public" / "field-manuals" / "covers-light"
TEMPLATE = Path("/Users/laptop4/Desktop/SAUDI-ARABIA/00-books/house_style/cover/field_cover_light_template.svg")

CATEGORY_OF = {}
CATEGORIES = [
    ("Orchestration and Management", ["kubernetes", "kubernetes_security", "helm", "istio", "etcd"]),
    ("Runtime", ["docker", "podman", "longhorn", "velero", "containerd"]),
    ("Networking", ["networking", "ssh", "wireguard", "netbird", "coredns", "nginx", "haproxy", "traefik", "cilium"]),
    ("Provisioning", ["terraform", "ansible", "harbor", "zarf"]),
    ("Security and Compliance", ["falco", "kyverno", "trivy", "cosign", "cert_manager", "spire", "secrets", "tls_certificates", "mtls_x509", "keycloak", "ory", "oauth2_proxy", "linux_hardening", "cryptography"]),
    ("App Definition and Delivery", ["git", "gitlab", "pipelines", "argocd", "flux"]),
    ("Cloud Providers", ["aws", "gcp", "azure"]),
    ("Data and Storage", ["databases", "object_storage", "backup_recovery", "moving_data"]),
    ("Streaming and Messaging", ["kafka", "nats", "mqtt", "zenoh", "event_driven"]),
    ("Observability and Analysis", ["observability", "opentelemetry", "prometheus", "grafana", "platform_triage"]),
    ("General Platform Engineering", ["linux_systemd", "shell_coreutils", "tmux", "jq_yq", "regex", "platform_engineering", "open_source_repos", "pr_review", "testing", "software_teams", "llms_agents", "cncf_landscape"]),
]
for _title, _slugs in CATEGORIES:
    for _s in _slugs:
        CATEGORY_OF[_s] = _title


def find_chrome() -> str:
    if os.environ.get("CHROME_BIN"):
        return os.environ["CHROME_BIN"]
    for name in ("google-chrome", "google-chrome-stable", "chromium-browser", "chromium"):
        found = shutil.which(name)
        if found:
            return found
    return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def frontmatter(md: Path) -> dict:
    text = md.read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---", text, re.S)
    data = {}
    if m:
        for line in m.group(1).splitlines():
            km = re.match(r"^(\w+):\s*(.*)$", line)
            if km:
                data[km.group(1)] = km.group(2).strip().strip('"').strip("'")
    return data


def wrap_two(text: str, width: int) -> tuple[str, str]:
    if len(text) <= width:
        return text, ""
    cut = text.rfind(" ", 0, width + 1)
    cut = cut if cut > 0 else width
    return text[:cut].rstrip(), text[cut:].strip()


def cover_svg(title: str, series: str, dek: str, topline: str) -> str:
    svg = TEMPLATE.read_text(encoding="utf-8")
    size = max(30, min(72, int(540 / (0.58 * max(len(title), 1)))))
    series_size = 30
    d1, d2 = wrap_two(dek, 58)
    vals = {
        "TITLE": title, "TITLESIZE": str(size), "SERIESSIZE": str(series_size),
        "SERIES": series, "DEK": dek, "DEK1": d1, "DEK2": d2, "TOPLINE": topline,
        "BRAND": "PLATFORM FIELD MANUAL", "BRANDSUB": "PLATFORMFIELDMANUAL.COM",
        "AUTHOR": "Joshua Millett", "EDITION": "FIELD EDITION",
        "SITE": "platformfieldmanual.com",
    }
    for k, v in vals.items():
        svg = svg.replace("{" + k + "}", v if k.endswith("SIZE") else escape(v))
    return svg


WRAPPER = """<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:sans;src:url('file://{f}/ChakraPetch-Bold.ttf');font-weight:700}}
@font-face{{font-family:body;src:url('file://{f}/Saira-Variable.ttf');font-weight:400 700}}
@font-face{{font-family:code;src:url('file://{f}/IBMPlexMono-SemiBold.ttf');font-weight:700}}
@font-face{{font-family:code;src:url('file://{f}/IBMPlexMono-Regular.ttf');font-weight:400}}
html,body{{margin:0;padding:0;background:#f6f8fa}}
svg{{display:block;width:660px;height:900px}}
</style></head><body>{svg}</body></html>"""


def render(slug: str, title: str, series: str, dek: str, topline: str, chrome: str):
    svg = cover_svg(title, series, dek, topline)
    with tempfile.TemporaryDirectory() as td:
        html = Path(td) / "c.html"
        html.write_text(WRAPPER.format(f=FONTS, svg=svg), encoding="utf-8")
        out = OUT / f"{slug}.png"
        subprocess.run([
            chrome, "--headless", "--no-sandbox", "--hide-scrollbars",
            "--force-device-scale-factor=2", "--window-size=660,900",
            f"--screenshot={out}", f"file://{html}",
        ], check=True, capture_output=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs", nargs="*")
    ap.add_argument("--all", action="store_true")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    chrome = find_chrome()

    slugs = args.slugs
    if args.all:
        slugs = [p.stem for p in sorted(DOCS.glob("*.md")) if p.stem not in {"index", "complete"}]

    done = 0
    for slug in slugs:
        md = DOCS / f"{slug}.md"
        if not md.exists():
            print("no page for", slug); continue
        fm = frontmatter(md)
        title = re.sub(r"\s*Field Manual$", "", fm.get("title", slug))
        dek = fm.get("description", "")
        topline = CATEGORY_OF.get(slug, "Platform Engineering").upper()
        render(slug, title, "FIELD MANUAL", dek, topline, chrome)
        done += 1
        print("cover", slug)

    # The bound complete edition.
    render("complete-field-manual", "The Complete Field Manual", "EVERY MANUAL",
           "Every manual in one bound edition, in reading order, with one index.",
           "THE WHOLE LIBRARY", chrome)
    done += 1
    print(f"rendered {done} covers into {OUT}")


if __name__ == "__main__":
    main()
