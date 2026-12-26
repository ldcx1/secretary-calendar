import { expect, SAT, test, TODAY } from './fixtures.js'

test.describe('the first start takes the zone, the clock and the first day of the week from the browser', () => {
  test.use({ zone: '', sample: false })

  const setups = [
    { locale: 'de-DE', timezoneId: 'Europe/Berlin', clock: '24', first: 'Monday', noon: '14:00' },
    { locale: 'ar-EG', timezoneId: 'Africa/Cairo', clock: '12', first: 'Saturday', noon: '2 pm' },
    { locale: 'en-IN', timezoneId: 'Asia/Kolkata', clock: '12', first: 'Sunday', noon: '2 pm' },
  ]
  for (const { clock, first, noon, ...browser } of setups) {
    test.describe(browser.locale, () => {
      test.use(browser)

      test('a task stays at its hour, and the words are English', async ({ calendar, page, server }) => {
        await calendar.openEmpty()
        const words = `From your browser: ${browser.timezoneId}, ${clock} hours, the week starts on ${first}`
        await calendar.expectMessage(words)
        await calendar.write('Call the bank 14:00')
        await page.keyboard.press('Enter')
        await expect(calendar.block('Call the bank')).toHaveAccessibleName(new RegExp(`Call the bank, ${noon} to`))
        const [when] = await server.times('Call the bank', '2026-12-20', '2027-01-20')
        expect(when).toMatch(/ 14:00 to 14:30$/)
        const heads = await calendar.grid.getByRole('button', { name: /Change the place/ }).all()
        expect(await heads[0].getAttribute('aria-label')).toMatch(new RegExp(`^${first}`))
      })
    })
  }
})

test.describe('a browser in a zone that this computer does not know', () => {
  test.use({ zone: '', sample: false })

  test('the calendar opens, and asks for a zone', async ({ calendar, page, problems, server }) => {
    await page.route('**/api/settings', route => {
      const settings = route.request().postDataJSON()
      return route.continue({ postData: settings.zone ? { zone: 'Mars/Base' } : settings })
    })
    problems.expectRefusal()
    await calendar.openEmpty()
    await calendar.expectMessage('Choose your time zone in the settings')
    expect((await server.state()).settings.zone).toBe('UTC')
  })
})

test.describe('a zone with half an hour, and a browser in another zone', () => {
  test.use({ zone: 'Asia/Kolkata', timezoneId: 'America/New_York' })

  test('the list of the changes has the hour of the calendar', async ({ calendar, server }) => {
    await server.add('Call the bank', { start: `${TODAY}T14:00` })
    const { changes } = await server.api('GET', '/changes')
    const time = { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }
    await calendar.open()
    await calendar.menu('Settings')
    await calendar.button('Changes').click()
    const newest = calendar.window.getByRole('listitem').first()
    await expect(newest).toContainText('Call the bank')
    await expect(newest).toContainText(new Date(changes[0].at).toLocaleString('en-GB', time))
  })
})

test.describe('on a journey', () => {
  test.use({ timezoneId: 'America/New_York' })

  test('the page says one time that its hours are the ones of home', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.expectMessage('All hours here are the ones of Athens')
    await page.reload()
    await calendar.settled()
    await expect(calendar.messages.locator('p')).toHaveCount(0)
  })
})

test('at home the page says nothing about zones', async ({ calendar }) => {
  await calendar.open()
  await expect(calendar.messages.locator('p')).toHaveCount(0)
})

test('a proxy can put a path before the page', async ({ calendar, page, server }) => {
  await page.route(`${server.url}/home/calendar/**`, async route => {
    const address = route.request().url().replace('/home/calendar/', '/')
    await route.fulfill({ response: await route.fetch({ url: address }) })
  })
  const outside = []
  page.on('request', request => {
    if (!request.url().startsWith(`${server.url}/home/calendar/`)) outside.push(request.url())
  })
  await page.goto('/home/calendar/')
  await calendar.settled()
  await calendar.write('Buy stamps today 18:00')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Buy stamps')).toBeVisible()
  expect(await server.times('Buy stamps', TODAY, SAT)).toEqual([`${TODAY} 18:00 to 18:30`])
  await calendar.settings('Programs')
  await expect(calendar.window).toContainText(`${server.url}/home/calendar/mcp`)
  expect(outside.filter(address => address.startsWith('http'))).toEqual([])
})

test('a browser that keeps nothing: the page works, also the forms', async ({ calendar, page, server }) => {
  await page.addInitScript(() => {
    const refuse = () => {
      throw new DOMException('The storage is off', 'SecurityError')
    }
    Object.defineProperty(window, 'localStorage', { get: refuse })
  })
  await calendar.open()
  await calendar.write('Buy stamps today 18:00')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Added: Buy stamps')
  expect(await server.times('Buy stamps')).toEqual([`${TODAY} 18:00 to 18:30`])
})
