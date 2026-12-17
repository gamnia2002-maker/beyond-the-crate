import { expect, test } from '@playwright/test';
import { forbidden, simplified } from './evidence-forbidden.mjs';
import { data, openSite, setLanguage } from './site.mjs';

test('evidence and record use local assets and show approved copy only', async ({ page }) => {
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await openSite(page);
  const scan = async lang => {
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(forbidden);
    if (lang === 'zh') expect(text).not.toMatch(simplified);
  };
  const { photoGuides, ui } = data('evidence');
  for (const lang of ['zh', 'en']) {
    await setLanguage(page, lang);
    await page.getByTestId('evidence-open').click();
    const cards = page.getByTestId('photo-card');
    await expect(cards).toHaveCount(4);
    for (const [index, card] of (await cards.all()).entries()) {
      await card.scrollIntoViewIfNeeded();
      await expect(card.locator('img')).toHaveAttribute('src', photoGuides[index].image);
      await expect(card.locator('figcaption')).toContainText('Gary Chen');
      await expect(card.locator('figcaption')).toContainText(ui.photoIllustrativeOnly[lang]);
    }
    await scan(lang);
    await page.getByTestId('evidence-view-report').click();
    await expect(page.getByTestId('report-panel')).toBeVisible();
    await scan(lang);
    await page.evaluate(() => {
      window.__app.showReport(false);
      window.__app.openHotspot('B05');
    });
    await expect(page.getByTestId('hotspot-evidence')).toBeVisible();
    await scan(lang);
  }
  expect(requests.length).toBeGreaterThan(0);
  expect([...new Set(requests.map(url => new URL(url).origin))]).toEqual(['http://127.0.0.1:8123']);
});
