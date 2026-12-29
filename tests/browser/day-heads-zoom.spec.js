// The same as day-heads.spec.js, with the zoom of the browser at 110 %. The "deviceScaleFactor" of Playwright is not like
// it: the page then counts in pixels of 100 %. So the browser starts with this zoom, and it needs a file of its own.
import { chooseView, expectHeadsAboveDays, VIEWS } from './day-heads.js'
import { expect, test } from './fixtures.js'

test.use({
  viewport: null,
  deviceScaleFactor: undefined,
  launchOptions: { args: ['--force-device-scale-factor=1.1', '--window-size=1440,900'] },
})

test('at a zoom of the browser, the heads stand above their days', async ({ calendar, page }) => {
  await calendar.open()
  expect(await page.evaluate(() => devicePixelRatio)).toBeCloseTo(1.1)
  for (const view of VIEWS) {
    await chooseView(calendar, view)
    await expectHeadsAboveDays(calendar, view)
  }
  await chooseView(calendar, 'Week')
  await page.keyboard.press('ArrowRight')
  await calendar.settled()
  await expectHeadsAboveDays(calendar, 'after a step')
})
