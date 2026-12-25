// Draws the pictures at the top of the repository README, so it opens like the
// site's front page: the mark with its orbits, the line under it, and the same
// rectangle buttons.
// The demo under them is recorded by scripts/build_cli_video.py.
// Text becomes outlines, because GitHub strips fonts from SVGs.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { text, advance, ROOT, OUT } from "./lib.mjs";

// The site's tokens (src/styles/pro.css), per theme.
const T = {
  light: { page: "#ffffff", line: "#dcd5cc", ink: "#0a1017", red: "#9b1c1c", orbit: "#a9a7a4", keyInk: "#0a1017", logo: "pfm-logo-ink.png" },
  dark:  { page: "#101827", line: "#2a3750", ink: "#e6dfd3", red: "#ec5a48", orbit: "#6d7078", keyInk: "#d3cbbd", logo: "pfm-logo-new.png" },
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

// The mark, as on the start page (src/components/HeroLogo.astro): three orbits
// with a dot on each, a few four-point stars, and the logo in front. A README
// picture cannot move, so each dot rests at one point of its orbit.
const W = 1080, H = 470, CX = W / 2, CY = 200, LOGO_W = 540, LOGO_H = LOGO_W * 417 / 1218;
const SCALE = LOGO_W * 1.44 / 1000; // the orbits are drawn 1000 wide and shown at 144% of the logo
const TAGLINE = "Built first for platform engineers at the edge.";
const ORBITS = [[470, 118, -11, 0.9], [430, 168, 13, 3.6], [380, 76, 3, 5.4]]; // rx, ry, turn in degrees, where the dot rests
const STARS = [[-455, -150, 15], [418, -178, 11], [470, 120, 17], [-390, 165, 10], [-140, -212, 8], [205, 208, 9]];
const star = (s) => `M0,${-s} Q0,0 ${s},0 Q0,0 0,${s} Q0,0 ${-s},0 Q0,0 0,${-s} Z`;
for (const theme of ["light", "dark"]) {
  const t = T[theme];
  const orbits = ORBITS.map(([rx, ry, turn, at]) =>
    `<g transform="rotate(${turn})"><ellipse rx="${rx}" ry="${ry}" fill="none" stroke="${t.orbit}" stroke-width="1.6"/><circle cx="${(rx * Math.cos(at)).toFixed(1)}" cy="${(ry * Math.sin(at)).toFixed(1)}" r="6.5" fill="${t.red}"/></g>`).join("");
  const stars = STARS.map(([x, y, s]) => `<path transform="translate(${x} ${y})" d="${star(s)}" fill="${t.red}" opacity="0.8"/>`).join("");
  write("header", theme, doc(W, H, `Platform Field Manual. ${TAGLINE}`, `
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="${t.page}" stroke="${t.line}"/>
  <g transform="translate(${CX} ${CY}) scale(${SCALE.toFixed(4)})">${orbits}${stars}</g>
  <image href="${embed(t.logo, "image/png")}" x="${CX - LOGO_W / 2}" y="${(CY - LOGO_H / 2).toFixed(1)}" width="${LOGO_W}" height="${LOGO_H.toFixed(1)}"/>
  ${text(TAGLINE, { x: W / 2, y: 428, size: 24, family: "saira", fill: t.ink, anchor: "middle" })}`));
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
