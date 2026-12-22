import process from 'node:process'

import { defineConfig, devices } from '@playwright/test'

const isCI = !!process.env.CI

// Two tags decide where a test runs. `@no-browser` tests never open a page, so
// they run once, in their own project. `@chromium` tests check something that
// is the same in every engine, or that only Chromium can do.
const NO_BROWSER = /@no-browser/
const NOT_EVERY_BROWSER = /@no-browser|@chromium/

export default defineConfig({
  testDir: './src/tests',
  fullyParallel: true,
  forbidOnly: isCI,
  // The retry is there to record a trace of the failure. A test that passes on
  // it still fails the run, so flaky tests get fixed instead of hidden.
  retries: isCI ? 1 : 0,
  failOnFlakyTests: isCI,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4321/',
    trace: 'on-first-retry',
  },
  // Locally, `pnpm test` reuses a running `pnpm dev` or starts one. CI tests
  // the built site, so `public/_headers` and `public/_redirects` apply too.
  webServer: {
    command: isCI ? 'pnpm exec wrangler dev --port 4321' : 'pnpm dev',
    url: 'http://localhost:4321/',
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'no-browser',
      grep: NO_BROWSER,
    },
    {
      name: 'chromium',
      grepInvert: NO_BROWSER,
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['clipboard-read', 'clipboard-write'],
      },
    },
    {
      name: 'firefox',
      grepInvert: NOT_EVERY_BROWSER,
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      grepInvert: NOT_EVERY_BROWSER,
      use: { ...devices['Desktop Safari'] },
    },
  ],
})
