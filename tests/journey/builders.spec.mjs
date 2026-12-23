// Builders: a learner opens every pack in src/data/builders, places the parts
// of each scenario, fills in their values, sees a wrong value turn its line
// red with the reason, and solves the scenario. Every part, value and message
// comes from the pack's own data and the game's rules, so a content edit does
// not break a test. A pack added to the folder is played the moment it exists,
// and nothing below counts the packs or their scenarios.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect } from './support/fixtures.mjs';
import { watchProblems } from './support/helpers.mjs';
import { evaluate, startPlaced, startValues } from '../../src/lib/cluster_game.mjs';
import { commandOf, fillLine, programOf, sentences } from '../../src/lib/builder_terminal.mjs';
import { packPlaces, settledFor } from '../../src/lib/builder_canvas.mjs';

const DIR = fileURLToPath(new URL('../../src/data/builders/', import.meta.url));
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.mjs')).sort();
// A pack file that does not load still gets a test, which fails and says why.
const LOADED = await Promise.all(FILES.map(async (file) => {
  try { return { file, pack: (await import(new URL(file, `file://${DIR}`).href)).PACK }; } catch (error) { return { file, error }; }
}));
const PACKS = LOADED.filter((p) => p.pack).map((p) => p.pack).sort((a, b) => a.order - b.order);
// The first pack in order carries the journeys that need only one pack.
const FIRST = PACKS[0];
const BASH = PACKS.find((p) => p.key === 'bash');

const HUB = '/builders/';
const storeKey = (pack) => `pfm-builder-${pack}`;
const readStore = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
// The page shows a part that is a shell on the learner's machine as a Shell.
const kindOf = (p) => (p.kind === 'Terminal' ? 'Shell' : p.kind);
// The board names a part by its short display name when it has one.
const named = (p) => `${kindOf(p)} ${p.display ?? p.name}`;
const WHITE = 'rgb(255, 255, 255)';

// A wrong value for one field of the solution that breaks a connection, found
// with the real rules: the field, the value, the broken link and its reason.
function wrongValue(scenario) {
  const placed = new Set(scenario.parts.map((p) => p.id));
  for (const [ref, right] of Object.entries(scenario.solution)) {
    const [id, field] = ref.split('.');
    const part = scenario.parts.find((p) => p.id === id);
    for (const value of part.options?.[field] ?? []) {
      if (value === right) continue;
      const states = evaluate(scenario, placed, { ...startValues(scenario), ...scenario.solution, [ref]: value });
      const link = scenario.links.find((l) => states[l.id].state === 'bad');
      if (link) return { ref, value, link: link.id, why: states[link.id].why };
    }
  }
  return null;
}

async function open(page, pack, scenario) {
  await page.goto(`${HUB}${pack.key}/#${scenario.key}`);
  await expect(page.locator('#cbRoot')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#cbTitle')).toHaveText(scenario.title);
}

// Pick a value through the real select, opening the part's file first.
async function setValue(page, ref, value, tap) {
  const card = page.locator(`.cb-part[data-part="${ref.split('.')[0]}"]`);
  if ((await card.getAttribute('aria-pressed')) !== 'true' || !(await page.locator(`#cbYaml select[data-ref="${ref}"]`).isVisible())) await (tap ? card.tap() : card.click());
  await page.locator(`#cbYaml select[data-ref="${ref}"]`).selectOption(value);
}

// Drag a palette key onto the board with the mouse.
async function dragOnto(page, id) {
  const key = await page.locator(`.cb-key[data-part="${id}"]`).boundingBox();
  const grid = await page.locator('#cbBoard').boundingBox();
  await page.mouse.move(key.x + key.width / 2, key.y + key.height / 2);
  await page.mouse.down();
  await page.mouse.move(key.x + key.width / 2 + 30, key.y + key.height / 2 + 30, { steps: 4 });
  await page.mouse.move(grid.x + grid.width / 2, grid.y + grid.height / 2, { steps: 10 });
  await page.mouse.up();
}

async function placeAll(page, scenario, isMobile) {
  const fixed = startPlaced(scenario);
  for (const [n, part] of scenario.parts.filter((p) => !fixed.has(p.id)).entries()) {
    const key = page.locator(`.cb-key[data-part="${part.id}"]`);
    if (n === 0 && !isMobile) await dragOnto(page, part.id);
    else await (isMobile ? key.tap() : key.click());
    await expect(page.locator(`.cb-part[data-part="${part.id}"]`)).toBeVisible();
  }
  await expect(page.locator('#cbKeys .cb-key')).toHaveCount(0);
}

// What the terminal's prompt types for a scenario with the solution's values, or null when the pack holds no command.
function typedCommand(scenario) {
  const { part, lines } = commandOf(scenario);
  if (!lines.length) return null;
  const owner = part && scenario.parts.find((p) => p.id === part);
  return `$ ${fillLine(lines[0].text, owner, { ...startValues(scenario), ...scenario.solution }, scenario.parts).map((p) => p.text).join('')}`;
}
const termTitle = (scenario) => programOf(commandOf(scenario).lines) ?? (scenario.output || 'output');

// Where a line's reason shows: a callout on a laptop, the Line view on a phone.
const reasonBox = (page, isMobile) => page.locator(isMobile ? '#cbLineView' : '.cb-bubble');
// The way on after a win: the key in Send's slot on a laptop, the win sheet's key on a phone.
const nextKey = (page, isMobile) => page.locator(isMobile ? '#cbWonNext' : '#cbNext');

// At rest: a file is open so the editor is never empty, the briefing is folded
// behind its key, the line list is closed, and the terminal waits with the command it will run.
async function expectAtRest(page, scenario, isMobile) {
  await expect(page.locator('#cbEditor')).not.toHaveClass(/is-empty/);
  await expect(page.locator('#cbYaml')).toBeVisible();
  await expect(page.locator('#cbLinkPop')).toBeHidden();
  await expect(page.locator('#cbKnow')).toBeHidden();
  await expect(page.locator('#cbBriefKey')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#cbTerm .t-live .t-ghost')).toHaveCount(commandOf(scenario).lines.length ? commandOf(scenario).lines.length : 0);
  await expect(page.locator('#cbRunState')).toHaveText('Ready');
}

// The terminal holds only what a terminal prints: the command, the tool's lines,
// the explanation as # comments, and the prompt. Never a # line typed at the prompt.
async function expectTerminalOnly(page) {
  await expect(page.locator('#cbTerm > div:not(.t-cmd):not(.t-out):not(.t-err):not(.t-note):not(.t-live)')).toHaveCount(0);
  for (const note of await page.locator('#cbTerm .t-note').allTextContents()) expect(note.startsWith('# ')).toBe(true);
  for (const cmd of await page.locator('#cbTerm > .t-cmd').allTextContents()) expect(cmd).not.toMatch(/^\$ #/);
}

async function play(page, pack, scenario, { isMobile, wrong, last = false }) {
  await open(page, pack, scenario);
  await expectAtRest(page, scenario, isMobile);
  for (const select of await page.locator('#cbYaml select').all()) await expect(select).toHaveValue('');
  await expect(page.locator('#cbVerb')).toHaveText(scenario.verb || 'Send Request');
  await expect(page.locator('#cbRespTitle')).toHaveText(termTitle(scenario));
  await placeAll(page, scenario, isMobile);
  for (const [ref, value] of Object.entries(scenario.solution)) await setValue(page, ref, value, isMobile);
  await expect(page.locator('.cb-mark:not([data-state="ok"]):not([data-state="lock"])')).toHaveCount(0);

  if (wrong) {
    await setValue(page, wrong.ref, wrong.value, isMobile);
    const mark = page.locator(`.cb-mark[data-link="${wrong.link}"]`);
    await expect(mark).toHaveAttribute('data-state', 'bad');
    await expect(mark).toHaveAttribute('aria-label', /broken/);
    await expect(page.locator(`#cbLinks .cb-row[data-link="${wrong.link}"]`)).toHaveAttribute('data-state', 'bad');
    await expect(page.locator(`#cbLinks .cb-row[data-link="${wrong.link}"] .cb-row-state`)).toHaveText('Broken');
    await expect(page.locator(`#cbLinks .cb-row[data-link="${wrong.link}"] .cb-row-why`)).toContainText(wrong.why);
    await expect(page.locator(`.cb-link[data-link="${wrong.link}"]`)).toHaveAttribute('data-state', 'bad');
    // Red marks the card holding the value just changed, and no card the learner did not touch.
    await expect(page.locator(`.cb-part[data-part="${wrong.ref.split('.')[0]}"]`)).toHaveClass(/is-bad/);
    await expect(page.locator('.cb-part.is-bad')).toHaveCount(1);
    await (isMobile ? mark.tap() : mark.click());
    await expect(reasonBox(page, isMobile)).toContainText(wrong.why);
    if (isMobile) await page.locator('#cbLineBack').tap(); else await page.keyboard.press('Escape');
    await (isMobile ? page.locator('#cbSend').tap() : page.locator('#cbSend').click());
    await expect(page.locator('#cbRunState')).toHaveText('Failed');
    await expect(page.locator('#cbTerm .t-note, #cbTerm .t-err').first()).toBeVisible();
    await expectTerminalOnly(page);
    await setValue(page, wrong.ref, scenario.solution[wrong.ref], isMobile);
  }

  await (isMobile ? page.locator('#cbSend').tap() : page.locator('#cbSend').click());
  await expect(page.locator('#cbRunState')).toHaveText('Done');
  await expect(page.locator('#cbTerm .t-note').last()).toHaveText(`# ${sentences(scenario.success).at(-1)}`);
  for (const line of scenario.stdout ?? []) await expect(page.locator('#cbTerm .t-out', { hasText: line }).first()).toBeVisible();
  // The Solved pop-out, unless the pack's end has taken its place.
  if (!last) await expect(page.locator('#cbAfter')).toBeVisible();
  const typed = typedCommand(scenario);
  if (typed) await expect(page.locator('#cbTerm > .t-cmd').first()).toHaveText(typed);
  else await expect(page.locator('#cbTerm > .t-cmd')).toHaveCount(0);
  await expectTerminalOnly(page);
  const prog = await readStore(page, storeKey(pack.key));
  expect(prog.solved[scenario.key], `stars for ${scenario.key}`).toBe(wrong ? 2 : 3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
}

for (const { file, error } of LOADED.filter((p) => p.error)) {
  test(`the pack file ${file} loads`, () => { throw error; });
}

for (const pack of PACKS) {
  test(`${pack.key}: a learner solves every scenario, and a wrong value turns its line red with the reason`, async ({ page, baseURL, isMobile }) => {
    test.setTimeout(300_000);
    const problems = watchProblems(page, baseURL);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(HUB);
    await page.evaluate((k) => localStorage.removeItem(k), storeKey(pack.key));
    for (const [n, scenario] of pack.scenarios.entries()) {
      const wrong = n === 0 ? wrongValue(scenario) : null;
      if (n === 0) expect(wrong, `${scenario.key} has a wrong value that breaks a line`).not.toBeNull();
      const last = n === pack.scenarios.length - 1;
      await play(page, pack, scenario, { isMobile, wrong, last });
      if (last) {
        await expect(page.locator('#cbDone')).toBeVisible();
        await expect(page.locator('#cbDoneText')).toContainText(pack.title);
        // The Solved pop-out gives way to the pack's end, and the dialog's keys sit on one row.
        await expect(page.locator('#cbAfter')).toBeHidden();
        if (!isMobile) {
          const tops = await page.locator('.cb-done-keys .btn:visible').evaluateAll((keys) => keys.map((k) => Math.round(k.getBoundingClientRect().top)));
          expect(new Set(tops).size).toBe(1);
        }
        await page.locator('#cbDoneStay').click();
        await expect(page.locator('#cbDone')).toBeHidden();
      } else {
        await expect(page.locator('#cbNext')).toHaveText('Next Scenario');
      }
    }
    if (!isMobile) await expect(page.locator('.cb-level.is-solved')).toHaveCount(pack.scenarios.length);
    expect(problems).toEqual([]);
  });
}

test('the request walks the path with motion on, and the stars land', async ({ page, baseURL, isMobile }) => {
  const problems = watchProblems(page, baseURL);
  const scenario = FIRST.scenarios[0];
  await page.goto(HUB);
  await page.evaluate((k) => localStorage.removeItem(k), storeKey(FIRST.key));
  await open(page, FIRST, scenario);
  await placeAll(page, scenario, isMobile);
  for (const [ref, value] of Object.entries(scenario.solution)) await setValue(page, ref, value, isMobile);
  await page.locator('#cbSend').click();
  await expect(page.locator('#cbRunState')).toHaveText('Done', { timeout: 15_000 });
  await expect(page.locator('#cbTerm .t-note').first()).toHaveText(`# ${sentences(scenario.success)[0]}`);
  await expect(page.locator('#cbWon .cb-st.is-on')).toHaveCount(3);
  await expect(nextKey(page, isMobile)).toBeFocused();
  // The key keeps the stars just earned.
  await expect(page.locator('#cbMeter .cb-st.is-on')).toHaveCount(3);
  expect(problems).toEqual([]);
});

test('a send with blanks left does not run, and points at the file that still has them', async ({ page, isMobile }) => {
  const scenario = FIRST.scenarios[0];
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, FIRST, scenario);
  await placeAll(page, scenario, isMobile);
  await page.locator('#cbSend').click();
  await expect(page.locator('#cbRunState')).toHaveText('Blanks Left');
  // Nothing ran: no command typed, nothing printed, no star lost.
  await expect(page.locator('#cbTerm > .t-cmd')).toHaveCount(0);
  await expect(page.locator('#cbTerm .t-note, #cbTerm .t-err, #cbTerm .t-out')).toHaveCount(0);
  const coach = page.locator('#cbCoach');
  await expect(coach).toBeVisible();
  await expect(coach.locator('.cb-pop-body p').last()).toHaveText(/^Fill the \d+ blanks? in .+ first\.$/);
  const owner = (await coach.locator('.cb-pop-body p').last().textContent()).match(/ in (.+) first\./)[1];
  await expect(page.locator('#cbEditTitle')).toContainText(owner);
  expect((await readStore(page, storeKey(FIRST.key)))?.misses?.[scenario.key] ?? 0).toBe(0);
});

test('a half-built board survives a reload, and Reset clears it', async ({ page, isMobile }) => {
  const scenario = FIRST.scenarios.find((s) => Object.keys(s.solution).length >= 2);
  await page.goto(HUB);
  await page.evaluate((k) => localStorage.removeItem(k), storeKey(FIRST.key));
  await open(page, FIRST, scenario);
  const toPlace = scenario.parts.find((p) => !p.fixed);
  await (isMobile ? page.locator(`.cb-key[data-part="${toPlace.id}"]`).tap() : page.locator(`.cb-key[data-part="${toPlace.id}"]`).click());
  const chosen = Object.entries(scenario.solution).filter(([ref]) => {
    const id = ref.split('.')[0];
    return id === toPlace.id || scenario.parts.find((p) => p.id === id)?.fixed;
  }).slice(0, 2);
  for (const [ref, value] of chosen) await setValue(page, ref, value, isMobile);

  await page.reload();
  await expect(page.locator('#cbRoot')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#cbTitle')).toHaveText(scenario.title);
  await expect(page.locator(`.cb-part[data-part="${toPlace.id}"]`)).toBeVisible();
  await expect(page.locator(`.cb-key[data-part="${toPlace.id}"]`)).toHaveCount(0);
  await expect(page.locator('#cbSay')).toHaveText('Your board is as you left it.');
  await expect(page.locator('#cbTerm')).not.toContainText('Your board');
  for (const [ref, value] of chosen) {
    const card = page.locator(`.cb-part[data-part="${ref.split('.')[0]}"]`);
    if ((await card.getAttribute('aria-pressed')) !== 'true') await card.click();
    await expect(page.locator(`#cbYaml select[data-ref="${ref}"]`)).toHaveValue(value);
  }
  await expect(page.locator(`.cb-level[data-scenario="${scenario.key}"]`)).toHaveAttribute('aria-label', /In progress/);

  // Reset asks twice: the first press lights it and keeps its label, the second starts over.
  const reset = isMobile ? page.locator('#cbReset2') : page.locator('#cbReset');
  if (isMobile) { await page.locator('#cbMore').click(); await expect(page.locator('#cbMoreSheet')).toBeVisible(); }
  await reset.click();
  await expect(reset).toHaveClass(/is-armed/);
  await expect(reset).toHaveText('Reset');
  await reset.click();
  await expect(page.locator(`.cb-key[data-part="${toPlace.id}"]`)).toBeVisible();
  await page.reload();
  await expect(page.locator('#cbRoot')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator(`.cb-key[data-part="${toPlace.id}"]`)).toBeVisible();
  await expect(page.locator('#cbSay')).not.toHaveText('Your board is as you left it.');
  expect((await readStore(page, storeKey(FIRST.key))).drafts[scenario.key]).toBeUndefined();
});

test('the hub and the games page show how far a learner is', async ({ page, isMobile }) => {
  const scenario = FIRST.scenarios[0];
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('.bh-card')).toHaveCount(PACKS.length);
  for (const pack of PACKS) {
    await expect(page.locator(`.bh-card[data-pack="${pack.key}"] h3`)).toHaveText(pack.title);
    // Each card counts the pack's own scenarios.
    await expect(page.locator(`.bh-card[data-pack="${pack.key}"] .bh-count`)).toHaveText(`${pack.scenarios.length} ${pack.scenarios.length === 1 ? 'scenario' : 'scenarios'}`);
  }
  await expect(page.locator(`.bh-card[data-pack="${FIRST.key}"] [data-progress]`)).toBeEmpty();
  await expect(page.locator('#bhResume')).toBeHidden();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await play(page, FIRST, scenario, { isMobile, wrong: null });
  await page.goto(HUB);
  const card = page.locator(`.bh-card[data-pack="${FIRST.key}"]`);
  await expect(card.locator('[data-progress]')).toContainText(`1 of ${FIRST.scenarios.length} solved`);
  await expect(card.locator('.bh-stars')).toHaveText(`3 of ${FIRST.scenarios.length * 3}`);
  await expect(page.locator('#bhTotal')).toContainText(`3 of ${PACKS.reduce((n, p) => n + p.scenarios.length * 3, 0)}`);
  await expect(page.locator('#bhResume')).toHaveAttribute('href', `${HUB}${FIRST.key}/#${scenario.key}`);
  await card.click();
  await expect(page).toHaveURL(new RegExp(`${HUB}${FIRST.key}/`));
  await expect(page.locator('.cb-level.is-solved')).toHaveCount(1);

  // Builders is a section of its own: the site bar leads to it and marks it; on a phone the back key leads to it.
  if (isMobile) {
    await page.locator('.cb-crumb').tap();
  } else {
    const nav = page.locator('.topnav-links a[href="/builders/"]');
    await expect(nav).toHaveAttribute('aria-current', 'page');
    await nav.click();
  }
  await expect(page).toHaveURL(new RegExp(`${HUB}$`));

  await page.goto(`/games/#${FIRST.topics[0]}`);
  const tile = page.locator(`.gm-set[data-topic="${FIRST.topics[0]}"] a[data-pack="${FIRST.key}"]`);
  await expect(tile).toBeVisible();
  await expect(tile).toHaveAttribute('href', `${HUB}${FIRST.key}/`);
  await expect(tile).toContainText(`1 of ${FIRST.scenarios.length} solved`);
});

test('a started lab shows one square per scenario, and Start Over erases progress after a second press', async ({ page }) => {
  await page.goto(HUB);
  await expect(page.locator('#bhStartOver')).toBeHidden();
  await expect(page.locator('.bh-steps')).toHaveCount(0);
  const first = FIRST.scenarios[0];
  await page.evaluate(([k, scen]) => localStorage.setItem(k, JSON.stringify({ solved: { [scen]: 3 }, misses: {}, drafts: {}, last: scen, at: Date.now() })), [storeKey(FIRST.key), first.key ?? first]);
  await page.reload();
  const card = page.locator(`.bh-card[data-pack="${FIRST.key}"]`);
  await expect(card.locator('.bh-steps i')).toHaveCount(FIRST.scenarios.length);
  await expect(card.locator('.bh-steps i.is-solved')).toHaveCount(1);
  // The count and progress words are for screen readers only: the card shows a name and one sentence.
  expect((await card.locator('.bh-meta').boundingBox()).width).toBeLessThanOrEqual(1);
  const over = page.locator('#bhStartOver');
  await over.click();
  await expect(over).toHaveText('Press Again to Erase All Progress');
  expect(await page.evaluate((k) => localStorage.getItem(k), storeKey(FIRST.key))).not.toBeNull();
  await over.click();
  await expect(page.locator('#bhStartOver')).toBeHidden();
  expect(await page.evaluate((k) => localStorage.getItem(k), storeKey(FIRST.key))).toBeNull();
  await expect(page.locator('.bh-steps')).toHaveCount(0);
});

test('the first Builder\'s saved progress carries over', async ({ page }) => {
  test.skip(!PACKS.some((p) => p.key === 'kubernetes'), 'the first Builder was the Kubernetes pack');
  const k8s = PACKS.find((p) => p.key === 'kubernetes');
  await page.goto(HUB);
  await page.evaluate((keys) => { localStorage.clear(); localStorage.setItem('pfm-cluster-builder', JSON.stringify(keys)); }, k8s.scenarios.slice(0, 2).map((s) => s.key));
  await page.reload();
  await expect(page.locator('.bh-card[data-pack="kubernetes"] [data-progress]')).toContainText(`2 of ${k8s.scenarios.length} solved`);
  expect(await page.evaluate(() => localStorage.getItem('pfm-cluster-builder'))).toBeNull();
});

async function tabTo(page, selector, back = false) {
  for (let i = 0; i < 80; i++) {
    if (await page.evaluate((sel) => document.activeElement?.matches(sel), selector)) return;
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
  }
  throw new Error(`Tab never reached ${selector}`);
}

test('a keyboard learner solves a scenario with Tab, Enter and typing alone', async ({ page, isMobile, baseURL }) => {
  test.skip(isMobile, 'a keyboard journey');
  const problems = watchProblems(page, baseURL);
  const reachable = (s) => Object.entries(s.solution).every(([ref, value]) => {
    const [id, field] = ref.split('.');
    return s.parts.find((p) => p.id === id).options[field].find((o) => o.startsWith(value)) === value;
  });
  const pack = PACKS.find((p) => p.scenarios.some(reachable));
  const scenario = pack.scenarios.find(reachable);
  await page.goto(HUB);
  await page.evaluate((k) => localStorage.removeItem(k), storeKey(pack.key));
  await open(page, pack, scenario);
  await page.locator('#cbHelp').focus();
  for (const part of scenario.parts.filter((p) => !p.fixed)) {
    await tabTo(page, `.cb-key[data-part="${part.id}"]`);
    await page.keyboard.press('Enter');
    await expect(page.locator('#cbEditTitle')).toBeFocused();
    await expect(page.locator('#cbEditTitle')).toContainText(named(part));
    for (const select of await page.locator('#cbYaml select').all()) {
      await expect(select).toHaveAttribute('aria-label', new RegExp(`in the ${named(part).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    }
    await page.locator('#cbHelp').focus();
  }
  for (const [ref, value] of Object.entries(scenario.solution)) {
    const id = ref.split('.')[0];
    await page.locator('#cbHelp').focus();
    await tabTo(page, `.cb-part[data-part="${id}"]`);
    await page.keyboard.press('Enter');
    await expect(page.locator('#cbEditTitle')).toBeFocused();
    // From the keyboard a part's pop-out also says what it still needs.
    await expect(page.locator('#cbPartPop')).toBeVisible();
    await tabTo(page, `select[data-ref="${ref}"]`);
    await page.keyboard.type(value);
    await expect(page.locator(`select[data-ref="${ref}"]`)).toHaveValue(value);
    // Typing in a select keeps the focus there.
    await expect(page.locator(`select[data-ref="${ref}"]`)).toBeFocused();
  }
  await page.locator('#cbHelp').focus();
  await tabTo(page, '#cbHint', true);
  await page.keyboard.press('Enter');
  await expect(page.locator('#cbSend')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#cbRunState')).toHaveText('Done', { timeout: 15_000 });
  await expect(page.locator('#cbNext')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`#${pack.scenarios[pack.scenarios.indexOf(scenario) + 1]?.key ?? pack.scenarios[0].key}$`));

  await page.locator('#cbHelp').click();
  await expect(page.locator('#cbHow')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#cbHow')).toBeHidden();
  expect(problems).toEqual([]);
});

test('Hint points at the next connection to fix and the blank behind it, without the answer, and a second press quotes the briefing', async ({ page, isMobile }) => {
  const scenario = FIRST.scenarios[0];
  const wrong = wrongValue(scenario);
  await page.goto(HUB);
  await page.evaluate((k) => localStorage.removeItem(k), storeKey(FIRST.key));
  await open(page, FIRST, scenario);
  const box = reasonBox(page, isMobile);
  await page.locator('#cbHint').click();
  const first = scenario.parts.find((p) => !p.fixed);
  await expect(box.locator('.cb-hint-text')).toContainText(`Place the ${named(first)}`);
  if (isMobile) await page.locator('#cbLineBack').tap(); else await page.keyboard.press('Escape');
  await placeAll(page, scenario, isMobile);
  await page.locator('#cbHint').click();
  await expect(box.locator('.cb-hint-text')).toContainText('Pick a value for');
  const once = await box.locator('.cb-hint-text').textContent();
  // The second press on the same blank goes further: a briefing fact, or the part it must agree with. Never the first sentence again.
  await page.locator('#cbHint').click();
  await expect(box.locator('.cb-hint-text')).not.toHaveText(once);
  const hint = await box.locator('.cb-hint-text').textContent();
  if (/From the briefing:/.test(hint)) expect(scenario.facts.some((f) => hint.includes(f))).toBe(true);
  else expect(hint).toMatch(/must agree with|broke this/);
  if (isMobile) await page.locator('#cbLineBack').tap(); else await page.keyboard.press('Escape');
  for (const [ref, value] of Object.entries(scenario.solution)) await setValue(page, ref, value, isMobile);
  await setValue(page, wrong.ref, wrong.value, isMobile);
  await page.locator('#cbHint').click();
  const owner = scenario.parts.find((p) => p.id === wrong.ref.split('.')[0]);
  await expect(box.locator('.cb-hint-text')).toContainText(`in the ${named(owner)}`);
  await expect(box.locator('.cb-hint-text')).not.toContainText(scenario.solution[wrong.ref]);
  await expect(page.locator(`#cbYaml select[data-ref="${wrong.ref}"]`)).toHaveClass(/is-hint/);
  await expect(page.locator('#cbEditTitle')).toContainText(named(owner));
});

test('a pick moves the focus to the next empty blank, and each blank says where it sits', async ({ page, isMobile }) => {
  test.skip(isMobile, 'focus with a pointer on a laptop');
  // A file with two blanks or more, from any pack.
  const found = PACKS.flatMap((pack) => pack.scenarios.map((s) => ({ pack, s }))).find(({ s }) => s.parts.some((p) => p.fixed && (p.yaml.match(/\{\{\w+\}\}/g) ?? []).filter((t) => !(p.given && t.slice(2, -2) in p.given)).length >= 2));
  test.skip(!found, 'no fixed part with two blanks');
  const { pack, s } = found;
  const owner = s.parts.find((p) => p.fixed && (p.yaml.match(/\{\{\w+\}\}/g) ?? []).filter((t) => !(p.given && t.slice(2, -2) in p.given)).length >= 2);
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, pack, s);
  await page.locator(`.cb-part[data-part="${owner.id}"]`).click();
  const selects = page.locator('#cbYaml select');
  const firstRef = await selects.nth(0).getAttribute('data-ref');
  await selects.nth(0).selectOption(s.solution[firstRef]);
  await expect(selects.nth(1)).toBeFocused();
  for (const sel of await selects.all()) await expect(sel).toHaveAttribute('aria-label', /, in the /);
  // The Files list counts the blanks in words.
  await expect(page.locator(`.cb-file[data-part="${owner.id}"] .cb-file-mark`)).toHaveText(/^(\d+ blanks?|)$/);
});

test('a learner can open a later scenario before solving the one before it', async ({ page, isMobile }) => {
  await page.goto(HUB);
  await page.evaluate((k) => localStorage.removeItem(k), storeKey(FIRST.key));
  await page.goto(`${HUB}${FIRST.key}/`);
  await expect(page.locator('#cbRoot')).toHaveAttribute('data-ready', 'true');
  const last = FIRST.scenarios.at(-1);
  if (isMobile) {
    await page.locator('#cbStageKey').tap();
    await expect(page.locator('#cbStages')).toBeVisible();
    await page.locator('.cb-stage-row').last().tap();
  } else {
    await page.locator('.cb-level').last().click();
  }
  await expect(page).toHaveURL(new RegExp(`#${last.key}$`));
  await expect(page.locator('#cbTitle')).toHaveText(last.title);
  if (!isMobile) await expect(page.locator('#cbNotice')).toBeVisible();
});

test('on a phone, the path runs top to bottom and every control is a full finger wide', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'these checks are for a phone screen');
  for (const pack of PACKS) {
    const scenario = pack.scenarios.reduce((a, b) => (b.parts.length > a.parts.length ? b : a));
    await open(page, pack, scenario);
    const width = page.viewportSize().width;
    if (Math.max(...scenario.parts.map((p) => p.x)) > 2) await expect(page.locator('#cbBoard')).toHaveClass(/is-vertical/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), pack.key).toBeLessThanOrEqual(width);
    for (const control of await page.locator('.cb-key, #cbSend, #cbHint, #cbMore, #cbStageKey, #cbScore, .cb-crumb, #cbYaml select, .cb-tabkey').all()) {
      if (!(await control.isVisible())) continue;
      const box = await control.boundingBox();
      expect(box.height, `${pack.key}: ${await control.textContent()}`).toBeGreaterThanOrEqual(44);
      // The parts to place run in a strip that scrolls sideways on its own; everything else fits the screen.
      if (!(await control.evaluate((c) => c.matches('.cb-key, #cbYaml select')))) expect(box.x + box.width, `${pack.key}: ${await control.textContent()}`).toBeLessThanOrEqual(width);
    }
    // A long line of code scrolls sideways inside the file; the file itself fits the screen.
    const editor = await page.locator('#cbEditor').boundingBox();
    if (editor) expect(editor.x + editor.width, pack.key).toBeLessThanOrEqual(width + 1);
    const tray = page.locator('#cbTray');
    if (await tray.isVisible()) expect((await tray.boundingBox()).x + (await tray.boundingBox()).width, pack.key).toBeLessThanOrEqual(width);
    // Two columns of cards at most, each at least 128 pixels wide.
    const lefts = await page.locator('.cb-slot').evaluateAll((slots) => slots.map((s) => Math.round(s.getBoundingClientRect().left)));
    expect(new Set(lefts).size, pack.key).toBeLessThanOrEqual(2);
    for (const w of await page.locator('.cb-slot > :first-child').evaluateAll((cards) => cards.map((c) => c.getBoundingClientRect().width))) expect(w, pack.key).toBeGreaterThanOrEqual(128);
  }
});

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
async function expectBeside(pop, anchor, room) {
  const p = await pop.boundingBox(), a = await anchor.boundingBox(), r = await room.boundingBox();
  expect(overlaps(p, a), 'the pop-out covers what it points at').toBe(false);
  expect(p.x).toBeGreaterThanOrEqual(r.x - 1);
  expect(p.x + p.width).toBeLessThanOrEqual(r.x + r.width + 1);
  expect(p.y).toBeGreaterThanOrEqual(r.y - 1);
  expect(p.y + p.height).toBeLessThanOrEqual(r.y + r.height + 1);
}
// No card on the canvas sits under the pop-out.
async function expectNoCardCovered(page, pop) {
  const p = await pop.boundingBox();
  for (const card of await page.locator('.cb-slot > :first-child').all()) {
    const b = await card.boundingBox();
    if (b) expect(overlaps(p, b), `the pop-out covers ${await card.textContent()}`).toBe(false);
  }
}

for (const pack of [FIRST, BASH].filter(Boolean)) {
  test(`${pack.key}: a first-time player finishes a scenario with the text closed, led by the next-step callout`, async ({ page, baseURL, isMobile }) => {
    const problems = watchProblems(page, baseURL);
    const scenario = pack.scenarios[0];
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(HUB);
    await page.evaluate(() => localStorage.clear());
    await open(page, pack, scenario);
    await expectAtRest(page, scenario, isMobile);
    const coach = page.locator('#cbCoach');
    const steps = [];
    for (let n = 0; n < 40; n++) {
      await expect(coach).toBeVisible();
      const step = await coach.getAttribute('data-step');
      steps.push(step);
      const anchor = page.locator('[aria-describedby="cbCoach"]');
      await expect(anchor).toHaveCount(1);
      if (isMobile) {
        // On a phone the callout is one line in its own row under the diagram, so it covers no card, and says Tap.
        const c = await coach.boundingBox(), r = await page.locator('#cbBoard').boundingBox();
        expect(c.y).toBeGreaterThanOrEqual(r.y + r.height - 1);
        expect(c.height).toBeLessThan(60);
        await expect(coach).not.toContainText(/\b(Drag|Press)\b/);
      } else {
        await expectBeside(coach, anchor, page.locator('#cbStudio'));
        await expectNoCardCovered(page, coach);
      }
      if (step === 'send') {
        await expect(page.locator('#cbSend')).toHaveClass(/is-ready/);
        await anchor.click();
        break;
      }
      expect(step, 'a right value never breaks a line').not.toBe('bad');
      const ref = await anchor.getAttribute('data-ref');
      if (ref) await anchor.selectOption(scenario.solution[ref]);
      else await (isMobile ? anchor.tap() : anchor.click());
    }
    expect(steps[0]).toBe('place');
    expect(steps).toContain('fill');
    expect(steps.at(-1)).toBe('send');
    await expect(page.locator('#cbRunState')).toHaveText('Done');
    await expect(coach).toBeHidden();
    await expect(page.locator('#cbKnow')).toBeHidden();
    await expect(page.locator('#cbBriefKey')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#cbHow')).toBeHidden();
    await expect(page.locator('#cbLinkPop')).toBeHidden();
    expect((await readStore(page, storeKey(pack.key))).solved[scenario.key]).toBe(3);
    expect(problems).toEqual([]);
  });
}

test('pop-outs sit beside what they explain, cover no card, and close on Escape and an outside press', async ({ page, isMobile }) => {
  const scenario = FIRST.scenarios[0];
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, FIRST, scenario);
  const board = page.locator('#cbBoard');
  const coach = page.locator('#cbCoach');
  await expect(coach).toBeVisible();
  const toPlace = scenario.parts.find((p) => !p.fixed);
  if (!isMobile) {
    await page.keyboard.press('Escape');
    await expect(coach).toBeHidden();
  }
  await (isMobile ? page.locator(`.cb-key[data-part="${toPlace.id}"]`).tap() : page.locator(`.cb-key[data-part="${toPlace.id}"]`).click());
  await expect(coach).toBeVisible();

  // A press on a card opens its file and no pop-out; Enter on it also opens the part's pop-out, on a laptop.
  const id = Object.keys(scenario.solution)[0].split('.')[0];
  const item = scenario.parts.find((p) => p.id === id);
  const card = page.locator(`.cb-part[data-part="${id}"]`);
  await (isMobile ? card.tap() : card.click());
  await expect(page.locator('#cbPartPop')).toBeHidden();
  await expect(page.locator('#cbEditTitle')).toContainText(named(item));
  if (!isMobile) {
    await card.focus();
    await page.keyboard.press('Enter');
    const pop = page.locator('#cbPartPop');
    await expect(pop).toBeVisible();
    await expect(pop).toContainText(named(item));
    await expectBeside(pop, card, board);
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(card).toBeFocused();
  }

  // A line's mark opens its whole reason: beside the mark on a laptop, in the Line view on a phone.
  const mark = page.locator('.cb-mark').first();
  await (isMobile ? mark.tap() : mark.click());
  await expect(mark).toHaveAttribute('aria-expanded', 'true');
  if (isMobile) {
    await expect(page.locator('#cbLineView')).toBeVisible();
    await expect(page.locator('#cbStudio')).toHaveAttribute('data-tab', 'line');
    await page.locator('#cbLineBack').tap();
    await expect(page.locator('#cbLineView')).toBeHidden();
  } else {
    const bubble = page.locator('.cb-bubble');
    await expect(bubble).toBeVisible();
    await expectBeside(bubble, mark, board);
    expect((await bubble.boundingBox()).width).toBeGreaterThanOrEqual(300);
    await page.keyboard.press('Escape');
    await expect(bubble).toHaveCount(0);
    await expect(mark).toBeFocused();
  }

  // The stars and line count open the list of every connection and the star rule; an outside press closes it.
  // On a wide screen the count key is not in the bar: the diagram shows the lines.
  if (await page.locator('#cbScore').isVisible()) {
    await page.locator('#cbScore').click();
    await expect(page.locator('#cbLinkPop')).toBeVisible();
    await expect(page.locator('#cbStarRule')).toContainText('Three stars with no mistakes');
    await expect(page.locator('#cbLinks .cb-row')).toHaveCount(scenario.links.length);
  }
  const box = await board.boundingBox();
  await page.mouse.click(box.x + 6, box.y + 10);
  await expect(page.locator('#cbLinkPop')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
});

test('the briefing holds the story and every fact behind its key, and its key glows until it is read', async ({ page, isMobile }) => {
  const scenario = FIRST.scenarios[0];
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, FIRST, scenario);
  const key = page.locator('#cbBriefKey'), know = page.locator('#cbKnow');
  await expect(know).toBeHidden();
  await expect(page.locator('#cbGoal')).toHaveText(scenario.goal);
  if (isMobile) {
    await page.locator('#cbTabBrief').tap();
    await expect(know).toBeVisible();
    await expect(page.locator('#cbTabBrief')).toHaveAttribute('aria-selected', 'true');
  } else {
    await expect(key).toHaveClass(/is-new/);
    await key.click();
    await expect(know).toBeVisible();
    await expect(key).toHaveAttribute('aria-expanded', 'true');
    await expect(key).not.toHaveClass(/is-new/);
  }
  await expect(page.locator('#cbStory')).toHaveText(scenario.story);
  await expect(page.locator('#cbFacts li')).toHaveCount(scenario.facts.length);
  if (!isMobile) {
    await key.click();
    await expect(know).toBeHidden();
    await expect(key).not.toHaveClass(/is-new/);
  }
});

// The board a laptop draws for a scenario: its own parts, and in a pack that
// grows, the settled parts of the scenarios before it.
function canvasOf(pack, i) {
  const all = [...pack.scenarios[i].parts, ...settledFor(pack, i).parts];
  const at = Object.values(pack.grows ? packPlaces(all) : Object.fromEntries(all.map((p) => [p.id, p])));
  return { count: all.length, area: Math.max(...at.map((c) => c.x)) * Math.max(...at.map((c) => c.y)) };
}
const LARGEST = PACKS.flatMap((pack) => pack.scenarios.map((scenario, i) => ({ pack, scenario, ...canvasOf(pack, i) })))
  .sort((a, b) => b.count - a.count || b.area - a.area)[0];
// A phone shows one scenario at a time: its largest board is the scenario with the most parts.
const LARGEST_PHONE = PACKS.flatMap((pack) => pack.scenarios.map((scenario) => ({ pack, scenario })))
  .sort((a, b) => b.scenario.parts.length - a.scenario.parts.length)[0];
// The longest file any pack opens, by its lines.
const LONGEST = PACKS.flatMap((pack) => pack.scenarios.flatMap((scenario) => scenario.parts.map((part) => ({ pack, scenario, part }))))
  .sort((a, b) => b.part.yaml.split('\n').length - a.part.yaml.split('\n').length)[0];

for (const [width, height] of [[1280, 800], [1440, 900], [1280, 720]]) {
  test(`on a ${width} by ${height} laptop screen the keys, the sidebar and the whole of the largest board fit without scrolling`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'a laptop screen');
    await page.setViewportSize({ width, height });
    const { pack, scenario } = LARGEST;
    await page.goto(HUB);
    await page.evaluate(() => localStorage.clear());
    await open(page, pack, scenario);
    await placeAll(page, scenario, false);
    await page.evaluate(() => scrollTo(0, 0));
    const inView = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      expect(box.y, selector).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${selector} bottom`).toBeLessThanOrEqual(height);
      return box;
    };
    for (const state of ['at rest', 'with a file open']) {
      if (state === 'with a file open') await page.locator('.cb-file').first().click();
      await inView('#cbBar');
      await inView('.cb-side');
      await inView('#cbEditor');
      const board = await inView('#cbBoard');
      for (const slot of await page.locator('.cb-slot').all()) {
        const b = await slot.boundingBox();
        expect(b.y, `${state}: a part above the canvas`).toBeGreaterThanOrEqual(board.y - 1);
        expect(b.y + b.height, `${state}: a part below the canvas`).toBeLessThanOrEqual(board.y + board.height + 1);
        expect(b.x + b.width, `${state}: a part past the canvas`).toBeLessThanOrEqual(board.x + board.width + 1);
      }
    }
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
}

for (const [width, height] of [[1280, 800], [1440, 900]]) {
  test(`at ${width} by ${height} the page does not scroll and the key row keeps one height at rest, on a win and while Reset is armed`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'a laptop screen');
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // The pack with the most scenarios and its longest verb, on its last scenario.
    const pack = PACKS.reduce((a, b) => (b.scenarios.length > a.scenarios.length ? b : a));
    const scenario = pack.scenarios.at(-1);
    await page.goto(HUB);
    await page.evaluate(() => localStorage.clear());
    await open(page, pack, scenario);
    const bar = page.locator('#cbBar');
    const rest = await bar.boundingBox();
    const fits = async (label) => {
      const b = await bar.boundingBox();
      expect(b.height, label).toBe(rest.height);
      expect(await page.evaluate(() => document.documentElement.scrollHeight), `${label}: the page scrolls`).toBe(height);
      const tops = await page.locator('#cbBar .cb-keyrow > :visible').evaluateAll((keys) => keys.map((k) => Math.round(k.getBoundingClientRect().top + k.getBoundingClientRect().height / 2)));
      expect(new Set(tops).size, `${label}: the keys share one row`).toBe(1);
    };
    await fits('at rest');
    await page.locator('#cbReset').click();
    await expect(page.locator('#cbReset')).toHaveClass(/is-armed/);
    await page.mouse.move(2, height - 2);
    await fits('with Reset armed');
    await placeAll(page, scenario, false);
    for (const [ref, value] of Object.entries(scenario.solution)) await setValue(page, ref, value, false);
    await page.locator('#cbSend').click();
    await expect(page.locator('#cbRunState')).toHaveText('Done');
    await page.mouse.move(2, height - 2);
    await fits('after a win');
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
}

test('the editor and the terminal headers share one top and one height with the longest file open', async ({ page, isMobile }) => {
  test.skip(isMobile, 'side by side on a laptop');
  const { pack, scenario, part } = LONGEST;
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, pack, scenario);
  if (!part.fixed) await page.locator(`.cb-key[data-part="${part.id}"]`).click();
  await page.locator(`.cb-part[data-part="${part.id}"]`).click();
  await expect(page.locator('#cbEditTitle')).toContainText(named(part));
  // Scroll the file to its end: the header holds its place.
  await page.locator('#cbEditor').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  const a = await page.locator('#cbEditor .cb-tabs').boundingBox(), b = await page.locator('#cbResponse .cb-pane-head').boundingBox();
  expect(Math.round(a.y)).toBe(Math.round(b.y));
  expect(Math.round(a.height)).toBe(Math.round(b.height));
  // The first code line and the first terminal line sit level.
  await page.locator('#cbEditor').evaluate((e) => { e.scrollTop = 0; });
  const ln = await page.locator('#cbYaml .cb-ln').first().boundingBox(), tl = await page.locator('#cbTerm > div').first().boundingBox();
  expect(Math.abs(ln.y - tl.y)).toBeLessThanOrEqual(1);
});

test('no surface of the workbench is pure white in the light theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(HUB);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('starlight-theme', 'light'); });
  const { pack, scenario } = LARGEST;
  await open(page, pack, scenario);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const whites = await page.evaluate((white) => [...document.querySelectorAll('#cbRoot *, #cbRoot, .cb-how, .cb-how *, body')]
    .filter((e) => getComputedStyle(e).backgroundColor === white).map((e) => `${e.tagName}.${e.className}`), WHITE);
  expect(whites).toEqual([]);
});

test('on a phone the diagram, the active tab and the Send key stay in view, and the page never scrolls', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone screen');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const scenario = FIRST.scenarios[0];
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, FIRST, scenario);
  const { width, height } = page.viewportSize();
  const inView = async (label) => {
    for (const sel of ['#cbSend', '#cbBoard', '.cb-tabkey[aria-selected="true"]']) {
      const b = await page.locator(sel).boundingBox();
      expect(b, `${label}: ${sel}`).not.toBeNull();
      expect(b.y, `${label}: ${sel}`).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height, `${label}: ${sel}`).toBeLessThanOrEqual(height + 1);
      expect(b.x + b.width, `${label}: ${sel}`).toBeLessThanOrEqual(width + 1);
    }
    expect(await page.evaluate(() => scrollY), label).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight), label).toBeLessThanOrEqual(height);
  };
  await inView('at rest');
  await placeAll(page, scenario, true);
  await page.locator(`.cb-part[data-part="${Object.keys(scenario.solution)[0].split('.')[0]}"]`).tap();
  await expect(page.locator('#cbTabFile')).toHaveAttribute('aria-selected', 'true');
  await inView('with a file open');
  await page.locator('#cbSend').tap();
  await inView('after a send');
  for (const [ref, value] of Object.entries(scenario.solution)) await setValue(page, ref, value, true);
  await page.locator('#cbSend').tap();
  await expect(page.locator('#cbRunState')).toHaveText('Done');
  await expect(page.locator('#cbTabTerm')).toHaveAttribute('aria-selected', 'true');
  // The win sheet's full-width Next key is in view.
  const next = await page.locator('#cbWonNext').boundingBox();
  expect(next.y + next.height).toBeLessThanOrEqual(height);
  expect(next.y).toBeGreaterThanOrEqual(0);
  await expect(page.locator('#cbWonNext')).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('on a 360 pixel phone no card name wraps, no text is under 12 pixels, and the marks keep off the screen edge', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone screen');
  await page.setViewportSize({ width: 360, height: 640 });
  const { pack, scenario } = LARGEST_PHONE;
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, pack, scenario);
  await placeAll(page, scenario, true);
  await page.locator('#cbBoard').evaluate((b) => { b.scrollLeft = 0; b.scrollTop = 0; });
  for (const name of await page.locator('.cb-part-name').all()) {
    const lines = await name.evaluate((n) => Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)));
    expect(lines, await name.textContent()).toBe(1);
  }
  const small = await page.evaluate(() => [...document.querySelectorAll('#cbStudio *')].filter((e) => {
    if (!e.checkVisibility?.() || ![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) return false;
    return parseFloat(getComputedStyle(e).fontSize) < 12;
  }).map((e) => `${e.className}: ${e.textContent.trim().slice(0, 30)}`));
  expect(small).toEqual([]);
  const board = await page.locator('#cbBoard').boundingBox();
  for (const mark of await page.locator('.cb-mark').all()) {
    const b = await mark.boundingBox();
    if (b.x > board.x + board.width || b.x + b.width < board.x) continue;
    expect(b.x, 'a mark in the back-swipe zone').toBeGreaterThanOrEqual(16);
  }
});

test('a command scenario runs in a terminal: the command, the error in red, the reason as a comment, and back on a fix', async ({ page, isMobile }) => {
  test.skip(!BASH, 'the Bash pack is the terminal example');
  const scenario = BASH.scenarios[0];
  const wrong = wrongValue(scenario);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, BASH, scenario);
  await placeAll(page, scenario, isMobile);
  for (const [ref, value] of Object.entries(scenario.solution)) await setValue(page, ref, value, isMobile);
  await setValue(page, wrong.ref, wrong.value, isMobile);
  await page.locator('#cbSend').click();
  await expect(page.locator('#cbResponse')).toBeVisible();
  await expect(page.locator('#cbRespTitle')).toHaveText(termTitle(scenario));
  const typed = typedCommand(scenario);
  if (typed) await expect(page.locator('#cbTerm > .t-cmd').first()).toHaveText(typed);
  await expect(page.locator('#cbRunState')).toHaveText('Failed');
  await expect(page.locator('#cbTerm .t-live .t-ps')).toHaveClass(/is-bad/);
  const failing = evaluate(scenario, new Set(scenario.parts.map((p) => p.id)), { ...startValues(scenario), ...scenario.solution, [wrong.ref]: wrong.value });
  const stop = scenario.route.find((l) => failing[l].state !== 'ok');
  // The tool's own error, when the pack gives it, then the reason, word for word, as # comments.
  for (const line of [failing[stop].err ?? []].flat()) await expect(page.locator('#cbTerm .t-err', { hasText: line })).toHaveCount(1);
  await expect(page.locator('#cbTerm .t-note')).toHaveText(sentences(failing[stop].why).map((s) => `# ${s}`));
  await expectTerminalOnly(page);
  // The line count says how many lines still do not work.
  await expect(page.locator('#cbScore')).toHaveAttribute('aria-label', /not working yet/);

  // An edit dims the old output; the fixed value readies the terminal and the next run succeeds.
  await setValue(page, wrong.ref, scenario.solution[wrong.ref], isMobile);
  await expect(page.locator('#cbRunState')).toHaveText('Ready');
  await expect(page.locator('#cbTerm .is-stale').first()).toBeAttached();
  await page.locator('#cbSend').click();
  await expect(page.locator('#cbRunState')).toHaveText('Done');
  await expect(page.locator('#cbTerm .t-live .t-ps')).not.toHaveClass(/is-bad/);
  await expect(page.locator('#cbTerm .is-stale')).toHaveCount(0);

  // A pack with no command of its own types none and never a # line: the prompt waits on its own.
  const bare = PACKS.flatMap((p) => p.scenarios.map((s) => ({ p, s }))).find(({ s }) => !commandOf(s).lines.length);
  if (bare) {
    await open(page, bare.p, bare.s);
    await expect(page.locator('#cbRunState')).toHaveText('Ready');
    await expect(page.locator('#cbTerm .t-live .t-ps')).toHaveText('$ ');
    await expect(page.locator('#cbTerm .t-ghost')).toHaveCount(0);
  }
});

test('a pack that grows keeps what the earlier scenarios built on the canvas, settled and opaque', async ({ page, isMobile }) => {
  const pack = PACKS.find((p) => p.grows);
  test.skip(!pack, 'no pack grows its canvas');
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  for (const [i, scenario] of pack.scenarios.entries()) {
    await open(page, pack, scenario);
    const settled = isMobile ? [] : settledFor(pack, i).parts;
    await expect(page.locator('.cb-part.is-settled')).toHaveCount(settled.length);
    for (const p of settled) await expect(page.locator(`.cb-slot.is-settled[data-part="${p.id}"]`)).toContainText(p.display ?? p.name);
    await expect(page.locator('#cbFiles .cb-file')).toHaveCount(scenario.parts.filter((p) => p.fixed).length);
    await expect(page.locator('.cb-part.is-settled[aria-pressed], button.cb-part.is-settled')).toHaveCount(0);
    // A settled card is opaque, so no line shows through it, and no card carries a corner badge or a tag.
    for (const op of await page.locator('.cb-part.is-settled').evaluateAll((cards) => cards.map((c) => getComputedStyle(c).opacity))) expect(op).toBe('1');
    await expect(page.locator('.cb-part-mark')).toHaveCount(0);
  }
  expect(isMobile || settledFor(pack, pack.scenarios.length - 1).parts.length > 0).toBe(true);
});

test('the scenario picker fits any count from 4 to 10, and the current one stays in view', async ({ page, isMobile }) => {
  const pack = PACKS.reduce((a, b) => (b.scenarios.length > a.scenarios.length ? b : a));
  const last = pack.scenarios.at(-1);
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, pack, last);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  if (isMobile) {
    await expect(page.locator('#cbStageKey')).toHaveText(`${pack.scenarios.length} / ${pack.scenarios.length}`);
    await page.locator('#cbStageKey').tap();
    await expect(page.locator('.cb-stage-row')).toHaveCount(pack.scenarios.length);
    await expect(page.locator('.cb-stage-row[aria-current="step"]')).toContainText(last.title);
    for (const row of await page.locator('.cb-stage-row').all()) expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(48);
    return;
  }
  await expect(page.locator('.cb-level')).toHaveCount(pack.scenarios.length);
  const current = page.locator('.cb-level[aria-current="step"]');
  await expect(current).toHaveAttribute('data-scenario', last.key);
  const strip = await page.locator('.cb-pick').boundingBox(), card = await current.boundingBox();
  expect(card.x).toBeGreaterThanOrEqual(strip.x - 1);
  expect(card.x + card.width).toBeLessThanOrEqual(strip.x + strip.width + 1);
  expect((await page.locator('#cbBar').boundingBox()).height).toBeLessThan(80);
  // A scenario's title shows in a pop-out on hover.
  await current.hover();
  await expect(page.locator('.cb-tip')).toHaveText(last.title);
});

// The cards on the canvas and the next-step callout, as boxes: no card under the callout.
async function coachCovers(page) {
  return page.evaluate(() => {
    const coach = document.getElementById('cbCoach');
    if (coach.hidden || getComputedStyle(coach).visibility === 'hidden') return [];
    const c = coach.getBoundingClientRect();
    // The cards, and the only words at rest: the title and the goal, and the briefing when it is open.
    // The words at rest and the headers of the open file and the terminal.
    const words = [document.getElementById('cbBrief'), document.getElementById('cbKnow'), document.querySelector('#cbEditor .cb-tabs'), document.querySelector('#cbResponse .cb-pane-head')]
      .filter((n) => n && !n.hidden);
    const hit = (r) => r.width && c.left < r.right && r.left < c.right && c.top < r.bottom && r.top < c.bottom;
    const out = [...document.querySelectorAll('.cb-slot > :first-child'), ...words].filter((card) => hit(card.getBoundingClientRect()))
      .map((card) => (card.id ? `#${card.id}` : card.closest('#cbEditor, #cbResponse') ? `the ${card.closest('#cbEditor') ? 'editor' : 'terminal'} header` : card.textContent.trim()));
    // The Diagram label itself, beside which the line may dock.
    const label = document.getElementById('cbCanvasLabel');
    if (label?.firstChild) { const r = document.createRange(); r.selectNodeContents(label.firstChild); if (hit(r.getBoundingClientRect())) out.push('the Diagram label'); }
    // A fence's border and its label, as seen inside the diagram.
    const board = document.getElementById('cbBoard').getBoundingClientRect();
    for (const f of document.querySelectorAll('.cb-fence:not([hidden])')) {
      const r = f.getBoundingClientRect(), q = f.firstChild.getBoundingClientRect();
      const edges = [{ left: r.left, right: r.right, top: r.top - 1, bottom: r.top + 1 }, { left: r.left, right: r.right, top: r.bottom - 1, bottom: r.bottom + 1 },
        { left: r.left - 1, right: r.left + 1, top: r.top, bottom: r.bottom }, { left: r.right - 1, right: r.right + 1, top: r.top, bottom: r.bottom }]
        .map((e) => ({ ...e, top: Math.max(e.top, board.top), bottom: Math.min(e.bottom, board.bottom), width: e.right - e.left }))
        .filter((e) => e.bottom > e.top);
      if (edges.some(hit)) out.push(`the fence ${f.textContent}`);
      if (q.width && q.bottom <= board.bottom && hit(q)) out.push(`the label ${f.textContent}`);
    }
    return out;
  });
}

for (const [width, height] of [[1280, 720], [1280, 800], [1440, 900]]) {
  test(`at ${width} by ${height} the next-step callout covers no card, fence, fence label, title, goal or pane header at rest, in every scenario of every pack`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'a laptop screen');
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(HUB);
    await page.evaluate(() => localStorage.clear());
    const covered = [];
    for (const pack of PACKS) for (const scenario of pack.scenarios) {
      await open(page, pack, scenario);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      for (const card of await coachCovers(page)) covered.push(`${pack.key}/${scenario.key}: ${card}`);
    }
    expect(covered).toEqual([]);
  });
}

for (const [width, height] of [[1280, 800], [1280, 720]]) {
  test(`at ${width} by ${height} the grown board reads at 11 pixels or more, scaled to no less than 90 percent, and the page does not scroll`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'a laptop screen');
    await page.setViewportSize({ width, height });
    const { pack, scenario } = LARGEST;
    await page.goto(HUB);
    await page.evaluate(() => localStorage.clear());
    await open(page, pack, scenario);
    await placeAll(page, scenario, false);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const { small, scale } = await page.evaluate(() => {
      const grid = document.getElementById('cbGrid');
      const t = getComputedStyle(grid).transform;
      const scale = t === 'none' ? 1 : new DOMMatrix(t).a;
      const small = [...document.querySelectorAll('#cbStudio *')].filter((e) => {
        if (!e.checkVisibility?.() || ![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) return false;
        if (e.closest('.unseen')) return false;
        const size = parseFloat(getComputedStyle(e).fontSize) * (grid.contains(e) ? scale : 1);
        return size < 10.95;
      }).map((e) => `${e.className}: ${e.textContent.trim().slice(0, 24)}`);
      return { small, scale };
    });
    expect(small).toEqual([]);
    expect(scale).toBeGreaterThanOrEqual(0.9);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
  });
}

for (const vp of [null, { width: 360, height: 640 }]) {
  test(`on a ${vp ? '360 pixel' : 'Pixel 7'} phone every blank sits on the same line as the code before it`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone screen');
    if (vp) await page.setViewportSize(vp);
    for (const pack of [PACKS.find((p) => p.key === 'kubernetes'), BASH].filter(Boolean)) {
      const scenario = pack.scenarios[0];
      await page.goto(HUB);
      await page.evaluate(() => localStorage.clear());
      await open(page, pack, scenario);
      await placeAll(page, scenario, true);
      for (const part of scenario.parts) {
        if (!(part.yaml.match(/\{\{\w+\}\}/g) ?? []).some((t) => !(part.given && t.slice(2, -2) in part.given))) continue;
        await page.locator(`.cb-part[data-part="${part.id}"]`).tap();
        await expect(page.locator('#cbEditTitle')).toContainText(named(part));
        const broken = await page.evaluate(() => {
          const out = [];
          for (const sel of document.querySelectorAll('#cbYaml .cb-sel')) {
            const line = sel.closest('.cb-ln');
            line.scrollIntoView({ block: 'center', inline: 'nearest' });
            // One line of code is one line on screen, however long.
            if (line.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(line).lineHeight)) out.push(`${sel.dataset.ref}: its line wraps`);
            let n = sel.previousSibling;
            while (n && !(n.textContent ?? '').trim()) n = n.previousSibling;
            if (!n) continue;
            let rects;
            if (n.nodeType === 3) { const r = document.createRange(); r.selectNodeContents(n); rects = r.getClientRects(); } else rects = n.getClientRects();
            const before = rects[rects.length - 1], s = sel.getBoundingClientRect(), mid = (s.top + s.bottom) / 2;
            if (!before || mid < before.top || mid > before.bottom) out.push(`${sel.dataset.ref}: not on the line of "${n.textContent.trim().slice(-12)}"`);
            if (s.height < 44) out.push(`${sel.dataset.ref}: under 44 px tall`);
            // The chip takes its own width: no character of the code on either side is under it.
            const chip = sel.closest('.cb-chip').getBoundingClientRect();
            for (const side of [sel.closest('.cb-chip').previousSibling, sel.closest('.cb-chip').nextSibling]) {
              if (!side || side.nodeType !== 3 && !side.textContent) continue;
              const range = document.createRange(); range.selectNodeContents(side);
              for (const r of range.getClientRects()) {
                if (r.width && r.left < chip.right - 0.5 && chip.left < r.right - 0.5 && r.top < chip.bottom && chip.top < r.bottom) out.push(`${sel.dataset.ref}: the chip covers "${side.textContent.trim().slice(-8)}"`);
              }
            }
            // The tap area paints nothing over the line above: at the middle of each of its words, that line is on top.
            const above = line.previousElementSibling;
            if (above) {
              const walker = document.createTreeWalker(above, NodeFilter.SHOW_TEXT);
              for (let t = walker.nextNode(); t; t = walker.nextNode()) {
                for (const m of t.textContent.matchAll(/\S+/g)) {
                  const range = document.createRange(); range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length);
                  const r = range.getBoundingClientRect(), pane = document.getElementById('cbEditor').getBoundingClientRect();
                  // Only words in view; a long line scrolls sideways out of the pane.
                  if (r.left + r.width / 2 > pane.right - 2 || r.left + r.width / 2 < pane.left + 2) continue;
                  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                  if (!hit || hit.closest('.cb-ln') !== above || hit.closest('.cb-chip')) out.push(`${sel.dataset.ref}: "${m[0]}" on the line above is covered by ${hit?.className}`);
                }
              }
            }
          }
          return out;
        });
        expect(broken, `${pack.key}/${part.id}`).toEqual([]);
      }
    }
  });
}

test('on a phone the More sheet holds the theme keys, and they drive the site\'s own theme setting', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone screen');
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, FIRST, FIRST.scenarios[0]);
  await page.locator('#cbMore').tap();
  await expect(page.locator('#cbMoreSheet')).toBeVisible();
  for (const mode of ['dark', 'light']) {
    await page.locator(`.cb-theme-keys [data-mode="${mode}"]`).tap();
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    await expect(page.locator(`.cb-theme-keys [data-mode="${mode}"]`)).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('starlight-theme'))).toBe(mode);
  }
  await page.locator('.cb-theme-keys [data-mode="system"]').tap();
  expect(await page.evaluate(() => localStorage.getItem('starlight-theme'))).toBeNull();
  // Remove Part, with nothing to remove, is an ivory key with muted ink: drawn, not faded.
  const remove = page.locator('#cbRemove2');
  if (await remove.isDisabled()) expect(await remove.evaluate((b) => getComputedStyle(b).opacity)).toBe('1');
});

// A pack that grows fills its whole board by its last stage: every stage must still fit a laptop,
// keep its labels readable, and keep its fence labels clear of the line marks.
const GROWN = PACKS.find((p) => p.grows);
for (const [width, height] of [[1280, 720], [1280, 800], [1440, 900], [0, 0]]) {
  test(`every stage of the growing pack ${width ? `fits ${width} by ${height}` : 'fits a phone'} with its fence labels clear of the marks`, async ({ page, isMobile }) => {
    test.skip(!GROWN, 'no pack grows its canvas');
    test.skip(Boolean(width) === isMobile, width ? 'a laptop screen' : 'a phone screen');
    if (width) await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(HUB);
    await page.evaluate(() => localStorage.clear());
    const found = [];
    for (const scenario of GROWN.scenarios) {
      await open(page, GROWN, scenario);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const out = await page.evaluate((laptop) => {
        const out = [];
        const board = document.getElementById('cbBoard'), grid = document.getElementById('cbGrid');
        if (document.documentElement.scrollHeight > innerHeight || scrollY) out.push('the page scrolls');
        if (laptop) {
          const t = getComputedStyle(grid).transform, k = t === 'none' ? 1 : new DOMMatrix(t).a;
          if (k < 0.899) out.push(`scaled to ${k.toFixed(2)}`);
          if (board.scrollHeight > board.clientHeight + 1) out.push('the board scrolls');
        } else if (grid.offsetWidth > innerWidth + 1 && getComputedStyle(grid).getPropertyValue('--colmax').trim() !== '128px') {
          // Wider than the screen only when its two columns are already at the 128 px floor; then it pans.
          out.push(`the board is ${grid.offsetWidth} wide`);
        }
        for (const label of document.querySelectorAll('.cb-fence:not([hidden]) span')) {
          const r = label.getBoundingClientRect();
          if (label.scrollWidth > label.clientWidth + 1) out.push(`the label ${label.textContent} is cut`);
          for (const m of document.querySelectorAll('.cb-mark')) {
            const q = m.getBoundingClientRect();
            if (q.left < r.right - 0.5 && r.left < q.right - 0.5 && q.top < r.bottom - 0.5 && r.top < q.bottom - 0.5) { out.push(`a mark covers the label ${label.textContent}`); break; }
          }
        }
        return out;
      }, Boolean(width));
      for (const x of out) found.push(`${scenario.key}: ${x}`);
    }
    expect(found).toEqual([]);
  });
}

// With ten stages the key row still shows the pack's name whole, and the picker shows whole cards only.
const MOST = PACKS.reduce((a, b) => (b.scenarios.length > a.scenarios.length ? b : a));
for (const width of [1280, 1440]) {
  test(`at ${width} the key row shows the pack name whole and the picker cuts no card, on the first, a middle and the last stage`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'a laptop screen');
    await page.setViewportSize({ width, height: 800 });
    await page.goto(HUB);
    await page.evaluate(() => localStorage.clear());
    for (const scenario of [MOST.scenarios[0], MOST.scenarios[Math.floor(MOST.scenarios.length / 2)], MOST.scenarios.at(-1)]) {
      await open(page, MOST, scenario);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const r = await page.evaluate((key) => {
        const h = document.querySelector('.cb-name h1'), strip = document.querySelector('.cb-pick').getBoundingClientRect();
        const cards = [...document.querySelectorAll('.cb-level')].map((c) => {
          const a = c.getBoundingClientRect();
          return a.right <= strip.left + 0.5 || a.left >= strip.right - 0.5 ? 'out' : a.left >= strip.left - 0.5 && a.right <= strip.right + 0.5 ? 'in' : 'cut';
        });
        const current = [...document.querySelectorAll('.cb-level')].findIndex((c) => c.dataset.scenario === key);
        return { cut: h.scrollWidth > h.clientWidth + 1, cards, current };
      }, scenario.key);
      expect(r.cut, `${scenario.key}: the pack name is cut`).toBe(false);
      expect(r.cards, `${scenario.key}: a card shows cut`).not.toContain('cut');
      expect(r.cards[r.current], `${scenario.key}: the current card is out of view`).toBe('in');
    }
  });
}

test('on a laptop a long blank stays on its line of code', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a laptop screen');
  // The scenario with the longest choice of any blank.
  const all = PACKS.flatMap((pack) => pack.scenarios.map((scenario) => ({ pack, scenario })));
  const longest = (s) => Math.max(0, ...s.parts.flatMap((p) => Object.values(p.options ?? {}).flat().map((o) => String(o).length)));
  const { pack, scenario } = all.sort((a, b) => longest(b.scenario) - longest(a.scenario))[0];
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  await open(page, pack, scenario);
  await placeAll(page, scenario, false);
  for (const part of scenario.parts.filter((p) => Object.keys(p.options ?? {}).length)) {
    await page.locator(`.cb-part[data-part="${part.id}"]`).click();
    const wrapped = await page.evaluate(() => [...document.querySelectorAll('#cbYaml .cb-ln')]
      .filter((line) => line.querySelector('.cb-sel') && line.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(line).lineHeight))
      .map((line) => line.textContent.trim().slice(0, 30)));
    expect(wrapped, `${pack.key}/${part.id}`).toEqual([]);
  }
});

// A line's mark sits in the gap between cards: it may touch a card's border, never sit on the card.
test('at 1280 by 800 no line mark sits on a card, in every scenario of every pack', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a laptop screen');
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(HUB);
  await page.evaluate(() => localStorage.clear());
  const found = [];
  for (const pack of PACKS) for (const scenario of pack.scenarios) {
    await open(page, pack, scenario);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const out = await page.evaluate(() => {
      const out = [];
      const cards = [...document.querySelectorAll('.cb-slot > :first-child')].map((c) => ({ r: c.getBoundingClientRect(), name: c.textContent.trim().slice(0, 24) }));
      for (const m of document.querySelectorAll('.cb-mark')) {
        const q = m.getBoundingClientRect();
        for (const { r, name } of cards) {
          const depth = Math.min(Math.min(q.right, r.right) - Math.max(q.left, r.left), Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top));
          if (depth > 2.5) { out.push(`the mark of ${m.dataset.link} sits ${depth.toFixed(1)} px on ${name}`); break; }
        }
      }
      return out;
    });
    for (const x of out) found.push(`${pack.key}/${scenario.key}: ${x}`);
  }
  expect(found).toEqual([]);
});
