import { rm } from 'node:fs/promises'
import { Calendar } from './calendar.js'
import { expect, FRI, SUN, test, TODAY } from './fixtures.js'

// "Somebody wrote something and did not save it": the words are gone only after a clear yes.

const beside = { x: 1300, y: 20 }

test('a click beside a form with words asks first, "Go on" keeps them, "Throw away" saves nothing', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.write('Call the plumber')
  await page.mouse.click(beside.x, beside.y)
  await expect(calendar.window).toContainText('Throw away what you wrote?')
  await calendar.button('Go on').click()
  await expect(calendar.title).toHaveValue('Call the plumber')

  await page.mouse.click(beside.x, beside.y)
  await calendar.button('Throw away').click()
  await calendar.expectClosed()
  expect(await server.tasks({ text: 'plumber', state: 'all' })).toEqual([])
})

test('the button "Close" asks too', async ({ calendar }) => {
  await calendar.open()
  await calendar.write('Call the plumber')
  await calendar.throwAway()
})

test('Escape in a form with words asks first', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.write('Call the plumber')
  await page.keyboard.press('Escape')
  await expect(calendar.window).toContainText('Throw away what you wrote?')
})

test('Escape in the form of a changed task asks first', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.edit('Dentist')
  await calendar.title.fill('Dentist, with the X-ray pictures')
  await page.keyboard.press('Escape')
  await expect(calendar.window).toContainText('Throw away what you wrote?')
})

test('a form without words or without a change closes at once', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.newForm()
  await page.mouse.click(beside.x, beside.y)
  await calendar.expectClosed()
  await calendar.edit('Dentist')
  await page.mouse.click(beside.x, beside.y)
  await calendar.expectClosed()
})

test.describe('other windows ask first too', () => {
  const closeWithQuestion = async calendar => {
    await calendar.window.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(calendar.window).toContainText('Throw away what you wrote?')
  }

  test('a habit and a list', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.tab('Habits')
    await calendar.button('New habit').first().click()
    await calendar.window.getByRole('textbox', { name: 'Name' }).fill('Stretch')
    await closeWithQuestion(calendar)
    await calendar.button('Throw away').click()

    await calendar.tab('Tasks')
    await calendar.button('New list or folder').click()
    await page.getByRole('menuitem', { name: 'New list' }).click()
    await calendar.window.getByRole('textbox', { name: 'Name' }).fill('Garden')
    await closeWithQuestion(calendar)
  })

  test('the hour of one day of a habit, and the normal week', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.edit('Learn Spanish', { day: SUN })
    await calendar.time.fill('20:15')
    await closeWithQuestion(calendar)
    await calendar.button('Throw away').click()

    await calendar.menu('Places and the normal week')
    await calendar.window.getByRole('button', { name: /^Monday/ }).click()
    await calendar.window.getByRole('radio', { name: 'Home' }).click()
    await closeWithQuestion(calendar)
    await page.keyboard.press('Escape')
    await calendar.expectClosed()
  })
})

test.describe('the page loads again while a form is open', () => {
  const words = 'Call the plumber tomorrow 9:00'

  test('the words of a new task are there again, and a second page does not take them', async ({
    calendar,
    context,
    page,
  }) => {
    await calendar.open()
    await calendar.write(words)
    const second = new Calendar(await context.newPage(), {})
    await second.open()
    await second.page.waitForTimeout(300)
    await second.expectClosed()

    await page.reload()
    await expect(calendar.title).toHaveValue(words)
    await calendar.expectMessage('Not saved yet')
  })

  test('the changes of a task are there again, and "Save" saves them', async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.edit('Dentist')
    await calendar.moreFields()
    await calendar.note.fill('Bring the X-ray pictures')
    await page.reload()
    await expect(calendar.note).toHaveValue('Bring the X-ray pictures')
    await calendar.save()
    await calendar.expectMessage('Saved: Dentist')
    const [{ owner }] = await server.blocks('Dentist')
    expect((await server.item(owner.slice('item:'.length))).note).toBe('Bring the X-ray pictures')
  })

  test('on the next day "tomorrow" is still the day that it was', async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.write(words)
    await server.restart({ now: `${FRI}T08:00` })
    await page.reload()
    await calendar.add()
    await calendar.expectMessage('Added: Call the plumber')
    expect(await server.times('Call the plumber')).toEqual([`${FRI} 09:00 to 09:30`])
  })

  for (const [name, finish] of [
    ['"Add"', calendar => calendar.add()],
    ['"Throw away"', calendar => calendar.throwAway()],
  ])
    test(`after ${name} they do not come again`, async ({ calendar, page }) => {
      await calendar.open()
      await calendar.write(words)
      await finish(calendar)
      await calendar.expectClosed()
      await page.reload()
      await calendar.settled()
      await page.waitForTimeout(300)
      await calendar.expectClosed()
    })

  test('after four days they do not come again', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.write(words)
    await page.clock.setFixedTime(Date.now() + 4 * 86_400_000)
    await page.reload()
    await calendar.settled()
    await page.waitForTimeout(300)
    await calendar.expectClosed()
  })

  test('the calendar of somebody else in the same browser does not show them', async ({ calendar, page, server }) => {
    await calendar.open()
    const thingsOfFriday = page.waitForResponse(answer => answer.url().includes(`/range?from=${FRI}`))
    await calendar.write(words)
    await (await thingsOfFriday).finished()
    const { folder } = server
    await server.kill()
    server.folder = null
    await server.start()
    await rm(folder, { recursive: true })
    await page.reload()
    await calendar.settled()
    await page.waitForTimeout(300)
    await calendar.expectClosed()
  })
})

test.describe('the button "Back" of the phone', { tag: '@phone' }, () => {
  test('closes the form, and asks when there are words', async ({ calendar, page }) => {
    await calendar.open()
    await calendar.edit('Dentist')
    await page.goBack()
    await calendar.expectClosed()
    await expect(calendar.dayHead(TODAY)).toBeVisible()

    await calendar.edit('Dentist')
    await calendar.title.fill('Dentist, with the X-ray pictures')
    await page.goBack()
    await expect(calendar.window).toContainText('Throw away what you wrote?')
    await calendar.button('Go on').click()
    await expect(calendar.title).toHaveValue('Dentist, with the X-ray pictures')
  })

  test('goes to the page before when no form is open', async ({ calendar, page }) => {
    await page.goto('about:blank')
    await calendar.open()
    await calendar.edit('Dentist')
    await calendar.closeWindow()
    await page.goBack()
    await expect(page).toHaveURL('about:blank')
  })
})

test.describe('a slow line', () => {
  /** The first new task waits on the way. `lose` ends its request without an answer. */
  async function holdTheFirst(page) {
    let lose
    const isLost = new Promise(resolve => (lose = resolve))
    await page.route(
      '**/api/item',
      async route => {
        await isLost
        await route.abort().catch(() => {}) // The page can be gone.
      },
      { times: 1 },
    )
    return lose
  }

  test('a task that fails while the next form is open comes back after it', async ({ calendar, page, problems }) => {
    problems.expect(/ERR_FAILED/)
    const lose = await holdTheFirst(page)
    await calendar.open()
    await calendar.write('Paint the door saturday 10:00')
    await calendar.add()
    await calendar.write('Buy stamps saturday 12:00')
    lose()
    await calendar.expectMessage('No connection to the calendar')
    await expect(calendar.title).toHaveValue('Buy stamps saturday 12:00')
    await calendar.add()
    await expect(calendar.title).toHaveValue('Paint the door saturday 10:00')
    await calendar.add()
    await calendar.expectClosed()
    await expect(calendar.block('Paint the door')).toBeVisible()
    await expect(calendar.block('Buy stamps')).toBeVisible()
  })

  test('the page loads again before a new task is saved: its words are there again', async ({ calendar, page }) => {
    const lose = await holdTheFirst(page)
    await calendar.open()
    await calendar.write('Paint the door saturday 10:00')
    await calendar.add()
    await calendar.expectClosed()
    await page.reload()
    await expect(calendar.title).toHaveValue('Paint the door saturday 10:00')
    lose()
  })
})
