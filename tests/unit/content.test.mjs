// The loaders that turn the data files into decks, topics and one-pagers.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import GithubSlugger from 'github-slugger';
import { CATEGORIES } from '../../src/lib/categories.mjs';
import { DECKS, GAMES, SECTIONS } from '../../src/lib/flashcards.mjs';
import { cardRef, gameRef, manualRef } from '../../src/lib/manual_refs.mjs';
import { SHEETS } from '../../src/lib/onepagers.mjs';
import { KIND_ORDER, TOPICS, TOPIC_SECTIONS } from '../../src/lib/topic_games.mjs';

const manuals = CATEGORIES.flatMap((c) => c.slugs);
const basicFirst = (items) => {
  const first = items.findIndex((i) => i.level === 'advanced');
  return first < 0 || items.slice(first).every((i) => i.level === 'advanced');
};
// The heading ids Starlight gives a manual page.
function anchors(slug) {
  const slugger = new GithubSlugger();
  const text = readFileSync(`src/content/docs/docs/${slug}.md`, 'utf8').replace(/^```[\s\S]*?^```/gm, '');
  return new Set([...text.matchAll(/^#{2,4} +(.+?)\s*$/gm)].map((m) => slugger.slug(m[1].replace(/[`*]/g, ''))));
}

test('every deck has a title, a section and playable cards', () => {
  assert.ok(DECKS.length >= 150);
  const keys = new Set();
  for (const deck of DECKS) {
    assert.ok(!keys.has(deck.key), 'duplicate deck ' + deck.key);
    keys.add(deck.key);
    assert.ok(deck.title && deck.section, deck.key);
    assert.ok(SECTIONS.includes(deck.section), deck.key + ' sits in an unknown section');
    assert.ok(deck.cards.length >= 14, deck.key + ' has too few cards for four answers');
    assert.equal(new Set(deck.cards.map((c) => c.answer)).size, deck.cards.length, deck.key + ' repeats an answer');
    assert.ok(basicFirst(deck.cards), deck.key + ' puts an advanced card before a basic one');
    for (const card of deck.cards) assert.ok(card.name && card.group && card.answer, deck.key);
  }
});

test('a stand-alone deck is a game and is not a topic', () => {
  const games = DECKS.filter((d) => d.section === GAMES || d.icon === 'games');
  assert.ok(games.length >= 3);
  for (const deck of games) assert.ok(!TOPICS.some((t) => t.key === deck.key), deck.key);
});

test('every topic belongs to a manual and lists its games in order', () => {
  assert.ok(TOPICS.length >= 139);
  assert.ok(TOPIC_SECTIONS.length > 3);
  for (const topic of TOPICS) {
    assert.ok(manuals.includes(topic.key), topic.key + ' has no manual');
    const kinds = topic.games.map((g) => KIND_ORDER.indexOf(g.kind));
    assert.ok(kinds.every((k) => k >= 0), topic.key);
    assert.deepEqual(kinds, [...kinds].sort((a, b) => a - b), topic.key + ' games out of order');
    for (const game of topic.games) {
      assert.match(game.key, new RegExp('^' + topic.key + '-'));
      assert.ok(game.items.length >= 2, game.key);
      if (game.kind !== 'sort') assert.ok(basicFirst(game.items), game.key + ' puts advanced before basic');
    }
  }
});

test('every Learn More link points at a heading that exists', () => {
  const seen = new Map();
  let links = 0;
  const check = (ref, where) => {
    const [, slug, id] = ref.match(/^\/docs\/([a-z0-9_]+)\/(?:#(.+))?$/) ?? [];
    assert.ok(slug, where + ' has a malformed link ' + ref);
    if (!seen.has(slug)) seen.set(slug, anchors(slug));
    if (id) assert.ok(seen.get(slug).has(id), where + ' links to a missing heading ' + ref);
    links += 1;
  };
  for (const topic of TOPICS) {
    for (const game of topic.games) for (const item of game.items) if (item.ref) check(item.ref, game.key);
  }
  for (const deck of DECKS.filter((d) => manuals.includes(d.key))) {
    for (const card of deck.cards) check(cardRef(deck.key, card), deck.key);
  }
  assert.ok(links > 3000);
});

test('a reference falls back to the top of the manual when nothing matches', () => {
  assert.equal(manualRef('helm', [], 'zzzz qqqq xxxx'), '/docs/helm/');
  assert.equal(manualRef('no_such_manual', ['helm'], 'helm'), '/docs/no_such_manual/');
});

test('a reference finds the section that holds an exact command', () => {
  const ref = gameRef('helm', 'builder', { prompt: 'Roll a release back', base: ['helm', 'rollback', 'web', '2'], flags: [], why: 'helm rollback returns to a revision.' });
  assert.match(ref, /^\/docs\/helm\/#/);
});

test('every one-pager belongs to a manual and has its printed page', () => {
  assert.ok(SHEETS.length >= 139);
  for (const sheet of SHEETS) {
    assert.ok(manuals.includes(sheet.key), sheet.key);
    assert.ok(existsSync(`onepagers-pdf/${sheet.key}.pdf`), sheet.key + ' has no PDF');
  }
});
