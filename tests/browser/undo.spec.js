import { expect, FRI, SAT, test, TODAY } from './fixtures.js'

const removeInTheForm = async (calendar, title) => {
  await calendar.edit(title)
  await calendar.button(/^More for this/).click()
  await calendar.page.getByRole('menuitem', { name: 'Remove' }).click()
}

test('create, remove, undo, undo again: the task is there, and then it never was', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.write('Paint the fence saturday 15:00')
  await page.keyboard.press('Enter')
  const fence = calendar.block('Paint the fence')
  await expect(fence).toBeVisible()
  await removeInTheForm(calendar, 'Paint the fence')
  await expect(fence).toHaveCount(0)

  await page.keyboard.press('Control+z')
  await expect(fence).toBeVisible()
  expect(await server.times('Paint the fence')).toEqual([`${SAT} 15:00 to 15:30`])
  await page.keyboard.press('Control+z')
  await expect(fence).toHaveCount(0)
  expect(await server.tasks({ text: 'fence', state: 'all' })).toEqual([])
})

test('one undo too many changes nothing', async ({ calendar, page, server }) => {
  const before = await server.blocks()
  await calendar.open()
  await calendar.write('Paint the fence saturday 15:00')
  await page.keyboard.press('Enter')
  await expect(calendar.block('Paint the fence')).toBeVisible()
  await page.keyboard.press('Control+z')
  await calendar.expectMessage('Undone')
  await page.keyboard.press('Control+z')
  await calendar.expectMessage('Nothing to undo')
  await expect(calendar.block('Paint the fence')).toHaveCount(0)
  expect(await server.blocks()).toEqual(before)
})

for (const first of ['Ctrl Z', 'the button']) {
  test(`${first} and Ctrl Z at once over a slow line take back two changes`, async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.pullTo(calendar.block('Order paint samples'), SAT, '13:00')
    await calendar.expectMessage('13:00')
    await calendar.pullTo(calendar.block('Order paint samples'), SAT, '15:00')
    await calendar.expectMessage('15:00')
    await page.route('**/api/undo', async route => {
      await new Promise(resolve => setTimeout(resolve, 300))
      await route.continue()
    })
    await (first === 'Ctrl Z' ? page.keyboard.press('Control+z') : calendar.undo())
    await page.keyboard.press('Control+z')
    await expect(calendar.block('Order paint samples', { day: FRI })).toBeVisible()
    expect(await server.times('Order paint samples')).toEqual([`${FRI} 10:00 to 10:30`])
  })
}

test('Ctrl Z in a field takes back the words, not the last change of the calendar', async ({
  calendar,
  page,
  server,
}) => {
  await calendar.open()
  await calendar.pullTo(calendar.block('Order paint samples'), SAT, '13:00')
  await calendar.expectMessage('Sat 26 Dec')
  await calendar.newForm()
  await page.keyboard.type('Buy stamps')
  await page.keyboard.press('Control+z')
  await expect(calendar.title).not.toHaveValue('Buy stamps')
  expect(await server.times('Order paint samples')).toEqual([`${SAT} 13:00 to 13:30`])
})

test('undo of a step that something newer stands on says so, and breaks nothing', async ({
  calendar,
  problems,
  server,
}) => {
  problems.expectRefusal()
  await calendar.open()
  await calendar.pullTo(calendar.block('Order paint samples'), SAT, '13:00')
  await calendar.expectMessage('Sat 26 Dec')
  const id = (await server.blocks('Order paint samples'))[0].owner.slice(5)
  await server.change(id, { start: `${FRI}T16:00`, end: `${FRI}T16:30` })
  await calendar.undo()
  await expect(calendar.messages.locator('.bad')).toBeVisible()
  expect(await server.times('Order paint samples')).toEqual([`${FRI} 16:00 to 16:30`])
})

test('a thing in the bin comes back to its day and hour', async ({ calendar, page, server }) => {
  await calendar.open()
  await removeInTheForm(calendar, 'Dentist')
  await calendar.expectMessage('In the bin: Dentist')
  await calendar.tab('Tasks')
  await page.getByRole('navigation', { name: 'Lists' }).getByRole('button', { name: 'Bin' }).click()
  const row = page.locator('.tasks .entry').filter({ hasText: 'Dentist' })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: /back/i }).click()
  await expect(row).toHaveCount(0)
  expect(await server.times('Dentist')).toEqual([`${TODAY} 15:30 to 16:15`])
})

test('a change that changed nothing offers no undo of another one', async ({ calendar }) => {
  const chooseStudio = async () => {
    await calendar.dayHead(SAT).click()
    await calendar.window.getByRole('radio', { name: 'Studio' }).click()
    await calendar.expectMessage('Studio: Sat 26 Dec')
    await calendar.expectClosed()
  }
  await calendar.open()
  await chooseStudio()
  await calendar.pullTo(calendar.block('Order paint samples'), FRI, '13:00')
  await calendar.expectMessage('Order paint samples: Fri 25 Dec')
  await chooseStudio()
  await expect(calendar.messages.locator('p').last()).toContainText('Studio: Sat 26 Dec')
  await expect(calendar.messages.locator('p').last().getByRole('button')).toHaveCount(0)
})

test('without a connection the undo is not lost: its button stays, and Ctrl Z does the same step', async ({
  calendar,
  context,
  page,
  problems,
  server,
}) => {
  problems.expectNoConnection()
  await calendar.open()
  await calendar.pullTo(calendar.block('Order paint samples'), SAT, '13:00')
  await calendar.expectMessage('13:00')
  await calendar.pullTo(calendar.block('Order paint samples'), SAT, '15:00')
  await calendar.expectMessage('15:00')
  await context.setOffline(true)
  await calendar.undo()
  await calendar.expectMessage('No connection to the calendar')
  await context.setOffline(false)
  await calendar.undo()
  await expect.poll(() => server.times('Order paint samples')).toEqual([`${SAT} 13:00 to 13:30`])
  await page.keyboard.press('Control+z')
  await expect(calendar.block('Order paint samples', { day: FRI })).toBeVisible()
  await expect(calendar.messages.getByRole('button', { name: 'Undo' })).toHaveCount(0)
})
