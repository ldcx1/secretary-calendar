import { API, expect, test } from './fixtures.js'

// The calendar beside a chat with another agent. A request of a plugin that names no agent goes to the agent of the
// chat. When this agent has the calendar too, Hermes loads the plugin in one more program for it.

const { AGENTS, WITH_CALENDAR } = process.env
const OTHERS = `${AGENTS || ''} ${WITH_CALENDAR || ''}`.split(' ').filter(Boolean)
const PHOTOS = 'Sort the photos of the summer'
const LONG_WORK = 'Take your time' // the stand-in for the model then thinks for 15 seconds

async function chatWith(calendar, agent) {
  const { page } = calendar
  await calendar.goToPage('Chats')
  const newChat = page.getByRole('button', { name: `New chat with this agent: ${agent}` })
  await newChat.click({ force: true }) // Hermes shows it only below the mouse.
  const question = page.locator('[contenteditable=true]').last()
  await question.click()
  await page.keyboard.insertText('Hello')
  await page.keyboard.press('Enter')
  await expect(page.getByText('This is a stand-in for a model').last()).toBeVisible({ timeout: 60_000 })
}

test('the program of another agent does not end an order of the first one', async ({ backend, calendar, page }) => {
  test.skip(!WITH_CALENDAR, 'WITH_CALENDAR names no agent')
  await backend.refuseAll()
  await calendar.open()
  await calendar.waitingInPanel(PHOTOS).click()
  await calendar.button('Assign').click()
  await calendar.window.getByRole('textbox').fill(LONG_WORK)
  await calendar.window.locator('footer .main').click()
  await expect.poll(async () => (await backend.proposals()).map(({ state }) => state)).toEqual(['working'])

  const read = async path => (await fetch(path)).json()
  const start = await page.evaluate(read, `${API}/start?profile=${WITH_CALENDAR}`)
  expect(start.lists.length, 'the browser can read what comes from the other program').toBeGreaterThan(0)
  expect((await backend.proposals())[0].state).toBe('working')
  const { state, error } = await backend.proposalOfAgent()
  expect({ state, error }).toEqual({ state: 'open', error: null })
  await backend.refuseAll()
})

for (const agent of OTHERS) {
  test(`beside a chat with ${agent}, the page still asks Hermes itself`, async ({ calendar, page }) => {
    const asked = new Set()
    page.on('request', sent => {
      const { pathname, searchParams } = new URL(sent.url())
      if (pathname.startsWith(`${API}/`)) asked.add(searchParams.get('profile'))
    })
    await calendar.open()
    await chatWith(calendar, agent)
    asked.clear()
    await calendar.goToPage('Calendar')
    await expect(calendar.grid).toBeVisible()
    await calendar.settled()
    expect([...asked]).toEqual(['current'])
  })
}
