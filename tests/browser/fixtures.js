import { expect, test as base } from '@playwright/test'
import { Calendar } from './calendar.js'
import { Problems } from './problems.js'
import { Samples } from './samples.js'
import { dayAfter, Server } from './server.js'

export { dayAfter, expect }

const FIRST_PORT = Number(process.env.CALENDAR_TEST_PORT || 9200)

/** Thursday. The sample puts its week around it: 21 to 27 December. */
export const TODAY = '2026-12-24'
export const [MON, TUE, WED, FRI, SAT, SUN] = [21, 22, 23, 25, 26, 27].map(day => `2026-12-${day}`)

const drawLarger = scale =>
  document.addEventListener('readystatechange', () => (document.documentElement.style.zoom = scale), { once: true })

export const test = base.extend({
  now: [`${TODAY}T10:20`, { option: true }],
  zone: ['Europe/Athens', { option: true }],
  sample: [true, { option: true }],
  /** null: no Hermes. "some", "none", "broken" or "old": a false board of agents, see tests/board.py. */
  boards: [null, { option: true }],
  /** null: no program around the calendar. "examples.small_host": the small one of the documents. */
  host: [null, { option: true }],
  /** null: nobody asks for a password. */
  password: [null, { option: true }],
  /** CALENDAR_FEED_ADDRESS. null: the person did not set it. */
  feedAddress: [null, { option: true }],
  /** The size of the interface in Hermes: it draws the whole page larger or smaller, with the CSS property "zoom". */
  scale: [1, { option: true }],

  samples: [
    async ({}, use) => {
      const samples = new Samples()
      await use(samples)
      await samples.remove()
    },
    { scope: 'worker' },
  ],

  server: async ({ now, zone, sample, boards, host, password, feedAddress, samples }, use, testInfo) => {
    const port = FIRST_PORT + testInfo.parallelIndex
    const folder = sample && (await samples.folder({ now, zone }))
    const server = new Server({ port, now, zone, sample: folder, boards, host, password, feedAddress })
    await server.start()
    await use(server)
    await server.stop()
    if (testInfo.status !== testInfo.expectedStatus) await testInfo.attach('server', { body: server.complaints })
  },

  timezoneId: async ({ zone }, use) => use(zone),

  today: async ({ now }, use) => use(now.slice(0, 10)),

  baseURL: async ({ server }, use) => use(server.url),

  problems: [
    async ({ context, server }, use) => {
      const problems = new Problems(server.url)
      await problems.watch(context)
      await use(problems)
      expect(problems.unexpected(), 'problems of the page that the test does not expect').toEqual([])
      expect(problems.missing(), 'problems that the test expects').toEqual([])
    },
    { auto: true },
  ],

  calendar: async ({ page, isMobile, browserName, scale }, use) => {
    if (scale !== 1) await page.addInitScript(drawLarger, scale)
    await use(new Calendar(page, { phone: isMobile, browserName }))
  },
})
