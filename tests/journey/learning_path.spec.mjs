// A learner's whole path through one topic: find it, play it, come back to it.
import { test, expect } from './support/fixtures.mjs';
import { basicItems, playRound, readJson, startRound } from './support/helpers.mjs';

async function pickTopic(page, key, search) {
  await page.locator('#gmPick').click();
  const dialog = page.locator('#gmDialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('#gmFilter').fill(search);
  await dialog.locator(`.gm-row[data-key="${key}"]`).click();
  await expect(dialog).toBeHidden();
}

test('a learner opens Games from the home page, picks Helm, scores full marks in Find the Fault and plays again', async ({ page }) => {
  await page.goto('/');
  await page.locator('.topnav-links').getByRole('link', { name: 'Games', exact: true }).click();
  await expect(page).toHaveURL(/\/games\/$/);
  await expect(page.locator('#gmHeading')).toHaveText('Pick a Topic to Play');

  await pickTopic(page, 'helm', 'helm');
  await expect(page).toHaveURL(/\/games\/#helm$/);
  await expect(page.locator('#gmHeading')).toHaveText('Helm');
  const cards = page.locator('.gm-set[data-topic="helm"]');
  await expect(cards).toBeVisible();
  await expect(cards.locator('a.tile[data-kind="flashcards"]')).toBeVisible();
  await expect(cards.locator('a.tile[data-kind="fault"]')).toBeVisible();

  await cards.locator('a.tile[data-kind="fault"]').click();
  await expect(page).toHaveURL(/\/games\/helm\/fault\/$/);
  await expect(page.locator('h1')).toHaveText('Helm: Find the Fault');

  const data = await readJson(page, 'gmData');
  const size = basicItems(data).length;
  await startRound(page, 'Start');
  expect(await playRound(page, data)).toBe(size);

  await expect(page.locator('#gmResult')).toHaveText(`${size} of ${size} (100%)`);
  await expect(page.locator('#gmGrade')).toHaveText('Perfect Round');
  await expect(page.locator('#gmResultNote')).toHaveText('That is your best round in this game.');
  await expect(page.locator('#gmBest')).toHaveText(`Best ${size} of ${size}`);
  await expect(page.locator('#gmRetry')).toBeHidden();

  await page.getByRole('button', { name: 'Play Again', exact: true }).click();
  await expect(page.locator('#gmPlay')).toBeVisible();
  await expect(page.locator('#gmCount')).toHaveText(`File 1 of ${size}`);
  await expect(page.locator('#gmScore')).toHaveText('Score 0');
});

test('a learner reads the Helm manual and follows its One-Pager and Games links', async ({ page }) => {
  await page.goto('/docs/helm/');
  const formats = page.locator('nav.doc-formats');
  await formats.getByRole('link', { name: /One-Pager/ }).click();
  await expect(page).toHaveURL(/\/onepagers\/helm\/$/);
  await expect(page.locator('h1')).toContainText('Helm');

  await page.goBack();
  await expect(page).toHaveURL(/\/docs\/helm\/$/);
  await formats.getByRole('link', { name: /Games/ }).click();
  await expect(page).toHaveURL(/\/games\/#helm$/);
  await expect(page.locator('#gmHeading')).toHaveText('Helm');
  await expect(page.locator('.gm-set[data-topic="helm"]')).toBeVisible();
  await expect(page.locator('.gm-set:visible')).toHaveCount(1);
});

test('a learner goes back from a game to the topic cards and forward to the game again', async ({ page }) => {
  await page.goto('/games/');
  await pickTopic(page, 'helm', 'helm');
  const cards = page.locator('.gm-set[data-topic="helm"]');
  await cards.locator('a.tile[data-kind="order"]').click();
  await expect(page).toHaveURL(/\/games\/helm\/order\/$/);
  await expect(page.locator('h1')).toHaveText('Helm: Put It in Order');

  await page.goBack();
  await expect(page).toHaveURL(/\/games\/#helm$/);
  await expect(page.locator('#gmHeading')).toHaveText('Helm');
  await expect(cards).toBeVisible();

  await page.goForward();
  await expect(page).toHaveURL(/\/games\/helm\/order\/$/);
  await expect(page.locator('h1')).toHaveText('Helm: Put It in Order');
  await expect(page.locator('#gmStartBtns')).toBeVisible();
});
