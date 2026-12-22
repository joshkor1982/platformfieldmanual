// Language links: which address a page has in each language.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hubs, localizedPath, shared, switchTarget } from '../../src/lib/language-links.mjs';
import { localizeNavigation } from '../../src/lib/localize-navigation.mjs';

test('English keeps the path it has', () => {
  assert.equal(localizedPath('/docs/helm/#install', 'en', false), '/docs/helm/#install');
});

test('a fully translated language gets its own prefix', () => {
  assert.equal(localizedPath('/docs/helm/', 'es', false), '/es/docs/helm/');
  assert.equal(localizedPath('/library/', 'ja', false), '/ja/library/');
});

test('a smaller catalog shares the English article and keeps its hubs', () => {
  assert.equal(localizedPath('/docs/helm/#install', 'da', true), '/docs/helm/?lang=da#install');
  for (const hub of hubs) assert.equal(localizedPath(hub, 'da', true), '/da' + hub);
});

test('games, flash cards and one-pagers are shared by every language', () => {
  for (const path of ['/games/', '/games/helm/order/', '/flashcards/helm/', '/onepagers/helm/']) {
    assert.ok(shared(path), path);
    assert.equal(localizedPath(path, 'es', false), path + '?lang=es');
    assert.equal(localizedPath(path, 'da', true), path + '?lang=da');
  }
  assert.equal(localizedPath('/games/#helm', 'fr', false), '/games/?lang=fr#helm');
  for (const path of ['/', '/docs/games/', '/gamesmanship/', '/library/']) assert.ok(!shared(path), path);
});

test('a language switch keeps the search and the section', () => {
  const current = 'https://example.test/docs/helm/?q=abc&lang=it#chart';
  assert.equal(switchTarget(current, '/fr/docs/helm/').href, 'https://example.test/fr/docs/helm/?q=abc#chart');
  assert.equal(switchTarget(current, '/docs/helm/?lang=da').href, current.replace('lang=it', 'lang=da'));
});

// A page stand-in with only what localizeNavigation touches.
function page(hrefs) {
  const links = hrefs.map((href) => ({ href, getAttribute: () => href, textContent: 'Library' }));
  const nav = { querySelectorAll: () => [links[0]] };
  const out = { links, nav, notice: null };
  out.doc = {
    querySelectorAll: (selector) => (selector.startsWith('a[') ? links : [nav]),
    querySelector: () => ({ prepend: (value) => { out.notice = value; } }),
    createElement: () => ({}),
  };
  return out;
}
const messages = { Library: 'Bibliothek', 'This content is in English.': 'Dieser Inhalt ist auf Englisch.' };

test('a shared page translates its navigation for a smaller catalog', () => {
  const p = page(['/library/', '/docs/git/#how', '/field-manuals/git.pdf', '//other.test/docs/', '/games/helm/order/']);
  localizeNavigation(p.doc, 'https://example.test/docs/helm/?lang=da', 'da', messages);
  assert.equal(p.nav.lang, 'da');
  assert.equal(p.links[0].textContent, 'Bibliothek');
  assert.equal(p.links[0].href, 'https://example.test/da/library/');
  assert.equal(p.links[1].href, 'https://example.test/docs/git/?lang=da#how');
  assert.equal(p.links[2].href, '/field-manuals/git.pdf', 'a download is left alone');
  assert.equal(p.links[3].href, '//other.test/docs/', 'another site is left alone');
  assert.equal(p.links[4].href, 'https://example.test/games/helm/order/?lang=da');
  assert.equal(p.notice.textContent, 'Dieser Inhalt ist auf Englisch.');
  assert.equal(p.notice.lang, 'da');
});

test('a shared page sends a fully translated language to its own manuals', () => {
  const p = page(['/library/', '/docs/git/#how', '/onepagers/git/']);
  localizeNavigation(p.doc, 'https://example.test/games/git/order/?lang=de', 'de', messages, false);
  assert.equal(p.links[0].href, 'https://example.test/de/library/');
  assert.equal(p.links[1].href, 'https://example.test/de/docs/git/#how');
  assert.equal(p.links[2].href, 'https://example.test/onepagers/git/?lang=de');
});
