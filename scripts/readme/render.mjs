// Renders the repository README panels in the site's own visual language, so the
// README matches platformfieldmanual.com: the hero lockup on the page background
// with the soft red glow, red buttons, and white tiles with red icons.
// Text is converted to outlines (GitHub strips font loading from SVGs).
// Counts come from src/lib/categories.mjs, so the README never drifts.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { text, advance, ROOT, OUT } from "./lib.mjs";
import { CATEGORIES } from "../../src/lib/categories.mjs";

const MANUALS = CATEGORIES.reduce((n, c) => n + c.slugs.length, 0);
const SHELVES = CATEGORIES.length;
const W = 1080;

// The site's tokens (src/styles/pro.css), per theme.
const T = {
  light: { page: "#f6f8fb", surface: "#ffffff", line: "#d4dde6", ink: "#0a1017", muted: "#51606e",
           accent: "#9b1c1c", tint: "#f5e8e8", glow: "rgba(224,85,73,0.20)", dot: "rgba(53,66,79,0.10)",
           logo: "pfm-logo-ink.png" },
  dark:  { page: "#0b0f14", surface: "#10151c", line: "#26323f", ink: "#ffffff", muted: "#9aa7b2",
           accent: "#e05549", tint: "#2a1a1d", glow: "rgba(224,85,73,0.10)", dot: "rgba(195,204,212,0.07)",
           logo: "pfm-logo-new.png" },
};
const BTN = { fill: "#b8453f", ink: "#ffffff" };

const doc = (w, h, label, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}"><title>${label}</title>${body}</svg>\n`;
const write = (name, theme, svg) => {
  mkdirSync(OUT, { recursive: true });
  const f = join(OUT, `${name}-${theme}.svg`);
  writeFileSync(f, svg);
  console.log("wrote", f);
};

// Header: the hero, as on the site.
for (const theme of ["light", "dark"]) {
  const t = T[theme];
  const logo = readFileSync(join(ROOT, "public", t.logo)).toString("base64");
  const H = 340, lw = 440, lh = Math.round(lw * 431 / 1158);
  const body = `
  <defs>
    <radialGradient id="g1" cx="24%" cy="36%" r="46%"><stop offset="0" stop-color="${t.glow}"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="78%" cy="28%" r="42%"><stop offset="0" stop-color="${t.glow}"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></radialGradient>
    <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.1" fill="${t.dot}"/></pattern>
    <clipPath id="c"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="14"/></clipPath>
  </defs>
  <g clip-path="url(#c)">
    <rect width="${W}" height="${H}" fill="${t.page}"/>
    <rect width="${W}" height="${H}" fill="url(#dots)"/>
    <rect width="${W}" height="${H}" fill="url(#g1)"/>
    <rect width="${W}" height="${H}" fill="url(#g2)"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="14" fill="none" stroke="${t.line}" stroke-width="1.5"/>
  <image href="data:image/png;base64,${logo}" x="${(W - lw) / 2}" y="54" width="${lw}" height="${lh}"/>
  ${text("Built first for platform engineers at the edge.", { x: W / 2, y: 54 + lh + 52, size: 24, family: "saira", fill: t.muted, anchor: "middle" })}`;
  write("header", theme, doc(W, H, "Platform Field Manual: built first for platform engineers at the edge", body));
}

// Link chips: the site's red buttons.
const chips = [
  ["chip-site", "Visit the Site"],
  ["chip-library", "Browse All Manuals"],
  ["chip-resources", "Cool Resources"],
  ["chip-pdf", "Complete PDF"],
  ["chip-epub", "Complete EPUB"],
];
for (const [name, label] of chips) {
  const size = 15;
  const w = Math.round(advance(label, { size, family: "sairaSemi" }) + 40), h = 42;
  const body = `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${BTN.fill}"/>
  ${text(label, { x: w / 2, y: 27, size, family: "sairaSemi", fill: BTN.ink, anchor: "middle" })}`;
  for (const theme of ["light", "dark"]) write(name, theme, doc(w, h, label, body));
}

// Library band: three tiles like the site's category tiles.
const ICONS = {
  book: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5Z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5Z"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.2"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.2"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.2"/>',
  file: '<path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20Z"/><path d="M14 3.5V8h4"/><path d="M9 13h6M9 16.5h6"/>',
};
for (const theme of ["light", "dark"]) {
  const t = T[theme];
  const tiles = [
    ["book", String(MANUALS), "Field Manuals", "One manual per tool"],
    ["grid", String(SHELVES), "Categories", "Start Here, then every shelf"],
    ["file", "3", "Formats", "Online, PDF and EPUB"],
  ];
  const gap = 20, tw = (W - 2 * gap) / 3, th = 176;
  let body = "";
  tiles.forEach(([icon, n, label, note], i) => {
    const x = i * (tw + gap);
    body += `
    <rect x="${x + 0.75}" y="0.75" width="${tw - 1.5}" height="${th - 1.5}" rx="12" fill="${t.surface}" stroke="${t.line}" stroke-width="1.5"/>
    <rect x="${x + 24}" y="24" width="48" height="48" rx="4" fill="${t.tint}"/>
    <g transform="translate(${x + 36} 36)" fill="none" stroke="${t.accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</g>
    ${text(n, { x: x + 92, y: 64, size: 40, family: "chakraBold", fill: t.ink })}
    ${text(label, { x: x + 24, y: 112, size: 19, family: "chakra", fill: t.ink })}
    ${text(note, { x: x + 24, y: 142, size: 15, family: "saira", fill: t.muted })}`;
  });
  write("library", theme, doc(W, th, `${MANUALS} field manuals in ${SHELVES} categories, readable online, as PDFs and as EPUBs`, body));
}
console.log("readme panels done");
