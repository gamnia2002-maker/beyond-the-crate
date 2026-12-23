import { expect, test } from '@playwright/test';
import { data, openSite } from './site.mjs';

const evidence = data('evidence');
const languages = ['zh', 'en'];

test('every hotspot displays its exact bilingual guide and links only to valid checklist items', async ({ page }) => {
  await openSite(page);
  const ids = new Set(evidence.checklist.map(item => item.id));
  expect(evidence.hotspotEvidence).toHaveLength(31);
  expect(new Set(evidence.hotspotEvidence.map(item => item.hotspotId)).size).toBe(31);

  // Read every guide in one page task. A round trip per hotspot would wait behind a software-rendered frame each time.
  const shown = await page.evaluate(({ hotspotIds, languages }) => {
    const guide = document.querySelector('[data-testid="hotspot-evidence"]');
    const text = id => guide.querySelector(`[data-testid="${id}"]`)?.textContent;
    return languages.flatMap(lang => {
      window.__app.setLang(lang);
      return hotspotIds.map(id => {
        window.__app.openHotspot(id);
        const box = guide.getBoundingClientRect();
        return {
          id,
          lang,
          heading: document.getElementById('hotspot-id').textContent.split(' ')[0],
          visible: box.width > 0 && box.height > 0 && getComputedStyle(guide).visibility === 'visible',
          photoAngles: text('evidence-photo-angles'),
          itemsToKeep: text('evidence-items-to-keep'),
          related: [...guide.querySelectorAll('button')].map(button => button.textContent),
          text: guide.textContent
        };
      });
    });
  }, { hotspotIds: evidence.hotspotEvidence.map(item => item.hotspotId), languages });

  expect(shown).toHaveLength(62);
  const plain = value => value.replace(/\s+/g, ' ').trim();
  for (const { id, lang, text, ...actual } of shown) {
    const item = evidence.hotspotEvidence.find(entry => entry.hotspotId === id);
    expect(item.relatedChecklistIds.every(related => ids.has(related)), id).toBe(true);
    expect(actual, `${id} ${lang}`).toEqual({
      heading: id,
      visible: true,
      photoAngles: item.photoAngles[lang],
      itemsToKeep: item.evidenceToRetain[lang],
      related: item.relatedChecklistIds
    });
    if (item.simulationNotice) expect(plain(text), `${id} ${lang}`).toContain(plain(item.simulationNotice[lang]));
  }

  const guide = page.getByTestId('hotspot-evidence');
  await expect(guide).toBeVisible();
  const before = await page.evaluate(() => window.__app.evidenceState());
  const chip = guide.getByRole('button').first();
  const id = await chip.textContent();
  await chip.click();
  await expect(page.getByTestId('evidence-item').and(page.locator(`[data-item-id="${id}"]`))).toBeFocused();
  expect(await page.evaluate(() => window.__app.evidenceState())).toEqual(before);
});
