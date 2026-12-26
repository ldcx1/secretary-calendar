import { expect, SAT, test, TODAY } from './fixtures.js'

// The page with a program around the calendar that is not Hermes: examples/small_host.py.
test.use({ host: 'examples.small_host' })

const everywhere = { tag: '@everywhere' }

const choose = (calendar, order) => calendar.window.getByRole('radio', { name: new RegExp(`^${order}`) })

test('its model makes a title clearer, and you say yes', everywhere, async ({ calendar, server }) => {
  const id = await server.add('buy paint', { start: `${TODAY}T15:00` })
  await calendar.open()
  await calendar.edit('buy paint')
  await calendar.button('Assign').click()
  await expect(calendar.window.getByRole('combobox', { name: 'Agent' })).toHaveValue('echo')
  await expect(calendar.window).toContainText('They go to the model that Small Host uses.')
  await calendar.window.locator('footer .main').click()
  await calendar.button('Look', { exact: true }).click()
  await expect(calendar.proposal).toContainText('The agent echo. Nothing moves before you say yes.')
  await calendar.button('Accept all').click()
  await expect.poll(async () => (await server.item(id)).title).toBe('Buy paint')
})

test('its board takes a task, and the calendar shows the run', async ({ calendar, server }) => {
  await server.add('Copy the photos', { start: `${TODAY}T15:00` })
  await calendar.open()
  await calendar.edit('Copy the photos')
  await calendar.button('Assign').click()
  await choose(calendar, 'Do it').click()
  await expect(calendar.window).toContainText('The board of Small Host cannot start a card at a time')
  await calendar.window.locator('footer .main').click()
  await expect(calendar.window).toContainText('Tasks that an agent does')
  await expect(calendar.window).toContainText('echo: ')
  await calendar.closeWindow()
  await expect(calendar.grid.locator('.rn .rb').filter({ hasText: 'Copy the photos' })).toHaveCount(1)
})

test('you talk with its agent, close the talk, and delete it', everywhere, async ({ calendar, page, server }) => {
  await server.add('Dentist again', { start: `${SAT}T10:00` })
  await calendar.open()
  await calendar.view('Week')
  await calendar.edit('Dentist again')
  await calendar.button('Discuss').click()
  const talk = page.getByRole('region', { name: 'Talk with the secretary' })
  await expect(talk).toContainText('What you write goes to the model that Small Host uses.')
  await talk.getByRole('textbox').fill('What do I have today?')
  await calendar.button('Send', { exact: true }).click()
  await expect(talk).toContainText(/You have \d+ open tasks today\./)

  await calendar.button('Close. The talk stays').click()
  await calendar.edit('Dentist again')
  await calendar.button('Discuss').click()
  await expect(talk, 'the program keeps the words').toContainText('What do I have today?')
  await calendar.button('More for this talk').click()
  await expect(page.getByRole('menuitem')).toHaveText(['Delete this talk'])
  await page.getByRole('menuitem').click()
  await expect(talk).toContainText('Delete this talk, here and in Small Host?')
  await talk.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(talk).toHaveCount(0)
})

test('a talk that the program has forgotten starts again', async ({ calendar, page, problems, server }) => {
  problems.expectRefusal(404)
  const about = `item:${await server.add('Dentist again', { start: `${TODAY}T15:00` })}`
  await server.api('PUT', '/talk', { about, agent: 'echo', session: 'forgotten' })
  await calendar.open()
  await calendar.edit('Dentist again')
  await calendar.button('Discuss').click()
  const talk = page.getByRole('region', { name: 'Talk with the secretary' })
  await expect(talk).toContainText('This talk was deleted in Small Host. A new one starts with your question.')
})

test('the settings name its agent, and nothing says Hermes', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.settings('Agents')
  await expect(calendar.window).toContainText('The default agent of Small Host')
  await expect(calendar.window).toContainText('Leave it off when Small Host sends you this already')
  for (const part of ['Calendar', 'Reminders', 'Agents', 'Import', 'Feed', 'Programs', 'Google', 'Changes']) {
    await calendar.window.getByRole('navigation').getByRole('button', { name: part }).click()
    await expect(page.locator('.wd'), part).not.toContainText('Hermes')
  }
})

test.describe('a program with a board and no model', () => {
  test.use({ host: 'tests.without_model' })

  test('the page says where your words go, and names no model', async ({ calendar, page, server }) => {
    await server.add('Copy the photos', { start: `${TODAY}T15:00` })
    await calendar.open()
    await calendar.edit('Copy the photos')
    await calendar.button('Assign').click()
    await expect(choose(calendar, 'Do it')).toBeChecked()
    await expect(calendar.window).toContainText('They go to the board of Small Host.')
    await expect(calendar.window).not.toContainText('the model that')
    await calendar.closeWindow()

    await calendar.edit('Copy the photos')
    await calendar.button('Discuss').click()
    const talk = page.getByRole('region', { name: 'Talk with the secretary' })
    await expect(talk).toContainText('What you write goes to the agent of Small Host.')
    await expect(talk).not.toContainText('the model that')
  })
})
