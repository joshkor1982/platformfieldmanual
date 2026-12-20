// Usage, from the project root: node scripts/keyout.cjs <logo.png> public
// Cut a logo out of its flat dark background, keeping a red accent.
// Writes pfm-logo-{new,ink}.png and pfm-mark-{new,ink}.png into the out folder.
const sharp = require(process.cwd() + "/node_modules/sharp");
const src = process.argv[2], out = process.argv[3];
(async () => {
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const bg = [data[0], data[1], data[2]];
  let fgMax = 0, redMax = 0, reds = 0;
  const isRed = i => data[i*3] - data[i*3+1] > 40 && data[i*3] - data[i*3+2] > 40;
  for (let i = 0; i < w*h; i++) {
    if (isRed(i)) { reds++; if (data[i*3] > redMax) redMax = data[i*3]; }
    else for (let c = 0; c < 3; c++) if (data[i*3+c] > fgMax) fgMax = data[i*3+c];
  }
  console.log("bg", bg.join(","), "brightest", fgMax, "red pixels", reds, "red max", redMax);
  const variants = {
    new: { ink: [230, 223, 211], red: [236, 90, 72] },   // on dark
    ink: { ink: [10, 16, 23],    red: [184, 69, 63] },   // on light
  };
  for (const [name, v] of Object.entries(variants)) {
    const buf = Buffer.alloc(w*h*4);
    for (let i = 0; i < w*h; i++) {
      let a = 0, col = v.ink;
      if (isRed(i)) { col = v.red; a = (data[i*3] - bg[0]) / (redMax - bg[0]); }
      else for (let c = 0; c < 3; c++) a = Math.max(a, (data[i*3+c] - bg[c]) / (fgMax - bg[c]));
      a = Math.max(0, Math.min(1, a)); if (a < 0.03) a = 0;
      buf[i*4] = col[0]; buf[i*4+1] = col[1]; buf[i*4+2] = col[2]; buf[i*4+3] = Math.round(a*255);
    }
    const full = sharp(buf, { raw: { width: w, height: h, channels: 4 } });
    const f = await full.clone().trim().png().toFile(`${out}/pfm-logo-${name}.png`);
    // The mark is everything above the gap between the letters and the words.
    const rowInk = y => { for (let x = 0; x < w; x++) if (buf[(y*w+x)*4+3] > 40) return true; return false; };
    let y = 0; while (y < h && !rowInk(y)) y++;        // top of mark
    while (y < h && rowInk(y)) y++;                    // bottom of mark
    const top = await full.clone().extract({ left: 0, top: 0, width: w, height: y + 2 }).png().toBuffer();
    const m = await sharp(top).trim().png().toFile(`${out}/pfm-mark-${name}.png`);
    console.log(name, "logo", f.width, f.height, "mark", m.width, m.height, "split at", y);
  }
})().catch(e => { console.error(e); process.exit(1); });
