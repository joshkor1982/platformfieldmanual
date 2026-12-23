// Flash cards: choose a round, answer cards, keep the best score.
import { test, expect } from './support/fixtures.mjs';
import { currentCard, pickCard, playDeck, readJson } from './support/helpers.mjs';

const basicCards = (deck) => deck.cards.filter((c) => c.level !== 'advanced');
const advancedCards = (deck) => deck.cards.filter((c) => c.level === 'advanced');

test('a learner sees the round sizes and Advanced Cards on a manual deck', async ({ page }) => {
  await page.goto('/flashcards/helm/');
  const deck = await readJson(page, 'fcData');
  const basic = basicCards(deck).length;
  const advanced = advancedCards(deck).length;
  expect(advanced, 'the Helm deck has advanced cards').toBeGreaterThan(0);
  const labels = [];
  if (basic > 10) labels.push('Play 10 Cards');
  if (basic > 20) labels.push('Play 20 Cards');
  labels.push(`Play All ${basic} Basics`, 'Advanced Cards');
  await expect(page.locator('#fcStartBtns button')).toHaveText(labels);
  await expect(page.locator('#fcResultNote')).toHaveText(`This deck has ${basic} basic cards, easy to hard, and ${advanced} advanced cards for later.`);

  await page.getByRole('button', { name: 'Advanced Cards', exact: true }).click();
  await expect(page.locator('#fcCount')).toHaveText(`Card 1 of ${advanced}`);
  expect(advancedCards(deck)).toContainEqual(await currentCard(page, deck));
});

test('a learner picks a right answer and a wrong one, and the card names what the wrong line describes', async ({ page }) => {
  await page.goto('/flashcards/helm/');
  const deck = await readJson(page, 'fcData');
  await page.getByRole('button', { name: 'Play 10 Cards', exact: true }).click();

  const first = await currentCard(page, deck);
  await pickCard(page, first, true);
  await expect(page.locator('#fcAnswer')).toHaveText(first.answer);
  await expect(page.locator('#fcPicked')).toBeHidden();
  await expect(page.locator('#fcChoices .fc-choice.is-right')).toHaveCount(1);
  await expect(page.locator('#fcScore')).toHaveText('Score 1');
  const more = page.locator('#fcMore');
  await expect(more).toBeVisible();
  await expect(more).toHaveText('Learn More');
  expect(await more.getAttribute('href')).toBe(first.ref);
  expect(first.ref).toMatch(/^\/docs\/helm\//);
  await page.locator('#fcNext').click();

  const second = await currentCard(page, deck);
  const picked = await pickCard(page, second, false);
  const owner = deck.cards.find((c) => c.answer === picked);
  await expect(page.locator('#fcPicked')).toHaveText(`The line you picked describes ${owner.name}.`);
  await expect(page.locator('#fcChoices .fc-choice.is-wrong')).toHaveCount(1);
  await expect(page.locator('#fcChoices .fc-choice.is-right')).toHaveCount(1);
  await expect(page.locator('#fcStreak')).toHaveText('Streak 0');
});

test('a learner finishes a round, keeps the best score after a reload, and a replay of misses leaves the best alone', async ({ page }) => {
  await page.goto('/flashcards/helm/');
  const deck = await readJson(page, 'fcData');
  await page.getByRole('button', { name: 'Play 10 Cards', exact: true }).click();
  await playDeck(page, deck, { wrong: [4] });
  await expect(page.locator('#fcResult')).toHaveText('9 of 10 (90%)');
  await expect(page.locator('#fcGrade')).toHaveText('Outstanding');
  await expect(page.locator('#fcResultNote')).toHaveText('That is your best round on this deck.');
  await expect(page.locator('#fcBest')).toHaveText('Best 9 of 10');
  await expect(page.locator('#fcMissed > div')).toHaveCount(1);

  await page.reload();
  await expect(page.locator('#fcResult')).toHaveText('9 of 10 (90%)');
  await expect(page.locator('#fcBest')).toHaveText('Best 9 of 10');

  await page.getByRole('button', { name: 'Replay the Ones I Missed', exact: true }).click();
  await expect(page.locator('#fcCount')).toHaveText('Card 1 of 1');
  await playDeck(page, deck);
  await expect(page.locator('#fcResult')).toHaveText('1 of 1 (100%)');
  await expect(page.locator('#fcResultNote')).toHaveText('A replay of the cards you missed. It does not change your best round.');
  await expect(page.locator('#fcBest')).toHaveText('Best 9 of 10');

  await page.reload();
  await expect(page.locator('#fcBest')).toHaveText('Best 9 of 10');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pfm-flashcards-helm')))).toEqual({ score: 9, total: 10 });

  // A worse round after that leaves the best in place too.
  await page.getByRole('button', { name: 'Try Again', exact: true }).click();
  await playDeck(page, deck, { wrong: [1, 2] });
  await expect(page.locator('#fcResultNote')).toHaveText('Your best is 9 of 10.');

  // The Games page, opened in another tab, shows the best score on the deck's card.
  const games = await page.context().newPage();
  await games.goto('/games/#helm');
  await expect(games.locator('.gm-set[data-topic="helm"] [data-best="pfm-flashcards-helm"]')).toHaveText('Best: 9 of 10');
  await games.close();
});

test('a learner reloads in the middle of a deck, carries on, starts over, ends the round and changes the round', async ({ page }) => {
  await page.goto('/flashcards/helm/');
  const deck = await readJson(page, 'fcData');
  await page.getByRole('button', { name: 'Play 10 Cards', exact: true }).click();
  await pickCard(page, await currentCard(page, deck), true);
  await page.locator('#fcNext').click();
  await expect(page.locator('#fcCount')).toHaveText('Card 2 of 10');
  const second = await currentCard(page, deck);

  await page.reload();
  await expect(page.locator('#fcCount')).toHaveText('Card 2 of 10');
  expect(await currentCard(page, deck)).toEqual(second);
  await expect(page.locator('#fcScore')).toHaveText('Score 1');

  await page.getByRole('button', { name: 'Start Over', exact: true }).click();
  await expect(page.locator('#fcCount')).toHaveText('Card 1 of 10');
  await expect(page.locator('#fcScore')).toHaveText('Score 0');

  const help = page.locator('#fcHelp');
  await help.click();
  await expect(page.locator('#fcHow')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#fcHow')).toBeHidden();
  await help.click();
  await page.mouse.click(5, 5);
  await expect(page.locator('#fcHow')).toBeHidden();

  const stop = page.locator('#fcStop');
  await stop.click();
  await expect(stop).toHaveText('Press Again to End');
  await stop.click();
  await expect(page.locator('#fcResult')).toHaveText('Choose a Round');

  await page.getByRole('button', { name: 'Play 10 Cards', exact: true }).click();
  await playDeck(page, deck);
  await page.getByRole('button', { name: 'Change the Round', exact: true }).click();
  await expect(page.locator('#fcResult')).toHaveText('Choose a Round');
  await expect(page.locator('#fcStartBtns')).toBeVisible();
});

test('a learner plays the logo flash cards and sees each project logo', async ({ page }) => {
  // The old deck list address leads to Games, where each topic holds its flash cards.
  await page.goto('/flashcards/');
  await expect(page).toHaveURL(/\/games\/$/);
  await page.goto('/games/#cncf_projects');
  await page.locator('.gm-set[data-topic="cncf_projects"] a.tile').click();
  await expect(page).toHaveURL(/\/flashcards\/cncf_projects\/$/);
  const deck = await readJson(page, 'fcData');
  expect(deck.logos).toBe(true);
  await page.locator('#fcStartBtns .fc-primary').click();
  const card = await currentCard(page, deck);
  if (card.logo) await expect(page.locator('#fcLogo')).toBeVisible();
  else await expect(page.locator('#fcMono')).toBeVisible();
  await expect(page.locator('#fcPrompt')).toHaveText(deck.prompt);
  await pickCard(page, card, true);
  // A stand-alone game is not a manual, so there is no section to open.
  await expect(page.locator('#fcMore')).toBeHidden();
});
