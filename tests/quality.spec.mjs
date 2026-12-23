import { expect, test } from '@playwright/test';
import { openSite, setLanguage } from './site.mjs';

test('render quality defaults to Auto, is bilingual and changes only the allowed settings', async ({ page }) => {
  await openSite(page);
  const select = page.getByTestId('quality-select');
  await expect(select).toHaveValue('auto');
  expect(await select.locator('option').allTextContents()).toEqual(['自動', '高畫質', '流暢']);
  await setLanguage(page, 'en');
  expect(await select.locator('option').allTextContents()).toEqual(['Auto', 'High', 'Smooth']);
  const box = await select.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);

  const read = async tier => {
    await select.selectOption(tier);
    return page.evaluate(() => window.__app.qualityState());
  };
  const high = await read('high');
  const smooth = await read('smooth');
  expect(smooth.tier).toBe('smooth');
  expect(smooth.pixelRatioCap).toBeLessThan(high.pixelRatioCap);
  expect(smooth.shadowMapSize).toBeLessThan(high.shadowMapSize);

  // The choice survives a reload and the damaged state is untouched by any tier.
  await openSite(page, '?lang=en');
  await expect(select).toHaveValue('smooth');
  await page.evaluate(() => window.__app.openHotspot('A01'));
  await expect(page.locator('#damaged-state')).toHaveAttribute('aria-pressed', 'true');
});

test('the condition switch stays reachable when the details are scrolled or collapsed', async ({ page }) => {
  await openSite(page);
  await page.evaluate(() => window.__app.openHotspot('A01'));
  const inView = () => page.locator('#normal-state').evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.height >= 44 && box.top >= 0 && box.bottom <= innerHeight;
  });
  await page.locator('#panel-scroll').evaluate(node => { node.scrollTop = node.scrollHeight; });
  expect(await inView()).toBe(true);
  const collapse = page.locator('#collapse-panel');
  if (await collapse.isVisible()) {
    await collapse.click();
    expect(await inView()).toBe(true);
  }
  await page.locator('#normal-state').click();
  await expect(page.locator('#normal-state')).toHaveAttribute('aria-pressed', 'true');
});
