import { defineConfig, devices } from '@playwright/test'

const { MODEL, BOARD } = process.env
const missing = [MODEL === 'none' && '@no-model', BOARD === 'none' && '@no-board'].filter(Boolean)

/** One Hermes with one calendar: one test after the other, and the files in the order of their names. */
export default defineConfig({
  testDir: '.',
  outputDir: '../report/hermes/traces',
  workers: 1,
  timeout: 120_000,
  forbidOnly: !!process.env.CI,
  expect: { timeout: 15_000 },
  grep: missing.length ? new RegExp(missing.join('|')) : /.*/,
  grepInvert: missing.length ? undefined : /@no-(model|board)/,
  reporter: [['list'], ['html', { outputFolder: '../report/hermes/html', open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.HERMES || 'http://127.0.0.1:9112',
    viewport: { width: 1440, height: 900 },
    locale: 'en-GB',
    actionTimeout: 10_000,
    trace: { mode: 'retain-on-failure', screenshots: false },
    screenshot: 'only-on-failure',
  },
})
