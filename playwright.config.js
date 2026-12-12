import { defineConfig, devices } from '@playwright/test';

const port = 5197;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure', serviceWorkers: 'block' },
  webServer: {
    command: 'npm run build && npm run preview',
    env: { HOST: '127.0.0.1', PORT: String(port) },
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', testMatch: '**/desktop.spec.js', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', testMatch: '**/desktop.spec.js', use: { ...devices['Desktop Safari'] } },
    { name: 'touch-portrait', testMatch: '**/touch.spec.js', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } } },
    { name: 'touch-landscape', testMatch: '**/touch.spec.js', use: { ...devices['Pixel 7 landscape'], viewport: { width: 844, height: 390 } } },
  ],
});
