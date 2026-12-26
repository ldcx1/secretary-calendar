import { expect, SUN, test, TODAY, WED } from './fixtures.js'

test('pull a habit: it moves on this day only', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.pullTo(calendar.block('Learn Spanish', { day: SUN }), SUN, '17:00')
  await calendar.expectMessage('Only on this day')
  expect((await server.blocks('Learn Spanish')).map(block => block.start.slice(5))).toEqual([
    '12-21T20:30',
    '12-23T20:30',
    '12-25T20:30',
    '12-27T17:00',
  ])
  expect(await server.times('Learn Spanish', '2027-01-03', '2027-01-04')).toEqual(['2027-01-03 20:30 to 21:00'])
})

test('another length for all days, from the form: the days before today stay', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Learn Spanish', { day: SUN })
  await calendar.button('Change the habit').click()
  await calendar.window.getByRole('button', { name: '45 min', exact: true }).click()
  await calendar.button('Save for all days').click()
  await calendar.expectMessage('Saved: Learn Spanish')
  const lengths = (await server.blocks('Learn Spanish')).map(
    ({ start, end }) => (Date.parse(end) - Date.parse(start)) / 60_000,
  )
  expect(lengths).toEqual([30, 30, 45, 45])
})

test('a new habit with the keyboard: another number, and Enter saves it', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.tab('Habits')
  await calendar.button('New habit').first().click()
  await calendar.window.getByRole('radio', { name: 'Any time' }).click()
  await calendar.window.getByRole('combobox', { name: 'How often' }).selectOption('Times a week')
  await calendar.window.getByRole('spinbutton', { name: 'How many' }).focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('5')
  const name = calendar.window.getByRole('textbox', { name: 'Name' })
  await name.fill('Stretch')
  await name.press('Enter')
  await calendar.expectMessage('New habit: Stretch')
  const { habits } = await server.state()
  expect(habits.find(habit => habit.name === 'Stretch').plan.goal).toEqual({ kind: 'times', n: 5 })
})

test('another hour and "Mark done" in one step', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Learn Spanish', { day: SUN })
  await calendar.time.click()
  await calendar.time.fill('19:10')
  await calendar.button('Mark done').click()
  await calendar.expectMessage('Done: Learn Spanish')
  const sunday = (await server.blocks('Learn Spanish')).at(-1)
  expect([sunday.start, sunday.state]).toEqual([`${SUN}T19:10`, 'done'])
})

test('skip a day in the card, and mark a frame done with its ring', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Learn Spanish', { day: SUN })
  await calendar.button('Skip', { exact: true }).click()
  await calendar.expectMessage('Skipped on this day')
  expect((await server.blocks('Learn Spanish')).at(-1).state).toBe('skipped')

  await calendar.scrollTo('07:00')
  await calendar.frame('Write the novel', TODAY).locator('.ring').click()
  await calendar.expectMessage('Done: Write the novel')
  const novel = (await server.blocks('Write the novel')).find(block => block.start.startsWith(TODAY))
  expect(novel.state).toBe('done')
})

test('"Focus" in the card keeps the hour that you wrote before it', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Learn Spanish', { day: SUN })
  await calendar.time.click()
  await calendar.time.fill('19:10')
  await calendar.button('Focus', { exact: true }).last().click()
  await calendar.expectMessage('The focus runs')
  await expect.poll(async () => (await server.blocks('Learn Spanish')).at(-1).start).toBe(`${SUN}T19:10`)
  expect((await server.state()).focus.title).toBe('Learn Spanish')
})

test.describe('the page "Habits"', () => {
  const card = (page, name) => page.getByRole('article').filter({ hasText: name })

  test('a day that you forgot gets its tick, and a second press takes it away', async ({ calendar, page, server }) => {
    await server.api('POST', `/habit/${await server.habitId('Learn Spanish')}/day`, { key: WED, state: 'open' })
    await calendar.open()
    await calendar.tab('Habits')
    const wednesday = card(page, 'Learn Spanish').getByRole('button', { name: /^Wednesday 23 December/ })
    const stateOfWednesday = async () =>
      (await server.blocks('Learn Spanish')).find(block => block.start.startsWith(WED)).state
    await wednesday.click()
    await calendar.expectMessage('Done: Learn Spanish, Wed 23 Dec')
    await expect(wednesday).toHaveAccessibleName(/: done\./)
    expect(await stateOfWednesday()).toBe('done')
    await wednesday.click()
    await calendar.expectMessage('Open again: Learn Spanish, Wed 23 Dec')
    expect(await stateOfWednesday()).toBe('open')
    await expect(
      card(page, 'Learn Spanish').getByRole('button', { name: /^Friday 25 December/ }),
      'tomorrow is not done yet',
    ).toBeDisabled()
  })

  test('a pause takes the open days away and keeps the past, and "Use it again" brings them back', async ({
    calendar,
    page,
    server,
  }) => {
    const before = await server.times('Learn Spanish')
    await calendar.open()
    await calendar.tab('Habits')
    await calendar.button('Change Learn Spanish').click()
    await calendar.button('More for this habit').click()
    await page.getByRole('menuitem', { name: 'Pause it (archive)' }).click()
    await calendar.expectMessage('Paused: Learn Spanish')
    await expect(card(page, 'Learn Spanish')).toHaveCount(0)
    const inPause = await server.blocks('Learn Spanish')
    expect(inPause.filter(block => block.start > TODAY)).toEqual([])
    expect(inPause.length, 'the days that were done').toBeGreaterThan(0)

    await page.getByRole('listitem').filter({ hasText: 'Learn Spanish' }).getByRole('button').click()
    await expect(card(page, 'Learn Spanish')).toBeVisible()
    expect(await server.times('Learn Spanish')).toEqual(before)
  })
})
