import { readFileSync } from 'node:fs';

export function data(name) {
  return JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
}

export async function openSite(page, query = '?lang=zh') {
  await page.goto(`./${query}`);
  await page.waitForFunction(() => window.__ready === true);
  await page.evaluate(() => window.__app.skipIntro());
}

export async function setLanguage(page, language) {
  await page.getByTestId('lang-toggle').locator(`[data-lang="${language}"]`).click();
}
