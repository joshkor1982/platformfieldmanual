import { readFileSync } from 'node:fs';
// One-pagers: find a sheet on the shelf, read it, take its PDF, open its manual.
import { test, expect } from './support/fixtures.mjs';

test('a learner filters the one-pager shelf, opens Helm, takes its PDF and opens its manual', async ({ page }) => {
  // The One-Pagers page lists categories; its View All key opens the shelf, A to Z.
  await page.goto('/onepagers/');
  await expect(page.locator('.tile').first()).toBeVisible();
  await page.getByRole('link', { name: /^View All \d+ One-Pagers$/ }).click();
  await expect(page).toHaveURL(/\/onepagers\/all\/$/);
  const sheets = page.locator('.az-group .vol');
  const total = await sheets.count();
  expect(total, 'the shelf lists the sheets').toBeGreaterThan(1);
  await expect(page.locator('.az-group .vol:visible')).toHaveCount(total);

  const filter = page.locator('#shelfFilter');
  await filter.fill('helm');
  const shown = page.locator('.az-group .vol:visible');
  await expect(shown.first()).toBeVisible();
  const titles = await shown.locator('h3').allTextContents();
  expect(titles.length).toBeLessThan(total);
  for (const title of titles) expect(title.toLowerCase()).toContain('helm');
  await expect(page.locator('#shelfNone')).toBeHidden();
  await expect(page.locator('.az-jump')).toBeHidden();

  await filter.fill('zzqqxx nothing');
  await expect(shown).toHaveCount(0);
  await expect(page.locator('#shelfNone')).toHaveText('Nothing matches. Try a shorter word.');

  await filter.fill('');
  await expect(shown).toHaveCount(total);
  await expect(page.locator('#shelfNone')).toBeHidden();

  await filter.fill('helm');
  await page.getByRole('link', { name: 'Read the Helm one-pager', exact: true }).click();
  await expect(page).toHaveURL(/\/onepagers\/helm\/$/);
  await expect(page.locator('h1')).toContainText('Helm');

  const pdf = page.locator('.op-tools').first().getByRole('link', { name: 'PDF', exact: true });
  const href = await pdf.getAttribute('href');
  // The PDF is attached to the edition's release; the file itself is in the repository.
  expect(href).toMatch(/^https:\/\/github\.com\/joshkor1982\/platformfieldmanual\/releases\/download\/v\d+\.\d+\.\d+\/helm-one-pager\.pdf$/);
  expect(readFileSync('onepagers-pdf/helm.pdf').subarray(0, 5).toString()).toBe('%PDF-');

  await page.locator('.op-tools').first().getByRole('link', { name: 'Read the Full Manual', exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/helm\/$/);
  await expect(page.locator('h1')).toContainText('Helm');
});

test('a learner goes from a one-pager to its games and back to its letter on the shelf', async ({ page }) => {
  await page.goto('/onepagers/helm/');
  await page.locator('.op-tools').first().getByRole('link', { name: 'Play the Games', exact: true }).click();
  await expect(page).toHaveURL(/\/games\/#helm$/);
  await expect(page.locator('.gm-set[data-topic="helm"]')).toBeVisible();

  await page.goBack();
  await page.locator('.op-tools').first().getByRole('link', { name: 'All One-Pagers', exact: true }).click();
  await expect(page).toHaveURL(/\/onepagers\/all\/#letter-H$/);
  await expect(page.locator('#letter-H')).toBeInViewport();
});
