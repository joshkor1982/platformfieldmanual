// Rules for the Builder games. A scenario is a set of parts (a Deployment, a
// Service, an HTTPRoute, a zone file and so on) and the connections between
// them. A connection works only when the values in the parts' config agree, the
// way the real system decides it: a Service finds pods by label, an HTTPRoute
// finds a Service by name.
//
// This file holds no page code, so the tests can run it without a browser.

// The value a player set for a field, written "part.field" (for example "svc.selector").
export const valueOf = (values, ref) => values[ref] ?? '';

// One connection's state:
//   missing  a part it needs is not on the board yet
//   unset    a value it reads is still empty
//   bad      the values disagree; `why` is what a real cluster reports, and
//            `err` the tool's own error line when the rule gives one
//   ok       the connection works
export function linkState(link, placed, values) {
  const parts = [link.from, link.to, ...(link.needs ?? [])];
  const absent = parts.find((id) => !placed.has(id));
  if (absent) return { state: 'missing', why: 'A part this connection needs is not in the cluster yet.', part: absent };
  const get = (ref) => valueOf(values, ref);
  for (const rule of link.rules) {
    if (rule.uses.some((ref) => get(ref) === '')) return { state: 'unset', why: 'Fill in the empty values in the YAML.' };
    if (!rule.test(get)) {
      const why = typeof rule.why === 'function' ? rule.why(get) : rule.why;
      // A rule may carry the tool's own error line (`err`), printed before the why.
      return rule.err === undefined ? { state: 'bad', why } : { state: 'bad', why, err: rule.err };
    }
  }
  return { state: 'ok', why: link.ok };
}

// Every connection's state, by connection id.
export function evaluate(scenario, placed, values) {
  const out = {};
  for (const link of scenario.links) out[link.id] = linkState(link, placed, values);
  return out;
}

// Follow the request along the scenario's route. It stops at the first
// connection that does not work and reports why.
export function trace(scenario, placed, values) {
  const states = evaluate(scenario, placed, values);
  const walked = [];
  for (const id of scenario.route) {
    walked.push(id);
    if (states[id].state !== 'ok') return { done: false, walked, stoppedAt: id, why: states[id].why, state: states[id].state };
  }
  return { done: true, walked, why: scenario.success };
}

// A scenario is solved when every connection works, not only the request's route:
// a locked door that should be locked counts too.
export const solved = (scenario, placed, values) =>
  Object.values(evaluate(scenario, placed, values)).every((s) => s.state === 'ok');

// The fields of a part, in the order they appear in its YAML.
export const fieldsOf = (part) => [...part.yaml.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);

// The starting values: empty for every field the player fills in. A part that
// arrives finished from an earlier scenario brings its values with it.
export function startValues(scenario) {
  const values = {};
  for (const part of scenario.parts) {
    for (const key of fieldsOf(part)) values[`${part.id}.${key}`] = part.given?.[key] ?? '';
  }
  return values;
}

// The parts that start on the board: the ones the player does not place.
export const startPlaced = (scenario) => new Set(scenario.parts.filter((p) => p.fixed).map((p) => p.id));

// A wildcard certificate name covers exactly one label: *.example.com covers
// shop.example.com and not example.com or a.shop.example.com. DNS names ignore
// case, so the comparison does too.
export function certCovers(name, host) {
  const want = name.toLowerCase();
  const have = host.toLowerCase();
  if (want === have) return true;
  if (!want.startsWith('*.')) return false;
  const rest = want.slice(1);
  return have.endsWith(rest) && have.length > rest.length && !have.slice(0, -rest.length).includes('.');
}
