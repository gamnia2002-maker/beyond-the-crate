import { expect, test } from '@playwright/test';
import { data, openSite, setLanguage } from './site.mjs';

const evidence = data('evidence');
const pending = Object.fromEntries(evidence.checklist.map(({ id }) => [id, 'pending']));
const getState = page => page.evaluate(() => window.__app.evidenceState());

test('checklist opens pending, preserves edits through language switching, and resets on confirmation', async ({ page }) => {
  await openSite(page);
  await page.getByTestId('evidence-open').click();
  const panel = page.getByTestId('evidence-panel');
  await expect(panel).toBeVisible();
  for (const lang of ['zh', 'en']) {
    await setLanguage(page, lang);
    const groups = panel.getByTestId('evidence-group');
    await expect(groups).toHaveCount(3);
    await expect(panel.getByTestId('evidence-item')).toHaveCount(13);
    for (const [index, group] of evidence.groups.entries()) await expect(groups.nth(index)).toContainText(group.title[lang]);
    for (const status of evidence.statuses) {
      await expect(panel.getByTestId('ev-status-EV01').getByRole('radio', { name: status.label[lang], exact: true })).toBeVisible();
    }
    const summary = panel.getByTestId('evidence-summary');
    for (const [status, suffix] of Object.entries({ normal: 'Normal', abnormal: 'Abnormal', pending: 'Pending', notApplicable: 'NA' })) {
      await expect(summary.locator(`[data-status="${status}"]`)).toHaveText(evidence.ui[`evidence${suffix}Count`][lang]
        .replace('{count}', status === 'pending' ? 13 : 0));
    }
    expect((await getState(page)).statuses).toEqual(pending);
    await expect(panel.locator('input[value=pending]:checked')).toHaveCount(13);
  }
  await panel.getByTestId('ev-status-EV01').getByRole('radio', { name: 'Abnormal', exact: true }).check();
  await panel.getByTestId('ev-notes-EV01').fill('照片 01 <b>x</b>');
  const edited = await getState(page);
  await setLanguage(page, 'zh');
  expect(await getState(page)).toEqual(edited);
  await expect(panel.getByTestId('ev-notes-EV01')).toHaveValue('照片 01 <b>x</b>');
  await panel.getByTestId('evidence-reset').click();
  const confirm = panel.getByTestId('evidence-reset-confirm');
  await expect(confirm).toContainText(evidence.ui.evidenceResetConfirm.zh);
  await confirm.getByRole('button', { name: evidence.ui.evidenceCancel.zh }).click();
  expect(await getState(page)).toEqual(edited);
  await panel.getByTestId('evidence-reset').click();
  await confirm.getByRole('button', { name: evidence.ui.evidenceConfirm.zh }).click();
  expect((await getState(page)).statuses).toEqual(pending);
  await expect(panel.getByTestId('ev-notes-EV01')).toHaveValue('');
  await expect(panel.getByRole('status')).toContainText(evidence.ui.evidenceResetSuccess.zh);
});

test('scene, humidity, scenario and quiz leave evidence state isolated', async ({ page }) => {
  await openSite(page);
  const ids = evidence.hotspotEvidence.map(({ hotspotId }) => hotspotId);
  await page.evaluate(ids => {
    for (const id of ids) window.__app.openHotspot(id);
  }, ids);
  expect((await getState(page)).statuses).toEqual(pending);

  await page.evaluate(() => {
    window.__app.showEvidence(true);
    window.__app.setEvidenceStatus('EV01', 'normal');
    window.__app.setEvidenceStatus('EV03', 'abnormal');
    window.__app.setEvidenceStatus('EV07', 'notApplicable');
  });
  await page.getByTestId('ev-notes-EV03').fill('原始照片 007');
  const before = await getState(page);
  await page.evaluate(ids => {
    const app = window.__app;
    app.showEvidence(false);
    for (const id of ids) {
      app.openHotspot(id);
      app.setDamaged(id, false);
      app.setDamaged(id, true);
    }
    app.openHotspot('E04');
    const humidity = document.getElementById('humidity-slider');
    humidity.value = '73';
    humidity.dispatchEvent(new Event('input', { bubbles: true }));
    app.setXray(true);
    app.setStage(2);
    app.setStage(7);
    app.scenario(2);
    app.scenario(-1);
    app.showQuiz(true);
  }, ids);
  await page.locator('#quiz-start').click();
  for (const question of data('quiz').questions) {
    await page.getByTestId('quiz-option').and(page.locator(`[data-option-id="${question.answer}"]`)).click();
    await page.getByTestId('quiz-next').click();
  }
  await expect(page.getByTestId('quiz-result')).toBeVisible();
  expect(await getState(page)).toEqual(before);
});
