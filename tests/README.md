# Tests

The site has three test suites. Each one proves a different thing, and each runs with one command:

- The unit tests prove that the code in `src/lib` turns the data files into the right decks, topics, one-pagers, manual links and language links.
- The checker tests prove that the content checkers in `scripts/` pass good content and name the rule that bad content breaks.
- The journey tests prove that a learner can use the built site: find a topic, play every kind of game, use flash cards and one-pagers, change language, and move back and forward, on a desktop screen and on a phone.

The `Test` workflow in `.github/workflows/test.yml` runs all three on every pull request and on every push to `main`.

## The Unit Tests Check the Site's Libraries

The unit tests live in `tests/unit/` and use the test runner built into Node. They load the real data files, so a broken data file fails here before the site builds. The run also measures line, function and branch coverage of `src/lib` and fails when lines or functions fall under 95 percent or branches fall under 80 percent.

Run them:

```sh
npm run test:unit
```

## The Checker Tests Check the Content Checkers

The checker tests live in `tests/python/`. Each test copies a real game, deck or one-pager file, breaks one rule in the copy, such as an em dash or a heading phrased as a question, and expects the checker to report that rule. They need Python 3.12 or later and nothing else.

Run them:

```sh
npm run test:checkers
```

## The Journey Tests Play the Built Site

The journey tests live in `tests/journey/` and use Playwright with Chromium. Each test is one path a learner takes, named as a plain statement of what the learner does. The tests read every answer from the data the page carries, `#gmData` on a game and `#fcData` on a deck, so a content edit does not break them.

Every test runs twice: once in the `desktop` project, a 1280 by 800 window, and once in the `phone` project, a Pixel 7. A few tests run in one project only. The keyboard tests skip the phone, and the phone checks skip the desktop.

| Spec | What the learner does |
| --- | --- |
| `learning_path` | Opens Games from Home, picks a topic, scores full marks and plays again; follows a manual's One-Pager and Games links; goes back and forward between a game and its topic. |
| `games` | Answers wrongly and opens Learn More; plays each kind of game to its result; plays the Advanced Round; reloads mid-round; starts over; ends a round. |
| `keyboard` | Plays with digit keys and Enter; opens and closes Help; ends a round with two presses. |
| `flashcards` | Chooses a round, picks right and wrong answers, keeps a best score through a reload and a replay. |
| `onepagers` | Filters the shelf, opens a sheet, takes its PDF and opens its manual. |
| `languages` | Reaches the games from a Spanish page and returns; switches a game page to French and to English. |
| `site_pages` | Opens each top page: one heading, no console errors, no failed requests, no sideways scroll. |
| `phone` | Reaches the order game's move keys on a phone; sees the game without the small logo. |
| `themes` | Sees the right and wrong marks in theme colors, with no green, in the light and dark themes. |

The tests run against the files in `dist/`, so build the site first. The build takes about a minute and a half:

```sh
npm run build
```

Install Chromium for Playwright once per machine:

```sh
npx playwright install chromium
```

Run the journey tests. Playwright starts `astro preview` on port 4399 and stops it at the end; if a preview server already answers on that port, the run uses it:

```sh
npm run test:journey
```

Open the report of the last run:

```sh
npx playwright show-report test-results/html
```

Run all three suites in order:

```sh
npm test
```

## The Engine Coverage Figure Counts Executed Bytes

The game engine in `src/components/GamePage.astro` and the flash card engine in `src/pages/flashcards/[deck].astro` are inline scripts in the page. The unit tests cannot load them, so the journey tests measure them instead.

On the desktop project, the fixture in `tests/journey/support/fixtures.mjs` asks Chromium to record which bytes of each script run during each test. It keeps the two engines, found by the page they sit on and the storage key they hold, and saves the executed ranges to `coverage/raw/`. When the run ends, `tests/journey/support/global_teardown.mjs` merges the ranges by script source, so a byte counts as executed when any test ran it. The teardown writes the result to `coverage/journey.json`, with the numbers of the lines that hold code which never ran, and prints one line for each engine, for example:

```text
Engine coverage: game engine 95.2% of bytes executed (26681 of 28036).
```

Chromium reports the scripts of the page a test ends on. A page the test leaves, by a link or a reload, drops out of the figure, so the figure is a floor: the engines run more code than it shows.

The run fails when either engine falls under 80 percent. When you run part of the suite, such as one spec file, the figure is lower and the run fails on it. Set the floor to zero for that run:

```sh
JOURNEY_COVERAGE_MIN=0 npx playwright test tests/journey/games.spec.mjs
```

## A Failed Run Keeps Its Evidence

Playwright keeps a trace of each failed test in `test-results/artifacts/`. Open one with `npx playwright show-trace` and the path of its `trace.zip`. In CI, the workflow uploads `test-results/` and `coverage/journey.json` as the `journey-report` artifact when a step fails. CI retries a failed journey test once and reports a test that passes on the retry as flaky. A local run does not retry.
