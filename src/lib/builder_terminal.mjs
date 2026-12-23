// The terminal a Builder shows for a scenario: the command its prompt types,
// and the lines a run prints. Everything here comes from text the pack holds.
// Nothing is made up: when a pack holds no runnable command, the terminal
// prints no command line at all and shows only its state word.
//
// Pack fields the terminal and the board read (all optional):
//
//   scenario.command  The exact command line, or lines, the scenario runs: a
//                     string (lines split on newlines) or an array of strings.
//                     A line that ends in a backslash carries on to the next.
//                     A blank the learner fills shows as {{part.field}}, the
//                     same reference a rule's `uses` names. Never starts with #.
//   scenario.stdout   An array of strings: what the tool prints, word for word,
//                     when the run succeeds. Printed before the success text.
//   rule.err          On a link rule: the tool's own error line, or an array of
//                     lines, word for word, printed in red when that rule fails.
//                     The rule's `why` still prints after it, as a # comment.
//
//   part.display      A short name for the board (cards, keys, the Files list,
//                     messages), 16 characters or fewer, when the real name is
//                     long: envoy-shop for envoy-infra-shop-c26d6b43. The real
//                     name stays in the part's file, in the terminal's output
//                     and in the card's hover text.
//   pack.groupLabels  A map from a group (a namespace) to a shorter fence
//                     label, 16 characters or fewer: { 'envoy-gateway-system':
//                     'envoy-gateway' }. The full name is the label's hover text.
//
// When `command` is absent the command comes from the pack's parts: a shell,
// crontab or CI step on the route, the request a client part makes, a script
// run by its file name, the verb (Run git commit) or the result's name
// (argocd app get). A success or a why always prints as # comment lines, kept
// apart from what the tool prints.
//
// This file holds no page code, so the tests can run it without a browser.

const TOKEN = /\{\{([\w.]+)\}\}/g;

// The language a part's config is written in, as the page reads it.
const langOf = (scenario, part) => part.lang || scenario.lang || 'YAML';

// A scenario plays in a terminal when it runs something: one of its parts is a
// Terminal, its verb starts with Run, or its result is a terminal, a log or a
// tool's output (named so, or named in lowercase as a file or a command is,
// such as backup.log or argocd app get). The rest, such as a review result or
// an address plan, keep the plain response panel.
export function runsInTerminal(scenario) {
  if (scenario.parts.some((p) => p.kind === 'Terminal')) return true;
  if (/^Run\b/.test(scenario.verb ?? '')) return true;
  const out = scenario.output ?? '';
  return /\b(terminal|output|logs?|runs?)\b/i.test(out) || /^[a-z]/.test(out);
}

// Lines that end in a backslash carry on to the next one, as in a shell.
function withContinuations(lines, starts) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!starts(lines[i], i)) continue;
    out.push({ text: lines[i], cont: false });
    while (/\\\s*$/.test(lines[i]) && i + 1 < lines.length) {
      i += 1;
      out.push({ text: lines[i].trim(), cont: true });
    }
  }
  return out;
}

// A pack's own command field as prompt lines.
// A line written with its prompt ($ kubectl ...) loses it: the terminal draws its own.
export function commandLines(command) {
  const lines = (Array.isArray(command) ? command : String(command ?? '').split('\n')).map((l) => String(l).trimEnd().replace(/^\s*\$ /, '')).filter((l) => l.trim());
  return withContinuations(lines, () => true).map((l) => (l.cont ? l : { text: l.text.trim(), cont: false }));
}

// The commands in a shell part. Where some lines start with $, those are the
// commands and the rest is their output. Otherwise every line that reads as a
// command is one: it starts with a lowercase word, a path, or (in a Terminal)
// a blank the player fills with the whole command.
export function shellLines(part) {
  const lines = part.yaml.split('\n');
  if (lines.some((l) => /^\s*\$ /.test(l))) {
    return withContinuations(lines, (l) => /^\s*\$ /.test(l)).map((l) => (l.cont ? l : { text: l.text.replace(/^\s*\$ /, ''), cont: false }));
  }
  const command = (l) => /^\s*[a-z./~]/.test(l) || (part.kind === 'Terminal' && /^\s*\{\{\w+\}\}/.test(l));
  return withContinuations(lines, command).map((l) => (l.cont ? l : { text: l.text.trim(), cont: false }));
}

// The command field of each crontab line: what cron runs, after the five time fields.
export function cronLines(part) {
  return part.yaml.split('\n')
    .filter((l) => l.trim() && !/^\s*#/.test(l))
    .map((l) => l.trim().split(/\s+/).slice(5).join(' '))
    .filter(Boolean)
    .map((text) => ({ text, cont: false }));
}

// The request a client part makes, such as the curl line of a Pod or a
// browser: a line whose first word is a command, not a YAML key.
const REQUESTERS = new Set(['Browser', 'Pod', 'Laptop', 'User', 'Phone']);
export function requestLines(part) {
  if (!REQUESTERS.has(part.kind)) return [];
  return withContinuations(part.yaml.split('\n'), (l) => /^\s*[a-z][\w.-]*\s+\S/.test(l) && !/^\s*[\w.-]+:/.test(l))
    .map((l) => (l.cont ? l : { text: l.text.trim(), cont: false }));
}

// The single-line run: steps of a CI job. A folded block (run: > or run: |) is left out.
export function runLines(part) {
  return [...part.yaml.matchAll(/^\s*-?\s*run:\s*(.+)$/gm)]
    .map((m) => m[1].trim())
    .filter((text) => !/^[>|][-+]?$/.test(text))
    .map((text) => ({ text, cont: false }));
}

// The parts a route walks, in order, each once.
function walkedParts(scenario) {
  const route = (scenario.route ?? []).map((id) => scenario.links.find((l) => l.id === id)).filter(Boolean);
  const ids = [...new Set(route.flatMap((l) => [l.from, l.to]))];
  return ids.map((id) => scenario.parts.find((p) => p.id === id)).filter(Boolean);
}

// What the prompt types for a scenario, and the part whose blanks fill it in.
// In order: the pack's own `command`; the first shell, crontab or CI step on the
// route, wherever the route meets it; the request a client part on the route
// makes; a script on the route, run by its file name; the command the verb
// names (Run git commit, Run app.py); the command the result is named after
// (argocd app get). When the pack holds none of these, there is no command:
// the lines come back empty and the terminal shows only its state.
export function commandOf(scenario) {
  if (scenario.command !== undefined) return { part: null, lines: commandLines(scenario.command), own: true };
  const walked = walkedParts(scenario);
  for (const p of walked) {
    const lang = langOf(scenario, p);
    const lines = /^shell$/i.test(lang) ? shellLines(p) : /^crontab$/i.test(lang) ? cronLines(p) : runLines(p);
    if (lines.length) return { part: p.id, lines };
  }
  const client = walked.find((p) => requestLines(p).length);
  if (client) return { part: client.id, lines: requestLines(client) };
  const script = walked.find((p) => p.kind === 'Script' && /\.(sh|py)$/.test(p.name));
  const byName = (name) => (/\.py$/.test(name) ? `python3 ${name}` : /\.sh$/.test(name) ? `./${name}` : name);
  if (script) return { part: null, lines: [{ text: byName(script.name), cont: false }] };
  const verb = /^Run ((?!the\b)[a-z][\w.-]*(?: [a-z][\w.-]*)*)$/.exec(scenario.verb ?? '');
  if (verb && (verb[1].includes(' ') || /\.py$/.test(verb[1]))) return { part: null, lines: [{ text: byName(verb[1]), cont: false }] };
  const out = scenario.output ?? '';
  if (/^[a-z][\w-]*(?: [a-z][\w-]*)+$/.test(out) && !/\b(output|terminal|logs?)$/i.test(out)) return { part: null, lines: [{ text: out, cont: false }] };
  return { part: null, lines: [] };
}

// The program a command runs, as a terminal tab names it: the first word of
// the first line that runs something, past sudo, an env assignment and a path.
// A shell loop runs in bash. Null when there is no command to name.
export function programOf(lines) {
  for (const { text, cont } of lines) {
    if (cont) continue;
    const words = text.trim().split(/\s+/).filter((w) => !/^[A-Z_][A-Z0-9_]*=/.test(w));
    while (words[0] === 'sudo' || words[0] === 'export' || words[0] === 'cd') {
      if (words[0] !== 'sudo') { words.length = 0; break; }
      words.shift();
    }
    const word = words[0];
    if (!word || /\{\{/.test(word)) continue;
    if (/^(for|while|if|until|case)$/.test(word)) return 'bash';
    return word.split('/').pop();
  }
  return null;
}

// One command line as pieces to draw: plain text, a value the player picked or
// the pack gave, and a blank still to fill. A blank is {{field}} of the part the
// line came from, or {{part.field}} of any part in `parts`.
export function fillLine(text, part, values, parts = []) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) });
    const dotted = m[1].includes('.');
    const [id, field] = dotted ? m[1].split('.') : [part?.id, m[1]];
    const owner = dotted ? parts.find((p) => p.id === id) : part;
    const value = owner ? (values[`${id}.${field}`] || owner.given?.[field] || '') : '';
    out.push(value ? { type: 'value', text: value } : { type: 'blank', text: '___' });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

// A message cut into sentences, so a terminal can print it line by line. Joined
// with single spaces, the pieces give back the message.
export function sentences(text) {
  return String(text ?? '').split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/).filter(Boolean);
}

// Text, or a list of lines, as a list of non-empty lines.
const asLines = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : String(v).split('\n')).map(String).filter((l) => l.length);
// An explanation as # comment lines, a sentence each.
const notes = (text) => sentences(text).map((s) => ({ type: 'note', text: `# ${s}` }));

// What a run prints after its command: the tool's own lines first ('out' on a
// success, 'err' in red on a failure), then the explanation as # comments
// ('note'). `states` are the links' states, `run` the trace, `order` the link
// ids in the order the page lists them. A failure prints one error only: the
// broken line where the trace stops, or, when the request got through, the
// first broken line off its path. Other red lines on the board print nothing.
export function transcript(scenario, states, run, order, won) {
  if (!run.done) {
    const st = states[run.stoppedAt];
    if (st.state !== 'bad') return [];
    return [...asLines(st.err).map((text) => ({ type: 'err', text })), ...notes(st.why)];
  }
  // A tool's output keeps its blank lines, such as the one between HTTP headers and the body.
  if (won) return [...(scenario.stdout ?? []).map((text) => ({ type: 'out', text: String(text) })), ...notes(scenario.success)];
  const first = order.find((id) => states[id]?.state === 'bad');
  return first ? [...asLines(states[first].err).map((text) => ({ type: 'err', text })), ...notes(states[first].why)] : [];
}
