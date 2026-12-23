import { expect, test } from '@playwright/test';
import { dictionary } from '../js/i18n.js';
import { data, openSite, setLanguage } from './site.mjs';

const hotspots = data('hotspots');
const english = data('hotspots.en');
const { simulationNotes } = data('quiz');

test('intro, stages, scene controls, hotspots and incident scenario', async ({ page }) => {
  await openSite(page);
  await page.evaluate(() => window.__app.showClosed());
  await expect(page.locator('#intro-controls')).toBeVisible();
  await page.locator('#skip-intro').click();

  const steps = page.locator('.stage-step');
  await expect(steps).toHaveCount(7);
  for (let stage = 7; stage >= 1; stage--) {
    await page.evaluate(stage => window.__app.setStage(stage), stage);
    await expect(steps.nth(stage - 1)).toHaveAttribute('aria-current', 'step');
  }
  for (let stage = 1; stage < 7; stage++) {
    await page.locator('#next-stage').click();
    await expect(steps.nth(stage)).toHaveAttribute('aria-current', 'step');
  }
  await page.locator('#prev-stage').click();
  await expect(steps.nth(5)).toHaveAttribute('aria-current', 'step');
  await steps.nth(2).click();
  await expect(steps.nth(2)).toHaveAttribute('aria-current', 'step');

  await page.locator('#list-button').click();
  await expect(page.locator('.list-item')).toHaveCount(31);
  await page.locator('.list-item[data-hotspot="A01"]').click();
  await expect(page.locator('#info-panel')).toBeVisible();
  await expect(page.locator('#hotspot-title')).toHaveText(hotspots.find(h => h.id === 'A01').titleZh);
  await expect(page.locator('#hotspot-content')).toContainText(hotspots.find(h => h.id === 'A01').appearance);
  await page.locator('#normal-state').click();
  await expect(page.locator('#normal-state')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#damaged-state').click();
  await expect(page.locator('#damaged-state')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#close-panel').click();
  await page.locator('#xray-button').click();
  await expect(page.locator('#xray-button')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('#scenario-button').click();
  for (let step = 0; step <= 5; step++) {
    await page.evaluate(step => window.__app.scenario(step), step);
    await expect(page.locator('#scenario-title')).toHaveText(dictionary.zh.scenarioCaptions[step][0]);
    await expect(page.locator('#scenario-chain .lit')).toHaveCount(step);
  }
  await page.evaluate(() => window.__app.scenario(-1));
  await expect(page.locator('#scenario-panel')).toBeHidden();
  await expect(page.locator('#xray-button')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#guide-button').click();
  await expect(page.locator('.guide-item')).toHaveCount(6);
  await expect(page.locator('#modal-content')).toContainText(dictionary.zh.simulationDisclaimer);
  await page.locator('#close-modal').click();
  await expect(page.locator('#modal')).toBeHidden();
});

test('exterior indicators belong to the closed crate and leave with it', async ({ page }) => {
  await openSite(page);
  const marker = id => page.locator(`.marker[data-id="${id}"]`);
  const current = stage => page.locator('.stage-step').nth(stage - 1);
  for (const id of ['B01', 'B02', 'B03']) {
    expect(hotspots.find(h => h.id === id).stage).toBe(1);
    await page.evaluate(() => window.__app.setStage(1));
    await expect(marker(id)).toBeVisible();
    await page.evaluate(() => window.__app.setStage(2));
    await expect(marker(id)).toBeHidden();
    await page.evaluate(id => window.__app.openHotspot(id), id);
    await expect(current(1)).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('#hotspot-title')).toHaveText(hotspots.find(h => h.id === id).titleZh);
  }
  expect(hotspots.find(h => h.id === 'B05').stage).toBe(2);
  expect(hotspots.find(h => h.id === 'E04').stage).toBe(5);
});

test('live language switch preserves hotspot state and URL takes priority over storage', async ({ page }) => {
  await openSite(page);
  await page.evaluate(() => window.__app.openHotspot('E04'));
  await page.locator('#humidity-slider').evaluate(slider => {
    slider.value = '73';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#humidity-value')).toHaveText('73%');
  await expect(page.locator('.simulation-note')).toContainText(simulationNotes.E04.zh);
  await expect(page.getByTestId('bottom-disclaimer')).toHaveText(dictionary.zh.bottomDisclaimer);
  await expect(page.getByTestId('credit')).toBeVisible();
  await setLanguage(page, 'en');
  await expect(page.locator('#info-panel')).toBeVisible();
  await expect(page.locator('.stage-step').nth(4)).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('#hotspot-title')).toHaveText(english.E04.title);
  await expect(page.locator('#humidity-value')).toHaveText('73%');
  await expect(page.locator('.simulation-note')).toContainText(simulationNotes.E04.en);
  expect(await page.evaluate(() => localStorage.getItem('btc-lang'))).toBe('en');
  await expect(page.getByTestId('bottom-disclaimer')).toHaveText(dictionary.en.bottomDisclaimer);
  await expect(page.getByTestId('credit')).toHaveText('Gary Chen');
  await expect(page.getByTestId('credit')).toBeVisible();

  await page.evaluate(() => window.__app.openHotspot('B05'));
  await expect(page.locator('.graph')).toBeVisible();
  await expect(page.locator('.simulation-note')).toContainText(simulationNotes.B05.en);
  await setLanguage(page, 'zh');
  await expect(page.locator('.simulation-note')).toContainText(simulationNotes.B05.zh);
  await openSite(page, '?lang=en');
  expect(await page.evaluate(() => window.__app.getLang())).toBe('en');
  await openSite(page, '');
  expect(await page.evaluate(() => window.__app.getLang())).toBe('en');
  await openSite(page, '?lang=zh');
  expect(await page.evaluate(() => window.__app.getLang())).toBe('zh');
});
