import { expect, FRI, test, TODAY } from './fixtures.js'

const CONTROLS = [
  'button',
  'textbox',
  'combobox',
  'listbox',
  'checkbox',
  'switch',
  'link',
  'radio',
  'menuitem',
  'searchbox',
]

/** The controls that a screen reader can only call "button". In the snapshot a name stands in quotes behind the role. */
async function expectNames(page, where) {
  const nameless = new RegExp(`^\\s*- (${CONTROLS.join('|')})( \\[[^\\]]+\\])*:?$`)
  const lines = (await page.locator('.wd').ariaSnapshot()).split('\n')
  expect(
    lines.filter(line => nameless.test(line)),
    where,
  ).toEqual([])
  expect(await page.evaluate(wordsNotInTheName), where).toEqual([])
}

/** Somebody who speaks to the computer says the word that stands on a button. */
const wordsNotInTheName = () =>
  [...document.querySelectorAll(':is(.bar, .tabs, header, footer, .top) button[aria-label]')]
    .map(button => [button.innerText.trim(), button.getAttribute('aria-label')])
    .filter(([words, name]) => !name.toLowerCase().includes(words.toLowerCase()))

test('each control has a name for a screen reader', async ({ calendar, page }) => {
  await calendar.open()
  await expectNames(page, 'the calendar')
  const windows = {
    'a new task': () => calendar.button('New task (N)').click(),
    'the days of a month': async () => {
      await calendar.edit('Review the contract')
      await calendar.day.click()
      await expect(calendar.daysToChoose).toBeVisible()
    },
    'a plan': () => calendar.button(/^Plan:/).click(),
    'the settings': () => calendar.menu('Settings'),
    'the programs': () => calendar.settings('Programs'),
    'the special days': () => calendar.menu('Special days'),
    'the normal week': () => calendar.menu('Places and the normal week'),
  }
  for (const [name, open] of Object.entries(windows)) {
    await open()
    await expect(calendar.window).toBeVisible()
    await expectNames(page, name)
    if (await calendar.daysToChoose.isVisible()) await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await calendar.expectClosed()
  }
  for (const tab of ['Tasks', 'Habits', 'Focus', 'Numbers']) {
    await calendar.tab(tab)
    await expect(page.locator('main').getByRole('heading').first()).toBeVisible()
    await expectNames(page, tab)
  }
})

test('each control of the mode for places has a name', { tag: '@phone' }, async ({ calendar, page }) => {
  await calendar.open()
  await calendar.openPlaces()
  await expectNames(page, 'the mode')
  await calendar.view('Month')
  await calendar.button('Forward', { exact: true }).click()
  await calendar.bar('Studio 11:00').first().click()
  await expect(calendar.panel.getByLabel('Last day')).toBeVisible()
  await expectNames(page, 'the card of some weeks')
  await calendar.panel.getByRole('button', { name: 'Close', exact: true }).click()
  await calendar.placeToTake('Home').click()
  await expectNames(page, 'a place in the hand')
})

test('a screen reader gets the name of each day and the habits behind other things', async ({ calendar }) => {
  await calendar.open()
  await expect(calendar.grid.getByRole('button', { name: /^Thursday 24 December.*Change the place/ })).toBeVisible()
  const habits = calendar.grid.getByRole('button', { name: /^Habit, Write the novel/ })
  await expect(calendar.seen(habits)).toHaveCount(5)
})

test('no key press lands on a part that a screen reader does not know', async ({ calendar }) => {
  await calendar.open()
  const hidden = await calendar.grid.evaluate(grid =>
    [...grid.querySelectorAll('[aria-hidden=true] :is(button, [tabindex="0"])')].map(el =>
      el.getAttribute('aria-label'),
    ),
  )
  expect(hidden).toEqual([])
})

test.describe('only with the keyboard', () => {
  const tabTo = async (page, target) => {
    for (let presses = 0; presses < 120; presses++) {
      if (await target.evaluate(el => el === document.activeElement)) return
      await page.keyboard.press('Tab')
    }
    throw new Error('Tab does not reach it')
  }

  test('write a task with all fields, change it, tick it off and take all of it back', async ({
    calendar,
    page,
    server,
  }) => {
    await calendar.open()
    await page.keyboard.press('n')
    await page.keyboard.type('Bake the bread tomorrow 14:00 for 40m')
    await tabTo(page, calendar.button('Note, steps, tags, reminder'))
    await page.keyboard.press('Enter')
    await tabTo(page, calendar.note)
    await page.keyboard.type('With seeds')
    await page.keyboard.press('Control+Enter')
    const bread = calendar.block('Bake the bread')
    await expect(bread).toBeVisible()
    expect(await server.times('Bake the bread')).toEqual([`${FRI} 14:00 to 14:40`])

    await tabTo(page, bread)
    await page.keyboard.press('Enter')
    await expect(calendar.note).toHaveValue('With seeds')
    await tabTo(page, calendar.time)
    await page.keyboard.press('ArrowDown')
    await calendar.expectLists('14', '00')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await calendar.expectLists('15', '00')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Control+Enter')
    await calendar.expectClosed()
    await expect(bread).toHaveAccessibleName(/15:00 to 15:40/)
    expect(await server.times('Bake the bread')).toEqual([`${FRI} 15:00 to 15:40`])

    await tabTo(page, bread)
    await page.keyboard.press('Enter')
    await tabTo(page, calendar.window.getByRole('button', { name: 'Done', exact: true }))
    await page.keyboard.press('Enter')
    await calendar.expectMessage('Done: Bake the bread')
    for (const step of ['Done', 'Change', 'Add']) {
      await page.keyboard.press('Control+z')
      await calendar.expectMessage(`Undone: ${step}: Bake the bread`)
    }
    await expect(bread).toHaveCount(0)
  })

  test('the focus stays inside an open window, and goes back to where it was', async ({ calendar, page }) => {
    await calendar.open()
    const dentist = calendar.block('Dentist')
    await dentist.focus()
    await page.keyboard.press('Enter')
    await expect(calendar.window).toBeVisible()
    for (let presses = 0; presses < 40; presses++) {
      await page.keyboard.press(presses % 3 ? 'Tab' : 'Shift+Tab')
      expect(await calendar.window.evaluate(el => el.contains(document.activeElement))).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(dentist).toBeFocused()
  })

  test('the place of a day', async ({ calendar, page, server }) => {
    await calendar.open()
    await tabTo(page, calendar.dayHead(FRI))
    await page.keyboard.press('Enter')
    await tabTo(page, calendar.window.getByRole('radio', { name: 'Studio' }))
    await page.keyboard.press('Enter')
    await expect(calendar.dayHead(FRI)).toContainText('Studio')
    const { places } = await server.api('GET', `/range?from=${FRI}&to=2026-12-26`)
    expect(places[FRI].parts).toHaveLength(1)
  })
})

test.describe('zoom of 200 %', () => {
  // A browser with this zoom has half of the pixels of a laptop of 1440 x 900.
  test.use({ viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 })

  test('the day, a form with all fields and its buttons can be used', async ({ calendar, page, server }) => {
    await calendar.open()
    const isWide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(isWide, 'no bar for scrolling to the side').toBe(false)
    await calendar.write('Bake the bread')
    await calendar.moreFields()
    await calendar.note.scrollIntoViewIfNeeded()
    await calendar.note.fill('With seeds')
    await expect(calendar.window.getByRole('button', { name: 'Add', exact: true })).toBeInViewport({ ratio: 1 })
    await calendar.add()
    await expect(calendar.question).toBeInViewport({ ratio: 1 })
    await calendar.question.fill('16')
    await page.keyboard.press('Enter')
    await calendar.expectMessage('Added: Bake the bread')
    expect(await server.times('Bake the bread')).toEqual([`${TODAY} 16:00 to 16:30`])
  })

  test('each part of the page and each menu item can be reached', async ({ calendar, page }) => {
    await calendar.open()
    for (const tab of ['Tasks', 'Habits', 'Focus', 'Numbers', 'Calendar']) {
      await calendar.tab(tab)
      const isWide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
      expect(isWide, tab).toBe(false)
    }
    await calendar.menu('Settings')
    await expect(calendar.window.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({ ratio: 1 })
    const last = calendar.window.getByRole('switch').last()
    await last.locator('..').scrollIntoViewIfNeeded()
    await expect(last.locator('..')).toBeInViewport({ ratio: 1 })
  })
})
