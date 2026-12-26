import { expect, FRI, SAT, SUN, test, TODAY } from './fixtures.js'

test('pull a task to another day and hour, then its edge', async ({ calendar, page, server }) => {
  await calendar.open()
  const task = calendar.block('Order paint samples')
  await calendar.pullTo(task, SAT, '13:00', {
    during: () => expect(calendar.hint).toHaveText(/Sat 26 Dec, 13:00 to 13:30.*Free/),
  })
  await calendar.expectMessage('13:00')
  expect(await server.times('Order paint samples')).toEqual([`${SAT} 13:00 to 13:30`])

  const box = await task.boundingBox()
  const edge = { x: box.x + box.width / 2, y: box.y + box.height - 2 }
  await page.mouse.move(edge.x, edge.y)
  await calendar.pull(edge, { x: edge.x, y: (await calendar.slot(SAT, '14:30')).y - 5 })
  await expect.poll(() => server.times('Order paint samples')).toEqual([`${SAT} 13:00 to 14:30`])
})

test('Ctrl Z takes back my last change', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.pullTo(calendar.block('Order paint samples'), SAT, '13:00')
  await calendar.expectMessage('Sat 26 Dec')
  await page.keyboard.press('Control+z')
  await calendar.expectMessage('Undone')
  expect(await server.times('Order paint samples')).toEqual([`${FRI} 10:00 to 10:30`])
})

test('a task from the panel gets the hour where you let it go', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.pullTo(calendar.button(/^Fix the kitchen lamp/), SUN, '11:00')
  await calendar.expectMessage('Fix the kitchen lamp: Sun 27 Dec')
  expect(await server.times('Fix the kitchen lamp')).toEqual([`${SUN} 11:00 to 11:30`])
})

test('a habit from the panel goes to a free hour, and an overlap is named on the way', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.scrollTo('12:00')
  await calendar.pullTo(calendar.button(/^Run 45 min/), TODAY, '15:45', {
    during: () => expect(calendar.hint).toHaveText(/Overlaps with Dentist/),
    letGo: false,
  })
  const free = await calendar.slot(TODAY, '18:00')
  await page.mouse.move(free.x, free.y + 5, { steps: 5 })
  await expect(calendar.hint).toContainText('Free')
  await page.mouse.up()
  await expect.poll(async () => (await server.times('Run')).at(-1)).toMatch(/^2026-12-24 18:/)
  expect(await server.blocks('Run')).toHaveLength(2)
})

test('a repeated event asks which days, and "Cancel" puts it back', async ({ calendar, server }) => {
  await calendar.open()
  const friday = calendar.block('Stand-up', { day: FRI })
  const { y } = await friday.boundingBox()
  await calendar.pullTo(friday, FRI, '11:00')
  await calendar.button('Cancel').click()
  await calendar.expectClosed()
  await expect.poll(async () => Math.abs((await friday.boundingBox()).y - y)).toBeLessThan(2)
  expect((await server.times('Stand-up')).at(-1)).toBe(`${FRI} 09:30 to 09:45`)

  await calendar.pullTo(friday, FRI, '11:00')
  await calendar.button('Only this day').click()
  await calendar.expectMessage('Stand-up: Fri 25 Dec')
  const hours = (await server.blocks('Stand-up')).map(block => block.start.slice(11))
  expect(hours).toEqual(['09:30', '09:30', '09:30', '09:30', '11:00'])
})

test('hold a block with a finger and pull it', { tag: '@phone' }, async ({ calendar, server }) => {
  await calendar.open()
  await calendar.pullTo(calendar.block('Dentist'), TODAY, '12:30')
  await calendar.expectMessage(/Dentist: Thu,? 24 Dec, 12:30/)
  expect(await server.times('Dentist')).toEqual([`${TODAY} 12:30 to 13:15`])
})

test('Ctrl and a pull makes a copy, and the first one stays', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.pullTo(calendar.block('Order paint samples'), SAT, '14:00', {
    during: () => page.keyboard.down('Control'),
  })
  await page.keyboard.up('Control')
  await expect
    .poll(() => server.times('Order paint samples'))
    .toEqual(['2026-12-25 10:00 to 10:30', '2026-12-26 14:00 to 14:30'])
})
