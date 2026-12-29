import { expect, test } from './fixtures.js'

/** The page has the days beside the ones that you see already. */
const goPastTheLoadedDays = async calendar => {
  for (let week = 0; week < 6; week++) await calendar.button('Forward', { exact: true }).click()
}

test('the form comes back with all that was written, and the page says why', async ({
  calendar,
  context,
  page,
  problems,
  server,
}) => {
  problems.expectNoConnection()
  await calendar.open()
  await calendar.write('Order the frames again tomorrow 16:00')
  await calendar.moreFields()
  await calendar.note.fill('Oak, four pieces')
  await context.setOffline(true)
  await calendar.add()
  await calendar.expectMessage('No connection to the calendar')
  await expect(page.locator('.bar .pill')).toBeVisible()
  await expect(calendar.title).toHaveValue('Order the frames again tomorrow 16:00')
  await expect(calendar.note).toHaveValue('Oak, four pieces')

  await context.setOffline(false)
  await calendar.add()
  await expect(calendar.block('Order the frames again')).toBeVisible()
  await expect(page.locator('.bar .pill')).toHaveCount(0)
  expect(await server.times('Order the frames again')).toEqual(['2026-12-25 16:00 to 16:30'])
  const [{ owner }] = await server.blocks('Order the frames again')
  expect((await server.item(owner.slice(5))).note).toBe('Oak, four pieces')
})

test('a quick "Add" without a connection keeps the words', async ({ calendar, context, problems, server }) => {
  problems.expectNoConnection()
  await calendar.open()
  await calendar.newForm()
  await context.setOffline(true)
  await calendar.writeAndPressAtOnce('Wax the floor tomorrow 17:00')
  await calendar.expectMessage('No connection to the calendar')
  await expect(calendar.title).toHaveValue('Wax the floor tomorrow 17:00')

  await context.setOffline(false)
  await calendar.add()
  await expect(calendar.block('Wax the floor')).toBeVisible()
  expect(await server.times('Wax the floor')).toEqual(['2026-12-25 17:00 to 17:30'])
})

test('a subtask that does not arrive stays in its field', async ({ calendar, context, problems }) => {
  problems.expectNoConnection()
  await calendar.open()
  await calendar.edit('Order paint samples')
  await calendar.moreFields()
  const field = calendar.window.getByRole('textbox', { name: 'New subtask' })
  await field.fill('Ask for the price')
  await context.setOffline(true)
  await field.press('Enter')
  await calendar.expectMessage('No connection to the calendar')
  await expect(field).toHaveValue('Ask for the price')

  await context.setOffline(false)
  await field.press('Enter')
  await expect(calendar.window.getByRole('button', { name: 'Ask for the price' })).toBeVisible()
  await expect(field).toHaveValue('')
})

test('the form of a new habit comes back too', async ({ calendar, context, problems, server }) => {
  problems.expectNoConnection()
  await calendar.open()
  await calendar.tab('Habits')
  await calendar.button('New habit').click()
  const name = calendar.window.getByRole('textbox', { name: 'Name' })
  await name.fill('Stretch')
  await calendar.window.getByRole('radio', { name: 'Any time' }).click()
  await context.setOffline(true)
  await calendar.button('Add the habit').click()
  await calendar.expectMessage('No connection to the calendar')
  await expect(name).toHaveValue('Stretch')

  await context.setOffline(false)
  await calendar.button('Add the habit').click()
  await calendar.expectClosed()
  expect((await server.state()).habits.map(habit => habit.name)).toContain('Stretch')
})

test('the agenda says when it cannot read more days', async ({ calendar, context, page, problems }) => {
  problems.expectNoConnection()
  await calendar.open()
  await calendar.view('Agenda')
  await expect(page.locator('.agenda .entry').first()).toBeVisible()
  await context.setOffline(true)
  await calendar.button('Four more weeks').click()
  await calendar.expectMessage('No connection to the calendar')
})

test('a week that did not load says so, and comes when the line is back', async ({
  calendar,
  context,
  page,
  problems,
  server,
}) => {
  problems.expectNoConnection()
  await server.add('Clean the kitchen', { start: '2027-02-02T18:00' })
  await calendar.open()
  await context.setOffline(true)
  await goPastTheLoadedDays(calendar)
  await expect(page.getByRole('status')).toHaveText('No connection')
  await calendar.tab('Tasks')
  await calendar.expectMessage('No connection to the calendar')
  await expect(calendar.messages.locator('p')).toHaveCount(1)

  await context.setOffline(false)
  await page.evaluate(() => dispatchEvent(new Event('online'))) // Playwright does not send it.
  await expect(page.locator('main.tasks').getByText('Design the poster')).toBeVisible()
  await expect(page.getByRole('status')).toHaveCount(0)
  await calendar.tab('Calendar')
  await expect(calendar.block('Clean the kitchen')).toBeVisible()
})

test('the note of a focus stays when the focus could not stop', async ({
  calendar,
  context,
  page,
  problems,
  server,
}) => {
  problems.expectNoConnection()
  await server.api('POST', '/focus', { kind: 'stopwatch' })
  await calendar.open()
  await calendar.tab('Focus')
  const note = page.getByRole('textbox', { name: /^Note/ })
  await note.fill('Read the contract')
  await context.setOffline(true)
  await calendar.button('Stop and keep').click()
  await calendar.expectMessage('No connection to the calendar')
  await expect(note).toHaveValue('Read the contract')
})

test.describe('the server has a fault of its own, and the line is good', () => {
  const FAULT = 'The calendar has an error. The log of its server says more.'
  const isWrite = request => request.method() === 'POST'
  const breakServer = (page, address, isBroken = () => true) =>
    page.route(address, (route, request) =>
      isBroken(request) ? route.fulfill({ status: 500, json: { error: FAULT } }) : route.continue(),
    )

  test('nothing says that the connection is lost, and the days come when the fault is gone', async ({
    calendar,
    page,
    problems,
  }) => {
    problems.expectRefusal(500)
    await page.clock.install()
    await calendar.open()
    await breakServer(page, '**/api/range*')
    await goPastTheLoadedDays(calendar)
    await calendar.expectMessage(FAULT)
    await expect(page.getByRole('status')).toHaveText('Error of the calendar')
    await expect(page.getByRole('status')).toHaveAttribute('title', FAULT)
    await page.unroute('**/api/range*')
    await page.clock.runFor('01:00')
    await expect(page.getByRole('status')).toHaveCount(0)
  })

  test('the panel does not say "Nothing waits here" when it could not ask', async ({ calendar, page, problems }) => {
    problems.expectRefusal(500)
    await breakServer(page, '**/api/tasks')
    await calendar.open()
    await calendar.expectMessage(FAULT)
    await expect(calendar.panel).toContainText('Tasks without a day')
    await expect(calendar.panel).not.toContainText('Nothing waits here')
  })

  test('a task that is not saved comes back in its form, and "Add" saves it later', async ({
    calendar,
    page,
    problems,
    server,
  }) => {
    problems.expectRefusal(500)
    await calendar.open()
    await breakServer(page, '**/api/item', isWrite)
    await calendar.write('Order the frames again tomorrow 16:00')
    await calendar.add()
    await calendar.expectMessage(FAULT)
    await expect(calendar.messages).not.toContainText('Added')
    await expect(calendar.title).toHaveValue('Order the frames again tomorrow 16:00')
    await expect(page.locator('.bar .pill')).toHaveCount(0)
    await page.unroute('**/api/item')
    await calendar.add()
    await calendar.expectMessage('Added: Order the frames again')
    expect(await server.times('Order the frames again')).toEqual(['2026-12-25 16:00 to 16:30'])
  })
})
