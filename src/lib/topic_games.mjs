// Games by topic. On this site every field manual is its own topic: pick a
// manual, then play the games about it.
//
// A topic's games come from two places:
//   flash cards     the manual's deck in src/data/flashcards/<slug>.json
//   authored games  src/data/topic_games/<slug>.json, an object keyed by game
//                   kind: { fault: [...], triage: [...], builder: [...],
//                   order: [...], sort: { tools: [...], items: [...] } }, with
//                   items in the shapes src/data/games.mjs describes
// The UDS manual also carries the five mixed games in src/data/games.mjs.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DECKS } from './flashcards.mjs';
import { GAMES } from '../data/games.mjs';
import { gameRef } from './manual_refs.mjs';

const DATA = join(process.cwd(), 'src', 'data');
const KINDS = {
  fault: { title: 'Find the Fault', blurb: 'A file has one wrong line. Tap it.', lead: 'Read the symptom, then tap the one line that causes it.', round: 0 },
  triage: { title: 'Incident Triage', blurb: 'Start from a symptom and choose the next move until you reach the cause.', lead: 'Each step shows what the system says. Choose the next move that narrows the cause the most.', round: 0 },
  builder: { title: 'Command Builder', blurb: 'Assemble a command from tiles.', lead: 'Tap the tiles in order to build the command. Tap a tile in the command to take it out. Flags may go in any order.', round: 10 },
  sort: { title: 'Which Tool Owns This', blurb: 'A task appears. Name the part that does it.', lead: 'Tap the part that does the task. The clock runs for the whole round.', round: 12 },
  order: { title: 'Put It in Order', blurb: 'The steps of a flow are shuffled. Move them back into sequence.', lead: 'Move the steps with the arrows until the order is right, then check.', round: 0 },
};
export const KIND_ORDER = ['fault', 'triage', 'builder', 'sort', 'order'];

function json(dir, slug) {
  const path = join(DATA, dir, `${slug}.json`);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

function gamesFor(deck) {
  const authored = json('topic_games', deck.key) ?? {};
  const out = [];
  for (const kind of KIND_ORDER) {
    let items = authored[kind];
    let tools;
    if (kind === 'sort' && items && !Array.isArray(items)) { tools = items.tools; items = items.items; }
    if (!items || items.length < (kind === 'triage' ? 2 : 3)) continue;
    // Each item carries the manual section it comes from, for the Learn More key.
    if (kind !== 'sort') items = items.map((item) => ({ ...item, ref: gameRef(deck.key, kind, item) }));
    out.push({ key: `${deck.key}-${kind}`, kind, ...KINDS[kind], ...(tools ? { tools } : {}), items });
  }
  // The mixed UDS stack games sit under the UDS manual.
  if (deck.key === 'uds') for (const g of GAMES) if (!out.some((o) => o.kind === g.kind)) out.push({ ...g, key: `uds-${g.kind}` });
  return out.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

// One topic per manual deck. Stand-alone flash card games are not topics.
export const TOPICS = DECKS.filter((d) => d.icon !== 'games').map((d) => ({
  key: d.key, title: d.title, section: d.section, icon: d.icon, logo: d.logo, cards: d.cards.length, games: gamesFor(d),
}));
export const TOPIC_SECTIONS = [...new Set(TOPICS.map((t) => t.section))];
