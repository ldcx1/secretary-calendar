import { expect, FRI, test } from './fixtures.js'

const entries = (page, title) => page.locator('.tasks .entry').filter({ hasText: title })

const listOf = (page, name) =>
  page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name, exact: typeof name === 'string' })

const headings = page => page.locator('.tasks-main').getByRole('heading', { level: 3 })

test('some tasks at once: a message does not lie over the buttons', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  await calendar.button('Done: Call the printer').click()
  await calendar.expectMessage('Done: Call the printer')
  await page.getByRole('checkbox', { name: 'Choose Design the poster' }).click()
  await page.getByRole('checkbox', { name: 'Choose Send the offer to the bakery' }).click()
  const buttons = page.locator('.many')
  await expect(buttons).toBeVisible()
  await expect
    .poll(async () => {
      const message = await calendar.messages.getByRole('paragraph').boundingBox()
      const bar = await buttons.boundingBox()
      return message.y + message.height <= bar.y || bar.y + bar.height <= message.y
    })
    .toBe(true)
})

test('one chosen task is named by its title', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  await page.getByRole('checkbox', { name: 'Choose Design the poster' }).click()
  await calendar.button('Day', { exact: true }).click()
  await page.getByRole('menuitem', { name: 'Tomorrow' }).click()
  await calendar.expectMessage('Design the poster: tomorrow')
})

test('the tasks of a day stand in the order of their hours', async ({ calendar, page, server }) => {
  for (const [title, time] of [
    ['Lay the table', '19:00'],
    ['Buy the bread', '08:30'],
    ['Cook the soup', '17:15'],
  ]) {
    await server.add(title, { start: `${FRI}T${time}` })
  }
  await calendar.open()
  await calendar.tab('Tasks')
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: 'Next 7 days' }).click()
  const titles = page.locator('.tasks .entry').filter({ hasText: /the (table|bread|soup)/ })
  await expect(titles).toHaveText([/Buy the bread/, /Cook the soup/, /Lay the table/])
})

test('the finished days of a repeated task are one line for each week, and a click shows them', async ({
  calendar,
  page,
  server,
}) => {
  const id = await server.add('Feed the birds', { start: '2026-12-14T08:10', minutes: 5, rrule: 'FREQ=DAILY' })
  for (const key of ['2026-12-15', '2026-12-16', '2026-12-21', '2026-12-22', '2026-12-23']) {
    await server.api('POST', `/item/${id}/state`, { state: 'done', key })
  }
  await calendar.open()
  await calendar.tab('Tasks')
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: 'Done', exact: true }).click()
  const birds = entries(page, 'Feed the birds')
  await expect(birds).toHaveText([/3 times this week/, /2 times last week/])

  await birds.first().locator('.open').click()
  await expect(birds).toHaveCount(5)
  await birds.nth(1).getByRole('button', { name: 'Open again: Feed the birds' }).click()
  await expect(birds.first()).toContainText('2 times this week')
  const wednesday = (await server.blocks('Feed the birds')).find(block => block.start.startsWith('2026-12-23'))
  expect(wednesday.state).toBe('open')

  await page.getByRole('searchbox', { name: 'Search' }).fill('birds')
  await expect(birds, 'open tasks').toHaveCount(1)
  await page.locator('.tasks .top').getByText('All', { exact: true }).click()
  await expect(birds, 'also the closed ones').toHaveCount(3)
})

test('a list goes by its sections, and "Today" goes by days again', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  const lists = page.getByRole('navigation', { name: 'Lists' })
  const groupBy = page.getByRole('radiogroup', { name: 'Group by' })
  await lists.getByRole('button', { name: /^Atelier/ }).click()
  await groupBy.getByRole('radio', { name: 'Section' }).click()
  const headings = page.locator('.tasks-main').getByRole('heading', { level: 3 })
  await expect(headings).toHaveText([/^Ideas/, /^In work/, /^Waiting/])
  await lists.getByRole('button', { name: 'Today' }).click()
  await expect(groupBy.getByRole('radio', { name: 'Day' })).toBeChecked()
  await expect(headings).toHaveText([/^Late/, /^Today/])
})

test('ten sections and more stay in their order', async ({ calendar, page, server }) => {
  const { row: list } = await server.api('PUT', '/simple/list', { name: 'Book' })
  const chapters = Array.from({ length: 11 }, (_, n) => `Chapter ${n + 1}`)
  for (const name of chapters) {
    const { row: section } = await server.api('PUT', '/simple/section', { name, list_id: list.id })
    await server.add(`Read ${name}`, { list_id: list.id, section_id: section.id })
  }
  await calendar.open()
  await calendar.tab('Tasks')
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: /^Book/ }).click()
  await page.getByRole('radiogroup', { name: 'Group by' }).getByRole('radio', { name: 'Section' }).click()
  const headings = page.locator('.tasks-main').getByRole('heading', { level: 3 })
  await expect(headings, 'each with its number of tasks').toHaveText(chapters.map(name => `${name}1`))
})

test('"Choose" shows a box at each task, and ends without a trace', { tag: '@phone' }, async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  const choose = page.getByRole('button', { name: 'Choose', exact: true })
  const box = page.getByRole('checkbox', { name: 'Choose Water the plants' })
  await expect(box).toBeHidden()
  await choose.click()
  await expect(calendar.button('Done: Water the plants'), 'one sign at a line, not two').toBeHidden()
  await box.click()
  await expect(page.getByRole('toolbar')).toContainText('1 chosen')
  await choose.click()
  await expect(page.getByRole('toolbar')).toBeHidden()
  await expect(box).toBeHidden()
})

test('"New task" writes into the list that you see', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  await page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('button', { name: /^Atelier/ })
    .click()
  await page.keyboard.press('n')
  await expect(calendar.window.getByRole('combobox', { name: 'List' })).toHaveValue(/.+/)
  await expect(calendar.window.getByRole('combobox', { name: 'List' }).locator('option:checked')).toHaveText('Atelier')
})

test('a choice of tasks stays when the line is lost, and a second press does it', async ({
  calendar,
  context,
  page,
  problems,
  server,
}) => {
  problems.expectNoConnection()
  await calendar.open()
  await calendar.tab('Tasks')
  await page.getByRole('checkbox', { name: 'Choose Design the poster' }).click()
  await page.getByRole('checkbox', { name: 'Choose Send the offer to the bakery' }).click()
  const done = page.getByRole('toolbar').getByRole('button', { name: 'Done' })
  await context.setOffline(true)
  await done.click()
  await calendar.expectMessage('No connection to the calendar')
  await expect(page.getByRole('toolbar')).toContainText('2 chosen')
  await context.setOffline(false)
  await done.click()
  await calendar.expectMessage('2 tasks: done')
  const [poster] = await server.blocks('Design the poster')
  expect(poster.state).toBe('done')
})

test('the groups of the priorities go from high to none', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  await listOf(page, 'All').click()
  await page.getByRole('radiogroup', { name: 'Group by' }).getByRole('radio', { name: 'Priority' }).click()
  await expect(headings(page)).toHaveText([/^High/, /^Medium/, /^Low/, /^No priority/])
})

test.describe('a calendar at its first start', () => {
  test.use({ sample: false })

  test('the list that is always there is the desk, and it says what comes to it', async ({ calendar, page }) => {
    await calendar.openEmpty()
    await calendar.tab('Tasks')
    await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: 'Desk' }).click()
    await expect(page.getByText('Tasks without a list wait here.')).toBeVisible()
    await expect(page.getByText(/inbox/i)).toHaveCount(0)
  })
})

test('a list that you close is under "Closed", and it can be used again', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  await listOf(page, /^Travel/).click()
  const changeState = async state => {
    await calendar.button('More for this list').click()
    await page.getByRole('menuitem', { name: 'Change the list' }).click()
    await calendar.window.getByRole('combobox', { name: 'State' }).selectOption({ label: state })
    await calendar.save()
    await calendar.expectClosed()
  }
  await changeState('Closed: hidden, the tasks stay')
  await listOf(page, 'All').click()
  await expect(entries(page, 'Fix the kitchen lamp')).toBeVisible()
  await expect(entries(page, 'Book the train')).toHaveCount(0)

  await listOf(page, /^Travel/).click()
  await expect(entries(page, 'Book the train')).toBeVisible()
  await changeState('In use')
  await listOf(page, 'All').click()
  await expect(entries(page, 'Book the train')).toBeVisible()
  expect((await server.state()).lists.find(list => list.name === 'Travel').archived).toBeFalsy()
})

test('a folder goes, and its lists stay', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  await listOf(page, 'Work').click()
  await calendar.window.getByRole('button', { name: 'Remove' }).click()
  await calendar.expectMessage('Removed: Work')
  await expect(listOf(page, 'Work')).toHaveCount(0)
  await expect(listOf(page, /^Atelier/)).toBeVisible()
  await calendar.undo()
  await expect(listOf(page, 'Work')).toBeVisible()
})

test('a new section, and a task that goes into it on the board', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  await listOf(page, /^Atelier/).click()
  await calendar.button('More for this list').click()
  await page.getByRole('menuitem', { name: 'New section' }).click()
  await calendar.window.getByRole('textbox', { name: 'Name' }).fill('Ready')
  await calendar.save()
  await calendar.expectClosed()
  await calendar.button('More for this list').click()
  await page.getByRole('menuitem', { name: 'As a board' }).click()

  const column = name => page.locator('.board').getByRole('region', { name })
  const poster = section => column(section).getByRole('listitem').filter({ hasText: 'Design the poster' })
  await poster('In work').dragTo(column('Ready'))
  await calendar.expectMessage('Design the poster: Ready')
  await expect(poster('Ready')).toBeVisible()
  await expect(poster('In work')).toHaveCount(0)
  const task = (await server.tasks({})).find(({ title }) => title === 'Design the poster')
  const { sections } = await server.state()
  expect(sections.find(({ id }) => id === task.section_id).name).toBe('Ready')
})

test('a filter: look first, then save it, and it stands beside the lists', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  await calendar.button('Filter', { exact: true }).click()
  await calendar.window.getByRole('button', { name: 'High' }).click()
  await calendar.window.getByRole('button', { name: 'Clients' }).click()
  await calendar.window.getByRole('button', { name: 'Only look' }).click()
  const shown = page.locator('.tasks .entry')
  await expect(shown).toHaveText([/Send the offer to the bakery/])
  await calendar.button('Save it').click()
  await calendar.window.getByRole('textbox', { name: 'Name' }).fill('Hot')
  await calendar.save()
  await listOf(page, 'All').click()
  await expect(shown).not.toHaveCount(1)
  await listOf(page, 'Hot').click()
  await expect(shown).toHaveText([/Send the offer to the bakery/])
})

test('the bin: a task comes back with its subtasks, and an empty bin asks before', async ({
  calendar,
  page,
  server,
}) => {
  const reading = (await server.tasks({})).find(({ title }) => title === 'Prepare the reading')
  await server.api('POST', `/item/${reading.id}/remove`, {})
  await calendar.open()
  await calendar.tab('Tasks')
  await listOf(page, 'Bin').click()
  await entries(page, 'Prepare the reading').getByRole('button', { name: 'Put back' }).click()
  await calendar.expectMessage('Back: Prepare the reading')
  await expect(entries(page, 'Choose two scenes')).toHaveCount(0)
  expect((await server.item(reading.id)).children).toHaveLength(3)

  await server.api('POST', `/item/${reading.id}/remove`, {})
  await calendar.comeBack()
  await calendar.button('Empty the bin').click()
  await calendar.button('Keep it').click()
  await expect(entries(page, 'Prepare the reading')).toBeVisible()
  await calendar.button('Empty the bin').click()
  await expect(page.getByText('You can undo this in Settings, Changes.')).toBeVisible()
  await calendar.button('Empty it').click()
  await expect(page.getByText('The bin is empty.')).toBeVisible()

  await calendar.menu('Changes')
  const emptied = calendar.window.getByRole('listitem').filter({ hasText: /^Empty the bin/ })
  await emptied.getByRole('button', { name: 'Undo' }).click()
  await expect(emptied).toContainText('undone')
  expect((await server.api('GET', '/bin')).items.map(({ title }) => title)).toContain('Prepare the reading')
})

test('a list as a board, then "Today": the tasks have their groups again', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Tasks')
  const lists = page.getByRole('navigation', { name: 'Lists' })
  await lists.getByRole('button', { name: /^House/ }).click()
  await calendar.button('More for this list').click()
  await page.getByRole('menuitem', { name: 'As a board' }).click()
  await expect(page.getByText('Group by')).toHaveCount(0)
  await lists.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page.getByText('Group by')).toBeVisible()
})

test('the panel shows all lists again when the last task of the chosen one is done', async ({ calendar, server }) => {
  for (const task of await server.tasks({ when: 'none', kinds: ['task'] })) {
    await server.api('POST', `/item/${task.id}/state`, { state: 'done' })
  }
  await server.add('Oil the hinges', { list_id: await server.listId('House') })
  await server.add('Read the poem', { list_id: await server.listId('Novel') })
  await calendar.open()
  await calendar.panel.getByRole('combobox', { name: 'List' }).selectOption({ label: 'House' })
  await calendar.panel.getByRole('button', { name: 'Done: Oil the hinges' }).click()
  await calendar.expectMessage('Done: Oil the hinges')
  await expect(calendar.waitingInPanel('Read the poem')).toBeVisible()
})

test(
  'a filter that is not saved has its name in the field, and "Today" works after it',
  { tag: '@phone' },
  async ({ calendar, page }) => {
    test.skip(!calendar.phone, 'a wide page has buttons for this')
    await calendar.open()
    await calendar.tab('Tasks')
    await calendar.button('Filter').click()
    await calendar.window.getByRole('combobox', { name: 'When' }).selectOption({ label: 'Late' })
    await calendar.button('Only look').click()
    const field = page.getByRole('combobox', { name: 'List' })
    await expect(field.locator('option:checked')).toHaveText('Filter')
    await field.selectOption({ label: 'Today' })
    await expect(field.locator('option:checked')).toHaveText('Today')
  },
)
