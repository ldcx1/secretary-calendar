import { expect, test } from './fixtures.js'

// WebKit can draw the page between a new letter in a field and its event "input". Here the news of the server come in
// between.
const expectThatLettersStay = async (calendar, page, server, field) => {
  await field.fill('Sand i')
  await field.evaluate(element => {
    const end = element.value.length
    element.setRangeText('t', end, end, 'end')
  })
  const news = page.waitForResponse(answer => new URL(answer.url()).pathname.endsWith('/range'))
  await server.add('News of another program')
  await calendar.comeBack()
  await (await news).finished()
  await calendar.nextDrawing()
  await field.dispatchEvent('input')
  await expect(field).toHaveValue('Sand it')
}

const PLACES_TO_WRITE = {
  'a task': {
    fields: ['Title', 'Note', 'Step', 'New subtask'],
    open: async calendar => {
      await calendar.edit('Review the contract')
      await calendar.moreFields()
      await calendar.button('Add a step').click()
    },
  },
  'a habit': {
    fields: ['Name'],
    open: async calendar => {
      await calendar.tab('Habits')
      await calendar.button('New habit').first().click()
    },
  },
  'a filter': {
    fields: ['Name'],
    open: async calendar => {
      await calendar.tab('Tasks')
      await calendar.button('Filter').click()
    },
  },
  'the places': { fields: ['New place'], open: calendar => calendar.menu('Places and the normal week') },
  'the special days': { fields: ['Details: Mira'], open: calendar => calendar.menu('Special days') },
  'a layer': { fields: ['Name', 'Address'], open: calendar => calendar.settings('Feed and layers') },
  'a key': { fields: ['Name'], open: calendar => calendar.settings('Programs') },
}

for (const [place, { fields, open }] of Object.entries(PLACES_TO_WRITE)) {
  test(
    `a letter stays when the news come at the same moment: ${place}`,
    { tag: '@everywhere' },
    async ({ calendar, page, server }) => {
      await calendar.open()
      await open(calendar)
      for (const name of fields) {
        const field = calendar.window.getByRole('textbox', { name, exact: true })
        await expectThatLettersStay(calendar, page, server, field)
      }
    },
  )
}

test(
  'a letter stays when the news come at the same moment: the search',
  { tag: '@everywhere' },
  async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.tab('Tasks')
    await expectThatLettersStay(calendar, page, server, page.getByRole('searchbox', { name: 'Search' }))
  },
)

test(
  'a letter stays when the clock goes on: the note of a focus',
  { tag: '@everywhere' },
  async ({ calendar, page, server }) => {
    await calendar.open()
    await calendar.tab('Focus')
    await calendar.button('Start').click()
    await expectThatLettersStay(calendar, page, server, page.getByRole('textbox', { name: 'Note (if you want)' }))
  },
)
