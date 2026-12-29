import { expect, SAT, SUN, test, TODAY, TUE } from './fixtures.js'

const special = async (server, title) => (await server.api('GET', '/special')).cards.find(card => card.title === title)

async function writeSpecialDay(calendar, name) {
  await calendar.write(name)
  await calendar.window.getByRole('radio', { name: 'Special day' }).click()
  await expect(calendar.window.getByRole('radiogroup', { name: 'Type' })).toBeVisible()
}

test('a birthday from the form, without a question for the time', async ({ calendar, server }) => {
  await calendar.open()
  await writeSpecialDay(calendar, 'Noor 27 December')
  await calendar.window.getByRole('textbox', { name: 'Year of birth' }).fill('1990')
  await expect(calendar.window).toContainText('turns 36, in 3 days')
  await calendar.window.getByRole('textbox', { name: /^Details/ }).fill('Likes: tea')
  await calendar.add()

  const chip = calendar.block('Noor')
  await expect(chip).toHaveAccessibleName('Birthday, Noor, turns 36, 3 days')
  await expect(chip.locator('.em')).toHaveText('🎂')
  await expect(chip.locator('.age')).toHaveText('turns 36')
  await expect(chip.locator('.left')).toHaveText('3 days')
  await expect(chip.getByRole('button'), 'no check box').toHaveCount(0)
  await expect(chip).not.toHaveClass(/\bnow\b/)
  expect(await special(server, 'Noor')).toMatchObject({
    start: SUN,
    text: 'Likes: tea',
    all_day: true,
    special: { years: 36 },
  })

  await calendar.undo()
  await expect(chip).toHaveCount(0)
})

test('no year means no age, and a day that does not exist says so', async ({ calendar, server }) => {
  await calendar.open()
  await writeSpecialDay(calendar, 'Uncle Per')
  const day = calendar.window.getByRole('textbox', { name: 'Day' })
  await calendar.window.getByRole('combobox', { name: 'Month' }).selectOption('February')
  await day.fill('30')
  await expect(calendar.window.locator('.info.bad')).toContainText('1 to 29')
  await day.fill('29')
  await expect(calendar.window).toContainText('Sunday 28 February 2027')
  await calendar.window.locator('.when.special .wide').getByRole('combobox').selectOption('after')
  await expect(calendar.window).toContainText('Monday 1 March 2027')
  await calendar.add()
  await calendar.expectMessage('Added: Uncle Per')
  expect(await special(server, 'Uncle Per')).toMatchObject({ start: '2027-03-01', special: { years: null } })
})

test('it stands first on its day, has no check box and does not move', async ({ calendar, server }) => {
  await calendar.open()
  const studio = calendar.block('The studio')
  await expect(studio).toHaveAccessibleName('Anniversary, The studio, 2 years, today')
  await expect(studio).toHaveClass(/\bnow\b/)
  await expect(studio.getByRole('button')).toHaveCount(0)
  expect((await studio.boundingBox()).y).toBeLessThan((await calendar.block('Call the printer').boundingBox()).y)

  const from = await calendar.grip(calendar.block('Mira'))
  const tuesday = await calendar.dayHead(TUE).boundingBox()
  await calendar.pull(from, { x: tuesday.x + tuesday.width / 2, y: from.y })
  await calendar.settled()
  await expect(calendar.block('Mira', { day: SAT })).toBeVisible()
  expect(await special(server, 'Mira')).toMatchObject({ start: SAT })
})

test('"Coming up" goes by the days that are left, and the pinned one is large', async ({ calendar, page }) => {
  await calendar.open()
  const large = calendar.panel.locator('.coming .big')
  const others = calendar.panel.locator('.coming li')
  await expect(large).toHaveText(/12 days\s*✈️\s*Trip to Porto\s*Tue 5 Jan/)
  await expect(others).toHaveText([/The studio.*today/, /Payday.*tomorrow/, /Mira.*2 days/, /Grandpa Otto.*13 days/])

  await large.click()
  await page.getByText('Large in “Coming up”').click()
  await calendar.save()
  await expect(large).toHaveCount(0)
  await expect(others).toHaveText([/The studio/, /Payday/, /Mira/, /Trip to Porto.*12 days/, /Grandpa Otto.*13 days/])
})

test('write the details on a card, undo, and the form has the same text', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.button('All special days').click()
  const cards = calendar.window.getByRole('listitem')
  await expect(cards).toHaveText([
    /The studio/,
    /Payday/,
    /Mira/,
    /Trip to Porto/,
    /Grandpa Otto/,
    /The exhibition opens/,
  ])
  const details = calendar.window.getByRole('textbox', { name: 'Details: Grandpa Otto' })
  const { height } = await details.boundingBox()
  await details.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('2025: a chess clock')
  await expect.poll(async () => (await details.boundingBox()).height, 'the box grows').toBeGreaterThan(height)

  await calendar.window.getByRole('heading', { name: 'Special days' }).click()
  await calendar.expectMessage('Saved: Grandpa Otto')
  expect((await special(server, 'Grandpa Otto')).text).toMatch(/maps\. Call before ten\.\n2025: a chess clock$/)

  await calendar.button(/Grandpa Otto Wednesday 6 January 2027/).click()
  await expect(calendar.window.getByRole('textbox', { name: /^Details/ })).toHaveValue(/chess clock$/)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await calendar.expectMessage('Undone')
  expect((await special(server, 'Grandpa Otto')).text).toMatch(/ten\.$/)
})

test('a task becomes a countdown, and it does not go on after its day', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Dentist')
  await calendar.window.getByRole('radio', { name: 'Special day' }).click()
  await calendar.save()
  await calendar.expectMessage('Saved: Dentist')
  expect(await special(server, 'Dentist')).toMatchObject({
    start: TODAY,
    special: { type: 'countdown', at: '15:30', after: false },
  })
})

test(
  'one line above the day for what is near, and "Coming up" in the agenda',
  { tag: '@phone' },
  async ({ calendar, page }) => {
    await calendar.open()
    const near = page.locator('.near-day')
    await expect(near).toHaveText(/Payday\s*tomorrow/)
    await calendar.button('Forward').click()
    await expect(near).toHaveText(/Mira.*2 days/)
    await page.getByRole('button', { name: 'Today', exact: true }).click()
    await calendar.view('Agenda')
    await expect(page.locator('.agenda .coming')).toBeVisible()
    await expect(page.locator('.agenda section[aria-label] li').first()).toHaveClass(/k-special/)
  },
)

test('a payday on the last working day, and one that goes back to the Friday', async ({ calendar, server }) => {
  await calendar.open()
  await writeSpecialDay(calendar, 'Money')
  await calendar.window.getByRole('radio', { name: /Payday/ }).click()
  const day = calendar.window.getByRole('combobox', { name: 'Day of the month' })
  await day.selectOption({ label: 'the last working day' })
  await expect(calendar.window.locator('.info')).toContainText('31 December')
  await day.selectOption('27')
  await calendar.window.getByRole('combobox', { name: 'On a weekend' }).selectOption({ label: 'the Friday before' })
  await expect(calendar.window.locator('.info')).toContainText('25 December')
  await calendar.add()
  await calendar.expectClosed()
  const paydays = await server.blocks('Money', '2026-12-21', '2027-03-01')
  expect(paydays.map(({ start }) => start)).toEqual(['2026-12-25', '2027-01-27', '2027-02-26'])
})
