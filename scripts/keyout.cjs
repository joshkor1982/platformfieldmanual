const sharp = require("sharp");
const src = "/Users/laptop4/Downloads/PFM logo (3).png";
(async () => {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;
  const px = (x,y) => { const o=(y*w+x)*ch; return [data[o],data[o+1],data[o+2]]; };
  console.log("bg", px(5,5).join(","), "rule", px(1000,1115).join(","), "rule2", px(1000,1118).join(","));
  const bg = px(5,5); const tol = 12;
  for (let i = 0; i < w * h; i++) {
    const o = i * ch;
    if (Math.abs(data[o]-bg[0])<=tol && Math.abs(data[o+1]-bg[1])<=tol && Math.abs(data[o+2]-bg[2])<=tol) data[o+3] = 0;
  }
  await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toFile("/tmp/pfm_keyed.png");
  await sharp("/tmp/pfm_keyed.png").trim().png().toFile("public/pfm-logo-new.png");
  const buf = await sharp("/tmp/pfm_keyed.png").extract({ left: 0, top: 0, width: w, height: 1090 }).toBuffer();
  const out = await sharp(buf).trim().png().toFile("public/pfm-mark-new.png");
  console.log("mark", out.width, out.height);
  const full = await sharp("public/pfm-logo-new.png").metadata();
  console.log("full", full.width, full.height);
})().catch(e => { console.error(e.message); process.exit(1); });
