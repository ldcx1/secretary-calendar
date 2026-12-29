import { dayAfter, expect, FRI, MON, test, TODAY, TUE, WED } from './fixtures.js'

const placesOf = async (server, day) => {
  const { places } = await server.state()
  const range = await server.api('GET', `/range?from=${day}&to=${dayAfter(day)}`)
  const name = id => places.find(place => place.id === id)?.name
  return (range.places[day]?.parts ?? []).map(([hour, id]) => `${hour} ${name(id)}`)
}

const boxesOfBlocks = calendar =>
  calendar.grid.locator('.ev').evaluateAll(blocks =>
    blocks.map(block => {
      const { x, y, height } = block.getBoundingClientRect()
      return `${block.dataset.id} ${Math.round(x)} ${Math.round(y)} ${Math.round(height)}`
    }),
  )

const background = (calendar, day) =>
  calendar.grid.locator(`.hd[data-date="${day}"]`).evaluate(head => getComputedStyle(head).backgroundImage)

test('click on a day and choose a place: the background changes, and no block moves', async ({ calendar, server }) => {
  await calendar.open()
  const blocks = await boxesOfBlocks(calendar)
  const studio = await background(calendar, WED)

  await calendar.dayHead(WED).click()
  await calendar.window.getByRole('radio', { name: 'Home' }).click()

  await expect(calendar.dayHead(WED)).toContainText('Home')
  await expect.poll(() => background(calendar, WED)).not.toBe(studio)
  expect(await placesOf(server, WED)).toEqual(['00:00 Home'])
  expect(await boxesOfBlocks(calendar)).toEqual(blocks)

  await calendar.undo()
  await expect(calendar.dayHead(WED)).toContainText('Studio')
})

test('pull over three days: all of them get the place', async ({ calendar, server }) => {
  await calendar.open()
  const first = await calendar.dayHead(MON).boundingBox()
  const last = await calendar.dayHead(WED).boundingBox()
  await calendar.pull(
    { x: first.x + 30, y: first.y + first.height / 2 },
    { x: last.x + last.width / 2, y: last.y + last.height / 2 },
    { during: () => expect(calendar.grid.locator('.hd.picked')).toHaveCount(3) },
  )
  await expect(calendar.window).toContainText('3 days')
  await calendar.window.getByRole('radio', { name: 'Client' }).click()

  await expect(calendar.dayHead(MON)).toContainText('Client')
  for (const day of [MON, TUE, WED]) expect(await placesOf(server, day)).toEqual(['00:00 Client'])
  expect(await placesOf(server, TODAY)).toEqual(['00:00 Client', '14:00 Home'])
})

test('after a pull over some days that you leave, one click on the first day opens it', async ({ calendar, page }) => {
  await calendar.open()
  const first = await calendar.dayHead(MON).boundingBox()
  const last = await calendar.dayHead(WED).boundingBox()
  await calendar.pull(
    { x: first.x + 30, y: first.y + first.height / 2 },
    { x: last.x + last.width / 2, y: last.y + last.height / 2 },
  )
  await expect(calendar.window).toContainText('3 days')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()
  await calendar.dayHead(MON).click()
  await expect(calendar.window).toContainText('Monday')
})

test('"Each Friday" changes the normal week, and the exception of one day stays', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.dayHead(FRI).click()
  await calendar.window.getByRole('radio', { name: 'Each Friday' }).click()
  await calendar.window.getByRole('radio', { name: 'Studio' }).click()
  await calendar.save()
  await expect(calendar.dayHead(FRI)).toContainText('Studio')
  expect(await placesOf(server, '2027-01-01')).toEqual(['00:00 Studio'])
  expect(await placesOf(server, TUE)).toEqual(['00:00 Client'])
})

test('"Each Friday" for a day to come: the days before it stay', async ({ calendar, page, server }) => {
  const [before, chosen, after] = [FRI, dayAfter(FRI, 7), dayAfter(FRI, 49)]
  const placeBefore = await placesOf(server, before)
  await calendar.open()
  await page.keyboard.press('Shift+ArrowRight')
  await calendar.dayHead(chosen).click()
  await calendar.window.getByRole('radio', { name: 'Each Friday' }).click()
  await calendar.window.getByRole('radio', { name: 'Studio' }).click()
  await calendar.save()
  await expect(calendar.dayHead(chosen)).toContainText('Studio')
  expect(await placesOf(server, after)).toEqual(['00:00 Studio'])
  expect(await placesOf(server, before)).toEqual(placeBefore)
})

test('a day with two places changes its background at the hour', async ({ calendar }) => {
  await calendar.open()
  const second = calendar.grid.locator(`.ln[data-date="${TODAY}"] .pl`, { hasText: 'from 14:00 Home' })
  const top = (await second.boundingBox()).y
  const line = (await calendar.slot(TODAY, '14:00')).y - 3
  expect(Math.abs(top - line)).toBeLessThan(3)
})

test('the place of two days from the phone', { tag: '@phone' }, async ({ calendar, server }) => {
  await calendar.open()
  await calendar.dayHead(TODAY).click()
  await calendar.button('Friday 25 December', { exact: true }).click()
  await expect(calendar.window).toContainText('2 days')
  await calendar.button('Take this hour away').click()
  await calendar.window.getByRole('radio', { name: 'Studio' }).click()
  await expect(calendar.dayHead(TODAY)).toContainText('Studio')
  expect(await placesOf(server, FRI)).toEqual(['00:00 Studio'])
})

test('after a place is removed, Escape closes the window and Ctrl Z brings the place back', async ({
  calendar,
  page,
}) => {
  await calendar.open()
  await calendar.menu('Places and the normal week')
  await calendar.button('Remove Studio').click()
  await calendar.expectMessage('Removed: Studio')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()
  await page.keyboard.press('Control+z')
  await calendar.expectMessage('Undone')
  await expect(calendar.dayHead(WED)).toContainText('Studio')
})

test('a new name of a place counts when Escape closes the window, and "Undo" brings the old one', async ({
  calendar,
  page,
  server,
}) => {
  const names = async () => (await server.state()).places.map(place => place.name)
  const before = await names()
  await calendar.open()
  await calendar.menu('Places and the normal week')
  const name = calendar.window.getByRole('textbox', { name: 'Name of the place' }).first()
  await name.fill('The garden')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()
  await expect.poll(names).toContain('The garden')
  await calendar.menu('Places and the normal week')
  await expect(name).toHaveValue('The garden')
  await calendar.closeWindow()
  await page.keyboard.press('Control+z')
  await calendar.expectMessage('Undone')
  await calendar.menu('Places and the normal week')
  await expect(name).toHaveValue(before[0])
})

test('a third place on a day that begins early gets its hour with two digits', async ({ calendar }) => {
  await calendar.open()
  await calendar.dayHead(FRI).click()
  const another = calendar.button('Another place from an hour on')
  const hours = calendar.window.getByRole('combobox', { name: 'Time when the place changes' })
  await another.click()
  await hours.first().fill('5')
  await another.click()
  await expect(hours.nth(1)).toHaveValue('08:00')
})

test('"As in the normal week" takes the exception of a day away', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.dayHead(TUE).click()
  await calendar.button('As in the normal week').click()
  await calendar.expectMessage('As in the normal week again')
  expect(await placesOf(server, TUE)).toEqual(['00:00 Home'])
})

test.describe('a calendar without a place', () => {
  test.use({ sample: false })

  test('the click on a day leads to the first place, and then the day can have it', async ({ calendar, server }) => {
    await calendar.openEmpty()
    await calendar.headOfToday.click()
    await calendar.button('Make your places').click()
    const name = calendar.window.getByRole('textbox', { name: 'New place' })
    await name.fill('Garden')
    await name.press('Enter')
    await expect(calendar.button('Remove Garden')).toBeVisible()
    await calendar.closeWindow()
    await calendar.headOfToday.click()
    await calendar.window.getByRole('radio', { name: 'Garden' }).click()
    await expect(calendar.headOfToday).toContainText('Garden')
    expect(await placesOf(server, TODAY)).toEqual(['00:00 Garden'])
  })
})
