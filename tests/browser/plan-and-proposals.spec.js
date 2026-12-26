import { expect, SAT, SUN, test, TODAY } from './fixtures.js'

const ghosts = calendar => calendar.grid.locator('.ev.ghost')
const ghost = (calendar, title) => ghosts(calendar).filter({ hasText: title })

test('a plan moves nothing before the yes: one part is refused, one is moved', async ({ calendar, page, server }) => {
  const before = await server.blocks()
  await calendar.open()
  await calendar.button(/^Plan:/).click()
  await page.getByRole('button', { name: 'Show a proposal' }).click()
  await expect(calendar.proposal).toBeVisible()
  await expect.poll(() => ghosts(calendar).count()).toBeGreaterThanOrEqual(5)
  expect(await server.blocks()).toEqual(before)

  await calendar.button('No: Call the printer').click()
  await expect(ghost(calendar, 'Call the printer')).toHaveCount(0)
  await calendar.scrollTo('12:00')
  await calendar.pullTo(ghost(calendar, 'Run').first(), TODAY, '20:00')
  await expect(calendar.proposal).toContainText('changed by you')
  expect(await server.blocks()).toEqual(before)

  await calendar.proposal.locator('footer .main').click()
  await calendar.expectMessage('changes are on the calendar')
  expect(await server.times('Run')).toContain(`${TODAY} 20:00 to 20:45`)
  expect(await server.times('Call the printer')).toEqual([TODAY])

  await calendar.undo()
  await calendar.expectMessage('Undone')
  expect(await server.blocks(), 'one undo takes all of it back').toEqual(before)
})

test('a proposal of an agent shows the difference, and "Yes" does it', async ({ calendar, server }) => {
  const [{ owner }] = await server.tasks({ text: 'website stuff' })
  const steps = ['Write the texts', 'Repair the form']
  server.agent('calendar_change', {
    title: 'Clearer',
    changes: [{ do: 'edit', owner, set: { title: 'Repair the website of the bakery', steps } }],
  })
  await calendar.open()
  await calendar.panel.getByRole('button', { name: /waits? for you/ }).click()
  await expect(calendar.proposal.locator('del', { hasText: 'website stuff for the bakery' })).toBeVisible()
  await expect(calendar.proposal.locator('ins', { hasText: 'Repair the website of the bakery' })).toBeVisible()
  await expect(calendar.proposal).toContainText('Repair the form')
  await calendar.button(/^Yes: website stuff/).click()
  await expect(calendar.waitingInPanel('Repair the website of the bakery')).toBeVisible()
})

test('a proposal says all that a yes does: the list, the task above, the last day, the day that is done', async ({
  calendar,
  page,
  server,
}) => {
  const poster = await server.add('Poster', { list_id: await server.listId('House') })
  const plants = await server.add('Water the ferns', { start: SAT, rrule: 'FREQ=DAILY' })
  const hidden = { list: 'House', parent_id: poster, minutes: 90, tags: ['print'], priority: 5 }
  server.agent('calendar_change', {
    title: 'Many things',
    changes: [
      { do: 'add', item: { title: 'Choose the paper', ...hidden } },
      { do: 'add', item: { title: 'Holiday', kind: 'event', start: SAT, end: '2027-01-10' } },
      { do: 'add', item: { title: 'Far away', start: '2036-12-24T10:00' } },
      { do: 'done', owner: `item:${plants}`, key: SUN },
      { do: 'edit', owner: `item:${plants}`, key: SUN, set: { title: 'Water all plants' } },
    ],
  })
  await calendar.open()
  await calendar.panel.getByRole('button', { name: /waits? for you/ }).click()
  const lines = page.locator('.proposal > ul > li')
  const line = title => lines.filter({ has: page.locator('b', { hasText: title }) })
  await expect(line('Choose the paper')).toContainText('House · part of “Poster” · 1 h 30 min · #print · priority high')
  await expect(line('Holiday')).toContainText('New event')
  await expect(line('Holiday')).toContainText('Sat 26 Dec to Sat 9 Jan')
  await expect(line('Far away')).toContainText('2036')
  await expect(line('Water the ferns').filter({ hasText: 'Done' })).toContainText('Sun 27 Dec')
  await expect(line('Water the ferns').filter({ hasText: 'Water all plants' })).toContainText(
    'on all days of the repeat',
  )
})

const SUBTASKS = ['Pack the books', 'Cancel the lease', 'Call the van', 'Give the keys back']

test('"Done" names the subtasks that it closes, before the yes and after it', async ({ calendar, server }) => {
  const id = await server.add('Move out')
  for (const title of SUBTASKS) await server.add(title, { parent_id: id })
  const move = { do: 'place', owner: (await server.blocks('Call the printer'))[0].owner, start: `${SAT}T15:00` }
  server.agent('calendar_change', { title: 'Two things', changes: [{ do: 'done', owner: `item:${id}` }, move] })
  await calendar.open()
  await calendar.panel.getByRole('button', { name: /waits? for you/ }).click()
  await expect(calendar.proposal.locator('header')).toContainText('2 changes.')
  const line = calendar.proposal.getByRole('listitem').filter({ hasText: 'Move out' })
  await expect(line).toContainText('Subtasks that are done too')
  for (const title of SUBTASKS) await expect(line).toContainText(title)

  await calendar.button('Yes: Move out').click()
  const names = 'Pack the books, Cancel the lease, Call the van and 1 more'
  await calendar.expectMessage(`Yes: Move out. 4 subtasks are done too: ${names}`)
  const { children } = await server.item(id)
  expect(children.map(child => child.state)).toEqual(['done', 'done', 'done', 'done'])
})

test.describe('the answer comes late', () => {
  /** An agent proposes another hour for the paint samples, and the page shows it. */
  async function open(calendar, server) {
    const [{ owner }] = await server.blocks('Order paint samples')
    server.agent('calendar_change', {
      title: 'A better hour',
      changes: [{ do: 'place', owner, start: `${SAT}T15:00`, end: `${SAT}T15:30` }],
    })
    await calendar.open()
    await calendar.panel.getByRole('button', { name: /waits? for you/ }).click()
    await expect(ghost(calendar, 'Order paint samples')).toBeVisible()
    return owner.slice('item:'.length)
  }

  test('the task moved since: "Accept all" says so, and the task stays where it is', async ({ calendar, server }) => {
    const id = await open(calendar, server)
    await server.change(id, { start: `${SUN}T09:00`, end: `${SUN}T09:30` })
    await calendar.button('Accept all').click()
    await calendar.expectMessage('Not possible: Order paint samples: it was changed since')
    expect(await server.times('Order paint samples')).toEqual([`${SUN} 09:00 to 09:30`])
    await expect(calendar.block('Order paint samples')).toHaveAccessibleName(/09:00 to 09:30/)
    await expect(ghosts(calendar)).toHaveCount(0)
  })

  test('no change happened: the page does not say that there is one', async ({ calendar, server }) => {
    const id = await open(calendar, server)
    await server.change(id, { start: `${SUN}T09:00`, end: `${SUN}T09:30` })
    await calendar.button('Accept all').click()
    await calendar.expectMessage('Not possible')
    await expect(calendar.messages).not.toContainText('1 change is on the calendar')
  })

  test('the task is gone: "Yes" says so, and brings nothing back', async ({ calendar, server }) => {
    const id = await open(calendar, server)
    await server.api('POST', `/item/${id}/remove`, {})
    await calendar.button('Yes: Order paint samples').click()
    await calendar.expectMessage('Not possible: Order paint samples: this task or habit is not there')
    expect(await server.blocks('Order paint samples')).toEqual([])
    await expect(ghosts(calendar)).toHaveCount(0)
  })

  test('the task is done: "Yes" does not open it again', async ({ calendar, server }) => {
    const id = await open(calendar, server)
    await server.api('POST', `/item/${id}/state`, { state: 'done' })
    await calendar.button('Accept all').click()
    await calendar.expectMessage('Not possible')
    expect((await server.item(id)).state).toBe('done')
  })

  test('answered in another window: this window says that it is closed', async ({ calendar, problems, server }) => {
    problems.expectRefusal()
    await open(calendar, server)
    const [{ id }] = (await server.api('GET', '/proposals')).proposals
    await server.api('POST', `/proposals/${id}`, { yes: 'all', no: [], moved: {} })
    await calendar.button('Accept all').click()
    await calendar.expectMessage('this proposal is closed')
    expect(await server.times('Order paint samples')).toEqual([`${SAT} 15:00 to 15:30`])
  })

  test('the hour of the proposal is over: the page warns before you say yes', async ({ calendar, page, server }) => {
    await open(calendar, server)
    await server.restart({ now: `${SUN}T10:00` })
    await page.reload()
    await calendar.panel.getByRole('button', { name: /waits? for you/ }).click()
    await expect(calendar.proposal).toContainText('Order paint samples')
    await expect(calendar.proposal.locator('.bad')).toBeVisible()
  })
})

test('a proposal begins at its title, also when the panel was at its end', { tag: '@phone' }, async ({ calendar }) => {
  await calendar.open()
  await calendar.button('Things without a time (S)').click()
  await calendar.panel.evaluate(panel => panel.scrollTo(0, panel.scrollHeight))
  await calendar.button(/^Plan:/).click()
  await calendar.button('Show a proposal').click()
  await expect(calendar.proposal.getByRole('heading', { name: 'Plan' })).toBeInViewport()
})
