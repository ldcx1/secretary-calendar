import { dayAfter, expect, MON, SUN, test, TODAY } from './fixtures.js'

const pad = number => String(number).padStart(2, '0')

const touching = (one, two) =>
  one.x < two.x + two.width - 1 &&
  two.x < one.x + one.width - 1 &&
  one.y < two.y + two.height - 1 &&
  two.y < one.y + one.height - 1

test.describe('a week with 60 things', () => {
  test.use({ sample: false })

  test.beforeEach(async ({ server }) => {
    for (let n = 0; n < 60; n++) {
      const hour = 8 + (n % 12)
      const start = `${dayAfter(MON, n % 7)}T${pad(hour)}:${n % 2 ? '30' : '00'}`
      await server.add(`Thing ${n + 1}`, { start, minutes: 30 + (n % 3) * 30 })
    }
  })

  test('each thing has its own place in the grid, and no block lies on another one', async ({ calendar }) => {
    await calendar.open()
    await expect(calendar.grid.locator('.ev')).toHaveCount(60)
    for (let n = 0; n < 7; n++) {
      const blocks = await calendar.column(dayAfter(MON, n)).locator('.ev').all()
      const boxes = await Promise.all(blocks.map(block => block.boundingBox()))
      const pairs = boxes.flatMap((one, i) => boxes.slice(i + 1).filter(two => touching(one, two)))
      expect(pairs).toEqual([])
    }
  })

  test('the month says how many more there are, and a click shows all of the day', async ({ calendar }) => {
    await calendar.open()
    await calendar.view('Month')
    const sunday = calendar.grid.locator(`[data-date="${SUN}"]`)
    const more = sunday.getByRole('button', { name: /^\+\d+/ })
    await expect(more).toBeVisible()
    const shown = await sunday.locator('.ev:visible').count()
    const hidden = Number((await more.textContent()).match(/\d+/)[0])
    expect(shown + hidden).toBe(8)
    await more.click()
    await expect(calendar.window.getByRole('button', { name: /^Thing \d+/ })).toHaveCount(8)
  })

  test('the agenda has all of them', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.view('Agenda')
    await expect(page.getByRole('button', { name: /^Thing \d+/ })).not.toHaveCount(0)
    await expect(page.getByText('Thing 60', { exact: true })).toBeAttached()
  })
})

test('fifteen things in one hour: each one can still be opened', async ({ calendar, server }) => {
  for (let n = 1; n <= 15; n++) await server.add(`Call ${n}`, { start: `${SUN}T11:00`, minutes: 60 })
  await calendar.open()
  await expect(calendar.block('Call 1')).toBeVisible()
  for (const title of ['Call 1', 'Call 8', 'Call 15']) {
    await calendar.column(SUN).getByRole('button', { name: '+12' }).click()
    await calendar.window.getByRole('button', { name: new RegExp(`^${title} `) }).click()
    await expect(calendar.title).toHaveValue(title)
    await calendar.closeWindow()
  }
})

test('a full day has no free hour: a new task still gets a time that you choose', async ({
  calendar,
  page,
  server,
}) => {
  await server.add('Conference', { start: `${TODAY}T00:00`, minutes: 1440, kind: 'event' })
  await calendar.open()
  await calendar.write('Call the printer again today')
  await page.keyboard.press('Enter')
  await calendar.question.fill('18')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Added: Call the printer again')
  expect(await server.times('Call the printer again')).toEqual([`${TODAY} 18:00 to 18:30`])
})

test('days with more entries than the page can show: it says so, one time', async ({ calendar, page }) => {
  await page.route('**/api/range?*', async route => {
    const answer = await route.fetch()
    await route.fulfill({ json: { ...(await answer.json()), is_cut: true } })
  })
  await calendar.open()
  await calendar.expectMessage('Some of them are missing here')
  await calendar.comeBack()
  const next = page.waitForResponse('**/api/range?*')
  await calendar.view('Month')
  await next
  await expect(calendar.messages.getByText('Some of them are missing here')).toHaveCount(1)
})
