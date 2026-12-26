import { expect, FRI, test, TODAY } from './fixtures.js'

const idOf = async (server, title) => (await server.blocks(title))[0].owner.slice(5)

test('"Done" in the form keeps what you wrote before', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.moreFields()
  await calendar.note.fill('Page 4 is wrong.')
  await calendar.window.getByRole('button', { name: 'Done', exact: true }).click()
  await calendar.expectMessage('Done: Review the contract')
  const row = await server.item(await idOf(server, 'Review the contract'))
  expect([row.note, row.state]).toEqual(['Page 4 is wrong.', 'done'])
})

test('one day of a repeat shows what this day has, and "Cancel" of the question keeps the text', async ({
  calendar,
  server,
}) => {
  const id = await idOf(server, 'Stand-up')
  await server.change(id, { note: 'Only on Friday' }, { key: FRI, scope: 'one' })
  await calendar.open()
  await calendar.edit('Stand-up', { day: FRI })
  await expect(calendar.note).toHaveValue('Only on Friday')
  await calendar.note.fill('Only on Friday, with Ana')
  await calendar.save()
  await calendar.button('Cancel').click()
  await expect(calendar.note).toHaveValue('Only on Friday, with Ana')

  await calendar.save()
  await calendar.button('Only this day').click()
  await calendar.expectMessage('Saved: Stand-up')
  expect((await server.api('GET', `/item/${id}?day=${FRI}`)).note).toBe('Only on Friday, with Ana')
  expect((await server.item(id)).note ?? '', 'the other days').not.toContain('Ana')
})

test('an event of three days keeps its length when its first day changes', async ({ calendar, server }) => {
  await server.add('Fair in the north', { kind: 'event', start: FRI, end: '2026-12-28', all_day: true })
  await calendar.open()
  await calendar.edit('Fair in the north')
  await calendar.window.getByLabel(/^Day/).fill(TODAY)
  await calendar.save()
  await calendar.expectMessage('Saved: Fair in the north')
  expect(await server.times('Fair in the north')).toEqual([`${TODAY} to 2026-12-26`])
})

test('a message from before does not cover the buttons of a form that opens', async ({ calendar, page }) => {
  await page.clock.install()
  await calendar.open()
  await calendar.edit('Dentist')
  await calendar.time.click()
  await calendar.time.fill('16:20')
  await calendar.save()
  const undo = calendar.messages.getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible()
  await page.clock.fastForward(1000)
  await calendar.button(/^Sort the photos of the summer/).click()
  await expect(calendar.window).toBeVisible()
  await expect(undo).toHaveCount(0)

  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(calendar.block('Dentist')).toContainText('15:30')
})

test('a pasted text that is too long for a title: the page says that a part of it is missing', async ({
  calendar,
  context,
  page,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await calendar.open()
  await calendar.newForm()
  const paste = async text => {
    await page.evaluate(words => navigator.clipboard.writeText(words), text)
    await calendar.title.press('ControlOrMeta+v')
  }
  await paste('Ask for the price')
  await expect(calendar.title).toHaveValue('Ask for the price')
  await expect(calendar.messages.locator('p')).toHaveCount(0)
  await paste(' of each lamp'.repeat(40))
  await calendar.expectMessage('the end of the text is not here')
})

test('a new title and "Done" in one step: the message has the new title', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.edit('Order paint samples')
  await calendar.title.fill('Order the red paint')
  await calendar.window.getByRole('button', { name: /^Done/ }).click()
  await calendar.expectMessage('Done: Order the red paint')
  expect((await server.tasks({ state: 'done', text: 'red paint' })).length).toBe(1)
})

test('tags with a comma, a space or a # are the same tags', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Order paint samples')
  await calendar.moreFields()
  await calendar.window.getByRole('textbox', { name: 'Tags' }).fill('shop, #paint  blue')
  await calendar.save()
  await calendar.expectClosed()
  const [{ owner }] = await server.blocks('Order paint samples')
  expect((await server.item(owner.slice(5))).tags).toEqual(['shop', 'paint', 'blue'])
})

test('Enter that takes a Japanese word does not save the task', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.write('Tea 18:00')
  await calendar.title.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
  await calendar.nextDrawing()
  await expect(calendar.title).toHaveValue('Tea 18:00')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Added: Tea')
})

test('a new repeat and "Done" in one step: the repeat is for all days, and this day is done', async ({
  calendar,
  server,
}) => {
  await server.add('Water the seeds', { start: `${TODAY}T19:15`, minutes: 30, rrule: 'FREQ=DAILY;COUNT=3' })
  await calendar.open()
  await calendar.scrollTo('15:00')
  await calendar.edit('Water the seeds', { day: TODAY })
  await calendar.window.getByRole('combobox', { name: 'Repeat' }).selectOption({ label: 'Every day' })
  await calendar.window.getByRole('button', { name: 'Done', exact: true }).click()
  await calendar.expectMessage('Done: Water the seeds')
  const days = await server.blocks('Water the seeds', TODAY, '2027-01-03')
  expect(days).toHaveLength(10)
  expect(days.map(({ state }) => state).slice(0, 2)).toEqual(['done', 'open'])
})

test('"Done" with an empty title: the form stays, and no word is lost', async ({ calendar }) => {
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.moreFields()
  await calendar.note.fill('The last page is new')
  await calendar.title.fill('')
  await calendar.window.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(calendar.title).toBeFocused()
  await expect(calendar.note).toHaveValue('The last page is new')
})
