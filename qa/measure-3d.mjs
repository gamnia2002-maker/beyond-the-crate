// Measures the effective visible 3D area at a viewport: the vertical gap between
// the lowest top overlay (masthead, stage card when at top) and the highest bottom overlay
// (stage dock, scene footer) that overlap the viewport. Usage: node qa/measure-3d.mjs <baseURL> <w> <h> [lang] [shot]
import { chromium } from '@playwright/test';
const [base='http://127.0.0.1:8123/', w='375', h='667', lang='zh', shot=''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.goto(base + '?lang=' + lang);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
await page.evaluate(() => { document.getElementById('skip-intro')?.click(); });
await page.waitForTimeout(1500);
const m = await page.evaluate(() => {
  const H = innerHeight, r = s => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || e.hidden) return null; const b = e.getBoundingClientRect(); return b.height > 0 ? b : null; };
  const tops = ['.masthead', '#stage-card'].map(r).filter(b => b && b.top < H / 2).map(b => b.bottom);
  const bottoms = ['#stage-dock', '#scene-footer'].map(r).filter(b => b && b.bottom > H / 2).map(b => b.top);
  const top = Math.max(0, ...tops), bottom = Math.min(H, ...bottoms);
  return { top: Math.round(top), bottom: Math.round(bottom), effective: Math.round(bottom - top), footer: r('#scene-footer') && Math.round(r('#scene-footer').height) };
});
console.log(JSON.stringify(m));
if (shot) await page.screenshot({ path: shot });
await browser.close();
