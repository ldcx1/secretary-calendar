import { fingerprint } from '../../website/build.js'
import { Samples } from '../browser/samples.js'
import { dayAfter, Server } from '../browser/server.js'
import { expect, test } from './fixtures.js'

// The demo: the real calendar in the browser. Its hands are the ones of tests/browser/, and its days are around today.

const MB = 1e6

test('it opens from the first page, and leads back', { tag: '@everywhere' }, async ({ demo, page }) => {
  await page.goto('')
  await page.getByRole('link', { name: 'Take it for a spin' }).first().click()
  await demo.started()
  await expect(page.locator('header')).toContainText('it all stays in this browser')
  await expect(demo.headOfToday).toBeVisible()
  await page.getByRole('link', { name: 'Back to the website' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('a task can be made and moved, and a new load brings the example back', async ({ demo, page }) => {
  await demo.open()
  const { now } = await demo.ask('GET', '/start')
  const tomorrow = dayAfter(now.slice(0, 10))
  const nextDay = dayAfter(tomorrow)
  await demo.view('3 days')
  await demo.newForm()
  await demo.title.fill('Buy pencils tomorrow at 21:00')
  await demo.add()
  await demo.expectClosed()
  await demo.scrollTo('12:00')
  await demo.pullTo(demo.block('Buy pencils', { day: tomorrow }), nextDay, '20:00')
  await expect(demo.block('Buy pencils', { day: nextDay })).toHaveAccessibleName(/ 20:00 to /)
  const kept = await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)
  expect(kept, 'the demo keeps nothing in the browser').toBe(0)

  await page.reload()
  await demo.started()
  expect((await demo.ask('POST', '/tasks', { query: { text: 'pencils' } })).tasks).toEqual([])
})

test('a phone makes a task too', { tag: '@phone' }, async ({ demo }) => {
  await demo.open()
  await demo.newForm()
  await demo.title.fill('Buy pencils tomorrow at 21:00')
  await demo.add()
  await demo.expectClosed()
  expect((await demo.ask('POST', '/tasks', { query: { text: 'pencils' } })).tasks).toHaveLength(1)
})

test(
  'the line above the calendar has room for a finger, and stays beside a notch',
  { tag: '@phone' },
  async ({ browserName, demo, page }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can say that it has a notch')
    const browser = await page.context().newCDPSession(page)
    await demo.open()
    const back = page.getByRole('link', { name: 'Back to the website' })
    expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44)
    await expect(page.getByRole('main')).toHaveCount(1)

    await browser.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, left: 40, right: 0, bottom: 34 } })
    await expect.poll(async () => (await back.boundingBox()).y).toBe(47)
    expect((await back.boundingBox()).x).toBe(40)
    const { y, height } = await page.locator('.wd').boundingBox()
    expect(y + height).toBe(page.viewportSize().height - 34)
  },
)

test('the look of the line above the calendar does not reach into it', async ({ demo, page }) => {
  await demo.open()
  await demo.button(/^Plan:/).click()
  await demo.button('Show a proposal').click()
  await expect(demo.proposal).toBeVisible()
  const reached = await page.evaluate(() => {
    const { cssRules } = [...document.styleSheets].find(({ href }) => href?.endsWith('/look/demo.css'))
    const selectors = [...cssRules].flatMap(rule => [rule, ...(rule.cssRules || [])]).map(rule => rule.selectorText)
    return selectors.filter(selector => selector && document.querySelector(`#root :is(${selector})`))
  })
  expect(reached).toEqual([])
})

test('it is the calendar of these files', async ({ demo, page }) => {
  await demo.open()
  const built = await page.locator('meta[name=calendar]').getAttribute('content')
  expect(built, 'the demo is older than core/ or web/: build the website again').toBe(fingerprint())
})

test.describe('beside a real server', () => {
  const ZONE = 'Europe/Athens'
  const FIRST_PORT = Number(process.env.WEBSITE_TEST_PORT || 9300) + 50

  const withServer = test.extend({
    server: async ({}, use, { parallelIndex }) => {
      const samples = new Samples()
      const sample = await samples.folder({ zone: ZONE })
      const server = new Server({ port: FIRST_PORT + parallelIndex, zone: ZONE, sample })
      await server.start()
      await use(server)
      await server.stop()
      await samples.remove()
    },
  })

  const ID = /\b[0-9a-f]{12}\b|(?<=~)[0-9a-f]{4}/g
  const MOMENT = /[\d-]{10}T[\d:]{8}Z/g // when something was made

  /** Each calendar makes its own ids. Here the first one that comes is 1. */
  const comparable = data => {
    const ids = new Map()
    const numberOf = id => ids.get(id) ?? ids.set(id, `id ${ids.size + 1}`).get(id)
    return JSON.parse(JSON.stringify(data).replace(ID, numberOf).replace(MOMENT, 'then'))
  }

  withServer.use({ timezoneId: ZONE })

  withServer('it gives the same answers', async ({ demo, page, server }) => {
    await demo.open()
    const { now } = await demo.ask('GET', '/start')
    const today = now.slice(0, 10)
    const range = `/range?from=${dayAfter(today, -7)}&to=${dayAfter(today, 14)}`
    for (const address of [range, '/habits', '/week', '/special', '/bin', '/quick?text=lunch+tomorrow+at+12']) {
      const real = await (await page.request.get(`${server.url}/api${address}`)).json()
      expect(comparable(await demo.ask('GET', address)), address).toEqual(comparable(real))
    }
  })
})

for (const [method, address, body, words] of [
  ['PUT', '/feed', { on: true }, 'The demo has no server'],
  ['POST', '/google', { answer: 'yes' }, 'The demo sends nothing to Google'],
  ['POST', '/reminders', {}, 'The demo sends no messages'],
  ['PUT', '/settings', { layers: [{ url: 'https://example.org/a.ics' }] }, 'The demo asks no other address'],
]) {
  test(`${method} ${address} says why it is not there`, async ({ demo }) => {
    await demo.open()
    await expect(demo.ask(method, address, body)).rejects.toThrow(words)
  })
}

test('the program in the background can ask no other address', async ({ demo, page }) => {
  await demo.open()
  const [worker] = page.workers()
  const refused = await worker.evaluate(() => {
    const refusal = new Promise(resolve => {
      self.addEventListener('securitypolicyviolation', event => resolve(event.blockedURI))
    })
    const request = new XMLHttpRequest()
    request.open('GET', 'https://example.org/')
    request.send()
    return refusal
  })
  expect(refused).toBe('https://example.org/')
})

test('it says so when it cannot start', async ({ page, problems }) => {
  problems.expect(/./) // The browser and Python have a lot to say about it.
  await page.route('**/library.bin', route => route.abort())
  await page.goto('demo/')
  await expect(page.getByRole('status')).toHaveText(/^The demo did not start/)
  const bar = page.locator('progress')
  await expect(bar).toBeHidden()
  await expect.poll(() => bar.evaluate(({ value }) => value), 'it moves while the files come').toBeGreaterThan(0)
})

test('the button tells the true size', async ({ demo, page }) => {
  const answers = []
  page.on('response', answer => answers.push(answer))
  await demo.open()
  const sizes = await Promise.all(
    answers.filter(answer => answer.url().endsWith('.bin')).map(async answer => (await answer.body()).length),
  )
  const size = sizes.reduce((sum, one) => sum + one, 0)
  expect(sizes).toHaveLength(3)
  expect(size).toBeLessThan(6 * MB)
  await page.goto('')
  await expect(page.locator('.hero .small')).toContainText(`${Math.ceil(size / MB)} MB`)
})
