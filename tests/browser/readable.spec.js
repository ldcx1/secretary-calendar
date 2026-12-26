import { expect, FRI, SAT, test, TODAY } from './fixtures.js'

const WIDTHS = [1440, 1024, 820, 720]
const FRAME = {
  color: 'teal',
  minutes: 120,
  frame: true,
  goal: { kind: 'days', days: [5] },
}

/** The words of block names that stand on two lines: a break in the middle of a word. */
const brokenWords = page =>
  page.locator('.v-time :is(.ev, .fh) .tt').evaluateAll(names =>
    names.flatMap(name => {
      const text = name.firstChild
      const words = [...text.data.matchAll(/[^\s-]+/g)]
      return words
        .filter(({ 0: word, index }) => {
          const range = document.createRange()
          range.setStart(text, index)
          range.setEnd(text, index + word.length)
          const lines = new Set([...range.getClientRects()].map(({ top }) => top))
          return lines.size > 1
        })
        .map(({ 0: word }) => `${word} in "${text.data}"`)
    }),
  )

/** Blocks that lie outside of their own day. */
const strayBlocks = page =>
  page.locator('.ln .ev').evaluateAll(blocks =>
    blocks
      .filter(block => {
        const own = block.getBoundingClientRect()
        const day = block.closest('.ln').getBoundingClientRect()
        return own.left < day.left - 1 || own.right > day.right + 1
      })
      .map(block => block.getAttribute('aria-label')),
  )

/** Frames that show only the upper half of their time. */
const cutTimes = page =>
  page.locator('.hh .tm').evaluateAll(times =>
    times
      .filter(time => time.getBoundingClientRect().height > 0)
      .filter(time => time.getBoundingClientRect().bottom > time.closest('.fh').getBoundingClientRect().bottom + 1.5)
      .map(time => time.closest('.hh').getAttribute('aria-label')),
  )

for (const width of WIDTHS) {
  test.describe(`a page of ${width} pixels`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('no word breaks in its middle, no time is cut, and each block stays in its day', async ({
      calendar,
      page,
      server,
    }) => {
      await server.add('Interview with the photographer', {
        start: `${TODAY}T11:00`,
        minutes: 60,
        kind: 'event',
      })
      await server.add('Workshop preparation', {
        start: `${TODAY}T11:00`,
        minutes: 90,
      })
      await server.add('Accessibility review', {
        start: `${FRI}T10:45`,
        minutes: 60,
        kind: 'event',
      })
      await calendar.open()
      expect(await brokenWords(page)).toEqual([])
      expect(await strayBlocks(page)).toEqual([])
      expect(await cutTimes(page)).toEqual([])
    })
  })
}

test('a name without room fades out, and the mouse shows all of it', async ({ calendar, server }) => {
  await server.add('Internationalisation', {
    start: `${TODAY}T12:00`,
    minutes: 60,
    kind: 'event',
  })
  await server.add('Second', {
    start: `${TODAY}T12:00`,
    minutes: 60,
    kind: 'event',
  })
  await calendar.open()
  const long = calendar.block('Internationalisation')
  await expect(long.locator('.tt')).toHaveClass(/\bcut\b/)
  await expect(long).toHaveAttribute('title', /^Internationalisation\n/)
  await expect(calendar.block('Second')).toHaveAttribute('title', /^(?!Second)/)
})

test('the mouse says what the small signs of a block mean', async ({ calendar }) => {
  await calendar.open()
  await expect(calendar.block('Stand-up', { day: TODAY })).toHaveAttribute('title', /Repeats/)
  await expect(calendar.block('Send the offer to the bakery')).toHaveAttribute('title', /High priority/)
})

test('a frame that begins above the visible hours still shows its name', async ({ calendar }) => {
  await calendar.open()
  await calendar.scrollTo('08:45')
  const name = calendar.frame('Write the novel', FRI).locator('.tt')
  const [hours, words] = [await calendar.scroller.boundingBox(), await name.boundingBox()]
  expect(words.y).toBeGreaterThanOrEqual(hours.y)
})

test('a full frame has its name in lines, and two things beside each other leave it free', async ({
  calendar,
  server,
}) => {
  await server.api('PUT', '/habit', {
    ...FRAME,
    name: 'Repair afternoon',
    time: '15:00',
  })
  await server.add('Fix the lamp', { start: `${SAT}T15:00`, minutes: 120 })
  await server.add('Glue the chair', { start: `${SAT}T15:00`, minutes: 120 })
  await calendar.open()
  await calendar.scrollTo('14:00')
  const { inside, onTitle } = await calendar.insideOf('Repair afternoon', SAT)
  expect(inside).toHaveLength(2)
  expect(onTitle).toEqual([])
  const name = calendar.frame('Repair afternoon', SAT).locator('.tt')
  await expect(name).toHaveCSS('writing-mode', 'horizontal-tb')
})

test('the dot of now is in front of a block that covers the line', async ({ calendar, page }) => {
  await calendar.open()
  const isInFront = await page.locator('.ln .nd').evaluate(dot => {
    dot.style.pointerEvents = 'auto'
    const box = dot.getBoundingClientRect()
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === dot
  })
  expect(isInFront).toBe(true)
})

test('new data leave the focus where it is', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.block('Dentist').press('Enter')
  await calendar.title.fill('Dentist and teeth')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Dentist and teeth')).toBeFocused()

  await calendar.dayHead(FRI).focus()
  await server.add('From another page', { start: `${FRI}T12:00`, minutes: 30 })
  await calendar.comeBack()
  await expect(calendar.block('From another page')).toBeVisible()
  await expect(calendar.dayHead(FRI)).toBeFocused()
})

test.describe('a tablet', () => {
  test.use({ viewport: { width: 820, height: 1180 } })

  test('the days have the room, and the panel opens when you want it', async ({ calendar }) => {
    await calendar.open()
    await expect(calendar.panel).toBeHidden()
    await calendar.button('Things without a time (S)').click()
    await expect(calendar.panel).toBeVisible()
  })
})

test.describe('a phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 } })

  test('the hours have more than half of the page @phone', async ({ calendar, page }) => {
    await calendar.open()
    const { height } = await calendar.scroller.boundingBox()
    expect(height).toBeGreaterThan(390 / 2)
    await page.getByLabel('View', { exact: true }).selectOption('month')
    await expect(calendar.grid.locator('.ev').first()).toBeVisible()
    for (const name of ['Tasks', 'Habits', 'Focus', 'Numbers'])
      await expect(page.getByRole('button', { name, exact: true })).toBeInViewport()
  })
})

test('the letters of the places in a month have their names below it @phone', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.view('Month')
  const key = page.getByRole('list', { name: 'Places' })
  await expect(key).toContainText('Studio')
  const letters = await page.locator('.dc .pi').allTextContents()
  const explained = await key.locator('b').allTextContents()
  expect(new Set(letters.flatMap(text => text.split('·')))).toEqual(new Set(explained))
})

test('the year: the number of today has the strong colour behind it', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.view('Year')
  const today = page.locator('.mini .today')
  await expect(today).toHaveText('24')
  await expect(today).toHaveCSS('background-image', 'none')
  await expect(today).toHaveCSS('background-color', 'rgb(109, 40, 217)')
})

test('another week: the hours move one time at most, and not up and down again', async ({ calendar, page }) => {
  await calendar.open()
  await page.evaluate(() => {
    const hours = document.querySelector('.fcbox .roll')
    window.placesOfHours = []
    const look = () => {
      const top = Math.round(hours.getBoundingClientRect().top)
      if (window.placesOfHours.at(-1) !== top) window.placesOfHours.push(top)
      requestAnimationFrame(look)
    }
    look()
  })
  await calendar.button('Forward', { exact: true }).click()
  await expect(calendar.block('Trade fair')).toBeVisible()
  await calendar.settled()
  expect((await page.evaluate(() => window.placesOfHours)).length).toBeLessThanOrEqual(2)
})

test('a page that waits for its data says so', async ({ calendar, page }) => {
  await calendar.open()
  await page.route('**/habits*', () => {})
  await calendar.tab('Habits')
  const words = () => page.locator('main').evaluate(main => getComputedStyle(main, '::before').content)
  await expect.poll(words).toContain('One moment')
})

test('a window that waits for its data says so', async ({ calendar, page }) => {
  await calendar.open()
  await page.route('**/item/*', () => {})
  await calendar.block('Dentist').locator('.tt').click()
  await expect(page.getByRole('status').filter({ hasText: 'One moment…' })).toBeVisible()
})
