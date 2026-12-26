import { expect, SAT, SUN, test, TODAY } from './fixtures.js'

test('three things with the same name at the same time: each one can be pressed, and a tick counts for one', async ({
  calendar,
  server,
}) => {
  for (let copy = 0; copy < 3; copy++) await server.add('Yoga', { start: `${SUN}T10:00`, minutes: 60 })
  await calendar.open()
  const yoga = calendar.block('Yoga')
  await expect(yoga).toHaveCount(3)
  const boxes = await Promise.all((await yoga.all()).map(block => block.boundingBox()))
  const lefts = boxes.map(box => Math.round(box.x)).sort((one, two) => one - two)
  expect(new Set(lefts).size, 'beside each other').toBe(3)

  await yoga.nth(1).locator('.tt').click()
  await calendar.window.getByRole('button', { name: 'Done', exact: true }).click()
  await calendar.expectMessage('Done: Yoga')
  const states = (await server.blocks('Yoga')).map(block => block.state)
  expect(states.sort()).toEqual(['done', 'open', 'open'])
})

test('a very long name fills its block, and the form shows all of it', async ({ calendar, page, server }) => {
  const long = 'Ask the neighbour about the very long ladder '.repeat(7).slice(0, 299)
  await calendar.open()
  await calendar.write(long)
  await calendar.add()
  await calendar.question.fill('17')
  await page.keyboard.press('Enter')
  const block = calendar.block(long.trim())
  await expect(block).toBeVisible()
  const [{ start }] = await server.blocks(long.trim())
  expect(start).toBe(`${TODAY}T17:00`)
  const column = await calendar.column(TODAY).boundingBox()
  expect((await block.boundingBox()).width).toBeLessThanOrEqual(column.width)
  await block.click({ position: { x: 30, y: 8 } })
  await expect(calendar.title).toHaveValue(long.trim())
  await expect(calendar.window.getByRole('button', { name: 'Save', exact: true })).toBeInViewport({ ratio: 1 })
})

test('one word without a space, 200 letters long, makes nothing wider', async ({ calendar, page, server }) => {
  const word = 'Donaudampfschifffahrt'.repeat(10).slice(0, 200)
  await server.add(word, { start: `${SUN}T10:00`, minutes: 60 })
  await server.add(`${word}2`)
  await calendar.open()
  const isWide = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.wd, .side, .page, .agenda, .fcbox')]
        .filter(el => el.scrollWidth > el.clientWidth + 1)
        .map(el => el.className),
    )
  expect(await isWide()).toEqual([])
  await calendar.tab('Tasks')
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: 'Without a day' }).click()
  await expect(page.locator('.tasks')).toContainText([word])
  expect(await isWide()).toEqual([])
})

test('only emoji is a name', async ({ calendar, page, server }) => {
  const name = '🎹🎶 🇬🇷'
  await calendar.open()
  await calendar.write(`${name} saturday 18:00`)
  await page.keyboard.press('Enter')
  await expect(calendar.block(name)).toBeVisible()
  expect(await server.times(name)).toEqual([`${SAT} 18:00 to 18:30`])
})

test('an emoji of some parts stays one emoji', async ({ server }) => {
  const family = '👩‍👩‍👧‍👦'
  const id = await server.add(`Picnic ${family}`)
  expect((await server.item(id)).title).toBe(`Picnic ${family}`)
})

test('only spaces is no name: nothing is saved, and the form waits for a name', async ({ calendar, page, server }) => {
  const before = await server.tasks({ state: 'all' })
  await calendar.open()
  await calendar.newForm()
  await page.keyboard.type('   ')
  await calendar.add()
  await expect(calendar.title).toBeFocused()
  expect(await server.tasks({ state: 'all' })).toEqual(before)
})

test('to take away the name of a task saves nothing', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.edit('Dentist')
  await calendar.title.fill('   ')
  await calendar.save()
  await expect(calendar.title).toBeFocused()
  expect(await server.blocks('Dentist')).toHaveLength(1)
})

test('words of HTML and quotes are only text in each view, in the message and in the search', async ({
  calendar,
  page,
  server,
}) => {
  const name = `<b>Bold</b> & "quotes" 'single' \\ %20`
  await calendar.open()
  await calendar.write(`${name} saturday 18:00`)
  await page.keyboard.press('Enter')
  await calendar.expectMessage(`Added: ${name}`)
  await expect(calendar.block(name)).toBeVisible()
  expect(await server.blocks(name)).toHaveLength(1)
  await calendar.view('Agenda')
  await expect(page.locator('.agenda')).toContainText(name)
  await page.keyboard.press('/')
  await page.getByRole('searchbox', { name: 'Search' }).fill('"quotes"')
  await expect(page.locator('.tasks .entry')).toContainText([name])
  await expect(page.locator('.wd b', { hasText: /^Bold$/ })).toHaveCount(0)
})

test('text from right to left stands from right to left, and the time beside it stays readable', async ({
  calendar,
  page,
  server,
}) => {
  const name = 'פגישה עם דנה'
  await calendar.open()
  await calendar.write(`${name} saturday 18:00`)
  await page.keyboard.press('Enter')
  const block = calendar.block(name)
  await expect(block).toBeVisible()
  expect(await server.times(name)).toEqual([`${SAT} 18:00 to 18:30`])
  const first = await block.locator('.tt').evaluate(title => {
    const range = document.createRange()
    const text = document.createTreeWalker(title, NodeFilter.SHOW_TEXT).nextNode()
    const left = from => {
      range.setStart(text, from)
      range.setEnd(text, from + 1)
      return range.getBoundingClientRect().x
    }
    return left(0) > left(3)
  })
  expect(first, 'the first letter is at the right').toBe(true)
  await block.locator('.tt').click()
  await expect(calendar.title).toHaveValue(name)
})

test('a list, a place and a habit with odd names', async ({ calendar, page, server }) => {
  const name = `<i>O'Brien</i> & Söhne 🎹`
  await server.api('PUT', '/simple/list', { name, color: 'red' })
  await server.api('PUT', '/simple/place', { name, color: 'blue' })
  await server.api('PUT', '/habit', {
    name,
    color: 'teal',
    minutes: 30,
    time: '18:00',
    goal: { kind: 'days', days: [5] },
  })
  await calendar.open()
  await expect(calendar.block(name, { day: SAT })).toBeVisible()
  await calendar.dayHead(SUN).click()
  await calendar.window.getByRole('radio', { name }).click()
  await expect(calendar.dayHead(SUN)).toContainText(name)
  await calendar.tab('Tasks')
  await expect(page.getByRole('navigation', { name: 'Lists' })).toContainText(name)
})
