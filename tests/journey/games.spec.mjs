// Each kind of game, played to its result screen, and what a wrong answer shows.
import { test, expect } from './support/fixtures.mjs';
import {
  COLOR_SCRIPT, advancedItems, answer, basicItems, currentItem, greensIn, playRound, readJson, startRound, waitForItem,
} from './support/helpers.mjs';

const pct = (score, total) => `${score} of ${total} (${Math.round((score / total) * 100)}%)`;

test('a wrong answer in Find the Fault shows Not Quite, a red cross, no green, the reason and Learn More into the manual', async ({ page }) => {
  await page.goto('/games/helm/fault/');
  const data = await readJson(page, 'gmData');
  await startRound(page, 'Start');
  const item = await currentItem(page, data);
  await answer(page, data, item, { right: false });

  const why = page.locator('#gmStage .gm-why');
  await expect(why.locator('.v')).toHaveText('Not Quite');
  await expect(why).not.toHaveClass(/is-right/);
  await expect(why).toContainText(item.why);
  await expect(why.locator('code')).toHaveText(item.fix);
  await expect(page.locator('#gmStage .gm-line.is-wrong')).toHaveCount(1);
  await expect(page.locator('#gmStage .gm-line.is-right')).toHaveCount(1);
  await expect(page.locator('#gmStreak')).toHaveText('Streak 0');

  await page.addScriptTag({ content: COLOR_SCRIPT });
  const cross = await page.locator('#gmStage .gm-line.is-wrong').evaluate((el) => {
    const mark = getComputedStyle(el, '::after');
    return { content: mark.content, red: window.__pfmColor.isRed(mark.color) };
  });
  expect(cross).toEqual({ content: '"\u2715"', red: true });
  expect(await greensIn(page, 'section.gm')).toEqual([]);

  const more = why.locator('a.gm-more');
  await expect(more).toHaveText('Learn More');
  expect(await more.getAttribute('href')).toBe(item.ref);
  const [manual] = await Promise.all([page.context().waitForEvent('page'), more.click()]);
  await manual.waitForLoadState();
  const url = new URL(manual.url());
  expect(url.pathname).toBe('/docs/helm/');
  expect(url.hash, 'Learn More opens a section, not the top of the manual').not.toBe('');
  await expect(manual.locator(`[id="${decodeURIComponent(url.hash.slice(1))}"]`)).toHaveCount(1);
  await manual.close();
});

test('a learner moves each flow into order with the arrows, misses one and replays the one missed', async ({ page }) => {
  await page.goto('/games/helm/order/');
  const data = await readJson(page, 'gmData');
  const basic = basicItems(data);
  await startRound(page, 'Start');

  // Checking the order as dealt is wrong: the deal is never the right order.
  await waitForItem(page, data, 1, basic.length);
  const first = await currentItem(page, data);
  await answer(page, data, first, { right: false });
  await expect(page.locator('#gmStage .gm-why .v')).toHaveText(new RegExp(`^Not Quite: \\d+ of ${first.steps.length} in the Right Place$`));
  await expect(page.locator('#gmStage .gm-step')).toHaveText('The Right Order');
  await expect(page.locator('#gmStage ol.gm-order').last().locator('li > span:nth-child(2)')).toHaveText(first.steps);
  await page.locator('#gmNext').click();

  await playRound(page, data, { from: 2 });
  await expect(page.locator('#gmResult')).toHaveText(pct(basic.length - 1, basic.length));
  await expect(page.locator('#gmMissed')).toContainText(first.title);

  await page.getByRole('button', { name: 'Replay the Ones I Missed', exact: true }).click();
  await waitForItem(page, data, 1, 1);
  expect(await currentItem(page, data)).toEqual(first);
  await playRound(page, data);
  await expect(page.locator('#gmResult')).toHaveText(pct(1, 1));
  await expect(page.locator('#gmResultNote')).toHaveText('A replay of the ones you missed. It does not change your best round.');
  await expect(page.locator('#gmBest')).toHaveText(`Best ${basic.length - 1} of ${basic.length}`);
});

test('a learner builds each command from tiles, takes a tile back out, clears the line and checks it', async ({ page }) => {
  await page.goto('/games/helm/builder/');
  const data = await readJson(page, 'gmData');
  await startRound(page);
  const total = await page.locator('#gmCount').textContent().then((t) => Number(t.match(/of (\d+)$/)[1]));
  const stage = page.locator('#gmStage');
  const command = stage.locator('.gm-cmd');
  const pool = stage.locator('.gm-pool');
  const check = stage.getByRole('button', { name: 'Check', exact: true });

  const item = await currentItem(page, data);
  const words = item.tiles ?? [...item.base, ...item.flags];
  await expect(check).toBeDisabled();
  await pool.getByRole('button', { name: words[0], exact: true, disabled: false }).first().click();
  await expect(command.locator('.gm-tile')).toHaveText([words[0]]);
  await command.getByRole('button', { name: `Remove ${words[0]}`, exact: true }).click();
  await expect(command.locator('.gm-tile')).toHaveCount(0);
  await expect(check).toBeDisabled();

  await pool.getByRole('button', { name: words[0], exact: true, disabled: false }).first().click();
  await pool.getByRole('button', { name: words[1], exact: true, disabled: false }).first().click();
  await expect(command.locator('.gm-tile')).toHaveCount(2);
  await stage.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(command.locator('.gm-tile')).toHaveCount(0);

  await answer(page, data, item);
  await expect(stage.locator('.gm-why')).toHaveClass(/is-right/);
  await expect(stage.locator('.gm-why code')).toHaveText(words.join(' '));
  await page.locator('#gmNext').click();

  await playRound(page, data, { from: 2, wrong: [2] });
  await expect(page.locator('#gmResult')).toHaveText(pct(total - 1, total));
});

test('a learner works each incident, choosing a wrong step first and then the best one', async ({ page }) => {
  await page.goto('/games/helm/triage/');
  const data = await readJson(page, 'gmData');
  const basic = basicItems(data);
  await startRound(page, 'Start');
  await playRound(page, data, { wrong: [1] });
  // Each step scores on its first choice, so the round counts steps.
  const steps = basic.reduce((sum, item) => sum + item.stages.length, 0);
  await expect(page.locator('#gmResult')).toHaveText(pct(steps - 1, steps));
  await expect(page.locator('#gmMissed')).toContainText(basic[0].title);
  await expect(page.locator('#gmMissed')).toContainText('The best move at each step:');
});

test('a learner names the UDS tool for each task against the clock in a short round', async ({ page }) => {
  await page.goto('/games/uds/sort/');
  const data = await readJson(page, 'gmData');
  expect(data.kind).toBe('sort');
  const all = basicItems(data).length;
  await expect(page.locator('#gmStartBtns button')).toHaveText([`Play ${data.round}`, `Play All ${all}`]);
  await startRound(page, `Play ${data.round}`);
  await expect(page.locator('#gmClock')).toHaveText(/^Time \d+\.\d s$/);
  await playRound(page, data, { wrong: [1] });
  await expect(page.locator('#gmResult')).toHaveText(pct(data.round - 1, data.round));
  await expect(page.locator('#gmResultNote')).toHaveText(/^Time: \d+\.\d s\. /);
});

test('a learner plays the Advanced Round of a game that has advanced items', async ({ page }) => {
  await page.goto('/games/helm/order/');
  const data = await readJson(page, 'gmData');
  const advanced = advancedItems(data);
  expect(advanced.length, 'the Helm flows include advanced ones').toBeGreaterThan(0);
  await expect(page.locator('#gmCount')).toHaveText(new RegExp(`${advanced.length} more in the advanced round\\.$`));
  await startRound(page, 'Advanced Round');
  await waitForItem(page, data, 1, advanced.length);
  expect(advanced).toContainEqual(await currentItem(page, data));
  await playRound(page, data);
  await expect(page.locator('#gmResult')).toHaveText(pct(advanced.length, advanced.length));
});

test('a game without advanced items offers no Advanced Round', async ({ page }) => {
  // The UDS sort game has no advanced tasks.
  await page.goto('/games/uds/sort/');
  const data = await readJson(page, 'gmData');
  expect(advancedItems(data)).toEqual([]);
  await expect(page.locator('#gmStartBtns')).not.toContainText('Advanced Round');
});

test('a learner reloads in the middle of a round and on the result screen, then starts over and ends the round', async ({ page }) => {
  await page.goto('/games/helm/fault/');
  const data = await readJson(page, 'gmData');
  const size = basicItems(data).length;
  await startRound(page, 'Start');
  await answer(page, data, await currentItem(page, data));
  await page.locator('#gmNext').click();
  await waitForItem(page, data, 2, size);
  const second = await currentItem(page, data);

  await page.reload();
  await waitForItem(page, data, 2, size);
  expect(await currentItem(page, data)).toEqual(second);
  await expect(page.locator('#gmScore')).toHaveText('Score 1');

  await page.getByRole('button', { name: 'Start Over', exact: true }).click();
  await waitForItem(page, data, 1, size);
  await expect(page.locator('#gmScore')).toHaveText('Score 0');

  const stop = page.locator('#gmStop');
  await stop.click();
  await expect(stop).toHaveText('Press Again to End');
  await expect(page.locator('#gmPlay')).toBeVisible();
  await stop.click();
  await expect(page.locator('#gmResult')).toHaveText('How It Works');
  await expect(page.locator('#gmStartBtns')).toBeVisible();
  await expect(stop).toHaveText('End Round');

  await startRound(page, 'Start');
  await playRound(page, data, { wrong: [size] });
  await page.reload();
  await expect(page.locator('#gmResult')).toHaveText(pct(size - 1, size));
  await expect(page.locator('#gmCount')).toHaveText('Round finished');
  await expect(page.locator('#gmMissed')).toContainText(basicItems(data)[size - 1].title);
});
