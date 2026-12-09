// Shared drawing helpers for the profile HUD panels.
// Every panel is self contained SVG: system monospace type, no external
// resources, light and dark variants written from one palette table.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OUT = join(ROOT, ".github", "readme");

export const PALETTES = {
  dark: {
    ink: "#e8edf2",
    muted: "#8e99a7",
    dim: "#5a6878",
    line: "#39434f",
    panel: "#10151c",
    edge: "#242d38",
    ghost: "#1b232d",
    accent: "#e05549",
    accentDim: "#b8453f",
    grid: "#1c242e",
  },
  light: {
    ink: "#1a2129",
    muted: "#5a6878",
    dim: "#8b97a5",
    line: "#c9d1d9",
    panel: "#f6f8fa",
    edge: "#d7dde3",
    ghost: "#e9edf1",
    accent: "#9d3a35",
    accentDim: "#b8453f",
    grid: "#e3e8ed",
  },
};

export const MONO =
  '"IBM Plex Mono", ui-monospace, "SFMono-Regular", "SF Mono", Menlo, Consolas, monospace';
export const DISP = '"Saira", "IBM Plex Mono", ui-sans-serif, system-ui, sans-serif';

// The site's own faces, subset to the glyphs the panels use and embedded as
// data URIs so GitHub's image proxy needs no external fetch. OFL licenses for
// both families sit beside the subsets in assets/fonts.
let FONT_CSS;
function fontCss() {
  if (!FONT_CSS) {
    const b64 = (f) => readFileSync(join(ROOT, ".github", "readme", "fonts", f)).toString("base64");
    const face = (fam, w, file) =>
      `@font-face { font-family: "${fam}"; font-weight: ${w}; src: url(data:font/woff2;base64,${b64(file)}) format("woff2"); }`;
    FONT_CSS = [
      face("IBM Plex Mono", "400", "IBMPlexMono-400.woff2"),
      face("IBM Plex Mono", "600 800", "IBMPlexMono-600.woff2"),
      face("Saira", "600", "Saira-600.woff2"),
      face("Saira", "700 800", "Saira-700.woff2"),
    ].join("\n    ");
  }
  return FONT_CSS;
}

export function esc(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// Base style block: boot animations plus a reduced motion fallback.
export function baseStyle() {
  return `
  <style>
    ${fontCss()}
    .mono { font-family: ${MONO}; }
    .disp { font-family: ${DISP}; }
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

// Corner brackets plus a hairline frame around a filled panel.
export function frame(p, x, y, w, h, { arm = 18, fill = true } = {}) {
  const b = (px, py, dx, dy) =>
    `<path class="draw" d="M ${px + dx * arm} ${py} L ${px} ${py} L ${px} ${py + dy * arm}" stroke="${p.accent}" stroke-width="2" fill="none"/>`;
  return `
  ${fill ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${p.panel}"/>` : ""}
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${p.edge}" stroke-width="1"/>
  ${b(x, y, 1, 1)}
  ${b(x + w, y, -1, 1)}
  ${b(x, y + h, 1, -1)}
  ${b(x + w, y + h, -1, -1)}`;
}

// Small uppercase label with wide tracking.
export function micro(p, x, y, text, { fill = p.muted, size = 11, ls = 3, anchor = "start", cls = "fade" } = {}) {
  return `<text class="mono ${cls}" x="${x}" y="${y}" font-size="${size}" letter-spacing="${ls}" fill="${fill}" text-anchor="${anchor}">${esc(text)}</text>`;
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
  <text class="disp fade" x="40" y="54" font-size="44" fill="${p.ghost}" font-weight="bold">${esc(num)}</text>
  ${micro(p, 112, 46, label, { fill: p.accent, size: 13, ls: 5 })}
  ${micro(p, width - 40, 46, path, { anchor: "end", fill: p.dim, size: 11, ls: 2 })}
  <line class="draw" x1="40" y1="64" x2="${width - 40}" y2="64" stroke="${p.line}" stroke-width="1"/>`;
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
