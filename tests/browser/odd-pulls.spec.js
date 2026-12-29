import { middle } from './calendar.js'
import { expect, FRI, SAT, SUN, test, TODAY, WED } from './fixtures.js'

// A hand that lets go in a place where a thing cannot stay, or at a strange hour.

const nothingMoves = async (server, run) => {
  const before = await server.blocks()
  await run()
  expect(await server.blocks()).toEqual(before)
}

for (const [where, point] of Object.entries({
  'over the bar at the top': { x: 700, y: 40 },
  'over the panel at the side': { x: 1300, y: 500 },
  'outside of the window': { x: 700, y: -60 },
  'at the left of the window': { x: -40, y: 400 },
})) {
  test(`let a task go ${where}: it goes back, and nothing is saved`, async ({ calendar, server }) => {
    await calendar.open()
    const task = calendar.block('Order paint samples')
    await nothingMoves(server, async () => {
      await calendar.pull(await calendar.grip(task), point)
      await calendar.settled()
    })
    await calendar.scrollTo('08:00')
    const { x, y } = await task.boundingBox()
    const place = await calendar.slot(FRI, '10:00')
    expect(Math.abs(y - place.y)).toBeLessThan(6)
    expect(x).toBeLessThan(place.x)
    await expect(calendar.hint).toHaveCount(0)
    await expect(calendar.window).toHaveCount(0)
  })
}

test('let a task of the panel go beside the grid: it stays in the panel', async ({ calendar, server }) => {
  await calendar.open()
  const lamp = calendar.button(/^Fix the kitchen lamp/)
  await nothingMoves(server, async () => {
    await calendar.pull(await calendar.grip(lamp), { x: 700, y: 60 })
    await calendar.settled()
  })
  await expect(lamp).toBeVisible()
  await expect(calendar.window).toHaveCount(0)
})

test('a slow hand: the page asks for nothing in the middle of a pull, and the task goes where the hand lets go', async ({
  calendar,
  page,
}) => {
  await page.clock.install()
  await calendar.open()
  const loads = []
  page.on('request', request => loads.push(request.url()))
  await calendar.pullTo(calendar.block('Order paint samples'), SAT, '14:00', {
    during: async () => {
      await page.clock.runFor('02:00')
      expect(loads).toEqual([])
    },
  })
  await calendar.expectMessage('Sat 26 Dec, 14:00')
})

test('Escape in the middle of a pull puts the task back', async ({ calendar, page, server }) => {
  await calendar.open()
  const task = calendar.block('Order paint samples')
  await nothingMoves(server, async () => {
    await calendar.pullTo(task, SAT, '14:00', { during: () => page.keyboard.press('Escape') })
    await calendar.settled()
  })
  await expect(calendar.block('Order paint samples', { day: FRI })).toBeVisible()
  await calendar.pullTo(task, SAT, '14:00')
  await calendar.expectMessage('Sat 26 Dec, 14:00')
})

test('Escape in the middle of the pull of a frame puts it back', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.scrollTo('08:30')
  const title = middle(await calendar.frame('Job', WED).locator('.tt').boundingBox())
  await nothingMoves(server, async () => {
    await calendar.pull(title, { x: title.x + 4, y: title.y + 90 }, { during: () => page.keyboard.press('Escape') })
    await expect(calendar.hint).toHaveCount(0)
    await calendar.settled()
  })
  await expect(calendar.window).toHaveCount(0)
})

test('a task near midnight goes on in the next day, and it is one task', async ({ calendar, server }) => {
  await server.add('Night bus', { start: `${FRI}T20:00`, minutes: 90, kind: 'event' })
  await calendar.open()
  await calendar.scrollTo('14:00')
  await calendar.pullTo(calendar.block('Night bus'), SAT, '23:15')
  await calendar.expectMessage('Sat 26 Dec, 23:15')
  expect(await server.times('Night bus')).toEqual([`${SAT} 23:15 to ${SUN} 00:45`])
  await expect(calendar.block('Night bus', { day: SAT })).toBeVisible()
  await calendar.scrollTo('00:00')
  await expect(calendar.block('Night bus', { day: SUN })).toBeVisible()
  await calendar.block('Night bus', { day: SUN }).click()
  await expect(calendar.title).toHaveValue('Night bus')
  await expect(calendar.time).toHaveValue('23:15')
})

test('pull the edge of a task as far as the last line of the day: it ends at midnight', async ({
  calendar,
  page,
  server,
}) => {
  await server.add('Watch the sky', { start: `${SAT}T21:00`, minutes: 60 })
  await calendar.open()
  await calendar.scrollTo('14:00')
  const box = await calendar.block('Watch the sky').boundingBox()
  const edge = { x: box.x + box.width / 2, y: box.y + box.height - 2 }
  await page.mouse.move(edge.x, edge.y)
  const last = await calendar.slot(SAT, '23:45')
  await calendar.pull(edge, { x: edge.x, y: last.y + 8 })
  await expect.poll(() => server.times('Watch the sky')).toEqual([`${SAT} 21:00 to ${SUN} 00:00`])
})

test('a pull to the top row takes the hour away, and a pull back gives one', async ({ calendar, server }) => {
  await calendar.open()
  const task = calendar.block('Order paint samples')
  const top = await calendar.block('Water the plants', { day: SAT }).boundingBox()
  await calendar.pull(await calendar.grip(task), { x: top.x + top.width / 2, y: top.y + top.height + 8 })
  await calendar.expectMessage('Order paint samples: Sat 26 Dec')
  expect(await server.times('Order paint samples')).toEqual([SAT])
  await calendar.scrollTo('08:00') // A slow hand near the top makes the hours scroll.
  await calendar.pull(await calendar.grip(task), await calendar.slot(SAT, '14:00'))
  await calendar.expectMessage('14:00')
  expect(await server.times('Order paint samples')).toEqual([`${SAT} 14:00 to 14:30`])
})

test('a task that is only possible at one place has a sign on a day at another place', async ({ calendar, server }) => {
  const { places } = await server.state()
  const studio = places.find(place => place.name === 'Studio').id
  await server.add('Print the poster', { start: '2026-12-23T17:30', minutes: 30, place_id: studio })
  await calendar.open()
  await calendar.scrollTo('09:00')
  const poster = calendar.block('Print the poster')
  await expect(poster).not.toHaveAccessibleName(/not at the place/)
  await calendar.pullTo(poster, SUN, '14:00', {
    during: () => expect(calendar.hint).toContainText('You are at another place then'),
  })
  await calendar.expectMessage('Sun 27 Dec, 14:00')
  await expect(poster).toHaveAccessibleName(/not at the place where you are then/)
  await expect(poster.locator('.warn')).toBeVisible()
})

test('a new task pulled from a later hour to an earlier one is the same as the other way round', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.pull(await calendar.slot(SUN, '15:20'), await calendar.slot(SUN, '14:00'))
  await calendar.title.fill('Paint the wall')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Paint the wall')).toBeVisible()
  expect(await server.times('Paint the wall')).toEqual([`${SUN} 14:00 to 15:30`])
})

test('a pull that ends where it began changes nothing and opens nothing', async ({ calendar, page, server }) => {
  await calendar.open()
  const from = await calendar.grip(calendar.block('Order paint samples'))
  await nothingMoves(server, async () => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 90, from.y + 90, { steps: 8 })
    await page.mouse.move(from.x, from.y, { steps: 8 })
    await page.mouse.up()
    await calendar.settled()
  })
  await expect(calendar.window).toHaveCount(0)
  const { changes } = await server.api('GET', '/changes')
  expect(changes[0].title).not.toContain('Order paint samples')
  expect(await server.times('Dentist')).toEqual([`${TODAY} 15:30 to 16:15`])
})
