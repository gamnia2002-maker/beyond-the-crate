import { expect, test } from '@playwright/test';
import { data, openSite } from './site.mjs';

// Literal expectations for the Gary-approved POD composition rule (two groups).
// These strings are intentionally hard-coded so a copy or template edit cannot silently pass.
const pod = data('pod');
const zhTail = '本次僅依當時可觀察之貨物外觀狀況簽收，未經完整檢查之內容物狀況及實際損害範圍尚待進一步確認，保留相關求償權利。';
const enTail = 'Receipt is acknowledged based solely on the externally observable condition of the cargo at the time of receipt. The condition of any contents not fully inspected and the extent of any damage remain subject to further inspection. All rights and remedies are reserved.';
const dt = '2026/12/15 10:30（UTC+8）';
const zhHead = '日期及時間：' + dt + '。木箱編號：DEMO001。';
const enHead = 'Date and time: ' + dt + '. Crate No.: DEMO001.';

const cases = [
  { name: 'only group 1', ids: ['POD01', 'POD03', 'POD05'],
    zh: zhHead + '交貨時經外觀檢查，發現下列異常：木箱有穿刺破洞；鋼帶斷裂或鬆脫；衝擊指示器已觸發。' + zhTail,
    en: enHead + ' The following abnormalities were observed during external inspection at delivery: Puncture damage observed on the wooden crate; Steel strapping found broken or loose; Shock indicator activated. ' + enTail },
  { name: 'only group 2', ids: ['POD10', 'POD07'],
    zh: zhHead + '拆箱過程中發現下列異常：緩衝材破損或明顯壓縮；濕度指示卡出現變色。' + zhTail,
    en: enHead + ' The following abnormalities were found during unpacking: Cushioning material found damaged or visibly compressed; Color change observed on the humidity indicator card. ' + enTail },
  { name: 'both groups', ids: ['POD10', 'POD05', 'POD01'],
    zh: zhHead + '交貨時經外觀檢查，發現下列異常：木箱有穿刺破洞；衝擊指示器已觸發。拆箱過程中發現下列異常：濕度指示卡出現變色。' + zhTail,
    en: enHead + ' The following abnormalities were observed during external inspection at delivery: Puncture damage observed on the wooden crate; Shock indicator activated. The following abnormalities were found during unpacking: Color change observed on the humidity indicator card. ' + enTail }
];

test('approved group templates and subheadings are exact', () => {
  expect(pod.template.zh.group1).toBe('交貨時經外觀檢查，發現下列異常：{group1}。');
  expect(pod.template.zh.group2).toBe('拆箱過程中發現下列異常：{group2}。');
  expect(pod.template.en.group1).toBe('The following abnormalities were observed during external inspection at delivery: {group1}.');
  expect(pod.template.en.group2).toBe('The following abnormalities were found during unpacking: {group2}.');
  expect(pod.groups.map(g => g.heading.zh)).toEqual(['交貨時外觀檢查', '拆箱過程發現']);
  expect(pod.groups.map(g => g.heading.en)).toEqual(['At delivery (external inspection)', 'Found during unpacking']);
  expect(pod.groups[0].ids).toEqual(['POD01', 'POD02', 'POD03', 'POD04', 'POD05', 'POD06']);
  expect(pod.groups[1].ids).toEqual(['POD07', 'POD08', 'POD09', 'POD10', 'POD11']);
  expect(JSON.stringify(pod)).not.toContain('{selectedItems}');
});

for (const c of cases) {
  test('literal zh and en remarks: ' + c.name, async ({ page }) => {
    await openSite(page);
    await page.evaluate(() => window.__app.showPod(true));
    for (const id of c.ids) await page.getByTestId('pod-item').and(page.locator('[value="' + id + '"]')).check();
    await page.locator('#pod-datetime').fill(dt);
    await page.locator('#pod-crate').fill('DEMO001');
    await expect(page.locator('#pod-output-zh')).toHaveValue(c.zh);
    await expect(page.locator('#pod-output-en')).toHaveValue(c.en);
    await expect(page.locator('#pod-panel, [data-testid=pod-panel]').first()).toContainText(c.name === 'only group 2' ? '拆箱過程發現' : '交貨時外觀檢查');
  });
}
