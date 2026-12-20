#!/usr/bin/env python3
"""pfmfig: draw Platform Field Manual figures as light and dark SVGs.

Two kinds of figure share one visual language (the PFM palette, Saira labels,
IBM Plex Mono zone tags, one red accent, a short legend):

- Scene: an isometric site plan. Zones are flat slabs; machines and services
  are isometric shapes standing on them; dashed lines mark boundaries; arrows
  show what talks to what.
- Flow: a flat diagram of cards in lanes joined by arrows, for ideas that are
  not about places (a request path, a pipeline, a branch history).

A figure spec is a small Python file in scripts/diagrams/specs/ that defines
build(fig) for one figure, or FIGURES = {name: build} for several. Run
`python3 scripts/diagrams/render.py <slug>` to write
public/diagrams/<slug>[-<name>]-light.svg and -dark.svg.

Fonts: each SVG embeds a subset of Saira (SemiBold) and IBM Plex Mono
(SemiBold) holding only the characters it uses, so a figure renders the same
on the site, in the PDF and in the EPUB without loading anything.
"""
from __future__ import annotations

import base64
import io
import math
from dataclasses import dataclass, field
from html import escape
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
FONTS = REPO / "public" / "fonts"

# ---------------------------------------------------------------- palettes
PALETTES = {
    "light": {
        "panel": "#f8f6f2", "slab_top": "#ece7df", "slab_edge": "#d3cabe", "slab_line": "#ddd6cb",
        "zone": "#51606e", "label": "#16202b", "halo": "#f8f6f2", "note": "#51606e",
        "acc_top": "#f7dcd8", "acc_left": "#b8453f", "acc_right": "#c9655f", "acc_stroke": "#8f1f1c",
        "acc_detail": "#ffffff", "acc_line": "#b8453f",
        "neu_top": "#ffffff", "neu_left": "#8d9aa7", "neu_right": "#aab6c1", "neu_stroke": "#51606e",
        "neu_detail": "#ffffff",
        "ghost_fill": "#fcfbf9", "ghost_stroke": "#51606e",
        "card": "#ffffff", "card_stroke": "#d3cabe", "card_acc": "#fbecea",
        "arrow": "#35424f", "arrow_acc": "#b8453f", "bad": "#8f1f1c",
    },
    "dark": {
        "panel": "#182235", "slab_top": "#212d44", "slab_edge": "#0e1524", "slab_line": "#2a3750",
        "zone": "#a9a8a6", "label": "#d9d2c7", "halo": "#182235", "note": "#a9a8a6",
        "acc_top": "#f2b5ae", "acc_left": "#ec5a48", "acc_right": "#b8453f", "acc_stroke": "#f08a80",
        "acc_detail": "#182235", "acc_line": "#ec5a48",
        "neu_top": "#c8c0b3", "neu_left": "#42506a", "neu_right": "#5a6780", "neu_stroke": "#a9a8a6",
        "neu_detail": "#d9d2c7",
        "ghost_fill": "#141d2e", "ghost_stroke": "#a9a8a6",
        "card": "#1f2a40", "card_stroke": "#2a3750", "card_acc": "#3a2230",
        "arrow": "#c8c0b3", "arrow_acc": "#ec5a48", "bad": "#f08a80",
    },
}

LABEL_FONT = "PFM Sans"
MONO_FONT = "PFM Mono"
COS30 = math.cos(math.radians(30))


# ---------------------------------------------------------------- fonts
_font_cache: dict[str, object] = {}


def _base_font(kind: str):
    """Return a fontTools TTFont for the label (Saira 600) or mono face."""
    from fontTools.ttLib import TTFont
    if kind in _font_cache:
        return _font_cache[kind]
    if kind == "sans":
        from fontTools.varLib import instancer
        vf = TTFont(FONTS / "Saira-Variable.ttf")
        axes = {a.axisTag for a in vf["fvar"].axes}
        loc = {"wght": 600}
        if "wdth" in axes:
            loc["wdth"] = 100
        font = instancer.instantiateVariableFont(vf, loc)
    else:
        font = TTFont(FONTS / "IBMPlexMono-SemiBold.ttf")
    _font_cache[kind] = font
    return font


def _subset_b64(kind: str, text: str) -> str:
    from fontTools import subset
    import copy
    font = copy.deepcopy(_base_font(kind))
    opts = subset.Options()
    opts.layout_features = ["kern", "liga"]
    opts.name_IDs = []
    opts.notdef_outline = True
    sub = subset.Subsetter(options=opts)
    sub.populate(text=text + " ")
    sub.subset(font)
    buf = io.BytesIO()
    font.save(buf)
    return base64.b64encode(buf.getvalue()).decode()


def _text_width(kind: str, text: str, size: float) -> float:
    """Advance width of text in px at the given size, from the real font."""
    font = _base_font(kind)
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    upm = font["head"].unitsPerEm
    w = 0
    for ch in text:
        g = cmap.get(ord(ch))
        if g is None:
            w += upm * 0.55
        else:
            w += hmtx[g][0]
    return w * size / upm


# ---------------------------------------------------------------- geometry
def _seg_box(p, q, b, pad=0.0) -> bool:
    """True when segment p-q passes through box b (x0, y0, x1, y1) grown by pad."""
    x0, y0, x1, y1 = b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad
    dx, dy = q[0] - p[0], q[1] - p[1]
    t0, t1 = 0.0, 1.0
    for pp, qq in ((-dx, p[0] - x0), (dx, x1 - p[0]), (-dy, p[1] - y0), (dy, y1 - p[1])):
        if pp == 0:
            if qq < 0:
                return False
        else:
            t = qq / pp
            t0, t1 = (max(t0, t), t1) if pp < 0 else (t0, min(t1, t))
    return t0 < t1


def _seg_seg(a, b, c, d) -> bool:
    cr = lambda o, p, q: (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
    return cr(c, d, a) * cr(c, d, b) < 0 and cr(a, b, c) * cr(a, b, d) < 0


# ---------------------------------------------------------------- base figure
@dataclass
class _Item:
    depth: float
    svg: str


class Figure:
    """Shared canvas: collects SVG fragments per theme and writes the files."""

    def __init__(self, width: int, height: int, alt: str):
        self.width, self.height, self.alt = width, height, alt
        self._ops: list = []          # callables (theme, palette) -> list[_Item]
        self._legend: list = []       # (style, text)
        self._texts_sans: list[str] = []
        self._texts_mono: list[str] = []

    # text helpers record characters for font subsetting
    def _sans(self, s: str) -> str:
        self._texts_sans.append(s)
        return s

    def _mono(self, s: str) -> str:
        self._texts_mono.append(s)
        return s

    def legend(self, style: str, text: str):
        """Add a legend entry. style: 'accent', 'neutral', 'ghost', 'flow', 'boundary', 'bad'."""
        self._legend.append((style, self._sans(text)))
        return self

    def _legend_svg(self, P) -> str:
        if not self._legend:
            return ""
        x, y = 24, self.height - 22
        out = []
        for style, text in self._legend:
            if style in ("accent", "neutral", "ghost"):
                fill = {"accent": P["acc_left"], "neutral": P["neu_left"], "ghost": P["ghost_fill"]}[style]
                stroke = {"accent": P["acc_stroke"], "neutral": P["neu_stroke"], "ghost": P["ghost_stroke"]}[style]
                dash = ' stroke-dasharray="3 2"' if style == "ghost" else ""
                out.append(f'<rect x="{x}" y="{y-11}" width="14" height="14" rx="3" fill="{fill}" stroke="{stroke}" stroke-width="1.4"{dash}/>')
            elif style == "flow":
                out.append(f'<path d="M{x} {y-4}h14" stroke="{P["arrow"]}" stroke-width="2.2" fill="none"/>'
                           f'<path d="M{x+16} {y-4}l-6 -4v8z" fill="{P["arrow"]}"/>')
            elif style == "flow_acc":
                out.append(f'<path d="M{x} {y-4}h14" stroke="{P["arrow_acc"]}" stroke-width="2.6" fill="none"/>'
                           f'<path d="M{x+16} {y-4}l-6 -4v8z" fill="{P["arrow_acc"]}"/>')
            elif style == "boundary":
                out.append(f'<path d="M{x} {y-4}h16" stroke="{P["acc_line"]}" stroke-width="2.2" stroke-dasharray="3 5" stroke-linecap="round" fill="none"/>')
            elif style == "bad":
                out.append(f'<path d="M{x+2} {y-10}l11 12M{x+13} {y-10}l-11 12" stroke="{P["bad"]}" stroke-width="2.4" stroke-linecap="round"/>')
            tx = x + 24
            out.append(f'<text x="{tx}" y="{y+1}" class="lg">{escape(text)}</text>')
            x = tx + _text_width("sans", text, 14) + 26
        return "".join(out)

    def render(self, theme: str) -> str:
        P = PALETTES[theme]
        items: list[_Item] = []
        for op in self._ops:
            items.extend(op(P))
        items.sort(key=lambda i: i.depth)
        body = "".join(i.svg for i in items)
        sans = _subset_b64("sans", "".join(self._texts_sans) + "0123456789")
        mono = _subset_b64("mono", "".join(self._texts_mono) + "0123456789")
        style = (
            f'@font-face{{font-family:"{LABEL_FONT}";src:url(data:font/ttf;base64,{sans}) format("truetype");font-weight:600}}'
            f'@font-face{{font-family:"{MONO_FONT}";src:url(data:font/ttf;base64,{mono}) format("truetype");font-weight:600}}'
            f'text{{font-family:"{LABEL_FONT}",Saira,"Helvetica Neue",Arial,sans-serif;font-weight:600}}'
            f'.zl{{font-family:"{MONO_FONT}","IBM Plex Mono",ui-monospace,Menlo,monospace;font-size:13px;letter-spacing:.14em;fill:{P["zone"]}}}'
            f'.ml{{font-size:16px;fill:{P["label"]};paint-order:stroke fill;stroke:{P["halo"]};stroke-width:5px;stroke-linejoin:round}}'
            f'.sl{{font-family:"{MONO_FONT}","IBM Plex Mono",ui-monospace,Menlo,monospace;font-size:11.5px;fill:{P["note"]};paint-order:stroke fill;stroke:{P["halo"]};stroke-width:4px;stroke-linejoin:round}}'
            f'.al{{font-family:"{MONO_FONT}","IBM Plex Mono",ui-monospace,Menlo,monospace;font-size:11.5px;fill:{P["note"]};paint-order:stroke fill;stroke:{P["halo"]};stroke-width:4px;stroke-linejoin:round}}'
            f'.lg{{font-size:14px;fill:{P["label"]}}}'
            f'.ct{{font-size:15px;fill:{P["label"]}}}'
            f'.cs{{font-family:"{MONO_FONT}","IBM Plex Mono",ui-monospace,Menlo,monospace;font-size:11.5px;fill:{P["note"]}}}'
        )
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.width} {self.height}" '
            f'width="{self.width}" height="{self.height}" role="img" aria-label="{escape(self.alt, quote=True)}">'
            f'<title>{escape(self.alt)}</title><style>{style}</style>'
            f'<rect width="{self.width}" height="{self.height}" rx="12" fill="{P["panel"]}"/>'
            f'{body}{self._legend_svg(P)}</svg>'
        )


# ---------------------------------------------------------------- isometric scene
@dataclass
class Node:
    x: float
    y: float
    w: float
    d: float
    h: float
    kind: str
    label: str
    style: str
    sub: str = ""
    z: float = 0.0


class Scene(Figure):
    """Isometric site plan. Ground units: 1 unit is one small machine footprint."""

    def __init__(self, width: int = 760, height: int | None = None, alt: str = "", origin=None,
                 scale: float | None = None, max_scale: float = 48):
        """origin and scale None (the default) means fit: the scene is scaled and centered to fill the
        canvas width, leaving room for zone tags on the left and labels under shapes. height None (the
        default) sizes the canvas to the drawing, so there is no empty band above the legend."""
        super().__init__(width, height or 0, alt)
        self.auto_h = height is None
        self.fit = origin is None or scale is None
        self.max_scale = max_scale
        self.s = scale or 46
        self.ox, self.oy = origin or (width / 2, 60)
        self.nodes: dict[str, Node] = {}
        self._pts: list[tuple[float, float, float]] = []   # ground and top points, for fitting
        self._has_left_tags = False
        self._tag_texts: list[str] = []
        self._right_tags: list[str] = []
        self._links: list[tuple] = []

    def _fit(self):
        if not self.fit or not self._pts:
            return
        X = [(x - y) * COS30 for x, y, z in self._pts]
        Y = [(x + y) * 0.5 - z for x, y, z in self._pts]
        tags = [t for t in self._tag_texts] or [""]
        left_pad = (max(_text_width("mono", t, 13) * 1.14 for t in tags) + 36) if self._has_left_tags else 30
        right_pad = (max(_text_width("mono", t, 13) * 1.14 for t in self._right_tags) + 34) if self._right_tags else 30
        top_pad = 30
        bottom_pad = 58 + (40 if self._legend else 0)      # labels under the lowest shapes, then the legend
        span_x, span_y = (max(X) - min(X)) or 1, (max(Y) - min(Y)) or 1
        s = (self.width - left_pad - right_pad) / span_x
        if not self.auto_h:
            s = min(s, (self.height - top_pad - bottom_pad) / span_y)
        s = min(s, self.max_scale)
        if self.auto_h:
            self.height = int(round(top_pad + span_y * s + bottom_pad))
        used_w = span_x * s
        free = self.width - left_pad - right_pad - used_w
        self.s = s
        self.ox = left_pad + free / 2 - min(X) * s
        self.oy = top_pad - min(Y) * s

    def render(self, theme: str) -> str:
        self._fit()
        return super().render(theme)

    def _shape_bbox(self, n: Node):
        pts = [self.p(n.x + a, n.y + b, n.z + c) for a in (0, n.w) for b in (0, n.d) for c in (0, n.h)]
        xs, ys = [q[0] for q in pts], [q[1] for q in pts]
        if n.kind == "db":
            ys.append(min(ys) - n.w * COS30 * self.s * 0.5)
        return min(xs), min(ys), max(xs), max(ys)

    def _label_bbox(self, n: Node):
        if not n.label:
            return None
        lx, ly = self.p(n.x + n.w / 2, n.y + n.d / 2, n.z)
        ly += (n.d * 0.5 + n.w * 0.5) * 0.5 * self.s * 0.5 + 22
        lines = n.label.split("\n")
        wmax = max(_text_width("sans", l, 16) for l in lines)
        if n.sub:
            wmax = max(wmax, _text_width("mono", n.sub, 11.5))
        h = len(lines) * 18 + (14 if n.sub else 0)
        return lx - wmax / 2, ly - 14, lx + wmax / 2, ly - 14 + h

    def check(self) -> list[str]:
        """Warn about labels that collide with shapes or other labels, and shapes outside the frame."""
        self._fit()
        warn = []
        boxes = {k: self._shape_bbox(n) for k, n in self.nodes.items()}
        labels = {k: self._label_bbox(n) for k, n in self.nodes.items()}
        hit = lambda a, b: a and b and a[0] < b[2] - 2 and b[0] < a[2] - 2 and a[1] < b[3] - 2 and b[1] < a[3] - 2
        for k, lb in labels.items():
            for j, sb in boxes.items():
                if j != k and hit(lb, sb):
                    warn.append(f"label of '{k}' overlaps shape '{j}'")
            for j, ob in labels.items():
                if j < k and hit(lb, ob):
                    warn.append(f"labels of '{j}' and '{k}' overlap")
            if lb and (lb[0] < 8 or lb[2] > self.width - 8 or lb[3] > self.height - 40):
                warn.append(f"label of '{k}' runs off the frame or into the legend")
        for k, sb in boxes.items():
            if sb[0] < 8 or sb[2] > self.width - 8 or sb[1] < 8:
                warn.append(f"shape '{k}' runs off the frame")
        segs = self.link_segments()
        for name, a, b, Q, lab in segs:
            for (p1, p2) in zip(Q[:-1], Q[1:]):
                for k, lb in labels.items():
                    if lb and k not in (a, b) and _seg_box(p1, p2, lb, 2):
                        warn.append(f"arrow {name} crosses the label of '{k}'")
                for k, sb in boxes.items():
                    if k not in (a, b) and _seg_box(p1, p2, sb, -4):
                        warn.append(f"arrow {name} runs through shape '{k}'")
        for i in range(len(segs)):
            for j in range(i + 1, len(segs)):
                A, B = segs[i], segs[j]
                if {A[1], A[2]} & {B[1], B[2]}:
                    continue
                if any(_seg_seg(p, q, r, t) for p, q in zip(A[3][:-1], A[3][1:]) for r, t in zip(B[3][:-1], B[3][1:])):
                    warn.append(f"arrows {A[0]} and {B[0]} cross")
        return list(dict.fromkeys(warn))

    # projection
    def p(self, x: float, y: float, z: float = 0.0) -> tuple[float, float]:
        s = self.s
        return (self.ox + (x - y) * COS30 * s, self.oy + (x + y) * 0.5 * s - z * s)

    def _poly(self, pts, fill, stroke=None, sw=1.6, dash=None, extra=""):
        d = " ".join(f"{a:.1f},{b:.1f}" for a, b in pts)
        st = f' stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"' if stroke else ""
        da = f' stroke-dasharray="{dash}"' if dash else ""
        return f'<polygon points="{d}" fill="{fill}"{st}{da}{extra}/>'

    # zones
    def zone(self, x: float, y: float, w: float, d: float, label: str = "", t: float = 0.22, label_at: str = "left"):
        """A flat slab from (x, y) spanning w along x and d along y, with a mono caps tag."""
        lab = self._mono(label.upper()) if label else ""
        self._pts += [(x, y, 0), (x + w, y, 0), (x + w, y + d, -t), (x, y + d, -t)]
        if lab and label_at == "left":
            self._has_left_tags = True
            self._tag_texts.append(lab)
        elif lab:
            self._right_tags.append(lab)

        def op(P):
            top = [self.p(x, y), self.p(x + w, y), self.p(x + w, y + d), self.p(x, y + d)]
            front = [self.p(x, y + d), self.p(x + w, y + d), self.p(x + w, y + d, -t), self.p(x, y + d, -t)]
            right = [self.p(x + w, y), self.p(x + w, y + d), self.p(x + w, y + d, -t), self.p(x + w, y, -t)]
            svg = (self._poly(front, P["slab_edge"]) + self._poly(right, P["slab_edge"])
                   + self._poly(top, P["slab_top"], P["slab_line"], 1.2))
            if lab:
                if label_at == "left":
                    tx, ty = self.p(x, y + d)
                    svg += f'<text class="zl" x="{tx - 12:.1f}" y="{ty + 2:.1f}" text-anchor="end">{escape(lab)}</text>'
                else:
                    tx, ty = self.p(x + w, y)
                    svg += f'<text class="zl" x="{tx + 14:.1f}" y="{ty + 4:.1f}">{escape(lab)}</text>'
            return [_Item(-1000 + (x + y) * 0.001, svg)]
        self._ops.append(op)
        return self

    def boundary(self, a: tuple[float, float], b: tuple[float, float], label: str = ""):
        """Dashed line on the ground between two ground points (a trust or network boundary)."""
        lab = self._mono(label.upper()) if label else ""

        def op(P):
            (x1, y1), (x2, y2) = self.p(*a, 0.02), self.p(*b, 0.02)
            svg = (f'<path d="M{x1:.1f} {y1:.1f}L{x2:.1f} {y2:.1f}" stroke="{P["acc_line"]}" stroke-width="2.2" '
                   f'stroke-dasharray="3 7" stroke-linecap="round" fill="none"/>')
            if lab:
                svg += f'<text class="zl" x="{x2 + 10:.1f}" y="{y2 + 4:.1f}">{escape(lab)}</text>'
            return [_Item(-500, svg)]
        self._ops.append(op)
        return self

    # shapes
    SIZES = {
        "server": (1.0, 1.0, 1.5), "node": (1.0, 1.0, 0.9), "small": (0.7, 0.7, 0.6),
        "switch": (1.6, 0.8, 0.35), "db": (1.0, 1.0, 1.0), "device": (0.35, 0.7, 1.0),
        "stack": (1.2, 1.2, 0.5), "pod": (0.55, 0.55, 0.5), "ups": (1.0, 0.8, 0.8),
        "disk": (0.9, 0.9, 0.35), "cloud": (1.6, 1.0, 0.8), "person": (0.5, 0.5, 1.1),
    }

    def add(self, key: str, x: float, y: float, kind: str = "node", label: str = "", style: str = "accent",
            sub: str = "", size: tuple[float, float, float] | None = None, z: float = 0.0):
        """Place a shape. kind: server, node, small, switch, db, device, stack, pod, ups, disk, cloud, person.
        style: accent (the subject), neutral (supporting), ghost (planned or optional)."""
        w, d, h = size or self.SIZES[kind]
        n = Node(x, y, w, d, h, kind, self._sans(label), style, self._mono(sub), z)
        self.nodes[key] = n
        self._pts += [(x, y, z + h), (x + w, y, z + h), (x + w, y + d, z), (x, y + d, z)]
        extra = {"db": 0.32 * w, "person": 0.35, "cloud": 0.45}.get(kind, 0.0)
        if extra:
            self._pts.append((x + w / 2, y + d / 2, z + h + extra))
        self._ops.append(lambda P, n=n: [_Item(n.x + n.y + n.w + n.d, self._shape_svg(n, P))])
        return self

    def _colors(self, n: Node, P):
        if n.style == "neutral":
            return P["neu_top"], P["neu_left"], P["neu_right"], P["neu_stroke"], P["neu_detail"], None
        if n.style == "ghost":
            return P["ghost_fill"], P["ghost_fill"], P["ghost_fill"], P["ghost_stroke"], P["ghost_stroke"], "5 4"
        return P["acc_top"], P["acc_left"], P["acc_right"], P["acc_stroke"], P["acc_detail"], None

    def _box(self, x, y, z, w, d, h, top, left, right, stroke, dash):
        p = self.p
        lf = [p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)]
        rf = [p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)]
        tf = [p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)]
        return (self._poly(lf, left, stroke, 1.6, dash) + self._poly(rf, right, stroke, 1.6, dash)
                + self._poly(tf, top, stroke, 1.6, dash))

    def _line(self, a, b, color, sw=2.0, op=0.8):
        return (f'<path d="M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}" stroke="{color}" stroke-width="{sw}" '
                f'stroke-linecap="round" opacity="{op}"/>')

    def _shape_svg(self, n: Node, P) -> str:
        top, left, right, stroke, det, dash = self._colors(n, P)
        x, y, z, w, d, h, p = n.x, n.y, n.z, n.w, n.d, n.h, self.p
        out = ""
        if n.kind == "db":
            # cylinder: ellipse top over a body, drawn in screen space around the footprint center
            cx, cy = p(x + w / 2, y + d / 2, z)
            rx = w * COS30 * self.s * 0.98
            ry = rx * 0.5
            hh = h * self.s
            body = (f'M{cx - rx:.1f} {cy - hh:.1f}V{cy:.1f}A{rx:.1f} {ry:.1f} 0 0 0 {cx + rx:.1f} {cy:.1f}'
                    f'V{cy - hh:.1f}Z')
            da = f' stroke-dasharray="{dash}"' if dash else ""
            out += f'<path d="{body}" fill="{left}" stroke="{stroke}" stroke-width="1.6"{da}/>'
            for k in (0.38, 0.7):
                yy = cy - hh * (1 - k)
                out += (f'<path d="M{cx - rx:.1f} {yy:.1f}A{rx:.1f} {ry:.1f} 0 0 0 {cx + rx:.1f} {yy:.1f}" '
                        f'stroke="{det}" stroke-width="1.6" fill="none" opacity=".55"/>')
            out += (f'<ellipse cx="{cx:.1f}" cy="{cy - hh:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{top}" '
                    f'stroke="{stroke}" stroke-width="1.6"{da}/>')
        elif n.kind == "stack":
            # a small group of cubes on a base: a cluster or a set of workloads
            out += self._box(x, y, z, w, d, h * 0.45, top, left, right, stroke, dash)
            cw = w * 0.36
            for dx, dy in ((0.1, 0.1), (0.54, 0.1), (0.1, 0.54), (0.54, 0.54)):
                out += self._box(x + w * dx, y + d * dy, z + h * 0.45, cw, cw, h * 0.55, top, left, right, stroke, dash)
        elif n.kind == "cloud":
            # a provider region: a low slab with three rounded humps on top
            out += self._box(x, y, z, w, d, h * 0.35, top, left, right, stroke, dash)
            cx, cy = p(x + w / 2, y + d / 2, z + h * 0.35)
            r = self.s * 0.42
            da = f' stroke-dasharray="{dash}"' if dash else ""
            out += (f'<path d="M{cx - 1.9*r:.1f} {cy:.1f}a{r*0.9:.1f} {r*0.9:.1f} 0 0 1 {r*1.3:.1f} {-r*0.95:.1f}'
                    f'a{r*1.1:.1f} {r*1.1:.1f} 0 0 1 {r*1.9:.1f} {-r*0.1:.1f}a{r*0.85:.1f} {r*0.85:.1f} 0 0 1 {r*0.6:.1f} {r*1.05:.1f}z" '
                    f'fill="{top}" stroke="{stroke}" stroke-width="1.6"{da}/>')
        elif n.kind == "person":
            cx, cy = p(x + w / 2, y + d / 2, z)
            r = self.s * 0.2
            da = f' stroke-dasharray="{dash}"' if dash else ""
            out += (f'<path d="M{cx - r*1.5:.1f} {cy:.1f}q0 {-r*3:.1f} {r*1.5:.1f} {-r*3:.1f}q{r*1.5:.1f} 0 {r*1.5:.1f} {r*3:.1f}z" '
                    f'fill="{left}" stroke="{stroke}" stroke-width="1.6"{da}/>'
                    f'<circle cx="{cx:.1f}" cy="{cy - r*4:.1f}" r="{r:.1f}" fill="{top}" stroke="{stroke}" stroke-width="1.6"{da}/>')
        else:
            out += self._box(x, y, z, w, d, h, top, left, right, stroke, dash)
            if n.kind == "server":
                for k in range(3):
                    zz = z + h * (0.72 - 0.2 * k)
                    out += self._line(p(x + w * 0.15, y + d, zz), p(x + w * 0.85, y + d, zz), det, 2.2)
                lx, ly = p(x + w * 0.2, y + d, z + h * 0.86)
                out += f'<circle cx="{lx:.1f}" cy="{ly:.1f}" r="2.6" fill="{det}"/>'
            elif n.kind in ("node", "small", "ups", "pod"):
                lx, ly = p(x + w * 0.18, y + d, z + h * 0.62)
                out += f'<circle cx="{lx:.1f}" cy="{ly:.1f}" r="2.4" fill="{det}"/>'
                out += self._line(p(x + w * 0.32, y + d, z + h * 0.55), p(x + w * 0.45, y + d, z + h * 0.55), det, 2.0)
                out += self._line(p(x + w * 0.55, y + d, z + h * 0.45), p(x + w * 0.85, y + d, z + h * 0.62), det, 2.0)
            elif n.kind == "switch":
                for k in range(6):
                    xx = x + w * (0.12 + 0.13 * k)
                    a, b = p(xx, y + d, z + h * 0.5), p(xx + w * 0.07, y + d, z + h * 0.5)
                    out += self._line(a, b, det, 3.0, 0.85)
            elif n.kind == "disk":
                lx, ly = p(x + w * 0.8, y + d, z + h * 0.5)
                out += f'<circle cx="{lx:.1f}" cy="{ly:.1f}" r="2.2" fill="{det}"/>'
            elif n.kind == "device":
                a = p(x + 0.02, y + d * 0.15, z + h * 0.85)
                b = p(x + 0.02, y + d * 0.85, z + h * 0.15)
                out += self._line(p(x, y + d * 0.2, z + h * 0.85), p(x, y + d * 0.8, z + h * 0.85), det, 1.4, 0.6)
        # label under the shape
        if n.label:
            lx, ly = p(x + w / 2, y + d / 2, z)
            ly += (d * 0.5 + w * 0.5) * 0.5 * self.s * 0.5 + 22
            lines = n.label.split("\n")
            for i, line in enumerate(lines):
                out += f'<text class="ml" x="{lx:.1f}" y="{ly + i * 18:.1f}" text-anchor="middle">{escape(line)}</text>'
            if n.sub:
                out += (f'<text class="sl" x="{lx:.1f}" y="{ly + len(lines) * 18 - 2:.1f}" text-anchor="middle">'
                        f'{escape(n.sub)}</text>')
        return out

    def link(self, a: str, b: str, label: str = "", style: str = "flow", both: bool = False, lift: float = 0.0,
             route: str = "auto", shift: float = 0.0):
        """Arrow on the ground from node a to node b, drawn along the two grid axes.

        style: flow, flow_acc, dashed, bad. route: auto (straight when the shapes share a row or column,
        else one corner, x leg first), xy (x leg, then y leg), yx (y leg, then x leg). The arrow leaves
        and enters through a shape's face, never its middle. shift (ground units) slides the last leg
        sideways so several arrows can enter one face side by side."""
        lab = self._mono(label) if label else ""
        self._links.append((a, b, lab, lift, route, shift))

        def op(P):
            pts = self._route(a, b, route, shift)
            Q = [self.p(x, y, lift + 0.03) for x, y in pts]
            color = {"flow": P["arrow"], "flow_acc": P["arrow_acc"], "dashed": P["arrow"], "bad": P["bad"]}[style]
            sw = 2.6 if style == "flow_acc" else 2.2
            dash = ' stroke-dasharray="6 5"' if style in ("dashed", "bad") else ""
            (ex, ey), (tx, ty) = Q[-2], Q[-1]
            ang = math.atan2(ty - ey, tx - ex)
            back = (tx - 11 * math.cos(ang), ty - 11 * math.sin(ang))
            d = "M" + "L".join(f"{u:.1f} {v:.1f}" for u, v in Q[:-1]) + f"L{back[0]:.1f} {back[1]:.1f}"
            svg = (f'<path d="{d}" stroke="{color}" stroke-width="{sw}" fill="none" stroke-linecap="round" '
                   f'stroke-linejoin="round"{dash}/>' + self._head((tx, ty), ang, color))
            if both:
                (sx, sy), (nx, ny) = Q[0], Q[1]
                svg += self._head((sx, sy), math.atan2(sy - ny, sx - nx), color)
            if lab:
                lx, ly, anchor = self._label_at(Q, lab)
                svg += f'<text class="al" x="{lx:.1f}" y="{ly:.1f}" text-anchor="{anchor}">{escape(lab)}</text>'
            return [_Item(10_000, svg)]   # arrows sit on top so heads are never hidden
        self._ops.append(op)
        return self

    def _route(self, a: str, b: str, route: str = "auto", shift: float = 0.0):
        """Ground points of an axis-aligned path from the face of a to the face of b."""
        na, nb = self.nodes[a], self.nodes[b]
        ax, ay = na.x + na.w / 2, na.y + na.d / 2
        bx, by = nb.x + nb.w / 2, nb.y + nb.d / 2
        gap_a, gap_b = 0.18, 0.28
        sgn = lambda v: 1.0 if v >= 0 else -1.0
        dx, dy = bx - ax, by - ay
        # shapes that share a row or column overlap on the minor axis: one straight leg through the overlap
        ov_y = (max(na.y, nb.y), min(na.y + na.d, nb.y + nb.d))
        ov_x = (max(na.x, nb.x), min(na.x + na.w, nb.x + nb.w))
        if route == "auto" and ov_y[1] - ov_y[0] > 0.2 and abs(dx) >= abs(dy):
            y = (ov_y[0] + ov_y[1]) / 2 + shift
            return [(ax + sgn(dx) * (na.w / 2 + gap_a), y), (bx - sgn(dx) * (nb.w / 2 + gap_b), y)]
        if route == "auto" and ov_x[1] - ov_x[0] > 0.2:
            x = (ov_x[0] + ov_x[1]) / 2 + shift
            return [(x, ay + sgn(dy) * (na.d / 2 + gap_a)), (x, by - sgn(dy) * (nb.d / 2 + gap_b))]
        if route == "yx":
            y = by + shift
            return [(ax, ay + sgn(y - ay) * (na.d / 2 + gap_a)), (ax, y), (bx - sgn(dx) * (nb.w / 2 + gap_b), y)]
        x = bx + shift
        return [(ax + sgn(x - ax) * (na.w / 2 + gap_a), ay), (x, ay), (x, by - sgn(dy) * (nb.d / 2 + gap_b))]

    def _label_at(self, Q, lab):
        """Place an arrow label beside the longest screen segment, clear of the line."""
        segs = list(zip(Q[:-1], Q[1:]))
        (x1, y1), (x2, y2) = max(segs, key=lambda sg: math.dist(*sg))
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        if abs(y2 - y1) < 1:
            return mx, my - 8, "middle"
        # on a grid diagonal, sit the text beside the line, on the side away from the slope
        up = (y2 - y1) * (x2 - x1) < 0     # line rises to the right
        return (mx + 8, my + 4, "start") if up else (mx + 8, my - 6, "start")

    def link_segments(self):
        """Screen segments of every link, for checks."""
        out = []
        for a, b, lab, lift, route, shift in self._links:
            Q = [self.p(x, y, lift + 0.03) for x, y in self._route(a, b, route, shift)]
            out.append((f"{a}->{b}", a, b, Q, lab))
        return out

    @staticmethod
    def _head(tip, ang, color):
        a1 = (tip[0] - 12 * math.cos(ang - 0.42), tip[1] - 12 * math.sin(ang - 0.42))
        a2 = (tip[0] - 12 * math.cos(ang + 0.42), tip[1] - 12 * math.sin(ang + 0.42))
        return (f'<path d="M{tip[0]:.1f} {tip[1]:.1f}L{a1[0]:.1f} {a1[1]:.1f}L{a2[0]:.1f} {a2[1]:.1f}Z" '
                f'fill="{color}"/>')

    def note(self, x: float, y: float, text: str, z: float = 0.0, anchor: str = "middle"):
        """A small mono note at a ground point (a port, a protocol, a count)."""
        t = self._mono(text)

        def op(P):
            tx, ty = self.p(x, y, z)
            return [_Item(999, f'<text class="sl" x="{tx:.1f}" y="{ty:.1f}" text-anchor="{anchor}">{escape(t)}</text>')]
        self._ops.append(op)
        return self


# ---------------------------------------------------------------- flat flow
class Flow(Figure):
    """Cards in lanes joined by arrows. Grid units: col and row; one cell is cell_w x cell_h px."""

    def __init__(self, width: int = 760, height: int | None = None, alt: str = "", cell_w: int = 150,
                 cell_h: int = 92, left: int | None = None, top: int = 30):
        """height None sizes the canvas to the lowest card plus the legend.
        left None places the first column just right of the widest lane label."""
        super().__init__(width, height or 0, alt)
        self.auto_h = height is None
        self._auto_left = left is None
        self._lane_labels: list[str] = []
        self._notes: list[tuple] = []
        self.cw, self.ch, self.left, self.top = cell_w, cell_h, (left or 40), top
        self.cards: dict[str, tuple] = {}
        self._card_specs: list[tuple] = []
        self._arrows: list[tuple] = []

    def _xy(self, col: float, row: float):
        return self.left + col * self.cw, self.top + row * self.ch

    def lane(self, row: float, label: str, rows: float = 1.0):
        """A horizontal band with a mono caps tag at the left."""
        lab = self._mono(label.upper())
        self._lane_labels.append(lab)
        if self._auto_left:
            self.left = max(self.left, int(_text_width("mono", lab, 13) * 1.16) + 52)

        def op(P):
            y = self.top + row * self.ch - 10
            hgt = rows * self.ch - 4
            return [_Item(-1000, f'<rect x="16" y="{y:.1f}" width="{self.width - 32}" height="{hgt:.1f}" rx="10" '
                                 f'fill="{P["slab_top"]}" stroke="{P["slab_line"]}" stroke-width="1.2"/>'
                                 f'<text class="zl" x="30" y="{y + 24:.1f}">{escape(lab)}</text>')]
        self._ops.append(op)
        return self

    def card(self, key: str, col: float, row: float, title: str, sub: str = "", style: str = "neutral",
             w: float = 0.84, h: float = 0.62):
        """A card. style: accent (the subject), neutral, ghost (optional or planned), bad (a failure)."""
        t = self._sans(title)
        s = self._mono(sub) if sub else ""
        x, y = self._xy(col, row)
        need = max([_text_width("sans", l, 15) for l in t.split("\n")] + [_text_width("mono", s, 11.5) if s else 0]) + 28
        W, H = max(self.cw * w, need), self.ch * h
        x = x + self.cw * w / 2 - W / 2          # cards in one column share a center line
        self.cards[key] = (x, y, W, H)
        self._card_specs.append((key, x, y, W, H))

        def op(P):
            fill = {"accent": P["card_acc"], "neutral": P["card"], "ghost": P["ghost_fill"], "bad": P["card_acc"]}[style]
            stroke = {"accent": P["acc_left"], "neutral": P["card_stroke"], "ghost": P["ghost_stroke"], "bad": P["bad"]}[style]
            dash = ' stroke-dasharray="5 4"' if style == "ghost" else ""
            sw = 1.6                      # one border weight for every card
            bar = ""
            lines = t.split("\n")
            ty = y + H / 2 - (len(lines) - 1) * 9 + (5 if not s else -3)
            txt = "".join(f'<text class="ct" x="{x + W / 2:.1f}" y="{ty + i * 18:.1f}" text-anchor="middle">{escape(l)}</text>'
                          for i, l in enumerate(lines))
            if s:
                txt += f'<text class="cs" x="{x + W / 2:.1f}" y="{ty + len(lines) * 18 - 1:.1f}" text-anchor="middle">{escape(s)}</text>'
            return [_Item(10, f'<rect x="{x:.1f}" y="{y:.1f}" width="{W:.1f}" height="{H:.1f}" rx="8" fill="{fill}" '
                              f'stroke="{stroke}" stroke-width="{sw}"{dash}/>{bar}{txt}')]
        self._ops.append(op)
        return self

    def arrow(self, a: str, b: str, label: str = "", style: str = "flow", route: str = "auto"):
        """Arrow from card a to card b. route: auto (straight or elbow), h (horizontal first), v (vertical first)."""
        lab = self._mono(label) if label else ""
        self._arrows.append((a, b, route, lab))

        def op(P):
            pts = self._path(a, b, route)
            color = {"flow": P["arrow"], "flow_acc": P["arrow_acc"], "dashed": P["arrow"], "bad": P["bad"]}[style]
            sw = 2.6 if style == "flow_acc" else 2.0
            dash = ' stroke-dasharray="6 5"' if style in ("dashed", "bad") else ""
            (px, py), (qx, qy) = pts[-2], pts[-1]
            ang = math.atan2(qy - py, qx - px)
            end = (qx - 11 * math.cos(ang), qy - 11 * math.sin(ang))
            d = "M" + " L".join(f"{u:.1f} {v:.1f}" for u, v in pts[:-1] + [end])
            svg = (f'<path d="{d}" stroke="{color}" stroke-width="{sw}" fill="none" stroke-linejoin="round"'
                   f' stroke-linecap="round"{dash}/>' + Scene._head((qx, qy), ang, color))
            items = [_Item(5, svg)]
            if lab:
                # label the longest segment, so a short jog never hides the label under a card
                segs = list(zip(pts[:-1], pts[1:]))
                (u1, v1), (u2, v2) = max(segs, key=lambda sg: abs(sg[1][0] - sg[0][0]) + abs(sg[1][1] - sg[0][1]))
                mx, my = (u1 + u2) / 2, (v1 + v2) / 2
                if abs(v1 - v2) < 1:
                    items.append(_Item(20, f'<text class="al" x="{mx:.1f}" y="{my - 8:.1f}" text-anchor="middle">{escape(lab)}</text>'))
                else:
                    items.append(_Item(20, f'<text class="al" x="{mx + 8:.1f}" y="{my + 4:.1f}">{escape(lab)}</text>'))
            return items
        self._ops.append(op)
        return self

    def _path(self, a: str, b: str, route: str = "auto"):
        """Points of a straight or one-corner path from the edge of card a to the edge of card b."""
        ax, ay, aw, ah = self.cards[a]
        bx, by, bw, bh = self.cards[b]
        acx, acy, bcx, bcy = ax + aw / 2, ay + ah / 2, bx + bw / 2, by + bh / 2
        if abs(acy - bcy) < 4:                      # same row
            sx, ex = (ax + aw, bx) if bcx > acx else (ax, bx + bw)
            return [(sx, acy), (ex, bcy)]
        if abs(acx - bcx) < 4:                      # same column
            sy, ey = (ay + ah, by) if bcy > acy else (ay, by + bh)
            return [(acx, sy), (bcx, ey)]
        if route == "v":
            sy = ay + ah if bcy > acy else ay
            ex = bx if bcx > acx else bx + bw
            return [(acx, sy), (acx, bcy), (ex, bcy)]
        sx = ax + aw if bcx > acx else ax
        ey = by if bcy > acy else by + bh
        return [(sx, acy), (bcx, acy), (bcx, ey)]

    def check(self) -> list[str]:
        """Warn about cards or notes that overlap, overflow the frame, or collide with lane labels."""
        warn = []
        for k, x, y, W, H in self._card_specs:
            if x + W > self.width - 12:
                warn.append(f"card '{k}' runs off the right edge (x end {x + W:.0f} > {self.width - 12}); use fewer columns or a smaller cell_w")
        specs = self._card_specs
        for i in range(len(specs)):
            for j in range(i + 1, len(specs)):
                a, b = specs[i], specs[j]
                if a[1] < b[1] + b[3] and b[1] < a[1] + a[3] and a[2] < b[2] + b[4] and b[2] < a[2] + a[4]:
                    warn.append(f"cards '{a[0]}' and '{b[0]}' overlap")
        for t, x, y, anchor in self._notes:
            w = _text_width("mono", t, 11.5)
            x0 = x - (w / 2 if anchor == "middle" else w if anchor == "end" else 0)
            if x0 + w > self.width - 12 or x0 < 12:
                warn.append(f"note '{t[:30]}' runs off the frame")
            for k, cx, cy, W, H in specs:
                if x0 < cx + W and cx < x0 + w and y - 11 < cy + H and cy < y + 3:
                    warn.append(f"note '{t[:30]}' overlaps card '{k}'")
        paths = [(f"{a}->{b}", a, b, self._path(a, b, r)) for a, b, r, _ in self._arrows]
        for name, a, b, pts in paths:
            for p1, p2 in zip(pts[:-1], pts[1:]):
                for k, x, y, W, H in self._card_specs:
                    if k not in (a, b) and _seg_box(p1, p2, (x, y, x + W, y + H), -2):
                        warn.append(f"arrow {name} runs through card '{k}'")
        for i in range(len(paths)):
            for j in range(i + 1, len(paths)):
                A, B = paths[i], paths[j]
                for p, q in zip(A[3][:-1], A[3][1:]):
                    for r, t in zip(B[3][:-1], B[3][1:]):
                        if not ({A[1], A[2]} & {B[1], B[2]}) and _seg_seg(p, q, r, t):
                            warn.append(f"arrows {A[0]} and {B[0]} cross")
                        # two segments on the same line that overlap read as one arrow, unless both
                        # leave the same card (a fan-out) or both enter the same card (a fan-in)
                        if A[1] == B[1] or A[2] == B[2]:
                            continue
                        if abs(p[0] - q[0]) < 1 and abs(r[0] - t[0]) < 1 and abs(p[0] - r[0]) < 3:
                            lo = max(min(p[1], q[1]), min(r[1], t[1])); hi = min(max(p[1], q[1]), max(r[1], t[1]))
                            if hi - lo > 6:
                                warn.append(f"arrows {A[0]} and {B[0]} overlap on one line")
                        if abs(p[1] - q[1]) < 1 and abs(r[1] - t[1]) < 1 and abs(p[1] - r[1]) < 3:
                            lo = max(min(p[0], q[0]), min(r[0], t[0])); hi = min(max(p[0], q[0]), max(r[0], t[0]))
                            if hi - lo > 6:
                                warn.append(f"arrows {A[0]} and {B[0]} overlap on one line")
        return list(dict.fromkeys(warn))

    def render(self, theme: str) -> str:
        if self.auto_h and self.cards:
            bottom = max(y + h for x, y, w, h in self.cards.values())
            self.height = int(round(bottom + 30 + (40 if self._legend else 0)))
        return super().render(theme)

    def note(self, col: float, row: float, text: str, anchor: str = "start"):
        t = self._mono(text)
        x, y = self._xy(col, row)
        self._notes.append((t, x, y, anchor))

        def op(P):
            return [_Item(20, f'<text class="sl" x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}">{escape(t)}</text>')]
        self._ops.append(op)
        return self
