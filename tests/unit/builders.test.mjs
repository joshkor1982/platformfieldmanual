// Cluster Builder: every scenario can be solved, every rule can fail with a
// real reason, and the data agrees with itself and with the docs it links to.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  certCovers, evaluate, fieldsOf, linkState, solved, startPlaced, startValues, trace, valueOf,
} from '../../src/lib/cluster_game.mjs';
import { canvasProblems, groupProblems, keyOf, packPlaces, settledFor } from '../../src/lib/builder_canvas.mjs';
import { routeLinks } from '../../src/lib/builder_route.mjs';

// Every file in src/data/builders is one pack of scenarios. The tests find the
// packs themselves, so a new pack is tested the moment its file exists.
const DIR = 'src/data/builders';
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.mjs')).sort();
const PACKS = await Promise.all(FILES.map(async (file) => ({ file, ...(await import(`../../${DIR}/${file}`)).PACK })));

// The line icons the page can draw. A part names one with `icon`, or its
// `kind` in lower case is one of these.
export const ICONS = ['pod', 'deployment', 'service', 'ingress', 'load balancer', 'secret', 'configmap', 'networkpolicy', 'job', 'browser',
  'identity provider', 'user', 'laptop', 'terminal', 'server', 'cloud', 'globe', 'dns', 'record', 'router', 'firewall', 'subnet', 'gateway',
  'certificate', 'key', 'lock', 'shield', 'file', 'package', 'registry', 'repo', 'pipeline', 'runner', 'disk', 'database', 'role', 'clock',
  'chart', 'bell', 'queue', 'container', 'image', 'node', 'namespace'];

const DASHES = /[\u2013\u2014]/;
const allPlaced = (s) => new Set(s.parts.map((p) => p.id));
const solutionValues = (s) => ({ ...startValues(s), ...s.solution });
const partOf = (s, ref) => s.parts.find((p) => p.id === ref.split('.')[0]);
const fieldOf = (ref) => ref.split('.')[1];
const isGiven = (s, ref) => partOf(s, ref)?.given?.[fieldOf(ref)] !== undefined;
const refsOf = (s) => s.parts.flatMap((p) => fieldsOf(p).map((f) => `${p.id}.${f}`));
const editable = (s) => refsOf(s).filter((ref) => !isGiven(s, ref));
const usesOf = (link) => link.rules.flatMap((r) => r.uses);
const choices = (s, ref) => (isGiven(s, ref) ? [partOf(s, ref).given[fieldOf(ref)]] : partOf(s, ref).options[fieldOf(ref)]);
const whyOf = (rule, get) => (typeof rule.why === 'function' ? rule.why(get) : rule.why);
// The label of a scenario's fence: its zone, or the cluster when it names none, as the page draws it.
const zoneLabel = (s) => s.zone ?? 'Cluster';

// Every combination of the choices for a list of fields.
function* combos(s, refs) {
  if (refs.length === 0) { yield {}; return; }
  const [first, ...rest] = refs;
  for (const value of choices(s, first)) {
    for (const tail of combos(s, rest)) yield { [first]: value, ...tail };
  }
}

test('every pack says what it is', () => {
  assert.ok(PACKS.length > 0);
  assert.equal(new Set(PACKS.map((p) => p.key)).size, PACKS.length);
  assert.equal(new Set(PACKS.map((p) => p.order)).size, PACKS.length, 'two packs share an order');
  for (const pack of PACKS) {
    assert.equal(`${pack.key}.mjs`, pack.file, 'the file is named after the pack key');
    assert.match(pack.key, /^[a-z][a-z0-9_]*$/);
    assert.match(pack.title, /^[A-Z]/);
    assert.ok(pack.blurb.length > 20 && pack.blurb.length <= 110, `${pack.key} blurb length`);
    assert.ok(Number.isInteger(pack.order));
    assert.ok(pack.topics.length > 0);
    for (const slug of pack.topics) assert.ok(existsSync(`src/content/docs/docs/${slug}.md`), `${pack.key} topic ${slug}`);
    assert.ok(pack.scenarios.length >= 4 && pack.scenarios.length <= 10, `${pack.key} has ${pack.scenarios.length} scenarios`);
    assert.equal(new Set(pack.scenarios.map((s) => s.key)).size, pack.scenarios.length);
  }
});

for (const pack of PACKS) for (const s of pack.scenarios) {
  const id = `${pack.key}/${s.key}`;

  test(`${id}: the solution makes every connection work`, () => {
    const placed = allPlaced(s);
    const values = solutionValues(s);
    for (const [id, state] of Object.entries(evaluate(s, placed, values))) {
      assert.equal(state.state, 'ok', `${id}: ${state.why}`);
      assert.equal(state.why, s.links.find((l) => l.id === id).ok);
    }
    const run = trace(s, placed, values);
    assert.equal(run.done, true);
    assert.deepEqual(run.walked, s.route);
    assert.equal(run.why, s.success);
    assert.equal(solved(s, placed, values), true);
  });

  test(`${id}: with start values only fully given connections work`, () => {
    const placed = allPlaced(s);
    const values = startValues(s);
    for (const link of s.links) {
      const state = linkState(link, placed, values);
      const allGiven = usesOf(link).every((ref) => isGiven(s, ref));
      assert.equal(state.state, allGiven ? 'ok' : 'unset', link.id);
    }
    assert.equal(trace(s, placed, values).done, false);
    assert.equal(solved(s, placed, values), false);
  });

  test(`${id}: a connection to a part not on the board is missing`, () => {
    const values = solutionValues(s);
    const fixed = startPlaced(s);
    assert.deepEqual([...fixed].sort(), s.parts.filter((p) => p.fixed).map((p) => p.id).sort());
    for (const part of s.parts.filter((p) => !p.fixed)) {
      const placed = allPlaced(s);
      placed.delete(part.id);
      const touching = s.links.filter((l) => [l.from, l.to, ...(l.needs ?? [])].includes(part.id));
      assert.ok(touching.length > 0, `${part.id} joins no connection`);
      for (const link of touching) {
        const state = linkState(link, placed, values);
        assert.equal(state.state, 'missing', link.id);
        assert.equal(state.part, part.id);
      }
      assert.equal(solved(s, placed, values), false);
    }
  });

  test(`${id}: an empty value leaves its connections unset`, () => {
    for (const ref of editable(s)) {
      const values = { ...solutionValues(s), [ref]: '' };
      const users = s.links.filter((l) => usesOf(l).includes(ref));
      assert.ok(users.length > 0, `${ref} matters to no rule`);
      for (const link of users) assert.equal(linkState(link, allPlaced(s), values).state, 'unset', `${link.id} ${ref}`);
    }
  });

  // A rule that reads only values carried over from an earlier scenario cannot
  // fail here; the earlier scenario, where those values are editable, tests it.
  test(`${id}: every rule can fail, and says why in plain text`, () => {
    const placed = allPlaced(s);
    for (const link of s.links) {
      link.rules.forEach((rule, n) => {
        if (rule.uses.every((ref) => isGiven(s, ref))) return;
        let reached = false;
        for (const combo of combos(s, rule.uses)) {
          const values = { ...solutionValues(s), ...combo };
          const get = (ref) => valueOf(values, ref);
          if (rule.test(get)) continue;
          const state = linkState(link, placed, values);
          assert.equal(state.state, 'bad', `${link.id} rule ${n} ${JSON.stringify(combo)}`);
          assert.equal(typeof state.why, 'string');
          assert.ok(state.why.length > 0);
          assert.doesNotMatch(state.why, DASHES);
          if (state.why === whyOf(rule, get)) reached = true;
        }
        assert.ok(reached, `${link.id} rule ${n} never fails on its own`);
      });
    }
  });

  test(`${id}: a broken connection stops the trace there`, () => {
    const link = s.links.find((l) => s.route.includes(l.id) && l.rules.some((r) => r.uses.some((ref) => !isGiven(s, ref))));
    const rule = link.rules.find((r) => r.uses.every((ref) => !isGiven(s, ref)));
    const combo = [...combos(s, rule.uses)].find((c) => {
      const values = { ...solutionValues(s), ...c };
      return linkState(link, allPlaced(s), values).state === 'bad';
    });
    const values = { ...solutionValues(s), ...combo };
    const run = trace(s, allPlaced(s), values);
    assert.equal(run.done, false);
    assert.equal(run.state, 'bad');
    assert.equal(run.stoppedAt, run.walked.at(-1));
    assert.equal(run.why, evaluate(s, allPlaced(s), values)[run.stoppedAt].why);
  });

  test(`${id}: every reference names a real part and field`, () => {
    const refs = new Set(refsOf(s));
    const ids = s.parts.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    const linkIds = s.links.map((l) => l.id);
    assert.equal(new Set(linkIds).size, linkIds.length);
    for (const link of s.links) {
      for (const id of [link.from, link.to, ...(link.needs ?? [])]) assert.ok(ids.includes(id), `${link.id} -> ${id}`);
      for (const ref of usesOf(link)) assert.ok(refs.has(ref), `${link.id} uses ${ref}`);
    }
    for (const ref of Object.keys(s.solution)) assert.ok(refs.has(ref), `solution ${ref}`);
    assert.deepEqual(Object.keys(s.solution).sort(), editable(s).sort());
    for (const id of s.route) assert.ok(linkIds.includes(id), `route ${id}`);
  });

  test(`${id}: every field has choices that include the answer`, () => {
    for (const part of s.parts) {
      const fields = fieldsOf(part);
      for (const key of Object.keys(part.options)) assert.ok(fields.includes(key), `${part.id}.${key} is not in the YAML`);
      for (const key of Object.keys(part.given ?? {})) assert.ok(fields.includes(key), `${part.id}.${key} given but not in the YAML`);
      for (const key of fields) {
        const ref = `${part.id}.${key}`;
        if (isGiven(s, ref)) continue;
        const list = part.options[key];
        assert.ok(Array.isArray(list) && list.length >= 2, `${ref} needs at least two choices`);
        assert.equal(new Set(list).size, list.length, `${ref} repeats a choice`);
        assert.ok(list.includes(s.solution[ref]), `${ref} choices lack ${s.solution[ref]}`);
      }
    }
  });

  test(`${id}: every editable field matters to a rule`, () => {
    const used = new Set(s.links.flatMap(usesOf));
    for (const ref of editable(s)) assert.ok(used.has(ref), `${ref} is a decoy`);
  });

  test(`${id}: learn links point at real docs`, () => {
    assert.ok(s.learn.length > 0);
    for (const { label, href } of s.learn) {
      assert.ok(label.length > 0);
      const slug = href.match(/^\/docs\/([a-z0-9_]+)\/$/)?.[1];
      assert.ok(slug, href);
      assert.ok(existsSync(`src/content/docs/docs/${slug}.md`), href);
    }
  });

  test(`${id}: no two parts share a place on the board`, () => {
    const spots = s.parts.map((p) => `${p.x},${p.y}`);
    assert.equal(new Set(spots).size, spots.length);
  });

  test(`${id}: the title states the subject in Title Case`, () => {
    assert.doesNotMatch(s.title, /\?/);
    for (const word of s.title.split(' ')) {
      if (['a', 'an', 'and', 'the', 'it', 'in', 'of', 'to', 'for', 'on', 'or', 'by', 'at', 'as'].includes(word)) continue;
      assert.match(word, /^[A-Z]/, word);
    }
  });

  test(`${id}: every part has an icon the page can draw, and the briefing is complete`, () => {
    for (const part of s.parts) {
      const name = part.icon ?? String(part.kind).toLowerCase();
      assert.ok(ICONS.includes(name), `${part.id}: no icon named ${name}`);
      assert.ok(Number.isInteger(part.x) && Number.isInteger(part.y), `${part.id} place`);
    }
    for (const key of ['goal', 'story', 'success']) assert.ok(typeof s[key] === 'string' && s[key].length > 0, key);
    assert.ok(Array.isArray(s.facts) && s.facts.length > 0);
    for (const key of ['verb', 'output', 'lang']) if (s[key] !== undefined) assert.ok(s[key].length > 0 && s[key].length <= 24, key);
    // A phone folds the board to two columns that pan; a growing pack's stage may hold one more part.
    assert.ok(s.parts.length <= (pack.grows ? 9 : 8), 'too many parts for a phone');
    // A growing pack shares one canvas across its story, so it may use up to five rows.
    const rows = pack.grows ? 5 : 3;
    for (const part of s.parts) assert.ok(part.x >= 1 && part.x <= 5 && part.y >= 1 && part.y <= rows, `${part.id}: the board is 5 columns (x 1 to 5) by ${rows} rows (y 1 to ${rows})`);
    if (s.zone !== undefined) assert.ok(typeof s.zone === 'string' && s.zone.length <= 24, 'zone');
  });

  // Optional fields the terminal and the canvas read. See the comment at the top
  // of src/lib/builder_terminal.mjs and the fences in src/lib/builder_canvas.mjs.
  test(`${id}: the terminal's command, output and errors, and the canvas groups, are well formed when present`, () => {
    const lines = (v) => (Array.isArray(v) ? v : [v]);
    const isText = (v) => typeof v === 'string' && v.length > 0;
    if (s.command !== undefined) {
      assert.ok(isText(s.command) || (Array.isArray(s.command) && s.command.length > 0 && s.command.every(isText)), 'command is a string or a list of strings');
      for (const line of lines(s.command).flatMap((l) => l.split('\n'))) {
        assert.doesNotMatch(line, /^\s*#/, `command line ${line} is a comment, not a command`);
        assert.doesNotMatch(line, DASHES);
        for (const m of line.matchAll(/\{\{([\w.]+)\}\}/g)) {
          assert.match(m[1], /^\w+\.\w+$/, `${m[0]}: a command names a blank as {{part.field}}`);
          assert.ok(refsOf(s).includes(m[1]), `${m[0]} names no blank`);
        }
      }
    }
    if (s.stdout !== undefined) {
      assert.ok(Array.isArray(s.stdout) && s.stdout.every((l) => typeof l === 'string'), 'stdout is a list of strings');
      for (const l of s.stdout) assert.doesNotMatch(l, DASHES);
    }
    for (const link of s.links) for (const rule of link.rules) {
      if (rule.err === undefined) continue;
      assert.ok(isText(rule.err) || (Array.isArray(rule.err) && rule.err.length > 0 && rule.err.every(isText)), `${link.id}: err is a string or a list of strings`);
      for (const l of lines(rule.err)) assert.doesNotMatch(l, DASHES);
    }
    for (const part of s.parts) {
      if (part.display !== undefined) {
        assert.ok(isText(part.display) && part.display.length <= 16 && part.display !== part.name, `${part.id}: display is a short name of 16 characters or fewer`);
        assert.ok(part.name.length > part.display.length, `${part.id}: display is shorter than the real name`);
      }
      if (part.group === undefined) continue;
      assert.ok(isText(part.group) && part.group.length <= 24, `${part.id}: group is a short name`);
      assert.ok(!part.outside, `${part.id}: a part outside the zone has no group`);
      assert.ok(zoneLabel(s), `${part.id}: a group sits inside a zone`);
    }
    assert.deepEqual(groupProblems(s.parts), [], 'a group is one block of places');
  });
}

test('every rule is editable in at least one scenario of its pack', () => {
  // Shared connections are built fresh in each scenario, so match them by id and position.
  for (const pack of PACKS) {
    const editableRules = new Set();
    for (const s of pack.scenarios) {
      for (const link of s.links) {
        link.rules.forEach((rule, n) => { if (rule.uses.some((ref) => !isGiven(s, ref))) editableRules.add(`${link.id}#${n}`); });
      }
    }
    for (const s of pack.scenarios) {
      for (const link of s.links) link.rules.forEach((_, n) => assert.ok(editableRules.has(`${link.id}#${n}`), `${pack.key}/${s.key} ${link.id} rule ${n}`));
    }
  }
});

test('every scenario adds parts the player places', () => {
  for (const pack of PACKS) for (const s of pack.scenarios) assert.ok(s.parts.some((p) => !p.fixed), `${pack.key}/${s.key}`);
});

test('a wildcard certificate covers exactly one label', () => {
  assert.equal(certCovers('shop.example.com', 'shop.example.com'), true);
  assert.equal(certCovers('Shop.Example.com', 'shop.example.com'), true);
  assert.equal(certCovers('*.example.com', 'shop.example.com'), true);
  assert.equal(certCovers('*.example.com', 'example.com'), false);
  assert.equal(certCovers('*.example.com', 'a.shop.example.com'), false);
  assert.equal(certCovers('*.example.com', '.example.com'), false);
  assert.equal(certCovers('*.shop.example.com', 'shop.example.com'), false);
  assert.equal(certCovers('example.com', 'shop.example.com'), false);
  assert.equal(certCovers('*.example.com', 'shop.example.org'), false);
});

test('a value nobody set reads as empty', () => {
  assert.equal(valueOf({}, 'svc.port'), '');
  assert.equal(valueOf({ 'svc.port': '80' }, 'svc.port'), '80');
});

test('fields come back in YAML order and given values fill in', () => {
  const part = { id: 'p', yaml: 'a: {{one}}\nb: {{two}}', given: { two: '2' }, options: { one: ['1'] } };
  assert.deepEqual(fieldsOf(part), ['one', 'two']);
  assert.deepEqual(startValues({ parts: [part] }), { 'p.one': '', 'p.two': '2' });
});

// Names that are part of how the internet or Kubernetes works, not somebody's website.
const ALLOWED = /(^|\.)(k8s\.io|kubernetes\.io|monitoring\.coreos\.com|envoyproxy\.io|longhorn\.io|csi\.ceph\.com|ghcr\.io|githubusercontent\.com|github\.com|cert-manager\.io|kyverno\.io|sigstore\.dev|argoproj\.io|fluxcd\.io|external-secrets\.io|docker\.io|registry\.terraform\.io|releases\.hashicorp\.com|root-servers\.net|gtld-servers\.net|example\.(com|net|org))$/;

test('the scenario text uses no long dashes and no real domains', () => {
  for (const pack of PACKS) {
    const source = readFileSync(`${DIR}/${pack.file}`, 'utf8');
    assert.doesNotMatch(source, DASHES, pack.file);
    for (const [domain] of source.matchAll(/[a-z0-9.-]+\.(?:com|net|org|io|dev)\b/gi)) assert.match(domain.toLowerCase(), ALLOWED, `${pack.file}: ${domain}`);
    assert.doesNotMatch(JSON.stringify(pack), DASHES, pack.file);
  }
});

// A pack can opt in to a canvas that grows: its scenarios tell one story, and
// each keeps what the earlier ones built. Its parts then hold one place each.
test('a growing pack keeps every part in one place, and every settled line can be drawn', () => {
  for (const pack of PACKS) {
    assert.ok(pack.grows === undefined || typeof pack.grows === 'boolean', `${pack.key}: grows is true or false`);
    for (const scenario of pack.scenarios) {
      for (const p of scenario.parts) {
        if (p.as === undefined) continue;
        assert.ok(pack.grows, `${pack.key}/${scenario.key}: ${p.id} names a shared part, and only a growing pack shares parts`);
        assert.match(p.as, /^[a-z][a-z0-9_]*$/);
      }
    }
    if (!pack.grows) continue;
    assert.deepEqual(canvasProblems(pack), [], pack.key);
    pack.scenarios.forEach((scenario, i) => {
      const extra = settledFor(pack, i);
      const all = [...scenario.parts, ...extra.parts];
      const at = packPlaces(all);
      const cols = Math.max(...Object.values(at).map((c) => c.x)), rows = Math.max(...Object.values(at).map((c) => c.y));
      const cells = Object.fromEntries(Object.entries(at).map(([id, { x, y }]) => [id, { c: x, r: y }]));
      const links = [...scenario.links, ...extra.links];
      const routes = routeLinks({ cols, rows, cells, links });
      for (const link of links) assert.ok(routes[link.id], `${pack.key}/${scenario.key}: ${link.id} has a route`);
      // The board grows: each scenario shows at least as many parts as the one before.
      if (i) assert.ok(all.length >= pack.scenarios[i - 1].parts.length, `${pack.key}/${scenario.key} shows less than before`);
      for (const p of extra.parts) assert.ok(!scenario.parts.some((q) => keyOf(q) === p.id), `${p.id} is drawn twice`);
    });
  }
  assert.ok(PACKS.some((p) => p.grows), 'at least one pack grows its canvas');
});

test('a pack\'s group labels are short and name groups it uses', () => {
  for (const pack of PACKS) {
    if (pack.groupLabels === undefined) continue;
    assert.equal(typeof pack.groupLabels, 'object', pack.key);
    const groups = new Set(pack.scenarios.flatMap((s) => s.parts.map((p) => p.group)).filter(Boolean));
    for (const [group, label] of Object.entries(pack.groupLabels)) {
      assert.ok(groups.has(group), `${pack.key}: groupLabels names ${group}, which no part uses`);
      assert.ok(typeof label === 'string' && label.length > 0 && label.length <= 16 && label.length < group.length, `${pack.key}: the label of ${group} is short`);
    }
  }
});

test('no part name is just its kind again, so a card never reads "Shell shell" or "Laptop laptop"', () => {
  const word = (s) => String(s).toLowerCase().trim();
  for (const pack of PACKS) for (const s of pack.scenarios) for (const p of s.parts) {
    const kind = word(p.kind), name = word(p.display ?? p.name);
    const hit = name === kind || name.startsWith(`${kind} `) || (p.kind === 'Terminal' && /(^| )(shell|terminal)( |$)/.test(name));
    assert.ok(!hit, `${pack.key}/${s.key}: part "${p.name}" only repeats its kind "${p.kind}"; name what it is, for example a host name`);
  }
});
