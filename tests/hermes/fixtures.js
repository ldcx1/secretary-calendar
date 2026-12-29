import { expect, test as base } from '@playwright/test'
import { Calendar } from '../browser/calendar.js'
import { Problems } from '../browser/problems.js'

export { expect }

const PLUGIN = 'secretary-calendar'
const STORAGE = 'hermes.plugin.secretary-calendar.'
export const API = `/api/plugins/${PLUGIN}`
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }

/** What a call gets when Hermes is away: nothing, or these words while it starts again. */
export const AWAY = {
  'no connection': route => route.abort(),
  'Hermes starts again': route =>
    route.fulfill({ status: 503, json: { error: 'gateway_not_ready', state: 'draining' } }),
}

/** The agent that answers in the calendar. A Hermes with more agents can have another one for it. */
export const AGENT = process.env.AGENT || 'default'

const { HERMES_USER = 'test', HERMES_PASSWORD = 'test-only-password' } = process.env

/** Hermes writes these lines itself when a page is opened with its own address, or when it has no folder to work in. */
const OF_HERMES = [/\/api\/sessions\/(calendar|kanban|local-)/, /\/api\/fs\/default-cwd/]

/** The calendar as a page of Hermes. */
class CalendarInHermes extends Calendar {
  /** Hermes can open its chats first, and it shows its own welcome over each page until the person closes it. */
  async open() {
    const { page } = this
    const welcome = page.locator('[data-slot="discovery-splash"]')
    await expect(async () => {
      if (await welcome.isVisible()) await page.keyboard.press('Escape')
      if (!page.url().endsWith('#/calendar')) await page.goto('/#/calendar')
      await expect(this.grid).toBeVisible({ timeout: 3_000 })
    }).toPass({ timeout: 90_000 })
    await this.settled()
  }

  async goToPage(name) {
    await this.page.getByRole('navigation', { name: 'Hermes' }).getByRole('button', { name }).click()
  }

  get talk() {
    return this.page.locator('.wd .talk')
  }
}

/** The addresses of the plugin, called as its page does it. */
class Backend {
  constructor(request, origin) {
    this.request = request
    this.origin = origin
  }

  async call(method, path, data) {
    const answer = await this.request.fetch(API + path, { method, data, headers: { Origin: this.origin } })
    if (!answer.ok()) throw new Error(`${method} ${path}: ${answer.status()} ${await answer.text()}`)
    return answer.json()
  }

  async task(title) {
    const { tasks } = await this.call('POST', '/tasks', { query: { text: title } })
    return tasks.find(task => task.title === title)
  }

  async item(id) {
    return this.call('GET', `/item/${id}`)
  }

  async proposals() {
    return (await this.call('GET', '/proposals')).proposals
  }

  async refuseAll() {
    for (const { id } of await this.proposals()) await this.call('POST', `/proposals/${id}`, { no: 'all' })
  }

  async removeKeys() {
    for (const { id } of (await this.call('GET', '/keys')).keys) await this.call('POST', `/keys/${id}/remove`)
  }

  /** The proposal of an agent, as soon as the agent has finished. */
  async proposalOfAgent() {
    let found
    const look = async () => {
      found = (await this.proposals()).find(({ by, state }) => by.startsWith('agent:') && state !== 'working')
      return !!found
    }
    await expect.poll(look, { timeout: 90_000 }).toBe(true)
    return found
  }

  async forgetTalk(about) {
    await this.call('POST', '/talk/drop', { about })
  }
}

export const test = base.extend({
  /** What the storage of the browser has of the plugin: the view, the look. */
  stored: [{}, { option: true }],
  boardPage: [true, { option: true }],
  /** The size of the interface, from the settings of Hermes. */
  scale: [1, { option: true }],

  timezoneId: async ({}, use) => use(process.env.CALENDAR_ZONE),

  signedIn: [
    async ({ browser }, use, { project }) => {
      const { baseURL } = project.use
      const context = await browser.newContext({ baseURL })
      // The page for the login waits for a font from the internet.
      await context.route(
        url => url.origin !== new URL(baseURL).origin,
        route => route.abort(),
      )
      const page = await context.newPage()
      await page.goto('/')
      await page.locator('input[name=username]').fill(HERMES_USER, { timeout: 60_000 })
      await page.locator('input[type=password]').fill(HERMES_PASSWORD)
      await page.keyboard.press('Enter')
      await expect(page.locator('input[type=password]')).toHaveCount(0, { timeout: 60_000 })
      const { cookies } = await context.storageState()
      await context.close()
      await use(cookies)
    },
    { scope: 'worker', timeout: 150_000 },
  ],

  storageState: async ({ signedIn, baseURL, stored, boardPage, scale, isMobile }, use) => {
    // The person switches the page of a plugin on one time in each browser.
    const pages = { [PLUGIN]: true, kanban: boardPage }
    const choices = { view: isMobile ? 'day' : 'week', ...stored }
    const localStorage = [
      { name: 'hermes.desktop.pluginDecisions.v2', value: JSON.stringify(pages) },
      { name: 'hermes:browser:ui-scale:/', value: String(scale * 100) },
      ...Object.entries(choices).map(([name, value]) => ({
        name: STORAGE + name,
        value: JSON.stringify(value),
      })),
    ]
    await use({ cookies: signedIn, origins: [{ origin: new URL(baseURL).origin, localStorage }] })
  },

  problems: [
    async ({ context, baseURL }, use) => {
      const problems = new Problems(new URL(baseURL).origin, OF_HERMES)
      await problems.watch(context)
      await use(problems)
      expect(problems.unexpected(), 'problems of the page that the test does not expect').toEqual([])
      expect(problems.missing(), 'problems that the test expects').toEqual([])
    },
    { auto: true },
  ],

  backend: async ({ context, baseURL }, use) => {
    await use(new Backend(context.request, new URL(baseURL).origin))
  },

  /** Thursday: the sample puts its week around it. */
  today: async ({ backend }, use) => {
    await use((await backend.call('GET', '/start')).now.slice(0, 10))
  },

  calendar: async ({ page, isMobile, browserName }, use) => {
    await use(new CalendarInHermes(page, { phone: isMobile, browserName }))
  },
})
