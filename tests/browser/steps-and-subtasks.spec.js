import { middle } from './calendar.js'
import { expect, FRI, SAT, SUN, test, TODAY } from './fixtures.js'

const steps = (...texts) => texts.map(text => ({ text }))
const idOf = async (server, title) => (await server.blocks(title))[0].owner.slice(5)

/** The steps that you can read in a block, with the count of the ones that have no room: "Dry it +2". */
const stepsIn = block =>
  block.evaluate(outer => {
    const edge = outer.getBoundingClientRect()
    return [...outer.querySelectorAll('.st')]
      .filter(step => {
        const box = step.getBoundingClientRect()
        return box.height && box.bottom <= edge.bottom && box.left < edge.right
      })
      .map(step => [step.innerText.trim(), step.dataset.more].filter(Boolean).join(' '))
  })

test('a ring ticks a step off right in the block, the card stays shut, and undo works', async ({
  calendar,
  page,
  server,
}) => {
  const checklist = steps('Take it down', 'Sand it', 'First coat', 'Second coat', 'Hang it up', 'Clean up')
  const id = await server.add('Paint the door', { start: `${SUN}T10:00`, minutes: 120, checklist })
  await calendar.open()
  await calendar.scrollTo('09:00')
  const door = calendar.block('Paint the door')
  expect(await stepsIn(door)).toEqual(['Take it down', 'Sand it', 'First coat', 'Second coat +2'])
  await expect(door, 'no count beside the steps').not.toContainText('steps', { useInnerText: true })

  await door.getByRole('button', { name: 'Done: Sand it' }).click()
  await calendar.expectMessage('Done: Sand it')
  await calendar.expectClosed()
  await expect.poll(() => stepsIn(door)).toEqual(['Take it down', 'First coat', 'Second coat', 'Hang it up +1'])
  expect((await server.item(id)).checklist.map(step => step.done)).toEqual([false, true, false, false, false, false])

  await calendar.undo()
  await calendar.expectMessage('Undone')
  await expect.poll(async () => (await stepsIn(door))[1]).toBe('Sand it')
  await page.keyboard.press('3')
  await expect(calendar.block('Paint the door')).toBeVisible()
  await expect(calendar.grid.locator('.st'), 'not in the month').toHaveCount(0)
})

test('a small block keeps the count, and a repeated task ticks for one day only', async ({ calendar, server }) => {
  const checklist = steps('Rinse', 'Dry')
  const tea = await server.add('Tea', { start: `${SAT}T16:00`, minutes: 120, checklist, rrule: 'FREQ=DAILY' })
  await server.add('Post', { start: `${SUN}T13:00`, minutes: 45, checklist })
  await calendar.open()
  await calendar.scrollTo('12:00')
  await expect(calendar.block('Post')).toContainText('0 of 2 steps')
  expect(await stepsIn(calendar.block('Post'))).toEqual([])

  await calendar.block('Tea', { day: SAT }).getByRole('button', { name: 'Done: Rinse' }).click()
  await calendar.expectMessage('Done: Rinse')
  expect((await server.blocks('Tea')).map(block => block.steps)).toEqual([
    [1, 2],
    [0, 2],
  ])
  expect((await server.item(tea)).checklist.filter(step => step.done)).toEqual([])
})

test('a subtask in the time of its task stands inside it', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.scrollTo('09:30')
  const { frame, inside, onTitle } = await calendar.insideOf('Renew the balcony', SAT)
  expect(inside.map(block => block.title)).toEqual(['Sand the boards'])
  expect(inside[0].box.width).toBeGreaterThan(frame.width * 0.8)
  expect(onTitle).toEqual([])
  await expect(calendar.block('Sand the boards').locator('.up'), 'the name of the task is not said again').toHaveCount(
    0,
  )
  const saturday = (await server.blocks()).filter(block => block.start.startsWith(SAT))
  expect(saturday.filter(block => block.conflict)).toEqual([])
})

test('a subtask at another time has the name of its task above it, in all views', async ({
  calendar,
  page,
  server,
}) => {
  const id = await idOf(server, 'Buy the wood oil')
  await server.change(id, { start: `${SUN}T16:00`, end: `${SUN}T17:00` })
  await calendar.open()
  await calendar.scrollTo('12:00')
  const oil = calendar.block('Buy the wood oil')
  await expect(oil).toHaveAccessibleName(/^Task, Buy the wood oil, part of Renew the balcony, 16:00/)
  const parent = oil.locator('.up')
  await expect(parent).toHaveText('Renew the balcony')
  const above = await parent.boundingBox()
  expect(above.y + above.height).toBeLessThanOrEqual((await oil.locator('.tt').boundingBox()).y + 2)
  await parent.click()
  await expect(calendar.title).toHaveValue('Renew the balcony')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()

  await page.keyboard.press('3')
  await expect(oil.locator('.up')).toHaveText('Renew the balcony')

  await page.keyboard.press('5')
  const row = title => page.locator('.entry').filter({ has: page.locator('.tt', { hasText: title }) })
  await expect(row('Buy the wood oil').locator('.up')).toHaveText('Part of Renew the balcony')
  await expect(row('Buy the wood oil')).not.toHaveClass(/\binn\b/)
  await expect(row('Sand the boards').locator('.up')).toHaveCount(0)
  await expect(row('Sand the boards')).toHaveClass(/\binn\b/)

  await server.change(id, { start: `${FRI}T16:00`, end: `${FRI}T17:00` })
  await page.reload()
  await calendar.tab('Tasks')
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: 'Tomorrow' }).click()
  await expect(row('Buy the wood oil').locator('.up')).toHaveText('Part of Renew the balcony')
})

test('a subtask that leaves the time of its task is a normal block again', async ({ calendar }) => {
  await calendar.open()
  await calendar.scrollTo('09:30')
  await calendar.pullTo(calendar.block('Sand the boards'), SAT, '15:00')
  await calendar.expectMessage('Sand the boards: Sat 26 Dec')
  await expect(calendar.frame('Renew the balcony', SAT)).toHaveCount(0)
  await expect(calendar.block('Renew the balcony')).toHaveCount(1)
})

test('a small block of a subtask drops the name of its task before its own title', async ({ calendar }) => {
  await calendar.open()
  const oil = calendar.block('Buy the wood oil')
  await expect(oil.locator('.up')).toBeHidden()
  const outer = await oil.boundingBox()
  const title = await oil.locator('.tt').boundingBox()
  expect(title.y + title.height).toBeLessThanOrEqual(outer.y + outer.height + 1)
  expect(title.x).toBeLessThan(outer.x + outer.width)
})

test('a subtask of a subtask names only its direct task, and stands one level deep', async ({ calendar, server }) => {
  const one = await server.add('Level one', { start: `${SUN}T09:00`, minutes: 180 })
  const two = await server.add('Level two', { start: `${SUN}T09:45`, minutes: 120, parent_id: one })
  await server.add('Level three', { start: `${SUN}T10:30`, minutes: 45, parent_id: two })
  await server.add('Level four', { start: `${SUN}T14:00`, minutes: 60, parent_id: two })
  await calendar.open()
  await calendar.scrollTo('08:00')
  await expect(calendar.block('Level four')).toHaveAccessibleName(/part of Level two/)
  await expect(calendar.block('Level four')).not.toContainText('Level one')
  await expect(calendar.block('Level three')).toBeVisible()
  expect(await calendar.column(SUN).locator('.fr').count()).toBeLessThanOrEqual(1)
})

test('done with open subtasks: the message says how many, and undo brings all back', async ({ calendar, server }) => {
  const states = async (...titles) => {
    const blocks = await server.blocks()
    return titles.map(title => blocks.find(block => block.title === title).state)
  }
  await calendar.open()
  await calendar.scrollTo('09:30')
  await calendar.frame('Renew the balcony', SAT).locator('.ring').click()
  await calendar.expectMessage('Done: Renew the balcony, and 2 subtasks')
  expect(await states('Sand the boards', 'Buy the wood oil')).toEqual(['done', 'done'])
  await calendar.undo()
  await calendar.expectMessage('Undone: Done: Renew the balcony, and 2 subtasks')
  expect(await states('Renew the balcony', 'Sand the boards')).toEqual(['open', 'open'])
})

test('the panel: a task opens and shows its subtasks, and each one can be pulled to an hour', async ({
  calendar,
  server,
}) => {
  await calendar.open()
  const rows = calendar.panel.locator('.thing.task')
  const row = title => rows.filter({ hasText: title })
  await expect(row('Choose two scenes')).toHaveCount(0)
  await calendar.button('3 subtasks of Prepare the reading').click()
  await expect(row('Choose two scenes')).toBeVisible()
  const names = await rows.locator('.tt').allTextContents()
  const parent = names.indexOf('Prepare the reading')
  expect(names.slice(parent + 1, parent + 4)).toEqual([
    'Choose two scenes',
    'Write the introduction',
    'Practise with a clock',
  ])
  const left = async title => (await row(title).locator('.ring').boundingBox()).x
  expect((await left('Choose two scenes')) - (await left('Prepare the reading'))).toBeGreaterThan(15)

  await calendar.pullTo(calendar.waitingInPanel('Choose two scenes'), SUN, '11:00')
  await calendar.expectMessage('Choose two scenes: Sun 27 Dec')
  expect(await server.times('Choose two scenes')).toEqual([`${SUN} 11:00 to 11:30`])
  expect((await server.blocks('Choose two scenes'))[0].parent).toBe('Prepare the reading')
  await calendar.button('2 subtasks of Prepare the reading').click()
  await expect(row('Practise with a clock')).toHaveCount(0)
})

test('the panel: a subtask of a task that has its day stands below the name of that task', async ({
  calendar,
  server,
}) => {
  await server.add('Return the sander', { parent_id: await idOf(server, 'Renew the balcony'), minutes: 15 })
  await calendar.open()
  const name = calendar.panel.locator('.of-task')
  await expect(name).toContainText('Renew the balcony')
  await expect(calendar.panel.locator('.of-task + *')).toContainText('Return the sander')
  await name.getByRole('button').click()
  await expect(calendar.title).toHaveValue('Renew the balcony')
})

test('"Plan" puts the subtasks and the task with steps into the two hours of the frame', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.button(/^Plan:/).click()
  await page.getByRole('button', { name: 'Show a proposal' }).click()
  await expect.poll(() => calendar.grid.locator('.ev.ghost').count()).toBeGreaterThanOrEqual(5)
  await expect(calendar.proposal.locator('.missed'), 'two hours are full').toContainText('1 more task')
  const { inside } = await calendar.insideOf('Write the novel', FRI)
  const names = inside.map(block => block.title).sort()
  expect(names).toEqual(['Choose two scenes', 'Revise chapter three', 'Write the introduction'])

  const { lines } = (await server.api('GET', '/proposals')).proposals.find(proposal => proposal.state === 'open')
  const line = title => lines.find(one => one.title === title)
  expect(line('Prepare the reading'), 'the task itself is not placed a second time').toBeUndefined()
  expect(line('Choose two scenes').start < line('Write the introduction').start, 'in their order').toBe(true)
  const novel = await server.blocks('Write the novel', TODAY, '2027-01-07')
  for (const title of ['Choose two scenes', 'Revise chapter three']) {
    const { start, end } = line(title)
    expect(
      novel.some(block => block.start <= start && end <= block.end),
      `${title} is at ${start}`,
    ).toBe(true)
  }
})

test(
  'a step in a block opens the card: it is no target for a finger',
  { tag: '@phone' },
  async ({ calendar, page, server }) => {
    const checklist = steps('Sand it', 'First coat')
    await server.add('Paint the door', { start: `${TODAY}T12:00`, minutes: 120, checklist })
    await calendar.open()
    await calendar.scrollTo('11:00')
    const ring = middle(await calendar.block('Paint the door').locator('.tick').first().boundingBox())
    await page.touchscreen.tap(ring.x, ring.y)
    await expect(calendar.title).toHaveValue('Paint the door')
    expect((await server.blocks('Paint the door'))[0].steps).toEqual([0, 2])
  },
)

test('a subtask that is written but not sent with Enter is saved by "Save"', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.moreFields()
  await calendar.window.getByRole('textbox', { name: 'New subtask' }).fill('Read the last page again')
  await calendar.save()
  await calendar.expectClosed()
  const [{ owner }] = await server.blocks('Review the contract')
  const { children } = await server.item(owner.slice('item:'.length))
  expect(children.map(({ title }) => title)).toEqual(['Read the last page again'])
})

test('Enter writes one subtask after the other, and the field is free again', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Order paint samples')
  await calendar.moreFields()
  const field = calendar.window.getByRole('textbox', { name: 'New subtask' })
  for (const title of ['Ask for the price', 'Choose the blue']) {
    await field.fill(title)
    await field.press('Enter')
    await expect(field).toHaveValue('')
    await expect(calendar.window.getByRole('button', { name: title })).toBeVisible()
  }
  const [{ owner }] = await server.blocks('Order paint samples')
  const { children } = await server.item(owner.slice(5))
  expect(children.map(({ title }) => title)).toEqual(['Ask for the price', 'Choose the blue'])
})
