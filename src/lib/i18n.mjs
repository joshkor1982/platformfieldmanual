import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { hubs, localizedPath } from './language-links.mjs';

// The smaller catalogs are shared by the terminal and the site. Translated
// guides have their own website catalog and Starlight search index.
function load(directory) {
  return Object.fromEntries(readdirSync(directory).filter(file => file.endsWith('.json')).map(file => [
    file.slice(0, -5), JSON.parse(readFileSync(join(directory, file), 'utf8')),
  ]));
}

const core = load('cli/internal/locale/data/core');
const full = { en: { name: 'English', messages: {} }, ...load('src/i18n') };
const catalogs = { ...core, ...full };
export const fullLanguages = Object.keys(full);
export const languages = ['en', ...Object.keys(catalogs).filter(code => code !== 'en').sort()];
export const isCore = code => !Object.hasOwn(full, code) && Object.hasOwn(core, code);
export const languageName = code => catalogs[code].name;
export const prefix = code => code === 'en' ? '' : '/' + code;
export const translate = (code, message) => Object.hasOwn(catalogs[code].messages, message)
  ? catalogs[code].messages[message] : message;

export function languageFor(pathname) {
  const part = pathname.split('/')[1];
  return Object.hasOwn(catalogs, part) ? part : 'en';
}

export function pageLanguage(url) {
  const lang = languageFor(url.pathname);
  const t = message => translate(lang, message);
  const link = path => localizedPath(path, lang, isCore(lang));
  const path = url.pathname.slice(prefix(lang).length) || '/';
  const alternate = code => localizedPath(path === '/404/' ? '/' : path, code, isCore(code));
  const description = category => catalogs[lang].categories?.[category.key] ?? category.blurb;
  const count = n => isCore(lang) ? String(n) : n === 1 ? t('1 Manual') : t('{n} Manuals').replace('{n}', n);
  return { lang, t, link, alternate, description, count, core: isCore(lang) };
}

export function sidebarLabel(label) {
  const translations = Object.fromEntries(fullLanguages.map(lang => [lang, translate(lang, label)]));
  return { label, translations };
}

export function localizedPages() {
  const pages = ['index', 'library', 'manuals', 'cli', 'changelog', 'docs/complete',
    'category/[cat]', 'resources/index', 'resources/all', 'resources/[area]', 'resources/[area]/[pick]'];
  return {
    name: 'pfm-localized-pages',
    hooks: {
      'astro:config:setup': ({ injectRoute }) => {
        for (const lang of languages.slice(1)) {
          for (const page of pages) {
            const route = ('/' + page.replace(/\bindex$/, '') + '/').replace(/\/\/$/, '/');
            if (isCore(lang) && !hubs.includes(route)) continue;
            injectRoute({ pattern: prefix(lang) + route, entrypoint: './src/pages/' + page + '.astro' });
          }
        }
      },
    },
  };
}
