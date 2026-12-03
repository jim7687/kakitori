import { defineConfig, devices } from '@playwright/test';

const offline = {
  args: [
    // No name resolves except this machine: the tests never reach the network, and whatever tries to (the
    // 1.x worker asks for Google Fonts) fails at once.
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    // A stand-in camera, for the QR scanner.
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
  ],
};

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/support/build.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  expect: { timeout: 10_000 },
  use: {
    headless: true,
    trace: 'retain-on-failure',
    // Screens change at once, so a test never meets the screen that is still on its way out. The transitions
    // have a test of their own that turns motion back on.
    reducedMotion: 'reduce',
    // The tests of the service worker turn it on for themselves; everywhere else each test starts clean.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'], launchOptions: offline } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, launchOptions: offline },
    },
  ],
});
