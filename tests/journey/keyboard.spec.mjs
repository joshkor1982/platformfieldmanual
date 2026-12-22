// Playing with the keyboard alone: digits pick an answer, Enter moves on.
import { test, expect } from './support/fixtures.mjs';
import { basicItems, currentCard, playRound, readJson, waitForItem } from './support/helpers.mjs';

test.skip(({ isMobile }) => isMobile, 'a phone has no keyboard to play with');

test('a learner plays a triage round with digit keys and Enter, and a stray Enter after Start does nothing', async ({ page }) => {
  await page.goto('/games/helm/triage/');
  const data = await readJson(page, 'gmData');
  const size = basicItems(data).length;

  // Enter on the start screen presses the first start key.
  await page.keyboard.press('Enter');
  await waitForItem(page, data, 1, size);
  await expect(page.locator('#gmStage')).toBeFocused();

  // A second Enter lands on the stage: it presses nothing and answers nothing.
  await page.keyboard.press('Enter');
  await expect(page.locator('#gmStage')).toBeFocused();
  await expect(page.locator('.is-pressed')).toHaveCount(0);
  await expect(page.locator('#gmStage .gm-why')).toHaveCount(0);

  await playRound(page, data, { keys: true });
  const steps = basicItems(data).reduce((sum, item) => sum + item.stages.length, 0);
  await expect(page.locator('#gmResult')).toHaveText(`${steps} of ${steps} (100%)`);

  // Enter on the result screen plays again, once the browser has moved focus
  // off the Next key the result screen hid.
  await expect(page.locator('#gmNext')).not.toBeFocused();
  await page.keyboard.press('Enter');
  await waitForItem(page, data, 1, size);
});

test('a learner opens Help from the keyboard, closes it with Escape, and closes it again with a click outside', async ({ page }) => {
  await page.goto('/games/helm/fault/');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gmPlay')).toBeVisible();

  const help = page.locator('#gmHelp');
  const box = page.locator('#gmHow');
  await help.focus();
  await page.keyboard.press('Enter');
  await expect(box).toBeVisible();
  await expect(box.locator('li')).toHaveText(['One line in the file is wrong.', 'Tap the line that causes the symptom.', 'Enter moves to the next one.']);
  // Keys do not reach the game while Help is open.
  await page.keyboard.press('1');
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await expect(page.locator('#gmStage .gm-why')).toHaveCount(0);

  await help.click();
  await expect(box).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(box).toBeHidden();
});

test('a learner ends a round from the keyboard with two presses of End Round', async ({ page }) => {
  await page.goto('/games/helm/order/');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gmPlay')).toBeVisible();
  const stop = page.locator('#gmStop');
  await stop.focus();
  await page.keyboard.press('Enter');
  await expect(stop).toHaveText('Press Again to End');
  await expect(page.locator('#gmPlay')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#gmPlay')).toBeHidden();
  await expect(page.locator('#gmResult')).toHaveText('How It Works');
});

test('a learner plays the UDS sort game with the digit keys', async ({ page }) => {
  await page.goto('/games/uds/sort/');
  const data = await readJson(page, 'gmData');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gmPlay')).toBeVisible();
  await playRound(page, data, { keys: true, wrong: [2] });
  await expect(page.locator('#gmResult')).toHaveText(new RegExp(`^${data.round - 1} of ${data.round} `));
});

test('a learner plays flash cards with keys 1 to 4 and Enter', async ({ page }) => {
  await page.goto('/flashcards/helm/');
  const deck = await readJson(page, 'fcData');
  await page.getByRole('button', { name: 'Play 10 Cards', exact: true }).click();
  for (let n = 1; n <= 10; n++) {
    await expect(page.locator('#fcCount')).toHaveText(`Card ${n} of 10`);
    const card = await currentCard(page, deck);
    const texts = await page.locator('#fcChoices .fc-choice span:last-child').allTextContents();
    await page.keyboard.press(String(texts.indexOf(card.answer) + 1));
    // The key goes down first, then the card flips and Next Card shows.
    await expect(page.locator('#fcNext')).toBeVisible();
    await expect(page.locator('#fcVerdict')).toHaveText('Correct');
    await page.keyboard.press('Enter');
  }
  await expect(page.locator('#fcResult')).toHaveText('10 of 10 (100%)');
});
