import { Calendar } from './calendar.js'
import { expect, FRI, SAT, test, TODAY } from './fixtures.js'

/** The same calendar in a second window, as on a laptop and on another screen. */
async function secondWindow(context) {
  const page = await context.newPage()
  const calendar = new Calendar(page, { phone: false })
  await calendar.open()
  return { page, calendar }
}

test('a change in one window is in the other one when you come back to it', async ({ calendar, context, page }) => {
  await calendar.open()
  const second = await secondWindow(context)
  await second.calendar.pullTo(second.calendar.block('Dentist'), TODAY, '17:00')
  await second.calendar.expectMessage('17:00')
  await calendar.comeBack()
  await expect(calendar.block('Dentist')).toHaveAccessibleName(/17:00 to 17:45/)
})

test('a change of somebody else comes to a page that stays open, in less than a minute', async ({
  calendar,
  page,
  server,
}) => {
  await page.clock.install()
  await calendar.open()
  await server.add('Parcel at the neighbours', { start: `${FRI}T17:00`, minutes: 30 })
  await expect(calendar.block('Parcel at the neighbours')).toHaveCount(0)
  await page.clock.runFor('01:00')
  await expect(calendar.block('Parcel at the neighbours', { day: FRI })).toBeVisible()
})

test('two windows change different fields of the same task: both changes are kept', async ({
  calendar,
  context,
  server,
}) => {
  await calendar.open()
  const second = await secondWindow(context)
  await calendar.edit('Dentist')
  await calendar.moreFields()
  await second.calendar.edit('Dentist')
  await second.calendar.title.fill('Dentist, second floor')
  await second.calendar.save()
  await second.calendar.expectMessage('Saved')

  await calendar.note.fill('Take the X-ray pictures')
  await calendar.save()
  await calendar.expectMessage('Saved')
  await expect(calendar.block('Dentist, second floor')).toBeVisible()
  const [{ owner }] = await server.blocks('Dentist, second floor')
  expect((await server.item(owner.slice(5))).note).toBe('Take the X-ray pictures')
})

test('two windows change the same field: the last one counts, and the list of changes has both', async ({
  calendar,
  context,
  server,
}) => {
  await calendar.open()
  const second = await secondWindow(context)
  await calendar.edit('Dentist')
  await second.calendar.edit('Dentist')
  await second.calendar.title.fill('Dentist A')
  await second.calendar.save()
  await second.calendar.expectMessage('Saved')
  await calendar.title.fill('Dentist B')
  await calendar.save()
  await calendar.expectMessage('Saved')
  expect(await server.blocks('Dentist B')).toHaveLength(1)
  const { changes } = await server.api('GET', '/changes')
  expect(changes.slice(0, 2).map(change => change.title)).toEqual(['Change: Dentist B', 'Change: Dentist A'])
})

test('steps that another device changed while the form was open stay as they are', async ({ calendar, server }) => {
  const checklist = ['Sand it', 'First coat', 'Old tape'].map(text => ({ text }))
  const id = await server.add('Paint the door', { start: `${SAT}T10:00`, checklist })
  await calendar.open()
  await calendar.edit('Paint the door')
  const steps = calendar.window.getByRole('textbox', { name: 'Step', exact: true })
  await steps.first().fill('Sand both sides')
  await calendar.button('Add a step').click()
  await steps.last().fill('Hang it up')

  const [sand, coat] = (await server.item(id)).checklist
  const ofOther = [{ ...sand, done: true }, { ...coat, done: true }, { text: 'Clean the brush' }]
  await server.change(id, { checklist: ofOther })
  await calendar.save()
  await calendar.expectMessage('Saved')
  const stored = (await server.item(id)).checklist.map(({ text, done }) => [text, done])
  expect(stored).toEqual([
    ['Sand both sides', true],
    ['First coat', true],
    ['Hang it up', false],
    ['Clean the brush', false],
  ])
})

test('one window removes a task while its form is open in the other one: to save says it is gone', async ({
  calendar,
  context,
  problems,
  server,
}) => {
  problems.expect(/status of (400|404)/)
  await calendar.open()
  await calendar.edit('Dentist')
  await calendar.title.fill('Dentist, second floor')
  const second = await secondWindow(context)
  await second.calendar.edit('Dentist')
  await second.calendar.button(/^More for this/).click()
  await second.page.getByRole('menuitem', { name: 'Remove' }).click()
  await second.calendar.expectMessage('In the bin: Dentist')

  await calendar.save()
  await expect(calendar.messages.locator('.bad')).toBeVisible()
  await expect(calendar.title, 'the words are still there').toHaveValue('Dentist, second floor')
  await expect(calendar.block('Dentist')).toHaveCount(0)
  expect(await server.blocks('Dentist, second floor')).toEqual([])
})

test('one window removes a task and the other one ticks it: a clear message, and the task is gone', async ({
  calendar,
  problems,
  server,
}) => {
  problems.expect(/status of (400|404)/)
  await calendar.open()
  await server.api('POST', `/item/${(await server.blocks('Review the contract'))[0].owner.slice(5)}/remove`)
  await calendar.button('Done: Review the contract').click()
  await expect(calendar.messages.locator('.bad')).toBeVisible()
  await expect(calendar.block('Review the contract')).toHaveCount(0)
})

test('undo in one window does not take back what the other one did', async ({ calendar, context, page, server }) => {
  await calendar.open()
  await calendar.pullTo(calendar.block('Dentist'), TODAY, '17:00')
  await calendar.expectMessage('17:00')
  const second = await secondWindow(context)
  await second.calendar.pullTo(second.calendar.block('Order paint samples'), SAT, '14:00')
  await second.calendar.expectMessage('14:00')
  await page.bringToFront()
  await page.keyboard.press('Control+z')
  await calendar.expectMessage('Undone')
  expect(await server.times('Dentist')).toEqual([`${TODAY} 15:30 to 16:15`])
  expect(await server.times('Order paint samples')).toEqual([`${SAT} 14:00 to 14:30`])
})

test.describe('the server', () => {
  test('stops while you save, and comes back: the form is open again, and one task is saved', async ({
    calendar,
    page,
    problems,
    server,
  }) => {
    problems.expectNoConnection()
    await calendar.open()
    await calendar.write('Order the frames friday 16:00')
    await server.kill()
    await calendar.add()
    await calendar.expectMessage('No connection to the calendar')
    await expect(calendar.title).toHaveValue('Order the frames friday 16:00')

    await server.restart()
    await calendar.add()
    await calendar.expectMessage('Added: Order the frames')
    await expect(page.locator('.bar .pill')).toHaveCount(0)
    expect(await server.times('Order the frames')).toEqual([`${FRI} 16:00 to 16:30`])
  })

  test('saves, but its answer is lost: to save again makes no second task', async ({
    calendar,
    page,
    problems,
    server,
  }) => {
    problems.expect(/ERR_CONNECTION_RESET/)
    await calendar.open()
    await calendar.write('Order the frames friday 16:00')
    await page.route(
      url => url.pathname === '/api/item',
      async route => {
        await route.fetch()
        await route.abort('connectionreset')
      },
      { times: 1 },
    )
    await calendar.add()
    await expect(calendar.title).toHaveValue('Order the frames friday 16:00')
    await calendar.add()
    await calendar.expectMessage('Added: Order the frames')
    expect(await server.blocks('Order the frames')).toHaveLength(1)
  })

  test('is slow: the last list that you open is the one that you see', async ({ calendar, page, server }) => {
    const house = await server.listId('House')
    await page.route('**/api/tasks', async route => {
      const isForHouse = route.request().postData().includes(house)
      await new Promise(resolve => setTimeout(resolve, isForHouse ? 400 : 0))
      await route.continue()
    })
    await calendar.open()
    await calendar.tab('Tasks')
    const answerForHouse = page.waitForResponse(
      response => response.url().endsWith('/api/tasks') && response.request().postData().includes(house),
    )
    const lists = page.getByRole('navigation', { name: 'Lists' })
    await lists.getByRole('button', { name: /^House/ }).click()
    await lists.getByRole('button', { name: /^Novel/ }).click()
    await expect(calendar.button('Done: Revise chapter three')).toBeVisible()
    await answerForHouse
    await page.waitForTimeout(100)
    await expect(calendar.button('Done: Revise chapter three')).toBeVisible()
  })

  test('is slow: the page shows the pull at once, and the block does not jump back', async ({
    calendar,
    page,
    server,
  }) => {
    await calendar.open()
    let answer
    const wait = new Promise(resolve => (answer = resolve))
    await page.route(
      url => url.pathname.startsWith('/api/item/'),
      async route => {
        await wait
        await route.continue()
      },
      { times: 1 },
    )
    const dentist = calendar.block('Dentist')
    await calendar.pullTo(dentist, SAT, '14:00')
    await expect(calendar.block('Dentist', { day: SAT })).toBeVisible()
    answer()
    await calendar.expectMessage('Sat 26 Dec, 14:00')
    await expect(calendar.block('Dentist', { day: SAT })).toBeVisible()
    expect(await server.times('Dentist')).toEqual([`${SAT} 14:00 to 14:45`])
  })
})
