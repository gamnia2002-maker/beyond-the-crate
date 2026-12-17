import { expect, test } from '@playwright/test';
import { data, openSite, setLanguage } from './site.mjs';

const { report, checklist } = data('evidence');
const pod = data('pod');
const text = page => page.evaluate(() => window.__app.reportText());

test('report includes all evidence, separates POD findings, and exports approved copy and literal input', async ({ page }) => {
  await openSite(page, '?lang=en');
  await page.evaluate(() => {
    const app = window.__app;
    app.openHotspot('B05');
    app.openHotspot('E04');
    const humidity = document.querySelector('#humidity-slider');
    humidity.value = '73';
    humidity.dispatchEvent(new Event('input', { bubbles: true }));
    app.showReport(true);
  });
  const panel = page.getByTestId('report-panel');
  const editor = panel.locator('#report-editor');
  await expect(editor.getByTestId('report-checklist-item')).toHaveCount(13);
  for (const item of await editor.getByTestId('report-checklist-item').all()) await expect(item).toContainText(report.reportChecklistPending.en);
  await editor.getByTestId('report-field-Inspector').fill('<b>x</b>');
  await editor.getByTestId('report-field-ObservationCondition').fill('<script>literal</script>');
  for (const selection of [['POD01'], ['POD07'], ['POD01', 'POD07']]) {
    await page.evaluate(() => window.__app.showPod(true));
    await page.locator('#pod-datetime').fill('2026-12-17 10:42 (UTC+8)');
    await page.locator('#pod-crate').fill('BOX-007');
    for (const id of ['POD01', 'POD07']) {
      const checkbox = page.getByTestId('pod-item').and(page.locator(`[value="${id}"]`));
      await checkbox.setChecked(selection.includes(id));
    }
    await page.evaluate(() => window.__app.showReport(true));
    const delivery = editor.getByTestId('report-pod-delivery');
    const unpacking = editor.getByTestId('report-pod-unpacking');
    const one = pod.items.find(item => item.id === 'POD01').en.text;
    const two = pod.items.find(item => item.id === 'POD07').en.text;
    if (selection.includes('POD01')) await expect(delivery).toContainText(pod.template.en.group1.replace('{group1}', one));
    else await expect(delivery).not.toContainText(one);
    if (selection.includes('POD07')) await expect(unpacking).toContainText(pod.template.en.group2.replace('{group2}', two));
    else await expect(unpacking).not.toContainText(two);
    await expect(delivery).not.toContainText(two);
    await expect(unpacking).not.toContainText(one);
  }
  for (const lang of ['en', 'zh']) {
    await setLanguage(page, lang);
    const output = await text(page);
    let start = 0;
    for (const token of [report.reportBrand, report.reportTitle, report.reportVersion, report.reportBasicInfo,
      report.reportObservationsTitle, ...checklist.map(({ id, title }) => ({ [lang]: `${id} ${title[lang]}` })),
      report.reportChecklistTotal, report.reportPODDeliveryTitle, report.reportPODUnpackingTitle, report.followUpActions,
      report.reportDisclaimer, report.reportGeneratedAt, report.reportAuthor]) {
      const position = output.indexOf(token[lang], start);
      expect(position, token[lang].slice(0, 65)).toBeGreaterThanOrEqual(start);
      start = position + token[lang].length;
    }
    expect(output).toContain('<b>x</b>');
    expect(output).toContain('<script>literal</script>');
    expect(output).toContain(pod.template[lang].footer);
    expect(output).not.toMatch(/12\.4 g|73%|45%/);
  }
  await expect(editor.getByTestId('report-print-hint')).toBeVisible();
  await page.evaluate(() => { window.print = () => { window.printCalled = true; }; });
  await editor.getByTestId('report-print').click();
  expect(await page.evaluate(() => window.printCalled)).toBe(true);
  await page.evaluate(() => { window.print = () => { throw new Error('unavailable'); }; });
  await editor.getByTestId('report-print').click();
  await expect(editor.getByTestId('report-toast')).toHaveText(report.reportPrintFailure.zh);
  await page.emulateMedia({ media: 'print' });
  for (const selector of ['canvas', '.toolbar', '#scene-footer', '#report-editor']) await expect(page.locator(selector)).toBeHidden();
  const print = page.locator('#report-print-root');
  await expect(print).toBeVisible();
  await expect(print.getByTestId('report-checklist-item')).toHaveCount(13);
  expect(await print.getByTestId('report-disclaimer').textContent()).toBe(report.reportDisclaimer.zh);
  await expect(print).toContainText('Gary Chen');
  await expect(print).toContainText('<b>x</b>');
  await expect(print).toContainText('<script>literal</script>');
  await expect(print.getByTestId('report-pod-delivery')).toBeVisible();
  await expect(print.getByTestId('report-pod-unpacking')).toBeVisible();
});

test('copy feedback follows clipboard success or offers manual selection on failure', async ({ page }) => {
  await openSite(page);
  await page.getByTestId('report-open').click();
  const toast = page.getByTestId('report-toast');
  const copy = page.getByTestId('report-copy');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: value => new Promise(resolve => {
        window.finishReportCopy = () => { window.copiedReport = value; resolve(); };
      }) }
    });
  });
  await copy.click();
  await expect(toast).toBeEmpty();
  await page.evaluate(() => window.finishReportCopy());
  await expect(toast).toHaveText(report.reportCopySuccess.zh);
  expect(await page.evaluate(() => window.copiedReport)).toBe(await text(page));

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('declined'));
    document.execCommand = () => false;
  });
  await copy.click();
  await expect(toast).toHaveText(report.reportCopyFailure.zh);
  const manual = page.getByTestId('report-plain-text');
  await expect(manual).toHaveValue(await text(page));
  await expect(page.locator('#report-manual')).toContainText(report.reportSelectText.zh);
  expect(await manual.evaluate(node => [node.selectionStart, node.selectionEnd])).toEqual([0, (await text(page)).length]);
});
