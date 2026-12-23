// The open file in a Builder: where each blank sits in its config, and which
// fact of the briefing answers it. A blank's path (selector.matchLabels.app)
// tells two blanks with the same key apart; the fact is what a second press
// of Hint shows, so the learner reads the reason, never the value itself.
//
// This file holds no page code, so the tests can run it without a browser.

const TOKEN = /\{\{(\w+)\}\}/g;

// How a language names where a value sits: by YAML blocks, JSON keys, TOML
// and INI sections, or HCL blocks and attributes. A shell script, a log or a
// note has no such path, so it gets none.
export function pathStyle(lang) {
  const l = String(lang ?? 'YAML').toLowerCase();
  if (/output|history|log\b|listing/.test(l)) return null;
  if (/json/.test(l)) return 'json';
  if (/toml/.test(l)) return 'toml';
  if (/^hcl$|terraform/.test(l)) return 'hcl';
  if (/unit file|git config|\bini\b|postgresql\.conf/.test(l)) return 'ini';
  if (/ya?ml|actions|compose|playbook|template|chart|values|kustom/.test(l)) return 'yaml';
  return null;
}

// The path of each blank, by field, as a list of keys from the outside in.
// A blank that is not a value of a key (a flag, a shell word, a block label)
// has no path.
export function blankPaths(text, lang = 'YAML') {
  const style = pathStyle(lang);
  if (style === 'json') return jsonPaths(text);
  if (style === 'toml' || style === 'ini') return sectionPaths(text, style);
  if (style === 'hcl') return hclPaths(text);
  return style === 'yaml' ? yamlPaths(text) : {};
}

// YAML: a blank written as `key: {{field}}` sits under the keys of the blocks it is indented in.
function yamlPaths(yaml) {
  const lines = yaml.split('\n');
  const out = {};
  lines.forEach((line, n) => {
    for (const m of line.matchAll(TOKEN)) {
      const own = line.slice(0, m.index).match(/^(\s*)(-\s+)?([\w./-]+):(?:\s|$)/);
      if (!own) continue;
      const path = [own[3]];
      let ind = own[1].length + (own[2] ?? '').length;
      for (let k = n - 1; k >= 0 && ind > 0; k--) {
        const up = lines[k].match(/^(\s*)(-\s+)?([\w./-]+):\s*(#.*)?$/);
        if (up && up[1].length < ind) { path.unshift(up[3]); ind = up[1].length; }
      }
      out[m[1]] = path;
    }
  });
  return out;
}

// JSON: the keys of the objects a blank sits in, and its own key.
function jsonPaths(text) {
  const out = {}, stack = [];
  let key = null;
  for (const m of text.matchAll(/\{\{(\w+)\}\}|"((?:[^"\\{]|\\.)*)"\s*:|[{}[\],]/g)) {
    const keys = stack.map((e) => e.key).filter((k) => k !== null);
    // A value of a key, or an item of a list, which takes the list's key.
    if (m[1]) { const path = key !== null ? [...keys, key] : stack.at(-1)?.list ? keys : []; if (path.length) out[m[1]] = path; continue; }
    if (m[2] !== undefined) { key = m[2]; continue; }
    if (m[0] === '{' || m[0] === '[') { stack.push({ key, list: m[0] === '[' }); key = null; }
    else if (m[0] === '}' || m[0] === ']') { stack.pop(); key = null; }
    else key = null;
  }
  return out;
}

// TOML and INI: the section a blank's key sits in ([server] or [remote "origin"]), and the key.
function sectionPaths(text, style) {
  const out = {};
  let section = [];
  for (const line of text.split('\n')) {
    const head = line.match(/^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(?:[#;].*)?$/);
    if (head && !/\{\{\w+\}\}/.test(head[1])) {
      section = head[1].replace(/"([^"]*)"/g, ' $1').trim().split(style === 'toml' ? /\s*\.\s*/ : /\s+/);
      continue;
    }
    const kv = line.match(/^\s*([\w.-]+)\s*=/);
    if (!kv) continue;
    for (const m of line.matchAll(TOKEN)) if (m.index > kv[0].length - 1) out[m[1]] = [...section, ...kv[1].split('.')];
  }
  return out;
}

// HCL: the block a blank sits in, named as Terraform names it (local_file.motd,
// var.region, terraform.required_providers), and the attribute.
function hclPaths(text) {
  const out = {}, stack = [];
  for (const line of text.split('\n')) {
    const bare = line.replace(TOKEN, '\u2026').replace(/\$\{[^}]*\}/g, 'x');
    const block = bare.match(/^\s*([\w-]+)((?:\s+"[^"]*")*)\s*\{\s*$/);
    const object = bare.match(/^\s*([\w-]+)\s*=\s*\{\s*$/);
    if (block) {
      const labels = [...block[2].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
      const word = block[1];
      stack.push(word === 'resource' ? labels.join('.') : word === 'variable' ? `var.${labels[0]}` : [word, ...labels].join('.'));
      continue;
    }
    if (object) { stack.push(object[1]); continue; }
    const attr = line.match(/^\s*([\w-]+)\s*=/);
    if (attr) for (const m of line.matchAll(TOKEN)) if (m.index > attr[0].length - 1) out[m[1]] = [...stack, attr[1]];
    for (const ch of bare) { if (ch === '}') stack.pop(); }
  }
  return out;
}

// The short form a line shows: the last three keys, when the blank is nested.
export const shortPath = (path) => (path && path.length > 1 ? path.slice(-3).join('.') : '');

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'its', 'are', 'has', 'not', 'one', 'name', 'names', 'value', 'values']);
// The words of a key or a name, split at case changes, dots and dashes, in lower case.
export function wordsOf(...texts) {
  return [...new Set(texts.flatMap((t) => String(t ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/))
    .filter((w) => w.length >= 3 && !STOP.has(w)))];
}

// The fact that answers a blank: the one that holds its right value as a
// whole word and shares the most words with the blank, else the one that
// shares the most words, else none.
export function factFor(facts, value, words) {
  const esc = String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const holds = esc ? new RegExp(`(^|[^\\w.-])${esc}($|[^\\w-])`) : null;
  let best = null, top = 0;
  for (const fact of facts ?? []) {
    const mine = new Set(wordsOf(fact));
    const score = (holds && holds.test(fact) ? 10 : 0) + words.filter((w) => mine.has(w)).length;
    if (score > top) { best = fact; top = score; }
  }
  return best;
}
