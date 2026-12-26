import { expect, test, TODAY } from './fixtures.js'
import { expectInside, expectMessageIsClear } from './windows.js'
import { windowsStayInside } from './windows-inside.js'

function messagesAreClear() {
  test('a message is clear of the edge and over no button', async ({ calendar, context, page, problems, server }) => {
    problems.expectNoConnection()
    const long = 'A task with quite a long name, so that the message is wide'
    await server.add(long, { start: `${TODAY}T11:00`, end: `${TODAY}T12:00` })
    await calendar.open()
    await calendar.edit(long)
    await calendar.window.getByRole('button', { name: 'Done', exact: true }).click()
    await expectMessageIsClear(page, 'Done: A task')

    await calendar.button('New task (N)').click()
    await calendar.title.fill('Order the frames tomorrow 16:00')
    await expect(calendar.window).toContainText('16:00 to 16:30')
    await context.setOffline(true)
    await calendar.add()
    await expect(calendar.title, 'the form comes back').toBeVisible()
    await expectMessageIsClear(page, 'No connection to the calendar')
    await context.setOffline(false)
    await calendar.throwAway()

    await calendar.menu('Settings')
    await calendar.button('Feed and layers').click()
    await calendar.button('Make a secret address').click()
    await calendar.button('Copy', { exact: true }).click()
    await expectMessageIsClear(page, 'Copied')
  })
}

// A larger page has only more room.
for (const [width, height] of [
  [1280, 720],
  [1024, 768],
]) {
  test.describe(`at ${width} x ${height}`, () => {
    test.use({ viewport: { width, height } })
    windowsStayInside(test)
    messagesAreClear()
  })
}

test.describe('on a phone', { tag: '@phone' }, () => {
  windowsStayInside(test)
  messagesAreClear()
})

test('the menu "More views" on a laptop', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.button('More views').click()
  await expect(page.getByRole('menu')).toBeVisible()
  await expectInside(page, 'more views')
})

test('Escape closes an open menu or a list of colours first, then the window', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.button('More for this task').click()
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitem')).toHaveCount(0)
  await expect(calendar.window).toBeVisible()
  await page.keyboard.press('Escape')
  await calendar.expectClosed()

  await calendar.menu('Places and the normal week')
  await calendar.window
    .getByRole('button', { name: /^Colour/ })
    .first()
    .click()
  await page.keyboard.press('Escape')
  await expect(calendar.window.getByRole('radiogroup', { name: 'Colour' })).toHaveCount(0)
  await expect(calendar.window).toBeVisible()
})

test('a line of the settings shows the new text until the answer comes, and follows another device', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.settings('Reminders')
  const topic = calendar.window.getByRole('textbox', { name: 'Topic' })
  await page.route('**/api/settings', async route => {
    await new Promise(resolve => setTimeout(resolve, 300))
    await route.continue()
  })
  await topic.fill('studio')
  await topic.press('Enter')
  await calendar.nextDrawing()
  await expect(topic).toHaveValue('studio', { timeout: 1 })
  await expect.poll(async () => (await server.state()).settings.ntfy.topic).toBe('studio')
  await server.api('PUT', '/settings', { ntfy: { topic: 'garden' } })
  await calendar.comeBack()
  await expect(topic).toHaveValue('garden')
})

test('the touch rule of Hermes changes no shape', { tag: '@phone' }, async ({ calendar, page }) => {
  // Hermes makes each button of a page 44 pixels high on a touch screen.
  const rule = 'html #root :is(.wd, [data-page], [data-zone]) button:not([data-x], [data-y], .z) { min-height: 44px }'
  const measure = css => {
    const sizes = () =>
      [...document.querySelectorAll('.wd button')].map(
        el => `${el.className || el.ariaLabel || el.innerText}: ${el.offsetWidth} x ${el.offsetHeight}`,
      )
    const before = sizes()
    const ovals = [...document.querySelectorAll('.wd .ring')].filter(el => el.offsetWidth !== el.offsetHeight).length
    const style = document.head.appendChild(document.createElement('style'))
    style.textContent = css
    const after = sizes()
    style.remove()
    return { before, after, ovals }
  }
  const expectSame = async name => {
    await expect.poll(() => page.locator('.wd main button').count(), name).toBeGreaterThanOrEqual(5)
    const { before, after, ovals } = await page.evaluate(measure, rule)
    expect(after, name).toEqual(before)
    expect(ovals, `${name}: each ring is round`).toBe(0)
  }
  await calendar.open()
  for (const tab of ['Tasks', 'Habits', 'Focus', 'Numbers', 'Calendar']) {
    await calendar.tab(tab)
    await expectSame(tab)
  }
  for (const view of ['Month', 'Agenda', 'Year', 'Week', 'Day']) {
    await calendar.view(view)
    await expectSame(view)
  }
  const ring = calendar.block('Review the contract').locator('.ring')
  const isLarger = () =>
    ring.evaluate(el => {
      const { right, y, height } = el.getBoundingClientRect()
      return document.elementFromPoint(right + 8, y + height / 2)?.closest('.ring') === el
    })
  await expect.poll(isLarger, 'the area for the finger is larger than the ring').toBe(true)
})
