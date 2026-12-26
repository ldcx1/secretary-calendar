import { expect, SAT, test, TODAY } from './fixtures.js'

test('a new task asks for the time, and "15" and Enter are enough', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.write('Buy new brushes')
  await page.keyboard.press('Enter')
  await expect(calendar.question).toBeFocused()
  expect(await server.blocks('Buy new brushes'), 'nothing is saved before the answer').toEqual([])

  await page.keyboard.type('15')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Buy new brushes')).toBeVisible()
  expect(await server.times('Buy new brushes')).toEqual([`${TODAY} 15:00 to 15:30`])
})

test('the empty title shows a short example, another one for an event, and both work', async ({
  calendar,
  page,
  server,
}) => {
  const examples = [
    ['Task', 'Buy milk tomorrow 18:00', 'Buy milk', '2026-12-25 18:00'],
    ['Event', 'Meeting Friday 10:00', 'Meeting', '2026-12-25 10:00'],
  ]
  await calendar.open()
  for (const [kind, example, title, start] of examples) {
    await calendar
      .button(/^New task/)
      .first()
      .click()
    await calendar.window.getByRole('radio', { name: kind }).click()
    await expect(calendar.title).toHaveAttribute('placeholder', example)
    await calendar.title.fill(example)
    await page.keyboard.press('Enter')
    await calendar.expectClosed()
    expect((await server.times(title))[0]).toContain(start)
  }
})

test('N in the question says "no time"', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.write('Read the mail')
  await page.keyboard.press('Enter')
  await expect(calendar.question).toBeFocused()
  await page.keyboard.press('n')
  await expect(calendar.block('Read the mail')).toBeVisible()
  expect(await server.times('Read the mail')).toEqual([TODAY])
})

test('a time in the words is an answer', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.write('Call Ana tomorrow 15:30 for 20m #phone')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Call Ana')).toBeVisible()
  expect(await server.times('Call Ana')).toEqual(['2026-12-25 15:30 to 15:50'])
  expect((await server.blocks('Call Ana'))[0].tags).toEqual(['phone'])
})

test('words with a day and without a time are asked too', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.write('Call Ben tomorrow #phone')
  await page.keyboard.press('Enter')
  await calendar.question.fill('9:15')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Call Ben')).toBeVisible()
  expect(await server.times('Call Ben')).toEqual(['2026-12-25 09:15 to 09:45'])
})

// WebKit can draw the page between a new letter in a field and its event "input". Here the answer comes in between.
test('a letter stays when an answer comes at the same moment', { tag: '@everywhere' }, async ({ calendar, page }) => {
  await calendar.open()
  await calendar.newForm()
  let answer
  const isTime = new Promise(resolve => (answer = resolve))
  await page.route('**/api/quick?*', async route => {
    await isTime
    await route.continue()
  })
  await calendar.title.fill('Call tomorrow')
  await calendar.title.evaluate(field => field.setRangeText('!', field.value.length, field.value.length, 'end'))
  answer()
  await expect(calendar.window.locator('.pieces')).toContainText('tomorrow')
  await calendar.title.dispatchEvent('input')
  await expect(calendar.title).toHaveValue('Call tomorrow!')
})

test('a quick hand: "Add" before the words are read, and the day and the time still count', async ({
  calendar,
  server,
}) => {
  await calendar.open()
  await calendar.newForm()
  await calendar.writeAndPressAtOnce('Water the roses tomorrow 18:15')
  await expect(calendar.block('Water the roses')).toBeVisible()
  expect(await server.times('Water the roses')).toEqual(['2026-12-25 18:15 to 18:45'])

  await calendar.button('New task without a day').click()
  await calendar.writeAndPressAtOnce('Buy glue tomorrow 16:00')
  await expect(calendar.block('Buy glue')).toBeVisible()
})

test('a quick hand: more words in the question for the time, and "No time" at once', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.write('Buy brushes')
  await calendar.add()
  await expect(calendar.question).toBeFocused()
  await calendar.title.press('End')
  await calendar.writeAndPressAtOnce(' and glue', calendar.button('No time'))
  await expect(calendar.block('Buy brushes and glue')).toBeVisible()
  expect(await server.times('Buy brushes and glue')).toEqual([TODAY])
})

test('a quick hand: Enter, and Enter again takes the proposed hour', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.newForm()
  await calendar.title.fill('Buy new brushes')
  await page.keyboard.press('Enter')
  await expect(calendar.question).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(calendar.block('Buy new brushes')).toBeVisible()
  expect(await server.times('Buy new brushes')).toEqual([`${TODAY} 10:45 to 11:15`])
})

test.describe('late in the evening', () => {
  test.use({ now: `${TODAY}T23:20` })

  test('the first proposed hour is the next quarter, not the morning that is over', async ({
    calendar,
    page,
    server,
  }) => {
    await calendar.open()
    await calendar.write('Lock the door')
    await page.keyboard.press('Enter')
    await expect(calendar.question).toHaveValue('23:30')
    await page.keyboard.press('Enter')
    await expect(calendar.block('Lock the door')).toBeVisible()
    expect(await server.times('Lock the door')).toEqual([`${TODAY} 23:30 to 2026-12-25 00:00`])
  })
})

test('the question for the time can be switched off', async ({ calendar, page, server }) => {
  await server.api('PUT', '/settings', { ask_time: false })
  await calendar.open()
  await calendar.write('Water the cactus')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Water the cactus')).toBeVisible()
  expect(await server.times('Water the cactus')).toEqual([TODAY])
})

test('pull over an empty part of a day: the new task has this time', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.pull(await calendar.slot(SAT, '14:00'), await calendar.slot(SAT, '15:20'))
  await calendar.title.fill('Paint the wall')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Paint the wall')).toBeVisible()
  expect(await server.times('Paint the wall')).toEqual([`${SAT} 14:00 to 15:30`])
})

test('the usual length of a list counts for words, and for a task that goes from a day to an hour', async ({
  calendar,
  page,
  server,
}) => {
  const house = await server.listId('House')
  await server.api('PUT', '/settings', { lengths: { [house]: 50 } })
  await server.add('Oil the hinges', { start: SAT, all_day: true, list_id: house })
  await calendar.open()

  await calendar.pullTo(calendar.block('Oil the hinges'), SAT, '14:00')
  await calendar.expectMessage('Oil the hinges: Sat 26 Dec, 14:00')
  await expect.poll(() => server.times('Oil the hinges')).toEqual([`${SAT} 14:00 to 14:50`])

  await calendar.write('Fix the gate ~House sat 16:00')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Fix the gate')).toBeVisible()
  expect(await server.times('Fix the gate')).toEqual([`${SAT} 16:00 to 16:50`])
})

test('from the phone: write, tap a free hour, and it is saved', { tag: '@phone' }, async ({ calendar, server }) => {
  await calendar.open()
  await calendar.write('Buy bread')
  await calendar.add()
  await expect(calendar.question).toBeVisible()
  await calendar.window.getByRole('button', { name: '10:45', exact: true }).click()
  await expect(calendar.block('Buy bread')).toBeVisible()
  expect(await server.times('Buy bread')).toEqual([`${TODAY} 10:45 to 11:15`])
})
