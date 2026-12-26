import { expect, test, TODAY } from './fixtures.js'

// An impatient hand: a double click where one click is enough.

test('a double click on "Add" makes one task, and does nothing to what lies behind the button', async ({
  calendar,
  server,
}) => {
  await calendar.open()
  await calendar.write('Buy stamps today 18:00')
  await calendar.window.getByRole('button', { name: 'Add', exact: true }).dblclick()
  await calendar.expectMessage('Added: Buy stamps')
  expect(await server.times('Buy stamps')).toEqual([`${TODAY} 18:00 to 18:30`])
  await calendar.expectClosed()
})

test('Enter two times at once makes one task', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.write('Buy stamps today 18:00')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Added: Buy stamps')
  await calendar.settled()
  expect(await server.blocks('Buy stamps')).toHaveLength(1)
  await calendar.expectClosed()
})

test('a double click on "Save" changes one time, and one undo takes it back', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Dentist')
  await calendar.title.fill('Dentist, second floor')
  await calendar.window.getByRole('button', { name: 'Save', exact: true }).dblclick()
  await calendar.expectMessage('Saved: Dentist, second floor')
  await calendar.undo()
  await expect(calendar.block('Dentist')).toBeVisible()
  expect(await server.blocks('Dentist, second floor')).toEqual([])
})

test('a double click on the ring of a task leaves a state that the page and the server agree on', async ({
  calendar,
  server,
}) => {
  await calendar.open()
  await calendar.button('Done: Review the contract').dblclick()
  await calendar.expectMessage('Review the contract')
  await calendar.settled()
  const [{ state }] = await server.blocks('Review the contract')
  const next = state === 'done' ? 'Not done' : 'Done'
  await expect(calendar.button(`${next}: Review the contract`)).toBeVisible()
})
