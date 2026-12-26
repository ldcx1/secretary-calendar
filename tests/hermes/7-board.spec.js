import { dayAfter } from '../browser/server.js'
import { expect, PHONE, test } from './fixtures.js'

// The real Kanban board of Hermes: runs, planned starts, what waits for an answer, and the label on the board.

const COPY = 'Copy the photos to the archive'
const PRINTERS = 'Compare three printers for the zine'

const line = (calendar, title) =>
  calendar.grid.locator('.rn .rb').filter({ has: calendar.page.locator('b', { hasText: title }) })
const card = calendar => calendar.window.locator('.card.cards')
const waiting = calendar => calendar.panel.locator('.wait')

async function open(calendar) {
  await calendar.open()
  await expect(line(calendar, '6 runs')).toHaveCount(1, { timeout: 20_000 })
  await calendar.scrollTo('01:00')
}

/** Write an hour into the field of a time, and close its lists. */
async function write(field, hour) {
  await field.click()
  await field.fill(hour)
  await field.press('Enter')
}

/** "Assign", "Do it" for a task without a day. */
async function openAssign(calendar, title) {
  await calendar.waitingInPanel(title).click()
  await calendar.button('Assign').click()
}

test('the runs are thin lines, and a card has its result', async ({ calendar }) => {
  await open(calendar)
  await expect(line(calendar, 'river mills')).toHaveAttribute('aria-label', /09:35 until now/)
  await expect(waiting(calendar)).toHaveCount(3)
  await line(calendar, PRINTERS).click()
  await expect(card(calendar)).toContainText('Printer B is the best')
})

test('another hour for a planned start: the board has it', async ({ calendar, page, today }) => {
  await open(calendar)
  await line(calendar, COPY).click()
  await write(calendar.window.getByRole('combobox', { name: 'It starts at' }), '4:07')
  await card(calendar).locator('footer .main').click()
  await calendar.expectMessage('04:07')
  await page.reload()
  await open(calendar)
  await expect(line(calendar, COPY)).toHaveAttribute('aria-label', /04:07/)
  await expect(calendar.column(dayAfter(today)).locator('.rn.plan')).toHaveCount(1)
})

test('a card that waits gets an hour in the calendar, and the board shows this hour', async ({
  backend,
  calendar,
  page,
  today,
}) => {
  await open(calendar)
  await waiting(calendar).filter({ hasText: 'Which photo goes on the cover?' }).click()
  await write(card(calendar).getByRole('combobox', { name: 'Time' }), '16:45')
  await card(calendar).getByRole('button', { name: 'Add to the calendar' }).click()
  await expect(waiting(calendar)).toHaveCount(2)
  const look = await backend.task('Look at: Which photo goes on the cover?')
  expect(look).toMatchObject({ start: `${today}T16:45`, work: { look: true } })

  await page
    .getByRole('button', { name: 'Kanban' })
    .or(page.getByRole('link', { name: 'Kanban' }))
    .first()
    .click()
  await expect(page.locator('[data-slot="kanban-card-badge"]').filter({ hasText: 'Thu 16:45' })).toBeVisible({
    timeout: 45_000,
  })
})

test('"Do it" makes a card on the board, and "Stop" stops it', async ({ backend, calendar }) => {
  const title = 'Read the report about recycled ink'
  await calendar.open()
  await openAssign(calendar, title)
  await calendar.window.getByText('Do it', { exact: true }).click()
  await calendar.window.locator('footer .main').click()
  await expect.poll(async () => (await backend.task(title)).work?.card).toBeTruthy()
  await calendar.button('Stop', { exact: true }).click()
  await expect.poll(async () => (await backend.task(title)).work.state).toBe('stopped')
})

test('"Do it" at a time: the card waits on the board until then', async ({ backend, calendar }) => {
  const title = 'Fix the kitchen lamp'
  await calendar.open()
  await openAssign(calendar, title)
  await calendar.window.getByText('Do it', { exact: true }).click()
  await calendar.window.getByRole('combobox', { name: 'It starts' }).selectOption('at')
  await write(calendar.window.locator('.time').last(), '2:37')
  await calendar.window.locator('footer .main').click()
  await expect.poll(async () => (await backend.task(title)).work?.state).toBe('scheduled')
  expect((await backend.task(title)).work.until).toMatch(/T02:37/)
})

test('"Open the board" opens the page of the boards, and it stays there', async ({ calendar, page }) => {
  await open(calendar)
  await line(calendar, PRINTERS).click()
  await calendar.button('Open the board').click()
  await expect(page).toHaveURL(/#\/kanban/)
  await expect(page.getByText('Make small pictures for the shop')).toBeVisible()
  await expect(page).toHaveURL(/#\/kanban/)
})

test.describe('the page of the boards is off', () => {
  test.use({ boardPage: false })

  test('"Open the board" comes back to the calendar with a clear text', async ({ calendar, page }) => {
    await open(calendar)
    await line(calendar, PRINTERS).click()
    await calendar.button('Open the board').click()
    await expect(page.getByText(/page of the boards is off/)).toBeVisible()
    await expect(page).toHaveURL(/#\/calendar/)
  })

  test('"Open the board" comes back also when Hermes answers late', async ({ calendar, page }) => {
    await page.route(/api\/sessions\/kanban/, async route => {
      await new Promise(go => setTimeout(go, 1000))
      await route.continue()
    })
    await open(calendar)
    await line(calendar, PRINTERS).click()
    await calendar.button('Open the board').click()
    await expect(page.getByText(/page of the boards is off/)).toBeVisible()
    await expect(page).toHaveURL(/#\/calendar/)
  })
})

test.describe('on a phone', () => {
  test.use(PHONE)

  test('the lines of the agents are there', async ({ calendar }) => {
    await open(calendar)
    await expect(line(calendar, 'river mills')).toHaveCount(1)
  })
})

test(
  'without the board nothing of it is on the page, and "Do it" says why',
  { tag: '@no-board' },
  async ({ calendar }) => {
    await calendar.open()
    await openAssign(calendar, 'Read the report about recycled ink')
    await expect(calendar.window.getByRole('radio', { name: /Do it/ })).toBeDisabled()
    await expect(calendar.window).toContainText('no Kanban board')
    await expect(calendar.grid.locator('.rn')).toHaveCount(0)
    await expect(waiting(calendar)).toHaveCount(0)
    await expect(calendar.messages.locator('.bad')).toHaveCount(0)
  },
)
