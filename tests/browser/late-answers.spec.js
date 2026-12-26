import { expect, FRI, SAT, test, TODAY } from './fixtures.js'

// A slow line and a quick hand: the answer comes when the person does something else already.

const LINE_BREAKS = /ERR_(CONNECTION_RESET|CONNECTION_REFUSED|EMPTY_RESPONSE|CONTENT_LENGTH_MISMATCH)/

/** The first answer for this address waits until you call `letGo`. After `ready`, nothing changes it any more. */
async function holdAnswer(page, address, method = 'GET') {
  const { promise: wait, resolve: letGo } = Promise.withResolvers()
  const { promise: ready, resolve: isReady } = Promise.withResolvers()
  let isHeld = false
  await page.route(address, async route => {
    if (isHeld || route.request().method() !== method) {
      await route.fallback()
      return
    }
    isHeld = true
    const response = await route.fetch()
    isReady()
    await wait
    await route.fulfill({ response })
  })
  return { ready, letGo }
}

test('a proposal that comes in the middle of a load is on the page', async ({ calendar, page, server }) => {
  const isTooEarly = page.waitForResponse('**/api/proposals', { timeout: 500 }).catch(() => null)
  await page.route(
    '**/api/start',
    async route => {
      await isTooEarly
      server.agent('calendar_change', { changes: [{ do: 'add', item: { title: 'Buy paint', start: `${SAT}T15:00` } }] })
      await route.fallback()
    },
    { times: 1 },
  )
  await calendar.open()
  await expect(calendar.panel.getByRole('button', { name: /waits? for you/ })).toBeVisible()
})

test('"Done" saves the note first: a form that you open before the answer stays open', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.moreFields()
  await calendar.note.fill('The last page is new')
  const held = await holdAnswer(page, '**/api/item/*', 'PATCH')
  await calendar.window.getByRole('button', { name: 'Done', exact: true }).click()
  await calendar.expectClosed()
  await calendar.write('Buy stamps')
  held.letGo()
  await calendar.expectMessage('Done: Review the contract')
  await expect(calendar.title).toHaveValue('Buy stamps')
  const [{ owner, state }] = await server.blocks('Review the contract')
  expect(state).toBe('done')
  expect((await server.item(owner.slice(5))).note).toBe('The last page is new')
})

test('a plan that comes late does not close another form', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.button(/^Plan:/).click()
  const held = await holdAnswer(page, '**/api/plan', 'POST')
  await calendar.button('Show a proposal').click()
  await page.keyboard.press('Escape')
  await calendar.expectClosed()
  await calendar.write('Buy stamps')
  held.letGo()
  await expect(calendar.proposal).toBeVisible()
  await expect(calendar.title).toHaveValue('Buy stamps')
})

test('an old answer does not replace a newer one: the words of a new task', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.newForm()
  const held = await holdAnswer(page, '**/api/quick?*')
  await calendar.title.fill('Call tomorrow')
  await held.ready
  const second = page.waitForResponse('**/api/quick?*')
  await calendar.title.fill('Call saturday')
  await (await second).finished()
  const pieces = calendar.window.locator('.pieces')
  await expect(pieces).toHaveText('saturday')
  const late = page.waitForResponse('**/api/quick?*')
  held.letGo()
  await (await late).finished()
  await calendar.nextDrawing()
  await expect(pieces).toHaveText('saturday')
})

test('an old answer does not replace a newer one: the blocks', async ({ calendar, page, server }) => {
  await calendar.open()
  const held = await holdAnswer(page, '**/api/range?*')
  await server.add('First parcel', { start: `${FRI}T17:00`, minutes: 30 })
  await calendar.comeBack()
  await held.ready
  await server.add('Second parcel', { start: `${SAT}T17:00`, minutes: 30 })
  await calendar.comeBack()
  await expect(calendar.block('Second parcel')).toBeVisible()
  const late = page.waitForResponse('**/api/range?*')
  held.letGo()
  await (await late).finished()
  await calendar.nextDrawing()
  await expect(calendar.block('Second parcel')).toBeVisible()
})

test('take a word back and press "Add" at once: the word does not count', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.write('Read about tomorrow 18:00')
  await calendar.window.locator('.pieces button', { hasText: 'tomorrow' }).evaluate(async word => {
    word.click()
    await new Promise(requestAnimationFrame)
    document.querySelector('.wd footer .main').click()
  })
  await calendar.expectMessage('Added')
  expect(await server.times('Read about tomorrow')).toEqual([`${TODAY} 18:00 to 18:30`])
})

test('a subtask that is refused does not replace the next one that you write', async ({ calendar, page, problems }) => {
  problems.expectRefusal()
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.moreFields()
  const { promise: wait, resolve: refuse } = Promise.withResolvers()
  await page.route('**/api/item', async route => {
    await wait
    await route.fulfill({ status: 400, json: { error: 'too many tasks' } })
  })
  const field = calendar.window.getByRole('textbox', { name: 'New subtask' })
  await field.fill('Ask the lawyer')
  await field.press('Enter')
  await field.fill('Read the last page')
  refuse()
  await calendar.expectMessage('Not saved: Ask the lawyer. too many tasks')
  await expect(field).toHaveValue('Read the last page')
})

test('a round ends without a connection: it ends with its note when the connection is back', async ({
  calendar,
  page,
  problems,
  server,
}) => {
  problems.expect(LINE_BREAKS)
  await page.clock.install()
  await calendar.open()
  await calendar.tab('Focus')
  await calendar.button('Start').click()
  const note = page.getByRole('textbox', { name: 'Note (if you want)' })
  await note.fill('The first page')
  await calendar.tab('Calendar')
  await calendar.tab('Focus')
  await expect(note, 'another part of the page and back').toHaveValue('The first page')

  await page.route('**/api/focus/stop', route => route.abort('connectionreset'), { times: 1 })
  await server.restart({ now: `${TODAY}T10:46` })
  await page.clock.fastForward('25:01')
  await calendar.expectMessage('No connection to the calendar')
  await calendar.comeBack()
  await calendar.expectMessage('25 minutes are done')
  const { focus } = await server.api('GET', `/range?from=${TODAY}&to=${FRI}`)
  expect(focus.map(({ start, end, note: words }) => [start.slice(11), end.slice(11), words])).toEqual([
    ['10:20', '10:45', 'The first page'],
  ])
})

test('the connection is back while the page still loads: the round ends at once', async ({
  calendar,
  page,
  problems,
  server,
}) => {
  problems.expect(LINE_BREAKS)
  await page.clock.install()
  await calendar.open()
  await calendar.tab('Focus')
  await calendar.button('Start').click()
  await expect(page.getByRole('textbox', { name: 'Note (if you want)' })).toBeVisible()
  await server.restart({ now: `${TODAY}T10:46` })

  let slow = null
  await page.route(
    '**/api/focus/stop',
    async route => {
      slow = await holdAnswer(page, '**/api/start')
      await route.abort('connectionreset')
    },
    { times: 1 },
  )
  await page.clock.fastForward('25:01')
  await calendar.expectMessage('No connection to the calendar')
  await slow.ready
  const other = page.waitForResponse('**/api/range?*')
  await calendar.comeBack()
  await (await other).finished()
  await calendar.nextDrawing()
  slow.letGo()
  await calendar.expectMessage('25 minutes are done')
})

test('two quick switches in the settings: both count', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.settings('Calendar')
  const held = await holdAnswer(page, '**/api/settings', 'PUT')
  await calendar.window.getByRole('switch', { name: 'Habits', exact: true }).locator('..').click()
  await calendar.window.getByRole('switch', { name: 'Done tasks and habits' }).locator('..').click()
  await expect.poll(async () => (await server.state()).settings.show).toMatchObject({ habits: false, done: false })
  held.letGo()
})

test('an address that is not known yet is not made a second time', async ({ calendar, page, server }) => {
  const { secret } = await server.api('PUT', '/feed', { on: true })
  await calendar.open()
  const held = await holdAnswer(page, '**/api/feed')
  await calendar.settings('Feed and layers')
  await expect(calendar.window.getByRole('switch', { name: 'Send the age with a birthday' })).toBeVisible()
  await expect(calendar.button('Make a secret address')).toHaveCount(0)
  held.letGo()
  await expect(calendar.window.locator('code')).toContainText(secret)
})

test.describe('beside a program that is not there at first', () => {
  test.use({ host: 'examples.small_host' })

  test('the page asks again what it can do', async ({ calendar, page, problems }) => {
    problems.expect(LINE_BREAKS)
    await page.route('**/api/host/can', route => route.abort('connectionreset'), { times: 1 })
    await calendar.open()
    await calendar.comeBack()
    await calendar.edit('Review the contract')
    await expect(calendar.button('Assign')).toBeVisible()
  })

  test('a question that is not sent comes back only into an empty field', async ({ calendar, page, problems }) => {
    problems.expectRefusal(500)
    await calendar.open()
    await calendar.view('Week')
    await calendar.edit('Review the contract')
    await calendar.button('Discuss').click()
    const field = page.getByRole('textbox', { name: 'Your question' })
    const { promise: wait, resolve: refuse } = Promise.withResolvers()
    await page.route('**/api/host/talk', async route => {
      await wait
      await route.fulfill({ status: 500, json: { error: 'the model is away' } })
    })
    await field.fill('What do I have today?')
    await calendar.button('Send', { exact: true }).click()
    await expect(field).toHaveValue('')
    await field.fill('And tomorrow?')
    refuse()
    await expect(page.getByRole('region', { name: 'Talk with the secretary' })).toContainText('was not sent')
    await expect(field).toHaveValue('And tomorrow?')
  })
})
