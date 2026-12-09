// Renders the repository README panels in the same HUD style as the profile.
// The header carries the real PFM lockup on its own dark plate, so it reads
// correctly on both GitHub themes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writePanel, svgDoc, frame, micro, text, advance, ticks, ROOT, PALETTES } from "./lib.mjs";

const W = 1080;
const logo = readFileSync(join(ROOT, "public", "pfm-logo-new.png")).toString("base64");

// The header always sits on the dark plate: the lockup's lettering is white.
writePanel("header", (p, theme) => {
  const d = PALETTES.dark;
  const body = `
  ${frame(d, 8, 8, W - 16, 344, { arm: 22 })}
  <g class="fade d1">
    ${micro(d, 40, 44, "PLATFORMFIELDMANUAL.COM // SITE SOURCE", { size: 11, ls: 3 })}
    <circle class="blink" cx="${W - 136}" cy="40" r="4" fill="${d.accent}"/>
    ${micro(d, W - 40, 44, "DEPLOYED", { anchor: "end", fill: d.accent, size: 11, ls: 3 })}
  </g>
  <line class="draw d1" x1="40" y1="58" x2="${W - 40}" y2="58" stroke="${d.line}" stroke-width="1"/>

  <g class="rise d2">
    <image href="data:image/png;base64,${logo}" x="${(W - 460) / 2}" y="86" width="460" height="173"/>
  </g>
  <g class="fade d4">
    ${text("BUILT FIRST FOR PLATFORM ENGINEERS AT THE EDGE", { x: W / 2, y: 296, size: 14, ls: 2, family: "sansSemi", fill: d.muted, anchor: "middle" })}
  </g>
  ${ticks(d, 40, 326, W - 80)}`;
  return svgDoc(W, 360, "Platform Field Manual: the site's source", body);
});

// Library stat band, same drawing as the profile's.
writePanel("library", (p) => {
  const stat = (x, n, label, cls) => `
    ${text(n, { x, y: 150, size: 60, family: "disp", fill: p.ink, cls: `rise ${cls}` })}
    ${micro(p, x + 2, 176, label, { size: 11, ls: 3, cls: `fade ${cls}` })}`;
  const heights = [52, 64, 46, 70, 58, 50, 66, 44, 60, 54, 68, 48, 62, 56];
  let shelf = `<g class="rise d5">`;
  heights.forEach((h, i) => {
    const x = 700 + i * 24;
    shelf += `<rect x="${x}" y="${188 - h}" width="16" height="${h}" fill="${i === 4 ? p.accent : p.ghost}" stroke="${p.edge}" stroke-width="1"/>`;
  });
  shelf += `<line x1="696" y1="190" x2="1040" y2="190" stroke="${p.dim}" stroke-width="2"/>
    ${micro(p, 1040, 214, "ONE MANUAL PER TOOL", { anchor: "end", size: 10, ls: 3 })}</g>`;
  const body = `
  ${frame(p, 8, 8, W - 16, 244)}
  ${stat(56, "71", "FIELD MANUALS", "d2")}
  ${stat(286, "11", "CATEGORIES", "d3")}
  ${stat(476, "3", "FORMATS", "d4")}
  ${shelf}
  <g class="fade d6">
    ${micro(p, 56, 228, "READ ONLINE · PDF · EPUB · EVERY BOOK BUILT IN CI", { size: 11, ls: 2.5 })}
  </g>`;
  return svgDoc(W, 260, "71 field manuals in 11 categories, every book built in CI", body);
});

const chips = [
  ["chip-site", "SITE"],
  ["chip-library", "THE LIBRARY"],
  ["chip-pdf", "COMPLETE PDF"],
  ["chip-epub", "COMPLETE EPUB"],
];
for (const [name, label] of chips) {
  writePanel(name, (p) => {
    const size = 12, ls = 3;
    const aw = advance("> ", { size, ls, family: "sansSemi" });
    const lw = advance(label, { size, ls, family: "sansSemi" });
    const w = Math.round(aw + lw + 44);
    const x0 = (w - aw - lw) / 2;
    const body = `
    ${frame(p, 2, 2, w - 4, 36, { arm: 9 })}
    <g class="fade">
      ${text("> ", { x: x0, y: 24, size, ls, family: "sansSemi", fill: p.accent })}
      ${text(label, { x: x0 + aw, y: 24, size, ls, family: "sansSemi", fill: p.ink })}
    </g>`;
    return svgDoc(w, 40, label, body);
  });
}
console.log("readme panels done");
