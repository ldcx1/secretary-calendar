// What the page shows of the times at other places: bars, colours, names and years.
import { expect, test } from './fixtures.js'
import { barsOn, beAt, groundOf, JAN, openJanuary, sweepDays } from './stays.js'

const headingsOf = calendar => calendar.panel.getByRole('heading').allTextContents()
const yearDay = (page, day) => page.locator(`.year [data-date="${day}"]`)
const groundColor = button => button.evaluate(element => getComputedStyle(element).backgroundColor)

test('a bar lies only on the days where its place counts: not on a weekend between two weeks', async ({ calendar }) => {
  await calendar.open()
  await openJanuary(calendar)
  const studio = ['Studio 11:00–19:00 Mon to Fri']
  expect(await barsOn(calendar, `${JAN}18`)).toEqual(studio)
  expect(await barsOn(calendar, `${JAN}22`)).toEqual(studio)
  expect(await barsOn(calendar, `${JAN}23`)).toEqual([])
  expect(await barsOn(calendar, `${JAN}24`)).toEqual([])
  expect(await barsOn(calendar, `${JAN}25`)).toEqual(studio)
})

test('each Monday has a short bar, and a trip that lies on it takes its day', async ({ calendar, server }) => {
  await beAt(server, 'Home', `${JAN}11`, '2027-02-01', { weekdays: [0] })
  await beAt(server, 'Porto', `${JAN}24`, `${JAN}26`)
  await beAt(server, 'Client', `${JAN}13`, `${JAN}14`)
  await calendar.open()
  await openJanuary(calendar)
  expect(await barsOn(calendar, `${JAN}11`)).toEqual(['Home each Mon'])
  expect(await barsOn(calendar, `${JAN}12`)).toEqual([])
  expect(await barsOn(calendar, `${JAN}25`)).toEqual(['Porto'])
  await calendar.bar('Home each Mon').first().click()
  await expect(calendar.panel, 'only what touches the Mondays').not.toContainText('On 13 to 14 Jan')
  await expect(calendar.panel).toContainText('On 24 to 26 Jan 2027: Porto')
})

test('a day of its own in a trip has its own bar', async ({ calendar, server }) => {
  await beAt(server, 'Client', '2026-12-28', '2026-12-31')
  await calendar.open()
  await openJanuary(calendar)
  expect(await barsOn(calendar, '2026-12-29')).toEqual(['Client'])
  expect(await barsOn(calendar, '2026-12-30')).toEqual(['Home, from 13:00 Studio'])
  expect(await barsOn(calendar, '2026-12-31')).toEqual(['Client'])
})

test('a day with three places has the colours of all three', async ({ calendar }) => {
  await calendar.open()
  await openJanuary(calendar)
  await expect(calendar.cell(`${JAN}21`)).toHaveClass(/c-orange d-blue e-green/)
  const colors = await calendar.cell(`${JAN}21`).evaluate(cell => getComputedStyle(cell).backgroundImage)
  const two = await calendar.cell(`${JAN}14`).evaluate(cell => getComputedStyle(cell).backgroundImage)
  const stops = text => new Set(text.match(/color\([^)]*\)/g)).size
  expect(stops(colors)).toBeGreaterThan(stops(two))
})

test('a time without a place has a word at the head of its days: its name, or "Away"', async ({ calendar, server }) => {
  await beAt(server, null, '2026-12-25', '2026-12-25')
  await beAt(server, null, '2026-12-26', '2026-12-27', { name: 'Summer holiday' })
  await calendar.open()
  await expect(calendar.dayHead('2026-12-25')).toContainText('Away')
  await expect(calendar.dayHead('2026-12-26')).toContainText('Summer holiday')
  await calendar.dayHead('2026-12-25').click()
  await expect(calendar.window.getByRole('radio', { name: 'Away' })).toBeChecked()
})

test('the year shows the trips in strong colours, also without the mode', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.view('Year')
  const [trip, usual] = [yearDay(page, `${JAN}06`), yearDay(page, `${JAN}26`)]
  await expect(trip).toHaveAccessibleName(/Porto/)
  const before = await groundColor(trip)
  const monday = yearDay(page, '2027-03-01')
  expect(before).not.toBe(await groundColor(monday))
  expect(await groundColor(usual)).not.toBe(await groundColor(monday))
  await calendar.openPlaces()
  expect(await groundColor(trip)).toBe(before)
})

test('at the end of a year, the view "Year" begins with this month', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.view('Year')
  const heading = page.getByRole('heading', { level: 1 })
  const months = page.locator('.year .month')
  await expect(heading).toHaveText(/Dec 2026 – Nov\s*2027/)
  await expect(months.first()).toHaveText('December 2026')
  await calendar.openPlaces()
  await calendar.placeToTake('Porto').click()
  const [from, to] = [await yearDay(page, `${JAN}11`).boundingBox(), await yearDay(page, `${JAN}14`).boundingBox()]
  await calendar.pull(
    { x: from.x + 8, y: from.y + 8 },
    { x: to.x + 8, y: to.y + 8 },
    { during: () => expect(calendar.hint).toHaveText('11 to 14 Jan 2027') },
  )
  await calendar.expectMessage('Porto: 11 to 14 Jan 2027')
  expect((await server.api('GET', '/places')).stays.some(({ first }) => first === `${JAN}11`)).toBe(true)
  await calendar.button('Back', { exact: true }).click()
  await expect(months.first()).toHaveText('January')
  await expect(heading).toHaveText('2026')
  await calendar.button('Forward', { exact: true }).click()
  await expect(heading).toHaveText('2027')
})

test('at the side, tasks and habits without a day stand above the places', async ({ calendar }) => {
  await calendar.open()
  const headings = await headingsOf(calendar)
  const whereIs = words => headings.findIndex(heading => heading.startsWith(words))
  expect(whereIs('Places')).toBe(headings.length - 1)
})

test('in the mode, only the newest message, and it lies on none of the days', async ({ calendar }) => {
  await calendar.open()
  await openJanuary(calendar)
  for (const [place, first, last] of [
    ['Client', '12', '13'],
    ['Studio', '14', '15'],
  ]) {
    await calendar.placeToTake(place).click()
    await sweepDays(calendar, JAN + first, JAN + last)
    await calendar.expectMessage(`${place}: ${first} to ${last} Jan 2027`)
  }
  await expect(calendar.messages.getByRole('paragraph')).toHaveCount(1)
  const [message, grid] = [await calendar.messages.boundingBox(), await calendar.grid.boundingBox()]
  expect(message.x).toBeGreaterThan(grid.x + grid.width)
})

test('the agenda has no days for a sweep: write it, or choose two days', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.openPlaces()
  await calendar.view('Agenda')
  await expect(calendar.panel).toContainText('Planned')
  await expect(calendar.panel).not.toContainText('sweep')
  await expect(calendar.placeToTake('Home')).toHaveCount(0)
  for (const [name, day] of [
    ['First day', '12 jan'],
    ['Last day', '15 jan'],
  ]) {
    await calendar.panel.getByLabel(name).focus()
    await page.keyboard.type(day)
    await page.keyboard.press('Enter')
  }
  await calendar.placeToTake('Home').click()
  await calendar.expectMessage('Home: 12 to 15 Jan 2027')
  const { stays } = await server.api('GET', '/places')
  expect(stays.some(({ first, last }) => first === `${JAN}12` && last === `${JAN}15`)).toBe(true)
})

test.describe('with a feed that has places', () => {
  test('the field for the name of a stay says who sees it', async ({ calendar, server }) => {
    await server.api('PUT', '/feed', { on: true })
    await calendar.open()
    await openJanuary(calendar)
    await calendar.bar('Porto').click()
    await calendar.panel.getByRole('button', { name: 'Give it a name' }).click()
    await expect(calendar.panel).toContainText('Who reads your feed sees this name.')
  })
})

test(
  'the year on a phone: the days are too small for a finger, so the month opens with the place in the hand',
  { tag: '@phone' },
  async ({ calendar, page }) => {
    await calendar.open()
    await calendar.view('Year')
    await calendar.openPlaces()
    await calendar.placeToTake('Porto').tap()
    await expect(calendar.panel).toContainText('Touch the month of the first day')
    await calendar.button('February 2027').tap()
    await expect(calendar.panel).toContainText('Touch the first day')
    for (const day of ['2027-02-15', '2027-02-17']) {
      const { x, y } = await groundOf(calendar, day)
      await page.touchscreen.tap(x, y)
    }
    await calendar.expectMessage('Porto: 15 to 17 Feb 2027')
  },
)

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test(
    'the bar of the open card is there, also when plans meet',
    { tag: '@phone' },
    async ({ calendar, server, page }) => {
      await beAt(server, 'Home', `${JAN}01`, `${JAN}31`)
      await beAt(server, 'Client', `${JAN}10`, `${JAN}20`)
      await calendar.open()
      await openJanuary(calendar)
      await calendar.placeToTake('Porto').tap()
      for (const day of [`${JAN}12`, `${JAN}14`]) {
        const { x, y } = await groundOf(calendar, day)
        await page.touchscreen.tap(x, y)
      }
      await calendar.expectMessage('Porto: 12 to 14 Jan 2027')
      expect(await barsOn(calendar, `${JAN}13`)).toEqual(['Porto'])
    },
  )

  test('the button for a new place is on the page', { tag: '@phone' }, async ({ calendar }) => {
    await calendar.open()
    await calendar.openPlaces()
    await expect(calendar.panel.getByRole('button', { name: 'New place' })).toBeInViewport({ ratio: 1 })
  })
})
