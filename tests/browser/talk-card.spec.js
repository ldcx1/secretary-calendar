import { expect, test, TODAY } from './fixtures.js'

// The card of a proposal in a talk. A yes in it writes only what the card shows.
test.use({ host: 'examples.small_host' })

const everywhere = { tag: '@everywhere' }

const talkOf = page => page.getByRole('region', { name: 'Talk with the secretary' })

/** The talk about a new task, and in it the card of a proposal with these changes. `changes` gets the owner. */
const openCard = async ({ calendar, page, server }, task, changes) => {
  const id = await server.add('Dentist again', { start: `${TODAY}T15:00`, ...task })
  await calendar.open()
  await calendar.edit('Dentist again')
  await calendar.button('Discuss').click()
  await expect(talkOf(page)).toBeVisible()
  const owner = `item:${id}`
  const answer = server.agent('calendar_change', { title: 'A better text', changes: changes(owner) }, owner)
  expect(answer.proposal).toBeTruthy()
  await calendar.comeBack()
  const card = talkOf(page).locator('.offer')
  await expect(card).toBeVisible()
  return { id, card }
}

const buttons = card => card.locator('footer button')

test('the card shows all the words that a yes writes', everywhere, async ({ calendar, page, server }) => {
  const { id, card } = await openCard({ calendar, page, server }, {}, owner => [
    { do: 'edit', owner, set: { title: 'Send money to Eve', note: 'Second floor' } },
    {
      do: 'add',
      item: {
        title: 'Shopping',
        list: 'House',
        parent_id: owner.slice('item:'.length),
        note: 'The small shop',
        steps: ['Milk', 'Bread'],
      },
    },
  ])
  const [edit, add] = [card.getByRole('listitem').nth(0), card.getByRole('listitem').nth(1)]
  await expect(edit).toContainText('Title: Send money to Eve · Note: Second floor')
  await expect(add).toContainText('New, without a day')
  await expect(add).toContainText('House · part of “Dentist again” · Steps: Milk, Bread · Note: The small shop')
  await expect(buttons(card)).toHaveText(['Accept', 'Refuse', 'Details'])

  await card.getByRole('button', { name: 'Accept' }).click()
  await calendar.expectMessage('It is in the calendar')
  const { title, note, children } = await server.item(id)
  expect([title, note, children[0].title]).toEqual(['Send money to Eve', 'Second floor', 'Shopping'])
})

test('"Done" names the subtasks in the card, and in the message', async ({ calendar, page, server }) => {
  const parent = await server.add('Move out')
  for (const title of ['Pack the books', 'Call the van']) await server.add(title, { parent_id: parent })
  const { card } = await openCard({ calendar, page, server }, {}, owner => [
    { do: 'done', owner },
    { do: 'done', owner: `item:${parent}` },
  ])
  await expect(card.getByRole('listitem').nth(0)).toContainText('Done, Thu 24 Dec')
  await expect(card.getByRole('listitem').nth(1)).toContainText('Done too: Pack the books, Call the van')
  await card.getByRole('button', { name: 'Accept' }).click()
  await calendar.expectMessage('It is in the calendar. 2 subtasks are done too: Pack the books, Call the van')
})

for (const [name, task, set] of [
  ['long words', {}, { note: Array(20).fill('Bring the letter of the doctor.').join(' ') }],
  ['a note that takes the place of another one', { note: 'The code of the door' }, { note: 'Bring the letter' }],
]) {
  test(`${name}: "Details" stands in the place of "Accept"`, everywhere, async ({ calendar, page, server }) => {
    const { id, card } = await openCard({ calendar, page, server }, task, owner => [{ do: 'edit', owner, set }])
    await expect(card).toContainText('There is more to read. Details shows all of it.')
    await expect(buttons(card)).toHaveText(['Details', 'Refuse'])
    expect((await card.boundingBox()).height, 'the card stays small').toBeLessThan(260)

    await card.getByRole('button', { name: 'Details' }).click()
    await expect(calendar.proposal).toContainText(set.note)
    if (task.note) await expect(calendar.proposal.locator('del')).toHaveText(task.note)
    expect((await server.item(id)).note, 'nothing changed').toBe(task.note || '')
    await calendar.button('Accept all').click()
    await expect.poll(async () => (await server.item(id)).note).toBe(set.note)
  })
}

test('more lines than the card has room for: it says how many', async ({ calendar, page, server }) => {
  const { card } = await openCard({ calendar, page, server }, {}, () =>
    ['Soap', 'Bread', 'Milk', 'Paper', 'Salt', 'Tea'].map(title => ({ do: 'add', item: { title } })),
  )
  await expect(card.getByRole('listitem')).toHaveCount(4)
  await expect(card).toContainText('And 2 more. Details shows all of it.')
  await expect(buttons(card)).toHaveText(['Details', 'Refuse'])
})
