// The mode "Places": you say where you will be, for months, weeks, days and hours. core/stays.py has the rules.
import { middle } from './calendar.js'
import { expect, FRI, test, TODAY, WED } from './fixtures.js'
import { groundOf, JAN, openJanuary, partsOf, staysOf, sweepDays } from './stays.js'

test.describe('with the mouse', () => {
  test('take a place and sweep over days: the trip is there, and one undo takes it back', async ({
    calendar,
    server,
  }) => {
    await calendar.open()
    await openJanuary(calendar)
    await calendar.placeToTake('Client').click()
    await sweepDays(calendar, `${JAN}12`, `${JAN}15`)
    await calendar.expectMessage('Client: 12 to 15 Jan 2027')
    await expect(calendar.bar('Client')).toHaveAccessibleName('Client, 12 to 15 Jan 2027')
    expect(await partsOf(server, `${JAN}14`)).toEqual(['00:00 Client'])
    await calendar.undo()
    await expect(calendar.bar('Client')).toHaveCount(0)
    await expect(calendar.panel, 'the card of the trip is closed').toContainText('Planned')
    await expect(calendar.panel.getByLabel('Last day')).toHaveCount(0)
    expect(await partsOf(server, `${JAN}14`)).toEqual(['00:00 Client', '14:00 Home'])
  })

  test('sweep first, and then touch the place', async ({ calendar, server }) => {
    await calendar.open()
    await openJanuary(calendar)
    await sweepDays(calendar, `${JAN}12`, `${JAN}13`)
    await expect(calendar.panel).toContainText('Now choose the place where you will be')
    await calendar.placeToTake('Studio').click()
    await expect(calendar.bar('Studio').first()).toBeVisible()
    expect(await partsOf(server, `${JAN}12`)).toEqual(['00:00 Studio'])
  })

  test('sweep over the same hours of three days, and make them last for three weeks', async ({ calendar, server }) => {
    await calendar.open()
    await calendar.openPlaces()
    await calendar.button('Forward', { exact: true }).click()
    await calendar.settled()
    await calendar.placeToTake('Studio').click()
    const [first, last] = ['2026-12-28', '2026-12-30']
    const from = await calendar.slot(first, '11:00')
    const { x, y } = await calendar.slot(last, '15:00')
    await calendar.pull(
      from,
      { x, y: y - 6 },
      {
        during: () => expect(calendar.grid.locator('.sweep')).toContainText('28 to 30 Dec, 11:00–15:00'),
      },
    )
    await calendar.expectMessage('Studio: 28 to 30 Dec, 11:00–15:00')
    await calendar.panel.getByRole('button', { name: '3 weeks' }).click()
    await expect(calendar.panel.getByLabel('Last day')).toHaveValue('Wed 13 Jan')
    expect(await partsOf(server, `${JAN}12`)).toEqual(['00:00 Home', '11:00 Studio', '15:00 Home'])
    expect(await partsOf(server, `${JAN}15`)).toEqual(['00:00 Home'])
  })

  test('pull a place from the panel at the side onto an hour of a day', async ({ calendar, server }) => {
    await calendar.open()
    const studio = await calendar.placeInHand('Studio')
    await calendar.pull(studio, await calendar.slot(FRI, '11:00'), {
      during: () => expect(calendar.hint).toContainText('Studio: Fri 25 Dec, 11:00–15:00'),
    })
    await calendar.expectMessage('Studio: Fri 25 Dec, 11:00–15:00')
    await expect(calendar.bar('Studio 11:00–15:00')).toBeVisible()
    expect(await partsOf(server, FRI)).toEqual(['00:00 Home', '11:00 Studio', '15:00 Home'])
  })

  test('pull a place onto the head of a day: all of this day', async ({ calendar, server }) => {
    await calendar.open()
    const studio = await calendar.placeInHand('Studio')
    await calendar.pull(studio, middle(await calendar.dayHead(FRI).boundingBox()), {
      during: () => expect(calendar.hint).toHaveText('Studio: Fri 25 Dec'),
    })
    await calendar.expectMessage('Studio: Fri 25 Dec')
    await expect(calendar.hint).toHaveCount(0)
    expect(await partsOf(server, FRI)).toEqual(['00:00 Studio'])
  })

  test('let a place go where no day is: nothing changes, and the words beside the pull go away', async ({
    calendar,
    page,
    server,
  }) => {
    await calendar.open()
    const studio = await calendar.placeInHand('Studio')
    await calendar.pull(studio, await calendar.slot(FRI, '11:00'), { letGo: false })
    await expect(calendar.hint).toContainText('Studio')
    await page.mouse.move(400, 4, { steps: 8 })
    await page.mouse.up()
    await expect(calendar.hint).toHaveCount(0)
    await expect(calendar.panel.getByRole('heading', { name: 'Coming up' })).toBeVisible()
    expect(await partsOf(server, FRI)).toEqual(['00:00 Home'])
  })

  test('pull the end of a bar: the trip is longer. Pull its middle: it is later', async ({ calendar, server }) => {
    await calendar.open()
    await openJanuary(calendar)
    const bar = calendar.bar('Porto')
    await bar.hover()
    const { x, y, width, height } = await bar.boundingBox()
    const right = { x: x + width - 3, y: y + height / 2 }
    await calendar.pull(right, { ...right, x: (await groundOf(calendar, `${JAN}10`)).x })
    await expect(bar).toHaveAccessibleName('Porto, 5 to 10 Jan 2027')
    const at = middle(await bar.boundingBox())
    const day = (await calendar.cell(`${JAN}05`).boundingBox()).width
    const color = await bar.evaluate(element => getComputedStyle(element).backgroundColor)
    await calendar.pull(
      at,
      { ...at, x: at.x - day },
      {
        during: () => expect(calendar.page.locator('.wd .ev.stay.drag').last()).toHaveCSS('background-color', color),
      },
    )
    await expect(bar).toHaveAccessibleName('Porto, 4 to 9 Jan 2027')
    const [porto] = await staysOf(server)
    expect([porto.first, porto.last]).toEqual([`${JAN}04`, `${JAN}09`])
  })

  test('one day in a trip keeps its own places. The card says so, and takes it in', async ({ calendar, server }) => {
    await calendar.open()
    await openJanuary(calendar)
    await calendar.placeToTake('Client').click()
    await sweepDays(calendar, '2026-12-28', '2026-12-31')
    await expect(calendar.panel).toContainText('On Wed 30 Dec: Home, from 13:00 Studio')
    expect(await partsOf(server, '2026-12-30')).toEqual(['00:00 Home', '13:00 Studio'])
    await calendar.panel.getByRole('button', { name: 'Use Client on this day too' }).click()
    await expect(calendar.panel).not.toContainText('On Wed 30 Dec')
    expect(await partsOf(server, '2026-12-30')).toEqual(['00:00 Client'])
  })

  test('remove a trip, and what lay below it comes back', async ({ calendar, server }) => {
    await calendar.open()
    await openJanuary(calendar)
    await calendar.bar('Porto').click()
    await calendar.panel.getByRole('button', { name: 'Remove' }).click()
    await calendar.expectMessage('Removed: Porto')
    expect(await partsOf(server, `${JAN}07`)).toEqual(['00:00 Client', '14:00 Home'])
  })

  test('other hours for some weeks become the normal week', async ({ calendar, server }) => {
    await calendar.open()
    await openJanuary(calendar)
    await calendar.bar('Studio 11:00–19:00').first().click()
    await calendar.panel.getByRole('button', { name: 'Always' }).click()
    await calendar.expectMessage('Mon to Fri from 18 January 2027: Studio 11:00–19:00')
    expect((await staysOf(server)).map(stay => stay.last)).toEqual([`${JAN}09`])
    expect(await partsOf(server, '2027-06-07')).toEqual(['00:00 Home', '11:00 Studio', '19:00 Home'])
    expect(await partsOf(server, '2027-06-05')).toEqual(['00:00 Home'])
  })

  test('Escape while the hand pulls or sweeps: all stays where it was', async ({ calendar, page, server }) => {
    const before = await staysOf(server)
    const nothingHappened = async () => {
      await page.mouse.up()
      await expect(calendar.hint).toHaveCount(0)
      await expect(calendar.panel.locator('section.card-of-places')).toHaveCount(0)
      expect(await staysOf(server)).toEqual(before)
    }
    const escape = { letGo: false, during: () => page.keyboard.press('Escape') }
    await calendar.open()
    await openJanuary(calendar)
    await calendar.pull(await calendar.placeInHand('Client'), await groundOf(calendar, `${JAN}12`), escape)
    await nothingHappened()
    await calendar.placeToTake('Client').click()
    await calendar.pull(await groundOf(calendar, `${JAN}12`), await groundOf(calendar, `${JAN}14`), escape)
    await nothingHappened()
    await calendar.view('Year')
    const day = async name => middle(await page.locator(`.year [data-date="${name}"]`).boundingBox())
    await calendar.pull(await day(`${JAN}12`), await day(`${JAN}14`), escape)
    await nothingHappened()
    await expect(calendar.placeToTake('Client'), 'the place is still in the hand').toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await calendar.pull(await day(`${JAN}12`), await day(`${JAN}14`))
    await calendar.expectMessage('Client: 12 to 14 Jan 2027')
  })

  test('a sweep over days in the month says its days beside the hand', async ({ calendar }) => {
    await calendar.open()
    await openJanuary(calendar)
    await calendar.placeToTake('Client').click()
    await calendar.pull(await groundOf(calendar, `${JAN}12`), await groundOf(calendar, `${JAN}15`), {
      during: () => expect(calendar.hint).toHaveText('Client: 12 to 15 Jan 2027'),
    })
  })

  test('a sweep can end at the last hour that you see: the page does not scroll there', async ({ calendar }) => {
    await calendar.open()
    await calendar.openPlaces()
    await calendar.settled()
    await calendar.placeToTake('Client').click()
    const { bottom } = await calendar.hoursArea()
    const scrolled = () => calendar.scroller.evaluate(box => box.scrollTop)
    const before = await scrolled()
    const from = await calendar.slot(FRI, '11:00')
    await calendar.pull(from, { ...from, y: bottom - 60 }, { letGo: false })
    await calendar.page.mouse.move(from.x, bottom - 20, { steps: 4 })
    await calendar.page.waitForTimeout(400)
    expect(await scrolled()).toBe(before)
    await calendar.page.mouse.up()
  })

  test('12 points from its end, a bar still gets longer', async ({ calendar }) => {
    await calendar.open()
    await openJanuary(calendar)
    const bar = calendar.bar('Porto')
    const { x, y, width, height } = await bar.boundingBox()
    const right = { x: x + width - 11, y: y + height / 2 }
    await calendar.pull(right, { ...right, x: (await groundOf(calendar, `${JAN}10`)).x })
    await expect(bar).toHaveAccessibleName('Porto, 5 to 10 Jan 2027')
  })

  test('an hour that you write is one change, with one message and its undo', async ({ calendar, page, server }) => {
    await calendar.open()
    await openJanuary(calendar)
    await calendar.bar('Studio 11:00–19:00').first().click()
    const changes = []
    page.on('request', request => request.method() === 'PUT' && changes.push(request.postDataJSON().hours))
    await calendar.panel.getByLabel('From this hour').focus()
    await page.keyboard.type('10:30', { delay: 40 })
    await page.keyboard.press('Tab')
    await calendar.expectMessage('Studio 10:30–19:00')
    expect(changes).toEqual([['10:30', '19:00']])
    await calendar.undo()
    await expect(calendar.panel.getByLabel('From this hour')).toHaveValue('11:00')
    expect((await staysOf(server)).some(({ hours }) => hours?.[0] === '11:00')).toBe(true)
  })

  test('the hour of a change moves with the grip in the day', async ({ calendar, server }) => {
    await calendar.open()
    await calendar.openPlaces()
    const grip = calendar.column(TODAY).locator('.edge')
    await grip.hover()
    const from = middle(await grip.boundingBox())
    await calendar.pull(from, { x: from.x, y: (await calendar.slot(TODAY, '16:00')).y - 3 })
    await calendar.expectMessage('Thu 24 Dec')
    expect(await partsOf(server, TODAY)).toEqual(['00:00 Client', '16:00 Home'])
  })

  test('a year: sweep over some weeks of the summer', async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.view('Year')
    await calendar.button('Forward', { exact: true }).click()
    await calendar.openPlaces()
    await calendar.placeToTake('Porto').click()
    const day = name => page.locator(`.year [data-date="${name}"]`)
    await calendar.pull(middle(await day('2027-08-03').boundingBox()), middle(await day('2027-08-24').boundingBox()))
    await calendar.expectMessage('Porto: 3 to 24 Aug 2027')
    await expect(day('2027-08-10')).toHaveAccessibleName(/Porto/)
    expect(await partsOf(server, '2027-08-24')).toEqual(['00:00 Porto'])
  })
})

test('only with the keyboard: a place, two days, some hours', async ({ calendar, page, server }) => {
  await calendar.open()
  await page.keyboard.press('o')
  await calendar.placeToTake('Client').focus()
  await page.keyboard.press('Enter')
  const first = calendar.panel.getByLabel('First day')
  await first.focus()
  await page.keyboard.type('12 jan')
  await page.keyboard.press('Enter')
  await calendar.panel.getByLabel('Last day').focus()
  await page.keyboard.type('15 jan')
  await page.keyboard.press('Enter')
  await calendar.panel.getByRole('button', { name: 'Only some hours of the day' }).press('Enter')
  await calendar.panel.getByRole('button', { name: 'Add', exact: true }).press('Enter')
  await calendar.expectMessage('Client: 12 to 15 Jan 2027, 09:00–17:00')
  expect(await partsOf(server, `${JAN}13`)).toEqual(['00:00 Studio', '09:00 Client', '17:00 Studio'])
  await page.keyboard.press('Escape')
  await expect(calendar.panel).toContainText('Planned')
  await page.keyboard.press('Escape')
  await expect(calendar.panel.getByRole('heading', { name: 'Places' })).not.toHaveText('Done')
  await expect(calendar.button(/^Places: /)).toHaveAttribute('aria-pressed', 'false')
})

test('write it: "home from 18 to 22 January", and a place that is new', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.openPlaces()
  const words = calendar.panel.getByLabel('Write where and when')
  await words.fill('home from 18 to 22 January')
  await expect(calendar.panel).toContainText('Home: 18 to 22 Jan 2027')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Home: 18 to 22 Jan 2027')
  expect(await partsOf(server, `${JAN}20`)).toEqual(['00:00 Home'])
  await calendar.panel.getByRole('button', { name: 'Close', exact: true }).click()
  await words.fill('Lisbon 1 to 5 March')
  await expect(calendar.panel).toContainText('Lisbon (a new place): 1 to 5 Mar 2027')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Lisbon: 1 to 5 Mar 2027')
  expect(await partsOf(server, '2027-03-03')).toEqual(['00:00 Lisbon'])
})

test('a habit that needs another place: "Skip" skips it only on these days', async ({ calendar, server }) => {
  const { places } = await server.state()
  const studio = places.find(place => place.name === 'Studio').id
  await server.api('PUT', '/habit', {
    name: 'Oil the easel',
    minutes: 15,
    time: '12:00',
    since: '2027-01-01',
    places: [studio],
  })
  await calendar.open()
  await openJanuary(calendar)
  await calendar.bar('Porto').click()
  await expect(calendar.panel).toContainText('Oil the easel needs Studio, 5 times')
  await calendar.panel.getByRole('button', { name: 'Skip Oil the easel' }).click()
  await calendar.expectMessage('Oil the easel: skipped on these days')
  await expect(calendar.panel).not.toContainText('Oil the easel needs')
  const states = async (from, to) => (await server.blocks('Oil the easel', from, to)).map(block => block.state)
  expect(await states(`${JAN}05`, `${JAN}10`)).toEqual(Array(5).fill('skipped'))
  expect(await states(`${JAN}11`, `${JAN}12`)).toEqual(['open'])
})

test('the window of a day: until another day, and all of the stay from one day of it', async ({ calendar, server }) => {
  await calendar.open()
  await calendar.dayHead(FRI).click()
  await calendar.window.getByRole('radio', { name: 'Until a day' }).click()
  await calendar.window.getByRole('radio', { name: 'Porto' }).click()
  await expect(calendar.window.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  const until = calendar.window.getByLabel('Until this day')
  await until.fill('28 dec')
  await until.press('Enter')
  await calendar.save()
  await calendar.expectMessage('Porto: 25 to 28 Dec')
  expect(await partsOf(server, '2026-12-28')).toEqual(['00:00 Porto'])
  await calendar.dayHead('2026-12-26').click()
  await expect(calendar.window).toContainText('Part of Porto, 25 to 28 Dec')
  await calendar.window.getByRole('button', { name: 'Change all of it' }).click()
  await expect(calendar.panel.getByLabel('Last day')).toHaveValue('Mon 28 Dec')
})

test('an agent proposes a trip to a new place: a bar with a dashed line, and a yes makes both', async ({
  calendar,
  server,
}) => {
  const trip = { do: 'stay', new_place: 'Lisbon', first: '2026-12-26', last: '2026-12-27', why: 'You wrote it' }
  await server.api('POST', '/proposals', { title: 'A trip', changes: [trip] })
  await calendar.open()
  await calendar.panel.getByRole('button', { name: /A trip/ }).click()
  await expect(calendar.proposal).toContainText('Lisbon (a new place)')
  await expect(calendar.bar('Lisbon')).toHaveAccessibleName('Proposal, Lisbon (a new place), 26 to 27 Dec')
  expect(await partsOf(server, '2026-12-26')).toEqual(['00:00 Home'])
  await calendar.button('Accept all').click()
  await expect(calendar.dayHead('2026-12-26')).toContainText('Lisbon')
  expect(await partsOf(server, '2026-12-27')).toEqual(['00:00 Lisbon'])
})

test(
  'with a finger: a place, the first day, the last day. The days do not move between two touches',
  {
    tag: '@phone',
  },
  async ({ calendar, page, server }) => {
    await calendar.open()
    await openJanuary(calendar)
    await calendar.placeToTake('Home').tap()
    await expect(calendar.panel).toContainText('Touch the first day')
    const day = await groundOf(calendar, `${JAN}06`)
    const last = await groundOf(calendar, `${JAN}21`)
    await page.touchscreen.tap(day.x, day.y)
    await expect(calendar.panel).toContainText('Touch the last day')
    expect(await groundOf(calendar, `${JAN}21`)).toEqual(last)
    await page.touchscreen.tap(last.x, last.y)
    await calendar.expectMessage('Home: 6 to 21 Jan 2027')
    await expect(calendar.panel.getByLabel('Last day')).toHaveValue('Thu 21 Jan')
    expect(await partsOf(server, `${JAN}18`)).toEqual(['00:00 Home'])
    expect(await partsOf(server, `${JAN}05`)).toEqual(['00:00 Porto'])
  },
)

test('hold a place, then pull it onto a day', { tag: '@phone' }, async ({ calendar, server }) => {
  const chip = () => calendar.placeInHand('Home')
  await calendar.open()
  await calendar.openPlaces()
  await calendar.pull(await chip(), middle(await calendar.dayHead(TODAY).boundingBox()))
  await calendar.expectMessage('Home: Thu 24 Dec')
  expect(await partsOf(server, TODAY)).toEqual(['00:00 Home'])
  await calendar.panel.getByRole('button', { name: 'Close', exact: true }).tap()
  await calendar.view('Month')
  await calendar.pull(await chip(), await groundOf(calendar, WED))
  await calendar.expectMessage('Home: Wed 23 Dec')
  expect(await partsOf(server, WED)).toEqual(['00:00 Home'])
})

test('with a finger: only this day, and a day with an hour', { tag: '@phone' }, async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.openPlaces()
  await calendar.placeToTake('Home').tap()
  const touch = ({ x, y }) => page.touchscreen.tap(x, y)
  await touch(await calendar.slot(TODAY, '11:00'))
  await calendar.expectMessage('Home: Thu 24 Dec, 11:00–15:00')
  expect(await partsOf(server, TODAY)).toEqual(['00:00 Client', '11:00 Home'])
  const close = calendar.panel.getByRole('button', { name: 'Close', exact: true })
  await close.tap()
  await calendar.placeToTake('Studio').tap()
  await calendar.scrollTo('10:00') // away from the message
  await touch(await calendar.slot(TODAY, '11:00')) // The grip of the first change lies here.
  await calendar.expectMessage('Studio: Thu 24 Dec, 11:00–15:00')
  expect(await partsOf(server, TODAY)).toEqual(['00:00 Client', '11:00 Studio', '15:00 Home'])
  await close.tap()
  await calendar.view('Month')
  await calendar.placeToTake('Studio').tap()
  await touch(await groundOf(calendar, FRI))
  await calendar.panel.getByRole('button', { name: 'Only this day' }).tap()
  await calendar.expectMessage('Studio: Fri 25 Dec')
  expect(await partsOf(server, FRI)).toEqual(['00:00 Studio'])
})

test(
  'the step back of a phone goes out of the card, then out of the mode',
  { tag: '@phone' },
  async ({ calendar, page }) => {
    await calendar.open()
    await openJanuary(calendar)
    await calendar.bar('Porto').tap()
    await expect(calendar.panel.getByLabel('Last day')).toHaveValue('Sat 9 Jan')
    await page.goBack()
    await expect(calendar.panel).toContainText('Planned')
    await expect(calendar.panel.getByLabel('Last day')).toHaveCount(0)
    await page.goBack()
    await expect(calendar.panel).toHaveCount(0)
    await expect(page).toHaveURL(/127\.0\.0\.1/)
  },
)

test('a click on a day without a place in the hand shows its places', async ({ calendar }) => {
  await calendar.open()
  await calendar.openPlaces()
  await calendar.dayHead(WED).click()
  await expect(calendar.panel.getByRole('heading', { name: 'Wednesday 23 December' })).toBeVisible()
  await expect(calendar.panel).toContainText('As in the normal week')
})
