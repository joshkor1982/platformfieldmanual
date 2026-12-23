// Run after the static build. Checking the actual HTML catches missing
// dynamic routes and untranslated links in Starlight fallback pages.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { CATEGORIES } from '../src/lib/categories.mjs';
import { fullLanguages, isCore, languageFor, languageName, languages, pageLanguage, prefix } from '../src/lib/i18n.mjs';
import { hubs, localizedPath, shared, switchTarget } from '../src/lib/language-links.mjs';
import { localizeNavigation } from '../src/lib/localize-navigation.mjs';

const root = process.argv[2] ?? 'dist';
const read = file => readFileSync(join(root, file), 'utf8');
const readJSON = file => JSON.parse(readFileSync(file, 'utf8'));
const pages = new Set(readdirSync(root, { recursive: true })
  .filter(file => file.endsWith('index.html'))
  .map(file => '/' + file.split(sep).join('/').slice(0, -'index.html'.length)));
const index = JSON.parse(read('pagefind/pagefind-entry.json'));
const english = [...pages].filter(path => languageFor(path) === 'en');
const count = CATEGORIES.reduce((n, category) => n + category.slugs.length, 0);
assert(english.includes('/') && english.includes('/docs/pfm_cli/'), 'Missing English pages');
// Games, flash cards and one-pagers are English only; every language shares them.
const paired = english.filter(path => !shared(path));
const total = english.length + paired.length * (fullLanguages.length - 1) + hubs.length * (languages.length - fullLanguages.length);
assert.equal(pages.size, total, 'Unpaired localized routes');

function checkSelector(html, path, lang) {
  const options = new Map();
  for (const [, code, value, selected] of html.matchAll(/<option lang="([^"]+)" value="([^"]+)"( selected)?/g)) {
    options.set(code, value);
    assert.equal(Boolean(selected), code === lang, 'Incorrect selection at ' + lang + path);
  }
  assert.equal(options.size, languages.length, 'Incomplete language menu at ' + lang + path);
  for (const code of languages) {
    const target = options.get(code);
    assert.equal(target, localizedPath(path, code, isCore(code)), 'Bad language switch at ' + lang + path);
    assert(pages.has(target.split('?')[0]), 'Missing destination ' + target);
  }
}

function checkLinks(html, route, code) {
  for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="(\/[^"]*)"/g)) {
    const [target, query] = href.split(/[?#]/);
    if (target.startsWith('/field-manuals/') || target === '/changelog.xml') continue;
    const canonical = target.endsWith('/') ? target : target + '/';
    const lang = new URLSearchParams(query).get('lang') || languageFor(canonical);
    assert.equal(lang, code, route + ' changes language at ' + href);
    assert(pages.has(canonical), route + ' links to missing page ' + target);
  }
}

function checkGuide(code) {
  const guide = read(code + '/docs/pfm_cli/index.html');
  assert.match(guide, new RegExp('<main [^>]*lang="' + code + '"'));
  assert(guide.includes('--lang ' + code), code + ' guide lacks language example');
  const fallback = read(code + '/docs/helm/index.html');
  const notice = readJSON('src/content/i18n/' + code + '.json')['i18n.untranslatedContent'];
  assert.match(fallback, /<main [^>]*lang="en"/);
  assert(fallback.includes(notice), code + ' missing English content notice');
  for (const [, hash] of guide.matchAll(/<a\b[^>]*?\shref="#([^"]+)"/g)) {
    assert(guide.includes('id="' + decodeURIComponent(hash) + '"'), code + ' broken guide anchor #' + hash);
  }
}

// Check the client-side navigation on shared English articles without a browser.
function checkNavigation(code) {
  const { messages } = readJSON('cli/internal/locale/data/core/' + code + '.json');
  const origin = 'https://example.test';
  const page = origin + '/docs/helm/?lang=' + code;
  const links = ['/library/', '/docs/git/#how', '/field-manuals/git.pdf', '//other.test/docs/'].map(href => ({
    href, getAttribute: () => href, textContent: 'Library',
  }));
  const nav = { querySelectorAll: () => [links[0]] };
  let notice;
  const doc = {
    querySelectorAll: selector => selector.startsWith('a[') ? links : [nav],
    querySelector: () => ({ prepend: value => { notice = value; } }),
    createElement: () => ({}),
  };
  localizeNavigation(doc, page, code, messages);
  assert.equal(links[0].textContent, messages.Library);
  assert.equal(links[0].href, origin + '/' + code + '/library/');
  assert.equal(links[1].href, origin + '/docs/git/?lang=' + code + '#how');
  assert.equal(links[2].href, '/field-manuals/git.pdf');
  assert.equal(links[3].href, '//other.test/docs/');
  assert.equal(notice.lang, code);
  assert.equal(notice.textContent, messages['This content is in English.']);
}

const reference = readJSON('src/i18n/ja.json');
const cliCodes = readdirSync('cli/internal/locale/data').filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
assert.deepEqual(cliCodes.sort(), fullLanguages.filter(code => code !== 'en').sort());
for (const code of languages) {
  if (isCore(code)) {
    checkNavigation(code);
  } else {
    assert(index.languages[code]?.page_count > 0, 'Missing search index for ' + code);
    if (code !== 'en') {
      const catalog = readJSON('src/i18n/' + code + '.json');
      assert.equal(languageName(code), readJSON('cli/internal/locale/data/' + code + '.json').name);
      for (const field of ['messages','categories']) {
        assert.deepEqual(Object.keys(catalog[field]).sort(), Object.keys(reference[field]).sort(), code + ' ' + field);
        for (const [key, text] of Object.entries(catalog[field])) {
          assert(text.trim(), code + ' empty ' + key);
          assert.deepEqual(key.match(/\{\w+\}/g), text.match(/\{\w+\}/g), code + ' lost placeholder in ' + key);
        }
      }
      checkGuide(code);
    }
  }
  for (const path of isCore(code) ? hubs : code === 'en' ? english : paired) {
    const route = prefix(code) + path;
    assert(pages.has(route), 'Missing ' + route);
    const html = read(route + 'index.html');
    // A topic address only forwards to the Games page with that topic selected.
    // The Builders hub (/builders/) and its packs (/builders/<key>/) are full
    // pages of their own section, checked like every other page below.
    if (/^\/games\/[^/]+\/$/.test(path)) { assert(html.includes('http-equiv="refresh"'), 'Topic page does not forward at ' + route); continue; }
    // The old deck list address forwards to the Games page.
    if (path === '/flashcards/') { assert(html.includes('http-equiv="refresh"') && html.includes('url=/games/'), 'The deck list does not forward at ' + route); continue; }
    assert(html.includes('<html lang="' + code + '"'), 'Wrong language on ' + route);
    checkSelector(html, path, code);
    checkLinks(html, route, code);
    const { t, count: formatCount } = pageLanguage({ pathname: route });
    if (path === '/docs/complete/') assert(html.includes(formatCount(count)), 'Incorrect manual count on ' + route);
    if (path === '/') assert(html.includes(t('Open the Library')), 'Missing translated library link on ' + route);
    if (path === '/cli/') assert(html.includes('data-copy="pfm' + (code === 'en' ? '' : ' --lang ' + code) + '"'));
  }
}
checkSelector(read('404.html'), '/', 'en');
const current = 'https://example.test/docs/helm/?q=abc&lang=it#chart';
assert.equal(switchTarget(current, '/fr/docs/helm/').href, 'https://example.test/fr/docs/helm/?q=abc#chart');
assert.equal(switchTarget(current, '/docs/helm/?lang=da').href, current.replace('lang=it', 'lang=da'));
console.log('Verified ' + pages.size + ' pages plus 404.html, ' + languages.length + ' languages and ' + fullLanguages.length + ' search indexes.');
