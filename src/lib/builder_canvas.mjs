// A canvas that grows across a pack. When a pack sets `grows: true`, its
// scenarios tell one story: what the player built in one scenario stays on the
// canvas in the next, settled and healthy, and each scenario adds its own parts
// and lines, so the last one shows the whole system.
//
// For that, every part keeps one place on a shared canvas. A part is the same
// thing in every scenario where it appears; when a scenario names it with a
// different id, the part says which with `as` (a layout-only field). Its place
// (`x`, `y`), its side of the zone (`outside`) and its inner fence (`group`)
// are the same everywhere.
//
// This file holds no page code, so the tests can run it without a browser.

// The name a part has on the shared canvas.
export const keyOf = (part) => part.as ?? part.id;

// What earlier scenarios built that this one does not rebuild: their parts and
// lines, settled. A settled line joins two places on the canvas; where one of
// its ends is a part of this scenario, it joins that part's card.
export function settledFor(pack, index) {
  const scenario = pack.scenarios[index];
  if (!pack.grows || !scenario) return { parts: [], links: [] };
  const here = new Map(scenario.parts.map((p) => [keyOf(p), p.id]));
  const parts = new Map(), links = new Map();
  for (const earlier of pack.scenarios.slice(0, index)) {
    const key = new Map(earlier.parts.map((p) => [p.id, keyOf(p)]));
    for (const p of earlier.parts) parts.set(keyOf(p), { id: keyOf(p), kind: p.kind, name: p.name, display: p.display, icon: p.icon, x: p.x, y: p.y, outside: p.outside, group: p.group, settled: earlier.key });
    for (const l of earlier.links) {
      const from = key.get(l.from), to = key.get(l.to);
      links.set(`${from}>${to}`, { id: `${earlier.key}.${l.id}`, from, to, kind: l.kind, label: l.label, settled: earlier.key });
    }
  }
  // A line this scenario draws itself is not drawn twice.
  const own = new Set(scenario.links.map((l) => {
    const k = (id) => keyOf(scenario.parts.find((p) => p.id === id) ?? { id });
    return `${k(l.from)}>${k(l.to)}`;
  }));
  const at = (k) => here.get(k) ?? k;
  return {
    parts: [...parts.values()].filter((p) => !here.has(p.id)),
    links: [...links.entries()].filter(([pair]) => !own.has(pair)).map(([, l]) => ({ ...l, from: at(l.from), to: at(l.to) })),
  };
}

// The places in use, packed so that no column or row stands empty, in the same
// order as before: a part keeps its neighbours from one scenario to the next.
export function packPlaces(parts) {
  const xs = [...new Set(parts.map((p) => p.x))].sort((a, b) => a - b);
  const ys = [...new Set(parts.map((p) => p.y))].sort((a, b) => a - b);
  return Object.fromEntries(parts.map((p) => [p.id, { x: xs.indexOf(p.x) + 1, y: ys.indexOf(p.y) + 1 }]));
}

// What is wrong with a growing pack's shared canvas, as plain sentences: a part
// that changes its kind, name, place or side between scenarios, or two parts in
// one place. An empty list means the canvas holds together.
export function canvasProblems(pack) {
  if (!pack.grows) return [];
  const problems = [], seen = new Map();
  pack.scenarios.forEach((scenario, i) => {
    for (const p of scenario.parts) {
      const k = keyOf(p), was = seen.get(k);
      const now = { kind: p.kind, name: p.name, display: p.display, x: p.x, y: p.y, outside: Boolean(p.outside), group: p.group };
      if (was && JSON.stringify(was.now) !== JSON.stringify(now)) problems.push(`${scenario.key}: ${k} is ${JSON.stringify(now)} here and ${JSON.stringify(was.now)} in ${was.at}.`);
      if (!was) seen.set(k, { now, at: scenario.key });
    }
    const all = [...scenario.parts.map((p) => ({ id: p.id, x: p.x, y: p.y, group: p.group, outside: p.outside })), ...settledFor(pack, i).parts];
    for (const problem of groupProblems(all)) problems.push(`${scenario.key}: ${problem}`);
    const places = new Map(), ids = new Set();
    for (const p of all) {
      const at = `${p.x},${p.y}`;
      if (places.has(at)) problems.push(`${scenario.key}: ${p.id} and ${places.get(at)} share the place ${at}.`);
      places.set(at, p.id);
      if (ids.has(p.id)) problems.push(`${scenario.key}: two parts on the canvas are named ${p.id}.`);
      ids.add(p.id);
    }
  });
  return problems;
}

// ---------- Fences ----------
// A scenario's `zone` names the fence round every part that is not `outside`
// (a Cluster, a network, a host). A part inside may also name a `group`, such
// as a namespace: the parts that share a group get a fence of their own inside
// the zone's, labelled with the group's name. So a cluster can hold namespaces
// infra and default, each fenced, inside the Cluster fence.
//
// `rects` maps a part id to its card's box { l, t, r, b } in pixels; `routes`
// maps a link id to its points in pixels, and `links` gives each link's ends.
// The zone's fence takes in the lines that run between two parts inside it, so
// such a line never leaves the fence. The answer lists the fences, the zone's
// first, each as { label, l, t, r, b, inner }.
export const GROUP_PAD = 12;
export function fenceBoxes({ parts, rects, zone, routes = {}, links = [], pad = 15, inset = 16, groupPad = GROUP_PAD }) {
  const inside = parts.filter((p) => !p.outside && rects[p.id]);
  if (!zone || !inside.length) return [];
  const box = (list, by) => ({ l: Math.min(...list.map((q) => q.l)) - by, t: Math.min(...list.map((q) => q.t)) - by, r: Math.max(...list.map((q) => q.r)) + by, b: Math.max(...list.map((q) => q.b)) + by });
  const groups = [...new Set(inside.map((p) => p.group).filter(Boolean))];
  const outer = box(inside.map((p) => rects[p.id]), groups.length ? pad + groupPad + 2 : pad);
  const ids = new Set(inside.map((p) => p.id));
  for (const link of links) {
    if (!ids.has(link.from) || !ids.has(link.to) || !routes[link.id]) continue;
    for (const [x, y] of routes[link.id]) {
      outer.l = Math.min(outer.l, x - inset); outer.r = Math.max(outer.r, x + inset);
      outer.t = Math.min(outer.t, y - inset); outer.b = Math.max(outer.b, y + inset);
    }
  }
  const out = [{ label: zone, ...outer, inner: false }];
  for (const g of groups) out.push({ label: g, ...box(inside.filter((p) => p.group === g).map((p) => rects[p.id]), groupPad), inner: true });
  return out;
}

// A group's fence is the box round its cards, so the parts of one group must
// sit in a block of places that holds no part of another group and no part
// outside the zone. The answer lists what breaks that, as plain sentences.
export function groupProblems(parts) {
  const problems = [];
  const groups = [...new Set(parts.map((p) => p.group).filter(Boolean))];
  for (const g of groups) {
    const mine = parts.filter((p) => p.group === g);
    const box = { l: Math.min(...mine.map((p) => p.x)), r: Math.max(...mine.map((p) => p.x)), t: Math.min(...mine.map((p) => p.y)), b: Math.max(...mine.map((p) => p.y)) };
    for (const p of parts) {
      if (p.group === g || p.x < box.l || p.x > box.r || p.y < box.t || p.y > box.b) continue;
      problems.push(`${p.id} sits inside the fence of group ${g}.`);
    }
  }
  return problems;
}

// ---------- A narrow screen ----------
// A phone shows at most `max` columns of cards. `cells` maps a part id to its
// { c, r } on the board as it would be drawn; a row with more parts than fit
// folds onto the rows under it, in order, so parts keep their neighbours and
// the path still runs top to bottom.
export function foldColumns(cells, max = 2) {
  const cols = Math.max(...Object.values(cells).map((v) => v.c));
  if (cols <= max) return { cells, cols, rows: Math.max(...Object.values(cells).map((v) => v.r)) };
  const rows = [...new Set(Object.values(cells).map((v) => v.r))].sort((a, b) => a - b);
  const out = {};
  let at = 0;
  for (const r of rows) {
    const here = Object.entries(cells).filter(([, v]) => v.r === r).sort((a, b) => a[1].c - b[1].c);
    here.forEach(([id], k) => { out[id] = { c: (k % max) + 1, r: at + Math.floor(k / max) + 1 }; });
    at += Math.ceil(here.length / max);
  }
  return { cells: out, cols: Math.max(...Object.values(out).map((v) => v.c)), rows: at };
}

// ---------- Fence labels ----------
// Whether a straight segment from a to b crosses a box { l, t, r, b }.
export function segmentHits(a, b, box) {
  let lo = 0, hi = 1;
  for (const [p0, p1, min, max] of [[a[0], b[0], box.l, box.r], [a[1], b[1], box.t, box.b]]) {
    const d = p1 - p0;
    if (d === 0) { if (p0 < min || p0 > max) return false; continue; }
    let t0 = (min - p0) / d, t1 = (max - p0) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    lo = Math.max(lo, t0); hi = Math.min(hi, t1);
    if (lo > hi) return false;
  }
  return true;
}

// Where a fence's label sits: on its top or bottom edge, at the first place
// where no line runs under it and no mark or card covers it. A zone's label
// tries the bottom right first, a group's the top left; each then slides along
// its edge, then tries the other edge. `size` is the label's { w, h }, `lines`
// the routes as lists of points, `boxes` the marks and cards, and `bounds` the
// board, which the label must stay inside to be seen. The answer is the edge
// ('t' or 'b') and the label's left, measured from the fence's left. With
// `inside`, the height of the fence's own padding band, a label that finds no
// clear place on an edge may sit inside the fence just under its top edge
// ('i'), using the fence's whole width, before it is cut to fit.
export function labelSpot(fence, size, lines = [], boxes = [], inner = false, bounds = null, band = 0) {
  const inset = 16, gap = 4, step = 12, width = fence.r - fence.l;
  const far = Math.max(inset, width - inset - size.w);
  const xs = [];
  for (let x = inset; x <= far; x += step) xs.push(x);
  if (xs.at(-1) !== far) xs.push(far);
  const along = inner ? xs : [...xs].reverse();
  const boxOf = ({ edge, x }, by = gap) => {
    const top = (edge === 't' ? fence.t : fence.b) - size.h / 2;
    return { l: fence.l + x - by, t: top - by, r: fence.l + x + size.w + by, b: top + size.h + by };
  };
  const inside = (t) => { if (!bounds) return true; const b = boxOf(t, 0); return b.l >= bounds.l && b.t >= bounds.t && b.r <= bounds.r && b.b <= bounds.b; };
  const all = (inner ? ['t', 'b'] : ['b', 't']).flatMap((edge) => along.map((x) => ({ edge, x })));
  const seen = all.filter(inside);
  const tries = seen.length ? seen : all;
  const free = (t) => { const box = boxOf(t, 0); return !boxes.some((q) => q.l < box.r && box.l < q.r && q.t < box.b && box.t < q.b); };
  const open = (t) => { const box = boxOf(t); return !lines.some((pts) => pts.slice(1).some((p, i) => segmentHits(pts[i], p, box))); };
  // Clear of everything; else clear of the marks and cards, with the label drawn over the line.
  const whole = tries.find((t) => free(t) && open(t)) ?? tries.find(free);
  if (whole) return whole;
  if (band >= size.h + 1 && size.w <= width - 16) {
    for (let x = 8; x + size.w <= width - 8; x += 4) {
      const box = { l: fence.l + x, t: fence.t + 1, r: fence.l + x + size.w, b: fence.t + 1 + size.h };
      if (!boxes.some((q) => q.l < box.r && box.l < q.r && q.t < box.b && box.t < q.b)) return { edge: 'i', x };
    }
  }
  // Else the widest clear stretch of either edge, 48 pixels or more, with the label cut to fit it (`w`).
  let best = null;
  for (const edge of inner ? ['t', 'b'] : ['b', 't']) {
    for (let x = inset; x + 48 <= width - inset; x += 4) {
      let w = 48;
      const ok = (ww) => { const t = { edge, x }; const box = boxOf(t, 0); box.r = fence.l + x + ww + 3; return !boxes.some((q) => q.l < box.r && box.l < q.r && q.t < box.b && box.t < q.b) && (!bounds || (box.l >= bounds.l && box.r <= bounds.r && box.t >= bounds.t && box.b <= bounds.b)); };
      if (!ok(w)) continue;
      while (w + 4 <= Math.min(size.w, width - inset - x) && ok(w + 4)) w += 4;
      if (!best || w > best.w) best = { edge, x, w };
    }
  }
  return best ?? tries[0];
}
