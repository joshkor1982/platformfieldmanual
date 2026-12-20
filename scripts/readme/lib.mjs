// Shared drawing helpers for the profile HUD panels.
// GitHub's image proxy strips font loading from SVGs, so every text run is
// converted to vector outlines at render time. IBM Plex Sans provides readable
// prose and headings; IBM Plex Mono is reserved for technical annotations.
// Font files and their OFL licenses are stored locally.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const opentype = require("opentype.js");

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OUT = join(ROOT, ".github", "readme");

const loadFont = (file) => {
  const buf = readFileSync(join(ROOT, ".github", "readme", "fonts", file));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};
const loadSiteFont = (file) => {
  const buf = readFileSync(join(ROOT, "public", "fonts", file));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};
const FONTS = {
  mono: loadFont("IBMPlexMono-400.shape.ttf"),
  sans: loadFont("IBMPlexSans-Regular.ttf"),
  sansSemi: loadFont("IBMPlexSans-Medium.ttf"),
  disp: loadFont("IBMPlexSans-SemiBold.ttf"),
  brand: loadFont("Saira-700.shape.ttf"), // Preserve the existing JM avatar artwork.
  // The site's own faces, for panels that mirror the site.
  saira: loadFont("Saira-500.shape.ttf"),
  sairaSemi: loadFont("Saira-600.shape.ttf"),
  chakra: loadSiteFont("ChakraPetch-SemiBold.ttf"),
  chakraBold: loadSiteFont("ChakraPetch-Bold.ttf"),
};

export function esc(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// Advance width of a string in px, including letter spacing.
export function advance(str, { size = 12, ls = 0, family = "sans" } = {}) {
  return FONTS[family].getAdvanceWidth(str, size, { kerning: true, letterSpacing: ls / size });
}

// A text run as a filled outline path. anchor: start, middle or end.
export function text(str, { x = 0, y = 0, size = 12, fill = "#fff", ls = 0, family = "sans", anchor = "start", cls = "" } = {}) {
  const font = FONTS[family];
  const opts = { kerning: true, letterSpacing: ls / size };
  let ax = x;
  if (anchor !== "start") {
    const w = font.getAdvanceWidth(str, size, opts);
    ax = anchor === "end" ? x - w : x - w / 2;
  }
  // opentype.js's own toPathData emits NaN at some coordinate combinations,
  // so serialize the commands directly.
  const r = (v) => String(Math.round(v * 100) / 100);
  const d = font
    .getPath(str, ax, y, size, opts)
    .commands.map((c) => {
      if (c.type === "M") return `M${r(c.x)} ${r(c.y)}`;
      if (c.type === "L") return `L${r(c.x)} ${r(c.y)}`;
      if (c.type === "Q") return `Q${r(c.x1)} ${r(c.y1)} ${r(c.x)} ${r(c.y)}`;
      if (c.type === "C") return `C${r(c.x1)} ${r(c.y1)} ${r(c.x2)} ${r(c.y2)} ${r(c.x)} ${r(c.y)}`;
      return "Z";
    })
    .join("");
  return `<path ${cls ? `class="${cls}" ` : ""}d="${d}" fill="${fill}"/>`;
}

// Center the visible label and caret as one group inside the button well.
export function button(p, x, y, w, h, label, { size = 16 } = {}) {
  const box = FONTS.sansSemi.getPath(label, 0, 0, size, { kerning: true }).getBoundingBox();
  const caretWidth = 5, gap = 9;
  const groupWidth = caretWidth + gap + box.x2 - box.x1;
  const left = x + (w - groupWidth) / 2;
  const midY = y + h / 2;
  const baseline = midY - (box.y1 + box.y2) / 2;
  return `<g class="fade">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${p.ghost}" stroke="${p.edge}" stroke-width="1"/>
    <path d="M ${left} ${midY - 4} L ${left + caretWidth} ${midY} L ${left} ${midY + 4}" stroke="${p.accent}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    ${text(label, { x: left + caretWidth + gap - box.x1, y: baseline, size, family: "sansSemi", fill: p.ink })}
  </g>`;
}

// Small right pointing triangle, the stand in for U+25B8 which the faces lack.
export function marker(x, y, fill, cls = "") {
  return `<path ${cls ? `class="${cls}" ` : ""}d="M ${x} ${y - 8} l 7 4 l -7 4 z" fill="${fill}"/>`;
}

export const PALETTES = {
  dark: {
    ink: "#d9d2c7",
    muted: "#a9a8a6",
    dim: "#a9a8a6",
    line: "#42506a",
    panel: "#182235",
    panelHi: "#1f2a40",
    edge: "#2a3750",
    ghost: "#232e44",
    accent: "#ec5a48",
    accentDim: "#b8453f",
    grid: "#1b2538",
  },
  light: {
    ink: "#1a2129",
    muted: "#5a6878",
    dim: "#5a6878",
    line: "#c9d1d9",
    panel: "#f6f8fa",
    panelHi: "#fbfcfe",
    edge: "#d7dde3",
    ghost: "#e9edf1",
    accent: "#9d3a35",
    accentDim: "#b8453f",
    grid: "#e3e8ed",
  },
};

// Base style block: boot animations plus a reduced motion fallback.
export function baseStyle() {
  return `
  <style>
    .draw { stroke-dasharray: 1400; stroke-dashoffset: 1400; animation: hudDraw 1.2s cubic-bezier(.6,0,.2,1) forwards; }
    @keyframes hudDraw { to { stroke-dashoffset: 0; } }
    .rise { opacity: 0; animation: hudRise .7s cubic-bezier(.2,.7,.2,1) forwards; }
    @keyframes hudRise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    .fade { opacity: 0; animation: hudFade .6s ease forwards; }
    @keyframes hudFade { to { opacity: 1; } }
    .blink { animation: hudBlink 1.6s steps(1) infinite; }
    @keyframes hudBlink { 0%, 60% { opacity: 1; } 61%, 100% { opacity: .15; } }
    .spin { animation: hudSpin 5s linear infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes hudSpin { to { transform: rotate(360deg); } }
    .pulse { animation: hudPulse 2.2s ease-in-out infinite; }
    @keyframes hudPulse { 0%, 100% { opacity: .25; } 50% { opacity: 1; } }
    .d1 { animation-delay: .15s } .d2 { animation-delay: .35s } .d3 { animation-delay: .55s }
    .d4 { animation-delay: .75s } .d5 { animation-delay: .95s } .d6 { animation-delay: 1.15s }
    .d7 { animation-delay: 1.35s } .d8 { animation-delay: 1.55s }
    @media (prefers-reduced-motion: reduce) {
      .draw, .rise, .fade, .blink, .spin, .pulse { animation: none; }
      .draw { stroke-dashoffset: 0; }
      .rise, .fade { opacity: 1; }
      .pulse { opacity: .6; }
    }
  </style>`;
}

// Shared fill and clipping definitions for the open-bottom panel slabs.
export function panelDefs(p, uid, shape) {
  return `<defs>
    <linearGradient id="${uid}g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.panelHi}"/>
      <stop offset="1" stop-color="${p.panel}"/>
    </linearGradient>
    <clipPath id="${uid}c"><path d="${shape}"/></clipPath>
    <pattern id="${uid}d" width="22" height="22" patternUnits="userSpaceOnUse">
      <circle cx="1.5" cy="1.5" r="1" fill="${p.grid}"/>
    </pattern>
  </defs>`;
}

export function bracket(p, px, py, dx, dy, arm = 18) {
  return `<path class="draw" d="M ${px + dx * arm} ${py} L ${px} ${py} L ${px} ${py + dy * arm}" stroke="${p.accent}" stroke-width="2" fill="none"/>`;
}

export function frame(p, x, y, w, h, { fill = true } = {}) {
  const uid = `f${Math.round(x)}x${Math.round(y)}`;
  return `
  <defs>
    <linearGradient id="${uid}g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.panelHi}"/>
      <stop offset="1" stop-color="${p.panel}"/>
    </linearGradient>
    <pattern id="${uid}d" width="22" height="22" patternUnits="userSpaceOnUse">
      <circle cx="1.5" cy="1.5" r="1" fill="${p.grid}"/>
    </pattern>
  </defs>
  ${fill ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="url(#${uid}g)"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="url(#${uid}d)" opacity="0.5"/>` : ""}
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="none" stroke="${p.edge}" stroke-width="1"/>`;
}

// Compact label; restrained tracking keeps small type readable.
export function micro(p, x, y, str, { fill = p.muted, size = 13, ls = 1, anchor = "start", cls = "fade", family = "sansSemi" } = {}) {
  return text(str, { x, y, size, fill, ls, family, anchor, cls });
}

// A rail of tick marks, every fifth one taller.
export function ticks(p, x, y, w, n = 60) {
  const step = w / n;
  let out = `<g class="fade d2">`;
  for (let i = 0; i <= n; i++) {
    const tall = i % 5 === 0;
    out += `<line x1="${x + i * step}" y1="${y}" x2="${x + i * step}" y2="${y - (tall ? 8 : 4)}" stroke="${tall ? p.dim : p.line}" stroke-width="1"/>`;
  }
  return out + `</g>`;
}

// Section tab: ghost numeral, accent label, path hint on the right.
export function sectionTab(p, num, label, path, width) {
  return `
  ${text(num, { x: 48, y: 54, size: 42, fill: p.ghost, family: "disp", cls: "fade" })}
  ${micro(p, 112, 46, label, { fill: p.accent, size: 18, ls: 0.6 })}
  ${micro(p, width - 48, 46, path, { anchor: "end", fill: p.dim, size: 11, ls: 0.3, family: "mono" })}
  <line class="draw" x1="48" y1="64" x2="${width - 48}" y2="64" stroke="${p.line}" stroke-width="1"/>`;
}

export function svgDoc(w, h, label, body) {
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(label)}">
${baseStyle()}
${body}
</svg>\n`;
}

// Write one panel in both themes: assets/hud/<name>-dark.svg and -light.svg.
export function writePanel(name, build) {
  mkdirSync(OUT, { recursive: true });
  for (const theme of ["dark", "light"]) {
    const file = join(OUT, `${name}-${theme}.svg`);
    writeFileSync(file, build(PALETTES[theme], theme));
    console.log("wrote", file);
  }
}
