import { defineConfig, devices } from '@playwright/test';

const desktop = { width: 1440, height: 900 };
const mobile = { width: 390, height: 844 };
const small = { width: 375, height: 667 };
const chromium = {
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }
};

export default defineConfig({
  testDir: './tests',
  retries: 0,
  workers: 1,
  timeout: 180_000,
  use: {
    baseURL: 'http://127.0.0.1:8123',
    screenshot: 'off',
    reducedMotion: 'reduce'
  },
  webServer: {
    command: 'python3 -m http.server 8123',
    url: 'http://127.0.0.1:8123/',
    reuseExistingServer: true,
    stdout: 'ignore',
    stderr: 'pipe'
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], ...chromium, viewport: desktop } },
    { name: 'chromium-mobile', use: {
      ...devices['Pixel 7'], ...chromium, viewport: mobile, isMobile: true, hasTouch: true, deviceScaleFactor: 3
    } },
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'], viewport: desktop } },
    { name: 'webkit-iphone', use: { ...devices['iPhone 13'], viewport: mobile } },
    { name: 'chromium-small', use: {
      ...devices['Pixel 7'], ...chromium, viewport: small, isMobile: true, hasTouch: true, deviceScaleFactor: 2
    } },
    { name: 'webkit-small', use: { ...devices['iPhone SE'], viewport: small } }
  ]
});
