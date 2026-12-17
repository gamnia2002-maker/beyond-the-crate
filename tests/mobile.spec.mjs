import { expect, test } from '@playwright/test';
import { openSite, setLanguage } from './site.mjs';

async function assertLayout(page) {
  const compact = await page.evaluate(() => matchMedia('(max-width:430px) and (max-height:740px)').matches);
  // v1.3 replaces the persistent full disclaimer with approved compact copy at this size.
  for (const id of ['subtitle', compact ? 'compact-disclaimer' : 'bottom-disclaimer', 'credit']) {
    const locator = page.getByTestId(id);
    await expect(locator).toBeVisible();
    const metrics = await locator.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return {
        whiteSpace: getComputedStyle(node).whiteSpace,
        overflow: node.scrollWidth - node.clientWidth,
        inBounds: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
      };
    });
    if (!(compact && id === 'credit')) expect(metrics.whiteSpace).not.toBe('nowrap');
    expect(metrics.overflow).toBeLessThanOrEqual(1);
    expect(metrics.inBounds).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const size of ['project viewport', '375 × 667']) {
  test(`reference text wraps in both languages at ${size}`, async ({ page }) => {
    if (size === '375 × 667') await page.setViewportSize({ width: 375, height: 667 });
    await openSite(page);
    await assertLayout(page);
    await setLanguage(page, 'en');
    await assertLayout(page);
  });
}

test('touch targets are at least 44 by 44 CSS pixels', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch projects only');
  await openSite(page, '?lang=en');

  async function assertTargets(selectors) {
    for (const selector of selectors) {
      for (const target of await page.locator(selector).all()) {
        const box = await target.boundingBox();
        expect(box?.height, selector).toBeGreaterThanOrEqual(44);
        expect(box?.width, selector).toBeGreaterThanOrEqual(44);
      }
    }
  }

  await assertTargets(['.toolbar button', '[data-lang]', '.stage-step', '#prev-stage', '#next-stage', '.all-toggle']);
  await page.locator('#list-button').click();
  await assertTargets(['.list-item']);
  await page.locator('#close-modal').click();
  await page.getByTestId('quiz-open').click();
  await page.locator('#quiz-start').click();
  await assertTargets(['[data-testid=quiz-option]', '[data-testid=quiz-next]']);
  await page.keyboard.press('Escape');
  await page.getByTestId('pod-open').click();
  await assertTargets(['[data-testid=pod-item]', '[data-testid=pod-copy]']);
});
