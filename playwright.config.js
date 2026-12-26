import { defineConfig, devices } from '@playwright/test';

// The tests run against the built site under /lockedIn, the same sub-path as the live site,
// so a link that only works at the root fails here and not for a friend.
const BASE = '/lockedIn';
const PORT = 4332;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE}/`,
    viewport: { width: 1366, height: 768 }, // a small laptop
    timezoneId: 'Europe/Amsterdam',
    locale: 'nl-NL',
    trace: 'off',
  },
  projects: [{
    name: 'chromium',
    // On a laptop the installed Chrome is used; CI downloads Playwright's own Chromium.
    use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 }, channel: process.env.CI ? undefined : 'chrome' },
  }],
  webServer: {
    command: `npm run build && npx astro preview --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}${BASE}/`,
    env: { BASE_PATH: BASE },
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
