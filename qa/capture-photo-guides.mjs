import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:8123/');
url.searchParams.set('lang', 'en');
const directory = new URL('../assets/photo-guides/', import.meta.url);
const frames = [
  { id: 'PHOTO01', position: [-5.1, 3.6, 5.7], target: [0, 1.24, 0] },
  { id: 'PHOTO02', hotspot: 'A01', position: [-4.45, 2.05, 2.45], target: [-1.15, 1.1, .35] },
  { id: 'PHOTO03', hotspot: 'A01', position: [-2.3, 1.33, .84], target: [-1.43, 1.12, .34] },
  { id: 'PHOTO04', position: [.9, 1.01, 2.26], target: [.66, .87, 1.127] }
];

await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' });
  await page.goto(url.href);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120_000 });
  for (const frame of frames) {
    await page.evaluate(({ hotspot, position, target }) => {
      const app = window.__app;
      app.skipIntro();
      app.setStage(1);
      if (hotspot) {
        app.openHotspot(hotspot);
        app.setDamaged(hotspot, true);
      }
      document.body.classList.add('capture-mode');
      app.setCamera(position, target);
    }, frame);
    await page.screenshot({
      path: fileURLToPath(new URL(`${frame.id}.jpg`, directory)), type: 'jpeg', quality: 82,
      clip: { x: 100, y: 66, width: 1000, height: 667 }
    });
  }
} finally {
  await browser.close();
}
