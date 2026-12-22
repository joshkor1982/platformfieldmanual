// The shared test fixture. On the desktop project it records which bytes of
// the inline scripts ran during each test, for the engine coverage figure.
import { test as base, expect } from '@playwright/test';
import { saveTestCoverage } from './coverage.mjs';

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const measure = testInfo.project.name === 'desktop';
    // Keep the scripts of every page the test visits, not only the last one.
    if (measure) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use(page);
    if (measure && !page.isClosed()) saveTestCoverage(await page.coverage.stopJSCoverage());
  },
});

export { expect };
