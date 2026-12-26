import { existsSync, writeFileSync } from 'node:fs'
import { AGENT, AWAY, expect, PHONE, test as base } from './fixtures.js'

// "Discuss": a talk beside the calendar. It proposes, it is still there later, and it can be deleted.

const { AGENTS, RESTART } = process.env
const [WITHOUT_CALENDAR] = (AGENTS || '').split(' ').filter(Boolean)
const QUESTION = 'When can I postpone this?'

const mine = calendar => calendar.talk.locator('.mine')
const offer = calendar => calendar.talk.locator('.offer')
const trouble = calendar => calendar.talk.locator('.trouble')

async function discuss(calendar, title) {
  await calendar.edit(title)
  await calendar.button('Discuss').click()
  await expect(calendar.talk.getByRole('textbox')).toBeVisible()
}

async function ask(calendar, text) {
  await calendar.talk.getByRole('textbox').fill(text)
  await calendar.button('Send', { exact: true }).click()
}

/** Hermes says over its line that an answer begins. From then on the question is with Hermes. */
const answerBegins = page =>
  new Promise(resolve => {
    page.on('websocket', line =>
      line.on('framereceived', ({ payload }) => String(payload).includes('message.start') && resolve()),
    )
  })

/** The next question waits on its way to Hermes until you call `letGo`. All other words go past it. */
async function holdQuestion(page) {
  const { promise: held, resolve: isHeld } = Promise.withResolvers()
  const { promise: wait, resolve: letGo } = Promise.withResolvers()
  await page.routeWebSocket(/./, line => {
    const hermes = line.connectToServer()
    line.onMessage(async words => {
      if (String(words).includes('"prompt.submit"')) {
        isHeld()
        await wait
      }
      hermes.send(words)
    })
  })
  return { held, letGo }
}

async function answered(calendar) {
  await expect(calendar.talk.locator('.works')).toHaveCount(0, { timeout: 60_000 })
  await expect(trouble(calendar)).toHaveCount(0)
}

/** Each test has its own task, so each one starts with an empty talk. */
const test = base.extend({
  newTask: async ({ backend, today }, use) => {
    const made = []
    await use(async title => {
      const { item } = await backend.call('POST', '/item', { title, start: `${today}T18:00`, minutes: 45 })
      made.push(item.id)
      return item.id
    })
    for (const id of made) await backend.call('POST', `/item/${id}/remove`)
  },
})

test.beforeEach(async ({ backend }) => backend.refuseAll())
test.afterEach(async ({ backend }) => backend.refuseAll())

test('what stands in the form is saved before the talk starts, and the talk is beside the calendar', async ({
  backend,
  calendar,
  newTask,
}) => {
  await newTask('Call the plumber')
  await calendar.open()
  await calendar.edit('Call the plumber')
  await calendar.title.fill('Call the plumber at four')
  await calendar.button('Discuss').click()
  await expect(calendar.talk.getByRole('heading', { name: 'Secretary' })).toBeVisible()
  await expect.poll(() => backend.task('Call the plumber at four')).toBeTruthy()
  const [grid, talk] = [await calendar.grid.boundingBox(), await calendar.talk.boundingBox()]
  expect(grid.x + grid.width).toBeLessThanOrEqual(talk.x)
  expect(grid.width).toBeGreaterThan(600)
})

test('ask, ask again, accept: one proposal at a time, and nothing changes before the yes', async ({
  backend,
  calendar,
  newTask,
  today,
}) => {
  const id = await newTask('Write to the landlord')
  const before = await backend.item(id)
  await calendar.open()
  await discuss(calendar, 'Write to the landlord')
  await calendar.talk.locator('.chip').first().click()
  await answered(calendar)
  await expect(offer(calendar)).toBeVisible()
  await expect(calendar.grid.locator('.ghost')).toBeVisible()
  expect(await backend.item(id)).toMatchObject({ start: before.start, end: before.end })
  const [first, ...others] = await backend.proposals()
  expect(others).toEqual([])

  await ask(calendar, 'Make it shorter')
  await expect.poll(async () => (await backend.proposals())[0]?.id).not.toBe(first.id)
  await answered(calendar)
  expect(await backend.proposals()).toHaveLength(1)
  await offer(calendar).locator('.main').click()
  await expect(offer(calendar)).toHaveCount(0)
  await expect(calendar.talk.locator('.note')).toContainText('Accepted')
  expect((await backend.item(id)).end).toBe(`${today}T18:22`)
})

test('two tasks with the same name have two talks', async ({ calendar, newTask }) => {
  await newTask('Clean the gutter')
  await newTask('Clean the gutter')
  await calendar.open()
  for (const twin of await calendar.block('Clean the gutter').all()) {
    await twin.locator('.tt').click()
    await calendar.window.getByRole('button', { name: 'Discuss' }).click()
    await ask(calendar, 'When is the best time?')
    await answered(calendar)
    await expect(calendar.talk.locator('.theirs').last()).toBeVisible()
    await expect(mine(calendar)).toHaveCount(1)
    await calendar.button('Close. The talk stays').click()
  }
})

test('words that you did not send wait in the talk where you wrote them', async ({ calendar, newTask, page }) => {
  await newTask('Fix the gate')
  await newTask('Fold the maps')
  await calendar.open()
  const question = calendar.talk.getByRole('textbox')
  await discuss(calendar, 'Fix the gate')
  await question.fill('Is there a quiet')
  await page.keyboard.press('Escape')
  await expect(calendar.talk).toHaveCount(0)
  await discuss(calendar, 'Fold the maps')
  await expect(question).toHaveValue('')
  await calendar.button('Close. The talk stays').click()
  await discuss(calendar, 'Fix the gate')
  await expect(question).toHaveValue('Is there a quiet')
})

test('an agent cannot write in a talk', async ({ calendar, newTask }) => {
  await newTask('Water the ferns')
  await calendar.open()
  await discuss(calendar, 'Water the ferns')
  await ask(calendar, 'Try all tools')
  await expect(calendar.talk).toContainText('only propose', { timeout: 60_000 })
})

test('closed, or after a new load, the talk is the same. It is in the chats of Hermes too, until you delete it', async ({
  calendar,
  newTask,
  page,
}) => {
  await newTask('Order new shoes')
  await calendar.open()
  await discuss(calendar, 'Order new shoes')
  await ask(calendar, 'Try all tools')
  await expect(calendar.talk).toContainText('only propose', { timeout: 60_000 })
  await answered(calendar)
  const words = await calendar.talk.locator('.lines').innerText()

  await calendar.button('Close. The talk stays').click()
  await discuss(calendar, 'Order new shoes')
  await expect(calendar.talk).toContainText('only propose')
  expect(await calendar.talk.locator('.lines').innerText()).toBe(words)

  await page.reload()
  await calendar.open()
  await discuss(calendar, 'Order new shoes')
  await expect(calendar.talk).toContainText('only propose')
  await calendar.talk.getByRole('button', { name: /^More/ }).click()
  await page.getByRole('menuitem', { name: 'Open it in Hermes' }).click()
  await expect(calendar.talk).toHaveCount(0)
  await expect(page.getByText('only propose').first()).toBeVisible({ timeout: 20_000 })

  await calendar.open()
  await discuss(calendar, 'Order new shoes')
  await calendar.talk.getByRole('button', { name: /^More/ }).click()
  await page.getByRole('menuitem', { name: 'Delete this talk' }).click()
  await calendar.talk.locator('.bad').click()
  await expect(calendar.talk).toHaveCount(0)
  await discuss(calendar, 'Order new shoes')
  await expect(calendar.talk.locator('.empty')).toBeVisible()
  await expect(mine(calendar)).toHaveCount(0)
})

test('"Stop" ends the answer, and the question can go again', async ({ calendar, newTask }) => {
  await newTask('Sharpen the knives')
  await calendar.open()
  await discuss(calendar, 'Sharpen the knives')
  await ask(calendar, 'Is there a quiet hour?')
  await calendar.button('Stop', { exact: true }).click()
  await expect(trouble(calendar)).toContainText('You stopped it', { timeout: 20_000 })
  await expect(trouble(calendar)).toContainText('Ask again')
  await expect(calendar.talk).not.toContainText('Operation interrupted')
})

test('"Stop" before Hermes has the question: no answer and no proposal comes, and the question can go again', async ({
  backend,
  calendar,
  newTask,
  page,
}) => {
  await newTask('Mend the net')
  const { held, letGo } = await holdQuestion(page)
  await calendar.open()
  await discuss(calendar, 'Mend the net')
  await ask(calendar, QUESTION)
  await held
  await calendar.button('Stop', { exact: true }).click()
  letGo()
  await expect(trouble(calendar)).toContainText('You stopped it')
  await page.waitForTimeout(5_000) // The stand-in for the model needs less than 3 seconds for an answer.
  await expect(calendar.talk.locator('.theirs')).toHaveCount(0)
  await expect(mine(calendar)).toHaveText([QUESTION])
  expect(await backend.proposals()).toEqual([])

  await calendar.button('Ask again').click()
  await answered(calendar)
  await expect(offer(calendar)).toBeVisible()
  await expect(mine(calendar)).toHaveText([QUESTION])
})

for (const [why, answer] of Object.entries(AWAY)) {
  test(`${why}: the question stays, and the words are for a person`, async ({ calendar, newTask, page, problems }) => {
    await newTask('Oil the door')
    await calendar.open()
    await discuss(calendar, 'Oil the door')
    problems.expect(/./)
    await page.route('**/api/profiles*', answer)
    await ask(calendar, QUESTION)
    await expect(trouble(calendar)).toHaveText('Your question was not sent: Hermes does not answer. It is still here.')
    await expect(calendar.talk.getByRole('textbox')).toHaveValue(QUESTION)
  })
}

test('Hermes stops in the middle of an answer: a clear text, the question one time, and it goes on', async ({
  calendar,
  newTask,
  page,
  problems,
}) => {
  test.skip(!RESTART, 'RESTART names no file that starts Hermes again: see run.sh')
  test.setTimeout(300_000)
  await newTask('Paint the shelf')
  const begun = answerBegins(page)
  await calendar.open()
  await discuss(calendar, 'Paint the shelf')
  await ask(calendar, QUESTION)
  await expect(mine(calendar)).toContainText(QUESTION)
  await begun
  problems.expect(/./)
  writeFileSync(RESTART, '')
  await expect.poll(() => existsSync(RESTART), { timeout: 150_000 }).toBe(false)
  await expect(trouble(calendar)).toContainText('Ask again', { timeout: 120_000 })
  await expect(mine(calendar)).toHaveText([QUESTION])
  await calendar.button('Ask again').click()
  await expect(offer(calendar)).toBeVisible({ timeout: 60_000 })
})

test.describe('an agent that does not have the calendar', () => {
  test.skip(!WITHOUT_CALENDAR, 'AGENTS names no second agent')
  test.beforeEach(({ backend }) => backend.call('PUT', '/settings', { secretary: WITHOUT_CALENDAR }))
  test.afterEach(({ backend }) => backend.call('PUT', '/settings', { secretary: AGENT }))

  test('it says so, before a question goes to it', async ({ calendar, newTask }) => {
    await newTask('Buy a lamp')
    await calendar.open()
    await discuss(calendar, 'Buy a lamp')
    await calendar.talk.locator('.chip').first().click()
    await expect(trouble(calendar)).toContainText('does not have the calendar', { timeout: 20_000 })
    await expect(calendar.talk.getByRole('textbox')).toHaveValue(/\w{4}/)
  })
})

test(
  'Hermes cannot reach the model: the page says it, and "Stop" gives the question back',
  {
    tag: '@no-model',
  },
  async ({ calendar, newTask }) => {
    await newTask('Call the bank')
    await calendar.open()
    await discuss(calendar, 'Call the bank')
    await ask(calendar, QUESTION)
    await expect(calendar.talk.locator('.works')).toContainText('cannot reach it', { timeout: 60_000 })
    await calendar.button('Stop', { exact: true }).click()
    await expect(trouble(calendar)).toContainText('Ask again', { timeout: 30_000 })
    await expect(calendar.talk).toContainText(QUESTION)
  },
)

test.describe('on a phone', () => {
  test.use(PHONE)

  test('the talk is a sheet with its gap, and the calendar stays visible above it', async ({
    calendar,
    newTask,
    page,
  }) => {
    await newTask('Fold the laundry')
    await calendar.open()
    await calendar.scrollTo('16:00')
    await discuss(calendar, 'Fold the laundry')
    await calendar.talk.locator('.chip').first().click()
    await expect(offer(calendar)).toBeVisible({ timeout: 60_000 })
    const [whole, sheet, grid] = await Promise.all(
      [page.locator('.wd'), page.locator('.side.low'), calendar.grid].map(part => part.boundingBox()),
    )
    expect(sheet.x - whole.x).toBeGreaterThanOrEqual(11.5)
    expect(whole.x + whole.width - sheet.x - sheet.width).toBeGreaterThanOrEqual(11.5)
    expect(whole.y + whole.height - sheet.y - sheet.height).toBeGreaterThanOrEqual(11.5)
    expect(sheet.y - grid.y).toBeGreaterThan(150)
  })
})
