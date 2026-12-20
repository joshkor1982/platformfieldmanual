// Draws the pictures at the top of the repository README, so it opens like the
// site's front page: the book, the line under it, and the same keycap buttons.
// The demo under them is recorded by scripts/build_cli_video.py.
// Text becomes outlines, because GitHub strips fonts from SVGs.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { text, advance, ROOT, OUT } from "./lib.mjs";

// The site's tokens (src/styles/pro.css), per theme.
const T = {
  light: { page: "#ffffff", line: "#dcd5cc", ink: "#0a1017", logos: 0.08,
           top: ["#fdfcfa", "#f3f0eb"], slope: ["#e9e4dd", "#dcd5cc"], near: "#c9c0b5", deep: "#a89d90", keyInk: "#15191e" },
  dark:  { page: "#101827", line: "#2a3750", ink: "#e6dfd3", logos: 0.07,
           top: ["#2f3c55", "#263249"], slope: ["#222d42", "#1b2436"], near: "#141c2b", deep: "#090d16", keyInk: "#d3cbbd" },
};

const doc = (w, h, label, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}"><title>${label}</title>${body}</svg>\n`;
const write = (name, theme, svg) => {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${name}-${theme}.svg`);
  writeFileSync(file, svg);
  console.log("wrote", file);
};
const embed = (file, type) => `data:${type};base64,${readFileSync(join(ROOT, "public", file)).toString("base64")}`;
const fade = (id, [from, to]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;

// The faint project icons on each side of the book: name, x, y, size.
const LOGOS = [
  ["helm", 60, 44, 34], ["falco", 226, 60, 34], ["argo", 120, 196, 46], ["prometheus", 290, 214, 40], ["envoy", 52, 344, 30], ["etcd", 222, 356, 30],
  ["istio", 994, 44, 34], ["nats", 826, 60, 34], ["kubernetes", 916, 196, 46], ["containerd", 752, 214, 40], ["harbor", 1000, 344, 30], ["flux", 828, 356, 30],
];

// The book and the line under it.
const W = 1080, H = 470;
const TAGLINE = "Built first for platform engineers at the edge.";
for (const theme of ["light", "dark"]) {
  const t = T[theme];
  const icons = LOGOS.map(([name, x, y, size]) => `<image href="${embed(`cncf-logos/${name}.svg`, "image/svg+xml")}" x="${x}" y="${y}" width="${size}" height="${size}"/>`).join("");
  const invert = theme === "dark" ? ' filter="url(#invert)"' : "";
  write("header", theme, doc(W, H, `Platform Field Manual. ${TAGLINE}`, `
  <defs><filter id="invert" color-interpolation-filters="sRGB"><feColorMatrix values="-1 0 0 0 1  0 -1 0 0 1  0 0 -1 0 1  0 0 0 1 0"/></filter></defs>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="${t.page}" stroke="${t.line}"/>
  <g opacity="${t.logos}"${invert}>${icons}</g>
  <image href="${embed(`hero-book-${theme}.webp`, "image/webp")}" x="${(W - 419) / 2}" y="4" width="419" height="400"/>
  ${text(TAGLINE, { x: W / 2, y: 432, size: 24, family: "saira", fill: t.ink, anchor: "middle" })}`));
}

// The buttons: keycaps, as on the site.
const BUTTONS = [["button-library", "Open the Library"], ["button-complete", "Read the Complete Edition"], ["button-cli", "Download the CLI"]];
for (const [name, label] of BUTTONS) {
  const size = 15, w = Math.round(advance(label, { size, family: "sairaSemi" }) + 42), h = 42;
  for (const theme of ["light", "dark"]) {
    const t = T[theme];
    write(name, theme, doc(w, h + 6, label, `
  <defs>${fade("top", t.top)}${fade("slope", t.slope)}${fade("side", [t.near, t.deep])}</defs>
  <rect y="4" width="${w}" height="${h}" rx="8" fill="url(#side)"/>
  <rect width="${w}" height="${h}" rx="8" fill="url(#slope)"/>
  <rect x="3" y="2" width="${w - 6}" height="${h - 5}" rx="6" fill="url(#top)"/>
  ${text(label, { x: w / 2, y: 26, size, family: "sairaSemi", fill: t.keyInk, anchor: "middle" })}`));
  }
}
