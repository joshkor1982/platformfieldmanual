// The right mark and the wrong mark in each theme: theme colors, never green.
import { test, expect } from './support/fixtures.mjs';
import { COLOR_SCRIPT, answer, currentItem, greensIn, readJson, startRound } from './support/helpers.mjs';

for (const theme of ['light', 'dark']) {
  test(`in the ${theme} theme, a learner sees the right mark and the wrong mark in theme colors with no green`, async ({ page }) => {
    await page.goto('/games/helm/fault/');
    await page.locator(`#themeSeg button[data-mode="${theme}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

    const data = await readJson(page, 'gmData');
    await startRound(page, 'Start');
    await answer(page, data, await currentItem(page, data), { right: false });
    await expect(page.locator('#gmStage .gm-line.is-right')).toHaveCount(1);
    await expect(page.locator('#gmStage .gm-line.is-wrong')).toHaveCount(1);

    await page.addScriptTag({ content: COLOR_SCRIPT });
    const marks = await page.evaluate(() => {
      const { rgb, isGreen } = window.__pfmColor;
      const section = document.querySelector('section.gm');
      const style = getComputedStyle(section);
      const good = style.getPropertyValue('--gm-good').trim();
      const bad = style.getPropertyValue('--gm-bad').trim();
      const mark = (selector) => getComputedStyle(document.querySelector(selector), '::after');
      const right = mark('#gmStage .gm-line.is-right');
      const wrong = mark('#gmStage .gm-line.is-wrong');
      return {
        good, bad,
        goodIsGreen: isGreen(good), badIsGreen: isGreen(bad),
        right: { content: right.content, matches: String(rgb(right.color)) === String(rgb(good)) },
        wrong: { content: wrong.content, matches: String(rgb(wrong.color)) === String(rgb(bad)) },
      };
    });
    expect(marks.good, '--gm-good is set').not.toBe('');
    expect(marks.bad, '--gm-bad is set').not.toBe('');
    expect(marks.goodIsGreen, `--gm-good ${marks.good}`).toBe(false);
    expect(marks.badIsGreen, `--gm-bad ${marks.bad}`).toBe(false);
    expect(marks.right).toEqual({ content: '"\u2713"', matches: true });
    expect(marks.wrong).toEqual({ content: '"\u2715"', matches: true });
    expect(await greensIn(page, 'section.gm')).toEqual([]);
  });
}
