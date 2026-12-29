import { middle } from '../browser/calendar.js'
import { dayAfter } from '../browser/server.js'
import { API, AWAY, expect, PHONE, test } from './fixtures.js'

// The page inside the page of Hermes: the styles of Hermes must not change it, and nothing may lie over it.

/** Class names that Hermes has too. "ring" is known: the style takes its shadow away. "grow" does nothing to a picture. */
function sameNames() {
  const ours = new Set([...document.querySelectorAll('.wd, .wd *')].flatMap(el => [...el.classList]))
  const found = new Set()
  const walk = rules => {
    for (const rule of rules) {
      const name = /^\.([\w-]+)$/.exec(rule.selectorText || '')?.[1]
      if (!['ring', 'grow'].includes(name) && ours.has(name)) found.add(name)
      if (rule.cssRules) walk(rule.cssRules)
    }
  }
  for (const sheet of document.styleSheets) {
    const isOurs = sheet.ownerNode?.textContent.includes('.wd .ev')
    if (!isOurs) walk(sheet.cssRules)
  }
  return [...found]
}

const roundRings = rings =>
  rings.every(ring => ring.offsetWidth === ring.offsetHeight && getComputedStyle(ring).boxShadow === 'none')

/** Hermes makes each picture a line of its own ("svg { display: block }"). */
const inTheirLine = icons =>
  icons.every(icon => {
    const isLine = getComputedStyle(icon).display === 'block'
    return !icon.checkVisibility() || !isLine || /flex|grid/.test(getComputedStyle(icon.parentElement).display)
  })

const isOnTop = grid => {
  const { x, y, width, height } = grid.getBoundingClientRect()
  return grid.contains(document.elementFromPoint(x + width / 2, y + height / 2))
}

function hermesChangesNothing() {
  test('the styles of Hermes change nothing, and nothing covers the calendar', async ({ calendar, page }) => {
    await calendar.open()
    expect(await page.locator('.wd .ring').evaluateAll(roundRings)).toBe(true)
    expect(await page.locator('.wd .ic').evaluateAll(inTheirLine)).toBe(true)
    expect(await page.evaluate(sameNames)).toEqual([])
    expect(await calendar.grid.evaluate(isOnTop)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

  test('the windows and the other pages do not have its names', async ({ calendar, page, today }) => {
    await calendar.open()
    for (const block of [calendar.block('Dentist'), calendar.frame('Write the novel', today)]) {
      await calendar.clickTitle(block)
      await expect(calendar.window).toBeVisible()
      expect(await page.evaluate(sameNames)).toEqual([])
      await calendar.closeWindow()
    }
    for (const tab of ['Tasks', 'Habits', 'Focus', 'Numbers']) {
      await calendar.tab(tab)
      expect(await page.evaluate(sameNames), tab).toEqual([])
    }
  })

  test('the title is there, and the menu "More" opens on the screen', async ({ calendar, page }) => {
    await calendar.open()
    // A look of Hermes can hide the title of a page. Then the buttons go to the left, and the menu opens outside.
    expect((await page.locator('.wd h1').boundingBox()).width).toBeGreaterThan(40)
    await page.locator('.wd .bar').getByRole('button', { name: 'More', exact: true }).click()
    await expect(page.locator('.wd [role=menu]')).toBeInViewport({ ratio: 1 })
  })
}

for (const [size, device] of Object.entries({ laptop: {}, phone: PHONE })) {
  for (const colorScheme of ['light', 'dark']) {
    test.describe(`${size}, ${colorScheme}`, () => {
      test.use({ ...device, colorScheme })
      hermesChangesNothing()
    })
  }
}

test('a long answer is packed', async ({ context }) => {
  const answer = await context.request.get(`${API}/range?from=2026-01-01&to=2026-02-12`)
  expect(answer.headers()['content-encoding']).toBe('gzip')
  expect((await answer.json()).start).toBe('2026-01-01')
})

test('pull a task to another hour, and take it back', async ({ backend, calendar, today }) => {
  const start = async () => (await backend.task('Dentist')).start
  const before = await start()
  await calendar.open()
  await calendar.scrollTo('12:00')
  await calendar.pullTo(calendar.block('Dentist'), today, '17:15')
  await calendar.expectMessage('17:15')
  expect(await start()).toBe(`${today}T17:15`)
  await calendar.undo()
  await calendar.expectMessage('Undone')
  expect(await start()).toBe(before)
})

const partsOf = async (backend, day) => {
  const { places } = await backend.call('GET', `/range?from=${day}&to=${dayAfter(day)}`)
  return places[day].parts
}

const idOf = async (backend, name) => {
  const { places } = await backend.call('GET', '/start')
  return places.find(place => place.name === name).id
}

test('pull a place from the side onto a day, and take it back', async ({ backend, calendar, today }) => {
  const before = await partsOf(backend, today)
  await calendar.open()
  const chip = middle(await calendar.placeToTake('Studio').boundingBox())
  await calendar.pull(chip, middle(await calendar.dayHead(today).boundingBox()))
  await calendar.expectMessage('Studio: ')
  expect(await partsOf(backend, today)).toEqual([['00:00', await idOf(backend, 'Studio')]])
  await calendar.undo()
  await calendar.expectMessage('Undone')
  expect(await partsOf(backend, today)).toEqual(before)
})

test('the feed needs its own server, and the settings say so', async ({ backend, calendar }) => {
  await calendar.open()
  await calendar.settings('Feed and layers')
  await expect(calendar.window).toContainText('In Hermes this needs the small feed server: see docs/settings.md')
  await backend.call('PUT', '/feed', { on: false })
})

for (const [why, answer] of Object.entries(AWAY)) {
  test(`${why}: the words of the message are for a person`, async ({ calendar, page, problems }) => {
    await calendar.open()
    await calendar.edit('Dentist')
    await calendar.time.fill('16:05')
    problems.expect(/./)
    await page.route(`**${API}/**`, answer)
    await calendar.save()
    await expect(page.locator('.wd')).toContainText('No connection to Hermes.')
    await expect(page.locator('.wd')).not.toContainText(/api|50\d|gateway/)
  })
}

/** Hermes keeps the calendar, only hidden, until the other page is loaded. So wait until it is gone. */
async function goAwayAndComeBack(calendar) {
  await calendar.goToPage('Library')
  await expect(calendar.grid).toHaveCount(0)
  await calendar.goToPage('Calendar')
  await calendar.settled()
}

test('another page of Hermes and back: the calendar is there again', async ({ calendar }) => {
  await calendar.open()
  await goAwayAndComeBack(calendar)
  await expect(calendar.block('Dentist')).toBeVisible()
})

test('another page of Hermes and back: the words in the open form are still there', async ({ calendar }) => {
  await calendar.open()
  await calendar.write('Order the stage lights')
  await goAwayAndComeBack(calendar)
  await expect(calendar.title).toHaveValue('Order the stage lights')
})

async function openTheTime(calendar) {
  await calendar.open()
  await calendar.edit('Review the contract')
  await calendar.time.click()
  const lists = calendar.window.locator('.wheels').getByRole('listbox')
  await expect(lists).toHaveCount(2)
  const sizes = await lists.evaluateAll(all =>
    all.map(({ offsetWidth, offsetHeight, firstElementChild: row }) => ({
      isWide: offsetWidth >= 44,
      hasRoom: row.offsetHeight >= 28 && offsetHeight > 3 * row.offsetHeight,
    })),
  )
  expect(sizes).toEqual(Array(2).fill({ isWide: true, hasRoom: true }))
}

test('the lists for the time have their form, and 14:37 is saved as it is', async ({ backend, calendar, page }) => {
  await openTheTime(calendar)
  await calendar.time.fill('14:37')
  await page.keyboard.press('Enter')
  await calendar.save()
  await calendar.expectMessage('Saved: Review the contract')
  expect((await backend.task('Review the contract')).start).toMatch(/T14:37$/)
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('a finger turns the list of the minutes, and this time is saved', async ({ backend, calendar }) => {
    await openTheTime(calendar)
    const before = await calendar.time.inputValue()
    const minutes = middle(await calendar.window.getByRole('listbox', { name: 'Minute' }).boundingBox())
    await calendar.finger.swipe(minutes, { x: minutes.x, y: minutes.y - 3 * 44 - 14 })
    await expect(calendar.time).not.toHaveValue(before)
    const seen = await calendar.time.inputValue()
    expect(seen).not.toMatch(/:(00|15|30|45)$/)
    await calendar.save()
    await calendar.expectMessage('Saved: Review the contract')
    expect((await backend.task('Review the contract')).start.slice(11)).toBe(seen)
  })

  test('touch a place, the first day and the last day: a trip', async ({ backend, calendar, page, today }) => {
    const last = dayAfter(dayAfter(today))
    const touch = async day => {
      const { x, y, width, height } = await calendar.cell(day).boundingBox()
      await page.touchscreen.tap(x + width / 2, y + height - 9)
    }
    await calendar.open()
    await calendar.view('Month')
    await calendar.openPlaces()
    await calendar.placeToTake('Studio').tap()
    await touch(today)
    await touch(last)
    await calendar.expectMessage('Studio: ')
    const { stays } = await backend.call('GET', '/places')
    const trip = stays.find(stay => stay.first === today && stay.last === last)
    expect(trip?.place).toBe(await idOf(backend, 'Studio'))
    await backend.call('POST', `/stay/${trip.id}/remove`)
  })
})
