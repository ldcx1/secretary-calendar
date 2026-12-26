import { defineConfig } from '@playwright/test'
import base from '../playwright.config.js'

const [laptop, phone] = base.projects.map(project => project.use)
const SIZES = { 1440: laptop, 390: phone }

export default defineConfig({
  ...base,
  testDir: '.',
  outputDir: '../report/traces',
  reporter: [['list'], ['html', { outputFolder: '../report/html', open: 'never' }]],
  // In a Hermes all pictures are of one calendar.
  workers: process.env.HERMES ? 1 : base.workers,
  use: { ...base.use, baseURL: process.env.HERMES },
  projects: Object.entries(SIZES).flatMap(([size, use]) =>
    ['light', 'dark'].map(colorScheme => ({ name: `${size}-${colorScheme}`, use: { ...use, colorScheme } })),
  ),
})
