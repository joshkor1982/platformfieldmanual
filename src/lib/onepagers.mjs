// One-pagers: one JSON file per manual in src/data/onepagers/, named after the
// manual's slug. Each one is a single page that briefs a reader on the whole
// manual. The fields and their word budgets are fixed so every sheet prints on
// one page; scripts/check_onepagers.py holds the rules.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORIES } from './categories.mjs';

const DIR = join(process.cwd(), 'src', 'data', 'onepagers');
const LOGOS = join(process.cwd(), 'public', 'cncf-logos');
const LOGO_NAMES = { argocd: 'argo', cri_o: 'crio' };

function logoFor(key) {
  const name = LOGO_NAMES[key] ?? key.replaceAll('_', '-');
  return existsSync(join(LOGOS, `${name}.svg`)) ? name : '';
}

function load() {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().map((file) => {
    const key = file.replace(/\.json$/, '');
    const shelf = CATEGORIES.find((c) => c.slugs.includes(key));
    return { key, section: shelf ? shelf.title : 'More', icon: shelf ? shelf.key : '', logo: logoFor(key), ...JSON.parse(readFileSync(join(DIR, file), 'utf8')) };
  });
}

export const SHEETS = load();
export const SECTIONS = [...CATEGORIES.map((c) => c.title), 'More'].filter((s) => SHEETS.some((d) => d.section === s));
