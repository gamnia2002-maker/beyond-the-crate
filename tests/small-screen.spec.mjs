import { expect, test } from '@playwright/test';
import { dictionary } from '../js/i18n.js';
import { data, openSite, setLanguage } from './site.mjs';

const { ui } = data('evidence');

function effectiveArea() {
  const h = innerHeight;
  const rect = selector => {
    const node = document.querySelector(selector);
    const style = getComputedStyle(node);
    if (node.hidden || style.display === 'none' || style.visibility === 'hidden') return null;
    const box = node.getBoundingClientRect();
    return box.height > 0 ? box : null;
  };
  const tops = ['.masthead', '#stage-card'].map(rect).filter(box => box && box.top < h / 2).map(box => box.bottom);
  const bottoms = ['#stage-dock', '#scene-footer'].map(rect).filter(box => box && box.bottom > h / 2).map(box => box.top);
  return Math.round(Math.min(h, ...bottoms) - Math.max(0, ...tops));
}

test('compact controls free up 3D area and expand the full bilingual disclaimer', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.endsWith('-small'), '375 × 667 projects only');
  await openSite(page);
  const toggle = page.getByTestId('disclaimer-toggle');
  const dialog = page.getByTestId('full-disclaimer');
  for (const [lang, minimum] of [['zh', 284], ['en', 195]]) {
    await setLanguage(page, lang);
    expect(await page.evaluate(effectiveArea)).toBeGreaterThanOrEqual(minimum);
    await expect(page.getByTestId('compact-disclaimer')).toHaveText(ui.compactBottomDisclaimer[lang]);
    await expect(toggle).toHaveText(ui.expandDisclaimer[lang]);
    await expect(page.getByTestId('credit')).toHaveText('Gary Chen');
    await expect(page.getByTestId('credit')).toBeVisible();
    for (const target of await page.locator('.toolbar button, #stage-dock button, #disclaimer-toggle').all()) {
      const size = await target.boundingBox();
      expect(size.width).toBeGreaterThanOrEqual(44);
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => window.__app.openHotspot('E04'));
    await toggle.click();
    await expect(dialog).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveText(ui.collapseDisclaimer[lang]);
    for (const [id, key] of [['full-simulation-disclaimer', 'simulationDisclaimer'], ['full-bottom-disclaimer', 'bottomDisclaimer']]) {
      const locator = dialog.getByTestId(id);
      expect(await locator.textContent()).toBe(dictionary[lang][key]);
      await locator.scrollIntoViewIfNeeded();
      expect(await locator.evaluate(node => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight)).toBe(true);
    }
    await dialog.getByRole('button', { name: ui.closeDisclaimer[lang] }).click();
    await expect(dialog).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#hotspot-id')).toContainText('E04');
    await expect(page.locator('#info-panel')).toBeVisible();
    await page.evaluate(() => window.__app.skipIntro());
  }
});
