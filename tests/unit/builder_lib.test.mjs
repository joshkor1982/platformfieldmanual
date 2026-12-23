// The Builder pages' own logic: the part icons, the routes the lines take
// across the board, and the player's saved progress and score. Every pack in
// src/data/builders is checked against the icons and the router.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { FALLBACK, ICON, iconFor, iconName, packIcon } from '../../src/lib/builder_icons.mjs';
import {
  assignLanes, distanceTo, markSpot, pathD, pointAt, polyLength, routeLinks, simplify, splitAt, toPixels,
} from '../../src/lib/builder_route.mjs';
import {
  LEGACY, addMiss, blank, collectPacks, hintFor, nextPack, packInfo, packSummary, parseProgress, pickCost, readProgress,
  recordSolve, restoreDraft, saveDraft, starsFor, storeKey, wrongPick, writeProgress,
} from '../../src/lib/builder_progress.mjs';
import { linkState, startValues } from '../../src/lib/cluster_game.mjs';
import { GROUP_PAD, canvasProblems, fenceBoxes, foldColumns, groupProblems, keyOf, labelSpot, packPlaces, segmentHits, settledFor } from '../../src/lib/builder_canvas.mjs';
import { blankPaths, factFor, pathStyle, shortPath, wordsOf } from '../../src/lib/builder_editor.mjs';
import { localizedPath, shared } from '../../src/lib/language-links.mjs';

const DIR = 'src/data/builders';
const PACKS = await Promise.all(readdirSync(DIR).filter((f) => f.endsWith('.mjs')).sort().map(async (f) => (await import(`../../${DIR}/${f}`)).PACK));

// A storage that lives in memory, and one that refuses everything.
function memory(seed = {}) {
  const data = new Map(Object.entries(seed));
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('denied'); } };

// Two small scenarios of our own, so the scoring and hint tests do not move
// when a pack's content changes.
const is = (ref, want) => (get) => get(ref) === want;
const same = (a, b) => (get) => get(a) === get(b);
const SERVICE = {
  key: 'service', route: ['l_dns', 'l_ep'],
  parts: [
    { id: 'client', kind: 'Pod', name: 'client', x: 1, y: 1, fixed: true, yaml: 'curl http://{{host}}:{{port}}/',
      options: { host: ['web', 'web-app', 'web.default.svc.cluster.local', 'localhost'], port: ['80', '8080', '443'] } },
    { id: 'svc', kind: 'Service', name: 'web', x: 2, y: 1, yaml: 'selector: {{selector}}\nport: {{port}}\ntargetPort: {{target}}',
      options: { selector: ['web', 'web-app'], port: ['80', '8080', '443'], target: ['80', '8080', 'http'] } },
    { id: 'deploy', kind: 'Deployment', name: 'web', x: 3, y: 1, yaml: 'replicas: {{replicas}}\nlabel: {{label}}\nmode: {{mode}}',
      given: { mode: 'fast' }, options: { replicas: ['0', '2'], label: ['web', 'web-app'] } },
  ],
  links: [
    { id: 'l_dns', from: 'client', to: 'svc', ok: 'resolves', rules: [
      { uses: ['client.host'], test: (get) => ['web', 'web.default.svc.cluster.local'].includes(get('client.host')), why: 'no such host' },
      { uses: ['client.port', 'svc.port'], test: same('client.port', 'svc.port'), why: 'no such port' }] },
    { id: 'l_ep', from: 'svc', to: 'deploy', ok: 'selects', rules: [
      { uses: ['deploy.replicas'], test: (get) => get('deploy.replicas') !== '0', why: 'no pods' },
      { uses: ['svc.selector', 'deploy.label'], test: same('svc.selector', 'deploy.label'), why: 'no match' },
      { uses: ['svc.target'], test: (get) => ['8080', 'http'].includes(get('svc.target')), why: 'wrong port' }] },
  ],
  solution: { 'client.host': 'web', 'client.port': '80', 'svc.selector': 'web', 'svc.port': '80', 'svc.target': 'http', 'deploy.replicas': '2', 'deploy.label': 'web' },
};
// A rule that reads two values and tests one, then a rule on the second.
const SECRET = {
  key: 'secret', route: ['l_sec'],
  parts: [
    { id: 'proxy', kind: 'Deployment', name: 'proxy', x: 1, y: 1, fixed: true, yaml: 'secret: {{secret}}\nkey: {{skey}}',
      options: { secret: ['oidc-client', 'shop-tls'], skey: ['client-secret', 'tls.key'] } },
    { id: 'osec', kind: 'Secret', name: 'oidc-client', x: 2, y: 1, yaml: 'data: client-secret', options: {} },
  ],
  links: [{ id: 'l_sec', from: 'proxy', to: 'osec', ok: 'reads', rules: [
    { uses: ['proxy.secret', 'proxy.skey'], test: is('proxy.secret', 'oidc-client'), why: 'no secret' },
    { uses: ['proxy.skey'], test: is('proxy.skey', 'client-secret'), why: 'no key' }] }],
  solution: { 'proxy.secret': 'oidc-client', 'proxy.skey': 'client-secret' },
};
const all = (s) => new Set(s.parts.map((p) => p.id));
const solvedValues = (s) => ({ ...startValues(s), ...s.solution });

// ---------- Icons ----------

test('the page draws an icon for every name the packs may use', () => {
  const names = ['pod', 'deployment', 'service', 'ingress', 'load balancer', 'secret', 'configmap', 'networkpolicy', 'job', 'browser',
    'identity provider', 'user', 'laptop', 'terminal', 'server', 'cloud', 'globe', 'dns', 'record', 'router', 'firewall', 'subnet', 'gateway',
    'certificate', 'key', 'lock', 'shield', 'file', 'package', 'registry', 'repo', 'pipeline', 'runner', 'disk', 'database', 'role', 'clock',
    'chart', 'bell', 'queue', 'container', 'image', 'node', 'namespace'];
  assert.deepEqual(Object.keys(ICON).sort(), [...names].sort());
  for (const body of Object.values(ICON)) assert.match(body, /^<(path|rect|circle|ellipse)\b/);
  assert.equal(new Set(Object.values(ICON)).size, names.length, 'two names share one drawing');
});

test('every part in every pack has a drawing', () => {
  for (const pack of PACKS) for (const s of pack.scenarios) for (const p of s.parts) {
    assert.ok(ICON[iconName(p)], `${pack.key}/${s.key}/${p.id}: ${iconName(p)}`);
  }
});

test('a part takes its own icon first, then its kind, then the plain box', () => {
  assert.equal(iconFor({ kind: 'Service' }), ICON.service);
  assert.equal(iconFor({ kind: 'Mystery', icon: 'dns' }), ICON.dns);
  assert.equal(iconFor({ kind: 'Mystery' }), FALLBACK);
});

test('a pack shows the icon its parts use most', () => {
  const parts = (...kinds) => kinds.map((kind) => ({ kind }));
  assert.equal(packIcon({ scenarios: [{ parts: parts('Pod', 'DNS', 'DNS') }, { parts: parts('Pod') }] }), ICON.pod);
  assert.equal(packIcon({ scenarios: [{ parts: parts('Mystery', 'Router', 'Server', 'Server') }] }), ICON.server);
  assert.equal(packIcon({ scenarios: [{ parts: parts('Mystery') }] }), FALLBACK);
  assert.equal(packIcon({}), FALLBACK);
});

// ---------- Routes ----------

// The lattice points a route passes, every half cell.
function walk(route) {
  const out = [];
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]];
    const steps = Math.round(Math.abs(b[0] - a[0]) * 2 + Math.abs(b[1] - a[1]) * 2);
    for (let k = 0; k <= steps; k++) out.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
  }
  return out;
}

test('no line in any pack runs under a card, across or down the board', () => {
  for (const pack of PACKS) for (const s of pack.scenarios) for (const vertical of [false, true]) {
    const cells = Object.fromEntries(s.parts.map((p) => [p.id, vertical ? { c: p.y, r: p.x } : { c: p.x, r: p.y }]));
    const cols = Math.max(...Object.values(cells).map((c) => c.c)), rows = Math.max(...Object.values(cells).map((c) => c.r));
    const routes = routeLinks({ cols, rows, cells, links: s.links });
    for (const link of s.links) {
      const route = routes[link.id];
      const id = `${pack.key}/${s.key}/${link.id}${vertical ? ' (phone)' : ''}`;
      assert.deepEqual(route[0], [cells[link.from].c, cells[link.from].r], id);
      assert.deepEqual(route.at(-1), [cells[link.to].c, cells[link.to].r], id);
      for (const [c, r] of walk(route)) {
        const under = Object.entries(cells).find(([pid, cell]) => cell.c === c && cell.r === r && pid !== link.from && pid !== link.to);
        assert.equal(under, undefined, `${id} runs under ${under?.[0]}`);
        assert.ok(c >= 0.5 && c <= cols + 0.5 && r >= 0.5 && r <= rows + 0.5, `${id} leaves the board`);
      }
      for (let i = 1; i < route.length; i++) assert.ok(route[i][0] === route[i - 1][0] || route[i][1] === route[i - 1][1], `${id} runs on a slant`);
    }
  }
});

test('neighbours join with one straight line, and a part in the way is gone round', () => {
  const cells = { a: { c: 1, r: 1 }, b: { c: 2, r: 1 }, c: { c: 3, r: 1 } };
  const routes = routeLinks({ cols: 3, rows: 1, cells, links: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'ac', from: 'a', to: 'c' }, { id: 'ax', from: 'a', to: 'x' }] });
  assert.deepEqual(routes.ab, [[1, 1], [2, 1]]);
  assert.ok(routes.ac.length > 2);
  assert.ok(!walk(routes.ac).some(([c, r]) => c === 2 && r === 1));
  assert.equal(routes.ax, undefined, 'a link to a part with no place is left out');
});

test('a part boxed in on every side still gets a straight line', () => {
  const cells = { a: { c: 1, r: 1 }, b: { c: 3, r: 1 } };
  // A board one cell high and the only way round blocked: the router gives up and draws it straight.
  const routes = routeLinks({ cols: 0.5, rows: 0.5, cells, links: [{ id: 'ab', from: 'a', to: 'b' }] });
  assert.deepEqual(routes.ab, [[1, 1], [3, 1]]);
});

test('corners stay and the points between them go', () => {
  assert.deepEqual(simplify([[0, 0], [1, 0], [1, 0], [2, 0], [2, 1], [2, 2], [3, 2]]), [[0, 0], [2, 0], [2, 2], [3, 2]]);
});

test('lines in one channel take separate lanes, on the side they turn to', () => {
  const lanes = assignLanes({
    one: [[1, 1], [3, 1]],
    two: [[2, 2], [2, 1.5], [1, 1.5], [1, 1]], // a run along r = 1.5 does not touch r = 1
    three: [[1, 2], [1, 1.5], [3, 1.5], [3, 1]], // shares r = 1.5 with two; turns towards c = 3
    four: [[3, 2], [3, 1.5], [0.5, 1.5]],
  });
  assert.deepEqual(lanes.one, [0]);
  assert.deepEqual(lanes.two, [0, 0, 0]);
  assert.equal(lanes.three[1], 1);
  assert.equal(lanes.four[1], -1);
  assert.equal(Math.abs(lanes.four[1]), 1);
});

test('a lattice route turns into pixels, each run moved by its lane', () => {
  const X = (c) => c * 100, Y = (r) => r * 10;
  assert.deepEqual(toPixels([[1, 1]], [], X, Y), [[100, 10]]);
  assert.deepEqual(toPixels([[1, 1], [2, 1]], [0], X, Y), [[100, 10], [200, 10]]);
  // A level run in a gap moves 9 pixels a lane; an upright run on a card's middle line 26.
  assert.deepEqual(toPixels([[1, 1.5], [3, 1.5], [3, 1]], [1, -1], X, Y), [[100, 24], [274, 24], [274, 10]]);
  assert.deepEqual(toPixels([[1, 1], [1, 2]], [2], X, Y, { narrow: 5, wide: 10 }), [[120, 10], [120, 20]]);
});

test('distances, points and cuts along a line', () => {
  const line = [[0, 0], [10, 0], [10, 10]];
  assert.equal(polyLength(line), 20);
  assert.deepEqual(pointAt(line, 5), [5, 0]);
  assert.deepEqual(pointAt(line, 15), [10, 5]);
  assert.deepEqual(pointAt(line, -3), [0, 0]);
  assert.deepEqual(pointAt(line, 99), [10, 10]);
  assert.deepEqual(pointAt([[1, 1], [1, 1]], 0), [1, 1]);
  assert.deepEqual(splitAt(line, 5), [[[0, 0], [5, 0]], [[5, 0], [10, 0], [10, 10]]]);
  assert.deepEqual(splitAt(line, 10), [[[0, 0], [10, 0]], [[10, 0], [10, 10]]]);
  assert.deepEqual(splitAt(line, 20), [[[0, 0], [10, 0], [10, 10]], [[10, 10], [10, 10]]]);
  assert.equal(distanceTo([5, 3], line), 3);
  assert.equal(distanceTo([20, 10], line), 10);
  assert.equal(distanceTo([2, 2], [[2, 2], [2, 2]]), 0);
});

test('a path rounds its corners, never by more than half a short run', () => {
  assert.equal(pathD([[0, 0], [100, 0]]), 'M0 0L100 0');
  assert.equal(pathD([[0, 0], [100, 0], [100, 100]]), 'M0 0L90 0Q100 0 100 10L100 100');
  assert.equal(pathD([[0, 0], [8, 0], [8, 100]], 10), 'M0 0L4 0Q8 0 8 4L8 100');
});

test('a mark sits in the open, clear of cards, other marks and other lines', () => {
  const line = [[0, 0], [300, 0]];
  const card = { l: -50, t: -20, r: 50, b: 20 };
  assert.deepEqual(markSpot(line, [card]).at, [175, 0]);
  // With the middle taken, it moves a third of the way along the open stretch.
  const second = markSpot(line, [card], [[175, 0]]);
  assert.notDeepEqual(second.at, [175, 0]);
  assert.ok(Math.abs(second.at[0] - 175) >= 36);
  // A line crossing the middle pushes the mark aside, when there is room.
  const crossed = markSpot(line, [card], [], [[[175, -50], [175, 50]]]);
  assert.ok(Math.abs(crossed.at[0] - 175) >= 16);
  // A short stretch with every spot taken keeps its middle.
  assert.deepEqual(markSpot([[0, 0], [40, 0]], [], [[20, 0]]).at, [20, 0]);
  // A line hidden under cards end to end takes its middle.
  assert.deepEqual(markSpot([[0, 0], [10, 0], [10, 10]], [{ l: -5, t: -5, r: 20, b: 20 }]), { at: [10, 0], d: 10 });
  // An upright segment beside a card is in the open.
  assert.deepEqual(markSpot([[0, 0], [0, 100]], [{ l: 10, t: 0, r: 50, b: 100 }]).at, [0, 50]);
});

// ---------- Progress ----------

test('a record reads back with anything malformed dropped', () => {
  assert.equal(storeKey('dns'), 'pfm-builder-dns');
  assert.deepEqual(parseProgress(null), blank());
  assert.deepEqual(parseProgress('not json'), blank());
  assert.deepEqual(parseProgress('[1, 2]'), blank());
  const prog = parseProgress(JSON.stringify({
    solved: { a: 3, b: 0, c: 4, d: '2', e: 1 }, misses: { a: 2, b: -1, c: 1.5 },
    drafts: { a: { placed: ['svc', 3], values: { 'svc.port': '80', 'svc.x': 9 } }, b: 'no', c: { placed: 'svc', values: {} }, d: { placed: [], values: [] } },
    last: 'a', at: 1700000000000,
  }));
  assert.deepEqual(prog, { solved: { a: 3, e: 1 }, misses: { a: 2 }, drafts: { a: { placed: ['svc'], values: { 'svc.port': '80' } } }, last: 'a', at: 1700000000000 });
  assert.deepEqual(parseProgress(JSON.stringify({ solved: [], misses: null, drafts: 5, last: 3, at: -1 })), blank());
});

test('a record saves, and a browser that refuses storage does no harm', () => {
  const store = memory();
  const prog = { ...blank(), solved: { service: 2 } };
  assert.equal(writeProgress(store, 'kubernetes', prog), true);
  assert.deepEqual(readProgress(store, 'kubernetes'), prog);
  assert.equal(writeProgress(broken, 'kubernetes', prog), false);
  assert.deepEqual(readProgress(broken, 'kubernetes'), blank());
});

test('the first Builder\'s list of solved scenarios folds in once, with three stars', () => {
  const store = memory({ [LEGACY.kubernetes]: JSON.stringify(['service', 'ingress', 7]), [storeKey('kubernetes')]: JSON.stringify({ solved: { service: 1 } }) });
  const prog = readProgress(store, 'kubernetes');
  assert.deepEqual(prog.solved, { service: 1, ingress: 3 });
  assert.equal(store.getItem(LEGACY.kubernetes), null);
  assert.deepEqual(JSON.parse(store.getItem(storeKey('kubernetes'))).solved, { service: 1, ingress: 3 });
  // Only the Kubernetes pack had a first version.
  assert.deepEqual(readProgress(memory({ [LEGACY.kubernetes]: '["service"]' }), 'dns'), blank());
  // A list that cannot be read is dropped; a list that is not a list adds nothing.
  const odd = memory({ [LEGACY.kubernetes]: '{oops' });
  assert.deepEqual(readProgress(odd, 'kubernetes').solved, {});
  assert.equal(odd.getItem(LEGACY.kubernetes), null);
  assert.deepEqual(readProgress(memory({ [LEGACY.kubernetes]: '{"a":1}' }), 'kubernetes').solved, {});
  // When the new record cannot be written, the old list stays for next time.
  const full = memory({ [LEGACY.kubernetes]: '["service"]' });
  full.setItem = () => { throw new Error('full'); };
  assert.deepEqual(readProgress(full, 'kubernetes').solved, { service: 3 });
  assert.notEqual(full.getItem(LEGACY.kubernetes), null);
  // A store that writes but will not remove keeps the old list too.
  const sticky = memory({ [LEGACY.kubernetes]: '["service"]' });
  sticky.removeItem = () => { throw new Error('denied'); };
  assert.deepEqual(readProgress(sticky, 'kubernetes').solved, { service: 3 });
});

test('stars: three with no mistakes, two with one or two, one with more', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(starsFor), [3, 2, 2, 1, 1]);
  const prog = blank();
  assert.equal(addMiss(prog, 'service'), 1);
  assert.equal(addMiss(prog, 'service'), 2);
  prog.drafts.service = { placed: [], values: {} };
  assert.deepEqual(recordSolve(prog, 'service'), { stars: 2, best: 2, first: true });
  assert.deepEqual(prog.misses, {});
  assert.deepEqual(prog.drafts, {});
  // A better replay raises the best; a worse one leaves it.
  assert.deepEqual(recordSolve(prog, 'service'), { stars: 3, best: 3, first: false });
  for (let i = 0; i < 4; i++) addMiss(prog, 'service');
  assert.deepEqual(recordSolve(prog, 'service'), { stars: 1, best: 3, first: false });
});

test('a pack summary counts solved scenarios and stars', () => {
  const keys = ['a', 'b', 'c'];
  assert.deepEqual(packSummary(blank(), keys), { solved: 0, total: 3, stars: 0, max: 9, complete: false, started: false });
  assert.equal(packSummary({ ...blank(), misses: { b: 1 } }, keys).started, true);
  assert.equal(packSummary({ ...blank(), drafts: { c: { placed: [], values: {} } } }, keys).started, true);
  assert.deepEqual(packSummary({ ...blank(), solved: { a: 3, b: 2, c: 1, z: 3 } }, keys), { solved: 3, total: 3, stars: 6, max: 9, complete: true, started: true });
  assert.equal(packSummary(blank(), []).complete, false);
});

test('the next pack is the next one not yet complete, going round', () => {
  const packs = [{ key: 'a', scenarios: ['x'] }, { key: 'b', scenarios: ['x'] }, { key: 'c', scenarios: ['x'] }];
  const done = (...keys) => (k) => (keys.includes(k) ? { ...blank(), solved: { x: 3 } } : blank());
  assert.equal(nextPack(packs, 'a', done()).key, 'b');
  assert.equal(nextPack(packs, 'a', done('b')).key, 'c');
  assert.equal(nextPack(packs, 'c', done('a')).key, 'b');
  assert.equal(nextPack(packs, 'b', done('a', 'b', 'c')).key, 'c');
  assert.equal(nextPack(packs, 'zzz', done()).key, 'a');
  assert.equal(nextPack([packs[0]], 'a', done()), null);
});

test('a half-built board is kept and comes back, trusting only what the scenario still has', () => {
  const prog = blank();
  const placed = new Set(['client', 'svc']);
  const values = { ...startValues(SERVICE), 'svc.port': '80', 'client.host': 'web' };
  saveDraft(prog, SERVICE, placed, values);
  assert.deepEqual(prog.drafts.service, { placed: ['svc'], values: { 'client.host': 'web', 'svc.port': '80' } });
  const back = restoreDraft(SERVICE, prog.drafts.service);
  assert.equal(back.any, true);
  assert.deepEqual([...back.placed].sort(), ['client', 'svc']);
  assert.equal(back.values['svc.port'], '80');
  assert.equal(back.values['deploy.label'], '');
  // Parts, fields and values the scenario no longer has are dropped.
  const stale = restoreDraft(SERVICE, { placed: ['ghost', 'client'], values: { 'svc.port': '9999', 'ghost.x': 'a', 'svc.nothing': 'b', 'deploy.label': 'web' } });
  assert.deepEqual([...stale.placed], ['client']);
  assert.equal(stale.values['svc.port'], '');
  assert.equal(stale.values['deploy.label'], 'web');
  // A given value cannot be overridden.
  assert.equal(restoreDraft(SERVICE, { placed: [], values: { 'deploy.mode': 'slow' } }).values['deploy.mode'], 'fast');
  assert.deepEqual(restoreDraft(SERVICE, undefined).any, false);
  // Nothing placed and nothing chosen leaves no draft.
  saveDraft(prog, SERVICE, new Set(['client']), startValues(SERVICE));
  assert.equal(prog.drafts.service, undefined);
});

test('a second right answer is right, and a wrong one is wrong', () => {
  assert.equal(wrongPick(SERVICE, 'client.host', 'web'), false);
  assert.equal(wrongPick(SERVICE, 'client.host', 'web.default.svc.cluster.local'), false);
  assert.equal(wrongPick(SERVICE, 'svc.target', '8080'), false);
  assert.equal(wrongPick(SERVICE, 'client.host', 'localhost'), true);
  assert.equal(wrongPick(SERVICE, 'deploy.replicas', '0'), true);
});

test('a value costs a star point only when it is wrong and a line shows it', () => {
  const placed = all(SERVICE);
  const base = { ...startValues(SERVICE), 'client.host': 'web' };
  const cost = (before, change) => pickCost(SERVICE, placed, before, { ...before, ...change }, Object.keys(change)[0]);
  // Right, and the line works or still waits: free.
  assert.equal(cost(base, { 'client.port': '80' }), 0);
  assert.equal(cost(base, { 'svc.port': '80' }), 0);
  // Wrong, and its line turns red: one.
  assert.equal(cost({ ...base, 'svc.port': '80' }, { 'client.port': '8080' }), 1);
  // Wrong while its line still waits on another blank: free for now.
  assert.equal(cost(base, { 'client.port': '8080' }), 0);
  // ...and the right value that then turns the line red reveals it: one.
  assert.equal(cost({ ...base, 'svc.port': '8080' }, { 'client.port': '80' }), 1);
  // Wrong after wrong on a line that stays red: one again.
  const red = { ...solvedValues(SERVICE), 'client.host': 'localhost' };
  assert.equal(cost(red, { 'client.host': 'web-app' }), 1);
  // Right on a line another rule keeps red: free.
  assert.equal(cost(red, { 'client.port': '80' }), 0);
  // Fixing a value is free.
  assert.equal(cost(red, { 'client.host': 'web' }), 0);
  // Clearing a value is free.
  assert.equal(cost(red, { 'client.host': '' }), 0);
});

test('a hint names the first connection that needs work, and never its value', () => {
  const order = SERVICE.route;
  const v = startValues(SERVICE);
  assert.deepEqual(hintFor(SERVICE, new Set(['client']), v, order), { link: 'l_dns', state: 'missing', part: 'svc', refs: [] });
  assert.deepEqual(hintFor(SERVICE, all(SERVICE), v, order), { link: 'l_dns', state: 'unset', refs: ['client.host'] });
  const wrong = { ...solvedValues(SERVICE), 'client.port': '443' };
  assert.deepEqual(hintFor(SERVICE, all(SERVICE), wrong, order), { link: 'l_dns', state: 'bad', refs: ['client.port'] });
  // Both sides of a comparison wrong and different: both named.
  const both = { ...solvedValues(SERVICE), 'client.port': '443', 'svc.port': '8080' };
  assert.deepEqual(hintFor(SERVICE, all(SERVICE), both, order).refs, ['client.port', 'svc.port']);
  // Both wrong the same way: the line works, so the hint moves on.
  assert.equal(hintFor(SERVICE, all(SERVICE), { ...solvedValues(SERVICE), 'client.port': '443', 'svc.port': '443' }, order), null);
  assert.equal(hintFor(SERVICE, all(SERVICE), solvedValues(SERVICE), [...order, 'l_none']), null);
});

test('a hint names every wrong value behind a broken line, and only those', () => {
  // The proxy names a Secret and a key in it: both wrong, both named.
  const values = { ...solvedValues(SECRET), 'proxy.secret': 'shop-tls', 'proxy.skey': 'tls.key' };
  const hint = hintFor(SECRET, all(SECRET), values, SECRET.route);
  assert.equal(hint.link, 'l_sec');
  assert.deepEqual(hint.refs, ['proxy.secret', 'proxy.skey']);
  // The right key with the wrong Secret: only the Secret.
  assert.deepEqual(hintFor(SECRET, all(SECRET), { ...values, 'proxy.skey': 'client-secret' }, SECRET.route).refs, ['proxy.secret']);
  // A rule whose values are all right on their own, and wrong together, names every open one.
  const fake = { ...SERVICE, links: [{ id: 'l', from: 'client', to: 'svc', rules: [{ uses: ['client.port'], test: () => false, why: 'no' }] }], route: ['l'] };
  assert.deepEqual(hintFor(fake, all(SERVICE), solvedValues(SERVICE), ['l']).refs, ['client.port']);
});

test('the pages find every pack that loads, in order, and skip the rest', () => {
  const found = collectPacks({
    b: { PACK: { key: 'b', title: 'B', order: 2, scenarios: [{ key: 'x', title: 'X' }] } },
    a: { PACK: { key: 'a', title: 'A', order: 1, scenarios: [{ key: 'y', title: 'Y' }] } },
    c: { PACK: { key: 'c', title: 'C', scenarios: [{ key: 'z', title: 'Z' }] } },
    d: { PACK: { key: 'd', title: 'D', order: 2, scenarios: [{ key: 'w', title: 'W' }] } },
    none: {}, empty: { PACK: { key: 'e', title: 'E', scenarios: [] } }, nameless: { PACK: { title: 'N', scenarios: [{}] } }, nothing: null,
  });
  assert.deepEqual(found.map((p) => p.key), ['a', 'b', 'd', 'c']);
  assert.deepEqual(packInfo(found[0]), { key: 'a', title: 'A', blurb: '', topics: [], scenarios: ['y'], titles: ['Y'] });
  assert.deepEqual(collectPacks(Object.fromEntries(PACKS.map((p) => [p.key, { PACK: p }]))).map((p) => p.key), [...PACKS].sort((x, y) => x.order - y.order).map((p) => p.key));
});

test('the Builders section is English only and shared by every language, like the games', () => {
  assert.equal(shared('/builders/'), true);
  assert.equal(shared('/builders/dns/'), true);
  assert.equal(shared('/buildersx/'), false);
  assert.equal(localizedPath('/builders/dns/', 'fr', false), '/builders/dns/?lang=fr');
});

// A small growing pack of our own: a client calls a service, then a gateway
// joins in front of the same service under another id.
const part = (id, x, y, extra = {}) => ({ id, kind: id.toUpperCase(), name: id, x, y, yaml: '', options: {}, ...extra });
const GROWS = {
  grows: true,
  scenarios: [
    { key: 'one', parts: [part('client', 1, 2), part('svc', 2, 2)], links: [{ id: 'l1', from: 'client', to: 'svc', label: 'calls' }] },
    { key: 'two', parts: [part('gw', 1, 1), part('app', 2, 2, { as: 'svc', kind: 'SVC', name: 'svc' })], links: [{ id: 'l2', from: 'gw', to: 'app' }] },
    { key: 'three', parts: [part('gw', 1, 1), part('app', 2, 2, { as: 'svc', kind: 'SVC', name: 'svc' }), part('client', 1, 2)], links: [{ id: 'l1', from: 'client', to: 'app' }] },
  ],
};

test('a growing canvas keeps what earlier scenarios built, joined to the parts of this one', () => {
  assert.equal(keyOf({ id: 'app', as: 'svc' }), 'svc');
  assert.equal(keyOf({ id: 'gw' }), 'gw');
  assert.deepEqual(settledFor(GROWS, 0), { parts: [], links: [] });
  const two = settledFor(GROWS, 1);
  assert.deepEqual(two.parts.map((p) => [p.id, p.settled]), [['client', 'one']]);
  // The settled line from client ends at this scenario's card for the service, app.
  assert.deepEqual(two.links.map((l) => [l.id, l.from, l.to]), [['one.l1', 'client', 'app']]);
  // A line the scenario draws itself is not drawn twice, and a rebuilt part is not settled.
  const three = settledFor(GROWS, 2);
  assert.deepEqual(three.parts, []);
  assert.deepEqual(three.links.map((l) => [l.id, l.from, l.to]), [['two.l2', 'gw', 'app']]);
  assert.deepEqual(settledFor({ ...GROWS, grows: false }, 2), { parts: [], links: [] });
  assert.deepEqual(settledFor(GROWS, 9), { parts: [], links: [] });
});

test('places pack together in order, and a growing pack reports a part that moves or a shared place', () => {
  assert.deepEqual(packPlaces([{ id: 'a', x: 4, y: 1 }, { id: 'b', x: 5, y: 3 }, { id: 'c', x: 4, y: 3 }]), { a: { x: 1, y: 1 }, b: { x: 2, y: 2 }, c: { x: 1, y: 2 } });
  assert.deepEqual(canvasProblems(GROWS), []);
  assert.deepEqual(canvasProblems({ grows: false, scenarios: [] }), []);
  const moved = structuredClone(GROWS);
  moved.scenarios[2].parts[2].x = 3;
  assert.match(canvasProblems(moved)[0], /three: client is .* here and .* in one/);
  const crowded = structuredClone(GROWS);
  crowded.scenarios[1].parts[0].y = 2; crowded.scenarios[1].parts[0].x = 1;
  crowded.scenarios[2].parts[0].y = 2;
  assert.ok(canvasProblems(crowded).some((p) => /share the place 1,2/.test(p)));
  const twice = structuredClone(GROWS);
  twice.scenarios[1].parts[0] = part('client', 3, 3, { kind: 'CLIENT', name: 'client', as: 'other' });
  assert.ok(canvasProblems(twice).some((p) => /two parts on the canvas are named client/.test(p)));
});

test('a growing canvas carries a part\'s group, and reports a part that changes group', () => {
  const pack = { grows: true, scenarios: [
    { key: 'one', parts: [part('a', 1, 1, { group: 'infra' }), part('b', 2, 1)], links: [{ id: 'l', from: 'a', to: 'b' }] },
    { key: 'two', parts: [part('b', 2, 1), part('c', 3, 1)], links: [{ id: 'm', from: 'b', to: 'c' }] },
  ] };
  assert.equal(settledFor(pack, 1).parts[0].group, 'infra');
  const moved = structuredClone(pack);
  moved.scenarios[1].parts[0].group = 'default';
  assert.match(canvasProblems(moved)[0], /two: b is .*"group":"default"/);
});

// Two cards in namespace infra, one in default, one outside the cluster.
const BOXES = { gw: { l: 100, t: 100, r: 200, b: 160 }, ctl: { l: 100, t: 220, r: 200, b: 280 }, web: { l: 260, t: 100, r: 360, b: 160 }, user: { l: 0, t: 100, r: 60, b: 160 } };
const FENCED = [
  { id: 'gw', group: 'infra' }, { id: 'ctl', group: 'infra' }, { id: 'web', group: 'default' }, { id: 'user', outside: true }, { id: 'away' },
];
test('the zone fences every part inside it, and each group gets a labelled fence of its own inside the zone\'s', () => {
  const [zone, infra, def, ...rest] = fenceBoxes({ parts: FENCED, rects: BOXES, zone: 'Cluster' });
  assert.deepEqual(rest, []);
  const pad = 15 + GROUP_PAD + 2;
  assert.deepEqual(zone, { label: 'Cluster', l: 100 - pad, t: 100 - pad, r: 360 + pad, b: 280 + pad, inner: false });
  assert.deepEqual(infra, { label: 'infra', l: 100 - GROUP_PAD, t: 100 - GROUP_PAD, r: 200 + GROUP_PAD, b: 280 + GROUP_PAD, inner: true });
  assert.equal(def.label, 'default');
  // Every group fence sits inside the zone's, and no outside part is inside the zone.
  for (const g of [infra, def]) assert.ok(g.l > zone.l && g.t > zone.t && g.r < zone.r && g.b < zone.b);
  assert.ok(BOXES.user.r < zone.l);
  // Without groups the zone keeps its plain margin; without a zone or parts inside, nothing is fenced.
  assert.equal(fenceBoxes({ parts: [{ id: 'gw' }], rects: BOXES, zone: 'Cluster' })[0].l, 85);
  assert.deepEqual(fenceBoxes({ parts: FENCED, rects: BOXES, zone: '' }), []);
  assert.deepEqual(fenceBoxes({ parts: [{ id: 'user', outside: true }], rects: BOXES, zone: 'Cluster' }), []);
});

test('a line between two parts inside the zone stays inside its fence; a line out of the zone crosses it', () => {
  const links = [{ id: 'round', from: 'gw', to: 'web' }, { id: 'out', from: 'user', to: 'gw' }, { id: 'none', from: 'gw', to: 'ctl' }];
  const routes = { round: [[150, 100], [150, 40], [310, 40], [310, 100]], out: [[30, 130], [-40, 130], [-40, 300], [150, 300]] };
  const [zone] = fenceBoxes({ parts: FENCED, rects: BOXES, zone: 'Cluster', routes, links });
  assert.equal(zone.t, 40 - 16);
  for (const [x, y] of routes.round) assert.ok(x > zone.l && x < zone.r && y > zone.t && y < zone.b);
  // The line from outside does not pull the fence out to the outside part.
  assert.ok(zone.l > BOXES.user.r);
});

test('a phone folds a row wider than two columns onto the rows under it, in order', () => {
  const cells = { a: { c: 1, r: 1 }, b: { c: 2, r: 1 }, c: { c: 3, r: 1 }, d: { c: 1, r: 2 }, e: { c: 3, r: 3 } };
  assert.deepEqual(foldColumns(cells, 2), {
    cells: { a: { c: 1, r: 1 }, b: { c: 2, r: 1 }, c: { c: 1, r: 2 }, d: { c: 1, r: 3 }, e: { c: 1, r: 4 } }, cols: 2, rows: 4,
  });
  const narrow = { a: { c: 1, r: 1 }, b: { c: 2, r: 2 } };
  assert.deepEqual(foldColumns(narrow, 2), { cells: narrow, cols: 2, rows: 2 });
  // One part a row: the folded board is one column wide.
  assert.equal(foldColumns({ a: { c: 3, r: 1 }, b: { c: 1, r: 2 } }).cols, 1);
});

test('every board of every pack folds to two columns with every part in its own cell', () => {
  for (const pack of PACKS) for (const s of pack.scenarios) {
    for (const vertical of [false, true]) {
      const cells = Object.fromEntries(s.parts.map((p) => [p.id, vertical ? { c: p.y, r: p.x } : { c: p.x, r: p.y }]));
      const out = foldColumns(cells, 2);
      assert.ok(out.cols <= 2, `${pack.key}/${s.key}`);
      const spots = Object.values(out.cells).map((v) => `${v.c},${v.r}`);
      assert.equal(new Set(spots).size, spots.length, `${pack.key}/${s.key}: two parts share a cell`);
      const routes = routeLinks({ cols: out.cols, rows: out.rows, cells: out.cells, links: s.links });
      for (const link of s.links) assert.ok(routes[link.id], `${pack.key}/${s.key}: ${link.id} has a route on a phone`);
    }
  }
});

test('a blank\'s path is its key and the blocks it sits in', () => {
  const yaml = [
    'spec:',
    '  selector:',
    '    matchLabels:',
    '      app: {{sel}}',
    '  template:',
    '    metadata:',
    '      labels:',
    '        app: {{lab}}',
    '    spec:',
    '      containers:',
    '        - name: {{cname}}',
    '          image: registry/{{img}}:1.0',
    '          ports:  # the ports',
    '            - containerPort: {{port}}',
    'curl http://{{host}}/',
  ].join('\n');
  const paths = blankPaths(yaml);
  assert.deepEqual(paths.sel, ['spec', 'selector', 'matchLabels', 'app']);
  assert.deepEqual(paths.lab, ['spec', 'template', 'metadata', 'labels', 'app']);
  assert.deepEqual(paths.cname, ['spec', 'template', 'spec', 'containers', 'name']);
  assert.deepEqual(paths.img, ['spec', 'template', 'spec', 'containers', 'image']);
  assert.deepEqual(paths.port, ['spec', 'template', 'spec', 'containers', 'ports', 'containerPort']);
  assert.equal(paths.host, undefined);
  assert.deepEqual(blankPaths('port: {{p}}'), { p: ['port'] });
  assert.equal(shortPath(paths.sel), 'selector.matchLabels.app');
  assert.equal(shortPath(paths.lab), 'metadata.labels.app');
  assert.equal(shortPath(['port']), '');
  assert.equal(shortPath(undefined), '');
});

test('a second hint finds the briefing fact that answers a blank, by its value and its words', () => {
  const facts = [
    'The Service listens on port 80.',
    'The pods carry the label app: web, and the app listens on 8080.',
    'Labels and selectors must match exactly.',
  ];
  assert.deepEqual(wordsOf('selector.matchLabels.app', 'the sel'), ['selector', 'match', 'labels', 'app', 'sel']);
  assert.deepEqual(wordsOf(undefined), []);
  // The value as a whole word: 80 is not 8080.
  assert.equal(factFor(facts, '80', wordsOf('port')), facts[0]);
  assert.equal(factFor(facts, '8080', wordsOf('targetPort')), facts[1]);
  // No fact holds the value: the one that shares the most words.
  assert.equal(factFor(facts, 'shop', wordsOf('selector.matchLabels')), facts[2]);
  assert.equal(factFor(facts, '', wordsOf('nothing here')), null);
  assert.equal(factFor(undefined, 'x', []), null);
  // A value with characters a pattern treats as special is matched as plain text.
  assert.equal(factFor(['Use *.example.com for the wildcard.'], '*.example.com', []), 'Use *.example.com for the wildcard.');
});

test('a broken rule carries the tool\'s own error line when it gives one', () => {
  const placed = new Set(['a', 'b']);
  const link = (err) => ({ from: 'a', to: 'b', rules: [{ uses: ['a.x'], test: () => false, why: 'Wrong.', ...(err === undefined ? {} : { err }) }], ok: 'ok' });
  assert.deepEqual(linkState(link(), placed, { 'a.x': '1' }), { state: 'bad', why: 'Wrong.' });
  assert.deepEqual(linkState(link('curl: (7) Failed to connect'), placed, { 'a.x': '1' }), { state: 'bad', why: 'Wrong.', err: 'curl: (7) Failed to connect' });
});

test('the parts of one group sit in a block of places that holds no other part', () => {
  const ok = [{ id: 'gw', x: 2, y: 1, group: 'infra' }, { id: 'gc', x: 2, y: 2, group: 'infra' }, { id: 'web', x: 3, y: 1, group: 'default' }, { id: 'user', x: 1, y: 1, outside: true }];
  assert.deepEqual(groupProblems(ok), []);
  assert.deepEqual(groupProblems([...ok, { id: 'svc', x: 2, y: 3, group: 'default' }, { id: 'pod', x: 2, y: 4, group: 'infra' }]), [
    'svc sits inside the fence of group infra.', 'gw sits inside the fence of group default.', 'gc sits inside the fence of group default.',
  ]);
  const pack = { grows: true, scenarios: [{ key: 'one', parts: [part('a', 1, 1, { group: 'g' }), part('b', 2, 1), part('c', 3, 1, { group: 'g' })], links: [{ id: 'l', from: 'a', to: 'c' }] }] };
  assert.deepEqual(canvasProblems(pack), ['one: b sits inside the fence of group g.']);
});

test('a blank has a path in every language that names where a value sits, and none in a script or a note', () => {
  for (const [lang, style] of [['YAML', 'yaml'], ['GitHub Actions', 'yaml'], ['values.yaml', 'yaml'], ['Playbook', 'yaml'], ['Template', 'yaml'], ['Compose', 'yaml'],
    ['JSON', 'json'], ['Dashboard JSON', 'json'], ['TOML', 'toml'], ['HCL', 'hcl'], ['Unit File', 'ini'], ['Git Config', 'ini'], ['postgresql.conf', 'ini'],
    ['Shell', null], ['Bash', null], ['Text', null], ['Description', null], ['kubectl Output', null], ['helm history', null], ['CI Log', null], ['Bucket Listing', null]]) {
    assert.equal(pathStyle(lang), style, lang);
  }
  assert.equal(pathStyle(undefined), 'yaml');
  const json = '{\n  "panels": [\n    { "title": "{{t}}", "targets": [ { "expr": "{{e}}" } ] }\n  ],\n  "refresh": {{r}},\n  "tags": ["{{loose}}"]\n}';
  assert.deepEqual(blankPaths(json, 'JSON'), { t: ['panels', 'title'], e: ['panels', 'targets', 'expr'], r: ['refresh'], loose: ['tags'] });
  assert.deepEqual(blankPaths('[{{top}}]\n"x"', 'JSON'), {});
  assert.deepEqual(blankPaths('[server]\nport = {{p}}\n[tool.uv]  # the tool\nindex.url = "{{i}}"\n[{{sec}}]\nk = {{k}}', 'TOML'), { p: ['server', 'port'], i: ['tool', 'uv', 'index', 'url'], k: ['tool', 'uv', 'k'] });
  assert.deepEqual(blankPaths('[Unit]\nAfter={{a}}\n[Service]\nExecStart=/usr/bin/x {{f}}\n{{whole}}\n', 'Unit File'), { a: ['Unit', 'After'], f: ['Service', 'ExecStart'] });
  assert.deepEqual(blankPaths('[remote "origin"]\n\turl = {{u}}', 'Git Config'), { u: ['remote', 'origin', 'url'] });
  const hcl = [
    'terraform {', '  required_providers {', '    local = {', '      source = "{{src}}"', '    }', '  }', '}',
    'resource "{{type}}" "motd" {', '  filename = "${path.module}/motd.txt"', '  content  = {{c}}', '}',
    'variable "region" {', '  default = {{d}}', '}', 'module "net" {', '  cidr = {{cidr}}', '}', '{{loose}}',
  ].join('\n');
  assert.deepEqual(blankPaths(hcl, 'HCL'), {
    src: ['terraform', 'required_providers', 'local', 'source'], c: ['\u2026.motd', 'content'], d: ['var.region', 'default'], cidr: ['module.net', 'cidr'],
  });
  assert.deepEqual(blankPaths('echo {{x}}\nkey: {{y}}', 'Shell'), {});
});

test('a fence label sits at the first corner of its fence that no line runs under and no mark covers', () => {
  assert.equal(segmentHits([0, 0], [10, 0], { l: 4, t: -1, r: 6, b: 1 }), true);
  assert.equal(segmentHits([0, 5], [10, 5], { l: 4, t: -1, r: 6, b: 1 }), false);
  assert.equal(segmentHits([0, 0], [3, 0], { l: 4, t: -1, r: 6, b: 1 }), false);
  assert.equal(segmentHits([5, -9], [5, 9], { l: 4, t: -1, r: 6, b: 1 }), true);
  assert.equal(segmentHits([0, 0], [0, 9], { l: 4, t: -1, r: 6, b: 1 }), false);
  assert.equal(segmentHits([0, 0], [10, 10], { l: 20, t: 20, r: 30, b: 30 }), false);
  const fence = { l: 0, t: 0, r: 300, b: 200 }, size = { w: 60, h: 16 };
  assert.deepEqual(labelSpot(fence, size), { edge: 'b', x: 224 });
  assert.deepEqual(labelSpot(fence, size, [], [], true), { edge: 't', x: 16 });
  // A line down through the bottom right: the label slides left along the bottom edge, clear of it.
  const down = [[[260, 100], [260, 260]]];
  const slid = labelSpot(fence, size, down);
  assert.equal(slid.edge, 'b');
  assert.ok(slid.x + 60 + 4 < 260);
  // A mark across the whole bottom edge: the top edge.
  assert.equal(labelSpot(fence, size, [], [{ l: -10, t: 190, r: 310, b: 210 }]).edge, 't');
  // Lines run along both edges: the label keeps its first place clear of marks, and covers the line.
  assert.deepEqual(labelSpot(fence, size, [[[-50, 0], [400, 0]], [[-50, 200], [400, 200]]]), { edge: 'b', x: 224 });
  // Marks over most of both edges: the label is cut to the widest clear stretch, 48 pixels or more.
  const cut = labelSpot(fence, { w: 200, h: 16 }, [], [{ l: 90, t: 190, r: 310, b: 210 }, { l: 60, t: -10, r: 310, b: 10 }], true);
  assert.deepEqual(cut, { edge: 'b', x: 16, w: 68 });
  // Marks over both edges entirely: the first choice stays.
  assert.deepEqual(labelSpot(fence, size, [], [{ l: -10, t: 190, r: 310, b: 210 }, { l: -10, t: -10, r: 310, b: 10 }]), { edge: 'b', x: 224 });
  // A line under the clear spots and a mark at the start: the first spot clear of the mark.
  assert.deepEqual(labelSpot({ l: 0, t: 0, r: 300, b: 200 }, size, [[[-50, 200], [400, 200]], [[-50, 0], [400, 0]]], [{ l: 200, t: 190, r: 300, b: 210 }]).edge, 'b');
  // A label that would leave the board, above a fence at its top edge, sits on the bottom edge instead.
  assert.equal(labelSpot({ l: 0, t: 2, r: 300, b: 200 }, size, [], [], true, { l: 0, t: 0, r: 300, b: 400 }).edge, 'b');
  // With no place inside the board at all, the first choice stays.
  assert.deepEqual(labelSpot(fence, size, [], [], true, { l: 1000, t: 1000, r: 1001, b: 1001 }), { edge: 't', x: 16 });
  // A label wider than its fence stays at the inset.
  assert.deepEqual(labelSpot({ l: 0, t: 0, r: 40, b: 40 }, size, [], [], true), { edge: 't', x: 16 });
});

test('a mark with no clear stretch sits where it covers the least of any card, near the middle', () => {
  // Two cards 24 pixels apart, a line through both centres: the mark goes in the gap.
  const cards = [{ l: 0, t: 0, r: 100, b: 50 }, { l: 124, t: 0, r: 224, b: 50 }];
  const line = [[50, 25], [174, 25]];
  const spot = markSpot(line, cards, [], [], 36, 30);
  assert.equal(spot.at[0], 112);
  // A mark that fits the gap takes the gap's middle as before.
  assert.equal(markSpot(line, cards, [], [], 36, 20).at[0], 112);
  // Two equal cover spots: the one nearer the middle wins over the first one found.
  const odd = markSpot([[0, 25], [30, 25]], [{ l: -100, t: 0, r: 100, b: 50 }], [], [], 36, 10);
  assert.equal(odd.at[0], 15);
  // A line with a bend that runs mostly under cards: the mark finds the open stretch at the bend.
  const bent = [[50, 25], [50, 80], [174, 80], [174, 25]];
  const wide = [{ l: 0, t: 0, r: 100, b: 70 }, { l: 124, t: 0, r: 224, b: 70 }, { l: 0, t: 90, r: 224, b: 140 }];
  const at = markSpot(bent, wide, [], [], 36, 20).at;
  assert.ok(at[1] > 70 && at[1] < 90, `${at}`);
  // Grown boxes that overlap in a narrow gap would count the middle twice; measured on the cards themselves, the middle wins.
  const grown = [{ l: 0, t: 0, r: 100, b: 61 }, { l: 0, t: 60, r: 100, b: 140 }];
  const real = [{ l: 0, t: 0, r: 100, b: 41 }, { l: 0, t: 80, r: 100, b: 140 }];
  assert.equal(markSpot([[50, 20], [50, 110]], grown, [], [], 36, 38, real).at[1], 60);
  // With no size the old answer stands: the middle of the line.
  assert.deepEqual(markSpot(line, cards, [], [], 36).at, [112, 25]);
});

test('a group fence can take a wider padding band, and a label with no clear edge sits inside it', () => {
  const [zone, infra] = fenceBoxes({ parts: FENCED, rects: BOXES, zone: 'Cluster', groupPad: 20 });
  assert.equal(infra.l, 100 - 20);
  assert.equal(zone.l, 100 - (15 + 20 + 2));
  // Something across both edges of a narrow fence, but not into it: inside its top band, at its whole width.
  const fence = { l: 0, t: 0, r: 160, b: 100 }, size = { w: 110, h: 16 };
  const edges = [{ l: -10, t: -10, r: 170, b: 0.5 }, { l: -10, t: 99.5, r: 170, b: 120 }];
  assert.deepEqual(labelSpot(fence, size, [], edges, true, null, 18), { edge: 'i', x: 8 });
  // Without a band to sit in, the label is not placed inside.
  assert.notEqual(labelSpot(fence, size, [], edges, true).edge, 'i');
  // Something inside the band too: no place inside.
  assert.notEqual(labelSpot(fence, size, [], [...edges, { l: 0, t: 0, r: 160, b: 18 }], true, null, 18).edge, 'i');
});
