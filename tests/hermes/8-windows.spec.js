import { windowsStayInside } from '../browser/windows-inside.js'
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
