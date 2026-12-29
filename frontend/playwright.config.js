import { defineConfig, devices } from '@playwright/test';

// Runs the real server, a real database and the built site.
// CI uses WebKit, the engine inside the iOS app. Elsewhere set E2E_WEBKIT=1 if you have it installed.
const webkit = process.env.CI || process.env.E2E_WEBKIT;
const api = {
  DATABASE_URL: process.env.E2E_DATABASE_URL || 'postgres://legacy:legacy@localhost:5432/legacy_e2e',
  JWT_SECRET: 'browser-tests-only-browser-tests-only',
  ENCRYPTION_KEY: 'a'.repeat(64),
  PORT: '4100',
  FRONTEND_URL: 'http://localhost:3200',
  AUTH_RATE_LIMIT: '10000',
  API_RATE_LIMIT: '100000',
  // Never send anything, whatever is in the shell.
  TWILIO_ACCOUNT_SID: '',
  SMTP_URL: '',
};

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3200', serviceWorkers: 'block' },
  projects: [
    { name: 'wide', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['iPhone 15'], ...(!webkit && { browserName: 'chromium' }) } },
  ],
  webServer: [
    { command: 'node src/server.js', cwd: '../backend', env: api, url: 'http://localhost:4100/api/health' },
    { command: 'npm run build && npx vite preview --port 3200 --strictPort', env: { VITE_API_PROXY: 'http://localhost:4100' }, url: 'http://localhost:3200' },
  ],
});
