import { expect, test } from '@playwright/test';
import { data, openSite } from './site.mjs';

const evidence = data('evidence');

test('every hotspot displays its exact bilingual guide and links only to valid checklist items', async ({ page }) => {
  await openSite(page);
  const ids = new Set(evidence.checklist.map(item => item.id));
  const guide = page.getByTestId('hotspot-evidence');
  for (const item of evidence.hotspotEvidence) {
    expect(item.relatedChecklistIds.every(id => ids.has(id))).toBe(true);
    for (const lang of ['zh', 'en']) {
      await page.evaluate(({ id, lang }) => {
        window.__app.setLang(lang);
        window.__app.openHotspot(id);
      }, { id: item.hotspotId, lang });
      await expect(guide).toBeVisible();
      expect(await guide.getByTestId('evidence-photo-angles').textContent()).toBe(item.photoAngles[lang]);
      expect(await guide.getByTestId('evidence-items-to-keep').textContent()).toBe(item.evidenceToRetain[lang]);
      expect(await guide.getByRole('button').allTextContents()).toEqual(item.relatedChecklistIds);
      if (item.simulationNotice) await expect(guide).toContainText(item.simulationNotice[lang]);
    }
  }
  const before = await page.evaluate(() => window.__app.evidenceState());
  const chip = guide.getByRole('button').first();
  const id = await chip.textContent();
  await chip.click();
  await expect(page.getByTestId('evidence-item').and(page.locator(`[data-item-id="${id}"]`))).toBeFocused();
  expect(await page.evaluate(() => window.__app.evidenceState())).toEqual(before);
});
