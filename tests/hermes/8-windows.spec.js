import { chooseView, expectHeadsAboveDays, VIEWS } from '../browser/day-heads.js'
import { menusStayInside, windowsStayInside } from '../browser/windows-inside.js'
import { expectInside, growTheWindow } from '../browser/windows.js'
import { PHONE, expect, test } from './fixtures.js'

const SIZES = {
  '1440 x 900': { viewport: { width: 1440, height: 900 } },
  '1024 x 768': { viewport: { width: 1024, height: 768 } },
  'a phone': PHONE,
}

for (const [size, device] of Object.entries(SIZES)) {
  test.describe(size, () => {
    test.use(device)
    windowsStayInside(test)
  })
}

for (const scale of [0.9, 1, 1.25]) {
  test.describe(`at a size of ${scale * 100} % in the settings of Hermes`, () => {
    test.use({ ...SIZES['1440 x 900'], scale })
    menusStayInside(test, scale)

    test('the heads stand above their days, and the days scroll to the side', async ({ calendar, page }) => {
      await calendar.open()
      expect(await page.locator('.wd').evaluate(el => el.currentCSSZoom)).toBeCloseTo(scale)
      for (const view of VIEWS) {
        await chooseView(calendar, view)
        await expectHeadsAboveDays(calendar, view)
      }
      await chooseView(calendar, 'Week')
      const [first, second] = await calendar.days()
      await page.keyboard.press('ArrowRight')
      await calendar.expectFirstDay(second)
      await expectHeadsAboveDays(calendar, 'after a day')
      await calendar.button('Today', { exact: true }).click()
      await calendar.expectFirstDay(first)
    })
  })
}

test.describe('a small phone', () => {
  test.use({ ...PHONE, viewport: { width: 360, height: 640 } })

  test('the foot of a task has room for "Assign", "Discuss" and "Save"', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.edit('Review the contract')
    await expect(calendar.button('Assign')).toBeVisible()
    await expect(calendar.button('Discuss')).toBeVisible()
    await expectInside(page, 'a task')
    await growTheWindow(calendar, 'a task')
  })
})
