import { AGENT, expect, PHONE, test } from './fixtures.js'

const WEBSITE = 'website stuff for the bakery, texts and pictures and the form that is broken'
const PHOTOS = 'Sort the photos of the summer'

/** Open the window "Assign" of a task without a day, choose what the agent does, and send it. */
async function assign(calendar, title, what) {
  await calendar.waitingInPanel(title).click()
  await calendar.button('Assign').click()
  await calendar.window.getByText(what, { exact: true }).click()
  await calendar.window.locator('footer .main').click()
}

test.beforeEach(async ({ backend }) => backend.refuseAll())
test.afterEach(async ({ backend }) => backend.refuseAll())

test('"Enhance": the change waits for a yes, and then it has the name of the agent', async ({ backend, calendar }) => {
  await calendar.open()
  await assign(calendar, WEBSITE, 'Enhance')
  const { state, lines } = await backend.proposalOfAgent()
  expect(state).toBe('open')
  expect(lines[0].set.title).toBe('Repair the website of the bakery')
  expect(await backend.task(WEBSITE)).toBeTruthy()

  await calendar.button('Look', { exact: true }).click()
  await expect(calendar.proposal.locator('.diff').first()).toBeVisible()
  await calendar.button('Accept all').click()
  await calendar.expectMessage('1 change is on the calendar')
  const { id } = await backend.task('Repair the website of the bakery')
  expect((await backend.item(id)).updated_by).toBe(`agent:${AGENT}`)
})

test('"Plan": three blocks on the calendar, and after "Refuse" nothing of them', async ({ backend, calendar }) => {
  await calendar.open()
  await assign(calendar, PHOTOS, 'Plan')
  const { lines } = await backend.proposalOfAgent()
  expect(lines.map(({ item }) => !!item.start)).toEqual([true, true, true])
  await calendar.button('Look', { exact: true }).click()
  await expect(calendar.grid.locator('.ghost').first()).toBeVisible()
  await calendar.button('Refuse').click()
  await calendar.expectMessage('Nothing changed')
  expect(await backend.task('Make the albums')).toBeUndefined()
})

test('ideas for a gift: a task with steps. What stands in the details is not proposed again, and they stay', async ({
  backend,
  calendar,
}) => {
  const details = async () => {
    const { cards } = await backend.call('GET', '/special')
    return cards.find(({ title }) => title === 'Mira').text
  }
  const before = await details()
  await calendar.open()
  await calendar.edit('Mira')
  await calendar.button('Assign').click()
  await calendar.window.locator('footer .main').click()
  const { lines } = await backend.proposalOfAgent()
  const ideas = lines[0].item.checklist.map(({ text }) => text)
  expect(ideas).toHaveLength(4)
  expect(ideas.join()).not.toContain('scarf')
  expect(await details()).toBe(before)
})

test('without a model: a clear text, and nothing changes', { tag: '@no-model' }, async ({ backend, calendar }) => {
  await calendar.open()
  await assign(calendar, PHOTOS, 'Enhance')
  const { state, error } = await backend.proposalOfAgent()
  expect(state).toBe('failed')
  expect(error).toContain('No model answered')
  expect(await backend.task(PHOTOS)).toBeTruthy()
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('"Assign this day", and a finger on "Look" opens the proposal', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.menu('What the agents do')
    await calendar.button('Assign this day').click()
    await calendar.window.locator('footer .main').click()
    await calendar.button('Look', { exact: true }).tap({ timeout: 60_000 })
    await expect(calendar.proposal).toBeVisible()
    await expect(page.locator('.wd [role=dialog] .work')).toHaveCount(0)
  })
})
