// The field of a day, and the month that opens below it. It is our own on each device: with the look, the first day of
// the week and the formats of the calendar.
import { dayAfter, expect, FRI, SUN, test, TODAY, WED } from './fixtures.js'

const TASK = 'Review the contract'

const openDays = async calendar => {
  await calendar.open()
  await calendar.edit(TASK)
  await calendar.day.click()
  await expect(calendar.daysToChoose).toBeVisible()
}
const cell = (calendar, name) => calendar.daysToChoose.getByRole('gridcell', { name })
const month = calendar => calendar.daysToChoose.getByRole('grid')
const dayOf = async (server, title = TASK) =>
  (await server.blocks(title, '2026-11-01', '2027-06-30'))[0].start.slice(0, 10)

test('a click opens the month, and a click on a day takes it', async ({ calendar, server }) => {
  await openDays(calendar)
  await expect(month(calendar)).toHaveAccessibleName('December 2026')
  await expect(cell(calendar, 'Thursday 24 December, today')).toHaveAttribute('aria-selected', 'true')
  await cell(calendar, 'Wednesday 30 December').click()
  await expect(calendar.daysToChoose).toHaveCount(0)
  await expect(calendar.day).toHaveValue('Wed 30 Dec')
  await expect(calendar.day).toBeFocused()
  await calendar.save()
  await calendar.expectClosed()
  expect(await dayOf(server)).toBe('2026-12-30')
})

test('the buttons turn the months, the page below does not move, and "Today" comes back', async ({ calendar }) => {
  await openDays(calendar)
  const { height } = await calendar.daysToChoose.boundingBox()
  const next = calendar.daysToChoose.getByRole('button', { name: 'The next month' })
  await next.click()
  await next.click()
  await expect(month(calendar)).toHaveAccessibleName('February 2027')
  expect((await calendar.daysToChoose.boundingBox()).height).toBe(height)
  await expect(calendar.day).toHaveValue('Thu 24 Dec')
  await cell(calendar, 'Sunday 14 February 2027').click()
  await expect(calendar.day).toHaveValue('Sun 14 Feb')
  await calendar.day.click()
  await calendar.daysToChoose.getByRole('button', { name: 'Today' }).click()
  await expect(calendar.day).toHaveValue('Thu 24 Dec')
})

const groundOf = locator => locator.evaluate(element => getComputedStyle(element).backgroundColor)

test('Saturday and Sunday have another colour', { tag: '@everywhere' }, async ({ calendar }) => {
  await openDays(calendar)
  const [friday, saturday, sunday] = await Promise.all(
    ['Friday 11 December', 'Saturday 12 December', 'Sunday 13 December'].map(name => groundOf(cell(calendar, name))),
  )
  expect(saturday).not.toBe(friday)
  expect(sunday).toBe(saturday)
})

test('only with the keyboard', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.edit(TASK)
  await calendar.day.focus()
  await page.keyboard.press('ArrowDown')
  await expect(calendar.daysToChoose).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(cell(calendar, /^Thursday 24 December/)).toBeFocused()
  for (const [key, name] of [
    ['ArrowRight', 'Friday 25 December'],
    ['ArrowDown', 'Friday 1 January 2027'],
    ['ArrowLeft', 'Thursday 31 December'],
    ['PageDown', 'Sunday 31 January 2027'],
    ['PageDown', 'Sunday 28 February 2027'],
    ['PageUp', 'Thursday 28 January 2027'],
    ['Home', 'Monday 25 January 2027'],
    ['End', 'Sunday 31 January 2027'],
    ['ArrowUp', 'Sunday 24 January 2027'],
    ['Shift+PageDown', 'Monday 24 January 2028'],
    ['Shift+PageUp', 'Sunday 24 January 2027'],
  ]) {
    await page.keyboard.press(key)
    await expect(cell(calendar, name), key).toBeFocused()
  }
  await expect(calendar.day, 'only Enter takes the day').toHaveValue('Thu 24 Dec')
  await page.keyboard.press('Enter')
  await expect(calendar.daysToChoose).toHaveCount(0)
  await expect(calendar.window, 'Enter takes the day and does not save the form').toBeVisible()
  await expect(calendar.day).toHaveValue('Sun 24 Jan')
  await expect(calendar.day).toBeFocused()
  await page.keyboard.press('Control+Enter')
  await calendar.expectClosed()
  expect(await dayOf(server)).toBe('2027-01-24')
})

test('Escape closes the month first, and the day of before is there again', async ({ calendar, page }) => {
  await openDays(calendar)
  await calendar.day.fill('30 dec')
  await expect(cell(calendar, 'Wednesday 30 December')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await expect(calendar.daysToChoose).toHaveCount(0)
  await expect(calendar.day).toHaveValue('Thu 24 Dec')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()
})

test('a day that you write', async ({ calendar, page }) => {
  await openDays(calendar)
  const written = {
    30: 'Wed 30 Dec',
    3: 'Sun 3 Jan',
    '24 dec': 'Thu 24 Dec',
    '5 jan': 'Tue 5 Jan',
    'Jan 5': 'Tue 5 Jan',
    'Tue 5 Jan': 'Tue 5 Jan',
    '1st february': 'Mon 1 Feb',
    '6.1.': 'Wed 6 Jan',
    '6/1': 'Wed 6 Jan',
    '6.1.2027': 'Wed 6 Jan',
    '6/1/27': 'Wed 6 Jan',
    '2027-02-28': 'Sun 28 Feb',
    '29 feb': '29 Feb 2028',
    '24 dec 2031': '24 Dec 2031',
    fri: 'Fri 25 Dec',
    thursday: 'Thu 24 Dec',
    today: 'Thu 24 Dec',
    tomorrow: 'Fri 25 Dec',
  }
  for (const [text, day] of Object.entries(written)) {
    await calendar.day.click()
    await calendar.day.fill(text)
    await page.keyboard.press('Enter')
    await expect(calendar.day, text).toHaveValue(day)
  }
})

test('a text that is no day says so, and the day stays', async ({ calendar, page }) => {
  await openDays(calendar)
  for (const text of ['32 dec', '30 feb', 'soon', '12.13.2026', 't']) {
    await calendar.day.click()
    await calendar.day.fill(text)
    await page.keyboard.press('Enter')
    await expect(calendar.window.getByRole('alert')).toContainText('is not a day')
    await expect(calendar.window.locator('.under-when')).toContainText('Thu 24 Dec')
  }
  await calendar.time.click()
  await expect(calendar.day).toHaveValue('Thu 24 Dec')
})

test('no text means no day, only where that is possible', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.edit(TASK)
  await calendar.day.click()
  await calendar.day.fill('')
  await page.keyboard.press('Enter')
  await expect(calendar.day).toHaveValue('')
  await expect(calendar.window).toContainText('Without a day')
  await calendar.throwAway()

  await calendar.tab('Focus')
  await calendar.button(/Add/).first().click()
  const day = page.getByRole('combobox', { name: 'Day', exact: true })
  await day.fill('')
  await page.keyboard.press('Enter')
  await expect(day).toHaveValue('Thu 24 Dec')
})

test('the last day of a thing is never before its first day', async ({ calendar, page, server }) => {
  await server.add('Fair in the old town', { kind: 'event', start: WED, end: dayAfter(FRI), all_day: true })
  await calendar.open()
  await calendar.edit('Fair in the old town', { day: WED })
  const last = calendar.window.getByRole('combobox', { name: 'Last day' })
  await expect(last).toHaveValue('Fri 25 Dec')
  await last.click()
  await expect(cell(calendar, 'Tuesday 22 December')).toHaveAttribute('aria-disabled', 'true')
  await expect(calendar.daysToChoose.getByRole('button', { name: 'The month before' })).toBeDisabled()
  await cell(calendar, 'Tuesday 22 December').click({ force: true })
  await expect(calendar.daysToChoose, 'it cannot be chosen').toBeVisible()
  await last.fill('2026-12-22')
  await page.keyboard.press('Enter')
  await expect(calendar.window.getByRole('alert')).toContainText('Tue 22 Dec is before Wed 23 Dec')
  await last.fill('27')
  await page.keyboard.press('Enter')
  await calendar.save()
  await calendar.expectClosed()
  expect((await server.blocks('Fair in the old town'))[0].end).toBe(dayAfter(SUN))
})

test('the end of a repeat', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.edit(TASK)
  await calendar.window.getByRole('combobox', { name: 'Repeat' }).selectOption('own')
  const last = calendar.window.getByRole('combobox', { name: 'until, the last day of the repeat' })
  await expect(last).toHaveValue('')
  await last.click()
  await last.fill('14 jan')
  await page.keyboard.press('Enter')
  await expect(last).toHaveValue('Thu 14 Jan')
  await calendar.save()
  await calendar.expectClosed()
  const blocks = await server.blocks(TASK, TODAY, '2027-03-01')
  expect(blocks.map(block => block.start.slice(0, 10))).toEqual([TODAY, '2026-12-31', '2027-01-07', '2027-01-14'])
})

test('no window has a field of the browser for a day or a time', async ({ calendar, page }) => {
  await calendar.open()
  const own = page.locator('input:is([type=date], [type=time], [type=datetime-local], [type=month], [type=week])')
  await calendar.edit(TASK)
  await calendar.window.getByRole('combobox', { name: 'Repeat' }).selectOption('own')
  await calendar.moreFields()
  await expect(own).toHaveCount(0)
})

test.describe('a week that begins on Sunday', () => {
  test('the month begins on Sunday too', async ({ calendar, page, server }) => {
    await server.api('PUT', '/settings', { first_day: 6 })
    await openDays(calendar)
    const names = calendar.daysToChoose.getByRole('columnheader')
    await expect(names.first()).toHaveAccessibleName('Sunday')
    await expect(calendar.daysToChoose.getByRole('gridcell').first()).toHaveAccessibleName('Sunday 29 November')
    const weekend = await groundOf(cell(calendar, 'Saturday 12 December'))
    expect(await groundOf(cell(calendar, 'Sunday 13 December'))).toBe(weekend)
    expect(await groundOf(cell(calendar, 'Monday 14 December'))).not.toBe(weekend)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Home')
    await expect(cell(calendar, 'Sunday 20 December')).toBeFocused()
  })
})

test('with a finger: no keyboard opens, and each day has room for it', { tag: '@phone' }, async ({ calendar }) => {
  await openDays(calendar)
  await expect(calendar.day).toHaveAttribute('inputmode', 'none')
  const { width, height } = await cell(calendar, 'Wednesday 30 December').boundingBox()
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(38)
  expect(height).toBeGreaterThanOrEqual(44)
  await cell(calendar, 'Wednesday 30 December').tap()
  await expect(calendar.day).toHaveValue('Wed 30 Dec')

  await calendar.day.click()
  await calendar.button('Write it with the keyboard').click()
  await expect(calendar.day).not.toHaveAttribute('inputmode', 'none')
  await calendar.day.fill('5 jan')
  await calendar.page.keyboard.press('Enter')
  await expect(calendar.day).toHaveValue('Tue 5 Jan')
})

test('in a page the month comes into sight', { tag: '@everywhere' }, async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Focus')
  await calendar.button(/Add/).first().click()
  const day = page.getByRole('combobox', { name: 'Day', exact: true })
  await day.click()
  await expect(page.getByRole('gridcell').last()).toBeInViewport({ ratio: 1 })
  await page.getByRole('gridcell', { name: 'Monday 21 December' }).click()
  await expect(day).toHaveValue('Mon 21 Dec')
})
