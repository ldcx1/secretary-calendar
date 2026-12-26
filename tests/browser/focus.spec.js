import { expect, test } from './fixtures.js'

const focusOf = async server => (await server.state()).focus

const showFocusTime = server => server.api('PUT', '/settings', { show: { focus: true } })

test('focus time is a quiet line with words for the mouse and for a screen reader', async ({
  calendar,
  page,
  server,
}) => {
  await showFocusTime(server)
  await calendar.open()
  await expect(calendar.grid.locator('.fo').first()).toHaveAttribute('title', /^Focus time, \d\d:\d\d to \d\d:\d\d: /)
  await expect(page.getByRole('list', { name: 'Focus time' })).toContainText(
    'Mon 21 Dec, 07:50 to 09:10: Write the novel',
  )
})

test('focus time is not in the calendar before a person switches it on', async ({ calendar }) => {
  await calendar.open()
  await expect(calendar.block('Review the contract')).toBeVisible()
  await expect(calendar.grid.locator('.fo')).toHaveCount(0)
})

test('the clock runs, and the bar of the calendar shows it', async ({ calendar, page, server }) => {
  await calendar.open()
  await calendar.tab('Focus')
  await page.getByRole('radio', { name: 'Stopwatch' }).click()
  await calendar.button('Start').click()
  await expect(calendar.button('Stop and keep')).toBeVisible()
  await calendar.tab('Calendar')
  await expect(page.locator('.pill')).toBeVisible()
  expect(await focusOf(server)).toBeTruthy()
})

test(
  'a focus on a task starts from its window: on a phone it stands in "More"',
  { tag: '@phone' },
  async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.edit('Review the contract')
    const start = 'Start a focus on this task'
    if (calendar.phone) {
      await calendar.button('More for this task').click()
      await page.getByRole('menuitem', { name: start }).click()
    } else {
      await calendar.button(start).click()
    }
    await calendar.expectMessage('The focus runs')
    expect((await focusOf(server)).title).toBe('Review the contract')
  },
)

test('a round ends once for all pages, and the next round runs', async ({ calendar, page, server }) => {
  await page.clock.install()
  await calendar.open()
  await calendar.tab('Focus')
  await calendar.button('Start').click()
  await expect(calendar.button('Stop and keep')).toBeVisible()
  await expect.poll(() => focusOf(server)).toBeTruthy()
  const { id } = await focusOf(server)
  await server.api('POST', '/focus/stop', { id, minutes: 25 })

  await page.clock.fastForward('25:01')
  await calendar.expectMessage('25 minutes are done. Take a break')
  await expect(calendar.messages.locator('.bad'), 'another page was faster, and that is no fault').toHaveCount(0)
  expect(await focusOf(server)).toBeNull()

  await calendar.button(/^Next round: Focus/).click()
  await expect(calendar.button('Stop and keep')).toBeVisible()
  await expect.poll(() => focusOf(server), 'the next round runs').toBeTruthy()
})

test('a round counts down, and the break after the last round is a long one', async ({ calendar, page, server }) => {
  await server.api('PUT', '/settings', { focus: { every: 2 } })
  await page.clock.install()
  await calendar.open()
  await calendar.tab('Focus')
  await calendar.button('Start').click()
  const clock = page.getByRole('timer')
  for (const [round, rest] of [
    ['first', /^[45]:/],
    ['second', /^1[45]:/],
  ]) {
    await expect(calendar.button('Stop and keep'), `the ${round} round runs`).toBeVisible()
    await calendar.tab('Calendar')
    await page.clock.fastForward('05:00')
    await expect(page.locator('.pill')).toContainText(/^(19|20):/)
    await calendar.tab('Focus')
    await page.clock.fastForward('20:01')
    await expect(page.locator('.dial')).toContainText('Break')
    await expect(clock, `the break after the ${round} round`).toHaveText(rest)
    await calendar.button(/^Next round: Focus/).click()
  }
})

test('a time that you forgot to measure: write it by hand, and take it away again', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.tab('Focus')
  await page.getByRole('combobox', { name: 'For' }).selectOption({ label: 'Write the novel' })
  await calendar.button('Add by hand').click()
  await page.getByRole('combobox', { name: 'From' }).fill('08:05')
  await calendar.button('Add', { exact: true }).dblclick()
  await calendar.expectMessage('Added')
  const mine = page.getByRole('listitem').filter({ hasText: '08:05 to 08:35' })
  await expect(mine).toContainText('Write the novel')
  await mine.getByRole('button', { name: 'Remove the focus of 08:05' }).click()
  await calendar.expectMessage('Removed')
  await expect(mine).toHaveCount(0)
  const { focus } = await server.api('GET', '/range?from=2026-12-24&to=2026-12-25')
  expect(focus.filter(({ start }) => start.endsWith('08:05'))).toEqual([])
})

test('another length of a round in the settings is the length of the next one', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.menu('Settings')
  const round = calendar.window.getByRole('combobox', { name: 'One round' })
  await round.fill('0:50')
  await round.press('Enter')
  await calendar.closeWindow()
  await calendar.tab('Focus')
  await expect(page.getByRole('radio', { name: 'Rounds of 50 min' })).toBeVisible()
  await calendar.button('Start').click()
  await expect(page.getByText('of 50 minutes')).toBeVisible()
})
