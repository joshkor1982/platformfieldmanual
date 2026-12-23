// Every top page of the site, on the desktop and on a phone.
import { test, expect } from './support/fixtures.mjs';
import { watchProblems } from './support/helpers.mjs';

const PAGES = [
  { path: '/', name: 'Home', tag: null },
  { path: '/library/', name: 'Library', tag: 'LIBRARY' },
  { path: '/manuals/', name: 'All Manuals', tag: 'MANUALS' },
  { path: '/onepagers/', name: 'One-Pagers', tag: 'ONE-PAGERS' },
  { path: '/games/', name: 'Games', tag: 'GAMES' },
  { path: '/cli/', name: 'CLI', tag: 'CLI' },
  { path: '/resources/', name: 'Cool Resources', tag: 'COOL RESOURCES' },
  { path: '/about/', name: 'About', tag: null },
  { path: '/changelog/', name: 'Changelog', tag: 'CHANGELOG' },
];

for (const { path, name, tag } of PAGES) {
  test(`a reader opens the ${name} page and finds one heading, no errors and no sideways scroll`, async ({ page, baseURL }) => {
    const problems = watchProblems(page, baseURL);
    const response = await page.goto(path, { waitUntil: 'load' });
    expect(response.status()).toBe(200);

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'the page is no wider than the screen').toBeLessThanOrEqual(0);

    // The red tag under the logo names the page; Home and About carry their own mark.
    const label = page.locator('.gm-logo .gl-call');
    if (tag) await expect(label).toHaveText(tag);
    else await expect(label).toHaveCount(0);

    // Late requests, such as fonts and images below the fold, count too.
    await page.waitForLoadState('networkidle');
    expect(problems).toEqual([]);
  });
}

test('a reader searches the manuals from a page outside the manuals and opens a result', async ({ page }) => {
  await page.goto('/library/');
  await page.locator('#siteSearchKey').click();
  await expect(page.locator('#siteSearch')).toBeVisible();
  await page.locator('#siteSearchInput').fill('kubectl');
  const first = page.locator('#siteSearchList a').first();
  await expect(first).toBeVisible();
  await expect(first).toHaveAttribute('href', /\/docs\//);
  // The page is no wider than the screen with the box open.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.locator('#siteSearchList a').first().click();
  await expect(page).toHaveURL(/\/docs\//);
});
