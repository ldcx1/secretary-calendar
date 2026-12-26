import { expect, test } from './fixtures.js'

// What an open page costs. docs/development.md, "What it needs", has the limits. tests/test_budget.py is the same for the server.

const MB = 1_000_000

/** The requests of the page from now on. */
class Asked {
  constructor(page) {
    this.open = new Set()
    this.clear()
    page.on('request', request => {
      this.open.add(request)
      this.all.push(new URL(request.url()).pathname.replace('/api', ''))
    })
    const end = request => this.open.delete(request)
    page.on('requestfinished', async request => {
      const { responseBodySize } = await request.sizes()
      this.bytes += responseBodySize
      end(request)
    })
    page.on('requestfailed', end)
  }

  clear() {
    this.all = []
    this.bytes = 0
  }

  async settled() {
    await expect.poll(() => this.open.size).toBe(0)
  }

  /** The clock of the page is quicker than the answers of the server, so it waits for them after each minute. */
  async inAnHour(page) {
    this.clear()
    for (let minute = 0; minute < 60; minute++) {
      await page.clock.runFor('01:00')
      await this.settled()
    }
    return this.all
  }
}

const setHidden = (page, isHidden) =>
  page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, isHidden)

test('an open page asks one small question a minute, and a hidden one asks nothing', async ({ calendar, page }) => {
  test.setTimeout(120_000)
  await page.clock.install()
  const asked = new Asked(page)
  await calendar.open()
  await asked.settled()

  const requests = await asked.inAnHour(page)
  expect(requests.filter(path => path === '/start').length).toBeLessThanOrEqual(80)
  expect(requests.length, 'all days come again each five minutes').toBeLessThanOrEqual(130)
  expect(asked.bytes).toBeLessThan(0.5 * MB)

  await setHidden(page, true)
  await asked.settled()
  expect(await asked.inAnHour(page)).toEqual([])
  await setHidden(page, false)
  await expect.poll(() => asked.all).toContain('/start')
})

test('all that the first visit loads is small', async ({ calendar, page }) => {
  const asked = new Asked(page)
  await calendar.open()
  await asked.settled()
  expect(asked.bytes).toBeLessThan(0.4 * MB)
})

test('a page that changes its view again and again does not grow', async ({ calendar, page }) => {
  test.setTimeout(120_000)
  const devtools = await page.context().newCDPSession(page)
  await devtools.send('Performance.enable')
  const measure = async () => {
    await devtools.send('HeapProfiler.collectGarbage')
    const { metrics } = await devtools.send('Performance.getMetrics')
    return Object.fromEntries(metrics.map(({ name, value }) => [name, value]))
  }
  const changeTheView = async times => {
    for (let number = 0; number < times; number++) {
      await page.keyboard.press(
        ['1', '2', '3', '4', '5', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 't', '2'][number % 10],
      )
      await page.waitForTimeout(60)
    }
    await calendar.settled()
  }
  await calendar.open()
  await changeTheView(20)
  const before = await measure()
  await changeTheView(100)
  const after = await measure()
  expect(after.JSHeapUsedSize).toBeLessThan(40 * MB)
  expect(after.JSHeapUsedSize - before.JSHeapUsedSize).toBeLessThan(3 * MB)
  expect(after.JSEventListeners).toBeLessThan(1.2 * before.JSEventListeners)
  expect(after.Nodes).toBeLessThan(1.5 * before.Nodes)
})
