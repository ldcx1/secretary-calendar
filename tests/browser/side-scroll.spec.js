// The days stand on a long strip beside each other. It scrolls to the side, and it stops at the edge of a day.
import { middle } from './calendar.js'
import { dayAfter, expect, FRI, MON, SAT, SUN, test, TODAY, TUE, WED } from './fixtures.js'

const A_STEP_TAKES = 12 // milliseconds

/** Two fingers on a trackpad: many small steps, and never quite straight. They do not wait for the page. */
const twoFingers = async (calendar, { x, y }, steps = 20) => {
  const { page } = calendar
  const { left, right, top, bottom } = await calendar.hoursArea()
  await page.mouse.move((left + right) / 2, (top + bottom) / 2)
  const sent = []
  for (let step = 0; step < steps; step++) {
    sent.push(page.mouse.wheel(x / steps, y / steps))
    await new Promise(resolve => setTimeout(resolve, A_STEP_TAKES))
  }
  await Promise.all(sent)
}

const widthOfDay = async (calendar, day = TODAY) => (await calendar.column(day).boundingBox()).width
const topOfHours = calendar => calendar.scroller.evaluate(el => el.scrollTop)
const lanesInThePage = calendar => calendar.grid.locator('.ln').count()

test('two fingers scroll through the days, and the strip stops at the edge of a day', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.expectFirstDay(MON)
  const top = await topOfHours(calendar)
  const width = await widthOfDay(calendar)

  await twoFingers(calendar, { x: width * 1.7, y: 20 })
  await calendar.expectFirstDay(WED)
  expect(await calendar.days()).toHaveLength(7)
  await expect(page.locator('.bar h1, .bar h2').first()).toContainText('23–29 Dec')
  expect(await topOfHours(calendar), 'the hours stay where they are').toBe(top)

  await twoFingers(calendar, { x: -width * 3.6, y: -20 })
  await calendar.expectFirstDay(dayAfter(MON, -2))
  await expect(page.locator('.bar h1, .bar h2').first()).toContainText('19–25 Dec')
})

test('two fingers that go up and down never move the days', async ({ calendar }) => {
  await calendar.open()
  await calendar.scrollTo('08:00')
  const top = await topOfHours(calendar)
  await twoFingers(calendar, { x: 90, y: 300 })
  expect(await topOfHours(calendar)).toBeGreaterThan(top + 200)
  await calendar.expectFirstDay(MON)
})

test('the strip never goes back while two quick fingers go on', async ({ calendar }) => {
  await calendar.open()
  const wayBack = await calendar.scroller.evaluateHandle(scroller => {
    const way = { most: 0 }
    let last = scroller.scrollLeft
    scroller.addEventListener('scroll', () => {
      way.most = Math.max(way.most, last - scroller.scrollLeft)
      last = scroller.scrollLeft
    })
    return way
  })
  await twoFingers(calendar, { x: (await widthOfDay(calendar)) * 50.6, y: 0 }, 90)
  await calendar.expectFirstDay(dayAfter(MON, 51))
  expect(await wayBack.evaluate(way => way.most)).toBeLessThan(1)
})

test('a small push goes back, and the hours are where they were', async ({ calendar }) => {
  await calendar.open()
  await twoFingers(calendar, { x: 30, y: 0 }, 5)
  await calendar.expectFirstDay(MON)
})

test('Shift and the wheel of a mouse go one day further with each notch', async ({ calendar, page }) => {
  await calendar.open()
  const point = await calendar.slot(TODAY, '12:00')
  await page.mouse.move(point.x, point.y)
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, 120)
  await calendar.expectFirstDay(TUE)
  await page.mouse.wheel(0, 120)
  await page.mouse.wheel(0, 120)
  await calendar.expectFirstDay(TODAY)
  await page.mouse.wheel(0, -120)
  await page.keyboard.up('Shift')
  await calendar.expectFirstDay(WED)
})

test('the arrows go one day, Shift and an arrow go one week, and "Today" comes back', async ({ calendar, page }) => {
  await calendar.open()
  await page.keyboard.press('ArrowRight')
  await calendar.expectFirstDay(TUE)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await calendar.expectFirstDay(TODAY)
  await page.keyboard.press('Shift+ArrowRight')
  await calendar.expectFirstDay(dayAfter(MON, 7))
  await calendar.button('Today', { exact: true }).click()
  await calendar.expectFirstDay(MON)
  await page.keyboard.press('ArrowLeft')
  await calendar.expectFirstDay(dayAfter(MON, -1))
  await page.keyboard.press('t')
  await calendar.expectFirstDay(MON)
})

test('a work week goes from Friday to Monday, and one day goes to the next one', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.view('Work week')
  await calendar.expectFirstDay(MON)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => calendar.days()).toEqual([TUE, WED, TODAY, FRI, dayAfter(MON, 7)])
  await calendar.view('Day')
  const [day] = await calendar.days()
  await page.keyboard.press('ArrowRight')
  await calendar.expectFirstDay(dayAfter(day))
  expect(await calendar.days()).toHaveLength(1)
})

test('the days beside the page have their things before you come there', async ({ calendar, page, server }) => {
  const next = dayAfter(TODAY, 7)
  await server.add('Water the lemon tree', { start: `${next}T11:00`, minutes: 60 })
  await calendar.open()
  await expect(calendar.block('Water the lemon tree', { day: next })).toHaveCount(1)
  await page.route('**/api/range*', () => {}) // From here on the server gives no answer.
  for (let step = 0; step < 6; step++) await page.keyboard.press('ArrowRight')
  await calendar.expectFirstDay(SUN)
  await expect(calendar.seen(calendar.block('Water the lemon tree', { day: next }))).toBeVisible()
})

test('after a long way the page has only the days near the ones that you see', async ({ calendar, page, server }) => {
  const far = dayAfter(MON, 70)
  await server.add('Water the lemon tree', { start: `${far}T11:00`, minutes: 60 })
  await calendar.open()
  const before = await lanesInThePage(calendar)
  const width = await widthOfDay(calendar)
  const isThere = async () => {
    await twoFingers(calendar, { x: width * 5, y: 0 }, 8)
    return (await calendar.days())[0] > far
  }
  await expect.poll(isThere, { timeout: 25_000, intervals: [0] }).toBe(true)
  await twoFingers(calendar, { x: -width * 3, y: 0 }, 8)
  await expect.poll(() => calendar.offTheEdge()).toBeLessThan(0.5)
  expect(await lanesInThePage(calendar)).toBe(before)
  expect(before).toBeLessThanOrEqual(21)
  await expect(calendar.block('Water the lemon tree', { day: far })).toBeVisible()
  await page.keyboard.press('t')
  await calendar.expectFirstDay(MON)
})

test('the days have no end: the strip begins again before it is used up', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.scroller.evaluate(scroller => (scroller.scrollLeft = 0))
  await expect.poll(async () => (await calendar.days())[0] < dayAfter(MON, -390)).toBe(true)
  await expect.poll(() => calendar.offTheEdge()).toBeLessThan(0.5)
  const [first] = await calendar.days()
  await page.keyboard.press('ArrowLeft')
  await calendar.expectFirstDay(dayAfter(first, -1))
  await twoFingers(calendar, { x: -(await widthOfDay(calendar, dayAfter(first))) * 2.7, y: 0 })
  await calendar.expectFirstDay(dayAfter(first, -4))
})

test(
  'a thing of some days shows its name while its first day is beside the page',
  { tag: '@everywhere' },
  async ({ calendar, server }) => {
    await server.add('Holiday by the sea', { start: dayAfter(MON, -6), end: dayAfter(MON, 14), all_day: true })
    await calendar.open()
    const { left, right } = await calendar.hoursArea()
    const name = await calendar.block('Holiday by the sea').locator('.tt').boundingBox()
    expect(name.x).toBeGreaterThan(left)
    expect(name.x + name.width).toBeLessThan(right)
  },
)

test('on its last day a thing keeps its height, and its name has the room of one day', async ({
  calendar,
  page,
  server,
}) => {
  await server.add('Our holiday in the small house by the sea', { start: MON, end: dayAfter(TUE), all_day: true })
  await calendar.open()
  const name = calendar.block('Our holiday in the small house by the sea').locator('.tt')
  const before = await name.boundingBox()
  await page.keyboard.press('ArrowRight')
  await calendar.expectFirstDay(TUE)
  const day = await calendar.column(TUE).boundingBox()
  await expect.poll(async () => (await name.boundingBox()).width).toBeLessThan(day.width)
  const after = await name.boundingBox()
  expect(after.x).toBeGreaterThan(day.x)
  expect(after.x + after.width).toBeLessThan(day.x + day.width)
  expect(after.height).toBe(before.height)
})

test('a head stays above its day while the strip moves', async ({ calendar, page }) => {
  await calendar.open()
  await page.keyboard.press('Shift+ArrowRight')
  const most = await calendar.grid.evaluate(async grid => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    const lefts = selector => [...grid.querySelectorAll(selector)].map(part => part.getBoundingClientRect().left)
    let distance = 0
    for (let count = 0; count < 30; count++) {
      await frame()
      const [heads, lanes] = [lefts('.hd'), lefts('.ln')]
      distance = Math.max(distance, ...heads.map((left, n) => Math.abs(left - lanes[n])))
    }
    return distance
  })
  expect(most).toBeLessThan(0.02)
})

test('Tab does not go to a thing on a day that you do not see', async ({ calendar, page }) => {
  await calendar.open()
  const outside = []
  for (let presses = 0; presses < 60; presses++) {
    await page.keyboard.press('Tab')
    const place = await page.evaluate(() => {
      const { left, right } = document.activeElement.getBoundingClientRect()
      const isInGrid = !!document.activeElement.closest('.fcbox')
      return { isInGrid, isOnPage: left >= 0 && right <= innerWidth }
    })
    if (place.isInGrid && !place.isOnPage) outside.push(presses)
  }
  expect(outside).toEqual([])
  await calendar.expectFirstDay(MON)
})

test.describe('a person who wants less movement', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('the days are there at once', async ({ calendar, page }) => {
    await calendar.open()
    await page.keyboard.press('Shift+ArrowRight')
    await calendar.nextDrawing()
    expect((await calendar.days())[0]).toBe(dayAfter(MON, 7))
    expect(await calendar.offTheEdge()).toBeLessThan(0.5)
  })
})

test.describe('a pull to the edge of the page brings the next day', () => {
  /** Pull to the right edge, and wait there until this day is the last one. */
  const pullOverTheEdge = async (calendar, from, y, last) => {
    const { left, right } = await calendar.hoursArea()
    await calendar.pull(from, { x: right - 6, y }, { letGo: false })
    await expect.poll(async () => (await calendar.days()).at(-1) >= last, { timeout: 10_000 }).toBe(true)
    await calendar.page.mouse.move((left + right) / 2, y, { steps: 4 })
    await expect.poll(() => calendar.offTheEdge()).toBeLessThan(0.5)
  }

  test('a task', async ({ calendar, page, server }) => {
    await calendar.open()
    const last = dayAfter(SUN, 2)
    const from = await calendar.grip(calendar.block('Order paint samples'))
    const { y } = await calendar.slot(FRI, '13:00')
    await pullOverTheEdge(calendar, from, y + from.above - 2, last)
    const to = await calendar.slot(last, '13:00')
    await page.mouse.move(to.x, to.y + from.above - 2, { steps: 4 })
    await page.mouse.up()
    await calendar.expectMessage('Order paint samples')
    expect(await server.times('Order paint samples', MON, dayAfter(SUN, 8))).toEqual([`${last} 13:00 to 13:30`])
  })

  test('the head of a frame', async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.scrollTo('08:30')
    const from = middle(await calendar.frame('Job', WED).locator('.tt').boundingBox())
    await pullOverTheEdge(calendar, from, from.y, dayAfter(SUN))
    const to = middle(await calendar.column(SUN).boundingBox())
    await page.mouse.move(to.x, from.y, { steps: 4 })
    await page.mouse.up()
    await calendar.expectMessage('Only on this day')
    expect((await server.times('Job')).at(-1)).toBe(`${SUN} 09:30 to 17:00`)
  })

  test('a thing of a whole day, after the hours have scrolled', async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.scrollTo('12:00')
    const from = await calendar.grip(calendar.block('Call the printer'))
    await pullOverTheEdge(calendar, from, from.y, dayAfter(SUN))
    const to = middle(await calendar.column(SUN).boundingBox())
    await page.mouse.move(to.x, from.y, { steps: 4 })
    await page.mouse.up()
    await calendar.expectMessage('Call the printer')
    expect((await server.blocks('Call the printer')).map(block => block.start)).toEqual([SUN])
  })

  test('what only goes past the edge moves no day', async ({ calendar, page }) => {
    await calendar.open()
    const from = await calendar.grip(calendar.block('Order paint samples'))
    const { right } = await calendar.hoursArea()
    const { y } = await calendar.slot(SAT, '13:00')
    await calendar.pull(from, { x: right - 6, y }, { letGo: false })
    await page.mouse.move(right + 200, y, { steps: 5 })
    await page.waitForTimeout(900)
    expect((await calendar.days())[0]).toBe(MON)
    await page.mouse.move(from.x, from.y, { steps: 5 })
    await page.mouse.up()
  })
})

test('a thing from the panel goes into the room of a whole day, also after the hours scrolled on the way', async ({
  calendar,
  page,
  server,
}) => {
  await server.add('Buy stamps')
  await calendar.open()
  await calendar.scrollTo('08:00')
  const { left, bottom } = await calendar.hoursArea()
  const from = await calendar.grip(calendar.waitingInPanel('Buy stamps'))
  const top = await topOfHours(calendar)
  await calendar.pull(from, await calendar.slot(TODAY, '10:00'), { letGo: false })
  await page.mouse.move(left + 200, bottom - 10, { steps: 4 })
  await expect.poll(() => topOfHours(calendar)).toBeGreaterThan(top + 100)
  const room = middle(await calendar.grid.locator(`.cl[data-date="${SUN}"]`).boundingBox())
  await page.mouse.move(room.x, room.y, { steps: 6 })
  await page.mouse.up()
  await calendar.expectMessage('Buy stamps')
  expect((await server.blocks('Buy stamps')).map(block => block.start)).toEqual([SUN])
})

test('after a month the days scroll again, and the hours are where they were', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.scrollTo('12:00')
  const top = await topOfHours(calendar)
  await page.keyboard.press('m')
  await expect(calendar.grid.locator('.ln')).toHaveCount(0)
  await page.keyboard.press('w')
  await calendar.settled()
  expect(await topOfHours(calendar)).toBe(top)
  await page.keyboard.press('ArrowRight')
  await calendar.expectFirstDay(TUE)
})

test('Hermes hides the page and shows it again', { tag: '@everywhere' }, async ({ calendar, page }) => {
  await calendar.open()
  const first = calendar.phone ? FRI : TUE
  await page.keyboard.press('ArrowRight')
  await calendar.expectFirstDay(first)
  await calendar.scrollTo('13:00')
  const top = await topOfHours(calendar)
  const setDisplay = display =>
    page.locator('.wd').evaluate((el, value) => {
      el.parentElement.style.display = value
    }, display)
  await setDisplay('none')
  await expect(calendar.grid).toBeHidden()
  await setDisplay('')
  await calendar.expectFirstDay(first)
  expect(await topOfHours(calendar)).toBe(top)
})

test.describe('with a finger', { tag: '@phone' }, () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName === 'webkit', 'Playwright has no real touches in WebKit: events of a test do not scroll')
  })

  test('a swipe to the side goes to the next day and stops at its edge', async ({ calendar }) => {
    await calendar.open()
    await calendar.view('3 days')
    await calendar.settled()
    const [first] = await calendar.days()
    const top = await topOfHours(calendar)
    const at = middle(await calendar.column(first).boundingBox())
    const { right, top: high, bottom } = await calendar.hoursArea()
    const y = (high + bottom) / 2
    await calendar.finger.swipe({ x: right - 20, y }, { x: at.x, y: y + 12 })
    await expect.poll(async () => (await calendar.days())[0] > first).toBe(true)
    await expect.poll(() => calendar.offTheEdge()).toBeLessThan(0.5)
    expect(await topOfHours(calendar)).toBe(top)
    await expect.poll(() => calendar.days()).toHaveLength(3)
  })

  test('a swipe up scrolls the hours, and the days stay', async ({ calendar }) => {
    await calendar.open()
    await calendar.scrollTo('08:00')
    const days = await calendar.days()
    const top = await topOfHours(calendar)
    const { left, top: high, bottom } = await calendar.hoursArea()
    await calendar.finger.swipe({ x: left + 90, y: bottom - 160 }, { x: left + 70, y: high + 40 })
    await expect.poll(() => topOfHours(calendar)).toBeGreaterThan(top + 60)
    expect(await calendar.days()).toEqual(days)
    expect(await calendar.offTheEdge()).toBeLessThan(0.5)
  })

  test('a quick swipe up is never quite straight, and the days stay', async ({ calendar, page }) => {
    await calendar.open()
    const days = await calendar.days()
    const { left, top: high, bottom } = await calendar.hoursArea()
    for (const aside of [25, -25]) {
      await calendar.scrollTo('08:00')
      const from = { x: left + 150, y: bottom - 160 }
      await calendar.finger.flick(from, { x: from.x + aside, y: high + 60 })
      await page.waitForTimeout(800)
      expect(await calendar.days()).toEqual(days)
    }
  })

  test('new data come while a finger is down, and the strip stops at the edge of a day', async ({
    calendar,
    page,
    server,
  }) => {
    await calendar.open()
    const from = middle(await calendar.block('The studio').boundingBox())
    await calendar.finger.down(from)
    await server.add('Water the lemon tree', { start: `${TODAY}T18:00`, minutes: 60 })
    await calendar.comeBack()
    await expect(calendar.block('Water the lemon tree')).toHaveCount(1)
    await calendar.finger.move(from, { x: from.x - 60, y: from.y + 5 })
    await page.waitForTimeout(400)
    expect(await calendar.offTheEdge(), 'the strip waits for the finger').toBeGreaterThan(20)
    await calendar.finger.up()
    await expect.poll(() => calendar.offTheEdge()).toBeLessThan(0.5)
  })

  test('a swipe on the head of a frame goes to another day, or through the hours', async ({ calendar, page }) => {
    await calendar.open()
    const { left, right, bottom } = await calendar.hoursArea()
    await calendar.finger.swipe({ x: left + 40, y: bottom - 160 }, { x: right - 40, y: bottom - 160 })
    await calendar.expectFirstDay(WED)
    await calendar.scrollTo('06:00')
    const head = middle(await calendar.frame('Job', WED).locator('.tt').boundingBox())
    await calendar.finger.flick(head, { x: head.x - 40, y: head.y - 300 })
    await page.waitForTimeout(800)
    expect((await calendar.days())[0]).toBe(WED)

    await calendar.scrollTo('06:00')
    await calendar.finger.swipe(head, { x: head.x + 220, y: head.y + 12 })
    await calendar.expectFirstDay(TUE)
  })
})
