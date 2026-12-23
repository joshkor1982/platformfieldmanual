// A reader in another language reaches the English-only games and gets back.
import { readFileSync } from 'node:fs';
import { test, expect } from './support/fixtures.mjs';

const catalog = (code) => JSON.parse(readFileSync(new URL(`../../src/i18n/${code}.json`, import.meta.url), 'utf8')).messages;

test('a Spanish reader goes from the Spanish library to Games, sees the navigation in Spanish and returns', async ({ page }) => {
  const es = catalog('es');
  await page.goto('/es/library/');
  const games = page.locator('.topnav-links').getByRole('link', { name: 'Games', exact: true });
  await expect(games).toHaveAttribute('href', '/games/?lang=es');
  await games.click();
  await expect(page).toHaveURL(/\/games\/\?lang=es$/);

  const nav = page.locator('.topnav-links');
  const library = nav.locator('a').filter({ hasText: es.Library });
  await expect(library).toHaveCount(1);
  // All Manuals is a key on the Library page, not a link in the menu.
  await expect(nav.locator('a').filter({ hasText: es['All Manuals'] })).toHaveCount(0);
  await expect(page.locator('main p.translation-note')).toHaveText(es['This content is in English.']);
  expect(new URL(await library.getAttribute('href'), page.url()).pathname).toBe('/es/library/');
  // The language menu names the reader's language, not English.
  await expect(page.locator('.pfm-language select')).toHaveValue('/games/?lang=es');

  // A game card inside the page keeps the language as well.
  const card = page.locator('.gm-set[data-topic="helm"] a[data-kind="fault"]');
  expect(new URL(await card.getAttribute('href'), page.url()).search).toBe('?lang=es');

  await library.click();
  await expect(page).toHaveURL(/\/es\/library\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
});

test('a reader switches the language of a game page to French and back to English without a missing page', async ({ page }) => {
  const statuses = [];
  page.on('response', (response) => { if (response.request().isNavigationRequest()) statuses.push(response.status()); });
  await page.goto('/games/helm/fault/?lang=es');
  await expect(page.locator('main p.translation-note')).toBeVisible();
  const select = page.locator('.pfm-language select');
  await expect(select).toHaveValue('/games/helm/fault/?lang=es');

  const french = await select.locator('option[lang="fr"]').getAttribute('value');
  await select.selectOption(french);
  await expect(page).toHaveURL(/\/games\/helm\/fault\/\?lang=fr$/);
  await expect(page.locator('h1')).toHaveText('Helm: Find the Fault');
  await expect(page.locator('main p.translation-note')).toHaveText(catalog('fr')['This content is in English.']);

  const english = await select.locator('option[lang="en"]').getAttribute('value');
  await select.selectOption(english);
  await expect(page).toHaveURL(/\/games\/helm\/fault\/$/);
  await expect(page.locator('h1')).toHaveText('Helm: Find the Fault');
  await expect(page.locator('p.translation-note')).toHaveCount(0);
  expect(statuses.every((status) => status < 400), `page statuses ${statuses}`).toBe(true);
});
