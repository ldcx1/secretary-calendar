import { dayAfter, expect, test, TODAY } from './fixtures.js'

const title = page => page.getByRole('heading', { level: 1 })

test.describe('the night when the clock goes back', () => {
  test.use({ now: '2026-10-24T22:00', sample: false })
  const NIGHT = '2026-10-25'

  test('a task over the hour that comes twice keeps the hours that you wrote', async ({ calendar, page, server }) => {
    await server.add('Bread', { start: '2026-10-24T20:00', minutes: 120 })
    await calendar.open()
    await calendar.write('Watch the stars tomorrow 2:30')
    await calendar.length.fill('2 h')
    await page.keyboard.press('Enter')
    const [stars, bread] = [calendar.block('Watch the stars'), calendar.block('Bread')]
    await expect(stars).toContainText('02:30–04:30')
    expect(await server.times('Watch the stars', NIGHT, '2026-10-27')).toEqual([`${NIGHT} 02:30 to 04:30`])
    const [ofStars, ofBread] = [await stars.boundingBox(), await bread.boundingBox()]
    expect(Math.abs(ofStars.height - ofBread.height), 'two hours are as high as on another day').toBeLessThanOrEqual(1)
  })
})

test.describe('the night when the clock goes forward', () => {
  test.use({ now: '2027-03-27T10:20', sample: false })
  const NIGHT = '2027-03-28'

  test('a task pulled into the hour that does not exist gets the hour after it, and the page says which', async ({
    calendar,
    server,
  }) => {
    await server.add('Watch the stars', { start: '2027-03-27T05:00', minutes: 60 })
    await calendar.open()
    await calendar.scrollTo('01:00')
    await calendar.pullTo(calendar.block('Watch the stars'), NIGHT, '03:15')
    await calendar.expectMessage('Watch the stars')
    expect(await server.times('Watch the stars', NIGHT, '2027-03-29')).toEqual([`${NIGHT} 04:15 to 05:15`])
    await expect(calendar.block('Watch the stars')).toHaveAccessibleName(/04:15 to 05:15/)
    await calendar.expectMessage('04:15')
  })

  test('a task over this night ends at the hour that you wrote', async ({ calendar, page, server }) => {
    await calendar.openEmpty()
    await calendar.write('Night train 23:00')
    await calendar.length.fill('8 h')
    await page.keyboard.press('Enter')
    await expect(calendar.block('Night train').first()).toBeVisible()
    expect(await server.times('Night train', '2027-03-27', NIGHT)).toEqual([`2027-03-27 23:00 to ${NIGHT} 07:00`])
  })
})

test.describe('a browser on the other side of the world', () => {
  test.use({ timezoneId: 'Pacific/Auckland' })

  test('it shows the day and the hour of the calendar, not its own', async ({ calendar, page, server }) => {
    await calendar.open()
    await expect(calendar.dayHead(TODAY).locator('.today')).toBeVisible()
    await expect(calendar.grid.getByText('10:20', { exact: true })).toBeVisible()
    await calendar.write('Buy stamps today 18:00')
    await page.keyboard.press('Enter')
    await expect(calendar.block('Buy stamps', { day: TODAY })).toContainText('18:00')
    expect(await server.times('Buy stamps')).toEqual([`${TODAY} 18:00 to 18:30`])
  })
})

test.describe('a browser with its own change of the clock', () => {
  test.use({ timezoneId: 'America/New_York', now: '2026-10-31T10:20', sample: false })

  test('a pull into its hour that comes twice stays where you let it go', async ({ calendar, server }) => {
    await server.add('Watch the stars', { start: '2026-10-31T05:00', minutes: 60 })
    await calendar.open()
    await calendar.scrollTo('00:00')
    await calendar.pullTo(calendar.block('Watch the stars'), '2026-11-01', '01:30')
    await calendar.expectMessage('01:30')
    expect(await server.times('Watch the stars', '2026-11-01', '2026-11-02')).toEqual(['2026-11-01 01:30 to 02:30'])
  })
})

test.describe('29 February', () => {
  test.use({ now: '2028-02-28T10:20', sample: false })
  const LEAP = '2028-02-29'

  test('"tomorrow" is the 29th, and the day after it is 1 March', async ({ calendar, page, server }) => {
    await calendar.openEmpty()
    await calendar.write('Pay the rent tomorrow 9:00')
    await page.keyboard.press('Enter')
    const rent = calendar.block('Pay the rent')
    await expect(calendar.block('Pay the rent', { day: LEAP })).toBeVisible()
    await calendar.pullTo(rent, '2028-03-01', '11:00')
    await calendar.expectMessage('Wed 1 Mar')
    expect(await server.times('Pay the rent', LEAP, '2028-03-05')).toEqual(['2028-03-01 11:00 to 11:30'])
  })

  test('each year on this day: the years without it have none, and 2032 has it again', async ({
    calendar,
    page,
    server,
  }) => {
    await calendar.openEmpty()
    await calendar.write('Look at the old pictures 29 feb 18:00 every year')
    await page.keyboard.press('Enter')
    await expect(calendar.block('Look at the old pictures', { day: LEAP })).toBeVisible()
    expect(await server.times('Look at the old pictures', '2029-02-25', '2029-03-05')).toEqual([])
    expect(await server.times('Look at the old pictures', '2032-02-25', '2032-03-05')).toEqual([
      '2032-02-29 18:00 to 18:30',
    ])
  })
})

test.describe('a birthday on 29 February, one year later', () => {
  test.use({ now: '2029-02-26T10:20', sample: false })

  test('it stands on the 28th, or on 1 March when the form says so', async ({ calendar, server }) => {
    const special = { type: 'birthday', month: 2, day: 29, year: 2000 }
    await server.add('Leo', { kind: 'special', special })
    await calendar.open()
    await expect(calendar.block('Leo', { day: '2029-02-28' })).toHaveAccessibleName(/turns 29/)
    await calendar.edit('Leo')
    await calendar.window.getByLabel('In a year without this day').selectOption({ label: '1 March' })
    await calendar.save()
    await expect(calendar.block('Leo', { day: '2029-03-01' })).toBeVisible()
    await expect(calendar.block('Leo')).toHaveCount(1)
  })
})

test.describe('the last hour of the year', () => {
  test.use({ now: '2026-12-31T23:05', sample: false })
  const NEW_YEAR = '2027-01-01'

  test('the week has two years, and "tomorrow" is in the new one', async ({ calendar, page, server }) => {
    await calendar.openEmpty()
    await expect(title(page)).toHaveText(/28 Dec\s*–\s*3 Jan 2027/)
    await calendar.write('Walk by the sea tomorrow 9:00')
    await page.keyboard.press('Enter')
    await expect(calendar.block('Walk by the sea', { day: NEW_YEAR })).toBeVisible()
    expect(await server.times('Walk by the sea', NEW_YEAR, '2027-01-02')).toEqual([`${NEW_YEAR} 09:00 to 09:30`])
    await calendar.button('Forward').click()
    await expect(title(page)).toHaveText(/4–10 Jan 2027/)
  })

  test('a party over midnight stands in both years', async ({ calendar, page, server }) => {
    await calendar.openEmpty()
    await calendar.write('Party today 23:30')
    await calendar.length.fill('3 h')
    await page.keyboard.press('Enter')
    for (const day of ['2026-12-31', NEW_YEAR]) await expect(calendar.block('Party', { day })).toBeVisible()
    expect(await server.times('Party', NEW_YEAR, dayAfter(NEW_YEAR))).toEqual([`2026-12-31 23:30 to ${NEW_YEAR} 02:30`])
  })
})
