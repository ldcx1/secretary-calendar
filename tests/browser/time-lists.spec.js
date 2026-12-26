import { expect, FRI, SAT, test, TODAY } from './fixtures.js'

async function writeUntilTheQuestion(calendar, words) {
  await calendar.write(words)
  await calendar.add()
  await expect(calendar.question).toHaveValue('10:45')
}

test('the text moves the lists', async ({ calendar }) => {
  await calendar.open()
  await writeUntilTheQuestion(calendar, 'Call the frame maker')
  await calendar.expectLists('10', '45')
  const written = {
    1437: ['14', '37'],
    9: ['09', '00'],
    '9:05': ['09', '05'],
    '2pm': ['14', '00'],
  }
  for (const [text, lines] of Object.entries(written)) {
    await calendar.question.fill(text)
    await calendar.expectLists(...lines)
  }
})

test('14:37 stays 14:37, also on another day', async ({ calendar, page, server }) => {
  await calendar.open()
  await writeUntilTheQuestion(calendar, 'Call the frame maker')
  await calendar.question.fill('14:37')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Call the frame maker')).toBeVisible()
  expect(await server.times('Call the frame maker')).toEqual([`${TODAY} 14:37 to 15:07`])

  const from = await calendar.grip(calendar.block('Call the frame maker'))
  await calendar.pull(from, { x: (await calendar.slot(SAT, '14:30')).x, y: from.y })
  await calendar.expectMessage('Sat 26 Dec, 14:37')
  expect(await server.times('Call the frame maker')).toEqual([`${SAT} 14:37 to 15:07`])
})

test('write a time and press "Save" at once. Escape brings the time before back', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.time.click()
  await calendar.time.fill('14:37')
  await page.keyboard.press('Escape')
  await expect(calendar.time).toHaveValue('09:45')

  await calendar.time.click()
  await calendar.time.fill('14:77')
  await expect(calendar.window.locator('.when .info')).toContainText('09:45')
  await calendar.time.fill('14:37')
  await calendar.save()
  await calendar.expectClosed()
  await expect.poll(() => server.times('Review the contract')).toEqual([`${TODAY} 14:37 to 15:37`])
})

test('the wheel of the mouse and the arrow keys go by one, and the lists write the text', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await writeUntilTheQuestion(calendar, 'Glue the box')
  const turn = async (list, notches) => {
    await calendar.window.getByRole('listbox', { name: list }).hover()
    for (let notch = 0; notch < Math.abs(notches); notch++) await page.mouse.wheel(0, 100 * Math.sign(notches))
  }
  await turn('Minute', 7)
  await calendar.expectLists('10', '52')
  await expect(calendar.question).toHaveValue('10:52')
  await turn('Hour', -1)
  await calendar.expectLists('09', '52')

  await calendar.question.click()
  await page.keyboard.press('ArrowDown')
  await expect(calendar.window.getByRole('listbox', { name: 'Hour' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await calendar.expectLists('11', '52')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowUp')
  await calendar.expectLists('11', '51')
  const minutes = calendar.window.getByRole('listbox', { name: 'Minute' })
  const active = await minutes.getAttribute('aria-activedescendant')
  await expect(page.locator(`[id="${active}"]`), 'a screen reader hears the chosen line').toHaveText('51')
  await page.keyboard.type('42')
  await calendar.expectLists('11', '42')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Glue the box')).toBeVisible()
  expect(await server.times('Glue the box')).toEqual([`${TODAY} 11:42 to 12:12`])
})

test('a wrong text says so and keeps the value. Escape closes the lists first, then the form', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.edit('Dentist')
  await calendar.time.click()
  await calendar.expectLists('15', '30')
  await calendar.time.fill('25:99')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('“25:99” is not a time')
  await calendar.expectLists('15', '30')

  await page.keyboard.press('Escape')
  await expect(calendar.window.getByRole('listbox')).toHaveCount(0)
  await expect(calendar.time).toHaveValue('15:30')
  await page.keyboard.press('Escape')
  await calendar.expectClosed()
  expect(await server.times('Dentist')).toEqual([`${TODAY} 15:30 to 16:15`])
})

test('Escape takes back the time that only the opening gave', async ({ calendar, page, server }) => {
  await calendar.open()
  await writeUntilTheQuestion(calendar, 'Only a thought')
  await page.keyboard.press('Escape')
  await expect(calendar.time).toHaveValue('')
  expect(await server.blocks('Only a thought')).toEqual([])
})

test('a reminder of your own and "Save" at once: the number that you wrote counts', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.moreFields()
  await calendar.window.getByRole('combobox', { name: 'Reminder' }).selectOption({ label: 'Another time before…' })
  await calendar.window.getByRole('combobox', { name: 'Reminder: how long before' }).fill('45')
  await calendar.save()
  await calendar.expectClosed()
  const [{ owner }] = await server.blocks('Review the contract')
  expect((await server.item(owner.slice(5))).remind).toEqual([45])
})

test('the length has lists for hours and minutes, and 1:47 stays 1:47', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.edit('Dentist')
  await calendar.length.click()
  await expect(calendar.window.getByRole('button', { name: '45 min', exact: true }), 'the usual lengths').toBeVisible()
  await calendar.length.fill('1:47')
  await calendar.expectLists('1', '47')
  await page.keyboard.press('Enter')
  await calendar.save()
  await calendar.expectClosed()
  await expect.poll(() => server.times('Dentist')).toEqual([`${TODAY} 15:30 to 17:17`])
})

test('a clock of 12 hours has a list for am and pm', async ({ calendar, page, server }) => {
  await server.api('PUT', '/settings', { clock: 12 })
  await calendar.open()
  await calendar.write('Buy varnish')
  await page.keyboard.press('Enter')
  await calendar.expectLists('10', '45', 'am')
  await calendar.window.getByRole('option', { name: 'pm' }).click()
  await expect(calendar.window.getByRole('listbox'), 'a click in the last list ends the choice').toHaveCount(0)
  await expect(calendar.question).toHaveValue('10:45 pm')

  await calendar.question.click()
  await calendar.question.fill('12:07 am')
  await calendar.expectLists('12', '07', 'am')
  await calendar.question.fill('2:37 pm')
  await calendar.expectLists('2', '37', 'pm')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Buy varnish')).toBeVisible()
  expect(await server.times('Buy varnish')).toEqual([`${TODAY} 14:37 to 15:07`])
})

test('a clock of 12 hours: noon is pm, midnight is am', async ({ calendar, server }) => {
  await server.api('PUT', '/settings', { clock: 12 })
  await server.add('Boil the eggs', { start: `${FRI}T11:45`, minutes: 45 })
  await server.add('Fireworks', { start: `${FRI}T23:30`, minutes: 60 })
  await calendar.open()
  await expect(calendar.block('Boil the eggs')).toHaveAccessibleName(/11:45 am to 12:30 pm/)
  await expect(calendar.block('Fireworks', { day: FRI })).toHaveAccessibleName(/11:30 pm to 12:30 am/)
})

test('the same lists are in the card of a place, in the form of a habit and in the settings', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.dayHead(TODAY).click()
  const change = calendar.window.getByRole('combobox', { name: 'Time when the place changes' })
  await change.click()
  await calendar.expectLists('14', '00')
  await change.fill('14:07')
  await page.keyboard.press('Enter')
  await calendar.save()
  await expect(calendar.grid.getByText('from 14:07 Home')).toBeVisible()

  await calendar.tab('Habits')
  await calendar.button('New habit').click()
  await calendar.length.click()
  await calendar.length.fill('55')
  await calendar.expectLists('0', '55')
  await page.keyboard.press('Escape')
  await calendar.button('Close', { exact: true }).click()

  await calendar.menu('Settings')
  await calendar.window.getByRole('combobox', { name: 'Starts at' }).click()
  await calendar.window.getByRole('listbox', { name: 'Minute' }).hover()
  await page.mouse.wheel(0, 100)
  await expect.poll(async () => (await server.state()).settings.day_start).toMatch(/:01$/)
})

test('a time that the server refuses goes away from its field, with a message', async ({
  calendar,
  page,
  problems,
  server,
}) => {
  problems.expectRefusal()
  const { day_start: start, day_end: end } = (await server.state()).settings
  await calendar.open()
  await calendar.menu('Settings')
  const field = calendar.window.getByRole('combobox', { name: 'Ends at' })
  await expect(field).toHaveValue(end)
  await field.fill('00:30')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('your day must end after it starts')
  await expect(field).toHaveValue(end)
  expect((await server.state()).settings).toMatchObject({ day_start: start, day_end: end })

  await field.fill('21:30')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await server.state()).settings.day_end).toBe('21:30')
  await expect(field).toHaveValue('21:30')
})

test(
  'a finger turns the lists, they stop on a minute, and no keyboard opens',
  { tag: '@phone' },
  async ({ calendar, browserName, server }) => {
    await calendar.open()
    await writeUntilTheQuestion(calendar, 'Post the letters')
    await calendar.expectLists('10', '45')
    await expect(calendar.question).toHaveAttribute('inputmode', 'none')
    await expect(calendar.question).not.toBeEditable()
    const minutes = calendar.window.getByRole('listbox', { name: 'Minute' })
    const line = await minutes.getByRole('option', { selected: true }).boundingBox()
    expect(Math.min(line.width, line.height), 'large enough for a finger').toBeGreaterThanOrEqual(44)

    if (browserName === 'chromium') {
      const from = { x: line.x + line.width / 2, y: line.y + line.height / 2 }
      await calendar.finger.swipe(from, { x: from.x, y: from.y - 3 * line.height - 14 })
      await expect(calendar.question).not.toHaveValue('10:45')
    }
    const now = Number((await calendar.question.inputValue()).slice(3))
    await calendar.expectLists('10', String(now).padStart(2, '0'))
    const next = String((now + 1) % 60).padStart(2, '0')
    await minutes.getByRole('option', { name: next, exact: true }).click()
    await expect(calendar.window.getByRole('listbox')).toHaveCount(0)
    await expect(calendar.question).toHaveValue(`10:${next}`)
    await calendar.add()
    await expect(calendar.block('Post the letters')).toBeVisible()
    expect((await server.times('Post the letters'))[0]).toContain(`${TODAY} 10:${next}`)
  },
)
