// Flash card decks. Two kinds:
//   src/data/flashcards/<manual slug>.json   one deck per manual
//   src/data/flashcard_games/<key>.json      stand-alone games, not tied to a manual
// A deck is
//   { "title": "Istio", "cards": [{ "name", "group", "answer", "note", "logo"? }] }
// and a game may add "section", "blurb", "prompt" and "order". The game shows a card's
// name (and its logo, when it has one) and asks which of four answers says what
// it does; the three wrong answers come from other cards in the same deck, same
// group first. scripts/check_flashcards.py holds the rules a manual deck must meet.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORIES } from './categories.mjs';

const DATA = join(process.cwd(), 'src', 'data');
const LOGOS = join(process.cwd(), 'public', 'cncf-logos');
export const GAMES = 'Games';

// A deck's tile shows the project's own logo when the site has one, else the
// icon of the shelf the manual sits on.
const LOGO_NAMES = {
  argocd: 'argo', cri_o: 'crio', kubernetes_terms: 'kubernetes', helm_terms: 'helm',
  uds_keycloak: 'keycloak', uds_istio: 'istio', uds_falco: 'falco', uds_monitoring: 'prometheus',
};
function logoFor(key) {
  const name = LOGO_NAMES[key] ?? key.replaceAll('_', '-');
  return existsSync(join(LOGOS, `${name}.svg`)) ? name : '';
}

function read(dir) {
  const path = join(DATA, dir);
  if (!existsSync(path)) return [];
  return readdirSync(path).filter((f) => f.endsWith('.json')).sort()
    .map((file) => ({ key: file.replace(/\.json$/, ''), ...JSON.parse(readFileSync(join(path, file), 'utf8')) }));
}

function load() {
  const games = read('flashcard_games').sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((d) => ({
    key: d.key, title: d.title, section: d.section ?? GAMES, icon: 'games', logo: logoFor(d.key),
    blurb: d.blurb ?? '', prompt: d.prompt ?? 'What does this do?', cards: d.cards,
  }));
  const taken = new Set(games.map((g) => g.key));
  const manuals = read('flashcards').filter((d) => !taken.has(d.key)).map((d) => {
    const shelf = CATEGORIES.find((c) => c.slugs.includes(d.key));
    return {
      key: d.key, title: d.title, section: shelf ? shelf.title : 'More', icon: shelf ? shelf.key : '', logo: logoFor(d.key),
      blurb: '', prompt: 'What does this do?', cards: d.cards,
    };
  });
  return [...games, ...manuals];
}

export const DECKS = load();
// Game sections first, in deck order, then sections in library order, then
// anything unshelved.
const GAME_SECTIONS = [...new Set(DECKS.filter((d) => d.icon === 'games').map((d) => d.section))];
export const SECTIONS = [...GAME_SECTIONS, ...[...CATEGORIES.map((c) => c.title), 'More'].filter((s) => DECKS.some((d) => d.section === s && d.icon !== 'games'))];

// Decks with no manual of their own sit under the topic they belong to in Games,
// as a second set of flash cards beside that topic's own.
export const DECK_HOME = {
  kubernetes_terms: 'kubernetes', helm_terms: 'helm',
  uds_services: 'uds', uds_core: 'uds', uds_cli: 'uds', uds_logging: 'uds',
  uds_zarf: 'zarf', uds_pepr: 'pepr', uds_keycloak: 'keycloak', uds_istio: 'istio',
  uds_monitoring: 'prometheus', uds_falco: 'falco', uds_velero: 'velero',
};
// The Games topic a deck's page leads back to.
export const deckTopic = (key) => DECK_HOME[key] ?? key;
