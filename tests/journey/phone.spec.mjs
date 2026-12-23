// What only a phone shows: touch-sized controls and a game that takes the screen.
import { test, expect } from './support/fixtures.mjs';
import { readJson, startRound } from './support/helpers.mjs';

test.skip(({ isMobile }) => !isMobile, 'these checks are for a phone screen');

test('on a phone, a learner reaches every move key of the order game and each is at least 44 pixels tall', async ({ page }) => {
  await page.goto('/games/helm/order/');
  const data = await readJson(page, 'gmData');
  expect(data.kind).toBe('order');
  await startRound(page, 'Start');
  const keys = page.locator('#gmStage .gm-move');
  const count = await keys.count();
  expect(count).toBeGreaterThan(0);
  const width = page.viewportSize().width;
  for (let i = 0; i < count; i++) {
    const key = keys.nth(i);
    await key.scrollIntoViewIfNeeded();
    const box = await key.boundingBox();
    expect(box.height, `move key ${i + 1} height`).toBeGreaterThanOrEqual(44);
    expect(box.x, `move key ${i + 1} starts on screen`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `move key ${i + 1} ends on screen`).toBeLessThanOrEqual(width);
  }
  // A tap reaches an enabled key: nothing covers it.
  const enabled = page.locator('#gmStage .gm-move:not(:disabled)').first();
  await enabled.tap({ trial: true });
  await enabled.tap();
});

test('on a phone, a game page hides the small logo so the game has the screen', async ({ page }) => {
  await page.goto('/games/helm/fault/');
  await expect(page.locator('.gm-logo.small')).toHaveCount(1);
  await expect(page.locator('.gm-logo.small')).toBeHidden();
  await expect(page.locator('h1')).toBeInViewport();
});

test('on a phone, a flipped flash card keeps its verdict, its answer and its Learn More key inside the card', async ({ page }) => {
  await page.goto('/flashcards/ansible/');
  const start = page.locator('#fcStartBtns button').first();
  if (await start.isVisible()) await start.tap();
  for (let card = 1; card <= 6; card++) {
    await page.locator('.fc-choice').first().tap();
    await expect(page.locator('#fcCard')).toHaveClass(/is-flipped/);
    await expect(page.locator('#fcNext')).toBeVisible();
    const spill = await page.evaluate(() => {
      const face = document.querySelector('.fc-back').getBoundingClientRect();
      const parts = [...document.querySelectorAll('.fc-back > *')].filter((el) => !el.hidden && el.offsetParent !== null);
      return Math.max(...parts.map((el) => { const box = el.getBoundingClientRect(); return Math.max(face.top - box.top, box.bottom - face.bottom); }));
    });
    expect(spill, `card ${card} content outside the card, in pixels`).toBeLessThanOrEqual(0);
    await page.locator('#fcNext').tap();
    await expect(page.locator('#fcCard')).not.toHaveClass(/is-flipped/);
  }
});

test('on a phone, the closing note of a one-pager sits straight with room under it', async ({ page }) => {
  await page.goto('/onepagers/helm/');
  const note = page.locator('.op-sticky');
  await note.scrollIntoViewIfNeeded();
  expect(await note.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  const gap = await page.evaluate(() => {
    const box = document.querySelector('.op-nuggets').getBoundingClientRect();
    const tag = document.querySelector('.op-sticky').getBoundingClientRect();
    return { below: box.bottom - tag.bottom, left: tag.left - box.left, right: box.right - tag.right };
  });
  expect(gap.below, 'space under the note').toBeGreaterThanOrEqual(8);
  expect(gap.left, 'note stays inside its box on the left').toBeGreaterThanOrEqual(0);
  expect(gap.right, 'note stays inside its box on the right').toBeGreaterThanOrEqual(0);
});
