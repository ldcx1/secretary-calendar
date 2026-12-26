import { linesOfAgents } from '../../web/src/boards/lines.js'
import { middle } from './calendar.js'
import { expect, FRI, test, TODAY, TUE, WED } from './fixtures.js'

const COPY = 'Copy the photos to the archive'
const QUOTES = 'Check the quotes of chapter two'

/** The lines of the agents on a day, or the one with this title. */
const lines = (calendar, day, title) => {
  const all = calendar.column(day).locator('.rn .rb')
  return title ? all.filter({ has: calendar.page.locator('b', { hasText: title }) }) : all
}
const card = calendar => calendar.window.locator('.card.cards')
const waiting = calendar => calendar.panel.locator('.wait')

const seenBy = server => server.api('POST', '/host/cards', { from: '2026-12-21', to: '2026-12-28' })
const starts = async server => (await seenBy(server)).starts.map(({ title, start }) => `${title} ${start}`)
const cardOf = async (server, id) => (await seenBy(server)).work.find(work => work.id === id)
const giveToAnAgent = (server, id, more) =>
  server.api('POST', '/host/assign', { agent: 'helper', what: 'do', wish: '', scope: { ids: [id] }, ...more })

/** A task of this evening. */
const taskAt = (server, title, hour = '18') =>
  server.add(title, { start: `${TODAY}T${hour}:00`, end: `${TODAY}T${hour}:30`, all_day: false })

async function openEvening(calendar) {
  await calendar.open()
  await calendar.scrollTo('16:00')
}

async function openBoardSettings(calendar) {
  await calendar.menu('Settings')
  await calendar.window.getByRole('button', { name: 'Agents' }).click()
  await expect(calendar.window).toContainText('Boards of the agents')
}

test.describe('some boards', () => {
  test.use({ boards: 'some' })

  test('a run is a thin line, runs beside each other are one line, and the last one ends now', async ({ calendar }) => {
    await calendar.open()
    await calendar.scrollTo('01:30')
    const today = lines(calendar, TODAY)
    await expect(today.locator('b')).toHaveText([
      '6 runs',
      'Make small pictures for the shop',
      'Write the text for the back cover',
      'Look for old articles about river mills',
    ])
    await expect(today.first()).toHaveAttribute('aria-label', 'Agents: 6 runs, helper, Thu 24 Dec, 03:05')
    const column = await calendar.column(TODAY).boundingBox()
    const wide = await today.first().boundingBox()
    expect(wide.width, 'where the owner has nothing the line is wide').toBeGreaterThan(column.width * 0.85)
    await expect(calendar.column(TODAY).locator('.rn.live')).toHaveCount(1)
    await expect(today.last()).toHaveAttribute('aria-label', /09:35 until now$/)
    await expect(calendar.column(TODAY).locator('.rn.plan')).toHaveCount(0)

    await calendar.scrollTo('08:00')
    const live = await today.last().boundingBox()
    const [start, now] = [await calendar.slot(TODAY, '09:35'), await calendar.slot(TODAY, '10:20')]
    expect(Math.abs(live.y - start.y)).toBeLessThan(7)
    expect(Math.abs(live.y + live.height - now.y)).toBeLessThan(7)
  })

  const besideOwner = 'beside a thing of the owner only the robot of a line stands at the edge, and it lies on nothing'
  test(besideOwner, { tag: '@everywhere' }, async ({ calendar }) => {
    await calendar.open()
    await calendar.scrollTo('08:00')
    await expect(calendar.column(TODAY).locator('.rn.live')).toHaveClass(/slim/)
    expect((await lines(calendar, TODAY).last().boundingBox()).width).toBeLessThan(18)
    await expect(lines(calendar, TODAY).last().locator('.ic')).toBeVisible()
    const covered = await calendar.grid.evaluate(grid => {
      const touch = (one, two) =>
        one.left < two.right - 1 && two.left < one.right - 1 && one.top < two.bottom - 1 && two.top < one.bottom - 1
      const own = [...grid.querySelectorAll('.ln :is(.ev, .fr)')]
      return [...grid.querySelectorAll('.ln .rn')].flatMap(line =>
        own
          .filter(thing => touch(thing.getBoundingClientRect(), line.getBoundingClientRect()))
          .map(thing => thing.innerText),
      )
    })
    expect(covered).toEqual([])
    await expect(calendar.grid.locator('.rn :is(.ring, .warn)')).toHaveCount(0)
  })

  test('the line of now leaves no stub between a block and a robot', { tag: '@phone' }, async ({ calendar }) => {
    await calendar.open()
    const isStub = await calendar.block('Review the contract').evaluate(block => {
      const line = document.querySelector('.nl')
      line.style.pointerEvents = 'auto'
      const { top, height } = line.getBoundingClientRect()
      const behindTheBlock = block.getBoundingClientRect().right + 2
      return document.elementsFromPoint(behindTheBlock, top + height / 2).includes(line)
    })
    expect(isStub).toBe(false)
  })

  test('the lines make no overlap', async ({ calendar, page, server }) => {
    expect((await seenBy(server)).runs.length).toBeGreaterThan(5)
    await calendar.open()
    await calendar.write('Sort the paper today 05:15 for 30m')
    await expect(calendar.window).toContainText('05:15 to 05:45')
    await expect(calendar.window).not.toContainText('Overlaps')
    await page.keyboard.press('Enter')
    await expect(calendar.block('Sort the paper')).toBeVisible()
    expect((await server.blocks('Sort the paper'))[0].conflict).toBe(false)
    const beside = calendar.column(TODAY).locator('.rn', { hasText: 'Make small pictures for the shop' })
    await expect(beside).toHaveClass(/slim/)
  })

  test('a click shows the state and the result, and a list shows each run', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.scrollTo('01:30')
    await lines(calendar, WED, 'Compare three printers for the zine').click()
    await expect(card(calendar)).toContainText('helper, done')
    await expect(card(calendar)).toContainText('Wed 23 Dec, 02:00–02:52 (52 min). Board: Studio')
    await expect(card(calendar)).toContainText('Printer B is the best one')
    await expect(card(calendar)).not.toContainText(/Add to the calendar|Save|Start now/)
    await calendar.button('Open the board').click()
    await expect.poll(() => page.evaluate(() => window.went_to_the_board)).toBe(true)

    await lines(calendar, TODAY, '6 runs').click()
    await expect(card(calendar)).toContainText(/^6 runs of agents/)
    await expect(card(calendar).getByRole('listitem')).toHaveCount(6)
    await card(calendar).getByText('Read the invoice number 3').click()
    await expect(card(calendar)).toContainText('It is paid.')
    await card(calendar).getByRole('button', { name: 'Back' }).click()
    await expect(card(calendar)).toContainText('Read the invoice number 5')
    await page.keyboard.press('Escape')
    await calendar.expectClosed()
  })

  test('a title and a result are plain text, also a very long one', async ({ calendar, page, server }) => {
    const bad = '<img src=x onerror="window.wasRun=1"><script>window.wasRun=1</script>[a](javascript:alert(1))'
    const long = 'word'.repeat(80)
    const result = `${bad}\n${'line\n'.repeat(60)}`
    const night = [[`${TODAY}T01:00`, `${TODAY}T01:40`, 'completed']]
    const stopped = [[`${TUE}T04:00`, `${TUE}T04:20`, 'blocked']]
    await server.board('put', 'default', bad, 'writer', 'done', night, result)
    await server.board('put', 'books', long, 'writer', 'blocked', stopped, '', bad, 'question', `${TUE}T04:20`)
    await calendar.open()
    await calendar.scrollTo('00:30')
    await lines(calendar, TODAY, bad).click()
    await expect(card(calendar)).toContainText('<script>')
    const { height } = page.viewportSize()
    const top = (await card(calendar).boundingBox()).y
    const foot = await card(calendar).locator('footer').boundingBox()
    expect(top, 'inside the page').toBeGreaterThanOrEqual(8)
    expect(height - foot.y - foot.height, 'inside the page').toBeGreaterThanOrEqual(8)
    await page.keyboard.press('Escape')

    await waiting(calendar).filter({ hasText: 'wordword' }).click()
    await expect(card(calendar)).toContainText('javascript:alert')
    expect(await card(calendar).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await expect(page.locator('.wd :is(img, a[href^="javascript"])')).toHaveCount(0)
    expect(await page.evaluate(() => window.wasRun)).toBeUndefined()
  })

  test('a planned start is a dashed line: pull it to another hour', async ({ calendar, server }) => {
    await calendar.open()
    await calendar.scrollTo('01:00')
    const line = lines(calendar, FRI, COPY)
    await expect(calendar.column(FRI).locator('.rn.plan')).toHaveCount(1)
    const from = middle(await line.boundingBox())
    const down = (await calendar.slot(FRI, '04:15')).y - (await calendar.slot(FRI, '02:00')).y
    await calendar.pull(
      from,
      { x: from.x + 3, y: from.y + down },
      { during: () => expect(calendar.hint).toContainText('helper starts Fri 25 Dec, 04:15') },
    )
    await expect(line).toHaveAttribute('aria-label', /04:15/)
    expect(await starts(server)).toEqual([`${COPY} ${FRI}T04:15`])
    await expect(calendar.window, 'the pull is no click').toHaveCount(0)
  })

  test('a start in the past is refused: the line goes back, and the board has the old hour', async ({
    calendar,
    problems,
    server,
  }) => {
    problems.expectRefusal()
    await calendar.open()
    await calendar.scrollTo('01:00')
    const line = lines(calendar, FRI, COPY)
    const { y } = await line.boundingBox()
    await calendar.pull(middle(await line.boundingBox()), await calendar.slot(WED, '05:00'), {
      during: () => expect(calendar.hint).toContainText('That is over'),
    })
    await expect(calendar.messages.locator('.bad')).toBeVisible()
    expect(await starts(server)).toEqual([`${COPY} ${FRI}T02:00`])
    await expect.poll(async () => Math.abs((await line.boundingBox())?.y - y)).toBeLessThan(2)
  })

  test('the hour of a start by hand, and "Start now"', async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.scrollTo('01:00')
    await lines(calendar, FRI, COPY).click()
    await expect(card(calendar)).toContainText('helper: a planned start')
    const save = card(calendar).locator('footer .main')
    await expect(save, 'nothing is new').toBeDisabled()
    const hour = calendar.window.getByRole('combobox', { name: 'It starts at' })
    await hour.click()
    await hour.fill('3:07')
    await page.keyboard.press('Enter')
    await save.click()
    await calendar.expectMessage('helper starts Fri 25 Dec, 03:07')
    expect(await starts(server)).toEqual([`${COPY} ${FRI}T03:07`])

    await lines(calendar, FRI, COPY).click()
    await calendar.button('Start now').click()
    await calendar.expectMessage('helper starts in a moment')
    expect(await starts(server)).toEqual([])
    await expect(calendar.grid.locator('.rn.plan')).toHaveCount(0)
  })

  test('what waits for you stands in the panel, and pulled to an hour it is a task', async ({ calendar, server }) => {
    const others = [/^Which photo goes on the cover\?/, /^Write the text for the back cover/]
    await calendar.open()
    await expect(waiting(calendar), 'the oldest first').toHaveText([/^Check the quotes of chapter two/, ...others])
    await expect(waiting(calendar).first()).toContainText('writer gave up, Tue 22 Dec')
    await calendar.scrollTo('08:00')
    await calendar.pullTo(waiting(calendar).first(), FRI, '11:00')
    const task = `Look at: ${QUOTES}`
    await expect(calendar.block(task)).toBeVisible()
    expect(await server.times(task)).toEqual([`${FRI} 11:00 to 11:30`])
    await expect(waiting(calendar), 'it stands in the calendar, so it does not stand here too').toHaveText(others)

    const [{ owner }] = await server.blocks(task)
    const link = await cardOf(server, owner.slice(5))
    await server.board('move', link.board, link.card, 'done', 'blocked')
    await calendar.open()
    await calendar.edit(task)
    await expect(calendar.window).toContainText('The card is finished. You can tick this task.')
    expect((await server.blocks(task))[0].state, 'the task does not go away by itself').toBe('open')
  })

  test('look at a card on a day, and at an hour', async ({ calendar, page, server }) => {
    await calendar.open()
    await waiting(calendar).first().click()
    await expect(card(calendar)).toContainText('When do you look at it?')
    await card(calendar).locator('footer .main').click()
    await calendar.expectMessage('In your calendar: Thu 24 Dec')
    expect(await server.times(`Look at: ${QUOTES}`)).toEqual([TODAY])

    await waiting(calendar).filter({ hasText: 'Which photo goes' }).click()
    await calendar.time.click()
    await calendar.time.fill('16:45')
    await page.keyboard.press('Enter')
    await card(calendar).locator('footer .main').click()
    await calendar.expectMessage('In your calendar: Thu 24 Dec, 16:45')
    expect(await server.times('Look at: Which photo goes on the cover?')).toEqual([`${TODAY} 16:45 to 17:15`])
  })

  test('"Assign" does not offer an agent that is off, also when it is the secretary', async ({
    calendar,
    page,
    server,
  }) => {
    await server.api('PUT', '/settings', { secretary: 'helper' })
    await page.route('**/api/host/can', async route => {
      const answer = await route.fetch()
      const can = await answer.json()
      const agents = can.agents.map(agent => ({ ...agent, off: agent.name === 'helper' }))
      await route.fulfill({ response: answer, json: { ...can, agents } })
    })
    await taskAt(server, 'Order the envelopes')
    await openEvening(calendar)
    await calendar.edit('Order the envelopes')
    await calendar.button('Assign').click()
    const agents = calendar.window.getByRole('combobox', { name: 'Agent' })
    await expect(agents).toHaveValue('default')
    await expect(agents.getByRole('option')).toHaveCount(2)
  })

  test('a task goes to an agent with an hour for the start', async ({ calendar, page, server }) => {
    await taskAt(server, 'Order the envelopes')
    const far = await taskAt(server, 'Buy the glue', '19')
    await giveToAnAgent(server, far, { at: '2027-01-15T02:00' })
    await openEvening(calendar)
    await calendar.edit('Order the envelopes')
    await calendar.button('Assign').click()
    await calendar.window.getByText('Do it', { exact: true }).click()
    await calendar.window.getByRole('combobox', { name: 'Agent' }).selectOption('helper')
    await calendar.window.getByRole('combobox', { name: 'It starts' }).selectOption('at')
    await expect(calendar.window).toContainText('helper starts tonight at 02:00.')
    await calendar.time.click()
    await calendar.time.fill('2:37')
    await page.keyboard.press('Enter')
    await calendar.window.locator('footer .main').click()
    await expect(calendar.window).toContainText('starts Fri 02:37')
    expect(await starts(server)).toContain(`Order the envelopes ${FRI}T02:37`)
    expect(await server.times('Order the envelopes'), 'the time of the owner stays').toEqual([
      `${TODAY} 18:00 to 18:30`,
    ])

    await calendar.closeWindow()
    await calendar.edit('Order the envelopes')
    await expect(calendar.window).toContainText('starts Fri 02:37')
    await calendar.closeWindow()
    await calendar.edit('Buy the glue')
    await expect(calendar.window).toContainText('starts 15 Jan 02:00')
  })

  test('a task says what its card does, and shows the last lines of the result', async ({ calendar, server }) => {
    const id = await taskAt(server, 'Order the envelopes')
    await giveToAnAgent(server, id)
    const { board, card: key } = await cardOf(server, id)
    await server.board('move', board, key, 'running', 'ready')
    await openEvening(calendar)
    await expect(calendar.block('Order the envelopes')).toContainText('runs')

    const result = 'one\ntwo\nthree\nfour\nfive\nThe envelopes come on Monday.'
    await server.board('move', board, key, 'done', 'running', { result })
    await openEvening(calendar)
    await expect(calendar.block('Order the envelopes')).toContainText('done')
    await calendar.edit('Order the envelopes')
    const note = calendar.window.locator('.agent-note')
    await expect(note).toContainText('The envelopes come on Monday.')
    await expect(note.getByText(/^one$/)).toHaveCount(0)
  })

  test('a tick leaves the card of the agent alone', async ({ calendar, server }) => {
    const id = await taskAt(server, 'Buy the glue')
    await giveToAnAgent(server, id)
    await openEvening(calendar)
    await calendar.button('Done: Buy the glue').click()
    await calendar.expectMessage('Done: Buy the glue. The agent still works on its card')
    expect((await cardOf(server, id)).state).toBe('ready')
  })

  test('to remove a task asks once about its card', async ({ calendar, page, server }) => {
    const links = {}
    for (const [title, hour] of [
      ['Order the envelopes', '18'],
      ['Buy the glue', '19'],
      ['Cut the cards', '20'],
    ]) {
      const id = await taskAt(server, title, hour)
      await giveToAnAgent(server, id)
      links[title] = await cardOf(server, id)
    }
    const statusOf = async title => (await server.board('card', links[title].board, links[title].card)).status
    const remove = async title => {
      await calendar.edit(title)
      await calendar.button('More for this task').click()
      await page.getByRole('menuitem', { name: 'Remove' }).click()
      await expect(calendar.window).toContainText('An agent has this task')
    }
    await openEvening(calendar)
    await remove('Order the envelopes')
    await calendar.button('Cancel').click()
    expect(await server.blocks('Order the envelopes')).toHaveLength(1)

    await remove('Order the envelopes')
    await calendar.button('Remove only the task').click()
    await expect(calendar.block('Order the envelopes')).toHaveCount(0)
    expect(await statusOf('Order the envelopes')).toBe('ready')

    await remove('Buy the glue')
    await calendar.button('Remove, and stop the card too').click()
    await expect(calendar.block('Buy the glue')).toHaveCount(0)
    expect(await statusOf('Buy the glue')).toBe('blocked')

    await calendar.tab('Tasks')
    await page.getByRole('checkbox', { name: 'Choose Cut the cards' }).click()
    await page.getByRole('checkbox', { name: 'Choose Call the printer' }).click()
    await page.locator('.many').getByRole('button', { name: 'Remove' }).click()
    await expect(calendar.window).toContainText('An agent has one of these tasks')
    await expect(calendar.button('Remove only the tasks')).toBeVisible()
    await calendar.button('Remove, and stop the card too').click()
    await expect(page.locator('.page.tasks')).not.toContainText('Cut the cards')
    expect(await statusOf('Cut the cards')).toBe('blocked')
  })

  test('the runs are a sign in the month and a line in the agenda', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.view('Month')
    await expect(calendar.grid.locator('.as')).toHaveCount(4)
    await expect(calendar.grid.locator('.as[title*="9 runs of agents"]')).toHaveCount(1)
    await expect(calendar.grid.locator('.rn')).toHaveCount(0)
    await calendar.view('Agenda')
    await page.getByText('9 runs of agents').click()
    await expect(card(calendar).getByRole('listitem')).toHaveCount(9)
  })

  test('the settings choose the boards and switch the lines off', async ({ calendar, server }) => {
    const settings = async () => (await server.state()).settings.cards
    await calendar.open()
    await openBoardSettings(calendar)
    await calendar.turn(/^Books/, false)
    await expect(waiting(calendar)).toHaveCount(1)
    expect((await settings()).boards).toEqual(['default'])
    await expect(calendar.window).not.toContainText('With the title')
    await calendar.turn(/^Remind me when a card/)
    await expect(calendar.window).toContainText('With the title of the card')
    expect(await settings()).toMatchObject({ remind: true, title: false })

    await calendar.window.getByRole('button', { name: 'Calendar', exact: true }).click()
    await calendar.turn(/^Runs of the agents/, false)
    await expect(calendar.grid.locator('.rn')).toHaveCount(0)
    expect((await settings()).on).toBe(false)
    await expect(waiting(calendar), 'what waits stays in the panel').toHaveCount(1)
  })

  test('a card and a board that are gone', async ({ calendar, server }) => {
    const id = await taskAt(server, 'Order the envelopes')
    await giveToAnAgent(server, id)
    const link = await cardOf(server, id)
    await openEvening(calendar)
    await expect(calendar.block('Order the envelopes')).toContainText('waits for a start')
    await server.board('forget', link.board, link.card)
    await openEvening(calendar)
    await calendar.edit('Order the envelopes')
    await expect(calendar.window).toContainText('the card is gone')
    expect((await server.blocks('Order the envelopes'))[0].state).toBe('open')

    await server.board('forget', 'books')
    await server.board('forget', 'default')
    await calendar.open()
    await expect(calendar.block('Order the envelopes')).toBeVisible()
    await expect(calendar.page.locator('.rn, .side .wait, .toasts .bad')).toHaveCount(0)
  })

  test('500 cards, and two boards with the same name', async ({ calendar, page, server }) => {
    await server.board('make', 'other', 'Studio')
    const put = n => {
      const time = `${TUE}T${String(Math.floor(n / 30) % 24).padStart(2, '0')}:${String((n * 2) % 60).padStart(2, '0')}`
      const waits = n < 60
      const run = [time, time, waits ? 'blocked' : 'completed']
      const why = waits ? 'question' : null
      const state = waits ? 'blocked' : 'done'
      return server.board('put', 'other', `Card ${n}`, 'helper', state, [run], 'ok', '', why, `${TUE}T09:00`)
    }
    for (let first = 0; first < 500; first += 25) {
      await Promise.all(Array.from({ length: 25 }, (_, n) => put(first + n)))
    }
    const start = Date.now()
    await calendar.open()
    await expect.poll(() => calendar.grid.locator('.rn').count()).toBeGreaterThan(4)
    expect(Date.now() - start, 'milliseconds').toBeLessThan(6000)
    expect(await calendar.grid.locator('.rn').count(), 'the runs of one hour are one line').toBeLessThan(60)
    await expect(page.locator('.more-waits')).toHaveText(/^And \d+ more on the board\.$/)
    await openBoardSettings(calendar)
    const names = await calendar.window.getByText(/^Studio/).allTextContents()
    expect(new Set(names).size, names.join()).toBe(2)
  })

  test('the keyboard reaches a line, and Escape comes back to it', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.scrollTo('01:30')
    const line = lines(calendar, TODAY, '6 runs')
    await line.press('Enter')
    await expect(card(calendar)).toBeVisible()
    await page.keyboard.press('Escape')
    await calendar.expectClosed()
    await expect(line).toBeFocused()
  })

  test.describe('with a finger', { tag: '@phone' }, () => {
    test('a tap opens a line, and a card that waits', async ({ calendar, page }) => {
      await calendar.open()
      await calendar.scrollTo('02:00')
      await lines(calendar, TODAY, '6 runs').tap()
      await expect(card(calendar)).toBeVisible()
      await page.keyboard.press('Escape')
      await calendar.expectClosed()
      await calendar.button('Things without a time (S)').click()
      await waiting(calendar).first().tap()
      await expect(card(calendar)).toContainText('Add to the calendar')
    })

    test('the letters of the places are whole in the month, also on a day with agents', async ({ calendar }) => {
      await calendar.open()
      await calendar.view('Month')
      const letters = calendar.grid.locator('.dc .pi')
      await expect(letters.filter({ hasText: '·' }).first()).toBeVisible()
      const cut = await letters.evaluateAll(all => all.filter(el => el.scrollWidth > el.clientWidth).length)
      expect(cut).toBe(0)
    })

    test('holding a planned start pulls it to another hour', async ({ calendar, server }) => {
      await calendar.open()
      await calendar.button('Forward').click()
      await expect(calendar.dayHead(FRI)).toBeVisible()
      await calendar.scrollTo('01:00')
      const from = middle(await lines(calendar, FRI, COPY).boundingBox())
      const down = (await calendar.slot(FRI, '05:00')).y - (await calendar.slot(FRI, '02:00')).y
      await calendar.pull(from, { x: from.x, y: from.y + down })
      await expect.poll(async () => (await starts(server))[0]).toMatch(/2026-12-25T0[45]:/)
    })
  })
})

test.describe('a Hermes that cannot plan a start', () => {
  test.use({ boards: 'old' })

  test('it says so, and "now" works', async ({ calendar, server }) => {
    await taskAt(server, 'Order the envelopes')
    await openEvening(calendar)
    await calendar.edit('Order the envelopes')
    await calendar.button('Assign').click()
    await calendar.window.getByText('Do it', { exact: true }).click()
    await expect(calendar.window).toContainText('The board of Hermes cannot start a card at a time')
    await expect(calendar.window.getByRole('combobox', { name: 'It starts' })).toBeDisabled()
    await calendar.window.locator('footer .main').click()
    await expect.poll(async () => (await seenBy(server)).work.length).toBe(1)
  })
})

for (const [boards, about] of [
  ['none', 'no board'],
  ['broken', 'a board that this plugin cannot read'],
]) {
  test.describe(about, () => {
    test.use({ boards })

    test('it is no error, and a new task still works', async ({ calendar, page, server }) => {
      await calendar.open()
      await expect(page.locator('.rn, .side .wait, .toasts .bad')).toHaveCount(0)
      const seen = await seenBy(server)
      expect([seen.on, seen.runs.length]).toEqual([false, 0])
      expect(Boolean(seen.problem)).toBe(boards === 'broken')
      await calendar.write('Read the mail 17:10')
      await page.keyboard.press('Enter')
      await expect(calendar.block('Read the mail')).toBeVisible()
    })
  })
}

test('runs side by side are one line, also when the first one goes over midnight', () => {
  const run = (id, start, end) => ({ id, start, end, agent: 'helper', state: 'done', title: id })
  const runs = [
    run('all night', `${TUE}T22:00`, `${WED}T10:00`),
    run('late', `${TUE}T23:00`, `${TUE}T23:30`),
    run('morning', `${WED}T09:00`, `${WED}T11:00`),
  ]
  const lines = linesOfAgents({ on: true, starts: [], runs }, [], `${TODAY}T10:20`)
  expect(lines.map(({ start, end, cards }) => [start, end, cards.length])).toEqual([
    [`${TUE}T22:00`, `${WED}T00:00`, 2],
    [`${WED}T00:00`, `${WED}T11:00`, 2],
  ])
})
