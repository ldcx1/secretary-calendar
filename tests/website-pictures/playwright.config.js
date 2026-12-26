import { defineConfig } from '@playwright/test'
import base from '../pictures/playwright.config.js'

export default defineConfig({
  ...base,
  testDir: '.',
  // Each of them packs a picture for some seconds, with 500 MB.
  workers: Math.min(base.workers, 2),
  timeout: 180_000,
})
