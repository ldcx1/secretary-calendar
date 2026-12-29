import { expect, test, TODAY } from './fixtures.js'

async function openTheCopy(calendar) {
  await calendar.open()
  await calendar.menu('Settings')
  await calendar.button('Google copy').click()
}

test('off, then on. A list stays out, and a change from there has a name and an undo', async ({
  calendar,
  page,
  server,
}) => {
  await openTheCopy(calendar)
  const window = calendar.window
  await expect(window).toContainText('go to Google')
  await expect(window, 'off shows only the switch').not.toContainText('What goes to Google')
  await calendar.turn('A copy in a Google calendar')
  await expect(window).toContainText('It needs a sign-in in the terminal')
  expect((await server.state()).settings.google).toMatchObject({ on: true, places: false })
  await page.getByLabel('Travel in Google').selectOption('busy')
  await expect.poll(async () => (await server.state()).lists.find(list => list.name === 'Travel').google).toBe('busy')

  server.google('round', 'move:Dentist:2026-12-24T16:07:00Z:2026-12-24T17:00:00Z', 'round')
  expect(await server.times('Dentist')).toEqual([`${TODAY} 18:07 to 19:00`])
  await openTheCopy(calendar)
  await expect(window).toContainText('The last good round was a moment ago')
  await calendar.button('Changes').click()
  const changes = window.getByRole('listitem')
  await expect(changes.first()).toContainText('Google,')
  await changes.first().getByRole('button', { name: 'Undo' }).click()
  await expect(changes.filter({ hasText: 'Google,' })).toContainText('undone')
  expect(await server.times('Dentist')).toEqual([`${TODAY} 15:30 to 16:15`])
})

test('the list for new events says when it does not send all, and can be removed', async ({
  calendar,
  page,
  server,
}) => {
  const travel = (await server.state()).lists.find(list => list.name === 'Travel').id
  await server.api('PUT', '/settings', { google: { on: true, list: travel } })
  await openTheCopy(calendar)
  const target = page.getByLabel('New events go to')
  const hint = page.locator('.field', { hasText: 'New events go to' }).locator('small')
  await expect(hint).toHaveCount(0)
  await page.getByLabel('Travel in Google').selectOption('none')
  await expect(hint).toContainText('leaves your phone')
  await page.getByLabel('Travel in Google').selectOption('busy')
  await expect(hint).toContainText('only its time')

  await server.api('POST', '/simple/list/remove', { id: travel })
  await openTheCopy(calendar)
  await expect(target).toHaveValue('inbox')
  await expect(hint).toHaveCount(0)
  await calendar.turn('A copy in a Google calendar', false)
  await expect.poll(async () => (await server.state()).settings.google).toMatchObject({ on: false, list: 'inbox' })
})

test('a mass delete there removes nothing here, and waits for an answer', async ({ calendar, page, server }) => {
  await server.api('PUT', '/settings', { google: { on: true } })
  const before = await server.blocks()
  server.google('round', 'lose:15', 'round')
  expect(await server.blocks()).toEqual(before)

  await calendar.open()
  await calendar.button(/^The copy in Google/).click()
  await expect(calendar.window).toContainText('15 of')
  await calendar.button('A mistake: send them again').click()
  await calendar.expectMessage('next round')
  await expect(page.locator('.ask-box')).toHaveCount(0)
  expect((await server.api('GET', '/google')).paused).toBeNull()
  expect(await server.blocks()).toEqual(before)
})
