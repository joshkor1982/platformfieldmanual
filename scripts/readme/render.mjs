// Draws the pictures at the top of the repository README, so it opens like the
// site's front page: the mark with its stars, the line under it, and the same
// rectangle buttons.
// The demo under them is recorded by scripts/build_cli_video.py.
// Text becomes outlines, because GitHub strips fonts from SVGs.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { text, advance, ROOT, OUT } from "./lib.mjs";

// The site's tokens (src/styles/pro.css), per theme.
const T = {
  light: { page: "#ffffff", line: "#dcd5cc", ink: "#0a1017", red: "#9b1c1c", keyInk: "#0a1017", logo: "pfm-logo-ink.png" },
  dark:  { page: "#101827", line: "#2a3750", ink: "#e6dfd3", red: "#ec5a48", keyInk: "#d3cbbd", logo: "pfm-logo-new.png" },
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

// The mark, as on the start page (src/components/HeroLogo.astro): the logo with
// its underscore blinking as a terminal cursor does, and six four-point stars
// that pulse around it. GitHub shows an SVG as a picture, and a picture may
// animate itself with its own CSS, so the header moves as the site does. It
// holds still for readers who ask for reduced motion.
const W = 1080, H = 470, CX = W / 2, LOGO_W = 540, LOGO_H = LOGO_W * 417 / 1218, LOGO_Y = 110;
const TAGLINE = "Built first for platform engineers at the edge.";
// The stars are drawn in a 400 by 150 box, 134% as wide as the logo and
// starting 17% to its left, as on the site: [x, y, size, delay in seconds].
const STARS = [[22, 44, 15, 0], [44, 8, 7, 1.4], [8, 108, 6, 2.6], [380, 30, 13, 0.8], [344, 8, 6, 3.3], [392, 96, 6, 1.9]];
const STAR_SCALE = LOGO_W * 1.34 / 400, STAR_X = CX - LOGO_W / 2 - LOGO_W * 0.17;
const star = (s) => `M0,${-s} Q0,0 ${s},0 Q0,0 0,${s} Q0,0 ${-s},0 Q0,0 0,${-s} Z`;
// The underscore sits at 85.71% across and 56.35% down the logo, 14.04% wide
// and 9.11% tall. A patch in the page's color covers it for the off half of
// each blink.
const CUR = { x: CX - LOGO_W / 2 + LOGO_W * 0.8521, y: LOGO_Y + LOGO_H * 0.5485, w: LOGO_W * 0.1479, h: LOGO_H * 0.1211 };
const MOTION = `<style>
  .star { transform-box: fill-box; transform-origin: center; animation: twinkle 4.6s ease-in-out infinite; }
  .cursor { animation: blink 1.15s steps(1) infinite; }
  @keyframes twinkle { 0%, 100% { opacity: .2; transform: scale(.6); } 50% { opacity: .9; transform: scale(1); } }
  @keyframes blink { 0%, 55% { opacity: 0; } 56%, 100% { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .star, .cursor { animation: none; } .star { opacity: .6; } .cursor { opacity: 0; } }
</style>`;
for (const theme of ["light", "dark"]) {
  const t = T[theme];
  const stars = STARS.map(([x, y, s, delay]) =>
    `<g transform="translate(${x} ${y})"><path class="star" d="${star(s)}" fill="${t.red}" style="animation-delay: ${delay}s"/></g>`).join("");
  write("header", theme, doc(W, H, `Platform Field Manual. ${TAGLINE}`, `${MOTION}
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="${t.page}" stroke="${t.line}"/>
  <g transform="translate(${STAR_X.toFixed(1)} ${LOGO_Y}) scale(${STAR_SCALE.toFixed(4)})">${stars}</g>
  <image href="${embed(t.logo, "image/png")}" x="${CX - LOGO_W / 2}" y="${LOGO_Y}" width="${LOGO_W}" height="${LOGO_H.toFixed(1)}"/>
  <rect class="cursor" x="${CUR.x.toFixed(1)}" y="${CUR.y.toFixed(1)}" width="${CUR.w.toFixed(1)}" height="${CUR.h.toFixed(1)}" fill="${t.page}" opacity="0"/>
  ${text(TAGLINE, { x: W / 2, y: 400, size: 24, family: "saira", fill: t.ink, anchor: "middle" })}`));
}

// The buttons, as on the site: a rectangle with one tight corner, an ink
// outline and a red copy set down and to the right.
const BUTTONS = [["button-start", "Start Here"], ["button-library", "Open the Library"], ["button-cli", "Download the CLI"]];
const box = (x, y, w, h) => `M${x + 7},${y} H${x + w - 7} A7,7 0 0 1 ${x + w},${y + 7} V${y + h - 7} A7,7 0 0 1 ${x + w - 7},${y + h} H${x + 2} A2,2 0 0 1 ${x},${y + h - 2} V${y + 7} A7,7 0 0 1 ${x + 7},${y} Z`;
for (const [name, label] of BUTTONS) {
  const size = 15, w = Math.round(advance(label, { size, family: "sairaSemi" }) + 44), h = 40;
  for (const theme of ["light", "dark"]) {
    const t = T[theme];
    write(name, theme, doc(w + 5, h + 5, label, `
  <path d="${box(4, 4, w - 1, h - 1)}" fill="${t.red}"/>
  <path d="${box(1, 1, w - 1, h - 1)}" fill="${t.page}" stroke="${t.keyInk}" stroke-width="2"/>
  ${text(label, { x: (w + 1) / 2, y: 26, size, family: "sairaSemi", fill: t.keyInk, anchor: "middle" })}`));
  }
}

// The second row: the rest of the site, as smaller buttons with the same shape
// and outline and no red copy, so the three above stay the main actions.
const LINKS = [["link-onepagers", "One-Pagers"], ["link-games", "Games"], ["link-builders", "Builder Labs"],
  ["link-resources", "Cool Resources"], ["link-about", "About"], ["link-changelog", "Changelog"]];
for (const [name, label] of LINKS) {
  const size = 13, w = Math.round(advance(label, { size, family: "sairaSemi" }) + 32), h = 32;
  for (const theme of ["light", "dark"]) {
    const t = T[theme];
    write(name, theme, doc(w + 2, h + 2, label, `
  <path d="${box(1, 1, w - 1, h - 1)}" fill="${t.page}" stroke="${t.keyInk}" stroke-width="1.5"/>
  ${text(label, { x: (w + 1) / 2, y: 21.5, size, family: "sairaSemi", fill: t.keyInk, anchor: "middle" })}`));
  }
}
