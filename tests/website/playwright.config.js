import { defineConfig } from '@playwright/test'
import base from '../playwright.config.js'

export default defineConfig({
  ...base,
  testDir: '.',
  outputDir: '../report/website/traces',
  // Each demo is a Python of its own: 150 MB for each one that runs.
  workers: Math.min(base.workers, 4),
  reporter: [['list'], ['html', { outputFolder: '../report/website/html', open: 'never' }]],
})
