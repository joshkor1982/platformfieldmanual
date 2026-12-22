// Where in its manual a game item or a flash card comes from. After an answer
// the Learn More key opens the manual at that section.
//
// A manual is split at its headings. An item is matched to the section that
// holds its exact command, flag or term; when none does, to the section that
// shares the most uncommon words with it. An item nothing matches links to the
// top of the manual.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import GithubSlugger from 'github-slugger';

const MANUALS = join(process.cwd(), 'src', 'content', 'docs', 'docs');
const STOP = new Set('that this with from into then than when what which will your have does only each must them they their there after before about because while where would could should other these those under over more most some such also very been being were make made uses used using need needs every still never always first next same many much just like well both show shows keep keeps takes take gives give'.split(' '));
const cache = new Map();

const plain = (s) => s.replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*{1,2}([^*]+)\*{1,2}/g, '$1').replace(/(?<![A-Za-z0-9])_{1,2}([^_]+)_{1,2}(?![A-Za-z0-9])/g, '$1').trim();
const words = (s) => (s.toLowerCase().match(/[a-z][a-z0-9]{3,}/g) ?? []).filter((w) => !STOP.has(w));

function sections(slug) {
  if (cache.has(slug)) return cache.get(slug);
  const path = join(MANUALS, `${slug}.md`);
  const out = [];
  if (existsSync(path)) {
    const slugger = new GithubSlugger();
    let fence = false, cur = null;
    for (const line of readFileSync(path, 'utf8').replace(/^---[\s\S]*?\n---\n/, '').split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const h = !fence && line.match(/^(#{2,4})\s+(.*?)\s*#*$/);
      if (h) { cur = { id: slugger.slug(plain(h[2])), text: `${plain(h[2])}\n`, title: plain(h[2]).toLowerCase() }; out.push(cur); } else if (cur) cur.text += `${line}\n`;
    }
    const df = new Map();
    for (const s of out) { s.lower = s.text.toLowerCase(); s.words = new Set(words(s.text)); for (const w of s.words) df.set(w, (df.get(w) ?? 0) + 1); }
    out.df = df;
  }
  cache.set(slug, out);
  return out;
}

// `exact` are strings to find verbatim (a command, a flag, a term); `prose` is
// the rest of the item's text.
export function manualRef(slug, exact, prose) {
  const secs = sections(slug);
  const top = `/docs/${slug}/`;
  if (!secs.length) return top;
  const phrases = [...new Set(exact.filter(Boolean).map((p) => p.toLowerCase().trim()).filter((p) => p.length >= 3))];
  const want = new Set(words([...exact, prose].join(' ')));
  let best = null, bestScore = 0;
  for (const s of secs) {
    let score = 0;
    // An exact phrase counts for more the longer it is; a heading that names it counts double.
    for (const p of phrases) if (s.lower.includes(p)) score += (4 + Math.min(p.length, 40) / 4) * (s.title.includes(p) ? 2 : 1);
    for (const w of want) if (s.words.has(w)) score += Math.log(1 + secs.length / secs.df.get(w)) * (s.title.includes(w) ? 2 : 1);
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return best && bestScore >= 3 ? `${top}#${best.id}` : top;
}

// Code-like tokens in free text: flags, paths, field names, things with digits.
const codeish = (s) => s.match(/--?[a-z][\w-]+|[\w.-]*[_./:=][\w./:=-]*\w|\b[A-Z][a-z]+[A-Z]\w*/g) ?? [];

export function gameRef(slug, kind, item) {
  if (!item || Array.isArray(item)) return `/docs/${slug}/`;
  if (kind === 'builder') {
    const cmd = item.tiles ?? [...item.base, ...(item.flags ?? [])];
    return manualRef(slug, [cmd.join(' '), cmd.slice(0, 3).join(' '), cmd.slice(0, 2).join(' '), ...cmd.filter((w) => w.startsWith('-'))], `${item.prompt} ${item.why}`);
  }
  if (kind === 'fault') {
    const fix = item.fix.trim(), bad = (item.lines[item.bad] ?? '').trim();
    return manualRef(slug, [fix, bad, fix.split(/[:=\s]/)[0], ...codeish(item.why)], `${item.title} ${item.context} ${item.why}`);
  }
  if (kind === 'order') return manualRef(slug, [item.title, ...codeish(item.steps.join(' '))], `${item.steps.join(' ')} ${item.why}`);
  const text = item.stages.map((s) => `${s.ask} ${s.options.filter((o) => o[1]).map((o) => `${o[0]} ${o[2]}`).join(' ')}`).join(' ');
  return manualRef(slug, [item.title, ...codeish(`${text} ${item.stages.map((s) => s.evidence).join(' ')}`).slice(0, 12)], text);
}

export const cardRef = (slug, card) => manualRef(slug, [card.name, ...codeish(card.answer)], `${card.answer} ${card.note ?? ''}`);
