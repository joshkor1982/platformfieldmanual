#!/usr/bin/env python3
"""Redraw the ">" in the >PFM_ logo images with the same stroke weight as the letters.

The logo PNGs were keyed out of the original artwork, where the chevron was a
hairline next to heavy letters. This script, for each logo image:
  1. finds the chevron (the ink left of the first clear column gap) and the
     letters' stem width (the thickest vertical run in the P's left stem);
  2. erases the old chevron;
  3. draws a new chevron as a polygon whose arms are one stem wide, centered on
     the letters' cap height, with the same gap to the P as before;
  4. widens the canvas on the left if the new chevron needs the room.

Usage: python3 scripts/brand/redraw_chevron.py [--preview DIR] FILE...
Writes each file in place (keep the originals in git).
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

SUPER = 4  # supersampling factor for clean anti-aliased edges


def letter_band(im: Image.Image, thresh: int = 128) -> tuple[int, int]:
    """Rows of the top ink band (the >PFM_ line), stopping at the first empty row,
    so a rule or wordmark under the letters is ignored."""
    a = im.getchannel("A").load()
    w, h = im.size
    filled = [any(a[x, y] > thresh for x in range(w)) for y in range(h)]
    y0 = filled.index(True)
    y1 = y0
    while y1 + 1 < h and filled[y1 + 1]:
        y1 += 1
    return y0, y1


def alpha_cols(im: Image.Image, thresh: int = 128, band: tuple[int, int] | None = None) -> list[bool]:
    a = im.getchannel("A")
    w, h = im.size
    px = a.load()
    y0, y1 = band or (0, h - 1)
    return [any(px[x, y] > thresh for y in range(y0, y1 + 1)) for x in range(w)]


def runs(flags: list[bool]) -> list[tuple[int, int]]:
    out, start = [], None
    for i, f in enumerate(flags + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            out.append((start, i - 1))
            start = None
    return out


def ink_color(im: Image.Image, x0: int, x1: int) -> tuple[int, int, int]:
    px = im.load()
    w, h = im.size
    best = None
    for x in range(x0, x1 + 1):
        for y in range(h):
            r, g, b, a = px[x, y]
            if a == 255:
                return (r, g, b)
            if best is None or a > best[3]:
                best = (r, g, b, a)
    return best[:3]


def ink_color_band(im: Image.Image, x0: int, x1: int, band: tuple[int, int]) -> tuple[int, int, int]:
    """The letters' ink color: the most common fully opaque color inside the letter band.
    (Edge pixels carry a lighter fringe from the original keying, so the first pixel lies.)"""
    from collections import Counter
    px = im.load()
    counts = Counter(px[x, y][:3] for y in range(band[0], band[1] + 1) for x in range(x0, x1 + 1)
                     if px[x, y][3] == 255)
    return counts.most_common(1)[0][0] if counts else ink_color(im, x0, x1)


def letter_rows(im: Image.Image, x0: int, x1: int) -> tuple[int, int]:
    """Top and bottom ink rows of the letters (the P), so the chevron centers on the caps."""
    a = im.getchannel("A").load()
    w, h = im.size
    rows = [y for y in range(h) if any(a[x, y] > 128 for x in range(x0, x1 + 1))]
    return rows[0], rows[-1]


def stem_width(im: Image.Image, x0: int, x1: int, y: int) -> int:
    a = im.getchannel("A").load()
    flags = [a[x, y] > 128 for x in range(x0, x1 + 1)]
    widths = [e - s + 1 for s, e in runs(flags)]
    return max(widths) if widths else 0


def redraw(path: Path) -> None:
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    band = letter_band(im)
    blocks = runs(alpha_cols(im, band=band))
    # chevron is the first block; the P is the second
    (c0, c1), (p0, p1) = blocks[0], blocks[1]
    gap = p0 - c1 - 1
    top, bot = letter_rows(im, p0, p1)
    bot = min(bot, band[1])
    # the lockup images have a rule and a wordmark under the letters: measure caps on the P only
    cap_h = bot - top
    stem = stem_width(im, p0, p1, top + int(cap_h * 0.85))   # below the bowl, only the stem
    color = ink_color_band(im, p0, p1, band)

    # new chevron geometry (final pixels), centered on the caps.
    # Centerline: tip B, arm ends A (up-left) and C (down-left). Each arm is a stroke t wide,
    # perpendicular to the arm; the tip is mitered; the arm ends are cut square to the arm.
    t = stem * 0.92                               # diagonals read heavier than verticals
    alpha = math.radians(40)                      # angle of each arm from horizontal
    total_h = cap_h * 0.80                        # visual height of the chevron
    sa, ca = math.sin(alpha), math.cos(alpha)
    H = (total_h - t * ca) / 2                    # centerline half-height
    R = H / math.tan(alpha)                       # centerline horizontal reach
    L = math.hypot(R, H)
    tip_off = (t / 2) / sa                        # outer tip sits this far right of B
    cy = top + cap_h / 2
    # place the outer tip gap px left of the P, as the old chevron was
    bx = (p0 - gap) - tip_off
    left_x = bx - R - (t / 2) * H / L
    pad = max(0, math.ceil(-left_x) + 2)
    new_w = w + pad
    out = Image.new("RGBA", (new_w, h), (0, 0, 0, 0))
    out.paste(im, (pad, 0))
    ImageDraw.Draw(out).rectangle([pad + c0, band[0], pad + c1, band[1]], fill=(0, 0, 0, 0))
    bx += pad

    S = SUPER
    # Rounded corners like the letters: draw the shape shrunk by r, then grow it back by r with
    # round joins and caps (a Minkowski sum with a disk), so every corner gets radius r.
    r = stem * 0.16
    ti = t - 2 * r
    ux, uy = R / L, H / L                         # unit vector from an arm end toward the tip
    nu = ((H / L) * ti / 2, (-R / L) * ti / 2)
    nl = ((H / L) * ti / 2, (R / L) * ti / 2)
    A = (bx - R + ux * r, cy - H + uy * r)        # arm ends pulled in by r
    C = (bx - R + ux * r, cy + H - uy * r)
    tip_i = (ti / 2) / sa
    poly = [
        (A[0] + nu[0], A[1] + nu[1]), (bx + tip_i, cy), (C[0] + nl[0], C[1] + nl[1]),
        (C[0] - nl[0], C[1] - nl[1]), (bx - tip_i, cy), (A[0] - nu[0], A[1] - nu[1]),
    ]
    layer = Image.new("RGBA", (new_w * S, h * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    fill = color + (255,)
    pts = [(x * S, y * S) for x, y in poly]
    d.polygon(pts, fill=fill)
    d.line(pts + [pts[0]], fill=fill, width=int(round(2 * r * S)), joint="curve")
    for x, y in pts:
        d.ellipse([x - r * S, y - r * S, x + r * S, y + r * S], fill=fill)
    out.alpha_composite(layer.resize((new_w, h), Image.LANCZOS))
    out.save(path)
    print(f"{path}: stem {stem}px, caps {cap_h}px, gap {gap}px, padded {pad}px, size {w}x{h} -> {new_w}x{h}")


def main() -> int:
    files = [Path(a) for a in sys.argv[1:] if not a.startswith("--")]
    for f in files:
        redraw(f)
    return 0


if __name__ == "__main__":
    sys.exit(main())
