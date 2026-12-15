import { expect, test } from '@playwright/test';
import { data, openSite, setLanguage } from './site.mjs';

const pod = data('pod');
const dateTime = '2026/12/15 10:30（UTC+8）';
const crateNo = 'DEMO001';
const details = 'Panel 2 / 左側 $& {crateNo}';

function expected(lang, selection, observations = '') {
  const { template, groups, items } = pod;
  const source = template[lang];
  const sentences = [
    source.dateTime.replace('{dateTime}', dateTime),
    source.crateNo.replace('{crateNo}', crateNo)
  ];
  groups.forEach(({ ids }, index) => {
    const labels = items.filter(item => ids.includes(item.id) && selection.includes(item.id))
      .map(item => item[lang].text);
    const key = `group${index + 1}`;
    if (labels.length) sentences.push(source[key].replace(`{${key}}`, labels.join(lang === 'zh' ? '；' : '; ')));
  });
  if (observations) sentences.push(source.details.replace('{details}', () => observations));
  return [...sentences, source.footer].join(lang === 'zh' ? '' : ' ');
}

const item = (page, id) => page.getByTestId('pod-item').and(page.locator(`[value="${id}"]`));
const output = (page, lang) => page.getByTestId('pod-output').and(page.locator(`#pod-output-${lang}`));
const copy = (page, lang) => page.getByTestId('pod-copy').and(page.locator(`#pod-copy-${lang}`));

test('required inputs, bilingual group composition, persistent selections and reset', async ({ page }) => {
  await openSite(page);
  await page.getByTestId('pod-open').click();
  const panel = page.getByTestId('pod-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(pod.podObservationNotice.zh);
  await expect(page.getByTestId('pod-disclaimer')).toHaveText(pod.podDisclaimer.zh);
  expect(await page.locator('body').innerText()).not.toMatch(/待定稿|\[DRAFT\]/);
  await expect(page.getByTestId('pod-item')).toHaveCount(11);
  await expect(panel.locator('input:checked')).toHaveCount(0);
  await expect(page.getByTestId('pod-empty')).toBeVisible();
  const verifyDisabled = async () => {
    for (const lang of ['zh', 'en']) {
      await expect(copy(page, lang)).toBeDisabled();
      await expect(output(page, lang)).toHaveValue('');
    }
  };
  await verifyDisabled();
  const assertPreviews = async (ids, notes) => {
    for (const lang of ['zh', 'en']) {
      await expect(output(page, lang)).toHaveValue(expected(lang, ids, notes));
      await expect(copy(page, lang)).toBeEnabled();
    }
  };

  for (const id of ['POD05', 'POD03', 'POD01']) await item(page, id).check();
  await expect(page.getByTestId('pod-empty')).toBeHidden();
  await expect(page.locator('#pod-missing-datetime')).toHaveText(pod.podMissingDateTime.zh);
  await verifyDisabled();
  await page.locator('#pod-datetime').fill(dateTime);
  await expect(page.locator('#pod-missing-datetime')).toBeHidden();
  await expect(page.locator('#pod-missing-crate')).toHaveText(pod.podMissingCrateNo.zh);
  await verifyDisabled();
  await page.locator('#pod-crate').fill(crateNo);
  await assertPreviews(['POD01', 'POD03', 'POD05']);

  for (const id of ['POD01', 'POD03', 'POD05']) await item(page, id).uncheck();
  await verifyDisabled();
  await item(page, 'POD11').check();
  await item(page, 'POD07').check();
  await assertPreviews(['POD07', 'POD11']);

  await item(page, 'POD03').check();
  await item(page, 'POD01').check();
  const ids = ['POD01', 'POD03', 'POD07', 'POD11'];
  await assertPreviews(ids);
  await page.locator('#pod-details').fill(details);
  await assertPreviews(ids, details);
  await setLanguage(page, 'en');
  await expect(page.getByTestId('pod-disclaimer')).toBeVisible();
  await expect(page.getByTestId('pod-disclaimer')).toHaveText(pod.podDisclaimer.en);
  await expect(panel).toContainText(pod.labels.podTitle.en);
  await expect(panel).toContainText(pod.podNotificationReminder.en);
  expect(await page.evaluate(() => window.__app.podState())).toMatchObject({
    selectedIds: ids, dateTime, crateNo, details, text: expected('en', ids, details)
  });
  await assertPreviews(ids, details);
  await expect(panel.getByRole('button', { name: /determine (fault|liability)|判定責任|責任歸屬/i })).toHaveCount(0);
  await expect(panel.locator('output')).toHaveCount(0);

  await page.getByRole('button', { name: pod.labels.podReset.en }).click();
  await expect(page.getByTestId('pod-empty')).toHaveText(pod.podEmptySelection.en);
  await expect(page.getByTestId('pod-empty')).toBeVisible();
  await verifyDisabled();
  await expect(panel.locator('input:checked')).toHaveCount(0);
  expect(await page.evaluate(() => window.__app.podState())).toMatchObject({
    selectedIds: [], dateTime: '', crateNo: '', details: '', text: ''
  });
});

test('each copy button copies its exact preview', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSite(page, '?lang=en');
  await page.evaluate(() => window.__app.showPod(true));
  const ids = ['POD02', 'POD10'];
  for (const id of ids) await item(page, id).check();
  await page.locator('#pod-datetime').fill(dateTime);
  await page.locator('#pod-crate').fill(crateNo);

  for (const lang of ['zh', 'en']) {
    // Change the text to clear the status and prove each click produced a fresh success.
    await page.locator('#pod-details').fill(lang);
    await copy(page, lang).click();
    await expect(page.getByTestId('pod-toast')).toBeVisible();
    await expect(page.getByTestId('pod-toast')).toHaveText(pod.labels.podCopySuccess.en);
    const clipboard = await page.evaluate(async () => {
      try {
        return await Promise.race([
          navigator.clipboard.readText(),
          new Promise(resolve => setTimeout(() => resolve(null), 1500))
        ]);
      } catch {
        return null;
      }
    });
    if (browserName === 'chromium' || clipboard !== null) expect(clipboard).toBe(expected(lang, ids, lang));
    expect(await page.evaluate(lang => window.__app.podState().previews[lang], lang)).toBe(expected(lang, ids, lang));
  }
});

test('copy failure displays the approved manual-copy message', async ({ page }) => {
  await openSite(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: () => Promise.reject(new Error('Clipboard unavailable'))
    } });
    document.execCommand = () => false;
    window.__app.showPod(true);
  });
  await item(page, 'POD01').check();
  await page.locator('#pod-datetime').fill(dateTime);
  await page.locator('#pod-crate').fill(crateNo);
  await copy(page, 'zh').click();
  await expect(page.getByTestId('pod-toast')).toHaveText(pod.labels.podCopyFailure.zh);
});
