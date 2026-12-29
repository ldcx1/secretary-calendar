import { availableParallelism } from 'node:os'
import { defineConfig, devices } from '@playwright/test'

const CHROMIUM = { browserName: 'chromium', permissions: ['clipboard-write'] }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }

export default defineConfig({
  testDir: 'browser',
  outputDir: 'report/traces',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // On a computer with much other work, a test takes three times as long as alone. The longest one then needs 30 seconds.
  timeout: 60_000,
  maxFailures: process.env.CI ? 30 : 0,
  // With one for each processor they wait for each other. Six of them need more than the 3 GB of run.sh.
  workers: Number(process.env.WORKERS) || Math.ceil(availableParallelism() * 0.6),
  reporter: [['list'], ['html', { outputFolder: 'report/html', open: 'never' }]],
  use: {
    locale: 'en-GB',
    actionTimeout: 10_000,
    trace: { mode: 'retain-on-failure', screenshots: false },
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'laptop',
      grepInvert: /@phone/,
      use: { ...CHROMIUM, viewport: { width: 1440, height: 900 } },
    },
    { name: 'phone', grep: /@phone|@everywhere/, use: { ...CHROMIUM, ...PHONE } },
    {
      name: 'phone-webkit',
      grep: /@phone|@everywhere/,
      // WebKit draws on the processor here. A scale of 2 has the same layout and takes more than twice the time.
      use: { browserName: 'webkit', ...PHONE, deviceScaleFactor: 1, userAgent: devices['iPhone 15'].userAgent },
    },
  ],
})
