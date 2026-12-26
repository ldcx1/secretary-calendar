import { expect, SAT, test, TODAY } from './fixtures.js'

// "Settings, Programs": the keys of other programs, and what such a program leaves on the page.

const nameField = calendar => calendar.window.getByRole('textbox', { name: 'Name', exact: true })
const rightField = calendar => calendar.window.getByRole('combobox', { name: 'It can' })
const programs = calendar => calendar.window.getByRole('listitem')
const shownKey = calendar => calendar.window.locator('code')

const makeKey = async (calendar, name, right) => {
  await nameField(calendar).fill(name)
  await rightField(calendar).selectOption(right)
  await calendar.button('Make a key').click()
  await expect(shownKey(calendar)).toHaveText(/^cal_[\w-]{43}$/)
  return shownKey(calendar).textContent()
}

/** A request of a program: no page, no cookie, only the key. */
const ask = async (server, key, method, path, body) => {
  const headers = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  }
  const answer = await fetch(`${server.url}/api${path}`, { method, headers, body: body && JSON.stringify(body) })
  return { status: answer.status, ...(await answer.json()) }
}

const everywhere = { tag: '@everywhere' }

test(
  'a key is shown one time, works at once, and is refused after it was removed',
  everywhere,
  async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.settings('Programs')
    await expect(programs(calendar)).toHaveText(['No program has a key.'])
    await expect(calendar.window).toContainText(`${server.url}/mcp`)
    const key = await makeKey(calendar, 'Clock on the wall', 'read')
    await expect(calendar.window.getByRole('heading', { name: 'The key of Clock on the wall' })).toBeVisible()
    await expect(calendar.button('Copy', { exact: true })).toBeFocused()
    await expect(programs(calendar)).toContainText(['Clock on the wallReads, not used yet'])

    expect((await ask(server, key, 'GET', '/start')).status).toBe(200)
    await calendar.button('Done', { exact: true }).click()
    await expect(page.locator('.wd')).not.toContainText(key)
    await expect(nameField(calendar)).toHaveValue('')

    await calendar.closeWindow()
    await calendar.settings('Programs')
    await expect(programs(calendar)).toContainText(['Clock on the wallReads, used today'])
    await calendar.button('Remove the key of Clock on the wall').click()
    await expect(programs(calendar)).toContainText(['Clock on the wallRemove its key? This cannot be undone.'])
    await calendar.button('Keep it').click()
    await expect(programs(calendar)).toContainText(['Clock on the wallReads, used today'])
    expect((await ask(server, key, 'GET', '/start')).status).toBe(200)

    await calendar.button('Remove the key of Clock on the wall').click()
    await calendar.button('Remove it').click()
    await calendar.expectMessage('Clock on the wall cannot come in any more')
    await expect(programs(calendar)).toHaveText(['No program has a key.'])
    expect(await ask(server, key, 'GET', '/start')).toMatchObject({ status: 401, error: 'this key is not valid' })
  },
)

test('only with the keyboard: a name, Enter, and the key is in the clipboard', async ({ calendar, context, page }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await calendar.open()
  await calendar.settings('Programs')
  await nameField(calendar).focus()
  await page.keyboard.type('Desktop')
  await page.keyboard.press('Enter')
  await expect(calendar.button('Copy', { exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Copied')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toBe(await shownKey(calendar).textContent())
})

test('the page says what each right means, and that writing is not for an AI', async ({ calendar }) => {
  await calendar.open()
  await calendar.settings('Programs')
  await expect(rightField(calendar)).toHaveValue('propose')
  await expect(calendar.window).toContainText('nothing changes before you say yes. Choose this for an AI.')
  await rightField(calendar).selectOption('write')
  await expect(calendar.window).toContainText('It changes the calendar without a question.')
  await expect(calendar.window).toContainText('Never choose it for an AI.')
})

test('a key without a name, or with a name that is taken, is not made', async ({ calendar, problems, server }) => {
  problems.expectRefusal()
  await server.api('POST', '/keys', { name: 'Desktop', right: 'read' })
  await calendar.open()
  await calendar.settings('Programs')
  await calendar.button('Make a key').click()
  await calendar.expectMessage('the key needs a name')
  await nameField(calendar).fill('desktop')
  await calendar.button('Make a key').click()
  await calendar.expectMessage('another key has this name')
  await expect(programs(calendar)).toHaveCount(1)
})

test(
  'without an agent, the button shows that a proposal of a program waits, and you say yes',
  everywhere,
  async ({ calendar, server }) => {
    const { key } = await server.api('POST', '/keys', { name: 'Desktop', right: 'propose' })
    const item = { title: 'Walk', start: `${TODAY}T21:00`, minutes: 30 }
    const proposal = {
      title: 'A walk',
      changes: [{ do: 'add', item, why: 'Fresh air' }],
    }
    expect((await ask(server, key, 'POST', '/proposals', proposal)).status).toBe(200)

    await calendar.open()
    await calendar.button('1 proposal waits for your answer').click()
    await expect(calendar.window).toContainText('Desktop: 1 change waits for you')
    await expect(calendar.window, 'nobody is here to assign a task to').not.toContainText('Assign')
    await calendar.button('Look', { exact: true }).click()
    await expect(calendar.proposal).toContainText('The program Desktop. Nothing moves before you say yes.')
    expect(await server.blocks('Walk')).toEqual([])
    await calendar.button('Accept all').click()
    await expect.poll(() => server.times('Walk')).toEqual([`${TODAY} 21:00 to 21:30`])
  },
)

test('what a program writes has its name, and you can undo it', async ({ calendar, server }) => {
  const { key } = await server.api('POST', '/keys', { name: 'Shopping', right: 'write' })
  await ask(server, key, 'POST', '/item', {
    title: 'Buy bread',
    start: `${SAT}T10:00`,
  })
  await calendar.open()
  await calendar.edit('Buy bread')
  await calendar.moreFields()
  await expect(calendar.window).toContainText('Last changed by the program Shopping.')
  await calendar.closeWindow()
  await calendar.settings('Changes')
  const newest = calendar.window.getByRole('listitem').first()
  await expect(newest).toContainText('The program Shopping')
  await newest.getByRole('button', { name: 'Undo' }).click()
  await calendar.expectMessage('Undone: Add: Buy bread')
  expect(await server.blocks('Buy bread')).toEqual([])
})
