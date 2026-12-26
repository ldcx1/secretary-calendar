import { dayAfter, expect, SUN, test, TODAY } from './fixtures.js'

test('the keys 1 to 5 change the view, the arrows go on and back, and T comes back to today', async ({
  calendar,
  page,
}) => {
  await calendar.open()
  await page.keyboard.press('3')
  await expect(calendar.grid.locator('[data-date="2026-12-01"]').first()).toBeVisible()
  await page.keyboard.press('4')
  await expect(page.locator('.year')).toBeVisible()
  await page.keyboard.press('5')
  await expect(page.locator('.agenda')).toBeVisible()
  await page.keyboard.press('1')
  await expect(calendar.dayHead(TODAY)).toBeVisible()
  await expect(calendar.dayHead(SUN)).toHaveCount(0)
  await page.keyboard.press('2')
  await expect(calendar.dayHead(SUN)).toBeVisible()

  await page.keyboard.press('ArrowRight')
  await expect(calendar.dayHead(dayAfter(SUN, 7))).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(calendar.dayHead(dayAfter(SUN, -7))).toBeVisible()
  await page.keyboard.press('t')
  await expect(calendar.dayHead(SUN)).toBeVisible()
})

test('the slash opens the search, and Escape closes the form that a click opens', async ({ calendar, page }) => {
  await calendar.open()
  await page.keyboard.press('/')
  await expect(page.getByRole('searchbox', { name: 'Search' })).toBeFocused()
  await page.keyboard.type('contract')
  const found = page.locator('.tasks .entry')
  await expect(found).toHaveCount(1)
  await found.getByRole('button', { name: /^Review the contract/ }).click()
  await expect(calendar.title).toHaveValue('Review the contract')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()
})

test('"Show in the calendar": habits, places, focus and done things can be hidden', async ({
  calendar,
  page,
  server,
}) => {
  await server.api('PUT', '/settings', { show: { focus: true } })
  await calendar.open()
  const hidden = ['.ev.k-habit', '.ev.s-done', '.fo', '.pl'].map(part => calendar.grid.locator(part))
  for (const part of hidden) await expect(part.first()).toBeVisible()

  await calendar.menu('Settings')
  const switches = [
    /^Places as the background of the day/,
    /^Habits/,
    /^Focus time, as a thin line/,
    /^Done tasks and habits/,
  ]
  for (const name of switches) await calendar.turn(name, false)
  await page.keyboard.press('Escape')
  for (const part of hidden) await expect(part).toHaveCount(0)
  await expect(calendar.dayHead('2026-12-23'), 'the name of the place stays').toContainText('Studio')

  await page.keyboard.press('5')
  await expect(page.locator('.agenda li').first()).toBeVisible()
  await expect(page.locator('.agenda :is(.k-habit, .s-done)')).toHaveCount(0)
})

test('the line of now is behind the blocks', async ({ calendar }) => {
  await calendar.open()
  const onTop = await calendar.block('Review the contract').evaluate(block => {
    const line = document.querySelector('.nl')
    const { x, y, width, bottom } = block.getBoundingClientRect()
    const now = line.getBoundingClientRect()
    const middle = now.y + now.height / 2
    if (middle < y || middle > bottom) return 'the block is not at this hour'
    document.querySelectorAll('.nl, .ev').forEach(el => (el.style.pointerEvents = 'auto'))
    const first = left =>
      document
        .elementsFromPoint(left, middle)
        .find(el => el.closest('.nl, .ev'))
        .closest('.nl')
        ? 'line'
        : 'block'
    return [first(x + width / 2), first(x - 3)]
  })
  expect(onTop).toEqual(['block', 'line'])
})

test('the names of tasks are only text', async ({ calendar, page, server }) => {
  const name = '<img src=x onerror="window.wasRun=1"><b>Bold</b>'
  await server.add(name, { start: '2026-12-27T17:00', note: '<script>window.wasRun=1</script>' })
  await calendar.open()
  await expect(calendar.block(name)).toContainText('<b>Bold</b>')
  await page.keyboard.press('3')
  await expect(calendar.block(name)).toBeVisible()
  await page.keyboard.press('5')
  await expect(page.locator('.agenda')).toContainText(name)
  expect(await page.evaluate(() => window.wasRun)).toBeUndefined()
})

test('a day of the month opens as a list', { tag: '@phone' }, async ({ calendar }) => {
  await calendar.open()
  await calendar.view('Month')
  const day = await calendar.grid.locator('.cl[data-date="2026-12-26"]').boundingBox()
  await calendar.page.touchscreen.tap(day.x + day.width / 2, day.y + day.height - 8)
  await expect(calendar.window).toContainText('Water the plants')
})

test(
  'an empty calendar shows the first steps above the day, not beside it',
  { tag: '@phone' },
  async ({ page, server }) => {
    const { places, habits } = await server.state()
    for (const place of places) await server.api('POST', '/simple/place/remove', { id: place.id })
    for (const habit of habits) await server.api('POST', `/habit/${habit.id}/remove`)
    await page.goto('/')
    await expect(page.locator('.first')).toBeVisible()
    const steps = await page.locator('.first').boundingBox()
    const day = await page.locator('.stage').boundingBox()
    expect(day.width).toBeGreaterThan(386)
    expect(day.y).toBeGreaterThanOrEqual(steps.y + steps.height)
    expect(day.height).toBeGreaterThan(300)
  },
)

test('no page is wider than the screen', { tag: '@phone' }, async ({ calendar, page }) => {
  await calendar.open()
  const tooWide = () =>
    page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('.wd .page, .wd .bar')]
        .filter(part => part.scrollWidth > part.clientWidth + 1)
        .map(part => part.className || part.tagName),
    )
  for (const tab of ['Tasks', 'Habits', 'Focus', 'Numbers', 'Calendar']) {
    await calendar.tab(tab)
    await expect(page.locator('.wd main')).not.toBeEmpty()
    expect(await tooWide(), tab).toEqual([])
  }
  for (const view of ['Month', 'Agenda', 'Year', '3 days', 'Week']) {
    await calendar.view(view)
    await expect(page.locator('.stage')).not.toBeEmpty()
    expect(await tooWide(), view).toEqual([])
  }
})

test('the agenda has a thing of some days on each of them, and says how long it goes', async ({
  calendar,
  page,
  server,
}) => {
  await server.add('Trip to the coast', { kind: 'event', start: TODAY, end: '2027-01-01', all_day: true })
  await calendar.open()
  await calendar.view('Agenda')
  const trip = page.locator('.agenda .entry').filter({ hasText: 'Trip to the coast' })
  await expect(trip).toHaveCount(8)
  await expect(trip.first()).toContainText('until 31 Dec')
})

test('a page that gets narrow takes the form of a phone, and a wide one goes back', async ({ calendar, page }) => {
  await calendar.open()
  const lowTabs = page.locator('.tabs.low')
  await expect(lowTabs).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(lowTabs).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(lowTabs).toHaveCount(0)
})

test('an open menu goes with its button when the window gets a new size', async ({ calendar, page }) => {
  await calendar.open()
  const more = calendar.button('More', { exact: true })
  await more.click()
  const settings = page.getByRole('menuitem', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await page.setViewportSize({ width: 1200, height: 800 })
  const menu = page.getByRole('menu')
  await expect
    .poll(async () => {
      const [list, button] = [await menu.boundingBox(), await more.boundingBox()]
      return Math.abs(list.x + list.width - (button.x + button.width))
    })
    .toBeLessThan(2)
})

test('the year opens a month, a day of the year opens that day, and a day of the agenda gets a new task', async ({
  calendar,
  page,
}) => {
  await calendar.open()
  await calendar.view('Year')
  await calendar.button('December', { exact: true }).click()
  await expect(calendar.grid.locator(`[data-date="${TODAY}"]`).first()).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Month', exact: true })).toBeChecked()
  await calendar.view('Year')
  await calendar.button(/^Fri 25 Dec: /).click()
  await expect(page.getByRole('radio', { name: 'Day', exact: true })).toBeChecked()
  await expect(calendar.block('Concert')).toBeVisible()

  await calendar.view('Agenda')
  await calendar.button('New task on Saturday 26 December').click()
  await expect(calendar.window.getByRole('textbox', { name: 'Day' })).toHaveValue('2026-12-26')
})

test('the question mark shows the keys', async ({ calendar, page }) => {
  await calendar.open()
  await page.keyboard.press('?')
  await expect(calendar.window).toContainText('Undo your last change')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()
})
