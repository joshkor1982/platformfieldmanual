// Steps a learner takes, shared by the journey specs. Every answer comes from
// the data the page itself carries (#gmData for a game, #fcData for a deck),
// so a content edit does not break a test.
import { expect } from './fixtures.mjs';

// What the game calls one item in its counter, as the engine names it.
export const UNIT = { fault: 'File', triage: 'Incident', builder: 'Command', sort: 'Task', order: 'Flow' };

export const isAdvanced = (item) => Boolean(item) && !Array.isArray(item) && item.level === 'advanced';

export async function readJson(page, id) {
  return JSON.parse(await page.locator(`#${id}`).textContent());
}

// The items a default round plays, and the items of the advanced round.
export function basicItems(data) {
  const basic = data.items.filter((item) => !isAdvanced(item));
  return basic.length ? basic : data.items;
}
export function advancedItems(data) {
  return data.items.some((item) => !isAdvanced(item)) ? data.items.filter(isAdvanced) : [];
}

// Start a round with the named key, or the first key when none is named.
export async function startRound(page, label) {
  const buttons = page.locator('#gmStartBtns');
  await (label ? buttons.getByRole('button', { name: label, exact: true }) : buttons.locator('.gm-primary')).click();
  await expect(page.locator('#gmPlay')).toBeVisible();
}

// The number of items in the round on show, from the counter ("File 1 of 4").
export async function roundSize(page) {
  const text = await page.locator('#gmCount').textContent();
  return Number(text.match(/of (\d+)$/)[1]);
}

export async function waitForItem(page, data, n, total) {
  await expect(page.locator('#gmCount')).toHaveText(`${UNIT[data.kind]} ${n} of ${total}`);
}

// The item on the stage, found in the page's data by the text it shows.
export async function currentItem(page, data) {
  const stage = page.locator('#gmStage');
  let text;
  let match;
  if (data.kind === 'builder') {
    text = await stage.locator('.gm-ask').first().textContent();
    match = (item) => item.prompt === text;
  } else if (data.kind === 'sort') {
    text = await stage.locator('.gm-task').textContent();
    match = (item) => item[0] === text;
  } else {
    text = await stage.locator('h2').first().textContent();
    match = (item) => item.title === text;
  }
  const found = data.items.filter(match);
  expect(found, `exactly one item shows "${text}"`).toHaveLength(1);
  return found[0];
}

async function orderOnShow(page) {
  return page.locator('#gmStage ol.gm-order').first().locator('li > span:nth-child(2)').allTextContents();
}

// Answer the item on the stage. `right: false` gives a wrong answer.
// `keys: true` answers a triage or sort item with the digit keys.
export async function answer(page, data, item, { right = true, wrongFirst = false, keys = false } = {}) {
  const stage = page.locator('#gmStage');
  if (data.kind === 'fault') {
    const lines = stage.locator('.gm-line');
    await expect(lines).toHaveCount(item.lines.length);
    await lines.nth(right ? item.bad : (item.bad + 1) % item.lines.length).click();
  } else if (data.kind === 'order') {
    if (right) {
      // Move each step up into its place with the arrow keys on screen.
      for (let guard = 0; guard < item.steps.length ** 2; guard++) {
        const rows = await orderOnShow(page);
        const at = rows.findIndex((text, i) => text !== item.steps[i]);
        if (at === -1) break;
        await stage.getByRole('button', { name: `Move up: ${item.steps[at]}`, exact: true }).click();
      }
      expect(await orderOnShow(page)).toEqual(item.steps);
    }
    await stage.getByRole('button', { name: 'Check the Order', exact: true }).click();
  } else if (data.kind === 'builder') {
    const words = item.tiles ?? [...item.base, ...item.flags];
    // Leaving out the first word is wrong: the command must start with it.
    const wrongWords = words.length > 1 ? words.slice(1) : [...words, item.extras[0]];
    for (const word of right ? words : wrongWords) {
      await stage.locator('.gm-pool').getByRole('button', { name: word, exact: true, disabled: false }).first().click();
    }
    await stage.getByRole('button', { name: 'Check', exact: true }).click();
  } else if (data.kind === 'sort') {
    const at = data.tools.indexOf(item[1]);
    const pick = right ? at : (at + 1) % data.tools.length;
    if (keys) await page.keyboard.press(String(pick + 1));
    else await stage.locator('.gm-choice').nth(pick).click();
  } else if (data.kind === 'triage') {
    for (let s = 0; s < item.stages.length; s++) {
      await expect(stage.locator('.gm-step').last()).toHaveText(`Step ${s + 1} of ${item.stages.length}`);
      const list = stage.locator('.gm-choices').last();
      const texts = await list.locator('.gm-choice-text').allTextContents();
      const best = texts.indexOf(item.stages[s].options.find((o) => o[1])[0]);
      expect(best, 'the best next step is on screen').toBeGreaterThanOrEqual(0);
      const choose = async (i) => {
        if (keys) await page.keyboard.press(String(i + 1));
        else await list.locator('.gm-choice').nth(i).click();
      };
      if ((wrongFirst || !right) && s === 0) {
        await choose(texts.findIndex((_, i) => i !== best));
        await expect(stage.locator('.gm-why .v').last()).toHaveText('Not the Best Next Step. Choose Again');
      }
      await choose(best);
      await expect(stage.locator('.gm-why.is-right').last()).toBeVisible();
      if (s < item.stages.length - 1) {
        const go = stage.getByRole('button', { name: 'Continue', exact: true });
        if (keys) {
          await expect(go).toBeFocused();
          await page.keyboard.press('Enter');
        } else {
          await go.click();
        }
      }
    }
  }
  await expect(stage.locator('.gm-why').last()).toBeVisible();
}

// Play the items of the round on show from position `from`, then reach the
// result screen. `wrong` holds the 1-based positions to answer wrongly.
// `keys: true` plays with the digit keys and Enter.
export async function playRound(page, data, { wrong = [], from = 1, keys = false } = {}) {
  const total = await roundSize(page);
  for (let n = from; n <= total; n++) {
    await waitForItem(page, data, n, total);
    const item = await currentItem(page, data);
    const right = !wrong.includes(n);
    await answer(page, data, item, { right, keys });
    // A right answer in the sort game moves on by itself.
    if (data.kind === 'sort' && right) continue;
    const next = page.locator('#gmNext');
    await expect(next).toHaveText(n < total ? 'Next' : 'See My Score');
    if (keys) {
      await expect(next).toBeFocused();
      await page.keyboard.press('Enter');
    } else {
      await next.click();
    }
  }
  await expect(page.locator('#gmDone')).toBeVisible();
  await expect(page.locator('#gmPlay')).toBeHidden();
  return total;
}

// Flash cards.
export async function currentCard(page, deck) {
  const name = await page.locator('#fcName').textContent();
  const card = deck.cards.find((c) => c.name === name);
  expect(card, `a card is named "${name}"`).toBeTruthy();
  return card;
}

// Pick the right answer, or a wrong one. Returns the text picked.
export async function pickCard(page, card, right) {
  const choices = page.locator('#fcChoices .fc-choice');
  await expect(choices.first()).toBeVisible();
  const texts = await choices.locator('span:last-child').allTextContents();
  const at = right ? texts.indexOf(card.answer) : texts.findIndex((t) => t !== card.answer);
  expect(at, 'the answer to pick is on screen').toBeGreaterThanOrEqual(0);
  await choices.nth(at).click();
  // The verdict of the last card stays on the hidden back face until the
  // next pick, so wait for the flip before reading it.
  await expect(page.locator('#fcCard')).toHaveClass(/is-flipped/);
  await expect(page.locator('#fcVerdict')).toHaveText(right ? 'Correct' : 'Not Quite');
  return texts[at];
}

export async function playDeck(page, deck, { wrong = [] } = {}) {
  const count = await page.locator('#fcCount').textContent();
  const total = Number(count.match(/of (\d+)$/)[1]);
  for (let n = 1; n <= total; n++) {
    await expect(page.locator('#fcCount')).toHaveText(`Card ${n} of ${total}`);
    await pickCard(page, await currentCard(page, deck), !wrong.includes(n));
    await expect(page.locator('#fcNext')).toHaveText(n < total ? 'Next Card' : 'See My Score');
    await page.locator('#fcNext').click();
  }
  await expect(page.locator('#fcDone')).toBeVisible();
  return total;
}

// Colors, as the browser draws them. A canvas turns any CSS color (rgb(),
// color(srgb ...), a color-mix result) into red, green and blue.
export const COLOR_SCRIPT = `
  window.__pfmColor = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rgb = (value) => {
      if (!value || value === 'none' || value === 'transparent') return null;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0)';
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return d[3] ? [d[0], d[1], d[2]] : null;
    };
    const hsl = ([r, g, b]) => {
      r /= 255; g /= 255; b /= 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
      if (max === min) return [0, 0, l];
      const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return [h * 60, s, l];
    };
    // Green: a hue between yellow-green and teal, with real saturation.
    const isGreen = (value) => {
      const c = rgb(value);
      if (!c) return false;
      const [h, s, l] = hsl(c);
      return h >= 70 && h <= 170 && s >= 0.2 && l > 0.08 && l < 0.92;
    };
    const isRed = (value) => {
      const c = rgb(value);
      if (!c) return false;
      const [h, s] = hsl(c);
      return (h <= 20 || h >= 340) && s >= 0.3;
    };
    return { rgb, hsl, isGreen, isRed };
  })();
`;

// Every green the game section draws, on its elements and their marks.
export async function greensIn(page, selector) {
  await page.addScriptTag({ content: COLOR_SCRIPT });
  return page.evaluate((sel) => {
    const { isGreen } = window.__pfmColor;
    const props = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color'];
    const found = [];
    for (const el of document.querySelectorAll(`${sel}, ${sel} *`)) {
      for (const pseudo of [null, '::before', '::after']) {
        const style = getComputedStyle(el, pseudo);
        if (pseudo && style.content === 'none') continue;
        for (const prop of props) {
          const value = style.getPropertyValue(prop);
          if (isGreen(value)) found.push(`${el.tagName.toLowerCase()}.${el.className}${pseudo ?? ''} ${prop}: ${value}`);
        }
      }
    }
    return found;
  }, selector);
}

// Problems a page shows in the console or the network, for one origin.
export function watchProblems(page, origin) {
  const problems = [];
  page.on('console', (message) => { if (message.type() === 'error') problems.push(`console: ${message.text()}`); });
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('requestfailed', (request) => {
    if (request.url().startsWith(origin)) problems.push(`failed: ${request.url()} ${request.failure()?.errorText}`);
  });
  page.on('response', (response) => {
    if (response.url().startsWith(origin) && response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  return problems;
}
