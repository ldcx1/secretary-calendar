import { expect } from '@playwright/test'
import { CORNERS, expectInside, growTheWindow, openTheBlockNearCorner } from './windows.js'

const close = async calendar => {
  await calendar.page.keyboard.press('Escape')
  await calendar.expectClosed()
}

/** Each window near each edge of the page. In Hermes the page is smaller than the screen: tests/hermes uses these tests too. */
export function windowsStayInside(test) {
  for (const [name, corner] of Object.entries(CORNERS)) {
    test(`the window of a block ${name}, also when it grows`, async ({ calendar, page }) => {
      await calendar.open()
      const block = await openTheBlockNearCorner(calendar, corner)
      await expectInside(page, block)
      await growTheWindow(calendar, block)
    })
  }

  test('a new task that asks for the time, and a new special day', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.write('Send the parcel tomorrow')
    await expectInside(page, 'a new task')
    await calendar.add()
    await expect(calendar.window.getByRole('listbox').first()).toBeVisible()
    await expectInside(page, 'a new task that asks')
    await page.keyboard.press('Escape')
    await growTheWindow(calendar, 'a new task')
    await calendar.window.getByRole('radio', { name: 'Special day' }).click()
    await growTheWindow(calendar, 'a new special day')
  })

  test('the place of a day, the plan, the special days and the normal week', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.headOfToday.click()
    await expectInside(page, 'the place of a day')
    await calendar.window.getByRole('combobox', { name: 'Time when the place changes' }).click()
    await expectInside(page, 'the place of a day, with the lists')
    await page.keyboard.press('Escape')
    await expect(calendar.window.getByRole('listbox')).toHaveCount(0)
    await close(calendar)

    await calendar.button(/^Plan:/).click()
    await expectInside(page, 'Plan')
    await calendar.window.locator('summary').click()
    await expectInside(page, 'Plan, how it decides')
    await close(calendar)

    await calendar.button('More', { exact: true }).click()
    await expectInside(page, 'the menu of the page')
    await page.getByRole('menuitem', { name: 'Special days' }).click()
    await expectInside(page, 'the special days')
    await close(calendar)

    await calendar.menu('Places and the normal week')
    await expectInside(page, 'the normal week')
    await calendar.window.locator('.colors > button').first().click()
    await expectInside(page, 'the colours', { atLeast: 2 })
  })

  test('each part of the settings', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.menu('Settings')
    const parts = calendar.window.getByRole('navigation', { name: 'Settings' }).getByRole('button')
    for (const part of await parts.all()) {
      const name = await part.innerText()
      await part.click()
      await expect(part).toHaveAttribute('aria-current', 'true')
      await expectInside(page, `the settings: ${name}`)
      const time = calendar.window.locator('.part .time').first()
      if (!(await time.isVisible())) continue
      await time.click()
      await expectInside(page, `the settings: ${name}, the lists`)
      await page.keyboard.press('Escape')
    }
  })

  test('a list, a filter and a habit', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.tab('Tasks')
    if (!calendar.phone) {
      await calendar.button('New list or folder').click()
      await expectInside(page, 'the menu of the lists')
      await page.getByRole('menuitem', { name: 'New list' }).click()
      await expectInside(page, 'a new list')
      await calendar.window.locator('.colors > button').click()
      await expectInside(page, 'a new list, its colour', { atLeast: 2 })
      await page.keyboard.press('Escape')
      await close(calendar)
    }
    await calendar.button('Filter').click()
    await expectInside(page, 'a filter')
    await close(calendar)

    await calendar.tab('Habits')
    await calendar.button('New habit').first().click()
    await expectInside(page, 'a new habit')
    await calendar.window.locator('.form .time').first().click()
    await expectInside(page, 'a new habit, the lists')
  })
}

/** The menus of the page are at its right side. `scale` is the size of the interface that Hermes sets. */
export function menusStayInside(test, scale) {
  test('the menus at the right side stay on the page, below their buttons', async ({ calendar, page }) => {
    await calendar.open()
    for (const name of ['More views', 'More']) {
      const button = calendar.button(name, { exact: true })
      await button.click()
      await expectInside(page, `the menu "${name}"`)
      const [menu, at] = await Promise.all([page.getByRole('menu').boundingBox(), button.boundingBox()])
      const distance = menu.y - at.y - at.height
      expect(distance, `the menu "${name}" stands at its button`).toBeGreaterThan(0)
      expect(distance, `the menu "${name}" stands at its button`).toBeLessThan(16 * scale)
      expect(Math.abs(menu.x + menu.width - at.x - at.width)).toBeLessThan(16 * scale)
      await page.keyboard.press('Escape')
    }
  })
}
