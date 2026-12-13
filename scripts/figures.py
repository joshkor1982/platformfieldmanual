"""Turn the site's theme-aware figures into plain images for the PDF and EPUB builds.

On the site a figure is a raw HTML block that carries a light and a dark image;
CSS shows the one that matches the reader's theme:

    <figure class="pfm-fig">
      <img class="fig-l" src="/diagrams/kubernetes-light.svg" alt="..." width="1080" height="600" loading="lazy" />
      <img class="fig-d" src="/diagrams/kubernetes-dark.svg" alt="" aria-hidden="true" width="1080" height="600" loading="lazy" />
      <figcaption>Who talks to whom in a cluster.</figcaption>
    </figure>

Print and ebooks get one image, the light one, as a Markdown image (so pandoc
embeds the file in the EPUB) followed by the caption in italics.
"""
from __future__ import annotations

import html
import re
from pathlib import Path

FIGURE_RE = re.compile(r'<figure class="pfm-fig">(.*?)</figure>', re.DOTALL)
LIGHT_RE = re.compile(r'<img[^>]*class="fig-l"[^>]*>', re.DOTALL)
ATTR_RE = re.compile(r'(\w[\w-]*)="([^"]*)"')
CAPTION_RE = re.compile(r"<figcaption>(.*?)</figcaption>", re.DOTALL)


# Starlight's titled callouts (:::tip[Title]) are not pandoc syntax: pandoc prints them as
# text. For print, open a plain callout and make the title its first, bold line.
CALLOUT_TITLE_RE = re.compile(r"^:::([a-z]+)\[([^\]\n]+)\][ \t]*$", re.MULTILINE)


def for_print(body: str, repo_root: Path) -> str:
    body = CALLOUT_TITLE_RE.sub(lambda m: f":::{m.group(1)}\n**{m.group(2)}**\n", body)
    public = repo_root / "public"

    def swap(m: re.Match) -> str:
        inner = m.group(1)
        light = LIGHT_RE.search(inner)
        if not light:
            return ""
        attrs = dict(ATTR_RE.findall(light.group(0)))
        src = attrs.get("src", "")
        path = public / src.lstrip("/") if src.startswith("/") else Path(src)
        alt = html.unescape(attrs.get("alt", "")).replace("[", "(").replace("]", ")")
        cap = CAPTION_RE.search(inner)
        caption = html.unescape(re.sub(r"<[^>]+>", "", cap.group(1))).strip() if cap else ""
        out = f"\n![{alt}]({path.as_posix()})\n"
        if caption:
            out += f"\n*{caption}*\n"
        return out + "\n"

    return FIGURE_RE.sub(swap, body)
