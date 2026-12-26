import { expect, test as base } from '@playwright/test'
import { Calendar } from '../browser/calendar.js'
import { Problems } from '../browser/problems.js'
import { Site } from './site.js'

export { expect }

const FIRST_PORT = Number(process.env.WEBSITE_TEST_PORT || 9300)
const DEMO_STARTS = 60_000 // milliseconds: a busy computer, and a browser that has just started

/** The demo, with the same hands as in the tests of the calendar. */
class Demo extends Calendar {
  async open() {
    await this.page.goto('demo/')
    await this.started()
  }

  async started() {
    await expect(this.page.locator('.loading')).toHaveCount(0, { timeout: DEMO_STARTS })
    await this.settled()
  }

  /** A request of the page, as the page sends it. */
  ask(method, address, body) {
    return this.page.evaluate(([...request]) => window.calendar_door.send(...request), [method, address, body])
  }
}

export const test = base.extend({
  site: [
    async ({}, use, { parallelIndex }) => {
      const site = new Site({ port: FIRST_PORT + parallelIndex })
      await site.start()
      await use(site)
      await site.stop()
    },
    { scope: 'worker' },
  ],

  baseURL: ({ site }, use) => use(site.url),

  problems: [
    async ({ context, site }, use) => {
      const problems = new Problems(site.home)
      await problems.watch(context)
      await use(problems)
      expect(problems.unexpected(), 'problems of the page that the test does not expect').toEqual([])
      expect(problems.missing(), 'problems that the test expects').toEqual([])
    },
    { auto: true },
  ],

  demo: async ({ page, isMobile, browserName }, use) => {
    await use(new Demo(page, { phone: isMobile, browserName }))
  },
})
