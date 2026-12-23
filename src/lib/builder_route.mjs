// Where the lines of a Builder board run. Parts sit in a grid of cells with
// gaps between them, and a line must never pass under a card. So lines run
// along the gaps: out of a card, along the channel between rows or columns,
// and into the other card, with as few bends as it takes.
//
// The router works on a lattice of half cells. A point (c, r) with whole
// numbers is the middle of a cell; a point with a half (c + 0.5) lies in the
// gap after column c. The page turns lattice points into pixels, and the
// geometry helpers below work on those pixels.
//
// This file holds no page code, so the tests can run it without a browser.

const BEND = 2.5; // what a corner costs, in half-cell steps
const SHARED = 2.5; // what running beside another line in the same channel costs (lanes keep them apart)
const CROSS = 4; // what crossing or touching another line costs: a crossing is harder to read than a lane
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Drop the points in the middle of a straight run, so only corners remain.
export function simplify(points) {
  const out = [];
  for (const p of points) {
    const n = out.length;
    if (n && out[n - 1][0] === p[0] && out[n - 1][1] === p[1]) continue;
    if (n >= 2) {
      const [a, b] = [out[n - 2], out[n - 1]];
      if ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1])) out.pop();
    }
    out.push(p);
  }
  return out;
}

// Route every link. `cells` maps a part id to its { c, r }; `cols` and `rows`
// give the grid's size. The answer maps each link id to its corners, in
// lattice units, from the middle of one card to the middle of the other.
export function routeLinks({ cols, rows, cells, links }) {
  // Doubled coordinates: X = 2c, Y = 2r, so every lattice point is a whole number.
  const W = 2 * cols + 1, H = 2 * rows + 1;
  const owner = new Map();
  for (const [id, { c, r }] of Object.entries(cells)) owner.set(`${2 * c},${2 * r}`, id);
  const used = new Map(), busy = new Map();
  const edge = (x1, y1, x2, y2) => (x1 < x2 || (x1 === x2 && y1 < y2) ? `${x1},${y1}:${x2},${y2}` : `${x2},${y2}:${x1},${y1}`);
  const out = {};
  for (const link of links) {
    const a = cells[link.from], b = cells[link.to];
    if (!a || !b) continue;
    const start = [2 * a.c, 2 * a.r], goal = [2 * b.c, 2 * b.r];
    // Lines may meet beside the cards they join, where lanes keep them apart.
    const near = (x, y) => Math.abs(x - start[0]) + Math.abs(y - start[1]) <= 1 || Math.abs(x - goal[0]) + Math.abs(y - goal[1]) <= 1;
    const open = (x, y) => {
      if (x < 1 || y < 1 || x > W || y > H) return false;
      const who = owner.get(`${x},${y}`);
      return !who || who === link.from || who === link.to;
    };
    // Dijkstra over (point, heading). The graph is tiny: at most 11 by 7 points.
    const best = new Map(), from = new Map();
    const key = (x, y, d) => `${x},${y},${d}`;
    const queue = [{ x: start[0], y: start[1], d: -1, cost: 0 }];
    best.set(key(start[0], start[1], -1), 0);
    let end = null;
    while (queue.length) {
      let at = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[at].cost) at = i;
      const cur = queue.splice(at, 1)[0];
      if (cur.cost > best.get(key(cur.x, cur.y, cur.d))) continue;
      if (cur.x === goal[0] && cur.y === goal[1]) { end = cur; break; }
      DIRS.forEach(([dx, dy], d) => {
        const x = cur.x + dx, y = cur.y + dy;
        if (!open(x, y)) return;
        const cost = cur.cost + 1 + (cur.d >= 0 && cur.d !== d ? BEND : 0) + SHARED * (used.get(edge(cur.x, cur.y, x, y)) ?? 0)
          + (owner.has(`${x},${y}`) || near(x, y) ? 0 : CROSS * (busy.get(`${x},${y}`) ?? 0));
        const k = key(x, y, d);
        if (cost >= (best.get(k) ?? Infinity)) return;
        best.set(k, cost);
        from.set(k, key(cur.x, cur.y, cur.d));
        queue.push({ x, y, d, cost });
      });
    }
    let points;
    if (end) {
      points = [];
      for (let k = key(end.x, end.y, end.d); k; k = from.get(k)) {
        const [x, y] = k.split(',').map(Number);
        points.unshift([x, y]);
      }
      for (let i = 1; i < points.length; i++) {
        const e = edge(...points[i - 1], ...points[i]);
        used.set(e, (used.get(e) ?? 0) + 1);
      }
      for (const [x, y] of points) busy.set(`${x},${y}`, (busy.get(`${x},${y}`) ?? 0) + 1);
    } else {
      points = [start, goal];
    }
    out[link.id] = simplify(points).map(([x, y]) => [x / 2, y / 2]);
  }
  return out;
}

// Lines that share a stretch of channel run side by side, not on top of each
// other. Each straight run of a route gets a lane: 0 in the middle of the
// channel, else the nearest free lane on the side its next turn heads for, so
// the turn does not cut across the line it runs beside. The answer maps each
// link id to the lanes of its runs, in order.
export function assignLanes(routes) {
  const taken = new Map();
  const out = {};
  for (const [id, pts] of Object.entries(routes)) {
    out[id] = pts.slice(1).map((p, i) => {
      const q = pts[i];
      const flat = q[1] === p[1];
      const axis = flat ? 1 : 0;
      const line = flat ? `h${p[1]}` : `v${p[0]}`;
      const from = Math.min(q[1 - axis], p[1 - axis]), to = Math.max(q[1 - axis], p[1 - axis]);
      // The run before this one, or else the one after, and which way it leads.
      const other = i > 0 ? pts[i - 1][axis] : i + 2 < pts.length ? pts[i + 2][axis] : p[axis];
      const side = other < p[axis] ? -1 : 1;
      const runs = taken.get(line) ?? [];
      let lane = 0;
      for (let n = 1; runs.some((r) => r.lane === lane && r.from < to && from < r.to); n++) lane = side * (n % 2 ? (n + 1) / 2 : -n / 2);
      runs.push({ lane, from, to });
      taken.set(line, runs);
      return lane;
    });
  }
  return out;
}

// A route in pixels. `X` and `Y` turn a lattice coordinate into a pixel one.
// Each run sits to the side of its channel by its lane: `narrow` pixels a lane
// in a gap between cards, `wide` along the middle line of a row or column,
// where a run meets a card's face and the face has room to spread the lines
// out. A corner takes its x from the upright run and its y from the level one.
export function toPixels(pts, lanes, X, Y, { narrow = 9, wide = 26 } = {}) {
  if (pts.length < 2) return pts.map(([c, r]) => [X(c), Y(r)]);
  const flat = (i) => pts[i][1] === pts[i + 1][1];
  const step = (v) => (Number.isInteger(v) ? wide : narrow);
  const xOf = (i) => X(pts[i][0]) + (flat(i) ? 0 : lanes[i] * step(pts[i][0]));
  const yOf = (i) => Y(pts[i][1]) + (flat(i) ? lanes[i] * step(pts[i][1]) : 0);
  const out = [];
  for (let k = 0; k < pts.length; k++) {
    const runs = [k - 1, k].filter((i) => i >= 0 && i < pts.length - 1);
    const up = runs.find((i) => !flat(i)), level = runs.find((i) => flat(i));
    out.push([up === undefined ? X(pts[k][0]) : xOf(up), level === undefined ? Y(pts[k][1]) : yOf(level)]);
  }
  return out;
}

// ---------- Geometry on pixel points [x, y] ----------

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// How far a point is from the nearest segment of a line.
export function distanceTo(p, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    const k = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len2)) : 0;
    best = Math.min(best, dist(p, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]));
  }
  return best;
}

export const polyLength = (pts) => pts.slice(1).reduce((sum, p, i) => sum + dist(pts[i], p), 0);

// The point at distance d along the line, clamped to its ends.
export function pointAt(pts, d) {
  let left = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const len = dist(pts[i - 1], pts[i]);
    if (left <= len) {
      const k = len ? left / len : 0;
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
    }
    left -= len;
  }
  return [...pts[pts.length - 1]];
}

// The line cut in two at distance d: the part before and the part after.
export function splitAt(pts, d) {
  const cut = pointAt(pts, d);
  const before = [pts[0]], after = [cut];
  let walked = 0;
  for (let i = 1; i < pts.length; i++) {
    walked += dist(pts[i - 1], pts[i]);
    if (walked < d) before.push(pts[i]);
    else if (walked > d) after.push(pts[i]);
  }
  before.push(cut);
  if (after.length === 1) after.push(cut);
  return [before, after];
}

// An SVG path through the points, with each corner rounded.
export function pathD(pts, radius = 10) {
  const f = (n) => Math.round(n * 10) / 10;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, c, n] = [pts[i - 1], pts[i], pts[i + 1]];
    const r = Math.min(radius, dist(p, c) / 2, dist(c, n) / 2);
    const inK = r / (dist(p, c) || 1), outK = r / (dist(c, n) || 1);
    d += `L${f(c[0] + (p[0] - c[0]) * inK)} ${f(c[1] + (p[1] - c[1]) * inK)}`;
    d += `Q${f(c[0])} ${f(c[1])} ${f(c[0] + (n[0] - c[0]) * outK)} ${f(c[1] + (n[1] - c[1]) * outK)}`;
  }
  const last = pts[pts.length - 1];
  return `${d}L${f(last[0])} ${f(last[1])}`;
}

// The stretches of one straight segment that lie outside every rectangle
// ({ l, t, r, b }), as [from, to] distances along the segment.
function freeSpans(a, b, rects) {
  const len = dist(a, b);
  let spans = [[0, len]];
  for (const q of rects) {
    // Where the segment enters and leaves the rectangle (slab clipping).
    let lo = 0, hi = len;
    for (const [p0, p1, min, max] of [[a[0], b[0], q.l, q.r], [a[1], b[1], q.t, q.b]]) {
      const v = len ? (p1 - p0) / len : 0;
      if (v === 0) { if (p0 < min || p0 > max) { lo = 1; hi = 0; } continue; }
      let t0 = (min - p0) / v, t1 = (max - p0) / v;
      if (t0 > t1) [t0, t1] = [t1, t0];
      lo = Math.max(lo, t0); hi = Math.min(hi, t1);
    }
    if (lo >= hi) continue;
    spans = spans.flatMap(([s, e]) => [[s, Math.min(e, lo)], [Math.max(s, hi), e]].filter(([x, y]) => y - x > 0.5));
  }
  return spans;
}

// Where a line's mark goes: the middle of its longest stretch in the open,
// away from every card (`rects`), from the marks already placed (`taken`,
// points) and from the other lines (`others`), as far as the board allows.
// The answer is the point and its distance along the line.
// With no clear stretch, the mark goes where a box of `size` covers the least
// of `bodies`: the cards as they are, not grown (by default, `rects`).
export function markSpot(pts, rects, taken = [], others = [], gap = 36, size = 0, bodies = rects) {
  const spots = [];
  let walked = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = dist(a, b);
    for (const [s, e] of freeSpans(a, b, rects)) {
      const span = e - s;
      // A stretch is clear only when the whole mark fits in it.
      if (span < size) continue;
      // The middle first, then a third of the way in from each end on a long stretch.
      const at = span > 3 * gap ? [0.5, 1 / 3, 2 / 3] : [0.5];
      at.forEach((k, n) => spots.push({ d: walked + s + span * k, span: span - n * 0.01 }));
    }
    walked += len;
  }
  if (!spots.length) {
    // No stretch is clear: the point where a mark of `size` covers the least of any
    // card, the nearest to the middle of the line among equals.
    const len = polyLength(pts), mid = len / 2;
    if (!size) return { at: pointAt(pts, mid), d: mid };
    const half = size / 2;
    const covered = (p) => bodies.reduce((sum, q) => sum + Math.max(0, Math.min(p[0] + half, q.r) - Math.max(p[0] - half, q.l)) * Math.max(0, Math.min(p[1] + half, q.b) - Math.max(p[1] - half, q.t)), 0);
    let best = mid, least = covered(pointAt(pts, mid));
    for (let d = 0; d <= len; d += 2) {
      const c = covered(pointAt(pts, d));
      if (c < least - 0.01 || (Math.abs(c - least) <= 0.01 && Math.abs(d - mid) < Math.abs(best - mid))) { least = c; best = d; }
    }
    return { at: pointAt(pts, best), d: best };
  }
  spots.sort((x, y) => y.span - x.span);
  const apart = ({ d }) => { const p = pointAt(pts, d); return taken.every((q) => dist(p, q) >= gap); };
  const alone = ({ d }) => { const p = pointAt(pts, d); return others.every((o) => distanceTo(p, o) >= 16); };
  const clear = spots.find((s) => apart(s) && alone(s)) ?? spots.find(apart) ?? spots[0];
  return { at: pointAt(pts, clear.d), d: clear.d };
}
