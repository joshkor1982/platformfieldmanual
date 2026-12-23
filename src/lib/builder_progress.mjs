// A player's progress through the Builder packs, kept in the browser's
// localStorage under one key per pack, and the scoring that goes with it.
//
// One pack's record:
//   solved  scenario key -> best stars, 1 to 3
//   misses  scenario key -> mistakes in the attempt under way
//   drafts  scenario key -> the half-built board: { placed: [part ids], values: { ref: value } }
//   last    the scenario played last, and `at`, when (ms since 1970)
//
// A mistake is a value that breaks a connection, or a send that stops at a
// broken one. Three stars for none, two for one or two, one for more.
//
// This file holds no page code, so the tests can run it without a browser.
import { evaluate, fieldsOf, startPlaced, startValues } from './cluster_game.mjs';

export const storeKey = (pack) => `pfm-builder-${pack}`;
// The first Builder kept a list of solved scenario keys under its own name.
export const LEGACY = { kubernetes: 'pfm-cluster-builder' };

export const blank = () => ({ solved: {}, misses: {}, drafts: {}, last: '', at: 0 });

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const count = (v) => Number.isInteger(v) && v >= 0;

// A record read back from storage, with anything malformed dropped.
export function parseProgress(text) {
  const out = blank();
  let raw;
  try { raw = JSON.parse(text ?? 'null'); } catch { return out; }
  if (!isObject(raw)) return out;
  for (const [k, v] of Object.entries(isObject(raw.solved) ? raw.solved : {})) if (Number.isInteger(v) && v >= 1 && v <= 3) out.solved[k] = v;
  for (const [k, v] of Object.entries(isObject(raw.misses) ? raw.misses : {})) if (count(v)) out.misses[k] = v;
  for (const [k, v] of Object.entries(isObject(raw.drafts) ? raw.drafts : {})) {
    if (!isObject(v) || !Array.isArray(v.placed) || !isObject(v.values)) continue;
    const values = Object.fromEntries(Object.entries(v.values).filter(([, x]) => typeof x === 'string'));
    out.drafts[k] = { placed: v.placed.filter((id) => typeof id === 'string'), values };
  }
  if (typeof raw.last === 'string') out.last = raw.last;
  if (count(raw.at)) out.at = raw.at;
  return out;
}

const tryGet = (store, key) => { try { return store.getItem(key); } catch { return null; } };

// Save a pack's record. False when the browser refuses (storage full or off).
export function writeProgress(store, pack, prog) {
  try { store.setItem(storeKey(pack), JSON.stringify(prog)); return true; } catch { return false; }
}

// Read a pack's record, folding in the first Builder's list once and then
// removing it. A scenario solved before stars existed keeps three.
export function readProgress(store, pack) {
  const prog = parseProgress(tryGet(store, storeKey(pack)));
  const old = LEGACY[pack] && tryGet(store, LEGACY[pack]);
  if (old == null) return prog;
  let list = [];
  try { list = JSON.parse(old); } catch { /* unreadable: nothing to fold in */ }
  if (Array.isArray(list)) for (const k of list) if (typeof k === 'string' && !prog.solved[k]) prog.solved[k] = 3;
  if (writeProgress(store, pack, prog)) {
    try { store.removeItem(LEGACY[pack]); } catch { /* it stays, and folds in again next time */ }
  }
  return prog;
}

export const starsFor = (misses) => (misses <= 0 ? 3 : misses <= 2 ? 2 : 1);

export function addMiss(prog, scen) {
  prog.misses[scen] = (prog.misses[scen] ?? 0) + 1;
  return prog.misses[scen];
}

// Record a solve: the stars this attempt earned, the best so far, and whether
// it is the first time. The attempt's mistakes and board are cleared.
export function recordSolve(prog, scen) {
  const stars = starsFor(prog.misses[scen] ?? 0);
  const before = prog.solved[scen];
  prog.solved[scen] = Math.max(before ?? 0, stars);
  delete prog.misses[scen];
  delete prog.drafts[scen];
  return { stars, best: prog.solved[scen], first: before === undefined };
}

// How far a player is through a pack, given its scenario keys in order.
export function packSummary(prog, keys) {
  const solved = keys.filter((k) => prog.solved[k]).length;
  const stars = keys.reduce((sum, k) => sum + (prog.solved[k] ?? 0), 0);
  const busy = keys.some((k) => prog.drafts[k] || prog.misses[k]);
  return { solved, total: keys.length, stars, max: keys.length * 3, complete: keys.length > 0 && solved === keys.length, started: solved > 0 || busy };
}

// The pack to play after this one: the next one in order that is not complete,
// going round to the start; failing that, simply the next one. `packs` is the
// ordered list of { key, scenarios: [keys] }, and `progress(key)` reads a record.
export function nextPack(packs, current, progress) {
  const at = packs.findIndex((p) => p.key === current);
  const others = [...packs.slice(at + 1), ...packs.slice(0, Math.max(at, 0))].filter((p) => p.key !== current);
  return others.find((p) => !packSummary(progress(p.key), p.scenarios).complete) ?? others[0] ?? null;
}

// ---------- The board in progress ----------

const partOf = (scenario, ref) => scenario.parts.find((p) => p.id === ref.split('.')[0]);
// A blank the player fills in: a field in the part's config that is not given.
function editable(scenario, ref) {
  const part = partOf(scenario, ref), field = ref.split('.')[1];
  return Boolean(part) && fieldsOf(part).includes(field) && !(part.given && field in part.given);
}

// Keep what the player did on the board: the parts they placed and the values
// they chose. An empty board leaves no draft.
export function saveDraft(prog, scenario, placed, values) {
  const fixed = startPlaced(scenario);
  const ids = scenario.parts.map((p) => p.id).filter((id) => placed.has(id) && !fixed.has(id));
  const chosen = Object.fromEntries(Object.entries(values).filter(([ref, v]) => v !== '' && editable(scenario, ref)));
  if (!ids.length && !Object.keys(chosen).length) delete prog.drafts[scenario.key];
  else prog.drafts[scenario.key] = { placed: ids, values: chosen };
}

// The board a draft describes, trusting only parts and values the scenario
// still has: a scenario edited since the draft was saved starts clean where
// it changed. `any` says whether the draft brought anything back.
export function restoreDraft(scenario, draft) {
  const placed = startPlaced(scenario), values = startValues(scenario);
  let any = false;
  if (!draft) return { placed, values, any };
  for (const id of draft.placed) {
    const part = scenario.parts.find((p) => p.id === id);
    if (part && !part.fixed) { placed.add(id); any = true; }
  }
  for (const [ref, value] of Object.entries(draft.values)) {
    if (!editable(scenario, ref)) continue;
    if (!(partOf(scenario, ref).options?.[ref.split('.')[1]] ?? []).includes(value)) continue;
    values[ref] = value;
    any = true;
  }
  return { placed, values, any };
}

// ---------- Mistakes and hints ----------

const usesRef = (link, ref) => link.rules.some((r) => r.uses.includes(ref));

// Is this value wrong? Put it into the finished board and see whether every
// connection that reads it still works. A second right answer (an alias, or
// a named port for a number) counts as right.
export function wrongPick(scenario, ref, value) {
  const placed = new Set(scenario.parts.map((p) => p.id));
  const states = evaluate(scenario, placed, { ...startValues(scenario), ...scenario.solution, [ref]: value });
  return scenario.links.some((l) => usesRef(l, ref) && states[l.id].state !== 'ok');
}

// What changing one value (`ref`, from the board `before` to `after`) costs:
// one mistake when a line turns red and a wrong value is behind it, or when
// the new value is itself wrong and its line stays red. A right value never
// costs; it may still reveal an earlier wrong one, and that one costs.
export function pickCost(scenario, placed, before, after, ref) {
  const was = evaluate(scenario, placed, before), now = evaluate(scenario, placed, after);
  const get = (r) => after[r] ?? '';
  const wrong = (r) => editable(scenario, r) && get(r) !== '' && wrongPick(scenario, r, get(r));
  for (const link of scenario.links) {
    if (now[link.id].state !== 'bad') continue;
    const rule = link.rules.find((r) => !r.test(get));
    if (was[link.id].state !== 'bad' ? rule.uses.some(wrong) : rule.uses.includes(ref) && wrong(ref)) return 1;
  }
  return 0;
}

// The first connection, in `order` (link ids), that still needs work, and what
// to look at, without the answer: the part to place, the blanks to fill, or
// the values that break it. Null when every connection works.
export function hintFor(scenario, placed, values, order) {
  const states = evaluate(scenario, placed, values);
  const get = (ref) => values[ref] ?? '';
  for (const id of order) {
    const link = scenario.links.find((l) => l.id === id), st = states[id];
    if (!link || st.state === 'ok') continue;
    if (st.state === 'missing') return { link: id, state: 'missing', part: st.part, refs: [] };
    if (st.state === 'unset') {
      const rule = link.rules.find((r) => r.uses.some((ref) => get(ref) === ''));
      return { link: id, state: 'unset', refs: rule.uses.filter((ref) => get(ref) === '') };
    }
    const rule = link.rules.find((r) => !r.test(get));
    const wrong = rule.uses.filter((ref) => editable(scenario, ref) && wrongPick(scenario, ref, get(ref)));
    return { link: id, state: 'bad', refs: wrong.length ? wrong : rule.uses.filter((ref) => editable(scenario, ref)) };
  }
  return null;
}

// ---------- The packs themselves ----------

// The packs found by a glob of src/data/builders, in order: modules whose PACK
// has a key, a title and scenarios. A file mid-edit that exports nothing
// usable is left out rather than breaking the page.
export function collectPacks(modules) {
  return Object.values(modules)
    .map((m) => m?.PACK)
    .filter((p) => p && typeof p.key === 'string' && typeof p.title === 'string' && Array.isArray(p.scenarios) && p.scenarios.length > 0)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.key.localeCompare(b.key));
}

// What the hub and the pages need to know about a pack, as plain data.
export const packInfo = (pack) => ({
  key: pack.key, title: pack.title, blurb: pack.blurb ?? '', topics: pack.topics ?? [],
  scenarios: pack.scenarios.map((s) => s.key), titles: pack.scenarios.map((s) => s.title),
});
