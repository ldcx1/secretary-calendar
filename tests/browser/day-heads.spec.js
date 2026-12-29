// The head of a day stands exactly above its day: in each view, with a scroll bar and without one, and at each size.
import { chooseView, countHeads, expectHeadsAboveDays, VIEWS } from './day-heads.js'
import { expect, test } from './fixtures.js'

// Without this, Playwright hides the scroll bars, and then they take no room. In a high window there is none.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

for (const view of VIEWS) {
  test(`the heads stand above their days: ${view}`, async ({ calendar, page }) => {
    await calendar.open()
    await chooseView(calendar, view)
    await expectHeadsAboveDays(calendar, view)
    expect(await countHeads(calendar)).toBe({ Day: 1, '3 days': 3, 'Work week': 5 }[view] ?? 7)

    await page.keyboard.press('s')
    await expectHeadsAboveDays(calendar, `${view}, the panel is away`)
    await page.setViewportSize({ width: 1201, height: 520 })
    await expectHeadsAboveDays(calendar, `${view}, a low window`)
    await page.setViewportSize({ width: 1500, height: 2000 })
    await expectHeadsAboveDays(calendar, `${view}, a window with room for all hours`)
  })
}

for (const size of [90, 110, 125, 150]) {
  test.describe(`Hermes draws the page at ${size} %`, () => {
    test.use({ scale: size / 100, viewport: { width: 1440, height: 1200 } })

    test('the heads stand above their days', async ({ calendar }) => {
      await calendar.open()
      for (const view of VIEWS) {
        await chooseView(calendar, view)
        await expectHeadsAboveDays(calendar, view)
      }
    })
  })
}
