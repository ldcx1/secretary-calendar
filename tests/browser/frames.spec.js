import { middle } from './calendar.js'
import { expect, FRI, MON, SAT, test, TUE, WED } from './fixtures.js'

const titles = blocks => blocks.map(block => block.title).sort()
const FRAME_OF_EACH_FRIDAY = { goal: { kind: 'days', days: [4] }, frame: true }

test('a calm block over the full width of the day, and what is inside lies on it', async ({ calendar }) => {
  await calendar.open()
  await calendar.scrollTo('08:30')
  const { frame, head, column, inside, onTitle } = await calendar.insideOf('Job', WED)
  expect(frame.width).toBeGreaterThan(column.width * 0.88)
  expect(titles(inside)).toEqual(['Clean the brushes', 'Lunch with Mira', 'Send the offer to the bakery', 'Stand-up'])
  for (const { title, box, clash } of inside) {
    expect(box.width, `${title} shares its width`).toBeGreaterThan(frame.width * 0.8)
    expect(box.x, `${title} has a small inset`).toBeGreaterThan(frame.x + 5)
    expect(box.x, `${title} has a small inset`).toBeLessThan(frame.x + 20)
    expect(clash, `${title}: no overlap`).toBe(false)
  }
  expect(titles(onTitle), 'the title is free').toEqual([])
  const standUp = inside.find(block => block.title === 'Stand-up').box
  expect(head.y, 'the title is below the event at the start of the frame').toBeGreaterThan(
    standUp.y + standUp.height - 2,
  )
  await expect(calendar.frame('Job', WED).locator('.hh')).toHaveAttribute(
    'aria-label',
    /^Habit, Job, 09:30 to 17:00, other things may be inside.*, 4 things inside$/,
  )
  await expect(calendar.grid.locator('.ln .ev.within .warn')).toHaveCount(0)
})

test('a click on a free part opens the frame, and a pull there makes a new task', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.scrollTo('08:30')
  const free = await calendar.slot(WED, '14:00')
  await page.mouse.click(free.x, free.y + 6)
  await expect(calendar.window.getByRole('heading', { name: 'Job' })).toBeVisible()
  await expect(calendar.window).toContainText('4 things stand inside, and stay where they are')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()

  await calendar.pull(await calendar.slot(WED, '13:50'), await calendar.slot(WED, '14:20'))
  await expect(calendar.title).toBeVisible()
  await expect(calendar.window, 'the frame is no overlap').not.toContainText('Overlaps')
  await calendar.title.fill('Cut the paper')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Cut the paper')).toBeVisible()
  expect(await server.times('Cut the paper')).toEqual([`${WED} 13:45 to 14:30`])
  expect((await server.blocks('Cut the paper'))[0].conflict).toBe(false)
})

test('its title opens it with a click and with Enter, and its ring is "done"', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.scrollTo('06:30')
  const novel = calendar.frame('Write the novel', FRI)
  for (const openIt of [() => novel.locator('.tt').click(), () => novel.locator('.hh').press('Enter')]) {
    await openIt()
    await expect(calendar.window.getByRole('heading', { name: 'Write the novel' })).toBeVisible()
    await page.keyboard.press('Escape')
    await calendar.expectClosed()
  }
  await novel.locator('.ring').click()
  await calendar.expectMessage('Done: Write the novel')
  expect((await server.blocks('Write the novel')).at(-1).state).toBe('done')
})

test('a frame moves for one day, what is inside stays, and undo brings it back', async ({ calendar, server }) => {
  const others = async () => {
    const blocks = await server.blocks()
    return blocks.filter(block => block.start.startsWith(WED) && block.title !== 'Job')
  }
  const before = await others()
  await calendar.open()
  await calendar.scrollTo('08:30')
  const job = calendar.frame('Job', WED)
  const { y } = await job.boundingBox()
  const title = middle(await job.locator('.tt').boundingBox())
  const down = (await calendar.slot(WED, '11:00')).y - (await calendar.slot(WED, '09:30')).y
  await calendar.pull(
    title,
    { x: title.x + 4, y: title.y + down },
    { during: () => expect(calendar.hint).toHaveText(/11:00 to 18:30 \(7 h 30 min\)\. Free/) },
  )
  await calendar.expectMessage('Only on this day')
  await expect(calendar.window, 'the pull is no click').toHaveCount(0)
  expect(await server.times('Job')).toEqual([`${MON} 09:30 to 17:00`, `${TUE} 09:30 to 17:00`, `${WED} 11:00 to 18:30`])
  expect(await others()).toEqual(before)

  await calendar.undo()
  await calendar.expectMessage('Undone')
  expect((await server.times('Job')).at(-1)).toBe(`${WED} 09:30 to 17:00`)
  await expect.poll(async () => Math.abs((await job.boundingBox())?.y - y)).toBeLessThan(2)

  const again = middle(await job.locator('.tt').boundingBox())
  await calendar.pull(again, { x: (await calendar.slot(FRI, '12:00')).x, y: again.y })
  await expect(job).toHaveCount(0)
  expect((await server.times('Job')).at(-1)).toBe(`${FRI} 09:30 to 17:00`)
})

test('Escape while you pull a frame puts it back, and the proposal stays', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.button(/^Plan:/).click()
  await calendar.button('Show a proposal').click()
  await calendar.expectClosed()
  await expect(calendar.proposal).toBeVisible()
  await calendar.scrollTo('08:30')
  const title = middle(await calendar.frame('Job', WED).locator('.tt').boundingBox())
  await calendar.pull(title, { x: title.x, y: title.y + 80 }, { during: () => page.keyboard.press('Escape') })
  await calendar.nextDrawing()
  await expect(calendar.proposal).toBeVisible()
  expect((await server.times('Job')).at(-1)).toBe(`${WED} 09:30 to 17:00`)
})

/** Pull the grip at the bottom of the frame of Wednesday from one hour to another one. */
async function pullTheEnd(calendar, from, to) {
  const grip = middle(await calendar.frame('Job', WED).locator('.fe').boundingBox())
  const way = (await calendar.slot(WED, to)).y - (await calendar.slot(WED, from)).y
  await calendar.pull(grip, { x: grip.x, y: grip.y + way })
  await calendar.expectMessage('Only on this day')
}

test('the grip at the bottom makes one day shorter, and one day can be skipped', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.scrollTo('10:30')
  await pullTheEnd(calendar, '17:00', '16:00')
  expect(await server.times('Job')).toEqual([`${MON} 09:30 to 17:00`, `${TUE} 09:30 to 17:00`, `${WED} 09:30 to 16:00`])

  const free = await calendar.slot(MON, '13:00')
  await page.mouse.click(free.x, free.y + 5)
  await calendar.button('Skip', { exact: true }).click()
  await calendar.expectMessage('Skipped on this day: Job')
  await expect(calendar.frame('Job', MON)).toHaveClass(/s-skipped/)
  expect((await calendar.insideOf('Job', MON)).inside.length).toBeGreaterThanOrEqual(2)
  const monday = (await server.blocks()).filter(block => block.start.startsWith(MON))
  expect(monday.filter(block => block.conflict)).toEqual([])
})

test('a frame gets shorter: what stands after its new end is a block of its own, and nothing overlaps', async ({
  calendar,
  server,
}) => {
  await server.add('Read the contract again', { start: `${WED}T15:45`, minutes: 45 })
  await calendar.open()
  await calendar.scrollTo('10:30')
  const inside = async () => (await calendar.insideOf('Job', WED)).inside.map(({ title }) => title)
  expect(await inside()).toContain('Read the contract again')
  await pullTheEnd(calendar, '17:00', '14:30')
  await calendar.settled()
  expect(await inside()).not.toContain('Read the contract again')
  const block = calendar.block('Read the contract again')
  await expect(block).not.toHaveAccessibleName(/overlaps/)
  await expect(block).toHaveAccessibleName(/15:45 to 16:30/)
  expect(await server.times('Read the contract again')).toEqual([`${WED} 15:45 to 16:30`])
})

test('a frame ends in the middle of a task: the task keeps its hours, and both can still be opened', async ({
  calendar,
  server,
}) => {
  await server.add('Read the contract again', { start: `${WED}T15:45`, minutes: 45 })
  await calendar.open()
  await calendar.scrollTo('10:30')
  await pullTheEnd(calendar, '17:00', '16:00')
  await calendar.settled()
  await expect(calendar.block('Read the contract again')).toHaveAccessibleName(/15:45 to 16:30$/)
  await calendar.edit('Read the contract again')
  await expect(calendar.title).toHaveValue('Read the contract again')
  await calendar.closeWindow()
  await calendar.frame('Job', WED).locator('.tt').click()
  await expect(calendar.window).toContainText('Job')
})

test('two things at one time in a frame stand close to each other', async ({ calendar }) => {
  await calendar.open()
  const left = await calendar.block('Client workshop').boundingBox()
  const right = await calendar.block('Correct the texts for the bakery').boundingBox()
  expect(right.x - left.x - left.width).toBeLessThan(8)
  expect(Math.min(left.width, right.width)).toBeGreaterThan(50)
})

test('a task goes into a frame, and only a real overlap is named on the way', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.scrollTo('08:30')
  await calendar.pullTo(calendar.block('Order paint samples'), WED, '13:00', {
    during: () => expect(calendar.hint).toHaveText(/Overlaps with Lunch with Mira$/),
    letGo: false,
  })
  const free = await calendar.slot(WED, '14:00')
  await page.mouse.move(free.x, free.y + 6, { steps: 5 })
  await expect(calendar.hint).toHaveText(/Free$/)
  await page.mouse.up()
  await calendar.expectMessage('Order paint samples: Wed 23 Dec')
  expect(await server.times('Order paint samples')).toEqual([`${WED} 14:00 to 14:30`])
  expect((await server.blocks('Order paint samples'))[0].conflict).toBe(false)
  await calendar.settled()
  expect(titles((await calendar.insideOf('Job', WED)).inside)).toContain('Order paint samples')
})

test('two things at the same time in a frame overlap, and two frames too', async ({ calendar, server }) => {
  await server.add('Call Ana', { start: `${WED}T12:45`, minutes: 30, kind: 'event' })
  await server.api('PUT', '/habit', {
    name: 'Second job',
    color: 'teal',
    minutes: 120,
    time: '15:00',
    ...FRAME_OF_EACH_FRIDAY,
  })
  const { key } = (await server.blocks('Job')).find(block => block.start.startsWith(WED))
  const onFriday = { key, start: `${FRI}T14:00`, end: `${FRI}T18:00`, state: 'open' }
  await server.api('POST', `/habit/${await server.habitId('Job')}/day`, onFriday)

  const overlapping = new Set((await server.blocks()).filter(block => block.conflict).map(block => block.title))
  for (const title of ['Call Ana', 'Lunch with Mira', 'Second job', 'Job']) expect(overlapping).toContain(title)
  expect(overlapping).not.toContain('Buy the wood oil')

  await calendar.open()
  const job = await calendar.frame('Job', FRI).boundingBox()
  const second = await calendar.frame('Second job', FRI).boundingBox()
  const [left, right] = [job, second].sort((one, two) => one.x - two.x)
  expect(left.x + left.width, 'they stand beside each other').toBeLessThanOrEqual(right.x + 1)
})

test('a full frame has its title at the left, and nothing lies on it', async ({ calendar, page, server }) => {
  await server.add('One', { start: `${FRI}T07:00`, minutes: 60 })
  await server.add('Two', { start: `${FRI}T08:00`, minutes: 45 })
  await server.add('Three', { start: `${FRI}T08:45`, minutes: 45 })
  await calendar.open()
  await calendar.scrollTo('06:30')
  const novel = calendar.frame('Write the novel', FRI)
  await expect(novel.locator('.strip')).toBeVisible()
  const { frame, inside, onTitle } = await calendar.insideOf('Write the novel', FRI)
  expect(titles(onTitle)).toEqual([])
  expect(titles(inside)).toEqual(['One', 'Three', 'Two'])
  for (const { box, clash } of inside) {
    expect(box.x).toBeGreaterThan(frame.x + 20)
    expect(clash).toBe(false)
  }
  const strip = middle(await novel.locator('.hh').boundingBox())
  await page.mouse.click(strip.x, strip.y)
  await expect(calendar.window.getByRole('heading', { name: 'Write the novel' })).toBeVisible()
})

test('a frame over midnight stands on both days, each part with its title', async ({ calendar, server }) => {
  await server.api('PUT', '/habit', {
    name: 'Night watch',
    color: 'blue',
    minutes: 480,
    time: '22:00',
    ...FRAME_OF_EACH_FRIDAY,
  })
  await server.add('Walk around the house', { start: `${SAT}T03:00`, minutes: 30 })
  await calendar.open()
  await expect(calendar.frame('Night watch', FRI)).toHaveClass(/goes-over/)
  await expect(calendar.frame('Night watch', SAT)).toHaveClass(/goes-on/)
  const { frame, inside } = await calendar.insideOf('Night watch', SAT)
  expect(titles(inside)).toEqual(['Walk around the house'])
  expect((inside[0].box.y - frame.y) / frame.height, '03:00 is the middle of 00:00 to 06:00').toBeCloseTo(0.5, 1)
  expect(await server.blocks('Night watch')).toHaveLength(1)
})

test('the form of a habit: the switch, the lists for "Plan", and off again', async ({ calendar, server }) => {
  const plan = async () => {
    const { frame, inside } = (await server.state()).habits.find(habit => habit.name === 'Learn Spanish').plan
    return { frame, inside }
  }
  const concert = async () => (await server.blocks('Concert'))[0].conflict
  const openTheForm = async () => {
    await calendar.tab('Habits')
    await calendar.button('Change Learn Spanish').click()
    await expect(calendar.window).toBeVisible()
  }
  await calendar.open()
  await openTheForm()
  await expect(calendar.window, 'off at the start').not.toContainText('puts these lists inside')
  await calendar.turn(/^Other things may be inside/)
  await expect(calendar.window).toContainText('“Plan” puts these lists inside')
  const chosen = calendar.window.locator('.chip[aria-pressed=true]').filter({ has: calendar.page.locator('.dot') })
  await expect(chosen, 'no list at the start').toHaveCount(0)
  await calendar.window.getByRole('button', { name: 'Travel', exact: true }).click()
  await expect(chosen).toHaveText(['Travel'])
  await calendar.button('Save for all days').click()
  await calendar.expectMessage('Saved: Learn Spanish')
  expect(await plan()).toEqual({ frame: true, inside: [await server.listId('Travel')] })
  await calendar.tab('Calendar')
  await expect(calendar.frame('Learn Spanish', FRI), 'it stands behind').toBeVisible()
  expect(await concert()).toBe(false)

  await openTheForm()
  await calendar.turn(/^Other things may be inside/, false)
  await calendar.button('Save for all days').click()
  await calendar.expectClosed()
  await expect.poll(plan).toEqual({ frame: false, inside: [] })
  expect(await concert(), 'the concert overlaps again').toBe(true)
  await calendar.tab('Calendar')
  await expect(calendar.block('Learn Spanish', { day: FRI })).toBeVisible()
  await expect(calendar.frame('Learn Spanish', FRI)).toHaveCount(0)
})

test('free hours: a list of the frame may use its free parts, another list may not', async ({ calendar }) => {
  const freeHours = async list => {
    await calendar.write(`Read page one 28.12.2026 ~${list}`)
    await calendar.time.click()
    const free = calendar.window.locator('.chip.free')
    await expect(free.first()).toBeVisible()
    await expect(calendar.window.getByRole('combobox', { name: 'List' })).toHaveValue(/./)
    const hours = await free.allTextContents()
    await calendar.throwAway()
    return hours
  }
  await calendar.open()
  const inside = await freeHours('Atelier')
  expect(inside.filter(hour => hour >= '09:45' && hour < '17:00')).not.toEqual([])
  const outside = await freeHours('House')
  expect(outside.filter(hour => hour >= '07:30' && hour < '17:00')).toEqual([])
})

test.describe('with a finger', { tag: '@phone' }, () => {
  const wednesday = async calendar => {
    await calendar.open()
    await calendar.button('Back').click()
    await expect(calendar.dayHead(WED)).toBeVisible()
    await calendar.scrollTo('08:30')
  }

  test('a tap on a free part opens the frame, and holding makes a new task there', async ({
    calendar,
    page,
    server,
  }) => {
    await wednesday(calendar)
    const free = await calendar.slot(WED, '14:00')
    await page.touchscreen.tap(free.x, free.y + 6)
    await expect(calendar.window.getByRole('heading', { name: 'Job' })).toBeVisible()
    await calendar.closeWindow()

    await calendar.pull(await calendar.slot(WED, '14:05'), await calendar.slot(WED, '14:35'))
    await calendar.title.fill('Cut the paper')
    await calendar.add()
    await expect(calendar.block('Cut the paper')).toBeVisible()
    expect(await server.times('Cut the paper')).toEqual([`${WED} 14:00 to 14:45`])
    expect((await server.blocks('Cut the paper'))[0].conflict).toBe(false)
  })

  test('holding the title moves the frame', async ({ calendar, server }) => {
    await wednesday(calendar)
    const title = middle(await calendar.frame('Job', WED).locator('.tt').boundingBox())
    const down = (await calendar.slot(WED, '10:30')).y - (await calendar.slot(WED, '09:30')).y
    await calendar.pull(title, { x: title.x, y: title.y + down })
    await calendar.expectMessage('Only on this day')
    expect((await server.times('Job')).at(-1)).toBe(`${WED} 10:30 to 18:00`)
  })

  test('a swipe on the title scrolls and moves nothing', async ({ calendar, browserName, server }) => {
    test.skip(browserName === 'webkit', 'Playwright has no real touches in WebKit: events of a test do not scroll')
    await wednesday(calendar)
    const top = await calendar.scroller.evaluate(el => el.scrollTop)
    const head = middle(await calendar.frame('Job', WED).locator('.hh').boundingBox())
    await calendar.finger.swipe(head, { x: head.x, y: head.y - 120 })
    await expect.poll(() => calendar.scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(top + 40)
    expect((await server.times('Job')).at(-1)).toBe(`${WED} 09:30 to 17:00`)
  })
})
