import { createServer } from 'node:http'
import { expect, FRI, test, TODAY, WED } from './fixtures.js'

// The page stays open while time goes on. `page.clock` moves the clock of the browser, `restart` the one of the server.

/** The page asks the server about once a minute, and the line of now in the grid moves once a minute. */
async function letTimePass(page, server, now, time = '02:00') {
  await server.restart({ now })
  await page.clock.fastForward(time)
  await page.clock.runFor('01:00')
}

const listOfTasks = async (calendar, page, name) => {
  await calendar.tab('Tasks')
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name, exact: true }).click()
}

test('write a task, go away for an hour, and come back: the words are there, and the proposed hour is not over', async ({
  calendar,
  page,
  server,
}) => {
  await page.clock.install()
  await calendar.open()
  await calendar.write('Order the stage lights')
  await calendar.moreFields()
  await calendar.note.fill('Four of them')
  await letTimePass(page, server, `${TODAY}T11:20`, '01:00:00')
  await expect(calendar.grid.getByText(/^11:2\d$/)).toBeVisible()
  await expect(calendar.title).toHaveValue('Order the stage lights')
  await expect(calendar.note).toHaveValue('Four of them')

  await calendar.add()
  await expect(calendar.question).toHaveValue(/^1[1-9]:/)
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Added: Order the stage lights')
  const [{ start }] = await server.blocks('Order the stage lights')
  expect(start >= `${TODAY}T11:20`, start).toBe(true)
})

test.describe('at midnight', () => {
  test.use({ now: `${TODAY}T23:50` })

  test('the sign of today goes to the next day, and the old day has no line of now', async ({
    calendar,
    page,
    server,
  }) => {
    await page.clock.install()
    await calendar.open()
    await expect(calendar.dayHead(TODAY).locator('.today')).toBeVisible()
    await letTimePass(page, server, `${FRI}T00:10`, '20:00')
    await expect(calendar.dayHead(FRI).locator('.today')).toBeVisible()
    await expect(calendar.dayHead(TODAY).locator('.today')).toHaveCount(0)
  })

  test('a form that was open keeps the day that it shows', async ({ calendar, page, server }) => {
    await page.clock.install()
    await calendar.open()
    await calendar.write('Take out the rubbish')
    await expect(calendar.window).toContainText('Thu 24 Dec')
    await letTimePass(page, server, `${FRI}T00:10`, '20:00')
    await expect(calendar.window.getByLabel(/^Day/)).toHaveValue(TODAY)
    await calendar.add()
    await calendar.question.fill('8')
    await page.keyboard.press('Enter')
    await calendar.expectMessage('Added: Take out the rubbish')
    expect(await server.times('Take out the rubbish')).toEqual([`${TODAY} 08:00 to 08:30`])
  })

  test('the phone that was open all night shows the new day', { tag: '@phone' }, async ({ calendar, page, server }) => {
    await page.clock.install()
    await calendar.open()
    await letTimePass(page, server, `${FRI}T08:00`, '08:10:00')
    await expect(calendar.dayHead(FRI)).toBeVisible()
  })
})

test.describe('a reminder', () => {
  let receiver
  let calls

  test.beforeEach(async ({ server }) => {
    calls = []
    receiver = createServer((request, answer) => {
      request.on('data', body => calls.push(body.toString()))
      request.on('end', () => answer.end('{}'))
    })
    await new Promise(resolve => receiver.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${receiver.address().port}`
    await server.api('PUT', '/settings', { ntfy: { url, topic: 'calendar', private: true }, remind_title: true })
  })

  test.afterEach(() => receiver.close())

  test('comes at the new hour of a task that moved, one time, and not at the old hour', async ({
    calendar,
    server,
  }) => {
    await server.change((await server.blocks('Dentist'))[0].owner.slice(5), { remind: [10] })
    await calendar.open()
    await calendar.pullTo(calendar.block('Dentist'), TODAY, '14:00')
    await calendar.expectMessage('14:00')
    const about = () => calls.filter(body => body.includes('Dentist'))

    await server.restart({ now: `${TODAY}T13:51` })
    await server.remind()
    expect(about()).toHaveLength(1)
    await server.remind()
    await server.restart({ now: `${TODAY}T15:21` })
    await server.remind()
    expect(about(), 'one time only').toHaveLength(1)
  })

  test('does not come for a task that was done before', async ({ calendar, server }) => {
    await server.add('Call the bank', { start: `${TODAY}T14:00`, minutes: 30, remind: [10] })
    await server.add('Call the school', { start: `${TODAY}T17:00`, minutes: 30, remind: [190] })
    await calendar.open()
    await calendar.button('Done: Call the bank').click()
    await calendar.expectMessage('Done: Call the bank')
    await server.restart({ now: `${TODAY}T13:51` })
    await server.remind()
    expect(calls.map(body => JSON.parse(body).message)).toEqual(['17:00  Call the school'])
  })
})

test('a task without a day that is forgotten for weeks is still in the panel, and it can get a day', async ({
  calendar,
  page,
  server,
}) => {
  await server.add('Sell the old camera')
  await server.restart({ now: '2027-02-04T10:20' })
  await calendar.open()
  const camera = calendar.waitingInPanel('Sell the old camera')
  await camera.scrollIntoViewIfNeeded()
  await expect(camera).toBeVisible()
  await listOfTasks(calendar, page, 'Without a day')
  await expect(page.locator('.tasks .entry').filter({ hasText: 'Sell the old camera' })).toBeVisible()
  await calendar.tab('Calendar')
  await calendar.settled()
  await calendar.pullTo(camera, '2027-02-05', '11:00')
  await calendar.expectMessage('Sell the old camera: Fri 5 Feb')
  expect(await server.times('Sell the old camera', '2027-02-01', '2027-02-08')).toEqual(['2027-02-05 11:00 to 11:30'])
})

test('a quarter past midnight: the grid opens at the line of now, and not in the morning', async ({
  calendar,
  page,
  server,
}) => {
  await server.restart({ now: `${FRI}T00:15` })
  await calendar.open()
  await expect(calendar.grid.getByText('00:15')).toBeInViewport()
})

test('an overdue task stays under "Late", also after weeks, and undo of "Done" brings it back there', async ({
  calendar,
  page,
  server,
}) => {
  await server.restart({ now: '2027-01-14T10:20' })
  await page.goto('/')
  await calendar.tab('Tasks')
  const late = page.locator('.tasks-main ul').first()
  const offer = late.locator('.entry').filter({ hasText: 'Send the offer to the bakery' })
  await expect(page.getByRole('heading', { name: /^Late/ })).toBeVisible()
  await expect(offer).toContainText('Wed 23 Dec')

  await offer.getByRole('button', { name: /^Done/ }).click()
  await calendar.expectMessage('Done: Send the offer to the bakery')
  await expect(offer).toHaveCount(0)
  await calendar.undo()
  await expect(offer).toBeVisible()
  expect(await server.times('Send the offer to the bakery')).toEqual([`${WED} 15:00 to 15:45`])
})

test('a repeated task that nobody ticked does not fill the list "Late" with each of its days', async ({
  calendar,
  page,
  server,
}) => {
  await server.add('Feed the birds', { start: '2026-12-01T08:10', minutes: 5, rrule: 'FREQ=DAILY' })
  await calendar.open()
  await calendar.tab('Tasks')
  const birds = page.locator('.tasks .entry').filter({ hasText: 'Feed the birds' })
  await expect(birds.first()).toBeVisible()
  expect(await birds.count()).toBeLessThanOrEqual(2)
})
